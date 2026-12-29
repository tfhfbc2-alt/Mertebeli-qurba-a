import * as THREE from 'three';
import type { ZoneId } from './types';

// ============================================================================
// PURE PROCEDURAL NOISE & WEATHER HELPERS (DETERMINISTIC & UNIT-TESTABLE)
// ============================================================================

function hash2DPeriodic(ix: number, iy: number, period: number, seed: number): number {
  const px = ((ix % period) + period) % period;
  const py = ((iy % period) + period) % period;
  const n = Math.sin(px * 127.1 + py * 311.7 + seed * 74.7) * 43758.5453123;
  return n - Math.floor(n);
}

/**
 * Seamless periodic value noise in [0, 1] over a toroidal [0, period) domain.
 * Used to generate tileable procedural normal, roughness, AO, and micro-detail maps.
 */
export function tileableValueNoise(u: number, v: number, period: number, seed = 1): number {
  const x = u * period;
  const y = v * period;
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);

  const a = hash2DPeriodic(ix, iy, period, seed);
  const b = hash2DPeriodic(ix + 1, iy, period, seed);
  const c = hash2DPeriodic(ix, iy + 1, period, seed);
  const d = hash2DPeriodic(ix + 1, iy + 1, period, seed);

  return (a * (1 - sx) + b * sx) * (1 - sy) + (c * (1 - sx) + d * sx) * sy;
}

/**
 * Seamless multi-octave fractional Brownian motion (fBm) noise in [0, 1].
 */
export function tileableFbm(
  u: number,
  v: number,
  basePeriod = 6,
  octaves = 4,
  seed = 1,
): number {
  let total = 0;
  let amp = 0.5;
  let norm = 0;
  let period = basePeriod;
  for (let o = 0; o < octaves; o++) {
    total += tileableValueNoise(u, v, period, seed + o * 17) * amp;
    norm += amp;
    amp *= 0.5;
    period *= 2;
  }
  return norm > 0 ? total / norm : 0.5;
}

/**
 * Computes biome-aware rain/drizzle intensity in [0, 1].
 * - Chapter 2 (Waterfall Canyon): constant cozy misty drizzle (0.72..0.95)
 * - Hub & Chapter 1 (Forest/Meadow): gentle periodic sun-shower breeze
 * - Chapter 3 (Indoor Cave) & Chapter 4 (Hot Volcano): always dry (0)
 */
export function computeBiomeRainIntensity(zone: ZoneId, elapsedSec: number): number {
  if (zone === 'chapter3' || zone === 'chapter4') {
    return 0;
  }
  if (zone === 'chapter2') {
    return 0.78 + Math.sin(elapsedSec * 0.28) * 0.14;
  }
  // Gentle passing forest sun-shower cycle (~95s cycle, light drizzle for ~28s)
  const wave = Math.sin(elapsedSec * 0.066 - 0.5);
  if (wave <= 0.45) return 0;
  return Math.min(0.55, ((wave - 0.45) / 0.55) * 0.55);
}

// ============================================================================
// PROCEDURAL PBR MAP PACK GENERATOR (NORMAL + ROUGHNESS + AO + MICRO-ALBEDO)
// ============================================================================

export interface ProceduralSurfaceMaps {
  albedoMap?: THREE.DataTexture;
  normalMap: THREE.DataTexture;
  roughnessMap: THREE.DataTexture;
  aoMap: THREE.DataTexture;
  dispose: () => void;
}

export interface SurfaceMapOptions {
  size?: number;
  repeatX?: number;
  repeatY?: number;
  anisotropy?: number;
  normalStrength?: number;
  roughnessMin?: number;
  roughnessMax?: number;
  aoStrength?: number;
  includeMicroAlbedo?: boolean;
  albedoTintA?: [number, number, number];
  albedoTintB?: [number, number, number];
  heightFn: (u: number, v: number) => number;
}

/**
 * Generates seamless tangent-space Normal, linear Roughness, AO, and optional
 * micro-detail Albedo DataTextures from a single procedural heightfield function.
 */
export function generateSurfaceMaps(opts: SurfaceMapOptions): ProceduralSurfaceMaps {
  const size = opts.size ?? 128;
  const repeatX = opts.repeatX ?? 4;
  const repeatY = opts.repeatY ?? 4;
  const aniso = opts.anisotropy ?? 4;
  const normalStrength = opts.normalStrength ?? 2.4;
  const roughMin = opts.roughnessMin ?? 0.55;
  const roughMax = opts.roughnessMax ?? 0.94;
  const aoStrength = opts.aoStrength ?? 0.42;

  const heights = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      heights[y * size + x] = THREE.MathUtils.clamp(opts.heightFn(u, v), 0, 1);
    }
  }

  const normalData = new Uint8Array(size * size * 4);
  const roughData = new Uint8Array(size * size * 4);
  const aoData = new Uint8Array(size * size * 4);
  const albedoData = opts.includeMicroAlbedo ? new Uint8Array(size * size * 4) : null;
  const tintA = opts.albedoTintA ?? [234, 238, 228];
  const tintB = opts.albedoTintB ?? [255, 255, 255];

  const sampleH = (x: number, y: number): number => {
    const sx = ((x % size) + size) % size;
    const sy = ((y % size) + size) % size;
    return heights[sy * size + sx];
  };

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4;
      const hC = sampleH(x, y);

      // Sobel 3x3 gradient for crisp, noise-free tangent-space normal mapping
      const tl = sampleH(x - 1, y - 1);
      const t = sampleH(x, y - 1);
      const tr = sampleH(x + 1, y - 1);
      const l = sampleH(x - 1, y);
      const r = sampleH(x + 1, y);
      const bl = sampleH(x - 1, y + 1);
      const b = sampleH(x, y + 1);
      const br = sampleH(x + 1, y + 1);

      const dX = (tr + 2 * r + br - (tl + 2 * l + bl)) * normalStrength;
      const dY = (bl + 2 * b + br - (tl + 2 * t + tr)) * normalStrength;
      const invLen = 1 / Math.hypot(dX, dY, 1);

      normalData[idx] = Math.round((-dX * invLen * 0.5 + 0.5) * 255);
      normalData[idx + 1] = Math.round((-dY * invLen * 0.5 + 0.5) * 255);
      normalData[idx + 2] = Math.round((invLen * 0.5 + 0.5) * 255);
      normalData[idx + 3] = 255;

      // Roughness map: valleys/crevices slightly rougher, raised facets catch subtle light
      const rVal = THREE.MathUtils.clamp(
        roughMax - hC * (roughMax - roughMin),
        0.06,
        0.99,
      );
      const rByte = Math.round(rVal * 255);
      roughData[idx] = rByte;
      roughData[idx + 1] = rByte;
      roughData[idx + 2] = rByte;
      roughData[idx + 3] = 255;

      // Local crevice Ambient Occlusion (compares center against 8 neighbors)
      const avgNeighbor = (tl + t + tr + l + r + bl + b + br) * 0.125;
      const cavity = Math.max(0, avgNeighbor - hC);
      const aoVal = THREE.MathUtils.clamp(1 - cavity * 3.4 * aoStrength - (1 - hC) * 0.34 * aoStrength, 0.34, 1);
      const aoByte = Math.round(aoVal * 255);
      aoData[idx] = aoByte;
      aoData[idx + 1] = aoByte;
      aoData[idx + 2] = aoByte;
      aoData[idx + 3] = 255;

      if (albedoData) {
        const m = THREE.MathUtils.clamp(0.25 + hC * 0.75, 0, 1);
        albedoData[idx] = Math.round(tintA[0] + (tintB[0] - tintA[0]) * m);
        albedoData[idx + 1] = Math.round(tintA[1] + (tintB[1] - tintA[1]) * m);
        albedoData[idx + 2] = Math.round(tintA[2] + (tintB[2] - tintA[2]) * m);
        albedoData[idx + 3] = 255;
      }
    }
  }

  const configureTex = (data: Uint8Array, isColor: boolean): THREE.DataTexture => {
    const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
    tex.magFilter = THREE.LinearFilter;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.generateMipmaps = true;
    tex.anisotropy = aniso;
    tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    tex.needsUpdate = true;
    return tex;
  };

  const normalMap = configureTex(normalData, false);
  const roughnessMap = configureTex(roughData, false);
  const aoMap = configureTex(aoData, false);
  // Use UV channel 0 so procedural crevice AO binds on all standard & instanced meshes
  aoMap.channel = 0;
  const albedoMap = albedoData ? configureTex(albedoData, true) : undefined;

  return {
    albedoMap,
    normalMap,
    roughnessMap,
    aoMap,
    dispose: () => {
      albedoMap?.dispose();
      normalMap.dispose();
      roughnessMap.dispose();
      aoMap.dispose();
    },
  };
}

