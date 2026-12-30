import * as THREE from 'three';
import type { ColliderRegistry } from '../collision';
import type { MaterialLibrary } from '../materials';
import {
  createCheckpointStone,
  createGlowingBug,
  createGrappleRing,
  createSummitFrogTotemBeacon,
} from '../props';
import { countLitLanterns } from '../rules';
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
  readonly lavaBridgeSolidified: boolean;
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

const GEYSER_CYCLE_SEC = 4.6;
const GEYSER_ACTIVE_SEC = 3.4;

const SLUICE_ACTIVATED_HINT_AZ =
  'Su Bəndi açıldı! Soyuq su axını lavanı daimi firuzəyi-obsidian körpüyə çevirdi — zirvəyə qalx!';

function buildWideStoneStairFlight(
  idPrefix: string,
  zStart: number,
  yStart: number,
  zEnd: number,
  yEnd: number,
  stepCount: number,
  width: number,
  mats: MaterialLibrary,
  group: THREE.Group,
  platforms: PlatformBox[],
): void {
  const stepDepth = Math.abs(zEnd - zStart) / stepCount;
  const dz = (zEnd - zStart) / stepCount;
  const dy = (yEnd - yStart) / stepCount;
  const slabGeo = new THREE.BoxGeometry(width, 0.95, stepDepth + 0.36);
  const rimGeo = new THREE.BoxGeometry(0.42, 0.38, stepDepth + 0.38);

  for (let i = 0; i < stepCount; i++) {
    const t = (i + 0.5) / stepCount;
    const sz = zStart + dz * (i + 0.5);
    const sy = yStart + dy * (i + 1);
    const slab = new THREE.Mesh(slabGeo, i % 2 === 0 ? mats.volcanoRock : mats.darkStone);
    slab.position.set(0, sy - 0.47, sz);
    slab.castShadow = true;
    slab.receiveShadow = true;
    group.add(slab);

    // Subtle low side border stones so stairs read cleanly against volcanic slope
    if (i % 2 === 0) {
      for (const side of [-1, 1]) {
        const curb = new THREE.Mesh(rimGeo, mats.redBridgeStone);
        curb.position.set(side * (width * 0.5 + 0.14), sy + 0.08, sz);
        curb.receiveShadow = true;
        group.add(curb);
      }
    }

    platforms.push({
      id: `${idPrefix}_step_${i}`,
      minX: -width * 0.5 - 0.2,
      maxX: width * 0.5 + 0.2,
      minY: sy - 1.35,
      maxY: sy + 0.02,
      minZ: Math.min(sz - stepDepth * 0.72, sz + dz * 0.5) - 0.22,
      maxZ: Math.max(sz + stepDepth * 0.72, sz - dz * 0.5) + 0.22,
      kind: 'solid',
      active: true,
    });
    void t;
  }
}

