import assert from 'node:assert/strict';
import test from 'node:test';
import {
  LAVA_COOL_DURATION,
  MAX_HEARTS,
  TOTAL_BUGS,
  allThreeLanternsLit,
  applyDamage,
  computeWarmth,
  countLitLanterns,
  detectZone,
  evaluateCrystalPuzzle,
  fitsUnderCeiling,
  getTortoiseDialogue,
  isLavaStoneSafe,
  selectTongueTarget,
  stepScaleLift,
  stepSpring,
  tickLavaCoolTimer,
} from './rules';
import { LANDMARKS, SEA_LEVEL, getPathMask, getTerrainHeight } from './terrain';
import type { TongueCandidate } from './types';

test('stepSpring converges smoothly toward target without NaN or overshoot blowup', () => {
  let state = { offset: 0, velocity: 0 };
  for (let i = 0; i < 120; i++) {
    state = stepSpring(state, 1, 125, 16.5, 1 / 60);
  }
  assert.ok(Math.abs(state.offset - 1) < 0.02, `Expected offset ~1, got ${state.offset}`);
  assert.ok(Math.abs(state.velocity) < 0.05, `Expected settled velocity, got ${state.velocity}`);
});

test('fitsUnderCeiling allows squashed tower under hollow log tunnel and blocks standing tower', () => {
  assert.equal(fitsUnderCeiling(false, 1.58), false);
  assert.equal(fitsUnderCeiling(true, 1.58), true);
  assert.equal(fitsUnderCeiling(false, 2.6), true);
});

test('selectTongueTarget prefers forward grapple/lantern targets within range', () => {
  const candidates: TongueCandidate[] = [
    { id: 'bug_far', kind: 'bug', position: { x: 0, y: 1, z: 20 }, labelAz: 'Böcək', active: true, range: 11.5 },
    { id: 'bug_near', kind: 'bug', position: { x: 0, y: 1, z: 6 }, labelAz: 'Böcək', active: true, range: 11.5 },
    { id: 'ring_near', kind: 'grapple', position: { x: 0.4, y: 2, z: 6.5 }, labelAz: 'Halqa', active: true, range: 15.5 },
    { id: 'behind', kind: 'switch', position: { x: 0, y: 1, z: -6 }, labelAz: 'Açar', active: true },
  ];
  const chosen = selectTongueTarget({ x: 0, y: 1, z: 0 }, { x: 0, y: 0, z: 1 }, candidates);
  assert.equal(chosen?.id, 'ring_near');
});

test('stepScaleLift lowers lift when heavy log is placed on scale and raises when removed', () => {
  let state = { logOnScale: true, playerOnScale: false, playerOnLift: false, liftProgress: 1 };
  for (let i = 0; i < 60; i++) {
    state = stepScaleLift(state, 0.05);
  }
  assert.equal(state.liftProgress, 0);

  state = { ...state, logOnScale: false };
  for (let i = 0; i < 60; i++) {
    state = stepScaleLift(state, 0.05);
  }
  assert.equal(state.liftProgress, 1);
});

test('evaluateCrystalPuzzle enforces pillar sequence and crystal crab blocking', () => {
  assert.deepEqual(evaluateCrystalPuzzle([0, 1, 1], true), {
    seg1Lit: false,
    seg2Lit: false,
    seg3Lit: false,
    blockedByCrab: false,
    doorUnlocked: false,
  });

  assert.deepEqual(evaluateCrystalPuzzle([1, 2, 3], true), {
    seg1Lit: true,
    seg2Lit: true,
    seg3Lit: false,
    blockedByCrab: true,
    doorUnlocked: false,
  });

  assert.deepEqual(evaluateCrystalPuzzle([1, 2, 3], false), {
    seg1Lit: true,
    seg2Lit: true,
    seg3Lit: true,
    blockedByCrab: false,
    doorUnlocked: true,
  });
});

test('lava cooling timer counts down cleanly and marks stone unsafe below 0.15s', () => {
  let timer = LAVA_COOL_DURATION;
  assert.equal(isLavaStoneSafe(timer), true);
  for (let i = 0; i < 280; i++) {
    timer = tickLavaCoolTimer(timer, 0.05);
  }
  assert.equal(timer, 0);
  assert.equal(isLavaStoneSafe(timer), false);
});

