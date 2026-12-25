import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const folder = mkdtempSync(join(tmpdir(), 'commons-'));
process.env.CHAPTER_DB = join(folder, 'test.sqlite');
test.after(() => rmSync(folder, { recursive: true }));

test('profile and post changes respect member identity', async t => {
  const { openDatabase } = await import('../lib/database.js');
  const { changeChapter, snapshot } = await import('../lib/chapter.js');
  const db = openDatabase();
  t.after(() => {
    db.close();

  });
  const author = { id: 'author' };
  const reader = { id: 'reader' };
  for (const { id } of [author, reader]) {
    db.prepare("INSERT INTO accounts (id, name, email, member_group, password) VALUES (?, ?, ?, 'DeMolays', 'unused')")
      .run(id, id, id + '@example.org');
  }
  changeChapter(db, author, { type: 'profile', name: 'Test Author', bio: 'Art club' });
  assert.equal(snapshot(db, reader).members.find(m => m.id === author.id).bio, 'Art club');
  changeChapter(db, author, { type: 'post', body: 'Original' });
  changeChapter(db,{id:'advisor',group:'Advisors'},{type:'approve',id:snapshot(db,author).submissions[0].id});
  const [{ id }] = snapshot(db, reader).posts;
  changeChapter(db, reader, { type: 'comment', id, body: 'Reply' });
  for (const type of ['edit-post', 'delete-post']) {
    assert.throws(() => changeChapter(db, reader, { type, id, body: 'Changed' }), { status: 403 });
  }
  changeChapter(db, author, { type: 'edit-post', id, body: 'Updated' });
  changeChapter(db,{id:'advisor',group:'Advisors'},{type:'approve',id:snapshot(db,author).submissions[0].id});
  const [post] = snapshot(db, reader).posts;
  assert.equal(post.body, 'Updated');
  assert.equal(post.comments[0].body, 'Reply');
  changeChapter(db, author, { type: 'delete-post', id });
  assert.deepEqual(snapshot(db, reader).posts, []);
});

test('owner can delegate and revoke moderation without giving admin access', async t => {
  const { openDatabase } = await import('../lib/database.js');
  const { createInvitation, activateAccount, accountForSession, newSession } = await import('../lib/accounts.js');
  const { changeChapter, snapshot } = await import('../lib/chapter.js');
  const db = openDatabase();
  t.after(() => db.close());
  const role = { group: 'DeMolays', office: '' };
  const users = {};
  for (const name of ['owner', 'mod', 'writer']) {
    const email = name + '@example.org';
    const { code } = createInvitation(db, email, role, name === 'owner');
    if (name === 'owner') assert.throws(() => createInvitation(db, email, role), { status: 409 });
    const id = await activateAccount(db, { email, name: 'Test '+name, code, password: 'test-account-only' });
    const token = newSession(db, id);
    users[name] = () => accountForSession(db, token);
  }
  const { owner, mod, writer } = users;
  assert.equal(owner().access, 'owner');
  const grant = { type: 'member-role', ...role, id: mod().id, moderator: true };
  assert.throws(() => changeChapter(db, mod(), grant), { status: 403 });
  changeChapter(db, owner(), grant);
  assert.equal(mod().access, 'moderator');
  assert.throws(() => changeChapter(db, mod(), grant), { status: 403 });
  changeChapter(db, writer(), { type: 'post', body: 'Update' });
  const submission = snapshot(db, owner()).submissions[0];
  assert.equal(snapshot(db, mod()).posts.length,0);
  assert.throws(()=>changeChapter(db,mod(),{type:'approve',id:submission.id}),{status:403});
  changeChapter(db,owner(),{type:'approve',id:submission.id});
  const [{ id }] = snapshot(db, mod()).posts;
  changeChapter(db, mod(), { type: 'pin', id, pinned: true });
  assert.equal(snapshot(db, writer()).posts[0].pinned, true);
  assert.throws(() => changeChapter(db, mod(), { type: 'edit-post', id, body: 'Overwrite' }), { status: 403 });
  changeChapter(db, writer(), { type: 'comment', id, body: 'Reply' });
  const [{ id: commentId }] = snapshot(db, mod()).posts[0].comments;
  changeChapter(db, mod(), { type: 'delete-comment', id, commentId });
  assert.equal(snapshot(db, writer()).posts[0].comments.length, 0);
  changeChapter(db, owner(), { ...grant, moderator: false });
  assert.throws(() => changeChapter(db, mod(), { type: 'delete-post', id }), { status: 403 });
  changeChapter(db, owner(), { type: 'delete-post', id });
  assert.deepEqual(snapshot(db, owner()).posts, []);
});
