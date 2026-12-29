import * as THREE from 'three';
import {
  applyFresnelRimShader,
  generateSurfaceMaps,
  tileableFbm,
  type ProceduralSurfaceMaps,
} from './shaders';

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
  contactShadow: THREE.MeshBasicMaterial;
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

function createMossTexture(anisotropy: number): THREE.CanvasTexture {
  const tex = makeCanvasTexture(
    256,
    (ctx, size) => {
      ctx.fillStyle = '#486b42';
      ctx.fillRect(0, 0, size, size);
      let seed = 1337;
      const rand = () => {
        seed = (seed * 16807) % 2147483647;
        return (seed - 1) / 2147483646;
      };
      for (let i = 0; i < 280; i++) {
        const x = rand() * size;
        const y = rand() * size;
        const r = 5 + rand() * 18;
        const t = rand();
        ctx.fillStyle =
          t < 0.35
            ? 'rgba(86, 128, 66, 0.36)'
            : t < 0.7
              ? 'rgba(54, 88, 52, 0.36)'
              : 'rgba(122, 154, 78, 0.24)';
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
      }
      for (let i = 0; i < 420; i++) {
        const x = rand() * size;
        const y = rand() * size;
        ctx.fillStyle = rand() > 0.5 ? 'rgba(142, 180, 96, 0.28)' : 'rgba(30, 52, 32, 0.3)';
        ctx.fillRect(x, y, 2, 5);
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
      ctx.strokeStyle = mortar;
      ctx.lineWidth = 3;
      for (let y = 0; y < size; y += 64) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(size, y);
        ctx.stroke();
        const offset = ((y / 64) % 2) * 32;
        for (let x = offset; x < size; x += 64) {
          ctx.beginPath();
          ctx.moveTo(x, y);
          ctx.lineTo(x, y + 64);
          ctx.stroke();
        }
      }
      for (let i = 0; i < 260; i++) {
        ctx.fillStyle = rand() > 0.5 ? highlight : mortar;
        ctx.fillRect(rand() * size, rand() * size, 3 + rand() * 8, 3 + rand() * 6);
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
      ctx.fillStyle = '#5c412d';
      ctx.fillRect(0, 0, size, size);
      let seed = 9001;
      const rand = () => {
        seed = (seed * 16807) % 2147483647;
        return (seed - 1) / 2147483646;
      };
      for (let i = 0; i < 110; i++) {
        const x = rand() * size;
        const w = 2.5 + rand() * 7;
        ctx.fillStyle = rand() > 0.45 ? 'rgba(62, 41, 25, 0.58)' : 'rgba(122, 90, 58, 0.36)';
        ctx.fillRect(x, 0, w, size);
      }
      for (let i = 0; i < 70; i++) {
        ctx.fillStyle = 'rgba(72, 108, 56, 0.28)';
        ctx.beginPath();
        ctx.ellipse(rand() * size, rand() * size, 8 + rand() * 14, 4 + rand() * 6, 0, 0, Math.PI * 2);
        ctx.fill();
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

  // Procedural color textures
  const mossTex = trackTex(createMossTexture(maxAniso));
  const stoneTex = trackTex(
    createStoneTexture('#7d877f', 'rgba(168,180,170,0.22)', 'rgba(42,50,46,0.32)', maxAniso),
  );
  const volcanoTex = trackTex(
    createStoneTexture('#4a3d3b', 'rgba(110,78,66,0.24)', 'rgba(24,18,18,0.46)', maxAniso),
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
      normalStrength: 2.2,
      roughnessMin: 0.72,
      roughnessMax: 0.96,
      aoStrength: 0.48,
      heightFn: (u, v) => tileableFbm(u, v, 8, 4, 11),
    }),
  );

  const barkMaps = trackPack(
    generateSurfaceMaps({
      size: 128,
      repeatX: 2,
      repeatY: 3,
      anisotropy: maxAniso,
      normalStrength: 3.1,
      roughnessMin: 0.68,
      roughnessMax: 0.96,
      aoStrength: 0.56,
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
      normalStrength: 2.8,
      roughnessMin: 0.58,
      roughnessMax: 0.94,
      aoStrength: 0.54,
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
      normalStrength: 3.4,
      roughnessMin: 0.52,
      roughnessMax: 0.95,
      aoStrength: 0.6,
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

  const leafCanopy = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x3b6e3e,
      normalMap: mossMaps.normalMap,
      normalScale: new THREE.Vector2(0.45, 0.45),
      roughnessMap: mossMaps.roughnessMap,
      roughness: 0.86,
      metalness: 0.03,
    }),
  );
  applyFresnelRimShader(leafCanopy, 0xd8f59a, 0.22, 3.0);

  const leafBright = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x6ba649,
      normalMap: mossMaps.normalMap,
      normalScale: new THREE.Vector2(0.38, 0.38),
      roughnessMap: mossMaps.roughnessMap,
      roughness: 0.74,
      metalness: 0.03,
    }),
  );
  applyFresnelRimShader(leafBright, 0xe8faaa, 0.26, 2.8);

  const trampolineCap = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xd94d38,
      emissive: 0x3b1008,
      emissiveIntensity: 0.2,
      roughnessMap: mossMaps.roughnessMap,
      roughness: 0.46,
      metalness: 0.04,
    }),
  );
  applyFresnelRimShader(trampolineCap, 0xffd2a6, 0.28, 3.0);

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
      color: 0x24839e,
      emissive: 0x093040,
      emissiveIntensity: 0.22,
      normalMap: waterRippleMaps.normalMap,
      normalScale: new THREE.Vector2(0.65, 0.65),
      roughnessMap: waterRippleMaps.roughnessMap,
      roughness: 0.16,
      metalness: 0.28,
      transparent: true,
      opacity: 0.86,
    }),
  );
  applyFresnelRimShader(water, 0xbef5ff, 0.42, 2.8);

  const coldPool = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x45c4db,
      emissive: 0x165e73,
      emissiveIntensity: 0.52,
      normalMap: waterRippleMaps.normalMap,
      normalScale: new THREE.Vector2(0.55, 0.55),
      roughnessMap: waterRippleMaps.roughnessMap,
      roughness: 0.12,
      metalness: 0.24,
    }),
  );
  applyFresnelRimShader(coldPool, 0xd4fcff, 0.46, 2.5);

  return {
    mossGround: trackMat(
      new THREE.MeshStandardMaterial({
        map: mossTex,
        normalMap: mossMaps.normalMap,
        normalScale: new THREE.Vector2(0.65, 0.65),
        roughnessMap: mossMaps.roughnessMap,
        aoMap: mossMaps.aoMap,
        aoMapIntensity: 0.55,
        color: 0xffffff,
        roughness: 0.92,
        metalness: 0.03,
      }),
    ),
    forestPath: trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x9c835f,
        normalMap: mossMaps.normalMap,
        normalScale: new THREE.Vector2(0.55, 0.55),
        roughnessMap: mossMaps.roughnessMap,
        roughness: 0.94,
        metalness: 0.02,
      }),
    ),
    bark: trackMat(
      new THREE.MeshStandardMaterial({
        map: barkTex,
        normalMap: barkMaps.normalMap,
        normalScale: new THREE.Vector2(0.95, 0.95),
        roughnessMap: barkMaps.roughnessMap,
        aoMap: barkMaps.aoMap,
        aoMapIntensity: 0.6,
        color: 0xffffff,
        roughness: 0.9,
        metalness: 0.04,
      }),
    ),
    leafCanopy,
    leafBright,
    stone: trackMat(
      new THREE.MeshStandardMaterial({
        map: stoneTex,
        normalMap: stoneMaps.normalMap,
        normalScale: new THREE.Vector2(0.85, 0.85),
        roughnessMap: stoneMaps.roughnessMap,
        aoMap: stoneMaps.aoMap,
        aoMapIntensity: 0.55,
        color: 0xffffff,
        roughness: 0.86,
        metalness: 0.06,
      }),
    ),
    darkStone: trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x4b5652,
        normalMap: stoneMaps.normalMap,
        normalScale: new THREE.Vector2(0.7, 0.7),
        roughnessMap: stoneMaps.roughnessMap,
        roughness: 0.88,
        metalness: 0.08,
      }),
    ),
    caveStone: trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x34414f,
        normalMap: volcanoMaps.normalMap,
        normalScale: new THREE.Vector2(0.85, 0.85),
        roughnessMap: volcanoMaps.roughnessMap,
        roughness: 0.84,
        metalness: 0.12,
      }),
    ),
    volcanoRock: trackMat(
      new THREE.MeshStandardMaterial({
        map: volcanoTex,
        normalMap: volcanoMaps.normalMap,
        normalScale: new THREE.Vector2(1.05, 1.05),
        roughnessMap: volcanoMaps.roughnessMap,
        aoMap: volcanoMaps.aoMap,
        aoMapIntensity: 0.65,
        color: 0xffffff,
        roughness: 0.88,
        metalness: 0.1,
      }),
    ),
    redBridgeStone: trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x9e4332,
        emissive: 0x3a1208,
        emissiveIntensity: 0.3,
        normalMap: stoneMaps.normalMap,
        normalScale: new THREE.Vector2(0.72, 0.72),
        roughnessMap: stoneMaps.roughnessMap,
        roughness: 0.7,
        metalness: 0.16,
      }),
    ),
    wood: trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x8a5d3c,
        normalMap: barkMaps.normalMap,
        normalScale: new THREE.Vector2(0.62, 0.62),
        roughnessMap: barkMaps.roughnessMap,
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
      new THREE.MeshStandardMaterial({ color: 0xe8ddc1, roughness: 0.82, metalness: 0.02 }),
    ),
    glowMushroomCap: trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x42e0c6,
        emissive: 0x1ea896,
        emissiveIntensity: 1.05,
        roughness: 0.32,
        metalness: 0.08,
      }),
    ),
    crystal,
    lanternFlame: trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xffe484,
        emissive: 0xff9d2e,
        emissiveIntensity: 2.15,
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
        emissiveIntensity: 2.05,
        roughness: 0.22,
        metalness: 0.05,
      }),
    ),
    vine: trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x3f8a42,
        normalMap: barkMaps.normalMap,
        normalScale: new THREE.Vector2(0.45, 0.45),
        roughness: 0.72,
        metalness: 0.04,
      }),
    ),
    contactShadow: trackMat(
      new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, opacity: 0.5, depthWrite: false }),
    ),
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
