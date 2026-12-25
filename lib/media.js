import sharp from 'sharp';
import { randomUUID } from 'node:crypto';
import { RequestError, reviewer } from './accounts.js';

export async function prepareAttachments(body) {
  if (body.photos === undefined) return [];
  if (!Array.isArray(body.photos) || body.photos.length>6) throw new RequestError(400,'Choose up to six photos.');
  const result=[];
  for (const item of body.photos) {
    if (typeof item!=='string'||item.length>1_000_000||!item.startsWith('/9j/')) throw new RequestError(400,'Invalid photo.');
    try {
      const jpeg=await sharp(Buffer.from(item,'base64'),{limitInputPixels:5_000_000})
        .rotate().resize(1600,1600,{fit:'inside',withoutEnlargement:true}).jpeg({quality:82}).toBuffer();
      result.push({id:randomUUID(),jpeg});
    } catch { throw new RequestError(400,'Could not process that photo.'); }
  }
  return result;
}

export function storePhotos(db,photos) {
  const put=db.prepare('INSERT INTO post_photos VALUES (?,?)');
  for(const {id,jpeg} of photos) put.run(id,jpeg);
  return photos.map(p=>p.id);
}

export function visiblePhoto(db,account,id) {
  const state=JSON.parse(db.prepare('SELECT state FROM chapter_state WHERE id=1').get().state);
  const visible=state.posts.some(p=>p.photos?.includes(id)) ||
    state.submissions?.some(s=>(s.author===account.id || (!s.declined && reviewer(account))) && s.fields.photos?.includes(id));
  return visible ? db.prepare('SELECT jpeg FROM post_photos WHERE id=?').get(id)?.jpeg : null;
}

export function prunePhotos(db,state) {
  const referenced=new Set([...state.posts,...(state.submissions||[]).map(s=>s.fields)].flatMap(item=>item.photos||[]));
  const remove=db.prepare('DELETE FROM post_photos WHERE id=?');
  for(const {id} of db.prepare('SELECT id FROM post_photos').all()) if(!referenced.has(id))remove.run(id);
}
