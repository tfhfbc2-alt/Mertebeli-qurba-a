import * as THREE from 'three';

// ============================================================================
// Üçmərtəbəli Qurbağalar: Meşənin Son Qığılcımı — V6 Hero Player Module
// 100% Standalone Three.js + TypeScript module (zero external dependencies)
// ============================================================================

export type FrogCosmeticHat = 'none' | 'leaf' | 'mushroom' | 'crown' | 'glasses';
export type HeroIdleVariant = 'auto' | 'idle1' | 'idle2' | 'idle3';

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

export interface JawScarfReport {
  jawPivotY: number;
  jawOpenMinY: number;
  scarfFrontCenterY: number;
  scarfTubeRadius: number;
  scarfTopY: number;
  clearance: number;
}

export interface FrogPlayerMetrics {
  bottomHeight: number;
  middleHeight: number;
  topHeight: number;
  middleSeatY: number;
  topSeatY: number;
  deltaComp1: number;
  deltaComp2: number;
  bottomEyeTopY: number;
  middleEyeTopY: number;
  topEyeTopY: number;
  topPupilFrontZ: number;
  glassesLensZ: number;
  jawScarf: JawScarfReport;
  hatSolutions: Record<'none' | 'leaf' | 'mushroom' | 'crown', HatSeatSolution>;
  groundMinY: number;
}

export interface FrogPlayerOptions {
  /** Optional scene to automatically add the player root group to. */
  scene?: THREE.Scene;
  /** Initial cosmetic hat (default: 'none' = Acorn cap). */
  initialHat?: FrogCosmeticHat;
  /** Max texture anisotropy (default: 4). */
  maxAnisotropy?: number;
  /** Start with cave lantern intensity (default: false = day mode). */
  caveMode?: boolean;
  /** Idle animation mode (default: 'auto' = Genshin-style 3-clip cycle). */
  idleVariant?: HeroIdleVariant;
}

export interface FrogMotionState {
  /** Horizontal movement speed in units/sec (drives hop-run cadence). */
  horizontalSpeed?: number;
  /** Vertical velocity in units/sec (drives jump stretch / fall anticipation). */
  verticalVelocity?: number;
  /** Whether player is currently on solid ground. */
  isGrounded?: boolean;
  /** Whether leaf parachute / lily parasol gliding is active. */
  isGliding?: boolean;
  /** Optional squash charge in [0, 1] (e.g., charging a super-jump). */
  crouchCharge?: number;
}

export interface FrogInputState {
  /** Forward/backward input [-1, 1] along world -Z/+Z (or camera-aligned externally). */
  moveX: number;
  moveZ: number;
  jumpPressed?: boolean;
  glideHeld?: boolean;
  crouchHeld?: boolean;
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

  public getRzAt(y: number, theta: number): number {
    const m = this.getSectionMetrics(y);
    const w = 0.5 + 0.5 * Math.cos(theta);
    return m.rzBack + (m.rzFront - m.rzBack) * w;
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

  public surfaceHeightAtXZ(x: number, z: number): { y: number; normal: THREE.Vector3 } {
    const evalRNorm = (y: number): { rNorm: number; theta: number } => {
      const m = this.getSectionMetrics(y);
      const dz = z - m.centerZ;
      const theta = Math.atan2(x, dz);
      const rz = this.getRzAt(y, theta);
      return { rNorm: Math.hypot(x / Math.max(1e-4, m.rx), dz / Math.max(1e-4, rz)), theta };
    };

    let waistY = this.topY * 0.4;
    let maxR = -1;
    for (const st of this.stations) {
      const rAvg = st.rx + (st.rzFront + st.rzBack) * 0.5;
      if (rAvg > maxR) {
        maxR = rAvg;
        waistY = st.y;
      }
    }

    if (evalRNorm(this.topY).rNorm <= 1.0) {
      return { y: this.topY, normal: new THREE.Vector3(0, 1, 0) };
    }
    const atWaist = evalRNorm(waistY);
    if (atWaist.rNorm >= 1.0) {
      return { y: waistY, normal: this.sampleNormal(waistY, atWaist.theta) };
    }

    let lo = waistY;
    let hi = this.topY;
    let theta = atWaist.theta;
    for (let iter = 0; iter < 24; iter++) {
      const mid = (lo + hi) * 0.5;
      const res = evalRNorm(mid);
      theta = res.theta;
      if (res.rNorm <= 1.0) lo = mid;
      else hi = mid;
    }
    const bestY = (lo + hi) * 0.5;
    return { y: bestY, normal: this.sampleNormal(bestY, theta) };
  }

  public createGeometry(radialSegs = 28, heightSegs = 18): THREE.BufferGeometry {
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

/**
 * Unified 3-toe webbed frog paw pointing forward (+Z) with bottom exact at y = 0.000.
 */
function createUnifiedWebbedPawGeo(scale = 1.0, toeCurveDown = 0): THREE.BufferGeometry {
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
  // +PI/2 rotates +Y toes forward to +Z and -Y heel under the wrist/ankle at -Z
  geo.rotateX(Math.PI / 2);

  if (toeCurveDown > 0) {
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const z = pos.getZ(i);
      if (z > 0.04) {
        pos.setY(i, pos.getY(i) - Math.pow(z - 0.04, 1.55) * toeCurveDown * 1.35);
      }
    }
  }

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

function finalizeTexture(canvas: HTMLCanvasElement, rx = 1, ry = 1, maxAniso = 4): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  if (rx !== 1 || ry !== 1) tex.repeat.set(rx, ry);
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
    speckleHex?: string;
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

  ctx.fillStyle = cfg.speckleHex ?? 'rgba(255, 250, 224, 0.16)';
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

  for (const jx of [118, 394]) {
    const jAO = ctx.createRadialGradient(jx, 370, 8, jx, 370, 68);
    jAO.addColorStop(0.0, 'rgba(10, 22, 14, 0.28)');
    jAO.addColorStop(1.0, 'rgba(10, 22, 14, 0)');
    ctx.fillStyle = jAO;
    ctx.beginPath();
    ctx.arc(jx, 370, 68, 0, Math.PI * 2);
    ctx.fill();
  }

  const botAO = ctx.createLinearGradient(0, 424, 0, 512);
  botAO.addColorStop(0, 'rgba(10, 22, 12, 0)');
  botAO.addColorStop(1, 'rgba(10, 22, 12, 0.36)');
  ctx.fillStyle = botAO;
  ctx.fillRect(0, 424, 512, 88);

  return finalizeTexture(canvas, 1, 1, maxAniso);
}

function createLeafTex(maxAniso: number): THREE.CanvasTexture | null {
  const pair = createCanvas2D(256, 256);
  if (!pair) return null;
  const { canvas, ctx } = pair;
  const g = ctx.createLinearGradient(0, 0, 0, 256);
  g.addColorStop(0, '#3c6e29');
  g.addColorStop(0.55, '#528f3a');
  g.addColorStop(1, '#274b1b');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);
  ctx.strokeStyle = 'rgba(176, 228, 126, 0.62)';
  ctx.lineWidth = 4.5;
  ctx.beginPath();
  ctx.moveTo(128, 6);
  ctx.lineTo(128, 250);
  ctx.stroke();
  ctx.lineWidth = 2.2;
  for (let y = 32; y <= 222; y += 26) {
    ctx.beginPath();
    ctx.moveTo(128, y);
    ctx.quadraticCurveTo(84, y + 10, 20, y + 30);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(128, y);
    ctx.quadraticCurveTo(172, y + 10, 236, y + 30);
    ctx.stroke();
  }
  return finalizeTexture(canvas, 1, 1, maxAniso);
}

function createScarfTex(maxAniso: number): THREE.CanvasTexture | null {
  const pair = createCanvas2D(128, 128);
  if (!pair) return null;
  const { canvas, ctx } = pair;
  ctx.fillStyle = '#cc6024';
  ctx.fillRect(0, 0, 128, 128);
  for (let y = 0; y < 128; y += 8) {
    ctx.fillStyle = y % 16 === 0 ? 'rgba(128, 42, 10, 0.42)' : 'rgba(248, 166, 92, 0.28)';
    ctx.fillRect(0, y, 128, 3);
  }
  ctx.strokeStyle = 'rgba(104, 34, 8, 0.36)';
  ctx.lineWidth = 1.6;
  for (let y = 4; y < 128; y += 8) {
    for (let x = 0; x < 128; x += 10) {
      ctx.beginPath();
      ctx.moveTo(x + 1, y - 2);
      ctx.lineTo(x + 5, y + 2);
      ctx.lineTo(x + 9, y - 2);
      ctx.stroke();
    }
  }
  return finalizeTexture(canvas, 3, 1, maxAniso);
}

function createAcornTex(maxAniso: number): THREE.CanvasTexture | null {
  const pair = createCanvas2D(128, 128);
  if (!pair) return null;
  const { canvas, ctx } = pair;
  const g = ctx.createLinearGradient(0, 0, 0, 128);
  g.addColorStop(0, '#724322');
  g.addColorStop(0.55, '#966038');
  g.addColorStop(1, '#542f16');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  ctx.strokeStyle = 'rgba(44, 22, 8, 0.62)';
  ctx.lineWidth = 2.1;
  for (let i = -128; i < 256; i += 14) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + 128, 128);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(i + 128, 0);
    ctx.lineTo(i, 128);
    ctx.stroke();
  }
  return finalizeTexture(canvas, 2, 1, maxAniso);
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
    mat.customProgramCacheKey = () => `frog-hero-rim-v6-${rimHex}-${strength.toFixed(2)}-${power.toFixed(1)}`;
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
// Pure Animation Evaluators (Smooth C1 Hop, Natural Blink, 3 Genshin Idles)
// ----------------------------------------------------------------------------

