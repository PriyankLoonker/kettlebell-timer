// Filming sets during a workout, and the Clips page. Loaded after video.js.
// Clips live in this phone's own storage (IndexedDB) until they are deleted. Nothing is sent until Upload is tapped.
const FKEY='kb-film-v1',canFilm=!!(navigator.mediaDevices&&navigator.mediaDevices.getUserMedia&&window.MediaRecorder&&window.indexedDB);
// on: film the next set. every: keep filming until switched off. face: camera side. mic: record sound.
let cam={on:false,every:false,face:'user',mic:false},stream=null,opening=null,rec=null,reels=[],picked=new Set(),jobs={},lastStep=-1;
try{const o=JSON.parse(localStorage.getItem(FKEY)||'{}');cam.face=o.face||'user';cam.mic=!!o.mic}catch(e){}
const keepCam=()=>{try{localStorage.setItem(FKEY,JSON.stringify({face:cam.face,mic:cam.mic}))}catch(e){}};
const filmSay=t=>{$('filmMsg').textContent=t||'';$('filmMsg').hidden=!t};

// Storage
let dbp=null;
const db=()=>dbp=dbp||new Promise((ok,no)=>{const r=indexedDB.open('kb-clips',1);r.onupgradeneeded=()=>r.result.createObjectStore('clips',{keyPath:'id'});r.onsuccess=()=>ok(r.result);r.onerror=()=>{dbp=null;no(r.error)}});
const dbDo=async(mode,f)=>{const d=await db();return new Promise((ok,no)=>{const t=d.transaction('clips',mode),r=f(t.objectStore('clips'));t.oncomplete=()=>ok(r.result);t.onerror=t.onabort=()=>no(t.error||Error('storage is full'))})};
const putClip=c=>dbDo('readwrite',s=>s.put(c)),delClip=id=>dbDo('readwrite',s=>s.delete(id));

// The workout details of a set, used on the thumbnail and in the file name.
function details(s,total,log){
  const a=[];if(s.n)a.push(`${s.emom?'round':'set'} ${s.n} of ${total}`);
  if(s.left)a.push(log&&log.reps!=null&&log.reps!==s.left?`${log.reps} a side`:`L${s.left} R${s.right}`);
  else if(s.reps)a.push(`${log&&log.reps!=null?log.reps:s.reps} reps`);
  else if(s.sec&&!s.emom)a.push(`${log&&log.sec!=null?log.sec:s.sec} s`);
  if(log){if(log.soft)a.push(s.emom?'left needed a push':`left soft on rep ${log.soft}`);else if(s.check==='crisp')a.push('left crisp');else if(s.check==='steady')a.push(log.wob?'left wobbly':'left steady')}
  return a.join(', ');
}

