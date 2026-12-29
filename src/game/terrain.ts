import type { Vec3Like, ZoneId } from './types';

export const SEA_LEVEL = 0;
export const ISLAND_SIZE = 280;
export const HERO_SCALE = 0.74;
export const MAX_WALKABLE_SLOPE_DEGREES = 46;

// Compact diorama cluster shift constants: pulls every zone tight around the central Volcano & Hub
// while keeping all local puzzle/enemy spacing inside zones/*.ts and enemies.ts intact.
export const HUB_SHIFT = { x: 0, z: 22 } as const;
export const CH1_SHIFT = { x: -4, z: 28 } as const;
export const CH2_SHIFT = { x: -16, z: -2 } as const;
export const CH3_SHIFT = { x: 6, z: -2 } as const;

export function lerpScalar(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function hash2D(x: number, y: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

export function valueNoise2D(x: number, y: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const a = hash2D(ix, iy);
  const b = hash2D(ix + 1, iy);
  const c = hash2D(ix, iy + 1);
  const d = hash2D(ix + 1, iy + 1);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

export function fbm2D(x: number, y: number, octaves = 4): number {
  let sum = 0;
  let amp = 0.5;
  let freq = 1;
  for (let i = 0; i < octaves; i++) {
    sum += amp * (valueNoise2D(x * freq, y * freq) * 2 - 1);
    freq *= 2.04;
    amp *= 0.5;
  }
  return sum;
}

export function ridged2D(x: number, y: number, octaves = 3): number {
  let sum = 0;
  let amp = 0.55;
  let freq = 1;
  for (let i = 0; i < octaves; i++) {
    const n = 1 - Math.abs(valueNoise2D(x * freq, y * freq) * 2 - 1);
    sum += amp * n * n;
    freq *= 2.1;
    amp *= 0.48;
  }
  return sum;
}

export function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

export function distToSegment2D(
  px: number,
  pz: number,
  ax: number,
  az: number,
  bx: number,
  bz: number,
): number {
  const dx = bx - ax;
  const dz = bz - az;
  const lenSq = dx * dx + dz * dz || 1;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / lenSq));
  const cx = ax + t * dx;
  const cz = az + t * dz;
  return Math.hypot(px - cx, pz - cz);
}

export function projectOnSegmentT(
  px: number,
  pz: number,
  ax: number,
  az: number,
  bx: number,
  bz: number,
): number {
  const dx = bx - ax;
  const dz = bz - az;
  const lenSq = dx * dx + dz * dz || 1;
  return Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / lenSq));
}

// ============================================================================
// COMPACT DIORAMA ROUTE PATHS (ZERO DEAD EMPTY SPACE BETWEEN ZONES)
// ============================================================================
export const ROUTE_PATHS: Record<
  'chapter1' | 'chapter2' | 'chapter3' | 'chapter4',
  ReadonlyArray<[number, number, number, number]>
> = {
  chapter1: [
    [0, 84, -22, 76], // Hub west arch out to West Suspension Bridge
    [-22, 76, -45, 64], // Bridge crossing waterfall creek into Ch1 plaza
    [-45, 64, -50, 52], // Ramp up to Hollow Log Tunnel terrace
    [-50, 52, -64, 52], // Straight E-W through Hollow Log Tunnel (-58, 52)
    [-64, 52, -69, 42], // Smooth terraced descent into Mushroom Valley (-69, 42)
    [-69, 42, -80, 30], // Valley out to Scale Lift pad (-80, 30)
    [-80, 30, -86, 22], // Scale Lift to 1st Ancient Lantern cliff (-86, 22)
  ],
  chapter2: [
    [-46.5, 60, -49.5, 32], // Scenic cliff trail heading north from Ch1 junction
    [-49.5, 32, -62, 4], // Upper terrace overlooking waterfall gorge
    [-62, 4, -67.5, -26.5], // Canyon ridge pass to Ch2 checkpoint
    [-67.5, -26.5, -63.5, -37.8], // Checkpoint to Canyon Overlook & Broken Bridge
  ],
  chapter3: [
    [0, 84, 22, 78], // Hub east arch to East Bay Bridge
    [22, 78, 39, 72], // Bridge to East Coastal Terrace
    [39, 72, 48, 56], // Stepped ascent past East beach cove
    [48, 56, 51, 47], // Up to Amphitheater checkpoint & grand gateway
    [51, 47, 68, 42], // Wide open entrance into Circular Stone Amphitheater
  ],
  chapter4: [
    [0, 84, 0, 64], // Hub north stone avenue to Lotus Pond Bridge
    [0, 64, 0, 48], // Bridge & steps up to Red Bridge & Seal Portal
    [0, 48, 0, 10], // Stepped Basalt Terraces ascent
  ],
};

export const PATH_SEGMENTS: ReadonlyArray<[number, number, number, number]> = [
  ...ROUTE_PATHS.chapter1,
  ...ROUTE_PATHS.chapter3,
  ...ROUTE_PATHS.chapter4,
  ...ROUTE_PATHS.chapter2,
];

export function getPathMask(x: number, z: number): number {
  let minDist = 999;
  for (let i = 0; i < PATH_SEGMENTS.length; i++) {
    const [ax, az, bx, bz] = PATH_SEGMENTS[i];
    const d = distToSegment2D(x, z, ax, az, bx, bz);
    if (d < minDist) minDist = d;
  }
  return 1 - smoothstep(2.4, 5.4, minDist);
}

// ============================================================================
// ELEVATED WATER POOLS & CASCADING RIVERS (SINGLE SOURCE OF TRUTH)
// ============================================================================
export interface WaterPoolSpec {
  id: string;
  x: number;
  z: number;
  radiusX: number;
  radiusZ: number;
  surfaceY: number;
  bedY: number;
  hasLilypads?: boolean;
}

export const WATER_POOLS: ReadonlyArray<WaterPoolSpec> = [
  // Central Lilypad Lotus Pond nestled between Hub, Volcano & Amphitheater
  {
    id: 'central_lotus_pond',
    x: 16.5,
    z: 60.5,
    radiusX: 11.5,
    radiusZ: 9.2,
    surfaceY: 6.1,
    bedY: 4.1,
    hasLilypads: true,
  },
  // West Waterfall Creek Pool between Hub and Chapter 1
  {
    id: 'west_creek_pool',
    x: -28.0,
    z: 65.5,
    radiusX: 8.8,
    radiusZ: 8.2,
    surfaceY: 5.5,
    bedY: 3.6,
    hasLilypads: true,
  },
  // Chapter 2 Upper Waterfall Grotto Pool (Level 3)
  {
    id: 'ch2_upper_pool',
    x: -40.5,
    z: -33.5,
    radiusX: 5.2,
    radiusZ: 4.8,
    surfaceY: 25.8,
    bedY: 24.4,
  },
  // Chapter 2 Middle Cascade Pool (Level 2)
  {
    id: 'ch2_mid_pool',
    x: -47.2,
    z: -42.5,
    radiusX: 5.2,
    radiusZ: 4.8,
    surfaceY: 13.8,
    bedY: 12.2,
  },
  // Chapter 2 Lower Waterwheel Plunge Bay (Level 0 sea-level turquoise basin)
  {
    id: 'ch2_plunge_pool',
    x: -52.0,
    z: -50.0,
    radiusX: 13.5,
    radiusZ: 12.5,
    surfaceY: SEA_LEVEL + 0.08,
    bedY: -2.2,
  },
  // Volcano 46.0m Cold Water Basin (Level 4)
  {
    id: 'volcano_cold_pool',
    x: 0,
    z: -2,
    radiusX: 7.2,
    radiusZ: 6.2,
    surfaceY: 46.0,
    bedY: 45.1,
  },
];

