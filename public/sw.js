self.addEventListener('push', event => {
  const payload = event.data.json();
  if (payload.type === 'dm' && /^[a-f0-9-]{36}$/.test(payload.id)) {
    event.waitUntil(self.registration.showNotification(payload.sender, {
      body: payload.preview, tag: 'dm-'+payload.id, icon: '/assets/hub-192.png',
      data: {message:payload.id}
    }));
    return;
  }
  const { start, tag } = payload;
  const minutes = Math.ceil((Date.parse(start) - Date.now()) / 60000);
  if (minutes <= 0) return;
  const duration = minutes >= 120 ? 'about ' + Math.round(minutes / 60) + ' hours' : minutes + (minutes === 1 ? ' minute' : ' minutes');
  event.waitUntil(self.registration.showNotification('Middleboro DeMolay', {
    body: 'Your chapter event starts in ' + duration + '. Tap for details.',
    icon: '/assets/chapter-mark.webp', tag
  }));
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  const id=event.notification.data?.message;
  const path=/^[a-f0-9-]{36}$/.test(id) ? '/#messages/'+id : '/#notifications';
  event.waitUntil(self.clients.openWindow(path));
});

// Keep private content off disk. Only handle failed navigations, never API traffic.
self.addEventListener('install',event=>event.waitUntil(self.skipWaiting()));
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()));
self.addEventListener('fetch',event=>{
  const url=new URL(event.request.url);
  if(event.request.mode!=='navigate'||url.origin!==self.location.origin||url.pathname!=='/')return;
  event.respondWith((async()=>{
    try{
      const page=await fetch(event.request);
      if(page.status<500 && page.status!==530)return page;
    }catch{}
    try{
      const retry=await fetch('/',{cache:'no-store'});
      if(retry.ok)return retry;
    }catch{}
    return new Response('<!doctype html><html lang="en"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Middleboro DeMolay</title><body style="color:#fff;background:#171310;font:17px system-ui;margin:12vh 9vw"><h1 style="color:#ff873f">Middleboro DeMolay</h1><p>The chapter server could not be reached. Check your internet connection and try again.</p><p><a style="color:#ffad76" href="/">Reconnect</a></p><p>If Safari works but the icon does not, remove the old icon and add this site again from Safari.</p></body></html>',{headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'}});
  })());
});
