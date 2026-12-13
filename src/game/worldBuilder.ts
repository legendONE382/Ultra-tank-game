import * as THREE from 'three';
import { BiomeType, MissionConfig, StructureSpawnSpec } from './types';
import { TerrainSystem } from './terrain';
import { CollisionGrid } from './collision';
import type { Collider } from './collision';
import { batchRigid } from './batching';
import { addBiomeOutcrops } from './outcrops';
import { buildLandmarks } from './landmarks';
import {
  getBuildingFacadeTexture,
  getConcretePBR,
  getCorrugatedTexture,
  getGunmetalTexture,
  getRockTexture,
  getSmokestackTexture,
} from './textures';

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

export type WorldCollider = Collider;

export interface DestructibleProp {
  collider?: Collider;
  mesh: THREE.Object3D;
  x: number;
  y: number;
  z: number;
  radius: number;
  explosive: boolean;
  alive: boolean;
}

export interface BuiltWorld {
  station: { x: number; z: number; lamp: THREE.MeshBasicMaterial };
  animate: (t: number) => void;
  group: THREE.Group;
  skyMesh: THREE.Mesh;
  skyUniforms: { uTime: { value: number } };
  colliders: WorldCollider[];
  grid: CollisionGrid;
  destructibles: DestructibleProp[];
}

function shadow<T extends THREE.Object3D>(
  o: T,
  cast = true,
  receive = true
): T {
  o.castShadow = cast;
  o.receiveShadow = receive;
  return o;
}

export function buildSkyDome(mission: MissionConfig): {
  mesh: THREE.Mesh;
  uniforms: { uTime: { value: number } };
} {
  const geo = new THREE.SphereGeometry(900, 40, 24);
  const uniforms = {
    uTop: { value: new THREE.Color(mission.skyTopColor) },
    uHorizon: { value: new THREE.Color(mission.skyHorizonColor) },
    uGround: { value: new THREE.Color(mission.skyGroundColor) },
    uSunDir: { value: new THREE.Vector3(...mission.sunDirection).normalize() },
    uSunColor: { value: new THREE.Color(mission.sunColor) },
    uCloudColor: { value: new THREE.Color(mission.cloudColor) },
    uTime: { value: 0 },
  };

  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms,
    vertexShader: `
      varying vec3 vWorldDir;
      void main() {
        vWorldDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uTop;
      uniform vec3 uHorizon;
      uniform vec3 uGround;
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      uniform vec3 uCloudColor;
      uniform float uTime;
      varying vec3 vWorldDir;

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
      }
      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
          mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
          u.y
        );
      }
      float fbm(vec2 p) {
        float v = 0.0;
        float a = 0.5;
        for (int i = 0; i < 4; i++) {
          v += a * noise(p);
          p *= 2.05;
          a *= 0.5;
        }
        return v;
      }

      void main() {
        vec3 dir = normalize(vWorldDir);
        float h = dir.y;

        vec3 sky;
        if (h >= 0.0) {
          sky = mix(uHorizon, uTop, pow(clamp(h, 0.0, 1.0), 0.52));
        } else {
          sky = mix(uHorizon, uGround, pow(clamp(-h, 0.0, 1.0), 0.45));
        }

        // Mie solar glow & crisp sun disc
        float sunAmt = max(dot(dir, uSunDir), 0.0);
        sky += uSunColor * pow(sunAmt, 12.0) * 0.34;
        sky += uSunColor * pow(sunAmt, 96.0) * 0.65;
        sky += vec3(1.0, 0.97, 0.9) * smoothstep(0.9982, 0.9994, sunAmt) * 2.2;

        // Soft drifting procedural high-altitude clouds
        if (h > 0.03) {
          vec2 cuv = dir.xz / (h + 0.16) * 0.9 + vec2(uTime * 0.008, uTime * 0.003);
          float c = fbm(cuv);
          float c2 = fbm(cuv * 2.3 + vec2(5.1, -3.4));
          float cloudMask = smoothstep(0.49, 0.78, c * 0.75 + c2 * 0.25);
          float fade = smoothstep(0.03, 0.22, h) * (1.0 - smoothstep(0.75, 0.98, h));
          vec3 cCol = mix(uCloudColor * 0.78, uCloudColor * 1.12 + uSunColor * 0.2, smoothstep(0.4, 0.8, c2 + sunAmt * 0.35));
          sky = mix(sky, cCol, cloudMask * fade * 0.62);
        }

        gl_FragColor = vec4(sky, 1.0);
      }
    `,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  return { mesh, uniforms: { uTime: uniforms.uTime } };
}

function makeCraggyRockGeometry(seed: number): THREE.BufferGeometry {
  const geo = new THREE.IcosahedronGeometry(1, 1);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const n =
      Math.sin(x * 3.1 + seed) * 0.16 +
      Math.cos(z * 2.7 + seed * 1.7) * 0.16 +
      Math.sin(y * 4.2 - seed * 0.9) * 0.1;
    const s = 0.88 + n;
    pos.setXYZ(i, x * s * 1.18, y * s * 0.72, z * s * 1.04);
  }
  geo.computeVertexNormals();
  return geo;
}