// ============================================================================
// SHARED CEL-SHADED TOON GRADIENT MAP & STYLIZED ROCK SHADER (BotW / Short Hike)
// ============================================================================

export type StylizedSurfaceMaterial = THREE.MeshStandardMaterial | THREE.MeshToonMaterial;

/**
 * Creates a crisp 3- or 4-band procedural DataTexture gradient map for
 * THREE.MeshToonMaterial (NearestFilter, no mipmaps) so props, rocks,
 * volcano basalt, and terrain share one unified cel-shaded aesthetic.
 */
export function createToonGradientMap(steps: 3 | 4 = 4): THREE.DataTexture {
  const bands = steps === 3 ? [86, 174, 255] : [68, 136, 204, 255];
  const data = new Uint8Array(bands.length * 4);
  for (let i = 0; i < bands.length; i++) {
    const v = bands[i];
    data[i * 4] = v;
    data[i * 4 + 1] = v;
    data[i * 4 + 2] = v;
    data[i * 4 + 3] = 255;
  }
  const tex = new THREE.DataTexture(data, bands.length, 1, THREE.RGBAFormat);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.unpackAlignment = 1;
  tex.colorSpace = THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export interface CelShadedToonOptions {
  shadowTintHex?: number;
  sunTintHex?: number;
  rimColorHex?: number;
  celStrength?: number;
  rimStrength?: number;
}

/**
 * Applies crisp 4-band BotW / A Short Hike cel-shaded toon lighting wrap + subtle
 * rim light onto a MeshStandardMaterial (such as volcano basalt & island rock)
 * while preserving full PBR normal/roughness/AO maps and shadow reception.
 */
export function applyCelShadedToonShader(
  material: THREE.MeshStandardMaterial,
  opts: CelShadedToonOptions = {},
): void {
  const shadowTintHex = opts.shadowTintHex ?? 0xc8d2ea;
  const sunTintHex = opts.sunTintHex ?? 0xfff4df;
  const rimColorHex = opts.rimColorHex ?? 0xdde8f8;
  const celStrength = opts.celStrength ?? 0.62;
  const rimStrength = opts.rimStrength ?? 0.16;

  const shadowTint = new THREE.Color(shadowTintHex);
  const sunTint = new THREE.Color(sunTintHex);
  const rimColor = new THREE.Color(rimColorHex);
  const sunDir = new THREE.Vector3(34, 42, 24).normalize();
  const cacheKey = `cel_toon_rock_${shadowTintHex}_${sunTintHex}_${rimColorHex}_${celStrength.toFixed(2)}_${rimStrength.toFixed(2)}`;

  material.customProgramCacheKey = () => cacheKey;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uCelSunDir = { value: sunDir };
    shader.uniforms.uCelShadowTint = { value: shadowTint };
    shader.uniforms.uCelSunTint = { value: sunTint };
    shader.uniforms.uCelRimColor = { value: rimColor };
    shader.uniforms.uCelStrength = { value: celStrength };
    shader.uniforms.uCelRimStrength = { value: rimStrength };

    shader.vertexShader = `varying vec3 vCelWorldNormal;\n` + shader.vertexShader;
    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      `
      #include <begin_vertex>
      vec3 celObjN = objectNormal;
      #ifdef USE_INSTANCING
        celObjN = mat3(instanceMatrix) * celObjN;
      #endif
      vCelWorldNormal = normalize(mat3(modelMatrix) * celObjN);
      `,
    );

    shader.fragmentShader =
      `
      uniform vec3 uCelSunDir;
      uniform vec3 uCelShadowTint;
      uniform vec3 uCelSunTint;
      uniform vec3 uCelRimColor;
      uniform float uCelStrength;
      uniform float uCelRimStrength;
      varying vec3 vCelWorldNormal;
      ` + shader.fragmentShader;

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <dithering_fragment>',
      `
      vec3 celWN = normalize(vCelWorldNormal);
      float celWrap = dot(celWN, uCelSunDir) * 0.5 + 0.5;
      float celBand = 0.22
        + 0.26 * smoothstep(0.22, 0.28, celWrap)
        + 0.26 * smoothstep(0.48, 0.55, celWrap)
        + 0.26 * smoothstep(0.73, 0.80, celWrap);
      vec3 celTint = mix(uCelShadowTint, uCelSunTint, celBand);
      gl_FragColor.rgb *= mix(vec3(1.0), celTint, uCelStrength);
      if (uCelRimStrength > 0.001) {
        vec3 celView = normalize(vViewPosition);
        float celFres = pow(1.0 - clamp(abs(dot(normalize(normal), celView)), 0.0, 1.0), 3.0);
        float celUp = smoothstep(-0.15, 0.85, celWN.y);
        gl_FragColor.rgb += uCelRimColor * celFres * (0.4 + 0.6 * celUp) * uCelRimStrength;
      }
      #include <dithering_fragment>
      `,
    );
  };
  material.needsUpdate = true;
}

// ============================================================================
// PBR & TOON SHADER EXTENSIONS: FRESNEL RIM LIGHT & GPU VERTEX WIND SWAY
// ============================================================================

/**
 * Extends any MeshStandardMaterial or MeshToonMaterial with a view-dependent Fresnel
 * rim glow via onBeforeCompile while keeping full Three.js lighting & shadows intact.
 */
export function applyFresnelRimShader(
  material: StylizedSurfaceMaterial,
  rimColorHex = 0xfff0c2,
  strength = 0.28,
  power = 3.2,
): void {
  const rimColor = new THREE.Color(rimColorHex);
  const cacheKey = `fresnel_${rimColorHex}_${strength.toFixed(2)}_${power.toFixed(2)}`;
  material.customProgramCacheKey = () => cacheKey;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uRimColor = { value: rimColor };
    shader.uniforms.uRimStrength = { value: strength };
    shader.uniforms.uRimPower = { value: power };

    shader.fragmentShader =
      `uniform vec3 uRimColor;\nuniform float uRimStrength;\nuniform float uRimPower;\n` +
      shader.fragmentShader;

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <dithering_fragment>',
      `
      vec3 fresViewDir = normalize(vViewPosition);
      float fresTerm = pow(1.0 - clamp(dot(normalize(normal), fresViewDir), 0.0, 1.0), uRimPower);
      float upBias = clamp(normal.y * 0.45 + 0.65, 0.25, 1.0);
      gl_FragColor.rgb += uRimColor * fresTerm * uRimStrength * upBias;
      #include <dithering_fragment>
      `,
    );
  };
  material.needsUpdate = true;
}

/**
 * Pure-GPU 60 FPS vertex-shader wind sway for tree canopies, ferns, bushes & flowers
 * (both instanced and standard meshes; supports MeshStandardMaterial & MeshToonMaterial)
 * with multi-frequency organic gusts, world-space phase offsets, base-locked quadratic
 * flex, and warm sunlit subsurface-scattering / backlit Fresnel leaf glow.
 */