function smoothstep(e0: number, e1: number, x: number): number {
  const t = THREE.MathUtils.clamp((x - e0) / Math.max(1e-6, e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
}

function windowEnv(u: number, start: number, end: number, ramp = 0.14): number {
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

// ----------------------------------------------------------------------------
// Rig Construction Helpers
// ----------------------------------------------------------------------------

interface HindLegCfg {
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
  lowerSeat?: { profile: FrogBodyProfile; seatY: number };
}

interface FrontArmCfg {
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
  lowerSeat?: { profile: FrogBodyProfile; seatY: number };
}

function buildHindLeg(
  parent: THREE.Object3D,
  profile: FrogBodyProfile,
  side: -1 | 1,
  skinMat: THREE.Material,
  c: HindLegCfg
): THREE.Group {
  const hipAnchor = profile.sampleAtYAngle(c.hipY, side * c.hipTheta, THREE.MathUtils.clamp(c.hipSink, -0.095, -0.055));
  const g = new THREE.Group();
  g.position.copy(hipAnchor);

  let targetAnkleY = c.ankleY;
  let pawY = -hipAnchor.y;
  let pawPitch = 0;
  let pawRoll = 0;
  let toeCurve = 0;

  if (c.lowerSeat) {
    const surf = c.lowerSeat.profile.surfaceHeightAtXZ(
      hipAnchor.x + side * (c.ankleOut + 0.02 * c.footScale),
      hipAnchor.z + c.ankleFwd + 0.06 * c.footScale
    );
    const localSeatY = surf.y - c.lowerSeat.seatY;
    targetAnkleY = localSeatY + 0.036 * c.footScale;
    pawY = localSeatY - hipAnchor.y - 0.008;
    pawPitch = Math.atan2(surf.normal.z, Math.max(0.25, surf.normal.y)) * 0.55;
    pawRoll = -Math.atan2(surf.normal.x, Math.max(0.25, surf.normal.y)) * 0.55;
    toeCurve = 0.28;
  }

  const p0 = new THREE.Vector3(0, 0, 0);
  const p1 = new THREE.Vector3(side * (c.kneeOut * 0.72), c.kneeLift * 0.58, c.kneeFwd * 0.52);
  const p2 = new THREE.Vector3(side * c.kneeOut, c.kneeLift, c.kneeFwd);
  const p3 = new THREE.Vector3(
    side * (c.ankleOut * 1.04),
    (targetAnkleY - hipAnchor.y) * 0.45 + c.kneeLift * 0.30,
    (c.kneeFwd + c.ankleFwd) * 0.46
  );
  const p4 = new THREE.Vector3(side * c.ankleOut, targetAnkleY - hipAnchor.y, c.ankleFwd);

  const limbMesh = new THREE.Mesh(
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
      c.lowerSeat ? undefined : -hipAnchor.y + 0.003
    ),
    skinMat
  );
  limbMesh.castShadow = true;
  limbMesh.receiveShadow = true;
  g.add(limbMesh);

  const paw = new THREE.Mesh(createUnifiedWebbedPawGeo(c.footScale, toeCurve), skinMat);
  paw.position.set(p4.x + side * 0.02 * c.footScale, pawY, p4.z + 0.06 * c.footScale);
  paw.rotation.set(pawPitch, side * c.footYaw, pawRoll);
  paw.castShadow = true;
  paw.receiveShadow = true;
  g.add(paw);

  parent.add(g);
  return g;
}

function buildFrontArm(
  parent: THREE.Object3D,
  profile: FrogBodyProfile,
  side: -1 | 1,
  skinMat: THREE.Material,
  c: FrontArmCfg
): THREE.Group {
  const shAnchor = profile.sampleAtYAngle(
    c.shoulderY,
    side * c.shoulderTheta,
    THREE.MathUtils.clamp(c.shoulderSink, -0.095, -0.055)
  );
  const g = new THREE.Group();
  g.position.copy(shAnchor);

  let targetHandY = c.handY;
  let pawY = -shAnchor.y;
  let pawPitch = 0;
  let pawRoll = 0;
  let toeCurve = 0;

  if (c.lowerSeat) {
    const surf = c.lowerSeat.profile.surfaceHeightAtXZ(
      shAnchor.x + side * c.handOut,
      shAnchor.z + c.handFwd + 0.03 * c.handScale
    );
    const localSeatY = surf.y - c.lowerSeat.seatY;
    targetHandY = localSeatY + 0.030 * c.handScale;
    pawY = localSeatY - shAnchor.y - 0.008;
    pawPitch = Math.atan2(surf.normal.z, Math.max(0.25, surf.normal.y)) * 0.55;
    pawRoll = -Math.atan2(surf.normal.x, Math.max(0.25, surf.normal.y)) * 0.55;
    toeCurve = 0.30;
  }

  const p0 = new THREE.Vector3(0, 0, 0);
  const p1 = new THREE.Vector3(side * c.elbowOut, -c.elbowDrop, c.elbowFwd);
  const p2 = new THREE.Vector3(side * c.handOut, targetHandY - shAnchor.y, c.handFwd);

  const armMesh = new THREE.Mesh(
    createContinuousLimbGeo(
      [p0, p1, p2],
      (u) => THREE.MathUtils.lerp(c.upperR, c.wristR, u) * (1 + 0.08 * Math.sin(u * Math.PI)),
      16,
      10,
      undefined,
      c.lowerSeat ? undefined : -shAnchor.y + 0.003
    ),
    skinMat
  );
  armMesh.castShadow = true;
  armMesh.receiveShadow = true;
  g.add(armMesh);

  const paw = new THREE.Mesh(createUnifiedWebbedPawGeo(c.handScale, toeCurve), skinMat);
  paw.position.set(p2.x, pawY, p2.z + 0.03 * c.handScale);
  paw.rotation.set(pawPitch, side * c.handYaw, pawRoll);
  paw.castShadow = true;
  paw.receiveShadow = true;
  g.add(paw);

  parent.add(g);
  return g;
}

function addCuteEyes(
  parent: THREE.Object3D,
  profile: FrogBodyProfile,
  skinMat: THREE.Material,
  irisHex: number,
  y: number,
  theta: number,
  radius: number,
  clearance = 0.018
): { eyeGroups: THREE.Group[]; eyeTopY: number; pupilFrontZ: number } {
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
  const clear = THREE.MathUtils.clamp(clearance, 0.014, 0.030);

  for (const side of [-1, 1] as const) {
    const p = profile.sampleAtYAngle(y, side * theta, clear);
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
  const mesh = new THREE.Mesh(
    new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 16, thickness, 6, false),
    createStylizedMat(colorHex, { roughness: 0.78, rim: false })
  );
  parent.add(mesh);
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

function addRosyCheeks(
  parent: THREE.Object3D,
  profile: FrogBodyProfile,
  y: number,
  theta: number,
  radius: number,
  colorHex: number,
  opacity: number
): void {
  const mat = createStylizedMat(colorHex, { roughness: 0.85, transparent: true, opacity, rim: false });
  for (const side of [-1, 1] as const) {
    const blush = new THREE.Mesh(new THREE.SphereGeometry(radius, 10, 8), mat);
    blush.scale.set(1.38, 0.72, 0.45);
    blush.position.copy(profile.sampleAtYAngle(y, side * theta, 0.015));
    blush.rotation.y = side * theta * 0.78;
    parent.add(blush);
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

// ============================================================================
// FrogPlayer — Game-Ready 3-Tier Frog Controller, Animation & Kinematics
// ============================================================================

export class FrogPlayer {
  public readonly root = new THREE.Group();
  public readonly towerPivot = new THREE.Group();
  public readonly bottomFrog = new THREE.Group();
  public readonly middleFrog = new THREE.Group();
  public readonly topFrog = new THREE.Group();
  public readonly bottomThighs: THREE.Group[] = [];
  public readonly scarfTailPivot = new THREE.Group();
  public readonly lanternSwingGroup = new THREE.Group();
  public readonly lanternLight: THREE.PointLight;
  public readonly middleJawPivot = new THREE.Group();
  public readonly mouthAnchor = new THREE.Object3D();
  public readonly hatGroups: Record<FrogCosmeticHat, THREE.Group>;
  public readonly leafParachute = new THREE.Group();
  public readonly lilyParasolGroup = new THREE.Group();
  public readonly lilyCanopyPivot = new THREE.Group();
  public readonly metrics: FrogPlayerMetrics;

  // Physics & locomotion state (can be used directly OR driven by external physics)
  public readonly position = this.root.position;
  public readonly velocity = new THREE.Vector3();
  public isGrounded = true;
  public isGliding = false;
  public facingYaw = 0;

  private readonly eyeGroups: THREE.Group[][];
  private readonly lanternCore: THREE.Mesh;
  private readonly lanternHalo: THREE.Mesh;
  private readonly middleMouthCavity: THREE.Object3D;
  private readonly middleInnerTongue: THREE.Object3D;
  private readonly tongueBeam: THREE.Mesh;
  private readonly tongueTip: THREE.Mesh;
  private readonly restTopY: number;
  private readonly restLanternY: number;

  private elapsed = 0;
  private idleTimer = 0;
  private hopPhase = 0;
  private idleVariant: HeroIdleVariant;
  private activeHat: FrogCosmeticHat;
  private forceJawOpen = false;
  private jawAngle = 0;
  private landSquash = 0;
  private landSquashVel = 0;
  private squashOffset = 0;
  private squashVel = 0;
  private moveBlend = 0;
  private airBlend = 0;
  private glideBlend = 0;
  private crouchBlend = 0;
  private smoothedSpeed = 0;
  private smoothedVy = 0;
  private prevTowerLift = 0;
  private prevLanternZ = 0;
  private prevScarfX = 0.08;
  private lanternVelZ = 0;

  private readonly tongue = {
    active: false,
    timer: 0,
    duration: 0.42,
    worldTarget: new THREE.Vector3(),
  };

  private readonly _tmpStart = new THREE.Vector3();
  private readonly _tmpTip = new THREE.Vector3();
  private readonly _tmpDir = new THREE.Vector3();
  private readonly _tmpUp = new THREE.Vector3(0, 1, 0);

  constructor(options?: FrogPlayerOptions) {
    const maxAniso = options?.maxAnisotropy ?? 4;
    this.idleVariant = options?.idleVariant ?? 'auto';
    this.activeHat = options?.initialHat ?? 'none';

    this.root.name = 'FrogPlayerV6';
    this.root.add(this.towerPivot);

    // ------------------------------------------------------------------------
    // 1. BOTTOM FROG — Olive-Emerald Tank + Leaf Cape Collar
    // ------------------------------------------------------------------------
    const bottomP = new FrogBodyProfile(
      [
        { y: 0.00, rx: 0.34, rzFront: 0.32, rzBack: 0.34, centerZ: -0.02 },
        { y: 0.14, rx: 0.61, rzFront: 0.54, rzBack: 0.56, centerZ: -0.04 },
        { y: 0.34, rx: 0.69, rzFront: 0.57, rzBack: 0.61, centerZ: -0.05 },
        { y: 0.56, rx: 0.64, rzFront: 0.56, rzBack: 0.52, centerZ: 0.00 },
        { y: 0.76, rx: 0.54, rzFront: 0.52, rzBack: 0.43, centerZ: 0.04 },
        { y: 0.90, rx: 0.40, rzFront: 0.38, rzBack: 0.33, centerZ: 0.05 },
        { y: 0.98, rx: 0.01, rzFront: 0.01, rzBack: 0.01, centerZ: 0.04 },
      ],
      0.038
    );

    const bSkinTex = createPainterlyFrogSkin(
      {
        topHex: '#4f8b37',
        midHex: '#63a646',
        bellyHex: '#d2e29c',
        spotHex: 'rgba(28, 62, 22, 0.38)',
        stripeHex: 'rgba(22, 50, 18, 0.42)',
        seed: 101,
      },
      maxAniso
    );
    const bSkinMat = createStylizedMat(0x5b9b40, { map: bSkinTex, roughness: 0.62 });
    const bLimbMat = createStylizedMat(0x528f3a, { roughness: 0.64 });

    const bBody = new THREE.Mesh(bottomP.createGeometry(30, 18), bSkinMat);
    bBody.castShadow = true;
    bBody.receiveShadow = true;
    this.bottomFrog.add(bBody);

    const bEyes = addCuteEyes(this.bottomFrog, bottomP, bLimbMat, 0xffd158, 0.73, 0.56, 0.145, 0.020);
    addFlushSmile(this.bottomFrog, bottomP, 0.58, 0.48, 0.055, 0.014, 0x22401b);
    addFlushNostrils(this.bottomFrog, bottomP, 0.68, 0.16, 0.016, 0x284b20);
    addRosyCheeks(this.bottomFrog, bottomP, 0.61, 0.72, 0.052, 0xf28d88, 0.52);

    // Leaf collar + rear cape (d_clear = +0.022)
    const leafTex = createLeafTex(maxAniso);
    const leafMat = createStylizedMat(0x3b7629, { map: leafTex, roughness: 0.56, doubleSide: true });
    const collarPts: THREE.Vector3[] = [];
    for (let i = 0; i < 26; i++) {
      const th = (i / 26) * Math.PI * 2;
      collarPts.push(bottomP.sampleAtYAngle(0.54 + 0.03 * Math.cos(th), th, 0.022));
    }
    const collar = new THREE.Mesh(
      new THREE.TubeGeometry(new THREE.CatmullRomCurve3(collarPts, true), 34, 0.032, 8, true),
      leafMat
    );
    collar.castShadow = true;
    this.bottomFrog.add(collar);

    const clasp = new THREE.Mesh(new THREE.OctahedronGeometry(0.044, 0), createStylizedMat(0x28561d, { roughness: 0.48 }));
    clasp.position.copy(bottomP.sampleAtYAngle(0.55, 0, 0.032));
    this.bottomFrog.add(clasp);

    const capeShape = new THREE.Shape();
    capeShape.moveTo(0, 0);
    capeShape.bezierCurveTo(-0.34, -0.06, -0.44, -0.44, 0, -0.76);
    capeShape.bezierCurveTo(0.44, -0.44, 0.34, -0.06, 0, 0);
    const capeGeo = new THREE.ShapeGeometry(capeShape, 14);
    const capePos = capeGeo.attributes.position;
    for (let i = 0; i < capePos.count; i++) {
      const cx = capePos.getX(i);
      const cy = capePos.getY(i);
      capePos.setZ(i, -(cx * cx) * 0.48 + (cy * cy) * 0.20);
    }
    capeGeo.computeVertexNormals();
    const cape = new THREE.Mesh(capeGeo, leafMat);
    cape.position.copy(bottomP.sampleAtYAngle(0.56, Math.PI, 0.026));
    cape.rotation.x = 0.56;
    cape.castShadow = true;
    this.bottomFrog.add(cape);

    for (const side of [-1, 1] as const) {
      this.bottomThighs.push(
        buildHindLeg(this.bottomFrog, bottomP, side, bLimbMat, {
          hipY: 0.25,
          hipTheta: 2.02,
          hipSink: -0.082,
          kneeLift: 0.095,
          kneeOut: 0.145,
          kneeFwd: 0.235,
          ankleY: 0.046,
          ankleFwd: 0.030,
          ankleOut: 0.130,
          thighR: 0.146,
          kneeR: 0.100,
          calfR: 0.064,
          footScale: 1.08,
          footYaw: 0.40,
        })
      );
      buildFrontArm(this.bottomFrog, bottomP, side, bLimbMat, {
        shoulderY: 0.34,
        shoulderTheta: 0.72,
        shoulderSink: -0.064,
        elbowOut: 0.085,
        elbowDrop: 0.13,
        elbowFwd: 0.065,
        handY: 0.044,
        handOut: 0.035,
        handFwd: 0.145,
        upperR: 0.084,
        wristR: 0.058,
        handScale: 0.90,
        handYaw: 0.18,
      });
    }
    const groundMinY = enforceGroundContact(this.bottomFrog);
    this.towerPivot.add(this.bottomFrog);

    // ------------------------------------------------------------------------
    // 2. MIDDLE FROG — Teal Acrobat, Articulated Jaw, mouthAnchor, Scarf & Lantern
    // ------------------------------------------------------------------------
    const deltaComp1 = 0.036;
    const middleSeatY = bottomP.topY - deltaComp1;
    this.middleFrog.position.set(0, middleSeatY, 0.02);

    const midP = new FrogBodyProfile(
      [
        { y: 0.00, rx: 0.26, rzFront: 0.24, rzBack: 0.26, centerZ: -0.01 },
        { y: 0.14, rx: 0.44, rzFront: 0.38, rzBack: 0.40, centerZ: -0.02 },
        { y: 0.34, rx: 0.49, rzFront: 0.42, rzBack: 0.44, centerZ: -0.02 },
        { y: 0.56, rx: 0.43, rzFront: 0.40, rzBack: 0.36, centerZ: 0.02 },
        { y: 0.72, rx: 0.33, rzFront: 0.32, rzBack: 0.27, centerZ: 0.03 },
        { y: 0.80, rx: 0.01, rzFront: 0.01, rzBack: 0.01, centerZ: 0.02 },
      ],
      0.026
    );

    const mSkinTex = createPainterlyFrogSkin(
      {
        topHex: '#1f948c',
        midHex: '#33b3a6',
        bellyHex: '#e2efbf',
        spotHex: 'rgba(15, 76, 74, 0.36)',
        stripeHex: 'rgba(12, 62, 62, 0.40)',
        seed: 202,
      },
      maxAniso
    );
    const mSkinMat = createStylizedMat(0x2ea69b, { map: mSkinTex, roughness: 0.56 });
    const mLimbMat = createStylizedMat(0x269288, { roughness: 0.58 });

    const mBody = new THREE.Mesh(midP.createGeometry(28, 16), mSkinMat);
    mBody.castShadow = true;
    mBody.receiveShadow = true;
    this.middleFrog.add(mBody);

    const mEyes = addCuteEyes(this.middleFrog, midP, mLimbMat, 0xffd359, 0.61, 0.55, 0.120, 0.018);
    addFlushNostrils(this.middleFrog, midP, 0.56, 0.17, 0.013, 0x134a46);
    addRosyCheeks(this.middleFrog, midP, 0.51, 0.74, 0.044, 0xf28c88, 0.56);

    // Articulated Jaw + mouthAnchor strictly on middleFrog
    const jawPivotY = 0.486;
    const jawForwardReach = 0.112;
    const jawHalfThickness = 0.026;
    const maxJawAngle = 0.72;
    const mouthSurface = midP.sampleAtYAngle(jawPivotY, 0, 0.018);

    const cavityMat = createStylizedMat(0x471024, { roughness: 0.85, rim: false });
    this.middleMouthCavity = new THREE.Mesh(new THREE.SphereGeometry(0.115, 12, 10), cavityMat);
    this.middleMouthCavity.scale.set(1.55, 0.56, 0.48);
    this.middleMouthCavity.position.set(0, jawPivotY - 0.008, mouthSurface.z - 0.048);
    this.middleMouthCavity.visible = false;
    this.middleFrog.add(this.middleMouthCavity);

    const innerTongueMat = createStylizedMat(0xf26391, {
      emissive: 0x61132e,
      emissiveIntensity: 0.20,
      roughness: 0.38,
      rim: false,
    });
    this.middleInnerTongue = new THREE.Mesh(new THREE.SphereGeometry(0.068, 10, 8), innerTongueMat);
    this.middleInnerTongue.scale.set(1.20, 0.48, 1.10);
    this.middleInnerTongue.position.set(0, jawPivotY - 0.020, mouthSurface.z - 0.026);
    this.middleInnerTongue.visible = false;
    this.middleFrog.add(this.middleInnerTongue);

    const upperLipPts: THREE.Vector3[] = [];
    for (let i = 0; i <= 10; i++) {
      const u = (i / 10) * 2 - 1;
      upperLipPts.push(midP.sampleAtYAngle(jawPivotY + 0.004 - (1 - u * u) * 0.014, u * 0.46, 0.017));
    }
    this.middleFrog.add(
      new THREE.Mesh(
        new THREE.TubeGeometry(new THREE.CatmullRomCurve3(upperLipPts), 14, 0.012, 6, false),
        createStylizedMat(0x164c48, { roughness: 0.72, rim: false })
      )
    );

    this.middleJawPivot.position.set(0, jawPivotY, mouthSurface.z - 0.095);
    const jawPlate = new THREE.Mesh(
      new THREE.CylinderGeometry(0.145, 0.125, jawHalfThickness * 2, 12, 1, false, -Math.PI * 0.44, Math.PI * 0.88),
      createStylizedMat(0xd6e6b0, { roughness: 0.60, rimStrength: 0.20 })
    );
    jawPlate.scale.set(1.16, 1.0, 0.84);
    jawPlate.position.set(0, -0.008, 0.032);
    this.middleJawPivot.add(jawPlate);

    const jawRim = new THREE.Mesh(
      new THREE.TorusGeometry(0.132, 0.012, 6, 14, Math.PI * 0.80),
      createStylizedMat(0x195752, { roughness: 0.72, rim: false })
    );
    jawRim.rotation.x = Math.PI / 2;
    jawRim.rotation.z = Math.PI * 0.10;
    jawRim.position.set(0, 0.004, 0.030);
    this.middleJawPivot.add(jawRim);
    this.middleFrog.add(this.middleJawPivot);

    this.mouthAnchor.name = 'mouthAnchor';
    this.mouthAnchor.position.set(0, jawPivotY - 0.010, mouthSurface.z + 0.010);
    this.middleFrog.add(this.mouthAnchor);

    // Knitted Scarf (strictly cleared below open jaw)
    const scarfTex = createScarfTex(maxAniso);
    const scarfMat = createStylizedMat(0xd66424, { map: scarfTex, roughness: 0.76, rimStrength: 0.22 });
    const scarfFrontCenterY = 0.272;
    const scarfTubeRadius = 0.044;
    const scarfPts: THREE.Vector3[] = [];
    for (let i = 0; i < 28; i++) {
      const th = (i / 28) * Math.PI * 2;
      const sy = scarfFrontCenterY + 0.068 * Math.pow(Math.sin(th * 0.5), 2);
      scarfPts.push(midP.sampleAtYAngle(sy, th, 0.024));
    }
    const scarfMesh = new THREE.Mesh(
      new THREE.TubeGeometry(new THREE.CatmullRomCurve3(scarfPts, true), 36, scarfTubeRadius, 10, true),
      scarfMat
    );
    scarfMesh.castShadow = true;
    this.middleFrog.add(scarfMesh);

    const jawOpenMinY =
      jawPivotY - (jawForwardReach * Math.sin(maxJawAngle) + jawHalfThickness * Math.cos(maxJawAngle));
    const scarfTopY = scarfFrontCenterY + scarfTubeRadius;
    const jawScarf: JawScarfReport = {
      jawPivotY,
      jawOpenMinY,
      scarfFrontCenterY,
      scarfTubeRadius,
      scarfTopY,
      clearance: jawOpenMinY - scarfTopY,
    };

    // Flowing Rear Scarf Tail
    const knotPos = midP.sampleAtYAngle(0.34, Math.PI, 0.032);
    const scarfKnot = new THREE.Mesh(new THREE.SphereGeometry(0.064, 10, 8), scarfMat);
    scarfKnot.scale.set(1.25, 0.90, 0.85);
    scarfKnot.position.copy(knotPos);
    this.middleFrog.add(scarfKnot);

    this.scarfTailPivot.position.copy(knotPos);
    const tailGeo = createContinuousLimbGeo(
      [
        new THREE.Vector3(0, 0, 0),
        new THREE.Vector3(-0.04, -0.14, -0.12),
        new THREE.Vector3(-0.06, -0.32, -0.22),
      ],
      (u) => THREE.MathUtils.lerp(0.042, 0.056, u),
      12,
      8,
      () => 1.55
    );
    const tailMesh = new THREE.Mesh(tailGeo, scarfMat);
    tailMesh.castShadow = true;
    this.scarfTailPivot.add(tailMesh);
    this.middleFrog.add(this.scarfTailPivot);

    // Middle Limbs gripping curved bottom frog skull
    const midSeatRef = { profile: bottomP, seatY: middleSeatY };
    for (const side of [-1, 1] as const) {
      buildHindLeg(this.middleFrog, midP, side, mLimbMat, {
        hipY: 0.18,
        hipTheta: 1.98,
        hipSink: -0.072,
        kneeLift: 0.068,
        kneeOut: 0.095,
        kneeFwd: 0.155,
        ankleY: 0.035,
        ankleFwd: 0.015,
        ankleOut: 0.075,
        thighR: 0.096,
        kneeR: 0.068,
        calfR: 0.046,
        footScale: 0.70,
        footYaw: 0.42,
        lowerSeat: midSeatRef,
      });
    }
    buildFrontArm(this.middleFrog, midP, -1, mLimbMat, {
      shoulderY: 0.26,
      shoulderTheta: 0.86,
      shoulderSink: -0.060,
      elbowOut: 0.075,
      elbowDrop: 0.09,
      elbowFwd: 0.050,
      handY: 0.035,
      handOut: 0.035,
      handFwd: 0.090,
      upperR: 0.062,
      wristR: 0.046,
      handScale: 0.62,
      handYaw: 0.18,
      lowerSeat: midSeatRef,
    });

    // Right arm holding brass lantern pole
    const rArmAnchor = midP.sampleAtYAngle(0.32, 1.05, -0.060);
    const rArm = new THREE.Mesh(
      createContinuousLimbGeo(
        [new THREE.Vector3(0, 0, 0), new THREE.Vector3(0.14, 0.05, 0.08), new THREE.Vector3(0.28, 0.14, 0.12)],
        (u) => THREE.MathUtils.lerp(0.056, 0.044, u),
        12,
        8
      ),
      mLimbMat
    );
    rArm.position.copy(rArmAnchor);
    rArm.castShadow = true;
    this.middleFrog.add(rArm);

    const poleMat = createStylizedMat(0x704624, { roughness: 0.80, rimStrength: 0.18 });
    const brassMat = createStylizedMat(0xc99c3c, { roughness: 0.34, metalness: 0.58, rimStrength: 0.24 });
    const frameMat = createStylizedMat(0x8c622b, { roughness: 0.44, metalness: 0.45, rimStrength: 0.22 });
    const flameMat = createStylizedMat(0xfff1ae, {
      emissive: 0xffba42,
      emissiveIntensity: 1.45,
      roughness: 0.25,
      rim: false,
    });

    const handPos = rArmAnchor.clone().add(new THREE.Vector3(0.28, 0.14, 0.12));
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.020, 0.024, 0.30, 6), poleMat);
    pole.rotation.z = Math.PI / 2 - 0.12;
    pole.position.set(handPos.x + 0.08, handPos.y + 0.02, handPos.z);
    this.middleFrog.add(pole);

    this.lanternSwingGroup.position.set(handPos.x + 0.19, handPos.y + 0.01, handPos.z);
    const hook = new THREE.Mesh(new THREE.TorusGeometry(0.038, 0.010, 6, 12), brassMat);
    hook.position.y = -0.035;
    this.lanternSwingGroup.add(hook);

    const lCap = new THREE.Mesh(new THREE.ConeGeometry(0.138, 0.098, 6), frameMat);
    lCap.position.y = -0.115;
    this.lanternSwingGroup.add(lCap);

    const lGlass = new THREE.Mesh(
      new THREE.CylinderGeometry(0.085, 0.078, 0.165, 8),
      createStylizedMat(0xffe896, {
        emissive: 0xffa630,
        emissiveIntensity: 0.65,
        transparent: true,
        opacity: 0.45,
        rim: false,
      })
    );
    lGlass.position.y = -0.24;
    this.lanternSwingGroup.add(lGlass);

    const lBase = new THREE.Mesh(new THREE.CylinderGeometry(0.105, 0.115, 0.048, 6), frameMat);
    lBase.position.y = -0.335;
    this.lanternSwingGroup.add(lBase);

    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
      const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.19, 4), brassMat);
      bar.position.set(Math.cos(a) * 0.092, -0.24, Math.sin(a) * 0.092);
      this.lanternSwingGroup.add(bar);
    }

    this.lanternCore = new THREE.Mesh(new THREE.OctahedronGeometry(0.068, 0), flameMat);
    this.lanternCore.position.y = -0.24;
    this.lanternSwingGroup.add(this.lanternCore);

    this.lanternHalo = new THREE.Mesh(
      new THREE.SphereGeometry(0.24, 12, 10),
      new THREE.MeshBasicMaterial({
        color: 0xffca68,
        transparent: true,
        opacity: 0.14,
        depthWrite: false,
      })
    );
    this.lanternHalo.position.y = -0.24;
    this.lanternSwingGroup.add(this.lanternHalo);

    this.lanternLight = new THREE.PointLight(0xffcb78, 2.5, 15, 1.5);
    this.lanternLight.position.y = -0.24;
    this.lanternSwingGroup.add(this.lanternLight);

    this.middleFrog.add(this.lanternSwingGroup);
    this.towerPivot.add(this.middleFrog);

    // ------------------------------------------------------------------------
    // 3. TOP FROG — Cream Baby, Cute Blush, Mathematically Seated Hats & Parasols
    // ------------------------------------------------------------------------
    const deltaComp2 = 0.030;
    const topSeatY = middleSeatY + midP.topY - deltaComp2;
    this.topFrog.position.set(0, topSeatY, 0.04);

    const topP = new FrogBodyProfile(
      [
        { y: 0.00, rx: 0.20, rzFront: 0.18, rzBack: 0.20, centerZ: 0.00 },
        { y: 0.12, rx: 0.34, rzFront: 0.31, rzBack: 0.32, centerZ: -0.01 },
        { y: 0.28, rx: 0.36, rzFront: 0.33, rzBack: 0.33, centerZ: -0.01 },
        { y: 0.45, rx: 0.31, rzFront: 0.29, rzBack: 0.26, centerZ: 0.01 },
        { y: 0.58, rx: 0.22, rzFront: 0.21, rzBack: 0.19, centerZ: 0.01 },
        { y: 0.64, rx: 0.01, rzFront: 0.01, rzBack: 0.01, centerZ: 0.00 },
      ],
      0.018
    );

    const tSkinTex = createPainterlyFrogSkin(
      {
        topHex: '#f1e4c6',
        midHex: '#faf2dd',
        bellyHex: '#fff9eb',
        spotHex: 'rgba(176, 148, 106, 0.24)',
        stripeHex: 'rgba(164, 134, 92, 0.28)',
        speckleHex: 'rgba(255, 255, 255, 0.30)',
        seed: 303,
      },
      maxAniso
    );
    const tSkinMat = createStylizedMat(0xf5ebd2, { map: tSkinTex, roughness: 0.54, rimStrength: 0.22 });
    const tLimbMat = createStylizedMat(0xecdec0, { roughness: 0.58, rimStrength: 0.22 });

    const tBody = new THREE.Mesh(topP.createGeometry(26, 15), tSkinMat);
    tBody.castShadow = true;
    tBody.receiveShadow = true;
    this.topFrog.add(tBody);

    const tEyes = addCuteEyes(this.topFrog, topP, tLimbMat, 0xffd260, 0.48, 0.54, 0.098, 0.018);
    addFlushSmile(this.topFrog, topP, 0.37, 0.46, 0.036, 0.011, 0x8f6b54);
    addFlushNostrils(this.topFrog, topP, 0.44, 0.16, 0.010, 0x9c7b62);
    addRosyCheeks(this.topFrog, topP, 0.37, 0.74, 0.044, 0xf28d88, 0.65);

    const topSeatRef = { profile: midP, seatY: midP.topY - deltaComp2 };
    for (const side of [-1, 1] as const) {
      buildHindLeg(this.topFrog, topP, side, tLimbMat, {
        hipY: 0.14,
        hipTheta: 1.96,
        hipSink: -0.062,
        kneeLift: 0.052,
        kneeOut: 0.078,
        kneeFwd: 0.118,
        ankleY: 0.028,
        ankleFwd: 0.012,
        ankleOut: 0.060,
        thighR: 0.074,
        kneeR: 0.052,
        calfR: 0.036,
        footScale: 0.50,
        footYaw: 0.42,
        lowerSeat: topSeatRef,
      });
      buildFrontArm(this.topFrog, topP, side, tLimbMat, {
        shoulderY: 0.21,
        shoulderTheta: 0.88,
        shoulderSink: -0.058,
        elbowOut: 0.062,
        elbowDrop: 0.068,
        elbowFwd: 0.042,
        handY: 0.032,
        handOut: 0.028,
        handFwd: 0.068,
        upperR: 0.048,
        wristR: 0.036,
        handScale: 0.44,
        handYaw: 0.16,
        lowerSeat: topSeatRef,
      });
    }

    // Mathematically seated Hats + Glasses
    const acornSol = solveHatSeat(topP, tEyes.eyeTopY, 0.26, 0.22, 0.048);
    const leafSol = solveHatSeat(topP, tEyes.eyeTopY, 0.30, 0.20, 0.048);
    const mushSol = solveHatSeat(topP, tEyes.eyeTopY, 0.34, 0.20, 0.048);
    const crownSol = solveHatSeat(topP, tEyes.eyeTopY, 0.20, 0.18, 0.046);

    const hatAcorn = new THREE.Group();
    hatAcorn.position.set(0, acornSol.yHat, acornSol.zHat);
    hatAcorn.rotation.x = acornSol.tiltX;
    const acornMat = createStylizedMat(0x7c4b26, { map: createAcornTex(maxAniso), roughness: 0.78 });
    const acornCap = new THREE.Mesh(new THREE.SphereGeometry(0.26, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.56), acornMat);
    acornCap.scale.set(1.06, 0.82, 1.06);
    acornCap.position.y = -0.015;
    acornCap.castShadow = true;
    hatAcorn.add(acornCap);
    const acornRim = new THREE.Mesh(
      new THREE.TorusGeometry(0.245, 0.030, 8, 20),
      createStylizedMat(0x5c3315, { roughness: 0.82 })
    );
    acornRim.rotation.x = Math.PI / 2;
    acornRim.position.y = 0.002;
    hatAcorn.add(acornRim);
    const acornStem = new THREE.Mesh(
      new THREE.CylinderGeometry(0.016, 0.028, 0.11, 6),
      createStylizedMat(0x4b2810, { roughness: 0.86 })
    );
    acornStem.position.set(0, 0.225, -0.01);
    acornStem.rotation.z = 0.18;
    hatAcorn.add(acornStem);
    this.topFrog.add(hatAcorn);

    const hatLeaf = new THREE.Group();
    hatLeaf.position.set(0, leafSol.yHat, leafSol.zHat);
    hatLeaf.rotation.x = leafSol.tiltX;
    const beret = new THREE.Mesh(
      new THREE.SphereGeometry(0.30, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.54),
      createStylizedMat(0x3f8431, { map: leafTex, roughness: 0.56 })
    );
    beret.scale.set(1.16, 0.58, 1.14);
    beret.position.y = -0.01;
    hatLeaf.add(beret);
    const beretBand = new THREE.Mesh(
      new THREE.TorusGeometry(0.245, 0.028, 8, 20),
      createStylizedMat(0x285a20, { roughness: 0.68 })
    );
    beretBand.rotation.x = Math.PI / 2;
    hatLeaf.add(beretBand);
    const sprout = new THREE.Mesh(
      new THREE.CylinderGeometry(0.014, 0.022, 0.10, 6),
      createStylizedMat(0x2a5c1d, { roughness: 0.7 })
    );
    sprout.position.set(0, 0.18, 0);
    sprout.rotation.z = -0.22;
    hatLeaf.add(sprout);
    this.topFrog.add(hatLeaf);

    const hatMush = new THREE.Group();
    hatMush.position.set(0, mushSol.yHat, mushSol.zHat);
    hatMush.rotation.x = mushSol.tiltX;
    const mCap = new THREE.Mesh(
      new THREE.SphereGeometry(0.34, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.56),
      createStylizedMat(0xc83930, { roughness: 0.48 })
    );
    mCap.scale.set(1.06, 0.76, 1.06);
    mCap.position.y = -0.01;
    hatMush.add(mCap);
    const mGill = new THREE.Mesh(
      new THREE.CylinderGeometry(0.24, 0.25, 0.048, 14),
      createStylizedMat(0xf4e8c4, { roughness: 0.78 })
    );
    mGill.position.y = 0.004;
    hatMush.add(mGill);
    const spotMat = createStylizedMat(0xfff5e0, { roughness: 0.65 });
    [
      [0, 0.23, 0.03, 0.062],
      [0.21, 0.14, 0.14, 0.048],
      [-0.21, 0.14, 0.14, 0.048],
      [0.18, 0.15, -0.16, 0.048],
      [-0.18, 0.15, -0.16, 0.048],
    ].forEach(([sx, sy, sz, sr]) => {
      const sp = new THREE.Mesh(new THREE.SphereGeometry(sr, 8, 6), spotMat);
      sp.scale.set(1, 0.48, 1);
      sp.position.set(sx, sy, sz);
      hatMush.add(sp);
    });
    this.topFrog.add(hatMush);

    const hatCrown = new THREE.Group();
    hatCrown.position.set(0, crownSol.yHat, crownSol.zHat);
    hatCrown.rotation.x = crownSol.tiltX;
    const goldMat = createStylizedMat(0xf2c230, {
      roughness: 0.28,
      metalness: 0.66,
      emissive: 0x3b2400,
      emissiveIntensity: 0.18,
    });
    const cBand = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.225, 0.095, 16), goldMat);
    cBand.position.y = 0.038;
    hatCrown.add(cBand);
    const gemMat = createStylizedMat(0xe63646, { emissive: 0x5c0c14, emissiveIntensity: 0.45, roughness: 0.22 });
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      const spike = new THREE.Mesh(new THREE.ConeGeometry(0.052, 0.125, 5), goldMat);
      spike.position.set(Math.sin(a) * 0.185, 0.135, Math.cos(a) * 0.185);
      hatCrown.add(spike);
      const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.025, 0), gemMat);
      gem.position.set(Math.sin(a) * 0.222, 0.045, Math.cos(a) * 0.222);
      hatCrown.add(gem);
    }
    this.topFrog.add(hatCrown);

    const hatGlasses = new THREE.Group();
    const glassesLensZ = tEyes.pupilFrontZ + 0.038;
    const gFrameMat = createStylizedMat(0x283230, { roughness: 0.34, metalness: 0.48 });
    const gLensMat = createStylizedMat(0x4dd6f0, {
      transparent: true,
      opacity: 0.42,
      roughness: 0.14,
      metalness: 0.25,
      rim: false,
    });
    const leftEyePos = topP.sampleAtYAngle(0.48, -0.54, 0.018);
    const rightEyePos = topP.sampleAtYAngle(0.48, 0.54, 0.018);
    const lensHalfX = (Math.abs(leftEyePos.x) + Math.abs(rightEyePos.x)) * 0.5;
    for (const side of [-1, 1] as const) {
      const lx = side * lensHalfX;
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.098, 0.015, 8, 18), gFrameMat);
      ring.position.set(lx, 0.48, glassesLensZ);
      hatGlasses.add(ring);
      const lens = new THREE.Mesh(new THREE.CircleGeometry(0.088, 14), gLensMat);
      lens.position.set(lx, 0.48, glassesLensZ);
      hatGlasses.add(lens);
      const temple = new THREE.Mesh(
        createContinuousLimbGeo(
          [
            new THREE.Vector3(lx + side * 0.095, 0.48, glassesLensZ - 0.005),
            new THREE.Vector3(lx + side * 0.105, 0.48, glassesLensZ - 0.14),
            new THREE.Vector3(side * 0.28, 0.45, -0.02),
          ],
          () => 0.011,
          8,
          6
        ),
        gFrameMat
      );
      hatGlasses.add(temple);
    }
    const bridge = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, lensHalfX * 0.9, 6), gFrameMat);
    bridge.rotation.z = Math.PI / 2;
    bridge.position.set(0, 0.495, glassesLensZ);
    hatGlasses.add(bridge);
    this.topFrog.add(hatGlasses);

    this.hatGroups = {
      none: hatAcorn,
      leaf: hatLeaf,
      mushroom: hatMush,
      crown: hatCrown,
      glasses: hatGlasses,
    };

    // Gliding Leaf Parachute + Offset Lily Parasol (hidden during idle!)
    this.leafParachute.position.set(0, 0.86, 0);
    const paraMat = createStylizedMat(0x469238, { map: leafTex, roughness: 0.56, doubleSide: true });
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
      const leaf = new THREE.Mesh(new THREE.CircleGeometry(0.46, 10), paraMat);
      leaf.scale.set(1.2, 0.72, 1);
      leaf.rotation.x = -Math.PI / 2 + 0.24;
      leaf.rotation.z = a;
      leaf.position.set(Math.cos(a) * 0.26, 0.10, Math.sin(a) * 0.26);
      this.leafParachute.add(leaf);
    }
    this.leafParachute.visible = false;
    this.topFrog.add(this.leafParachute);

    this.lilyParasolGroup.position.set(0.32, 0.22, -0.34);
    const stemCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0.06, 0.44, -0.05),
      new THREE.Vector3(-0.08, 0.82, 0.02),
    ]);
    this.lilyParasolGroup.add(
      new THREE.Mesh(
        new THREE.TubeGeometry(stemCurve, 12, 0.018, 6, false),
        createStylizedMat(0x2c6824, { roughness: 0.65 })
      )
    );
    this.lilyCanopyPivot.position.set(-0.08, 0.84, 0.02);
    const canopy = new THREE.Mesh(new THREE.CircleGeometry(0.48, 16, 0.22, Math.PI * 1.88), paraMat);
    canopy.rotation.x = -Math.PI / 2;
    this.lilyCanopyPivot.add(canopy);
    this.lilyParasolGroup.add(this.lilyCanopyPivot);
    this.lilyParasolGroup.visible = false;
    this.topFrog.add(this.lilyParasolGroup);

    this.towerPivot.add(this.topFrog);

    // Tongue beam & tip (world space under root parent, anchored to middleFrog.mouthAnchor)
    const tongueMat = createStylizedMat(0xf05c8c, {
      emissive: 0x6b1434,
      emissiveIntensity: 0.25,
      roughness: 0.34,
      rim: false,
    });
    this.tongueBeam = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.058, 1, 10), tongueMat);
    this.tongueBeam.visible = false;
    this.tongueTip = new THREE.Mesh(new THREE.SphereGeometry(0.098, 10, 8), tongueMat);
    this.tongueTip.visible = false;

    this.eyeGroups = [bEyes.eyeGroups, mEyes.eyeGroups, tEyes.eyeGroups];
    this.restTopY = this.topFrog.position.y;
    this.restLanternY = this.lanternSwingGroup.position.y;

    this.metrics = {
      bottomHeight: bottomP.topY,
      middleHeight: midP.topY,
      topHeight: topP.topY,
      middleSeatY,
      topSeatY,
      deltaComp1,
      deltaComp2,
      bottomEyeTopY: bEyes.eyeTopY,
      middleEyeTopY: mEyes.eyeTopY,
      topEyeTopY: tEyes.eyeTopY,
      topPupilFrontZ: tEyes.pupilFrontZ,
      glassesLensZ,
      jawScarf,
      hatSolutions: { none: acornSol, leaf: leafSol, mushroom: mushSol, crown: crownSol },
      groundMinY,
    };

    this.setHat(this.activeHat);
    this.setCaveMode(Boolean(options?.caveMode));

    if (options?.scene) {
      options.scene.add(this.root);
      options.scene.add(this.tongueBeam);
      options.scene.add(this.tongueTip);
    }
  }

  /** Attach tongue meshes into a scene if scene was not supplied to constructor. */
  public attachToScene(scene: THREE.Scene): void {
    if (!this.root.parent) scene.add(this.root);
    if (!this.tongueBeam.parent) scene.add(this.tongueBeam);
    if (!this.tongueTip.parent) scene.add(this.tongueTip);
  }

  /** Switch top frog cosmetic hat or glasses. */
  public setHat(hat: FrogCosmeticHat): void {
    this.activeHat = hat;
    (Object.keys(this.hatGroups) as FrogCosmeticHat[]).forEach((k) => {
      this.hatGroups[k].visible = k === hat;
    });
  }

  /** Day lantern: soft (2.5 / 15m). Cave lantern: strong (14 / 28m). */
  public setCaveMode(enabled: boolean): void {
    this.lanternLight.intensity = enabled ? 14.0 : 2.5;
    this.lanternLight.distance = enabled ? 28.0 : 15.0;
    (this.lanternHalo.material as THREE.MeshBasicMaterial).opacity = enabled ? 0.34 : 0.14;
  }

  public setIdleVariant(variant: HeroIdleVariant): void {
    this.idleVariant = variant;
  }

  public setJawOpen(open: boolean): void {
    this.forceJawOpen = open;
  }

  public setGliding(gliding: boolean): void {
    this.isGliding = gliding;
  }

  /** Trigger cushioned spring landing squash (strength in [0.1, 1.0]). */
  public triggerLandSquash(strength = 0.65): void {
    const s = THREE.MathUtils.clamp(strength, 0.1, 1.0);
    this.landSquash = Math.max(this.landSquash, s);
    this.squashVel -= s * 3.4;
  }

  /**
   * Apply a bidirectional squash-and-stretch impulse to the spring-damper.
   * Positive impulse = joyful vertical stretch (jump takeoff / mushroom bounce).
   * Negative impulse = cozy belly squash (landing cushion / crouch tap).
   */
  public triggerSquashImpulse(impulse: number): void {
    const clamped = THREE.MathUtils.clamp(impulse, -6.5, 6.8);
    this.squashVel += clamped * 0.62;
    if (clamped < -0.6) {
      this.landSquash = Math.max(this.landSquash, THREE.MathUtils.clamp(Math.abs(clamped) * 0.14, 0.12, 0.85));
    }
  }

  /** Returns the world-space origin of the middle frog's mouth for tongue launching. */
  public getMouthWorldPosition(out = new THREE.Vector3()): THREE.Vector3 {
    this.root.updateMatrixWorld(true);
    return this.mouthAnchor.getWorldPosition(out);
  }

  /** Launch the tongue strictly from the middle (teal) frog's articulated mouth. */
  public launchTongue(worldTarget: THREE.Vector3, duration = 0.44): void {
    this.tongue.active = true;
    this.tongue.timer = 0;
    this.tongue.duration = Math.max(0.18, duration);
    this.tongue.worldTarget.copy(worldTarget);
  }

  /**
   * Optional built-in kinematic platformer step for quick integration or standalone testing.
   * For custom physics engines, set `velocity`/`isGrounded` externally and call `update(dt, state)`.
   */
  public stepPhysics(dt: number, input: FrogInputState, groundY = 0): void {
    const safeDt = Math.min(dt, 0.05);
    const moveSpeed = 6.2;
    const gravity = this.isGliding && this.velocity.y < 0 ? -5.8 : -24.0;

    const len = Math.hypot(input.moveX, input.moveZ);
    const nx = len > 1e-4 ? input.moveX / Math.max(1, len) : 0;
    const nz = len > 1e-4 ? input.moveZ / Math.max(1, len) : 0;

    const accel = this.isGrounded ? 18 : 9;
    this.velocity.x = THREE.MathUtils.lerp(this.velocity.x, nx * moveSpeed, Math.min(1, safeDt * accel));
    this.velocity.z = THREE.MathUtils.lerp(this.velocity.z, nz * moveSpeed, Math.min(1, safeDt * accel));

    if (len > 0.08) {
      const targetYaw = Math.atan2(nx, nz);
      let diff = targetYaw - this.facingYaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      this.facingYaw += diff * Math.min(1, safeDt * 12);
      this.root.rotation.y = this.facingYaw;
    }

    if (input.jumpPressed && this.isGrounded) {
      this.velocity.y = 9.4;
      this.isGrounded = false;
      this.triggerSquashImpulse(4.4);
    }

    this.isGliding = Boolean(input.glideHeld) && !this.isGrounded && this.velocity.y < 0.2;
    this.velocity.y += gravity * safeDt;
    if (this.isGliding && this.velocity.y < -2.6) {
      this.velocity.y = -2.6;
    }

    this.root.position.addScaledVector(this.velocity, safeDt);

    if (this.root.position.y <= groundY) {
      if (!this.isGrounded && this.velocity.y < -2.5) {
        this.triggerLandSquash(THREE.MathUtils.clamp(-this.velocity.y / 14, 0.25, 0.9));
      }
      this.root.position.y = groundY;
      this.velocity.y = 0;
      this.isGrounded = true;
      this.isGliding = false;
    }

    this.update(safeDt, {
      horizontalSpeed: Math.hypot(this.velocity.x, this.velocity.z),
      verticalVelocity: this.velocity.y,
      isGrounded: this.isGrounded,
      isGliding: this.isGliding,
      crouchCharge: input.crouchHeld && this.isGrounded ? 1.0 : 0.0,
    });
  }

  /**
   * Per-frame animation update:
   * - Cute, silky-smooth blended walking waddle-hop (zero hard snapping)
   * - Bidirectional spring-damper squash & stretch on takeoff, bounce, crouch & landing
   * - 3 Genshin-style idle animations + natural double blinking when standing still
   * - Articulated middle jaw & snappy tongue projectile
   * - Secondary spring motion on scarf, brass lantern & gliding canopy
   */
  public update(dt: number, state?: FrogMotionState): void {
    const safeDt = Math.min(Math.max(dt, 0), 0.05);
    this.elapsed += safeDt;
    const t = this.elapsed;

    const rawHSpeed = state?.horizontalSpeed ?? Math.hypot(this.velocity.x, this.velocity.z);
    const rawVVel = state?.verticalVelocity ?? this.velocity.y;
    const grounded = state?.isGrounded ?? this.isGrounded;
    const gliding = state?.isGliding ?? this.isGliding;
    const crouchTarget = THREE.MathUtils.clamp(state?.crouchCharge ?? 0, 0, 1);

    // Smooth input signals for silky transitions
    this.smoothedSpeed = THREE.MathUtils.damp(this.smoothedSpeed, rawHSpeed, 12, safeDt);
    this.smoothedVy = THREE.MathUtils.damp(this.smoothedVy, rawVVel, 14, safeDt);
    const moveTarget = grounded && !gliding && rawHSpeed > 0.22 ? THREE.MathUtils.clamp((rawHSpeed - 0.15) / 3.2, 0.22, 1.0) : 0;
    this.moveBlend = THREE.MathUtils.damp(this.moveBlend, moveTarget, 11, safeDt);
    this.airBlend = THREE.MathUtils.damp(this.airBlend, !grounded && !gliding ? 1 : 0, 14, safeDt);
    this.glideBlend = THREE.MathUtils.damp(this.glideBlend, gliding ? 1 : 0, 10, safeDt);
    this.crouchBlend = THREE.MathUtils.damp(this.crouchBlend, crouchTarget, 15, safeDt);

    // Bidirectional spring-damper for squash/stretch (takeoff pop + cushioned landing rebound)
    const sqK = 195;
    const sqC = 17.5;
    const sqForce = -sqK * this.squashOffset - sqC * this.squashVel;
    this.squashVel += sqForce * safeDt;
    this.squashOffset += this.squashVel * safeDt;
    this.squashOffset = THREE.MathUtils.clamp(this.squashOffset, -0.34, 0.34);
    if (Math.abs(this.squashOffset) < 0.001 && Math.abs(this.squashVel) < 0.002) {
      this.squashOffset = 0;
      this.squashVel = 0;
    }

    // Legacy landSquash gentle decay (kept in sync if triggered directly)
    if (this.landSquash > 0.001 || Math.abs(this.landSquashVel) > 0.001) {
      const springF = -150 * this.landSquash - 19 * this.landSquashVel;
      this.landSquashVel += springF * safeDt;
      this.landSquash += this.landSquashVel * safeDt;
      if (Math.abs(this.landSquash) < 0.002 && Math.abs(this.landSquashVel) < 0.002) {
        this.landSquash = 0;
        this.landSquashVel = 0;
      }
    }

    this.leafParachute.visible = gliding || this.glideBlend > 0.08;
    this.lilyParasolGroup.visible = gliding || this.glideBlend > 0.08;

    let idleJawBonus = 0;
    let bEyeY = evaluateBlink(t, 0.3);
    let mEyeY = evaluateBlink(t, 1.5);
    let tEyeY = evaluateBlink(t, 2.7);

    // ------------------------------------------------------------------
    // 1. IDLE POSE (3 Genshin-style idle clips + cozy breathing)
    // ------------------------------------------------------------------
    const idleWeight = THREE.MathUtils.clamp(
      1 - Math.max(this.moveBlend, this.airBlend, this.glideBlend, this.crouchBlend * 0.7),
      0,
      1,
    );
    if (grounded && !gliding && rawHSpeed <= 0.25 && crouchTarget < 0.05) {
      this.idleTimer += safeDt;
    } else {
      this.idleTimer = THREE.MathUtils.damp(this.idleTimer, 0, 6, safeDt);
    }
    const it = this.idleTimer;
    const breathe = Math.sin(t * 2.35) * 0.020;

    let iSy = 1 + breathe;
    let iBPitch = 0;
    let iBYaw = 0;
    let iMPitch = 0;
    let iMYaw = 0;
    let iMRoll = Math.sin(t * 1.45) * 0.014;
    let iTPitch = 0;
    let iTYaw = 0;
    let iTRoll = Math.sin(t * 1.45 + 0.55) * 0.022;
    let iTBounce = Math.sin(t * 2.35 - 0.5) * 0.006;
    let iScarfX = 0.08 + Math.sin(t * 2.8) * 0.07;
    let iLanternZ = Math.sin(t * 2.0) * 0.065;
    let iLanternLift = 0;

    if (idleWeight > 0.01 && it > 0.05) {
      let w1 = 0, u1 = 0, w2 = 0, u2 = 0, w3 = 0, u3 = 0;
      if (this.idleVariant === 'idle1') {
        w1 = 1;
        u1 = (it % 4.4) / 4.4;
      } else if (this.idleVariant === 'idle2') {
        w2 = 1;
        u2 = (it % 4.8) / 4.8;
      } else if (this.idleVariant === 'idle3') {
        w3 = 1;
        u3 = (it % 4.0) / 4.0;
      } else {
        const cyc = it % 16.5;
        if (cyc >= 1.5 && cyc < 5.9) {
          u1 = (cyc - 1.5) / 4.4;
          w1 = windowEnv(u1, 0, 1, 0.14);
        } else if (cyc >= 7.1 && cyc < 11.9) {
          u2 = (cyc - 7.1) / 4.8;
          w2 = windowEnv(u2, 0, 1, 0.14);
        } else if (cyc >= 12.6 && cyc < 16.2) {
          u3 = (cyc - 12.6) / 3.6;
          w3 = windowEnv(u3, 0, 1, 0.14);
        }
      }

      if (w1 > 0.001) {
        const env = windowEnv(u1, 0, 1, 0.16) * w1 * idleWeight;
        const sweep = Math.sin(u1 * Math.PI * 2);
        iTYaw += sweep * 0.42 * env;
        iTPitch += (-0.08 + Math.sin(u1 * Math.PI * 4) * 0.05) * env;
        iTRoll += -sweep * 0.09 * env;
        iMYaw += sweep * 0.18 * env;
        iLanternZ += (0.20 + sweep * 0.16) * env;
        iLanternLift += 0.04 * Math.sin(u1 * Math.PI) * env;
        iBYaw += sweep * 0.06 * env;
        iScarfX += 0.09 * Math.abs(sweep) * env;
      }
      if (w2 > 0.001) {
        const drowsy = windowEnv(u2, 0.04, 0.68, 0.18) * w2 * idleWeight;
        const startle = windowEnv(u2, 0.66, 0.94, 0.12) * w2 * idleWeight;
        const nod = Math.sin(THREE.MathUtils.clamp((u2 - 0.06) / 0.60, 0, 1) * Math.PI);
        iTPitch += 0.28 * nod * drowsy;
        iTRoll += Math.sin(u2 * Math.PI * 3) * 0.10 * drowsy;
        iMPitch += 0.07 * nod * drowsy;
        tEyeY = Math.min(tEyeY, 1 - 0.78 * nod * drowsy);
        const pop = Math.sin(THREE.MathUtils.clamp((u2 - 0.66) / 0.28, 0, 1) * Math.PI);
        iTBounce += 0.10 * pop * startle;
        iTPitch += -0.12 * pop * startle;
        iMRoll += Math.sin((u2 - 0.66) * Math.PI * 9) * 0.07 * startle;
        iSy += -0.05 * Math.sin(THREE.MathUtils.clamp((u2 - 0.78) / 0.16, 0, 1) * Math.PI) * startle;
        iLanternZ += Math.sin((u2 - 0.66) * Math.PI * 8) * 0.18 * startle;
        if (startle > 0.2) tEyeY = Math.max(tEyeY, 1 + 0.08 * pop);
      }
      if (w3 > 0.001) {
        const env = windowEnv(u3, 0, 1, 0.15) * w3 * idleWeight;
        const beat1 = Math.max(0, Math.sin(u3 * Math.PI * 4));
        const beat2 = Math.max(0, Math.sin((u3 - 0.08) * Math.PI * 4));
        const beat3 = Math.max(0, Math.sin((u3 - 0.16) * Math.PI * 4));
        iSy += (beat1 * 0.065 - 0.025) * env;
        iBPitch += -0.04 * beat1 * env;
        iMRoll += Math.sin(u3 * Math.PI * 4) * 0.085 * env;
        iTBounce += beat3 * 0.11 * env;
        iTRoll += -Math.sin(u3 * Math.PI * 4) * 0.12 * env;
        iLanternZ += (0.22 * Math.sin(u3 * Math.PI * 4) + 0.10) * env;
        iLanternLift += 0.06 * beat2 * env;
        iScarfX += (0.28 * beat2 + 0.12) * env;
        idleJawBonus += 0.20 * beat2 * env;
      }
    }

    // ------------------------------------------------------------------
    // 2. CUTE SMOOTH WALKING / WADDLE-HOP (grounded locomotion)
    // ------------------------------------------------------------------
    // Smooth continuous cadence — gentler & bouncier than a stiff piston hop
    const speedFactor = THREE.MathUtils.clamp(this.smoothedSpeed / 7.5, 0, 1.25);
    const gaitRate = 1.05 + this.smoothedSpeed * 0.14;
    if (this.moveBlend > 0.01) {
      this.hopPhase = (this.hopPhase + safeDt * gaitRate * Math.PI * 2) % (Math.PI * 2);
    }
    const ph = this.hopPhase;
    // Two soft pitter-patter bounces per full left-right waddle stride
    const bounceArc = Math.abs(Math.sin(ph)); // smooth 0..1..0
    const softHop = Math.pow(bounceArc, 0.82); // plump rounded airtime feel
    const strideSin = Math.sin(ph); // -1..+1 alternating waddle

    const wLift = softHop * (0.09 + 0.11 * speedFactor) * (1 - this.crouchBlend * 0.65);
    const wSy = 1.0 + (softHop * 0.095 - 0.048) * (1 - this.crouchBlend * 0.5);
    const wForwardLean = (0.055 + 0.075 * speedFactor) * (1 - this.crouchBlend * 0.45);
    const wRollBottom = strideSin * 0.055 * (0.65 + 0.35 * speedFactor);
    const wRollMiddle = Math.sin(ph - 0.42) * 0.068 * (0.65 + 0.35 * speedFactor);
    const wRollTop = Math.sin(ph - 0.88) * 0.095 * (0.65 + 0.35 * speedFactor);
    const wTopBounce = Math.sin(ph * 2 - 0.75) * 0.024 * (0.6 + 0.4 * speedFactor);
    const wScarfX = 0.22 + 0.28 * speedFactor + Math.sin(ph * 2 - 0.55) * 0.12;
    const wLanternZ = Math.sin(ph - 0.65) * (0.18 + 0.10 * speedFactor);

    // ------------------------------------------------------------------
    // 3. AIRBORNE JUMP / FALL POSE (smooth stretch + expressive tilt)
    // ------------------------------------------------------------------
    const vyNorm = THREE.MathUtils.clamp(this.smoothedVy / 10.5, -1.15, 1.15);
    const aSy = 1.0 + vyNorm * 0.14 - Math.abs(vyNorm) * 0.03; // tall on takeoff, round at apex, sleek falling
    const aLegL = THREE.MathUtils.clamp(vyNorm * 0.42, -0.22, 0.48);
    const aLegR = THREE.MathUtils.clamp(vyNorm * 0.42 - 0.06, -0.24, 0.46);
    const aPitchBottom = -vyNorm * 0.07;
    const aPitchMiddle = -vyNorm * 0.11;
    const aPitchTop = -vyNorm * 0.16;
    const aScarfX = 0.38 + THREE.MathUtils.clamp(-vyNorm * 0.36, -0.18, 0.42);
    const aLanternZ = Math.sin(t * 5.2) * 0.14 - vyNorm * 0.10;

    // ------------------------------------------------------------------
    // 4. GLIDE POSE (soft floating sway with leaf canopy)
    // ------------------------------------------------------------------
    const gLift = Math.sin(t * 2.8) * 0.055;
    const gRoll = Math.sin(t * 2.2) * 0.075;
    const gScarfX = 0.54 + Math.sin(t * 7.0) * 0.16;
    const gLanternZ = -gRoll * 0.75 + Math.sin(t * 2.8) * 0.09;

    // ------------------------------------------------------------------
    // 5. BLEND ALL STATES SMOOTHLY (zero snapping!)
    // ------------------------------------------------------------------
    const mb = this.moveBlend;
    const ab = this.airBlend;
    const gb = this.glideBlend;
    const cb = this.crouchBlend;

    let towerLift = 0;
    towerLift = THREE.MathUtils.lerp(towerLift, wLift, mb);
    towerLift = THREE.MathUtils.lerp(towerLift, 0, ab);
    towerLift = THREE.MathUtils.lerp(towerLift, gLift, gb);
    this.prevTowerLift = THREE.MathUtils.damp(this.prevTowerLift, towerLift, 16, safeDt);

    let sy = iSy;
    sy = THREE.MathUtils.lerp(sy, wSy, mb);
    sy = THREE.MathUtils.lerp(sy, aSy, ab);
    sy = THREE.MathUtils.lerp(sy, 1.02 + Math.sin(t * 2.6) * 0.025, gb);

    // Apply anticipation crouch charge smoothly if held
    sy *= 1 - 0.18 * cb;

    // Apply bidirectional spring-damper squash/stretch cleanly on top
    const springMul = THREE.MathUtils.clamp(1 + this.squashOffset, 0.72, 1.30);
    const landLegacyMul = THREE.MathUtils.clamp(1 - this.landSquash * 0.12, 0.85, 1.08);
    sy = THREE.MathUtils.clamp(sy * springMul * landLegacyMul, 0.68, 1.32);
    const invXZ = 1 / Math.sqrt(sy);

    // Forward lean & gentle waddle rolls
    const towerPitch = THREE.MathUtils.lerp(
      THREE.MathUtils.lerp(0, wForwardLean, mb),
      aPitchBottom * 0.35,
      ab,
    );
    const bPitch = THREE.MathUtils.lerp(iBPitch, 0, mb) * (1 - ab) + aPitchBottom * ab;
    const bYaw = iBYaw * (1 - mb * 0.7);
    const bRoll = wRollBottom * mb + gRoll * gb * 0.45;

    const mPitch = THREE.MathUtils.lerp(iMPitch, wForwardLean * 0.28, mb) * (1 - ab) + aPitchMiddle * ab;
    const mYaw = iMYaw * (1 - mb * 0.8);
    const mRoll = THREE.MathUtils.lerp(iMRoll, wRollMiddle, mb) * (1 - gb) + gRoll * 0.6 * gb;

    const tPitch = THREE.MathUtils.lerp(iTPitch, wForwardLean * 0.18, mb) * (1 - ab) + aPitchTop * ab;
    const tYaw = iTYaw * (1 - mb * 0.85);
    const tRoll = THREE.MathUtils.lerp(iTRoll, wRollTop, mb) * (1 - gb) - gRoll * 0.45 * gb;

    const tBounce = THREE.MathUtils.lerp(iTBounce, wTopBounce, mb) * (1 - ab) + THREE.MathUtils.clamp(-vyNorm * 0.025, -0.04, 0.03) * ab;

    // Alternating playful hind-leg kicks (soft, rounded, frog-like)
    const wLegL = Math.max(-0.22, Math.sin(ph) * 0.34) * (1 - cb * 0.5);
    const wLegR = Math.max(-0.22, Math.sin(ph + Math.PI) * 0.34) * (1 - cb * 0.5);
    const legL = THREE.MathUtils.lerp(0, wLegL, mb) * (1 - ab) + aLegL * ab;
    const legR = THREE.MathUtils.lerp(0, wLegR, mb) * (1 - ab) + aLegR * ab;

    // Secondary motion: scarf & brass lantern pendulum follow-through
    const targetScarfX = THREE.MathUtils.lerp(
      THREE.MathUtils.lerp(THREE.MathUtils.lerp(iScarfX, wScarfX, mb), aScarfX, ab),
      gScarfX,
      gb,
    );
    this.prevScarfX = THREE.MathUtils.damp(this.prevScarfX, targetScarfX, 11, safeDt);

    const targetLanternZ = THREE.MathUtils.lerp(
      THREE.MathUtils.lerp(THREE.MathUtils.lerp(iLanternZ, wLanternZ, mb), aLanternZ, ab),
      gLanternZ,
      gb,
    );
    const lForce = -95 * (this.prevLanternZ - targetLanternZ) - 11 * this.lanternVelZ;
    this.lanternVelZ += lForce * safeDt;
    this.prevLanternZ += this.lanternVelZ * safeDt;

    // Apply transforms cleanly
    this.towerPivot.position.set(0, this.prevTowerLift, 0);
    this.towerPivot.rotation.set(towerPitch, 0, gRoll * gb);
    this.towerPivot.scale.set(invXZ, sy, invXZ);

    this.bottomFrog.rotation.set(bPitch, bYaw, bRoll);
    this.middleFrog.rotation.set(mPitch, mYaw, mRoll);
    this.topFrog.rotation.set(tPitch, tYaw, tRoll);
    this.topFrog.position.y = this.restTopY + tBounce;

    if (this.bottomThighs[0]) this.bottomThighs[0].rotation.x = legL;
    if (this.bottomThighs[1]) this.bottomThighs[1].rotation.x = legR;

    this.scarfTailPivot.rotation.x = this.prevScarfX;
    this.lanternSwingGroup.rotation.z = this.prevLanternZ;
    this.lanternSwingGroup.position.y = this.restLanternY + iLanternLift * (1 - mb);

    if (gliding || this.glideBlend > 0.05) {
      this.leafParachute.rotation.y = Math.sin(t * 2.0) * 0.18;
      this.lilyCanopyPivot.rotation.z = Math.sin(t * 2.6) * 0.09;
      this.leafParachute.scale.setScalar(THREE.MathUtils.clamp(this.glideBlend, 0.01, 1));
      this.lilyParasolGroup.scale.setScalar(THREE.MathUtils.clamp(this.glideBlend, 0.01, 1));
    }

    // Apply eye blinking on all 3 tiers
    this.eyeGroups[0].forEach((eg) => (eg.scale.y = THREE.MathUtils.clamp(bEyeY, 0.12, 1.12)));
    this.eyeGroups[1].forEach((eg) => (eg.scale.y = THREE.MathUtils.clamp(mEyeY, 0.12, 1.12)));
    this.eyeGroups[2].forEach((eg) => (eg.scale.y = THREE.MathUtils.clamp(tEyeY, 0.12, 1.12)));

    // Lantern flame flicker
    this.lanternCore.scale.setScalar(1 + Math.sin(t * 9.0) * 0.08);

    // Middle frog articulated jaw + tongue launch (restored & made extra snappy)
    let targetJaw = this.forceJawOpen ? 0.72 : idleJawBonus;
    if (this.tongue.active) {
      this.tongue.timer += safeDt;
      const u = this.tongue.timer / this.tongue.duration;
      if (u >= 1) {
        this.tongue.active = false;
        this.tongueBeam.visible = false;
        this.tongueTip.visible = false;
      } else {
        let ext = 0;
        if (u < 0.16) {
          targetJaw = Math.max(targetJaw, (u / 0.16) * 0.72);
        } else if (u < 0.52) {
          targetJaw = 0.72;
          ext = Math.sin(((u - 0.16) / 0.36) * (Math.PI / 2));
        } else {
          const r = (u - 0.52) / 0.48;
          ext = Math.cos(r * (Math.PI / 2));
          targetJaw = 0.72 * (1 - r * 0.85);
        }

        if (ext > 0.02) {
          this.root.updateMatrixWorld(true);
          this.mouthAnchor.getWorldPosition(this._tmpStart);
          this._tmpTip.lerpVectors(this._tmpStart, this.tongue.worldTarget, ext);
          this._tmpDir.subVectors(this._tmpTip, this._tmpStart);
          const dist = Math.max(0.01, this._tmpDir.length());
          this.tongueBeam.visible = true;
          this.tongueTip.visible = true;
          this.tongueBeam.position.copy(this._tmpStart).addScaledVector(this._tmpDir, 0.5);
          this.tongueBeam.scale.set(1, dist, 1);
          this.tongueBeam.quaternion.setFromUnitVectors(this._tmpUp, this._tmpDir.normalize());
          this.tongueTip.position.copy(this._tmpTip);
        } else {
          this.tongueBeam.visible = false;
          this.tongueTip.visible = false;
        }
      }
    } else {
      this.tongueBeam.visible = false;
      this.tongueTip.visible = false;
    }

    this.jawAngle = THREE.MathUtils.lerp(this.jawAngle, targetJaw, Math.min(1, safeDt * 22));
    this.middleJawPivot.rotation.x = this.jawAngle;
    const mouthVisible = this.jawAngle > 0.05;
    this.middleMouthCavity.visible = mouthVisible;
    this.middleInnerTongue.visible = mouthVisible;
  }

  /** Cleanly dispose all geometries, materials, and procedural CanvasTextures. */
  public dispose(): void {
    this.root.parent?.remove(this.root);
    this.tongueBeam.parent?.remove(this.tongueBeam);
    this.tongueTip.parent?.remove(this.tongueTip);
    disposeObject3D(this.root);
    disposeObject3D(this.tongueBeam);
    disposeObject3D(this.tongueTip);
  }
}

