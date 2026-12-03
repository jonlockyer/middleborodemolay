const key = 'middleboro-chapter-v1';

function dateFromNow(days, hours, minutes = 0) {
  const date = new Date();
  date.setDate(date.getDate() + days);
  date.setHours(hours, minutes, 0, 0);
  return date.toISOString();
}

export const members = [
  { id: 'cam', name: 'Cameron Hill', initials: 'CH', color: 'purple' },
  { id: 'jordan', name: 'Jordan Lee', initials: 'JL', color: 'green' },
  { id: 'matt', name: 'Matthew Reed', initials: 'MR', color: 'blue' }
];

export const self = { id: 'me', name: 'Alex Morgan', initials: 'AM', color: 'orange' };
export const chapter = { id: 'chapter', name: 'Middleboro Chapter' };

function initialData() {
  const now = Date.now();
  const hoursAgo = (hours) => new Date(now - hours * 3_600_000).toISOString();
  return {
    posts: [
      { id: 'welcome', author: 'chapter', created: hoursAgo(2), pinned: true,
        title: 'Welcome to the chapter hub!',
        body: 'Here’s our new home for everything Middleboro DeMolay. Check in for chapter updates, RSVP to upcoming meetings and events, and stay in touch between meetings.',
        likes: 8, liked: false, comments: [
          { id: 'welcome-c1', author: 'jordan', body: 'Excited to have everything in one place!', created: hoursAgo(1) },
          { id: 'welcome-c2', author: 'cam', body: 'See everyone at the next meeting!', created: hoursAgo(1) }
        ] },
      { id: 'volunteers', author: 'cam', created: hoursAgo(27), title: 'Help with the winter food drive',
        body: 'We’re putting together a team to sort donations at the food pantry. If you can help, mark yourself Going on the calendar so we can plan ahead.',
        likes: 4, liked: false, comments: [] }
    ],
    events: [
      { id: 'meeting', title: 'Stated Chapter Meeting', category: 'Meeting', location: 'Middleboro Masonic Lodge',
        start: dateFromNow(4, 19), end: dateFromNow(4, 20, 30), details: 'Our regular chapter meeting. We’ll go over upcoming events and plans for the month.', count: 6, going: false },
      { id: 'drive', title: 'Winter Food Drive', category: 'Service', location: 'Middleboro Food Pantry',
        start: dateFromNow(7, 10), end: dateFromNow(7, 12), details: 'Help sort and organize donations for our community.', count: 4, going: false },
      { id: 'game', title: 'Chapter Game Night', category: 'Social', location: 'Middleboro Masonic Lodge',
        start: dateFromNow(12, 18, 30), end: dateFromNow(12, 21), details: 'Bring your favorite board game and join us for a relaxed chapter hangout.', count: 8, going: false }
    ],
    conversations: {
      cam: [{ id: 'cam-1', from: 'cam', body: 'Hey Alex! Are you coming to the next chapter meeting?', created: hoursAgo(1) }],
      jordan: [{ id: 'jordan-1', from: 'jordan', body: 'I added the food drive to the calendar. See you there!', created: hoursAgo(6) }],
      matt: []
    },
    notifications: []
  };
}

export const store = {
  read() {
    const saved = localStorage.getItem(key);
    if (saved) return JSON.parse(saved);
    const state = initialData();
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
    if (!event.going) continue;
    const starts = new Date(event.start).getTime();
    const remaining = starts - now;
    if (remaining <= 0 || remaining > 86_400_000) continue;
    const lead = remaining <= 3_600_000 ? 'hour' : 'day';
    const id = `${event.id}:${event.start}:${lead}`;
    if (state.notifications.some((notice) => notice.id === id)) continue;
    state.notifications.unshift({ id, eventId: event.id, title: event.title, lead, created: new Date(now).toISOString(), read: false });
    changed = true;
  }
  return changed;
}
