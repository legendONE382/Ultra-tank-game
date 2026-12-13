import * as THREE from 'three';
import { CamoType, EnemyUnitKind } from './types';
import { buildFieldUnit } from './fieldUnits';
import {
  getCamoPBR,
  getConcretePBR,
  getGrilleTexture,
  getGunmetalTexture,
  getHazardStripeTexture,
  getTacticalDecal,
  getTrackTextures,
} from './textures';

export interface WheelRef {
  mesh: THREE.Object3D;
  baseY: number;
  localX: number;
  localZ: number;
  radius: number;
  side: -1 | 1;
}

export interface TankRig {
  root: THREE.Group;
  hullGroup: THREE.Group; // pitches/rolls with suspension
  turretGroup: THREE.Group; // rotates around Y (yaw)
  gunPivot: THREE.Group; // rotates around X (pitch)
  recoilGroup: THREE.Group; // slides along +Z when firing
  muzzleNode: THREE.Object3D; // world position of barrel tip
  mgMuzzleNode: THREE.Object3D | null;
  citvNode: THREE.Object3D | null;
  radarDish: THREE.Object3D | null;
  leftWheels: WheelRef[];
  rightWheels: WheelRef[];
  leftDriveWheels: THREE.Object3D[];
  rightDriveWheels: THREE.Object3D[];
  leftTrackTex: THREE.CanvasTexture | null;
  rightTrackTex: THREE.CanvasTexture | null;
  antennas: THREE.Object3D[];
  exhaustNodes: THREE.Object3D[];
  barrelGlowMat: THREE.MeshStandardMaterial | null;
  armorMaterials: THREE.MeshStandardMaterial[];
  thermalMaterials: THREE.MeshStandardMaterial[];
  charredParts: THREE.Mesh[];
  beaconMat: THREE.MeshStandardMaterial | null;
  hullHalfWidth: number;
  hullHalfLength: number;
  turretHeight: number;
}

function makeArmorMat(camo: CamoType, tint = 0xffffff, metalness = 0.24, roughness = 0.86): THREE.MeshStandardMaterial {
  const pbr = getCamoPBR(camo);
  return new THREE.MeshStandardMaterial({
    color: tint,
    map: pbr.map,
    bumpMap: pbr.bumpMap,
    bumpScale: 0.045,
    roughnessMap: pbr.roughnessMap,
    roughness,
    metalness,
    envMapIntensity: 0.92,
  });
}

function makeGunmetalMat(tint = 0xffffff, metalness = 0.72, roughness = 0.42): THREE.MeshStandardMaterial {
  const gm = getGunmetalTexture();
  return new THREE.MeshStandardMaterial({
    color: tint,
    map: gm.map,
    bumpMap: gm.bumpMap,
    bumpScale: 0.03,
    metalness,
    roughness,
    envMapIntensity: 1.05,
  });
}

function makeRubberMat(): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color: 0x1e1d1b,
    roughness: 0.94,
    metalness: 0.05,
    envMapIntensity: 0.4,
  });
}

function makeOpticMat(color: number, emissive = 0x000000, emissiveInt = 0.35): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color,
    emissive,
    emissiveIntensity: emissiveInt,
    roughness: 0.08,
    metalness: 0.85,
    envMapIntensity: 1.6,
  });
}

function shadow<T extends THREE.Object3D>(obj: T, cast = true, receive = true): T {
  obj.castShadow = cast;
  obj.receiveShadow = receive;
  return obj;
}

/**
 * Normalizes world-scale UVs on ExtrudeGeometry so camo textures always render crisply
 * without stretching along any axis.
 */
function normalizeBoxUVs(geo: THREE.BufferGeometry, scale = 0.26): void {
  geo.computeVertexNormals();
  const pos = geo.attributes.position;
  const norm = geo.attributes.normal;
  const uv = geo.attributes.uv;
  if (!pos || !norm || !uv) return;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const nx = Math.abs(norm.getX(i));
    const ny = Math.abs(norm.getY(i));
    const nz = Math.abs(norm.getZ(i));
    if (ny >= nx && ny >= nz) {
      uv.setXY(i, x * scale + 0.5, z * scale + 0.5);
    } else if (nx >= nz) {
      uv.setXY(i, z * scale + 0.5, y * scale + 0.5);
    } else {
      uv.setXY(i, x * scale + 0.5, y * scale + 0.5);
    }
  }
  uv.needsUpdate = true;
}

/**
 * Builds a realistic continuous closed-loop tank track belt geometry
 * with proper outer/inner thickness and exact arc-length UVs for scrolling treads.
 */
function createTrackLoopGeometry(
  width: number,
  thickness: number,
  frontZ: number,
  rearZ: number,
  topY: number,
  botY: number,
  frontIdlerY: number,
  rearSprocketY: number,
  wheelR: number
): THREE.BufferGeometry {
  // Build closed 2D profile in (z, y) going around the track loop
  const pts: Array<[number, number]> = [];
  const segs = 7;

  // Front idler arc (from top-front down to bottom-front)
  for (let i = 0; i <= segs; i++) {
    const a = Math.PI * 0.5 + (i / segs) * (Math.PI * 0.82);
    pts.push([frontZ + Math.cos(a) * wheelR, frontIdlerY + Math.sin(a) * wheelR]);
  }
  // Bottom ground run (from first road wheel to last road wheel)
  const bStart = frontZ + 0.78;
  const bEnd = rearZ - 0.78;
  for (let i = 0; i <= 6; i++) {
    pts.push([bStart + ((bEnd - bStart) * i) / 6, botY]);
  }
  // Rear sprocket arc (from bottom-rear up to top-rear)
  for (let i = 0; i <= segs; i++) {
    const a = -Math.PI * 0.34 + (i / segs) * (Math.PI * 0.84);
    pts.push([rearZ + Math.cos(a) * wheelR, rearSprocketY + Math.sin(a) * wheelR]);
  }
  // Upper return run (with tiny realistic catenary sag)
  for (let i = 1; i <= 5; i++) {
    const t = i / 6;
    const z = rearZ + (frontZ - rearZ) * t;
    const sag = Math.sin(t * Math.PI * 3) * 0.018;
    pts.push([z, topY - Math.abs(sag)]);
  }

  // Compute cumulative arc length
  const n = pts.length;
  const arc: number[] = [0];
  let totalLen = 0;
  for (let i = 1; i <= n; i++) {
    const p0 = pts[(i - 1) % n];
    const p1 = pts[i % n];
    totalLen += Math.hypot(p1[0] - p0[0], p1[1] - p0[1]);
    arc.push(totalLen);
  }

  const hw = width * 0.5;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  // Build outward normals in (z, y) plane and push 4-sided ribbon (outer, inner, left edge, right edge)
  const normals: Array<[number, number]> = [];
  for (let i = 0; i < n; i++) {
    const prev = pts[(i - 1 + n) % n];
    const next = pts[(i + 1) % n];
    const tz = next[0] - prev[0];
    const ty = next[1] - prev[1];
    const len = Math.hypot(tz, ty) || 1;
    // Outward normal for CCW loop in (z, y) where front is -z, rear is +z, top is +y:
    // Going from front-top (-z, +y) -> front-bot (-z, 0) -> rear-bot (+z, 0) -> rear-top (+z, +y) is CCW!
    // Right-hand normal to tangent (tz, ty) in CCW loop is (ty, -tz)
    normals.push([ty / len, -tz / len]);
  }

  // Build 4 crisp-normal strips (outer tread, right side edge, inner belt, left side edge)
  // with verified outward CCW winding so treads and metallic side connectors catch sharp light.
  const vertNormals: number[] = [];
  const uvScale = 0.62;

  const pushQuad = (
    p0: [number, number, number],
    p1: [number, number, number],
    p2: [number, number, number],
    p3: [number, number, number],
    n0: [number, number, number],
    n1: [number, number, number],
    uv0: [number, number],
    uv1: [number, number],
    uv2: [number, number],
    uv3: [number, number]
  ) => {
    const base = positions.length / 3;
    positions.push(...p0, ...p1, ...p2, ...p3);
    vertNormals.push(...n0, ...n0, ...n1, ...n1);
    uvs.push(...uv0, ...uv1, ...uv2, ...uv3);
    indices.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
  };

  for (let i = 0; i < n; i++) {
    const i0 = i % n;
    const i1 = (i + 1) % n;
    const [z0, y0] = pts[i0];
    const [z1, y1] = pts[i1];
    const [nz0, ny0] = normals[i0];
    const [nz1, ny1] = normals[i1];
    const oz0 = z0 + nz0 * thickness;
    const oy0 = y0 + ny0 * thickness;
    const oz1 = z1 + nz1 * thickness;
    const oy1 = y1 + ny1 * thickness;
    const v0 = arc[i] * uvScale;
    const v1 = arc[i + 1] * uvScale;

    // Outer tread face (normal = outward)
    pushQuad(
      [-hw, oy0, oz0],
      [hw, oy0, oz0],
      [-hw, oy1, oz1],
      [hw, oy1, oz1],
      [0, ny0, nz0],
      [0, ny1, nz1],
      [0, v0],
      [1, v0],
      [0, v1],
      [1, v1]
    );
    // Right metallic edge face (+X)
    pushQuad(
      [hw, oy0, oz0],
      [hw, y0, z0],
      [hw, oy1, oz1],
      [hw, y1, z1],
      [1, 0, 0],
      [1, 0, 0],
      [0.92, v0],
      [1.0, v0],
      [0.92, v1],
      [1.0, v1]
    );
    // Inner track face (normal = inward toward road wheels)
    pushQuad(
      [hw, y0, z0],
      [-hw, y0, z0],
      [hw, y1, z1],
      [-hw, y1, z1],
      [0, -ny0, -nz0],
      [0, -ny1, -nz1],
      [1, v0],
      [0, v0],
      [1, v1],
      [0, v1]
    );
    // Left metallic edge face (-X)
    pushQuad(
      [-hw, y0, z0],
      [-hw, oy0, oz0],
      [-hw, y1, z1],
      [-hw, oy1, oz1],
      [-1, 0, 0],
      [-1, 0, 0],
      [0.0, v0],
      [0.08, v0],
      [0.0, v1],
      [0.08, v1]
    );
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(vertNormals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return geo;
}

function buildDualRoadWheel(
  radius: number,
  width: number,
  armorMat: THREE.Material,
  rubberMat: THREE.Material,
  metalMat: THREE.Material,
  boltCount = 8
): THREE.Group {
  const g = new THREE.Group();
  const halfGap = width * 0.28;
  const discW = width * 0.36;

  for (const offset of [-halfGap, halfGap]) {
    // Black rubber tire rim
    const tire = shadow(new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, discW, 18), rubberMat));
    tire.rotation.z = Math.PI / 2;
    tire.position.x = offset;
    g.add(tire);

    // Painted armor steel dish
    const rim = shadow(
      new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.78, radius * 0.8, discW + 0.02, 16), armorMat)
    );
    rim.rotation.z = Math.PI / 2;
    rim.position.x = offset;
    g.add(rim);
  }

  // Central steel hub & grease cap
  const hub = shadow(
    new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.32, radius * 0.36, width + 0.06, 12), metalMat)
  );
  hub.rotation.z = Math.PI / 2;
  g.add(hub);

  // Bolt heads visible on outer/inner face so wheel rotation is visibly crisp!
  const boltGeo = new THREE.BoxGeometry(width + 0.03, radius * 0.08, radius * 0.08);
  for (let i = 0; i < boltCount; i++) {
    const a = (i / boltCount) * Math.PI * 2;
    const bolt = new THREE.Mesh(boltGeo, metalMat);
    bolt.position.set(0, Math.sin(a) * radius * 0.56, Math.cos(a) * radius * 0.56);
    bolt.rotation.x = a;
    g.add(bolt);
  }

  return g;
}

