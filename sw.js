const CACHE='orbit-calendar-v2-shell';
const CORE=['./manifest.webmanifest','./icon-192.png','./icon-512.png'];

self.addEventListener('install',event=>event.waitUntil((async()=>{
  const cache=await caches.open(CACHE);
  for(const file of CORE){
    try{
      const response=await fetch(file,{cache:'no-store'});
      if(response.ok) await cache.put(file,response);
    }catch(error){}
  }
  // Fetch the latest app shell with a versioned URL to avoid an old HTTP cache entry.
  try{
    const response=await fetch('./index.html?orbit-calendar-v2',{cache:'no-store'});
    if(response.ok){
      await cache.put('./index.html',response.clone());
      await cache.put('./',response.clone());
    }
  }catch(error){}
  await self.skipWaiting();
})()));

self.addEventListener('activate',event=>event.waitUntil((async()=>{
  for(const name of await caches.keys()){
    if((name.startsWith('orbit-calendar-')||name.startsWith('orbit-shell-'))&&name!==CACHE){
      await caches.delete(name);
    }
  }
  await self.clients.claim();
})()));

self.addEventListener('fetch',event=>{
  if(event.request.method!=='GET'||new URL(event.request.url).origin!==location.origin)return;
  event.respondWith((async()=>{
    const cache=await caches.open(CACHE);
    if(event.request.mode==='navigate'){
      try{
        const response=await fetch(event.request,{cache:'no-store'});
        if(response.ok){
          await cache.put('./index.html',response.clone());
          await cache.put('./',response.clone());
        }
        return response;
      }catch(error){
        return (await cache.match('./index.html'))||Response.error();
      }
    }
    const cached=await cache.match(event.request);
    if(cached)return cached;
    try{
      const response=await fetch(event.request);
      if(response.ok)await cache.put(event.request,response.clone());
      return response;
    }catch(error){
      return (await cache.match('./index.html'))||Response.error();
    }
  })());
});
