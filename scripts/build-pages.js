import { cp, mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const source = fileURLToPath(new URL('../public', import.meta.url));
const output = resolve(process.argv[2] ?? 'dist');
const origin = process.env.APP_ORIGIN;
if (origin && (!origin.startsWith('https://') || new URL(origin).origin !== origin)) {
  throw new Error('Use an HTTPS origin with no path or trailing slash.');
}

// GitHub Pages is public. Include only the chapter artwork, CSS and landing page.
await mkdir(output, { recursive: true });
for (const asset of ['intro.js', 'styles.css', 'assets/chapter-mark.webp', 'assets/chapter-lodge.webp', 'assets/fonts', 'assets/paint.svg']) {
  await cp(join(source, asset), join(output, asset), { recursive: true });
}
const template = (await readFile(join(source, 'index.html'), 'utf8')).replace(/  <link rel="(?:manifest|apple-touch-icon)".*>\n/g, '');
const body = `
  <main class="auth-layout">
    <section class="surface auth-panel">
      <span class="brand-mark"><img src="./assets/chapter-mark.webp" alt=""></span>
      <p class="auth-brand">Middleboro, Massachusetts</p>
      <h1>Middleboro DeMolay</h1>
      <a class="tour" href="./demo/">Explore the demo ↗</a>
      <p>Chapter members can share updates, see upcoming meetings and stay in touch through our private chapter hub.</p>
      ${origin ? `<a class="button primary" style="margin-top:20px" href="${origin}">Open member portal →</a>` : '<p style="margin-top:20px">Ask a chapter advisor for the private sign-in link and your invitation code.</p>'}
    </section>
  </main>
</body>
</html>`;
await writeFile(join(output, 'index.html'), template.split('<div id="app">')[0].replace('./app.js', './intro.js') + body);
await writeFile(join(output, '.nojekyll'), '');
console.log(`Built public chapter page in ${output}`);

// The unlisted preview reuses the UI with a separate, browser-local data module.
const demo = join(output, 'demo');
await mkdir(demo, { recursive: true });
for (const file of ['intro.js', 'app.js', 'images.js', 'export.js', 'viewer.js', 'qr.js', 'notebook.js', 'members.js', 'schedule.js', 'styles.css', 'assets/chapter-mark.webp', 'assets/chapter-lodge.webp', 'assets/fonts', 'assets/paint.svg']) {
  await cp(join(source, file), join(demo, file), { recursive: true });
}
await cp(new URL('./demo-data.js', import.meta.url), join(demo, 'data.js'));
await writeFile(join(demo, 'index.html'), template
  .replace('<head>', '<head>\n  <meta name="robots" content="noindex,nofollow">\n  <link rel="stylesheet" href="./demo.css">')
  .replace('<title>Middleboro DeMolay</title>', '<title>Middleboro DeMolay · Interactive demo</title>'));
await cp(new URL('./demo.css', import.meta.url), join(demo, 'demo.css'));
