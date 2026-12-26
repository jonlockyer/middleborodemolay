import { randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import { dirname,join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { databasePath } from './database.js';
import { calendarFile, exportWindow } from '../public/export.js';

let archive;
export function hasArchivePhoto(id) {
  const file=join(dirname(databasePath),'archive.sqlite');
  if(!archive && existsSync(file)) archive=new DatabaseSync(file,{readOnly:true});
  return !!archive?.prepare('SELECT 1 FROM photos WHERE id=?').get(id);
}

export function albumResponse(path, response) {
  const file=join(dirname(databasePath),'archive.sqlite');
  if(!archive && existsSync(file)) archive=new DatabaseSync(file,{readOnly:true});
  const headers={'Cache-Control':'private, no-store','Cross-Origin-Resource-Policy':'same-origin'};
  if(path==='/api/albums') {
    const rows=archive?.prepare('SELECT album,id FROM photos ORDER BY album,id').all() ?? [];
    response.writeHead(200,{...headers,'Content-Type':'application/json'});
    return response.end(JSON.stringify(rows));
  }
  const match=/^\/api\/albums\/(thumb|image)\/([a-f0-9]{64})$/.exec(path);
  const item=match && archive?.prepare('SELECT '+match[1]+' AS bytes FROM photos WHERE id=?').get(match[2]);
  if(!item){response.writeHead(404,headers);return response.end();}
  response.writeHead(200,{...headers,'Content-Type':'image/jpeg'});
  response.end(item.bytes);
}

export function subscription(db,account,action) {
  if(action==='revoke') {
    db.prepare('DELETE FROM calendar_feeds WHERE account_id=?').run(account.id);
    return {revoked:true};
  }
  if(action==='create') db.prepare('INSERT OR IGNORE INTO calendar_feeds VALUES (?,?)').run(account.id,randomBytes(32).toString('base64url'));
  const token=db.prepare('SELECT token FROM calendar_feeds WHERE account_id=?').get(account.id)?.token;
  return {token:token??null};
}

export function serveFeed(db,token,response) {
  const headers={'Cache-Control':'private, no-store','X-Robots-Tag':'noindex, nofollow'};
  if(!db.prepare('SELECT 1 FROM calendar_feeds JOIN accounts ON accounts.id=calendar_feeds.account_id WHERE token=? AND password IS NOT NULL').get(token)){
    response.writeHead(404,headers);return response.end();
  }
  const state=JSON.parse(db.prepare('SELECT state FROM chapter_state WHERE id=1').get().state);
  const events=exportWindow(state.events).map(({id,title,start,end,location})=>({id,title,start,end,location}));
  const feed=calendarFile(events).replace('CALSCALE:GREGORIAN','CALSCALE:GREGORIAN\r\nX-WR-CALNAME:Middleboro DeMolay');
  response.writeHead(200,{...headers,'Content-Type':'text/calendar; charset=utf-8'});
  response.end(feed);
}
