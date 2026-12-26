import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import vm from 'node:vm';
import {generateVAPIDKeys,generateRequestDetails} from 'web-push';
process.env.CHAPTER_DB=join(mkdtempSync(join(tmpdir(),'dm-push-')),'test.sqlite');
process.env.APP_ORIGIN='https://members.example.org';
const {openDatabase}=await import('../lib/database.js');
const {initializePush,subscribe,pushStatus,deliverMessage}=await import('../lib/push.js');
const {changeChapter,snapshot}=await import('../lib/chapter.js');

test('private message preview goes only to opted-in current recipient sessions and opens the matching thread',async t=>{
  const db=openDatabase();t.after(()=>db.close());
  initializePush(db);
  const author={id:'sender',name:'Taylor Example'},recipient={id:'reader'};
  for(const id of ['sender','reader','other']){
    db.prepare("INSERT INTO accounts(id,name,email,password,member_group) VALUES(?,?,?,'test','DeMolays')").run(id,id===author.id?author.name:id,id);
  }
  const device=name=>({endpoint:'https://fcm.googleapis.com/fcm/send/test:'+name,keys:{
    p256dh:generateVAPIDKeys().publicKey,auth:Buffer.alloc(16).toString('base64url')}});
  for (const [name,id] of [['alice','sender'],['bob','reader'],['legacy','reader'],['expired','reader'],['unrelated','other']]){
    db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(name,id,Date.now()+(name==='expired'?-60000:3600000));
    subscribe(db,name,device(name),name==='legacy'?undefined:{events:false,messages:true});
  }
  assert.equal(pushStatus(db,'legacy').messages,false);
  assert.equal(pushStatus(db,'bob').events,false);
  const message=changeChapter(db,author,{type:'message',id:'reader',body:'Hello! '+'a'.repeat(150)});
  const sent=[];
  await deliverMessage(db,'reader',message,(sub,payload,opts)=>{
    assert(generateRequestDetails(sub,payload,opts).body.length);
    sent.push([sub.endpoint,JSON.parse(payload)]);
  });
  assert.equal(sent.length,1);
  const [[endpoint,body]]=sent;
  assert(endpoint.endsWith(':bob'));
  assert.equal(body.sender,author.name);
  assert.equal(body.preview,'Hello! '+'a'.repeat(93)+'…');
  let title,notification,url;
  const handlers={};
  const self={addEventListener:(type,fn)=>handlers[type]=fn,registration:{showNotification:(n,o)=>{title=n;notification=o}},clients:{openWindow:link=>url=link}};
  vm.runInNewContext(readFileSync('public/sw.js','utf8'),{self});
  handlers.push({data:{json:()=>body},waitUntil(){}});
  assert.equal(title,author.name);
  assert.equal(notification.body,body.preview);
  await deliverMessage(db,'reader',{...message,roomName:'Planning'},(sub,payload)=>{
    handlers.push({data:{json:()=>JSON.parse(payload)},waitUntil(){}});
    assert.equal(title,'Group · Planning — '+author.name);
    assert.equal(notification.body,body.preview);
  });
  handlers.notificationclick({notification:{...notification,close(){}},waitUntil(){}});
  assert.equal(url,'/#messages/'+message.id);
  const source=readFileSync('public/app.js','utf8');
  const context={data:snapshot(db,recipient),location:{hash:url.slice(1),pathname:'/',search:''},history:{replaceState(){}},contacts:()=>[{id:'other'},author],threadKey:id=>['reader',id].sort().join(':')};
  vm.runInNewContext(source.slice(source.indexOf('function openMessageLink'),source.indexOf('function notificationsPage'))+';openMessageLink()',context);
  assert.equal(context.activeContact,'sender');
  assert.equal(context.mobileConversation,true);
  assert.equal(context.view,'messages');
  await deliverMessage(db,'reader',message,()=>{throw {statusCode:410}});
  assert.equal(pushStatus(db,'bob').enabled,false);
  assert.equal(pushStatus(db,'legacy').enabled,true);
});

test('prompt appears after sign-in once per tab without requesting native permission until a tap',()=>{
  const source=readFileSync('public/app.js','utf8');
  const seen=new Set(),prompts=[];
  const context={preview:false, data:{memberId:'one',push:{publicKey:'key',enabled:false}},navigator:{serviceWorker:{}},
    window:{Notification:{permission:'default'},PushManager:{}},location:{hash:''},document:{hidden:false},dialog:{open:false},
    installPlatform:()=>'',sessionStorage:{getItem:k=>seen.has(k),setItem:k=>seen.add(k)},icon:()=>'',showDialog:(title,html)=>prompts.push(html)};
  context.Notification=context.window.Notification;
  vm.runInNewContext(source.slice(source.indexOf('function canPush'),source.indexOf('async function togglePush')),context);
  context.offerAlerts();context.offerAlerts();
  assert.equal(prompts.length,1);
  assert.match(prompts[0],/name="events" checked>/);
  assert.match(prompts[0],/name="messages" checked>/);
  context.data.push={publicKey:'key',enabled:true,events:true,messages:false};
  assert.doesNotMatch(context.pushPanel(),/name="messages" checked>/);
  context.data.push.enabled=false;
  assert.match(prompts[0],/lock screen/);
  context.data.memberId='two';context.window.Notification.permission='denied';context.offerAlerts();
  context.window.Notification.permission='default';context.installPlatform=()=>'Apple';context.offerAlerts();
  context.installPlatform=()=>'';context.data.push.enabled=true;context.offerAlerts();
  assert.equal(prompts.length,1);
});