function buildDriveSprocket(
  radius: number,
  width: number,
  armorMat: THREE.Material,
  metalMat: THREE.Material
): THREE.Group {
  const g = new THREE.Group();
  const drum = shadow(new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.74, radius * 0.74, width * 0.88, 16), armorMat));
  drum.rotation.z = Math.PI / 2;
  g.add(drum);

  const hub = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.38, radius * 0.42, width + 0.05, 12), metalMat);
  hub.rotation.z = Math.PI / 2;
  g.add(hub);

  const teeth = 11;
  const toothGeo = new THREE.BoxGeometry(0.06, radius * 0.24, 0.075);
  for (const sx of [-width * 0.42, width * 0.42]) {
    const ring = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.9, radius * 0.9, 0.04, 16), metalMat);
    ring.rotation.z = Math.PI / 2;
    ring.position.x = sx;
    g.add(ring);

    for (let i = 0; i < teeth; i++) {
      const a = (i / teeth) * Math.PI * 2;
      const t = new THREE.Mesh(toothGeo, metalMat);
      t.position.set(sx, Math.sin(a) * radius * 0.95, Math.cos(a) * radius * 0.95);
      t.rotation.x = a;
      g.add(t);
    }
  }
  return g;
}

function buildSmokeLauncher(metalMat: THREE.Material, armorMat: THREE.Material, tubes = 6): THREE.Group {
  const g = new THREE.Group();
  const base = shadow(new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.14, 0.28), armorMat));
  g.add(base);

  const tubeGeo = new THREE.CylinderGeometry(0.042, 0.045, 0.34, 8);
  const capGeo = new THREE.CylinderGeometry(0.046, 0.046, 0.04, 8);
  const capMat = makeRubberMat();

  for (let i = 0; i < tubes; i++) {
    const row = i < 3 ? 0 : 1;
    const col = i % 3;
    const t = new THREE.Group();
    t.position.set((col - 1) * 0.1, 0.08 + row * 0.1, -0.06);
    t.rotation.x = -(Math.PI * 0.28 + row * 0.08);
    t.rotation.z = (col - 1) * -0.14;
    const cyl = shadow(new THREE.Mesh(tubeGeo, metalMat));
    cyl.position.y = 0.12;
    const cap = new THREE.Mesh(capGeo, capMat);
    cap.position.y = 0.28;
    t.add(cyl, cap);
    g.add(t);
  }
  return g;
}

let contactShadowTex: THREE.CanvasTexture | null = null;
function getContactShadowTexture(): THREE.CanvasTexture {
  if (contactShadowTex) return contactShadowTex;
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(64, 64, 14, 64, 64, 62);
  g.addColorStop(0, 'rgba(0,0,0,0.68)');
  g.addColorStop(0.55, 'rgba(0,0,0,0.42)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  contactShadowTex = new THREE.CanvasTexture(c);
  return contactShadowTex;
}

function addContactShadow(parent: THREE.Object3D, width: number, length: number): void {
  const geo = new THREE.PlaneGeometry(width, length);
  geo.rotateX(-Math.PI / 2);
  const mat = new THREE.MeshBasicMaterial({
    map: getContactShadowTexture(),
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });
  const m = new THREE.Mesh(geo, mat);
  m.position.y = 0.05;
  parent.add(m);
}

function buildWhipAntenna(length: number, metalMat: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  const spring = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.045, 0.2, 8), metalMat);
  spring.position.y = 0.1;
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.022, length, 6), metalMat);
  mast.position.y = 0.2 + length * 0.5;
  const tip = new THREE.Mesh(new THREE.SphereGeometry(0.018, 6, 6), metalMat);
  tip.position.y = 0.2 + length;
  g.add(spring, mast, tip);
  return g;
}

/**
 * Helper to create a realistic extruded side-profile hull or turret block.
 * `profile` is array of [z, y] coordinates in local tank space (forward = -z).
 */
function extrudeSideProfile(
  profile: Array<[number, number]>,
  width: number,
  bevel = 0.05
): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  profile.forEach(([z, y], idx) => {
    // Map shape x -> -z after rotateY(PI/2)
    if (idx === 0) shape.moveTo(-z, y);
    else shape.lineTo(-z, y);
  });
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: width,
    bevelEnabled: bevel > 0,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 2,
  });
  // Extrude is along +Z from 0..width; center and rotate so depth aligns with X, shape X -> -Z
  geo.translate(0, 0, -width * 0.5);
  geo.rotateY(Math.PI / 2);
  normalizeBoxUVs(geo, 0.24);
  return geo;
}

/**
 * Helper to create a top-down polygonal turret shell extruded vertically with bevel.
 * `plan` is array of [x, z] coordinates (forward = -z).
 */
function extrudeTopPlan(
  plan: Array<[number, number]>,
  height: number,
  bevel = 0.08
): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  plan.forEach(([x, z], idx) => {
    // After rotateX(-PI/2): (x, y, z) -> (x, z, -y), so shape.y = -z
    if (idx === 0) shape.moveTo(x, -z);
    else shape.lineTo(x, -z);
  });
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: height,
    bevelEnabled: bevel > 0,
    bevelThickness: bevel,
    bevelSize: bevel * 0.85,
    bevelSegments: 2,
  });
  geo.rotateX(-Math.PI / 2);
  normalizeBoxUVs(geo, 0.24);
  return geo;
}

/**
 * Builds the player's massive, hyper-detailed M1A2 SEPv3-class Main Battle Tank (68 tons).
 */
