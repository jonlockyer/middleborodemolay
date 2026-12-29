import {hasArchivePhoto} from './services.js';
import {storePhotos,prunePhotos} from './media.js';
import { encodePhoto } from './photo.js';
import { exportWindow } from '../public/export.js';
import { reminderWindow } from './push.js';
import { randomUUID } from 'node:crypto';
import { conversationKey, canModerate, isAdmin } from '../public/members.js';
import { attireOptions, scheduledEvent, chapterInstant } from '../public/schedule.js';
import { roomId,canReadThread,fullName, reviewer, memberRole, RequestError, textField } from './accounts.js';
import { transaction } from './database.js';

export function requireAdmin(account) {
  if (!isAdmin(account)) throw new RequestError(403, 'Only chapter admins can do that.');
}

export function deleteMember(db,account,successor) {
  return transaction(db,()=>{
    const id=account.id;
    const members=activeMembers(db);
    if(!members.some(p=>p.id===id))throw new RequestError(401,'Session expired.');
    if(account.access==='owner'&&!members.some(p=>p.id!==id&&p.access==='owner')){
      if(!members.some(p=>p.id===successor&&p.id!==id&&p.group==='Advisors'))
        throw new RequestError(409,'Select an active advisor to take ownership first.');
      db.prepare("INSERT OR REPLACE INTO permissions VALUES (?, 'owner')").run(successor);
    }
    const state=load(db);
    for(const room of state.rooms||[])if(room.ids.includes(id))leaveCustom(db,state,room,id);
    for(const key of Object.keys(state.leftRooms||{}))state.leftRooms[key]=state.leftRooms[key].filter(x=>x!==id);
    delete state.bios?.[id];delete state.profiles?.[id];
    const removed=new Set(state.posts.filter(p=>p.author===id).map(p=>p.id));
    state.posts=state.posts.filter(p=>!removed.has(p.id));
    for(const p of state.posts){
      p.comments=p.comments.filter(c=>c.author!==id);
      p.likedBy=p.likedBy.filter(x=>x!==id);
    }
    state.submissions=(state.submissions||[]).filter(s=>s.author!==id&&!removed.has(s.postId));
    for(const [key,thread] of Object.entries(state.conversations)){
      if(key.split(':').includes(id))delete state.conversations[key];
      else state.conversations[key]=thread.filter(m=>{
        if(m.from!==id)return true;
        removed.add(m.id);return false;
      });
    }
    for(const event of state.events){
      event.attendees=event.attendees.filter(x=>x!==id);
      event.declined=(event.declined||[]).filter(x=>x!==id);
    }
    state.notifications=state.notifications.filter(n=>n.memberId!==id);
    db.prepare('DELETE FROM unread_activity WHERE sender=?').run(id);
    const remove=db.prepare('DELETE FROM unread_activity WHERE item=?');
    for(const item of removed)remove.run(item);
    db.prepare('DELETE FROM accounts WHERE id=?').run(id);
    prunePhotos(db,state);save(db,state);
  });
}

function load(db) {
  return JSON.parse(db.prepare('SELECT state FROM chapter_state WHERE id = 1').get().state);
}

function save(db, state) {
  db.prepare('UPDATE chapter_state SET state = ? WHERE id = 1').run(JSON.stringify(state));
}

function activeMembers(db) {
  return db.prepare('SELECT id, name, member_group AS "group", office, access, (SELECT version FROM profile_photos WHERE account_id = accounts.id) AS photo FROM accounts LEFT JOIN permissions ON account_id = id WHERE password IS NOT NULL ORDER BY name COLLATE NOCASE').all();
}