export function buildWorld(
  mission: MissionConfig,
  terrain: TerrainSystem
): BuiltWorld {
  const group = new THREE.Group();
  const colliders: WorldCollider[] = [];
  const destructibles: DestructibleProp[] = [];
  const rand = mulberry32(mission.seed + 4242);

  const sky = buildSkyDome(mission);
  const horizonFiles: Record<BiomeType, string> = {
    desert: '/images/horizon.webp',
    woodland: '/images/horizon-woodland.webp',
    city: '/images/horizon-city.webp',
    steppe: '/images/horizon-city.webp',
    alpine: '/images/horizon-alpine.webp',
    citadel: '/images/horizon-citadel.webp',
  };
  const horizonTints: Record<BiomeType, [number, number, number]> = {
    desert: [1.0, 1.0, 1.0],
    woodland: [1.0, 1.02, 1.02],
    city: [0.96, 0.99, 1.03],
    steppe: [1.06, 0.97, 0.89],
    alpine: [1.0, 1.02, 1.05],
    citadel: [1.04, 0.95, 0.9],
  };
  const panorama = new THREE.TextureLoader().load(
    mission.site === 'salt'
      ? '/images/horizon-salt.webp'
      : mission.site === 'harbor'
        ? '/images/horizon-harbor.webp'
        : horizonFiles[mission.biome]
  );
  panorama.colorSpace = THREE.SRGBColorSpace;
  panorama.wrapS = THREE.RepeatWrapping;
  const skyMat = sky.mesh.material as THREE.ShaderMaterial;
  skyMat.uniforms.uPanorama = { value: panorama };
  skyMat.uniforms.uZenith = { value: new THREE.Color(mission.skyTopColor) };
  skyMat.uniforms.uTint = {
    value: new THREE.Vector3(...horizonTints[mission.biome]),
  };
  skyMat.fragmentShader = `uniform sampler2D uPanorama;
    uniform vec3 uZenith;
    uniform vec3 uTint;
    varying vec3 vWorldDir;
    void main() {
      vec3 dir = normalize(vWorldDir);
      float u = atan(dir.z, dir.x) / 6.2831853;
      float v = clamp(0.22 + dir.y * 1.44, 0.002, 0.998);
      vec3 landscape = texture2D(uPanorama, vec2(0.5 - 0.5 * cos((u * 1.5 + 0.21) * 6.2831853), v)).rgb * uTint;
      landscape = mix(landscape, uZenith, smoothstep(0.36, 0.58, dir.y));
      gl_FragColor = vec4(landscape, 1.0);
      #include <colorspace_fragment>
    }`;
  skyMat.addEventListener('dispose', () => panorama.dispose());

  const concTone =
    mission.biome === 'desert'
      ? 'desert'
      : mission.biome === 'citadel'
        ? 'dark'
        : 'light';
  const conc = getConcretePBR(concTone);
  const concMat = new THREE.MeshStandardMaterial({
    map: conc.map,
    bumpMap: conc.bumpMap,
    bumpScale: 0.08,
    roughness: 0.92,
    metalness: 0.04,
  });
  const darkInteriorMat = new THREE.MeshStandardMaterial({
    color: 0x141517,
    roughness: 0.98,
  });
  const gm = getGunmetalTexture();
  const steelMat = new THREE.MeshStandardMaterial({
    color: 0x5c6266,
    map: gm.map,
    bumpMap: gm.bumpMap,
    bumpScale: 0.04,
    roughness: 0.56,
    metalness: 0.68,
  });
  const rustMat = new THREE.MeshStandardMaterial({
    color: 0x3b2f28,
    map: gm.map,
    roughness: 0.88,
    metalness: 0.35,
  });
  const sandbagMat = new THREE.MeshStandardMaterial({
    color: 0x938262,
    roughness: 0.95,
    metalness: 0.02,
  });
  const roofMat = new THREE.MeshStandardMaterial({
    map: getCorrugatedTexture(
      mission.biome === 'alpine' ? '#8c96a0' : '#4e4842'
    ),
    roughness: 0.78,
    metalness: 0.36,
  });
  const barrelRedMat = new THREE.MeshStandardMaterial({
    color: 0x9e291e,
    roughness: 0.55,
    metalness: 0.32,
  });
  const crateWoodMat = new THREE.MeshStandardMaterial({
    color: 0x6b5839,
    roughness: 0.9,
    metalness: 0.04,
  });
  const facadeSlateMat = new THREE.MeshStandardMaterial({
    map: getBuildingFacadeTexture('slate'),
    roughness: 0.88,
    metalness: 0.06,
  });
  const facadeBeigeMat = new THREE.MeshStandardMaterial({
    map: getBuildingFacadeTexture('beige'),
    roughness: 0.9,
    metalness: 0.04,
  });
  const facadeRuinMat = new THREE.MeshStandardMaterial({
    map: getBuildingFacadeTexture('ruin'),
    roughness: 0.94,
    metalness: 0.04,
  });
  const smokestackMat = new THREE.MeshStandardMaterial({
    map: getSmokestackTexture(),
    roughness: 0.84,
    metalness: 0.14,
  });
  const rubbleTex = getRockTexture();
  const rubbleMat = new THREE.MeshStandardMaterial({
    color: 0x5c5b57,
    map: rubbleTex.map,
    bumpMap: rubbleTex.bumpMap,
    bumpScale: 0.12,
    roughness: 0.95,
    metalness: 0.04,
  });

  // Place authored tactical structures
  const pylons: Array<{ x: number; y: number; z: number }> = [];
  for (let si = 0; si < mission.structures.length; si++) {
    const s = mission.structures[si];
    placeStructure(
      s,
      si,
      mission.biome,
      terrain,
      group,
      colliders,
      destructibles,
      concMat,
      darkInteriorMat,
      steelMat,
      rustMat,
      sandbagMat,
      roofMat,
      barrelRedMat,
      crateWoodMat,
      si % 2 === 0 ? facadeSlateMat : facadeBeigeMat,
      facadeRuinMat,
      smokestackMat,
      rubbleMat
    );
    if (s.kind === 'pylon') {
      pylons.push({ x: s.x, y: terrain.getHeight(s.x, s.z), z: s.z });
    }
  }

  // String realistic sagging catenary overhead power cables between nearby transmission pylons
  const cableMat = new THREE.LineBasicMaterial({
    color: 0x1e2022,
    transparent: true,
    opacity: 0.72,
  });
  for (let i = 0; i < pylons.length; i++) {
    for (let j = i + 1; j < pylons.length; j++) {
      const a = pylons[i];
      const b = pylons[j];
      const dist = Math.hypot(a.x - b.x, a.z - b.z);
      if (dist > 35 && dist < 175 && Math.abs(a.x - b.x) < 35) {
        for (const armX of [-4.4, 0, 4.4]) {
          for (const armY of [13.4, 18.4]) {
            if (armX === 0 && armY === 13.4) continue;
            const pts: THREE.Vector3[] = [];
            const segs = 12;
            for (let k = 0; k <= segs; k++) {
              const t = k / segs;
              const sag = Math.sin(t * Math.PI) * (dist * 0.036);
              pts.push(
                new THREE.Vector3(
                  a.x + (b.x - a.x) * t + armX,
                  a.y + (b.y - a.y) * t + armY - sag,
                  a.z + (b.z - a.z) * t
                )
              );
            }
            const lineGeo = new THREE.BufferGeometry().setFromPoints(pts);
            group.add(new THREE.Line(lineGeo, cableMat));
          }
        }
      }
    }
  }

  // Roadside utility/telegraph poles along the convoy road for realistic speed & scale depth
  const roadPts = terrain.getRoadPoints();
  const poleMat = new THREE.MeshStandardMaterial({
    color: 0x4b4034,
    roughness: 0.92,
  });
  const poleGeo = new THREE.CylinderGeometry(0.11, 0.16, 7.6, 7);
  const crossGeo = new THREE.BoxGeometry(2.1, 0.14, 0.14);
  for (let i = 3; mission.biome !== 'city' && i < roadPts.length - 3; i += 3) {
    const [rx, rz] = roadPts[i];
    const [nx, nz] = roadPts[i + 1];
    const tx = nx - rx;
    const tz = nz - rz;
    const len = Math.hypot(tx, tz) || 1;
    const px = rx + (-tz / len) * 8.2;
    const pz = rz + (tx / len) * 8.2;
    if (
      Math.abs(px) > terrain.playableHalf - 16 ||
      Math.abs(pz) > terrain.playableHalf - 16
    )
      continue;
    if (Math.hypot(px - mission.playerSpawn.x, pz - mission.playerSpawn.z) < 16)
      continue;
    const blocked = colliders.some(
      (c) => Math.hypot(px - c.x, pz - c.z) < c.radius + 3.5
    );
    if (blocked) continue;
    const py = terrain.getHeight(px, pz);
    const pole = new THREE.Group();
    pole.position.set(px, py - 0.2, pz);
    pole.rotation.y = Math.atan2(tx, tz);
    const mast = shadow(new THREE.Mesh(poleGeo, poleMat));
    mast.position.y = 3.8;
    const bar = shadow(new THREE.Mesh(crossGeo, poleMat));
    bar.position.y = 7.0;
    pole.add(mast, bar);
    group.add(pole);
    colliders.push({
      x: px,
      z: pz,
      radius: 0.16,
      height: 7.6,
      baseY: py - 0.2,
      blocksShots: true,
    });
  }

  // Clearance helper so rocks/trees never block spawn, road, enemies, or buildings
  if (!mission.site)
    addBiomeOutcrops(mission.biome, group, colliders, terrain, rand);
  const landmarks = buildLandmarks(mission, group, colliders, terrain);
  const isClear = (
    x: number,
    z: number,
    minPad: number,
    roadPad = 9.5
  ): boolean => {
    if (
      Math.abs(x) > terrain.playableHalf - 8 ||
      Math.abs(z) > terrain.playableHalf - 8
    )
      return false;
    if (terrain.getRoadDistance(x, z) < roadPad) return false;
    if (
      mission.operation?.stages.some(
        (stage) =>
          stage.zone &&
          Math.hypot(x - stage.zone.x, z - stage.zone.z) <
            stage.zone.radius * 0.75 + minPad
      )
    )
      return false;
    if (
      Math.hypot(x - landmarks.station.x, z - landmarks.station.z) <
      10 + minPad
    )
      return false;
    if (Math.hypot(x - mission.playerSpawn.x, z - mission.playerSpawn.z) < 20)
      return false;
    for (const e of mission.enemies) {
      if (Math.hypot(x - e.x, z - e.z) < 14 + minPad) return false;
    }
    for (const c of colliders) {
      if (Math.hypot(x - c.x, z - c.z) < c.radius + minPad) return false;
    }
    return true;
  };

  // === CRAGGY BOULDERS & ROCK OUTCROPS ===
  const rockTex = getRockTexture();
  const rockTint =
    mission.biome === 'desert'
      ? 0xa68562
      : mission.biome === 'alpine'
        ? 0x7b838d
        : mission.biome === 'citadel'
          ? 0x5c4a3e
          : 0x77756e;
  const rockMat = new THREE.MeshStandardMaterial({
    color: rockTint,
    map: rockTex.map,
    bumpMap: rockTex.bumpMap,
    bumpScale: 0.14,
    roughness: 0.92,
    metalness: 0.04,
  });
  const rockGeos = [
    makeCraggyRockGeometry(1.3),
    makeCraggyRockGeometry(4.7),
    makeCraggyRockGeometry(8.9),
  ];

  let placedRocks = 0;
  for (
    let attempt = 0;
    attempt < mission.rockCount * 6 && placedRocks < mission.rockCount;
    attempt++
  ) {
    const x = (rand() - 0.5) * terrain.playableHalf * 2;
    const z = (rand() - 0.5) * terrain.playableHalf * 2;
    const sc = 1.1 + rand() * 3.1;
    if (!isClear(x, z, sc + 2.5, 9.0)) continue;
    const y = terrain.getHeight(x, z);
    const rm = shadow(
      new THREE.Mesh(rockGeos[placedRocks % rockGeos.length], rockMat)
    );
    rm.position.set(x, y + sc * 0.22, z);
    rm.scale.set(
      sc * (0.85 + rand() * 0.4),
      sc * (0.7 + rand() * 0.45),
      sc * (0.85 + rand() * 0.4)
    );
    rm.rotation.set(
      (rand() - 0.5) * 0.25,
      rand() * Math.PI * 2,
      (rand() - 0.5) * 0.25
    );
    group.add(rm);
    const bounds = new THREE.Box3().setFromObject(rm);
    const sz = bounds.getSize(new THREE.Vector3());
    colliders.push({
      x,
      z,
      radius: (sz.x + sz.z) * 0.21,
      baseY: bounds.min.y,
      height: sz.y,
      blocksShots: true,
    });
    placedRocks++;
  }

  // Crossed photographic foliage retains detailed silhouettes with six triangles per tree.
  const arid = mission.biome === 'desert' || mission.biome === 'citadel';
  const treeTypes = arid
    ? ['acacia']
    : mission.biome === 'alpine'
      ? ['snowpine', 'spruce']
      : ['spruce', 'elm'];
  const treeMaterials = treeTypes.map((type) => {
    const texture = new THREE.TextureLoader().load(`/images/${type}.webp`);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 2;
    const mat = new THREE.MeshBasicMaterial({
      map: texture,
      alphaTest: 0.45,
      side: THREE.DoubleSide,
      color: arid ? 0xb3b198 : 0xacb69d,
    });
    mat.addEventListener('dispose', () => texture.dispose());
    return mat;
  });
  let treeCount = 0;
  const card = new THREE.PlaneGeometry(1, 1);
  card.translate(0, 0.5, 0);
  for (
    let i = 0;
    i < mission.treeCount * 8 && treeCount < mission.treeCount;
    i++
  ) {
    const x = (rand() - 0.5) * terrain.playableHalf * 1.95,
      z = (rand() - 0.5) * terrain.playableHalf * 1.95;
    if (!isClear(x, z, 2.8, 11) || terrain.getSlope(x, z) > 0.3) continue;
    const base = terrain.getHeight(x, z),
      scale = 0.8 + rand() * 0.65;
    const which = treeCount % treeTypes.length,
      type = treeTypes[which];
    const height = (arid ? 6.2 : 10.2) * scale,
      width = height * (arid ? 1.3 : type === 'elm' ? 0.81 : 0.58);
    const rotation = rand() * Math.PI;
    for (let side = 0; side < 3; side++) {
      const face = new THREE.Mesh(card, treeMaterials[which]);
      face.position.set(x, base - 0.08, z);
      face.scale.set(width, height, 1);
      face.rotation.y = rotation + (side * Math.PI) / 3;
      face.castShadow = true;
      group.add(face);
    }
    colliders.push({
      x,
      z,
      radius: (arid ? 0.31 : 0.21) * scale,
      baseY: base,
      height: height * 0.82,
      blocksShots: true,
    });
    treeCount++;
  }

  // === GROUND SCRUB BUSHES (Instanced for zero draw-call overhead!) ===
  if (mission.bushCount > 0) {
    const grass: number[] = [],
      shades: number[] = [];
    for (let blade = 0; blade < 15; blade++) {
      const angle = rand() * Math.PI * 2,
        r = rand() * 0.6,
        x = Math.cos(angle) * r,
        z = Math.sin(angle) * r;
      const h = 0.25 + rand() * 0.75,
        sw = 0.035 + rand() * 0.055;
      grass.push(
        x - sw,
        0,
        z,
        x + sw,
        0,
        z,
        x + Math.cos(angle) * 0.22,
        h,
        z + Math.sin(angle) * 0.22
      );
      shades.push(0.48, 0.45, 0.38, 0.57, 0.53, 0.42, 0.92, 0.89, 0.62);
    }
    const bushGeo = new THREE.BufferGeometry();
    bushGeo.setAttribute(
      'position',
      new THREE.Float32BufferAttribute(grass, 3)
    );
    bushGeo.setAttribute('color', new THREE.Float32BufferAttribute(shades, 3));
    bushGeo.computeVertexNormals();
    const bushColor =
      mission.biome === 'desert'
        ? 0x6b6441
        : mission.biome === 'alpine'
          ? 0x455850
          : mission.biome === 'citadel'
            ? 0x4a3d2e
            : mission.biome === 'steppe'
              ? 0x5c5838
              : 0x3b522c;
    const bushMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(bushColor).multiplyScalar(2.1),
      vertexColors: true,
      side: THREE.DoubleSide,
    });
    const inst = new THREE.InstancedMesh(
      bushGeo,
      bushMat,
      mission.bushCount * 8
    );
    inst.castShadow = false;
    inst.receiveShadow = true;
    const dummy = new THREE.Object3D();
    let bi = 0;
    for (
      let attempt = 0;
      attempt < mission.bushCount * 16 && bi < mission.bushCount * 8;
      attempt++
    ) {
      const x = (rand() - 0.5) * terrain.playableHalf * 1.9;
      const z = (rand() - 0.5) * terrain.playableHalf * 1.9;
      if (terrain.getRoadDistance(x, z) < 7.5) continue;
      if (terrain.getSlope(x, z) > 0.28) continue;
      const y = terrain.getHeight(x, z);
      const s = 0.65 + rand() * 1.25;
      dummy.position.set(x, y - 0.035, z);
      dummy.rotation.set(
        (rand() - 0.5) * 0.2,
        rand() * Math.PI * 2,
        (rand() - 0.5) * 0.2
      );
      dummy.scale.set(s * 1.3, s * 0.62, s * 1.2);
      dummy.updateMatrix();
      inst.setMatrixAt(bi++, dummy.matrix);
    }
    inst.count = bi;
    inst.instanceMatrix.needsUpdate = true;
    group.add(inst);
  }

  const pebbles = new THREE.InstancedMesh(rockGeos[0], rockMat, 440);
  const pebble = new THREE.Object3D();
  for (let i = 0; i < pebbles.count; i++) {
    const x = (rand() - 0.5) * terrain.playableHalf * 1.95,
      z = (rand() - 0.5) * terrain.playableHalf * 1.95;
    const size = 0.08 + rand() * 0.35;
    pebble.position.set(x, terrain.getHeight(x, z) + size * 0.1, z);
    pebble.scale.set(size * 1.4, size * 0.6, size);
    pebble.rotation.y = rand() * 6.28;
    pebble.updateMatrix();
    pebbles.setMatrixAt(i, pebble.matrix);
  }
  pebbles.receiveShadow = true;
  group.add(pebbles);
  batchRigid(
    group,
    new Set([...destructibles.map((d) => d.mesh), ...landmarks.moving])
  );
  for (const prop of destructibles) {
    const rotation = prop.mesh.rotation.y;
    prop.mesh.rotation.y = 0;
    prop.mesh.updateWorldMatrix(true, true);
    const bounds = new THREE.Box3().setFromObject(prop.mesh);
    const size = bounds.getSize(new THREE.Vector3()),
      center = bounds.getCenter(new THREE.Vector3());
    const dx = center.x - prop.x,
      dz = center.z - prop.z;
    prop.collider = {
      x: prop.x + dx * Math.cos(rotation) + dz * Math.sin(rotation),
      z: prop.z - dx * Math.sin(rotation) + dz * Math.cos(rotation),
      baseY: bounds.min.y,
      height: size.y,
      halfWidth: size.x / 2,
      halfLength: size.z / 2,
      yaw: rotation,
      radius: Math.hypot(size.x, size.z) / 2,
      blocksShots: true,
    };
    prop.mesh.rotation.y = rotation;
    batchRigid(prop.mesh);
  }
  for (const solid of colliders)
    solid.baseY ??= terrain.getHeight(solid.x, solid.z) - 0.25;
  return {
    group,
    skyMesh: sky.mesh,
    animate: landmarks.tick,
    station: landmarks.station,
    skyUniforms: sky.uniforms,
    colliders,
    grid: new CollisionGrid(colliders),
    destructibles,
  };
}

