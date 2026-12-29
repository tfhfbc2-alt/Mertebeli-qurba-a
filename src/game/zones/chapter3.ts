import * as THREE from 'three';
import type { MaterialLibrary } from '../materials';
import {
  createAncientLantern,
  createCheckpointStone,
  createCrystalPillarMesh,
  createGlowMushroom,
  createGlowingBug,
} from '../props';
import { evaluateCrystalPuzzle } from '../rules';
import { CH3_SHIFT, LANDMARKS, getTerrainHeight } from '../terrain';
import type { BugCollectible, CheckpointData, PlatformBox, TongueCandidate } from '../types';

export interface Chapter3Controller {
  group: THREE.Group;
  platforms: PlatformBox[];
  bugs: BugCollectible[];
  checkpoint: CheckpointData;
  lanternPos: THREE.Vector3;
  readonly lanternLit: boolean;
  readonly doorOpened: boolean;
  getTongueCandidates: () => TongueCandidate[];
  handleTongueAction: (id: string) => string | null;
  igniteLantern: () => boolean;
  forceOpenDoor: () => void;
  update: (dt: number, elapsed: number, crabBlocking: boolean) => void;
  reset: () => void;
}


function createBeamSegment(from: THREE.Vector3, to: THREE.Vector3): THREE.Mesh {
  const len = from.distanceTo(to);
  const mat = new THREE.MeshBasicMaterial({ color: 0xffe985, transparent: true, opacity: 0.88 });
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, len, 8), mat);
  mesh.position.copy(from).add(to).multiplyScalar(0.5);
  const dir = new THREE.Vector3().subVectors(to, from).normalize();
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
  return mesh;
}

