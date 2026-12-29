import * as THREE from 'three';
import type { MaterialLibrary } from './materials';

// ============================================================================
// SHARED PROCEDURAL 4-BAND CEL-SHADING GRADIENT & TEXTURE CACHE
// ============================================================================

let cachedToonGradient: THREE.DataTexture | null = null;

/**
 * Shared 4-band procedural toon gradient map (NearestFilter, no mipmaps) for
 * crisp BotW / A Short Hike cel-shading on WebGL2 + SwiftShader without
 * external image assets.
 */
export function getToonGradientMap(): THREE.DataTexture {
  if (cachedToonGradient) return cachedToonGradient;
  // RGBA format avoids GL_RED unpack-alignment quirks on software WebGL backends
  const bands = [96, 158, 214, 255];
  const data = new Uint8Array(bands.length * 4);
  for (let i = 0; i < bands.length; i++) {
    const v = bands[i];
    data[i * 4 + 0] = v;
    data[i * 4 + 1] = v;
    data[i * 4 + 2] = v;
    data[i * 4 + 3] = 255;
  }
  const tex = new THREE.DataTexture(data, bands.length, 1, THREE.RGBAFormat);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  cachedToonGradient = tex;
  return tex;
}

function makeToon(params: THREE.MeshToonMaterialParameters): THREE.MeshToonMaterial {
  return new THREE.MeshToonMaterial({
    gradientMap: getToonGradientMap(),
    ...params,
  });
}

function makeCanvasTex(
  width: number,
  height: number,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
  wrapS: THREE.Wrapping = THREE.RepeatWrapping,
  wrapT: THREE.Wrapping = THREE.ClampToEdgeWrapping,
): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = width;
  c.height = height;
  const ctx = c.getContext('2d')!;
  draw(ctx, width, height);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = wrapS;
  tex.wrapT = wrapT;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

interface AlbedoEmissivePair {
  map: THREE.CanvasTexture;
  emissiveMap: THREE.CanvasTexture;
}

// Lazy singleton caches for procedural canvas textures
let cachedStoneTex: THREE.CanvasTexture | null = null;
let cachedBasaltTex: THREE.CanvasTexture | null = null;
let cachedLanternRunes: AlbedoEmissivePair | null = null;
let cachedLanternTrimTex: THREE.CanvasTexture | null = null;
let cachedMushroomBand: AlbedoEmissivePair | null = null;
let cachedMushroomGills: AlbedoEmissivePair | null = null;
let cachedMushroomStemTex: THREE.CanvasTexture | null = null;
let cachedGrappleBlockSpiral: AlbedoEmissivePair | null = null;
let cachedGrappleBlockChevron: AlbedoEmissivePair | null = null;
let cachedPlateDisc: AlbedoEmissivePair | null = null;
let cachedPlateRimTex: THREE.CanvasTexture | null = null;
let cachedChestWoodTex: THREE.CanvasTexture | null = null;
let cachedTotemPedestal: AlbedoEmissivePair | null = null;
let cachedTotemBrazier: AlbedoEmissivePair | null = null;

