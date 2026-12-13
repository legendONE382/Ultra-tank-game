import assert from 'node:assert/strict';
import { build } from 'esbuild';

const { outputFiles } = await build({
  entryPoints: ['src/game/collision.ts'],
  bundle: true,
  format: 'esm',
  write: false,
});
const { separation, segmentContact, boxCollider, CollisionGrid } = await import(
  'data:text/javascript;base64,' +
    Buffer.from(outputFiles[0].contents).toString('base64')
);
const body = (x, z, w = 2, l = 4, yaw = 0) => ({
  x,
  z,
  halfWidth: w,
  halfLength: l,
  yaw,
});
const solid = (x, z, w, l, yaw = 0, h = 3) =>
  boxCollider(body(x, z, w, l, yaw), 0, h);
const point = (x, y, z) => ({ x, y, z });
let tests = 0;
function check(name, fn) {
  fn();
  console.log('PASS ' + name);
  tests++;
}
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, `${a} != ${b}`);
check('A long barrier leaves its side lane open', () =>
  assert.equal(separation(body(5, 6), solid(0, 0, 7, 0.3)), null)
);
check('The corner of a long rotated obstacle blocks the hull', () =>
  assert.ok(separation(body(2.8, -2.8), solid(0, 0, 5, 0.4, Math.PI / 4)))
);
check('Parallel contact does not create an invisible circular wall', () =>
  assert.equal(separation(body(4, 0, 1, 3), solid(0, 0, 1, 10)), null)
);
check('A collision slides along a wall without moving the tangent axis', () => {
  const h = body(2.6, 1);
  const wall = solid(0, 0, 1, 10);
  const push = separation(h, wall);
  assert.ok(push.x > 0);
  near(push.z, 0);
  h.x += push.x;
  assert.equal(separation(h, wall), null);
});
check('Coincident hulls always separate', () => {
  const h = body(0, 0);
  const s = solid(0, 0, 3, 4);
  const p = separation(h, s);
  h.x += p.x;
  h.z += p.z;
  assert.equal(separation(h, s), null);
});
check('A pole inside a hull has a finite escape direction', () => {
  const h = body(0, 0);
  const s = { x: 0, z: 0, radius: 0.16, height: 8, blocksShots: true };
  const p = separation(h, s);
  h.x += p.x;
  h.z += p.z;
  assert.equal(separation(h, s), null);
});
check('An entire frame crossing a thin wall still registers a hit', () =>
  near(
    segmentContact(point(-12, 1, 0), point(12, 1, 0), solid(0, 0, 0.1, 8)),
    11.9 / 24
  )
);
check('Shots passing above cover are not blocked', () =>
  assert.equal(
    segmentContact(point(-10, 5, 0), point(10, 5, 0), solid(0, 0, 1, 6)),
    Infinity
  )
);
check('Rays behind a wall do not hit it', () =>
  assert.equal(
    segmentContact(point(2, 1, 0), point(10, 1, 0), solid(0, 0, 1, 6)),
    Infinity
  )
);
check('A vertical ray hits the roof, not the ground', () =>
  near(segmentContact(point(0, 10, 0), point(0, 0, 0), solid(0, 0, 2, 3)), 0.7)
);
check('Rotated geometry uses its local extents', () =>
  near(
    segmentContact(
      point(0, 1, -10),
      point(0, 1, 10),
      solid(0, 0, 4, 1, Math.PI / 2)
    ),
    0.3
  )
);
check('An opening between two barriers remains traversable', () => {
  const grid = new CollisionGrid([solid(-5, 0, 2, 1), solid(5, 0, 2, 1)]);
  assert.equal(grid.trace(point(0, 1, -10), point(0, 1, 10)), Infinity);
});
check('The spatial index returns the nearest obstruction', () => {
  const grid = new CollisionGrid([solid(20, 0, 3, 2), solid(5, 0, 0.3, 4)]);
  near(grid.trace(point(0, 1, 0), point(40, 1, 0)), 4.7 / 40);
});
check('Camera padding stops the camera before it clips into cover', () => {
  const grid = new CollisionGrid([solid(0, 0, 1, 5)]);
  assert.ok(
    grid.trace(point(-5, 1, 0), point(5, 1, 0), 0.3) <
      grid.trace(point(-5, 1, 0), point(5, 1, 0))
  );
});
check('Enlarged tank bounds stop contact at the rendered flank', () => {
  const s = solid(0, 0, 1.95 * 1.5, 3.75 * 1.5);
  near(
    segmentContact(point(-10, 1, 0), point(10, 1, 0), s),
    (10 - 1.95 * 1.5) / 20
  );
});
const cliff = {
  x: 0,
  z: 0,
  radius: 5,
  height: 6,
  baseY: 0,
  blocksShots: true,
  outline: [
    [-3, -2],
    [4, -2],
    [4, 3],
    [-3, 3],
  ],
};
check('Cliff collision follows the visible ledge footprint', () => {
  const h = body(4.3, 0, 1, 2);
  const push = separation(h, cliff);
  near(push.x, 0.7001);
  near(push.z, 0);
});
check('Cliff faces block projectiles at their actual edge', () =>
  near(segmentContact(point(-10, 2, 0), point(10, 2, 0), cliff), 0.35)
);
check('The camera can see over a shorter rock ledge', () =>
  assert.equal(
    segmentContact(point(-10, 7, 0), point(10, 7, 0), cliff),
    Infinity
  )
);
console.log(`${tests} collision checks passed.`);
