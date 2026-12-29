import { detectZoneFromCoords } from './terrain';
import type {
  CrystalPuzzleResult,
  DamageResult,
  ScaleLiftState,
  SpringState,
  TongueCandidate,
  Vec3Like,
  ZoneId,
} from './types';

export const MAX_HEARTS = 3;
export const TOTAL_BUGS = 15;
export const NORMAL_HEIGHT = 2.55;
export const SQUASH_HEIGHT = 1.15;
export const LAVA_COOL_DURATION = 14;
export const DEFAULT_TONGUE_RANGE = 13.5;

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
