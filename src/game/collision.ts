import { SEA_LEVEL, getPathMask, getSlopeDegrees, getTerrainNormalTuple } from './terrain';
import type { Vec3Like } from './types';

export type ColliderShape = 'cylinder' | 'box' | 'sphere';

export interface CylinderCollider {
  id: string;
  shape: 'cylinder';
  x: number;
  z: number;
  radius: number;
  minY: number;
  maxY: number;
  active?: boolean;
  tag?: string;
}

export interface BoxCollider {
  id: string;
  shape: 'box';
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
  active?: boolean;
  tag?: string;
}

export interface SphereCollider {
  id: string;
  shape: 'sphere';
  x: number;
  y: number;
  z: number;
  radius: number;
  active?: boolean;
  tag?: string;
}

export type PrimitiveCollider = CylinderCollider | BoxCollider | SphereCollider;

export interface HorizontalSlideResult {
  x: number;
  z: number;
  collided: boolean;
  hitIds: string[];
}

export const STEP_HEIGHT = 0.85;
export const WALKABLE_TERRAIN_SLOPE_DEGREES = 46;
export const SLIDE_SLOPE_THRESHOLD_DEGREES = 50;
export const MAX_JUMP_SLOPE_DEGREES = SLIDE_SLOPE_THRESHOLD_DEGREES;

export interface SlopeSlideResult {
  canJump: boolean;
  isSliding: boolean;
  slideVx: number;
  slideVz: number;
  slopeDeg: number;
}

interface GridEntry {
  collider: PrimitiveCollider;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  cells: number[];
  stamp: number;
}

const CELL_KEY_OFFSET = 32768;
const CELL_KEY_STRIDE = 65536;
const SLIDE_ITERATIONS = 3;
const STEP_UP_CLEARANCE = STEP_HEIGHT;

function packCellKey(cx: number, cz: number): number {
  return (cx + CELL_KEY_OFFSET) * CELL_KEY_STRIDE + (cz + CELL_KEY_OFFSET);
}

function colliderFootprintBounds(c: PrimitiveCollider): {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
} {
  if (c.shape === 'box') {
    return { minX: c.minX, maxX: c.maxX, minZ: c.minZ, maxZ: c.maxZ };
  }
  const r = Math.max(0, c.radius);
  return {
    minX: c.x - r,
    maxX: c.x + r,
    minZ: c.z - r,
    maxZ: c.z + r,
  };
}

function rayIntersectBox(
  ox: number,
  oy: number,
  oz: number,
  ndx: number,
  ndy: number,
  ndz: number,
  maxDist: number,
  box: BoxCollider,
): number | null {
  let tmin = -Infinity;
  let tmax = Infinity;

  if (Math.abs(ndx) < 1e-8) {
    if (ox < box.minX || ox > box.maxX) return null;
  } else {
    const inv = 1 / ndx;
    let t1 = (box.minX - ox) * inv;
    let t2 = (box.maxX - ox) * inv;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    if (t1 > tmin) tmin = t1;
    if (t2 < tmax) tmax = t2;
    if (tmin > tmax) return null;
  }

  if (Math.abs(ndy) < 1e-8) {
    if (oy < box.minY || oy > box.maxY) return null;
  } else {
    const inv = 1 / ndy;
    let t1 = (box.minY - oy) * inv;
    let t2 = (box.maxY - oy) * inv;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    if (t1 > tmin) tmin = t1;
    if (t2 < tmax) tmax = t2;
    if (tmin > tmax) return null;
  }

  if (Math.abs(ndz) < 1e-8) {
    if (oz < box.minZ || oz > box.maxZ) return null;
  } else {
    const inv = 1 / ndz;
    let t1 = (box.minZ - oz) * inv;
    let t2 = (box.maxZ - oz) * inv;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    if (t1 > tmin) tmin = t1;
    if (t2 < tmax) tmax = t2;
    if (tmin > tmax) return null;
  }

  if (tmax < 1e-6 || tmin > maxDist) return null;
  const hitT = tmin >= 0 ? tmin : 0;
  return hitT <= maxDist ? hitT : null;
}

