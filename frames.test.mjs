import {test} from 'node:test';
import assert from 'node:assert/strict';
import {illustrate} from './pipeline.mjs';
async function check(text,want){
  const draws=[],posts=[];let calls=0;
  await illustrate({plan:async()=>{calls++;return text},draw:async prompt=>{draws.push(prompt);return {imageId:String(draws.length),mime:'image/png'}},post:async m=>posts.push(m)},want.length,()=>true);
  assert.equal(calls,1);assert.deepEqual(draws,want);assert.equal(posts.length,1);assert.equal(posts[0].extra.attachments.length,want.length);assert(posts.every(m=>m.extra.hidden));
}
test('raw single NovelAI prompt',()=>check('ballroom, warm light | guest | crowd',['ballroom, warm light | guest | crowd']));
for(let n=1;n<=5;n++){
  const frames=Array.from({length:n},(_,i)=>`angle ${i}, city | traveler | crowd`);
  test(`${n} separated frames`,()=>check(frames.join('\r\n<<<FRAME>>>\r\n'),frames));
  test(`${n} paragraphs`,()=>check(frames.join('\n\n'),frames));
  test(`${n} numbered`,()=>check(frames.map((x,i)=>`**Prompt ${i+1}:** ${x}`).join('\n'),frames));
}
test('legacy JSON',()=>check('```json\n{"prompts":["one","two"]}\n```',['one','two']));
test('unambiguous failure before spending',async()=>{
 for(const [text,n] of [['',1],['["broken',1],['a\n\nb',3],['a\n<<<FRAME>>>\nb',1],['a\n\nA',2],["I can't help with that",1]]){
  let draws=0;await assert.rejects(illustrate({plan:async()=>text,draw:async()=>{draws++}},n,()=>true),/Model|Response|Frame/);assert.equal(draws,0);
 }
});