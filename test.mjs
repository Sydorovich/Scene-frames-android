import assert from 'node:assert/strict';
import {illustrate} from './pipeline.mjs';
const sent=[],draws=[];
const api={plan:async()=> '["panorama","portrait"]', draw:async prompt=>{draws.push(prompt); return {imageId:prompt,mime:'image/png'}}, post:async body=>sent.push(body)};
await illustrate(api,2,()=>true);
assert.deepEqual(draws,['panorama','portrait']);
assert.equal(sent.length,2);
for (const [i,m] of sent.entries()) {assert.equal(m.extra.hidden,true);assert.equal(m.content,'');assert.equal(m.extra.attachments[0].image_id,draws[i])}
