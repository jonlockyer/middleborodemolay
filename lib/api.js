import {notebook} from './notebook.js';
import {albumResponse,subscription,serveFeed} from './services.js';
import {prepareAttachments,visiblePhoto,serveMedia} from './media.js';
import { pushStatus, subscribe, deliverMessage } from './push.js';
import { activeGroupInvites,roomId,reviewer, activateAccount, accountForSession, createInvitation, digest, emailAddress, memberRole, newSession, RequestError, sessionLifetime, signIn } from './accounts.js';
import { deleteMember,markSeen, changeChapter, requireAdmin, snapshot } from './chapter.js';

const canonicalOrigin = process.env.APP_ORIGIN ? new URL(process.env.APP_ORIGIN).origin : null;
if (process.env.NODE_ENV === 'production' && !canonicalOrigin?.startsWith('https://')) {
  throw new Error('Set APP_ORIGIN to the public HTTPS URL in production.');
}

const secure = canonicalOrigin?.startsWith('https://');
const sessionName = secure ? '__Host-chapter-session' : 'chapter-session';
const attempts = new Map();

function limitAuth(request) {
  const now = Date.now();
  const peer = request.socket.remoteAddress;
  const forwarded = process.env.TRUST_LOCAL_TUNNEL === '1' && peer === '127.0.0.1' && request.headers['cf-connecting-ip'];
  const ip = forwarded || peer || 'unknown';
  for (const [key, attempt] of attempts) {
    if (attempt.until <= now) attempts.delete(key);
  }
  const attempt = attempts.get(ip) ?? { count: 0, until: now + 60_000 };
  attempt.count++;
  attempts.set(ip, attempt);
  if (attempt.count > 20) throw new RequestError(429, 'Too many attempts. Try again in a minute.');
}

function writeCookie(response, value, age) {
  response.setHeader('Set-Cookie', `${sessionName}=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${age}${secure ? '; Secure' : ''}`);
}

function sessionToken(request) {
  const cookie = request.headers.cookie?.split(';').map((part) => part.trim()).find((part) => part.startsWith(`${sessionName}=`));
  const token = cookie?.slice(sessionName.length + 1) ?? '';
  return /^[\w-]{43}$/.test(token) ? token : '';
}

function json(response, status, value) {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  response.end(JSON.stringify(value));
}

async function readBody(request, limit=16_384) {
  if (request.headers['content-type']?.split(';')[0] !== 'application/json') throw new RequestError(415, 'Expected a JSON request.');
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > limit) throw new RequestError(413, 'Request is too large.');
    chunks.push(chunk);
  }
  try {
    const value = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (value && typeof value === 'object' && !Array.isArray(value)) return value;
  } catch {
    // Responses to malformed and unsupported JSON bodies are the same.
  }
  throw new RequestError(400, 'Invalid request.');
}

