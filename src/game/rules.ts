import { VISTA_LOOKOUTS, detectZoneFromCoords, type VistaLookoutSpec } from './terrain';
import type {
  AchievementId,
  AchievementSpec,
  CameraSensitivity,
  CrystalPuzzleResult,
  DamageResult,
  GolemSealStage,
  GraphicsPresetConfig,
  GraphicsQuality,
  ScaleLiftState,
  SpringState,
  TongueCandidate,
  Vec3Like,
  ZoneId,
} from './types';

export const MAX_HEARTS = 3;
export const TOTAL_BUGS = 15;
export const TOTAL_FLIES = 20;
export const TOTAL_CHESTS = 4;
export const TOTAL_VISTAS = VISTA_LOOKOUTS.length;
export const NORMAL_HEIGHT = 2.55;
export const SQUASH_HEIGHT = 1.15;
export const LAVA_COOL_DURATION = 14;
export const DEFAULT_TONGUE_RANGE = 13.5;
export const GOLEM_UNLOCK_DURATION = 2.4;
export const VISTA_CINEMATIC_DURATION = 3.0;
export const LANTERN_CINEMATIC_DURATION = 1.8;

export const ZONE_NAMES_AZ: Record<ZoneId, string> = {
  hub: 'Mərkəz · Qədim Ağac',
  chapter1: 'Bölüm 1 · Meşə Cığırı',
  chapter2: 'Bölüm 2 · Sallanma Kanyonu',
  chapter3: 'Bölüm 3 · Göbələk Mağarası',
  chapter4: 'Bölüm 4 · Vulkan Zirvəsi',
};

export function stepSpring(
  state: SpringState,
  target: number,
  stiffness: number,
  damping: number,
  dt: number,
): SpringState {
  const clampedDt = Math.min(Math.max(dt, 0), 0.05);
  const force = (target - state.offset) * stiffness - state.velocity * damping;
  const nextVel = state.velocity + force * clampedDt;
  return {
    offset: state.offset + nextVel * clampedDt,
    velocity: nextVel,
  };
}

export function fitsUnderCeiling(isSquashed: boolean, clearance: number): boolean {
  return (isSquashed ? SQUASH_HEIGHT : NORMAL_HEIGHT) <= clearance;
}

export function selectTongueTarget(
  origin: Vec3Like,
  forward: Vec3Like,
  candidates: readonly TongueCandidate[],
): TongueCandidate | null {
  const fwdLen = Math.hypot(forward.x, forward.z) || 1;
  const fx = forward.x / fwdLen;
  const fz = forward.z / fwdLen;

  let best: TongueCandidate | null = null;
  let bestScore = Infinity;

  for (const cand of candidates) {
    if (!cand.active) continue;
    const dx = cand.position.x - origin.x;
    const dy = cand.position.y - origin.y;
    const dz = cand.position.z - origin.z;
    const dist = Math.hypot(dx, dy, dz);
    const maxRange = cand.range ?? DEFAULT_TONGUE_RANGE;
    if (dist > maxRange || dist < 0.35) continue;

    const horizLen = Math.hypot(dx, dz) || 1;
    const dot = (dx / horizLen) * fx + (dz / horizLen) * fz;
    if (dot < -0.25 && dist > 3.6) continue;

    const anglePenalty = (1 - Math.max(-1, Math.min(1, dot))) * 4.5;
    const kindBonus =
      cand.kind === 'grapple'
        ? -1.8
        : cand.kind === 'volcano_plug'
          ? -2.2
          : cand.kind === 'switch'
            ? -1.2
            : cand.kind === 'lantern'
              ? -1.4
              : 0;
    const score = dist + anglePenalty + kindBonus;
    if (score < bestScore) {
      bestScore = score;
      best = cand;
    }
  }

  return best;
}

export function stepScaleLift(state: ScaleLiftState, dt: number): ScaleLiftState {
  const clampedDt = Math.min(Math.max(dt, 0), 0.05);
  const target = state.logOnScale ? 0 : 1;
  const speed = 0.42;
  let next = state.liftProgress;
  if (next < target) {
    next = Math.min(target, next + speed * clampedDt);
  } else if (next > target) {
    next = Math.max(target, next - speed * clampedDt);
  }
  return { ...state, liftProgress: next };
}

export function evaluateCrystalPuzzle(
  angles: readonly [number, number, number],
  crabBlocking: boolean,
): CrystalPuzzleResult {
  const a0 = ((angles[0] % 4) + 4) % 4;
  const a1 = ((angles[1] % 4) + 4) % 4;
  const a2 = ((angles[2] % 4) + 4) % 4;
  const seg1Lit = a0 === 1;
  const seg2Lit = seg1Lit && a1 === 2;
  const blockedByCrab = seg2Lit && crabBlocking;
  const seg3Lit = seg2Lit && !crabBlocking && a2 === 3;
  return {
    seg1Lit,
    seg2Lit,
    seg3Lit,
    blockedByCrab,
    doorUnlocked: seg3Lit,
  };
}

