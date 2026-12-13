import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { TankRig } from './tankBuilder';
import type { Quality } from './settings';

// Bake rigid details into material batches, without baking moving pivots or destructibles.
export function batchRigid(
  root: THREE.Object3D,
  excluded = new Set<THREE.Object3D>(),
  tiled = false
) {
  root.updateWorldMatrix(true, true);
  const inverse = root.matrixWorld.clone().invert();
  const groups = new Map<
    string,
    { material: THREE.Material; meshes: THREE.Mesh[] }
  >();
  const walk = (o: THREE.Object3D) => {
    if (excluded.has(o) || o instanceof THREE.InstancedMesh) return;
    if (o instanceof THREE.Mesh && !Array.isArray(o.material)) {
      const p = o.matrixWorld.elements;
      const key =
        o.material.uuid +
        (tiled ? `/${Math.floor(p[12] / 96)}/${Math.floor(p[14] / 96)}` : '');
      const group = groups.get(key);
      if (group) group.meshes.push(o);
      else groups.set(key, { material: o.material, meshes: [o] });
    }
    for (const child of o.children) walk(child);
  };
  for (const child of root.children) walk(child);
  const result: THREE.Mesh[] = [];
  for (const { material, meshes } of groups.values()) {
    const geometries = meshes.map((mesh) => {
      const geo = mesh.geometry.clone();
      geo.applyMatrix4(
        new THREE.Matrix4().multiplyMatrices(inverse, mesh.matrixWorld)
      );
      if (!geo.index)
        geo.setIndex(
          Array.from({ length: geo.attributes.position.count }, (_, i) => i)
        );
      for (const key in geo.attributes)
        if (!['position', 'normal', 'uv', 'color'].includes(key))
          geo.deleteAttribute(key);
      return geo;
    });
    const geometry = mergeGeometries(geometries, false);
    if (!geometry) continue;
    const merged = new THREE.Mesh(geometry, material);
    merged.castShadow = meshes.some((mesh) => mesh.castShadow);
    merged.receiveShadow = true;
    merged.matrixAutoUpdate = false;
    merged.updateMatrix();
    geometry.computeBoundingSphere();
    root.add(merged);
    result.push(merged);
    for (const mesh of meshes) mesh.removeFromParent();
    for (const geo of geometries) geo.dispose();
  }
  return result;
}

export function optimizeRig(rig: TankRig, remote = false) {
  if (remote) {
    rig.antennas = [];
    rig.leftDriveWheels = [];
    rig.rightDriveWheels = [];
  }
  const wheels = rig.leftWheels.concat(rig.rightWheels);
  if (wheels.length) {
    const sample = wheels[0].mesh;
    const detail = batchRigid(sample);
    const batches = detail.map((m) => {
      const instances = new THREE.InstancedMesh(
        m.geometry,
        m.material,
        wheels.length
      );
      instances.castShadow = false;
      instances.receiveShadow = true;
      instances.frustumCulled = false;
      rig.hullGroup.add(instances);
      return instances;
    });
    for (const wheel of wheels) wheel.mesh.clear();
    rig.root.userData.syncWheels = () => {
      wheels.forEach((w, i) => {
        w.mesh.updateMatrix();
        for (const inst of batches) inst.setMatrixAt(i, w.mesh.matrix);
      });
      for (const inst of batches) inst.instanceMatrix.needsUpdate = true;
    };
    rig.root.userData.syncWheels();
  }
  const pivotList: THREE.Object3D[] = [
    rig.hullGroup,
    rig.turretGroup,
    rig.gunPivot,
    rig.recoilGroup,
    ...rig.antennas,
    ...rig.leftDriveWheels,
    ...rig.rightDriveWheels,
  ];
  if (rig.citvNode) pivotList.push(rig.citvNode);
  if (rig.radarDish) pivotList.push(rig.radarDish);
  if (rig.root.userData.motionParts)
    pivotList.push(...rig.root.userData.motionParts);
  const exclude = new Set(pivotList);
  for (const wheel of wheels) exclude.add(wheel.mesh);
  const parts: THREE.Mesh[] = [];
  // Attachments read by the engine remain as lightweight transform nodes.
  for (const pivot of pivotList) parts.push(...batchRigid(pivot, exclude));
  rig.charredParts = parts.filter(
    (m) => !(m.material as THREE.Material).transparent
  );
  return rig;
}