// Camera
function closeCam(){if(stream)stream.getTracks().forEach(t=>t.stop());stream=null;$('cam').srcObject=null}
async function openCam(){
  if(stream)return stream;if(opening)return opening;
  opening=(async()=>{
    const video={facingMode:cam.face,width:{ideal:1920},height:{ideal:1080},frameRate:{ideal:30}};
    const s=await navigator.mediaDevices.getUserMedia({video,audio:cam.mic});
    stream=s;s.getVideoTracks()[0].onended=()=>{if(stream===s){finish();closeCam();cam.on=false;paint()}};
    $('cam').srcObject=s;$('cam').play().catch(()=>{});return s})();
  try{return await opening}finally{opening=null}
}
function snap(){
  const v=$('cam'),w=v.videoWidth,h=v.videoHeight;if(!w)return'';
  const c=document.createElement('canvas'),k=360/Math.max(w,h);c.width=Math.round(w*k);c.height=Math.round(h*k);
  try{c.getContext('2d').drawImage(v,0,0,c.width,c.height);return c.toDataURL('image/jpeg',.75)}catch(e){return''}
}
async function begin(){
  const i=st.i,s=S[i],w=W;if(!s||s.k==='rest'||rec)return;
  try{await openCam()}catch(e){cam.on=false;filmSay(e.name==='NotAllowedError'?'The camera is blocked. Allow it when iPhone asks, or in Settings.':'The camera did not open.');return paint()}
  if(rec||st.i!==i||W!==w||$('run').hidden||!cam.on)return paint();
  const type=['video/mp4;codecs=avc1.640028,mp4a.40.2','video/mp4','video/webm'].find(t=>MediaRecorder.isTypeSupported(t));
  let m;try{m=new MediaRecorder(stream,{...(type?{mimeType:type}:{}),videoBitsPerSecond:12e6});}catch(e){cam.on=false;filmSay('This phone cannot film in the app.');return paint()}
  const r=rec={m,s,step:i,t:Date.now(),thumb:'',parts:[],total:B[s.b].sets,clip:{id:Date.now(),sid:w.id,title:w.title,day:today(),step:i,name:s.name.replace(/×/g,'x')}};
  m.ondataavailable=e=>{if(e.data&&e.data.size)r.parts.push(e.data)};
  m.onstop=()=>store(r);m.onerror=()=>finish();
  m.start();r.timer=setTimeout(()=>{r.thumb=snap()},2500);r.cap=setTimeout(()=>{if(rec===r){finish();filmSay('Filming stopped at 5 minutes.')}},3e5);
  filmSay('');paint();
}
// Ends the current clip. The details come from what was logged for that set.
function finish(){
  const r=rec;if(!r)return;rec=null;clearTimeout(r.timer);clearTimeout(r.cap);
  r.thumb=r.thumb||snap();r.log=st.id===r.clip.sid?st.log[r.step]:null;r.sec=Math.round((Date.now()-r.t)/1000);
  try{r.m.state==='inactive'?store(r):r.m.stop()}catch(e){store(r)}
}
async function store(r){
  if(r.stored)return;r.stored=true;
  const blob=new Blob(r.parts,{type:(r.m.mimeType||'video/mp4').split(';')[0]});
  if(!blob.size)return filmSay('That set was not saved. The camera gave no video.');
  // The reps may have been corrected while the clip was closing.
  const log=st.id===r.clip.sid&&st.log[r.step]||r.log,c={...r.clip,s:{n:r.s.n,left:r.s.left,right:r.s.right,reps:r.s.reps,sec:r.s.sec,emom:r.s.emom,check:r.s.check},total:r.total,info:details(r.s,r.total,log),thumb:r.thumb,sec:r.sec,blob};
  try{await putClip(c);reels.push(c);filmSay('')}catch(e){filmSay('No space left on the phone. That set was not saved.')}
  count();
}
// Called when the reps of a set are corrected during the rest.
function fixClip(step){const c=[...reels].reverse().find(c=>c.sid===W.id&&c.step===step);if(c){c.info=details(c.s,c.total,st.log[step]);putClip(c).catch(()=>{})}}

// Called on every screen change of the workout.
function filmSync(){
  if(!canFilm)return;
  const run=!$('run').hidden,s=run?S[st.i]:null;
  if(lastStep!==st.i){if(st.log[lastStep]&&W)fixClip(lastStep);lastStep=st.i}
  if(rec&&(!s||rec.step!==st.i)){finish();if(!cam.every)cam.on=false}
  if(!s){cam.on=cam.every=false;closeCam();return paint()}
  if(!cam.on)closeCam();else if(s.k!=='rest'&&!rec)begin();
  paint();
}
function paint(){
  const s=S[st.i],rest=s&&s.k==='rest',live=cam.on&&!!stream;
  $('filmRow').hidden=!canFilm;$('camBox').hidden=!live;$('head').className=live&&!rec?'framing':'';document.body.classList.toggle('framing',live&&!rec);
  $('camBox').classList.toggle('rec',!!rec);$('cam').style.transform=cam.face==='user'?'scaleX(-1)':'';
  $('film').textContent=rec?'Stop filming':cam.on?(rest?'Don’t film':'Opening camera…'):rest?'Film next set':'Film this set';
  $('film').setAttribute('aria-pressed',cam.on);
  for(const i of['every','flip','mic'])$(i).hidden=!cam.on;$('flip').disabled=$('mic').disabled=!!rec;
  $('every').setAttribute('aria-pressed',cam.every);$('mic').textContent=cam.mic?'Mic on':'Mic off';$('mic').setAttribute('aria-pressed',cam.mic);
}
async function aim(){try{await openCam();if(!cam.on)closeCam();else if(S[st.i]&&S[st.i].k!=='rest'&&!rec)return begin();filmSay('')}catch(e){cam.on=false;filmSay(e.name==='NotAllowedError'?'The camera is blocked. Allow it when iPhone asks, or in Settings.':'The camera did not open.')}paint()}
$('film').onclick=()=>{
  wake();try{navigator.storage&&navigator.storage.persist&&navigator.storage.persist()}catch(e){}
  if(cam.on){finish();cam.on=cam.every=false;closeCam();return paint()}
  cam.on=true;paint();aim();
};
$('every').onclick=()=>{cam.every=!cam.every;paint()};
$('flip').onclick=()=>{cam.face=cam.face==='user'?'environment':'user';keepCam();closeCam();aim()};
$('mic').onclick=()=>{cam.mic=!cam.mic;keepCam();closeCam();aim()};
document.addEventListener('visibilitychange',()=>{if(document.hidden){if(rec){finish();if(!cam.every)cam.on=false}closeCam();paint()}else if(cam.on&&!$('run').hidden)aim()});

