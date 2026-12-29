import * as THREE from 'three';
import type { MaterialLibrary } from '../materials';
import {
  createAncientLantern,
  createCheckpointStone,
  createGlowingBug,
  createGrappleRing,
  createGroundedGrappleArch,
} from '../props';
import { CH2_SHIFT, LANDMARKS, getTerrainHeight } from '../terrain';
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
  getTongueCandidates: () => TongueCandidate[];
  dropRottedBridge: () => boolean;
  igniteLantern: () => boolean;
  update: (dt: number, elapsed: number) => void;
  reset: () => void;
}

function createOverhangingBranchSupport(
  ringPos: THREE.Vector3,
  anchorX: number,
  anchorZ: number,
  mats: MaterialLibrary,
): THREE.Group {
  const g = new THREE.Group();
  const groundY = getTerrainHeight(anchorX, anchorZ);
  const branchTopY = ringPos.y + 1.95;

  // Deeply embedded mossy boulder footing seated solidly into the cliff rim
  const rockBase = new THREE.Mesh(new THREE.IcosahedronGeometry(1.35, 0), mats.stone);
  rockBase.scale.set(1.25, 1.35, 1.2);
  rockBase.position.set(anchorX, groundY - 0.65, anchorZ);
  rockBase.receiveShadow = true;
  g.add(rockBase);

  // Curved overhanging trunk + horizontal limb extending directly over the grapple ring
  const p0 = new THREE.Vector3(anchorX, groundY - 1.6, anchorZ);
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
  crownSide.position.set(p1.x + (ringPos.x - anchorX) * 0.14, p1.y + 0.95, p1.z + (ringPos.z - anchorZ) * 0.12);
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

export function buildChapter2Zone(scene: THREE.Scene, mats: MaterialLibrary): Chapter2Controller {
  const group = new THREE.Group();
  const platforms: PlatformBox[] = [];
  const bugs: BugCollectible[] = [];

  // Checkpoint stone
  const cpStoneX = -51.5 + CH2_SHIFT.x;
  const cpStoneZ = -24.5 + CH2_SHIFT.z;
  const cpRespX = -51 + CH2_SHIFT.x;
  const cpRespZ = -27.5 + CH2_SHIFT.z;
  const cpStone = createCheckpointStone(mats);
  cpStone.group.position.set(cpStoneX, getTerrainHeight(cpStoneX, cpStoneZ) - 0.05, cpStoneZ);
  group.add(cpStone.group);
  const checkpoint: CheckpointData = {
    id: 'cp_ch2',
    zone: 'chapter2',
    position: { x: cpRespX, y: getTerrainHeight(cpRespX, cpRespZ) + 0.25, z: cpRespZ },
    activated: false,
    mesh: cpStone.group,
    gemMat: cpStone.gemMat,
  };

  // Framed canyon overlook & broken bridge planks seated cleanly on level cliff rim
  const plankX = -47.5 + CH2_SHIFT.x;
  const plankZ = -35.8 + CH2_SHIFT.z;
  const plankBaseY = getTerrainHeight(plankX, plankZ);
  for (let i = 0; i < 3; i++) {
    const plank = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.22, 0.92), mats.wood);
    plank.position.set(plankX + i * 0.55, plankBaseY + 0.14 - i * 0.12, plankZ - i * 0.92);
    plank.rotation.set(0.14 * i, 0.5, 0);
    plank.castShadow = true;
    plank.receiveShadow = true;
    group.add(plank);
  }
  for (const side of [-1, 1]) {
    const postX = plankX + side * 1.65;
    const postZ = plankZ + side * 0.85;
    const py = getTerrainHeight(postX, postZ);
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.22, 1.85, 6), mats.bark);
    post.position.set(postX, py + 0.85, postZ);
    post.castShadow = true;
    group.add(post);
  }

  // 3 Branch grapple rings — each anchored solidly into high cliff edges
  const ring0Pos = new THREE.Vector3(-45.5 + CH2_SHIFT.x, 11, -42 + CH2_SHIFT.z);
  const ring0Mesh = createGrappleRing(mats);
  ring0Mesh.position.copy(ring0Pos);
  group.add(ring0Mesh);
  group.add(createOverhangingBranchSupport(ring0Pos, -54.8 + CH2_SHIFT.x, -36.8 + CH2_SHIFT.z, mats));

  const ring1Pos = new THREE.Vector3(
    LANDMARKS.chapter2.grappleRing1.x,
    LANDMARKS.chapter2.grappleRing1.y,
    LANDMARKS.chapter2.grappleRing1.z,
  );
  const ring1Mesh = createGrappleRing(mats);
  ring1Mesh.position.copy(ring1Pos);
  group.add(ring1Mesh);
  group.add(createOverhangingBranchSupport(ring1Pos, -30.5 + CH2_SHIFT.x, -48.5 + CH2_SHIFT.z, mats));

  const ring2Pos = new THREE.Vector3(
    LANDMARKS.chapter2.grappleRing2.x,
    LANDMARKS.chapter2.grappleRing2.y,
    LANDMARKS.chapter2.grappleRing2.z,
  );
  const ring2Mesh = createGrappleRing(mats);
  ring2Mesh.position.copy(ring2Pos);
  group.add(ring2Mesh);
  group.add(createOverhangingBranchSupport(ring2Pos, -56.6 + CH2_SHIFT.x, -50.8 + CH2_SHIFT.z, mats));

  // Grounded stone grapple arch perched cleanly on the level Ch2 canyon overlook rim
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
  platforms.push({
    id: 'c2_entry_arch_base',
    minX: archX - 1.15,
    maxX: archX + 1.15,
    minY: archY - 0.4,
    maxY: archY + 3.2,
    minZ: archZ - 1.15,
    maxZ: archZ + 1.15,
    kind: 'solid',
    active: true,
  });

  // Rotating waterwheel + grounded timber trestle frame
  const wheelPos = LANDMARKS.chapter2.waterwheel;
  const wheelFrame = new THREE.Group();
  wheelFrame.position.set(wheelPos.x, wheelPos.y, wheelPos.z);
  wheelFrame.rotation.y = Math.PI * 0.25;
  for (const legSide of [-1, 1]) {
    const trestle = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.42, 7.6, 6), mats.bark);
    trestle.position.set(legSide * 1.4, -3.2, -1.35);
    trestle.rotation.z = legSide * 0.24;
    trestle.castShadow = true;
    wheelFrame.add(trestle);
  }
  const axleSupport = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.45, 0.55), mats.wood);
  axleSupport.position.set(0, 0, -1.25);
  wheelFrame.add(axleSupport);
  group.add(wheelFrame);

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

  // Wooden puffer deck, rotted pillar & standing bridge
  const lanternLandmark = LANDMARKS.chapter2.lantern2;
  const deckX = -52.5 + CH2_SHIFT.x;
  const deckZ = -56.5 + CH2_SHIFT.z;
  const deckY = lanternLandmark.y;

  const deckMesh = new THREE.Mesh(new THREE.BoxGeometry(7.6, 0.6, 7.6), mats.wood);
  deckMesh.position.set(deckX, deckY - 0.3, deckZ);
  deckMesh.castShadow = true;
  deckMesh.receiveShadow = true;
  group.add(deckMesh);

  for (const dx of [-3.2, 3.2]) {
    for (const dz of [-3.2, 3.2]) {
      const px = deckX + dx;
      const pz = deckZ + dz;
      const bottomY = Math.min(getTerrainHeight(px, pz) - 1.5, deckY - 3);
      const legH = Math.max(3.5, deckY - bottomY);
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.42, legH, 6), mats.bark);
      leg.position.set(px, deckY - 0.3 - legH * 0.5, pz);
      leg.castShadow = true;
      group.add(leg);
    }
  }
  platforms.push({
    id: 'c2_puffer_deck',
    minX: deckX - 3.8,
    maxX: deckX + 3.8,
    minY: deckY - 2,
    maxY: deckY,
    minZ: deckZ - 3.8,
    maxZ: deckZ + 3.8,
    kind: 'solid',
    active: true,
  });

  const rottedPillarPos = new THREE.Vector3(-53.4 + CH2_SHIFT.x, deckY + 2.05, -52.9 + CH2_SHIFT.z);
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

  const bridgePivot = new THREE.Group();
  bridgePivot.position.set(-53.4 + CH2_SHIFT.x, deckY, -52.7 + CH2_SHIFT.z);
  const bridgeSlab = new THREE.Mesh(new THREE.BoxGeometry(3.8, 6.2, 0.45), mats.wood);
  bridgeSlab.position.set(0, 3.1, 0);
  bridgeSlab.castShadow = true;
  bridgeSlab.receiveShadow = true;
  bridgePivot.add(bridgeSlab);
  group.add(bridgePivot);

  const droppedBridgePlat: PlatformBox = {
    id: 'c2_dropped_bridge',
    minX: -55.8 + CH2_SHIFT.x,
    maxX: -51 + CH2_SHIFT.x,
    minY: deckY - 0.8,
    maxY: deckY + 0.18,
    minZ: -52.8 + CH2_SHIFT.z,
    maxZ: -46.4 + CH2_SHIFT.z,
    kind: 'solid',
    active: false,
  };
  platforms.push(droppedBridgePlat);

  // 2nd Ancient Lantern
  const lanternPos = new THREE.Vector3(lanternLandmark.x, lanternLandmark.y, lanternLandmark.z);
  const lanternRig = createAncientLantern(mats);
  lanternRig.group.position.copy(lanternPos);
  group.add(lanternRig.group);

  // Vine shortcut bridge
  const vineStart = new THREE.Vector3(-55.2 + CH2_SHIFT.x, lanternLandmark.y - 0.1, -41.5 + CH2_SHIFT.z);
  const vineEndX = -51.8 + CH2_SHIFT.x;
  const vineEndZ = -23.5 + CH2_SHIFT.z;
  const vineEnd = new THREE.Vector3(vineEndX, getTerrainHeight(vineEndX, vineEndZ) + 0.15, vineEndZ);
  const vineLen = vineStart.distanceTo(vineEnd);
  const vineMid = new THREE.Vector3().addVectors(vineStart, vineEnd).multiplyScalar(0.5);
  const vineVisual = new THREE.Group();
  const vineBridge = new THREE.Mesh(new THREE.BoxGeometry(3, 0.35, vineLen), mats.vine);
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

  let bridgeDropped = false;
  let bridgeAngle = 0;
  let lanternLit = false;
  const tmpWorld = new THREE.Vector3();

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
    getTongueCandidates: () => {
      const list: TongueCandidate[] = [
        { id: 'c2_entry_arch', kind: 'grapple', position: entryArchAttachPos, labelAz: 'Qədim Halqa · Sallan', active: true, range: 14.5 },
        { id: 'c2_ring_0', kind: 'grapple', position: ring0Pos, labelAz: 'Budaq Halqası · Sallan', active: true, range: 15.5 },
        { id: 'c2_ring_1', kind: 'grapple', position: ring1Pos, labelAz: 'Budaq Halqası · Sallan', active: true, range: 15.5 },
        { id: 'c2_ring_2', kind: 'grapple', position: ring2Pos, labelAz: 'Budaq Halqası · Sallan', active: true, range: 15.5 },
      ];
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
      if (!lanternLit) {
        list.push({
          id: 'c2_lantern',
          kind: 'lantern',
          position: { x: lanternPos.x, y: lanternPos.y + 2.8, z: lanternPos.z },
          labelAz: '2-ci Qədim Fənər · Yandır',
          active: true,
          range: 10,
        });
      }
      return list;
    },
    dropRottedBridge: () => {
      if (bridgeDropped) return false;
      bridgeDropped = true;
      rottedPillar.visible = false;
      droppedBridgePlat.active = true;
      return true;
    },
    igniteLantern: () => {
      if (lanternLit) return false;
      lanternLit = true;
      lanternRig.setLit(true);
      vineVisual.visible = true;
      shortcutPlatforms.forEach((p) => {
        p.active = true;
      });
      return true;
    },
    update: (dt, elapsed) => {
      wheelGroup.rotation.z -= dt * 0.72;
      if (bridgeDropped && bridgeAngle < Math.PI / 2) {
        bridgeAngle = Math.min(Math.PI / 2, bridgeAngle + dt * 3.2);
        bridgePivot.rotation.x = bridgeAngle;
      }
      entryArchRig.update(elapsed);
      lanternRig.update(elapsed, lanternLit);
    },
    reset: () => {
      bridgeDropped = false;
      bridgeAngle = 0;
      bridgePivot.rotation.x = 0;
      rottedPillar.visible = true;
      droppedBridgePlat.active = false;
      lanternLit = false;
      lanternRig.setLit(false);
      vineVisual.visible = false;
      shortcutPlatforms.forEach((p) => {
        p.active = false;
      });
    },
  };
}
