import * as THREE from 'three';
import type { MaterialLibrary } from './materials';
import { NORMAL_HEIGHT, SQUASH_HEIGHT, stepSpring } from './rules';
import { applyFresnelRimShader } from './shaders';
import { HERO_SCALE } from './terrain';
import type { SpringState, Vec3Like } from './types';

function makeRng(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function makeColorTexture(
  canvas: HTMLCanvasElement,
  repeatX = 1,
  repeatY = 1,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.needsUpdate = true;
  return tex;
}

function createBottomSkinTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, '#3a5d2c');
  grad.addColorStop(0.45, '#547b3f');
  grad.addColorStop(0.78, '#7a9957');
  grad.addColorStop(1, '#a6ba7b');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);
  const rand = makeRng(101);
  for (let i = 0; i < 65; i++) {
    const x = rand() * 256;
    const y = rand() * 195;
    const r = 3 + rand() * 10;
    ctx.fillStyle = i % 3 === 0 ? 'rgba(34, 58, 25, 0.24)' : 'rgba(130, 165, 92, 0.16)';
    ctx.beginPath();
    ctx.ellipse(x, y, r * 1.25, r * 0.85, rand() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }
  for (let i = 0; i < 110; i++) {
    const x = rand() * 256;
    const y = rand() * 230;
    ctx.fillStyle = 'rgba(28, 46, 20, 0.18)';
    ctx.beginPath();
    ctx.arc(x, y, 1.2 + rand() * 2.2, 0, Math.PI * 2);
    ctx.fill();
  }
  return makeColorTexture(c);
}

function createLeafCloakTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, '#3e6c2b');
  grad.addColorStop(0.55, '#53863b');
  grad.addColorStop(1, '#2e5220');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);

  const rad = ctx.createRadialGradient(128, 128, 40, 128, 128, 155);
  rad.addColorStop(0, 'rgba(135, 184, 88, 0.15)');
  rad.addColorStop(1, 'rgba(24, 46, 16, 0.35)');
  ctx.fillStyle = rad;
  ctx.fillRect(0, 0, 256, 256);

  ctx.strokeStyle = 'rgba(146, 198, 98, 0.62)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(128, 10);
  ctx.lineTo(128, 246);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(134, 186, 86, 0.48)';
  ctx.lineWidth = 2.2;
  for (let y = 34; y <= 222; y += 28) {
    ctx.beginPath();
    ctx.moveTo(128, y);
    ctx.quadraticCurveTo(86, y + 10, 32, y + 26);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(128, y);
    ctx.quadraticCurveTo(170, y + 10, 224, y + 26);
    ctx.stroke();
  }
  return makeColorTexture(c);
}

function createMiddleSkinTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, '#1e7f84');
  grad.addColorStop(0.46, '#32a69d');
  grad.addColorStop(0.76, '#96c99b');
  grad.addColorStop(1, '#e3d997');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);
  const rand = makeRng(202);
  for (let i = 0; i < 42; i++) {
    const x = rand() * 256;
    const y = rand() * 145;
    const r = 4 + rand() * 9;
    ctx.fillStyle = 'rgba(19, 86, 94, 0.34)';
    ctx.beginPath();
    ctx.ellipse(x, y, r * 1.2, r * 0.85, rand() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }
  for (let i = 0; i < 38; i++) {
    const x = rand() * 256;
    const y = 135 + rand() * 105;
    ctx.fillStyle = 'rgba(244, 225, 148, 0.28)';
    ctx.beginPath();
    ctx.arc(x, y, 2 + rand() * 4, 0, Math.PI * 2);
    ctx.fill();
  }
  return makeColorTexture(c);
}

function createScarfTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#c86228';
  ctx.fillRect(0, 0, 128, 128);
  for (let y = 0; y < 128; y += 8) {
    ctx.fillStyle = y % 16 === 0 ? 'rgba(146, 56, 16, 0.42)' : 'rgba(235, 142, 72, 0.25)';
    ctx.fillRect(0, y, 128, 3);
  }
  ctx.strokeStyle = 'rgba(122, 44, 12, 0.35)';
  ctx.lineWidth = 1.5;
  for (let y = 4; y < 128; y += 8) {
    for (let x = 0; x < 128; x += 8) {
      ctx.beginPath();
      ctx.moveTo(x + 1, y - 2);
      ctx.lineTo(x + 4, y + 2);
      ctx.lineTo(x + 7, y - 2);
      ctx.stroke();
    }
  }
  return makeColorTexture(c, 2, 2);
}

function createTopSkinTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, '#fbf6ea');
  grad.addColorStop(0.55, '#f5ebd6');
  grad.addColorStop(0.84, '#edd6b2');
  grad.addColorStop(1, '#e8c4a4');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);
  const rand = makeRng(303);
  for (let i = 0; i < 45; i++) {
    const x = rand() * 256;
    const y = 70 + rand() * 170;
    const r = 4 + rand() * 10;
    ctx.fillStyle = 'rgba(226, 178, 128, 0.16)';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  return makeColorTexture(c);
}

function createAcornCapTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, 0, 0, 128);
  grad.addColorStop(0, '#6a3e1f');
  grad.addColorStop(0.5, '#8a5932');
  grad.addColorStop(1, '#5c351a');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);

  ctx.strokeStyle = 'rgba(56, 30, 12, 0.62)';
  ctx.lineWidth = 2;
  for (let i = -128; i < 256; i += 12) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + 128, 128);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(i + 128, 0);
    ctx.lineTo(i, 128);
    ctx.stroke();
  }
  ctx.fillStyle = 'rgba(196, 142, 92, 0.34)';
  for (let y = 6; y < 128; y += 12) {
    for (let x = 6; x < 128; x += 12) {
      ctx.beginPath();
      ctx.arc(x, y, 2, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  return makeColorTexture(c, 2, 1);
}

function createAutumnLeafTexture(variant: 0 | 1 | 2): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, 0, 0, 128);
  if (variant === 0) {
    grad.addColorStop(0, '#9e2a1a');
    grad.addColorStop(0.55, '#cb4b24');
    grad.addColorStop(1, '#e58e2f');
  } else if (variant === 1) {
    grad.addColorStop(0, '#c2461c');
    grad.addColorStop(0.55, '#e07a28');
    grad.addColorStop(1, '#f0be4a');
  } else {
    grad.addColorStop(0, '#c86622');
    grad.addColorStop(0.55, '#e39e32');
    grad.addColorStop(1, '#f5d263');
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);

  ctx.strokeStyle = 'rgba(104, 34, 14, 0.45)';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(64, 6);
  ctx.lineTo(64, 122);
  ctx.stroke();

  ctx.lineWidth = 1.4;
  for (let y = 24; y <= 108; y += 20) {
    ctx.beginPath();
    ctx.moveTo(64, y);
    ctx.lineTo(18, y + 18);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(64, y);
    ctx.lineTo(110, y + 18);
    ctx.stroke();
  }
  return makeColorTexture(c);
}

export interface FrogAbilities {
  longTongue: boolean;
  lilyGlide: boolean;
  heatResist: boolean;
}

export type CosmeticHatId = 'none' | 'leaf' | 'mushroom' | 'crown' | 'glasses';

export class FrogTowerPlayer {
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

  private readonly towerPivot = new THREE.Group();
  private readonly bottomFrog = new THREE.Group();
  private readonly middleFrog = new THREE.Group();
  private readonly topFrog = new THREE.Group();
  private readonly topHeadGroup = new THREE.Group();
  private readonly defaultAcornHatGroup = new THREE.Group();
  private readonly cosmeticHatGroup = new THREE.Group();
  private readonly cosmeticHatMeshes: Record<Exclude<CosmeticHatId, 'none'>, THREE.Group> = {
    leaf: new THREE.Group(),
    mushroom: new THREE.Group(),
    crown: new THREE.Group(),
    glasses: new THREE.Group(),
  };
  private readonly leafParachute = new THREE.Group();
  private readonly lilyParasolGroup = new THREE.Group();
  private readonly coolingAuraGroup = new THREE.Group();
  private readonly coolingRingMain: THREE.Mesh;
  private readonly coolingRingSecondary: THREE.Mesh;
  private readonly coolingDroplets: THREE.Mesh[] = [];
  private readonly anchorHost = new THREE.Group();
  private readonly anchorShadow: THREE.Mesh;
  private bottomDetached = false;
  private coolingShieldRemaining = 0;
  private lilyParasolSpring: SpringState = { offset: 0, velocity: 0 };

  private readonly scarfTailPivot: THREE.Group;
  private readonly lanternSwingGroup: THREE.Group;
  private readonly lanternMesh: THREE.Mesh;
  private readonly lanternHalo: THREE.Mesh;
  private readonly lanternLight: THREE.PointLight;
  private readonly contactShadow: THREE.Mesh;
  private readonly tongueMesh: THREE.Mesh;
  private readonly tongueTip: THREE.Mesh;

  private readonly frogBodyMats: THREE.MeshStandardMaterial[] = [];
  private readonly frogEyeGroups: [THREE.Group[], THREE.Group[], THREE.Group[]] = [[], [], []];
  private readonly bottomThighs: THREE.Mesh[] = [];

  private midWobbleX: SpringState = { offset: 0, velocity: 0 };
  private midWobbleZ: SpringState = { offset: 0, velocity: 0 };
  private topWobbleX: SpringState = { offset: 0, velocity: 0 };
  private topWobbleZ: SpringState = { offset: 0, velocity: 0 };
  private squashY: SpringState = { offset: 1, velocity: 0 };
  private chuteSpring: SpringState = { offset: 0, velocity: 0 };
  private lanternSwingX: SpringState = { offset: 0, velocity: 0 };
  private lanternSwingZ: SpringState = { offset: 0, velocity: 0 };