export function tickLavaCoolTimer(timer: number, dt: number): number {
  if (timer <= 0) return 0;
  return Math.max(0, timer - Math.min(Math.max(dt, 0), 0.05));
}

export function isLavaStoneSafe(coolTimer: number): boolean {
  return coolTimer > 0.15;
}

export function applyDamage(hearts: number): DamageResult {
  const next = Math.max(0, hearts - 1);
  return {
    hearts: next,
    defeated: next <= 0,
    shouldRespawnAtCheckpoint: next > 0,
    topFrogHugging: next === 1,
  };
}

export function countLitLanterns(lanterns: readonly [boolean, boolean, boolean]): number {
  return (lanterns[0] ? 1 : 0) + (lanterns[1] ? 1 : 0) + (lanterns[2] ? 1 : 0);
}

export function allThreeLanternsLit(lanterns: readonly [boolean, boolean, boolean]): boolean {
  return lanterns[0] && lanterns[1] && lanterns[2];
}

export function getTortoiseDialogue(
  lanterns: readonly [boolean, boolean, boolean],
  finalBeaconLit: boolean,
  bugsCollected: number,
): string {
  if (finalBeaconLit) {
    return bugsCollected < TOTAL_BUGS
      ? `Qoca Tısbağa: “Ada işıqlandı! Qalan ${TOTAL_BUGS - bugsCollected} parıldayan böcəyi də tap.”`
      : 'Qoca Tısbağa: “Bütün qığılcımlar qayıtdı, meşə yenidən nəfəs alır.”';
  }
  if (!lanterns[0]) {
    return 'Qoca Tısbağa: “Qərbə — Meşə Cığırına get, kötükdən sıxılıb keç və tərəzi liftini endir.”';
  }
  if (!lanterns[1]) {
    return 'Qoca Tısbağa: “Şimal-qərbdə Sallanma Kanyonu gözləyir — budaq halqalarından dillə sallan.”';
  }
  if (!lanterns[2]) {
    return 'Qoca Tısbağa: “Cənub-şərqdəki Göbələk Mağarasında büllur sütunları çevirib işığı qapıya yönəlt.”';
  }
  return 'Qoca Tısbağa: “Qırmızı daş körpü açıldı! Şimala — Vulkan Zirvəsinə qalx və Mayakı oyat.”';
}

export function computeWarmth(
  lanterns: readonly [boolean, boolean, boolean],
  finalBeaconLit: boolean,
): number {
  return finalBeaconLit ? 1 : countLitLanterns(lanterns) * 0.24;
}

export function detectZone(x: number, z: number): ZoneId {
  return detectZoneFromCoords(x, z);
}

export type WaystoneRouteId = 'chapter1' | 'chapter2' | 'chapter3' | 'chapter4';

export function getRouteRuneGlowTarget(
  route: WaystoneRouteId,
  lanternsLit: readonly [boolean, boolean, boolean],
  finalBeaconLit: boolean,
): number {
  if (route === 'chapter1') return lanternsLit[0] ? 1 : 0;
  if (route === 'chapter2') return lanternsLit[1] ? 1 : 0;
  if (route === 'chapter3') return lanternsLit[2] ? 1 : 0;
  if (finalBeaconLit) return 1.25;
  return allThreeLanternsLit(lanternsLit) ? 1 : 0;
}

export function getSurfaceDustColorHex(zone: ZoneId, onPath: boolean): number {
  if (zone === 'chapter4') return 0x8d6e63;
  if (zone === 'chapter3') return 0x62dfd0;
  if (zone === 'chapter2') return 0xc8ebf5;
  if (onPath) return 0xd4be94;
  return 0xb8cf92;
}

export const GRAPHICS_PRESETS: Record<GraphicsQuality, GraphicsPresetConfig> = {
  low: {
    quality: 'low',
    labelAz: 'Aşağı',
    shadowsEnabled: false,
    shadowMapSize: 512,
    bloomEnabled: false,
    grassDensity: 0.35,
    maxDpr: 1.0,
  },
  medium: {
    quality: 'medium',
    labelAz: 'Orta',
    shadowsEnabled: true,
    shadowMapSize: 1024,
    bloomEnabled: true,
    grassDensity: 0.7,
    maxDpr: 1.25,
  },
  high: {
    quality: 'high',
    labelAz: 'Yüksək',
    shadowsEnabled: true,
    shadowMapSize: 2048,
    bloomEnabled: true,
    grassDensity: 1.0,
    maxDpr: 1.5,
  },
};

export function parseGraphicsQuality(raw: unknown): GraphicsQuality {
  if (raw === 'low' || raw === 'medium' || raw === 'high') {
    return raw;
  }
  return 'high';
}

export function getGraphicsPreset(quality: GraphicsQuality): GraphicsPresetConfig {
  return GRAPHICS_PRESETS[quality] ?? GRAPHICS_PRESETS.high;
}

