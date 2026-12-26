import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {meetingPlan} from '../public/notebook.js';
process.env.CHAPTER_DB=join(mkdtempSync(join(tmpdir(),'agenda-')),'test.sqlite');
const {openDatabase}=await import('../lib/database.js');
const {notebook}=await import('../lib/notebook.js');
const {changeChapter,snapshot}=await import('../lib/chapter.js');

test('MC agendas have nine editable sections, calendar context, role checks and stale edit protection',t=>{
  const db=openDatabase();t.after(()=>db.close());
  const mc={id:'mc',group:'DeMolays',office:'MC'};
  const date='2027-02-12',read={action:'load',date};
  const plan=meetingPlan([{id:'past',start:'2027-02-12T01:00:00Z'},{id:'future',start:'2027-02-14T15:00:00Z'}],date);
  assert(plan.past.some(e=>e.id==='past'));
  assert(plan.future.some(e=>e.id==='future'));
  assert.equal(plan.agenda.length,9);
  plan.agenda[6].notes='Private planning text';
  const save={action:'save',date,revision:0,agenda:plan.agenda};
  for(const account of [{group:'Advisors'},{access:'owner'},{group:'DeMolays',office:'SC'}]){
    for(const action of [read,save])assert.throws(()=>notebook(db,account,action),{status:403});
  }
  notebook(db,mc,save);
  assert.deepEqual(notebook(db,mc,read).agenda,plan.agenda);
  assert.equal(notebook(db,mc,{...read,date:'2027-02-13'}).agenda,null);
  assert.throws(()=>notebook(db,mc,save),{status:409});
  assert.throws(()=>notebook(db,mc,{...read,date:'2027-02-31'}),{status:400});
  assert(!JSON.stringify(snapshot(db,mc)).includes('Private planning text'));
});

test('DM photo references require publication and stay within the conversation',t=>{
  const db=openDatabase();t.after(()=>db.close());
  for(const id of ['one','two','three'])db.prepare("INSERT INTO accounts(id,name,email,password,member_group) VALUES(?,?,?,'test','DeMolays')").run(id,id,id);
  const author={id:'one'},advisor={id:'three',group:'Advisors'};
  changeChapter(db,author,{type:'post',body:'Test'},[{id:'photo-one',jpeg:Buffer.from('test')}]);
  const item=snapshot(db,advisor).submissions[0];
  const body={type:'message',id:'two',photoRef:{source:'post',id:item.fields.photos[0]}};
  assert.throws(()=>changeChapter(db,author,body),{status:400});
  changeChapter(db,advisor,{type:'approve',id:item.id});
  changeChapter(db,author,body);
  assert.deepEqual(Object.values(snapshot(db,{id:'two'}).conversations).flat().at(-1).photoRef,body.photoRef);
  assert(!JSON.stringify(snapshot(db,advisor).conversations).includes('photoRef'));
});
