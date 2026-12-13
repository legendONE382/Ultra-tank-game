import * as THREE from 'three';
import { CamoType, MissionConfig } from './types';

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface PBRSet {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
}

const camoCache = new Map<CamoType, PBRSet>();
const singleCache = new Map<string, THREE.CanvasTexture>();
const decalCache = new Map<string, THREE.CanvasTexture>();

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  return [c, ctx];
}

function configureTex(
  canvas: HTMLCanvasElement,
  isColor: boolean,
  repeatX = 1,
  repeatY = 1,
  wrap: THREE.Wrapping = THREE.RepeatWrapping
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = wrap;
  tex.wrapT = wrap;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = 8;
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

const CAMO_PALETTES: Record<
  CamoType,
  { base: string; colors: string[]; dust: string; jagged: boolean; seed: number }
> = {
  desert_carc: {
    base: '#9f8b67',
    colors: ['#8c7755', '#b09d79', '#7d6949'],
    dust: 'rgba(186,161,120,0.22)',
    jagged: false,
    seed: 11,
  },
  nato_woodland: {
    base: '#49533b',
    colors: ['#4d3c2e', '#262825', '#3d4732'],
    dust: 'rgba(98,86,66,0.16)',
    jagged: false,
    seed: 22,
  },
  winter_alpine: {
    base: '#cfd6dc',
    colors: ['#545e54', '#9aa4ad', '#383f3d'],
    dust: 'rgba(232,238,244,0.25)',
    jagged: false,
    seed: 33,
  },
  urban_slate: {
    base: '#4b5154',
    colors: ['#33383b', '#636867', '#3f453f'],
    dust: 'rgba(118,110,98,0.16)',
    jagged: true,
    seed: 44,
  },
  opfor_desert: {
    base: '#8d7a58',
    colors: ['#6b5c42', '#525842', '#3c382f'],
    dust: 'rgba(176,149,110,0.24)',
    jagged: true,
    seed: 55,
  },
  opfor_tritone: {
    base: '#3d4c37',
    colors: ['#6b5f43', '#232622', '#4c5439'],
    dust: 'rgba(94,82,62,0.18)',
    jagged: true,
    seed: 66,
  },
  opfor_winter: {
    base: '#b8c0c6',
    colors: ['#3f4b3c', '#2b3033', '#7d878d'],
    dust: 'rgba(218,225,232,0.2)',
    jagged: true,
    seed: 77,
  },
  opfor_elite: {
    base: '#2b2f33',
    colors: ['#3f4347', '#1d2023', '#52322b'],
    dust: 'rgba(110,84,66,0.16)',
    jagged: true,
    seed: 88,
  },
};

export function getCamoPBR(camo: CamoType): PBRSet {
  const cached = camoCache.get(camo);
  if (cached) return cached;

  const size = 512;
  const pal = CAMO_PALETTES[camo];
  const rand = mulberry32(pal.seed * 997);

  const [cCol, ctxC] = makeCanvas(size, size);
  const [cBmp, ctxB] = makeCanvas(size, size);
  const [cRgh, ctxR] = makeCanvas(size, size);

  // Base fill
  ctxC.fillStyle = pal.base;
  ctxC.fillRect(0, 0, size, size);

  ctxB.fillStyle = '#808080';
  ctxB.fillRect(0, 0, size, size);

  // Matte CARC military paint ~0.78 roughness
  ctxR.fillStyle = '#c8c8c8';
  ctxR.fillRect(0, 0, size, size);

  // Draw organic or jagged camo blobs (tiled across boundaries for seamless wrapping)
  const blobCount = camo === 'desert_carc' ? 14 : 26;
  for (let i = 0; i < blobCount; i++) {
    const col = pal.colors[i % pal.colors.length];
    const cx = rand() * size;
    const cy = rand() * size;
    const rx = 45 + rand() * 88;
    const ry = 32 + rand() * 72;
    const rot = rand() * Math.PI * 2;

    const pts: Array<[number, number]> = [];
    const segs = pal.jagged ? 7 : 12;
    for (let s = 0; s < segs; s++) {
      const a = (s / segs) * Math.PI * 2;
      const rJitter = pal.jagged ? 0.55 + rand() * 0.7 : 0.72 + rand() * 0.42;
      pts.push([Math.cos(a) * rx * rJitter, Math.sin(a) * ry * rJitter]);
    }

    ctxC.fillStyle = col;
    ctxC.globalAlpha = camo === 'desert_carc' ? 0.36 : 0.9;
    for (let ox = -size; ox <= size; ox += size) {
      for (let oy = -size; oy <= size; oy += size) {
        if (cx + ox + rx < 0 || cx + ox - rx > size || cy + oy + ry < 0 || cy + oy - ry > size) continue;
        ctxC.save();
        ctxC.translate(cx + ox, cy + oy);
        ctxC.rotate(rot);
        ctxC.beginPath();
        if (pal.jagged) {
          pts.forEach(([px, py], idx) => (idx === 0 ? ctxC.moveTo(px, py) : ctxC.lineTo(px, py)));
          ctxC.closePath();
        } else {
          for (let s = 0; s < segs; s++) {
            const p0 = pts[s];
            const p1 = pts[(s + 1) % segs];
            const mx = (p0[0] + p1[0]) * 0.5;
            const my = (p0[1] + p1[1]) * 0.5;
            if (s === 0) {
              const prev = pts[segs - 1];
              ctxC.moveTo((prev[0] + p0[0]) * 0.5, (prev[1] + p0[1]) * 0.5);
            }
            ctxC.quadraticCurveTo(p0[0], p0[1], mx, my);
          }
          ctxC.closePath();
        }
        ctxC.fill();
        ctxC.restore();
      }
    }
  }
  ctxC.globalAlpha = 1;

  // Rolled Homogeneous Armor (RHA) micro-grain & subtle tonal mottling
  for (let i = 0; i < 4800; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 1 + rand() * 3.2;
    const v = rand();
    ctxC.fillStyle = v > 0.5 ? 'rgba(255,255,255,0.032)' : 'rgba(0,0,0,0.045)';
    ctxC.fillRect(x, y, r, r);

    const bv = Math.floor(110 + rand() * 36);
    ctxB.fillStyle = `rgb(${bv},${bv},${bv})`;
    ctxB.fillRect(x, y, r, r);

    const rv = Math.floor(178 + rand() * 52);
    ctxR.fillStyle = `rgb(${rv},${rv},${rv})`;
    ctxR.fillRect(x, y, r, r);
  }

  // Welded armor panel seams & subtle oil/rain streaking
  const grid = [128, 256, 384];
  ctxC.lineWidth = 2;
  ctxB.lineWidth = 2.5;
  ctxR.lineWidth = 2;
  for (const g of grid) {
    // Horizontal weld seam
    ctxC.strokeStyle = 'rgba(14,14,12,0.34)';
    ctxC.beginPath();
    ctxC.moveTo(0, g);
    ctxC.lineTo(size, g);
    ctxC.stroke();

    ctxC.strokeStyle = 'rgba(255,255,255,0.08)';
    ctxC.beginPath();
    ctxC.moveTo(0, g + 2);
    ctxC.lineTo(size, g + 2);
    ctxC.stroke();

    ctxB.strokeStyle = '#3c3c3c';
    ctxB.beginPath();
    ctxB.moveTo(0, g);
    ctxB.lineTo(size, g);
    ctxB.stroke();

    // Vertical weld seam
    ctxC.strokeStyle = 'rgba(14,14,12,0.28)';
    ctxC.beginPath();
    ctxC.moveTo(g, 0);
    ctxC.lineTo(g, size);
    ctxC.stroke();

    ctxB.strokeStyle = '#484848';
    ctxB.beginPath();
    ctxB.moveTo(g, 0);
    ctxB.lineTo(g, size);
    ctxB.stroke();

    // Bolts / rivets along seams
    for (let p = 18; p < size; p += 36) {
      for (const [bx, by] of [
        [p, g - 7],
        [p, g + 7],
        [g - 7, p],
      ]) {
        ctxC.fillStyle = 'rgba(0,0,0,0.28)';
        ctxC.beginPath();
        ctxC.arc(bx + 0.8, by + 0.8, 2.1, 0, Math.PI * 2);
        ctxC.fill();

        ctxC.fillStyle = 'rgba(220,220,210,0.16)';
        ctxC.beginPath();
        ctxC.arc(bx, by, 1.7, 0, Math.PI * 2);
        ctxC.fill();

        ctxB.fillStyle = '#d4d4d4';
        ctxB.beginPath();
        ctxB.arc(bx, by, 2.2, 0, Math.PI * 2);
        ctxB.fill();

        ctxR.fillStyle = '#909090';
        ctxR.beginPath();
        ctxR.arc(bx, by, 2.0, 0, Math.PI * 2);
        ctxR.fill();
      }
    }
  }

  // Vertical rain & oil grime streaks
  for (let i = 0; i < 65; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const len = 28 + rand() * 88;
    const grad = ctxC.createLinearGradient(x, y, x, y + len);
    grad.addColorStop(0, 'rgba(18,16,14,0.22)');
    grad.addColorStop(1, 'rgba(18,16,14,0)');
    ctxC.fillStyle = grad;
    ctxC.fillRect(x, y, 2 + rand() * 5, len);
  }

  // Chipped paint & bare steel battle scratches (shiny in roughness map!)
  for (let i = 0; i < 140; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const len = 4 + rand() * 18;
    const ang = (rand() - 0.5) * 1.4;
    const x2 = x + Math.cos(ang) * len;
    const y2 = y + Math.sin(ang) * len;

    ctxC.strokeStyle = rand() > 0.35 ? 'rgba(175,180,184,0.42)' : 'rgba(92,58,36,0.34)';
    ctxC.lineWidth = 0.8 + rand() * 1.1;
    ctxC.beginPath();
    ctxC.moveTo(x, y);
    ctxC.lineTo(x2, y2);
    ctxC.stroke();

    ctxB.strokeStyle = '#505050';
    ctxB.lineWidth = 1.2;
    ctxB.beginPath();
    ctxB.moveTo(x, y);
    ctxB.lineTo(x2, y2);
    ctxB.stroke();

    // Shiny scratched metal
    ctxR.strokeStyle = '#484848';
    ctxR.lineWidth = 1.6;
    ctxR.beginPath();
    ctxR.moveTo(x, y);
    ctxR.lineTo(x2, y2);
    ctxR.stroke();
  }

  // Subtle ambient dust speckles
  ctxC.fillStyle = pal.dust;
  for (let i = 0; i < 550; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 1 + rand() * 4;
    ctxC.beginPath();
    ctxC.arc(x, y, r, 0, Math.PI * 2);
    ctxC.fill();

    ctxR.fillStyle = 'rgba(242,242,242,0.35)';
    ctxR.fillRect(x, y, r * 1.5, r * 1.5);
  }

  const set: PBRSet = {
    map: configureTex(cCol, true, 1, 1),
    bumpMap: configureTex(cBmp, false, 1, 1),
    roughnessMap: configureTex(cRgh, false, 1, 1),
  };
  camoCache.set(camo, set);
  return set;
}

export function getTrackTextures(): { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture } {
  const key = 'track_map';
  if (singleCache.has(key)) {
    return {
      map: singleCache.get('track_map')!,
      bumpMap: singleCache.get('track_bump')!,
    };
  }

  const w = 256;
  const h = 512;
  const [cCol, ctxC] = makeCanvas(w, h);
  const [cBmp, ctxB] = makeCanvas(w, h);
  const rand = mulberry32(701);

  // Dark muddy steel base
  ctxC.fillStyle = '#262320';
  ctxC.fillRect(0, 0, w, h);
  ctxB.fillStyle = '#303030';
  ctxB.fillRect(0, 0, w, h);

  const links = 8;
  const lh = h / links;
  for (let i = 0; i < links; i++) {
    const y = i * lh;
    // Steel hinge gap
    ctxC.fillStyle = '#141210';
    ctxC.fillRect(0, y, w, 6);
    ctxB.fillStyle = '#121212';
    ctxB.fillRect(0, y, w, 6);

    // Metallic track plate body
    ctxC.fillStyle = '#3a3631';
    ctxC.fillRect(6, y + 6, w - 12, lh - 10);
    ctxB.fillStyle = '#909090';
    ctxB.fillRect(6, y + 6, w - 12, lh - 10);

    // Dual rubber chevron road pads (M1/T-90 style)
    for (const px of [24, w * 0.5 + 12]) {
      const pw = w * 0.5 - 36;
      ctxC.fillStyle = '#1e1d1c';
      ctxC.fillRect(px, y + 12, pw, lh - 22);
      ctxB.fillStyle = '#e8e8e8';
      ctxB.fillRect(px, y + 12, pw, lh - 22);

      // Center worn steel grouser edge
      ctxC.fillStyle = '#585652';
      ctxC.fillRect(px + 4, y + lh * 0.5 - 3, pw - 8, 6);
    }

    // Center guide tooth strip & worn bright outer end connectors
    ctxC.fillStyle = '#6f6c66';
    ctxC.fillRect(w * 0.5 - 7, y + 8, 14, lh - 14);
    ctxC.fillRect(2, y + 10, 12, lh - 18);
    ctxC.fillRect(w - 14, y + 10, 12, lh - 18);

    ctxB.fillStyle = '#ffffff';
    ctxB.fillRect(w * 0.5 - 6, y + 10, 12, lh - 18);

    // Packed mud/rust dust
    for (let k = 0; k < 28; k++) {
      ctxC.fillStyle = rand() > 0.5 ? 'rgba(108,86,60,0.32)' : 'rgba(155,155,150,0.18)';
      ctxC.fillRect(rand() * w, y + rand() * lh, 4 + rand() * 8, 3 + rand() * 5);
    }
  }

  const map = configureTex(cCol, true, 1, 1);
  const bumpMap = configureTex(cBmp, false, 1, 1);
  singleCache.set('track_map', map);
  singleCache.set('track_bump', bumpMap);
  return { map, bumpMap };
}

export function getGunmetalTexture(): { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture } {
  if (singleCache.has('gunmetal_map')) {
    return {
      map: singleCache.get('gunmetal_map')!,
      bumpMap: singleCache.get('gunmetal_bump')!,
    };
  }
  const s = 256;
  const [cCol, ctxC] = makeCanvas(s, s);
  const [cBmp, ctxB] = makeCanvas(s, s);
  const rand = mulberry32(419);

  ctxC.fillStyle = '#33363a';
  ctxC.fillRect(0, 0, s, s);
  ctxB.fillStyle = '#808080';
  ctxB.fillRect(0, 0, s, s);

  for (let i = 0; i < 600; i++) {
    const y = rand() * s;
    const v = Math.floor(38 + rand() * 44);
    ctxC.fillStyle = `rgba(${v},${v + 2},${v + 5},0.35)`;
    ctxC.fillRect(0, y, s, 1 + rand() * 1.5);

    const b = Math.floor(100 + rand() * 60);
    ctxB.fillStyle = `rgb(${b},${b},${b})`;
    ctxB.fillRect(0, y, s, 1);
  }

  const map = configureTex(cCol, true, 2, 2);
  const bumpMap = configureTex(cBmp, false, 2, 2);
  singleCache.set('gunmetal_map', map);
  singleCache.set('gunmetal_bump', bumpMap);
  return { map, bumpMap };
}

export function getGrilleTexture(): THREE.CanvasTexture {
  if (singleCache.has('grille')) return singleCache.get('grille')!;
  const s = 256;
  const [c, ctx] = makeCanvas(s, s);
  ctx.fillStyle = '#121314';
  ctx.fillRect(0, 0, s, s);

  // Horizontal armored louver slats
  for (let y = 0; y < s; y += 14) {
    const g = ctx.createLinearGradient(0, y, 0, y + 10);
    g.addColorStop(0, '#444644');
    g.addColorStop(0.55, '#2b2d2c');
    g.addColorStop(1, '#0d0e0f');
    ctx.fillStyle = g;
    ctx.fillRect(0, y + 2, s, 9);
  }

  // Vertical reinforcement ribs
  ctx.fillStyle = '#252725';
  for (let x = 0; x <= s; x += 64) {
    ctx.fillRect(x - 4, 0, 8, s);
  }

  // Soot darkening in center
  const rg = ctx.createRadialGradient(s / 2, s / 2, 10, s / 2, s / 2, s * 0.55);
  rg.addColorStop(0, 'rgba(0,0,0,0.45)');
  rg.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = rg;
  ctx.fillRect(0, 0, s, s);

  const tex = configureTex(c, true, 1, 1);
  singleCache.set('grille', tex);
  return tex;
}

export function getConcretePBR(tone: 'light' | 'desert' | 'dark' = 'light'): {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} {
  const key = `concrete_${tone}`;
  if (singleCache.has(key)) {
    return { map: singleCache.get(key)!, bumpMap: singleCache.get('concrete_bump')! };
  }
  const s = 512;
  const [c, ctx] = makeCanvas(s, s);
  const [cb, ctxB] = makeCanvas(s, s);
  const rand = mulberry32(tone === 'desert' ? 912 : tone === 'dark' ? 913 : 911);

  const base = tone === 'desert' ? '#9c8b70' : tone === 'dark' ? '#585a5c' : '#858682';
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, s, s);
  ctxB.fillStyle = '#808080';
  ctxB.fillRect(0, 0, s, s);

  for (let i = 0; i < 6000; i++) {
    const x = rand() * s;
    const y = rand() * s;
    const r = 1 + rand() * 3.5;
    ctx.fillStyle = rand() > 0.5 ? 'rgba(255,250,240,0.06)' : 'rgba(20,18,16,0.09)';
    ctx.fillRect(x, y, r, r);
    const b = Math.floor(85 + rand() * 85);
    ctxB.fillStyle = `rgb(${b},${b},${b})`;
    ctxB.fillRect(x, y, r, r);
  }

  // Formwork seams & tie holes
  ctx.strokeStyle = 'rgba(20,20,18,0.28)';
  ctx.lineWidth = 2;
  for (let y = 128; y < s; y += 128) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(s, y);
    ctx.stroke();
    ctxB.fillStyle = '#383838';
    ctxB.fillRect(0, y - 1, s, 3);
  }
  for (let x = 256; x < s; x += 256) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, s);
    ctx.stroke();
  }
  for (let y = 64; y < s; y += 128) {
    for (let x = 64; x < s; x += 128) {
      ctx.fillStyle = 'rgba(18,16,14,0.45)';
      ctx.beginPath();
      ctx.arc(x, y, 3.5, 0, Math.PI * 2);
      ctx.fill();
      // Rain stain streak below tie hole
      const g = ctx.createLinearGradient(x, y, x, y + 48);
      g.addColorStop(0, 'rgba(24,22,18,0.22)');
      g.addColorStop(1, 'rgba(24,22,18,0)');
      ctx.fillStyle = g;
      ctx.fillRect(x - 3, y + 2, 6, 48);
    }
  }

  // Weathering grime at bottom & top
  const bot = ctx.createLinearGradient(0, s * 0.72, 0, s);
  bot.addColorStop(0, 'rgba(25,22,18,0)');
  bot.addColorStop(1, 'rgba(25,22,18,0.34)');
  ctx.fillStyle = bot;
  ctx.fillRect(0, s * 0.72, s, s * 0.28);

  const map = configureTex(c, true, 1, 1);
  singleCache.set(key, map);
  if (!singleCache.has('concrete_bump')) {
    singleCache.set('concrete_bump', configureTex(cb, false, 1, 1));
  }
  return { map, bumpMap: singleCache.get('concrete_bump')! };
}

