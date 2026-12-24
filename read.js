// Reads a filmed set on the phone: finds the joints, then counts overhead reps, holds and arm lean.
// Test version. Rep counts held on three real clips. Change of lean within one hold is noisy, so it is in the table but not in the note.
// The video never leaves the phone; the notes and joint positions go to the Drive Inbox.
const JOINTS=[0,11,12,13,14,15,16,23,24],FPS=12; // nose, then left and right shoulder, elbow, wrist, hip
const angle=(a,b,c)=>{const v=[a[0]-b[0],a[1]-b[1]],w=[c[0]-b[0],c[1]-b[1]],n=Math.hypot(...v)*Math.hypot(...w);return n?Math.acos(Math.max(-1,Math.min(1,(v[0]*w[0]+v[1]*w[1])/n)))*180/Math.PI:0};
const mid=a=>{const s=[...a].sort((x,y)=>x-y);return s.length?s[s.length>>1]:0};
// frames: [seconds, [[x,y,visibility],...] or null]. Left and right are the lifter's own.
function readTrack(frames){
  const reps=[];
  for(const [side,s,e,w] of[['L',1,3,5],['R',2,4,6]]){
    let cur=null;
    const close=()=>{
      const c=cur;cur=null;if(!c||c.length<3)return;
      const top=Math.max(...c.map(f=>f.h)),set=c.filter(f=>f.elbow>150&&f.h>top*.82);if(!set.length&&c.length<4)return;
      const at=set.length?set:c,calm=at.length>6?at.slice(2):at; // skip the frames where the arm is still arriving
      reps.push({side,from:c[0].t,to:c[c.length-1].t,mid:at[at.length>>1].t,hold:set.length?set[set.length-1].t-set[0].t+1/FPS:0,elbow:mid(at.map(f=>f.elbow)),
        lean0:mid(calm.slice(0,3).map(f=>f.lean)),lean1:mid(calm.slice(-3).map(f=>f.lean)),seen:mid(c.map(f=>f.seen))});
    };
    for(const [t,L] of frames){
      if(!L)continue;
      const torso=Math.hypot((L[1][0]+L[2][0]-L[7][0]-L[8][0])/2,(L[1][1]+L[2][1]-L[7][1]-L[8][1])/2)||1,h=(L[s][1]-L[w][1])/torso;
      // Outward lean is positive for both arms, whichever way the lifter faces.
      const out=Math.sign((L[1][0]-L[2][0])||1)*(side==='L'?1:-1);
      if(h>(cur?.55:.78))(cur=cur||[]).push({t,h,elbow:angle(L[s],L[e],L[w]),lean:out*Math.atan2(L[w][0]-L[s][0],L[s][1]-L[w][1])*180/Math.PI,seen:Math.min(L[w][2],L[e][2])});
      else close();
    }
    close();
  }
  reps.sort((a,b)=>a.from-b.from);
  // Both arms up together is one double rep.
  const both=reps.filter(r=>r.side==='L'&&reps.some(q=>q.side==='R'&&Math.min(q.to,r.to)-Math.max(q.from,r.from)>.5*Math.min(q.to-q.from,r.to-r.from))).length;
  return{reps,both};
}
function noteFor({reps,both}){
  if(!reps.length)return'No overhead reps found.';
  const L=reps.filter(r=>r.side==='L'),R=reps.filter(r=>r.side==='R'),say=[];
  say.push(both>=Math.max(L.length,R.length)*.6?`${Math.max(L.length,R.length)} reps, both arms.`:`${L.length} left, ${R.length} right.`);
  for(const [n,a] of[['Left',L],['Right',R]]){
    if(!a.length)continue;
    const bent=a.map((r,i)=>[i+1,r.elbow]).filter(x=>x[1]<160).map(x=>x[0]);
    say.push(`${n}: hold ${mid(a.map(r=>r.hold)).toFixed(1)} s, leans ${Math.abs(mid(a.map(r=>r.lean1))).toFixed(0)}° ${mid(a.map(r=>r.lean1))<0?'in':'out'} at the end.${bent.length?` Elbow looks bent on rep ${bent.join(', ')}.`:''}`);
  }
  return say.join('\n');
}
const repTable=r=>{const n={L:0,R:0};return r.reps.map(x=>`${x.side}${++n[x.side]}  ${x.from.toFixed(1)}s  hold ${x.hold.toFixed(1)}s  elbow ${x.elbow.toFixed(0)}°  lean ${x.lean0.toFixed(0)}° to ${x.lean1.toFixed(0)}°`).join('\n')};

