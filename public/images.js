const sleepFrame = () => new Promise(resolve => requestAnimationFrame(resolve));

async function bitmapFor(file, max) {
  if (!file || !/^image\/(jpeg|png|webp|heic|heif|avif)$/i.test(file.type))
    throw new Error('Choose a JPEG, PNG, WebP, HEIC or AVIF photo.');
  try {
    const image = await createImageBitmap(file);
    const scale = Math.min(1,max/Math.max(image.width,image.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1,Math.round(image.width*scale));
    canvas.height = Math.max(1,Math.round(image.height*scale));
    const ctx = canvas.getContext('2d');
    ctx.fillStyle='#211b18';
    ctx.fillRect(0,0,canvas.width,canvas.height);
    ctx.drawImage(image,0,0,canvas.width,canvas.height);
    image.close();
    return canvas;
  } catch {
    throw new Error('This device could not decode the photo. Try exporting it as a JPEG.');
  }
}

export async function cropProfile(file) {
  const image = await bitmapFor(file,2400);
  const editor = document.createElement('dialog');
  editor.className='crop-editor';
  editor.setAttribute('aria-label','Crop profile photo');
  editor.innerHTML=`<div class="crop-head"><small>MIDDLEBORO DEMOLAY</small><h2>Frame your photo</h2></div>
    <div class="crop-frame"><canvas width="640" height="640" tabindex="0" aria-label="Drag or use arrow keys to position your photo"></canvas><i></i></div>
    <p>Drag to position · Pinch or slide to zoom</p>
    <label>Zoom <input type="range" min="1" max="5" step=".01" value="1"></label>
    <footer><button class="text-link" type="button">Cancel</button><button class="button secondary" type="button">Reset</button><button class="button primary" type="button">Use photo</button></footer>`;
  document.body.append(editor);
  const canvas=editor.querySelector('canvas'), ctx=canvas.getContext('2d');
  const range=editor.querySelector('input'), [cancel, reset, done]=editor.querySelectorAll('button');
  let x=0,y=0,zoom=1;
  const base=640/Math.min(image.width,image.height);
  const points=new Map();
  function paint(){
    const w=image.width*base*zoom, h=image.height*base*zoom;
    x=Math.min((w-640)/2,Math.max((640-w)/2,x));
    y=Math.min((h-640)/2,Math.max((640-h)/2,y));
    ctx.drawImage(image,(640-w)/2+x,(640-h)/2+y,w,h);
  }
  function resize(value) {
    const next=Math.max(1,Math.min(5,value));
    x*=next/zoom; y*=next/zoom; zoom=next;
    range.value=String(next);
    paint();
  }
  range.oninput=()=>resize(Number(range.value));
  reset.onclick=()=>{ x=y=0;resize(1); };
  canvas.onpointerdown=e=>{
    canvas.setPointerCapture(e.pointerId);
    points.set(e.pointerId,[e.clientX,e.clientY]);
  };
  canvas.onpointermove=e=>{
    const last=points.get(e.pointerId);
    if(!last)return;
    const other=[...points].find(([id])=>id!==e.pointerId)?.[1];
    if(other) {
      const prev=Math.hypot(last[0]-other[0],last[1]-other[1]);
      if(prev>1)resize(zoom*Math.hypot(e.clientX-other[0],e.clientY-other[1])/prev);
    } else {
      x+=(e.clientX-last[0])*640/canvas.clientWidth;
      y+=(e.clientY-last[1])*640/canvas.clientHeight;
      paint();
    }
    points.set(e.pointerId,[e.clientX,e.clientY]);
  };
  canvas.onlostpointercapture=canvas.onpointerup=canvas.onpointercancel=e=>points.delete(e.pointerId);
  canvas.onkeydown=e=>{
    if(!e.key.startsWith('Arrow'))return;
    e.preventDefault();
    x+=e.key==='ArrowLeft'?-12:e.key==='ArrowRight'?12:0;
    y+=e.key==='ArrowUp'?-12:e.key==='ArrowDown'?12:0;
    paint();
  };
  cancel.onclick=()=>editor.close();
  done.onclick=()=>editor.close('apply');
  paint();
  editor.showModal();
  await new Promise(resolve=>editor.addEventListener('close',resolve,{once:true}));
  editor.remove();
  return editor.returnValue==='apply'?canvas:null;
}

export async function compressPost(file) {
  let canvas=await bitmapFor(file,1920);
  for (let pass=0;pass<5;pass++) {
    const encoded=canvas.toDataURL('image/jpeg',pass===0?.86:.76);
    if (encoded.startsWith('data:image/jpeg;base64,') && encoded.length<=1000000) return encoded.slice(23);
    const next=document.createElement('canvas');
    next.width=Math.max(1,Math.round(canvas.width*.78));
    next.height=Math.max(1,Math.round(canvas.height*.78));
    next.getContext('2d').drawImage(canvas,0,0,next.width,next.height);
    canvas=next;
    await sleepFrame();
  }
  throw new Error('Unable to compress this photo. Try a different image.');
}
