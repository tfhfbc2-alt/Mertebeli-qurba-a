import * as THREE from 'three';
import type { MaterialLibrary } from './materials';
import { getToonGradientMap } from './interactives';

export {
  getToonGradientMap,
  createAncientLantern,
  createTrampolineMushroom,
  triggerMushroomBounce,
  updateMushroomBounce,
  createGrappleRing,
  createGroundedGrappleArch,
  createFrogPressurePlate,
  createDiscoveryChest,
  createSummitFrogTotemBeacon,
} from './interactives';

export type {
  AncientLanternRig,
  TrampolineMushroomUserData,
  GroundedGrappleArchRig,
  FrogPressurePlateRig,
  DiscoveryChestRig,
  SummitFrogTotemBeaconRig,
} from './interactives';

export interface CheckpointStoneRig {
  group: THREE.Group;
  gemMat: THREE.MeshStandardMaterial;
}

export interface CrystalPillarRig {
  group: THREE.Group;
  rotator: THREE.Group;
  crystalMat: THREE.MeshStandardMaterial;
}

export interface LavaRuneBlockRig {
  group: THREE.Group;
  coreMat: THREE.MeshStandardMaterial;
  runeMat: THREE.MeshStandardMaterial;
}

let cachedLavaRuneTex: THREE.CanvasTexture | null = null;
function getLavaRuneFaceTexture(): THREE.CanvasTexture {
  if (cachedLavaRuneTex) return cachedLavaRuneTex;
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#2d282b';
  ctx.fillRect(0, 0, 256, 256);

  // Subtle carved basalt texture speckles
  for (let i = 0; i < 420; i++) {
    const x = (Math.sin(i * 91.3) * 0.5 + 0.5) * 256;
    const y = (Math.cos(i * 47.7) * 0.5 + 0.5) * 256;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(18,14,16,0.45)' : 'rgba(92,82,84,0.22)';
    ctx.fillRect(x, y, 3, 3);
  }

  // Molten lava fissure cross + central circular glowing seal emblem
  ctx.strokeStyle = '#ff6b1a';
  ctx.lineWidth = 10;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(128, 12);
  ctx.lineTo(128, 62);
  ctx.moveTo(128, 194);
  ctx.lineTo(128, 244);
  ctx.moveTo(12, 128);
  ctx.lineTo(62, 128);
  ctx.moveTo(194, 128);
  ctx.lineTo(244, 128);
  ctx.stroke();

  // Central carved circular seal ring
  ctx.strokeStyle = '#ff8a24';
  ctx.lineWidth = 11;
  ctx.beginPath();
  ctx.arc(128, 128, 56, 0, Math.PI * 2);
  ctx.stroke();

  // Inner bright ember rune glyph
  ctx.strokeStyle = '#ffd066';
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.moveTo(106, 148);
  ctx.lineTo(106, 114);
  ctx.lineTo(128, 96);
  ctx.lineTo(150, 114);
  ctx.lineTo(150, 148);
  ctx.moveTo(116, 134);
  ctx.lineTo(140, 134);
  ctx.stroke();

  // Corner carved runes
  ctx.strokeStyle = '#ff7b24';
  ctx.lineWidth = 5;
  const corners: ReadonlyArray<[number, number]> = [
    [48, 48],
    [208, 48],
    [48, 208],
    [208, 208],
  ];
  for (const [cx, cy] of corners) {
    ctx.beginPath();
    ctx.moveTo(cx - 10, cy - 8);
    ctx.lineTo(cx + 8, cy - 8);
    ctx.lineTo(cx - 6, cy + 10);
    ctx.lineTo(cx + 10, cy + 10);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  cachedLavaRuneTex = tex;
  return tex;
}

let cachedTreeBarkMat: THREE.MeshToonMaterial | null = null;
let cachedTreeCanopyDeepMat: THREE.MeshToonMaterial | null = null;
let cachedTreeCanopyMidMat: THREE.MeshToonMaterial | null = null;
let cachedTreeCanopyBrightMat: THREE.MeshToonMaterial | null = null;
let cachedTreeVineMat: THREE.MeshToonMaterial | null = null;

function getStylizedTreeMaterials() {
  const gradientMap = getToonGradientMap();
  if (!cachedTreeBarkMat) {
    cachedTreeBarkMat = new THREE.MeshToonMaterial({ color: 0x6b452a, gradientMap });
    cachedTreeCanopyDeepMat = new THREE.MeshToonMaterial({ color: 0x3b7a38, gradientMap });
    cachedTreeCanopyMidMat = new THREE.MeshToonMaterial({ color: 0x569c3e, gradientMap });
    cachedTreeCanopyBrightMat = new THREE.MeshToonMaterial({ color: 0x7fc448, gradientMap });
    cachedTreeVineMat = new THREE.MeshToonMaterial({ color: 0x4c8d36, gradientMap });
  }
  return {
    bark: cachedTreeBarkMat,
    canopyDeep: cachedTreeCanopyDeepMat!,
    canopyMid: cachedTreeCanopyMidMat!,
    canopyBright: cachedTreeCanopyBrightMat!,
    vine: cachedTreeVineMat!,
  };
}

/**
 * Tall (~1.8x) gently curved jungle tree with flared buttress roots, spreading
 * upper boughs, hanging vine accents, and a high billowing cel-shaded crown
 * matching the island's towering tropical canopy. Grounded cleanly at y = 0.
 */
export function createStylizedTree(_mats: MaterialLibrary, scale = 1): THREE.Group {
  const group = new THREE.Group();
  const tm = getStylizedTreeMaterials();

  // Gently curving organic jungle trunk (~7.8m tall vs legacy 4.2m -> ~1.85x)
  const trunkPoints = [
    new THREE.Vector3(0, -0.08, 0),
    new THREE.Vector3(0.14, 1.8, 0.08),
    new THREE.Vector3(0.38, 3.9, 0.14),
    new THREE.Vector3(0.24, 6.0, -0.06),
    new THREE.Vector3(0.06, 7.85, -0.1),
  ];
  const trunkCurve = new THREE.CatmullRomCurve3(trunkPoints);
  const segs = 6;
  for (let i = 0; i < segs; i++) {
    const t0 = i / segs;
    const t1 = (i + 1) / segs;
    const p0 = trunkCurve.getPoint(t0);
    const p1 = trunkCurve.getPoint(t1);
    const segVec = new THREE.Vector3().subVectors(p1, p0);
    const len = segVec.length();
    const rBot = THREE.MathUtils.lerp(0.62, 0.28, t0);
    const rTop = THREE.MathUtils.lerp(0.62, 0.28, t1);
    const cyl = new THREE.Mesh(
      new THREE.CylinderGeometry(rTop, rBot, len + 0.14, 8),
      tm.bark,
    );
    cyl.position.copy(p0).lerp(p1, 0.5);
    cyl.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), segVec.normalize());
    cyl.castShadow = true;
    cyl.receiveShadow = true;
    group.add(cyl);
  }

  // 5 flared buttress roots gripping the ground solidly at y = 0
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + 0.25;
    const rootCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(Math.cos(a) * 0.28, 1.35, Math.sin(a) * 0.28),
      new THREE.Vector3(Math.cos(a) * 0.72, 0.48, Math.sin(a) * 0.72),
      new THREE.Vector3(Math.cos(a) * 1.18, -0.06, Math.sin(a) * 1.18),
    ]);
    const root = new THREE.Mesh(
      new THREE.TubeGeometry(rootCurve, 6, 0.19, 6, false),
      tm.bark,
    );
    root.castShadow = true;
    root.receiveShadow = true;
    group.add(root);
  }

  // 3 spreading upper boughs supporting the high billowing canopy
  const boughSpecs: ReadonlyArray<[number, number, number, number, number, number]> = [
    [0.2, 6.35, 0.0, 1.85, 8.15, 0.75],
    [0.16, 6.65, -0.04, -1.75, 8.45, 0.6],
    [0.1, 6.95, -0.08, -0.35, 8.85, -1.65],
  ];
  for (const [x0, y0, z0, x1, y1, z1] of boughSpecs) {
    const bCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(x0, y0, z0),
      new THREE.Vector3((x0 + x1) * 0.52, (y0 + y1) * 0.5 + 0.25, (z0 + z1) * 0.52),
      new THREE.Vector3(x1, y1, z1),
    ]);
    const bough = new THREE.Mesh(
      new THREE.TubeGeometry(bCurve, 6, 0.18, 6, false),
      tm.bark,
    );
    bough.castShadow = true;
    group.add(bough);
  }

  // Graceful hanging jungle vine strands draping from upper boughs
  for (const [vx, vy, vz, len] of [
    [1.45, 7.65, 0.65, 2.35],
    [-1.35, 7.85, 0.45, 2.05],
    [-0.25, 8.15, -1.35, 1.9],
  ] as const) {
    const vCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(vx, vy, vz),
      new THREE.Vector3(vx + 0.12, vy - len * 0.5, vz + 0.08),
      new THREE.Vector3(vx - 0.04, vy - len, vz + 0.04),
    ]);
    const vine = new THREE.Mesh(
      new THREE.TubeGeometry(vCurve, 6, 0.032, 4, false),
      tm.vine,
    );
    group.add(vine);
  }

  // High, airy billowing cel-shaded multi-lobe foliage crown (y = 7.8 .. 11.7m)
  const canopyLobes: ReadonlyArray<[number, number, number, number, number, number, THREE.Material]> = [
    [0.08, 8.6, -0.05, 2.55, 1.65, 2.45, tm.canopyDeep],
    [1.75, 8.55, 0.72, 1.95, 1.35, 1.9, tm.canopyMid],
    [-1.65, 8.85, 0.58, 1.9, 1.35, 1.85, tm.canopyMid],
    [-0.35, 9.15, -1.55, 1.85, 1.3, 1.8, tm.canopyDeep],
    [0.75, 9.85, 0.45, 1.8, 1.32, 1.75, tm.canopyBright],
    [-0.85, 10.15, -0.32, 1.65, 1.25, 1.65, tm.canopyBright],
    [0.05, 10.85, 0.02, 1.38, 1.08, 1.38, tm.canopyBright],
  ];
  for (const [cx, cy, cz, rx, ry, rz, mat] of canopyLobes) {
    const lobe = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 1), mat);
    lobe.scale.set(rx, ry, rz);
    lobe.position.set(cx, cy, cz);
    lobe.castShadow = true;
    lobe.receiveShadow = true;
    group.add(lobe);
  }

  group.scale.setScalar(scale);
  return group;
}