function rayIntersectCylinder(
  ox: number,
  oy: number,
  oz: number,
  ndx: number,
  ndy: number,
  ndz: number,
  maxDist: number,
  cyl: CylinderCollider,
): number | null {
  const r = cyl.radius;
  const rSq = r * r;
  let bestT = Infinity;

  // Curved side surface
  const rx = ox - cyl.x;
  const rz = oz - cyl.z;
  const a = ndx * ndx + ndz * ndz;
  if (a > 1e-10) {
    const b = 2 * (rx * ndx + rz * ndz);
    const c = rx * rx + rz * rz - rSq;
    const disc = b * b - 4 * a * c;
    if (disc >= 0) {
      const sqrtD = Math.sqrt(disc);
      const t0 = (-b - sqrtD) / (2 * a);
      const t1 = (-b + sqrtD) / (2 * a);
      if (t0 >= 0 && t0 <= maxDist) {
        const hy = oy + ndy * t0;
        if (hy >= cyl.minY && hy <= cyl.maxY && t0 < bestT) {
          bestT = t0;
        }
      } else if (t0 < 0 && t1 > 1e-6 && oy >= cyl.minY && oy <= cyl.maxY) {
        // Ray origin is inside the cylinder volume
        bestT = 0;
      }
      if (t1 >= 0 && t1 <= maxDist && t1 < bestT) {
        const hy = oy + ndy * t1;
        if (hy >= cyl.minY && hy <= cyl.maxY) {
          bestT = t1;
        }
      }
    }
  } else if (rx * rx + rz * rz <= rSq && oy >= cyl.minY && oy <= cyl.maxY) {
    bestT = 0;
  }

  // Bottom and top circular caps
  if (Math.abs(ndy) > 1e-8) {
    const tMinCap = (cyl.minY - oy) / ndy;
    if (tMinCap >= 0 && tMinCap <= maxDist && tMinCap < bestT) {
      const hx = ox + ndx * tMinCap - cyl.x;
      const hz = oz + ndz * tMinCap - cyl.z;
      if (hx * hx + hz * hz <= rSq) {
        bestT = tMinCap;
      }
    }
    const tMaxCap = (cyl.maxY - oy) / ndy;
    if (tMaxCap >= 0 && tMaxCap <= maxDist && tMaxCap < bestT) {
      const hx = ox + ndx * tMaxCap - cyl.x;
      const hz = oz + ndz * tMaxCap - cyl.z;
      if (hx * hx + hz * hz <= rSq) {
        bestT = tMaxCap;
      }
    }
  }

  return bestT <= maxDist ? bestT : null;
}

function rayIntersectSphere(
  ox: number,
  oy: number,
  oz: number,
  ndx: number,
  ndy: number,
  ndz: number,
  maxDist: number,
  sph: SphereCollider,
): number | null {
  const rx = ox - sph.x;
  const ry = oy - sph.y;
  const rz = oz - sph.z;
  const b = rx * ndx + ry * ndy + rz * ndz;
  const c = rx * rx + ry * ry + rz * rz - sph.radius * sph.radius;

  if (c <= 0) {
    // Origin is inside or on surface of sphere
    return c < -1e-9 || b < 0 ? 0 : null;
  }
  if (b > 0) return null;

  const disc = b * b - c;
  if (disc < 0) return null;

  const t = -b - Math.sqrt(disc);
  return t >= 0 && t <= maxDist ? t : null;
}

export class ColliderRegistry {
  private readonly cellSize: number;
  private readonly invCellSize: number;
  private readonly entries = new Map<string, GridEntry>();
  private readonly grid = new Map<number, Set<GridEntry>>();
  private queryStamp = 0;

  constructor(cellSize = 12) {
    this.cellSize = Math.max(2, cellSize);
    this.invCellSize = 1 / this.cellSize;
  }

