import * as THREE from 'three';
import { BiomeType, MissionConfig } from './types';

function hash2D(ix: number, iz: number, seed: number): number {
  let n =
    Math.imul(ix, 374761393) +
    Math.imul(iz, 668265263) +
    Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) | 0;
  n = Math.imul(n, 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function valueNoise(x: number, z: number, seed: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);

  const a = hash2D(ix, iz, seed);
  const b = hash2D(ix + 1, iz, seed);
  const c = hash2D(ix, iz + 1, seed);
  const d = hash2D(ix + 1, iz + 1, seed);

  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

function fbm(x: number, z: number, seed: number, octaves = 4): number {
  let sum = 0;
  let amp = 0.5;
  let freq = 1.0;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += valueNoise(x * freq, z * freq, seed + i * 101) * amp;
    norm += amp;
    freq *= 2.04;
    amp *= 0.48;
  }
  return sum / norm;
}

function distToSegmentSq(
  px: number,
  pz: number,
  ax: number,
  az: number,
  bx: number,
  bz: number
): number {
  const abx = bx - ax;
  const abz = bz - az;
  const lenSq = abx * abx + abz * abz;
  let t = lenSq < 1e-6 ? 0 : ((px - ax) * abx + (pz - az) * abz) / lenSq;
  if (t < 0) t = 0;
  else if (t > 1) t = 1;
  const dx = px - (ax + abx * t);
  const dz = pz - (az + abz * t);
  return dx * dx + dz * dz;
}

interface BiomeColors {
  low: [number, number, number];
  mid: [number, number, number];
  high: [number, number, number];
  rock: [number, number, number];
  road: [number, number, number];
  shoulder: [number, number, number];
  stripe: [number, number, number];
  hasAsphaltStripe: boolean;
}

const BIOME_PALETTES: Record<BiomeType, BiomeColors> = {
  desert: {
    low: [164, 134, 96],
    mid: [188, 156, 112],
    high: [148, 114, 80],
    rock: [110, 82, 58],
    road: [141, 120, 95],
    shoulder: [146, 120, 88],
    stripe: [198, 178, 128],
    hasAsphaltStripe: true,
  },
  woodland: {
    low: [74, 88, 52],
    mid: [90, 106, 62],
    high: [108, 112, 72],
    rock: [88, 86, 80],
    road: [68, 70, 68],
    shoulder: [96, 84, 64],
    stripe: [195, 192, 176],
    hasAsphaltStripe: true,
  },
  city: {
    low: [96, 98, 96],
    mid: [110, 112, 109],
    high: [86, 87, 86],
    rock: [68, 70, 72],
    road: [78, 81, 86],
    shoulder: [134, 132, 126],
    stripe: [218, 210, 180],
    hasAsphaltStripe: true,
  },
  steppe: {
    low: [82, 74, 58],
    mid: [108, 98, 74],
    high: [92, 86, 68],
    rock: [72, 70, 66],
    road: [62, 60, 56],
    shoulder: [78, 68, 54],
    stripe: [158, 148, 128],
    hasAsphaltStripe: false,
  },
  alpine: {
    low: [196, 206, 216],
    mid: [218, 226, 234],
    high: [230, 236, 242],
    rock: [76, 82, 90],
    road: [108, 114, 122],
    shoulder: [154, 162, 170],
    stripe: [204, 190, 140],
    hasAsphaltStripe: false,
  },
  citadel: {
    low: [78, 62, 50],
    mid: [104, 80, 62],
    high: [88, 66, 52],
    rock: [56, 48, 44],
    road: [52, 48, 46],
    shoulder: [84, 66, 52],
    stripe: [176, 132, 78],
    hasAsphaltStripe: true,
  },
};