export interface WaterfallSpec {
  id: string;
  sourceX: number;
  sourceY: number;
  sourceZ: number;
  targetX: number;
  targetY: number;
  targetZ: number;
  width: number;
  hasRockCleft: boolean;
  splashRadius: number;
}

/**
 * Single source of truth for every waterfall & cascading stream on the island.
 * Every entry originates either directly from an upper pool rim in WATER_POOLS
 * (`hasRockCleft: false`) or from a sculpted rocky cliff cleft (`hasRockCleft: true`),
 * flows inside a heightmap-carved rocky channel (never floating over grass), and
 * splashes with a foam ring into a lower pool or submerged coastal sea bay.
 */
export const WATERFALL_SPECS: ReadonlyArray<WaterfallSpec> = [
  // 1) Volcano Cold Pool NW rim -> Carved NW Basalt Cascade Shelf
  {
    id: 'volcano_to_ridge',
    sourceX: -5.8,
    sourceY: 45.95,
    sourceZ: -5.4,
    targetX: -20.8,
    targetY: 35.6,
    targetZ: -17.6,
    width: 3.4,
    hasRockCleft: false,
    splashRadius: 3.2,
  },
  // 2) Carved NW Ridge Cliff Cleft -> Chapter 2 Upper Waterfall Grotto Pool
  {
    id: 'ridge_to_ch2_grotto',
    sourceX: -21.2,
    sourceY: 35.6,
    sourceZ: -18.0,
    targetX: -38.2,
    targetY: 25.82,
    targetZ: -31.8,
    width: 3.8,
    hasRockCleft: true,
    splashRadius: 3.6,
  },
  // 3) Ch2 Upper Grotto Pool SW rim -> Ch2 Middle Cascade Pool
  {
    id: 'ch2_upper_to_mid',
    sourceX: -42.4,
    sourceY: 25.8,
    sourceZ: -36.2,
    targetX: -46.2,
    targetY: 13.82,
    targetZ: -41.2,
    width: 4.6,
    hasRockCleft: false,
    splashRadius: 4.4,
  },
  // 4) Ch2 Middle Cascade Pool SW rim -> Ch2 Waterwheel Plunge Bay (sea level)
  {
    id: 'ch2_mid_to_plunge',
    sourceX: -48.6,
    sourceY: 13.8,
    sourceZ: -44.8,
    targetX: -51.6,
    targetY: SEA_LEVEL + 0.08,
    targetZ: -49.2,
    width: 5.2,
    hasRockCleft: false,
    splashRadius: 5.4,
  },
  // 5) Sculpted West Creek Mossy Cliff Cleft -> West Creek Pool (replaces floating grass ribbon)
  {
    id: 'west_creek_cleft_falls',
    sourceX: -30.6,
    sourceY: 10.6,
    sourceZ: 52.8,
    targetX: -28.6,
    targetY: 5.52,
    targetZ: 59.8,
    width: 3.4,
    hasRockCleft: true,
    splashRadius: 3.4,
  },
  // 6) West Creek Pool south rim -> West Coastal Bay (under Hub West Suspension Bridge)
  {
    id: 'west_creek_to_bay',
    sourceX: -28.5,
    sourceY: 5.5,
    sourceZ: 72.6,
    targetX: -30.8,
    targetY: SEA_LEVEL + 0.06,
    targetZ: 81.2,
    width: 4.0,
    hasRockCleft: false,
    splashRadius: 4.0,
  },
  // 7) Central Lotus Pond SE rim -> East Turquoise Bay (under Hub East Suspension Bridge)
  {
    id: 'lotus_pond_to_east_bay',
    sourceX: 22.6,
    sourceY: 6.1,
    sourceZ: 66.8,
    targetX: 27.6,
    targetY: SEA_LEVEL + 0.06,
    targetZ: 76.8,
    width: 4.0,
    hasRockCleft: false,
    splashRadius: 4.2,
  },
];

/**
 * Strict Chapter 4 volcanic lava domain predicate (shared between terrain logic
 * and GLSL shader bounds): guarantees zero lava tint or fissures ever leak into
 * Hub, Chapter 1, Chapter 2, Chapter 3, or the NE Frog Shrine.
 */
export function isInChapter4LavaZone(x: number, z: number, y?: number): boolean {
  if (z >= 46 || Math.hypot(x, z + 6) >= 36) return false;
  return y === undefined || y >= 22;
}

// ============================================================================
// SINGLE SOURCE OF TRUTH FOR SIGNPOSTS, CHECKPOINTS, VISTA LOOKOUTS & KEEP-OUTS
// ============================================================================
export const SIGNPOST_COORDS: ReadonlyArray<{ id: string; x: number; z: number }> = [
  { id: 'sign_hub_ch1', x: -10.5, z: 81.5 },
  { id: 'sign_hub_ch3', x: 10.5, z: 81.0 },
  { id: 'sign_hub_ch4', x: 4.8, z: 71.0 },
  { id: 'sign_ch1_ch2_fork', x: -46.0, z: 58.0 },
];

export const CHECKPOINT_COORDS: ReadonlyArray<{ id: string; x: number; z: number }> = [
  { id: 'cp_hub', x: 0, z: 90 },
  { id: 'cp_ch1', x: -46.5, z: 64.2 },
  { id: 'cp_ch2', x: -67.5, z: -26.5 },
  { id: 'cp_ch3', x: 50.2, z: 46.8 },
  { id: 'cp_ch4', x: -4.2, z: 51.2 },
];

export interface VistaLookoutSpec {
  id: string;
  x: number;
  z: number;
  yaw: number;
  labelAz: string;
}

