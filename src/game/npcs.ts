import * as THREE from 'three';

// ============================================================================
// Üçmərtəbəli Qurbağalar: Meşənin Son Qığılcımı — V6 NPC Cast & Manager Module
// 100% Standalone Three.js + TypeScript module (zero external dependencies)
// ============================================================================

export type NpcType = 'sage' | 'racer' | 'explorer' | 'mushroom';
export type NpcAnimVariant = 'auto' | 'anim1' | 'anim2';

export interface BodyStation {
  y: number;
  rx: number;
  rzFront: number;
  rzBack: number;
  centerZ?: number;
}

export interface HatSeatSolution {
  yHat: number;
  zHat: number;
  tiltX: number;
  frontBrimY: number;
  eyeClearance: number;
  embedDepth: number;
  crownRadius: number;
}

export interface NpcMetrics {
  type: NpcType;
  groundMinY: number;
  eyeTopY: number;
  hatSolution?: HatSeatSolution;
  glassesClearance?: number;
}

export interface NpcSpawnConfig {
  type: NpcType;
  position?: THREE.Vector3 | [number, number, number];
  rotationY?: number;
  name?: string;
  dialogue?: string[];
  interactRadius?: number;
  initialAnim?: NpcAnimVariant;
  phaseOffset?: number;
  maxAnisotropy?: number;
}

// ----------------------------------------------------------------------------
// Internal Procedural Math: FrogBodyProfile, Bishop-Frame Limbs & Forward Paws
// ----------------------------------------------------------------------------

interface SectionMetrics {
  rx: number;
  rzFront: number;
  rzBack: number;
  rz: number;
  centerZ: number;
}

class FrogBodyProfile {
  public readonly stations: BodyStation[];
  public readonly topY: number;
  public readonly dorsalRidge: number;

  constructor(stations: BodyStation[], dorsalRidge = 0) {
    this.stations = stations.slice().sort((a, b) => a.y - b.y);
    this.topY = this.stations[this.stations.length - 1].y;
    this.dorsalRidge = dorsalRidge;
  }

  public getSectionMetrics(y: number): SectionMetrics {
    const clamped = THREE.MathUtils.clamp(y, 0, this.topY);
    const st = this.stations;
    let i = 0;
    while (i < st.length - 2 && clamped > st[i + 1].y) i++;
    const a = st[i];
    const b = st[i + 1];
    const span = Math.max(1e-5, b.y - a.y);
    const t = THREE.MathUtils.clamp((clamped - a.y) / span, 0, 1);
    const s = t * t * (3 - 2 * t);
    const rx = THREE.MathUtils.lerp(a.rx, b.rx, s);
    const rzFront = THREE.MathUtils.lerp(a.rzFront, b.rzFront, s);
    const rzBack = THREE.MathUtils.lerp(a.rzBack, b.rzBack, s);
    const centerZ = THREE.MathUtils.lerp(a.centerZ ?? 0, b.centerZ ?? 0, s);
    return { rx, rzFront, rzBack, rz: (rzFront + rzBack) * 0.5, centerZ };
  }

  public samplePointRaw(y: number, theta: number, out = new THREE.Vector3()): THREE.Vector3 {
    const m = this.getSectionMetrics(y);
    const st = Math.sin(theta);
    const ct = Math.cos(theta);
    const rzSide = m.rzBack + (m.rzFront - m.rzBack) * (0.5 + 0.5 * ct);
    const x = m.rx * st;
    let z = m.centerZ + rzSide * ct;

    if (this.dorsalRidge > 0 && ct < -0.2) {
      const yn = y / this.topY;
      const vMask = Math.sin(THREE.MathUtils.clamp((yn - 0.12) / 0.78, 0, 1) * Math.PI);
      const backMask = Math.pow((-ct - 0.2) / 0.8, 1.35);
      const absS = Math.abs(st);
      const twinLobe = Math.exp(-Math.pow((absS - 0.34) / 0.22, 2));
      const groove = -0.58 * Math.exp(-Math.pow(absS / 0.16, 2));
      z -= (twinLobe + groove) * this.dorsalRidge * vMask * backMask;
    }

    return out.set(x, y, z);
  }

  public sampleNormal(y: number, theta: number, out = new THREE.Vector3()): THREE.Vector3 {
    const epsY = 0.012;
    const epsT = 0.025;
    const pT1 = this.samplePointRaw(y, theta - epsT);
    const pT2 = this.samplePointRaw(y, theta + epsT);
    const pY1 = this.samplePointRaw(Math.max(0.002, y - epsY), theta);
    const pY2 = this.samplePointRaw(Math.min(this.topY - 0.002, y + epsY), theta);
    out.crossVectors(pT2.sub(pT1), pY2.sub(pY1));
    if (out.lengthSq() < 1e-8) {
      return out.set(Math.sin(theta), y > this.topY * 0.5 ? 1 : -1, Math.cos(theta)).normalize();
    }
    return out.normalize();
  }

  public sampleAtYAngle(y: number, theta: number, normalOffset = 0, out = new THREE.Vector3()): THREE.Vector3 {
    this.samplePointRaw(y, theta, out);
    if (normalOffset !== 0) {
      out.addScaledVector(this.sampleNormal(y, theta), normalOffset);
    }
    return out;
  }

  public createGeometry(radialSegs = 26, heightSegs = 16): THREE.BufferGeometry {
    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];

    for (let iy = 0; iy <= heightSegs; iy++) {
      const v = iy / heightSegs;
      const yNorm = 0.5 - 0.5 * Math.cos(v * Math.PI);
      const y = yNorm * this.topY;
      for (let ix = 0; ix <= radialSegs; ix++) {
        const u = ix / radialSegs;
        const theta = u * Math.PI * 2;
        const p = this.samplePointRaw(y, theta);
        if (iy === 0 || iy === heightSegs) {
          p.set(0, y, this.getSectionMetrics(y).centerZ);
        }
        positions.push(p.x, p.y, p.z);
        uvs.push(u, yNorm);
      }
    }

    const stride = radialSegs + 1;
    for (let iy = 0; iy < heightSegs; iy++) {
      for (let ix = 0; ix < radialSegs; ix++) {
        const a = iy * stride + ix;
        const b = a + 1;
        const c = a + stride;
        const d = c + 1;
        indices.push(a, b, d, a, d, c);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return geo;
  }
}

function createContinuousLimbGeo(
  points: THREE.Vector3[],
  radiusFn: (u: number) => number,
  tubularSegs = 22,
  radialSegs = 12,
  squashXFn?: (u: number) => number,
  minLocalY?: number
): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(points, false, 'centripetal', 0.5);
  const ts: THREE.Vector3[] = [];
  const ns: THREE.Vector3[] = [];
  const bs: THREE.Vector3[] = [];

  for (let i = 0; i <= tubularSegs; i++) {
    ts.push(curve.getTangent(i / tubularSegs).normalize());
  }

  const ref = Math.abs(ts[0].y) < 0.88 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
  let n = new THREE.Vector3().crossVectors(ts[0], ref).normalize();
  let b = new THREE.Vector3().crossVectors(ts[0], n).normalize();
  ns.push(n.clone());
  bs.push(b.clone());

  const q = new THREE.Quaternion();
  for (let i = 1; i <= tubularSegs; i++) {
    q.setFromUnitVectors(ts[i - 1], ts[i]);
    n = n.clone().applyQuaternion(q);
    n.addScaledVector(ts[i], -n.dot(ts[i])).normalize();
    b = new THREE.Vector3().crossVectors(ts[i], n).normalize();
    ns.push(n);
    bs.push(b);
  }

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const capRings = 4;
  const totalRings = tubularSegs + 1 + capRings * 2;

  const pushRing = (
    center: THREE.Vector3,
    N: THREE.Vector3,
    B: THREE.Vector3,
    rx: number,
    ry: number,
    vCoord: number
  ) => {
    for (let j = 0; j <= radialSegs; j++) {
      const u = j / radialSegs;
      const phi = u * Math.PI * 2;
      const cp = Math.cos(phi);
      const sp = Math.sin(phi);
      const vx = center.x + N.x * (cp * rx) + B.x * (sp * ry);
      let vy = center.y + N.y * (cp * rx) + B.y * (sp * ry);
      const vz = center.z + N.z * (cp * rx) + B.z * (sp * ry);
      if (minLocalY !== undefined && vy < minLocalY) vy = minLocalY;
      positions.push(vx, vy, vz);
      uvs.push(u, vCoord);
    }
  };

  const pStart = curve.getPoint(0);
  const rStart = radiusFn(0);
  const sStart = squashXFn ? squashXFn(0) : 1.0;
  for (let c = capRings; c >= 1; c--) {
    const ang = (c / capRings) * (Math.PI * 0.5);
    const scale = Math.max(0, Math.cos(ang));
    const ctr = pStart.clone().addScaledVector(ts[0], -Math.sin(ang) * rStart * 0.85);
    pushRing(ctr, ns[0], bs[0], rStart * scale * sStart, rStart * scale, 0);
  }

  for (let i = 0; i <= tubularSegs; i++) {
    const u = i / tubularSegs;
    const r = radiusFn(u);
    const sx = squashXFn ? squashXFn(u) : 1.0;
    pushRing(curve.getPoint(u), ns[i], bs[i], r * sx, r, u);
  }

  const pEnd = curve.getPoint(1);
  const rEnd = radiusFn(1);
  const sEnd = squashXFn ? squashXFn(1) : 1.0;
  for (let c = 1; c <= capRings; c++) {
    const ang = (c / capRings) * (Math.PI * 0.5);
    const scale = Math.max(0, Math.cos(ang));
    const ctr = pEnd.clone().addScaledVector(ts[tubularSegs], Math.sin(ang) * rEnd * 0.85);
    pushRing(ctr, ns[tubularSegs], bs[tubularSegs], rEnd * scale * sEnd, rEnd * scale, 1);
  }

  const stride = radialSegs + 1;
  for (let i = 0; i < totalRings - 1; i++) {
    for (let j = 0; j < radialSegs; j++) {
      const a = i * stride + j;
      const bIdx = (i + 1) * stride + j;
      indices.push(a, a + 1, bIdx + 1, a, bIdx + 1, bIdx);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/** Unified 3-toe webbed paw facing forward (+Z) with sole exactly at y = 0.000. */
function createUnifiedWebbedPawGeo(scale = 1.0): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-0.072, -0.058);
  shape.quadraticCurveTo(-0.112, 0.012, -0.142, 0.088);
  shape.quadraticCurveTo(-0.194, 0.142, -0.162, 0.218);
  shape.quadraticCurveTo(-0.132, 0.258, -0.092, 0.222);
  shape.quadraticCurveTo(-0.064, 0.148, -0.042, 0.172);
  shape.quadraticCurveTo(-0.036, 0.278, 0, 0.300);
  shape.quadraticCurveTo(0.036, 0.278, 0.042, 0.172);
  shape.quadraticCurveTo(0.064, 0.148, 0.092, 0.222);
  shape.quadraticCurveTo(0.132, 0.258, 0.162, 0.218);
  shape.quadraticCurveTo(0.194, 0.142, 0.142, 0.088);
  shape.quadraticCurveTo(0.112, 0.012, 0.072, -0.058);
  shape.quadraticCurveTo(0, -0.112, -0.072, -0.058);

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.030,
    bevelEnabled: true,
    bevelThickness: 0.015,
    bevelSize: 0.013,
    bevelSegments: 3,
    curveSegments: 8,
  });
  // +PI/2 maps +Y toes -> +Z (forward) and -Y heel -> -Z (under wrist/ankle)
  geo.rotateX(Math.PI / 2);
  geo.scale(scale, scale, scale);
  geo.computeBoundingBox();
  const minY = geo.boundingBox ? geo.boundingBox.min.y : 0;
  geo.translate(0, -minY, 0);
  geo.computeBoundingBox();
  geo.computeVertexNormals();
  return geo;
}

function solveHatSeat(
  profile: FrogBodyProfile,
  eyeTopY: number,
  brimRadius: number,
  tiltAbsRad: number,
  desiredEmbed = 0.050
): HatSeatSolution {
  const embedDepth = THREE.MathUtils.clamp(desiredEmbed, 0.035, 0.065);
  const sinTilt = Math.sin(Math.abs(tiltAbsRad));
  const minYHatForEyes = eyeTopY + 0.012 - brimRadius * sinTilt;
  const targetYHat = profile.topY - embedDepth - 0.016;
  const yHat = Math.max(targetYHat, minYHatForEyes);
  const actualEmbed = THREE.MathUtils.clamp(profile.topY - yHat, 0.035, 0.065);
  const sec = profile.getSectionMetrics(Math.min(profile.topY - 0.01, yHat));
  const crownRadius = Math.max(sec.rx, sec.rz);
  const zHat = sec.centerZ - 0.038;
  const frontBrimY = yHat + brimRadius * sinTilt;
  return {
    yHat,
    zHat,
    tiltX: -Math.abs(tiltAbsRad),
    frontBrimY,
    eyeClearance: frontBrimY - eyeTopY,
    embedDepth: actualEmbed,
    crownRadius,
  };
}

