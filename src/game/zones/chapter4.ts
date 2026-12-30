import * as THREE from 'three';
import type { ColliderRegistry } from '../collision';
import type { MaterialLibrary } from '../materials';
import {
  createCheckpointStone,
  createGlowingBug,
  createLavaRuneBlock,
  createSummitFrogTotemBeacon,
} from '../props';
import {
  LAVA_COOL_DURATION,
  countLitLanterns,
  isLavaStoneSafe,
  tickLavaCoolTimer,
} from '../rules';
import { CHECKPOINT_COORDS, LANDMARKS, WATER_POOLS, getTerrainHeight } from '../terrain';
import type { BugCollectible, CheckpointData, PlatformBox, TongueCandidate, Vec3Like } from '../types';

export interface SteamVentState {
  id: string;
  x: number;
  y: number;
  z: number;
  phase: 'calm' | 'warning' | 'erupting';
  erupting: boolean;
}

export interface Chapter4Controller {
  group: THREE.Group;
  platforms: PlatformBox[];
  bugs: BugCollectible[];
  checkpoint: CheckpointData;
  sealGatePos: Vec3Like;
  readonly finalBeaconLit: boolean;
  readonly sealUnlocked: boolean;
  readonly waterCoolTimer: number;
  readonly isPlayerCooled: boolean;
  readonly activeObjectiveAz: string;
  getLavaCoolRemaining: () => number;
  getWaterCoolRemaining: () => number;
  getSteamVentStates: () => ReadonlyArray<SteamVentState>;
  isVentErupting: (playerPos: Vec3Like) => boolean;
  coolInColdPool: () => string;
  consumeHint: () => string | null;
  getTongueCandidates: () => TongueCandidate[];
  handleTongueAction: (
    id: string,
    litLanternCount?: number,
  ) => { message: string | null; victoryTriggered?: boolean };
  tryIgniteFinalBeacon: (
    litLanternCount: number,
  ) => { message: string | null; victoryTriggered: boolean };
  spawnEmberBoulder: (origin: Vec3Like) => void;
  forceIgniteFinalBeacon: (litLanternCount?: number) => void;
  forceOpenSeal: (litLanternCount?: number) => void;
  update: (
    dt: number,
    elapsed: number,
    sealOpen: boolean,
    sealUnlockProgress?: number,
    lanternsLit?: readonly [boolean, boolean, boolean],
    playerPos?: Vec3Like,
  ) => void;
  reset: () => void;
}

const WATER_COOL_DURATION = 16.0;
const VENT_CYCLE_SEC = 4.8;
const VENT_WARN_START = 2.2;
const VENT_ERUPT_START = 3.3;
const VENT_HAZARD_RADIUS = 2.55;
const VENT_HAZARD_HEIGHT = 6.4;

const COLD_POOL_HINT_AZ =
  'Soyuq su qülləni sərinlətdi! İndi lava yolunu keç və Zirvə Mayakını yandır!';

