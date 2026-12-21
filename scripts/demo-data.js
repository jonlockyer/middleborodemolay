// Only bundled into the public demo. No member API or device push.
import { conversationKey } from "./members.js";
import { chapterInstant, scheduledEvent } from "./schedule.js";
export const chapter = { id: 'chapter', name: 'Middleboro Chapter' };
export const preview = true;
const now = Date.now();
const minutes = offset => new Date(now + offset * 60000).toISOString();
const members = [
  ['alex', 'Alex R.', 'DeMolays', 'I help organize service days.'],
  ['sam', 'Sam K.', 'DeMolays', 'Photography and chapter events.'],
  ['jo', 'Jo M.', 'Advisors', 'Chapter advisor and volunteer.'],
  ['lee', 'Lee T.', 'Parents', 'Helping with meals and supplies.']
].map(([id, name, group, bio]) => ({ id, name, group, bio }));

const state = {
  memberId: 'alex', members,
  posts: [
    { id: 'drive', author: 'jo', title: 'Food drive packing night', pinned: true,
      body: 'We’re sorting pantry donations at the next service night. Please bring a few empty cartons if you have any. We’ll have labels and tape ready.',
      created: minutes(-90), likes: 8, likedBy: ['alex'],
      comments: [{ id: 'boxes', author: 'sam', body: 'I can bring six boxes and a marker set.', created: minutes(-45) }] },
    { id: 'ideas', author: 'alex', title: 'What should we plan for next month?',
      body: 'I’d love to organize a park cleanup followed by a picnic. What other projects would you like us to try?',
      created: minutes(-260), likes: 5, likedBy: [], comments: [
        { id: 'idea', author: 'lee', body: 'The community garden could use a hand too!', created: minutes(-180) }] }
  ],
  events: [{ id: 'packing', title: 'Food drive packing night', category: 'Service',
    start: minutes(1080), end: minutes(1170), location: 'Chapter hall', attire: 'Casual',
    details: 'Sort donations into pantry boxes with the service team.', count: 0, attendees: ['alex','jo','sam'] }],
  notifications: [],
  conversations: {
    'alex:sam': [
      { from: 'sam', body: 'Do we have a poster for the food drive?', created: minutes(-75) },
      { from: 'alex', body: 'Yes! I’ll bring it with the supply list.', created: minutes(-64) }
    ],
    'alex:jo': [{ from: 'jo', body: 'Thanks for organizing the packing team!', created: minutes(-55) }],
    'alex:lee': [{ from: 'lee', body: 'I can help set up the tables.', created: minutes(-25) }]
  }
};

members[0].access = 'owner';
const storageKey = 'middleboro.demo.v1';
let temporary = null;

function applyChange(data, input) {
  const { id, type, body, title } = input;
  const me = data.memberId;
  const entry = { id: crypto.randomUUID(), created: new Date().toISOString(), body };
  const post = data.posts.find(item => item.id === id);
  switch (type) {
    case 'profile':
      Object.assign(data.members.find(person => person.id === me), { name: input.name, bio: input.bio });
      break;
    case 'member-role': {
      const person = data.members.find(item => item.id === id);
      Object.assign(person, { group: input.group, office: input.office });
      if (id !== me) person.access = input.moderator ? 'moderator' : null;
      break;
    }
    case 'post':
      data.posts.unshift({ ...entry, title, author: me, likes: 0, likedBy: [], comments: [] });
      break;
    case 'edit-post':
      Object.assign(post, { title, body, edited: entry.created });
      break;
    case 'delete-post':
      data.posts = data.posts.filter(item => item.id !== id);
      break;
    case 'pin':
      post.pinned = input.pinned;
      break;
    case 'like':
      post.likedBy = post.likedBy.filter(value => value !== me);
      if (input.liked) post.likedBy.push(me);
      break;
    case 'comment':
      post.comments.push({ ...entry, author: me });
      break;
    case 'delete-comment':
      post.comments = post.comments.filter(item => item.id !== input.commentId);
      break;
    case 'message':
      (data.conversations[conversationKey(me, id)] ??= []).push({ ...entry, from: me });
      break;
    case 'event':
    case 'rsvp': {
      const event = id ? data.events.find(item => item.id === id) ?? scheduledEvent(id)
        : { id: entry.id, attendees: [], count: 0 };
      if (!event) throw new Error('Event unavailable. Reload the demo.');
      if (type === 'event') {
        const { category, location, attire, details } = input;
        Object.assign(event, { title, category, location, attire, details,
          start: chapterInstant(input.start).toISOString(), end: chapterInstant(input.end).toISOString() });
      } else {
        event.attendees = event.attendees.filter(value => value !== me);
        event.declined = (event.declined ?? []).filter(value => value !== me);
        (input.going ? event.attendees : event.declined).push(me);
      }
      if (!data.events.includes(event)) data.events.push(event);
      break;
    }
    case 'notice':
    case 'read-all':
      for (const notice of data.notifications) {
        if (type === 'read-all' || notice.id === id) notice.read = true;
      }
      break;
    default:
      throw new Error('This action needs a real chapter account.');
  }
}

function updateReminders(data) {
  const notices = [];
  for (const event of data.events) {
    const remaining = Date.parse(event.start) - Date.now();
    if (!event.attendees.includes(data.memberId) || remaining <= 0 || remaining > 86400000) continue;
    const lead = remaining <= 900000 ? 'soon' : remaining <= 3600000 ? 'hour' : 'day';
    const id = [event.id, event.start, lead].join(':');
    const previous = data.notifications.find(item => item.id === id);
    notices.push({ id, lead, memberId: data.memberId, eventId: event.id, title: event.title,
      created: previous?.created ?? new Date().toISOString(), read: previous?.read ?? false });
  }
  data.notifications = notices;
}

export async function requestApi(path, input) {
  if (path === 'reset') {
    temporary = null;
    try { localStorage.removeItem(storageKey); } catch { /* Session-only demo. */ }
    return;
  }
  if (path !== 'state' && path !== 'change') throw new Error('Unavailable in this demo.');
  let raw = temporary;
  try { raw ??= localStorage.getItem(storageKey); } catch { /* Storage disabled. */ }
  const data = raw ? JSON.parse(raw) : structuredClone(state);
  if (path === 'change') applyChange(data, input);
  updateReminders(data);
  const next = JSON.stringify(data);
  try {
    if (next !== raw || temporary) localStorage.setItem(storageKey, next);
    temporary = null;
  } catch {
    temporary = next;
    data.temporary = true;
  }
  return data;
}