function placeStructure(
  s: StructureSpawnSpec,
  index: number,
  biome: BiomeType,
  terrain: TerrainSystem,
  group: THREE.Group,
  colliders: WorldCollider[],
  destructibles: DestructibleProp[],
  concMat: THREE.Material,
  darkMat: THREE.Material,
  steelMat: THREE.Material,
  rustMat: THREE.Material,
  sandbagMat: THREE.Material,
  roofMat: THREE.Material,
  barrelRedMat: THREE.Material,
  crateWoodMat: THREE.Material,
  facadeMat: THREE.Material,
  facadeRuinMat: THREE.Material,
  smokestackMat: THREE.Material,
  rubbleMat: THREE.Material
): void {
  const y = terrain.getHeight(s.x, s.z);
  const g = new THREE.Group();
  g.position.set(s.x, y - 0.25, s.z);
  g.rotation.y = s.yaw;
  const sc = s.scale ?? 1;
  g.scale.setScalar(sc);
  const box = (
    width: number,
    length: number,
    height: number,
    lx = 0,
    lz = 0,
    blocksShots = true
  ) => {
    const sn = Math.sin(s.yaw),
      cs = Math.cos(s.yaw);
    colliders.push({
      x: s.x + sc * (lx * cs + lz * sn),
      z: s.z + sc * (lz * cs - lx * sn),
      halfWidth: width * sc * 0.5,
      halfLength: length * sc * 0.5,
      yaw: s.yaw,
      radius: Math.hypot(width, length) * sc * 0.5,
      height: height * sc,
      baseY: y - 0.25,
      blocksShots,
    });
  };

  if (s.kind === 'compound') {
    const main = shadow(
      new THREE.Mesh(new THREE.BoxGeometry(11.5, 5.2, 8.6), concMat)
    );
    main.position.y = 2.6;
    g.add(main);
    // Upper parapet walls
    for (const pz of [-4.05, 4.05]) {
      const p = shadow(
        new THREE.Mesh(new THREE.BoxGeometry(11.6, 0.7, 0.45), concMat)
      );
      p.position.set(0, 5.5, pz);
      g.add(p);
    }
    for (const px of [-5.5, 5.5]) {
      const p = shadow(
        new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.7, 8.6), concMat)
      );
      p.position.set(px, 5.5, 0);
      g.add(p);
    }
    // Recessed dark doorway & windows
    const door = new THREE.Mesh(new THREE.BoxGeometry(2.2, 2.8, 0.2), darkMat);
    door.position.set(0, 1.4, 4.26);
    g.add(door);
    for (const wx of [-3.4, 3.4]) {
      const win = new THREE.Mesh(new THREE.BoxGeometry(1.7, 1.2, 0.2), darkMat);
      win.position.set(wx, 3.3, 4.26);
      const winB = win.clone();
      winB.position.z = -4.26;
      g.add(win, winB);
    }
    // Secondary annex + rooftop water tank
    const annex = shadow(
      new THREE.Mesh(new THREE.BoxGeometry(5.2, 3.4, 5.4), concMat)
    );
    annex.position.set(6.8, 1.7, -1.0);
    g.add(annex);
    const tank = shadow(
      new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.1, 1.9, 14), steelMat)
    );
    tank.position.set(-3.2, 6.1, -1.8);
    g.add(tank);

    box(11.6, 8.6, 5.85);
    box(5.2, 5.4, 3.4, 6.8, -1);
  } else if (s.kind === 'ruin_house') {
    const body = shadow(
      new THREE.Mesh(new THREE.BoxGeometry(10.2, 6.0, 7.6), concMat)
    );
    body.position.y = 3.0;
    g.add(body);
    // Pitched roof
    const roofGeo = new THREE.ConeGeometry(6.8, 3.0, 4);
    roofGeo.rotateY(Math.PI / 4);
    const roof = shadow(new THREE.Mesh(roofGeo, roofMat));
    roof.scale.set(1.14, 1, 0.88);
    roof.position.y = 7.45;
    g.add(roof);
    // Dark windows & chimney
    for (const wy of [1.8, 4.2]) {
      for (const wx of [-3.0, 0, 3.0]) {
        const w = new THREE.Mesh(new THREE.BoxGeometry(1.3, 1.4, 0.2), darkMat);
        w.position.set(wx, wy, 3.76);
        const w2 = w.clone();
        w2.position.z = -3.76;
        g.add(w, w2);
      }
    }
    const chim = shadow(
      new THREE.Mesh(new THREE.BoxGeometry(1.0, 2.8, 1.0), concMat)
    );
    chim.position.set(2.8, 7.8, -1.2);
    g.add(chim);

    box(10.2, 7.6, 7.4);
  } else if (s.kind === 'warehouse') {
    const hall = shadow(
      new THREE.Mesh(new THREE.BoxGeometry(18.0, 7.2, 11.4), concMat)
    );
    hall.position.y = 3.6;
    g.add(hall);
    const roof = shadow(
      new THREE.Mesh(new THREE.BoxGeometry(18.8, 0.8, 12.2), roofMat)
    );
    roof.position.y = 7.5;
    g.add(roof);
    // Concrete structural buttress pilasters
    for (let px = -7.5; px <= 7.5; px += 5.0) {
      const pil = shadow(
        new THREE.Mesh(new THREE.BoxGeometry(0.8, 7.2, 11.9), concMat)
      );
      pil.position.set(px, 3.6, 0);
      g.add(pil);
    }
    // Large dark garage bay door
    const bay = new THREE.Mesh(new THREE.BoxGeometry(5.2, 4.6, 0.25), darkMat);
    bay.position.set(0, 2.3, 5.66);
    g.add(bay);
    // Roof vents
    for (const vx of [-4.5, 4.5]) {
      const vent = shadow(
        new THREE.Mesh(
          new THREE.CylinderGeometry(0.85, 0.95, 1.5, 10),
          steelMat
        )
      );
      vent.position.set(vx, 8.6, 0);
      g.add(vent);
    }
    box(18.6, 11.9, 7.9);
  } else if (s.kind === 'silo') {
    const tower = shadow(
      new THREE.Mesh(new THREE.CylinderGeometry(4.2, 4.3, 14.5, 20), steelMat)
    );
    tower.position.y = 7.25;
    g.add(tower);
    const cap = shadow(
      new THREE.Mesh(new THREE.ConeGeometry(4.45, 2.4, 20), roofMat)
    );
    cap.position.y = 15.6;
    g.add(cap);
    for (const ry of [3.5, 7.2, 10.9, 14.2]) {
      const ring = new THREE.Mesh(
        new THREE.CylinderGeometry(4.36, 4.36, 0.25, 20),
        rustMat
      );
      ring.position.y = ry;
      g.add(ring);
    }
    const ladder = new THREE.Mesh(
      new THREE.BoxGeometry(0.6, 14.2, 0.3),
      rustMat
    );
    ladder.position.set(0, 7.1, 4.4);
    g.add(ladder);
    colliders.push({
      x: s.x,
      z: s.z,
      radius: 4.5 * sc,
      height: 15.5 * sc,
      blocksShots: true,
    });
  } else if (s.kind === 'container') {
    const cMat = new THREE.MeshStandardMaterial({
      map: getCorrugatedTexture(s.color ?? '#7a3b2e'),
      roughness: 0.72,
      metalness: 0.35,
    });
    const container = shadow(
      new THREE.Mesh(new THREE.BoxGeometry(7.2, 2.9, 2.7), cMat)
    );
    container.position.y = 1.45;
    g.add(container);
    box(7.2, 2.7, 2.9);
  } else if (s.kind === 'pylon') {
    // Tall skeletal steel electrical transmission tower
    const h = 22;
    for (const sx of [-1.4, 1.4]) {
      for (const sz of [-1.4, 1.4]) {
        const leg = shadow(
          new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.16, h, 6), steelMat)
        );
        leg.position.set(sx * 0.65, h * 0.5, sz * 0.65);
        leg.rotation.z = sx * 0.045;
        leg.rotation.x = -sz * 0.045;
        g.add(leg);
      }
    }
    for (const ay of [13.5, 18.5]) {
      const arm = shadow(
        new THREE.Mesh(new THREE.BoxGeometry(10.5, 0.28, 0.32), steelMat)
      );
      arm.position.y = ay;
      g.add(arm);
    }
    for (let by = 4; by < 20; by += 4) {
      const brace = new THREE.Mesh(
        new THREE.BoxGeometry(2.4, 0.18, 2.4),
        steelMat
      );
      brace.position.y = by;
      g.add(brace);
    }
    colliders.push({
      x: s.x,
      z: s.z,
      radius: 1.8,
      height: 20,
      blocksShots: false,
    });
  } else if (s.kind === 'barrier_line') {
    for (let i = -2; i <= 2; i++) {
      const b = shadow(
        new THREE.Mesh(new THREE.BoxGeometry(2.5, 1.15, 0.68), concMat)
      );
      b.position.set(i * 2.75, 0.65, 0);
      g.add(b);
    }
    for (let i = -2; i <= 2; i++) box(2.5, 0.68, 1.23, i * 2.75);
  } else if (s.kind === 'hedgehogs') {
    for (const hx of [-3.4, 0, 3.4]) {
      const hh = new THREE.Group();
      hh.position.set(hx, 0.85, 0);
      for (const [rx, rz] of [
        [0.65, 0.45],
        [-0.65, 0.45],
        [0, -0.78],
      ]) {
        const beam = shadow(
          new THREE.Mesh(new THREE.BoxGeometry(0.18, 2.35, 0.18), rustMat)
        );
        beam.rotation.set(rx, 0, rz);
        hh.add(beam);
      }
      g.add(hh);
    }
    for (const x of [-3.4, 0, 3.4]) box(1.4, 1.4, 1.65, x, 0, false);
  } else if (s.kind === 'dragons_teeth') {
    const toothGeo = new THREE.ConeGeometry(0.95, 1.55, 4);
    toothGeo.rotateY(Math.PI / 4);
    for (let i = -3; i <= 3; i++) {
      const t = shadow(new THREE.Mesh(toothGeo, concMat));
      t.position.set(i * 2.15, 0.78, (i % 2) * 0.9);
      g.add(t);
    }
    for (let i = -3; i <= 3; i++)
      box(1.34, 1.34, 1.55, i * 2.15, (i % 2) * 0.9);
  } else if (s.kind === 'sandbags') {
    const bagGeo = new THREE.BoxGeometry(0.92, 0.34, 0.5);
    for (let row = 0; row < 3; row++) {
      for (let i = -3; i <= 3; i++) {
        const bag = shadow(new THREE.Mesh(bagGeo, sandbagMat));
        bag.position.set(
          i * 0.96 + (row % 2) * 0.25,
          0.25 + row * 0.3,
          Math.abs(i) * 0.14
        );
        g.add(bag);
      }
    }
    destructibles.push({
      mesh: g,
      x: s.x,
      y,
      z: s.z,
      radius: 3.0,
      explosive: false,
      alive: true,
    });
  } else if (s.kind === 'wreck') {
    // Charred derelict tank hull for authentic battlefield atmosphere
    const hull = shadow(
      new THREE.Mesh(new THREE.BoxGeometry(3.5, 1.1, 6.2), rustMat)
    );
    hull.position.y = 0.65;
    hull.rotation.z = 0.08;
    g.add(hull);
    const tur = shadow(
      new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.75, 3.0), rustMat)
    );
    tur.position.set(0.35, 1.45, 0.2);
    tur.rotation.set(0.1, 0.65, -0.14);
    g.add(tur);
    const bar = shadow(
      new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 3.8, 10), rustMat)
    );
    bar.rotation.x = Math.PI / 2 + 0.18;
    bar.position.set(0.95, 1.25, -2.0);
    g.add(bar);
    box(3.5, 6.2, 1.85);
  } else if (s.kind === 'barrel_cluster') {
    const offsets: Array<[number, number]> = [
      [0, 0],
      [0.85, 0.2],
      [-0.75, 0.45],
      [0.2, -0.82],
      [-0.55, -0.6],
    ];
    for (const [bx, bz] of offsets) {
      const b = shadow(
        new THREE.Mesh(
          new THREE.CylinderGeometry(0.36, 0.36, 1.08, 12),
          barrelRedMat
        )
      );
      b.position.set(bx, 0.75, bz);
      g.add(b);
    }
    destructibles.push({
      mesh: g,
      x: s.x,
      y,
      z: s.z,
      radius: 2.0,
      explosive: true,
      alive: true,
    });
  } else if (s.kind === 'crate_cluster') {
    const c1 = shadow(
      new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.05, 1.2), crateWoodMat)
    );
    c1.position.set(-0.5, 0.72, 0);
    const c2 = shadow(
      new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.9, 1.1), crateWoodMat)
    );
    c2.position.set(0.95, 0.65, 0.3);
    c2.rotation.y = 0.4;
    const c3 = shadow(
      new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.75, 0.9), crateWoodMat)
    );
    c3.position.set(-0.3, 1.6, 0.05);
    c3.rotation.y = -0.25;
    g.add(c1, c2, c3);
    destructibles.push({
      mesh: g,
      x: s.x,
      y,
      z: s.z,
      radius: 2.1,
      explosive: false,
      alive: true,
    });
  } else if (s.kind === 'apartment_tall') {
    const h = 19.5 + (index % 3) * 4.5;
    const w = 22;
    const d = 16;
    const tower = shadow(
      new THREE.Mesh(new THREE.BoxGeometry(w, h, d), facadeMat)
    );
    tower.position.y = h * 0.5;
    g.add(tower);
    // Concrete roof parapet rim & stair penthouse + HVAC box
    const cap = shadow(
      new THREE.Mesh(new THREE.BoxGeometry(w + 0.7, 0.9, d + 0.7), concMat)
    );
    cap.position.y = h + 0.45;
    const pent = shadow(
      new THREE.Mesh(new THREE.BoxGeometry(6.8, 3.2, 5.2), concMat)
    );
    pent.position.set(-4.2, h + 2.0, -2.0);
    const hvac = shadow(
      new THREE.Mesh(new THREE.BoxGeometry(4.0, 1.8, 3.4), steelMat)
    );
    hvac.position.set(5.0, h + 1.4, 2.6);
    g.add(cap, pent, hvac);
    box(w + 0.3, d + 0.3, h + 0.8);
  } else if (s.kind === 'apartment_ruin') {
    // Bombed-out staggered urban block with collapsed upper corner & rubble apron
    const hL = 14.5 + (index % 2) * 3.0;
    const hR = 9.0;
    const wingL = shadow(
      new THREE.Mesh(new THREE.BoxGeometry(12.2, hL, 15.6), facadeRuinMat)
    );
    wingL.position.set(-4.8, hL * 0.5, 0);
    const wingR = shadow(
      new THREE.Mesh(new THREE.BoxGeometry(10.0, hR, 14.2), facadeRuinMat)
    );
    wingR.position.set(5.8, hR * 0.5, 0.4);
    const slab = shadow(
      new THREE.Mesh(new THREE.BoxGeometry(9.8, 0.55, 13.6), concMat)
    );
    slab.position.set(5.8, hR + 0.15, 0.4);
    slab.rotation.z = -0.18;
    const brokenWall = shadow(
      new THREE.Mesh(new THREE.BoxGeometry(1.1, 4.2, 13.4), concMat)
    );
    brokenWall.position.set(1.2, hR + 2.0, 0.2);
    const rubble = shadow(
      new THREE.Mesh(new THREE.DodecahedronGeometry(3.4, 0), rubbleMat)
    );
    rubble.position.set(9.2, 1.1, 5.4);
    rubble.scale.set(1.4, 0.52, 1.2);
    g.add(wingL, wingR, slab, brokenWall, rubble);
    box(12.2, 15.6, hL, -4.8, 0);
    box(10, 14.2, hR, 5.8, 0.4);
  } else if (s.kind === 'monument') {
    // Stepped stone civic roundabout plinth & obelisk spire
    const base1 = shadow(
      new THREE.Mesh(new THREE.CylinderGeometry(8.2, 9.0, 0.75, 12), concMat)
    );
    base1.position.y = 0.38;
    const base2 = shadow(
      new THREE.Mesh(new THREE.BoxGeometry(5.6, 2.4, 5.6), concMat)
    );
    base2.position.y = 1.9;
    const spire = shadow(
      new THREE.Mesh(new THREE.CylinderGeometry(0.85, 1.85, 12.5, 4), steelMat)
    );
    spire.rotation.y = Math.PI / 4;
    spire.position.y = 9.2;
    g.add(base1, base2, spire);
    colliders.push({
      x: s.x,
      z: s.z,
      baseY: y - 0.25,
      height: 0.75 * sc,
      radius: 8.4 * sc,
      blocksShots: true,
    });
    box(5.6, 5.6, 3.1);
    colliders.push({
      x: s.x,
      z: s.z,
      baseY: y + 2.85 * sc,
      height: 12.5 * sc,
      radius: 1.35 * sc,
      blocksShots: true,
    });
  } else if (s.kind === 'burned_car') {
    const body = shadow(
      new THREE.Mesh(new THREE.BoxGeometry(2.05, 0.85, 4.55), rustMat)
    );
    body.position.y = 0.65;
    const cabin = shadow(
      new THREE.Mesh(new THREE.BoxGeometry(1.85, 0.68, 2.3), darkMat)
    );
    cabin.position.set(0, 1.32, 0.12);
    g.add(body, cabin);
    box(2.1, 4.6, 1.65);
  } else if (s.kind === 'streetlamp') {
    const mast = shadow(
      new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.16, 8.8, 6), steelMat)
    );
    mast.position.y = 4.4;
    const arm = new THREE.Mesh(
      new THREE.BoxGeometry(0.14, 0.14, 2.4),
      steelMat
    );
    arm.position.set(0, 8.75, -1.1);
    const hood = new THREE.Mesh(
      new THREE.BoxGeometry(0.42, 0.18, 0.72),
      darkMat
    );
    hood.position.set(0, 8.62, -2.15);
    g.add(mast, arm, hood);
    colliders.push({
      x: s.x,
      z: s.z,
      radius: 0.22,
      height: 8.8,
      baseY: y - 0.25,
      blocksShots: false,
    });
  } else if (s.kind === 'rubble_pile') {
    for (let k = 0; k < 4; k++) {
      const m = shadow(
        new THREE.Mesh(
          new THREE.DodecahedronGeometry(1.4 + (k % 2) * 0.75, 0),
          rubbleMat
        )
      );
      m.position.set(
        (k - 1.5) * 1.45,
        0.58 + (k === 1 ? 0.38 : 0),
        ((k % 2) - 0.5) * 1.1
      );
      m.scale.set(1.35, 0.55, 1.15);
      m.rotation.set(0.2 * k, 0.9 * k, 0.15 * k);
      g.add(m);
    }
    box(5.8, 3.2, 1.35);
  } else if (s.kind === 'smokestack') {
    const h = 34;
    const plinth = shadow(
      new THREE.Mesh(new THREE.BoxGeometry(6.8, 4.2, 6.8), concMat)
    );
    plinth.position.y = 2.1;
    const stack = shadow(
      new THREE.Mesh(
        new THREE.CylinderGeometry(1.45, 2.95, h, 14),
        smokestackMat
      )
    );
    stack.position.y = 4.0 + h * 0.5;
    g.add(plinth, stack);
    colliders.push({
      x: s.x,
      z: s.z,
      radius: 3.6 * sc,
      height: (h + 4) * sc,
      blocksShots: true,
    });
  } else if (s.kind === 'cooling_tower') {
    // Iconic refinery / power-plant tapered hyperbolic silhouette
    const lower = shadow(
      new THREE.Mesh(new THREE.CylinderGeometry(8.6, 13.4, 18, 18), concMat)
    );
    lower.position.y = 9.0;
    const upper = shadow(
      new THREE.Mesh(new THREE.CylinderGeometry(9.8, 8.6, 13, 18), concMat)
    );
    upper.position.y = 24.5;
    const collar = new THREE.Mesh(
      new THREE.CylinderGeometry(10.0, 10.0, 1.1, 18),
      rustMat
    );
    collar.position.y = 30.8;
    g.add(lower, upper, collar);
    colliders.push({
      x: s.x,
      z: s.z,
      radius: 12.8 * sc,
      height: 31 * sc,
      blocksShots: true,
    });
  }

  // Subtle snow cap on large buildings in alpine mission
  if (
    biome === 'alpine' &&
    (s.kind === 'warehouse' || s.kind === 'compound' || s.kind === 'container')
  ) {
    const snowMat = new THREE.MeshStandardMaterial({
      color: 0xe6edf2,
      roughness: 0.92,
    });
    const dims: [number, number, number] =
      s.kind === 'warehouse'
        ? [18.9, 0.22, 12.3]
        : s.kind === 'compound'
          ? [11.6, 0.2, 8.6]
          : [7.25, 0.16, 2.75];
    const sy =
      s.kind === 'warehouse' ? 7.98 : s.kind === 'compound' ? 5.28 : 2.96;
    const cap = new THREE.Mesh(new THREE.BoxGeometry(...dims), snowMat);
    cap.position.y = sy;
    cap.receiveShadow = true;
    g.add(cap);
  }

  group.add(g);
}