export const VISTA_LOOKOUTS: ReadonlyArray<VistaLookoutSpec> = [
  { id: 'vista_west_forest', x: -40.5, z: 76.5, yaw: -2.4, labelAz: 'Qərb Şəlalə və Meşə Baxışı' },
  { id: 'vista_canyon_ridge', x: -72.0, z: -8.0, yaw: -0.7, labelAz: 'Sallanma Kanyonu Zirvəsi' },
  { id: 'vista_east_coast', x: 42.5, z: 70.5, yaw: 0.9, labelAz: 'Şərq Körfəz və Amfiteatr Baxışı' },
  { id: 'vista_volcano_gate', x: 35.5, z: 6.5, yaw: 0.45, labelAz: 'Qədim Qurbağa Qülləsi Baxışı' },
];

export interface KeepOutCircle {
  id: string;
  x: number;
  z: number;
  radius: number;
}

export interface KeepOutSegment {
  id: string;
  ax: number;
  az: number;
  bx: number;
  bz: number;
  halfWidth: number;
}

export const MAP_KEEP_OUT_CIRCLES: ReadonlyArray<KeepOutCircle> = [
  // Hub clearing, village plaza & south pier cove
  { id: 'hub_clearing', x: 0, z: 84, radius: 20.5 },
  { id: 'hub_south_cove', x: 0, z: 105, radius: 11.0 },
  // Central water basins
  { id: 'central_lotus_pond', x: 16.5, z: 60.5, radius: 13.0 },
  { id: 'west_creek_pool', x: -28.0, z: 65.5, radius: 10.5 },
  // Chapter 1: Checkpoint, Hollow Log Tunnel, Mushroom Valley, Scale Lift, Lantern 1
  { id: 'ch1_cp_clear', x: -46.5, z: 64.2, radius: 10.5 },
  { id: 'ch1_tunnel', x: -58, z: 52, radius: 11.5 },
  { id: 'ch1_valley', x: -69, z: 42, radius: 15.5 },
  { id: 'ch1_scale', x: -80, z: 30, radius: 11.0 },
  { id: 'ch1_lantern', x: -86, z: 22, radius: 10.5 },
  // Chapter 2: Checkpoint, Canyon Overlook, Waterfall Pools, Puffer Deck, Lantern 2
  { id: 'ch2_cp_clear', x: -67.5, z: -26.5, radius: 10.5 },
  { id: 'ch2_overlook', x: -63.5, z: -37.8, radius: 10.0 },
  { id: 'ch2_plunge_pool', x: -52, z: -50, radius: 16.5 },
  { id: 'ch2_upper_pool', x: -41.5, z: -34.0, radius: 10.5 },
  { id: 'ch2_mid_pool', x: -47.2, z: -42.5, radius: 9.5 },
  { id: 'ch2_puffer_deck', x: -68.5, z: -58.5, radius: 11.5 },
  { id: 'ch2_lantern', x: -72, z: -48, radius: 10.5 },
  // Chapter 3: Amphitheater Checkpoint + Open SW Entrance + Entire Stone Amphitheater Arena
  { id: 'ch3_cp_clear', x: 50.2, z: 46.8, radius: 10.5 },
  { id: 'ch3_cave_arena', x: 70, z: 42, radius: 24.5 },
  // NE Frog Shrine & Watchtower discovery pocket + East Beach Cove
  { id: 'ne_frog_shrine', x: 35.5, z: 6.5, radius: 12.0 },
  { id: 'east_beach_cove', x: 54.0, z: 82.0, radius: 11.0 },
  // Chapter 4: Red Bridge Plaza, Volcano Core, Cold Pool & Summit
  { id: 'ch4_bridge_plaza', x: 0, z: 48, radius: 13.5 },
  { id: 'ch4_volcano_core', x: 0, z: -6, radius: 33.0 },
  // All 4 Signposts + All 4 Scenic Vista Lookouts
  ...SIGNPOST_COORDS.map((s) => ({ id: s.id, x: s.x, z: s.z, radius: 4.8 })),
  ...VISTA_LOOKOUTS.map((v) => ({ id: v.id, x: v.x, z: v.z, radius: 7.5 })),
];

export const MAP_KEEP_OUT_SEGMENTS: ReadonlyArray<KeepOutSegment> = [
  ...PATH_SEGMENTS.map(([ax, az, bx, bz], idx) => ({
    id: `route_seg_${idx}`,
    ax,
    az,
    bx,
    bz,
    halfWidth: 5.5,
  })),
  // Chapter 1 shortcut fallen-log bridge corridor
  { id: 'ch1_shortcut_lane', ax: -81.5, az: 26.5, bx: -53, bz: 57, halfWidth: 5.0 },
  // Chapter 2 grapple swing corridor + canyon sea gorge + vine shortcut
  { id: 'ch2_grapple_lane', ax: -63.5, az: -38, bx: -68.5, bz: -60, halfWidth: 11.0 },
  { id: 'ch2_gorge_lane', ax: -52, az: -50, bx: -96, bz: -92, halfWidth: 13.5 },
  { id: 'ch2_vine_lane', ax: -71.2, az: -43.5, bx: -67.8, bz: -25.5, halfWidth: 5.0 },
  // Chapter 3 open amphitheater entry corridor + NE bridge to Frog Shrine
  { id: 'ch3_entry_corridor', ax: 48, az: 47, bx: 70, bz: 42, halfWidth: 8.5 },
  { id: 'ch3_ne_shrine_bridge', ax: 52, az: 24, bx: 36, bz: 8, halfWidth: 5.2 },
  // Chapter 4 volcanic staircase & switch flanks + east magma chute
  { id: 'ch4_ascent_corridor', ax: 0, az: 54, bx: 0, bz: -22, halfWidth: 12.5 },
  { id: 'ch4_magma_chute', ax: 6, az: -12, bx: 15, bz: 46, halfWidth: 5.5 },
  // Carved waterfall channels stay clear of random trees & boulders
  ...WATERFALL_SPECS.map((wf) => ({
    id: `waterfall_${wf.id}`,
    ax: wf.sourceX,
    az: wf.sourceZ,
    bx: wf.targetX,
    bz: wf.targetZ,
    halfWidth: wf.width * 0.65,
  })),
];

export function isInObstacleKeepOut(x: number, z: number, extraMargin = 0): boolean {
  for (let i = 0; i < MAP_KEEP_OUT_CIRCLES.length; i++) {
    const c = MAP_KEEP_OUT_CIRCLES[i];
    if (Math.hypot(x - c.x, z - c.z) < c.radius + extraMargin) return true;
  }
  for (let i = 0; i < MAP_KEEP_OUT_SEGMENTS.length; i++) {
    const s = MAP_KEEP_OUT_SEGMENTS[i];
    if (distToSegment2D(x, z, s.ax, s.az, s.bx, s.bz) < s.halfWidth + extraMargin) return true;
  }
  return false;
}