function getWeatheredStoneTexture(): THREE.CanvasTexture {
  if (cachedStoneTex) return cachedStoneTex;
  cachedStoneTex = makeCanvasTex(
    256,
    256,
    (ctx, w, h) => {
      ctx.fillStyle = '#9ca292';
      ctx.fillRect(0, 0, w, h);
      let s = 2029;
      const rand = () => {
        s = (s * 16807) % 2147483647;
        return (s - 1) / 2147483646;
      };
      for (let i = 0; i < 120; i++) {
        ctx.fillStyle =
          rand() > 0.5 ? 'rgba(218,220,204,0.22)' : 'rgba(92,98,86,0.24)';
        ctx.beginPath();
        ctx.arc(rand() * w, rand() * h, 5 + rand() * 16, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.strokeStyle = 'rgba(56,62,54,0.5)';
      ctx.lineWidth = 2.5;
      for (let i = 0; i < 14; i++) {
        const x = rand() * w;
        const y = rand() * h;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + (rand() - 0.5) * 46, y + (rand() - 0.5) * 34);
        ctx.stroke();
      }
    },
    THREE.RepeatWrapping,
    THREE.RepeatWrapping,
  );
  return cachedStoneTex;
}

function getVolcanicBasaltTexture(): THREE.CanvasTexture {
  if (cachedBasaltTex) return cachedBasaltTex;
  cachedBasaltTex = makeCanvasTex(
    256,
    256,
    (ctx, w, h) => {
      ctx.fillStyle = '#4e5054';
      ctx.fillRect(0, 0, w, h);
      let s = 7711;
      const rand = () => {
        s = (s * 16807) % 2147483647;
        return (s - 1) / 2147483646;
      };
      for (let i = 0; i < 130; i++) {
        ctx.fillStyle =
          rand() > 0.5 ? 'rgba(110,114,118,0.24)' : 'rgba(28,30,34,0.34)';
        ctx.beginPath();
        ctx.arc(rand() * w, rand() * h, 4 + rand() * 15, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.strokeStyle = 'rgba(20,21,24,0.65)';
      ctx.lineWidth = 2.5;
      for (let i = 0; i < 16; i++) {
        const x = rand() * w;
        const y = rand() * h;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + (rand() - 0.5) * 42, y + (rand() - 0.5) * 42);
        ctx.stroke();
      }
    },
    THREE.RepeatWrapping,
    THREE.RepeatWrapping,
  );
  return cachedBasaltTex;
}

function getLanternTrimTexture(): THREE.CanvasTexture {
  if (cachedLanternTrimTex) return cachedLanternTrimTex;
  cachedLanternTrimTex = makeCanvasTex(
    512,
    64,
    (ctx, w, h) => {
      ctx.fillStyle = '#8b9182';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#53594d';
      ctx.lineWidth = 3.5;
      ctx.strokeRect(0, 6, w, h - 12);
      const step = 32;
      for (let x = 8; x < w; x += step) {
        ctx.beginPath();
        ctx.arc(x + 10, h * 0.52, 9, Math.PI, 0);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(x + 2, h * 0.72);
        ctx.lineTo(x + 18, h * 0.72);
        ctx.stroke();
      }
    },
    THREE.RepeatWrapping,
    THREE.ClampToEdgeWrapping,
  );
  return cachedLanternTrimTex;
}

function drawFrogFaceGlyph(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  scale: number,
  strokeStyle: string,
  lineWidth: number,
): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(scale, scale);
  ctx.strokeStyle = strokeStyle;
  ctx.lineWidth = lineWidth;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Cute rounded frog face silhouette with two perched eye bumps
  ctx.beginPath();
  ctx.moveTo(-26, 2);
  ctx.quadraticCurveTo(-28, -14, -18, -16);
  ctx.arc(-13, -18, 8, Math.PI * 0.88, Math.PI * 2.08);
  ctx.quadraticCurveTo(0, -14, 5, -18);
  ctx.arc(13, -18, 8, Math.PI * 0.92, Math.PI * 2.12);
  ctx.quadraticCurveTo(28, -14, 26, 2);
  ctx.quadraticCurveTo(24, 18, 0, 18);
  ctx.quadraticCurveTo(-24, 18, -26, 2);
  ctx.stroke();

  // Serene closed-eye arcs & wide gentle smile
  ctx.lineWidth = lineWidth * 0.82;
  ctx.beginPath();
  ctx.arc(-13, -18, 3.8, Math.PI * 1.12, Math.PI * 1.88);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(13, -18, 3.8, Math.PI * 1.12, Math.PI * 1.88);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(-14, 4);
  ctx.quadraticCurveTo(0, 11, 14, 4);
  ctx.stroke();

  // Vertical rune strokes below the frog face
  ctx.lineWidth = lineWidth * 0.95;
  ctx.beginPath();
  ctx.moveTo(-12, 34);
  ctx.lineTo(-12, 52);
  ctx.lineTo(-3, 52);
  ctx.moveTo(0, 32);
  ctx.lineTo(0, 84);
  ctx.moveTo(12, 34);
  ctx.lineTo(12, 48);
  ctx.lineTo(4, 56);
  ctx.moveTo(-13, 66);
  ctx.lineTo(-4, 66);
  ctx.lineTo(-12, 78);
  ctx.moveTo(8, 66);
  ctx.lineTo(15, 66);
  ctx.lineTo(15, 76);
  ctx.stroke();

  // Tiny rune dots
  ctx.fillStyle = strokeStyle;
  ctx.beginPath();
  ctx.arc(0, 96, 3.6, 0, Math.PI * 2);
  ctx.arc(-14, 86, 2.8, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

function getLanternFrogRuneTextures(): AlbedoEmissivePair {
  if (cachedLanternRunes) return cachedLanternRunes;
  const faces = 8;
  const w = 1024;
  const h = 256;
  const faceW = w / faces;

  const map = makeCanvasTex(
    w,
    h,
    (ctx) => {
      ctx.fillStyle = '#929889';
      ctx.fillRect(0, 0, w, h);
      let s = 313;
      const rand = () => {
        s = (s * 16807) % 2147483647;
        return (s - 1) / 2147483646;
      };
      for (let i = 0; i < 240; i++) {
        ctx.fillStyle =
          rand() > 0.5 ? 'rgba(215,220,204,0.2)' : 'rgba(72,78,68,0.25)';
        ctx.beginPath();
        ctx.arc(rand() * w, rand() * h, 5 + rand() * 14, 0, Math.PI * 2);
        ctx.fill();
      }
      // Subtle vertical bevel edges between the 8 faces
      ctx.strokeStyle = 'rgba(54,60,52,0.45)';
      ctx.lineWidth = 4;
      for (let i = 0; i < faces; i++) {
        ctx.beginPath();
        ctx.moveTo(i * faceW, 0);
        ctx.lineTo(i * faceW, h);
        ctx.stroke();
        // Dark carved groove + muted cyan inlay in albedo
        const cx = (i + 0.5) * faceW;
        drawFrogFaceGlyph(ctx, cx, 78, 1.32, '#3c4d4a', 7.2);
        drawFrogFaceGlyph(ctx, cx, 78, 1.32, '#5aaea8', 3.4);
      }
    },
    THREE.RepeatWrapping,
    THREE.ClampToEdgeWrapping,
  );

  const emissiveMap = makeCanvasTex(
    w,
    h,
    (ctx) => {
      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < faces; i++) {
        const cx = (i + 0.5) * faceW;
        drawFrogFaceGlyph(ctx, cx, 78, 1.32, '#22b8c4', 8.5);
        drawFrogFaceGlyph(ctx, cx, 78, 1.32, '#9efff7', 3.8);
      }
    },
    THREE.RepeatWrapping,
    THREE.ClampToEdgeWrapping,
  );

  cachedLanternRunes = { map, emissiveMap };
  return cachedLanternRunes;
}

function drawSpiralGlyph(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  strokeStyle: string,
  lineWidth: number,
): void {
  ctx.strokeStyle = strokeStyle;
  ctx.lineWidth = lineWidth;
  ctx.lineCap = 'round';
  ctx.beginPath();
  const turns = 1.65;
  const steps = 28;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const ang = t * Math.PI * 2 * turns;
    const rad = t * r;
    const x = cx + Math.cos(ang) * rad;
    const y = cy + Math.sin(ang) * rad;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.stroke();
}

function drawRuneTriangle(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  strokeStyle: string,
  lineWidth: number,
): void {
  ctx.strokeStyle = strokeStyle;
  ctx.lineWidth = lineWidth;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(cx - r * 0.85, cy - r * 0.65);
  ctx.lineTo(cx + r * 0.85, cy - r * 0.2);
  ctx.lineTo(cx - r * 0.2, cy + r * 0.82);
  ctx.closePath();
  ctx.stroke();
  ctx.fillStyle = strokeStyle;
  ctx.beginPath();
  ctx.arc(cx, cy, lineWidth * 0.6, 0, Math.PI * 2);
  ctx.fill();
}

function getMushroomRuneBandTextures(): AlbedoEmissivePair {
  if (cachedMushroomBand) return cachedMushroomBand;
  const w = 1024;
  const h = 128;

  const drawRunes = (
    ctx: CanvasRenderingContext2D,
    bg: string,
    glow: string,
    core: string,
  ) => {
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // Upper & lower cyan border rails
    for (const [col, lw] of [
      [glow, 9],
      [core, 4],
    ] as const) {
      ctx.strokeStyle = col;
      ctx.lineWidth = lw;
      ctx.beginPath();
      ctx.moveTo(0, 22);
      ctx.lineTo(w, 22);
      ctx.moveTo(0, h - 22);
      ctx.lineTo(w, h - 22);
      ctx.stroke();
    }

    const cells = 12;
    const cellW = w / cells;
    for (let i = 0; i < cells; i++) {
      const cx = (i + 0.5) * cellW;
      const cy = h * 0.5;
      for (const [col, lw] of [
        [glow, 7.5],
        [core, 3.6],
      ] as const) {
        if (i % 3 === 0) {
          drawSpiralGlyph(ctx, cx, cy, 22, col, lw);
        } else if (i % 3 === 1) {
          drawRuneTriangle(ctx, cx, cy, 20, col, lw);
        } else {
          // Crescent + twin dots motif
          ctx.strokeStyle = col;
          ctx.lineWidth = lw;
          ctx.beginPath();
          ctx.arc(cx - 10, cy, 13, 0.3, Math.PI * 1.35);
          ctx.stroke();
          ctx.fillStyle = col;
          ctx.beginPath();
          ctx.arc(cx + 16, cy - 5, lw * 0.72, 0, Math.PI * 2);
          ctx.arc(cx + 6, cy + 12, lw * 0.55, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
  };

  const map = makeCanvasTex(
    w,
    h,
    (ctx) => drawRunes(ctx, '#da664b', '#38c7c2', '#b8fff8'),
    THREE.RepeatWrapping,
    THREE.ClampToEdgeWrapping,
  );
  const emissiveMap = makeCanvasTex(
    w,
    h,
    (ctx) => drawRunes(ctx, '#000000', '#18b8c0', '#b4fff8'),
    THREE.RepeatWrapping,
    THREE.ClampToEdgeWrapping,
  );
  cachedMushroomBand = { map, emissiveMap };
  return cachedMushroomBand;
}

function getMushroomGillsTexture(): AlbedoEmissivePair {
  if (cachedMushroomGills) return cachedMushroomGills;
  const size = 256;
  const cx = size * 0.5;
  const cy = size * 0.5;

  const drawGills = (ctx: CanvasRenderingContext2D, isEmissive: boolean) => {
    const grad = ctx.createRadialGradient(cx, cy, 14, cx, cy, size * 0.5);
    if (isEmissive) {
      grad.addColorStop(0, '#9efff7');
      grad.addColorStop(0.55, '#3cded8');
      grad.addColorStop(0.92, '#16757e');
      grad.addColorStop(1, '#082c32');
    } else {
      grad.addColorStop(0, '#a8fff6');
      grad.addColorStop(0.55, '#58ded6');
      grad.addColorStop(0.88, '#2b9ea2');
      grad.addColorStop(1, '#1d6670');
    }
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);

    const ribs = 44;
    for (let i = 0; i < ribs; i++) {
      const a = (i / ribs) * Math.PI * 2;
      ctx.strokeStyle = isEmissive
        ? 'rgba(10, 56, 68, 0.55)'
        : 'rgba(18, 76, 86, 0.52)';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * 18, cy + Math.sin(a) * 18);
      ctx.lineTo(cx + Math.cos(a) * (size * 0.49), cy + Math.sin(a) * (size * 0.49));
      ctx.stroke();

      const aMid = ((i + 0.5) / ribs) * Math.PI * 2;
      ctx.strokeStyle = 'rgba(210, 255, 252, 0.52)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(aMid) * 24, cy + Math.sin(aMid) * 24);
      ctx.lineTo(
        cx + Math.cos(aMid) * (size * 0.46),
        cy + Math.sin(aMid) * (size * 0.46),
      );
      ctx.stroke();
    }
  };

  const map = makeCanvasTex(
    size,
    size,
    (ctx) => drawGills(ctx, false),
    THREE.ClampToEdgeWrapping,
    THREE.ClampToEdgeWrapping,
  );
  const emissiveMap = makeCanvasTex(
    size,
    size,
    (ctx) => drawGills(ctx, true),
    THREE.ClampToEdgeWrapping,
    THREE.ClampToEdgeWrapping,
  );
  cachedMushroomGills = { map, emissiveMap };
  return cachedMushroomGills;
}

function getMushroomStemTexture(): THREE.CanvasTexture {
  if (cachedMushroomStemTex) return cachedMushroomStemTex;
  cachedMushroomStemTex = makeCanvasTex(
    256,
    256,
    (ctx, w, h) => {
      ctx.fillStyle = '#efe0be';
      ctx.fillRect(0, 0, w, h);
      // Soft vertical stem fibers
      for (let i = 0; i < 64; i++) {
        const x = (i / 64) * w;
        ctx.fillStyle =
          i % 2 === 0 ? 'rgba(186,158,118,0.22)' : 'rgba(255,250,234,0.22)';
        ctx.fillRect(x, 0, 3, h);
      }
      // Subtle warm tan crease rings matching reference
      for (const y of [136, 178]) {
        ctx.strokeStyle = 'rgba(142,114,82,0.5)';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(0, y);
        for (let x = 0; x <= w; x += 32) {
          ctx.lineTo(x, y + Math.sin(x * 0.08) * 3);
        }
        ctx.stroke();
      }
    },
    THREE.RepeatWrapping,
    THREE.ClampToEdgeWrapping,
  );
  return cachedMushroomStemTex;
}

function buildGrappleBlockPair(kind: 'spiral' | 'chevron'): AlbedoEmissivePair {
  const size = 256;
  const drawFace = (ctx: CanvasRenderingContext2D, isEmissive: boolean) => {
    if (isEmissive) {
      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, size, size);
    } else {
      ctx.fillStyle = '#9ea494';
      ctx.fillRect(0, 0, size, size);
      ctx.strokeStyle = '#5a6054';
      ctx.lineWidth = 10;
      ctx.strokeRect(5, 5, size - 10, size - 10);
    }
    const layers: ReadonlyArray<[string, number]> = isEmissive
      ? [
          ['#18bfc8', 22],
          ['#a2fff8', 10],
        ]
      : [
          ['#3a5250', 18],
          ['#6af2ea', 9],
        ];
    for (const [col, lw] of layers) {
      if (kind === 'spiral') {
        drawSpiralGlyph(ctx, 128, 128, 66, col, lw);
      } else {
        drawRuneTriangle(ctx, 128, 128, 64, col, lw);
      }
    }
  };
  return {
    map: makeCanvasTex(
      size,
      size,
      (ctx) => drawFace(ctx, false),
      THREE.ClampToEdgeWrapping,
      THREE.ClampToEdgeWrapping,
    ),
    emissiveMap: makeCanvasTex(
      size,
      size,
      (ctx) => drawFace(ctx, true),
      THREE.ClampToEdgeWrapping,
      THREE.ClampToEdgeWrapping,
    ),
  };
}

function getGrappleBlockTextures(kind: 'spiral' | 'chevron'): AlbedoEmissivePair {
  if (kind === 'spiral') {
    if (!cachedGrappleBlockSpiral) {
      cachedGrappleBlockSpiral = buildGrappleBlockPair('spiral');
    }
    return cachedGrappleBlockSpiral;
  }
  if (!cachedGrappleBlockChevron) {
    cachedGrappleBlockChevron = buildGrappleBlockPair('chevron');
  }
  return cachedGrappleBlockChevron;
}

function getPressurePlateDiscTextures(): AlbedoEmissivePair {
  if (cachedPlateDisc) return cachedPlateDisc;
  const size = 512;
  const cx = size * 0.5;
  const cy = size * 0.5;

  const drawDisc = (ctx: CanvasRenderingContext2D, isEmissive: boolean) => {
    if (isEmissive) {
      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, size, size);
    } else {
      ctx.fillStyle = '#a2a596';
      ctx.fillRect(0, 0, size, size);
      // Subtle radial stone cracks on outer disc rim
      ctx.strokeStyle = 'rgba(72,76,66,0.48)';
      ctx.lineWidth = 4;
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2 + 0.2;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(a) * 188, cy + Math.sin(a) * 188);
        ctx.lineTo(cx + Math.cos(a) * 252, cy + Math.sin(a) * 252);
        ctx.stroke();
      }
      ctx.strokeStyle = 'rgba(64,68,58,0.55)';
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.arc(cx, cy, 232, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Inner bright cyan energy ring framing the frog relief
    const ringLayers: ReadonlyArray<[string, number]> = isEmissive
      ? [
          ['#18bfc8', 16],
          ['#aafffa', 7],
        ]
      : [
          ['#3a5452', 14],
          ['#6af6ee', 7],
        ];
    for (const [col, lw] of ringLayers) {
      ctx.strokeStyle = col;
      ctx.lineWidth = lw;
      ctx.beginPath();
      ctx.arc(cx, cy, 146, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Ring of 16 cyan spiral, chevron & dot glyphs encircling the inner ring
    const glyphs = 16;
    const runeR = 190;
    for (let i = 0; i < glyphs; i++) {
      const a = (i / glyphs) * Math.PI * 2;
      const gx = cx + Math.cos(a) * runeR;
      const gy = cy + Math.sin(a) * runeR;
      ctx.save();
      ctx.translate(gx, gy);
      ctx.rotate(a + Math.PI * 0.5);
      for (const [col, lw] of isEmissive
        ? ([
            ['#18bfc8', 9],
            ['#a8fff8', 4],
          ] as const)
        : ([
            ['#3d5552', 8],
            ['#6ef5ec', 4],
          ] as const)) {
        if (i % 4 === 0) {
          drawSpiralGlyph(ctx, 0, 0, 17, col, lw);
        } else if (i % 2 === 1) {
          drawRuneTriangle(ctx, 0, 0, 15, col, lw);
        } else {
          ctx.strokeStyle = col;
          ctx.lineWidth = lw;
          ctx.beginPath();
          ctx.arc(0, 0, 11, 0.2, Math.PI * 1.25);
          ctx.stroke();
          ctx.fillStyle = col;
          ctx.beginPath();
          ctx.arc(12, 6, lw * 0.65, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.restore();
    }
  };

  cachedPlateDisc = {
    map: makeCanvasTex(
      size,
      size,
      (ctx) => drawDisc(ctx, false),
      THREE.ClampToEdgeWrapping,
      THREE.ClampToEdgeWrapping,
    ),
    emissiveMap: makeCanvasTex(
      size,
      size,
      (ctx) => drawDisc(ctx, true),
      THREE.ClampToEdgeWrapping,
      THREE.ClampToEdgeWrapping,
    ),
  };
  return cachedPlateDisc;
}

function getPressurePlateRimTexture(): THREE.CanvasTexture {
  if (cachedPlateRimTex) return cachedPlateRimTex;
  cachedPlateRimTex = makeCanvasTex(
    256,
    128,
    (ctx, w, h) => {
      ctx.fillStyle = '#9b9e90';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#5c6055';
      ctx.lineWidth = 6;
      ctx.strokeRect(10, 10, w - 20, h - 20);
      // Recessed Greek-key spiral fret motif carved into each stone curb
      ctx.strokeStyle = '#565a4f';
      ctx.lineWidth = 7;
      ctx.lineCap = 'square';
      for (const ox of [72, 184]) {
        ctx.beginPath();
        ctx.moveTo(ox - 28, 92);
        ctx.lineTo(ox - 28, 34);
        ctx.lineTo(ox + 28, 34);
        ctx.lineTo(ox + 28, 86);
        ctx.lineTo(ox - 10, 86);
        ctx.lineTo(ox - 10, 52);
        ctx.lineTo(ox + 12, 52);
        ctx.lineTo(ox + 12, 68);
        ctx.stroke();
      }
    },
    THREE.ClampToEdgeWrapping,
    THREE.ClampToEdgeWrapping,
  );
  return cachedPlateRimTex;
}

function getChestWoodTexture(): THREE.CanvasTexture {
  if (cachedChestWoodTex) return cachedChestWoodTex;
  cachedChestWoodTex = makeCanvasTex(
    256,
    256,
    (ctx, w, h) => {
      ctx.fillStyle = '#a0683c';
      ctx.fillRect(0, 0, w, h);
      const planks = 4;
      const plankH = h / planks;
      const tints = ['#a66d40', '#965e34', '#ad7446', '#8f5830'];
      for (let i = 0; i < planks; i++) {
        ctx.fillStyle = tints[i % tints.length];
        ctx.fillRect(0, i * plankH, w, plankH);
        // Subtle horizontal wood grain streaks
        ctx.fillStyle = 'rgba(72, 40, 18, 0.22)';
        for (let g = 0; g < 6; g++) {
          ctx.fillRect(
            0,
            i * plankH + 6 + g * (plankH / 6.5),
            w,
            1.8 + (g % 2),
          );
        }
        // Highlight edge + dark plank groove
        ctx.fillStyle = 'rgba(225, 174, 118, 0.22)';
        ctx.fillRect(0, i * plankH + 3, w, 2.5);
        ctx.fillStyle = '#472814';
        ctx.fillRect(0, i * plankH, w, 4);
      }
    },
    THREE.RepeatWrapping,
    THREE.RepeatWrapping,
  );
  return cachedChestWoodTex;
}

function getTotemPedestalMagmaTextures(): AlbedoEmissivePair {
  if (cachedTotemPedestal) return cachedTotemPedestal;
  const w = 1024;
  const h = 256;
  const faces = 8;
  const faceW = w / faces;

  const drawMagma = (ctx: CanvasRenderingContext2D, isEmissive: boolean) => {
    if (isEmissive) {
      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, w, h);
    } else {
      ctx.fillStyle = '#505257';
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < faces; i++) {
        ctx.strokeStyle = 'rgba(24,26,30,0.65)';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(i * faceW, 0);
        ctx.lineTo(i * faceW, h);
        ctx.stroke();
      }
    }

    for (let i = 0; i < faces; i++) {
      // Leave front center panel (index 2 in Cylinder UV) slightly cleaner for the 3-frog relief
      const cx = (i + 0.5) * faceW;
      const layers: ReadonlyArray<[string, number]> = isEmissive
        ? [
            ['#ff4800', 14],
            ['#ff9c22', 7],
            ['#ffe884', 3],
          ]
        : [
            ['#2c1812', 12],
            ['#ff781c', 6],
          ];
      for (const [col, lw] of layers) {
        ctx.strokeStyle = col;
        ctx.lineWidth = lw;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        // Angular volcanic magma rune column
        ctx.beginPath();
        ctx.moveTo(cx, 12);
        ctx.lineTo(cx, 54);
        ctx.lineTo(cx - 24, 78);
        ctx.lineTo(cx - 24, 134);
        ctx.lineTo(cx + 18, 152);
        ctx.lineTo(cx + 18, 108);
        ctx.lineTo(cx - 4, 108);
        ctx.moveTo(cx + 6, 156);
        ctx.lineTo(cx + 6, 244);
        ctx.moveTo(cx - 22, 168);
        ctx.lineTo(cx - 6, 184);
        ctx.lineTo(cx - 6, 224);
        ctx.stroke();
      }
    }
  };

  cachedTotemPedestal = {
    map: makeCanvasTex(
      w,
      h,
      (ctx) => drawMagma(ctx, false),
      THREE.RepeatWrapping,
      THREE.ClampToEdgeWrapping,
    ),
    emissiveMap: makeCanvasTex(
      w,
      h,
      (ctx) => drawMagma(ctx, true),
      THREE.RepeatWrapping,
      THREE.ClampToEdgeWrapping,
    ),
  };
  return cachedTotemPedestal;
}

function getTotemBrazierRuneTextures(): AlbedoEmissivePair {
  if (cachedTotemBrazier) return cachedTotemBrazier;
  const w = 1024;
  const h = 128;
  const faces = 8;
  const faceW = w / faces;

  const drawBrazier = (ctx: CanvasRenderingContext2D, isEmissive: boolean) => {
    ctx.fillStyle = isEmissive ? '#000000' : '#4b4d52';
    ctx.fillRect(0, 0, w, h);

    for (let i = 0; i < faces; i++) {
      const cx = (i + 0.5) * faceW;
      const layers: ReadonlyArray<[string, number]> = isEmissive
        ? [
            ['#ff4800', 13],
            ['#ff9820', 6.5],
            ['#ffe67c', 3],
          ]
        : [
            ['#281812', 11],
            ['#ff7a1e', 5.5],
          ];
      for (const [col, lw] of layers) {
        ctx.strokeStyle = col;
        ctx.lineWidth = lw;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        // Angular [G  V  G] carved magma motif matching reference brazier
        ctx.beginPath();
        // Left G-hook
        ctx.moveTo(cx - 46, 36);
        ctx.lineTo(cx - 18, 36);
        ctx.lineTo(cx - 18, 86);
        ctx.lineTo(cx - 40, 86);
        ctx.lineTo(cx - 40, 62);
        ctx.lineTo(cx - 28, 62);
        // Center V
        ctx.moveTo(cx - 10, 40);
        ctx.lineTo(cx, 84);
        ctx.lineTo(cx + 10, 40);
        // Right mirrored G-hook
        ctx.moveTo(cx + 46, 36);
        ctx.lineTo(cx + 18, 36);
        ctx.lineTo(cx + 18, 86);
        ctx.lineTo(cx + 40, 86);
        ctx.lineTo(cx + 40, 62);
        ctx.lineTo(cx + 28, 62);
        ctx.stroke();
      }
    }
  };

  cachedTotemBrazier = {
    map: makeCanvasTex(
      w,
      h,
      (ctx) => drawBrazier(ctx, false),
      THREE.RepeatWrapping,
      THREE.ClampToEdgeWrapping,
    ),
    emissiveMap: makeCanvasTex(
      w,
      h,
      (ctx) => drawBrazier(ctx, true),
      THREE.RepeatWrapping,
      THREE.ClampToEdgeWrapping,
    ),
  };
  return cachedTotemBrazier;
}

// ============================================================================
// SHARED PROCEDURAL MICRO-DETAIL BUILDERS (FROG STATUE, CLOVER, MOSS, CRYSTAL)
// ============================================================================

function createMossPatch(
  mossMat: THREE.Material,
  sx = 0.28,
  sy = 0.1,
  sz = 0.24,
): THREE.Group {
  const g = new THREE.Group();
  const main = new THREE.Mesh(new THREE.DodecahedronGeometry(1, 0), mossMat);
  main.scale.set(sx, sy, sz);
  g.add(main);
  const sub = new THREE.Mesh(new THREE.DodecahedronGeometry(0.68, 0), mossMat);
  sub.scale.set(sx * 0.85, sy * 0.85, sz * 0.85);
  sub.position.set(sx * 0.55, -sy * 0.15, sz * 0.35);
  g.add(sub);
  return g;
}

function createCloverCluster(
  leafMat: THREE.Material,
  stemMat: THREE.Material,
  scale = 1,
): THREE.Group {
  const g = new THREE.Group();
  const stem = new THREE.Mesh(
    new THREE.CylinderGeometry(0.015, 0.02, 0.14, 5),
    stemMat,
  );
  stem.position.y = 0.07;
  g.add(stem);

  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.068, 7, 5), leafMat);
    leaf.scale.set(1.1, 0.32, 0.9);
    leaf.position.set(Math.cos(a) * 0.065, 0.145, Math.sin(a) * 0.065);
    leaf.rotation.y = -a;
    g.add(leaf);
  }
  g.scale.setScalar(scale);
  return g;
}

function createSprout(
  leafMat: THREE.Material,
  stemMat: THREE.Material,
  scale = 1,
): THREE.Group {
  const g = new THREE.Group();
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0.02, 0.14, 0.01),
    new THREE.Vector3(0.05, 0.28, 0.02),
  ]);
  const stem = new THREE.Mesh(
    new THREE.TubeGeometry(curve, 6, 0.016, 5, false),
    stemMat,
  );
  g.add(stem);

  const leafSpecs: ReadonlyArray<[number, number, number, number, number]> = [
    [0.04, 0.24, 0.02, 0.65, 0.4],
    [-0.02, 0.21, -0.02, -0.7, -0.35],
    [0.06, 0.31, 0.03, 0.2, 0.2],
  ];
  for (const [lx, ly, lz, rz, rx] of leafSpecs) {
    const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.075, 6, 5), leafMat);
    leaf.scale.set(1.5, 0.26, 0.65);
    leaf.position.set(lx, ly, lz);
    leaf.rotation.set(rx, 0, rz);
    g.add(leaf);
  }
  g.scale.setScalar(scale);
  return g;
}