function enforceGroundContact(root: THREE.Object3D): number {
  root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(root);
  if (Number.isFinite(box.min.y) && Math.abs(box.min.y) > 1e-6) {
    root.position.y -= box.min.y;
    root.updateMatrixWorld(true);
  }
  return new THREE.Box3().setFromObject(root).min.y;
}

// ----------------------------------------------------------------------------
// Internal Painterly CanvasTextures & Warm Fresnel Rim Material (Zero Outlines)
// ----------------------------------------------------------------------------

function makeRng(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function createCanvas2D(w: number, h: number): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  return ctx ? { canvas, ctx } : null;
}

function finalizeTexture(canvas: HTMLCanvasElement, maxAniso = 4): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = maxAniso;
  tex.needsUpdate = true;
  return tex;
}

function createPainterlyFrogSkin(
  cfg: {
    topHex: string;
    midHex: string;
    bellyHex: string;
    spotHex: string;
    stripeHex: string;
    seed: number;
  },
  maxAniso: number
): THREE.CanvasTexture | null {
  const pair = createCanvas2D(512, 512);
  if (!pair) return null;
  const { canvas, ctx } = pair;

  const vg = ctx.createLinearGradient(0, 0, 0, 512);
  vg.addColorStop(0.0, cfg.topHex);
  vg.addColorStop(0.48, cfg.midHex);
  vg.addColorStop(0.84, cfg.midHex);
  vg.addColorStop(1.0, cfg.bellyHex);
  ctx.fillStyle = vg;
  ctx.fillRect(0, 0, 512, 512);

  const drawBelly = (cx: number) => {
    const bg = ctx.createRadialGradient(cx, 344, 24, cx, 336, 178);
    bg.addColorStop(0.0, cfg.bellyHex);
    bg.addColorStop(0.62, cfg.bellyHex);
    bg.addColorStop(1.0, 'rgba(255,255,255,0)');
    ctx.fillStyle = bg;
    ctx.globalAlpha = 0.9;
    ctx.beginPath();
    ctx.ellipse(cx, 334, 146, 168, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1.0;

    const chinAO = ctx.createRadialGradient(cx, 210, 10, cx, 210, 110);
    chinAO.addColorStop(0.0, 'rgba(12, 26, 16, 0.22)');
    chinAO.addColorStop(1.0, 'rgba(12, 26, 16, 0)');
    ctx.fillStyle = chinAO;
    ctx.beginPath();
    ctx.ellipse(cx, 210, 110, 34, 0, 0, Math.PI * 2);
    ctx.fill();
  };
  drawBelly(0);
  drawBelly(512);

  const spineGrad = ctx.createLinearGradient(220, 0, 292, 0);
  spineGrad.addColorStop(0.0, 'rgba(0,0,0,0)');
  spineGrad.addColorStop(0.5, cfg.stripeHex);
  spineGrad.addColorStop(1.0, 'rgba(0,0,0,0)');
  ctx.fillStyle = spineGrad;
  ctx.fillRect(220, 28, 72, 412);

  const rand = makeRng(cfg.seed);
  ctx.fillStyle = cfg.spotHex;
  for (let i = 0; i < 7; i++) {
    const dx = 34 + rand() * 72;
    const sy = 104 + rand() * 256;
    const rx = 14 + rand() * 20;
    const ry = 10 + rand() * 16;
    const rot = -0.32 + rand() * 0.64;
    ctx.beginPath();
    ctx.ellipse(256 - dx, sy, rx, ry, rot, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(256 + dx, sy, rx, ry, -rot, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.fillStyle = 'rgba(255, 250, 224, 0.16)';
  for (let i = 0; i < 54; i++) {
    ctx.beginPath();
    ctx.arc(96 + rand() * 320, 76 + rand() * 330, 2.0 + rand() * 4.2, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.strokeStyle = 'rgba(255, 252, 230, 0.18)';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(222, 82);
  ctx.quadraticCurveTo(200, 256, 218, 408);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(290, 82);
  ctx.quadraticCurveTo(312, 256, 294, 408);
  ctx.stroke();

  const botAO = ctx.createLinearGradient(0, 424, 0, 512);
  botAO.addColorStop(0, 'rgba(10, 22, 12, 0)');
  botAO.addColorStop(1, 'rgba(10, 22, 12, 0.36)');
  ctx.fillStyle = botAO;
  ctx.fillRect(0, 424, 512, 88);

  return finalizeTexture(canvas, maxAniso);
}

function createCheckerFlagTex(maxAniso: number): THREE.CanvasTexture | null {
  const pair = createCanvas2D(128, 96);
  if (!pair) return null;
  const { canvas, ctx } = pair;
  const cw = 128 / 4;
  const ch = 96 / 3;
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 4; c++) {
      ctx.fillStyle = (r + c) % 2 === 0 ? '#f6f5ec' : '#18201c';
      ctx.fillRect(c * cw, r * ch, cw, ch);
    }
  }
  return finalizeTexture(canvas, maxAniso);
}

function createStylizedMat(
  hex: number,
  opts?: {
    map?: THREE.Texture | null;
    roughness?: number;
    metalness?: number;
    emissive?: number;
    emissiveIntensity?: number;
    doubleSide?: boolean;
    transparent?: boolean;
    opacity?: number;
    rim?: boolean;
    rimColor?: number;
    rimStrength?: number;
    rimPower?: number;
  }
): THREE.MeshStandardMaterial {
  const o = opts ?? {};
  const mat = new THREE.MeshStandardMaterial({
    color: o.map ? 0xffffff : hex,
    map: o.map ?? null,
    roughness: o.roughness ?? 0.62,
    metalness: o.metalness ?? 0.04,
    emissive: o.emissive ?? 0x000000,
    emissiveIntensity: o.emissiveIntensity ?? 0,
    side: o.doubleSide ? THREE.DoubleSide : THREE.FrontSide,
    transparent: Boolean(o.transparent),
    opacity: o.opacity ?? 1.0,
  });

  if (o.rim !== false && !o.transparent) {
    const rimHex = o.rimColor ?? 0xffeec0;
    const strength = o.rimStrength ?? 0.25;
    const power = o.rimPower ?? 3.0;
    const rimCol = new THREE.Color(rimHex);
    mat.customProgramCacheKey = () => `frog-npc-rim-v6-${rimHex}-${strength.toFixed(2)}-${power.toFixed(1)}`;
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uRimColor = { value: rimCol };
      shader.uniforms.uRimStrength = { value: strength };
      shader.uniforms.uRimPower = { value: power };
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
           uniform vec3 uRimColor;
           uniform float uRimStrength;
           uniform float uRimPower;`
        )
        .replace(
          '#include <dithering_fragment>',
          `vec3 rimN = normalize(normal);
           vec3 rimV = normalize(vViewPosition);
           float rimF = pow(1.0 - clamp(abs(dot(rimN, rimV)), 0.0, 1.0), uRimPower);
           gl_FragColor.rgb += uRimColor * rimF * uRimStrength;
           #include <dithering_fragment>`
        );
    };
  }
  return mat;
}

// ----------------------------------------------------------------------------
// Limb, Eye & Detail Helpers
// ----------------------------------------------------------------------------

function buildHindLeg(
  parent: THREE.Object3D,
  profile: FrogBodyProfile,
  side: -1 | 1,
  skinMat: THREE.Material,
  c: {
    hipY: number;
    hipTheta: number;
    hipSink: number;
    kneeLift: number;
    kneeOut: number;
    kneeFwd: number;
    ankleY: number;
    ankleFwd: number;
    ankleOut: number;
    thighR: number;
    kneeR: number;
    calfR: number;
    footScale: number;
    footYaw: number;
  }
): void {
  const hipAnchor = profile.sampleAtYAngle(c.hipY, side * c.hipTheta, THREE.MathUtils.clamp(c.hipSink, -0.095, -0.055));
  const g = new THREE.Group();
  g.position.copy(hipAnchor);

  const p0 = new THREE.Vector3(0, 0, 0);
  const p1 = new THREE.Vector3(side * (c.kneeOut * 0.72), c.kneeLift * 0.58, c.kneeFwd * 0.52);
  const p2 = new THREE.Vector3(side * c.kneeOut, c.kneeLift, c.kneeFwd);
  const p3 = new THREE.Vector3(
    side * (c.ankleOut * 1.04),
    (c.ankleY - hipAnchor.y) * 0.45 + c.kneeLift * 0.30,
    (c.kneeFwd + c.ankleFwd) * 0.46
  );
  const p4 = new THREE.Vector3(side * c.ankleOut, c.ankleY - hipAnchor.y, c.ankleFwd);

  const limb = new THREE.Mesh(
    createContinuousLimbGeo(
      [p0, p1, p2, p3, p4],
      (u) => {
        if (u < 0.46) return THREE.MathUtils.lerp(c.thighR * 0.94, c.thighR * 1.12, Math.sin((u / 0.46) * Math.PI * 0.78));
        if (u < 0.62) return THREE.MathUtils.lerp(c.thighR * 1.02, c.kneeR, (u - 0.46) / 0.16);
        return THREE.MathUtils.lerp(c.kneeR, c.calfR, Math.pow((u - 0.62) / 0.38, 0.85));
      },
      24,
      12,
      (u) => (u < 0.52 ? 1.12 : 1.0),
      -hipAnchor.y + 0.003
    ),
    skinMat
  );
  limb.castShadow = true;
  limb.receiveShadow = true;
  g.add(limb);

  const paw = new THREE.Mesh(createUnifiedWebbedPawGeo(c.footScale), skinMat);
  paw.position.set(p4.x + side * 0.02 * c.footScale, -hipAnchor.y, p4.z + 0.06 * c.footScale);
  paw.rotation.y = side * c.footYaw;
  paw.castShadow = true;
  paw.receiveShadow = true;
  g.add(paw);

  parent.add(g);
}

function buildFrontArm(
  parent: THREE.Object3D,
  profile: FrogBodyProfile,
  side: -1 | 1,
  skinMat: THREE.Material,
  c: {
    shoulderY: number;
    shoulderTheta: number;
    shoulderSink: number;
    elbowOut: number;
    elbowDrop: number;
    elbowFwd: number;
    handY: number;
    handOut: number;
    handFwd: number;
    upperR: number;
    wristR: number;
    handScale: number;
    handYaw: number;
  }
): void {
  const shAnchor = profile.sampleAtYAngle(
    c.shoulderY,
    side * c.shoulderTheta,
    THREE.MathUtils.clamp(c.shoulderSink, -0.095, -0.055)
  );
  const g = new THREE.Group();
  g.position.copy(shAnchor);

  const p0 = new THREE.Vector3(0, 0, 0);
  const p1 = new THREE.Vector3(side * c.elbowOut, -c.elbowDrop, c.elbowFwd);
  const p2 = new THREE.Vector3(side * c.handOut, c.handY - shAnchor.y, c.handFwd);

  const arm = new THREE.Mesh(
    createContinuousLimbGeo(
      [p0, p1, p2],
      (u) => THREE.MathUtils.lerp(c.upperR, c.wristR, u) * (1 + 0.08 * Math.sin(u * Math.PI)),
      16,
      10,
      undefined,
      -shAnchor.y + 0.003
    ),
    skinMat
  );
  arm.castShadow = true;
  arm.receiveShadow = true;
  g.add(arm);

  const paw = new THREE.Mesh(createUnifiedWebbedPawGeo(c.handScale), skinMat);
  paw.position.set(p2.x, -shAnchor.y, p2.z + 0.03 * c.handScale);
  paw.rotation.y = side * c.handYaw;
  paw.castShadow = true;
  paw.receiveShadow = true;
  g.add(paw);

  parent.add(g);
}

function addCuteEyes(
  parent: THREE.Object3D,
  profile: FrogBodyProfile,
  skinMat: THREE.Material,
  irisHex: number,
  cfg: {
    y: number;
    theta: number;
    radius: number;
    clearance?: number;
    lidCover?: number;
    lidTilt?: number;
    browMat?: THREE.Material | null;
  }
): { eyeGroups: THREE.Group[]; eyeTopY: number; pupilFrontZ: number } {
  const { y, theta, radius } = cfg;
  const clearance = THREE.MathUtils.clamp(cfg.clearance ?? 0.018, 0.014, 0.030);
  const lidCover = cfg.lidCover ?? 0;
  const lidTilt = cfg.lidTilt ?? 0;
  const browMat = cfg.browMat ?? null;

  const scleraMat = new THREE.MeshStandardMaterial({ color: 0xfdfaf2, roughness: 0.22, metalness: 0.02 });
  const irisMat = new THREE.MeshStandardMaterial({
    color: irisHex,
    emissive: irisHex,
    emissiveIntensity: 0.14,
    roughness: 0.20,
    metalness: 0.04,
  });
  const pupilMat = new THREE.MeshStandardMaterial({ color: 0x151a22, roughness: 0.06, metalness: 0.06 });
  const glintMat = new THREE.MeshBasicMaterial({ color: 0xffffff });

  const eyeGroups: THREE.Group[] = [];
  let maxPupilFrontZ = -Infinity;

  for (const side of [-1, 1] as const) {
    const p = profile.sampleAtYAngle(y, side * theta, clearance);
    const g = new THREE.Group();
    g.position.copy(p);
    g.rotation.y = side * theta * 0.28;

    const socket = new THREE.Mesh(new THREE.SphereGeometry(radius * 1.15, 14, 10), skinMat);
    socket.scale.set(1.06, 1.02, 0.90);
    socket.position.set(0, 0.008, -radius * 0.22);
    socket.castShadow = true;
    g.add(socket);

    const blinkGroup = new THREE.Group();
    g.add(blinkGroup);

    const sclera = new THREE.Mesh(new THREE.SphereGeometry(radius * 0.92, 14, 10), scleraMat);
    sclera.position.set(0, 0, radius * 0.08);
    blinkGroup.add(sclera);

    const iris = new THREE.Mesh(new THREE.SphereGeometry(radius * 0.76, 12, 10), irisMat);
    iris.scale.set(0.96, 0.92, 0.46);
    iris.position.set(0, -radius * 0.13, radius * 0.56);
    blinkGroup.add(iris);

    const pupil = new THREE.Mesh(new THREE.SphereGeometry(radius * 0.73, 14, 10), pupilMat);
    pupil.scale.set(0.98, 1.03, 0.52);
    pupil.position.set(0, radius * 0.02, radius * 0.62);
    blinkGroup.add(pupil);

    const glintBig = new THREE.Mesh(new THREE.SphereGeometry(radius * 0.24, 8, 6), glintMat);
    glintBig.scale.set(1.08, 1.14, 0.45);
    glintBig.position.set(-radius * 0.23, radius * 0.24, radius * 0.95);
    blinkGroup.add(glintBig);

    const glintTiny = new THREE.Mesh(new THREE.SphereGeometry(radius * 0.11, 6, 5), glintMat);
    glintTiny.scale.set(1.0, 1.0, 0.45);
    glintTiny.position.set(radius * 0.22, -radius * 0.19, radius * 0.93);
    blinkGroup.add(glintTiny);

    if (lidCover > 0) {
      const lidPhi = Math.PI * THREE.MathUtils.clamp(lidCover, 0.20, 0.48);
      const lid = new THREE.Mesh(new THREE.SphereGeometry(radius * 1.17, 14, 10, 0, Math.PI * 2, 0, lidPhi), skinMat);
      lid.position.set(0, 0.014, radius * 0.10);
      lid.rotation.set(0.16, 0, side * lidTilt);
      g.add(lid);
    }

    if (browMat) {
      const brow = new THREE.Mesh(new THREE.BoxGeometry(radius * 1.72, radius * 0.44, radius * 0.58), browMat);
      brow.position.set(-side * 0.018, radius * 0.96, radius * 0.54);
      brow.rotation.z = side * -0.18;
      brow.rotation.y = side * -0.08;
      brow.castShadow = true;
      g.add(brow);
    }

    parent.add(g);
    eyeGroups.push(blinkGroup);

    const localFront = new THREE.Vector3(0, 0, radius * 1.06).applyEuler(g.rotation).add(p);
    maxPupilFrontZ = Math.max(maxPupilFrontZ, localFront.z);
  }

  return { eyeGroups, eyeTopY: y + 1.16 * radius, pupilFrontZ: maxPupilFrontZ };
}

function addFlushSmile(
  parent: THREE.Object3D,
  profile: FrogBodyProfile,
  y: number,
  halfAngle: number,
  dipY: number,
  thickness: number,
  colorHex: number
): void {
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i <= 10; i++) {
    const u = (i / 10) * 2 - 1;
    pts.push(profile.sampleAtYAngle(y - (1 - u * u) * dipY, u * halfAngle, 0.016));
  }
  parent.add(
    new THREE.Mesh(
      new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 16, thickness, 6, false),
      createStylizedMat(colorHex, { roughness: 0.78, rim: false })
    )
  );
}

