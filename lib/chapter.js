import { reminderWindow } from './push.js';
import { randomUUID } from 'node:crypto';
import { conversationKey, canModerate, isAdmin } from '../public/members.js';
import { attireOptions, scheduledEvent, chapterInstant } from '../public/schedule.js';
import { memberRole, RequestError, textField } from './accounts.js';
import { transaction } from './database.js';

export function requireAdmin(account) {
  if (!isAdmin(account)) throw new RequestError(403, 'Only chapter admins can do that.');
}

function load(db) {
  return JSON.parse(db.prepare('SELECT state FROM chapter_state WHERE id = 1').get().state);
}

function save(db, state) {
  db.prepare('UPDATE chapter_state SET state = ? WHERE id = 1').run(JSON.stringify(state));
}

function activeMembers(db) {
  return db.prepare('SELECT id, name, member_group AS "group", office, access FROM accounts LEFT JOIN permissions ON account_id = id WHERE password IS NOT NULL ORDER BY name COLLATE NOCASE').all();
}

export function snapshot(db, account) {
  return transaction(db, () => {
    const state = load(db);
    const now = Date.now();
    let changed = false;
    for (const event of state.events) {
      if (!event.attendees.includes(account.id)) continue;
      const lead = reminderWindow(event.start, now);
      if (!lead) continue;
      const id = `${event.id}:${event.start}:${lead}`;
      if (state.notifications.some((notice) => notice.id === id && notice.memberId === account.id)) continue;
      state.notifications.unshift({ id, memberId: account.id, eventId: event.id, title: event.title, lead, created: new Date(now).toISOString(), read: false });
      changed = true;
    }
    if (changed) save(db, state);
    return {
      memberId: account.id,
      members: activeMembers(db).map(person => ({ ...person, bio: state.bios?.[person.id] ?? '' })),
      posts: state.posts,
      events: state.events,
      conversations: Object.fromEntries(Object.entries(state.conversations).filter(([key]) => key.split(':').includes(account.id))),
      notifications: state.notifications.filter((notice) => notice.memberId === account.id)
    };
  });
}

function findEvent(state, id) {
  return state.events.find((event) => event.id === id) ?? scheduledEvent(typeof id === 'string' ? id : '');
}

function updateEvent(state, body) {
  const start = chapterInstant(textField(body.start, 'a start time', 24));
  const end = chapterInstant(textField(body.end, 'an end time', 24));
  if (!start || !end || end <= start) throw new RequestError(400, 'Choose valid Eastern times with the end after the start.');
  const attire = textField(body.attire, 'attire', 30, true);
  const category = body.category;
  if ((attire && !attireOptions.includes(attire)) || !['Meeting', 'Service', 'Social', 'Other'].includes(category)) {
    throw new RequestError(400, 'Choose a valid category and attire.');
  }
  const fields = {
    title: textField(body.title, 'an event name', 80),
    start: start.toISOString(),
    end: end.toISOString(),
    location: textField(body.location, 'a location', 100, true),
    details: textField(body.details, 'event details', 1000, true),
    category,
    attire
  };
  const event = body.id ? findEvent(state, body.id) : { id: randomUUID(), attendees: [], count: 0 };
  if (!event) throw new RequestError(404, 'That event is no longer available.');
  if (event.start && event.start !== fields.start) state.notifications = state.notifications.filter((notice) => notice.eventId !== event.id);
  else state.notifications.filter((notice) => notice.eventId === event.id).forEach((notice) => { notice.title = fields.title; });
  Object.assign(event, fields);
  if (!state.events.includes(event)) state.events.push(event);
}

