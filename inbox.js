// Feedback and the link to Google Drive. Loaded after app.js.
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

addEventListener('online',flush);document.addEventListener('visibilitychange',()=>{if(!document.hidden)flush()});
status();flush();
