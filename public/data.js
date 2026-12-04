import { conversationKey, demoMembers } from './members.js';
import { calendarDate, calendarKey, chapterInstant, locations } from './schedule.js';

const key = 'middleboro-chapter-v1';

function dateFromNow(days, hours, minutes = 0) {
  const day = calendarDate();
  day.setDate(day.getDate() + days);
  const time = [hours, minutes].map((part) => String(part).padStart(2, '0')).join(':');
  return chapterInstant(calendarKey(day) + 'T' + time).toISOString();
}

export const chapter = { id: 'chapter', name: 'Middleboro Chapter' };

function initialData() {
  const now = Date.now();
  const hoursAgo = (hours) => new Date(now - hours * 3_600_000).toISOString();
  return {
    memberId: 'me',
    members: demoMembers.map((member) => ({ ...member })),
    posts: [
      { id: 'welcome', author: 'chapter', created: hoursAgo(2), pinned: true,
        title: 'Welcome to the chapter hub!',
        body: 'Here’s our new home for everything Middleboro DeMolay. Check in for chapter updates, RSVP to upcoming meetings and events, and stay in touch between meetings.',
        likes: 8, likedBy: [], comments: [
          { id: 'welcome-c1', author: 'jordan', body: 'Excited to have everything in one place!', created: hoursAgo(1) },
          { id: 'welcome-c2', author: 'cam', body: 'See everyone at the next meeting!', created: hoursAgo(1) }
        ] },
      { id: 'volunteers', author: 'cam', created: hoursAgo(27), title: 'Help with the winter food drive',
        body: 'We’re putting together a team to sort donations at the food pantry. If you can help, mark yourself Going on the calendar so we can plan ahead.',
        likes: 4, likedBy: [], comments: [] }
    ],
    events: [
      { id: 'drive', title: 'Winter Food Drive', category: 'Service', location: 'Middleboro Food Pantry',
        start: dateFromNow(7, 10), end: dateFromNow(7, 12), details: 'Help sort and organize donations for our community.', count: 4, attendees: [] },
      { id: 'game', title: 'Chapter Game Night', category: 'Social', location: locations[0],
        start: dateFromNow(12, 18, 30), end: dateFromNow(12, 21), details: 'Bring your favorite board game and join us for a relaxed chapter hangout.', count: 8, attendees: [] }
    ],
    conversations: {
      [conversationKey('me', 'cam')]: [{ id: 'cam-1', from: 'cam', body: 'Hey Alex! Are you coming to the next chapter meeting?', created: hoursAgo(1) }],
      [conversationKey('me', 'jordan')]: [{ id: 'jordan-1', from: 'jordan', body: 'I added the food drive to the calendar. See you there!', created: hoursAgo(6) }],
    },
    notifications: []
  };
}

export const store = {
  read() {
    const saved = localStorage.getItem(key);
    const state = saved ? JSON.parse(saved) : initialData();
    if (saved && state.members) return state;
    if (saved) {
      state.memberId = 'me';
      state.members = demoMembers.map((member) => ({ ...member }));
      state.posts = state.posts.map(({ liked, ...post }) => ({ ...post, likes: post.likes - Number(Boolean(liked)), likedBy: liked ? ['me'] : [] }));
      state.events = state.events.map(({ going, ...event }) => ({ ...event, attendees: going ? ['me'] : [] }));
      state.conversations = Object.fromEntries(Object.entries(state.conversations).map(([id, messages]) => [conversationKey('me', id), messages]));
      state.notifications = state.notifications.map((notice) => ({ ...notice, memberId: 'me' }));
    }
    this.save(state);
    return state;
  },
  save(state) {
    localStorage.setItem(key, JSON.stringify(state));
  }
};

export function addDueReminders(state, now = Date.now()) {
  let changed = false;
  for (const event of state.events) {
    if (!event.attendees.includes(state.memberId)) continue;
    const starts = new Date(event.start).getTime();
    const remaining = starts - now;
    if (remaining <= 0 || remaining > 86_400_000) continue;
    const lead = remaining <= 3_600_000 ? 'hour' : 'day';
    const id = `${event.id}:${event.start}:${lead}`;
    if (state.notifications.some((notice) => notice.id === id && notice.memberId === state.memberId)) continue;
    state.notifications.unshift({ id, memberId: state.memberId, eventId: event.id, title: event.title, lead, created: new Date(now).toISOString(), read: false });
    changed = true;
  }
  return changed;
}
