import * as THREE from 'three';
import type { ColliderRegistry } from '../collision';
import type { MaterialLibrary } from '../materials';
import {
  createAncientLantern,
  createCheckpointStone,
  createGlowingBug,
  createStylizedTree,
  type AncientLanternRig,
} from '../props';
import { HUB_SHIFT, LANDMARKS, getTerrainHeight } from '../terrain';
import type { BugCollectible, CheckpointData, PlatformBox } from '../types';

export interface HubController {
  group: THREE.Group;
  platforms: PlatformBox[];
  bugs: BugCollectible[];
  checkpoint: CheckpointData;
  tortoisePos: THREE.Vector3;
  tortoiseGroup: THREE.Group;
  monumentLanterns: Array<{
    coreMat: THREE.MeshStandardMaterial;
    beamMesh: THREE.Mesh;
    coreMesh: THREE.Mesh;
    rig: AncientLanternRig;
  }>;
  update: (
    dt: number,
    elapsed: number,
    lanternsLit: readonly [boolean, boolean, boolean],
    finalBeaconLit: boolean,
  ) => void;
}

function createWiseTortoise(mats: MaterialLibrary): THREE.Group {
  const group = new THREE.Group();
  const shellBaseMat = new THREE.MeshStandardMaterial({ color: 0x5d5b3e, roughness: 0.84, metalness: 0.04 });
  const scuteMat = new THREE.MeshStandardMaterial({ color: 0x6e6a49, roughness: 0.82, metalness: 0.04 });
  const rimMat = new THREE.MeshStandardMaterial({ color: 0x877752, roughness: 0.86 });
  const skinMat = new THREE.MeshStandardMaterial({ color: 0x798755, roughness: 0.78 });
  const browMat = new THREE.MeshStandardMaterial({ color: 0x677548, roughness: 0.8 });
  const clawMat = new THREE.MeshStandardMaterial({ color: 0xb7a682, roughness: 0.68 });
  const mossDarkMat = new THREE.MeshStandardMaterial({ color: 0x528031, roughness: 0.9 });
  const mossBrightMat = mats.leafBright;
  const collarMat = new THREE.MeshStandardMaterial({ color: 0x4b7d35, roughness: 0.76, side: THREE.DoubleSide });
  const tieMat = new THREE.MeshStandardMaterial({ color: 0x3a6428, roughness: 0.8 });
  const stemMat = new THREE.MeshStandardMaterial({ color: 0xeee6ca, roughness: 0.72 });
  const mushRedMat = new THREE.MeshStandardMaterial({ color: 0xe07a38, roughness: 0.56 });
  const mushTealMat = new THREE.MeshStandardMaterial({ color: 0x5ab587, roughness: 0.52 });
  const mushGoldMat = new THREE.MeshStandardMaterial({ color: 0xe9be4a, roughness: 0.54 });
  const eyeMat = new THREE.MeshStandardMaterial({ color: 0x181c19, roughness: 0.2 });

  const plastron = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.88, 0.24, 12), rimMat);
  plastron.scale.set(1, 1, 1.16);
  plastron.position.y = 0.3;
  group.add(plastron);

  const shell = new THREE.Mesh(
    new THREE.SphereGeometry(1.18, 12, 9, 0, Math.PI * 2, 0, Math.PI * 0.56),
    shellBaseMat,
  );
  shell.scale.set(1.02, 0.86, 1.2);
  shell.position.y = 0.36;
  shell.castShadow = true;
  shell.receiveShadow = true;
  group.add(shell);

  const scutes: ReadonlyArray<[number, number, number, number, number, number]> = [
    [0, 1.32, 0.05, 0.44, 0.14, 0.48],
    [0, 1.15, -0.58, 0.42, 0.13, 0.42],
    [0, 1.12, 0.65, 0.4, 0.13, 0.38],
    [-0.64, 0.96, 0.1, 0.36, 0.13, 0.44],
    [0.64, 0.96, 0.1, 0.36, 0.13, 0.44],
    [-0.58, 0.88, -0.52, 0.34, 0.12, 0.38],
    [0.58, 0.88, -0.52, 0.34, 0.12, 0.38],
    [-0.56, 0.86, 0.62, 0.32, 0.12, 0.34],
    [0.56, 0.86, 0.62, 0.32, 0.12, 0.34],
  ];
  for (const [x, y, z, sx, sy, sz] of scutes) {
    const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 1, 1, 6), scuteMat);
    plate.scale.set(sx, sy, sz);
    plate.position.set(x, y, z);
    plate.lookAt(x * 2.2, y + 1.8, z * 2.2);
    plate.rotateX(Math.PI / 2);
    plate.castShadow = true;
    group.add(plate);
  }

  const shellRim = new THREE.Mesh(new THREE.TorusGeometry(1.12, 0.14, 7, 16), rimMat);
  shellRim.rotation.x = Math.PI / 2;
  shellRim.scale.set(1.02, 1.18, 1);
  shellRim.position.y = 0.4;
  shellRim.castShadow = true;
  group.add(shellRim);

  const mossPatches: ReadonlyArray<[number, number, number, number, number, number, boolean]> = [
    [-0.28, 1.33, -0.22, 0.36, 0.12, 0.32, true],
    [0.32, 1.29, 0.18, 0.34, 0.11, 0.28, false],
    [0.05, 1.36, -0.02, 0.32, 0.1, 0.3, false],
    [-0.62, 1.06, -0.35, 0.28, 0.1, 0.26, true],
    [0.58, 1.08, -0.18, 0.26, 0.1, 0.26, true],
    [-0.18, 1.16, 0.56, 0.28, 0.09, 0.22, false],
    [0.44, 0.94, 0.55, 0.22, 0.09, 0.2, true],
  ];
  for (const [x, y, z, sx, sy, sz, bright] of mossPatches) {
    const patch = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 0), bright ? mossBrightMat : mossDarkMat);
    patch.scale.set(sx, sy, sz);
    patch.position.set(x, y, z);
    patch.rotation.set(x * 0.7, z * 1.1, y * 0.5);
    group.add(patch);
  }

  const mushSpotMat = new THREE.MeshStandardMaterial({ color: 0xfef4d6, roughness: 0.55 });
  const addMiniMush = (
    x: number,
    y: number,
    z: number,
    sc: number,
    rx: number,
    rz: number,
    capMat: THREE.MeshStandardMaterial,
    spotted = false,
  ) => {
    const mg = new THREE.Group();
    mg.position.set(x, y, z);
    mg.rotation.set(rx, 0, rz);
    mg.scale.setScalar(sc);
    const st = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.055, 0.24, 7), stemMat);
    st.position.y = 0.12;
    mg.add(st);
    const cp = new THREE.Mesh(new THREE.SphereGeometry(0.155, 11, 7, 0, Math.PI * 2, 0, Math.PI * 0.6), capMat);
    cp.scale.set(1.12, 0.78, 1.12);
    cp.position.y = 0.21;
    cp.castShadow = true;
    mg.add(cp);
    if (spotted) {
      for (const [sx, sy, sz] of [
        [0, 0.32, 0.02],
        [0.08, 0.28, 0.06],
        [-0.08, 0.27, -0.05],
      ] as const) {
        const sp = new THREE.Mesh(new THREE.SphereGeometry(0.024, 6, 5), mushSpotMat);
        sp.scale.set(1.1, 0.5, 1.1);
        sp.position.set(sx, sy, sz);
        mg.add(sp);
      }
    }
    group.add(mg);
  };
  addMiniMush(-0.32, 1.34, -0.34, 1.24, -0.18, 0.14, mushRedMat, true);
  addMiniMush(-0.56, 1.18, -0.44, 0.78, -0.26, 0.32, mushTealMat);
  addMiniMush(-0.22, 1.12, 0.42, 0.76, 0.22, 0.16, mushRedMat, true);
  addMiniMush(0.36, 1.28, 0.26, 0.98, 0.18, -0.22, mushTealMat);
  addMiniMush(0.52, 1.16, 0.02, 0.94, 0.05, -0.34, mushGoldMat);
  addMiniMush(0.18, 1.34, -0.18, 0.7, -0.1, -0.12, mushGoldMat);
  addMiniMush(-0.04, 1.26, -0.58, 0.84, -0.24, -0.06, mushTealMat);

  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.115, 7, 14), collarMat);
  collar.rotation.x = Math.PI / 2.25;
  collar.position.set(0, 0.52, 1.18);
  collar.scale.set(1.12, 0.94, 0.9);
  collar.castShadow = true;
  group.add(collar);

  const shawl = new THREE.Mesh(new THREE.ConeGeometry(0.58, 0.34, 8, 1, true), collarMat);
  shawl.position.set(0, 0.48, 1.12);
  shawl.rotation.x = 0.42;
  group.add(shawl);

  const knot = new THREE.Mesh(new THREE.IcosahedronGeometry(0.095, 0), tieMat);
  knot.position.set(0, 0.38, 1.56);
  group.add(knot);

  for (const side of [-1, 1]) {
    const tie = new THREE.Mesh(new THREE.ConeGeometry(0.095, 0.28, 5), collarMat);
    tie.scale.set(1.1, 1, 0.36);
    tie.position.set(side * 0.1, 0.24, 1.62);
    tie.rotation.set(0.35, side * 0.22, side * 0.46 + Math.PI);
    group.add(tie);
  }

  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.34, 0.68, 8), skinMat);
  neck.rotation.x = Math.PI / 2.65;
  neck.position.set(0, 0.56, 1.24);
  neck.castShadow = true;
  group.add(neck);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.38, 12, 9), skinMat);
  head.scale.set(1.06, 0.9, 1.18);
  head.position.set(0, 0.72, 1.6);
  head.castShadow = true;
  group.add(head);

  const jaw = new THREE.Mesh(new THREE.SphereGeometry(0.28, 10, 7), rimMat);
  jaw.scale.set(1.02, 0.55, 1.05);
  jaw.position.set(0, 0.58, 1.68);
  group.add(jaw);

  const glintMat = new THREE.MeshBasicMaterial({ color: 0xf6f0d1 });
  for (const side of [-1, 1]) {
    const brow = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 6), browMat);
    brow.scale.set(1.05, 0.78, 1.12);
    brow.position.set(side * 0.24, 0.83, 1.78);
    group.add(brow);

    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.082, 8, 6), eyeMat);
    eye.position.set(side * 0.24, 0.78, 1.83);
    group.add(eye);

    const glint = new THREE.Mesh(new THREE.SphereGeometry(0.018, 5, 4), glintMat);
    glint.position.set(side * 0.23, 0.8, 1.9);
    group.add(glint);

    const lid = new THREE.Mesh(
      new THREE.SphereGeometry(0.095, 8, 6, 0, Math.PI * 2, 0, Math.PI * 0.5),
      browMat,
    );
    lid.position.set(side * 0.24, 0.81, 1.83);
    lid.rotation.x = 0.26;
    group.add(lid);
  }

  for (const sx of [-0.82, 0.82]) {
    for (const sz of [-0.72, 0.74]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.27, 0.52, 8), skinMat);
      leg.position.set(sx, 0.26, sz);
      leg.castShadow = true;
      leg.receiveShadow = true;
      group.add(leg);
      for (let c = -1; c <= 1; c++) {
        const claw = new THREE.Mesh(new THREE.ConeGeometry(0.042, 0.12, 5), clawMat);
        claw.rotation.x = Math.PI / 2;
        claw.position.set(sx + c * 0.085, 0.06, sz + (sz > 0 ? 0.24 : 0.2));
        group.add(claw);
      }
    }
  }

  return group;
}

