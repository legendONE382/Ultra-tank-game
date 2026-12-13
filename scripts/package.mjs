import { readFile, writeFile, readdir, mkdir } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { zipSync } from 'fflate';

export async function makePackage(output = 'release') {
  const entries = {};
  async function include(path) {
    const children = await readdir(path, { withFileTypes: true });
    for (const child of children) {
      if (child.name === 'downloads') continue;
      const file = `${path}/${child.name}`;
      if (child.isDirectory()) await include(file);
      else {
        const bytes = new Uint8Array(await readFile(file));
        entries[file] = /\.(webp|png|woff2)$/.test(file)
          ? [bytes, { level: 0 }]
          : bytes;
      }
    }
  }
  // An allowlist prevents environment files, credentials and build products entering the kit.
  for (const dir of ['src', 'public', 'scripts', 'tests', '.github'])
    await include(dir);
  for (const file of [
    'index.html',
    'package.json',
    'package-lock.json',
    'tsconfig.json',
    'vite.config.ts',
    'vercel.json',
    'README.md',
    'DEPLOY.md',
    '.gitignore',
    '.vercelignore',
    '.nvmrc',
  ]) {
    entries[file] = new Uint8Array(await readFile(file));
  }
  await mkdir(output, { recursive: true });
  const archive = zipSync(entries, { level: 6 });
  await writeFile(`${output}/ironfront-vercel.zip`, archive);
  await mkdir('public/downloads', { recursive: true });
  await writeFile('public/downloads/ironfront-vercel.zip', archive);
  console.log(`GitHub-ready source: ${output}/ironfront-vercel.zip`);
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  await makePackage();