function createFacetedCrystalGeometry(radius: number, height: number): THREE.BufferGeometry {
  const profile = [
    new THREE.Vector2(0.001, -height * 0.5),
    new THREE.Vector2(radius * 0.88, -height * 0.14),
    new THREE.Vector2(radius, height * 0.08),
    new THREE.Vector2(radius * 0.52, height * 0.34),
    new THREE.Vector2(0.001, height * 0.5),
  ];
  const raw = new THREE.LatheGeometry(profile, 6);
  const geom = raw.toNonIndexed();
  raw.dispose();
  geom.computeVertexNormals();
  return geom;
}

interface StoneFrogOptions {
  pose?: 'seated' | 'meditating';
  eyes?: 'serene' | 'wide' | 'ember';
  mossMat?: THREE.Material;
  darkAccentMat?: THREE.Material;
  eyeAccentMat?: THREE.Material;
  spiritRuneMat?: THREE.Material;
  scale?: number;
  flattenY?: number;
}

/**
 * Reusable procedural sculpted Frog builder used across:
 * - Fəsil Fənəri finial frog
 * - Qurbağa Ağırlıq Lövhəsi relief frog
 * - Gizli Kəşfiyyat Sandığı golden frog lock clasp
 * - Zirvə Qurbağa Totem Mayakı meditating rune frog + 3-stacked-frog relief
 */
function createSculptedFrog(
  bodyMat: THREE.Material,
  opts: StoneFrogOptions = {},
): THREE.Group {
  const {
    pose = 'seated',
    eyes = 'serene',
    mossMat,
    darkAccentMat,
    eyeAccentMat,
    spiritRuneMat,
    scale = 1,
    flattenY = 1,
  } = opts;

  const darkMat =
    darkAccentMat ??
    makeToon({
      color: 0x3a3e38,
    });
  const g = new THREE.Group();

  // Plump rounded torso / belly
  const belly = new THREE.Mesh(new THREE.SphereGeometry(0.42, 12, 10), bodyMat);
  belly.scale.set(1.08, 0.92, 0.96);
  belly.position.set(0, 0.38, -0.02);
  belly.castShadow = true;
  belly.receiveShadow = true;
  g.add(belly);

  // Broad smiling head
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.36, 12, 10), bodyMat);
  head.scale.set(1.22, 0.78, 1.02);
  head.position.set(0, 0.76, 0.08);
  head.castShadow = true;
  g.add(head);

  // Subtle plump cheeks
  for (const side of [-1, 1]) {
    const cheek = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 6), bodyMat);
    cheek.position.set(side * 0.34, 0.71, 0.22);
    g.add(cheek);
  }

  // Carved wide serene smile groove
  const smile = new THREE.Mesh(
    new THREE.TorusGeometry(0.28, 0.022, 6, 16, Math.PI * 0.72),
    darkMat,
  );
  smile.position.set(0, 0.75, 0.24);
  smile.rotation.set(0.38, 0, Math.PI * 1.14);
  g.add(smile);

  // Tiny nostrils
  for (const side of [-1, 1]) {
    const nostril = new THREE.Mesh(new THREE.SphereGeometry(0.018, 5, 4), darkMat);
    nostril.position.set(side * 0.08, 0.83, 0.41);
    g.add(nostril);
  }

  // Two prominent perched frog eye domes
  for (const side of [-1, 1]) {
    const eyeSocket = new THREE.Mesh(new THREE.SphereGeometry(0.145, 10, 8), bodyMat);
    eyeSocket.position.set(side * 0.24, 0.99, 0.16);
    eyeSocket.castShadow = true;
    g.add(eyeSocket);

    if (eyes === 'serene') {
      const lid = new THREE.Mesh(
        new THREE.TorusGeometry(0.082, 0.016, 5, 12, Math.PI * 0.85),
        darkMat,
      );
      lid.position.set(side * 0.24, 0.99, 0.255);
      lid.rotation.z = Math.PI * 0.08;
      g.add(lid);
    } else if (eyes === 'wide') {
      const pupilMat = eyeAccentMat ?? makeToon({ color: 0x1e1610 });
      const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.082, 8, 6), pupilMat);
      pupil.position.set(side * 0.24, 0.98, 0.245);
      g.add(pupil);
      const glint = new THREE.Mesh(
        new THREE.SphereGeometry(0.028, 6, 5),
        new THREE.MeshBasicMaterial({ color: 0xfff8dc }),
      );
      glint.position.set(side * 0.22 - 0.02, 1.01, 0.315);
      g.add(glint);
    } else {
      const emberMat =
        eyeAccentMat ??
        makeToon({
          color: 0xffb830,
          emissive: 0xff5a00,
          emissiveIntensity: 1.4,
        });
      const eyeOrb = new THREE.Mesh(new THREE.SphereGeometry(0.068, 7, 6), emberMat);
      eyeOrb.position.set(side * 0.24, 0.98, 0.255);
      g.add(eyeOrb);
    }
  }

  // Folded hind haunches + tucked feet with 3 spread toes
  for (const side of [-1, 1]) {
    const thigh = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 8), bodyMat);
    thigh.scale.set(0.88, 1.12, 1.18);
    thigh.position.set(side * 0.42, 0.24, -0.02);
    thigh.rotation.z = -side * 0.22;
    thigh.castShadow = true;
    g.add(thigh);

    const footPad = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 6), bodyMat);
    footPad.scale.set(1.2, 0.42, 1.25);
    footPad.position.set(side * 0.44, 0.06, 0.16);
    g.add(footPad);

    for (let t = -1; t <= 1; t++) {
      const toe = new THREE.Mesh(new THREE.CapsuleGeometry(0.026, 0.09, 4, 5), bodyMat);
      toe.rotation.x = Math.PI * 0.5;
      toe.rotation.z = -t * 0.35 - side * 0.18;
      toe.position.set(side * 0.44 + t * 0.06, 0.045, 0.27);
      g.add(toe);
    }
  }

  // Front arms & paws (either resting down on plinth or folded over belly)
  if (pose === 'seated') {
    for (const side of [-1, 1]) {
      const arm = new THREE.Mesh(
        new THREE.CapsuleGeometry(0.082, 0.32, 5, 7),
        bodyMat,
      );
      arm.position.set(side * 0.28, 0.26, 0.26);
      arm.rotation.set(-0.22, 0, side * 0.18);
      arm.castShadow = true;
      g.add(arm);

      for (let t = -1; t <= 1; t++) {
        const finger = new THREE.Mesh(
          new THREE.CapsuleGeometry(0.024, 0.08, 4, 5),
          bodyMat,
        );
        finger.rotation.x = Math.PI * 0.5;
        finger.rotation.z = -t * 0.32;
        finger.position.set(side * 0.24 + t * 0.05, 0.045, 0.38);
        g.add(finger);
      }
    }
  } else {
    // Meditating pose: arms wrapped gently forward with hands resting on round belly
    for (const side of [-1, 1]) {
      const upperArm = new THREE.Mesh(
        new THREE.CapsuleGeometry(0.095, 0.24, 5, 7),
        bodyMat,
      );
      upperArm.position.set(side * 0.38, 0.48, 0.14);
      upperArm.rotation.set(0.35, 0, side * 0.48);
      upperArm.castShadow = true;
      g.add(upperArm);

      const forearm = new THREE.Mesh(
        new THREE.CapsuleGeometry(0.078, 0.24, 5, 7),
        bodyMat,
      );
      forearm.position.set(side * 0.24, 0.37, 0.34);
      forearm.rotation.set(0.25, -side * 0.4, side * 1.15);
      g.add(forearm);

      for (let t = -1; t <= 1; t++) {
        const finger = new THREE.Mesh(
          new THREE.CapsuleGeometry(0.022, 0.07, 4, 5),
          bodyMat,
        );
        finger.position.set(side * 0.11, 0.37 + t * 0.048, 0.41);
        finger.rotation.z = Math.PI * 0.5 + side * t * 0.18;
        g.add(finger);
      }
    }
  }

  // Optional glowing cyan-turquoise spirit runes across belly, chest, arms & knees
  if (spiritRuneMat) {
    // Central belly tear/spiral spirit emblem
    const bellyRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.088, 0.018, 6, 14),
      spiritRuneMat,
    );
    bellyRing.position.set(0, 0.25, 0.41);
    g.add(bellyRing);

    const bellyTailUp = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.016, 0.08, 4, 5),
      spiritRuneMat,
    );
    bellyTailUp.position.set(0, 0.37, 0.41);
    g.add(bellyTailUp);

    const bellyTailDown = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.016, 0.07, 4, 5),
      spiritRuneMat,
    );
    bellyTailDown.position.set(0, 0.13, 0.39);
    g.add(bellyTailDown);

    // Chest, shoulder, forearm & knee geometric spirit runes
    for (const side of [-1, 1]) {
      const chestBar = new THREE.Mesh(
        new THREE.BoxGeometry(0.11, 0.024, 0.024),
        spiritRuneMat,
      );
      chestBar.position.set(side * 0.18, 0.54, 0.34);
      chestBar.rotation.y = -side * 0.35;
      g.add(chestBar);

      const chestDrop = new THREE.Mesh(
        new THREE.BoxGeometry(0.024, 0.095, 0.024),
        spiritRuneMat,
      );
      chestDrop.position.set(side * 0.18, 0.5, 0.35);
      g.add(chestDrop);

      const armGlyph = new THREE.Mesh(
        new THREE.TorusGeometry(0.055, 0.014, 5, 10, Math.PI * 1.45),
        spiritRuneMat,
      );
      armGlyph.position.set(side * 0.39, 0.45, 0.26);
      armGlyph.rotation.y = side * 0.72;
      g.add(armGlyph);

      const kneeGlyph = new THREE.Mesh(
        new THREE.TorusGeometry(0.058, 0.015, 5, 10, Math.PI * 1.5),
        spiritRuneMat,
      );
      kneeGlyph.position.set(side * 0.48, 0.28, 0.14);
      kneeGlyph.rotation.y = side * 0.95;
      g.add(kneeGlyph);
    }
  }

  // Optional forehead & shoulder moss accents
  if (mossMat) {
    const browMoss = createMossPatch(mossMat, 0.11, 0.035, 0.08);
    browMoss.position.set(0, 1.03, 0.16);
    g.add(browMoss);

    const hipMoss = createMossPatch(mossMat, 0.08, 0.04, 0.07);
    hipMoss.position.set(0.46, 0.34, 0.05);
    g.add(hipMoss);
  }

  g.scale.set(scale, scale * flattenY, scale);
  return g;
}

// ============================================================================
// 1. FƏSİL FƏNƏRİ — CHAPTER LANTERN
// Reference: photo-20261230-003745-yxqc80.jpg
// ============================================================================