export function applyFoliageWindAndRimShader(
  material: StylizedSurfaceMaterial,
  timeUniform: { value: number },
  windStrength = 0.16,
  rimColorHex = 0xdff59a,
  rimStrength = 0.24,
): void {
  const rimColor = new THREE.Color(rimColorHex);
  const sunDir = new THREE.Vector3(28, 48, 22).normalize();
  const cacheKey = `foliage_wind_sss_v2_${windStrength.toFixed(3)}_${rimColorHex}_${rimStrength.toFixed(2)}`;
  material.customProgramCacheKey = () => cacheKey;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uWindTime = timeUniform;
    shader.uniforms.uWindStrength = { value: windStrength };
    shader.uniforms.uRimColor = { value: rimColor };
    shader.uniforms.uRimStrength = { value: rimStrength };
    shader.uniforms.uLeafSunDir = { value: sunDir };

    shader.vertexShader =
      `uniform float uWindTime;\nuniform float uWindStrength;\nvarying vec3 vLeafWorldNormal;\nvarying float vLeafHeight;\n` +
      shader.vertexShader;

    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      `
      #include <begin_vertex>
      vec3 instOrigin = vec3(0.0);
      vec3 leafObjN = objectNormal;
      #ifdef USE_INSTANCING
        instOrigin = instanceMatrix[3].xyz;
        leafObjN = mat3(instanceMatrix) * leafObjN;
      #endif
      vec3 windWorldAnchor = (modelMatrix * vec4(instOrigin, 1.0)).xyz;
      vLeafWorldNormal = normalize(mat3(modelMatrix) * leafObjN);
      vLeafHeight = clamp(position.y * 0.28 + 0.5, 0.0, 1.0);

      // Base locked at y <= 0, tips flex smoothly upward with quadratic weighting
      float hNorm = clamp(position.y * 0.22, 0.0, 1.65);
      float flexWeight = hNorm * (0.62 + 0.38 * min(hNorm, 1.2));

      // Multi-frequency organic island trade-wind gusts + high-freq leaf flutter
      float swellPhase = uWindTime * 0.72 - windWorldAnchor.x * 0.045 - windWorldAnchor.z * 0.038;
      float gustEnvelope = 0.68 + 0.32 * sin(swellPhase);
      float breezePhase = uWindTime * 1.68 + windWorldAnchor.x * 0.12 + windWorldAnchor.z * 0.095 + position.y * 0.36;
      float flutterPhase = uWindTime * 3.45 + position.x * 1.25 + position.z * 1.05 + windWorldAnchor.x * 0.21;

      float swayX = (sin(breezePhase) * 0.68 + cos(breezePhase * 0.54 + 1.4) * 0.24 + sin(flutterPhase) * 0.08) * gustEnvelope;
      float swayZ = (cos(breezePhase * 0.86 + 0.5) * 0.64 + sin(breezePhase * 0.43 - 0.8) * 0.26 + cos(flutterPhase * 1.1) * 0.10) * gustEnvelope;

      float dispX = swayX * uWindStrength * flexWeight;
      float dispZ = swayZ * uWindStrength * 0.72 * flexWeight;
      transformed.x += dispX;
      transformed.z += dispZ;
      // Subtle arc conservation so swaying foliage bends naturally without stretching
      transformed.y -= (dispX * dispX + dispZ * dispZ) * 0.12;
      `,
    );

    shader.fragmentShader =
      `uniform vec3 uRimColor;\nuniform float uRimStrength;\nuniform vec3 uLeafSunDir;\nvarying vec3 vLeafWorldNormal;\nvarying float vLeafHeight;\n` +
      shader.fragmentShader;

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <dithering_fragment>',
      `
      vec3 leafView = normalize(vViewPosition);
      vec3 leafViewN = normalize(normal);
      vec3 leafWorldN = normalize(vLeafWorldNormal);
      float leafFresnel = pow(1.0 - clamp(abs(dot(leafViewN, leafView)), 0.0, 1.0), 2.55);
      float sunFacing = clamp(dot(leafWorldN, uLeafSunDir) * 0.5 + 0.5, 0.0, 1.0);
      float upBias = smoothstep(-0.2, 0.85, leafWorldN.y);
      // Warm backlit subsurface-scattering kiss on sunlit crowns & grazing edges
      float sssCrown = pow(sunFacing, 1.75) * (0.34 + 0.42 * leafFresnel) * (0.55 + 0.45 * vLeafHeight);
      vec3 warmSunlightKiss = mix(uRimColor, vec3(1.0, 0.93, 0.54), 0.36);
      vec3 leafGlow =
        uRimColor * leafFresnel * (0.66 + 0.54 * upBias) +
        warmSunlightKiss * sssCrown * 0.64;
      gl_FragColor.rgb += leafGlow * uRimStrength;
      #include <dithering_fragment>
      `,
    );
  };
  material.needsUpdate = true;
}

/**
 * Pure-GPU 60 FPS vertex-shader rolling meadow wind + interactive radial player bend
 * for instanced or standard grass tufts (supports MeshStandardMaterial & MeshToonMaterial).
 * Base stays strictly anchored at y = 0 while tips sway in multi-frequency traveling gusts.
 */
export function applyGrassWindAndBendShader(
  material: StylizedSurfaceMaterial,
  timeUniform: { value: number },
  playerPosUniform: { value: THREE.Vector3 },
  windStrength = 0.14,
): void {
  const tipGlowColor = new THREE.Color(0xeaf9a2);
  const cacheKey = `grass_wind_bend_v2_${windStrength.toFixed(3)}`;
  material.customProgramCacheKey = () => cacheKey;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uGrassTime = timeUniform;
    shader.uniforms.uGrassWindStrength = { value: windStrength };
    shader.uniforms.uPlayerPos = playerPosUniform;
    shader.uniforms.uGrassTipColor = { value: tipGlowColor };

    shader.vertexShader =
      `uniform float uGrassTime;\nuniform float uGrassWindStrength;\nuniform vec3 uPlayerPos;\nvarying float vGrassTip;\n` +
      shader.vertexShader;

    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      `
      #include <begin_vertex>
      vec3 grassOrigin = vec3(0.0);
      #ifdef USE_INSTANCING
        grassOrigin = instanceMatrix[3].xyz;
      #endif
      vec3 grassWorld = (modelMatrix * vec4(grassOrigin, 1.0)).xyz;
      float tipWeight = clamp(position.y * 1.45, 0.0, 1.0);
      vGrassTip = tipWeight;
      float tipCurve = tipWeight * tipWeight;

      // Multi-frequency traveling meadow breeze wave in world space (base strictly locked)
      float macroWave = sin(uGrassTime * 1.15 - grassWorld.x * 0.055 - grassWorld.z * 0.048);
      float gustMod = 0.68 + 0.32 * macroWave;
      float windPhase = uGrassTime * 2.25 + grassWorld.x * 0.17 + grassWorld.z * 0.14;
      float flutter = sin(uGrassTime * 4.15 + grassWorld.x * 0.42 - grassWorld.z * 0.37) * 0.16;
      float gustX = (sin(windPhase) * 0.66 + cos(windPhase * 0.48 + grassWorld.x * 0.05) * 0.24 + flutter) * gustMod;
      float gustZ = (cos(windPhase * 0.84 + 0.6) * 0.62 + sin(windPhase * 0.41 - 0.5) * 0.26 - flutter * 0.7) * gustMod;
      vec3 worldDisp = vec3(
        gustX * uGrassWindStrength * tipCurve,
        0.0,
        gustZ * uGrassWindStrength * 0.72 * tipCurve
      );
      worldDisp.y -= length(worldDisp.xz) * 0.18 * tipWeight;

      // Interactive player bend: push grass tips smoothly away and slightly downward
      vec2 toTuft = grassWorld.xz - uPlayerPos.xz;
      float dist = length(toTuft);
      float vertDist = abs(grassWorld.y - uPlayerPos.y);
      if (dist < 2.35 && vertDist < 3.0) {
        float bendAmt = (1.0 - smoothstep(0.35, 2.35, dist)) * (1.0 - smoothstep(1.8, 3.0, vertDist));
        vec2 awayDir = dist > 0.001 ? (toTuft / dist) : vec2(1.0, 0.0);
        worldDisp.x += awayDir.x * bendAmt * 0.54 * tipCurve;
        worldDisp.z += awayDir.y * bendAmt * 0.54 * tipCurve;
        worldDisp.y -= bendAmt * 0.24 * tipCurve;
      }

      #ifdef USE_INSTANCING
        vec3 instCol0 = instanceMatrix[0].xyz;
        vec3 instCol1 = instanceMatrix[1].xyz;
        vec3 instCol2 = instanceMatrix[2].xyz;
        transformed.x += dot(instCol0, worldDisp) / max(dot(instCol0, instCol0), 0.0001);
        transformed.y += dot(instCol1, worldDisp) / max(dot(instCol1, instCol1), 0.0001);
        transformed.z += dot(instCol2, worldDisp) / max(dot(instCol2, instCol2), 0.0001);
      #else
        transformed += worldDisp;
      #endif
      `,
    );

    shader.fragmentShader =
      `uniform vec3 uGrassTipColor;\nvarying float vGrassTip;\n` + shader.fragmentShader;

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <dithering_fragment>',
      `
      vec3 grassView = normalize(vViewPosition);
      float grassFresnel = pow(1.0 - clamp(abs(dot(normalize(normal), grassView)), 0.0, 1.0), 2.5);
      gl_FragColor.rgb += uGrassTipColor * grassFresnel * (0.35 + vGrassTip * 0.65) * 0.24;
      #include <dithering_fragment>
      `,
    );
  };
  material.needsUpdate = true;
}

