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

test('group invites count successful accounts atomically and expire or revoke',async t=>{
  const db=openDatabase();t.after(()=>db.close());
  const {activeGroupInvites}=await import('../lib/accounts.js');
  for(const n of [0,-2,1.5,51,'5'])assert.throws(()=>createInvitation(db,null,role,false,n),{status:400});
  for(const r of [{group:'Advisors'}, {...role,office:'MC'}])assert.throws(()=>createInvitation(db,null,r,false,2),{status:400});
  assert.throws(()=>createInvitation(db,'bound@example.org',role,false,2),{status:400});
  const group=createInvitation(db,null,role,false,2);
  const redeem=(login,code=group.code)=>activateAccount(db,{...credentials,login,code});
  await redeem('groupone');
  await assert.rejects(redeem('groupone'),{status:409});
  assert.equal(activeGroupInvites(db)[0].used,1);
  const results=await Promise.allSettled([redeem('grouptwo'),redeem('groupthree')]);
  assert.equal(results.filter(r=>r.status==='fulfilled').length,1);
  assert.equal(activeGroupInvites(db).length,0);
  await assert.rejects(redeem('fourth'),{status:400});
  const expired=createInvitation(db,null,role,false,3);
  db.prepare('UPDATE group_invites SET expires=0 WHERE id=?').run(expired.id);
  await assert.rejects(redeem('fifth',expired.code),{status:400});
  const revoked=createInvitation(db,null,{group:'Parents'},false,10);
  db.prepare('DELETE FROM group_invites WHERE id=?').run(revoked.id);
  await assert.rejects(redeem('sixth',revoked.code),{status:400});
});
