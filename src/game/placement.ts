import type { PlatformBox } from './types';

export type PlacementLayer =
  | 'roads_bridges_interactives'
  | 'huts_npcs'
  | 'tall_trees'
  | 'statues_rocks'
  | 'flora';

export type PlacementPriority = 1 | 2 | 3 | 4 | 5;

export const PLACEMENT_PRIORITY: Record<PlacementLayer, PlacementPriority> = {
  roads_bridges_interactives: 1,
  huts_npcs: 2,
  tall_trees: 3,
  statues_rocks: 4,
  flora: 5,
};

export interface PlacementColliderSpec {
  minY: number;
  maxY: number;
  /** Optional override radius for circle colliders (e.g. narrow tree trunk vs wide canopy). */
  radius?: number;
  /** Optional override half-extents for box colliders. */
  halfX?: number;
  halfZ?: number;
}

export interface PlacementCircleInput {
  id: string;
  layer: PlacementLayer;
  priority: PlacementPriority;
  x: number;
  z: number;
  radius: number;
  collider?: PlacementColliderSpec;
}

export interface PlacementBoxInput {
  id: string;
  layer: PlacementLayer;
  priority: PlacementPriority;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  collider?: PlacementColliderSpec;
}

export interface PlacementSegmentInput {
  id: string;
  layer: PlacementLayer;
  priority: PlacementPriority;
  ax: number;
  az: number;
  bx: number;
  bz: number;
  halfWidth: number;
}

export type PlacementEntry =
  | ({ kind: 'circle' } & PlacementCircleInput)
  | ({ kind: 'box' } & PlacementBoxInput)
  | ({ kind: 'segment' } & PlacementSegmentInput);

const CELL_SIZE = 10;

function cellCoord(v: number): number {
  return Math.floor(v / CELL_SIZE);
}

function cellKey(cx: number, cz: number): string {
  return `${cx},${cz}`;
}

function distSqPointToSegment2D(
  px: number,
  pz: number,
  ax: number,
  az: number,
  bx: number,
  bz: number,
): number {
  const dx = bx - ax;
  const dz = bz - az;
  const lenSq = dx * dx + dz * dz;
  if (lenSq <= 1e-8) {
    const ex = px - ax;
    const ez = pz - az;
    return ex * ex + ez * ez;
  }
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / lenSq));
  const cx = ax + t * dx;
  const cz = az + t * dz;
  const ex = px - cx;
  const ez = pz - cz;
  return ex * ex + ez * ez;
}

function circleOverlapsBox(
  cx: number,
  cz: number,
  radius: number,
  minX: number,
  maxX: number,
  minZ: number,
  maxZ: number,
  gap: number,
): boolean {
  const closestX = Math.max(minX, Math.min(cx, maxX));
  const closestZ = Math.max(minZ, Math.min(cz, maxZ));
  const dx = cx - closestX;
  const dz = cz - closestZ;
  const limit = radius + gap;
  return dx * dx + dz * dz < limit * limit;
}

function boxOverlapsSegment(
  minX: number,
  maxX: number,
  minZ: number,
  maxZ: number,
  ax: number,
  az: number,
  bx: number,
  bz: number,
  halfWidth: number,
  gap: number,
): boolean {
  const pad = halfWidth + gap;
  const eMinX = minX - pad;
  const eMaxX = maxX + pad;
  const eMinZ = minZ - pad;
  const eMaxZ = maxZ + pad;

  // Quick reject using segment bounds
  if (Math.max(ax, bx) < eMinX || Math.min(ax, bx) > eMaxX) return false;
  if (Math.max(az, bz) < eMinZ || Math.min(az, bz) > eMaxZ) return false;

  // Test box center as circle approximation + segment sample points
  const cx = (minX + maxX) * 0.5;
  const cz = (minZ + maxZ) * 0.5;
  const rx = (maxX - minX) * 0.5;
  const rz = (maxZ - minZ) * 0.5;
  const steps = Math.max(2, Math.ceil(Math.hypot(bx - ax, bz - az) / Math.max(0.75, pad * 0.6)));
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const sx = ax + (bx - ax) * t;
    const sz = az + (bz - az) * t;
    if (
      Math.abs(sx - cx) < rx + pad &&
      Math.abs(sz - cz) < rz + pad &&
      circleOverlapsBox(sx, sz, halfWidth, minX, maxX, minZ, maxZ, gap)
    ) {
      return true;
    }
  }
  return false;
}

