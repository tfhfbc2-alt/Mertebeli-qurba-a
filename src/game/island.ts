import * as THREE from 'three';
import { SECRET_CHEST_SPECS } from './collectibles';
import type { ColliderRegistry } from './collision';
import {
  createSummitFrogTotemBeacon,
  createTrampolineMushroom,
  getToonGradientMap,
  updateMushroomBounce,
  type SummitFrogTotemBeaconRig,
} from './interactives';
import { PLACEMENT_PRIORITY, PlacementRegistry } from './placement';
import { getGraphicsPreset, getRouteRuneGlowTarget, type WaystoneRouteId } from './rules';
import {
  applyFoliageWindAndRimShader,
  applyGrassWindAndBendShader,
  applyStylizedTerrainShader,
  applyVineWindShader,
  computeBiomeRainIntensity,
  createCascadeWaterMaterial,
  createLavaFlowMaterial,
  createOceanWaterMaterial,
  createVolumetricShaftMaterial,
  generateSurfaceMaps,
  tileableFbm,
} from './shaders';
import {
  CH1_SHIFT,
  CH2_SHIFT,
  CH3_SHIFT,
  CHECKPOINT_COORDS,
  HUB_SHIFT,
  ISLAND_SIZE,
  LANDMARKS,
  ROUTE_PATHS,
  SEA_LEVEL,
  SIGNPOST_COORDS,
  VISTA_LOOKOUTS,
  WATERFALL_SPECS,
  WATER_POOLS,
  fbm2D,
  getPathMask,
  getSlopeDegrees,
  getTerrainHeight,
  getTerrainNormalTuple,
  isInChapter4LavaZone,
  isInFloraKeepOut,
  isInObstacleKeepOut,
  ridged2D,
  smoothstep,
  valueNoise2D,
} from './terrain';
import type { GraphicsQuality, PlatformBox, Vec3Like, ZoneId } from './types';

export interface UnifiedIslandOptions {
  castShadows?: boolean;
  terrainSegments?: number;
  treeCount?: number;
  maxAnisotropy?: number;
  maxGrassCount?: number;
  colliders?: ColliderRegistry;
}

export interface IslandAtmosphereSync {
  playerPos?: Vec3Like;
  zone?: ZoneId;
  sunDir?: THREE.Vector3;
  skyColor?: THREE.Color;
  horizonColor?: THREE.Color;
  fogColor?: THREE.Color;
  fogDensity?: number;
  discoveredVistaIds?: ReadonlySet<string> | readonly string[];
}

export interface UnifiedIslandController {
  group: THREE.Group;
  terrainMesh: THREE.Mesh;
  oceanMesh: THREE.Mesh;
  platforms: PlatformBox[];
  lights: {
    volcanoLight: THREE.PointLight;
    caveLight: THREE.PointLight;
  };
  getHeight: (x: number, z: number) => number;
  getNormal: (x: number, z: number, target?: THREE.Vector3) => THREE.Vector3;
  setGraphicsQuality: (quality: GraphicsQuality) => void;
  spawnWaterRipple: (x: number, y: number, z: number, maxScale?: number) => void;
  spawnFootprint: (x: number, y: number, z: number, yaw: number, colorHex?: number) => void;
  triggerRuneWave: (route: WaystoneRouteId) => void;
  update: (
    dt: number,
    elapsed: number,
    lanternsLit?: readonly [boolean, boolean, boolean],
    finalBeaconLit?: boolean,
    atmo?: IslandAtmosphereSync,
  ) => void;
  dispose: () => void;
}

export function getTerrainNormal(
  x: number,
  z: number,
  target: THREE.Vector3 = new THREE.Vector3(),
): THREE.Vector3 {
  const [nx, ny, nz] = getTerrainNormalTuple(x, z);
  return target.set(nx, ny, nz);
}

function createSoftRadialTexture(
  innerHex: string,
  midHex: string,
  innerStop = 0.25,
  midStop = 0.62,
): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createRadialGradient(64, 64, 2, 64, 64, 64);
  grad.addColorStop(0, innerHex);
  grad.addColorStop(innerStop, innerHex);
  grad.addColorStop(midStop, midHex);
  grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createWoodenSignTexture(labelAz: string, accentHex: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 144;
  const ctx = c.getContext('2d')!;

  const woodGrad = ctx.createLinearGradient(0, 0, 0, 144);
  woodGrad.addColorStop(0, '#6a4529');
  woodGrad.addColorStop(0.5, '#593820');
  woodGrad.addColorStop(1, '#472c18');
  ctx.fillStyle = woodGrad;
  ctx.fillRect(0, 0, 512, 144);

  ctx.strokeStyle = 'rgba(34, 18, 8, 0.34)';
  ctx.lineWidth = 3;
  for (let y = 14; y < 144; y += 18) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.bezierCurveTo(150, y + 4, 340, y - 4, 512, y + 2);
    ctx.stroke();
  }

  ctx.strokeStyle = accentHex;
  ctx.lineWidth = 4;
  ctx.strokeRect(12, 12, 488, 120);

  ctx.fillStyle = accentHex;
  ctx.beginPath();
  ctx.moveTo(436, 44);
  ctx.lineTo(476, 72);
  ctx.lineTo(436, 100);
  ctx.lineTo(446, 72);
  ctx.closePath();
  ctx.fill();

  ctx.font = '700 42px "Plus Jakarta Sans", -apple-system, sans-serif';
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillStyle = 'rgba(20, 11, 5, 0.72)';
  ctx.fillText(labelAz, 34, 76);
  ctx.fillStyle = '#fbf3df';
  ctx.fillText(labelAz, 32, 72);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createGrassTuftGeometry(): THREE.BufferGeometry {
  const bladeSpecs: ReadonlyArray<{
    yaw: number;
    height: number;
    baseWidth: number;
    midWidth: number;
    baseOffset: number;
    leanMid: number;
    leanTip: number;
  }> = [
    { yaw: 0.0, height: 0.68, baseWidth: 0.095, midWidth: 0.056, baseOffset: 0.032, leanMid: 0.045, leanTip: 0.145 },
    { yaw: 2.12, height: 0.58, baseWidth: 0.09, midWidth: 0.052, baseOffset: 0.038, leanMid: 0.05, leanTip: 0.16 },
    { yaw: 4.24, height: 0.72, baseWidth: 0.092, midWidth: 0.054, baseOffset: 0.034, leanMid: 0.04, leanTip: 0.135 },
  ];

  const vertCount = bladeSpecs.length * 5;
  const positions = new Float32Array(vertCount * 3);
  const normals = new Float32Array(vertCount * 3);
  const colors = new Float32Array(vertCount * 3);
  const indices: number[] = [];

  for (let b = 0; b < bladeSpecs.length; b++) {
    const spec = bladeSpecs[b];
    const cosY = Math.cos(spec.yaw);
    const sinY = Math.sin(spec.yaw);
    const tx = cosY;
    const tz = -sinY;
    const ox = sinY;
    const oz = cosY;

    const baseV = b * 5;
    const localPts: ReadonlyArray<[number, number, number, number]> = [
      [-spec.baseWidth, 0.0, spec.baseOffset, 0.68],
      [spec.baseWidth, 0.0, spec.baseOffset, 0.68],
      [-spec.midWidth, spec.height * 0.54, spec.baseOffset + spec.leanMid, 0.92],
      [spec.midWidth, spec.height * 0.54, spec.baseOffset + spec.leanMid, 0.92],
      [0.0, spec.height, spec.baseOffset + spec.leanTip, 1.1],
    ];

    for (let k = 0; k < 5; k++) {
      const [lat, py, out, shade] = localPts[k];
      const vi = baseV + k;
      positions[vi * 3] = tx * lat + ox * out;
      positions[vi * 3 + 1] = py;
      positions[vi * 3 + 2] = tz * lat + oz * out;

      const outWeight = k < 2 ? 0.32 : k < 4 ? 0.22 : 0.08;
      const nx = ox * outWeight;
      const ny = 1.0;
      const nz = oz * outWeight;
      const invLen = 1 / Math.hypot(nx, ny, nz);
      normals[vi * 3] = nx * invLen;
      normals[vi * 3 + 1] = ny * invLen;
      normals[vi * 3 + 2] = nz * invLen;

      const t = py / spec.height;
      colors[vi * 3] = shade * (0.92 + t * 0.12);
      colors[vi * 3 + 1] = shade * (0.98 + t * 0.06);
      colors[vi * 3 + 2] = shade * (0.96 - t * 0.1);
    }

    indices.push(baseV, baseV + 1, baseV + 3);
    indices.push(baseV, baseV + 3, baseV + 2);
    indices.push(baseV + 2, baseV + 3, baseV + 4);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeBoundingSphere();
  return geo;
}

function mergeStylizedGeometries(
  parts: THREE.BufferGeometry[],
  includeUv = false,
): THREE.BufferGeometry {
  const normalized: THREE.BufferGeometry[] = [];
  let totalVerts = 0;

  for (let i = 0; i < parts.length; i++) {
    const src = parts[i];
    const g = src.index ? src.toNonIndexed() : src;
    if (!g.attributes.normal) {
      g.computeVertexNormals();
    }
    totalVerts += g.attributes.position.count;
    normalized.push(g);
    if (g !== src) {
      src.dispose();
    }
  }

  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const colors = new Float32Array(totalVerts * 3);
  const uvs = includeUv ? new Float32Array(totalVerts * 2) : null;

  let vOffset = 0;
  for (let i = 0; i < normalized.length; i++) {
    const g = normalized[i];
    const pos = g.attributes.position;
    const norm = g.attributes.normal;
    const col = g.attributes.color;
    const uv = g.attributes.uv;
    const count = pos.count;

    for (let k = 0; k < count; k++) {
      const vi3 = (vOffset + k) * 3;
      positions[vi3] = pos.getX(k);
      positions[vi3 + 1] = pos.getY(k);
      positions[vi3 + 2] = pos.getZ(k);

      normals[vi3] = norm.getX(k);
      normals[vi3 + 1] = norm.getY(k);
      normals[vi3 + 2] = norm.getZ(k);

      if (col) {
        colors[vi3] = col.getX(k);
        colors[vi3 + 1] = col.getY(k);
        colors[vi3 + 2] = col.getZ(k);
      } else {
        colors[vi3] = 1;
        colors[vi3 + 1] = 1;
        colors[vi3 + 2] = 1;
      }

      if (uvs) {
        const vi2 = (vOffset + k) * 2;
        if (uv) {
          uvs[vi2] = uv.getX(k);
          uvs[vi2 + 1] = uv.getY(k);
        } else {
          uvs[vi2] = 0;
          uvs[vi2 + 1] = 0;
        }
      }
    }

    vOffset += count;
    g.dispose();
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  merged.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  if (uvs) {
    merged.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  }
  merged.computeBoundingSphere();
  return merged;
}

function createBillowingCanopyGeometry(): THREE.BufferGeometry {
  // High, airy, layered cel-shaded jungle canopy (base ~6.8m, crown ~12.6m)
  // leaves the entire player sightline (0..6.5m) wide open and readable!
  const puffs: ReadonlyArray<{
    r: number;
    sx: number;
    sy: number;
    sz: number;
    ox: number;
    oy: number;
    oz: number;
    phase: number;
  }> = [
    { r: 2.35, sx: 1.24, sy: 0.78, sz: 1.2, ox: 0.0, oy: 10.25, oz: 0.0, phase: 0.4 },
    { r: 1.85, sx: 1.22, sy: 0.74, sz: 1.15, ox: 1.72, oy: 8.65, oz: 0.68, phase: 1.9 },
    { r: 1.82, sx: 1.2, sy: 0.74, sz: 1.18, ox: -1.56, oy: 8.9, oz: 1.02, phase: 3.3 },
    { r: 1.76, sx: 1.2, sy: 0.72, sz: 1.16, ox: -0.22, oy: 8.75, oz: -1.68, phase: 4.8 },
    { r: 1.52, sx: 1.18, sy: 0.7, sz: 1.15, ox: 1.02, oy: 9.25, oz: -1.18, phase: 5.7 },
  ];

  const parts: THREE.BufferGeometry[] = [];
  const minY = 7.0;
  const maxY = 12.6;
  const spanY = maxY - minY;

  for (let p = 0; p < puffs.length; p++) {
    const spec = puffs[p];
    const g = new THREE.IcosahedronGeometry(spec.r, 1);
    const pos = g.attributes.position;

    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i);
      const vy = pos.getY(i);
      const vz = pos.getZ(i);
      const disp =
        1 +
        Math.sin(vx * 1.9 + vy * 1.55 + spec.phase) * 0.09 +
        Math.cos(vz * 2.1 - vx * 1.4 - spec.phase) * 0.065;
      pos.setXYZ(
        i,
        vx * disp * spec.sx + spec.ox,
        vy * disp * spec.sy + spec.oy,
        vz * disp * spec.sz + spec.oz,
      );
    }

    g.computeVertexNormals();
    const norm = g.attributes.normal;
    const vColors = new Float32Array(pos.count * 3);

    for (let i = 0; i < pos.count; i++) {
      const px = pos.getX(i);
      const py = pos.getY(i);
      const pz = pos.getZ(i);

      const rx = px - spec.ox;
      const ry = (py - spec.oy) * 1.2;
      const rz = pz - spec.oz;
      const rLen = Math.hypot(rx, ry, rz) || 1;
      const nx = norm.getX(i) * 0.38 + (rx / rLen) * 0.62;
      const ny = norm.getY(i) * 0.38 + (ry / rLen) * 0.62;
      const nz = norm.getZ(i) * 0.38 + (rz / rLen) * 0.62;
      const nLen = Math.hypot(nx, ny, nz) || 1;
      norm.setXYZ(i, nx / nLen, ny / nLen, nz / nLen);

      const tY = THREE.MathUtils.clamp((py - minY) / spanY, 0, 1);
      const coreDist = Math.hypot(px, (py - 8.9) * 0.85, pz);
      const cavityAo = 0.84 + smoothstep(0.7, 2.5, coreDist) * 0.16;
      const shade = (0.56 + 0.62 * Math.pow(tY, 0.8)) * cavityAo;

      vColors[i * 3] = shade * (0.86 + tY * 0.25);
      vColors[i * 3 + 1] = shade * (0.96 + tY * 0.12);
      vColors[i * 3 + 2] = shade * (1.06 - tY * 0.2);
    }

    g.setAttribute('color', new THREE.BufferAttribute(vColors, 3));
    parts.push(g);
  }

  return mergeStylizedGeometries(parts, false);
}

function createGnarledOakTrunkGeometry(): THREE.BufferGeometry {
  // ~1.84x taller organic curved jungle trunk (8.0m main height, flared buttress roots, 4 high boughs)
  const trunkH = 8.0;
  const parts: THREE.BufferGeometry[] = [];
  const mainTrunk = new THREE.CylinderGeometry(0.32, 0.8, trunkH, 7, 7);
  mainTrunk.translate(0, trunkH * 0.5, 0);
  const pos = mainTrunk.attributes.position;
  const vCol = new Float32Array(pos.count * 3);

  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    const y = pos.getY(i);
    let z = pos.getZ(i);
    const t = THREE.MathUtils.clamp(y / trunkH, 0, 1);
    const angle = Math.atan2(z, x);

    // Flared jungle buttress roots anchoring smoothly into the ground
    if (t < 0.28) {
      const rootT = 1 - t / 0.28;
      const flare = 1 + rootT * rootT * (0.52 + 0.34 * Math.cos(angle * 5 + 0.35));
      x *= flare;
      z *= flare;
    }

    // Gentle organic S-curve sweep
    x += Math.sin(t * Math.PI * 1.1) * 0.42;
    z += Math.sin(t * Math.PI * 0.9 + 0.8) * 0.24;
    pos.setXYZ(i, x, y, z);

    const mossMix = (1 - smoothstep(0.0, 2.05, y)) * 0.64;
    const crownShade = smoothstep(5.4, trunkH, y) * 0.26;
    const baseShade = 1 - crownShade;
    vCol[i * 3] = (0.98 * (1 - mossMix) + 0.54 * mossMix) * baseShade;
    vCol[i * 3 + 1] = (0.94 * (1 - mossMix) + 0.8 * mossMix) * baseShade;
    vCol[i * 3 + 2] = (0.88 * (1 - mossMix) + 0.42 * mossMix) * baseShade;
  }
  mainTrunk.computeVertexNormals();
  mainTrunk.setAttribute('color', new THREE.BufferAttribute(vCol, 3));
  parts.push(mainTrunk);

  // 4 sweeping upper boughs feeding the high billowing canopy
  const boughSpecs: ReadonlyArray<{
    len: number;
    rotX: number;
    rotZ: number;
    ox: number;
    oy: number;
    oz: number;
  }> = [
    { len: 2.8, rotX: 0.26, rotZ: -0.72, ox: 1.0, oy: 7.45, oz: 0.38 },
    { len: 2.65, rotX: 0.38, rotZ: 0.66, ox: -0.92, oy: 7.65, oz: 0.56 },
    { len: 2.5, rotX: -0.68, rotZ: 0.1, ox: -0.15, oy: 7.5, oz: -0.92 },
    { len: 2.35, rotX: -0.45, rotZ: -0.48, ox: 0.68, oy: 8.15, oz: -0.68 },
  ];

  for (let b = 0; b < boughSpecs.length; b++) {
    const bs = boughSpecs[b];
    const bough = new THREE.CylinderGeometry(0.13, 0.28, bs.len, 5, 1);
    bough.rotateX(bs.rotX);
    bough.rotateZ(bs.rotZ);
    bough.translate(bs.ox, bs.oy, bs.oz);
    const bp = bough.attributes.position;
    const bc = new Float32Array(bp.count * 3);
    for (let i = 0; i < bp.count; i++) {
      bc[i * 3] = 0.72;
      bc[i * 3 + 1] = 0.68;
      bc[i * 3 + 2] = 0.63;
    }
    bough.setAttribute('color', new THREE.BufferAttribute(bc, 3));
    parts.push(bough);
  }

  return mergeStylizedGeometries(parts, true);
}

function createHangingVineClusterGeometry(): THREE.BufferGeometry {
  // Local y = 0 is the locked attachment point (for applyVineWindShader mode: 'hanging')
  // Strands descend gracefully to y = -3.4..-4.6m with small trailing leaves.
  const parts: THREE.BufferGeometry[] = [];
  const strands: ReadonlyArray<{ ox: number; oz: number; len: number; curve: number }> = [
    { ox: 0, oz: 0, len: 4.4, curve: 0.18 },
    { ox: 0.22, oz: 0.14, len: 3.1, curve: -0.15 },
    { ox: -0.18, oz: -0.1, len: 2.55, curve: 0.14 },
  ];

  for (let s = 0; s < strands.length; s++) {
    const st = strands[s];
    const segs = 6;
    const vine = new THREE.CylinderGeometry(0.028, 0.048, st.len, 4, segs);
    vine.translate(0, -st.len * 0.5, 0);
    const vp = vine.attributes.position;
    const vc = new Float32Array(vp.count * 3);
    for (let i = 0; i < vp.count; i++) {
      const y = vp.getY(i);
      const t = THREE.MathUtils.clamp(-y / st.len, 0, 1);
      vp.setX(i, vp.getX(i) + st.ox + Math.sin(t * Math.PI * 1.35 + s) * st.curve * t);
      vp.setZ(i, vp.getZ(i) + st.oz + Math.cos(t * Math.PI * 1.1 + s) * st.curve * 0.65 * t);
      const shade = 0.72 + t * 0.34;
      vc[i * 3] = shade * 0.9;
      vc[i * 3 + 1] = shade * 1.05;
      vc[i * 3 + 2] = shade * 0.88;
    }
    vine.computeVertexNormals();
    vine.setAttribute('color', new THREE.BufferAttribute(vc, 3));
    parts.push(vine);

    // Small diamond trailing leaves spaced down each vine strand
    const leafCount = Math.max(3, Math.floor(st.len / 0.82));
    for (let l = 1; l <= leafCount; l++) {
      const t = l / (leafCount + 0.5);
      const ly = -t * st.len;
      const lx = st.ox + Math.sin(t * Math.PI * 1.35 + s) * st.curve * t;
      const lz = st.oz + Math.cos(t * Math.PI * 1.1 + s) * st.curve * 0.65 * t;
      const leaf = new THREE.OctahedronGeometry(0.16, 0);
      leaf.scale(1.45, 0.25, 0.78);
      const side = l % 2 === 0 ? 1 : -1;
      leaf.rotateZ(side * 0.55);
      leaf.rotateY(l * 1.7 + s * 1.2);
      leaf.translate(lx + side * 0.14, ly, lz);
      const lp = leaf.attributes.position;
      const lc = new Float32Array(lp.count * 3);
      for (let k = 0; k < lp.count; k++) {
        lc[k * 3] = 0.92 + t * 0.16;
        lc[k * 3 + 1] = 1.06 + t * 0.12;
        lc[k * 3 + 2] = 0.84;
      }
      leaf.setAttribute('color', new THREE.BufferAttribute(lc, 3));
      parts.push(leaf);
    }
  }
  return mergeStylizedGeometries(parts, false);
}

function createGiantJungleLeafGeometry(): THREE.BufferGeometry {
  // 5 broad fanning tropical elephant-ear fronds radiating gracefully from a central clump
  const parts: THREE.BufferGeometry[] = [];
  const fronds = 5;
  for (let f = 0; f < fronds; f++) {
    const yaw = (f / fronds) * Math.PI * 2 + (f % 2) * 0.25;
    const len = 1.35 + (f % 3) * 0.22;
    const width = 0.58 + (f % 2) * 0.12;
    const positions = new Float32Array([
      0.0, 0.02, 0.0,
      -width * 0.45, 0.42, len * 0.34,
      width * 0.45, 0.42, len * 0.34,
      -width, 0.68, len * 0.68,
      0.0, 0.78, len * 0.66,
      width, 0.68, len * 0.68,
      0.0, 0.46, len,
    ]);
    const colors = new Float32Array([
      0.56, 0.72, 0.52,
      0.8, 0.94, 0.74,
      0.8, 0.94, 0.74,
      0.98, 1.08, 0.86,
      1.06, 1.14, 0.9,
      0.98, 1.08, 0.86,
      1.12, 1.18, 0.88,
    ]);
    const indices = [
      0, 1, 4,
      0, 4, 2,
      1, 3, 4,
      4, 5, 2,
      3, 6, 4,
      4, 6, 5,
    ];
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    g.setIndex(indices);
    g.rotateX(-0.24 - (f % 2) * 0.12);
    g.rotateY(yaw);
    g.computeVertexNormals();
    parts.push(g);
  }
  return mergeStylizedGeometries(parts, false);
}

function createMultiFrondFernGeometry(): THREE.BufferGeometry {
  // 7 arching curved fern fronds fanning out from the ground base
  const parts: THREE.BufferGeometry[] = [];
  const count = 7;
  for (let i = 0; i < count; i++) {
    const yaw = (i / count) * Math.PI * 2 + (i % 2) * 0.18;
    const len = 0.76 + (i % 3) * 0.12;
    const w = 0.21;
    const positions = new Float32Array([
      0.0, 0.0, 0.0,
      -w, 0.26, len * 0.36,
      w, 0.26, len * 0.36,
      -w * 0.76, 0.42, len * 0.72,
      w * 0.76, 0.42, len * 0.72,
      0.0, 0.22, len,
    ]);
    const colors = new Float32Array([
      0.58, 0.74, 0.56,
      0.86, 0.96, 0.78,
      0.86, 0.96, 0.78,
      1.04, 1.12, 0.88,
      1.04, 1.12, 0.88,
      1.15, 1.2, 0.9,
    ]);
    const indices = [0, 1, 2, 1, 3, 2, 2, 3, 4, 3, 5, 4];
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    g.setIndex(indices);
    g.rotateX(-0.18);
    g.rotateY(yaw);
    g.computeVertexNormals();
    parts.push(g);
  }
  return mergeStylizedGeometries(parts, false);
}

function createFloweringShrubGeometry(): THREE.BufferGeometry {
  // Lush clustered rounded cel-shaded shrub with bright little blossom buds
  const parts: THREE.BufferGeometry[] = [];
  const blobs: ReadonlyArray<[number, number, number, number]> = [
    [0.0, 0.48, 0.0, 0.62],
    [0.44, 0.36, 0.24, 0.46],
    [-0.42, 0.38, 0.28, 0.44],
    [0.06, 0.34, -0.44, 0.45],
  ];
  for (let b = 0; b < blobs.length; b++) {
    const [ox, oy, oz, r] = blobs[b];
    const g = new THREE.IcosahedronGeometry(r, 1);
    g.scale(1.12, 0.86, 1.12);
    g.translate(ox, oy, oz);
    const pos = g.attributes.position;
    const col = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      const tY = THREE.MathUtils.clamp(pos.getY(i) / 1.05, 0, 1);
      const shade = 0.62 + tY * 0.52;
      col[i * 3] = shade * (0.9 + tY * 0.14);
      col[i * 3 + 1] = shade * (0.98 + tY * 0.08);
      col[i * 3 + 2] = shade * (1.02 - tY * 0.16);
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    parts.push(g);
  }
  // Tiny warm sunlit blossom buds dotting the shrub crown
  const buds: ReadonlyArray<[number, number, number]> = [
    [0.24, 0.88, 0.28],
    [-0.36, 0.72, 0.22],
    [0.05, 0.74, -0.34],
    [0.52, 0.62, 0.06],
  ];
  for (const [bx, by, bz] of buds) {
    const bud = new THREE.OctahedronGeometry(0.11, 0);
    bud.translate(bx, by, bz);
    const bp = bud.attributes.position;
    const bc = new Float32Array(bp.count * 3);
    for (let k = 0; k < bp.count; k++) {
      bc[k * 3] = 1.65;
      bc[k * 3 + 1] = 1.38;
      bc[k * 3 + 2] = 0.78;
    }
    bud.setAttribute('color', new THREE.BufferAttribute(bc, 3));
    parts.push(bud);
  }
  return mergeStylizedGeometries(parts, false);
}

function createTropicalFlowerHeadGeometry(): THREE.BufferGeometry {
  // Bright 5-petal tropical blossom cluster
  const parts: THREE.BufferGeometry[] = [];
  for (let p = 0; p < 5; p++) {
    const a = (p / 5) * Math.PI * 2;
    const petal = new THREE.OctahedronGeometry(0.11, 0);
    petal.scale(1.25, 0.35, 0.72);
    petal.translate(Math.cos(a) * 0.12, 0.45, Math.sin(a) * 0.12);
    petal.rotateY(0);
    parts.push(petal);
  }
  const core = new THREE.OctahedronGeometry(0.085, 0);
  core.translate(0, 0.49, 0);
  parts.push(core);
  return mergeStylizedGeometries(parts, false);
}

function createVolcanicTreeGeometries(): {
  trunkGeo: THREE.BufferGeometry;
  emberTuftsGeo: THREE.BufferGeometry;
} {
  const trunkParts: THREE.BufferGeometry[] = [];
  const main = new THREE.CylinderGeometry(0.18, 0.56, 4.15, 6, 4);
  main.translate(0, 2.075, 0);
  const mp = main.attributes.position;
  const mc = new Float32Array(mp.count * 3);
  for (let i = 0; i < mp.count; i++) {
    const x = mp.getX(i);
    const y = mp.getY(i);
    const z = mp.getZ(i);
    const t = THREE.MathUtils.clamp(y / 4.15, 0, 1);
    const twist = t * 1.15;
    const cosT = Math.cos(twist);
    const sinT = Math.sin(twist);
    const rx = x * cosT - z * sinT + Math.sin(t * Math.PI * 1.4) * 0.34;
    const rz = x * sinT + z * cosT + Math.cos(t * Math.PI * 1.1) * 0.22;
    mp.setXYZ(i, rx, y, rz);

    const singe = smoothstep(0.65, 1.0, t) * 0.32;
    mc[i * 3] = 0.72 + singe * 0.6;
    mc[i * 3 + 1] = 0.68 + singe * 0.22;
    mc[i * 3 + 2] = 0.68;
  }
  main.computeVertexNormals();
  main.setAttribute('color', new THREE.BufferAttribute(mc, 3));
  trunkParts.push(main);

  const forkSpecs: ReadonlyArray<{
    len: number;
    rotX: number;
    rotZ: number;
    ox: number;
    oy: number;
    oz: number;
    tipX: number;
    tipY: number;
    tipZ: number;
  }> = [
    { len: 2.25, rotX: 0.22, rotZ: -0.62, ox: 0.68, oy: 4.45, oz: 0.24, tipX: 1.32, tipY: 5.38, tipZ: 0.45 },
    { len: 2.05, rotX: -0.26, rotZ: 0.66, ox: -0.62, oy: 4.25, oz: -0.24, tipX: -1.24, tipY: 5.05, tipZ: -0.48 },
    { len: 1.85, rotX: 0.54, rotZ: 0.14, ox: -0.14, oy: 3.95, oz: 0.55, tipX: -0.28, tipY: 4.78, tipZ: 1.08 },
  ];

  const emberParts: THREE.BufferGeometry[] = [];
  for (let f = 0; f < forkSpecs.length; f++) {
    const fs = forkSpecs[f];
    const branch = new THREE.CylinderGeometry(0.06, 0.17, fs.len, 5, 1);
    branch.rotateX(fs.rotX);
    branch.rotateZ(fs.rotZ);
    branch.translate(fs.ox, fs.oy, fs.oz);
    trunkParts.push(branch);

    const tuftMain = new THREE.IcosahedronGeometry(0.46, 0);
    tuftMain.scale(1.18, 0.78, 1.12);
    tuftMain.translate(fs.tipX, fs.tipY, fs.tipZ);
    emberParts.push(tuftMain);

    const tuftAccent = new THREE.IcosahedronGeometry(0.3, 0);
    tuftAccent.scale(1.1, 0.82, 1.05);
    tuftAccent.translate(fs.tipX * 0.88 + 0.22, fs.tipY + 0.26, fs.tipZ * 0.9 - 0.16);
    emberParts.push(tuftAccent);
  }

  return {
    trunkGeo: mergeStylizedGeometries(trunkParts, true),
    emberTuftsGeo: mergeStylizedGeometries(emberParts, false),
  };
}

