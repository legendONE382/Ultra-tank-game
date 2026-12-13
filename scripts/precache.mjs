import { readdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { makePackage } from './package.mjs';

async function collect(dir) {
  const entries = await readdir(dir, { withFileTypes: true });
  const groups = await Promise.all(
    entries.map((e) =>
      e.isDirectory() ? collect(`${dir}/${e.name}`) : `${dir}/${e.name}`
    )
  );
  return groups.flat();
}
const template = await readFile('scripts/sw.template.js', 'utf8');
const files = (await collect('dist'))
  .filter(
    (f) =>
      !f.includes('/downloads/') && !f.endsWith('/sw.js') && !f.endsWith('.map')
  )
  .sort();
const hash = createHash('sha256').update(template);
let bytes = 0;
for (const path of files) {
  const data = await readFile(path);
  hash.update(path).update(data);
  bytes += data.length;
}
const version = hash.digest('hex').slice(0, 16);
await writeFile(
  'dist/sw.js',
  template
    .replace('__REVISION__', version)
    .replace('__PRECACHE_FILES__', JSON.stringify(files.map((f) => f.slice(4))))
);
console.log(
  `Offline edition ${version}: ${files.length} files, ${(bytes / 1048576).toFixed(2)} MiB.`
);
await makePackage('dist/downloads');
