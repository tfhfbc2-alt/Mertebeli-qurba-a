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
  assert.ok(getPathMask(0, 68) > 0.5, 'North road from hub should have active path mask');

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

test('map spatial integrity: stepped diorama plateaus, steep cliff walls, flat tunnel, open Ch3 amphitheater, water pools, and keep-outs', async () => {
  const {
    CHECKPOINT_COORDS,
    MAX_WALKABLE_SLOPE_DEGREES,
    SIGNPOST_COORDS,
    VISTA_LOOKOUTS,
    WATER_POOLS,
    getSlopeDegrees,
    getTerrainHeight,
    isInObstacleKeepOut,
  } = await import('./terrain');

  // 1. Chapter 1 Hollow Log Tunnel (-52..-64, z=52) must sit on a dead-flat Level 2 terrace (~12m)
  const tunnelX = LANDMARKS.chapter1.hollowLogTunnel.x;
  const tunnelZ = LANDMARKS.chapter1.hollowLogTunnel.z;
  const tunnelHeights = [-5, -2.5, 0, 2.5, 5].map((dx) => getTerrainHeight(tunnelX + dx, tunnelZ));
  const tunnelSpan = Math.max(...tunnelHeights) - Math.min(...tunnelHeights);
  assert.ok(tunnelSpan < 0.35, `Expected flat tunnel terrace, got span ${tunnelSpan.toFixed(2)}m`);
  assert.ok(getSlopeDegrees(tunnelX, tunnelZ) < 6, 'Hollow log terrace must be flat');

  // 2. Chapter 1 Terraced Mushroom Valley (-69, 42) must sit flat at Level 1 (~7m) with clear trampoline pads
  const valleyY = getTerrainHeight(-69, 42);
  assert.ok(valleyY > 6.2 && valleyY < 7.8, `Unexpected valley floor y=${valleyY}`);
  assert.ok(getSlopeDegrees(LANDMARKS.chapter1.trampoline1.x, LANDMARKS.chapter1.trampoline1.z) < 8);
  assert.ok(getSlopeDegrees(LANDMARKS.chapter1.trampoline2.x, LANDMARKS.chapter1.trampoline2.z) < 8);

  // 3. Natural steep rocky cliff barriers (> 45°) separate stepped plateaus (e.g. Ch1 lantern cliff & Ch3 outer rim)
  let maxCliffSlope = 0;
  for (let d = 5.5; d <= 9.5; d += 0.4) {
    maxCliffSlope = Math.max(
      maxCliffSlope,
      getSlopeDegrees(LANDMARKS.chapter1.lantern1.x + d, LANDMARKS.chapter1.lantern1.z),
    );
  }
  assert.ok(
    maxCliffSlope >= MAX_WALKABLE_SLOPE_DEGREES,
    `Expected steep cliff wall >= ${MAX_WALKABLE_SLOPE_DEGREES}°, got ${maxCliffSlope.toFixed(1)}°`,
  );

  // 4. Chapter 3 Circular Stone Amphitheater SW doorway (51, 47) -> (70, 42) must be open & level at ~22.5m
  const cave = LANDMARKS.chapter3.caveCenter;
  for (let step = 0; step <= 10; step++) {
    const t = step / 10;
    const x = 51 + (cave.x - 51) * t;
    const z = 47 + (cave.z - 47) * t;
    const y = getTerrainHeight(x, z);
    assert.ok(y > 21.4 && y < 23.6, `Chapter 3 amphitheater doorway uneven at (${x.toFixed(1)}, ${z.toFixed(1)}): y=${y.toFixed(2)}`);
  }

  // 5. Chapter 4 lava stone terraces (z = 35.5, 25.5, 15.5) must be level across their footprint, and cold pool at 45-48m
  for (const tz of [35.5, 25.5, 15.5]) {
    const samples = [
      getTerrainHeight(-3, tz - 1.6),
      getTerrainHeight(0, tz),
      getTerrainHeight(3, tz + 1.6),
      getTerrainHeight(-3, tz + 1.6),
      getTerrainHeight(3, tz - 1.6),
    ];
    const span = Math.max(...samples) - Math.min(...samples);
    assert.ok(span < 1.0, `Volcano lava terrace at z=${tz} is uneven: span=${span.toFixed(2)}m`);
  }
  assert.ok(
    LANDMARKS.chapter4.coldWaterPool.y >= 45 && LANDMARKS.chapter4.coldWaterPool.y <= 48.5,
    `Cold water pool expected in 45-48m band, got ${LANDMARKS.chapter4.coldWaterPool.y.toFixed(2)}m`,
  );

  // 6. Multi-tier water pools carved cleanly below their surface levels
  assert.ok(WATER_POOLS.length >= 6, 'Expected multi-tier water pools network');
  for (const wp of WATER_POOLS) {
    assert.ok(getTerrainHeight(wp.x, wp.z) < wp.surfaceY, `Pool ${wp.id} bed should sit below surfaceY`);
  }

  // 7. All checkpoints, signposts, vista lookouts, tunnel, mushroom valley, amphitheater & terraces protected in keep-out registry
  for (const cp of CHECKPOINT_COORDS) {
    assert.equal(isInObstacleKeepOut(cp.x, cp.z), true, `Checkpoint ${cp.id} not protected by keep-out`);
  }
  for (const sp of SIGNPOST_COORDS) {
    assert.equal(isInObstacleKeepOut(sp.x, sp.z), true, `Signpost ${sp.id} not protected by keep-out`);
  }
  for (const vista of VISTA_LOOKOUTS) {
    assert.equal(isInObstacleKeepOut(vista.x, vista.z), true, `Vista lookout ${vista.id} not protected by keep-out`);
  }
  assert.equal(isInObstacleKeepOut(tunnelX, tunnelZ), true);
  assert.equal(isInObstacleKeepOut(-69, 42), true);
  assert.equal(isInObstacleKeepOut(cave.x, cave.z), true);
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

test('PlacementRegistry enforces priority anti-overlap rules and exports solid colliders', async () => {
  const { PLACEMENT_PRIORITY, PlacementRegistry } = await import('./placement');

  const reg = new PlacementRegistry();
  // Priority 1 road segment along z = 50 from x = -10 to x = 10
  reg.registerSegment({
    id: 'test_road',
    layer: 'roads_bridges_interactives',
    priority: PLACEMENT_PRIORITY.roads_bridges_interactives,
    ax: -10,
    az: 50,
    bx: 10,
    bz: 50,
    halfWidth: 3.0,
  });

  // Hut (priority 2) cannot overlap the road segment
  assert.equal(
    reg.tryRegisterBox(
      {
        id: 'hut_blocked',
        layer: 'huts_npcs',
        priority: PLACEMENT_PRIORITY.huts_npcs,
        minX: -2,
        maxX: 2,
        minZ: 48.5,
        maxZ: 52.5,
        collider: { minY: 0, maxY: 4 },
      },
      0.2,
    ),
    false,
  );

  // Hut (priority 2) clear of road succeeds and exports a solid collider
  assert.equal(
    reg.tryRegisterBox(
      {
        id: 'hut_ok',
        layer: 'huts_npcs',
        priority: PLACEMENT_PRIORITY.huts_npcs,
        minX: -2,
        maxX: 2,
        minZ: 36,
        maxZ: 40,
        collider: { minY: 0, maxY: 4, halfX: 1.8, halfZ: 1.8 },
      },
      0.2,
    ),
    true,
  );

  // Tree (priority 3) cannot overlap hut (priority 2) within gap
  assert.equal(
    reg.canPlaceCircle(0, 38, 1.5, PLACEMENT_PRIORITY.tall_trees, 0.2),
    false,
  );
  // Same-priority flora cannot overlap itself, but higher priority (road) ignores lower priority flora
  assert.equal(
    reg.tryRegisterCircle({
      id: 'flora_1',
      layer: 'flora',
      priority: PLACEMENT_PRIORITY.flora,
      x: 20,
      z: 20,
      radius: 1.0,
    }),
    true,
  );
  assert.equal(
    reg.canPlaceCircle(20.5, 20, 1.0, PLACEMENT_PRIORITY.flora, 0.1),
    false,
  );
  assert.equal(
    reg.canPlaceCircle(20.5, 20, 1.0, PLACEMENT_PRIORITY.statues_rocks, 0.1),
    true,
  );

  // Solid colliders only emitted for entries defining collider specs
  const colliders = reg.getSolidColliders();
  assert.equal(colliders.length, 1);
  assert.equal(colliders[0].id, 'col_hut_ok');
  assert.equal(colliders[0].kind, 'solid');
  assert.equal(colliders[0].active, true);
});

test('WATERFALL_SPECS are grounded with carved receiving beds and no sourceless flat-grass ribbons', async () => {
  const { WATERFALL_SPECS, WATER_POOLS, getTerrainHeight } = await import('./terrain');

  assert.ok(WATERFALL_SPECS.length >= 6, 'Expected at least 6 grounded waterfall specs');
  for (const wf of WATERFALL_SPECS) {
    assert.ok(wf.sourceY > wf.targetY + 3.0, `Waterfall ${wf.id} must drop downward (${wf.sourceY} -> ${wf.targetY})`);
    const srcBed = getTerrainHeight(wf.sourceX, wf.sourceZ);
    const tgtBed = getTerrainHeight(wf.targetX, wf.targetZ);
    assert.ok(
      tgtBed < wf.targetY,
      `Waterfall ${wf.id} target bed (${tgtBed.toFixed(2)}) must sit below targetY (${wf.targetY.toFixed(2)})`,
    );
    // Source either sits at a carved rock cleft or within 3.5m of an upper pool rim
    const nearPool = WATER_POOLS.some(
      (p) =>
        Math.hypot(wf.sourceX - p.x, wf.sourceZ - p.z) <= Math.max(p.radiusX, p.radiusZ) + 3.5 &&
        Math.abs(wf.sourceY - p.surfaceY) <= 1.2,
    );
    assert.ok(
      wf.hasRockCleft || nearPool,
      `Waterfall ${wf.id} must originate from a carved rock cleft or upper WATER_POOLS rim`,
    );
    assert.ok(
      srcBed <= wf.sourceY + 1.2,
      `Waterfall ${wf.id} source ground (${srcBed.toFixed(2)}) shouldn't bury sourceY (${wf.sourceY.toFixed(2)})`,
    );
  }
});

test('isInChapter4LavaZone strictly isolates volcanic lava to Chapter 4 bounds', async () => {
  const { isInChapter4LavaZone, getTerrainHeight } = await import('./terrain');

  // Outside Ch4: Hub, Ch1, Ch2, Ch3 must all return false
  assert.equal(isInChapter4LavaZone(LANDMARKS.hub.spawn.x, LANDMARKS.hub.spawn.z, LANDMARKS.hub.spawn.y), false);
  assert.equal(isInChapter4LavaZone(LANDMARKS.chapter1.lantern1.x, LANDMARKS.chapter1.lantern1.z, LANDMARKS.chapter1.lantern1.y), false);
  assert.equal(isInChapter4LavaZone(LANDMARKS.chapter1.hollowLogTunnel.x, LANDMARKS.chapter1.hollowLogTunnel.z, LANDMARKS.chapter1.hollowLogTunnel.y), false);
  assert.equal(isInChapter4LavaZone(LANDMARKS.chapter2.lantern2.x, LANDMARKS.chapter2.lantern2.z, LANDMARKS.chapter2.lantern2.y), false);
  assert.equal(isInChapter4LavaZone(LANDMARKS.chapter3.caveCenter.x, LANDMARKS.chapter3.caveCenter.z, LANDMARKS.chapter3.caveCenter.y), false);
  assert.equal(isInChapter4LavaZone(0, 50, 12), false);

  // Inside Ch4 high-elevation volcano routes
  assert.equal(isInChapter4LavaZone(LANDMARKS.chapter4.coldWaterPool.x, LANDMARKS.chapter4.coldWaterPool.z, LANDMARKS.chapter4.coldWaterPool.y), true);
  assert.equal(isInChapter4LavaZone(LANDMARKS.chapter4.finalBeacon.x, LANDMARKS.chapter4.finalBeacon.z, LANDMARKS.chapter4.finalBeacon.y), true);
  assert.equal(isInChapter4LavaZone(0, 25.5, getTerrainHeight(0, 25.5)), true);
});

test('ColliderRegistry resolves cylinder/box/sphere horizontal slide and queries within 18m', async () => {
  const { ColliderRegistry } = await import('./collision');

  const reg = new ColliderRegistry(12);
  reg.registerCylinder({ id: 'tree_1', x: 0, z: 0, radius: 1.0, minY: 0, maxY: 6 });
  reg.registerBox({ id: 'hut_1', minX: 10, maxX: 14, minY: 0, maxY: 4, minZ: -2, maxZ: 2 });
  reg.registerSphere({ id: 'rock_1', x: 0, y: 1.2, z: 16, radius: 1.2 });
  reg.registerCylinder({ id: 'far_tree', x: 40, z: 40, radius: 1.0, minY: 0, maxY: 6 });

  const nearby = reg.queryNearby(0, 0, 18);
  const nearbyIds = nearby.map((c) => c.id);
  assert.ok(nearbyIds.includes('tree_1'));
  assert.ok(nearbyIds.includes('hut_1'));
  assert.ok(nearbyIds.includes('rock_1'));
  assert.ok(!nearbyIds.includes('far_tree'));

  // Cylinder push-out
  const cylHit = reg.resolveHorizontalSlide(0.9, 0.5, 0, 0.6, 2.2, 18);
  assert.equal(cylHit.collided, true);
  assert.ok(cylHit.hitIds.includes('tree_1'));
  assert.ok(Math.hypot(cylHit.x, cylHit.z) >= 1.59);

  // Box push-out
  const boxHit = reg.resolveHorizontalSlide(9.7, 0.5, 0, 0.6, 2.2, 18);
  assert.equal(boxHit.collided, true);
  assert.ok(boxHit.hitIds.includes('hut_1'));
  assert.ok(boxHit.x <= 9.41);

  // Sphere push-out
  const sphHit = reg.resolveHorizontalSlide(0, 0.5, 14.9, 0.6, 2.2, 18);
  assert.equal(sphHit.collided, true);
  assert.ok(sphHit.hitIds.includes('rock_1'));
  assert.ok(sphHit.z < 14.9);

  // Step-up filter ignores objects below y + 0.15
  const aboveTree = reg.resolveHorizontalSlide(0, 6.2, 0, 0.6, 2.2, 18);
  assert.equal(aboveTree.collided, false);

  // Raycast hits cylinder accurately
  const hitT = reg.raycastFirstHit(0, 2, -5, 0, 0, 1, 10, 18);
  assert.ok(hitT !== null && hitT > 3.9 && hitT < 4.1);
});

test('evaluateSlopeSlide allows trails/platforms and <50° slopes while blocking jump & sliding on 50°+ off-trail cliffs', async () => {
  const {
    MAX_JUMP_SLOPE_DEGREES,
    SLIDE_SLOPE_THRESHOLD_DEGREES,
    STEP_HEIGHT,
    WALKABLE_TERRAIN_SLOPE_DEGREES,
    evaluateSlopeSlide,
  } = await import('./collision');
  const { getPathMask, getSlopeDegrees } = await import('./terrain');

  assert.equal(STEP_HEIGHT, 0.85);
  assert.equal(WALKABLE_TERRAIN_SLOPE_DEGREES, 46);
  assert.equal(SLIDE_SLOPE_THRESHOLD_DEGREES, 50);
  assert.equal(MAX_JUMP_SLOPE_DEGREES, 50);

  // Flat Hub spawn allows jumping with zero slide
  const flat = evaluateSlopeSlide(LANDMARKS.hub.spawn.x, LANDMARKS.hub.spawn.z, false);
  assert.equal(flat.canJump, true);
  assert.equal(flat.isSliding, false);
  assert.equal(flat.slideVx, 0);
  assert.equal(flat.slideVz, 0);

  // Steep spot ON a trail (pathMask > 0.2) must NEVER trigger anti-hop slide
  const trailVolcano = evaluateSlopeSlide(0, 40, false);
  assert.ok(getPathMask(0, 40) > 0.2);
  assert.equal(trailVolcano.canJump, true);
  assert.equal(trailVolcano.isSliding, false);

  // Find a genuinely steep off-trail rock cliff (>= 52° and pathMask <= 0.2)
  let steepX = 0;
  let steepZ = 0;
  let found = false;
  for (let x = -70; x <= 70 && !found; x += 2) {
    for (let z = -70; z <= 70 && !found; z += 2) {
      if (getPathMask(x, z) <= 0.2 && getSlopeDegrees(x, z) > 52) {
        steepX = x;
        steepZ = z;
        found = true;
      }
    }
  }
  assert.ok(found, 'Expected to find a >52° off-trail cliff sample on terrain');

  const steep = evaluateSlopeSlide(steepX, steepZ, false);
  assert.equal(steep.canJump, false);
  assert.equal(steep.isSliding, true);
  assert.ok(Math.hypot(steep.slideVx, steep.slideVz) > 4.0);

  // Standing on a bridge/platform overrides terrain steepness
  const onBridge = evaluateSlopeSlide(steepX, steepZ, true);
  assert.equal(onBridge.canJump, true);
  assert.equal(onBridge.isSliding, false);
});

test('SafeGroundTracker records safe ground and falls back gracefully', async () => {
  const { SafeGroundTracker } = await import('./collision');

  const fallback = { x: 0, y: 7.5, z: 92 };
  const tracker = new SafeGroundTracker();
  assert.deepEqual(tracker.getSafeReturnPoint(fallback), fallback);

  // Recording hazard or steep spot does not overwrite safe ground
  tracker.recordIfSafe({ x: 10, y: 8.0, z: 92 }, false, true);
  assert.deepEqual(tracker.getSafeReturnPoint(fallback), fallback);

  // Recording flat safe platform updates safe spot
  tracker.recordIfSafe({ x: -12, y: 9.2, z: 75 }, true, false);
  const returned = tracker.getSafeReturnPoint(fallback);
  assert.equal(returned.x, -12);
  assert.equal(returned.y, 9.2);
  assert.equal(returned.z, 75);

  tracker.reset(fallback);
  assert.deepEqual(tracker.getSafeReturnPoint(fallback), fallback);
});

test('Chapter 4 permanent cooling sluice solidifies upper bridge forever and double code lock enforces 3 lanterns', async () => {
  const prevDocument = (globalThis as { document?: unknown }).document;
  const fakeCtx = {
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 0,
    globalAlpha: 1,
    shadowColor: '',
    shadowBlur: 0,
    fillRect: () => {},
    strokeRect: () => {},
    clearRect: () => {},
    beginPath: () => {},
    closePath: () => {},
    moveTo: () => {},
    lineTo: () => {},
    arc: () => {},
    ellipse: () => {},
    fill: () => {},
    stroke: () => {},
    save: () => {},
    restore: () => {},
    translate: () => {},
    rotate: () => {},
    scale: () => {},
    quadraticCurveTo: () => {},
    bezierCurveTo: () => {},
    roundRect: () => {},
    createLinearGradient: () => ({ addColorStop: () => {} }),
    createRadialGradient: () => ({ addColorStop: () => {} }),
    getImageData: () => ({ data: new Uint8ClampedArray(16) }),
    putImageData: () => {},
    fillText: () => {},
  };
  (globalThis as { document?: unknown }).document = {
    createElement: () => ({
      width: 256,
      height: 256,
      getContext: () => fakeCtx,
    }),
  };

  try {
    const THREE = await import('three');
    const { buildChapter4Zone } = await import('./zones/chapter4');
    const { ColliderRegistry } = await import('./collision');
    const { createMaterialLibrary } = await import('./materials');

    const scene = new THREE.Scene();
    const colliders = new ColliderRegistry();
    const dummyMat = new THREE.MeshStandardMaterial();
    const mats = {
      stone: dummyMat,
      darkStone: dummyMat,
      redBridgeStone: dummyMat,
      bark: dummyMat,
      wood: dummyMat,
      vine: dummyMat,
      moss: dummyMat,
      leafCanopy: dummyMat,
      leafBright: dummyMat,
      volcanoRock: dummyMat,
      lava: dummyMat,
      water: dummyMat,
      crystal: dummyMat,
      glowGold: dummyMat,
      rope: dummyMat,
      dispose: () => {},
    } as unknown as ReturnType<typeof createMaterialLibrary>;

    const ch4 = buildChapter4Zone(scene, mats, colliders);
    // Double code lock refuses victory when <3 lanterns are lit
    assert.equal(ch4.tryIgniteFinalBeacon(0).victoryTriggered, false);
    assert.match(ch4.tryIgniteFinalBeacon(2).message ?? '', /3 fəsil fənərini yandır.*2\/3/);
    assert.equal(ch4.handleTongueAction('c4_volcano_plug', 1).victoryTriggered, false);
    assert.equal(ch4.handleTongueAction('c4_summit_beacon', 2).victoryTriggered, false);

    // Permanent Cooling Sluice solidifies upper lava bridge without any expiring countdown
    assert.equal(ch4.lavaBridgeSolidified, false);
    const upperBefore = ch4.platforms.filter((p) => p.id.startsWith('c4_upper_bridge_'));
    assert.ok(upperBefore.length >= 18);
    assert.equal(upperBefore[0].kind, 'lava_stone');

    ch4.handleTongueAction('c4_water_sluice', 3);
    assert.equal(ch4.lavaBridgeSolidified, true);
    assert.equal(ch4.getWaterCoolRemaining(), 0);
    assert.equal(upperBefore[0].kind, 'solid');
    // Stays permanently solid even after many seconds pass
    ch4.update(0.05, 120, true, 1, [true, true, true]);
    assert.equal(ch4.lavaBridgeSolidified, true);
    assert.equal(upperBefore[0].kind, 'solid');

    // 3 rhythmic steam geyser updrafts + 2 summit grapple rings exist
    const geysers = ch4.platforms.filter((p) => p.kind === 'steam_updraft');
    assert.equal(geysers.length, 3);
    const grapples = ch4.getTongueCandidates().filter((c) => c.kind === 'grapple');
    assert.equal(grapples.length, 2);

    const ok = ch4.tryIgniteFinalBeacon(3);
    assert.equal(ok.victoryTriggered, true);
    assert.equal(ch4.finalBeaconLit, true);
  } finally {
    if (prevDocument === undefined) {
      delete (globalThis as { document?: unknown }).document;
    } else {
      (globalThis as { document?: unknown }).document = prevDocument;
    }
  }
});
