const prefix='syd26-'+self.registration.scope
const cache=prefix+'-3'
const files=['./','./index.html','./manifest.webmanifest','./icon.png','./itinerary.js','./app.js']
self.oninstall=e=>e.waitUntil(caches.open(cache).then(c=>c.addAll(files)).then(()=>self.skipWaiting()))
self.onactivate=e=>e.waitUntil((async()=>{
  for(const name of await caches.keys()){
    if(name.startsWith(prefix)&&name!==cache)await caches.delete(name)
  }
  await self.clients.claim()
})())
self.onfetch=e=>{
  if(e.request.method!=='GET'||!e.request.url.startsWith(self.registration.scope))return
  const relative=e.request.url.slice(self.registration.scope.length).split('?')[0]
  if(!files.includes('./'+relative))return
  e.respondWith(fetch(e.request).catch(async()=>await caches.match(e.request,{cacheName:cache,ignoreSearch:true})||Response.error()))
}