export interface AncientLanternRig {
  group: THREE.Group;
  coreMesh: THREE.Mesh;
  /** Kept as MeshStandardMaterial for 100% compatibility with hub.ts & zones/*.ts */
  coreMat: THREE.MeshStandardMaterial;
  beamMesh: THREE.Mesh;
  runeMat: THREE.MeshToonMaterial;
  setLit: (lit: boolean) => void;
  update: (elapsed: number, lit?: boolean) => void;
}

export function createAncientLantern(_mats?: MaterialLibrary): AncientLanternRig {
  const group = new THREE.Group();

  const stoneTex = getWeatheredStoneTexture();
  const stoneMat = makeToon({ map: stoneTex, color: 0xb2b8a8 });
  const darkStoneMat = makeToon({ map: stoneTex, color: 0x868d7d });
  const trimMat = makeToon({ map: getLanternTrimTexture(), color: 0xb6bcae });
  const mossMat = makeToon({ color: 0x84bc46 });
  const mossBrightMat = makeToon({ color: 0x9ed258 });
  const leafMat = makeToon({ color: 0x62a43c });
  const vineMat = makeToon({ color: 0x4b7f32 });

  const runeTextures = getLanternFrogRuneTextures();
  const runeMat = makeToon({
    map: runeTextures.map,
    emissive: new THREE.Color(0x2ef4ec),
    emissiveMap: runeTextures.emissiveMap,
    emissiveIntensity: 0.08,
    color: 0xb2b8a8,
  });

  // 1) 3-tier stepped octagonal mossy stone base (skirt down to -0.06 so never floats)
  const tier1 = new THREE.Mesh(
    new THREE.CylinderGeometry(1.18, 1.28, 0.34, 8),
    stoneMat,
  );
  tier1.position.y = 0.11;
  tier1.castShadow = true;
  tier1.receiveShadow = true;
  group.add(tier1);

  const tier2 = new THREE.Mesh(
    new THREE.CylinderGeometry(0.95, 1.04, 0.24, 8),
    stoneMat,
  );
  tier2.position.y = 0.39;
  tier2.castShadow = true;
  tier2.receiveShadow = true;
  group.add(tier2);

  const tier3 = new THREE.Mesh(
    new THREE.CylinderGeometry(0.75, 0.82, 0.22, 8),
    trimMat,
  );
  tier3.position.y = 0.61;
  tier3.castShadow = true;
  group.add(tier3);

  // Moss blankets, clovers & sprouts nestled around the stepped base
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.35;
    const r = i % 2 === 0 ? 1.02 : 0.84;
    const y = i % 2 === 0 ? 0.28 : 0.52;
    const mp = createMossPatch(i % 2 === 0 ? mossMat : mossBrightMat, 0.24, 0.08, 0.2);
    mp.position.set(Math.cos(a) * r, y, Math.sin(a) * r);
    mp.rotation.y = -a;
    group.add(mp);
  }
  for (const [cx, cy, cz, sc] of [
    [0.52, 0.27, 0.82, 1.05],
    [0.86, 0.27, 0.42, 0.95],
    [-0.92, 0.27, 0.44, 0.9],
  ] as const) {
    const clover = createCloverCluster(leafMat, vineMat, sc);
    clover.position.set(cx, cy, cz);
    group.add(clover);
  }
  for (const [sx, sy, sz, rotY] of [
    [-0.98, 0.26, 0.25, 0.4],
    [1.04, 0.26, -0.1, -0.8],
  ] as const) {
    const spr = createSprout(leafMat, vineMat, 1.15);
    spr.position.set(sx, sy, sz);
    spr.rotation.y = rotY;
    group.add(spr);
  }

  // Climbing vine trailing up the lower-right face of the pedestal
  const vineCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.95, 0.26, 0.32),
    new THREE.Vector3(0.76, 0.58, 0.42),
    new THREE.Vector3(0.62, 1.05, 0.34),
    new THREE.Vector3(0.56, 1.56, 0.28),
  ]);
  const climbVine = new THREE.Mesh(
    new THREE.TubeGeometry(vineCurve, 12, 0.024, 5, false),
    vineMat,
  );
  group.add(climbVine);
  for (let i = 1; i <= 5; i++) {
    const pt = vineCurve.getPoint(i / 5.5);
    const l = new THREE.Mesh(new THREE.SphereGeometry(0.065, 6, 5), leafMat);
    l.scale.set(1.4, 0.28, 0.72);
    l.position.copy(pt).add(new THREE.Vector3(0.05, 0.02, 0.04));
    l.rotation.set(0.3, i * 0.9, 0.4);
    group.add(l);
  }

  // 2) Tapered octagonal stone pedestal etched with glowing cyan frog-face runes
  const pedestal = new THREE.Mesh(
    new THREE.CylinderGeometry(0.56, 0.68, 1.24, 8, 1, false),
    runeMat,
  );
  pedestal.position.y = 1.33;
  pedestal.castShadow = true;
  pedestal.receiveShadow = true;
  group.add(pedestal);

  // Carved neck collar beneath the lantern basin
  const neckCollar = new THREE.Mesh(
    new THREE.CylinderGeometry(0.68, 0.59, 0.22, 8),
    trimMat,
  );
  neckCollar.position.y = 2.05;
  neckCollar.castShadow = true;
  group.add(neckCollar);

  // 3) Octagonal stone lantern basin
  const basin = new THREE.Mesh(
    new THREE.CylinderGeometry(1.04, 0.72, 0.32, 8),
    stoneMat,
  );
  basin.position.y = 2.31;
  basin.castShadow = true;
  basin.receiveShadow = true;
  group.add(basin);

  // Warm inner stone firebox tray that catches warm bounce glow when lit
  const fireboxFloorMat = makeToon({
    color: 0x9b9f8e,
    emissive: new THREE.Color(0xff9b28),
    emissiveIntensity: 0.04,
  });
  const fireboxFloor = new THREE.Mesh(
    new THREE.CylinderGeometry(0.76, 0.76, 0.08, 8),
    fireboxFloorMat,
  );
  fireboxFloor.position.y = 2.48;
  group.add(fireboxFloor);

  // 4) 4 sturdy corner stone pillars framing the floating golden crystal spark
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    const px = Math.cos(a) * 0.74;
    const pz = Math.sin(a) * 0.74;
    const pillar = new THREE.Mesh(
      new THREE.BoxGeometry(0.22, 1.04, 0.22),
      darkStoneMat,
    );
    pillar.position.set(px, 2.98, pz);
    pillar.rotation.y = -a;
    pillar.castShadow = true;
    group.add(pillar);

    // Subtle moss dab at base of pillar
    const pm = createMossPatch(mossMat, 0.14, 0.05, 0.14);
    pm.position.set(Math.cos(a) * 0.9, 2.49, Math.sin(a) * 0.9);
    group.add(pm);
  }

  // Octagonal upper cornice supporting the pagoda roof
  const lintel = new THREE.Mesh(
    new THREE.CylinderGeometry(0.94, 0.88, 0.16, 8),
    darkStoneMat,
  );
  lintel.position.y = 3.53;
  group.add(lintel);

  // Floating faceted golden crystal spark (coreMat kept as MeshStandardMaterial for zone compatibility)
  const coreMat = new THREE.MeshStandardMaterial({
    color: 0x52615f,
    emissive: 0xffa428,
    emissiveIntensity: 0.06,
    roughness: 0.2,
    metalness: 0.12,
    flatShading: true,
  });
  const coreMesh = new THREE.Mesh(createFacetedCrystalGeometry(0.26, 0.74), coreMat);
  coreMesh.position.y = 3.0;
  group.add(coreMesh);

  // Subtle warm inner halo around the crystal when lit
  const innerHaloMat = new THREE.MeshBasicMaterial({
    color: 0xffdc72,
    transparent: true,
    opacity: 0.0,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const innerHalo = new THREE.Mesh(new THREE.SphereGeometry(0.42, 10, 8), innerHaloMat);
  innerHalo.position.y = 3.0;
  group.add(innerHalo);

  // 5) Upturned curved pagoda-like mossy stone roof (8-sided concave sweep)
  const roofProfile = [
    new THREE.Vector2(1.48, 3.68),
    new THREE.Vector2(1.36, 3.61),
    new THREE.Vector2(1.12, 3.74),
    new THREE.Vector2(0.84, 3.96),
    new THREE.Vector2(0.56, 4.16),
    new THREE.Vector2(0.46, 4.21),
    new THREE.Vector2(0.01, 4.22),
  ];
  const roof = new THREE.Mesh(new THREE.LatheGeometry(roofProfile, 8), stoneMat);
  roof.rotation.y = Math.PI / 8;
  roof.castShadow = true;
  roof.receiveShadow = true;
  group.add(roof);

  // 8 upturned curved pagoda hip-ribs & corner eaves
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
    const ribCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(Math.cos(a) * 0.48, 4.21, Math.sin(a) * 0.48),
      new THREE.Vector3(Math.cos(a) * 0.96, 3.87, Math.sin(a) * 0.96),
      new THREE.Vector3(Math.cos(a) * 1.38, 3.68, Math.sin(a) * 1.38),
      new THREE.Vector3(Math.cos(a) * 1.56, 3.82, Math.sin(a) * 1.56),
    ]);
    const rib = new THREE.Mesh(
      new THREE.TubeGeometry(ribCurve, 8, 0.085, 5, false),
      darkStoneMat,
    );
    rib.castShadow = true;
    group.add(rib);

    if (i % 2 === 0) {
      const rm = createMossPatch(mossBrightMat, 0.28, 0.075, 0.22);
      rm.position.set(Math.cos(a + 0.35) * 0.88, 3.96, Math.sin(a + 0.35) * 0.88);
      rm.rotation.set(0.25 * Math.sin(a), -a, -0.25 * Math.cos(a));
      group.add(rm);
    }
  }

  // Tiny sprouts growing from the mossy pagoda roof
  const roofSproutL = createSprout(leafMat, vineMat, 0.9);
  roofSproutL.position.set(-0.48, 4.18, 0.14);
  roofSproutL.rotation.z = 0.28;
  group.add(roofSproutL);

  const roofSproutR = createSprout(leafMat, vineMat, 0.95);
  roofSproutR.position.set(0.46, 4.16, -0.1);
  roofSproutR.rotation.z = -0.24;
  group.add(roofSproutR);

  // Small flat octagonal seat pad on roof peak
  const frogPad = new THREE.Mesh(
    new THREE.CylinderGeometry(0.44, 0.5, 0.11, 8),
    darkStoneMat,
  );
  frogPad.position.y = 4.24;
  group.add(frogPad);

  // 6) Serene seated stone Frog perched on top of the pagoda roof!
  const finialFrog = createSculptedFrog(stoneMat, {
    pose: 'seated',
    eyes: 'serene',
    mossMat: mossBrightMat,
    darkAccentMat: makeToon({ color: 0x4b5147 }),
    scale: 0.56,
  });
  finialFrog.position.y = 4.28;
  group.add(finialFrog);

  // 7) Skyward beacon light beam when lit
  const beamMat = new THREE.MeshBasicMaterial({
    color: 0xffd778,
    transparent: true,
    opacity: 0.24,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const beamMesh = new THREE.Mesh(
    new THREE.CylinderGeometry(0.22, 0.72, 18, 8, 1, true),
    beamMat,
  );
  beamMesh.position.y = 13.5;
  beamMesh.visible = false;
  group.add(beamMesh);

  let isLitState = false;

  const syncVisuals = (lit: boolean, elapsed?: number) => {
    isLitState = lit;
    const pulse = elapsed !== undefined ? Math.sin(elapsed * 4.5) * 0.18 : 0;
    runeMat.emissiveIntensity = lit ? 1.65 + pulse : 0.08;
    fireboxFloorMat.emissiveIntensity = lit ? 0.62 + pulse * 0.2 : 0.04;
    innerHaloMat.opacity = lit ? 0.28 + pulse * 0.08 : 0.0;
    if (elapsed !== undefined && lit) {
      coreMesh.position.y = 3.0 + Math.sin(elapsed * 2.8) * 0.065;
      coreMesh.rotation.y = elapsed * 1.45;
      innerHalo.position.y = coreMesh.position.y;
    } else if (!lit) {
      coreMesh.position.y = 3.0;
      innerHalo.position.y = 3.0;
    }
  };

  const setLit = (lit: boolean) => {
    coreMat.color.setHex(lit ? 0xffe88c : 0x52615f);
    coreMat.emissive.setHex(0xffa428);
    coreMat.emissiveIntensity = lit ? 2.0 : 0.06;
    beamMesh.visible = lit;
    syncVisuals(lit);
  };

  // Automatic sync hook so legacy zones (hub.ts, chapter1-4.ts) that mutate
  // coreMat.emissiveIntensity & beamMesh.visible directly also light up the
  // cyan frog runes and inner warm glow seamlessly!
  coreMesh.onBeforeRender = () => {
    const inferredLit = beamMesh.visible || coreMat.emissiveIntensity > 0.45;
    if (inferredLit !== isLitState) {
      syncVisuals(inferredLit);
    }
  };

  const update = (elapsed: number, lit?: boolean) => {
    const active = lit !== undefined ? lit : beamMesh.visible || coreMat.emissiveIntensity > 0.45;
    if (lit !== undefined && lit !== isLitState) {
      setLit(lit);
    }
    syncVisuals(active, elapsed);
  };

  return { group, coreMesh, coreMat, beamMesh, runeMat, setLit, update };
}

// ============================================================================
// 2. ELASTİK TULLANMA GÖBƏLƏYİ — TRAMPOLINE MUSHROOM
// Reference: photo-20261230-003745-4voqtt.jpg
// ============================================================================

export interface TrampolineMushroomUserData {
  bouncePivot: THREE.Group;
  bounceScale: number;
  bounceOffset: number;
  bounceVel: number;
  glowBoost: number;
  runeBandMat: THREE.MeshToonMaterial;
  gillMat: THREE.MeshToonMaterial;
  triggerBounce: (strength?: number) => void;
  updateBounce: (dt: number) => void;
}

export function triggerMushroomBounce(group: THREE.Group, strength = 1): void {
  const ud = group.userData as Partial<TrampolineMushroomUserData>;
  if (typeof ud.triggerBounce === 'function') {
    ud.triggerBounce(strength);
  }
}

export function updateMushroomBounce(group: THREE.Group, dt: number): void {
  const ud = group.userData as Partial<TrampolineMushroomUserData>;
  if (typeof ud.updateBounce === 'function') {
    ud.updateBounce(dt);
  }
}

export function createTrampolineMushroom(_mats?: MaterialLibrary): THREE.Group {
  const group = new THREE.Group();

  const stoneMat = makeToon({ map: getWeatheredStoneTexture(), color: 0x9ea296 });
  const earthMat = makeToon({ color: 0x8d7b62 });
  const mossMat = makeToon({ color: 0x7cb642 });
  const mossBrightMat = makeToon({ color: 0x98cc54 });
  const grassMat = makeToon({ color: 0x5c9c3a });
  const stemMat = makeToon({ map: getMushroomStemTexture(), color: 0xf4e6c8 });
  const capMat = makeToon({ color: 0xdc684d });
  const spotMat = makeToon({ color: 0xf6ecd2 });

  const bandTex = getMushroomRuneBandTextures();
  const runeBandMat = makeToon({
    map: bandTex.map,
    emissive: new THREE.Color(0x36f5eb),
    emissiveMap: bandTex.emissiveMap,
    emissiveIntensity: 1.15,
    color: 0xffffff,
  });

  const gillTex = getMushroomGillsTexture();
  const gillMat = makeToon({
    map: gillTex.map,
    emissive: new THREE.Color(0x28d6d0),
    emissiveMap: gillTex.emissiveMap,
    emissiveIntensity: 0.78,
    color: 0xffffff,
    side: THREE.DoubleSide,
  });

  // 1) Mossy stone & earth base pad (anchored from y = -0.06 to y = 0.24)
  const earthMound = new THREE.Mesh(
    new THREE.CylinderGeometry(1.24, 1.4, 0.26, 11),
    earthMat,
  );
  earthMound.position.y = 0.07;
  earthMound.receiveShadow = true;
  group.add(earthMound);

  const mossCap = new THREE.Mesh(
    new THREE.CylinderGeometry(1.18, 1.26, 0.12, 11),
    mossMat,
  );
  mossCap.position.y = 0.21;
  mossCap.receiveShadow = true;
  group.add(mossCap);

  // Small angular mossy rocks on the left side of the mound
  const rock1 = new THREE.Mesh(new THREE.DodecahedronGeometry(0.26, 0), stoneMat);
  rock1.scale.set(1.15, 0.72, 0.92);
  rock1.position.set(-0.68, 0.3, 0.56);
  rock1.rotation.set(0.2, 0.5, 0.15);
  rock1.castShadow = true;
  group.add(rock1);

  const rock2 = new THREE.Mesh(new THREE.DodecahedronGeometry(0.16, 0), stoneMat);
  rock2.scale.set(1.1, 0.75, 0.95);
  rock2.position.set(-0.42, 0.26, 0.74);
  group.add(rock2);

  // 2 tiny decorative mini-mushrooms nestled on the right mossy rim!
  const miniSpecs: ReadonlyArray<[number, number, number, number, number]> = [
    [0.64, 0.24, 0.58, 0.65, 0xd95642], // tiny red-coral mini mushroom
    [0.86, 0.24, 0.38, 0.92, 0xe2833c], // slightly taller warm orange mini mushroom
  ];
  for (const [mx, my, mz, ms, capHex] of miniSpecs) {
    const mini = new THREE.Group();
    const mStem = new THREE.Mesh(
      new THREE.CylinderGeometry(0.06, 0.085, 0.24, 7),
      spotMat,
    );
    mStem.position.y = 0.12;
    mini.add(mStem);
    const mCapMat = makeToon({ color: capHex });
    const mCap = new THREE.Mesh(
      new THREE.SphereGeometry(0.18, 9, 6, 0, Math.PI * 2, 0, Math.PI * 0.58),
      mCapMat,
    );
    mCap.scale.set(1.05, 0.85, 1.05);
    mCap.position.y = 0.22;
    mini.add(mCap);
    for (let s = 0; s < 4; s++) {
      const a = (s / 4) * Math.PI * 2 + 0.4;
      const dot = new THREE.Mesh(new THREE.SphereGeometry(0.032, 5, 4), spotMat);
      dot.position.set(Math.cos(a) * 0.12, 0.3, Math.sin(a) * 0.12);
      mini.add(dot);
    }
    mini.position.set(mx, my, mz);
    mini.scale.setScalar(ms);
    group.add(mini);
  }

  // Clover clusters & slender grass blades around the mossy ring
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + 0.25;
    const blade = new THREE.Mesh(new THREE.ConeGeometry(0.075, 0.42, 4), grassMat);
    blade.position.set(Math.cos(a) * 0.96, 0.38, Math.sin(a) * 0.96);
    blade.rotation.z = -Math.cos(a) * 0.36;
    blade.rotation.x = Math.sin(a) * 0.36;
    group.add(blade);
  }
  for (const [cx, cz] of [
    [-0.58, 0.84],
    [0.12, 0.96],
    [0.92, 0.62],
    [-0.95, -0.35],
  ] as const) {
    const cl = createCloverCluster(mossBrightMat, grassMat, 0.9);
    cl.position.set(cx, 0.25, cz);
    group.add(cl);
  }

  // 2) Elastic spring-animated upper assembly anchored cleanly at y = 0.18
  const bouncePivot = new THREE.Group();
  bouncePivot.position.y = 0.18;
  group.add(bouncePivot);

  // Chunky cream-tan ringed stem (LatheGeometry with subtle growth bulges)
  const stemProfile = [
    new THREE.Vector2(0.01, 0),
    new THREE.Vector2(0.76, 0.04),
    new THREE.Vector2(0.74, 0.24),
    new THREE.Vector2(0.68, 0.34),
    new THREE.Vector2(0.72, 0.44), // lower ring ridge
    new THREE.Vector2(0.62, 0.56),
    new THREE.Vector2(0.65, 0.64), // upper ring ridge
    new THREE.Vector2(0.55, 0.86),
    new THREE.Vector2(0.54, 1.12),
    new THREE.Vector2(0.62, 1.2),
  ];
  const stem = new THREE.Mesh(new THREE.LatheGeometry(stemProfile, 14), stemMat);
  stem.castShadow = true;
  stem.receiveShadow = true;
  bouncePivot.add(stem);

  // Mossy collar hugging the bottom of the stem
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const collarMoss = createMossPatch(mossMat, 0.22, 0.14, 0.22);
    collarMoss.position.set(Math.cos(a) * 0.68, 0.14, Math.sin(a) * 0.68);
    bouncePivot.add(collarMoss);
  }

  // Glowing cyan ribbed gills underneath the cap
  const gillDisc = new THREE.Mesh(
    new THREE.CircleGeometry(1.66, 24),
    gillMat,
  );
  gillDisc.rotation.x = Math.PI * 0.5;
  gillDisc.position.y = 1.14;
  bouncePivot.add(gillDisc);

  // Subtle 3D radial cyan gill ribs underneath for depth from low camera angles
  const gillRibMat = makeToon({
    color: 0x62f2ea,
    emissive: new THREE.Color(0x1ec8c2),
    emissiveIntensity: 0.8,
  });
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    const rib = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.055, 0.03), gillRibMat);
    rib.position.set(Math.cos(a) * 1.04, 1.12, Math.sin(a) * 1.04);
    rib.rotation.y = -a;
    rib.rotation.z = 0.08;
    bouncePivot.add(rib);
  }

  // Plump terracotta-coral domed mushroom cap
  const capProfile = [
    new THREE.Vector2(1.56, 1.08),
    new THREE.Vector2(1.74, 1.16),
    new THREE.Vector2(1.8, 1.3),
    new THREE.Vector2(1.72, 1.48),
    new THREE.Vector2(1.42, 1.74),
    new THREE.Vector2(0.94, 1.93),
    new THREE.Vector2(0.42, 2.02),
    new THREE.Vector2(0.01, 2.04),
  ];
  const cap = new THREE.Mesh(new THREE.LatheGeometry(capProfile, 20), capMat);
  cap.castShadow = true;
  cap.receiveShadow = true;
  bouncePivot.add(cap);

  // Glowing cyan-turquoise carved spiral/chevron rune rim band hugging lower cap skirt
  const runeBand = new THREE.Mesh(
    new THREE.CylinderGeometry(1.72, 1.815, 0.24, 24, 1, true),
    runeBandMat,
  );
  runeBand.position.y = 1.35;
  bouncePivot.add(runeBand);

  // Creamy raised oval spots scattered across the terracotta dome
  const spotSpecs: ReadonlyArray<[number, number, number, number, number]> = [
    [0.0, 2.01, -0.06, 0.22, 0.17],
    [0.54, 1.91, 0.44, 0.34, 0.26],
    [-0.78, 1.83, 0.46, 0.32, 0.24],
    [-0.22, 1.84, 0.92, 0.18, 0.15],
    [1.18, 1.66, 0.18, 0.28, 0.22],
    [-1.18, 1.68, -0.18, 0.26, 0.2],
    [0.34, 1.86, -0.84, 0.3, 0.24],
    [-0.48, 1.82, -0.78, 0.24, 0.19],
    [0.98, 1.68, -0.68, 0.25, 0.2],
    [-0.96, 1.68, 0.68, 0.2, 0.16],
    [0.72, 1.72, 0.94, 0.22, 0.17],
  ];
  for (const [sx, sy, sz, rx, rz] of spotSpecs) {
    const spot = new THREE.Mesh(new THREE.SphereGeometry(1, 9, 6), spotMat);
    spot.scale.set(rx, 0.085, rz);
    spot.position.set(sx, sy, sz);
    // Align spot cleanly tangent to dome surface
    const normal = new THREE.Vector3(sx * 0.68, Math.max(0.55, sy - 0.92), sz * 0.68).normalize();
    spot.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), normal);
    bouncePivot.add(spot);
  }

  // Squash-and-stretch spring physics controller stored on userData
  const ud: TrampolineMushroomUserData = {
    bouncePivot,
    bounceScale: 1,
    bounceOffset: 0,
    bounceVel: 0,
    glowBoost: 0,
    runeBandMat,
    gillMat,
    triggerBounce: (strength = 1) => {
      const s = THREE.MathUtils.clamp(strength, 0.4, 2.0);
      ud.bounceOffset = -0.22 * s;
      ud.bounceVel = -5.8 * s;
      ud.glowBoost = 1.0;
    },
    updateBounce: (dt: number) => {
      const step = Math.min(dt, 0.05);
      // Damped harmonic spring for juicy elastic rebound
      const stiffness = 145;
      const damping = 10.5;
      const acc = -stiffness * ud.bounceOffset - damping * ud.bounceVel;
      ud.bounceVel += acc * step;
      ud.bounceOffset += ud.bounceVel * step;
      if (Math.abs(ud.bounceOffset) < 0.001 && Math.abs(ud.bounceVel) < 0.005) {
        ud.bounceOffset = 0;
        ud.bounceVel = 0;
      }
      const sy = THREE.MathUtils.clamp(1 + ud.bounceOffset, 0.62, 1.38);
      const sxz = 1 / Math.sqrt(sy);
      ud.bounceScale = sy;
      bouncePivot.scale.set(sxz, sy, sxz);

      ud.glowBoost = Math.max(0, ud.glowBoost - step * 2.6);
      runeBandMat.emissiveIntensity = 1.15 + ud.glowBoost * 1.1;
      gillMat.emissiveIntensity = 0.78 + ud.glowBoost * 0.9;
    },
  };
  Object.assign(group.userData, ud);

  return group;
}

