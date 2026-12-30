import * as THREE from 'three';
import type { ColliderRegistry } from '../collision';
import type { MaterialLibrary } from '../materials';
import {
  createAncientLantern,
  createCheckpointStone,
  createGlowingBug,
  createGrappleRing,
  createGroundedGrappleArch,
} from '../props';
import {
  CHECKPOINT_COORDS,
  LANDMARKS,
  SEA_LEVEL,
  WATER_POOLS,
  WATERFALL_SPECS,
  getTerrainHeight,
} from '../terrain';
import type { BugCollectible, CheckpointData, PlatformBox, TongueCandidate, Vec3Like } from '../types';

export interface Chapter2Controller {
  group: THREE.Group;
  platforms: PlatformBox[];
  bugs: BugCollectible[];
  checkpoint: CheckpointData;
  lanternPos: THREE.Vector3;
  rottedPillarPos: THREE.Vector3;
  readonly lanternLit: boolean;
  readonly bridgeDropped: boolean;
  readonly plug1Pulled: boolean;
  readonly plug2Pulled: boolean;
  readonly lilypadsRaised: boolean;
  readonly bellRung: boolean;
  readonly alcoveOpen: boolean;
  readonly rewardUnlocked: boolean;
  readonly activeObjectiveAz: string;
  getTongueCandidates: () => TongueCandidate[];
  handleTongueAction: (id: string) => string | null;
  dropRottedBridge: () => boolean;
  igniteLantern: () => boolean;
  update: (dt: number, elapsed: number, playerPos?: THREE.Vector3) => void;
  reset: () => void;
}

function createOverhangingBranchSupport(
  ringPos: THREE.Vector3,
  anchorX: number,
  anchorZ: number,
  mats: MaterialLibrary,
  colliderId: string,
  colliders?: ColliderRegistry,
): THREE.Group {
  const g = new THREE.Group();
  const groundY = getTerrainHeight(anchorX, anchorZ) - 0.12;
  const branchTopY = ringPos.y + 1.95;

  // Deeply embedded mossy boulder footing seated solidly into the cliff rim
  const rockBase = new THREE.Mesh(new THREE.IcosahedronGeometry(1.35, 0), mats.stone);
  rockBase.scale.set(1.25, 1.35, 1.2);
  rockBase.position.set(anchorX, groundY + 0.25, anchorZ);
  rockBase.receiveShadow = true;
  g.add(rockBase);

  colliders?.registerCylinder({
    id: colliderId,
    x: anchorX,
    z: anchorZ,
    radius: 1.15,
    minY: groundY - 0.5,
    maxY: groundY + 2.2,
    active: true,
    tag: 'chapter2',
  });

  // Curved overhanging trunk + horizontal limb extending directly over the grapple ring
  const p0 = new THREE.Vector3(anchorX, groundY - 1.2, anchorZ);
  const p1 = new THREE.Vector3(
    THREE.MathUtils.lerp(anchorX, ringPos.x, 0.25),
    branchTopY + 0.9,
    THREE.MathUtils.lerp(anchorZ, ringPos.z, 0.25),
  );
  const p2 = new THREE.Vector3(ringPos.x, branchTopY, ringPos.z);
  const curve = new THREE.CatmullRomCurve3([p0, p1, p2]);
  const branchMesh = new THREE.Mesh(new THREE.TubeGeometry(curve, 12, 0.34, 7, false), mats.bark);
  branchMesh.castShadow = true;
  g.add(branchMesh);

  // Multi-lobe mossy leafy canopy cluster perched above the cliffside crook
  const crown = new THREE.Mesh(new THREE.DodecahedronGeometry(1.75, 0), mats.leafCanopy);
  crown.scale.set(1.3, 0.8, 1.18);
  crown.position.set(p1.x, p1.y + 0.65, p1.z);
  crown.castShadow = true;
  crown.receiveShadow = true;
  g.add(crown);

  const crownSide = new THREE.Mesh(new THREE.DodecahedronGeometry(1.22, 0), mats.leafBright);
  crownSide.scale.set(1.15, 0.72, 1.05);
  crownSide.position.set(
    p1.x + (ringPos.x - anchorX) * 0.14,
    p1.y + 0.95,
    p1.z + (ringPos.z - anchorZ) * 0.12,
  );
  crownSide.rotation.set(0.3, 0.9, 0.2);
  g.add(crownSide);

  const tuft = new THREE.Mesh(new THREE.DodecahedronGeometry(1.12, 0), mats.leafBright);
  tuft.scale.set(1.2, 0.68, 1.08);
  tuft.position.set(p2.x, p2.y + 0.42, p2.z);
  tuft.rotation.set(0.2, 0.6, -0.15);
  tuft.castShadow = true;
  g.add(tuft);

  // Braided vertical vine rope connecting branch tip cleanly into the grapple wreath top knot
  const ropeLen = Math.max(0.55, branchTopY - (ringPos.y + 0.68));
  const rope = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, ropeLen, 6), mats.vine);
  rope.position.set(ringPos.x, ringPos.y + 0.68 + ropeLen * 0.5, ringPos.z);
  g.add(rope);

  return g;
}

interface StonePlugRig {
  id: string;
  colId: string;
  plugGroup: THREE.Group;
  runeMat: THREE.MeshStandardMaterial;
  sprayGroup: THREE.Group;
  sprayDroplets: THREE.Mesh[];
  restPos: THREE.Vector3;
  pulledPos: THREE.Vector3;
  targetPos: THREE.Vector3;
  pullAnim: number;
  pulled: boolean;
}

interface GiantLilypadRig {
  id: string;
  colId: string;
  group: THREE.Group;
  platform: PlatformBox;
  x: number;
  z: number;
  submergedY: number;
  raisedY: number;
  currentY: number;
  phase: number;
  rippleMat: THREE.MeshBasicMaterial;
  veinMat: THREE.MeshStandardMaterial;
}

