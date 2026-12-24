// Kettlebell timer. Sessions come from workout.json; edit that file, not this one.
const $=i=>document.getElementById(i), KEY='kb-timer-v1';
let D={sessions:[]}, W=null, B=[], S=[], ac=null, lock=null, said=-1, editing=-1;
// st: the session in progress. logs: finished sessions by id.
let st={id:null,i:-1,log:{},t0:0,t1:0,end:0,left:null,mute:false}, logs={};
try{const o=JSON.parse(localStorage.getItem(KEY));if(o){st={...st,...o.st};logs=o.logs||{}}}catch(e){}
const save=()=>{try{localStorage.setItem(KEY,JSON.stringify({st,logs}))}catch(e){}};
const fmt=s=>Math.floor(s/60)+':'+String(s%60).padStart(2,'0');
const day=d=>new Date(d+'T12:00').toLocaleDateString('en-GB',{weekday:'short',day:'numeric',month:'short'});
const today=()=>{const d=new Date();return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')};
const esc=s=>String(s).replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');

function build(w){
  B=w.blocks;S=[];
  B.forEach((k,b)=>{
    if(k.items){for(let n=1;n<=(k.rounds||1);n++)k.items.forEach(x=>S.push({k:'reps',b,...x,cue:`Round ${n} of ${k.rounds||1}. ${x.cue||''}`}));if(k.primer)S.push({k:'reps',b,...k.primer});return}
    if(k.setup)S.push({k:'rest',b,sec:k.setup,cue:k.setupCue||''});
    for(let n=1;n<=k.sets;n++){
      const s={b,n,name:k.name,cue:`${k.everyMinute?'Round':'Set'} ${n} of ${k.sets}. ${k.cue||''}`,say:k.say,check:k.check,softEnds:k.softEnds,countReps:k.countReps};
      if(k.everyMinute)S.push({...s,k:'time',sec:60,emom:true});
      else if(k.seconds)S.push({...s,k:'time',sec:k.seconds});
      else S.push({...s,k:'reps',reps:k.reps,left:k.left,right:k.right});
      if(k.rest&&n<k.sets)S.push({k:'rest',b,sec:k.rest,cue:k.seconds?'Bell down. The next one starts by itself.':'Breathe. Shake out the grip.'});
    }
  });
}
const amount=s=>s.emom?s.say:s.k==='time'?s.sec+' seconds':s.left?`${s.left} left, ${s.right} right`:s.reps+' reps';
const nextLift=i=>S.slice(i+1).find(s=>s.k!=='rest');
const jump=()=>{const b=S[st.i].b,j=S.findIndex(s=>s.b>b);return j<0?S.length:j};

// Sound and screen
function wake(){
  try{ac=ac||new(window.AudioContext||window.webkitAudioContext)();ac.resume()}catch(e){}
  try{if(!lock&&navigator.wakeLock)navigator.wakeLock.request('screen').then(l=>{lock=l;l.addEventListener('release',()=>lock=null)}).catch(()=>{})}catch(e){}
}
function beep(f,d){if(st.mute||!ac)return;try{const o=ac.createOscillator(),g=ac.createGain(),t=ac.currentTime;o.frequency.value=f;g.gain.setValueAtTime(.4,t);g.gain.exponentialRampToValueAtTime(.001,t+d);o.connect(g).connect(ac.destination);o.start(t);o.stop(t+d)}catch(e){}}
function say(t){if(st.mute)return;try{speechSynthesis.cancel();speechSynthesis.speak(new SpeechSynthesisUtterance(t.replace(/2×/g,'double ')))}catch(e){}}

// Moving through the session
function go(i){
  st.i=i;st.left=null;said=-1;
  if(i>=S.length){st.t1=st.t1||Date.now();st.end=0;logs[W.id]=summary();save();send(`${W.date} log ${Date.now()}.md`,fullLog());say('Session done.');return draw()}
  const s=S[i];st.end=s.sec?Date.now()+s.sec*1000:0;save();draw();
  if(s.k==='rest'){const n=nextLift(i);say(`Rest ${s.sec} seconds. Next, ${n.name}.`)}
  else{beep(990,.5);if(s.emom){if(s.n===1)say(`${s.name}. ${s.say}.`);else if(s.n%5===0)say('Round '+s.n)}else say(`${s.name}. ${amount(s)}.`)}
}
function done(v){
  const s=S[st.i];wake();st.log[st.i]=v||{ok:1,...(s.countReps?{reps:s.reps||s.left}:{})};
  if(v&&v.soft&&s.softEnds!=='set')return go(jump());
  go(st.i+1);
}
function summary(){
  const L=[`${day(W.date)}, ${W.title}`,'Total time: '+fmt(Math.floor((st.t1-st.t0)/1000))];
  B.forEach((k,b)=>{
    const a=S.map((s,j)=>[s,j]).filter(([s])=>s.b===b&&s.k!=='rest'),d=a.filter(([,j])=>st.log[j]),g=([,j])=>st.log[j];
    let t=`${d.length}/${a.length} ${k.items?'steps':k.everyMinute?'rounds':'sets'}`;
    if(!d.length)t='skipped';
    else{
      const soft=d.filter(x=>g(x).soft),wob=d.filter(x=>g(x).wob);
      if(k.check==='crisp')t+=soft.length?', left soft on '+soft.map(x=>`set ${x[0].n} rep ${g(x).soft}`).join(', '):', all left reps crisp';
      if(k.check==='steady')t+=wob.length?', left wobbly on set '+wob.map(x=>x[0].n).join(', '):', left steady';
      if(k.everyMinute)t+=soft.length?`, left needed a push on round ${soft[0][0].n}, stopped`:', no push reported';
      if(k.countReps)t+=', reps '+d.map(x=>g(x).reps).join(', ');
      if(k.seconds)t+=', '+d.map(x=>g(x).sec+' s').join(', ');
    }
    L.push(k.name+': '+t);
  });
  return L.join('\n');
}

const fullLog=()=>(logs[W.id]||summary())+notesFor(W.id);

// Screens
const show=id=>{for(const x of['home','intro','run','end','clips'])$(x).hidden=x!==id;scrollTo(0,0)};
function home(){
  document.body.className='';show('home');
  const t=today(),next=D.sessions.find(s=>!logs[s.id]);
  $('list').replaceChildren(...D.sessions.map(s=>{const b=document.createElement('button');b.className='card'+(s===next?' now':'');
    b.innerHTML=`${esc(day(s.date))}${s.date===t?', today':''}${logs[s.id]?', done':''}<strong>${esc(s.title)}</strong>About ${esc(s.minutes)} min`;b.onclick=()=>open_(s.id);return b}));
  $('fresh').textContent=D.updated?`Plan updated ${day(D.updated)}. Ask Claude for the next sessions.`:'Could not load the workouts. Check your connection and reopen the app.';
}
function open_(id){
  W=D.sessions.find(s=>s.id===id);build(W);
  if(st.id===id&&st.i>=0)return draw();
  if(logs[id]){$('log').textContent=fullLog();$('undo').hidden=true;document.body.className='';return show('end')}
  st={...st,id,i:-1,log:{},t0:0,t1:0};save();draw();
}
function draw(){paintStep();if(window.filmSync)filmSync()}
function paintStep(){
  const i=st.i;
  if(i<0){document.body.className='';show('intro');$('iTitle').textContent=W.title;$('iSub').textContent=`${day(W.date)}. About ${W.minutes} min. Bells: ${W.bells}.`;
    $('iList').innerHTML=B.map(k=>`<li><span>${esc(k.name)}</span><span>${k.items?`${k.rounds} rounds`:k.everyMinute?`${k.sets} rounds, 1 a minute`:`${k.sets} × ${k.seconds?k.seconds+' s':k.left?`L${k.left}/R${k.right}`:k.reps}`}</span></li>`).join('');return}
  if(i>=S.length){document.body.className='';$('log').textContent=fullLog();$('undo').hidden=false;return show('end')}
  const s=S[i],isRest=s.k==='rest',nx=nextLift(i);
  if($('run').hidden)show('run');document.body.className=isRest?'':'work';
  $('where').textContent=B[s.b].name;$('sound').textContent=st.mute?'Sound off':'Sound on';
  $('bars').innerHTML=B.map((_,b)=>{const a=S.map((x,j)=>x.b===b?j:-1).filter(j=>j>=0),d=a.filter(j=>j<i).length;return`<i style="flex:${a.length}"><b style="width:${100*d/a.length}%"></b></i>`}).join('');
  $('name').textContent=isRest?'Rest':s.name;
  $('face').innerHTML=s.k!=='reps'?'<div class="big" id="clock"></div>':s.left?`<div class="sides"><div>Left<div class="big">${+s.left}</div></div><div>Right<div class="big">${+s.right}</div></div></div>`:`<div class="big">${+s.reps}</div>`;
  $('dothis').textContent=s.say||'';$('dothis').hidden=!s.say;$('cue').textContent=s.cue;
  const p=S[i-1];editing=isRest&&p&&p.countReps&&st.log[i-1]?i-1:-1;$('adj').hidden=editing<0;if(editing>=0)$('reps').textContent=st.log[editing].reps;
  $('next').innerHTML=nx?`<span class="soft">Next:</span> ${esc(nx.name)}, ${esc(amount(nx))}`:'<span class="soft">Next:</span> finished';
  $('go').textContent=isRest?'Start now':s.emom?'Left needed a push':s.check==='crisp'?'Done, left crisp':s.check==='steady'?'Done, left steady':s.k==='time'?'Finish early':'Set done';
  const n=s.left||s.reps,alt=isRest?[['+15 s',()=>{if(st.left!=null)st.left+=15000;else st.end+=15000;said=-1;save();tick()}]]
    :s.check==='crisp'?Array.from({length:n},(_,r)=>[(r?'':'Left soft: ')+'rep '+(r+1),()=>done({soft:r+1})])
    :s.check==='steady'?[['Done, left wobbly',()=>done({ok:1,wob:1})]]:[];
  $('alt').replaceChildren(...alt.map(([t,f])=>{const b=document.createElement('button');b.textContent=t;b.onclick=f;return b}));
  $('pause').textContent=st.left!=null?'Resume':'Pause';$('pause').disabled=s.k==='reps';$('pause').style.opacity=s.k==='reps'?.4:1;tick();
}
function tick(){
  if(!W||$('run').hidden)return;const s=S[st.i];if(!s)return;
  $('total').textContent=fmt(Math.floor((Date.now()-st.t0)/1000));
  if(!s.sec)return;
  const ms=st.left!=null?st.left:st.end-Date.now(),n=Math.max(0,Math.ceil(ms/1000));
  $('clock').textContent=fmt(n);if(st.left!=null)return;
  if(ms<=0){if(s.k==='time')st.log[st.i]={ok:1,sec:s.sec};return go(st.i+1)}
  if(n!==said){said=n;if(n<=3)beep(660,.15);if(n===10&&s.k==='rest')say('Ten seconds. '+nextLift(st.i).name)}
}
const prune=i=>{for(const k in st.log)if(+k>=i)delete st.log[k]};
$('start').onclick=()=>{wake();st.t0=Date.now();st.t1=0;st.log={};go(0)};
$('go').onclick=()=>{const s=S[st.i];if(s.k==='rest'){wake();go(st.i+1)}else if(s.emom)done({soft:1});else if(s.k==='time')done({ok:1,sec:Math.max(0,Math.round(s.sec-(st.left!=null?st.left:st.end-Date.now())/1000))});else done()};
$('back').onclick=()=>{wake();let j=st.i-1;while(j>0&&S[j].k==='rest')j--;if(j<0){st.i=-1;save();return draw()}prune(j);go(j)};
$('undo').onclick=()=>{delete logs[W.id];st.t1=0;prune(S.length-1);go(S.length-1)};
$('skip').onclick=()=>{wake();go(jump())};
$('pause').onclick=()=>{wake();if(st.left!=null){st.end=Date.now()+st.left;st.left=null}else st.left=Math.max(0,st.end-Date.now());save();draw()};
$('sound').onclick=()=>{st.mute=!st.mute;if(st.mute)try{speechSynthesis.cancel()}catch(e){}wake();save();draw()};
const bump=d=>{const l=st.log[editing];if(l){l.reps=Math.max(0,l.reps+d);save();$('reps').textContent=l.reps;if(window.fixClip)fixClip(editing)}};
$('less').onclick=()=>bump(-1);$('more').onclick=()=>bump(1);
$('again').onclick=()=>{delete logs[W.id];st={...st,id:W.id,i:-1,log:{},t0:0,t1:0};save();draw()};
$('iBack').onclick=$('eHome').onclick=home;
$('copy').onclick=async()=>{let ok=true;try{await navigator.clipboard.writeText($('log').textContent)}catch(e){ok=false;const r=document.createRange();r.selectNodeContents($('log'));const g=getSelection();g.removeAllRanges();g.addRange(r)}
  $('copy').textContent=ok?'Copied':'Selected. Hold to copy';setTimeout(()=>$('copy').textContent='Copy log',2500)};
async function load(){
  try{const r=await fetch('workout.json',{cache:'no-store'});if(r.ok)D=await r.json()}catch(e){}
}
document.addEventListener('visibilitychange',async()=>{if(document.hidden)return;if(!$('run').hidden)return wake();if(!$('home').hidden){await load();home()}});
load().then(()=>{if(st.i>=0&&D.sessions.some(s=>s.id===st.id)&&!logs[st.id])open_(st.id);else home()});
setInterval(tick,200);
if('serviceWorker'in navigator&&location.protocol==='https:')navigator.serviceWorker.register('sw.js').catch(()=>{});