// Clips page
let clipsFrom='home';
const label=c=>c.info?c.name+', '+c.info:c.name;
const clipBase=c=>`${c.day} ${new Date(c.id).toTimeString().slice(0,5).replace(':','')} ${label(c)}`.slice(0,100);
const clipFile=c=>new File([c.blob],clipBase(c)+(c.blob.type.includes('webm')?'.webm':'.mp4'),{type:c.blob.type||'video/mp4'});
function count(){
  const n=reels.filter(c=>!c.sent).length;$('clipsHome').textContent=n?`Clips (${n})`:'Clips';
  $('clipsEnd').textContent=n===1?'1 clip to upload':`${n} clips to upload`;$('clipsEnd').hidden=!n;if(!$('clips').hidden)grid();
}
function openClips(from){clipsFrom=from;picked.clear();$('cMsg').textContent='';document.body.className='';show('clips');grid()}
function grid(){
  const by={};for(const c of [...reels].sort((a,b)=>b.id-a.id))(by[c.day+c.sid]=by[c.day+c.sid]||[]).unshift(c);
  $('cList').replaceChildren(...Object.values(by).map(a=>{
    const d=document.createElement('div');d.innerHTML=`<h2>${esc(day(a[0].day))}</h2><p class="soft">${esc(a[0].title)}</p><div class="tiles"></div>`;
    d.lastChild.append(...a.map(c=>{
      const t=document.createElement('div'),b=document.createElement('button'),p=document.createElement('button'),j=jobs[c.id];
      b.className='tile';b.disabled=sending;b.setAttribute('aria-pressed',picked.has(c.id));b.setAttribute('aria-label',`Select ${label(c)}`);
      b.innerHTML=`${c.thumb?`<img src="${c.thumb}" alt="">`:'<i></i>'}<b>${c.sent?'Uploaded':fmt(c.sec)}</b>`;
      b.onclick=()=>{picked.has(c.id)?picked.delete(c.id):picked.add(c.id);grid()};
      const s=document.createElement('span');s.innerHTML=`<strong>${esc(c.name)}</strong><br>${esc(c.info)}`;
      p.textContent='Play';p.disabled=sending;p.onclick=()=>play(c);t.append(b,s);
      if(j&&!c.sent){t.append(j.bar,j.out)}t.append(p);return t}));
    return d}));
  $('cNone').hidden=!!reels.length;
  const total=reels.reduce((n,c)=>n+c.blob.size,0),up=reels.some(c=>c.sent),open=reels.filter(c=>!c.sent),n=picked.size;
  $('cSize').textContent=reels.length?`${reels.length} ${reels.length===1?'clip':'clips'}, ${mb(total)} on this phone.`:'';
  $('cAll').hidden=!open.length;$('cAll').textContent=open.length&&open.every(c=>picked.has(c.id))?'Select none':'Select all';
  $('cClear').hidden=!up;if(!$('cClear').dataset.sure)$('cClear').textContent='Delete uploaded';
  $('cGo').textContent=sending?'Uploading…':!n?'Tap the clips you want':`${linked()?'Upload':'Share'} ${n} ${n===1?'clip':'clips'}`;
  $('cGo').disabled=sending||!n;$('cAll').disabled=$('cClear').disabled=$('cBack').disabled=sending;
}
// Deleting asks for a second tap.
function sure(b,text,f){if(b.dataset.sure){clearTimeout(+b.dataset.sure);delete b.dataset.sure;f();return}const old=b.textContent;b.textContent=text;b.dataset.sure=setTimeout(()=>{delete b.dataset.sure;b.textContent=old},4000)}
async function drop(ids){for(const id of ids)try{await delClip(id);reels=reels.filter(c=>c.id!==id);picked.delete(id);delete jobs[id]}catch(e){$('cMsg').textContent='Could not delete.'}count()}
let playing=null,url='';
function play(c){playing=c;url=URL.createObjectURL(c.blob);$('pT').textContent=c.name;$('pInfo').textContent=`${c.info?c.info+'. ':''}${fmt(c.sec)}, ${mb(c.blob.size)}.`;$('pMsg').textContent='';$('pVid').src=url;$('player').showModal();$('pVid').play().catch(()=>{})}
$('player').addEventListener('close',()=>{$('pVid').pause();$('pVid').removeAttribute('src');$('pVid').load();URL.revokeObjectURL(url);delete $('pDel').dataset.sure;$('pDel').textContent='Delete'});
async function share(files,msg){
  if(!navigator.canShare||!navigator.canShare({files})){msg.textContent='Sharing does not work here. Link Google Drive instead.';return}
  try{await navigator.share({files})}catch(e){if(e.name!=='AbortError')msg.textContent='Could not open the share sheet.'}
}
$('pShare').onclick=()=>share([clipFile(playing)],$('pMsg'));
$('pDel').onclick=()=>sure($('pDel'),'Tap again to delete',()=>{$('player').close();drop([playing.id])});
$('cClear').onclick=()=>sure($('cClear'),'Tap again to delete',()=>drop(reels.filter(c=>c.sent).map(c=>c.id)));
$('cAll').onclick=()=>{const o=reels.filter(c=>!c.sent),all=o.every(c=>picked.has(c.id));picked=new Set(all?[]:o.map(c=>c.id));grid()};
$('clipsHome').onclick=()=>openClips('home');$('clipsEnd').onclick=()=>openClips('end');
$('cBack').onclick=()=>{if(clipsFrom==='end'&&W&&(st.i>=S.length||logs[W.id]))return show('end');home()};
$('cGo').onclick=async()=>{
  const todo=reels.filter(c=>picked.has(c.id));if(sending||!todo.length)return;
  if(!linked())return share(todo.map(clipFile),$('cMsg'));
  sending=true;wake();let bad=0,lost=0;
  for(const c of todo){const j=jobs[c.id]=jobs[c.id]||{file:clipFile(c),base:clipBase(c),rec:true};j.done=false;
    j.bar=document.createElement('progress');j.bar.max=1;j.bar.value=0;j.out=document.createElement('span');j.out.className='soft';j.out.textContent='Waiting'}
  $('cMsg').textContent='Keep the app open until this is done.';grid();
  for(const c of todo){const j=jobs[c.id];
    try{await one(j,0);c.sent=true;if(j.note.includes('No form check'))lost++;await putClip(c).catch(()=>{});await drop([c.id])}
    catch(e){bad++;j.out.textContent=`Failed: ${e.message}.`}}
  sending=false;$('cMsg').textContent=bad?`${bad} did not upload. Tap upload to try again.`:`Saved in Fitness videos and deleted from this phone.${lost?` ${lost} without a form check copy.`:''}`;count();grid();
};
if(canFilm)dbDo('readonly',s=>s.getAll()).then(a=>{reels=[...a,...reels.filter(c=>!a.some(x=>x.id===c.id))];const old=reels.filter(c=>c.sent).map(c=>c.id);old.length?drop(old):count()}).catch(()=>{});
count();if(!canFilm)$('clipsHome').hidden=true;filmSync();
