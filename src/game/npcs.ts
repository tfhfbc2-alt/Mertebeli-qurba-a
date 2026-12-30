import * as THREE from 'three';
import type { ColliderRegistry } from './collision';
import { getToonGradientMap } from './interactives';
import type { MaterialLibrary } from './materials';
import { getTerrainHeight, SEA_LEVEL } from './terrain';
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

interface NpcEntity {
  id: NpcId;
  nameAz: string;
  pos: THREE.Vector3;
  yaw: number;
  group: THREE.Group;
  marker: THREE.Group;
  headGroup: THREE.Group;
  glassesAccessory?: THREE.Group;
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

function makeCelFrogMat(hex: number, grad: THREE.DataTexture, emissiveHex = 0x000000, emissiveIntensity = 0): THREE.MeshToonMaterial {
  return new THREE.MeshToonMaterial({
    color: hex,
    gradientMap: grad,
    emissive: emissiveHex,
    emissiveIntensity,
  });
}

function buildStylizedFrogNpc(
  bodyHex: number,
  bellyHex: number,
  accentHex: number,
  grad: THREE.DataTexture,
  role: 'sage' | 'racer' | 'explorer' | 'mushroom',
): { group: THREE.Group; headGroup: THREE.Group; glassesAccessory?: THREE.Group } {
  const group = new THREE.Group();
  const bodyMat = makeCelFrogMat(bodyHex, grad);
  const bellyMat = makeCelFrogMat(bellyHex, grad);
  const accentMat = makeCelFrogMat(accentHex, grad);
  const cheekMat = makeCelFrogMat(0xff9aa2, grad);
  const eyeWhiteMat = makeCelFrogMat(0xfdfcf2, grad);
  const pupilMat = new THREE.MeshBasicMaterial({ color: 0x161a18 });
  const glintMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const goldMat = makeCelFrogMat(0xf6c945, grad, 0xd49a1a, 0.25);
  const woodMat = makeCelFrogMat(0x7c5334, grad);

  // Mossy stone/grass cushion under feet
  const footL = new THREE.Mesh(new THREE.SphereGeometry(0.24, 8, 6), bodyMat);
  footL.scale.set(1.05, 0.42, 1.45);
  footL.position.set(-0.34, 0.14, 0.18);
  group.add(footL);
  const footR = footL.clone();
  footR.position.x = 0.34;
  group.add(footR);

  // Plump sitting frog body
  const torso = new THREE.Mesh(new THREE.SphereGeometry(0.56, 12, 10), bodyMat);
  torso.scale.set(1.12, 0.92, 1.0);
  torso.position.set(0, 0.56, 0);
  torso.castShadow = true;
  torso.receiveShadow = true;
  group.add(torso);

  const belly = new THREE.Mesh(new THREE.SphereGeometry(0.45, 10, 8), bellyMat);
  belly.scale.set(1.0, 0.86, 0.65);
  belly.position.set(0, 0.52, 0.28);
  group.add(belly);

  // Little front arms
  for (const side of [-1, 1]) {
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.11, 0.46, 6), bodyMat);
    arm.position.set(side * 0.48, 0.48, 0.22);
    arm.rotation.set(0.45, 0, side * -0.45);
    arm.castShadow = true;
    group.add(arm);
  }

  // Head group for bobbing / nodding animation
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 1.06, 0.08);
  group.add(headGroup);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.46, 12, 10), bodyMat);
  head.scale.set(1.24, 0.82, 1.02);
  head.castShadow = true;
  headGroup.add(head);

  // Cute rosy cheeks
  for (const side of [-1, 1]) {
    const cheek = new THREE.Mesh(new THREE.SphereGeometry(0.11, 7, 6), cheekMat);
    cheek.scale.set(1.2, 0.65, 0.5);
    cheek.position.set(side * 0.36, -0.05, 0.38);
    headGroup.add(cheek);
  }

  // Wide friendly smile rim
  const smile = new THREE.Mesh(
    new THREE.TorusGeometry(0.24, 0.028, 6, 12, Math.PI),
    pupilMat,
  );
  smile.position.set(0, -0.06, 0.43);
  smile.rotation.z = Math.PI;
  headGroup.add(smile);

  // Bulging expressive eyes
  for (const side of [-1, 1]) {
    const bump = new THREE.Mesh(new THREE.SphereGeometry(0.18, 9, 8), bodyMat);
    bump.position.set(side * 0.26, 0.3, 0.14);
    headGroup.add(bump);

    const sclera = new THREE.Mesh(new THREE.SphereGeometry(0.135, 8, 7), eyeWhiteMat);
    sclera.position.set(side * 0.26, 0.3, 0.25);
    headGroup.add(sclera);

    const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.068, 7, 6), pupilMat);
    pupil.position.set(side * 0.26, 0.29, 0.355);
    headGroup.add(pupil);

    const glint = new THREE.Mesh(new THREE.SphereGeometry(0.025, 5, 4), glintMat);
    glint.position.set(side * 0.23, 0.33, 0.39);
    headGroup.add(glint);

    if (role === 'mushroom') {
      // Sleepy half-closed eyelids
      const lid = new THREE.Mesh(
        new THREE.SphereGeometry(0.145, 8, 6, 0, Math.PI * 2, 0, Math.PI * 0.55),
        bodyMat,
      );
      lid.position.set(side * 0.26, 0.32, 0.25);
      lid.rotation.x = 0.42;
      headGroup.add(lid);
    }
  }

  let glassesAccessory: THREE.Group | undefined;

  if (role === 'sage') {
    // Mossy wizard hat + golden beard tuft + wooden staff
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.56, 0.62, 0.08, 10), accentMat);
    brim.position.set(0, 0.38, -0.02);
    headGroup.add(brim);
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.36, 0.72, 9), accentMat);
    cone.position.set(0, 0.74, -0.08);
    cone.rotation.x = -0.18;
    cone.castShadow = true;
    headGroup.add(cone);
    const belt = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.04, 6, 12), goldMat);
    belt.rotation.x = Math.PI / 2;
    belt.position.set(0, 0.44, -0.02);
    headGroup.add(belt);
    const beard = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.34, 6), eyeWhiteMat);
    beard.rotation.x = Math.PI + 0.15;
    beard.position.set(0, -0.22, 0.42);
    headGroup.add(beard);

    const staff = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.055, 1.55, 6), woodMat);
    staff.position.set(0.68, 0.78, 0.22);
    staff.rotation.z = -0.12;
    group.add(staff);
    const orb = new THREE.Mesh(new THREE.OctahedronGeometry(0.14, 0), goldMat);
    orb.position.set(0.77, 1.6, 0.22);
    group.add(orb);
  } else if (role === 'racer') {
    // Red racing headband with flowing tails + tiny checkered flag
    const band = new THREE.Mesh(new THREE.TorusGeometry(0.46, 0.075, 6, 14), accentMat);
    band.rotation.x = Math.PI / 2;
    band.scale.set(1.16, 0.94, 1);
    band.position.set(0, 0.14, -0.02);
    headGroup.add(band);
    for (const i of [-1, 1]) {
      const tail = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.05, 0.46), accentMat);
      tail.position.set(i * 0.12, 0.14, -0.58);
      tail.rotation.y = i * 0.28;
      tail.rotation.x = -0.2;
      headGroup.add(tail);
    }
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.035, 1.15, 5), woodMat);
    pole.position.set(-0.62, 0.85, 0.26);
    pole.rotation.z = 0.25;
    group.add(pole);
    const flag = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.28, 0.04), eyeWhiteMat);
    flag.position.set(-0.56, 1.28, 0.26);
    group.add(flag);
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.21, 0.14, 0.05), pupilMat);
    stripe.position.set(-0.66, 1.35, 0.26);
    group.add(stripe);
    const stripe2 = stripe.clone();
    stripe2.position.set(-0.46, 1.21, 0.26);
    group.add(stripe2);
  } else if (role === 'explorer') {
    // Safari pith helmet + satchel + hidden glasses accessory (revealed when quest completed!)
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.58, 0.62, 0.07, 10), accentMat);
    brim.position.set(0, 0.34, 0);
    headGroup.add(brim);
    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(0.38, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.55),
      accentMat,
    );
    dome.position.set(0, 0.36, 0);
    dome.castShadow = true;
    headGroup.add(dome);
    const strap = new THREE.Mesh(new THREE.TorusGeometry(0.38, 0.04, 5, 12), woodMat);
    strap.rotation.x = Math.PI / 2;
    strap.position.set(0, 0.38, 0);
    headGroup.add(strap);

    glassesAccessory = new THREE.Group();
    for (const side of [-1, 1]) {
      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.025, 6, 14), goldMat);
      rim.position.set(side * 0.26, 0.29, 0.39);
      glassesAccessory.add(rim);
    }
    const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.03, 0.03), goldMat);
    bridge.position.set(0, 0.29, 0.4);
    glassesAccessory.add(bridge);
    glassesAccessory.visible = false;
    headGroup.add(glassesAccessory);
  } else {
    // Sleepy spotted purple mushroom cap hat
    const cap = new THREE.Mesh(
      new THREE.SphereGeometry(0.6, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.58),
      accentMat,
    );
    cap.scale.set(1.16, 0.72, 1.16);
    cap.position.set(0, 0.36, -0.02);
    cap.rotation.z = 0.16;
    cap.castShadow = true;
    headGroup.add(cap);
    const spotMat = makeCelFrogMat(0xf8dcff, grad, 0xd88cff, 0.45);
    for (const [sx, sy, sz] of [
      [-0.24, 0.62, 0.24],
      [0.2, 0.68, 0.14],
      [-0.08, 0.58, -0.32],
      [0.32, 0.54, -0.18],
    ] as const) {
      const sp = new THREE.Mesh(new THREE.SphereGeometry(0.085, 6, 5), spotMat);
      sp.scale.set(1.1, 0.55, 1.1);
      sp.position.set(sx, sy, sz);
      headGroup.add(sp);
    }
  }

  return { group, headGroup, glassesAccessory };
}

