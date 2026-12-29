import * as THREE from 'three';
import type { MaterialLibrary } from './materials';
import { CH1_SHIFT, CH2_SHIFT, CH3_SHIFT, LANDMARKS, getTerrainHeight } from './terrain';
import type { GolemSealStage, TongueCandidate, Vec3Like, ZoneId } from './types';

export type EnemyType =
  | 'mushroom_imp'
  | 'moth'
  | 'puffer_beetle'
  | 'crystal_crab'
  | 'shadow_snail'
  | 'ember_beetle'
  | 'ember_spirit';

interface EnemyEntity {
  id: string;
  type: EnemyType;
  zone: ZoneId;
  mesh: THREE.Group;
  position: THREE.Vector3;
  homePos: THREE.Vector3;
  velocity: THREE.Vector3;
  radius: number;
  height: number;
  alive: boolean;
  koTimer: number;
  stunTimer: number;
  phase: number;
  rolling: boolean;
  blockingBeam: boolean;
  attackTimer: number;
  telegraphing: boolean;
  warningCooldown: number;
  bodyMat: THREE.MeshStandardMaterial;
  brassMat?: THREE.MeshStandardMaterial;
  eyeHotMat?: THREE.MeshStandardMaterial;
}

const ROTTED_PILLAR_X = -53.4 + CH2_SHIFT.x;
const ROTTED_PILLAR_Z = -52.9 + CH2_SHIFT.z;
const CRAB_FLIP_X = 63.5 + CH3_SHIFT.x;
const CRAB_FLIP_Z = 46.5 + CH3_SHIFT.z;