function buildVolcanoGrappleArch(
  ringPos: THREE.Vector3,
  anchorSide: -1 | 1,
  mats: MaterialLibrary,
  group: THREE.Group,
): THREE.Group {
  const archGroup = new THREE.Group();
  const baseX = anchorSide * 4.6;
  const baseZ = ringPos.z + 0.4;
  const baseY = getTerrainHeight(baseX, baseZ) - 0.35;
  const archTopY = ringPos.y + 1.95;

  // Grounded basalt pillar anchored outside the staircase corridor (clear of rock clipping!)
  const p0 = new THREE.Vector3(baseX, Math.min(baseY, ringPos.y - 5.2), baseZ);
  const p1 = new THREE.Vector3(baseX * 0.72, archTopY + 0.55, ringPos.z + 0.15);
  const p2 = new THREE.Vector3(ringPos.x, archTopY, ringPos.z);
  const curve = new THREE.CatmullRomCurve3([p0, p1, p2]);
  const arm = new THREE.Mesh(new THREE.TubeGeometry(curve, 12, 0.36, 7, false), mats.volcanoRock);
  arm.castShadow = true;
  archGroup.add(arm);

  // Glowing turquoise rune collar at arch tip
  const tipRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.45, 0.11, 6, 12),
    new THREE.MeshStandardMaterial({
      color: 0x62f5e6,
      emissive: 0x1fc7b8,
      emissiveIntensity: 0.9,
      roughness: 0.25,
    }),
  );
  tipRing.position.copy(p2);
  tipRing.rotation.x = Math.PI / 2;
  archGroup.add(tipRing);

  // Hanging braided vine rope down to the grapple ring
  const ropeLen = Math.max(0.55, archTopY - (ringPos.y + 0.65));
  const rope = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, ropeLen, 6), mats.vine);
  rope.position.set(ringPos.x, ringPos.y + 0.65 + ropeLen * 0.5, ringPos.z);
  archGroup.add(rope);

  const ringMesh = createGrappleRing(mats);
  ringMesh.position.copy(ringPos);
  archGroup.add(ringMesh);

  group.add(archGroup);
  return ringMesh;
}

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

  const causeway = new THREE.Mesh(new THREE.BoxGeometry(6.4, 0.72, 7.6), mats.redBridgeStone);
  causeway.position.set(bridgeStart.x, bridgeGroundY + 0.18, bridgeStart.z - 0.8);
  causeway.castShadow = true;
  causeway.receiveShadow = true;
  portalGroup.add(causeway);

  for (const side of [-1, 1]) {
    const curbX = bridgeStart.x + side * 3.35;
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
  // 2. STEP 1 — WIDE WALKABLE BASALT STAIRCASE + 3 RHYTHMIC STEAM GEYSER UPDRAFTS
  //    (Gate z=46 -> Terrace 1 -> Terrace 2 -> Terrace 3 -> Cold Water Basin z=4)
  // =========================================================================
  buildWideStoneStairFlight('c4_stairs_tier1', 45.4, 12.25, 36.8, 20.45, 13, 6.2, mats, group, platforms);
  buildWideStoneStairFlight('c4_stairs_tier2', 33.4, 20.45, 26.4, 28.55, 12, 6.0, mats, group, platforms);
  buildWideStoneStairFlight('c4_stairs_tier3', 23.4, 28.55, 16.4, 36.85, 12, 5.8, mats, group, platforms);

  interface RhythmicGeyserUnit {
    id: string;
    x: number;
    baseY: number;
    z: number;
    liftHeight: number;
    phaseOffset: number;
    active: boolean;
    platform: PlatformBox;
    glowRingMat: THREE.MeshStandardMaterial;
    columnGroup: THREE.Group;
    columnMat: THREE.MeshBasicMaterial;
    rings: THREE.Mesh[];
  }

  const geyserSpecs: ReadonlyArray<{
    id: string;
    z: number;
    liftHeight: number;
    phaseOffset: number;
  }> = [
    { id: 'c4_geyser_0', z: 35.4, liftHeight: 10.2, phaseOffset: 0.0 },
    { id: 'c4_geyser_1', z: 25.4, liftHeight: 10.2, phaseOffset: 1.15 },
    { id: 'c4_geyser_2', z: 15.4, liftHeight: 11.4, phaseOffset: 2.3 },
  ];

  const geysers: RhythmicGeyserUnit[] = [];

  for (let i = 0; i < geyserSpecs.length; i++) {
    const spec = geyserSpecs[i];
    const baseY = getTerrainHeight(0, spec.z);

    // Wide flat terrace stone landing deck around each geyser so walking is 100% smooth
    const landing = new THREE.Mesh(new THREE.BoxGeometry(7.2, 0.85, 3.8), mats.volcanoRock);
    landing.position.set(0, baseY - 0.36, spec.z);
    landing.receiveShadow = true;
    landing.castShadow = true;
    group.add(landing);

    platforms.push({
      id: `${spec.id}_deck`,
      minX: -3.7,
      maxX: 3.7,
      minY: baseY - 1.2,
      maxY: baseY + 0.08,
      minZ: spec.z - 2.0,
      maxZ: spec.z + 2.0,
      kind: 'solid',
      active: true,
    });

    // Recessed turquoise-white geyser vent ring (low profile so frog walks straight over it!)
    const geyserGroup = new THREE.Group();
    geyserGroup.position.set(0, baseY + 0.08, spec.z);

    const rim = new THREE.Mesh(new THREE.TorusGeometry(1.45, 0.22, 7, 16), mats.darkStone);
    rim.rotation.x = Math.PI / 2;
    geyserGroup.add(rim);

    const glowRingMat = new THREE.MeshStandardMaterial({
      color: 0x8ef7ff,
      emissive: 0x2fd4d9,
      emissiveIntensity: 0.9,
      roughness: 0.25,
    });
    const ventCore = new THREE.Mesh(new THREE.CylinderGeometry(1.22, 1.32, 0.14, 14), glowRingMat);
    ventCore.position.y = 0.02;
    geyserGroup.add(ventCore);

    const columnGroup = new THREE.Group();
    const columnMat = new THREE.MeshBasicMaterial({
      color: 0xdffbff,
      transparent: true,
      opacity: 0.28,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const shaft = new THREE.Mesh(
      new THREE.CylinderGeometry(1.45, 1.05, spec.liftHeight, 12, 1, true),
      columnMat,
    );
    shaft.position.y = spec.liftHeight * 0.5;
    columnGroup.add(shaft);

    const rings: THREE.Mesh[] = [];
    for (let r = 0; r < 4; r++) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(1.15, 0.09, 6, 16), columnMat);
      ring.rotation.x = Math.PI / 2;
      ring.position.y = (r / 4) * spec.liftHeight;
      columnGroup.add(ring);
      rings.push(ring);
    }
    geyserGroup.add(columnGroup);
    group.add(geyserGroup);

    const updraftPlat: PlatformBox = {
      id: spec.id,
      minX: -2.05,
      maxX: 2.05,
      minY: baseY - 0.2,
      maxY: baseY + spec.liftHeight + 0.5,
      minZ: spec.z - 2.05,
      maxZ: spec.z + 2.05,
      kind: 'steam_updraft',
      active: true,
    };
    platforms.push(updraftPlat);

    geysers.push({
      id: spec.id,
      x: 0,
      baseY,
      z: spec.z,
      liftHeight: spec.liftHeight,
      phaseOffset: spec.phaseOffset,
      active: true,
      platform: updraftPlat,
      glowRingMat,
      columnGroup,
      columnMat,
      rings,
    });
  }

  // =========================================================================
  // 3. STEP 2 — 46-48m COLD WATER BASIN + PERMANENT COOLING SLUICE (SU BƏNDİ)
  //    Activating via tongue OR proximity permanently solidifies the upper lava
  //    river into a glowing Turquoise-Obsidian stepped bridge! (ZERO TIMER!)
  // =========================================================================
  const coldPoolSpec = WATER_POOLS.find((wp) => wp.id === 'volcano_cold_pool');
  const poolPos = LANDMARKS.chapter4.coldWaterPool; // (0, ~45.45, -2)
  const poolSurfaceY = coldPoolSpec?.surfaceY ?? 46.0;

  // Walkable flat rim deck around the Cold Water Basin so approaching the sluice & bridge is effortless
  const basinDeckY = poolSurfaceY + 0.24;
  platforms.push({
    id: 'c4_cold_basin_rim_south',
    minX: -5.2,
    maxX: 5.2,
    minY: basinDeckY - 1.5,
    maxY: basinDeckY,
    minZ: 0.4,
    maxZ: 4.5,
    kind: 'solid',
    active: true,
  });
  platforms.push({
    id: 'c4_cold_basin_rim_north',
    minX: -5.0,
    maxX: 5.0,
    minY: basinDeckY - 1.5,
    maxY: basinDeckY,
    minZ: -6.8,
    maxZ: -4.2,
    kind: 'solid',
    active: true,
  });
  for (const side of [-1, 1]) {
    platforms.push({
      id: side < 0 ? 'c4_cold_basin_rim_west' : 'c4_cold_basin_rim_east',
      minX: side < 0 ? -7.2 : 3.2,
      maxX: side < 0 ? -3.2 : 7.2,
      minY: basinDeckY - 1.5,
      maxY: basinDeckY,
      minZ: -6.5,
      maxZ: 3.5,
      kind: 'solid',
      active: true,
    });
  }

  // Ornate Su Bəndi / Soyutma Açarı (Cooling Sluice Lever) on the south rim of the Cold Water Basin
  const sluicePos = new THREE.Vector3(0, basinDeckY, 2.2);
  const sluiceGroup = new THREE.Group();
  sluiceGroup.position.copy(sluicePos);

  const sluicePedestal = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 1.2, 1.25, 8), mats.stone);
  sluicePedestal.position.y = 0.6;
  sluicePedestal.castShadow = true;
  sluicePedestal.receiveShadow = true;
  sluiceGroup.add(sluicePedestal);

  const sluiceWheelGroup = new THREE.Group();
  sluiceWheelGroup.position.set(0, 1.85, 0);
  const wheelMat = new THREE.MeshStandardMaterial({
    color: 0xe8b948,
    emissive: 0x8f6214,
    emissiveIntensity: 0.35,
    roughness: 0.32,
    metalness: 0.45,
  });
  const sluiceRim = new THREE.Mesh(new THREE.TorusGeometry(0.76, 0.11, 8, 18), wheelMat);
  sluiceWheelGroup.add(sluiceRim);
  for (let s = 0; s < 4; s++) {
    const spoke = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.12, 0.12), wheelMat);
    spoke.rotation.z = (s * Math.PI) / 4;
    sluiceWheelGroup.add(spoke);
  }
  const sluiceGemMat = new THREE.MeshStandardMaterial({
    color: 0x52f2ff,
    emissive: 0x16b8cc,
    emissiveIntensity: 1.15,
    roughness: 0.18,
  });
  const sluiceGem = new THREE.Mesh(new THREE.OctahedronGeometry(0.36, 0), sluiceGemMat);
  sluiceWheelGroup.add(sluiceGem);
  sluiceGroup.add(sluiceWheelGroup);

  const sluiceHaloMat = new THREE.MeshBasicMaterial({
    color: 0x7df6ff,
    transparent: true,
    opacity: 0.48,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const sluiceHalo = new THREE.Mesh(new THREE.RingGeometry(1.15, 1.48, 24), sluiceHaloMat);
  sluiceHalo.rotation.x = -Math.PI / 2;
  sluiceHalo.position.y = 0.08;
  sluiceGroup.add(sluiceHalo);
  group.add(sluiceGroup);

  // Refreshing Cold Pool mist ring & rising water droplets
  const coolMistRingMat = new THREE.MeshBasicMaterial({
    color: 0x9cf0ff,
    transparent: true,
    opacity: 0.42,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const coolMistRing = new THREE.Mesh(new THREE.RingGeometry(2.8, 4.8, 28), coolMistRingMat);
  coolMistRing.rotation.x = -Math.PI / 2;
  coolMistRing.position.set(poolPos.x, poolSurfaceY + 0.12, poolPos.z);
  group.add(coolMistRing);

  const coolDropletMat = new THREE.MeshBasicMaterial({
    color: 0xc2f8ff,
    transparent: true,
    opacity: 0.65,
    depthWrite: false,
  });
  const coolDroplets: THREE.Mesh[] = [];
  for (let i = 0; i < 10; i++) {
    const drop = new THREE.Mesh(new THREE.SphereGeometry(0.22, 6, 5), coolDropletMat);
    group.add(drop);
    coolDroplets.push(drop);
  }

  // Animated turquoise water channel & steam plumes along the solidified upper bridge (visible once sluice opens!)
  const cooledWaterfallGroup = new THREE.Group();
  cooledWaterfallGroup.visible = false;
  const waterRibbonMat = new THREE.MeshBasicMaterial({
    color: 0x4df0e8,
    transparent: true,
    opacity: 0.72,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  for (const side of [-1, 1]) {
    const ribbon = new THREE.Mesh(new THREE.PlaneGeometry(0.85, 17.5), waterRibbonMat);
    ribbon.position.set(side * 2.55, 53.7, -9.9);
    ribbon.rotation.x = -Math.PI * 0.22;
    cooledWaterfallGroup.add(ribbon);
  }
  const bridgeSteamPuffs: THREE.Mesh[] = [];
  const bridgeSteamMat = new THREE.MeshBasicMaterial({
    color: 0xe6fbff,
    transparent: true,
    opacity: 0.42,
    depthWrite: false,
  });
  for (let i = 0; i < 12; i++) {
    const puff = new THREE.Mesh(new THREE.DodecahedronGeometry(0.55 + (i % 3) * 0.16, 0), bridgeSteamMat);
    cooledWaterfallGroup.add(puff);
    bridgeSteamPuffs.push(puff);
  }
  group.add(cooledWaterfallGroup);

  // =========================================================================
  // 4. UPPER LAVA CAUSEWAY -> PERMANENT TURQUOISE-OBSIDIAN STEPPED BRIDGE
  //    22 smooth wide steps (0.67m rise each <= 0.85m stepHeight!) from
  //    Cold Water Basin (z = -5.6, y = 46.3) directly to Summit Plateau (z = -14.4, y = 61.1)
  // =========================================================================
  interface UpperBridgeStep {
    platform: PlatformBox;
    slabMat: THREE.MeshStandardMaterial;
    seamMat: THREE.MeshStandardMaterial;
  }

  const upperBridgeSteps: UpperBridgeStep[] = [];
  const upperStepCount = 22;
  const upperZStart = -5.6;
  const upperZEnd = -14.4;
  const upperYStart = basinDeckY;
  const upperYEnd = getTerrainHeight(0, -15.0) + 0.08;
  const upperStepDepth = Math.abs(upperZEnd - upperZStart) / upperStepCount;
  const upperSlabGeo = new THREE.BoxGeometry(5.6, 0.9, upperStepDepth + 0.38);
  const upperSeamGeo = new THREE.BoxGeometry(5.78, 0.14, upperStepDepth * 0.45);

  for (let i = 0; i < upperStepCount; i++) {
    const t = (i + 0.5) / upperStepCount;
    const sz = THREE.MathUtils.lerp(upperZStart, upperZEnd, t);
    const sy = THREE.MathUtils.lerp(upperYStart, upperYEnd, (i + 1) / upperStepCount);

    const slabMat = new THREE.MeshStandardMaterial({
      color: 0xb83614,
      emissive: 0xff4512,
      emissiveIntensity: 1.05,
      roughness: 0.46,
    });
    const seamMat = new THREE.MeshStandardMaterial({
      color: 0xffb347,
      emissive: 0xff7b1c,
      emissiveIntensity: 1.3,
      roughness: 0.25,
    });

    const slab = new THREE.Mesh(upperSlabGeo, slabMat);
    slab.position.set(0, sy - 0.45, sz);
    slab.castShadow = true;
    slab.receiveShadow = true;
    group.add(slab);

    const seam = new THREE.Mesh(upperSeamGeo, seamMat);
    seam.position.set(0, sy + 0.03, sz);
    group.add(seam);

    const plat: PlatformBox = {
      id: `c4_upper_bridge_${i}`,
      minX: -2.95,
      maxX: 2.95,
      minY: sy - 1.35,
      maxY: sy + 0.05,
      minZ: sz - upperStepDepth * 0.85 - 0.2,
      maxZ: sz + upperStepDepth * 0.85 + 0.2,
      kind: 'lava_stone',
      coolTimer: 0,
      active: true,
    };
    platforms.push(plat);
    upperBridgeSteps.push({ platform: plat, slabMat, seamMat });
  }

  // =========================================================================
  // 5. 2 COMFORTABLE OPEN TONGUE GRAPPLE RINGS LEADING DIRECTLY TO THE SUMMIT
  // =========================================================================
  const grapple1Pos = new THREE.Vector3(0, 56.0, -7.8);
  const grapple2Pos = new THREE.Vector3(0, 64.2, -12.6);
  const grapple1Mesh = buildVolcanoGrappleArch(grapple1Pos, -1, mats, group);
  const grapple2Mesh = buildVolcanoGrappleArch(grapple2Pos, 1, mats, group);

  // =========================================================================
  // 6. STEP 3 — SUMMIT FROG TOTEM BEACON AT LANDMARKS.chapter4.finalBeacon
  //    (MANDATORY DOUBLE CODE LOCK: litLanterns >= 3 required!)
  // =========================================================================
  const summitPos = LANDMARKS.chapter4.finalBeacon; // (0, ~61.0, -18)
  const beaconBaseY = getTerrainHeight(summitPos.x, summitPos.z) - 0.12;
  const totemRig = createSummitFrogTotemBeacon();
  totemRig.group.position.set(summitPos.x, beaconBaseY, summitPos.z);
  totemRig.group.scale.setScalar(1.08);
  group.add(totemRig.group);

  colliders?.registerCylinder({
    id: 'c4_summit_totem_col',
    x: summitPos.x,
    z: summitPos.z,
    radius: 2.15,
    minY: beaconBaseY - 0.2,
    maxY: beaconBaseY + 5.8,
    active: true,
    tag: 'c4_beacon',
  });

  // Floating glowing seal plug crystal crowning the Summit Frog Totem Beacon
  const plugMat = new THREE.MeshStandardMaterial({
    color: 0xffd166,
    emissive: 0xff8c1a,
    emissiveIntensity: 1.35,
    roughness: 0.25,
    metalness: 0.25,
  });
  const plugMesh = new THREE.Mesh(new THREE.OctahedronGeometry(0.68, 0), plugMat);
  plugMesh.position.set(summitPos.x, beaconBaseY + 4.95, summitPos.z);
  group.add(plugMesh);

  // Victory golden sky beam
  const celebrationBeamMat = new THREE.MeshBasicMaterial({
    color: 0xffe484,
    transparent: true,
    opacity: 0.42,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const celebrationBeam = new THREE.Mesh(
    new THREE.CylinderGeometry(1.15, 2.5, 42, 16, 1, true),
    celebrationBeamMat,
  );
  celebrationBeam.position.set(summitPos.x, beaconBaseY + 22, summitPos.z);
  celebrationBeam.visible = false;
  group.add(celebrationBeam);

  // Ember boulder (optional boss interaction — also activates permanent Cold Pool sluice!)
  const boulderMesh = new THREE.Mesh(
    new THREE.DodecahedronGeometry(0.92, 0),
    new THREE.MeshStandardMaterial({
      color: 0x4e271f,
      emissive: 0xff4512,
      emissiveIntensity: 1.35,
      roughness: 0.55,
    }),
  );
  boulderMesh.visible = false;
  group.add(boulderMesh);

  // 3 Chapter 4 glowing bugs (keep TOTAL_BUGS = 15 consistent)
  const bugSpecs: ReadonlyArray<{ id: string; x: number; z: number; hoverY: number }> = [
    { id: 'ch4_b1', x: -3.4, z: 35.4, hoverY: 1.45 },
    { id: 'ch4_b2', x: 3.4, z: 25.4, hoverY: 1.45 },
    { id: 'ch4_b3', x: -3.6, z: -16.8, hoverY: 1.55 },
  ];
  for (let i = 0; i < bugSpecs.length; i++) {
    const spec = bugSpecs[i];
    const by = getTerrainHeight(spec.x, spec.z) + spec.hoverY;
    const mesh = createGlowingBug(mats);
    mesh.position.set(spec.x, by, spec.z);
    group.add(mesh);
    bugs.push({
      id: spec.id,
      zone: 'chapter4',
      position: { x: spec.x, y: by, z: spec.z },
      collected: false,
      mesh,
      baseY: by,
      phase: 7.4 + i * 1.4,
    });
  }

  scene.add(group);

  // =========================================================================
  // 7. STATE & DOUBLE CODE LOCK (litLanterns >= 3 ENFORCED)
  // =========================================================================
  let sealUnlocked = false;
  let lavaBridgeSolidified = false;
  let finalBeaconLit = false;
  let lastLitLanternCount = 0;
  let lastElapsed = 0;
  let pendingHint: string | null = null;
  let lavaWarningCooldown = 0;

  let boulderActive = false;
  let boulderRedirected = false;
  let boulderAge = 0;
  const boulderVel = new THREE.Vector3();

  const applyUpperBridgeState = (solidified: boolean, elapsed: number): void => {
    cooledWaterfallGroup.visible = solidified;
    for (let i = 0; i < upperBridgeSteps.length; i++) {
      const step = upperBridgeSteps[i];
      if (solidified) {
        step.platform.kind = 'solid';
        step.platform.coolTimer = 9999;
        step.slabMat.color.setHex(0x28414a);
        step.slabMat.emissive.setHex(0x105b66);
        step.slabMat.emissiveIntensity = 0.45 + Math.sin(elapsed * 2.2 + i * 0.35) * 0.1;
        step.seamMat.color.setHex(0x5ef7ea);
        step.seamMat.emissive.setHex(0x19d4c4);
        step.seamMat.emissiveIntensity = 1.15 + Math.sin(elapsed * 3.0 + i * 0.4) * 0.25;
      } else {
        step.platform.kind = 'lava_stone';
        step.platform.coolTimer = 0;
        step.slabMat.color.setHex(0xb83614);
        step.slabMat.emissive.setHex(0xff4512);
        step.slabMat.emissiveIntensity = 0.95 + Math.sin(elapsed * 4.2 + i * 0.45) * 0.22;
        step.seamMat.color.setHex(0xffbe4f);
        step.seamMat.emissive.setHex(0xff7718);
        step.seamMat.emissiveIntensity = 1.3 + Math.sin(elapsed * 5.0 + i * 0.4) * 0.28;
      }
    }
  };

  const activateCoolingSluice = (): string => {
    if (lavaBridgeSolidified) {
      return 'Firuzəyi-obsidian körpü artıq bərkiyib — zirvəyə qalx!';
    }
    lavaBridgeSolidified = true;
    applyUpperBridgeState(true, lastElapsed);
    pendingHint = SLUICE_ACTIVATED_HINT_AZ;
    return SLUICE_ACTIVATED_HINT_AZ;
  };

  const tryIgniteFinalBeacon = (
    litLanternCount: number,
  ): { message: string | null; victoryTriggered: boolean } => {
    if (litLanternCount < 3) {
      return {
        message: `Əvvəlcə 3 fəsil fənərini yandır! (${litLanternCount}/3)`,
        victoryTriggered: false,
      };
    }
    if (finalBeaconLit) {
      return { message: 'Zirvə Qurbağa Totem Mayakı artıq yanır!', victoryTriggered: false };
    }
    finalBeaconLit = true;
    plugMesh.visible = false;
    celebrationBeam.visible = true;
    totemRig.update(lastElapsed, true);
    return {
      message: 'ZİRVƏ QURBAĞA TOTEM MAYAKI YANDI! Meşəyə yenidən istilik qayıtdı!',
      victoryTriggered: true,
    };
  };

  const computeActiveObjectiveAz = (): string => {
    if (finalBeaconLit) return 'Zirvə Mayakı yandı — ada yenidən parlayır!';
    if (!sealUnlocked && lastLitLanternCount < 3) {
      return `Vulkan qapısını açmaq üçün 3 fəsil fənərini yandır (${lastLitLanternCount}/3)`;
    }
    if (!lavaBridgeSolidified) {
      return 'Pilləkən və buxar qeyzerləri ilə 46m Soyuq Su Hövzəsinə qalx və Su Bəndini aç';
    }
    return 'Firuzəyi-obsidian körpüdən və dil halqalarından keçib Zirvə Mayakını yandır!';
  };

  return {
    group,
    platforms,
    bugs,
    checkpoint,
    sealGatePos: { x: bridgeStart.x, y: bridgeGroundY + 3.0, z: bridgeStart.z },
    get finalBeaconLit() {
      return finalBeaconLit;
    },
    get sealUnlocked() {
      return sealUnlocked;
    },
    get lavaBridgeSolidified() {
      return lavaBridgeSolidified;
    },
    get waterCoolTimer() {
      return 0;
    },
    get isPlayerCooled() {
      return lavaBridgeSolidified;
    },
    get activeObjectiveAz() {
      return computeActiveObjectiveAz();
    },
    getLavaCoolRemaining: () => 0,
    getWaterCoolRemaining: () => 0,
    getSteamVentStates: () =>
      geysers.map((g) => ({
        id: g.id,
        x: g.x,
        y: g.baseY,
        z: g.z,
        phase: g.active ? 'erupting' : 'calm',
        erupting: false,
      })),
    isVentErupting: () => false,
    coolInColdPool: () => activateCoolingSluice(),
    consumeHint: () => {
      const h = pendingHint;
      pendingHint = null;
      return h;
    },
    getTongueCandidates: (): TongueCandidate[] => {
      const list: TongueCandidate[] = [];

      if (!lavaBridgeSolidified) {
        list.push({
          id: 'c4_water_sluice',
          kind: 'switch',
          position: { x: sluicePos.x, y: sluicePos.y + 1.85, z: sluicePos.z },
          labelAz: 'Su Bəndini (Soyutma Açarını) aç',
          active: true,
          range: 16.5,
        });
      }

      // 2 comfortable grapple rings leading to the Summit Frog Totem Beacon
      list.push(
        {
          id: 'c4_grapple_1',
          kind: 'grapple',
          position: { x: grapple1Pos.x, y: grapple1Pos.y, z: grapple1Pos.z },
          labelAz: 'Vulkan Dil Halqası 1',
          active: true,
          range: 19.5,
        },
        {
          id: 'c4_grapple_2',
          kind: 'grapple',
          position: { x: grapple2Pos.x, y: grapple2Pos.y, z: grapple2Pos.z },
          labelAz: 'Zirvə Dil Halqası 2',
          active: true,
          range: 19.5,
        },
      );

      if (boulderActive) {
        list.push({
          id: 'c4_ember_boulder',
          kind: 'ember_boulder',
          position: {
            x: boulderMesh.position.x,
            y: boulderMesh.position.y,
            z: boulderMesh.position.z,
          },
          labelAz: 'Köz Daşını Soyuq Hovuzda Söndür',
          active: true,
          range: 17.5,
        });
      }

      if (!finalBeaconLit) {
        list.push({
          id: 'c4_summit_beacon',
          kind: 'volcano_plug',
          position: {
            x: summitPos.x,
            y: beaconBaseY + 4.95,
            z: summitPos.z,
          },
          labelAz: 'Zirvə Qurbağa Totem Mayakını Yandır!',
          active: true,
          range: 17.0,
        });
      }
      return list;
    },
    handleTongueAction: (id: string, litLanternCount?: number) => {
      if (id === 'c4_water_sluice' || id === 'c4_cold_pool_dip') {
        return { message: activateCoolingSluice() };
      }

      if (id === 'c4_grapple_1' || id === 'c4_grapple_2') {
        return { message: 'Zirvəyə doğru dil sallanması!' };
      }

      if (id === 'c4_ember_boulder' && boulderActive) {
        const dx = poolPos.x - boulderMesh.position.x;
        const dz = poolPos.z - boulderMesh.position.z;
        const len = Math.hypot(dx, dz) || 1;
        boulderVel.set((dx / len) * 18.5, 7.2, (dz / len) * 18.5);
        boulderRedirected = true;
        return { message: 'Köz daşı Soyuq Su Hövzəsinə yönəldildi!' };
      }

      if (id === 'c4_summit_beacon' || id === 'c4_volcano_plug') {
        const effectiveLit = litLanternCount !== undefined ? litLanternCount : lastLitLanternCount;
        return tryIgniteFinalBeacon(effectiveLit);
      }
      return { message: null };
    },
    tryIgniteFinalBeacon,
    spawnEmberBoulder: (origin: Vec3Like) => {
      if (boulderActive || finalBeaconLit) return;
      boulderActive = true;
      boulderRedirected = false;
      boulderAge = 0;
      boulderMesh.visible = true;
      boulderMesh.position.set(origin.x, origin.y, origin.z);
      boulderVel.set(0, 6.4, 7.5);
    },
    update: (
      dt: number,
      elapsed: number,
      sealOpen: boolean,
      sealUnlockProgress = sealOpen ? 1 : 0,
      lanternsLit: readonly [boolean, boolean, boolean] = [false, false, false],
      playerPos?: Vec3Like,
    ) => {
      const clampedDt = Math.min(Math.max(dt, 0.001), 0.05);
      lastElapsed = elapsed;
      const litCount = countLitLanterns(lanternsLit);
      lastLitLanternCount = litCount;
      if (lavaWarningCooldown > 0) {
        lavaWarningCooldown = Math.max(0, lavaWarningCooldown - clampedDt);
      }

      // Hard 3-lantern gate lock: gate can ONLY unlock when litLanterns >= 3
      const canOpenGate = litCount >= 3 && (sealOpen || sealUnlockProgress >= 0.99);
      const effectiveProgress = litCount >= 3 ? Math.max(0, Math.min(1, sealOpen ? 1 : sealUnlockProgress)) : 0;
      sealUnlocked = canOpenGate;

      const targetGateY = THREE.MathUtils.lerp(sealClosedY, sealOpenY, effectiveProgress);
      sealGate.position.y = THREE.MathUtils.damp(sealGate.position.y, targetGateY, 5.5, clampedDt);
      const gateStillSolid = !canOpenGate;
      sealPlatform.active = gateStillSolid;
      colliders?.setActive('c4_red_seal', gateStillSolid);

      for (let i = 0; i < runeCoreMats.length; i++) {
        const isLit = Boolean(lanternsLit[i]);
        const mat = runeCoreMats[i];
        const mesh = runeCoreMeshes[i];
        if (isLit) {
          mat.color.setHex(0xffe484);
          mat.emissive.setHex(0xffb830);
          mat.emissiveIntensity = 1.15 + effectiveProgress * 0.65 + Math.sin(elapsed * 4.2 + i * 1.1) * 0.22;
          mesh.rotation.y = elapsed * 1.8 + i;
          mesh.scale.setScalar(1.0 + effectiveProgress * 0.14 + Math.sin(elapsed * 3.5 + i) * 0.05);
        } else {
          mat.color.setHex(0x5d442b);
          mat.emissive.setHex(0x261708);
          mat.emissiveIntensity = 0.14;
          mesh.rotation.y = 0;
          mesh.scale.setScalar(0.92);
        }
      }

      // Step 1: 3 Rhythmic Steam Geyser Updrafts (friendly helpful lift up the basalt tiers!)
      for (let i = 0; i < geysers.length; i++) {
        const g = geysers[i];
        const t = (elapsed + g.phaseOffset) % GEYSER_CYCLE_SEC;
        const isLifting = t < GEYSER_ACTIVE_SEC;
        g.active = isLifting;
        g.platform.active = isLifting;
        g.columnGroup.visible = isLifting;
        if (isLifting) {
          g.glowRingMat.color.setHex(0x8ef7ff);
          g.glowRingMat.emissive.setHex(0x2fd4d9);
          g.glowRingMat.emissiveIntensity = 1.2 + Math.sin(elapsed * 7 + i) * 0.25;
          g.columnMat.opacity = 0.28 + Math.sin(elapsed * 8 + i) * 0.08;
          g.columnGroup.rotation.y = elapsed * 1.9 + i;
          for (let r = 0; r < g.rings.length; r++) {
            const life = (elapsed * 1.45 + r * 0.25 + i * 0.17) % 1;
            g.rings[r].position.y = 0.35 + life * (g.liftHeight - 0.5);
            const sc = 0.85 + Math.sin(life * Math.PI) * 0.45;
            g.rings[r].scale.setScalar(sc);
          }
        } else {
          g.glowRingMat.color.setHex(0x548791);
          g.glowRingMat.emissive.setHex(0x1f4952);
          g.glowRingMat.emissiveIntensity = 0.35;
        }
      }

      // Step 2: Touch/proximity activation of Cooling Sluice Lever OR Cold Water Basin dip
      if (playerPos && !lavaBridgeSolidified) {
        const dSluice = Math.hypot(playerPos.x - sluicePos.x, playerPos.z - sluicePos.z);
        const dPool = Math.hypot(playerPos.x - poolPos.x, playerPos.z - poolPos.z);
        if (
          (dSluice <= 3.1 && Math.abs(playerPos.y - sluicePos.y) <= 2.4) ||
          (dPool <= 5.4 && Math.abs(playerPos.y - poolSurfaceY) <= 2.2)
        ) {
          activateCoolingSluice();
        } else if (
          lavaWarningCooldown <= 0 &&
          playerPos.z < -4.8 &&
          playerPos.z > -10.5 &&
          playerPos.y > 44.5 &&
          Math.abs(playerPos.x) < 4.5
        ) {
          pendingHint = 'Yuxarı yol lavadır! Əvvəlcə 46m Soyuq Su Hövzəsindəki Su Bəndini aç!';
          lavaWarningCooldown = 4.5;
        }
      }

      // Sluice wheel animation & upper bridge material pulse
      sluiceWheelGroup.rotation.z += clampedDt * (lavaBridgeSolidified ? 2.6 : 0.45);
      sluiceGemMat.emissiveIntensity = lavaBridgeSolidified
        ? 1.7 + Math.sin(elapsed * 5.2) * 0.3
        : 0.95 + Math.sin(elapsed * 3.1) * 0.25;
      sluiceHaloMat.opacity = lavaBridgeSolidified
        ? 0.22
        : 0.45 + Math.sin(elapsed * 4.0) * 0.18;

      applyUpperBridgeState(lavaBridgeSolidified, elapsed);

      // Flowing turquoise water & rising white steam clouds along solidified upper bridge
      if (lavaBridgeSolidified) {
        waterRibbonMat.opacity = 0.62 + Math.sin(elapsed * 4.8) * 0.12;
        for (let i = 0; i < bridgeSteamPuffs.length; i++) {
          const life = (elapsed * 0.55 + i / bridgeSteamPuffs.length) % 1;
          const stepT = (i + 0.5) / bridgeSteamPuffs.length;
          const px = Math.sin(elapsed * 1.4 + i * 1.9) * 2.1;
          const pz = THREE.MathUtils.lerp(upperZStart, upperZEnd, stepT);
          const basePy = THREE.MathUtils.lerp(upperYStart, upperYEnd, stepT);
          bridgeSteamPuffs[i].position.set(px, basePy + 0.35 + life * 2.8, pz);
          bridgeSteamPuffs[i].scale.setScalar(0.55 + Math.sin(life * Math.PI) * 0.85);
        }
      }

      // Refreshing Cold Water Basin mist & rising droplet animation
      const cooledBoost = lavaBridgeSolidified ? 1 : 0;
      coolMistRingMat.opacity = 0.32 + cooledBoost * 0.28 + Math.sin(elapsed * 3.6) * 0.1;
      coolMistRing.scale.setScalar(1 + Math.sin(elapsed * 2.5) * 0.04 + cooledBoost * 0.06);
      for (let d = 0; d < coolDroplets.length; d++) {
        const life = (elapsed * (0.45 + cooledBoost * 0.35) + d / coolDroplets.length) % 1;
        const a = (d / coolDroplets.length) * Math.PI * 2 + elapsed * 0.6;
        const r = 1.6 + (d % 3) * 0.55;
        coolDroplets[d].position.set(
          poolPos.x + Math.cos(a) * r,
          poolSurfaceY + 0.2 + life * (1.5 + cooledBoost * 1.3),
          poolPos.z + Math.sin(a) * r,
        );
        coolDroplets[d].scale.setScalar(0.65 + Math.sin(life * Math.PI) * (0.6 + cooledBoost * 0.4));
      }

      // Subtle sway on the 2 upper grapple rings
      grapple1Mesh.rotation.z = Math.sin(elapsed * 2.1) * 0.08;
      grapple2Mesh.rotation.z = Math.sin(elapsed * 2.1 + 1.4) * 0.08;

      // Ember Boulder physics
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
          Math.hypot(boulderMesh.position.x - poolPos.x, boulderMesh.position.z - poolPos.z) < 4.5 &&
          boulderMesh.position.y < poolSurfaceY + 2.8
        ) {
          boulderActive = false;
          boulderRedirected = false;
          boulderAge = 0;
          boulderMesh.visible = false;
          activateCoolingSluice();
        } else if (boulderAge > 16 || boulderMesh.position.y < -12) {
          boulderActive = false;
          boulderRedirected = false;
          boulderAge = 0;
          boulderMesh.visible = false;
        }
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
      lavaBridgeSolidified = false;
      lastLitLanternCount = 0;
      pendingHint = null;
      lavaWarningCooldown = 0;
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
      applyUpperBridgeState(false, 0);
      boulderActive = false;
      boulderRedirected = false;
      boulderAge = 0;
      boulderMesh.visible = false;
      finalBeaconLit = false;
      plugMesh.visible = true;
      celebrationBeam.visible = false;
      totemRig.update(0, false);
    },
  };
}