export interface VineWindOptions {
  /** 'hanging' locks top anchor (y >= 0) and sways hanging tips (y < 0); 'upright' locks base (y <= 0) and sways tips (y > 0). Default: 'hanging'. */
  mode?: 'hanging' | 'upright';
  /** Reference length in local units for quadratic flex curve. Default: 3.2. */
  length?: number;
  /** Subtle backlit Fresnel rim glow strength. Default: 0.16. */
  rimStrength?: number;
  /** Backlit Fresnel rim glow tint hex. Default: 0xd6f79c. */
  rimColorHex?: number;
}

/**
 * Pure-GPU 60 FPS vertex-shader wind helper for hanging jungle vines, lianas,
 * tall ferns, and trailing foliage (supports MeshStandardMaterial & MeshToonMaterial,
 * both instanced and standard meshes). Locks the attachment end at y = 0 and sways
 * the free hanging/upper tip with multi-frequency pendulum gusts and traveling curl.
 */
export function applyVineWindShader(
  material: StylizedSurfaceMaterial,
  timeUniform: { value: number },
  amplitude = 0.18,
  options: VineWindOptions = {},
): void {
  const mode = options.mode ?? 'hanging';
  const isHanging = mode === 'hanging';
  const refLen = Math.max(0.4, options.length ?? 3.2);
  const rimStrength = options.rimStrength ?? 0.16;
  const rimColorHex = options.rimColorHex ?? 0xd6f79c;
  const rimColor = new THREE.Color(rimColorHex);
  const cacheKey = `vine_wind_v1_${mode}_${amplitude.toFixed(3)}_${refLen.toFixed(2)}_${rimStrength.toFixed(2)}`;

  material.customProgramCacheKey = () => cacheKey;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uVineTime = timeUniform;
    shader.uniforms.uVineAmp = { value: amplitude };
    shader.uniforms.uVineLen = { value: refLen };
    shader.uniforms.uVineHanging = { value: isHanging ? 1.0 : 0.0 };
    shader.uniforms.uVineRimColor = { value: rimColor };
    shader.uniforms.uVineRimStrength = { value: rimStrength };

    shader.vertexShader =
      `
      uniform float uVineTime;
      uniform float uVineAmp;
      uniform float uVineLen;
      uniform float uVineHanging;
      varying float vVineTip;
      ` + shader.vertexShader;

    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      `
      #include <begin_vertex>
      vec3 vineInstOrigin = vec3(0.0);
      #ifdef USE_INSTANCING
        vineInstOrigin = instanceMatrix[3].xyz;
      #endif
      vec3 vineWorld = (modelMatrix * vec4(vineInstOrigin, 1.0)).xyz;

      float rawSpan = uVineHanging > 0.5 ? max(0.0, -position.y) : max(0.0, position.y);
      float spanNorm = clamp(rawSpan / uVineLen, 0.0, 1.5);
      vVineTip = clamp(spanNorm, 0.0, 1.0);
      float flexCurve = spanNorm * (0.34 + 0.66 * min(spanNorm, 1.25));

      // Multi-frequency world-space pendulum breeze + traveling vine-tip ripple
      float worldPhase = vineWorld.x * 0.14 + vineWorld.z * 0.11 + vineWorld.y * 0.07;
      float gustEnv = 0.66 + 0.34 * sin(uVineTime * 0.62 - vineWorld.x * 0.05 - vineWorld.z * 0.045);
      float swingA = sin(uVineTime * 1.48 + worldPhase - spanNorm * 1.15);
      float swingB = cos(uVineTime * 1.12 + worldPhase * 1.27 + 0.85 - spanNorm * 0.9);
      float tipRipple = sin(uVineTime * 2.95 + worldPhase * 1.7 - spanNorm * 2.4) * 0.24;

      float vxDisp = (swingA * 0.74 + swingB * 0.26 + tipRipple) * uVineAmp * gustEnv * flexCurve;
      float vzDisp = (swingB * 0.70 - swingA * 0.22 - tipRipple * 0.75) * uVineAmp * 0.78 * gustEnv * flexCurve;
      transformed.x += vxDisp;
      transformed.z += vzDisp;
      // Pendulum arc lift for hanging vines vs arc drop for upright stalks
      float arcDelta = (vxDisp * vxDisp + vzDisp * vzDisp) * 0.14;
      transformed.y += uVineHanging > 0.5 ? arcDelta : -arcDelta;
      `,
    );

    shader.fragmentShader =
      `
      uniform vec3 uVineRimColor;
      uniform float uVineRimStrength;
      varying float vVineTip;
      ` + shader.fragmentShader;

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <dithering_fragment>',
      `
      if (uVineRimStrength > 0.001) {
        vec3 vineView = normalize(vViewPosition);
        float vineFres = pow(1.0 - clamp(abs(dot(normalize(normal), vineView)), 0.0, 1.0), 2.6);
        gl_FragColor.rgb += uVineRimColor * vineFres * (0.4 + 0.6 * vVineTip) * uVineRimStrength;
      }
      #include <dithering_fragment>
      `,
    );
  };
  material.needsUpdate = true;
}

// ============================================================================
// CUSTOM GLSL STYLIZED OCEAN WATER SHADER
// (Gerstner Waves + Procedural Noise Ripples + Fresnel Sky/Sun Reflection)
// ============================================================================

export interface OceanShaderUniforms {
  uTime: { value: number };
  uSunDir: { value: THREE.Vector3 };
  uSkyColor: { value: THREE.Color };
  uHorizonColor: { value: THREE.Color };
  uFogColor: { value: THREE.Color };
  uFogDensity: { value: number };
}