function addFlushNostrils(
  parent: THREE.Object3D,
  profile: FrogBodyProfile,
  y: number,
  theta: number,
  radius: number,
  colorHex: number
): void {
  const mat = createStylizedMat(colorHex, { roughness: 0.85, rim: false });
  for (const side of [-1, 1] as const) {
    const dot = new THREE.Mesh(new THREE.SphereGeometry(radius, 8, 6), mat);
    dot.scale.set(1.2, 0.85, 0.7);
    dot.position.copy(profile.sampleAtYAngle(y, side * theta, 0.016));
    parent.add(dot);
  }
}

function disposeObject3D(root: THREE.Object3D): void {
  const geos = new Set<THREE.BufferGeometry>();
  const mats = new Set<THREE.Material>();
  const texs = new Set<THREE.Texture>();
  root.traverse((obj) => {
    const m = obj as THREE.Mesh;
    if (m.geometry && !geos.has(m.geometry)) {
      geos.add(m.geometry);
      m.geometry.dispose();
    }
    const list = Array.isArray(m.material) ? m.material : m.material ? [m.material] : [];
    for (const mat of list) {
      if (!mats.has(mat)) {
        mats.add(mat);
        const std = mat as THREE.MeshStandardMaterial;
        for (const tex of [std.map, std.normalMap, std.roughnessMap, std.metalnessMap, std.emissiveMap, std.aoMap]) {
          if (tex && !texs.has(tex)) {
            texs.add(tex);
            tex.dispose();
          }
        }
        mat.dispose();
      }
    }
  });
}

// ----------------------------------------------------------------------------
// Pure Animation Helpers
// ----------------------------------------------------------------------------

