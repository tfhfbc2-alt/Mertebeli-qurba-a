import * as THREE from 'three';
import type { ColliderRegistry } from './collision';
import type { CosmeticHatId } from './frogPlayer';
import { createDiscoveryChest, getToonGradientMap, type DiscoveryChestRig } from './interactives';
import type { MaterialLibrary } from './materials';
import { getTerrainHeight } from './terrain';
import type { TongueCandidate, Vec3Like } from './types';

export const HAT_NAMES_AZ: Record<CosmeticHatId, string> = {
  none: 'Papaqsız',
  leaf: 'Yarpaq Şlyapa',
  mushroom: 'Göbələk Papaq',
  crown: 'Qızıl Tac',
  glasses: 'Kəşfiyyatçı Eynəyi',
};

interface GoldenFlyItem {
  id: string;
  pos: THREE.Vector3;
  baseY: number;
  phase: number;
  collected: boolean;
  group: THREE.Group;
  wingL: THREE.Mesh;
  wingR: THREE.Mesh;
  halo: THREE.Mesh;
}

interface SecretChestItem {
  id: string;
  labelAz: string;
  hat: Exclude<CosmeticHatId, 'none'>;
  pos: THREE.Vector3;
  opened: boolean;
  rig: DiscoveryChestRig;
}

// 20 Golden Flies (`Qızıl Milçək`) hidden across Hub, Ch1, Ch2, Ch3, and coves
const GOLDEN_FLY_SPECS: ReadonlyArray<{ id: string; x: number; z: number; hoverY: number }> = [
  // Hub & south village pockets (4)
  { id: 'gfly_01', x: -12.5, z: 91.5, hoverY: 1.5 },
  { id: 'gfly_02', x: 12.2, z: 91.5, hoverY: 1.5 },
  { id: 'gfly_03', x: -4.2, z: 99.5, hoverY: 1.6 },
  { id: 'gfly_04', x: 5.5, z: 75.5, hoverY: 1.8 },
  // Ch1 Forest Path & Mushroom Valley (5)
  { id: 'gfly_05', x: -36.5, z: 62.5, hoverY: 1.7 },
  { id: 'gfly_06', x: -46.5, z: 70.5, hoverY: 1.6 },
  { id: 'gfly_07', x: -58.2, z: 57.5, hoverY: 1.5 },
  { id: 'gfly_08', x: -67.2, z: 48.5, hoverY: 1.8 },
  { id: 'gfly_09', x: -73.0, z: 42.5, hoverY: 1.9 },
  // Ch2 Canyon & Waterfall cliffs (4)
  { id: 'gfly_10', x: -54.0, z: 26.5, hoverY: 1.6 },
  { id: 'gfly_11', x: -65.2, z: -2.0, hoverY: 1.8 },
  { id: 'gfly_12', x: -69.5, z: -12.0, hoverY: 1.7 },
  { id: 'gfly_13', x: -72.0, z: -21.5, hoverY: 1.8 },
  // Ch3 Amphitheater & East terrace (4)
  { id: 'gfly_14', x: 36.8, z: 57.5, hoverY: 1.6 },
  { id: 'gfly_15', x: 44.5, z: 70.5, hoverY: 1.6 },
  { id: 'gfly_16', x: 63.5, z: 52.8, hoverY: 1.7 },
  { id: 'gfly_17', x: 76.2, z: 33.5, hoverY: 1.8 },
  // Secret coves & NE Frog Shrine (3)
  { id: 'gfly_18', x: 34.5, z: 6.2, hoverY: 1.8 },
  { id: 'gfly_19', x: 50.5, z: 76.5, hoverY: 1.7 },
  { id: 'gfly_20', x: -50.8, z: 76.8, hoverY: 1.7 },
];