  private insertEntry(collider: PrimitiveCollider): void {
    if (this.entries.has(collider.id)) {
      this.remove(collider.id);
    }

    const bounds = colliderFootprintBounds(collider);
    const minCx = Math.floor(bounds.minX * this.invCellSize);
    const maxCx = Math.floor(bounds.maxX * this.invCellSize);
    const minCz = Math.floor(bounds.minZ * this.invCellSize);
    const maxCz = Math.floor(bounds.maxZ * this.invCellSize);

    const cells: number[] = [];
    const entry: GridEntry = {
      collider,
      minX: bounds.minX,
      maxX: bounds.maxX,
      minZ: bounds.minZ,
      maxZ: bounds.maxZ,
      cells,
      stamp: 0,
    };

    for (let cx = minCx; cx <= maxCx; cx++) {
      for (let cz = minCz; cz <= maxCz; cz++) {
        const key = packCellKey(cx, cz);
        let bucket = this.grid.get(key);
        if (!bucket) {
          bucket = new Set<GridEntry>();
          this.grid.set(key, bucket);
        }
        bucket.add(entry);
        cells.push(key);
      }
    }

    this.entries.set(collider.id, entry);
  }

  registerCylinder(c: Omit<CylinderCollider, 'shape'>): CylinderCollider {
    const collider: CylinderCollider = {
      id: c.id,
      shape: 'cylinder',
      x: c.x,
      z: c.z,
      radius: Math.max(0.01, c.radius),
      minY: Math.min(c.minY, c.maxY),
      maxY: Math.max(c.minY, c.maxY),
      active: c.active ?? true,
      tag: c.tag,
    };
    this.insertEntry(collider);
    return collider;
  }

  registerBox(c: Omit<BoxCollider, 'shape'>): BoxCollider {
    const collider: BoxCollider = {
      id: c.id,
      shape: 'box',
      minX: Math.min(c.minX, c.maxX),
      maxX: Math.max(c.minX, c.maxX),
      minY: Math.min(c.minY, c.maxY),
      maxY: Math.max(c.minY, c.maxY),
      minZ: Math.min(c.minZ, c.maxZ),
      maxZ: Math.max(c.minZ, c.maxZ),
      active: c.active ?? true,
      tag: c.tag,
    };
    this.insertEntry(collider);
    return collider;
  }

  registerSphere(c: Omit<SphereCollider, 'shape'>): SphereCollider {
    const collider: SphereCollider = {
      id: c.id,
      shape: 'sphere',
      x: c.x,
      y: c.y,
      z: c.z,
      radius: Math.max(0.01, c.radius),
      active: c.active ?? true,
      tag: c.tag,
    };
    this.insertEntry(collider);
    return collider;
  }

  setActive(id: string, active: boolean): void {
    const entry = this.entries.get(id);
    if (entry) {
      entry.collider.active = active;
    }
  }

  remove(id: string): void {
    const entry = this.entries.get(id);
    if (!entry) return;
    for (let i = 0; i < entry.cells.length; i++) {
      const key = entry.cells[i];
      const bucket = this.grid.get(key);
      if (bucket) {
        bucket.delete(entry);
        if (bucket.size === 0) {
          this.grid.delete(key);
        }
      }
    }
    this.entries.delete(id);
  }

  clear(): void {
    this.entries.clear();
    this.grid.clear();
    this.queryStamp = 0;
  }

  getCount(): number {
    return this.entries.size;
  }

  queryNearby(x: number, z: number, range = 18): PrimitiveCollider[] {
    const r = Math.max(0, range);
    const rSq = r * r;
    const minCx = Math.floor((x - r) * this.invCellSize);
    const maxCx = Math.floor((x + r) * this.invCellSize);
    const minCz = Math.floor((z - r) * this.invCellSize);
    const maxCz = Math.floor((z + r) * this.invCellSize);

    const stamp = ++this.queryStamp;
    const results: PrimitiveCollider[] = [];

    for (let cx = minCx; cx <= maxCx; cx++) {
      for (let cz = minCz; cz <= maxCz; cz++) {
        const bucket = this.grid.get(packCellKey(cx, cz));
        if (!bucket) continue;
        for (const entry of bucket) {
          if (entry.stamp === stamp) continue;
          entry.stamp = stamp;
          if (entry.collider.active === false) continue;

          // Distance from query point (x, z) to collider XZ footprint
          const clampedX = Math.max(entry.minX, Math.min(entry.maxX, x));
          const clampedZ = Math.max(entry.minZ, Math.min(entry.maxZ, z));
          const dx = x - clampedX;
          const dz = z - clampedZ;
          if (dx * dx + dz * dz <= rSq) {
            results.push(entry.collider);
          }
        }
      }
    }

    return results;
  }

