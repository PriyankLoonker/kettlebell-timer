// Network first, so a new workout shows as soon as it is pushed. Cache is for no signal.
const C='kb-6',F=['./','index.html','app.js','inbox.js','video.js','film.js','read.js','workout.json','manifest.webmanifest','icon-180.png','icon-512.png','fonts/oswald-600.woff2','fonts/barlow-500.woff2','fonts/barlow-600.woff2'];
self.addEventListener('install',e=>{self.skipWaiting();e.waitUntil(caches.open(C).then(c=>c.addAll(F)))});
self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));
self.addEventListener('fetch',e=>{
  if(e.request.method!=='GET'||!e.request.url.startsWith(self.registration.scope))return;
  e.respondWith(fetch(e.request,{cache:'no-cache'}).then(r=>{if(r.ok){const k=r.clone();e.waitUntil(caches.open(C).then(c=>c.put(e.request,k)))}return r}).catch(()=>caches.match(e.request,{ignoreSearch:true})));
});
