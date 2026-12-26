import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createServer} from 'node:http';
import sharp from 'sharp';
process.env.CHAPTER_DB=join(mkdtempSync(join(tmpdir(),'rooms-')),'db.sqlite');
delete process.env.APP_ORIGIN;
const {openDatabase}=await import('../lib/database.js');
const {changeChapter,snapshot,deleteMember}=await import('../lib/chapter.js');
const {createInvitation,activateAccount,newSession}=await import('../lib/accounts.js');
const {prepareAttachments,visiblePhoto}=await import('../lib/media.js');
const {api}=await import('../lib/api.js');

// One silent VP8 frame in a small WebM container.
async function clip(){
  const webp=await sharp({create:{width:80,height:60,channels:3,background:'#ff8844'}}).webp().toBuffer();
  const frame=webp.subarray(20,20+webp.readUInt32LE(16));
  const hex=s=>Buffer.from(s,'hex');
  function el(id,...parts){
    const b=Buffer.concat(parts.map(p=>typeof p==='string'?hex(p):p));
    return Buffer.concat([hex(id),Buffer.from([0x40+(b.length>>8),b.length&255]),b]);
  }
  const duration=Buffer.alloc(8);duration.writeDoubleBE(1000);
  return Buffer.concat([el('1a45dfa3','4286810142f7810142f2810442f38108',el('4282',Buffer.from('webm')),'4287810242858102'),
    el('18538067',el('1549a966','2ad7b1830f4240',el('4489',duration),el('4d80','5445'),el('5741','5445')),
    el('1654ae6b',el('ae','d7810173c58101838101',el('86',Buffer.from('V_VP8')),el('e0','b08150ba813c'))),
    el('1f43b675','e78100',el('a3','81000080',frame)))]);
}
test('role rooms, DM media, approvals, byte ranges, profile and deletion',async t=>{
  const db=openDatabase();(await import('../lib/push.js')).initializePush(db);
  const server=createServer((req,res)=>api(db,req,res,req.url));
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  t.after(()=>{server.close();db.close()});
  const origin='http://127.0.0.1:'+server.address().port;
  const password='Example-password-34';
  async function joinMember(name,group,owner=false){
    const email=name.toLowerCase()+'@example.org';
    const {code}=createInvitation(db,email,{group,office:''},owner);
    const id=await activateAccount(db,{email,code,name:name+' Member',password});
    const cookie='chapter-session='+newSession(db,id);
    const call=(path,body,extra={})=>fetch(origin+'/api/'+path,{headers:{cookie,origin,'Content-Type':'application/json',...extra},...(body?{method:'POST',body:JSON.stringify(body)}:{})});
    return {id,group,call,...(owner?{access:'owner'}:{})};
  }
  const a=await joinMember('First','DeMolays',true),b=await joinMember('Second','DeMolays'),c=await joinMember('Third','Advisors'),d=await joinMember('Fourth','Parents');
  const icon={type:'room-icon',id:'room-DeMolays',photo:Buffer.alloc(160*160*3,127).toString('base64')};
  assert.equal((await b.call('change',icon)).status,403);
  assert.equal((await c.call('change',icon)).status,403);
  const saved=await (await a.call('change',icon)).json();
  assert.ok(saved.roomIcon);
  assert.equal(snapshot(db,b).roomIcon,saved.roomIcon);
  assert.equal(snapshot(db,c).roomIcon,null);
  const url='photo/'+saved.roomIcon;
  assert.equal((await b.call(url)).status,200);
  assert.equal((await c.call(url)).status,404);
  assert.equal((await a.call('change',{...icon,photo:null})).status,200);
  assert.equal((await b.call(url)).status,404);
  const bytes=await clip(),video='video:'+bytes.toString('base64');
  const photo=(await sharp({create:{width:32,height:32,channels:3,background:'red'}}).jpeg().toBuffer()).toString('base64');
  await assert.rejects(prepareAttachments({photos:['video:bogus']}),{status:400});
  const send=(user,id)=>user.call('change',{type:'message',id,photos:[video,photo],eventId:'preset-mayflower-2030-06'});
  assert.equal((await send(c,'room-DeMolays')).status,404);
  assert.equal((await send(d,'room-Advisors')).status,404);
  assert.equal((await send(c,'room-Advisors')).status,200);
  assert.equal((await send(a,'room-DeMolays')).status,200);
  const read=p=>snapshot(db,p);
  const [m]=read(b).conversations['room-DeMolays'];
  assert.equal(m.photos.length,2);
  assert.equal(read(b).unread[0].sender,'room-DeMolays');
  assert(!read(c).conversations['room-DeMolays']);
  assert(!read(a).conversations['room-Advisors']);
  const path='post-photo/'+m.photos[0];
  const range=await b.call(path,null,{range:'bytes=2-15'});
  assert.equal(range.status,206);
  assert.equal(range.headers.get('content-type'),'video/webm');
  assert.deepEqual(Buffer.from(await range.arrayBuffer()),bytes.subarray(2,16));
  assert.equal((await c.call(path)).status,404);
  assert.equal((await b.call(path,null,{range:'bytes=999999-'})).status,416);
  assert.equal((await send(b,c.id)).status,200);
  const direct=Object.values(read(b).conversations).flat().find(msg=>msg.from===b.id);
  assert(!visiblePhoto(db,a,direct.photos[1]));
  assert(visiblePhoto(db,c,direct.photos[1]));
  changeChapter(db,a,{type:'member-role',id:b.id,group:'Parents',office:''});
  assert.equal((await b.call(path)).status,404);
  assert.equal((await b.call('change',{type:'post',photos:[video]})).status,200);
  const submission=read(c).submissions[0];
  assert(!visiblePhoto(db,d,submission.fields.photos[0]));
  changeChapter(db,c,{type:'approve',id:submission.id});
  assert(visiblePhoto(db,d,submission.fields.photos[0]));
  changeChapter(db,b,{type:'profile',name:'Second Member',bio:'Hi',interests:'Photography',phone:'555-0100',year:'2024'});
  assert.equal(read(c).members.find(p=>p.id===b.id).phone,'555-0100');
  assert.throws(()=>deleteMember(db,a),{status:409});
  assert.equal((await b.call('delete-account',{password:'wrong',confirm:'DELETE'})).status,403);
  assert.equal((await b.call('delete-account',{password,confirm:'DELETE'})).status,200);
  assert.equal((await b.call('state')).status,401);
  assert(!JSON.stringify(read(c)).includes('555-0100'));
  assert(!visiblePhoto(db,c,direct.photos[1]));
  assert(!visiblePhoto(db,c,submission.fields.photos[0]));
  deleteMember(db,a,c.id);
  assert.equal(read(c).members.find(p=>p.id===c.id).access,'owner');
});