test('applyDamage transitions through hug state at 1 heart and defeat at 0 hearts', () => {
  const afterFirst = applyDamage(MAX_HEARTS);
  assert.equal(afterFirst.hearts, 2);
  assert.equal(afterFirst.defeated, false);
  assert.equal(afterFirst.topFrogHugging, false);

  const afterSecond = applyDamage(afterFirst.hearts);
  assert.equal(afterSecond.hearts, 1);
  assert.equal(afterSecond.topFrogHugging, true);
  assert.equal(afterSecond.shouldRespawnAtCheckpoint, true);

  const afterThird = applyDamage(afterSecond.hearts);
  assert.equal(afterThird.hearts, 0);
  assert.equal(afterThird.defeated, true);
  assert.equal(afterThird.shouldRespawnAtCheckpoint, false);
});

test('lantern progress, warmth, and wise tortoise dialogue advance across all chapters', () => {
  assert.equal(countLitLanterns([false, false, false]), 0);
  assert.equal(allThreeLanternsLit([true, true, false]), false);
  assert.equal(allThreeLanternsLit([true, true, true]), true);
  assert.equal(computeWarmth([true, true, false], false), 0.48);
  assert.equal(computeWarmth([true, true, true], true), 1);

  assert.match(getTortoiseDialogue([false, false, false], false, 0), /Meşə Cığırına/);
  assert.match(getTortoiseDialogue([true, false, false], false, 2), /Sallanma Kanyonu/);
  assert.match(getTortoiseDialogue([true, true, false], false, 5), /Göbələk Mağarasında/);
  assert.match(getTortoiseDialogue([true, true, true], false, 10), /Vulkan Zirvəsinə/);
  assert.match(getTortoiseDialogue([true, true, true], true, 12), /3 parıldayan böcəyi/);
  assert.match(getTortoiseDialogue([true, true, true], true, TOTAL_BUGS), /nəfəs alır/);
});

test('terrain heightmap, path mask, and landmark zones are well-grounded and consistent', () => {
  assert.ok(LANDMARKS.hub.spawn.y > SEA_LEVEL + 4, 'Hub spawn should sit high above sea level');
  assert.ok(LANDMARKS.chapter4.finalBeacon.y > 55, 'Volcano final beacon should sit on expanded mountain summit');
  assert.ok(getTerrainHeight(220, 0) < SEA_LEVEL, 'Far sea coordinates should be submerged');
  assert.ok(getPathMask(0, 74) > 0.5, 'North road from hub should have active path mask');

  assert.equal(detectZone(LANDMARKS.hub.spawn.x, LANDMARKS.hub.spawn.z), 'hub');
  assert.equal(detectZone(LANDMARKS.chapter1.lantern1.x, LANDMARKS.chapter1.lantern1.z), 'chapter1');
  assert.equal(detectZone(LANDMARKS.chapter2.lantern2.x, LANDMARKS.chapter2.lantern2.z), 'chapter2');
  assert.equal(detectZone(LANDMARKS.chapter3.caveCenter.x, LANDMARKS.chapter3.caveCenter.z), 'chapter3');
  assert.equal(detectZone(LANDMARKS.chapter4.finalBeacon.x, LANDMARKS.chapter4.finalBeacon.z), 'chapter4');
});

test('route rune waystones glow per chapter lantern and illuminate volcano route when all 3 are lit', async () => {
  const { getRouteRuneGlowTarget, getSurfaceDustColorHex } = await import('./rules');
  assert.equal(getRouteRuneGlowTarget('chapter1', [false, false, false], false), 0);
  assert.equal(getRouteRuneGlowTarget('chapter1', [true, false, false], false), 1);
  assert.equal(getRouteRuneGlowTarget('chapter2', [true, false, false], false), 0);
  assert.equal(getRouteRuneGlowTarget('chapter2', [true, true, false], false), 1);
  assert.equal(getRouteRuneGlowTarget('chapter3', [true, true, true], false), 1);
  assert.equal(getRouteRuneGlowTarget('chapter4', [true, true, false], false), 0);
  assert.equal(getRouteRuneGlowTarget('chapter4', [true, true, true], false), 1);
  assert.equal(getRouteRuneGlowTarget('chapter4', [true, true, true], true), 1.25);

  assert.equal(getSurfaceDustColorHex('hub', true), 0xd4be94);
  assert.equal(getSurfaceDustColorHex('hub', false), 0xb8cf92);
  assert.equal(getSurfaceDustColorHex('chapter3', false), 0x62dfd0);
  assert.equal(getSurfaceDustColorHex('chapter4', true), 0x8d6e63);
});

