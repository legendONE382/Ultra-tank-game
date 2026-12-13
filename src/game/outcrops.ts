import * as THREE from 'three';
import type { Collider } from './collision';
import type { TerrainSystem } from './terrain';
import type { BiomeType } from './types';

const PALETTES: Partial<Record<BiomeType, [string, string, number, number]>> = {
  desert: ['#a48965', '#886c51', 0.43, 2.25],
  alpine: ['#7c8691', '#b9c6d4', 0.62, 1.95],
  citadel: ['#58463c', '#3c322d', 0.52, 2.05],
};

// Layered terrain outcrops (desert mesas, alpine crags, volcanic basalt) whose exact polygon feeds CollisionGrid.
export function addBiomeOutcrops(
  biome: BiomeType,
  group: THREE.Group,
  colliders: Collider[],
  terrain: TerrainSystem,
  random: () => number
) {
  const palette = PALETTES[biome];
  if (!palette) return;
  const [toneA, toneB, taper, gain] = palette;

  const texture = new THREE.TextureLoader().load(
    biome === 'desert' ? '/images/sandstone.webp' : '/images/granite.webp'
  );
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  const material = new THREE.MeshBasicMaterial({
    map: texture,
    vertexColors: true,
  });
  material.addEventListener('dispose', () => texture.dispose());

  const sites: Array<[number, number, number, number, number]> =
    biome === 'alpine'
      ? [
          [-92, 148, 22, 18, 30],
          [88, 124, 24, 20, 34],
          [-136, 22, 34, 28, 48],
          [144, -18, 32, 34, 52],
          [-132, -138, 36, 30, 44],
          [134, -158, 30, 28, 42],
        ]
      : biome === 'citadel'
        ? [
            [-148, 128, 26, 24, 28],
            [150, 118, 28, 22, 30],
            [-162, -14, 30, 34, 36],
            [164, -22, 32, 32, 38],
            [-148, -172, 32, 28, 34],
            [148, -178, 32, 28, 34],
          ]
        : [
            [-58, 135, 17, 12, 18],
            [49, 92, 16, 19, 15],
            [-117, 35, 34, 27, 40],
            [155, 5, 36, 45, 47],
            [133, -114, 23, 39, 30],
            [-139, -137, 38, 31, 36],
            [76, -194, 26, 22, 28],
            [-56, -202, 27, 34, 31],
          ];

  for (const [x, z, rx, rz, height] of sites) {
    if (
      colliders.some(
        (s) => Math.hypot(x - s.x, z - s.z) < s.radius + Math.min(rx, rz) * 0.7
      )
    ) {
      continue;
    }
    const floor = terrain.getHeight(x, z) - 2;
    const sides = biome === 'alpine' ? 9 : 12;
    const rotation = random() * 0.5;
    const levels = 5;
    const shape = Array.from({ length: sides }, (_, i) => {
      const angle = rotation + (i / sides) * Math.PI * 2;
      const jitter = biome === 'alpine' ? 0.82 + random() * 0.34 : 1;
      return [Math.cos(angle) * rx * jitter, Math.sin(angle) * rz * jitter];
    });
    const shiftX = (random() - 0.5) * rx * 0.18;
    const shiftZ = (random() - 0.5) * rz * 0.18;
    const points: number[] = [];
    const colors: number[] = [];
    const uv: number[] = [];

    for (let level = 0; level < levels; level++) {
      const f = level / levels;
      const scale = 1 - f * taper;
      const bottom = floor + height * f;
      const top = bottom + height / levels;
      const footprint: Array<[number, number]> = shape.map(([a, b]) => [
        x + shiftX * f + a * scale,
        z + shiftZ * f + b * scale,
      ]);
      const center = [x + shiftX * f, z + shiftZ * f];
      const isSnowCap = biome === 'alpine' && level >= 3;
      const tone = new THREE.Color(
        isSnowCap ? '#dce5ee' : level % 2 === 0 ? toneA : toneB
      );

      for (let i = 0; i < sides; i++) {
        const j = (i + 1) % sides;
        const p = footprint[i];
        const q = footprint[j];
        const dx = q[0] - p[0];
        const dz = q[1] - p[1];
        const sun =
          0.67 +
          0.43 * Math.max(0, (dz * 0.7 - dx * 0.5) / (Math.hypot(dx, dz) || 1));
        const inset = biome === 'alpine' ? 0.88 : 0.965;
        const pt = [
          center[0] + (p[0] - center[0]) * inset,
          top,
          center[1] + (p[1] - center[1]) * inset,
        ];
        const qt = [
          center[0] + (q[0] - center[0]) * inset,
          top,
          center[1] + (q[1] - center[1]) * inset,
        ];
        const verts = [
          [p[0], bottom, p[1]],
          pt,
          [q[0], bottom, q[1]],
          pt,
          qt,
          [q[0], bottom, q[1]],
          pt,
          [center[0], top, center[1]],
          qt,
        ];
        for (let k = 0; k < verts.length; k++) {
          const [vx, vy, vz] = verts[k];
          const light = (k > 5 ? 1.24 : sun) * (vy === bottom ? 0.74 : 1.08);
          points.push(vx, vy, vz);
          colors.push(
            tone.r * light * gain,
            tone.g * light * gain,
            tone.b * light * gain
          );
          uv.push((vx + vz) * 0.056, vy * 0.085 + vz * 0.004);
        }
      }
      colliders.push({
        x: center[0],
        z: center[1],
        radius: Math.max(rx, rz) * scale,
        baseY: bottom,
        height: top - bottom,
        blocksShots: true,
        outline: footprint,
      });
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.computeVertexNormals();
    const rock = new THREE.Mesh(geo, material);
    rock.castShadow = true;
    rock.receiveShadow = true;
    group.add(rock);
  }
}

export function addCanyonOutcrops(
  group: THREE.Group,
  colliders: Collider[],
  terrain: TerrainSystem,
  random: () => number
) {
  addBiomeOutcrops('desert', group, colliders, terrain, random);
}