export function findNearbyVista(x: number, z: number, maxDist = 5.4): VistaLookoutSpec | null {
  let best: VistaLookoutSpec | null = null;
  let bestDist = maxDist;
  for (let i = 0; i < VISTA_LOOKOUTS.length; i++) {
    const v = VISTA_LOOKOUTS[i];
    const d = Math.hypot(x - v.x, z - v.z);
    if (d < bestDist) {
      bestDist = d;
      best = v;
    }
  }
  return best;
}

export function getVistaProgressSummary(discoveredIds: readonly string[]): {
  count: number;
  total: number;
  allDiscovered: boolean;
} {
  const valid = new Set(VISTA_LOOKOUTS.map((v) => v.id));
  const seen = new Set<string>();
  for (const id of discoveredIds) {
    if (valid.has(id)) seen.add(id);
  }
  const count = seen.size;
  return {
    count,
    total: TOTAL_VISTAS,
    allDiscovered: count >= TOTAL_VISTAS,
  };
}

export function evaluateGolemSealStage(
  allLanternsLit: boolean,
  playerNearGate: boolean,
  unlockElapsed: number,
  unlockDuration = GOLEM_UNLOCK_DURATION,
): GolemSealStage {
  if (!allLanternsLit) {
    return playerNearGate ? 'warning' : 'sealed';
  }
  if (unlockElapsed < unlockDuration) {
    return 'unlocking';
  }
  return 'open';
}

export function computeSpringArmDistance(
  desiredDist: number,
  minDist: number,
  obstacleHitDist: number | null,
  padding = 0.45,
): number {
  const clampedMin = Math.max(0.8, minDist);
  const clampedDesired = Math.max(clampedMin, desiredDist);
  if (obstacleHitDist === null || !Number.isFinite(obstacleHitDist)) {
    return clampedDesired;
  }
  return Math.max(clampedMin, Math.min(clampedDesired, obstacleHitDist - padding));
}

export function stepSpringArm(currentDist: number, targetDist: number, dt: number): number {
  const clampedDt = Math.min(Math.max(dt, 0), 0.05);
  // Snap inward quickly on occlusion to prevent wall clipping, ease back out smoothly when clear
  const speed = targetDist < currentDist ? 18 : 5.5;
  const alpha = 1 - Math.exp(-speed * clampedDt);
  return currentDist + (targetDist - currentDist) * alpha;
}

export const CAMERA_SENSITIVITY_MULTIPLIERS: Record<CameraSensitivity, number> = {
  slow: 0.68,
  normal: 1.0,
  fast: 1.42,
};

export function parseCameraSensitivity(raw: unknown): CameraSensitivity {
  if (raw === 'slow' || raw === 'normal' || raw === 'fast') {
    return raw;
  }
  return 'normal';
}

export function getCameraSensitivityMultiplier(sens: CameraSensitivity): number {
  return CAMERA_SENSITIVITY_MULTIPLIERS[sens] ?? 1.0;
}

export const ACHIEVEMENTS: ReadonlyArray<AchievementSpec> = [
  {
    id: 'first_lantern',
    titleAz: 'İlk Qığılcım',
    descAz: 'İlk Qədim Daş Fənəri yandır',
  },
  {
    id: 'vista_explorer',
    titleAz: 'Mənzərə Kaşifi',
    descAz: '4/4 Mənzərə nöqtəsini kəşf et',
  },
  {
    id: 'bug_collector',
    titleAz: 'Böcək Kolleksiyaçısı',
    descAz: 'Bütün 15 parıldayan böcəyi topla',
  },
  {
    id: 'volcano_hero',
    titleAz: 'Vulkan Qəhrəmanı',
    descAz: 'Final Mayakını oyat',
  },
];

export function evaluateAchievements(params: {
  lanternsLit: readonly [boolean, boolean, boolean];
  finalBeaconLit: boolean;
  bugsCollected: number;
  vistasDiscovered: number;
  alreadyUnlocked?: readonly AchievementId[];
}): { all: AchievementId[]; newlyUnlocked: AchievementSpec[] } {
  const existing = new Set<AchievementId>(params.alreadyUnlocked ?? []);
  const next = new Set<AchievementId>(existing);

  if (countLitLanterns(params.lanternsLit) >= 1) next.add('first_lantern');
  if (params.vistasDiscovered >= TOTAL_VISTAS) next.add('vista_explorer');
  if (params.bugsCollected >= TOTAL_BUGS) next.add('bug_collector');
  if (params.finalBeaconLit) next.add('volcano_hero');

  const newlyUnlocked: AchievementSpec[] = [];
  for (const spec of ACHIEVEMENTS) {
    if (next.has(spec.id) && !existing.has(spec.id)) {
      newlyUnlocked.push(spec);
    }
  }
  return {
    all: ACHIEVEMENTS.filter((s) => next.has(s.id)).map((s) => s.id),
    newlyUnlocked,
  };
}
