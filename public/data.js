export const preview = false;
export const chapter = { id: 'chapter', name: 'Middleboro Chapter' };

export async function requestApi(path, body) {
  const options = body === undefined ? {} : {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  };
  const controller=path==='state'&&body===undefined?new AbortController():null;
  const timer=controller?setTimeout(()=>controller.abort(),12000):null;
  if(controller)Object.assign(options,{signal:controller.signal,cache:'no-store'});
  let response;
  try{response=await fetch('/api/'+path,options)}
  finally{if(timer)clearTimeout(timer)}
  const json = response.headers.get('content-type')?.includes('application/json');
  if (!json) throw new Error('The chapter server is unavailable.');
  const result = await response.json();
  if (!response.ok) {
    throw Object.assign(new Error(result.error), { status: response.status });
  }
  return result;
}