function buildQuestMarker(colorHex: number, grad: THREE.DataTexture): THREE.Group {
  const g = new THREE.Group();
  const mat = makeCelFrogMat(colorHex, grad, colorHex, 0.7);
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.05, 0.38, 6), mat);
  stem.position.y = 0.22;
  g.add(stem);
  const dot = new THREE.Mesh(new THREE.OctahedronGeometry(0.11, 0), mat);
  dot.position.y = -0.05;
  g.add(dot);
  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(0.32, 0.032, 6, 16),
    new THREE.MeshBasicMaterial({ color: colorHex, transparent: true, opacity: 0.7 }),
  );
  ring.rotation.x = Math.PI / 2;
  ring.position.y = -0.16;
  g.add(ring);
  return g;
}

function buildLostGlassesProp(grad: THREE.DataTexture): THREE.Group {
  const g = new THREE.Group();
  const padMat = makeCelFrogMat(0x55a846, grad);
  const goldMat = makeCelFrogMat(0xffd24d, grad, 0xffaa00, 0.65);
  const lensMat = new THREE.MeshBasicMaterial({ color: 0x9cf8ff, transparent: true, opacity: 0.72 });

  // Small buoyant lilypad saucer so glasses stay visibly dry on plunge pool edge
  const pad = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.7, 0.14, 12), padMat);
  pad.position.y = 0.04;
  g.add(pad);

  const glasses = new THREE.Group();
  glasses.position.y = 0.34;
  glasses.name = 'glassesMesh';
  for (const side of [-1, 1]) {
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.038, 7, 16), goldMat);
    rim.position.set(side * 0.28, 0, 0);
    glasses.add(rim);
    const lens = new THREE.Mesh(new THREE.CircleGeometry(0.18, 12), lensMat);
    lens.position.set(side * 0.28, 0, 0);
    glasses.add(lens);
  }
  const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.045, 0.045), goldMat);
  glasses.add(bridge);
  g.add(glasses);

  const beacon = new THREE.Mesh(
    new THREE.RingGeometry(0.65, 0.85, 18),
    new THREE.MeshBasicMaterial({ color: 0xffe47a, side: THREE.DoubleSide, transparent: true, opacity: 0.75 }),
  );
  beacon.rotation.x = -Math.PI / 2;
  beacon.position.y = 0.15;
  g.add(beacon);

  return g;
}