// 4 Secret Discovery Chests unlocking cosmetic top-frog hats
export const SECRET_CHEST_SPECS: ReadonlyArray<{
  id: string;
  labelAz: string;
  hat: Exclude<CosmeticHatId, 'none'>;
  x: number;
  z: number;
  yaw: number;
}> = [
  {
    id: 'chest_east_cove',
    labelAz: 'Şərq Sahil Sandığı',
    hat: 'leaf',
    x: 51.5,
    z: 78.0,
    yaw: -0.5,
  },
  {
    id: 'chest_ne_shrine',
    labelAz: 'Şimal Məbəd Sandığı',
    hat: 'crown',
    x: 35.8,
    z: 8.8,
    yaw: 0.4,
  },
  {
    id: 'chest_sw_cove',
    labelAz: 'Cənub-qərb Sahil Sandığı',
    hat: 'mushroom',
    x: -52.5,
    z: 76.5,
    yaw: 0.6,
  },
  {
    id: 'chest_ch2_cliff',
    labelAz: 'Kanyon Qayalıq Sandığı',
    hat: 'glasses',
    x: -66.5,
    z: -20.5,
    yaw: -0.35,
  },
];

function buildGoldenFlyMesh(grad: THREE.DataTexture): {
  group: THREE.Group;
  wingL: THREE.Mesh;
  wingR: THREE.Mesh;
  halo: THREE.Mesh;
} {
  const group = new THREE.Group();
  const goldMat = new THREE.MeshToonMaterial({
    color: 0xffdd4a,
    emissive: 0xffae12,
    emissiveIntensity: 1.15,
    gradientMap: grad,
  });
  const stripeMat = new THREE.MeshBasicMaterial({ color: 0x614008 });
  const wingMat = new THREE.MeshBasicMaterial({
    color: 0xfff8cc,
    transparent: true,
    opacity: 0.78,
    side: THREE.DoubleSide,
  });

  const body = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 8), goldMat);
  body.scale.set(0.85, 0.85, 1.38);
  group.add(body);

  const stripe = new THREE.Mesh(new THREE.TorusGeometry(0.21, 0.032, 5, 12), stripeMat);
  stripe.position.z = -0.06;
  group.add(stripe);

  const eyeMat = new THREE.MeshBasicMaterial({ color: 0x1b1a18 });
  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.055, 6, 5), eyeMat);
    eye.position.set(side * 0.09, 0.06, 0.27);
    group.add(eye);
  }

  const wingGeo = new THREE.CircleGeometry(0.26, 8);
  wingGeo.scale(1.45, 0.62, 1);
  wingGeo.translate(0.24, 0, 0);

  const wingL = new THREE.Mesh(wingGeo, wingMat);
  wingL.position.set(0.08, 0.14, 0.02);
  wingL.rotation.y = 0.25;
  group.add(wingL);

  const wingR = new THREE.Mesh(wingGeo, wingMat);
  wingR.scale.x = -1;
  wingR.position.set(-0.08, 0.14, 0.02);
  wingR.rotation.y = -0.25;
  group.add(wingR);

  const halo = new THREE.Mesh(
    new THREE.RingGeometry(0.38, 0.48, 16),
    new THREE.MeshBasicMaterial({
      color: 0xffe46b,
      transparent: true,
      opacity: 0.48,
      side: THREE.DoubleSide,
    }),
  );
  halo.rotation.x = Math.PI / 2;
  halo.position.y = -0.06;
  group.add(halo);

  return { group, wingL, wingR, halo };
}

export class CollectibleSystem {
  private readonly group = new THREE.Group();
  private readonly flies: GoldenFlyItem[] = [];
  private readonly chests: SecretChestItem[] = [];
  private readonly unlockedHats = new Set<CosmeticHatId>();
  private proximityChimeTimer = 0;

