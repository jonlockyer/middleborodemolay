export function openViewer({button,title,contacts,safe,send,canShare}){
  const group=[...button.closest('.photo-grid').querySelectorAll('[data-action="enlarge"]')];
  const source=button.closest('.album-grid')?'archive':'post';
  let index=group.indexOf(button),zoom=1,x=0,y=0,url,file,controller,first,lastTap=0;
  const viewer=document.createElement('dialog');
  viewer.className='gallery-viewer';
  viewer.setAttribute('aria-label','Photo viewer');
  viewer.innerHTML=`<header><div><strong>${safe(title)}</strong><small></small></div>
    <button aria-label="Close photo">×</button></header>
    <div class="lens"><img alt="Chapter photo" draggable="false">
      <button aria-label="Previous photo">‹</button><button aria-label="Next photo">›</button></div>
    <p role="status"></p>
    <footer><div><button aria-label="Zoom out">−</button><button aria-label="Reset zoom">100%</button><button aria-label="Zoom in">+</button></div>
    <div><button disabled>Save</button><button class="send-photo">Send in DM</button></div></footer>
    <form hidden><label>Share this photo with<select required><option value="">Choose a member</option>
      ${contacts.map(p=>'<option value="'+safe(p.id)+'">'+safe(p.name)+'</option>').join('')}</select></label>
    <button type="button">Cancel</button><button type="submit">Send photo</button></form>`;
  const [close,prev,next,out,reset,plus,save,share,cancel,submit]=viewer.querySelectorAll('button');
  const lens=viewer.querySelector('.lens'),img=lens.querySelector('img'),caption=viewer.querySelector('small');
  const note=viewer.querySelector('p'),form=viewer.querySelector('form'),picker=form.querySelector('select');
  const points=new Map();
  const clamp=(v,max)=>Math.max(-max,Math.min(max,v));
  const motion=!matchMedia('(prefers-reduced-motion: reduce)').matches;
  function draw(){
    const ratio=Math.min(lens.clientWidth/img.naturalWidth,lens.clientHeight/img.naturalHeight);
    if(img.naturalWidth){
      x=clamp(x,Math.max(0,(img.naturalWidth*ratio*zoom-lens.clientWidth)/2));
      y=clamp(y,Math.max(0,(img.naturalHeight*ratio*zoom-lens.clientHeight)/2));
    }
    img.style.transform='translate3d('+x+'px,'+y+'px,0) scale('+zoom+')';
    reset.textContent=Math.round(zoom*100)+'%';
    out.disabled=zoom<=1;plus.disabled=zoom>=5;
    lens.classList.toggle('zoomed',zoom>1);
  }
  function scale(value,cx=0,cy=0){
    const z=Math.min(5,Math.max(1,value));
    x=(x-cx)*z/zoom+cx;y=(y-cy)*z/zoom+cy;
    zoom=z;if(z===1)x=y=0;draw();
  }
  async function show(delta){
    index=(index+delta+group.length)%group.length;
    const current=group[index],id=current.dataset.id;
    const src=current.querySelector('img').src.replace('/albums/thumb/','/albums/image/');
    controller?.abort();controller=new AbortController();
    const signal=controller.signal;
    if(url)URL.revokeObjectURL(url);
    file=null;save.disabled=true;share.disabled=true;
    img.removeAttribute('src');form.hidden=true;picker.value='';scale(1);
    caption.textContent=(index+1)+' of '+group.length;
    note.textContent='Loading photo…';
    share.hidden=!canShare(source,id);
    try{
      const r=await fetch(src,{signal});
      if(!r.ok||!r.headers.get('content-type')?.startsWith('image/'))throw Error();
      const blob=await r.blob();
      if(signal.aborted)return;
      url=URL.createObjectURL(blob);img.src=url;
      await img.decode();
      if(signal.aborted)return;
      caption.textContent+='  ·  '+img.naturalWidth+' × '+img.naturalHeight;
      file=new File([blob],'Middleboro-DeMolay-'+id.slice(0,8)+'.jpg',{type:'image/jpeg'});
      note.textContent='Double-tap or pinch to zoom · Swipe to browse';
      save.disabled=false;share.disabled=!contacts.length;draw();
      if(motion)img.animate([{opacity:0,transform:'translateX('+delta*48+'px) scale(.96)'},{opacity:1,transform:'none'}],{duration:245,easing:'ease-out'});
    }catch{if(!signal.aborted)note.textContent='Photo unavailable. It may have been removed.'}
  }
  prev.hidden=next.hidden=group.length===1;
  prev.onclick=()=>show(-1);next.onclick=()=>show(1);
  close.onclick=()=>viewer.close();
  out.onclick=()=>scale(zoom/1.5);plus.onclick=()=>scale(zoom*1.5);reset.onclick=()=>scale(1);
  viewer.onkeydown=e=>{
    if(!form.hidden)return;
    if(e.key==='ArrowLeft')prev.click();
    if(e.key==='ArrowRight')next.click();
    if(e.key==='+')plus.click();
    if(e.key==='-')out.click();
    if(e.key==='0')reset.click();
  };
  lens.onwheel=e=>{e.preventDefault();scale(zoom*Math.exp(-e.deltaY*.002))};
  lens.onpointerdown=e=>{
    if(e.target.closest('button')||!file)return;
    lens.setPointerCapture(e.pointerId);
    points.set(e.pointerId,e);
    first=points.size===1?e:null;
    lens.classList.add('dragging');
  };
  lens.onpointermove=e=>{
    const last=points.get(e.pointerId);if(!last)return;
    const peer=[...points.values()].find(p=>p.pointerId!==e.pointerId);
    if(peer){
      const distance=p=>Math.hypot(p.clientX-peer.clientX,p.clientY-peer.clientY);
      const box=lens.getBoundingClientRect();
      if(distance(last)>1)scale(zoom*distance(e)/distance(last),(peer.clientX+e.clientX)/2-box.left-box.width/2,(peer.clientY+e.clientY)/2-box.top-box.height/2);
    }else if(zoom>1){
      x+=e.clientX-last.clientX;y+=e.clientY-last.clientY;draw();
    }else if(first && motion)img.style.transform='translateX('+((e.clientX-first.clientX)*.65)+'px)';
    points.set(e.pointerId,e);
  };
  lens.onpointerup=lens.onpointercancel=e=>{
    if(!points.delete(e.pointerId)||points.size)return;
    lens.classList.remove('dragging');draw();
    if(!first||e.type==='pointercancel')return;
    const dx=e.clientX-first.clientX,dy=e.clientY-first.clientY;
    if(zoom===1&&Math.abs(dx)>48&&Math.abs(dx)>Math.abs(dy)*1.3&&group.length>1)show(dx<0?1:-1);
    else if(zoom===1&&dy>95&&dy>Math.abs(dx)*1.5)viewer.close();
    else if(Math.hypot(dx,dy)<12){
      const rect=lens.getBoundingClientRect();
      if(Date.now()-lastTap<330){scale(zoom>1?1:2.5,e.clientX-rect.left-rect.width/2,e.clientY-rect.top-rect.height/2);lastTap=0}
      else lastTap=Date.now();
    }
  };
  save.onclick=async()=>{
    if(!file)return;
    const download=()=>{
      const link=document.createElement('a');
      link.download=file.name;link.href=url;viewer.append(link);link.click();link.remove();
    };
    if(navigator.canShare?.({files:[file]}) && navigator.share){
      note.textContent='On iPhone, choose Save Image in the share sheet.';
      try{await navigator.share({files:[file]})}catch(e){if(e.name!=='AbortError')download()}
    }else download();
  };
  share.onclick=()=>{form.hidden=false;picker.focus()};
  cancel.onclick=()=>{form.hidden=true};
  form.onsubmit=async e=>{
    e.preventDefault();
    if(submit.disabled||!picker.value)return;
    const peer=picker.value;
    submit.disabled=true;
    try{
      await send(peer,{source,id:group[index].dataset.id});
      form.hidden=true;note.textContent='Photo sent to '+contacts.find(p=>p.id===peer).name+'.';
    }catch(err){note.textContent=err.message}
    finally{submit.disabled=false}
  };
  viewer.onclose=()=>{controller?.abort();if(url)URL.revokeObjectURL(url);viewer.remove();button.focus({preventScroll:true})};
  document.body.append(viewer);viewer.showModal();show(0);
}
