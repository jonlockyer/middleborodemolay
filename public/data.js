export const browserOnly = document.documentElement.hasAttribute("data-browser-only");
export const chapter = { id: 'chapter', name: 'Middleboro Chapter' };

export async function requestApi(path, body) {
  if (browserOnly) return (await import("./browser.js")).browserRequest(path, body);
  const options = body === undefined ? {} : {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  };
  const response = await fetch('/api/' + path, options);
  const json = response.headers.get('content-type')?.includes('application/json');
  if (!json) throw new Error('The chapter server is unavailable.');
  const result = await response.json();
  if (!response.ok) {
    throw Object.assign(new Error(result.error), { status: response.status, localSignup: result.localSignup });
  }
  return result;
}
