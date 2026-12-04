import { addDueReminders, chapter, store } from './data.js';
import { conversationKey, isAdmin, memberGroups, officeName, offices } from './members.js';
import { attireOptions, calendarDate, calendarKey, chapterInput, chapterInstant, chapterTimeZone, eventsWithMeetings, locations, scheduledEvent } from './schedule.js';

const paths = {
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

let data = store.read();
let view = route();
let selectedDay = calendarDate();
let month = new Date(selectedDay.getFullYear(), selectedDay.getMonth(), 1);
let activeContact = contacts()[0].id;
let mobileConversation = false;
let postFilter = 'all';
let openComments = new Set();
let modal = null;
let toastTimer;

function route() {
  const section = location.hash.slice(1);
  return ['calendar', 'messages', 'members', 'notifications'].includes(section) ? section : 'home';
}

function member(id) {
  return data.members.find((person) => person.id === id) ?? chapter;
}

function currentMember() {
  return member(data.memberId);
}

function contacts() {
  return data.members.filter((person) => person.id !== data.memberId);
}

function threadKey(contact) {
  return conversationKey(data.memberId, contact);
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
  return person.id === 'chapter'
    ? `<span class="avatar chapter-avatar ${size}"><img src="${chapterMark}" alt=""></span>`
    : `<span class="avatar ${person.color} ${size}" aria-hidden="true">${person.initials}</span>`;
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

function nav() {
  const items = [['home', 'Home', 'home'], ['calendar', 'Calendar', 'calendar'], ['messages', 'Messages', 'message'], ['members', 'Members', 'users'], ['notifications', 'Notifications', 'bell']];
  const unread = reminders().filter((notice) => !notice.read).length;
  return items.map(([id, label, glyph]) => `<a href="#${id}" class="nav-link ${view === id ? 'active' : ''}" ${view === id ? 'aria-current="page"' : ''} title="${label}">${icon(glyph, 21)}<span>${label}</span>${id === 'notifications' && unread ? `<small class="nav-count">${unread}</small>` : ''}</a>`).join('');
}

function render() {
  const titles = { home: 'Chapter Hub', calendar: 'Calendar', messages: 'Messages', members: 'Members', notifications: 'Notifications' };
  const content = { home: homePage, calendar: calendarPage, messages: messagesPage, members: membersPage, notifications: notificationsPage };
  const unread = reminders().some((notice) => !notice.read);
  const profile = currentMember();
  app.innerHTML = `
    <aside class="sidebar">
      <a class="brand" href="#home" aria-label="Middleboro DeMolay home">
        <span class="brand-mark"><img src="${chapterMark}" alt=""></span>
        <span><strong>Middleboro</strong><small>DeMolay Chapter</small></span>
      </a>
      <nav aria-label="Main navigation">${nav()}</nav>
      <div class="sidebar-bottom">
        <div class="local-status"><span></span> Local prototype</div>
        <button class="profile" data-action="profile" aria-label="Open your profile">${avatar(profile)}<span><strong>${safe(profile.name)}</strong><small>${officeName(profile) ?? profile.group}</small></span>${icon('down', 14)}</button>
      </div>
    </aside>
    <div class="workspace">
      <header class="topbar">
        <div class="topbar-inner">
          <a href="#home" class="mobile-brand" aria-label="Middleboro DeMolay home"><img src="${chapterMark}" alt=""></a>
          <span class="top-title">${titles[view]}</span>
          <div class="top-actions"><time>${longDate(calendarDate())}</time><a class="icon-button top-bell" href="#notifications" aria-label="Notifications${unread ? ', unread reminders' : ''}">${icon('bell', 19)}${unread ? '<i></i>' : ''}</a><button class="mobile-profile" data-action="profile" aria-label="Open your profile">${avatar(profile)}</button></div>
        </div>
      </header>
      <main class="page" id="main">${content[view]()}</main>
    </div>`;
  if (view === 'messages') {
    const history = app.querySelector('.message-history');
    history.scrollTop = history.scrollHeight;
  }
}

function homePage() {
  const posts = [...data.posts].sort((a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)) || new Date(b.created) - new Date(a.created));
  const visiblePosts = postFilter === 'pinned' ? posts.filter((post) => post.pinned) : posts;
  const events = upcoming().slice(0, 3);
  return `
    <section class="hero" aria-labelledby="home-title">
      <div class="hero-content">
        <div class="location-label"><span></span> MIDDLEBORO, MASSACHUSETTS</div>
        <h1 id="home-title">Welcome back,<br><em>${safe(currentMember().name.split(/\s+/)[0])}.</em></h1>
        <p>Stay connected with your DeMolay chapter.</p>
        <div class="hero-actions">
          <button class="button primary" data-action="new-post">${icon('plus', 19)} New Post</button>
          <a class="button glass" href="#calendar">${icon('calendar', 17)} View Calendar</a>
        </div>
      </div>
    </section>
    <div class="dashboard-grid">
      <section aria-labelledby="feed-heading">
        <div class="section-heading"><h2 id="feed-heading">Chapter Feed</h2>
          <label class="select-pill"><span class="sr-only">Filter posts</span><select id="post-filter"><option value="all" ${postFilter === 'all' ? 'selected' : ''}>Latest</option><option value="pinned" ${postFilter === 'pinned' ? 'selected' : ''}>Pinned</option></select>${icon('down', 14)}</label>
        </div>
        <div class="post-list">${visiblePosts.map(postCard).join('') || '<div class="surface empty">There are no posts here yet.</div>'}</div>
      </section>
      <section aria-labelledby="upcoming-heading">
        <div class="section-heading"><h2 id="upcoming-heading">Upcoming Events</h2><a class="text-link" href="#calendar">View all ${icon('arrow', 15)}</a></div>
        <div class="surface upcoming-card">${events.length ? events.map(eventRow).join('') : '<div class="empty">No upcoming events yet.</div>'}</div>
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
      <header class="post-header">
        ${avatar(author)}
        <div class="byline"><strong>${safe(author.name)}</strong><time datetime="${post.created}">${relativeTime(post.created)}</time></div>
        ${post.pinned ? `<span class="pinned">${icon('pin', 13)} Pinned</span>` : ''}
      </header>
      <div class="post-content">${post.title ? `<h3>${safe(post.title)}</h3>` : ''}<p>${safe(post.body)}</p></div>
      <footer class="post-actions">
        <button class="reaction ${liked ? 'liked' : ''}" data-action="like" data-id="${post.id}" aria-pressed="${liked}" aria-label="Like, ${likeCount} likes">${icon('heart', 18)} ${likeCount}</button>
        <button class="reaction" data-action="comments" data-id="${post.id}" aria-expanded="${expanded}">${icon('message', 18)} ${post.comments.length} <span>${post.comments.length === 1 ? 'comment' : 'comments'}</span></button>
      </footer>
      ${expanded ? `<div class="comments">
        ${post.comments.map((comment) => `<div class="comment">${avatar(member(comment.author), 'small')}<div><strong>${safe(member(comment.author).name)}</strong><p>${safe(comment.body)}</p></div></div>`).join('')}
        <form class="comment-form" data-form="comment" data-id="${post.id}"><input name="body" aria-label="Comment" placeholder="Write a comment…" maxlength="500" required><button class="button primary send-button" aria-label="Send comment">${icon('send')}</button></form>
      </div>` : ''}
    </article>`;
}

function eventRow(event) {
  return `<button class="event-row" data-action="event" data-id="${event.id}">
    <span class="date-tile"><small>${eventFormat(event.start, { month: 'short' })}</small><strong>${eventFormat(event.start, { day: 'numeric' })}</strong></span>
    <span class="event-summary"><strong>${safe(event.title)}</strong><small>${eventFormat(event.start, { weekday: 'short' })} · ${clock(event.start, chapterTimeZone)}${event.location ? ` · ${safe(event.location)}` : ''}</small></span>
    ${attendance(event) ? `<span class="going-indicator" title="Going">${icon('check', 17)}</span>` : icon('chevron', 17)}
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
    <div class="page-heading"><div><h1>Calendar</h1><p>Chapter meetings, activities, and service events · Eastern Time</p></div>${isAdmin(currentMember()) ? `<button class="button primary" data-action="new-event">${icon('plus', 19)} New Event</button>` : ''}</div>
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

function contactRow(person) {
  const last = data.conversations[threadKey(person.id)]?.at(-1);
  return `<button class="contact ${activeContact === person.id ? 'selected' : ''}" data-action="contact" data-id="${person.id}" data-name="${safe(person.name.toLowerCase())}" aria-pressed="${activeContact === person.id}">
    ${avatar(person)}<span class="contact-info"><strong>${safe(person.name)}</strong><small>${last ? safe(last.body) : 'No messages yet'}</small></span>${last ? `<small class="contact-time">${relativeTime(last.created)}</small>` : ''}
  </button>`;
}

function messagesPage() {
  const person = member(activeContact);
  const history = data.conversations[threadKey(activeContact)] ?? [];
  return `
    <div class="page-heading"><div><h1>Messages</h1><p>Direct messages with demo chapter members on this device.</p></div></div>
    <div class="surface messages-layout ${mobileConversation ? 'show-thread' : ''}">
      <section class="contacts" aria-label="Conversations">
        <label class="contact-search">${icon('search', 17)}<input id="contact-search" type="search" placeholder="Search members" aria-label="Search members"></label>
        <div class="contacts-list">${contacts().map(contactRow).join('')}<div id="no-results" class="empty" hidden>No members found.</div></div>
      </section>
      <section class="conversation" aria-label="Chat with ${safe(person.name)}">
        <header class="conversation-header"><button class="icon-button message-back" data-action="back-messages" aria-label="Back to conversations">${icon('back', 18)}</button>${avatar(person)}<strong>${safe(person.name)}</strong></header>
        <div class="message-history">
          ${history.length ? history.map((message) => `<div class="message-item ${message.from === data.memberId ? 'outgoing' : ''}"><p>${safe(message.body)}</p><time datetime="${message.created}">${shortDate(message.created)} · ${clock(message.created)}</time></div>`).join('') : `<div class="empty">Start a conversation with ${safe(person.name)}.</div>`}
        </div>
        <form class="message-form" data-form="message"><input name="body" aria-label="Message" placeholder="Write a message…" maxlength="1500" required autocomplete="off"><button class="button primary send-button" aria-label="Send message">${icon('send', 21)}</button></form>
      </section>
    </div>`;
}

function notificationsPage() {
  return `
    <div class="page-heading"><div><h1>Notifications</h1><p>Reminders for events you’re going to.</p></div>${reminders().some((notice) => !notice.read) ? `<button class="button secondary" data-action="read-all">${icon('check', 18)} Mark all as read</button>` : ''}</div>
    <section class="surface notices" aria-label="Event reminders">
      ${reminders().length ? reminders().map((notice) => `<button class="notice ${notice.read ? '' : 'unread'}" data-action="notice" data-id="${notice.id}"><span class="reminder-icon">${icon('bell', 20)}</span><span><strong>${safe(notice.title)}</strong><small>${notice.lead === 'hour' ? 'Starts within an hour' : 'Starts within a day'} · ${relativeTime(notice.created)}</small></span>${icon('chevron', 18)}</button>`).join('') : `<div class="notification-empty"><span class="reminder-icon">${icon('bell', 25)}</span><h2>You’re all caught up</h2><p>Reminders appear here within 24 hours and again within an hour of events you RSVP to.</p><a class="button secondary" href="#calendar">View Calendar ${icon('arrow', 17)}</a></div>`}
    </section>`;
}

function membersPage() {
  const canManage = isAdmin(currentMember());
  return `
    <div class="page-heading"><div><h1>Members</h1><p>Chapter roles for the local demo profiles.</p></div></div>
    <div class="member-groups">${memberGroups.map((group) => {
      const people = data.members.filter((person) => person.group === group);
      return `<section>
        <div class="section-heading"><h2>${group}</h2></div>
        <div class="surface member-list">${people.map((person) => `<div class="member-row">
          ${avatar(person)}
          <div class="member-description"><strong>${safe(person.name)}${person.id === data.memberId ? ' <small>· You</small>' : ''}</strong>${officeName(person) ? `<small>${officeName(person)}</small>` : ''}</div>
          ${isAdmin(person) ? '<span class="pinned">Admin</span>' : ''}
          ${canManage ? `<button class="icon-button" data-action="member-role" data-id="${person.id}" aria-label="Edit role for ${safe(person.name)}">${icon('edit', 17)}</button>` : ''}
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

function showDialog(title, content, nextModal) {
  const wasOpen = dialog.open;
  if (!wasOpen) dialog.returnFocus = document.activeElement;
  modal = nextModal;
  dialog.innerHTML = `<header class="dialog-heading"><h2 id="dialog-title">${title}</h2><button class="icon-button" data-action="close" aria-label="Close dialog">${icon('close', 19)}</button></header>${content}`;
  if (!wasOpen) dialog.showModal();
  (dialog.querySelector('[autofocus]') ?? dialog.querySelector('[data-action="close"]')).focus();
}

function showProfile() {
  const profile = currentMember();
  showDialog('Your profile', `
    <form class="editor" data-form="profile">
      <label>Display name<input name="name" value="${safe(profile.name)}" maxlength="60" required autofocus></label>
      <footer><button class="button primary">Save Name</button></footer>
    </form>
    <form class="editor switch-profile" data-form="switch-profile">
      <label>Demo profile<select name="member">${data.members.map((person) => option(person.id, `${person.name} · ${officeName(person) ?? person.group}`, profile.id)).join('')}</select></label>
      <p class="form-note">Switch profiles to try different roles on this device.</p>
      <footer><button class="button secondary">Switch Profile</button></footer>
    </form>`, { type: 'profile' });
}

function showRoleForm(person) {
  if (!isAdmin(currentMember()) || person === chapter) return;
  showDialog(`Edit role for ${safe(person.name)}`, `
    <form class="editor" data-form="member-role" data-id="${person.id}">
      <label>Member role<select name="group" autofocus>${optionsFor(memberGroups, person.group)}</select></label>
      <label ${person.group === 'DeMolays' ? '' : 'hidden'}>DeMolay office<select name="office">
        <option value="">No office</option>${offices.map(([id, name]) => option(id, name, person.office)).join('')}
      </select></label>
      <p class="form-note">Advisors, MCs, and SCs can manage the calendar and member roles.</p>
      <footer><button type="button" class="button secondary" data-action="close">Cancel</button><button class="button primary">Save Role</button></footer>
    </form>`, { type: 'member-role' });
}

function showPostForm() {
  showDialog('New Post', `
    <form class="editor" data-form="post">
      <label>Title <small>(optional)</small><input name="title" maxlength="100" placeholder="Give your post a title"></label>
      <label>Post<textarea name="body" maxlength="2000" placeholder="Share an update with your chapter…" required autofocus></textarea></label>
      <footer><button type="button" class="button secondary" data-action="close">Cancel</button><button class="button primary">Publish Post</button></footer>
    </form>`, { type: 'post' });
}

function showEventForm(event) {
  if (!isAdmin(currentMember())) return;
  const day = calendarKey(selectedDay);
  const location = event?.location ?? '';
  const customLocation = location && !locations.includes(location);
  showDialog(event ? 'Edit Event' : 'New Event', `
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
      <footer><button type="button" class="button secondary" data-action="close">Cancel</button><button class="button primary">${event ? 'Save Changes' : 'Create Event'}</button></footer>
    </form>`, { type: 'event-form' });
}

function showEvent(event) {
  if (!event) return;
  const past = new Date(event.end) <= new Date();
  const started = new Date(event.start) <= new Date();
  const label = attendance(event) ? 'Going' : 'Mark as Going';
  showDialog(safe(event.title), `
    <div class="event-details">
      <span class="pinned category">${safe(event.category)}</span>
      <div class="event-detail-line">${icon('calendar', 19)}<span>${eventSpan(event)}</span></div>
      ${event.location ? `<div class="event-detail-line">${icon('location', 19)}<span>${safe(event.location)}</span></div>` : ''}
      ${event.attire ? `<div class="event-detail-line">${icon('shirt', 19)}<span>Attire · ${safe(event.attire)}</span></div>` : ''}
      ${event.recurrence ? `<p class="form-note">${safe(event.recurrence)}</p>` : ''}
      ${event.details ? `<p class="event-description">${safe(event.details)}</p>` : ''}
      <div class="attendance"><strong>${event.count + event.attendees.length} going</strong>${past ? '<span>This event has ended.</span>' : started ? '<span>This event is underway.</span>' : '<span>When you RSVP, reminders appear in Notifications.</span>'}</div>
      <footer>${isAdmin(currentMember()) ? `<button class="button secondary" data-action="edit-event" data-id="${event.id}">${icon('edit', 17)} Edit</button>` : ''}
      ${past ? '' : `<button class="button ${attendance(event) ? 'going' : 'primary'}" data-action="rsvp" data-id="${event.id}" aria-pressed="${attendance(event)}" aria-label="${attendance(event) ? 'Going, click to cancel RSVP' : 'Mark as Going'}">${icon('check', 18)} ${label}</button>`}</footer>
    </div>`, { type: 'event', id: event.id });
}

function flash(message) {
  clearTimeout(toastTimer);
  toast.innerHTML = `<span>${icon('check', 19)} ${safe(message)}</span>`;
  toastTimer = setTimeout(() => { toast.textContent = ''; }, 3200);
}

function checkReminders(announce = true) {
  if (!addDueReminders(data)) return false;
  store.save(data);
  if (announce) flash('You have an event reminder.');
  return true;
}

function update() {
  store.save(data);
  checkReminders();
  render();
}

function displayMonth(date) {
  month = new Date(date.getFullYear(), date.getMonth(), 1);
  selectedDay = date;
  render();
}

window.addEventListener('hashchange', () => {
  const next = route();
  if (next !== view) {
    view = next;
    mobileConversation = false;
    window.scrollTo(0, 0);
  }
  if (dialog.open) dialog.close();
  render();
});

dialog.addEventListener('close', () => {
  if (dialog.open) return;
  modal = null;
  const trigger = dialog.returnFocus;
  if (trigger?.isConnected) trigger.focus();
  else if (trigger?.dataset.action) {
    Array.from(app.querySelectorAll('[data-action]')).find((node) =>
      node.dataset.action === trigger.dataset.action && node.dataset.id === trigger.dataset.id)?.focus();
  }
});

document.addEventListener('click', (event) => {
  if (event.target === dialog) {
    dialog.close();
    return;
  }
  const button = event.target.closest('[data-action]');
  if (!button) return;
  const { action, id } = button.dataset;
  const chapterEvent = eventById(id);
  const post = data.posts.find((item) => item.id === id);

  switch (action) {
    case 'new-post': showPostForm(); break;
    case 'profile': showProfile(); break;
    case 'member-role': showRoleForm(member(id)); break;
    case 'new-event': showEventForm(); break;
    case 'edit-event': showEventForm(chapterEvent); break;
    case 'event': showEvent(chapterEvent); break;
    case 'close': dialog.close(); break;
    case 'rsvp': {
      if (!chapterEvent || new Date(chapterEvent.end) <= new Date()) break;
      const isGoing = !attendance(chapterEvent);
      chapterEvent.attendees = isGoing
        ? [...chapterEvent.attendees, data.memberId]
        : chapterEvent.attendees.filter((memberId) => memberId !== data.memberId);
      if (!data.events.includes(chapterEvent)) data.events.push(chapterEvent);
      update();
      showEvent(chapterEvent);
      dialog.querySelector('[data-action="rsvp"]')?.focus();
      flash(isGoing ? 'RSVP saved.' : 'RSVP removed.');
      break;
    }
    case 'like':
      post.likedBy = post.likedBy.includes(data.memberId)
        ? post.likedBy.filter((memberId) => memberId !== data.memberId)
        : [...post.likedBy, data.memberId];
      update();
      app.querySelector(`[data-action="like"][data-id="${id}"]`)?.focus({ preventScroll: true });
      break;
    case 'comments':
      if (openComments.has(id)) openComments.delete(id);
      else openComments.add(id);
      render();
      (openComments.has(id) ? app.querySelector(`.comment-form[data-id="${id}"] input`) : app.querySelector(`[data-action="comments"][data-id="${id}"]`))?.focus({ preventScroll: true });
      break;
    case 'prev-month':
    case 'next-month':
    case 'today': {
      const offset = action === 'prev-month' ? -1 : 1;
      displayMonth(action === 'today' ? calendarDate() : new Date(month.getFullYear(), month.getMonth() + offset, 1));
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
      render();
      app.querySelector('.message-form input').focus({ preventScroll: true });
      break;
    case 'back-messages':
      mobileConversation = false;
      render();
      app.querySelector('.contact.selected').focus();
      break;
    case 'notice': {
      const notice = reminders().find((item) => item.id === id);
      notice.read = true;
      showEvent(eventById(notice.eventId));
      update();
      break;
    }
    case 'read-all':
      reminders().forEach((notice) => { notice.read = true; });
      update();
      break;
  }
});

document.addEventListener('change', (event) => {
  const field = event.target;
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
  if (event.target.id !== 'post-filter') return;
  postFilter = event.target.value;
  render();
  app.querySelector('#post-filter').focus({ preventScroll: true });
});

document.addEventListener('input', (event) => {
  event.target.setCustomValidity?.('');
  if (event.target.name === 'start') event.target.form.elements.end.setCustomValidity('');
  if (event.target.id !== 'contact-search') return;
  const query = event.target.value.trim().toLowerCase();
  const contacts = [...app.querySelectorAll('.contact')];
  contacts.forEach((contact) => { contact.hidden = !contact.dataset.name.includes(query); });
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
  const id = crypto.randomUUID?.() ?? `local-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const created = new Date().toISOString();
  switch (form.dataset.form) {
    case 'profile': {
      if (!requireText('name')) return;
      const person = currentMember();
      person.name = input('name');
      person.initials = person.name.split(/\s+/).slice(0, 2).map((word) => [...word][0]).join('').toUpperCase();
      dialog.close();
      update();
      flash('Name saved.');
      break;
    }
    case 'switch-profile': {
      const person = member(input('member'));
      if (person === chapter) return;
      data.memberId = person.id;
      activeContact = contacts()[0].id;
      mobileConversation = false;
      dialog.close();
      update();
      break;
    }
    case 'member-role': {
      if (!isAdmin(currentMember())) return;
      const person = member(form.dataset.id);
      const group = input('group');
      const office = group === 'DeMolays' ? input('office') : '';
      if (person === chapter || !memberGroups.includes(group) || (office && !offices.some(([id]) => id === office))) return;
      if (!isAdmin({ group, office }) && !data.members.some((other) => other !== person && isAdmin(other))) {
        flash('Keep at least one admin profile.');
        return;
      }
      Object.assign(person, { group, office });
      dialog.close();
      update();
      flash('Role saved.');
      break;
    }
    case 'post':
      if (!requireText('body')) return;
      data.posts.push({ id, author: data.memberId, title: input('title'), body: input('body'), created, likes: 0, likedBy: [], comments: [] });
      postFilter = 'all';
      dialog.close();
      update();
      flash('Post published.');
      break;
    case 'comment': {
      if (!requireText('body')) return;
      const post = data.posts.find((item) => item.id === form.dataset.id);
      post.comments.push({ id, author: data.memberId, body: input('body'), created });
      update();
      app.querySelector(`.comment-form[data-id="${post.id}"] input`).focus({ preventScroll: true });
      break;
    }
    case 'message': {
      if (!requireText('body')) return;
      const history = data.conversations[threadKey(activeContact)] ??= [];
      history.push({ id, from: data.memberId, body: input('body'), created });
      update();
      app.querySelector('.message-form input').focus({ preventScroll: true });
      break;
    }
    case 'event': {
      if (!isAdmin(currentMember()) || !requireText('title')) return;
      if (input('location') === 'custom' && !requireText('customLocation')) return;
      const start = chapterInstant(input('start'));
      const end = chapterInstant(input('end'));
      if (!start || !end) {
        const field = form.elements[start ? 'end' : 'start'];
        field.setCustomValidity('Choose a valid time in Eastern Time.');
        field.reportValidity();
        return;
      }
      if (end <= start) {
        form.elements.end.setCustomValidity('Choose an end time after the start time.');
        form.elements.end.reportValidity();
        return;
      }
      const location = input('location') === 'custom' ? input('customLocation') : input('location');
      const fields = { title: input('title'), start: start.toISOString(), end: end.toISOString(), location, attire: input('attire'), details: input('details'), category: input('category') };
      const existing = eventById(form.dataset.id);
      if (existing) {
        if (existing.start !== fields.start) data.notifications = data.notifications.filter((notice) => notice.eventId !== existing.id);
        else data.notifications.filter((notice) => notice.eventId === existing.id).forEach((notice) => { notice.title = fields.title; });
        Object.assign(existing, fields);
        if (!data.events.includes(existing)) data.events.push(existing);
      } else {
        data.events.push({ id, ...fields, attendees: [], count: 0 });
      }
      selectedDay = calendarDate(start);
      month = new Date(selectedDay.getFullYear(), selectedDay.getMonth(), 1);
      dialog.close();
      update();
      flash(existing ? 'Event updated.' : 'Event created.');
      break;
    }
  }
});

function refreshReminders() {
  if (!checkReminders()) return;
  if (!document.activeElement.matches('input, textarea, select')) render();
  if (modal?.type === 'event' && dialog.open) showEvent(eventById(modal.id));
}

checkReminders(false);
render();
setInterval(refreshReminders, 30_000);
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) refreshReminders();
});
