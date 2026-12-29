import * as THREE from 'three';
import { getGraphicsPreset, getRouteRuneGlowTarget, type WaystoneRouteId } from './rules';
import {
  applyFoliageWindAndRimShader,
  applyGrassWindAndBendShader,
  computeBiomeRainIntensity,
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
  fbm2D,
  getPathMask,
  getTerrainHeight,
  getTerrainNormalTuple,
  isInFloraKeepOut,
  isInObstacleKeepOut,
  ridged2D,
  smoothstep,
  valueNoise2D,
} from './terrain';
import type { GraphicsQuality, Vec3Like, ZoneId } from './types';

export interface UnifiedIslandOptions {
  castShadows?: boolean;
  terrainSegments?: number;
  treeCount?: number;
  maxAnisotropy?: number;
  maxGrassCount?: number;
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

function createWaterfallFlowTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 256;
  const ctx = c.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, 128, 0);
  grad.addColorStop(0, '#55d2f2');
  grad.addColorStop(0.5, '#99f0ff');
  grad.addColorStop(1, '#55d2f2');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 256);

  // Flowing white foam streaks
  for (let i = 0; i < 26; i++) {
    const x = ((i * 37) % 116) + 6;
    const y = (i * 53) % 256;
    const h = 28 + (i % 4) * 18;
    const w = 3 + (i % 3) * 2.5;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(240, 252, 255, 0.72)' : 'rgba(186, 244, 255, 0.45)';
    ctx.fillRect(x, y, w, h);
    if (y + h > 256) {
      ctx.fillRect(x, 0, w, y + h - 256);
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 2.2);
  tex.needsUpdate = true;
  return tex;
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

  // Subtle wood grain
  ctx.strokeStyle = 'rgba(34, 18, 8, 0.34)';
  ctx.lineWidth = 3;
  for (let y = 14; y < 144; y += 18) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.bezierCurveTo(150, y + 4, 340, y - 4, 512, y + 2);
    ctx.stroke();
  }

  // Carved inner frame
  ctx.strokeStyle = accentHex;
  ctx.lineWidth = 4;
  ctx.strokeRect(12, 12, 488, 120);

  // Direction chevron on the right side
  ctx.fillStyle = accentHex;
  ctx.beginPath();
  ctx.moveTo(436, 44);
  ctx.lineTo(476, 72);
  ctx.lineTo(436, 100);
  ctx.lineTo(446, 72);
  ctx.closePath();
  ctx.fill();

  // High-contrast Azerbaijani signboard text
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

/**
 * Procedural 3-blade crossed grass tuft (9 triangles total, base at y=0,
 * tapered tips at y=0.58..0.72, slight outward curve, soft upward-biased normals).
 */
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
    // Blade tangent (width axis) and outward normal axis in XZ plane
    const tx = cosY;
    const tz = -sinY;
    const ox = sinY;
    const oz = cosY;

    const baseV = b * 5;
    const localPts: ReadonlyArray<[number, number, number, number]> = [
      // [lateral, height, outward, aoShade]
      [-spec.baseWidth, 0.0, spec.baseOffset, 0.66],
      [spec.baseWidth, 0.0, spec.baseOffset, 0.66],
      [-spec.midWidth, spec.height * 0.54, spec.baseOffset + spec.leanMid, 0.9],
      [spec.midWidth, spec.height * 0.54, spec.baseOffset + spec.leanMid, 0.9],
      [0.0, spec.height, spec.baseOffset + spec.leanTip, 1.08],
    ];

    for (let k = 0; k < 5; k++) {
      const [lat, py, out, shade] = localPts[k];
      const vi = baseV + k;
      positions[vi * 3] = tx * lat + ox * out;
      positions[vi * 3 + 1] = py;
      positions[vi * 3 + 2] = tz * lat + oz * out;

      // Soft upward-biased normals for seamless meadow lighting without crossed-plane seams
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

    // 3 triangles per blade (9 triangles total)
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

/**
 * Lightweight dependency-free BufferGeometry merger for stylized composite meshes.
 * Preserves position, normal, color (defaults to white), and optional UV attributes,
 * and disposes all source part geometries after copying.
 */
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

/**
 * Storybook multi-lobe billowing crown for Ancient Mossy Oak & Autumn Canopy trees.
 * Built from 4 asymmetrically clustered, squashed & organically displaced Icosahedron(r, 1)
 * puffs with painterly blended normals and bottom-to-top + cavity AO vertex colors.
 */
function createBillowingCanopyGeometry(): THREE.BufferGeometry {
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
    // Grand sunlit central-top dome
    { r: 2.15, sx: 1.22, sy: 0.84, sz: 1.18, ox: 0.0, oy: 5.52, oz: 0.0, phase: 0.4 },
    // Wide East-South billowing lobe
    { r: 1.68, sx: 1.18, sy: 0.78, sz: 1.12, ox: 1.44, oy: 4.24, oz: 0.56, phase: 1.9 },
    // Wide West-South billowing lobe
    { r: 1.65, sx: 1.16, sy: 0.8, sz: 1.14, ox: -1.28, oy: 4.44, oz: 0.92, phase: 3.3 },
    // North-West back-mid lobe
    { r: 1.6, sx: 1.18, sy: 0.78, sz: 1.14, ox: -0.18, oy: 4.34, oz: -1.42, phase: 4.8 },
  ];

  const parts: THREE.BufferGeometry[] = [];
  const minY = 2.65;
  const maxY = 7.45;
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
        Math.sin(vx * 2.05 + vy * 1.65 + spec.phase) * 0.085 +
        Math.cos(vz * 2.2 - vx * 1.45 - spec.phase) * 0.065;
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

      // Blend faceted face normal 58% toward smooth radial puff normal for painted storybook shading
      const rx = px - spec.ox;
      const ry = (py - spec.oy) * 1.2;
      const rz = pz - spec.oz;
      const rLen = Math.hypot(rx, ry, rz) || 1;
      const nx = norm.getX(i) * 0.42 + (rx / rLen) * 0.58;
      const ny = norm.getY(i) * 0.42 + (ry / rLen) * 0.58;
      const nz = norm.getZ(i) * 0.42 + (rz / rLen) * 0.58;
      const nLen = Math.hypot(nx, ny, nz) || 1;
      norm.setXYZ(i, nx / nLen, ny / nLen, nz / nLen);

      // Bottom-to-top + inner cavity AO: cool deep forest shade underneath, warm sunlit top
      const tY = THREE.MathUtils.clamp((py - minY) / spanY, 0, 1);
      const coreDist = Math.hypot(px, (py - 4.4) * 0.85, pz);
      const cavityAo = 0.84 + smoothstep(0.6, 2.3, coreDist) * 0.16;
      const shade = (0.5 + 0.65 * Math.pow(tY, 0.82)) * cavityAo;

      vColors[i * 3] = shade * (0.85 + tY * 0.27);
      vColors[i * 3 + 1] = shade * (0.95 + tY * 0.12);
      vColors[i * 3 + 2] = shade * (1.1 - tY * 0.22);
    }

    g.setAttribute('color', new THREE.BufferAttribute(vColors, 3));
    parts.push(g);
  }

  return mergeStylizedGeometries(parts, false);
}

/**
 * Gnarled flared oak trunk with mossy root buttresses and 3 upper forked boughs
 * reaching up into the billowing canopy lobes. Preserves UV for bark normal/roughness maps.
 */
function createGnarledOakTrunkGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];

  const mainTrunk = new THREE.CylinderGeometry(0.32, 0.74, 4.35, 7, 4);
  mainTrunk.translate(0, 2.175, 0);
  const pos = mainTrunk.attributes.position;
  const vCol = new Float32Array(pos.count * 3);

  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    const y = pos.getY(i);
    let z = pos.getZ(i);
    const t = THREE.MathUtils.clamp(y / 4.35, 0, 1);
    const angle = Math.atan2(z, x);

    // Flared root buttresses at base
    if (t < 0.34) {
      const rootT = 1 - t / 0.34;
      const flare = 1 + rootT * rootT * (0.38 + 0.24 * Math.cos(angle * 4 + 0.35));
      x *= flare;
      z *= flare;
    }

    // Subtle organic gnarled S-bend
    x += Math.sin(t * Math.PI * 1.15) * 0.24;
    z += Math.sin(t * Math.PI * 0.85 + 0.9) * 0.15;
    pos.setXYZ(i, x, y, z);

    // Mossy root collar at base, warm bark mid-trunk, canopy shadow under crown
    const mossMix = (1 - smoothstep(0.0, 1.18, y)) * 0.62;
    const crownShade = smoothstep(2.9, 4.35, y) * 0.28;
    const baseShade = 1 - crownShade;
    vCol[i * 3] = (0.98 * (1 - mossMix) + 0.56 * mossMix) * baseShade;
    vCol[i * 3 + 1] = (0.94 * (1 - mossMix) + 0.78 * mossMix) * baseShade;
    vCol[i * 3 + 2] = (0.88 * (1 - mossMix) + 0.42 * mossMix) * baseShade;
  }
  mainTrunk.computeVertexNormals();
  mainTrunk.setAttribute('color', new THREE.BufferAttribute(vCol, 3));
  parts.push(mainTrunk);

  // 3 gnarled upper forked boughs anchoring into canopy lobes
  const boughSpecs: ReadonlyArray<{ rotX: number; rotZ: number; ox: number; oy: number; oz: number }> = [
    { rotX: 0.2, rotZ: -0.64, ox: 0.62, oy: 3.68, oz: 0.26 },
    { rotX: 0.34, rotZ: 0.56, ox: -0.56, oy: 3.82, oz: 0.4 },
    { rotX: -0.58, rotZ: 0.08, ox: -0.1, oy: 3.74, oz: -0.58 },
  ];

  for (let b = 0; b < boughSpecs.length; b++) {
    const bs = boughSpecs[b];
    const bough = new THREE.CylinderGeometry(0.14, 0.27, 1.75, 5, 1);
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

/**
 * Volcanic Charred Tree ("Vulkan Ağacı"): twisted dark charcoal forked deadwood trunk
 * paired with subtle glowing ember-orange leaf tufts perched on the branch tips.
 */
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

    // Dark charcoal bark with faint ember-singed warm highlights on upper bends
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

    // Clustered glowing ember-orange leaf tuft at each jagged branch tip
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

/**
 * Chiseled organic boulder geometry with optional mossy green top cap
 * ("Mamırlı Meşə Qayası") baked into vertex colors.
 */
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
  const cStone = new THREE.Color(mossyCap ? 0x7c8078 : 0x677270);
  const cStoneUnder = new THREE.Color(mossyCap ? 0x545952 : 0x434d4f);
  const cMoss = new THREE.Color(0x5b8c3e);
  const cMossBright = new THREE.Color(0x74a64a);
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

/**
 * Glowing cyan-teal hexagonal crystal spike cluster for Chapter 3 "Mağara Büllur Qayası".
 */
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

/**
 * Glowing cracked magma seam bands hugging Chapter 4 "Vulkan Bazalt Daşı" boulders.
 */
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

/**
 * Paired V-wing stylized butterfly silhouette (8 triangles, double-sided).
 * Wings tilt upward ~38 deg so scaleX/scaleY modulation produces crisp flapping.
 */
function createButterflyGeometry(): THREE.BufferGeometry {
  const positions = new Float32Array([
    // Central body spine
    0.0, 0.0, 0.14, // 0: front thorax
    0.0, 0.0, -0.14, // 1: rear abdomen
    // Right forewing (0, 2, 3) & (0, 3, 1)
    0.28, 0.22, 0.18, // 2: right forewing tip
    0.22, 0.17, -0.02, // 3: right mid-edge
    // Right hindwing (1, 3, 4)
    0.16, 0.12, -0.2, // 4: right hindwing tip
    // Left forewing
    -0.28, 0.22, 0.18, // 5: left forewing tip
    -0.22, 0.17, -0.02, // 6: left mid-edge
    // Left hindwing
    -0.16, 0.12, -0.2, // 7: left hindwing tip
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

/**
 * Sleek swept V-wing soaring island bird silhouette (6 triangles, double-sided).
 */
function createBirdGeometry(): THREE.BufferGeometry {
  const positions = new Float32Array([
    0.0, 0.02, 0.56, // 0: beak/nose
    0.0, -0.03, -0.52, // 1: tail tip
    0.58, 0.18, 0.04, // 2: right mid-wing
    1.22, 0.06, -0.34, // 3: right wingtip
    0.22, 0.0, -0.28, // 4: right trailing root
    -0.58, 0.18, 0.04, // 5: left mid-wing
    -1.22, 0.06, -0.34, // 6: left wingtip
    -0.22, 0.0, -0.28, // 7: left trailing root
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

/**
 * Gently cupped stylized forest leaf (4 triangles, double-sided) for drifting golden leaves.
 */
function createDriftingLeafGeometry(): THREE.BufferGeometry {
  const positions = new Float32Array([
    0.0, 0.02, 0.24, // 0: tip
    0.13, 0.04, 0.02, // 1: right edge
    0.0, -0.02, 0.0, // 2: center vein
    -0.13, 0.04, 0.02, // 3: left edge
    0.0, 0.02, -0.22, // 4: stem base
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
  const treeCount = options.treeCount ?? 760;
  const maxGrassCount = Math.max(0, Math.floor(options.maxGrassCount ?? 3200));

  const group = new THREE.Group();
  group.name = 'UnifiedMountainIsland';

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
    repeatX: 68,
    repeatY: 68,
    anisotropy: maxAniso,
    normalStrength: 2.85,
    roughnessMin: 0.66,
    roughnessMax: 0.96,
    aoStrength: 0.56,
    includeMicroAlbedo: true,
    albedoTintA: [204, 212, 198],
    albedoTintB: [255, 255, 250],
    heightFn: (u, v) => {
      const macro = tileableFbm(u, v, 6, 4, 107);
      const blade = tileableFbm(u, v, 18, 2, 131);
      return macro * 0.62 + blade * 0.38;
    },
  });

  // Procedural bark & stone normal/roughness maps for instanced conifers & rocks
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

  // Terrain mesh
  const terrainGeo = trackGeo(
    new THREE.PlaneGeometry(ISLAND_SIZE, ISLAND_SIZE, terrainSegments, terrainSegments),
  );
  terrainGeo.rotateX(-Math.PI / 2);
  // Copy UV to UV2 so Three.js aoMap binds cleanly on terrain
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

  const cOceanFloor = new THREE.Color(0x134a5e);
  const cPlungeBed = new THREE.Color(0x0d5c70);
  const cPlungeRim = new THREE.Color(0x2899a8);
  const cSand = new THREE.Color(0xd8c18b);
  const cGrass = new THREE.Color(0x447539);
  const cGrassBright = new THREE.Color(0x629642);
  const cGrassSunPool = new THREE.Color(0x88b84c);
  const cGrassShadePool = new THREE.Color(0x295432);
  const cPath = new THREE.Color(0xc49c68);
  const cPathMossEdge = new THREE.Color(0x7c8f4c);
  const cCliff = new THREE.Color(0x63675f);
  const cCliffMoss = new THREE.Color(0x486e3d);
  const cVolcanoDark = new THREE.Color(0x382d2f);
  const cVolcanoWarm = new THREE.Color(0x4d3735);
  const cLavaCrack = new THREE.Color(0xf0541e);
  const cCaveFloor = new THREE.Color(0x243849);
  const cAoShadow = new THREE.Color(0x1c2b29);
  const tmpColor = new THREE.Color();
  const tmpVolcano = new THREE.Color();

  const plungeX = -36 + CH2_SHIFT.x;
  const plungeZ = -48 + CH2_SHIFT.z;

  for (let i = 0; i < posAttr.count; i++) {
    const vx = posAttr.getX(i);
    const vy = posAttr.getY(i);
    const vz = posAttr.getZ(i);
    const slope = 1 - normAttr.getY(i);
    const vDist = Math.hypot(vx, vz + 4);
    const plungeDist = Math.hypot(vx - plungeX, vz - plungeZ);
    const nVal = valueNoise2D(vx * 0.075, vz * 0.075);
    const nMicro = valueNoise2D(vx * 0.24 + 19.3, vz * 0.24 - 11.7);
    // Sun-dappled clearing mottling: gentle warm golden-green light pools vs cool canopy shade pools
    const dappleFbm = THREE.MathUtils.clamp(fbm2D(vx * 0.036 + 4.2, vz * 0.036 - 2.7, 3) * 0.65 + 0.5, 0, 1);
    const dappleFine = valueNoise2D(vx * 0.135 - 7.1, vz * 0.135 + 5.8);
    const dapple = dappleFbm * 0.68 + dappleFine * 0.32;

    if (vy < -1.2) {
      tmpColor.copy(cOceanFloor);
      if (plungeDist < 24) {
        tmpColor.lerp(cPlungeBed, (1 - smoothstep(8, 24, plungeDist)) * 0.92);
      }
    } else if (vy < 1.9) {
      tmpColor.copy(cOceanFloor).lerp(cSand, smoothstep(-1.2, 1.9, vy));
      if (plungeDist < 22) {
        const pBlend = 1 - smoothstep(7, 22, plungeDist);
        tmpColor.lerp(vy < 0.35 ? cPlungeBed : cPlungeRim, pBlend * 0.85);
      }
    } else {
      // Rich sunlit mossy emerald base + sun-dappled golden-green / cool shade mottling
      tmpColor.copy(cGrass).lerp(cGrassBright, nVal * 0.55 + nMicro * 0.28);
      if (dapple > 0.56) {
        tmpColor.lerp(cGrassSunPool, smoothstep(0.56, 0.88, dapple) * 0.52);
      } else if (dapple < 0.44) {
        tmpColor.lerp(cGrassShadePool, smoothstep(0.44, 0.14, dapple) * 0.56);
      }

      // Warm golden-ochre forest paths with soft mossy trail edges
      const pathMask = getPathMask(vx, vz);
      if (pathMask > 0.01 && vy > 2.2 && vy < 24) {
        const edgeBand = smoothstep(0.02, 0.32, pathMask) * (1 - smoothstep(0.38, 0.72, pathMask));
        if (edgeBand > 0.01) {
          tmpColor.lerp(cPathMossEdge, edgeBand * 0.58);
        }
        const centerPath = smoothstep(0.18, 0.74, pathMask);
        if (centerPath > 0.01) {
          tmpColor.lerp(cPath, centerPath * (0.84 + nMicro * 0.12));
        }
      }

      // Richer mossy cliffs: mossy ledges on moderate slopes, weathered stone on sheer rock
      const cliffMask = smoothstep(0.14, 0.36, slope);
      if (cliffMask > 0.01) {
        const mossLedge = (1 - smoothstep(0.22, 0.42, slope)) * (0.55 + nVal * 0.45);
        tmpColor.lerp(cCliffMoss, cliffMask * mossLedge * 0.65);
        tmpColor.lerp(cCliff, cliffMask * (1 - mossLedge * 0.48));
      }

      // Cooler turquoise tint along plunge pool rocky banks
      if (plungeDist < 22 && vy < 4.5) {
        tmpColor.lerp(cPlungeRim, (1 - smoothstep(8, 22, plungeDist)) * (1 - smoothstep(1.9, 4.5, vy)) * 0.45);
      }

      const caveDist = Math.hypot(vx - (64 + CH3_SHIFT.x), vz - (44 + CH3_SHIFT.z));
      if (caveDist < 24) {
        tmpColor.lerp(cCaveFloor, (1 - smoothstep(10, 24, caveDist)) * 0.86);
      }

      // Deeper obsidian volcanic basalt (0x382d2f..0x4d3735) with glowing magma fissures
      const volcanoMask = smoothstep(20, 40, vy) * (1 - smoothstep(36, 66, vDist));
      if (volcanoMask > 0.01) {
        tmpVolcano.copy(cVolcanoDark).lerp(cVolcanoWarm, nVal * 0.65 + nMicro * 0.35);
        tmpColor.lerp(tmpVolcano, volcanoMask * 0.95);
        const crack = smoothstep(0.74, 0.9, ridged2D(vx * 0.1, vz * 0.1, 2));
        if (vy > 36 && crack > 0.05) {
          tmpColor.lerp(cLavaCrack, crack * volcanoMask * 0.9);
        }
      }

      // Baked Ambient Occlusion: darken concave valleys, steep cliff bases & under Ancient Tree canopy
      const avgSurround =
        (getTerrainHeight(vx + 3.6, vz) +
          getTerrainHeight(vx - 3.6, vz) +
          getTerrainHeight(vx, vz + 3.6) +
          getTerrainHeight(vx, vz - 3.6)) *
        0.25;
      const concavity = Math.max(0, avgSurround - vy);
      const valleyAo = smoothstep(0.18, 2.2, concavity) * 0.34;
      const treeCanopyDist = Math.hypot(vx - HUB_SHIFT.x, vz - (50 + HUB_SHIFT.z));
      const treeAo = (1 - smoothstep(4, 14, treeCanopyDist)) * 0.22;
      const totalAo = Math.min(0.46, valleyAo + treeAo);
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
      normalScale: new THREE.Vector2(1.05, 1.05),
      roughnessMap: terrainMaps.roughnessMap,
      aoMap: terrainMaps.aoMap,
      aoMapIntensity: 0.52,
      roughness: 0.92,
      metalness: 0.02,
    }),
  );
  const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
  terrainMesh.receiveShadow = true;
  terrainMesh.castShadow = castShadows;
  group.add(terrainMesh);

  // Subdivided Ocean Plane with GLSL Gerstner Waves + Procedural Ripples + Fresnel Sky/Sun Reflections
  const oceanUniforms = {
    uTime: shaderTime,
    uSunDir: { value: new THREE.Vector3(28, 48, 22).normalize() },
    uSkyColor: { value: new THREE.Color(0x52a6dc) },
    uHorizonColor: { value: new THREE.Color(0xebdfc8) },
    uFogColor: { value: new THREE.Color(0xb3dcf0) },
    uFogDensity: { value: 0.00145 },
  };
  const oceanGeo = trackGeo(new THREE.PlaneGeometry(1180, 1180, 80, 80));
  oceanGeo.rotateX(-Math.PI / 2);
  const oceanMat = trackMat(createOceanWaterMaterial(oceanUniforms));
  const oceanMesh = new THREE.Mesh(oceanGeo, oceanMat);
  oceanMesh.position.y = SEA_LEVEL;
  group.add(oceanMesh);

  // Reusable helpers
  const dummy = new THREE.Object3D();
  const upVec = new THREE.Vector3(0, 1, 0);
  const normalVec = new THREE.Vector3();
  const alignQuat = new THREE.Quaternion();
  const yawQuat = new THREE.Quaternion();
  const instColor = new THREE.Color();

  // Animated shore foam ring (150 inner + 110 outer wave crests)
  const foamGeo = trackGeo(new THREE.CircleGeometry(2.6, 8));
  foamGeo.rotateX(-Math.PI / 2);
  const foamMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xeaf9ff,
      transparent: true,
      opacity: 0.46,
      depthWrite: false,
    }),
  );
  const outerWaveMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xcbf2ff,
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
    }),
  );

  interface ShoreWaveNode {
    angle: number;
    baseR: number;
    scale: number;
    phase: number;
  }
  const foamCount = 190;
  const foamMesh = new THREE.InstancedMesh(foamGeo, foamMat, foamCount);
  foamMesh.frustumCulled = false;
  const innerWaves: ShoreWaveNode[] = [];

  for (let i = 0; i < foamCount; i++) {
    const angle = (i / foamCount) * Math.PI * 2;
    let lo = 126;
    let hi = 216;
    for (let s = 0; s < 8; s++) {
      const mid = (lo + hi) * 0.5;
      if (getTerrainHeight(Math.cos(angle) * mid, Math.sin(angle) * mid) > 0.05) {
        lo = mid;
      } else {
        hi = mid;
      }
    }
    const r = (lo + hi) * 0.5 + 1.6;
    const sc = 0.95 + (i % 4) * 0.32;
    const phase = angle * 4 + (i % 7) * 0.45;
    innerWaves.push({ angle, baseR: r, scale: sc, phase });
    dummy.position.set(Math.cos(angle) * r, 0.09, Math.sin(angle) * r);
    dummy.rotation.set(0, angle, 0);
    dummy.scale.set(sc * 1.5, 1, sc * 0.72);
    dummy.updateMatrix();
    foamMesh.setMatrixAt(i, dummy.matrix);
  }
  foamMesh.instanceMatrix.needsUpdate = true;
  group.add(foamMesh);

  const outerWaveCount = 140;
  const outerWaveMesh = new THREE.InstancedMesh(foamGeo, outerWaveMat, outerWaveCount);
  outerWaveMesh.frustumCulled = false;
  const outerWaves: ShoreWaveNode[] = [];
  for (let i = 0; i < outerWaveCount; i++) {
    const src = innerWaves[Math.floor((i / outerWaveCount) * innerWaves.length)];
    const r = src.baseR + 7.2 + (i % 3) * 1.8;
    const sc = 1.05 + (i % 3) * 0.36;
    const phase = src.angle * 3.5 + 1.9 + (i % 5) * 0.5;
    outerWaves.push({ angle: src.angle, baseR: r, scale: sc, phase });
    dummy.position.set(Math.cos(src.angle) * r, 0.07, Math.sin(src.angle) * r);
    dummy.rotation.set(0, src.angle, 0);
    dummy.scale.set(sc * 1.95, 1, sc * 0.55);
    dummy.updateMatrix();
    outerWaveMesh.setMatrixAt(i, dummy.matrix);
  }
  outerWaveMesh.instanceMatrix.needsUpdate = true;
  group.add(outerWaveMesh);

  // Distant horizon sea mountains (far archipelago ring for epic depth)
  const peakGeo = trackGeo(new THREE.ConeGeometry(1, 1, 7));
  const peakMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x5c8f9e, roughness: 0.96 }));
  const peaksMesh = new THREE.InstancedMesh(peakGeo, peakMat, 36);
  for (let i = 0; i < 36; i++) {
    const angle = (i / 36) * Math.PI * 2 + (i % 3) * 0.08;
    const dist = 465 + (i % 4) * 32;
    const width = 44 + ((i * 13) % 34);
    const height = 28 + ((i * 19) % 40);
    dummy.position.set(Math.cos(angle) * dist, height * 0.42 - 1.5, Math.sin(angle) * dist);
    dummy.rotation.set(0, angle + i, 0);
    dummy.scale.set(width, height, width * 0.72);
    dummy.updateMatrix();
    peaksMesh.setMatrixAt(i, dummy.matrix);
  }
  peaksMesh.instanceMatrix.needsUpdate = true;
  group.add(peaksMesh);

  // Mid-distance outer archipelago sea stacks & pine-topped islets (r = 225..310)
  const isletRockMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x67726b, roughness: 0.9 }));
  const isletGrassMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x4b7e40, roughness: 0.85 }));
  const isletPineMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x2f6339, roughness: 0.82 }));
  const isletSpecs: ReadonlyArray<[number, number, number, number]> = [
    [-215, 125, 14, 18],
    [-255, 22, 18, 26],
    [-205, -145, 15, 22],
    [-75, -245, 20, 30],
    [125, -225, 17, 24],
    [235, -75, 16, 21],
    [245, 95, 19, 28],
    [135, 215, 14, 17],
    [-115, 225, 16, 20],
    [15, 245, 12, 14],
  ];
  const isletRockGeo = trackGeo(new THREE.DodecahedronGeometry(1, 1));
  const isletCapGeo = trackGeo(new THREE.CylinderGeometry(0.85, 1.02, 0.25, 7));
  const isletTreeGeo = trackGeo(new THREE.ConeGeometry(2.6, 8.2, 6));
  for (let i = 0; i < isletSpecs.length; i++) {
    const [ix, iz, rad, ht] = isletSpecs[i];
    const ig = new THREE.Group();
    ig.position.set(ix, -0.8, iz);
    const stack = new THREE.Mesh(isletRockGeo, isletRockMat);
    stack.scale.set(rad, ht * 0.62, rad * 0.86);
    stack.position.y = ht * 0.26;
    stack.rotation.y = i * 1.1;
    ig.add(stack);
    const cap = new THREE.Mesh(isletCapGeo, isletGrassMat);
    cap.scale.set(rad * 0.78, 1.8, rad * 0.68);
    cap.position.y = ht * 0.54;
    ig.add(cap);
    for (let t = 0; t < 3; t++) {
      const a = t * 2.1 + i;
      const pine = new THREE.Mesh(isletTreeGeo, isletPineMat);
      const sc = 0.8 + (t % 2) * 0.35;
      pine.scale.setScalar(sc);
      pine.position.set(Math.cos(a) * rad * 0.36, ht * 0.56 + 3.6 * sc, Math.sin(a) * rad * 0.3);
      ig.add(pine);
    }
    group.add(ig);
  }

  // Volcano lava rivers (scaled up for the towering ~72m peak)
  const lavaMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xff5a1f,
      emissive: 0xe63800,
      emissiveIntensity: 1.55,
      roughness: 0.35,
    }),
  );
  for (const a of [0.65, 2.35, -1.05]) {
    const pts: THREE.Vector3[] = [];
    for (let s = 0; s <= 14; s++) {
      const r = 7.5 + s * 3.4;
      const sway = Math.sin(s * 0.85 + a * 3) * 1.7;
      const lx = Math.cos(a) * r - Math.sin(a) * sway;
      const lz = -4 + Math.sin(a) * r + Math.cos(a) * sway;
      pts.push(new THREE.Vector3(lx, getTerrainHeight(lx, lz) + 0.42, lz));
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    const tube = new THREE.Mesh(trackGeo(new THREE.TubeGeometry(curve, 26, 0.86, 6, false)), lavaMat);
    group.add(tube);
  }

  // Chapter 2 waterfall sheets with scrolling water flow texture + churning plunge foam ring
  const waterfallTopY = getTerrainHeight(-27 + CH2_SHIFT.x, -36 + CH2_SHIFT.z);
  const waterfallTex = trackTex(createWaterfallFlowTexture());
  const waterfallMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: waterfallTex,
      color: 0x99f0ff,
      emissive: 0x2692b3,
      emissiveIntensity: 0.46,
      transparent: true,
      opacity: 0.82,
      roughness: 0.16,
      side: THREE.DoubleSide,
    }),
  );
  for (let i = 0; i < 3; i++) {
    const sheet = new THREE.Mesh(
      trackGeo(new THREE.PlaneGeometry(3.4 - i * 0.45, waterfallTopY + 2.0)),
      waterfallMat,
    );
    sheet.position.set(
      -31.8 + CH2_SHIFT.x + (i - 1) * 1.8,
      waterfallTopY * 0.48,
      -42.2 + CH2_SHIFT.z + (i - 1) * 1.15,
    );
    sheet.rotation.y = -Math.PI * 0.25;
    sheet.rotation.x = 0.24;
    group.add(sheet);
  }

  const plungeFoamTex = trackTex(
    createSoftRadialTexture('rgba(235, 251, 255, 0.85)', 'rgba(182, 240, 255, 0.34)', 0.2, 0.56),
  );
  const plungeFoamMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: plungeFoamTex,
      color: 0xe8fbff,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    }),
  );
  const plungeFoamRing = new THREE.Mesh(trackGeo(new THREE.RingGeometry(2.4, 5.8, 24)), plungeFoamMat);
  plungeFoamRing.rotation.x = -Math.PI / 2;
  plungeFoamRing.position.set(-35.6 + CH2_SHIFT.x, SEA_LEVEL + 0.14, -47.2 + CH2_SHIFT.z);
  group.add(plungeFoamRing);

  const plungeFoamInner = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(7.8, 7.8)), plungeFoamMat);
  plungeFoamInner.rotation.x = -Math.PI / 2;
  plungeFoamInner.position.set(-35.6 + CH2_SHIFT.x, SEA_LEVEL + 0.12, -47.2 + CH2_SHIFT.z);
  group.add(plungeFoamInner);

  // Chapter 3 cave arch rings framing the open West doorway throat into the cavern
  const caveFloorY = LANDMARKS.chapter3.caveCenter.y;
  const caveArchMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x32404d, roughness: 0.88 }));
  const caveArchSpecs: ReadonlyArray<[number, number, number]> = [
    [53.0 + CH3_SHIFT.x, 46.2 + CH3_SHIFT.z, 8.6],
    [57.4 + CH3_SHIFT.x, 45.2 + CH3_SHIFT.z, 9.8],
    [61.8 + CH3_SHIFT.x, 44.3 + CH3_SHIFT.z, 11.2],
  ];
  for (let i = 0; i < caveArchSpecs.length; i++) {
    const [ax, az, rad] = caveArchSpecs[i];
    const arch = new THREE.Mesh(
      trackGeo(new THREE.TorusGeometry(rad, 0.92, 6, 16, Math.PI)),
      caveArchMat,
    );
    arch.position.set(ax, caveFloorY - 0.35, az);
    arch.rotation.y = Math.PI * 0.57;
    arch.castShadow = castShadows;
    arch.receiveShadow = true;
    group.add(arch);
  }

  // Biome PointLights
  const volcanoLight = new THREE.PointLight(0xff6b2b, 38, 95, 1.45);
  volcanoLight.position.set(0, LANDMARKS.chapter4.finalBeacon.y + 8, -10);
  group.add(volcanoLight);

  const caveLight = new THREE.PointLight(0x38f2d6, 28, 42, 1.5);
  caveLight.position.set(64 + CH3_SHIFT.x, caveFloorY + 6.5, 44 + CH3_SHIFT.z);
  group.add(caveLight);

  // Deterministic RNG
  let seed = 7771;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  // =========================================================================
  // 1. INSTANCED STONE STEPPING PAVERS ALONG ALL 4 ROUTES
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
        const jitter = (s % 2 === 0 ? 1 : -1) * (0.28 + rand() * 0.26);
        const px = ax + (bx - ax) * t + perpX * jitter;
        const pz = az + (bz - az) * t + perpZ * jitter;
        // Skip Hub dais, hollow log interior, mushroom valley floor, checkpoints, signposts, vistas, cave center & volcano bridge
        if (Math.hypot(px, pz - (62 + HUB_SHIFT.z)) < 10.2) continue;
        if (Math.hypot(px + 54 - CH1_SHIFT.x, pz - (24 + CH1_SHIFT.z)) < 5.4) continue;
        if (Math.hypot(px + 65 - CH1_SHIFT.x, pz - (14 + CH1_SHIFT.z)) < 8.6) continue;
        if (Math.hypot(px + 75.5 - CH1_SHIFT.x, pz - (2.5 + CH1_SHIFT.z)) < 5.2) continue;
        if (rKey === 'chapter4' && pz < 49.5) continue;
        if (Math.hypot(px - (64 + CH3_SHIFT.x), pz - (44 + CH3_SHIFT.z)) < 12.8) continue;
        if (SIGNPOST_COORDS.some((s) => Math.hypot(px - s.x, pz - s.z) < 2.2)) continue;
        if (CHECKPOINT_COORDS.some((c) => Math.hypot(px - c.x, pz - c.z) < 2.4)) continue;
        if (VISTA_LOOKOUTS.some((v) => Math.hypot(px - v.x, pz - v.z) < 4.5)) continue;
        const py = getTerrainHeight(px, pz);
        if (py < 2.2) continue;
        pavers.push({
          x: px,
          y: py + 0.04,
          z: pz,
          scaleX: 0.78 + rand() * 0.42,
          scaleZ: 0.74 + rand() * 0.38,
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
  const paversInst = new THREE.InstancedMesh(paverGeo, paverMat, pavers.length);
  paversInst.receiveShadow = true;
  const cPaverWarm = new THREE.Color(0xc5b89e);
  const cPaverMoss = new THREE.Color(0x969e87);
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

    // 1. Stone collar footing
    const baseStone = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.42, 0.56, 0.42, 7)), signStoneBaseMat);
    baseStone.position.y = 0.2;
    baseStone.castShadow = castShadows;
    baseStone.receiveShadow = true;
    postGroup.add(baseStone);

    // 2. Timber post
    const postH = 3.05;
    const post = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.14, 0.19, postH, 7)), signPostWoodMat);
    post.position.y = postH * 0.5 + 0.12;
    post.castShadow = castShadows;
    post.receiveShadow = true;
    postGroup.add(post);

    // 3. Pitched cap
    const cap = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(0.28, 0.34, 6)), signPostWoodMat);
    cap.position.y = postH + 0.26;
    cap.castShadow = castShadows;
    postGroup.add(cap);

    // 4. Directional Azerbaijani boards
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

    // 5. Iron bracket + swaying amber trail lantern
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

  // Hub crossroads & Chapter 1 -> Chapter 2 junction signposts (from shared SIGNPOST_COORDS)
  createSignpost(SIGNPOST_COORDS[0].x, SIGNPOST_COORDS[0].z, [
    { labelAz: 'Meşə Cığırı', accentHex: '#9ee878', yaw: Math.PI - 0.35, yHeight: 2.38 },
  ]);
  createSignpost(SIGNPOST_COORDS[1].x, SIGNPOST_COORDS[1].z, [
    { labelAz: 'Göbələk Mağarası', accentHex: '#5ff2dd', yaw: 0.16, yHeight: 2.38 },
  ]);
  createSignpost(SIGNPOST_COORDS[2].x, SIGNPOST_COORDS[2].z, [
    { labelAz: 'Vulkan Zirvəsi', accentHex: '#ff8a4c', yaw: Math.PI * 0.5, yHeight: 2.38 },
  ]);
  createSignpost(SIGNPOST_COORDS[3].x, SIGNPOST_COORDS[3].z, [
    { labelAz: 'Sallanma Kanyonu', accentHex: '#7be3ff', yaw: Math.PI * 0.5 - 0.1, yHeight: 2.52 },
    { labelAz: 'Meşə Fənəri', accentHex: '#ffe07d', yaw: Math.PI - 0.45, yHeight: 1.82 },
  ]);

  // =========================================================================
  // 2B. 4 HANDCRAFTED SCENIC VISTA LOOKOUTS ALONG THE EXPANDED TRAILS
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

    // Stone terrace footing + wooden viewing deck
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

    // Front panoramic railing posts & crossbars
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

    // Scenic viewing compass plinth in front center
    const plinth = new THREE.Mesh(plinthGeo, signStoneBaseMat);
    plinth.position.set(0, 0.96, -1.05);
    vg.add(plinth);
    const scope = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.11, 0.14, 0.56, 8)), signIronMat);
    scope.rotation.x = Math.PI / 2 - 0.16;
    scope.position.set(0, 1.62, -1.08);
    vg.add(scope);

    // Floating diamond crystal discovery beacon above the compass plinth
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

    // Cozy corner lantern post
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
  // 3. MAGIC RUNE WAYSTONES (REACTIVE TO LIT LANTERNS & SEQUENTIAL WAVES)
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
      [-23.5, 96.5],
      [-45.0, 84.5],
      [-68.0, 69.5],
      [-83.0, 56.5],
      [-104.5, 34.5],
      [-117.0, 20.5],
    ],
    chapter2: [
      [-92.5, 31.0],
      [-94.5, 8.5],
      [-93.0, -14.5],
      [-89.5, -40.0],
      [-87.5, -58.5],
      [-83.0, -74.5],
    ],
    chapter3: [
      [23.0, 99.0],
      [44.0, 92.5],
      [64.5, 84.5],
      [79.5, 77.5],
      [95.5, 71.5],
    ],
    chapter4: [
      [-4.2, 91.0],
      [4.2, 79.0],
      [-4.2, 67.5],
      [4.2, 57.5],
      [6.2, 39.5],
      [-6.2, 29.5],
      [6.2, 19.5],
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

  // =========================================================================
  // 4. CONCEPT-ART ORGANIC FOREST CANOPIES (OAKS ~62%, AUTUMN ~26%, PINES ~12%)
  //    + VOLCANIC CHARRED TREES ("Vulkan Ağacı", ~26 around Ch4 outer slopes)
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
  const maxPineTarget = Math.max(12, Math.round(treeCount * 0.125));
  const maxBroadleafTarget = Math.max(1, treeCount - maxPineTarget);

  for (let i = 0; i < 5200 && broadleafPlacements.length + pinePlacements.length < treeCount; i++) {
    const a = rand() * Math.PI * 2;
    const r = 20 + Math.sqrt(rand()) * 148;
    const tx = Math.cos(a) * r;
    const tz = Math.sin(a) * r;
    const ty = getTerrainHeight(tx, tz);
    if (
      ty < 2.3 ||
      ty > 27.5 ||
      isInObstacleKeepOut(tx, tz, 1.0) ||
      Math.abs(getTerrainHeight(tx + 1.5, tz) - ty) + Math.abs(getTerrainHeight(tx, tz + 1.5) - ty) > 2.05
    ) {
      continue;
    }

    // Chapter 2 NW misty canyon ridges & high coastal cliffs favor alpine pines (~12%)
    const inCanyonRidge = (tx < -26 && tz < -14) || ty > 18.8;
    const wantsPine =
      pinePlacements.length < maxPineTarget &&
      ((inCanyonRidge && rand() < 0.72) || (!inCanyonRidge && ty > 15.0 && rand() < 0.12));

    if (wantsPine) {
      pinePlacements.push({
        x: tx,
        y: ty - 0.35,
        z: tz,
        scale: 1.04 + rand() * 0.96,
        scaleY: 1.02 + rand() * 0.22,
        rotY: rand() * Math.PI * 2,
        tint: rand(),
        kind: 'pine',
      });
    } else if (broadleafPlacements.length < maxBroadleafTarget) {
      // Harmonious storybook mix: ~62% Qədim Mamırlı Palıd (Oak), ~26% Payız Ağacı (Autumn)
      // Gently clustered via noise around Hub & Chapter 1 for painterly warm/cool groves
      const groveNoise = valueNoise2D(tx * 0.036 + 5.7, tz * 0.036 - 3.9);
      const inWarmZone = tz > -16 && tx < 92;
      const autumnChance = inWarmZone ? (groveNoise > 0.52 ? 0.58 : 0.16) : 0.18;
      const isAutumn = rand() < autumnChance;
      broadleafPlacements.push({
        x: tx,
        y: ty - 0.32,
        z: tz,
        scale: 1.02 + rand() * 0.92,
        scaleY: isAutumn ? 0.96 + rand() * 0.22 : 0.92 + rand() * 0.24,
        rotY: rand() * Math.PI * 2,
        tint: rand(),
        kind: isAutumn ? 'autumn' : 'oak',
      });
    }
  }

  // 4A. Broadleaf Storybook Trees: Ancient Mossy Oak + Autumn Canopy Trees (2 InstancedMeshes total)
  const oakTrunkGeo = trackGeo(createGnarledOakTrunkGeometry());
  const oakCanopyGeo = trackGeo(createBillowingCanopyGeometry());

  const oakTrunkMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x724e35,
      vertexColors: true,
      normalMap: treeBarkMaps.normalMap,
      normalScale: new THREE.Vector2(0.95, 0.95),
      roughnessMap: treeBarkMaps.roughnessMap,
      roughness: 0.92,
      metalness: 0.03,
    }),
  );
  const oakCanopyMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      roughness: 0.8,
      metalness: 0.02,
    }),
  );
  applyFoliageWindAndRimShader(oakCanopyMat, shaderTime, 0.15, 0xffe99e, 0.24);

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

  const cOakDeep = new THREE.Color(0x316f37);
  const cOakMid = new THREE.Color(0x46883e);
  const cOakSun = new THREE.Color(0x63a146);
  const cAutumnOchre = new THREE.Color(0xe08d2e);
  const cAutumnBurnt = new THREE.Color(0xd66a22);
  const cAutumnGold = new THREE.Color(0xebb33a);
  const cBarkWarm = new THREE.Color(0xffffff);
  const cBarkDark = new THREE.Color(0xd8cbc0);

  for (let idx = 0; idx < broadleafPlacements.length; idx++) {
    const p = broadleafPlacements[idx];
    dummy.position.set(p.x, p.y, p.z);
    dummy.rotation.set(0, p.rotY, 0);
    dummy.scale.set(p.scale, p.scale * p.scaleY, p.scale);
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
  }
  oakTrunksInst.instanceMatrix.needsUpdate = true;
  oakCanopiesInst.instanceMatrix.needsUpdate = true;
  if (oakTrunksInst.instanceColor) oakTrunksInst.instanceColor.needsUpdate = true;
  if (oakCanopiesInst.instanceColor) oakCanopiesInst.instanceColor.needsUpdate = true;
  oakTrunksInst.computeBoundingSphere();
  oakCanopiesInst.computeBoundingSphere();
  group.add(oakTrunksInst, oakCanopiesInst);

  // 4B. Stylized Softer Coastal / Canyon Pines (~12% near Chapter 2 cliff ridges)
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
      // Soften cone skirt with subtle organic bough undulation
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

  const pineTrunkGeo = trackGeo(new THREE.CylinderGeometry(0.24, 0.5, 3.4, 7));
  pineTrunkGeo.translate(0, 1.7, 0);

  const pineTierLow = new THREE.ConeGeometry(2.15, 3.6, 8, 2);
  pineTierLow.translate(0, 3.8, 0);
  applyCanopyVertexAo(pineTierLow, 2.0, 5.6, 0.54, 1.04);

  const pineTierMid = new THREE.ConeGeometry(1.68, 3.15, 8, 2);
  pineTierMid.translate(0, 5.6, 0);
  applyCanopyVertexAo(pineTierMid, 4.0, 7.2, 0.62, 1.08);

  const pineTierHigh = new THREE.ConeGeometry(1.16, 2.65, 8, 2);
  pineTierHigh.translate(0, 7.25, 0);
  applyCanopyVertexAo(pineTierHigh, 5.9, 8.6, 0.72, 1.15);

  const pineCanopyGeo = trackGeo(mergeStylizedGeometries([pineTierLow, pineTierMid, pineTierHigh], false));
  const pineTrunkMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x5c402c,
      normalMap: treeBarkMaps.normalMap,
      normalScale: new THREE.Vector2(0.95, 0.95),
      roughnessMap: treeBarkMaps.roughnessMap,
      roughness: 0.92,
      metalness: 0.03,
    }),
  );
  const pineCanopyMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      roughness: 0.8,
      metalness: 0.02,
    }),
  );
  applyFoliageWindAndRimShader(pineCanopyMat, shaderTime, 0.18, 0xcff5a6, 0.24);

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

  const cPineDeep = new THREE.Color(0x23563d);
  const cPineMid = new THREE.Color(0x34724a);
  const cPineBright = new THREE.Color(0x4c8c57);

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

  // 4C. Volcanic Charred Trees ("Vulkan Ağacı" — ~26 instanced trees around Ch4 outer slopes)
  const volcanicTreeGeos = createVolcanicTreeGeometries();
  const volcanicTrunkGeo = trackGeo(volcanicTreeGeos.trunkGeo);
  const volcanicEmberGeo = trackGeo(volcanicTreeGeos.emberTuftsGeo);

  const volcanicTrunkMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x2a2222,
      vertexColors: true,
      normalMap: treeBarkMaps.normalMap,
      normalScale: new THREE.Vector2(1.05, 1.05),
      roughnessMap: treeBarkMaps.roughnessMap,
      roughness: 0.94,
      metalness: 0.06,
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
  for (let i = 0; i < 900 && volcanicTrees.length < 26; i++) {
    const a = rand() * Math.PI * 2;
    const r = 35.5 + rand() * 28.5;
    const vx = Math.cos(a) * r;
    const vz = -4 + Math.sin(a) * r;
    if (isInObstacleKeepOut(vx, vz, 1.2)) {
      continue;
    }
    const vy = getTerrainHeight(vx, vz);
    if (vy < 11.5 || vy > 41.0) {
      continue;
    }
    const slopeCheck =
      Math.abs(getTerrainHeight(vx + 1.5, vz) - vy) + Math.abs(getTerrainHeight(vx, vz + 1.5) - vy);
    if (slopeCheck > 3.1) {
      continue;
    }
    volcanicTrees.push({
      x: vx,
      y: vy - 0.35,
      z: vz,
      scale: 0.95 + rand() * 0.72,
      rotY: rand() * Math.PI * 2,
      tiltX: (rand() - 0.5) * 0.16,
      tiltZ: (rand() - 0.5) * 0.16,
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
  // 5. WILDFLOWERS (340) & FOREST FERN TUFTS (240) WITH WIND SWAY SHADER
  // =========================================================================
  interface FloraNode {
    x: number;
    y: number;
    z: number;
    scale: number;
    rotY: number;
    colorHex: number;
  }
  const flowerPalette = [0xffe066, 0xff8c6b, 0xcab6ff, 0xfff6dc, 0xffb3c1];
  const flowers: FloraNode[] = [];
  for (let i = 0; i < 1800 && flowers.length < 340; i++) {
    const nearHub = i < 300;
    const a = rand() * Math.PI * 2;
    const r = nearHub ? 10.0 + rand() * 32 : 22 + Math.sqrt(rand()) * 140;
    const fx = Math.cos(a) * r;
    const fz = nearHub ? 62 + HUB_SHIFT.z + Math.sin(a) * r : Math.sin(a) * r;
    const fy = getTerrainHeight(fx, fz);
    if (fy < 2.3 || fy > 22 || getTerrainNormalTuple(fx, fz)[1] < 0.88 || isInFloraKeepOut(fx, fz)) {
      continue;
    }
    flowers.push({
      x: fx,
      y: fy,
      z: fz,
      scale: 0.72 + rand() * 0.68,
      rotY: rand() * Math.PI * 2,
      colorHex: flowerPalette[Math.floor(rand() * flowerPalette.length)],
    });
  }

  const stemGeo = trackGeo(new THREE.CylinderGeometry(0.045, 0.11, 0.42, 5));
  stemGeo.translate(0, 0.17, 0);
  const blossomGeo = trackGeo(new THREE.DodecahedronGeometry(0.17, 0));
  blossomGeo.translate(0, 0.42, 0);
  const stemMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x3b7638, roughness: 0.86 }));
  const blossomMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.54 }));
  applyFoliageWindAndRimShader(stemMat, shaderTime, 0.12, 0xd8f59a, 0.16);
  applyFoliageWindAndRimShader(blossomMat, shaderTime, 0.16, 0xfff6cc, 0.22);

  const flowerStemsInst = new THREE.InstancedMesh(stemGeo, stemMat, flowers.length);
  const flowerHeadsInst = new THREE.InstancedMesh(blossomGeo, blossomMat, flowers.length);
  for (let i = 0; i < flowers.length; i++) {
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

  // Fern tufts along meadow & trail edges (skip steep cliff walls)
  const ferns: FloraNode[] = [];
  for (let i = 0; i < 1800 && ferns.length < 240; i++) {
    const a = rand() * Math.PI * 2;
    const r = 18 + Math.sqrt(rand()) * 144;
    const fx = Math.cos(a) * r;
    const fz = Math.sin(a) * r;
    const fy = getTerrainHeight(fx, fz);
    if (fy < 2.2 || fy > 24 || getTerrainNormalTuple(fx, fz)[1] < 0.89 || isInFloraKeepOut(fx, fz)) {
      continue;
    }
    ferns.push({
      x: fx,
      y: fy,
      z: fz,
      scale: 0.72 + rand() * 0.8,
      rotY: rand() * Math.PI * 2,
      colorHex: rand() > 0.5 ? 0x3b7a3d : 0x529146,
    });
  }
  const fernGeo = trackGeo(new THREE.ConeGeometry(0.54, 0.44, 6));
  fernGeo.scale(1.12, 0.62, 1.12);
  fernGeo.translate(0, 0.14, 0);
  const fernMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.84 }));
  applyFoliageWindAndRimShader(fernMat, shaderTime, 0.14, 0xdcf79e, 0.2);
  const fernsInst = new THREE.InstancedMesh(fernGeo, fernMat, ferns.length);
  for (let i = 0; i < ferns.length; i++) {
    const f = ferns[i];
    dummy.position.set(f.x, f.y - 0.12, f.z);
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
  // 6. BIOME ROCKS: MAMIRLI MEŞƏ QAYASI (200), COASTAL STACKS (60),
  //    MAĞARA BÜLLUR QAYASI (~18), AND VULKAN BAZALT DAŞI (~22)
  // =========================================================================
  const mossyRockGeo = trackGeo(createBoulderGeometry(true));
  const seaRockGeo = trackGeo(createBoulderGeometry(false));
  const rockMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      normalMap: rockMaps.normalMap,
      normalScale: new THREE.Vector2(0.88, 0.88),
      roughnessMap: rockMaps.roughnessMap,
      roughness: 0.9,
      metalness: 0.05,
    }),
  );

  // 6A. Forest Mossy Boulders ("Mamırlı Meşə Qayası") — upright so mossy top caps face skyward
  const forestRocksInst = new THREE.InstancedMesh(mossyRockGeo, rockMat, 200);
  forestRocksInst.castShadow = castShadows;
  forestRocksInst.receiveShadow = true;
  const cMossRockLight = new THREE.Color(0xffffff);
  const cMossRockWarm = new THREE.Color(0xe6e8de);

  let placedForestRocks = 0;
  for (let i = 0; i < 1400 && placedForestRocks < 200; i++) {
    const a = rand() * Math.PI * 2;
    const r = 22 + rand() * 140;
    const rx = Math.cos(a) * r;
    const rz = Math.sin(a) * r;
    if (isInObstacleKeepOut(rx, rz, 0.6)) {
      continue;
    }
    // Leave Chapter 4 volcanic slopes for Vulkan Bazalt Daşı
    if (Math.hypot(rx, rz + 4) < 56) {
      continue;
    }
    const ry = getTerrainHeight(rx, rz);
    if (ry < 1.8 || ry > 26.5) {
      continue;
    }
    const sc = 1.15 + rand() * 2.65;
    dummy.position.set(rx, ry - sc * 0.14, rz);
    // Keep mostly upright so mossy green top cap always sits naturally on top
    dummy.rotation.set((rand() - 0.5) * 0.28, rand() * Math.PI * 2, (rand() - 0.5) * 0.28);
    dummy.scale.set(sc * (0.85 + rand() * 0.45), sc * (0.64 + rand() * 0.24), sc * (0.85 + rand() * 0.45));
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

  // 6B. Coastal Sea Rocks (60 weathered stacks framing the shoreline)
  const seaRocksInst = new THREE.InstancedMesh(seaRockGeo, rockMat, 60);
  seaRocksInst.castShadow = castShadows;
  seaRocksInst.receiveShadow = true;
  const cSeaRockLight = new THREE.Color(0xd2d8d6);
  const cSeaRockDark = new THREE.Color(0x9ca6a8);
  for (let i = 0; i < 60; i++) {
    const a = rand() * Math.PI * 2;
    const r = 178 + rand() * 48;
    const rx = Math.cos(a) * r;
    const rz = Math.sin(a) * r;
    const sc = 4.2 + rand() * 6.5;
    dummy.position.set(rx, -0.5, rz);
    dummy.rotation.set((rand() - 0.5) * 0.8, rand() * Math.PI * 2, (rand() - 0.5) * 0.8);
    dummy.scale.set(sc * (0.8 + rand() * 0.5), sc * 1.45, sc * (0.8 + rand() * 0.5));
    dummy.updateMatrix();
    seaRocksInst.setMatrixAt(i, dummy.matrix);
    seaRocksInst.setColorAt(i, instColor.copy(cSeaRockLight).lerp(cSeaRockDark, rand()));
  }
  seaRocksInst.instanceMatrix.needsUpdate = true;
  if (seaRocksInst.instanceColor) seaRocksInst.instanceColor.needsUpdate = true;
  seaRocksInst.computeBoundingSphere();
  group.add(seaRocksInst);

  // 6C. Chapter 3 Crystal Cave Rocks ("Mağara Büllur Qayası" — ~18 around cavern perimeter & entrance)
  const crystalSpikeGeo = trackGeo(createCrystalSpikeClusterGeometry());
  const crystalRockMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x354858,
      normalMap: rockMaps.normalMap,
      normalScale: new THREE.Vector2(0.95, 0.95),
      roughnessMap: rockMaps.roughnessMap,
      roughness: 0.86,
      metalness: 0.08,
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
  const caveCenterX = 64 + CH3_SHIFT.x;
  const caveCenterZ = 44 + CH3_SHIFT.z;
  for (let i = 0; i < 420 && crystalRocks.length < 18; i++) {
    // First 6 flank outside the West entrance throat; remaining 12 ring the cavern perimeter
    let cx = 0;
    let cz = 0;
    if (crystalRocks.length < 6) {
      const side = crystalRocks.length % 2 === 0 ? 1 : -1;
      cx = 82 + rand() * 14;
      cz = 70.5 + side * (10.5 + rand() * 4.5);
    } else {
      const a = rand() * Math.PI * 2;
      const r = 23.5 + rand() * 13.5;
      cx = caveCenterX + Math.cos(a) * r;
      cz = caveCenterZ + Math.sin(a) * r;
    }
    if (isInObstacleKeepOut(cx, cz, 0.5)) {
      continue;
    }
    const cy = getTerrainHeight(cx, cz);
    if (cy < 2.2) {
      continue;
    }
    const sc = 1.15 + rand() * 1.25;
    crystalRocks.push({
      x: cx,
      y: cy - sc * 0.18,
      z: cz,
      sx: sc * (0.9 + rand() * 0.35),
      sy: sc * (0.76 + rand() * 0.25),
      sz: sc * (0.9 + rand() * 0.35),
      rotY: rand() * Math.PI * 2,
      tiltX: (rand() - 0.5) * 0.22,
      tiltZ: (rand() - 0.5) * 0.22,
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

  // 6D. Chapter 4 Magma-Cracked Volcanic Basalt Rocks ("Vulkan Bazalt Daşı" — ~22 around Ch4 flanks)
  const magmaSeamGeo = trackGeo(createMagmaSeamGeometry());
  const basaltRockMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x302629,
      normalMap: rockMaps.normalMap,
      normalScale: new THREE.Vector2(1.05, 1.05),
      roughnessMap: rockMaps.roughnessMap,
      roughness: 0.9,
      metalness: 0.1,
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
  for (let i = 0; i < 650 && basaltRocks.length < 22; i++) {
    const a = rand() * Math.PI * 2;
    const r = 34.8 + rand() * 30.0;
    const bx = Math.cos(a) * r;
    const bz = -4 + Math.sin(a) * r;
    if (isInObstacleKeepOut(bx, bz, 0.6)) {
      continue;
    }
    const by = getTerrainHeight(bx, bz);
    if (by < 9.5 || by > 43.0) {
      continue;
    }
    const sc = 1.2 + rand() * 1.65;
    basaltRocks.push({
      x: bx,
      y: by - sc * 0.18,
      z: bz,
      sx: sc * (0.9 + rand() * 0.4),
      sy: sc * (0.72 + rand() * 0.28),
      sz: sc * (0.9 + rand() * 0.4),
      rotY: rand() * Math.PI * 2,
      tiltX: (rand() - 0.5) * 0.35,
      tiltZ: (rand() - 0.5) * 0.35,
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
  // 7. CAVE GLOWING MUSHROOMS (46)
  // =========================================================================
  const caveMushGeo = trackGeo(new THREE.SphereGeometry(0.95, 9, 6, 0, Math.PI * 2, 0, Math.PI * 0.55));
  caveMushGeo.scale(1, 0.65, 1);
  const caveMushMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x42f0d4,
      emissive: 0x17b8a2,
      emissiveIntensity: 1.15,
      roughness: 0.3,
    }),
  );
  const caveMushCount = 46;
  const caveMushInst = new THREE.InstancedMesh(caveMushGeo, caveMushMat, caveMushCount);
  for (let i = 0; i < caveMushCount; i++) {
    const a = rand() * Math.PI * 2;
    const r = 2.5 + rand() * 14;
    const mx = 64 + CH3_SHIFT.x + Math.cos(a) * r;
    const mz = 44 + CH3_SHIFT.z + Math.sin(a) * r;
    const my = getTerrainHeight(mx, mz);
    const sc = 0.45 + rand() * 1.15;
    dummy.position.set(mx, my + 0.7 * sc, mz);
    dummy.rotation.set((rand() - 0.5) * 0.3, rand() * 6, (rand() - 0.5) * 0.3);
    dummy.scale.setScalar(sc);
    dummy.updateMatrix();
    caveMushInst.setMatrixAt(i, dummy.matrix);
  }
  caveMushInst.instanceMatrix.needsUpdate = true;
  group.add(caveMushInst);

  // =========================================================================
  // 8. EXPANDED BIOME AMBIENT PARTICLES (144 delicate luminous motes)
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
      bx = (rand() - 0.5) * 26;
      by = 54 + rand() * 22;
      bz = -8 + (rand() - 0.5) * 26;
      hex = i % 3 === 0 ? 0xffb84d : 0xff6b26;
    } else if (i < 56) {
      type = 'ash';
      bx = (rand() - 0.5) * 32;
      by = 56 + rand() * 18;
      bz = -6 + (rand() - 0.5) * 32;
      hex = 0x9e7d70;
    } else if (i < 82) {
      type = 'mist';
      bx = -35 + CH2_SHIFT.x + (rand() - 0.5) * 14;
      by = 0.8 + rand() * 9.5;
      bz = -46 + CH2_SHIFT.z + (rand() - 0.5) * 14;
      hex = 0xdff8ff;
    } else if (i < 116) {
      type = 'spore';
      const ca = rand() * Math.PI * 2;
      const cr = 1.5 + rand() * 13.5;
      bx = 64 + CH3_SHIFT.x + Math.cos(ca) * cr;
      by = caveFloorY + 1.2 + rand() * 7.5;
      bz = 44 + CH3_SHIFT.z + Math.sin(ca) * cr;
      hex = i % 2 === 0 ? 0x5ff7e2 : 0x9cf7ff;
    } else {
      type = 'firefly';
      bx = (rand() - 0.5) * 44;
      by = 8.4 + rand() * 6.5;
      bz = 56 + HUB_SHIFT.z + (rand() - 0.5) * 32;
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
    // Warm sunlit shafts framing Hub Ancient Tree & meadow
    { x: -7.5, z: 58 + HUB_SHIFT.z, h: 15, rx: 0.24, rz: -0.22, mat: sunShaftMat },
    { x: 9.5, z: 54 + HUB_SHIFT.z, h: 16, rx: 0.22, rz: -0.25, mat: sunShaftMat },
    // Forest Trail glade sunbeams (Chapter 1)
    { x: -34 + CH1_SHIFT.x, z: 32 + CH1_SHIFT.z, h: 15, rx: 0.25, rz: -0.22, mat: sunShaftMat },
    { x: -65 + CH1_SHIFT.x, z: 14 + CH1_SHIFT.z, h: 16, rx: 0.22, rz: -0.26, mat: sunShaftMat },
    // Waterfall Canyon misty turquoise beams (Chapter 2)
    { x: -34 + CH2_SHIFT.x, z: -43 + CH2_SHIFT.z, h: 18, rx: 0.2, rz: -0.2, mat: canyonShaftMat },
    { x: -49 + CH2_SHIFT.x, z: -56 + CH2_SHIFT.z, h: 18, rx: 0.2, rz: -0.22, mat: canyonShaftMat },
    // Bioluminescent shafts inside Chapter 3 Mushroom Cave
    { x: 60 + CH3_SHIFT.x, z: 45 + CH3_SHIFT.z, h: 10, rx: 0.12, rz: -0.1, mat: caveShaftMat },
    { x: 67 + CH3_SHIFT.x, z: 43 + CH3_SHIFT.z, h: 10, rx: -0.1, rz: 0.12, mat: caveShaftMat },
  ];
  for (const s of shaftSpecs) {
    const gy = getTerrainHeight(s.x, s.z);
    const beam = new THREE.Mesh(shaftGeo, s.mat);
    beam.position.set(s.x, gy + s.h, s.z);
    beam.rotation.set(s.rx, 0, s.rz);
    beam.renderOrder = 2;
    group.add(beam);
  }

  // Low-lying soft volumetric valley mist banks over canyon & coastal coves (soft radial falloff)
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
      opacity: 0.45,
      depthWrite: false,
    }),
  );
  const valleyMistNodes: Array<{ mesh: THREE.Mesh; bx: number; bz: number; phase: number; radius: number }> = [];
  const mistCoords: ReadonlyArray<[number, number, number, number]> = [
    [-35 + CH2_SHIFT.x, 1.05, -46 + CH2_SHIFT.z, 17],
    [-46 + CH2_SHIFT.x, 0.85, -56 + CH2_SHIFT.z, 14],
    [-65 + CH1_SHIFT.x, 4.4, 14 + CH1_SHIFT.z, 13],
    [120, 2.2, -45, 22],
    [-125, 2.1, 75, 20],
    [35, 2.2, 138, 18],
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
  // 12. INSTANCED WIND-SWAYING & PLAYER-REACTIVE GRASS COVER
  // =========================================================================
  const playerPosUniform = { value: new THREE.Vector3(0, 10, 62 + HUB_SHIFT.z) };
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
  const cGrassMeadow = new THREE.Color(0x458038);
  const cGrassSunlit = new THREE.Color(0x7cb346);
  const cGrassLush = new THREE.Color(0x346a34);
  const cGrassCanyon = new THREE.Color(0x377a52);
  const cGrassTmp = new THREE.Color();

  const tryPlaceGrass = (gx: number, gz: number, requirePathEdge: boolean): boolean => {
    if (grassPlacements.length >= maxGrassCount) return false;
    // Skip Chapter 3 cave interior & Chapter 4 volcanic peak
    if (Math.hypot(gx - 108, gz - 68) < 24) return false;
    if (Math.hypot(gx, gz + 4) < 48) return false;
    if (isInFloraKeepOut(gx, gz)) return false;

    const pm = getPathMask(gx, gz);
    if (requirePathEdge && (pm < 0.03 || pm > 0.32)) return false;

    const gy = getTerrainHeight(gx, gz);
    if (gy < SEA_LEVEL + 1.0 || gy > 27) return false;

    const [nx, ny, nz] = getTerrainNormalTuple(gx, gz);
    if (ny < 0.88) return false;

    const nBiome = valueNoise2D(gx * 0.068 + 11.4, gz * 0.068 - 7.2);
    const nPatch = valueNoise2D(gx * 0.21 - 4.1, gz * 0.21 + 9.6);
    cGrassTmp.copy(cGrassMeadow).lerp(cGrassSunlit, nBiome * 0.68 + nPatch * 0.22);
    if (nBiome < 0.36) {
      cGrassTmp.lerp(cGrassLush, (0.36 - nBiome) * 1.15);
    }
    if (gx < -45 && gz < -15) {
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
      scaleY: (0.78 + grassRand() * 0.58) * edgeScale,
      rotY: grassRand() * Math.PI * 2,
      colorHex: cGrassTmp.getHex(),
    });
    return true;
  };

  if (maxGrassCount > 0) {
    // Pass 1 (~45%): Dense lush clusters framing path borders (getPathMask in 0.03..0.32)
    const pathTarget = Math.floor(maxGrassCount * 0.45);
    const grassRoutes: ReadonlyArray<WaystoneRouteId> = ['chapter1', 'chapter2', 'chapter3', 'chapter4'];
    for (let pass = 0; pass < 3 && grassPlacements.length < pathTarget; pass++) {
      for (const rKey of grassRoutes) {
        for (const [ax, az, bx, bz] of ROUTE_PATHS[rKey]) {
          if (grassPlacements.length >= pathTarget) break;
          const segLen = Math.hypot(bx - ax, bz - az);
          const steps = Math.max(4, Math.floor(segLen / 1.9));
          const perpX = -(bz - az) / (segLen || 1);
          const perpZ = (bx - ax) / (segLen || 1);
          for (let s = 0; s <= steps && grassPlacements.length < pathTarget; s++) {
            const t = (s + grassRand() * 0.85) / (steps + 1);
            const cx = ax + (bx - ax) * t;
            const cz = az + (bz - az) * t;
            for (const side of [-1, 1]) {
              if (grassPlacements.length >= pathTarget) break;
              const offset = 4.5 + grassRand() * 2.55;
              const bxEdge = cx + perpX * side * offset;
              const bzEdge = cz + perpZ * side * offset;
              if (tryPlaceGrass(bxEdge, bzEdge, true)) {
                // Cluster companion tuft right beside the path border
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

    // Pass 2 (~30%): Lush sunlit meadows across Hub, Chapter 1 & Chapter 2
    const biomeMeadowTarget = Math.floor(maxGrassCount * 0.76);
    const meadowCenters: ReadonlyArray<[number, number, number, number]> = [
      [0, 62 + HUB_SHIFT.z, 11, 56], // Hub sunlit meadow
      [-86, 42, 6, 54], // Chapter 1 forest glades
      [-86, -30, 6, 62], // Chapter 2 canyon ridge meadows
    ];
    for (let i = 0; i < maxGrassCount * 4 && grassPlacements.length < biomeMeadowTarget; i++) {
      const [mx, mz, minR, maxR] = meadowCenters[i % meadowCenters.length];
      const a = grassRand() * Math.PI * 2;
      const r = minR + Math.sqrt(grassRand()) * (maxR - minR);
      const gx = mx + Math.cos(a) * r;
      const gz = mz + Math.sin(a) * r;
      if (tryPlaceGrass(gx, gz, false) && grassPlacements.length < biomeMeadowTarget && grassRand() > 0.48) {
        tryPlaceGrass(gx + (grassRand() - 0.5) * 1.7, gz + (grassRand() - 0.5) * 1.7, false);
      }
    }

    // Pass 3 (remaining): Open sunlit island meadows
    for (let i = 0; i < maxGrassCount * 8 && grassPlacements.length < maxGrassCount; i++) {
      const a = grassRand() * Math.PI * 2;
      const r = 22 + Math.sqrt(grassRand()) * 134;
      const gx = Math.cos(a) * r;
      const gz = Math.sin(a) * r;
      tryPlaceGrass(gx, gz, false);
    }

    // Deterministic Fisher-Yates shuffle so quality density presets thin grass evenly everywhere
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
  // 14. LIVING WORLD WILDLIFE & ATMOSPHERIC AIR ("CANLILIQ HİSSİ")
  //     - 36 Fluttering Butterflies (Hub, Ch1 trails, wildflower patches)
  //     - 14 Soaring Island Birds (coast, canyon waterfall, volcano ridges)
  //     - 110 Drifting Golden Leaves (55) & Sunlit Forest Pollen Motes (55)
  //     - 28 Chapter 2 Waterfall Luminous Mist Spray Puffs
  // =========================================================================
  const butterflyCount = 36;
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
    [-26, 94],
    [-46, 82],
    [-68, 68],
    [-86, 48],
    [-104, 34],
    [-112, 24],
  ];
  const butterflies: ButterflyNode[] = [];
  for (let i = 0; i < butterflyCount; i++) {
    let bx = 0;
    let bz = 104;
    if (i < 14) {
      // Hub sunlit clearing & flower beds
      const a = rand() * Math.PI * 2;
      const r = 6.5 + rand() * 22;
      bx = Math.cos(a) * r;
      bz = 62 + HUB_SHIFT.z + Math.sin(a) * r;
    } else if (i < 26) {
      // Chapter 1 trails & forest glades
      const spot = ch1ButterflySpots[(i - 14) % ch1ButterflySpots.length];
      bx = spot[0] + (rand() - 0.5) * 14;
      bz = spot[1] + (rand() - 0.5) * 14;
    } else if (flowers.length > 0) {
      // Directly over wildflower patches
      const fl = flowers[Math.floor(((i - 26) / 10) * flowers.length) % flowers.length];
      bx = fl.x + (rand() - 0.5) * 3.5;
      bz = fl.z + (rand() - 0.5) * 3.5;
    } else {
      bx = (rand() - 0.5) * 28;
      bz = 98 + (rand() - 0.5) * 22;
    }
    const groundY = Math.max(SEA_LEVEL + 1.8, getTerrainHeight(bx, bz));
    const pathYaw = rand() * Math.PI * 2;
    butterflies.push({
      cx: bx,
      cy: groundY + 1.15 + rand() * 1.95,
      cz: bz,
      rx: 1.9 + rand() * 2.6,
      rz: 1.5 + rand() * 2.2,
      cosYaw: Math.cos(pathYaw),
      sinYaw: Math.sin(pathYaw),
      speed: 0.65 + rand() * 0.55,
      flapSpeed: 10.5 + rand() * 5.0,
      phase: rand() * Math.PI * 2,
      scale: 0.78 + rand() * 0.52,
    });
    butterflyInst.setColorAt(i, instColor.setHex(butterflyPalette[i % butterflyPalette.length]));
  }
  if (butterflyInst.instanceColor) butterflyInst.instanceColor.needsUpdate = true;
  group.add(butterflyInst);

  // Soaring Island Birds (14 gliding silhouettes over coast, canyon waterfall & volcano ridges)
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
    let cz = 0;
    let baseY = 34;
    let rx = 70;
    let rz = 62;
    if (i < 6) {
      // Circling gracefully over island coast & southern sunlit bays
      const sector = (i / 6) * Math.PI * 2;
      cx = Math.cos(sector) * 48;
      cz = Math.sin(sector) * 48;
      baseY = 26 + rand() * 14;
      rx = 34 + rand() * 34;
      rz = 28 + rand() * 30;
    } else if (i < 10) {
      // Soaring above Chapter 2 canyon waterfall & cliffs
      cx = -74 + (rand() - 0.5) * 18;
      cz = -82 + (rand() - 0.5) * 18;
      baseY = 31 + rand() * 14;
      rx = 22 + rand() * 18;
      rz = 20 + rand() * 16;
    } else {
      // High thermal glides around the volcano ridges
      cx = (rand() - 0.5) * 14;
      cz = -6 + (rand() - 0.5) * 14;
      baseY = 46 + rand() * 12;
      rx = 28 + rand() * 22;
      rz = 26 + rand() * 20;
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
      scale: 0.92 + rand() * 0.55,
      bobAmp: 1.4 + rand() * 1.8,
    });
    birdInst.setColorAt(i, instColor.setHex(i >= 10 ? 0xeae2d6 : 0xffffff));
  }
  if (birdInst.instanceColor) birdInst.instanceColor.needsUpdate = true;
  group.add(birdInst);

  // Drifting Golden Leaves (55) & Sunlit Forest Pollen Motes (55) = 110 instanced particles
  const driftingLeafCount = 55;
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
    const inHub = i < 28;
    const lx = inHub ? (rand() - 0.5) * 66 : -22 - rand() * 98;
    const lz = inHub ? 62 + HUB_SHIFT.z + (rand() - 0.5) * 52 : 14 + rand() * 88;
    const gy = Math.max(SEA_LEVEL + 2.0, getTerrainHeight(lx, lz));
    driftingLeaves.push({
      bx: lx,
      groundY: gy,
      bz: lz,
      fallHeight: 9.5 + rand() * 5.5,
      fallSpeed: 0.72 + rand() * 0.55,
      swayAmp: 1.6 + rand() * 1.9,
      phase: rand() * Math.PI * 2,
      scale: 0.78 + rand() * 0.62,
    });
    driftingLeavesInst.setColorAt(i, instColor.setHex(leafPalette[i % leafPalette.length]));
  }
  if (driftingLeavesInst.instanceColor) driftingLeavesInst.instanceColor.needsUpdate = true;
  group.add(driftingLeavesInst);

  const pollenCount = 55;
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
    const inHub = i < 28;
    const px = inHub ? (rand() - 0.5) * 60 : -24 - rand() * 94;
    const pz = inHub ? 62 + HUB_SHIFT.z + (rand() - 0.5) * 48 : 16 + rand() * 82;
    const gy = Math.max(SEA_LEVEL + 2.0, getTerrainHeight(px, pz));
    pollenMotes.push({
      bx: px,
      by: gy + 1.2 + rand() * 6.8,
      bz: pz,
      speed: 0.42 + rand() * 0.46,
      phase: rand() * Math.PI * 2,
      scale: 0.65 + rand() * 0.75,
    });
    pollenInst.setColorAt(i, instColor.setHex(pollenPalette[i % pollenPalette.length]));
  }
  if (pollenInst.instanceColor) pollenInst.instanceColor.needsUpdate = true;
  group.add(pollenInst);

  // Chapter 2 Waterfall Luminous Mist Spray Puffs (28 soft translucent mist plumes at plunge pool)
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
  const waterfallSprayOriginX = -35.6 + CH2_SHIFT.x;
  const waterfallSprayOriginZ = -47.2 + CH2_SHIFT.z;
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

  let lastElapsed = 0;

  scene.add(group);

  return {
    group,
    terrainMesh,
    oceanMesh,
    lights: { volcanoLight, caveLight },
    getHeight: getTerrainHeight,
    getNormal: getTerrainNormal,
    setGraphicsQuality: (quality: GraphicsQuality) => {
      const density = getGraphicsPreset(quality).grassDensity;
      grassInst.count = Math.max(
        0,
        Math.min(placedGrassCount, Math.round(placedGrassCount * density)),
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
      if (atmo?.playerPos) {
        playerPosUniform.value.set(atmo.playerPos.x, atmo.playerPos.y, atmo.playerPos.z);
      }

      // Sync Ocean shader with live sky/sun/fog atmosphere
      if (atmo?.sunDir) oceanUniforms.uSunDir.value.copy(atmo.sunDir);
      if (atmo?.skyColor) oceanUniforms.uSkyColor.value.copy(atmo.skyColor);
      if (atmo?.horizonColor) oceanUniforms.uHorizonColor.value.copy(atmo.horizonColor);
      if (atmo?.fogColor) oceanUniforms.uFogColor.value.copy(atmo.fogColor);
      if (atmo?.fogDensity !== undefined) oceanUniforms.uFogDensity.value = atmo.fogDensity;

      // Ocean surge & animated shore wave crests
      const seaY = SEA_LEVEL + Math.sin(elapsed * 1.1) * 0.14;
      oceanMesh.position.y = seaY;

      for (let i = 0; i < foamCount; i++) {
        const w = innerWaves[i];
        const wave = Math.sin(elapsed * 1.45 + w.phase);
        const r = w.baseR + wave * 1.15;
        const sc = w.scale * (0.92 + wave * 0.14);
        dummy.position.set(Math.cos(w.angle) * r, seaY + 0.08, Math.sin(w.angle) * r);
        dummy.rotation.set(0, w.angle, 0);
        dummy.scale.set(sc * 1.4, 1, sc * 0.72);
        dummy.updateMatrix();
        foamMesh.setMatrixAt(i, dummy.matrix);
      }
      foamMesh.instanceMatrix.needsUpdate = true;

      for (let i = 0; i < outerWaveCount; i++) {
        const w = outerWaves[i];
        const wave = Math.sin(elapsed * 1.25 + w.phase);
        const r = w.baseR + wave * 1.8;
        const sc = w.scale * (0.85 + Math.max(0, wave) * 0.28);
        dummy.position.set(Math.cos(w.angle) * r, seaY + 0.06, Math.sin(w.angle) * r);
        dummy.rotation.set(0, w.angle, 0);
        dummy.scale.set(sc * 1.85, 1, sc * 0.5);
        dummy.updateMatrix();
        outerWaveMesh.setMatrixAt(i, dummy.matrix);
      }
      outerWaveMesh.instanceMatrix.needsUpdate = true;

      // Lava, magma basalt seams, volcanic embers, waterfall flow, plunge foam & cave crystals
      const lavaPulse = Math.sin(elapsed * 3.2);
      lavaMat.emissiveIntensity = 1.6 + lavaPulse * 0.3;
      basaltMagmaMat.emissiveIntensity = 1.38 + lavaPulse * 0.28;
      volcanicEmberMat.emissiveIntensity = 0.96 + Math.sin(elapsed * 2.7 + 0.9) * 0.22;
      waterfallTex.offset.y = (waterfallTex.offset.y + dt * 1.65) % 1;
      waterfallMat.opacity = 0.78 + Math.sin(elapsed * 5) * 0.07;

      const plungePulse = 1 + Math.sin(elapsed * 3.4) * 0.09;
      plungeFoamRing.scale.set(plungePulse, plungePulse, 1);
      plungeFoamRing.rotation.z = elapsed * 0.55;
      plungeFoamInner.scale.setScalar(0.95 + Math.cos(elapsed * 4.1) * 0.08);
      const cavePulse = Math.sin(elapsed * 2.1);
      caveMushMat.emissiveIntensity = 0.52 + cavePulse * 0.12;
      crystalSpikeMat.emissiveIntensity = 0.76 + Math.sin(elapsed * 2.4 + 1.1) * 0.14;

      // Drift low-lying valley mist smoothly
      for (let i = 0; i < valleyMistNodes.length; i++) {
        const vm = valleyMistNodes[i];
        vm.mesh.position.x = vm.bx + Math.sin(elapsed * 0.18 + vm.phase) * 3.6;
        vm.mesh.position.z = vm.bz + Math.cos(elapsed * 0.14 + vm.phase) * 3.0;
      }

      // Biome-aware Rain / Canyon Drizzle particles following the player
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

      // Sway hanging signpost lanterns
      for (let i = 0; i < hangingLanterns.length; i++) {
        const hl = hangingLanterns[i];
        hl.pivot.rotation.z = Math.sin(elapsed * 2.1 + hl.phase) * 0.11;
        hl.pivot.rotation.x = Math.cos(elapsed * 1.7 + hl.phase) * 0.07;
      }

      // 4 Scenic Vista Discovery Crystal Beacons
      for (let i = 0; i < vistaBeacons.length; i++) {
        const vb = vistaBeacons[i];
        const discovered = isVistaDiscovered(vb.id, atmo?.discoveredVistaIds);
        vb.discoveredBlend = THREE.MathUtils.damp(vb.discoveredBlend, discovered ? 1 : 0, 5.0, dt);
        const b = vb.discoveredBlend;
        const pulse = 0.5 + 0.5 * Math.sin(elapsed * 2.6 + vb.phase);

        // Unvisited: warm amber-teal pulse; Discovered: radiant golden-emerald shine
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

      // Reactive Magic Rune Waystones + Sequential Route Wave Pulse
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

      // Pooled Water Splash Ripples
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

      // Pooled Trail Footprints / Dust Marks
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

      // Biome ambient particles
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

      // Living Wildlife: Fluttering Butterflies along gentle figure-8 paths
      const activeButterflies = butterflyInst.count;
      for (let i = 0; i < activeButterflies; i++) {
        const bf = butterflies[i];
        const t = elapsed * bf.speed + bf.phase;
        // Figure-8 local coordinates & analytical velocity tangent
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

      // Living Wildlife: Soaring Island Birds circling high over coast, canyon & volcano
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

        // Mostly graceful thermal glide with periodic gentle wingbeat flex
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

      // Drifting Golden Leaves tumbling lazily across Hub & Chapter 1 glades
      const activeLeaves = driftingLeavesInst.count;
      for (let i = 0; i < activeLeaves; i++) {
        const lf = driftingLeaves[i];
        const progress = ((elapsed * lf.fallSpeed) / lf.fallHeight + lf.phase * 0.16) % 1;
        const t = elapsed * 1.35 + lf.phase;
        const ly = lf.groundY + 0.35 + (1 - progress) * lf.fallHeight;
        const lx = lf.bx + Math.sin(t * 0.85) * lf.swayAmp + Math.cos(t * 0.38) * 0.9;
        const lz = lf.bz + Math.cos(t * 0.72) * lf.swayAmp;
        // Soft fade-in at canopy release & fade-out right before touching grass
        const envelope = Math.sin(progress * Math.PI);
        const sc = lf.scale * (0.2 + 0.8 * Math.min(1, envelope * 2.4));

        dummy.position.set(lx, ly, lz);
        dummy.rotation.set(t * 1.3, t * 0.95, Math.sin(t * 1.7) * 0.9);
        dummy.scale.setScalar(sc);
        dummy.updateMatrix();
        driftingLeavesInst.setMatrixAt(i, dummy.matrix);
      }
      driftingLeavesInst.instanceMatrix.needsUpdate = true;

      // Sunlit Forest Pollen Motes floating gently through sunlit glades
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

      // Chapter 2 Waterfall Luminous Mist Spray rising & shimmering above the plunge pool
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
      oakTrunksInst.dispose();
      oakCanopiesInst.dispose();
      pineTrunksInst.dispose();
      pineCanopiesInst.dispose();
      volcanicTrunksInst.dispose();
      volcanicEmbersInst.dispose();
      forestRocksInst.dispose();
      seaRocksInst.dispose();
      crystalRockBaseInst.dispose();
      crystalSpikesInst.dispose();
      basaltRockInst.dispose();
      basaltMagmaInst.dispose();
      butterflyInst.dispose();
      birdInst.dispose();
      driftingLeavesInst.dispose();
      pollenInst.dispose();
      waterfallSprayInst.dispose();
      grassInst.dispose();
      rippleInst.dispose();
      footprintInst.dispose();
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
      textures.forEach((t) => t.dispose());
      terrainMaps.dispose();
      treeBarkMaps.dispose();
      rockMaps.dispose();
    },
  };
}