export function createOceanWaterMaterial(
  uniforms: OceanShaderUniforms,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: uniforms.uTime,
      uSunDir: uniforms.uSunDir,
      uSkyColor: uniforms.uSkyColor,
      uHorizonColor: uniforms.uHorizonColor,
      uFogColor: uniforms.uFogColor,
      uFogDensity: uniforms.uFogDensity,
      uShallowColor: { value: new THREE.Color(0x3cd4cf) },
      uMidColor: { value: new THREE.Color(0x18899c) },
      uDeepColor: { value: new THREE.Color(0x0c3c5e) },
      uSunColor: { value: new THREE.Color(0xfff1be) },
    },
    vertexShader: `
      uniform float uTime;
      varying vec3 vWorldPos;
      varying vec3 vWaveNormal;
      varying float vWaveCrest;

      void main() {
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        float wx = worldPos.x;
        float wz = worldPos.z;
        float distFromCenter = length(vec2(wx, wz));
        float waveAmp = smoothstep(100.0, 260.0, distFromCenter) * 0.42 + 0.18;

        float p1 = wx * 0.045 + wz * 0.032 + uTime * 1.15;
        float p2 = wx * -0.028 + wz * 0.056 + uTime * 0.92;
        float p3 = wx * 0.095 - wz * 0.072 + uTime * 1.55;

        float h1 = sin(p1) * 0.34;
        float h2 = cos(p2) * 0.24;
        float h3 = sin(p3) * 0.11;
        float disp = (h1 + h2 + h3) * waveAmp;

        // Analytical partial derivatives for smooth wave normals
        float dHdx = (cos(p1) * 0.045 * 0.34 + sin(p2) * 0.028 * 0.24 + cos(p3) * 0.095 * 0.11) * waveAmp;
        float dHdz = (cos(p1) * 0.032 * 0.34 - sin(p2) * 0.056 * 0.24 - cos(p3) * 0.072 * 0.11) * waveAmp;

        worldPos.y += disp;
        vWorldPos = worldPos.xyz;
        vWaveNormal = normalize(vec3(-dHdx, 1.0, -dHdz));
        vWaveCrest = clamp((h1 + h2 + h3) * 0.72 + 0.5, 0.0, 1.0);

        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uSunDir;
      uniform vec3 uSkyColor;
      uniform vec3 uHorizonColor;
      uniform vec3 uFogColor;
      uniform float uFogDensity;
      uniform vec3 uShallowColor;
      uniform vec3 uMidColor;
      uniform vec3 uDeepColor;
      uniform vec3 uSunColor;

      varying vec3 vWorldPos;
      varying vec3 vWaveNormal;
      varying float vWaveCrest;

      float hash2(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
      }

      float vnoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash2(i), hash2(i + vec2(1.0, 0.0)), u.x),
          mix(hash2(i + vec2(0.0, 1.0)), hash2(i + vec2(1.0, 1.0)), u.x),
          u.y
        );
      }

      void main() {
        vec2 uvA = vWorldPos.xz * 0.135 + vec2(uTime * 0.26, uTime * 0.16);
        vec2 uvB = vWorldPos.xz * 0.245 + vec2(-uTime * 0.21, uTime * 0.29);
        float nA = vnoise(uvA);
        float nB = vnoise(uvB);
        float ripple = (nA + nB) * 0.5;

        // Perturb wave normal with dual scrolling micro-ripples
        float eps = 0.24;
        float rX = vnoise(uvA + vec2(eps, 0.0)) - nA + (vnoise(uvB + vec2(eps, 0.0)) - nB) * 0.72;
        float rZ = vnoise(uvA + vec2(0.0, eps)) - nA + (vnoise(uvB + vec2(0.0, eps)) - nB) * 0.72;
        vec3 N = normalize(vWaveNormal + vec3(-rX * 0.44, 0.0, -rZ * 0.44));

        vec3 V = normalize(cameraPosition - vWorldPos);
        vec3 L = normalize(uSunDir);

        // Rich BotW / Short Hike shallow turquoise -> emerald-teal -> deep sapphire transition
        float radial = length(vWorldPos.xz - vec2(0.0, 18.0));
        float shoreMask = 1.0 - smoothstep(82.0, 136.0, radial);
        float deepMask = smoothstep(120.0, 290.0, radial);
        vec3 waterBody = mix(uMidColor, uDeepColor, deepMask);
        waterBody = mix(waterBody, uShallowColor, shoreMask * 0.9);

        // Livelier shimmering sunlit caustic ribbons in coastal shallows
        float causticWeb = 1.0 - abs((nA - nB) * 1.9);
        float causticNet = smoothstep(0.66, 0.95, causticWeb) * smoothstep(0.36, 0.78, ripple);
        float causticSpark = smoothstep(0.64, 0.89, nA * 0.55 + nB * 0.65);
        float caustic = clamp(causticNet * 0.78 + causticSpark * 0.44, 0.0, 1.0);
        vec3 causticTint = mix(vec3(0.26, 0.58, 0.54), uSunColor * 0.72, 0.34);
        waterBody += causticTint * caustic * (shoreMask * 0.86 + 0.14);

        // Subtle sunlit turquoise subsurface glow through wave crests
        float crestScatter = pow(clamp(dot(V, normalize(-L + N * 0.45)), 0.0, 1.0), 3.0) * vWaveCrest;
        waterBody += vec3(0.08, 0.46, 0.48) * crestScatter * 0.38;

        // Fresnel sky & horizon reflection (lightweight stylized water reflection)
        float ndotv = clamp(dot(N, V), 0.0, 1.0);
        float fresnel = pow(1.0 - ndotv, 3.8);
        vec3 R = reflect(-V, N);
        vec3 skyRefl = mix(uHorizonColor, uSkyColor, clamp(R.y * 1.45 + 0.12, 0.0, 1.0));
        vec3 color = mix(waterBody, skyRefl, clamp(fresnel * 0.72 + 0.06, 0.0, 0.8));

        // Crisp dancing sun specular sparkle trail across sunlit wave facets
        vec3 H = normalize(L + V);
        float ndoth = max(dot(N, H), 0.0);
        float glitterMask = smoothstep(0.52, 0.86, nA * 0.55 + nB * 0.65);
        float specSparkle = pow(ndoth, 220.0) * (1.25 + glitterMask * 1.7);
        float specTight = pow(ndoth, 76.0) * 0.62;
        float specBroad = pow(ndoth, 18.0) * 0.24;
        color += uSunColor * (specSparkle + specTight + specBroad);

        // Stylized cel-shaded shore foam lace rings near shallow coves & wave crests
        float shoreBand = smoothstep(0.18, 0.88, shoreMask);
        float shoreLace = smoothstep(0.56, 0.78, ripple * 0.8 + sin(radial * 0.64 - uTime * 2.2) * 0.18 + 0.14);
        float crestFoam = smoothstep(0.75, 0.92, vWaveCrest * 0.62 + ripple * 0.54);
        float foamAmt = clamp(crestFoam * (0.18 + shoreMask * 0.26) + shoreLace * shoreBand * 0.42, 0.0, 0.62);
        vec3 foamTint = mix(vec3(0.94, 0.99, 1.0), uSunColor, 0.16);
        color = mix(color, foamTint, foamAmt);

        // Exponential distance fog matching scene.fog
        float viewDist = length(cameraPosition - vWorldPos);
        float fogFactor = 1.0 - exp(-uFogDensity * uFogDensity * viewDist * viewDist);
        color = mix(color, uFogColor, clamp(fogFactor, 0.0, 1.0));

        float alpha = mix(0.86, 0.97, clamp(deepMask + fresnel * 0.45, 0.0, 1.0));
        gl_FragColor = vec4(color, alpha);
      }
    `,
    transparent: true,
    depthWrite: true,
  });
}

// ============================================================================
// CEL-SHADED DIORAMA TERRAIN SHADER (BotW / Lil Gator Game / A Short Hike)
// Smooth painterly walkable grass & ochre trails (<35 deg) + crisp rock strata
// & mossy lip on steep cliffs (>=35 deg) + cel-shaded Ch4-only volcanic lava
// ============================================================================