export function buildPlayerTank(camo: CamoType, decalText = 'A-14'): TankRig {
  const root = new THREE.Group();
  const hullGroup = new THREE.Group();
  root.add(hullGroup);

  const armorMat = makeArmorMat(camo, 0xffffff, 0.24, 0.85);
  const armorDarkMat = makeArmorMat(camo, 0xd4d0c8, 0.28, 0.88);
  const eraMat = makeArmorMat(camo, 0xe8e4dc, 0.26, 0.84);
  const metalMat = makeGunmetalMat(0xd8dde2, 0.78, 0.38);
  const darkSteelMat = makeGunmetalMat(0x8a9096, 0.72, 0.48);
  const rubberMat = makeRubberMat();
  const grilleMat = new THREE.MeshStandardMaterial({
    map: getGrilleTexture(),
    bumpMap: getGrilleTexture(),
    bumpScale: 0.08,
    roughness: 0.72,
    metalness: 0.55,
  });
  const opticBlue = makeOpticMat(0x1e5c8a, 0x0b3252, 0.45);
  const opticAmber = makeOpticMat(0x8a5b1e, 0x452708, 0.4);
  const canvasMat = new THREE.MeshStandardMaterial({ color: 0x3b3d32, roughness: 0.96, metalness: 0.02 });
  const barrelGlowMat = makeArmorMat(camo, 0xf2f0ec, 0.34, 0.78);
  barrelGlowMat.emissive = new THREE.Color(0xff4400);
  barrelGlowMat.emissiveIntensity = 0;

  const baseTrack = getTrackTextures();
  const leftTrackTex = baseTrack.map.clone();
  leftTrackTex.needsUpdate = true;
  const rightTrackTex = baseTrack.map.clone();
  rightTrackTex.needsUpdate = true;

  const leftTrackMat = new THREE.MeshStandardMaterial({
    map: leftTrackTex,
    bumpMap: baseTrack.bumpMap,
    bumpScale: 0.09,
    roughness: 0.86,
    metalness: 0.42,
  });
  const rightTrackMat = new THREE.MeshStandardMaterial({
    map: rightTrackTex,
    bumpMap: baseTrack.bumpMap,
    bumpScale: 0.09,
    roughness: 0.86,
    metalness: 0.42,
  });

  const charredParts: THREE.Mesh[] = [];
  const leftWheels: WheelRef[] = [];
  const rightWheels: WheelRef[] = [];
  const leftDriveWheels: THREE.Object3D[] = [];
  const rightDriveWheels: THREE.Object3D[] = [];
  const antennas: THREE.Object3D[] = [];
  const exhaustNodes: THREE.Object3D[] = [];

  // === 1. RUNNING GEAR & TRACKS (7 dual road wheels per side, idler, toothed sprocket) ===
  const trackX = 1.62;
  const trackW = 0.68;
  const wheelR = 0.36;
  const trackGeo = createTrackLoopGeometry(trackW, 0.085, -3.72, 3.68, 1.18, 0.08, 0.82, 0.84, 0.35);

  const wheelZs = [-3.0, -2.02, -1.04, -0.06, 0.92, 1.9, 2.86];
  for (const side of [-1, 1] as const) {
    const x = side * trackX;
    const trackMesh = shadow(new THREE.Mesh(trackGeo, side === -1 ? leftTrackMat : rightTrackMat));
    trackMesh.position.x = x;
    hullGroup.add(trackMesh);
    charredParts.push(trackMesh);

    // 7 articulated dual road wheels
    for (const wz of wheelZs) {
      const wheel = buildDualRoadWheel(wheelR, trackW * 0.88, armorDarkMat, rubberMat, darkSteelMat, 8);
      const baseY = wheelR + 0.09;
      wheel.position.set(x, baseY, wz);
      hullGroup.add(wheel);
      const ref: WheelRef = { mesh: wheel, baseY, localX: x, localZ: wz, radius: wheelR, side };
      if (side === -1) leftWheels.push(ref);
      else rightWheels.push(ref);

      // Torsion bar swing arm stub
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.14, 0.34), darkSteelMat);
      arm.position.set(side * (trackX - 0.38), baseY + 0.09, wz + 0.12);
      arm.rotation.x = 0.24;
      hullGroup.add(arm);
    }

    // Front tension idler wheel
    const idler = buildDualRoadWheel(0.33, trackW * 0.82, armorMat, darkSteelMat, metalMat, 6);
    idler.position.set(x, 0.82, -3.72);
    hullGroup.add(idler);

    // Rear toothed drive sprocket
    const sprocket = buildDriveSprocket(0.35, trackW * 0.88, armorDarkMat, metalMat);
    sprocket.position.set(x, 0.84, 3.68);
    hullGroup.add(sprocket);

    if (side === -1) leftDriveWheels.push(idler, sprocket);
    else rightDriveWheels.push(idler, sprocket);

    // 3 upper return rollers
    for (const rz of [-1.7, 0.1, 1.95]) {
      const roller = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, trackW * 0.65, 10), darkSteelMat);
      roller.rotation.z = Math.PI / 2;
      roller.position.set(x, 1.07, rz);
      hullGroup.add(roller);
    }
  }

  addContactShadow(hullGroup, 5.2, 9.6);

  // === 2. SLOPED COMPOSITE HULL ===
  const hullProfile: Array<[number, number]> = [
    [-4.12, 0.92], // sharp front beak
    [-3.48, 0.44], // lower glacis bottom
    [3.12, 0.44], // flat armored belly
    [3.88, 0.72], // rear sloped lower bulkhead
    [3.92, 1.56], // rear upper turbine deck corner
    [1.15, 1.56], // raised engine deck
    [0.85, 1.46], // step down to turret ring deck
    [-2.05, 1.44], // driver deck
  ];
  const hullBody = shadow(new THREE.Mesh(extrudeSideProfile(hullProfile, 2.52, 0.045), armorMat));
  hullGroup.add(hullBody);
  charredParts.push(hullBody);

  // Sponson / upper track fenders spanning full width (4.06m total!)
  const sponsonProfile: Array<[number, number]> = [
    [-4.14, 1.16],
    [-3.7, 1.38],
    [3.78, 1.48],
    [3.92, 1.18],
    [3.65, 1.14],
    [-3.85, 1.14],
  ];
  const sponsonGeo = extrudeSideProfile(sponsonProfile, 0.84, 0.025);
  for (const side of [-1, 1] as const) {
    const sp = shadow(new THREE.Mesh(sponsonGeo, armorDarkMat));
    sp.position.x = side * 1.62;
    hullGroup.add(sp);
    charredParts.push(sp);

    // Front mudguard rubber splash flap
    const mudFlap = shadow(new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.34, 0.06), rubberMat));
    mudFlap.position.set(side * 1.62, 1.04, -4.16);
    mudFlap.rotation.x = 0.26;
    hullGroup.add(mudFlap);

    // 7 segmented ballistic side skirt panels with TUSK ERA reactive tiles!
    const skirtCount = 7;
    const skirtStart = -3.88;
    const skirtLen = 1.06;
    for (let i = 0; i < skirtCount; i++) {
      const sz = skirtStart + i * 1.1 + skirtLen * 0.5;
      const isHeavyFront = i < 3;
      const h = isHeavyFront ? 0.78 : i === 6 ? 0.46 : 0.68;
      const thick = isHeavyFront ? 0.14 : 0.08;
      const panel = shadow(new THREE.Mesh(new THREE.BoxGeometry(thick, h, skirtLen), isHeavyFront ? armorMat : armorDarkMat));
      panel.position.set(side * (2.02 + thick * 0.3), 1.32 - h * 0.5, sz);
      hullGroup.add(panel);
      charredParts.push(panel);

      // Reactive armor ERA brick modules on side skirts 1..5
      if (i >= 1 && i <= 5) {
        for (const bz of [-0.26, 0.26]) {
          const brick = shadow(new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.42, 0.46), eraMat));
          brick.position.set(side * 2.13, 1.04, sz + bz);
          hullGroup.add(brick);
          charredParts.push(brick);
        }
      }
    }

    // Braided steel tow cable draped along outer hull sponson
    const cableCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(side * 1.94, 1.44, -2.5),
      new THREE.Vector3(side * 1.98, 1.38, -0.6),
      new THREE.Vector3(side * 1.98, 1.42, 1.4),
      new THREE.Vector3(side * 1.92, 1.48, 3.3),
    ]);
    const cable = shadow(new THREE.Mesh(new THREE.TubeGeometry(cableCurve, 18, 0.032, 7, false), metalMat));
    hullGroup.add(cable);

    // Heavy front tow shackles & clevises on upper/lower glacis
    const shackle = shadow(new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.034, 8, 14), metalMat));
    shackle.position.set(side * 0.94, 0.92, -4.16);
    shackle.rotation.x = 0.6;
    hullGroup.add(shackle);

    // Armored headlights with brush guards
    const hlBox = shadow(new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.16, 0.2), armorDarkMat));
    hlBox.position.set(side * 1.56, 1.43, -3.72);
    hullGroup.add(hlBox);
    const hlLens = new THREE.Mesh(
      new THREE.CylinderGeometry(0.055, 0.055, 0.04, 10),
      makeOpticMat(0xfff4d6, 0xffe0a0, 0.85)
    );
    hlLens.rotation.x = Math.PI / 2;
    hlLens.position.set(side * 1.56, 1.43, -3.83);
    hullGroup.add(hlLens);

    // Headlight protective brush guard frame
    const guardBar = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.03, 0.03), darkSteelMat);
    guardBar.position.set(side * 1.56, 1.54, -3.88);
    hullGroup.add(guardBar);

    // Rear tow pintle shackles & armored fuel filler caps
    const rearShackle = shadow(new THREE.Mesh(new THREE.TorusGeometry(0.095, 0.03, 8, 12), metalMat));
    rearShackle.position.set(side * 1.08, 0.88, 3.98);
    rearShackle.rotation.x = -0.35;
    hullGroup.add(rearShackle);

    const fuelCap = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.12, 0.06, 12), darkSteelMat);
    fuelCap.position.set(side * 1.18, 1.59, 3.55);
    hullGroup.add(fuelCap);

    // Rear red convoy / brake lights with armored bezels
    const tailBezel = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.15, 0.08), darkSteelMat);
    tailBezel.position.set(side * 1.55, 1.32, 3.92);
    hullGroup.add(tailBezel);
    const tail = new THREE.Mesh(
      new THREE.BoxGeometry(0.16, 0.085, 0.06),
      makeOpticMat(0x7a1212, 0xff2211, 1.15)
    );
    tail.position.set(side * 1.55, 1.32, 3.95);
    hullGroup.add(tail);
  }

  // Driver's recessed hatch & 3 angled armored vision periscopes on front glacis
  const driverHatch = shadow(new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.09, 0.68), armorDarkMat));
  driverHatch.position.set(0, 1.34, -2.52);
  driverHatch.rotation.x = 0.24;
  hullGroup.add(driverHatch);
  for (const px of [-0.26, 0, 0.26]) {
    const pBlock = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.1, 0.12), darkSteelMat);
    pBlock.position.set(px, 1.41, -2.74);
    pBlock.rotation.y = -px * 0.9;
    hullGroup.add(pBlock);
    const glass = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.055, 0.03), opticBlue);
    glass.position.set(0, 0, -0.055);
    pBlock.add(glass);
  }

  // Rear turbine engine deck louver grilles & exhaust diffuser
  for (const gx of [-0.62, 0.62]) {
    const intake = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.05, 1.85), grilleMat);
    intake.position.set(gx, 1.58, 2.58);
    intake.receiveShadow = true;
    hullGroup.add(intake);
  }
  const rearExhaust = shadow(new THREE.Mesh(new THREE.BoxGeometry(1.68, 0.44, 0.16), grilleMat));
  rearExhaust.position.set(0, 1.18, 3.94);
  hullGroup.add(rearExhaust);

  // Rear exhaust particle nodes
  for (const ex of [-0.45, 0.45]) {
    const node = new THREE.Object3D();
    node.position.set(ex, 1.22, 4.12);
    hullGroup.add(node);
    exhaustNodes.push(node);
  }

  // === 3. ICONIC ANGULAR WEDGE COMPOSITE TURRET ===
  const turretGroup = new THREE.Group();
  turretGroup.position.set(0, 1.46, -0.18);
  hullGroup.add(turretGroup);

  // Armored turret ring collar
  const ring = shadow(new THREE.Mesh(new THREE.CylinderGeometry(1.36, 1.42, 0.16, 24), darkSteelMat));
  ring.position.y = 0.06;
  turretGroup.add(ring);

  // Main low-profile composite turret plan (iconic M1A2 wedge front + wide sides + long ammo bustle)
  const turretPlan: Array<[number, number]> = [
    [-0.48, -2.42], // front left cheek tip (recessed mantlet gap between -0.48..+0.48)
    [-1.56, -1.62], // angled composite left cheek
    [-1.78, -0.35], // widest left turret side
    [-1.58, 1.62], // tapering side
    [-1.38, 2.98], // rear bustle left corner
    [1.38, 2.98], // rear bustle right corner
    [1.58, 1.62],
    [1.78, -0.35],
    [1.56, -1.62],
    [0.48, -2.42],
    [0.42, -1.78], // mantlet cavity inset
    [-0.42, -1.78],
  ];
  const turretBody = shadow(new THREE.Mesh(extrudeTopPlan(turretPlan, 0.86, 0.075), armorMat));
  turretBody.position.y = 0.12;
  turretGroup.add(turretBody);
  charredParts.push(turretBody);

  // Sloped upper composite cheek bevel wedges (for authentic dramatic M1A2/Leopard arrowhead angle!)
  for (const side of [-1, 1] as const) {
    const cheek = shadow(new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.72, 0.38), eraMat));
    cheek.rotation.order = 'YXZ';
    cheek.position.set(side * 1.06, 0.56, -2.02);
    cheek.rotation.y = side * -0.58;
    cheek.rotation.x = 0.26;
    turretGroup.add(cheek);
    charredParts.push(cheek);

    // Turret side ERA armor tiles & ballistic side panels
    for (let k = 0; k < 4; k++) {
      const tile = shadow(new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.48, 0.58), eraMat));
      tile.position.set(side * (1.84 - k * 0.06), 0.54, -0.78 + k * 0.64);
      tile.rotation.y = side * -0.09;
      turretGroup.add(tile);
      charredParts.push(tile);
    }

    // Armored turret lifting eyes on forward roof corners
    const lug = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.02, 6, 10), darkSteelMat);
    lug.position.set(side * 1.38, 1.08, -1.48);
    lug.rotation.y = Math.PI / 2;
    turretGroup.add(lug);

    // Stenciled tactical number plates on turret bustle sides (flush outside bevel)
    const decalTex = getTacticalDecal(decalText, 'ally');
    const decalMat = new THREE.MeshStandardMaterial({
      map: decalTex,
      transparent: true,
      roughness: 0.8,
      metalness: 0.1,
      polygonOffset: true,
      polygonOffsetFactor: -3,
    });
    const plate = new THREE.Mesh(new THREE.PlaneGeometry(1.06, 0.52), decalMat);
    plate.position.set(side * 1.61, 0.58, 2.08);
    plate.rotation.y = side * (Math.PI / 2 - 0.146);
    turretGroup.add(plate);

    // 6-tube angled smoke grenade launchers on forward turret cheeks
    const smokePod = buildSmokeLauncher(darkSteelMat, armorDarkMat, 6);
    smokePod.position.set(side * 1.62, 0.68, -1.25);
    smokePod.rotation.y = side * -0.32;
    turretGroup.add(smokePod);
  }

  // Rear turret ammo bustle blowout panels
  for (const bx of [-0.62, 0.62]) {
    const panel = shadow(new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.07, 1.32), armorDarkMat));
    panel.position.set(bx, 1.06, 2.02);
    turretGroup.add(panel);
  }

  // Gunner's Primary Sight (GPS) armored doghouse on right forward turret roof
  const gps = shadow(new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.44, 0.68), armorMat));
  gps.position.set(0.84, 1.24, -1.16);
  turretGroup.add(gps);
  const gpsHood = shadow(new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.08, 0.18), darkSteelMat));
  gpsHood.position.set(0.84, 1.44, -1.52);
  turretGroup.add(gpsHood);
  const gpsLens = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.24, 0.05), opticBlue);
  gpsLens.position.set(0.84, 1.24, -1.5);
  turretGroup.add(gpsLens);

  // Commander's Independent Thermal Viewer (CITV) panoramic rotating optic on left forward roof
  const citvBase = shadow(new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.32, 0.18, 14), armorDarkMat));
  citvBase.position.set(-0.92, 1.12, -0.92);
  turretGroup.add(citvBase);
  const citvNode = new THREE.Group();
  citvNode.position.set(-0.92, 1.22, -0.92);
  const citvHead = shadow(new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.24, 0.36, 12), armorMat));
  citvHead.position.y = 0.18;
  const citvWindow = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.18, 0.08), opticAmber);
  citvWindow.position.set(0, 0.2, -0.21);
  citvNode.add(citvHead, citvWindow);
  turretGroup.add(citvNode);

  // Commander's cupola & CROWS .50 Cal M2HB Remote Weapon Station (right roof)
  const cupola = shadow(new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.5, 0.22, 14), armorDarkMat));
  cupola.position.set(0.62, 1.14, 0.22);
  turretGroup.add(cupola);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const vp = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.08, 0.05), opticBlue);
    vp.position.set(0.62 + Math.sin(a) * 0.45, 1.18, 0.22 + Math.cos(a) * 0.45);
    vp.rotation.y = a;
    turretGroup.add(vp);
  }
  const crowsGroup = new THREE.Group();
  crowsGroup.position.set(0.62, 1.32, -0.14);
  const crowsMount = shadow(new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.34, 0.36), armorDarkMat));
  crowsMount.position.y = 0.14;
  const hmgBody = shadow(new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.15, 0.66), metalMat));
  hmgBody.position.set(0, 0.34, -0.12);
  const hmgAmmo = shadow(new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.2, 0.32), armorMat));
  hmgAmmo.position.set(-0.18, 0.32, -0.05);
  const hmgBarrel = shadow(new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.032, 0.92, 8), metalMat));
  hmgBarrel.rotation.x = Math.PI / 2;
  hmgBarrel.position.set(0, 0.34, -0.84);
  const mgMuzzleNode = new THREE.Object3D();
  mgMuzzleNode.position.set(0, 0.34, -1.34);
  crowsGroup.add(crowsMount, hmgBody, hmgAmmo, hmgBarrel, mgMuzzleNode);
  turretGroup.add(crowsGroup);

  // Loader's hatch + pintle 7.62mm MG (left roof)
  const loaderHatch = shadow(new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.4, 0.14, 12), armorDarkMat));
  loaderHatch.position.set(-0.56, 1.1, 0.36);
  turretGroup.add(loaderHatch);
  const lmg = shadow(new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.022, 0.78, 8), metalMat));
  lmg.rotation.x = Math.PI / 2;
  lmg.position.set(-0.56, 1.38, -0.12);
  turretGroup.add(lmg);

  // Crosswind atmospheric sensor mast on rear turret center
  const windMast = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.028, 0.56, 8), metalMat);
  windMast.position.set(0, 1.32, 1.18);
  turretGroup.add(windMast);

  // Rear tubular bustle stowage rack packed with spare wheel, jerrycans, ammo crates & rolled tarp!
  const rackGroup = new THREE.Group();
  rackGroup.position.set(0, 0.48, 3.28);
  const railGeoH = new THREE.CylinderGeometry(0.022, 0.022, 2.66, 6);
  railGeoH.rotateZ(Math.PI / 2);
  for (const ry of [0.02, 0.28, 0.52]) {
    const r = new THREE.Mesh(railGeoH, darkSteelMat);
    r.position.set(0, ry, 0.34);
    rackGroup.add(r);
  }
  const railGeoV = new THREE.CylinderGeometry(0.02, 0.02, 0.54, 6);
  for (let rx = -1.28; rx <= 1.29; rx += 0.64) {
    const v = new THREE.Mesh(railGeoV, darkSteelMat);
    v.position.set(rx, 0.27, 0.34);
    rackGroup.add(v);
    const sideBar = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.04, 0.68), darkSteelMat);
    sideBar.position.set(rx, 0.02, 0.02);
    rackGroup.add(sideBar);
  }
  // Rolled camo tarp on bustle rack
  const tarp = shadow(new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 1.48, 12), canvasMat));
  tarp.rotation.z = Math.PI / 2;
  tarp.position.set(-0.38, 0.32, 0.08);
  rackGroup.add(tarp);
  // Ammo boxes & fuel jerrycans
  const crate = shadow(new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.36, 0.44), armorDarkMat));
  crate.position.set(0.76, 0.22, 0.08);
  rackGroup.add(crate);
  // Dual military olive fuel jerrycans & APU housing
  for (const jx of [0.22, 0.42]) {
    const can = shadow(new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.42, 0.34), canvasMat));
    can.position.set(jx, 0.25, 0.14);
    rackGroup.add(can);
  }
  const spareWheel = buildDualRoadWheel(0.32, 0.24, armorDarkMat, rubberMat, darkSteelMat, 6);
  spareWheel.rotation.y = Math.PI / 2;
  spareWheel.position.set(-0.88, 0.36, 0.48);
  rackGroup.add(spareWheel);
  // Rear tactical ID stencil placard facing the player camera!
  const rearPlate = new THREE.Mesh(
    new THREE.PlaneGeometry(0.92, 0.44),
    new THREE.MeshStandardMaterial({
      map: getTacticalDecal(decalText, 'ally'),
      transparent: true,
      roughness: 0.82,
      polygonOffset: true,
      polygonOffsetFactor: -3,
    })
  );
  rearPlate.position.set(0.58, 0.32, 0.38);
  rackGroup.add(rearPlate);
  turretGroup.add(rackGroup);

  // Twin tall flexible whip antennas on rear bustle corners
  for (const side of [-1, 1] as const) {
    const ant = buildWhipAntenna(2.35, metalMat);
    ant.position.set(side * 1.24, 1.04, 2.74);
    turretGroup.add(ant);
    antennas.push(ant);
  }

  // === 4. 120MM L/44 SMOOTHBORE MAIN GUN ===
  const gunPivot = new THREE.Group();
  gunPivot.position.set(0, 0.58, -1.78);
  turretGroup.add(gunPivot);

  // Armored mantlet & canvas dust boot
  const mantlet = shadow(new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.62, 0.62), armorDarkMat));
  mantlet.position.z = -0.18;
  gunPivot.add(mantlet);
  const boot = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.46, 0.28), canvasMat);
  boot.position.z = -0.44;
  gunPivot.add(boot);

  // Coaxial 7.62mm machine gun barrel port
  const coax = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.036, 0.35, 8), metalMat);
  coax.rotation.x = Math.PI / 2;
  coax.position.set(0.28, 0.06, -0.52);
  gunPivot.add(coax);

  const recoilGroup = new THREE.Group();
  gunPivot.add(recoilGroup);

  // Thick breech recoil sleeve
  const breech = shadow(new THREE.Mesh(new THREE.CylinderGeometry(0.145, 0.175, 1.35, 18), barrelGlowMat));
  breech.rotation.x = Math.PI / 2;
  breech.position.z = -0.95;
  recoilGroup.add(breech);

  // Iconic eccentric cylindrical bore evacuator (fume extractor)
  const evac = shadow(new THREE.Mesh(new THREE.CylinderGeometry(0.205, 0.205, 0.92, 18), armorMat));
  evac.rotation.x = Math.PI / 2;
  evac.position.set(0, 0.025, -2.08);
  recoilGroup.add(evac);
  const evacCapF = new THREE.Mesh(new THREE.CylinderGeometry(0.135, 0.205, 0.2, 18), armorDarkMat);
  evacCapF.rotation.x = -Math.PI / 2;
  evacCapF.position.set(0, 0.015, -2.64);
  recoilGroup.add(evacCapF);

  // Forward thermal-shrouded barrel tube
  const fwdBarrel = shadow(new THREE.Mesh(new THREE.CylinderGeometry(0.105, 0.125, 2.55, 18), barrelGlowMat));
  fwdBarrel.rotation.x = Math.PI / 2;
  fwdBarrel.position.z = -3.98;
  recoilGroup.add(fwdBarrel);

  // Thermal sleeve clamp bands
  for (const cz of [-1.25, -3.1, -4.05, -4.95]) {
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.128, 0.128, 0.06, 16), darkSteelMat);
    band.rotation.x = Math.PI / 2;
    band.position.z = cz;
    recoilGroup.add(band);
  }

  // Darkened bare-steel muzzle lip & hollow bore
  const muzzleTip = shadow(new THREE.Mesh(new THREE.CylinderGeometry(0.118, 0.112, 0.34, 18), metalMat));
  muzzleTip.rotation.x = Math.PI / 2;
  muzzleTip.position.z = -5.36;
  recoilGroup.add(muzzleTip);

  const boreHole = new THREE.Mesh(
    new THREE.CylinderGeometry(0.068, 0.068, 0.08, 14),
    new THREE.MeshBasicMaterial({ color: 0x050506 })
  );
  boreHole.rotation.x = Math.PI / 2;
  boreHole.position.z = -5.5;
  recoilGroup.add(boreHole);

  // Muzzle Reference Sensor (MRS) collimator above tip
  const mrs = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.16, 0.14), metalMat);
  mrs.position.set(0, 0.16, -5.32);
  recoilGroup.add(mrs);

  const muzzleNode = new THREE.Object3D();
  muzzleNode.position.set(0, 0, -5.62);
  recoilGroup.add(muzzleNode);

  return {
    root,
    hullGroup,
    turretGroup,
    gunPivot,
    recoilGroup,
    muzzleNode,
    mgMuzzleNode,
    citvNode,
    radarDish: null,
    leftWheels,
    rightWheels,
    leftDriveWheels,
    rightDriveWheels,
    leftTrackTex,
    rightTrackTex,
    antennas,
    exhaustNodes,
    barrelGlowMat,
    armorMaterials: [armorMat, armorDarkMat, eraMat],
    thermalMaterials: [armorMat, armorDarkMat, eraMat, barrelGlowMat],
    charredParts,
    beaconMat: null,
    hullHalfWidth: 2.1,
    hullHalfLength: 4.15,
    turretHeight: 2.04,
  };
}