function smoothstep(e0: number, e1: number, x: number): number {
  const t = THREE.MathUtils.clamp((x - e0) / Math.max(1e-6, e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
}

function windowEnv(u: number, start: number, end: number, ramp = 0.16): number {
  if (u <= start || u >= end) return 0;
  const r = Math.min(ramp, (end - start) * 0.45);
  return smoothstep(start, start + r, u) * (1 - smoothstep(end - r, end, u));
}

function evaluateBlink(t: number, phaseOffset: number): number {
  const period = 4.2;
  const u = (((t + phaseOffset) % period) + period) % period;
  const b1 = Math.exp(-Math.pow((u - 0.18) / 0.055, 2));
  const cyc = Math.floor((t + phaseOffset) / period);
  const b2 = cyc % 2 === 0 ? Math.exp(-Math.pow((u - 0.40) / 0.052, 2)) : 0;
  return 1 - THREE.MathUtils.clamp(Math.max(b1, b2), 0, 1) * 0.88;
}

const DEFAULT_NPC_META: Record<NpcType, { name: string; dialogue: string[] }> = {
  sage: {
    name: 'Qoca Müdrik',
    dialogue: [
      'Meşənin son qığılcımı yalnız üç ürək birgə sıçrayanda oyanır.',
      'Orta dostun fənərini qaranlıq mağaralarda söndürməyin!',
    ],
  },
  racer: {
    name: 'Yarışçı',
    dialogue: [
      'Hazırsınız? Z-ayaqları sıxın və finiş bayrağına qədər yarışaq!',
      'Ən sürətli tullanış üçün enişdə ritmi tutun!',
    ],
  },
  explorer: {
    name: 'Kəşfiyyatçı',
    dialogue: [
      'Xəritəyə görə irəlidə qədim mamırlı körpü və gizli giləmeyvələr var.',
      'Çantamı yığdım — gedək meşənin dərinliyini kəşf edək!',
    ],
  },
  mushroom: {
    name: 'Yuxulu Göbələkçi',
    dialogue: [
      'Zzz... bənövşəyi sporlar gecələr yolu işıqlandırır...',
      'Bir az dincəlsəniz, papağımdan isti parıltı paylaşaram.',
    ],
  },
};

// ============================================================================
// NpcFrog — Individual Character Instance with 2 Bespoke Animations
// ============================================================================

export class NpcFrog {
  public readonly type: NpcType;
  public readonly name: string;
  public readonly dialogue: string[];
  public readonly interactRadius: number;
  public readonly group = new THREE.Group();
  public readonly bodyPivot = new THREE.Group();
  public readonly metrics: NpcMetrics;

  private readonly eyeGroups: THREE.Group[];
  private readonly propPivot?: THREE.Object3D;
  private readonly orbMesh?: THREE.Mesh;
  private readonly orbMat?: THREE.MeshStandardMaterial;
  private readonly tailPivots?: THREE.Object3D[];
  private readonly capPivot?: THREE.Group;
  private readonly spotMat?: THREE.MeshStandardMaterial;

  private readonly restPropPos?: THREE.Vector3;
  private readonly restPropRot?: THREE.Euler;
  private readonly restCapPos?: THREE.Vector3;
  private readonly restCapRot?: THREE.Euler;
  private readonly restOrbY?: number;
  private readonly restTailRotX?: number[];

  private animVariant: NpcAnimVariant;
  private phaseOffset: number;
  private elapsed = 0;
  private baseYaw: number;

  constructor(config: NpcSpawnConfig) {
    this.type = config.type;
    const defaults = DEFAULT_NPC_META[config.type];
    this.name = config.name ?? defaults.name;
    this.dialogue = config.dialogue ?? defaults.dialogue.slice();
    this.interactRadius = config.interactRadius ?? 3.2;
    this.animVariant = config.initialAnim ?? 'auto';
    this.phaseOffset = config.phaseOffset ?? 0;
    this.baseYaw = config.rotationY ?? 0;

    this.group.name = `NpcFrogV6_${this.type}`;
    this.group.add(this.bodyPivot);

    const maxAniso = config.maxAnisotropy ?? 4;

    if (config.type === 'sage') {
      const built = this.buildSage(maxAniso);
      this.eyeGroups = built.eyeGroups;
      this.propPivot = built.propPivot;
      this.orbMesh = built.orbMesh;
      this.orbMat = built.orbMat;
      this.capPivot = built.capPivot;
      this.metrics = built.metrics;
    } else if (config.type === 'racer') {
      const built = this.buildRacer(maxAniso);
      this.eyeGroups = built.eyeGroups;
      this.propPivot = built.propPivot;
      this.tailPivots = built.tailPivots;
      this.metrics = built.metrics;
    } else if (config.type === 'explorer') {
      const built = this.buildExplorer(maxAniso);
      this.eyeGroups = built.eyeGroups;
      this.propPivot = built.propPivot;
      this.metrics = built.metrics;
    } else {
      const built = this.buildMushroom(maxAniso);
      this.eyeGroups = built.eyeGroups;
      this.capPivot = built.capPivot;
      this.spotMat = built.spotMat;
      this.metrics = built.metrics;
    }

    // Cache rest transforms so animations never drift
    this.restPropPos = this.propPivot?.position.clone();
    this.restPropRot = this.propPivot?.rotation.clone();
    this.restCapPos = this.capPivot?.position.clone();
    this.restCapRot = this.capPivot?.rotation.clone();
    this.restOrbY = this.orbMesh?.position.y;
    this.restTailRotX = this.tailPivots?.map((tp) => tp.rotation.x);

    if (config.position) {
      if (Array.isArray(config.position)) {
        this.group.position.set(config.position[0], config.position[1], config.position[2]);
      } else {
        this.group.position.copy(config.position);
      }
    }
    this.group.rotation.y = this.baseYaw;
  }

  private buildSage(maxAniso: number) {
    const P = new FrogBodyProfile(
      [
        { y: 0.00, rx: 0.36, rzFront: 0.34, rzBack: 0.38, centerZ: -0.02 },
        { y: 0.20, rx: 0.66, rzFront: 0.56, rzBack: 0.68, centerZ: -0.06 },
        { y: 0.50, rx: 0.71, rzFront: 0.58, rzBack: 0.72, centerZ: -0.08 },
        { y: 0.80, rx: 0.56, rzFront: 0.52, rzBack: 0.54, centerZ: 0.02 },
        { y: 1.00, rx: 0.40, rzFront: 0.39, rzBack: 0.36, centerZ: 0.08 },
        { y: 1.12, rx: 0.01, rzFront: 0.01, rzBack: 0.01, centerZ: 0.06 },
      ],
      0.044
    );

    const skinTex = createPainterlyFrogSkin(
      {
        topHex: '#467d4c',
        midHex: '#599660',
        bellyHex: '#d2e2cc',
        spotHex: 'rgba(26, 62, 34, 0.34)',
        stripeHex: 'rgba(20, 48, 26, 0.40)',
        seed: 401,
      },
      maxAniso
    );
    const skinMat = createStylizedMat(0x528d58, { map: skinTex, roughness: 0.66 });
    const limbMat = createStylizedMat(0x4a8250, { roughness: 0.66 });
    const whiteHairMat = createStylizedMat(0xe8eae2, { roughness: 0.84, rimStrength: 0.18 });

    const body = new THREE.Mesh(P.createGeometry(28, 17), skinMat);
    body.castShadow = true;
    body.receiveShadow = true;
    this.bodyPivot.add(body);

    const eyes = addCuteEyes(this.bodyPivot, P, limbMat, 0xe8bf52, {
      y: 0.86,
      theta: 0.52,
      radius: 0.128,
      clearance: 0.018,
      browMat: whiteHairMat,
    });

    const beardRoot = P.sampleAtYAngle(0.68, 0, 0.022);
    const beard = new THREE.Group();
    beard.position.copy(beardRoot);
    const bMain = new THREE.Mesh(new THREE.SphereGeometry(0.28, 14, 12), whiteHairMat);
    bMain.scale.set(0.95, 1.18, 0.62);
    bMain.position.set(0, -0.18, 0.06);
    bMain.castShadow = true;
    beard.add(bMain);
    for (const side of [-1, 1] as const) {
      const cheek = new THREE.Mesh(new THREE.SphereGeometry(0.145, 10, 8), whiteHairMat);
      cheek.position.set(side * 0.17, -0.05, 0.02);
      beard.add(cheek);
    }
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.28, 10), whiteHairMat);
    tip.rotation.x = Math.PI;
    tip.position.set(0, -0.44, 0.05);
    beard.add(tip);
    this.bodyPivot.add(beard);

    for (const side of [-1, 1] as const) {
      buildHindLeg(this.bodyPivot, P, side, limbMat, {
        hipY: 0.24,
        hipTheta: 2.02,
        hipSink: -0.080,
        kneeLift: 0.09,
        kneeOut: 0.12,
        kneeFwd: 0.21,
        ankleY: 0.046,
        ankleFwd: 0.03,
        ankleOut: 0.11,
        thighR: 0.138,
        kneeR: 0.096,
        calfR: 0.064,
        footScale: 1.04,
        footYaw: 0.40,
      });
      buildFrontArm(this.bodyPivot, P, side, limbMat, {
        shoulderY: 0.38,
        shoulderTheta: 0.76,
        shoulderSink: -0.065,
        elbowOut: 0.075,
        elbowDrop: 0.12,
        elbowFwd: 0.06,
        handY: 0.044,
        handOut: 0.03,
        handFwd: 0.12,
        upperR: 0.078,
        wristR: 0.056,
        handScale: 0.82,
        handYaw: 0.16,
      });
    }

    const hatSol = solveHatSeat(P, eyes.eyeTopY, 0.52, 0.20, 0.054);
    const hatMat = createStylizedMat(0x366931, { roughness: 0.70 });
    const capPivot = new THREE.Group();
    capPivot.position.set(0, hatSol.yHat, hatSol.zHat);
    capPivot.rotation.x = hatSol.tiltX;
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.52, 0.08, 18), hatMat);
    brim.position.y = 0.01;
    brim.castShadow = true;
    capPivot.add(brim);
    const wizCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0.04, 0),
      new THREE.Vector3(0.02, 0.42, -0.04),
      new THREE.Vector3(0.14, 0.76, -0.14),
      new THREE.Vector3(0.32, 0.94, -0.22),
    ]);
    const cone = new THREE.Mesh(
      createContinuousLimbGeo(wizCurve.getPoints(8), (u) => THREE.MathUtils.lerp(0.30, 0.018, Math.pow(u, 0.9)), 16, 12),
      hatMat
    );
    cone.castShadow = true;
    capPivot.add(cone);
    const goldBand = new THREE.Mesh(
      new THREE.TorusGeometry(0.305, 0.030, 8, 20),
      createStylizedMat(0xd9a834, { roughness: 0.34, metalness: 0.55 })
    );
    goldBand.rotation.x = Math.PI / 2;
    goldBand.position.y = 0.06;
    capPivot.add(goldBand);
    this.bodyPivot.add(capPivot);

    const propPivot = new THREE.Group();
    propPivot.position.set(0.68, 0.02, 0.24);
    propPivot.rotation.z = -0.09;
    const shaft = new THREE.Mesh(
      new THREE.CylinderGeometry(0.036, 0.044, 1.82, 8),
      createStylizedMat(0x6e4422, { roughness: 0.80 })
    );
    shaft.position.y = 0.91;
    shaft.castShadow = true;
    propPivot.add(shaft);
    const orbMat = createStylizedMat(0xffe88c, {
      emissive: 0xffb838,
      emissiveIntensity: 1.05,
      roughness: 0.22,
      rim: false,
    });
    const orbMesh = new THREE.Mesh(new THREE.OctahedronGeometry(0.16, 0), orbMat);
    orbMesh.position.y = 1.90;
    propPivot.add(orbMesh);
    this.bodyPivot.add(propPivot);

    const groundMinY = enforceGroundContact(this.bodyPivot);
    return {
      eyeGroups: eyes.eyeGroups,
      propPivot,
      orbMesh,
      orbMat,
      capPivot,
      metrics: { type: 'sage' as NpcType, groundMinY, eyeTopY: eyes.eyeTopY, hatSolution: hatSol },
    };
  }

  private buildRacer(maxAniso: number) {
    const P = new FrogBodyProfile(
      [
        { y: 0.00, rx: 0.24, rzFront: 0.22, rzBack: 0.24, centerZ: -0.02 },
        { y: 0.24, rx: 0.42, rzFront: 0.44, rzBack: 0.46, centerZ: -0.06 },
        { y: 0.56, rx: 0.44, rzFront: 0.44, rzBack: 0.38, centerZ: 0.04 },
        { y: 0.86, rx: 0.36, rzFront: 0.38, rzBack: 0.30, centerZ: 0.14 },
        { y: 1.04, rx: 0.26, rzFront: 0.28, rzBack: 0.22, centerZ: 0.18 },
        { y: 1.12, rx: 0.01, rzFront: 0.01, rzBack: 0.01, centerZ: 0.16 },
      ],
      0.032
    );

    const skinTex = createPainterlyFrogSkin(
      {
        topHex: '#4b9b2e',
        midHex: '#63b83d',
        bellyHex: '#dff0a0',
        spotHex: 'rgba(26, 74, 18, 0.38)',
        stripeHex: 'rgba(20, 62, 14, 0.42)',
        seed: 502,
      },
      maxAniso
    );
    const skinMat = createStylizedMat(0x5eb23a, { map: skinTex, roughness: 0.56 });
    const limbMat = createStylizedMat(0x52a032, { roughness: 0.58 });

    const body = new THREE.Mesh(P.createGeometry(26, 16), skinMat);
    body.castShadow = true;
    body.receiveShadow = true;
    this.bodyPivot.add(body);

    const eyes = addCuteEyes(this.bodyPivot, P, limbMat, 0xffd23f, {
      y: 0.90,
      theta: 0.56,
      radius: 0.122,
      clearance: 0.018,
      lidCover: 0.24,
      lidTilt: -0.22,
    });
    addFlushSmile(this.bodyPivot, P, 0.72, 0.50, 0.050, 0.013, 0x1e4016);
    addFlushNostrils(this.bodyPivot, P, 0.84, 0.16, 0.012, 0x1e4016);

    const bandMat = createStylizedMat(0xd63428, { roughness: 0.54 });
    const bandPts: THREE.Vector3[] = [];
    for (let i = 0; i < 24; i++) {
      const th = (i / 24) * Math.PI * 2;
      bandPts.push(P.sampleAtYAngle(0.99 + 0.028 * Math.cos(th), th, 0.020));
    }
    this.bodyPivot.add(
      new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(bandPts, true), 30, 0.032, 8, true), bandMat)
    );
    const knotPos = P.sampleAtYAngle(0.97, Math.PI, 0.026);
    const tailPivots: THREE.Object3D[] = [];
    for (const s of [-1, 1] as const) {
      const tp = new THREE.Group();
      tp.position.set(knotPos.x + s * 0.04, knotPos.y, knotPos.z);
      tp.rotation.set(0.55 + s * 0.12, 0, s * 0.24);
      const tMesh = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.36, 0.018), bandMat);
      tMesh.position.set(0, -0.14, -0.10);
      tp.add(tMesh);
      this.bodyPivot.add(tp);
      tailPivots.push(tp);
    }

    for (const side of [-1, 1] as const) {
      buildHindLeg(this.bodyPivot, P, side, limbMat, {
        hipY: 0.30,
        hipTheta: 2.06,
        hipSink: -0.074,
        kneeLift: 0.19,
        kneeOut: 0.15,
        kneeFwd: 0.27,
        ankleY: 0.046,
        ankleFwd: 0.02,
        ankleOut: 0.11,
        thighR: 0.118,
        kneeR: 0.084,
        calfR: 0.054,
        footScale: 1.04,
        footYaw: 0.24,
      });
      buildFrontArm(this.bodyPivot, P, side, limbMat, {
        shoulderY: 0.52,
        shoulderTheta: 0.80,
        shoulderSink: -0.058,
        elbowOut: 0.07,
        elbowDrop: 0.16,
        elbowFwd: 0.09,
        handY: 0.044,
        handOut: 0.03,
        handFwd: 0.18,
        upperR: 0.060,
        wristR: 0.044,
        handScale: 0.72,
        handYaw: 0.14,
      });
    }

    const propPivot = new THREE.Group();
    propPivot.position.set(0.46, 0.02, 0.22);
    propPivot.rotation.z = -0.18;
    const fPole = new THREE.Mesh(
      new THREE.CylinderGeometry(0.024, 0.028, 1.48, 8),
      createStylizedMat(0x7d532b, { roughness: 0.78 })
    );
    fPole.position.y = 0.74;
    propPivot.add(fPole);
    const cloth = new THREE.Mesh(
      new THREE.PlaneGeometry(0.56, 0.38, 6, 4),
      createStylizedMat(0xffffff, { map: createCheckerFlagTex(maxAniso), doubleSide: true, roughness: 0.65 })
    );
    const cp = cloth.geometry.attributes.position;
    for (let i = 0; i < cp.count; i++) cp.setZ(i, Math.sin(cp.getX(i) * 8) * 0.035);
    cloth.geometry.computeVertexNormals();
    cloth.position.set(0.28, 1.28, 0);
    propPivot.add(cloth);
    this.bodyPivot.add(propPivot);

    const groundMinY = enforceGroundContact(this.bodyPivot);
    return {
      eyeGroups: eyes.eyeGroups,
      propPivot,
      tailPivots,
      metrics: { type: 'racer' as NpcType, groundMinY, eyeTopY: eyes.eyeTopY },
    };
  }

  private buildExplorer(maxAniso: number) {
    const P = new FrogBodyProfile(
      [
        { y: 0.00, rx: 0.30, rzFront: 0.28, rzBack: 0.30, centerZ: -0.02 },
        { y: 0.20, rx: 0.54, rzFront: 0.48, rzBack: 0.52, centerZ: -0.04 },
        { y: 0.50, rx: 0.56, rzFront: 0.50, rzBack: 0.48, centerZ: 0.00 },
        { y: 0.80, rx: 0.46, rzFront: 0.44, rzBack: 0.38, centerZ: 0.04 },
        { y: 0.96, rx: 0.34, rzFront: 0.33, rzBack: 0.28, centerZ: 0.05 },
        { y: 1.04, rx: 0.01, rzFront: 0.01, rzBack: 0.01, centerZ: 0.04 },
      ],
      0.030
    );

    const skinTex = createPainterlyFrogSkin(
      {
        topHex: '#4f7c34',
        midHex: '#669644',
        bellyHex: '#dfd8a4',
        spotHex: 'rgba(42, 62, 20, 0.34)',
        stripeHex: 'rgba(34, 52, 16, 0.38)',
        seed: 603,
      },
      maxAniso
    );
    const skinMat = createStylizedMat(0x608f40, { map: skinTex, roughness: 0.62 });
    const limbMat = createStylizedMat(0x558038, { roughness: 0.64 });

    const body = new THREE.Mesh(P.createGeometry(26, 16), skinMat);
    body.castShadow = true;
    body.receiveShadow = true;
    this.bodyPivot.add(body);

    const eyes = addCuteEyes(this.bodyPivot, P, limbMat, 0xffcc42, {
      y: 0.78,
      theta: 0.54,
      radius: 0.120,
      clearance: 0.018,
    });
    addFlushSmile(this.bodyPivot, P, 0.62, 0.46, 0.048, 0.013, 0x264018);
    addFlushNostrils(this.bodyPivot, P, 0.72, 0.16, 0.013, 0x264018);

    const leatherMat = createStylizedMat(0x664022, { roughness: 0.78 });
    for (const side of [-1, 1] as const) {
      const strapPts: THREE.Vector3[] = [];
      for (let i = 0; i <= 10; i++) {
        const u = i / 10;
        const y = 0.28 + u * 0.40;
        const th = side * THREE.MathUtils.lerp(0.65, 2.55, u);
        strapPts.push(P.sampleAtYAngle(y, th, 0.022));
      }
      this.bodyPivot.add(
        new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(strapPts), 14, 0.024, 6, false), leatherMat)
      );
    }

    const packRoot = P.sampleAtYAngle(0.46, Math.PI, 0.026);
    const propPivot = new THREE.Group();
    propPivot.position.copy(packRoot);
    const packMat = createStylizedMat(0x8a5b32, { roughness: 0.78 });
    const packBody = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.56, 0.34), packMat);
    packBody.position.set(0, 0.06, -0.17);
    packBody.castShadow = true;
    propPivot.add(packBody);
    const packFlap = new THREE.Mesh(new THREE.BoxGeometry(0.60, 0.14, 0.36), leatherMat);
    packFlap.position.set(0, 0.30, -0.17);
    propPivot.add(packFlap);
    const roll = new THREE.Mesh(
      new THREE.CylinderGeometry(0.115, 0.115, 0.68, 12),
      createStylizedMat(0xb84632, { roughness: 0.74 })
    );
    roll.rotation.z = Math.PI / 2;
    roll.position.set(0, 0.44, -0.15);
    propPivot.add(roll);
    const canteen = new THREE.Mesh(
      new THREE.SphereGeometry(0.125, 10, 8),
      createStylizedMat(0xb88c34, { roughness: 0.36, metalness: 0.55 })
    );
    canteen.scale.set(0.65, 1.0, 1.0);
    canteen.position.set(0.35, -0.02, -0.16);
    propPivot.add(canteen);
    this.bodyPivot.add(propPivot);

    for (const side of [-1, 1] as const) {
      buildHindLeg(this.bodyPivot, P, side, limbMat, {
        hipY: 0.24,
        hipTheta: 2.00,
        hipSink: -0.078,
        kneeLift: 0.09,
        kneeOut: 0.12,
        kneeFwd: 0.20,
        ankleY: 0.046,
        ankleFwd: 0.03,
        ankleOut: 0.10,
        thighR: 0.124,
        kneeR: 0.088,
        calfR: 0.058,
        footScale: 0.96,
        footYaw: 0.36,
      });
      buildFrontArm(this.bodyPivot, P, side, limbMat, {
        shoulderY: 0.42,
        shoulderTheta: 0.78,
        shoulderSink: -0.062,
        elbowOut: 0.07,
        elbowDrop: 0.12,
        elbowFwd: 0.06,
        handY: 0.044,
        handOut: 0.03,
        handFwd: 0.12,
        upperR: 0.072,
        wristR: 0.052,
        handScale: 0.78,
        handYaw: 0.16,
      });
    }

    const hatSol = solveHatSeat(P, eyes.eyeTopY, 0.46, 0.18, 0.052);
    const helm = new THREE.Group();
    helm.position.set(0, hatSol.yHat, hatSol.zHat);
    helm.rotation.x = hatSol.tiltX;
    const pithMat = createStylizedMat(0xd4b678, { roughness: 0.72 });
    const hBrim = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.46, 0.055, 18), pithMat);
    hBrim.scale.set(1.0, 1.0, 1.14);
    helm.add(hBrim);
    const hDome = new THREE.Mesh(new THREE.SphereGeometry(0.35, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.54), pithMat);
    hDome.scale.set(1.02, 0.78, 1.08);
    hDome.position.y = 0.01;
    helm.add(hDome);
    const hBand = new THREE.Mesh(new THREE.TorusGeometry(0.345, 0.025, 8, 20), leatherMat);
    hBand.rotation.x = Math.PI / 2;
    hBand.position.y = 0.045;
    helm.add(hBand);
    this.bodyPivot.add(helm);

    const gogZ = eyes.pupilFrontZ + 0.040;
    const brassMat = createStylizedMat(0xb8862e, { roughness: 0.34, metalness: 0.58 });
    const lensMat = createStylizedMat(0x52daf2, { transparent: true, opacity: 0.42, roughness: 0.14, rim: false });
    const leftEyePos = P.sampleAtYAngle(0.78, -0.54, 0.018);
    const rightEyePos = P.sampleAtYAngle(0.78, 0.54, 0.018);
    const lensHalfX = (Math.abs(leftEyePos.x) + Math.abs(rightEyePos.x)) * 0.5;
    for (const side of [-1, 1] as const) {
      const lx = side * lensHalfX;
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.112, 0.018, 8, 18), brassMat);
      ring.position.set(lx, 0.78, gogZ);
      this.bodyPivot.add(ring);
      const lens = new THREE.Mesh(new THREE.CircleGeometry(0.100, 14), lensMat);
      lens.position.set(lx, 0.78, gogZ);
      this.bodyPivot.add(lens);
      const strap = new THREE.Mesh(
        createContinuousLimbGeo(
          [
            new THREE.Vector3(lx + side * 0.11, 0.78, gogZ - 0.01),
            new THREE.Vector3(lx + side * 0.14, 0.78, gogZ - 0.22),
            new THREE.Vector3(side * 0.38, 0.76, -0.05),
          ],
          () => 0.013,
          8,
          6
        ),
        leatherMat
      );
      this.bodyPivot.add(strap);
    }
    const gBridge = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.013, lensHalfX * 0.9, 6), brassMat);
    gBridge.rotation.z = Math.PI / 2;
    gBridge.position.set(0, 0.79, gogZ);
    this.bodyPivot.add(gBridge);

    const groundMinY = enforceGroundContact(this.bodyPivot);
    return {
      eyeGroups: eyes.eyeGroups,
      propPivot,
      metrics: {
        type: 'explorer' as NpcType,
        groundMinY,
        eyeTopY: eyes.eyeTopY,
        hatSolution: hatSol,
        glassesClearance: gogZ - eyes.pupilFrontZ,
      },
    };
  }

  private buildMushroom(maxAniso: number) {
    const P = new FrogBodyProfile(
      [
        { y: 0.00, rx: 0.28, rzFront: 0.26, rzBack: 0.28, centerZ: -0.01 },
        { y: 0.16, rx: 0.49, rzFront: 0.45, rzBack: 0.48, centerZ: -0.02 },
        { y: 0.38, rx: 0.52, rzFront: 0.47, rzBack: 0.47, centerZ: -0.01 },
        { y: 0.62, rx: 0.43, rzFront: 0.41, rzBack: 0.37, centerZ: 0.02 },
        { y: 0.78, rx: 0.31, rzFront: 0.30, rzBack: 0.27, centerZ: 0.02 },
        { y: 0.86, rx: 0.01, rzFront: 0.01, rzBack: 0.01, centerZ: 0.01 },
      ],
      0.024
    );

    const skinTex = createPainterlyFrogSkin(
      {
        topHex: '#7e66a8',
        midHex: '#967ec0',
        bellyHex: '#efe2f4',
        spotHex: 'rgba(72, 46, 118, 0.34)',
        stripeHex: 'rgba(58, 36, 98, 0.38)',
        seed: 704,
      },
      maxAniso
    );
    const skinMat = createStylizedMat(0x8e76b8, { map: skinTex, roughness: 0.58 });
    const limbMat = createStylizedMat(0x826aa8, { roughness: 0.60 });

    const body = new THREE.Mesh(P.createGeometry(26, 15), skinMat);
    body.castShadow = true;
    body.receiveShadow = true;
    this.bodyPivot.add(body);

    const eyes = addCuteEyes(this.bodyPivot, P, limbMat, 0xe8baff, {
      y: 0.62,
      theta: 0.56,
      radius: 0.114,
      clearance: 0.018,
      lidCover: 0.42,
      lidTilt: 0.06,
    });
    addFlushSmile(this.bodyPivot, P, 0.47, 0.42, 0.032, 0.012, 0x452d63);
    addFlushNostrils(this.bodyPivot, P, 0.56, 0.16, 0.011, 0x452d63);

    for (const side of [-1, 1] as const) {
      buildHindLeg(this.bodyPivot, P, side, limbMat, {
        hipY: 0.20,
        hipTheta: 2.00,
        hipSink: -0.072,
        kneeLift: 0.07,
        kneeOut: 0.11,
        kneeFwd: 0.17,
        ankleY: 0.044,
        ankleFwd: 0.02,
        ankleOut: 0.09,
        thighR: 0.116,
        kneeR: 0.082,
        calfR: 0.055,
        footScale: 0.90,
        footYaw: 0.42,
      });
      buildFrontArm(this.bodyPivot, P, side, limbMat, {
        shoulderY: 0.32,
        shoulderTheta: 0.78,
        shoulderSink: -0.058,
        elbowOut: 0.06,
        elbowDrop: 0.10,
        elbowFwd: 0.05,
        handY: 0.042,
        handOut: 0.025,
        handFwd: 0.11,
        upperR: 0.068,
        wristR: 0.050,
        handScale: 0.74,
        handYaw: 0.16,
      });
    }

    const hatSol = solveHatSeat(P, eyes.eyeTopY, 0.76, 0.16, 0.056);
    const capPivot = new THREE.Group();
    capPivot.position.set(0, hatSol.yHat, hatSol.zHat);
    capPivot.rotation.x = hatSol.tiltX;
    const capDome = new THREE.Mesh(
      new THREE.SphereGeometry(0.74, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.54),
      createStylizedMat(0x7c3cb8, { roughness: 0.48 })
    );
    capDome.scale.set(1.06, 0.66, 1.06);
    capDome.position.y = -0.02;
    capDome.castShadow = true;
    capPivot.add(capDome);
    const gills = new THREE.Mesh(
      new THREE.CylinderGeometry(0.46, 0.68, 0.08, 18),
      createStylizedMat(0xf0e0f6, { roughness: 0.78 })
    );
    gills.position.y = 0.01;
    capPivot.add(gills);

    const spotMat = createStylizedMat(0xf6dcff, {
      emissive: 0xc270ff,
      emissiveIntensity: 0.38,
      roughness: 0.44,
    });
    [
      [0, 0.45, 0.06, 0.125],
      [0.44, 0.25, 0.30, 0.105],
      [-0.44, 0.25, 0.30, 0.105],
      [0.42, 0.26, -0.32, 0.100],
      [-0.42, 0.26, -0.32, 0.100],
      [0.02, 0.28, -0.54, 0.095],
    ].forEach(([sx, sy, sz, sr]) => {
      const sp = new THREE.Mesh(new THREE.SphereGeometry(sr, 10, 8), spotMat);
      sp.scale.set(1, 0.44, 1);
      sp.position.set(sx, sy, sz);
      capPivot.add(sp);
    });
    this.bodyPivot.add(capPivot);

    const groundMinY = enforceGroundContact(this.bodyPivot);
    return {
      eyeGroups: eyes.eyeGroups,
      capPivot,
      spotMat,
      metrics: { type: 'mushroom' as NpcType, groundMinY, eyeTopY: eyes.eyeTopY, hatSolution: hatSol },
    };
  }

  public setAnimation(variant: NpcAnimVariant): void {
    this.animVariant = variant;
  }

  /** Gently turn toward a target (e.g. approaching player) without snapping. */
  public faceTarget(worldPos: THREE.Vector3, dt: number): void {
    const dx = worldPos.x - this.group.position.x;
    const dz = worldPos.z - this.group.position.z;
    if (dx * dx + dz * dz < 1e-4) return;
    const desired = Math.atan2(dx, dz);
    let diff = desired - this.group.rotation.y;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    this.group.rotation.y += diff * Math.min(1, dt * 4.5);
  }

  /** Return smoothly to initial resting facing direction. */
  public restoreFacing(dt: number): void {
    let diff = this.baseYaw - this.group.rotation.y;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    this.group.rotation.y += diff * Math.min(1, dt * 3.0);
  }

  /** Per-frame update running this NPC's 2 bespoke animations + natural blinking. */
  public update(dt: number): void {
    const safeDt = Math.min(Math.max(dt, 0), 0.05);
    this.elapsed += safeDt;
    const lt = this.elapsed + this.phaseOffset;

    let w1 = 0, u1 = 0, w2 = 0, u2 = 0;
    if (this.animVariant === 'anim1') {
      w1 = 1;
      u1 = (((lt % 4.0) + 4.0) % 4.0) / 4.0;
    } else if (this.animVariant === 'anim2') {
      w2 = 1;
      u2 = (((lt % 4.0) + 4.0) % 4.0) / 4.0;
    } else {
      const cyc = ((lt % 9.2) + 9.2) % 9.2;
      if (cyc >= 0.4 && cyc < 4.4) {
        u1 = (cyc - 0.4) / 4.0;
        w1 = windowEnv(u1, 0, 1, 0.16);
      } else if (cyc >= 5.0 && cyc < 9.0) {
        u2 = (cyc - 5.0) / 4.0;
        w2 = windowEnv(u2, 0, 1, 0.16);
      }
    }

    let bodyY = 0;
    let scaleY = 1 + Math.sin(lt * 2.1) * 0.020;
    let rotX = 0, rotY = 0, rotZ = 0;
    let eyeY = evaluateBlink(lt, 0.7);
    let propRotX = 0, propRotY = 0, propRotZ = 0, propOffY = 0;
    let capLiftY = 0, capTiltZ = 0, glowBoost = 0;
    let tailWave = Math.sin(lt * 3.0) * 0.08;

    if (this.type === 'sage') {
      if (w1 > 0.001) {
        const env = windowEnv(u1, 0, 1, 0.18) * w1;
        const wave = Math.sin(u1 * Math.PI);
        propOffY += 0.14 * wave * env;
        propRotZ += Math.sin(u1 * Math.PI * 2) * 0.12 * env;
        propRotY += u1 * Math.PI * 4 * env;
        glowBoost += 0.85 * wave * env;
        rotZ += Math.sin(u1 * Math.PI * 2) * 0.04 * env;
        scaleY += 0.03 * wave * env;
      }
      if (w2 > 0.001) {
        const env = windowEnv(u2, 0, 1, 0.18) * w2;
        rotX += (0.14 * Math.sin(u2 * Math.PI) + 0.06 * Math.sin(u2 * Math.PI * 2)) * env;
        rotY += Math.sin(u2 * Math.PI * 2) * 0.20 * env;
        capTiltZ += Math.sin(u2 * Math.PI * 2) * 0.08 * env;
        eyeY = Math.min(eyeY, 1 - 0.35 * Math.sin(u2 * Math.PI) * env);
      }
    } else if (this.type === 'racer') {
      if (w1 > 0.001) {
        const env = windowEnv(u1, 0, 1, 0.12) * w1;
        const pulse = Math.abs(Math.sin(u1 * Math.PI * 6));
        bodyY += pulse * 0.14 * env;
        scaleY += (pulse * 0.09 - 0.05) * env;
        rotX += 0.09 * env;
        rotZ += Math.sin(u1 * Math.PI * 6) * 0.07 * env;
        tailWave += Math.sin(u1 * Math.PI * 12) * 0.32 * env;
        propRotZ += Math.sin(u1 * Math.PI * 6) * 0.16 * env;
      }
      if (w2 > 0.001) {
        const env = windowEnv(u2, 0, 1, 0.14) * w2;
        propRotZ += Math.sin(u2 * Math.PI * 6) * 0.36 * env;
        propRotX += Math.cos(u2 * Math.PI * 6) * 0.18 * env;
        propOffY += 0.09 * Math.sin(u2 * Math.PI) * env;
        bodyY += Math.max(0, Math.sin(u2 * Math.PI * 2)) * 0.12 * env;
        rotY += Math.sin(u2 * Math.PI * 2) * 0.18 * env;
        tailWave += Math.sin(u2 * Math.PI * 8) * 0.22 * env;
      }
    } else if (this.type === 'explorer') {
      if (w1 > 0.001) {
        const env = windowEnv(u1, 0, 1, 0.16) * w1;
        const scan = Math.sin(u1 * Math.PI * 2);
        rotY += scan * 0.42 * env;
        rotX += (-0.10 + Math.sin(u1 * Math.PI * 4) * 0.06) * env;
        rotZ += -scan * 0.06 * env;
        propRotZ += scan * 0.08 * env;
      }
      if (w2 > 0.001) {
        const env = windowEnv(u2, 0, 1, 0.14) * w2;
        const hop2 = Math.max(0, Math.sin(u2 * Math.PI * 4));
        bodyY += hop2 * 0.16 * env;
        scaleY += (hop2 * 0.10 - 0.06) * env;
        propOffY += Math.max(0, Math.sin((u2 - 0.06) * Math.PI * 4)) * 0.075 * env;
        propRotX += -0.10 * hop2 * env;
        rotX += 0.05 * hop2 * env;
      }
    } else {
      if (w1 > 0.001) {
        const env = windowEnv(u1, 0, 1, 0.18) * w1;
        const sway = Math.sin(u1 * Math.PI * 2);
        rotZ += sway * 0.12 * env;
        rotX += Math.sin(u1 * Math.PI) * 0.08 * env;
        capTiltZ += sway * 0.10 * env;
        eyeY = Math.min(eyeY, 1 - 0.72 * Math.sin(u1 * Math.PI) * env);
        glowBoost += 0.35 * (0.5 + 0.5 * Math.sin(u1 * Math.PI * 2)) * env;
      }
      if (w2 > 0.001) {
        const env = windowEnv(u2, 0, 1, 0.14) * w2;
        const puff = Math.sin(u2 * Math.PI);
        const wiggle = Math.sin(u2 * Math.PI * 10);
        bodyY += Math.max(0, Math.sin(u2 * Math.PI * 2)) * 0.12 * env;
        scaleY += (0.10 * puff - 0.04) * env;
        capLiftY += 0.085 * puff * env;
        capTiltZ += wiggle * 0.11 * puff * env;
        rotY += wiggle * 0.10 * puff * env;
        glowBoost += 1.05 * puff * env;
      }
    }

    const inv = 1 / Math.sqrt(THREE.MathUtils.clamp(scaleY, 0.78, 1.24));
    this.bodyPivot.position.y = Math.max(0, bodyY);
    this.bodyPivot.scale.set(inv, scaleY, inv);
    this.bodyPivot.rotation.set(rotX, rotY, rotZ);

    const clampedEye = THREE.MathUtils.clamp(eyeY, 0.12, 1.12);
    this.eyeGroups.forEach((eg) => (eg.scale.y = clampedEye));

    if (this.propPivot && this.restPropPos && this.restPropRot) {
      this.propPivot.position.set(this.restPropPos.x, this.restPropPos.y + propOffY, this.restPropPos.z);
      this.propPivot.rotation.set(
        this.restPropRot.x + propRotX,
        this.restPropRot.y + (this.type === 'sage' ? 0 : propRotY),
        this.restPropRot.z + propRotZ
      );
    }
    if (this.orbMesh && this.restOrbY !== undefined) {
      this.orbMesh.position.y = this.restOrbY + propOffY * 0.45 + Math.sin(lt * 3.0) * 0.02;
      this.orbMesh.rotation.y = lt * 1.4 + propRotY;
    }
    if (this.orbMat) this.orbMat.emissiveIntensity = 1.05 + glowBoost;

    if (this.capPivot && this.restCapPos && this.restCapRot) {
      this.capPivot.position.set(this.restCapPos.x, this.restCapPos.y + capLiftY, this.restCapPos.z);
      this.capPivot.rotation.set(this.restCapRot.x, this.restCapRot.y, this.restCapRot.z + capTiltZ);
    }
    if (this.spotMat) this.spotMat.emissiveIntensity = 0.38 + glowBoost;

    if (this.tailPivots && this.restTailRotX) {
      this.tailPivots.forEach((tp, idx) => {
        tp.rotation.x = this.restTailRotX![idx] + tailWave * (idx === 0 ? 1 : -0.85);
      });
    }
  }

  public dispose(): void {
    this.group.parent?.remove(this.group);
    disposeObject3D(this.group);
  }
}