test('ordinary members can create private chats and leave custom and official rooms',async t=>{
  const db=openDatabase();t.after(()=>db.close());
  const people=['amy','ben','cal','dee'].map((id,i)=>({id,group:i===0?'Parents':'DeMolays'}));
  const [a,b,c,d]=people;
  for(const p of people)db.prepare("INSERT INTO accounts(id,name,email,password,member_group) VALUES(?,?,?,'test',?)").run(p.id,p.id,p.id,p.group);
  const read=p=>snapshot(db,p),send=(p,type,fields)=>changeChapter(db,p,{type,...fields});
  assert.throws(()=>send(a,'create-room',{name:'Test',members:['missing']}),{status:400});
  const {createdRoom:id}=send(a,'create-room',{name:'Committee',members:[b.id,c.id,c.id]});
  const room=p=>read(p).rooms.find(r=>r.id===id);
  assert.deepEqual(room(b).ids,['amy','ben','cal']);
  assert(!room(d));
  const msg=changeChapter(db,a,{type:'message',id,body:'Update'},[{id:'example',jpeg:Buffer.from('image')}]);
  assert.deepEqual(msg.recipients,['ben','cal']);
  assert.equal(msg.roomName,'Committee');
  assert(!read(d).conversations[id]);
  assert.equal(read(b).unread[0].sender,id);
  assert(visiblePhoto(db,b,'example'));
  send(b,'leave-room',{id});
  assert(!visiblePhoto(db,b,'example'));
  assert(!room(b));assert(!read(b).conversations[id]);
  assert.equal(read(b).unread.length,0);
  assert.throws(()=>send(b,'message',{id,body:'no'}),{status:404});
  assert.throws(()=>send(b,'rejoin-room',{id}),{status:403});
  assert.deepEqual(send(a,'message',{id,body:'Again'}).recipients,['cal']);
  send(a,'leave-room',{id});assert(room(c).canEdit);
  send(c,'leave-room',{id});assert(!visiblePhoto(db,c,'example'));
  const official='room-DeMolays';
  send(b,'leave-room',{id:official});
  assert(!read(b).rooms.length);
  assert.deepEqual(send(c,'message',{id:official,body:'Hello'}).recipients,['dee']);
  assert.equal(read(b).unread.length,0);
  send(b,'rejoin-room',{id:official});
  assert(read(b).rooms[0].official);
  assert.equal(read(b).conversations[official].length,1);
});