function createAncientTree(mats: MaterialLibrary): THREE.Group {
  const group = new THREE.Group();
  const trunkMat = new THREE.MeshStandardMaterial({
    color: 0x875f3f,
    map: mats.bark.map,
    normalMap: mats.bark.normalMap,
    normalScale: new THREE.Vector2(1.15, 1.15),
    roughnessMap: mats.bark.roughnessMap,
    aoMap: mats.bark.aoMap,
    aoMapIntensity: 0.48,
    roughness: 0.9,
    metalness: 0.02,
    side: THREE.DoubleSide,
  });
  const rootMat = new THREE.MeshStandardMaterial({
    color: 0x6f4b32,
    map: mats.bark.map,
    normalMap: mats.bark.normalMap,
    normalScale: new THREE.Vector2(1.0, 1.0),
    roughnessMap: mats.bark.roughnessMap,
    roughness: 0.92,
  });
  const hollowMat = new THREE.MeshStandardMaterial({ color: 0x1d1a16, roughness: 0.96 });
  const archStoneMat = new THREE.MeshStandardMaterial({
    color: 0xa6a498,
    normalMap: mats.stone.normalMap,
    normalScale: new THREE.Vector2(0.85, 0.85),
    roughnessMap: mats.stone.roughnessMap,
    roughness: 0.84,
    metalness: 0.05,
  });
  const archDarkMat = new THREE.MeshStandardMaterial({
    color: 0x868579,
    normalMap: mats.stone.normalMap,
    normalScale: new THREE.Vector2(0.85, 0.85),
    roughnessMap: mats.stone.roughnessMap,
    roughness: 0.86,
    metalness: 0.05,
  });
  const stepMat = new THREE.MeshStandardMaterial({
    color: 0x99988c,
    normalMap: mats.stone.normalMap,
    normalScale: new THREE.Vector2(0.75, 0.75),
    roughnessMap: mats.stone.roughnessMap,
    roughness: 0.84,
  });
  const vineLeafMat = new THREE.MeshStandardMaterial({ color: 0x4c8738, roughness: 0.75 });

  const profile = [
    new THREE.Vector2(4.9, -0.9),
    new THREE.Vector2(4.55, 0),
    new THREE.Vector2(3.95, 0.65),
    new THREE.Vector2(3.38, 1.55),
    new THREE.Vector2(2.96, 2.75),
    new THREE.Vector2(2.74, 4.35),
    new THREE.Vector2(2.68, 6.1),
    new THREE.Vector2(2.82, 7.65),
    new THREE.Vector2(3.15, 9.15),
    new THREE.Vector2(2.92, 9.35),
    new THREE.Vector2(2.55, 9.1),
    new THREE.Vector2(2.25, 6.4),
    new THREE.Vector2(1.4, 5.4),
  ];
  const trunkGeo = new THREE.LatheGeometry(profile, 18);
  trunkGeo.computeVertexNormals();
  const trunk = new THREE.Mesh(trunkGeo, trunkMat);
  trunk.castShadow = true;
  trunk.receiveShadow = true;
  group.add(trunk);

  const rimSpikes: ReadonlyArray<[number, number, number]> = [
    [-2.4, 9.45, 0.75],
    [-1.1, 9.25, 2.6],
    [1.45, 9.5, 2.35],
    [2.65, 9.4, 0.45],
    [2.1, 9.6, -1.95],
    [-0.4, 9.7, -2.75],
    [-2.5, 9.55, -1.6],
  ];
  for (const [rx, ry, rz] of rimSpikes) {
    const spike = new THREE.Mesh(new THREE.ConeGeometry(0.92, 1.05, 5), trunkMat);
    spike.position.set(rx, ry, rz);
    spike.scale.set(1.15, 0.78, 0.52);
    spike.lookAt(0, ry, 0);
    spike.castShadow = true;
    group.add(spike);
  }

  const rootAngles = [-2.65, -2.02, -1.38, -0.82, 0.82, 1.38, 2.02, 2.65];
  for (let i = 0; i < rootAngles.length; i++) {
    const a = rootAngles[i];
    const len = i === 3 || i === 4 ? 4.4 : 5.4 + (i % 2) * 0.8;
    const rad = 3.55 + (i % 2) * 0.35;
    const root = new THREE.Mesh(new THREE.ConeGeometry(1.12, len, 7), rootMat);
    root.position.set(Math.sin(a) * rad, 0.42, Math.cos(a) * rad);
    root.rotation.order = 'YXZ';
    root.rotation.y = a;
    root.rotation.x = 1.28;
    root.scale.set(1, 1, 0.78);
    root.castShadow = true;
    root.receiveShadow = true;
    group.add(root);

    const moss = new THREE.Mesh(new THREE.IcosahedronGeometry(0.52, 0), mats.leafBright);
    moss.scale.set(1.25, 0.28, 0.85);
    moss.position.set(Math.sin(a) * (rad + 0.35), 0.26, Math.cos(a) * (rad + 0.35));
    group.add(moss);
  }

  const knotHole = new THREE.Mesh(new THREE.SphereGeometry(0.55, 9, 7), hollowMat);
  knotHole.scale.set(0.68, 1.18, 0.45);
  knotHole.position.set(-1.38, 6.05, 2.48);
  knotHole.rotation.y = -0.46;
  group.add(knotHole);

  const barkLeaves: ReadonlyArray<[number, number, number, number]> = [
    [-2.15, 5.2, 1.75, 0.25],
    [-2.4, 4.3, 1.48, -0.1],
    [1.82, 5.8, 2.1, -0.22],
    [2.12, 4.9, 1.85, 0.12],
    [2.4, 4.1, 1.5, -0.15],
  ];
  for (const [lx, ly, lz, rot] of barkLeaves) {
    const lf = new THREE.Mesh(new THREE.IcosahedronGeometry(0.28, 0), vineLeafMat);
    lf.scale.set(1.1, 0.62, 0.45);
    lf.position.set(lx, ly, lz);
    lf.rotation.set(0.15, rot, rot);
    group.add(lf);
  }

  // Stone entry arch
  const entry = new THREE.Group();
  entry.position.set(0, 0, 2.72);

  const landing = new THREE.Mesh(new THREE.BoxGeometry(3.5, 1.22, 1.9), archDarkMat);
  landing.position.set(0, 0.21, 0.28);
  landing.castShadow = true;
  landing.receiveShadow = true;
  entry.add(landing);

  const archTopHole = new THREE.Mesh(new THREE.CylinderGeometry(1.16, 1.16, 1.4, 12), hollowMat);
  archTopHole.rotation.x = Math.PI / 2;
  archTopHole.position.set(0, 2.55, -0.32);
  entry.add(archTopHole);

  const archBodyHole = new THREE.Mesh(new THREE.BoxGeometry(2.32, 1.9, 1.45), hollowMat);
  archBodyHole.position.set(0, 1.65, -0.32);
  entry.add(archBodyHole);

  const hollowGlow = new THREE.Mesh(
    new THREE.SphereGeometry(0.82, 10, 8),
    new THREE.MeshBasicMaterial({ color: 0xffd27a, transparent: true, opacity: 0.22 }),
  );
  hollowGlow.position.set(0, 1.95, -0.55);
  hollowGlow.name = 'hollowGlow';
  entry.add(hollowGlow);

  for (const side of [-1, 1]) {
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.34, 0.96), archDarkMat);
    plinth.position.set(side * 1.24, 0.98, 0.22);
    plinth.castShadow = true;
    entry.add(plinth);

    const jamb = new THREE.Mesh(new THREE.BoxGeometry(0.62, 1.55, 0.82), archStoneMat);
    jamb.position.set(side * 1.24, 1.88, 0.22);
    jamb.castShadow = true;
    jamb.receiveShadow = true;
    entry.add(jamb);

    const capital = new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.26, 0.96), archDarkMat);
    capital.position.set(side * 1.24, 2.74, 0.22);
    capital.castShadow = true;
    entry.add(capital);
  }

  const archBlocks = 9;
  const archR = 1.24;
  for (let i = 0; i < archBlocks; i++) {
    const t = (i + 0.5) / archBlocks;
    const angle = Math.PI * (1 - t);
    const isKeystone = i === 4;
    const block = new THREE.Mesh(
      new THREE.BoxGeometry(isKeystone ? 0.64 : 0.48, isKeystone ? 0.62 : 0.52, isKeystone ? 0.98 : 0.84),
      isKeystone ? archDarkMat : archStoneMat,
    );
    block.position.set(Math.cos(angle) * archR, 2.82 + Math.sin(angle) * archR, 0.24);
    block.rotation.z = angle - Math.PI / 2;
    block.castShadow = true;
    block.receiveShadow = true;
    entry.add(block);
  }

  for (let s = 0; s < 4; s++) {
    const sy = 0.72 - s * 0.2;
    const sz = 1.2 + s * 0.34;
    const sw = 2.78 + s * 0.14;
    const step = new THREE.Mesh(new THREE.BoxGeometry(sw, 0.24, 0.44), stepMat);
    step.position.set(0, sy, sz);
    step.castShadow = true;
    step.receiveShadow = true;
    entry.add(step);
  }

  for (const side of [-1, 1]) {
    const curb = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.72, 1.55), archDarkMat);
    curb.position.set(side * 1.58, 0.36, 1.52);
    curb.rotation.x = 0.34;
    curb.castShadow = true;
    curb.receiveShadow = true;
    entry.add(curb);
  }
  group.add(entry);

  // Branches and canopy
  const branches: ReadonlyArray<[number, number, number, number, number, number]> = [
    [-2.9, 8.6, 0.4, 0.18, 0.2, 0.95],
    [3, 8.8, 0.3, 0.14, -0.2, -0.92],
    [-1.9, 8.9, -2.3, -0.68, 0.4, 0.58],
    [2.1, 8.7, -2.1, -0.62, -0.4, -0.62],
  ];
  for (const [bx, by, bz, rx, ry, rz] of branches) {
    const br = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.72, 4.8, 7), trunkMat);
    br.position.set(bx, by, bz);
    br.rotation.set(rx, ry, rz);
    br.castShadow = true;
    group.add(br);
  }

  const crowns: ReadonlyArray<[number, number, number, number, boolean]> = [
    [-4.8, 10.7, 0.9, 3.2, true],
    [4.9, 10.9, 0.8, 3.3, false],
    [-3.6, 12.1, -2.6, 3.1, false],
    [3.8, 12, -2.4, 3, true],
    [0, 12.9, -3.5, 3.4, true],
    [-5.9, 9.8, -0.8, 2.4, false],
    [5.8, 10, -0.7, 2.5, true],
  ];
  for (const [cx, cy, cz, r, bright] of crowns) {
    const crown = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 1), bright ? mats.leafBright : mats.leafCanopy);
    crown.position.set(cx, cy, cz);
    crown.scale.set(1.22, 0.72, 1.15);
    crown.castShadow = true;
    group.add(crown);
  }

  return group;
}

