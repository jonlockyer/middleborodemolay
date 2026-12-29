import {readFile} from 'node:fs/promises';
import {dirname,join} from 'node:path';
import {databasePath} from './database.js';
import {RequestError} from './accounts.js';

export async function serveLibrary(path,response,head=false){
  const directory=join(dirname(databasePath),'library');
  const match=/^\/api\/library\/(\d{1,2}\.pdf|doc\d{1,2}-\d{1,3}\.jpg|cover\d{1,2}\.jpg)$/.exec(path);
  const drive=path==='/api/library/drive';
  if(!drive&&!match&&path!=='/api/library')throw new RequestError(404,'Document unavailable.');
  const file=drive?'drive.json':match?.[1]||'catalog.json';
  let bytes;
  try{bytes=await readFile(join(directory,file))}
  catch{throw new RequestError(404,'Document unavailable.')}
  const pdf=file.endsWith('.pdf');
  const headers={'Cache-Control':'private, no-store','Cross-Origin-Resource-Policy':'same-origin','X-Content-Type-Options':'nosniff',
    'Content-Length':bytes.length,'Content-Type':pdf?'application/pdf':match?'image/jpeg':'application/json; charset=utf-8'};
  if(pdf)headers['Content-Disposition']='attachment; filename="Chapter-document-'+file+'"';
  response.writeHead(200,headers);
  response.end(head?undefined:bytes);
}