export function getCorrugatedTexture(baseColor: string): THREE.CanvasTexture {
  const key = `corr_${baseColor}`;
  if (singleCache.has(key)) return singleCache.get(key)!;
  const s = 256;
  const [c, ctx] = makeCanvas(s, s);
  const rand = mulberry32(baseColor.charCodeAt(1) * 131 + 17);
  ctx.fillStyle = baseColor;
  ctx.fillRect(0, 0, s, s);

  for (let x = 0; x < s; x += 16) {
    const g = ctx.createLinearGradient(x, 0, x + 16, 0);
    g.addColorStop(0, 'rgba(255,255,255,0.14)');
    g.addColorStop(0.45, 'rgba(0,0,0,0.0)');
    g.addColorStop(0.85, 'rgba(0,0,0,0.28)');
    g.addColorStop(1, 'rgba(255,255,255,0.06)');
    ctx.fillStyle = g;
    ctx.fillRect(x, 0, 16, s);
  }
  // Rust streaks
  for (let i = 0; i < 40; i++) {
    ctx.fillStyle = `rgba(92,48,24,${0.12 + rand() * 0.18})`;
    ctx.fillRect(rand() * s, rand() * s, 4 + rand() * 14, 10 + rand() * 45);
  }
  const tex = configureTex(c, true, 2, 1);
  singleCache.set(key, tex);
  return tex;
}