export function createFrogPlayerV6(options?: FrogPlayerOptions): FrogPlayer {
  return new FrogPlayer(options);
}

// ============================================================================
// Compatibility Adapter: FrogTowerPlayer (wraps V6 FrogPlayer for engine.ts)
// ============================================================================

import type { MaterialLibrary } from './materials';
import type { Vec3Like } from './types';

export interface FrogAbilities {
  longTongue: boolean;
  lilyGlide: boolean;
  heatResist: boolean;
}

export type CosmeticHatId = FrogCosmeticHat;

const V6_NORMAL_HEIGHT = 2.65;
const V6_SQUASH_HEIGHT = 1.48;

export class FrogTowerPlayer {
  public readonly v6: FrogPlayer;
  public readonly root = new THREE.Group();
  public readonly position = new THREE.Vector3(0, 0, 8.5);
  public readonly velocity = new THREE.Vector3();
  public yaw = Math.PI;
  public onGround = true;
  public coyoteTimer = 0;
  public jumpBufferTimer = 0;
  public isSquashed = false;
  public isGliding = false;
  public isSlamming = false;
  public invulnTimer = 0;
  public hurtFlashTimer = 0;
  public topFrogHugging = false;
  public walkCycle = 0;

  public readonly abilities: FrogAbilities = {
    longTongue: false,
    lilyGlide: false,
    heatResist: false,
  };
  public isTowerSplit = false;
  public anchorPos: THREE.Vector3 | null = null;
  public currentHat: CosmeticHatId = 'none';