  resolveHorizontalSlide(
    x: number,
    y: number,
    z: number,
    playerRadius: number,
    playerHeight: number,
    queryRange = 18,
  ): HorizontalSlideResult {
    const radius = Math.max(0.05, playerRadius);
    const footY = y + STEP_UP_CLEARANCE;
    const headY = Math.max(footY + 0.05, y + playerHeight);
    const nearby = this.queryNearby(x, z, queryRange);

    if (nearby.length === 0) {
      return { x, z, collided: false, hitIds: [] };
    }

    let curX = x;
    let curZ = z;
    let collided = false;
    const hitSet = new Set<string>();

    for (let iter = 0; iter < SLIDE_ITERATIONS; iter++) {
      let moved = false;

      for (let i = 0; i < nearby.length; i++) {
        const col = nearby[i];
        if (col.active === false) continue;

        if (col.shape === 'cylinder') {
          if (col.maxY <= footY || col.minY >= headY) continue;
          const dx = curX - col.x;
          const dz = curZ - col.z;
          const minDist = col.radius + radius;
          const distSq = dx * dx + dz * dz;
          if (distSq < minDist * minDist) {
            const dist = Math.sqrt(distSq);
            if (dist > 1e-6) {
              const push = minDist - dist;
              curX += (dx / dist) * push;
              curZ += (dz / dist) * push;
            } else {
              curX += minDist;
            }
            collided = true;
            moved = true;
            hitSet.add(col.id);
          }
        } else if (col.shape === 'box') {
          if (col.maxY <= footY || col.minY >= headY) continue;
          const clampedX = Math.max(col.minX, Math.min(col.maxX, curX));
          const clampedZ = Math.max(col.minZ, Math.min(col.maxZ, curZ));
          const dx = curX - clampedX;
          const dz = curZ - clampedZ;
          const distSq = dx * dx + dz * dz;

          if (distSq > 1e-12) {
            if (distSq < radius * radius) {
              const dist = Math.sqrt(distSq);
              const push = radius - dist;
              curX += (dx / dist) * push;
              curZ += (dz / dist) * push;
              collided = true;
              moved = true;
              hitSet.add(col.id);
            }
          } else {
            // Player center is inside the box XZ footprint — push out through nearest face
            const penLeft = curX - col.minX;
            const penRight = col.maxX - curX;
            const penBack = curZ - col.minZ;
            const penFront = col.maxZ - curZ;

            if (penLeft <= penRight && penLeft <= penBack && penLeft <= penFront) {
              curX = col.minX - radius;
            } else if (penRight <= penBack && penRight <= penFront) {
              curX = col.maxX + radius;
            } else if (penBack <= penFront) {
              curZ = col.minZ - radius;
            } else {
              curZ = col.maxZ + radius;
            }
            collided = true;
            moved = true;
            hitSet.add(col.id);
          }
        } else {
          // Sphere collider
          if (col.y + col.radius <= footY || col.y - col.radius >= headY) continue;
          const closestY = Math.max(footY, Math.min(headY, col.y));
          const dy = col.y - closestY;
          const crossSq = col.radius * col.radius - dy * dy;
          if (crossSq <= 0) continue;

          const effRadius = Math.sqrt(crossSq);
          const dx = curX - col.x;
          const dz = curZ - col.z;
          const minDist = effRadius + radius;
          const distSq = dx * dx + dz * dz;
          if (distSq < minDist * minDist) {
            const dist = Math.sqrt(distSq);
            if (dist > 1e-6) {
              const push = minDist - dist;
              curX += (dx / dist) * push;
              curZ += (dz / dist) * push;
            } else {
              curX += minDist;
            }
            collided = true;
            moved = true;
            hitSet.add(col.id);
          }
        }
      }

      if (!moved) break;
    }

    return {
      x: curX,
      z: curZ,
      collided,
      hitIds: Array.from(hitSet),
    };
  }