export function getRockTexture(): { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture } {
  if (singleCache.has('rock_map')) {
    return { map: singleCache.get('rock_map')!, bumpMap: singleCache.get('rock_bump')! };
  }
  const s = 256;
  const [c, ctx] = makeCanvas(s, s);
  const [cb, ctxB] = makeCanvas(s, s);
  const rand = mulberry32(3141);
  ctx.fillStyle = '#9b9b98';
  ctx.fillRect(0, 0, s, s);
  ctxB.fillStyle = '#808080';
  ctxB.fillRect(0, 0, s, s);

  for (let i = 0; i < 2400; i++) {
    const x = rand() * s;
    const y = rand() * s;
    const w = 3 + rand() * 16;
    const h = 2 + rand() * 9;
    const v = Math.floor(115 + rand() * 85);
    ctx.fillStyle = `rgba(${v},${v - 2},${v - 5},0.28)`;
    ctx.fillRect(x, y, w, h);
    ctxB.fillStyle = `rgb(${v},${v},${v})`;
    ctxB.fillRect(x, y, w, h);
  }
  // Fractures
  ctx.strokeStyle = 'rgba(30,28,26,0.36)';
  ctxB.strokeStyle = '#252525';
  for (let i = 0; i < 24; i++) {
    let x = rand() * s;
    let y = rand() * s;
    ctx.beginPath();
    ctxB.beginPath();
    ctx.moveTo(x, y);
    ctxB.moveTo(x, y);
    for (let k = 0; k < 5; k++) {
      x += (rand() - 0.5) * 44;
      y += (rand() - 0.5) * 32;
      ctx.lineTo(x, y);
      ctxB.lineTo(x, y);
    }
    ctx.lineWidth = 1.4;
    ctxB.lineWidth = 2;
    ctx.stroke();
    ctxB.stroke();
  }

  const map = configureTex(c, true, 1, 1);
  const bumpMap = configureTex(cb, false, 1, 1);
  singleCache.set('rock_map', map);
  singleCache.set('rock_bump', bumpMap);
  return { map, bumpMap };
}