test('saveState serializes, validates, summarizes, and safely rejects empty or corrupt payloads', async () => {
  const { parseSavedRun, serializeSavedRun, summarizeSavedRun } = await import('./saveState');

  assert.equal(parseSavedRun(null), null);
  assert.equal(parseSavedRun('{bad json'), null);
  assert.equal(parseSavedRun(JSON.stringify({ version: 99, checkpointId: 'cp_ch1' })), null);

  // Zero-progress hub save should not trigger Continue button
  const emptySave = {
    version: 1 as const,
    checkpointId: 'cp_hub',
    lanternsLit: [false, false, false] as [boolean, boolean, boolean],
    finalBeaconLit: false,
    collectedBugIds: [],
    puzzles: { ch1BridgeDropped: false, ch2BridgeDropped: false, ch3DoorOpen: false, ch4SealOpen: false },
    hearts: 3,
    elapsedPlaySec: 12,
    freeExplore: false,
    savedAt: 1000,
  };
  assert.equal(parseSavedRun(serializeSavedRun(emptySave)), null);

  // Valid mid-run save restores cleanly with clamped hearts and deduplicated bugs
  const validRaw = JSON.stringify({
    version: 1,
    checkpointId: 'cp_ch2',
    lanternsLit: [true, false, false],
    finalBeaconLit: false,
    collectedBugIds: ['hub_b1', 'ch1_b1', 'hub_b1'],
    puzzles: { ch1BridgeDropped: false, ch2BridgeDropped: true, ch3DoorOpen: false, ch4SealOpen: false },
    hearts: 0,
    elapsedPlaySec: 142.4,
    freeExplore: false,
    savedAt: 2000,
  });
  const restored = parseSavedRun(validRaw);
  assert.ok(restored);
  assert.equal(restored.checkpointId, 'cp_ch2');
  assert.equal(restored.hearts, 1);
  assert.deepEqual(restored.collectedBugIds, ['hub_b1', 'ch1_b1']);
  assert.equal(restored.puzzles.ch1BridgeDropped, true);
  assert.equal(restored.puzzles.ch2BridgeDropped, true);

  const summary = summarizeSavedRun(restored);
  assert.deepEqual(summary, {
    lanternsLitCount: 1,
    bugsCollected: 2,
    vistasDiscovered: 0,
    zone: 'chapter2',
    zoneNameAz: 'Bölüm 2 · Sallanma Kanyonu',
    elapsedSec: 142,
  });

  // Vista-only progress should count as meaningful and deduplicate/filter invalid vista IDs
  const vistaSaveRaw = JSON.stringify({
    version: 1,
    checkpointId: 'cp_hub',
    lanternsLit: [false, false, false],
    finalBeaconLit: false,
    collectedBugIds: [],
    discoveredVistaIds: ['vista_west_forest', 'vista_west_forest', 'invalid_vista_id', 'vista_volcano_gate'],
    puzzles: { ch1BridgeDropped: false, ch2BridgeDropped: false, ch3DoorOpen: false, ch4SealOpen: false },
    hearts: 3,
    elapsedPlaySec: 45,
    freeExplore: false,
    savedAt: 3000,
  });
  const vistaRestored = parseSavedRun(vistaSaveRaw);
  assert.ok(vistaRestored);
  assert.deepEqual(vistaRestored.discoveredVistaIds, ['vista_west_forest', 'vista_volcano_gate']);
  assert.equal(summarizeSavedRun(vistaRestored)?.vistasDiscovered, 2);
});

