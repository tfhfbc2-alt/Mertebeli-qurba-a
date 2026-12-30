import {
  ACHIEVEMENTS,
  MAX_HEARTS,
  ZONE_NAMES_AZ,
  countLitLanterns,
  parseCameraSensitivity,
  parseGraphicsQuality,
} from './rules';
import { VISTA_LOOKOUTS } from './terrain';
import type {
  AchievementId,
  CameraSensitivity,
  GraphicsQuality,
  HudHatId,
  SavedPuzzleFlags,
  SavedRunState,
  SavedRunSummary,
  ZoneId,
} from './types';

export const SAVE_STORAGE_KEY = 'frogs_autosave_v1';
export const GRAPHICS_QUALITY_STORAGE_KEY = 'frogs_graphics_quality_v1';
export const CAMERA_SENSITIVITY_STORAGE_KEY = 'frogs_cam_sensitivity_v1';

const VALID_VISTA_IDS = new Set<string>(VISTA_LOOKOUTS.map((v) => v.id));
const VALID_ACHIEVEMENT_IDS = new Set<string>(ACHIEVEMENTS.map((a) => a.id));
const VALID_HAT_IDS = new Set<string>(['none', 'leaf', 'mushroom', 'crown', 'glasses']);

const CHECKPOINT_TO_ZONE: Record<string, ZoneId> = {
  cp_hub: 'hub',
  cp_ch1: 'chapter1',
  cp_ch2: 'chapter2',
  cp_ch3: 'chapter3',
  cp_ch4: 'chapter4',
};

export function checkpointIdToZone(checkpointId: string): ZoneId {
  return CHECKPOINT_TO_ZONE[checkpointId] ?? 'hub';
}

export function hasMeaningfulProgress(save: SavedRunState): boolean {
  return (
    save.checkpointId !== 'cp_hub' ||
    save.lanternsLit[0] ||
    save.lanternsLit[1] ||
    save.lanternsLit[2] ||
    save.finalBeaconLit ||
    save.collectedBugIds.length > 0 ||
    (save.collectedFlyIds?.length ?? 0) > 0 ||
    (save.openedChestIds?.length ?? 0) > 0 ||
    (save.completedQuestIds?.length ?? 0) > 0 ||
    (save.discoveredVistaIds?.length ?? 0) > 0 ||
    (save.unlockedAchievements?.length ?? 0) > 0 ||
    save.puzzles.ch1BridgeDropped ||
    save.puzzles.ch2BridgeDropped ||
    save.puzzles.ch3DoorOpen ||
    save.puzzles.ch4SealOpen
  );
}

