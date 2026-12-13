export interface Point3 {
  x: number;
  y: number;
  z: number;
}
export interface Collider {
  x: number;
  z: number;
  radius: number;
  height: number;
  blocksShots: boolean;
  baseY?: number;
  halfWidth?: number;
  halfLength?: number;
  yaw?: number;
  outline?: Array<[number, number]>;
}
export interface Hull {
  x: number;
  z: number;
  halfWidth: number;
  halfLength: number;
  yaw: number;
}

export function boxCollider(
  body: Hull,
  baseY: number,
  height: number
): Collider {
  return {
    ...body,
    baseY,
    height,
    radius: Math.hypot(body.halfWidth, body.halfLength),
    blocksShots: true,
  };
}

// Minimum translation along a separating axis preserves motion parallel to a wall.
export function separation(
  hull: Hull,
  solid: Collider
): { x: number; z: number } | null {
  const dx = hull.x - solid.x,
    dz = hull.z - solid.z;
  if (
    dx * dx + dz * dz >
    (Math.hypot(hull.halfWidth, hull.halfLength) + solid.radius) ** 2
  )
    return null;
  const c = Math.cos(hull.yaw),
    s = Math.sin(hull.yaw);
  if (solid.outline) {
    const p = solid.outline;
    let push = Infinity,
      nx = 0,
      nz = 0;
    for (let i = -2; i < p.length; i++) {
      const j = (i + 1) % p.length;
      let ax = i === -2 ? c : i === -1 ? s : p[j][1] - p[i][1];
      let az = i === -2 ? -s : i === -1 ? c : p[i][0] - p[j][0];
      const len = Math.hypot(ax, az) || 1;
      ax /= len;
      az /= len;
      const h = hull.x * ax + hull.z * az,
        r =
          hull.halfWidth * Math.abs(ax * c - az * s) +
          hull.halfLength * Math.abs(ax * s + az * c);
      let low = Infinity,
        high = -Infinity;
      for (const vertex of p) {
        const v = vertex[0] * ax + vertex[1] * az;
        low = Math.min(low, v);
        high = Math.max(high, v);
      }
      const left = high - h + r,
        right = h + r - low;
      if (left <= 0 || right <= 0) return null;
      if (Math.min(left, right) < push) {
        push = Math.min(left, right);
        nx = ax * (left < right ? 1 : -1);
        nz = az * (left < right ? 1 : -1);
      }
    }
    return { x: nx * (push + 0.0001), z: nz * (push + 0.0001) };
  }
  if (solid.halfWidth === undefined || solid.halfLength === undefined) {
    const x = -dx * c + dz * s,
      z = -dx * s - dz * c;
    const px = Math.max(-hull.halfWidth, Math.min(hull.halfWidth, x));
    const pz = Math.max(-hull.halfLength, Math.min(hull.halfLength, z));
    let nx = px - x,
      nz = pz - z;
    const distance = Math.hypot(nx, nz);
    if (distance >= solid.radius) return null;
    if (distance > 1e-7) {
      const depth = (solid.radius - distance + 0.0001) / distance;
      nx *= depth;
      nz *= depth;
    } else if (hull.halfWidth - Math.abs(x) < hull.halfLength - Math.abs(z)) {
      nx =
        -(Math.sign(x) || 1) *
        (hull.halfWidth - Math.abs(x) + solid.radius + 0.0001);
      nz = 0;
    } else {
      nx = 0;
      nz =
        -(Math.sign(z) || 1) *
        (hull.halfLength - Math.abs(z) + solid.radius + 0.0001);
    }
    return { x: nx * c + nz * s, z: -nx * s + nz * c };
  }
  const cb = Math.cos(solid.yaw || 0),
    sb = Math.sin(solid.yaw || 0);
  let depth = Infinity,
    pushX = 0,
    pushZ = 0;
  for (let axis = 0; axis < 4; axis++) {
    const ax = [c, s, cb, sb][axis],
      az = [-s, c, -sb, cb][axis];
    const a =
      hull.halfWidth * Math.abs(ax * c - az * s) +
      hull.halfLength * Math.abs(ax * s + az * c);
    const b =
      solid.halfWidth * Math.abs(ax * cb - az * sb) +
      solid.halfLength * Math.abs(ax * sb + az * cb);
    const projection = dx * ax + dz * az,
      overlap = a + b - Math.abs(projection);
    if (overlap <= 0) return null;
    if (overlap < depth) {
      depth = overlap;
      const sign = Math.sign(projection) || 1;
      pushX = ax * sign;
      pushZ = az * sign;
    }
  }
  return { x: pushX * (depth + 0.0001), z: pushZ * (depth + 0.0001) };
}

