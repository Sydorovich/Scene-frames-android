function unpack(text,count){
  if(typeof text!=='string'||!text.trim())throw Error('Model returned an empty response');
  const s=text.replace(/\r\n?/g,'\n').trim().replace(/^<think>[\s\S]*?<\/think>/i,'').trim()
    .replace(/^```(?:json|text|plaintext)?\s*\n?([\s\S]*?)\n?```$/i,'$1').trim();
  if(!s||/^<think>|^```/i.test(s))throw Error('Response empty or incomplete');
  // Recognize JSON containers without breaking NovelAI weights like {sunlight}.
  if(/^(?:\[\s*["{\]]|\{\s*"|"[\s\S]*"$)/.test(s)){
    let value;
    try{value=JSON.parse(s)}catch{throw Error('Response: invalid JSON. Edit the text manually.')}
    const list=value?.prompts??value?.frames??value;
    return (Array.isArray(list)?list:[list]).map(v=>v?.prompt??v);
  }
  const blocks=s.split(/^[ \t]*(?:<<<FRAME>>>|---+)[ \t]*$/im);
  const label=/^[ \t]*(?:#{1,4}\s*)?(?:\*\*)?(?:(?:prompt|frame|scene|\u043f\u0440\u043e\u043c\u043f\u0442|\u0441\u0446\u0435\u043d\u0430|\u043a\u0430\u0434\u0440)\s*#?\d*|\d+)[.):：-](?:\*\*)?(?:[ \t]+|\n|$)/gim;
  if(blocks.length>1)return blocks.map(x=>x.trim().replace(label,''));
  const matches=[...s.matchAll(label)];
  if(matches.length&&matches[0].index===0)return matches.map((m,i)=>s.slice(m.index+m[0].length,matches[i+1]?.index));
  const paragraphs=s.split(/\n[ \t]*\n+/);
  if(count>1&&paragraphs.length===1)return s.split('\n');
  return paragraphs;
}
export function parseFrames(text,count){
  const prompts=unpack(text,count).map(x=>typeof x==='string'?x.trim():'');
  if(prompts.length!==count)throw Error(`Response: frames found ${prompts.length}, expected ${count}. Separate frames with a line containing <<<FRAME>>>`);
  const seen=new Set();
  for(const [i,p] of prompts.entries()){
    if(!p||p.length>10000)throw Error(`Frame ${i+1}: empty or longer than 10,000 characters`);
    if(/^(?:i (?:can[’']t|cannot|am unable|apologize)|i[’']m sorry|sorry[,!]|\u044f \u043d\u0435 \u043c\u043e\u0433\u0443|\u0438\u0437\u0432\u0438\u043d\u0438\u0442\u0435[,!]|error:)/i.test(p))throw Error('Model returned a refusal or error');
    const key=p.toLowerCase().replace(/\s+/g,' ');
    if(seen.has(key))throw Error(`Model repeated a prompt at frame ${i+1}`);
    seen.add(key);
  }
  return prompts;
}
export async function illustrate(api,count,active){
  if(!Number.isInteger(count)||count<1||count>5) throw Error('Choose 1–5 frames');
  const text=await api.plan();
  if(!active())return;
  const prompts=parseFrames(text,count);
  const attachments=[];
  for(const [i,prompt] of prompts.entries()){
    if(!active()) return;
    const {imageId,mime}=await api.draw(prompt,i);
    if(!active()) return;
    if(!imageId) throw Error('Lumiverse did not save the image');
    attachments.push({type:'image',image_id:imageId,mime_type:mime,original_filename:`scene-${i+1}.${mime.split('/')[1]}`});
  }
  if(active())await api.post({name:'Scene Frames',is_user:false,content:'',extra:{hidden:true,scene_frames:true,attachments}});
}