  constructor(scene: THREE.Scene, mats: MaterialLibrary, colliders?: ColliderRegistry) {
    this.group.name = 'GoldenFliesAndChests';
    const grad = getToonGradientMap();

    GOLDEN_FLY_SPECS.forEach((spec, idx) => {
      const gy = getTerrainHeight(spec.x, spec.z);
      const baseY = gy + spec.hoverY;
      const built = buildGoldenFlyMesh(grad);
      built.group.position.set(spec.x, baseY, spec.z);
      this.group.add(built.group);
      this.flies.push({
        id: spec.id,
        pos: new THREE.Vector3(spec.x, baseY, spec.z),
        baseY,
        phase: idx * 0.93,
        collected: false,
        group: built.group,
        wingL: built.wingL,
        wingR: built.wingR,
        halo: built.halo,
      });
    });

    for (const spec of SECRET_CHEST_SPECS) {
      const gy = getTerrainHeight(spec.x, spec.z);
      const rig = createDiscoveryChest(mats);
      rig.group.position.set(spec.x, gy - 0.12, spec.z);
      rig.group.rotation.y = spec.yaw;
      rig.setOpened(false);
      this.group.add(rig.group);

      if (colliders) {
        colliders.registerBox({
          id: `${spec.id}_col`,
          minX: spec.x - 0.95,
          maxX: spec.x + 0.95,
          minY: gy - 0.3,
          maxY: gy + 1.35,
          minZ: spec.z - 0.78,
          maxZ: spec.z + 0.78,
          tag: 'chest',
        });
      }

      this.chests.push({
        id: spec.id,
        labelAz: spec.labelAz,
        hat: spec.hat,
        pos: new THREE.Vector3(spec.x, gy + 0.75, spec.z),
        opened: false,
        rig,
      });
    }

    scene.add(this.group);
  }

  public getTongueCandidates(tongueMaxRange: number): TongueCandidate[] {
    const out: TongueCandidate[] = [];
    for (const fly of this.flies) {
      if (fly.collected) continue;
      out.push({
        id: `fly:${fly.id}`,
        kind: 'bug',
        position: { x: fly.pos.x, y: fly.pos.y, z: fly.pos.z },
        labelAz: 'Qızıl Milçək · Tut',
        active: true,
        range: Math.min(tongueMaxRange, 18.0),
      });
    }
    for (const ch of this.chests) {
      if (ch.opened) continue;
      out.push({
        id: `chest:${ch.id}`,
        kind: 'chest',
        position: { x: ch.pos.x, y: ch.pos.y + 0.25, z: ch.pos.z },
        labelAz: `${ch.labelAz} · Aç (E)`,
        active: true,
        range: 6.2,
      });
    }
    return out;
  }

  public findNearestUnopenedChest(playerPos: Vec3Like, maxDist = 4.4): string | null {
    let best: string | null = null;
    let bestD = maxDist;
    for (const ch of this.chests) {
      if (ch.opened) continue;
      const d = Math.hypot(ch.pos.x - playerPos.x, ch.pos.z - playerPos.z);
      if (d <= bestD && Math.abs(ch.pos.y - playerPos.y) < 3.6) {
        bestD = d;
        best = ch.id;
      }
    }
    return best;
  }

  public collectFlyById(rawId: string): { id: string; pos: Vec3Like; count: number; total: number } | null {
    const id = rawId.replace(/^fly:/, '');
    const fly = this.flies.find((f) => f.id === id && !f.collected);
    if (!fly) return null;
    fly.collected = true;
    fly.group.visible = false;
    return {
      id: fly.id,
      pos: { x: fly.pos.x, y: fly.pos.y, z: fly.pos.z },
      count: this.getFlyCount(),
      total: this.flies.length,
    };
  }

  public openChestById(rawId: string): {
    id: string;
    labelAz: string;
    hat: Exclude<CosmeticHatId, 'none'>;
    pos: Vec3Like;
  } | null {
    const id = rawId.replace(/^chest:/, '');
    const ch = this.chests.find((c) => c.id === id && !c.opened);
    if (!ch) return null;
    ch.opened = true;
    ch.rig.setOpened(true);
    this.unlockedHats.add(ch.hat);
    return {
      id: ch.id,
      labelAz: ch.labelAz,
      hat: ch.hat,
      pos: { x: ch.pos.x, y: ch.pos.y, z: ch.pos.z },
    };
  }

