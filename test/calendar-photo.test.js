import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {inflateSync} from 'node:zlib';
import {exportWindow,calendarFile} from '../public/export.js';
process.env.CHAPTER_DB=join(mkdtempSync(join(tmpdir(),'chapter-export-')),'test.sqlite');
const {openDatabase}=await import('../lib/database.js');
const {snapshot,changeChapter}=await import('../lib/chapter.js');
const {newSession}=await import('../lib/accounts.js');
const {api}=await import('../lib/api.js');

test('rolling four Eastern months, merged meetings, stable UIDs and escaped calendar fields',()=>{
  const now=new Date('2026-10-31T16:00:00Z');
  const meeting=exportWindow([],now)[0];
  const items=exportWindow([{...meeting,title:'Updated, meeting; 🎉'.repeat(6)},
    {...meeting,id:'past',end:'2026-10-30T17:00Z',start:'2026-10-30T16:00Z'},
    {...meeting,id:'inside',start:'2027-02-28T16:59Z',end:'2027-02-28T18:00Z'},
    {...meeting,id:'outside',start:'2027-02-28T17:00Z',end:'2027-02-28T18:00Z'}],now);
  assert.equal(items.filter(e=>e.id===meeting.id).length,1);
  assert.equal(items.at(-1).id,'inside');
  assert(!items.some(e=>['outside','past'].includes(e.id)));
  const ics=calendarFile(items,now);
  assert.equal(ics.match(/BEGIN:VEVENT/g).length,items.length);
  assert(ics.includes('Updated\\, meeting\\;'));
  assert(ics.split('\r\n').every(line=>Buffer.byteLength(line)<=75));
  assert(ics.includes('UID:'+meeting.id+'@members.jonblocked.com'));
  assert(ics.includes('DTSTART:20270228T165900Z'));
});

test('download history is per member, repeat-safe, and restricted to public events',t=>{
  const db=openDatabase(); t.after(()=>db.close());
  for(const id of ['alice','bob']) db.prepare("INSERT INTO accounts(id,email,name,member_group,password) VALUES (?,?,?,'DeMolays','placeholder')").run(id,id,id);
  const alice={id:'alice'},bob={id:'bob'};
  const ids=exportWindow([]).map(e=>e.id);
  for(let i=0;i<2;i++)changeChapter(db,alice,{type:'calendar-export',ids});
  assert.equal(snapshot(db,alice).exported.length,ids.length);
  assert.deepEqual(snapshot(db,bob).exported,[]);
  assert.throws(()=>changeChapter(db,alice,{type:'calendar-export',ids:['unpublished']}),{status:400});
});

test('photo reads require sign-in, invalid pixel data is rejected and removal invalidates the URL',async t=>{
  const db=openDatabase();t.after(()=>db.close());
  for(const id of ['alice','bob']) db.prepare("INSERT OR IGNORE INTO accounts(id,email,name,member_group,password) VALUES (?,?,?,'DeMolays','placeholder')").run(id,id,id);
  const a={id:'alice'},profile={type:'profile',name:'Alice Example'};
  const rgb=Buffer.alloc(160*160*3, 127);
  assert.throws(()=>changeChapter(db,a,{...profile,photo:'invalid'}),{status:400});
  changeChapter(db,a,{...profile,photo:rgb.toString('base64')});
  const version=snapshot(db,a).members.find(m=>m.id===a.id).photo;
  const token=newSession(db,'bob');
  async function read(cookie){
    const result={writeHead(status){this.status=status},end(value){this.body=value}};
    await api(db,{method:'GET',headers:{cookie}},result,'/api/photo/'+version);
    return result;
  }
  assert.equal((await read('')).status,401);
  const cookie='chapter-session='+token;
  const res=await read(cookie);
  assert.equal(res.status,200);
  const png=Buffer.from(res.body);
  assert.equal(png.readUInt32BE(16),160);
  assert.equal(inflateSync(png.subarray(41,41+png.readUInt32BE(33))).length,160*481);
  changeChapter(db,a,{...profile,photo:null});
  assert.equal((await read(cookie)).status,404);
});