test('map spatial integrity: smooth mushroom valley, flat tunnel, open Ch3 doorway, level Ch4 terraces, and keep-outs', async () => {
  const {
    CHECKPOINT_COORDS,
    SIGNPOST_COORDS,
    VISTA_LOOKOUTS,
    getTerrainHeight,
    isInObstacleKeepOut,
  } = await import('./terrain');

  // 1. Chapter 1 Hollow Log Tunnel (-92..-104, z=38) must sit on a flat clearing
  const tunnelHeights = [-92, -95, -98, -101, -104].map((x) => getTerrainHeight(x, 38));
  const tunnelSpan = Math.max(...tunnelHeights) - Math.min(...tunnelHeights);
  assert.ok(tunnelSpan < 0.35, `Expected flat tunnel terrace, got span ${tunnelSpan.toFixed(2)}m`);

  // 2. Chapter 1 Terraced Mushroom Valley (-109, 28) must have a flat floor and gentle non-spiky rim slope
  const valleyCenterY = getTerrainHeight(-109, 28);
  assert.ok(valleyCenterY > 2.8 && valleyCenterY < 4.2, `Unexpected valley floor y=${valleyCenterY}`);
  for (let r = 0; r <= 15; r += 1.5) {
    const hA = getTerrainHeight(-109 + r, 28);
    const hB = getTerrainHeight(-109 + r + 1.5, 28);
    const slope = Math.abs(hB - hA) / 1.5;
    assert.ok(slope < 0.6, `Spiky valley slope detected at r=${r}: ${slope.toFixed(2)}`);
  }

  // 3. Chapter 3 West cave entrance corridor (88, 72) -> (108, 68) must be 100% open (no 11m rim blocker!)
  for (let step = 0; step <= 10; step++) {
    const t = step / 10;
    const x = 88 + (108 - 88) * t;
    const z = 72 + (68 - 72) * t;
    const y = getTerrainHeight(x, z);
    assert.ok(y < 8.0 && y > 5.0, `Chapter 3 cave doorway blocked at (${x.toFixed(1)}, ${z.toFixed(1)}): y=${y.toFixed(2)}`);
  }

  // 4. Chapter 4 lava stone terraces (z = 35.5, 25.5, 15.5) must be level across their footprint
  for (const tz of [35.5, 25.5, 15.5]) {
    const samples = [
      getTerrainHeight(-3, tz - 2),
      getTerrainHeight(0, tz),
      getTerrainHeight(3, tz + 2),
      getTerrainHeight(-3, tz + 2),
      getTerrainHeight(3, tz - 2),
    ];
    const span = Math.max(...samples) - Math.min(...samples);
    assert.ok(span < 0.9, `Volcano lava terrace at z=${tz} is uneven: span=${span.toFixed(2)}m`);
  }

  // 5. All checkpoints, signposts, vista lookouts, tunnel, mushroom valley, and cave doorway must be protected in keep-out registry
  for (const cp of CHECKPOINT_COORDS) {
    assert.equal(isInObstacleKeepOut(cp.x, cp.z), true, `Checkpoint ${cp.id} not protected by keep-out`);
  }
  for (const sp of SIGNPOST_COORDS) {
    assert.equal(isInObstacleKeepOut(sp.x, sp.z), true, `Signpost ${sp.id} not protected by keep-out`);
  }
  for (const vista of VISTA_LOOKOUTS) {
    assert.equal(isInObstacleKeepOut(vista.x, vista.z), true, `Vista lookout ${vista.id} not protected by keep-out`);
  }
  assert.equal(isInObstacleKeepOut(-98, 38), true);
  assert.equal(isInObstacleKeepOut(-109, 28), true);
  assert.equal(isInObstacleKeepOut(94, 71), true);
  assert.equal(isInObstacleKeepOut(0, 35.5), true);
});

