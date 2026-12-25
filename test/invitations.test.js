import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
process.env.CHAPTER_DB = join(mkdtempSync(join(tmpdir(),'hub-invite-')), 'test.sqlite');
const { openDatabase } = await import('../lib/database.js');
const { createInvitation, activateAccount, signIn } = await import('../lib/accounts.js');
const role = { group: 'DeMolays', office: '' };
const credentials = { name: 'Test Member', password: 'test-password-only' };

test('unbound codes are unique, single-use and support username login', async t => {
  const db = openDatabase();
  t.after(() => db.close());
  const first = createInvitation(db, null, role);
  const second = createInvitation(db, null, role);
  assert.equal(first.email, null);
  assert.notEqual(first.code, second.code);
  const input = { ...credentials, login: 'Test.User', code: first.code };
  const id = await activateAccount(db, input);
  assert.equal(await signIn(db, { ...credentials, email: 'test.user' }), id);
  await assert.rejects(activateAccount(db, { ...input, login: 'newUser' }), { status: 400 });
  await assert.rejects(activateAccount(db, { ...input, code: second.code }), { status: 409 });
  const next = await activateAccount(db, { ...credentials, email: 'other', code: second.code });
  assert.notEqual(next, id);
  assert.throws(() => createInvitation(db, null, role, true), { status: 400 });
});

test('bound invitations still require the correct email and support email login', async t => {
  const db = openDatabase();
  t.after(() => db.close());
  const email = 'member@example.org';
  const { code } = createInvitation(db, email, role);
  await assert.rejects(activateAccount(db, { ...credentials, email: 'another', code }), { status: 400 });
  const id = await activateAccount(db, { ...credentials, email, code });
  assert.equal(await signIn(db, { ...credentials, email }), id);
});