/**
 * Builds an authentic enemy unit:
 * - 'mbt': T-90M Proryv-class Main Battle Tank (ERA wedge turret, rear fuel drums, unditching log, Shtora IR eyes)
 * - 'ifv': BMP-3 class tracked scout IFV
 * - 'heavy': Monstrous 1.28x scale OBJ-195 152mm Super-Heavy Boss Tank
 * - 'bunker': Fortified reinforced concrete Anti-Tank Pillbox
 * - 'radar': Tracked Mobile SAM / Command Radar with spinning dish
 * - 'depot': Industrial Fuel & Munitions Storage Depot
 */
export function buildEnemyUnit(kind: EnemyUnitKind, camo: CamoType, decalNum: string): TankRig {
  if (kind === 'sentry' || kind === 'scout' || kind === 'command') return buildFieldUnit(kind);
  if (kind === 'bunker') return buildBunkerRig(camo);
  if (kind === 'radar') return buildRadarRig(camo, decalNum);
  if (kind === 'depot') return buildDepotRig();
  if (kind === 'ifv') return buildIFVRig(camo, decalNum);
  if (kind === 'heavy') return buildHeavyBossRig(camo, decalNum);
  return buildT90MRig(camo, decalNum);
}

function buildT90MRig(camo: CamoType, decalNum: string): TankRig {
  const root = new THREE.Group();
  const hullGroup = new THREE.Group();
  root.add(hullGroup);

  const armorMat = makeArmorMat(camo, 0xffffff, 0.25, 0.84);
  const armorDarkMat = makeArmorMat(camo, 0xcac6be, 0.3, 0.88);
  const eraMat = makeArmorMat(camo, 0xe4dfd6, 0.28, 0.82);
  const metalMat = makeGunmetalMat(0xcfd4da, 0.76, 0.4);
  const darkSteelMat = makeGunmetalMat(0x7e848a, 0.7, 0.5);
  const rubberMat = makeRubberMat();
  const grilleMat = new THREE.MeshStandardMaterial({
    map: getGrilleTexture(),
    bumpMap: getGrilleTexture(),
    bumpScale: 0.08,
    roughness: 0.74,
    metalness: 0.5,
  });
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x5c4631, roughness: 0.94, metalness: 0.02 });
  const shtoraMat = makeOpticMat(0x6e1008, 0xff2b10, 1.85);
  const barrelGlowMat = makeArmorMat(camo, 0xedeae4, 0.34, 0.78);
  barrelGlowMat.emissive = new THREE.Color(0xff4400);
  barrelGlowMat.emissiveIntensity = 0;

  const baseTrack = getTrackTextures();
  const leftTrackTex = baseTrack.map.clone();
  leftTrackTex.needsUpdate = true;
  const rightTrackTex = baseTrack.map.clone();
  rightTrackTex.needsUpdate = true;
  const leftTrackMat = new THREE.MeshStandardMaterial({
    map: leftTrackTex,
    bumpMap: baseTrack.bumpMap,
    bumpScale: 0.085,
    roughness: 0.86,
    metalness: 0.42,
  });
  const rightTrackMat = new THREE.MeshStandardMaterial({
    map: rightTrackTex,
    bumpMap: baseTrack.bumpMap,
    bumpScale: 0.085,
    roughness: 0.86,
    metalness: 0.42,
  });

  const charredParts: THREE.Mesh[] = [];
  const leftWheels: WheelRef[] = [];
  const rightWheels: WheelRef[] = [];
  const leftDriveWheels: THREE.Object3D[] = [];
  const rightDriveWheels: THREE.Object3D[] = [];
  const antennas: THREE.Object3D[] = [];
  const exhaustNodes: THREE.Object3D[] = [];

  // 6 large Russian stamped-dish road wheels per side
  const trackX = 1.48;
  const trackW = 0.62;
  const wheelR = 0.38;
  const trackGeo = createTrackLoopGeometry(trackW, 0.08, -3.28, 3.24, 1.14, 0.08, 0.78, 0.8, 0.34);
  const wheelZs = [-2.52, -1.5, -0.48, 0.54, 1.54, 2.5];

  for (const side of [-1, 1] as const) {
    const x = side * trackX;
    const tMesh = shadow(new THREE.Mesh(trackGeo, side === -1 ? leftTrackMat : rightTrackMat));
    tMesh.position.x = x;
    hullGroup.add(tMesh);
    charredParts.push(tMesh);

    for (const wz of wheelZs) {
      const wheel = buildDualRoadWheel(wheelR, trackW * 0.86, armorDarkMat, rubberMat, darkSteelMat, 6);
      const baseY = wheelR + 0.08;
      wheel.position.set(x, baseY, wz);
      hullGroup.add(wheel);
      const ref: WheelRef = { mesh: wheel, baseY, localX: x, localZ: wz, radius: wheelR, side };
      if (side === -1) leftWheels.push(ref);
      else rightWheels.push(ref);
    }

    const idler = buildDualRoadWheel(0.32, trackW * 0.8, armorMat, darkSteelMat, metalMat, 6);
    idler.position.set(x, 0.78, -3.28);
    hullGroup.add(idler);
    const sprocket = buildDriveSprocket(0.34, trackW * 0.86, armorDarkMat, metalMat);
    sprocket.position.set(x, 0.8, 3.24);
    hullGroup.add(sprocket);
    if (side === -1) leftDriveWheels.push(idler, sprocket);
    else rightDriveWheels.push(idler, sprocket);

    // Side rubber skirts & forward heavy ERA slabs
    const skirt = shadow(new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.56, 6.4), rubberMat));
    skirt.position.set(side * 1.84, 1.04, -0.02);
    hullGroup.add(skirt);
    for (let k = 0; k < 4; k++) {
      const eraSlab = shadow(new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.5, 0.86), eraMat));
      eraSlab.position.set(side * 1.9, 1.05, -2.55 + k * 0.92);
      hullGroup.add(eraSlab);
      charredParts.push(eraSlab);
    }

    // Fenders / external sponson fuel cells
    const fender = shadow(new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.24, 6.65), armorDarkMat));
    fender.position.set(side * 1.48, 1.24, 0.0);
    hullGroup.add(fender);
    charredParts.push(fender);
  }

  addContactShadow(hullGroup, 4.8, 8.6);

  // Low-slung T-90 hull
  const hullProfile: Array<[number, number]> = [
    [-3.68, 0.88],
    [-2.95, 0.44],
    [2.78, 0.44],
    [3.42, 0.82],
    [3.45, 1.38],
    [-1.82, 1.36],
  ];
  const hullBody = shadow(new THREE.Mesh(extrudeSideProfile(hullProfile, 2.34, 0.04), armorMat));
  hullGroup.add(hullBody);
  charredParts.push(hullBody);

  // Sloped Relikt ERA brick array on upper front glacis
  for (let row = 0; row < 3; row++) {
    for (let col = -2; col <= 2; col++) {
      const brick = shadow(new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.08, 0.36), eraMat));
      brick.position.set(col * 0.43, 1.02 + row * 0.12, -3.28 + row * 0.44);
      brick.rotation.x = 0.28;
      hullGroup.add(brick);
      charredParts.push(brick);
    }
  }

  // Engine grille on rear deck
  const grille = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.05, 1.35), grilleMat);
  grille.position.set(0, 1.4, 2.45);
  hullGroup.add(grille);

  // Iconic twin cylindrical external fuel drums + wooden unditching log at rear!
  for (const dx of [-0.78, 0.78]) {
    const drum = shadow(new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 1.02, 16), armorDarkMat));
    drum.rotation.z = Math.PI / 2;
    drum.position.set(dx, 1.36, 3.62);
    hullGroup.add(drum);
    charredParts.push(drum);
  }
  const log = shadow(new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.12, 3.1, 10), woodMat));
  log.rotation.z = Math.PI / 2;
  log.position.set(0, 0.96, 3.68);
  hullGroup.add(log);

  // Left-side engine exhaust port
  const exh = new THREE.Object3D();
  exh.position.set(-1.85, 1.24, 2.5);
  hullGroup.add(exh);
  exhaustNodes.push(exh);

  // === TURRET (Faceted Proryv-style wedge turret with Shtora glowing IR eyes!) ===
  const turretGroup = new THREE.Group();
  turretGroup.position.set(0, 1.36, -0.15);
  hullGroup.add(turretGroup);

  const tPlan: Array<[number, number]> = [
    [-0.42, -1.96],
    [-1.48, -1.16],
    [-1.66, 0.1],
    [-1.24, 1.56],
    [-0.95, 2.15],
    [0.95, 2.15],
    [1.24, 1.56],
    [1.66, 0.1],
    [1.48, -1.16],
    [0.42, -1.96],
  ];
  const tBody = shadow(new THREE.Mesh(extrudeTopPlan(tPlan, 0.72, 0.08), armorMat));
  tBody.position.y = 0.08;
  turretGroup.add(tBody);
  charredParts.push(tBody);

  // Iconic angled wedge ERA cheek plates & twin glowing red Shtora IR dazzlers
  for (const side of [-1, 1] as const) {
    const wedge = shadow(new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.56, 0.34), eraMat));
    wedge.rotation.order = 'YXZ';
    wedge.position.set(side * 0.98, 0.44, -1.62);
    wedge.rotation.y = side * -0.62;
    wedge.rotation.x = 0.32;
    turretGroup.add(wedge);
    charredParts.push(wedge);

    // Glowing Shtora electro-optical IR jammer box
    const sBox = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.24, 0.26), darkSteelMat);
    sBox.position.set(side * 0.62, 0.62, -1.88);
    turretGroup.add(sBox);
    const sLens = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.06, 12), shtoraMat);
    sLens.rotation.x = Math.PI / 2;
    sLens.position.set(side * 0.62, 0.62, -2.02);
    turretGroup.add(sLens);

    // Smoke dischargers
    const sm = buildSmokeLauncher(darkSteelMat, armorDarkMat, 6);
    sm.position.set(side * 1.56, 0.54, -0.78);
    sm.rotation.y = side * -0.4;
    turretGroup.add(sm);

    // Tactical stencil decal (flush outside bevel)
    const dTex = getTacticalDecal(decalNum, 'enemy');
    const plate = new THREE.Mesh(
      new THREE.PlaneGeometry(0.95, 0.46),
      new THREE.MeshStandardMaterial({
        map: dTex,
        transparent: true,
        roughness: 0.82,
        polygonOffset: true,
        polygonOffsetFactor: -3,
      })
    );
    plate.position.set(side * 1.54, 0.48, 0.86);
    plate.rotation.y = side * (Math.PI / 2 - 0.28);
    turretGroup.add(plate);
  }

  // Rear slat-cage anti-RPG armor bars
  for (let sy = 0.18; sy <= 0.72; sy += 0.13) {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(2.12, 0.025, 0.04), darkSteelMat);
    bar.position.set(0, sy, 2.38);
    turretGroup.add(bar);
  }
  for (const sx of [-1.02, -0.34, 0.34, 1.02]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.62, 0.28), darkSteelMat);
    post.position.set(sx, 0.45, 2.26);
    turretGroup.add(post);
  }

  // Roof 12.7mm NSVT AA MG & commander cupola & snorkel
  const cup = shadow(new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.42, 0.2, 12), armorDarkMat));
  cup.position.set(0.46, 0.92, 0.15);
  turretGroup.add(cup);
  const aaGun = shadow(new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.032, 1.15, 8), metalMat));
  aaGun.rotation.x = Math.PI / 2;
  aaGun.position.set(0.46, 1.24, -0.35);
  turretGroup.add(aaGun);
  const snorkel = shadow(new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.9, 10), armorDarkMat));
  snorkel.rotation.z = Math.PI / 2;
  snorkel.position.set(0, 0.92, 1.9);
  turretGroup.add(snorkel);

  const ant = buildWhipAntenna(2.1, metalMat);
  ant.position.set(-0.92, 0.88, 1.32);
  turretGroup.add(ant);
  antennas.push(ant);

  // 125mm 2A46M Smoothbore Cannon
  const gunPivot = new THREE.Group();
  gunPivot.position.set(0, 0.46, -1.58);
  turretGroup.add(gunPivot);

  const mantlet = shadow(new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.48, 0.56), armorDarkMat));
  mantlet.position.z = -0.18;
  gunPivot.add(mantlet);

  const recoilGroup = new THREE.Group();
  gunPivot.add(recoilGroup);
  const b1 = shadow(new THREE.Mesh(new THREE.CylinderGeometry(0.135, 0.165, 1.4, 16), barrelGlowMat));
  b1.rotation.x = Math.PI / 2;
  b1.position.z = -0.95;
  const evac = shadow(new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.19, 0.78, 16), armorMat));
  evac.rotation.x = Math.PI / 2;
  evac.position.z = -2.15;
  const b2 = shadow(new THREE.Mesh(new THREE.CylinderGeometry(0.102, 0.122, 2.75, 16), barrelGlowMat));
  b2.rotation.x = Math.PI / 2;
  b2.position.z = -3.92;
  const tip = shadow(new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.108, 0.28, 14), metalMat));
  tip.rotation.x = Math.PI / 2;
  tip.position.z = -5.36;
  recoilGroup.add(b1, evac, b2, tip);

  const muzzleNode = new THREE.Object3D();
  muzzleNode.position.set(0, 0, -5.56);
  recoilGroup.add(muzzleNode);

  return {
    root,
    hullGroup,
    turretGroup,
    gunPivot,
    recoilGroup,
    muzzleNode,
    mgMuzzleNode: null,
    citvNode: null,
    radarDish: null,
    leftWheels,
    rightWheels,
    leftDriveWheels,
    rightDriveWheels,
    leftTrackTex,
    rightTrackTex,
    antennas,
    exhaustNodes,
    barrelGlowMat,
    armorMaterials: [armorMat, armorDarkMat, eraMat],
    thermalMaterials: [armorMat, armorDarkMat, eraMat, barrelGlowMat],
    charredParts,
    beaconMat: shtoraMat,
    hullHalfWidth: 1.95,
    hullHalfLength: 3.75,
    turretHeight: 1.82,
  };
}

