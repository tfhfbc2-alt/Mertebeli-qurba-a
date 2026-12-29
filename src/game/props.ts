import * as THREE from 'three';
import type { MaterialLibrary } from './materials';

export interface AncientLanternRig {
  group: THREE.Group;
  coreMesh: THREE.Mesh;
  coreMat: THREE.MeshStandardMaterial;
  beamMesh: THREE.Mesh;
}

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

export function createStylizedTree(mats: MaterialLibrary, scale = 1): THREE.Group {
  const group = new THREE.Group();
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.58, 4.2, 7), mats.bark);
  trunk.position.y = 2.1;
  trunk.castShadow = true;
  trunk.receiveShadow = true;
  group.add(trunk);

  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + 0.3;
    const root = new THREE.Mesh(new THREE.ConeGeometry(0.3, 1.3, 5), mats.bark);
    root.position.set(Math.cos(a) * 0.48, 0.35, Math.sin(a) * 0.48);
    root.rotation.z = -Math.cos(a) * 0.55;
    root.rotation.x = Math.sin(a) * 0.55;
    group.add(root);
  }

  const canopy1 = new THREE.Mesh(new THREE.IcosahedronGeometry(1.95, 0), mats.leafCanopy);
  canopy1.position.set(0, 4.6, 0);
  canopy1.scale.set(1.18, 0.85, 1.18);
  canopy1.castShadow = true;
  group.add(canopy1);

  const canopy2 = new THREE.Mesh(new THREE.IcosahedronGeometry(1.42, 0), mats.leafBright);
  canopy2.position.set(0.7, 5.45, 0.38);
  canopy2.scale.set(1.05, 0.8, 1.05);
  canopy2.castShadow = true;
  group.add(canopy2);

  const canopy3 = new THREE.Mesh(new THREE.IcosahedronGeometry(1.15, 0), mats.leafCanopy);
  canopy3.position.set(-0.6, 6.0, -0.35);
  group.add(canopy3);

  group.scale.setScalar(scale);
  return group;
}