export function buildChapter2Zone(
  scene: THREE.Scene,
  mats: MaterialLibrary,
  colliders?: ColliderRegistry,
): Chapter2Controller {
  const group = new THREE.Group();
  const platforms: PlatformBox[] = [];
  const bugs: BugCollectible[] = [];

  // =========================================================================
  // 0. CHECKPOINT STONE (GROUNDED ON NEW TERRAIN, ZERO LEGACY SHIFTS)
  // =========================================================================
  const cpCoord = CHECKPOINT_COORDS.find((c) => c.id === 'cp_ch2') ?? {
    id: 'cp_ch2',
    x: -67.5,
    z: -26.5,
  };
  const cpStoneX = cpCoord.x;
  const cpStoneZ = cpCoord.z;
  const cpStoneBaseY = getTerrainHeight(cpStoneX, cpStoneZ) - 0.12;
  const cpRespX = -67.0;
  const cpRespZ = -29.0;

  const cpStone = createCheckpointStone(mats);
  cpStone.group.position.set(cpStoneX, cpStoneBaseY, cpStoneZ);
  group.add(cpStone.group);
  colliders?.registerCylinder({
    id: 'c2_cp_stone',
    x: cpStoneX,
    z: cpStoneZ,
    radius: 0.95,
    minY: cpStoneBaseY - 0.2,
    maxY: cpStoneBaseY + 2.45,
    active: true,
    tag: 'chapter2',
  });

  const checkpoint: CheckpointData = {
    id: 'cp_ch2',
    zone: 'chapter2',
    position: { x: cpRespX, y: getTerrainHeight(cpRespX, cpRespZ) + 0.25, z: cpRespZ },
    activated: false,
    mesh: cpStone.group,
    gemMat: cpStone.gemMat,
  };

  // =========================================================================
  // STEP 1: 2 UPPER-SLOPE MOSSY STONE PLUGS (c2_plug_1, c2_plug_2)
  //         -> BURST WATER SPRAY & FLOAT 3 GIANT WALKABLE LILYPADS
  // =========================================================================
  const plugSpecs: ReadonlyArray<{
    id: string;
    colId: string;
    sluiceColId: string;
    x: number;
    z: number;
    yaw: number;
  }> = [
    {
      id: 'c2_plug_1',
      colId: 'c2_plug_1_col',
      sluiceColId: 'c2_sluice_arch_1',
      x: -65.0,
      z: -30.2,
      yaw: 0.55,
    },
    {
      id: 'c2_plug_2',
      colId: 'c2_plug_2_col',
      sluiceColId: 'c2_sluice_arch_2',
      x: -61.8,
      z: -35.0,
      yaw: 0.68,
    },
  ];

  const sprayMat = new THREE.MeshBasicMaterial({
    color: 0xaef6ff,
    transparent: true,
    opacity: 0.76,
    depthWrite: false,
  });

  const stonePlugs: StonePlugRig[] = plugSpecs.map((spec) => {
    const gy = getTerrainHeight(spec.x, spec.z) - 0.12;

    // Carved mossy waterfall sluice stone housing
    const sluiceFrame = new THREE.Group();
    sluiceFrame.position.set(spec.x, gy, spec.z);
    sluiceFrame.rotation.y = spec.yaw;

    const trough = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.55, 2.3), mats.darkStone);
    trough.position.set(0, 0.25, 0);
    trough.castShadow = true;
    trough.receiveShadow = true;
    sluiceFrame.add(trough);

    for (const side of [-1, 1]) {
      const cheek = new THREE.Mesh(new THREE.BoxGeometry(0.42, 1.55, 1.75), mats.stone);
      cheek.position.set(side * 0.96, 1.0, -0.15);
      cheek.castShadow = true;
      cheek.receiveShadow = true;
      sluiceFrame.add(cheek);
    }
    const lintel = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.45, 1.85), mats.stone);
    lintel.position.set(0, 1.92, -0.15);
    lintel.castShadow = true;
    sluiceFrame.add(lintel);

    const mossRoof = new THREE.Mesh(new THREE.DodecahedronGeometry(0.85, 0), mats.leafBright);
    mossRoof.scale.set(1.3, 0.35, 0.95);
    mossRoof.position.set(0, 2.25, -0.15);
    sluiceFrame.add(mossRoof);
    group.add(sluiceFrame);

    colliders?.registerBox({
      id: spec.sluiceColId,
      minX: spec.x - 1.25,
      maxX: spec.x + 1.25,
      minY: gy - 0.2,
      maxY: gy + 2.3,
      minZ: spec.z - 1.25,
      maxZ: spec.z + 1.25,
      active: true,
      tag: 'chapter2',
    });

    // Pullable mossy carved Stone Plug boulder with glowing cyan rune ring
    const forwardDir = new THREE.Vector3(Math.sin(spec.yaw), 0, Math.cos(spec.yaw)).normalize();
    const restPos = new THREE.Vector3(
      spec.x + forwardDir.x * 0.55,
      gy + 1.08,
      spec.z + forwardDir.z * 0.55,
    );
    const pulledPos = new THREE.Vector3(
      spec.x + forwardDir.x * 3.1,
      gy + 0.72,
      spec.z + forwardDir.z * 3.1,
    );

    const plugGroup = new THREE.Group();
    plugGroup.position.copy(restPos);
    plugGroup.rotation.y = spec.yaw;

    const boulder = new THREE.Mesh(new THREE.DodecahedronGeometry(0.88, 1), mats.stone);
    boulder.scale.set(1.04, 0.94, 1.12);
    boulder.castShadow = true;
    boulder.receiveShadow = true;
    plugGroup.add(boulder);

    const mossCap = new THREE.Mesh(new THREE.DodecahedronGeometry(0.62, 0), mats.leafCanopy);
    mossCap.scale.set(1.1, 0.42, 1.05);
    mossCap.position.set(0, 0.68, 0);
    plugGroup.add(mossCap);

    const runeMat = new THREE.MeshStandardMaterial({
      color: 0x4ef7ea,
      emissive: 0x1dd6cf,
      emissiveIntensity: 1.2,
      roughness: 0.22,
    });
    const runeRing = new THREE.Mesh(new THREE.TorusGeometry(0.76, 0.085, 7, 18), runeMat);
    runeRing.position.set(0, 0, 0.42);
    plugGroup.add(runeRing);

    const pullKnob = new THREE.Mesh(new THREE.OctahedronGeometry(0.26, 0), runeMat);
    pullKnob.position.set(0, 0, 0.92);
    plugGroup.add(pullKnob);
    group.add(plugGroup);

    colliders?.registerSphere({
      id: spec.colId,
      x: restPos.x,
      y: restPos.y,
      z: restPos.z,
      radius: 0.95,
      active: true,
      tag: 'chapter2',
    });

    // Animated water-spray cascade jet (visible once plug is pulled!)
    const sprayGroup = new THREE.Group();
    sprayGroup.position.set(spec.x, gy + 1.05, spec.z);
    sprayGroup.rotation.y = spec.yaw;
    sprayGroup.visible = false;

    const jetStream = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.56, 4.6, 8), sprayMat);
    jetStream.rotation.x = Math.PI * 0.44;
    jetStream.position.set(0, -0.35, 2.2);
    sprayGroup.add(jetStream);

    const sprayDroplets: THREE.Mesh[] = [];
    for (let d = 0; d < 6; d++) {
      const drop = new THREE.Mesh(new THREE.IcosahedronGeometry(0.26 + (d % 2) * 0.1, 0), sprayMat);
      sprayGroup.add(drop);
      sprayDroplets.push(drop);
    }
    group.add(sprayGroup);

    return {
      id: spec.id,
      colId: spec.colId,
      plugGroup,
      runeMat,
      sprayGroup,
      sprayDroplets,
      restPos,
      pulledPos,
      targetPos: restPos.clone().add(new THREE.Vector3(0, 0.25, 0)),
      pullAnim: 0,
      pulled: false,
    };
  });

  // 3 Giant Walkable Lilypads across the turquoise Canyon Plunge Pool (-52, -50 -> -66, -54)
  const plungePoolSpec = WATER_POOLS.find((p) => p.id === 'ch2_plunge_pool');
  const poolSurfaceY = plungePoolSpec ? plungePoolSpec.surfaceY : SEA_LEVEL + 0.08;

  const lilyCoords: ReadonlyArray<{ id: string; colId: string; x: number; z: number; raisedY: number; phase: number }> = [
    { id: 'c2_lilypad_0', colId: 'c2_lilypad_0_col', x: -54.5, z: -49.5, raisedY: poolSurfaceY + 0.58, phase: 0.0 },
    { id: 'c2_lilypad_1', colId: 'c2_lilypad_1_col', x: -60.2, z: -51.8, raisedY: poolSurfaceY + 0.78, phase: 1.7 },
    { id: 'c2_lilypad_2', colId: 'c2_lilypad_2_col', x: -65.5, z: -54.0, raisedY: poolSurfaceY + 0.96, phase: 3.3 },
  ];

  const lilyMat = new THREE.MeshStandardMaterial({
    color: 0x3da854,
    roughness: 0.55,
    metalness: 0.04,
  });
  const lotusPetalMat = new THREE.MeshStandardMaterial({
    color: 0xffa6c9,
    emissive: 0xd94b82,
    emissiveIntensity: 0.28,
    roughness: 0.35,
  });

  const giantLilypads: GiantLilypadRig[] = lilyCoords.map((lc) => {
    const padGroup = new THREE.Group();
    const submergedY = poolSurfaceY - 1.45;
    padGroup.position.set(lc.x, submergedY, lc.z);

    // Sculpted notched giant lilypad disc (radius 2.75m)
    const padDisc = new THREE.Mesh(
      new THREE.CylinderGeometry(2.75, 2.55, 0.36, 18, 1, false, 0.16, Math.PI * 1.88),
      lilyMat,
    );
    padDisc.position.y = -0.18;
    padDisc.castShadow = true;
    padDisc.receiveShadow = true;
    padGroup.add(padDisc);

    // Upturned rim lip & glowing cyan radial veins
    const veinMat = new THREE.MeshStandardMaterial({
      color: 0x62f5c8,
      emissive: 0x1fd4b2,
      emissiveIntensity: 0.55,
      roughness: 0.3,
    });
    for (let v = 0; v < 6; v++) {
      const a = (v / 6) * Math.PI * 2 + 0.45;
      const vein = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.08, 2.35), veinMat);
      vein.rotation.y = a;
      vein.position.set(Math.sin(a) * 1.15, 0.02, Math.cos(a) * 1.15);
      padGroup.add(vein);
    }

    // Pink lotus blossom accent on outer pad edge
    const lotusGroup = new THREE.Group();
    lotusGroup.position.set(1.55, 0.12, -1.25);
    for (let p = 0; p < 6; p++) {
      const a = (p / 6) * Math.PI * 2;
      const petal = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.56, 5), lotusPetalMat);
      petal.position.set(Math.cos(a) * 0.24, 0.18, Math.sin(a) * 0.24);
      petal.rotation.z = -Math.cos(a) * 0.55;
      petal.rotation.x = Math.sin(a) * 0.55;
      lotusGroup.add(petal);
    }
    padGroup.add(lotusGroup);

    // Floating turquoise water ripple ring around the pad
    const rippleMat = new THREE.MeshBasicMaterial({
      color: 0xaef6ff,
      transparent: true,
      opacity: 0.45,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const ripple = new THREE.Mesh(new THREE.RingGeometry(2.85, 3.25, 24), rippleMat);
    ripple.rotation.x = -Math.PI / 2;
    ripple.position.y = -0.14;
    padGroup.add(ripple);

    group.add(padGroup);

    const plat: PlatformBox = {
      id: lc.id,
      minX: lc.x - 2.65,
      maxX: lc.x + 2.65,
      minY: submergedY - 0.55,
      maxY: submergedY,
      minZ: lc.z - 2.65,
      maxZ: lc.z + 2.65,
      kind: 'solid',
      active: false,
      mesh: padGroup,
    };
    platforms.push(plat);

    // Underside cylinder collider so swimming/low players cannot pass through stem
    colliders?.registerCylinder({
      id: lc.colId,
      x: lc.x,
      z: lc.z,
      radius: 2.2,
      minY: poolSurfaceY - 2.2,
      maxY: lc.raisedY - 0.35,
      active: false,
      tag: 'chapter2',
    });

    return {
      id: lc.id,
      colId: lc.colId,
      group: padGroup,
      platform: plat,
      x: lc.x,
      z: lc.z,
      submergedY,
      raisedY: lc.raisedY,
      currentY: submergedY,
      phase: lc.phase,
      rippleMat,
      veinMat,
    };
  });

  // =========================================================================
  // STEP 2: OVERLOOK, GROUNDED GRAPPLE ARCH, GRAPPLE RINGS, WATERWHEEL,
  //         SUSPENSION BRIDGE & BRONZE CANYON BELL (c2_canyon_bell)
  // =========================================================================
  // Canyon overlook broken bridge approach seated cleanly at (-63.5, -37.8)
  const plankX = -63.5;
  const plankZ = -37.8;
  const plankBaseY = getTerrainHeight(plankX, plankZ) - 0.12;
  for (let i = 0; i < 3; i++) {
    const plank = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.22, 0.92), mats.wood);
    plank.position.set(plankX + i * 0.55, plankBaseY + 0.22 - i * 0.12, plankZ - i * 0.92);
    plank.rotation.set(0.14 * i, 0.5, 0);
    plank.castShadow = true;
    plank.receiveShadow = true;
    group.add(plank);
  }
  for (const [side, colId] of [
    [-1, 'c2_overlook_post_l'],
    [1, 'c2_overlook_post_r'],
  ] as const) {
    const postX = plankX + side * 1.65;
    const postZ = plankZ + side * 0.85;
    const py = getTerrainHeight(postX, postZ) - 0.12;
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.22, 1.85, 6), mats.bark);
    post.position.set(postX, py + 0.92, postZ);
    post.castShadow = true;
    group.add(post);
    colliders?.registerCylinder({
      id: colId,
      x: postX,
      z: postZ,
      radius: 0.28,
      minY: py - 0.1,
      maxY: py + 1.9,
      active: true,
      tag: 'chapter2',
    });
  }

  // 3 Branch Grapple Rings anchored solidly on flat/cliffside terrain
  const ring0Pos = new THREE.Vector3(-61.5, 11.2, -44.0);
  const ring0Mesh = createGrappleRing(mats);
  ring0Mesh.position.copy(ring0Pos);
  group.add(ring0Mesh);
  group.add(
    createOverhangingBranchSupport(ring0Pos, -67.5, -39.0, mats, 'c2_branch_base_0', colliders),
  );

  const ring1Pos = new THREE.Vector3(
    LANDMARKS.chapter2.grappleRing1.x,
    LANDMARKS.chapter2.grappleRing1.y,
    LANDMARKS.chapter2.grappleRing1.z,
  ); // (-58.0, 12.0, -54.0)
  const ring1Mesh = createGrappleRing(mats);
  ring1Mesh.position.copy(ring1Pos);
  group.add(ring1Mesh);
  group.add(
    createOverhangingBranchSupport(ring1Pos, -46.8, -44.2, mats, 'c2_branch_base_1', colliders),
  );

  const ring2Pos = new THREE.Vector3(
    LANDMARKS.chapter2.grappleRing2.x,
    LANDMARKS.chapter2.grappleRing2.y,
    LANDMARKS.chapter2.grappleRing2.z,
  ); // (-65.0, 13.0, -61.0)
  const ring2Mesh = createGrappleRing(mats);
  ring2Mesh.position.copy(ring2Pos);
  group.add(ring2Mesh);
  group.add(
    createOverhangingBranchSupport(ring2Pos, -71.5, -51.5, mats, 'c2_branch_base_2', colliders),
  );

  // Grounded Stone Grapple Arch on the flat overlook rim (-59.8, -37.2)
  const archX = -59.8;
  const archZ = -37.2;
  const archY = getTerrainHeight(archX, archZ) - 0.12;
  const entryArchRig = createGroundedGrappleArch(mats);
  entryArchRig.group.position.set(archX, archY, archZ);
  entryArchRig.group.rotation.y = Math.atan2(-(ring0Pos.z - archZ), ring0Pos.x - archX);
  entryArchRig.group.updateMatrixWorld(true);
  group.add(entryArchRig.group);
  const entryArchAttachPos = entryArchRig.attachPointLocal
    .clone()
    .applyMatrix4(entryArchRig.group.matrixWorld);

  const archBasePlat: PlatformBox = {
    id: 'c2_entry_arch_base',
    minX: archX - 1.15,
    maxX: archX + 1.15,
    minY: archY - 0.4,
    maxY: archY + 3.2,
    minZ: archZ - 1.15,
    maxZ: archZ + 1.15,
    kind: 'solid',
    active: true,
  };
  platforms.push(archBasePlat);
  colliders?.registerBox({
    id: 'c2_entry_arch_base',
    minX: archBasePlat.minX,
    maxX: archBasePlat.maxX,
    minY: archBasePlat.minY,
    maxY: archBasePlat.maxY,
    minZ: archBasePlat.minZ,
    maxZ: archBasePlat.maxZ,
    active: true,
    tag: 'chapter2',
  });

  // Rotating Waterwheel + Grounded Timber Trestle Frame at LANDMARKS.chapter2.waterwheel (-59.2, 4.6, -49.2)
  const wheelPos = LANDMARKS.chapter2.waterwheel;
  const wheelFrame = new THREE.Group();
  wheelFrame.position.set(wheelPos.x, wheelPos.y, wheelPos.z);
  wheelFrame.rotation.y = Math.PI * 0.25;
  for (const legSide of [-1, 1]) {
    const trestle = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.42, 8.2, 6), mats.bark);
    trestle.position.set(legSide * 1.4, -3.5, -1.35);
    trestle.rotation.z = legSide * 0.24;
    trestle.castShadow = true;
    wheelFrame.add(trestle);
  }
  const axleSupport = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.45, 0.55), mats.wood);
  axleSupport.position.set(0, 0, -1.25);
  wheelFrame.add(axleSupport);
  group.add(wheelFrame);

  colliders?.registerBox({
    id: 'c2_wheel_trestle',
    minX: wheelPos.x - 1.5,
    maxX: wheelPos.x + 1.5,
    minY: wheelPos.y - 6.8,
    maxY: wheelPos.y + 1.2,
    minZ: wheelPos.z - 1.5,
    maxZ: wheelPos.z + 1.5,
    active: true,
    tag: 'chapter2',
  });

  const wheelGroup = new THREE.Group();
  wheelGroup.position.set(wheelPos.x, wheelPos.y, wheelPos.z);
  wheelGroup.rotation.y = Math.PI * 0.25;

  const rim = new THREE.Mesh(new THREE.TorusGeometry(4.1, 0.28, 8, 18), mats.wood);
  wheelGroup.add(rim);

  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 2.2, 8), mats.darkStone);
  hub.rotation.x = Math.PI / 2;
  wheelGroup.add(hub);

  const hookLocalPositions: THREE.Vector3[] = [];
  const hookMat = new THREE.MeshStandardMaterial({
    color: 0xf7b841,
    emissive: 0xd97d1a,
    emissiveIntensity: 0.75,
    roughness: 0.3,
  });
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2;
    const spoke = new THREE.Mesh(new THREE.BoxGeometry(8.2, 0.25, 0.25), mats.wood);
    spoke.rotation.z = a;
    wheelGroup.add(spoke);

    const paddle = new THREE.Mesh(new THREE.BoxGeometry(0.45, 1.2, 2.2), mats.wood);
    paddle.position.set(Math.cos(a) * 4.1, Math.sin(a) * 4.1, 0.9);
    paddle.rotation.z = a;
    wheelGroup.add(paddle);

    const hook = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.09, 6, 12), hookMat);
    hook.position.set(Math.cos(a) * 4.1, Math.sin(a) * 4.1, 2.4);
    wheelGroup.add(hook);
    hookLocalPositions.push(new THREE.Vector3(Math.cos(a) * 4.1, Math.sin(a) * 4.1, 2.4));
  }
  group.add(wheelGroup);

  // Far Cliff Wooden Deck (Puffer & Canyon Bell Deck) at (-68.5, 14.16, -58.5)
  const lanternLandmark = LANDMARKS.chapter2.lantern2; // (-72.0, 14.16, -48.0)
  const deckX = -68.5;
  const deckZ = -58.5;
  const deckY = getTerrainHeight(lanternLandmark.x, lanternLandmark.z);

  const deckMesh = new THREE.Mesh(new THREE.BoxGeometry(7.8, 0.6, 7.8), mats.wood);
  deckMesh.position.set(deckX, deckY - 0.3, deckZ);
  deckMesh.castShadow = true;
  deckMesh.receiveShadow = true;
  group.add(deckMesh);

  let deckLegIdx = 0;
  for (const dx of [-3.3, 3.3]) {
    for (const dz of [-3.3, 3.3]) {
      const px = deckX + dx;
      const pz = deckZ + dz;
      const bottomY = Math.min(getTerrainHeight(px, pz) - 1.5, deckY - 3);
      const legH = Math.max(3.5, deckY - bottomY);
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.42, legH, 6), mats.bark);
      leg.position.set(px, deckY - 0.3 - legH * 0.5, pz);
      leg.castShadow = true;
      group.add(leg);
      colliders?.registerCylinder({
        id: `c2_deck_leg_${deckLegIdx++}`,
        x: px,
        z: pz,
        radius: 0.44,
        minY: bottomY,
        maxY: deckY - 0.4,
        active: true,
        tag: 'chapter2',
      });
    }
  }
  const pufferDeckPlat: PlatformBox = {
    id: 'c2_puffer_deck',
    minX: deckX - 3.9,
    maxX: deckX + 3.9,
    minY: deckY - 2.0,
    maxY: deckY,
    minZ: deckZ - 3.9,
    maxZ: deckZ + 3.9,
    kind: 'solid',
    active: true,
  };
  platforms.push(pufferDeckPlat);
  colliders?.registerBox({
    id: 'c2_puffer_deck_base',
    minX: pufferDeckPlat.minX,
    maxX: pufferDeckPlat.maxX,
    minY: deckY - 2.0,
    maxY: deckY - 0.35,
    minZ: pufferDeckPlat.minZ,
    maxZ: pufferDeckPlat.maxZ,
    active: true,
    tag: 'chapter2',
  });

  // Rotted Pillar & Droppable Suspension Bridge connecting deck (-69.4, -54.7) -> alcove cliff (-69.4, -48.5)
  const rottedPillarPos = new THREE.Vector3(-69.4, deckY + 2.05, -54.9);
  const rottedPillar = new THREE.Group();
  rottedPillar.position.copy(rottedPillarPos);
  const rottedShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.56, 4.2, 6), mats.bark);
  rottedShaft.castShadow = true;
  rottedShaft.receiveShadow = true;
  rottedPillar.add(rottedShaft);
  const crackMat = new THREE.MeshStandardMaterial({
    color: 0xffb347,
    emissive: 0xd97316,
    emissiveIntensity: 0.72,
    roughness: 0.48,
  });
  for (const [cy, cr, rz] of [
    [-0.55, 0.53, 0.16],
    [0.25, 0.49, -0.18],
    [1.05, 0.45, 0.12],
  ] as ReadonlyArray<[number, number, number]>) {
    const band = new THREE.Mesh(new THREE.TorusGeometry(cr, 0.065, 6, 12), crackMat);
    band.rotation.set(Math.PI / 2 + rz, 0, rz);
    band.position.y = cy;
    rottedPillar.add(band);
  }
  rottedPillar.rotation.z = 0.05;
  group.add(rottedPillar);
  colliders?.registerCylinder({
    id: 'c2_rotted_pillar',
    x: rottedPillarPos.x,
    z: rottedPillarPos.z,
    radius: 0.58,
    minY: deckY,
    maxY: deckY + 4.2,
    active: true,
    tag: 'chapter2',
  });

  // Suspension / Drawbridge assembly with twin rope handrails
  const bridgePivot = new THREE.Group();
  bridgePivot.position.set(-69.4, deckY, -54.7);
  const bridgeSlab = new THREE.Mesh(new THREE.BoxGeometry(3.8, 6.2, 0.45), mats.wood);
  bridgeSlab.position.set(0, 3.1, 0);
  bridgeSlab.castShadow = true;
  bridgeSlab.receiveShadow = true;
  bridgePivot.add(bridgeSlab);
  for (const side of [-1.72, 1.72]) {
    const sideBeam = new THREE.Mesh(new THREE.BoxGeometry(0.18, 6.2, 0.55), mats.bark);
    sideBeam.position.set(side, 3.1, 0.08);
    bridgePivot.add(sideBeam);
  }
  group.add(bridgePivot);

  const droppedBridgePlat: PlatformBox = {
    id: 'c2_dropped_bridge',
    minX: -71.8,
    maxX: -67.0,
    minY: deckY - 0.8,
    maxY: deckY + 0.18,
    minZ: -54.8,
    maxZ: -48.4,
    kind: 'solid',
    active: false,
  };
  platforms.push(droppedBridgePlat);

  // Sculpted Bronze Canyon Bell (Kanyon Zəngi — c2_canyon_bell) perched on the Far Cliff Deck
  const bellX = -65.4;
  const bellZ = -56.6;
  const bellFrame = new THREE.Group();
  bellFrame.position.set(bellX, deckY, bellZ);
  bellFrame.rotation.y = -0.35;

  for (const [side, colId] of [
    [-1.15, 'c2_bell_post_l'],
    [1.15, 'c2_bell_post_r'],
  ] as const) {
    const bPost = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.24, 3.35, 7), mats.bark);
    bPost.position.set(side, 1.67, 0);
    bPost.castShadow = true;
    bellFrame.add(bPost);

    const wPost = new THREE.Vector3(side, 0, 0).applyAxisAngle(new THREE.Vector3(0, 1, 0), -0.35);
    colliders?.registerCylinder({
      id: colId,
      x: bellX + wPost.x,
      z: bellZ + wPost.z,
      radius: 0.28,
      minY: deckY,
      maxY: deckY + 3.4,
      active: true,
      tag: 'chapter2',
    });
  }

  const bellBeam = new THREE.Mesh(new THREE.BoxGeometry(2.85, 0.34, 0.42), mats.wood);
  bellBeam.position.set(0, 3.32, 0);
  bellBeam.castShadow = true;
  bellFrame.add(bellBeam);

  // Roof eaves cap crowning the bronze bell
  const bellRoof = new THREE.Mesh(new THREE.ConeGeometry(1.75, 0.72, 4), mats.darkStone);
  bellRoof.rotation.y = Math.PI * 0.25;
  bellRoof.position.set(0, 3.78, 0);
  bellRoof.castShadow = true;
  bellFrame.add(bellRoof);

  // Pendulum pivot for sculpted bronze Canyon Bell
  const bellPivot = new THREE.Group();
  bellPivot.position.set(0, 3.16, 0);

  const bronzeMat = new THREE.MeshStandardMaterial({
    color: 0xd49a3c,
    emissive: 0xb86d14,
    emissiveIntensity: 0.35,
    roughness: 0.28,
    metalness: 0.78,
  });
  const bellCrown = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.48, 0.36, 12), bronzeMat);
  bellCrown.position.y = -0.24;
  bellPivot.add(bellCrown);

  const bellBody = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.88, 1.18, 14), bronzeMat);
  bellBody.position.y = -0.92;
  bellBody.castShadow = true;
  bellPivot.add(bellBody);

  const bellLip = new THREE.Mesh(new THREE.TorusGeometry(0.88, 0.1, 8, 18), bronzeMat);
  bellLip.rotation.x = Math.PI / 2;
  bellLip.position.y = -1.5;
  bellPivot.add(bellLip);

  const clapperMat = new THREE.MeshStandardMaterial({
    color: 0xffe066,
    emissive: 0xffb703,
    emissiveIntensity: 1.0,
    roughness: 0.2,
    metalness: 0.4,
  });
  const bellClapper = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 8), clapperMat);
  bellClapper.position.y = -1.62;
  bellPivot.add(bellClapper);

  bellFrame.add(bellPivot);

  // Expanding golden resonance soundwave halo ring
  const waveRingMat = new THREE.MeshBasicMaterial({
    color: 0xffe066,
    transparent: true,
    opacity: 0,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const bellWaveRing = new THREE.Mesh(new THREE.RingGeometry(0.9, 1.25, 24), waveRingMat);
  bellWaveRing.position.set(0, 1.95, 0);
  bellFrame.add(bellWaveRing);
  group.add(bellFrame);

  const bellTargetPos = new THREE.Vector3(bellX, deckY + 2.15, bellZ);

  // =========================================================================
  // STEP 3: SECRET WATERFALL ALCOVE -> LANTERN 2 (Nilufər Süzülməsi)
  // =========================================================================
  const alcoveX = -70.2;
  const alcoveZ = -51.6;
  const alcoveGroundY = getTerrainHeight(alcoveX, alcoveZ) - 0.12;
  const alcoveYaw = Math.atan2(lanternLandmark.x - alcoveX, lanternLandmark.z - alcoveZ);
  const ch2WaterfallRef = WATERFALL_SPECS.find((w) => w.id === 'ch2_mid_to_plunge');

  const alcoveGroup = new THREE.Group();
  alcoveGroup.position.set(alcoveX, alcoveGroundY, alcoveZ);
  alcoveGroup.rotation.y = alcoveYaw;

  // Sculpted mossy basalt archway framing the secret waterfall veil
  for (const [side, colId] of [
    [-2.15, 'c2_alcove_pillar_l'],
    [2.15, 'c2_alcove_pillar_r'],
  ] as const) {
    const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.72, 4.4, 8), mats.darkStone);
    pillar.position.set(side, 2.2, 0);
    pillar.castShadow = true;
    pillar.receiveShadow = true;
    alcoveGroup.add(pillar);

    const wPillar = new THREE.Vector3(side, 0, 0).applyAxisAngle(new THREE.Vector3(0, 1, 0), alcoveYaw);
    colliders?.registerCylinder({
      id: colId,
      x: alcoveX + wPillar.x,
      z: alcoveZ + wPillar.z,
      radius: 0.75,
      minY: alcoveGroundY - 0.2,
      maxY: alcoveGroundY + 4.5,
      active: true,
      tag: 'chapter2',
    });
  }

  const alcoveArch = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.95, 1.45), mats.stone);
  alcoveArch.position.set(0, 4.55, 0);
  alcoveArch.castShadow = true;
  alcoveGroup.add(alcoveArch);

  const alcoveMoss = new THREE.Mesh(new THREE.DodecahedronGeometry(1.15, 0), mats.leafBright);
  alcoveMoss.scale.set(2.4, 0.42, 0.95);
  alcoveMoss.position.set(0, 5.15, 0);
  alcoveGroup.add(alcoveMoss);

  // Hidden stone seal curtain + shimmering waterfall veil (parts when Canyon Bell is rung!)
  const stoneCurtainLeft = new THREE.Mesh(new THREE.BoxGeometry(1.82, 4.1, 0.56), mats.stone);
  stoneCurtainLeft.position.set(-0.92, 2.1, -0.2);
  stoneCurtainLeft.castShadow = true;
  stoneCurtainLeft.receiveShadow = true;
  alcoveGroup.add(stoneCurtainLeft);

  const stoneCurtainRight = new THREE.Mesh(new THREE.BoxGeometry(1.82, 4.1, 0.56), mats.stone);
  stoneCurtainRight.position.set(0.92, 2.1, -0.2);
  stoneCurtainRight.castShadow = true;
  stoneCurtainRight.receiveShadow = true;
  alcoveGroup.add(stoneCurtainRight);

  const veilMat = new THREE.MeshBasicMaterial({
    color: ch2WaterfallRef ? 0x8ef2ff : 0x7ce8fa,
    transparent: true,
    opacity: 0.68,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const waterfallVeil = new THREE.Mesh(new THREE.PlaneGeometry(3.75, 4.2), veilMat);
  waterfallVeil.position.set(0, 2.15, 0.32);
  alcoveGroup.add(waterfallVeil);
  group.add(alcoveGroup);

  const alcoveWallPlat: PlatformBox = {
    id: 'c2_waterfall_alcove_wall',
    minX: alcoveX - 2.1,
    maxX: alcoveX + 2.1,
    minY: alcoveGroundY - 0.2,
    maxY: alcoveGroundY + 4.4,
    minZ: alcoveZ - 0.95,
    maxZ: alcoveZ + 0.95,
    kind: 'solid',
    active: true,
  };
  platforms.push(alcoveWallPlat);
  colliders?.registerBox({
    id: 'c2_waterfall_alcove_wall',
    minX: alcoveWallPlat.minX,
    maxX: alcoveWallPlat.maxX,
    minY: alcoveWallPlat.minY,
    maxY: alcoveWallPlat.maxY,
    minZ: alcoveWallPlat.minZ,
    maxZ: alcoveWallPlat.maxZ,
    active: true,
    tag: 'chapter2',
  });

  // 2nd Ancient Lantern grounded cleanly at LANDMARKS.chapter2.lantern2 (-72, -48 -> 14.16m)
  const lanternGroundY = getTerrainHeight(lanternLandmark.x, lanternLandmark.z);
  const lanternPos = new THREE.Vector3(lanternLandmark.x, lanternGroundY, lanternLandmark.z);
  const lanternRig = createAncientLantern(mats);
  lanternRig.group.position.set(lanternLandmark.x, lanternGroundY - 0.12, lanternLandmark.z);
  group.add(lanternRig.group);
  colliders?.registerCylinder({
    id: 'c2_lantern_pillar',
    x: lanternLandmark.x,
    z: lanternLandmark.z,
    radius: 0.95,
    minY: lanternGroundY - 0.2,
    maxY: lanternGroundY + 4.4,
    active: true,
    tag: 'chapter2',
  });

  // Vine Shortcut Bridge back toward cp_ch2 (unlocked when Lantern 2 is lit)
  const vineStart = new THREE.Vector3(-71.2, getTerrainHeight(-71.2, -43.5) - 0.08, -43.5);
  const vineEnd = new THREE.Vector3(-67.8, getTerrainHeight(-67.8, -25.5) + 0.12, -25.5);
  const vineLen = vineStart.distanceTo(vineEnd);
  const vineMid = new THREE.Vector3().addVectors(vineStart, vineEnd).multiplyScalar(0.5);
  const vineVisual = new THREE.Group();
  const vineBridge = new THREE.Mesh(new THREE.BoxGeometry(3.0, 0.35, vineLen), mats.vine);
  vineBridge.position.copy(vineMid);
  vineBridge.lookAt(vineEnd);
  vineVisual.add(vineBridge);
  vineVisual.visible = false;
  group.add(vineVisual);

  const shortcutPlatforms: PlatformBox[] = [];
  for (let i = 0; i < 6; i++) {
    const t = i / 5;
    const sx = THREE.MathUtils.lerp(vineStart.x, vineEnd.x, t);
    const sy = THREE.MathUtils.lerp(vineStart.y, vineEnd.y, t);
    const sz = THREE.MathUtils.lerp(vineStart.z, vineEnd.z, t);
    const p: PlatformBox = {
      id: `c2_shortcut_${i}`,
      minX: sx - 2.3,
      maxX: sx + 2.3,
      minY: sy - 0.9,
      maxY: sy + 0.35,
      minZ: sz - 2.5,
      maxZ: sz + 2.5,
      kind: 'solid',
      active: false,
    };
    shortcutPlatforms.push(p);
    platforms.push(p);
  }

  // 3 Chapter 2 glowing bugs
  const bugDefs: ReadonlyArray<[string, number, number, number]> = [
    ['c2_bug_1', wheelPos.x, wheelPos.y + 4.8, wheelPos.z],
    ['c2_bug_2', ring1Pos.x - 1.2, ring1Pos.y - 0.4, ring1Pos.z - 1.2],
    [
      'c2_bug_3',
      lanternLandmark.x - 2.8,
      getTerrainHeight(lanternLandmark.x - 2.8, lanternLandmark.z + 1.4) + 1.5,
      lanternLandmark.z + 1.4,
    ],
  ];
  bugDefs.forEach(([id, bx, by, bz], idx) => {
    const mesh = createGlowingBug(mats);
    mesh.position.set(bx, by, bz);
    group.add(mesh);
    bugs.push({
      id,
      zone: 'chapter2',
      position: { x: bx, y: by, z: bz },
      collected: false,
      mesh,
      baseY: by,
      phase: idx * 1.7,
    });
  });

  scene.add(group);

  // =========================================================================
  // CHAPTER 2 3-STEP PUZZLE STATE MACHINE
  // =========================================================================
  let bridgeDropped = false;
  let bridgeAngle = 0;
  let lilypadsRaised = false;
  let bellRung = false;
  let bellSwingAngle = 0;
  let bellSwingVel = 0;
  let bellFlashTimer = 0;
  let alcoveOpen = false;
  let alcoveOpenAnim = 0;
  let lanternLit = false;
  const tmpWorld = new THREE.Vector3();

  const activateBridgeDrop = (): boolean => {
    if (bridgeDropped) return false;
    bridgeDropped = true;
    rottedPillar.visible = false;
    colliders?.setActive('c2_rotted_pillar', false);
    droppedBridgePlat.active = true;
    return true;
  };

  const openSecretAlcove = () => {
    alcoveOpen = true;
    alcoveWallPlat.active = false;
    colliders?.setActive('c2_waterfall_alcove_wall', false);
  };

  const setLilypadsActive = (active: boolean) => {
    lilypadsRaised = active;
    for (const lp of giantLilypads) {
      lp.platform.active = active;
      colliders?.setActive(lp.colId, active);
    }
  };

  const computeObjectiveAz = (): string => {
    if (lanternLit) return 'Bölüm 2 tamamlandı · Nilufər Süzülməsi bacarığı açıldı!';
    const pulledCount = (stonePlugs[0].pulled ? 1 : 0) + (stonePlugs[1].pulled ? 1 : 0);
    if (pulledCount < 2) {
      return `Yuxarı yamacdakı 2 mamırlı daş tıxacı dillə çək (${pulledCount}/2) — nilufərləri qaldır`;
    }
    if (!bellRung) {
      return 'Kanyon halqalarından sallanaraq Kanyon Zənginə dillə vur və gizli şəlalə keçidini aç';
    }
    return 'Açılmış gizli şəlalə keçidindən keçib 2-ci Qədim Fənəri yandır';
  };

  return {
    group,
    platforms,
    bugs,
    checkpoint,
    lanternPos,
    rottedPillarPos,
    get lanternLit() {
      return lanternLit;
    },
    get bridgeDropped() {
      return bridgeDropped;
    },
    get plug1Pulled() {
      return stonePlugs[0].pulled;
    },
    get plug2Pulled() {
      return stonePlugs[1].pulled;
    },
    get lilypadsRaised() {
      return lilypadsRaised;
    },
    get bellRung() {
      return bellRung;
    },
    get alcoveOpen() {
      return alcoveOpen;
    },
    get rewardUnlocked() {
      return lanternLit;
    },
    get activeObjectiveAz() {
      return computeObjectiveAz();
    },
    getTongueCandidates: () => {
      const list: TongueCandidate[] = [
        {
          id: 'c2_entry_arch',
          kind: 'grapple',
          position: entryArchAttachPos,
          labelAz: 'Qədim Halqa · Sallan',
          active: true,
          range: 14.5,
        },
        {
          id: 'c2_ring_0',
          kind: 'grapple',
          position: ring0Pos,
          labelAz: 'Budaq Halqası · Sallan',
          active: true,
          range: 15.5,
        },
        {
          id: 'c2_ring_1',
          kind: 'grapple',
          position: ring1Pos,
          labelAz: 'Budaq Halqası · Sallan',
          active: true,
          range: 16.0,
        },
        {
          id: 'c2_ring_2',
          kind: 'grapple',
          position: ring2Pos,
          labelAz: 'Budaq Halqası · Sallan',
          active: true,
          range: 16.5,
        },
      ];

      // Step 1: 2 upper-slope mossy stone plugs
      stonePlugs.forEach((plug, idx) => {
        if (!plug.pulled) {
          list.push({
            id: plug.id,
            kind: 'switch',
            position: plug.targetPos,
            labelAz: `Mamırlı Daş Tıxac ${idx + 1} · Dillə Çək`,
            active: true,
            range: 15.5,
          });
        }
      });

      // Rotating Waterwheel grapple hook
      wheelGroup.updateMatrixWorld();
      let highestY = -999;
      let highestHook: Vec3Like = { x: wheelPos.x, y: wheelPos.y + 4.1, z: wheelPos.z };
      for (const localPt of hookLocalPositions) {
        tmpWorld.copy(localPt);
        wheelGroup.localToWorld(tmpWorld);
        if (tmpWorld.y > highestY) {
          highestY = tmpWorld.y;
          highestHook = { x: tmpWorld.x, y: tmpWorld.y, z: tmpWorld.z };
        }
      }
      list.push({
        id: 'c2_wheel_hook',
        kind: 'grapple',
        position: highestHook,
        labelAz: 'Su Çarxı · Sallan',
        active: true,
        range: 15.5,
      });

      // Step 2: Bronze Canyon Bell on far cliff deck
      list.push({
        id: 'c2_canyon_bell',
        kind: 'switch',
        position: bellTargetPos,
        labelAz: bellRung ? 'Kanyon Zəngi · Yenidən Çal' : 'Kanyon Zəngi · Dillə Vur',
        active: true,
        range: 16.0,
      });

      // Step 3: 2nd Ancient Lantern inside secret waterfall alcove cliff
      if (!lanternLit) {
        list.push({
          id: 'c2_lantern',
          kind: 'lantern',
          position: { x: lanternPos.x, y: lanternPos.y + 2.8, z: lanternPos.z },
          labelAz: '2-ci Qədim Fənər · Yandır',
          active: alcoveOpen,
          range: 10.5,
        });
      }

      return list;
    },
    handleTongueAction: (id) => {
      const plug = stonePlugs.find((p) => p.id === id);
      if (plug) {
        if (plug.pulled) return null;
        plug.pulled = true;
        plug.sprayGroup.visible = true;
        plug.runeMat.color.setHex(0xffe066);
        plug.runeMat.emissive.setHex(0xffb703);
        colliders?.setActive(plug.colId, false);

        const count = (stonePlugs[0].pulled ? 1 : 0) + (stonePlugs[1].pulled ? 1 : 0);
        if (count >= 2) {
          setLilypadsActive(true);
          return '2/2 Daş tıxac açıldı! Su fəvvarəsi kanyon hovuzunda 3 nəhəng nilufər yarpağını qaldırdı!';
        }
        return '1/2 Mamırlı daş tıxac çıxarıldı! Su axını başladı — 2-ci tıxacı da dillə çək!';
      }

      if (id === 'c2_canyon_bell') {
        bellSwingVel = 7.8;
        bellFlashTimer = 1.6;
        if (!bellRung) {
          bellRung = true;
          openSecretAlcove();
          activateBridgeDrop();
          return 'Kanyon Zəngi səsləndi! Asma körpü endi və gizli şəlalə keçidi açıldı!';
        }
        return 'Kanyon Zəngi kanyon boyu əks-səda verdi!';
      }

      return null;
    },
    dropRottedBridge: () => activateBridgeDrop(),
    igniteLantern: () => {
      if (lanternLit) return false;
      lanternLit = true;
      lanternRig.setLit(true);
      if (!alcoveOpen) {
        bellRung = true;
        openSecretAlcove();
      }
      activateBridgeDrop();
      vineVisual.visible = true;
      shortcutPlatforms.forEach((p) => {
        p.active = true;
      });
      return true;
    },
    update: (dt, elapsed, playerPos) => {
      const clampedDt = Math.min(Math.max(dt, 0), 0.05);

      // Rotating waterwheel
      wheelGroup.rotation.z -= clampedDt * 0.72;

      // Step 1: Animate mossy stone plugs & water spray burst droplets
      const pulledCount = (stonePlugs[0].pulled ? 1 : 0) + (stonePlugs[1].pulled ? 1 : 0);
      for (const plug of stonePlugs) {
        if (plug.pulled && plug.pullAnim < 1) {
          plug.pullAnim = Math.min(1, plug.pullAnim + clampedDt * 2.2);
          const eased = 1 - Math.pow(1 - plug.pullAnim, 3);
          plug.plugGroup.position.lerpVectors(plug.restPos, plug.pulledPos, eased);
          plug.plugGroup.rotation.x = eased * 0.65;
        }
        if (plug.pulled) {
          for (let d = 0; d < plug.sprayDroplets.length; d++) {
            const drop = plug.sprayDroplets[d];
            const cycle = (elapsed * 2.6 + d / plug.sprayDroplets.length) % 1;
            drop.position.set(
              Math.sin(elapsed * 7 + d * 2.1) * 0.35,
              0.25 + cycle * 0.55 - cycle * cycle * 2.1,
              0.5 + cycle * 4.4,
            );
            const sc = 0.6 + Math.sin(cycle * Math.PI) * 0.75;
            drop.scale.setScalar(sc);
          }
        } else {
          plug.runeMat.emissiveIntensity = 0.95 + Math.sin(elapsed * 4.0) * 0.35;
        }
      }

      // Smoothly float/raise the 3 giant walkable lilypads on the plunge pool
      for (const lp of giantLilypads) {
        const prevY = lp.currentY;
        const bob = lilypadsRaised ? Math.sin(elapsed * 2.1 + lp.phase) * 0.08 : 0;
        const targetY =
          pulledCount >= 2
            ? lp.raisedY + bob
            : pulledCount === 1
              ? poolSurfaceY - 0.38 + Math.sin(elapsed * 3.0 + lp.phase) * 0.06
              : lp.submergedY;
        lp.currentY = THREE.MathUtils.damp(lp.currentY, targetY, 3.4, clampedDt);
        lp.group.position.y = lp.currentY;
        lp.platform.maxY = lp.currentY;
        lp.platform.minY = lp.currentY - 0.55;
        lp.rippleMat.opacity = lilypadsRaised
          ? 0.42 + Math.sin(elapsed * 3.2 + lp.phase) * 0.18
          : pulledCount === 1
            ? 0.35
            : 0.12;
        lp.veinMat.emissiveIntensity = lilypadsRaised
          ? 0.75 + Math.sin(elapsed * 3.5 + lp.phase) * 0.25
          : 0.15;

        // Carry player smoothly with vertical bob while standing on raised lilypad
        if (
          lilypadsRaised &&
          playerPos &&
          Math.abs(lp.currentY - prevY) > 1e-4 &&
          playerPos.x >= lp.platform.minX - 0.2 &&
          playerPos.x <= lp.platform.maxX + 0.2 &&
          playerPos.z >= lp.platform.minZ - 0.2 &&
          playerPos.z <= lp.platform.maxZ + 0.2 &&
          Math.abs(playerPos.y - prevY) < 0.5
        ) {
          playerPos.y += lp.currentY - prevY;
        }
      }

      // Step 2: Suspension bridge drop animation
      if (bridgeDropped && bridgeAngle < Math.PI / 2) {
        bridgeAngle = Math.min(Math.PI / 2, bridgeAngle + clampedDt * 3.2);
        bridgePivot.rotation.x = bridgeAngle;
      }

      // Bronze Canyon Bell damped pendulum swing & golden resonance wave
      const springAcc = -28 * bellSwingAngle - 2.4 * bellSwingVel;
      bellSwingVel += springAcc * clampedDt;
      bellSwingAngle += bellSwingVel * clampedDt;
      bellPivot.rotation.z = bellSwingAngle;

      if (bellFlashTimer > 0) {
        bellFlashTimer = Math.max(0, bellFlashTimer - clampedDt);
        const t = 1 - bellFlashTimer / 1.6;
        bronzeMat.emissiveIntensity = 0.4 + (1 - t) * 1.9;
        clapperMat.emissiveIntensity = 1.0 + (1 - t) * 2.2;
        const waveScale = 1 + t * 5.2;
        bellWaveRing.scale.setScalar(waveScale);
        waveRingMat.opacity = (1 - t) * 0.75;
      } else {
        bronzeMat.emissiveIntensity = bellRung ? 0.55 : 0.32 + Math.sin(elapsed * 3.2) * 0.12;
        clapperMat.emissiveIntensity = 0.95;
        waveRingMat.opacity = 0;
      }

      // Step 3: Secret Waterfall Alcove stone curtain & water veil opening
      if (alcoveOpen && alcoveOpenAnim < 1) {
        alcoveOpenAnim = Math.min(1, alcoveOpenAnim + clampedDt * 1.45);
        const eased = 1 - Math.pow(1 - alcoveOpenAnim, 3);
        stoneCurtainLeft.position.x = -0.92 - eased * 1.65;
        stoneCurtainRight.position.x = 0.92 + eased * 1.65;
        veilMat.opacity = (1 - eased) * 0.68;
        waterfallVeil.visible = alcoveOpenAnim < 0.98;
      } else if (!alcoveOpen) {
        veilMat.opacity = 0.56 + Math.sin(elapsed * 4.4) * 0.12;
      }

      entryArchRig.update(elapsed);
      lanternRig.update(elapsed, lanternLit);
    },
    reset: () => {
      for (const plug of stonePlugs) {
        plug.pulled = false;
        plug.pullAnim = 0;
        plug.plugGroup.position.copy(plug.restPos);
        plug.plugGroup.rotation.set(0, plug.plugGroup.rotation.y, 0);
        plug.sprayGroup.visible = false;
        plug.runeMat.color.setHex(0x4ef7ea);
        plug.runeMat.emissive.setHex(0x1dd6cf);
        colliders?.setActive(plug.colId, true);
      }

      setLilypadsActive(false);
      for (const lp of giantLilypads) {
        lp.currentY = lp.submergedY;
        lp.group.position.y = lp.submergedY;
        lp.platform.maxY = lp.submergedY;
        lp.platform.minY = lp.submergedY - 0.55;
      }

      bridgeDropped = false;
      bridgeAngle = 0;
      bridgePivot.rotation.x = 0;
      rottedPillar.visible = true;
      colliders?.setActive('c2_rotted_pillar', true);
      droppedBridgePlat.active = false;

      bellRung = false;
      bellSwingAngle = 0;
      bellSwingVel = 0;
      bellFlashTimer = 0;
      bellPivot.rotation.z = 0;
      waveRingMat.opacity = 0;

      alcoveOpen = false;
      alcoveOpenAnim = 0;
      stoneCurtainLeft.position.x = -0.92;
      stoneCurtainRight.position.x = 0.92;
      waterfallVeil.visible = true;
      veilMat.opacity = 0.68;
      alcoveWallPlat.active = true;
      colliders?.setActive('c2_waterfall_alcove_wall', true);

      lanternLit = false;
      lanternRig.setLit(false);
      vineVisual.visible = false;
      shortcutPlatforms.forEach((p) => {
        p.active = false;
      });
    },
  };
}