function createDirectionalArch(mats: MaterialLibrary, gemHex: number): THREE.Group {
  const group = new THREE.Group();
  const gemMat = new THREE.MeshStandardMaterial({
    color: gemHex,
    emissive: gemHex,
    emissiveIntensity: 0.45,
    roughness: 0.35,
  });
  for (const sx of [-2.4, 2.4]) {
    const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.56, 5.4, 6), mats.stone);
    pillar.position.set(sx, 0.8, 0);
    pillar.castShadow = true;
    group.add(pillar);
    const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.28, 0), gemMat);
    gem.position.set(sx, 3.75, 0);
    group.add(gem);
  }
  const lintel = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.45, 0.65), mats.stone);
  lintel.position.set(0, 3.4, 0);
  lintel.castShadow = true;
  group.add(lintel);
  return group;
}

function populateHubGroundDetails(group: THREE.Group, mats: MaterialLibrary): void {
  const dummy = new THREE.Object3D();
  const daisX = LANDMARKS.hub.monumentDais.x;
  const daisZ = LANDMARKS.hub.monumentDais.z;
  const treeZ = LANDMARKS.hub.ancientTree.z;
  let seed = 1337;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  // Concentric paving stones
  const paverMat = new THREE.MeshStandardMaterial({ color: 0xa4a18f, roughness: 0.88 });
  const paverGeo = new THREE.CylinderGeometry(0.62, 0.68, 0.14, 6);
  const pavers: Array<[number, number, number, number]> = [];
  for (let ring = 0; ring < 3; ring++) {
    const rad = 1.55 + ring * 1.45;
    const count = 6 + ring * 5;
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + ring * 0.35 + (rand() - 0.5) * 0.14;
      const px = daisX + Math.cos(a) * rad;
      const pz = daisZ + Math.sin(a) * rad * 0.88;
      if (pz < treeZ + 4.3) continue;
      pavers.push([px, pz, 0.72 + rand() * 0.42, rand() * Math.PI]);
    }
  }
  const paverInst = new THREE.InstancedMesh(paverGeo, paverMat, pavers.length);
  paverInst.receiveShadow = true;
  pavers.forEach(([px, pz, sc, rot], i) => {
    dummy.position.set(px, getTerrainHeight(px, pz) + 0.04, pz);
    dummy.rotation.set(0, rot, 0);
    dummy.scale.set(sc * 1.15, 1, sc * 0.92);
    dummy.updateMatrix();
    paverInst.setMatrixAt(i, dummy.matrix);
  });
  paverInst.instanceMatrix.needsUpdate = true;
  paverInst.computeBoundingSphere();
  group.add(paverInst);

  // Path border stones
  const borderStones: Array<[number, number, number, number, number]> = [];
  const paths: ReadonlyArray<[number, number, number, number]> = [
    [0, 62 + HUB_SHIFT.z, -28, 50 + HUB_SHIFT.z],
    [0, 62 + HUB_SHIFT.z, 28, 55 + HUB_SHIFT.z],
    [0, 56 + HUB_SHIFT.z, 0, 34 + HUB_SHIFT.z],
  ];
  for (const [ax, az, bx, bz] of paths) {
    const dx = bx - ax;
    const dz = bz - az;
    const len = Math.hypot(dx, dz) || 1;
    const nx = -dz / len;
    const nz = dx / len;
    for (let d = 5.8; d <= len; d += 1.75) {
      for (const side of [-1, 1]) {
        const lat = side * (2.45 + rand() * 0.55);
        const jitter = (rand() - 0.5) * 0.5;
        const sx = ax + (dx / len) * (d + jitter) + nx * lat;
        const sz = az + (dz / len) * (d + jitter) + nz * lat;
        if (Math.hypot(sx - daisX, sz - daisZ) < 5.6 || Math.hypot(sx, sz - treeZ) < 6.4) continue;
        borderStones.push([sx, sz, 0.2 + rand() * 0.22, 0.5 + rand() * 0.35, rand() * Math.PI]);
      }
    }
  }
  const borderGeo = new THREE.IcosahedronGeometry(1, 0);
  const borderMat = new THREE.MeshStandardMaterial({ color: 0x999585, roughness: 0.88 });
  const borderInst = new THREE.InstancedMesh(borderGeo, borderMat, borderStones.length);
  borderInst.receiveShadow = true;
  borderStones.forEach(([sx, sz, sc, sy, rot], i) => {
    const h = getTerrainHeight(sx, sz);
    dummy.position.set(sx, h + sc * sy * 0.3, sz);
    dummy.rotation.set((rand() - 0.5) * 0.25, rot, (rand() - 0.5) * 0.25);
    dummy.scale.set(sc * (0.9 + rand() * 0.45), sc * sy, sc * (0.85 + rand() * 0.4));
    dummy.updateMatrix();
    borderInst.setMatrixAt(i, dummy.matrix);
  });
  borderInst.instanceMatrix.needsUpdate = true;
  borderInst.computeBoundingSphere();
  group.add(borderInst);

  // Grass tufts & wildflowers
  const tuftCoords: Array<[number, number, number, number]> = [];
  for (let i = 0; i < 84; i++) {
    const a = rand() * Math.PI * 2;
    const r = 5.6 + rand() * 17;
    const gx = Math.cos(a) * r;
    const gz = 62.5 + HUB_SHIFT.z + Math.sin(a) * r;
    if (Math.hypot(gx, gz - treeZ) < 6.4 || Math.hypot(gx - daisX, gz - daisZ) < 4.9) continue;
    tuftCoords.push([gx, gz, 0.78 + rand() * 0.55, rand() * Math.PI * 2]);
  }
  const tuftGeo = new THREE.ConeGeometry(0.18, 0.52, 4);
  tuftGeo.translate(0, 0.22, 0);
  const tuftInst = new THREE.InstancedMesh(tuftGeo, mats.leafBright, tuftCoords.length * 2);
  let idx = 0;
  for (const [gx, gz, sc, rot] of tuftCoords) {
    const gy = getTerrainHeight(gx, gz);
    for (let b = 0; b < 2; b++) {
      dummy.position.set(gx + (b === 0 ? -0.08 : 0.08), gy - 0.02, gz + (b === 0 ? 0.05 : -0.05));
      dummy.rotation.set(b === 0 ? 0.18 : -0.15, rot + b * 1.1, b === 0 ? 0.14 : -0.18);
      dummy.scale.set(sc * (b === 0 ? 1 : 0.78), sc * (b === 0 ? 1 : 0.76), sc * 0.7);
      dummy.updateMatrix();
      tuftInst.setMatrixAt(idx++, dummy.matrix);
    }
  }
  tuftInst.instanceMatrix.needsUpdate = true;
  tuftInst.computeBoundingSphere();
  group.add(tuftInst);

  const flowerMat = new THREE.MeshStandardMaterial({ color: 0xfff099, roughness: 0.55 });
  const flowerGeo = new THREE.IcosahedronGeometry(0.1, 0);
  const flowerCount = Math.min(40, Math.floor(tuftCoords.length / 2));
  const flowerInst = new THREE.InstancedMesh(flowerGeo, flowerMat, flowerCount);
  for (let i = 0; i < flowerCount; i++) {
    const [fx, fz, sc] = tuftCoords[i * 2];
    const fy = getTerrainHeight(fx + 0.14, fz - 0.1);
    dummy.position.set(fx + 0.14, fy + 0.22 * sc, fz - 0.1);
    dummy.rotation.set(0, i * 0.9, 0);
    dummy.scale.set(1.1, 0.55, 1.1);
    dummy.updateMatrix();
    flowerInst.setMatrixAt(i, dummy.matrix);
  }
  flowerInst.instanceMatrix.needsUpdate = true;
  flowerInst.computeBoundingSphere();
  group.add(flowerInst);
}

