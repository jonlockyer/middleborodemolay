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

// Retry only public startup files. Never intercept member data or replay writes.
self.addEventListener('install',event=>event.waitUntil(self.skipWaiting()));
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()));
const startup=/^\/(?:styles\.css|(?:app|viewer|notebook|images|export|intro|data|members|schedule)\.js)$/;
async function getStartup(request,page){
  let status=0;
  for(const delay of [0,900,2500,5000]){
    if(delay)await new Promise(resolve=>setTimeout(resolve,delay));
    const controller=new AbortController();
    const timer=setTimeout(()=>controller.abort(),7500);
    try{
      const response=await fetch(request,{cache:'no-store',signal:controller.signal});
      status=response.status;
      if(status<500&&status!==408)return response;
    }catch{status=0}
    finally{clearTimeout(timer)}
  }
  if(!page)return Response.error();
  const detail=status?'The chapter server returned HTTP '+status+'.':'The connection to the chapter server was interrupted.';
  return new Response(`<!doctype html><html lang="en"><meta charset="utf-8">
    <meta name="viewport" content="width=device-width,initial-scale=1">
    <meta http-equiv="refresh" content="6"><title>Middleboro DeMolay</title>
    <body style="margin:14vh auto;padding:0 8%;max-width:440px;color:#fff;background:#171310;font:17px/1.5 system-ui">
    <h1 style="color:#ff934d;font-size:25px">Middleboro DeMolay</h1>
    <h2>Reconnecting…</h2><p>${detail} We'll try again automatically.</p>
    <p>If this continues, check your connection or ask whether the chapter PC is online.</p>
    <a style="display:inline-block;color:#24150c;background:#ff934d;border-radius:16px;padding:12px 18px;text-decoration:none" href="/">Try now</a></body></html>`,
    {headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'}});
}
self.addEventListener('fetch',event=>{
  const request=event.request;
  if(request.method!=='GET')return;
  const url=new URL(request.url);
  if(url.origin!==self.location.origin)return;
  const page=request.mode==='navigate'&&(url.pathname==='/'||url.pathname==='/index.html');
  if(page||startup.test(url.pathname))event.respondWith(getStartup(request,page));
});
