// مصاريفي — service worker: يخلي التطبيق يشتغل بدون نت ويرسل تذكير الشهر
const CACHE='masareef-v11';
const SHELL=['./','./index.html','./manifest.webmanifest','./icons/icon-192.png','./icons/icon-512.png','./icons/maskable-512.png','./icons/apple-touch-icon.png'];

self.addEventListener('install',e=>{e.waitUntil(caches.open(CACHE).then(c=>c.addAll(SHELL)).then(()=>self.skipWaiting()))});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k.startsWith('masareef-')&&k!==CACHE&&k!=='masareef-state').map(k=>caches.delete(k)))).then(()=>self.clients.claim()))});
self.addEventListener('fetch',e=>{
  if(e.request.method!=='GET')return;
  e.respondWith(caches.match(e.request,{ignoreSearch:true}).then(r=>r||fetch(e.request).then(res=>{
    if(res.ok&&new URL(e.request.url).origin===location.origin){const cp=res.clone();caches.open(CACHE).then(c=>c.put(e.request,cp))}
    return res;
  }).catch(()=>caches.match('./index.html'))));
});

// The page writes a tiny state file into the cache so the worker can check it without the page open.
async function readState(){try{const c=await caches.open('masareef-state');const r=await c.match('state');return r?await r.json():null}catch(e){return null}}
async function writeState(s){const c=await caches.open('masareef-state');await c.put('state',new Response(JSON.stringify(s)))}
async function checkReminder(){
  const s=await readState();if(!s||!s.notif)return;
  const now=new Date(),ym=`${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}`;
  if(now.getDate()<s.day||s.months.includes(ym)||s.lastNotified===ym)return;
  await self.registration.showNotification(s.title,{body:s.body,icon:'icons/icon-192.png',badge:'icons/icon-192.png',tag:'masareef-monthly',lang:s.lang,dir:s.dir});
  s.lastNotified=ym;await writeState(s);
}
self.addEventListener('periodicsync',e=>{if(e.tag==='masareef-reminder')e.waitUntil(checkReminder())});
self.addEventListener('message',e=>{if(e.data==='check-reminder')e.waitUntil(checkReminder())});
self.addEventListener('notificationclick',e=>{
  e.notification.close();
  e.waitUntil(self.clients.matchAll({type:'window'}).then(cs=>cs.length?cs[0].focus():self.clients.openWindow('./index.html?add=1')));
});
