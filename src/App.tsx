import { useEffect, useRef, useState } from 'react';
import { GameHud } from './components/GameHud';
import { FrogGameEngine } from './game/engine';
import { MAX_HEARTS, TOTAL_BUGS, TOTAL_CHESTS, TOTAL_FLIES, TOTAL_VISTAS, ZONE_NAMES_AZ } from './game/rules';
import type { HudSnapshot } from './game/types';

const INITIAL_HUD: HudSnapshot = {
  phase: 'title',
  hearts: MAX_HEARTS,
  maxHearts: MAX_HEARTS,
  lanternsLit: [false, false, false],
  finalBeaconLit: false,
  bugsCollected: 0,
  totalBugs: TOTAL_BUGS,
  bestBugs: 0,
  fliesCollected: 0,
  totalFlies: TOTAL_FLIES,
  chestsOpened: 0,
  totalChests: TOTAL_CHESTS,
  vistasDiscovered: 0,
  totalVistas: TOTAL_VISTAS,
  nearbyVistaId: null,
  nearbyVistaLabelAz: null,
  nearbyVistaDiscovered: false,
  graphicsQuality: 'high',
  cameraSensitivity: 'normal',
  unlockedAchievements: [],
  achievementToastAz: null,
  cinematicActive: false,
  cinematicCaptionAz: null,
  golemSealStage: 'sealed',
  savedRun: null,
  zone: 'hub',
  zoneNameAz: ZONE_NAMES_AZ.hub,
  activeObjectiveAz: null,
  activeQuestLabelAz: null,
  raceTimerSec: null,
  raceCheckpointsDone: 0,
  raceCheckpointsTotal: 6,
  abilities: { longTongue: false, lilyGlide: false, heatResist: false },
  activeHat: 'none',
  unlockedHats: [],
  hintText: null,
  targetLabelAz: null,
  muted: false,
  elapsedSec: 0,
  freeExplore: false,
  isSquashed: false,
  isGliding: false,
  isAnchored: false,
  lavaCoolRemaining: 0,
  waterCoolRemaining: 0,
  compassYaw: 0,
  objectiveBearing: null,
};

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<FrogGameEngine | null>(null);
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const setHudRef = useRef<(snap: HudSnapshot) => void>((snap) => setHud(snap));

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;
    const autostart = new URLSearchParams(window.location.search).get('autostart') === '1';
    const engine = new FrogGameEngine(container, (snap) => setHudRef.current(snap), autostart);
    engineRef.current = engine;
    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  return (
    <main className="relative w-screen h-screen overflow-hidden bg-[#121f1c]">
      <div ref={mountRef} className="w-full h-full" />
      <GameHud
        hud={hud}
        onStart={() => engineRef.current?.startNewGame()}
        onContinue={() => engineRef.current?.continueSavedGame()}
        onResume={() => engineRef.current?.setPaused(false)}
        onPause={() => engineRef.current?.setPaused(true)}
        onRestart={() => engineRef.current?.restartGame()}
        onReturnTitle={() => engineRef.current?.returnToTitle()}
        onFreeExplore={() => engineRef.current?.enterFreeExplore()}
        onToggleMute={() => engineRef.current?.toggleMute()}
        onSelectGraphicsQuality={(quality) => engineRef.current?.setGraphicsQuality(quality)}
        onSelectCameraSensitivity={(sens) => engineRef.current?.setCameraSensitivity(sens)}
        onTriggerVista={() => engineRef.current?.triggerNearbyVista()}
        onCycleHat={() => engineRef.current?.cycleCosmeticHat()}
        onMobileStick={(x, z) => engineRef.current?.setMobileStick(x, z)}
        onMobileJump={(held) => engineRef.current?.setMobileJump(held)}
        onMobileSquash={(held) => engineRef.current?.setMobileSquash(held)}
        onMobileTongue={() => engineRef.current?.triggerMobileTongue()}
      />
    </main>
  );
}
