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
      if(!Array.from(saved.options).some(o=>o.value===date))saved.add(new Option(date,date),1);
      status.textContent=dirty?'Unsaved changes':'Saved';
    }).catch(err=>{dirty=true;failure(err);throw err}).finally(()=>writing=null);
    await writing;
    if(dirty)await save();
  }
  function eventList(list,heading) {
    return '<details class="agenda-events" open><summary>'+heading+' · '+list.length+'</summary>'+
      (list.length?'<ul>'+list.map(event=>{
        const info=[event.category,event.location,event.attire&&'Attire · '+event.attire].filter(Boolean);
        return '<li><time>'+chapterInput(event.start).slice(0,10)+'</time><strong>'+safe(event.title)+'</strong>'+
          '<p>'+info.map(safe).join(' · ')+'</p>'+(event.details?'<p>'+safe(event.details)+'</p>':'')+
          '<small>'+ (event.attendees?.length||0)+' going · '+(event.declined?.length||0)+' not going</small></li>';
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
      saved.replaceChildren(new Option('Saved meetings',''),...result.dates.map(d=>new Option(d,d)));
      pane.innerHTML='<h2>'+safe(plan.title)+'</h2><p>Meeting agenda</p>'+sections.map((label,i)=>
        `<section class="agenda-part surface"><header><small>0${i+1}</small><h3>${label}</h3></header>
        ${i===5?eventList(plan.past,'Past events · Last month'):i===6?eventList(plan.future,'Upcoming events · Next two months'):''}
        <textarea aria-label="${label} notes" rows="3" maxlength="3000" placeholder="Notes for ${label.toLowerCase()}…">${safe(agenda[i].notes)}</textarea></section>`
      ).join('');
      status.textContent=revision?'Saved':'New meeting';
    }catch(err){failure(err)}
    finally{picker.value=date;saved.value='';picker.disabled=saved.disabled=saveButton.disabled=false;pane.inert=false}
  }
  picker.onchange=()=>open(picker.value);
  saved.onchange=()=>open(saved.value);
  saveButton.onclick=()=>save().catch(()=>{});
  pane.oninput=()=>{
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
    const title=pane.querySelector('h2');
    if(title)title.textContent=plan.title;
    pane.querySelectorAll('.agenda-events').forEach((list,index)=>{
      const temp=document.createElement('template');
      temp.innerHTML=index?eventList(plan.future,'Upcoming events · Next two months'):eventList(plan.past,'Past events · Last month');
      temp.content.firstChild.open=list.open;
      list.replaceWith(temp.content);
    });
  },close(){closed=true;clearTimeout(timer);window.removeEventListener('beforeunload',warn)}};
}