export function createCheckpointStone(mats: MaterialLibrary): CheckpointStoneRig {
  const group = new THREE.Group();

  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 1.05, 0.35, 6), mats.darkStone);
  base.position.y = 0.175;
  base.receiveShadow = true;
  group.add(base);

  const slab = new THREE.Mesh(new THREE.BoxGeometry(0.65, 1.65, 0.42), mats.stone);
  slab.position.y = 1.1;
  slab.castShadow = true;
  group.add(slab);

  const gemMat = new THREE.MeshStandardMaterial({
    color: 0x587872,
    emissive: 0x2ec4b6,
    emissiveIntensity: 0.15,
    roughness: 0.25,
    metalness: 0.2,
  });
  const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.26, 0), gemMat);
  gem.position.y = 2.15;
  group.add(gem);

  return { group, gemMat };
}

// ============================================================================
// CONCEPT ART #6: IRIDESCENT TEAL & GOLDEN GLOWING BEETLE ON FLOATING LEAF
// ============================================================================
export function createGlowingBug(mats: MaterialLibrary): THREE.Group {
  const group = new THREE.Group();

  const leafMat = new THREE.MeshStandardMaterial({
    color: 0x6ba342,
    roughness: 0.62,
    side: THREE.DoubleSide,
  });
  const tealThoraxMat = new THREE.MeshStandardMaterial({
    color: 0x3eb3a0,
    emissive: 0x165e55,
    emissiveIntensity: 0.22,
    roughness: 0.2,
    metalness: 0.38,
  });
  const goldShellMat = new THREE.MeshStandardMaterial({
    color: 0xf4c24e,
    emissive: 0xd98a18,
    emissiveIntensity: 0.45,
    roughness: 0.16,
    metalness: 0.32,
  });
  const warmHeadMat = new THREE.MeshStandardMaterial({
    color: 0xd19c42,
    roughness: 0.38,
    metalness: 0.15,
  });
  const eyeMat = new THREE.MeshStandardMaterial({ color: 0x171412, roughness: 0.1, metalness: 0.2 });

  // Floating cradle leaf beneath the beetle
  const leafShape = new THREE.Shape();
  leafShape.moveTo(0, -0.44);
  leafShape.quadraticCurveTo(0.32, -0.1, 0.24, 0.22);
  leafShape.quadraticCurveTo(0.12, 0.4, 0, 0.52);
  leafShape.quadraticCurveTo(-0.12, 0.4, -0.24, 0.22);
  leafShape.quadraticCurveTo(-0.32, -0.1, 0, -0.44);
  const leaf = new THREE.Mesh(new THREE.ShapeGeometry(leafShape, 6), leafMat);
  leaf.rotation.x = -Math.PI / 2;
  leaf.position.y = -0.18;
  group.add(leaf);

  // Warm glowing lantern abdomen underneath golden wing-cases
  const lanternAbdomen = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 8), mats.bugGlow);
  lanternAbdomen.scale.set(0.95, 0.72, 1.25);
  lanternAbdomen.position.set(0, 0.02, -0.12);
  group.add(lanternAbdomen);

  // Two glossy golden elytra wing-cases with a crisp seam
  for (const side of [-1, 1]) {
    const elytron = new THREE.Mesh(new THREE.SphereGeometry(0.23, 10, 8), goldShellMat);
    elytron.scale.set(0.72, 0.68, 1.38);
    elytron.position.set(side * 0.1, 0.14, -0.06);
    elytron.rotation.y = side * 0.08;
    elytron.name = side < 0 ? 'wingL' : 'wingR';
    group.add(elytron);
  }

  // Iridescent teal pronotum collar
  const thorax = new THREE.Mesh(new THREE.SphereGeometry(0.2, 10, 8), tealThoraxMat);
  thorax.scale.set(1.05, 0.76, 0.85);
  thorax.position.set(0, 0.13, 0.2);
  group.add(thorax);

  // Cute golden-amber head, glossy dark eyes & curved antennae
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 8), warmHeadMat);
  head.scale.set(1.05, 0.88, 0.95);
  head.position.set(0, 0.09, 0.34);
  group.add(head);

  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.055, 7, 6), eyeMat);
    eye.position.set(side * 0.1, 0.1, 0.42);
    group.add(eye);

    const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.02, 0.2, 5), warmHeadMat);
    ant.position.set(side * 0.08, 0.2, 0.44);
    ant.rotation.set(0.55, 0, -side * 0.38);
    group.add(ant);

    // 3 tiny jointed legs per side
    for (let l = 0; l < 3; l++) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.012, 0.22, 4), warmHeadMat);
      leg.position.set(side * 0.2, -0.08, 0.16 - l * 0.16);
      leg.rotation.z = side * 0.55;
      group.add(leg);
    }
  }

  // Soft golden firefly glow ring
  const halo = new THREE.Mesh(
    new THREE.RingGeometry(0.42, 0.54, 16),
    new THREE.MeshBasicMaterial({
      color: 0xffe680,
      transparent: true,
      opacity: 0.52,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );
  halo.name = 'halo';
  group.add(halo);

  return group;
}

// ============================================================================
// CONCEPT ART #4: CARVED PEDESTAL + BRASS COLLAR + CYAN-VIOLET CRYSTAL PILLAR
// ============================================================================
export function createCrystalPillarMesh(mats: MaterialLibrary): CrystalPillarRig {
  const group = new THREE.Group();

  const brassMat = new THREE.MeshStandardMaterial({
    color: 0xc29855,
    roughness: 0.3,
    metalness: 0.72,
  });
  const crystalMat = new THREE.MeshStandardMaterial({
    color: 0x62f2ff,
    emissive: 0x6f4eff,
    emissiveIntensity: 0.85,
    roughness: 0.14,
    metalness: 0.24,
  });
  const crystalTipMat = new THREE.MeshStandardMaterial({
    color: 0xb97dff,
    emissive: 0x7c3aed,
    emissiveIntensity: 0.95,
    roughness: 0.14,
    metalness: 0.28,
  });

  // Stepped square carved stone pedestal with recessed side relief panels
  const foot = new THREE.Mesh(new THREE.BoxGeometry(1.72, 0.36, 1.72), mats.darkStone);
  foot.position.y = 0.18;
  foot.receiveShadow = true;
  foot.castShadow = true;
  group.add(foot);

  const plinth = new THREE.Mesh(new THREE.BoxGeometry(1.36, 1.24, 1.36), mats.stone);
  plinth.position.y = 0.98;
  plinth.castShadow = true;
  plinth.receiveShadow = true;
  group.add(plinth);

  for (const side of [-1, 1]) {
    const panelZ = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.82, 0.08), mats.darkStone);
    panelZ.position.set(0, 0.98, side * 0.68);
    group.add(panelZ);
    const panelX = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.82, 0.86), mats.darkStone);
    panelX.position.set(side * 0.68, 0.98, 0);
    group.add(panelX);
  }

  const cornice = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.24, 1.62), mats.stone);
  cornice.position.y = 1.72;
  group.add(cornice);

  // Rotating mechanical bronze/brass ring collar + crystal prism assembly
  const rotator = new THREE.Group();
  rotator.position.y = 2.02;

  const brassRing = new THREE.Mesh(new THREE.TorusGeometry(0.76, 0.11, 8, 18), brassMat);
  brassRing.rotation.x = Math.PI / 2;
  rotator.add(brassRing);

  const innerRing = new THREE.Mesh(new THREE.TorusGeometry(0.46, 0.06, 6, 14), brassMat);
  innerRing.rotation.x = Math.PI / 2;
  rotator.add(innerRing);

  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2;
    const bracket = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.34, 0.26), brassMat);
    bracket.position.set(Math.cos(a) * 0.78, 0.02, Math.sin(a) * 0.78);
    bracket.rotation.y = -a;
    rotator.add(bracket);

    const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.08, 0.1), brassMat);
    spoke.position.set(Math.cos(a) * 0.45, -0.02, Math.sin(a) * 0.45);
    spoke.rotation.y = -a;
    rotator.add(spoke);
  }

  // Luminous faceted cyan-to-violet crystal prism
  const crystalBase = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.26, 0.92, 6), crystalMat);
  crystalBase.position.y = 0.44;
  rotator.add(crystalBase);

  const crystalCrown = new THREE.Mesh(new THREE.ConeGeometry(0.36, 0.62, 6), crystalTipMat);
  crystalCrown.position.y = 1.21;
  rotator.add(crystalCrown);

  // Forward brass aim pointer showing beam direction
  const pointer = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.48, 4), brassMat);
  pointer.rotation.x = Math.PI / 2;
  pointer.position.set(0, 0.04, 1.02);
  rotator.add(pointer);

  group.add(rotator);
  return { group, rotator, crystalMat };
}

