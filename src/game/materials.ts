import * as THREE from 'three';
import {
  applyCelShadedToonShader,
  applyFresnelRimShader,
  createToonGradientMap,
  generateSurfaceMaps,
  tileableFbm,
  type ProceduralSurfaceMaps,
} from './shaders';

export { createToonGradientMap };

/**
 * Convenience factory for MeshToonMaterial wired to the island's shared
 * 4-step cel-shaded DataTexture gradient map.
 */
export function createCelToonMaterial(
  params: THREE.MeshToonMaterialParameters,
  gradientMap?: THREE.DataTexture,
): THREE.MeshToonMaterial {
  return new THREE.MeshToonMaterial({
    gradientMap: gradientMap ?? createToonGradientMap(4),
    ...params,
  });
}

export interface MaterialLibrary {
  mossGround: THREE.MeshStandardMaterial;
  forestPath: THREE.MeshStandardMaterial;
  bark: THREE.MeshStandardMaterial;
  leafCanopy: THREE.MeshStandardMaterial;
  leafBright: THREE.MeshStandardMaterial;
  stone: THREE.MeshStandardMaterial;
  darkStone: THREE.MeshStandardMaterial;
  caveStone: THREE.MeshStandardMaterial;
  volcanoRock: THREE.MeshStandardMaterial;
  redBridgeStone: THREE.MeshStandardMaterial;
  wood: THREE.MeshStandardMaterial;
  water: THREE.MeshStandardMaterial;
  coldPool: THREE.MeshStandardMaterial;
  lava: THREE.MeshStandardMaterial;
  trampolineCap: THREE.MeshStandardMaterial;
  trampolineStem: THREE.MeshStandardMaterial;
  glowMushroomCap: THREE.MeshStandardMaterial;
  crystal: THREE.MeshStandardMaterial;
  lanternFlame: THREE.MeshStandardMaterial;
  lanternUnlit: THREE.MeshStandardMaterial;
  bugGlow: THREE.MeshStandardMaterial;
  vine: THREE.MeshStandardMaterial;
  thatchRoof: THREE.MeshStandardMaterial;
  ancientMossStone: THREE.MeshStandardMaterial;
  contactShadow: THREE.MeshBasicMaterial;
  toonGradientMap: THREE.DataTexture;
  barkMaps: ProceduralSurfaceMaps;
  stoneMaps: ProceduralSurfaceMaps;
  volcanoMaps: ProceduralSurfaceMaps;
  dispose: () => void;
}