export function getTerrainDetailBump(): THREE.CanvasTexture {
  if (singleCache.has('terrain_detail_bump')) return singleCache.get('terrain_detail_bump')!;
  const s = 512;
  const [c, ctx] = makeCanvas(s, s);
  const rand = mulberry32(5521);
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, s, s);
  for (let i = 0; i < 14000; i++) {
    const x = rand() * s;
    const y = rand() * s;
    const r = 1 + rand() * 4;
    const v = Math.floor(70 + rand() * 115);
    ctx.fillStyle = `rgba(${v},${v},${v},0.45)`;
    ctx.fillRect(x, y, r, r);
  }
  const tex = configureTex(c, false, 28, 28);
  singleCache.set('terrain_detail_bump', tex);
  return tex;
}

export function getBuildingFacadeTexture(
  variant: 'slate' | 'beige' | 'ruin'
): THREE.CanvasTexture {
  const key = `facade_${variant}`;
  if (singleCache.has(key)) return singleCache.get(key)!;
  const w = 256;
  const h = 512;
  const [c, ctx] = makeCanvas(w, h);
  const rand = mulberry32(
    variant === 'slate' ? 1201 : variant === 'beige' ? 1202 : 1203
  );

  const base =
    variant === 'slate'
      ? '#6b7075'
      : variant === 'beige'
        ? '#8f8778'
        : '#5a5956';
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, w, h);

  // Subtle concrete panel mottling
  for (let i = 0; i < 2200; i++) {
    const x = rand() * w;
    const y = rand() * h;
    ctx.fillStyle =
      rand() > 0.5 ? 'rgba(255,255,255,0.045)' : 'rgba(15,15,15,0.07)';
    ctx.fillRect(x, y, 2 + rand() * 5, 2 + rand() * 4);
  }

  // Horizontal prefab floor slab seams
  const floors = 6;
  const cols = 4;
  const fh = h / floors;
  const cw = w / cols;

  for (let r = 0; r < floors; r++) {
    const fy = r * fh;
    ctx.fillStyle = 'rgba(20,22,24,0.34)';
    ctx.fillRect(0, fy, w, 5);
    ctx.fillStyle = 'rgba(235,235,230,0.12)';
    ctx.fillRect(0, fy + 5, w, 3);

    // Street-level concrete arcade / shopfront shadow band
    const isGround = r === floors - 1;
    for (let col = 0; col < cols; col++) {
      const wx = col * cw + 12;
      const wy = fy + (isGround ? 14 : 20);
      const ww = cw - 24;
      const wh = isGround ? fh - 16 : fh - 38;

      // Exterior window lintel & concrete sill
      ctx.fillStyle = 'rgba(25,25,25,0.45)';
      ctx.fillRect(wx - 2, wy - 4, ww + 4, 4);
      ctx.fillStyle = 'rgba(220,218,210,0.28)';
      ctx.fillRect(wx - 3, wy + wh, ww + 6, 4);

      const broken = variant === 'ruin' ? rand() < 0.68 : rand() < 0.34;
      const dimWarm = !broken && !isGround && rand() < 0.08;

      if (broken) {
        // Blown-out pitch-black interior aperture with scorching above lintel
        ctx.fillStyle = '#111214';
        ctx.fillRect(wx, wy, ww, wh);
        const soot = ctx.createLinearGradient(wx, wy, wx, wy - 28);
        soot.addColorStop(0, 'rgba(12,11,10,0.58)');
        soot.addColorStop(1, 'rgba(12,11,10,0)');
        ctx.fillStyle = soot;
        ctx.fillRect(wx - 4, wy - 28, ww + 8, 28);
      } else if (dimWarm) {
        ctx.fillStyle = '#5c4d34';
        ctx.fillRect(wx, wy, ww, wh);
      } else {
        // Dusty slate-blue overcast glass pane reflection
        const gl = ctx.createLinearGradient(wx, wy, wx, wy + wh);
        gl.addColorStop(0, '#3a4854');
        gl.addColorStop(1, '#1f262c');
        ctx.fillStyle = gl;
        ctx.fillRect(wx, wy, ww, wh);
        // Subtle window mullion crossbars
        ctx.fillStyle = 'rgba(40,42,44,0.8)';
        ctx.fillRect(wx + ww * 0.48, wy, 2, wh);
        ctx.fillRect(wx, wy + wh * 0.42, ww, 2);
      }
    }
  }

  // Ground-level blast dust grime gradient
  const grime = ctx.createLinearGradient(0, h * 0.72, 0, h);
  grime.addColorStop(0, 'rgba(28,26,22,0)');
  grime.addColorStop(1, 'rgba(28,26,22,0.52)');
  ctx.fillStyle = grime;
  ctx.fillRect(0, h * 0.72, w, h * 0.28);

  const tex = configureTex(c, true, 1, 1);
  singleCache.set(key, tex);
  return tex;
}