// ============================================================================
// 3. DİL TUTUNMA NÖQTƏSİ — TONGUE GRAPPLE RING & GROUNDED GRAPPLE ARCH
// Reference: photo-20261230-003745-xosu45.jpg
// ============================================================================

interface SuspendedRingParts {
  ringGroup: THREE.Group;
  crystalMesh: THREE.Mesh;
  crystalMat: THREE.MeshToonMaterial;
  runeMat: THREE.MeshToonMaterial;
  updateRing: (elapsed: number) => void;
}

function buildSuspendedRuneRingAssembly(): SuspendedRingParts {
  const ringGroup = new THREE.Group();

  const spiralTex = getGrappleBlockTextures('spiral');
  const chevronTex = getGrappleBlockTextures('chevron');
  const stoneSideMat = makeToon({ map: getWeatheredStoneTexture(), color: 0x9aa092 });
  const runeMat = makeToon({
    map: spiralTex.map,
    emissive: new THREE.Color(0x28f4ec),
    emissiveMap: spiralTex.emissiveMap,
    emissiveIntensity: 1.35,
    color: 0xffffff,
  });
  const runeAltMat = makeToon({
    map: chevronTex.map,
    emissive: new THREE.Color(0x28f4ec),
    emissiveMap: chevronTex.emissiveMap,
    emissiveIntensity: 1.35,
    color: 0xffffff,
  });
  const ropeMat = makeToon({ color: 0xb68b52 });
  const ropeDarkMat = makeToon({ color: 0x8a6436 });

  // 10 segmented carved stone blocks arranged in a circular ring centered at (0,0,0)
  const blockCount = 10;
  const ringRadius = 0.68;
  for (let i = 0; i < blockCount; i++) {
    const a = (i / blockCount) * Math.PI * 2 + Math.PI / 2;
    const faceMat = i % 2 === 0 ? runeMat : runeAltMat;
    // BoxGeometry material order: +x, -x, +y, -y, +z (front), -z (back)
    const blockMats = [
      stoneSideMat,
      stoneSideMat,
      stoneSideMat,
      stoneSideMat,
      faceMat,
      faceMat,
    ];
    const block = new THREE.Mesh(
      new THREE.BoxGeometry(0.36, 0.24, 0.26),
      blockMats,
    );
    block.position.set(Math.cos(a) * ringRadius, Math.sin(a) * ringRadius, 0);
    block.rotation.z = a - Math.PI / 2;
    block.castShadow = true;
    ringGroup.add(block);
  }

  // Subtle warm golden inner ring rim light from the central crystal
  const innerRim = new THREE.Mesh(
    new THREE.TorusGeometry(0.55, 0.032, 6, 20),
    makeToon({
      color: 0xffd268,
      emissive: new THREE.Color(0xff9c24),
      emissiveIntensity: 0.65,
    }),
  );
  ringGroup.add(innerRim);

  // Floating radiant golden faceted crystal centered at (0, 0, 0)
  const crystalMat = makeToon({
    color: 0xffe478,
    emissive: new THREE.Color(0xff9c1c),
    emissiveIntensity: 1.45,
  });
  const crystalMesh = new THREE.Mesh(
    createFacetedCrystalGeometry(0.24, 0.64),
    crystalMat,
  );
  ringGroup.add(crystalMesh);

  // Soft golden aura ring behind crystal for high readability from afar
  const aura = new THREE.Mesh(
    new THREE.RingGeometry(0.46, 0.86, 20),
    new THREE.MeshBasicMaterial({
      color: 0x5ffcf0,
      transparent: true,
      opacity: 0.22,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );
  ringGroup.add(aura);

  // Thick braided hemp rope loop wrapping top stone block & rising to suspension hook
  for (let i = 0; i < 3; i++) {
    const wrap = new THREE.Mesh(
      new THREE.TorusGeometry(0.17, 0.042, 6, 12),
      i % 2 === 0 ? ropeMat : ropeDarkMat,
    );
    wrap.position.set((i - 1) * 0.065, ringRadius + 0.02, 0);
    wrap.rotation.y = Math.PI * 0.5;
    ringGroup.add(wrap);
  }
  // Tightly coiled horizontal knot neck above ring
  for (let i = 0; i < 3; i++) {
    const coil = new THREE.Mesh(
      new THREE.TorusGeometry(0.115, 0.036, 6, 12),
      i === 1 ? ropeDarkMat : ropeMat,
    );
    coil.rotation.x = Math.PI * 0.5;
    coil.position.y = ringRadius + 0.24 + i * 0.065;
    ringGroup.add(coil);
  }
  // Upper suspension rope loop reaching hook
  const upperLoop = new THREE.Mesh(
    new THREE.TorusGeometry(0.18, 0.042, 6, 14),
    ropeMat,
  );
  upperLoop.scale.set(0.7, 1.35, 0.85);
  upperLoop.position.y = ringRadius + 0.58;
  ringGroup.add(upperLoop);

  const updateRing = (elapsed: number) => {
    crystalMesh.rotation.y = elapsed * 1.6;
    crystalMesh.position.y = Math.sin(elapsed * 3.1) * 0.055;
    const pulse = 1.25 + Math.sin(elapsed * 4.2) * 0.22;
    runeMat.emissiveIntensity = pulse;
    runeAltMat.emissiveIntensity = pulse;
  };

  return { ringGroup, crystalMesh, crystalMat, runeMat, updateRing };
}

/**
 * Hanging Tongue Grapple Point centered directly on the rune ring & floating
 * golden crystal `(0, 0, 0)` so existing grapple lock-on coordinates in
 * `chapter2.ts` align dead-center! Includes a sculpted mossy stone hook cap at
 * the top of the braided rope.
 */
export function createGrappleRing(_mats?: MaterialLibrary): THREE.Group {
  const group = new THREE.Group();
  const { ringGroup, crystalMesh, updateRing } = buildSuspendedRuneRingAssembly();
  group.add(ringGroup);

  const stoneMat = makeToon({ map: getWeatheredStoneTexture(), color: 0x9ca292 });
  const mossMat = makeToon({ color: 0x82b846 });
  const vineMat = makeToon({ color: 0x6b4b2b });

  // Compact curved mossy stone hook collar at the top of the braided rope loop
  const hookCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.32, 1.56, 0),
    new THREE.Vector3(0.06, 1.62, 0),
    new THREE.Vector3(0.24, 1.38, 0),
    new THREE.Vector3(0.04, 1.24, 0),
  ]);
  const hookMesh = new THREE.Mesh(
    new THREE.TubeGeometry(hookCurve, 10, 0.13, 6, false),
    stoneMat,
  );
  hookMesh.castShadow = true;
  group.add(hookMesh);

  const topMoss = createMossPatch(mossMat, 0.26, 0.09, 0.2);
  topMoss.position.set(0.04, 1.68, 0);
  group.add(topMoss);

  // Subtle twisted woody vine accent around the hook collar
  const miniVine = new THREE.Mesh(
    new THREE.TorusGeometry(0.18, 0.028, 5, 10),
    vineMat,
  );
  miniVine.position.set(-0.14, 1.58, 0);
  miniVine.rotation.y = Math.PI * 0.45;
  group.add(miniVine);

  // Gentle auto-animation even when caller doesn't invoke userData.update
  crystalMesh.onBeforeRender = () => {
    const t = performance.now() * 0.001;
    updateRing(t);
  };
  group.userData.update = updateRing;

  return group;
}