export class TerrainSystem {
  private static cache = new Map<
    number,
    {
      heights: Float32Array;
      color: HTMLCanvasElement;
      minimap: HTMLCanvasElement;
    }
  >();
  public readonly worldSize: number;
  public readonly playableHalf: number;
  public readonly mesh: THREE.Mesh;
  public readonly distantMesh: THREE.Mesh;
  public readonly minimapCanvas: HTMLCanvasElement;
  private readonly seed: number;
  private readonly biome: BiomeType;
  private readonly site: MissionConfig['site'];
  private readonly road: Array<[number, number]>;
  private readonly crossRoads: Array<Array<[number, number]>>;
  private readonly spawn: { x: number; z: number };
  private readonly heightAmp: number;
  private readonly albedoTex: THREE.CanvasTexture;
  private readonly segments = 112;
  private readonly heights: Float32Array;
  private detailTexture?: THREE.Texture;

  constructor(mission: MissionConfig) {
    this.worldSize = mission.worldSize;
    this.playableHalf = mission.worldSize * 0.42;
    this.seed = mission.seed;
    this.biome = mission.biome;
    this.site = mission.site;
    this.spawn = { x: mission.playerSpawn.x, z: mission.playerSpawn.z };

    // Smoothly subdivide road polyline and optional urban cross-streets
    this.road = this.subdivideRoad(mission.roadPoints);
    this.crossRoads = (mission.crossRoads ?? []).map((line) =>
      this.subdivideRoad(line)
    );

    this.heightAmp =
      this.biome === 'city'
        ? 0.55
        : this.biome === 'alpine'
          ? 9.5
          : this.biome === 'woodland'
            ? 7.8
            : this.biome === 'desert'
              ? 6.6
              : this.biome === 'citadel'
                ? 6.2
                : 5.5;

    const cached = TerrainSystem.cache.get(this.seed);
    this.heights =
      cached?.heights ?? new Float32Array((this.segments + 1) ** 2);
    if (!cached) {
      for (let z = 0; z <= this.segments; z++)
        for (let x = 0; x <= this.segments; x++) {
          this.heights[z * (this.segments + 1) + x] = this.generateHeight(
            (x / this.segments - 0.5) * this.worldSize,
            (z / this.segments - 0.5) * this.worldSize
          );
        }
      const foundations: Record<string, [number, number]> = {
        compound: [10, 5],
        warehouse: [10, 6.6],
        ruin_house: [6, 4.5],
        container: [4, 1.8],
        silo: [4.6, 4.6],
        smokestack: [4.8, 4.8],
        cooling_tower: [14, 14],
        apartment_tall: [13, 10],
        apartment_ruin: [13, 10],
        monument: [6.5, 6.5],
        radar: [2.2, 3.5],
        depot: [4.6, 3.5],
        bunker: [4.6, 4.6],
        command: [7, 5.25],
      };
      const cell = this.worldSize / this.segments;
      for (const site of [...mission.structures, ...mission.enemies]) {
        const dims = foundations[site.kind];
        if (!dims) continue;
        const ground = this.getHeight(site.x, site.z),
          radius = Math.hypot(...dims) + 6;
        const c = Math.cos(site.yaw),
          s = Math.sin(site.yaw);
        const index = (v: number) =>
          Math.max(
            0,
            Math.min(
              this.segments,
              Math.round((v + this.worldSize * 0.5) / cell)
            )
          );
        for (let j = index(site.z - radius); j <= index(site.z + radius); j++)
          for (
            let i = index(site.x - radius);
            i <= index(site.x + radius);
            i++
          ) {
            const dx = i * cell - this.worldSize * 0.5 - site.x,
              dz = j * cell - this.worldSize * 0.5 - site.z;
            const edge = Math.max(
              Math.abs(dx * c - dz * s) - dims[0],
              Math.abs(dx * s + dz * c) - dims[1]
            );
            const weight = 1 - smoothstep(0, 5, edge),
              k = j * (this.segments + 1) + i;
            this.heights[k] += (ground - this.heights[k]) * weight;
          }
      }
    }
    const { tex, minimap } = cached
      ? { tex: new THREE.CanvasTexture(cached.color), minimap: cached.minimap }
      : this.buildTerrainTexture();
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 2;
    if (!cached) {
      if (TerrainSystem.cache.size >= 2)
        TerrainSystem.cache.delete(TerrainSystem.cache.keys().next().value!);
      TerrainSystem.cache.set(this.seed, {
        heights: this.heights,
        color: tex.image as HTMLCanvasElement,
        minimap,
      });
    }
    this.albedoTex = tex;
    this.minimapCanvas = minimap;

    this.mesh = this.buildMainMesh();
    this.distantMesh = this.buildDistantMountains(mission);
    this.distantMesh.visible = false;
  }

