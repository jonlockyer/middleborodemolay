import { createHash } from 'node:crypto';
import { cp, mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const source = fileURLToPath(new URL('../public', import.meta.url));
const output = resolve(process.argv[2] ?? 'dist');
const files = (await readdir(source, { recursive: true, withFileTypes: true }))
  .filter((entry) => entry.isFile())
  .map((entry) => join(relative(source, entry.parentPath), entry.name))
  .sort();
const hash = createHash('sha256');
for (const name of files) {
  const bytes = await readFile(join(source, name));
  hash.update(`${name}\0${bytes.length}\0`).update(bytes);
}

const release = `site/${hash.digest('hex').slice(0, 16)}`;
const versioned = join(output, release);
await mkdir(versioned, { recursive: true });
await cp(source, versioned, { recursive: true, filter: (path) => path !== join(source, 'index.html') });
const html = await readFile(join(source, 'index.html'), 'utf8');
await writeFile(
  join(output, 'index.html'),
  html.replace('<html ', '<html data-browser-only ').replace(/(href|src)="\.\//g, `$1="./${release}/`)
);
await writeFile(join(output, '.nojekyll'), '');
console.log(`Built ${release} in ${output}`);