export interface GroundedGrappleArchRig {
  group: THREE.Group;
  ringGroup: THREE.Group;
  crystalMesh: THREE.Mesh;
  crystalMat: THREE.MeshToonMaterial;
  runeMat: THREE.MeshToonMaterial;
  /** Local-space center of the suspended grapple ring & golden crystal */
  attachPointLocal: THREE.Vector3;
  update: (elapsed: number) => void;
}

/**
 * Full ground-mounted Tongue Grapple Arch matching reference image #3:
 * stepped cobbled mossy stone base, curved hooked stone arch wrapped in woody
 * climbing vine roots & leafy tendrils, braided rope loop & rune-etched stone
 * ring cradling the floating golden crystal.
 */
export function createGroundedGrappleArch(
  _mats?: MaterialLibrary,
): GroundedGrappleArchRig {
  const group = new THREE.Group();

  const stoneMat = makeToon({ map: getWeatheredStoneTexture(), color: 0xa4aa9a });
  const darkStoneMat = makeToon({ map: getWeatheredStoneTexture(), color: 0x828879 });
  const mossMat = makeToon({ color: 0x80b644 });
  const mossBrightMat = makeToon({ color: 0x9ad056 });
  const leafMat = makeToon({ color: 0x5da038 });
  const woodyVineMat = makeToon({ color: 0x765030 });
  const greenVineMat = makeToon({ color: 0x568e34 });

  // 1) Stepped circular cobbled mossy stone base (y = -0.06 to y = 0.54)
  const baseLower = new THREE.Mesh(
    new THREE.CylinderGeometry(1.52, 1.66, 0.34, 10),
    darkStoneMat,
  );
  baseLower.position.y = 0.11;
  baseLower.receiveShadow = true;
  baseLower.castShadow = true;
  group.add(baseLower);

  const baseUpper = new THREE.Mesh(
    new THREE.CylinderGeometry(1.16, 1.28, 0.24, 10),
    stoneMat,
  );
  baseUpper.position.y = 0.38;
  baseUpper.receiveShadow = true;
  baseUpper.castShadow = true;
  group.add(baseUpper);

  // Moss patches, clover & fern tufts around the cobbled base
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.4;
    const mp = createMossPatch(i % 2 === 0 ? mossMat : mossBrightMat, 0.28, 0.08, 0.22);
    mp.position.set(Math.cos(a) * 1.26, 0.28, Math.sin(a) * 1.26);
    mp.rotation.y = -a;
    group.add(mp);
  }
  for (const [fx, fz, ry] of [
    [-1.42, -0.32, 0.5],
    [1.36, -0.28, -0.6],
    [-1.18, 0.72, 1.1],
  ] as const) {
    const fern = createSprout(leafMat, greenVineMat, 1.35);
    fern.position.set(fx, 0.24, fz);
    fern.rotation.y = ry;
    group.add(fern);
  }
  for (const [cx, cz] of [
    [-0.55, 1.16],
    [-0.22, 1.24],
    [0.88, 1.02],
  ] as const) {
    const cl = createCloverCluster(mossBrightMat, greenVineMat, 1.05);
    cl.position.set(cx, 0.28, cz);
    group.add(cl);
  }

  // 2) Curved hooked mossy stone arch built from 12 individual tapered stone blocks
  const archCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.36, 0.44, 0),
    new THREE.Vector3(-0.76, 1.15, 0),
    new THREE.Vector3(-0.92, 2.08, 0),
    new THREE.Vector3(-0.62, 2.98, 0),
    new THREE.Vector3(0.18, 3.64, 0),
    new THREE.Vector3(0.92, 3.56, 0),
    new THREE.Vector3(1.12, 3.12, 0),
    new THREE.Vector3(0.76, 2.94, 0),
  ]);

  const segments = 12;
  const upVec = new THREE.Vector3(0, 1, 0);
  for (let i = 0; i < segments; i++) {
    const t = (i + 0.5) / segments;
    const pt = archCurve.getPoint(t);
    const tangent = archCurve.getTangent(t).normalize();
    const thickness = THREE.MathUtils.lerp(0.62, 0.28, t);
    const block = new THREE.Mesh(
      new THREE.BoxGeometry(thickness, 0.44, thickness * 0.92),
      i % 3 === 0 ? darkStoneMat : stoneMat,
    );
    block.position.copy(pt);
    block.quaternion.setFromUnitVectors(upVec, tangent);
    block.castShadow = true;
    block.receiveShadow = true;
    group.add(block);
  }

  // Moss blankets draped over the arch spine & curled apex
  for (const t of [0.16, 0.48, 0.72, 0.82]) {
    const pt = archCurve.getPoint(t);
    const mp = createMossPatch(mossBrightMat, 0.3, 0.11, 0.26);
    mp.position.copy(pt).add(new THREE.Vector3(-0.08, 0.22, 0.04));
    group.add(mp);
  }

  // 3) Woody climbing vine roots gripping left side of stone plinth & spiraling up the arch
  const mainVineCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-1.38, 0.24, 0.62),
    new THREE.Vector3(-0.98, 0.78, 0.36),
    new THREE.Vector3(-0.62, 1.48, 0.34),
    new THREE.Vector3(-1.08, 2.15, -0.18),
    new THREE.Vector3(-0.56, 2.86, 0.32),
    new THREE.Vector3(-0.02, 3.68, 0.14),
    new THREE.Vector3(0.45, 3.74, -0.12),
  ]);
  const mainVine = new THREE.Mesh(
    new THREE.TubeGeometry(mainVineCurve, 26, 0.068, 6, false),
    woodyVineMat,
  );
  mainVine.castShadow = true;
  group.add(mainVine);

  // Flared woody root tendrils gripping down onto the stone steps
  for (const [rx, rz] of [
    [-1.56, 0.22],
    [-1.12, 0.92],
    [-0.58, 0.72],
  ] as const) {
    const rCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.96, 0.84, 0.32),
      new THREE.Vector3((rx - 0.96) * 0.5, 0.48, (rz + 0.32) * 0.5),
      new THREE.Vector3(rx, 0.2, rz),
    ]);
    const rootMesh = new THREE.Mesh(
      new THREE.TubeGeometry(rCurve, 8, 0.048, 5, false),
      woodyVineMat,
    );
    group.add(rootMesh);
  }

  // Draping green hanging vine loop descending under the upper arch curve
  const hangCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.22, 3.36, 0.16),
    new THREE.Vector3(0.02, 2.55, 0.22),
    new THREE.Vector3(0.32, 2.75, 0.14),
    new THREE.Vector3(0.42, 3.52, 0.08),
  ]);
  const hangVine = new THREE.Mesh(
    new THREE.TubeGeometry(hangCurve, 14, 0.024, 5, false),
    greenVineMat,
  );
  group.add(hangVine);

  // Small fresh green leaves budding along the climbing vine
  for (let i = 1; i <= 9; i++) {
    const pt = mainVineCurve.getPoint(i / 10);
    const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.085, 6, 5), leafMat);
    leaf.scale.set(1.5, 0.28, 0.75);
    leaf.position.copy(pt).add(new THREE.Vector3(0.06 * (i % 2 ? 1 : -1), 0.06, 0.08));
    leaf.rotation.set(0.3, i * 0.8, 0.4 * (i % 2 ? 1 : -1));
    group.add(leaf);
  }

  // 4) Suspended rune-etched stone ring & floating golden crystal hanging from the hook!
  const { ringGroup, crystalMesh, crystalMat, runeMat, updateRing } =
    buildSuspendedRuneRingAssembly();
  const attachPointLocal = new THREE.Vector3(0.76, 1.72, 0);
  ringGroup.position.copy(attachPointLocal);
  group.add(ringGroup);

  const update = (elapsed: number) => {
    updateRing(elapsed);
    // Gentle pendulum sway from the hook
    ringGroup.rotation.z = Math.sin(elapsed * 1.4) * 0.045;
  };

  return {
    group,
    ringGroup,
    crystalMesh,
    crystalMat,
    runeMat,
    attachPointLocal,
    update,
  };
}

// ============================================================================
// 4. QURBAĞA AĞIRLIQ LÖVHƏSİ — FROG PRESSURE PLATE
// Reference: photo-20261230-003745-7ikho6.jpg
// ============================================================================

export interface FrogPressurePlateRig {
  group: THREE.Group;
  innerPlate: THREE.Group;
  glowMat: THREE.MeshToonMaterial;
  runeMat: THREE.MeshToonMaterial;
  setPressed: (pressed: boolean, dt?: number) => void;
}

