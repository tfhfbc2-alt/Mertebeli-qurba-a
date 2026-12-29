import type { Vec3Like, ZoneId } from './types';

export const SEA_LEVEL = 0;
export const ISLAND_SIZE = 440;
export const HERO_SCALE = 0.74;

// Clean biome cluster shift constants: expands macro island 1.65x while keeping local puzzle spacing exact
export const HUB_SHIFT = { x: 0, z: 42 } as const;
export const CH1_SHIFT = { x: -44, z: 14 } as const;
export const CH2_SHIFT = { x: -34, z: -44 } as const;
export const CH3_SHIFT = { x: 44, z: 24 } as const;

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

// ============================================================================
// EXPANDED WINDING ROUTE PATHS (1.7x macro scale, smooth chapter approaches)
// ============================================================================
export const ROUTE_PATHS: Record<
  'chapter1' | 'chapter2' | 'chapter3' | 'chapter4',
  ReadonlyArray<[number, number, number, number]>
> = {
  chapter1: [
    [0, 104, -34, 92],
    [-34, 92, -66, 72],
    [-66, 72, -89, 46],
    [-89, 46, -90, 38],
    [-90, 38, -104, 38], // Straight E-W approach & exit through Hollow Log Tunnel at (-98, 38)
    [-104, 38, -109, 28], // Smooth slope into Terraced Mushroom Valley
    [-109, 28, -120, 16], // Valley out to Scale Lift
    [-120, 16, -126, 8], // Scale Lift to 1st Ancient Lantern
  ],
  chapter2: [
    [-89, 46, -94, 10], // Lush forest mountain pass heading North from Ch1 fork
    [-94, 10, -90, -32], // Scenic cliff ridge pass past Lookout #2
    [-90, -32, -85, -68], // Approach to Ch2 checkpoint
    [-85, -68, -81.5, -79.8], // Checkpoint to Canyon Overlook & Broken Bridge
  ],
  chapter3: [
    [0, 104, 34, 96],
    [34, 96, 66, 84],
    [66, 84, 92, 71], // East meadow to Ch3 Cave Checkpoint & Open Entrance
    [92, 71, 106, 68], // Straight into Cave Center through carved open West corridor
  ],
  chapter4: [
    [0, 104, 0, 74], // Grand ceremonial stone avenue north from Hub
    [0, 74, 0, 48], // Approach to Obsidian & Red-Stone Seal Portal
    [0, 48, 0, 14], // Red Bridge up the 3 Stepped Volcanic Lava Terraces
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
  return 1 - smoothstep(2.9, 6.8, minDist);
}

// ============================================================================
// SINGLE SOURCE OF TRUTH FOR SIGNPOSTS, CHECKPOINTS, VISTA LOOKOUTS & KEEP-OUTS
// ============================================================================
export const SIGNPOST_COORDS: ReadonlyArray<{ id: string; x: number; z: number }> = [
  { id: 'sign_hub_ch1', x: -9.8, z: 102.0 },
  { id: 'sign_hub_ch3', x: 10.6, z: 100.8 },
  { id: 'sign_hub_ch4', x: 5.4, z: 89.2 },
  { id: 'sign_ch1_ch2_fork', x: -85.5, z: 45.2 },
];

export const CHECKPOINT_COORDS: ReadonlyArray<{ id: string; x: number; z: number }> = [
  { id: 'cp_hub', x: 0, z: 110 },
  { id: 'cp_ch1', x: -86.5, z: 50.2 },
  { id: 'cp_ch2', x: -85.5, z: -68.5 },
  { id: 'cp_ch3', x: 88.2, z: 72.8 },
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
  { id: 'vista_west_forest', x: -54, z: 86, yaw: -2.4, labelAz: 'Qərb Meşə Mənzərəsi' },
  { id: 'vista_canyon_ridge', x: -102, z: -20, yaw: -0.7, labelAz: 'Şəlalə Kanyonu Baxışı' },
  { id: 'vista_east_coast', x: 58, z: 96, yaw: 0.9, labelAz: 'Şərq Sahil Mənzərəsi' },
  { id: 'vista_volcano_gate', x: 11.5, z: 68, yaw: 0.15, labelAz: 'Vulkan Zirvəsi Baxışı' },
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
  // Hub clearing & monument
  { id: 'hub_clearing', x: 0, z: 104, radius: 22.0 },
  // Chapter 1: Checkpoint, Hollow Log Tunnel, Mushroom Valley, Scale Lift, Lantern 1
  { id: 'ch1_cp_clear', x: -87.5, z: 50, radius: 11.5 },
  { id: 'ch1_tunnel', x: -98, z: 38, radius: 12.0 },
  { id: 'ch1_valley', x: -109, z: 28, radius: 17.5 },
  { id: 'ch1_scale', x: -119.5, z: 16.5, radius: 12.0 },
  { id: 'ch1_lantern', x: -126, z: 8, radius: 11.5 },
  // Chapter 2: Checkpoint, Canyon Overlook, Plunge Pool, Waterfall Crest, Puffer Deck, Lantern 2
  { id: 'ch2_cp_clear', x: -85.5, z: -68.5, radius: 11.5 },
  { id: 'ch2_overlook', x: -81.5, z: -79.8, radius: 10.5 },
  { id: 'ch2_plunge_pool', x: -70, z: -92, radius: 17.5 },
  { id: 'ch2_waterfall_crest', x: -61, z: -80, radius: 12.0 },
  { id: 'ch2_puffer_deck', x: -86.5, z: -100.5, radius: 12.0 },
  { id: 'ch2_lantern', x: -90, z: -90, radius: 11.5 },
  // Chapter 3: Checkpoint + Open West Cave Entrance + Entire Glowing Cavern
  { id: 'ch3_cp_clear', x: 88.2, z: 72.8, radius: 11.0 },
  { id: 'ch3_cave_arena', x: 108, z: 68, radius: 23.0 },
  // Chapter 4: Red Bridge Plaza, Volcano Core, Summit
  { id: 'ch4_bridge_plaza', x: 0, z: 48, radius: 14.0 },
  { id: 'ch4_volcano_core', x: 0, z: -4, radius: 34.0 },
  // All 4 Signposts + All 4 Scenic Vista Lookouts
  ...SIGNPOST_COORDS.map((s) => ({ id: s.id, x: s.x, z: s.z, radius: 5.5 })),
  ...VISTA_LOOKOUTS.map((v) => ({ id: v.id, x: v.x, z: v.z, radius: 8.5 })),
];

export const MAP_KEEP_OUT_SEGMENTS: ReadonlyArray<KeepOutSegment> = [
  // Every route corridor stays wide and unobstructed
  ...PATH_SEGMENTS.map(([ax, az, bx, bz], idx) => ({
    id: `route_seg_${idx}`,
    ax,
    az,
    bx,
    bz,
    halfWidth: 6.4,
  })),
  // Chapter 1 shortcut fallen-log bridge corridor
  { id: 'ch1_shortcut_lane', ax: -121.5, az: 12.5, bx: -93, bz: 43, halfWidth: 5.5 },
  // Chapter 2 grapple swing corridor + waterfall gorge + vine shortcut
  { id: 'ch2_grapple_lane', ax: -81, az: -80, bx: -85, bz: -103, halfWidth: 11.5 },
  { id: 'ch2_gorge_lane', ax: -70, az: -92, bx: -128, bz: -146, halfWidth: 14.5 },
  { id: 'ch2_vine_lane', ax: -89.2, az: -85.5, bx: -85.8, bz: -67.5, halfWidth: 5.5 },
  // Chapter 3 open cave entry corridor
  { id: 'ch3_entry_corridor', ax: 84, az: 73, bx: 108, bz: 68, halfWidth: 9.2 },
  // Chapter 4 volcanic staircase & switch flanks
  { id: 'ch4_ascent_corridor', ax: 0, az: 54, bx: 0, bz: -22, halfWidth: 13.0 },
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
  if (getPathMask(x, z) > 0.25) return true;
  if (Math.hypot(x, z - 104) < 10.5) return true;
  if (Math.hypot(x + 98, z - 38) < 7.8) return true;
  if (Math.hypot(x + 109, z - 28) < 8.2) return true;
  if (Math.hypot(x + 119.5, z - 16.5) < 7.0) return true;
  if (Math.hypot(x - 108, z - 68) < 19.0) return true;
  if (distToSegment2D(x, z, 86, 72.5, 108, 68) < 5.6) return true;
  if (Math.hypot(x, z + 4) < 42.0) return true;
  if (distToSegment2D(x, z, 0, 52, 0, 10) < 11.0) return true;
  for (let i = 0; i < SIGNPOST_COORDS.length; i++) {
    if (Math.hypot(x - SIGNPOST_COORDS[i].x, z - SIGNPOST_COORDS[i].z) < 2.6) return true;
  }
  for (let i = 0; i < CHECKPOINT_COORDS.length; i++) {
    if (Math.hypot(x - CHECKPOINT_COORDS[i].x, z - CHECKPOINT_COORDS[i].z) < 3.4) return true;
  }
  for (let i = 0; i < VISTA_LOOKOUTS.length; i++) {
    if (Math.hypot(x - VISTA_LOOKOUTS[i].x, z - VISTA_LOOKOUTS[i].z) < 5.8) return true;
  }
  return false;
}

// ============================================================================
// GRAND 1.7x EXPANDED TERRACED ISLAND HEIGHTMAP
// ============================================================================
export function getTerrainHeight(x: number, z: number): number {
  const dist = Math.hypot(x, z);
  const angle = Math.atan2(z, x);
  const coastRadius =
    178 +
    (Math.sin(angle * 3 + 0.4) * 11.5 +
      Math.cos(angle * 5 - 1.1) * 7.2 +
      fbm2D(x * 0.012, z * 0.012, 3) * 14);
  const landMask = 1 - smoothstep(coastRadius * 0.64, coastRadius, dist);

  let h = -12 + fbm2D(x * 0.016, z * 0.016, 2) * 2.8 + landMask * 18.2;
  const hills = fbm2D(x * 0.014 + 3.1, z * 0.014 - 1.7, 4) * 8.4;
  const ridges = ridged2D(x * 0.022, z * 0.022, 3) * 5.2;
  h += landMask * (hills + ridges * 0.6);

  // Towering central volcano mountain (~72m peak)
  const vDist = Math.hypot(x, z + 4);
  const vCone = Math.exp(-(vDist * vDist) / 2850) * 66;
  const vFlutes = Math.abs(Math.sin(Math.atan2(z + 4, x) * 7 + vDist * 0.045)) * 6.2;
  const vRough = ridged2D(x * 0.04, (z + 4) * 0.04, 3) * 10.5;
  const vMask = Math.exp(-(vDist * vDist) / 3600);
  h += vCone + vMask * (vFlutes + vRough);

  // Chapter 4 cold water pool plateau & soaring final beacon summit
  const poolDist = Math.hypot(x, z + 2);
  const poolBlend = 1 - smoothstep(6.8, 15.0, poolDist);
  h = lerpScalar(h, 46.5, poolBlend * 0.94);

  const summitDist = Math.hypot(x, z + 18);
  const summitBlend = 1 - smoothstep(5.4, 13.5, summitDist);
  h = lerpScalar(h, 58.5, summitBlend * 0.94);

  // Chapter 4 volcano ramp + Red Bridge entry plaza + 3 level volcanic basalt terraces
  const rampDist = distToSegment2D(x, z, 0, 44, 0, 8);
  if (rampDist < 12.5 && z < 49 && z > 2) {
    const rampY = 8.4 + (1 - Math.max(0, Math.min(1, (z - 8) / 36))) * 32.5;
    const rampBlend = 1 - smoothstep(5.2, 12.5, rampDist);
    h = lerpScalar(h, rampY, rampBlend * 0.92);
  }

  // Ceremonial avenue from Hub (0, 104) to Red Bridge Portal (0, 48)
  const ch4AveDist = distToSegment2D(x, z, 0, 104, 0, 48);
  const ch4AveBlend = 1 - smoothstep(6.5, 16.0, ch4AveDist);
  h = lerpScalar(h, 7.6, ch4AveBlend * 0.86);

  // Flat level Red Bridge & Obsidian Seal Portal plaza across z = 53 .. 44
  const redBridgePlazaDist = distToSegment2D(x, z, 0, 53, 0, 44);
  const redBridgePlazaBlend = 1 - smoothstep(6.0, 13.0, redBridgePlazaDist);
  h = lerpScalar(h, 8.4, redBridgePlazaBlend * 0.96);

  // 3 distinct flat basalt terraces under the 3 Lava Rune Stone platforms + their cooling switches
  const volcanoTerraces: ReadonlyArray<[number, number]> = [
    [35.5, 15.0],
    [25.5, 23.6],
    [15.5, 32.2],
  ];
  for (let i = 0; i < volcanoTerraces.length; i++) {
    const [tz, ty] = volcanoTerraces[i];
    const bx = 1 - smoothstep(6.6, 11.4, Math.abs(x));
    const bz = 1 - smoothstep(2.5, 4.6, Math.abs(z - tz));
    const tBlend = bx * bz;
    if (tBlend > 0.001) {
      h = lerpScalar(h, ty, tBlend * 0.96);
    }
  }

  // Hub clearing at (0, 104)
  const hubDist = Math.hypot(x, z - 104);
  const hubBlend = 1 - smoothstep(16.5, 32.0, hubDist);
  h = lerpScalar(h, 7.0, hubBlend * 0.95);

  // Smooth winding forest trails connecting Hub -> Ch1 and Hub -> Ch3
  const hubCh1Dist = Math.min(
    distToSegment2D(x, z, 0, 104, -34, 92),
    distToSegment2D(x, z, -34, 92, -66, 72),
    distToSegment2D(x, z, -66, 72, -89, 46),
  );
  const hubCh1Blend = 1 - smoothstep(7.0, 18.0, hubCh1Dist);
  h = lerpScalar(h, 7.2, hubCh1Blend * 0.86);

  const hubCh3Dist = Math.min(
    distToSegment2D(x, z, 0, 104, 34, 96),
    distToSegment2D(x, z, 34, 96, 66, 84),
    distToSegment2D(x, z, 66, 84, 92, 71),
  );
  const hubCh3Blend = 1 - smoothstep(7.0, 18.0, hubCh3Dist);
  h = lerpScalar(h, 6.8, hubCh3Blend * 0.86);

  // Smooth forest mountain pass connecting Chapter 1 fork (-89, 46) to Chapter 2 (-85.5, -68.5)
  const ch12PassDist = Math.min(
    distToSegment2D(x, z, -89, 46, -94, 10),
    distToSegment2D(x, z, -94, 10, -90, -32),
    distToSegment2D(x, z, -90, -32, -85, -68),
  );
  const ch12PassBlend = 1 - smoothstep(6.2, 16.5, ch12PassDist);
  h = lerpScalar(h, 7.6, ch12PassBlend * 0.88);

  // Chapter 1: smooth trail, wide smooth mushroom valley, flat hollow-log tunnel terrace, scale lift pad, lantern ridge
  const ch1TrailDist = distToSegment2D(x, z, -88, 48, -122, 14);
  const ch1TrailBlend = 1 - smoothstep(9.5, 22.0, ch1TrailDist);
  h = lerpScalar(h, 6.5, ch1TrailBlend * 0.88);

  // Wide, gently sloped terraced Mushroom Valley at (-109, 28)
  const ch1ValleyDist = Math.hypot(x + 109, z - 28);
  const ch1ValleyBlend = 1 - smoothstep(5.4, 17.5, ch1ValleyDist);
  h = lerpScalar(h, 3.6, ch1ValleyBlend * 0.96);

  // Flat level floor right through the Hollow Log Tunnel (-91, 38) -> (-104, 38)
  const ch1TunnelDist = distToSegment2D(x, z, -91, 38, -104, 38);
  const ch1TunnelBlend = 1 - smoothstep(3.8, 7.8, ch1TunnelDist);
  h = lerpScalar(h, 6.5, ch1TunnelBlend * 0.98);

  // Level pad for Scale Lift & Heavy Log at (-119.5, 16.5)
  const ch1ScaleDist = Math.hypot(x + 119.5, z - 16.5);
  const ch1ScaleBlend = 1 - smoothstep(5.5, 11.2, ch1ScaleDist);
  h = lerpScalar(h, 6.4, ch1ScaleBlend * 0.94);

  const ch1LanternDist = Math.hypot(x + 126, z - 8);
  const ch1LanternBlend = 1 - smoothstep(6.0, 13.5, ch1LanternDist);
  h = lerpScalar(h, 13.2, ch1LanternBlend * 0.94);

  // Chapter 2: level checkpoint clearing, canyon overlook, gorge, plunge pool, waterfall crest, and lantern cliff
  const ch2CpDist = Math.hypot(x + 85.5, z + 69.5);
  const ch2CpBlend = 1 - smoothstep(6.5, 14.0, ch2CpDist);
  h = lerpScalar(h, 7.6, ch2CpBlend * 0.94);

  const ch2OverlookDist = Math.hypot(x + 82.2, z + 78.5);
  const ch2OverlookBlend = 1 - smoothstep(4.8, 10.2, ch2OverlookDist);
  h = lerpScalar(h, 7.6, ch2OverlookBlend * 0.92);

  const ch2GorgeDist = distToSegment2D(x, z, -70, -92, -128, -146);
  const ch2GorgeBlend = 1 - smoothstep(5.8, 16.0, ch2GorgeDist);
  h = lerpScalar(h, -1.6, ch2GorgeBlend * 0.95);

  const ch2PoolDist = Math.hypot(x + 70, z + 92);
  const ch2PoolBlend = 1 - smoothstep(6.4, 13.5, ch2PoolDist);
  h = lerpScalar(h, -1.8, ch2PoolBlend * 0.96);

  const ch2CrestDist = Math.hypot(x + 59, z + 77);
  const ch2CrestBlend = 1 - smoothstep(6.0, 15.0, ch2CrestDist);
  h = lerpScalar(h, 25.5, ch2CrestBlend * 0.84);

  const ch2LanternDist = Math.hypot(x + 90, z + 90);
  const ch2LanternBlend = 1 - smoothstep(5.2, 11.8, ch2LanternDist);
  h = lerpScalar(h, 12.8, ch2LanternBlend * 0.94);

  // Chapter 3: Glowing cave floor + 100% open West doorway corridor carved cleanly through rim
  const ch3Dist = Math.hypot(x - 108, z - 68);
  const ch3FloorBlend = 1 - smoothstep(9.5, 17.8, ch3Dist);
  const ch3EntryCorridorDist = distToSegment2D(x, z, 84, 73.0, 108, 68);
  const ch3EntryMask = 1 - smoothstep(5.2, 10.6, ch3EntryCorridorDist);

  // Protective outer cavern rim everywhere EXCEPT the open West entrance mouth
  const ch3Rim = Math.exp(-Math.pow((ch3Dist - 16.5) / 5.2, 2));
  h += ch3Rim * (1 - ch3EntryMask) * 11.5;

  // Flatten cave floor AND the open entry corridor seamlessly to y = 6.2
  const caveOpenBlend = Math.max(ch3FloorBlend, ch3EntryMask * (1 - smoothstep(20, 30, ch3Dist)));
  h = lerpScalar(h, 6.2, caveOpenBlend * 0.96);

  // Scenic Vista Lookout flat terrace ledges
  for (let i = 0; i < VISTA_LOOKOUTS.length; i++) {
    const v = VISTA_LOOKOUTS[i];
    const vd = Math.hypot(x - v.x, z - v.z);
    if (vd < 11.5) {
      const vb = 1 - smoothstep(4.2, 10.5, vd);
      const targetY = i === 1 ? 9.6 : i === 3 ? 9.2 : 8.4;
      h = lerpScalar(h, targetY, vb * 0.9);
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

export function detectZoneFromCoords(x: number, z: number): ZoneId {
  if (Math.hypot(x, z + 4) < 52 || (Math.abs(x) < 20 && z < 54 && z > -32)) {
    return 'chapter4';
  }
  if (Math.hypot(x - 108, z - 68) < 34) {
    return 'chapter3';
  }
  if (x < -36 && z < -34) {
    return 'chapter2';
  }
  if (x < -58 && z >= -34) {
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
    grappleRing1: { x: -42 + CH2_SHIFT.x, y: 11.5, z: -52 + CH2_SHIFT.z },
    grappleRing2: { x: -49 + CH2_SHIFT.x, y: 12.2, z: -59 + CH2_SHIFT.z },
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
    coldWaterPool: groundPoint(0, -2, 0.32),
    finalBeacon: groundPoint(0, -18, -0.3),
  },
} as const;