  private subdivideRoad(pts: Array<[number, number]>): Array<[number, number]> {
    if (pts.length < 2) return pts;
    const curve = new THREE.CatmullRomCurve3(
      pts.map(([x, z]) => new THREE.Vector3(x, 0, z))
    );
    const sampled = curve.getPoints(36);
    return sampled.map((v) => [v.x, v.z]);
  }

  public getRoadPoints(): Array<[number, number]> {
    return this.road;
  }

  public getRoadDistance(x: number, z: number): number {
    let minSq = Infinity;
    const road = this.road;
    for (let i = 0; i < road.length - 1; i++) {
      const a = road[i];
      const b = road[i + 1];
      const dSq = distToSegmentSq(x, z, a[0], a[1], b[0], b[1]);
      if (dSq < minSq) minSq = dSq;
    }
    for (let c = 0; c < this.crossRoads.length; c++) {
      const cr = this.crossRoads[c];
      for (let i = 0; i < cr.length - 1; i++) {
        const a = cr[i];
        const b = cr[i + 1];
        const dSq = distToSegmentSq(x, z, a[0], a[1], b[0], b[1]);
        if (dSq < minSq) minSq = dSq;
      }
    }
    return Math.sqrt(minSq);
  }

  public getHeight(x: number, z: number): number {
    const n = this.segments,
      stride = n + 1;
    const u = Math.min(n, Math.max(0, (x / this.worldSize + 0.5) * n));
    const v = Math.min(n, Math.max(0, (z / this.worldSize + 0.5) * n));
    const ix = Math.min(n - 1, Math.floor(u)),
      iz = Math.min(n - 1, Math.floor(v));
    const fx = u - ix,
      fz = v - iz,
      i = iz * stride + ix,
      grid = this.heights;
    // Use the same diagonal as PlaneGeometry, so tracks rest on the rendered triangles.
    return fx + fz <= 1
      ? grid[i] +
          fx * (grid[i + 1] - grid[i]) +
          fz * (grid[i + stride] - grid[i])
      : grid[i + stride + 1] +
          (1 - fx) * (grid[i + stride] - grid[i + stride + 1]) +
          (1 - fz) * (grid[i + 1] - grid[i + stride + 1]);
  }

  public trace(
    a: { x: number; y: number; z: number },
    b: { x: number; y: number; z: number },
    padding = 0
  ): number {
    const dx = b.x - a.x,
      dy = b.y - a.y,
      dz = b.z - a.z,
      half = this.worldSize * 0.5,
      cell = this.worldSize / this.segments;
    let t = 0,
      above = a.y - this.getHeight(a.x, a.z) - padding;
    if (above <= 0) return 0;
    // Walk grid edges and triangle diagonals. Between them the terrain is exactly linear.
    for (let n = 0; t < 1 && n < 700; n++) {
      const x = a.x + dx * (t + 1e-8),
        z = a.z + dz * (t + 1e-8);
      const gx = Math.floor((x + half) / cell),
        gz = Math.floor((z + half) / cell);
      let end = 1;
      if (Math.abs(dx) > 1e-8)
        end = Math.min(end, ((gx + (dx > 0 ? 1 : 0)) * cell - half - a.x) / dx);
      if (Math.abs(dz) > 1e-8)
        end = Math.min(end, ((gz + (dz > 0 ? 1 : 0)) * cell - half - a.z) / dz);
      if (Math.abs(dx + dz) > 1e-8) {
        const diagonal =
          ((gx + gz + 1) * cell - this.worldSize - a.x - a.z) / (dx + dz);
        if (diagonal > t + 1e-8) end = Math.min(end, diagonal);
      }
      end = Math.min(1, Math.max(end, t + 1e-7));
      const next =
        a.y +
        dy * end -
        this.getHeight(a.x + dx * end, a.z + dz * end) -
        padding;
      if (next <= 0) return t + ((end - t) * above) / (above - next);
      t = end;
      above = next;
    }
    return Infinity;
  }