function buildIFVRig(camo: CamoType, decalNum: string): TankRig {
  const root = new THREE.Group();
  const hullGroup = new THREE.Group();
  root.add(hullGroup);

  const armorMat = makeArmorMat(camo, 0xffffff, 0.22, 0.85);
  const armorDarkMat = makeArmorMat(camo, 0xc8c5bc, 0.28, 0.88);
  const metalMat = makeGunmetalMat(0xd0d5da, 0.75, 0.42);
  const darkSteelMat = makeGunmetalMat(0x7c8288, 0.68, 0.5);
  const rubberMat = makeRubberMat();
  const barrelGlowMat = makeGunmetalMat(0x9ea4aa, 0.72, 0.44);
  barrelGlowMat.emissive = new THREE.Color(0xff4400);
  barrelGlowMat.emissiveIntensity = 0;

  const baseTrack = getTrackTextures();
  const leftTrackTex = baseTrack.map.clone();
  leftTrackTex.needsUpdate = true;
  const rightTrackTex = baseTrack.map.clone();
  rightTrackTex.needsUpdate = true;
  const leftTrackMat = new THREE.MeshStandardMaterial({ map: leftTrackTex, bumpMap: baseTrack.bumpMap, bumpScale: 0.07, roughness: 0.86, metalness: 0.4 });
  const rightTrackMat = new THREE.MeshStandardMaterial({ map: rightTrackTex, bumpMap: baseTrack.bumpMap, bumpScale: 0.07, roughness: 0.86, metalness: 0.4 });

  const charredParts: THREE.Mesh[] = [];
  const leftWheels: WheelRef[] = [];
  const rightWheels: WheelRef[] = [];
  const leftDriveWheels: THREE.Object3D[] = [];
  const rightDriveWheels: THREE.Object3D[] = [];
  const antennas: THREE.Object3D[] = [];
  const exhaustNodes: THREE.Object3D[] = [];

  const trackX = 1.28;
  const trackW = 0.42;
  const wheelR = 0.31;
  const trackGeo = createTrackLoopGeometry(trackW, 0.065, -2.95, 2.95, 0.96, 0.07, 0.66, 0.68, 0.28);
  const wheelZs = [-2.25, -1.35, -0.45, 0.45, 1.35, 2.25];

  for (const side of [-1, 1] as const) {
    const x = side * trackX;
    const tm = shadow(new THREE.Mesh(trackGeo, side === -1 ? leftTrackMat : rightTrackMat));
    tm.position.x = x;
    hullGroup.add(tm);
    charredParts.push(tm);

    for (const wz of wheelZs) {
      const w = buildDualRoadWheel(wheelR, trackW * 0.88, armorDarkMat, rubberMat, darkSteelMat, 5);
      const baseY = wheelR + 0.07;
      w.position.set(x, baseY, wz);
      hullGroup.add(w);
      const ref: WheelRef = { mesh: w, baseY, localX: x, localZ: wz, radius: wheelR, side };
      if (side === -1) leftWheels.push(ref);
      else rightWheels.push(ref);
    }
    const skirt = shadow(new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.36, 5.8), armorDarkMat));
    skirt.position.set(side * 1.54, 0.98, 0);
    hullGroup.add(skirt);
    charredParts.push(skirt);
  }

  addContactShadow(hullGroup, 4.1, 7.6);

  // Sleek amphibious sloped BMP-3 hull
  const profile: Array<[number, number]> = [
    [-3.45, 0.98],
    [-2.5, 0.44],
    [2.75, 0.44],
    [3.2, 0.92],
    [3.12, 1.54],
    [-1.45, 1.52],
  ];
  const hull = shadow(new THREE.Mesh(extrudeSideProfile(profile, 2.92, 0.04), armorMat));
  hullGroup.add(hull);
  charredParts.push(hull);

  // Side decal plates
  const dTex = getTacticalDecal(decalNum, 'enemy');
  const dMat = new THREE.MeshStandardMaterial({ map: dTex, transparent: true, roughness: 0.82, polygonOffset: true, polygonOffsetFactor: -2 });
  for (const side of [-1, 1] as const) {
    const p = new THREE.Mesh(new THREE.PlaneGeometry(0.84, 0.4), dMat);
    p.position.set(side * 1.51, 1.24, 1.2);
    p.rotation.y = side * (Math.PI / 2);
    hullGroup.add(p);
  }

  const exh = new THREE.Object3D();
  exh.position.set(1.1, 1.38, 3.22);
  hullGroup.add(exh);
  exhaustNodes.push(exh);

  // Tapered conical-faceted BMP-3 turret
  const turretGroup = new THREE.Group();
  turretGroup.position.set(0, 1.52, -0.05);
  hullGroup.add(turretGroup);

  const cone = shadow(new THREE.Mesh(new THREE.CylinderGeometry(0.92, 1.24, 0.62, 10), armorMat));
  cone.position.y = 0.32;
  turretGroup.add(cone);
  charredParts.push(cone);

  // ATGM launcher pod on turret side
  const atgm = shadow(new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 1.05, 10), armorDarkMat));
  atgm.rotation.x = Math.PI / 2;
  atgm.position.set(-1.05, 0.56, -0.1);
  turretGroup.add(atgm);

  const ant = buildWhipAntenna(1.85, metalMat);
  ant.position.set(0.65, 0.62, 0.58);
  turretGroup.add(ant);
  antennas.push(ant);

  const gunPivot = new THREE.Group();
  gunPivot.position.set(0, 0.36, -0.95);
  turretGroup.add(gunPivot);

  const recoilGroup = new THREE.Group();
  gunPivot.add(recoilGroup);
  const gun100 = shadow(new THREE.Mesh(new THREE.CylinderGeometry(0.082, 0.105, 3.05, 14), barrelGlowMat));
  gun100.rotation.x = Math.PI / 2;
  gun100.position.z = -1.5;
  const gun30 = shadow(new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.048, 2.55, 10), metalMat));
  gun30.rotation.x = Math.PI / 2;
  gun30.position.set(0.22, 0.0, -1.25);
  recoilGroup.add(gun100, gun30);

  const muzzleNode = new THREE.Object3D();
  muzzleNode.position.set(0, 0, -3.15);
  recoilGroup.add(muzzleNode);

  return {
    root,
    hullGroup,
    turretGroup,
    gunPivot,
    recoilGroup,
    muzzleNode,
    mgMuzzleNode: null,
    citvNode: null,
    radarDish: null,
    leftWheels,
    rightWheels,
    leftDriveWheels,
    rightDriveWheels,
    leftTrackTex,
    rightTrackTex,
    antennas,
    exhaustNodes,
    barrelGlowMat,
    armorMaterials: [armorMat, armorDarkMat],
    thermalMaterials: [armorMat, armorDarkMat, barrelGlowMat],
    charredParts,
    beaconMat: null,
    hullHalfWidth: 1.62,
    hullHalfLength: 3.4,
    turretHeight: 1.88,
  };
}

