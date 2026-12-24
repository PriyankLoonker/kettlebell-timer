// Video upload: several clips at once, made smaller on the phone. Loaded after inbox.js.
let clips=[],sending=false;
const MB=1048576,mb=n=>n<MB*10?(n/MB).toFixed(1)+' MB':Math.round(n/MB)+' MB';
const b64=blob=>new Promise((ok,no)=>{const r=new FileReader();r.onload=()=>ok(r.result.slice(r.result.indexOf(',')+1));r.onerror=()=>no(Error('could not read the video'));r.readAsDataURL(blob)});
const lib=()=>import('./vendor/mediabunny-1.66.6.min.mjs');

async function inspect(file){
  const m=await lib(),input=new m.Input({source:new m.BlobSource(file),formats:m.ALL_FORMATS}),v=await input.getPrimaryVideoTrack();
  if(!v)throw Error('no video found');
  const s=await v.computePacketStats(120),w=await v.getDisplayWidth(),h=await v.getDisplayHeight(),sec=await input.computeDuration();
  return{w,h,sec,fps:s.averagePacketRate,rate:file.size*8/sec,hdr:await v.hasHighDynamicRange()};
}
async function encode(file,{side,rate,mute,w,h},tell){
  const m=await lib(),k=Math.min(1,side/Math.min(w,h)),width=Math.round(w*k/2)*2,height=Math.round(h*k/2)*2;
  const codec=await m.getFirstEncodableVideoCodec(['avc','hevc','vp9'],{width,height,bitrate:rate});
  if(!codec)throw Error('this phone cannot shrink videos');
  const input=new m.Input({source:new m.BlobSource(file),formats:m.ALL_FORMATS});
  const output=new m.Output({format:new m.Mp4OutputFormat({fastStart:'in-memory'}),target:new m.BufferTarget()});
  const c=await m.Conversion.init({input,output,video:{width,height,fit:'contain',codec,bitrate:rate,forceTranscode:true},audio:mute?{discard:true}:{}});
  if(!c.isValid)throw Error('this video type cannot be shrunk');
  c.onProgress=tell;await c.execute();
  return new Blob([output.target.buffer],{type:'video/mp4'});
}
// Main file: 1080p at a rate that still looks clean after Instagram compresses it again.
async function reel(file,i,tell){
  const rate=i.fps>40?16e6:10e6;
  if(i.hdr||i.rate<rate*1.25&&Math.min(i.w,i.h)<=1080)return file;
  const out=await encode(file,{...i,side:1080,rate},tell);
  return out.size<file.size*.9?out:file;
}
// Copy for technique checks: no sound, under 9 MB so Claude can open it.
function check(file,i,tell){const rate=Math.max(25e4,Math.min(25e5,8*MB*8/i.sec));return encode(file,{...i,side:rate>12e5?720:480,rate,mute:true},tell)}

// Clips filmed in the app: same picture, rewritten as a normal MP4 that every editor opens.
async function rewrap(file){
  const m=await lib(),input=new m.Input({source:new m.BlobSource(file),formats:m.ALL_FORMATS});
  const output=new m.Output({format:new m.Mp4OutputFormat({fastStart:'in-memory'}),target:new m.BufferTarget()});
  const c=await m.Conversion.init({input,output});if(!c.isValid)throw Error('cannot rewrap');
  await c.execute();return new File([output.target.buffer],'clip.mp4',{type:'video/mp4'});
}