export function isInFloraKeepOut(x: number, z: number): boolean {
  if (getPathMask(x, z) > 0.24) return true;
  if (Math.hypot(x, z - 84) < 11.0) return true;
  if (Math.hypot(x + 58, z - 52) < 7.5) return true;
  if (Math.hypot(x + 69, z - 42) < 8.5) return true;
  if (Math.hypot(x + 80, z - 30) < 6.8) return true;
  if (Math.hypot(x - 70, z - 42) < 20.5) return true;
  if (distToSegment2D(x, z, 48, 47, 70, 42) < 5.5) return true;
  if (Math.hypot(x, z + 6) < 35.0) return true;
  if (distToSegment2D(x, z, 0, 52, 0, 10) < 10.5) return true;
  for (let i = 0; i < WATER_POOLS.length; i++) {
    const p = WATER_POOLS[i];
    const rx = (x - p.x) / (p.radiusX + 1.4);
    const rz = (z - p.z) / (p.radiusZ + 1.4);
    if (rx * rx + rz * rz < 1) return true;
  }
  for (let i = 0; i < WATERFALL_SPECS.length; i++) {
    const wf = WATERFALL_SPECS[i];
    if (distToSegment2D(x, z, wf.sourceX, wf.sourceZ, wf.targetX, wf.targetZ) < wf.width * 0.72 + 0.8) {
      return true;
    }
  }
  for (let i = 0; i < SIGNPOST_COORDS.length; i++) {
    if (Math.hypot(x - SIGNPOST_COORDS[i].x, z - SIGNPOST_COORDS[i].z) < 2.6) return true;
  }
  for (let i = 0; i < CHECKPOINT_COORDS.length; i++) {
    if (Math.hypot(x - CHECKPOINT_COORDS[i].x, z - CHECKPOINT_COORDS[i].z) < 3.2) return true;
  }
  for (let i = 0; i < VISTA_LOOKOUTS.length; i++) {
    if (Math.hypot(x - VISTA_LOOKOUTS[i].x, z - VISTA_LOOKOUTS[i].z) < 5.5) return true;
  }
  return false;
}

// ============================================================================
// STEPPED DIORAMA PLATEAU HELPERS
// ============================================================================
function smootherstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * t * (t * (t * 6 - 15) + 10);
}

function plateauBlend(dist: number, flatRadius: number, cliffWidth: number): number {
  return 1 - smootherstep(flatRadius, flatRadius + cliffWidth, dist);
}

function quantizeDioramaHeight(rawH: number): number {
  // Snaps ambient land elevation into crisp stepped geological terraces (6m, 12m, 18m, 25m)
  // with C2-smooth flat walkable tops and steep 50-65° rock risers between tiers.
  if (rawH < 2.2) return rawH;
  const step = 6.2;
  const scaled = (rawH - 2.2) / step;
  const idx = Math.floor(scaled);
  const frac = scaled - idx;
  // Wide flat plateau top (0..0.68), smooth-crested steep cliff riser (0.68..0.98)
  const riser = smootherstep(0.68, 0.98, frac);
  return 2.2 + (idx + riser) * step;
}

