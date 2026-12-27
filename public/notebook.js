import {calendarKey, calendarDate, chapterInput, eventsWithMeetings} from './schedule.js';

const sections=["Scribe’s Report","Treasurer’s Report","Bills","Sickness and Distress","Goodness and Wellbeing","Old and Unfinished Business","New Business","State News","Good of the Order"];
function monthBoundary(day,offset){
  const last=new Date(day.getFullYear(),day.getMonth()+offset+1,0);
  last.setDate(Math.min(day.getDate(),last.getDate()));
  return calendarKey(last);
}

export function meetingPlan(events,date) {
  const day=new Date(date+'T12:00:00');
  const months=Array.from({length:4},(_,i)=>new Date(day.getFullYear(),day.getMonth()+i-1,1));
  const all=eventsWithMeetings(events,months).sort((a,b)=>Date.parse(a.start)-Date.parse(b.start));
  const key=e=>chapterInput(e.start).slice(0,10);
  const meeting=all.find(e=>e.category==='Meeting'&&key(e)===date);
  const from=monthBoundary(day,-1),through=monthBoundary(day,2);
  return {
    title:meeting?.title||'Chapter meeting',
    past:all.filter(e=>key(e)>=from&&key(e)<date).reverse(),
    future:all.filter(e=>key(e)>=date&&key(e)<=through&&e!==meeting),
    agenda:sections.map(()=>({notes:''}))
  };
}