  public getFlyCount(): number {
    let n = 0;
    for (const f of this.flies) if (f.collected) n++;
    return n;
  }

  public getTotalFlies(): number {
    return this.flies.length;
  }

  public getCollectedFlyIds(): string[] {
    return this.flies.filter((f) => f.collected).map((f) => f.id);
  }

  public getChestCount(): number {
    let n = 0;
    for (const c of this.chests) if (c.opened) n++;
    return n;
  }

  public getTotalChests(): number {
    return this.chests.length;
  }

  public getOpenedChestIds(): string[] {
    return this.chests.filter((c) => c.opened).map((c) => c.id);
  }

  public getUnlockedHats(): CosmeticHatId[] {
    return Array.from(this.unlockedHats);
  }

  public update(
    dt: number,
    elapsed: number,
    playerPos: Vec3Like,
    onFlyCollected: (info: { id: string; pos: Vec3Like; count: number; total: number }) => void,
    onProximitySparkle: (pos: Vec3Like, shouldChime: boolean) => void,
  ): void {
    let nearestDist = Infinity;
    let nearestPos: Vec3Like | null = null;

    for (const fly of this.flies) {
      if (fly.collected) continue;
      const bob = Math.sin(elapsed * 3.4 + fly.phase) * 0.24;
      fly.pos.y = fly.baseY + bob;
      fly.group.position.y = fly.pos.y;
      fly.group.rotation.y = elapsed * 1.65 + fly.phase;
      const flap = Math.sin(elapsed * 30 + fly.phase) * 0.55;
      fly.wingL.rotation.z = 0.25 + flap;
      fly.wingR.rotation.z = -0.25 - flap;
      const pulse = 0.92 + Math.sin(elapsed * 4.2 + fly.phase) * 0.2;
      fly.halo.scale.setScalar(pulse);

      const d = Math.hypot(
        fly.pos.x - playerPos.x,
        fly.pos.y - (playerPos.y + 1.1),
        fly.pos.z - playerPos.z,
      );
      if (d < 1.85) {
        const res = this.collectFlyById(fly.id);
        if (res) onFlyCollected(res);
      } else if (d < 10.0 && d < nearestDist) {
        nearestDist = d;
        nearestPos = fly.pos;
      }
    }

    // Keep chest lid animations ticking smoothly
    for (const ch of this.chests) {
      if (ch.opened) {
        ch.rig.setOpened(true, dt);
      }
    }

    // Subtle proximity sparkle & periodic chime when within 10m of a Golden Fly
    if (nearestPos) {
      this.proximityChimeTimer -= dt;
      if (this.proximityChimeTimer <= 0) {
        this.proximityChimeTimer = Math.max(0.9, nearestDist * 0.22);
        onProximitySparkle(nearestPos, nearestDist < 8.5);
      }
    } else {
      this.proximityChimeTimer = 0.25;
    }
  }

  public restoreState(
    collectedFlyIds?: readonly string[],
    openedChestIds?: readonly string[],
    unlockedHats?: readonly CosmeticHatId[],
  ): void {
    const fSet = new Set(collectedFlyIds ?? []);
    for (const f of this.flies) {
      if (fSet.has(f.id)) {
        f.collected = true;
        f.group.visible = false;
      }
    }
    const cSet = new Set(openedChestIds ?? []);
    for (const ch of this.chests) {
      if (cSet.has(ch.id)) {
        ch.opened = true;
        ch.rig.setOpened(true);
        this.unlockedHats.add(ch.hat);
      }
    }
    for (const h of unlockedHats ?? []) {
      if (h !== 'none') this.unlockedHats.add(h);
    }
  }

  public reset(): void {
    for (const f of this.flies) {
      f.collected = false;
      f.group.visible = true;
    }
    for (const ch of this.chests) {
      ch.opened = false;
      ch.rig.setOpened(false);
    }
    this.unlockedHats.clear();
    this.proximityChimeTimer = 0;
  }

  public dispose(): void {
    this.group.parent?.remove(this.group);
  }
}