export function buildHubZone(
  scene: THREE.Scene,
  mats: MaterialLibrary,
  colliders?: ColliderRegistry,
): HubController {
  const group = new THREE.Group();
  const platforms: PlatformBox[] = [];
  const bugs: BugCollectible[] = [];

  populateHubGroundDetails(group, mats);

  const treePos = LANDMARKS.hub.ancientTree;
  const ancientTree = createAncientTree(mats);
  const treeScale = 1.28;
  ancientTree.scale.setScalar(treeScale);
  ancientTree.position.set(treePos.x, treePos.y, treePos.z);
  group.add(ancientTree);

  if (colliders) {
    colliders.registerCylinder({
      id: 'hub_ancient_tree_trunk',
      x: treePos.x,
      z: treePos.z - 0.55 * treeScale,
      radius: 3.15 * treeScale,
      minY: treePos.y - 0.8,
      maxY: treePos.y + 8.5 * treeScale,
      tag: 'tree',
    });
  }

  platforms.push(
    {
      id: 'hub_tree_back',
      minX: treePos.x - 3.3 * treeScale,
      maxX: treePos.x + 3.3 * treeScale,
      minY: treePos.y,
      maxY: treePos.y + 6.2 * treeScale,
      minZ: treePos.z - 3.5 * treeScale,
      maxZ: treePos.z + 2.7 * treeScale,
      kind: 'solid',
      active: true,
    },
    {
      id: 'hub_arch_stairs_low',
      minX: treePos.x - 1.65 * treeScale,
      maxX: treePos.x + 1.65 * treeScale,
      minY: treePos.y - 0.5,
      maxY: treePos.y + 0.48 * treeScale,
      minZ: treePos.z + 3.75 * treeScale,
      maxZ: treePos.z + 5.12 * treeScale,
      kind: 'solid',
      active: true,
    },
    {
      id: 'hub_arch_stairs_high',
      minX: treePos.x - 1.65 * treeScale,
      maxX: treePos.x + 1.65 * treeScale,
      minY: treePos.y - 0.5,
      maxY: treePos.y + 0.88 * treeScale,
      minZ: treePos.z + 2.65 * treeScale,
      maxZ: treePos.z + 3.78 * treeScale,
      kind: 'solid',
      active: true,
    },
  );

  // Monument dais & 3 progress lanterns
  const daisPos = LANDMARKS.hub.monumentDais;
  const daisMesh = new THREE.Mesh(new THREE.CylinderGeometry(4.3, 4.85, 0.42, 16), mats.stone);
  daisMesh.position.set(daisPos.x, daisPos.y - 0.12, daisPos.z);
  daisMesh.receiveShadow = true;
  group.add(daisMesh);

  const monumentLanterns: HubController['monumentLanterns'] = [];
  const monCoords: ReadonlyArray<[number, number]> = [
    [daisPos.x - 2.5, daisPos.z + 0.2],
    [daisPos.x, daisPos.z - 1],
    [daisPos.x + 2.5, daisPos.z + 0.2],
  ];
  monCoords.forEach(([lx, lz], idx) => {
    const rig = createAncientLantern(mats);
    const ly = Math.max(getTerrainHeight(lx, lz), daisPos.y) + 0.08;
    rig.group.position.set(lx, ly, lz);
    rig.group.scale.setScalar(0.72);
    group.add(rig.group);
    if (colliders) {
      colliders.registerCylinder({
        id: `hub_monument_lantern_${idx}`,
        x: lx,
        z: lz,
        radius: 0.56,
        minY: ly - 0.4,
        maxY: ly + 3.2,
        tag: 'lantern',
      });
    }
    monumentLanterns.push({
      coreMat: rig.coreMat,
      beamMesh: rig.beamMesh,
      coreMesh: rig.coreMesh,
      rig,
    });
  });

  // Wise Old Tortoise
  const tortLandmark = LANDMARKS.hub.tortoise;
  const tortoiseGroup = createWiseTortoise(mats);
  const tortoisePos = new THREE.Vector3(tortLandmark.x, tortLandmark.y - 0.04, tortLandmark.z);
  tortoiseGroup.scale.setScalar(1.08);
  tortoiseGroup.position.copy(tortoisePos);
  tortoiseGroup.rotation.y = -0.82;
  group.add(tortoiseGroup);
  if (colliders) {
    colliders.registerCylinder({
      id: 'hub_tortoise_col',
      x: tortoisePos.x,
      z: tortoisePos.z,
      radius: 1.32,
      minY: tortoisePos.y - 0.3,
      maxY: tortoisePos.y + 1.56,
      tag: 'npc',
    });
  }
  platforms.push({
    id: 'hub_tortoise',
    minX: tortoisePos.x - 1.35,
    maxX: tortoisePos.x + 1.35,
    minY: tortoisePos.y,
    maxY: tortoisePos.y + 1.56,
    minZ: tortoisePos.z - 1.45,
    maxZ: tortoisePos.z + 1.45,
    kind: 'solid',
    active: true,
  });

  // Sunbeams
  const sunbeamMat = new THREE.MeshBasicMaterial({
    color: 0xfff0b8,
    transparent: true,
    opacity: 0.07,
    depthWrite: false,
    side: THREE.DoubleSide,
    fog: false,
  });
  const sunbeamDefs: ReadonlyArray<[number, number, number, number, number]> = [
    [-3.8, daisPos.y + 7.6, daisPos.z - 1.8, 2.6, 17.5],
    [3.4, daisPos.y + 8.2, daisPos.z + 1.2, 3, 18.5],
    [0.6, daisPos.y + 9.2, treePos.z + 1.2, 2.4, 19],
  ];
  for (const [sx, sy, sz, rad, ht] of sunbeamDefs) {
    const beam = new THREE.Mesh(new THREE.ConeGeometry(rad, ht, 10, 1, true), sunbeamMat);
    beam.position.set(sx, sy, sz);
    beam.rotation.set(0.18, 0, 0.42);
    group.add(beam);
  }

  // Hub checkpoint
  const cpX = -4.6;
  const cpZ = 69.6 + HUB_SHIFT.z;
  const cpY = getTerrainHeight(cpX, cpZ) - 0.05;
  const cpRig = createCheckpointStone(mats);
  cpRig.group.position.set(cpX, cpY, cpZ);
  cpRig.gemMat.emissiveIntensity = 0.85;
  group.add(cpRig.group);
  if (colliders) {
    colliders.registerCylinder({
      id: 'hub_cp_stone',
      x: cpX,
      z: cpZ,
      radius: 0.62,
      minY: cpY - 0.4,
      maxY: cpY + 2.4,
      tag: 'checkpoint',
    });
  }
  const checkpoint: CheckpointData = {
    id: 'cp_hub',
    zone: 'hub',
    position: { x: LANDMARKS.hub.spawn.x, y: LANDMARKS.hub.spawn.y, z: LANDMARKS.hub.spawn.z },
    activated: true,
    mesh: cpRig.group,
    gemMat: cpRig.gemMat,
  };

  // Directional arches framing the 3 expanded cardinal trails leaving the Hub
  const registerArchPillars = (id: string, ax: number, ay: number, az: number, yaw: number) => {
    if (!colliders) return;
    const cosY = Math.cos(yaw);
    const sinY = Math.sin(yaw);
    for (const [idx, sx] of ([-2.4, 2.4] as const).entries()) {
      const px = ax + sx * cosY;
      const pz = az - sx * sinY;
      colliders.registerCylinder({
        id: `${id}_pillar_${idx}`,
        x: px,
        z: pz,
        radius: 0.56,
        minY: ay - 1.5,
        maxY: ay + 4.1,
        tag: 'arch',
      });
    }
  };

  const westArchX = -18.5;
  const westArchZ = 55.6 + HUB_SHIFT.z;
  const westArchY = getTerrainHeight(westArchX, westArchZ) - 0.2;
  const westArchYaw = Math.atan2(34, 12);
  const westArch = createDirectionalArch(mats, 0x6ec95b);
  westArch.position.set(westArchX, westArchY, westArchZ);
  westArch.rotation.y = westArchYaw;
  group.add(westArch);
  registerArchPillars('hub_west_arch', westArchX, westArchY, westArchZ, westArchYaw);

  const eastArchX = 18.5;
  const eastArchZ = 57.6 + HUB_SHIFT.z;
  const eastArchY = getTerrainHeight(eastArchX, eastArchZ) - 0.2;
  const eastArchYaw = Math.atan2(34, -8);
  const eastArch = createDirectionalArch(mats, 0x3ef1cf);
  eastArch.position.set(eastArchX, eastArchY, eastArchZ);
  eastArch.rotation.y = eastArchYaw;
  group.add(eastArch);
  registerArchPillars('hub_east_arch', eastArchX, eastArchY, eastArchZ, eastArchYaw);

  const northArchX = 0;
  const northArchZ = 42.5 + HUB_SHIFT.z;
  const northArchY = getTerrainHeight(northArchX, northArchZ) - 0.2;
  const northArch = createDirectionalArch(mats, 0xff6b35);
  northArch.position.set(northArchX, northArchY, northArchZ);
  group.add(northArch);
  registerArchPillars('hub_north_arch', northArchX, northArchY, northArchZ, 0);

  // Grander framing stylized trees (1.35x scale for epic storybook presence)
  const treeDefs: ReadonlyArray<[number, number, number]> = [
    [-16.5, 47 + HUB_SHIFT.z, 1.48],
    [-18.8, 67.5 + HUB_SHIFT.z, 1.42],
    [-12.2, 76 + HUB_SHIFT.z, 1.28],
    [15.8, 48 + HUB_SHIFT.z, 1.42],
    [17.8, 69.5 + HUB_SHIFT.z, 1.46],
    [11.4, 76.5 + HUB_SHIFT.z, 1.3],
    [-9.5, 44.5 + HUB_SHIFT.z, 1.36],
    [9.8, 45 + HUB_SHIFT.z, 1.4],
  ];
  const swayTrees: Array<{ mesh: THREE.Group; phase: number }> = [];
  treeDefs.forEach(([tx, tz, sc], idx) => {
    const ty = getTerrainHeight(tx, tz) - 0.18;
    const tr = createStylizedTree(mats, sc);
    tr.position.set(tx, ty, tz);
    tr.rotation.y = (tx * 1.7 + tz * 2.3) % (Math.PI * 2);
    group.add(tr);
    if (colliders) {
      colliders.registerCylinder({
        id: `hub_tree_${idx}`,
        x: tx,
        z: tz,
        radius: 0.48 * sc,
        minY: ty - 0.5,
        maxY: ty + 6.5 * sc,
        tag: 'tree',
      });
    }
    swayTrees.push({ mesh: tr, phase: idx * 0.95 });
  });

  // Hub fireflies (36 instanced)
  const fireflyCount = 36;
  const fireflyInst = new THREE.InstancedMesh(
    new THREE.OctahedronGeometry(0.085, 0),
    new THREE.MeshBasicMaterial({ color: 0xfff0a3, transparent: true, opacity: 0.85 }),
    fireflyCount,
  );
  fireflyInst.frustumCulled = false;

  const fireflies: Array<{
    bx: number;
    by: number;
    bz: number;
    rx: number;
    ry: number;
    rz: number;
    speed: number;
    phase: number;
    scale: number;
  }> = [];
  for (let i = 0; i < fireflyCount; i++) {
    const a = (i / fireflyCount) * Math.PI * 2 + (i % 5) * 0.35;
    const r = 3.4 + ((i * 3.7) % 16.5);
    const fx = Math.cos(a) * r;
    const fz = 62.5 + HUB_SHIFT.z + Math.sin(a) * r;
    fireflies.push({
      bx: fx,
      by: getTerrainHeight(fx, fz) + 1 + ((i * 1.37) % 5.2),
      bz: fz,
      rx: 0.45 + (i % 3) * 0.25,
      ry: 0.35 + (i % 4) * 0.14,
      rz: 0.45 + ((i + 1) % 3) * 0.25,
      speed: 0.48 + (i % 5) * 0.12,
      phase: i * 1.17,
      scale: 0.65 + (i % 4) * 0.22,
    });
  }
  const ffDummy = new THREE.Object3D();
  fireflies.forEach((f, idx) => {
    ffDummy.position.set(f.bx, f.by, f.bz);
    ffDummy.scale.setScalar(f.scale);
    ffDummy.updateMatrix();
    fireflyInst.setMatrixAt(idx, ffDummy.matrix);
  });
  fireflyInst.instanceMatrix.needsUpdate = true;
  fireflyInst.computeBoundingSphere();
  group.add(fireflyInst);

  // Stepping rocks & 3 Hub glowing bugs
  const rockDefs: ReadonlyArray<[number, number, number, number]> = [
    [-11.5, 0.78, 69.2 + HUB_SHIFT.z, 1.7],
    [11.8, 0.72, 54.8 + HUB_SHIFT.z, 1.65],
    [-9.2, 0.65, 50.8 + HUB_SHIFT.z, 1.5],
  ];
  rockDefs.forEach(([rx, rh, rz, rad], idx) => {
    const baseY = getTerrainHeight(rx, rz);
    const rock = new THREE.Mesh(new THREE.IcosahedronGeometry(rad, 0), mats.stone);
    rock.position.set(rx, baseY + rh * 0.42, rz);
    rock.scale.set(1.2, 0.65, 1.1);
    rock.castShadow = true;
    rock.receiveShadow = true;
    group.add(rock);
    if (colliders) {
      colliders.registerCylinder({
        id: `hub_rock_${idx}`,
        x: rx,
        z: rz,
        radius: rad * 0.92,
        minY: baseY - 1,
        maxY: baseY + rh + 0.35,
        tag: 'rock',
      });
    }
    platforms.push({
      id: `hub_rock_${idx}`,
      minX: rx - rad,
      maxX: rx + rad,
      minY: baseY - 1,
      maxY: baseY + rh + 0.35,
      minZ: rz - rad,
      maxZ: rz + rad,
      kind: 'solid',
      active: true,
    });
  });

  const hubBugDefs: ReadonlyArray<[string, number, number, number]> = [
    ['hub_bug_1', -11.5, getTerrainHeight(-11.5, 69.2 + HUB_SHIFT.z) + 2.25, 69.2 + HUB_SHIFT.z],
    ['hub_bug_2', 11.8, getTerrainHeight(11.8, 54.8 + HUB_SHIFT.z) + 2.15, 54.8 + HUB_SHIFT.z],
    ['hub_bug_3', -9.2, getTerrainHeight(-9.2, 50.8 + HUB_SHIFT.z) + 2.1, 50.8 + HUB_SHIFT.z],
  ];
  hubBugDefs.forEach(([id, bx, by, bz], idx) => {
    const mesh = createGlowingBug(mats);
    mesh.position.set(bx, by, bz);
    group.add(mesh);
    bugs.push({
      id,
      zone: 'hub',
      position: { x: bx, y: by, z: bz },
      collected: false,
      mesh,
      baseY: by,
      phase: idx * 1.9,
    });
  });

  scene.add(group);

  return {
    group,
    platforms,
    bugs,
    checkpoint,
    tortoisePos,
    tortoiseGroup,
    monumentLanterns,
    update: (_dt, elapsed, lanternsLit, finalBeaconLit) => {
      tortoiseGroup.scale.y = 1.08 + Math.sin(elapsed * 1.4) * 0.028;
      for (let i = 0; i < swayTrees.length; i++) {
        const st = swayTrees[i];
        st.mesh.rotation.z = Math.sin(elapsed * 1.15 + st.phase) * 0.022;
      }
      for (let i = 0; i < fireflyCount; i++) {
        const f = fireflies[i];
        const t = elapsed * f.speed + f.phase;
        ffDummy.position.set(
          f.bx + Math.sin(t) * f.rx,
          f.by + Math.sin(t * 1.35 + 0.7) * f.ry,
          f.bz + Math.cos(t * 0.85) * f.rz,
        );
        const s = f.scale * (0.78 + 0.28 * Math.sin(elapsed * 3.1 + f.phase));
        ffDummy.scale.setScalar(s);
        ffDummy.rotation.set(0, t, 0);
        ffDummy.updateMatrix();
        fireflyInst.setMatrixAt(i, ffDummy.matrix);
      }
      fireflyInst.instanceMatrix.needsUpdate = true;

      monumentLanterns.forEach((ml, idx) => {
        const lit = lanternsLit[idx] || finalBeaconLit;
        ml.rig.update(elapsed, lit);
      });
    },
  };
}