export function parseSavedRun(raw: string | null | undefined): SavedRunState | null {
  if (!raw || typeof raw !== 'string') return null;
  try {
    const data = JSON.parse(raw) as Record<string, unknown>;
    if (!data || typeof data !== 'object' || data.version !== 1) return null;

    const checkpointId =
      typeof data.checkpointId === 'string' && data.checkpointId in CHECKPOINT_TO_ZONE
        ? data.checkpointId
        : 'cp_hub';

    const rawLanterns = Array.isArray(data.lanternsLit) ? data.lanternsLit : [];
    const lanternsLit: [boolean, boolean, boolean] = [
      Boolean(rawLanterns[0]),
      Boolean(rawLanterns[1]),
      Boolean(rawLanterns[2]),
    ];

    const parseIdArray = (val: unknown): string[] => {
      if (!Array.isArray(val)) return [];
      const set = new Set<string>();
      for (const item of val) {
        if (typeof item === 'string' && item.length > 0 && item.length <= 48) {
          set.add(item);
        }
      }
      return Array.from(set);
    };

    const bugSet = parseIdArray(data.collectedBugIds);
    const collectedFlyIds = parseIdArray(data.collectedFlyIds);
    const openedChestIds = parseIdArray(data.openedChestIds);
    const completedQuestIds = parseIdArray(data.completedQuestIds);
    const unlockedHats = parseIdArray(data.unlockedHats).filter(
      (h): h is HudHatId => h !== 'none' && VALID_HAT_IDS.has(h),
    );
    const activeHat: HudHatId =
      typeof data.activeHat === 'string' && VALID_HAT_IDS.has(data.activeHat)
        ? (data.activeHat as HudHatId)
        : 'none';

    const rawVistas = Array.isArray(data.discoveredVistaIds) ? data.discoveredVistaIds : [];
    const vistaSet = new Set<string>();
    for (const item of rawVistas) {
      if (typeof item === 'string' && VALID_VISTA_IDS.has(item)) {
        vistaSet.add(item);
      }
    }

    const rawAch = Array.isArray(data.unlockedAchievements) ? data.unlockedAchievements : [];
    const achSet = new Set<AchievementId>();
    for (const item of rawAch) {
      if (typeof item === 'string' && VALID_ACHIEVEMENT_IDS.has(item)) {
        achSet.add(item as AchievementId);
      }
    }

    const rawPuzzles = (data.puzzles && typeof data.puzzles === 'object'
      ? data.puzzles
      : {}) as Record<string, unknown>;
    const puzzles: SavedPuzzleFlags = {
      ch1BridgeDropped: Boolean(rawPuzzles.ch1BridgeDropped) || lanternsLit[0],
      ch2BridgeDropped: Boolean(rawPuzzles.ch2BridgeDropped) || lanternsLit[1],
      ch3DoorOpen: Boolean(rawPuzzles.ch3DoorOpen) || lanternsLit[2],
      ch4SealOpen:
        Boolean(rawPuzzles.ch4SealOpen) || (lanternsLit[0] && lanternsLit[1] && lanternsLit[2]),
    };

    const rawHearts = typeof data.hearts === 'number' && Number.isFinite(data.hearts) ? data.hearts : MAX_HEARTS;
    const hearts = Math.max(1, Math.min(MAX_HEARTS, Math.round(rawHearts)));

    const rawElapsed =
      typeof data.elapsedPlaySec === 'number' && Number.isFinite(data.elapsedPlaySec)
        ? Math.max(0, data.elapsedPlaySec)
        : 0;

    const savedAt =
      typeof data.savedAt === 'number' && Number.isFinite(data.savedAt) ? data.savedAt : Date.now();

    const parsed: SavedRunState = {
      version: 1,
      checkpointId,
      lanternsLit,
      finalBeaconLit: Boolean(data.finalBeaconLit),
      collectedBugIds: bugSet,
      collectedFlyIds,
      openedChestIds,
      unlockedHats,
      activeHat,
      completedQuestIds,
      discoveredVistaIds: Array.from(vistaSet),
      unlockedAchievements: Array.from(achSet),
      puzzles,
      hearts,
      elapsedPlaySec: rawElapsed,
      freeExplore: Boolean(data.freeExplore),
      savedAt,
    };

    return hasMeaningfulProgress(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export function serializeSavedRun(save: SavedRunState): string {
  return JSON.stringify(save);
}

export function summarizeSavedRun(save: SavedRunState | null): SavedRunSummary | null {
  if (!save) return null;
  const zone = checkpointIdToZone(save.checkpointId);
  return {
    lanternsLitCount: countLitLanterns(save.lanternsLit),
    bugsCollected: save.collectedBugIds.length,
    vistasDiscovered: save.discoveredVistaIds?.length ?? 0,
    zone,
    zoneNameAz: ZONE_NAMES_AZ[zone],
    elapsedSec: Math.round(save.elapsedPlaySec),
  };
}

export function loadSavedRun(): SavedRunState | null {
  try {
    return parseSavedRun(window.localStorage.getItem(SAVE_STORAGE_KEY));
  } catch {
    return null;
  }
}

export function writeSavedRun(save: SavedRunState): boolean {
  if (!hasMeaningfulProgress(save)) return false;
  try {
    window.localStorage.setItem(SAVE_STORAGE_KEY, serializeSavedRun(save));
    return true;
  } catch {
    return false;
  }
}

export function clearSavedRun(): void {
  try {
    window.localStorage.removeItem(SAVE_STORAGE_KEY);
  } catch {
    // ignore storage errors
  }
}

export function loadGraphicsQuality(fallback: GraphicsQuality = 'high'): GraphicsQuality {
  try {
    const raw = window.localStorage.getItem(GRAPHICS_QUALITY_STORAGE_KEY);
    if (!raw) return fallback;
    return parseGraphicsQuality(raw);
  } catch {
    return fallback;
  }
}

export function writeGraphicsQuality(quality: GraphicsQuality): void {
  try {
    window.localStorage.setItem(GRAPHICS_QUALITY_STORAGE_KEY, quality);
  } catch {
    // ignore storage errors
  }
}

export function loadCameraSensitivity(fallback: CameraSensitivity = 'normal'): CameraSensitivity {
  try {
    const raw = window.localStorage.getItem(CAMERA_SENSITIVITY_STORAGE_KEY);
    if (!raw) return fallback;
    return parseCameraSensitivity(raw);
  } catch {
    return fallback;
  }
}

export function writeCameraSensitivity(sens: CameraSensitivity): void {
  try {
    window.localStorage.setItem(CAMERA_SENSITIVITY_STORAGE_KEY, sens);
  } catch {
    // ignore storage errors
  }
}
