import assert from 'node:assert/strict';
import test from 'node:test';
import { clipboardImage, validSnipSession, RECTANGLE_SNIP } from './snip-clipboard.mjs';

test('the fixed Windows launcher requests rectangle mode only', () => {
  const url = new URL(RECTANGLE_SNIP);
  assert.equal(url.protocol,'ms-screenclip:');
  assert.equal(url.hostname,'capture');
  assert.equal(url.pathname,'/image');
  assert.deepEqual([...url.searchParams.keys()],['rectangle','enabledModes']);
  assert.equal(url.searchParams.get('enabledModes'),'RectangleSnip');
});
test('only bytes of supported bounded clipboard images are read, never text', async () => {
  const requests = [];
  const item = {
    types:['text/plain','image/png'],
    getType(type) { requests.push(type); return new Blob(['known bytes'], {type}); },
  };
  const base = await clipboardImage({read: async()=>[item]});
  assert.match(base.digest,/^[a-f0-9]{64}$/u);
  assert.equal((await clipboardImage({read:async()=>[item]})).digest,base.digest);
  assert.deepEqual(requests,['image/png','image/png']);
  assert.equal(await clipboardImage({read:async()=>[{types:['text/plain'],getType(){throw new Error('Unexpected text read');}}]}),null);
  await assert.rejects(clipboardImage({read:async()=>[{types:['image/png'],getType:async()=>({size:13*1024*1024})}]}),/unsupported/i);
});
test('arming state accepts only a short session and no image payload',()=>{
  const token=crypto.randomUUID(), now=123456;
  assert.equal(validSnipSession({token,expires:now+75_000,previous:null},now),true);
  assert.equal(validSnipSession({token,expires:now-1,previous:null},now),false);
  assert.equal(validSnipSession({token,expires:now+75_001,previous:null},now),false);
  assert.equal(validSnipSession({token,expires:now+10,previous:'data:image/png;base64,fake'},now),false);
});