let cachedMothWingTex: THREE.CanvasTexture | null = null;
function getMothWingTexture(): THREE.CanvasTexture {
  if (cachedMothWingTex) return cachedMothWingTex;
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createRadialGradient(28, 64, 8, 64, 64, 72);
  grad.addColorStop(0, '#f3e3b4');
  grad.addColorStop(0.45, '#59b8ad');
  grad.addColorStop(0.82, '#e2bf66');
  grad.addColorStop(1, '#3b7375');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);

  // Delicate gold wing bands & glowing dot accents
  ctx.strokeStyle = 'rgba(255, 240, 185, 0.72)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(46, 64, 34, -0.9, 0.9);
  ctx.stroke();
  for (let i = 0; i < 6; i++) {
    ctx.fillStyle = '#fff5cc';
    ctx.beginPath();
    ctx.arc(82 + (i % 2) * 14, 24 + i * 16, 4.2, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  cachedMothWingTex = tex;
  return tex;
}

let cachedSnailShellTex: THREE.CanvasTexture | null = null;
function getSnailShellTexture(): THREE.CanvasTexture {
  if (cachedSnailShellTex) return cachedSnailShellTex;
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#624296';
  ctx.fillRect(0, 0, 128, 128);

  // Swirled amethyst spiral rune markings
  ctx.strokeStyle = '#a87ef0';
  ctx.lineWidth = 6;
  for (let y = 16; y < 128; y += 26) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.bezierCurveTo(42, y - 10, 86, y + 10, 128, y);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.needsUpdate = true;
  cachedSnailShellTex = tex;
  return tex;
}

export class EnemySystem {
  private readonly enemies: EnemyEntity[] = [];
  private readonly scene: THREE.Scene;

  constructor(scene: THREE.Scene, mats: MaterialLibrary) {
    this.scene = scene;
    this.spawnAllEnemies(mats);
  }

  private spawnAllEnemies(mats: MaterialLibrary): void {
    const imp1X = -37.5 + CH1_SHIFT.x;
    const imp1Z = 41.5 + CH1_SHIFT.z;
    this.addEnemy('c1_imp_1', 'mushroom_imp', 'chapter1', new THREE.Vector3(imp1X, getTerrainHeight(imp1X, imp1Z), imp1Z), mats);

    const imp2X = -72 + CH1_SHIFT.x;
    const imp2Z = 5.5 + CH1_SHIFT.z;
    this.addEnemy('c1_imp_2', 'mushroom_imp', 'chapter1', new THREE.Vector3(imp2X, getTerrainHeight(imp2X, imp2Z), imp2Z), mats);

    const moth1X = -65.5 + CH1_SHIFT.x;
    const moth1Z = 13.5 + CH1_SHIFT.z;
    this.addEnemy(
      'c1_moth_1',
      'moth',
      'chapter1',
      new THREE.Vector3(moth1X, getTerrainHeight(moth1X, moth1Z) + 4.3, moth1Z),
      mats,
    );

    this.addEnemy(
      'c2_moth_1',
      'moth',
      'chapter2',
      new THREE.Vector3(-45.5 + CH2_SHIFT.x, 10.6, -46.5 + CH2_SHIFT.z),
      mats,
    );
    this.addEnemy(
      'c2_puffer_1',
      'puffer_beetle',
      'chapter2',
      new THREE.Vector3(-51.6 + CH2_SHIFT.x, LANDMARKS.chapter2.lantern2.y, -58.4 + CH2_SHIFT.z),
      mats,
    );

    const crabX = 66.5 + CH3_SHIFT.x;
    const crabZ = 43 + CH3_SHIFT.z;
    const crab = this.addEnemy('c3_crab_1', 'crystal_crab', 'chapter3', new THREE.Vector3(crabX, getTerrainHeight(crabX, crabZ), crabZ), mats);
    crab.blockingBeam = true;

    const snailX = 61 + CH3_SHIFT.x;
    const snailZ = 45.5 + CH3_SHIFT.z;
    this.addEnemy('c3_snail_1', 'shadow_snail', 'chapter3', new THREE.Vector3(snailX, getTerrainHeight(snailX, snailZ), snailZ), mats);

    this.addEnemy('c4_beetle_1', 'ember_beetle', 'chapter4', new THREE.Vector3(-4.2, getTerrainHeight(-4.2, 4.5), 4.5), mats);
    this.addEnemy('c4_beetle_2', 'ember_beetle', 'chapter4', new THREE.Vector3(4.5, getTerrainHeight(4.5, 3.0), 3.0), mats);

    // Padlock Lava Golem: guards the Chapter 4 Seal Gate until all 3 lanterns shine, then ascends to guard the summit
    const gateStart = LANDMARKS.chapter4.redBridgeStart;
    this.addEnemy(
      'c4_spirit',
      'ember_spirit',
      'chapter4',
      new THREE.Vector3(gateStart.x, gateStart.y + 2.35, gateStart.z + 2.65),
      mats,
    );
  }

  private addEnemy(
    id: string,
    type: EnemyType,
    zone: ZoneId,
    pos: THREE.Vector3,
    mats: MaterialLibrary,
  ): EnemyEntity {
    const built = this.buildEnemyMesh(type, mats);
    built.group.position.copy(pos);
    this.scene.add(built.group);

    const entity: EnemyEntity = {
      id,
      type,
      zone,
      mesh: built.group,
      position: pos.clone(),
      homePos: pos.clone(),
      velocity: new THREE.Vector3(),
      radius: built.radius,
      height: built.height,
      alive: true,
      koTimer: 0,
      stunTimer: 0,
      phase: Math.random() * Math.PI * 2,
      rolling: false,
      blockingBeam: false,
      attackTimer: 2.8,
      telegraphing: false,
      warningCooldown: 0,
      bodyMat: built.bodyMat,
      brassMat: built.brassMat,
      eyeHotMat: built.eyeHotMat,
    };
    this.enemies.push(entity);
    return entity;
  }

  private buildEnemyMesh(
    type: EnemyType,
    mats: MaterialLibrary,
  ): {
    group: THREE.Group;
    radius: number;
    height: number;
    bodyMat: THREE.MeshStandardMaterial;
    brassMat?: THREE.MeshStandardMaterial;
    eyeHotMat?: THREE.MeshStandardMaterial;
  } {
    const group = new THREE.Group();
    const eyeWhite = new THREE.MeshStandardMaterial({ color: 0xfff8ea, roughness: 0.15 });
    const pupilMat = new THREE.MeshStandardMaterial({ color: 0x181214, roughness: 0.1, metalness: 0.15 });

    // =========================================================================
    // CONCEPT ART #9: GRUMPY SPOTTED MUSHROOM IMP
    // =========================================================================
    if (type === 'mushroom_imp') {
      const bodyMat = new THREE.MeshStandardMaterial({ color: 0xe6d6b5, roughness: 0.72 });
      const capMat = new THREE.MeshStandardMaterial({ color: 0xc9422c, roughness: 0.48 });
      const gillMat = new THREE.MeshStandardMaterial({ color: 0xd9c298, roughness: 0.78 });
      const blushMat = new THREE.MeshStandardMaterial({ color: 0xe88b84, roughness: 0.6 });

      // Plump bulbous mushroom-stalk torso
      const body = new THREE.Mesh(new THREE.SphereGeometry(0.46, 12, 10), bodyMat);
      body.scale.set(1.0, 1.08, 0.96);
      body.position.y = 0.48;
      body.castShadow = true;
      group.add(body);

      // Stubby legs & rounded arms
      for (const side of [-1, 1]) {
        const foot = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 6), bodyMat);
        foot.scale.set(0.95, 0.75, 1.25);
        foot.position.set(side * 0.21, 0.1, 0.08);
        group.add(foot);

        const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.09, 0.18, 4, 6), bodyMat);
        arm.position.set(side * 0.46, 0.44, 0.08);
        arm.rotation.z = side * 0.48;
        group.add(arm);
      }

      // Pleated cream underside gills + wide crimson spotted dome cap
      const gills = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.36, 0.14, 14), gillMat);
      gills.position.y = 0.88;
      group.add(gills);

      const cap = new THREE.Mesh(
        new THREE.SphereGeometry(0.76, 14, 9, 0, Math.PI * 2, 0, Math.PI * 0.56),
        capMat,
      );
      cap.scale.set(1.04, 0.76, 1.04);
      cap.position.y = 0.88;
      cap.castShadow = true;
      group.add(cap);

      // Raised cream spots on cap
      const spots: ReadonlyArray<[number, number, number, number]> = [
        [0, 1.44, 0.04, 0.15],
        [0.42, 1.24, 0.26, 0.14],
        [-0.44, 1.22, 0.24, 0.13],
        [0.18, 1.25, -0.46, 0.14],
        [-0.36, 1.18, -0.36, 0.12],
      ];
      for (const [sx, sy, sz, sr] of spots) {
        const spot = new THREE.Mesh(new THREE.SphereGeometry(sr, 7, 5), bodyMat);
        spot.scale.set(1.1, 0.45, 1.0);
        spot.position.set(sx, sy, sz);
        group.add(spot);
      }

      // Expressive grumpy face: glossy dark eyes, angled brows, blush cheeks & tiny frown
      for (const side of [-1, 1]) {
        const eye = new THREE.Mesh(new THREE.SphereGeometry(0.085, 8, 7), pupilMat);
        eye.position.set(side * 0.17, 0.58, 0.4);
        group.add(eye);

        const glint = new THREE.Mesh(new THREE.SphereGeometry(0.026, 6, 5), eyeWhite);
        glint.position.set(side * 0.17 + 0.025, 0.61, 0.47);
        group.add(glint);

        const brow = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.045, 0.06), capMat);
        brow.position.set(side * 0.17, 0.69, 0.43);
        brow.rotation.z = -side * 0.34;
        group.add(brow);

        const cheek = new THREE.Mesh(new THREE.SphereGeometry(0.065, 6, 5), blushMat);
        cheek.scale.set(1.2, 0.7, 0.4);
        cheek.position.set(side * 0.28, 0.48, 0.38);
        group.add(cheek);
      }

      const frown = new THREE.Mesh(
        new THREE.TorusGeometry(0.08, 0.02, 5, 10, Math.PI * 0.85),
        pupilMat,
      );
      frown.position.set(0, 0.42, 0.44);
      frown.rotation.z = 0.24;
      group.add(frown);

      // Tiny hip moss & baby mushroom detail from concept art
      const hipMoss = new THREE.Mesh(new THREE.DodecahedronGeometry(0.11, 0), mats.leafCanopy);
      hipMoss.position.set(-0.36, 0.28, 0.24);
      group.add(hipMoss);
      const babyStem = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.035, 0.12, 5), bodyMat);
      babyStem.position.set(0.36, 0.34, 0.26);
      group.add(babyStem);
      const babyCap = new THREE.Mesh(new THREE.SphereGeometry(0.08, 7, 5), capMat);
      babyCap.scale.set(1, 0.65, 1);
      babyCap.position.set(0.36, 0.41, 0.26);
      group.add(babyCap);

      return { group, radius: 0.72, height: 1.38, bodyMat };
    }

    // =========================================================================
    // CONCEPT ART #10: FLUFFY TEAL-AND-GOLD SPORE MOTH
    // =========================================================================
    if (type === 'moth') {
      const bodyMat = new THREE.MeshStandardMaterial({ color: 0xe9dbb7, roughness: 0.86 });
      const darkFurMat = new THREE.MeshStandardMaterial({ color: 0x6f7c78, roughness: 0.85 });
      const wingMat = new THREE.MeshStandardMaterial({
        map: getMothWingTexture(),
        emissive: 0x3f8f82,
        emissiveIntensity: 0.35,
        side: THREE.DoubleSide,
        roughness: 0.42,
      });

      // Plump fuzzy lower abdomen + cream fluffy neck ruff + round head
      const abdomen = new THREE.Mesh(new THREE.SphereGeometry(0.32, 10, 8), darkFurMat);
      abdomen.scale.set(0.95, 1.15, 0.92);
      abdomen.position.set(0, -0.16, 0);
      group.add(abdomen);

      const ruff = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.14, 7, 12), bodyMat);
      ruff.rotation.x = Math.PI / 2;
      ruff.position.set(0, 0.12, 0.04);
      group.add(ruff);

      const head = new THREE.Mesh(new THREE.SphereGeometry(0.28, 10, 8), bodyMat);
      head.position.set(0, 0.26, 0.12);
      group.add(head);

      // Big glossy dark moth eyes + twin feathered antennae
      for (const side of [-1, 1]) {
        const eye = new THREE.Mesh(new THREE.SphereGeometry(0.105, 8, 7), pupilMat);
        eye.position.set(side * 0.14, 0.28, 0.34);
        group.add(eye);
        const catchlight = new THREE.Mesh(new THREE.SphereGeometry(0.032, 6, 5), eyeWhite);
        catchlight.position.set(side * 0.14 + 0.03, 0.32, 0.43);
        group.add(catchlight);

        const plume = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.46, 5), bodyMat);
        plume.scale.set(1.2, 1, 0.32);
        plume.position.set(side * 0.16, 0.62, 0.16);
        plume.rotation.z = -side * 0.42;
        plume.rotation.x = 0.25;
        group.add(plume);
      }

      // Layered double teal-and-gold wings (pivot at center so they flap cleanly)
      const makeWingPair = (side: -1 | 1): THREE.Group => {
        const wg = new THREE.Group();
        wg.name = side < 0 ? 'wingL' : 'wingR';
        wg.position.set(side * 0.18, 0.12, -0.06);

        const upperShape = new THREE.Shape();
        upperShape.moveTo(0, 0);
        upperShape.quadraticCurveTo(side * 0.55, 0.56, side * 0.96, 0.38);
        upperShape.quadraticCurveTo(side * 0.92, -0.08, side * 0.36, -0.14);
        upperShape.closePath();
        const upper = new THREE.Mesh(new THREE.ShapeGeometry(upperShape, 6), wingMat);
        wg.add(upper);

        const lowerShape = new THREE.Shape();
        lowerShape.moveTo(0, -0.08);
        lowerShape.quadraticCurveTo(side * 0.56, -0.14, side * 0.62, -0.48);
        lowerShape.quadraticCurveTo(side * 0.22, -0.58, 0, -0.26);
        lowerShape.closePath();
        const lower = new THREE.Mesh(new THREE.ShapeGeometry(lowerShape, 6), wingMat);
        wg.add(lower);
        return wg;
      };
      group.add(makeWingPair(-1));
      group.add(makeWingPair(1));

      return { group, radius: 0.78, height: 1.0, bodyMat };
    }

    // =========================================================================
    // CONCEPT ART #11: SPINY THORN BEETLE (PUFFER BEETLE)
    // =========================================================================
    if (type === 'puffer_beetle') {
      const bodyMat = new THREE.MeshStandardMaterial({ color: 0x7c5433, roughness: 0.62, metalness: 0.08 });
      const faceMat = new THREE.MeshStandardMaterial({ color: 0xc2a178, roughness: 0.74 });
      const spikeMat = new THREE.MeshStandardMaterial({ color: 0x5c3c22, roughness: 0.52 });

      const body = new THREE.Mesh(new THREE.IcosahedronGeometry(0.76, 1), bodyMat);
      body.position.y = 0.78;
      body.castShadow = true;
      group.add(body);

      // Dense radial crown of sharp wooden/chitinous thorns
      for (let ring = 0; ring < 2; ring++) {
        const count = ring === 0 ? 10 : 6;
        const elev = ring === 0 ? 0.18 : 0.78;
        for (let i = 0; i < count; i++) {
          const a = (i / count) * Math.PI * 2 + ring * 0.4;
          const nx = Math.cos(a) * Math.cos(elev);
          const ny = Math.sin(elev);
          const nz = Math.sin(a) * Math.cos(elev);
          // Leave clear opening on the front face
          if (nz > 0.68 && Math.abs(nx) < 0.5 && ny < 0.38) continue;
          const spike = new THREE.Mesh(new THREE.ConeGeometry(0.15, 0.48, 5), spikeMat);
          spike.position.set(nx * 0.82, 0.78 + ny * 0.82, nz * 0.82);
          spike.lookAt(nx * 2.5, 0.78 + ny * 2.5, nz * 2.5);
          spike.rotateX(Math.PI / 2);
          group.add(spike);
        }
      }

      // Fierce tan snout peeking out front with big dark eyes & scowl
      const face = new THREE.Mesh(new THREE.SphereGeometry(0.42, 10, 8), faceMat);
      face.scale.set(1.12, 0.86, 0.72);
      face.position.set(0, 0.72, 0.56);
      group.add(face);

      for (const side of [-1, 1]) {
        const eye = new THREE.Mesh(new THREE.SphereGeometry(0.115, 8, 7), pupilMat);
        eye.position.set(side * 0.21, 0.78, 0.82);
        group.add(eye);
        const glint = new THREE.Mesh(new THREE.SphereGeometry(0.035, 6, 5), eyeWhite);
        glint.position.set(side * 0.21 + 0.03, 0.82, 0.91);
        group.add(glint);

        // 3 articulated brown legs per side
        for (let l = 0; l < 3; l++) {
          const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.045, 0.56, 5), spikeMat);
          leg.position.set(side * 0.66, 0.24, 0.26 - l * 0.28);
          leg.rotation.z = side * 0.34;
          group.add(leg);
        }
      }

      return { group, radius: 0.94, height: 1.48, bodyMat };
    }

    // =========================================================================
    // CONCEPT ART #12: FACETED ICY BLUE-VIOLET CRYSTAL CRAB
    // =========================================================================
    if (type === 'crystal_crab') {
      const bodyMat = new THREE.MeshStandardMaterial({
        color: 0x7bc2ff,
        emissive: 0x4540b8,
        emissiveIntensity: 0.48,
        roughness: 0.14,
        metalness: 0.34,
      });
      const spireMat = new THREE.MeshStandardMaterial({
        color: 0xb084ff,
        emissive: 0x5c36d4,
        emissiveIntensity: 0.62,
        roughness: 0.12,
        metalness: 0.38,
      });

      const shell = new THREE.Mesh(new THREE.IcosahedronGeometry(0.88, 0), bodyMat);
      shell.scale.set(1.26, 0.62, 1.02);
      shell.position.y = 0.66;
      shell.castShadow = true;
      group.add(shell);

      // Cluster of jagged amethyst crystal spires crowning its back
      const spireSpecs: ReadonlyArray<[number, number, number, number, number, number]> = [
        [0, 1.48, -0.05, 0.42, 1.15, 0],
        [-0.45, 1.24, -0.18, 0.3, 0.85, 0.28],
        [0.44, 1.26, -0.12, 0.32, 0.88, -0.26],
        [-0.22, 1.18, -0.44, 0.25, 0.68, 0.18],
        [0.24, 1.16, -0.42, 0.26, 0.66, -0.2],
      ];
      for (const [sx, sy, sz, rad, ht, rz] of spireSpecs) {
        const sp = new THREE.Mesh(new THREE.ConeGeometry(rad, ht, 5), spireMat);
        sp.position.set(sx, sy, sz);
        sp.rotation.z = rz;
        sp.castShadow = true;
        group.add(sp);
      }

      // Tall crystal eye stalks, faceted pincers & 6 jointed crystal legs
      for (const side of [-1, 1]) {
        const stalk = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 0.46, 5), bodyMat);
        stalk.position.set(side * 0.28, 1.08, 0.56);
        group.add(stalk);
        const eye = new THREE.Mesh(new THREE.SphereGeometry(0.105, 8, 7), pupilMat);
        eye.position.set(side * 0.28, 1.32, 0.6);
        group.add(eye);
        const glint = new THREE.Mesh(new THREE.SphereGeometry(0.032, 5, 5), eyeWhite);
        glint.position.set(side * 0.28 + 0.02, 1.35, 0.69);
        group.add(glint);

        // Faceted crystal pincer claw
        const clawArm = new THREE.Mesh(new THREE.OctahedronGeometry(0.28, 0), bodyMat);
        clawArm.scale.set(0.8, 0.75, 1.45);
        clawArm.position.set(side * 0.92, 0.54, 0.58);
        group.add(clawArm);

        const pincer = new THREE.Mesh(new THREE.OctahedronGeometry(0.34, 0), spireMat);
        pincer.scale.set(0.85, 0.65, 1.35);
        pincer.position.set(side * 1.02, 0.52, 0.98);
        pincer.rotation.y = -side * 0.35;
        group.add(pincer);

        for (let l = 0; l < 3; l++) {
          const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.045, 0.72, 5), bodyMat);
          leg.position.set(side * 1.02, 0.32, 0.2 - l * 0.34);
          leg.rotation.z = side * 0.68;
          group.add(leg);
        }
      }

      return { group, radius: 1.08, height: 1.95, bodyMat };
    }

    // =========================================================================
    // CONCEPT ART #13: PURPLE SPIRAL-SHELL CAVE SNAIL
    // =========================================================================
    if (type === 'shadow_snail') {
      const bodyMat = new THREE.MeshStandardMaterial({
        color: 0x4d3d78,
        emissive: 0x1c1338,
        emissiveIntensity: 0.25,
        roughness: 0.38,
      });
      const shellMat = new THREE.MeshStandardMaterial({
        map: getSnailShellTexture(),
        emissive: 0x3b2270,
        emissiveIntensity: 0.38,
        roughness: 0.32,
        metalness: 0.12,
      });

      // Curved sleek violet slug body with raised neck
      const slugCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, 0.22, -0.78),
        new THREE.Vector3(0, 0.28, -0.1),
        new THREE.Vector3(0, 0.42, 0.48),
        new THREE.Vector3(0, 0.66, 0.66),
      ]);
      const slugBody = new THREE.Mesh(new THREE.TubeGeometry(slugCurve, 14, 0.28, 9, false), bodyMat);
      slugBody.castShadow = true;
      group.add(slugBody);

      const headOrb = new THREE.Mesh(new THREE.SphereGeometry(0.29, 10, 8), bodyMat);
      headOrb.position.set(0, 0.68, 0.68);
      group.add(headOrb);

      // Tall glossy eye-stalks
      for (const side of [-1, 1]) {
        const stalk = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.068, 0.54, 6), bodyMat);
        stalk.position.set(side * 0.16, 1.02, 0.72);
        stalk.rotation.z = -side * 0.22;
        group.add(stalk);

        const eye = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 7), pupilMat);
        eye.position.set(side * 0.22, 1.28, 0.76);
        group.add(eye);
        const glint = new THREE.Mesh(new THREE.SphereGeometry(0.032, 5, 5), eyeWhite);
        glint.position.set(side * 0.22 + 0.025, 1.31, 0.85);
        group.add(glint);
      }

      // Swirled layered amethyst spiral shell
      const outerCoil = new THREE.Mesh(new THREE.TorusGeometry(0.46, 0.27, 10, 18), shellMat);
      outerCoil.position.set(0, 0.8, -0.14);
      outerCoil.rotation.y = Math.PI / 2;
      outerCoil.castShadow = true;
      group.add(outerCoil);

      const innerWhorl = new THREE.Mesh(new THREE.SphereGeometry(0.44, 10, 8), shellMat);
      innerWhorl.scale.set(0.88, 0.92, 0.92);
      innerWhorl.position.set(0, 0.78, -0.14);
      group.add(innerWhorl);

      return { group, radius: 0.88, height: 1.32, bodyMat };
    }

    // =========================================================================
    // CONCEPT ART #14: FISSURE-GLOWING VOLCANIC MAGMA BEETLE
    // =========================================================================
    if (type === 'ember_beetle') {
      const bodyMat = new THREE.MeshStandardMaterial({
        color: 0x2d2729,
        emissive: 0xff5a18,
        emissiveIntensity: 0.28,
        roughness: 0.64,
        metalness: 0.22,
      });
      const lavaGlowMat = new THREE.MeshStandardMaterial({
        color: 0xff7a1f,
        emissive: 0xff4d0a,
        emissiveIntensity: 1.45,
        roughness: 0.25,
      });

      // Glowing molten inner dome peeking cleanly through dark volcanic armor plates
      const innerLava = new THREE.Mesh(new THREE.SphereGeometry(0.56, 12, 9), lavaGlowMat);
      innerLava.scale.set(1.06, 0.76, 1.24);
      innerLava.position.set(0, 0.48, -0.02);
      group.add(innerLava);

      // Segmented dark volcanic shell plates framing bright lava cracks
      const plateSpecs: ReadonlyArray<[number, number, number, number, number, number]> = [
        [0, 0.78, -0.08, 0.42, 0.22, 0.56],
        [-0.36, 0.58, -0.1, 0.32, 0.28, 0.56],
        [0.36, 0.58, -0.1, 0.32, 0.28, 0.56],
        [0, 0.58, -0.52, 0.42, 0.28, 0.32],
        [0, 0.56, 0.42, 0.46, 0.28, 0.34],
      ];
      for (const [px, py, pz, sx, sy, sz] of plateSpecs) {
        const plate = new THREE.Mesh(new THREE.DodecahedronGeometry(1, 0), bodyMat);
        plate.scale.set(sx, sy, sz);
        plate.position.set(px, py, pz);
        plate.castShadow = true;
        group.add(plate);
      }

      // Armored head, glowing ember eyes, ember-tipped antennae & 6 dark legs
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.32, 9, 8), bodyMat);
      head.scale.set(1.08, 0.78, 0.92);
      head.position.set(0, 0.4, 0.64);
      group.add(head);

      for (const side of [-1, 1]) {
        const eye = new THREE.Mesh(new THREE.SphereGeometry(0.105, 8, 6), lavaGlowMat);
        eye.position.set(side * 0.22, 0.42, 0.84);
        group.add(eye);

        const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.032, 0.32, 5), bodyMat);
        ant.position.set(side * 0.16, 0.62, 0.84);
        ant.rotation.set(0.45, 0, -side * 0.34);
        group.add(ant);

        const antTip = new THREE.Mesh(new THREE.SphereGeometry(0.055, 6, 5), lavaGlowMat);
        antTip.position.set(side * 0.22, 0.76, 0.94);
        group.add(antTip);

        for (let l = 0; l < 3; l++) {
          const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.04, 0.42, 5), bodyMat);
          leg.position.set(side * 0.58, 0.18, 0.32 - l * 0.34);
          leg.rotation.z = side * 0.48;
          group.add(leg);
        }
      }

      return { group, radius: 0.78, height: 0.96, bodyMat };
    }

    // =========================================================================
    // CONCEPT ART #8: PADLOCK LAVA GOLEM (CHAPTER 4 SEAL GATE & VOLCANO GUARDIAN)
    // =========================================================================
    const basaltMat = new THREE.MeshStandardMaterial({
      color: 0x353034,
      emissive: 0x1a0804,
      emissiveIntensity: 0.06,
      roughness: 0.86,
      metalness: 0.08,
    });
    const basaltDarkMat = new THREE.MeshStandardMaterial({
      color: 0x282428,
      roughness: 0.9,
      metalness: 0.06,
    });
    const coreMat = new THREE.MeshStandardMaterial({
      color: 0xff8820,
      emissive: 0xff4d0a,
      emissiveIntensity: 1.55,
      roughness: 0.22,
    });
    const eyeHotMat = new THREE.MeshStandardMaterial({
      name: 'golemEyeHotMat',
      color: 0xffe07a,
      emissive: 0xffa624,
      emissiveIntensity: 1.9,
      roughness: 0.14,
    });
    const brassMat = new THREE.MeshStandardMaterial({
      name: 'golemBrassMat',
      color: 0xc99636,
      emissive: 0x3a2406,
      emissiveIntensity: 0.12,
      roughness: 0.44,
      metalness: 0.35,
    });
    const keyholeMat = new THREE.MeshStandardMaterial({ color: 0x110d0d, roughness: 0.92 });

    const golemRig = new THREE.Group();
    golemRig.name = 'golemRig';
    golemRig.scale.setScalar(0.84);
    group.add(golemRig);

    // Recessed glowing molten head core peeking cleanly through dark basalt cranium seams
    const headCore = new THREE.Mesh(new THREE.SphereGeometry(0.86, 12, 10), coreMat);
    headCore.scale.set(1.06, 0.92, 0.95);
    headCore.position.set(0, 0.68, 0);
    golemRig.add(headCore);

    // Solid dark-charcoal basalt face mask + sculpted cranium rock plates with glowing lava cracks
    const faceMask = new THREE.Mesh(new THREE.DodecahedronGeometry(0.96, 1), basaltMat);
    faceMask.scale.set(1.08, 0.9, 0.94);
    faceMask.position.set(0, 0.64, 0.16);
    faceMask.castShadow = true;
    golemRig.add(faceMask);

    const headChunks: ReadonlyArray<[number, number, number, number, number, number]> = [
      [-0.78, 0.98, 0.04, 0.44, 0.42, 0.46],
      [0.78, 0.98, 0.04, 0.44, 0.42, 0.46],
      [-0.94, 0.56, 0.02, 0.34, 0.36, 0.4],
      [0.94, 0.56, 0.02, 0.34, 0.36, 0.4],
      [-0.46, 0.24, 0.42, 0.48, 0.32, 0.42],
      [0.46, 0.24, 0.42, 0.48, 0.32, 0.42],
      [0, 0.74, -0.56, 0.86, 0.78, 0.58],
    ];
    for (const [hx, hy, hz, sx, sy, sz] of headChunks) {
      const chunk = new THREE.Mesh(new THREE.DodecahedronGeometry(1, 0), basaltDarkMat);
      chunk.scale.set(sx, sy, sz);
      chunk.position.set(hx, hy, hz);
      chunk.castShadow = true;
      golemRig.add(chunk);
    }

    // Two round glowing magma-orange eyes set deep into the dark charcoal basalt face
    for (const sx of [-0.42, 0.42]) {
      const eyeRim = new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.27, 0.14, 14), basaltDarkMat);
      eyeRim.rotation.x = Math.PI / 2;
      eyeRim.position.set(sx, 0.66, 0.98);
      golemRig.add(eyeRim);

      const eyeOuter = new THREE.Mesh(new THREE.SphereGeometry(0.23, 12, 10), coreMat);
      eyeOuter.scale.set(1, 1, 0.55);
      eyeOuter.position.set(sx, 0.66, 1.03);
      golemRig.add(eyeOuter);

      const eyeCenter = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 8), eyeHotMat);
      eyeCenter.scale.set(1, 1, 0.55);
      eyeCenter.position.set(sx, 0.66, 1.08);
      golemRig.add(eyeCenter);
    }

    // SIGNATURE ANTIQUE HAMMERED-BRASS SHIELD PADLOCK CROWNED ON FOREHEAD
    const padlockGroup = new THREE.Group();
    padlockGroup.name = 'padlock';
    padlockGroup.position.set(0, 1.46, 0.54);
    padlockGroup.rotation.x = -0.14;

    const lockBody = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.74, 0.32), brassMat);
    lockBody.name = 'lockBody';
    lockBody.castShadow = true;
    padlockGroup.add(lockBody);

    // Shield-shaped beveled brass bottom point & decorative raised rim
    const lockBevel = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.26, 0.32, 4), brassMat);
    lockBevel.name = 'lockBevel';
    lockBevel.rotation.y = Math.PI / 4;
    lockBevel.scale.set(1.16, 0.52, 1);
    lockBevel.position.y = -0.38;
    padlockGroup.add(lockBevel);

    // Crisp recessed jet-black keyhole in the center of the padlock
    const keyTop = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.1, 12), keyholeMat);
    keyTop.rotation.x = Math.PI / 2;
    keyTop.position.set(0, 0.08, 0.14);
    padlockGroup.add(keyTop);
    const keySlot = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.34, 4), keyholeMat);
    keySlot.position.set(0, -0.11, 0.15);
    padlockGroup.add(keySlot);

    // Thick curved brass U-shackle (lifts & rotates open when all 3 lanterns unlock the Seal Gate!)
    const shackle = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.085, 10, 18, Math.PI), brassMat);
    shackle.name = 'shackle';
    shackle.position.set(0, 0.36, 0);
    padlockGroup.add(shackle);
    golemRig.add(padlockGroup);

    // Chibi floating volcanic torso: glowing magma core framed by faceted dark basalt chest/belly plates
    const torsoCore = new THREE.Mesh(new THREE.SphereGeometry(0.66, 10, 8), coreMat);
    torsoCore.scale.set(1.0, 1.08, 0.88);
    torsoCore.position.y = -0.68;
    golemRig.add(torsoCore);

    const torsoPlates: ReadonlyArray<[number, number, number, number, number, number]> = [
      [-0.36, -0.44, 0.42, 0.34, 0.28, 0.28],
      [0.36, -0.44, 0.42, 0.34, 0.28, 0.28],
      [0, -0.82, 0.44, 0.36, 0.32, 0.28],
      [-0.48, -0.82, 0.16, 0.3, 0.32, 0.34],
      [0.48, -0.82, 0.16, 0.3, 0.32, 0.34],
      [0, -0.68, -0.42, 0.56, 0.54, 0.32],
    ];
    for (const [tx, ty, tz, sx, sy, sz] of torsoPlates) {
      const tp = new THREE.Mesh(new THREE.DodecahedronGeometry(1, 0), basaltMat);
      tp.scale.set(sx, sy, sz);
      tp.position.set(tx, ty, tz);
      tp.castShadow = true;
      golemRig.add(tp);
    }

    // Detached floating basalt shoulders, 3-fingered hands, and stubby floating legs
    for (const side of [-1, 1]) {
      const fistGroup = new THREE.Group();
      fistGroup.name = side < 0 ? 'fistL' : 'fistR';
      fistGroup.position.set(side * 1.18, -0.78, 0.22);

      const shoulder = new THREE.Mesh(new THREE.DodecahedronGeometry(0.24, 0), basaltDarkMat);
      shoulder.position.set(-side * 0.2, 0.4, -0.06);
      fistGroup.add(shoulder);

      const forearmCore = new THREE.Mesh(new THREE.SphereGeometry(0.2, 7, 6), coreMat);
      forearmCore.position.set(0, -0.04, 0);
      fistGroup.add(forearmCore);

      const fist = new THREE.Mesh(new THREE.DodecahedronGeometry(0.32, 0), basaltMat);
      fist.scale.set(0.9, 1.15, 0.9);
      fist.castShadow = true;
      fistGroup.add(fist);

      // 3 little rock fingers gripping glowing palm
      for (let f = -1; f <= 1; f++) {
        const finger = new THREE.Mesh(new THREE.DodecahedronGeometry(0.11, 0), basaltDarkMat);
        finger.position.set(f * 0.12 - side * 0.04, -0.34, 0.08);
        fistGroup.add(finger);
      }
      golemRig.add(fistGroup);

      // Floating stubby basalt leg with glowing lava hip joint
      const hipGlow = new THREE.Mesh(new THREE.SphereGeometry(0.18, 7, 6), coreMat);
      hipGlow.position.set(side * 0.36, -1.34, 0.06);
      golemRig.add(hipGlow);

      const foot = new THREE.Mesh(new THREE.DodecahedronGeometry(0.28, 0), basaltMat);
      foot.scale.set(0.86, 1.18, 0.92);
      foot.position.set(side * 0.38, -1.56, 0.08);
      foot.castShadow = true;
      golemRig.add(foot);
    }

    return { group, radius: 1.5, height: 2.9, bodyMat: coreMat, brassMat, eyeHotMat };
  }

  getTongueCandidates(): TongueCandidate[] {
    const out: TongueCandidate[] = [];
    for (const e of this.enemies) {
      if (!e.alive || e.koTimer > 0) continue;
      if (e.type === 'moth') {
        out.push({ id: e.id, kind: 'moth', position: e.position, labelAz: 'Tərs Pərvanə · Tut', active: true });
      } else if (e.type === 'puffer_beetle' && !e.rolling) {
        out.push({
          id: e.id,
          kind: 'puffer',
          position: e.position,
          labelAz: 'Kirpi-Böcək · Diyirlət',
          active: true,
          range: 14,
        });
      } else if (e.type === 'crystal_crab') {
        out.push({
          id: e.id,
          kind: 'crab',
          position: e.position,
          labelAz: 'Büllur Xərçəng · Çevir',
          active: true,
          range: 14,
        });
      } else if (e.type === 'shadow_snail') {
        out.push({ id: e.id, kind: 'snail', position: e.position, labelAz: 'Kölgə-Salyangoz · İtələ', active: true });
      } else if (e.type === 'ember_beetle') {
        out.push({
          id: e.id,
          kind: 'ember_beetle',
          position: e.position,
          labelAz: 'Köz-Böcək · Gicəlləndir',
          active: true,
        });
      }
    }
    return out;
  }

  isCrystalCrabBlocking(): boolean {
    const crab = this.enemies.find((e) => e.id === 'c3_crab_1');
    return crab ? crab.alive && crab.blockingBeam : false;
  }

  handleTongueHit(
    id: string,
    playerPos: THREE.Vector3,
  ): { hit: boolean; pos: THREE.Vector3; label?: string } {
    const e = this.enemies.find((en) => en.id === id);
    if (!e || !e.alive) return { hit: false, pos: playerPos };

    if (e.type === 'moth') {
      e.koTimer = 0.35;
      return { hit: true, pos: e.position.clone() };
    }
    if (e.type === 'puffer_beetle') {
      e.rolling = true;
      const dx = ROTTED_PILLAR_X - e.position.x;
      const dz = ROTTED_PILLAR_Z - e.position.z;
      const len = Math.hypot(dx, dz) || 1;
      e.velocity.set((dx / len) * 15.5, 0, (dz / len) * 15.5);
      return {
        hit: true,
        pos: e.position.clone(),
        label: 'Kirpi-böcək çürük dirəyə doğru diyirləndi!',
      };
    }
    if (e.type === 'crystal_crab') {
      e.blockingBeam = false;
      e.stunTimer = 999;
      const y = getTerrainHeight(CRAB_FLIP_X, CRAB_FLIP_Z);
      e.position.set(CRAB_FLIP_X, y, CRAB_FLIP_Z);
      e.mesh.position.set(CRAB_FLIP_X, y + 1.1, CRAB_FLIP_Z);
      e.mesh.rotation.z = Math.PI;
      return {
        hit: true,
        pos: e.position.clone(),
        label: 'Büllur xərçəng kənara çevrildi — işıq yolu açıldı!',
      };
    }
    if (e.type === 'shadow_snail' || e.type === 'ember_beetle') {
      const dx = e.position.x - playerPos.x;
      const dz = e.position.z - playerPos.z;
      const len = Math.hypot(dx, dz) || 1;
      e.velocity.set((dx / len) * 9, 0, (dz / len) * 9);
      e.stunTimer = 5;
      return { hit: true, pos: e.position.clone() };
    }
    return { hit: false, pos: e.position.clone() };
  }

  getGolemPosition(): Vec3Like | null {
    const golem = this.enemies.find((e) => e.type === 'ember_spirit');
    if (!golem) return null;
    return {
      x: golem.mesh.position.x,
      y: golem.mesh.position.y,
      z: golem.mesh.position.z,
    };
  }

  update(
    dt: number,
    elapsed: number,
    playerPos: THREE.Vector3,
    playerVel: THREE.Vector3,
    playerOnGround: boolean,
    onStompKill: () => void,
    onPlayerHurt: () => void,
    onRottedPillarHit: () => void,
    onBossThrowBoulder: (origin: Vec3Like) => void,
    finalBeaconLit: boolean,
    allLanternsLit = false,
    golemSealStage?: GolemSealStage,
    golemUnlockProgress?: number,
    onGolemWarning?: () => void,
  ): void {
    for (const e of this.enemies) {
      if (!e.alive) continue;

      if (e.koTimer > 0) {
        e.koTimer -= dt;
        e.mesh.rotation.x += dt * 9;
        e.mesh.scale.multiplyScalar(Math.max(0.01, 1 - dt * 3.4));
        if (e.koTimer <= 0) {
          e.alive = false;
          e.mesh.visible = false;
        }
        continue;
      }

      if (e.stunTimer > 0 && e.type !== 'crystal_crab') {
        e.stunTimer = Math.max(0, e.stunTimer - dt);
        e.position.x += e.velocity.x * dt;
        e.position.z += e.velocity.z * dt;
        e.position.y = getTerrainHeight(e.position.x, e.position.z);
        e.velocity.multiplyScalar(Math.max(0, 1 - dt * 5));
        e.mesh.position.copy(e.position);
        e.mesh.rotation.y += dt * 7;
        continue;
      }

      if (e.type === 'mushroom_imp') {
        e.phase += dt * 1.9;
        e.position.z = e.homePos.z + Math.sin(e.phase) * 2.8;
        e.position.y = getTerrainHeight(e.position.x, e.position.z);
        e.mesh.position.set(e.position.x, e.position.y + Math.abs(Math.sin(e.phase * 3)) * 0.22, e.position.z);
        e.mesh.rotation.y = Math.cos(e.phase) >= 0 ? 0 : Math.PI;
      } else if (e.type === 'moth') {
        e.phase += dt * 1.65;
        e.position.x = e.homePos.x + Math.sin(e.phase) * 2.6;
        e.position.y = e.homePos.y + Math.sin(e.phase * 2) * 0.7;
        e.position.z = e.homePos.z + Math.cos(e.phase) * 2.2;
        e.mesh.position.copy(e.position);
        e.mesh.rotation.y = Math.atan2(Math.cos(e.phase), -Math.sin(e.phase));
        const wingL = e.mesh.getObjectByName('wingL');
        const wingR = e.mesh.getObjectByName('wingR');
        if (wingL && wingR) {
          wingL.rotation.y = Math.sin(elapsed * 20) * 0.62;
          wingR.rotation.y = -Math.sin(elapsed * 20) * 0.62;
        }
      } else if (e.type === 'puffer_beetle') {
        if (e.rolling) {
          e.position.addScaledVector(e.velocity, dt);
          e.mesh.position.copy(e.position);
          e.mesh.rotation.x += dt * 10;
          if (
            Math.hypot(e.position.x - ROTTED_PILLAR_X, e.position.z - ROTTED_PILLAR_Z) < 1.35 ||
            e.position.z >= ROTTED_PILLAR_Z - 0.3
          ) {
            e.rolling = false;
            e.koTimer = 0.35;
            onRottedPillarHit();
          }
        } else {
          const s = 1 + Math.sin(elapsed * 3.5) * 0.1;
          e.mesh.scale.setScalar(s);
          e.mesh.position.copy(e.position);
        }
      } else if (e.type === 'crystal_crab') {
        if (e.blockingBeam) {
          e.mesh.position.set(e.position.x, e.position.y + Math.sin(elapsed * 3) * 0.05, e.position.z);
        }
      } else if (e.type === 'shadow_snail') {
        e.phase += dt * 0.9;
        e.position.x = e.homePos.x + Math.cos(e.phase) * 2.6;
        e.position.z = e.homePos.z + Math.sin(e.phase) * 2.6;
        e.position.y = getTerrainHeight(e.position.x, e.position.z);
        e.mesh.position.copy(e.position);
        e.mesh.rotation.y = -e.phase;
      } else if (e.type === 'ember_beetle') {
        e.phase += dt * 2.4;
        if (e.position.distanceTo(playerPos) < 10 && !finalBeaconLit) {
          const dx = playerPos.x - e.position.x;
          const dz = playerPos.z - e.position.z;
          const len = Math.hypot(dx, dz) || 1;
          e.position.x += (dx / len) * 2.6 * dt;
          e.position.z += (dz / len) * 2.6 * dt;
          e.mesh.rotation.y = Math.atan2(dx, dz);
        } else {
          e.position.x = e.homePos.x + Math.sin(e.phase) * 2.2;
        }
        e.position.y = getTerrainHeight(e.position.x, e.position.z);
        e.mesh.position.copy(e.position);
      } else if (e.type === 'ember_spirit') {
        // 4-stage Padlock Lava Golem guardian:
        // 'sealed'    — hovers sternly at the Chapter 4 Seal Gate with locked padlock
        // 'warning'   — waves fists & pulses amber-red when player approaches without all 3 lanterns
        // 'unlocking' — padlock glows gold, shackle pops open, Golem bows & steps aside to right flank
        // 'open'      — padlock remains open with warm golden shimmer while Golem guards upper volcano summit
        e.warningCooldown = Math.max(0, e.warningCooldown - dt);

        const stage: GolemSealStage = golemSealStage ?? (allLanternsLit ? 'open' : 'sealed');
        const gateStart = LANDMARKS.chapter4.redBridgeStart;
        const golemRig = e.mesh.getObjectByName('golemRig');
        const fistL = e.mesh.getObjectByName('fistL');
        const fistR = e.mesh.getObjectByName('fistR');
        const shackle = e.mesh.getObjectByName('shackle');
        const brassMat = e.brassMat;
        const eyeHotMat = e.eyeHotMat;

        let targetX = gateStart.x + Math.sin(elapsed * 0.8) * 0.45;
        let targetY = gateStart.y + 2.35;
        let targetZ = gateStart.z + 2.65;
        let moveRate = 2.0;
        let hoverBob = Math.sin(elapsed * 2.2) * 0.24;

        let desiredShackleY = 0.36;
        let desiredShackleRotY = 0;
        let desiredRigRotX = 0;
        let desiredRigRotY = 0;
        let desiredRigRotZ = 0;

        let fistLX = -1.18;
        let fistLY = -0.78 + Math.sin(elapsed * 3.1) * 0.16;
        let fistLZ = 0.22;
        let fistRX = 1.18;
        let fistRY = -0.78 + Math.cos(elapsed * 3.1) * 0.16;
        let fistRZ = 0.22;

        if (stage === 'sealed') {
          targetX = gateStart.x + Math.sin(elapsed * 0.8) * 0.45;
          targetY = gateStart.y + 2.35;
          targetZ = gateStart.z + 2.65;
          desiredShackleY = 0.36;
          desiredShackleRotY = 0;
          if (brassMat) {
            brassMat.emissive.setHex(0x3a2406);
            brassMat.emissiveIntensity = 0.12;
          }
          if (eyeHotMat) {
            eyeHotMat.emissive.setHex(0xffa624);
            eyeHotMat.emissiveIntensity = 1.9;
          }
        } else if (stage === 'warning') {
          targetX = gateStart.x + Math.sin(elapsed * 1.4) * 0.25;
          targetY = gateStart.y + 2.75;
          targetZ = gateStart.z + 3.25;
          moveRate = 3.4;
          hoverBob = Math.sin(elapsed * 4.2) * 0.18;

          const waveL = Math.sin(elapsed * 6.5);
          const waveR = Math.sin(elapsed * 6.5 + Math.PI * 0.85);
          fistLX = -1.32;
          fistLY = -0.06 + waveL * 0.32;
          fistLZ = 0.62 + Math.max(0, waveL) * 0.18;
          fistRX = 1.32;
          fistRY = -0.06 + waveR * 0.32;
          fistRZ = 0.62 + Math.max(0, waveR) * 0.18;

          desiredRigRotX = 0.06;
          desiredRigRotY = Math.sin(elapsed * 7.2) * 0.22;
          desiredRigRotZ = Math.sin(elapsed * 3.6) * 0.06;
          desiredShackleY = 0.36;
          desiredShackleRotY = 0;

          const warnPulse = 0.5 + 0.5 * Math.sin(elapsed * 7.5);
          if (brassMat) {
            brassMat.emissive.setHex(0xe8551a);
            brassMat.emissiveIntensity = 1.2 + warnPulse * 0.45;
          }
          if (eyeHotMat) {
            eyeHotMat.emissive.setHex(0xff5a1f);
            eyeHotMat.emissiveIntensity = 1.85 + warnPulse * 0.75;
          }
          if (e.warningCooldown <= 0) {
            e.warningCooldown = 6.5;
            onGolemWarning?.();
          }
        } else if (stage === 'unlocking') {
          const u = THREE.MathUtils.clamp(golemUnlockProgress ?? 0, 0, 1);
          moveRate = 6.5;
          hoverBob = Math.sin(elapsed * 2.8) * 0.14;

          if (u <= 0.48) {
            const p1 = THREE.MathUtils.clamp(u / 0.48, 0, 1);
            const p1Ease = p1 * p1 * (3 - 2 * p1);
            const shackleT = THREE.MathUtils.clamp((p1 - 0.14) / 0.86, 0, 1);
            const shackleEase = shackleT * shackleT * (3 - 2 * shackleT);

            targetX = gateStart.x;
            targetY = gateStart.y + 2.35 + p1Ease * 0.35;
            targetZ = gateStart.z + 2.65;

            desiredShackleY = THREE.MathUtils.lerp(0.36, 0.64, shackleEase);
            desiredShackleRotY = THREE.MathUtils.lerp(0, 0.72, shackleEase);
            desiredRigRotX = -0.06 * p1Ease;

            fistLX = -1.18 - p1Ease * 0.58;
            fistLY = -0.78 + p1Ease * 0.52;
            fistLZ = 0.22 + p1Ease * 0.28;
            fistRX = 1.18 + p1Ease * 0.58;
            fistRY = -0.78 + p1Ease * 0.52;
            fistRZ = 0.22 + p1Ease * 0.28;

            if (brassMat) {
              brassMat.emissive.setHex(0xffd24c);
              brassMat.emissiveIntensity = THREE.MathUtils.lerp(0.25, 2.8, p1Ease);
            }
            if (eyeHotMat) {
              eyeHotMat.emissive.setHex(0xffd24c);
              eyeHotMat.emissiveIntensity = THREE.MathUtils.lerp(1.9, 2.5, p1Ease);
            }
          } else {
            const p2 = THREE.MathUtils.clamp((u - 0.48) / 0.52, 0, 1);
            const p2Ease = p2 * p2 * (3 - 2 * p2);
            const bowCurve = Math.sin(p2 * Math.PI);

            targetX = THREE.MathUtils.lerp(gateStart.x, 5.6, p2Ease);
            targetY = THREE.MathUtils.lerp(gateStart.y + 2.7, gateStart.y + 2.6, p2Ease);
            targetZ = THREE.MathUtils.lerp(gateStart.z + 2.65, gateStart.z + 2.5, p2Ease);

            desiredRigRotX = 0.28 * bowCurve;
            desiredShackleY = THREE.MathUtils.lerp(0.64, 0.58, p2Ease);
            desiredShackleRotY = THREE.MathUtils.lerp(0.72, 0.55, p2Ease);

            fistLX = THREE.MathUtils.lerp(-1.76, -1.46, p2Ease);
            fistLY = -0.26 - bowCurve * 0.24;
            fistLZ = THREE.MathUtils.lerp(0.5, 0.34, p2Ease);
            fistRX = THREE.MathUtils.lerp(1.76, 1.46, p2Ease);
            fistRY = -0.26 - bowCurve * 0.24;
            fistRZ = THREE.MathUtils.lerp(0.5, 0.34, p2Ease);

            if (brassMat) {
              brassMat.emissive.setHex(0xffd24c);
              brassMat.emissiveIntensity = THREE.MathUtils.lerp(2.8, 1.15, p2Ease);
            }
            if (eyeHotMat) {
              eyeHotMat.emissive.setHex(0xffcc52);
              eyeHotMat.emissiveIntensity = THREE.MathUtils.lerp(2.5, 2.0, p2Ease);
            }
          }
        } else {
          // stage === 'open'
          targetX = Math.sin(elapsed * 0.55) * 3.8;
          targetY = LANDMARKS.chapter4.coldWaterPool.y + 3.8;
          targetZ = -9.5;
          moveRate = 1.4;
          desiredShackleY = 0.58;
          desiredShackleRotY = 0.55;
          if (brassMat) {
            brassMat.emissive.setHex(0xe8b43c);
            brassMat.emissiveIntensity = finalBeaconLit ? 0.45 : 0.62 + Math.sin(elapsed * 2.8) * 0.18;
          }
          if (eyeHotMat) {
            eyeHotMat.emissive.setHex(0xffa624);
            eyeHotMat.emissiveIntensity = finalBeaconLit ? 0.7 : 1.9;
          }
        }

        const posAlpha = Math.min(1, dt * moveRate);
        e.position.x = THREE.MathUtils.lerp(e.position.x, targetX, posAlpha);
        e.position.y = THREE.MathUtils.lerp(e.position.y, targetY, posAlpha);
        e.position.z = THREE.MathUtils.lerp(e.position.z, targetZ, posAlpha);

        e.mesh.position.set(e.position.x, e.position.y + hoverBob, e.position.z);
        e.mesh.lookAt(playerPos.x, e.position.y, playerPos.z);

        const animAlpha = Math.min(1, dt * 8);
        if (golemRig) {
          golemRig.rotation.x = THREE.MathUtils.lerp(golemRig.rotation.x, desiredRigRotX, animAlpha);
          golemRig.rotation.y = THREE.MathUtils.lerp(golemRig.rotation.y, desiredRigRotY, animAlpha);
          golemRig.rotation.z = THREE.MathUtils.lerp(golemRig.rotation.z, desiredRigRotZ, animAlpha);
        }
        if (fistL && fistR) {
          fistL.position.x = THREE.MathUtils.lerp(fistL.position.x, fistLX, animAlpha);
          fistL.position.y = THREE.MathUtils.lerp(fistL.position.y, fistLY, animAlpha);
          fistL.position.z = THREE.MathUtils.lerp(fistL.position.z, fistLZ, animAlpha);
          fistR.position.x = THREE.MathUtils.lerp(fistR.position.x, fistRX, animAlpha);
          fistR.position.y = THREE.MathUtils.lerp(fistR.position.y, fistRY, animAlpha);
          fistR.position.z = THREE.MathUtils.lerp(fistR.position.z, fistRZ, animAlpha);
        }
        if (shackle) {
          const shackleAlpha = Math.min(1, dt * (stage === 'unlocking' ? 10 : 4));
          shackle.position.y = THREE.MathUtils.lerp(shackle.position.y, desiredShackleY, shackleAlpha);
          shackle.rotation.y = THREE.MathUtils.lerp(shackle.rotation.y, desiredShackleRotY, shackleAlpha);
        }

        if (finalBeaconLit) {
          e.bodyMat.emissiveIntensity = 0.25;
          continue;
        }

        if (stage === 'open' && Math.hypot(playerPos.x, playerPos.z + 2) < 22 && playerPos.y > 34) {
          e.attackTimer -= dt;
          e.telegraphing = e.attackTimer < 0.85 && e.attackTimer > 0;
          e.bodyMat.emissiveIntensity = e.telegraphing ? 2.4 : 1.55;
          if (e.attackTimer <= 0) {
            e.attackTimer = 5.2;
            e.telegraphing = false;
            onBossThrowBoulder({ x: e.position.x, y: e.position.y - 0.5, z: e.position.z + 2 });
          }
        } else if (stage === 'warning') {
          e.bodyMat.emissiveIntensity = 1.65 + (0.5 + 0.5 * Math.sin(elapsed * 7.5)) * 0.45;
        } else if (stage === 'unlocking') {
          e.bodyMat.emissiveIntensity = 1.85;
        } else {
          e.bodyMat.emissiveIntensity = 1.45 + Math.sin(elapsed * 2.6) * 0.25;
        }
      }

      if (e.type === 'ember_spirit' || e.rolling || (e.type === 'crystal_crab' && !e.blockingBeam)) {
        continue;
      }

      const dx = playerPos.x - e.position.x;
      const dz = playerPos.z - e.position.z;
      const horizDist = Math.hypot(dx, dz);
      const dy = playerPos.y - e.position.y;
      if (horizDist < e.radius + 0.5 && dy > -0.75 && dy < e.height + 0.4) {
        if (e.type === 'mushroom_imp' && !playerOnGround && playerVel.y < -0.5 && dy > 0.3) {
          e.koTimer = 0.32;
          onStompKill();
        } else {
          onPlayerHurt();
        }
      }
    }
  }

  resetAll(): void {
    for (const e of this.enemies) {
      e.alive = true;
      e.koTimer = 0;
      e.stunTimer = 0;
      e.warningCooldown = 0;
      e.attackTimer = 2.8;
      e.telegraphing = false;
      e.rolling = false;
      e.position.copy(e.homePos);
      e.velocity.set(0, 0, 0);
      e.mesh.visible = true;
      e.mesh.position.copy(e.homePos);
      e.mesh.rotation.set(0, 0, 0);
      e.mesh.scale.setScalar(1);
      e.blockingBeam = e.type === 'crystal_crab';
      if (e.type === 'ember_spirit') {
        const golemRig = e.mesh.getObjectByName('golemRig');
        if (golemRig) golemRig.rotation.set(0, 0, 0);
        const shackle = e.mesh.getObjectByName('shackle');
        if (shackle) {
          shackle.position.y = 0.36;
          shackle.rotation.y = 0;
        }
        const fistL = e.mesh.getObjectByName('fistL');
        const fistR = e.mesh.getObjectByName('fistR');
        if (fistL) fistL.position.set(-1.18, -0.78, 0.22);
        if (fistR) fistR.position.set(1.18, -0.78, 0.22);
        if (e.brassMat) {
          e.brassMat.emissive.setHex(0x3a2406);
          e.brassMat.emissiveIntensity = 0.12;
        }
        if (e.eyeHotMat) {
          e.eyeHotMat.emissive.setHex(0xffa624);
          e.eyeHotMat.emissiveIntensity = 1.9;
        }
      }
    }
  }
}
