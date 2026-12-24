const CACHE_PREFIX='workneo-';
const CACHE_VERSION='workneo-shell-v5';
const APP_SHELL=['./','./index.html','./manifest.webmanifest','./icon.svg','./icon-192.png','./icon-512.png','./neocooler-logo.svg'];
self.addEventListener('install',event=>{
  event.waitUntil((async()=>{
    const cache=await caches.open(CACHE_VERSION);
    await cache.addAll(APP_SHELL);
    await self.skipWaiting();
  })());
});
self.addEventListener('activate',event=>{
  event.waitUntil((async()=>{
    const keys=await caches.keys();
    await Promise.all(keys.filter(key=>key.startsWith(CACHE_PREFIX)&&key!==CACHE_VERSION).map(key=>caches.delete(key)));
    await self.clients.claim();
  })());
});
self.addEventListener('fetch',event=>{
  const request=event.request;
  if(request.method!=='GET')return;
  const url=new URL(request.url);
  if(url.origin!==self.location.origin)return;
  if(/\/rest\/v1\/|\/auth\/v1\/|\/functions\/v1\//.test(url.pathname))return;
  if(request.mode==='navigate'){
    event.respondWith((async()=>{
      try{
        const response=await fetch(request);
        if(response.ok){const cache=await caches.open(CACHE_VERSION);cache.put('./index.html',response.clone());}
        return response;
      }catch(error){return (await caches.match('./index.html'))||Response.error();}
    })());
    return;
  }
  if(/\.(?:js|css)$/i.test(url.pathname)){
    // Código e estilos: sempre priorizar a versão publicada mais recente.
    // O cache serve apenas como contingência quando não há rede.
    event.respondWith((async()=>{
      const cached=await caches.match(request);
      try{
        const response=await fetch(request,{cache:'no-store'});
        if(response.ok){const copy=response.clone();caches.open(CACHE_VERSION).then(cache=>cache.put(request,copy));}
        return response;
      }catch(error){
        return cached||Response.error();
      }
    })());
    return;
  }
  if(/\.(?:svg|png|webp|jpg|jpeg|woff2?)$/i.test(url.pathname)){
    event.respondWith((async()=>{
      const cached=await caches.match(request);
      if(cached)return cached;
      const response=await fetch(request);
      if(response.ok){const copy=response.clone();caches.open(CACHE_VERSION).then(cache=>cache.put(request,copy));}
      return response;
    })());
  }
});
