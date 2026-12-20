import { conversationKey } from './members.js';
import { scheduledEvent } from './schedule.js';

const storageKey = 'middleboro.local.v1';
const sessionKey = storageKey + '.member';

async function verifier(password, salt) {
  const encode = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', encode.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({
    name: 'PBKDF2', salt: encode.encode(salt), iterations: 600000, hash: 'SHA-256'
  }, key, 256);
  return btoa(String.fromCharCode(...new Uint8Array(bits)));
}

function change(state, me, input) {
  const { type, id, body } = input;
  const entry = { id: crypto.randomUUID(), created: new Date().toISOString(), author: me.id, body };
  const post = state.posts.find(item => item.id === id);
  switch (type) {
    case 'profile':
      me.name = input.name;
      break;
    case 'post':
      state.posts.unshift({ ...entry, title: input.title, likes: 0, likedBy: [], comments: [] });
      break;
    case 'comment':
      post.comments.push(entry);
      break;
    case 'like':
      post.likedBy = post.likedBy.filter(value => value !== me.id);
      if (input.liked) post.likedBy.push(me.id);
      break;
    case 'message': {
      const key = conversationKey(me.id, id);
      (state.conversations[key] ??= []).push({ ...entry, from: me.id, to: id });
      break;
    }
    case 'rsvp': {
      let event = state.events.find(item => item.id === id);
      if (!event) {
        event = scheduledEvent(id);
        state.events.push(event);
      }
      event.attendees = event.attendees.filter(value => value !== me.id);
      if (input.going) event.attendees.push(me.id);
      break;
    }
    case 'read-all':
      break;
    default:
      throw new Error('This action requires the chapter server.');
  }
}

export async function browserRequest(path, input) {
  if (path === 'logout') {
    sessionStorage.removeItem(sessionKey);
    return;
  }
  const read = () => JSON.parse(localStorage.getItem(storageKey)) ?? {
    accounts: [], members: [], posts: [], events: [], conversations: {}, notifications: []
  };
  if (path === 'register' || path === 'login') {
    const email = input.email.trim().toLowerCase();
    const existing = read().accounts.find(account => account.email === email);
    const id = existing?.id ?? crypto.randomUUID();
    const hash = await verifier(input.password, id);
    if (path === 'register') {
      if (!input.name || input.password.length < 12) throw new Error('Enter a name and at least 12 password characters.');
      const state = read();
      if (state.accounts.some(account => account.email === email)) throw new Error('That email already has an account. Sign in instead.');
      state.accounts.push({ id, email, hash });
      state.members.push({ id, name: input.name, group: 'DeMolays', office: '' });
      localStorage.setItem(storageKey, JSON.stringify(state));
    } else if (existing?.hash !== hash) {
      throw new Error('Email or password is incorrect.');
    }
    sessionStorage.setItem(sessionKey, id);
    return;
  }
  const state = read();
  const memberId = sessionStorage.getItem(sessionKey);
  const me = state.members.find(person => person.id === memberId);
  if (!me) throw Object.assign(new Error('Sign in to continue.'), { status: 401, localSignup: true });
  if (path === 'change') {
    change(state, me, input);
    localStorage.setItem(storageKey, JSON.stringify(state));
  }
  const { members, posts, events, conversations, notifications } = state;
  return { members, posts, events, conversations, notifications, memberId, localSignup: true };
}