// ============================================================================
// NPCManager — Scene Spawner, Proximity Look-At & Interaction Queries
// ============================================================================

export class NPCManager {
  public readonly npcs: NpcFrog[] = [];
  private readonly scene?: THREE.Scene;

  constructor(scene?: THREE.Scene) {
    this.scene = scene;
  }

  public spawn(config: NpcSpawnConfig): NpcFrog {
    const npc = new NpcFrog(config);
    this.npcs.push(npc);
    this.scene?.add(npc.group);
    return npc;
  }

  /** Spawns all 4 signature V6 NPCs in a friendly forest-clearing formation. */
  public spawnDefaultCast(maxAnisotropy = 4): Record<NpcType, NpcFrog> {
    return {
      sage: this.spawn({ type: 'sage', position: [-3.2, 0, -1.6], rotationY: 0.48, phaseOffset: 0.0, maxAnisotropy }),
      racer: this.spawn({ type: 'racer', position: [3.2, 0, -1.6], rotationY: -0.48, phaseOffset: 1.4, maxAnisotropy }),
      explorer: this.spawn({ type: 'explorer', position: [-2.4, 0, 2.2], rotationY: 0.85, phaseOffset: 2.8, maxAnisotropy }),
      mushroom: this.spawn({ type: 'mushroom', position: [2.4, 0, 2.2], rotationY: -0.85, phaseOffset: 4.1, maxAnisotropy }),
    };
  }

