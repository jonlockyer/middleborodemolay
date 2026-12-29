import {openViewer} from './viewer.js';
import {mountNotebook} from './notebook.js?v=19';
import { cropProfile,compressPost } from './images.js';
import { calendarFile, exportWindow } from './export.js';
import { intro } from './intro.js';
import { chapter, preview, requestApi } from './data.js?v=launch12';
import { conversationKey, canModerate, isAdmin, memberGroups, officeName, offices } from './members.js';
import { attireOptions, calendarDate, calendarKey, chapterInput, chapterInstant, chapterTimeZone, eventsWithMeetings, locations, scheduledEvent } from './schedule.js';

const paths = {
  notes:'<rect x="5" y="3" width="16" height="18" rx="2"/><path d="M2 8h6M2 16h6m3-8h6m-6 4h6m-6 4h4"/>',
  photos: '<rect x="3" y="4" width="18" height="16" rx="3"/><circle cx="9" cy="10" r="2"/><path d="m4 18 5-5 3 3 4-5 5 6"/>',
  save: '<path d="M5 3h14v18l-7-5-7 5Z"/>',
  trash: '<path d="M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7"/>',
  users: '<circle cx="9" cy="8" r="3"/><path d="M3 20v-2a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v2M16 5a3 3 0 0 1 0 6m5 9v-2a4 4 0 0 0-3-4"/>',
  shirt: '<path d="M8 4 3 7l2 5 3-1v9h8v-9l3 1 2-5-5-3a4 4 0 0 1-8 0Z"/>',
  home: '<path d="m3 10 9-7 9 7v9a2 2 0 0 1-2 2h-4v-7H9v7H5a2 2 0 0 1-2-2z"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M16 3v4M8 3v4M3 10h18m-13 5h2m4 0h2m-8 3h2"/>',
  message: '<path d="M20.5 11.5a8.5 8.5 0 0 1-8.5 8.5 9 9 0 0 1-3.7-.8L4 20l.9-3.8a8.5 8.5 0 1 1 15.6-4.7Z"/><path d="M8.5 11.5h7"/>',
  bell: '<path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9m-8 12a2 2 0 0 0 4 0"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  chevron: '<path d="m9 6 6 6-6 6"/>',
  back: '<path d="m15 6-6 6 6 6"/>',
  arrow: '<path d="M4 12h15m-6-6 6 6-6 6"/>',
  down: '<path d="m6 9 6 6 6-6"/>',
  pin: '<path d="m15 3 6 6-4 1-2 4v3l-8-8h3l4-2 1-4Zm-4 10-6 6"/>',
  heart: '<path d="M20.4 5.7a5 5 0 0 0-7.1 0L12 7l-1.3-1.3a5 5 0 0 0-7.1 7.1l1.3 1.3L12 21l7.1-6.9 1.3-1.3a5 5 0 0 0 0-7.1Z"/>',
  location: '<path d="M19 10c0 5-7 10-7 10s-7-5-7-10a7 7 0 1 1 14 0Z"/><circle cx="12" cy="10" r="2"/>',
  check: '<path d="m5 12 4 4L19 6"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  send: '<path d="m12 19 0-14m-6 6 6-6 6 6"/>',
  edit: '<path d="m4 16-1 5 5-1L20 8l-4-4L4 16Zm10-10 4 4"/>',
  search: '<circle cx="11" cy="11" r="6"/><path d="m16 16 4 4"/>'
};
const icon = (name, size = 20) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name]}</svg>`;
const safe = (value) => String(value ?? '').replace(/[&<>"']/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]);
const format = (value, options) => new Intl.DateTimeFormat('en-US', options).format(new Date(value));
const eventFormat = (date, options) => format(date, { ...options, timeZone: chapterTimeZone });
const clock = (date, timeZone) => format(date, { hour: 'numeric', minute: '2-digit', timeZone });
const shortDate = (date) => format(date, { weekday: 'short', month: 'short', day: 'numeric' });
const longDate = (date) => format(date, { weekday: 'long', month: 'long', day: 'numeric' });
const monthName = (date) => format(date, { month: 'long', year: 'numeric' });
const chapterMark = new URL('./assets/chapter-mark.webp', import.meta.url).href;
const app = document.querySelector('#app');
const dialog = document.querySelector('#dialog');
const toast = document.querySelector('#toast');

let data = null;
let busy = false;
let view = route();
let selectedDay = calendarDate();
let month = new Date(selectedDay.getFullYear(), selectedDay.getMonth(), 1);
let activeContact;
let mobileConversation = false;
let launchedFromAlert = false;
let postFilter = 'all';
let query = '';
let saved = new Set();

function savedKey() {
  if (preview) return 'middleboro.demo.saved';
  return 'middleboro.saved.' + data.memberId;
}

function feed() {
  const term = query.trim().toLowerCase();
  const posts = data.posts.filter(post => {
    if (postFilter === 'saved' && !saved.has(post.id)) return false;
    if (postFilter === 'mine' && post.author !== data.memberId) return false;
    if (postFilter === 'pinned' && !post.pinned) return false;
    return [member(post.author).name, post.title, post.body].some(value => value?.toLowerCase().includes(term));
  });
  const score = post => post.likes + post.likedBy.length + post.comments.length;
  posts.sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned) || (postFilter === 'popular' && score(b) - score(a)) || new Date(b.created) - new Date(a.created));
  if (posts.length) return posts.map(postCard).join('');
  const message = query.trim() ? 'No matching posts' : ({
    saved: 'Bookmark a post to find it here', pinned: 'No pinned posts yet', mine: 'You haven’t posted yet'
  })[postFilter] ?? 'Start the conversation';
  return `<div class="surface empty first-post">${icon(postFilter === 'saved' ? 'save' : 'message', 28)}<h3>${message}</h3>
    ${query.trim() || postFilter !== 'all' ? '<button class="text-link" data-action="reset-feed">See all posts</button>' : '<p>Share a chapter update, a question, or an idea.</p>'}</div>`;
}
let openComments = new Set();
let toastTimer;

function route() {
  const section = location.hash.slice(1);
  return ['info','notes','calendar', 'photos', 'messages', 'members', 'notifications'].includes(section) ? section : 'home';
}

function groupChat(id=activeContact){
  return data?.rooms?.find(r=>r.id===id);
}
function member(id) {
  if(id?.startsWith('room-'))return groupChat(id)??chapter;
  return data.members.find((person) => person.id === id) ?? chapter;
}

function currentMember() {
  return member(data.memberId);
}

function contacts() {
  return [...data.members.filter((person) => person.id !== data.memberId),...(data.rooms||[])];
}

function threadKey(contact) {
  return contact?.startsWith('room-')?contact:conversationKey(data.memberId, contact);
}

function reminders() {
  return data.notifications.filter((notice) => notice.memberId === data.memberId);
}

function attendance(event) {
  return event.attendees.includes(data.memberId);
}

function eventById(id) {
  if (!id) return undefined;
  return data.events.find((event) => event.id === id) ?? scheduledEvent(id);
}

function avatar(person, size = '') {
  if(person.room&&!person.photo)return '<span class="avatar room-icon">'+icon('users',21)+'</span>';
  if (person.photo) return `<span class="avatar photo ${size}"><img alt="" src="/api/photo/${encodeURIComponent(person.photo)}"></span>`;
  return person.id === 'chapter'
    ? `<span class="avatar chapter-avatar ${size}"><img src="${chapterMark}" alt=""></span>`
    : `<span class="avatar orange ${size}" aria-hidden="true">${safe(person.name.split(/\s+/).slice(0, 2).map((word) => [...word][0]).join('').toUpperCase())}</span>`;
}

function relativeTime(value) {
  const minutes = Math.max(0, Math.floor((Date.now() - new Date(value)) / 60_000));
  if (minutes < 1) return 'Just now';
  if (minutes < 60) return `${minutes}m ago`;
  if (minutes < 1440) return `${Math.floor(minutes / 60)}h ago`;
  if (minutes < 10080) return `${Math.floor(minutes / 1440)}d ago`;
  return shortDate(value);
}

function eventSpan(event) {
  const currentYear = calendarDate().getFullYear();
  const year = [event.start, event.end].some((date) => calendarDate(date).getFullYear() !== currentYear) ? 'numeric' : undefined;
  const dateLabel = (value) => eventFormat(value, { weekday: 'short', month: 'short', day: 'numeric', year });
  const time = (value) => clock(value, chapterTimeZone);
  return calendarKey(calendarDate(event.start)) === calendarKey(calendarDate(event.end))
    ? `${dateLabel(event.start)} · ${time(event.start)}–${time(event.end)} ET`
    : `${dateLabel(event.start)}, ${time(event.start)} – ${dateLabel(event.end)}, ${time(event.end)} ET`;
}

function upcoming() {
  const now = new Date();
  const today = calendarDate(now);
  const months = Array.from({ length: 3 }, (_, offset) => new Date(today.getFullYear(), today.getMonth() + offset, 1));
  return eventsWithMeetings(data.events, months).filter((event) => new Date(event.end) > now).sort(byStart);
}

function byStart(first, second) {
  return new Date(first.start) - new Date(second.start);
}

function activity(section, sender) {
  return (data?.unread??[]).filter(row=>row.section===section && (!sender || row.sender===sender));
}

function bubble(n) {
  return n ? '<small class="nav-count" aria-label="'+n+' unread">'+(n>99?'99+':n)+'</small>' : '';
}

function dateBadges(){
  if(view!=='calendar')return;
  const ids=new Set(activity('calendar').map(row=>row.item));
  const unread=data.events.filter(event=>ids.has(event.id));
  for(const day of app.querySelectorAll('.calendar-day')){
    day.querySelector('.nav-count')?.remove();
    const count=eventsOn(new Date(day.dataset.id+'T12:00:00'),unread).length;
    if(count)day.insertAdjacentHTML('beforeend',bubble(count));
  }
}
function newEvents() {
  const ids=new Set(activity('calendar').map(row=>row.item));
  const events=data.events.filter(event=>ids.has(event.id)).sort(byStart);
  if(!events.length)return '';
  return '<section class="surface recent-events"><div class="section-heading"><h2>New events '+bubble(events.length)+'</h2><button class="text-link" data-action="seen-events">Mark all as seen</button></div>'+events.map(eventRow).join('')+'</section>';
}

const pendingReads=new Set();
async function acknowledge(items) {
  if(!data || preview || !items.length)return;
  const owner=data.memberId;
  const ids=items.filter(id=>!pendingReads.has(id));
  if(!ids.length)return;
  ids.forEach(id=>pendingReads.add(id));
  try {
    for(let i=0;i<ids.length;i+=250)await requestApi('seen',{ids:ids.slice(i,i+250)});
    if(data?.memberId!==owner)return;
    const done=new Set(ids);
    data.unread=(data.unread??[]).filter(row=>!done.has(row.item));
    const navigation=app.querySelector('.sidebar nav');
    if(navigation)navigation.innerHTML=nav();
    for(const button of app.querySelectorAll('.contact[data-id]')){
      const count=activity('messages',button.dataset.id).length;
      button.querySelector('.nav-count')?.remove();
      if(count)button.insertAdjacentHTML('beforeend',bubble(count));
    }
    const list=app.querySelector('.recent-events');
    if(list)list.outerHTML=newEvents();
    dateBadges();
  }catch{
    // Keep counters intact and retry when the view refreshes.
  }finally{ids.forEach(id=>pendingReads.delete(id));}
}

let seenObserver;
function watchActivity() {
  seenObserver?.disconnect();
  if(!data || preview || document.hidden || dialog.open || !data.unread?.length)return;
  if(view==='messages' && activeContact){
    const pane=app.querySelector('.message-history');
    if(pane && pane.getClientRects().length && pane.scrollHeight-pane.clientHeight-pane.scrollTop<4)
      void acknowledge(activity('messages',activeContact).map(row=>row.item));
  }
  if(view==='home' && 'IntersectionObserver' in window){
    const posts=new Set(activity('home').map(row=>row.item));
    seenObserver=new IntersectionObserver(entries=>{
      if(document.hidden || dialog.open || view!=='home')return;
      void acknowledge(entries.filter(e=>e.isIntersecting && e.target.isConnected).map(e=>e.target.dataset.post));
    });
    for(const el of app.querySelectorAll('[data-post]'))if(posts.has(el.dataset.post))seenObserver.observe(el);
  }
}


function nav() {
  const items = [['home', 'Home', 'home'], ['calendar', 'Calendar', 'calendar'], ['messages', 'Messages', 'message'], ['members', 'Members', 'users'], ['notifications', 'Alerts', 'bell']];
  const unread = reminders().filter((notice) => !notice.read).length;
  if(!preview) items.splice(2,0,['photos','Photos','photos']);
  if(isMC())items.push(['notes','Notes','notes']);
  return items.map(([id, label, glyph]) => `<a href="#${id}" class="nav-link ${view === id ? 'active' : ''}" ${view === id ? 'aria-current="page"' : ''} title="${label}">${icon(glyph, 21)}<span>${id==='messages'?'Chats':label}</span>${bubble(id==='notifications'?unread:activity(id).length)}</a>`).join('');
}

function installPlatform() {
  if (preview || navigator.standalone || matchMedia('(display-mode: standalone)').matches) return '';
  if (/iPhone|iPad|iPod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) return 'Apple';
  return /Android/i.test(navigator.userAgent) ? 'Android' : '';
}

function installHelp() {
  return installPlatform() ? '<button type="button" class="text-link install-help" data-action="install-guide">Add to Home Screen</button>' : '';
}

function showInstallGuide() {
  const platform = installPlatform();
  if (!platform || dialog.open) return;
  const steps = platform === 'Apple'
    ? ['Open this site in <strong>Safari</strong>.', 'Tap <strong>Share</strong> (the square with an up arrow). You may need to open the page menu first.', 'Scroll down and tap <strong>Add to Home Screen</strong>.', 'Turn on <strong>Open as Web App</strong> if shown, then tap <strong>Add</strong>.']
    : ['Open this site in <strong>Chrome</strong>.', 'Tap the <strong>⋮</strong> menu beside the address bar.', 'Choose <strong>Install and create shortcut</strong> or <strong>Add to Home screen</strong>.', 'Choose <strong>Install</strong> or <strong>Install app</strong> and confirm.'];
  showDialog('Add Middleboro DeMolay', '<div class="editor install-guide"><strong>'+ (platform === 'Apple' ? 'iPhone &amp; iPad' : 'Android') +'</strong><ol>'+steps.map(step=>'<li>'+step+'</li>').join('')+'</ol><p>Open Middleboro DeMolay from your home screen and sign in. You can enable reminders under Notifications.</p><footer><button class="button primary" data-action="close">Got it</button></footer></div>');
  try { localStorage.setItem('chapter-install-guide-v1','seen'); } catch {}
}

function linkedInvitation(){
  return /^#join\/([A-HJ-NP-Z2-9]{12})$/i.exec(location.hash)?.[1].toUpperCase();
}
function checkInviteSession(){
  const code=linkedInvitation();
  if(!code||!data)return false;
  history.replaceState(null,'','#home');
  showDialog('Member invitation','<div class="editor"><p>You’re already signed in as '+safe(currentMember().name)+'. Sign out to activate a different account, or stay signed in and leave this invitation unused.</p><footer><button class="button secondary" data-action="close">Stay signed in</button><button class="button primary" data-action="logout" data-join="'+code+'">Sign out and join</button></footer></div>');
  return true;
}
function showAuth(error = '') {
  document.querySelector('.doc-reader')?.close();
  document.querySelector('.event-picker')?.close();
  closeNotes();clearAlerts();document.querySelector('.gallery-viewer')?.close();
  dialog.replaceChildren();
  if (dialog.open) dialog.close();
  const code=linkedInvitation();
  if(code)history.replaceState(null,'','#join');
  const joining = location.hash === '#join';
  app.innerHTML = `
    <main class="auth-layout">
      <section class="surface auth-panel" aria-labelledby="auth-title">
        <span class="brand-mark"><img src="${chapterMark}" alt=""></span>
        <p class="auth-brand">Middleboro DeMolay</p>
        <h1 id="auth-title">${joining ? 'Activate your account' : 'Member sign-in'}</h1>
        <p>${joining ? 'Use the invitation from a chapter admin.' : 'Sign in to open the chapter hub.'}</p>
        <form class="editor" data-form="${joining ? 'activate' : 'login'}">
          ${joining ? '<label>First and last name<input name="name" autocomplete="name" maxlength="60" required></label>' : ''}
          <label>Username or email<input name="email" autocapitalize="none" autocorrect="off" spellcheck="false" autocomplete="username" maxlength="254" required></label>
          ${joining ? '<p class="form-note">Choose a username to join without email. If your invitation was tied to an email, use that address instead.</p>' : ''}
          ${joining ? '<label>Invitation code<input name="code" autocomplete="off" spellcheck="false" maxlength="100" required></label>' : ''}
          <label>Password<input name="password" type="password" autocomplete="${joining ? 'new-password' : 'current-password'}" maxlength="128" ${joining ? 'minlength="12"' : ''} required></label>
          ${joining ? '<p class="form-note">Use at least 12 characters for your password.</p>' : ''}
          <p class="form-error" role="alert" ${error ? '' : 'hidden'}>${safe(error)}</p>
          <button class="button primary">${joining ? 'Activate Account' : 'Sign In'}</button>
        </form>
        <a class="text-link" href="${joining ? '#login' : '#join'}">${joining ? 'Back to sign-in' : 'I have an invitation'} ${icon('arrow', 15)}</a>
        ${installHelp()}
      </section>
    </main>`;
  if(code)app.querySelector('[name="code"]').value=code;
}

let reconnectTimer,connecting=false;
function reconnectSession(){
  if(connecting||data||!app.querySelector('#retry-session'))return;
  clearTimeout(reconnectTimer);
  void loadSession();
}
async function loadSession() {
  if(connecting)return;
  connecting=true;
  clearTimeout(reconnectTimer);
  try{
    data=await requestApi('state');
  }catch(error){
    if(error.status===401){data=null;showAuth();return}
    if(error.status&&error.status<500&&error.status!==408){showAuth(error.message);return}
    app.innerHTML='<main class="auth-layout"><section class="surface retry-panel"><h1>Middleboro DeMolay</h1><p role="status">Reconnecting to the chapter server…</p><p>Your session could not be checked. We’ll try again automatically.</p><button class="button primary" id="retry-session">Try now</button></section></main>';
    app.querySelector('#retry-session').onclick=reconnectSession;
    reconnectTimer=setTimeout(reconnectSession,4500);
    return;
  }finally{connecting=false}
  try {


    query = '';
    postFilter = 'all';
    saved = new Set();
    try { saved = new Set(JSON.parse(localStorage.getItem(savedKey()) || '[]')); }
    catch { /* Browsers may block local storage. */ }
    activeContact = inbox()[0]?.id;
    const fromMessage=openMessageLink();
    launchedFromAlert=fromMessage;
    render();
    if(checkInviteSession())return;
    if(!fromMessage && !document.getElementById('intro'))setTimeout(offerAlerts,0);
  } catch (error) {
    showAuth(error.status === 401 ? '' : error.message);
  }
}

let notebookUI;
const isMC=()=>!preview&&data&&currentMember().group==='DeMolays'&&currentMember().office==='MC';
function closeNotes(){notebookUI?.close();notebookUI=null}
function notesPage(){
  return `<div class="notebook">
    <header class="notes-cover">
      <div class="notes-kicker">${icon('notes',16)} Master Councilor</div>
      <h1>Chapter <em>Notes</em></h1>
      <div class="meeting-name"></div>
      <img src="${chapterMark}" alt="">
    </header>
    <div class="note-controls">
      <label>Meeting date<input type="date"></label>
      <label>Meeting history<select aria-label="Saved meetings"><option>Saved meetings</option></select></label>
      <a href="#info" class="button secondary notes-info">${icon("notes",17)} Chapter Info</a>
      <div class="save-meeting"><span role="status">Loading…</span><button class="button primary" data-save>${icon('save',16)} Save</button></div>
    </div>
    <div class="notes-layout">
      <aside class="agenda-index">
        <div class="index-heading"><h2>Agenda</h2><span class="note-total"></span></div>
        <div class="notes-track" aria-hidden="true"><i></i></div>
        <div class="section-links"></div>
        <label class="agenda-jump"><select aria-label="Jump to section"></select></label>
        <button class="reading-toggle" aria-pressed="false">${icon('notes',17)}<span>Read mode</span></button>
      </aside>
      <div class="minutes-body"></div>
    </div>
  </div>`;
}

function render() {
  arrivals(data);
  if(preview&&view==='info')view='home';
  if(view==='info'&&app.querySelector('.chapter-info')){app.querySelector('nav').innerHTML=nav();return}
  if(view==='notes'&&!isMC()){view='home';history.replaceState(null,'','#home')}
  if(view==='notes'&&notebookUI){app.querySelector('nav').innerHTML=nav();notebookUI.update(data.events);return}
  closeNotes();
  const titles = { info:'Chapter Info', notes:'Chapter Notes', home: 'Middleboro DeMolay', calendar: 'Calendar', photos:'Photos', messages: 'Messages', members: 'Members', notifications: 'Notifications' };
  const content = { info:()=>'<section class="chapter-info">Loading documents…</section>', notes:notesPage, home: homePage, calendar: calendarPage, photos:photosPage, messages: messagesPage, members: membersPage, notifications: notificationsPage };
  const unread = reminders().filter(notice=>!notice.read).length;
  const profile = currentMember();
  app.innerHTML = `
    <aside class="sidebar">
      <a class="brand" href="#home" aria-label="Middleboro DeMolay home">
        <span class="brand-mark"><img src="${chapterMark}" alt=""></span>
        <span><strong>Middleboro</strong><small>DeMolay Chapter</small></span>
      </a>
      <nav aria-label="Main navigation">${nav()}</nav>
      <div class="sidebar-bottom">
        <button class="profile" data-action="profile" aria-label="Open your profile">${avatar(profile)}<span><strong>${safe(profile.name)}</strong><small>${officeName(profile) ?? profile.group}</small></span>${icon('down', 14)}</button>
      </div>
    </aside>
    <div class="workspace">
      ${preview ? `<div class="preview-label"><span><strong>Interactive demo</strong> · ${data.temporary ? 'Changes last until reload' : 'Saved in this browser only'}. Messages stay here.</span><button data-action="reset-demo">Reset demo</button></div>` : ''}
      <header class="topbar">
        <div class="topbar-inner">
          <a href="#home" class="mobile-brand" aria-label="Middleboro DeMolay home"><img src="${chapterMark}" alt=""></a>
          <span class="top-title">${titles[view]}</span>
          <div class="top-actions"><time>${longDate(calendarDate())}</time>${isMC()?'<a class="icon-button top-notes" href="#notes" aria-label="Chapter Notes" title="Chapter Notes" '+(view==='notes'?'aria-current="page"':'')+'>'+icon('notes',20)+'</a>':''}<a class="icon-button top-bell" href="#notifications" aria-label="Notifications${unread ? ', unread reminders' : ''}">${icon('bell', 19)}${bubble(unread)}</a><button class="mobile-profile" data-action="profile" aria-label="Open your profile">${avatar(profile)}</button></div>
        </div>
      </header>
      <main class="page" id="main">${content[view]()}</main>
    </div>`;
  dateBadges();
  if(view==='info'){
    const root=app.querySelector('.chapter-info');
    import('./library.js').then(({mountLibrary})=>mountLibrary(root,requestApi,safe,icon)).catch(error=>{
      if(!root.isConnected)return;
      if(error.status===401)showError(error);
      else root.textContent='Could not load documents. Refresh to try again.';
    });
  }
  if(view==='notes')notebookUI=mountNotebook(app.querySelector('.notebook'),data.events,requestApi,safe,()=>{
    closeNotes();location.hash='home';loadSession();
  });
  if (view === 'messages') {
    fitChat();
    const history = app.querySelector('.message-history');
    if (history) history.scrollTop = history.scrollHeight;
  }
  watchActivity();
}

function canReview() {
  return currentMember().access === 'owner' || currentMember().group === 'Advisors';
}

function reviewPanel() {
  const items = data.submissions ?? [];
  if (!items.length) return '';
  return '<section class="surface reviews"><h2>' + (canReview() ? 'Review submissions' : 'My submissions') + ' (' + items.length + ')</h2>' +
    items.map(item => {
      const f = item.fields;
      const mine = item.author === data.memberId;
      const kind = {post:'Home post', edit:'Post edit', event:'Event pitch'}[item.kind];
      const status = item.declined ? 'Declined' : 'Pending approval';
      const action = (key,label,style='secondary') => '<button class="button '+style+'" data-action="'+key+'" data-id="'+safe(item.id)+'">'+label+'</button>';
      const when = time => eventFormat(time,{month:'short',day:'numeric',year:'numeric'})+' '+clock(time,chapterTimeZone);
      const detail = item.kind === 'event' ? [when(f.start)+' – '+when(f.end)+' ET',f.category,f.location,f.attire,f.details].filter(Boolean).join('\n') : f.body;
      return '<article><small>'+kind+' · '+(mine ? status : safe(member(item.author).name))+'</small>'+
        (f.title ? '<h3>'+safe(f.title)+'</h3>' : '')+'<p>'+safe(detail)+'</p>'+photoGrid(f.photos)+eventCard(f.eventId)+'<footer>'+
        (mine ? action('withdraw',item.declined?'Dismiss':'Withdraw') : action('approve','Approve','primary')+action('decline','Decline'))+
        '</footer></article>';
    }).join('')+'</section>';
}

function homePage() {
  const events = upcoming().slice(0, 3);
  return `
    <section class="hero" aria-labelledby="home-title">
      <div class="hero-content">
        <div class="location-label"><span></span> MIDDLEBORO, MASSACHUSETTS</div>
        <h1 id="home-title">Chapter <em>Hub</em></h1>
        <p>Welcome back, ${safe(currentMember().name.split(/\s+/)[0])}.</p>
      </div>
    </section>
    <div class="dashboard-grid">
      <section aria-label="Chapter feed">
        ${reviewPanel()}
        <button class="surface compose" data-action="new-post">${avatar(currentMember())}<span>Share something with the chapter…</span><b>${icon('plus', 20)}</b></button>
        <label class="find-post">${icon('search',18)}<input type="search" aria-label="Search posts" placeholder="Search posts or authors" id="find" value="${safe(query)}"></label>
        <div class="filters">${Object.entries({all:'Latest', popular:'Popular', mine:'My posts', saved:'Saved', pinned:'Pinned'}).map(([key,label]) =>
          `<button data-action="filter" data-filter="${key}" aria-pressed="${postFilter === key}">${label}</button>`).join('')}</div>
        <div class="post-list">${feed()}</div>
      </section>
      <section aria-labelledby="upcoming-heading">
        <div class="section-heading"><h2 id="upcoming-heading">Upcoming Events</h2><a class="text-link" href="#calendar">View all ${icon('arrow', 15)}</a></div>
        <div class="surface upcoming-card">${events.length ? events.map(eventRow).join('') : '<div class="empty">No upcoming events yet.</div>'}</div>
        <a href="#members" class="surface directory">${icon('users',22)}<strong>Chapter directory</strong><span>${data.members.length}</span>${icon('arrow',16)}</a>
        <div class="reminder-card">
          <div class="reminder-icon">${icon('bell', 20)}</div>
          <div><strong>Event reminders</strong><p>RSVP to get a heads-up before an event starts.</p></div>
          <a href="#notifications" class="icon-button" aria-label="View event reminders">${icon('chevron', 17)}</a>
        </div>
      </section>
    </div>`;
}

function postCard(post) {
  const author = member(post.author);
  const expanded = openComments.has(post.id);
  const liked = post.likedBy.includes(data.memberId);
  const likeCount = post.likes + post.likedBy.length;
  return `
    <article class="surface post">
      <header class="post-header" data-post="${post.id}">
        ${avatar(author)}
        <div class="byline"><button class="author" data-action="person" data-id="${author.id}">${safe(author.name)}</button><time datetime="${post.created}">${relativeTime(post.created)}${post.edited ? ' · Edited' : ''}</time></div>
        <div class="post-tools">
          ${post.author === data.memberId ? `<button class="icon-button" data-action="edit-post" data-id="${post.id}" aria-label="Edit post">${icon('edit',16)}</button>` : ''}
          ${canModerate(currentMember()) ? `<button class="icon-button" data-action="pin" data-id="${post.id}" aria-pressed="${!!post.pinned}" aria-label="${post.pinned ? 'Unpin' : 'Pin'} post">${icon('pin',16)}</button>` : ''}
          ${post.author === data.memberId || canModerate(currentMember()) ? `<button class="icon-button" data-action="delete-post"  data-id="${post.id}" aria-label="Delete post">${icon('trash',16)}</button>` : ''}
          <button class="icon-button" data-action="save" data-id="${post.id}" aria-pressed="${saved.has(post.id)}" aria-label="Save post">${icon('save',17)}</button>
        </div>
        ${post.pinned ? `<span class="pinned">${icon('pin', 13)} Pinned</span>` : ''}
      </header>
      <div class="post-content">${post.title ? `<h3>${safe(post.title)}</h3>` : ''}<p>${safe(post.body)}</p>${photoGrid(post.photos)}${eventCard(post.eventId)}</div>
      <footer class="post-actions">
        <button class="reaction ${liked ? 'liked' : ''}" data-action="like" data-id="${post.id}" aria-pressed="${liked}" aria-label="Like, ${likeCount} likes">${icon('heart', 18)} ${likeCount}</button>
        <button class="reaction" data-action="comments" data-id="${post.id}" aria-expanded="${expanded}">${icon('message', 18)} ${post.comments.length} <span>${post.comments.length === 1 ? 'comment' : 'comments'}</span></button>
      </footer>
      ${expanded ? `<div class="comments">
        ${post.comments.map((comment) => `<div class="comment">${avatar(member(comment.author), 'small')}<div><strong>${safe(member(comment.author).name)}</strong><p>${safe(comment.body)}</p></div>
            ${comment.author === data.memberId || canModerate(currentMember()) ? `<button class="icon-button" data-action="delete-comment" data-id="${post.id}" data-comment="${comment.id}" aria-label="Delete comment">${icon('trash',15)}</button>` : ''}</div>`).join('')}
        <form class="comment-form" data-form="comment" data-id="${post.id}"><input name="body" aria-label="Comment" placeholder="Write a comment…" maxlength="500" required><button class="button primary send-button" aria-label="Send comment">${icon('send')}</button></form>
      </div>` : ''}
    </article>`;
}

function eventSelect(selected,chat=false){
  if(preview)return '';
  const event=eventById(selected);
  return '<div class="event-attachment '+(chat?'compact':'')+'">'+
    '<button type="button" class="pick-event" aria-label="Tag event" aria-haspopup="dialog">'+icon('calendar',20)+(chat?'':'Tag event')+'</button>'+
    '<input type="hidden" name="eventId" value="'+safe(selected)+'">'+
    '<div class="picked-event" '+(event?'':'hidden')+'><button type="button" class="pick-event" aria-label="Change event">'+
    '<strong>'+safe(event?.title)+'</strong><small>'+(event?safe(eventSpan(event)):'')+'</small></button>'+
    '<button type="button" aria-label="Remove event" class="remove-event">×</button></div></div>';
}
document.addEventListener('click',e=>{
  const trigger=e.target.closest('.pick-event,.remove-event');
  if(!trigger)return;
  const attachment=trigger.closest('.event-attachment');
  const field=attachment.querySelector('[name=eventId]'),chip=attachment.querySelector('.picked-event');
  function choose(event){
    field.value=event?.id||'';
    chip.hidden=!event;
    chip.querySelector('strong').textContent=event?.title||'';
    chip.querySelector('small').textContent=event?eventSpan(event):'';
  }
  if(trigger.matches('.remove-event')){choose(null);attachment.querySelector('button').focus();return}
  const today=calendarDate();
  const dates=Array.from({length:14},(_,i)=>new Date(today.getFullYear(),today.getMonth()+i-1,1));
  const events=eventsWithMeetings(data.events,dates);
  const current=eventById(field.value);
  if(current&&!events.some(event=>event.id===current.id))events.push(current);
  const sheet=document.createElement('dialog');
  sheet.className='event-picker';
  sheet.setAttribute('aria-label','Tag event');
  sheet.innerHTML='<header><h2>Tag an event</h2><button aria-label="Close picker">×</button></header>'+
    '<label>'+icon('search',18)+'<input type="search" aria-label="Search events" placeholder="Search by event, month or place"></label>'+
    '<div class="pick-tabs"><button>Upcoming</button><button>Past</button></div><div class="pick-results"></div>';
  const search=sheet.querySelector('input'),list=sheet.querySelector('.pick-results');
  const tabs=[...sheet.querySelectorAll('.pick-tabs button')];
  let past=!!current&&Date.parse(current.end)<=Date.now();
  function draw(){
    tabs.forEach((tab,i)=>tab.setAttribute('aria-pressed',String(Boolean(i)===past)));
    const query=search.value.trim().toLowerCase();
    const matches=events.filter(event=>(Date.parse(event.end)<=Date.now())===past&&
      [event.title,event.location,event.category,eventSpan(event),eventFormat(event.start,{month:'long',year:'numeric'})].join(' ').toLowerCase().includes(query))
      .sort((a,b)=>past?byStart(b,a):byStart(a,b));
    let last='';
    list.innerHTML=matches.map(event=>{
      const month=eventFormat(event.start,{month:'long',year:'numeric'});
      const heading=last===month?'':'<h3>'+safe(month)+'</h3>';
      last=month;
      const selected=event.id===field.value;
      return heading+'<button data-pick="'+safe(event.id)+'" aria-pressed="'+selected+'">'+
        '<span class="pick-day">'+eventFormat(event.start,{weekday:'short'})+'<b>'+eventFormat(event.start,{day:'numeric'})+'</b></span>'+
        '<span><strong>'+safe(event.title)+'</strong><small>'+clock(event.start,chapterTimeZone)+' ET'+(event.location?' · '+safe(event.location):'')+'</small></span>'+
        icon(selected?'check':'plus',18)+'</button>';
    }).join('')||'<p class="empty">No '+(past?'past':'upcoming')+' events found.</p>';
    list.scrollTop=0;
  }
  sheet.querySelector('header button').onclick=()=>sheet.close();
  sheet.onclick=ev=>{if(ev.target===sheet)sheet.close()};
  tabs.forEach((tab,i)=>tab.onclick=()=>{past=Boolean(i);draw()});
  search.oninput=draw;
  list.onclick=ev=>{
    const row=ev.target.closest('[data-pick]');
    if(!row)return;
    choose(events.find(event=>event.id===row.dataset.pick));
    sheet.close();
  };
  sheet.onclose=()=>sheet.remove();
  document.body.append(sheet);draw();sheet.showModal();
});
function fitChat(){
  const thread=app.querySelector('.messages-layout.show-thread');
  if(!thread)return;
  const pane=thread.querySelector('.message-history');
  const follow=pane.scrollHeight-pane.scrollTop-pane.clientHeight<32;
  thread.style.setProperty('--chat-height',(window.visualViewport?.height||innerHeight)+'px');
  thread.style.setProperty('--chat-offset',(window.visualViewport?.offsetTop||0)+'px');
  if(follow)pane.scrollTop=pane.scrollHeight;
}
window.visualViewport?.addEventListener('resize',fitChat);
window.visualViewport?.addEventListener('scroll',fitChat);

function eventCard(id){
  if(!id)return '';
  const event=eventById(id);
  if(!event)return '<small>Event unavailable</small>';
  const ended=Date.parse(event.end)<=Date.now();
  const declined=event.declined||[];
  return '<section class="tagged-event"><button type="button" data-action="event" data-id="'+safe(id)+'">'+
    '<small>'+icon('calendar',15)+' '+safe(event.category)+' · View details</small><strong>'+safe(event.title)+'</strong>'+
    '<span>'+safe(eventSpan(event))+'</span>'+
    (event.location?'<span>'+safe(event.location)+'</span>':'')+
    (event.attire?'<span>Attire · '+safe(event.attire)+'</span>':'')+
    (event.details?'<span class="tag-description">'+safe(event.details)+'</span>':'')+'</button>'+
    (ended?'<small>Ended · '+event.attendees.length+' going · '+declined.length+' not going</small>':
    '<div>'+[true,false].map(going=>'<button type="button" data-action="rsvp" data-id="'+safe(id)+'" data-going="'+going+'" aria-pressed="'+(going?attendance(event):declined.includes(data.memberId))+'">'+(going?'Going · '+event.attendees.length:'Not going · '+declined.length)+'</button>').join('')+'</div>')+'</section>';
}

function eventRow(event) {
  return `<button class="event-row" data-action="event" data-id="${event.id}">
    <span class="date-tile"><small>${eventFormat(event.start, { month: 'short' })}</small><strong>${eventFormat(event.start, { day: 'numeric' })}</strong></span>
    <span class="event-summary"><strong>${safe(event.title)}</strong><small>${eventFormat(event.start, { weekday: 'short' })} · ${clock(event.start, chapterTimeZone)}${event.location ? ` · ${safe(event.location)}` : ''}</small></span>
    ${attendance(event) ? `<span class="going-indicator" title="Going">${icon('check', 17)}</span>` : event.declined?.includes(data.memberId) ? '<small class="decline">Not going</small>' : icon('chevron', 17)}
  </button>`;
}

function eventsOn(day, events) {
  const tomorrow = new Date(day.getFullYear(), day.getMonth(), day.getDate() + 1);
  const start = chapterInstant(calendarKey(day) + 'T00:00');
  const end = chapterInstant(calendarKey(tomorrow) + 'T00:00');
  return events.filter((event) => new Date(event.start) < end && new Date(event.end) > start);
}

function calendarPage() {
  const first = new Date(month.getFullYear(), month.getMonth(), 1);
  const count = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const visibleMonths = [-1, 0, 1].map((offset) => new Date(month.getFullYear(), month.getMonth() + offset, 1));
  const monthEvents = eventsWithMeetings(data.events, visibleMonths).sort(byStart);
  const selected = eventsOn(selectedDay, monthEvents);
  const selectedKey = calendarKey(selectedDay);
  const today = calendarKey(calendarDate());
  const days = Array.from({ length: Math.ceil((count + first.getDay()) / 7) * 7 }, (_, index) => {
    const day = new Date(month.getFullYear(), month.getMonth(), index - first.getDay() + 1);
    const date = calendarKey(day);
    const events = eventsOn(day, monthEvents);
    return `<button class="calendar-day ${day.getMonth() !== month.getMonth() ? 'outside' : ''} ${date === selectedKey ? 'selected' : ''} ${date === today ? 'today' : ''}" data-action="day" data-id="${date}" aria-label="${longDate(day)}${events.length ? `, ${events.length} ${events.length === 1 ? 'event' : 'events'}` : ''}" aria-pressed="${date === selectedKey}"><span>${day.getDate()}</span><span class="day-events">${events.slice(0, 2).map((event) => `<span>${safe(event.title)}</span>`).join('')}</span></button>`;
  }).join('');
  return `
    <div class="page-heading"><div><h1>Calendar</h1><p>Chapter meetings, activities, and service events · Eastern Time</p></div><button class="button primary" data-action="new-event">${icon('plus', 19)} ${canReview() ? 'New Event' : 'Pitch Event'}</button></div>
    ${preview ? '' : '<div class="calendar-export"><button class="button primary" data-action="subscribe">Connect Google Calendar</button><small>Auto-updates · Next four months</small><button class="text-link" data-action="export-calendar">Download once</button></div>'}
    ${newEvents()}
    <div class="calendar-layout">
      <section class="surface calendar-panel" aria-label="Monthly calendar">
        <div class="calendar-toolbar"><h2>${monthName(month)}</h2><div><button class="icon-button" data-action="prev-month" aria-label="Previous month">${icon('back', 18)}</button><button class="button secondary small-button" data-action="today">Today</button><button class="icon-button" data-action="next-month" aria-label="Next month">${icon('chevron', 18)}</button></div></div>
        <div class="calendar-grid">${['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((name) => `<span class="weekday">${name}</span>`).join('')}${days}</div>
      </section>
      <div class="calendar-aside">
        <section><div class="section-heading"><h2>${shortDate(selectedDay)}</h2></div><div class="surface upcoming-card">${selected.map(eventRow).join('') || '<div class="empty">No events this day.</div>'}</div></section>
        <section><div class="section-heading"><h2>Coming Up</h2></div><div class="surface upcoming-card">${upcoming().slice(0, 5).map(eventRow).join('') || '<div class="empty">No upcoming events yet.</div>'}</div></section>
      </div>
    </div>`;
}

function inbox(){
  return contacts().filter(p=>p.room||data.conversations[threadKey(p.id)]?.length);
}
function newChat(){
  const people=data.members.filter(p=>p.id!==data.memberId);
  showDialog('New conversation',`<div class="editor"><input type="search" placeholder="Find a chapter member…" aria-label="Find a chapter member" autofocus>
    <div class="room-list dm-choices">${people.map(p=>`<button data-action="write" data-id="${safe(p.id)}" data-name="${safe(p.name.toLowerCase())}">${avatar(p)}<span><strong>${safe(p.name)}</strong><small>${safe(officeName(p)||p.group)}</small></span>${icon('message',17)}</button>`).join('')}</div>
    <p class="form-note" hidden>No matching members.</p></div>`);
  const search=dialog.querySelector('input');
  search.oninput=()=>{
    const rows=[...dialog.querySelectorAll('[data-name]')];
    for(const row of rows)row.hidden=!row.dataset.name.includes(search.value.toLowerCase().trim());
    dialog.querySelector('p').hidden=rows.some(row=>!row.hidden);
  };
  search.oninput();
}
function thread(){
  return data.conversations[threadKey(activeContact)]||[];
}
function messageById(id){return thread().find(m=>m.id===id)}
function directInfo(){
  const p=member(activeContact);
  showDialog('Conversation',`<div class="person-card">${avatar(p)}<h3>${safe(p.name)}</h3><small>${safe(officeName(p)||p.group)}</small>
    ${p.bio?'<p>'+safe(p.bio)+'</p>':''}</div>
    <div class="dm-options">
      <button data-action="person" data-id="${safe(p.id)}">${icon('users')} View full profile</button>
      <button data-action="shared-media">${icon('photos')} Shared photos and videos</button>
      <button data-action="shared-events">${icon('calendar')} Shared events</button>
    </div>`);
}
function showShared(media){
  const rows=thread().filter(m=>!m.unsent).slice().reverse();
  const items=media?rows.map(m=>photoGrid(m.photos)+(m.photoRef?photoGrid([m.photoRef.id],m.photoRef.source==='archive'):'')).join(''):
    [...new Set(rows.map(m=>m.eventId).filter(Boolean))].map(eventCard).join('');
  showDialog(media?'Shared photos and videos':'Shared events','<div class="dm-shared">'+(items||'<p class="empty">Nothing shared yet.</p>')+'</div>');
}
function stamp(value){
  return new Date(value).toLocaleString('en-US',{month:'short',day:'numeric',year:'numeric',hour:'numeric',minute:'2-digit'});
}
function messageRow(message,i,history,person){
  const mine=message.from===data.memberId;
  const date=!i||calendarKey(calendarDate(message.created))!==calendarKey(calendarDate(history[i-1].created))?'<div class="chat-date">'+longDate(calendarDate(message.created))+'</div>':'';
  const id=safe(message.id);
  const label=mine?'You':safe(member(message.from).name);
  if(message.unsent)return date+'<div class="unsent-message">'+label+' unsent a message · '+stamp(message.unsent)+'</div>';
  return date+`<div class="message-item ${mine?'outgoing':''}">
    ${person.room&&!mine?'<strong class="room-sender">'+label+'</strong>':''}<p>${safe(message.body)}</p>
    ${photoGrid(message.photos)}${message.photoRef?photoGrid([message.photoRef.id],message.photoRef.source==='archive'):''}${eventCard(message.eventId)}
    <div class="dm-meta"><time datetime="${safe(message.created)}">${clock(message.created)}</time>
      ${message.edited?'<button class="dm-edited" data-action="original-message" data-id="'+id+'">Edited</button>':''}
      ${mine&&!preview?'<button aria-label="Message options" class="dm-more" data-action="message-options" data-id="'+id+'">•••</button>':''}
    </div></div>`;
}
async function reviseMessage(type,id,body){
  const peer=activeContact;
  data=await requestApi('change',{type,id,thread:threadKey(peer),body});
  dialog.close();
  if(view==='messages')patchChat();
}
function contactRow(person) {
  const last = data.conversations[threadKey(person.id)]?.at(-1);
  return `<button class="contact ${activeContact === person.id ? 'selected' : ''}" data-action="contact" data-id="${person.id}" data-name="${safe(person.name.toLowerCase())}" aria-pressed="${activeContact === person.id}">
    ${avatar(person)}<span class="contact-info"><strong>${person.room?icon('users',13)+' ':''}${safe(person.name)}</strong><small>${last ? safe((person.room?member(last.from).name+' · ':'')+last.body) : person.room?person.ids.length+' members':'No messages yet'}</small></span>${last ? `<small class="contact-time">${relativeTime(last.created)}</small>` : ''}${bubble(activity('messages',person.id).length)}
  </button>`;
}

function roomMembers(room){
  return data.members.filter(p=>room.ids.includes(p.id));
}
function chatHeading(person){
  if(!person.room)return '<button type="button" class="room-heading" data-action="direct-info">'+avatar(person)+'<span><strong>'+safe(person.name)+'</strong><small>Profile & options</small></span>›</button>';
  const count=roomMembers(person).length;
  return '<button type="button" data-action="room-info" class="room-heading">'+avatar(person)+
    '<span><strong>'+safe(person.name)+'</strong><small>'+count+(count===1?' member':' members')+' · View group</small></span>'+icon('chevron',17)+'</button>';
}
function showRoomInfo(){
  const room=groupChat();
  if(!room||activeContact!==room.id)return;
  const people=roomMembers(room);
  const edit=room.canEdit;
  showDialog(safe(room.name),`
    ${edit?`<form class="editor room-edit" data-form="room-icon" data-id="${room.id}">
      <div class="photo-editor">
        <div class="photo-current">${avatar(room)}</div>
        <canvas hidden width="160" height="160" aria-label="New group icon"></canvas>
        <div><label class="button secondary avatar-choice">${icon('photos',18)} ${room.photo?'Change':'Add'} icon<input type="file" name="picture" accept="image/jpeg,image/png,image/webp,image/heic,image/heif,image/avif"></label>
        <button class="text-link" type="button" data-action="remove-photo" ${room.photo?'':'hidden'}>Remove icon</button></div>
      </div>
      <button class="button primary" hidden>Save group icon</button>
    </form>`:`<div class="room-display">${avatar(room)}</div>`}
    <button class="text-link delete-link leave-chat" data-action="leave-room" data-id="${room.id}">Leave group</button>
    <h3 class="room-count">Members · ${people.length}</h3>
    <div class="room-list">${people.map(p=>`<button type="button" data-action="person" data-id="${safe(p.id)}">${avatar(p)}<span><strong>${safe(p.name)}${p.id===data.memberId?' · You':''}</strong><small>${safe(officeName(p)||p.group)}</small></span>${icon('chevron',16)}</button>`).join('')}</div>`);
}


function chatTools(){
  if(preview)return '';
  const group=currentMember().group;
  const rejoin=['Advisors','DeMolays'].includes(group)&&!data.rooms?.some(r=>r.official);
  return '<div class="gc-tools"><button class="button primary" data-action="new-chat">'+icon('plus',17)+' New chat</button><button class="button secondary" data-action="new-room">New group</button>'+
    (rejoin?'<button class="text-link" data-action="rejoin-room" data-id="room-'+safe(group)+'">Rejoin '+(group==='DeMolays'?'DeMolay GC':'Advisors chat')+'</button>':'')+'</div>';
}
function newGroup(){
  const choices=data.members.filter(p=>p.id!==data.memberId);
  showDialog('New group chat',`<form class="editor" data-form="create-room">
    <label>Group name<input name="name" required maxlength="50" placeholder="e.g. Service committee" autofocus></label>
    <label>Choose members<input type="search" id="group-search" placeholder="Search chapter members"></label>
    <div class="gc-choices">${choices.map(p=>`<label data-name="${safe(p.name.toLowerCase())}"><input type="checkbox" name="members" value="${safe(p.id)}">${avatar(p)}<span>${safe(p.name)}<small>${safe(officeName(p)||p.group)}</small></span></label>`).join('')}</div>
    <small class="gc-count" role="status"></small>
    <footer><button type="button" class="button secondary" data-action="close">Cancel</button><button class="button primary" disabled>Create group</button></footer>
  </form>`);
  const form=dialog.querySelector('form');
  form.oninput=()=>{
    const search=form.querySelector('#group-search').value.toLowerCase().trim();
    const rows=[...form.querySelectorAll('.gc-choices label')];
    for(const row of rows)row.hidden=!row.dataset.name.includes(search);
    const count=form.querySelectorAll('[name=members]:checked').length;
    form.querySelector('.gc-count').textContent=(rows.some(r=>!r.hidden)?'':'No matches · ')+count+' selected · You’re included automatically';
    form.querySelector('.primary').disabled=!count||!form.elements.name.value.trim();
  };
  form.oninput();
}
async function switchRoom(type,id,fields={}){
  const next=await requestApi('change',{type,id,...fields});
  if(type==='leave-room')clearAlerts();
  data=next;
  mobileConversation=type!=='leave-room';
  activeContact=mobileConversation?(next.createdRoom||id):inbox()[0]?.id;
  if(dialog.open)dialog.close();
  render();slide(mobileConversation?1:-1);
  if(!mobileConversation)flash('You left the group.');
}


function messagesPage() {
  if (!activeContact) {
    return `<div class="page-heading"><h1>Messages</h1>${chatTools()}</div><div class="surface empty">Use + New chat to start a conversation with a member.</div>`;
  }
  const person = member(activeContact);
  const history = data.conversations[threadKey(activeContact)] ?? [];
  return `
    <div class="page-heading"><div><h1>Messages</h1><p>${preview ? 'Practice conversations with fictional members. Nothing is sent.' : 'Private conversations and group chats.'}</p></div>${chatTools()}</div>
    <div class="surface messages-layout ${mobileConversation ? 'show-thread' : ''}">
      <section class="contacts" aria-label="Conversations">
        <label class="contact-search">${icon('search', 17)}<input id="contact-search" type="search" placeholder="Search chats" aria-label="Search members"></label>
        <div class="contacts-list">${inbox().sort((a,b)=>{if(!!a.official!==!!b.official)return a.official?-1:1;const last=p=>Date.parse(data.conversations[threadKey(p.id)]?.at(-1)?.created)||0;return last(b)-last(a)}).map(contactRow).join('')}<div id="no-results" class="empty" hidden>No members found.</div></div>
      </section>
      <section class="conversation" aria-label="Chat with ${safe(person.name)}">
        <header class="conversation-header"><button class="icon-button message-back" data-action="back-messages" aria-label="Back to conversations">${icon('back', 18)}</button>${chatHeading(person)}</header>
        <div class="message-history">
          ${history.length ? history.map((message,i)=>messageRow(message,i,history,person)).join('') : `<div class="empty">Start a conversation with ${safe(person.name)}.</div>`}
        </div>
        <form class="message-form" data-form="message">${mediaControl(true)}${eventSelect(null,true)}<input name="body" aria-label="Message" placeholder="Write a message…" maxlength="1500" autocomplete="off"><button class="button primary send-button" aria-label="Send message">${icon('send', 21)}</button></form>
      </section>
    </div>`;
}

function canPush() {
  return !preview && data?.push?.publicKey && installPlatform() !== 'Apple' &&
    'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window &&
    Notification.permission !== 'denied';
}

function pushPanel(prompt=false) {
  if(preview)return '';
  const enabled=data.push?.enabled;
  let hint='Alerts can arrive even when the app is closed. Sign in again after seven days to keep receiving them.';
  if(!data.push?.publicKey) hint='Device alerts require the HTTPS chapter site.';
  else if(installPlatform()==='Apple') hint='On iPhone or iPad, add this site to your Home Screen and open the app from there to enable alerts.';
  else if(window.Notification?.permission==='denied') hint='Allow notifications in your browser or device settings to receive alerts.';
  else if(!canPush()) hint='This browser does not support push notifications.';
  return `<div class="surface push-panel">
    <strong>${icon('bell',20)} Notifications on this device</strong><p>${hint}</p>
    ${canPush()?`<label><input type="checkbox" name="events" ${!enabled||data.push.events?'checked':''}><span>Event reminders<small>24 hours, 1 hour and 15 minutes before events marked Going.</small></span></label>
    <label><input type="checkbox" name="messages" ${!enabled||data.push.messages?'checked':''}><span>Direct and group messages<small>The sender’s name and a short message preview may appear on your lock screen. Tap to open the conversation.</small></span></label>`:''}
    <div class="alert-buttons">
      ${canPush()?`<button type="button" class="button primary" data-action="push">${enabled?'Save preferences':'Enable notifications'}</button>`:''}
      ${enabled?'<button type="button" class="button secondary" data-action="push-off">Turn off alerts</button>':''}
      ${prompt?'<button type="button" class="text-link" data-action="close">Not now</button>':''}
    </div><p role="status"></p></div>`;
}

function offerAlerts() {
  if(!canPush() || data.push.enabled || location.hash.startsWith('#messages/'))return;
  if(document.hidden){document.addEventListener('visibilitychange',offerAlerts,{once:true});return;}
  const key='chapter-alert-prompt:'+data.memberId;
  try {if(sessionStorage.getItem(key))return;}catch{}
  if(dialog.open){dialog.addEventListener('close',offerAlerts,{once:true});return;}
  try{sessionStorage.setItem(key,'1');}catch{}
  showDialog('Stay in the loop',pushPanel(true));
}

async function togglePush(button) {
  const panel=button.closest('.push-panel');
  const off=button.dataset.action==='push-off';
  const status=panel.querySelector('[role=status]');
  const preferences={events:!!panel.querySelector('[name=events]')?.checked,
    messages:!!panel.querySelector('[name=messages]')?.checked};
  if(!off && !preferences.events && !preferences.messages){
    status.textContent='Select at least one notification type.';return;
  }
  button.disabled=true;
  try {
    let subscription=null;
    if(!off) {
      const permission=Notification.permission==='granted'?'granted':await Notification.requestPermission();
      if(permission!=='granted')throw new Error('Notifications were not allowed. You can enable them later in Settings.');
      await navigator.serviceWorker.register('/sw.js?v=icons13',{updateViaCache:'none'});
      const manager=(await navigator.serviceWorker.ready).pushManager;
      const key=data.push.publicKey.replace(/-/g,'+').replace(/_/g,'/');
      const applicationServerKey=Uint8Array.from(atob(key.padEnd(Math.ceil(key.length/4)*4,'=')),c=>c.charCodeAt(0));
      subscription=await manager.getSubscription();
      if(subscription?.options?.applicationServerKey) {
        const oldKey=new Uint8Array(subscription.options.applicationServerKey);
        if(oldKey.length!==applicationServerKey.length || oldKey.some((byte,i)=>byte!==applicationServerKey[i])){
          await subscription.unsubscribe();
          subscription=null;
        }
      }
      if(!subscription)subscription=await manager.subscribe({userVisibleOnly:true,applicationServerKey});
    }
    data.push=await requestApi('push',{subscription,preferences});
    if(off && 'serviceWorker' in navigator) {
      const registration=await navigator.serviceWorker.getRegistration();
      const old=await registration?.pushManager?.getSubscription();
      await old?.unsubscribe().catch(()=>{});
    }
    if(dialog.contains(panel) && panel.querySelector('[data-action=close]'))dialog.close();
    else panel.outerHTML=pushPanel();
    render();
    flash(off?'Notifications off.':'Notification preferences saved.');
  }catch(error){
    status.textContent=error.message;
    button.disabled=false;
  }
}

function openMessageLink() {
  const id=/^#messages\/([a-f0-9-]{36})$/.exec(location.hash)?.[1];
  if(!id || !data)return false;
  const person=contacts().find(p=>data.conversations[threadKey(p.id)]?.some(m=>m.id===id && (p.room||m.from===p.id)));
  view='messages';
  mobileConversation=!!person;
  if(person)activeContact=person.id;
  history.replaceState(null,'',location.pathname+location.search+'#messages');
  if(!person)flash('This message is unavailable for this account.');
  return true;
}


function notificationsPage() {
  return `
    <div class="page-heading"><div><h1>Notifications</h1><p>Manage event reminders and direct message alerts.</p></div>${reminders().some((notice) => !notice.read) ? `<button class="button secondary" data-action="read-all">${icon('check', 18)} Mark all as read</button>` : ''}</div>
    ${pushPanel()}
    <section class="surface notices" aria-label="Event reminders">
      ${reminders().length ? reminders().map((notice) => `<button class="notice ${notice.read ? '' : 'unread'}" data-action="notice" data-id="${notice.id}"><span class="reminder-icon">${icon('bell', 20)}</span><span><strong>${safe(notice.title)}</strong><small>${notice.lead === 'soon' ? '15-minute reminder' : notice.lead === 'hour' ? '1-hour reminder' : '24-hour reminder'} · ${relativeTime(notice.created)}</small></span>${icon('chevron', 18)}</button>`).join('') : `<div class="notification-empty"><span class="reminder-icon">${icon('bell', 25)}</span><h2>You’re all caught up</h2><p>Reminders appear here for events marked Going at 24 hours, 1 hour and 15 minutes before start.</p><a class="button secondary" href="#calendar">View Calendar ${icon('arrow', 17)}</a></div>`}
    </section>`;
}

function membersPage() {
  const canManage = isAdmin(currentMember());
  return `
    <div class="page-heading"><h1>Members</h1>${canManage && !preview ? `<button class="button primary" data-action="invite-member">${icon('plus', 19)} Invite Member</button>` : ''}</div>
    <div class="member-groups">${memberGroups.map((group) => {
      const rank=p=>offices.findIndex(([code])=>code===p.office);
      const people = data.members.filter((person) => person.group === group);
      if(group==='DeMolays')people.sort((a,b)=>(rank(a)<0?999:rank(a))-(rank(b)<0?999:rank(b))||a.name.localeCompare(b.name));
      return `<section>
        <div class="section-heading"><h2>${group}</h2></div>
        <div class="surface member-list">${people.map((person) => `<div class="member-row">
          ${avatar(person)}
          <button class="member-description author" data-action="person" data-id="${person.id}"><strong>${safe(person.name)}${person.id === data.memberId ? ' <small>· You</small>' : ''}</strong>${officeName(person) ? `<small>${officeName(person)}</small>` : ''}</button>
          ${canModerate(person) ? `<span class="pinned">${person.access === 'owner' ? 'Owner' : isAdmin(person) ? 'Admin' : 'Moderator'}</span>` : ''}
          ${canManage && (canReview() || (person.group !== "Advisors" && person.access !== "owner")) ? `<button class="icon-button" data-action="member-role" data-id="${person.id}" aria-label="Edit role for ${safe(person.name)}">${icon('edit', 17)}</button>` : ''}
        </div>`).join('') || '<p class="empty">No members in this group.</p>'}</div>
      </section>`;
    }).join('')}</div>`;
}

function option(value, label, selected) {
  return `<option value="${safe(value)}" ${value === selected ? 'selected' : ''}>${safe(label)}</option>`;
}

function optionsFor(values, selected) {
  return values.map((value) => option(value, value, selected)).join('');
}

function showDialog(title, content) {
  const wasOpen = dialog.open;
  if (!wasOpen) dialog.returnFocus = document.activeElement;
  dialog.innerHTML = `<header class="dialog-heading"><h2 id="dialog-title">${title}</h2><button class="icon-button" data-action="close" aria-label="Close dialog">${icon('close', 19)}</button></header>${content}`;
  if (!wasOpen) dialog.showModal();
  (dialog.querySelector('[autofocus]') ?? dialog.querySelector('[data-action="close"]')).focus();
}

function photoGrid(ids=[],album=false) {
  const movies=album?[]:ids.filter(id=>id.startsWith('v-'));
  if(movies.length)return movies.map(id=>'<video class="chapter-video" controls playsinline preload="metadata" src="/api/post-photo/'+safe(id)+'"></video>').join('')+photoGrid(ids.filter(id=>!movies.includes(id)));
  return ids.length ? '<div class="photo-grid'+(album?' album-grid':'')+'">'+ids.map((id,i)=>
    `<button type="button" data-action="enlarge" data-id="${safe(id)}" aria-label="Open photo ${i+1}"><img alt="" decoding="async" loading="lazy" src="/api/${album?'albums/thumb':'post-photo'}/${safe(id)}"></button>`
  ).join('')+'</div>':'';
}

function enlargePhoto(button) {
  openViewer({button,title:button.closest('.album-grid')&&view==='photos'?activeAlbum:'Chapter photo',
    contacts:contacts(),safe,canShare:(source,id)=>!preview&&(source==='archive'||data.posts.some(p=>p.photos?.includes(id))),
    send:async(id,photoRef)=>{
      data=await requestApi('change',{type:'message',id,photoRef});
      if(view==='messages')render();
    }});
}

let albumIndex=null, activeAlbum='', archiveLoaded=0;
function photosPage() {
  if(!albumIndex || Date.now()-archiveLoaded>120000) {
    requestApi('albums').then(rows=>{
      if(!data)return;
      albumIndex=new Map();
      for(const {album,id} of rows){
        if(!albumIndex.has(album))albumIndex.set(album,[]);
        albumIndex.get(album).push(id);
      }
      archiveLoaded=Date.now();
      if(view==='photos')render();
    }).catch(()=>{const status=document.querySelector('#archive-load');if(status)status.textContent='Could not load albums. Reopen Photos to retry.'});
    return '<p id="archive-load" role="status">Opening the chapter archive…</p>';
  }
  if(activeAlbum && albumIndex.has(activeAlbum)) {
    const ids=albumIndex.get(activeAlbum);
    return `<button class="text-link" data-action="all-albums">← All albums</button><div class="page-heading"><h1>${safe(activeAlbum)}</h1><span>${ids.length} photos</span></div>${photoGrid(ids,true)}`;
  }
  const total=[...albumIndex.values()].reduce((sum,ids)=>sum+ids.length,0);
  return `<div class="page-heading"><div><h1>Photos</h1><p>${albumIndex.size} albums · ${total.toLocaleString()} photos · Members only</p></div><button class="button secondary" data-action="refresh-albums">Refresh</button></div>
    <div class="albums">${[...albumIndex].map(([title,ids])=>`<button data-action="album" data-id="${safe(title)}"><img loading="lazy" alt="" src="/api/albums/thumb/${ids[0]}"><span><strong>${safe(title)}</strong><small>${ids.length} ${ids.length===1?'photo':'photos'}</small></span></button>`).join('')}</div>`;
}

function mediaControl(chat=false){
  if(preview)return '';
  return '<div class="media-tool '+(chat?'dm-tool':'')+'"><label class="media-choice" title="Attach photos or video">'+icon('photos',21)+
    (chat?'':'<span>Photos or video<small>6 items · 1 video up to 20 MB</small></span>'+icon('plus',18))+
    '<input aria-label="Attach photos or video" type="file" name="postImages" accept="image/jpeg,image/png,image/heic,image/heif,image/webp,image/avif,video/mp4,video/quicktime,video/webm" multiple></label>'+
    '<small class="upload-progress" role="status"></small><div class="attachments"></div></div>';
}
function isVideo(item){return item.id?.startsWith('v-')||item.jpeg?.startsWith('video:')}
function postPreviews(form) {
  form.querySelector('.attachments').innerHTML=(form.filesToPost||[]).map((photo,i)=>
    '<button type="button" data-action="drop-photo" data-id="'+i+'" aria-label="Remove attachment '+(i+1)+'">'+
    (isVideo(photo)?'<b>▶ Video</b>':'<img alt="" src="'+(photo.id?'/api/post-photo/'+safe(photo.id):'data:image/jpeg;base64,'+photo.jpeg)+'">')+
    '<span>×</span></button>').join('');
}
async function attachFiles(input) {
  const form=input.form;
  const files=Array.from(input.files);
  const status=form.querySelector('.upload-progress');
  const submit=form.querySelector('button.primary');
  const items=form.filesToPost??=[];
  submit.disabled=input.disabled=true;
  form.querySelector('.form-error')?.remove();
  try {
    if(files.length+items.length>6)throw new Error('Choose up to six attachments.');
    for(const [i,file] of files.entries()){
      if(file.type.startsWith('video/')||/\.(mp4|mov|webm)$/i.test(file.name)){
        if(items.some(isVideo)||file.size>20*1024*1024)throw new Error('Choose one MP4, MOV or WebM up to 20 MB.');
        status.textContent='Preparing video…';
        const encoded=await new Promise((resolve,reject)=>{
          const reader=new FileReader();
          reader.onload=()=>resolve(reader.result.split(',')[1]);
          reader.onerror=()=>reject(Error('Could not read video.'));
          reader.readAsDataURL(file);
        });
        items.push({jpeg:'video:'+encoded});
      }else{
        status.textContent='Compressing photo '+(i+1)+' of '+files.length+'…';
        items.push({jpeg:await compressPost(file)});
      }
      postPreviews(form);
    }
  }catch(error){showError(error,form)}
  finally{status.textContent='';input.value='';submit.disabled=input.disabled=false}
}
function showDeleteAccount(){
  const advisors=data.members.filter(p=>p.id!==data.memberId&&p.group==='Advisors');
  const transfer=currentMember().access==='owner'&&!data.members.some(p=>p.id!==data.memberId&&p.access==='owner');
  showDialog('Delete account',`<form class="editor" data-form="delete-account">
    <p>This permanently removes your account, posts, comments, private conversations for both participants, group messages you sent, and RSVPs. Chapter events, meeting notes and existing backups remain. All devices will sign out.</p>
    ${transfer?'<label>Transfer ownership to an advisor<select required name="successor"><option value="">Choose an advisor</option>'+advisors.map(p=>'<option value="'+safe(p.id)+'">'+safe(p.name)+'</option>').join('')+'</select></label>'+(advisors.length?'':'<p>An active advisor must be available before you can transfer ownership.</p>'):''}
    <label>Current password<input type="password" autocomplete="current-password" required name="password"></label>
    <label>Type DELETE to confirm<input name="confirm" pattern="DELETE" required autocomplete="off"></label>
    <footer><button type="button" class="button secondary" data-action="close">Cancel</button><button class="button danger-delete">Delete permanently</button></footer></form>`);
}


async function openSubscription(create=false) {
  const {token}=await requestApi('subscription',{action:create?'create':'status'});
  if (!token) {
    showDialog('Connect Google Calendar',`<div class="editor"><p>Subscribe once to follow the next four months of chapter events. New events and changes appear when Google refreshes your subscription.</p>
      <p class="form-note">Your private link includes titles, times and locations. Anyone with the link can read them until you revoke it. Keep it private. Google will not get photos, attendee lists or messages.</p>
      <button class="button primary" data-action="create-feed">Create my private link</button></div>`);
    return;
  }
  const url=location.origin+'/api/calendar/'+token+'.ics';
  const google='https://calendar.google.com/calendar/render?cid='+encodeURIComponent(url.replace('https:','webcal:'));
  showDialog('Subscribe to chapter events',`<div class="editor">
    <p>On a computer, open Google Calendar and confirm the subscription once. It appears as a separate calendar on your devices.</p>
    <a class="button primary" rel="noopener noreferrer" target="_blank" href="${safe(google)}">Open Google Calendar</a>
    <p class="form-note">If Google doesn’t show a prompt, copy the private link and use Other calendars → + → From URL. Previous personal imports can still appear twice.</p>
    <button class="button secondary" data-action="copy-feed">Copy private link</button>
    <input aria-label="Private subscription link" readonly hidden value="${safe(url)}">
    <button class="text-link" data-action="revoke-feed">Revoke this link</button>
  </div>`);
}

async function preparePhoto(input) {
  const form = input.form;
  const file = input.files[0];
  if (!file) return;
  const save = form.querySelector('button.primary');
  save.disabled = true;
  try {
    const cropped=await cropProfile(file);
    if(!cropped)return;
    const canvas=form.querySelector('canvas');
    const ctx=canvas.getContext('2d');
    ctx.drawImage(cropped,0,0,160,160);
    const pixels = ctx.getImageData(0,0,160,160).data;
    let rgb = '';
    for (let i=0;i<pixels.length;i+=4) rgb+=String.fromCharCode(pixels[i],pixels[i+1],pixels[i+2]);
    form.photoData=btoa(rgb);
    if(form.dataset.form==='room-icon')save.hidden=false;
    canvas.hidden=false;
    form.querySelector('.photo-current').hidden=true;
    form.querySelector('[data-action="remove-photo"]').hidden=false;
    const error=form.querySelector('.form-error');
    if (error) error.hidden=true;
  } catch (error) {
    showError(error.name === 'Error' ? error : new Error('Cannot open that photo. Try a JPEG or PNG.'),form);
  } finally {
    save.disabled=false;
    input.value='';
  }
}

function showCalendarExport() {
  const entries=exportWindow(data.events);
  const previous=new Set(data.exported);
  const list=entries.map(event=>{
    const sent=previous.has(event.id);
    const date=eventFormat(event.start,{month:'short',day:'numeric',year:'numeric'});
    return `<label><input type="checkbox" name="event" value="${safe(event.id)}" ${sent?'':'checked'}><span>${safe(event.title)}<small>${date} · ${clock(event.start,chapterTimeZone)} ET${sent?' · Exported before':''}</small></span></label>`;
  }).join('');
  showDialog('Add to Google Calendar',`
    <form class="editor" data-form="calendar-export">
      <p>Next four months · ${entries.filter(e=>!previous.has(e.id)).length} new events</p>
      <p class="form-note">Previous downloads are unchecked. We can’t see your Google Calendar, so uncheck any events you added another way. Select an older download only to retry it.</p>
      <div class="export-list">${list || 'No upcoming events in this period.'}</div>
      <footer><button class="button primary" ${list?'':'disabled'}>Download selected events (.ics)</button></footer>
    </form>`);
}

async function downloadEvents(form, ids) {
  if (!ids.length) return showError(new Error('Select at least one event to download.'),form);
  const selected=exportWindow(data.events).filter(e=>ids.includes(e.id));
  if (selected.length!==ids.length) throw new Error('Calendar changed. Reopen the event list.');
  const url=URL.createObjectURL(new Blob([calendarFile(selected)],{type:'text/calendar;charset=utf-8'}));
  const link=document.createElement('a');
  link.href=url;
  link.download='Middleboro-DeMolay-'+calendarKey(calendarDate())+'.ics';
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(()=>URL.revokeObjectURL(url),60000);
  showDialog('Import your calendar file',`<div class="editor">
    <p>On a computer, open Google Calendar and go to <strong>Settings → Import &amp; export</strong>.</p>
    <p>Choose <strong>Select file from your computer</strong>, pick <strong>${link.download}</strong>, select your personal calendar and click <strong>Import</strong> once.</p>
    <p class="form-note" id="export-status">Saving download history…</p>
    <footer><a class="button primary" target="_blank" rel="noopener noreferrer" href="https://calendar.google.com/calendar/u/0/r/settings/export">Open Google Calendar</a></footer></div>`);
  const status=dialog.querySelector('#export-status');
  try {
    await commitChange({type:'calendar-export',ids});
    status.textContent='These events will be unchecked next time. You can select them again if the download failed.';
  } catch {
    status.textContent='Download history could not be saved. Check your calendar before importing another file.';
    if (!status.isConnected) flash(status.textContent);
  }
}

function showProfile() {
  const profile = currentMember();
  showDialog('Your profile', `
    <form class="editor" data-form="profile">
      ${preview ? '' : `<div class="photo-editor">
        <div class="photo-current">${avatar(profile)}</div><canvas hidden width="160" height="160" aria-label="New profile picture"></canvas>
        <div><label class="button secondary avatar-choice">${icon("photos",18)} Choose photo<input type="file" name="picture" accept="image/jpeg,image/png,image/webp,image/heic,image/heif,image/avif"></label>
        <button class="text-link" type="button" data-action="remove-photo" ${profile.photo?'':'hidden'}>Remove photo</button></div>
      </div><p class="form-note">Visible to signed-in members. Drag and zoom to frame your photo. Large photos are resized automatically.</p>`}
      <label>First and last name<input name="name" value="${safe(profile.name)}" maxlength="60" required autofocus></label>
      <label>Bio <small>· Visible to members</small><textarea name="bio" maxlength="160" placeholder="Interests, projects, or a favorite quote">${safe(profile.bio)}</textarea></label>
      ${preview?'':`<label>Interests and projects<input name="interests" maxlength="120" placeholder="Service, photography, sports…" value="${safe(profile.interests)}"></label>
      <label>Year joined<input name="year" inputmode="numeric" maxlength="4" pattern="[0-9]{4}" value="${safe(profile.year)}"></label>
      <label>Phone <small>Optional · Visible to all signed-in members</small><input type="tel" name="phone" maxlength="24" autocomplete="off" placeholder="Leave blank to keep private" value="${safe(profile.phone)}"></label>`}
      ${installHelp()}<footer><button class="button primary">Save profile</button></footer>
    </form>
    ${preview ? '' : '<div class="profile-actions"><button class="button secondary" data-action="logout">Sign Out</button><button class="text-link delete-link" data-action="delete-account">Delete account</button></div>'}`);
}

function showInviteForm() {
  if (!isAdmin(currentMember())) return;
  showDialog('Invite Member', `
    <form class="editor" data-form="invite">
      <label>Email (optional)<input type="email" name="email" maxlength="254" placeholder="Leave blank for a code-only invite"></label>

      <label>Member role<select name="group">${optionsFor(canReview() ? memberGroups : memberGroups.filter(g => g !== 'Advisors'), 'DeMolays')}</select></label>
      <label>DeMolay office<select name="office"><option value="">No office</option>${offices.map(([id, name]) => option(id, name)).join('')}</select></label>
      <label>Number of people<input type="number" name="maxUses" min="1" max="50" step="1" value="1" required inputmode="numeric"></label>
      <p class="form-note" id="invite-hint"></p>
      <button type="button" class="text-link" data-action="manage-invites">Manage active group invites</button>
      <footer><button type="button" class="button secondary" data-action="close">Cancel</button><button class="button primary">Create Invitation</button></footer>
    </form>`);
  const form=dialog.querySelector('form');
  const {email,group,office,maxUses}=form.elements;
  function update(){
    const single=email.value.trim()||group.value==='Advisors'||(group.value==='DeMolays'&&office.value);
    maxUses.disabled=!!single;
    if(single)maxUses.value=1;
    form.querySelector('#invite-hint').textContent=single?
      'Email, advisor and officer invitations are single-use.':
      'Choose 1 for a private invite or up to 50 for a group. Anyone with the QR, link or code can join until the limit is reached or seven days pass.';
  }
  form.addEventListener('input',update);
  form.addEventListener('change',update);
  update();
}
async function manageInvites(body){
  const invites=await requestApi('group-invites',body);
  showDialog('Group invitations','<div class="editor">'+(invites.length?invites.map(item=>
    '<div class="group-invite"><div><strong>'+safe(item.audience)+' · '+item.used+' of '+item.capacity+' joined</strong><small>Expires '+safe(longDate(new Date(item.expires)))+' · '+clock(new Date(item.expires))+'</small></div><button class="button secondary" data-action="revoke-invite" data-id="'+safe(item.id)+'">Revoke</button></div>'
  ).join(''):'<p>No active group invitations.</p>')+'<button class="button secondary" data-action="invite-member">Back to invite</button></div>');
}

function showInvitation(invite) {
  const link=new URL('/#join/'+encodeURIComponent(invite.code),location.origin).href;
  const limit=invite.maxUses||1;
  showDialog('Invitation created',`
    <div class="editor">
      <div class="invite-qr" role="status">Preparing QR code…</div>
      <p>${limit>1?'Up to '+limit+' people can join as '+safe(invite.group)+'. Share only with the intended group.':'Share privately with '+(invite.email?safe(invite.email):'the intended member')+'. '+(invite.email?'They must use the invited email.':'They can choose a username.')}</p>
      <label>Invitation link<input id="invite-url" readonly value="${safe(link)}"></label>
      <button type="button" class="button primary" data-action="copy-invite" autofocus>Copy invite link</button>
      <label>Invitation code<input readonly value="${safe(invite.code)}"></label>
      <p class="form-note">QR, link and code share ${limit===1?'one activation':limit+' activations'}. Expires in seven days. Scanning alone uses nothing.</p>
      <footer><button class="button secondary" data-action="close">Done</button></footer>
    </div>`);
  const box=dialog.querySelector('.invite-qr');
  import('./qr.js').then(({qrcode})=>{
    const qr=qrcode(0,'M');qr.addData(link);qr.make();
    const img=new Image();img.alt='Scan to join Middleboro DeMolay';
    img.src=qr.createDataURL(10,40);
    const download=document.createElement('a');
    download.href=img.src;download.download='Middleboro-invite.gif';
    download.className='text-link';download.textContent='Save QR code';
    box.replaceChildren(img,download);
  }).catch(()=>box.textContent='QR unavailable. Use the invite link below.');
}

function showRoleForm(person) {
  if (!isAdmin(currentMember()) || person === chapter) return;
  showDialog(`Edit role for ${safe(person.name)}`, `
    <form class="editor" data-form="member-role" data-id="${person.id}">
      <label>Member role<select name="group" autofocus>${optionsFor(canReview() ? memberGroups : memberGroups.filter(g => g !== 'Advisors'), person.group)}</select></label>
      <label ${person.group === 'DeMolays' ? '' : 'hidden'}>DeMolay office<select name="office">
        <option value="">No office</option>${offices.map(([id, name]) => option(id, name, person.office)).join('')}
      </select></label>
      ${person.access === 'owner' ? '' : `<label>Moderation<select name="moderator"><option value="no">Standard</option><option value="yes" ${person.access === 'moderator' ? 'selected' : ''}>Moderator</option></select></label>`}
      <p class="form-note">Moderators can pin posts and remove posts and comments. Owners, advisors, MCs and SCs also manage members and events.</p>
      <footer><button type="button" class="button secondary" data-action="close">Cancel</button><button class="button primary">Save Role</button></footer>
    </form>`);
}

function showPostForm(post) {
  showDialog(post ? 'Edit post' : 'New post', `
    <form class="editor" data-form="post" data-id="${post?.id ?? ''}">
      <label>Title <small>(optional)</small><input name="title" maxlength="100" value="${safe(post?.title ?? '')}" placeholder="Give your post a title"></label>
      ${eventSelect(post?.eventId)}
      <label>Post<textarea name="body" maxlength="2000" placeholder="Share an update with your chapter…" autofocus>${safe(post?.body ?? '')}</textarea></label>
       ${mediaControl()}
        <footer><button type="button" class="button secondary" data-action="close">Cancel</button><button class="button primary">${!canReview() ? 'Submit for approval' : post ? 'Save changes' : 'Publish post'}</button></footer>
    </form>`);
  if(!preview){
    const form=dialog.querySelector('form');
    form.filesToPost=(post?.photos??[]).map(id=>({id}));
    postPreviews(form);
  }
}

function showEventForm(event) {
  if (event && !canReview()) return;
  const day = calendarKey(selectedDay);
  const location = event?.location ?? '';
  const customLocation = location && !locations.includes(location);
  showDialog(event ? 'Edit Event' : canReview() ? 'New Event' : 'Pitch Event', `
    <form class="editor" data-form="event" ${event ? `data-id="${event.id}"` : ''}>
      <label>Event name<input name="title" value="${safe(event?.title)}" maxlength="80" placeholder="e.g. Chapter meeting" required autofocus></label>
      <div class="form-grid">
        <label>Starts<input type="datetime-local" name="start" value="${event ? chapterInput(event.start) : day + 'T18:30'}" required></label>
        <label>Ends<input type="datetime-local" name="end" value="${event ? chapterInput(event.end) : day + 'T19:30'}" required></label>
      </div>
      <div class="form-grid">
        <label>Location<select name="location"><option value="">No location</option>${locations.map((lodge, index) => option(lodge, index === 0 ? lodge + ' (main lodge)' : lodge, location)).join('')}<option value="custom" ${customLocation ? 'selected' : ''}>Other location</option></select></label>
        <label>Category<select name="category">${['Meeting', 'Service', 'Social', 'Other'].map((category) => `<option ${event?.category === category ? 'selected' : ''}>${category}</option>`).join('')}</select></label>
      </div>
      <label ${customLocation ? '' : 'hidden'}>Other location<input name="customLocation" value="${customLocation ? safe(location) : ''}" maxlength="100" ${customLocation ? 'required' : 'disabled'}></label>
      <label>Attire <small>(optional)</small><select name="attire"><option value="">Not specified</option>${optionsFor(attireOptions, event?.attire)}</select></label>
      ${event?.recurrence ? '<p class="form-note">Changes apply to this meeting only.</p>' : ''}
      <label>Details <small>(optional)</small><textarea name="details" maxlength="1000" placeholder="What should attendees know?">${safe(event?.details)}</textarea></label>
      <footer><button type="button" class="button secondary" data-action="close">Cancel</button><button class="button primary">${!canReview() ? 'Submit for approval' : event ? 'Save Changes' : 'Create Event'}</button></footer>
    </form>`);
}

function showEvent(event) {
  if (!event) return;
  if(activity('calendar').some(row=>row.item===event.id))void acknowledge([event.id]);
  const past = new Date(event.end) <= new Date();
  const started = new Date(event.start) <= new Date();
  const declined = event.declined ?? [];
  const response = attendance(event) ? 'Going' : declined.includes(data.memberId) ? 'Not going' : 'No response yet';
  const roster = (label, ids) => `<details><summary>${label} · ${ids.length}</summary><p>${ids.map(id => safe(member(id).name)).join(', ') || 'No responses yet'}</p></details>`;
  showDialog(safe(event.title), `
    <div class="event-details">
      <span class="pinned category">${safe(event.category)}</span>
      <div class="event-detail-line">${icon('calendar', 19)}<span>${eventSpan(event)}</span></div>
      ${event.location ? `<div class="event-detail-line">${icon('location', 19)}<span>${safe(event.location)}</span></div>` : ''}
      ${event.attire ? `<div class="event-detail-line">${icon('shirt', 19)}<span>Attire · ${safe(event.attire)}</span></div>` : ''}
      ${event.recurrence ? `<p class="form-note">${safe(event.recurrence)}</p>` : ''}
      ${event.details ? `<p class="event-description">${safe(event.details)}</p>` : ''}
      <div class="attendance">
        <strong>${past ? 'Event ended' : started ? 'Underway' : 'Your RSVP'} · ${response}</strong>
        ${roster('Going', event.attendees)}${roster('Not going', declined)}
      </div>
      ${past ? '' : `<div class="rsvp-options">
        ${[true,false].map(going => `<button class="button secondary" data-action="rsvp" data-id="${event.id}" data-going="${going}" aria-pressed="${going ? attendance(event) : declined.includes(data.memberId)}" >${icon(going ? 'check' : 'close', 17)} ${going ? 'Going' : 'Not going'}</button>`).join('')}
      </div><p class="form-note">${preview ? 'This RSVP only changes your demo.' : 'Chapter members can see your response.'}</p>`}
      ${!preview && !started && attendance(event) ? pushPanel() : ''}
      ${canReview() ? `<footer><button class="button secondary" data-action="edit-event" data-id="${event.id}">${icon('edit', 17)} Edit event</button></footer>` : ''}
    </div>`);
}

function flash(message) {
  clearTimeout(toastTimer);
  toast.innerHTML = `<span>${icon('check', 19)} ${safe(message)}</span>`;
  toastTimer = setTimeout(() => { toast.textContent = ''; }, 3200);
}

async function commitChange(fields) {
  data = await requestApi('change', fields);
  render();
}

function showError(error, form) {
  if (error.status === 401 && data) {
    data = null;
    showAuth(error.message);
    return;
  }
  if (!form?.isConnected) {
    flash(error.message);
    return;
  }
  let feedback = form.querySelector('.form-error');
  if (!feedback) {
    feedback = document.createElement('p');
    feedback.className = 'form-error';
    feedback.setAttribute('role', 'alert');
    form.append(feedback);
  }
  feedback.hidden = false;
  feedback.textContent = error.message;
}

async function perform(work, form) {
  if (busy) return;
  busy = true;
  const submit = form?.querySelector('button:not([type=button])');
  if (submit) submit.disabled = true;
  try {
    const status=form?.querySelector('.upload-progress');
    if(status&&form.filesToPost?.some(f=>f.jpeg))status.textContent='Uploading…';
    await work();
  } catch (error) {
    showError(error, form);
  } finally {
    const status=form?.querySelector('.upload-progress');
    if(status)status.textContent='';
    if (submit) submit.disabled = false;
    busy = false;
  }
}

function displayMonth(date) {
  month = new Date(date.getFullYear(), date.getMonth(), 1);
  selectedDay = date;
  render();
}

window.addEventListener('hashchange', async () => {
  document.querySelector('.doc-reader')?.close();
  document.querySelector('.event-picker')?.close();
  if(notebookUI&&location.hash!=='#notes'){
    try{await notebookUI.save()}catch{history.replaceState(null,'','#notes');return}
    closeNotes();
  }
  if (!data) {
    if(app.querySelector('#retry-session'))return reconnectSession();
    showAuth();
    return;
  }
  if(linkedInvitation()){view='home';render();checkInviteSession();return}
  if (location.hash.startsWith('#messages/')) {
    if (dialog.open) dialog.close();
    location.reload();
    return;
  }
  const next = route();
  const links=[...app.querySelectorAll('.nav-link')].map(a=>a.hash);
  const direction=links.indexOf('#'+next)-links.indexOf('#'+view);
  const navigating = next !== view;
  if (navigating) {
    if(view==='messages'&&!inbox().some(p=>p.id===activeContact))activeContact=inbox()[0]?.id;
    view = next;
    mobileConversation = false;
    window.scrollTo(0, 0);
  }
  if (dialog.open) dialog.close();
  render();
  if(navigating)slide(direction);
});

dialog.addEventListener('close', () => {
  if (dialog.open) return;
  watchActivity();
  const trigger = dialog.returnFocus;
  if (trigger?.isConnected) trigger.focus();
  else if (trigger?.dataset.action) {
    Array.from(app.querySelectorAll('[data-action]')).find((node) =>
      node.dataset.action === trigger.dataset.action && node.dataset.id === trigger.dataset.id)?.focus();
  }
});

document.addEventListener('click', async (event) => {
  if (event.target === dialog) {
    dialog.close();
    return;
  }
  const button = event.target.closest('[data-action]');
  if (button?.dataset.action === 'install-guide') {
    if (dialog.open) dialog.close();
    showInstallGuide();
    return;
  }
  if (button?.dataset.action === 'close' && !data) { dialog.close(); return; }
  if (!data || !button) return;
  const { action, id } = button.dataset;
  if (preview && action === 'reset-demo') {
    if (window.confirm('Erase your demo changes and restore the original sample posts, events and messages?')) {
      perform(async () => {
        await requestApi('reset');
        try { localStorage.removeItem(savedKey()); } catch { /* Session-only demo. */ }
        location.reload();
      });
    }
    return;
  }
  const chapterEvent = eventById(id);
  const post = data.posts.find((item) => item.id === id);

  switch (action) {
    case 'filter':
    case 'reset-feed':
      postFilter = button.dataset.filter ?? 'all';
      if (action === 'reset-feed') query = '';
      render();
      app.querySelector('.post-list').classList.add('added');
      break;
    case 'save': {
      const next = new Set(saved);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      try { localStorage.setItem(savedKey(), JSON.stringify([...next])); }
      catch { flash('Enable browser storage to save posts.'); break; }
      saved = next;
      render();
      app.querySelector(`[data-action="save"][data-id="${id}"]`)?.classList.add('pop');
      flash(saved.has(id) ? 'Saved on this device.' : 'Removed from saved posts.');
      break;
    }
    case 'edit-post': showPostForm(post); break;
    case 'pin':
      perform(() => commitChange({ type: 'pin', id, pinned: !post.pinned }));
      break;
    case 'delete-comment':
      if (window.confirm('Delete this comment?')) {
        perform(() => commitChange({ type: 'delete-comment', id, commentId: button.dataset.comment }));
      }
      break;
    case 'delete-post':
      showDialog('Delete post?', `<div class="editor"><p>This will also remove all comments on this post.</p><footer>
        <button class="button secondary" data-action="close">Cancel</button>
        <button class="button primary" data-action="confirm-delete" data-id="${id}">Delete post</button></footer></div>`);
      break;
    case 'confirm-delete':
      perform(async () => {
        await commitChange({ type: 'delete-post', id });
        dialog.close();
        flash('Post deleted.');
      });
      break;
    case 'approve':
    case 'decline':
    case 'withdraw':
      perform(async () => {
        await commitChange({type:action,id});
        flash(action === 'approve' ? 'Approved and published.' : action === 'decline' ? 'Submission declined.' : 'Submission removed.');
      });
      break;
    case 'new-post': showPostForm(); break;
    case 'person': {
      const person = member(id);
      const count = data.posts.filter(item => item.author === id).length;
      showDialog('Member profile', `
        <div class="person-card">
          ${avatar(person)}
          <h3>${safe(person.name)}</h3>
          <small>${safe(officeName(person) || person.group)} · ${count} ${count === 1 ? 'post' : 'posts'}</small>
          ${person.year?'<small>Member since '+safe(person.year)+'</small>':''}
          ${person.interests?'<div class="interests">'+person.interests.split(',').map(s=>s.trim()).filter(Boolean).map(i=>'<span>'+safe(i)+'</span>').join('')+'</div>':''}
          ${person.phone?'<a class="phone-link" href="tel:'+person.phone.replace(/[^0-9+]/g,'')+'">'+safe(person.phone)+'</a>':''}
          ${person.bio ? `<p>${safe(person.bio)}</p>` : ''}
          ${id === data.memberId ? '<button class="button primary" data-action="profile">Edit profile</button>' :
            `<button class="button primary" data-action="write" data-id="${id}">${icon('message',18)} Message</button>`}
        </div>`);
      break;
    }
    case 'write':
      dialog.close();
      if(view==='messages'&&mobileConversation&&activeContact===id){app.querySelector('.message-form input[name=body]')?.focus();break}
      activeContact = id;
      mobileConversation = true;
      view = 'messages';
      location.hash = 'messages';
      render();
      break;
    case 'album': activeAlbum=id; render();slide(1); window.scrollTo(0,0);break;
    case 'refresh-albums': archiveLoaded=0;render();break;
    case 'all-albums': activeAlbum='';render();slide(-1);break;
    case 'enlarge': enlargePhoto(button);break;
    case 'drop-photo': button.form.filesToPost.splice(Number(id),1); postPreviews(button.form);break;
    case 'subscribe': perform(()=>openSubscription());break;
    case 'create-feed':perform(()=>openSubscription(true));break;
    case 'copy-invite':{
      const field=dialog.querySelector('#invite-url');
      try{await navigator.clipboard.writeText(field.value);button.textContent='Invite link copied'}
      catch{field.focus();field.select();field.setSelectionRange(0,field.value.length);button.textContent='Link selected · Tap Copy'}
      break;
    }
    case 'copy-feed':{
      const input=dialog.querySelector('input[readonly]');
      try{await navigator.clipboard.writeText(input.value);button.textContent='Private link copied';}
      catch{input.hidden=false;input.select();}
      break;
    }
    case 'revoke-feed':
      perform(async()=>{await requestApi('subscription',{action:'revoke'});dialog.close();flash('Link revoked. Remove the old subscription from Google Calendar.');});
      break;
    case 'export-calendar': showCalendarExport(); break;
    case 'new-chat':newChat();break;
    case 'direct-info':directInfo();break;
    case 'shared-media':showShared(true);break;
    case 'shared-events':showShared(false);break;
    case 'original-message':{
      const m=messageById(id);
      if(m?.edited)showDialog('Message history',`<div class="dm-history"><small>Original · ${stamp(m.created)}</small><p>${safe(m.originalBody)}</p><small>Edited · ${stamp(m.edited)}</small><p>${safe(m.body)}</p></div>`);
      break;
    }
    case 'message-options':{
      const m=messageById(id);
      if(!m||m.unsent||m.from!==data.memberId)break;
      showDialog('Message options',`<div class="dm-history"><p>${safe(m.body)}</p></div><div class="dm-options">
        <button data-action="edit-message" data-id="${safe(id)}">${icon('edit')} Edit message</button>
        <button class="delete-link" data-action="unsend-message" data-id="${safe(id)}">${icon('trash')} Unsend for everyone</button></div>`);
      break;
    }
    case 'edit-message':{
      const m=messageById(id);
      if(!m||m.unsent||m.from!==data.memberId)break;
      showDialog('Edit message',`<form class="editor" data-form="edit-message" data-id="${safe(id)}"><textarea aria-label="Message text" name="body" rows="5" required maxlength="1500" autofocus>${safe(m.body)}</textarea>
        <p class="form-note">Everyone in this conversation can tap Edited to see the original.</p>
        <footer><button type="button" class="button secondary" data-action="close">Cancel</button><button class="button primary">Save edit</button></footer></form>`);
      break;
    }
    case 'unsend-message':
      if(confirm('Unsend this message for everyone? The chat will show who unsent it and when. Delivered notifications and saved copies may remain.'))perform(()=>reviseMessage('unsend-message',id));
      break;
    case 'new-room':newGroup();break;
    case 'leave-room':{
      const room=groupChat(id);
      if(!room)return;
      const note=room.official?'You can rejoin from Chats.':'You cannot rejoin this custom group. Your earlier messages will stay visible to remaining members.';
      if(confirm('Leave '+room.name+'? You will lose access to the conversation and stop receiving new alerts. '+note))perform(()=>switchRoom('leave-room',id));
      break;
    }
    case 'rejoin-room':perform(()=>switchRoom('rejoin-room',id));break;
    case 'room-info':showRoomInfo();break;
    case 'remove-photo': {
      const form=button.form;
      form.photoData=null;
      form.querySelector('canvas').hidden=true;
      const current=form.querySelector('.photo-current');
      const room=form.dataset.form==='room-icon';
      current.innerHTML=avatar({...(room?groupChat():currentMember()),photo:null});
      if(room)form.querySelector('button.primary').hidden=false;
      current.hidden=false;
      button.hidden=true;
      break;
    }
    case 'delete-account':showDeleteAccount();break;
    case 'profile': showProfile(); break;
    case 'manage-invites':perform(()=>manageInvites({action:'list'}));break;
    case 'revoke-invite':
      if(confirm('Stop all further sign-ups with this invitation? Existing accounts will stay active.'))perform(()=>manageInvites({action:'revoke',id}));
      break;
    case 'invite-member': showInviteForm(); break;
    case 'logout':
      perform(async () => {
        await notebookUI?.save();
          await requestApi('logout', {});
        try { sessionStorage.removeItem('chapter-alert-prompt:'+data.memberId); } catch {}
        if ('serviceWorker' in navigator) navigator.serviceWorker.getRegistration()
          .then(reg=>reg?.getNotifications()).then(list=>list?.forEach(n=>n.close())).catch(()=>{});
        data = null;
        history.replaceState(null,'',location.pathname+location.search+(button.dataset.join?'#join/'+button.dataset.join:''));
        showAuth();
      });
      break;
    case 'member-role': showRoleForm(member(id)); break;
    case 'new-event': showEventForm(); break;
    case 'edit-event': showEventForm(chapterEvent); break;
    case 'event': showEvent(chapterEvent); break;
    case 'close': dialog.close(); break;
    case 'push-off':
    case 'push': perform(() => togglePush(button)); break;
    case 'rsvp':
      if (!chapterEvent) break;
      perform(async () => {
        const going = button.dataset.going === 'true';
        data=await requestApi('change',{type:'rsvp',id,going});
        if(view==='messages')patchChat();else render();
        if(!button.closest('dialog'))return flash(going?'Going · RSVP saved':'Not going · Reminders off');
        showEvent(eventById(id));
        const selected = dialog.querySelector('[data-action="rsvp"][aria-pressed=true]');
        selected?.classList.add('pop');
        selected?.focus();
        flash(going ? 'Going · RSVP saved' : 'Not going · Reminders off');
      });
      break;
    case 'like':
      if (!post) break;
      perform(async () => {
        await commitChange({ type: 'like', id, liked: !post.likedBy.includes(data.memberId) });
        const reaction = app.querySelector(`[data-action="like"][data-id="${id}"]`);
        reaction?.classList.add('pop');
        reaction?.focus({ preventScroll: true });
      });
      break;
    case 'comments':
      if (openComments.has(id)) openComments.delete(id);
      else openComments.add(id);
      render();
      app.querySelector(`.comment-form[data-id="${id}"]`)?.parentElement.classList.add('added');
      (openComments.has(id) ? app.querySelector(`.comment-form[data-id="${id}"] input`) : app.querySelector(`[data-action="comments"][data-id="${id}"]`))?.focus({ preventScroll: true });
      break;
    case 'prev-month':
    case 'next-month':
    case 'today': {
      const offset = action === 'prev-month' ? -1 : 1;
      displayMonth(action === 'today' ? calendarDate() : new Date(month.getFullYear(), month.getMonth() + offset, 1));
      const grid = app.querySelector('.calendar-grid');
      grid.style.setProperty('--direction', offset < 0 ? '-18px' : '18px');
      grid.classList.add('slide-month');
      app.querySelector(`[data-action="${action}"]`).focus({ preventScroll: true });
      break;
    }
    case 'day':
      displayMonth(new Date(id + 'T12:00:00'));
      app.querySelector(`[data-action="day"][data-id="${id}"]`)?.focus({ preventScroll: true });
      break;
    case 'contact':
      activeContact = id;
      mobileConversation = true;
      render();slide(1);
      if(!matchMedia('(max-width:700px)').matches)app.querySelector('.message-form input[name=body]').focus({preventScroll:true});
      break;
    case 'back-messages':
      mobileConversation = false;
      if(!inbox().some(p=>p.id===activeContact))activeContact=inbox()[0]?.id;
      render();slide(-1);
      app.querySelector('.contact.selected')?.focus();
      break;
    case 'notice': {
      const notice = reminders().find((item) => item.id === id);
      if (!notice) break;
      showEvent(eventById(notice.eventId));
      perform(() => commitChange({ type: 'notice', id }));
      break;
    }
    case 'seen-events': void acknowledge(activity('calendar').map(row=>row.item));break;
    case 'read-all':
      perform(() => commitChange({ type: 'read-all' }));
      break;
  }
});

document.addEventListener('change', (event) => {
  const field = event.target;
  if(field.name==='postImages'){attachFiles(field);return;}
  if (field.name === 'picture') { preparePhoto(field); return; }
  if (field.name === 'location') {
    const custom = field.form.elements.customLocation;
    const show = field.value === 'custom';
    custom.closest('label').hidden = !show;
    custom.disabled = !show;
    custom.required = show;
  }
  if (field.name === 'group') {
    field.form.elements.office.closest('label').hidden = field.value !== 'DeMolays';
  }
});

document.addEventListener('input', (event) => {
  event.target.setCustomValidity?.('');
  if (event.target.name === 'start') event.target.form.elements.end.setCustomValidity('');
  if (event.target.id === 'find') {
    query = event.target.value;
    app.querySelector('.post-list').innerHTML = feed();
    watchActivity();
    return;
  }
  if (event.target.id !== 'contact-search') return;
  const contactQuery = event.target.value.trim().toLowerCase();
  const contacts = [...app.querySelectorAll('.contact')];
  contacts.forEach((contact) => { contact.hidden = !contact.dataset.name.includes(contactQuery); });
  app.querySelector('#no-results').hidden = contacts.some((contact) => !contact.hidden);
});

document.addEventListener('submit', (event) => {
  const form = event.target;
  if (!form.dataset.form) return;
  event.preventDefault();
  const values = new FormData(form);
  const input = (name) => String(values.get(name) ?? '').trim();
  const requireText = (name) => {
    if (input(name)) return true;
    form.elements[name].setCustomValidity('Please enter some text.');
    form.elements[name].reportValidity();
    return false;
  };
  const type = form.dataset.form;
  const id = form.dataset.id;

  if ((type === 'activate' || type === 'profile') && !/\S\s+\S/u.test(input('name'))) {
    form.elements.name.setCustomValidity('Enter your first and last name.');
    form.elements.name.reportValidity();
    return;
  }
  if (type === 'login' || type === 'activate') {
    perform(async () => {
      await requestApi(type, { email: input('email'), code: input('code'), password: values.get('password'), name: input('name') });
      if (!location.hash.startsWith('#messages/')&&location.hash!=='#info') history.replaceState(null, '', location.pathname + location.search);
      view = route();
      await loadSession();
    }, form);
    return;
  }
  if (!data) return;

  switch (type) {
    case 'delete-account':
      perform(async()=>{
        await requestApi('delete-account',{confirm:input('confirm'),password:values.get('password'),successor:input('successor')});
        closeNotes();data=null;dialog.close();location.replace(location.pathname);
      },form);
      break;
    case 'invite':
    case 'member-role': {
      const group = input('group');
      const office = group === 'DeMolays' ? input('office') : '';
      perform(async () => {
        if (type === 'invite') {
          showInvitation(await requestApi('invite', { email: input('email'), group, office, maxUses:Number(input('maxUses')||1) }));
        } else {
          await commitChange({ type, id, group, office, moderator: values.has('moderator') ? input('moderator') === 'yes' : undefined });
          dialog.close();
          flash('Role saved.');
        }
      }, form);
      break;
    }
    case 'calendar-export':
      perform(()=>downloadEvents(form,values.getAll('event')),form);
      break;
    case 'edit-message':perform(()=>reviseMessage(type,id,input('body')),form);break;
    case 'create-room':
      perform(()=>switchRoom('create-room',null,{name:input('name'),members:values.getAll('members')}),form);
      break;
    case 'room-icon':
      if(form.photoData===undefined||form.querySelector('button.primary').disabled)return;
      perform(async()=>{
        data=await requestApi('change',{type,id,photo:form.photoData});
        dialog.close();patchChat();flash('Group icon updated.');
      },form);
      break;
    case 'profile':
      if (!requireText('name')) return;
      perform(async () => {
        await commitChange({ type, name: input('name'), bio: input('bio'),phone:input('phone'),year:input('year'),interests:input('interests'), photo: form.photoData });
        dialog.close();
        flash('Profile saved.');
      }, form);
      break;
    case 'post':
      if(form.querySelector('button.primary').disabled)return;
      if(!input('eventId')&&!form.filesToPost?.length && !requireText('body'))return;
      perform(async () => {
        if (!id) { postFilter = 'all'; query = ''; }
        await commitChange({ type: id ? 'edit-post' : type, id, eventId:input('eventId'), title: input('title'), body: input('body'), keepPhotos:form.filesToPost?.filter(p=>p.id).map(p=>p.id), photos:form.filesToPost?.filter(p=>p.jpeg).map(p=>p.jpeg) });
        dialog.close();
        if (!canReview()) return flash('Submitted for approval. Track it on Home.');
        const posted = id || data.posts.filter(item => item.author === data.memberId)
          .sort((a, b) => Date.parse(b.created) - Date.parse(a.created))[0]?.id;
        app.querySelector(`[data-action="edit-post"][data-id="${posted}"]`)?.closest('.post').classList.add('added');
        flash(preview ? 'Post saved in demo.' : id ? 'Changes saved.' : 'Post published.');
      }, form);
      break;
    case 'comment':
    case 'message':
      if(form.querySelector('.send-button')?.disabled)return;
      if (!input('eventId')&&!form.filesToPost?.length&&!requireText('body')) return;
      perform(async () => {
        await commitChange({ type, id: type === 'message' ? activeContact : id, body: input('body'),eventId:input('eventId'),photos:form.filesToPost?.map(f=>f.jpeg) });
        const latest = type === 'message' ? app.querySelector('.message-item:last-child')
          : app.querySelector(`.comment-form[data-id="${id}"]`)?.previousElementSibling;
        latest?.classList.add('added');
        app.querySelector(type === 'message' ? '.message-form input[name=body]' : `.comment-form[data-id="${id}"] input`)?.focus({ preventScroll: true });
      }, form);
      break;
    case 'event': {
      if (!requireText('title')) return;
      if (input('location') === 'custom' && !requireText('customLocation')) return;
      const start = chapterInstant(input('start'));
      const end = chapterInstant(input('end'));
      if (!start || !end || end <= start) {
        const field = form.elements[start ? 'end' : 'start'];
        field.setCustomValidity('Choose valid Eastern times with the end after the start.');
        field.reportValidity();
        return;
      }
      const location = input('location') === 'custom' ? input('customLocation') : input('location');
      perform(async () => {
        await commitChange({ type, id, title: input('title'), start: input('start'), end: input('end'), location, attire: input('attire'), details: input('details'), category: input('category') });
        if (!canReview()) { dialog.close(); flash('Event submitted for approval. Track it on Home.'); return; }
        displayMonth(calendarDate(start));
        dialog.close();
        flash(id ? 'Event updated.' : 'Event created.');
      }, form);
      break;
    }
  }
});

function patchChat(){
  const pane=app.querySelector('.message-history');
  if(!pane||!contacts().some(p=>p.id===activeContact)){
    activeContact=inbox()[0]?.id;mobileConversation=false;render();return;
  }
  const fresh=document.createElement('template');
  fresh.innerHTML=messagesPage();
  const tools=app.querySelector('.gc-tools');
  const nextTools=fresh.content.querySelector('.gc-tools');
  if(tools&&nextTools&&!tools.isEqualNode(nextTools))tools.replaceWith(nextTools);
  const heading=app.querySelector('.room-heading');
  const nextHeading=fresh.content.querySelector('.room-heading');
  if(heading&&nextHeading&&!heading.isEqualNode(nextHeading))heading.replaceWith(nextHeading);
  const history=fresh.content.querySelector('.message-history');
  pane.lastElementChild?.classList.remove('added');
  const top=pane.scrollTop, follow=pane.scrollHeight-top-pane.clientHeight<24;
  if(pane.innerHTML!==history.innerHTML){
    const next=[...history.children];
    for(const [index,row] of next.entries()){
      const existing=pane.children[index];
      if(!existing)pane.append(row);
      else if(!existing.isEqualNode(row))existing.replaceWith(row);
    }
    while(pane.children.length>next.length)pane.lastElementChild.remove();
    pane.scrollTop=follow?pane.scrollHeight:top;
    if(follow)pane.lastElementChild?.classList.add('added');
  }
  const list=app.querySelector('.contacts-list');
  list.replaceChildren(...fresh.content.querySelector('.contacts-list').childNodes);
  app.querySelector('#contact-search').dispatchEvent(new Event('input',{bubbles:true}));
  app.querySelector('.sidebar nav').innerHTML=nav();
  const bell=app.querySelector('.top-bell');
  bell.querySelector('.nav-count')?.remove();
  bell.insertAdjacentHTML('beforeend',bubble(reminders().filter(n=>!n.read).length));
  watchActivity();
}
app.addEventListener('scroll',e=>{
  if(e.target.matches?.('.message-history'))watchActivity();
},true);
let pull;
app.addEventListener('touchstart',e=>{
  pull=view==='home'&&scrollY<=0&&e.touches.length===1&&e.target.closest('main')&&!e.target.closest('input,form,textarea,select')?e.touches[0]:null;
},{passive:true});
app.addEventListener('touchmove',e=>{
  if(!pull||e.touches.length!==1){pull=null;return}
  const t=e.touches[0],dy=t.clientY-pull.clientY;
  if(dy<0||Math.abs(t.clientX-pull.clientX)>dy){pull=null;return}
  if(e.cancelable)e.preventDefault();
  document.body.classList.toggle('pull-ready',dy>=70);
},{passive:false});
app.addEventListener('touchcancel',()=>{pull=null;document.body.classList.remove('pull-ready')});
app.addEventListener('touchend',async e=>{
  document.body.classList.remove('pull-ready');
  const start=pull;pull=null;
  if(!start||view!=='home'||e.changedTouches[0].clientY-start.clientY<70)return;
  if(document.activeElement.matches('input,textarea')||[...app.querySelectorAll('form input')].some(i=>i.value))return flash('Finish your draft before refreshing.');
  flash('Checking for new posts…');
  for(let i=0;polling&&i<20;i++)await new Promise(resolve=>setTimeout(resolve,100));
  const ok=await refresh();
  flash(ok?'Feed up to date':'Could not refresh. Try again.');
},{passive:true});

function slide(direction){
  if(view!=='messages')app.querySelector('#main')?.classList.add('arrive');
  if(!matchMedia('(prefers-reduced-motion: reduce)').matches)
    app.querySelector('#main')?.animate([{transform:'translateX('+Math.sign(direction)*45+'px)',opacity:.45},{transform:'none',opacity:1}],{duration:280,easing:'ease-out'});
}
let startSwipe;
app.addEventListener('touchstart',e=>{
  const t=e.touches[0];
  startSwipe=e.touches.length===1&&t.clientX>24&&t.clientX<innerWidth-24&&
    e.target.closest('main')&&!e.target.closest('form,input,textarea,select,[contenteditable],.filters,.library-tabs')?
    {x:t.clientX,y:t.clientY,time:Date.now()}:null;
},{passive:true});
app.addEventListener('touchend',e=>{
  const s=startSwipe,t=e.changedTouches[0];startSwipe=null;
  if(!s||!data||Date.now()-s.time>750||document.activeElement.matches('input,textarea'))return;
  const dx=s.x-t.clientX;
  if(Math.abs(dx)<70||Math.abs(dx)<2*Math.abs(s.y-t.clientY))return;
  if(view==='messages'&&mobileConversation&&dx>0)return;
  if(e.target.closest('video'))return;
  if(e.target.closest('.calendar-panel'))return app.querySelector(dx>0?'[data-action="next-month"]':'[data-action="prev-month"]').click();
  if(dx<0&&mobileConversation&&view==='messages')return app.querySelector('[data-action="back-messages"]')?.click();
  if(dx<0&&activeAlbum&&view==='photos')return app.querySelector('[data-action="all-albums"]')?.click();
  const links=[...app.querySelectorAll('.nav-link')].filter(link=>link.getClientRects().length);
  if(!links.some(a=>a.classList.contains('active')))return;
  links[links.findIndex(a=>a.classList.contains('active'))+Math.sign(dx)]?.click();
},{passive:true});

const banner=document.getElementById('inbox-banner');
let account,known=new Set(),queue=[],timer,polling=false;
function clearAlerts(){
  account=null;known.clear();queue=[];clearTimeout(timer);banner.replaceChildren();
}
function arrivals(snapshot){
  if(preview)return;
  const first=account!==snapshot.memberId;
  if(first){clearAlerts();account=snapshot.memberId}
  for(const row of snapshot.unread||[]){
    if(known.has(row.item))continue;
    known.add(row.item);
    if(first||!['messages','home'].includes(row.section))continue;
    const dm=row.section==='messages';
    const item=dm?snapshot.conversations[threadKey(row.sender)]?.find(m=>m.id===row.item):snapshot.posts.find(p=>p.id===row.item);
    if(!item)continue;
    const name=snapshot.members.find(p=>p.id===(dm?item.from:row.sender))?.name||'Chapter';
    const room=snapshot.rooms?.find(r=>r.id===row.sender);
    queue.push({row,title:room?'Group · '+room.name+' — '+name:(dm?'Message from ':'New post from ')+name,body:item.title||item.body||'Photo'});
  }
  showBanner();
}
function showBanner(){
  if(banner.childElementCount||!queue.length||document.hidden||document.querySelector('dialog[open]'))return;
  const {row,title,body}=queue.shift();
  banner.innerHTML='<button><strong>'+safe(title)+'</strong><span>'+safe(body.slice(0,120))+'</span></button><button aria-label="Dismiss">×</button>';
  const dismiss=()=>{clearTimeout(timer);banner.replaceChildren();showBanner()};
  timer=setTimeout(dismiss,6500);
  let y;
  banner.ontouchstart=e=>y=e.touches[0].clientY;
  banner.ontouchend=e=>{if(y-e.changedTouches[0].clientY>22)dismiss()};
  banner.lastChild.onclick=dismiss;
  banner.firstChild.onclick=async()=>{
    dismiss();
    try{
      await notebookUI?.save();
      const fresh=await requestApi('state');
      if(!data||fresh.memberId!==account)return;
      if(row.sender.startsWith('room-')&&!fresh.rooms?.some(r=>r.id===row.sender))return;
      if(view==='messages'&&row.section==='messages'&&row.sender===activeContact&&app.querySelector('.message-history')?.getClientRects().length){
        data=fresh;patchChat();const pane=app.querySelector('.message-history');pane.scrollTop=pane.scrollHeight;watchActivity();return;
      }
      await notebookUI?.save();
      data=fresh;view=row.section;query='';postFilter='all';
      mobileConversation=view==='messages';
      if(mobileConversation)activeContact=row.sender;
      history.pushState(null,'','#'+view);render();slide(1);
      window.scrollTo(0,0);
      if(view==='home')[...app.querySelectorAll('[data-post]')].find(el=>el.dataset.post===row.item)?.scrollIntoView({block:'center'});
    }catch(err){showError(err)}
  };
}
document.addEventListener('close',showBanner,true);
async function refresh() {
  if (!data || busy || polling || document.hidden) return;
  polling=true;
  try {
    const previous = data;
    const latest = await requestApi('state');
    if(previous!==data||busy)return;
    if(latest.memberId!==data.memberId||latest.members.find(p=>p.id===latest.memberId)?.group!==currentMember().group){location.reload();return}
    arrivals(latest);
    const editing=[...app.querySelectorAll('video')].some(video=>!video.paused)||document.activeElement.matches('input, textarea, select')||[...app.querySelectorAll('form input,form textarea')].some(el=>el.value!==el.defaultValue);
    const changed=JSON.stringify(latest)!==JSON.stringify(previous);
    if(changed&&view==='messages'&&app.querySelector('.message-history')&&!document.querySelector('dialog[open]')){
      data=latest;patchChat();return true;
    }
    if(changed&&editing&&!notebookUI) {
      data.unread=latest.unread;
      const navEl=app.querySelector('.sidebar nav');
      if(navEl)navEl.innerHTML=nav();
    }
    if ((notebookUI||(!document.querySelector('dialog[open]')&&!editing)) && changed) {
      data = latest;
      activeContact ??= inbox()[0]?.id;
      render();
      if (latest.notifications.some((notice) => !previous.notifications.some((item) => item.id === notice.id))) {
        flash('You have an event reminder.');
      }
    }
    return !editing;
  } catch (error) {
    if (error.status === 401) showError(error);
  } finally {
    polling = false;
  }
}

app.innerHTML = '<main class="auth-layout"><p role="status">Opening chapter hub…</p></main>';
if(!preview && 'serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js?v=icons13',{updateViaCache:'none'}).catch(()=>{});
const ready = loadSession();
intro(ready);
ready.then(() => {
  function afterIntro() {
    let installedGuideSeen=false;
    try { installedGuideSeen=!!localStorage.getItem('chapter-install-guide-v1'); } catch {}
    if(installPlatform() && !installedGuideSeen)showInstallGuide();
    if(!launchedFromAlert)offerAlerts();
  }
  const layer=document.getElementById('intro');
  if(dialog.querySelector('[data-join]'))return;
  if(!layer)return afterIntro();
  const observer=new MutationObserver(()=>{
    if(!layer.isConnected){observer.disconnect();afterIntro();}
  });
  observer.observe(layer.parentNode,{childList:true});
});
setInterval(refresh, 3000);
window.addEventListener('online',refresh);
window.addEventListener('online',reconnectSession);
window.addEventListener('pageshow',reconnectSession);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)reconnectSession()});
window.addEventListener('focus',refresh);
window.addEventListener('resize',watchActivity);
document.addEventListener('visibilitychange',watchActivity);
document.addEventListener('visibilitychange', refresh);
