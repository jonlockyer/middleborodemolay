import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { generateVAPIDKeys, generateRequestDetails } from 'web-push';

test('RSVP changes, scheduled reminders and device cleanup', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'reminders-'));
  process.env.CHAPTER_DB = join(dir, 'chapter.sqlite');
  process.env.APP_ORIGIN = 'https://members.example.org';
  const { openDatabase } = await import('../lib/database.js');
  const { initializePush, subscribe, deliver, pushStatus } = await import('../lib/push.js');
  const { snapshot, changeChapter } = await import('../lib/chapter.js');
  const db = openDatabase();
  t.after(() => { db.close(); rmSync(dir, { recursive: true }); });
  const now = Date.now();
  const account = { id: 'member' };
  const start = now + 86400000;
  db.exec("INSERT INTO accounts (id,email,member_group) VALUES ('member','member@example.org','DeMolays')");
  db.prepare("INSERT INTO sessions VALUES ('session','member',?)").run(start + 60000);
  const state = { events: [{ id: 'event', title: 'Meeting', start: new Date(start).toISOString(),
    end: new Date(start + 3600000).toISOString(), attendees: [] }], conversations: {}, notifications: [], posts: [] };
  db.prepare('UPDATE chapter_state SET state=?').run(JSON.stringify(state));
  initializePush(db);
  const device = { endpoint: 'https://fcm.googleapis.com/fcm/send/test',
    keys: { p256dh: generateVAPIDKeys().publicKey, auth: Buffer.alloc(16).toString('base64url') } };
  assert.throws(() => subscribe(db, 'session', { ...device, endpoint: 'https://example.org/' }), { status: 400 });
  subscribe(db, 'session', device);
  const rsvp = going => changeChapter(db, account, { type: 'rsvp', id: 'event', going });
  const sent = [];
  function send(sub, body, options) {
    const request = generateRequestDetails(sub, body, options);
    assert.ok(request.body.length);
    sent.push(JSON.parse(body));
  }
  rsvp(false);
  await deliver(db, send, now);
  assert.equal(sent.length, 0);
  assert.deepEqual(snapshot(db, account).events[0].declined, ['member']);
  rsvp(true);
  rsvp(true);
  assert.deepEqual(snapshot(db, account).events[0].attendees, ['member']);
  assert.deepEqual(snapshot(db, account).events[0].declined, []);
  await deliver(db, send, now - 1);
  assert.equal(sent.length, 0);
  for (const offset of [86400000, 3600000, 900000]) {
    await deliver(db, send, start - offset);
    await deliver(db, send, start - offset + 1);
  }
  assert.equal(sent.length, 3);
  rsvp(false);
  assert.equal(snapshot(db, account).notifications.length, 0);
  assert.equal(snapshot(db, account).events[0].attendees.length, 0);
  db.exec('DELETE FROM sessions');
  assert.equal(pushStatus(db, 'session').enabled, false);
});