  private generateHeight(x: number, z: number): number {
    const scale = 0.0082;
    const n1 = fbm(x * scale + 10.3, z * scale - 7.1, this.seed, 4);
    const n2 = fbm(
      x * scale * 2.7 - 3.4,
      z * scale * 2.7 + 12.8,
      this.seed + 503,
      3
    );

    // Base tactical hills
    let h = (n1 - 0.48) * this.heightAmp * 1.9 + (n2 - 0.5) * 1.85;

    // Gentle flattening along road corridor for realistic convoy movement
    const roadDist = this.getRoadDistance(x, z);
    const roadFlat = smoothstep(5.5, 19.0, roadDist);
    h = h * (0.25 + 0.75 * roadFlat);

    // Slight elevated command ridge at player spawn so initial vista overlooks the battlefield!
    const dSpawn = Math.hypot(x - this.spawn.x, z - this.spawn.z);
    if (dSpawn < 36) {
      const sp = 1 - smoothstep(10, 36, dSpawn);
      h = h * (1 - sp * 0.7) + 2.6 * sp * 0.7;
    }

    if (this.site) return h * (this.site === 'salt' ? 0.2 : 0.12);
    if (this.biome === 'city') {
      // Flat graded metropolitan basin with gentle rubble embankments beyond city blocks
      const edgeDist = Math.max(Math.abs(x), Math.abs(z));
      if (edgeDist > this.playableHalf + 6) {
        const t = Math.min(1.2, (edgeDist - (this.playableHalf + 6)) / 52);
        return h * 0.25 + t * t * 8.0;
      }
      return h * 0.18;
    }

    // Dramatic perimeter canyon walls / mountain ridges enclosing battlefield
    const edgeDist = Math.max(Math.abs(x), Math.abs(z));
    const ridgeStart = this.playableHalf - 16;
    if (edgeDist > ridgeStart) {
      const t = Math.min(1.5, (edgeDist - ridgeStart) / 62);
      const ridgeNoise =
        0.65 + 0.7 * fbm(x * 0.015, z * 0.015, this.seed + 911, 3);
      h += Math.pow(t, 1.75) * 34.0 * ridgeNoise;
    }

    // Extra subtle side ridges to frame central valley
    const sideDist = Math.abs(x);
    if (sideDist > 118) {
      const st = smoothstep(118, 220, sideDist);
      const rn = 0.55 + 0.7 * valueNoise(x * 0.02, z * 0.016, this.seed + 307);
      h += st * st * 22.0 * rn;
    }

    return h;
  }

  public getNormal(
    x: number,
    z: number,
    out = new THREE.Vector3()
  ): THREE.Vector3 {
    const eps = 1.1;
    const hL = this.getHeight(x - eps, z);
    const hR = this.getHeight(x + eps, z);
    const hD = this.getHeight(x, z - eps);
    const hU = this.getHeight(x, z + eps);
    return out.set(hL - hR, 2 * eps, hD - hU).normalize();
  }

  public getSlope(x: number, z: number): number {
    const n = this.getNormal(x, z);
    return 1 - n.y; // 0 = flat, ~0.3+ = steep cliff
  }

