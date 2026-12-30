import * as THREE from 'three';
import type { BoxCollider, ColliderRegistry } from '../collision';
import type { MaterialLibrary } from '../materials';
import {
  createAncientLantern,
  createCheckpointStone,
  createCrystalPillarMesh,
  createFrogPressurePlate,
  createGlowMushroom,
  createGlowingBug,
} from '../props';
import { CHECKPOINT_COORDS, LANDMARKS, getTerrainHeight } from '../terrain';
import type { BugCollectible, CheckpointData, PlatformBox, TongueCandidate, Vec3Like } from '../types';

export interface Chapter3Controller {
  group: THREE.Group;
  platforms: PlatformBox[];
  bugs: BugCollectible[];
  checkpoint: CheckpointData;
  lanternPos: THREE.Vector3;
  readonly lanternLit: boolean;
  /** True once Step 2 shelf key has materialized the radiant Light Bridge to Lantern 3. */
  readonly doorOpened: boolean;
  readonly step1Solved: boolean;
  readonly step2Solved: boolean;
  readonly platePressed: boolean;
  readonly plateAnchored: boolean;
  readonly platePosition: Vec3Like;
  readonly shelfKeyPos: Vec3Like;
  readonly rewardUnlocked: boolean;
  readonly activeObjectiveAz: string;
  setAnchored: (anchored: boolean) => void;
  getTongueCandidates: () => TongueCandidate[];
  handleTongueAction: (id: string) => string | null;
  igniteLantern: () => boolean;
  forceOpenDoor: () => void;
  update: (
    dt: number,
    elapsed: number,
    crabBlocking?: boolean,
    playerPos?: Vec3Like,
    isAnchoredOrSplit?: boolean,
  ) => void;
  reset: () => void;
}

interface CrystalSpec {
  id: string;
  colId: string;
  order: number;
  nameAz: string;
  noteAz: string;
  colorHex: number;
  emissiveHex: number;
  x: number;
  z: number;
}

const CRYSTAL_SPECS: ReadonlyArray<CrystalSpec> = [
  {
    id: 'c3_crys_0',
    colId: 'c3_crys_0_col',
    order: 1,
    nameAz: 'Firuzəyi Büllur',
    noteAz: 'Do',
    colorHex: 0x3ef1cf,
    emissiveHex: 0x16c4a8,
    x: 63.6,
    z: 40.8,
  },
  {
    id: 'c3_crys_1',
    colId: 'c3_crys_1_col',
    order: 2,
    nameAz: 'Qızılı Büllur',
    noteAz: 'Mi',
    colorHex: 0xffd166,
    emissiveHex: 0xe69f1c,
    x: 70.0,
    z: 35.4,
  },
  {
    id: 'c3_crys_2',
    colId: 'c3_crys_2_col',
    order: 3,
    nameAz: 'Bənövşəyi Büllur',
    noteAz: 'Sol',
    colorHex: 0xb97aff,
    emissiveHex: 0x7c3aed,
    x: 76.4,
    z: 40.6,
  },
];

const PLATE_HOLD_DURATION = 8.0;

function createHarmonicBeam(from: THREE.Vector3, to: THREE.Vector3, colorHex: number): THREE.Mesh {
  const len = Math.max(0.1, from.distanceTo(to));
  const mat = new THREE.MeshBasicMaterial({
    color: colorHex,
    transparent: true,
    opacity: 0.86,
    depthWrite: false,
  });
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, len, 8), mat);
  mesh.position.copy(from).add(to).multiplyScalar(0.5);
  const dir = new THREE.Vector3().subVectors(to, from).normalize();
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
  mesh.visible = false;
  return mesh;
}