/**
 * Monstrous 152mm Super-Heavy Boss Tank (OBJ-195 / T-14 Dreadnought class).
 */
function buildHeavyBossRig(camo: CamoType, decalNum: string): TankRig {
  const root = new THREE.Group();
  const hullGroup = new THREE.Group();
  root.add(hullGroup);

  const armorMat = makeArmorMat(camo, 0xf2f0ee, 0.34, 0.78);
  const armorDarkMat = makeArmorMat(camo, 0xb8b6b4, 0.38, 0.82);
  const stripeMat = new THREE.MeshStandardMaterial({ color: 0x9b241d, roughness: 0.65, metalness: 0.25 });
  const metalMat = makeGunmetalMat(0xd4d8de, 0.82, 0.35);
  const darkSteelMat = makeGunmetalMat(0x70767c, 0.76, 0.45);
  const rubberMat = makeRubberMat();
  const grilleMat = new THREE.MeshStandardMaterial({ map: getGrilleTexture(), bumpMap: getGrilleTexture(), bumpScale: 0.09, roughness: 0.7, metalness: 0.58 });
  const sensorMat = makeOpticMat(0x881108, 0xff2612, 2.2);
  const barrelGlowMat = makeGunmetalMat(0x969aa0, 0.76, 0.42);
  barrelGlowMat.emissive = new THREE.Color(0xff4400);
  barrelGlowMat.emissiveIntensity = 0;

  const baseTrack = getTrackTextures();
  const leftTrackTex = baseTrack.map.clone();
  leftTrackTex.needsUpdate = true;
  const rightTrackTex = baseTrack.map.clone();
  rightTrackTex.needsUpdate = true;
  const leftTrackMat = new THREE.MeshStandardMaterial({ map: leftTrackTex, bumpMap: baseTrack.bumpMap, bumpScale: 0.1, roughness: 0.84, metalness: 0.46 });
  const rightTrackMat = new THREE.MeshStandardMaterial({ map: rightTrackTex, bumpMap: baseTrack.bumpMap, bumpScale: 0.1, roughness: 0.84, metalness: 0.46 });

  const charredParts: THREE.Mesh[] = [];
  const leftWheels: WheelRef[] = [];
  const rightWheels: WheelRef[] = [];
  const leftDriveWheels: THREE.Object3D[] = [];
  const rightDriveWheels: THREE.Object3D[] = [];
  const antennas: THREE.Object3D[] = [];
  const exhaustNodes: THREE.Object3D[] = [];

  const trackX = 2.02;
  const trackW = 0.86;
  const wheelR = 0.44;
  const trackGeo = createTrackLoopGeometry(trackW, 0.105, -4.55, 4.45, 1.44, 0.1, 0.98, 1.0, 0.42);
  const wheelZs = [-3.65, -2.42, -1.2, 0.02, 1.24, 2.46, 3.58];

  for (const side of [-1, 1] as const) {
    const x = side * trackX;
    const tm = shadow(new THREE.Mesh(trackGeo, side === -1 ? leftTrackMat : rightTrackMat));
    tm.position.x = x;
    hullGroup.add(tm);
    charredParts.push(tm);

    for (const wz of wheelZs) {
      const w = buildDualRoadWheel(wheelR, trackW * 0.88, armorDarkMat, rubberMat, metalMat, 8);
      const baseY = wheelR + 0.1;
      w.position.set(x, baseY, wz);
      hullGroup.add(w);
      const ref: WheelRef = { mesh: w, baseY, localX: x, localZ: wz, radius: wheelR, side };
      if (side === -1) leftWheels.push(ref);
      else rightWheels.push(ref);
    }

    const idler = buildDualRoadWheel(0.4, trackW * 0.82, armorMat, darkSteelMat, metalMat, 6);
    idler.position.set(x, 0.98, -4.55);
    hullGroup.add(idler);
    const sp = buildDriveSprocket(0.42, trackW * 0.88, armorDarkMat, metalMat);
    sp.position.set(x, 1.0, 4.45);
    hullGroup.add(sp);
    if (side === -1) leftDriveWheels.push(idler, sp);
    else rightDriveWheels.push(idler, sp);

    // Massive heavy composite side armor modules
    for (let i = 0; i < 6; i++) {
      const mod = shadow(new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.96, 1.28), armorMat));
      mod.position.set(side * 2.54, 1.24, -3.72 + i * 1.34);
      hullGroup.add(mod);
      charredParts.push(mod);
    }
    // Rear slat cage over engine flank
    for (let sy = 0.85; sy <= 1.62; sy += 0.18) {
      const slat = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.04, 1.45), metalMat);
      slat.position.set(side * 2.58, sy, 3.85);
      hullGroup.add(slat);
    }
    // Crimson elite guard stripe along skirt
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.12, 7.6), stripeMat);
    stripe.position.set(side * 2.66, 1.54, -0.35);
    hullGroup.add(stripe);
  }

  addContactShadow(hullGroup, 6.4, 11.4);

  const hullProfile: Array<[number, number]> = [
    [-5.02, 1.16],
    [-4.15, 0.54],
    [3.88, 0.54],
    [4.78, 0.96],
    [4.8, 1.88],
    [-2.4, 1.84],
  ];
  const hullBody = shadow(new THREE.Mesh(extrudeSideProfile(hullProfile, 3.16, 0.06), armorMat));
  hullGroup.add(hullBody);
  charredParts.push(hullBody);

  // Heavy front sloped composite glacis add-on blocks
  for (let c = -3; c <= 3; c++) {
    const b = shadow(new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.18, 1.2), armorDarkMat));
    b.position.set(c * 0.62, 1.46, -3.86);
    b.rotation.x = 0.28;
    hullGroup.add(b);
    charredParts.push(b);
  }

  const grille = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.06, 2.2), grilleMat);
  grille.position.set(0, 1.9, 3.25);
  hullGroup.add(grille);

  for (const ex of [-0.9, 0.9]) {
    const n = new THREE.Object3D();
    n.position.set(ex, 1.48, 4.92);
    hullGroup.add(n);
    exhaustNodes.push(n);
  }

  // Massive faceted stealth/heavy boss turret
  const turretGroup = new THREE.Group();
  turretGroup.position.set(0, 1.86, -0.18);
  hullGroup.add(turretGroup);

  const tPlan: Array<[number, number]> = [
    [-0.58, -2.85],
    [-1.98, -1.78],
    [-2.18, 0.15],
    [-1.78, 2.35],
    [-1.42, 3.45],
    [1.42, 3.45],
    [1.78, 2.35],
    [2.18, 0.15],
    [1.98, -1.78],
    [0.58, -2.85],
  ];
  const tBody = shadow(new THREE.Mesh(extrudeTopPlan(tPlan, 1.12, 0.1), armorMat));
  tBody.position.y = 0.14;
  turretGroup.add(tBody);
  charredParts.push(tBody);

  // Double-stacked wedge cheeks & glowing red APS radar sensors
  for (const side of [-1, 1] as const) {
    const cheek = shadow(new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.92, 0.56), armorDarkMat));
    cheek.rotation.order = 'YXZ';
    cheek.position.set(side * 1.32, 0.72, -2.35);
    cheek.rotation.y = side * -0.58;
    cheek.rotation.x = 0.25;
    turretGroup.add(cheek);
    charredParts.push(cheek);

    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.16, 0.12), sensorMat);
    visor.position.set(side * 0.92, 0.92, -2.58);
    visor.rotation.y = side * -0.45;
    turretGroup.add(visor);

    // Boss tactical plate (flush outside bevel)
    const dTex = getTacticalDecal(decalNum, 'boss');
    const plate = new THREE.Mesh(
      new THREE.PlaneGeometry(1.38, 0.64),
      new THREE.MeshStandardMaterial({ map: dTex, transparent: true, roughness: 0.75, polygonOffset: true, polygonOffsetFactor: -3 })
    );
    plate.position.set(side * 2.06, 0.72, 1.48);
    plate.rotation.y = side * (Math.PI / 2 - 0.18);
    turretGroup.add(plate);

    const ant = buildWhipAntenna(2.8, metalMat);
    ant.position.set(side * 1.28, 1.34, 3.0);
    turretGroup.add(ant);
    antennas.push(ant);
  }

  // Roof-mounted panoramic APS radar & dual 30mm autocannon turret pod
  const pod = shadow(new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.56, 0.52, 8), armorDarkMat));
  pod.position.set(0, 1.56, 0.25);
  turretGroup.add(pod);
  const podEye = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.18, 0.1), sensorMat);
  podEye.position.set(0, 1.62, -0.26);
  turretGroup.add(podEye);

  // Colossal 152mm heavy smoothbore cannon with double-baffle slotted muzzle brake!
  const gunPivot = new THREE.Group();
  gunPivot.position.set(0, 0.72, -2.18);
  turretGroup.add(gunPivot);

  const mantlet = shadow(new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.78, 0.82), armorDarkMat));
  mantlet.position.z = -0.25;
  gunPivot.add(mantlet);

  const recoilGroup = new THREE.Group();
  gunPivot.add(recoilGroup);
  const b1 = shadow(new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.24, 1.8, 18), barrelGlowMat));
  b1.rotation.x = Math.PI / 2;
  b1.position.z = -1.25;
  const evac = shadow(new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 1.15, 18), armorMat));
  evac.rotation.x = Math.PI / 2;
  evac.position.z = -2.85;
  const b2 = shadow(new THREE.Mesh(new THREE.CylinderGeometry(0.145, 0.175, 3.25, 18), barrelGlowMat));
  b2.rotation.x = Math.PI / 2;
  b2.position.z = -4.95;
  // Heavy double-baffle muzzle brake
  const brake = shadow(new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.34, 0.68), metalMat));
  brake.position.z = -6.78;
  recoilGroup.add(b1, evac, b2, brake);

  const muzzleNode = new THREE.Object3D();
  muzzleNode.position.set(0, 0, -7.22);
  recoilGroup.add(muzzleNode);

  return {
    root,
    hullGroup,
    turretGroup,
    gunPivot,
    recoilGroup,
    muzzleNode,
    mgMuzzleNode: null,
    citvNode: null,
    radarDish: null,
    leftWheels,
    rightWheels,
    leftDriveWheels,
    rightDriveWheels,
    leftTrackTex,
    rightTrackTex,
    antennas,
    exhaustNodes,
    barrelGlowMat,
    armorMaterials: [armorMat, armorDarkMat],
    thermalMaterials: [armorMat, armorDarkMat, barrelGlowMat],
    charredParts,
    beaconMat: sensorMat,
    hullHalfWidth: 2.65,
    hullHalfLength: 5.05,
    turretHeight: 2.58,
  };
}