  raycastFirstHit(
    ox: number,
    oy: number,
    oz: number,
    dx: number,
    dy: number,
    dz: number,
    maxDist: number,
    queryRange = 18,
  ): number | null {
    if (maxDist <= 0) return null;
    const len = Math.hypot(dx, dy, dz);
    if (len < 1e-8) return null;

    const ndx = dx / len;
    const ndy = dy / len;
    const ndz = dz / len;

    const midX = ox + ndx * maxDist * 0.5;
    const midZ = oz + ndz * maxDist * 0.5;
    const effectiveRange = Math.max(queryRange, maxDist * 0.5 + 2);
    const nearby = this.queryNearby(midX, midZ, effectiveRange);

    let closest: number | null = null;

    for (let i = 0; i < nearby.length; i++) {
      const col = nearby[i];
      if (col.active === false) continue;

      let hit: number | null = null;
      if (col.shape === 'box') {
        hit = rayIntersectBox(ox, oy, oz, ndx, ndy, ndz, maxDist, col);
      } else if (col.shape === 'cylinder') {
        hit = rayIntersectCylinder(ox, oy, oz, ndx, ndy, ndz, maxDist, col);
      } else {
        hit = rayIntersectSphere(ox, oy, oz, ndx, ndy, ndz, maxDist, col);
      }

      if (hit !== null && (closest === null || hit < closest)) {
        closest = hit;
      }
    }

    return closest;
  }
}

export function evaluateSlopeSlide(x: number, z: number, onPlatform: boolean): SlopeSlideResult {
  const slopeDeg = getSlopeDegrees(x, z);
  const onTrail = getPathMask(x, z) > 0.2;
  if (onPlatform || onTrail || slopeDeg < SLIDE_SLOPE_THRESHOLD_DEGREES) {
    return {
      canJump: true,
      isSliding: false,
      slideVx: 0,
      slideVz: 0,
      slopeDeg,
    };
  }

  const [nx, , nz] = getTerrainNormalTuple(x, z);
  const horizLen = Math.hypot(nx, nz) || 1;
  const steepT = Math.max(0, Math.min(1, (slopeDeg - SLIDE_SLOPE_THRESHOLD_DEGREES) / 30));
  const speed = 5.5 + steepT * 6.0; // Scales 5.5 m/s -> 11.5 m/s

  return {
    canJump: false,
    isSliding: true,
    slideVx: (nx / horizLen) * speed,
    slideVz: (nz / horizLen) * speed,
    slopeDeg,
  };
}

export class SafeGroundTracker {
  private lastSafe: Vec3Like | null = null;

  constructor(initial?: Vec3Like) {
    if (initial) {
      this.lastSafe = { x: initial.x, y: initial.y, z: initial.z };
    }
  }

  recordIfSafe(pos: Vec3Like, onPlatform: boolean, inHazard: boolean): void {
    if (inHazard) return;
    if (onPlatform || (getSlopeDegrees(pos.x, pos.z) <= 24 && pos.y >= SEA_LEVEL + 1.3)) {
      this.lastSafe = { x: pos.x, y: pos.y, z: pos.z };
    }
  }

  getSafeReturnPoint(fallback: Vec3Like): Vec3Like {
    if (this.lastSafe) {
      return { x: this.lastSafe.x, y: this.lastSafe.y, z: this.lastSafe.z };
    }
    return { x: fallback.x, y: fallback.y, z: fallback.z };
  }

  reset(pos: Vec3Like): void {
    this.lastSafe = { x: pos.x, y: pos.y, z: pos.z };
  }
}