// ============================================================================
// COMPACT, STEPPED, MULTI-TIER DIORAMA HEIGHTMAP (LEVELS 0 -> 4, ZERO DEAD SPACE)
// ============================================================================
export function getTerrainHeight(x: number, z: number): number {
  // 1. Compact asymmetric island silhouette sculpted tightly around the 5 zones
  //    (eliminates the huge dead empty outskirts of the old 440m flat island!)
  const cx = x * 0.94;
  const cz = (z - 18) * 0.98;
  const radial = Math.hypot(cx, cz);
  const ang = Math.atan2(cz, cx);

  // Sculpt distinct zone peninsulas & recessed turquoise coastal bays
  const coastWarp =
    Math.sin(ang * 3 + 0.55) * 6.5 +
    Math.cos(ang * 4 - 0.8) * 5.0 +
    fbm2D(x * 0.024, z * 0.024, 2) * 7.5;
  const baseCoastR = 96 + coastWarp;

  // Keep zone peninsulas firmly on land while carving turquoise bays between them
  const hubLand = plateauBlend(Math.hypot(x, z - 84), 20, 9);
  const ch1Land = plateauBlend(Math.hypot(x + 68, z - 44), 30, 10);
  const ch2Land = plateauBlend(Math.hypot(x + 56, z + 38), 29, 10);
  const ch3Land = plateauBlend(Math.hypot(x - 66, z - 42), 29, 10);
  const neLand = plateauBlend(Math.hypot(x - 36, z - 6), 19, 8);
  const volcanoLand = plateauBlend(Math.hypot(x, z + 6), 40, 12);

  const macroLand = 1 - smoothstep(baseCoastR - 14, baseCoastR + 3, radial);
  const landMask = Math.max(macroLand, hubLand, ch1Land, ch2Land, ch3Land, neLand, volcanoLand);

  // Steep coastal sea cliff dropoff into turquoise sea bed
  let h = -7.5 + fbm2D(x * 0.028, z * 0.028, 2) * 1.4 + landMask * 15.0;

  // Subtle ambient stepped diorama shelves on secondary land shoulders
  if (landMask > 0.15) {
    const ambientRaw =
      7.2 +
      fbm2D(x * 0.02 + 2.4, z * 0.02 - 1.3, 3) * 7.8 +
      ridged2D(x * 0.032, z * 0.032, 2) * 4.5;
    const terraced = quantizeDioramaHeight(ambientRaw);
    h = lerpScalar(h, terraced, smoothstep(0.35, 0.85, landMask));
  }

  // 2. LEVEL 0 (0-2m): Sandy Beach Coves & Coastal Bays for Wooden Piers
  //    South Hub sandy bay (0, 106), East Amphitheater beach (54, 82), SW Ch1 beach (-56, 80)
  const southCove = plateauBlend(Math.hypot(x, z - 105), 8.5, 6.0);
  h = lerpScalar(h, 1.05, southCove * 0.94);

  const southPierWater = plateauBlend(Math.hypot(x, z - 116), 7.0, 5.5);
  h = lerpScalar(h, -2.4, southPierWater * 0.96);

  const eastBeach = plateauBlend(Math.hypot(x - 54, z - 82), 8.0, 5.5);
  h = lerpScalar(h, 1.15, eastBeach * 0.94);

  const eastBayChannel = plateauBlend(distToSegment2D(x, z, 28, 76, 30, 106), 3.6, 4.5);
  h = lerpScalar(h, -1.6, eastBayChannel * 0.92);

  const swBeach = plateauBlend(Math.hypot(x + 56, z - 80), 7.5, 5.5);
  h = lerpScalar(h, 1.1, swBeach * 0.94);

  const westBayChannel = plateauBlend(distToSegment2D(x, z, -28, 66, -34, 104), 4.0, 4.6);
  h = lerpScalar(h, -1.5, westBayChannel * 0.92);

  // 3. LEVEL 4 (35-68m): Towering Stepped Basalt Volcano + 46.5m Cold Water Basin + 60.5m Summit
  const vDist = Math.hypot(x, z + 8);
  if (vDist < 54) {
    const vBase = Math.exp(-(vDist * vDist) / 1450);
    const vCore = Math.exp(-(vDist * vDist) / 680);
    const vAng = Math.atan2(z + 8, x);
    const vFlutes = Math.abs(Math.sin(vAng * 6 + vDist * 0.06)) * 5.2;
    const vCrags = ridged2D(x * 0.055, (z + 8) * 0.055, 3) * 8.5;
    let vHeight = 14 + vBase * 42 + vCore * 22 + vBase * (vFlutes + vCrags);

    // Quantize outer volcano flanks into dramatic stepped basalt ledges (55-65° cliff faces)
    const vStepped = 12 + Math.floor((vHeight - 12) / 8.0) * 8.0 + smoothstep(0.68, 0.96, ((vHeight - 12) % 8.0) / 8.0) * 8.0;
    vHeight = lerpScalar(vHeight, vStepped, 0.58);

    const vBlend = 1 - smoothstep(26, 52, vDist);
    h = Math.max(h, lerpScalar(h, vHeight, vBlend));
  }

  // Dramatic 67-68m North Caldera Spires framing the Final Beacon behind (0, -18)
  const spireLeft = plateauBlend(Math.hypot(x + 9.5, z + 26.5), 3.2, 5.5);
  h = lerpScalar(h, 67.5, spireLeft * 0.92);
  const spireRight = plateauBlend(Math.hypot(x - 10.2, z + 25.5), 3.4, 5.5);
  h = lerpScalar(h, 66.8, spireRight * 0.92);

  // Chapter 4 Cold Water Basin plateau at (0, -2) -> 46.4m rim, recessed 45.4m crystal basin floor
  const poolDist = Math.hypot(x, z + 2);
  const poolFlat = plateauBlend(poolDist, 6.4, 4.4);
  h = lerpScalar(h, 46.4, poolFlat * 0.995);
  const poolInner = plateauBlend(poolDist, 4.4, 2.2);
  h = lerpScalar(h, 45.4, poolInner * 0.96);

  // Chapter 4 Final Beacon Summit plateau at (0, -18) -> 60.5m
  const summitDist = Math.hypot(x, z + 18);
  const summitFlat = plateauBlend(summitDist, 5.2, 4.2);
  h = lerpScalar(h, 60.5, summitFlat * 0.97);

  // Carve dramatic eastern lava chute down the volcano flank strictly inside Chapter 4 (z < 45.5)
  const lavaChuteDist = distToSegment2D(x, z, 6.5, -14, 14.2, 40.0);
  if (lavaChuteDist < 6.2 && z > -16 && z < 45.5 && Math.hypot(x, z + 6) < 38) {
    const chT = projectOnSegmentT(x, z, 6.5, -14, 14.2, 40.0);
    const chuteCut = (1 - smootherstep(1.8, 5.8, lavaChuteDist)) * (1 - chT * 0.35);
    h -= chuteCut * 4.0;
  }

  // Level Red Bridge & Obsidian Seal Portal plaza at (0, 46.5..53.5) -> Level 2 (12.2m)
  const portalPlazaDist = distToSegment2D(x, z, 0, 53.0, 0, 47.0);
  const portalPlazaBlend = plateauBlend(portalPlazaDist, 5.2, 3.8);
  h = lerpScalar(h, 12.2, portalPlazaBlend * 0.98);

  // Chapter 4 walkable central ascent ramp from Red Bridge (0, 46) -> Cold Pool rim (0, 4)
  // Steep 55-65° basalt cliff walls stay outside |x| > 9 so players must use the central route!
  const rampDist = distToSegment2D(x, z, 0, 45.5, 0, 3.5);
  if (rampDist < 10.5 && z < 47.5 && z > 1.5) {
    const tRamp = 1 - Math.max(0, Math.min(1, (z - 3.5) / 42.0));
    const rampY = 12.2 + tRamp * 34.3;
    const rampBlend = 1 - smoothstep(4.6, 10.2, rampDist);
    h = lerpScalar(h, rampY, rampBlend * 0.96);
  }

  // 3 crisp stepped basalt terraces under the 3 Lava Rune Blocks + switches (z = 35.5, 25.5, 15.5)
  const volcanoTerraces: ReadonlyArray<[number, number]> = [
    [35.5, 20.4],
    [25.5, 28.5],
    [15.5, 36.7],
  ];
  for (let i = 0; i < volcanoTerraces.length; i++) {
    const [tz, ty] = volcanoTerraces[i];
    const bx = 1 - smoothstep(6.6, 9.6, Math.abs(x));
    const bz = 1 - smoothstep(2.0, 5.4, Math.abs(z - tz));
    const tBlend = bx * bz;
    if (tBlend > 0.001) {
      h = lerpScalar(h, ty, tBlend * 0.92);
    }
  }

  // 4. LEVEL 1 (7.5m): Hub — Ancient Oak Peninsula (0, 84) + North Lotus Bridge Approach
  const hubDist = Math.hypot(x, z - 84);
  const hubBlend = plateauBlend(hubDist, 16.5, 5.2);
  h = lerpScalar(h, 7.5, hubBlend * 0.98);

  // Smooth ceremonial bridge channel from Hub north arch (0, 66) to Red Bridge plaza (0, 51)
  const hubToCh4Dist = distToSegment2D(x, z, 0, 74, 0, 50);
  if (hubToCh4Dist < 8.5 && z >= 48 && z <= 76) {
    const tN = projectOnSegmentT(x, z, 0, 74, 0, 50);
    let targetN = lerpScalar(7.5, 12.2, smoothstep(0.15, 0.92, tN));
    // Carve clean stream depression right beneath bridge_hub_north (z = 54.5..62.0)
    const underNorthBridge = smoothstep(53.5, 55.8, z) * (1 - smoothstep(60.5, 63.0, z));
    targetN -= underNorthBridge * 3.8;
    h = lerpScalar(h, targetN, (1 - smoothstep(4.2, 8.2, hubToCh4Dist)) * 0.95);
  }

  // Smooth Level 1 grassy shoulder NW of Hub so no jagged cone pokes behind West Arch
  const hubNwShoulder = plateauBlend(Math.hypot(x + 15.5, z - 66.0), 6.2, 5.2);
  h = lerpScalar(h, 8.2, hubNwShoulder * 0.85);

  // Village thatched-hut terrace overlooking the Central Lotus Pond & East Magma Pool
  const villageEast = plateauBlend(Math.hypot(x - 19, z - 46), 7.5, 4.2);
  h = lerpScalar(h, 11.4, villageEast * 0.92);

  // 5. CHAPTER 1 (SW Stepped Forest Terraces & Recessed Mushroom Valley)
  //    Level 1 entry plaza (-46.5, 64.2 -> 8.2m), Level 2 Hollow Log terrace (-58, 52 -> 12.0m),
  //    Level 1 recessed Mushroom Valley (-69, 42 -> 7.0m), Level 2 Scale Lift (-80, 30 -> 12.0m),
  //    Level 2/3 Fortress Lantern Cliff (-86, 22 -> 18.2m with sharp 60° cliff drop!)
  const ch1CpBlend = plateauBlend(Math.hypot(x + 46.5, z - 64.2), 7.8, 4.2);
  h = lerpScalar(h, 8.2, ch1CpBlend * 0.96);

  // Walkable forest bridge approach from Hub West Arch (-18.5, 77.6) -> Ch1 plaza (-46.5, 64.2)
  const hubToCh1Dist = distToSegment2D(x, z, -18, 77, -46, 64);
  if (hubToCh1Dist < 7.2) {
    const tW = projectOnSegmentT(x, z, -18, 77, -46, 64);
    // Dip terrain slightly right under the West Suspension Bridge (t in 0.25..0.58) so water flows underneath
    const underBridge = smoothstep(0.2, 0.34, tW) * (1 - smoothstep(0.5, 0.65, tW));
    const trailH = lerpScalar(7.5, 8.2, tW) - underBridge * 3.8;
    h = lerpScalar(h, trailH, (1 - smoothstep(3.4, 7.0, hubToCh1Dist)) * 0.92);
  }

  // Smooth ramp from Ch1 checkpoint (-46.5, 64.2, 8.2m) up to Hollow Log Terrace (-51, 52, 12.0m)
  const ch1RampDist = distToSegment2D(x, z, -46.5, 64.2, -51.0, 52.0);
  if (ch1RampDist < 7.2) {
    const tR = projectOnSegmentT(x, z, -46.5, 64.2, -51.0, 52.0);
    h = lerpScalar(h, lerpScalar(8.2, 12.0, tR), (1 - smoothstep(3.8, 7.0, ch1RampDist)) * 0.94);
  }

  // Recessed Level 1 Terraced Mushroom Valley at (-69, 42) -> flat floor at 7.0m
  const ch1ValleyDist = Math.hypot(x + 69, z - 42);
  const ch1ValleyBlend = plateauBlend(ch1ValleyDist, 6.2, 4.4);
  h = lerpScalar(h, 7.0, ch1ValleyBlend * 0.98);

  // Smooth entry path from Hollow Log West Exit (-63.5, 50.5, 12.0m) down into Mushroom Valley (-66.5, 45.5, 7.0m)
  const ch1ValleyEntry = distToSegment2D(x, z, -63.5, 50.5, -66.5, 45.5);
  if (ch1ValleyEntry < 4.8) {
    const tE = projectOnSegmentT(x, z, -63.5, 50.5, -66.5, 45.5);
    h = lerpScalar(h, lerpScalar(12.0, 7.0, tE), (1 - smoothstep(2.2, 4.6, ch1ValleyEntry)) * 0.85);
  }

  // 6. CHAPTER 2 PASS (applied BEFORE Hollow Log Tunnel flat override so tunnel stays 0° dead-flat!)
  const ch12Segs: ReadonlyArray<[number, number, number, number, number, number]> = [
    [-46.5, 60, -49.5, 32, 9.0, 12.0],
    [-49.5, 32, -62, 4, 12.0, 13.0],
    [-62, 4, -67.5, -26.5, 13.0, 11.2],
  ];
  for (let i = 0; i < ch12Segs.length; i++) {
    const [ax, az, bx, bz, yA, yB] = ch12Segs[i];
    const d = distToSegment2D(x, z, ax, az, bx, bz);
    if (d < 8.2) {
      const tS = projectOnSegmentT(x, z, ax, az, bx, bz);
      const bS = 1 - smoothstep(3.8, 7.8, d);
      h = lerpScalar(h, lerpScalar(yA, yB, tS), bS * 0.92);
    }
  }

  // Wide flat Level 2 terrace through Hollow Log Tunnel (-51, 52) -> (-63.5, 52) + south boulder shelf
  const ch1TunnelDist = distToSegment2D(x, z, -51, 52, -62.0, 52);
  const ch1TunnelBlend = plateauBlend(ch1TunnelDist, 5.2, 3.0);
  h = lerpScalar(h, 12.0, ch1TunnelBlend * 0.995);
  const ch1SouthBoulders = plateauBlend(Math.hypot(x + 58.0, z - 57.0), 4.6, 3.2);
  h = lerpScalar(h, 12.0, ch1SouthBoulders * 0.98);

  // Level 2 Scale Lift pad at (-80, 30) -> 12.0m (reachable via Mushroom Valley trampolines!)
  const ch1ScaleBlend = plateauBlend(Math.hypot(x + 80, z - 30), 6.2, 3.4);
  h = lerpScalar(h, 12.0, ch1ScaleBlend * 0.98);

  // Level 2/3 Upper Fortress Cliff for 1st Ancient Lantern at (-86, 22) -> 18.2m
  // Steep 3.2m cliff transition (~60°!) enforces using the counterweight scale lift!
  const ch1LanternBlend = plateauBlend(Math.hypot(x + 86, z - 22), 5.6, 3.2);
  h = lerpScalar(h, 18.2, ch1LanternBlend * 0.98);

  // Chapter 2 Checkpoint terrace (-67.5, -26.5) -> 11.2m & Overlook ledge (-63.5, -37.8) -> 9.2m
  const ch2CpBlend = plateauBlend(Math.hypot(x + 67.5, z + 26.5), 6.2, 4.0);
  h = lerpScalar(h, 11.2, ch2CpBlend * 0.96);

  const ch2OverlookTrail = distToSegment2D(x, z, -67.5, -26.5, -63.5, -37.8);
  if (ch2OverlookTrail < 7.0) {
    const tO = projectOnSegmentT(x, z, -67.5, -26.5, -63.5, -37.8);
    h = lerpScalar(h, lerpScalar(11.2, 9.2, tO), (1 - smoothstep(3.4, 6.8, ch2OverlookTrail)) * 0.94);
  }
  const ch2OverlookBlend = plateauBlend(Math.hypot(x + 63.5, z + 37.8), 4.6, 3.2);
  h = lerpScalar(h, 9.2, ch2OverlookBlend * 0.96);

  // Volcano -> Upper Canyon Waterfall Spillway Ridge (-12, -10 -> -39, -31)
  const spillDist = distToSegment2D(x, z, -12, -10, -39.0, -31.0);
  if (spillDist < 9.5) {
    const tSp = projectOnSegmentT(x, z, -12, -10, -39.0, -31.0);
    const spillY = lerpScalar(42.0, 27.0, tSp);
    const spillBlend = 1 - smoothstep(3.8, 9.2, spillDist);
    h = Math.max(h, lerpScalar(h, spillY, spillBlend * 0.85));
  }

  // Level 2 Middle Cascade Waterfall Pool Shelf (-47.2, -42.5) -> 14.5m
  const ch2MidShelf = plateauBlend(Math.hypot(x + 47.2, z + 42.5), 4.6, 3.2);
  h = lerpScalar(h, 14.5, ch2MidShelf * 0.95);

  // Level 3 Upper Canyon Waterfall Summit & Cave Arch Plateau (-40.5, -33.5) -> 27.0m (applied after mid shelf!)
  const ch2UpperSummit = plateauBlend(Math.hypot(x + 40.5, z + 33.5), 6.2, 3.6);
  h = lerpScalar(h, 27.0, ch2UpperSummit * 0.97);

  // Deep Turquoise Canyon Plunge Bay & Sea Gorge (-52, -50 -> -96, -92)
  const ch2GorgeDist = distToSegment2D(x, z, -52, -50, -96, -92);
  const ch2GorgeBlend = plateauBlend(ch2GorgeDist, 6.2, 5.2);
  h = lerpScalar(h, -2.0, ch2GorgeBlend * 0.97);

  const ch2PoolBlend = plateauBlend(Math.hypot(x + 52, z + 50), 8.2, 4.8);
  h = lerpScalar(h, -2.2, ch2PoolBlend * 0.98);

  // Chapter 2 Lantern Cliff & Puffer Deck Island (-72, -48) -> Level 2 (14.4m, steep 60° cliff drop!)
  const ch2LanternBlend = plateauBlend(Math.hypot(x + 72, z + 48), 5.6, 3.4);
  h = lerpScalar(h, 14.4, ch2LanternBlend * 0.98);

  // 7. LEVEL 3 (22.5m): CHAPTER 3 — CIRCULAR ANCIENT STONE AMPHITHEATER-CAVE RING (70, 42)
  //    Elevated rocky promontory with crisp 55-65° coastal cliffs on N/E/S,
  //    wide flat stone colosseum floor at 22.5m, open grand SW entrance, and stepped path from Hub!
  const ch3Dist = Math.hypot(x - 70, z - 42);
  const ch3EntryDist = distToSegment2D(x, z, 48, 47.5, 70, 42);
  const ch3EntryMask = 1 - smoothstep(5.4, 9.8, ch3EntryDist);

  // Raised circular amphitheater cliff massif (22.5m interior, 28m outer stone rim except SW doorway)
  const ch3Massif = plateauBlend(ch3Dist, 20.5, 5.2);
  h = lerpScalar(h, 22.5, ch3Massif * 0.98);

  // Dramatic outer rocky cliff ridge backing the stone colosseum wall (N, E, S)
  const ch3Rim = Math.exp(-Math.pow((ch3Dist - 20.8) / 3.4, 2));
  h += ch3Rim * (1 - ch3EntryMask) * 6.4;

  // Keep interior floor AND grand SW doorway terrace dead-flat at 22.5m (zero rim blocker!)
  const ch3FloorFlat = Math.max(plateauBlend(ch3Dist, 15.2, 3.2), ch3EntryMask * (1 - smoothstep(18, 28, ch3Dist)));
  h = lerpScalar(h, 22.5, ch3FloorFlat * 0.98);

  // Walkable stepped coastal road climbing from Hub East Bridge (22, 78 -> 7.5m)
  // to East Terrace (39, 72 -> 12.6m) -> Stepped Ascent (48, 56 -> 17.5m) -> Amphitheater Gate (50.2, 46.8 -> 22.0m)
  const hubToCh3Segs: ReadonlyArray<[number, number, number, number, number, number]> = [
    [18, 79, 39, 72, 7.5, 12.6],
    [39, 72, 48, 56, 12.6, 17.6],
    [48, 56, 51, 47, 17.6, 22.2],
  ];
  for (let i = 0; i < hubToCh3Segs.length; i++) {
    const [ax, az, bx, bz, yA, yB] = hubToCh3Segs[i];
    const d = distToSegment2D(x, z, ax, az, bx, bz);
    if (d < 8.4) {
      const tE = projectOnSegmentT(x, z, ax, az, bx, bz);
      let segY = lerpScalar(yA, yB, tE);
      // Dip slightly right under the East Bay Wooden Bridge (first segment t in 0.28..0.60)
      if (i === 0) {
        const underEastBridge = smoothstep(0.22, 0.36, tE) * (1 - smoothstep(0.52, 0.68, tE));
        segY -= underEastBridge * 7.8;
      }
      const bE = 1 - smoothstep(4.2, 8.2, d);
      h = lerpScalar(h, segY, bE * 0.94);
    }
  }

  // 8. NE SECRET DISCOVERY POCKET: Ancient Frog Shrine & Wooden Watchtower (35.5, 6.5 -> 25.5m)
  //    Fills the NE flank between Volcano and Amphitheater — visible right in the concept art!
  const nePocketBlend = plateauBlend(Math.hypot(x - 35.5, z - 6.5), 9.5, 4.4);
  h = lerpScalar(h, 25.5, nePocketBlend * 0.97);

  // Walkable scenic ridge trail connecting Amphitheater north shoulder (52, 24) to NE Frog Shrine (36, 8)
  const neBridgeDist = distToSegment2D(x, z, 52, 24, 36, 8);
  if (neBridgeDist < 6.8) {
    const tNe = projectOnSegmentT(x, z, 52, 24, 36, 8);
    h = lerpScalar(h, lerpScalar(22.5, 25.5, tNe), (1 - smoothstep(3.0, 6.5, neBridgeDist)) * 0.9);
  }

  // 9. GROUNDED WATERFALL CLIFF OUTCROPS, ELEVATED WATER BASINS & CARVED CHANNELS
  //    Sculpt a mossy limestone cliff outcrop behind west_creek_cleft_falls (-30.6, 52.8)
  //    so the waterfall visibly pours out of a steep rocky cliff cleft instead of flat grass!
  const westCreekCliff = plateauBlend(Math.hypot(x + 31.6, z - 48.2), 4.2, 3.8);
  if (westCreekCliff > 0.001) {
    h = Math.max(h, lerpScalar(h, 14.8, westCreekCliff * 0.96));
  }

  // Carved elevated water basins (Central Lotus Pond, West Creek Pool, Canyon Cascade Pools)
  for (let i = 0; i < WATER_POOLS.length; i++) {
    const p = WATER_POOLS[i];
    if (p.id === 'volcano_cold_pool' || p.id === 'ch2_plunge_pool') continue;
    const nd = Math.hypot((x - p.x) / p.radiusX, (z - p.z) / p.radiusZ);
    if (nd < 1.38) {
      const basinMask = 1 - smootherstep(0.68, 1.32, nd);
      h = lerpScalar(h, p.bedY, basinMask * 0.95);
    }
  }

  // Carve recessed rocky waterfall spillway notches & channels along every entry in WATERFALL_SPECS
  for (let i = 0; i < WATERFALL_SPECS.length; i++) {
    const wf = WATERFALL_SPECS[i];
    const outerW = wf.width * 1.16;
    const d = distToSegment2D(x, z, wf.sourceX, wf.sourceZ, wf.targetX, wf.targetZ);
    if (d < outerW) {
      const innerW = wf.width * 0.56;
      const t = projectOnSegmentT(x, z, wf.sourceX, wf.sourceZ, wf.targetX, wf.targetZ);
      const waterY = lerpScalar(wf.sourceY, wf.targetY, t);
      const horizLen = Math.hypot(wf.targetX - wf.sourceX, wf.targetZ - wf.sourceZ);
      const isSteepPlunge = wf.sourceY - wf.targetY > 10.5 && horizLen < 10.5;
      const bedDepth = isSteepPlunge
        ? 1.25 + Math.sin(t * Math.PI) * 2.4 + smoothstep(0.75, 1.0, t) * 0.95
        : 1.05 + Math.sin(t * Math.PI) * 0.5 + smoothstep(0.72, 1.0, t) * 0.72;
      const bedY = waterY - bedDepth;
      const chanBlend = 1 - smootherstep(innerW, outerW, d);
      const carved = lerpScalar(h, bedY, chanBlend * 0.996);
      // Carve downward through ridges/lips without raising deeper pool beds at splashdown
      h = t > 0.72 ? Math.min(h, carved) : carved;
    }
  }

  // Ensure East & West coastal sea-bay outlets stay cleanly submerged beneath Hub bridges
  const westOutletChannel = plateauBlend(distToSegment2D(x, z, -30.8, 81.2, -33.5, 98.0), 3.2, 3.6);
  if (westOutletChannel > 0.001) {
    h = lerpScalar(h, -1.6, westOutletChannel * 0.96);
  }
  const eastOutletChannel = plateauBlend(distToSegment2D(x, z, 27.6, 76.8, 29.5, 98.0), 3.2, 3.6);
  if (eastOutletChannel > 0.001) {
    h = lerpScalar(h, -1.6, eastOutletChannel * 0.96);
  }

  // 10. SCENIC VISTA LOOKOUT FLAT TERRACE LEDGES
  for (let i = 0; i < VISTA_LOOKOUTS.length; i++) {
    const v = VISTA_LOOKOUTS[i];
    const vd = Math.hypot(x - v.x, z - v.z);
    if (vd < 9.5) {
      const vb = plateauBlend(vd, 4.2, 4.4);
      const targetY = i === 0 ? 9.8 : i === 1 ? 14.2 : i === 2 ? 12.8 : 25.5;
      h = lerpScalar(h, targetY, vb * 0.92);
    }
  }

  return h;
}

