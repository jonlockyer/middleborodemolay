import * as webpush from 'web-push';
import { RequestError } from './accounts.js';

export function reminderWindow(start, now) {
  const ms = Date.parse(start) - now;
  if (!(ms > 0 && ms <= 86400000)) return null;
  return ms <= 900000 ? 'soon' : ms <= 3600000 ? 'hour' : 'day';
}

export function initializePush(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS vapid (id INTEGER PRIMARY KEY, publicKey TEXT, privateKey TEXT);
    CREATE TABLE IF NOT EXISTS devices (
      session TEXT PRIMARY KEY REFERENCES sessions(token_hash) ON DELETE CASCADE,
      endpoint TEXT UNIQUE NOT NULL, subscription TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS deliveries (
      session TEXT REFERENCES devices(session) ON DELETE CASCADE,
      reminder TEXT, expires INTEGER, PRIMARY KEY(session, reminder)
    );
  `);
  if (!db.prepare('SELECT 1 FROM vapid WHERE id=1').get()) {
    const keys = webpush.generateVAPIDKeys();
    db.prepare('INSERT OR IGNORE INTO vapid VALUES (1,?,?)').run(keys.publicKey, keys.privateKey);
  }
}

export function pushStatus(db, session) {
  return {
    publicKey: process.env.APP_ORIGIN?.startsWith('https://') ? db.prepare('SELECT publicKey FROM vapid').get().publicKey : null,
    enabled: !!db.prepare('SELECT 1 FROM devices WHERE session=?').get(session)
  };
}

export function subscribe(db, session, sub) {
  if (sub === null) {
    db.prepare('DELETE FROM devices WHERE session=?').run(session);
    return;
  }
  const { endpoint, keys } = sub ?? {};
  // Only contact browser push services, never arbitrary URLs supplied by members.
  const allowed = /^https:\/\/(?:fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|(?:[a-z0-9-]+\.)?push\.apple\.com|[a-z0-9-]+\.notify\.windows\.com)\/[\w./%?=&~-]+$/;
  if (!pushStatus(db, session).publicKey || typeof endpoint !== 'string' || !allowed.test(endpoint)
      || !/^[\w-]{87}$/.test(keys?.p256dh) || !/^[\w-]{22}$/.test(keys?.auth)) {
    throw new RequestError(400, 'Push is unavailable for this browser or server.');
  }
  db.prepare('INSERT OR REPLACE INTO devices VALUES (?,?,?)').run(session, endpoint, JSON.stringify({ endpoint, keys }));
}

export async function deliver(db, send = webpush.sendNotification, now = Date.now()) {
  db.prepare('DELETE FROM deliveries WHERE expires<=?').run(now);
  const devices = db.prepare('SELECT d.*, s.account_id FROM devices d JOIN sessions s ON s.token_hash=d.session WHERE s.expires>?').all(now);
  if (!devices.length) return;
  const keys = db.prepare('SELECT publicKey,privateKey FROM vapid').get();
  const events = JSON.parse(db.prepare('SELECT state FROM chapter_state WHERE id=1').get().state).events;
  for (const event of events) {
    const lead = reminderWindow(event.start, now);
    if (!lead) continue;
    const reminder = [event.id, event.start, lead].join(':');
    for (const device of devices) {
      if (!event.attendees.includes(device.account_id)) continue;
      if (db.prepare('SELECT 1 FROM deliveries WHERE session=? AND reminder=?').get(device.session, reminder)) continue;
      if (!db.prepare('SELECT 1 FROM devices WHERE session=? AND endpoint=?').get(device.session, device.endpoint)) continue;
      try {
        await send(JSON.parse(device.subscription), JSON.stringify({ start: event.start, tag: event.id }), {
          vapidDetails: { ...keys, subject: process.env.APP_ORIGIN },
          TTL: Math.min(900, Math.floor((Date.parse(event.start) - now) / 1000)), timeout: 10000
        });
        db.prepare('INSERT OR IGNORE INTO deliveries SELECT session,?,? FROM devices WHERE session=? AND endpoint=?')
          .run(reminder, Date.parse(event.start), device.session, device.endpoint);
      } catch (error) {
        if ([404,410].includes(error.statusCode)) db.prepare('DELETE FROM devices WHERE endpoint=?').run(device.endpoint);
        else console.warn('Reminder delivery failed', error.statusCode ?? 'network error');
      }
    }
  }
}

export function startPush(db) {
  initializePush(db);
  if (!process.env.APP_ORIGIN?.startsWith('https://')) return;
  async function tick() {
    try { await deliver(db); }
    catch { console.error('Could not process reminders'); }
    finally { setTimeout(tick, 60000).unref(); }
  }
  tick();
}