function roomsFor(db,state,account,members=activeMembers(db)){
  const rooms=(state.rooms||[]).filter(r=>r.ids.includes(account.id));
  const id=roomId(account.group);
  if(id&&canReadThread(account,id,state)){
    rooms.unshift({id,name:account.group==='DeMolays'?'DeMolay GC':'Advisors chat',official:true,
      ids:members.filter(p=>p.group===account.group&&canReadThread(p,id,state)).map(p=>p.id)});
  }
  const icon=db.prepare('SELECT version FROM room_icons WHERE room=?');
  return rooms.map(r=>({...r,room:true,photo:icon.get(r.id)?.version??null,
    canEdit:r.official?isAdmin(account):r.ids[0]===account.id}));
}
function leaveCustom(db,state,room,id){
  room.ids=room.ids.filter(other=>other!==id);
  if(room.ids.length)return;
  state.rooms=state.rooms.filter(r=>r.id!==room.id);
  delete state.conversations[room.id];
  db.prepare('DELETE FROM room_icons WHERE room=?').run(room.id);
  prunePhotos(db,state);
}
export function readIcon(db,account,version){
  const profile=db.prepare('SELECT png FROM profile_photos WHERE version=?').get(version);
  if(profile)return profile;
  const icon=db.prepare('SELECT room,png FROM room_icons WHERE version=?').get(version);
  if(icon&&canReadThread(account,icon.room,load(db)))return icon;
}
function updateRoom(db,account,body){
  const state=load(db);
  if(body.type==='create-room'){
    const name=textField(body.name,'a group name',50);
    if(!Array.isArray(body.members))throw new RequestError(400,'Select group members.');
    const others=new Set(activeMembers(db).map(p=>p.id));
    others.delete(account.id);
    if(!body.members.length||!body.members.every(id=>others.has(id)))throw new RequestError(400,'Choose at least one other chapter member.');
    const id='room-'+randomUUID();
    (state.rooms??=[]).push({id,name,ids:[account.id,...new Set(body.members)]});
    save(db,state);
    return {createdRoom:id};
  }
  if(body.type==='rejoin-room'){
    const id=roomId(account.group);
    if(!id||body.id!==id)throw new RequestError(403,'This group is unavailable.');
    if(state.leftRooms?.[id])state.leftRooms[id]=state.leftRooms[id].filter(x=>x!==account.id);
    save(db,state);return;
  }
  const room=roomsFor(db,state,account).find(r=>r.id===body.id);
  if(!room)throw new RequestError(403,'You are not in this group.');
  if(body.type==='leave-room'){
    if(room.official){
      state.leftRooms??={};
      (state.leftRooms[room.id]??=[]).push(account.id);
    }else leaveCustom(db,state,state.rooms.find(r=>r.id===room.id),account.id);
    db.prepare('DELETE FROM unread_activity WHERE recipient=? AND sender=?').run(account.id,room.id);
    save(db,state);return;
  }
  if(!room.canEdit)throw new RequestError(403,'Only the group manager can change this icon.');
  if(body.photo===null)db.prepare('DELETE FROM room_icons WHERE room=?').run(room.id);
  else db.prepare('INSERT OR REPLACE INTO room_icons VALUES (?,?,?)').run(room.id,randomUUID(),encodePhoto(body.photo));
}


function announce(db, section, item, sender, publisher=sender) {
  db.prepare(`INSERT OR IGNORE INTO unread_activity(recipient,item,section,sender)
    SELECT id,?,?,? FROM accounts WHERE password IS NOT NULL AND id NOT IN (?,?)`)
    .run(item.id,section,sender,sender,publisher);
}

