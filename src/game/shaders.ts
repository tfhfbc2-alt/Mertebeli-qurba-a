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
      const aoVal = THREE.MathUtils.clamp(1 - cavity * 2.8 * aoStrength - (1 - hC) * 0.26 * aoStrength, 0.48, 1);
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
// PBR SHADER EXTENSIONS: FRESNEL RIM LIGHT & FOLIAGE WIND SWAY
// ============================================================================

/**
 * Extends any MeshStandardMaterial with a view-dependent Fresnel rim glow
 * via onBeforeCompile while keeping full Three.js PBR lighting & shadows intact.
 */
export function applyFresnelRimShader(
  material: THREE.MeshStandardMaterial,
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
 * Extends instanced tree foliage / ferns / flowers with gentle world-space GLSL
 * wind sway AND warm sunlit Fresnel backlit rim glow.
 */
export function applyFoliageWindAndRimShader(
  material: THREE.MeshStandardMaterial,
  timeUniform: { value: number },
  windStrength = 0.16,
  rimColorHex = 0xdff59a,
  rimStrength = 0.24,
): void {
  const rimColor = new THREE.Color(rimColorHex);
  const cacheKey = `foliage_wind_${windStrength.toFixed(2)}_${rimColorHex}_${rimStrength.toFixed(2)}`;
  material.customProgramCacheKey = () => cacheKey;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uWindTime = timeUniform;
    shader.uniforms.uWindStrength = { value: windStrength };
    shader.uniforms.uRimColor = { value: rimColor };
    shader.uniforms.uRimStrength = { value: rimStrength };

    shader.vertexShader =
      `uniform float uWindTime;\nuniform float uWindStrength;\n` + shader.vertexShader;

    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      `
      #include <begin_vertex>
      vec3 instOrigin = vec3(0.0);
      #ifdef USE_INSTANCING
        instOrigin = instanceMatrix[3].xyz;
      #endif
      float heightFactor = clamp(position.y * 0.22, 0.0, 1.6);
      float breezePhase = uWindTime * 1.65 + instOrigin.x * 0.11 + instOrigin.z * 0.09 + position.y * 0.4;
      float gust = sin(breezePhase) * 0.72 + cos(breezePhase * 0.55 + 1.4) * 0.28;
      transformed.x += gust * uWindStrength * heightFactor;
      transformed.z += cos(breezePhase * 0.85) * uWindStrength * 0.65 * heightFactor;
      `,
    );

    shader.fragmentShader =
      `uniform vec3 uRimColor;\nuniform float uRimStrength;\n` + shader.fragmentShader;

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <dithering_fragment>',
      `
      vec3 leafView = normalize(vViewPosition);
      float leafFresnel = pow(1.0 - clamp(dot(normalize(normal), leafView), 0.0, 1.0), 2.8);
      gl_FragColor.rgb += uRimColor * leafFresnel * uRimStrength;
      #include <dithering_fragment>
      `,
    );
  };
  material.needsUpdate = true;
}

/**
 * Extends instanced meadow grass tufts with rolling world-space wind sway,
 * smooth radial player-bend displacement, and a warm sunlit Fresnel tip glow.
 */
