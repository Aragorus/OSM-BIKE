import test from 'node:test';
import assert from 'node:assert/strict';
import {retryDelay,createSourceFetcher} from '../scripts/source-requests.mjs';

test('Retry-After accepts seconds and HTTP dates',()=>{
  assert.equal(retryDelay('120',0),120000);
  assert.equal(retryDelay('Thu, 01 Jan 1970 00:02:00 GMT',30000),90000);
  assert.equal(retryDelay(null,0),60000);
  assert.equal(retryDelay('invalid',0),60000);
});
test('429 cooldown is saved and honored before retry; successful requests are paced',async()=>{
  let time=0;const calls=[],saved=[],messages=[];
  const get=createSourceFetcher({now:()=>time,sleep:async ms=>{time+=ms;},onCooldown:until=>saved.push(until),onWait:message=>messages.push(message),
    fetcher:async()=>{calls.push(time);return calls.length===1?new Response('busy',{status:429,headers:{'Retry-After':'120'}}):new Response('ok');}});
  assert.equal((await get('https://wago.tools/example')).status,200);
  await get('https://wago.tools/another');
  assert.deepEqual(calls,[0,120000,122500]);assert.deepEqual(saved,[120000]);assert.equal(messages.length,1);
});
test('persisted cooldown survives restarting the command',async()=>{
  let time=1000;let requestedAt;
  const get=createSourceFetcher({now:()=>time,notBefore:60000,sleep:async ms=>{time+=ms;},fetcher:async()=>{requestedAt=time;return new Response('ok');}});
  await get('https://wago.tools/example');assert.equal(requestedAt,60000);
});
test('rate-limit retries stop at a bounded count',async()=>{
  let time=0,calls=0;
  const get=createSourceFetcher({now:()=>time,sleep:async ms=>{time+=ms;},fetcher:async()=>{calls++;return new Response('busy',{status:429});}});
  await assert.rejects(get('https://wago.tools/example'),/after 8 retries/);assert.equal(calls,9);
});

test('download-body failures retry the whole transfer without returning partial bytes',async()=>{
  let time=0,calls=0;const messages=[];
  const get=createSourceFetcher({now:()=>time,sleep:async ms=>{time+=ms;},onWait:message=>messages.push(message),fetcher:async()=>{
    calls++;
    return calls===1?new Response(new ReadableStream({start(controller){controller.error(Error('body timed out'));}})):new Response('complete');
  }});
  const data=await get('https://wago.tools/example',r=>r.text());
  assert.equal(data,'complete');assert.equal(calls,2);assert.equal(messages.length,1);
});

test('repeated body failures stop with the file URL and reason',async()=>{
  let time=0,calls=0;
  const get=createSourceFetcher({now:()=>time,sleep:async ms=>{time+=ms;},fetcher:async()=>{calls++;return new Response('bad');}});
  await assert.rejects(get('https://wago.tools/example',async()=>{throw Error('truncated body');}),/after 3 attempts.*example.*truncated body/);
  assert.equal(calls,3);
});
