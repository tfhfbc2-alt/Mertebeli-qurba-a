import * as THREE from 'three';
import type { ColliderRegistry } from '../collision';
import type { MaterialLibrary } from '../materials';
import {
  createAncientLantern,
  createCheckpointStone,
  createFrogPressurePlate,
  createGlowingBug,
  createStylizedTree,
  createTrampolineMushroom,
  triggerMushroomBounce,
  updateMushroomBounce,
} from '../props';
import { CHECKPOINT_COORDS, LANDMARKS, getTerrainHeight } from '../terrain';
import type { BugCollectible, CheckpointData, PlatformBox, TongueCandidate } from '../types';

export interface Chapter1Controller {
  group: THREE.Group;
  platforms: PlatformBox[];
  bugs: BugCollectible[];
  checkpoint: CheckpointData;
  lanternPos: THREE.Vector3;
  readonly lanternLit: boolean;
  readonly valleyGateOpen: boolean;
  readonly mushroomStep: number;
  readonly scaleUnlocked: boolean;
  readonly shortcutBridgeOpen: boolean;
  readonly rewardUnlocked: boolean;
  readonly requireFullTower: boolean;
  readonly activeObjectiveAz: string;
  readonly mushroomMeshes: readonly [THREE.Group, THREE.Group];
  triggerMushroomBounceById: (platformId: string) => string | null;
  consumePendingHint: () => string | null;
  getTongueCandidates: () => TongueCandidate[];
  handleTongueAction: (id: string) => string | null;
  canIgniteLantern: (isSquashed?: boolean) => { ok: boolean; hintAz: string | null };
  igniteLantern: (isSquashed?: boolean) => boolean;
  update: (dt: number, elapsed: number, playerPos: THREE.Vector3, isSquashed?: boolean) => void;
  reset: () => void;
}

const REQUIRE_FULL_TOWER_HINT_AZ = 'Fənəri yandırmaq üçün qülləni birləşdir (Shift)!';