  /** Updates all NPC animations and optionally turns nearby NPCs gently toward the player. */
  public update(dt: number, playerPosition?: THREE.Vector3): void {
    for (const npc of this.npcs) {
      npc.update(dt);
      if (playerPosition) {
        const distSq = npc.group.position.distanceToSquared(playerPosition);
        const lookR = npc.interactRadius * 1.45;
        if (distSq <= lookR * lookR) {
          npc.faceTarget(playerPosition, dt);
        } else {
          npc.restoreFacing(dt);
        }
      }
    }
  }

  /** Returns the closest NPC within interaction range of the player (or null). */
  public findNearestInteractable(playerPosition: THREE.Vector3): NpcFrog | null {
    let best: NpcFrog | null = null;
    let bestDistSq = Infinity;
    for (const npc of this.npcs) {
      const dSq = npc.group.position.distanceToSquared(playerPosition);
      if (dSq <= npc.interactRadius * npc.interactRadius && dSq < bestDistSq) {
        best = npc;
        bestDistSq = dSq;
      }
    }
    return best;
  }

  public dispose(): void {
    for (const npc of this.npcs) npc.dispose();
    this.npcs.length = 0;
  }
}

export function createNpcFrogV6(config: NpcSpawnConfig): NpcFrog {
  return new NpcFrog(config);
}

export function createAllNpcsV6(scene?: THREE.Scene, maxAnisotropy = 4): Record<NpcType, NpcFrog> {
  const manager = new NPCManager(scene);
  return manager.spawnDefaultCast(maxAnisotropy);
}

// ============================================================================
// Compatibility Adapter: NpcSystem (wraps V6 NpcFrog models for engine.ts)
// ============================================================================

import type { ColliderRegistry } from './collision';
import type { MaterialLibrary } from './materials';
import { SEA_LEVEL, getTerrainHeight } from './terrain';
import type { TongueCandidate, Vec3Like } from './types';

export type NpcId = 'npc_hub_sage' | 'npc_f1_racer' | 'npc_f2_explorer' | 'npc_f3_mushroom';

export interface NpcInteractContext {
  lanternsLit: readonly [boolean, boolean, boolean];
  finalBeaconLit: boolean;
  fliesCollected: number;
  totalFlies: number;
  chestsOpened: number;
  totalChests: number;
}

export interface NpcInteractResult {
  npcId: NpcId;
  message: string;
  questCompletedId?: string;
  startedRace?: boolean;
  sfx: 'dialogue' | 'quest_start' | 'quest_complete' | 'pickup';
}

export interface NpcHudState {
  activeQuestLabelAz: string | null;
  raceTimerSec: number | null;
  raceCheckpointsDone: number;
  raceCheckpointsTotal: number;
  completedQuestIds: string[];
}

interface AdaptedNpcEntity {
  id: NpcId;
  nameAz: string;
  role: NpcType;
  pos: THREE.Vector3;
  yaw: number;
  rig: NpcFrog;
  marker: THREE.Group;
  dialogueIndex: number;
}

interface PickupMeshItem {
  id: string;
  pos: THREE.Vector3;
  group: THREE.Group;
  collected: boolean;
  baseY: number;
  phase: number;
}

interface RaceCheckpointItem {
  pos: THREE.Vector3;
  ring: THREE.Mesh;
  pad: THREE.Mesh;
  beacon: THREE.Mesh;
}

const RACE_DURATION_SEC = 30.0;
const RACE_COORDS: ReadonlyArray<[number, number]> = [
  [-42.2, 65.5],
  [-45.8, 61.8],
  [-48.0, 58.2],
  [-46.2, 65.8],
  [-49.5, 69.2],
  [-42.5, 69.0],
];

