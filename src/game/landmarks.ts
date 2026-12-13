import * as THREE from 'three';
import { batchRigid } from './batching';
import type { Collider } from './collision';
import type { TerrainSystem } from './terrain';
import type { MissionConfig } from './types';
import { getConcretePBR } from './textures';

export const THEATERS = [
  'The broken viaduct',
  'Windward highlands',
  'The last tramline',
  'The ironworks',
  'Glacier crossing',
  'The ember fields',
];

export function buildLandmarks(
  m: MissionConfig,
  world: THREE.Group,
  solids: Collider[],
  terrain: TerrainSystem
) {
  const theater = m.theaterId ?? m.id;
  world.name = m.generated?.venue ?? THEATERS[theater - 1];
  const moving = new Set<THREE.Object3D>();
  const animators: ((time: number) => void)[] = [];
  const cube = new THREE.BoxGeometry(1, 1, 1);
  const concrete = getConcretePBR(m.biome === 'desert' ? 'desert' : 'light');
  const stone = new THREE.MeshStandardMaterial({
    map: concrete.map,
    color: 0xcab995,
    roughness: 0.96,
  });
  if (m.biome === 'desert' && !m.site) {
    const masonry = new THREE.TextureLoader().load('/images/masonry.webp');
    masonry.wrapS = masonry.wrapT = THREE.RepeatWrapping;
    masonry.colorSpace = THREE.SRGBColorSpace;
    masonry.anisotropy = 2;
    stone.map = masonry;
    stone.color.setHex(0xd1c8b6);
    stone.addEventListener('dispose', () => masonry.dispose());
  }
  const trim = new THREE.MeshStandardMaterial({
    map: concrete.map,
    color: 0xe7ddbe,
    roughness: 0.88,
  });
  const steel = new THREE.MeshStandardMaterial({
    color: 0x434a48,
    metalness: 0.38,
    roughness: 0.69,
  });
  const oxide = new THREE.MeshStandardMaterial({
    color: 0x934f31,
    roughness: 0.88,
  });
  const paint = new THREE.MeshStandardMaterial({
    color: 0xcba155,
    roughness: 0.72,
  });
  const glass = new THREE.MeshBasicMaterial({ color: 0x293c41 });
  const pale = new THREE.MeshStandardMaterial({
    color: 0xd1d1b9,
    roughness: 0.8,
  });
  const glow = new THREE.MeshBasicMaterial({ color: 0xffbd58 });
  function mesh(
    parent: THREE.Object3D,
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    x: number,
    y: number,
    z: number
  ) {
    const item = new THREE.Mesh(geo, mat);
    item.position.set(x, y, z);
    item.castShadow = item.receiveShadow = true;
    parent.add(item);
    return item;
  }
  function box(
    parent: THREE.Object3D,
    mat: THREE.Material,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    solid = false
  ) {
    const piece = mesh(parent, cube, mat, x, y, z);
    piece.scale.set(w, h, d);
    if (solid)
      solids.push({
        x,
        z,
        halfWidth: w / 2,
        halfLength: d / 2,
        radius: Math.hypot(w, d) / 2,
        baseY: y - h / 2,
        height: h,
        blocksShots: true,
      });
    return piece;
  }
  function mast(
    x: number,
    z: number,
    height: number,
    radius: number,
    mat: THREE.Material,
    top = radius * 0.72
  ) {
    const floor = terrain.getHeight(x, z) - 0.35;
    mesh(
      world,
      new THREE.CylinderGeometry(top, radius, height, 12),
      mat,
      x,
      floor + height / 2,
      z
    );
    solids.push({ x, z, radius, baseY: floor, height, blocksShots: true });
    return floor + height;
  }
  function beam(
    parent: THREE.Object3D,
    mat: THREE.Material,
    a: THREE.Vector3,
    b: THREE.Vector3,
    r: number
  ) {
    const mid = a.clone().lerp(b, 0.5),
      dir = b.clone().sub(a);
    const p = mesh(
      parent,
      new THREE.CylinderGeometry(r, r, dir.length(), 6),
      mat,
      mid.x,
      mid.y,
      mid.z
    );
    p.quaternion.setFromUnitVectors(
      new THREE.Vector3(0, 1, 0),
      dir.normalize()
    );
  }
  function animated(g: THREE.Group, tick: (t: number) => void) {
    batchRigid(g);
    world.add(g);
    moving.add(g);
    animators.push(tick);
  }
  const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

  if (m.site === 'salt') {
    const chalk = new THREE.MeshStandardMaterial({
      color: 0xbac5bc,
      roughness: 0.89,
    });
    const water = new THREE.MeshPhongMaterial({
      color: 0x477578,
      shininess: 77,
      transparent: true,
      opacity: 0.84,
      specular: 0x9bbaba,
    });
    for (const side of [-1, 1])
      for (const z of [81, -20, -124]) {
        const x = side * 114,
          y = terrain.getHeight(x, z);
        box(world, water, x, y + 0.26, z, 62, 0.15, 45);
        for (const dz of [-23, 23])
          box(world, chalk, x, y + 0.5, z + dz, 67, 1.1, 2.5, true);
        for (const dx of [-32, 32])
          box(world, chalk, x + dx, y + 0.5, z, 2.5, 1.1, 49, true);
        for (const d of [-18, 18]) mast(x + d, z - 23, 19, 1.4, steel, 1.21);
        const spindle = new THREE.Group();
        spindle.position.set(x, y + 7.9, z - 23);
        box(spindle, pale, 0, 0, 0, 17, 0.68, 1.04);
        animated(spindle, (t) => {
          spindle.rotation.z = Math.sin(t * 0.23 + z) * 0.14;
        });
      }
  } else if (m.site === 'harbor') {
    const dock = new THREE.MeshStandardMaterial({
      color: 0x627771,
      roughness: 0.72,
    });
    for (const side of [-1, 1]) {
      const x = side * 117,
        z = 7,
        y = terrain.getHeight(x, z);
      box(world, dock, x, y - 0.08, z, 91, 0.12, 218);
      box(world, stone, x - side * 46, y + 0.74, z, 3, 2.1, 220, true);
      for (const dockZ of [79, -42]) {
        const ground = terrain.getHeight(x, dockZ);
        for (const a of [-12, 12])
          for (const b of [-9, 9])
            box(
              world,
              oxide,
              x + a,
              ground + 12,
              dockZ + b,
              1.5,
              24,
              1.38,
              true
            );
        box(world, oxide, x, ground + 25, dockZ, 63, 2.7, 8);
        const cargo = new THREE.Group();
        box(cargo, paint, 0, -11, 0, 11.5, 2.45, 3.6);
        box(cargo, steel, 0, -5, 0, 0.14, 8.2, 0.15);
        animated(cargo, (t) => {
          cargo.position.set(
            x + Math.sin(t * 0.11 + dockZ) * 15,
            ground + 25,
            dockZ
          );
        });
      }
    }
  } else if (m.biome === 'desert') {
    const z = 62,
      floor = terrain.getHeight(0, z),
      spring = floor + 13,
      top = spring + 26;
    // The openings are genuine geometry; the drive lane does not have a solid bridge-sized box.
    for (let i = -2; i <= 2; i++) {
      const x = i * 49,
        r = 22,
        arch = new THREE.Shape();
      arch.moveTo(-24.5, 26);
      arch.lineTo(-24.5, 0);
      arch.lineTo(-r, 0);
      arch.absarc(0, 0, r, Math.PI, 0, true);
      arch.lineTo(24.5, 0);
      arch.lineTo(24.5, 26);
      arch.closePath();
      const g = new THREE.ExtrudeGeometry(arch, {
        depth: 7.2,
        bevelEnabled: false,
        curveSegments: 20,
      });
      const uv = g.attributes.uv;
      for (let j = 0; j < uv.count; j++)
        uv.setXY(j, uv.getX(j) * 0.07, uv.getY(j) * 0.07);
      mesh(world, g, stone, x, spring, z - 3.6);
      for (let j = 0; j < 16; j++) {
        const dx = -24.5 + ((j + 0.5) * 49) / 16,
          underside = spring + Math.sqrt(Math.max(0, r * r - dx * dx));
        solids.push({
          x: x + dx,
          z,
          halfWidth: 49 / 32,
          halfLength: 3.6,
          radius: 4,
          baseY: underside,
          height: top - underside,
          blocksShots: true,
        });
      }
      // Individual light arch stones and weathered cornices catch the low canyon light.
      for (let j = 0; j < 19; j++) {
        const a = ((j + 0.5) / 19) * Math.PI;
        const block = box(
          world,
          j % 4 === 0 ? stone : trim,
          x + Math.cos(a) * 22.8,
          spring + Math.sin(a) * 22.8,
          z,
          3.63,
          1.35,
          7.55
        );
        block.rotation.z = a - Math.PI / 2;
      }
      box(world, trim, x, top + 0.23, z, 49, 0.6, 8.15, true);
      for (const side of [-1, 1])
        for (let j = 0; j < 6; j++) {
          if (i === -2 && j > 2) continue;
          box(
            world,
            stone,
            x - 21 + j * 8.3,
            top + 1.12,
            z + side * 3.62,
            7.8,
            1.35,
            0.57
          );
        }
    }
    for (let i = -2; i <= 3; i++) {
      const x = i * 49 - 24.5,
        base = terrain.getHeight(x, z) - 2,
        h = spring - base;
      box(world, stone, x, base + h / 2, z, 5.15, h, 7.2, true);
      box(world, trim, x, base + 1, z, 7.35, 2, 9.2, true);
      box(world, trim, x, spring - 0.45, z, 6.25, 0.85, 8.15, true);
    }
  } else if (m.biome === 'woodland') {
    for (const [i, [x, z]] of [
      [-86, 69],
      [103, -45],
      [-139, -98],
      [152, -155],
    ].entries()) {
      const h = 38 + i * 4,
        top = mast(x, z, h, 1.75, pale, 0.81);
      box(world, pale, x, top, z, 2.7, 2.8, 6);
      const rotor = new THREE.Group();
      rotor.position.set(x, top, z + 3.4);
      for (let j = 0; j < 3; j++) {
        const arm = new THREE.Group();
        arm.rotation.z = (j * 2 * Math.PI) / 3;
        rotor.add(arm);
        const blade = new THREE.Shape();
        blade.moveTo(-0.45, 0);
        blade.lineTo(-1.8, 5.3);
        blade.lineTo(-0.2, 18.6);
        blade.lineTo(0.55, 4.4);
        blade.closePath();
        mesh(
          arm,
          new THREE.ExtrudeGeometry(blade, {
            depth: 0.28,
            bevelEnabled: false,
          }),
          pale,
          0,
          0,
          0
        );
        box(arm, oxide, 0, 17.2, 0.15, 0.48, 1.6, 0.33);
      }
      mesh(rotor, new THREE.SphereGeometry(1.5, 10, 6), pale, 0, 0, 0);
      animated(rotor, (t) => {
        rotor.rotation.z = t * (0.12 + i * 0.014) + i;
      });
    }
  } else if (m.biome === 'city') {
    const z = 24,
      y = 15;
    for (const x of [-132, -72, -27, 27, 72, 132]) {
      const base = terrain.getHeight(x, z) - 1;
      box(world, stone, x, (y + base) / 2, z, 2.4, y - base, 4.4, true);
      box(world, trim, x, y - 0.5, z, 6.5, 1.4, 6.3, true);
    }
    box(world, stone, 0, y + 1, z, 320, 1.8, 6, true);
    for (const side of [-1, 1]) {
      box(world, steel, 0, y + 2.05, z + side * 1.16, 320, 0.21, 0.16);
      box(world, steel, 0, y + 2.8, z + side * 2.9, 320, 0.12, 0.1);
    }
    const tram = new THREE.Group();
    for (let car = -1; car <= 1; car++) {
      box(tram, paint, car * 10.8, 1.5, 0, 10.2, 2.4, 3.15);
      box(tram, trim, car * 10.8, 2.82, 0, 10.3, 0.32, 3.24);
      box(tram, steel, car * 10.8, 0.34, 0, 9.1, 0.55, 2.85);
      for (let j = 0; j < 5; j++)
        box(tram, glass, car * 10.8 - 3.8 + j * 1.9, 1.9, 0, 1.55, 1.15, 3.2);
    }
    animated(tram, (t) => {
      tram.position.set(Math.sin(t * 0.025) * 127, y + 2.2, z);
    });
  } else if (m.biome === 'steppe') {
    for (const [i, [x, z]] of [
      [-78, 78],
      [86, -96],
    ].entries()) {
      const y = terrain.getHeight(x, z),
        h = 31 + i * 5;
      for (const dx of [-9, 9])
        for (const dz of [-5, 5]) {
          box(world, oxide, x + dx, y + h / 2, z + dz, 1.1, h, 1.2, true);
          beam(
            world,
            steel,
            v(x + dx, y + 2, z + dz),
            v(x - dx, y + h * 0.75, z + dz),
            0.21
          );
        }
      box(world, oxide, x + 4, y + h, z, 53, 2.05, 7, true);
      box(world, paint, x - 12, y + h + 2.6, z, 6.1, 4.8, 6.4);
      box(world, glass, x - 12, y + h + 3, z, 6.3, 1.8, 6.5);
      const grab = new THREE.Group();
      for (const dx of [-1.4, 1.4])
        box(grab, steel, dx, -5.5, 0, 0.1, 11, 0.11);
      box(grab, oxide, 0, -12.6, 0, 6, 3, 3.6);
      animated(grab, (t) => {
        grab.position.set(x + 8 + Math.sin(t * 0.12 + i) * 10, y + h - 1, z);
      });
    }
  } else if (m.biome === 'alpine') {
    const a = v(-89, terrain.getHeight(-89, 76) + 33, 76),
      b = v(90, terrain.getHeight(90, -35) + 48, -35);
    [a, b].forEach((p) => {
      mast(p.x, p.z, p.y - terrain.getHeight(p.x, p.z), 1.5, steel, 0.9);
      box(world, oxide, p.x, p.y, p.z, 6.7, 1.2, 3.8);
    });
    const path = (q: number, offset: number) =>
      a
        .clone()
        .lerp(b, q)
        .add(v(offset, -5 * Math.sin(q * Math.PI), 0));
    for (const offset of [-2.2, 2.2]) {
      for (let j = 0; j < 18; j++)
        beam(
          world,
          steel,
          path(j / 18, offset),
          path((j + 1) / 18, offset),
          0.09
        );
      const car = new THREE.Group();
      box(car, steel, 0, -1, 0, 0.18, 2, 0.18);
      box(car, oxide, 0, -3.2, 0, 3, 2.5, 3.9);
      box(car, glass, 0, -2.8, 0, 3.07, 1.3, 3.95);
      box(car, pale, 0, -1.95, 0, 3.2, 0.25, 4.1);
      animated(car, (t) => {
        car.position.copy(
          path(
            0.5 + 0.47 * Math.sin(t * 0.045 + (offset > 0 ? 0 : Math.PI)),
            offset
          )
        );
        car.rotation.z = Math.sin(t * 0.6) * 0.018;
      });
    }
  } else {
    for (const [i, [x, z]] of [
      [-80, 104],
      [90, 112],
      [-114, 0],
      [122, -65],
    ].entries()) {
      const y = terrain.getHeight(x, z);
      box(world, steel, x, y + 0.4, z, 12, 0.9, 6, true);
      for (const dx of [-2, 2])
        beam(world, oxide, v(x + dx, y + 0.8, z), v(x, y + 8.7, z), 0.5);
      const pump = new THREE.Group();
      pump.position.set(x, y + 8.7, z);
      box(pump, oxide, 0, 0, 0, 13, 1.1, 1.3);
      box(pump, paint, 6.1, -0.8, 0, 1.5, 3.1, 1.8);
      box(pump, steel, 6.2, -4.9, 0, 0.15, 6.2, 0.16);
      animated(pump, (t) => {
        pump.rotation.z = Math.sin(t * 0.45 + i) * 0.16;
      });
      solids.push({
        x,
        z,
        radius: 2.4,
        baseY: y,
        height: 9,
        blocksShots: true,
      });
    }
    for (const x of [-100, 110]) {
      const z = -58,
        top = mast(x, z, 42, 1.7, oxide, 0.85),
        flame = new THREE.Group();
      flame.position.set(x, top, z);
      mesh(flame, new THREE.ConeGeometry(1.35, 6.4, 9), glow, 0, 2.9, 0);
      animated(flame, (t) => {
        flame.scale.y = 0.88 + 0.12 * Math.sin(t * 7.2 + x);
        flame.rotation.z = 0.12 + 0.06 * Math.sin(t * 4);
      });
    }
  }
  // One flock is a single instanced draw; silhouettes are scenery, never hit targets.
  const stationSites = [
    [13, 76],
    [-16, 74],
    [16, 44],
    [-23, 64],
    [29, 44],
    [14, 85],
  ];
  const [sx, sz] = m.operation?.bridge
    ? [m.operation.bridge.x + 26, m.operation.bridge.z + 36]
    : stationSites[theater - 1];
  let stationX = sx,
    stationZ = sz;
  for (let i = 0; i < 56; i++) {
    const x = sx + Math.cos(i * 2.4) * Math.sqrt(i) * 3,
      z = sz + Math.sin(i * 2.4) * Math.sqrt(i) * 3,
      y = terrain.getHeight(x, z);
    if (
      solids.some(
        (c) =>
          (c.baseY ?? 0) < y + 3 && Math.hypot(c.x - x, c.z - z) < c.radius + 8
      )
    )
      continue;
    if (m.enemies.some((e) => Math.hypot(e.x - x, e.z - z) < 15)) continue;
    stationX = x;
    stationZ = z;
    break;
  }
  const gy = terrain.getHeight(stationX, stationZ);
  const lamp = new THREE.MeshBasicMaterial({ color: 0xc3e69b });
  const canvas = new THREE.MeshStandardMaterial({
    color: 0x596047,
    roughness: 1,
  });
  for (const side of [-1, 1]) {
    box(world, pale, stationX + side * 4, gy + 0.08, stationZ, 0.18, 0.08, 8);
    box(
      world,
      pale,
      stationX + side * 3.2,
      gy + 0.08,
      stationZ - 4,
      1.8,
      0.08,
      0.19
    );
    box(
      world,
      steel,
      stationX + side * 4.4,
      gy + 2.8,
      stationZ - 5.5,
      0.14,
      5.6,
      0.14,
      true
    );
  }
  box(
    world,
    canvas,
    stationX,
    gy + 5.5,
    stationZ - 5.5,
    9.1,
    0.19,
    3.9
  ).rotation.x = -0.12;
  for (let i = 0; i < 3; i++) {
    box(
      world,
      canvas,
      stationX - 3.3 + i * 2.45,
      gy + 0.7,
      stationZ - 6,
      2.15,
      1.4,
      2.1,
      true
    );
    box(
      world,
      steel,
      stationX - 3.3 + i * 2.45,
      gy + 0.76,
      stationZ - 6,
      2.2,
      0.17,
      2.16
    );
  }
  box(world, lamp, stationX + 4.4, gy + 5.85, stationZ - 5.5, 0.55, 0.6, 0.55);
  const sign = document.createElement('canvas');
  sign.width = 512;
  sign.height = 128;
  const ctx = sign.getContext('2d')!;
  ctx.fillStyle = '#384331';
  ctx.fillRect(0, 0, 512, 128);
  ctx.fillStyle = '#d4dfbd';
  ctx.fillRect(20, 50, 57, 14);
  ctx.fillRect(42, 28, 14, 58);
  ctx.font = 'bold 54px sans-serif';
  ctx.fillText('FIELD SUPPLY', 92, 80);
  ctx.fillRect(0, 118, 512, 6);
  const signTex = new THREE.CanvasTexture(sign);
  signTex.colorSpace = THREE.SRGBColorSpace;
  const signMaterial = new THREE.MeshBasicMaterial({
    map: signTex,
    side: THREE.DoubleSide,
  });
  signMaterial.addEventListener('dispose', () => signTex.dispose());
  mesh(
    world,
    new THREE.PlaneGeometry(7.5, 1.875),
    signMaterial,
    stationX,
    gy + 4.45,
    stationZ - 4.65
  );
  const station = { x: stationX, z: stationZ, lamp };
  const bridge = m.operation?.bridge;
  if (bridge) {
    for (const dz of [-24, -20, -16, -12, -8, -4, 0, 4]) {
      const z = bridge.z + dz,
        x = bridge.x,
        y = terrain.getHeight(x, z);
      box(world, steel, x, y + 0.04, z, 24, 0.1, 4.06);
      for (const side of [-1, 1]) {
        box(world, oxide, x + side * 12.4, y + 0.47, z, 0.36, 1, 3.99, true);
        if (dz % 8 === 0)
          box(world, trim, x + side * 11.6, y + 0.15, z, 0.29, 0.16, 4);
      }
    }
    const z = bridge.z - 18,
      x = bridge.x,
      y = terrain.getHeight(x, z);
    for (const side of [-1, 1]) {
      box(world, steel, x + side * 12.3, y + 3.5, z, 0.7, 7.2, 0.78, true);
      box(world, glow, x + side * 11.8, y + 3.27, z + 0.45, 0.48, 0.27, 0.15);
    }
    box(world, oxide, x, y + 7, z, 25.8, 0.9, 0.9);
    const mark = document.createElement('canvas');
    mark.width = 512;
    mark.height = 96;
    const mc = mark.getContext('2d')!;
    mc.fillStyle = '#222b27';
    mc.fillRect(0, 0, 512, 96);
    mc.fillStyle = '#e7c274';
    mc.fillRect(8, 86, 496, 4);
    mc.font = 'bold 45px sans-serif';
    mc.textAlign = 'center';
    mc.fillText('SPAN CHECKPOINT', 256, 65);
    const texture = new THREE.CanvasTexture(mark);
    texture.colorSpace = THREE.SRGBColorSpace;
    const material = new THREE.MeshBasicMaterial({
      map: texture,
      side: THREE.DoubleSide,
    });
    material.addEventListener('dispose', () => texture.dispose());
    mesh(
      world,
      new THREE.PlaneGeometry(10, 1.87),
      material,
      x,
      y + 6.4,
      z + 0.48
    );
  }
  const bird = new THREE.BufferGeometry();
  bird.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(
      [
        -1.4, 0.25, 0, 0, 0, 0.25, -0.3, -0.12, 0, 0, 0, 0.25, 1.4, 0.3, 0, 0.3,
        -0.1, 0,
      ],
      3
    )
  );
  const flock = new THREE.InstancedMesh(
    bird,
    new THREE.MeshBasicMaterial({ color: 0x343a36, side: THREE.DoubleSide }),
    8
  );
  flock.frustumCulled = false;
  world.add(flock);
  const pose = new THREE.Object3D();
  animators.push((t) => {
    for (let i = 0; i < 8; i++) {
      const a = t * 0.037 + i * 0.052;
      pose.position.set(
        -16 + Math.sin(a) * 77 + (i % 3) * 3,
        48 + Math.sin(a * 2 + i) * 2,
        12 + Math.cos(a) * 39 - i * 2
      );
      pose.rotation.set(0, a + 0.7, Math.sin(t * 1.4 + i) * 0.09);
      pose.scale.setScalar(0.65 + i * 0.035);
      pose.updateMatrix();
      flock.setMatrixAt(i, pose.matrix);
    }
    flock.instanceMatrix.needsUpdate = true;
  });
  return {
    moving,
    station,
    tick: (t: number) => {
      for (const update of animators) update(t);
    },
  };
}