export function getSmokestackTexture(): THREE.CanvasTexture {
  if (singleCache.has('smokestack')) return singleCache.get('smokestack')!;
  const [c, ctx] = makeCanvas(128, 256);
  ctx.fillStyle = '#73706a';
  ctx.fillRect(0, 0, 128, 256);
  // Iconic worn red/white industrial aviation warning bands at upper stack
  const bands = [
    [0, 32, '#8c3429'],
    [32, 30, '#bfb9ad'],
    [62, 32, '#8c3429'],
    [94, 28, '#bfb9ad'],
  ] as const;
  for (const [y, bh, col] of bands) {
    ctx.fillStyle = col;
    ctx.fillRect(0, y, 128, bh);
  }
  const soot = ctx.createLinearGradient(0, 0, 0, 60);
  soot.addColorStop(0, 'rgba(14,14,14,0.72)');
  soot.addColorStop(1, 'rgba(14,14,14,0)');
  ctx.fillStyle = soot;
  ctx.fillRect(0, 0, 128, 60);
  const tex = configureTex(c, true, 1, 1);
  singleCache.set('smokestack', tex);
  return tex;
}

export function getHazardStripeTexture(): THREE.CanvasTexture {
  if (singleCache.has('hazard')) return singleCache.get('hazard')!;
  const s = 256;
  const [c, ctx] = makeCanvas(s, s);
  ctx.fillStyle = '#c99322';
  ctx.fillRect(0, 0, s, s);
  ctx.fillStyle = '#1f1e1c';
  for (let i = -s; i < s * 2; i += 48) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + 24, 0);
    ctx.lineTo(i - s + 24, s);
    ctx.lineTo(i - s, s);
    ctx.closePath();
    ctx.fill();
  }
  // Grime
  const rand = mulberry32(821);
  for (let i = 0; i < 600; i++) {
    ctx.fillStyle = 'rgba(20,18,15,0.14)';
    ctx.fillRect(rand() * s, rand() * s, 3 + rand() * 6, 3 + rand() * 6);
  }
  const tex = configureTex(c, true, 2, 1);
  singleCache.set('hazard', tex);
  return tex;
}