export function applyStylizedTerrainShader(
  material: THREE.MeshStandardMaterial,
  timeUniform: { value: number },
): void {
  material.customProgramCacheKey = () => 'stylized_diorama_terrain_v2';
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTerrTime = timeUniform;
    shader.uniforms.uTerrSunDir = { value: new THREE.Vector3(34, 42, 24).normalize() };

    shader.vertexShader =
      `varying vec3 vTerrWorldPos;\nvarying vec3 vTerrWorldNormal;\nvarying vec3 vTerrViewUp;\n` +
      shader.vertexShader;

    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      `
      #include <begin_vertex>
      vTerrWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
      vTerrWorldNormal = normalize(mat3(modelMatrix) * objectNormal);
      vTerrViewUp = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
      `,
    );

    shader.fragmentShader =
      `
      uniform float uTerrTime;
      uniform vec3 uTerrSunDir;
      varying vec3 vTerrWorldPos;
      varying vec3 vTerrWorldNormal;
      varying vec3 vTerrViewUp;

      float terrHash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
      }

      float terrNoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(terrHash(i), terrHash(i + vec2(1.0, 0.0)), u.x),
          mix(terrHash(i + vec2(0.0, 1.0)), terrHash(i + vec2(1.0, 1.0)), u.x),
          u.y
        );
      }

      // Rotated 2-octave organic fBm breaks up any axis-aligned grid repetition
      float terrRotFbm(vec2 p) {
        mat2 rot = mat2(0.8, -0.6, 0.6, 0.8);
        float a = terrNoise(p);
        float b = terrNoise(rot * p * 2.07 + vec2(5.3, -3.9));
        return a * 0.64 + b * 0.36;
      }
      ` + shader.fragmentShader;

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <color_fragment>',
      `
      #include <color_fragment>
      vec3 terrWN = normalize(vTerrWorldNormal);
      float terrUp = clamp(terrWN.y, 0.0, 1.0);
      // Exact 35 deg threshold (cos(35 deg) = 0.81915): walkable <35 deg vs steep cliffs >=35 deg
      float walkableMask = smoothstep(0.77, 0.85, terrUp);
      float cliffMask = smoothstep(0.84, 0.76, terrUp) * smoothstep(0.8, 2.4, vTerrWorldPos.y);

      float tMacro = terrRotFbm(vTerrWorldPos.xz * 0.095 + vec2(4.2, -2.7));
      float tMicro = terrRotFbm(vTerrWorldPos.xz * 0.29 - vec2(7.1, 5.4));

      // Strict Chapter 4 volcano domain (z < 46 && hypot(x, z + 6) < 35.5, well within 38m) — zero bleed into Hub/Ch1/Ch2/Ch3/NE Shrine
      float vRad = length(vTerrWorldPos.xz - vec2(0.0, -6.0));
      float ch4ZGate = 1.0 - smoothstep(38.0, 46.0, vTerrWorldPos.z);
      float ch4RadGate = 1.0 - smoothstep(25.0, 35.5, vRad);
      float ch4Domain = ch4ZGate * ch4RadGate;
      float volcanoMask = smoothstep(18.0, 30.0, vTerrWorldPos.y) * ch4Domain;

      // Chapter 3 amphitheater stone prominence mask
      float amphRad = length(vTerrWorldPos.xz - vec2(70.0, 42.0));
      float amphMask = (1.0 - smoothstep(17.0, 27.0, amphRad)) * smoothstep(18.0, 21.5, vTerrWorldPos.y);

      // Crisp BotW / Lil Gator Game horizontal rock strata layers strictly on steep cliffs (>=35 deg)
      float strataCoord = vTerrWorldPos.y * 0.90 + tMacro * 1.95 + tMicro * 0.42;
      float strataBand = floor(fract(strataCoord * 0.36) * 3.0) * 0.5;
      float strataSeam = 1.0 - smoothstep(0.0, 0.11, abs(fract(strataCoord * 0.72) - 0.5));

      // Stylized warm limestone/slate island cliffs vs crisp cool-indigo cel-shaded volcano basalt
      vec3 rockLight = vec3(0.50, 0.48, 0.42);
      vec3 rockMid = vec3(0.35, 0.37, 0.36);
      vec3 rockDark = vec3(0.20, 0.23, 0.26);
      vec3 islandStrata = mix(rockDark, mix(rockMid, rockLight, strataBand), 1.0 - strataSeam * 0.62);

      vec3 basaltLight = vec3(0.31, 0.30, 0.36);
      vec3 basaltMid = vec3(0.20, 0.20, 0.25);
      vec3 basaltDark = vec3(0.11, 0.11, 0.16);
      vec3 volcanoStrata = mix(basaltDark, mix(basaltMid, basaltLight, strataBand), 1.0 - strataSeam * 0.72);

      vec3 finalCliffCol = mix(islandStrata, volcanoStrata, volcanoMask);
      diffuseColor.rgb = mix(diffuseColor.rgb, finalCliffCol, cliffMask * 0.90);

      // Lush overhanging mossy grass lip hugging ONLY steep cliff crests (>=33..45 deg)
      float mossEdge = smoothstep(0.845, 0.79, terrUp) * (1.0 - smoothstep(0.76, 0.64, terrUp));
      mossEdge *= (1.0 - volcanoMask) * (1.0 - amphMask * 0.7) * smoothstep(2.4, 4.4, vTerrWorldPos.y);
      vec3 mossLipCol = mix(vec3(0.30, 0.56, 0.20), vec3(0.50, 0.72, 0.24), smoothstep(0.30, 0.78, tMacro * 0.7 + tMicro * 0.3));
      diffuseColor.rgb = mix(diffuseColor.rgb, mossLipCol, mossEdge * 0.78);

      // Smooth painterly micro-dapple organic variation on walkable grass & ochre dirt trails (<35 deg)
      float walkableLand = walkableMask * (1.0 - volcanoMask) * (1.0 - amphMask) * smoothstep(2.0, 3.8, vTerrWorldPos.y);
      float tDapple = terrRotFbm(vTerrWorldPos.xz * 0.08 + vec2(-3.1, 6.4)) * 0.62 + tMicro * 0.38;
      float tBrush = terrRotFbm(vTerrWorldPos.xz * 0.52 + vec2(11.2, -8.5));
      float trailHint = smoothstep(0.02, 0.16, diffuseColor.r - diffuseColor.g * 0.92) * smoothstep(0.08, 0.22, diffuseColor.r - diffuseColor.b);
      float grassMod = mix(0.94, 1.09, smoothstep(0.28, 0.76, tDapple)) * mix(0.97, 1.03, tBrush);
      float trailMod = mix(0.95, 1.06, smoothstep(0.24, 0.78, tBrush * 0.65 + tDapple * 0.35));
      diffuseColor.rgb *= mix(1.0, mix(grassMod, trailMod, trailHint), walkableLand * 0.72);
      `,
    );

    // Soften coarse terrain-grid & normal-map facets on walkable grass & dirt trails (<35 deg)
    // while keeping full sharp normal detail on steep rocky cliffs (>=35 deg)!
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <normal_fragment_maps>',
      `
      #include <normal_fragment_maps>
      float terrUpN = clamp(normalize(vTerrWorldNormal).y, 0.0, 1.0);
      float smoothGround = smoothstep(0.77, 0.85, terrUpN);
      if (smoothGround > 0.001) {
        normal = normalize(mix(normal, nonPerturbedNormal, smoothGround * 0.68));
        normal = normalize(mix(normal, normalize(vTerrViewUp), smoothGround * 0.24));
      }
      `,
    );

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      `
      #include <emissivemap_fragment>
      // Strictly gate volcanic lava fissures inside Chapter 4 (z < 46, r < 35.5, y > 22)
      float eRad = length(vTerrWorldPos.xz - vec2(0.0, -6.0));
      if (vTerrWorldPos.z < 46.0 && eRad < 35.5 && vTerrWorldPos.y > 22.0) {
        float eZGate = 1.0 - smoothstep(38.0, 46.0, vTerrWorldPos.z);
        float eRGate = 1.0 - smoothstep(24.0, 35.5, eRad);
        float eYGate = smoothstep(22.0, 34.0, vTerrWorldPos.y);
        float eVolc = eZGate * eRGate * eYGate;
        if (eVolc > 0.01) {
          float flowN = terrNoise(vTerrWorldPos.xz * 0.17 + vec2(0.0, -uTerrTime * 0.22));
          float ridgeVein = 1.0 - abs(flowN * 2.0 - 1.0);
          float chuteProximity = 1.0 - smoothstep(2.2, 7.8, abs(vTerrWorldPos.x - (7.4 + max(0.0, vTerrWorldPos.z + 12.0) * 0.13)));
          float calderaHeat = smoothstep(48.0, 62.0, vTerrWorldPos.y) * 0.55;
          float lavaCrackMask = smoothstep(0.83, 0.96, ridgeVein + chuteProximity * 0.18 + calderaHeat * 0.22) * eVolc;
          float lavaPulse = 0.82 + 0.18 * sin(uTerrTime * 3.1 + vTerrWorldPos.y * 0.35);
          vec3 moltenGlow = mix(vec3(1.15, 0.24, 0.02), vec3(1.85, 0.78, 0.12), smoothstep(0.88, 0.98, ridgeVein));
          totalEmissiveRadiance += moltenGlow * lavaCrackMask * lavaPulse * 0.95;
        }
      }
      `,
    );

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <dithering_fragment>',
      `
      // Unified BotW / A Short Hike cel-shading:
      // - Smooth, non-faceted painterly cel bands on walkable grass & ochre trails (<35 deg)
      // - Crisp 4-step toon rock bands on steep cliffs & volcanic basalt (>=35 deg)
      vec3 terrWNEnd = normalize(vTerrWorldNormal);
      float upEnd = clamp(terrWNEnd.y, 0.0, 1.0);
      float cliffEnd = smoothstep(0.84, 0.76, upEnd);

      vec3 softNormal = normalize(mix(terrWNEnd, vec3(0.0, 1.0, 0.0), 0.36 * (1.0 - cliffEnd)));
      float sunWrapSoft = dot(softNormal, uTerrSunDir) * 0.5 + 0.5;
      float sunWrap = dot(terrWNEnd, uTerrSunDir) * 0.5 + 0.5;

      float softCel = 0.30
        + 0.35 * smoothstep(0.24, 0.50, sunWrapSoft)
        + 0.35 * smoothstep(0.56, 0.84, sunWrapSoft);
      float crispCel = 0.22
        + 0.26 * smoothstep(0.22, 0.28, sunWrap)
        + 0.26 * smoothstep(0.48, 0.55, sunWrap)
        + 0.26 * smoothstep(0.73, 0.80, sunWrap);
      float celLevel = mix(softCel, crispCel, cliffEnd);

      float volcEndRad = length(vTerrWorldPos.xz - vec2(0.0, -6.0));
      float volcEndMask = smoothstep(18.0, 30.0, vTerrWorldPos.y)
        * (1.0 - smoothstep(38.0, 46.0, vTerrWorldPos.z))
        * (1.0 - smoothstep(25.0, 35.5, volcEndRad));

      vec3 coolShadowKiss = mix(vec3(0.88, 0.93, 1.05), vec3(0.78, 0.82, 1.02), volcEndMask);
      vec3 warmSunKiss = mix(vec3(1.06, 1.02, 0.94), vec3(1.09, 1.01, 0.96), volcEndMask);
      gl_FragColor.rgb *= mix(coolShadowKiss, warmSunKiss, celLevel);
      #include <dithering_fragment>
      `,
    );
  };
  material.needsUpdate = true;
}