export function applyGrassWindAndBendShader(
  material: THREE.MeshStandardMaterial,
  timeUniform: { value: number },
  playerPosUniform: { value: THREE.Vector3 },
  windStrength = 0.14,
): void {
  const tipGlowColor = new THREE.Color(0xeaf9a2);
  const cacheKey = `grass_wind_bend_${windStrength.toFixed(3)}`;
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
      float tipWeight = clamp(position.y * 1.45, 0.0, 1.0);
      vGrassTip = tipWeight;
      float tipCurve = tipWeight * tipWeight;

      // Smooth rolling meadow breeze wave in world space
      float windPhase = uGrassTime * 2.1 + grassOrigin.x * 0.16 + grassOrigin.z * 0.13;
      float gust = sin(windPhase) * 0.68 + cos(windPhase * 0.48 + grassOrigin.x * 0.05) * 0.32;
      vec3 worldDisp = vec3(
        gust * uGrassWindStrength * tipWeight,
        0.0,
        cos(windPhase * 0.84 + 0.6) * uGrassWindStrength * 0.62 * tipWeight
      );

      // Interactive player bend: push grass tips smoothly away and slightly downward
      vec2 toTuft = grassOrigin.xz - uPlayerPos.xz;
      float dist = length(toTuft);
      float vertDist = abs(grassOrigin.y - uPlayerPos.y);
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
      uShallowColor: { value: new THREE.Color(0x3ec4cc) },
      uMidColor: { value: new THREE.Color(0x167d96) },
      uDeepColor: { value: new THREE.Color(0x0c4463) },
      uSunColor: { value: new THREE.Color(0xfff4c8) },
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
        vec2 uvA = vWorldPos.xz * 0.13 + vec2(uTime * 0.24, uTime * 0.15);
        vec2 uvB = vWorldPos.xz * 0.23 + vec2(-uTime * 0.19, uTime * 0.26);
        float nA = vnoise(uvA);
        float nB = vnoise(uvB);
        float ripple = (nA + nB) * 0.5;

        // Perturb wave normal with dual scrolling micro-ripples
        float eps = 0.25;
        float rX = vnoise(uvA + vec2(eps, 0.0)) - nA + (vnoise(uvB + vec2(eps, 0.0)) - nB) * 0.7;
        float rZ = vnoise(uvA + vec2(0.0, eps)) - nA + (vnoise(uvB + vec2(0.0, eps)) - nB) * 0.7;
        vec3 N = normalize(vWaveNormal + vec3(-rX * 0.42, 0.0, -rZ * 0.42));

        vec3 V = normalize(cameraPosition - vWorldPos);
        vec3 L = normalize(uSunDir);

        // Stylized shallow-to-deep turquoise ocean transition around the 440m island
        float radial = length(vWorldPos.xz);
        float shoreMask = 1.0 - smoothstep(148.0, 225.0, radial);
        float deepMask = smoothstep(205.0, 420.0, radial);
        vec3 waterBody = mix(uMidColor, uDeepColor, deepMask);
        waterBody = mix(waterBody, uShallowColor, shoreMask * 0.85);

        // Subtle sunlit underwater caustic shimmer in shallows
        float caustic = smoothstep(0.62, 0.88, nA * 0.55 + nB * 0.65);
        waterBody += vec3(0.18, 0.34, 0.32) * caustic * (shoreMask * 0.65 + 0.14);

        // Fresnel sky & horizon reflection (lightweight stylized water reflection)
        float ndotv = clamp(dot(N, V), 0.0, 1.0);
        float fresnel = pow(1.0 - ndotv, 3.6);
        vec3 R = reflect(-V, N);
        vec3 skyRefl = mix(uHorizonColor, uSkyColor, clamp(R.y * 1.45 + 0.1, 0.0, 1.0));
        vec3 color = mix(waterBody, skyRefl, clamp(fresnel * 0.78 + 0.08, 0.0, 0.86));

        // Sun specular reflection glitter path on wave crests
        vec3 H = normalize(L + V);
        float specTight = pow(max(dot(N, H), 0.0), 110.0) * 1.35;
        float specBroad = pow(max(dot(N, H), 0.0), 18.0) * 0.24;
        color += uSunColor * (specTight + specBroad);

        // Soft foam glints on high wave crests & near shallow coast
        float crestFoam = smoothstep(0.74, 0.94, vWaveCrest * 0.65 + ripple * 0.55);
        color = mix(color, vec3(0.92, 0.98, 1.0), crestFoam * (0.22 + shoreMask * 0.32));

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
// CUSTOM GLSL ATMOSPHERIC SKY DOME SHADER
// (Sun Disc + Mie Scattering Halo + Horizon Mist + Soft Procedural Cloud Bands)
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
      uSunColor: { value: new THREE.Color(0xfff5d6) },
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

        // Smooth 3-band atmospheric sky gradient
        vec3 sky = mix(uHorizonColor, uMidSkyColor, smoothstep(0.0, 0.24, h));
        sky = mix(sky, uZenithColor, smoothstep(0.18, 0.72, h));

        // Mie scattering halo & crisp warm sun disc
        vec3 sunDir = normalize(uSunDir);
        float sunDot = max(dot(dir, sunDir), 0.0);
        float mieGlow = pow(sunDot, 7.0) * 0.34 + pow(sunDot, 42.0) * 0.45;
        float sunDisc = smoothstep(0.9965, 0.9992, sunDot);
        sky += uSunColor * (mieGlow + sunDisc * 1.15);

        // Soft procedural storybook cloud wisps high across the sky dome
        if (dir.y > 0.04) {
          vec2 cloudUv = dir.xz / (dir.y + 0.24) * 1.15 + vec2(uTime * 0.014, uTime * 0.008);
          float c = fbmCloud(cloudUv);
          float cloudMask = smoothstep(0.46, 0.78, c) * smoothstep(0.04, 0.22, dir.y) * (1.0 - smoothstep(0.7, 0.96, dir.y));
          vec3 cloudCol = mix(vec3(0.97, 0.98, 1.0), uSunColor, pow(sunDot, 3.0) * 0.48);
          sky = mix(sky, cloudCol, cloudMask * 0.58);
        }

        // Warm horizon atmospheric haze band
        float horizonGlow = pow(1.0 - h, 6.0);
        sky = mix(sky, uHorizonColor * 1.04, horizonGlow * 0.48);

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

      void main() {
        // Soft vertical fade at both ends so the beam never shows hard cone caps
        float verticalFade = smoothstep(0.0, 0.34, vUv.y) * (1.0 - smoothstep(0.65, 1.0, vUv.y));
        // Soft cylindrical edge falloff using view-angle Fresnel
        float edgeSoft = pow(abs(dot(normalize(vNormalView), normalize(vViewDir))), 1.55);
        // Gentle drifting sun-mote shimmer bands
        float shimmer = 0.82 + 0.18 * sin(vUv.x * 18.84 + uTime * 0.7) * cos(vUv.y * 9.0 - uTime * 0.45);
        float alpha = verticalFade * edgeSoft * shimmer * uOpacity;
        gl_FragColor = vec4(uColor, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
}