export function getTacticalDecal(
  text: string,
  faction: 'ally' | 'enemy' | 'boss'
): THREE.CanvasTexture {
  const key = `${faction}_${text}`;
  if (decalCache.has(key)) return decalCache.get(key)!;
  const [c, ctx] = makeCanvas(256, 128);
  ctx.clearRect(0, 0, 256, 128);

  if (faction === 'ally') {
    // Authentic NATO tactical chevron + hull number stencil
    ctx.strokeStyle = 'rgba(235,232,218,0.82)';
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.moveTo(22, 86);
    ctx.lineTo(54, 42);
    ctx.lineTo(86, 86);
    ctx.stroke();

    ctx.fillStyle = 'rgba(235,232,218,0.85)';
    ctx.font = '700 54px "JetBrains Mono", monospace';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 102, 66);
  } else if (faction === 'boss') {
    ctx.fillStyle = 'rgba(186,44,36,0.9)';
    ctx.fillRect(16, 26, 224, 76);
    ctx.strokeStyle = 'rgba(245,236,216,0.85)';
    ctx.lineWidth = 4;
    ctx.strokeRect(20, 30, 216, 68);
    ctx.fillStyle = '#f5ede0';
    ctx.font = '700 52px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 128, 66);
  } else {
    // Eastern bloc bold tactical white stencil number with subtle crimson diamond
    ctx.fillStyle = 'rgba(176,46,38,0.84)';
    ctx.beginPath();
    ctx.moveTo(46, 30);
    ctx.lineTo(74, 64);
    ctx.lineTo(46, 98);
    ctx.lineTo(18, 64);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = 'rgba(238,236,228,0.86)';
    ctx.font = '700 58px "JetBrains Mono", monospace';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 92, 66);
  }

  // Slight stencil wear
  const rand = mulberry32(text.charCodeAt(0) * 97);
  ctx.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 90; i++) {
    ctx.fillStyle = `rgba(0,0,0,${0.15 + rand() * 0.35})`;
    ctx.fillRect(rand() * 256, rand() * 128, 2 + rand() * 4, 2 + rand() * 3);
  }
  ctx.globalCompositeOperation = 'source-over';

  const tex = configureTex(c, true, 1, 1, THREE.ClampToEdgeWrapping);
  decalCache.set(key, tex);
  return tex;
}