const GLASSES_POS: readonly [number, number] = [-56.2, -46.8];

const RARE_MUSHROOM_COORDS: ReadonlyArray<{ id: string; x: number; z: number; labelAz: string }> = [
  { id: 'rare_mush_ch1', x: -58.8, z: 59.5, labelAz: 'Meşə bənövşəyi göbələyi' },
  { id: 'rare_mush_ne', x: 33.8, z: 4.2, labelAz: 'Şimal məbəd göbələyi' },
  { id: 'rare_mush_east', x: 43.2, z: 72.5, labelAz: 'Şərq sahil göbələyi' },
];

function buildAdapterQuestMarker(colorHex: number): THREE.Group {
  const g = new THREE.Group();
  const mat = new THREE.MeshToonMaterial({
    color: colorHex,
    emissive: colorHex,
    emissiveIntensity: 0.65,
  });
  const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.24, 0), mat);
  gem.scale.set(0.9, 1.35, 0.9);
  g.add(gem);
  const halo = new THREE.Mesh(
    new THREE.TorusGeometry(0.32, 0.04, 6, 16),
    new THREE.MeshBasicMaterial({ color: 0xfff4c2, transparent: true, opacity: 0.72 }),
  );
  halo.rotation.x = Math.PI / 2;
  g.add(halo);
  return g;
}

function buildLostGlassesProp(): THREE.Group {
  const g = new THREE.Group();
  const mesh = new THREE.Group();
  mesh.name = 'glassesMesh';
  const frameMat = new THREE.MeshStandardMaterial({
    color: 0xf4c445,
    emissive: 0x996b0e,
    emissiveIntensity: 0.45,
    metalness: 0.55,
    roughness: 0.25,
  });
  const lensMat = new THREE.MeshBasicMaterial({
    color: 0x9be8ff,
    transparent: true,
    opacity: 0.72,
  });
  for (const s of [-1, 1]) {
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.032, 6, 16), frameMat);
    rim.position.set(s * 0.22, 0, 0);
    mesh.add(rim);
    const lens = new THREE.Mesh(new THREE.CircleGeometry(0.15, 12), lensMat);
    lens.position.set(s * 0.22, 0, 0);
    mesh.add(lens);
  }
  const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.04, 0.04), frameMat);
  mesh.add(bridge);
  g.add(mesh);
  return g;
}

function buildRarePurpleMushroom(): THREE.Group {
  const g = new THREE.Group();
  const stem = new THREE.Mesh(
    new THREE.CylinderGeometry(0.13, 0.2, 0.55, 8),
    new THREE.MeshToonMaterial({ color: 0xf3e8ff }),
  );
  stem.position.y = 0.28;
  g.add(stem);
  const cap = new THREE.Mesh(
    new THREE.ConeGeometry(0.46, 0.36, 10),
    new THREE.MeshToonMaterial({
      color: 0xa855f7,
      emissive: 0x7e22ce,
      emissiveIntensity: 0.72,
    }),
  );
  cap.position.y = 0.62;
  g.add(cap);
  return g;
}

export class NpcSystem {
  private readonly group = new THREE.Group();
  private readonly npcs: AdaptedNpcEntity[] = [];
  private readonly colliders: ColliderRegistry | null;

  private raceActive = false;
  private raceCompleted = false;
  private raceTimer = 0;
  private raceIndex = 0;
  private readonly raceCheckpoints: RaceCheckpointItem[] = [];
  private readonly raceGroup = new THREE.Group();

  private glassesAccepted = false;
  private glassesFound = false;
  private glassesReturned = false;
  private readonly glassesProp: THREE.Group;
  private readonly glassesPos: THREE.Vector3;

  private mushroomAccepted = false;
  private mushroomCompleted = false;
  private readonly rareMushrooms: PickupMeshItem[] = [];

  private readonly pendingMessages: string[] = [];
  private readonly _lookVec = new THREE.Vector3();

