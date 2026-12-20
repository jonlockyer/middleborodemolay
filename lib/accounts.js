import { createHash, randomBytes, randomUUID, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { memberGroups, offices } from '../public/members.js';
import { transaction } from './database.js';

const derive = promisify(scrypt);
const inviteLifetime = 7 * 24 * 3_600_000;
export const sessionLifetime = 7 * 24 * 3_600_000;
export const digest = (value) => createHash('sha256').update(value).digest('hex');
const secret = () => randomBytes(32).toString('base64url');
const missingHash = `${randomBytes(16).toString('hex')}.${randomBytes(64).toString('hex')}`;

export class RequestError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export function textField(value, label, max, optional = false) {
  const val = typeof value === 'string' ? value.trim() : '';
  if ((!optional && !val) || val.length > max) throw new RequestError(400, `Enter ${label} (up to ${max} characters).`);
  return val;
}

export function emailAddress(value) {
  const email = textField(value, 'an email address', 254).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new RequestError(400, 'Enter a valid email address.');
  return email;
}

export function memberRole(group, office = '') {
  if (!memberGroups.includes(group) || typeof office !== 'string' || (office && (group !== 'DeMolays' || !offices.some(([id]) => id === office)))) {
    throw new RequestError(400, 'Choose a valid chapter role.');
  }
  return { group, office };
}

export function createInvitation(db, email, role) {
  return transaction(db, () => {
    const existing = db.prepare('SELECT id, password FROM accounts WHERE email = ?').get(email);
    if (existing?.password) throw new RequestError(409, 'That email already has a chapter account.');
    const code = secret();
    const expires = Date.now() + inviteLifetime;
    if (existing) {
      db.prepare('UPDATE accounts SET member_group = ?, office = ?, invite_hash = ?, invite_expires = ? WHERE id = ?')
        .run(role.group, role.office, digest(code), expires, existing.id);
    } else {
      db.prepare('INSERT INTO accounts (id, email, member_group, office, invite_hash, invite_expires) VALUES (?, ?, ?, ?, ?, ?)')
        .run(randomUUID(), email, role.group, role.office, digest(code), expires);
    }
    return { email, code, expires };
  });
}

async function passwordHash(password) {
  const salt = randomBytes(16).toString('hex');
  const key = await derive(password, salt, 64);
  return `${salt}.${key.toString('hex')}`;
}

function checkPasswordInput(password, creating = false) {
  if (typeof password !== 'string' || !password.length || password.length > 128 || (creating && password.length < 12)) {
    throw new RequestError(400, creating ? 'Choose a password from 12 to 128 characters.' : 'Enter your password.');
  }
}

export async function registerAccount(db, body) {
  const email = emailAddress(body.email);
  const name = textField(body.name, 'your display name', 60);
  checkPasswordInput(body.password, true);
  const hash = await passwordHash(body.password);
  const id = randomUUID();
  const result = db.prepare(`
    INSERT INTO accounts (id, email, name, member_group, password)
    VALUES (?, ?, ?, 'DeMolays', ?) ON CONFLICT(email) DO NOTHING
  `).run(id, email, name, hash);
  if (!result.changes) throw new RequestError(409, 'That email already has an account. Sign in instead.');
  return id;
}

export async function activateAccount(db, body) {
  const email = emailAddress(body.email);
  const name = textField(body.name, 'your display name', 60);
  const code = textField(body.code, 'your invitation code', 100);
  checkPasswordInput(body.password, true);
  const inviteHash = digest(code);
  const find = db.prepare('SELECT id FROM accounts WHERE email = ? AND password IS NULL AND invite_hash = ? AND invite_expires > ?');
  if (!find.get(email, inviteHash, Date.now())) throw new RequestError(400, 'This invitation has expired or doesn’t match that email.');
  const hash = await passwordHash(body.password);
  return transaction(db, () => {
    const account = find.get(email, inviteHash, Date.now());
    if (!account) throw new RequestError(400, 'This invitation has expired or has already been used.');
    db.prepare('UPDATE accounts SET name = ?, password = ?, invite_hash = NULL, invite_expires = NULL WHERE id = ?')
      .run(name, hash, account.id);
    return account.id;
  });
}

export async function signIn(db, body) {
  const email = emailAddress(body.email);
  checkPasswordInput(body.password);
  const account = db.prepare('SELECT id, password FROM accounts WHERE email = ?').get(email);
  const [salt, expected] = (account?.password ?? missingHash).split('.');
  const key = await derive(body.password, salt, 64);
  const valid = timingSafeEqual(key, Buffer.from(expected, 'hex'));
  if (!valid || !account?.password) throw new RequestError(401, 'Email or password is incorrect.');
  return account.id;
}

export function newSession(db, id) {
  const now = Date.now();
  db.prepare('DELETE FROM sessions WHERE expires <= ?').run(now);
  const token = secret();
  db.prepare('INSERT INTO sessions VALUES (?, ?, ?)').run(digest(token), id, now + sessionLifetime);
  return token;
}

export function accountForSession(db, token) {
  return db.prepare(`
    SELECT accounts.id, accounts.name, accounts.member_group AS "group", accounts.office
    FROM sessions JOIN accounts ON accounts.id = sessions.account_id
    WHERE token_hash = ? AND expires > ? AND password IS NOT NULL
  `).get(digest(token), Date.now());
}
