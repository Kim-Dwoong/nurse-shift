const CACHE_PREFIX = 'nurse-shift:'+self.registration.scope+':';
const CACHE = CACHE_PREFIX+'v1.0.3';
const scope = new URL(self.registration.scope);
const assets = [
  './','./index.html','./style.css','./app.mjs','./core.mjs','./roster.mjs',
  './manifest.webmanifest','./icon-192.png','./icon-512.png',
  './vendor/xlsx.min.js','./vendor/tesseract.min.js','./vendor/worker.min.js',
  './vendor/tesseract-core-lstm.wasm.js','./vendor/eng.traineddata.gz','./vendor/kor.traineddata.gz'
];
const assetURLs = new Set(assets.map(path=>new URL(path,scope).href));
self.addEventListener('install',event=>{
  event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(assets.map(url=>new Request(url,{cache:'reload'})))).then(()=>self.skipWaiting()));
});
self.addEventListener('activate',event=>{
  event.waitUntil((async()=>{
    for (const key of await caches.keys()) {
      if (key.startsWith(CACHE_PREFIX)&&key!==CACHE) await caches.delete(key);
    }
    await self.clients.claim();
  })());
});
self.addEventListener('fetch',event=>{
  const request=event.request;
  const url=new URL(request.url);
  if(request.method!=='GET'||url.origin!==scope.origin||!url.pathname.startsWith(scope.pathname)) return;
  if(request.mode!=='navigate'&&!assetURLs.has(url.href)) return;
  event.respondWith((async()=>{
    const cache=await caches.open(CACHE);
    const cached=await cache.match(request.mode==='navigate'?new URL('./index.html',scope).href:request);
    return cached ?? fetch(request);
  })());
});

