import sharp from 'sharp';
import { randomUUID } from 'node:crypto';
import { canReadThread, RequestError, reviewer } from './accounts.js';

export async function prepareAttachments(body) {
  if (body.photos === undefined) return [];
  if (!Array.isArray(body.photos) || body.photos.length>6) throw new RequestError(400,'Choose up to six attachments.');
  const result=[];
  for (const item of body.photos) {
    if(typeof item==='string'&&item.startsWith('video:')){
      const jpeg=Buffer.from(item.slice(6),'base64');
      if(jpeg.length>20*1024*1024||result.some(f=>f.id.startsWith('v-'))||!videoType(jpeg))
        throw new RequestError(400,'Choose one MP4, MOV or WebM video up to 20 MB.');
      result.push({id:'v-'+randomUUID(),jpeg});continue;
    }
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
  const visible=Object.entries(state.conversations).some(([key,messages])=>canReadThread(account,key,state)&&messages.some(m=>m.photos?.includes(id)))||state.posts.some(p=>p.photos?.includes(id)) ||
    state.submissions?.some(s=>(s.author===account.id || (!s.declined && reviewer(account))) && s.fields.photos?.includes(id));
  return visible ? db.prepare('SELECT jpeg FROM post_photos WHERE id=?').get(id)?.jpeg : null;
}

export function prunePhotos(db,state) {
  const referenced=new Set([...state.posts,...Object.values(state.conversations).flat(),...(state.submissions||[]).map(s=>s.fields)].flatMap(item=>item.photos||[]));
  const remove=db.prepare('DELETE FROM post_photos WHERE id=?');
  for(const {id} of db.prepare('SELECT id FROM post_photos').all()) if(!referenced.has(id))remove.run(id);
}

function videoType(bytes) {
  if(bytes.length<32)return '';
  if(bytes.toString('ascii',4,8)==='ftyp'&&bytes.includes('moov')&&bytes.includes('mdat')&&bytes.includes('vide'))
    return bytes.toString('ascii',8,12)==='qt  '?'video/quicktime':'video/mp4';
  if(bytes.readUInt32BE(0)===0x1a45dfa3&&bytes.subarray(0,100).includes('webm')&&bytes.includes('V_'))return 'video/webm';
  return '';
}
export function serveMedia(request,response,id,content){
  const bytes=Buffer.from(content.buffer,content.byteOffset,content.byteLength);
  const video=id.startsWith('v-');
  const type=video?videoType(bytes):'image/jpeg';
  if(!type)throw new RequestError(404,'Media unavailable.');
  const headers={'Cache-Control':'private, no-store','Content-Type':type,'Cross-Origin-Resource-Policy':'same-origin','X-Content-Type-Options':'nosniff'};
  let start=0,end=bytes.length-1,code=200;
  if(video){
    headers['Accept-Ranges']='bytes';
    const range=request.headers.range;
    if(range){
      const m=/^bytes=(\d*)-(\d*)$/.exec(range);
      if(m){
        start=m[1]?Number(m[1]):Math.max(0,bytes.length-Number(m[2]));
        if(m[1]&&m[2])end=Math.min(end,Number(m[2]));
      }
      if(!m||start>end){response.writeHead(416,{'Content-Range':'bytes */'+bytes.length});return response.end()}
      code=206;headers['Content-Range']='bytes '+start+'-'+end+'/'+bytes.length;
    }
  }
  response.writeHead(code,{...headers,'Content-Length':end-start+1});
  response.end(request.method==='HEAD'?undefined:bytes.subarray(start,end+1));
}