test('procedural tileable noise wraps seamlessly and biome weather stays dry in cave/volcano', async () => {
  const { computeBiomeRainIntensity, tileableFbm } = await import('./shaders');

  // Tileable fBm must be deterministic, bounded in [0, 1], and seamless at u=0 / u=1 and v=0 / v=1
  const n00 = tileableFbm(0, 0, 6, 4, 17);
  const n10 = tileableFbm(1, 0, 6, 4, 17);
  const n01 = tileableFbm(0, 1, 6, 4, 17);
  assert.ok(n00 >= 0 && n00 <= 1, `Expected fBm in [0,1], got ${n00}`);
  assert.ok(Math.abs(n00 - n10) < 1e-6, `Noise seam mismatch on U: ${n00} vs ${n10}`);
  assert.ok(Math.abs(n00 - n01) < 1e-6, `Noise seam mismatch on V: ${n00} vs ${n01}`);

  // Biome rain: dry indoors (Chapter 3 cave) and on hot volcano (Chapter 4), misty drizzle in Chapter 2 canyon
  assert.equal(computeBiomeRainIntensity('chapter3', 30), 0);
  assert.equal(computeBiomeRainIntensity('chapter4', 30), 0);
  assert.ok(computeBiomeRainIntensity('chapter2', 30) > 0.6);
  const hubShower = computeBiomeRainIntensity('hub', 32);
  assert.ok(hubShower >= 0 && hubShower <= 0.6);
});

test('graphics quality presets scale shadows, bloom, grass density, and DPR cleanly', async () => {
  const { getGraphicsPreset, parseGraphicsQuality } = await import('./rules');

  assert.equal(parseGraphicsQuality('low'), 'low');
  assert.equal(parseGraphicsQuality('medium'), 'medium');
  assert.equal(parseGraphicsQuality('high'), 'high');
  assert.equal(parseGraphicsQuality('ultra'), 'high');
  assert.equal(parseGraphicsQuality(null), 'high');

  const low = getGraphicsPreset('low');
  const med = getGraphicsPreset('medium');
  const high = getGraphicsPreset('high');

  assert.equal(low.labelAz, 'Aşağı');
  assert.equal(med.labelAz, 'Orta');
  assert.equal(high.labelAz, 'Yüksək');
  assert.equal(low.shadowsEnabled, false);
  assert.equal(low.bloomEnabled, false);
  assert.ok(low.grassDensity < med.grassDensity && med.grassDensity < high.grassDensity);
  assert.ok(low.shadowMapSize < med.shadowMapSize && med.shadowMapSize < high.shadowMapSize);
  assert.ok(low.maxDpr <= med.maxDpr && med.maxDpr <= high.maxDpr);
});

test('scenic vista proximity detection and 4/4 collection progress track valid lookouts', async () => {
  const { TOTAL_VISTAS, findNearbyVista, getVistaProgressSummary } = await import('./rules');
  const { VISTA_LOOKOUTS } = await import('./terrain');

  assert.equal(TOTAL_VISTAS, 4);
  const first = VISTA_LOOKOUTS[0];
  assert.equal(findNearbyVista(first.x + 1.2, first.z - 0.8)?.id, first.id);
  assert.equal(findNearbyVista(0, 110), null);

  assert.deepEqual(getVistaProgressSummary([]), { count: 0, total: 4, allDiscovered: false });
  assert.deepEqual(getVistaProgressSummary([first.id, first.id, 'bogus']), {
    count: 1,
    total: 4,
    allDiscovered: false,
  });
  assert.deepEqual(
    getVistaProgressSummary(VISTA_LOOKOUTS.map((v) => v.id)),
    { count: 4, total: 4, allDiscovered: true },
  );
});

test('padlock lava golem seal stage transitions through sealed, warning, unlocking, and open', async () => {
  const { GOLEM_UNLOCK_DURATION, evaluateGolemSealStage } = await import('./rules');

  assert.equal(evaluateGolemSealStage(false, false, 0), 'sealed');
  assert.equal(evaluateGolemSealStage(false, true, 0), 'warning');
  assert.equal(evaluateGolemSealStage(true, true, 0), 'unlocking');
  assert.equal(evaluateGolemSealStage(true, true, GOLEM_UNLOCK_DURATION * 0.5), 'unlocking');
  assert.equal(evaluateGolemSealStage(true, false, GOLEM_UNLOCK_DURATION), 'open');
});