  private buildTerrainTexture(): {
    tex: THREE.CanvasTexture;
    minimap: HTMLCanvasElement;
  } {
    const res = 384;
    const canvas = document.createElement('canvas');
    canvas.width = res;
    canvas.height = res;
    const ctx = canvas.getContext('2d')!;
    const img = ctx.createImageData(res, res);
    const data = img.data;

    const pal: BiomeColors =
      this.site === 'salt'
        ? {
            low: [151, 160, 153],
            mid: [176, 182, 166],
            high: [159, 170, 158],
            rock: [117, 126, 120],
            road: [103, 108, 101],
            shoulder: [160, 164, 152],
            stripe: [194, 196, 168],
            hasAsphaltStripe: false,
          }
        : this.site === 'harbor'
          ? {
              low: [96, 108, 102],
              mid: [113, 121, 110],
              high: [80, 94, 86],
              rock: [64, 76, 73],
              road: [73, 83, 81],
              shoulder: [122, 126, 113],
              stripe: [203, 185, 117],
              hasAsphaltStripe: true,
            }
          : BIOME_PALETTES[this.biome];
    const half = this.worldSize * 0.5;

    // Precompute height grid once for ultra-fast slope & road rendering
    const hGrid = new Float32Array(res * res);
    for (let py = 0; py < res; py++) {
      const vz = -half + (py / (res - 1)) * this.worldSize;
      const row = py * res;
      for (let px = 0; px < res; px++) {
        const vx = -half + (px / (res - 1)) * this.worldSize;
        hGrid[row + px] = this.getHeight(vx, vz);
      }
    }
    const cellM = this.worldSize / (res - 1);

    for (let py = 0; py < res; py++) {
      const vz = -half + (py / (res - 1)) * this.worldSize;
      const row = py * res;
      const pyNext = Math.min(res - 1, py + 2);
      for (let px = 0; px < res; px++) {
        const vx = -half + (px / (res - 1)) * this.worldSize;
        const pxNext = Math.min(res - 1, px + 2);

        const h = hGrid[row + px];
        const dhx = hGrid[row + pxNext] - h;
        const dhz = hGrid[pyNext * res + px] - h;
        const slope = Math.min(
          1,
          Math.sqrt(dhx * dhx + dhz * dhz) / (cellM * 2)
        );

        const patch = fbm(
          vx * 0.028 + 4.1,
          vz * 0.028 - 9.3,
          this.seed + 77,
          3
        );
        const grain = valueNoise(vx * 0.36, vz * 0.36, this.seed + 181);
        const fine = hash2D(px, py, this.seed + 999);

        // Blend low -> mid -> high
        const tH = Math.max(
          0,
          Math.min(1, (h + 4) / 14 + (patch - 0.5) * 0.55)
        );
        let r: number;
        let g: number;
        let b: number;
        if (tH < 0.5) {
          const u = tH * 2;
          r = pal.low[0] + (pal.mid[0] - pal.low[0]) * u;
          g = pal.low[1] + (pal.mid[1] - pal.low[1]) * u;
          b = pal.low[2] + (pal.mid[2] - pal.low[2]) * u;
        } else {
          const u = (tH - 0.5) * 2;
          r = pal.mid[0] + (pal.high[0] - pal.mid[0]) * u;
          g = pal.mid[1] + (pal.high[1] - pal.mid[1]) * u;
          b = pal.mid[2] + (pal.high[2] - pal.mid[2]) * u;
        }

        // Blend dark soil patches in valleys
        const dirtPatch = smoothstep(
          0.58,
          0.78,
          fbm(vx * 0.045, vz * 0.045, this.seed + 404, 2)
        );
        if (dirtPatch > 0.01 && this.biome !== 'alpine') {
          r = r * (1 - dirtPatch * 0.35) + pal.shoulder[0] * dirtPatch * 0.35;
          g = g * (1 - dirtPatch * 0.35) + pal.shoulder[1] * dirtPatch * 0.35;
          b = b * (1 - dirtPatch * 0.35) + pal.shoulder[2] * dirtPatch * 0.35;
        }

        // Steep cliff rock exposure
        const rockMix = smoothstep(0.22, 0.55, slope + (patch - 0.5) * 0.14);
        r = r * (1 - rockMix) + pal.rock[0] * rockMix;
        g = g * (1 - rockMix) + pal.rock[1] * rockMix;
        b = b * (1 - rockMix) + pal.rock[2] * rockMix;

        // Central paved stone plaza in urban city mission
        if (this.biome === 'city') {
          const plazaD = Math.hypot(vx, vz);
          if (plazaD < 28) {
            const tile =
              (Math.floor(vx / 3.5) + Math.floor(vz / 3.5)) % 2 === 0
                ? 1.05
                : 0.94;
            const ringAccent =
              Math.abs(plazaD - 24) < 1.2 || Math.abs(plazaD - 14) < 0.9;
            r = (ringAccent ? 142 : 112) * tile;
            g = (ringAccent ? 138 : 110) * tile;
            b = (ringAccent ? 128 : 106) * tile;
          }
        }

        // Road rendering with wide urban boulevards or highway dusty shoulders
        const isCity = this.biome === 'city';
        const roadOuter = isCity ? 18.0 : 11.5;
        const rd = this.getRoadDistance(vx, vz);
        if (rd < roadOuter) {
          const curbEdge = isCity ? 12.6 : 5.4;
          const shMix =
            1 -
            smoothstep(
              curbEdge,
              roadOuter - 0.3,
              rd + (grain - 0.5) * (isCity ? 0.35 : 1.4)
            );
          r = r * (1 - shMix) + pal.shoulder[0] * shMix;
          g = g * (1 - shMix) + pal.shoulder[1] * shMix;
          b = b * (1 - shMix) + pal.shoulder[2] * shMix;

          const asphaltHalf = isCity ? 11.4 : 5.0;
          const roadMix =
            1 -
            smoothstep(
              asphaltHalf - 0.8,
              asphaltHalf + 0.7,
              rd + (grain - 0.5) * (isCity ? 0.25 : 0.8)
            );
          r = r * (1 - roadMix) + pal.road[0] * roadMix;
          g = g * (1 - roadMix) + pal.road[1] * roadMix;
          b = b * (1 - roadMix) + pal.road[2] * roadMix;

          // Subtle darker tire ruts on road
          const rutDist = Math.abs(rd - 2.1);
          if (rutDist < 0.7 && roadMix > 0.7) {
            r *= 0.86;
            g *= 0.86;
            b *= 0.86;
          }

          // Faded dashed centerline
          if (pal.hasAsphaltStripe && rd < 0.32 && roadMix > 0.85) {
            const dash = Math.sin((vz + vx * 0.3) * 0.55);
            if (dash > 0.1 && fine > 0.18) {
              r = r * 0.3 + pal.stripe[0] * 0.7;
              g = g * 0.3 + pal.stripe[1] * 0.7;
              b = b * 0.3 + pal.stripe[2] * 0.7;
            }
          }
        }

        // Micro-variation grain so surfaces never look flat
        const lum = 0.9 + grain * 0.14 + (fine - 0.5) * 0.09;
        const idx = (py * res + px) * 4;
        data[idx] = Math.max(0, Math.min(255, Math.floor(r * lum)));
        data[idx + 1] = Math.max(0, Math.min(255, Math.floor(g * lum)));
        data[idx + 2] = Math.max(0, Math.min(255, Math.floor(b * lum)));
        data[idx + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    if (this.biome === 'city') {
      // Paint road markings into the shared ground atlas instead of adding decal draw calls.
      const px = (n: number) => ((n + half) / this.worldSize) * res;
      const unit = res / this.worldSize;
      ctx.fillStyle = 'rgba(205,201,183,.6)';
      for (const center of [-96, 0, 96])
        for (const dz of [-15, 15]) {
          for (let lane = -9; lane < 10; lane += 2.7)
            ctx.fillRect(px(lane), px(center + dz), 1.3 * unit, 4.4 * unit);
        }
      ctx.strokeStyle = 'rgba(202,180,113,.65)';
      ctx.lineWidth = 0.7;
      for (const x of [-0.65, 0.65]) {
        ctx.beginPath();
        ctx.moveTo(px(x), 0);
        ctx.lineTo(px(x), res);
        ctx.stroke();
      }
      ctx.fillStyle = 'rgba(128,132,126,.6)';
      for (let z = -190; z < 190; z += 18) {
        ctx.fillRect(px(-12), px(z), 1.3 * unit, 5 * unit);
        ctx.fillRect(px(12), px(z), 1.3 * unit, 5 * unit);
      }
    }

    // Also render a compact muted tactical contour canvas for the HUD minimap
    const mm = document.createElement('canvas');
    mm.width = 160;
    mm.height = 160;
    const mctx = mm.getContext('2d')!;
    mctx.fillStyle = '#0e1614';
    mctx.fillRect(0, 0, 160, 160);
    mctx.globalAlpha = 0.42;
    mctx.drawImage(canvas, 0, 0, 160, 160);
    mctx.globalAlpha = 1;
    // Draw crisp tactical road line on minimap
    mctx.strokeStyle = 'rgba(220,210,175,0.42)';
    mctx.lineWidth = 2.2;
    mctx.beginPath();
    this.road.forEach(([rx, rz], i) => {
      const mx = ((rx + half) / this.worldSize) * 160;
      const my = ((rz + half) / this.worldSize) * 160;
      if (i === 0) mctx.moveTo(mx, my);
      else mctx.lineTo(mx, my);
    });
    mctx.stroke();
    for (const cr of this.crossRoads) {
      mctx.beginPath();
      cr.forEach(([rx, rz], i) => {
        const mx = ((rx + half) / this.worldSize) * 160;
        const my = ((rz + half) / this.worldSize) * 160;
        if (i === 0) mctx.moveTo(mx, my);
        else mctx.lineTo(mx, my);
      });
      mctx.stroke();
    }

    // Subtle elevation contour lines on minimap
    mctx.strokeStyle = 'rgba(130,190,155,0.12)';
    mctx.lineWidth = 1;
    for (let g = 32; g < 160; g += 32) {
      mctx.beginPath();
      mctx.moveTo(g, 0);
      mctx.lineTo(g, 160);
      mctx.moveTo(0, g);
      mctx.lineTo(160, g);
      mctx.stroke();
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.needsUpdate = true;
    return { tex, minimap: mm };
  }

  private buildMainMesh(): THREE.Mesh {
    const segs = this.segments;
    const geo = new THREE.PlaneGeometry(
      this.worldSize,
      this.worldSize,
      segs,
      segs
    );
    geo.rotateX(-Math.PI / 2);

    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      pos.setY(i, this.heights[i]);
    }
    geo.computeVertexNormals();

    const mat = new THREE.MeshStandardMaterial({
      map: this.albedoTex,
      roughness: this.biome === 'alpine' ? 0.86 : 0.94,
      metalness: 0.02,
      envMapIntensity: 0.65,
    });

    this.detailTexture = new THREE.TextureLoader().load(
      this.biome === 'city' || this.biome === 'steppe'
        ? '/images/asphalt.webp'
        : '/images/gravel.webp'
    );
    this.detailTexture.wrapS = this.detailTexture.wrapT = THREE.RepeatWrapping;
    this.detailTexture.repeat.set(72, 72);
    this.detailTexture.anisotropy = 2;
    mat.bumpMap = this.detailTexture;
    mat.bumpScale = 0.095;
    mat.aoMap = this.detailTexture;
    mat.aoMapIntensity = 0.8;
    const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true;
    mesh.castShadow = false;
    mesh.name = 'terrain';
    return mesh;
  }

  private buildDistantMountains(mission: MissionConfig): THREE.Mesh {
    // Massive outer mountain ring (radius ~260m..560m) so horizon feels monumental and infinite
    const outerSize = this.worldSize * 2.5;
    const segs = 52;
    const geo = new THREE.PlaneGeometry(outerSize, outerSize, segs, segs);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    const half = this.worldSize * 0.48;

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const d = Math.max(Math.abs(x), Math.abs(z));
      if (d < half) {
        pos.setY(i, -12);
      } else {
        const t = Math.min(1, (d - half) / 280);
        const ridge = fbm(x * 0.0055, z * 0.0055, this.seed + 2021, 4);
        const peak = Math.pow(ridge, 1.35) * 115 * smoothstep(0, 0.55, t);
        pos.setY(i, 12 + peak);
      }
    }
    geo.computeVertexNormals();

    const col = new THREE.Color(mission.skyGroundColor).lerp(
      new THREE.Color(mission.fogColor),
      0.38
    );
    const mat = new THREE.MeshStandardMaterial({
      color: col,
      roughness: 0.96,
      metalness: 0.0,
      envMapIntensity: 0.5,
    });
    const m = new THREE.Mesh(geo, mat);
    m.receiveShadow = false;
    m.castShadow = false;
    return m;
  }

  public dispose(): void {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
    this.distantMesh.geometry.dispose();
    (this.distantMesh.material as THREE.Material).dispose();
    this.albedoTex.dispose();
    this.detailTexture?.dispose();
  }
}