// ============================================================================
// CONCEPT ART #5: CARVED VOLCANIC LAVA RUNE STONE PLATFORM BLOCK
// ============================================================================
export function createLavaRuneBlock(width: number, height: number, depth: number): LavaRuneBlockRig {
  const group = new THREE.Group();

  const coreMat = new THREE.MeshStandardMaterial({
    color: 0xff6218,
    emissive: 0xe63e00,
    emissiveIntensity: 1.35,
    roughness: 0.35,
  });
  const runeMat = new THREE.MeshStandardMaterial({
    map: getLavaRuneFaceTexture(),
    emissive: new THREE.Color(0xff5a14),
    emissiveMap: getLavaRuneFaceTexture(),
    emissiveIntensity: 0.85,
    roughness: 0.58,
    metalness: 0.14,
  });
  const basaltMat = new THREE.MeshStandardMaterial({
    color: 0x302b2d,
    roughness: 0.84,
    metalness: 0.1,
  });

  // Glowing molten inner slab showing through every volcanic fissure crack
  const core = new THREE.Mesh(new THREE.BoxGeometry(width * 0.94, height * 0.88, depth * 0.94), coreMat);
  core.receiveShadow = true;
  group.add(core);

  // Top rune-carved volcanic plate
  const topPlate = new THREE.Mesh(new THREE.BoxGeometry(width * 0.86, 0.16, depth * 0.86), runeMat);
  topPlate.position.y = height * 0.46;
  topPlate.receiveShadow = true;
  topPlate.castShadow = true;
  group.add(topPlate);

  // 4 chunky chamfered dark volcanic corner armor chunks framing glowing magma cracks
  const chunkW = width * 0.44;
  const chunkD = depth * 0.44;
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const chunk = new THREE.Mesh(new THREE.BoxGeometry(chunkW, height * 0.94, chunkD), basaltMat);
      chunk.position.set(sx * width * 0.27, 0.02, sz * depth * 0.27);
      chunk.castShadow = true;
      chunk.receiveShadow = true;
      group.add(chunk);
    }
  }

  // Front & back circular volcanic rune seal medallions
  for (const side of [-1, 1]) {
    const seal = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.52, 0.16, 12), runeMat);
    seal.rotation.x = Math.PI / 2;
    seal.position.set(0, 0.04, side * (depth * 0.5));
    group.add(seal);
  }

  return { group, coreMat, runeMat };
}

export function createGlowMushroom(mats: MaterialLibrary, scale = 1): THREE.Group {
  const group = new THREE.Group();
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.34, 1.8, 7), mats.trampolineStem);
  stem.position.y = 0.9;
  group.add(stem);

  const cap = new THREE.Mesh(
    new THREE.SphereGeometry(1.1, 10, 7, 0, Math.PI * 2, 0, Math.PI * 0.55),
    mats.glowMushroomCap,
  );
  cap.scale.set(1, 0.62, 1);
  cap.position.y = 1.65;
  group.add(cap);

  group.scale.setScalar(scale);
  return group;
}