export function mountNotebook(root,events,request,safe,onDenied) {
  const today=calendarDate();
  let date=calendarKey(today),revision=0,dirty=false,timer,writing,closed=false;
  const upcoming=meetingPlan(events,date);
  if(upcoming.title==='Chapter meeting'){
    const next=upcoming.future.find(e=>e.category==='Meeting');
    if(next)date=chapterInput(next.start).slice(0,10);
  }
  const pane=root.querySelector('.minutes-body'),status=root.querySelector('[role=status]');
  const picker=root.querySelector('input[type=date]'),saved=root.querySelector('select');
  const saveButton=root.querySelector('[data-save]');
  const index=root.querySelector('.section-links'),jump=root.querySelector('.agenda-jump select');
  const toggle=root.querySelector('.reading-toggle'),heading=root.querySelector('.meeting-name');
  const dateLabel=date=>new Date(date+'T12:00:00').toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric'});
  const prompts=[
    'Minutes to approve, corrections and correspondence…',
    'Balances, receipts and expenses to report…',
    'Bills to present and payments to approve…',
    'Members to check in on and support to arrange…',
    'Milestones, congratulations and good news…',
    'Event recaps, open motions and follow-ups…',
    'Proposals, upcoming plans and who will take the lead…',
    'State announcements, deadlines and opportunities…',
    'Final announcements, acknowledgments and closing remarks…'
  ];
  const parts=()=>Array.from(pane.querySelectorAll('.agenda-part'));
  const buttons=sections.map((label,i)=>{
    const button=document.createElement('button');
    button.innerHTML='<span>0'+(i+1)+'</span>'+label+'<i></i>';
    button.onclick=()=>go(i);
    index.append(button);
    jump.add(new Option('0'+(i+1)+'  '+label,i));
    return button;
  });
  let current=-1,frame;
  function highlight(i){
    if(current===i)return;
    current=i;
    buttons.forEach((button,j)=>button.setAttribute('aria-current',i===j?'step':'false'));
    jump.value=String(i);
  }
  function track(){
    if(frame||closed)return;
    frame=requestAnimationFrame(()=>{
      frame=null;
      const cards=parts();
      if(!cards.length)return;
      const last=scrollY+innerHeight>=document.documentElement.scrollHeight-3;
      const at=cards.filter(el=>el.getBoundingClientRect().top<Math.max(innerHeight*.24,100)).length;
      highlight(last?cards.length-1:Math.max(0,at-1));
    });
  }
  function go(i){
    const target=parts()[i];
    if(!target)return;
    highlight(i);
    target.scrollIntoView({block:'start',behavior:matchMedia('(prefers-reduced-motion:reduce)').matches?'instant':'smooth'});
  }
  function summarize(){
    let count=0;
    parts().forEach((part,i)=>{
      const filled=!!part.querySelector('textarea').value.trim();
      buttons[i].classList.toggle('has-notes',filled);
      buttons[i].setAttribute('aria-label',sections[i]+(filled?', has notes':''));
      jump.options[i].text='0'+(i+1)+'  '+sections[i]+(filled?'  ✓':'');
      if(filled)count++;
    });
    root.querySelector('.note-total').textContent=count+' of 9 with notes';
    root.querySelector('.notes-track i').style.width=(count/9*100)+'%';
  }
  function fit(field){
    field.style.height='auto';
    field.style.height=(field.scrollHeight+3)+'px';
  }
  function resize(){
    if(!root.classList.contains('reading'))pane.querySelectorAll('textarea').forEach(fit);
    track();
  }
  function mode(reading){
    root.classList.toggle('reading',reading);
    toggle.setAttribute('aria-pressed',String(reading));
    toggle.querySelector('span').textContent=reading?'Edit notes':'Read mode';
    for(const part of parts()){
      const field=part.querySelector('textarea'),text=part.querySelector('.agenda-text');
      text.textContent=field.value.trim()||'No notes';
      text.classList.toggle('blank',!field.value.trim());
    }
    resize();
  }
  jump.onchange=()=>go(Number(jump.value));
  toggle.onclick=()=>{
    const previous=current;
    const scrolled=pane.getBoundingClientRect().top<0;
    mode(!root.classList.contains('reading'));
    if(scrolled)go(previous);
  };
  window.addEventListener('scroll',track,{passive:true});
  window.addEventListener('resize',resize);

  const rows=()=>Array.from(pane.querySelectorAll('.agenda-part'),part=>({
    notes:part.querySelector('textarea').value
  }));
  function failure(error){
    if(error.status===403||error.status===401){closed=true;root.replaceChildren();onDenied();return}
    status.textContent=error.message||'Could not save. Try again.';
  }
  async function save() {
    clearTimeout(timer);
    if(writing)await writing;
    if(!dirty||closed)return;
    const agenda=rows();
    if(agenda.length!==9)return;
    dirty=false;status.textContent='Saving…';
    writing=request('notes',{action:'save',date,revision,agenda}).then(result=>{
      revision=result.revision;
      if(!Array.from(saved.options).some(o=>o.value===date))saved.add(new Option(dateLabel(date),date),1);
      status.textContent=dirty?'Unsaved changes':'Saved';
    }).catch(err=>{dirty=true;failure(err);throw err}).finally(()=>writing=null);
    await writing;
    if(dirty)await save();
  }
  function eventList(list,heading) {
    return '<details class="agenda-events"><summary>'+heading+' <b>'+list.length+'</b></summary>'+
      (list.length?'<ul>'+list.map(event=>{
        const info=[event.category,event.location,event.attire&&'Attire · '+event.attire].filter(Boolean);
        const day=new Date(chapterInput(event.start).slice(0,10)+'T12:00:00');
        return '<li><time>'+day.toLocaleDateString('en-US',{month:'short'})+'<b>'+day.getDate()+'</b></time><div><strong>'+safe(event.title)+'</strong>'+
          '<p>'+info.map(safe).join(' · ')+'</p>'+(event.details?'<p>'+safe(event.details)+'</p>':'')+
          '<small>'+ (event.attendees?.length||0)+' going · '+(event.declined?.length||0)+' not going</small></div></li>';
      }).join('')+'</ul>':'<p>No events in this period.</p>')+'</details>';
  }
  async function open(next) {
    if(!next){picker.value=date;return}
    picker.disabled=saved.disabled=saveButton.disabled=true;
    pane.inert=true;
    try{
      await save();
      status.textContent='Loading…';
      const result=await request('notes',{action:'load',date:next});
      if(closed)return;
      date=next;revision=result.revision;
      const plan=meetingPlan(events,date),agenda=result.agenda||plan.agenda;
      saved.replaceChildren(new Option('Saved meetings',''),...result.dates.map(d=>new Option(dateLabel(d),d)));
      heading.textContent=plan.title+' · '+dateLabel(date);
      pane.innerHTML=sections.map((label,i)=>
        `<section class="agenda-part"><header><small>0${i+1}</small><h3>${label}</h3></header>
        ${i===5?eventList(plan.past,'Past events · Last month'):i===6?eventList(plan.future,'Upcoming events · Next two months'):''}
        <textarea aria-label="${label} notes" rows="2" maxlength="3000" placeholder="${prompts[i]}">${safe(agenda[i].notes)}</textarea><div class="agenda-text"></div></section>`
      ).join('');
      summarize();mode(root.classList.contains('reading'));highlight(0);
      status.textContent=revision?'Saved':'New meeting';
    }catch(err){failure(err)}
    finally{picker.value=date;saved.value='';picker.disabled=saved.disabled=saveButton.disabled=false;pane.inert=false}
  }
  picker.onchange=()=>open(picker.value);
  saved.onchange=()=>open(saved.value);
  saveButton.onclick=()=>save().catch(()=>{});
  pane.oninput=e=>{
    if(!e.target.matches('textarea'))return;
    fit(e.target);summarize();
    dirty=true;status.textContent='Unsaved changes';clearTimeout(timer);
    timer=setTimeout(()=>save().catch(()=>{}),650);
  };
  const warn=e=>{if(dirty||writing){e.preventDefault();e.returnValue=''}};
  window.addEventListener('beforeunload',warn);
  open(date);
  return {save,update(latest){
    if(closed||JSON.stringify(latest)===JSON.stringify(events))return;
    events=latest;
    const plan=meetingPlan(events,date);
    heading.textContent=plan.title+' · '+dateLabel(date);
    pane.querySelectorAll('.agenda-events').forEach((list,index)=>{
      const temp=document.createElement('template');
      temp.innerHTML=index?eventList(plan.future,'Upcoming events · Next two months'):eventList(plan.past,'Past events · Last month');
      temp.content.firstChild.open=list.open;
      list.replaceWith(temp.content);
    });
  },close(){
    window.removeEventListener('scroll',track);window.removeEventListener('resize',resize);
    cancelAnimationFrame(frame);closed=true;clearTimeout(timer);window.removeEventListener('beforeunload',warn)}};
}
