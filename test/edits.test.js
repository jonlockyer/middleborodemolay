import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createServer} from 'node:http';

process.env.CHAPTER_DB=join(mkdtempSync(join(tmpdir(),'rooms-')),'db.sqlite');
delete process.env.APP_ORIGIN;
const {openDatabase}=await import('../lib/database.js');
const {snapshot}=await import('../lib/chapter.js');
const {createInvitation,activateAccount,newSession}=await import('../lib/accounts.js');
const {api}=await import('../lib/api.js');

test('protected documents and message revisions',async t=>{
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
  const {mkdirSync,writeFileSync}=await import('node:fs');
  const dir=join(process.env.CHAPTER_DB,'..','library');
  mkdirSync(dir);
  for(const name of ['drive.json','catalog.json','0.pdf','doc0-1.jpg','cover0.jpg']){
    writeFileSync(join(dir,name),'fixture');
    const path=name==='drive.json'?'library/drive':name==='catalog.json'?'library':'library/'+name;
    assert.equal((await fetch(origin+'/api/'+path)).status,401);
    const result=await d.call(path);
    assert.equal(result.headers.get('cache-control'),'private, no-store');
    assert.equal(await result.text(),'fixture');
  }
  assert.equal((await a.call('library/db.sqlite')).status,404);
  for(const id of [b.id,'room-DeMolays']){
    const result=await (await a.call('change',{type:'message',id,body:'first'})).json();
    const [thread,rows]=Object.entries(result.conversations).find(([,v])=>v.at(-1)?.body==='first');
    const edit={type:'edit-message',id:rows.at(-1).id,thread,body:'second'};
    assert.equal((await b.call('change',edit)).status,403);
    assert.equal((await c.call('change',edit)).status,403);
    assert.equal((await a.call('change',edit)).status,200);
    assert.equal((await a.call('change',{...edit,body:'third'})).status,200);
    const last=()=>snapshot(db,b).conversations[thread].at(-1);
    assert.equal(last().originalBody,'first');
    assert.equal(last().body,'third');
    assert.ok(last().edited);
    const undo={...edit,type:'unsend-message'};
    assert.equal((await b.call('change',undo)).status,403);
    assert.equal((await a.call('change',undo)).status,200);
    assert.ok(last().unsent);
    assert.equal(last().originalBody,undefined);
    assert.equal(last().body,'Message unsent');
    assert.equal(snapshot(db,b).unread.some(x=>x.item===edit.id),false);
    assert.equal((await a.call('change',edit)).status,404);
  }
});