export function buildChapter3Zone(scene: THREE.Scene, mats: MaterialLibrary): Chapter3Controller {
  const group = new THREE.Group();
  const platforms: PlatformBox[] = [];
  const bugs: BugCollectible[] = [];

  // Glowing cave mushrooms framing the perimeter (clear of the open West entrance mouth)
  const mushCoords: ReadonlyArray<[number, number, number]> = [
    [54.5 + CH3_SHIFT.x, 51.2 + CH3_SHIFT.z, 1.35],
    [56.2 + CH3_SHIFT.x, 37.2 + CH3_SHIFT.z, 1.25],
    [64 + CH3_SHIFT.x, 34.8 + CH3_SHIFT.z, 1.45],
    [73.0 + CH3_SHIFT.x, 39.8 + CH3_SHIFT.z, 1.3],
    [73.5 + CH3_SHIFT.x, 49.2 + CH3_SHIFT.z, 1.25],
    [61.5 + CH3_SHIFT.x, 52.8 + CH3_SHIFT.z, 1.35],
  ];
  for (const [mx, mz, sc] of mushCoords) {
    const m = createGlowMushroom(mats, sc);
    m.position.set(mx, getTerrainHeight(mx, mz) - 0.1, mz);
    group.add(m);
  }

  // Checkpoint stone seated cleanly in the open sunlit plaza outside the West cave doorway
  const cpStoneX = 44.2 + CH3_SHIFT.x;
  const cpStoneZ = 48.8 + CH3_SHIFT.z;
  const cpRespX = 46.2 + CH3_SHIFT.x;
  const cpRespZ = 47.6 + CH3_SHIFT.z;
  const cpStone = createCheckpointStone(mats);
  cpStone.group.position.set(cpStoneX, getTerrainHeight(cpStoneX, cpStoneZ) - 0.05, cpStoneZ);
  group.add(cpStone.group);
  const checkpoint: CheckpointData = {
    id: 'cp_ch3',
    zone: 'chapter3',
    position: { x: cpRespX, y: getTerrainHeight(cpRespX, cpRespZ) + 0.25, z: cpRespZ },
    activated: false,
    mesh: cpStone.group,
    gemMat: cpStone.gemMat,
  };

  // Emitter crystal & 3 rotatable brass-ringed crystal pillars (Sheet 1 concept art)
  const p1Landmark = LANDMARKS.chapter3.crystalPillar1;
  const p2Landmark = LANDMARKS.chapter3.crystalPillar2;
  const p3Landmark = LANDMARKS.chapter3.crystalPillar3;
  const lanternLandmark = LANDMARKS.chapter3.lantern3;

  const emitterX = 53.5 + CH3_SHIFT.x;
  const emitterZ = 45 + CH3_SHIFT.z;
  const emitterGroundY = getTerrainHeight(emitterX, emitterZ);
  const emitterPos = new THREE.Vector3(emitterX, emitterGroundY + 1.85, emitterZ);

  const emitterBrass = new THREE.MeshStandardMaterial({ color: 0xc29855, roughness: 0.3, metalness: 0.72 });
  const emitterCrystalMat = new THREE.MeshStandardMaterial({
    color: 0x74f4ff,
    emissive: 0x5c8fff,
    emissiveIntensity: 1.05,
    roughness: 0.14,
    metalness: 0.24,
  });

  const emitterOrb = new THREE.Mesh(new THREE.OctahedronGeometry(0.78, 0), emitterCrystalMat);
  emitterOrb.scale.set(0.86, 1.32, 0.86);
  emitterOrb.position.copy(emitterPos);
  group.add(emitterOrb);

  const emitterRing = new THREE.Mesh(new THREE.TorusGeometry(0.95, 0.09, 8, 22), emitterBrass);
  emitterRing.position.copy(emitterPos);
  emitterRing.rotation.set(0.55, 0.35, 0);
  group.add(emitterRing);

  const emitterBase = new THREE.Mesh(new THREE.CylinderGeometry(0.82, 1.15, 1.25, 6), mats.darkStone);
  emitterBase.position.set(emitterX, emitterGroundY + 0.55, emitterZ);
  group.add(emitterBase);

  const emitterCollar = new THREE.Mesh(new THREE.TorusGeometry(0.84, 0.08, 7, 16), emitterBrass);
  emitterCollar.rotation.x = Math.PI / 2;
  emitterCollar.position.set(emitterX, emitterGroundY + 1.15, emitterZ);
  group.add(emitterCollar);

  const p1Pos = new THREE.Vector3(p1Landmark.x, p1Landmark.y + 1.85, p1Landmark.z);
  const p2Pos = new THREE.Vector3(p2Landmark.x, p2Landmark.y + 1.85, p2Landmark.z);
  const p3Pos = new THREE.Vector3(p3Landmark.x, p3Landmark.y + 1.85, p3Landmark.z);
  const crabX = 66.5 + CH3_SHIFT.x;
  const crabZ = 43 + CH3_SHIFT.z;
  const crabBlockPos = new THREE.Vector3(crabX, getTerrainHeight(crabX, crabZ) + 1.85, crabZ);

  const lockX = 68.5 + CH3_SHIFT.x;
  const lockZ = 47.4 + CH3_SHIFT.z;
  const lockGroundY = getTerrainHeight(lockX, lockZ);
  const lockPos = new THREE.Vector3(lockX, lockGroundY + 1.85, lockZ);

  const pillar1 = createCrystalPillarMesh(mats);
  pillar1.group.position.set(p1Landmark.x, p1Landmark.y, p1Landmark.z);
  group.add(pillar1.group);

  const pillar2 = createCrystalPillarMesh(mats);
  pillar2.group.position.set(p2Landmark.x, p2Landmark.y, p2Landmark.z);
  group.add(pillar2.group);

  const pillar3 = createCrystalPillarMesh(mats);
  pillar3.group.position.set(p3Landmark.x, p3Landmark.y, p3Landmark.z);
  group.add(pillar3.group);

  const lockPedestal = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.95, 1.6, 6), mats.darkStone);
  lockPedestal.position.set(lockX, lockGroundY + 0.65, lockZ);
  group.add(lockPedestal);

  const lockGemMat = new THREE.MeshStandardMaterial({
    color: 0x526bf5,
    emissive: 0xffd166,
    emissiveIntensity: 0.12,
    roughness: 0.25,
  });
  const lockGem = new THREE.Mesh(new THREE.OctahedronGeometry(0.58, 0), lockGemMat);
  lockGem.position.copy(lockPos);
  group.add(lockGem);

  // =========================================================================
  // CARVED GLOWING CRYSTAL SHRINE (REPLACES RAW RECTANGULAR CHAMBER BOXES)
  // =========================================================================
  const chamberY = lanternLandmark.y;
  const shrineGroup = new THREE.Group();

  // Stepped octagonal shrine plinth
  const shrinePlinth = new THREE.Mesh(new THREE.CylinderGeometry(3.4, 3.85, 0.42, 8), mats.darkStone);
  shrinePlinth.position.set(lanternLandmark.x, chamberY + 0.14, lanternLandmark.z + 0.35);
  shrinePlinth.receiveShadow = true;
  shrineGroup.add(shrinePlinth);

  // Recessed side & rear masonry walls with top cornice trim
  const walls: ReadonlyArray<[string, number, number, number, number]> = [
    ['c3_wall_left', lanternLandmark.x - 2.6, lanternLandmark.z + 0.5, 1.0, 5.2],
    ['c3_wall_right', lanternLandmark.x + 2.6, lanternLandmark.z + 0.5, 1.0, 5.2],
    ['c3_wall_back', lanternLandmark.x, lanternLandmark.z + 2.8, 6.2, 1.0],
  ];
  for (const [id, wx, wz, ww, wd] of walls) {
    const wall = new THREE.Mesh(new THREE.BoxGeometry(ww * 0.92, 5.2, wd * 0.92), mats.caveStone);
    wall.position.set(wx, chamberY + 2.45, wz);
    wall.castShadow = true;
    wall.receiveShadow = true;
    shrineGroup.add(wall);

    const cornice = new THREE.Mesh(new THREE.BoxGeometry(ww + 0.24, 0.44, wd + 0.24), mats.darkStone);
    cornice.position.set(wx, chamberY + 5.15, wz);
    shrineGroup.add(cornice);

    platforms.push({
      id,
      minX: wx - ww * 0.5,
      maxX: wx + ww * 0.5,
      minY: chamberY - 0.5,
      maxY: chamberY + 5.4,
      minZ: wz - wd * 0.5,
      maxZ: wz + wd * 0.5,
      kind: 'solid',
      active: true,
    });
  }

  // 4 Carved stone corner columns with glowing turquoise rune collars
  const colPositions: ReadonlyArray<[number, number]> = [
    [lanternLandmark.x - 2.6, lanternLandmark.z - 1.9],
    [lanternLandmark.x + 2.6, lanternLandmark.z - 1.9],
    [lanternLandmark.x - 2.75, lanternLandmark.z + 2.85],
    [lanternLandmark.x + 2.75, lanternLandmark.z + 2.85],
  ];
  for (const [cx, cz] of colPositions) {
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.56, 5.6, 8), mats.stone);
    col.position.set(cx, chamberY + 2.7, cz);
    col.castShadow = true;
    shrineGroup.add(col);

    const runeRing = new THREE.Mesh(new THREE.CylinderGeometry(0.51, 0.51, 0.28, 8), mats.glowMushroomCap);
    runeRing.position.set(cx, chamberY + 3.65, cz);
    shrineGroup.add(runeRing);

    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.52, 0.42, 8), mats.darkStone);
    cap.position.set(cx, chamberY + 5.55, cz);
    shrineGroup.add(cap);
  }

  // Carved overarching stone lintel & pediment above the sliding shrine door
  const lintel = new THREE.Mesh(new THREE.BoxGeometry(6.4, 0.85, 1.35), mats.darkStone);
  lintel.position.set(lanternLandmark.x, chamberY + 5.55, lanternLandmark.z - 1.85);
  lintel.castShadow = true;
  shrineGroup.add(lintel);

  const keystone = new THREE.Mesh(new THREE.OctahedronGeometry(0.55, 0), mats.crystal);
  keystone.scale.set(0.85, 1.2, 0.6);
  keystone.position.set(lanternLandmark.x, chamberY + 5.65, lanternLandmark.z - 2.45);
  shrineGroup.add(keystone);
  group.add(shrineGroup);

  // Sliding carved stone shrine door with glowing inlaid crystal sigil
  const doorClosedY = chamberY + 2.6;
  const doorOpenY = chamberY - 3.6;
  const stoneDoor = new THREE.Group();
  stoneDoor.position.set(lanternLandmark.x, doorClosedY, lanternLandmark.z - 1.8);
  const doorSlab = new THREE.Mesh(new THREE.BoxGeometry(4.4, 5.0, 0.92), mats.stone);
  doorSlab.castShadow = true;
  doorSlab.receiveShadow = true;
  stoneDoor.add(doorSlab);
  const doorSigil = new THREE.Mesh(new THREE.OctahedronGeometry(0.68, 0), mats.crystal);
  doorSigil.scale.set(0.75, 1.35, 0.35);
  doorSigil.position.set(0, 0.25, -0.48);
  stoneDoor.add(doorSigil);
  group.add(stoneDoor);

  const doorPlatform: PlatformBox = {
    id: 'c3_stone_door',
    minX: lanternLandmark.x - 2.2,
    maxX: lanternLandmark.x + 2.2,
    minY: chamberY - 0.5,
    maxY: chamberY + 5.2,
    minZ: lanternLandmark.z - 2.35,
    maxZ: lanternLandmark.z - 1.25,
    kind: 'solid',
    active: true,
  };
  platforms.push(doorPlatform);

  // 5 beam segments
  const beamEmitterToP1 = createBeamSegment(emitterPos, p1Pos);
  const beamP1ToP2 = createBeamSegment(p1Pos, p2Pos);
  const beamP2ToCrab = createBeamSegment(p2Pos, crabBlockPos);
  const beamP2ToP3 = createBeamSegment(p2Pos, p3Pos);
  const beamP3ToLock = createBeamSegment(p3Pos, lockPos);
  group.add(beamEmitterToP1, beamP1ToP2, beamP2ToCrab, beamP2ToP3, beamP3ToLock);

  // 3rd Ancient Lantern
  const lanternPos = new THREE.Vector3(lanternLandmark.x, lanternLandmark.y, lanternLandmark.z);
  const lanternRig = createAncientLantern(mats);
  lanternRig.group.position.copy(lanternPos);
  group.add(lanternRig.group);

  // Glowing exit trail back toward Hub
  const exitTrail = new THREE.Group();
  for (let i = 0; i < 7; i++) {
    const t = i / 6;
    const gx = THREE.MathUtils.lerp(61 + CH3_SHIFT.x, 52, t);
    const gz = THREE.MathUtils.lerp(47.5 + CH3_SHIFT.z, 88, t);
    const marker = new THREE.Mesh(new THREE.OctahedronGeometry(0.42, 0), mats.glowMushroomCap);
    marker.position.set(gx, getTerrainHeight(gx, gz) + 1.35, gz);
    exitTrail.add(marker);
  }
  exitTrail.visible = false;
  group.add(exitTrail);

  // 3 Chapter 3 glowing bugs
  const bugDefs: ReadonlyArray<[string, number, number, number]> = [
    ['c3_bug_1', 56.2 + CH3_SHIFT.x, getTerrainHeight(56.2 + CH3_SHIFT.x, 38.8 + CH3_SHIFT.z) + 2.8, 38.8 + CH3_SHIFT.z],
    ['c3_bug_2', 71.2 + CH3_SHIFT.x, getTerrainHeight(71.2 + CH3_SHIFT.x, 41.2 + CH3_SHIFT.z) + 2.1, 41.2 + CH3_SHIFT.z],
    ['c3_bug_3', 64.2 + CH3_SHIFT.x, getTerrainHeight(64.2 + CH3_SHIFT.x, 51.8 + CH3_SHIFT.z) + 2, 51.8 + CH3_SHIFT.z],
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

  const solvedHeadings = [
    Math.atan2(p2Pos.x - p1Pos.x, p2Pos.z - p1Pos.z),
    Math.atan2(p3Pos.x - p2Pos.x, p3Pos.z - p2Pos.z),
    Math.atan2(lockPos.x - p3Pos.x, lockPos.z - p3Pos.z),
  ];
  const solvedSteps: [number, number, number] = [1, 2, 3];
  let pillarSteps: [number, number, number] = [0, 1, 1];
  let doorOpened = false;
  let lanternLit = false;

  const getTurretYaw = (idx: number, step: number): number => {
    const delta = (((step - solvedSteps[idx]) % 4) + 4) % 4;
    return solvedHeadings[idx] + delta * (Math.PI / 2);
  };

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
      return doorOpened;
    },
    getTongueCandidates: () => {
      const list: TongueCandidate[] = [];
      if (!doorOpened) {
        list.push(
          { id: 'c3_pillar_0', kind: 'crystal_pillar', position: p1Pos, labelAz: '1-ci Büllur Sütun · Çevir', active: true, range: 14 },
          { id: 'c3_pillar_1', kind: 'crystal_pillar', position: p2Pos, labelAz: '2-ci Büllur Sütun · Çevir', active: true, range: 14 },
          { id: 'c3_pillar_2', kind: 'crystal_pillar', position: p3Pos, labelAz: '3-cü Büllur Sütun · Çevir', active: true, range: 14 },
        );
      }
      if (!lanternLit && doorOpened) {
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
    handleTongueAction: (id) => {
      if (id === 'c3_pillar_0') {
        pillarSteps = [(pillarSteps[0] + 1) % 4, pillarSteps[1], pillarSteps[2]];
        return pillarSteps[0] === 1
          ? '1-ci büllur sütun şüanı növbəti sütuna yönəltdi!'
          : '1-ci büllur sütun çevrildi.';
      }
      if (id === 'c3_pillar_1') {
        pillarSteps = [pillarSteps[0], (pillarSteps[1] + 1) % 4, pillarSteps[2]];
        return pillarSteps[1] === 2
          ? '2-ci büllur sütun şüanı 3-cü sütuna yönəltdi!'
          : '2-ci büllur sütun çevrildi.';
      }
      if (id === 'c3_pillar_2') {
        pillarSteps = [pillarSteps[0], pillarSteps[1], (pillarSteps[2] + 1) % 4];
        return pillarSteps[2] === 3
          ? '3-cü büllur sütun daş qapının kilidinə tuşlandı!'
          : '3-cü büllur sütun çevrildi.';
      }
      return null;
    },
    igniteLantern: () => {
      if (lanternLit) return false;
      lanternLit = true;
      lanternRig.coreMat.color.setHex(0xffe484);
      lanternRig.coreMat.emissiveIntensity = 2;
      lanternRig.beamMesh.visible = true;
      exitTrail.visible = true;
      return true;
    },
    forceOpenDoor: () => {
      pillarSteps = [1, 2, 3];
      doorOpened = true;
      doorPlatform.active = false;
      stoneDoor.position.y = doorOpenY;
    },
    update: (dt, elapsed, crabBlocking) => {
      [pillar1.rotator, pillar2.rotator, pillar3.rotator].forEach((rotator, idx) => {
        const targetYaw = getTurretYaw(idx, pillarSteps[idx]);
        rotator.rotation.y = THREE.MathUtils.damp(rotator.rotation.y, targetYaw, 10, dt);
      });

      const res = evaluateCrystalPuzzle(pillarSteps, crabBlocking);
      beamP1ToP2.visible = res.seg1Lit;
      beamP2ToCrab.visible = res.seg2Lit && res.blockedByCrab;
      beamP2ToP3.visible = res.seg2Lit && !res.blockedByCrab;
      beamP3ToLock.visible = res.seg3Lit;

      pillar1.crystalMat.emissiveIntensity = 0.85 + Math.sin(elapsed * 3) * 0.12;
      pillar2.crystalMat.emissiveIntensity = res.seg1Lit ? 1.15 : 0.45;
      pillar3.crystalMat.emissiveIntensity = res.seg2Lit && !res.blockedByCrab ? 1.25 : 0.45;

      lockGemMat.emissiveIntensity = res.doorUnlocked ? 1.85 : 0.12;
      lockGem.rotation.y = elapsed * (res.doorUnlocked ? 3 : 0.6);

      if (res.doorUnlocked && !doorOpened) {
        doorOpened = true;
        doorPlatform.active = false;
      }
      const targetDoorY = doorOpened ? doorOpenY : doorClosedY;
      stoneDoor.position.y = THREE.MathUtils.damp(stoneDoor.position.y, targetDoorY, 4.5, dt);

      if (lanternLit) {
        lanternRig.coreMesh.rotation.y = elapsed * 1.6;
      }
    },
    reset: () => {
      pillarSteps = [0, 1, 1];
      doorOpened = false;
      doorPlatform.active = true;
      stoneDoor.position.y = doorClosedY;
      lanternLit = false;
      lanternRig.coreMat.color.setHex(0x556452);
      lanternRig.coreMat.emissiveIntensity = 0.06;
      lanternRig.beamMesh.visible = false;
      exitTrail.visible = false;
    },
  };
}
