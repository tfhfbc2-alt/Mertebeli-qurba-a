import * as THREE from 'three';
import type { MaterialLibrary } from '../materials';
import {
  createAncientLantern,
  createCheckpointStone,
  createGlowingBug,
  createLavaRuneBlock,
} from '../props';
import { LAVA_COOL_DURATION, isLavaStoneSafe, tickLavaCoolTimer } from '../rules';
import { LANDMARKS, getTerrainHeight } from '../terrain';
import type { BugCollectible, CheckpointData, PlatformBox, TongueCandidate, Vec3Like } from '../types';

export interface Chapter4Controller {
  group: THREE.Group;
  platforms: PlatformBox[];
  bugs: BugCollectible[];
  checkpoint: CheckpointData;
  sealGatePos: Vec3Like;
  readonly finalBeaconLit: boolean;
  getLavaCoolRemaining: () => number;
  getTongueCandidates: () => TongueCandidate[];
  handleTongueAction: (id: string) => { message: string | null; victoryTriggered?: boolean };
  spawnEmberBoulder: (origin: Vec3Like) => void;
  forceIgniteFinalBeacon: () => void;
  forceOpenSeal: () => void;
  update: (
    dt: number,
    elapsed: number,
    sealOpen: boolean,
    sealUnlockProgress?: number,
    lanternsLit?: readonly [boolean, boolean, boolean],
  ) => void;
  reset: () => void;
}