  constructor(scene: THREE.Scene, _mats: MaterialLibrary, colliders?: ColliderRegistry) {
    this.colliders = colliders ?? null;
    this.group.name = 'FrogNpcSystemV6';

    const defs: ReadonlyArray<{
      id: NpcId;
      nameAz: string;
      x: number;
      z: number;
      yaw: number;
      role: NpcType;
      phaseOffset: number;
    }> = [
      { id: 'npc_hub_sage', nameAz: 'Qoca Müdrik Qurbağa', x: -7.2, z: 85.2, yaw: 0.72, role: 'sage', phaseOffset: 0.0 },
      { id: 'npc_f1_racer', nameAz: 'Yarışçı Qurbağa', x: -38.5, z: 67.5, yaw: 1.45, role: 'racer', phaseOffset: 1.4 },
      { id: 'npc_f2_explorer', nameAz: 'Eynəkli Kəşfiyyatçı', x: -64.0, z: -24.5, yaw: 0.25, role: 'explorer', phaseOffset: 2.8 },
      { id: 'npc_f3_mushroom', nameAz: 'Yuxulu Göbələkçi', x: 46.5, z: 52.5, yaw: -0.95, role: 'mushroom', phaseOffset: 4.1 },
    ];

    for (const def of defs) {
      const gy = getTerrainHeight(def.x, def.z) - 0.12;
      const rig = new NpcFrog({
        type: def.role,
        position: [def.x, gy, def.z],
        rotationY: def.yaw,
        phaseOffset: def.phaseOffset,
        maxAnisotropy: 4,
      });
      rig.group.scale.setScalar(1.12);
      this.group.add(rig.group);

      const markerColor =
        def.role === 'sage'
          ? 0xffd166
          : def.role === 'racer'
            ? 0xff595e
            : def.role === 'explorer'
              ? 0x4cc9f0
              : 0xd088ff;
      const marker = buildAdapterQuestMarker(markerColor);
      marker.position.set(def.x, gy + 2.55, def.z);
      this.group.add(marker);

      if (this.colliders) {
        this.colliders.registerCylinder({
          id: `${def.id}_col`,
          x: def.x,
          z: def.z,
          radius: 0.72,
          minY: gy - 0.3,
          maxY: gy + 2.1,
          tag: 'npc',
        });
      }

      this.npcs.push({
        id: def.id,
        nameAz: def.nameAz,
        role: def.role,
        pos: new THREE.Vector3(def.x, gy, def.z),
        yaw: def.yaw,
        rig,
        marker,
        dialogueIndex: 0,
      });
    }

    // 6 sequential lilypad race checkpoints
    this.raceGroup.visible = false;
    const padMat = new THREE.MeshToonMaterial({ color: 0x52c44e, emissive: 0x208030, emissiveIntensity: 0.25 });
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xffe45e,
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
    });
    const beamMat = new THREE.MeshBasicMaterial({
      color: 0xffe45e,
      transparent: true,
      opacity: 0.26,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

    RACE_COORDS.forEach(([rx, rz]) => {
      const ry = getTerrainHeight(rx, rz);
      const pad = new THREE.Mesh(new THREE.CylinderGeometry(1.45, 1.55, 0.16, 12), padMat);
      pad.position.set(rx, ry + 0.08, rz);
      this.raceGroup.add(pad);

      const ring = new THREE.Mesh(new THREE.TorusGeometry(1.55, 0.12, 6, 20), ringMat.clone());
      ring.rotation.x = Math.PI / 2;
      ring.position.set(rx, ry + 0.32, rz);
      this.raceGroup.add(ring);

      const beacon = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 1.35, 7.5, 10, 1, true), beamMat.clone());
      beacon.position.set(rx, ry + 3.8, rz);
      this.raceGroup.add(beacon);

      this.raceCheckpoints.push({
        pos: new THREE.Vector3(rx, ry, rz),
        ring,
        pad,
        beacon,
      });
    });
    this.group.add(this.raceGroup);

    // Lost Glasses prop at plunge pool edge (-56.2, -46.8)
    const gx = GLASSES_POS[0];
    const gz = GLASSES_POS[1];
    const gy = Math.max(getTerrainHeight(gx, gz), SEA_LEVEL + 0.08);
    this.glassesPos = new THREE.Vector3(gx, gy + 0.32, gz);
    this.glassesProp = buildLostGlassesProp();
    this.glassesProp.position.set(gx, gy + 0.02, gz);
    this.group.add(this.glassesProp);

    // 3 rare glowing purple mushrooms
    RARE_MUSHROOM_COORDS.forEach((m, idx) => {
      const my = getTerrainHeight(m.x, m.z) - 0.08;
      const mg = buildRarePurpleMushroom();
      mg.position.set(m.x, my, m.z);
      this.group.add(mg);
      this.rareMushrooms.push({
        id: m.id,
        pos: new THREE.Vector3(m.x, my + 0.55, m.z),
        group: mg,
        collected: false,
        baseY: my,
        phase: idx * 2.1,
      });
    });

    scene.add(this.group);
  }

  public getTongueCandidates(): TongueCandidate[] {
    const out: TongueCandidate[] = [];
    for (const npc of this.npcs) {
      out.push({
        id: npc.id,
        kind: 'npc',
        position: { x: npc.pos.x, y: npc.pos.y + 1.25, z: npc.pos.z },
        labelAz: `${npc.nameAz} · Danış (E)`,
        active: true,
        range: 6.2,
      });
    }
    if (!this.glassesFound) {
      out.push({
        id: 'quest_lost_glasses',
        kind: 'chest',
        position: { x: this.glassesPos.x, y: this.glassesPos.y + 0.2, z: this.glassesPos.z },
        labelAz: 'İtmiş Eynək · Götür',
        active: true,
        range: 14.5,
      });
    }
    for (const rm of this.rareMushrooms) {
      if (!rm.collected) {
        out.push({
          id: rm.id,
          kind: 'chest',
          position: { x: rm.pos.x, y: rm.pos.y + 0.15, z: rm.pos.z },
          labelAz: 'Nadir Bənövşəyi Göbələk · Yığ',
          active: true,
          range: 13.5,
        });
      }
    }
    return out;
  }

  public findNearestNpc(playerPos: Vec3Like, maxDist = 4.4): NpcId | null {
    let best: NpcId | null = null;
    let bestD = maxDist;
    for (const npc of this.npcs) {
      const d = Math.hypot(npc.pos.x - playerPos.x, npc.pos.z - playerPos.z);
      if (d <= bestD && Math.abs(npc.pos.y - playerPos.y) < 3.6) {
        bestD = d;
        best = npc.id;
      }
    }
    return best;
  }

  public consumePendingMessage(): string | null {
    return this.pendingMessages.shift() ?? null;
  }

  public handleQuestItemAction(id: string): NpcInteractResult | null {
    if (id === 'quest_lost_glasses' && !this.glassesFound) {
      this.glassesFound = true;
      this.glassesProp.visible = false;
      this.glassesAccepted = true;
      return {
        npcId: 'npc_f2_explorer',
        message: 'Kəşfiyyatçının eynəyini tapdın! F2-dəki Eynəkli Kəşfiyyatçıya qaytar.',
        sfx: 'pickup',
      };
    }
    const rm = this.rareMushrooms.find((m) => m.id === id && !m.collected);
    if (rm) {
      rm.collected = true;
      rm.group.visible = false;
      this.mushroomAccepted = true;
      const done = this.rareMushrooms.filter((m) => m.collected).length;
      return {
        npcId: 'npc_f3_mushroom',
        message:
          done >= this.rareMushrooms.length
            ? '3/3 nadir göbələk toplandı! F3 girişindəki Yuxulu Göbələkçiyə təhvil ver.'
            : `Nadir bənövşəyi göbələk tapıldı! (${done}/3)`,
        sfx: 'pickup',
      };
    }
    return null;
  }

  public interact(npcId: NpcId, ctx: NpcInteractContext): NpcInteractResult {
    const npc = this.npcs.find((n) => n.id === npcId);
    if (!npc) {
      return { npcId, message: '', sfx: 'dialogue' };
    }
    const idx = npc.dialogueIndex++;

    if (npcId === 'npc_hub_sage') {
      if (ctx.finalBeaconLit) {
        const lines = [
          'Qoca Müdrik: “Vulkan mayakı yanır! İndi rahat yatım... ya da hələ qalan milçəkləri yığ!”',
          `Qoca Müdrik: “Gizli sandıqlar (${ctx.chestsOpened}/${ctx.totalChests}) qəşəng papaqlar gizlədir. Qurbağaya tac yaraşır!”`,
          `Qoca Müdrik: “Qızıl milçəklər (${ctx.fliesCollected}/${ctx.totalFlies}) yaxınlaşanda parıldayır — qulağını aç!”`,
        ];
        return { npcId, message: lines[idx % lines.length], sfx: 'dialogue' };
      }
      if (!ctx.lanternsLit[0]) {
        const lines = [
          'Qoca Müdrik: “Qərbə — F1 Meşə Cığırına get! Kötükdə Shift basıb sıxıl, yoxsa belin qırılar.”',
          'Qoca Müdrik: “1-ci Fənər sənə Uzun Dil bəxş edəcək. Milçəklər bunu heç sevməyəcək!”',
          `Qoca Müdrik: “İpucu: Şərq və Cənub-qərb sahilində (${ctx.chestsOpened}/${ctx.totalChests}) gizli sandıqlar var.”`,
        ];
        return { npcId, message: lines[idx % lines.length], sfx: 'dialogue' };
      }
      if (!ctx.lanternsLit[1]) {
        const lines = [
          'Qoca Müdrik: “Şimal-qərbdəki F2 Kanyonuna uç! Tıxacları dillə çək, zəngi çal!”',
          'Qoca Müdrik: “2-ci Fənər Nilufər Süzülməsini açacaq — əsl qurbağa paraşütü!”',
        ];
        return { npcId, message: lines[idx % lines.length], sfx: 'dialogue' };
      }
      if (!ctx.lanternsLit[2]) {
        const lines = [
          'Qoca Müdrik: “Şərqdəki F3 Amfiteatrda kristalları çevir — Xərçəngi kənara çəkib qapını aç!”',
          'Qoca Müdrik: “3-cü Fənər İsti Müqaviməti verəcək. Vulkanın ətəyində çox lazım olacaq!”',
        ];
        return { npcId, message: lines[idx % lines.length], sfx: 'dialogue' };
      }
      return {
        npcId,
        message: 'Qoca Müdrik: “3 fənərin hamısı yandı! Şimala — Vulkan Zirvəsinə qalx və Mayakı alovlandır!”',
        sfx: 'dialogue',
      };
    }

    if (npcId === 'npc_f1_racer') {
      if (this.raceCompleted) {
        const lines = [
          'Yarışçı Qurbağa: “Vay, məni keçdin! Ayaqların deyəsən yaylıdır!”',
          'Yarışçı Qurbağa: “İstəsən E basıb yenidən yarışa bilərsən, mən hələ məşq edirəm.”',
        ];
        if (idx % 2 === 1 && !this.raceActive) {
          this.startRace();
          return {
            npcId,
            message: 'Yarışçı Qurbağa: “Yenidən start! 30 saniyəyə 6 nilufəri keç — HOP-HOP!”',
            startedRace: true,
            sfx: 'quest_start',
          };
        }
        return { npcId, message: lines[idx % lines.length], sfx: 'dialogue' };
      }
      if (this.raceActive) {
        return {
          npcId,
          message: `Yarışçı Qurbağa: “Dayanma! Qalan vaxt: ${this.raceTimer.toFixed(1)}s (${this.raceIndex}/${this.raceCheckpoints.length})!”`,
          sfx: 'dialogue',
        };
      }
      this.startRace();
      return {
        npcId,
        message: 'Yarışçı Qurbağa: “Mərc gəlirəm 30 saniyəyə 6 nilufəri keçə bilməzsən! BAŞLADI!”',
        startedRace: true,
        sfx: 'quest_start',
      };
    }

    if (npcId === 'npc_f2_explorer') {
      if (this.glassesReturned) {
        const lines = [
          'Eynəkli Kəşfiyyatçı: “İndi hər şeyi aydın görürəm! Hətta sənin papaq zövqünü də!”',
          'Eynəkli Kəşfiyyatçı: “Qayalıqların üstündə gizli sandıq görmüşdüm — yoxlamağı unutma.”',
        ];
        return { npcId, message: lines[idx % lines.length], sfx: 'dialogue' };
      }
      if (this.glassesFound) {
        this.glassesReturned = true;
        return {
          npcId,
          message: 'Eynəkli Kəşfiyyatçı: “OHA, eynəyim! Sənə elə bildim ki, iri yaşıl göbələksən — çox sağ ol!”',
          questCompletedId: 'quest_glasses',
          sfx: 'quest_complete',
        };
      }
      this.glassesAccepted = true;
      return {
        npcId,
        message: 'Eynəkli Kəşfiyyatçı: “Şəlalənin dibindəki hovuzun qırağında eynəyimi salmışam! Tapıb gətirə bilərsən?”',
        sfx: 'quest_start',
      };
    }

    if (this.mushroomCompleted) {
      const lines = [
        'Yuxulu Göbələkçi: “Zzz... bu göbələklər əla şorba olur... sağ ol, dostum...”',
        'Yuxulu Göbələkçi: “Əgər çömələ-çömələ yatmaq istəsən, F3 mağarasının küncləri çox sərindir...”',
      ];
      return { npcId, message: lines[idx % lines.length], sfx: 'dialogue' };
    }
    const collectedCount = this.rareMushrooms.filter((m) => m.collected).length;
    if (collectedCount >= this.rareMushrooms.length) {
      this.mushroomCompleted = true;
      return {
        npcId,
        message: 'Yuxulu Göbələkçi: “Vay... 3-ü də parıldayır! İndi rahat yuxuya gedə bilərəm... çox sağ ol!”',
        questCompletedId: 'quest_mushrooms',
        sfx: 'quest_complete',
      };
    }
    this.mushroomAccepted = true;
    return {
      npcId,
      message: `Yuxulu Göbələkçi: “Zzz... Mənə 3 nadir bənövşəyi göbələk tap: F1 meşəsi, NE məbəd, Şərq sahili (${collectedCount}/3).”`,
      sfx: 'quest_start',
    };
  }

  private startRace(): void {
    this.raceActive = true;
    this.raceTimer = RACE_DURATION_SEC;
    this.raceIndex = 0;
    this.raceGroup.visible = true;
    this.refreshRaceVisuals(0);
  }

  private refreshRaceVisuals(elapsed: number): void {
    this.raceCheckpoints.forEach((cp, i) => {
      const isCurrent = this.raceActive && i === this.raceIndex;
      const isDone = this.raceActive && i < this.raceIndex;
      cp.pad.visible = !isDone;
      cp.ring.visible = !isDone;
      cp.beacon.visible = isCurrent;
      const rm = cp.ring.material as THREE.MeshBasicMaterial;
      if (isCurrent) {
        rm.color.setHex(0xffe45e);
        rm.opacity = 0.95;
        cp.ring.scale.setScalar(1 + Math.sin(elapsed * 8) * 0.14);
        cp.beacon.scale.set(1 + Math.sin(elapsed * 6) * 0.1, 1, 1 + Math.sin(elapsed * 6) * 0.1);
      } else {
        rm.color.setHex(0x7be8a8);
        rm.opacity = 0.35;
        cp.ring.scale.setScalar(0.88);
      }
    });
  }

  public update(dt: number, elapsed: number, playerPos: Vec3Like): void {
    this._lookVec.set(playerPos.x, playerPos.y, playerPos.z);

    for (let i = 0; i < this.npcs.length; i++) {
      const npc = this.npcs[i];
      npc.rig.update(dt);

      const dist = Math.hypot(playerPos.x - npc.pos.x, playerPos.z - npc.pos.z);
      if (dist < 7.0) {
        npc.rig.faceTarget(this._lookVec, dt);
      } else {
        npc.rig.restoreFacing(dt);
      }

      const questDone =
        (npc.id === 'npc_f1_racer' && this.raceCompleted) ||
        (npc.id === 'npc_f2_explorer' && this.glassesReturned) ||
        (npc.id === 'npc_f3_mushroom' && this.mushroomCompleted);
      npc.marker.visible = !questDone || npc.id === 'npc_hub_sage';
      npc.marker.position.y = npc.pos.y + 2.6 + Math.sin(elapsed * 3.4 + i) * 0.18;
      npc.marker.rotation.y = elapsed * 1.8 + i;
    }

    if (!this.glassesFound) {
      const mesh = this.glassesProp.getObjectByName('glassesMesh');
      if (mesh) {
        mesh.position.y = 0.34 + Math.sin(elapsed * 3.2) * 0.08;
        mesh.rotation.y = elapsed * 1.5;
      }
      const gd = Math.hypot(playerPos.x - this.glassesPos.x, playerPos.z - this.glassesPos.z);
      if (gd < 2.6) {
        const res = this.handleQuestItemAction('quest_lost_glasses');
        if (res) this.pendingMessages.push(res.message);
      }
    }

    for (const rm of this.rareMushrooms) {
      if (rm.collected) continue;
      rm.group.scale.setScalar(1 + Math.sin(elapsed * 2.8 + rm.phase) * 0.06);
      const md = Math.hypot(
        playerPos.x - rm.pos.x,
        playerPos.y + 0.8 - rm.pos.y,
        playerPos.z - rm.pos.z,
      );
      if (md < 2.0) {
        const res = this.handleQuestItemAction(rm.id);
        if (res) this.pendingMessages.push(res.message);
      }
    }

    if (this.raceActive) {
      this.raceTimer -= dt;
      const curCp = this.raceCheckpoints[this.raceIndex];
      if (curCp) {
        const d = Math.hypot(playerPos.x - curCp.pos.x, playerPos.z - curCp.pos.z);
        if (d < 2.65 && Math.abs(playerPos.y - curCp.pos.y) < 3.5) {
          this.raceIndex++;
          if (this.raceIndex >= this.raceCheckpoints.length) {
            this.raceActive = false;
            this.raceCompleted = true;
            this.raceGroup.visible = false;
            this.pendingMessages.push(
              `Yarış tamamlandı! ${Math.max(0, RACE_DURATION_SEC - this.raceTimer).toFixed(1)}s ərzində 6/6 nilufər!`,
            );
          } else {
            this.pendingMessages.push(
              `Nilufər ${this.raceIndex}/6! Növbəti işıqlı həlqəyə hoppan!`,
            );
          }
        }
      }
      if (this.raceActive && this.raceTimer <= 0) {
        this.raceActive = false;
        this.raceGroup.visible = false;
        this.pendingMessages.push('Vaxt bitdi! Yarışçı Qurbağa ilə yenidən sına (E).');
      }
      this.refreshRaceVisuals(elapsed);
    }
  }

  public getHudState(): NpcHudState {
    const completedQuestIds: string[] = [];
    if (this.raceCompleted) completedQuestIds.push('quest_race');
    if (this.glassesReturned) completedQuestIds.push('quest_glasses');
    if (this.mushroomCompleted) completedQuestIds.push('quest_mushrooms');

    let activeQuestLabelAz: string | null = null;
    if (this.raceActive) {
      activeQuestLabelAz = `Nilufər Yarışı: ${this.raceIndex}/${this.raceCheckpoints.length}`;
    } else if (this.glassesAccepted && !this.glassesReturned) {
      activeQuestLabelAz = this.glassesFound
        ? 'Eynəyi F2 Kəşfiyyatçıya qaytar'
        : 'Şəlalə hovuzunda itmiş eynəyi tap';
    } else if (this.mushroomAccepted && !this.mushroomCompleted) {
      const done = this.rareMushrooms.filter((m) => m.collected).length;
      activeQuestLabelAz =
        done >= this.rareMushrooms.length
          ? '3/3 göbələyi F3 Göbələkçiyə ver'
          : `Nadir göbələk: ${done}/3`;
    }

    return {
      activeQuestLabelAz,
      raceTimerSec: this.raceActive ? Math.max(0, this.raceTimer) : null,
      raceCheckpointsDone: this.raceIndex,
      raceCheckpointsTotal: this.raceCheckpoints.length,
      completedQuestIds,
    };
  }

  public restoreCompletedQuests(ids: readonly string[] | undefined): void {
    if (!ids) return;
    if (ids.includes('quest_race')) this.raceCompleted = true;
    if (ids.includes('quest_glasses')) {
      this.glassesFound = true;
      this.glassesReturned = true;
      this.glassesProp.visible = false;
    }
    if (ids.includes('quest_mushrooms')) {
      this.mushroomCompleted = true;
      for (const rm of this.rareMushrooms) {
        rm.collected = true;
        rm.group.visible = false;
      }
    }
  }

  public reset(): void {
    this.raceActive = false;
    this.raceCompleted = false;
    this.raceTimer = 0;
    this.raceIndex = 0;
    this.raceGroup.visible = false;

    this.glassesAccepted = false;
    this.glassesFound = false;
    this.glassesReturned = false;
    this.glassesProp.visible = true;

    this.mushroomAccepted = false;
    this.mushroomCompleted = false;
    for (const rm of this.rareMushrooms) {
      rm.collected = false;
      rm.group.visible = true;
    }
    this.pendingMessages.length = 0;
    for (const npc of this.npcs) npc.dialogueIndex = 0;
  }

  public dispose(): void {
    for (const npc of this.npcs) npc.rig.dispose();
    this.group.parent?.remove(this.group);
  }
}