export function buildChapter4Zone(
  scene: THREE.Scene,
  mats: MaterialLibrary,
  colliders?: ColliderRegistry,
): Chapter4Controller {
  const group = new THREE.Group();
  const platforms: PlatformBox[] = [];
  const bugs: BugCollectible[] = [];

  // =========================================================================
  // 1. HARD 3-RUNE OBSIDIAN SEAL GATE AT LANDMARKS.chapter4.redBridgeStart
  // =========================================================================
  const bridgeStart = LANDMARKS.chapter4.redBridgeStart; // (0, ~12.2, 48)
  const bridgeGroundY = getTerrainHeight(bridgeStart.x, bridgeStart.z) - 0.12;
  const portalGroup = new THREE.Group();

  // Stepped red-stone causeway seated flush on the level (0, 48) entry plaza
  const causeway = new THREE.Mesh(new THREE.BoxGeometry(6.0, 0.72, 7.6), mats.redBridgeStone);
  causeway.position.set(bridgeStart.x, bridgeGroundY + 0.18, bridgeStart.z - 0.8);
  causeway.castShadow = true;
  causeway.receiveShadow = true;
  portalGroup.add(causeway);

  // Side parapet curbs & flanking obsidian gateway towers
  for (const side of [-1, 1]) {
    const curbX = bridgeStart.x + side * 3.1;
    const curb = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.9, 7.6), mats.volcanoRock);
    curb.position.set(curbX, bridgeGroundY + 0.56, bridgeStart.z - 0.8);
    curb.castShadow = true;
    curb.receiveShadow = true;
    portalGroup.add(curb);

    colliders?.registerBox({
      id: side < 0 ? 'c4_curb_l' : 'c4_curb_r',
      minX: curbX - 0.34,
      maxX: curbX + 0.34,
      minY: bridgeGroundY,
      maxY: bridgeGroundY + 1.05,
      minZ: bridgeStart.z - 4.6,
      maxZ: bridgeStart.z + 3.0,
      active: true,
      tag: 'c4_gate',
    });

    const towerX = bridgeStart.x + side * 5.2;
    const towerGroundY = getTerrainHeight(towerX, bridgeStart.z) - 0.12;
    const tower = new THREE.Mesh(new THREE.CylinderGeometry(0.78, 1.08, 6.8, 7), mats.volcanoRock);
    tower.position.set(towerX, towerGroundY + 3.3, bridgeStart.z);
    tower.castShadow = true;
    tower.receiveShadow = true;
    portalGroup.add(tower);

    const cap = new THREE.Mesh(new THREE.CylinderGeometry(1.12, 0.84, 0.55, 7), mats.redBridgeStone);
    cap.position.set(towerX, towerGroundY + 6.8, bridgeStart.z);
    portalGroup.add(cap);

    const brazier = new THREE.Mesh(new THREE.OctahedronGeometry(0.46, 0), mats.lava);
    brazier.position.set(towerX, towerGroundY + 7.45, bridgeStart.z);
    portalGroup.add(brazier);

    colliders?.registerCylinder({
      id: side < 0 ? 'c4_gate_tower_l' : 'c4_gate_tower_r',
      x: towerX,
      z: bridgeStart.z,
      radius: 1.15,
      minY: towerGroundY - 0.3,
      maxY: towerGroundY + 7.4,
      active: true,
      tag: 'c4_gate',
    });
  }

  // Carved overarching gateway lintel
  const portalLintel = new THREE.Mesh(new THREE.BoxGeometry(11.6, 1.05, 1.75), mats.volcanoRock);
  portalLintel.position.set(bridgeStart.x, bridgeGroundY + 6.75, bridgeStart.z);
  portalLintel.castShadow = true;
  portalGroup.add(portalLintel);
  group.add(portalGroup);

  // Heavy Obsidian 3-Runalı Möhür Qapısı (ONLY lowers when litLanterns >= 3)
  const sealClosedY = bridgeGroundY + 3.12;
  const sealOpenY = bridgeGroundY - 4.3;
  const sealGate = new THREE.Group();
  sealGate.position.set(bridgeStart.x, sealClosedY, bridgeStart.z);

  const sealDarkBasalt = new THREE.MeshStandardMaterial({ color: 0x3b3136, roughness: 0.88 });
  const sealCrimsonRelief = new THREE.MeshStandardMaterial({ color: 0x7c3b34, roughness: 0.82 });

  const sealSlab = new THREE.Mesh(new THREE.BoxGeometry(9.2, 6.2, 1.2), sealDarkBasalt);
  sealSlab.castShadow = true;
  sealSlab.receiveShadow = true;
  sealGate.add(sealSlab);

  for (const px of [-2.4, 0, 2.4]) {
    const panel = new THREE.Mesh(new THREE.BoxGeometry(2.0, 4.4, 0.24), sealCrimsonRelief);
    panel.position.set(px, 0.1, 0.56);
    sealGate.add(panel);
  }
  for (const by of [-2.2, 2.4]) {
    const band = new THREE.Mesh(new THREE.BoxGeometry(9.35, 0.52, 1.42), mats.volcanoRock);
    band.position.set(0, by, 0);
    sealGate.add(band);
  }

  const runeCoreMats: THREE.MeshStandardMaterial[] = [];
  const runeCoreMeshes: THREE.Mesh[] = [];
  for (const rx of [-2.4, 0, 2.4]) {
    const runeFrame = new THREE.Mesh(new THREE.CylinderGeometry(0.64, 0.64, 0.26, 6), mats.volcanoRock);
    runeFrame.rotation.x = Math.PI / 2;
    runeFrame.position.set(rx, 0.4, 0.68);
    sealGate.add(runeFrame);

    const runeCoreMat = new THREE.MeshStandardMaterial({
      color: 0x5d442b,
      emissive: 0x261708,
      emissiveIntensity: 0.14,
      roughness: 0.48,
      metalness: 0.35,
    });
    runeCoreMats.push(runeCoreMat);

    const runeCore = new THREE.Mesh(new THREE.OctahedronGeometry(0.35, 0), runeCoreMat);
    runeCore.position.set(rx, 0.4, 0.78);
    sealGate.add(runeCore);
    runeCoreMeshes.push(runeCore);
  }
  group.add(sealGate);

  const sealPlatform: PlatformBox = {
    id: 'c4_red_seal',
    minX: bridgeStart.x - 5.6,
    maxX: bridgeStart.x + 5.6,
    minY: bridgeGroundY - 1.0,
    maxY: bridgeGroundY + 6.4,
    minZ: bridgeStart.z - 0.9,
    maxZ: bridgeStart.z + 0.9,
    kind: 'solid',
    active: true,
  };
  platforms.push(sealPlatform);
  colliders?.registerBox({
    id: 'c4_red_seal',
    minX: sealPlatform.minX,
    maxX: sealPlatform.maxX,
    minY: sealPlatform.minY,
    maxY: sealPlatform.maxY,
    minZ: sealPlatform.minZ,
    maxZ: sealPlatform.maxZ,
    active: true,
    tag: 'c4_seal',
  });

  // Checkpoint stone seated cleanly on the level Red Bridge plaza south of the Seal Gate
  const cpCoord = CHECKPOINT_COORDS.find((c) => c.id === 'cp_ch4') ?? { x: -4.2, z: 51.2 };
  const cpGroundY = getTerrainHeight(cpCoord.x, cpCoord.z) - 0.12;
  const cpStone = createCheckpointStone(mats);
  cpStone.group.position.set(cpCoord.x, cpGroundY, cpCoord.z);
  group.add(cpStone.group);

  colliders?.registerCylinder({
    id: 'c4_checkpoint_stone',
    x: cpCoord.x,
    z: cpCoord.z,
    radius: 0.95,
    minY: cpGroundY,
    maxY: cpGroundY + 2.5,
    active: true,
    tag: 'checkpoint',
  });

  const checkpoint: CheckpointData = {
    id: 'cp_ch4',
    zone: 'chapter4',
    position: { x: 0, y: getTerrainHeight(0, cpCoord.z) + 0.25, z: cpCoord.z },
    activated: false,
    mesh: cpStone.group,
    gemMat: cpStone.gemMat,
  };

  // =========================================================================
  // 2. STEP 1 — 3 BASALT TERRACES: LAVA RUNE BLOCKS + TIMED STEAM VENTS
  // =========================================================================
  interface LavaSwitchUnit {
    id: string;
    switchPos: THREE.Vector3;
    switchMesh: THREE.Mesh;
    coreMat: THREE.MeshStandardMaterial;
    runeMat: THREE.MeshStandardMaterial;
    platform: PlatformBox;
    coolTimer: number;
  }

  const lavaUnits: LavaSwitchUnit[] = [];
  const terraceSpecs: ReadonlyArray<{
    swId: string;
    ventId: string;
    z: number;
    sx: number;
    vx: number;
    ventPhaseOffset: number;
  }> = [
    { swId: 'c4_sw_0', ventId: 'c4_vent_0', z: 35.5, sx: -6.4, vx: 4.5, ventPhaseOffset: 0.0 },
    { swId: 'c4_sw_1', ventId: 'c4_vent_1', z: 25.5, sx: 6.4, vx: -4.5, ventPhaseOffset: 1.6 },
    { swId: 'c4_sw_2', ventId: 'c4_vent_2', z: 15.5, sx: -6.4, vx: 4.5, ventPhaseOffset: 3.2 },
  ];

  interface SteamVentUnit {
    id: string;
    x: number;
    baseY: number;
    z: number;
    phaseOffset: number;
    phase: 'calm' | 'warning' | 'erupting';
    erupting: boolean;
    crackMat: THREE.MeshStandardMaterial;
    columnGroup: THREE.Group;
    columnMat: THREE.MeshBasicMaterial;
    puffs: THREE.Mesh[];
    warnRing: THREE.Mesh;
    warnRingMat: THREE.MeshBasicMaterial;
  }

  const steamVents: SteamVentUnit[] = [];

  for (let i = 0; i < terraceSpecs.length; i++) {
    const spec = terraceSpecs[i];
    const platY = getTerrainHeight(0, spec.z);

    // Basalt curb bed seating each lava rune stone cleanly into its level volcanic terrace
    const basaltBed = new THREE.Mesh(new THREE.BoxGeometry(7.2, 0.96, 5.8), mats.volcanoRock);
    basaltBed.position.set(0, platY - 0.28, spec.z);
    basaltBed.receiveShadow = true;
    basaltBed.castShadow = true;
    group.add(basaltBed);

    const lavaRig = createLavaRuneBlock(6.2, 0.86, 4.9);
    lavaRig.group.position.set(0, platY + 0.14, spec.z);
    group.add(lavaRig.group);

    const platform: PlatformBox = {
      id: `lava_plat_${spec.swId}`,
      minX: -3.25,
      maxX: 3.25,
      minY: platY - 1.0,
      maxY: platY + 0.6,
      minZ: spec.z - 2.5,
      maxZ: spec.z + 2.5,
      kind: 'lava_stone',
      active: true,
      coolTimer: 0,
    };
    platforms.push(platform);

    // Cooling Switch Pillar grounded cleanly on terrace flank
    const swBaseY = getTerrainHeight(spec.sx, spec.z) - 0.12;
    const swFooting = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 1.15, 0.65, 7), mats.volcanoRock);
    swFooting.position.set(spec.sx, swBaseY + 0.3, spec.z);
    group.add(swFooting);

    const swPost = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.68, 3.5, 6), mats.volcanoRock);
    swPost.position.set(spec.sx, swBaseY + 1.9, spec.z);
    swPost.castShadow = true;
    group.add(swPost);

    const swMat = new THREE.MeshStandardMaterial({
      color: 0x5ce2e6,
      emissive: 0x1ca3b8,
      emissiveIntensity: 1.15,
      roughness: 0.22,
    });
    const switchMesh = new THREE.Mesh(new THREE.OctahedronGeometry(0.72, 0), swMat);
    switchMesh.position.set(spec.sx, swBaseY + 4.1, spec.z);
    group.add(switchMesh);

    colliders?.registerCylinder({
      id: `c4_sw_post_${i}`,
      x: spec.sx,
      z: spec.z,
      radius: 0.92,
      minY: swBaseY,
      maxY: swBaseY + 3.8,
      active: true,
      tag: 'c4_switch',
    });

    lavaUnits.push({
      id: spec.swId,
      switchPos: switchMesh.position.clone(),
      switchMesh,
      coreMat: lavaRig.coreMat,
      runeMat: lavaRig.runeMat,
      platform,
      coolTimer: 0,
    });

    // Timed Erupting Steam Vent (Buxar Dəliyi) on opposing terrace flank
    const ventBaseY = getTerrainHeight(spec.vx, spec.z) - 0.12;
    const ventGroup = new THREE.Group();
    ventGroup.position.set(spec.vx, ventBaseY, spec.z);

    const ventMound = new THREE.Mesh(new THREE.CylinderGeometry(0.88, 1.35, 1.18, 8), mats.volcanoRock);
    ventMound.position.y = 0.54;
    ventMound.castShadow = true;
    ventMound.receiveShadow = true;
    ventGroup.add(ventMound);

    const ventRim = new THREE.Mesh(new THREE.TorusGeometry(0.82, 0.18, 6, 12), mats.volcanoRock);
    ventRim.rotation.x = Math.PI / 2;
    ventRim.position.y = 1.1;
    ventGroup.add(ventRim);

    const crackMat = new THREE.MeshStandardMaterial({
      color: 0xff8c42,
      emissive: 0xff4500,
      emissiveIntensity: 0.5,
      roughness: 0.4,
    });
    const ventThroat = new THREE.Mesh(new THREE.CircleGeometry(0.76, 12), crackMat);
    ventThroat.rotation.x = -Math.PI / 2;
    ventThroat.position.y = 1.06;
    ventGroup.add(ventThroat);

    // 4 glowing warning cracks radiating around chimney sides
    for (let c = 0; c < 4; c++) {
      const ca = (c / 4) * Math.PI * 2 + 0.4;
      const crack = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.85, 0.16), crackMat);
      crack.position.set(Math.cos(ca) * 1.02, 0.56, Math.sin(ca) * 1.02);
      crack.rotation.y = -ca;
      crack.rotation.z = 0.25;
      ventGroup.add(crack);
    }

    // Grounded hazard warning ring around steam vent perimeter
    const warnRingMat = new THREE.MeshBasicMaterial({
      color: 0xff8c38,
      transparent: true,
      opacity: 0.22,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const warnRing = new THREE.Mesh(new THREE.RingGeometry(1.45, 2.45, 20), warnRingMat);
    warnRing.rotation.x = -Math.PI / 2;
    warnRing.position.y = 0.2;
    ventGroup.add(warnRing);

    // Rising pressurized steam column & puffs (visible on warning/eruption)
    const columnGroup = new THREE.Group();
    columnGroup.position.y = 1.1;
    const columnMat = new THREE.MeshBasicMaterial({
      color: 0xf0f8ff,
      transparent: true,
      opacity: 0.58,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const columnCore = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.68, 5.4, 10, 1, true), columnMat);
    columnCore.position.y = 2.7;
    columnGroup.add(columnCore);

    const puffs: THREE.Mesh[] = [];
    const puffMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    });
    for (let p = 0; p < 4; p++) {
      const puff = new THREE.Mesh(new THREE.IcosahedronGeometry(0.65, 1), puffMat);
      puff.position.y = 0.8 + p * 1.35;
      columnGroup.add(puff);
      puffs.push(puff);
    }
    columnGroup.visible = false;
    ventGroup.add(columnGroup);
    group.add(ventGroup);

    colliders?.registerCylinder({
      id: spec.ventId,
      x: spec.vx,
      z: spec.z,
      radius: 1.08,
      minY: ventBaseY,
      maxY: ventBaseY + 1.25,
      active: true,
      tag: 'c4_vent',
    });

    steamVents.push({
      id: spec.ventId,
      x: spec.vx,
      baseY: ventBaseY,
      z: spec.z,
      phaseOffset: spec.ventPhaseOffset,
      phase: 'calm',
      erupting: false,
      crackMat,
      columnGroup,
      columnMat,
      puffs,
      warnRing,
      warnRingMat,
    });
  }

  // =========================================================================
  // 3. STEP 2 — 46-48M COLD WATER BASIN + UPPER LAVA CAUSEWAY + STEAM UPDRAFT
  // =========================================================================
  const poolSpec = WATER_POOLS.find((w) => w.id === 'volcano_cold_pool');
  const poolPos = LANDMARKS.chapter4.coldWaterPool;
  const poolSurfaceY = poolSpec ? poolSpec.surfaceY : poolPos.y;
  const beaconPos = LANDMARKS.chapter4.finalBeacon;
  const beaconBaseY = getTerrainHeight(beaconPos.x, beaconPos.z) - 0.12;
  const steamTopY = beaconBaseY + 5.2;
  const steamHeight = Math.max(14.5, steamTopY - poolSurfaceY);

  // Inner carved stone rim & crisp turquoise basin disc (hugs island.ts outer ring without Z-fighting)
  const poolRim = new THREE.Mesh(new THREE.TorusGeometry(3.55, 0.44, 8, 20), mats.stone);
  poolRim.rotation.x = Math.PI / 2;
  poolRim.position.set(poolPos.x, poolSurfaceY + 0.06, poolPos.z);
  group.add(poolRim);

  const poolWater = new THREE.Mesh(new THREE.CircleGeometry(3.42, 20), mats.coldPool);
  poolWater.rotation.x = -Math.PI / 2;
  poolWater.position.set(poolPos.x, poolSurfaceY + 0.02, poolPos.z);
  group.add(poolWater);

  // Refreshing cyan cooling aura & rising water mist droplets above the Cold Water Basin
  const coolMistRingMat = new THREE.MeshBasicMaterial({
    color: 0x62f8ff,
    transparent: true,
    opacity: 0.48,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const coolMistRing = new THREE.Mesh(new THREE.RingGeometry(2.6, 3.35, 24), coolMistRingMat);
  coolMistRing.rotation.x = -Math.PI / 2;
  coolMistRing.position.set(poolPos.x, poolSurfaceY + 0.12, poolPos.z);
  group.add(coolMistRing);

  const coolDroplets: THREE.Mesh[] = [];
  const dropletMat = new THREE.MeshBasicMaterial({
    color: 0xb6fbff,
    transparent: true,
    opacity: 0.78,
    depthWrite: false,
  });
  for (let d = 0; d < 8; d++) {
    const drop = new THREE.Mesh(new THREE.OctahedronGeometry(0.18, 0), dropletMat);
    const a = (d / 8) * Math.PI * 2;
    drop.position.set(poolPos.x + Math.cos(a) * 2.2, poolSurfaceY + 0.6, poolPos.z + Math.sin(a) * 2.2);
    group.add(drop);
    coolDroplets.push(drop);
  }

  // Gentle Steam Updraft column lifting from the Cold Water Basin straight up to the 60.5m Summit
  const steamMat = new THREE.MeshBasicMaterial({
    color: 0xdff9ff,
    transparent: true,
    opacity: 0.36,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const steamMesh = new THREE.Mesh(new THREE.CylinderGeometry(2.75, 3.35, steamHeight, 14, 1, true), steamMat);
  steamMesh.position.set(poolPos.x, poolSurfaceY + steamHeight * 0.5, poolPos.z);
  steamMesh.visible = false;
  group.add(steamMesh);

  const steamPlatform: PlatformBox = {
    id: 'c4_steam_updraft',
    minX: poolPos.x - 3.7,
    maxX: poolPos.x + 3.7,
    minY: poolSurfaceY - 0.5,
    maxY: steamTopY,
    minZ: poolPos.z - 3.7,
    maxZ: poolPos.z + 3.7,
    kind: 'steam_updraft',
    active: false,
  };
  platforms.push(steamPlatform);

  // Upper Volcanic Lava Causeway (z = -5.8 .. -11.4): molten until cooled by Cold Water Basin!
  interface UpperLavaStep {
    id: string;
    coreMat: THREE.MeshStandardMaterial;
    runeMat: THREE.MeshStandardMaterial;
    platform: PlatformBox;
  }

  const upperLavaSpecs: ReadonlyArray<{ id: string; x: number; z: number; topY: number }> = [
    { id: 'c4_upper_lava_0', x: -2.2, z: -5.8, topY: 47.9 },
    { id: 'c4_upper_lava_1', x: 0.0, z: -6.7, topY: 50.0 },
    { id: 'c4_upper_lava_2', x: 2.2, z: -7.5, topY: 52.1 },
    { id: 'c4_upper_lava_3', x: 0.0, z: -8.3, topY: 54.3 },
    { id: 'c4_upper_lava_4', x: -2.0, z: -9.1, topY: 56.5 },
    { id: 'c4_upper_lava_5', x: 0.0, z: -9.9, topY: 58.7 },
    { id: 'c4_upper_lava_6', x: 1.7, z: -10.6, topY: 60.9 },
    { id: 'c4_upper_lava_7', x: 0.0, z: -11.4, topY: 63.15 },
  ];

  const upperLavaSteps: UpperLavaStep[] = [];
  for (const us of upperLavaSpecs) {
    const terrY = getTerrainHeight(us.x, us.z);
    const slabH = 0.72;
    const pillarBottomY = Math.min(terrY - 1.5, us.topY - 2.2);
    const pillarH = Math.max(1.2, us.topY - slabH - pillarBottomY);

    // Rooted basalt pedestal under each lava step (zero floating!)
    const ped = new THREE.Mesh(new THREE.BoxGeometry(2.5, pillarH, 1.8), mats.volcanoRock);
    ped.position.set(us.x, pillarBottomY + pillarH * 0.5, us.z);
    ped.castShadow = true;
    ped.receiveShadow = true;
    group.add(ped);

    const lavaRig = createLavaRuneBlock(3.2, slabH, 2.3);
    lavaRig.group.position.set(us.x, us.topY - slabH * 0.5, us.z);
    group.add(lavaRig.group);

    const platform: PlatformBox = {
      id: us.id,
      minX: us.x - 1.65,
      maxX: us.x + 1.65,
      minY: pillarBottomY,
      maxY: us.topY,
      minZ: us.z - 1.2,
      maxZ: us.z + 1.2,
      kind: 'lava_stone',
      active: true,
      coolTimer: 0,
    };
    platforms.push(platform);
    colliders?.registerBox({
      id: us.id,
      minX: platform.minX,
      maxX: platform.maxX,
      minY: platform.minY,
      maxY: platform.maxY,
      minZ: platform.minZ,
      maxZ: platform.maxZ,
      active: true,
      tag: 'c4_upper_lava',
    });

    upperLavaSteps.push({
      id: us.id,
      coreMat: lavaRig.coreMat,
      runeMat: lavaRig.runeMat,
      platform,
    });
  }

  // Ember Boulder projectile thrown by boss (can also trigger Cold Pool steam!)
  const boulderMesh = new THREE.Mesh(
    new THREE.IcosahedronGeometry(0.95, 0),
    new THREE.MeshStandardMaterial({
      color: 0xff6b2b,
      emissive: 0xff3b00,
      emissiveIntensity: 1.45,
      roughness: 0.42,
    }),
  );
  boulderMesh.position.set(poolPos.x + 3.5, poolSurfaceY + 1, poolPos.z + 4);
  boulderMesh.castShadow = true;
  boulderMesh.visible = false;
  group.add(boulderMesh);

  // =========================================================================
  // 4. STEP 3 — SUMMIT FROG TOTEM BEACON + MANDATORY DOUBLE CODE LOCK
  // =========================================================================
  const totemRig = createSummitFrogTotemBeacon(mats);
  totemRig.group.position.set(beaconPos.x, beaconBaseY, beaconPos.z);
  totemRig.group.scale.setScalar(1.18);
  totemRig.update(0, false);
  group.add(totemRig.group);

  colliders?.registerCylinder({
    id: 'c4_summit_beacon_col',
    x: beaconPos.x,
    z: beaconPos.z,
    radius: 2.05,
    minY: beaconBaseY - 0.4,
    maxY: beaconBaseY + 5.8,
    active: true,
    tag: 'final_beacon',
  });

  // Glowing volcanic seal plug hovering above the Summit Frog Totem brazier
  const plugMat = new THREE.MeshStandardMaterial({
    color: 0x6b3a2e,
    emissive: 0xff7034,
    emissiveIntensity: 0.75,
    roughness: 0.48,
  });
  const plugMesh = new THREE.Mesh(new THREE.OctahedronGeometry(0.82, 0), plugMat);
  plugMesh.position.set(beaconPos.x, beaconBaseY + 4.95, beaconPos.z);
  group.add(plugMesh);

  // Celebratory golden sky beam revealed ONLY when the Summit Beacon ignites (>= 3 lanterns!)
  const celebrationBeamMat = new THREE.MeshBasicMaterial({
    color: 0xfff0a0,
    transparent: true,
    opacity: 0.44,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const celebrationBeam = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 2.1, 34, 14, 1, true), celebrationBeamMat);
  celebrationBeam.position.set(beaconPos.x, beaconBaseY + 19.5, beaconPos.z);
  celebrationBeam.visible = false;
  group.add(celebrationBeam);

  // =========================================================================
  // 5. 3 CHAPTER 4 GLOWING BUGS (GROUNDED CLEANLY ON VOLCANO TERRACES/SUMMIT)
  // =========================================================================
  const bugDefs: ReadonlyArray<[string, number, number, number]> = [
    ['c4_bug_1', -6.8, getTerrainHeight(-6.8, 30.5) + 1.8, 30.5],
    ['c4_bug_2', 7.5, getTerrainHeight(7.5, -1.5) + 1.7, -1.5],
    ['c4_bug_3', beaconPos.x, beaconBaseY + 2.4, beaconPos.z + 3.6],
  ];
  bugDefs.forEach(([id, bx, by, bz], idx) => {
    const mesh = createGlowingBug(mats);
    mesh.position.set(bx, by, bz);
    group.add(mesh);
    bugs.push({
      id,
      zone: 'chapter4',
      position: { x: bx, y: by, z: bz },
      collected: false,
      mesh,
      baseY: by,
      phase: idx * 1.6,
    });
  });

  scene.add(group);

  // =========================================================================
  // CHAPTER 4 RUNTIME STATE
  // =========================================================================
  let boulderActive = false;
  let boulderRedirected = false;
  let boulderAge = 0;
  const boulderVel = new THREE.Vector3();

  let waterCoolTimer = 0;
  let steamTimer = 0;
  let finalBeaconLit = false;
  let sealUnlocked = false;
  let lastLitLanternCount = 0;
  let lastElapsed = 0;
  let pendingHint: string | null = null;

  const sealGatePos: Vec3Like = {
    x: bridgeStart.x,
    y: bridgeStart.y,
    z: bridgeStart.z,
  };

  const triggerColdPoolCooling = (): string => {
    const wasCooled = waterCoolTimer > 0.5;
    waterCoolTimer = WATER_COOL_DURATION;
    steamTimer = Math.max(steamTimer, WATER_COOL_DURATION);
    for (const step of upperLavaSteps) {
      step.platform.coolTimer = WATER_COOL_DURATION;
    }
    if (!wasCooled) {
      pendingHint = COLD_POOL_HINT_AZ;
    }
    return COLD_POOL_HINT_AZ;
  };

  // MANDATORY DOUBLE CODE LOCK — Guard #2 (standalone method)
  const tryIgniteFinalBeacon = (
    litLanternCount: number,
  ): { message: string | null; victoryTriggered: boolean } => {
    if (finalBeaconLit) {
      return { message: null, victoryTriggered: false };
    }
    const safeCount = Math.max(0, Math.min(3, Math.floor(litLanternCount)));
    if (safeCount < 3) {
      return {
        message: `Əvvəlcə 3 fəsil fənərini yandır! (${safeCount}/3)`,
        victoryTriggered: false,
      };
    }
    finalBeaconLit = true;
    plugMesh.visible = false;
    celebrationBeam.visible = true;
    totemRig.update(lastElapsed, true);
    return {
      message: 'Zirvə Qurbağa Totem Mayakı alovlandı! Meşənin Son Qığılcımı xilas oldu!',
      victoryTriggered: true,
    };
  };

  const computeObjectiveAz = (): string => {
    if (finalBeaconLit) {
      return 'Zirvə Qurbağa Totem Mayakı alovlandı — Meşənin Son Qığılcımı xilas oldu!';
    }
    if (lastLitLanternCount < 3) {
      return `3-Runalı Möhür Qapısını açmaq üçün 3 fəsil fənərini yandır (${lastLitLanternCount}/3).`;
    }
    if (waterCoolTimer > 0.15) {
      return 'Addım 3/3: Sərinlənmiş lava yolu və ya buxar qaldırıcısı ilə Zirvə Mayakına qalx və alovlandır!';
    }
    return 'Addım 1-2/3: Buxar dəliklərindən yayınaraq 46m Soyuq Su Hovuzuna çat və qülləni sərinlət!';
  };

  const applyLavaMaterialState = (
    coreMat: THREE.MeshStandardMaterial,
    runeMat: THREE.MeshStandardMaterial,
    coolRemaining: number,
    elapsed: number,
  ) => {
    if (isLavaStoneSafe(coolRemaining)) {
      const warn = coolRemaining < 3 ? Math.sin(elapsed * 16) * 0.5 + 0.5 : 0;
      coreMat.color.setHex(warn > 0.5 ? 0xb4562a : 0x3b6075);
      coreMat.emissive.setHex(warn > 0.5 ? 0xd94e14 : 0x1a485e);
      coreMat.emissiveIntensity = 0.28 + warn * 0.65;
      runeMat.emissive.setHex(warn > 0.5 ? 0xff7728 : 0x45c8d8);
      runeMat.emissiveIntensity = 0.35 + warn * 0.55;
    } else {
      const pulse = Math.sin(elapsed * 4.2) * 0.22;
      coreMat.color.setHex(0xff6b1a);
      coreMat.emissive.setHex(0xff3d00);
      coreMat.emissiveIntensity = 1.45 + pulse;
      runeMat.emissive.setHex(0xff741c);
      runeMat.emissiveIntensity = 0.95 + pulse * 0.7;
    }
  };

  return {
    group,
    platforms,
    bugs,
    checkpoint,
    sealGatePos,
    get finalBeaconLit() {
      return finalBeaconLit;
    },
    get sealUnlocked() {
      return sealUnlocked;
    },
    get waterCoolTimer() {
      return waterCoolTimer;
    },
    get isPlayerCooled() {
      return waterCoolTimer > 0.15;
    },
    get activeObjectiveAz() {
      return computeObjectiveAz();
    },
    getLavaCoolRemaining: () => {
      let max = waterCoolTimer;
      for (const u of lavaUnits) {
        if (u.coolTimer > max) max = u.coolTimer;
      }
      return max;
    },
    getWaterCoolRemaining: () => waterCoolTimer,
    getSteamVentStates: () =>
      steamVents.map((v) => ({
        id: v.id,
        x: v.x,
        y: v.baseY,
        z: v.z,
        phase: v.phase,
        erupting: v.erupting,
      })),
    isVentErupting: (playerPos: Vec3Like) => {
      for (let i = 0; i < steamVents.length; i++) {
        const v = steamVents[i];
        if (!v.erupting) continue;
        const dx = playerPos.x - v.x;
        const dz = playerPos.z - v.z;
        if (
          dx * dx + dz * dz <= VENT_HAZARD_RADIUS * VENT_HAZARD_RADIUS &&
          playerPos.y >= v.baseY - 0.4 &&
          playerPos.y <= v.baseY + VENT_HAZARD_HEIGHT
        ) {
          return true;
        }
      }
      return false;
    },
    coolInColdPool: () => triggerColdPoolCooling(),
    consumeHint: () => {
      const h = pendingHint;
      pendingHint = null;
      return h;
    },
    getTongueCandidates: () => {
      const list: TongueCandidate[] = [];
      for (const u of lavaUnits) {
        list.push({
          id: u.id,
          kind: 'switch',
          position: u.switchPos,
          labelAz: 'Soyutma Açarı · Vur',
          active: true,
          range: 16.5,
        });
      }
      if (boulderActive && !boulderRedirected) {
        list.push({
          id: 'c4_ember_boulder',
          kind: 'ember_boulder',
          position: boulderMesh.position,
          labelAz: 'Köz Daşı · Hovuza Yönəlt',
          active: true,
          range: 15.5,
        });
      }
      if (!finalBeaconLit) {
        list.push({
          id: 'c4_volcano_plug',
          kind: 'volcano_plug',
          position: plugMesh.position,
          labelAz:
            lastLitLanternCount >= 3
              ? 'Zirvə Totem Mayakı · Alovlandır'
              : `Zirvə Mayakı (${lastLitLanternCount}/3 Fənər Lazımdır)`,
          active: true,
          range: 13.5,
        });
      }
      return list;
    },
    // MANDATORY DOUBLE CODE LOCK — Guard #1 (tongue action entry point)
    handleTongueAction: (id, litLanternCount) => {
      if (lavaUnits.find((u) => u.id === id)) {
        for (const u of lavaUnits) {
          u.coolTimer = LAVA_COOL_DURATION;
          u.platform.coolTimer = LAVA_COOL_DURATION;
        }
        return { message: 'Lava daşları 14 saniyəlik soyudu — tez keç!', victoryTriggered: false };
      }
      if (id === 'c4_ember_boulder' && boulderActive) {
        boulderRedirected = true;
        const dir = new THREE.Vector3(poolPos.x, poolSurfaceY + 0.8, poolPos.z).sub(boulderMesh.position);
        boulderVel.copy(dir.normalize().multiplyScalar(14.5));
        boulderVel.y = 3.6;
        return { message: 'Köz daşı soyuq su hovuzuna yönəldildi!', victoryTriggered: false };
      }
      if (id === 'c4_volcano_plug' || id === 'c4_summit_beacon') {
        const effectiveCount =
          litLanternCount !== undefined
            ? Math.max(0, Math.min(3, Math.floor(litLanternCount)))
            : lastLitLanternCount;
        if (effectiveCount < 3) {
          return {
            message: `Əvvəlcə 3 fəsil fənərini yandır! (${effectiveCount}/3)`,
            victoryTriggered: false,
          };
        }
        return tryIgniteFinalBeacon(effectiveCount);
      }
      return { message: null, victoryTriggered: false };
    },
    tryIgniteFinalBeacon,
    spawnEmberBoulder: (origin) => {
      if (finalBeaconLit) return;
      boulderActive = true;
      boulderRedirected = false;
      boulderAge = 0;
      boulderMesh.visible = true;
      boulderMesh.position.set(origin.x, origin.y, origin.z);
      const side = Math.random() > 0.5 ? 1 : -1;
      boulderVel.set(side * 2.4, 3.8, 6.2);
    },
    update: (
      dt,
      elapsed,
      sealOpen,
      sealUnlockProgress = sealOpen ? 1 : 0,
      lanternsLit,
      playerPos,
    ) => {
      const clampedDt = Math.min(Math.max(dt, 0), 0.05);
      lastElapsed = elapsed;

      // Track lit lanterns strictly (HARD LOCK: Seal Gate ONLY unlocks when litLanterns >= 3)
      const effectiveLanterns: readonly [boolean, boolean, boolean] =
        lanternsLit ?? (sealOpen ? ([true, true, true] as const) : ([false, false, false] as const));
      const litCount = countLitLanterns(effectiveLanterns);
      lastLitLanternCount = litCount;

      const canUnlockSeal = litCount >= 3;
      const effectiveSealOpen = canUnlockSeal && sealOpen;
      const unlockProg = canUnlockSeal ? THREE.MathUtils.clamp(sealUnlockProgress, 0, 1) : 0;
      const isUnlocking = unlockProg > 0 && unlockProg < 1;

      for (let i = 0; i < runeCoreMats.length; i++) {
        const mat = runeCoreMats[i];
        const mesh = runeCoreMeshes[i];
        const lit = effectiveLanterns[i] || effectiveSealOpen;
        if (isUnlocking) {
          const localT = THREE.MathUtils.clamp((unlockProg - i * 0.16) / 0.32, 0, 1);
          if (localT > 0) {
            const surge = Math.sin(localT * Math.PI);
            mat.color.setHex(0xfff0a6);
            mat.emissive.setHex(0xffc940);
            mat.emissiveIntensity =
              1.65 + localT * 0.95 + surge * 1.45 + Math.sin(elapsed * 10 - i * 1.2) * 0.18;
            mesh.scale.setScalar(1 + surge * 0.28 + localT * 0.08);
            mesh.rotation.y = elapsed * 2.6 + i;
          } else if (lit) {
            mat.color.setHex(0xffe484);
            mat.emissive.setHex(0xffb830);
            mat.emissiveIntensity = 1.5 + Math.sin(elapsed * 3.2 + i * 1.1) * 0.18;
            mesh.scale.setScalar(1.04);
            mesh.rotation.y = elapsed * 1.2 + i;
          } else {
            mat.color.setHex(0x5d442b);
            mat.emissive.setHex(0x261708);
            mat.emissiveIntensity = 0.14;
            mesh.scale.setScalar(1);
          }
        } else if (lit) {
          mat.color.setHex(0xffe484);
          mat.emissive.setHex(0xffb830);
          mat.emissiveIntensity = 1.55 + Math.sin(elapsed * 3.2 + i * 1.1) * 0.2;
          mesh.scale.setScalar(1.05);
          mesh.rotation.y = elapsed * 1.2 + i;
        } else {
          mat.color.setHex(0x5d442b);
          mat.emissive.setHex(0x261708);
          mat.emissiveIntensity = 0.14;
          mesh.scale.setScalar(1);
        }
      }

      const gateBlocked = !effectiveSealOpen && unlockProg < 0.85;
      sealUnlocked = !gateBlocked;
      sealPlatform.active = gateBlocked;
      colliders?.setActive('c4_red_seal', gateBlocked);

      let targetSealY = sealClosedY;
      if (effectiveSealOpen) {
        targetSealY = sealOpenY;
      } else if (canUnlockSeal && unlockProg >= 0.45) {
        const dropT = THREE.MathUtils.clamp((unlockProg - 0.45) / 0.55, 0, 1);
        const smoothDrop = dropT * dropT * (3 - 2 * dropT);
        targetSealY = THREE.MathUtils.lerp(sealClosedY, sealOpenY, smoothDrop);
      }
      sealGate.position.y = THREE.MathUtils.damp(
        sealGate.position.y,
        targetSealY,
        isUnlocking ? 6.5 : 4.5,
        clampedDt,
      );

      // Step 1: Basalt terrace coolable lava rune blocks
      for (const u of lavaUnits) {
        u.coolTimer = tickLavaCoolTimer(u.coolTimer, clampedDt);
        u.platform.coolTimer = u.coolTimer;
        applyLavaMaterialState(u.coreMat, u.runeMat, u.coolTimer, elapsed);
        u.switchMesh.rotation.y = elapsed * 1.8;
      }

      // Step 1: Timed Erupting Steam Vents (c4_vent_0..2)
      for (let i = 0; i < steamVents.length; i++) {
        const v = steamVents[i];
        const t = (elapsed + v.phaseOffset) % VENT_CYCLE_SEC;
        if (t >= VENT_ERUPT_START) {
          v.phase = 'erupting';
          v.erupting = true;
          const eruptT = (t - VENT_ERUPT_START) / (VENT_CYCLE_SEC - VENT_ERUPT_START);
          const env = Math.sin(Math.min(1, eruptT) * Math.PI);
          v.crackMat.color.setHex(0xfff0cc);
          v.crackMat.emissive.setHex(0xff5e14);
          v.crackMat.emissiveIntensity = 1.95 + Math.sin(elapsed * 24 + i) * 0.35;
          v.warnRingMat.color.setHex(0xff4d24);
          v.warnRingMat.opacity = 0.52 + env * 0.25;
          v.columnGroup.visible = true;
          v.columnGroup.rotation.y = elapsed * 3.8 + i;
          v.columnGroup.scale.set(0.88 + env * 0.28, 0.35 + env * 0.85, 0.88 + env * 0.28);
          v.columnMat.opacity = 0.32 + env * 0.38;
          for (let p = 0; p < v.puffs.length; p++) {
            const pLife = (elapsed * 1.9 + p * 0.25 + i * 0.17) % 1;
            v.puffs[p].position.set(
              Math.sin(elapsed * 7 + p) * 0.28,
              0.4 + pLife * 5.2,
              Math.cos(elapsed * 6 + p) * 0.28,
            );
            v.puffs[p].scale.setScalar(0.55 + Math.sin(pLife * Math.PI) * 0.95);
          }
        } else if (t >= VENT_WARN_START) {
          v.phase = 'warning';
          v.erupting = false;
          const warnT = (t - VENT_WARN_START) / (VENT_ERUPT_START - VENT_WARN_START);
          const pulse = Math.sin(elapsed * 20 + i) * 0.5 + 0.5;
          v.crackMat.color.setHex(0xffb85c);
          v.crackMat.emissive.setHex(0xff5200);
          v.crackMat.emissiveIntensity = 0.85 + warnT * 0.95 + pulse * 0.45;
          v.warnRingMat.color.setHex(0xffa438);
          v.warnRingMat.opacity = 0.24 + warnT * 0.34 + pulse * 0.14;
          v.columnGroup.visible = true;
          v.columnGroup.scale.set(0.55, 0.18 + warnT * 0.18, 0.55);
          v.columnMat.opacity = 0.2 + warnT * 0.18;
          for (let p = 0; p < v.puffs.length; p++) {
            v.puffs[p].position.set(0, 0.35 + p * 0.25, 0);
            v.puffs[p].scale.setScalar(0.35 + pulse * 0.18);
          }
        } else {
          v.phase = 'calm';
          v.erupting = false;
          v.crackMat.color.setHex(0x8c4a2e);
          v.crackMat.emissive.setHex(0x521c08);
          v.crackMat.emissiveIntensity = 0.28 + Math.sin(elapsed * 2.4 + i) * 0.08;
          v.warnRingMat.color.setHex(0xff8c38);
          v.warnRingMat.opacity = 0.12;
          v.columnGroup.visible = false;
        }
      }

      // Step 2: 46-48m Cold Water Basin cooling detection & upper lava causeway solidification
      if (playerPos) {
        const dPool = Math.hypot(playerPos.x - poolPos.x, playerPos.z - poolPos.z);
        if (dPool <= 5.8 && Math.abs(playerPos.y - poolSurfaceY) <= 2.4) {
          triggerColdPoolCooling();
        }
      }

      if (waterCoolTimer > 0) {
        waterCoolTimer = tickLavaCoolTimer(waterCoolTimer, clampedDt);
      }

      for (const step of upperLavaSteps) {
        step.platform.coolTimer = waterCoolTimer;
        applyLavaMaterialState(step.coreMat, step.runeMat, waterCoolTimer, elapsed);
      }

      // Refreshing Cold Water Basin mist & rising droplet animation
      const cooledBoost = waterCoolTimer > 0.15 ? 1 : 0;
      coolMistRingMat.opacity = 0.32 + cooledBoost * 0.34 + Math.sin(elapsed * 3.8) * 0.1;
      coolMistRing.scale.setScalar(1 + Math.sin(elapsed * 2.5) * 0.04 + cooledBoost * 0.06);
      for (let d = 0; d < coolDroplets.length; d++) {
        const life = (elapsed * (0.45 + cooledBoost * 0.4) + d / coolDroplets.length) % 1;
        const a = (d / coolDroplets.length) * Math.PI * 2 + elapsed * 0.6;
        const r = 1.6 + (d % 3) * 0.55;
        coolDroplets[d].position.set(
          poolPos.x + Math.cos(a) * r,
          poolSurfaceY + 0.2 + life * (1.5 + cooledBoost * 1.4),
          poolPos.z + Math.sin(a) * r,
        );
        coolDroplets[d].scale.setScalar(0.65 + Math.sin(life * Math.PI) * (0.6 + cooledBoost * 0.45));
      }

      // Ember Boulder physics (boss interaction still fuels the Cold Pool steam updraft too)
      if (boulderActive) {
        boulderAge += clampedDt;
        boulderMesh.position.addScaledVector(boulderVel, clampedDt);
        boulderVel.y -= 18 * clampedDt;
        boulderMesh.rotation.x += clampedDt * 4.5;
        boulderMesh.rotation.z += clampedDt * 3.5;

        const floorY = getTerrainHeight(boulderMesh.position.x, boulderMesh.position.z) + 0.92;
        if (boulderMesh.position.y < floorY) {
          boulderMesh.position.y = floorY;
          boulderVel.y = 0;
          boulderVel.x *= Math.max(0, 1 - clampedDt * 3.2);
          boulderVel.z *= Math.max(0, 1 - clampedDt * 3.2);
          if (boulderRedirected && Math.hypot(boulderVel.x, boulderVel.z) < 0.85) {
            boulderRedirected = false;
          }
        }
        if (
          Math.hypot(boulderMesh.position.x - poolPos.x, boulderMesh.position.z - poolPos.z) < 4.2 &&
          boulderMesh.position.y < poolSurfaceY + 2.6
        ) {
          boulderActive = false;
          boulderRedirected = false;
          boulderAge = 0;
          boulderMesh.visible = false;
          triggerColdPoolCooling();
        } else if (boulderAge > 16 || boulderMesh.position.y < -12) {
          boulderActive = false;
          boulderRedirected = false;
          boulderAge = 0;
          boulderMesh.visible = false;
        }
      }

      // Steam updraft lift active whenever Cold Pool cooling or boulder steam is running
      if (steamTimer > 0) {
        steamTimer = Math.max(0, steamTimer - clampedDt);
        steamMesh.visible = true;
        steamMesh.rotation.y = elapsed * 2.4;
        steamMat.opacity = 0.28 + Math.sin(elapsed * 9) * 0.08;
        steamPlatform.active = true;
      } else {
        steamMesh.visible = false;
        steamPlatform.active = false;
      }

      // Step 3: Summit Frog Totem Beacon & floating seal plug crystal
      if (!finalBeaconLit) {
        plugMesh.visible = true;
        plugMesh.position.y = beaconBaseY + 4.95 + Math.sin(elapsed * 3.2) * 0.22;
        plugMesh.rotation.y = elapsed * 1.6;
        if (litCount >= 3) {
          plugMat.color.setHex(0xffdf78);
          plugMat.emissive.setHex(0xff9c1c);
          plugMat.emissiveIntensity = 1.45 + Math.sin(elapsed * 5.2) * 0.3;
        } else {
          plugMat.color.setHex(0x6b3a2e);
          plugMat.emissive.setHex(0x9e3214);
          plugMat.emissiveIntensity = 0.45 + Math.sin(elapsed * 2.5) * 0.12;
        }
      } else {
        celebrationBeam.visible = true;
        celebrationBeam.rotation.y = elapsed * 1.1;
        celebrationBeamMat.opacity = 0.36 + Math.sin(elapsed * 3.4) * 0.1;
      }

      totemRig.update(elapsed, finalBeaconLit);
    },
    forceIgniteFinalBeacon: (litLanternCount) => {
      if (litLanternCount !== undefined && litLanternCount < 3) return;
      finalBeaconLit = true;
      plugMesh.visible = false;
      celebrationBeam.visible = true;
      totemRig.update(lastElapsed, true);
    },
    forceOpenSeal: (litLanternCount) => {
      if (litLanternCount !== undefined && litLanternCount < 3) return;
      sealUnlocked = true;
      lastLitLanternCount = 3;
      sealGate.position.y = sealOpenY;
      sealPlatform.active = false;
      colliders?.setActive('c4_red_seal', false);
      for (let i = 0; i < runeCoreMats.length; i++) {
        runeCoreMats[i].color.setHex(0xffe484);
        runeCoreMats[i].emissive.setHex(0xffb830);
        runeCoreMats[i].emissiveIntensity = 1.6;
        runeCoreMeshes[i].scale.setScalar(1.05);
      }
    },
    reset: () => {
      sealUnlocked = false;
      lastLitLanternCount = 0;
      pendingHint = null;
      sealGate.position.y = sealClosedY;
      sealPlatform.active = true;
      colliders?.setActive('c4_red_seal', true);
      for (let i = 0; i < runeCoreMats.length; i++) {
        runeCoreMats[i].color.setHex(0x5d442b);
        runeCoreMats[i].emissive.setHex(0x261708);
        runeCoreMats[i].emissiveIntensity = 0.14;
        runeCoreMeshes[i].scale.setScalar(1);
        runeCoreMeshes[i].rotation.set(0, 0, 0);
      }
      for (const u of lavaUnits) {
        u.coolTimer = 0;
        u.platform.coolTimer = 0;
      }
      for (const v of steamVents) {
        v.phase = 'calm';
        v.erupting = false;
        v.columnGroup.visible = false;
        v.warnRingMat.opacity = 0.12;
      }
      waterCoolTimer = 0;
      for (const step of upperLavaSteps) {
        step.platform.coolTimer = 0;
      }
      boulderActive = false;
      boulderRedirected = false;
      boulderAge = 0;
      boulderMesh.visible = false;
      steamTimer = 0;
      steamMesh.visible = false;
      steamPlatform.active = false;
      finalBeaconLit = false;
      plugMesh.visible = true;
      celebrationBeam.visible = false;
      totemRig.update(0, false);
    },
  };
}