export function buildChapter3Zone(
  scene: THREE.Scene,
  mats: MaterialLibrary,
  colliders?: ColliderRegistry,
): Chapter3Controller {
  const group = new THREE.Group();
  const platforms: PlatformBox[] = [];
  const bugs: BugCollectible[] = [];

  const arenaCenter = LANDMARKS.chapter3.caveCenter; // (70, 42) flat 22.5m circular stone amphitheater
  const floorY = getTerrainHeight(arenaCenter.x, arenaCenter.z);

  // =========================================================================
  // 1. PERIMETER GLOWING CAVE MUSHROOMS (CLEAR OF SW ENTRANCE & FROG IDOL)
  // =========================================================================
  const mushCoords: ReadonlyArray<[number, number, number]> = [
    [60.8, 51.4, 1.3],
    [61.6, 33.2, 1.25],
    [77.8, 33.4, 1.35],
    [81.5, 40.0, 1.28],
    [80.4, 48.6, 1.22],
    [69.8, 54.4, 1.32],
  ];
  mushCoords.forEach(([mx, mz, sc], idx) => {
    const my = getTerrainHeight(mx, mz) - 0.12;
    const m = createGlowMushroom(mats, sc);
    m.position.set(mx, my, mz);
    group.add(m);
    colliders?.registerCylinder({
      id: `c3_mush_${idx}`,
      x: mx,
      z: mz,
      radius: 0.58 * sc,
      minY: my,
      maxY: my + 2.1 * sc,
      active: true,
      tag: 'c3_prop',
    });
  });

  // =========================================================================
  // 2. CHECKPOINT STONE AT SW AMPHITHEATER GATEWAY (cp_ch3 = 50.2, 46.8)
  // =========================================================================
  const cpCoord = CHECKPOINT_COORDS.find((c) => c.id === 'cp_ch3') ?? { x: 50.2, z: 46.8 };
  const cpGroundY = getTerrainHeight(cpCoord.x, cpCoord.z) - 0.12;
  const cpRespX = 52.4;
  const cpRespZ = 46.2;
  const cpStone = createCheckpointStone(mats);
  cpStone.group.position.set(cpCoord.x, cpGroundY, cpCoord.z);
  group.add(cpStone.group);

  colliders?.registerCylinder({
    id: 'c3_checkpoint_stone',
    x: cpCoord.x,
    z: cpCoord.z,
    radius: 0.95,
    minY: cpGroundY,
    maxY: cpGroundY + 2.5,
    active: true,
    tag: 'checkpoint',
  });

  const checkpoint: CheckpointData = {
    id: 'cp_ch3',
    zone: 'chapter3',
    position: { x: cpRespX, y: getTerrainHeight(cpRespX, cpRespZ) + 0.25, z: cpRespZ },
    activated: false,
    mesh: cpStone.group,
    gemMat: cpStone.gemMat,
  };

  // =========================================================================
  // 3. STEP 1 — 3 COLOR-CODED GLOWING CRYSTAL PILLARS (SEQUENCE 1 -> 2 -> 3)
  // =========================================================================
  interface CrystalUnit {
    spec: CrystalSpec;
    baseY: number;
    targetPos: THREE.Vector3;
    rotator: THREE.Group;
    crystalMat: THREE.MeshStandardMaterial;
    tipMat: THREE.MeshStandardMaterial;
    wispGroup: THREE.Group;
    ringMat: THREE.MeshBasicMaterial;
    ringMesh: THREE.Mesh;
    lit: boolean;
  }

  const crystalUnits: CrystalUnit[] = [];
  for (const spec of CRYSTAL_SPECS) {
    const baseY = getTerrainHeight(spec.x, spec.z) - 0.12;
    const pillar = createCrystalPillarMesh(mats);
    pillar.group.position.set(spec.x, baseY, spec.z);

    // Tint the pillar's prism crystal & tip cleanly to its signature color
    pillar.crystalMat.color.setHex(spec.colorHex);
    pillar.crystalMat.emissive.setHex(spec.emissiveHex);
    pillar.crystalMat.emissiveIntensity = 0.55;

    let tipMat = pillar.crystalMat;
    pillar.rotator.traverse((obj) => {
      if (obj instanceof THREE.Mesh && obj.geometry instanceof THREE.ConeGeometry && obj.position.y > 0.8) {
        tipMat = new THREE.MeshStandardMaterial({
          color: spec.colorHex,
          emissive: spec.emissiveHex,
          emissiveIntensity: 0.65,
          roughness: 0.14,
          metalness: 0.25,
        });
        obj.material = tipMat;
      }
    });

    // Clear order pips embedded on the front plinth face (1, 2, or 3 glowing dots)
    const pipMat = new THREE.MeshBasicMaterial({ color: spec.colorHex });
    for (let p = 0; p < spec.order; p++) {
      const pip = new THREE.Mesh(new THREE.OctahedronGeometry(0.14, 0), pipMat);
      const offset = (p - (spec.order - 1) * 0.5) * 0.36;
      pip.position.set(offset, 1.05, 0.78);
      pillar.group.add(pip);
    }

    // Orbiting hint wisps matching the crystal's order number (1, 2, or 3 wisps)
    const wispGroup = new THREE.Group();
    wispGroup.position.set(0, 3.25, 0);
    const wispMat = new THREE.MeshBasicMaterial({
      color: spec.colorHex,
      transparent: true,
      opacity: 0.92,
    });
    for (let w = 0; w < spec.order; w++) {
      const ang = (w / spec.order) * Math.PI * 2;
      const wisp = new THREE.Mesh(new THREE.OctahedronGeometry(0.19, 0), wispMat);
      wisp.position.set(Math.cos(ang) * 0.92, 0, Math.sin(ang) * 0.92);
      wispGroup.add(wisp);
    }
    pillar.group.add(wispGroup);

    // Grounded glowing order halo ring around base
    const ringMat = new THREE.MeshBasicMaterial({
      color: spec.colorHex,
      transparent: true,
      opacity: 0.45,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const ringMesh = new THREE.Mesh(new THREE.RingGeometry(1.18, 1.48, 24), ringMat);
    ringMesh.rotation.x = -Math.PI / 2;
    ringMesh.position.y = 0.2;
    pillar.group.add(ringMesh);

    group.add(pillar.group);

    colliders?.registerCylinder({
      id: spec.colId,
      x: spec.x,
      z: spec.z,
      radius: 1.02,
      minY: baseY,
      maxY: baseY + 3.65,
      active: true,
      tag: 'c3_crystal',
    });

    crystalUnits.push({
      spec,
      baseY,
      targetPos: new THREE.Vector3(spec.x, baseY + 2.65, spec.z),
      rotator: pillar.rotator,
      crystalMat: pillar.crystalMat,
      tipMat,
      wispGroup,
      ringMat,
      ringMesh,
      lit: false,
    });
  }

  // Animated traveling sequence-guide wisp gliding 1 -> 2 -> 3 while Step 1 is unsolved
  const guideWispMat = new THREE.MeshBasicMaterial({
    color: 0x3ef1cf,
    transparent: true,
    opacity: 0.92,
  });
  const guideWisp = new THREE.Mesh(new THREE.OctahedronGeometry(0.28, 0), guideWispMat);
  guideWisp.position.copy(crystalUnits[0].targetPos);
  group.add(guideWisp);

  // Harmonic light beams connecting Crystal 1 -> Crystal 2 -> Crystal 3 -> Weight Plate
  const plateX = 66.8;
  const plateZ = 45.2;
  const plateGroundY = getTerrainHeight(plateX, plateZ) - 0.12;
  const plateCenterPos = new THREE.Vector3(plateX, plateGroundY + 0.55, plateZ);

  const beam1To2 = createHarmonicBeam(crystalUnits[0].targetPos, crystalUnits[1].targetPos, 0x7df5b8);
  const beam2To3 = createHarmonicBeam(crystalUnits[1].targetPos, crystalUnits[2].targetPos, 0xe8b5ff);
  const beam3ToPlate = createHarmonicBeam(crystalUnits[2].targetPos, plateCenterPos, 0xffd978);
  group.add(beam1To2, beam2To3, beam3ToPlate);

  // =========================================================================
  // 4. STEP 2 — FROG PRESSURE PLATE + HIGH MOSSY STONE LEDGE + LIGHT KEY
  // =========================================================================
  const plateRig = createFrogPressurePlate(mats);
  plateRig.group.position.set(plateX, plateGroundY, plateZ);
  group.add(plateRig.group);

  // Subtle dormant seal ring over plate until Step 1 unlocks it
  const plateLockRingMat = new THREE.MeshBasicMaterial({
    color: 0x62dfd0,
    transparent: true,
    opacity: 0.5,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const plateLockRing = new THREE.Mesh(new THREE.RingGeometry(1.45, 1.72, 24), plateLockRingMat);
  plateLockRing.rotation.x = -Math.PI / 2;
  plateLockRing.position.set(plateX, plateGroundY + 0.24, plateZ);
  group.add(plateLockRing);

  const platePlatform: PlatformBox = {
    id: 'c3_weight_plate',
    minX: plateX - 1.42,
    maxX: plateX + 1.42,
    minY: plateGroundY - 0.2,
    maxY: plateGroundY + 0.42,
    minZ: plateZ - 1.42,
    maxZ: plateZ + 1.42,
    kind: 'solid',
    active: true,
  };
  platforms.push(platePlatform);

  // Carved High Mossy Stone Ledge (y + 2.8m) holding the glowing İşıq Açarı (c3_shelf_key)
  const shelfX = 64.2;
  const shelfZ = 50.8;
  const shelfGroundY = getTerrainHeight(shelfX, shelfZ) - 0.12;
  const shelfHeight = 2.8;
  const shelfTopY = shelfGroundY + 0.12 + shelfHeight; // floorY + 2.8m

  const shelfGroup = new THREE.Group();
  shelfGroup.position.set(shelfX, shelfGroundY, shelfZ);

  const shelfBody = new THREE.Mesh(new THREE.BoxGeometry(3.4, shelfHeight, 3.0), mats.caveStone);
  shelfBody.position.y = shelfHeight * 0.5;
  shelfBody.castShadow = true;
  shelfBody.receiveShadow = true;
  shelfGroup.add(shelfBody);

  const shelfCornice = new THREE.Mesh(new THREE.BoxGeometry(3.7, 0.34, 3.3), mats.stone);
  shelfCornice.position.y = shelfHeight - 0.05;
  shelfCornice.castShadow = true;
  shelfCornice.receiveShadow = true;
  shelfGroup.add(shelfCornice);

  const shelfMoss = new THREE.Mesh(new THREE.BoxGeometry(3.5, 0.16, 3.1), mats.ancientMossStone);
  shelfMoss.position.y = shelfHeight + 0.14;
  shelfMoss.receiveShadow = true;
  shelfGroup.add(shelfMoss);

  const shelfRuneBand = new THREE.Mesh(new THREE.BoxGeometry(3.52, 0.22, 3.12), mats.glowMushroomCap);
  shelfRuneBand.position.y = shelfHeight * 0.62;
  shelfGroup.add(shelfRuneBand);

  group.add(shelfGroup);

  const shelfPlatform: PlatformBox = {
    id: 'c3_high_shelf',
    minX: shelfX - 1.85,
    maxX: shelfX + 1.85,
    minY: shelfGroundY - 0.3,
    maxY: shelfTopY + 0.1,
    minZ: shelfZ - 1.65,
    maxZ: shelfZ + 1.65,
    kind: 'solid',
    active: true,
  };
  platforms.push(shelfPlatform);
  colliders?.registerBox({
    id: 'c3_high_shelf',
    minX: shelfPlatform.minX,
    maxX: shelfPlatform.maxX,
    minY: shelfPlatform.minY,
    maxY: shelfPlatform.maxY,
    minZ: shelfPlatform.minZ,
    maxZ: shelfPlatform.maxZ,
    active: true,
    tag: 'c3_shelf',
  });

  // Glowing İşıq Açarı (c3_shelf_key) hovering atop the High Shelf
  const shelfKeyPos = new THREE.Vector3(shelfX, shelfTopY + 1.15, shelfZ);
  const keyGroup = new THREE.Group();
  keyGroup.position.copy(shelfKeyPos);

  const keyGoldMat = new THREE.MeshStandardMaterial({
    color: 0xffe478,
    emissive: 0xffb703,
    emissiveIntensity: 1.55,
    roughness: 0.18,
    metalness: 0.45,
  });
  const keyCyanMat = new THREE.MeshStandardMaterial({
    color: 0x5ef8e8,
    emissive: 0x1ee6d6,
    emissiveIntensity: 1.35,
    roughness: 0.15,
    metalness: 0.25,
  });

  const keyBow = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.09, 8, 18), keyGoldMat);
  keyBow.position.y = 0.34;
  keyGroup.add(keyBow);

  const keyGem = new THREE.Mesh(new THREE.OctahedronGeometry(0.24, 0), keyCyanMat);
  keyGem.position.y = 0.34;
  keyGroup.add(keyGem);

  const keyShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.72, 8), keyGoldMat);
  keyShaft.position.y = -0.26;
  keyGroup.add(keyShaft);

  const keyTooth1 = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.1, 0.09), keyGoldMat);
  keyTooth1.position.set(0.14, -0.42, 0);
  keyGroup.add(keyTooth1);

  const keyTooth2 = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.1, 0.09), keyGoldMat);
  keyTooth2.position.set(0.12, -0.58, 0);
  keyGroup.add(keyTooth2);

  const keyHaloMat = new THREE.MeshBasicMaterial({
    color: 0xfff099,
    transparent: true,
    opacity: 0.55,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const keyHalo = new THREE.Mesh(new THREE.RingGeometry(0.58, 0.74, 20), keyHaloMat);
  keyGroup.add(keyHalo);
  group.add(keyGroup);

  // 2 Raising Crystal Stepping Pads connecting Pressure Plate -> High Shelf
  interface SteppingPadUnit {
    id: string;
    x: number;
    z: number;
    lowY: number;
    highY: number;
    currentY: number;
    mesh: THREE.Group;
    crystalMat: THREE.MeshStandardMaterial;
    platform: PlatformBox;
    collider?: BoxCollider;
  }

  const stepPadSpecs: ReadonlyArray<{ id: string; x: number; z: number; riseHeight: number }> = [
    { id: 'c3_step_pad_0', x: 65.8, z: 47.4, riseHeight: 1.15 },
    { id: 'c3_step_pad_1', x: 65.0, z: 49.1, riseHeight: 2.1 },
  ];

  const stepPads: SteppingPadUnit[] = [];
  for (const ps of stepPadSpecs) {
    const padFloorY = getTerrainHeight(ps.x, ps.z);
    const lowY = padFloorY - 0.65;
    const highY = padFloorY + ps.riseHeight;

    const padGroup = new THREE.Group();
    padGroup.position.set(ps.x, lowY, ps.z);

    const padCrystalMat = new THREE.MeshStandardMaterial({
      color: 0x4df5e2,
      emissive: 0x16b8b0,
      emissiveIntensity: 0.9,
      roughness: 0.22,
      metalness: 0.18,
    });
    const padTop = new THREE.Mesh(new THREE.CylinderGeometry(1.18, 0.96, 0.42, 8), padCrystalMat);
    padTop.position.y = -0.21;
    padTop.castShadow = true;
    padTop.receiveShadow = true;
    padGroup.add(padTop);

    const padStem = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.56, 2.4, 6), mats.darkStone);
    padStem.position.y = -1.55;
    padGroup.add(padStem);
    group.add(padGroup);

    const platform: PlatformBox = {
      id: ps.id,
      minX: ps.x - 1.16,
      maxX: ps.x + 1.16,
      minY: lowY - 0.5,
      maxY: lowY,
      minZ: ps.z - 1.16,
      maxZ: ps.z + 1.16,
      kind: 'solid',
      active: false,
      mesh: padGroup,
    };
    platforms.push(platform);
    const padCollider = colliders?.registerBox({
      id: ps.id,
      minX: platform.minX,
      maxX: platform.maxX,
      minY: padFloorY - 0.3,
      maxY: lowY,
      minZ: platform.minZ,
      maxZ: platform.maxZ,
      active: false,
      tag: 'c3_pad',
    });

    stepPads.push({
      id: ps.id,
      x: ps.x,
      z: ps.z,
      lowY,
      highY,
      currentY: lowY,
      mesh: padGroup,
      crystalMat: padCrystalMat,
      platform,
      collider: padCollider,
    });
  }

  // =========================================================================
  // 5. STEP 3 — RADIANT LIGHT BRIDGE + RAISED SHRINE DAIS + ANCIENT LANTERN 3
  // =========================================================================
  const lanternLandmark = LANDMARKS.chapter3.lantern3; // (74, 47)
  const daisBaseY = getTerrainHeight(lanternLandmark.x, lanternLandmark.z) - 0.12;
  const daisHeight = 3.25;
  const daisTopY = daisBaseY + 0.12 + daisHeight; // floorY + 3.25m (requires Light Bridge!)

  const shrineGroup = new THREE.Group();
  shrineGroup.position.set(lanternLandmark.x, daisBaseY, lanternLandmark.z);

  const daisBase = new THREE.Mesh(new THREE.CylinderGeometry(2.95, 3.35, daisHeight, 8), mats.darkStone);
  daisBase.position.y = daisHeight * 0.5;
  daisBase.castShadow = true;
  daisBase.receiveShadow = true;
  shrineGroup.add(daisBase);

  const daisTopRim = new THREE.Mesh(new THREE.CylinderGeometry(3.05, 2.95, 0.28, 8), mats.stone);
  daisTopRim.position.y = daisHeight - 0.04;
  daisTopRim.receiveShadow = true;
  shrineGroup.add(daisTopRim);

  const daisRuneRing = new THREE.Mesh(
    new THREE.TorusGeometry(2.92, 0.11, 8, 24),
    mats.glowMushroomCap,
  );
  daisRuneRing.rotation.x = Math.PI / 2;
  daisRuneRing.position.y = daisHeight - 0.35;
  shrineGroup.add(daisRuneRing);

  // 4 flanking ornate stone corner steles around the back/sides of the dais (open front facing Light Bridge)
  const steleAngles = [-Math.PI * 0.35, 0.15, Math.PI * 0.45, Math.PI * 0.85];
  steleAngles.forEach((ang, idx) => {
    const sx = Math.cos(ang) * 2.55;
    const sz = Math.sin(ang) * 2.55;
    const stele = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.38, 3.2, 6), mats.stone);
    stele.position.set(sx, daisHeight + 1.5, sz);
    stele.castShadow = true;
    shrineGroup.add(stele);

    const tip = new THREE.Mesh(new THREE.OctahedronGeometry(0.24, 0), mats.crystal);
    tip.position.set(sx, daisHeight + 3.28, sz);
    shrineGroup.add(tip);

    colliders?.registerCylinder({
      id: `c3_shrine_stele_${idx}`,
      x: lanternLandmark.x + sx,
      z: lanternLandmark.z + sz,
      radius: 0.42,
      minY: daisTopY,
      maxY: daisTopY + 3.5,
      active: true,
      tag: 'c3_shrine',
    });
  });

  group.add(shrineGroup);

  const daisPlatform: PlatformBox = {
    id: 'c3_shrine_dais',
    minX: lanternLandmark.x - 2.85,
    maxX: lanternLandmark.x + 2.85,
    minY: daisBaseY - 0.4,
    maxY: daisTopY + 0.08,
    minZ: lanternLandmark.z - 2.85,
    maxZ: lanternLandmark.z + 2.85,
    kind: 'solid',
    active: true,
  };
  platforms.push(daisPlatform);
  colliders?.registerBox({
    id: 'c3_shrine_dais',
    minX: daisPlatform.minX,
    maxX: daisPlatform.maxX,
    minY: daisPlatform.minY,
    maxY: daisPlatform.maxY,
    minZ: daisPlatform.minZ,
    maxZ: daisPlatform.maxZ,
    active: true,
    tag: 'c3_shrine',
  });

  // 3rd Ancient Lantern seated cleanly atop the raised Shrine Dais
  const lanternPos = new THREE.Vector3(lanternLandmark.x, daisTopY, lanternLandmark.z);
  const lanternRig = createAncientLantern(mats);
  lanternRig.group.position.set(lanternPos.x, lanternPos.y - 0.08, lanternPos.z);
  group.add(lanternRig.group);

  colliders?.registerCylinder({
    id: 'c3_lantern_col',
    x: lanternPos.x,
    z: lanternPos.z,
    radius: 1.15,
    minY: lanternPos.y - 0.2,
    maxY: lanternPos.y + 4.8,
    active: true,
    tag: 'lantern',
  });

  // Radiant translucent cyan-gold İşıq Körpüsü (Light Bridge)
  // Connects High Shelf (64.2, 50.8, y=25.3) -> Shrine Dais (74, 47, y=25.15)
  // PLUS ascending light steps from arena floor (70.0, 43.2) up onto the Shrine Dais!
  const lightBridgeGroup = new THREE.Group();
  const bridgePlankMat = new THREE.MeshStandardMaterial({
    color: 0x62f5e6,
    emissive: 0xffcf56,
    emissiveIntensity: 0.95,
    transparent: true,
    opacity: 0.78,
    roughness: 0.16,
    metalness: 0.2,
  });
  const bridgeRailMat = new THREE.MeshBasicMaterial({
    color: 0xffe985,
    transparent: true,
    opacity: 0.85,
  });

  const bridgeStart = new THREE.Vector3(shelfX + 1.4, shelfTopY - 0.04, shelfZ - 0.6);
  const bridgeEnd = new THREE.Vector3(lanternLandmark.x - 2.2, daisTopY - 0.04, lanternLandmark.z + 0.8);
  const bridgeDir = new THREE.Vector3().subVectors(bridgeEnd, bridgeStart);
  const bridgeLen = bridgeDir.length();
  const bridgeYaw = Math.atan2(bridgeDir.x, bridgeDir.z);
  const bridgeHorizLen = Math.hypot(bridgeDir.x, bridgeDir.z) || 1;
  const bridgePitch = -Math.atan2(bridgeDir.y, bridgeHorizLen);

  const mainSpanMesh = new THREE.Mesh(new THREE.BoxGeometry(2.35, 0.22, bridgeLen + 0.8), bridgePlankMat);
  mainSpanMesh.position.copy(bridgeStart).lerp(bridgeEnd, 0.5);
  mainSpanMesh.rotation.order = 'YXZ';
  mainSpanMesh.rotation.y = bridgeYaw;
  mainSpanMesh.rotation.x = bridgePitch;
  lightBridgeGroup.add(mainSpanMesh);

  for (const side of [-1.18, 1.18]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.14, bridgeLen + 0.6), bridgeRailMat);
    rail.position.copy(bridgeStart).lerp(bridgeEnd, 0.5);
    rail.position.x += Math.cos(bridgeYaw) * side;
    rail.position.z -= Math.sin(bridgeYaw) * side;
    rail.position.y += 0.22;
    rail.rotation.order = 'YXZ';
    rail.rotation.y = bridgeYaw;
    rail.rotation.x = bridgePitch;
    lightBridgeGroup.add(rail);
  }

  // Axis-aligned walkable Light Bridge PlatformBox segments + floor light-stairs so players can walk smoothly from EITHER High Shelf OR arena floor
  const lightBridgePlatforms: PlatformBox[] = [];
  const lightBridgeColIds: string[] = [];

  const mainSegCount = 4;
  for (let i = 0; i < mainSegCount; i++) {
    const t = (i + 0.5) / mainSegCount;
    const sx = THREE.MathUtils.lerp(bridgeStart.x, bridgeEnd.x, t);
    const sy = THREE.MathUtils.lerp(bridgeStart.y, bridgeEnd.y, t);
    const sz = THREE.MathUtils.lerp(bridgeStart.z, bridgeEnd.z, t);
    const id = `c3_light_bridge_${i}`;
    const pb: PlatformBox = {
      id,
      minX: sx - 1.35,
      maxX: sx + 1.35,
      minY: sy - 0.35,
      maxY: sy + 0.14,
      minZ: sz - 1.35,
      maxZ: sz + 1.35,
      kind: 'solid',
      active: false,
    };
    platforms.push(pb);
    lightBridgePlatforms.push(pb);
    colliders?.registerBox({
      id,
      minX: pb.minX,
      maxX: pb.maxX,
      minY: pb.minY,
      maxY: pb.maxY,
      minZ: pb.minZ,
      maxZ: pb.maxZ,
      active: false,
      tag: 'c3_bridge',
    });
    lightBridgeColIds.push(id);
  }

  // Luminous floor-to-dais steps (so grabbing the key via tongue from the arena floor also yields a direct glowing bridge walk-up)
  const stairSpecs: ReadonlyArray<[number, number, number]> = [
    [69.8, 43.8, floorY + 1.0],
    [71.1, 44.9, floorY + 2.02],
    [72.4, 45.8, daisTopY - 0.12],
  ];
  stairSpecs.forEach(([sx, sz, sy], idx) => {
    const stepMesh = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.24, 1.8), bridgePlankMat);
    stepMesh.position.set(sx, sy - 0.1, sz);
    stepMesh.rotation.y = Math.PI * 0.25;
    lightBridgeGroup.add(stepMesh);

    const id = `c3_light_stair_${idx}`;
    const pb: PlatformBox = {
      id,
      minX: sx - 1.25,
      maxX: sx + 1.25,
      minY: sy - 0.35,
      maxY: sy + 0.08,
      minZ: sz - 1.25,
      maxZ: sz + 1.25,
      kind: 'solid',
      active: false,
    };
    platforms.push(pb);
    lightBridgePlatforms.push(pb);
    colliders?.registerBox({
      id,
      minX: pb.minX,
      maxX: pb.maxX,
      minY: pb.minY,
      maxY: pb.maxY,
      minZ: pb.minZ,
      maxZ: pb.maxZ,
      active: false,
      tag: 'c3_bridge',
    });
    lightBridgeColIds.push(id);
  });

  lightBridgeGroup.visible = false;
  group.add(lightBridgeGroup);

  // Glowing exit trail back toward Hub once Lantern 3 is lit
  const exitTrail = new THREE.Group();
  for (let i = 0; i < 7; i++) {
    const t = i / 6;
    const gx = THREE.MathUtils.lerp(59.0, 44.0, t);
    const gz = THREE.MathUtils.lerp(45.5, 68.0, t);
    const marker = new THREE.Mesh(new THREE.OctahedronGeometry(0.4, 0), mats.glowMushroomCap);
    marker.position.set(gx, getTerrainHeight(gx, gz) + 1.35, gz);
    exitTrail.add(marker);
  }
  exitTrail.visible = false;
  group.add(exitTrail);

  // =========================================================================
  // 6. 3 CHAPTER 3 GLOWING BUGS (CLEAN AMPHITHEATER COORDS, ZERO SHIFT HACK)
  // =========================================================================
  const bugDefs: ReadonlyArray<[string, number, number, number]> = [
    ['c3_bug_1', 62.2, getTerrainHeight(62.2, 36.8) + 2.3, 36.8],
    ['c3_bug_2', 78.6, getTerrainHeight(78.6, 37.8) + 2.1, 37.8],
    ['c3_bug_3', 70.2, getTerrainHeight(70.2, 49.8) + 2.0, 49.8],
  ];
  bugDefs.forEach(([id, bx, by, bz], idx) => {
    const mesh = createGlowingBug(mats);
    mesh.position.set(bx, by, bz);
    group.add(mesh);
    bugs.push({
      id,
      zone: 'chapter3',
      position: { x: bx, y: by, z: bz },
      collected: false,
      mesh,
      baseY: by,
      phase: idx * 1.4,
    });
  });

  scene.add(group);

  // =========================================================================
  // PUZZLE STATE MACHINE (STEP 1 -> STEP 2 -> STEP 3)
  // =========================================================================
  let sequenceStep = 0; // 0 -> waiting for c3_crys_0, 1 -> c3_crys_1, 2 -> c3_crys_2, 3 -> solved
  let wrongFlashTimer = 0;
  let step1Solved = false;
  let plateAnchored = false;
  let plateHoldTimer = 0;
  let platePressed = false;
  let step2Solved = false;
  let lightBridgeActive = false;
  let lanternLit = false;

  const setLightBridgeEnabled = (enabled: boolean) => {
    lightBridgeActive = enabled;
    lightBridgeGroup.visible = enabled;
    for (const pb of lightBridgePlatforms) {
      pb.active = enabled;
    }
    for (const cid of lightBridgeColIds) {
      colliders?.setActive(cid, enabled);
    }
  };

  const completeStep2KeyGrab = (): string => {
    step2Solved = true;
    keyGroup.visible = false;
    setLightBridgeEnabled(true);
    return 'İşıq Açarı götürüldü! İşıq Körpüsü yarandı — 3-cü Qədim Fənərə keçib yandır!';
  };

  const computeObjectiveAz = (): string => {
    if (lanternLit) {
      return 'Bölüm 3 tamamlandı — İsti Müqaviməti açıldı! Vulkan Zirvəsinə yollan.';
    }
    if (lightBridgeActive) {
      return 'Addım 3/3: İşıq Körpüsü ilə 3-cü Qədim Fənərə çıx və yandır!';
    }
    if (step1Solved) {
      return platePressed
        ? 'Addım 2/3: Qalxan büllur pillələrlə yuxarı çıx və İşıq Açarını götür!'
        : 'Addım 2/3: Qurbağa Ağırlıq Lövhəsinə bas (Shift ilə lövbərlə) və İşıq Açarını aç!';
    }
    return `Addım 1/3: Büllurları 1 (Firuzəyi) → 2 (Qızılı) → 3 (Bənövşəyi) sırası ilə dillə vur (${sequenceStep}/3).`;
  };

  const platePosition: Vec3Like = { x: plateX, y: plateGroundY + 0.42, z: plateZ };

  return {
    group,
    platforms,
    bugs,
    checkpoint,
    lanternPos,
    get lanternLit() {
      return lanternLit;
    },
    get doorOpened() {
      return lightBridgeActive;
    },
    get step1Solved() {
      return step1Solved;
    },
    get step2Solved() {
      return step2Solved;
    },
    get platePressed() {
      return platePressed;
    },
    get plateAnchored() {
      return plateAnchored;
    },
    platePosition,
    shelfKeyPos: { x: shelfKeyPos.x, y: shelfKeyPos.y, z: shelfKeyPos.z },
    get rewardUnlocked() {
      return lanternLit;
    },
    get activeObjectiveAz() {
      return computeObjectiveAz();
    },
    setAnchored: (anchored: boolean) => {
      plateAnchored = anchored && step1Solved;
    },
    getTongueCandidates: () => {
      const list: TongueCandidate[] = [];
      if (!step1Solved) {
        for (const u of crystalUnits) {
          list.push({
            id: u.spec.id,
            kind: 'crystal_pillar',
            position: u.targetPos,
            labelAz: `${u.spec.order}-ci ${u.spec.nameAz} · Vur`,
            active: true,
            range: 15,
          });
        }
      }
      if (step1Solved && !step2Solved) {
        list.push({
          id: 'c3_shelf_key',
          kind: 'crystal_pillar',
          position: shelfKeyPos,
          labelAz: platePressed
            ? 'İşıq Açarı · Götür'
            : 'İşıq Açarı (Əvvəlcə Ağırlıq Lövhəsinə bas)',
          active: true,
          range: platePressed ? 11.5 : 7.5,
        });
      }
      if (lightBridgeActive && !lanternLit) {
        list.push({
          id: 'c3_lantern',
          kind: 'lantern',
          position: { x: lanternPos.x, y: lanternPos.y + 2.8, z: lanternPos.z },
          labelAz: '3-cü Qədim Fənər · Yandır',
          active: true,
          range: 10,
        });
      }
      return list;
    },
    handleTongueAction: (id: string) => {
      if (id === 'c3_shelf_key') {
        if (step2Solved) return null;
        if (!step1Solved) {
          return 'Əvvəlcə 3 bülluru 1 → 2 → 3 sırası ilə səsləndir!';
        }
        if (!platePressed) {
          return 'Qurbağa Ağırlıq Lövhəsinə basıb (Shift) pillələri qaldır, sonra İşıq Açarını götür!';
        }
        return completeStep2KeyGrab();
      }

      const idx = crystalUnits.findIndex((u) => u.spec.id === id);
      if (idx === -1 || step1Solved) return null;

      if (idx === sequenceStep) {
        crystalUnits[idx].lit = true;
        sequenceStep += 1;

        if (sequenceStep === 1) {
          return '1/3 Firuzəyi büllur səsləndi (Do)! İndi 2-ci Qızılı büllura vur!';
        }
        if (sequenceStep === 2) {
          return '2/3 Qızılı büllur ahəngə qoşuldu (Mi)! İndi 3-cü Bənövşəyi büllura vur!';
        }
        // sequenceStep === 3 -> Step 1 Complete!
        step1Solved = true;
        return '3/3 Büllur ahəngi tamamlandı (Sol)! Qurbağa Ağırlıq Lövhəsi oyandı — üstündə durub lövbərlə (Shift)!';
      }

      // Wrong order -> flash red and cleanly reset Step 1
      wrongFlashTimer = 0.75;
      sequenceStep = 0;
      for (const u of crystalUnits) {
        u.lit = false;
      }
      return 'Səhv ardıcıllıq! Büllurları 1 (Firuzəyi) → 2 (Qızılı) → 3 (Bənövşəyi) sırası ilə vur!';
    },
    igniteLantern: () => {
      if (lanternLit) return false;
      if (!lightBridgeActive) {
        // Ensure bridge is visible if ignited programmatically via save restore
        step1Solved = true;
        step2Solved = true;
        keyGroup.visible = false;
        setLightBridgeEnabled(true);
      }
      lanternLit = true;
      lanternRig.setLit(true);
      exitTrail.visible = true;
      return true;
    },
    forceOpenDoor: () => {
      sequenceStep = 3;
      step1Solved = true;
      for (const u of crystalUnits) {
        u.lit = true;
      }
      plateAnchored = true;
      platePressed = true;
      step2Solved = true;
      keyGroup.visible = false;
      setLightBridgeEnabled(true);
      plateRig.setPressed(true);
      for (const pad of stepPads) {
        pad.currentY = pad.highY;
        pad.mesh.position.y = pad.highY;
        pad.platform.active = true;
        pad.platform.minY = pad.highY - 0.5;
        pad.platform.maxY = pad.highY;
        if (pad.collider) pad.collider.maxY = pad.highY;
        colliders?.setActive(pad.id, true);
      }
    },
    update: (dt, elapsed, _crabBlocking = false, playerPos, isAnchoredOrSplit = false) => {
      const clampedDt = Math.min(Math.max(dt, 0), 0.05);

      if (wrongFlashTimer > 0) {
        wrongFlashTimer = Math.max(0, wrongFlashTimer - clampedDt);
      }

      // Update 3 color-coded crystal pillars + orbiting order wisps
      for (let i = 0; i < crystalUnits.length; i++) {
        const u = crystalUnits[i];
        const isNext = !step1Solved && i === sequenceStep;
        u.rotator.rotation.y = elapsed * (u.lit ? 1.55 : isNext ? 0.95 : 0.35) + i * 0.9;
        u.wispGroup.rotation.y = elapsed * (u.lit ? 2.6 : 1.35) + i * 1.1;
        u.wispGroup.position.y = 3.22 + Math.sin(elapsed * 2.8 + i) * 0.14;

        if (wrongFlashTimer > 0) {
          const flash = Math.sin(elapsed * 32) * 0.5 + 0.5;
          u.crystalMat.color.setHex(0xff4d4d);
          u.crystalMat.emissive.setHex(0xff1e1e);
          u.crystalMat.emissiveIntensity = 1.2 + flash * 1.1;
          u.tipMat.color.setHex(0xff4d4d);
          u.tipMat.emissive.setHex(0xff1e1e);
          u.tipMat.emissiveIntensity = 1.2 + flash * 1.1;
          u.ringMat.color.setHex(0xff4d4d);
          u.ringMat.opacity = 0.85;
        } else {
          u.crystalMat.color.setHex(u.spec.colorHex);
          u.crystalMat.emissive.setHex(u.spec.emissiveHex);
          u.tipMat.color.setHex(u.spec.colorHex);
          u.tipMat.emissive.setHex(u.spec.emissiveHex);
          u.ringMat.color.setHex(u.spec.colorHex);

          if (u.lit) {
            const pulse = Math.sin(elapsed * 4.2 + i) * 0.22;
            u.crystalMat.emissiveIntensity = 1.65 + pulse;
            u.tipMat.emissiveIntensity = 1.85 + pulse;
            u.ringMat.opacity = 0.82;
            u.ringMesh.scale.setScalar(1.06 + Math.sin(elapsed * 3.5 + i) * 0.04);
          } else if (isNext) {
            const hintPulse = Math.sin(elapsed * 5.2) * 0.35 + 0.65;
            u.crystalMat.emissiveIntensity = 0.72 + hintPulse * 0.55;
            u.tipMat.emissiveIntensity = 0.82 + hintPulse * 0.55;
            u.ringMat.opacity = 0.45 + hintPulse * 0.4;
            u.ringMesh.scale.setScalar(1.0 + Math.sin(elapsed * 5.2) * 0.08);
          } else {
            u.crystalMat.emissiveIntensity = 0.28;
            u.tipMat.emissiveIntensity = 0.34;
            u.ringMat.opacity = 0.22;
            u.ringMesh.scale.setScalar(0.96);
          }
        }
      }

      // Traveling hint wisp gliding 1 -> 2 -> 3 while Step 1 is unsolved
      guideWisp.visible = !step1Solved && wrongFlashTimer <= 0;
      if (guideWisp.visible) {
        const cycle = (elapsed * 0.34) % 1;
        if (cycle < 0.5) {
          const t = cycle / 0.5;
          guideWisp.position.lerpVectors(crystalUnits[0].targetPos, crystalUnits[1].targetPos, t);
          guideWisp.position.y += Math.sin(t * Math.PI) * 1.45;
          guideWispMat.color.setHex(t < 0.5 ? 0x3ef1cf : 0xffd166);
        } else {
          const t = (cycle - 0.5) / 0.5;
          guideWisp.position.lerpVectors(crystalUnits[1].targetPos, crystalUnits[2].targetPos, t);
          guideWisp.position.y += Math.sin(t * Math.PI) * 1.45;
          guideWispMat.color.setHex(t < 0.5 ? 0xffd166 : 0xb97aff);
        }
        guideWisp.rotation.y = elapsed * 4;
      }

      // Harmonic beams visibility
      beam1To2.visible = sequenceStep >= 2 || step1Solved;
      beam2To3.visible = sequenceStep >= 3 || step1Solved;
      beam3ToPlate.visible = step1Solved;

      // Step 2: Frog Pressure Plate & Stepping Pads
      plateLockRing.visible = step1Solved && !step2Solved;
      if (plateLockRing.visible) {
        plateLockRingMat.color.setHex(platePressed ? 0xffe478 : 0x3ef1cf);
        plateLockRingMat.opacity = platePressed ? 0.82 : 0.45 + Math.sin(elapsed * 4.5) * 0.25;
        plateLockRing.scale.setScalar(1 + Math.sin(elapsed * 3.5) * 0.05);
      }

      if (step1Solved) {
        let playerOnPlate = false;
        if (playerPos) {
          const dPlate = Math.hypot(playerPos.x - plateX, playerPos.z - plateZ);
          playerOnPlate = dPlate < 1.85 && Math.abs(playerPos.y - plateGroundY) < 1.4;
          if (playerOnPlate) {
            plateHoldTimer = PLATE_HOLD_DURATION;
            if (isAnchoredOrSplit) {
              plateAnchored = true;
            }
          }
        }
        if (plateHoldTimer > 0 && !playerOnPlate && !plateAnchored && !step2Solved) {
          plateHoldTimer = Math.max(0, plateHoldTimer - clampedDt);
        }
        platePressed = plateAnchored || plateHoldTimer > 0 || step2Solved;
      } else {
        platePressed = false;
      }

      plateRig.setPressed(platePressed, clampedDt);

      // Animate stepping crystal pads rising smoothly when plate is pressed
      for (let i = 0; i < stepPads.length; i++) {
        const pad = stepPads[i];
        const targetY = platePressed ? pad.highY : pad.lowY;
        pad.currentY = THREE.MathUtils.damp(pad.currentY, targetY, 6.5, clampedDt);
        pad.mesh.position.y = pad.currentY;

        const isRaised = pad.currentY > pad.lowY + 0.45;
        pad.platform.active = isRaised;
        pad.platform.minY = pad.currentY - 0.5;
        pad.platform.maxY = pad.currentY;
        if (pad.collider) pad.collider.maxY = pad.currentY;
        colliders?.setActive(pad.id, isRaised);
        pad.crystalMat.emissiveIntensity = platePressed
          ? 1.15 + Math.sin(elapsed * 4 + i) * 0.2
          : 0.25;
      }

      // Animate İşıq Açarı (c3_shelf_key) + auto-collect when player climbs onto High Shelf
      if (!step2Solved) {
        keyGroup.visible = true;
        keyGroup.position.y = shelfKeyPos.y + Math.sin(elapsed * 3.1) * 0.16;
        keyGroup.rotation.y = elapsed * 1.9;
        keyHalo.rotation.z = -elapsed * 1.6;
        keyGoldMat.emissiveIntensity = platePressed ? 1.85 + Math.sin(elapsed * 5) * 0.25 : 0.75;
        keyHaloMat.opacity = platePressed ? 0.72 : 0.28;

        if (playerPos && platePressed) {
          const dKey = Math.hypot(
            playerPos.x - shelfKeyPos.x,
            playerPos.y + 1.0 - shelfKeyPos.y,
            playerPos.z - shelfKeyPos.z,
          );
          if (dKey < 2.25) {
            completeStep2KeyGrab();
          }
        }
      }

      // Step 3: Radiant Light Bridge shimmer & Ancient Lantern 3 update
      if (lightBridgeActive) {
        bridgePlankMat.emissiveIntensity = 0.85 + Math.sin(elapsed * 3.6) * 0.22;
        bridgePlankMat.opacity = 0.74 + Math.sin(elapsed * 2.8) * 0.08;
      }

      lanternRig.update(elapsed, lanternLit);
    },
    reset: () => {
      sequenceStep = 0;
      wrongFlashTimer = 0;
      step1Solved = false;
      plateAnchored = false;
      plateHoldTimer = 0;
      platePressed = false;
      step2Solved = false;
      lanternLit = false;

      for (const u of crystalUnits) {
        u.lit = false;
        u.crystalMat.color.setHex(u.spec.colorHex);
        u.crystalMat.emissive.setHex(u.spec.emissiveHex);
        u.crystalMat.emissiveIntensity = 0.55;
        u.tipMat.color.setHex(u.spec.colorHex);
        u.tipMat.emissive.setHex(u.spec.emissiveHex);
        u.tipMat.emissiveIntensity = 0.65;
        u.ringMat.color.setHex(u.spec.colorHex);
        u.ringMat.opacity = 0.45;
        u.ringMesh.scale.setScalar(1);
      }
      beam1To2.visible = false;
      beam2To3.visible = false;
      beam3ToPlate.visible = false;
      guideWisp.visible = true;

      plateRig.setPressed(false);
      for (const pad of stepPads) {
        pad.currentY = pad.lowY;
        pad.mesh.position.y = pad.lowY;
        pad.platform.active = false;
        pad.platform.minY = pad.lowY - 0.5;
        pad.platform.maxY = pad.lowY;
        if (pad.collider) pad.collider.maxY = pad.lowY;
        colliders?.setActive(pad.id, false);
      }

      keyGroup.visible = true;
      setLightBridgeEnabled(false);
      lanternRig.setLit(false);
      exitTrail.visible = false;
    },
  };
}