export function buildChapter4Zone(scene: THREE.Scene, mats: MaterialLibrary): Chapter4Controller {
  const group = new THREE.Group();
  const platforms: PlatformBox[] = [];
  const bugs: BugCollectible[] = [];

  // =========================================================================
  // CARVED RED-STONE CAUSEWAY & OBSIDIAN SEAL PORTAL
  // =========================================================================
  const bridgeStart = LANDMARKS.chapter4.redBridgeStart;
  const portalGroup = new THREE.Group();

  // Stepped red-stone causeway seated flush on the level (0, 36) entry plaza
  const causeway = new THREE.Mesh(new THREE.BoxGeometry(6.0, 0.72, 7.6), mats.redBridgeStone);
  causeway.position.set(bridgeStart.x, bridgeStart.y + 0.08, bridgeStart.z - 0.8);
  causeway.castShadow = true;
  causeway.receiveShadow = true;
  portalGroup.add(causeway);

  // Side parapet curbs & obsidian gateway pillars flanking the Seal Gate
  for (const side of [-1, 1]) {
    const curb = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.9, 7.6), mats.volcanoRock);
    curb.position.set(bridgeStart.x + side * 3.1, bridgeStart.y + 0.45, bridgeStart.z - 0.8);
    curb.castShadow = true;
    portalGroup.add(curb);

    const towerX = bridgeStart.x + side * 5.2;
    const towerY = getTerrainHeight(towerX, bridgeStart.z);
    const tower = new THREE.Mesh(new THREE.CylinderGeometry(0.78, 1.05, 6.8, 7), mats.volcanoRock);
    tower.position.set(towerX, towerY + 3.2, bridgeStart.z);
    tower.castShadow = true;
    tower.receiveShadow = true;
    portalGroup.add(tower);

    const cap = new THREE.Mesh(new THREE.CylinderGeometry(1.12, 0.84, 0.55, 7), mats.redBridgeStone);
    cap.position.set(towerX, towerY + 6.7, bridgeStart.z);
    portalGroup.add(cap);

    const brazier = new THREE.Mesh(new THREE.OctahedronGeometry(0.46, 0), mats.lava);
    brazier.position.set(towerX, towerY + 7.35, bridgeStart.z);
    portalGroup.add(brazier);
  }

  // Carved overarching gateway lintel
  const portalLintel = new THREE.Mesh(new THREE.BoxGeometry(11.6, 1.05, 1.75), mats.volcanoRock);
  portalLintel.position.set(bridgeStart.x, bridgeStart.y + 6.65, bridgeStart.z);
  portalLintel.castShadow = true;
  portalGroup.add(portalLintel);
  group.add(portalGroup);

  // Descending Seal Gate with 3 glowing lantern-seal medallions
  const sealClosedY = bridgeStart.y + 3.0;
  const sealOpenY = bridgeStart.y - 4.2;
  const sealGate = new THREE.Group();
  sealGate.position.set(bridgeStart.x, sealClosedY, bridgeStart.z);

  const sealDarkBasalt = new THREE.MeshStandardMaterial({ color: 0x45393d, roughness: 0.88 });
  const sealCrimsonRelief = new THREE.MeshStandardMaterial({ color: 0x7c3b34, roughness: 0.82 });

  const sealSlab = new THREE.Mesh(new THREE.BoxGeometry(9.2, 6.0, 1.15), sealDarkBasalt);
  sealSlab.castShadow = true;
  sealSlab.receiveShadow = true;
  sealGate.add(sealSlab);

  // Carved crimson recessed relief panels & horizontal basalt bands on the Seal Gate
  for (const px of [-2.4, 0, 2.4]) {
    const panel = new THREE.Mesh(new THREE.BoxGeometry(2.0, 4.4, 0.22), sealCrimsonRelief);
    panel.position.set(px, 0.1, 0.54);
    sealGate.add(panel);
  }
  for (const by of [-2.2, 2.4]) {
    const band = new THREE.Mesh(new THREE.BoxGeometry(9.35, 0.52, 1.38), mats.volcanoRock);
    band.position.set(0, by, 0);
    sealGate.add(band);
  }

  const runeCoreMats: THREE.MeshStandardMaterial[] = [];
  const runeCoreMeshes: THREE.Mesh[] = [];
  for (const rx of [-2.4, 0, 2.4]) {
    const runeFrame = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.62, 0.24, 6), mats.volcanoRock);
    runeFrame.rotation.x = Math.PI / 2;
    runeFrame.position.set(rx, 0.4, 0.66);
    sealGate.add(runeFrame);

    const runeCoreMat = new THREE.MeshStandardMaterial({
      color: 0x5d442b,
      emissive: 0x261708,
      emissiveIntensity: 0.14,
      roughness: 0.48,
      metalness: 0.35,
    });
    runeCoreMats.push(runeCoreMat);

    const runeCore = new THREE.Mesh(new THREE.OctahedronGeometry(0.34, 0), runeCoreMat);
    runeCore.position.set(rx, 0.4, 0.76);
    sealGate.add(runeCore);
    runeCoreMeshes.push(runeCore);
  }
  group.add(sealGate);

  const sealPlatform: PlatformBox = {
    id: 'c4_red_seal',
    minX: bridgeStart.x - 5.6,
    maxX: bridgeStart.x + 5.6,
    minY: bridgeStart.y - 1,
    maxY: bridgeStart.y + 6.2,
    minZ: bridgeStart.z - 0.9,
    maxZ: bridgeStart.z + 0.9,
    kind: 'solid',
    active: true,
  };
  platforms.push(sealPlatform);

  // Checkpoint stone seated on the level Red Bridge entry plaza south of the Seal Portal
  const cpStone = createCheckpointStone(mats);
  cpStone.group.position.set(-4.2, getTerrainHeight(-4.2, 51.2) - 0.05, 51.2);
  group.add(cpStone.group);
  const checkpoint: CheckpointData = {
    id: 'cp_ch4',
    zone: 'chapter4',
    position: { x: 0, y: getTerrainHeight(0, 51.2) + 0.25, z: 51.2 },
    activated: false,
    mesh: cpStone.group,
    gemMat: cpStone.gemMat,
  };

  // =========================================================================
  // 3 LEVEL VOLCANIC BASALT TERRACE LAVA RUNE BLOCKS + COOLING SWITCHES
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
  const switchSpecs = [
    { id: 'c4_sw_0', z: 35.5, sx: -6.4 },
    { id: 'c4_sw_1', z: 25.5, sx: 6.4 },
    { id: 'c4_sw_2', z: 15.5, sx: -6.4 },
  ];
  for (const spec of switchSpecs) {
    const platY = getTerrainHeight(0, spec.z);

    // Basalt curb rim seating each lava rune stone cleanly into its level volcanic terrace
    const basaltBed = new THREE.Mesh(new THREE.BoxGeometry(7.2, 0.9, 5.8), mats.volcanoRock);
    basaltBed.position.set(0, platY - 0.24, spec.z);
    basaltBed.receiveShadow = true;
    basaltBed.castShadow = true;
    group.add(basaltBed);

    const lavaRig = createLavaRuneBlock(6.2, 0.86, 4.9);
    lavaRig.group.position.set(0, platY + 0.16, spec.z);
    group.add(lavaRig.group);

    const platform: PlatformBox = {
      id: `lava_plat_${spec.id}`,
      minX: -3.25,
      maxX: 3.25,
      minY: platY - 1.0,
      maxY: platY + 0.62,
      minZ: spec.z - 2.5,
      maxZ: spec.z + 2.5,
      kind: 'lava_stone',
      active: true,
      coolTimer: 0,
    };
    platforms.push(platform);

    const swBaseY = getTerrainHeight(spec.sx, spec.z);
    const swFooting = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 1.15, 0.65, 7), mats.volcanoRock);
    swFooting.position.set(spec.sx, swBaseY + 0.25, spec.z);
    group.add(swFooting);

    const swPost = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.68, 3.5, 6), mats.volcanoRock);
    swPost.position.set(spec.sx, swBaseY + 1.85, spec.z);
    swPost.castShadow = true;
    group.add(swPost);

    const swMat = new THREE.MeshStandardMaterial({
      color: 0x5ce2e6,
      emissive: 0x1ca3b8,
      emissiveIntensity: 1.15,
      roughness: 0.22,
    });
    const switchMesh = new THREE.Mesh(new THREE.OctahedronGeometry(0.72, 0), swMat);
    switchMesh.position.set(spec.sx, swBaseY + 4.05, spec.z);
    group.add(switchMesh);

    lavaUnits.push({
      id: spec.id,
      switchPos: switchMesh.position.clone(),
      switchMesh,
      coreMat: lavaRig.coreMat,
      runeMat: lavaRig.runeMat,
      platform,
      coolTimer: 0,
    });
  }

  // Cold water pool & steam updraft
  const poolPos = LANDMARKS.chapter4.coldWaterPool;
  const beaconPos = LANDMARKS.chapter4.finalBeacon;
  const steamTopY = beaconPos.y + 4.8;
  const steamHeight = Math.max(12.5, steamTopY - poolPos.y);

  const poolRim = new THREE.Mesh(new THREE.TorusGeometry(3.6, 0.48, 8, 16), mats.stone);
  poolRim.rotation.x = Math.PI / 2;
  poolRim.position.set(poolPos.x, poolPos.y + 0.08, poolPos.z);
  group.add(poolRim);

  const poolWater = new THREE.Mesh(new THREE.CircleGeometry(3.45, 16), mats.coldPool);
  poolWater.rotation.x = -Math.PI / 2;
  poolWater.position.set(poolPos.x, poolPos.y + 0.02, poolPos.z);
  group.add(poolWater);

  const steamMat = new THREE.MeshBasicMaterial({
    color: 0xe8f9ff,
    transparent: true,
    opacity: 0.34,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const steamMesh = new THREE.Mesh(new THREE.CylinderGeometry(2.7, 3.2, steamHeight, 12, 1, true), steamMat);
  steamMesh.position.set(poolPos.x, poolPos.y + steamHeight * 0.5, poolPos.z);
  steamMesh.visible = false;
  group.add(steamMesh);

  const steamPlatform: PlatformBox = {
    id: 'c4_steam_updraft',
    minX: poolPos.x - 3.6,
    maxX: poolPos.x + 3.6,
    minY: poolPos.y - 0.5,
    maxY: steamTopY,
    minZ: poolPos.z - 3.6,
    maxZ: poolPos.z + 3.6,
    kind: 'steam_updraft',
    active: false,
  };
  platforms.push(steamPlatform);

  // Ember Boulder projectile thrown by boss
  const boulderMesh = new THREE.Mesh(
    new THREE.IcosahedronGeometry(0.95, 0),
    new THREE.MeshStandardMaterial({
      color: 0xff6b2b,
      emissive: 0xff3b00,
      emissiveIntensity: 1.45,
      roughness: 0.42,
    }),
  );
  boulderMesh.position.set(poolPos.x + 3.5, poolPos.y + 1, poolPos.z + 4);
  boulderMesh.castShadow = true;
  boulderMesh.visible = false;
  group.add(boulderMesh);

  // Final Beacon & Volcano Plug
  const beaconRig = createAncientLantern(mats);
  beaconRig.group.position.set(beaconPos.x, beaconPos.y, beaconPos.z);
  beaconRig.group.scale.setScalar(1.45);
  group.add(beaconRig.group);

  const plugMesh = new THREE.Mesh(
    new THREE.ConeGeometry(1.2, 1.85, 6),
    new THREE.MeshStandardMaterial({
      color: 0x5c362e,
      emissive: 0xff7034,
      emissiveIntensity: 0.5,
      roughness: 0.6,
    }),
  );
  plugMesh.position.set(beaconPos.x, beaconPos.y + 4.2, beaconPos.z);
  plugMesh.rotation.x = Math.PI;
  group.add(plugMesh);

  // 3 Chapter 4 glowing bugs
  const bugDefs: ReadonlyArray<[string, number, number, number]> = [
    ['c4_bug_1', -6.8, getTerrainHeight(-6.8, 30.5) + 1.8, 30.5],
    ['c4_bug_2', 7.5, getTerrainHeight(7.5, -1.5) + 1.7, -1.5],
    ['c4_bug_3', beaconPos.x, beaconPos.y + 2.4, beaconPos.z + 3.6],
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

  let boulderActive = false;
  let boulderRedirected = false;
  let boulderAge = 0;
  const boulderVel = new THREE.Vector3();
  let steamTimer = 0;
  let finalBeaconLit = false;

  const sealGatePos: Vec3Like = {
    x: bridgeStart.x,
    y: bridgeStart.y,
    z: bridgeStart.z,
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
    getLavaCoolRemaining: () => {
      let max = 0;
      for (const u of lavaUnits) {
        if (u.coolTimer > max) max = u.coolTimer;
      }
      return max;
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
          labelAz: 'Vulkan Qıfılı · Çıxar',
          active: true,
          range: 13,
        });
      }
      return list;
    },
    handleTongueAction: (id) => {
      if (lavaUnits.find((u) => u.id === id)) {
        for (const u of lavaUnits) {
          u.coolTimer = LAVA_COOL_DURATION;
          u.platform.coolTimer = LAVA_COOL_DURATION;
        }
        return { message: 'Lava daşları 14 saniyəlik soyudu — tez keç!' };
      }
      if (id === 'c4_ember_boulder' && boulderActive) {
        boulderRedirected = true;
        const dir = new THREE.Vector3(poolPos.x, poolPos.y + 0.8, poolPos.z).sub(boulderMesh.position);
        boulderVel.copy(dir.normalize().multiplyScalar(14.5));
        boulderVel.y = 3.6;
        return { message: 'Köz daşı soyuq su hovuzuna yönəldildi!' };
      }
      if (id === 'c4_volcano_plug' && !finalBeaconLit) {
        finalBeaconLit = true;
        plugMesh.visible = false;
        beaconRig.coreMat.color.setHex(0xfff09e);
        beaconRig.coreMat.emissiveIntensity = 2.6;
        beaconRig.beamMesh.visible = true;
        return {
          message: 'Final Mayakı oyandı — meşənin işığı qayıtdı!',
          victoryTriggered: true,
        };
      }
      return { message: null };
    },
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
      lanternsLit = sealOpen ? ([true, true, true] as const) : ([false, false, false] as const),
    ) => {
      const unlockProg = THREE.MathUtils.clamp(sealUnlockProgress, 0, 1);
      const isUnlocking = unlockProg > 0 && unlockProg < 1;

      for (let i = 0; i < runeCoreMats.length; i++) {
        const mat = runeCoreMats[i];
        const mesh = runeCoreMeshes[i];
        const lit = lanternsLit[i] || sealOpen;
        if (isUnlocking) {
          const localT = THREE.MathUtils.clamp((unlockProg - i * 0.16) / 0.32, 0, 1);
          if (localT > 0) {
            const surge = Math.sin(localT * Math.PI);
            mat.color.setHex(0xfff0a6);
            mat.emissive.setHex(0xffc940);
            mat.emissiveIntensity = 1.65 + localT * 0.95 + surge * 1.45 + Math.sin(elapsed * 10 - i * 1.2) * 0.18;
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

      sealPlatform.active = !sealOpen && unlockProg < 0.85;
      let targetSealY = sealClosedY;
      if (sealOpen) {
        targetSealY = sealOpenY;
      } else if (unlockProg >= 0.45) {
        const dropT = THREE.MathUtils.clamp((unlockProg - 0.45) / 0.55, 0, 1);
        const smoothDrop = dropT * dropT * (3 - 2 * dropT);
        targetSealY = THREE.MathUtils.lerp(sealClosedY, sealOpenY, smoothDrop);
      }
      sealGate.position.y = THREE.MathUtils.damp(sealGate.position.y, targetSealY, isUnlocking ? 6.5 : 4.5, dt);

      for (const u of lavaUnits) {
        u.coolTimer = tickLavaCoolTimer(u.coolTimer, dt);
        u.platform.coolTimer = u.coolTimer;
        if (isLavaStoneSafe(u.coolTimer)) {
          const warn = u.coolTimer < 3 ? Math.sin(elapsed * 16) * 0.5 + 0.5 : 0;
          u.coreMat.color.setHex(warn > 0.5 ? 0xb4562a : 0x3b6075);
          u.coreMat.emissive.setHex(warn > 0.5 ? 0xd94e14 : 0x1a485e);
          u.coreMat.emissiveIntensity = 0.28 + warn * 0.65;
          u.runeMat.emissive.setHex(warn > 0.5 ? 0xff7728 : 0x45c8d8);
          u.runeMat.emissiveIntensity = 0.35 + warn * 0.55;
        } else {
          const pulse = Math.sin(elapsed * 4.2) * 0.22;
          u.coreMat.color.setHex(0xff6b1a);
          u.coreMat.emissive.setHex(0xff3d00);
          u.coreMat.emissiveIntensity = 1.45 + pulse;
          u.runeMat.emissive.setHex(0xff741c);
          u.runeMat.emissiveIntensity = 0.95 + pulse * 0.7;
        }
        u.switchMesh.rotation.y = elapsed * 1.8;
      }

      if (boulderActive) {
        boulderAge += dt;
        boulderMesh.position.addScaledVector(boulderVel, dt);
        boulderVel.y -= 18 * dt;
        boulderMesh.rotation.x += dt * 4.5;
        boulderMesh.rotation.z += dt * 3.5;

        const floorY = getTerrainHeight(boulderMesh.position.x, boulderMesh.position.z) + 0.92;
        if (boulderMesh.position.y < floorY) {
          boulderMesh.position.y = floorY;
          boulderVel.y = 0;
          boulderVel.x *= Math.max(0, 1 - dt * 3.2);
          boulderVel.z *= Math.max(0, 1 - dt * 3.2);
          // If a redirected boulder stops short of the cold pool, allow redirecting it again
          if (boulderRedirected && Math.hypot(boulderVel.x, boulderVel.z) < 0.85) {
            boulderRedirected = false;
          }
        }
        if (
          Math.hypot(boulderMesh.position.x - poolPos.x, boulderMesh.position.z - poolPos.z) < 3.8 &&
          boulderMesh.position.y < poolPos.y + 2.4
        ) {
          boulderActive = false;
          boulderRedirected = false;
          boulderAge = 0;
          boulderMesh.visible = false;
          steamTimer = 14;
        } else if (boulderAge > 16 || boulderMesh.position.y < -12) {
          boulderActive = false;
          boulderRedirected = false;
          boulderAge = 0;
          boulderMesh.visible = false;
        }
      }

      if (steamTimer > 0) {
        steamTimer = Math.max(0, steamTimer - dt);
        steamMesh.visible = true;
        steamMesh.rotation.y = elapsed * 2.4;
        steamMat.opacity = 0.26 + Math.sin(elapsed * 10) * 0.08;
        steamPlatform.active = true;
      } else {
        steamMesh.visible = false;
        steamPlatform.active = false;
      }

      if (finalBeaconLit) {
        beaconRig.coreMesh.rotation.y = elapsed * 2;
      }
    },
    forceIgniteFinalBeacon: () => {
      finalBeaconLit = true;
      plugMesh.visible = false;
      beaconRig.coreMat.color.setHex(0xffec99);
      beaconRig.coreMat.emissiveIntensity = 2.6;
      beaconRig.beamMesh.visible = true;
    },
    forceOpenSeal: () => {
      sealGate.position.y = sealOpenY;
      sealPlatform.active = false;
      for (let i = 0; i < runeCoreMats.length; i++) {
        runeCoreMats[i].color.setHex(0xffe484);
        runeCoreMats[i].emissive.setHex(0xffb830);
        runeCoreMats[i].emissiveIntensity = 1.6;
        runeCoreMeshes[i].scale.setScalar(1.05);
      }
    },
    reset: () => {
      sealGate.position.y = sealClosedY;
      sealPlatform.active = true;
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
      boulderActive = false;
      boulderRedirected = false;
      boulderAge = 0;
      boulderMesh.visible = false;
      steamTimer = 0;
      steamMesh.visible = false;
      steamPlatform.active = false;
      finalBeaconLit = false;
      plugMesh.visible = true;
      beaconRig.coreMat.color.setHex(0x556452);
      beaconRig.coreMat.emissiveIntensity = 0.06;
      beaconRig.beamMesh.visible = false;
    },
  };
}