function buildBunkerRig(camo: CamoType): TankRig {
  const root = new THREE.Group();
  const hullGroup = new THREE.Group();
  root.add(hullGroup);

  const conc = getConcretePBR(camo.includes('desert') ? 'desert' : 'dark');
  const concMat = new THREE.MeshStandardMaterial({
    map: conc.map,
    bumpMap: conc.bumpMap,
    bumpScale: 0.08,
    roughness: 0.92,
    metalness: 0.04,
  });
  const sandMat = new THREE.MeshStandardMaterial({ color: 0x8d7b5c, roughness: 0.96, metalness: 0.02 });
  const armorMat = makeArmorMat(camo, 0xd8d6d0, 0.3, 0.84);
  const metalMat = makeGunmetalMat(0x9ca2a8, 0.76, 0.42);
  const beaconMat = makeOpticMat(0x991810, 0xff3018, 1.4);
  const charredParts: THREE.Mesh[] = [];

  // Heavy sloped concrete casemate base
  const base = shadow(new THREE.Mesh(new THREE.CylinderGeometry(3.4, 4.3, 2.2, 8), concMat));
  base.position.y = 0.9;
  hullGroup.add(base);
  charredParts.push(base);

  // Dark firing embrasure collar
  const slit = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 3.2, 0.52, 8), new THREE.MeshStandardMaterial({ color: 0x121314, roughness: 0.95 }));
  slit.position.y = 2.08;
  hullGroup.add(slit);

  // Thick overhanging concrete roof slab
  const roof = shadow(new THREE.Mesh(new THREE.CylinderGeometry(3.1, 3.65, 0.68, 8), concMat));
  roof.position.y = 2.62;
  hullGroup.add(roof);
  charredParts.push(roof);

  // Ring of stacked sandbags around base
  const bagGeo = new THREE.BoxGeometry(0.95, 0.36, 0.52);
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2;
    const bag = shadow(new THREE.Mesh(bagGeo, sandMat));
    bag.position.set(Math.sin(a) * 4.35, 0.24, Math.cos(a) * 4.35);
    bag.rotation.y = a;
    hullGroup.add(bag);
  }

  // Roof observation dome & red warning beacon
  const dome = shadow(new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.85, 0.45, 10), armorMat));
  dome.position.set(0, 3.16, 0.2);
  hullGroup.add(dome);
  const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 10), beaconMat);
  beacon.position.set(0, 3.55, 0.2);
  hullGroup.add(beacon);

  // Rotating armored AT cannon turret inside casemate
  const turretGroup = new THREE.Group();
  turretGroup.position.set(0, 2.08, 0);
  hullGroup.add(turretGroup);

  const shield = shadow(new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.56, 1.2), armorMat));
  shield.position.z = -2.6;
  turretGroup.add(shield);

  const gunPivot = new THREE.Group();
  gunPivot.position.set(0, 0, -2.7);
  turretGroup.add(gunPivot);

  const recoilGroup = new THREE.Group();
  gunPivot.add(recoilGroup);
  const barrel = shadow(new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.145, 3.6, 14), metalMat));
  barrel.rotation.x = Math.PI / 2;
  barrel.position.z = -1.8;
  const brake = shadow(new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.26, 0.42), metalMat));
  brake.position.z = -3.62;
  recoilGroup.add(barrel, brake);

  const muzzleNode = new THREE.Object3D();
  muzzleNode.position.set(0, 0, -3.95);
  recoilGroup.add(muzzleNode);

  return {
    root,
    hullGroup,
    turretGroup,
    gunPivot,
    recoilGroup,
    muzzleNode,
    mgMuzzleNode: null,
    citvNode: null,
    radarDish: null,
    leftWheels: [],
    rightWheels: [],
    leftDriveWheels: [],
    rightDriveWheels: [],
    leftTrackTex: null,
    rightTrackTex: null,
    antennas: [],
    exhaustNodes: [],
    barrelGlowMat: null,
    armorMaterials: [concMat, armorMat],
    thermalMaterials: [armorMat, metalMat],
    charredParts,
    beaconMat,
    hullHalfWidth: 4.0,
    hullHalfLength: 4.0,
    turretHeight: 2.08,
  };
}