// Sweep an entire frame's segment, including its vertical interval, not just the endpoint.
export function segmentContact(
  a: Point3,
  b: Point3,
  solid: Collider,
  padding = 0
): number {
  let lo = 0,
    hi = 1;
  const slab = (origin: number, delta: number, min: number, max: number) => {
    if (Math.abs(delta) < 1e-9) return origin >= min && origin <= max;
    let near = (min - origin) / delta,
      far = (max - origin) / delta;
    if (near > far) [near, far] = [far, near];
    lo = Math.max(lo, near);
    hi = Math.min(hi, far);
    return lo <= hi;
  };
  const base = solid.baseY ?? 0;
  if (!slab(a.y, b.y - a.y, base - padding, base + solid.height + padding))
    return Infinity;
  const ox = a.x - solid.x,
    oz = a.z - solid.z,
    dx = b.x - a.x,
    dz = b.z - a.z;
  if (solid.outline) {
    const polygon = solid.outline;
    for (let i = 0; i < polygon.length; i++) {
      const p = polygon[i],
        q = polygon[(i + 1) % polygon.length];
      const nx = q[1] - p[1],
        nz = p[0] - q[0],
        d = nx * dx + nz * dz;
      const distance =
        nx * (a.x - p[0]) + nz * (a.z - p[1]) - padding * Math.hypot(nx, nz);
      if (Math.abs(d) < 1e-9) {
        if (distance > 0) return Infinity;
        continue;
      }
      const t = -distance / d;
      if (d < 0) lo = Math.max(lo, t);
      else hi = Math.min(hi, t);
      if (lo > hi) return Infinity;
    }
    return lo;
  }
  if (solid.halfWidth !== undefined && solid.halfLength !== undefined) {
    const c = Math.cos(solid.yaw || 0),
      s = Math.sin(solid.yaw || 0);
    if (
      !slab(
        ox * c - oz * s,
        dx * c - dz * s,
        -solid.halfWidth - padding,
        solid.halfWidth + padding
      )
    )
      return Infinity;
    if (
      !slab(
        ox * s + oz * c,
        dx * s + dz * c,
        -solid.halfLength - padding,
        solid.halfLength + padding
      )
    )
      return Infinity;
  } else {
    const qa = dx * dx + dz * dz,
      qb = ox * dx + oz * dz,
      qc = ox * ox + oz * oz - (solid.radius + padding) ** 2;
    if (qa < 1e-10) return qc <= 0 ? lo : Infinity;
    const disc = qb * qb - qa * qc;
    if (disc < 0) return Infinity;
    lo = Math.max(lo, (-qb - Math.sqrt(disc)) / qa);
    hi = Math.min(hi, (-qb + Math.sqrt(disc)) / qa);
  }
  return lo <= hi ? lo : Infinity;
}

export class CollisionGrid {
  private cells = new Map<string, Collider[]>();
  constructor(
    colliders: Collider[],
    private cellSize = 24
  ) {
    for (const solid of colliders)
      this.visit(
        solid.x - solid.radius,
        solid.z - solid.radius,
        solid.x + solid.radius,
        solid.z + solid.radius,
        (key) => {
          const list = this.cells.get(key);
          if (list) list.push(solid);
          else this.cells.set(key, [solid]);
        }
      );
  }
  private visit(
    x0: number,
    z0: number,
    x1: number,
    z1: number,
    fn: (key: string) => void
  ) {
    for (
      let x = Math.floor(x0 / this.cellSize);
      x <= Math.floor(x1 / this.cellSize);
      x++
    )
      for (
        let z = Math.floor(z0 / this.cellSize);
        z <= Math.floor(z1 / this.cellSize);
        z++
      )
        fn(`${x},${z}`);
  }
  query(x0: number, z0: number, x1: number, z1: number): Collider[] {
    const found = new Set<Collider>();
    this.visit(x0, z0, x1, z1, (key) => {
      const list = this.cells.get(key);
      if (list) for (const s of list) found.add(s);
    });
    return Array.from(found);
  }
  trace(a: Point3, b: Point3, padding = 0) {
    let earliest = Infinity;
    for (const s of this.query(
      Math.min(a.x, b.x) - padding,
      Math.min(a.z, b.z) - padding,
      Math.max(a.x, b.x) + padding,
      Math.max(a.z, b.z) + padding
    ))
      if (s.blocksShots)
        earliest = Math.min(earliest, segmentContact(a, b, s, padding));
    return earliest;
  }
}