export function createFrogPressurePlate(
  _mats?: MaterialLibrary,
): FrogPressurePlateRig {
  const group = new THREE.Group();

  const stoneTex = getWeatheredStoneTexture();
  const stoneMat = makeToon({ map: stoneTex, color: 0xa4a798 });
  const darkStoneMat = makeToon({ map: stoneTex, color: 0x7e8275 });
  const rimFretMat = makeToon({
    map: getPressurePlateRimTexture(),
    color: 0xa8ab9c,
  });
  const mossMat = makeToon({ color: 0x82b846 });
  const mossBrightMat = makeToon({ color: 0x9cd056 });
  const leafMat = makeToon({ color: 0x5c9c3a });

  // 1) Heavy octagonal mossy stone outer frame (8 individual beveled curb blocks)
  const baseSlab = new THREE.Mesh(
    new THREE.CylinderGeometry(1.44, 1.54, 0.34, 8),
    darkStoneMat,
  );
  baseSlab.position.y = 0.11;
  baseSlab.receiveShadow = true;
  baseSlab.castShadow = true;
  group.add(baseSlab);

  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
    const curb = new THREE.Mesh(
      new THREE.BoxGeometry(0.96, 0.24, 0.44),
      [stoneMat, stoneMat, rimFretMat, stoneMat, stoneMat, stoneMat],
    );
    curb.position.set(Math.cos(a) * 1.22, 0.32, Math.sin(a) * 1.22);
    curb.rotation.y = -a + Math.PI * 0.5;
    curb.rotation.x = 0.14; // slight outward bevel slope
    curb.castShadow = true;
    curb.receiveShadow = true;
    group.add(curb);
  }

  // Moss cushions, clovers, grass blades & small pebbles tucked around the octagonal perimeter
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    if (i % 2 === 0) {
      const mp = createMossPatch(i % 4 === 0 ? mossBrightMat : mossMat, 0.26, 0.08, 0.22);
      mp.position.set(Math.cos(a) * 1.32, 0.34, Math.sin(a) * 1.32);
      mp.rotation.y = -a;
      group.add(mp);
    }
    const blade = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.3, 4), leafMat);
    blade.position.set(Math.cos(a + 0.18) * 1.5, 0.15, Math.sin(a + 0.18) * 1.5);
    blade.rotation.z = -Math.cos(a) * 0.42;
    blade.rotation.x = Math.sin(a) * 0.42;
    group.add(blade);
  }
  for (const [cx, cz] of [
    [-0.95, 1.15],
    [0.92, 1.14],
    [1.18, 0.72],
    [-1.22, 0.56],
  ] as const) {
    const cl = createCloverCluster(mossBrightMat, leafMat, 0.95);
    cl.position.set(cx, 0.16, cz);
    group.add(cl);
  }
  for (const [px, pz, pr] of [
    [0.44, 1.46, 0.14],
    [-0.56, 1.42, 0.1],
  ] as const) {
    const pebble = new THREE.Mesh(new THREE.DodecahedronGeometry(pr, 0), stoneMat);
    pebble.scale.set(1.2, 0.65, 1.0);
    pebble.position.set(px, 0.08, pz);
    group.add(pebble);
  }

  // 2) Recessed golden glow groove between outer octagonal frame and inner disc
  const glowMat = makeToon({
    color: 0xdca038,
    emissive: new THREE.Color(0xffaa1c),
    emissiveIntensity: 0.4,
  });
  const glowGroove = new THREE.Mesh(
    new THREE.TorusGeometry(0.98, 0.075, 8, 28),
    glowMat,
  );
  glowGroove.rotation.x = Math.PI * 0.5;
  glowGroove.position.y = 0.3;
  group.add(glowGroove);

  // 3) Raised circular inner stone pressure disc + sculpted serene Frog relief
  const innerPlate = new THREE.Group();
  group.add(innerPlate);

  const discTex = getPressurePlateDiscTextures();
  const runeMat = makeToon({
    map: discTex.map,
    emissive: new THREE.Color(0x32f5eb),
    emissiveMap: discTex.emissiveMap,
    emissiveIntensity: 0.95,
    color: 0xffffff,
  });

  // CylinderGeometry material groups: [side, top, bottom]
  const innerDisc = new THREE.Mesh(
    new THREE.CylinderGeometry(0.92, 0.95, 0.24, 24),
    [stoneMat, runeMat, darkStoneMat],
  );
  innerDisc.position.y = 0.36;
  innerDisc.castShadow = true;
  innerDisc.receiveShadow = true;
  innerPlate.add(innerDisc);

  // Sculpted serene seated stone Frog relief right in the center of the pressure disc!
  const reliefFrog = createSculptedFrog(stoneMat, {
    pose: 'seated',
    eyes: 'serene',
    mossMat: mossBrightMat,
    darkAccentMat: makeToon({ color: 0x4c5247 }),
    scale: 0.62,
    flattenY: 0.52,
  });
  reliefFrog.position.set(0, 0.47, -0.02);
  innerPlate.add(reliefFrog);

  let pressBlend = 0;

  const setPressed = (pressed: boolean, dt?: number) => {
    const target = pressed ? 1 : 0;
    if (dt !== undefined && dt > 0) {
      pressBlend = THREE.MathUtils.damp(pressBlend, target, 12, dt);
    } else {
      pressBlend = target;
    }
    innerPlate.position.y = -0.14 * pressBlend;
    glowMat.emissiveIntensity = THREE.MathUtils.lerp(0.4, 2.35, pressBlend);
    glowMat.color.setHex(pressBlend > 0.45 ? 0xffe478 : 0xdca038);
    runeMat.emissiveIntensity = THREE.MathUtils.lerp(0.95, 2.05, pressBlend);
  };

  return { group, innerPlate, glowMat, runeMat, setPressed };
}

// ============================================================================
// 5. GİZLİ KƏŞFİYYAT SANDIĞI — SECRET DISCOVERY CHEST
// Reference: photo-20261230-003745-lwbq6h.jpg
// ============================================================================

export interface DiscoveryChestRig {
  group: THREE.Group;
  lidPivot: THREE.Group;
  lockGemMat: THREE.MeshToonMaterial;
  seamGlowMat: THREE.MeshToonMaterial;
  setOpened: (opened: boolean, dt?: number) => void;
}

export function createDiscoveryChest(
  _mats?: MaterialLibrary,
): DiscoveryChestRig {
  const group = new THREE.Group();

  const stoneMat = makeToon({ map: getWeatheredStoneTexture(), color: 0x9ca094 });
  const mossMat = makeToon({ color: 0x80b644 });
  const mossBrightMat = makeToon({ color: 0x9ed258 });
  const leafMat = makeToon({ color: 0x5da038 });
  const woodMat = makeToon({ map: getChestWoodTexture(), color: 0xffffff });
  const brassMat = makeToon({ color: 0xdcb24c });
  const brassDarkMat = makeToon({ color: 0xb68a32 });

  const lockGemMat = makeToon({
    color: 0x62f8ef,
    emissive: new THREE.Color(0x22ece4),
    emissiveIntensity: 1.4,
  });

  const seamGlowMat = makeToon({
    color: 0xffe278,
    emissive: new THREE.Color(0xffb424),
    emissiveIntensity: 0.95,
  });

  // 1) Mossy cobbled stone foundation pad (y = -0.06 to y = 0.14)
  const stonePad = new THREE.Mesh(
    new THREE.BoxGeometry(1.66, 0.2, 1.18),
    stoneMat,
  );
  stonePad.position.y = 0.04;
  stonePad.receiveShadow = true;
  group.add(stonePad);

  // Sculpted perimeter curb stones + lush moss rim + clovers
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    const rx = Math.cos(a) * 0.88;
    const rz = Math.sin(a) * 0.64;
    const cobble = new THREE.Mesh(new THREE.DodecahedronGeometry(0.18, 0), stoneMat);
    cobble.scale.set(1.2, 0.48, 1.0);
    cobble.position.set(rx, 0.06, rz);
    group.add(cobble);

    const mp = createMossPatch(i % 2 === 0 ? mossMat : mossBrightMat, 0.2, 0.065, 0.18);
    mp.position.set(rx * 0.94, 0.14, rz * 0.94);
    group.add(mp);
  }
  for (const [cx, cz] of [
    [-0.78, 0.56],
    [0.14, 0.66],
    [0.72, 0.56],
  ] as const) {
    const cl = createCloverCluster(mossBrightMat, leafMat, 0.85);
    cl.position.set(cx, 0.13, cz);
    group.add(cl);
  }

  // 2) Wooden plank chest body (y = 0.14 to y = 0.72)
  const bodyW = 1.32;
  const bodyH = 0.58;
  const bodyD = 0.86;

  const body = new THREE.Mesh(
    new THREE.BoxGeometry(bodyW, bodyH, bodyD),
    woodMat,
  );
  body.position.y = 0.14 + bodyH * 0.5;
  body.castShadow = true;
  body.receiveShadow = true;
  group.add(body);

  // Subtle golden interior treasure glow & front lip seam glow
  const seamGlow = new THREE.Mesh(
    new THREE.BoxGeometry(bodyW - 0.06, 0.05, bodyD - 0.04),
    seamGlowMat,
  );
  seamGlow.position.y = 0.715;
  group.add(seamGlow);

  // Golden brass frame: 4 corner posts, bottom trim, upper lip trim & 2 inner straps
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const corner = new THREE.Mesh(
        new THREE.BoxGeometry(0.14, bodyH + 0.02, 0.14),
        brassMat,
      );
      corner.position.set(sx * (bodyW * 0.5 - 0.04), 0.14 + bodyH * 0.5, sz * (bodyD * 0.5 - 0.04));
      corner.castShadow = true;
      group.add(corner);

      // Corner brass rivet studs
      for (const ry of [0.24, 0.43, 0.62]) {
        const stud = new THREE.Mesh(new THREE.SphereGeometry(0.028, 6, 5), brassDarkMat);
        stud.position.set(sx * (bodyW * 0.5 - 0.04), ry, sz * (bodyD * 0.5 + 0.03));
        group.add(stud);
      }
    }

    // Side brass drop handles (plate + curved U-ring)
    const handlePlate = new THREE.Mesh(
      new THREE.BoxGeometry(0.05, 0.16, 0.28),
      brassDarkMat,
    );
    handlePlate.position.set(sx * (bodyW * 0.5 + 0.02), 0.46, 0);
    group.add(handlePlate);

    const handleLoop = new THREE.Mesh(
      new THREE.TorusGeometry(0.11, 0.024, 6, 12, Math.PI),
      brassMat,
    );
    handleLoop.rotation.y = Math.PI * 0.5;
    handleLoop.rotation.x = Math.PI;
    handleLoop.position.set(sx * (bodyW * 0.5 + 0.06), 0.44, 0);
    group.add(handleLoop);
  }

  // Horizontal lower & upper brass bands wrapping body
  for (const by of [0.19, 0.67]) {
    const band = new THREE.Mesh(
      new THREE.BoxGeometry(bodyW + 0.04, 0.09, bodyD + 0.04),
      brassMat,
    );
    band.position.y = by;
    group.add(band);
  }

  // 2 inner vertical brass straps across front & back with studs
  for (const sx of [-0.34, 0.34]) {
    const strap = new THREE.Mesh(
      new THREE.BoxGeometry(0.11, bodyH + 0.02, bodyD + 0.05),
      brassMat,
    );
    strap.position.set(sx, 0.14 + bodyH * 0.5, 0);
    group.add(strap);
    for (const ry of [0.3, 0.45, 0.58]) {
      const stud = new THREE.Mesh(new THREE.SphereGeometry(0.026, 6, 5), brassDarkMat);
      stud.position.set(sx, ry, bodyD * 0.5 + 0.032);
      group.add(stud);
    }
  }

  // Creeping moss accents at lower corners of body
  const bodyMossL = createMossPatch(mossMat, 0.15, 0.12, 0.12);
  bodyMossL.position.set(-0.52, 0.24, 0.44);
  group.add(bodyMossL);

  const bodyMossR = createMossPatch(mossBrightMat, 0.14, 0.09, 0.1);
  bodyMossR.position.set(0.54, 0.22, 0.44);
  group.add(bodyMossR);

  // 3) Curved vaulted wooden barrel lid hinged cleanly at back-top edge (y = 0.72, z = -0.43)
  const lidPivot = new THREE.Group();
  lidPivot.position.set(0, 0.72, -bodyD * 0.5);
  group.add(lidPivot);

  const lidRadius = bodyD * 0.5;
  const lidCenterZ = lidRadius;

  const lidWood = new THREE.Mesh(
    new THREE.CylinderGeometry(lidRadius, lidRadius, bodyW, 16, 1, false, 0, Math.PI),
    woodMat,
  );
  // Orient half-cylinder horizontally along X, arching upward over +Y
  lidWood.rotation.z = Math.PI * 0.5;
  lidWood.rotation.x = -Math.PI * 0.5;
  lidWood.position.set(0, 0, lidCenterZ);
  lidWood.castShadow = true;
  lidWood.receiveShadow = true;
  lidPivot.add(lidWood);

  // Front & back flat wooden closure plates + lower brass lip on lid
  const lidLip = new THREE.Mesh(
    new THREE.BoxGeometry(bodyW + 0.04, 0.085, bodyD + 0.04),
    brassMat,
  );
  lidLip.position.set(0, 0.04, lidCenterZ);
  lidPivot.add(lidLip);

  // 4 curved golden brass arched straps over the barrel lid + studs
  for (const bx of [-0.62, -0.34, 0.34, 0.62]) {
    const isOuter = Math.abs(bx) > 0.5;
    const strap = new THREE.Mesh(
      new THREE.TorusGeometry(lidRadius + 0.015, isOuter ? 0.052 : 0.04, 6, 16, Math.PI),
      brassMat,
    );
    strap.rotation.y = Math.PI * 0.5;
    strap.position.set(bx, 0, lidCenterZ);
    strap.castShadow = true;
    lidPivot.add(strap);

    // Rivet studs arching over the strap
    for (let s = 1; s <= 4; s++) {
      const sa = (s / 5) * Math.PI;
      const stud = new THREE.Mesh(new THREE.SphereGeometry(0.025, 6, 5), brassDarkMat);
      stud.position.set(
        bx,
        Math.sin(sa) * (lidRadius + 0.055),
        lidCenterZ + Math.cos(sa) * (lidRadius + 0.055),
      );
      lidPivot.add(stud);
    }
  }

  // Moss patch + 2-leaf green sprout perched on upper-right curved lid!
  const lidMoss = createMossPatch(mossBrightMat, 0.28, 0.08, 0.24);
  lidMoss.position.set(0.24, lidRadius + 0.01, lidCenterZ + 0.08);
  lidPivot.add(lidMoss);

  const lidSprout = createSprout(leafMat, mossMat, 1.05);
  lidSprout.position.set(0.24, lidRadius + 0.05, lidCenterZ + 0.05);
  lidPivot.add(lidSprout);

  // 4) Sculpted Golden Frog Lock Clasp on the front center!
  const claspGroup = new THREE.Group();
  claspGroup.position.set(0, 0.56, bodyD * 0.5 + 0.04);
  group.add(claspGroup);

  const shieldBack = new THREE.Mesh(
    new THREE.CylinderGeometry(0.22, 0.16, 0.06, 6),
    brassDarkMat,
  );
  shieldBack.rotation.x = Math.PI * 0.5;
  shieldBack.scale.set(1.05, 1.0, 1.38);
  claspGroup.add(shieldBack);

  const goldenFrogClasp = createSculptedFrog(brassMat, {
    pose: 'seated',
    eyes: 'wide',
    darkAccentMat: makeToon({ color: 0x6b4a16 }),
    eyeAccentMat: makeToon({ color: 0x24180c }),
    scale: 0.34,
    flattenY: 1.0,
  });
  goldenFrogClasp.position.set(0, -0.17, 0.05);
  claspGroup.add(goldenFrogClasp);

  // Glowing cyan-turquoise hexagonal forehead gem on the golden frog lock!
  const gemCrown = new THREE.Mesh(
    new THREE.CylinderGeometry(0.072, 0.072, 0.045, 6),
    lockGemMat,
  );
  gemCrown.rotation.x = Math.PI * 0.5;
  gemCrown.position.set(0, 0.21, 0.07);
  claspGroup.add(gemCrown);

  let openBlend = 0;

  const setOpened = (opened: boolean, dt?: number) => {
    const target = opened ? 1 : 0;
    if (dt !== undefined && dt > 0) {
      openBlend = THREE.MathUtils.damp(openBlend, target, 8.5, dt);
    } else {
      openBlend = target;
    }
    lidPivot.rotation.x = -1.48 * openBlend;
    seamGlowMat.emissiveIntensity = THREE.MathUtils.lerp(0.95, 2.2, openBlend);
    lockGemMat.emissiveIntensity = THREE.MathUtils.lerp(1.35, 2.25, openBlend);
  };

  return { group, lidPivot, lockGemMat, seamGlowMat, setOpened };
}