function getEntryBounds(entry: PlacementEntry): [number, number, number, number] {
  if (entry.kind === 'circle') {
    return [
      entry.x - entry.radius,
      entry.x + entry.radius,
      entry.z - entry.radius,
      entry.z + entry.radius,
    ];
  }
  if (entry.kind === 'box') {
    return [entry.minX, entry.maxX, entry.minZ, entry.maxZ];
  }
  return [
    Math.min(entry.ax, entry.bx) - entry.halfWidth,
    Math.max(entry.ax, entry.bx) + entry.halfWidth,
    Math.min(entry.az, entry.bz) - entry.halfWidth,
    Math.max(entry.az, entry.bz) + entry.halfWidth,
  ];
}

/**
 * Pure-TypeScript anti-overlap spatial hitbox registry for world placement.
 * Lower numeric priority means higher importance (1 = roads/bridges/interactives ... 5 = flora).
 * Objects never overlap higher- or same-priority entries within `minGap`.
 */
export class PlacementRegistry {
  private readonly entries: PlacementEntry[] = [];
  private readonly grid = new Map<string, number[]>();

  private insertIntoGrid(index: number, entry: PlacementEntry): void {
    const [minX, maxX, minZ, maxZ] = getEntryBounds(entry);
    const x0 = cellCoord(minX);
    const x1 = cellCoord(maxX);
    const z0 = cellCoord(minZ);
    const z1 = cellCoord(maxZ);
    for (let cx = x0; cx <= x1; cx++) {
      for (let cz = z0; cz <= z1; cz++) {
        const key = cellKey(cx, cz);
        let bucket = this.grid.get(key);
        if (!bucket) {
          bucket = [];
          this.grid.set(key, bucket);
        }
        bucket.push(index);
      }
    }
  }

  private queryCandidateIndices(minX: number, maxX: number, minZ: number, maxZ: number): number[] {
    const x0 = cellCoord(minX);
    const x1 = cellCoord(maxX);
    const z0 = cellCoord(minZ);
    const z1 = cellCoord(maxZ);
    const out: number[] = [];
    const seen = new Set<number>();
    for (let cx = x0; cx <= x1; cx++) {
      for (let cz = z0; cz <= z1; cz++) {
        const bucket = this.grid.get(cellKey(cx, cz));
        if (!bucket) continue;
        for (let i = 0; i < bucket.length; i++) {
          const idx = bucket[i];
          if (!seen.has(idx)) {
            seen.add(idx);
            out.push(idx);
          }
        }
      }
    }
    return out;
  }

  registerCircle(input: PlacementCircleInput): PlacementEntry {
    const entry: PlacementEntry = { kind: 'circle', ...input };
    const idx = this.entries.length;
    this.entries.push(entry);
    this.insertIntoGrid(idx, entry);
    return entry;
  }

  registerBox(input: PlacementBoxInput): PlacementEntry {
    const minX = Math.min(input.minX, input.maxX);
    const maxX = Math.max(input.minX, input.maxX);
    const minZ = Math.min(input.minZ, input.maxZ);
    const maxZ = Math.max(input.minZ, input.maxZ);
    const entry: PlacementEntry = { kind: 'box', ...input, minX, maxX, minZ, maxZ };
    const idx = this.entries.length;
    this.entries.push(entry);
    this.insertIntoGrid(idx, entry);
    return entry;
  }

  registerSegment(input: PlacementSegmentInput): PlacementEntry {
    const entry: PlacementEntry = { kind: 'segment', ...input };
    const idx = this.entries.length;
    this.entries.push(entry);
    this.insertIntoGrid(idx, entry);
    return entry;
  }

