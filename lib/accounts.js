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

export function fullName(input) {
  const name = textField(input, 'your first and last name', 60);
  if (!/\S\s+\S/u.test(name)) throw new RequestError(400, 'Enter your first and last name.');
  return name;
}

export const reviewer = a => a.access === 'owner' || a.group === 'Advisors';

export function emailAddress(value) {
  const email = textField(value, 'an email address', 254).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new RequestError(400, 'Enter a valid email address.');
  return email;
}

// Existing databases use the unique email column as the login identifier.
// The reserved prefix cannot be chosen as either a username or an email.
function loginId(value) {
  const id = textField(value, 'a username or email', 254).toLowerCase();
  if (id.includes('@')) return emailAddress(id);
  if (!/^[a-z0-9][a-z0-9_.-]{2,31}$/.test(id)) throw new RequestError(400, 'Choose a username of 3–32 letters, numbers, dots, hyphens or underscores. Start with a letter or number.');
  return id;
}

export function memberRole(group, office = '') {
  if (!memberGroups.includes(group) || typeof office !== 'string' || (office && (group !== 'DeMolays' || !offices.some(([id]) => id === office)))) {
    throw new RequestError(400, 'Choose a valid chapter role.');
  }
  return { group, office };
}

export function activeGroupInvites(db){
  return db.prepare('SELECT id, member_group AS audience, max_uses AS capacity, used, expires FROM group_invites WHERE expires>? AND used<max_uses ORDER BY expires DESC').all(Date.now());
}

export function createInvitation(db, email, role, owner = false, maxUses = 1) {
  if(!Number.isInteger(maxUses)||maxUses<1||maxUses>50)throw new RequestError(400,'Choose 1 to 50 uses.');
  if(maxUses>1&&(email||owner||role.office||!['DeMolays','Parents'].includes(role.group)))
    throw new RequestError(400,'Group invitations require a regular DeMolay or Parent role with no email or office.');
  return transaction(db, () => {
    const bound = !!email;
    if (!bound) {
      if (owner) throw new RequestError(400, 'Owner invitations require an email.');
      email = ':pending:' + randomUUID();
    }
    const existing = db.prepare('SELECT id, password FROM accounts WHERE email = ?').get(email);
    if (existing?.password) throw new RequestError(409, 'That email already has a chapter account.');
    if (existing && db.prepare('SELECT 1 FROM permissions WHERE account_id = ?').get(existing.id) && !owner) {
      throw new RequestError(409, 'This invitation must be renewed by the server operator.');
    }
    const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    const code = Array.from(randomBytes(12), n => alphabet[n % 32]).join('');
    const expires = Date.now() + inviteLifetime;
    if(maxUses>1){
      const id=randomUUID();
      db.prepare('DELETE FROM group_invites WHERE expires<=? OR used>=max_uses').run(Date.now());
      db.prepare('INSERT INTO group_invites(id,invite_hash,member_group,max_uses,expires) VALUES (?,?,?,?,?)').run(id,digest(code),role.group,maxUses,expires);
      return {id,code,expires,maxUses,group:role.group};
    }
    if (existing) {
      db.prepare('UPDATE accounts SET member_group = ?, office = ?, invite_hash = ?, invite_expires = ? WHERE id = ?')
        .run(role.group, role.office, digest(code), expires, existing.id);
    } else {
      db.prepare('INSERT INTO accounts (id, email, member_group, office, invite_hash, invite_expires) VALUES (?, ?, ?, ?, ?, ?)')
        .run(randomUUID(), email, role.group, role.office, digest(code), expires);
    }
    if (owner) {
      db.prepare("INSERT OR REPLACE INTO permissions SELECT id, 'owner' FROM accounts WHERE email = ?").run(email);
    }
    return { email: bound ? email : null, code, expires };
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

export async function activateAccount(db, body) {
  const email = loginId(body.login ?? body.email);
  const name = fullName(body.name);
  const raw = textField(body.code, 'your invitation code', 100);
  const compact = raw.replace(/[\s-]/g, '').toUpperCase();
  const code = compact.length === 12 ? compact : raw;
  checkPasswordInput(body.password, true);
  const inviteHash = digest(code);
  const find = db.prepare("SELECT id FROM accounts WHERE (email = ? OR email LIKE ':pending:%') AND password IS NULL AND invite_hash = ? AND invite_expires > ?");
  const shared=db.prepare('SELECT id,member_group FROM group_invites WHERE invite_hash=? AND expires>? AND used<max_uses');
  if (!find.get(email, inviteHash, Date.now())&&!shared.get(inviteHash,Date.now())) throw new RequestError(400, 'Check the code and expiration. For an email invitation, enter the invited email address.');
  const hash = await passwordHash(body.password);
  return transaction(db, () => {
    const group=shared.get(inviteHash,Date.now());
    if(group){
      if(db.prepare('SELECT 1 FROM accounts WHERE email=?').get(email))throw new RequestError(409,'That login is unavailable. Choose another username.');
      const id=randomUUID();
      db.prepare('INSERT INTO accounts(id,email,name,password,member_group) VALUES (?,?,?,?,?)').run(id,email,name,hash,group.member_group);
      db.prepare('UPDATE group_invites SET used=used+1 WHERE id=?').run(group.id);
      return id;
    }
    const account = find.get(email, inviteHash, Date.now());
    if (!account) throw new RequestError(400, 'This invitation has expired or has already been used.');
    if (db.prepare('SELECT 1 FROM accounts WHERE email = ? AND id <> ?').get(email, account.id)) {
      throw new RequestError(409, 'That login is unavailable. Choose another username.');
    }
    db.prepare('UPDATE accounts SET email = ?, name = ?, password = ?, invite_hash = NULL, invite_expires = NULL WHERE id = ?')
      .run(email, name, hash, account.id);
    return account.id;
  });
}

export async function signIn(db, body) {
  const email = loginId(body.login ?? body.email);
  checkPasswordInput(body.password);
  const account = db.prepare('SELECT id, password FROM accounts WHERE email = ?').get(email);
  const [salt, expected] = (account?.password ?? missingHash).split('.');
  const key = await derive(body.password, salt, 64);
  const valid = timingSafeEqual(key, Buffer.from(expected, 'hex'));
  if (!valid || !account?.password) throw new RequestError(401, 'Username, email or password is incorrect.');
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
    SELECT accounts.id, accounts.name, accounts.member_group AS "group", accounts.office, permissions.access
    FROM sessions JOIN accounts ON accounts.id = sessions.account_id
    LEFT JOIN permissions ON permissions.account_id = accounts.id
    WHERE token_hash = ? AND expires > ? AND password IS NOT NULL
  `).get(digest(token), Date.now());
}

export function roomId(group) {
  return ['Advisors','DeMolays'].includes(group)?'room-'+group:null;
}
export function canReadThread(account,key,state) {
  if(!key.startsWith('room-'))return key.split(':').includes(account.id);
  if(key===roomId(account.group))return !state.leftRooms?.[key]?.includes(account.id);
  return !!state.rooms?.some(r=>r.id===key&&r.ids.includes(account.id));
}