test('spring-arm camera distance clamps cleanly against obstacles and pulls in faster than easing out', async () => {
  const { computeSpringArmDistance, stepSpringArm } = await import('./rules');

  assert.equal(computeSpringArmDistance(5.5, 1.85, null), 5.5);
  assert.equal(computeSpringArmDistance(5.5, 1.85, 3.6, 0.45), 3.15);
  assert.equal(computeSpringArmDistance(5.5, 1.85, 1.2, 0.45), 1.85);

  const pullIn = stepSpringArm(5.5, 2.5, 0.05);
  const easeOut = stepSpringArm(2.5, 5.5, 0.05);
  const pullInDelta = 5.5 - pullIn;
  const easeOutDelta = easeOut - 2.5;
  assert.ok(pullInDelta > easeOutDelta * 2, `Expected fast pull-in (${pullInDelta}) vs gentle ease-out (${easeOutDelta})`);
});

test('camera sensitivity parses safely and scales slow < normal < fast', async () => {
  const { getCameraSensitivityMultiplier, parseCameraSensitivity } = await import('./rules');

  assert.equal(parseCameraSensitivity('slow'), 'slow');
  assert.equal(parseCameraSensitivity('normal'), 'normal');
  assert.equal(parseCameraSensitivity('fast'), 'fast');
  assert.equal(parseCameraSensitivity('invalid'), 'normal');
  assert.equal(parseCameraSensitivity(null), 'normal');

  const slow = getCameraSensitivityMultiplier('slow');
  const normal = getCameraSensitivityMultiplier('normal');
  const fast = getCameraSensitivityMultiplier('fast');
  assert.ok(slow < normal && normal < fast, `Expected slow (${slow}) < normal (${normal}) < fast (${fast})`);
});

test('achievements unlock incrementally without duplicates and persist cleanly in saveState', async () => {
  const { ACHIEVEMENTS, evaluateAchievements } = await import('./rules');
  const { parseSavedRun } = await import('./saveState');

  assert.equal(ACHIEVEMENTS.length, 4);

  const step1 = evaluateAchievements({
    lanternsLit: [true, false, false],
    vistasDiscovered: 1,
    bugsCollected: 3,
    finalBeaconLit: false,
    alreadyUnlocked: [],
  });
  assert.deepEqual(
    step1.newlyUnlocked.map((a) => a.id),
    ['first_lantern'],
  );
  assert.equal(step1.newlyUnlocked[0].titleAz, 'İlk Qığılcım');
  assert.deepEqual(step1.all, ['first_lantern']);

  // Re-evaluating same state must not emit duplicate newlyUnlocked
  const step1Repeat = evaluateAchievements({
    lanternsLit: [true, false, false],
    vistasDiscovered: 1,
    bugsCollected: 3,
    finalBeaconLit: false,
    alreadyUnlocked: step1.all,
  });
  assert.deepEqual(step1Repeat.newlyUnlocked, []);

  // Unlock remaining 3 medals
  const step2 = evaluateAchievements({
    lanternsLit: [true, true, true],
    vistasDiscovered: 4,
    bugsCollected: TOTAL_BUGS,
    finalBeaconLit: true,
    alreadyUnlocked: step1.all,
  });
  assert.deepEqual(
    step2.newlyUnlocked.map((a) => a.id),
    ['vista_explorer', 'bug_collector', 'volcano_hero'],
  );
  assert.equal(step2.all.length, 4);

  // saveState deduplicates and filters unknown achievement IDs
  const restored = parseSavedRun(
    JSON.stringify({
      version: 1,
      checkpointId: 'cp_ch1',
      lanternsLit: [true, false, false],
      finalBeaconLit: false,
      collectedBugIds: [],
      unlockedAchievements: ['first_lantern', 'first_lantern', 'bogus_medal'],
      puzzles: { ch1BridgeDropped: true, ch2BridgeDropped: false, ch3DoorOpen: false, ch4SealOpen: false },
      hearts: 3,
      elapsedPlaySec: 60,
      freeExplore: false,
      savedAt: 5000,
    }),
  );
  assert.ok(restored);
  assert.deepEqual(restored.unlockedAchievements, ['first_lantern']);
});