  canPlaceCircle(
    x: number,
    z: number,
    radius: number,
    priority: PlacementPriority,
    minGap = 0,
  ): boolean {
    const gap = Math.max(0, minGap);
    const reach = radius + gap;
    const candidates = this.queryCandidateIndices(x - reach, x + reach, z - reach, z + reach);
    for (let i = 0; i < candidates.length; i++) {
      const other = this.entries[candidates[i]];
      if (other.priority > priority) continue;
      if (other.kind === 'circle') {
        const limit = radius + other.radius + gap;
        const dx = x - other.x;
        const dz = z - other.z;
        if (dx * dx + dz * dz < limit * limit) return false;
      } else if (other.kind === 'box') {
        if (circleOverlapsBox(x, z, radius, other.minX, other.maxX, other.minZ, other.maxZ, gap)) {
          return false;
        }
      } else {
        const limit = radius + other.halfWidth + gap;
        if (distSqPointToSegment2D(x, z, other.ax, other.az, other.bx, other.bz) < limit * limit) {
          return false;
        }
      }
    }
    return true;
  }

  canPlaceBox(
    minX: number,
    maxX: number,
    minZ: number,
    maxZ: number,
    priority: PlacementPriority,
    minGap = 0,
  ): boolean {
    const loX = Math.min(minX, maxX);
    const hiX = Math.max(minX, maxX);
    const loZ = Math.min(minZ, maxZ);
    const hiZ = Math.max(minZ, maxZ);
    const gap = Math.max(0, minGap);
    const candidates = this.queryCandidateIndices(loX - gap, hiX + gap, loZ - gap, hiZ + gap);
    for (let i = 0; i < candidates.length; i++) {
      const other = this.entries[candidates[i]];
      if (other.priority > priority) continue;
      if (other.kind === 'circle') {
        if (circleOverlapsBox(other.x, other.z, other.radius, loX, hiX, loZ, hiZ, gap)) {
          return false;
        }
      } else if (other.kind === 'box') {
        if (
          loX - gap < other.maxX &&
          hiX + gap > other.minX &&
          loZ - gap < other.maxZ &&
          hiZ + gap > other.minZ
        ) {
          return false;
        }
      } else if (
        boxOverlapsSegment(
          loX,
          hiX,
          loZ,
          hiZ,
          other.ax,
          other.az,
          other.bx,
          other.bz,
          other.halfWidth,
          gap,
        )
      ) {
        return false;
      }
    }
    return true;
  }

  tryRegisterCircle(input: PlacementCircleInput, minGap = 0): boolean {
    if (!this.canPlaceCircle(input.x, input.z, input.radius, input.priority, minGap)) {
      return false;
    }
    this.registerCircle(input);
    return true;
  }

  tryRegisterBox(input: PlacementBoxInput, minGap = 0): boolean {
    if (!this.canPlaceBox(input.minX, input.maxX, input.minZ, input.maxZ, input.priority, minGap)) {
      return false;
    }
    this.registerBox(input);
    return true;
  }

  getSolidColliders(): PlatformBox[] {
    const boxes: PlatformBox[] = [];
    for (let i = 0; i < this.entries.length; i++) {
      const entry = this.entries[i];
      if (entry.kind === 'segment' || !entry.collider) continue;
      const col = entry.collider;
      if (entry.kind === 'circle') {
        const r = col.radius ?? entry.radius;
        boxes.push({
          id: `col_${entry.id}`,
          minX: entry.x - r,
          maxX: entry.x + r,
          minY: col.minY,
          maxY: col.maxY,
          minZ: entry.z - r,
          maxZ: entry.z + r,
          kind: 'solid',
          active: true,
        });
      } else {
        const cx = (entry.minX + entry.maxX) * 0.5;
        const cz = (entry.minZ + entry.maxZ) * 0.5;
        const hx = col.halfX ?? (entry.maxX - entry.minX) * 0.5;
        const hz = col.halfZ ?? (entry.maxZ - entry.minZ) * 0.5;
        boxes.push({
          id: `col_${entry.id}`,
          minX: cx - hx,
          maxX: cx + hx,
          minY: col.minY,
          maxY: col.maxY,
          minZ: cz - hz,
          maxZ: cz + hz,
          kind: 'solid',
          active: true,
        });
      }
    }
    return boxes;
  }

  getEntries(): ReadonlyArray<PlacementEntry> {
    return this.entries;
  }
}
