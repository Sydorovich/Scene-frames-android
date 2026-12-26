import assert from 'node:assert/strict';
import {illustrate} from './pipeline.mjs';
let on=true, draws=0;
await illustrate({plan:async()=>'["a","b"]',draw:async()=>{draws++;on=false;return {imageId:'a',mime:'image/png'}},post:()=>assert.fail('posted after switch off')},2,()=>on);
assert.equal(draws,1);
for(const count of [0,6,1.5,2]) await assert.rejects(illustrate({plan:async()=>'["a","A"]'},count,()=>true),/Выберите|Модель/);