// ============================================================================
// ANIMATED VOLCANIC LAVA FLOW SHADER (Molten Core + Drifting Basalt Crust)
// ============================================================================

export function createLavaFlowMaterial(timeUniform: { value: number }): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: timeUniform,
    },
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vWorldPos;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      varying vec2 vUv;
      varying vec3 vWorldPos;

      float lHash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
      }

      float lNoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(lHash(i), lHash(i + vec2(1.0, 0.0)), u.x),
          mix(lHash(i + vec2(0.0, 1.0)), lHash(i + vec2(1.0, 1.0)), u.x),
          u.y
        );
      }

      void main() {
        vec2 flowUv = vec2(vUv.x * 3.5, vUv.y * 10.0 - uTime * 1.15);
        float n1 = lNoise(flowUv);
        float n2 = lNoise(flowUv * 2.1 + vec2(uTime * 0.25, -uTime * 0.75));
        float magma = n1 * 0.62 + n2 * 0.38;

        // Hot gold-white center channel, fiery orange mid, cooled basalt crust edges
        float edgeCool = abs(vUv.x - 0.5) * 2.0;
        float heat = clamp(magma * 1.15 - edgeCool * 0.42 + 0.12 * sin(uTime * 3.4 + vWorldPos.y * 0.4), 0.0, 1.0);

        vec3 crustCol = vec3(0.24, 0.06, 0.03);
        vec3 redMagma = vec3(1.18, 0.24, 0.03);
        vec3 goldCore = vec3(1.85, 0.92, 0.18);

        vec3 col = mix(crustCol, redMagma, smoothstep(0.18, 0.48, heat));
        col = mix(col, goldCore, smoothstep(0.56, 0.86, heat));
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
}

// ============================================================================
// STYLIZED CASCADE WATERFALL & ELEVATED POND SHADER (BotW / Short Hike)
// ============================================================================

export function createCascadeWaterMaterial(
  timeUniform: { value: number },
  isWaterfall = false,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: timeUniform,
      uIsWaterfall: { value: isWaterfall ? 1.0 : 0.0 },
      uShallowCol: { value: new THREE.Color(0x52e6dc) },
      uMidCol: { value: new THREE.Color(0x22a6c4) },
      uFoamCol: { value: new THREE.Color(0xeefcff) },
    },
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vWorldPos;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uIsWaterfall;
      uniform vec3 uShallowCol;
      uniform vec3 uMidCol;
      uniform vec3 uFoamCol;

      varying vec2 vUv;
      varying vec3 vWorldPos;

      float wHash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
      }

      float wNoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(wHash(i), wHash(i + vec2(1.0, 0.0)), u.x),
          mix(wHash(i + vec2(0.0, 1.0)), wHash(i + vec2(1.0, 1.0)), u.x),
          u.y
        );
      }

      void main() {
        if (uIsWaterfall > 0.5) {
          // Vertical cel-shaded rushing waterfall ribbons with crest & plunge foam
          vec2 flowA = vec2(vUv.x * 5.2, vUv.y * 2.8 + uTime * 2.1);
          vec2 flowB = vec2(vUv.x * 10.5 + 2.3, vUv.y * 4.5 + uTime * 3.0);
          float streak = wNoise(flowA) * 0.65 + wNoise(flowB) * 0.35;
          float foamBand = smoothstep(0.60, 0.76, streak);
          float topFoam = smoothstep(0.74, 0.96, vUv.y);
          float botFoam = 1.0 - smoothstep(0.02, 0.24, vUv.y);
          float sideFade = smoothstep(0.0, 0.14, vUv.x) * (1.0 - smoothstep(0.86, 1.0, vUv.x));

          vec3 body = mix(uMidCol, uShallowCol, smoothstep(0.25, 0.75, streak));
          float totalFoam = clamp(foamBand * 0.78 + topFoam * 0.65 + botFoam * 0.72, 0.0, 1.0);
          vec3 col = mix(body, uFoamCol, totalFoam);
          float alpha = sideFade * (0.76 + totalFoam * 0.2);
          gl_FragColor = vec4(col, alpha);
        } else {
          // Elevated crystal pond / river pool with concentric shoreline foam & caustics
          vec2 centered = (vUv - 0.5) * 2.0;
          float r = length(centered);
          if (r > 1.0) discard;

          vec2 uvA = vWorldPos.xz * 0.22 + vec2(uTime * 0.24, uTime * 0.16);
          vec2 uvB = vWorldPos.xz * 0.38 + vec2(-uTime * 0.18, uTime * 0.22);
          float n = wNoise(uvA) * 0.55 + wNoise(uvB) * 0.45;
          float caustic = smoothstep(0.64, 0.84, n);
          float rimWave = smoothstep(0.74, 0.92, r + sin(uTime * 2.4 + atan(centered.y, centered.x) * 4.0) * 0.04);

          vec3 col = mix(uMidCol, uShallowCol, smoothstep(0.2, 0.82, r) * 0.75 + caustic * 0.35);
          col = mix(col, uFoamCol, clamp(rimWave * 0.75 + caustic * 0.22, 0.0, 0.88));
          float alpha = (1.0 - smoothstep(0.88, 1.0, r)) * (0.84 + rimWave * 0.12);
          gl_FragColor = vec4(col, alpha);
        }
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
}

// ============================================================================
// CUSTOM GLSL ATMOSPHERIC SKY DOME SHADER
// (Golden-Amber Sun Corona + Scattering + Dual Cloud Layers + Golden Horizon Mist)
// ============================================================================

export interface AtmosphericSkyUniforms {
  uTime: { value: number };
  uSunDir: { value: THREE.Vector3 };
  uZenithColor: { value: THREE.Color };
  uMidSkyColor: { value: THREE.Color };
  uHorizonColor: { value: THREE.Color };
  uOpacity: { value: number };
}