  private bottomLeanX = 0;
  private bottomLeanZ = 0;
  private bottomLoadCompress = 0;
  private prevVelX = 0;
  private prevVelZ = 0;
  private prevYaw = Math.PI;
  private glideUnfurl = 0;
  private hugBlend = 0;
  private breathBlend = 1;
  private hopBlend = 0;
  private topHeadLookYaw = 0;
  private topHeadTiltZ = 0;
  private readonly blinkWait: [number, number, number] = [2.4, 3.6, 4.7];
  private readonly blinkProg: [number, number, number] = [-1, -1, -1];

  private readonly _mouthWorld = new THREE.Vector3();
  private readonly _midPoint = new THREE.Vector3();
  private readonly _dir = new THREE.Vector3();
  private readonly _up = new THREE.Vector3(0, 1, 0);

  constructor(scene: THREE.Scene, mats: MaterialLibrary) {
    this.root.add(this.towerPivot);

    const bottomSkin = createBottomSkinTexture();
    const leafCloak = createLeafCloakTexture();
    const middleSkin = createMiddleSkinTexture();
    const scarfTex = createScarfTexture();
    const topSkin = createTopSkinTexture();
    const acornTex = createAcornCapTexture();
    const autumnLeafTex = [
      createAutumnLeafTexture(0),
      createAutumnLeafTexture(1),
      createAutumnLeafTexture(2),
    ];

    this.buildBottomFrog(bottomSkin, leafCloak);
    this.towerPivot.add(this.bottomFrog);

    const midRefs = this.buildMiddleFrog(middleSkin, scarfTex);
    this.scarfTailPivot = midRefs.scarfTailPivot;
    this.lanternSwingGroup = midRefs.lanternSwingGroup;
    this.lanternMesh = midRefs.lanternCore;
    this.lanternHalo = midRefs.lanternHalo;
    this.middleFrog.position.y = 1.08;
    this.towerPivot.add(this.middleFrog);

    this.buildTopFrog(topSkin, acornTex, autumnLeafTex);
    this.topFrog.position.y = 1.88;
    this.towerPivot.add(this.topFrog);

    // Build stylized 3D cosmetic hats & unlocked lilypad parasol on top frog head
    this.buildCosmeticHats();
    this.buildLilyParasol();

    // Warm sunlit Fresnel rim glow on all three frogs so the tower pops cleanly in every biome
    for (const frogMat of this.frogBodyMats) {
      applyFresnelRimShader(frogMat, 0xfff0be, 0.3, 2.9);
    }

    this.lanternLight = new THREE.PointLight(0xffc35c, 4.6, 17, 1.45);
    this.lanternLight.position.set(0, -0.24, 0);
    this.lanternSwingGroup.add(this.lanternLight);

    // Water-cool aura ring for Chapter 4 Cold Water Basin cooling shield
    const coolRingMat = new THREE.MeshBasicMaterial({
      color: 0x4ee8ff,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    });
    const coolRingSubMat = new THREE.MeshBasicMaterial({
      color: 0xaef6ff,
      transparent: true,
      opacity: 0.45,
      depthWrite: false,
    });
    const dropletMat = new THREE.MeshStandardMaterial({
      color: 0x8ef5ff,
      emissive: 0x2ec8f0,
      emissiveIntensity: 0.9,
      roughness: 0.15,
      metalness: 0.05,
      transparent: true,
      opacity: 0.88,
    });
    this.coolingRingMain = new THREE.Mesh(new THREE.TorusGeometry(0.95, 0.055, 8, 28), coolRingMat);
    this.coolingRingMain.rotation.x = Math.PI / 2;
    this.coolingRingMain.position.y = 0.42;
    this.coolingAuraGroup.add(this.coolingRingMain);

    this.coolingRingSecondary = new THREE.Mesh(new THREE.TorusGeometry(0.84, 0.032, 6, 24), coolRingSubMat);
    this.coolingRingSecondary.rotation.x = Math.PI / 2 + 0.24;
    this.coolingRingSecondary.position.y = 1.05;
    this.coolingAuraGroup.add(this.coolingRingSecondary);

    const dropletGeo = new THREE.SphereGeometry(0.072, 8, 6);
    for (let i = 0; i < 6; i++) {
      const drop = new THREE.Mesh(dropletGeo, dropletMat);
      this.coolingAuraGroup.add(drop);
      this.coolingDroplets.push(drop);
    }
    this.coolingAuraGroup.visible = false;
    this.root.add(this.coolingAuraGroup);

    // Anchor host for Chapter 3 bottom-frog pressure-plate split mechanic
    this.anchorHost.scale.setScalar(HERO_SCALE);
    this.anchorHost.visible = false;
    scene.add(this.anchorHost);

    this.anchorShadow = new THREE.Mesh(new THREE.CircleGeometry(0.92 * HERO_SCALE, 16), mats.contactShadow);
    this.anchorShadow.rotation.x = -Math.PI / 2;
    this.anchorShadow.visible = false;
    scene.add(this.anchorShadow);

    this.contactShadow = new THREE.Mesh(new THREE.CircleGeometry(0.92 * HERO_SCALE, 16), mats.contactShadow);
    this.contactShadow.rotation.x = -Math.PI / 2;
    this.contactShadow.position.y = 0.02;
    scene.add(this.contactShadow);

    const tongueMat = new THREE.MeshStandardMaterial({
      color: 0xf06e9b,
      emissive: 0x6b1838,
      emissiveIntensity: 0.3,
      roughness: 0.32,
      metalness: 0.05,
    });
    this.tongueMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.066, 1, 8), tongueMat);
    this.tongueMesh.visible = false;
    scene.add(this.tongueMesh);

    this.tongueTip = new THREE.Mesh(new THREE.SphereGeometry(0.115, 10, 8), tongueMat);
    this.tongueTip.visible = false;
    scene.add(this.tongueTip);

    this.root.scale.setScalar(HERO_SCALE);
    this.root.position.copy(this.position);
    this.root.rotation.y = this.yaw;
    scene.add(this.root);
  }

  private createFrogEyes(
    parent: THREE.Group,
    frogIdx: 0 | 1 | 2,
    skinMat: THREE.MeshStandardMaterial,
    irisHex: number,
    offsetX: number,
    offsetY: number,
    offsetZ: number,
    radius: number,
  ): void {
    const irisMat = new THREE.MeshStandardMaterial({ color: irisHex, roughness: 0.24, metalness: 0.08 });
    const pupilMat = new THREE.MeshStandardMaterial({ color: 0x0e1312, roughness: 0.1, metalness: 0.1 });
    const rimMat = new THREE.MeshStandardMaterial({ color: 0x1e2820, roughness: 0.85 });
    const glintMat = new THREE.MeshBasicMaterial({ color: 0xffffff });

    for (const side of [-1, 1]) {
      const eyeGroup = new THREE.Group();
      eyeGroup.position.set(side * offsetX, offsetY, offsetZ);
      eyeGroup.rotation.y = side * 0.24;

      const lid = new THREE.Mesh(new THREE.SphereGeometry(radius * 1.18, 10, 8), skinMat);
      lid.scale.set(1.04, 0.96, 0.92);
      lid.position.set(0, radius * 0.12, -radius * 0.16);
      eyeGroup.add(lid);

      const rim = new THREE.Mesh(new THREE.TorusGeometry(radius * 0.86, radius * 0.09, 5, 12), rimMat);
      rim.position.set(0, 0.01, radius * 0.16);
      eyeGroup.add(rim);

      const iris = new THREE.Mesh(new THREE.SphereGeometry(radius * 0.86, 10, 8), irisMat);
      iris.position.set(0, 0, radius * 0.14);
      eyeGroup.add(iris);

      const pupil = new THREE.Mesh(new THREE.SphereGeometry(radius * 0.64, 9, 8), pupilMat);
      pupil.scale.set(1, 1, 0.72);
      pupil.position.set(0, 0.005, radius * 0.56);
      eyeGroup.add(pupil);

      const glint = new THREE.Mesh(new THREE.SphereGeometry(radius * 0.17, 6, 5), glintMat);
      glint.position.set(-radius * 0.18, radius * 0.22, radius * 0.94);
      eyeGroup.add(glint);

      parent.add(eyeGroup);
      this.frogEyeGroups[frogIdx].push(eyeGroup);
    }
  }

  private addSmile(parent: THREE.Group, y: number, z: number, radius: number, colorHex: number): void {
    const mat = new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.85 });
    const smile = new THREE.Mesh(new THREE.TorusGeometry(radius, 0.015, 5, 12, Math.PI * 0.72), mat);
    smile.rotation.x = Math.PI * 0.92;
    smile.rotation.z = Math.PI * 0.14;
    smile.position.set(0, y, z);
    parent.add(smile);
  }

  private addNostrils(
    parent: THREE.Group,
    dx: number,
    y: number,
    z: number,
    r: number,
    colorHex: number,
  ): void {
    const mat = new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.9 });
    const geo = new THREE.SphereGeometry(r, 6, 5);
    for (const side of [-1, 1]) {
      const m = new THREE.Mesh(geo, mat);
      m.scale.set(1.15, 0.75, 0.65);
      m.position.set(side * dx, y, z);
      parent.add(m);
    }
  }

  private addWebbedToes(
    parent: THREE.Group,
    x: number,
    y: number,
    z: number,
    rotY: number,
    rotX: number,
    scale: number,
    toeMat: THREE.MeshStandardMaterial,
    webMat: THREE.MeshStandardMaterial,
  ): void {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    g.rotation.order = 'YXZ';
    g.rotation.y = rotY;
    g.rotation.x = rotX;

    const toeGeo = new THREE.SphereGeometry(0.036 * scale, 6, 5);
    const tipGeo = new THREE.SphereGeometry(0.03 * scale, 5, 4);
    const angles = [-0.46, 0, 0.46];
    const lengths = [1.85, 2.25, 1.85];

    for (let i = 0; i < 3; i++) {
      const a = angles[i];
      const l = lengths[i];
      const toe = new THREE.Mesh(toeGeo, toeMat);
      toe.scale.set(0.72, 0.56, l);
      toe.rotation.y = a;
      toe.position.set(Math.sin(a) * 0.068 * scale, 0, Math.cos(a) * 0.072 * scale);
      g.add(toe);

      const tip = new THREE.Mesh(tipGeo, toeMat);
      tip.scale.set(0.95, 0.62, 0.95);
      tip.position.set(
        Math.sin(a) * 0.128 * scale,
        -0.002 * scale,
        Math.cos(a) * (0.092 + l * 0.022) * scale,
      );
      g.add(tip);
    }

    const web = new THREE.Mesh(new THREE.CylinderGeometry(0.095 * scale, 0.045 * scale, 0.012 * scale, 3), webMat);
    web.rotation.y = Math.PI;
    web.scale.set(1.22, 1, 0.95);
    web.position.set(0, -0.006 * scale, 0.068 * scale);
    g.add(web);

    parent.add(g);
  }

  private buildBottomFrog(skinTex: THREE.CanvasTexture, cloakTex: THREE.CanvasTexture): void {
    const skinMat = new THREE.MeshStandardMaterial({
      map: skinTex,
      color: 0xffffff,
      roughness: 0.58,
      metalness: 0.03,
    });
    const limbMat = new THREE.MeshStandardMaterial({
      map: skinTex,
      color: 0xc2d0a8,
      roughness: 0.64,
      metalness: 0.03,
    });
    const bellyMat = new THREE.MeshStandardMaterial({ color: 0xa6ba7b, roughness: 0.66, metalness: 0.02 });
    const cloakMat = new THREE.MeshStandardMaterial({
      map: cloakTex,
      color: 0xffffff,
      roughness: 0.85,
      metalness: 0.02,
      side: THREE.DoubleSide,
    });
    const knotMat = new THREE.MeshStandardMaterial({ color: 0x2f5321, roughness: 0.88 });
    this.frogBodyMats.push(skinMat);

    const torso = new THREE.Mesh(new THREE.SphereGeometry(0.58, 14, 10), skinMat);
    torso.scale.set(1.16, 0.76, 1.04);
    torso.position.set(0, 0.44, -0.02);
    torso.castShadow = true;
    torso.receiveShadow = true;
    this.bottomFrog.add(torso);

    const head = new THREE.Mesh(new THREE.SphereGeometry(0.46, 14, 10), skinMat);
    head.scale.set(1.2, 0.76, 0.98);
    head.position.set(0, 0.78, 0.1);
    head.castShadow = true;
    head.receiveShadow = true;
    this.bottomFrog.add(head);

    const belly = new THREE.Mesh(new THREE.SphereGeometry(0.45, 12, 8), bellyMat);
    belly.scale.set(0.94, 0.7, 0.62);
    belly.position.set(0, 0.37, 0.28);
    belly.receiveShadow = true;
    this.bottomFrog.add(belly);

    for (const side of [-1, 1]) {
      const cheek = new THREE.Mesh(new THREE.SphereGeometry(0.18, 9, 7), skinMat);
      cheek.scale.set(1.12, 0.78, 0.92);
      cheek.position.set(side * 0.36, 0.73, 0.3);
      this.bottomFrog.add(cheek);
    }

    const chin = new THREE.Mesh(new THREE.SphereGeometry(0.28, 10, 7), bellyMat);
    chin.scale.set(1.24, 0.44, 0.82);
    chin.position.set(0, 0.68, 0.33);
    this.bottomFrog.add(chin);

    this.addSmile(this.bottomFrog, 0.78, 0.5, 0.34, 0x263b1c);
    this.addNostrils(this.bottomFrog, 0.085, 0.89, 0.51, 0.017, 0x213619);

    const cloakBack = new THREE.Mesh(
      new THREE.SphereGeometry(0.62, 14, 10, Math.PI * 0.2, Math.PI * 0.6, Math.PI * 0.2, Math.PI * 0.45),
      cloakMat,
    );
    cloakBack.rotation.y = Math.PI;
    cloakBack.scale.set(1.14, 0.84, 0.96);
    cloakBack.position.set(0, 0.6, -0.07);
    cloakBack.castShadow = true;
    cloakBack.receiveShadow = true;
    this.bottomFrog.add(cloakBack);

    const lowerPetals: ReadonlyArray<[number, number, number, number, number, number, number]> = [
      [0, 0.48, -0.62, -0.46, Math.PI, 0, 0.37],
      [-0.44, 0.5, -0.42, -0.4, Math.PI - 0.58, 0.44, 0.32],
      [0.44, 0.5, -0.42, -0.4, Math.PI + 0.58, -0.44, 0.32],
      [-0.63, 0.54, -0.06, 0.14, -0.34, -0.94, 0.3],
      [0.63, 0.54, -0.06, 0.14, 0.34, 0.94, 0.3],
    ];
    for (const [px, py, pz, rx, ry, rz, rad] of lowerPetals) {
      const leaf = new THREE.Mesh(new THREE.ConeGeometry(rad, 0.6, 5), cloakMat);
      leaf.scale.set(1.06, 1, 0.2);
      leaf.position.set(px, py, pz);
      leaf.rotation.set(rx, ry, rz);
      leaf.castShadow = true;
      leaf.receiveShadow = true;
      this.bottomFrog.add(leaf);
    }

    const upperPetals: ReadonlyArray<[number, number, number, number, number, number, number]> = [
      [0, 0.62, -0.58, -0.62, Math.PI, 0, 0.31],
      [-0.36, 0.63, -0.44, -0.54, Math.PI - 0.52, 0.38, 0.26],
      [0.36, 0.63, -0.44, -0.54, Math.PI + 0.52, -0.38, 0.26],
    ];
    for (const [px, py, pz, rx, ry, rz, rad] of upperPetals) {
      const leaf = new THREE.Mesh(new THREE.ConeGeometry(rad, 0.46, 5), cloakMat);
      leaf.scale.set(1.04, 1, 0.18);
      leaf.position.set(px, py, pz);
      leaf.rotation.set(rx, ry, rz);
      leaf.castShadow = true;
      leaf.receiveShadow = true;
      this.bottomFrog.add(leaf);
    }

    const collar = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.064, 8, 18), cloakMat);
    collar.rotation.x = Math.PI / 2.15;
    collar.position.set(0, 0.64, 0.06);
    collar.scale.set(1.16, 1, 1.12);
    this.bottomFrog.add(collar);

    const knot = new THREE.Mesh(new THREE.IcosahedronGeometry(0.072, 0), knotMat);
    knot.position.set(0, 0.52, 0.63);
    this.bottomFrog.add(knot);

    for (const side of [-1, 1]) {
      const tie = new THREE.Mesh(new THREE.ConeGeometry(0.068, 0.2, 5), cloakMat);
      tie.scale.set(1, 1, 0.32);
      tie.position.set(side * 0.08, 0.42, 0.66);
      tie.rotation.set(0.24, side * 0.18, side * 0.46 + Math.PI);
      this.bottomFrog.add(tie);
    }

    for (const side of [-1, 1]) {
      const thigh = new THREE.Mesh(new THREE.SphereGeometry(0.28, 10, 8), limbMat);
      thigh.scale.set(0.82, 0.95, 1.18);
      thigh.position.set(side * 0.58, 0.28, -0.06);
      thigh.rotation.z = side * 0.24;
      thigh.castShadow = true;
      this.bottomFrog.add(thigh);
      this.bottomThighs.push(thigh);

      const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 0.42, 7), skinMat);
      arm.position.set(side * 0.36, 0.26, 0.3);
      arm.rotation.z = side * 0.18;
      arm.rotation.x = 0.18;
      arm.castShadow = true;
      this.bottomFrog.add(arm);

      const hand = new THREE.Mesh(new THREE.SphereGeometry(0.17, 8, 6), limbMat);
      hand.scale.set(1.12, 0.42, 1.16);
      hand.position.set(side * 0.41, 0.065, 0.38);
      hand.rotation.y = side * 0.22;
      hand.castShadow = true;
      this.bottomFrog.add(hand);

      this.addWebbedToes(this.bottomFrog, side * 0.43, 0.045, 0.49, side * 0.22, 0, 1.18, skinMat, knotMat);
      this.addWebbedToes(this.bottomFrog, side * 0.66, 0.045, 0.06, side * 0.92, 0, 1.24, limbMat, knotMat);
    }

    this.createFrogEyes(this.bottomFrog, 0, skinMat, 0xb89c56, 0.33, 1.03, 0.28, 0.125);
  }

  private buildMiddleFrog(
    skinTex: THREE.CanvasTexture,
    scarfTex: THREE.CanvasTexture,
  ): {
    scarfTailPivot: THREE.Group;
    lanternSwingGroup: THREE.Group;
    lanternCore: THREE.Mesh;
    lanternHalo: THREE.Mesh;
  } {
    const skinMat = new THREE.MeshStandardMaterial({
      map: skinTex,
      color: 0xffffff,
      roughness: 0.56,
      metalness: 0.04,
    });
    const limbMat = new THREE.MeshStandardMaterial({ map: skinTex, color: 0xd0e6df, roughness: 0.62 });
    const bellyMat = new THREE.MeshStandardMaterial({ color: 0xe0da94, roughness: 0.64 });
    const scarfMat = new THREE.MeshStandardMaterial({
      map: scarfTex,
      color: 0xffffff,
      roughness: 0.88,
      metalness: 0.01,
    });
    const scarfStripeMat = new THREE.MeshStandardMaterial({ map: scarfTex, color: 0xd8a888, roughness: 0.9 });
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x6b4224, roughness: 0.86 });
    const lanternFrameMat = new THREE.MeshStandardMaterial({ color: 0x875c2f, roughness: 0.42, metalness: 0.48 });
    const brassMat = new THREE.MeshStandardMaterial({ color: 0xc99c52, roughness: 0.28, metalness: 0.72 });
    const glassMat = new THREE.MeshStandardMaterial({
      color: 0xffea98,
      emissive: 0xffa630,
      emissiveIntensity: 0.85,
      transparent: true,
      opacity: 0.48,
      roughness: 0.14,
      metalness: 0.08,
      depthWrite: false,
    });
    const flameMat = new THREE.MeshStandardMaterial({
      color: 0xfff7b8,
      emissive: 0xffb338,
      emissiveIntensity: 2.7,
      roughness: 0.12,
    });
    const haloMat = new THREE.MeshBasicMaterial({
      color: 0xffd27a,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
    });
    const webMat = new THREE.MeshStandardMaterial({ color: 0x20706f, roughness: 0.75 });
    this.frogBodyMats.push(skinMat);

    const shadowDisc = new THREE.Mesh(
      new THREE.CircleGeometry(0.28, 12),
      new THREE.MeshBasicMaterial({ color: 0x162417, transparent: true, opacity: 0.26, depthWrite: false }),
    );
    shadowDisc.rotation.x = -Math.PI / 2;
    shadowDisc.position.set(0, 0.055, 0.02);
    this.middleFrog.add(shadowDisc);

    const torso = new THREE.Mesh(new THREE.SphereGeometry(0.4, 12, 10), skinMat);
    torso.scale.set(1.02, 0.8, 0.96);
    torso.position.y = 0.31;
    torso.castShadow = true;
    torso.receiveShadow = true;
    this.middleFrog.add(torso);

    const head = new THREE.Mesh(new THREE.SphereGeometry(0.37, 12, 10), skinMat);
    head.scale.set(1.16, 0.74, 0.96);
    head.position.set(0, 0.58, 0.06);
    head.castShadow = true;
    head.receiveShadow = true;
    this.middleFrog.add(head);

    const belly = new THREE.Mesh(new THREE.SphereGeometry(0.31, 10, 8), bellyMat);
    belly.scale.set(0.9, 0.72, 0.62);
    belly.position.set(0, 0.28, 0.18);
    this.middleFrog.add(belly);

    for (const side of [-1, 1]) {
      const cheek = new THREE.Mesh(new THREE.SphereGeometry(0.13, 8, 7), bellyMat);
      cheek.scale.set(1.08, 0.74, 0.88);
      cheek.position.set(side * 0.27, 0.54, 0.24);
      this.middleFrog.add(cheek);
    }

    const chin = new THREE.Mesh(new THREE.SphereGeometry(0.21, 9, 6), bellyMat);
    chin.scale.set(1.2, 0.42, 0.76);
    chin.position.set(0, 0.51, 0.26);
    this.middleFrog.add(chin);

    this.addSmile(this.middleFrog, 0.56, 0.38, 0.25, 0x184f50);
    this.addNostrils(this.middleFrog, 0.068, 0.66, 0.39, 0.013, 0x144446);

    const scarfLower = new THREE.Mesh(new THREE.TorusGeometry(0.38, 0.076, 8, 18), scarfMat);
    scarfLower.rotation.x = Math.PI / 2.08;
    scarfLower.position.set(0, 0.42, 0.05);
    scarfLower.scale.set(1.1, 1, 1.08);
    scarfLower.castShadow = true;
    this.middleFrog.add(scarfLower);

    const scarfUpper = new THREE.Mesh(new THREE.TorusGeometry(0.38, 0.064, 7, 18), scarfStripeMat);
    scarfUpper.rotation.x = Math.PI / 2.16;
    scarfUpper.position.set(0, 0.48, 0.05);
    scarfUpper.scale.set(1.08, 0.98, 1.06);
    this.middleFrog.add(scarfUpper);

    const scarfTailPivot = new THREE.Group();
    scarfTailPivot.position.set(0.18, 0.41, 0.43);

    const scarfTail = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.23, 0.052), scarfMat);
    scarfTail.position.set(0, -0.11, 0.025);
    scarfTail.rotation.x = -0.1;
    scarfTail.rotation.z = 0.08;
    scarfTail.castShadow = true;
    scarfTailPivot.add(scarfTail);

    const scarfStripe = new THREE.Mesh(new THREE.BoxGeometry(0.146, 0.038, 0.058), scarfStripeMat);
    scarfStripe.position.set(0.01, -0.18, 0.035);
    scarfTailPivot.add(scarfStripe);

    for (let i = -1; i <= 1; i++) {
      const tassel = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.01, 0.068, 4), scarfStripeMat);
      tassel.position.set(0.01 + i * 0.042, -0.25, 0.038);
      scarfTailPivot.add(tassel);
    }
    this.middleFrog.add(scarfTailPivot);

    for (const side of [-1, 1]) {
      const leg = new THREE.Mesh(new THREE.SphereGeometry(0.19, 8, 7), limbMat);
      leg.scale.set(0.86, 0.74, 1.15);
      leg.position.set(side * 0.39, 0.19, -0.02);
      leg.rotation.z = side * 0.34;
      this.middleFrog.add(leg);
      this.addWebbedToes(this.middleFrog, side * 0.43, 0.09, 0.09, side * 0.65, 0.18, 0.78, limbMat, webMat);
    }

    const leftArm = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.072, 0.32, 6), limbMat);
    leftArm.position.set(-0.31, 0.24, 0.21);
    leftArm.rotation.z = -0.32;
    leftArm.rotation.x = 0.34;
    this.middleFrog.add(leftArm);
    this.addWebbedToes(this.middleFrog, -0.24, 0.11, 0.31, 0.16, 0.24, 0.7, limbMat, webMat);

    const rightArm = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.34, 6), limbMat);
    rightArm.position.set(0.45, 0.43, 0.14);
    rightArm.rotation.z = -1.08;
    rightArm.rotation.x = 0.2;
    this.middleFrog.add(rightArm);

    const rightHand = new THREE.Mesh(new THREE.SphereGeometry(0.072, 7, 6), limbMat);
    rightHand.position.set(0.6, 0.51, 0.18);
    this.middleFrog.add(rightHand);

    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.021, 0.025, 0.28, 5), poleMat);
    pole.rotation.z = Math.PI / 2 - 0.08;
    pole.position.set(0.64, 0.53, 0.18);
    this.middleFrog.add(pole);

    const lanternSwingGroup = new THREE.Group();
    lanternSwingGroup.position.set(0.68, 0.51, 0.18);

    const hookRing = new THREE.Mesh(new THREE.TorusGeometry(0.044, 0.011, 6, 12), brassMat);
    hookRing.position.y = -0.042;
    lanternSwingGroup.add(hookRing);

    const topRing = new THREE.Mesh(new THREE.TorusGeometry(0.062, 0.014, 6, 10), brassMat);
    topRing.rotation.x = Math.PI / 2;
    topRing.position.y = -0.086;
    lanternSwingGroup.add(topRing);

    const cap = new THREE.Mesh(new THREE.ConeGeometry(0.148, 0.105, 6), lanternFrameMat);
    cap.position.y = -0.125;
    lanternSwingGroup.add(cap);

    const brim = new THREE.Mesh(new THREE.TorusGeometry(0.132, 0.012, 5, 12), brassMat);
    brim.rotation.x = Math.PI / 2;
    brim.position.y = -0.172;
    lanternSwingGroup.add(brim);

    const glass = new THREE.Mesh(new THREE.CylinderGeometry(0.092, 0.084, 0.18, 8), glassMat);
    glass.position.y = -0.262;
    lanternSwingGroup.add(glass);

    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.112, 0.124, 0.052, 6), lanternFrameMat);
    base.position.y = -0.365;
    lanternSwingGroup.add(base);

    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
      const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.21, 4), brassMat);
      bar.position.set(Math.cos(a) * 0.098, -0.265, Math.sin(a) * 0.098);
      lanternSwingGroup.add(bar);
    }

    const lanternCore = new THREE.Mesh(new THREE.OctahedronGeometry(0.072, 0), flameMat);
    lanternCore.position.y = -0.262;
    lanternSwingGroup.add(lanternCore);

    const lanternHalo = new THREE.Mesh(new THREE.SphereGeometry(0.19, 10, 8), haloMat);
    lanternHalo.position.y = -0.262;
    lanternSwingGroup.add(lanternHalo);

    this.middleFrog.add(lanternSwingGroup);
    this.createFrogEyes(this.middleFrog, 1, skinMat, 0xc9a860, 0.25, 0.77, 0.22, 0.11);

    return { scarfTailPivot, lanternSwingGroup, lanternCore, lanternHalo };
  }

  private buildTopFrog(
    skinTex: THREE.CanvasTexture,
    acornTex: THREE.CanvasTexture,
    autumnLeaves: THREE.CanvasTexture[],
  ): void {
    const skinMat = new THREE.MeshStandardMaterial({
      map: skinTex,
      color: 0xffffff,
      roughness: 0.58,
      metalness: 0.02,
    });
    const limbMat = new THREE.MeshStandardMaterial({ color: 0xe6d4a6, roughness: 0.64 });
    const blushMat = new THREE.MeshStandardMaterial({ color: 0xeea496, roughness: 0.74 });
    const acornMat = new THREE.MeshStandardMaterial({
      map: acornTex,
      color: 0xffffff,
      roughness: 0.85,
      metalness: 0.02,
    });
    const stemMat = new THREE.MeshStandardMaterial({ color: 0x5f381b, roughness: 0.88 });
    const petalMats = autumnLeaves.map(
      (tex) =>
        new THREE.MeshStandardMaterial({
          map: tex,
          color: 0xffffff,
          roughness: 0.82,
          metalness: 0.02,
          side: THREE.DoubleSide,
        }),
    );
    const webMat = new THREE.MeshStandardMaterial({ color: 0xd9bf8c, roughness: 0.72 });
    this.frogBodyMats.push(skinMat);

    const shadowDisc = new THREE.Mesh(
      new THREE.CircleGeometry(0.21, 10),
      new THREE.MeshBasicMaterial({ color: 0x162d2b, transparent: true, opacity: 0.25, depthWrite: false }),
    );
    shadowDisc.rotation.x = -Math.PI / 2;
    shadowDisc.position.set(0, 0.058, 0.02);
    this.topFrog.add(shadowDisc);

    const torso = new THREE.Mesh(new THREE.SphereGeometry(0.28, 12, 9), skinMat);
    torso.scale.set(1.04, 0.86, 0.98);
    torso.position.y = 0.25;
    torso.castShadow = true;
    torso.receiveShadow = true;
    this.topFrog.add(torso);

    for (const side of [-1, 1]) {
      const leg = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 6), limbMat);
      leg.scale.set(0.95, 0.76, 1.12);
      leg.position.set(side * 0.26, 0.16, 0.02);
      this.topFrog.add(leg);
      this.addWebbedToes(this.topFrog, side * 0.28, 0.09, 0.11, side * 0.55, 0.18, 0.54, limbMat, webMat);

      const arm = new THREE.Mesh(new THREE.SphereGeometry(0.058, 7, 5), limbMat);
      arm.scale.set(1.12, 0.72, 0.82);
      arm.position.set(side * 0.15, 0.26, 0.25);
      this.topFrog.add(arm);
      this.addWebbedToes(this.topFrog, side * 0.11, 0.26, 0.28, -side * 0.55, 0.35, 0.44, limbMat, webMat);
    }

    this.topHeadGroup.position.y = 0.47;
    this.topFrog.add(this.topHeadGroup);

    const head = new THREE.Mesh(new THREE.SphereGeometry(0.27, 12, 9), skinMat);
    head.scale.set(1.14, 0.82, 0.98);
    head.position.set(0, 0.06, 0.02);
    head.castShadow = true;
    head.receiveShadow = true;
    this.topHeadGroup.add(head);

    for (const side of [-1, 1]) {
      const cheek = new THREE.Mesh(new THREE.SphereGeometry(0.095, 8, 6), skinMat);
      cheek.scale.set(1.06, 0.76, 0.85);
      cheek.position.set(side * 0.19, 0.03, 0.17);
      this.topHeadGroup.add(cheek);

      const blush = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 6), blushMat);
      blush.scale.set(1, 0.72, 0.48);
      blush.position.set(side * 0.22, 0.045, 0.22);
      this.topHeadGroup.add(blush);
    }

    const chin = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 6), skinMat);
    chin.scale.set(1.16, 0.44, 0.78);
    chin.position.set(0, 0.005, 0.19);
    this.topHeadGroup.add(chin);

    this.addSmile(this.topHeadGroup, 0.05, 0.28, 0.18, 0x9b8266);
    this.addNostrils(this.topHeadGroup, 0.05, 0.125, 0.275, 0.01, 0x8e7257);
    this.createFrogEyes(this.topHeadGroup, 2, skinMat, 0xd4b568, 0.19, 0.2, 0.15, 0.09);

    this.leafParachute.position.y = 0.32;
    const petalCount = 7;
    for (let i = 0; i < petalCount; i++) {
      const angle = (i / petalCount) * Math.PI * 2 + 0.18;
      const mat = petalMats[i % petalMats.length];
      const petal = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.42, 4), mat);
      petal.scale.set(1.12, 1, 0.16);
      petal.rotation.order = 'YXZ';
      petal.rotation.y = angle;
      petal.rotation.x = Math.PI / 2 + 0.12;
      petal.position.set(Math.sin(angle) * 0.22, 0.005, Math.cos(angle) * 0.22);
      petal.castShadow = true;
      this.leafParachute.add(petal);
    }
    this.leafParachute.scale.set(0.86, 0.86, 0.86);
    this.topHeadGroup.add(this.leafParachute);

    const acornDome = new THREE.Mesh(
      new THREE.SphereGeometry(0.23, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.54),
      acornMat,
    );
    acornDome.scale.set(1.08, 0.84, 1.08);
    acornDome.position.y = 0.31;
    acornDome.castShadow = true;
    this.defaultAcornHatGroup.add(acornDome);

    const acornBrim = new THREE.Mesh(new THREE.TorusGeometry(0.232, 0.044, 7, 16), stemMat);
    acornBrim.rotation.x = Math.PI / 2;
    acornBrim.scale.set(1.04, 1.04, 0.92);
    acornBrim.position.y = 0.33;
    this.defaultAcornHatGroup.add(acornBrim);

    const acornTrim = new THREE.Mesh(new THREE.TorusGeometry(0.225, 0.022, 6, 16), acornMat);
    acornTrim.rotation.x = Math.PI / 2;
    acornTrim.position.y = 0.355;
    this.defaultAcornHatGroup.add(acornTrim);

    const acornStem = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.04, 0.17, 5), stemMat);
    acornStem.position.set(0.03, 0.54, -0.01);
    acornStem.rotation.z = -0.28;
    this.defaultAcornHatGroup.add(acornStem);

    this.topHeadGroup.add(this.defaultAcornHatGroup);
    this.topHeadGroup.add(this.cosmeticHatGroup);
  }

  private buildCosmeticHats(): void {
    // 1) Leaf Beret ('leaf')
    const leafGroup = this.cosmeticHatMeshes.leaf;
    const beretMat = new THREE.MeshStandardMaterial({
      color: 0x3ba84c,
      roughness: 0.62,
      metalness: 0.04,
      side: THREE.DoubleSide,
    });
    const veinMat = new THREE.MeshStandardMaterial({ color: 0x8be278, roughness: 0.55 });
    const stemMat = new THREE.MeshStandardMaterial({ color: 0x266c31, roughness: 0.72 });
    const dewMat = new THREE.MeshStandardMaterial({
      color: 0xd8fbff,
      emissive: 0x52d6f4,
      emissiveIntensity: 0.35,
      roughness: 0.1,
      metalness: 0.15,
    });

    const beretDisc = new THREE.Mesh(new THREE.SphereGeometry(0.32, 14, 10), beretMat);
    beretDisc.scale.set(1.22, 0.34, 1.15);
    beretDisc.position.set(-0.02, 0.37, 0.01);
    beretDisc.rotation.z = 0.18;
    beretDisc.rotation.x = -0.08;
    beretDisc.castShadow = true;
    leafGroup.add(beretDisc);

    const beretTip = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.28, 5), beretMat);
    beretTip.scale.set(1, 1, 0.3);
    beretTip.position.set(-0.34, 0.33, -0.03);
    beretTip.rotation.z = Math.PI / 2 + 0.24;
    leafGroup.add(beretTip);

    const beretVein = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.018, 0.44, 5), veinMat);
    beretVein.rotation.z = Math.PI / 2 + 0.18;
    beretVein.position.set(-0.04, 0.45, 0.01);
    leafGroup.add(beretVein);

    const beretStem = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.026, 0.15, 5), stemMat);
    beretStem.position.set(0.08, 0.48, -0.02);
    beretStem.rotation.z = -0.35;
    leafGroup.add(beretStem);

    const dewdrop = new THREE.Mesh(new THREE.SphereGeometry(0.038, 8, 6), dewMat);
    dewdrop.position.set(-0.18, 0.44, 0.12);
    leafGroup.add(dewdrop);

    leafGroup.visible = false;
    this.cosmeticHatGroup.add(leafGroup);

    // 2) Mini Red-Spotted Mushroom Cap ('mushroom')
    const mushGroup = this.cosmeticHatMeshes.mushroom;
    const mushCapMat = new THREE.MeshStandardMaterial({
      color: 0xd9342b,
      roughness: 0.46,
      metalness: 0.03,
    });
    const mushGillMat = new THREE.MeshStandardMaterial({
      color: 0xf7e7c8,
      roughness: 0.78,
    });
    const mushSpotMat = new THREE.MeshStandardMaterial({
      color: 0xfff8eb,
      roughness: 0.52,
    });

    const mushCap = new THREE.Mesh(
      new THREE.SphereGeometry(0.36, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.56),
      mushCapMat,
    );
    mushCap.scale.set(1.12, 0.88, 1.12);
    mushCap.position.y = 0.31;
    mushCap.castShadow = true;
    mushGroup.add(mushCap);

    const mushGills = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.24, 0.055, 16), mushGillMat);
    mushGills.position.y = 0.315;
    mushGroup.add(mushGills);

    const spotCoords: ReadonlyArray<[number, number, number, number]> = [
      [0, 0.61, 0.02, 0.072],
      [0.24, 0.49, 0.18, 0.062],
      [-0.25, 0.48, 0.16, 0.058],
      [0.22, 0.47, -0.2, 0.06],
      [-0.21, 0.49, -0.22, 0.055],
      [0.02, 0.44, 0.32, 0.056],
      [-0.03, 0.44, -0.32, 0.054],
    ];
    const spotGeo = new THREE.SphereGeometry(1, 8, 6);
    for (const [sx, sy, sz, sr] of spotCoords) {
      const spot = new THREE.Mesh(spotGeo, mushSpotMat);
      spot.position.set(sx, sy, sz);
      spot.scale.set(sr, sr * 0.65, sr);
      mushGroup.add(spot);
    }

    mushGroup.visible = false;
    this.cosmeticHatGroup.add(mushGroup);

    // 3) Golden King Crown ('crown')
    const crownGroup = this.cosmeticHatMeshes.crown;
    const goldMat = new THREE.MeshStandardMaterial({
      color: 0xf7c63c,
      emissive: 0x5c3c00,
      emissiveIntensity: 0.22,
      roughness: 0.24,
      metalness: 0.78,
    });
    const velvetMat = new THREE.MeshStandardMaterial({
      color: 0xa41c2f,
      roughness: 0.82,
    });
    const rubyMat = new THREE.MeshStandardMaterial({
      color: 0xff2b55,
      emissive: 0xa80b2a,
      emissiveIntensity: 0.65,
      roughness: 0.15,
      metalness: 0.2,
    });
    const emeraldMat = new THREE.MeshStandardMaterial({
      color: 0x26df80,
      emissive: 0x0a7c40,
      emissiveIntensity: 0.55,
      roughness: 0.15,
      metalness: 0.2,
    });

    const crownBand = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.21, 0.14, 14, 1, true), goldMat);
    crownBand.material.side = THREE.DoubleSide;
    crownBand.position.y = 0.39;
    crownBand.castShadow = true;
    crownGroup.add(crownBand);

    const crownRim = new THREE.Mesh(new THREE.TorusGeometry(0.215, 0.024, 7, 16), goldMat);
    crownRim.rotation.x = Math.PI / 2;
    crownRim.position.y = 0.33;
    crownGroup.add(crownRim);

    const crownCushion = new THREE.Mesh(
      new THREE.SphereGeometry(0.2, 10, 7, 0, Math.PI * 2, 0, Math.PI * 0.5),
      velvetMat,
    );
    crownCushion.scale.set(1, 0.75, 1);
    crownCushion.position.y = 0.39;
    crownGroup.add(crownCushion);

    const spireCount = 5;
    for (let i = 0; i < spireCount; i++) {
      const a = (i / spireCount) * Math.PI * 2;
      const sx = Math.sin(a) * 0.22;
      const sz = Math.cos(a) * 0.22;

      const spire = new THREE.Mesh(new THREE.ConeGeometry(0.068, 0.19, 4), goldMat);
      spire.position.set(sx, 0.52, sz);
      spire.rotation.y = a;
      spire.castShadow = true;
      crownGroup.add(spire);

      const pearl = new THREE.Mesh(new THREE.SphereGeometry(0.032, 7, 6), goldMat);
      pearl.position.set(sx, 0.62, sz);
      crownGroup.add(pearl);

      const gem = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.034, 0),
        i === 0 ? rubyMat : emeraldMat,
      );
      gem.position.set(Math.sin(a) * 0.24, 0.39, Math.cos(a) * 0.24);
      crownGroup.add(gem);
    }

    crownGroup.visible = false;
    this.cosmeticHatGroup.add(crownGroup);

    // 4) Explorer Glasses ('glasses')
    const glassesGroup = this.cosmeticHatMeshes.glasses;
    const frameMat = new THREE.MeshStandardMaterial({
      color: 0xb98238,
      roughness: 0.32,
      metalness: 0.68,
    });
    const lensMat = new THREE.MeshStandardMaterial({
      color: 0x8be9ff,
      emissive: 0x2a88aa,
      emissiveIntensity: 0.28,
      roughness: 0.08,
      metalness: 0.2,
      transparent: true,
      opacity: 0.52,
    });
    const strapMat = new THREE.MeshStandardMaterial({ color: 0x5c371c, roughness: 0.85 });

    for (const side of [-1, 1]) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.112, 0.018, 7, 16), frameMat);
      ring.position.set(side * 0.195, 0.2, 0.26);
      ring.rotation.y = side * 0.22;
      glassesGroup.add(ring);

      const lens = new THREE.Mesh(new THREE.CircleGeometry(0.1, 14), lensMat);
      lens.position.set(side * 0.195, 0.2, 0.262);
      lens.rotation.y = side * 0.22;
      glassesGroup.add(lens);

      const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.24, 5), strapMat);
      arm.rotation.x = Math.PI / 2;
      arm.position.set(side * 0.295, 0.2, 0.14);
      glassesGroup.add(arm);
    }

    const bridge = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.16, 6), frameMat);
    bridge.rotation.z = Math.PI / 2;
    bridge.position.set(0, 0.215, 0.275);
    glassesGroup.add(bridge);

    glassesGroup.visible = false;
    this.cosmeticHatGroup.add(glassesGroup);
  }

  private buildLilyParasol(): void {
    const stemMat = new THREE.MeshStandardMaterial({ color: 0x2e7d34, roughness: 0.72 });
    const padMat = new THREE.MeshStandardMaterial({
      color: 0x35ab4e,
      roughness: 0.56,
      metalness: 0.03,
      side: THREE.DoubleSide,
    });
    const veinMat = new THREE.MeshStandardMaterial({ color: 0x8de27e, roughness: 0.6 });
    const lotusMat = new THREE.MeshStandardMaterial({
      color: 0xff8ec6,
      emissive: 0x6b1844,
      emissiveIntensity: 0.22,
      roughness: 0.45,
    });
    const stamenMat = new THREE.MeshStandardMaterial({
      color: 0xffdc58,
      emissive: 0x885c00,
      emissiveIntensity: 0.35,
      roughness: 0.4,
    });

    this.lilyParasolGroup.position.set(0, 0.36, 0);

    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.034, 0.88, 6), stemMat);
    stem.position.y = 0.42;
    stem.castShadow = true;
    this.lilyParasolGroup.add(stem);

    // Wide notched lilypad canopy umbrella
    const canopy = new THREE.Mesh(
      new THREE.CylinderGeometry(0.95, 1.06, 0.09, 18, 1, false, 0.28, Math.PI * 1.82),
      padMat,
    );
    canopy.position.y = 0.86;
    canopy.castShadow = true;
    canopy.receiveShadow = true;
    this.lilyParasolGroup.add(canopy);

    // Radiating leaf veins across the lilypad canopy
    for (let i = 0; i < 7; i++) {
      const a = 0.52 + (i / 6) * (Math.PI * 1.56);
      const vein = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.024, 0.86), veinMat);
      vein.position.set(Math.sin(a) * 0.44, 0.905, Math.cos(a) * 0.44);
      vein.rotation.y = a;
      this.lilyParasolGroup.add(vein);
    }

    // Blooming pink lotus flower crown perched atop the lilypad
    const lotusCenter = new THREE.Mesh(new THREE.SphereGeometry(0.085, 8, 6), stamenMat);
    lotusCenter.position.set(0, 0.94, 0);
    this.lilyParasolGroup.add(lotusCenter);

    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const petal = new THREE.Mesh(new THREE.ConeGeometry(0.075, 0.22, 4), lotusMat);
      petal.scale.set(1, 1, 0.45);
      petal.position.set(Math.sin(a) * 0.13, 0.97, Math.cos(a) * 0.13);
      petal.rotation.order = 'YXZ';
      petal.rotation.y = a;
      petal.rotation.x = 0.65;
      this.lilyParasolGroup.add(petal);
    }

    this.lilyParasolGroup.scale.setScalar(0.001);
    this.lilyParasolGroup.visible = false;
    this.topHeadGroup.add(this.lilyParasolGroup);
  }

  getTongueMaxRange(): number {
    return this.abilities.longTongue ? 20.0 : 13.5;
  }

  setCosmeticHat(hat: CosmeticHatId): void {
    this.currentHat = hat;
    this.cosmeticHatMeshes.leaf.visible = hat === 'leaf';
    this.cosmeticHatMeshes.mushroom.visible = hat === 'mushroom';
    this.cosmeticHatMeshes.crown.visible = hat === 'crown';
    this.cosmeticHatMeshes.glasses.visible = hat === 'glasses';
    // Keep the classic acorn cap when 'none' or wearing face-mounted explorer 'glasses'
    this.defaultAcornHatGroup.visible = hat === 'none' || hat === 'glasses';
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
    } else {
      this.anchorPos = null;
      this.isTowerSplit = false;
    }
  }

  getCurrentHeight(): number {
    return this.isSquashed || this.isTowerSplit ? SQUASH_HEIGHT : NORMAL_HEIGHT;
  }

  getForwardVector(target: THREE.Vector3): THREE.Vector3 {
    return target.set(Math.sin(this.yaw), 0, Math.cos(this.yaw)).normalize();
  }

  getMouthWorldPosition(target: THREE.Vector3): THREE.Vector3 {
    const mouthY = this.anchorPos
      ? 0.62
      : this.isSquashed || this.isTowerSplit
        ? 0.86
        : 1.54;
    target.set(0, mouthY * HERO_SCALE, 0.42 * HERO_SCALE);
    target.applyAxisAngle(this._up, this.yaw);
    target.add(this.position);
    return target;
  }

  triggerSquashImpulse(impulse: number): void {
    this.squashY.velocity += impulse;
    if (impulse < -1) {
      this.bottomLoadCompress = Math.min(0.14, this.bottomLoadCompress + Math.abs(impulse) * 0.022);
    }
  }

  triggerHurtFlash(): void {
    this.hurtFlashTimer = 0.28;
    this.invulnTimer = 1.6;
  }

  fireTongue(target: Vec3Like, isGrappling: boolean): void {
    this.tongue.active = true;
    this.tongue.timer = 0;
    this.tongue.duration = isGrappling ? 0.55 : 0.24;
    this.tongue.targetPos.set(target.x, target.y, target.z);
    this.tongue.isGrappling = isGrappling;
    if (isGrappling) {
      this.tongue.grappleAnchor.set(target.x, target.y, target.z);
      this.tongue.grappleTimer = 0.52;
    }
    this.midWobbleZ.velocity += 2.6;
    this.topWobbleZ.velocity -= 1.2;
  }

  updateVisuals(
    dt: number,
    elapsed: number,
    groundY: number,
    nearestBugPos: Vec3Like | null,
    inDarkCave: boolean,
    lockedTargetPos: Vec3Like | null = null,
  ): void {
    const safeDt = Math.max(dt, 0.008);
    this.root.position.copy(this.position);
    this.root.rotation.y = this.yaw;

    const accX = (this.velocity.x - this.prevVelX) / safeDt;
    const accZ = (this.velocity.z - this.prevVelZ) / safeDt;
    this.prevVelX = this.velocity.x;
    this.prevVelZ = this.velocity.z;

    let dYaw = this.yaw - this.prevYaw;
    while (dYaw > Math.PI) dYaw -= Math.PI * 2;
    while (dYaw < -Math.PI) dYaw += Math.PI * 2;
    this.prevYaw = this.yaw;

    const yawRate = THREE.MathUtils.clamp(dYaw / safeDt, -10, 10);
    const cosY = Math.cos(-this.yaw);
    const sinY = Math.sin(-this.yaw);
    const localAccX = accX * cosY - accZ * sinY;
    const localAccZ = accX * sinY + accZ * cosY;

    const targetMidX = THREE.MathUtils.clamp(-localAccX * 0.0085 + yawRate * 0.015, -0.14, 0.14);
    const targetMidZ = THREE.MathUtils.clamp(-localAccZ * 0.0085, -0.14, 0.14);
    this.midWobbleX = stepSpring(this.midWobbleX, targetMidX, 125, 16.5, dt);
    this.midWobbleZ = stepSpring(this.midWobbleZ, targetMidZ, 125, 16.5, dt);

    const targetTopX = THREE.MathUtils.clamp(this.midWobbleX.offset * 1.25 - localAccX * 0.003, -0.22, 0.22);
    const targetTopZ = THREE.MathUtils.clamp(this.midWobbleZ.offset * 1.25 - localAccZ * 0.003, -0.22, 0.22);
    this.topWobbleX = stepSpring(this.topWobbleX, targetTopX, 92, 14.5, dt);
    this.topWobbleZ = stepSpring(this.topWobbleZ, targetTopZ, 92, 14.5, dt);

    const horizSpeed = Math.hypot(this.velocity.x, this.velocity.z);
    const shouldHop = this.onGround && horizSpeed > 0.35 && !this.isSquashed;
    this.hopBlend = THREE.MathUtils.damp(this.hopBlend, shouldHop ? 1 : 0, 10, dt);

    if (this.onGround && horizSpeed > 0.2) {
      const rate = this.isSquashed ? 4.8 : 4.2 + horizSpeed * 0.62;
      this.walkCycle += rate * dt;
    }

    const cycleNorm = (((this.walkCycle % Math.PI) + Math.PI) % Math.PI) / Math.PI;
    let hopY = 0;
    let hopSquash = 0;
    let hopPitch = 0;
    if (this.hopBlend > 0.01) {
      if (cycleNorm < 0.18) {
        const t = cycleNorm / 0.18;
        hopSquash = -0.075 * Math.sin(t * Math.PI) * this.hopBlend;
        hopPitch = 0.065 * t * this.hopBlend;
      } else if (cycleNorm < 0.84) {
        const t = ((cycleNorm - 0.18) / 0.66) * Math.PI;
        hopY = Math.pow(Math.max(0, Math.sin(t)), 0.75) * 0.34 * this.hopBlend;
        hopSquash = 0.055 * Math.sin(t) * this.hopBlend;
        hopPitch = Math.cos(t) * 0.07 * this.hopBlend;
      } else {
        const t = (cycleNorm - 0.84) / 0.16;
        hopSquash = -0.09 * Math.sin(t * Math.PI) * this.hopBlend;
        hopPitch = -0.035 * Math.sin(t * Math.PI) * this.hopBlend;
      }
    }

    const idle = this.onGround && horizSpeed < 0.35;
    this.breathBlend = THREE.MathUtils.damp(this.breathBlend, idle ? 1 : 0, 5, dt);
    const breath = Math.sin(elapsed * 2.2) * 0.025 * this.breathBlend;

    const targetLeanX = THREE.MathUtils.clamp((this.midWobbleZ.offset + this.topWobbleZ.offset * 0.45) * 0.42, -0.11, 0.11);
    const targetLeanZ = THREE.MathUtils.clamp(-(this.midWobbleX.offset + this.topWobbleX.offset * 0.45) * 0.42, -0.11, 0.11);
    this.bottomLeanX = THREE.MathUtils.damp(this.bottomLeanX, targetLeanX, 11, dt);
    this.bottomLeanZ = THREE.MathUtils.damp(this.bottomLeanZ, targetLeanZ, 11, dt);

    const targetLoad = Math.min(
      0.065,
      (Math.abs(this.midWobbleX.offset) + Math.abs(this.midWobbleZ.offset)) * 0.22,
    );
    this.bottomLoadCompress = THREE.MathUtils.damp(this.bottomLoadCompress, targetLoad, 9, dt);

    const isAnchored = this.anchorPos !== null;
    const isMiniCrawl = this.isSquashed || (this.isTowerSplit && !isAnchored);

    // Handle bottom-frog pressure-plate anchoring (Chapter 3 split mechanic)
    if (isAnchored && this.anchorPos) {
      if (!this.bottomDetached) {
        this.anchorHost.add(this.bottomFrog);
        this.bottomDetached = true;
      }
      this.anchorHost.visible = true;
      this.anchorHost.position.copy(this.anchorPos);
      this.anchorShadow.visible = true;
      this.anchorShadow.position.set(this.anchorPos.x, this.anchorPos.y + 0.025, this.anchorPos.z);
    } else if (this.bottomDetached) {
      this.towerPivot.add(this.bottomFrog);
      this.bottomFrog.scale.set(1, 1, 1);
      this.anchorHost.visible = false;
      this.anchorShadow.visible = false;
      this.bottomDetached = false;
    }

    const targetSquash = isMiniCrawl ? (this.isTowerSplit ? 0.46 : 0.52) : this.isGliding ? 1.06 : 1;
    this.squashY = stepSpring(this.squashY, targetSquash, 180, 16, dt);

    const sy = THREE.MathUtils.clamp(
      this.squashY.offset + breath + hopSquash - this.bottomLoadCompress * 0.45,
      0.42,
      1.38,
    );
    const sxz = 1 / Math.sqrt(sy);
    this.towerPivot.scale.set(sxz, sy, sxz);

    const crawlBob = isMiniCrawl && horizSpeed > 0.2 ? Math.abs(Math.sin(this.walkCycle)) * 0.05 : 0;
    if (isAnchored) {
      const seatBreath = Math.sin(elapsed * 2.4) * 0.025;
      this.bottomFrog.position.set(0, 0, 0);
      this.bottomFrog.scale.set(1.06, 0.92 + seatBreath, 1.06);
      this.bottomFrog.rotation.set(0, 0, 0);
    } else {
      this.bottomFrog.position.set(0, hopY + crawlBob - this.bottomLoadCompress * 0.22, 0);
      this.bottomFrog.rotation.x = THREE.MathUtils.clamp(this.bottomLeanX + hopPitch, -0.125, 0.125);
      this.bottomFrog.rotation.z = THREE.MathUtils.clamp(this.bottomLeanZ, -0.11, 0.11);
    }

    // Independent eye blinks
    const blinkDur = 0.12;
    for (let i = 0; i < 3; i++) {
      let eyeScaleY = 1;
      if (this.blinkProg[i] >= 0) {
        this.blinkProg[i] += dt;
        if (this.blinkProg[i] >= blinkDur) {
          this.blinkProg[i] = -1;
          this.blinkWait[i] = 3 + Math.random() * 2;
        } else {
          const p = this.blinkProg[i] / blinkDur;
          eyeScaleY = 1 - 0.88 * Math.sin(p * Math.PI);
        }
      } else {
        this.blinkWait[i] -= dt;
        if (this.blinkWait[i] <= 0) {
          this.blinkProg[i] = 0;
        }
      }
      for (const eye of this.frogEyeGroups[i]) {
        eye.scale.y = eyeScaleY;
      }
    }

    const midMag = Math.hypot(this.midWobbleX.offset, this.midWobbleZ.offset);
    const midLift = Math.min(0.025, midMag * 0.145);
    const baseMidY = isAnchored ? 0.04 : isMiniCrawl ? 0.74 : 1.08;
    this.middleFrog.position.x = this.midWobbleX.offset * 0.38;
    this.middleFrog.position.z = this.midWobbleZ.offset * 0.38;
    this.middleFrog.position.y =
      baseMidY + midLift + hopY * 1.06 + crawlBob + breath * 0.35 - this.bottomLoadCompress * 0.25;
    this.middleFrog.rotation.z = -this.midWobbleX.offset * 0.48;
    this.middleFrog.rotation.x = this.midWobbleZ.offset * 0.48 + hopPitch * 0.5;

    // Bottom frog hind-leg jump kick & landing tuck
    const airborneKick = isAnchored
      ? -0.18
      : !this.onGround
        ? THREE.MathUtils.clamp(this.velocity.y * 0.06, -0.32, 0.55)
        : Math.sin(this.walkCycle) * 0.14 * this.hopBlend;
    for (let i = 0; i < this.bottomThighs.length; i++) {
      this.bottomThighs[i].rotation.x = THREE.MathUtils.damp(
        this.bottomThighs[i].rotation.x,
        airborneKick,
        12,
        dt,
      );
    }

    this.scarfTailPivot.rotation.z = 0.06 + Math.sin(elapsed * 4.5 + this.walkCycle) * 0.1 - this.midWobbleX.offset * 0.45;
    this.scarfTailPivot.rotation.x = -0.05 - horizSpeed * 0.028 + Math.cos(elapsed * 3.8) * 0.04;

    // Spring-damped pendulum inertia for the brass lantern
    const targetLanternZ = THREE.MathUtils.clamp(
      Math.sin(elapsed * 3.2 + this.walkCycle * 0.7) * 0.08 + this.midWobbleX.offset * 1.15,
      -0.48,
      0.48,
    );
    const targetLanternX = THREE.MathUtils.clamp(
      -this.midWobbleZ.offset * 1.15 - (this.onGround ? 0 : THREE.MathUtils.clamp(this.velocity.y * 0.018, -0.25, 0.25)),
      -0.48,
      0.48,
    );
    this.lanternSwingZ = stepSpring(this.lanternSwingZ, targetLanternZ, 95, 10.5, dt);
    this.lanternSwingX = stepSpring(this.lanternSwingX, targetLanternX, 95, 10.5, dt);
    this.lanternSwingGroup.rotation.z = this.lanternSwingZ.offset;
    this.lanternSwingGroup.rotation.x = this.lanternSwingX.offset;

    const targetHug = this.topFrogHugging ? 1 : 0;
    this.hugBlend = THREE.MathUtils.damp(this.hugBlend, targetHug, 8, dt);
    const topMag = Math.hypot(this.topWobbleX.offset, this.topWobbleZ.offset);
    const topLift = Math.min(0.028, topMag * 0.1);
    this.topFrog.position.x = this.topWobbleX.offset * 0.62 * (1 - this.hugBlend * 0.6);
    this.topFrog.position.z =
      this.topWobbleZ.offset * 0.62 * (1 - this.hugBlend * 0.6) +
      this.hugBlend * 0.05 +
      (this.isTowerSplit && !isAnchored ? 0.12 : 0);
    const baseTopY = isAnchored ? 0.84 : isMiniCrawl ? 1.28 : 1.88;
    this.topFrog.position.y =
      baseTopY - this.hugBlend * 0.05 + topLift + hopY * 1.12 + crawlBob + breath * 0.5 - this.bottomLoadCompress * 0.28;
    this.topFrog.rotation.z =
      -this.topWobbleX.offset * 0.58 + (this.topFrogHugging ? Math.sin(elapsed * 22) * 0.035 : 0);
    this.topFrog.rotation.x = this.topWobbleZ.offset * 0.58 + this.hugBlend * 0.16 + hopPitch * 0.35;

    // Springy leaf parachute OR unlocked Lilypad Parasol unfurl during glide
    const usingLilyParasol = this.isGliding && this.abilities.lilyGlide;
    const usingLeafChute = this.isGliding && !this.abilities.lilyGlide;

    this.chuteSpring = stepSpring(this.chuteSpring, usingLeafChute ? 1 : 0, 165, 13.5, dt);
    this.glideUnfurl = THREE.MathUtils.clamp(this.chuteSpring.offset, 0, 1.22);
    const flutter = usingLeafChute ? Math.sin(elapsed * 14) * 0.035 : 0;
    const chuteScale = 0.86 + this.glideUnfurl * 1.06 + flutter;
    this.leafParachute.scale.set(chuteScale, 0.86 + this.glideUnfurl * 0.25, chuteScale);
    if (usingLeafChute) {
      this.leafParachute.rotation.y += 1.65 * dt;
    }
    this.leafParachute.rotation.z = THREE.MathUtils.damp(
      this.leafParachute.rotation.z,
      usingLeafChute ? Math.sin(elapsed * 5.2) * 0.12 - this.midWobbleX.offset * 0.45 : 0,
      8,
      dt,
    );
    this.leafParachute.rotation.x = THREE.MathUtils.damp(
      this.leafParachute.rotation.x,
      usingLeafChute ? Math.cos(elapsed * 4.3) * 0.09 + this.midWobbleZ.offset * 0.35 : 0,
      8,
      dt,
    );

    this.lilyParasolSpring = stepSpring(this.lilyParasolSpring, usingLilyParasol ? 1 : 0, 175, 14, dt);
    const parasolOpen = THREE.MathUtils.clamp(this.lilyParasolSpring.offset, 0, 1.18);
    if (parasolOpen > 0.02 || usingLilyParasol) {
      this.lilyParasolGroup.visible = true;
      const pFlutter = usingLilyParasol ? Math.sin(elapsed * 11) * 0.03 : 0;
      const pScale = Math.max(0.01, parasolOpen * 1.02 + pFlutter);
      this.lilyParasolGroup.scale.set(pScale, Math.max(0.01, parasolOpen), pScale);
      if (usingLilyParasol) {
        this.lilyParasolGroup.rotation.y += 0.9 * dt;
      }
      this.lilyParasolGroup.rotation.z = THREE.MathUtils.damp(
        this.lilyParasolGroup.rotation.z,
        usingLilyParasol ? Math.sin(elapsed * 4.6) * 0.11 - this.midWobbleX.offset * 0.35 : 0,
        8,
        dt,
      );
      this.lilyParasolGroup.rotation.x = THREE.MathUtils.damp(
        this.lilyParasolGroup.rotation.x,
        usingLilyParasol ? Math.cos(elapsed * 3.8) * 0.08 + this.midWobbleZ.offset * 0.28 : 0,
        8,
        dt,
      );
    } else {
      this.lilyParasolGroup.visible = false;
    }

    // Top frog looks toward locked tongue target, nearest glowing bug, or scans curiously when idle
    const lookPos = lockedTargetPos ?? nearestBugPos;
    let lookTarget = 0;
    let headTiltTarget = 0;
    if (lookPos) {
      const bx = lookPos.x - this.position.x;
      const bz = lookPos.z - this.position.z;
      const dist = Math.hypot(bx, bz);
      if (dist < 16 && dist > 0.5) {
        let rel = Math.atan2(bx, bz) - this.yaw;
        while (rel > Math.PI) rel -= Math.PI * 2;
        while (rel < -Math.PI) rel += Math.PI * 2;
        lookTarget = THREE.MathUtils.clamp(rel, -1.25, 1.25);
        headTiltTarget = THREE.MathUtils.clamp(rel * 0.14, -0.14, 0.14);
      }
    } else if (idle) {
      lookTarget = Math.sin(elapsed * 0.72) * 0.24 * this.breathBlend;
      headTiltTarget = Math.sin(elapsed * 1.05 + 0.6) * 0.11 * this.breathBlend;
    }
    this.topHeadLookYaw = THREE.MathUtils.damp(this.topHeadLookYaw, lookTarget, 7, dt);
    this.topHeadTiltZ = THREE.MathUtils.damp(this.topHeadTiltZ, headTiltTarget, 6, dt);
    this.topHeadGroup.rotation.y = this.topHeadLookYaw;
    this.topHeadGroup.rotation.z = this.topHeadTiltZ;

    // Lantern glow & flicker
    const baseIntensity = inDarkCave ? 14 : 4.6;
    const flicker = Math.sin(elapsed * 8.6) * 0.35 + Math.cos(elapsed * 13.4) * 0.18;
    this.lanternLight.intensity = baseIntensity + flicker;
    this.lanternLight.distance = inDarkCave ? 28 : 17;
    this.lanternMesh.rotation.y = elapsed * 1.3;
    this.lanternHalo.scale.setScalar(1 + Math.sin(elapsed * 7.2) * 0.08);

    // Chapter 4 water-cool shield aura animation
    if (this.coolingShieldRemaining > 0) {
      this.coolingAuraGroup.visible = true;
      const lowWarn = this.coolingShieldRemaining < 3.0;
      const pulseSpeed = lowWarn ? 12.0 : 3.4;
      const pulse = 0.5 + 0.5 * Math.sin(elapsed * pulseSpeed);
      const fade = Math.min(1, this.coolingShieldRemaining / 1.2);

      this.coolingRingMain.rotation.z = elapsed * 1.8;
      this.coolingRingMain.position.y = 0.42 + Math.sin(elapsed * 3.0) * 0.07;
      this.coolingRingMain.scale.setScalar(1 + pulse * 0.055);
      (this.coolingRingMain.material as THREE.MeshBasicMaterial).opacity =
        (lowWarn ? 0.3 + pulse * 0.52 : 0.68) * fade;

      this.coolingRingSecondary.rotation.z = -elapsed * 2.3;
      this.coolingRingSecondary.position.y = 1.08 + Math.cos(elapsed * 2.6) * 0.09;
      (this.coolingRingSecondary.material as THREE.MeshBasicMaterial).opacity =
        (lowWarn ? 0.2 + pulse * 0.35 : 0.44) * fade;

      for (let i = 0; i < this.coolingDroplets.length; i++) {
        const angle = elapsed * 2.2 + (i / this.coolingDroplets.length) * Math.PI * 2;
        const rad = 0.92 + Math.sin(elapsed * 3.5 + i) * 0.08;
        this.coolingDroplets[i].position.set(
          Math.cos(angle) * rad,
          0.65 + Math.sin(elapsed * 3.2 + i * 1.4) * 0.42,
          Math.sin(angle) * rad,
        );
      }
    } else if (this.coolingAuraGroup.visible) {
      this.coolingAuraGroup.visible = false;
    }

    // Invulnerability & hurt white flash
    if (this.invulnTimer > 0) {
      this.invulnTimer = Math.max(0, this.invulnTimer - dt);
    }
    if (this.hurtFlashTimer > 0) {
      this.hurtFlashTimer = Math.max(0, this.hurtFlashTimer - dt);
      const em = this.hurtFlashTimer > 0 ? 0.85 : 0;
      for (const m of this.frogBodyMats) {
        m.emissive.setHex(0xffffff);
        m.emissiveIntensity = em;
      }
    } else {
      for (const m of this.frogBodyMats) {
        m.emissiveIntensity = 0;
      }
    }

    // Grounded contact shadow
    const heightAboveGround = Math.max(0, this.position.y - groundY + hopY);
    this.contactShadow.position.set(this.position.x, groundY + 0.025, this.position.z);
    this.contactShadow.scale.setScalar(Math.max(0.35, 1 - heightAboveGround * 0.1));

    // Tongue beam animation
    if (this.tongue.active) {
      this.tongue.timer += dt;
      if (this.tongue.timer >= this.tongue.duration) {
        this.tongue.active = false;
        this.tongue.isGrappling = false;
        this.tongueMesh.visible = false;
        this.tongueTip.visible = false;
      } else {
        const progress = this.tongue.timer / this.tongue.duration;
        const ext = this.tongue.isGrappling
          ? Math.min(1, progress * 5)
          : progress < 0.45
            ? progress / 0.45
            : 1 - (progress - 0.45) / 0.55;
        this.getMouthWorldPosition(this._mouthWorld);
        this._dir.subVectors(this.tongue.targetPos, this._mouthWorld);
        const totalDist = this._dir.length();
        const curLen = Math.max(0.15, totalDist * ext);
        this._dir.normalize();
        this._midPoint.copy(this._mouthWorld).addScaledVector(this._dir, curLen * 0.5);
        this.tongueMesh.position.copy(this._midPoint);
        this.tongueMesh.scale.set(1, curLen, 1);
        this.tongueMesh.quaternion.setFromUnitVectors(this._up, this._dir);
        this.tongueMesh.visible = true;
        this.tongueTip.position.copy(this._mouthWorld).addScaledVector(this._dir, curLen);
        this.tongueTip.visible = true;
      }
    }
  }
}