export function getTerrainNormalTuple(x: number, z: number): [number, number, number] {
  const hL = getTerrainHeight(x - 0.6, z);
  const hR = getTerrainHeight(x + 0.6, z);
  const hD = getTerrainHeight(x, z - 0.6);
  const hU = getTerrainHeight(x, z + 0.6);
  const nx = hL - hR;
  const ny = 1.2;
  const nz = hD - hU;
  const len = Math.hypot(nx, ny, nz) || 1;
  return [nx / len, ny / len, nz / len];
}

export function getSlopeDegrees(x: number, z: number): number {
  const [, ny] = getTerrainNormalTuple(x, z);
  const clamped = Math.max(-1, Math.min(1, ny));
  return Math.acos(clamped) * (180 / Math.PI);
}

export function detectZoneFromCoords(x: number, z: number): ZoneId {
  if (Math.hypot(x, z + 6) < 42 || (Math.abs(x) < 18 && z < 54 && z > -32)) {
    return 'chapter4';
  }
  if (Math.hypot(x - 70, z - 42) < 30) {
    return 'chapter3';
  }
  if (x < -28 && z < -14) {
    return 'chapter2';
  }
  if (x < -36 && z >= -14) {
    return 'chapter1';
  }
  return 'hub';
}

function groundPoint(x: number, z: number, yOffset = 0): Vec3Like {
  return { x, y: getTerrainHeight(x, z) + yOffset, z };
}