export function createAtmosphericSkyMaterial(
  uniforms: AtmosphericSkyUniforms,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: uniforms.uTime,
      uSunDir: uniforms.uSunDir,
      uZenithColor: uniforms.uZenithColor,
      uMidSkyColor: uniforms.uMidSkyColor,
      uHorizonColor: uniforms.uHorizonColor,
      uOpacity: uniforms.uOpacity,
      uSunColor: { value: new THREE.Color(0xfff2c6) },
      uAmberCorona: { value: new THREE.Color(0xffbe6b) },
      uHorizonMist: { value: new THREE.Color(0xfce6bd) },
    },
    vertexShader: `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uSunDir;
      uniform vec3 uZenithColor;
      uniform vec3 uMidSkyColor;
      uniform vec3 uHorizonColor;
      uniform vec3 uSunColor;
      uniform vec3 uAmberCorona;
      uniform vec3 uHorizonMist;
      uniform float uOpacity;

      varying vec3 vDir;

      float hash2(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
      }

      float noise2(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash2(i), hash2(i + vec2(1.0, 0.0)), u.x),
          mix(hash2(i + vec2(0.0, 1.0)), hash2(i + vec2(1.0, 1.0)), u.x),
          u.y
        );
      }

      float fbmCloud(vec2 p) {
        float v = 0.0;
        float a = 0.5;
        for (int i = 0; i < 3; i++) {
          v += noise2(p) * a;
          p = p * 2.04 + vec2(3.1, 1.7);
          a *= 0.5;
        }
        return v;
      }

      void main() {
        vec3 dir = normalize(vDir);
        float h = clamp(dir.y, 0.0, 1.0);

        // Rich painterly 3-band storybook sky gradient
        vec3 richZenith = uZenithColor * vec3(0.90, 0.95, 1.08);
        vec3 sky = mix(uHorizonColor, uMidSkyColor, smoothstep(0.0, 0.26, h));
        sky = mix(sky, richZenith, smoothstep(0.18, 0.78, h));

        // Warmer golden-amber sun corona, atmospheric Mie scattering & luminous sun disc
        vec3 sunDir = normalize(uSunDir);
        float sunDot = max(dot(dir, sunDir), 0.0);
        float scatterBroad = pow(sunDot, 3.0) * (0.22 + (1.0 - h) * 0.24);
        float amberCorona = pow(sunDot, 11.0) * 0.42;
        float innerHalo = pow(sunDot, 56.0) * 0.52;
        float sunDisc = smoothstep(0.9962, 0.9990, sunDot);
        sky += uAmberCorona * (scatterBroad + amberCorona);
        sky += uSunColor * (innerHalo + sunDisc * 1.18);

        // Two-layer drifting soft procedural storybook clouds
        if (dir.y > 0.03) {
          float horizonFade = smoothstep(0.03, 0.20, dir.y);
          float zenithFade = 1.0 - smoothstep(0.76, 0.98, dir.y);

          // Upper layer: high-altitude wispy sunlit cirrus streaks
          vec2 cirrusUv = (dir.xz / (dir.y + 0.34)) * vec2(0.85, 1.95) + vec2(uTime * 0.006, -uTime * 0.003);
          float cHigh = noise2(cirrusUv) * 0.65 + noise2(cirrusUv * 2.15 + vec2(4.2, 1.9)) * 0.35;
          float cirrusMask = smoothstep(0.52, 0.84, cHigh) * smoothstep(0.10, 0.30, dir.y) * zenithFade;
          vec3 cirrusCol = mix(vec3(0.96, 0.97, 1.0), uSunColor, 0.35 + pow(sunDot, 2.5) * 0.45);
          sky = mix(sky, cirrusCol, cirrusMask * 0.34);

          // Lower layer: sunlit golden-rimmed storybook cloud wisps with soft cool undersides
          vec2 cloudUv = (dir.xz / (dir.y + 0.22)) * 1.18 + vec2(uTime * 0.015, uTime * 0.009);
          float cLow = fbmCloud(cloudUv);
          vec2 sunStep = sunDir.xz * 0.14;
          float cSunSample = noise2(cloudUv + sunStep) * 0.6 + noise2((cloudUv + sunStep) * 2.04 + vec2(3.1, 1.7)) * 0.4;
          float cloudMask = smoothstep(0.45, 0.76, cLow) * horizonFade * (1.0 - smoothstep(0.68, 0.95, dir.y));
          float litEdge = clamp((cLow - cSunSample) * 2.4 + 0.52 + pow(sunDot, 2.2) * 0.45, 0.0, 1.0);
          vec3 cloudShadow = mix(uMidSkyColor * vec3(0.76, 0.80, 0.92), vec3(0.78, 0.82, 0.92), 0.35);
          vec3 cloudLit = mix(vec3(1.0, 0.98, 0.93), uAmberCorona * 1.12, pow(sunDot, 2.0) * 0.55);
          vec3 cloudCol = mix(cloudShadow, cloudLit, smoothstep(0.15, 0.88, litEdge));
          float rimBand = smoothstep(0.42, 0.56, cLow) * (1.0 - smoothstep(0.56, 0.72, cLow));
          cloudCol += uSunColor * rimBand * (0.28 + pow(sunDot, 3.0) * 0.52);
          sky = mix(sky, cloudCol, cloudMask * 0.66);
        }

        // Creamy golden-mist horizon band blending seamlessly into distance fog
        float horizonLum = dot(uHorizonColor, vec3(0.299, 0.587, 0.114));
        float dayFactor = smoothstep(0.22, 0.65, horizonLum);
        vec3 warmMist = mix(uHorizonColor, uHorizonMist, 0.44 * dayFactor);
        warmMist = mix(warmMist, uAmberCorona * 1.04, pow(sunDot, 2.5) * 0.32 * dayFactor);
        float mistBand = pow(1.0 - h, 4.5);
        sky = mix(sky, warmMist, mistBand * 0.56);
        float fogSeam = smoothstep(0.06, 0.0, h);
        sky = mix(sky, uHorizonColor, fogSeam * 0.65);

        gl_FragColor = vec4(sky, uOpacity);
      }
    `,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    transparent: true,
  });
}

// ============================================================================
// VOLUMETRIC GOD-RAY SUNBEAM SHADER
// ============================================================================

export function createVolumetricShaftMaterial(
  timeUniform: { value: number },
  colorHex = 0xfff0be,
  opacity = 0.14,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: timeUniform,
      uColor: { value: new THREE.Color(colorHex) },
      uOpacity: { value: opacity },
    },
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewDir;

      void main() {
        vUv = uv;
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vNormalView = normalize(normalMatrix * normal);
        vViewDir = normalize(-mvPos.xyz);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uColor;
      uniform float uOpacity;

      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewDir;

      float hash2(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
      }

      float dustMoteLayer(vec2 uv, vec2 scale, vec2 velocity, float time) {
        vec2 p = uv * scale + velocity * time;
        vec2 cell = floor(p);
        cell.x = mod(cell.x, scale.x);
        vec2 f = fract(p);
        float rnd = hash2(cell);
        vec2 center = vec2(
          0.24 + 0.52 * fract(rnd * 13.7),
          0.24 + 0.52 * fract(rnd * 29.3)
        );
        center += vec2(sin(time * 0.85 + rnd * 6.283), cos(time * 0.65 + rnd * 9.425)) * 0.14;
        float dist = length(f - center);
        float twinkle = 0.52 + 0.48 * sin(time * (1.7 + rnd * 2.1) + rnd * 12.566);
        float moteMask = step(0.56, rnd);
        return smoothstep(0.19, 0.025, dist) * twinkle * moteMask;
      }

      void main() {
        // Soft vertical fade at both ends so the beam never shows hard cone caps
        float verticalFade = smoothstep(0.0, 0.42, vUv.y) * (1.0 - smoothstep(0.54, 1.0, vUv.y));
        // Steep view-angle Fresnel edge falloff so sunbeam sides melt softly into air
        float edgeSoft = pow(abs(dot(normalize(vNormalView), normalize(vViewDir))), 2.65);

        // Dreamy drifting sun-curtain ribbons along the god ray
        float curtainA = 0.5 + 0.5 * sin(vUv.x * 18.84 + uTime * 0.55 + vUv.y * 2.4);
        float curtainB = 0.5 + 0.5 * cos(vUv.x * 31.41 - uTime * 0.38 - vUv.y * 4.5);
        float shimmer = 0.72 + 0.28 * (curtainA * 0.62 + curtainB * 0.38);

        // Two-layer lazily drifting luminous dust motes suspended in the sunbeam
        float motesA = dustMoteLayer(vUv, vec2(12.0, 18.0), vec2(0.08, -0.14), uTime);
        float motesB = dustMoteLayer(vUv + vec2(0.37, 0.19), vec2(20.0, 28.0), vec2(-0.06, -0.09), uTime);
        float motes = clamp(motesA * 0.85 + motesB * 0.65, 0.0, 1.0);

        // Warmer sunlit core tint + glowing dust-mote sparkle boost
        vec3 warmCore = mix(uColor, vec3(1.0, 0.92, 0.68), 0.3);
        vec3 finalCol = mix(uColor, warmCore, edgeSoft * 0.65) + warmCore * motes * 0.65;
        float alpha = verticalFade * edgeSoft * (shimmer * 0.78 + motes * 0.62) * uOpacity;
        gl_FragColor = vec4(finalCol, clamp(alpha, 0.0, 0.62));
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
}