export function markSeen(db,account,ids) {
  if(!Array.isArray(ids)||ids.length>250||ids.some(id=>typeof id!=='string'||id.length>100))
    throw new RequestError(400,'Invalid activity list.');
  transaction(db,()=>{
    const remove=db.prepare('DELETE FROM unread_activity WHERE recipient=? AND item=?');
    for(const id of ids)remove.run(account.id,id);
  });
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
    const upcoming = new Set(state.events.filter(e=>Date.parse(e.end)>now).map(e=>e.id));
    const members=activeMembers(db);
    const rooms=roomsFor(db,state,account,members);
    const unread=db.prepare('SELECT item,section,sender FROM unread_activity WHERE recipient=? ORDER BY rowid')
      .all(account.id).filter(row=>(!row.sender.startsWith('room-')||rooms.some(r=>r.id===row.sender))&&(row.section!=='calendar'||upcoming.has(row.item)));
    return {
      memberId: account.id, unread,
      rooms,roomIcon:rooms.find(r=>r.official)?.photo??null,
      exported: db.prepare('SELECT event_id FROM calendar_exports WHERE account_id = ?').all(account.id).map(row=>row.event_id),
      members: members.map(person => ({ ...person,...state.profiles?.[person.id], bio: state.bios?.[person.id] ?? '' })),
      submissions: (state.submissions ?? []).filter(s => s.author === account.id || (!s.declined && reviewer(account))),
      posts: state.posts,
      events: state.events,
      conversations: Object.fromEntries(Object.entries(state.conversations).filter(([key]) => canReadThread(account,key,state))),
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

export function changeChapter(db, account, body, attachments=[]) {
  return transaction(db, () => {
    let message,delivery;
    if (body.type === 'calendar-export') {
      const valid = new Set(exportWindow(load(db).events).map(e=>e.id));
      if (!Array.isArray(body.ids) || !body.ids.length || body.ids.some(id=>!valid.has(id))) {
        throw new RequestError(400, 'Calendar changed. Refresh and try again.');
      }
      const record = db.prepare('INSERT OR IGNORE INTO calendar_exports VALUES (?, ?)');
      for (const id of new Set(body.ids)) record.run(account.id,id);
      return;
    }
    if(['room-icon','create-room','leave-room','rejoin-room'].includes(body.type))return updateRoom(db,account,body);
    if (body.type === 'profile') {
      if (body.photo === null) db.prepare('DELETE FROM profile_photos WHERE account_id = ?').run(account.id);
      else if (body.photo !== undefined) {
        db.prepare('INSERT OR REPLACE INTO profile_photos VALUES (?, ?, ?)').run(account.id,randomUUID(),encodePhoto(body.photo));
      }
      if (body.bio !== undefined) {
        const state = load(db);
        state.bios ??= {};
        if(body.phone!==undefined){
          const phone=textField(body.phone,'a phone number',24,true);
          if(phone&&(!/^\+?[0-9 ().-]+$/.test(phone)||!/^\d{7,15}$/.test(phone.replace(/\D/g,''))))throw new RequestError(400,'Enter a valid phone number.');
          state.profiles??={};
          state.profiles[account.id]={phone,interests:textField(body.interests,'interests',120,true),year:textField(body.year,'a year',4,true)};
          if(state.profiles[account.id].year&&!/^\d{4}$/.test(state.profiles[account.id].year))throw new RequestError(400,'Use a four-digit year.');
        }
        state.bios[account.id] = textField(body.bio, 'a short bio', 160, true);
        save(db, state);
      }
      db.prepare('UPDATE accounts SET name = ? WHERE id = ?').run(fullName(body.name), account.id);
      return;
    }
    if (body.type === 'member-role') {
      requireAdmin(account);
      const { group, office } = memberRole(body.group, body.office);
      const members = activeMembers(db);
      if (!members.some((person) => person.id === body.id)) throw new RequestError(404, 'Member not found.');
      const target = members.find(person => person.id === body.id);
      if((office==='MC'||target.office==='MC') && office!==target.office && !reviewer(account))
        throw new RequestError(403,'Only owners or advisors can change the MC appointment.');
      if (!reviewer(account) && (group === 'Advisors' || target.group === 'Advisors' || target.access === 'owner')) throw new RequestError(403, 'Only the owner or advisors can manage reviewers.');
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
      if(target.group!==group)db.prepare("DELETE FROM unread_activity WHERE recipient=? AND sender=?").run(body.id,roomId(target.group));
      db.prepare('UPDATE accounts SET member_group = ?, office = ? WHERE id = ?').run(group, office, body.id);
      return;
    }

    const state = load(db);
    const post = state.posts.find((item) => item.id === body.id);
    const tagId=body.eventId===undefined&&body.type==='edit-post'?post?.eventId:body.eventId;
    const tag=typeof tagId==='string'&&tagId?findEvent(state,tagId):null;
    if(tagId&&!tag&&['post','edit-post','message'].includes(body.type))
      throw new RequestError(400,'Choose an event on the chapter calendar.');
    const created = new Date().toISOString();
    const queue = state.submissions ??= [];
    const submit = (kind, fields, postId) => {
      if (postId) state.submissions = state.submissions.filter(s => s.postId !== postId);
      state.submissions.push({id: randomUUID(), kind, author: account.id, created, fields, postId});
    };
    switch (body.type) {
      case 'approve':
      case 'decline':
      case 'withdraw': {
        const item = queue.find(s => s.id === body.id);
        if (!item) throw new RequestError(404, 'This submission has already been handled.');
        if (body.type === 'withdraw') {
          if (item.author !== account.id) throw new RequestError(403, 'Only the author can withdraw this.');
        } else {
          if (!reviewer(account) || account.id === item.author || item.declined) throw new RequestError(403, 'An independent owner or advisor must review this.');
          if (body.type === 'decline') { item.declined = true; break; }
          if (!item.postId) announce(db,item.kind==='event'?'calendar':'home',item.fields,item.author,account.id);
          if (item.kind === 'event') state.events.push(item.fields);
          else if (item.postId) {
            const original = state.posts.find(p => p.id === item.postId && p.author === item.author);
            if (!original) throw new RequestError(404, 'Original post no longer exists.');
            Object.assign(original, item.fields, {edited: created});
          } else state.posts.push({...item.fields, created});
        }
        state.submissions = queue.filter(s => s !== item);
        break;
      }
      case 'post': {
        const draft = {
          id: randomUUID(), author: account.id, created, likes: 0, likedBy: [], comments: [],
          eventId:tag?.id??null, photos:storePhotos(db,attachments), title: textField(body.title, 'a title', 100, true), body: textField(body.body, 'a post', 2000, !!tag||attachments.length>0)
        };
        if (reviewer(account)) {
          state.posts.push(draft);
          announce(db,'home',draft,account.id);
        }
        else submit('post', draft);
        break;
      }
      case 'edit-post':
      case 'delete-post':
        if (!post) throw new RequestError(404, 'Post not found.');
        if (post.author !== account.id && !(body.type === 'delete-post' && canModerate(account))) throw new RequestError(403, 'Only the author can change this post.');
        if (body.type === 'delete-post') {
          state.submissions = queue.filter(s => s.postId !== post.id);
          db.prepare('DELETE FROM unread_activity WHERE item=?').run(post.id);
          state.posts = state.posts.filter(item => item.id !== post.id);
        } else {
          const keep=body.keepPhotos ?? post.photos ?? [];
          if(!Array.isArray(keep) || !keep.every(id=>post.photos?.includes(id)) || keep.length+attachments.length>6)
            throw new RequestError(400,'Check the attachments.');
          const photos=[...new Set(keep),...storePhotos(db,attachments)];
          if(photos.filter(id=>id.startsWith('v-')).length>1)throw new RequestError(400,'Choose only one video.');
          const fields = {eventId:tag?.id??null,photos,title: textField(body.title, 'a title', 100, true), body: textField(body.body, 'a post', 2000,!!tag||photos.length>0)};
          if (!reviewer(account)) submit('edit', fields, post.id);
          else {
            state.submissions = queue.filter(s => s.postId !== post.id);
            Object.assign(post, fields, {edited: created});
          }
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
      case 'edit-message':
      case 'unsend-message': {
        const key=body.thread;
        if(typeof key!=='string'||!canReadThread(account,key,state))throw new RequestError(403,'Conversation unavailable.');
        const thread=state.conversations[key];
        const index=Array.isArray(thread)?thread.findIndex(m=>m.id===body.id):-1;
        if(index<0||thread[index].unsent)throw new RequestError(404,'Message unavailable.');
        const entry=thread[index];
        if(entry.from!==account.id)throw new RequestError(403,'Only the sender can change this message.');
        if(body.type==='unsend-message'){
          thread[index]={id:entry.id,from:entry.from,created:entry.created,unsent:created,body:'Message unsent'};
          db.prepare('DELETE FROM unread_activity WHERE item=?').run(entry.id);
          prunePhotos(db,state);
        }else{
          const text=textField(body.body,'a message',1500);
          if(text!==entry.body){
            entry.originalBody??=entry.body;
            entry.body=text;
            entry.edited=created;
          }
        }
        break;
      }
      case 'message': {
        const room=roomsFor(db,state,account).find(r=>r.id===body.id);
        const recipient = room?null:activeMembers(db).find((person) => person.id === body.id && person.id !== account.id);
        if (!room&&!recipient) throw new RequestError(404, 'Member not found.');
        const thread = state.conversations[room?room.id:conversationKey(account.id, recipient.id)] ??= [];
        message = { id: randomUUID(), from: account.id, body: body.photoRef!==undefined?'Shared a photo':(textField(body.body, 'a message', 1500,!!tag||attachments.length>0)||(tag?'Shared event · '+tag.title:attachments.some(f=>f.id.startsWith('v-'))?'Shared a video':'Shared a photo')), created };
        if(tag)message.eventId=tag.id;
        if(attachments.length)message.photos=storePhotos(db,attachments);
        if(body.photoRef!==undefined) {
          const ref=body.photoRef;
          if(typeof ref?.id!=='string'||ref.id.length>64||
            !(ref.source==='archive' && hasArchivePhoto(ref.id) ||
              ref.source==='post' && state.posts.some(p=>p.photos?.includes(ref.id))))
            throw new RequestError(400,'Only published photos can be shared.');
          message.photoRef={source:ref.source,id:ref.id};
          message.body='Shared a photo';
        }
        thread.push(message);
        const recipients=room?room.ids.filter(id=>id!==account.id):[recipient.id];
        const mark=db.prepare('INSERT INTO unread_activity VALUES (?,?,?,?)');
        for(const id of recipients)mark.run(id,message.id,'messages',room?room.id:account.id);
        if(room)delivery={...message,roomName:room.name,recipients};
        break;
      }
      case 'event':
        if (reviewer(account)) {
          updateEvent(state,body);
          if(!body.id)announce(db,'calendar',state.events.at(-1),account.id);
        }
        else {
          if (body.id) throw new RequestError(403, 'Only the owner or advisors can edit scheduled events.');
          const draft = {events: [], notifications: []};
          updateEvent(draft, body);
          submit('event', draft.events[0]);
        }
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
    if (['approve','withdraw','delete-post','edit-post'].includes(body.type)) prunePhotos(db,state);
    save(db, state);
    return delivery??message;
  });
}