export async function api(db, request, response, path) {
  try {
    const token = sessionToken(request);
    if (request.method === 'GET' || request.method === 'HEAD') {
      const feed=/^\/api\/calendar\/([a-zA-Z0-9_-]{43})\.ics$/.exec(path);
      if(feed) return serveFeed(db,feed[1],response);
      if(path.startsWith('/api/albums') || path.startsWith('/api/post-photo/')){
        const member=token && accountForSession(db,token);
        if(!member) throw new RequestError(401,'Sign in to continue.');
        if(path.startsWith('/api/albums'))return albumResponse(path,response);
        const jpeg=visiblePhoto(db,member,path.slice('/api/post-photo/'.length));
        if(!jpeg)throw new RequestError(404,'Photo unavailable.');
        return serveMedia(request,response,path.slice('/api/post-photo/'.length),jpeg);
      }
    }
    if (request.method === 'GET' && path.startsWith('/api/photo/')) {
      const viewer=token&&accountForSession(db,token);
      if (!viewer) throw new RequestError(401, 'Sign in to continue.');
      const row = db.prepare('SELECT png FROM profile_photos WHERE version = ? UNION ALL SELECT png FROM room_icons WHERE version=? AND room=?')
        .get(path.slice(11),path.slice(11),roomId(viewer.group));
      if (!row) throw new RequestError(404, 'Photo unavailable.');
      response.writeHead(200, {'Content-Type':'image/png','Cache-Control':'private, no-store','Cross-Origin-Resource-Policy':'same-origin'});
      response.end(row.png);
      return;
    }
    if (request.method === 'GET' && path === '/api/state') {
      const account = token && accountForSession(db, token);
      if (!account) throw new RequestError(401, 'Sign in to continue.');
      json(response, 200, { ...snapshot(db, account), push: pushStatus(db, digest(token)) });
      return;
    }
    if (request.method !== 'POST') throw new RequestError(404, 'Not found.');
    const allowedOrigin = canonicalOrigin ?? `http://${request.headers.host}`;
    if (request.headers.origin !== allowedOrigin) throw new RequestError(403, 'This request must come from the chapter portal.');

    if (path === '/api/login' || path === '/api/activate') {
      limitAuth(request);
      const body = await readBody(request);
      const id = path === '/api/login' ? await signIn(db, body) : await activateAccount(db, body);
      if (token) db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(digest(token));
      writeCookie(response, newSession(db, id), sessionLifetime / 1000);
      json(response, 200, { signedIn: true });
      return;
    }
    if (path === '/api/logout') {
      if (token) db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(digest(token));
      writeCookie(response, '', 0);
      json(response, 200, { signedIn: false });
      return;
    }
    if (!token || !accountForSession(db,token)) throw new RequestError(401,'Sign in to continue.');
    const body = await readBody(request, path === '/api/change' ? 34_200_000 : path==='/api/notes' ? 150_000 : 16_384);
    const account = token && accountForSession(db, token);
    if (!account) throw new RequestError(401, 'Sign in to continue.');
    if(path==='/api/delete-account'){
      limitAuth(request);
      if(body.confirm!=='DELETE')throw new RequestError(400,'Type DELETE to confirm.');
      const login=db.prepare('SELECT email FROM accounts WHERE id=?').get(account.id).email;
      try{if(await signIn(db,{login,password:body.password})!==account.id)throw Error()}
      catch{throw new RequestError(403,'Check your password.')}
      const current=accountForSession(db,token);
      if(!current)throw new RequestError(401,'Session expired.');
      deleteMember(db,current,body.successor);
      writeCookie(response,'',0);return json(response,200,{deleted:true});
    }
    if(path==='/api/notes') return json(response,200,notebook(db,account,body));
    if(path==='/api/seen') {
      markSeen(db,account,body.ids);
      return json(response,200,{ok:true});
    }
    if (path === '/api/subscription') return json(response,200,subscription(db,account,body.action));
    if (path === '/api/push') {
      subscribe(db, digest(token), body.subscription, body.preferences);
      return json(response, 200, pushStatus(db, digest(token)));
    }
    if(path==='/api/group-invites'){
      requireAdmin(account);
      if(body.action==='revoke'&&typeof body.id==='string')db.prepare('DELETE FROM group_invites WHERE id=?').run(body.id);
      return json(response,200,activeGroupInvites(db));
    }
    if (path === '/api/invite') {
      requireAdmin(account);
      if(body.office==='MC' && !reviewer(account))throw new RequestError(403,'Only owners or advisors can appoint the MC.');
      if (body.group === 'Advisors' && !reviewer(account)) throw new RequestError(403, 'Only the owner or advisors can invite advisors.');
      const invitation = createInvitation(db, body.email ? emailAddress(body.email) : null, memberRole(body.group, body.office),false,body.maxUses);
      json(response, 201, invitation);
      return;
    }
    if (path === '/api/change') {
      const files=['post','edit-post','message'].includes(body.type) ? await prepareAttachments(body) : [];
      const current=accountForSession(db,token);
      if(!current)throw new RequestError(401,'Session expired.');
      const message=changeChapter(db,current,body,files);
      if(body.type==='message'){
        const recipients=body.id===roomId(current.group)?
          db.prepare('SELECT id FROM accounts WHERE member_group=? AND password IS NOT NULL AND id<>?').all(current.group,current.id):[{id:body.id}];
        for(const r of recipients)void deliverMessage(db,r.id,message).catch(()=>console.warn('Could not deliver DM alert'));
      }
      json(response, 200, { ...snapshot(db, accountForSession(db,token)), push: pushStatus(db, digest(token)) });
      return;
    }
    throw new RequestError(404, 'Not found.');
  } catch (error) {
    if (!(error instanceof RequestError)) console.error(error);
    if (error.status === 429) response.setHeader('Retry-After', '60');
    json(response, error.status ?? 500, { error: error.status ? error.message : 'Something went wrong. Try again.' });
  }
}
