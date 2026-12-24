// Feedback, videos and the link to Google Drive. Loaded after app.js.
const IKEY='kb-inbox-v1';let box={notes:[],queue:[],url:'',key:''},noteKind='App',noteFrom='home',busy=false;
try{box={...box,...JSON.parse(localStorage.getItem(IKEY)||'{}')}}catch(e){}
const keep=()=>{try{localStorage.setItem(IKEY,JSON.stringify(box))}catch(e){}};
const linked=()=>!!(box.url&&box.key);
const post=async o=>{const r=await fetch(box.url,{method:'POST',body:JSON.stringify({key:box.key,...o})}),j=await r.json();if(!j.ok)throw Error(j.error||'Drive did not accept it');return j};
const line=n=>`- [${n.kind}] ${n.text}${n.where?` (${n.where})`:''}`;
function notesFor(id){const a=box.notes.filter(n=>n.sid===id);return a.length?'\n\nNotes:\n'+a.map(line).join('\n'):''}
// Everything goes through a queue, so nothing is lost without signal.
function send(name,text){box.queue.push({name,text});box.queue=box.queue.slice(-60);keep();flush()}
async function flush(){
  if(busy||!linked())return status();busy=true;
  try{while(box.queue.length){await post({type:'text',...box.queue[0]});box.queue.shift();keep()}}catch(e){}
  busy=false;status();
}
function status(){
  const n=box.queue.length;$('link').textContent=linked()?'Google Drive linked':'Link Google Drive';
  $('sent').textContent=linked()?(n?`${n} waiting to send. They go when you have signal.`:'Logs and feedback are saved to your Drive.'):'Copy this and paste it into Claude.';
}
function openNote(from){
  noteFrom=from;$('noteText').value='';$('noteSaved').textContent='';kind(from==='home'?'App':noteKind);
  $('noteList').textContent=box.notes.length?box.notes.slice(-8).reverse().map(line).join('\n'):'';$('noteOld').hidden=!box.notes.length||from!=='home';
  $('note').showModal();$('noteText').focus();
}
function kind(k){noteKind=k;$('kApp').setAttribute('aria-pressed',k==='App');$('kWork').setAttribute('aria-pressed',k==='Workout')}
$('kApp').onclick=()=>kind('App');$('kWork').onclick=()=>kind('Workout');
$('noteSave').onclick=()=>{
  const text=$('noteText').value.trim();if(!text)return $('noteText').focus();
  const s=noteFrom==='run'&&S[st.i],where=s?`${W.title}, ${B[s.b].name}${s.n?', '+(s.emom?'round ':'set ')+s.n:s.k==='rest'?', rest':''}`:noteFrom==='end'?W.title:'';
  const n={t:new Date().toISOString(),kind:noteKind,text,where,sid:noteFrom==='home'?null:W.id};
  box.notes.push(n);box.notes=box.notes.slice(-100);keep();send(`${today()} feedback ${noteKind.toLowerCase()} ${Date.now()}.md`,`# ${noteKind} feedback, ${day(today())}\n\n${line(n)}\n`);
  if(noteFrom==='end')$('log').textContent=fullLog();$('note').close();
};
$('noteCopy').onclick=async()=>{try{await navigator.clipboard.writeText('Kettlebell app feedback\n'+box.notes.map(line).join('\n'));$('noteSaved').textContent='Copied'}catch(e){$('noteSaved').textContent='Could not copy. Hold the text to select it.'}};
for(const b of document.querySelectorAll('[data-close]'))b.onclick=()=>b.closest('dialog').close();
$('noteRun').onclick=()=>openNote('run');$('noteEnd').onclick=()=>openNote('end');$('noteHome').onclick=()=>openNote('home');

// Linking
$('link').onclick=()=>{$('lUrl').value=box.url;$('lKey').value=box.key;$('lMsg').textContent='';$('unlink').hidden=!linked();$('linkBox').showModal()};
$('lSave').onclick=async()=>{
  const url=$('lUrl').value.trim(),key=$('lKey').value.trim();
  if(!/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(url)||!key)return $('lMsg').textContent='Paste the web address that ends in /exec, and the key.';
  const old=[box.url,box.key];box.url=url;box.key=key;$('lMsg').textContent='Checking…';
  try{await post({type:'ping'});keep();$('linkBox').close();flush()}catch(e){[box.url,box.key]=old;$('lMsg').textContent=e.message==='Wrong key'?'The key is wrong.':'Could not reach it. Check the address and your signal.'}
};
$('unlink').onclick=()=>{box.url=box.key='';keep();status();$('linkBox').close()};

// Videos
let vid=null;
$('video').onclick=()=>{vid=null;$('vFile').value='';$('vName').value='';$('vMsg').textContent='';$('vBar').hidden=true;$('vGo').textContent=linked()?'Upload to Drive':'Send to Drive app';$('vBox').showModal()};
$('vFile').onchange=()=>{vid=$('vFile').files[0]||null;$('vMsg').textContent=vid?`${(vid.size/1048576).toFixed(0)} MB`:''};
const b64=blob=>new Promise((ok,no)=>{const r=new FileReader();r.onload=()=>ok(r.result.slice(r.result.indexOf(',')+1));r.onerror=()=>no(Error('Could not read the video'));r.readAsDataURL(blob)});
$('vGo').onclick=async()=>{
  if(!vid)return $('vMsg').textContent='Choose a video first.';
  const f=vid,ext=(f.name.match(/\.\w+$/)||['.mov'])[0],name=`${today()} ${$('vName').value.trim()||'form video'}${ext}`,mime=f.type||'video/quicktime';
  if(!linked()){
    const file=new File([f],name,{type:mime});
    if(!navigator.canShare||!navigator.canShare({files:[file]}))return $('vMsg').textContent='Link Google Drive first.';
    try{await navigator.share({files:[file]})}catch(e){if(e.name!=='AbortError')$('vMsg').textContent='Could not open the share sheet.'}return;
  }
  const size=6*1048576;$('vGo').disabled=true;$('vBar').hidden=false;$('vBar').value=0;wake();
  try{
    const {session}=await post({type:'start',name,mime});
    for(let from=0;from<f.size;from+=size){
      const data=await b64(f.slice(from,from+size));await post({type:'chunk',session,from,total:f.size,data});
      $('vBar').value=Math.min(1,(from+size)/f.size);$('vMsg').textContent=`${Math.round($('vBar').value*100)}%. Keep the app open.`;
    }
    $('vMsg').textContent='Saved in Form videos.';vid=null;$('vFile').value='';
  }catch(e){$('vMsg').textContent=`Upload failed: ${e.message}. Try again.`}
  $('vGo').disabled=false;
};
addEventListener('online',flush);document.addEventListener('visibilitychange',()=>{if(!document.hidden)flush()});
status();flush();