let poseP=null;
function tracker(){
  return poseP=poseP||(async()=>{
    if(!window.Pose)await new Promise((ok,no)=>{const s=document.createElement('script');s.src='vendor/pose/pose.js';s.onload=ok;s.onerror=()=>no(Error('the tracker did not load'));document.head.append(s)});
    const p=new Pose({locateFile:f=>'vendor/pose/'+f});
    p.setOptions({modelComplexity:1,smoothLandmarks:true,minDetectionConfidence:.5,minTrackingConfidence:.5});await p.initialize();return p;
  })().catch(e=>{poseP=null;throw e});
}
async function readClip(file,tell){
  const t0=performance.now(),p=await tracker(),m=await lib(),input=new m.Input({source:new m.BlobSource(file),formats:m.ALL_FORMATS}),v=await input.getPrimaryVideoTrack();
  if(!v)throw Error('no video found');
  const sec=await input.computeDuration(),w=await v.getDisplayWidth(),h=await v.getDisplayHeight(),k=Math.min(1,640/Math.max(w,h)),size={width:Math.round(w*k),height:Math.round(h*k)};
  const sink=new m.CanvasSink(v,{...size,fit:'fill',poolSize:2}),times=[];for(let t=0;t<sec;t+=1/FPS)times.push(t);
  const frames=[],start=await v.getFirstTimestamp();let last,work=0,ready=performance.now()-t0;p.reset();p.onResults(r=>last=r);
  for await(const c of sink.canvasesAtTimestamps(times.map(t=>t+start))){
    if(c){last=null;const a=performance.now();await p.send({image:c.canvas});work+=performance.now()-a;
      const q=last&&last.poseLandmarks;frames.push([c.timestamp-start,q?JOINTS.map(i=>[q[i].x*size.width,q[i].y*size.height,q[i].visibility]):null])}
    if(frames.length%6===0){tell(frames.length/times.length);await new Promise(r=>setTimeout(r))}
  }
  const res=readTrack(frames),stills=[];
  for await(const c of sink.canvasesAtTimestamps(res.reps.slice(0,24).map(r=>r.mid+start))){
    const r=res.reps[stills.length],f=frames.reduce((a,b)=>Math.abs(b[0]-r.mid)<Math.abs(a[0]-r.mid)?b:a),o=document.createElement('canvas');if(!c){stills.push(o);continue}
    o.width=180;o.height=Math.round(180*size.height/size.width);const g=o.getContext('2d'),z=180/size.width;g.drawImage(c.canvas,0,0,o.width,o.height);
    if(f[1]){g.strokeStyle='#ff6a3d';g.lineWidth=4;g.beginPath();(r.side==='L'?[1,3,5]:[2,4,6]).forEach((j,n)=>g[n?'lineTo':'moveTo'](f[1][j][0]*z,f[1][j][1]*z));g.stroke()}
    stills.push(o);
  }
  return{...res,frames,stills,sec,size,found:frames.filter(f=>f[1]).length,took:(performance.now()-t0)/1000,ready:ready/1000,each:work/Math.max(1,frames.length)};
}

// The test screen
$('readOpen').onclick=()=>{$('readBox').showModal()};
let reading=false;
$('rFile').onchange=async()=>{
  const file=$('rFile').files[0];$('rFile').value='';if(!file||reading)return;
  reading=true;wake();$('rFile').disabled=true;$('rOut').hidden=true;$('rShots').replaceChildren();$('rBar').hidden=false;$('rBar').value=0;$('rMsg').textContent='Loading the tracker. The first time takes a minute.';
  try{
    const r=await readClip(file,x=>{$('rBar').value=x;$('rMsg').textContent=`Reading ${Math.round(x*100)}%. Keep the app open.`});
    const speed=`${r.sec.toFixed(0)} s clip read in ${r.took.toFixed(0)} s. ${r.each.toFixed(0)} ms a frame, body found in ${Math.round(100*r.found/Math.max(1,r.frames.length))}% of frames.`,text=noteFor(r)+'\n\n'+repTable(r)+'\n\n'+speed;
    $('rOut').textContent=text;$('rOut').hidden=false;const n={L:0,R:0};
    $('rShots').append(...r.stills.map((c,i)=>{const d=document.createElement('div'),s=r.reps[i].side;d.append(c,`${s}${++n[s]}`);return d}));
    const id=Date.now();send(`${today()} read test ${id}.md`,`# Read a clip test\n\nFile: ${file.name}, ${mb(file.size)}\n\n${text}\n\nTracker ready in ${r.ready.toFixed(1)} s. ${navigator.userAgent}\n`);
    const track=JSON.stringify({file:file.name,size:r.size,joints:JOINTS,frames:r.frames.map(([t,L])=>[+t.toFixed(2),L?L.flatMap(q=>[Math.round(q[0]),Math.round(q[1])]):0])});
    if(track.length<99000)send(`${today()} read track ${id}.md`,track);
    $('rMsg').textContent=linked()?'Done. Sent to your Drive for Claude to check.':'Done.';
  }catch(e){$('rMsg').textContent=`It did not work: ${e.message||e}.`;send(`${today()} app error ${Date.now()}.md`,`# App error, read a clip\n\n${e.stack||e}\n\n${file.name}, ${mb(file.size)}\n\n${navigator.userAgent}\n`)}
  reading=false;$('rFile').disabled=false;$('rBar').hidden=true;
};