async function put(blob,name,tell){
  const size=6*MB,{session}=await post({type:'start',name,mime:blob.type||'video/quicktime'});
  let last;
  for(let from=0;from<blob.size;from+=size){
    last=await post({type:'chunk',session,from,total:blob.size,data:await b64(blob.slice(from,from+size))});
    tell(Math.min(1,(from+size)/blob.size));
  }
  if(!last||!last.done)throw Error('Drive did not confirm it');
}
function rows(){
  $('vList').replaceChildren(...clips.map((c,n)=>{
    const d=document.createElement('div'),r=document.createElement('div'),i=document.createElement('input'),x=document.createElement('button');
    r.className='r';i.value=c.name;i.maxLength=80;i.placeholder='Left press 24, set 5';i.setAttribute('aria-label','Name for video '+(n+1));i.disabled=sending||c.done;i.oninput=()=>c.name=i.value;
    x.textContent='Remove';x.hidden=sending||c.done;x.onclick=()=>{clips.splice(n,1);rows()};r.append(i,x);
    c.bar=document.createElement('progress');c.bar.max=1;c.bar.value=c.done?1:0;c.bar.hidden=!c.done;
    c.out=document.createElement('span');c.out.className='soft';c.out.textContent=c.note||mb(c.file.size);d.append(r,c.bar,c.out);return d}));
  const left=clips.filter(c=>!c.done).length;
  $('vGo').textContent=!linked()?'Send to Drive app':clips.length&&!left?'All saved':left>1?`Upload ${left} videos`:'Upload to Drive';
  $('vGo').disabled=sending||!left;$('vFile').disabled=$('vSmall').disabled=sending;$('vSmallRow').hidden=!linked();
}
const tell=(c,what)=>p=>{c.bar.hidden=false;c.bar.value=p;c.out.textContent=c.note=`${what} ${Math.round(p*100)}%`};
async function one(c,n){
  const base=c.base||`${today()} ${c.name.trim()||'form video '+(n+1)}`;let main=c.file,info=null,why='';
  try{c.out.textContent='Checking…';info=await inspect(c.file)}catch(e){why=' Sent as it was.'}
  if(info&&$('vSmall').checked)try{main=await reel(c.file,info,tell(c,'Shrinking'))}catch(e){why=` Not shrunk: ${e.message}.`}
  if(c.rec&&main===c.file)try{main=await rewrap(c.file)}catch(e){}
  if(!c.mainSent){await put(main,base+(main===c.file?(c.file.name.match(/\.\w+$/)||['.mov'])[0]:'.mp4'),tell(c,'Uploading'));c.mainSent=main.size}
  if(info)try{const f=await check(c.file,info,tell(c,'Making the form check copy'));await put(f,base+' (form check).mp4',tell(c,'Uploading the form check copy'))}catch(e){why+=` No form check copy: ${e.message}.`;send(`${today()} app error ${Date.now()}.md`,`# App error, ${day(today())}\n\nNo form check copy for "${base}": ${e.message}\n\n${navigator.userAgent}\n`)}
  c.done=true;c.note=(c.mainSent<c.file.size?`Saved. ${mb(c.file.size)} down to ${mb(c.mainSent)}.`:`Saved, ${mb(c.mainSent)}.${info&&info.hdr?' HDR video, kept as it was.':''}`)+why;
}
$('video').onclick=()=>{if(!sending){clips=clips.filter(c=>!c.done);$('vFile').value='';$('vMsg').textContent=''}rows();$('vBox').showModal()};
$('vFile').onchange=()=>{for(const file of $('vFile').files)clips.push({file,name:''});$('vFile').value='';$('vMsg').textContent='';rows()};
$('vGo').onclick=async()=>{
  const todo=clips.filter(c=>!c.done);if(!todo.length)return;
  if(!linked()){
    const files=todo.map((c,n)=>new File([c.file],`${today()} ${c.name.trim()||'form video '+(n+1)}${(c.file.name.match(/\.\w+$/)||['.mov'])[0]}`,{type:c.file.type||'video/quicktime'}));
    if(!navigator.canShare||!navigator.canShare({files}))return $('vMsg').textContent='Link Google Drive first.';
    try{await navigator.share({files})}catch(e){if(e.name!=='AbortError')$('vMsg').textContent='Could not open the share sheet.'}return;
  }
  sending=true;rows();wake();$('vMsg').textContent='Keep the app open until every video says saved.';let bad=0;
  for(const [n,c] of clips.entries())if(!c.done)try{await one(c,n);c.bar.value=1;c.out.textContent=c.note}catch(e){bad++;c.out.textContent=c.note=`Failed: ${e.message}. Tap upload to try again.`}
  sending=false;rows();$('vMsg').textContent=bad?`${bad} did not upload.`:'All saved in Fitness videos.';
};