function makeCanvasTexture(
  size: number,
  draw: (ctx: CanvasRenderingContext2D, size: number) => void,
  repeatX = 1,
  repeatY = 1,
  isColor = true,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  draw(ctx, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  if (isColor) {
    tex.colorSpace = THREE.SRGBColorSpace;
  }
  return tex;
}

function drawWrappedArc(
  ctx: CanvasRenderingContext2D,
  size: number,
  x: number,
  y: number,
  r: number,
): void {
  for (let ox = -size; ox <= size; ox += size) {
    if (x + ox + r < 0 || x + ox - r > size) continue;
    for (let oy = -size; oy <= size; oy += size) {
      if (y + oy + r < 0 || y + oy - r > size) continue;
      ctx.beginPath();
      ctx.arc(x + ox, y + oy, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function drawWrappedEllipse(
  ctx: CanvasRenderingContext2D,
  size: number,
  x: number,
  y: number,
  rx: number,
  ry: number,
): void {
  for (let ox = -size; ox <= size; ox += size) {
    if (x + ox + rx < 0 || x + ox - rx > size) continue;
    for (let oy = -size; oy <= size; oy += size) {
      if (y + oy + ry < 0 || y + oy - ry > size) continue;
      ctx.beginPath();
      ctx.ellipse(x + ox, y + oy, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function createMossTexture(anisotropy: number): THREE.CanvasTexture {
  const tex = makeCanvasTexture(
    256,
    (ctx, size) => {
      // Deeper, lusher mossy forest emerald base
      ctx.fillStyle = '#3d6836';
      ctx.fillRect(0, 0, size, size);
      let seed = 1337;
      const rand = () => {
        seed = (seed * 16807) % 2147483647;
        return (seed - 1) / 2147483646;
      };
      // Layered cool forest shadow beds, lush emerald clumps & warm sunlit golden-moss patches
      for (let i = 0; i < 320; i++) {
        const x = rand() * size;
        const y = rand() * size;
        const r = 5 + rand() * 19;
        const t = rand();
        ctx.fillStyle =
          t < 0.28
            ? 'rgba(26, 54, 34, 0.42)'
            : t < 0.62
              ? 'rgba(62, 114, 52, 0.38)'
              : t < 0.86
                ? 'rgba(150, 174, 68, 0.30)'
                : 'rgba(186, 198, 82, 0.22)';
        drawWrappedArc(ctx, size, x, y, r);
      }
      // Crisp painterly blade tufts: sunlit chartreuse tips & cool forest shadow flecks
      for (let i = 0; i < 520; i++) {
        const x = rand() * size;
        const y = rand() * size;
        const t = rand();
        ctx.fillStyle =
          t > 0.56
            ? 'rgba(176, 204, 92, 0.34)'
            : t > 0.24
              ? 'rgba(22, 44, 30, 0.34)'
              : 'rgba(128, 168, 72, 0.30)';
        ctx.fillRect(x, y, 2, 4 + rand() * 3);
      }
    },
    6,
    6,
  );
  tex.anisotropy = anisotropy;
  return tex;
}

function createStoneTexture(
  baseColor: string,
  highlight: string,
  mortar: string,
  anisotropy: number,
  creviceTint?: string,
): THREE.CanvasTexture {
  const tex = makeCanvasTexture(
    256,
    (ctx, size) => {
      ctx.fillStyle = baseColor;
      ctx.fillRect(0, 0, size, size);
      let seed = 4201;
      const rand = () => {
        seed = (seed * 16807) % 2147483647;
        return (seed - 1) / 2147483646;
      };
      // Soft broad mineral weathering patches across ashlar courses
      for (let i = 0; i < 95; i++) {
        const x = rand() * size;
        const y = rand() * size;
        const r = 8 + rand() * 20;
        ctx.fillStyle = rand() > 0.48 ? highlight : mortar;
        ctx.globalAlpha = 0.45;
        drawWrappedArc(ctx, size, x, y, r);
      }
      ctx.globalAlpha = 1;

      // Chiseled monolith mortar lines with subtle sunlit upper bevel & optional crevice moss/ember tint
      for (let y = 0; y < size; y += 64) {
        if (creviceTint) {
          ctx.strokeStyle = creviceTint;
          ctx.lineWidth = 7;
          ctx.beginPath();
          ctx.moveTo(0, y + 1);
          ctx.lineTo(size, y + 1);
          ctx.stroke();
        }
        ctx.strokeStyle = highlight;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(0, y + 3);
        ctx.lineTo(size, y + 3);
        ctx.stroke();

        ctx.strokeStyle = mortar;
        ctx.lineWidth = 3.2;
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(size, y);
        ctx.stroke();

        const offset = ((y / 64) % 2) * 32;
        for (let x = offset; x < size; x += 64) {
          if (creviceTint) {
            ctx.strokeStyle = creviceTint;
            ctx.lineWidth = 6;
            ctx.beginPath();
            ctx.moveTo(x, y);
            ctx.lineTo(x, y + 64);
            ctx.stroke();
          }
          ctx.strokeStyle = mortar;
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.moveTo(x, y);
          ctx.lineTo(x, y + 64);
          ctx.stroke();
        }
      }

      // Organic weathered flecks & tucked crevice moss/ember accents
      for (let i = 0; i < 290; i++) {
        const t = rand();
        ctx.fillStyle =
          creviceTint && t < 0.24 ? creviceTint : t > 0.56 ? highlight : mortar;
        ctx.fillRect(rand() * size, rand() * size, 3 + rand() * 8, 2.5 + rand() * 6);
      }
    },
    2,
    2,
  );
  tex.anisotropy = anisotropy;
  return tex;
}

function createBarkTexture(anisotropy: number): THREE.CanvasTexture {
  const tex = makeCanvasTexture(
    256,
    (ctx, size) => {
      // Richer warm chestnut-oak bark base
      ctx.fillStyle = '#583823';
      ctx.fillRect(0, 0, size, size);
      let seed = 9001;
      const rand = () => {
        seed = (seed * 16807) % 2147483647;
        return (seed - 1) / 2147483646;
      };
      // Deep vertical oak-bark furrows, warm chestnut ridges & sunlit cinnamon edges
      for (let i = 0; i < 140; i++) {
        const x = rand() * size;
        const w = 2.2 + rand() * 7.5;
        const t = rand();
        ctx.fillStyle =
          t < 0.44
            ? 'rgba(38, 21, 12, 0.66)'
            : t < 0.82
              ? 'rgba(124, 82, 46, 0.44)'
              : 'rgba(156, 108, 62, 0.24)';
        ctx.fillRect(x, 0, w, size);
        if (x + w > size) {
          ctx.fillRect(x - size, 0, w, size);
        }
      }
      // Subtle horizontal bark-plate cracks for Ancient Oak character
      for (let i = 0; i < 65; i++) {
        const x = rand() * size;
        const y = rand() * size;
        ctx.fillStyle = 'rgba(32, 18, 10, 0.36)';
        ctx.fillRect(x, y, 6 + rand() * 14, 1.5 + rand() * 2);
      }
      // Mossy green lichen patches nestled near bark crevices
      for (let i = 0; i < 95; i++) {
        const x = rand() * size;
        const y = rand() * size;
        const rx = 6 + rand() * 14;
        const ry = 3.5 + rand() * 7;
        ctx.fillStyle =
          rand() > 0.32 ? 'rgba(72, 116, 52, 0.40)' : 'rgba(126, 160, 68, 0.28)';
        drawWrappedEllipse(ctx, size, x, y, rx, ry);
      }
    },
    2,
    3,
  );
  tex.anisotropy = anisotropy;
  return tex;
}

function createContactShadowTexture(): THREE.CanvasTexture {
  return makeCanvasTexture(
    128,
    (ctx, size) => {
      const grad = ctx.createRadialGradient(size / 2, size / 2, 4, size / 2, size / 2, size / 2);
      grad.addColorStop(0, 'rgba(6, 12, 10, 0.74)');
      grad.addColorStop(0.55, 'rgba(6, 12, 10, 0.34)');
      grad.addColorStop(1, 'rgba(6, 12, 10, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, size, size);
    },
    1,
    1,
    false,
  );
}

export function createMaterialLibrary(renderer: THREE.WebGLRenderer): MaterialLibrary {
  const maxAniso = Math.min(renderer.capabilities.getMaxAnisotropy(), 8);
  const textures: THREE.Texture[] = [];
  const materials: THREE.Material[] = [];
  const mapPacks: ProceduralSurfaceMaps[] = [];

  const trackTex = <T extends THREE.Texture>(t: T): T => {
    textures.push(t);
    return t;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };
  const trackPack = (p: ProceduralSurfaceMaps): ProceduralSurfaceMaps => {
    mapPacks.push(p);
    return p;
  };

  // Shared 4-band cel-shaded toon gradient map for unified BotW / Short Hike shading
  const toonGradientMap = trackTex(createToonGradientMap(4));

  // Procedural color textures
  const mossTex = trackTex(createMossTexture(maxAniso));
  const stoneTex = trackTex(
    createStoneTexture(
      '#828375',
      'rgba(206, 199, 176, 0.26)',
      'rgba(38, 46, 42, 0.42)',
      maxAniso,
      'rgba(72, 112, 54, 0.34)',
    ),
  );
  const volcanoTex = trackTex(
    createStoneTexture(
      '#353340',
      'rgba(104, 102, 122, 0.28)',
      'rgba(18, 17, 26, 0.62)',
      maxAniso,
      'rgba(52, 50, 68, 0.32)',
    ),
  );
  const barkTex = trackTex(createBarkTexture(maxAniso));
  const shadowTex = trackTex(createContactShadowTexture());

  // =========================================================================
  // PROCEDURAL NOISE NORMAL + ROUGHNESS + AO MAP PACKS (LINEAR DATA TEXTURES)
  // =========================================================================
  const mossMaps = trackPack(
    generateSurfaceMaps({
      size: 128,
      repeatX: 6,
      repeatY: 6,
      anisotropy: maxAniso,
      normalStrength: 2.5,
      roughnessMin: 0.7,
      roughnessMax: 0.95,
      aoStrength: 0.52,
      heightFn: (u, v) => tileableFbm(u, v, 8, 4, 11),
    }),
  );

  const barkMaps = trackPack(
    generateSurfaceMaps({
      size: 128,
      repeatX: 2,
      repeatY: 3,
      anisotropy: maxAniso,
      normalStrength: 3.3,
      roughnessMin: 0.66,
      roughnessMax: 0.96,
      aoStrength: 0.6,
      heightFn: (u, v) => {
        // Anisotropic vertical tree-bark furrows + cross-knobs
        const ridges = Math.sin(u * Math.PI * 16 + tileableFbm(u, v, 4, 2, 23) * 3.8) * 0.5 + 0.5;
        const grain = tileableFbm(u * 2, v, 6, 3, 29);
        return ridges * 0.62 + grain * 0.38;
      },
    }),
  );

  const stoneMaps = trackPack(
    generateSurfaceMaps({
      size: 128,
      repeatX: 2,
      repeatY: 2,
      anisotropy: maxAniso,
      normalStrength: 3.0,
      roughnessMin: 0.56,
      roughnessMax: 0.94,
      aoStrength: 0.58,
      heightFn: (u, v) => {
        // Chiseled ashlar stone blocks + subtle pitted limestone noise
        const row = Math.floor(v * 4);
        const shift = (row % 2) * 0.5;
        const fx = (u * 4 + shift) % 1;
        const fy = (v * 4) % 1;
        const edgeDist = Math.min(fx, 1 - fx, fy, 1 - fy);
        const mortarMask = THREE.MathUtils.smoothstep(edgeDist, 0.0, 0.09);
        const pit = tileableFbm(u, v, 8, 3, 41);
        return mortarMask * (0.58 + pit * 0.42);
      },
    }),
  );

  const volcanoMaps = trackPack(
    generateSurfaceMaps({
      size: 128,
      repeatX: 2,
      repeatY: 2,
      anisotropy: maxAniso,
      normalStrength: 3.5,
      roughnessMin: 0.48,
      roughnessMax: 0.95,
      aoStrength: 0.64,
      heightFn: (u, v) => {
        const n1 = tileableFbm(u, v, 6, 4, 53);
        const ridge = 1 - Math.abs(tileableFbm(u, v, 5, 3, 61) * 2 - 1);
        return n1 * 0.45 + ridge * 0.55;
      },
    }),
  );

  const waterRippleMaps = trackPack(
    generateSurfaceMaps({
      size: 128,
      repeatX: 4,
      repeatY: 4,
      anisotropy: maxAniso,
      normalStrength: 1.7,
      roughnessMin: 0.08,
      roughnessMax: 0.26,
      aoStrength: 0.15,
      heightFn: (u, v) => {
        const w1 = tileableFbm(u, v, 6, 3, 71);
        const w2 = Math.sin((u * 6 + v * 4) * Math.PI * 2) * 0.15 + 0.5;
        return w1 * 0.72 + w2 * 0.28;
      },
    }),
  );

  const mossGround = trackMat(
    new THREE.MeshStandardMaterial({
      map: mossTex,
      normalMap: mossMaps.normalMap,
      normalScale: new THREE.Vector2(0.42, 0.42),
      roughnessMap: mossMaps.roughnessMap,
      aoMap: mossMaps.aoMap,
      aoMapIntensity: 0.44,
      color: 0xffffff,
      roughness: 0.9,
      metalness: 0.02,
    }),
  );
  applyFresnelRimShader(mossGround, 0xe8f39e, 0.12, 3.4);

  const leafCanopy = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x44853b,
      normalMap: mossMaps.normalMap,
      normalScale: new THREE.Vector2(0.48, 0.48),
      roughnessMap: mossMaps.roughnessMap,
      aoMap: mossMaps.aoMap,
      aoMapIntensity: 0.44,
      roughness: 0.8,
      metalness: 0.03,
    }),
  );
  applyFresnelRimShader(leafCanopy, 0xebfa96, 0.28, 2.7);

  const leafBright = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x6ca844,
      normalMap: mossMaps.normalMap,
      normalScale: new THREE.Vector2(0.42, 0.42),
      roughnessMap: mossMaps.roughnessMap,
      aoMap: mossMaps.aoMap,
      aoMapIntensity: 0.36,
      roughness: 0.7,
      metalness: 0.03,
    }),
  );
  applyFresnelRimShader(leafBright, 0xfff2a6, 0.32, 2.5);

  const trampolineCap = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xd4462c,
      emissive: 0x421108,
      emissiveIntensity: 0.24,
      normalMap: mossMaps.normalMap,
      normalScale: new THREE.Vector2(0.35, 0.35),
      roughnessMap: mossMaps.roughnessMap,
      aoMap: mossMaps.aoMap,
      aoMapIntensity: 0.35,
      roughness: 0.42,
      metalness: 0.04,
    }),
  );
  applyFresnelRimShader(trampolineCap, 0xffd8a8, 0.32, 2.8);

  const crystal = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x8cefff,
      emissive: 0x248a93,
      emissiveIntensity: 0.72,
      roughness: 0.14,
      metalness: 0.28,
    }),
  );
  applyFresnelRimShader(crystal, 0xc9fbff, 0.55, 2.4);

  const water = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x1b8b9e,
      emissive: 0x093446,
      emissiveIntensity: 0.24,
      normalMap: waterRippleMaps.normalMap,
      normalScale: new THREE.Vector2(0.68, 0.68),
      roughnessMap: waterRippleMaps.roughnessMap,
      roughness: 0.15,
      metalness: 0.28,
      transparent: true,
      opacity: 0.86,
    }),
  );
  applyFresnelRimShader(water, 0xbef5ff, 0.44, 2.7);

  const coldPool = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x3cd4cf,
      emissive: 0x146170,
      emissiveIntensity: 0.54,
      normalMap: waterRippleMaps.normalMap,
      normalScale: new THREE.Vector2(0.58, 0.58),
      roughnessMap: waterRippleMaps.roughnessMap,
      roughness: 0.12,
      metalness: 0.24,
    }),
  );
  applyFresnelRimShader(coldPool, 0xd4fcff, 0.48, 2.5);

  const stone = trackMat(
    new THREE.MeshStandardMaterial({
      map: stoneTex,
      normalMap: stoneMaps.normalMap,
      normalScale: new THREE.Vector2(0.62, 0.62),
      roughnessMap: stoneMaps.roughnessMap,
      aoMap: stoneMaps.aoMap,
      aoMapIntensity: 0.56,
      color: 0xffffff,
      roughness: 0.86,
      metalness: 0.04,
    }),
  );
  applyCelShadedToonShader(stone, {
    shadowTintHex: 0xc2d0e6,
    sunTintHex: 0xfff5de,
    rimColorHex: 0xe6f0e8,
    celStrength: 0.58,
    rimStrength: 0.14,
  });

  const darkStone = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x45504a,
      normalMap: stoneMaps.normalMap,
      normalScale: new THREE.Vector2(0.56, 0.56),
      roughnessMap: stoneMaps.roughnessMap,
      aoMap: stoneMaps.aoMap,
      aoMapIntensity: 0.54,
      roughness: 0.86,
      metalness: 0.06,
    }),
  );
  applyCelShadedToonShader(darkStone, {
    shadowTintHex: 0xb6c5e0,
    sunTintHex: 0xf7efe0,
    rimColorHex: 0xd6e6df,
    celStrength: 0.62,
    rimStrength: 0.15,
  });

  const caveStone = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x344354,
      normalMap: volcanoMaps.normalMap,
      normalScale: new THREE.Vector2(0.6, 0.6),
      roughnessMap: volcanoMaps.roughnessMap,
      aoMap: volcanoMaps.aoMap,
      aoMapIntensity: 0.58,
      roughness: 0.84,
      metalness: 0.08,
    }),
  );
  applyCelShadedToonShader(caveStone, {
    shadowTintHex: 0xaac2e6,
    sunTintHex: 0xeaf4ff,
    rimColorHex: 0x9de6f5,
    celStrength: 0.62,
    rimStrength: 0.18,
  });

  const volcanoRock = trackMat(
    new THREE.MeshStandardMaterial({
      map: volcanoTex,
      normalMap: volcanoMaps.normalMap,
      normalScale: new THREE.Vector2(0.68, 0.68),
      roughnessMap: volcanoMaps.roughnessMap,
      aoMap: volcanoMaps.aoMap,
      aoMapIntensity: 0.58,
      color: 0xffffff,
      roughness: 0.86,
      metalness: 0.08,
    }),
  );
  applyCelShadedToonShader(volcanoRock, {
    shadowTintHex: 0xa8b4db,
    sunTintHex: 0xffeede,
    rimColorHex: 0xd4d0eb,
    celStrength: 0.72,
    rimStrength: 0.2,
  });

  const redBridgeStone = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x9e4332,
      emissive: 0x3a1208,
      emissiveIntensity: 0.28,
      normalMap: stoneMaps.normalMap,
      normalScale: new THREE.Vector2(0.56, 0.56),
      roughnessMap: stoneMaps.roughnessMap,
      aoMap: stoneMaps.aoMap,
      aoMapIntensity: 0.54,
      roughness: 0.74,
      metalness: 0.1,
    }),
  );
  applyCelShadedToonShader(redBridgeStone, {
    shadowTintHex: 0xb8a4c4,
    sunTintHex: 0xfff0d6,
    rimColorHex: 0xffcfb0,
    celStrength: 0.58,
    rimStrength: 0.18,
  });

  const ancientMossStone = trackMat(
    new THREE.MeshStandardMaterial({
      map: stoneTex,
      color: 0x9aa494,
      normalMap: stoneMaps.normalMap,
      normalScale: new THREE.Vector2(0.66, 0.66),
      roughnessMap: stoneMaps.roughnessMap,
      aoMap: stoneMaps.aoMap,
      aoMapIntensity: 0.58,
      roughness: 0.85,
      metalness: 0.04,
    }),
  );
  applyCelShadedToonShader(ancientMossStone, {
    shadowTintHex: 0xbfd0e2,
    sunTintHex: 0xfff6df,
    rimColorHex: 0xdcf2c4,
    celStrength: 0.6,
    rimStrength: 0.16,
  });

  return {
    mossGround,
    forestPath: trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xc9a36f,
        normalMap: mossMaps.normalMap,
        normalScale: new THREE.Vector2(0.34, 0.34),
        roughnessMap: mossMaps.roughnessMap,
        aoMap: mossMaps.aoMap,
        aoMapIntensity: 0.38,
        roughness: 0.92,
        metalness: 0.01,
      }),
    ),
    bark: trackMat(
      new THREE.MeshStandardMaterial({
        map: barkTex,
        normalMap: barkMaps.normalMap,
        normalScale: new THREE.Vector2(1.0, 1.0),
        roughnessMap: barkMaps.roughnessMap,
        aoMap: barkMaps.aoMap,
        aoMapIntensity: 0.68,
        color: 0xffffff,
        roughness: 0.88,
        metalness: 0.04,
      }),
    ),
    leafCanopy,
    leafBright,
    stone,
    darkStone,
    caveStone,
    volcanoRock,
    redBridgeStone,
    wood: trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x8e5c36,
        normalMap: barkMaps.normalMap,
        normalScale: new THREE.Vector2(0.68, 0.68),
        roughnessMap: barkMaps.roughnessMap,
        aoMap: barkMaps.aoMap,
        aoMapIntensity: 0.52,
        roughness: 0.82,
        metalness: 0.04,
      }),
    ),
    water,
    coldPool,
    lava: trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xff5a1f,
        emissive: 0xe63800,
        emissiveIntensity: 1.55,
        normalMap: volcanoMaps.normalMap,
        normalScale: new THREE.Vector2(0.5, 0.5),
        roughness: 0.35,
        metalness: 0.08,
      }),
    ),
    trampolineCap,
    trampolineStem: trackMat(
      new THREE.MeshStandardMaterial({ color: 0xf0e1be, roughness: 0.8, metalness: 0.02 }),
    ),
    glowMushroomCap: trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x3ad1b9,
        emissive: 0x168072,
        emissiveIntensity: 0.52,
        roughness: 0.36,
        metalness: 0.08,
      }),
    ),
    crystal,
    lanternFlame: trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xffe484,
        emissive: 0xff9d2e,
        emissiveIntensity: 1.85,
        roughness: 0.2,
        metalness: 0.05,
      }),
    ),
    lanternUnlit: trackMat(
      new THREE.MeshStandardMaterial({ color: 0x475452, roughness: 0.72, metalness: 0.15 }),
    ),
    bugGlow: trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xfff59e,
        emissive: 0xffcf40,
        emissiveIntensity: 1.65,
        roughness: 0.22,
        metalness: 0.05,
      }),
    ),
    vine: trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x3e8c3f,
        normalMap: barkMaps.normalMap,
        normalScale: new THREE.Vector2(0.48, 0.48),
        roughness: 0.7,
        metalness: 0.04,
      }),
    ),
    thatchRoof: trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xd9a84e,
        normalMap: barkMaps.normalMap,
        normalScale: new THREE.Vector2(0.75, 0.75),
        roughnessMap: barkMaps.roughnessMap,
        aoMap: barkMaps.aoMap,
        aoMapIntensity: 0.55,
        roughness: 0.88,
        metalness: 0.02,
      }),
    ),
    ancientMossStone,
    contactShadow: trackMat(
      new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, opacity: 0.5, depthWrite: false }),
    ),
    toonGradientMap,
    barkMaps,
    stoneMaps,
    volcanoMaps,
    dispose: () => {
      textures.forEach((t) => t.dispose());
      mapPacks.forEach((p) => p.dispose());
      materials.forEach((m) => m.dispose());
    },
  };
}
