import type * as THREE from 'three';

export type ZoneId = 'hub' | 'chapter1' | 'chapter2' | 'chapter3' | 'chapter4';

export type GamePhase = 'title' | 'playing' | 'paused' | 'defeat' | 'victory';

export interface Vec3Like {
  x: number;
  y: number;
  z: number;
}

export interface SpringState {
  offset: number;
  velocity: number;
}

export type PlatformKind =
  | 'solid'
  | 'ceiling'
  | 'trampoline'
  | 'lift'
  | 'lava_stone'
  | 'steam_updraft'
  | 'water_hazard'
  | 'lava_hazard';

export interface PlatformBox {
  id: string;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
  kind: PlatformKind;
  active: boolean;
  bounceVy?: number;
  coolTimer?: number;
  mesh?: THREE.Object3D;
}

export interface BugCollectible {
  id: string;
  zone: ZoneId;
  position: Vec3Like;
  collected: boolean;
  mesh: THREE.Group | null;
  baseY: number;
  phase: number;
}

export interface CheckpointData {
  id: string;
  zone: ZoneId;
  position: Vec3Like;
  activated: boolean;
  mesh: THREE.Group;
  gemMat: THREE.MeshStandardMaterial;
}

export type TongueTargetKind =
  | 'bug'
  | 'grapple'
  | 'lantern'
  | 'pull_log'
  | 'crystal_pillar'
  | 'switch'
  | 'ember_boulder'
  | 'volcano_plug'
  | 'moth'
  | 'puffer'
  | 'crab'
  | 'snail'
  | 'ember_beetle'
  | 'npc'
  | 'chest';

export type HudHatId = 'none' | 'leaf' | 'mushroom' | 'crown' | 'glasses';

export interface FrogAbilitiesSnapshot {
  longTongue: boolean;
  lilyGlide: boolean;
  heatResist: boolean;
}

export interface TongueCandidate {
  id: string;
  kind: TongueTargetKind;
  position: Vec3Like;
  labelAz: string;
  active: boolean;
  range?: number;
}

export interface ScaleLiftState {
  logOnScale: boolean;
  playerOnScale: boolean;
  playerOnLift: boolean;
  liftProgress: number;
}

export interface CrystalPuzzleResult {
  seg1Lit: boolean;
  seg2Lit: boolean;
  seg3Lit: boolean;
  blockedByCrab: boolean;
  doorUnlocked: boolean;
}

export interface DamageResult {
  hearts: number;
  defeated: boolean;
  shouldRespawnAtCheckpoint: boolean;
  topFrogHugging: boolean;
}

export type GraphicsQuality = 'low' | 'medium' | 'high';

export type CameraSensitivity = 'slow' | 'normal' | 'fast';

export type AchievementId =
  | 'first_lantern'
  | 'vista_explorer'
  | 'bug_collector'
  | 'volcano_hero';

export interface AchievementSpec {
  id: AchievementId;
  titleAz: string;
  descAz: string;
}

export interface GraphicsPresetConfig {
  quality: GraphicsQuality;
  labelAz: string;
  shadowsEnabled: boolean;
  shadowMapSize: number;
  bloomEnabled: boolean;
  grassDensity: number;
  maxDpr: number;
}

export type GolemSealStage = 'sealed' | 'warning' | 'unlocking' | 'open';

export type CinematicKind = 'vista' | 'lantern' | 'golem_unlock';

export interface CinematicState {
  kind: CinematicKind;
  elapsed: number;
  duration: number;
  captionAz: string;
  targetId?: string;
}

export interface SavedPuzzleFlags {
  ch1BridgeDropped: boolean;
  ch2BridgeDropped: boolean;
  ch3DoorOpen: boolean;
  ch4SealOpen: boolean;
}

export interface SavedRunState {
  version: 1;
  checkpointId: string;
  lanternsLit: [boolean, boolean, boolean];
  finalBeaconLit: boolean;
  collectedBugIds: string[];
  collectedFlyIds?: string[];
  openedChestIds?: string[];
  unlockedHats?: HudHatId[];
  activeHat?: HudHatId;
  completedQuestIds?: string[];
  discoveredVistaIds?: string[];
  unlockedAchievements?: AchievementId[];
  puzzles: SavedPuzzleFlags;
  hearts: number;
  elapsedPlaySec: number;
  freeExplore: boolean;
  savedAt: number;
}

export interface SavedRunSummary {
  lanternsLitCount: number;
  bugsCollected: number;
  vistasDiscovered: number;
  zone: ZoneId;
  zoneNameAz: string;
  elapsedSec: number;
}

export interface HudSnapshot {
  phase: GamePhase;
  hearts: number;
  maxHearts: number;
  lanternsLit: [boolean, boolean, boolean];
  finalBeaconLit: boolean;
  bugsCollected: number;
  totalBugs: number;
  bestBugs: number;
  fliesCollected: number;
  totalFlies: number;
  chestsOpened: number;
  totalChests: number;
  vistasDiscovered: number;
  totalVistas: number;
  nearbyVistaId: string | null;
  nearbyVistaLabelAz: string | null;
  nearbyVistaDiscovered: boolean;
  graphicsQuality: GraphicsQuality;
  cameraSensitivity: CameraSensitivity;
  unlockedAchievements: AchievementId[];
  achievementToastAz: string | null;
  cinematicActive: boolean;
  cinematicCaptionAz: string | null;
  golemSealStage: GolemSealStage;
  savedRun: SavedRunSummary | null;
  zone: ZoneId;
  zoneNameAz: string;
  activeObjectiveAz: string | null;
  activeQuestLabelAz: string | null;
  raceTimerSec: number | null;
  raceCheckpointsDone: number;
  raceCheckpointsTotal: number;
  abilities: FrogAbilitiesSnapshot;
  activeHat: HudHatId;
  unlockedHats: HudHatId[];
  hintText: string | null;
  targetLabelAz: string | null;
  muted: boolean;
  elapsedSec: number;
  freeExplore: boolean;
  isSquashed: boolean;
  isGliding: boolean;
  isAnchored: boolean;
  lavaCoolRemaining: number;
  waterCoolRemaining: number;
  compassYaw: number;
  objectiveBearing: number | null;
}
