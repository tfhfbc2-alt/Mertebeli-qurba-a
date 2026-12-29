import * as THREE from 'three';
import type { MaterialLibrary } from '../materials';
import {
  createAncientLantern,
  createCheckpointStone,
  createGlowingBug,
  createStylizedTree,
  createTrampolineMushroom,
} from '../props';
import { stepScaleLift } from '../rules';
import { CH1_SHIFT, LANDMARKS, getTerrainHeight } from '../terrain';
import type {
  BugCollectible,
  CheckpointData,
  PlatformBox,
  ScaleLiftState,
  TongueCandidate,
} from '../types';

export interface Chapter1Controller {
  group: THREE.Group;
  platforms: PlatformBox[];
  bugs: BugCollectible[];
  checkpoint: CheckpointData;
  lanternPos: THREE.Vector3;
  readonly lanternLit: boolean;
  getTongueCandidates: () => TongueCandidate[];
  handleTongueAction: (id: string) => string | null;
  igniteLantern: () => boolean;
  update: (dt: number, elapsed: number, playerPos: THREE.Vector3) => void;
  reset: () => void;
}

export function buildChapter1Zone(scene: THREE.Scene, mats: MaterialLibrary): Chapter1Controller {
  const group = new THREE.Group();
  const platforms: PlatformBox[] = [];
  const bugs: BugCollectible[] = [];

  // Checkpoint stone (positioned cleanly alongside the Ch1 trail, clear of tunnel & signpost)
  const cpStoneX = -42.5 + CH1_SHIFT.x;
  const cpStoneZ = 36.2 + CH1_SHIFT.z;
  const cpRespX = -44.0 + CH1_SHIFT.x;
  const cpRespZ = 34.4 + CH1_SHIFT.z;
  const cpStone = createCheckpointStone(mats);
  cpStone.group.position.set(cpStoneX, getTerrainHeight(cpStoneX, cpStoneZ) - 0.05, cpStoneZ);
  group.add(cpStone.group);
  const checkpoint: CheckpointData = {
    id: 'cp_ch1',
    zone: 'chapter1',
    position: { x: cpRespX, y: getTerrainHeight(cpRespX, cpRespZ) + 0.25, z: cpRespZ },
    activated: false,
    mesh: cpStone.group,
    gemMat: cpStone.gemMat,
  };

  // =========================================================================
  // NATURAL MOSSY-BOULDER & HOLLOW-LOG ARCHWAY (REPLACES RAW GREY BOX WALLS)
  // =========================================================================
  const tunnelPos = LANDMARKS.chapter1.hollowLogTunnel;
  const tunnelGroup = new THREE.Group();

  // Main curved hollow-log canopy aligned E-W with the flattened approach trail
  const logRoof = new THREE.Mesh(
    new THREE.CylinderGeometry(2.35, 2.48, 8.6, 12, 1, false, -Math.PI * 0.14, Math.PI * 1.28),
    mats.bark,
  );
  logRoof.rotation.z = Math.PI / 2;
  logRoof.position.set(tunnelPos.x, tunnelPos.y + 1.52, tunnelPos.z);
  logRoof.castShadow = true;
  logRoof.receiveShadow = true;
  tunnelGroup.add(logRoof);

  // Carved bark mouth rims & mossy eyebrow tufts at East & West entrances
  const collarGeo = new THREE.TorusGeometry(2.38, 0.26, 7, 14, Math.PI * 1.12);
  for (const endX of [-4.15, 4.15]) {
    const collar = new THREE.Mesh(collarGeo, mats.bark);
    collar.rotation.y = Math.PI / 2;
    collar.rotation.z = -Math.PI * 0.06;
    collar.position.set(tunnelPos.x + endX, tunnelPos.y + 1.52, tunnelPos.z);
    collar.castShadow = true;
    tunnelGroup.add(collar);

    // Moss & hanging vine accents crowning each doorway
    for (let m = -2; m <= 2; m++) {
      const a = Math.PI * 0.5 + m * 0.32;
      const tuft = new THREE.Mesh(
        new THREE.DodecahedronGeometry(0.42 + (Math.abs(m) % 2) * 0.12, 0),
        m % 2 === 0 ? mats.leafBright : mats.leafCanopy,
      );
      tuft.scale.set(0.85, 0.58, 1.05);
      tuft.position.set(
        tunnelPos.x + endX + (endX > 0 ? 0.14 : -0.14),
        tunnelPos.y + 1.52 + Math.sin(a) * 2.42,
        tunnelPos.z + Math.cos(a) * 2.38,
      );
      tunnelGroup.add(tuft);
    }
  }

  // Moss cushions along the top ridge of the fallen log
  for (const mx of [-2.4, -0.5, 1.5, 2.9]) {
    const mossCap = new THREE.Mesh(new THREE.DodecahedronGeometry(0.75, 0), mats.leafCanopy);
    mossCap.scale.set(1.4, 0.36, 1.15);
    mossCap.position.set(tunnelPos.x + mx, tunnelPos.y + 3.88, tunnelPos.z + (mx * 0.12));
    tunnelGroup.add(mossCap);
  }

  // Sculpted natural mossy-boulder cliff flanks (zero raw grey boxes!)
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
      const baseY = getTerrainHeight(worldX, worldZ);

      const boulder = new THREE.Mesh(rockGeo, dark ? mats.darkStone : mats.stone);
      boulder.scale.set(sx, sy, sz);
      boulder.rotation.set(i * 0.45, i * 1.1, i * 0.3);
      boulder.position.set(worldX, baseY + sy * 0.56, worldZ);
      boulder.castShadow = true;
      boulder.receiveShadow = true;
      tunnelGroup.add(boulder);

      // Soft moss cap seated on top of each flank boulder
      const cap = new THREE.Mesh(mossCapGeo, i % 2 === 0 ? mats.leafCanopy : mats.leafBright);
      cap.scale.set(sx * 0.86, sy * 0.34, sz * 0.84);
      cap.position.set(worldX, baseY + sy * 1.24, worldZ);
      cap.receiveShadow = true;
      tunnelGroup.add(cap);
    }

    // Natural root buttress arching from log into the flank boulders
    const root = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.52, 3.4, 7), mats.bark);
    root.position.set(tunnelPos.x + flank.side * 0.4, wy + 1.35, tunnelPos.z + flank.side * 2.85);
    root.rotation.x = flank.side * 0.68;
    root.castShadow = true;
    tunnelGroup.add(root);

    // Side-blocker solid collision matching the natural mossy boulder flanks
    platforms.push({
      id: `c1_tunnel_wall_${flank.side}`,
      minX: tunnelPos.x - 4.1,
      maxX: tunnelPos.x + 4.1,
      minY: wy - 1,
      maxY: wy + 3.4,
      minZ: wz - 1.9,
      maxZ: wz + 1.9,
      kind: 'solid',
      active: true,
    });
  }
  group.add(tunnelGroup);

  platforms.push({
    id: 'c1_tunnel_ceiling',
    minX: tunnelPos.x - 4.1,
    maxX: tunnelPos.x + 4.1,
    minY: tunnelPos.y + 1.58,
    maxY: tunnelPos.y + 3.85,
    minZ: tunnelPos.z - 2.6,
    maxZ: tunnelPos.z + 2.6,
    kind: 'ceiling',
    active: true,
  });

  // Stepping tree stump beside the East mouth (lets player hop onto hollow-log roof for c1_bug_1)
  const stumpX = tunnelPos.x + 5.2;
  const stumpZ = tunnelPos.z - 2.7;
  const stumpY = getTerrainHeight(stumpX, stumpZ);
  const stump = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 1.18, 2.2, 8), mats.bark);
  stump.position.set(stumpX, stumpY + 0.9, stumpZ);
  stump.castShadow = true;
  stump.receiveShadow = true;
  group.add(stump);
  platforms.push({
    id: 'c1_stump',
    minX: stumpX - 1.05,
    maxX: stumpX + 1.05,
    minY: stumpY - 0.5,
    maxY: stumpY + 2.0,
    minZ: stumpZ - 1.05,
    maxZ: stumpZ + 1.05,
    kind: 'solid',
    active: true,
  });

  // =========================================================================
  // SMOOTH TERRACED MUSHROOM VALLEY (FLUSH BOUNCE PADS & MOSSY RIM STONES)
  // =========================================================================
  const valleyRimCoords: ReadonlyArray<[number, number, number]> = [
    [-58.5 + CH1_SHIFT.x, 10.5 + CH1_SHIFT.z, 1.15],
    [-61.0 + CH1_SHIFT.x, 5.2 + CH1_SHIFT.z, 1.35],
    [-67.5 + CH1_SHIFT.x, 4.4 + CH1_SHIFT.z, 1.25],
    [-73.2 + CH1_SHIFT.x, 8.2 + CH1_SHIFT.z, 1.3],
    [-73.8 + CH1_SHIFT.x, 17.8 + CH1_SHIFT.z, 1.18],
    [-67.2 + CH1_SHIFT.x, 22.8 + CH1_SHIFT.z, 1.28],
  ];
  for (let i = 0; i < valleyRimCoords.length; i++) {
    const [rx, rz, sc] = valleyRimCoords[i];
    const ry = getTerrainHeight(rx, rz);
    const rimStone = new THREE.Mesh(rockGeo, i % 2 === 0 ? mats.stone : mats.darkStone);
    rimStone.scale.set(sc * 1.25, sc * 0.58, sc * 1.05);
    rimStone.rotation.set(0.2, i * 1.05, 0.15);
    rimStone.position.set(rx, ry + sc * 0.22, rz);
    rimStone.receiveShadow = true;
    rimStone.castShadow = true;
    group.add(rimStone);

    const rimMoss = new THREE.Mesh(mossCapGeo, mats.leafBright);
    rimMoss.scale.set(sc * 0.92, sc * 0.22, sc * 0.8);
    rimMoss.position.set(rx, ry + sc * 0.52, rz);
    group.add(rimMoss);
  }

  // Trampoline mushrooms seated dead-flat on the terraced valley floor
  const tramp1Pos = LANDMARKS.chapter1.trampoline1;
  const tramp1Mesh = createTrampolineMushroom(mats);
  tramp1Mesh.position.set(tramp1Pos.x, tramp1Pos.y - 0.12, tramp1Pos.z);
  group.add(tramp1Mesh);
  platforms.push({
    id: 'c1_mush_1',
    minX: tramp1Pos.x - 1.85,
    maxX: tramp1Pos.x + 1.85,
    minY: tramp1Pos.y - 0.5,
    maxY: tramp1Pos.y + 1.45,
    minZ: tramp1Pos.z - 1.85,
    maxZ: tramp1Pos.z + 1.85,
    kind: 'trampoline',
    bounceVy: 15.2,
    active: true,
    mesh: tramp1Mesh,
  });

  const tramp2Pos = LANDMARKS.chapter1.trampoline2;
  const tramp2Mesh = createTrampolineMushroom(mats);
  tramp2Mesh.position.set(tramp2Pos.x, tramp2Pos.y - 0.12, tramp2Pos.z);
  group.add(tramp2Mesh);
  platforms.push({
    id: 'c1_mush_2',
    minX: tramp2Pos.x - 1.85,
    maxX: tramp2Pos.x + 1.85,
    minY: tramp2Pos.y - 0.5,
    maxY: tramp2Pos.y + 1.45,
    minZ: tramp2Pos.z - 1.85,
    maxZ: tramp2Pos.z + 1.85,
    kind: 'trampoline',
    bounceVy: 15.8,
    active: true,
    mesh: tramp2Mesh,
  });

  // =========================================================================
  // COUNTERWEIGHT SCALE LIFT & HEAVY PULLABLE LOG
  // =========================================================================
  const scalePos = LANDMARKS.chapter1.scaleLift;
  const lanternLandmark = LANDMARKS.chapter1.lantern1;
  const liftMinY = scalePos.y + 0.35;
  const liftMaxY = lanternLandmark.y + 0.15;
  const liftSpan = Math.max(4.5, liftMaxY - liftMinY);

  const post = new THREE.Mesh(new THREE.BoxGeometry(1.15, liftSpan + 4.4, 1.15), mats.bark);
  post.position.set(scalePos.x, scalePos.y + (liftSpan + 3.4) * 0.5, scalePos.z);
  post.castShadow = true;
  group.add(post);

  const beam = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.65, 8.8), mats.wood);
  beam.position.set(scalePos.x, liftMaxY + 2.4, scalePos.z);
  beam.rotation.y = Math.PI * 0.18;
  group.add(beam);

  const padX = scalePos.x + 2.6;
  const padZ = scalePos.z + 2.4;
  const padBaseY = getTerrainHeight(padX, padZ);
  const scalePad = new THREE.Mesh(new THREE.CylinderGeometry(2, 2.25, 0.45, 8), mats.stone);
  scalePad.position.set(padX, padBaseY + 0.25, padZ);
  scalePad.receiveShadow = true;
  group.add(scalePad);

  const scaleRing = new THREE.Mesh(
    new THREE.RingGeometry(1.4, 1.75, 16),
    new THREE.MeshBasicMaterial({ color: 0xf4c95d, side: THREE.DoubleSide }),
  );
  scaleRing.rotation.x = -Math.PI / 2;
  scaleRing.position.set(padX, padBaseY + 0.5, padZ);
  group.add(scaleRing);

  const logOffX = scalePos.x + 5.2;
  const logOffZ = scalePos.z + 4.4;
  const logRestPos = new THREE.Vector3(logOffX, getTerrainHeight(logOffX, logOffZ) + 0.65, logOffZ);
  const logOnPadPos = new THREE.Vector3(padX, padBaseY + 0.85, padZ);
  const heavyLog = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.72, 2.3, 8), mats.bark);
  heavyLog.rotation.z = Math.PI / 2;
  heavyLog.position.copy(logRestPos);
  heavyLog.castShadow = true;
  group.add(heavyLog);

  const liftX = scalePos.x - 1.8;
  const liftZ = scalePos.z - 2.4;
  const liftMesh = new THREE.Mesh(new THREE.BoxGeometry(4, 0.48, 4), mats.wood);
  liftMesh.position.set(liftX, liftMaxY - 0.24, liftZ);
  liftMesh.castShadow = true;
  liftMesh.receiveShadow = true;
  group.add(liftMesh);

  // Visible counterweight ropes connecting overhead beam to scale pad and lift
  const ropeGeo = new THREE.CylinderGeometry(0.08, 0.08, 1, 6);
  const ropeMat = new THREE.MeshStandardMaterial({ color: 0x8f7349, roughness: 0.92, metalness: 0.02 });
  const padRope = new THREE.Mesh(ropeGeo, ropeMat);
  const liftRope = new THREE.Mesh(ropeGeo, ropeMat);
  group.add(padRope, liftRope);

  const liftPlatform: PlatformBox = {
    id: 'c1_lift',
    minX: liftX - 2,
    maxX: liftX + 2,
    minY: liftMaxY - 0.48,
    maxY: liftMaxY,
    minZ: liftZ - 2,
    maxZ: liftZ + 2,
    kind: 'lift',
    active: true,
    mesh: liftMesh,
  };
  platforms.push(liftPlatform);

  // 1st Ancient Lantern
  const lanternPos = new THREE.Vector3(lanternLandmark.x, lanternLandmark.y, lanternLandmark.z);
  const lanternRig = createAncientLantern(mats);
  lanternRig.group.position.copy(lanternPos);
  group.add(lanternRig.group);

  // Shortcut fallen-log bridge (unlocked when lantern lit)
  const shortcutStart = new THREE.Vector3(-77.5 + CH1_SHIFT.x, lanternLandmark.y - 0.2, -1.5 + CH1_SHIFT.z);
  const shortcutEnd = new THREE.Vector3(
    -49 + CH1_SHIFT.x,
    getTerrainHeight(-49 + CH1_SHIFT.x, 29 + CH1_SHIFT.z) + 0.1,
    29 + CH1_SHIFT.z,
  );
  const shortcutLen = shortcutStart.distanceTo(shortcutEnd);
  const shortcutMid = new THREE.Vector3().addVectors(shortcutStart, shortcutEnd).multiplyScalar(0.5);
  const shortcutDir = new THREE.Vector3().subVectors(shortcutEnd, shortcutStart).normalize();

  const shortcutVisual = new THREE.Group();
  const shortcutLog = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.32, shortcutLen, 8), mats.bark);
  shortcutLog.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), shortcutDir);
  shortcutLog.position.copy(shortcutMid);
  shortcutLog.castShadow = true;
  shortcutLog.receiveShadow = true;
  shortcutVisual.add(shortcutLog);
  shortcutVisual.visible = false;
  group.add(shortcutVisual);

  const shortcutPlatforms: PlatformBox[] = [];
  for (let i = 0; i < 8; i++) {
    const t = i / 7;
    const sx = THREE.MathUtils.lerp(shortcutStart.x, shortcutEnd.x, t);
    const sy = THREE.MathUtils.lerp(shortcutStart.y, shortcutEnd.y, t);
    const sz = THREE.MathUtils.lerp(shortcutStart.z, shortcutEnd.z, t);
    const p: PlatformBox = {
      id: `c1_shortcut_${i}`,
      minX: sx - 3,
      maxX: sx + 3,
      minY: sy - 1.2,
      maxY: sy + 0.55,
      minZ: sz - 3,
      maxZ: sz + 3,
      kind: 'solid',
      active: false,
    };
    shortcutPlatforms.push(p);
    platforms.push(p);
  }

  // Curated framing accent trees — taller scale, positioned well clear of paths, tunnel, valley, and checkpoints
  const treeCoords: ReadonlyArray<[number, number, number]> = [
    [-35.5 + CH1_SHIFT.x, 29.0 + CH1_SHIFT.z, 1.42],
    [-46.5 + CH1_SHIFT.x, 45.5 + CH1_SHIFT.z, 1.36],
    [-64.5 + CH1_SHIFT.x, 34.5 + CH1_SHIFT.z, 1.5],
    [-77.5 + CH1_SHIFT.x, 22.5 + CH1_SHIFT.z, 1.4],
    [-90.5 + CH1_SHIFT.x, -1.5 + CH1_SHIFT.z, 1.48],
  ];
  for (const [tx, tz, sc] of treeCoords) {
    const tr = createStylizedTree(mats, sc);
    tr.position.set(tx, getTerrainHeight(tx, tz) - 0.18, tz);
    group.add(tr);
  }

  // 3 Chapter 1 glowing bugs
  const bugDefs: ReadonlyArray<[string, number, number, number]> = [
    ['c1_bug_1', tunnelPos.x, tunnelPos.y + 4.3, tunnelPos.z],
    [
      'c1_bug_2',
      (tramp1Pos.x + tramp2Pos.x) * 0.5,
      Math.max(tramp1Pos.y, tramp2Pos.y) + 4.6,
      (tramp1Pos.z + tramp2Pos.z) * 0.5,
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

  let scaleState: ScaleLiftState = {
    logOnScale: false,
    playerOnScale: false,
    playerOnLift: false,
    liftProgress: 1,
  };
  let lanternLit = false;

  return {
    group,
    platforms,
    bugs,
    checkpoint,
    lanternPos,
    get lanternLit() {
      return lanternLit;
    },
    getTongueCandidates: () => {
      const list: TongueCandidate[] = [
        {
          id: 'c1_heavy_log',
          kind: 'pull_log',
          position: heavyLog.position,
          labelAz: scaleState.logOnScale ? 'Ağır Kötük · Tərəzidən İtələ' : 'Ağır Kötük · Tərəziyə Çək',
          active: true,
          range: 16,
        },
      ];
      if (!lanternLit) {
        list.push({
          id: 'c1_lantern',
          kind: 'lantern',
          position: { x: lanternPos.x, y: lanternPos.y + 2.8, z: lanternPos.z },
          labelAz: '1-ci Qədim Fənər · Yandır',
          active: true,
          range: 10,
        });
      }
      return list;
    },
    handleTongueAction: (id) => {
      if (id === 'c1_heavy_log') {
        scaleState = { ...scaleState, logOnScale: !scaleState.logOnScale };
        return scaleState.logOnScale
          ? 'Ağır kötük tərəziyə çəkildi — lift aşağı enir!'
          : 'Kötük tərəzidən itələndi — lift yuxarı qalxır!';
      }
      return null;
    },
    igniteLantern: () => {
      if (lanternLit) return false;
      lanternLit = true;
      lanternRig.coreMat.color.setHex(0xffe484);
      lanternRig.coreMat.emissiveIntensity = 2;
      lanternRig.beamMesh.visible = true;
      shortcutVisual.visible = true;
      shortcutPlatforms.forEach((p) => {
        p.active = true;
      });
      return true;
    },
    update: (dt, elapsed, playerPos) => {
      const prevTopY = liftPlatform.maxY;
      scaleState = stepScaleLift(scaleState, dt);
      const targetLogPos = scaleState.logOnScale ? logOnPadPos : logRestPos;
      heavyLog.position.lerp(targetLogPos, 1 - Math.exp(-8 * dt));
      scalePad.position.y = THREE.MathUtils.damp(
        scalePad.position.y,
        scaleState.logOnScale ? padBaseY + 0.08 : padBaseY + 0.25,
        8,
        dt,
      );

      const nextTopY = liftMinY + scaleState.liftProgress * liftSpan;
      liftMesh.position.y = nextTopY - 0.24;
      liftPlatform.maxY = nextTopY;
      liftPlatform.minY = nextTopY - 0.48;

      // Physically tilt overhead counterweight beam and stretch hanging ropes
      const beamTopY = liftMaxY + 2.4;
      const targetTilt = (0.5 - scaleState.liftProgress) * 0.22;
      beam.rotation.x = THREE.MathUtils.damp(beam.rotation.x, targetTilt, 8, dt);

      const padRopeLen = Math.max(0.5, beamTopY - (scalePad.position.y + 0.22));
      padRope.scale.set(1, padRopeLen, 1);
      padRope.position.set(padX, scalePad.position.y + 0.22 + padRopeLen * 0.5, padZ);

      const liftRopeLen = Math.max(0.5, beamTopY - nextTopY);
      liftRope.scale.set(1, liftRopeLen, 1);
      liftRope.position.set(liftX, nextTopY + liftRopeLen * 0.5, liftZ);

      const deltaY = nextTopY - prevTopY;
      if (
        Math.abs(deltaY) > 1e-4 &&
        playerPos.x >= liftPlatform.minX - 0.3 &&
        playerPos.x <= liftPlatform.maxX + 0.3 &&
        playerPos.z >= liftPlatform.minZ - 0.3 &&
        playerPos.z <= liftPlatform.maxZ + 0.3 &&
        Math.abs(playerPos.y - prevTopY) < 0.5
      ) {
        playerPos.y += deltaY;
      }

      if (lanternLit) {
        lanternRig.coreMesh.rotation.y = elapsed * 1.6;
      }
    },
    reset: () => {
      scaleState = { logOnScale: false, playerOnScale: false, playerOnLift: false, liftProgress: 1 };
      heavyLog.position.copy(logRestPos);
      lanternLit = false;
      lanternRig.coreMat.color.setHex(0x556452);
      lanternRig.coreMat.emissiveIntensity = 0.06;
      lanternRig.beamMesh.visible = false;
      shortcutVisual.visible = false;
      shortcutPlatforms.forEach((p) => {
        p.active = false;
      });
    },
  };
}
