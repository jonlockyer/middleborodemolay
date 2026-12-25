import { crc32, deflateSync } from 'node:zlib';
import { RequestError } from './accounts.js';

function chunk(type, data) {
  const result = Buffer.alloc(data.length+12);
  result.writeUInt32BE(data.length);
  result.write(type,4);
  data.copy(result,8);
  result.writeUInt32BE(crc32(result.subarray(4,-4)),result.length-4);
  return result;
}

// Accept only fixed-size RGB pixels. No metadata, file names or embedded code.
export function encodePhoto(input) {
  const size=160, stride=size*3;
  if (typeof input !== 'string' || input.length !== 102400 || /[^a-zA-Z0-9+/]/.test(input))
    throw new RequestError(400,'Choose a valid photo.');
  const rgb=Buffer.from(input,'base64');
  const header=Buffer.alloc(13);
  header.writeUInt32BE(size,0);
  header.writeUInt32BE(size,4);
  header[8]=8;
  header[9]=2;
  const pixels=Buffer.alloc((stride+1)*size);
  for(let y=0;y<size;y++) rgb.copy(pixels,y*(stride+1)+1,y*stride,(y+1)*stride);
  return Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),chunk('IHDR',header),
    chunk('IDAT',deflateSync(pixels)),chunk('IEND',Buffer.alloc(0))]);
}