function createBoulderGeometry(mossyCap: boolean): THREE.BufferGeometry {
  const geo = new THREE.DodecahedronGeometry(1, 0);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const vx = pos.getX(i);
    const vy = pos.getY(i);
    const vz = pos.getZ(i);
    const disp =
      1 +
      Math.sin(vx * 3.1 + vy * 2.4) * 0.09 +
      Math.cos(vz * 2.8 - vx * 1.9) * 0.07;
    pos.setXYZ(i, vx * disp, vy * disp * 0.92, vz * disp);
  }
  geo.computeVertexNormals();

  const norm = geo.attributes.normal;
  const vColors = new Float32Array(pos.count * 3);
  const cStone = new THREE.Color(mossyCap ? 0x82877e : 0x6b7673);
  const cStoneUnder = new THREE.Color(mossyCap ? 0x565c54 : 0x454f52);
  const cMoss = new THREE.Color(0x5da042);
  const cMossBright = new THREE.Color(0x7dbb4c);
  const tmp = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const py = pos.getY(i);
    const ny = norm.getY(i);
    const underT = 1 - smoothstep(-0.85, 0.12, py);
    tmp.copy(cStone).lerp(cStoneUnder, underT * 0.72);

    if (mossyCap) {
      const capMask = smoothstep(0.24, 0.62, ny) * smoothstep(-0.04, 0.36, py);
      if (capMask > 0.01) {
        const sunMix = smoothstep(0.55, 0.95, ny);
        tmp.lerp(cMoss, capMask * 0.92);
        if (sunMix > 0.01) {
          tmp.lerp(cMossBright, capMask * sunMix * 0.5);
        }
      }
    }

    vColors[i * 3] = tmp.r;
    vColors[i * 3 + 1] = tmp.g;
    vColors[i * 3 + 2] = tmp.b;
  }

  geo.setAttribute('color', new THREE.BufferAttribute(vColors, 3));
  geo.computeBoundingSphere();
  return geo;
}

function createCrystalSpikeClusterGeometry(): THREE.BufferGeometry {
  const specs: ReadonlyArray<{
    rBot: number;
    h: number;
    rotX: number;
    rotZ: number;
    ox: number;
    oy: number;
    oz: number;
  }> = [
    { rBot: 0.24, h: 1.48, rotX: 0.14, rotZ: -0.18, ox: 0.06, oy: 0.88, oz: 0.04 },
    { rBot: 0.17, h: 1.12, rotX: -0.36, rotZ: 0.38, ox: -0.28, oy: 0.72, oz: -0.16 },
    { rBot: 0.15, h: 0.94, rotX: 0.38, rotZ: 0.24, ox: 0.24, oy: 0.64, oz: 0.26 },
  ];

  const parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < specs.length; i++) {
    const s = specs[i];
    const g = new THREE.CylinderGeometry(0.015, s.rBot, s.h, 5, 1);
    g.rotateX(s.rotX);
    g.rotateZ(s.rotZ);
    g.translate(s.ox, s.oy, s.oz);
    const gp = g.attributes.position;
    const gc = new Float32Array(gp.count * 3);
    for (let k = 0; k < gp.count; k++) {
      const tip = smoothstep(0.25, 1.55, gp.getY(k));
      gc[k * 3] = 0.62 + tip * 0.48;
      gc[k * 3 + 1] = 0.95 + tip * 0.12;
      gc[k * 3 + 2] = 0.98 + tip * 0.08;
    }
    g.setAttribute('color', new THREE.BufferAttribute(gc, 3));
    parts.push(g);
  }
  return mergeStylizedGeometries(parts, false);
}

function createMagmaSeamGeometry(): THREE.BufferGeometry {
  const ring1 = new THREE.TorusGeometry(0.95, 0.075, 4, 9);
  ring1.rotateX(Math.PI * 0.42);
  ring1.rotateZ(0.32);

  const ring2 = new THREE.TorusGeometry(0.91, 0.06, 4, 8);
  ring2.rotateX(Math.PI * 0.56);
  ring2.rotateY(0.95);
  ring2.translate(0, 0.14, 0);

  return mergeStylizedGeometries([ring1, ring2], false);
}