export function buildChapter1Zone(
  scene: THREE.Scene,
  mats: MaterialLibrary,
  colliders?: ColliderRegistry,
): Chapter1Controller {
  const group = new THREE.Group();
  const platforms: PlatformBox[] = [];
  const bugs: BugCollectible[] = [];

  // =========================================================================
  // 0. CHECKPOINT STONE (GROUNDED ON NEW TERRAIN, ZERO LEGACY SHIFTS)
  // =========================================================================
  const cpCoord = CHECKPOINT_COORDS.find((c) => c.id === 'cp_ch1') ?? {
    id: 'cp_ch1',
    x: -46.5,
    z: 64.2,
  };
  const cpStoneX = cpCoord.x;
  const cpStoneZ = cpCoord.z;
  const cpStoneBaseY = getTerrainHeight(cpStoneX, cpStoneZ) - 0.12;
  const cpRespX = -47.8;
  const cpRespZ = 62.6;

  const cpStone = createCheckpointStone(mats);
  cpStone.group.position.set(cpStoneX, cpStoneBaseY, cpStoneZ);
  group.add(cpStone.group);
  colliders?.registerCylinder({
    id: 'c1_cp_stone',
    x: cpStoneX,
    z: cpStoneZ,
    radius: 0.95,
    minY: cpStoneBaseY - 0.2,
    maxY: cpStoneBaseY + 2.45,
    active: true,
    tag: 'chapter1',
  });

  const checkpoint: CheckpointData = {
    id: 'cp_ch1',
    zone: 'chapter1',
    position: { x: cpRespX, y: getTerrainHeight(cpRespX, cpRespZ) + 0.25, z: cpRespZ },
    activated: false,
    mesh: cpStone.group,
    gemMat: cpStone.gemMat,
  };

  // =========================================================================
  // STEP 1: HOLLOW-LOG TUNNEL CRAWL (Shift) + INNER TUNNEL LOCK + VALLEY GATE
  // =========================================================================
  const tunnelPos = LANDMARKS.chapter1.hollowLogTunnel; // (-58, 12.0, 52)
  const tunnelGroundY = getTerrainHeight(tunnelPos.x, tunnelPos.z);
  const tunnelGroup = new THREE.Group();

  // Curved hollow-log canopy aligned E-W on the dead-flat 12m terrace
  const logRoof = new THREE.Mesh(
    new THREE.CylinderGeometry(2.35, 2.48, 8.6, 12, 1, false, -Math.PI * 0.14, Math.PI * 1.28),
    mats.bark,
  );
  logRoof.rotation.z = Math.PI / 2;
  logRoof.position.set(tunnelPos.x, tunnelGroundY + 1.52, tunnelPos.z);
  logRoof.castShadow = true;
  logRoof.receiveShadow = true;
  tunnelGroup.add(logRoof);

  // Carved bark doorway collars & mossy eyebrow tufts at East & West mouths
  const collarGeo = new THREE.TorusGeometry(2.38, 0.26, 7, 14, Math.PI * 1.12);
  for (const endX of [-4.15, 4.15]) {
    const collar = new THREE.Mesh(collarGeo, mats.bark);
    collar.rotation.y = Math.PI / 2;
    collar.rotation.z = -Math.PI * 0.06;
    collar.position.set(tunnelPos.x + endX, tunnelGroundY + 1.52, tunnelPos.z);
    collar.castShadow = true;
    tunnelGroup.add(collar);

    for (let m = -2; m <= 2; m++) {
      const a = Math.PI * 0.5 + m * 0.32;
      const tuft = new THREE.Mesh(
        new THREE.DodecahedronGeometry(0.42 + (Math.abs(m) % 2) * 0.12, 0),
        m % 2 === 0 ? mats.leafBright : mats.leafCanopy,
      );
      tuft.scale.set(0.85, 0.58, 1.05);
      tuft.position.set(
        tunnelPos.x + endX + (endX > 0 ? 0.14 : -0.14),
        tunnelGroundY + 1.52 + Math.sin(a) * 2.42,
        tunnelPos.z + Math.cos(a) * 2.38,
      );
      tunnelGroup.add(tuft);
    }
  }

  // Moss cushions along the top ridge of the fallen log
  for (const mx of [-2.4, -0.5, 1.5, 2.9]) {
    const mossCap = new THREE.Mesh(new THREE.DodecahedronGeometry(0.75, 0), mats.leafCanopy);
    mossCap.scale.set(1.4, 0.36, 1.15);
    mossCap.position.set(tunnelPos.x + mx, tunnelGroundY + 3.88, tunnelPos.z + mx * 0.12);
    tunnelGroup.add(mossCap);
  }

  // Sculpted natural mossy-boulder cliff flanks (zero raw grey boxes)
  const rockGeo = new THREE.IcosahedronGeometry(1, 1);
  const mossCapGeo = new THREE.DodecahedronGeometry(1, 0);
  const flankSpecs: ReadonlyArray<{
    side: -1 | 1;
    boulders: ReadonlyArray<[number, number, number, number, number, boolean]>;
  }> = [
    {
      side: -1,
      boulders: [
        [-2.7, -3.7, 2.1, 1.75, 1.9, false],
        [0.0, -4.1, 2.6, 2.25, 2.3, true],
        [2.7, -3.6, 2.0, 1.7, 1.85, false],
        [-0.9, -5.2, 1.9, 1.35, 1.7, true],
      ],
    },
    {
      side: 1,
      boulders: [
        [-2.6, 3.7, 2.05, 1.7, 1.85, true],
        [0.2, 4.1, 2.55, 2.2, 2.25, false],
        [2.8, 3.6, 2.1, 1.75, 1.9, true],
        [1.1, 5.1, 1.85, 1.35, 1.65, false],
      ],
    },
  ];

  for (const flank of flankSpecs) {
    const wz = tunnelPos.z + flank.side * 4.4;
    const wy = getTerrainHeight(tunnelPos.x, wz);

    for (let i = 0; i < flank.boulders.length; i++) {
      const [bx, bz, sx, sy, sz, dark] = flank.boulders[i];
      const worldX = tunnelPos.x + bx;
      const worldZ = tunnelPos.z + bz;
      const baseY = getTerrainHeight(worldX, worldZ) - 0.12;

      const boulder = new THREE.Mesh(rockGeo, dark ? mats.darkStone : mats.stone);
      boulder.scale.set(sx, sy, sz);
      boulder.rotation.set(i * 0.45, i * 1.1, i * 0.3);
      boulder.position.set(worldX, baseY + sy * 0.62, worldZ);
      boulder.castShadow = true;
      boulder.receiveShadow = true;
      tunnelGroup.add(boulder);

      const cap = new THREE.Mesh(mossCapGeo, i % 2 === 0 ? mats.leafCanopy : mats.leafBright);
      cap.scale.set(sx * 0.86, sy * 0.34, sz * 0.84);
      cap.position.set(worldX, baseY + sy * 1.28, worldZ);
      cap.receiveShadow = true;
      tunnelGroup.add(cap);
    }

    // Natural root buttress arching from log into the flank boulders
    const root = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.52, 3.4, 7), mats.bark);
    root.position.set(tunnelPos.x + flank.side * 0.4, wy + 1.25, tunnelPos.z + flank.side * 2.85);
    root.rotation.x = flank.side * 0.68;
    root.castShadow = true;
    tunnelGroup.add(root);

    const wallId = flank.side < 0 ? 'c1_tunnel_wall_north' : 'c1_tunnel_wall_south';
    const wallBox: PlatformBox = {
      id: wallId,
      minX: tunnelPos.x - 4.2,
      maxX: tunnelPos.x + 4.2,
      minY: wy - 1.0,
      maxY: wy + 3.4,
      minZ: wz - 2.0,
      maxZ: wz + 2.0,
      kind: 'solid',
      active: true,
    };
    platforms.push(wallBox);
    colliders?.registerBox({
      id: wallId,
      minX: wallBox.minX,
      maxX: wallBox.maxX,
      minY: wallBox.minY,
      maxY: wallBox.maxY,
      minZ: wallBox.minZ,
      maxZ: wallBox.maxZ,
      active: true,
      tag: 'chapter1',
    });
  }
  group.add(tunnelGroup);

  // Low ceiling enforces Shift-squash crawl through the hollow log
  platforms.push({
    id: 'c1_tunnel_ceiling',
    minX: tunnelPos.x - 4.1,
    maxX: tunnelPos.x + 4.1,
    minY: tunnelGroundY + 1.56,
    maxY: tunnelGroundY + 3.85,
    minZ: tunnelPos.z - 2.6,
    maxZ: tunnelPos.z + 2.6,
    kind: 'ceiling',
    active: true,
  });

  // Stepping tree stump beside East mouth (lets player hop onto hollow-log roof for c1_bug_1)
  const stumpX = tunnelPos.x + 5.2;
  const stumpZ = tunnelPos.z - 2.7;
  const stumpBaseY = getTerrainHeight(stumpX, stumpZ) - 0.12;
  const stump = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 1.18, 2.2, 8), mats.bark);
  stump.position.set(stumpX, stumpBaseY + 1.02, stumpZ);
  stump.castShadow = true;
  stump.receiveShadow = true;
  group.add(stump);
  platforms.push({
    id: 'c1_stump',
    minX: stumpX - 1.05,
    maxX: stumpX + 1.05,
    minY: stumpBaseY - 0.4,
    maxY: stumpBaseY + 2.12,
    minZ: stumpZ - 1.05,
    maxZ: stumpZ + 1.05,
    kind: 'solid',
    active: true,
  });
  colliders?.registerCylinder({
    id: 'c1_stump',
    x: stumpX,
    z: stumpZ,
    radius: 1.05,
    minY: stumpBaseY - 0.2,
    maxY: stumpBaseY + 2.0,
    active: true,
    tag: 'chapter1',
  });

  // Inner Tunnel Lock (c1_tunnel_lock) seated just beyond West mouth at (-62.8, 52.8)
  const lockX = -62.8;
  const lockZ = 52.8;
  const lockBaseY = getTerrainHeight(lockX, lockZ) - 0.12;
  const lockGroup = new THREE.Group();
  lockGroup.position.set(lockX, lockBaseY, lockZ);

  const lockPedestal = new THREE.Mesh(new THREE.CylinderGeometry(0.56, 0.72, 1.1, 8), mats.stone);
  lockPedestal.position.y = 0.55;
  lockPedestal.castShadow = true;
  lockPedestal.receiveShadow = true;
  lockGroup.add(lockPedestal);

  const lockCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.62, 0.2, 8), mats.wood);
  lockCollar.position.y = 1.12;
  lockGroup.add(lockCollar);

  const lockWheelGroup = new THREE.Group();
  lockWheelGroup.position.set(0, 1.48, 0);
  const lockRingMat = new THREE.MeshStandardMaterial({
    color: 0x3ef1cf,
    emissive: 0x1bd6c4,
    emissiveIntensity: 1.15,
    roughness: 0.22,
    metalness: 0.25,
  });
  const lockWheel = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.08, 7, 16), mats.wood);
  lockWheel.rotation.y = Math.PI * 0.25;
  lockWheelGroup.add(lockWheel);
  const lockRuneCore = new THREE.Mesh(new THREE.OctahedronGeometry(0.28, 0), lockRingMat);
  lockWheelGroup.add(lockRuneCore);
  for (let s = 0; s < 4; s++) {
    const spoke = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.86, 5), mats.bark);
    spoke.rotation.z = (s / 4) * Math.PI;
    lockWheelGroup.add(spoke);
  }
  lockGroup.add(lockWheelGroup);

  const lockHaloMat = new THREE.MeshBasicMaterial({
    color: 0x4ef7e2,
    transparent: true,
    opacity: 0.62,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const lockHalo = new THREE.Mesh(new THREE.RingGeometry(0.75, 0.96, 20), lockHaloMat);
  lockHalo.rotation.x = -Math.PI / 2;
  lockHalo.position.y = 0.16;
  lockGroup.add(lockHalo);
  group.add(lockGroup);

  const lockTargetPos = new THREE.Vector3(lockX, lockBaseY + 1.5, lockZ);
  colliders?.registerCylinder({
    id: 'c1_tunnel_lock_post',
    x: lockX,
    z: lockZ,
    radius: 0.68,
    minY: lockBaseY - 0.1,
    maxY: lockBaseY + 1.75,
    active: true,
    tag: 'chapter1',
  });

  // Solid Mushroom Valley Timber Gate (c1_valley_gate) guarding entry ramp (-64.2, 49.8)
  const gateX = -64.2;
  const gateZ = 49.8;
  const gateBaseY = getTerrainHeight(gateX, gateZ) - 0.12;
  const gateYaw = Math.atan2(-3.4, -5.4); // Aligned perpendicular to valley ramp (-63.8,50.6 -> -67.2,45.2)

  const gateGroup = new THREE.Group();
  gateGroup.position.set(gateX, gateBaseY, gateZ);
  gateGroup.rotation.y = gateYaw;

  const postPositions: ReadonlyArray<[number, string]> = [
    [-2.55, 'c1_gate_post_l'],
    [2.55, 'c1_gate_post_r'],
  ];
  for (const [px, colId] of postPositions) {
    const gPost = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.4, 3.8, 7), mats.bark);
    gPost.position.set(px, 1.9, 0);
    gPost.castShadow = true;
    gPost.receiveShadow = true;
    gateGroup.add(gPost);

    const capStone = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.34, 0.76), mats.stone);
    capStone.position.set(px, 3.82, 0);
    gateGroup.add(capStone);

    const worldPost = new THREE.Vector3(px, 0, 0).applyAxisAngle(new THREE.Vector3(0, 1, 0), gateYaw);
    colliders?.registerCylinder({
      id: colId,
      x: gateX + worldPost.x,
      z: gateZ + worldPost.z,
      radius: 0.44,
      minY: gateBaseY - 0.2,
      maxY: gateBaseY + 3.9,
      active: true,
      tag: 'chapter1',
    });
  }

  // Overhead rustic crossbeam uniting the twin gateposts
  const gateHeader = new THREE.Mesh(new THREE.BoxGeometry(5.8, 0.46, 0.56), mats.bark);
  gateHeader.position.set(0, 3.55, 0);
  gateHeader.castShadow = true;
  gateGroup.add(gateHeader);

  const gateSealMat = new THREE.MeshStandardMaterial({
    color: 0xffb84d,
    emissive: 0xe6841c,
    emissiveIntensity: 0.95,
    roughness: 0.28,
  });
  const gateSealGem = new THREE.Mesh(new THREE.OctahedronGeometry(0.34, 0), gateSealMat);
  gateSealGem.position.set(0, 3.58, 0.34);
  gateGroup.add(gateSealGem);

  // Twin swinging timber gate leaves
  const gateLeafLeft = new THREE.Group();
  gateLeafLeft.position.set(-2.35, 0, 0);
  const gateLeafRight = new THREE.Group();
  gateLeafRight.position.set(2.35, 0, 0);

  for (const [leaf, dir] of [
    [gateLeafLeft, 1],
    [gateLeafRight, -1],
  ] as const) {
    for (let p = 0; p < 5; p++) {
      const picket = new THREE.Mesh(new THREE.BoxGeometry(0.38, 2.95, 0.24), mats.wood);
      picket.position.set(dir * (0.28 + p * 0.45), 1.52, 0);
      picket.castShadow = true;
      picket.receiveShadow = true;
      leaf.add(picket);
    }
    for (const ry of [0.85, 2.25]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(2.25, 0.24, 0.32), mats.bark);
      rail.position.set(dir * 1.15, ry, 0);
      leaf.add(rail);
    }
    gateGroup.add(leaf);
  }
  group.add(gateGroup);

  const valleyGatePlatform: PlatformBox = {
    id: 'c1_valley_gate',
    minX: gateX - 2.6,
    maxX: gateX + 2.6,
    minY: gateBaseY - 0.5,
    maxY: gateBaseY + 3.5,
    minZ: gateZ - 1.35,
    maxZ: gateZ + 1.35,
    kind: 'solid',
    active: true,
  };
  platforms.push(valleyGatePlatform);
  colliders?.registerBox({
    id: 'c1_valley_gate',
    minX: valleyGatePlatform.minX,
    maxX: valleyGatePlatform.maxX,
    minY: valleyGatePlatform.minY,
    maxY: valleyGatePlatform.maxY,
    minZ: valleyGatePlatform.minZ,
    maxZ: valleyGatePlatform.maxZ,
    active: true,
    tag: 'chapter1',
  });

  // =========================================================================
  // STEP 2: MUSHROOM VALLEY — 2 ELASTIC MUSHROOMS IN ORDER (1 -> 2)
  //         + COUNTERWEIGHT SCALE LIFT PLATFORM (createFrogPressurePlate BASE)
  // =========================================================================
  const valleyRimCoords: ReadonlyArray<[number, number, number]> = [
    [-62.5, 38.5, 1.15],
    [-65.0, 33.2, 1.35],
    [-71.5, 32.4, 1.25],
    [-77.2, 36.2, 1.3],
    [-77.8, 45.8, 1.18],
    [-71.2, 50.8, 1.28],
  ];
  for (let i = 0; i < valleyRimCoords.length; i++) {
    const [rx, rz, sc] = valleyRimCoords[i];
    const ry = getTerrainHeight(rx, rz) - 0.12;
    const rimStone = new THREE.Mesh(rockGeo, i % 2 === 0 ? mats.stone : mats.darkStone);
    rimStone.scale.set(sc * 1.25, sc * 0.58, sc * 1.05);
    rimStone.rotation.set(0.2, i * 1.05, 0.15);
    rimStone.position.set(rx, ry + sc * 0.34, rz);
    rimStone.receiveShadow = true;
    rimStone.castShadow = true;
    group.add(rimStone);

    const rimMoss = new THREE.Mesh(mossCapGeo, mats.leafBright);
    rimMoss.scale.set(sc * 0.92, sc * 0.22, sc * 0.8);
    rimMoss.position.set(rx, ry + sc * 0.64, rz);
    group.add(rimMoss);

    colliders?.registerSphere({
      id: `c1_valley_rock_${i}`,
      x: rx,
      y: ry + sc * 0.4,
      z: rz,
      radius: sc * 1.05,
      active: true,
      tag: 'chapter1',
    });
  }

  // Trampoline Mushroom 1 & 2 grounded at getTerrainHeight(x, z) - 0.12
  const tramp1Landmark = LANDMARKS.chapter1.trampoline1; // (-67.4, 7.10, 43.2)
  const tramp1GroundY = getTerrainHeight(tramp1Landmark.x, tramp1Landmark.z);
  const tramp1Mesh = createTrampolineMushroom(mats);
  tramp1Mesh.position.set(tramp1Landmark.x, tramp1GroundY - 0.12, tramp1Landmark.z);
  group.add(tramp1Mesh);

  const tramp2Landmark = LANDMARKS.chapter1.trampoline2; // (-71.8, 7.09, 39.4)
  const tramp2GroundY = getTerrainHeight(tramp2Landmark.x, tramp2Landmark.z);
  const tramp2Mesh = createTrampolineMushroom(mats);
  tramp2Mesh.position.set(tramp2Landmark.x, tramp2GroundY - 0.12, tramp2Landmark.z);
  group.add(tramp2Mesh);

  // Glowing step-order rune rings & floating crystal count pips around Pad 1 & Pad 2
  const createOrderRing = (
    x: number,
    y: number,
    z: number,
    pipCount: number,
  ): { ringMat: THREE.MeshBasicMaterial; pipMat: THREE.MeshStandardMaterial; pipsGroup: THREE.Group } => {
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x3ef1cf,
      transparent: true,
      opacity: 0.78,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const ring = new THREE.Mesh(new THREE.RingGeometry(1.75, 2.18, 24), ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(x, y + 0.08, z);
    group.add(ring);

    const pipMat = new THREE.MeshStandardMaterial({
      color: 0x62f6ec,
      emissive: 0x20d6cc,
      emissiveIntensity: 1.0,
      roughness: 0.2,
    });
    const pipsGroup = new THREE.Group();
    pipsGroup.position.set(x, y + 2.35, z);
    for (let p = 0; p < pipCount; p++) {
      const offset = (p - (pipCount - 1) * 0.5) * 0.62;
      const pip = new THREE.Mesh(new THREE.OctahedronGeometry(0.22, 0), pipMat);
      pip.position.set(offset, 0, 0);
      pipsGroup.add(pip);
    }
    group.add(pipsGroup);
    return { ringMat, pipMat, pipsGroup };
  };

  const pad1Visual = createOrderRing(tramp1Landmark.x, tramp1GroundY, tramp1Landmark.z, 1);
  const pad2Visual = createOrderRing(tramp2Landmark.x, tramp2GroundY, tramp2Landmark.z, 2);

  const tramp1Plat: PlatformBox = {
    id: 'c1_mush_1',
    minX: tramp1Landmark.x - 1.9,
    maxX: tramp1Landmark.x + 1.9,
    minY: tramp1GroundY - 0.5,
    maxY: tramp1GroundY + 1.52,
    minZ: tramp1Landmark.z - 1.9,
    maxZ: tramp1Landmark.z + 1.9,
    kind: 'trampoline',
    bounceVy: 15.2,
    active: true,
    mesh: tramp1Mesh,
  };
  platforms.push(tramp1Plat);
  // Stem sphere collider prevents walking through stem while letting player jump cleanly onto cap
  colliders?.registerSphere({
    id: 'c1_mush_1_stem',
    x: tramp1Landmark.x,
    y: tramp1GroundY + 0.55,
    z: tramp1Landmark.z,
    radius: 0.72,
    active: true,
    tag: 'chapter1',
  });

  const tramp2Plat: PlatformBox = {
    id: 'c1_mush_2',
    minX: tramp2Landmark.x - 1.9,
    maxX: tramp2Landmark.x + 1.9,
    minY: tramp2GroundY - 0.5,
    maxY: tramp2GroundY + 1.52,
    minZ: tramp2Landmark.z - 1.9,
    maxZ: tramp2Landmark.z + 1.9,
    kind: 'trampoline',
    bounceVy: 15.8,
    active: true,
    mesh: tramp2Mesh,
  };
  platforms.push(tramp2Plat);
  colliders?.registerSphere({
    id: 'c1_mush_2_stem',
    x: tramp2Landmark.x,
    y: tramp2GroundY + 0.55,
    z: tramp2Landmark.z,
    radius: 0.72,
    active: true,
    tag: 'chapter1',
  });

  // Counterweight Scale Lift Platform at LANDMARKS.chapter1.scaleLift (-80, 30, 12m -> 18.4m)
  // Positioned clear of island.ts ch1_frog_tower (-83.2, 27.0) with createFrogPressurePlate visual base!
  const lanternLandmark = LANDMARKS.chapter1.lantern1; // (-86, 18.0, 22)
  const liftX = -79.4;
  const liftZ = 27.8;
  const liftGroundY = getTerrainHeight(liftX, liftZ);
  const liftMinY = liftGroundY + 0.36; // ~12.26m resting on pressure plate base
  const liftMaxY = lanternLandmark.y + 0.4; // ~18.4m matching Fortress Cliff
  const liftSpan = Math.max(5.5, liftMaxY - liftMinY);

  // Frog Pressure Plate visual base directly beneath the Scale Lift
  const pressurePlate = createFrogPressurePlate(mats);
  pressurePlate.group.position.set(liftX, liftGroundY - 0.12, liftZ);
  pressurePlate.group.scale.setScalar(1.38);
  group.add(pressurePlate.group);

  // Sturdy timber counterweight tower post & overhead balance beam at (-76.8, 30.6)
  const postX = -76.8;
  const postZ = 30.6;
  const postGroundY = getTerrainHeight(postX, postZ) - 0.12;
  const postHeight = liftSpan + 5.2;
  const postMesh = new THREE.Mesh(new THREE.BoxGeometry(1.15, postHeight, 1.15), mats.bark);
  postMesh.position.set(postX, postGroundY + postHeight * 0.5, postZ);
  postMesh.castShadow = true;
  postMesh.receiveShadow = true;
  group.add(postMesh);
  colliders?.registerBox({
    id: 'c1_scale_post',
    minX: postX - 0.65,
    maxX: postX + 0.65,
    minY: postGroundY,
    maxY: postGroundY + postHeight,
    minZ: postZ - 0.65,
    maxZ: postZ + 0.65,
    active: true,
    tag: 'chapter1',
  });

  const beamYaw = Math.atan2(liftX - postX, liftZ - postZ);
  const beamPivot = new THREE.Group();
  beamPivot.position.set(postX, liftMaxY + 2.5, postZ);
  beamPivot.rotation.y = beamYaw;
  const beamMesh = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.58, 9.2), mats.wood);
  beamMesh.castShadow = true;
  beamPivot.add(beamMesh);
  group.add(beamPivot);

  // Hanging stone counterweight basket on opposite side of the balance beam
  const weightX = postX - (liftX - postX) * 0.88;
  const weightZ = postZ - (liftZ - postZ) * 0.88;
  const weightBasket = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.78, 1.35, 8), mats.darkStone);
  weightBasket.castShadow = true;
  group.add(weightBasket);

  // Walkable wooden lift platform with glowing cyan trim rails
  const liftGroup = new THREE.Group();
  const liftDeck = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.48, 4.2), mats.wood);
  liftDeck.castShadow = true;
  liftDeck.receiveShadow = true;
  liftGroup.add(liftDeck);

  const liftRuneMat = new THREE.MeshStandardMaterial({
    color: 0x3ef1cf,
    emissive: 0x16c4a8,
    emissiveIntensity: 0.35,
    roughness: 0.3,
  });
  for (const sx of [-1.95, 1.95]) {
    const corner = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.62, 0.28), liftRuneMat);
    corner.position.set(sx, 0.14, -1.95);
    liftGroup.add(corner);
    const corner2 = corner.clone();
    corner2.position.set(sx, 0.14, 1.95);
    liftGroup.add(corner2);
  }
  liftGroup.position.set(liftX, liftMinY - 0.24, liftZ);
  group.add(liftGroup);

  // Counterweight ropes
  const ropeGeo = new THREE.CylinderGeometry(0.08, 0.08, 1, 6);
  const ropeMat = new THREE.MeshStandardMaterial({ color: 0x8f7349, roughness: 0.92, metalness: 0.02 });
  const weightRope = new THREE.Mesh(ropeGeo, ropeMat);
  const liftRope = new THREE.Mesh(ropeGeo, ropeMat);
  group.add(weightRope, liftRope);

  const liftPlatform: PlatformBox = {
    id: 'c1_lift',
    minX: liftX - 2.1,
    maxX: liftX + 2.1,
    minY: liftMinY - 0.48,
    maxY: liftMinY,
    minZ: liftZ - 2.1,
    maxZ: liftZ + 2.1,
    kind: 'lift',
    active: true,
    mesh: liftGroup,
  };
  platforms.push(liftPlatform);

  // Upper wooden catwalk connecting raised Scale Lift top -> Fortress Cliff edge (-80.2, 25.4 -> -82.4, 23.0)
  // Cleanly avoids ch1_frog_tower at (-83.2, 27.0)
  const catStart = new THREE.Vector3(-80.2, liftMaxY - 0.16, 25.6);
  const catEnd = new THREE.Vector3(-82.4, lanternLandmark.y + 0.05, 22.9);
  const catLen = catStart.distanceTo(catEnd);
  const catMid = new THREE.Vector3().addVectors(catStart, catEnd).multiplyScalar(0.5);
  const catDeck = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.36, catLen + 0.9), mats.wood);
  catDeck.position.copy(catMid);
  catDeck.lookAt(catEnd);
  catDeck.castShadow = true;
  catDeck.receiveShadow = true;
  group.add(catDeck);

  // Catwalk support pilings grounded into cliff slope
  for (const [cx, cz, idx] of [
    [-80.2, 25.6, 0],
    [-81.3, 24.2, 1],
  ] as const) {
    const gy = getTerrainHeight(cx, cz) - 0.4;
    const h = Math.max(1.2, catMid.y - gy);
    const piling = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.32, h, 6), mats.bark);
    piling.position.set(cx, gy + h * 0.5, cz);
    piling.castShadow = true;
    group.add(piling);
    colliders?.registerCylinder({
      id: `c1_catwalk_post_${idx}`,
      x: cx,
      z: cz,
      radius: 0.34,
      minY: gy,
      maxY: gy + h - 0.25,
      active: true,
      tag: 'chapter1',
    });
  }

  for (let i = 0; i < 3; i++) {
    const t = i / 2;
    const sx = THREE.MathUtils.lerp(catStart.x, catEnd.x, t);
    const sy = THREE.MathUtils.lerp(catStart.y, catEnd.y, t);
    const sz = THREE.MathUtils.lerp(catStart.z, catEnd.z, t);
    platforms.push({
      id: `c1_upper_catwalk_${i}`,
      minX: sx - 1.9,
      maxX: sx + 1.9,
      minY: sy - 0.8,
      maxY: sy + 0.2,
      minZ: sz - 1.9,
      maxZ: sz + 1.9,
      kind: 'solid',
      active: true,
    });
  }

  // =========================================================================
  // STEP 3: FORTRESS LANTERN 1 (-86, 22 -> 18.0m) + OPTIONAL SHORTCUT ROPE
  // =========================================================================
  const lanternGroundY = getTerrainHeight(lanternLandmark.x, lanternLandmark.z);
  const lanternPos = new THREE.Vector3(lanternLandmark.x, lanternGroundY, lanternLandmark.z);
  const lanternRig = createAncientLantern(mats);
  lanternRig.group.position.set(lanternLandmark.x, lanternGroundY - 0.12, lanternLandmark.z);
  group.add(lanternRig.group);
  colliders?.registerCylinder({
    id: 'c1_lantern_pillar',
    x: lanternLandmark.x,
    z: lanternLandmark.z,
    radius: 0.95,
    minY: lanternGroundY - 0.2,
    maxY: lanternGroundY + 4.4,
    active: true,
    tag: 'chapter1',
  });

  // Optional Fallen-Log Shortcut Bridge (pulled via c1_bridge_rope OR auto-unlocked on Lantern 1)
  const shortcutStart = new THREE.Vector3(-81.8, getTerrainHeight(-81.8, 22.8) - 0.05, 22.8);
  const shortcutEnd = new THREE.Vector3(-53.0, getTerrainHeight(-53.0, 56.5) + 0.05, 56.5);
  const shortcutLen = shortcutStart.distanceTo(shortcutEnd);
  const shortcutMid = new THREE.Vector3().addVectors(shortcutStart, shortcutEnd).multiplyScalar(0.5);
  const shortcutDir = new THREE.Vector3().subVectors(shortcutEnd, shortcutStart).normalize();

  const shortcutVisual = new THREE.Group();
  const shortcutLog = new THREE.Mesh(new THREE.CylinderGeometry(1.12, 1.32, shortcutLen, 8), mats.bark);
  shortcutLog.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), shortcutDir);
  shortcutLog.position.copy(shortcutMid);
  shortcutLog.castShadow = true;
  shortcutLog.receiveShadow = true;
  shortcutVisual.add(shortcutLog);
  shortcutVisual.visible = false;
  group.add(shortcutVisual);

  // Pullable shortcut bridge rope post near Fortress Cliff edge (-81.8, 22.8)
  const ropePostX = -81.8;
  const ropePostZ = 22.8;
  const ropePostY = getTerrainHeight(ropePostX, ropePostZ) - 0.12;
  const ropePost = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.36, 1.9, 7), mats.bark);
  ropePost.position.set(ropePostX, ropePostY + 0.95, ropePostZ);
  ropePost.castShadow = true;
  group.add(ropePost);
  const ropeKnotMat = new THREE.MeshStandardMaterial({
    color: 0xf7b841,
    emissive: 0xd97d1a,
    emissiveIntensity: 0.78,
    roughness: 0.35,
  });
  const ropeKnot = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.09, 6, 12), ropeKnotMat);
  ropeKnot.position.set(ropePostX, ropePostY + 1.65, ropePostZ);
  group.add(ropeKnot);
  const bridgeRopePos = new THREE.Vector3(ropePostX, ropePostY + 1.65, ropePostZ);
  colliders?.registerCylinder({
    id: 'c1_bridge_rope_post',
    x: ropePostX,
    z: ropePostZ,
    radius: 0.42,
    minY: ropePostY - 0.1,
    maxY: ropePostY + 1.95,
    active: true,
    tag: 'chapter1',
  });

  const shortcutPlatforms: PlatformBox[] = [];
  for (let i = 0; i < 8; i++) {
    const t = i / 7;
    const sx = THREE.MathUtils.lerp(shortcutStart.x, shortcutEnd.x, t);
    const sy = THREE.MathUtils.lerp(shortcutStart.y, shortcutEnd.y, t);
    const sz = THREE.MathUtils.lerp(shortcutStart.z, shortcutEnd.z, t);
    const p: PlatformBox = {
      id: `c1_shortcut_${i}`,
      minX: sx - 2.6,
      maxX: sx + 2.6,
      minY: sy - 1.1,
      maxY: sy + 0.55,
      minZ: sz - 2.6,
      maxZ: sz + 2.6,
      kind: 'solid',
      active: false,
    };
    shortcutPlatforms.push(p);
    platforms.push(p);
  }

  // Curated framing accent trees — grounded cleanly on flat terrain, registered as cylinder colliders
  const treeCoords: ReadonlyArray<[number, number, number]> = [
    [-39.5, 57.0, 1.42],
    [-52.0, 68.5, 1.36],
    [-68.5, 62.5, 1.5],
    [-81.5, 50.5, 1.4],
    [-94.5, 26.5, 1.48],
  ];
  treeCoords.forEach(([tx, tz, sc], idx) => {
    const ty = getTerrainHeight(tx, tz) - 0.12;
    const tr = createStylizedTree(mats, sc);
    tr.position.set(tx, ty, tz);
    group.add(tr);
    colliders?.registerCylinder({
      id: `c1_tree_${idx}`,
      x: tx,
      z: tz,
      radius: 0.65 * sc,
      minY: ty,
      maxY: ty + 7.5 * sc,
      active: true,
      tag: 'chapter1',
    });
  });

  // 3 Chapter 1 glowing bugs
  const bugDefs: ReadonlyArray<[string, number, number, number]> = [
    ['c1_bug_1', tunnelPos.x, tunnelGroundY + 4.35, tunnelPos.z],
    [
      'c1_bug_2',
      (tramp1Landmark.x + tramp2Landmark.x) * 0.5,
      Math.max(tramp1GroundY, tramp2GroundY) + 4.6,
      (tramp1Landmark.z + tramp2Landmark.z) * 0.5,
    ],
    [
      'c1_bug_3',
      lanternLandmark.x - 2.6,
      getTerrainHeight(lanternLandmark.x - 2.6, lanternLandmark.z + 2.8) + 1.5,
      lanternLandmark.z + 2.8,
    ],
  ];
  bugDefs.forEach(([id, bx, by, bz], idx) => {
    const mesh = createGlowingBug(mats);
    mesh.position.set(bx, by, bz);
    group.add(mesh);
    bugs.push({
      id,
      zone: 'chapter1',
      position: { x: bx, y: by, z: bz },
      collected: false,
      mesh,
      baseY: by,
      phase: idx * 2.1,
    });
  });

  scene.add(group);

  // =========================================================================
  // CHAPTER 1 3-STEP PUZZLE STATE MACHINE
  // =========================================================================
  let valleyGateOpen = false;
  let gateOpenAnim = 0;
  let mushroomStep = 0; // 0 = waiting for Pad 1, 1 = Pad 1 locked waiting for Pad 2, 2 = Scale Lift unlocked
  let scaleUnlocked = false;
  let liftProgress = 0; // 0 = bottom (12.26m), 1 = top (18.4m)
  let liftCycleTimer = 0;
  let wrongOrderFlashTimer = 0;
  let pad1Cooldown = 0;
  let pad2Cooldown = 0;
  let shortcutBridgeOpen = false;
  let lanternLit = false;
  let pendingHint: string | null = null;

  const setShortcutOpen = (open: boolean) => {
    shortcutBridgeOpen = open;
    shortcutVisual.visible = open;
    ropeKnot.visible = !open;
    for (const p of shortcutPlatforms) {
      p.active = open;
    }
  };

  const openValleyGate = (): string => {
    valleyGateOpen = true;
    valleyGatePlatform.active = false;
    colliders?.setActive('c1_valley_gate', false);
    lockRingMat.color.setHex(0x63f59b);
    lockRingMat.emissive.setHex(0x28c76f);
    gateSealMat.color.setHex(0x63f59b);
    gateSealMat.emissive.setHex(0x28c76f);
    return 'Tunel kilidi açıldı — Göbələk Vadisinin taxta qapısı açılır!';
  };

  const handleMushroomHit = (platformId: string): string | null => {
    if (platformId === 'c1_mush_1') {
      if (pad1Cooldown > 0) return null;
      pad1Cooldown = 0.45;
      triggerMushroomBounce(tramp1Mesh, 1.2);
      if (mushroomStep === 0) {
        mushroomStep = 1;
        pad2Cooldown = 0;
        return '1/2 Göbələk oyandı! İndi 2-ci parlayan göbələyə tullan!';
      }
      return null;
    }
    if (platformId === 'c1_mush_2') {
      if (pad2Cooldown > 0) return null;
      pad2Cooldown = 0.45;
      triggerMushroomBounce(tramp2Mesh, 1.25);
      if (mushroomStep === 1) {
        mushroomStep = 2;
        scaleUnlocked = true;
        liftCycleTimer = 0;
        return '2/2 Göbələk ardıcıllığı tamamlandı! Tərəzi Lifti yuxarı qalxır!';
      }
      if (mushroomStep === 0) {
        wrongOrderFlashTimer = 0.85;
        return 'Səhv sıra! Əvvəlcə 1-ci parlayan göbələyə (tunel tərəfdəki) tullan!';
      }
      return null;
    }
    return null;
  };

  const computeObjectiveAz = (): string => {
    if (lanternLit) return 'Bölüm 1 tamamlandı · Uzun Dil bacarığı açıldı!';
    if (!valleyGateOpen) return 'Sıxıl (Shift) ilə oyuq kötükdən keç və Tunel Kilidini aç';
    if (mushroomStep === 0) return 'Göbələk Vadisində əvvəl 1-ci, sonra 2-ci parlayan göbələyə tullan';
    if (mushroomStep === 1) return 'İndi 2-ci parlayan göbələyə tullanıb Tərəzi Liftini qaldır';
    return 'Tərəzi Lifti ilə qalaya qalx, qülləni birləşdir (Shift) və 1-ci Fənəri yandır';
  };

  const syncLiftVisuals = (dt: number) => {
    const nextTopY = liftMinY + liftProgress * liftSpan;
    liftGroup.position.y = nextTopY - 0.24;
    liftPlatform.maxY = nextTopY;
    liftPlatform.minY = nextTopY - 0.48;

    const beamTopY = liftMaxY + 2.5;
    const targetTilt = (0.5 - liftProgress) * 0.26;
    beamPivot.rotation.x = THREE.MathUtils.damp(beamPivot.rotation.x, targetTilt, 8, Math.max(dt, 0.016));

    const weightY = liftMaxY - liftProgress * (liftSpan * 0.72) - 0.8;
    weightBasket.position.set(weightX, weightY, weightZ);

    const weightRopeLen = Math.max(0.5, beamTopY - (weightY + 0.65));
    weightRope.scale.set(1, weightRopeLen, 1);
    weightRope.position.set(weightX, weightY + 0.65 + weightRopeLen * 0.5, weightZ);

    const liftRopeLen = Math.max(0.5, beamTopY - nextTopY);
    liftRope.scale.set(1, liftRopeLen, 1);
    liftRope.position.set(liftX, nextTopY + liftRopeLen * 0.5, liftZ);
  };
  syncLiftVisuals(0.016);

  return {
    group,
    platforms,
    bugs,
    checkpoint,
    lanternPos,
    get lanternLit() {
      return lanternLit;
    },
    get valleyGateOpen() {
      return valleyGateOpen;
    },
    get mushroomStep() {
      return mushroomStep;
    },
    get scaleUnlocked() {
      return scaleUnlocked;
    },
    get shortcutBridgeOpen() {
      return shortcutBridgeOpen;
    },
    get rewardUnlocked() {
      return lanternLit;
    },
    requireFullTower: true,
    get activeObjectiveAz() {
      return computeObjectiveAz();
    },
    mushroomMeshes: [tramp1Mesh, tramp2Mesh] as const,
    triggerMushroomBounceById: (platformId: string) => handleMushroomHit(platformId),
    consumePendingHint: () => {
      const h = pendingHint;
      pendingHint = null;
      return h;
    },
    getTongueCandidates: () => {
      const list: TongueCandidate[] = [];
      if (!valleyGateOpen) {
        list.push({
          id: 'c1_tunnel_lock',
          kind: 'pull_log',
          position: lockTargetPos,
          labelAz: 'Tunel Kilidi · Qapını Aç',
          active: true,
          range: 12.0,
        });
      }
      if (!shortcutBridgeOpen) {
        list.push({
          id: 'c1_bridge_rope',
          kind: 'pull_log',
          position: bridgeRopePos,
          labelAz: 'Kötük Körpü İpi · Endir',
          active: true,
          range: 13.5,
        });
      }
      if (!lanternLit) {
        list.push({
          id: 'c1_lantern',
          kind: 'lantern',
          position: { x: lanternPos.x, y: lanternPos.y + 2.8, z: lanternPos.z },
          labelAz: '1-ci Qədim Fənər · Yandır',
          active: true,
          range: 10.5,
        });
      }
      return list;
    },
    handleTongueAction: (id) => {
      if (id === 'c1_tunnel_lock') {
        if (valleyGateOpen) return null;
        return openValleyGate();
      }
      if (id === 'c1_bridge_rope') {
        if (shortcutBridgeOpen) return null;
        setShortcutOpen(true);
        return 'Kötük körpü endirildi — Meşə Cığırına qısa dönüş yolu açıldı!';
      }
      return null;
    },
    canIgniteLantern: (isSquashed?: boolean) => {
      if (lanternLit) return { ok: false, hintAz: null };
      if (isSquashed) {
        return { ok: false, hintAz: REQUIRE_FULL_TOWER_HINT_AZ };
      }
      return { ok: true, hintAz: null };
    },
    igniteLantern: (isSquashed?: boolean) => {
      if (lanternLit) return false;
      if (isSquashed) {
        pendingHint = REQUIRE_FULL_TOWER_HINT_AZ;
        return false;
      }
      lanternLit = true;
      lanternRig.setLit(true);
      if (!valleyGateOpen) {
        openValleyGate();
      }
      if (!scaleUnlocked) {
        mushroomStep = 2;
        scaleUnlocked = true;
      }
      setShortcutOpen(true);
      return true;
    },
    update: (dt, elapsed, playerPos) => {
      const clampedDt = Math.min(Math.max(dt, 0), 0.05);
      pad1Cooldown = Math.max(0, pad1Cooldown - clampedDt);
      pad2Cooldown = Math.max(0, pad2Cooldown - clampedDt);
      wrongOrderFlashTimer = Math.max(0, wrongOrderFlashTimer - clampedDt);

      // Step 1: Touch-activate inner tunnel lock when player crawls through West mouth
      if (!valleyGateOpen) {
        lockWheelGroup.rotation.z = elapsed * 1.4;
        lockHaloMat.opacity = 0.48 + Math.sin(elapsed * 4.2) * 0.22;
        const distToLock = Math.hypot(playerPos.x - lockX, playerPos.z - lockZ);
        if (distToLock < 2.25 && playerPos.x < tunnelPos.x - 1.5) {
          pendingHint = openValleyGate();
        }
      } else {
        lockWheelGroup.rotation.z = THREE.MathUtils.damp(lockWheelGroup.rotation.z, Math.PI, 4, clampedDt);
        lockHaloMat.opacity = 0.22;
        if (gateOpenAnim < 1) {
          gateOpenAnim = Math.min(1, gateOpenAnim + clampedDt * 1.9);
          const eased = 1 - Math.pow(1 - gateOpenAnim, 3);
          gateLeafLeft.rotation.y = -eased * 1.38;
          gateLeafRight.rotation.y = eased * 1.38;
        }
      }

      // Step 2: Update mushroom spring physics + proximity bounce detection (1 -> 2)
      updateMushroomBounce(tramp1Mesh, clampedDt);
      updateMushroomBounce(tramp2Mesh, clampedDt);

      const dPad1 = Math.hypot(playerPos.x - tramp1Landmark.x, playerPos.z - tramp1Landmark.z);
      if (dPad1 < 2.05 && Math.abs(playerPos.y - tramp1Plat.maxY) < 0.95 && pad1Cooldown <= 0) {
        const msg = handleMushroomHit('c1_mush_1');
        if (msg) pendingHint = msg;
      }
      const dPad2 = Math.hypot(playerPos.x - tramp2Landmark.x, playerPos.z - tramp2Landmark.z);
      if (dPad2 < 2.05 && Math.abs(playerPos.y - tramp2Plat.maxY) < 0.95 && pad2Cooldown <= 0) {
        const msg = handleMushroomHit('c1_mush_2');
        if (msg) pendingHint = msg;
      }

      // Step-order glowing ring visuals on Pad 1 & Pad 2
      const pulse = 0.65 + Math.sin(elapsed * 5.0) * 0.35;
      pad1Visual.pipsGroup.rotation.y = elapsed * 1.5;
      pad2Visual.pipsGroup.rotation.y = -elapsed * 1.5;
      pad1Visual.pipsGroup.position.y = tramp1GroundY + 2.35 + Math.sin(elapsed * 3.1) * 0.14;
      pad2Visual.pipsGroup.position.y = tramp2GroundY + 2.35 + Math.sin(elapsed * 3.1 + 1.2) * 0.14;

      if (mushroomStep === 0) {
        pad1Visual.ringMat.color.setHex(0xffd84d);
        pad1Visual.ringMat.opacity = 0.55 + pulse * 0.38;
        pad1Visual.pipMat.color.setHex(0xffe066);
        pad1Visual.pipMat.emissive.setHex(0xf59f00);
        pad1Visual.pipMat.emissiveIntensity = 1.2 + pulse * 0.5;

        if (wrongOrderFlashTimer > 0) {
          pad2Visual.ringMat.color.setHex(0xff5252);
          pad2Visual.ringMat.opacity = 0.9;
          pad2Visual.pipMat.emissive.setHex(0xff2e2e);
          pad2Visual.pipMat.emissiveIntensity = 1.8;
        } else {
          pad2Visual.ringMat.color.setHex(0x478a88);
          pad2Visual.ringMat.opacity = 0.34;
          pad2Visual.pipMat.color.setHex(0x6ec5c2);
          pad2Visual.pipMat.emissive.setHex(0x1f6e6c);
          pad2Visual.pipMat.emissiveIntensity = 0.35;
        }
      } else if (mushroomStep === 1) {
        pad1Visual.ringMat.color.setHex(0x4ce88f);
        pad1Visual.ringMat.opacity = 0.82;
        pad1Visual.pipMat.color.setHex(0x66f5a5);
        pad1Visual.pipMat.emissive.setHex(0x1fbf64);
        pad1Visual.pipMat.emissiveIntensity = 1.25;

        pad2Visual.ringMat.color.setHex(0xffd84d);
        pad2Visual.ringMat.opacity = 0.58 + pulse * 0.38;
        pad2Visual.pipMat.color.setHex(0xffe066);
        pad2Visual.pipMat.emissive.setHex(0xf59f00);
        pad2Visual.pipMat.emissiveIntensity = 1.3 + pulse * 0.5;
      } else {
        pad1Visual.ringMat.color.setHex(0x4ce88f);
        pad1Visual.ringMat.opacity = 0.82;
        pad1Visual.pipMat.emissive.setHex(0x1fbf64);
        pad1Visual.pipMat.emissiveIntensity = 1.25;

        pad2Visual.ringMat.color.setHex(0x4ce88f);
        pad2Visual.ringMat.opacity = 0.82;
        pad2Visual.pipMat.emissive.setHex(0x1fbf64);
        pad2Visual.pipMat.emissiveIntensity = 1.25;
      }

      // Scale Lift movement: rises when unlocked and smoothly cycles so player is never stranded
      const prevTopY = liftPlatform.maxY;
      const playerOnLift =
        playerPos.x >= liftPlatform.minX - 0.35 &&
        playerPos.x <= liftPlatform.maxX + 0.35 &&
        playerPos.z >= liftPlatform.minZ - 0.35 &&
        playerPos.z <= liftPlatform.maxZ + 0.35 &&
        Math.abs(playerPos.y - prevTopY) < 0.65;
      const playerWaitingAtBase =
        !playerOnLift &&
        Math.hypot(playerPos.x - liftX, playerPos.z - liftZ) < 6.2 &&
        playerPos.y < liftMinY + 1.8;

      let targetProgress = 0;
      if (scaleUnlocked) {
        if (playerOnLift) {
          targetProgress = 1;
        } else if (playerWaitingAtBase) {
          targetProgress = 0;
        } else {
          // Smooth scenic cycle (rises immediately on unlock, dwells top 3.2s, descends, dwells bottom 2.4s)
          liftCycleTimer = (liftCycleTimer + clampedDt) % 10.0;
          targetProgress = liftCycleTimer < 5.6 ? 1 : 0;
        }
      }

      const liftSpeed = 0.56;
      if (liftProgress < targetProgress) {
        liftProgress = Math.min(targetProgress, liftProgress + liftSpeed * clampedDt);
      } else if (liftProgress > targetProgress) {
        liftProgress = Math.max(targetProgress, liftProgress - liftSpeed * clampedDt);
      }

      pressurePlate.setPressed(scaleUnlocked, clampedDt);
      liftRuneMat.emissiveIntensity = scaleUnlocked ? 1.15 + Math.sin(elapsed * 4.5) * 0.25 : 0.25;
      syncLiftVisuals(clampedDt);

      const deltaY = liftPlatform.maxY - prevTopY;
      if (Math.abs(deltaY) > 1e-4 && playerOnLift) {
        playerPos.y += deltaY;
      }

      if (!shortcutBridgeOpen) {
        ropeKnot.rotation.y = elapsed * 1.8;
      }

      lanternRig.update(elapsed, lanternLit);
    },
    reset: () => {
      valleyGateOpen = false;
      gateOpenAnim = 0;
      gateLeafLeft.rotation.y = 0;
      gateLeafRight.rotation.y = 0;
      valleyGatePlatform.active = true;
      colliders?.setActive('c1_valley_gate', true);
      lockRingMat.color.setHex(0x3ef1cf);
      lockRingMat.emissive.setHex(0x1bd6c4);
      gateSealMat.color.setHex(0xffb84d);
      gateSealMat.emissive.setHex(0xe6841c);

      mushroomStep = 0;
      scaleUnlocked = false;
      liftProgress = 0;
      liftCycleTimer = 0;
      wrongOrderFlashTimer = 0;
      pad1Cooldown = 0;
      pad2Cooldown = 0;
      pendingHint = null;
      pressurePlate.setPressed(false);
      syncLiftVisuals(0.016);

      lanternLit = false;
      lanternRig.setLit(false);
      setShortcutOpen(false);
    },
  };
}
