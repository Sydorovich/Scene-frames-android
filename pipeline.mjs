export async function illustrate(api,count,active){
  if(!Number.isInteger(count)||count<1||count>5) throw Error('Выберите 1–5 кадров');
  const text=await api.plan();
  let prompts;
  try {prompts=JSON.parse(text.trim().replace(/^```(?:json)?\s*|\s*```$/gi,'' )).map(x=>x.trim())} catch {}
  if(!prompts || prompts.length!==count || prompts.some(x=>!x || x.length>10000) || new Set(prompts.map(x=>x.toLowerCase())).size!==count)
    throw Error('Модель не вернула нужное число разных промптов');
  for(const [i,prompt] of prompts.entries()){
    if(!active()) return;
    const {imageId,mime}=await api.draw(prompt,i);
    if(!active()) return;
    if(!imageId) throw Error('Lumiverse не сохранил изображение');
    await api.post({name:'Scene Frames',is_user:false,content:'',extra:{hidden:true,scene_frames:true,attachments:[{type:'image',image_id:imageId,mime_type:mime,original_filename:`scene-${i+1}.${mime.split('/')[1]}`}]}});
  }
}