// ============================================================================
// CONCEPT ART #2: MOSSY PAGODA ANCIENT STONE LANTERN
// ============================================================================
export function createAncientLantern(mats: MaterialLibrary): AncientLanternRig {
  const group = new THREE.Group();
  const mossMat = mats.leafCanopy;

  // Two-stepped carved mossy square plinth
  const baseLower = new THREE.Mesh(new THREE.BoxGeometry(2.15, 0.42, 2.15), mats.stone);
  baseLower.position.y = 0.21;
  baseLower.receiveShadow = true;
  baseLower.castShadow = true;
  group.add(baseLower);

  const baseUpper = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.36, 1.62), mats.darkStone);
  baseUpper.position.y = 0.58;
  baseUpper.castShadow = true;
  group.add(baseUpper);

  // Carved tapered stone column
  const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.92, 1.35, 0.92), mats.stone);
  pillar.position.y = 1.42;
  pillar.castShadow = true;
  group.add(pillar);

  // Wide overhanging fire-box platform with corner moss tufts
  const tray = new THREE.Mesh(new THREE.BoxGeometry(1.68, 0.34, 1.68), mats.stone);
  tray.position.y = 2.25;
  tray.castShadow = true;
  group.add(tray);

  // 4 carved corner mullions forming 4 open flame windows
  for (let i = 0; i < 4; i++) {
    const sx = i % 2 === 0 ? -0.58 : 0.58;
    const sz = i < 2 ? -0.58 : 0.58;
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.24, 1.12, 0.24), mats.darkStone);
    post.position.set(sx, 2.96, sz);
    post.castShadow = true;
    group.add(post);

    // Moss patches on base & tray corners
    const moss = new THREE.Mesh(new THREE.DodecahedronGeometry(0.22, 0), mossMat);
    moss.scale.set(1.2, 0.42, 1.2);
    moss.position.set(sx * 1.15, 2.42, sz * 1.15);
    group.add(moss);
  }

  // Glowing inner lantern flame teardrop & warm glow core
  const coreMat = new THREE.MeshStandardMaterial({
    color: 0x5c6858,
    emissive: 0xffa834,
    emissiveIntensity: 0.08,
    roughness: 0.22,
    metalness: 0.08,
  });
  const flameProfile = [
    new THREE.Vector2(0.01, 0),
    new THREE.Vector2(0.32, 0.14),
    new THREE.Vector2(0.38, 0.36),
    new THREE.Vector2(0.22, 0.68),
    new THREE.Vector2(0.01, 0.92),
  ];
  const coreMesh = new THREE.Mesh(new THREE.LatheGeometry(flameProfile, 10), coreMat);
  coreMesh.position.y = 2.52;
  group.add(coreMesh);

  // Sweeping upturned East-Asian pagoda roof eaves
  const roofLower = new THREE.Mesh(new THREE.CylinderGeometry(1.08, 1.72, 0.42, 4), mats.stone);
  roofLower.rotation.y = Math.PI / 4;
  roofLower.position.y = 3.72;
  roofLower.castShadow = true;
  group.add(roofLower);

  // 4 upturned pagoda roof corner curls + moss blankets
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    const eave = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.18, 0.42), mats.stone);
    eave.position.set(Math.cos(a) * 1.38, 3.68, Math.sin(a) * 1.38);
    eave.rotation.y = -a;
    eave.rotation.z = 0.38;
    group.add(eave);

    const roofMoss = new THREE.Mesh(new THREE.DodecahedronGeometry(0.3, 0), mats.leafBright);
    roofMoss.scale.set(1.4, 0.32, 0.9);
    roofMoss.position.set(Math.cos(a) * 0.92, 3.88, Math.sin(a) * 0.92);
    roofMoss.rotation.y = -a;
    group.add(roofMoss);
  }

  const roofUpper = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 1.05, 0.48, 4), mats.darkStone);
  roofUpper.rotation.y = Math.PI / 4;
  roofUpper.position.y = 4.14;
  roofUpper.castShadow = true;
  group.add(roofUpper);

  // Sculpted lotus finial knob at peak
  const finialStem = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.34, 0.2, 8), mats.stone);
  finialStem.position.y = 4.46;
  group.add(finialStem);
  const finialOrb = new THREE.Mesh(new THREE.SphereGeometry(0.24, 8, 7), mats.stone);
  finialOrb.scale.set(1, 1.25, 1);
  finialOrb.position.y = 4.72;
  group.add(finialOrb);

  // Skyward beacon light beam when lit
  const beamMat = new THREE.MeshBasicMaterial({
    color: 0xffcf6e,
    transparent: true,
    opacity: 0.22,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const beamMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.72, 18, 8, 1, true), beamMat);
  beamMesh.position.y = 13.5;
  beamMesh.visible = false;
  group.add(beamMesh);

  return { group, coreMesh, coreMat, beamMesh };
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
// CONCEPT ART #3: GLOWING TURQUOISE BRAIDED-VINE GRAPPLE RING
// ============================================================================
export function createGrappleRing(mats: MaterialLibrary): THREE.Group {
  const group = new THREE.Group();

  const vineWreathMat = new THREE.MeshStandardMaterial({
    color: 0x3ad6c8,
    emissive: 0x1aa8b0,
    emissiveIntensity: 0.95,
    roughness: 0.32,
    metalness: 0.1,
  });
  const vineDarkMat = new THREE.MeshStandardMaterial({
    color: 0x2c8c78,
    emissive: 0x105c5c,
    emissiveIntensity: 0.55,
    roughness: 0.45,
  });

  // Braided turquoise double-strand wreath ring
  const mainRing = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.1, 8, 18), vineWreathMat);
  group.add(mainRing);

  const braidRing = new THREE.Mesh(new THREE.TorusKnotGeometry(0.62, 0.055, 42, 6, 1, 5), vineDarkMat);
  group.add(braidRing);

  // Soft cyan bioluminescent halo around the vine wreath
  const aura = new THREE.Mesh(
    new THREE.RingGeometry(0.58, 0.86, 18),
    new THREE.MeshBasicMaterial({
      color: 0x62fff0,
      transparent: true,
      opacity: 0.34,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );
  group.add(aura);

  // Top braided vine knot cuff connecting to the overhanging cliff rope
  const knot = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 0.34, 7), mats.vine);
  knot.position.y = 0.72;
  group.add(knot);

  // Tiny luminous leaves sprouting off the wreath
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + 0.35;
    const leaf = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.28, 4), mats.leafBright);
    leaf.position.set(Math.cos(a) * 0.74, Math.sin(a) * 0.74, (i % 2 === 0 ? 1 : -1) * 0.08);
    leaf.rotation.z = a - Math.PI / 2;
    group.add(leaf);
  }

  return group;
}