export function getParticleTexture(kind: 'smoke' | 'fire' | 'flash' | 'crater' | 'rut' | 'foliage'): THREE.CanvasTexture {
  const key = `part_${kind}`;
  if (singleCache.has(key)) return singleCache.get(key)!;

  const s = 256;
  const [c, ctx] = makeCanvas(s, s);
  const rand = mulberry32(kind.charCodeAt(0) * 333);

  if (kind === 'smoke') {
    ctx.clearRect(0, 0, s, s);
    for (let i = 0; i < 18; i++) {
      const a = rand() * Math.PI * 2;
      const dist = rand() * s * 0.2;
      const cx = s * 0.5 + Math.cos(a) * dist;
      const cy = s * 0.5 + Math.sin(a) * dist;
      const r = s * (0.18 + rand() * 0.2);
      const g = ctx.createRadialGradient(cx, cy, r * 0.08, cx, cy, r);
      const shade = Math.floor(200 + rand() * 55);
      g.addColorStop(0, `rgba(${shade},${shade},${shade},0.28)`);
      g.addColorStop(0.6, `rgba(${shade - 20},${shade - 20},${shade - 20},0.12)`);
      g.addColorStop(1, 'rgba(180,180,180,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (kind === 'fire') {
    const g = ctx.createRadialGradient(s / 2, s / 2, 4, s / 2, s / 2, s * 0.48);
    g.addColorStop(0, 'rgba(255,252,220,1)');
    g.addColorStop(0.28, 'rgba(255,196,72,0.92)');
    g.addColorStop(0.62, 'rgba(235,88,18,0.55)');
    g.addColorStop(1, 'rgba(90,18,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, s, s);
  } else if (kind === 'flash') {
    const g = ctx.createRadialGradient(s / 2, s / 2, 2, s / 2, s / 2, s * 0.5);
    g.addColorStop(0, 'rgba(255,255,245,1)');
    g.addColorStop(0.22, 'rgba(255,222,135,0.95)');
    g.addColorStop(0.55, 'rgba(255,130,30,0.38)');
    g.addColorStop(1, 'rgba(255,80,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, s, s);
  } else if (kind === 'crater') {
    const g = ctx.createRadialGradient(s / 2, s / 2, 8, s / 2, s / 2, s * 0.48);
    g.addColorStop(0, 'rgba(14,12,10,0.92)');
    g.addColorStop(0.45, 'rgba(28,23,18,0.78)');
    g.addColorStop(0.76, 'rgba(48,38,28,0.34)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, s, s);
    // Radial blast streaks
    for (let i = 0; i < 42; i++) {
      const a = rand() * Math.PI * 2;
      const l = s * (0.24 + rand() * 0.24);
      ctx.strokeStyle = 'rgba(20,16,12,0.4)';
      ctx.lineWidth = 2 + rand() * 4;
      ctx.beginPath();
      ctx.moveTo(s / 2, s / 2);
      ctx.lineTo(s / 2 + Math.cos(a) * l, s / 2 + Math.sin(a) * l);
      ctx.stroke();
    }
  } else if (kind === 'rut') {
    ctx.clearRect(0, 0, s, s);
    // Single track footprint with recessed cleats
    ctx.fillStyle = 'rgba(24,20,16,0.34)';
    ctx.fillRect(s * 0.14, 0, s * 0.72, s);
    for (let y = 8; y < s; y += 32) {
      ctx.fillStyle = 'rgba(14,11,8,0.52)';
      ctx.fillRect(s * 0.18, y, s * 0.28, 16);
      ctx.fillRect(s * 0.54, y, s * 0.28, 16);
    }
  } else if (kind === 'foliage') {
    ctx.clearRect(0, 0, s, s);
    for (let i = 0; i < 85; i++) {
      const a = rand() * Math.PI * 2;
      const d = Math.sqrt(rand()) * s * 0.39;
      const cx = s / 2 + Math.cos(a) * d;
      const cy = s / 2 + Math.sin(a) * d;
      const r = 10 + rand() * 18;
      const v = Math.floor(175 + rand() * 75);
      ctx.fillStyle = `rgba(${v},${v},${v},0.92)`;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const tex = configureTex(c, true, 1, 1, THREE.ClampToEdgeWrapping);
  singleCache.set(key, tex);
  return tex;
}

/**
 * Generates a realistic HDR-like equirectangular IBL environment map via PMREMGenerator
 * matching the mission's sky, sun disc, warm horizon haze, and ground bounce.
 */
export function buildMissionEnvironment(
  renderer: THREE.WebGLRenderer,
  mission: MissionConfig
): THREE.Texture {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();

  const envScene = new THREE.Scene();

  const skyGeo = new THREE.SphereGeometry(40, 32, 20);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    uniforms: {
      uTop: { value: new THREE.Color(mission.skyTopColor) },
      uHorizon: { value: new THREE.Color(mission.skyHorizonColor) },
      uGround: { value: new THREE.Color(mission.skyGroundColor) },
      uSunDir: { value: new THREE.Vector3(...mission.sunDirection).normalize() },
      uSunCol: { value: new THREE.Color(mission.sunColor) },
    },
    vertexShader: `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uTop;
      uniform vec3 uHorizon;
      uniform vec3 uGround;
      uniform vec3 uSunDir;
      uniform vec3 uSunCol;
      varying vec3 vDir;
      void main() {
        float h = vDir.y;
        vec3 col = h >= 0.0
          ? mix(uHorizon, uTop, pow(clamp(h, 0.0, 1.0), 0.55))
          : mix(uHorizon * 0.7, uGround, pow(clamp(-h, 0.0, 1.0), 0.45));
        float sunDot = max(dot(normalize(vDir), uSunDir), 0.0);
        col += uSunCol * pow(sunDot, 24.0) * 0.9;
        col += uSunCol * pow(sunDot, 280.0) * 4.5;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  envScene.add(new THREE.Mesh(skyGeo, skyMat));

  const rt = pmrem.fromScene(envScene, 0.025);
  rt.texture.userData.release = () => rt.dispose();
  skyGeo.dispose();
  skyMat.dispose();
  pmrem.dispose();
  return rt.texture;
}