  public readonly tongue = {
    active: false,
    timer: 0,
    duration: 0.24,
    targetPos: new THREE.Vector3(),
    isGrappling: false,
    grappleAnchor: new THREE.Vector3(),
    grappleTimer: 0,
  };

  private coolingShieldRemaining = 0;
  private readonly coolingAuraGroup = new THREE.Group();
  private readonly coolingRingMain: THREE.Mesh;
  private readonly contactShadow: THREE.Mesh;
  private readonly anchorRing: THREE.Mesh;
  private readonly _up = new THREE.Vector3(0, 1, 0);
  private readonly _targetVec = new THREE.Vector3();
  private readonly _tongueColorSaved = new THREE.Vector3();

  constructor(scene: THREE.Scene, _mats: MaterialLibrary) {
    this.v6 = new FrogPlayer({
      maxAnisotropy: 4,
      initialHat: 'none',
      idleVariant: 'auto',
    });
    this.v6.root.scale.setScalar(1.0);
    this.root.name = 'FrogTowerPlayerAdapter';
    this.root.add(this.v6.root);

    // Subtle grounded contact shadow beneath the 3-frog tower
    this.contactShadow = new THREE.Mesh(
      new THREE.CircleGeometry(0.88, 18),
      new THREE.MeshBasicMaterial({
        color: 0x0d1b12,
        transparent: true,
        opacity: 0.36,
        depthWrite: false,
      }),
    );
    this.contactShadow.rotation.x = -Math.PI / 2;
    scene.add(this.contactShadow);

    // Subtle cooling shield aura ring (active when Ch4 sluice / cooling shield is on)
    this.coolingRingMain = new THREE.Mesh(
      new THREE.TorusGeometry(1.18, 0.08, 8, 28),
      new THREE.MeshBasicMaterial({
        color: 0x7df6ff,
        transparent: true,
        opacity: 0.62,
        depthWrite: false,
      }),
    );
    this.coolingRingMain.rotation.x = Math.PI / 2;
    this.coolingRingMain.position.y = 0.85;
    this.coolingAuraGroup.add(this.coolingRingMain);
    this.coolingAuraGroup.visible = false;
    this.root.add(this.coolingAuraGroup);

    // Anchor marker ring when bottom frog holds Ch3 pressure plate
    this.anchorRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.82, 0.09, 8, 20),
      new THREE.MeshBasicMaterial({
        color: 0x7be8a8,
        transparent: true,
        opacity: 0.85,
        depthWrite: false,
      }),
    );
    this.anchorRing.rotation.x = Math.PI / 2;
    this.anchorRing.visible = false;
    scene.add(this.anchorRing);

    scene.add(this.root);
    this.v6.attachToScene(scene);
    void this._tongueColorSaved;
  }

  getTongueMaxRange(): number {
    return this.abilities.longTongue ? 20.0 : 13.5;
  }

  setCosmeticHat(hat: CosmeticHatId): void {
    this.currentHat = hat;
    this.v6.setHat(hat);
  }

  setCoolingShield(secondsRemaining: number): void {
    this.coolingShieldRemaining = Math.max(0, secondsRemaining);
    this.coolingAuraGroup.visible = this.coolingShieldRemaining > 0;
  }

  setAnchor(pos: Vec3Like | null): void {
    if (pos) {
      if (!this.anchorPos) {
        this.anchorPos = new THREE.Vector3(pos.x, pos.y, pos.z);
      } else {
        this.anchorPos.set(pos.x, pos.y, pos.z);
      }
      this.isTowerSplit = true;
      this.anchorRing.visible = true;
      this.anchorRing.position.set(pos.x, pos.y + 0.14, pos.z);
    } else {
      this.anchorPos = null;
      this.isTowerSplit = false;
      this.anchorRing.visible = false;
    }
  }

  getCurrentHeight(): number {
    return this.isSquashed || this.isTowerSplit ? V6_SQUASH_HEIGHT : V6_NORMAL_HEIGHT;
  }

  getForwardVector(target: THREE.Vector3): THREE.Vector3 {
    return target.set(Math.sin(this.yaw), 0, Math.cos(this.yaw)).normalize();
  }

  getMouthWorldPosition(target: THREE.Vector3): THREE.Vector3 {
    return this.v6.getMouthWorldPosition(target);
  }

  triggerSquashImpulse(impulse: number): void {
    this.v6.triggerSquashImpulse(impulse);
  }

  triggerHurtFlash(): void {
    this.hurtFlashTimer = 0.28;
    this.invulnTimer = 1.6;
  }

  fireTongue(target: Vec3Like, isGrappling: boolean): void {
    this.tongue.active = true;
    this.tongue.timer = 0;
    this.tongue.duration = isGrappling ? 0.55 : 0.34;
    this.tongue.targetPos.set(target.x, target.y, target.z);
    this.tongue.isGrappling = isGrappling;
    if (isGrappling) {
      this.tongue.grappleAnchor.set(target.x, target.y, target.z);
      this.tongue.grappleTimer = 0.52;
    }
    this._targetVec.set(target.x, target.y, target.z);
    this.v6.launchTongue(this._targetVec, this.tongue.duration);
  }

  updateVisuals(
    dt: number,
    elapsed: number,
    groundY: number,
    _nearestBugPos: Vec3Like | null,
    inDarkCave: boolean,
    _lockedTargetPos: Vec3Like | null = null,
  ): void {
    const safeDt = Math.min(Math.max(dt, 0.001), 0.05);

    this.root.position.copy(this.position);
    this.root.rotation.y = this.yaw;

    if (this.invulnTimer > 0) this.invulnTimer = Math.max(0, this.invulnTimer - safeDt);
    if (this.hurtFlashTimer > 0) this.hurtFlashTimer = Math.max(0, this.hurtFlashTimer - safeDt);

    if (this.tongue.active) {
      this.tongue.timer += safeDt;
      if (this.tongue.timer >= this.tongue.duration) {
        this.tongue.active = false;
      }
    }
    if (this.tongue.isGrappling) {
      this.tongue.grappleTimer = Math.max(0, this.tongue.grappleTimer - safeDt);
      if (this.tongue.grappleTimer <= 0) {
        this.tongue.isGrappling = false;
      }
    }

    const horizSpeed = Math.hypot(this.velocity.x, this.velocity.z);
    if (this.onGround && horizSpeed > 0.35 && !this.isSquashed) {
      this.walkCycle += safeDt * Math.min(horizSpeed * 1.4, 12);
    }

    // Drive squash compression smoothly on the V6 root
    const targetSy = this.isSquashed ? 0.56 : this.isTowerSplit ? 0.72 : 1.0;
    const targetSxz = 1 / Math.sqrt(targetSy);
    const k = 1 - Math.exp(-14 * safeDt);
    this.v6.root.scale.x = THREE.MathUtils.lerp(this.v6.root.scale.x, targetSxz, k);
    this.v6.root.scale.y = THREE.MathUtils.lerp(this.v6.root.scale.y, targetSy, k);
    this.v6.root.scale.z = THREE.MathUtils.lerp(this.v6.root.scale.z, targetSxz, k);

    // Subtle invulnerability blink
    this.v6.root.visible =
      this.invulnTimer <= 0 || Math.floor(elapsed * 18) % 2 === 0;

    // Drive V6 procedural kinematics, blinking, lantern flicker, jaw & tongue
    this.v6.setCaveMode(inDarkCave);
    this.v6.setGliding(this.isGliding);
    this.v6.update(safeDt, {
      horizontalSpeed: horizSpeed,
      verticalVelocity: this.velocity.y,
      isGrounded: this.onGround,
      isGliding: this.isGliding,
    });

    // Update contact shadow anchored cleanly to terrain/platform below frog
    const heightAboveGround = Math.max(0, this.position.y - groundY);
    const shadowScale = Math.max(0.32, 1.0 - heightAboveGround * 0.08);
    this.contactShadow.position.set(this.position.x, groundY + 0.04, this.position.z);
    this.contactShadow.scale.setScalar(shadowScale);
    (this.contactShadow.material as THREE.MeshBasicMaterial).opacity = Math.max(
      0.08,
      0.36 - heightAboveGround * 0.045,
    );

    // Cooling aura pulse
    if (this.coolingAuraGroup.visible) {
      this.coolingRingMain.rotation.z = elapsed * 2.1;
      const pulse = 1 + Math.sin(elapsed * 4.5) * 0.06;
      this.coolingRingMain.scale.setScalar(pulse);
    }

    // Anchor marker pulse
    if (this.anchorRing.visible && this.anchorPos) {
      this.anchorRing.position.set(this.anchorPos.x, this.anchorPos.y + 0.14, this.anchorPos.z);
      this.anchorRing.scale.setScalar(1 + Math.sin(elapsed * 5.0) * 0.08);
    }

    void this._up;
  }
}

