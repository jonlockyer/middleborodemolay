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
  // Preserve the event-only preference on devices registered before DM alerts.
  const columns = db.prepare('PRAGMA table_info(devices)').all().map(c=>c.name);
  if (!columns.includes('events')) db.exec('ALTER TABLE devices ADD COLUMN events INTEGER NOT NULL DEFAULT 1');
  if (!columns.includes('messages')) db.exec('ALTER TABLE devices ADD COLUMN messages INTEGER NOT NULL DEFAULT 0');
  if (!db.prepare('SELECT 1 FROM vapid WHERE id=1').get()) {
    const keys = webpush.generateVAPIDKeys();
    db.prepare('INSERT OR IGNORE INTO vapid VALUES (1,?,?)').run(keys.publicKey, keys.privateKey);
  }
}

export function pushStatus(db, session) {
  const device=db.prepare('SELECT events,messages FROM devices WHERE session=?').get(session);
  return {
    publicKey: process.env.APP_ORIGIN?.startsWith('https://') ? db.prepare('SELECT publicKey FROM vapid').get().publicKey : null,
    enabled: !!device, events: !!device?.events, messages: !!device?.messages
  };
}

export function subscribe(db, session, sub, preferences={events:true,messages:false}) {
  if (sub === null) {
    db.prepare('DELETE FROM devices WHERE session=?').run(session);
    return;
  }
  if (typeof preferences?.events !== 'boolean' || typeof preferences?.messages !== 'boolean' || !(preferences.events || preferences.messages))
    throw new RequestError(400, 'Choose at least one alert type.');
  const { endpoint, keys } = sub ?? {};
  // Only contact browser push services, never arbitrary URLs supplied by members.
  const allowed = /^https:\/\/(?:fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|(?:[a-z0-9-]+\.)?push\.apple\.com|[a-z0-9-]+\.notify\.windows\.com)\/[\w.:/%?=&~-]+$/;
  if (!pushStatus(db, session).publicKey || typeof endpoint !== 'string' || !allowed.test(endpoint)
      || !/^[\w-]{87}$/.test(keys?.p256dh) || !/^[\w-]{22}$/.test(keys?.auth)) {
    throw new RequestError(400, 'Push is unavailable for this browser or server.');
  }
  db.prepare(`INSERT OR REPLACE INTO devices(session,endpoint,subscription,events,messages) VALUES (?,?,?,?,?)
    ON CONFLICT(session) DO UPDATE SET endpoint=excluded.endpoint,subscription=excluded.subscription,
    events=excluded.events,messages=excluded.messages`)
    .run(session,endpoint,JSON.stringify({endpoint,keys}),Number(preferences.events),Number(preferences.messages));
}

export async function deliver(db, send = webpush.sendNotification, now = Date.now()) {
  db.prepare('DELETE FROM deliveries WHERE expires<=?').run(now);
  const devices = db.prepare('SELECT d.*, s.account_id FROM devices d JOIN sessions s ON s.token_hash=d.session WHERE d.events=1 AND s.expires>?').all(now);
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

export async function deliverMessage(db, recipient, message, send=webpush.sendNotification) {
  if (!process.env.APP_ORIGIN?.startsWith('https://') || !message || message.from===recipient) return;
  const devices=db.prepare(`SELECT d.* FROM devices d JOIN sessions s ON d.session=s.token_hash
    WHERE s.account_id=? AND s.expires>? AND d.messages=1`).all(recipient,Date.now());
  if (!devices.length) return;
  const keys=db.prepare('SELECT publicKey,privateKey FROM vapid').get();
  const sender=db.prepare('SELECT name FROM accounts WHERE id=?').get(message.from);
  const chars=Array.from(message.body.replace(/\s+/gu,' ').trim());
  const preview=chars.slice(0,100).join('')+(chars.length>100?'…':'');
  const payload=JSON.stringify({type:'dm',id:message.id,sender:message.roomName?'Group · '+message.roomName+' — '+sender.name:sender.name,preview});
  await Promise.all(devices.map(async device=>{
    try {
      await send(JSON.parse(device.subscription),payload,{
        vapidDetails:{...keys,subject:process.env.APP_ORIGIN},TTL:120,urgency:'high',timeout:10000
      });
    } catch(error) {
      if ([404,410].includes(error.statusCode))
        db.prepare('DELETE FROM devices WHERE endpoint=? AND session=?').run(device.endpoint,device.session);
      else console.warn('Message alert failed',error.statusCode ?? 'network error');
    }
  }));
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
