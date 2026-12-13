'use strict';
// The release builder replaces the development key and supplies file digests.
const VERSION='9288aa074e0a92de';
const INTEGRITY={"index.html":"sha256-sWRuqR/0fcG3EqeBIlTXWGpjrYKVb8dFWsMRa19hvn8=","style.css":"sha256-jrRHd8IUVAtr41g+RLutk/q4K6oqdUlBW5l4mMGQtww=","app.js":"sha256-tno5yjs/92ZDagJZS10d+/hHqJoklZ2LUooOf0bLBcA=","decoder.js":"sha256-4CtARXoiifER9LmNQ38U/V+A/SWaR/I19Aqpq8D8KPE=","live.js":"sha256-UPCOeIAd4Jccl7bQsTcGZRxid72rgxArwi8pUdjJS9w=","pwa.js":"sha256-0TjfdFG+IzO5Ei3PDjrzusAt8sip/1vWSnPWcf487Yo=","manifest.webmanifest":"sha256-sDgMJjsPBlcenj/2w3jAAO5IUaSpHVLVHxqbPCCIrPM=","icon-180.png":"sha256-zetTzG6qnviWPRQgiuzsjeI1PkjvHVI4LeLqeiah1HU=","icon-192.png":"sha256-wLCaUAyl1sGPxqqO8c8WAmsOiAb5uoSKqXcsM6LX0/g=","icon-512.png":"sha256-pwksrpDIwE1+Fu1kyKW7TDTg+PwAmWCStgbNxzOznB8="};
const ASSETS=['index.html','style.css','app.js','decoder.js','live.js','pwa.js',
              'manifest.webmanifest','icon-180.png','icon-192.png','icon-512.png'];
const scope=self.registration.scope;
const prefix='grating-decoder:'+scope+':';
const key=prefix+VERSION;
const urls=ASSETS.map(name=>new URL(name,scope).href);

async function prepare(){
  const cache=await caches.open(key);
  // addAll is atomic. A partial or inconsistent release cannot replace a working one.
  const requests=urls.map((url,i)=>new Request(url,{
    cache:'reload', credentials:'omit', redirect:'error',
    integrity:INTEGRITY?.[ASSETS[i]]||''
  }));
  await cache.addAll(requests);
}

self.addEventListener('install',event=>event.waitUntil(prepare()));
self.addEventListener('activate',event=>event.waitUntil((async()=>{
  for(const name of await caches.keys()) {
    if(name.startsWith(prefix) && name!==key) await caches.delete(name);
  }
  await self.clients.claim();
})()));

self.addEventListener('message',event=>{
  if(event.data==='activate') {
    event.waitUntil(self.skipWaiting());
    return;
  }
  if(event.data!=='verify' && event.data!=='repair')return;
  event.waitUntil((async()=>{
    let ready=false;
    try {
      if(event.data==='repair')await prepare();
      const cache=await caches.open(key);
      const stored=new Set((await cache.keys()).map(r=>r.url));
      ready=urls.every(url=>stored.has(url));
    } catch { /* The page will offer a retry. */ }
    event.ports[0]?.postMessage({ready,version:VERSION});
  })());
});

self.addEventListener('fetch',event=>{
  const request=event.request;
  if(request.method!=='GET')return;
  const url=new URL(request.url);
  if(request.mode==='navigate') {
    url.search='';
    url.hash='';
    if(url.href===scope)url.pathname+='index.html';
  }
  if(!urls.includes(url.href))return;
  event.respondWith((async()=>{
    try {
      const cached=await (await caches.open(key)).match(url.href);
      if(cached)return cached;
    } catch { /* Storage unavailable. Try the network without caching user data. */ }
    return fetch(request);
  })());
});