export function disposeObjects(roots: THREE.Object3D[]) {
  const geometries = new Set<THREE.BufferGeometry>(),
    materials = new Set<THREE.Material>();
  for (const root of roots)
    root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.geometry) geometries.add(m.geometry);
      if (m.material)
        for (const mat of Array.isArray(m.material) ? m.material : [m.material])
          materials.add(mat);
      if (o instanceof THREE.InstancedMesh) o.dispose();
    });
  for (const geo of geometries) geo.dispose();
  for (const mat of materials) mat.dispose();
}

export function applyRenderBudget(root: THREE.Object3D, quality: Quality) {
  if (quality === 'high') return;
  const cache = new Map<THREE.Material, THREE.Material>();
  const sun = new THREE.Vector3(0.45, 0.82, 0.35).normalize(),
    normal = new THREE.Vector3();
  const shaded = new Set<THREE.BufferGeometry>();
  root.updateWorldMatrix(true, true);
  root.traverse((o) => {
    if (
      !(o instanceof THREE.Mesh) ||
      !(o.material instanceof THREE.MeshStandardMaterial)
    )
      return;
    const source = o.material;
    if (quality === 'performance' && !shaded.has(o.geometry)) {
      const n = o.geometry.attributes.normal;
      if (n && !o.geometry.attributes.color) {
        const color = new Float32Array(n.count * 3),
          nm = new THREE.Matrix3().getNormalMatrix(o.matrixWorld);
        for (let i = 0; i < n.count; i++) {
          normal.fromBufferAttribute(n, i).applyMatrix3(nm).normalize();
          const light =
            0.54 +
            0.26 * Math.max(0, normal.y) +
            0.65 * Math.max(0, normal.dot(sun));
          color[i * 3] = light * 1.03;
          color[i * 3 + 1] = light;
          color[i * 3 + 2] = light * 0.93;
        }
        o.geometry.setAttribute('color', new THREE.BufferAttribute(color, 3));
      }
      shaded.add(o.geometry);
    }
    let material = cache.get(source);
    if (!material) {
      const parameters = {
        color: source.color,
        map: source.map,
        emissive: source.emissive,
        vertexColors: source.vertexColors,
        transparent: source.transparent,
        opacity: source.opacity,
        side: source.side,
        alphaTest: source.alphaTest,
        depthWrite: source.depthWrite,
        polygonOffset: source.polygonOffset,
        polygonOffsetFactor: source.polygonOffsetFactor,
      };
      if (source.map && quality === 'performance') source.map.anisotropy = 1;
      const light =
        quality === 'performance'
          ? new THREE.MeshBasicMaterial({
              color: source.color,
              map: source.map,
              vertexColors: true,
              transparent: source.transparent,
              side: source.side,
              alphaTest: source.alphaTest,
              depthWrite: source.depthWrite,
              polygonOffset: source.polygonOffset,
              polygonOffsetFactor: source.polygonOffsetFactor,
              lightMap: o.name === 'terrain' ? source.aoMap : null,
              lightMapIntensity: 1.75,
            })
          : new THREE.MeshPhongMaterial({
              ...parameters,
              bumpMap: source.bumpMap,
              bumpScale: source.bumpScale * 0.6,
              shininess: 8 + (1 - source.roughness) * 22,
              specular: new THREE.Color().setScalar(
                0.035 + source.metalness * 0.16
              ),
            });
      if (light instanceof THREE.MeshPhongMaterial) {
        light.emissive = source.emissive;
        Object.defineProperty(light, 'emissiveIntensity', {
          get: () => source.emissiveIntensity,
        });
      } else {
        const original = light.color.clone();
        light.onBeforeRender = () => {
          light.color.copy(original);
          if (source.emissive.r + source.emissive.g + source.emissive.b > 0)
            light.color.lerp(
              source.emissive,
              Math.min(0.95, source.emissiveIntensity * 0.8)
            );
        };
      }
      light.addEventListener('dispose', () => source.dispose());
      material = light;
      cache.set(source, material);
    }
    o.material = material;
  });
}