export function changeChapter(db, account, body) {
  transaction(db, () => {
    if (body.type === 'profile') {
      if (body.bio !== undefined) {
        const state = load(db);
        state.bios ??= {};
        state.bios[account.id] = textField(body.bio, 'a short bio', 160, true);
        save(db, state);
      }
      db.prepare('UPDATE accounts SET name = ? WHERE id = ?').run(textField(body.name, 'your display name', 60), account.id);
      return;
    }
    if (body.type === 'member-role') {
      requireAdmin(account);
      const { group, office } = memberRole(body.group, body.office);
      const members = activeMembers(db);
      if (!members.some((person) => person.id === body.id)) throw new RequestError(404, 'Member not found.');
      const target = members.find(person => person.id === body.id);
      if (body.moderator !== undefined) {
        if (typeof body.moderator !== 'boolean' || target.access === 'owner') {
          throw new RequestError(400, 'Invalid moderator change.');
        }
        if (body.moderator) {
          db.prepare("INSERT OR REPLACE INTO permissions VALUES (?, 'moderator')").run(body.id);
        } else {
          db.prepare("DELETE FROM permissions WHERE account_id = ? AND access = 'moderator'").run(body.id);
        }
      }
      if (!isAdmin({ ...target, group, office }) && !members.some((person) => person.id !== body.id && isAdmin(person))) {
        throw new RequestError(409, 'Keep at least one active chapter admin.');
      }
      db.prepare('UPDATE accounts SET member_group = ?, office = ? WHERE id = ?').run(group, office, body.id);
      return;
    }

    const state = load(db);
    const post = state.posts.find((item) => item.id === body.id);
    const created = new Date().toISOString();
    switch (body.type) {
      case 'post':
        state.posts.push({
          id: randomUUID(), author: account.id, created, likes: 0, likedBy: [], comments: [],
          title: textField(body.title, 'a title', 100, true), body: textField(body.body, 'a post', 2000)
        });
        break;
      case 'edit-post':
      case 'delete-post':
        if (!post) throw new RequestError(404, 'Post not found.');
        if (post.author !== account.id && !(body.type === 'delete-post' && canModerate(account))) throw new RequestError(403, 'Only the author can change this post.');
        if (body.type === 'delete-post') {
          state.posts = state.posts.filter(item => item.id !== post.id);
        } else {
          post.title = textField(body.title, 'a title', 100, true);
          post.body = textField(body.body, 'a post', 2000);
          post.edited = created;
        }
        break;
      case 'pin':
        if (!canModerate(account)) throw new RequestError(403, 'Moderator access required.');
        if (!post) throw new RequestError(404, 'Post not found.');
        post.pinned = body.pinned === true;
        break;
      case 'delete-comment': {
        const comment = post?.comments.find(item => item.id === body.commentId);
        if (!comment) throw new RequestError(404, 'Comment not found.');
        if (comment.author !== account.id && !canModerate(account)) throw new RequestError(403, 'Moderator access required.');
        post.comments = post.comments.filter(item => item.id !== comment.id);
        break;
      }
      case 'comment':
        if (!post) throw new RequestError(404, 'Post not found.');
        post.comments.push({ id: randomUUID(), author: account.id, body: textField(body.body, 'a comment', 500), created });
        break;
      case 'like':
        if (!post) throw new RequestError(404, 'Post not found.');
        post.likedBy = post.likedBy.filter((id) => id !== account.id);
        if (body.liked === true) post.likedBy.push(account.id);
        break;
      case 'message': {
        const recipient = activeMembers(db).find((person) => person.id === body.id && person.id !== account.id);
        if (!recipient) throw new RequestError(404, 'Member not found.');
        const thread = state.conversations[conversationKey(account.id, recipient.id)] ??= [];
        thread.push({ id: randomUUID(), from: account.id, body: textField(body.body, 'a message', 1500), created });
        break;
      }
      case 'event':
        requireAdmin(account);
        updateEvent(state, body);
        break;
      case 'rsvp': {
        const event = findEvent(state, body.id);
        if (!event || Date.parse(event.end) <= Date.now()) throw new RequestError(404, 'That event is unavailable or has ended.');
        if (typeof body.going !== 'boolean') throw new RequestError(400, 'Choose Going or Not going.');
        event.declined = (event.declined ?? []).filter(id => id !== account.id);
        if (!body.going) {
          event.declined.push(account.id);
          state.notifications = state.notifications.filter(n => n.eventId !== event.id || n.memberId !== account.id);
        }
        event.attendees = event.attendees.filter((id) => id !== account.id);
        if (body.going === true) event.attendees.push(account.id);
        if (!state.events.includes(event)) state.events.push(event);
        break;
      }
      case 'notice':
      case 'read-all':
        state.notifications.filter((notice) => notice.memberId === account.id && (body.type === 'read-all' || notice.id === body.id))
          .forEach((notice) => { notice.read = true; });
        break;
      default:
        throw new RequestError(400, 'Unknown chapter action.');
    }
    save(db, state);
  });
}