function buildRadarRig(camo: CamoType, decalNum: string): TankRig {
  const root = new THREE.Group();
  const hullGroup = new THREE.Group();
  root.add(hullGroup);

  const armorMat = makeArmorMat(camo, 0xf0eee8, 0.26, 0.82);
  const metalMat = makeGunmetalMat(0xc8ced4, 0.78, 0.38);
  const hazardMat = new THREE.MeshStandardMaterial({ map: getHazardStripeTexture(), roughness: 0.72, metalness: 0.2 });
  const beaconMat = makeOpticMat(0xd47a12, 0xff8c1a, 2.0);
  const rubberMat = makeRubberMat();
  const charredParts: THREE.Mesh[] = [];

  // Armored tracked/carrier base
  const chassis = shadow(new THREE.Mesh(new THREE.BoxGeometry(3.2, 1.45, 6.2), armorMat));
  chassis.position.y = 1.05;
  hullGroup.add(chassis);
  charredParts.push(chassis);

  for (const side of [-1, 1] as const) {
    const tr = shadow(new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.78, 5.8), rubberMat));
    tr.position.set(side * 1.48, 0.42, 0);
    hullGroup.add(tr);

    const dTex = getTacticalDecal(decalNum, 'enemy');
    const pl = new THREE.Mesh(
      new THREE.PlaneGeometry(0.95, 0.48),
      new THREE.MeshStandardMaterial({ map: dTex, transparent: true, polygonOffset: true, polygonOffsetFactor: -2 })
    );
    pl.position.set(side * 1.62, 1.15, 0);
    pl.rotation.y = side * (Math.PI / 2);
    hullGroup.add(pl);
  }

  // Hazard stripe band
  const band = new THREE.Mesh(new THREE.BoxGeometry(3.26, 0.22, 6.26), hazardMat);
  band.position.y = 1.68;
  hullGroup.add(band);

  // Command cabin & spinning phased-array radar dish
  const turretGroup = new THREE.Group();
  turretGroup.position.set(0, 1.8, 0);
  hullGroup.add(turretGroup);

  const cabin = shadow(new THREE.Mesh(new THREE.BoxGeometry(2.3, 1.15, 2.8), armorMat));
  cabin.position.y = 0.58;
  turretGroup.add(cabin);
  charredParts.push(cabin);

  // Twin angled SAM missile launch tubes
  for (const side of [-1, 1] as const) {
    const pod = shadow(new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.68, 3.1), metalMat));
    pod.position.set(side * 1.48, 1.1, -0.1);
    pod.rotation.x = 0.45;
    turretGroup.add(pod);
  }

  const mast = shadow(new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.34, 1.8, 10), metalMat));
  mast.position.y = 1.85;
  turretGroup.add(mast);

  const radarDish = new THREE.Group();
  radarDish.position.y = 2.95;
  const array = shadow(new THREE.Mesh(new THREE.BoxGeometry(3.6, 1.35, 0.28), metalMat));
  array.rotation.x = -0.22;
  const frame = shadow(new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.14, 0.4), armorMat));
  frame.position.y = 0.72;
  const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.18, 10, 10), beaconMat);
  beacon.position.y = 1.02;
  radarDish.add(array, frame, beacon);
  turretGroup.add(radarDish);

  const gunPivot = new THREE.Group();
  const recoilGroup = new THREE.Group();
  const muzzleNode = new THREE.Object3D();
  gunPivot.add(recoilGroup);
  recoilGroup.add(muzzleNode);
  turretGroup.add(gunPivot);

  return {
    root,
    hullGroup,
    turretGroup,
    gunPivot,
    recoilGroup,
    muzzleNode,
    mgMuzzleNode: null,
    citvNode: null,
    radarDish,
    leftWheels: [],
    rightWheels: [],
    leftDriveWheels: [],
    rightDriveWheels: [],
    leftTrackTex: null,
    rightTrackTex: null,
    antennas: [],
    exhaustNodes: [],
    barrelGlowMat: null,
    armorMaterials: [armorMat],
    thermalMaterials: [armorMat, metalMat],
    charredParts,
    beaconMat,
    hullHalfWidth: 2.0,
    hullHalfLength: 3.3,
    turretHeight: 3.2,
  };
}

function buildDepotRig(): TankRig {
  const root = new THREE.Group();
  const hullGroup = new THREE.Group();
  root.add(hullGroup);

  const conc = getConcretePBR('light');
  const padMat = new THREE.MeshStandardMaterial({ map: conc.map, bumpMap: conc.bumpMap, bumpScale: 0.06, roughness: 0.92 });
  const tankMat = new THREE.MeshStandardMaterial({ color: 0xc2b9a7, roughness: 0.55, metalness: 0.42 });
  const redMat = new THREE.MeshStandardMaterial({ color: 0x9e2b20, roughness: 0.58, metalness: 0.28 });
  const hazardMat = new THREE.MeshStandardMaterial({ map: getHazardStripeTexture(), roughness: 0.7, metalness: 0.2 });
  const crateMat = new THREE.MeshStandardMaterial({ color: 0x4b533b, roughness: 0.88, metalness: 0.08 });
  const metalMat = makeGunmetalMat(0x8c9298, 0.76, 0.42);
  const beaconMat = makeOpticMat(0xd93218, 0xff3b18, 2.1);
  const charredParts: THREE.Mesh[] = [];

  // Concrete containment pad
  const pad = shadow(new THREE.Mesh(new THREE.BoxGeometry(8.6, 0.42, 6.4), padMat), false, true);
  pad.position.y = 0.12;
  hullGroup.add(pad);

  // Two large horizontal industrial fuel storage cylinders
  for (const tz of [-1.45, 1.45]) {
    const cyl = shadow(new THREE.Mesh(new THREE.CylinderGeometry(1.22, 1.22, 6.2, 20), tankMat));
    cyl.rotation.z = Math.PI / 2;
    cyl.position.set(0, 1.72, tz);
    hullGroup.add(cyl);
    charredParts.push(cyl);

    // Hazard & red fuel warning bands
    const hb = new THREE.Mesh(new THREE.CylinderGeometry(1.25, 1.25, 0.55, 20), hazardMat);
    hb.rotation.z = Math.PI / 2;
    hb.position.set(-1.65, 1.72, tz);
    const rb = new THREE.Mesh(new THREE.CylinderGeometry(1.25, 1.25, 0.45, 20), redMat);
    rb.rotation.z = Math.PI / 2;
    rb.position.set(1.65, 1.72, tz);
    hullGroup.add(hb, rb);

    // Steel cradle supports
    for (const cx of [-2.1, 0, 2.1]) {
      const leg = shadow(new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.85, 1.85), metalMat));
      leg.position.set(cx, 0.68, tz);
      hullGroup.add(leg);
    }
  }

  // Overhead connecting pipe & pulsing red hazard light mast
  const pipe = shadow(new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 3.2, 10), metalMat));
  pipe.rotation.x = Math.PI / 2;
  pipe.position.set(0, 3.05, 0);
  hullGroup.add(pipe);

  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 1.8, 8), metalMat);
  mast.position.set(0, 3.9, 0);
  hullGroup.add(mast);
  const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.2, 10, 10), beaconMat);
  beacon.position.set(0, 4.88, 0);
  hullGroup.add(beacon);

  // Stacked ammo crates & red fuel drums around front
  for (const bx of [-3.4, -2.85, 3.15]) {
    const drum = shadow(new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.96, 12), redMat));
    drum.position.set(bx, 0.8, 2.45);
    hullGroup.add(drum);
    charredParts.push(drum);
  }
  const crate = shadow(new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.95, 1.1), crateMat));
  crate.position.set(3.45, 0.78, -2.1);
  hullGroup.add(crate);
  charredParts.push(crate);

  const turretGroup = new THREE.Group();
  const gunPivot = new THREE.Group();
  const recoilGroup = new THREE.Group();
  const muzzleNode = new THREE.Object3D();
  gunPivot.add(recoilGroup);
  recoilGroup.add(muzzleNode);
  turretGroup.add(gunPivot);
  hullGroup.add(turretGroup);

  return {
    root,
    hullGroup,
    turretGroup,
    gunPivot,
    recoilGroup,
    muzzleNode,
    mgMuzzleNode: null,
    citvNode: null,
    radarDish: null,
    leftWheels: [],
    rightWheels: [],
    leftDriveWheels: [],
    rightDriveWheels: [],
    leftTrackTex: null,
    rightTrackTex: null,
    antennas: [],
    exhaustNodes: [],
    barrelGlowMat: null,
    armorMaterials: [tankMat, redMat],
    thermalMaterials: [tankMat, redMat],
    charredParts,
    beaconMat,
    hullHalfWidth: 4.1,
    hullHalfLength: 3.1,
    turretHeight: 2.5,
  };
}