export const LANDMARKS = {
  hub: {
    spawn: groundPoint(0 + HUB_SHIFT.x, 68 + HUB_SHIFT.z, 0.2),
    ancientTree: groundPoint(0 + HUB_SHIFT.x, 56 + HUB_SHIFT.z, -0.2),
    monumentDais: groundPoint(0 + HUB_SHIFT.x, 63.5 + HUB_SHIFT.z, 0.1),
    tortoise: groundPoint(6.8 + HUB_SHIFT.x, 66.5 + HUB_SHIFT.z, 0),
  },
  chapter1: {
    hollowLogTunnel: groundPoint(-54 + CH1_SHIFT.x, 24 + CH1_SHIFT.z, 0),
    trampoline1: groundPoint(-63.4 + CH1_SHIFT.x, 15.2 + CH1_SHIFT.z, 0.12),
    trampoline2: groundPoint(-67.8 + CH1_SHIFT.x, 11.4 + CH1_SHIFT.z, 0.18),
    scaleLift: groundPoint(-76 + CH1_SHIFT.x, 2 + CH1_SHIFT.z, 0),
    lantern1: groundPoint(-82 + CH1_SHIFT.x, -6 + CH1_SHIFT.z, 0),
  },
  chapter2: {
    waterfallTop: groundPoint(-27 + CH2_SHIFT.x, -36 + CH2_SHIFT.z, 0),
    plungePool: groundPoint(-36 + CH2_SHIFT.x, -48 + CH2_SHIFT.z, 0),
    waterwheel: { x: -43.2 + CH2_SHIFT.x, y: 4.6, z: -47.2 + CH2_SHIFT.z },
    grappleRing1: { x: -42 + CH2_SHIFT.x, y: 12.0, z: -52 + CH2_SHIFT.z },
    grappleRing2: { x: -49 + CH2_SHIFT.x, y: 13.0, z: -59 + CH2_SHIFT.z },
    lantern2: groundPoint(-56 + CH2_SHIFT.x, -46 + CH2_SHIFT.z, 0),
  },
  chapter3: {
    caveCenter: groundPoint(64 + CH3_SHIFT.x, 44 + CH3_SHIFT.z, 0),
    crystalPillar1: groundPoint(58 + CH3_SHIFT.x, 45 + CH3_SHIFT.z, 0),
    crystalPillar2: groundPoint(64 + CH3_SHIFT.x, 40 + CH3_SHIFT.z, 0),
    crystalPillar3: groundPoint(69 + CH3_SHIFT.x, 46 + CH3_SHIFT.z, 0),
    lantern3: groundPoint(68 + CH3_SHIFT.x, 49 + CH3_SHIFT.z, 0),
  },
  chapter4: {
    redBridgeStart: groundPoint(0, 48, 0),
    coldWaterPool: groundPoint(0, -2, 0.65),
    finalBeacon: groundPoint(0, -18, -0.3),
  },
} as const;