// ============================================================================
// CONCEPT ART #1: RUFFLED CRIMSON SPOTTED TRAMPOLINE MUSHROOM
// ============================================================================
export function createTrampolineMushroom(mats: MaterialLibrary): THREE.Group {
  const group = new THREE.Group();

  // Bulbous tapered cream stalk using LatheGeometry
  const stemProfile = [
    new THREE.Vector2(0.02, 0),
    new THREE.Vector2(0.72, 0.05),
    new THREE.Vector2(0.66, 0.35),
    new THREE.Vector2(0.52, 0.78),
    new THREE.Vector2(0.46, 1.18),
    new THREE.Vector2(0.58, 1.24),
  ];
  const stem = new THREE.Mesh(new THREE.LatheGeometry(stemProfile, 12), mats.trampolineStem);
  stem.castShadow = true;
  stem.receiveShadow = true;
  group.add(stem);

  // Scalloped cream skirt / collar wrapping upper stalk
  const skirt = new THREE.Mesh(
    new THREE.CylinderGeometry(0.5, 0.76, 0.32, 12, 1, true),
    mats.trampolineStem,
  );
  skirt.position.y = 0.94;
  skirt.castShadow = true;
  group.add(skirt);

  // Pleated cream underside gills beneath the crimson cap
  const gillMat = new THREE.MeshStandardMaterial({ color: 0xe6d4ae, roughness: 0.75 });
  const gills = new THREE.Mesh(new THREE.CylinderGeometry(1.56, 0.62, 0.24, 18), gillMat);
  gills.position.y = 1.18;
  group.add(gills);

  // Plump sculpted crimson dome cap
  const capProfile = [
    new THREE.Vector2(1.74, 1.16),
    new THREE.Vector2(1.78, 1.32),
    new THREE.Vector2(1.62, 1.58),
    new THREE.Vector2(1.22, 1.88),
    new THREE.Vector2(0.64, 2.08),
    new THREE.Vector2(0.01, 2.15),
  ];
  const cap = new THREE.Mesh(new THREE.LatheGeometry(capProfile, 16), mats.trampolineCap);
  cap.castShadow = true;
  cap.receiveShadow = true;
  group.add(cap);

  // Organic varied cream spots nestled across the crimson cap
  const spotSpecs: ReadonlyArray<[number, number, number, number]> = [
    [0.0, 2.11, 0.0, 0.32],
    [0.86, 1.86, 0.38, 0.28],
    [-0.92, 1.82, 0.32, 0.26],
    [0.24, 1.84, -0.94, 0.3],
    [-0.44, 1.72, -0.82, 0.22],
    [0.52, 1.66, 0.96, 0.24],
    [-0.64, 1.62, 0.88, 0.24],
    [1.26, 1.54, -0.26, 0.22],
    [-1.24, 1.56, -0.18, 0.21],
  ];
  for (const [sx, sy, sz, sr] of spotSpecs) {
    const spot = new THREE.Mesh(new THREE.SphereGeometry(sr, 7, 5), mats.trampolineStem);
    spot.scale.set(1.15, 0.36, 1.05);
    spot.position.set(sx, sy, sz);
    spot.lookAt(sx * 2.2, sy + 2.4, sz * 2.2);
    spot.rotateX(Math.PI / 2);
    group.add(spot);
  }

  // Grassy mossy base collar + tiny warm pollen motes
  const mossBase = new THREE.Mesh(new THREE.CylinderGeometry(1.02, 1.18, 0.16, 10), mats.leafCanopy);
  mossBase.position.y = 0.08;
  mossBase.receiveShadow = true;
  group.add(mossBase);

  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.2;
    const blade = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.42, 4), mats.leafBright);
    blade.position.set(Math.cos(a) * 0.82, 0.22, Math.sin(a) * 0.82);
    blade.rotation.z = -Math.cos(a) * 0.35;
    blade.rotation.x = Math.sin(a) * 0.35;
    group.add(blade);
  }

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
