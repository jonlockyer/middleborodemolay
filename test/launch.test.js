import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
function start(results){
  const origin='https://example.test',handlers={},waits=[],requests=[];
  const self={location:{origin},addEventListener:(id,handler)=>handlers[id]=handler};
  vm.runInNewContext(readFileSync('public/sw.js','utf8'),{
    self,URL,Response,AbortController,clearTimeout(){},
    setTimeout(fn,delay){if(delay!==7500){waits.push(delay);fn()}},
    async fetch(request){requests.push(request.url);const code=results.shift();if(!code)throw Error('offline');return new Response('page',{status:code})}
  });
  return {requests,waits,visit(path,method='GET',mode='navigate'){
    let result;
    handlers.fetch({request:{url:new URL(path,origin).href,method,mode},respondWith(promise){result=promise}});
    return result;
  }};
}
test('old and new launch links recover from connection loss and gateway errors',async()=>{
  for(const path of ['/?launch=home','/','/index.html']){
    const app=start([0,502,530,200]);
    assert.equal(await (await app.visit(path)).text(),'page');
    assert.deepEqual(app.waits,[900,2500,5000]);
    assert.equal(app.requests.length,4);
  }
});
test('persistent outages show auto retry and a manual link, never cached member data',async()=>{
  const app=start([502,502,502,502]);
  const page=await app.visit('/');
  assert.equal(page.headers.get('cache-control'),'no-store');
  const html=await page.text();
  assert.match(html,/http-equiv="refresh"/);assert.match(html,/Try now/);assert.match(html,/502/);
  assert.equal(app.visit('/api/state'),undefined);
  assert.equal(app.visit('/api/change','POST'),undefined);
  assert.equal(app.visit('/api/post-photo/example'),undefined);
  assert.equal(app.visit('https://other.test/'),undefined);
  assert.equal(app.requests.length,4);
});
test('startup modules retry failures without retrying access denials',async()=>{
  const app=start([502,200,403]);
  assert.equal((await app.visit('/app.js?v=chapter12','GET','cors')).status,200);
  assert.equal((await app.visit('/')).status,403);
  assert.equal(app.requests.length,3);
});
