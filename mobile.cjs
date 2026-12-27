const {chromium}=require('playwright-core'),fs=require('fs'),assert=require('node:assert/strict');
(async()=>{
const b=await chromium.launch({channel:'chrome',headless:true});try{
const p=await b.newPage({viewport:{width:360,height:740},isMobile:true,hasTouch:true});
const errors=[];p.on('pageerror',e=>errors.push(e.message));const posts=[];
await p.route('https://test.invalid/**',r=>{if(r.request().method()==='POST'){const body=r.request().postDataJSON();posts.push(body);return r.fulfill({json:body,status:201})}return r.fulfill({contentType:'text/html',body:'<meta name="viewport" content="width=device-width"><section></section><main></main>'})});
await p.goto('https://test.invalid/');
await p.evaluate(()=>{
 window.events={};window.draws=[];window.plans=[];const rows=[{id:'one',name:'test',model:'default'}];
 const api={list:async()=>rows,listConnections:async()=>rows,getModels:async()=>[{id:'second',label:'other'}],generate:async x=>{draws.push(x);return {imageId:x.prompt,imageDataUrl:'data:image/webp;base64,'}}};
 window.spindle={connections:api,imageGen:api,chats:{get:async()=>({id:'c'})},chat:{getMessages:async()=>[{role:'user',content:'SECRET',extra:{hidden:true}},{role:'assistant',content:'scene',id:'m'}]},generate:{raw:async x=>{plans.push(x);return {content:'["wide","near"]'}}},onFrontendMessage:f=>window.receive=f,sendToFrontend:m=>window.reply(m)};
 window.ctx={ui:{registerDrawerTab:()=>({root:document.querySelector('main'),destroy(){}}),registerInputBarAction:a=>{const el=document.createElement('button');el.innerHTML=a.iconSvg;el.title=a.label;document.querySelector('section').append(el);return {onClick:f=>el.onclick=f,destroy:()=>el.remove()}}},events:{on:(n,f)=>{events[n]=f;return ()=>delete events[n]}},getActiveChat:()=>({chatId:'c'}),onBackendMessage:f=>{window.reply=f},sendToBackend:m=>receive(m,'test-user')};
 window.fire=id=>events.GENERATION_ENDED({chatId:'c',messageId:'m',generationId:id,generationType:'normal'});
});
await p.addScriptTag({path:'dist/backend.js'});await p.addScriptTag({type:'module',content:fs.readFileSync('dist/frontend.js','utf8')+'\nwindow.dispose=setup(ctx);'});
await p.waitForSelector('section button');const sel=p.locator('select');for(const i of [0,2]){await sel.nth(i).selectOption('one');await sel.nth(i+1).selectOption('second')}
await sel.nth(4).selectOption('2');await p.fill('textarea','TEST_INSTRUCTION');await p.evaluate(()=>fire('off'));
const toggle=p.locator('section button');await toggle.tap();assert.match(await toggle.getAttribute('title'),/on/);
await p.evaluate(()=>fire('run'));await p.waitForFunction(()=>document.querySelector('[role=status]').textContent==='Done',null,{timeout:4000});
await toggle.tap();await p.evaluate(()=>fire('off2'));assert.equal(posts.length,1);assert(posts.every(m=>m.extra.hidden&&m.extra.attachments[0].mime_type==='image/webp'));
const state=await p.evaluate(()=>({draws,plans,width:document.documentElement.scrollWidth,icons:document.querySelectorAll('section svg').length}));assert.equal(state.width,360);assert.equal(state.icons,1);assert.equal(state.plans.length,1);assert.equal(state.plans[0].model,'second');assert(!JSON.stringify(state.plans).includes('SECRET'));assert(JSON.stringify(state.plans).includes('TEST_INSTRUCTION'));assert.deepEqual(state.draws.map(d=>d.prompt),['wide','near']);assert(state.draws.every(x=>x.model==='second'));await p.locator('summary').tap();await sel.nth(4).selectOption('1');await p.locator('details textarea').fill('city | traveler | crowd');
await p.getByText('Validate locally').tap();assert.equal(posts.length,1);
await p.getByText('Generate without LLM').tap();await p.waitForFunction(()=>draws.length===3&&document.querySelector('[role=status]').textContent==='Done',null,{timeout:4000});
assert.equal(posts.length,2);assert.equal(await p.evaluate(()=>plans.length),1);assert.equal(await p.evaluate(()=>draws.at(-1).prompt),'city | traveler | crowd');
await sel.nth(4).selectOption('5');await p.evaluate(()=>{spindle.generate.raw=async x=>{plans.push(x);return {content:['one','two','three','four','five'].join('\n<<<FRAME>>>\n')}}});
await p.getByText('Generate now').tap();await p.waitForFunction(()=>draws.length===8&&document.querySelector('[role=status]').textContent==='Done',null,{timeout:4000});
assert.equal(posts.length,3);assert.deepEqual(posts.map(m=>m.extra.attachments.length),[2,1,5]);assert.deepEqual(posts[2].extra.attachments.map(x=>x.image_id),['one','two','three','four','five']);assert.equal(await p.evaluate(()=>plans.length),2);assert.match(await p.evaluate(()=>plans.at(-1).messages[0].content),/exactly 5 standalone/);console.log('PASS manual paste 0 LLM + 1 image; series 1 LLM + 5 images');await p.evaluate(()=>window.dispose());assert.deepEqual(errors,[]);console.log('PASS Chrome mobile 360px: one toolbar SVG, on/off, model choices, instruction, history filter, grouped hidden posts, teardown');
}finally{await b.close()}})().catch(e=>{console.error(e);process.exitCode=1});