function buildRarePurpleMushroom(grad: THREE.DataTexture): THREE.Group {
  const g = new THREE.Group();
  const stemMat = makeCelFrogMat(0xf0e4ff, grad, 0x9f64ff, 0.22);
  const capMat = makeCelFrogMat(0xb05cff, grad, 0x8e38ff, 0.75);
  const spotMat = new THREE.MeshBasicMaterial({ color: 0xf7b8ff });

  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.2, 0.62, 8), stemMat);
  stem.position.y = 0.31;
  g.add(stem);
  const cap = new THREE.Mesh(
    new THREE.SphereGeometry(0.46, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.56),
    capMat,
  );
  cap.scale.set(1.08, 0.78, 1.08);
  cap.position.y = 0.58;
  cap.castShadow = true;
  g.add(cap);
  for (const [sx, sy, sz] of [
    [0, 0.9, 0.08],
    [0.24, 0.78, 0.18],
    [-0.22, 0.76, -0.14],
    [0.14, 0.72, -0.28],
  ] as const) {
    const sp = new THREE.Mesh(new THREE.SphereGeometry(0.065, 6, 5), spotMat);
    sp.position.set(sx, sy, sz);
    g.add(sp);
  }
  const aura = new THREE.Mesh(
    new THREE.RingGeometry(0.55, 0.72, 16),
    new THREE.MeshBasicMaterial({ color: 0xd088ff, side: THREE.DoubleSide, transparent: true, opacity: 0.7 }),
  );
  aura.rotation.x = -Math.PI / 2;
  aura.position.y = 0.08;
  g.add(aura);

  return g;
}

