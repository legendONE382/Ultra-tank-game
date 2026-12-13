import * as THREE from 'three';
import type { TankRig } from './tankBuilder';
import { getConcretePBR } from './textures';

function part(
  parent: THREE.Object3D,
  geometry: THREE.BufferGeometry,
  material: THREE.Material,
  x: number,
  y: number,
  z: number
) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(x, y, z);
  mesh.castShadow = mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}
const box = (
  p: THREE.Object3D,
  m: THREE.Material,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  d: number
) => part(p, new THREE.BoxGeometry(w, h, d), m, x, y, z);

export function buildFieldUnit(
  kind: 'sentry' | 'scout' | 'command' | 'friendly'
): TankRig {
  const root = new THREE.Group(),
    hullGroup = new THREE.Group(),
    turretGroup = new THREE.Group(),
    gunPivot = new THREE.Group(),
    recoilGroup = new THREE.Group(),
    muzzleNode = new THREE.Object3D();
  root.add(hullGroup);
  hullGroup.add(turretGroup);
  turretGroup.add(gunPivot);
  gunPivot.add(recoilGroup);
  recoilGroup.add(muzzleNode);
  const friendly = kind === 'friendly',
    isPost = kind === 'command';
  const armor = new THREE.MeshStandardMaterial({
    color: friendly ? 0x66755d : isPost ? 0x999187 : 0x8a7255,
    roughness: 0.84,
    metalness: 0.18,
  });
  const trim = new THREE.MeshStandardMaterial({
    color: 0x282b28,
    roughness: 0.72,
    metalness: 0.45,
  });
  const accent = new THREE.MeshStandardMaterial({
    color: friendly ? 0xced7b3 : 0xda9a4a,
    emissive: friendly ? 0x496733 : 0x794322,
    emissiveIntensity: 0.82,
    roughness: 0.55,
  });
  let width = 1.42,
    length = 2.22,
    height = 0.99;
  if (kind === 'sentry') {
    width = 0.82;
    length = 0.8;
    height = 1.67;
    // A two-legged unmanned sentry with a separate optical head and broad stabilizing feet.
    const legs: THREE.Group[] = [];
    for (const side of [-1, 1]) {
      const leg = new THREE.Group();
      leg.position.set(side * 0.39, 0.93, 0.13);
      hullGroup.add(leg);
      legs.push(leg);
      box(leg, trim, 0, -0.79, -0.11, 0.4, 0.26, 0.73);
      const shin = box(leg, armor, 0, -0.42, -0.03, 0.2, 0.7, 0.25);
      shin.rotation.x = -0.21;
      const piston = part(
        leg,
        new THREE.CylinderGeometry(0.085, 0.085, 0.58, 8),
        trim,
        0,
        -0.36,
        -0.16
      );
      piston.rotation.x = 0.24;
      part(leg, new THREE.SphereGeometry(0.15, 8, 5), trim, 0, 0, 0);
    }
    root.userData.motionParts = legs;
    root.userData.animateUnit = (t: number, speed: number) => {
      const stride = Math.sin(t * 8) * Math.min(0.34, Math.abs(speed) * 0.102);
      legs[0].rotation.x = stride;
      legs[1].rotation.x = -stride;
    };
    box(hullGroup, trim, 0, 1.03, 0.12, 1.02, 0.23, 0.69);
    turretGroup.position.y = 1.12;
    const core = part(
      turretGroup,
      new THREE.DodecahedronGeometry(0.62, 0),
      armor,
      0,
      0.3,
      0
    );
    core.scale.set(1.05, 0.82, 0.78);
    box(turretGroup, trim, 0, 0.56, -0.31, 0.64, 0.23, 0.28);
    box(turretGroup, accent, 0, 0.56, -0.46, 0.46, 0.1, 0.035);
    box(turretGroup, armor, 0, 0.37, 0.37, 0.65, 0.49, 0.28);
    part(
      turretGroup,
      new THREE.CylinderGeometry(0.035, 0.055, 0.68, 7),
      trim,
      0.41,
      0.76,
      0.08
    );
    gunPivot.position.set(0.53, 0.25, -0.03);
    box(recoilGroup, trim, 0, 0, -0.31, 0.27, 0.24, 0.6);
    muzzleNode.position.z = -0.68;
  } else if (isPost) {
    width = 6.1;
    length = 4.35;
    height = 3.4;
    armor.map = getConcretePBR('dark').map;
    box(hullGroup, trim, 0, 0.22, 0, 12.5, 0.44, 8.9);
    box(hullGroup, armor, 0, 1.66, 0, 12, 3.3, 8.45);
    box(hullGroup, trim, 0, 3.35, 0, 12.4, 0.28, 8.8);
    box(hullGroup, armor, 2.9, 3.88, -1.05, 4.0, 1.29, 3.2);
    for (const side of [-1, 1]) {
      for (let i = -2; i <= 2; i++)
        box(hullGroup, trim, i * 2.05, 2.33, side * 4.25, 1.42, 0.8, 0.12);
      for (let i = -1; i <= 1; i++)
        box(hullGroup, trim, side * 6.04, 2.35, i * 2.12, 0.13, 0.76, 1.45);
      box(hullGroup, trim, 0, 1.15, side * 4.25, 2.4, 2.32, 0.16);
      box(hullGroup, accent, 0, 2.72, side * 4.33, 0.53, 0.14, 0.14);
    }
    box(hullGroup, trim, -3.75, 4.24, -1.03, 0.15, 2.05, 0.15);
    box(hullGroup, accent, -3.75, 5.3, -1.03, 0.24, 0.25, 0.25);
    for (const x of [-5.1, -2.7, 0, 2.7, 5.1])
      box(hullGroup, trim, x, 0.45, 3.7, 1.22, 0.93, 1.2);
    turretGroup.position.y = 3.4;
  } else {
    if (friendly) {
      width = 1.64;
      length = 2.54;
    }
    box(hullGroup, trim, 0, 0.69, 0, width * 1.6, 0.48, length * 1.98);
    box(hullGroup, armor, 0, 1.04, 0, width * 1.7, 0.58, length * 2);
    box(hullGroup, armor, 0, 0.88, -length * 0.91, width * 1.76, 0.46, 0.53);
    const roof = box(
      hullGroup,
      armor,
      0,
      1.58,
      friendly ? 0.16 : 0.53,
      width * 1.35,
      0.59,
      friendly ? 2.78 : 1.75
    );
    roof.rotation.x = 0.046;
    for (const side of [-1, 1]) {
      for (const z of [-length * 0.62, length * 0.63]) {
        const tire = part(
          hullGroup,
          new THREE.CylinderGeometry(0.4, 0.4, 0.27, 14),
          trim,
          side * (width - 0.17),
          0.45,
          z
        );
        tire.rotation.z = Math.PI / 2;
        const hub = part(
          hullGroup,
          new THREE.CylinderGeometry(0.19, 0.19, 0.29, 10),
          armor,
          side * (width - 0.16),
          0.45,
          z
        );
        hub.rotation.z = Math.PI / 2;
      }
      box(
        hullGroup,
        accent,
        side * 0.81,
        1.04,
        -length - 0.04,
        0.3,
        0.15,
        0.045
      );
      box(hullGroup, armor, side * (width - 0.12), 0.88, 0, 0.23, 0.34, 1.33);
      if (friendly)
        box(
          hullGroup,
          accent,
          side * (width * 0.86),
          1.43,
          0.19,
          0.05,
          0.25,
          1.94
        );
    }
    if (friendly) {
      box(hullGroup, trim, 0, 1.39, -1.24, width * 1.24, 0.48, 0.07);
      box(hullGroup, accent, 0, 2, 0.19, 0.32, 0.18, 0.32);
      for (let i = 0; i < 3; i++)
        box(
          hullGroup,
          trim,
          0,
          1.71,
          1.14 + i * 0.25,
          width * 1.23,
          0.095,
          0.1
        );
    } else {
      turretGroup.position.set(0, 1.76, 0.33);
      box(turretGroup, trim, 0, 0.16, -0.12, 0.86, 0.39, 0.88);
      box(turretGroup, accent, 0, 0.23, -0.59, 0.45, 0.13, 0.11);
      box(recoilGroup, trim, 0, 0.09, -0.84, 0.18, 0.22, 0.59);
      muzzleNode.position.set(0, 0.09, -1.2);
    }
  }
  const charredParts: THREE.Mesh[] = [];
  root.traverse((o) => {
    if (o instanceof THREE.Mesh) charredParts.push(o);
  });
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
    armorMaterials: [armor],
    thermalMaterials: [armor, accent],
    beaconMat: accent,
    charredParts,
    hullHalfWidth: width,
    hullHalfLength: length,
    turretHeight: height,
  };
}