function createButterflyGeometry(): THREE.BufferGeometry {
  const positions = new Float32Array([
    0.0, 0.0, 0.14,
    0.0, 0.0, -0.14,
    0.28, 0.22, 0.18,
    0.22, 0.17, -0.02,
    0.16, 0.12, -0.2,
    -0.28, 0.22, 0.18,
    -0.22, 0.17, -0.02,
    -0.16, 0.12, -0.2,
  ]);

  const colors = new Float32Array([
    0.45, 0.42, 0.48,
    0.42, 0.4, 0.46,
    1.08, 1.08, 1.06,
    0.96, 0.96, 0.98,
    0.88, 0.88, 0.92,
    1.08, 1.08, 1.06,
    0.96, 0.96, 0.98,
    0.88, 0.88, 0.92,
  ]);

  const indices = [
    0, 2, 3,
    0, 3, 1,
    1, 3, 4,
    0, 6, 5,
    0, 1, 6,
    1, 7, 6,
  ];

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

function createBirdGeometry(): THREE.BufferGeometry {
  const positions = new Float32Array([
    0.0, 0.02, 0.56,
    0.0, -0.03, -0.52,
    0.58, 0.18, 0.04,
    1.22, 0.06, -0.34,
    0.22, 0.0, -0.28,
    -0.58, 0.18, 0.04,
    -1.22, 0.06, -0.34,
    -0.22, 0.0, -0.28,
  ]);

  const colors = new Float32Array([
    0.98, 0.96, 0.9,
    0.84, 0.86, 0.88,
    0.96, 0.96, 0.94,
    0.36, 0.42, 0.5,
    0.9, 0.9, 0.9,
    0.96, 0.96, 0.94,
    0.36, 0.42, 0.5,
    0.9, 0.9, 0.9,
  ]);

  const indices = [
    0, 2, 4,
    2, 3, 4,
    0, 4, 1,
    0, 7, 5,
    5, 7, 6,
    0, 1, 7,
  ];

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

function createDriftingLeafGeometry(): THREE.BufferGeometry {
  const positions = new Float32Array([
    0.0, 0.02, 0.24,
    0.13, 0.04, 0.02,
    0.0, -0.02, 0.0,
    -0.13, 0.04, 0.02,
    0.0, 0.02, -0.22,
  ]);
  const indices = [
    0, 1, 2,
    0, 2, 3,
    2, 1, 4,
    2, 4, 3,
  ];
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

function isVistaDiscovered(
  id: string,
  discovered?: ReadonlySet<string> | readonly string[],
): boolean {
  if (!discovered) return false;
  if (discovered instanceof Set) return discovered.has(id);
  if (Array.isArray(discovered)) return discovered.includes(id);
  return typeof (discovered as ReadonlySet<string>).has === 'function'
    ? (discovered as ReadonlySet<string>).has(id)
    : false;
}

export function buildUnifiedIsland(
  scene: THREE.Scene,
  options: UnifiedIslandOptions = {},
): UnifiedIslandController {
  const castShadows = options.castShadows ?? true;
  const terrainSegments = options.terrainSegments ?? 210;
  // Strictly curated framing-only trees (never scatter a sprawling flat empty forest!)
  const treeCount = Math.min(options.treeCount ?? 220, 240);
  const maxGrassCount = Math.max(0, Math.floor(options.maxGrassCount ?? 2400));

  const group = new THREE.Group();
  group.name = 'UnifiedDioramaIsland';
  const platforms: PlatformBox[] = [];
  const placement = new PlacementRegistry();
  const colliders = options.colliders;
  const toonGrad = getToonGradientMap();
  const trackedObjectTrees: THREE.Object3D[] = [];
  const archVineAnchors: Array<{
    x: number;
    y: number;
    z: number;
    scaleXZ: number;
    scaleY: number;
    rotY: number;
  }> = [];

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const textures: THREE.Texture[] = [];
  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };
  const trackTex = <T extends THREE.Texture>(t: T): T => {
    textures.push(t);
    return t;
  };

  const maxAniso = options.maxAnisotropy ?? 4;
  const shaderTime = { value: 0 };

  // Procedural terrain micro-detail + normal + roughness + crevice AO map pack
  const terrainMaps = generateSurfaceMaps({
    size: 256,
    repeatX: 48,
    repeatY: 48,
    anisotropy: maxAniso,
    normalStrength: 2.6,
    roughnessMin: 0.68,
    roughnessMax: 0.96,
    aoStrength: 0.52,
    includeMicroAlbedo: true,
    albedoTintA: [212, 220, 206],
    albedoTintB: [255, 255, 250],
    heightFn: (u, v) => {
      const macro = tileableFbm(u, v, 6, 4, 107);
      const blade = tileableFbm(u, v, 18, 2, 131);
      return macro * 0.62 + blade * 0.38;
    },
  });

  const treeBarkMaps = generateSurfaceMaps({
    size: 64,
    repeatX: 2,
    repeatY: 3,
    anisotropy: maxAniso,
    normalStrength: 3.0,
    roughnessMin: 0.7,
    roughnessMax: 0.96,
    aoStrength: 0.5,
    heightFn: (u, v) => {
      const furrow = Math.sin(u * Math.PI * 14 + tileableFbm(u, v, 4, 2, 149) * 3.2) * 0.5 + 0.5;
      return furrow * 0.65 + tileableFbm(u, v, 6, 2, 157) * 0.35;
    },
  });

  const rockMaps = generateSurfaceMaps({
    size: 64,
    repeatX: 2,
    repeatY: 2,
    anisotropy: maxAniso,
    normalStrength: 3.1,
    roughnessMin: 0.62,
    roughnessMax: 0.96,
    aoStrength: 0.55,
    heightFn: (u, v) => tileableFbm(u, v, 6, 3, 173),
  });

  // =========================================================================
  // 0. STEPPED DIORAMA TERRAIN MESH + CEL-SHADED STRATA & LAVA SHADER
  // =========================================================================
  const terrainGeo = trackGeo(
    new THREE.PlaneGeometry(ISLAND_SIZE, ISLAND_SIZE, terrainSegments, terrainSegments),
  );
  terrainGeo.rotateX(-Math.PI / 2);
  terrainGeo.setAttribute('uv2', terrainGeo.attributes.uv);

  const posAttr = terrainGeo.attributes.position;
  for (let i = 0; i < posAttr.count; i++) {
    const vx = posAttr.getX(i);
    const vz = posAttr.getZ(i);
    posAttr.setY(i, getTerrainHeight(vx, vz));
  }
  terrainGeo.computeVertexNormals();

  const normAttr = terrainGeo.attributes.normal;
  const colors = new Float32Array(posAttr.count * 3);

  const cOceanFloor = new THREE.Color(0x165e73);
  const cPlungeBed = new THREE.Color(0x12738a);
  const cPlungeRim = new THREE.Color(0x32b5bf);
  const cSand = new THREE.Color(0xe6cf92);
  const cGrass = new THREE.Color(0x4d8c3c);
  const cGrassBright = new THREE.Color(0x6db047);
  const cGrassSunPool = new THREE.Color(0x8fcb54);
  const cGrassShadePool = new THREE.Color(0x326938);
  const cPath = new THREE.Color(0xd2a96c);
  const cPathMossEdge = new THREE.Color(0x829c4e);
  const cCliff = new THREE.Color(0x6e6a61);
  const cCliffMoss = new THREE.Color(0x4e7c3e);
  const cVolcanoDark = new THREE.Color(0x382e31);
  const cVolcanoWarm = new THREE.Color(0x523b38);
  const cLavaCrack = new THREE.Color(0xf56222);
  const cCaveFloor = new THREE.Color(0x47575e);
  const cAoShadow = new THREE.Color(0x1f2e2c);
  const tmpColor = new THREE.Color();
  const tmpVolcano = new THREE.Color();

  const plungeX = -36 + CH2_SHIFT.x;
  const plungeZ = -48 + CH2_SHIFT.z;
  const caveCenterX = LANDMARKS.chapter3.caveCenter.x;
  const caveCenterZ = LANDMARKS.chapter3.caveCenter.z;

  for (let i = 0; i < posAttr.count; i++) {
    const vx = posAttr.getX(i);
    const vy = posAttr.getY(i);
    const vz = posAttr.getZ(i);
    const slope = 1 - normAttr.getY(i);
    const vDist = Math.hypot(vx, vz + 8);
    const plungeDist = Math.hypot(vx - plungeX, vz - plungeZ);
    const nVal = valueNoise2D(vx * 0.085, vz * 0.085);
    const nMicro = valueNoise2D(vx * 0.25 + 19.3, vz * 0.25 - 11.7);
    const dappleFbm = THREE.MathUtils.clamp(fbm2D(vx * 0.042 + 4.2, vz * 0.042 - 2.7, 3) * 0.65 + 0.5, 0, 1);
    const dapple = dappleFbm * 0.7 + valueNoise2D(vx * 0.14 - 7.1, vz * 0.14 + 5.8) * 0.3;

    if (vy < -1.0) {
      tmpColor.copy(cOceanFloor);
      if (plungeDist < 22) {
        tmpColor.lerp(cPlungeBed, (1 - smoothstep(6, 22, plungeDist)) * 0.92);
      }
    } else if (vy < 2.0) {
      tmpColor.copy(cOceanFloor).lerp(cSand, smoothstep(-1.0, 1.85, vy));
      if (plungeDist < 20) {
        const pBlend = 1 - smoothstep(6, 20, plungeDist);
        tmpColor.lerp(vy < 0.35 ? cPlungeBed : cPlungeRim, pBlend * 0.85);
      }
    } else {
      tmpColor.copy(cGrass).lerp(cGrassBright, nVal * 0.55 + nMicro * 0.28);
      if (dapple > 0.55) {
        tmpColor.lerp(cGrassSunPool, smoothstep(0.55, 0.88, dapple) * 0.48);
      } else if (dapple < 0.44) {
        tmpColor.lerp(cGrassShadePool, smoothstep(0.44, 0.14, dapple) * 0.46);
      }

      // Warm golden ochre footpaths with mossy margins
      const pathMask = getPathMask(vx, vz);
      if (pathMask > 0.01 && vy > 2.2 && vy < 27) {
        const edgeBand = smoothstep(0.02, 0.32, pathMask) * (1 - smoothstep(0.38, 0.72, pathMask));
        if (edgeBand > 0.01) {
          tmpColor.lerp(cPathMossEdge, edgeBand * 0.55);
        }
        const centerPath = smoothstep(0.18, 0.72, pathMask);
        if (centerPath > 0.01) {
          tmpColor.lerp(cPath, centerPath * (0.86 + nMicro * 0.1));
        }
      }

      // Crisp cliff faces paired with mossy lip accent
      const cliffMask = smoothstep(0.16, 0.36, slope);
      if (cliffMask > 0.01) {
        const mossLedge = (1 - smoothstep(0.22, 0.4, slope)) * (0.52 + nVal * 0.48);
        tmpColor.lerp(cCliffMoss, cliffMask * mossLedge * 0.55);
        tmpColor.lerp(cCliff, cliffMask * (1 - mossLedge * 0.42));
      }

      // Turquoise tint along elevated water pool beds & banks
      for (let pi = 0; pi < WATER_POOLS.length; pi++) {
        const wp = WATER_POOLS[pi];
        const nd = Math.hypot((vx - wp.x) / (wp.radiusX + 2.2), (vz - wp.z) / (wp.radiusZ + 2.2));
        if (nd < 1.0 && vy < wp.surfaceY + 0.9) {
          tmpColor.lerp(vy < wp.surfaceY ? cPlungeBed : cPlungeRim, (1 - nd) * 0.75);
        }
      }

      // Chapter 3 Ancient Stone Amphitheater paved slate arena floor
      const caveDist = Math.hypot(vx - caveCenterX, vz - caveCenterZ);
      if (caveDist < 20.5) {
        tmpColor.lerp(cCaveFloor, (1 - smoothstep(13.5, 20.5, caveDist)) * 0.85);
      }

      // Towering Volcano basalt & glowing magma cracks (strictly gated inside Chapter 4!)
      if (isInChapter4LavaZone(vx, vz, vy)) {
        const volcanoMask = smoothstep(22, 34, vy) * (1 - smoothstep(26, 35.5, vDist));
        if (volcanoMask > 0.01) {
          tmpVolcano.copy(cVolcanoDark).lerp(cVolcanoWarm, nVal * 0.65 + nMicro * 0.35);
          tmpColor.lerp(tmpVolcano, volcanoMask * 0.92);
          const crack = smoothstep(0.75, 0.9, ridged2D(vx * 0.11, vz * 0.11, 2));
          if (vy > 34 && crack > 0.05) {
            tmpColor.lerp(cLavaCrack, crack * volcanoMask * 0.85);
          }
        }
      }

      // Baked crease AO in concave terraces & under Hub Ancient Oak
      const avgSurround =
        (getTerrainHeight(vx + 3.0, vz) +
          getTerrainHeight(vx - 3.0, vz) +
          getTerrainHeight(vx, vz + 3.0) +
          getTerrainHeight(vx, vz - 3.0)) *
        0.25;
      const concavity = Math.max(0, avgSurround - vy);
      const valleyAo = smoothstep(0.22, 2.4, concavity) * 0.32;
      const treeCanopyDist = Math.hypot(vx - HUB_SHIFT.x, vz - (56 + HUB_SHIFT.z));
      const treeAo = (1 - smoothstep(4, 13, treeCanopyDist)) * 0.18;
      const totalAo = Math.min(0.42, valleyAo + treeAo);
      if (totalAo > 0.01) {
        tmpColor.lerp(cAoShadow, totalAo);
      }
    }

    colors[i * 3] = tmpColor.r;
    colors[i * 3 + 1] = tmpColor.g;
    colors[i * 3 + 2] = tmpColor.b;
  }
  terrainGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

  const terrainMat = trackMat(
    new THREE.MeshStandardMaterial({
      vertexColors: true,
      map: terrainMaps.albedoMap,
      normalMap: terrainMaps.normalMap,
      normalScale: new THREE.Vector2(0.95, 0.95),
      roughnessMap: terrainMaps.roughnessMap,
      aoMap: terrainMaps.aoMap,
      aoMapIntensity: 0.48,
      roughness: 0.9,
      metalness: 0.02,
    }),
  );
  // Apply crisp BotW / A Short Hike slope strata + overhanging mossy cliff lip + lava fissure glow!
  applyStylizedTerrainShader(terrainMat, shaderTime);

  const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
  terrainMesh.receiveShadow = true;
  terrainMesh.castShadow = castShadows;
  group.add(terrainMesh);

  // =========================================================================
  // 0B. OCEAN, COMPACT SHORE FOAM RING & ARCHIPELAGO HORIZON
  // =========================================================================
  const oceanUniforms = {
    uTime: shaderTime,
    uSunDir: { value: new THREE.Vector3(28, 48, 22).normalize() },
    uSkyColor: { value: new THREE.Color(0x52a6dc) },
    uHorizonColor: { value: new THREE.Color(0xebdfc8) },
    uFogColor: { value: new THREE.Color(0xb3dcf0) },
    uFogDensity: { value: 0.00145 },
  };
  const oceanGeo = trackGeo(new THREE.PlaneGeometry(1080, 1080, 80, 80));
  oceanGeo.rotateX(-Math.PI / 2);
  const oceanMat = trackMat(createOceanWaterMaterial(oceanUniforms));
  const oceanMesh = new THREE.Mesh(oceanGeo, oceanMat);
  oceanMesh.position.y = SEA_LEVEL;
  group.add(oceanMesh);

  const dummy = new THREE.Object3D();
  const upVec = new THREE.Vector3(0, 1, 0);
  const normalVec = new THREE.Vector3();
  const alignQuat = new THREE.Quaternion();
  const yawQuat = new THREE.Quaternion();
  const instColor = new THREE.Color();

  // Compact animated shore foam ring hugging our tight diorama silhouette (centered at x=0, z=18)
  const foamGeo = trackGeo(new THREE.CircleGeometry(2.3, 8));
  foamGeo.rotateX(-Math.PI / 2);
  const foamMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xeefbff,
      transparent: true,
      opacity: 0.52,
      depthWrite: false,
    }),
  );
  const outerWaveMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xcff5ff,
      transparent: true,
      opacity: 0.3,
      depthWrite: false,
    }),
  );

  interface ShoreWaveNode {
    angle: number;
    baseR: number;
    scale: number;
    phase: number;
  }
  const islandCenterZ = 18;
  const foamCount = 180;
  const foamMesh = new THREE.InstancedMesh(foamGeo, foamMat, foamCount);
  foamMesh.frustumCulled = false;
  const innerWaves: ShoreWaveNode[] = [];

  for (let i = 0; i < foamCount; i++) {
    const angle = (i / foamCount) * Math.PI * 2;
    let lo = 46;
    let hi = 132;
    for (let s = 0; s < 9; s++) {
      const mid = (lo + hi) * 0.5;
      if (getTerrainHeight(Math.cos(angle) * mid, islandCenterZ + Math.sin(angle) * mid) > 0.05) {
        lo = mid;
      } else {
        hi = mid;
      }
    }
    const r = (lo + hi) * 0.5 + 1.4;
    const sc = 0.85 + (i % 4) * 0.28;
    const phase = angle * 4 + (i % 7) * 0.45;
    innerWaves.push({ angle, baseR: r, scale: sc, phase });
    dummy.position.set(Math.cos(angle) * r, 0.09, islandCenterZ + Math.sin(angle) * r);
    dummy.rotation.set(0, angle, 0);
    dummy.scale.set(sc * 1.45, 1, sc * 0.68);
    dummy.updateMatrix();
    foamMesh.setMatrixAt(i, dummy.matrix);
  }
  foamMesh.instanceMatrix.needsUpdate = true;
  group.add(foamMesh);

  const outerWaveCount = 120;
  const outerWaveMesh = new THREE.InstancedMesh(foamGeo, outerWaveMat, outerWaveCount);
  outerWaveMesh.frustumCulled = false;
  const outerWaves: ShoreWaveNode[] = [];
  for (let i = 0; i < outerWaveCount; i++) {
    const src = innerWaves[Math.floor((i / outerWaveCount) * innerWaves.length)];
    const r = src.baseR + 5.8 + (i % 3) * 1.6;
    const sc = 0.95 + (i % 3) * 0.3;
    const phase = src.angle * 3.5 + 1.9 + (i % 5) * 0.5;
    outerWaves.push({ angle: src.angle, baseR: r, scale: sc, phase });
    dummy.position.set(Math.cos(src.angle) * r, 0.07, islandCenterZ + Math.sin(src.angle) * r);
    dummy.rotation.set(0, src.angle, 0);
    dummy.scale.set(sc * 1.85, 1, sc * 0.5);
    dummy.updateMatrix();
    outerWaveMesh.setMatrixAt(i, dummy.matrix);
  }
  outerWaveMesh.instanceMatrix.needsUpdate = true;
  group.add(outerWaveMesh);

  // Distant horizon sea mountains (compact framing ring)
  const peakGeo = trackGeo(new THREE.ConeGeometry(1, 1, 7));
  const peakMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x6296a6, roughness: 0.96 }));
  const peaksMesh = new THREE.InstancedMesh(peakGeo, peakMat, 30);
  for (let i = 0; i < 30; i++) {
    const angle = (i / 30) * Math.PI * 2 + (i % 3) * 0.08;
    const dist = 355 + (i % 4) * 28;
    const width = 36 + ((i * 13) % 28);
    const height = 22 + ((i * 19) % 32);
    dummy.position.set(Math.cos(angle) * dist, height * 0.4 - 1.5, Math.sin(angle) * dist);
    dummy.rotation.set(0, angle + i, 0);
    dummy.scale.set(width, height, width * 0.72);
    dummy.updateMatrix();
    peaksMesh.setMatrixAt(i, dummy.matrix);
  }
  peaksMesh.instanceMatrix.needsUpdate = true;
  group.add(peaksMesh);

  // Stylized mid-distance archipelago islets matching the concept art horizon (r = 132..190)
  const isletRockMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x737b72, roughness: 0.9 }));
  const isletGrassMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x569c46, roughness: 0.84 }));
  const isletPineMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x35743e, roughness: 0.8 }));
  const isletSpecs: ReadonlyArray<[number, number, number, number]> = [
    [-142, 68, 10, 12],
    [-156, -24, 12, 16],
    [-124, -102, 11, 15],
    [-44, -148, 13, 18],
    [82, -138, 13, 17],
    [148, -42, 11, 14],
    [152, 58, 12, 16],
    [98, 146, 10, 11],
    [-92, 152, 11, 13],
  ];
  const isletRockGeo = trackGeo(new THREE.DodecahedronGeometry(1, 1));
  const isletCapGeo = trackGeo(new THREE.CylinderGeometry(0.85, 1.02, 0.25, 7));
  const isletTreeGeo = trackGeo(new THREE.ConeGeometry(2.1, 6.4, 6));
  for (let i = 0; i < isletSpecs.length; i++) {
    const [ix, iz, rad, ht] = isletSpecs[i];
    const ig = new THREE.Group();
    ig.position.set(ix, -0.6, iz);
    const stack = new THREE.Mesh(isletRockGeo, isletRockMat);
    stack.scale.set(rad, ht * 0.62, rad * 0.86);
    stack.position.y = ht * 0.24;
    stack.rotation.y = i * 1.1;
    ig.add(stack);
    const cap = new THREE.Mesh(isletCapGeo, isletGrassMat);
    cap.scale.set(rad * 0.78, 1.5, rad * 0.68);
    cap.position.y = ht * 0.52;
    ig.add(cap);
    for (let t = 0; t < 2; t++) {
      const a = t * 2.5 + i;
      const pine = new THREE.Mesh(isletTreeGeo, isletPineMat);
      const sc = 0.75 + (t % 2) * 0.3;
      pine.scale.setScalar(sc);
      pine.position.set(Math.cos(a) * rad * 0.34, ht * 0.54 + 2.8 * sc, Math.sin(a) * rad * 0.28);
      ig.add(pine);
    }
    group.add(ig);
  }

  // =========================================================================
  // 0C. MULTI-TIER WATERFALL NETWORK, ELEVATED POOLS, LOTUS PONDS & LAVA RIVER
  // =========================================================================
  const poolWaterMat = trackMat(createCascadeWaterMaterial(shaderTime, false));
  const waterfallCascadeMat = trackMat(createCascadeWaterMaterial(shaderTime, true));
  const lavaFlowMat = trackMat(createLavaFlowMaterial(shaderTime));

  const plungeFoamTex = trackTex(
    createSoftRadialTexture('rgba(240, 253, 255, 0.9)', 'rgba(176, 240, 255, 0.36)', 0.22, 0.58),
  );
  const plungeFoamMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: plungeFoamTex,
      color: 0xeefcff,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
    }),
  );

  // Render every elevated pool in WATER_POOLS
  const lilypadMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x4ca642, roughness: 0.65, side: THREE.DoubleSide }));
  const lotusMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffa8c8,
      emissive: 0xd9487d,
      emissiveIntensity: 0.24,
      roughness: 0.42,
    }),
  );
  const lilypadGeo = trackGeo(new THREE.CylinderGeometry(0.95, 0.95, 0.06, 9, 1, false, 0, Math.PI * 1.84));
  const lotusGeo = trackGeo(new THREE.ConeGeometry(0.32, 0.28, 6));

  const animatedFoamRings: Array<{ mesh: THREE.Mesh; phase: number; baseScale: number }> = [];

  for (let i = 0; i < WATER_POOLS.length; i++) {
    const wp = WATER_POOLS[i];
    if (wp.id === 'ch2_plunge_pool') continue; // Ocean surface fills sea-level plunge bay!

    if (wp.id === 'volcano_cold_pool') {
      // Outer turquoise crater basin hugging chapter4.ts's inner 3.6m steam geyser rim without Z-fighting
      const basinGeo = trackGeo(new THREE.RingGeometry(3.3, 6.8, 28));
      basinGeo.rotateX(-Math.PI / 2);
      const basinMesh = new THREE.Mesh(basinGeo, poolWaterMat);
      basinMesh.position.set(wp.x, wp.surfaceY - 0.05, wp.z);
      group.add(basinMesh);
      continue;
    }

    const discGeo = trackGeo(new THREE.CircleGeometry(1, 24));
    discGeo.rotateX(-Math.PI / 2);
    const disc = new THREE.Mesh(discGeo, poolWaterMat);
    const edgeInset = wp.id === 'ch2_upper_pool' || wp.id === 'ch2_mid_pool' ? 0.8 : 0.96;
    disc.position.set(wp.x, wp.surfaceY, wp.z);
    disc.scale.set(wp.radiusX * edgeInset, 1, wp.radiusZ * edgeInset);
    group.add(disc);

    // Floating notched lilypads & pink lotus flowers on Lotus Pond & West Creek Pool!
    if (wp.hasLilypads) {
      const padCount = wp.id === 'central_lotus_pond' ? 14 : 8;
      for (let p = 0; p < padCount; p++) {
        const ang = (p / padCount) * Math.PI * 2 + (p % 3) * 0.42;
        const radFrac = 0.24 + ((p * 0.37) % 0.52);
        const lx = wp.x + Math.cos(ang) * wp.radiusX * radFrac;
        const lz = wp.z + Math.sin(ang) * wp.radiusZ * radFrac;
        const sc = 0.72 + (p % 4) * 0.24;
        const pad = new THREE.Mesh(lilypadGeo, lilypadMat);
        pad.position.set(lx, wp.surfaceY + 0.05, lz);
        pad.rotation.y = ang + p;
        pad.scale.set(sc, 1, sc * 0.92);
        group.add(pad);
        if (p % 3 === 0) {
          const lotus = new THREE.Mesh(lotusGeo, lotusMat);
          lotus.position.set(lx, wp.surfaceY + 0.16, lz);
          lotus.rotation.x = Math.PI;
          group.add(lotus);
        }
      }
    }
  }

  // Grounded Waterfall Sheet Builder + Carved Rock Cleft / Mossy Spring Arch
  const cleftRockMat = trackMat(
    new THREE.MeshToonMaterial({
      color: 0x6c756d,
      gradientMap: toonGrad,
    }),
  );
  const cleftMossMat = trackMat(
    new THREE.MeshToonMaterial({
      color: 0x4f8f42,
      gradientMap: toonGrad,
    }),
  );
  const grottoDarkMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x1b262b, roughness: 0.96 }));

  const addCarvedWaterfallCleft = (
    x: number,
    y: number,
    z: number,
    dirX: number,
    dirZ: number,
    width: number,
    id: string,
  ) => {
    const yaw = Math.atan2(dirX, dirZ);
    const cg = new THREE.Group();
    cg.position.set(x, y, z);
    cg.rotation.y = yaw;

    const backH = Math.max(7.6, width * 2.1);
    const headWall = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(width * 0.85, width * 1.38, backH, 7)),
      cleftRockMat,
    );
    headWall.scale.set(1.22, 1, 0.85);
    headWall.position.set(0, -1.35, -width * 0.62);
    headWall.castShadow = castShadows;
    headWall.receiveShadow = true;
    cg.add(headWall);

    // Recessed dark spring mouth right behind the water origin
    const springMouth = new THREE.Mesh(
      trackGeo(new THREE.CircleGeometry(width * 0.48, 10, 0, Math.PI)),
      grottoDarkMat,
    );
    springMouth.position.set(0, -0.05, -0.35);
    cg.add(springMouth);

    // Left & right carved mossy flank boulders anchoring cleanly down into the slope
    for (const side of [-1, 1]) {
      const flank = new THREE.Mesh(
        trackGeo(new THREE.DodecahedronGeometry(width * 0.54, 0)),
        cleftRockMat,
      );
      flank.position.set(side * (width * 0.68), 0.35, -0.1);
      flank.scale.set(0.95, 1.55, 1.15);
      flank.rotation.set(0.15, side * 0.7, side * 0.12);
      flank.castShadow = castShadows;
      flank.receiveShadow = true;
      cg.add(flank);

      const footRock = new THREE.Mesh(
        trackGeo(new THREE.DodecahedronGeometry(width * 0.48, 0)),
        cleftRockMat,
      );
      footRock.position.set(side * (width * 0.78), -1.85, 0.55);
      footRock.scale.set(1.1, 1.05, 1.25);
      footRock.receiveShadow = true;
      cg.add(footRock);

      const mossPad = new THREE.Mesh(
        trackGeo(new THREE.SphereGeometry(width * 0.42, 7, 6)),
        cleftMossMat,
      );
      mossPad.position.set(side * (width * 0.66), 2.15, -0.1);
      mossPad.scale.set(1.15, 0.42, 1.05);
      cg.add(mossPad);
    }

    // Overhanging carved mossy stone arch spanning over the waterfall mouth
    const arch = new THREE.Mesh(
      trackGeo(new THREE.TorusGeometry(width * 0.72, Math.max(0.75, width * 0.24), 6, 12, Math.PI)),
      cleftRockMat,
    );
    arch.position.set(0, 0.55, -0.18);
    arch.castShadow = castShadows;
    arch.receiveShadow = true;
    cg.add(arch);

    const archMoss = new THREE.Mesh(
      trackGeo(new THREE.SphereGeometry(width * 0.78, 8, 6)),
      cleftMossMat,
    );
    archMoss.scale.set(1.12, 0.34, 0.92);
    archMoss.position.set(0, width * 0.72 + 1.0, -0.25);
    cg.add(archMoss);

    // Lower stone spillway sill tucked right beneath the waterfall lip
    const sill = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(width * 1.18, 1.4, 1.65)),
      cleftRockMat,
    );
    sill.position.set(0, -0.68, -0.22);
    cg.add(sill);

    group.add(cg);

    // Drape hanging jungle vines from the left & right edges of the waterfall cleft arch!
    const cosY = Math.cos(yaw);
    const sinY = Math.sin(yaw);
    for (const side of [-1, 1]) {
      const lx = side * (width * 0.52);
      const lz = 0.28;
      archVineAnchors.push({
        x: x + lx * cosY + lz * sinY,
        y: y + width * 0.72 + 0.9,
        z: z - lx * sinY + lz * cosY,
        scaleXZ: 0.72,
        scaleY: 0.52 + (id.length % 2) * 0.16,
        rotY: yaw + side * 0.4,
      });
    }
  };

  const addWaterfallSheet = (
    x1: number,
    y1: number,
    z1: number,
    x2: number,
    y2: number,
    z2: number,
    width: number,
    splashRadius: number,
    hasRockCleft: boolean,
    id: string,
  ) => {
    const dx = x2 - x1;
    const dy = y1 - y2;
    const dz = z2 - z1;
    const horiz = Math.hypot(dx, dz) || 0.01;
    const length = Math.hypot(horiz, dy);
    const yaw = Math.atan2(dx, dz);
    const pitch = Math.atan2(horiz, dy);

    if (hasRockCleft) {
      addCarvedWaterfallCleft(x1, y1, z1, dx / horiz, dz / horiz, width, id);
    }

    const sheetGeo = trackGeo(new THREE.PlaneGeometry(width, Math.max(1.2, length + 0.35), 3, 10));
    // Gentle outward waterfall bow that meets the cleft lip and plunges smoothly into the pool
    const sp = sheetGeo.attributes.position;
    for (let k = 0; k < sp.count; k++) {
      const ny = sp.getY(k) / (Math.max(1.2, length + 0.35) * 0.5);
      const bow = (1 - ny * ny) * 0.48;
      sp.setZ(k, bow);
    }
    sheetGeo.computeVertexNormals();

    const sheet = new THREE.Mesh(sheetGeo, waterfallCascadeMat);
    sheet.position.set((x1 + x2) * 0.5, (y1 + y2) * 0.5 - 0.12, (z1 + z2) * 0.5);
    sheet.rotation.order = 'YXZ';
    sheet.rotation.y = yaw;
    sheet.rotation.x = -pitch;
    group.add(sheet);

    // Churning white foam ring at waterfall splashdown (sized from WATERFALL_SPECS.splashRadius)
    const ringSize = Math.max(width * 1.65, splashRadius * 2.0);
    const splashRing = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(ringSize, ringSize)), plungeFoamMat);
    splashRing.rotation.x = -Math.PI / 2;
    splashRing.position.set(x2, y2 + 0.14, z2);
    group.add(splashRing);
    animatedFoamRings.push({ mesh: splashRing, phase: x2 * 0.3 + z2 * 0.2, baseScale: 1.0 });

    // Flanking mossy wet boulders framing the base splash zone
    const perpX = -dz / horiz;
    const perpZ = dx / horiz;
    for (const side of [-1, 1]) {
      const rx = x2 + perpX * side * (width * 0.68);
      const rz = z2 + perpZ * side * (width * 0.68);
      const bankRock = new THREE.Mesh(
        trackGeo(new THREE.DodecahedronGeometry(0.92, 0)),
        cleftRockMat,
      );
      bankRock.position.set(rx, y2 - 0.12, rz);
      bankRock.scale.set(1.18, 0.72, 1.08);
      bankRock.rotation.y = yaw + side * 0.9;
      bankRock.receiveShadow = true;
      group.add(bankRock);
    }
  };

  // Single source of truth: build every waterfall strictly from WATERFALL_SPECS
  for (const wf of WATERFALL_SPECS) {
    addWaterfallSheet(
      wf.sourceX,
      wf.sourceY,
      wf.sourceZ,
      wf.targetX,
      wf.targetY,
      wf.targetZ,
      wf.width,
      wf.splashRadius,
      wf.hasRockCleft,
      wf.id,
    );
  }

  // Chapter 2 main plunge foam ring right beside waterwheel
  const plungeFoamRing = new THREE.Mesh(trackGeo(new THREE.RingGeometry(2.2, 5.6, 24)), plungeFoamMat);
  plungeFoamRing.rotation.x = -Math.PI / 2;
  plungeFoamRing.position.set(plungeX + 0.4, SEA_LEVEL + 0.14, plungeZ + 0.8);
  group.add(plungeFoamRing);

  // Chapter 2 Upper Waterfall Grotto Stone Arch (iconic waterfall cave from concept art!)
  const grottoStoneMat = cleftRockMat;
  const grottoGroup = new THREE.Group();
  grottoGroup.position.set(-40.2, 25.8, -33.2);
  grottoGroup.rotation.y = -Math.PI * 0.25;
  const grottoArch = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(4.4, 1.45, 7, 14, Math.PI)), grottoStoneMat);
  grottoArch.castShadow = castShadows;
  grottoArch.receiveShadow = true;
  grottoGroup.add(grottoArch);
  const grottoBack = new THREE.Mesh(trackGeo(new THREE.CircleGeometry(3.7, 12, 0, Math.PI)), grottoDarkMat);
  grottoBack.position.z = -0.8;
  grottoGroup.add(grottoBack);
  group.add(grottoGroup);

  // Drape lush hanging vines from the Ch2 Upper Waterfall Grotto Arch lip
  for (const ox of [-3.2, -1.6, 1.6, 3.2]) {
    const gCos = Math.cos(-Math.PI * 0.25);
    const gSin = Math.sin(-Math.PI * 0.25);
    const archY = 25.8 + Math.sqrt(Math.max(0, 4.4 * 4.4 - ox * ox)) + 0.4;
    archVineAnchors.push({
      x: -40.2 + ox * gCos + 0.9 * gSin,
      y: archY,
      z: -33.2 - ox * gSin + 0.9 * gCos,
      scaleXZ: 0.88,
      scaleY: 0.72 + (Math.abs(ox) > 2 ? 0.22 : 0.08),
      rotY: -Math.PI * 0.25 + ox * 0.2,
    });
  }

  // Volcano Dramatic Eastern Molten Lava River + High Magma Pocket (strictly on upper Ch4 basalt slope, clear of village huts!)
  const lavaPts: THREE.Vector3[] = [
    new THREE.Vector3(3.8, getTerrainHeight(3.8, -16.5) + 0.18, -16.5),
    new THREE.Vector3(6.8, getTerrainHeight(6.8, -8.0) + 0.16, -8.0),
    new THREE.Vector3(9.0, getTerrainHeight(9.0, 2.0) + 0.16, 2.0),
    new THREE.Vector3(10.4, getTerrainHeight(10.4, 10.5) + 0.14, 10.5),
    new THREE.Vector3(11.2, getTerrainHeight(11.2, 16.5) + 0.1, 16.5),
  ];
  const lavaCurve = new THREE.CatmullRomCurve3(lavaPts);
  const lavaRiverMesh = new THREE.Mesh(
    trackGeo(new THREE.TubeGeometry(lavaCurve, 32, 0.85, 7, false)),
    lavaFlowMat,
  );
  group.add(lavaRiverMesh);

  // Secondary western summit caldera fissure ribbon
  const lavaWestPts: THREE.Vector3[] = [
    new THREE.Vector3(-4.2, getTerrainHeight(-4.2, -16.0) + 0.18, -16.0),
    new THREE.Vector3(-9.5, getTerrainHeight(-9.5, -18.5) + 0.18, -18.5),
    new THREE.Vector3(-15.5, getTerrainHeight(-15.5, -22.0) + 0.14, -22.0),
  ];
  const lavaWestCurve = new THREE.CatmullRomCurve3(lavaWestPts);
  group.add(new THREE.Mesh(trackGeo(new THREE.TubeGeometry(lavaWestCurve, 16, 0.65, 6, false)), lavaFlowMat));

  // Small high-elevation magma ledge at the end of the eastern volcano chute (far above village huts!)
  const magmaPoolY = getTerrainHeight(11.2, 16.5) + 0.16;
  const magmaPoolGeo = trackGeo(new THREE.CircleGeometry(1.9, 14));
  magmaPoolGeo.rotateX(-Math.PI / 2);
  const magmaPoolMesh = new THREE.Mesh(magmaPoolGeo, lavaFlowMat);
  magmaPoolMesh.position.set(11.2, magmaPoolY, 16.5);
  group.add(magmaPoolMesh);


  // =========================================================================
  // 0D. DIORAMA ARCHITECTURE: WALKABLE BRIDGES, PIERS, HUTS, AMPHITHEATER,
  //     VOLCANO SCAFFOLDS, WATCHTOWERS & SCULPTED STONE FROG IDOLS
  // =========================================================================
  const bridgePlankMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x9b6b3e,
      normalMap: treeBarkMaps.normalMap,
      normalScale: new THREE.Vector2(0.75, 0.75),
      roughnessMap: treeBarkMaps.roughnessMap,
      roughness: 0.86,
    }),
  );
  const bridgePostMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x674226,
      normalMap: treeBarkMaps.normalMap,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughness: 0.9,
    }),
  );
  const ropeMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xc9aa72, roughness: 0.92 }));
  const hutWallMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xc7a272,
      normalMap: treeBarkMaps.normalMap,
      normalScale: new THREE.Vector2(0.5, 0.5),
      roughness: 0.88,
    }),
  );
  const cottageRoofMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x8e4c2e, roughness: 0.85 }));
  const thatchRoofMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xdeb04e,
      normalMap: treeBarkMaps.normalMap,
      normalScale: new THREE.Vector2(0.8, 0.8),
      roughness: 0.9,
    }),
  );
  const awningRedMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xd4523b, roughness: 0.76 }));
  const awningTealMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x2fa89c, roughness: 0.76 }));
  const windowGlowMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffe8a3,
      emissive: 0xffa638,
      emissiveIntensity: 1.25,
      roughness: 0.25,
    }),
  );
  const ancientStoneMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x8e998c,
      normalMap: rockMaps.normalMap,
      normalScale: new THREE.Vector2(1.0, 1.0),
      roughnessMap: rockMaps.roughnessMap,
      roughness: 0.86,
      metalness: 0.04,
    }),
  );
  const ancientMossMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x5c8b47,
      normalMap: rockMaps.normalMap,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughness: 0.88,
    }),
  );
  const goldTrimMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xebb842,
      emissive: 0x6b4508,
      emissiveIntensity: 0.25,
      roughness: 0.35,
      metalness: 0.65,
    }),
  );
  const amphCrystalMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x76fff2,
      emissive: 0x1fd4c4,
      emissiveIntensity: 1.35,
      roughness: 0.16,
      metalness: 0.14,
    }),
  );

  // =========================================================================
  // 0D-PRE: REGISTER PRIORITY 1 (ROADS, POOLS, WATERFALLS, INTERACTIVES)
  // =========================================================================
  for (const rKey of ['chapter1', 'chapter2', 'chapter3', 'chapter4'] as const) {
    ROUTE_PATHS[rKey].forEach(([ax, az, bx, bz], idx) => {
      placement.registerSegment({
        id: `route_${rKey}_${idx}`,
        layer: 'roads_bridges_interactives',
        priority: PLACEMENT_PRIORITY.roads_bridges_interactives,
        ax,
        az,
        bx,
        bz,
        halfWidth: rKey === 'chapter4' ? 4.4 : 3.3,
      });
    });
  }
  for (const wp of WATER_POOLS) {
    const r = Math.max(wp.radiusX, wp.radiusZ) + 0.8;
    placement.registerCircle({
      id: `pool_${wp.id}`,
      layer: 'roads_bridges_interactives',
      priority: PLACEMENT_PRIORITY.roads_bridges_interactives,
      x: wp.x,
      z: wp.z,
      radius: r,
    });
  }
  for (const wf of WATERFALL_SPECS) {
    placement.registerSegment({
      id: `wf_${wf.id}`,
      layer: 'roads_bridges_interactives',
      priority: PLACEMENT_PRIORITY.roads_bridges_interactives,
      ax: wf.sourceX,
      az: wf.sourceZ,
      bx: wf.targetX,
      bz: wf.targetZ,
      halfWidth: wf.width * 0.5 + 1.2,
    });
  }
  for (const cp of CHECKPOINT_COORDS) {
    placement.registerCircle({
      id: cp.id,
      layer: 'roads_bridges_interactives',
      priority: PLACEMENT_PRIORITY.roads_bridges_interactives,
      x: cp.x,
      z: cp.z,
      radius: 3.4,
    });
  }
  for (const sp of SIGNPOST_COORDS) {
    placement.registerCircle({
      id: sp.id,
      layer: 'roads_bridges_interactives',
      priority: PLACEMENT_PRIORITY.roads_bridges_interactives,
      x: sp.x,
      z: sp.z,
      radius: 2.8,
    });
  }
  for (const vl of VISTA_LOOKOUTS) {
    placement.registerCircle({
      id: vl.id,
      layer: 'roads_bridges_interactives',
      priority: PLACEMENT_PRIORITY.roads_bridges_interactives,
      x: vl.x,
      z: vl.z,
      radius: 4.5,
    });
  }
  // Key puzzle/landmark centers — strict >=3.5m clear zones around ALL interactives
  const p1Circles: ReadonlyArray<[string, number, number, number]> = [
    ['lm_spawn', LANDMARKS.hub.spawn.x, LANDMARKS.hub.spawn.z, 4.8],
    ['lm_ancient_tree', LANDMARKS.hub.ancientTree.x, LANDMARKS.hub.ancientTree.z, 5.2],
    ['lm_monument_dais', LANDMARKS.hub.monumentDais.x, LANDMARKS.hub.monumentDais.z, 3.8],
    ['lm_tortoise', LANDMARKS.hub.tortoise.x, LANDMARKS.hub.tortoise.z, 3.6],
    // 4 Frog NPCs (clear of trees/rocks/bushes)
    ['npc_clear_sage', -7.2, 85.2, 3.6],
    ['npc_clear_racer', -38.5, 67.5, 3.6],
    ['npc_clear_explorer', -64.0, -24.5, 3.6],
    ['npc_clear_mushroom', 46.5, 52.5, 3.6],
    // Chapter 1 interactives
    ['lm_ch1_tunnel', LANDMARKS.chapter1.hollowLogTunnel.x, LANDMARKS.chapter1.hollowLogTunnel.z, 6.8],
    ['lm_ch1_tramp1', LANDMARKS.chapter1.trampoline1.x, LANDMARKS.chapter1.trampoline1.z, 3.8],
    ['lm_ch1_tramp2', LANDMARKS.chapter1.trampoline2.x, LANDMARKS.chapter1.trampoline2.z, 3.8],
    ['lm_ch1_scale', LANDMARKS.chapter1.scaleLift.x, LANDMARKS.chapter1.scaleLift.z, 5.5],
    ['lm_ch1_lantern', LANDMARKS.chapter1.lantern1.x, LANDMARKS.chapter1.lantern1.z, 4.2],
    // Chapter 2 interactives (plugs, grapple arch, grapple rings, lantern)
    ['lm_ch2_plug1', -65.0, -30.2, 3.8],
    ['lm_ch2_plug2', -61.8, -35.0, 3.8],
    ['lm_ch2_arch', -59.8, -37.2, 3.8],
    ['lm_ch2_overlook', -63.5, -37.8, 3.8],
    ['lm_ch2_ring0', -61.5, -44.0, 3.8],
    ['lm_ch2_ring1', LANDMARKS.chapter2.grappleRing1.x, LANDMARKS.chapter2.grappleRing1.z, 3.8],
    ['lm_ch2_ring2', LANDMARKS.chapter2.grappleRing2.x, LANDMARKS.chapter2.grappleRing2.z, 3.8],
    ['lm_ch2_lantern', LANDMARKS.chapter2.lantern2.x, LANDMARKS.chapter2.lantern2.z, 4.2],
    // Chapter 3 interactives
    ['lm_ch3_arena', caveCenterX, caveCenterZ, 15.6],
    ['lm_ch3_p1', LANDMARKS.chapter3.crystalPillar1.x, LANDMARKS.chapter3.crystalPillar1.z, 3.6],
    ['lm_ch3_p2', LANDMARKS.chapter3.crystalPillar2.x, LANDMARKS.chapter3.crystalPillar2.z, 3.6],
    ['lm_ch3_p3', LANDMARKS.chapter3.crystalPillar3.x, LANDMARKS.chapter3.crystalPillar3.z, 3.6],
    ['lm_ch3_lantern', LANDMARKS.chapter3.lantern3.x, LANDMARKS.chapter3.lantern3.z, 4.0],
    // Chapter 4 interactives (seal gate, geysers, cooling sluice, grapple rings, final beacon)
    ['lm_ch4_gate', LANDMARKS.chapter4.redBridgeStart.x, LANDMARKS.chapter4.redBridgeStart.z, 5.2],
    ['lm_ch4_geyser0', 0, 35.5, 4.0],
    ['lm_ch4_geyser1', 0, 25.5, 4.0],
    ['lm_ch4_geyser2', 0, 15.5, 4.0],
    ['lm_ch4_sluice', 0, 1.5, 4.2],
    ['lm_ch4_grapple1', 0, -7.8, 4.0],
    ['lm_ch4_grapple2', 0, -12.6, 4.0],
    ['lm_ch4_final', LANDMARKS.chapter4.finalBeacon.x, LANDMARKS.chapter4.finalBeacon.z, 4.6],
    // Beach escape trampoline mushrooms
    ['lm_beach_sw_tramp', -56.8, 76.2, 3.8],
    ['lm_beach_east_tramp', 47.2, 79.5, 3.8],
    // All 4 Secret Discovery Chests (strict 3.8m clear zone so zero trees/bushes/rocks overlap!)
    ...SECRET_CHEST_SPECS.map((c): [string, number, number, number] => [`chest_clear_${c.id}`, c.x, c.z, 3.8]),
  ];
  for (const [id, lx, lz, lr] of p1Circles) {
    placement.registerCircle({
      id,
      layer: 'roads_bridges_interactives',
      priority: PLACEMENT_PRIORITY.roads_bridges_interactives,
      x: lx,
      z: lz,
      radius: lr,
    });
  }
  placement.registerSegment({
    id: 'ch3_entry_corridor',
    layer: 'roads_bridges_interactives',
    priority: PLACEMENT_PRIORITY.roads_bridges_interactives,
    ax: 48,
    az: 47,
    bx: 70,
    bz: 42,
    halfWidth: 5.5,
  });
  placement.registerSegment({
    id: 'ch4_volcano_stair_corridor',
    layer: 'roads_bridges_interactives',
    priority: PLACEMENT_PRIORITY.roads_bridges_interactives,
    ax: 0,
    az: 50,
    bx: 0,
    bz: -20,
    halfWidth: 5.8,
  });

  // Reusable Walkable Suspension / Plank Bridge Builder (adds stepped solid PlatformBox segments + smooth approach ramps!)
  const addWalkableBridge = (
    idPrefix: string,
    ax: number,
    az: number,
    ay: number,
    bx: number,
    bz: number,
    by: number,
    width: number,
    archSag = 0.55,
    withPillars = true,
  ) => {
    placement.registerSegment({
      id: `bridge_p1_${idPrefix}`,
      layer: 'roads_bridges_interactives',
      priority: PLACEMENT_PRIORITY.roads_bridges_interactives,
      ax,
      az,
      bx,
      bz,
      halfWidth: width * 0.5 + 3.5,
    });
    placement.registerCircle({
      id: `bridge_p1_${idPrefix}_a`,
      layer: 'roads_bridges_interactives',
      priority: PLACEMENT_PRIORITY.roads_bridges_interactives,
      x: ax,
      z: az,
      radius: 3.6,
    });
    placement.registerCircle({
      id: `bridge_p1_${idPrefix}_b`,
      layer: 'roads_bridges_interactives',
      priority: PLACEMENT_PRIORITY.roads_bridges_interactives,
      x: bx,
      z: bz,
      radius: 3.6,
    });

    const dx = bx - ax;
    const dz = bz - az;
    const len = Math.hypot(dx, dz) || 1;
    const dirX = dx / len;
    const dirZ = dz / len;
    const yaw = Math.atan2(dx, dz);
    const steps = Math.max(4, Math.ceil(len / 1.55));
    const segLen = len / steps;
    const plankGeo = trackGeo(new THREE.BoxGeometry(width, 0.26, segLen * 0.92));
    const postGeo = trackGeo(new THREE.CylinderGeometry(0.11, 0.14, 1.35, 6));
    const sideRailGeo = trackGeo(new THREE.BoxGeometry(0.12, 0.12, segLen + 0.18));

    const perpX = -dz / len;
    const perpZ = dx / len;
    const halfW = width * 0.5;

    // Automatic smooth wooden approach ramp planks whenever a bridge deck sits >0.32m above terrain
    const addApproachRamp = (
      endTag: string,
      ex: number,
      ez: number,
      deckY: number,
      outDirX: number,
      outDirZ: number,
    ) => {
      const terrAtEnd = getTerrainHeight(ex + outDirX * 1.1, ez + outDirZ * 1.1);
      const heightDiff = deckY - terrAtEnd;
      if (heightDiff > 0.32) {
        const rampSteps = Math.max(1, Math.min(3, Math.ceil(heightDiff / 0.48)));
        const rampStepLen = 1.15;
        const rampPlankGeo = trackGeo(new THREE.BoxGeometry(width + 0.2, 0.24, rampStepLen * 0.95));
        for (let r = 0; r < rampSteps; r++) {
          const dist = (r + 0.5) * rampStepLen;
          const rx = ex + outDirX * dist;
          const rz = ez + outDirZ * dist;
          const frac = (r + 1) / (rampSteps + 1);
          const ry = deckY - heightDiff * frac;
          const plank = new THREE.Mesh(rampPlankGeo, bridgePlankMat);
          plank.position.set(rx, ry - 0.12, rz);
          plank.rotation.y = yaw;
          plank.castShadow = castShadows;
          plank.receiveShadow = true;
          group.add(plank);

          const padX = Math.abs(perpX) * (halfW + 0.12) + Math.abs(outDirX) * (rampStepLen * 0.65) + 0.28;
          const padZ = Math.abs(perpZ) * (halfW + 0.12) + Math.abs(outDirZ) * (rampStepLen * 0.65) + 0.28;
          platforms.push({
            id: `${idPrefix}_ramp_${endTag}_${r}`,
            minX: rx - padX,
            maxX: rx + padX,
            minY: ry - 1.1,
            maxY: ry + 0.04,
            minZ: rz - padZ,
            maxZ: rz + padZ,
            kind: 'solid',
            active: true,
          });
        }
      }
    };
    addApproachRamp('a', ax, az, ay, -dirX, -dirZ);
    addApproachRamp('b', bx, bz, by, dirX, dirZ);

    for (let s = 0; s < steps; s++) {
      const t0 = s / steps;
      const t1 = (s + 1) / steps;
      const tm = (t0 + t1) * 0.5;
      const mx = ax + dx * tm;
      const mz = az + dz * tm;
      const sag = Math.sin(tm * Math.PI) * archSag;
      const my = ay + (by - ay) * tm - sag;

      const plank = new THREE.Mesh(plankGeo, bridgePlankMat);
      plank.position.set(mx, my - 0.12, mz);
      plank.rotation.y = yaw;
      plank.castShadow = castShadows;
      plank.receiveShadow = true;
      group.add(plank);

      // Push walkable solid PlatformBox covering this bridge segment (generous XY footprint)
      const padX = Math.abs(perpX) * halfW + Math.abs(dirX) * (segLen * 0.62) + 0.3;
      const padZ = Math.abs(perpZ) * halfW + Math.abs(dirZ) * (segLen * 0.62) + 0.3;
      platforms.push({
        id: `${idPrefix}_seg_${s}`,
        minX: mx - padX,
        maxX: mx + padX,
        minY: my - 0.85,
        maxY: my + 0.04,
        minZ: mz - padZ,
        maxZ: mz + padZ,
        kind: 'solid',
        active: true,
      });

      // Side rope/timber rails
      for (const side of [-1, 1]) {
        const rx = mx + perpX * side * (halfW - 0.12);
        const rz = mz + perpZ * side * (halfW - 0.12);
        const rail = new THREE.Mesh(sideRailGeo, ropeMat);
        rail.position.set(rx, my + 0.88, rz);
        rail.rotation.y = yaw;
        group.add(rail);

        if (s % 2 === 0 || s === steps - 1) {
          const post = new THREE.Mesh(postGeo, bridgePostMat);
          post.position.set(rx, my + 0.56, rz);
          post.castShadow = castShadows;
          group.add(post);

          if (withPillars && (s === 0 || s === steps - 1 || s === Math.floor(steps / 2))) {
            const groundBelow = Math.min(getTerrainHeight(rx, rz), SEA_LEVEL - 0.5);
            const pileH = Math.max(1.2, my - groundBelow + 0.6);
            const pile = new THREE.Mesh(
              trackGeo(new THREE.CylinderGeometry(0.18, 0.22, pileH, 6)),
              bridgePostMat,
            );
            pile.position.set(rx, my - pileH * 0.5, rz);
            pile.castShadow = castShadows;
            group.add(pile);
          }
        }
      }
    }
  };

  // 7 Iconic Walkable Bridges & Scaffold Stairs
  // 1) Hub West Suspension Bridge across West Creek Pool -> Chapter 1
  addWalkableBridge('bridge_hub_west', -20.5, 76.5, 7.85, -37.2, 68.8, 7.65, 3.6, 0.3, true);
  // 2) Hub East Suspension Bridge across East Bay & Lotus Spillway -> Chapter 3 Road
  addWalkableBridge('bridge_hub_east', 20.5, 78.6, 7.95, 37.5, 72.5, 12.45, 3.6, 0.25, true);
  // 3) Hub North Ceremonial Lotus Bridge -> Chapter 4 Red Bridge Seal Portal
  addWalkableBridge('bridge_hub_north', 0, 62.6, 8.65, 0, 53.6, 12.05, 4.4, -0.25, true);
  // 4) Ch1 Mushroom Valley Wooden Stair-Bridge from Hollow Log West Exit
  addWalkableBridge('bridge_ch1_valley', -63.8, 50.6, 12.0, -67.2, 45.2, 7.1, 3.4, -0.1, false);
  // 5) NE Cliff Rope Bridge connecting Amphitheater North Shoulder -> NE Ancient Frog Shrine
  addWalkableBridge('bridge_ne_shrine', 53.5, 25.5, 22.25, 40.5, 12.0, 25.15, 3.2, 0.35, true);
  // 6) Volcano Upper Timber Scaffold Staircase: Terrace 3 (z=12.8) -> Cold Water Basin Rim (z=4.0)
  addWalkableBridge('bridge_ch4_upper', 0, 12.8, 37.4, 0, 4.0, 46.55, 4.6, 0.0, true);
  // 7) South Hub Sandy Cove Escape Staircase: South Pier Beach -> Hub Plaza
  addWalkableBridge('bridge_south_beach', 4.6, 105.2, 1.52, 4.6, 99.4, 7.42, 3.1, 0.0, true);

  // Reusable Level-0 Walkable Wooden Pier (Estakada) Builder
  const addWoodenPier = (id: string, x: number, z: number, yaw: number, length: number, width: number) => {
    const dirX = Math.sin(yaw);
    const dirZ = Math.cos(yaw);
    placement.registerSegment({
      id: `pier_p1_${id}`,
      layer: 'roads_bridges_interactives',
      priority: PLACEMENT_PRIORITY.roads_bridges_interactives,
      ax: x,
      az: z,
      bx: x + dirX * length,
      bz: z + dirZ * length,
      halfWidth: width * 0.5 + 3.5,
    });
    placement.registerCircle({
      id: `pier_p1_${id}_entry`,
      layer: 'roads_bridges_interactives',
      priority: PLACEMENT_PRIORITY.roads_bridges_interactives,
      x,
      z,
      radius: 3.6,
    });

    const deckY = 1.48;
    const pg = new THREE.Group();
    pg.position.set(x, 0, z);
    pg.rotation.y = yaw;

    // Gentle landward entrance step so sand-to-pier transition never snags
    const entryStep = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(width + 0.15, 0.22, 1.2)), bridgePlankMat);
    entryStep.position.set(0, deckY - 0.14, -0.55);
    entryStep.receiveShadow = true;
    pg.add(entryStep);
    platforms.push({
      id: `${id}_entry_step`,
      minX: x - dirX * 0.55 - width * 0.58,
      maxX: x - dirX * 0.55 + width * 0.58,
      minY: deckY - 1.2,
      maxY: deckY + 0.04,
      minZ: z - dirZ * 0.55 - width * 0.58,
      maxZ: z - dirZ * 0.55 + width * 0.58,
      kind: 'solid',
      active: true,
    });

    const plankCount = Math.max(5, Math.floor(length / 1.15));
    const stepL = length / plankCount;
    const pGeo = trackGeo(new THREE.BoxGeometry(width, 0.22, stepL * 0.86));
    const pileGeo = trackGeo(new THREE.CylinderGeometry(0.18, 0.22, 4.4, 6));

    for (let i = 0; i < plankCount; i++) {
      const lz = (i + 0.5) * stepL;
      const plank = new THREE.Mesh(pGeo, bridgePlankMat);
      plank.position.set(0, deckY, lz);
      plank.castShadow = castShadows;
      plank.receiveShadow = true;
      pg.add(plank);

      if (i % 2 === 0 || i === plankCount - 1) {
        for (const side of [-1, 1]) {
          const lx = side * (width * 0.44);
          const pile = new THREE.Mesh(pileGeo, bridgePostMat);
          pile.position.set(lx, deckY - 1.55, lz);
          pile.castShadow = castShadows;
          pg.add(pile);
          if (colliders && i > 0) {
            const wx = x + lx * Math.cos(yaw) + lz * Math.sin(yaw);
            const wz = z - lx * Math.sin(yaw) + lz * Math.cos(yaw);
            // Keep pier pile colliders strictly under deck surface so walking on deck never snags!
            colliders.registerCylinder({
              id: `${id}_pile_${i}_${side > 0 ? 'r' : 'l'}`,
              x: wx,
              z: wz,
              radius: 0.22,
              minY: deckY - 3.7,
              maxY: deckY - 0.14,
              tag: 'pier_post',
            });
          }
        }
      }
    }
    // Side stringer beams
    const beamGeo = trackGeo(new THREE.BoxGeometry(0.22, 0.24, length));
    for (const side of [-1, 1]) {
      const beam = new THREE.Mesh(beamGeo, bridgePostMat);
      beam.position.set(side * (width * 0.42), deckY - 0.16, length * 0.5);
      pg.add(beam);
    }
    // Warm harbor lantern post at end of pier
    const lPost = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.1, 0.14, 2.3, 6)), bridgePostMat);
    lPost.position.set(width * 0.44, deckY + 1.1, length - 0.4);
    pg.add(lPost);
    if (colliders) {
      const llx = width * 0.44;
      const llz = length - 0.4;
      const lwx = x + llx * Math.cos(yaw) + llz * Math.sin(yaw);
      const lwz = z - llx * Math.sin(yaw) + llz * Math.cos(yaw);
      colliders.registerCylinder({
        id: `${id}_lantern_post`,
        x: lwx,
        z: lwz,
        radius: 0.2,
        minY: deckY - 0.2,
        maxY: deckY + 2.4,
        tag: 'pier_post',
      });
    }
    const lBulb = new THREE.Mesh(trackGeo(new THREE.OctahedronGeometry(0.22, 0)), windowGlowMat);
    lBulb.position.set(width * 0.44, deckY + 2.3, length - 0.4);
    pg.add(lBulb);
    group.add(pg);

    // Push solid walkable PlatformBox along the pier
    const segments = 4;
    for (let s = 0; s < segments; s++) {
      const dist = ((s + 0.5) / segments) * length;
      const wx = x + dirX * dist;
      const wz = z + dirZ * dist;
      const rPad = Math.max(width * 0.55, (length / segments) * 0.58);
      platforms.push({
        id: `${id}_seg_${s}`,
        minX: wx - rPad,
        maxX: wx + rPad,
        minY: deckY - 1.2,
        maxY: deckY + 0.14,
        minZ: wz - rPad,
        maxZ: wz + rPad,
        kind: 'solid',
        active: true,
      });
    }
  };

  // 3 Iconic Coastal Level-0 Wooden Piers jutting out from Sandy Beach Coves
  addWoodenPier('pier_south_hub', 0, 105.0, 0, 11.5, 3.6);
  addWoodenPier('pier_east_cove', 54.0, 82.8, 0.42, 10.5, 3.3);
  addWoodenPier('pier_sw_cove', -56.0, 80.8, -0.45, 10.0, 3.3);

  // Elastic Escape Trampoline Mushrooms in low-lying sandy coves (player can never get trapped below cliffs!)
  const beachTrampolines: THREE.Group[] = [];
  const beachTrampolineSpecs: ReadonlyArray<{ id: string; x: number; z: number; bounceVy: number }> = [
    { id: 'island_beach_sw_trampoline', x: -56.8, z: 76.2, bounceVy: 16.8 },
    { id: 'island_beach_east_trampoline', x: 47.2, z: 79.5, bounceVy: 16.8 },
  ];
  for (const spec of beachTrampolineSpecs) {
    const gy = getTerrainHeight(spec.x, spec.z) - 0.12;
    const mush = createTrampolineMushroom();
    mush.position.set(spec.x, gy, spec.z);
    mush.scale.setScalar(1.08);
    group.add(mush);
    beachTrampolines.push(mush);
    platforms.push({
      id: spec.id,
      minX: spec.x - 1.55,
      maxX: spec.x + 1.55,
      minY: gy - 0.2,
      maxY: gy + 1.15,
      minZ: spec.z - 1.55,
      maxZ: spec.z + 1.55,
      kind: 'trampoline',
      bounceVy: spec.bounceVy,
      active: true,
      mesh: mush,
    });
  }

  // Cozy Timber Cottages, Round Thatched Huts & Striped Market Stalls (Priority 2 + solid colliders!)
  let hutIdx = 0;
  const addVillageStructure = (
    x: number,
    z: number,
    yaw: number,
    style: 'cottage' | 'thatch' | 'stall_red' | 'stall_teal',
  ) => {
    const gy = getTerrainHeight(x, z);
    const id = `hut_${style}_${hutIdx++}`;

    if (style === 'cottage') {
      const placed = placement.tryRegisterBox(
        {
          id,
          layer: 'huts_npcs',
          priority: PLACEMENT_PRIORITY.huts_npcs,
          minX: x - 2.25,
          maxX: x + 2.25,
          minZ: z - 2.05,
          maxZ: z + 2.05,
          collider: { minY: gy - 0.5, maxY: gy + 4.4, halfX: 2.0, halfZ: 1.75 },
        },
        0.5,
      );
      if (!placed) {
        placement.registerBox({
          id,
          layer: 'huts_npcs',
          priority: PLACEMENT_PRIORITY.huts_npcs,
          minX: x - 2.1,
          maxX: x + 2.1,
          minZ: z - 1.9,
          maxZ: z + 1.9,
          collider: { minY: gy - 0.5, maxY: gy + 4.4, halfX: 1.95, halfZ: 1.7 },
        });
      }
    } else if (style === 'thatch') {
      placement.tryRegisterCircle(
        {
          id,
          layer: 'huts_npcs',
          priority: PLACEMENT_PRIORITY.huts_npcs,
          x,
          z,
          radius: 2.55,
          collider: { minY: gy - 0.5, maxY: gy + 4.2, radius: 2.05 },
        },
        0.4,
      );
    } else {
      placement.tryRegisterBox(
        {
          id,
          layer: 'huts_npcs',
          priority: PLACEMENT_PRIORITY.huts_npcs,
          minX: x - 1.65,
          maxX: x + 1.65,
          minZ: z - 1.05,
          maxZ: z + 1.05,
          collider: { minY: gy - 0.5, maxY: gy + 2.6, halfX: 1.45, halfZ: 0.78 },
        },
        0.35,
      );
    }

    const hg = new THREE.Group();
    hg.position.set(x, gy - 0.14, z);
    hg.rotation.y = yaw;

    if (style === 'cottage') {
      const base = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(4.2, 0.55, 3.6)), ancientStoneMat);
      base.position.y = 0.25;
      hg.add(base);
      const body = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(3.8, 2.5, 3.2)), hutWallMat);
      body.position.y = 1.65;
      body.castShadow = castShadows;
      body.receiveShadow = true;
      hg.add(body);
      const roof = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(3.4, 2.25, 4)), cottageRoofMat);
      roof.position.y = 3.95;
      roof.rotation.y = Math.PI * 0.25;
      roof.castShadow = castShadows;
      hg.add(roof);
      const door = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.95, 1.55, 0.18)), bridgePostMat);
      door.position.set(0, 1.25, 1.62);
      hg.add(door);
      for (const wx of [-1.15, 1.15]) {
        const win = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.62, 0.62, 0.16)), windowGlowMat);
        win.position.set(wx, 1.85, 1.62);
        hg.add(win);
      }
      // Chimney
      const chim = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.55, 1.35, 0.55)), ancientStoneMat);
      chim.position.set(1.1, 4.15, -0.5);
      hg.add(chim);
    } else if (style === 'thatch') {
      const base = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(2.15, 2.35, 0.5, 9)), ancientStoneMat);
      base.position.y = 0.22;
      hg.add(base);
      const body = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(1.9, 2.05, 2.25, 9)), hutWallMat);
      body.position.y = 1.55;
      body.castShadow = castShadows;
      body.receiveShadow = true;
      hg.add(body);
      const roof = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(2.75, 2.45, 9)), thatchRoofMat);
      roof.position.y = 3.75;
      roof.castShadow = castShadows;
      hg.add(roof);
      const door = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.88, 1.4, 0.24)), bridgePostMat);
      door.position.set(0, 1.18, 1.92);
      hg.add(door);
      const win = new THREE.Mesh(trackGeo(new THREE.CircleGeometry(0.32, 8)), windowGlowMat);
      win.position.set(1.38, 1.75, 1.38);
      win.rotation.y = Math.PI * 0.25;
      hg.add(win);
    } else {
      // Market Stall with awning
      const counter = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.8, 1.05, 1.35)), bridgePlankMat);
      counter.position.y = 0.55;
      counter.castShadow = castShadows;
      hg.add(counter);
      for (const sx of [-1.25, 1.25]) {
        for (const sz of [-0.55, 0.55]) {
          const p = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.08, 0.09, 2.5, 5)), bridgePostMat);
          p.position.set(sx, 1.25, sz);
          hg.add(p);
        }
      }
      const awning = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(3.2, 0.16, 1.95)),
        style === 'stall_red' ? awningRedMat : awningTealMat,
      );
      awning.position.set(0, 2.52, 0.1);
      awning.rotation.x = 0.24;
      awning.castShadow = castShadows;
      hg.add(awning);
    }
    group.add(hg);
  };

  // Hub Plaza Cottages & Market Stalls (clear of all Hub trees, rocks & arches!)
  addVillageStructure(-15.5, 84.5, 1.15, 'cottage');
  addVillageStructure(15.2, 85.2, -1.15, 'cottage');
  addVillageStructure(-7.6, 94.8, 0.35, 'stall_red');
  addVillageStructure(7.8, 94.6, -0.35, 'stall_teal');
  // Thatched Village Huts overlooking the Central Lotus Pond & Volcano Magma Pool (concept art!)
  addVillageStructure(16.8, 44.8, -0.5, 'thatch');
  addVillageStructure(23.5, 47.6, -1.1, 'thatch');
  addVillageStructure(27.5, 57.5, -1.7, 'thatch');
  addVillageStructure(46.2, 76.2, 0.7, 'cottage');

  // Sculpted Ancient Stone Frog Statues (Amphitheater Idol & NE Shrine Statue, Priority 4 + solid collider!)
  let statueIdx = 0;
  const addSculptedStoneFrog = (
    x: number,
    y: number,
    z: number,
    yaw: number,
    scale: number,
    style: 'amphitheater' | 'shrine',
  ) => {
    placement.registerCircle({
      id: `frog_statue_${style}_${statueIdx++}`,
      layer: 'statues_rocks',
      priority: PLACEMENT_PRIORITY.statues_rocks,
      x,
      z,
      radius: 2.6 * scale,
      collider: {
        minY: y - 0.3,
        maxY: y + 4.4 * scale,
        radius: 1.95 * scale,
      },
    });

    const fg = new THREE.Group();
    fg.position.set(x, y, z);
    fg.rotation.y = yaw;
    fg.scale.setScalar(scale);

    const bodyMat = ancientStoneMat;
    const eyeMat = style === 'amphitheater' ? amphCrystalMat : goldTrimMat;

    // Iconic Seated Stone Frog Idol (rounded wide body, bulging eyes, wide carved smile, mossy shoulders)
    const dais = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(4.4, 1.1, 3.8)), bodyMat);
    dais.position.y = 0.55;
    dais.castShadow = castShadows;
    dais.receiveShadow = true;
    fg.add(dais);

    const torso = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(1.55, 10, 8)), bodyMat);
    torso.scale.set(1.15, 0.95, 1.05);
    torso.position.set(0, 2.15, -0.1);
    torso.castShadow = castShadows;
    fg.add(torso);

    const head = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(1.22, 10, 8)), bodyMat);
    head.scale.set(1.25, 0.78, 1.1);
    head.position.set(0, 3.35, 0.25);
    head.castShadow = castShadows;
    fg.add(head);

    // Haunches & front legs
    for (const sx of [-1.25, 1.25]) {
      const haunch = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.78, 8, 6)), bodyMat);
      haunch.scale.set(0.85, 0.75, 1.2);
      haunch.position.set(sx, 1.55, -0.3);
      fg.add(haunch);

      const arm = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.28, 0.34, 1.25, 6)), bodyMat);
      arm.position.set(sx * 0.72, 1.65, 0.88);
      arm.rotation.x = 0.25;
      fg.add(arm);

      const eyeRidge = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.46, 8, 6)), bodyMat);
      eyeRidge.position.set(sx * 0.62, 4.02, 0.72);
      fg.add(eyeRidge);

      const eye = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.24, 7, 6)), eyeMat);
      eye.position.set(sx * 0.62, 4.0, 1.06);
      fg.add(eye);
    }

    // Mossy cap on head & shoulders
    const mossCap = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.95, 8, 6)), ancientMossMat);
    mossCap.scale.set(1.2, 0.32, 0.9);
    mossCap.position.set(0, 4.15, -0.05);
    fg.add(mossCap);

    group.add(fg);
  };

  // Wooden Lookout Watchtower Builder (Priority 2 + solid collider!)
  let towerIdx = 0;
  const addWatchtower = (x: number, z: number, yaw: number, height: number) => {
    const gy = getTerrainHeight(x, z);
    placement.registerCircle({
      id: `watchtower_${towerIdx++}`,
      layer: 'huts_npcs',
      priority: PLACEMENT_PRIORITY.huts_npcs,
      x,
      z,
      radius: 2.8,
      collider: { minY: gy - 0.5, maxY: gy + height + 1.5, radius: 1.75 },
    });

    const tg = new THREE.Group();
    tg.position.set(x, gy - 0.16, z);
    tg.rotation.y = yaw;

    const legH = height;
    const spread = 1.45;
    for (const sx of [-spread, spread]) {
      for (const sz of [-spread, spread]) {
        const leg = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.14, 0.2, legH, 6)), bridgePostMat);
        leg.position.set(sx, legH * 0.5, sz);
        leg.castShadow = castShadows;
        tg.add(leg);
      }
    }
    // Cross braces
    for (let h = 1.8; h < legH - 1.2; h += 2.6) {
      const b1 = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(spread * 2.1, 0.14, 0.14)), bridgePlankMat);
      b1.position.set(0, h, spread);
      tg.add(b1);
      const b2 = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(spread * 2.1, 0.14, 0.14)), bridgePlankMat);
      b2.position.set(0, h, -spread);
      tg.add(b2);
    }
    const deck = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(3.8, 0.26, 3.8)), bridgePlankMat);
    deck.position.y = legH;
    deck.castShadow = castShadows;
    tg.add(deck);
    const roof = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(3.15, 1.95, 4)), cottageRoofMat);
    roof.position.y = legH + 2.85;
    roof.rotation.y = Math.PI * 0.25;
    roof.castShadow = castShadows;
    tg.add(roof);
    for (const sx of [-1.5, 1.5]) {
      for (const sz of [-1.5, 1.5]) {
        const up = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.11, 0.11, 2.2, 5)), bridgePostMat);
        up.position.set(sx, legH + 1.1, sz);
        tg.add(up);
      }
    }
    group.add(tg);
  };

  // Watchtowers (matching concept art: Ch1/Ch2 overlook + NE Shrine peak!)
  addWatchtower(-47.5, 45.5, 0.4, 7.6);
  addWatchtower(41.5, 9.2, -0.65, 6.8);

  // Ch1 Mossy Stone Frog Tower overlooking the Mushroom Valley
  const frogTowerX = -83.2;
  const frogTowerZ = 27.0;
  const frogTowerY = getTerrainHeight(frogTowerX, frogTowerZ);
  placement.registerCircle({
    id: 'ch1_frog_tower',
    layer: 'statues_rocks',
    priority: PLACEMENT_PRIORITY.statues_rocks,
    x: frogTowerX,
    z: frogTowerZ,
    radius: 2.8,
    collider: { minY: frogTowerY - 0.4, maxY: frogTowerY + 7.2, radius: 2.15 },
  });
  const frogTowerBase = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(1.9, 2.35, 5.2, 8)), ancientStoneMat);
  frogTowerBase.position.set(frogTowerX, frogTowerY + 2.4, frogTowerZ);
  frogTowerBase.castShadow = castShadows;
  group.add(frogTowerBase);
  addSculptedStoneFrog(frogTowerX, frogTowerY + 4.9, frogTowerZ, 0.8, 0.52, 'shrine');

  // NE Discovery Pocket: Stepped Ancient Frog Shrine (secret chests now live in collectibles.ts)
  const neShrineY = getTerrainHeight(31.5, 2.5);
  addSculptedStoneFrog(31.5, neShrineY - 0.12, 2.5, 0.45, 1.35, 'shrine');

  // =========================================================================
  // 0E. CHAPTER 3: CIRCULAR ANCIENT STONE AMPHITHEATER-CAVE RING (70, 42)
  // =========================================================================
  const caveFloorY = LANDMARKS.chapter3.caveCenter.y;
  const amphRingGroup = new THREE.Group();
  amphRingGroup.position.set(caveCenterX, caveFloorY, caveCenterZ);

  // Decorative recessed center rune mosaic ring on the open amphitheater floor
  const floorRing = new THREE.Mesh(trackGeo(new THREE.RingGeometry(4.2, 5.3, 24)), ancientStoneMat);
  floorRing.rotation.x = -Math.PI / 2;
  floorRing.position.y = 0.08;
  amphRingGroup.add(floorRing);

  const totalBays = 16;
  const amphRadius = 17.8;
  const bayArc = (Math.PI * 2) / totalBays;
  for (let b = 0; b < totalBays; b++) {
    const angle = -Math.PI + b * bayArc;
    // Leave wide open SW grand gateway facing cp_ch3 (52.2, 45.6) for unobstructed arena vista
    const normAng = Math.atan2(Math.sin(angle), Math.cos(angle));
    if (normAng > 2.18 || normAng < -2.55) continue;

    const bayGroup = new THREE.Group();
    const bx = Math.cos(angle) * amphRadius;
    const bz = Math.sin(angle) * amphRadius;
    const bayYaw = -angle - Math.PI * 0.5;
    bayGroup.position.set(bx, 0, bz);
    bayGroup.rotation.y = bayYaw;

    // Register smooth curved outer wall cylinders & bay column into ColliderRegistry
    if (colliders) {
      const cosB = Math.cos(bayYaw);
      const sinB = Math.sin(bayYaw);
      for (const [subIdx, lx] of ([-2.0, 0, 2.0] as const).entries()) {
        const lz = 1.35;
        const wx = caveCenterX + bx + lx * cosB + lz * sinB;
        const wz = caveCenterZ + bz - lx * sinB + lz * cosB;
        colliders.registerCylinder({
          id: `c3_amph_bay_${b}_${subIdx}`,
          x: wx,
          z: wz,
          radius: 1.55,
          minY: caveFloorY - 0.5,
          maxY: caveFloorY + 8.8,
          tag: 'amphitheater_wall',
        });
      }
      const clx = 3.2;
      const clz = 0.35;
      colliders.registerCylinder({
        id: `c3_amph_col_${b}`,
        x: caveCenterX + bx + clx * cosB + clz * sinB,
        z: caveCenterZ + bz - clx * sinB + clz * cosB,
        radius: 0.78,
        minY: caveFloorY - 0.5,
        maxY: caveFloorY + 9.0,
        tag: 'amphitheater_wall',
      });
    }

    // Stepped stone colosseum outer wall + top crenellation + inner bleacher steps
    const outerWall = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(6.6, 8.4, 2.6)), ancientStoneMat);
    outerWall.position.set(0, 4.0, 1.35);
    outerWall.castShadow = castShadows;
    outerWall.receiveShadow = true;
    bayGroup.add(outerWall);

    const mossTop = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(6.8, 0.55, 2.8)), ancientMossMat);
    mossTop.position.set(0, 8.35, 1.35);
    bayGroup.add(mossTop);

    // 2 Inner amphitheater stone bleacher tiers
    const tier1 = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(6.2, 1.4, 1.6)), ancientStoneMat);
    tier1.position.set(0, 0.65, -0.5);
    tier1.receiveShadow = true;
    bayGroup.add(tier1);
    const tier2 = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(6.2, 2.8, 1.3)), ancientStoneMat);
    tier2.position.set(0, 1.35, 0.45);
    bayGroup.add(tier2);

    // Stone column framing each bay
    const col = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.62, 0.78, 8.8, 7)), ancientStoneMat);
    col.position.set(3.2, 4.2, 0.35);
    col.castShadow = castShadows;
    bayGroup.add(col);

    // Back northern & eastern bays (5 alcoves!) feature dark glowing crystal cave arches!
    const isBackAlcove = normAng > -2.35 && normAng < 0.45;
    if (isBackAlcove) {
      const alcoveDark = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(4.4, 5.2, 1.2)), grottoDarkMat);
      alcoveDark.position.set(0, 3.4, 0.35);
      bayGroup.add(alcoveDark);
      const alcoveArch = new THREE.Mesh(
        trackGeo(new THREE.TorusGeometry(2.35, 0.55, 6, 10, Math.PI)),
        ancientStoneMat,
      );
      alcoveArch.position.set(0, 5.4, -0.15);
      bayGroup.add(alcoveArch);

      // Drape hanging jungle vines from every back cave alcove arch!
      const inX = -Math.cos(angle);
      const inZ = -Math.sin(angle);
      archVineAnchors.push({
        x: caveCenterX + bx + inX * 0.4,
        y: caveFloorY + 7.9,
        z: caveCenterZ + bz + inZ * 0.4,
        scaleXZ: 0.92,
        scaleY: 0.68 + (b % 3) * 0.14,
        rotY: -angle,
      });

      // Glowing cyan crystal spikes jutting from the alcove shadow
      const spk = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.05, 0.48, 3.1, 5)), amphCrystalMat);
      spk.position.set(b % 2 === 0 ? -1.35 : 1.35, 2.35, -0.45);
      spk.rotation.z = b % 2 === 0 ? 0.22 : -0.22;
      bayGroup.add(spk);
    }

    amphRingGroup.add(bayGroup);
  }

  // Grand SW Amphitheater Entrance Stone Archway Pillars framing the doorway well clear of cp_ch3
  for (const side of [-1, 1]) {
    const pColX = -14.6;
    const pColZ = 3.8 + side * 9.2;
    const pCol = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.1, 8.2, 2.1)), ancientStoneMat);
    pCol.position.set(pColX, 4.0, pColZ);
    pCol.castShadow = castShadows;
    amphRingGroup.add(pCol);
    const pCap = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.6, 0.7, 2.6)), ancientMossMat);
    pCap.position.set(pColX, 8.25, pColZ);
    amphRingGroup.add(pCap);
    if (colliders) {
      const wx = caveCenterX + pColX;
      const wz = caveCenterZ + pColZ;
      colliders.registerBox({
        id: `c3_amph_gate_pillar_${side > 0 ? 'r' : 'l'}`,
        minX: wx - 1.15,
        maxX: wx + 1.15,
        minY: caveFloorY - 0.5,
        maxY: caveFloorY + 8.6,
        minZ: wz - 1.15,
        maxZ: wz + 1.15,
        tag: 'amphitheater_wall',
      });
    }
  }
  group.add(amphRingGroup);

  // Giant Seated Ancient Stone Frog Idol overlooking Chapter 3 Amphitheater from North Alcove!
  addSculptedStoneFrog(caveCenterX, caveFloorY + 0.04, caveCenterZ - 14.8, 0, 1.45, 'amphitheater');

  // =========================================================================
  // 0F. CHAPTER 4: VOLCANO WOODEN SCAFFOLDING & SUMMIT FROG TOTEM BEACON
  // =========================================================================
  const summitPos = LANDMARKS.chapter4.finalBeacon;
  const summitTotemX = summitPos.x;
  const summitTotemZ = summitPos.z - 5.2;
  const summitTotemY = getTerrainHeight(summitTotemX, summitTotemZ) - 0.12;
  const summitTotemRig: SummitFrogTotemBeaconRig = createSummitFrogTotemBeacon();
  summitTotemRig.group.position.set(summitTotemX, summitTotemY, summitTotemZ);
  summitTotemRig.group.scale.setScalar(1.65);
  trackedObjectTrees.push(summitTotemRig.group);
  placement.registerCircle({
    id: 'summit_frog_totem_beacon',
    layer: 'statues_rocks',
    priority: PLACEMENT_PRIORITY.statues_rocks,
    x: summitTotemX,
    z: summitTotemZ,
    radius: 3.6,
    collider: { minY: summitTotemY - 0.4, maxY: summitTotemY + 7.2, radius: 2.3 },
  });
  group.add(summitTotemRig.group);

  // Wrap-around wooden volcano trestle scaffolding & stairs (matching concept art!)
  const scaffoldArcs: ReadonlyArray<{ x: number; y: number; z: number; yaw: number; len: number }> = [
    { x: -12.5, y: 39.5, z: 4.5, yaw: 0.45, len: 10.5 },
    { x: -15.5, y: 45.2, z: -5.5, yaw: 0.08, len: 10.0 },
    { x: -11.0, y: 51.8, z: -15.0, yaw: -0.55, len: 9.5 },
    { x: 11.8, y: 47.5, z: -9.5, yaw: 0.35, len: 9.5 },
    { x: 14.2, y: 38.0, z: 1.8, yaw: -0.15, len: 9.0 },
  ];
  for (const sc of scaffoldArcs) {
    const sg = new THREE.Group();
    sg.position.set(sc.x, sc.y, sc.z);
    sg.rotation.y = sc.yaw;
    const deck = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.6, 0.28, sc.len)), bridgePlankMat);
    deck.castShadow = castShadows;
    sg.add(deck);
    for (const lz of [-sc.len * 0.42, 0, sc.len * 0.42]) {
      for (const lx of [-1.1, 1.1]) {
        const leg = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.14, 0.18, 9.5, 5)), bridgePostMat);
        leg.position.set(lx, -4.6, lz);
        sg.add(leg);
      }
      const railPost = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.09, 0.1, 1.15, 5)), bridgePostMat);
      railPost.position.set(1.15, 0.65, lz);
      sg.add(railPost);
    }
    const sideRail = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.12, 0.12, sc.len)), bridgePlankMat);
    sideRail.position.set(1.15, 1.1, 0);
    sg.add(sideRail);
    group.add(sg);
  }

  // Biome PointLights
  const volcanoLight = new THREE.PointLight(0xff6b2b, 42, 92, 1.4);
  volcanoLight.position.set(4, summitPos.y + 7, -12);
  group.add(volcanoLight);

  const caveLight = new THREE.PointLight(0x38f2d6, 32, 46, 1.4);
  caveLight.position.set(caveCenterX, caveFloorY + 7.5, caveCenterZ);
  group.add(caveLight);

  // Deterministic RNG
  let seed = 7771;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  // =========================================================================
  // 1. INSTANCED STONE STEPPING PAVERS ALONG ALL 4 COMPACT ROUTES
  // =========================================================================
  interface PaverPlacement {
    x: number;
    y: number;
    z: number;
    scaleX: number;
    scaleZ: number;
    rotY: number;
    tint: number;
  }
  const pavers: PaverPlacement[] = [];
  const routeKeys: WaystoneRouteId[] = ['chapter1', 'chapter2', 'chapter3', 'chapter4'];

  for (const rKey of routeKeys) {
    for (const [ax, az, bx, bz] of ROUTE_PATHS[rKey]) {
      const segLen = Math.hypot(bx - ax, bz - az);
      const stepCount = Math.max(2, Math.floor(segLen / 2.65));
      const dirX = (bx - ax) / (segLen || 1);
      const dirZ = (bz - az) / (segLen || 1);
      const perpX = -dirZ;
      const perpZ = dirX;

      for (let s = 0; s <= stepCount; s++) {
        const t = s / stepCount;
        const jitter = (s % 2 === 0 ? 1 : -1) * (0.24 + rand() * 0.22);
        const px = ax + (bx - ax) * t + perpX * jitter;
        const pz = az + (bz - az) * t + perpZ * jitter;
        if (Math.hypot(px, pz - (62 + HUB_SHIFT.z)) < 10.0) continue;
        if (Math.hypot(px + 54 - CH1_SHIFT.x, pz - (24 + CH1_SHIFT.z)) < 5.4) continue;
        if (Math.hypot(px + 65 - CH1_SHIFT.x, pz - (14 + CH1_SHIFT.z)) < 8.4) continue;
        if (Math.hypot(px + 75.5 - CH1_SHIFT.x, pz - (2.5 + CH1_SHIFT.z)) < 5.2) continue;
        // Skip under West & East bridges
        if (px < -20 && px > -37 && pz > 66 && pz < 79) continue;
        if (px > 20 && px < 38 && pz > 70 && pz < 81) continue;
        if (rKey === 'chapter4' && pz < 53.5) continue;
        if (Math.hypot(px - caveCenterX, pz - caveCenterZ) < 16.5) continue;
        if (SIGNPOST_COORDS.some((sp) => Math.hypot(px - sp.x, pz - sp.z) < 2.2)) continue;
        if (CHECKPOINT_COORDS.some((c) => Math.hypot(px - c.x, pz - c.z) < 2.4)) continue;
        if (VISTA_LOOKOUTS.some((v) => Math.hypot(px - v.x, pz - v.z) < 4.5)) continue;
        const py = getTerrainHeight(px, pz);
        if (py < 2.4) continue;
        pavers.push({
          x: px,
          y: py + 0.04,
          z: pz,
          scaleX: 0.78 + rand() * 0.4,
          scaleZ: 0.74 + rand() * 0.36,
          rotY: Math.atan2(dirX, dirZ) + (rand() - 0.5) * 0.65,
          tint: rand(),
        });
      }
    }
  }

  const paverGeo = trackGeo(new THREE.CylinderGeometry(0.92, 1.05, 0.16, 7));
  const paverMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.88,
      metalness: 0.04,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    }),
  );
  const paversInst = new THREE.InstancedMesh(paverGeo, paverMat, Math.max(1, pavers.length));
  paversInst.count = pavers.length;
  paversInst.receiveShadow = true;
  const cPaverWarm = new THREE.Color(0xcabca1);
  const cPaverMoss = new THREE.Color(0x98a489);
  for (let i = 0; i < pavers.length; i++) {
    const p = pavers[i];
    getTerrainNormal(p.x, p.z, normalVec);
    alignQuat.setFromUnitVectors(upVec, normalVec);
    yawQuat.setFromAxisAngle(upVec, p.rotY);
    dummy.position.set(p.x, p.y, p.z);
    dummy.quaternion.copy(alignQuat).multiply(yawQuat);
    dummy.scale.set(p.scaleX, 1, p.scaleZ);
    dummy.updateMatrix();
    paversInst.setMatrixAt(i, dummy.matrix);
    paversInst.setColorAt(i, instColor.copy(cPaverWarm).lerp(cPaverMoss, p.tint * 0.65));
  }
  paversInst.instanceMatrix.needsUpdate = true;
  if (paversInst.instanceColor) paversInst.instanceColor.needsUpdate = true;
  paversInst.computeBoundingSphere();
  group.add(paversInst);

  // =========================================================================
  // 2. COMPOSITE 3D AZERBAIJANI WOODEN SIGNPOSTS
  // =========================================================================
  const signPostWoodMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x623f25, roughness: 0.9 }));
  const signStoneBaseMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x7c8077, roughness: 0.92 }));
  const signIronMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x2d3330, roughness: 0.5, metalness: 0.55 }));
  const signLanternMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffe49e,
      emissive: 0xffa834,
      emissiveIntensity: 1.4,
      roughness: 0.22,
    }),
  );

  const hangingLanterns: Array<{ pivot: THREE.Group; phase: number }> = [];

  const createSignpost = (
    x: number,
    z: number,
    boards: ReadonlyArray<{ labelAz: string; accentHex: string; yaw: number; yHeight: number }>,
  ) => {
    const sy = getTerrainHeight(x, z);
    const postGroup = new THREE.Group();
    postGroup.position.set(x, sy - 0.08, z);

    const baseStone = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.42, 0.56, 0.42, 7)), signStoneBaseMat);
    baseStone.position.y = 0.2;
    baseStone.castShadow = castShadows;
    baseStone.receiveShadow = true;
    postGroup.add(baseStone);

    const postH = 3.05;
    const post = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.14, 0.19, postH, 7)), signPostWoodMat);
    post.position.y = postH * 0.5 + 0.12;
    post.castShadow = castShadows;
    post.receiveShadow = true;
    postGroup.add(post);

    const cap = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(0.28, 0.34, 6)), signPostWoodMat);
    cap.position.y = postH + 0.26;
    cap.castShadow = castShadows;
    postGroup.add(cap);

    const boardGeo = trackGeo(new THREE.BoxGeometry(2.15, 0.56, 0.1));
    const tipGeo = trackGeo(new THREE.ConeGeometry(0.32, 0.4, 4));
    tipGeo.rotateZ(-Math.PI / 2);

    for (const b of boards) {
      const tex = trackTex(createWoodenSignTexture(b.labelAz, b.accentHex));
      const faceMat = trackMat(new THREE.MeshStandardMaterial({ map: tex, roughness: 0.82 }));
      const bHolder = new THREE.Group();
      bHolder.position.y = b.yHeight;
      bHolder.rotation.y = b.yaw;

      const plank = new THREE.Mesh(boardGeo, [
        signPostWoodMat,
        signPostWoodMat,
        signPostWoodMat,
        signPostWoodMat,
        faceMat,
        faceMat,
      ]);
      plank.position.x = 1.16;
      plank.castShadow = castShadows;
      bHolder.add(plank);

      const tip = new THREE.Mesh(tipGeo, signPostWoodMat);
      tip.position.x = 2.42;
      tip.scale.set(1, 0.88, 0.26);
      bHolder.add(tip);

      postGroup.add(bHolder);
    }

    const arm = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.55, 0.06, 0.06)), signIronMat);
    arm.position.set(-0.32, postH - 0.12, 0);
    postGroup.add(arm);

    const lanternPivot = new THREE.Group();
    lanternPivot.position.set(-0.55, postH - 0.16, 0);
    const chain = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.02, 0.02, 0.24, 5)), signIronMat);
    chain.position.y = -0.12;
    lanternPivot.add(chain);
    const lCap = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(0.18, 0.14, 6)), signIronMat);
    lCap.position.y = -0.25;
    lanternPivot.add(lCap);
    const lCore = new THREE.Mesh(trackGeo(new THREE.OctahedronGeometry(0.14, 0)), signLanternMat);
    lCore.position.y = -0.4;
    lanternPivot.add(lCore);
    postGroup.add(lanternPivot);
    hangingLanterns.push({ pivot: lanternPivot, phase: (x + z) * 0.25 });

    group.add(postGroup);
  };

  createSignpost(SIGNPOST_COORDS[0].x, SIGNPOST_COORDS[0].z, [
    { labelAz: 'Meşə Cığırı', accentHex: '#9ee878', yaw: Math.PI - 0.38, yHeight: 2.38 },
  ]);
  createSignpost(SIGNPOST_COORDS[1].x, SIGNPOST_COORDS[1].z, [
    { labelAz: 'Göbələk Mağarası', accentHex: '#5ff2dd', yaw: 0.24, yHeight: 2.38 },
  ]);
  createSignpost(SIGNPOST_COORDS[2].x, SIGNPOST_COORDS[2].z, [
    { labelAz: 'Vulkan Zirvəsi', accentHex: '#ff8a4c', yaw: Math.PI * 0.5, yHeight: 2.38 },
  ]);
  createSignpost(SIGNPOST_COORDS[3].x, SIGNPOST_COORDS[3].z, [
    { labelAz: 'Sallanma Kanyonu', accentHex: '#7be3ff', yaw: Math.PI * 0.5 - 0.1, yHeight: 2.52 },
    { labelAz: 'Meşə Fənəri', accentHex: '#ffe07d', yaw: Math.PI - 0.48, yHeight: 1.82 },
  ]);

  // =========================================================================
  // 2B. 4 HANDCRAFTED SCENIC VISTA LOOKOUTS
  // =========================================================================
  const deckWoodMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x7b5231, roughness: 0.86 }));
  const deckGeo = trackGeo(new THREE.BoxGeometry(4.6, 0.28, 3.8));
  const railPostGeo = trackGeo(new THREE.CylinderGeometry(0.11, 0.13, 1.35, 6));
  const railBarGeo = trackGeo(new THREE.BoxGeometry(4.4, 0.12, 0.12));
  const plinthGeo = trackGeo(new THREE.CylinderGeometry(0.32, 0.44, 1.15, 7));
  const vistaBeaconGeo = trackGeo(new THREE.OctahedronGeometry(0.24, 0));

  interface VistaBeaconNode {
    id: string;
    mesh: THREE.Mesh;
    mat: THREE.MeshStandardMaterial;
    baseY: number;
    phase: number;
    discoveredBlend: number;
  }
  const vistaBeacons: VistaBeaconNode[] = [];
  const cVistaAmber = new THREE.Color(0xffc766);
  const cVistaTeal = new THREE.Color(0x5ae8d8);
  const cVistaEmerald = new THREE.Color(0x62f2a2);
  const cVistaGold = new THREE.Color(0xffe478);
  const cVistaEmissiveAmber = new THREE.Color(0xff9f38);
  const cVistaEmissiveTeal = new THREE.Color(0x2cd8c8);
  const cVistaEmissiveGold = new THREE.Color(0xffdc5e);
  const cVistaTmpColor = new THREE.Color();
  const cVistaTmpEmissive = new THREE.Color();

  for (const v of VISTA_LOOKOUTS) {
    const vy = getTerrainHeight(v.x, v.z);
    const vg = new THREE.Group();
    vg.position.set(v.x, vy - 0.06, v.z);
    vg.rotation.y = v.yaw;

    const footing = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(3.2, 3.6, 0.52, 8)),
      signStoneBaseMat,
    );
    footing.position.y = 0.02;
    footing.receiveShadow = true;
    vg.add(footing);

    const deck = new THREE.Mesh(deckGeo, deckWoodMat);
    deck.position.y = 0.34;
    deck.castShadow = castShadows;
    deck.receiveShadow = true;
    vg.add(deck);

    for (const rx of [-2.05, -0.7, 0.7, 2.05]) {
      const rp = new THREE.Mesh(railPostGeo, signPostWoodMat);
      rp.position.set(rx, 1.05, -1.72);
      rp.castShadow = castShadows;
      vg.add(rp);
    }
    const topRail = new THREE.Mesh(railBarGeo, signPostWoodMat);
    topRail.position.set(0, 1.56, -1.72);
    vg.add(topRail);
    const midRail = new THREE.Mesh(railBarGeo, deckWoodMat);
    midRail.position.set(0, 1.08, -1.72);
    vg.add(midRail);

    const plinth = new THREE.Mesh(plinthGeo, signStoneBaseMat);
    plinth.position.set(0, 0.96, -1.05);
    vg.add(plinth);
    const scope = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.11, 0.14, 0.56, 8)), signIronMat);
    scope.rotation.x = Math.PI / 2 - 0.16;
    scope.position.set(0, 1.62, -1.08);
    vg.add(scope);

    const beaconMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x7ce8d8,
        emissive: 0xffa840,
        emissiveIntensity: 0.85,
        roughness: 0.22,
        metalness: 0.24,
      }),
    );
    const beacon = new THREE.Mesh(vistaBeaconGeo, beaconMat);
    beacon.position.set(0, 2.15, -1.05);
    beacon.scale.set(0.92, 1.28, 0.92);
    vg.add(beacon);
    vistaBeacons.push({
      id: v.id,
      mesh: beacon,
      mat: beaconMat,
      baseY: 2.15,
      phase: (v.x + v.z) * 0.14,
      discoveredBlend: 0,
    });

    const lPost = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.1, 0.14, 2.6, 6)), signPostWoodMat);
    lPost.position.set(2.05, 1.62, -1.72);
    vg.add(lPost);
    const lArm = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.5, 0.06, 0.06)), signIronMat);
    lArm.position.set(1.82, 2.86, -1.72);
    vg.add(lArm);
    const lPivot = new THREE.Group();
    lPivot.position.set(1.62, 2.82, -1.72);
    const lCap = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(0.18, 0.14, 6)), signIronMat);
    lCap.position.y = -0.18;
    lPivot.add(lCap);
    const lGlow = new THREE.Mesh(trackGeo(new THREE.OctahedronGeometry(0.14, 0)), signLanternMat);
    lGlow.position.y = -0.34;
    lPivot.add(lGlow);
    vg.add(lPivot);
    hangingLanterns.push({ pivot: lPivot, phase: (v.x - v.z) * 0.18 });

    group.add(vg);
  }

  // =========================================================================
  // 3. MAGIC RUNE WAYSTONES ALONG COMPACT DIORAMA ROUTES
  // =========================================================================
  const waystoneBaseMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x626b64, roughness: 0.9, metalness: 0.05 }));
  const routeRuneStyle: Record<
    WaystoneRouteId,
    { color: number; emissive: number; roughness: number; metalness: number }
  > = {
    chapter1: { color: 0x738a7a, emissive: 0xffc84a, roughness: 0.34, metalness: 0.15 },
    chapter2: { color: 0x6d8490, emissive: 0xffcf5c, roughness: 0.34, metalness: 0.15 },
    chapter3: { color: 0x608586, emissive: 0xffe06b, roughness: 0.34, metalness: 0.15 },
    chapter4: { color: 0x6e5f5d, emissive: 0xff7e2e, roughness: 0.3, metalness: 0.18 },
  };

  const waystoneCoords: Record<WaystoneRouteId, ReadonlyArray<[number, number]>> = {
    chapter1: [
      [-16.5, 79.0],
      [-40.5, 67.2],
      [-49.5, 57.5],
      [-65.5, 48.2],
      [-76.0, 34.5],
    ],
    chapter2: [
      [-47.5, 44.0],
      [-55.5, 19.5],
      [-64.0, -8.5],
      [-67.0, -21.5],
    ],
    chapter3: [
      [16.5, 80.2],
      [40.5, 71.2],
      [45.5, 61.0],
      [49.5, 51.2],
    ],
    chapter4: [
      [-4.2, 68.5],
      [4.2, 51.8],
      [4.6, 35.5],
      [-4.6, 25.5],
      [4.6, 15.5],
    ],
  };

  const wsPillarGeo = trackGeo(new THREE.CylinderGeometry(0.24, 0.38, 1.45, 6));
  const wsRuneBandGeo = trackGeo(new THREE.CylinderGeometry(0.285, 0.315, 0.24, 6));
  const wsGemGeo = trackGeo(new THREE.OctahedronGeometry(0.22, 0));

  interface WaystoneGemNode {
    mesh: THREE.Mesh;
    mat: THREE.MeshStandardMaterial;
    baseY: number;
    route: WaystoneRouteId;
    routeIndex: number;
    routeCount: number;
    phase: number;
  }
  const waystoneGems: WaystoneGemNode[] = [];

  for (const rKey of routeKeys) {
    const style = routeRuneStyle[rKey];
    const coords = waystoneCoords[rKey];
    for (let i = 0; i < coords.length; i++) {
      const [wx, wz] = coords[i];
      const wy = getTerrainHeight(wx, wz);
      const stoneGroup = new THREE.Group();
      stoneGroup.position.set(wx, wy - 0.08, wz);
      stoneGroup.rotation.y = (i * 1.15) % (Math.PI * 2);

      const stoneRuneMat = trackMat(
        new THREE.MeshStandardMaterial({
          color: style.color,
          emissive: style.emissive,
          emissiveIntensity: 0.08,
          roughness: style.roughness,
          metalness: style.metalness,
        }),
      );

      const pillar = new THREE.Mesh(wsPillarGeo, waystoneBaseMat);
      pillar.position.y = 0.72;
      pillar.castShadow = castShadows;
      pillar.receiveShadow = true;
      stoneGroup.add(pillar);

      const band = new THREE.Mesh(wsRuneBandGeo, stoneRuneMat);
      band.position.y = 1.02;
      stoneGroup.add(band);

      const gem = new THREE.Mesh(wsGemGeo, stoneRuneMat);
      gem.position.y = 1.72;
      stoneGroup.add(gem);
      waystoneGems.push({
        mesh: gem,
        mat: stoneRuneMat,
        baseY: 1.72,
        route: rKey,
        routeIndex: i,
        routeCount: coords.length,
        phase: i * 0.85,
      });

      group.add(stoneGroup);
    }
  }

  const routeGlowCurrent: Record<WaystoneRouteId, number> = {
    chapter1: 0,
    chapter2: 0,
    chapter3: 0,
    chapter4: 0,
  };
  const routeWaveStart: Record<WaystoneRouteId, number> = {
    chapter1: -999,
    chapter2: -999,
    chapter3: -999,
    chapter4: -999,
  };
  const routeBaseEmissive: Record<WaystoneRouteId, number> = {
    chapter1: 0.08,
    chapter2: 0.08,
    chapter3: 0.08,
    chapter4: 0.08,
  };
  const routeBaseColors: Record<WaystoneRouteId, THREE.Color> = {
    chapter1: new THREE.Color(0x6d7f76),
    chapter2: new THREE.Color(0x6d7f76),
    chapter3: new THREE.Color(0x6d7f76),
    chapter4: new THREE.Color(0x6d7f76),
  };
  const cRuneOff = new THREE.Color(0x6d7f76);
  const cRuneGold = new THREE.Color(0xffe184);
  const cRuneVolcano = new THREE.Color(0xff9f54);
  const cRuneFlash = new THREE.Color(0xfffbe6);

  // Grounding helper: samples terrain at center + 4 rim points and returns the lowest
  // height so rocks, trees, and props on slopes NEVER float with an exposed underside!
  const sampleGroundedY = (x: number, z: number, sampleRadius: number): number => {
    const c = getTerrainHeight(x, z);
    if (sampleRadius <= 0.05) return c;
    return Math.min(
      c,
      getTerrainHeight(x + sampleRadius, z),
      getTerrainHeight(x - sampleRadius, z),
      getTerrainHeight(x, z + sampleRadius),
      getTerrainHeight(x, z - sampleRadius),
    );
  };

  // =========================================================================
  // 4. PRIORITY 3: TALLER (1.8–2x) CURVED JUNGLE TREES + HANGING VINES
  //    Strictly placed along cliff rims, terrace edges & trail borders via
  //    PlacementRegistry, with airy high canopies and solid trunk colliders!
  // =========================================================================
  interface TreePlacement {
    x: number;
    y: number;
    z: number;
    scale: number;
    scaleY: number;
    rotY: number;
    tint: number;
    kind: 'oak' | 'autumn' | 'pine';
  }

  const broadleafPlacements: TreePlacement[] = [];
  const pinePlacements: TreePlacement[] = [];
  const maxPineTarget = Math.max(18, Math.round(treeCount * 0.22));
  const maxBroadleafTarget = Math.max(1, treeCount - maxPineTarget);

  for (let i = 0; i < 8500 && broadleafPlacements.length + pinePlacements.length < treeCount; i++) {
    const a = rand() * Math.PI * 2;
    const r = 18 + Math.sqrt(rand()) * 88;
    const tx = Math.cos(a) * r;
    const tz = islandCenterZ + Math.sin(a) * r;
    const ty = getTerrainHeight(tx, tz);
    if (ty < 2.6 || ty > 28.5 || isInObstacleKeepOut(tx, tz, 1.0)) {
      continue;
    }

    const slopeDeg = getSlopeDegrees(tx, tz);
    if (slopeDeg > 36) continue;

    // FRAMING-ONLY RULE: trees ONLY frame cliff edges, terrace drop-offs, or trail shoulders!
    const rimDelta = Math.max(
      Math.abs(getTerrainHeight(tx + 4.5, tz) - ty),
      Math.abs(getTerrainHeight(tx - 4.5, tz) - ty),
      Math.abs(getTerrainHeight(tx, tz + 4.5) - ty),
      Math.abs(getTerrainHeight(tx, tz - 4.5) - ty),
    );
    const pm = getPathMask(tx, tz);
    const framesTrail = pm >= 0.01 && pm <= 0.24;
    const framesCliffOrTerrace = rimDelta >= 2.0 || slopeDeg >= 10.5;
    const framesAmphitheater = Math.abs(Math.hypot(tx - caveCenterX, tz - caveCenterZ) - 24.5) < 4.5;
    if (!framesTrail && !framesCliffOrTerrace && !framesAmphitheater) {
      continue;
    }

    const inCanyonOrHigh = (tx < -22 && tz < -10) || ty > 20.0;
    const wantsPine =
      pinePlacements.length < maxPineTarget &&
      ((inCanyonOrHigh && rand() < 0.72) || (!inCanyonOrHigh && ty > 15.0 && rand() < 0.2));

    const sc = wantsPine ? 0.9 + rand() * 0.65 : 0.88 + rand() * 0.42;
    const spacingR = wantsPine ? 2.15 * sc : 2.55 * sc;
    const trunkColR = wantsPine ? Math.max(0.38, 0.44 * sc) : Math.max(0.46, 0.56 * sc);
    const groundedY = sampleGroundedY(tx, tz, 0.55 * sc) - 0.34;

    if (
      !placement.tryRegisterCircle(
        {
          id: `tree_${broadleafPlacements.length + pinePlacements.length}`,
          layer: 'tall_trees',
          priority: PLACEMENT_PRIORITY.tall_trees,
          x: tx,
          z: tz,
          radius: spacingR,
          collider: {
            minY: groundedY - 0.4,
            maxY: groundedY + (wantsPine ? 5.6 : 7.8) * sc,
            radius: trunkColR,
          },
        },
        0.35,
      )
    ) {
      continue;
    }

    if (wantsPine) {
      pinePlacements.push({
        x: tx,
        y: groundedY,
        z: tz,
        scale: sc,
        scaleY: 1.0 + rand() * 0.18,
        rotY: rand() * Math.PI * 2,
        tint: rand(),
        kind: 'pine',
      });
    } else if (broadleafPlacements.length < maxBroadleafTarget) {
      const groveNoise = valueNoise2D(tx * 0.045 + 5.7, tz * 0.045 - 3.9);
      const isAutumn = rand() < (groveNoise > 0.56 ? 0.42 : 0.14);
      broadleafPlacements.push({
        x: tx,
        y: groundedY,
        z: tz,
        scale: sc,
        scaleY: isAutumn ? 0.96 + rand() * 0.16 : 0.94 + rand() * 0.18,
        rotY: rand() * Math.PI * 2,
        tint: rand(),
        kind: isAutumn ? 'autumn' : 'oak',
      });
    }
  }

  const oakTrunkGeo = trackGeo(createGnarledOakTrunkGeometry());
  const oakCanopyGeo = trackGeo(createBillowingCanopyGeometry());

  const oakTrunkMat = trackMat(
    new THREE.MeshToonMaterial({
      color: 0x7c563a,
      vertexColors: true,
      gradientMap: toonGrad,
    }),
  );
  const oakCanopyMat = trackMat(
    new THREE.MeshToonMaterial({
      color: 0xffffff,
      vertexColors: true,
      gradientMap: toonGrad,
    }),
  );
  applyFoliageWindAndRimShader(oakCanopyMat, shaderTime, 0.22, 0xffe99e, 0.26);

  const oakTrunksInst = new THREE.InstancedMesh(
    oakTrunkGeo,
    oakTrunkMat,
    Math.max(1, broadleafPlacements.length),
  );
  const oakCanopiesInst = new THREE.InstancedMesh(
    oakCanopyGeo,
    oakCanopyMat,
    Math.max(1, broadleafPlacements.length),
  );
  oakTrunksInst.count = broadleafPlacements.length;
  oakCanopiesInst.count = broadleafPlacements.length;
  oakTrunksInst.castShadow = castShadows;
  oakTrunksInst.receiveShadow = true;
  oakCanopiesInst.castShadow = castShadows;
  oakCanopiesInst.receiveShadow = true;

  const cOakDeep = new THREE.Color(0x367d3c);
  const cOakMid = new THREE.Color(0x4f9f44);
  const cOakSun = new THREE.Color(0x78be4e);
  const cAutumnOchre = new THREE.Color(0xe69432);
  const cAutumnBurnt = new THREE.Color(0xd96d24);
  const cAutumnGold = new THREE.Color(0xf0bc3e);
  const cBarkWarm = new THREE.Color(0xffffff);
  const cBarkDark = new THREE.Color(0xd8cbc0);

  // Collect hanging vine anchor transforms descending from upper tree boughs & rock arches!
  interface VinePlacement {
    x: number;
    y: number;
    z: number;
    scaleXZ: number;
    scaleY: number;
    rotY: number;
    colorHex: number;
  }
  const vinePlacements: VinePlacement[] = [];
  const vinePalette = [0x3d8a3f, 0x4ca645, 0x62b84f, 0x2f7539];
  const boughVineOffsets: ReadonlyArray<[number, number, number]> = [
    [1.75, 7.65, 0.72],
    [-1.62, 7.85, 0.92],
    [-0.32, 7.55, -1.68],
    [0.92, 8.15, -1.22],
  ];

  for (let idx = 0; idx < broadleafPlacements.length; idx++) {
    const p = broadleafPlacements[idx];
    const totalSy = p.scale * p.scaleY;
    dummy.position.set(p.x, p.y, p.z);
    dummy.rotation.set(0, p.rotY, 0);
    dummy.scale.set(p.scale, totalSy, p.scale);
    dummy.updateMatrix();
    oakTrunksInst.setMatrixAt(idx, dummy.matrix);
    oakCanopiesInst.setMatrixAt(idx, dummy.matrix);
    oakTrunksInst.setColorAt(idx, instColor.copy(cBarkWarm).lerp(cBarkDark, p.tint * 0.6));

    if (p.kind === 'autumn') {
      if (p.tint < 0.36) {
        instColor.copy(cAutumnBurnt).lerp(cAutumnOchre, p.tint / 0.36);
      } else {
        instColor.copy(cAutumnOchre).lerp(cAutumnGold, (p.tint - 0.36) / 0.64);
      }
      oakCanopiesInst.setColorAt(idx, instColor);
    } else {
      if (p.tint < 0.5) {
        instColor.copy(cOakDeep).lerp(cOakMid, p.tint * 2);
      } else {
        instColor.copy(cOakMid).lerp(cOakSun, (p.tint - 0.5) * 2);
      }
      oakCanopiesInst.setColorAt(idx, instColor);
    }

    // Hang lush swaying jungle vines from ~65% of broadleaf trees (keep golden autumn trees airy)
    const maxVinesPerTree = p.kind === 'autumn' ? 1 : 2 + (idx % 2);
    const cosY = Math.cos(p.rotY);
    const sinY = Math.sin(p.rotY);
    for (let v = 0; v < maxVinesPerTree && vinePlacements.length < 440; v++) {
      const [ox, oy, oz] = boughVineOffsets[(idx + v) % boughVineOffsets.length];
      const wx = p.x + (ox * cosY + oz * sinY) * p.scale;
      const wz = p.z + (-ox * sinY + oz * cosY) * p.scale;
      const wy = p.y + oy * totalSy;
      const vLen = 0.68 + rand() * 0.62;
      vinePlacements.push({
        x: wx,
        y: wy,
        z: wz,
        scaleXZ: 0.78 + rand() * 0.48,
        scaleY: vLen,
        rotY: rand() * Math.PI * 2,
        colorHex: vinePalette[(idx + v) % vinePalette.length],
      });
    }
  }
  oakTrunksInst.instanceMatrix.needsUpdate = true;
  oakCanopiesInst.instanceMatrix.needsUpdate = true;
  if (oakTrunksInst.instanceColor) oakTrunksInst.instanceColor.needsUpdate = true;
  if (oakCanopiesInst.instanceColor) oakCanopiesInst.instanceColor.needsUpdate = true;
  oakTrunksInst.computeBoundingSphere();
  oakCanopiesInst.computeBoundingSphere();
  group.add(oakTrunksInst, oakCanopiesInst);

  // Also drape vines across Ch2 grotto arch, waterfall rock clefts, and Ch3 amphitheater back arches!
  for (const va of archVineAnchors) {
    vinePlacements.push({
      x: va.x,
      y: va.y,
      z: va.z,
      scaleXZ: va.scaleXZ,
      scaleY: va.scaleY,
      rotY: va.rotY,
      colorHex: vinePalette[Math.floor(rand() * vinePalette.length)],
    });
  }

  const vineGeo = trackGeo(createHangingVineClusterGeometry());
  const vineMat = trackMat(
    new THREE.MeshToonMaterial({
      color: 0xffffff,
      vertexColors: true,
      gradientMap: toonGrad,
      side: THREE.DoubleSide,
    }),
  );
  applyVineWindShader(vineMat, shaderTime, 0.24, {
    mode: 'hanging',
    length: 4.5,
    rimStrength: 0.22,
    rimColorHex: 0xaef594,
  });
  const placedVineCount = vinePlacements.length;
  const vinesInst = new THREE.InstancedMesh(vineGeo, vineMat, Math.max(1, placedVineCount));
  vinesInst.count = placedVineCount;
  vinesInst.castShadow = false;
  vinesInst.receiveShadow = true;
  for (let i = 0; i < placedVineCount; i++) {
    const v = vinePlacements[i];
    dummy.position.set(v.x, v.y, v.z);
    dummy.rotation.set(0, v.rotY, 0);
    dummy.scale.set(v.scaleXZ, v.scaleY, v.scaleXZ);
    dummy.updateMatrix();
    vinesInst.setMatrixAt(i, dummy.matrix);
    vinesInst.setColorAt(i, instColor.setHex(v.colorHex));
  }
  vinesInst.instanceMatrix.needsUpdate = true;
  if (vinesInst.instanceColor) vinesInst.instanceColor.needsUpdate = true;
  vinesInst.computeBoundingSphere();
  group.add(vinesInst);

  // 4B. Taller Coastal & Canyon Pines
  const applyCanopyVertexAo = (
    geo: THREE.BufferGeometry,
    minY: number,
    maxY: number,
    bottomDarkness: number,
    topHighlight: number,
  ): void => {
    const pos = geo.attributes.position;
    const vColors = new Float32Array(pos.count * 3);
    const span = Math.max(0.001, maxY - minY);
    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i);
      const vy = pos.getY(i);
      const vz = pos.getZ(i);
      const t = THREE.MathUtils.clamp((vy - minY) / span, 0, 1);
      if (t < 0.45) {
        const ang = Math.atan2(vz, vx);
        const swell = 1 + Math.sin(ang * 4 + vy) * 0.08 * (1 - t);
        pos.setX(i, vx * swell);
        pos.setZ(i, vz * swell);
      }
      const shade = bottomDarkness + (topHighlight - bottomDarkness) * Math.pow(t, 0.85);
      vColors[i * 3] = shade * (0.88 + t * 0.14);
      vColors[i * 3 + 1] = shade * (0.96 + t * 0.08);
      vColors[i * 3 + 2] = shade * (1.06 - t * 0.12);
    }
    geo.computeVertexNormals();
    geo.setAttribute('color', new THREE.BufferAttribute(vColors, 3));
  };

  // ~1.65x taller pine trunk so lower canopy starts high above sightline (~5.2m)
  const pineTrunkGeo = trackGeo(new THREE.CylinderGeometry(0.24, 0.54, 5.8, 7));
  pineTrunkGeo.translate(0, 2.9, 0);

  const pineTierLow = new THREE.ConeGeometry(2.35, 3.85, 8, 2);
  pineTierLow.translate(0, 6.4, 0);
  applyCanopyVertexAo(pineTierLow, 4.4, 8.35, 0.54, 1.04);

  const pineTierMid = new THREE.ConeGeometry(1.85, 3.45, 8, 2);
  pineTierMid.translate(0, 8.45, 0);
  applyCanopyVertexAo(pineTierMid, 6.7, 10.2, 0.62, 1.08);

  const pineTierHigh = new THREE.ConeGeometry(1.28, 3.05, 8, 2);
  pineTierHigh.translate(0, 10.45, 0);
  applyCanopyVertexAo(pineTierHigh, 8.9, 12.0, 0.72, 1.15);

  const pineCanopyGeo = trackGeo(mergeStylizedGeometries([pineTierLow, pineTierMid, pineTierHigh], false));
  const pineTrunkMat = trackMat(
    new THREE.MeshToonMaterial({
      color: 0x62432e,
      gradientMap: toonGrad,
    }),
  );
  const pineCanopyMat = trackMat(
    new THREE.MeshToonMaterial({
      color: 0xffffff,
      vertexColors: true,
      gradientMap: toonGrad,
    }),
  );
  applyFoliageWindAndRimShader(pineCanopyMat, shaderTime, 0.2, 0xcff5a6, 0.24);

  const pineTrunksInst = new THREE.InstancedMesh(
    pineTrunkGeo,
    pineTrunkMat,
    Math.max(1, pinePlacements.length),
  );
  const pineCanopiesInst = new THREE.InstancedMesh(
    pineCanopyGeo,
    pineCanopyMat,
    Math.max(1, pinePlacements.length),
  );
  pineTrunksInst.count = pinePlacements.length;
  pineCanopiesInst.count = pinePlacements.length;
  pineTrunksInst.castShadow = castShadows;
  pineTrunksInst.receiveShadow = true;
  pineCanopiesInst.castShadow = castShadows;
  pineCanopiesInst.receiveShadow = true;

  const cPineDeep = new THREE.Color(0x286344);
  const cPineMid = new THREE.Color(0x3a8252);
  const cPineBright = new THREE.Color(0x529c5c);

  for (let idx = 0; idx < pinePlacements.length; idx++) {
    const p = pinePlacements[idx];
    dummy.position.set(p.x, p.y, p.z);
    dummy.rotation.set(0, p.rotY, 0);
    dummy.scale.set(p.scale, p.scale * p.scaleY, p.scale);
    dummy.updateMatrix();
    pineTrunksInst.setMatrixAt(idx, dummy.matrix);
    pineCanopiesInst.setMatrixAt(idx, dummy.matrix);
    instColor.copy(cPineDeep).lerp(p.tint > 0.5 ? cPineBright : cPineMid, p.tint);
    pineCanopiesInst.setColorAt(idx, instColor);
  }
  pineTrunksInst.instanceMatrix.needsUpdate = true;
  pineCanopiesInst.instanceMatrix.needsUpdate = true;
  if (pineCanopiesInst.instanceColor) pineCanopiesInst.instanceColor.needsUpdate = true;
  pineTrunksInst.computeBoundingSphere();
  pineCanopiesInst.computeBoundingSphere();
  group.add(pineTrunksInst, pineCanopiesInst);

  // 4C. STRICT Chapter 4-ONLY Volcanic Charred Trees (NEVER leak into Hub/Ch1/Ch2/Ch3!)
  const volcanicTreeGeos = createVolcanicTreeGeometries();
  const volcanicTrunkGeo = trackGeo(volcanicTreeGeos.trunkGeo);
  const volcanicEmberGeo = trackGeo(volcanicTreeGeos.emberTuftsGeo);

  const volcanicTrunkMat = trackMat(
    new THREE.MeshToonMaterial({
      color: 0x2e2426,
      vertexColors: true,
      gradientMap: toonGrad,
    }),
  );
  const volcanicEmberMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xff7326,
      emissive: 0xe64500,
      emissiveIntensity: 1.05,
      roughness: 0.5,
      metalness: 0.05,
    }),
  );
  applyFoliageWindAndRimShader(volcanicEmberMat, shaderTime, 0.08, 0xffa042, 0.28);

  interface VolcanicTreeNode {
    x: number;
    y: number;
    z: number;
    scale: number;
    rotY: number;
    tiltX: number;
    tiltZ: number;
    tint: number;
  }
  const volcanicTrees: VolcanicTreeNode[] = [];
  for (let i = 0; i < 2400 && volcanicTrees.length < 16; i++) {
    const a = rand() * Math.PI * 2;
    const r = 8.0 + rand() * 26.5;
    const vx = Math.cos(a) * r;
    const vz = -6 + Math.sin(a) * r;
    if (vz >= 42 || Math.hypot(vx, vz + 6) >= 35) continue;
    // Keep clear of Ch4 central ascent stairs & NE Frog Shrine pocket (pools/beacon/totem checked by PlacementRegistry)
    if (Math.abs(vx) < 7.5 && vz > -21 && vz < 46) continue;
    if (Math.hypot(vx - 35.5, vz - 6.5) < 14.5) continue;
    const vy = getTerrainHeight(vx, vz);
    if (vy < 14.0 || vy > 68.5) continue;
    if (getSlopeDegrees(vx, vz) >= 30) continue;

    const sc = 0.85 + rand() * 0.52;
    const groundedY = sampleGroundedY(vx, vz, 0.5 * sc) - 0.24;
    if (
      !placement.tryRegisterCircle(
        {
          id: `vtree_${volcanicTrees.length}`,
          layer: 'tall_trees',
          priority: PLACEMENT_PRIORITY.tall_trees,
          x: vx,
          z: vz,
          radius: 1.8 * sc,
          collider: {
            minY: groundedY - 0.4,
            maxY: groundedY + 5.2 * sc,
            radius: 0.46 * sc,
          },
        },
        0.35,
      )
    ) {
      continue;
    }

    volcanicTrees.push({
      x: vx,
      y: groundedY,
      z: vz,
      scale: sc,
      rotY: rand() * Math.PI * 2,
      tiltX: (rand() - 0.5) * 0.12,
      tiltZ: (rand() - 0.5) * 0.12,
      tint: rand(),
    });
  }

  const volcanicTrunksInst = new THREE.InstancedMesh(
    volcanicTrunkGeo,
    volcanicTrunkMat,
    Math.max(1, volcanicTrees.length),
  );
  const volcanicEmbersInst = new THREE.InstancedMesh(
    volcanicEmberGeo,
    volcanicEmberMat,
    Math.max(1, volcanicTrees.length),
  );
  volcanicTrunksInst.count = volcanicTrees.length;
  volcanicEmbersInst.count = volcanicTrees.length;
  volcanicTrunksInst.castShadow = castShadows;
  volcanicTrunksInst.receiveShadow = true;

  const cEmberHot = new THREE.Color(0xff9238);
  const cEmberDeep = new THREE.Color(0xd94216);
  for (let i = 0; i < volcanicTrees.length; i++) {
    const vt = volcanicTrees[i];
    dummy.position.set(vt.x, vt.y, vt.z);
    dummy.rotation.set(vt.tiltX, vt.rotY, vt.tiltZ);
    dummy.scale.setScalar(vt.scale);
    dummy.updateMatrix();
    volcanicTrunksInst.setMatrixAt(i, dummy.matrix);
    volcanicEmbersInst.setMatrixAt(i, dummy.matrix);
    volcanicEmbersInst.setColorAt(i, instColor.copy(cEmberDeep).lerp(cEmberHot, vt.tint));
  }
  volcanicTrunksInst.instanceMatrix.needsUpdate = true;
  volcanicEmbersInst.instanceMatrix.needsUpdate = true;
  if (volcanicEmbersInst.instanceColor) volcanicEmbersInst.instanceColor.needsUpdate = true;
  volcanicTrunksInst.computeBoundingSphere();
  volcanicEmbersInst.computeBoundingSphere();
  group.add(volcanicTrunksInst, volcanicEmbersInst);

  // =========================================================================
  // 5. PRIORITY 4: GROUNDED BIOME ROCKS, SEA STACKS, CRYSTALS & CH4 BASALT
  // =========================================================================
  const mossyRockGeo = trackGeo(createBoulderGeometry(true));
  const seaRockGeo = trackGeo(createBoulderGeometry(false));
  const rockMat = trackMat(
    new THREE.MeshToonMaterial({
      color: 0xffffff,
      vertexColors: true,
      gradientMap: toonGrad,
    }),
  );

  // 5A. Mossy Diorama Boulders framing cliff bases & terraces (125)
  const forestRocksInst = new THREE.InstancedMesh(mossyRockGeo, rockMat, 125);
  forestRocksInst.castShadow = castShadows;
  forestRocksInst.receiveShadow = true;
  const cMossRockLight = new THREE.Color(0xffffff);
  const cMossRockWarm = new THREE.Color(0xe6e8de);

  let placedForestRocks = 0;
  for (let i = 0; i < 1600 && placedForestRocks < 125; i++) {
    const a = rand() * Math.PI * 2;
    const r = 18 + rand() * 88;
    const rx = Math.cos(a) * r;
    const rz = islandCenterZ + Math.sin(a) * r;
    if (isInObstacleKeepOut(rx, rz, 0.6)) continue;
    if (Math.hypot(rx, rz + 6) < 40) continue;
    const ry = getTerrainHeight(rx, rz);
    if (ry < 1.8 || ry > 27.5) continue;
    if (getSlopeDegrees(rx, rz) > 34) continue;
    const sc = 1.0 + rand() * 1.95;
    const groundedY = sampleGroundedY(rx, rz, sc * 0.55) - Math.max(0.16, sc * 0.28);

    if (
      !placement.tryRegisterCircle(
        {
          id: `frock_${placedForestRocks}`,
          layer: 'statues_rocks',
          priority: PLACEMENT_PRIORITY.statues_rocks,
          x: rx,
          z: rz,
          radius: sc * 0.92,
          collider:
            sc >= 1.15
              ? {
                  minY: groundedY - 0.3,
                  maxY: groundedY + sc * 1.1,
                  radius: sc * 0.72,
                }
              : undefined,
        },
        0.35,
      )
    ) {
      continue;
    }

    dummy.position.set(rx, groundedY + sc * 0.14, rz);
    dummy.rotation.set((rand() - 0.5) * 0.22, rand() * Math.PI * 2, (rand() - 0.5) * 0.22);
    dummy.scale.set(sc * (0.85 + rand() * 0.35), sc * (0.68 + rand() * 0.22), sc * (0.85 + rand() * 0.35));
    dummy.updateMatrix();
    forestRocksInst.setMatrixAt(placedForestRocks, dummy.matrix);
    forestRocksInst.setColorAt(placedForestRocks, instColor.copy(cMossRockLight).lerp(cMossRockWarm, rand()));
    placedForestRocks++;
  }
  forestRocksInst.count = placedForestRocks;
  forestRocksInst.instanceMatrix.needsUpdate = true;
  if (forestRocksInst.instanceColor) forestRocksInst.instanceColor.needsUpdate = true;
  forestRocksInst.computeBoundingSphere();
  group.add(forestRocksInst);

  // 5B. Coastal Sea Rocks framing the compact turquoise bays (48 stacks)
  const seaRocksInst = new THREE.InstancedMesh(seaRockGeo, rockMat, 48);
  seaRocksInst.castShadow = castShadows;
  seaRocksInst.receiveShadow = true;
  const cSeaRockLight = new THREE.Color(0xd2d8d6);
  const cSeaRockDark = new THREE.Color(0x9ca6a8);
  for (let i = 0; i < 48; i++) {
    const a = (i / 48) * Math.PI * 2 + (rand() - 0.5) * 0.14;
    const r = 104 + rand() * 26;
    const rx = Math.cos(a) * r;
    const rz = islandCenterZ + Math.sin(a) * r;
    const sc = 2.6 + rand() * 4.4;
    dummy.position.set(rx, -0.4, rz);
    dummy.rotation.set((rand() - 0.5) * 0.6, rand() * Math.PI * 2, (rand() - 0.5) * 0.6);
    dummy.scale.set(sc * (0.8 + rand() * 0.45), sc * 1.25, sc * (0.8 + rand() * 0.45));
    dummy.updateMatrix();
    seaRocksInst.setMatrixAt(i, dummy.matrix);
    seaRocksInst.setColorAt(i, instColor.copy(cSeaRockLight).lerp(cSeaRockDark, rand()));
  }
  seaRocksInst.instanceMatrix.needsUpdate = true;
  if (seaRocksInst.instanceColor) seaRocksInst.instanceColor.needsUpdate = true;
  seaRocksInst.computeBoundingSphere();
  group.add(seaRocksInst);

  // 5C. Chapter 3 Crystal Cave Rocks framing the Amphitheater cliffs & outer entrance (~18)
  const crystalSpikeGeo = trackGeo(createCrystalSpikeClusterGeometry());
  const crystalRockMat = trackMat(
    new THREE.MeshToonMaterial({
      color: 0x3b5061,
      gradientMap: toonGrad,
    }),
  );
  const crystalSpikeMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x6cf7ea,
      vertexColors: true,
      emissive: 0x16c2bc,
      emissiveIntensity: 1.25,
      roughness: 0.18,
      metalness: 0.16,
    }),
  );

  interface SpecialRockNode {
    x: number;
    y: number;
    z: number;
    sx: number;
    sy: number;
    sz: number;
    rotY: number;
    tiltX: number;
    tiltZ: number;
  }
  const crystalRocks: SpecialRockNode[] = [];
  for (let i = 0; i < 650 && crystalRocks.length < 18; i++) {
    let cx = 0;
    let cz = 0;
    if (crystalRocks.length < 6) {
      const side = crystalRocks.length % 2 === 0 ? 1 : -1;
      cx = 49 + rand() * 8;
      cz = 47 + side * (7.5 + rand() * 3.8);
    } else {
      const a = rand() * Math.PI * 2;
      const r = 21.2 + rand() * 6.5;
      cx = caveCenterX + Math.cos(a) * r;
      cz = caveCenterZ + Math.sin(a) * r;
    }
    if (isInObstacleKeepOut(cx, cz, 0.4)) continue;
    const cy = getTerrainHeight(cx, cz);
    if (cy < 4.0) continue;
    if (getSlopeDegrees(cx, cz) > 34) continue;
    const sc = 1.05 + rand() * 1.1;
    const groundedY = sampleGroundedY(cx, cz, sc * 0.5) - Math.max(0.18, sc * 0.28);

    if (
      !placement.tryRegisterCircle(
        {
          id: `crock_${crystalRocks.length}`,
          layer: 'statues_rocks',
          priority: PLACEMENT_PRIORITY.statues_rocks,
          x: cx,
          z: cz,
          radius: sc * 0.9,
          collider: {
            minY: groundedY - 0.3,
            maxY: groundedY + sc * 1.3,
            radius: sc * 0.72,
          },
        },
        0.3,
      )
    ) {
      continue;
    }

    crystalRocks.push({
      x: cx,
      y: groundedY + sc * 0.14,
      z: cz,
      sx: sc * (0.9 + rand() * 0.35),
      sy: sc * (0.76 + rand() * 0.25),
      sz: sc * (0.9 + rand() * 0.35),
      rotY: rand() * Math.PI * 2,
      tiltX: (rand() - 0.5) * 0.18,
      tiltZ: (rand() - 0.5) * 0.18,
    });
  }

  const crystalRockBaseInst = new THREE.InstancedMesh(
    seaRockGeo,
    crystalRockMat,
    Math.max(1, crystalRocks.length),
  );
  const crystalSpikesInst = new THREE.InstancedMesh(
    crystalSpikeGeo,
    crystalSpikeMat,
    Math.max(1, crystalRocks.length),
  );
  crystalRockBaseInst.count = crystalRocks.length;
  crystalSpikesInst.count = crystalRocks.length;
  crystalRockBaseInst.castShadow = castShadows;
  crystalRockBaseInst.receiveShadow = true;

  for (let i = 0; i < crystalRocks.length; i++) {
    const cr = crystalRocks[i];
    dummy.position.set(cr.x, cr.y, cr.z);
    dummy.rotation.set(cr.tiltX, cr.rotY, cr.tiltZ);
    dummy.scale.set(cr.sx, cr.sy, cr.sz);
    dummy.updateMatrix();
    crystalRockBaseInst.setMatrixAt(i, dummy.matrix);
    crystalSpikesInst.setMatrixAt(i, dummy.matrix);
  }
  crystalRockBaseInst.instanceMatrix.needsUpdate = true;
  crystalSpikesInst.instanceMatrix.needsUpdate = true;
  crystalRockBaseInst.computeBoundingSphere();
  crystalSpikesInst.computeBoundingSphere();
  group.add(crystalRockBaseInst, crystalSpikesInst);

  // 5D. STRICT Chapter 4-ONLY Magma-Cracked Volcanic Basalt Rocks (fixes floating rock!)
  const magmaSeamGeo = trackGeo(createMagmaSeamGeometry());
  const basaltRockMat = trackMat(
    new THREE.MeshToonMaterial({
      color: 0x352b2e,
      gradientMap: toonGrad,
    }),
  );
  const basaltMagmaMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xff6e24,
      emissive: 0xf04800,
      emissiveIntensity: 1.5,
      roughness: 0.32,
      metalness: 0.05,
    }),
  );

  const basaltRocks: SpecialRockNode[] = [];
  for (let i = 0; i < 2400 && basaltRocks.length < 20; i++) {
    const a = rand() * Math.PI * 2;
    const r = 6.5 + rand() * 28.0;
    const bx = Math.cos(a) * r;
    const bz = -6 + Math.sin(a) * r;
    // STRICT Ch4 interior gate: NEVER spawn over Hub, Ch1, Ch2, or Ch3 meadows!
    if (bz >= 42 || Math.hypot(bx, bz + 6) >= 35) continue;
    // Keep clear of Ch4 central ascent stairs & NE Frog Shrine pocket (pools/beacon/totem checked by PlacementRegistry)
    if (Math.abs(bx) < 6.0 && bz > -20 && bz < 46) continue;
    if (Math.hypot(bx - 35.5, bz - 6.5) < 14.5) continue;
    const by = getTerrainHeight(bx, bz);
    if (by < 14.0 || by > 68.5) continue;
    if (getSlopeDegrees(bx, bz) >= 30) continue;

    const sc = 1.1 + rand() * 1.3;
    const groundedY = sampleGroundedY(bx, bz, sc * 0.58) - Math.max(0.22, sc * 0.36);

    if (
      !placement.tryRegisterCircle(
        {
          id: `brock_${basaltRocks.length}`,
          layer: 'statues_rocks',
          priority: PLACEMENT_PRIORITY.statues_rocks,
          x: bx,
          z: bz,
          radius: sc * 0.92,
          collider: {
            minY: groundedY - 0.35,
            maxY: groundedY + sc * 1.15,
            radius: sc * 0.72,
          },
        },
        0.35,
      )
    ) {
      continue;
    }

    basaltRocks.push({
      x: bx,
      y: groundedY + sc * 0.12,
      z: bz,
      sx: sc * (0.9 + rand() * 0.35),
      sy: sc * (0.72 + rand() * 0.24),
      sz: sc * (0.9 + rand() * 0.35),
      rotY: rand() * Math.PI * 2,
      tiltX: (rand() - 0.5) * 0.18,
      tiltZ: (rand() - 0.5) * 0.18,
    });
  }

  const basaltRockInst = new THREE.InstancedMesh(
    seaRockGeo,
    basaltRockMat,
    Math.max(1, basaltRocks.length),
  );
  const basaltMagmaInst = new THREE.InstancedMesh(
    magmaSeamGeo,
    basaltMagmaMat,
    Math.max(1, basaltRocks.length),
  );
  basaltRockInst.count = basaltRocks.length;
  basaltMagmaInst.count = basaltRocks.length;
  basaltRockInst.castShadow = castShadows;
  basaltRockInst.receiveShadow = true;

  for (let i = 0; i < basaltRocks.length; i++) {
    const br = basaltRocks[i];
    dummy.position.set(br.x, br.y, br.z);
    dummy.rotation.set(br.tiltX, br.rotY, br.tiltZ);
    dummy.scale.set(br.sx, br.sy, br.sz);
    dummy.updateMatrix();
    basaltRockInst.setMatrixAt(i, dummy.matrix);
    basaltMagmaInst.setMatrixAt(i, dummy.matrix);
  }
  basaltRockInst.instanceMatrix.needsUpdate = true;
  basaltMagmaInst.instanceMatrix.needsUpdate = true;
  basaltRockInst.computeBoundingSphere();
  basaltMagmaInst.computeBoundingSphere();
  group.add(basaltRockInst, basaltMagmaInst);

  // =========================================================================
  // 6. PRIORITY 5: RICH INSTANCED JUNGLE FLORA (ALL PLACEMENT-CHECKED!)
  //    (a) Broad tropical giant leaves, (b) Multi-frond ferns,
  //    (c) Rounded flowering shrubs, (d) Tropical wildflowers, (e) Grass tufts
  // =========================================================================
  interface FloraNode {
    x: number;
    y: number;
    z: number;
    scale: number;
    rotY: number;
    colorHex: number;
  }

  // 6A. Broad Tropical Giant Jungle Leaves (fanning fronds near trunks, rivers & ponds!)
  const giantLeafPalette = [0x3c8f42, 0x4ca64a, 0x2f7d40, 0x62b44e];
  const giantLeaves: FloraNode[] = [];

  const tryPlaceGiantLeaf = (lx: number, lz: number, sc: number): boolean => {
    const ly = getTerrainHeight(lx, lz);
    if (ly < 2.2 || ly > 27.5 || getTerrainNormalTuple(lx, lz)[1] < 0.85 || isInFloraKeepOut(lx, lz)) {
      return false;
    }
    if (
      !placement.tryRegisterCircle(
        {
          id: `gleaf_${giantLeaves.length}`,
          layer: 'flora',
          priority: PLACEMENT_PRIORITY.flora,
          x: lx,
          z: lz,
          radius: 0.78 * sc,
        },
        0.16,
      )
    ) {
      return false;
    }
    giantLeaves.push({
      x: lx,
      y: ly - 0.1,
      z: lz,
      scale: sc,
      rotY: rand() * Math.PI * 2,
      colorHex: giantLeafPalette[Math.floor(rand() * giantLeafPalette.length)],
    });
    return true;
  };

  // Ring around tall jungle trees & pond banks first for lush diorama storytelling
  for (let i = 0; i < broadleafPlacements.length && giantLeaves.length < 150; i++) {
    const t = broadleafPlacements[i];
    const ang = rand() * Math.PI * 2;
    const dist = 1.65 + rand() * 1.4;
    tryPlaceGiantLeaf(t.x + Math.cos(ang) * dist, t.z + Math.sin(ang) * dist, 0.85 + rand() * 0.65);
  }
  for (let i = 0; i < WATER_POOLS.length && giantLeaves.length < 210; i++) {
    const wp = WATER_POOLS[i];
    if (wp.id === 'volcano_cold_pool') continue;
    for (let k = 0; k < 10 && giantLeaves.length < 210; k++) {
      const ang = (k / 10) * Math.PI * 2 + (rand() - 0.5) * 0.4;
      const rx = wp.x + Math.cos(ang) * (wp.radiusX + 1.9 + rand() * 1.5);
      const rz = wp.z + Math.sin(ang) * (wp.radiusZ + 1.9 + rand() * 1.5);
      tryPlaceGiantLeaf(rx, rz, 0.9 + rand() * 0.72);
    }
  }
  for (let i = 0; i < 900 && giantLeaves.length < 250; i++) {
    const a = rand() * Math.PI * 2;
    const r = 16 + Math.sqrt(rand()) * 86;
    tryPlaceGiantLeaf(Math.cos(a) * r, islandCenterZ + Math.sin(a) * r, 0.82 + rand() * 0.68);
  }

  const giantLeafGeo = trackGeo(createGiantJungleLeafGeometry());
  const giantLeafMat = trackMat(
    new THREE.MeshToonMaterial({
      color: 0xffffff,
      vertexColors: true,
      gradientMap: toonGrad,
      side: THREE.DoubleSide,
    }),
  );
  applyFoliageWindAndRimShader(giantLeafMat, shaderTime, 0.18, 0xd8f89a, 0.24);
  const placedGiantLeafCount = giantLeaves.length;
  const giantLeavesInst = new THREE.InstancedMesh(
    giantLeafGeo,
    giantLeafMat,
    Math.max(1, placedGiantLeafCount),
  );
  giantLeavesInst.count = placedGiantLeafCount;
  giantLeavesInst.receiveShadow = true;
  for (let i = 0; i < placedGiantLeafCount; i++) {
    const gl = giantLeaves[i];
    dummy.position.set(gl.x, gl.y, gl.z);
    dummy.rotation.set(0, gl.rotY, 0);
    dummy.scale.setScalar(gl.scale);
    dummy.updateMatrix();
    giantLeavesInst.setMatrixAt(i, dummy.matrix);
    giantLeavesInst.setColorAt(i, instColor.setHex(gl.colorHex));
  }
  giantLeavesInst.instanceMatrix.needsUpdate = true;
  if (giantLeavesInst.instanceColor) giantLeavesInst.instanceColor.needsUpdate = true;
  giantLeavesInst.computeBoundingSphere();
  group.add(giantLeavesInst);

  // 6B. Rounded Flowering Jungle Shrubs / Bushes (~150)
  const shrubPalette = [0x3b863e, 0x4b9944, 0x357845, 0x5ca64b];
  const shrubs: FloraNode[] = [];
  for (let i = 0; i < 1800 && shrubs.length < 150; i++) {
    const a = rand() * Math.PI * 2;
    const r = 14 + Math.sqrt(rand()) * 88;
    const sx = Math.cos(a) * r;
    const sz = islandCenterZ + Math.sin(a) * r;
    const sy = getTerrainHeight(sx, sz);
    if (sy < 2.2 || sy > 26.5 || getTerrainNormalTuple(sx, sz)[1] < 0.87 || isInFloraKeepOut(sx, sz)) {
      continue;
    }
    const sc = 0.78 + rand() * 0.62;
    if (
      !placement.tryRegisterCircle(
        {
          id: `shrub_${shrubs.length}`,
          layer: 'flora',
          priority: PLACEMENT_PRIORITY.flora,
          x: sx,
          z: sz,
          radius: 0.92 * sc,
        },
        0.2,
      )
    ) {
      continue;
    }
    shrubs.push({
      x: sx,
      y: sy - 0.14,
      z: sz,
      scale: sc,
      rotY: rand() * Math.PI * 2,
      colorHex: shrubPalette[Math.floor(rand() * shrubPalette.length)],
    });
  }

  const shrubGeo = trackGeo(createFloweringShrubGeometry());
  const shrubMat = trackMat(
    new THREE.MeshToonMaterial({
      color: 0xffffff,
      vertexColors: true,
      gradientMap: toonGrad,
    }),
  );
  applyFoliageWindAndRimShader(shrubMat, shaderTime, 0.12, 0xe8fca6, 0.2);
  const placedShrubCount = shrubs.length;
  const shrubsInst = new THREE.InstancedMesh(shrubGeo, shrubMat, Math.max(1, placedShrubCount));
  shrubsInst.count = placedShrubCount;
  shrubsInst.castShadow = castShadows;
  shrubsInst.receiveShadow = true;
  for (let i = 0; i < placedShrubCount; i++) {
    const sh = shrubs[i];
    dummy.position.set(sh.x, sh.y, sh.z);
    dummy.rotation.set(0, sh.rotY, 0);
    dummy.scale.setScalar(sh.scale);
    dummy.updateMatrix();
    shrubsInst.setMatrixAt(i, dummy.matrix);
    shrubsInst.setColorAt(i, instColor.setHex(sh.colorHex));
  }
  shrubsInst.instanceMatrix.needsUpdate = true;
  if (shrubsInst.instanceColor) shrubsInst.instanceColor.needsUpdate = true;
  shrubsInst.computeBoundingSphere();
  group.add(shrubsInst);

  // 6C. Bright Tropical Wildflowers (280)
  const flowerPalette = [0xffe066, 0xff7b66, 0xd1b0ff, 0xfff6dc, 0xff9ec2, 0x7beeff];
  const flowers: FloraNode[] = [];
  for (let i = 0; i < 2400 && flowers.length < 280; i++) {
    const nearHub = i < 320;
    const a = rand() * Math.PI * 2;
    const r = nearHub ? 8.0 + rand() * 24 : 16 + Math.sqrt(rand()) * 86;
    const fx = Math.cos(a) * r;
    const fz = nearHub ? 62 + HUB_SHIFT.z + Math.sin(a) * r : islandCenterZ + Math.sin(a) * r;
    const fy = getTerrainHeight(fx, fz);
    if (fy < 2.3 || fy > 26 || getTerrainNormalTuple(fx, fz)[1] < 0.88 || isInFloraKeepOut(fx, fz)) {
      continue;
    }
    const sc = 0.78 + rand() * 0.65;
    if (
      !placement.tryRegisterCircle(
        {
          id: `flower_${flowers.length}`,
          layer: 'flora',
          priority: PLACEMENT_PRIORITY.flora,
          x: fx,
          z: fz,
          radius: 0.38 * sc,
        },
        0.1,
      )
    ) {
      continue;
    }
    flowers.push({
      x: fx,
      y: fy,
      z: fz,
      scale: sc,
      rotY: rand() * Math.PI * 2,
      colorHex: flowerPalette[Math.floor(rand() * flowerPalette.length)],
    });
  }

  const stemGeo = trackGeo(new THREE.CylinderGeometry(0.045, 0.1, 0.48, 5));
  stemGeo.translate(0, 0.2, 0);
  const blossomGeo = trackGeo(createTropicalFlowerHeadGeometry());
  const stemMat = trackMat(new THREE.MeshToonMaterial({ color: 0x3b7c38, gradientMap: toonGrad }));
  const blossomMat = trackMat(new THREE.MeshToonMaterial({ color: 0xffffff, gradientMap: toonGrad }));
  applyFoliageWindAndRimShader(stemMat, shaderTime, 0.13, 0xd8f59a, 0.16);
  applyFoliageWindAndRimShader(blossomMat, shaderTime, 0.17, 0xfff6cc, 0.24);

  const placedFlowerCount = flowers.length;
  const flowerStemsInst = new THREE.InstancedMesh(stemGeo, stemMat, Math.max(1, placedFlowerCount));
  const flowerHeadsInst = new THREE.InstancedMesh(blossomGeo, blossomMat, Math.max(1, placedFlowerCount));
  flowerStemsInst.count = placedFlowerCount;
  flowerHeadsInst.count = placedFlowerCount;
  for (let i = 0; i < placedFlowerCount; i++) {
    const f = flowers[i];
    dummy.position.set(f.x, f.y - 0.08, f.z);
    dummy.rotation.set(0, f.rotY, 0);
    dummy.scale.setScalar(f.scale);
    dummy.updateMatrix();
    flowerStemsInst.setMatrixAt(i, dummy.matrix);
    flowerHeadsInst.setMatrixAt(i, dummy.matrix);
    flowerHeadsInst.setColorAt(i, instColor.setHex(f.colorHex));
  }
  flowerStemsInst.instanceMatrix.needsUpdate = true;
  flowerHeadsInst.instanceMatrix.needsUpdate = true;
  if (flowerHeadsInst.instanceColor) flowerHeadsInst.instanceColor.needsUpdate = true;
  flowerStemsInst.computeBoundingSphere();
  flowerHeadsInst.computeBoundingSphere();
  group.add(flowerStemsInst, flowerHeadsInst);

  // 6D. Multi-Frond Jungle Ferns (260)
  const ferns: FloraNode[] = [];
  for (let i = 0; i < 2400 && ferns.length < 260; i++) {
    const a = rand() * Math.PI * 2;
    const r = 14 + Math.sqrt(rand()) * 88;
    const fx = Math.cos(a) * r;
    const fz = islandCenterZ + Math.sin(a) * r;
    const fy = getTerrainHeight(fx, fz);
    if (fy < 2.2 || fy > 26 || getTerrainNormalTuple(fx, fz)[1] < 0.88 || isInFloraKeepOut(fx, fz)) {
      continue;
    }
    const sc = 0.78 + rand() * 0.72;
    if (
      !placement.tryRegisterCircle(
        {
          id: `fern_${ferns.length}`,
          layer: 'flora',
          priority: PLACEMENT_PRIORITY.flora,
          x: fx,
          z: fz,
          radius: 0.56 * sc,
        },
        0.12,
      )
    ) {
      continue;
    }
    ferns.push({
      x: fx,
      y: fy - 0.1,
      z: fz,
      scale: sc,
      rotY: rand() * Math.PI * 2,
      colorHex: rand() > 0.5 ? 0x3e8940 : 0x5ca44b,
    });
  }
  const fernGeo = trackGeo(createMultiFrondFernGeometry());
  const fernMat = trackMat(
    new THREE.MeshToonMaterial({
      color: 0xffffff,
      vertexColors: true,
      gradientMap: toonGrad,
      side: THREE.DoubleSide,
    }),
  );
  applyFoliageWindAndRimShader(fernMat, shaderTime, 0.16, 0xdcf79e, 0.22);
  const placedFernCount = ferns.length;
  const fernsInst = new THREE.InstancedMesh(fernGeo, fernMat, Math.max(1, placedFernCount));
  fernsInst.count = placedFernCount;
  for (let i = 0; i < placedFernCount; i++) {
    const f = ferns[i];
    dummy.position.set(f.x, f.y, f.z);
    dummy.rotation.set(0, f.rotY, 0);
    dummy.scale.setScalar(f.scale);
    dummy.updateMatrix();
    fernsInst.setMatrixAt(i, dummy.matrix);
    fernsInst.setColorAt(i, instColor.setHex(f.colorHex));
  }
  fernsInst.instanceMatrix.needsUpdate = true;
  if (fernsInst.instanceColor) fernsInst.instanceColor.needsUpdate = true;
  fernsInst.computeBoundingSphere();
  group.add(fernsInst);

  // =========================================================================
  // 7. AMPHITHEATER GLOWING MUSHROOMS (36 around outer stone steps)
  // =========================================================================
  const caveMushGeo = trackGeo(new THREE.SphereGeometry(0.95, 9, 6, 0, Math.PI * 2, 0, Math.PI * 0.55));
  caveMushGeo.scale(1, 0.65, 1);
  const caveMushMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x42f0d4,
      emissive: 0x17b8a2,
      emissiveIntensity: 1.05,
      roughness: 0.3,
    }),
  );
  const caveMushCount = 36;
  const caveMushInst = new THREE.InstancedMesh(caveMushGeo, caveMushMat, caveMushCount);
  for (let i = 0; i < caveMushCount; i++) {
    const a = -Math.PI * 0.88 + (i / caveMushCount) * Math.PI * 1.7;
    const r = 13.0 + (i % 3) * 1.5;
    const mx = caveCenterX + Math.cos(a) * r;
    const mz = caveCenterZ + Math.sin(a) * r;
    const my = getTerrainHeight(mx, mz);
    const sc = 0.45 + rand() * 0.95;
    dummy.position.set(mx, my + 0.62 * sc, mz);
    dummy.rotation.set((rand() - 0.5) * 0.28, rand() * 6, (rand() - 0.5) * 0.28);
    dummy.scale.setScalar(sc);
    dummy.updateMatrix();
    caveMushInst.setMatrixAt(i, dummy.matrix);
  }
  caveMushInst.instanceMatrix.needsUpdate = true;
  group.add(caveMushInst);

  // =========================================================================
  // 8. BIOME AMBIENT PARTICLES (144 luminous embers, mist, spores, fireflies)
  // =========================================================================
  const ambCount = 144;
  const ambGeo = trackGeo(new THREE.OctahedronGeometry(0.13, 0));
  const ambMat = trackMat(new THREE.MeshBasicMaterial({ color: 0xffffff }));
  const ambInst = new THREE.InstancedMesh(ambGeo, ambMat, ambCount);
  ambInst.frustumCulled = false;

  interface AmbientParticle {
    type: 'ember' | 'ash' | 'mist' | 'spore' | 'firefly';
    bx: number;
    by: number;
    bz: number;
    phase: number;
    speed: number;
  }

  const ambList: AmbientParticle[] = [];
  for (let i = 0; i < ambCount; i++) {
    let type: AmbientParticle['type'] = 'firefly';
    let bx = 0;
    let by = 10;
    let bz = 62 + HUB_SHIFT.z;
    let hex = 0xffe875;
    if (i < 38) {
      type = 'ember';
      bx = (rand() - 0.5) * 20;
      by = 52 + rand() * 20;
      bz = -14 + (rand() - 0.5) * 20;
      hex = i % 3 === 0 ? 0xffb84d : 0xff6b26;
    } else if (i < 56) {
      type = 'ash';
      bx = (rand() - 0.5) * 24;
      by = 56 + rand() * 16;
      bz = -16 + (rand() - 0.5) * 22;
      hex = 0x9e7d70;
    } else if (i < 82) {
      type = 'mist';
      bx = plungeX + (rand() - 0.5) * 14;
      by = 0.8 + rand() * 9.5;
      bz = plungeZ + (rand() - 0.5) * 14;
      hex = 0xdff8ff;
    } else if (i < 116) {
      type = 'spore';
      const ca = rand() * Math.PI * 2;
      const cr = 2.0 + rand() * 14.5;
      bx = caveCenterX + Math.cos(ca) * cr;
      by = caveFloorY + 1.4 + rand() * 7.5;
      bz = caveCenterZ + Math.sin(ca) * cr;
      hex = i % 2 === 0 ? 0x5ff7e2 : 0x9cf7ff;
    } else {
      type = 'firefly';
      bx = (rand() - 0.5) * 36;
      by = 8.4 + rand() * 5.8;
      bz = 58 + HUB_SHIFT.z + (rand() - 0.5) * 28;
      hex = 0xfff08a;
    }
    ambList.push({
      type,
      bx,
      by,
      bz,
      phase: rand() * Math.PI * 2,
      speed: 0.6 + rand() * 0.9,
    });
    ambInst.setColorAt(i, instColor.setHex(hex));
  }
  if (ambInst.instanceColor) ambInst.instanceColor.needsUpdate = true;
  group.add(ambInst);

  // =========================================================================
  // 10. VOLUMETRIC GOD-RAY SUNBEAM SHAFTS & LAYERED VALLEY MIST
  // =========================================================================
  const shaftGeo = trackGeo(new THREE.CylinderGeometry(1.4, 4.4, 30, 12, 1, true));
  const sunShaftMat = trackMat(createVolumetricShaftMaterial(shaderTime, 0xfff0be, 0.13));
  const canyonShaftMat = trackMat(createVolumetricShaftMaterial(shaderTime, 0xbef4ff, 0.14));
  const caveShaftMat = trackMat(createVolumetricShaftMaterial(shaderTime, 0x62f5e6, 0.16));

  const shaftSpecs: ReadonlyArray<{ x: number; z: number; h: number; rx: number; rz: number; mat: THREE.ShaderMaterial }> = [
    { x: -7.5, z: 58 + HUB_SHIFT.z, h: 15, rx: 0.24, rz: -0.22, mat: sunShaftMat },
    { x: 9.5, z: 54 + HUB_SHIFT.z, h: 16, rx: 0.22, rz: -0.25, mat: sunShaftMat },
    { x: -50, z: 58, h: 15, rx: 0.25, rz: -0.22, mat: sunShaftMat },
    { x: -69, z: 42, h: 16, rx: 0.22, rz: -0.26, mat: sunShaftMat },
    { x: -46, z: -42, h: 18, rx: 0.2, rz: -0.2, mat: canyonShaftMat },
    { x: -56, z: -50, h: 18, rx: 0.2, rz: -0.22, mat: canyonShaftMat },
    { x: caveCenterX - 3, z: caveCenterZ + 1, h: 14, rx: 0.12, rz: -0.1, mat: caveShaftMat },
    { x: caveCenterX + 4, z: caveCenterZ - 3, h: 14, rx: -0.1, rz: 0.12, mat: caveShaftMat },
  ];
  for (const s of shaftSpecs) {
    const gy = getTerrainHeight(s.x, s.z);
    const beam = new THREE.Mesh(shaftGeo, s.mat);
    beam.position.set(s.x, gy + s.h, s.z);
    beam.rotation.set(s.rx, 0, s.rz);
    beam.renderOrder = 2;
    group.add(beam);
  }

  const valleyMistGeo = trackGeo(new THREE.PlaneGeometry(2, 2));
  valleyMistGeo.rotateX(-Math.PI / 2);
  const valleyMistTex = trackTex(
    createSoftRadialTexture('rgba(218, 240, 248, 0.42)', 'rgba(186, 224, 240, 0.14)', 0.12, 0.52),
  );
  const valleyMistMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: valleyMistTex,
      color: 0xe6f4fb,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    }),
  );
  const valleyMistNodes: Array<{ mesh: THREE.Mesh; bx: number; bz: number; phase: number; radius: number }> = [];
  const mistCoords: ReadonlyArray<[number, number, number, number]> = [
    [plungeX, 1.05, plungeZ, 15],
    [-46, 14.3, -41, 10],
    [-69, 7.6, 42, 11],
    [16.5, 6.6, 60.5, 11],
    [-28, 6.0, 65.5, 10],
  ];
  for (let i = 0; i < mistCoords.length; i++) {
    const [mx, my, mz, rad] = mistCoords[i];
    const m = new THREE.Mesh(valleyMistGeo, valleyMistMat);
    m.position.set(mx, my, mz);
    m.scale.set(rad, 1, rad * 0.72);
    group.add(m);
    valleyMistNodes.push({ mesh: m, bx: mx, bz: mz, phase: i * 1.3, radius: rad });
  }

  // =========================================================================
  // 11. DYNAMIC BIOME RAIN / CANYON DRIZZLE PARTICLES (220 STREAKS)
  // =========================================================================
  const rainCount = 220;
  const rainGeo = trackGeo(new THREE.CylinderGeometry(0.014, 0.01, 0.85, 4));
  const rainMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xd8f3ff,
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
    }),
  );
  const rainInst = new THREE.InstancedMesh(rainGeo, rainMat, rainCount);
  rainInst.frustumCulled = false;

  interface RainDrop {
    ox: number;
    oy: number;
    oz: number;
    speed: number;
  }
  const rainDrops: RainDrop[] = [];
  for (let i = 0; i < rainCount; i++) {
    rainDrops.push({
      ox: (rand() - 0.5) * 44,
      oy: rand() * 24,
      oz: (rand() - 0.5) * 44,
      speed: 22 + rand() * 9,
    });
    dummy.scale.setScalar(0);
    dummy.updateMatrix();
    rainInst.setMatrixAt(i, dummy.matrix);
  }
  rainInst.instanceMatrix.needsUpdate = true;
  group.add(rainInst);
  let rainCurrentOpacity = 0;

  // =========================================================================
  // 12. INSTANCED WIND-SWAYING & PLAYER-REACTIVE GRASS COVER (COMPACT TERRACES)
  // =========================================================================
  const playerPosUniform = { value: new THREE.Vector3(0, 8, 62 + HUB_SHIFT.z) };
  let grassSeed = 9137;
  const grassRand = () => {
    grassSeed = (grassSeed * 16807) % 2147483647;
    return (grassSeed - 1) / 2147483646;
  };

  interface GrassPlacement {
    x: number;
    y: number;
    z: number;
    nx: number;
    ny: number;
    nz: number;
    scaleXZ: number;
    scaleY: number;
    rotY: number;
    colorHex: number;
  }

  const grassPlacements: GrassPlacement[] = [];
  const cGrassMeadow = new THREE.Color(0x4c943c);
  const cGrassSunlit = new THREE.Color(0x88c24a);
  const cGrassLush = new THREE.Color(0x387838);
  const cGrassCanyon = new THREE.Color(0x3b8856);
  const cGrassTmp = new THREE.Color();

  const tryPlaceGrass = (gx: number, gz: number, requirePathEdge: boolean): boolean => {
    if (grassPlacements.length >= maxGrassCount) return false;
    if (Math.hypot(gx - caveCenterX, gz - caveCenterZ) < 21.5) return false;
    if (Math.hypot(gx, gz + 6) < 36) return false;
    if (isInFloraKeepOut(gx, gz)) return false;

    const pm = getPathMask(gx, gz);
    if (requirePathEdge && (pm < 0.03 || pm > 0.32)) return false;

    const gy = getTerrainHeight(gx, gz);
    if (gy < SEA_LEVEL + 2.2 || gy > 27) return false;

    const [nx, ny, nz] = getTerrainNormalTuple(gx, gz);
    if (ny < 0.88) return false;

    if (!placement.canPlaceCircle(gx, gz, 0.26, PLACEMENT_PRIORITY.flora, 0.08)) return false;

    const nBiome = valueNoise2D(gx * 0.075 + 11.4, gz * 0.075 - 7.2);
    const nPatch = valueNoise2D(gx * 0.22 - 4.1, gz * 0.22 + 9.6);
    cGrassTmp.copy(cGrassMeadow).lerp(cGrassSunlit, nBiome * 0.68 + nPatch * 0.22);
    if (nBiome < 0.36) {
      cGrassTmp.lerp(cGrassLush, (0.36 - nBiome) * 1.15);
    }
    if (gx < -32 && gz < -12) {
      cGrassTmp.lerp(cGrassCanyon, 0.38);
    }

    const edgeScale = pm >= 0.03 && pm <= 0.32 ? 1.08 : 1.0;
    grassPlacements.push({
      x: gx,
      y: gy - 0.1,
      z: gz,
      nx,
      ny,
      nz,
      scaleXZ: (0.82 + grassRand() * 0.5) * edgeScale,
      scaleY: (0.78 + grassRand() * 0.56) * edgeScale,
      rotY: grassRand() * Math.PI * 2,
      colorHex: cGrassTmp.getHex(),
    });
    return true;
  };

  if (maxGrassCount > 0) {
    // Pass 1 (~50%): Lush tufts framing path borders
    const pathTarget = Math.floor(maxGrassCount * 0.5);
    for (let pass = 0; pass < 3 && grassPlacements.length < pathTarget; pass++) {
      for (const rKey of routeKeys) {
        for (const [ax, az, bx, bz] of ROUTE_PATHS[rKey]) {
          if (grassPlacements.length >= pathTarget) break;
          const segLen = Math.hypot(bx - ax, bz - az);
          const steps = Math.max(4, Math.floor(segLen / 1.8));
          const perpX = -(bz - az) / (segLen || 1);
          const perpZ = (bx - ax) / (segLen || 1);
          for (let s = 0; s <= steps && grassPlacements.length < pathTarget; s++) {
            const t = (s + grassRand() * 0.85) / (steps + 1);
            const cx = ax + (bx - ax) * t;
            const cz = az + (bz - az) * t;
            for (const side of [-1, 1]) {
              if (grassPlacements.length >= pathTarget) break;
              const offset = 3.8 + grassRand() * 2.4;
              const bxEdge = cx + perpX * side * offset;
              const bzEdge = cz + perpZ * side * offset;
              if (tryPlaceGrass(bxEdge, bzEdge, true)) {
                if (grassPlacements.length < pathTarget && grassRand() > 0.35) {
                  tryPlaceGrass(
                    bxEdge + (grassRand() - 0.5) * 1.4,
                    bzEdge + (grassRand() - 0.5) * 1.4,
                    true,
                  );
                }
              }
            }
          }
        }
      }
    }

    // Pass 2 (remaining): Terrace grass across Hub, Ch1, Ch2 & NE Shrine
    const meadowCenters: ReadonlyArray<[number, number, number, number]> = [
      [0, 84, 11, 24],
      [-62, 46, 6, 32],
      [-58, -18, 6, 28],
      [35.5, 6.5, 4, 16],
      [42, 68, 4, 16],
    ];
    for (let i = 0; i < maxGrassCount * 6 && grassPlacements.length < maxGrassCount; i++) {
      const [mx, mz, minR, maxR] = meadowCenters[i % meadowCenters.length];
      const a = grassRand() * Math.PI * 2;
      const r = minR + Math.sqrt(grassRand()) * (maxR - minR);
      const gx = mx + Math.cos(a) * r;
      const gz = mz + Math.sin(a) * r;
      if (tryPlaceGrass(gx, gz, false) && grassPlacements.length < maxGrassCount && grassRand() > 0.45) {
        tryPlaceGrass(gx + (grassRand() - 0.5) * 1.5, gz + (grassRand() - 0.5) * 1.5, false);
      }
    }

    for (let i = grassPlacements.length - 1; i > 0; i--) {
      const j = Math.floor(grassRand() * (i + 1));
      const tmp = grassPlacements[i];
      grassPlacements[i] = grassPlacements[j];
      grassPlacements[j] = tmp;
    }
  }

  const placedGrassCount = grassPlacements.length;
  const grassGeo = trackGeo(createGrassTuftGeometry());
  const grassMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      roughness: 0.84,
      metalness: 0.02,
      side: THREE.DoubleSide,
    }),
  );
  applyGrassWindAndBendShader(grassMat, shaderTime, playerPosUniform, 0.15);

  const grassInst = new THREE.InstancedMesh(grassGeo, grassMat, Math.max(1, placedGrassCount));
  grassInst.receiveShadow = true;
  grassInst.castShadow = false;
  grassInst.count = placedGrassCount;

  for (let i = 0; i < placedGrassCount; i++) {
    const g = grassPlacements[i];
    normalVec.set(g.nx, g.ny, g.nz).lerp(upVec, 0.55).normalize();
    alignQuat.setFromUnitVectors(upVec, normalVec);
    yawQuat.setFromAxisAngle(upVec, g.rotY);
    dummy.position.set(g.x, g.y, g.z);
    dummy.quaternion.copy(alignQuat).multiply(yawQuat);
    dummy.scale.set(g.scaleXZ, g.scaleY, g.scaleXZ);
    dummy.updateMatrix();
    grassInst.setMatrixAt(i, dummy.matrix);
    grassInst.setColorAt(i, instColor.setHex(g.colorHex));
  }
  grassInst.instanceMatrix.needsUpdate = true;
  if (grassInst.instanceColor) grassInst.instanceColor.needsUpdate = true;
  grassInst.computeBoundingSphere();
  group.add(grassInst);

  // =========================================================================
  // 13. POOLED WATER SPLASH RIPPLES (36) & TRAIL FOOTSTEP MARKS (44)
  // =========================================================================
  const WATER_RIPPLE_POOL = 36;
  const WATER_RIPPLE_DURATION = 0.95;
  const rippleGeo = trackGeo(new THREE.RingGeometry(0.42, 0.56, 18));
  rippleGeo.rotateX(-Math.PI / 2);
  const rippleMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xdcfaff,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );
  const rippleInst = new THREE.InstancedMesh(rippleGeo, rippleMat, WATER_RIPPLE_POOL);
  rippleInst.frustumCulled = false;

  interface WaterRippleSlot {
    active: boolean;
    x: number;
    y: number;
    z: number;
    age: number;
    maxScale: number;
  }
  const waterRipples: WaterRippleSlot[] = [];
  for (let i = 0; i < WATER_RIPPLE_POOL; i++) {
    waterRipples.push({ active: false, x: 0, y: 0, z: 0, age: 0, maxScale: 2.4 });
    dummy.position.set(0, -100, 0);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.setScalar(0);
    dummy.updateMatrix();
    rippleInst.setMatrixAt(i, dummy.matrix);
  }
  rippleInst.instanceMatrix.needsUpdate = true;
  group.add(rippleInst);
  let rippleCursor = 0;
  let ripplesActiveCount = 0;

  const FOOTPRINT_POOL = 44;
  const FOOTPRINT_DURATION = 3.6;
  const footprintGeo = trackGeo(new THREE.CircleGeometry(0.22, 8));
  footprintGeo.rotateX(-Math.PI / 2);
  const footprintMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.32,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    }),
  );
  const footprintInst = new THREE.InstancedMesh(footprintGeo, footprintMat, FOOTPRINT_POOL);
  footprintInst.frustumCulled = false;

  interface FootprintSlot {
    active: boolean;
    x: number;
    y: number;
    z: number;
    age: number;
    quat: THREE.Quaternion;
  }
  const footprints: FootprintSlot[] = [];
  for (let i = 0; i < FOOTPRINT_POOL; i++) {
    footprints.push({
      active: false,
      x: 0,
      y: 0,
      z: 0,
      age: 0,
      quat: new THREE.Quaternion(),
    });
    dummy.position.set(0, -100, 0);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.setScalar(0);
    dummy.updateMatrix();
    footprintInst.setMatrixAt(i, dummy.matrix);
    footprintInst.setColorAt(i, instColor.setHex(0x7c6244));
  }
  footprintInst.instanceMatrix.needsUpdate = true;
  if (footprintInst.instanceColor) footprintInst.instanceColor.needsUpdate = true;
  group.add(footprintInst);
  let footprintCursor = 0;
  let footprintsActiveCount = 0;

  // =========================================================================
  // 14. LIVING WORLD WILDLIFE & ATMOSPHERIC AIR (COMPACT DIORAMA COORDS)
  // =========================================================================
  const butterflyCount = 32;
  const butterflyGeo = trackGeo(createButterflyGeometry());
  const butterflyMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xffffff,
      vertexColors: true,
      side: THREE.DoubleSide,
    }),
  );
  const butterflyInst = new THREE.InstancedMesh(butterflyGeo, butterflyMat, butterflyCount);
  butterflyInst.frustumCulled = false;

  interface ButterflyNode {
    cx: number;
    cy: number;
    cz: number;
    rx: number;
    rz: number;
    cosYaw: number;
    sinYaw: number;
    speed: number;
    flapSpeed: number;
    phase: number;
    scale: number;
  }
  const butterflyPalette = [0xffd94a, 0x5cd6ff, 0xff7f5c, 0xffbd4a, 0x7be0ff, 0xff9466];
  const ch1ButterflySpots: ReadonlyArray<[number, number]> = [
    [-28, 70],
    [-46, 62],
    [-58, 52],
    [-69, 42],
    [16.5, 60.5],
    [35.5, 6.5],
  ];
  const butterflies: ButterflyNode[] = [];
  for (let i = 0; i < butterflyCount; i++) {
    let bx = 0;
    let bz = 84;
    if (i < 12) {
      const a = rand() * Math.PI * 2;
      const r = 5.5 + rand() * 18;
      bx = Math.cos(a) * r;
      bz = 62 + HUB_SHIFT.z + Math.sin(a) * r;
    } else if (i < 24) {
      const spot = ch1ButterflySpots[(i - 12) % ch1ButterflySpots.length];
      bx = spot[0] + (rand() - 0.5) * 11;
      bz = spot[1] + (rand() - 0.5) * 11;
    } else if (flowers.length > 0) {
      const fl = flowers[Math.floor(((i - 24) / 8) * flowers.length) % flowers.length];
      bx = fl.x + (rand() - 0.5) * 3.0;
      bz = fl.z + (rand() - 0.5) * 3.0;
    } else {
      bx = (rand() - 0.5) * 24;
      bz = 82 + (rand() - 0.5) * 18;
    }
    const groundY = Math.max(SEA_LEVEL + 1.8, getTerrainHeight(bx, bz));
    const pathYaw = rand() * Math.PI * 2;
    butterflies.push({
      cx: bx,
      cy: groundY + 1.15 + rand() * 1.95,
      cz: bz,
      rx: 1.9 + rand() * 2.4,
      rz: 1.5 + rand() * 2.0,
      cosYaw: Math.cos(pathYaw),
      sinYaw: Math.sin(pathYaw),
      speed: 0.65 + rand() * 0.55,
      flapSpeed: 10.5 + rand() * 5.0,
      phase: rand() * Math.PI * 2,
      scale: 0.78 + rand() * 0.5,
    });
    butterflyInst.setColorAt(i, instColor.setHex(butterflyPalette[i % butterflyPalette.length]));
  }
  if (butterflyInst.instanceColor) butterflyInst.instanceColor.needsUpdate = true;
  group.add(butterflyInst);

  const birdCount = 14;
  const birdGeo = trackGeo(createBirdGeometry());
  const birdMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      roughness: 0.76,
      metalness: 0.02,
      side: THREE.DoubleSide,
    }),
  );
  const birdInst = new THREE.InstancedMesh(birdGeo, birdMat, birdCount);
  birdInst.frustumCulled = false;

  interface BirdNode {
    cx: number;
    cz: number;
    baseY: number;
    rx: number;
    rz: number;
    speed: number;
    dir: number;
    phase: number;
    scale: number;
    bobAmp: number;
  }
  const birds: BirdNode[] = [];
  for (let i = 0; i < birdCount; i++) {
    let cx = 0;
    let cz = islandCenterZ;
    let baseY = 34;
    let rx = 56;
    let rz = 50;
    if (i < 6) {
      const sector = (i / 6) * Math.PI * 2;
      cx = Math.cos(sector) * 34;
      cz = islandCenterZ + Math.sin(sector) * 34;
      baseY = 26 + rand() * 14;
      rx = 28 + rand() * 24;
      rz = 24 + rand() * 22;
    } else if (i < 10) {
      cx = plungeX + (rand() - 0.5) * 14;
      cz = plungeZ + (rand() - 0.5) * 14;
      baseY = 30 + rand() * 12;
      rx = 18 + rand() * 14;
      rz = 16 + rand() * 14;
    } else {
      cx = (rand() - 0.5) * 12;
      cz = -10 + (rand() - 0.5) * 12;
      baseY = 52 + rand() * 12;
      rx = 24 + rand() * 18;
      rz = 22 + rand() * 18;
    }
    birds.push({
      cx,
      cz,
      baseY,
      rx,
      rz,
      speed: 0.14 + rand() * 0.11,
      dir: i % 2 === 0 ? 1 : -1,
      phase: rand() * Math.PI * 2,
      scale: 0.92 + rand() * 0.52,
      bobAmp: 1.4 + rand() * 1.8,
    });
    birdInst.setColorAt(i, instColor.setHex(i >= 10 ? 0xeae2d6 : 0xffffff));
  }
  if (birdInst.instanceColor) birdInst.instanceColor.needsUpdate = true;
  group.add(birdInst);

  const driftingLeafCount = 50;
  const driftingLeafGeo = trackGeo(createDriftingLeafGeometry());
  const driftingLeafMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.68,
      metalness: 0.02,
      side: THREE.DoubleSide,
    }),
  );
  const driftingLeavesInst = new THREE.InstancedMesh(
    driftingLeafGeo,
    driftingLeafMat,
    driftingLeafCount,
  );
  driftingLeavesInst.frustumCulled = false;

  interface DriftingLeafNode {
    bx: number;
    groundY: number;
    bz: number;
    fallHeight: number;
    fallSpeed: number;
    swayAmp: number;
    phase: number;
    scale: number;
  }
  const leafPalette = [0xf2b93b, 0xe3842b, 0xffd966, 0x82c64b, 0xd66a22];
  const driftingLeaves: DriftingLeafNode[] = [];
  for (let i = 0; i < driftingLeafCount; i++) {
    const inHub = i < 25;
    const lx = inHub ? (rand() - 0.5) * 44 : -24 - rand() * 64;
    const lz = inHub ? 62 + HUB_SHIFT.z + (rand() - 0.5) * 34 : 20 + rand() * 54;
    const gy = Math.max(SEA_LEVEL + 2.0, getTerrainHeight(lx, lz));
    driftingLeaves.push({
      bx: lx,
      groundY: gy,
      bz: lz,
      fallHeight: 9.5 + rand() * 5.5,
      fallSpeed: 0.72 + rand() * 0.55,
      swayAmp: 1.6 + rand() * 1.9,
      phase: rand() * Math.PI * 2,
      scale: 0.78 + rand() * 0.6,
    });
    driftingLeavesInst.setColorAt(i, instColor.setHex(leafPalette[i % leafPalette.length]));
  }
  if (driftingLeavesInst.instanceColor) driftingLeavesInst.instanceColor.needsUpdate = true;
  group.add(driftingLeavesInst);

  const pollenCount = 50;
  const pollenGeo = trackGeo(new THREE.OctahedronGeometry(0.085, 0));
  const pollenMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
    }),
  );
  const pollenInst = new THREE.InstancedMesh(pollenGeo, pollenMat, pollenCount);
  pollenInst.frustumCulled = false;

  interface PollenMoteNode {
    bx: number;
    by: number;
    bz: number;
    speed: number;
    phase: number;
    scale: number;
  }
  const pollenPalette = [0xfff2a8, 0xffe27a, 0xe4fa9c, 0xfff8cf];
  const pollenMotes: PollenMoteNode[] = [];
  for (let i = 0; i < pollenCount; i++) {
    const inHub = i < 25;
    const px = inHub ? (rand() - 0.5) * 44 : -24 - rand() * 64;
    const pz = inHub ? 62 + HUB_SHIFT.z + (rand() - 0.5) * 34 : 22 + rand() * 52;
    const gy = Math.max(SEA_LEVEL + 2.0, getTerrainHeight(px, pz));
    pollenMotes.push({
      bx: px,
      by: gy + 1.2 + rand() * 6.5,
      bz: pz,
      speed: 0.42 + rand() * 0.46,
      phase: rand() * Math.PI * 2,
      scale: 0.65 + rand() * 0.75,
    });
    pollenInst.setColorAt(i, instColor.setHex(pollenPalette[i % pollenPalette.length]));
  }
  if (pollenInst.instanceColor) pollenInst.instanceColor.needsUpdate = true;
  group.add(pollenInst);

  // Chapter 2 Waterfall Luminous Mist Spray Puffs (28)
  const waterfallSprayCount = 28;
  const waterfallSprayGeo = trackGeo(new THREE.IcosahedronGeometry(0.68, 1));
  const waterfallSprayMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xdff8ff,
      transparent: true,
      opacity: 0.14,
      depthWrite: false,
    }),
  );
  const waterfallSprayInst = new THREE.InstancedMesh(
    waterfallSprayGeo,
    waterfallSprayMat,
    waterfallSprayCount,
  );
  waterfallSprayInst.frustumCulled = false;

  interface WaterfallSprayNode {
    angle: number;
    baseR: number;
    riseH: number;
    speed: number;
    phase: number;
    baseScale: number;
  }
  const waterfallSprayOriginX = plungeX + 0.4;
  const waterfallSprayOriginZ = plungeZ + 0.8;
  const waterfallSprays: WaterfallSprayNode[] = [];
  for (let i = 0; i < waterfallSprayCount; i++) {
    waterfallSprays.push({
      angle: (i / waterfallSprayCount) * Math.PI * 2 + rand() * 0.35,
      baseR: 1.4 + rand() * 3.8,
      riseH: 5.5 + rand() * 4.2,
      speed: 0.24 + rand() * 0.16,
      phase: rand(),
      baseScale: 0.95 + rand() * 1.15,
    });
  }
  group.add(waterfallSprayInst);

  platforms.push(...placement.getSolidColliders());

  if (colliders) {
    for (const entry of placement.getEntries()) {
      if (entry.kind === 'segment' || !entry.collider) continue;
      const col = entry.collider;
      if (entry.kind === 'circle') {
        const r = col.radius ?? entry.radius;
        const isRock =
          entry.id.startsWith('frock_') ||
          entry.id.startsWith('crock_') ||
          entry.id.startsWith('brock_');
        if (isRock) {
          const midY = (col.minY + col.maxY) * 0.5;
          colliders.registerSphere({
            id: `island_${entry.id}`,
            x: entry.x,
            y: midY,
            z: entry.z,
            radius: r,
            tag: 'rock',
          });
        } else {
          colliders.registerCylinder({
            id: `island_${entry.id}`,
            x: entry.x,
            z: entry.z,
            radius: r,
            minY: col.minY,
            maxY: col.maxY,
            tag: entry.layer,
          });
        }
      } else {
        const cx = (entry.minX + entry.maxX) * 0.5;
        const cz = (entry.minZ + entry.maxZ) * 0.5;
        const hx = col.halfX ?? (entry.maxX - entry.minX) * 0.5;
        const hz = col.halfZ ?? (entry.maxZ - entry.minZ) * 0.5;
        colliders.registerBox({
          id: `island_${entry.id}`,
          minX: cx - hx,
          maxX: cx + hx,
          minY: col.minY,
          maxY: col.maxY,
          minZ: cz - hz,
          maxZ: cz + hz,
          tag: entry.layer,
        });
      }
    }
  }

  let lastElapsed = 0;
  scene.add(group);

  return {
    group,
    terrainMesh,
    oceanMesh,
    platforms,
    lights: { volcanoLight, caveLight },
    getHeight: getTerrainHeight,
    getNormal: getTerrainNormal,
    setGraphicsQuality: (quality: GraphicsQuality) => {
      const density = getGraphicsPreset(quality).grassDensity;
      grassInst.count = Math.max(
        0,
        Math.min(placedGrassCount, Math.round(placedGrassCount * density)),
      );
      giantLeavesInst.count = Math.max(
        0,
        Math.min(placedGiantLeafCount, Math.round(placedGiantLeafCount * Math.max(0.45, density))),
      );
      fernsInst.count = Math.max(
        0,
        Math.min(placedFernCount, Math.round(placedFernCount * Math.max(0.45, density))),
      );
      shrubsInst.count = Math.max(
        0,
        Math.min(placedShrubCount, Math.round(placedShrubCount * Math.max(0.5, density))),
      );
      flowerStemsInst.count = Math.max(
        0,
        Math.min(placedFlowerCount, Math.round(placedFlowerCount * Math.max(0.4, density))),
      );
      flowerHeadsInst.count = flowerStemsInst.count;
      vinesInst.count = Math.max(
        0,
        Math.min(placedVineCount, Math.round(placedVineCount * Math.max(0.5, density))),
      );
      butterflyInst.count = Math.max(
        8,
        Math.min(butterflyCount, Math.round(butterflyCount * density)),
      );
      driftingLeavesInst.count = Math.max(
        16,
        Math.min(driftingLeafCount, Math.round(driftingLeafCount * density)),
      );
      pollenInst.count = Math.max(
        16,
        Math.min(pollenCount, Math.round(pollenCount * density)),
      );
      birdInst.count = Math.max(
        6,
        Math.min(birdCount, Math.round(birdCount * Math.max(0.5, density))),
      );
      waterfallSprayInst.count = Math.max(
        10,
        Math.min(waterfallSprayCount, Math.round(waterfallSprayCount * Math.max(0.45, density))),
      );
    },
    spawnWaterRipple: (x: number, y: number, z: number, maxScale = 2.4) => {
      const idx = rippleCursor;
      rippleCursor = (rippleCursor + 1) % WATER_RIPPLE_POOL;
      const slot = waterRipples[idx];
      if (!slot.active) ripplesActiveCount++;
      slot.active = true;
      slot.x = x;
      slot.y = y + 0.05;
      slot.z = z;
      slot.age = 0;
      slot.maxScale = maxScale;
      dummy.position.set(slot.x, slot.y, slot.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(0.25, 1, 0.25);
      dummy.updateMatrix();
      rippleInst.setMatrixAt(idx, dummy.matrix);
      rippleInst.instanceMatrix.needsUpdate = true;
    },
    spawnFootprint: (x: number, y: number, z: number, yaw: number, colorHex = 0x7c6244) => {
      const idx = footprintCursor;
      footprintCursor = (footprintCursor + 1) % FOOTPRINT_POOL;
      const slot = footprints[idx];
      if (!slot.active) footprintsActiveCount++;
      slot.active = true;
      slot.x = x;
      slot.y = y + 0.06;
      slot.z = z;
      slot.age = 0;

      getTerrainNormal(x, z, normalVec);
      alignQuat.setFromUnitVectors(upVec, normalVec);
      yawQuat.setFromAxisAngle(upVec, yaw);
      slot.quat.copy(alignQuat).multiply(yawQuat);

      dummy.position.set(slot.x, slot.y, slot.z);
      dummy.quaternion.copy(slot.quat);
      dummy.scale.set(0.95, 1, 1.2);
      dummy.updateMatrix();
      footprintInst.setMatrixAt(idx, dummy.matrix);
      footprintInst.setColorAt(idx, instColor.setHex(colorHex));
      footprintInst.instanceMatrix.needsUpdate = true;
      if (footprintInst.instanceColor) footprintInst.instanceColor.needsUpdate = true;
    },
    triggerRuneWave: (route: WaystoneRouteId) => {
      routeWaveStart[route] = lastElapsed;
    },
    update: (
      dt: number,
      elapsed: number,
      lanternsLit: readonly [boolean, boolean, boolean] = [false, false, false],
      finalBeaconLit = false,
      atmo?: IslandAtmosphereSync,
    ) => {
      lastElapsed = elapsed;
      shaderTime.value = elapsed;
      summitTotemRig.update(elapsed, finalBeaconLit);
      if (atmo?.playerPos) {
        playerPosUniform.value.set(atmo.playerPos.x, atmo.playerPos.y, atmo.playerPos.z);
      }

      if (atmo?.sunDir) oceanUniforms.uSunDir.value.copy(atmo.sunDir);
      if (atmo?.skyColor) oceanUniforms.uSkyColor.value.copy(atmo.skyColor);
      if (atmo?.horizonColor) oceanUniforms.uHorizonColor.value.copy(atmo.horizonColor);
      if (atmo?.fogColor) oceanUniforms.uFogColor.value.copy(atmo.fogColor);
      if (atmo?.fogDensity !== undefined) oceanUniforms.uFogDensity.value = atmo.fogDensity;

      const seaY = SEA_LEVEL + Math.sin(elapsed * 1.1) * 0.14;
      oceanMesh.position.y = seaY;

      for (let i = 0; i < foamCount; i++) {
        const w = innerWaves[i];
        const wave = Math.sin(elapsed * 1.45 + w.phase);
        const r = w.baseR + wave * 1.05;
        const sc = w.scale * (0.92 + wave * 0.14);
        dummy.position.set(Math.cos(w.angle) * r, seaY + 0.08, islandCenterZ + Math.sin(w.angle) * r);
        dummy.rotation.set(0, w.angle, 0);
        dummy.scale.set(sc * 1.4, 1, sc * 0.68);
        dummy.updateMatrix();
        foamMesh.setMatrixAt(i, dummy.matrix);
      }
      foamMesh.instanceMatrix.needsUpdate = true;

      for (let i = 0; i < outerWaveCount; i++) {
        const w = outerWaves[i];
        const wave = Math.sin(elapsed * 1.25 + w.phase);
        const r = w.baseR + wave * 1.5;
        const sc = w.scale * (0.85 + Math.max(0, wave) * 0.25);
        dummy.position.set(Math.cos(w.angle) * r, seaY + 0.06, islandCenterZ + Math.sin(w.angle) * r);
        dummy.rotation.set(0, w.angle, 0);
        dummy.scale.set(sc * 1.8, 1, sc * 0.48);
        dummy.updateMatrix();
        outerWaveMesh.setMatrixAt(i, dummy.matrix);
      }
      outerWaveMesh.instanceMatrix.needsUpdate = true;

      // Volcanic pulse, waterfall splash rings & crystal cave glow
      const lavaPulse = Math.sin(elapsed * 3.2);
      basaltMagmaMat.emissiveIntensity = 1.38 + lavaPulse * 0.28;
      volcanicEmberMat.emissiveIntensity = 0.96 + Math.sin(elapsed * 2.7 + 0.9) * 0.22;

      const plungePulse = 1 + Math.sin(elapsed * 3.4) * 0.09;
      plungeFoamRing.scale.set(plungePulse, plungePulse, 1);
      plungeFoamRing.rotation.z = elapsed * 0.55;
      for (let i = 0; i < animatedFoamRings.length; i++) {
        const fr = animatedFoamRings[i];
        const s = fr.baseScale * (0.94 + Math.sin(elapsed * 3.8 + fr.phase) * 0.09);
        fr.mesh.scale.setScalar(s);
      }

      const cavePulse = Math.sin(elapsed * 2.1);
      caveMushMat.emissiveIntensity = 0.55 + cavePulse * 0.12;
      crystalSpikeMat.emissiveIntensity = 0.8 + Math.sin(elapsed * 2.4 + 1.1) * 0.14;
      amphCrystalMat.emissiveIntensity = 1.25 + Math.sin(elapsed * 2.2) * 0.2;

      for (let i = 0; i < valleyMistNodes.length; i++) {
        const vm = valleyMistNodes[i];
        vm.mesh.position.x = vm.bx + Math.sin(elapsed * 0.18 + vm.phase) * 2.8;
        vm.mesh.position.z = vm.bz + Math.cos(elapsed * 0.14 + vm.phase) * 2.4;
      }

      // Biome-aware Rain / Canyon Drizzle
      const targetRain = computeBiomeRainIntensity(atmo?.zone ?? 'hub', elapsed);
      rainCurrentOpacity = THREE.MathUtils.damp(rainCurrentOpacity, targetRain * 0.44, 2.2, dt);
      rainMat.opacity = rainCurrentOpacity;
      rainInst.visible = rainCurrentOpacity > 0.015;
      if (rainInst.visible) {
        const cx = atmo?.playerPos?.x ?? 0;
        const cy = atmo?.playerPos?.y ?? 10;
        const cz = atmo?.playerPos?.z ?? 62 + HUB_SHIFT.z;
        for (let i = 0; i < rainCount; i++) {
          const d = rainDrops[i];
          d.oy -= d.speed * dt;
          d.ox -= 2.2 * dt;
          if (d.oy < -3) {
            d.oy += 24;
            d.ox = ((d.ox + 22) % 44 + 44) % 44 - 22;
          }
          dummy.position.set(cx + d.ox, cy + d.oy, cz + d.oz);
          dummy.rotation.set(0.08, 0, -0.14);
          dummy.scale.set(1, 0.85 + targetRain * 0.55, 1);
          dummy.updateMatrix();
          rainInst.setMatrixAt(i, dummy.matrix);
        }
        rainInst.instanceMatrix.needsUpdate = true;
      }

      for (let i = 0; i < hangingLanterns.length; i++) {
        const hl = hangingLanterns[i];
        hl.pivot.rotation.z = Math.sin(elapsed * 2.1 + hl.phase) * 0.11;
        hl.pivot.rotation.x = Math.cos(elapsed * 1.7 + hl.phase) * 0.07;
      }

      for (let i = 0; i < vistaBeacons.length; i++) {
        const vb = vistaBeacons[i];
        const discovered = isVistaDiscovered(vb.id, atmo?.discoveredVistaIds);
        vb.discoveredBlend = THREE.MathUtils.damp(vb.discoveredBlend, discovered ? 1 : 0, 5.0, dt);
        const b = vb.discoveredBlend;
        const pulse = 0.5 + 0.5 * Math.sin(elapsed * 2.6 + vb.phase);

        cVistaTmpColor.copy(cVistaAmber).lerp(cVistaTeal, pulse);
        vb.mat.color.copy(cVistaTmpColor).lerp(cVistaEmerald, b * 0.72).lerp(cVistaGold, b * pulse * 0.35);

        cVistaTmpEmissive.copy(cVistaEmissiveAmber).lerp(cVistaEmissiveTeal, pulse * 0.75);
        vb.mat.emissive.copy(cVistaTmpEmissive).lerp(cVistaEmissiveGold, b);
        vb.mat.emissiveIntensity = (0.65 + pulse * 0.45) * (1 - b) + (1.55 + pulse * 0.48) * b;

        const bob = Math.sin(elapsed * (2.0 + b * 1.4) + vb.phase) * (0.09 + b * 0.05);
        vb.mesh.position.y = vb.baseY + b * 0.12 + bob;
        vb.mesh.rotation.y += dt * (0.85 + b * 1.65);
        const sc = 1 + b * 0.16 + pulse * (0.04 + b * 0.04);
        vb.mesh.scale.set(0.92 * sc, 1.28 * sc, 0.92 * sc);
      }

      for (const rKey of routeKeys) {
        const targetGlow = getRouteRuneGlowTarget(rKey, lanternsLit, finalBeaconLit);
        routeGlowCurrent[rKey] = THREE.MathUtils.damp(routeGlowCurrent[rKey], targetGlow, 4.5, dt);
        const g = routeGlowCurrent[rKey];
        const pulse = g > 0.1 ? 0.92 + Math.sin(elapsed * 3.2 + (rKey === 'chapter4' ? 1.5 : 0)) * 0.14 : 1;
        routeBaseEmissive[rKey] = 0.08 + g * 1.85 * pulse;
        routeBaseColors[rKey]
          .copy(cRuneOff)
          .lerp(rKey === 'chapter4' ? cRuneVolcano : cRuneGold, Math.min(1, g));
      }

      for (let i = 0; i < waystoneGems.length; i++) {
        const wg = waystoneGems[i];
        const g = routeGlowCurrent[wg.route];
        const bob = (0.04 + g * 0.11) * Math.sin(elapsed * (1.8 + g * 1.8) + wg.phase);
        const waveAge = elapsed - routeWaveStart[wg.route];
        let wavePulse = 0;
        if (waveAge >= 0 && waveAge <= 2.8) {
          const tNorm = wg.routeCount > 1 ? wg.routeIndex / (wg.routeCount - 1) : 0;
          const peakTime = 0.14 + tNorm * 1.76;
          const dist = Math.abs(waveAge - peakTime);
          if (dist < 0.85) {
            wavePulse = Math.exp(-(dist * dist) / (2 * 0.28 * 0.28));
          }
        }
        wg.mesh.position.y = wg.baseY + bob + wavePulse * 0.56;
        wg.mesh.rotation.y = elapsed * (0.5 + g * 1.6) + wg.phase + wavePulse * 2.2;
        wg.mesh.scale.setScalar(1 + wavePulse * 0.72);
        wg.mat.emissiveIntensity = routeBaseEmissive[wg.route] + wavePulse * 3.1;
        wg.mat.color.copy(routeBaseColors[wg.route]);
        if (wavePulse > 0.01) {
          wg.mat.color.lerp(cRuneFlash, wavePulse * 0.82);
        }
      }

      if (ripplesActiveCount > 0) {
        for (let i = 0; i < WATER_RIPPLE_POOL; i++) {
          const r = waterRipples[i];
          if (!r.active) continue;
          r.age += dt;
          if (r.age >= WATER_RIPPLE_DURATION) {
            r.active = false;
            ripplesActiveCount = Math.max(0, ripplesActiveCount - 1);
            dummy.position.set(r.x, r.y, r.z);
            dummy.rotation.set(0, 0, 0);
            dummy.scale.setScalar(0);
            dummy.updateMatrix();
            rippleInst.setMatrixAt(i, dummy.matrix);
          } else {
            const t = r.age / WATER_RIPPLE_DURATION;
            const easeOut = 1 - (1 - t) * (1 - t);
            const sc = 0.25 + (r.maxScale - 0.25) * easeOut;
            dummy.position.set(r.x, r.y, r.z);
            dummy.rotation.set(0, 0, 0);
            dummy.scale.set(sc, 1, sc);
            dummy.updateMatrix();
            rippleInst.setMatrixAt(i, dummy.matrix);
          }
        }
        rippleInst.instanceMatrix.needsUpdate = true;
      }

      for (let i = 0; i < beachTrampolines.length; i++) {
        updateMushroomBounce(beachTrampolines[i], dt);
      }

      if (footprintsActiveCount > 0) {
        for (let i = 0; i < FOOTPRINT_POOL; i++) {
          const fp = footprints[i];
          if (!fp.active) continue;
          fp.age += dt;
          if (fp.age >= FOOTPRINT_DURATION) {
            fp.active = false;
            footprintsActiveCount = Math.max(0, footprintsActiveCount - 1);
            dummy.position.set(fp.x, fp.y, fp.z);
            dummy.quaternion.copy(fp.quat);
            dummy.scale.setScalar(0);
            dummy.updateMatrix();
            footprintInst.setMatrixAt(i, dummy.matrix);
          } else {
            const shrinkT = smoothstep(0.35, 1.0, fp.age / FOOTPRINT_DURATION);
            const sc = Math.max(0.001, 1 - shrinkT);
            dummy.position.set(fp.x, fp.y, fp.z);
            dummy.quaternion.copy(fp.quat);
            dummy.scale.set(0.95 * sc, 1, 1.2 * sc);
            dummy.updateMatrix();
            footprintInst.setMatrixAt(i, dummy.matrix);
          }
        }
        footprintInst.instanceMatrix.needsUpdate = true;
      }

      for (let i = 0; i < ambCount; i++) {
        const p = ambList[i];
        const t = elapsed * p.speed + p.phase;
        if (p.type === 'ember') {
          const rise = (elapsed * 2.5 + p.phase * 3) % 18;
          dummy.position.set(p.bx + Math.sin(t * 1.3) * 2.5, p.by + rise, p.bz + Math.cos(t * 1.1) * 2.5);
          dummy.scale.setScalar(Math.max(0.15, 1.05 - rise / 18));
        } else if (p.type === 'ash') {
          const rise = (elapsed * 1.2 + p.phase * 2.5) % 14;
          dummy.position.set(p.bx + Math.cos(t * 0.7) * 3.2, p.by + rise, p.bz + Math.sin(t * 0.8) * 3.2);
          dummy.scale.setScalar(0.55 + (rise / 14) * 0.5);
        } else if (p.type === 'mist') {
          const rise = (elapsed * 1.6 + p.phase * 2) % 9.5;
          dummy.position.set(p.bx + Math.sin(t) * 2.1, p.by + rise, p.bz + Math.cos(t) * 2.1);
          dummy.scale.setScalar(1.0 + rise * 0.14);
        } else if (p.type === 'spore') {
          dummy.position.set(
            p.bx + Math.sin(t * 0.8) * 1.8,
            p.by + Math.sin(t * 1.1) * 1.25,
            p.bz + Math.cos(t * 0.7) * 1.8,
          );
          dummy.scale.setScalar(0.65 + Math.sin(elapsed * 2.8 + p.phase) * 0.28);
        } else {
          dummy.position.set(
            p.bx + Math.sin(t) * 2.4,
            p.by + Math.sin(t * 1.4) * 1.1,
            p.bz + Math.cos(t * 0.9) * 2.4,
          );
          dummy.scale.setScalar(0.75 + Math.sin(elapsed * 3.5 + p.phase) * 0.3);
        }
        dummy.rotation.set(0, t, 0);
        dummy.updateMatrix();
        ambInst.setMatrixAt(i, dummy.matrix);
      }
      ambInst.instanceMatrix.needsUpdate = true;

      const activeButterflies = butterflyInst.count;
      for (let i = 0; i < activeButterflies; i++) {
        const bf = butterflies[i];
        const t = elapsed * bf.speed + bf.phase;
        const lx = Math.sin(t) * bf.rx;
        const lz = Math.sin(t * 2) * 0.5 * bf.rz;
        const dlx = Math.cos(t) * bf.rx;
        const dlz = Math.cos(t * 2) * bf.rz;
        const wx = bf.cx + lx * bf.cosYaw - lz * bf.sinYaw;
        const wz = bf.cz + lx * bf.sinYaw + lz * bf.cosYaw;
        const vx = dlx * bf.cosYaw - dlz * bf.sinYaw;
        const vz = dlx * bf.sinYaw + dlz * bf.cosYaw;
        const wy = bf.cy + Math.sin(t * 2.6 + bf.phase) * 0.58;

        const flap = elapsed * bf.flapSpeed + bf.phase * 3.1;
        const wingX = bf.scale * (0.34 + 0.78 * Math.abs(Math.cos(flap)));
        const wingY = bf.scale * (0.38 + 0.92 * Math.abs(Math.sin(flap)));

        dummy.position.set(wx, wy, wz);
        dummy.rotation.set(
          Math.sin(t * 2.6) * 0.18,
          Math.atan2(vx, vz),
          Math.sin(flap * 0.5) * 0.22,
        );
        dummy.scale.set(wingX, wingY, bf.scale);
        dummy.updateMatrix();
        butterflyInst.setMatrixAt(i, dummy.matrix);
      }
      butterflyInst.instanceMatrix.needsUpdate = true;

      const activeBirds = birdInst.count;
      for (let i = 0; i < activeBirds; i++) {
        const bd = birds[i];
        const ang = elapsed * bd.speed * bd.dir + bd.phase;
        const cosA = Math.cos(ang);
        const sinA = Math.sin(ang);
        const bx = bd.cx + cosA * bd.rx;
        const bz = bd.cz + sinA * bd.rz;
        const by = bd.baseY + Math.sin(elapsed * 0.45 + bd.phase) * bd.bobAmp;
        const vx = -sinA * bd.rx * bd.dir;
        const vz = cosA * bd.rz * bd.dir;

        const glideCycle = Math.sin(elapsed * 0.55 + bd.phase * 2.0);
        const flapAmp = glideCycle > 0.35 ? (glideCycle - 0.35) * 1.1 : 0.08;
        const wingFlex = 1 + Math.sin(elapsed * 5.6 + bd.phase) * flapAmp;

        dummy.position.set(bx, by, bz);
        dummy.rotation.set(
          Math.cos(elapsed * 0.45 + bd.phase) * 0.08,
          Math.atan2(vx, vz),
          -bd.dir * (0.22 + Math.sin(ang * 2) * 0.07),
        );
        dummy.scale.set(bd.scale, bd.scale * Math.max(0.28, wingFlex), bd.scale);
        dummy.updateMatrix();
        birdInst.setMatrixAt(i, dummy.matrix);
      }
      birdInst.instanceMatrix.needsUpdate = true;

      const activeLeaves = driftingLeavesInst.count;
      for (let i = 0; i < activeLeaves; i++) {
        const lf = driftingLeaves[i];
        const progress = ((elapsed * lf.fallSpeed) / lf.fallHeight + lf.phase * 0.16) % 1;
        const t = elapsed * 1.35 + lf.phase;
        const ly = lf.groundY + 0.35 + (1 - progress) * lf.fallHeight;
        const lx = lf.bx + Math.sin(t * 0.85) * lf.swayAmp + Math.cos(t * 0.38) * 0.9;
        const lz = lf.bz + Math.cos(t * 0.72) * lf.swayAmp;
        const envelope = Math.sin(progress * Math.PI);
        const sc = lf.scale * (0.2 + 0.8 * Math.min(1, envelope * 2.4));

        dummy.position.set(lx, ly, lz);
        dummy.rotation.set(t * 1.3, t * 0.95, Math.sin(t * 1.7) * 0.9);
        dummy.scale.setScalar(sc);
        dummy.updateMatrix();
        driftingLeavesInst.setMatrixAt(i, dummy.matrix);
      }
      driftingLeavesInst.instanceMatrix.needsUpdate = true;

      const activePollen = pollenInst.count;
      for (let i = 0; i < activePollen; i++) {
        const pm = pollenMotes[i];
        const t = elapsed * pm.speed + pm.phase;
        dummy.position.set(
          pm.bx + Math.sin(t * 0.9) * 2.4,
          pm.by + Math.sin(t * 1.15 + 0.7) * 1.05,
          pm.bz + Math.cos(t * 0.78) * 2.4,
        );
        dummy.rotation.set(t * 0.6, t, 0);
        const twinkle = 0.62 + 0.38 * Math.sin(elapsed * 2.6 + pm.phase * 2.3);
        dummy.scale.setScalar(pm.scale * twinkle);
        dummy.updateMatrix();
        pollenInst.setMatrixAt(i, dummy.matrix);
      }
      pollenInst.instanceMatrix.needsUpdate = true;

      const activeSpray = waterfallSprayInst.count;
      for (let i = 0; i < activeSpray; i++) {
        const sp = waterfallSprays[i];
        const p = (elapsed * sp.speed + sp.phase) % 1;
        const spreadR = sp.baseR + p * 4.4;
        const ang = sp.angle + Math.sin(elapsed * 0.55 + sp.phase * 6.28) * 0.25;
        const sx = waterfallSprayOriginX + Math.cos(ang) * spreadR;
        const sz = waterfallSprayOriginZ + Math.sin(ang) * spreadR;
        const sy = seaY + 0.3 + p * sp.riseH;
        const bell = Math.sin(p * Math.PI);
        const scXZ = sp.baseScale * (0.55 + p * 1.15) * bell;
        const scY = sp.baseScale * (0.45 + p * 0.85) * bell;

        dummy.position.set(sx, sy, sz);
        dummy.rotation.set(0, ang + elapsed * 0.25, 0);
        dummy.scale.set(scXZ, scY, scXZ);
        dummy.updateMatrix();
        waterfallSprayInst.setMatrixAt(i, dummy.matrix);
      }
      waterfallSprayInst.instanceMatrix.needsUpdate = true;
    },
    dispose: () => {
      scene.remove(group);
      foamMesh.dispose();
      outerWaveMesh.dispose();
      peaksMesh.dispose();
      paversInst.dispose();
      oakTrunksInst.dispose();
      oakCanopiesInst.dispose();
      pineTrunksInst.dispose();
      pineCanopiesInst.dispose();
      vinesInst.dispose();
      volcanicTrunksInst.dispose();
      volcanicEmbersInst.dispose();
      giantLeavesInst.dispose();
      shrubsInst.dispose();
      flowerStemsInst.dispose();
      flowerHeadsInst.dispose();
      fernsInst.dispose();
      forestRocksInst.dispose();
      seaRocksInst.dispose();
      crystalRockBaseInst.dispose();
      crystalSpikesInst.dispose();
      basaltRockInst.dispose();
      basaltMagmaInst.dispose();
      caveMushInst.dispose();
      ambInst.dispose();
      rainInst.dispose();
      butterflyInst.dispose();
      birdInst.dispose();
      driftingLeavesInst.dispose();
      pollenInst.dispose();
      waterfallSprayInst.dispose();
      grassInst.dispose();
      rippleInst.dispose();
      footprintInst.dispose();
      const disposedGeos = new Set<THREE.BufferGeometry>();
      const disposedMats = new Set<THREE.Material>();
      for (const obj of trackedObjectTrees) {
        obj.traverse((child) => {
          const mesh = child as THREE.Mesh;
          if (mesh.isMesh) {
            if (mesh.geometry && !disposedGeos.has(mesh.geometry)) {
              disposedGeos.add(mesh.geometry);
              mesh.geometry.dispose();
            }
            const mat = mesh.material;
            if (Array.isArray(mat)) {
              for (const m of mat) {
                if (m && !disposedMats.has(m)) {
                  disposedMats.add(m);
                  m.dispose();
                }
              }
            } else if (mat && !disposedMats.has(mat)) {
              disposedMats.add(mat);
              mat.dispose();
            }
          }
        });
      }
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
      textures.forEach((t) => t.dispose());
      terrainMaps.dispose();
      treeBarkMaps.dispose();
      rockMaps.dispose();
    },
  };
}