export class NpcSystem {
  private readonly group = new THREE.Group();
  private readonly npcs: NpcEntity[] = [];
  private readonly colliders: ColliderRegistry | null;

  // Quest 2: Race state (Yarışçı Qurbağa)
  private raceActive = false;
  private raceCompleted = false;
  private raceTimer = 0;
  private raceIndex = 0;
  private readonly raceCheckpoints: RaceCheckpointItem[] = [];
  private readonly raceGroup = new THREE.Group();

  // Quest 3: Lost glasses (Eynəkli Kəşfiyyatçı)
  private glassesAccepted = false;
  private glassesFound = false;
  private glassesReturned = false;
  private readonly glassesProp: THREE.Group;
  private readonly glassesPos: THREE.Vector3;

  // Quest 4: 3 Rare purple mushrooms (Yuxulu Göbələkçi)
  private mushroomAccepted = false;
  private mushroomCompleted = false;
  private readonly rareMushrooms: PickupMeshItem[] = [];

  private readonly pendingMessages: string[] = [];

  constructor(scene: THREE.Scene, _mats: MaterialLibrary, colliders?: ColliderRegistry) {
    this.colliders = colliders ?? null;
    this.group.name = 'FrogNpcSystem';
    const grad = getToonGradientMap();

    const defs: ReadonlyArray<{
      id: NpcId;
      nameAz: string;
      x: number;
      z: number;
      yaw: number;
      bodyHex: number;
      bellyHex: number;
      accentHex: number;
      role: 'sage' | 'racer' | 'explorer' | 'mushroom';
    }> = [
      {
        id: 'npc_hub_sage',
        nameAz: 'Qoca Müdrik Qurbağa',
        x: -7.2,
        z: 85.2,
        yaw: 0.72,
        bodyHex: 0x4ca66b,
        bellyHex: 0xeef5d8,
        accentHex: 0x3f6e34,
        role: 'sage',
      },
      {
        id: 'npc_f1_racer',
        nameAz: 'Yarışçı Qurbağa',
        x: -38.5,
        z: 67.5,
        yaw: 1.45,
        bodyHex: 0x52c44e,
        bellyHex: 0xf7f0c6,
        accentHex: 0xe63946,
        role: 'racer',
      },
      {
        id: 'npc_f2_explorer',
        nameAz: 'Eynəkli Kəşfiyyatçı',
        x: -64.0,
        z: -24.5,
        yaw: 0.25,
        bodyHex: 0x61b878,
        bellyHex: 0xf2ebd4,
        accentHex: 0xc9a66b,
        role: 'explorer',
      },
      {
        id: 'npc_f3_mushroom',
        nameAz: 'Yuxulu Göbələkçi',
        x: 46.5,
        z: 52.5,
        yaw: -0.95,
        bodyHex: 0x748fb8,
        bellyHex: 0xede6fa,
        accentHex: 0x9b4dca,
        role: 'mushroom',
      },
    ];

    for (const def of defs) {
      const gy = getTerrainHeight(def.x, def.z) - 0.12;
      const built = buildStylizedFrogNpc(def.bodyHex, def.bellyHex, def.accentHex, grad, def.role);
      built.group.position.set(def.x, gy, def.z);
      built.group.rotation.y = def.yaw;
      built.group.scale.setScalar(1.12);
      this.group.add(built.group);

      const markerColor =
        def.role === 'sage'
          ? 0xffd166
          : def.role === 'racer'
            ? 0xff595e
            : def.role === 'explorer'
              ? 0x4cc9f0
              : 0xd088ff;
      const marker = buildQuestMarker(markerColor, grad);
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
        pos: new THREE.Vector3(def.x, gy, def.z),
        yaw: def.yaw,
        group: built.group,
        marker,
        headGroup: built.headGroup,
        glassesAccessory: built.glassesAccessory,
        dialogueIndex: 0,
      });
    }

    // Build 6 sequential lilypad race checkpoints (hidden until race starts)
    this.raceGroup.visible = false;
    const padMat = makeCelFrogMat(0x52c44e, grad, 0x208030, 0.25);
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

    // Build Lost Glasses prop at plunge pool edge (-56.2, -46.8)
    const gx = GLASSES_POS[0];
    const gz = GLASSES_POS[1];
    const gy = Math.max(getTerrainHeight(gx, gz), SEA_LEVEL + 0.08);
    this.glassesPos = new THREE.Vector3(gx, gy + 0.32, gz);
    this.glassesProp = buildLostGlassesProp(grad);
    this.glassesProp.position.set(gx, gy + 0.02, gz);
    this.group.add(this.glassesProp);

    // Build 3 rare glowing purple mushrooms
    RARE_MUSHROOM_COORDS.forEach((m, idx) => {
      const my = getTerrainHeight(m.x, m.z) - 0.08;
      const mg = buildRarePurpleMushroom(grad);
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
        if (npc.glassesAccessory) npc.glassesAccessory.visible = true;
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

    // npc_f3_mushroom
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
    // Animate NPC idle bobbing & floating quest markers
    for (let i = 0; i < this.npcs.length; i++) {
      const npc = this.npcs[i];
      const breathe = Math.sin(elapsed * 2.1 + i * 1.3);
      npc.headGroup.position.y = 1.06 + breathe * 0.035;
      npc.headGroup.rotation.z = Math.sin(elapsed * 1.2 + i) * 0.05;

      const dist = Math.hypot(playerPos.x - npc.pos.x, playerPos.z - npc.pos.z);
      if (dist < 7.0) {
        const targetYaw = Math.atan2(playerPos.x - npc.pos.x, playerPos.z - npc.pos.z);
        let diff = targetYaw - npc.group.rotation.y;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        npc.group.rotation.y += diff * (1 - Math.exp(-5 * dt));
      }

      const questDone =
        (npc.id === 'npc_f1_racer' && this.raceCompleted) ||
        (npc.id === 'npc_f2_explorer' && this.glassesReturned) ||
        (npc.id === 'npc_f3_mushroom' && this.mushroomCompleted);
      npc.marker.visible = !questDone || npc.id === 'npc_hub_sage';
      npc.marker.position.y = npc.pos.y + 2.6 + Math.sin(elapsed * 3.4 + i) * 0.18;
      npc.marker.rotation.y = elapsed * 1.8 + i;
    }

    // Animate & auto-pickup lost glasses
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

    // Animate & auto-pickup rare purple mushrooms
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

    // Update 6-lilypad race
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
      const exp = this.npcs.find((n) => n.id === 'npc_f2_explorer');
      if (exp?.glassesAccessory) exp.glassesAccessory.visible = true;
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
    const exp = this.npcs.find((n) => n.id === 'npc_f2_explorer');
    if (exp?.glassesAccessory) exp.glassesAccessory.visible = false;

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
    this.group.parent?.remove(this.group);
  }
}
