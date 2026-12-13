import assert from 'node:assert/strict';
import { readFile, stat } from 'node:fs/promises';
import { build } from 'esbuild';
async function load(entry) {
  const result = await build({
    entryPoints: [entry],
    bundle: true,
    format: 'esm',
    write: false,
  });
  return import(
    'data:text/javascript;base64,' +
      Buffer.from(result.outputFiles[0].contents).toString('base64')
  );
}
const { FieldTraining, LESSONS } = await load('src/game/fieldTraining.ts');
const { localPoint, localDelta } = await load('src/game/viewport.ts');
let count = 0;
const check = (label, fn) => {
  fn();
  count++;
  console.log('PASS ' + label);
};
check('Training only advances after the requested action', () => {
  const g = new FieldTraining();
  g.begin();
  g.report('fire');
  assert.equal(g.step, 0);
  g.report('drive', 1);
  assert.equal(g.step, 0);
  g.report('drive', 2);
  assert.equal(g.step, 1);
  g.report('look', 5);
  assert.equal(g.step, 1);
  g.report('look', 15);
  assert.equal(g.step, 2);
});
check('All five lessons can be completed and replayed', () => {
  const g = new FieldTraining();
  g.begin();
  for (const l of LESSONS) g.report(l.action, 30);
  assert.equal(g.step, 5);
  g.end();
  assert.equal(g.active, false);
  g.begin();
  assert.equal(g.step, 0);
});
check(
  'Portrait fallback maps touch points into landscape canvas coordinates',
  () => {
    assert.deepEqual(
      localPoint(100, 230, { left: 0, top: 0, width: 390, height: 844 }, true),
      { x: 230, y: 290 }
    );
  }
);
check('Steering and look deltas retain their directions after rotation', () => {
  assert.deepEqual(localDelta(0, 24, true), { x: 24, y: 0 });
  assert.deepEqual(localDelta(-10, 0, true), { x: 0, y: 10 });
  assert.deepEqual(localDelta(12, -5, false), { x: 12, y: -5 });
});
check('Desktop aim is relative to the canvas, not the document', () => {
  assert.deepEqual(
    localPoint(172, 248, { left: 20, top: 40, width: 900, height: 600 }, false),
    { x: 152, y: 208 }
  );
});
const manifest = JSON.parse(
  await readFile('public/manifest.webmanifest', 'utf8')
);
check(
  'Installable app manifest defines stable identity, scope, and landscape',
  () => {
    assert.equal(manifest.id, '/');
    assert.equal(manifest.orientation, 'landscape');
    assert.equal(manifest.display, 'standalone');
    assert.ok(manifest.icons.some((i) => i.purpose === 'maskable'));
  }
);
for (const icon of manifest.icons) {
  const data = await readFile('public' + icon.src),
    [w, h] = icon.sizes.split('x').map(Number);
  check(`PNG icon exists at declared ${icon.sizes} (${icon.purpose})`, () => {
    assert.equal(data.readUInt32BE(16), w);
    assert.equal(data.readUInt32BE(20), h);
  });
}
const { getMissionArt, MISSIONS } = await load('src/game/missions.ts');
for (const m of MISSIONS) {
  const art = getMissionArt(m.id);
  await stat('public' + art.hero);
  await stat('public' + art.thumb);
}
console.log(
  `${count} onboarding, input, and installation checks passed; all six mission previews present.`
);