// ============================================================================
// 6. ZİRVƏ QURBAĞA TOTEM MAYAKI — SUMMIT FROG TOTEM BEACON
// Reference: photo-20261230-003745-wm9m7w.jpg
// ============================================================================

export interface SummitFrogTotemBeaconRig {
  group: THREE.Group;
  flameRing: THREE.Group;
  steamPuffs: THREE.Group[];
  runeMat: THREE.MeshToonMaterial;
  lavaMat: THREE.MeshToonMaterial;
  update: (elapsed: number, lit?: boolean) => void;
}

export function createSummitFrogTotemBeacon(
  _mats?: MaterialLibrary,
): SummitFrogTotemBeaconRig {
  const group = new THREE.Group();

  const basaltTex = getVolcanicBasaltTexture();
  const basaltMat = makeToon({ map: basaltTex, color: 0x62656a });
  const darkBasaltMat = makeToon({ map: basaltTex, color: 0x45484d });
  const frogStoneMat = makeToon({ map: getWeatheredStoneTexture(), color: 0x9ea296 });
  const mossMat = makeToon({ color: 0x7cb444 });
  const emberPebbleMat = makeToon({ color: 0xd97d2c });

  const lavaMat = makeToon({
    color: 0xff8a24,
    emissive: new THREE.Color(0xff5200),
    emissiveIntensity: 1.55,
  });

  const runeMat = makeToon({
    color: 0x72fff5,
    emissive: new THREE.Color(0x1cece4),
    emissiveIntensity: 1.45,
  });

  const pedTex = getTotemPedestalMagmaTextures();
  const pedestalMagmaMat = makeToon({
    map: pedTex.map,
    emissive: new THREE.Color(0xff5e00),
    emissiveMap: pedTex.emissiveMap,
    emissiveIntensity: 1.35,
    color: 0xffffff,
  });

  const brazierTex = getTotemBrazierRuneTextures();
  const brazierMagmaMat = makeToon({
    map: brazierTex.map,
    emissive: new THREE.Color(0xff6200),
    emissiveMap: brazierTex.emissiveMap,
    emissiveIntensity: 1.35,
    color: 0xffffff,
  });

  // 1) 3-tier stepped octagonal volcanic basalt base with glowing orange lava fissures
  const stepSpecs: ReadonlyArray<[number, number, number, number]> = [
    [1.64, 1.74, 0.34, 0.11], // extends down to -0.06
    [1.34, 1.44, 0.28, 0.42],
    [1.06, 1.15, 0.26, 0.69],
  ];
  for (const [rt, rb, h, y] of stepSpecs) {
    const step = new THREE.Mesh(
      new THREE.CylinderGeometry(rt, rb, h, 8),
      basaltMat,
    );
    step.position.y = y;
    step.castShadow = true;
    step.receiveShadow = true;
    group.add(step);
  }

  // 6 glowing orange lava fissure veins cascading down the octagonal steps
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + Math.PI / 6;
    const fissureCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(Math.cos(a) * 1.02, 0.86, Math.sin(a) * 1.02),
      new THREE.Vector3(Math.cos(a) * 1.24, 0.57, Math.sin(a) * 1.24),
      new THREE.Vector3(Math.cos(a) * 1.54, 0.29, Math.sin(a) * 1.54),
      new THREE.Vector3(Math.cos(a) * 1.7, 0.04, Math.sin(a) * 1.7),
    ]);
    const fissure = new THREE.Mesh(
      new THREE.TubeGeometry(fissureCurve, 8, 0.042, 5, false),
      lavaMat,
    );
    group.add(fissure);
  }

  // Moss patches & orange mineral tufts tucked into volcanic crevices
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + 0.5;
    const mp = createMossPatch(mossMat, 0.2, 0.06, 0.16);
    mp.position.set(Math.cos(a) * 1.18, 0.56, Math.sin(a) * 1.18);
    group.add(mp);
  }
  for (const [ex, ey, ez] of [
    [0.52, 0.29, 1.38],
    [-0.44, 0.56, 1.16],
    [0.84, 0.56, 0.88],
  ] as const) {
    const peb = new THREE.Mesh(new THREE.DodecahedronGeometry(0.075, 0), emberPebbleMat);
    peb.scale.set(1.2, 0.5, 1.0);
    peb.position.set(ex, ey, ez);
    group.add(peb);
  }

  // 2) Tapered volcanic basalt pedestal with glowing orange geometric magma runes
  const pedestal = new THREE.Mesh(
    new THREE.CylinderGeometry(0.84, 1.04, 1.24, 8),
    pedestalMagmaMat,
  );
  pedestal.position.y = 1.44;
  pedestal.castShadow = true;
  pedestal.receiveShadow = true;
  group.add(pedestal);

  // Sculpted 3-stacked-frog relief ("Üçmərtəbəli Qurbağalar") on the front face!
  const reliefBacking = new THREE.Mesh(
    new THREE.BoxGeometry(0.72, 1.04, 0.16),
    darkBasaltMat,
  );
  reliefBacking.position.set(0, 1.42, 0.9);
  reliefBacking.rotation.x = -0.14;
  group.add(reliefBacking);

  const stackFrogSpecs: ReadonlyArray<[number, number, number, 'ember' | 'wide']> = [
    [1.04, 0.98, 0.34, 'ember'], // Bottom big frog with glowing orange ember eyes
    [1.38, 0.96, 0.26, 'wide'], // Middle frog perched on back
    [1.66, 0.94, 0.21, 'wide'], // Top little frog perched on summit
  ];
  for (const [fy, fz, sc, eyeStyle] of stackFrogSpecs) {
    const miniFrog = createSculptedFrog(basaltMat, {
      pose: 'seated',
      eyes: eyeStyle,
      darkAccentMat: makeToon({ color: 0x26282c }),
      eyeAccentMat: eyeStyle === 'ember' ? lavaMat : makeToon({ color: 0x222428 }),
      scale: sc,
      flattenY: 0.95,
    });
    miniFrog.position.set(0, fy, fz);
    group.add(miniFrog);
  }

  // Moss creeping beside the 3-frog relief
  const reliefMoss = createMossPatch(mossMat, 0.16, 0.08, 0.12);
  reliefMoss.position.set(0.36, 1.02, 0.96);
  group.add(reliefMoss);

  // 3) Wide crenellated volcanic stone fire-bowl brazier (y = 2.06 to y = 2.98)
  const brazierNeck = new THREE.Mesh(
    new THREE.CylinderGeometry(0.96, 0.88, 0.18, 8),
    darkBasaltMat,
  );
  brazierNeck.position.y = 2.12;
  group.add(brazierNeck);

  const brazierBowl = new THREE.Mesh(
    new THREE.CylinderGeometry(1.48, 0.96, 0.54, 8),
    brazierMagmaMat,
  );
  brazierBowl.position.y = 2.46;
  brazierBowl.castShadow = true;
  brazierBowl.receiveShadow = true;
  group.add(brazierBowl);

  // 8 chunky stone battlements/crenellations ringing the fire bowl
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
    const crenel = new THREE.Mesh(
      new THREE.BoxGeometry(0.42, 0.36, 0.28),
      i % 2 === 0 ? basaltMat : darkBasaltMat,
    );
    crenel.position.set(Math.cos(a) * 1.38, 2.86, Math.sin(a) * 1.38);
    crenel.rotation.y = -a + Math.PI * 0.5;
    crenel.castShadow = true;
    group.add(crenel);

    // Subtle magma glow seam between battlements
    const seamAngle = a + Math.PI / 8;
    const seam = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.24, 0.22), lavaMat);
    seam.position.set(Math.cos(seamAngle) * 1.34, 2.74, Math.sin(seamAngle) * 1.34);
    seam.rotation.y = -seamAngle + Math.PI * 0.5;
    group.add(seam);
  }

  // Molten lava ring bed inside the fire bowl
  const lavaBed = new THREE.Mesh(
    new THREE.RingGeometry(0.72, 1.34, 20),
    lavaMat,
  );
  lavaBed.rotation.x = -Math.PI * 0.5;
  lavaBed.position.y = 2.72;
  group.add(lavaBed);

  // Central carved stone dais inside the brazier supporting the Frog statue
  const frogDais = new THREE.Mesh(
    new THREE.CylinderGeometry(0.78, 0.84, 0.22, 12),
    frogStoneMat,
  );
  frogDais.position.y = 2.82;
  frogDais.receiveShadow = true;
  group.add(frogDais);

  // 4) Roaring animated cel-shaded flame ring around the frog dais!
  const flameRing = new THREE.Group();
  flameRing.position.y = 2.74;
  group.add(flameRing);

  const outerFlameMat = makeToon({
    color: 0xff7818,
    emissive: new THREE.Color(0xff4a00),
    emissiveIntensity: 1.75,
  });
  const innerFlameMat = makeToon({
    color: 0xffe664,
    emissive: new THREE.Color(0xffaa1c),
    emissiveIntensity: 2.1,
  });

  interface FlameBlade {
    mesh: THREE.Group;
    phase: number;
    baseScale: number;
  }
  const flameBlades: FlameBlade[] = [];
  const flameCount = 14;
  for (let i = 0; i < flameCount; i++) {
    const a = (i / flameCount) * Math.PI * 2;
    const fGroup = new THREE.Group();
    const r = 1.04 + (i % 2 === 0 ? 0.06 : -0.05);
    fGroup.position.set(Math.cos(a) * r, 0, Math.sin(a) * r);
    fGroup.rotation.y = -a;

    const outer = new THREE.Mesh(
      new THREE.ConeGeometry(0.22, 0.72, 5),
      outerFlameMat,
    );
    outer.position.y = 0.36;
    fGroup.add(outer);

    const inner = new THREE.Mesh(
      new THREE.ConeGeometry(0.12, 0.48, 5),
      innerFlameMat,
    );
    inner.position.set(0, 0.25, 0.03);
    fGroup.add(inner);

    // Floating tiny spark mote above alternating flames
    if (i % 2 === 0) {
      const spark = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.045, 0),
        innerFlameMat,
      );
      spark.position.set(0, 0.92, 0);
      fGroup.add(spark);
    }

    const baseScale = 0.85 + (i % 3) * 0.18;
    fGroup.scale.setScalar(baseScale);
    flameRing.add(fGroup);
    flameBlades.push({ mesh: fGroup, phase: i * 0.95, baseScale });
  }

  // 5) Serene seated meditative stone Frog statue etched with glowing cyan spirit runes!
  const summitFrog = createSculptedFrog(frogStoneMat, {
    pose: 'meditating',
    eyes: 'serene',
    mossMat,
    darkAccentMat: makeToon({ color: 0x4b5147 }),
    spiritRuneMat: runeMat,
    scale: 1.18,
  });
  summitFrog.position.y = 2.91;
  group.add(summitFrog);

  // 6) Stylized rising billowy white cel-shaded steam puffs above the frog's head!
  const steamMat = makeToon({
    color: 0xf2f6f9,
    emissive: new THREE.Color(0xc8d8e2),
    emissiveIntensity: 0.18,
    transparent: true,
    opacity: 0.92,
  });
  const steamPuffs: THREE.Group[] = [];
  const puffCount = 6;
  for (let i = 0; i < puffCount; i++) {
    const puff = new THREE.Group();
    const core = new THREE.Mesh(new THREE.SphereGeometry(0.28, 9, 7), steamMat);
    puff.add(core);
    const lobe1 = new THREE.Mesh(new THREE.SphereGeometry(0.21, 8, 6), steamMat);
    lobe1.position.set(0.2, 0.08, 0.06);
    puff.add(lobe1);
    const lobe2 = new THREE.Mesh(new THREE.SphereGeometry(0.18, 8, 6), steamMat);
    lobe2.position.set(-0.18, -0.05, -0.06);
    puff.add(lobe2);
    const lobe3 = new THREE.Mesh(new THREE.SphereGeometry(0.15, 7, 6), steamMat);
    lobe3.position.set(0.06, 0.2, -0.08);
    puff.add(lobe3);
    puff.position.set(0.08 * i, 4.35 + i * 0.36, -0.06);
    group.add(puff);
    steamPuffs.push(puff);
  }

  const update = (elapsed: number, lit = true) => {
    flameRing.visible = lit;
    if (lit) {
      const magmaPulse = 1.45 + Math.sin(elapsed * 3.8) * 0.25;
      lavaMat.emissiveIntensity = magmaPulse;
      pedestalMagmaMat.emissiveIntensity = magmaPulse * 0.9;
      brazierMagmaMat.emissiveIntensity = magmaPulse * 0.9;
      runeMat.emissiveIntensity = 1.35 + Math.sin(elapsed * 2.6) * 0.28;

      for (const fb of flameBlades) {
        const flicker = Math.sin(elapsed * 11.5 + fb.phase) * 0.22 +
          Math.sin(elapsed * 6.3 + fb.phase * 1.7) * 0.14;
        fb.mesh.scale.set(
          fb.baseScale * (1 - flicker * 0.25),
          fb.baseScale * (1 + flicker),
          fb.baseScale * (1 - flicker * 0.25),
        );
        fb.mesh.rotation.z = Math.sin(elapsed * 7.2 + fb.phase) * 0.14;
      }

      for (let i = 0; i < steamPuffs.length; i++) {
        const puff = steamPuffs[i];
        puff.visible = true;
        // Smooth cycling life [0..1) rising upward & drifting gently rightward like reference
        const life = (elapsed * 0.24 + i / steamPuffs.length) % 1;
        puff.position.set(
          life * 1.05 + Math.sin(elapsed * 1.8 + i) * 0.14,
          4.22 + life * 2.25,
          -0.08 + Math.cos(elapsed * 1.4 + i) * 0.12,
        );
        // Grow from frog head, peak in mid-plume, shrink cleanly before wrap
        const env = Math.sin(life * Math.PI);
        const s = 0.42 + env * 1.05;
        puff.scale.setScalar(s);
        puff.rotation.y = elapsed * 0.5 + i;
      }
    } else {
      lavaMat.emissiveIntensity = 0.2;
      pedestalMagmaMat.emissiveIntensity = 0.16;
      brazierMagmaMat.emissiveIntensity = 0.16;
      runeMat.emissiveIntensity = 0.18;
      for (const puff of steamPuffs) {
        puff.visible = false;
      }
    }
  };

  return { group, flameRing, steamPuffs, runeMat, lavaMat, update };
}
