export async function mountLibrary(root,request,safe,icon){
  const [docs,source]=await Promise.all([request('library'),request('library/drive').catch(error=>{if(error.status===404)return [];throw error})]);
  if(!root.isConnected)return;
  const rows=source.filter(f=>f.section!=='Photos'&&f.title!=='Photos').map(f=>{
    const entries=f.entries.filter(e=>!e.type.endsWith(' items'));
    return {...f,entries,count:entries.length};
  });
  let category='All';
  const groups=['All','Meetings','Membership','Releases','Planning','Awards'];
  const address=id=>'/api/library/'+id;
  root.innerHTML=`<header class="library-cover"><div class="notes-kicker">${icon('notes',17)} Middleboro DeMolay</div>
    <h1>Chapter <em>Info</em></h1><p>${rows.length} folders · ${docs.length} quick reads · Members only</p>
    <button class="button secondary" data-copy>Copy page link</button></header>
    <label class="library-search">${icon('search')}<input type="search" placeholder="Search files and folders…" aria-label="Search chapter library"></label>
    <div class="drive-directory"></div><h2>Quick reads</h2><div class="library-tabs">${groups.map(g=>'<button>'+g+'</button>').join('')}</div><div class="library-grid"></div>`;
  const grid=root.querySelector('.library-grid'),search=root.querySelector('input');
  const tabs=[...root.querySelectorAll('.library-tabs button')];
  root.querySelector('[data-copy]').onclick=async e=>{
    const button=e.currentTarget;
    const url=location.origin+'/#info';
    try{await navigator.clipboard.writeText(url);button.textContent='Link copied'}
    catch{prompt('Copy the members-only link',url)}
  };
  const directory=root.querySelector('.drive-directory');
  const sections=[...new Set(rows.map(r=>r.section))];
  function external(url,label){
    if(!/^https:\/\/(docs|drive)\.google\.com\//.test(url))return '';
    return '<a target="_blank" rel="noopener noreferrer" href="'+safe(url)+'">'+label+' ↗</a>';
  }
  function drawDirectory(){
    const words=search.value.trim().toLowerCase().split(/\s+/);
    const matches=text=>words.every(w=>text.toLowerCase().includes(w));
    const blocks=sections.map(section=>{
      const folders=rows.filter(f=>f.section===section);
      const count=folders.reduce((n,f)=>n+f.count,0);
      const body=folders.sort((a,b)=>a.folder.localeCompare(b.folder)).map(f=>{
        const heading=section+' '+f.folder;
        const files=f.entries.filter(e=>matches(heading+' '+e.title+' '+e.type+' '+(docs[e.local]?.title||'')));
        if(!files.length&&(!f.folder||!matches(heading)))return '';
        return '<div class="drive-folder">'+external(f.url,safe(f.folder||section))+
          files.map(e=>{
            const doc=docs[e.local];
            return doc?'<button data-doc="'+doc.id+'">'+safe(doc.title)+'<small>Read here</small></button>':
              external(e.url,safe(e.title)+'<small>'+safe(e.type)+'</small>');
          }).join('')+'</div>';
      }).join('');
      if(!body)return '';
      return '<details '+(words[0]?'open':'')+'><summary>'+icon('notes',20)+safe(section)+'<small>'+count.toLocaleString()+' items</small></summary>'+
        '<div class="drive-links">'+external(folders[0].url,'Open in Drive')+'</div>'+body+'</details>';
    }).join('');
    directory.innerHTML=blocks?'<p>Google Drive links open in a new tab. Your Google account needs access.</p>'+blocks:'';
  }
  function draw(){
    drawDirectory();
    tabs.forEach(b=>b.setAttribute('aria-pressed',b.textContent===category));
    const shown=docs.filter(d=>(category==='All'||category===d.category)&&(d.title+' '+d.category).toLowerCase().includes(search.value.trim().toLowerCase()));
    grid.innerHTML=shown.map(d=>`<button class="doc-tile" data-doc="${d.id}">
      <div><img loading="lazy" alt="" src="${address('cover'+d.id+'.jpg')}"></div>
      <small>${safe(d.category)} · ${d.pages} ${d.pages===1?'page':'pages'}</small><strong>${safe(d.title)}</strong></button>`).join('')||'<p>No matching documents.</p>';
  }
  search.oninput=draw;
  for(const b of tabs)b.onclick=()=>{category=b.textContent;draw()};
  directory.onclick=grid.onclick=e=>{
    const button=e.target.closest('[data-doc]');
    if(button)openDoc(docs.find(d=>d.id===Number(button.dataset.doc)),button);
  };
  draw();
  function openDoc(doc,trigger){
    const panel=document.createElement('dialog');
    panel.className='doc-reader';
    panel.setAttribute('aria-label',doc.title);
    panel.innerHTML=`<header><strong>${safe(doc.title)}</strong>
      <a href="${address(doc.id+'.pdf')}" download="${safe(doc.title)}.pdf">Save PDF</a>
      <button aria-label="Close document">${icon('close')}</button></header>
      <div class="doc-stage" tabindex="0"><img alt=""><p role="status"></p></div>
      <footer><button aria-label="Previous page">‹</button><span aria-live="polite"></span><button aria-label="Next page">›</button>
      <button aria-label="Zoom out">−</button><button aria-label="Fit page">Fit</button><button aria-label="Zoom in">+</button></footer>`;
    const [close,prev,next,out,reset,plus]=panel.querySelectorAll('button');
    const stage=panel.querySelector('.doc-stage'),img=stage.querySelector('img'),status=stage.querySelector('p');
    let page=1,zoom=1,touch,serial=0;
    function fit(factor=zoom){
      zoom=Math.min(4,Math.max(1,factor));
      out.disabled=zoom===1;plus.disabled=zoom===4;
      reset.textContent=zoom===1?'Fit':Math.round(zoom*100)+'%';
      if(!img.naturalHeight)return;
      const width=Math.min(stage.clientWidth-24,(stage.clientHeight-24)*img.naturalWidth/img.naturalHeight);
      img.style.width=Math.round(width*zoom)+'px';
      img.style.marginTop=Math.max(12,(stage.clientHeight-width*zoom*img.naturalHeight/img.naturalWidth)/2)+'px';
    }
    async function show(step){
      if(page+step<1||page+step>doc.pages)return;
      page+=step;
      const ticket=++serial;
      prev.disabled=page===1;next.disabled=page===doc.pages;
      panel.querySelector('footer span').textContent=page+' / '+doc.pages;
      status.textContent='Loading page…';img.style.visibility='hidden';
      img.alt=doc.title+', page '+page;
      img.src=address('doc'+doc.id+'-'+page+'.jpg');
      try{
        await img.decode();
        if(ticket!==serial)return;
        fit(1);stage.scrollTo(0,0);status.textContent='';img.style.visibility='visible';
        if(!matchMedia('(prefers-reduced-motion:reduce)').matches)
          img.animate([{opacity:.2,transform:'translateX('+step*38+'px) scale(.98)'},{opacity:1,transform:'none'}],{duration:270,easing:'ease-out'});
      }catch{if(ticket===serial)status.textContent='Page unavailable. Reopen the document or use Save PDF.'}
    }
    const resize=()=>fit();
    window.addEventListener('resize',resize);
    panel.onclose=()=>{window.removeEventListener('resize',resize);panel.remove();trigger.focus({preventScroll:true})};
    close.onclick=()=>panel.close();
    prev.onclick=()=>show(-1);next.onclick=()=>show(1);
    plus.onclick=()=>fit(zoom+.5);out.onclick=()=>fit(zoom-.5);reset.onclick=()=>fit(1);
    img.ondblclick=()=>fit(zoom===1?2:1);
    stage.ontouchstart=e=>touch=e.touches.length===1?e.touches[0]:null;
    stage.ontouchend=e=>{
      if(!touch||zoom!==1)return;
      const t=e.changedTouches[0],dx=t.clientX-touch.clientX;
      if(Math.abs(dx)>50&&Math.abs(dx)>2*Math.abs(t.clientY-touch.clientY))show(dx<0?1:-1);
      touch=null;
    };
    panel.onkeydown=e=>{
      if(e.key==='ArrowLeft')show(-1);
      if(e.key==='ArrowRight')show(1);
      if(e.key==='+')plus.click();
      if(e.key==='-')out.click();
    };
    document.body.append(panel);panel.showModal();show(0);
  }
}
