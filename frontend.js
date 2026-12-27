import {illustrate,parseFrames} from './pipeline.mjs';
export function setup(ctx){
  const pending=new Map();let seq=0,dead=false,epoch=0,busy=false,key,c,action;
  const session=Date.now()+'-'+Math.random();
  const off=ctx.onBackendMessage(p=>pending.get(p?.id)?.(p));
  function call(op,fields={}){
    return new Promise((resolve,reject)=>{
      const id=session+'-'+ ++seq;
      const timer=setTimeout(()=>done({error:'Timeout: '+op}),op==='init'?20000:240000);
      function done({data,error}){clearTimeout(timer);pending.delete(id);error?reject(Error(error)):resolve(data)}
      pending.set(id,done);
      try{ctx.sendToBackend({id,op,...fields})}catch(e){done({error:e.message})}
    });
  }
  const icon=on=>`<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.8" fill="none" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="16" rx="3"/><circle cx="9" cy="9" r="1.3"/><path d="M4 17l5-5 3 3 4-5 5 6"/>${on?'':'<path d="M2 2l20 20"/>'}</svg>`;
  const tab=ctx.ui.registerDrawerTab({id:'frames',title:'Scene Frames',shortName:'Frames',iconSvg:icon(true)});
  const box=document.createElement('div');tab.root.append(box);
  box.style.cssText='display:grid;gap:12px;padding:14px;min-width:0;overflow:auto;max-height:100%;color:inherit';
  function el(tag,text,parent=box){const node=document.createElement(tag);node.textContent=text;parent.append(node);return node}
  const status=el('div','Loading profiles…');status.setAttribute('role','status');
  function note(text){status.textContent=text}
  function flash(text){note(text);const toast=el('div',text,document.body);toast.style.cssText='position:fixed;bottom:22%;left:50%;transform:translateX(-50%);background:#20252e;color:white;z-index:2147483646;border-radius:16px;padding:8px 14px;pointer-events:none;font-size:14px;text-align:center;max-width:85vw';setTimeout(()=>toast.remove(),2300)}
  const fields={};
  function field(key,title,tag='select'){
    const label=el('label',title);const elem=el(tag,'',label);
    elem.style.cssText='display:block;width:100%;box-sizing:border-box;font:inherit;font-size:16px;color:inherit;background:var(--lumiverse-fill,transparent);border:1px solid var(--lumiverse-border,#888);border-radius:10px;padding:9px;margin-top:5px';
    fields[key]=elem;return elem;
  }
  for(const [k,name] of [['text','Text'],['image','Image']]){
    field(k,name+' · connection');field(k+'Model',name+' · model');
  }
  const count=field('count','Frames per reply');for(let i=1;i<=5;i++)count.add(new Option(i,i));
  const depth=field('depth','Recent messages (1–200)','input');depth.type='number';depth.min=1;depth.max=200;
  const instruction=field('instruction','Text model instructions','textarea');instruction.rows=6;
  el('small','Auto runs after a new reply in the open chat. Each frame uses a separate image request. Hidden messages are excluded.');
  function button(text,fn){const b=el('button',text);b.style.cssText='background:var(--lumiverse-fill,#48505a);color:inherit;padding:12px;border:0;border-radius:10px';b.onclick=fn;return b}
  function save(){
    if(!c)return false;
    const v=Object.fromEntries(Object.entries(fields).map(([k,f])=>[k,f.value.trim()]));
    if(Object.values(v).some(x=>!x)||!depth.checkValidity()){flash('Complete the Scene Frames settings');return false}
    c={...v,depth:+v.depth,count:+v.count,on:c.on};localStorage.setItem(key,JSON.stringify(c));note('Saved');return true;
  }
  button('Save',save);button('Generate now',()=>{if(save())start()});button('Refresh profiles',init);
  function register(){
    action?.destroy();
    action=ctx.ui.registerInputBarAction({id:'toggle_frames',label:'Illustrations: '+(c?.on?'on':'off'),iconSvg:icon(c?.on),enabled:true});
    action.onClick(()=>{
      if(!c)return flash('Open Scene Frames');
      if(!c.on&&!save())return;
      c.on=!c.on;epoch++;localStorage.setItem(key,JSON.stringify(c));register();flash(c.on?'Illustrations on':'Illustrations off');
    });
  }
  async function init(){
    try{
      const data=await call('init');if(dead)return;
      key='scene_frames.v1.'+data.userId;
      c=JSON.parse(localStorage.getItem(key)||'null')||{count:1,depth:12,on:false,instruction:'Illustrate the latest scene. Keep appearance, outfits, lighting and location consistent. Write detailed English visual prompts with composition and character actions.'};
      for(const k of ['depth','count','instruction'])fields[k].value=c[k];
      for(const k of ['text','image']){
        const select=fields[k],model=fields[k+'Model'],rows=data[k];select.replaceChildren(new Option('Choose a profile',''));
        for(const row of rows)select.add(new Option(row.name+' · '+row.model,row.id));
        select.value=c[k]||'';
        select.onchange=async()=>{
          const profile=select.value,row=rows.find(x=>x.id===profile);model.replaceChildren();if(!row)return;
          const add=(id,label)=>{if(id&&![...model.options].some(o=>o.value===id))model.add(new Option(label||id,id))};
          add(row.model);if(profile===c[k]&&c[k+'Model']){add(c[k+'Model']);model.value=c[k+'Model']}
          try{const choices=await call('models',{kind:k,profile});if(profile===select.value)for(const m of choices)add(m.id,m.label)}catch{note('Model list unavailable. Using the saved or default model.')}
        };select.onchange();
      }
      if(!fields.image.value||!fields.text.value)c.on=false;
      register();note(c.on?'Auto on':'Auto off');
    }catch(e){note(e.message)}
  }
  const repair=el('details','');el('summary','Review or edit prompts',repair);
  el('p','Paste the model response. Separate frames with a blank line or a line containing <<<FRAME>>>. Running again incurs charges for the entire image series.',repair);
  const raw=el('textarea','',repair);raw.rows=6;raw.style.cssText='width:100%;box-sizing:border-box;font-size:16px';
  const info=el('div','',repair);
  function validate(){try{const list=parseFrames(raw.value,+count.value);info.textContent=`Frames detected: ${list.length}`;return true}catch(e){info.textContent=e.message;return false}}
  repair.append(button('Validate locally',validate),button('Generate without LLM',()=>{if(validate()&&save())start(null,raw.value)}));
  let last;
  async function start(event,manual){
    const chatId=ctx.getActiveChat()?.chatId;
    if(!chatId)return flash('Open a chat');
    if(busy)return;
    const token=epoch,active=()=>!dead&&token===epoch&&chatId===ctx.getActiveChat()?.chatId;
    const args={chatId,c:{...c},messageId:event?.messageId};busy=true;
    try{
      note('Preparing prompts…');
      await illustrate({plan:async()=>{
        const text=manual??await call('plan',args);
        if(active())try{parseFrames(text,args.c.count)}catch(e){raw.value=typeof text==='string'?text:'';repair.open=true;info.textContent=e.message;throw e}
        return text;
      },draw:(prompt,i)=>{note(`Frame ${i+1} / ${args.c.count}`);return call('draw',{...args,prompt})},post:async body=>{
        const response=await fetch('/api/v1/chats/'+encodeURIComponent(chatId)+'/messages',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
        if(!response.ok)throw Error('Posting: HTTP '+response.status);
        const msg=await response.json();
        const saved=msg.extra?.attachments,expected=body.extra.attachments;
        if(msg.extra?.hidden!==true||saved?.length!==expected.length||expected.some((item,i)=>saved[i]?.image_id!==item.image_id))
          throw Error('Could not confirm all frames were saved in order and excluded from context');
      }},args.c.count,active);
      if(active())note('Done');
    }catch(e){if(active())flash(e.message)}finally{busy=false}
  }
  const unsub=ctx.events.on('GENERATION_ENDED',e=>{
    if(!c?.on||busy||e.error||!e.messageId||e.chatId!==ctx.getActiveChat()?.chatId||(e.generationType&&e.generationType!=='normal')||last===(e.generationId||e.messageId))return;
    last=e.generationId||e.messageId;start(e);
  });
  const switchOff=ctx.events.on('CHAT_SWITCHED',()=>{epoch++;raw.value='';info.textContent='';repair.open=false});
  register();init();
  return ()=>{dead=true;epoch++;unsub();switchOff();off?.();action.destroy();tab.destroy();for(const done of pending.values())done({error:'Stopped'})};
}