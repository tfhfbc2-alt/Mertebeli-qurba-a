import React, { useEffect, useRef, useState } from 'react';
import { HAT_NAMES_AZ } from '../game/collectibles';
import { ACHIEVEMENTS } from '../game/rules';
import type { CameraSensitivity, GraphicsQuality, HudSnapshot } from '../game/types';
import { CompassStrip } from './CompassStrip';
import { BugIcon, FrogTowerEmblem, HeartIcon, LanternIcon, MedalIcon, VistaIcon } from './HudIcons';

export interface GameHudProps {
  hud: HudSnapshot;
  onStart: () => void;
  onContinue: () => void;
  onResume: () => void;
  onPause: () => void;
  onRestart: () => void;
  onReturnTitle: () => void;
  onFreeExplore: () => void;
  onToggleMute: () => void;
  onSelectGraphicsQuality: (quality: GraphicsQuality) => void;
  onSelectCameraSensitivity: (sens: CameraSensitivity) => void;
  onTriggerVista: () => void;
  onCycleHat?: () => void;
  onMobileStick: (x: number, z: number) => void;
  onMobileJump: (held: boolean) => void;
  onMobileSquash: (held: boolean) => void;
  onMobileTongue: () => void;
}

const GRAPHICS_QUALITY_OPTIONS: ReadonlyArray<{ value: GraphicsQuality; labelAz: string }> = [
  { value: 'low', labelAz: 'Aşağı' },
  { value: 'medium', labelAz: 'Orta' },
  { value: 'high', labelAz: 'Yüksək' },
];

const CAMERA_SENSITIVITY_OPTIONS: ReadonlyArray<{ value: CameraSensitivity; labelAz: string }> = [
  { value: 'slow', labelAz: 'Yavaş' },
  { value: 'normal', labelAz: 'Normal' },
  { value: 'fast', labelAz: 'Sürətli' },
];

function formatDuration(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function isPortraitPhone(): boolean {
  if (typeof window === 'undefined') return false;
  return window.innerHeight > window.innerWidth && window.innerWidth <= 820;
}

function requestLandscapeOnTouch(): void {
  if (typeof window === 'undefined') return;
  const isTouchOrSmall =
    window.innerWidth <= 960 ||
    window.innerHeight <= 540 ||
    window.matchMedia?.('(pointer: coarse)').matches;
  if (!isTouchOrSmall) return;

  try {
    const el = document.documentElement as HTMLElement & {
      webkitRequestFullscreen?: () => Promise<void>;
    };
    const fs = el.requestFullscreen?.() ?? el.webkitRequestFullscreen?.();
    if (fs && typeof fs.catch === 'function') fs.catch(() => {});
  } catch {
    // ignore fullscreen errors
  }

  try {
    const orient = window.screen?.orientation as ScreenOrientation & {
      lock?: (orientation: string) => Promise<void>;
    };
    const lockPromise = orient?.lock?.('landscape');
    if (lockPromise && typeof lockPromise.catch === 'function') lockPromise.catch(() => {});
  } catch {
    // ignore orientation lock errors
  }
}

export const GameHud: React.FC<GameHudProps> = ({
  hud,
  onStart,
  onContinue,
  onResume,
  onPause,
  onRestart,
  onReturnTitle,
  onFreeExplore,
  onToggleMute,
  onSelectGraphicsQuality,
  onSelectCameraSensitivity,
  onTriggerVista,
  onCycleHat,
  onMobileStick,
  onMobileJump,
  onMobileSquash,
  onMobileTongue,
}) => {
  const litCount = hud.lanternsLit.filter(Boolean).length;
  const unlockedAchievementSet = new Set(hud.unlockedAchievements);
  const isFileProtocol = typeof window !== 'undefined' && window.location.protocol === 'file:';

  const [portraitWarning, setPortraitWarning] = useState<boolean>(isPortraitPhone);
  const stickRef = useRef<HTMLDivElement | null>(null);
  const [knobOffset, setKnobOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const stickPointerId = useRef<number | null>(null);
  const squashPointerId = useRef<number | null>(null);
  const jumpPointerId = useRef<number | null>(null);

  useEffect(() => {
    const onResize = () => setPortraitWarning(isPortraitPhone());
    onResize();
    window.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', onResize);
    return () => {
      window.removeEventListener('resize', onResize);
      window.removeEventListener('orientationchange', onResize);
    };
  }, []);

  const handleStartClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.currentTarget.blur();
    requestLandscapeOnTouch();
    onStart();
  };

  const handleContinueClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.currentTarget.blur();
    requestLandscapeOnTouch();
    onContinue();
  };

  const updateStickFromClient = (clientX: number, clientY: number) => {
    const box = stickRef.current;
    if (!box) return;
    const rect = box.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const maxR = rect.width * 0.36;
    let dx = clientX - cx;
    let dy = clientY - cy;
    const dist = Math.hypot(dx, dy);
    if (dist > maxR) {
      dx = (dx / dist) * maxR;
      dy = (dy / dist) * maxR;
    }
    setKnobOffset({ x: dx, y: dy });
    onMobileStick(dx / maxR, dy / maxR);
  };

  const handleStickDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    e.preventDefault();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore pointer capture failure
    }
    stickPointerId.current = e.pointerId;
    updateStickFromClient(e.clientX, e.clientY);
  };

  const handleStickMove = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    if (stickPointerId.current === e.pointerId) {
      updateStickFromClient(e.clientX, e.clientY);
    }
  };

  const handleStickUp = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    if (stickPointerId.current === e.pointerId) {
      try {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) {
          e.currentTarget.releasePointerCapture(e.pointerId);
        }
      } catch {
        // ignore
      }
      stickPointerId.current = null;
      setKnobOffset({ x: 0, y: 0 });
      onMobileStick(0, 0);
    }
  };

  const handleSquashDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    e.preventDefault();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    squashPointerId.current = e.pointerId;
    onMobileSquash(true);
  };

  const handleSquashRelease = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    if (squashPointerId.current === null || squashPointerId.current === e.pointerId) {
      try {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) {
          e.currentTarget.releasePointerCapture(e.pointerId);
        }
      } catch {
        // ignore
      }
      squashPointerId.current = null;
      onMobileSquash(false);
    }
  };

  const handleJumpDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    e.preventDefault();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    jumpPointerId.current = e.pointerId;
    onMobileJump(true);
  };

  const handleJumpRelease = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    if (jumpPointerId.current === null || jumpPointerId.current === e.pointerId) {
      try {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) {
          e.currentTarget.releasePointerCapture(e.pointerId);
        }
      } catch {
        // ignore
      }
      jumpPointerId.current = null;
      onMobileJump(false);
    }
  };

  const portraitOverlay = portraitWarning ? (
    <div
      role="alert"
      data-testid="portrait-warning"
      className="fixed inset-0 z-50 pointer-events-auto bg-[#0d1c17]/95 flex items-center justify-center p-6 text-center"
    >
      <div className="max-w-xs rounded-2xl bg-[#162b24]/95 border border-[#4d755d] px-6 py-7 shadow-2xl flex flex-col items-center gap-4">
        <svg
          viewBox="0 0 64 64"
          className="w-14 h-14 text-[#f4be5e]"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.6"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <rect x="20" y="8" width="24" height="40" rx="4" />
          <circle cx="32" cy="41" r="1.8" fill="currentColor" />
          <path d="M49 20A18 18 0 0 1 46 47" />
          <polyline points="49 41 46 47 52 47" />
        </svg>
        <p className="font-display text-xl font-bold text-[#f7f1df] leading-snug">
          Daha rahat oynamaq üçün telefonu yana çevir
        </p>
        <p className="text-xs text-[#bfd5c5]">Telefon yan çevrildikdə ekran avtomatik açılacaq.</p>
      </div>
    </div>
  ) : null;

  if (hud.phase === 'title') {
    return (
      <div className="title-screen-shell fixed inset-0 z-20 pointer-events-none flex flex-col justify-between p-4 md:p-11">
        <div
          className="fixed inset-0 pointer-events-none"
          style={{
            background:
              'linear-gradient(100deg, rgba(14, 28, 23, 0.84) 0%, rgba(18, 36, 29, 0.50) 42%, rgba(18, 36, 29, 0.04) 74%)',
          }}
        />

        {/* Top Row */}
        <div className="title-top-row relative z-10 flex items-center justify-between">
          <div className="title-eyebrow text-xs tracking-wide text-[#d4e7da] font-medium hud-text-stroke">
            3D Macəra-Platformer · Mərkəz və 4 Bölüm
          </div>
          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleMute();
            }}
            aria-label={hud.muted ? 'Səsi aç' : 'Səsi bağla'}
            className="title-mute-btn pointer-events-auto ml-auto w-10 h-10 rounded-lg bg-[#162824]/92 border border-[#3c5e52] text-[#f3ecd8] hover:bg-[#1f3832] flex items-center justify-center transition-colors cursor-pointer"
          >
            {hud.muted ? (
              <svg viewBox="0 0 24 24" className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M11 5L6 9H2v6h4l5 4V5z" />
                <line x1="23" y1="9" x2="17" y2="15" />
                <line x1="17" y1="9" x2="23" y2="15" />
              </svg>
            ) : (
              <svg viewBox="0 0 24 24" className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M11 5L6 9H2v6h4l5 4V5z" />
                <path d="M15.5 8.5a5 5 0 0 1 0 7" />
                <path d="M19 5a10 10 0 0 1 0 14" />
              </svg>
            )}
          </button>
        </div>

        {/* Left-third Title Lockup */}
        <div className="title-lockup relative z-10 max-w-xl my-auto">
          <div className="title-header-row">
            <div className="title-emblem-wrap flex items-center gap-4 mb-3 md:mb-5 shrink-0">
              <FrogTowerEmblem />
            </div>

            <div>
              <h1
                className="title-heading font-display text-3xl sm:text-4xl md:text-6xl font-bold tracking-tight text-[#f7f1df] leading-[1.06] hud-text-stroke"
                style={{ textWrap: 'balance' }}
              >
                Üçmərtəbəli Qurbağalar
              </h1>

              <p className="title-subtitle mt-1.5 md:mt-2 font-display text-lg md:text-2xl text-[#f4be5e] font-semibold hud-text-stroke">
                Meşənin Son Qığılcımı
              </p>
            </div>
          </div>

          <p className="title-desc mt-2.5 md:mt-4 text-xs sm:text-sm md:text-base text-[#dce8e0] leading-relaxed max-w-md hud-text-stroke">
            Üç fərqli qurbağa üst-üstə qüllə quraraq 3 qədim daş fənəri yandırmalı və Vulkan Zirvəsindəki Final
            Mayakını oyatmalıdır.
          </p>

          {hud.savedRun && (
            <div
              data-testid="saved-run-summary"
              className="title-saved-summary mt-2.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs md:text-sm text-[#e9f5ed] font-medium hud-text-stroke"
            >
              <span className="text-[#f4be5e] font-semibold">Qaldığın yer:</span>
              <span>{hud.savedRun.zoneNameAz}</span>
              <span aria-hidden="true" className="text-[#8eb29f]">
                ·
              </span>
              <span className="font-num">{hud.savedRun.lanternsLitCount}/3 Fənər</span>
              <span aria-hidden="true" className="text-[#8eb29f]">
                ·
              </span>
              <span className="font-num">
                {hud.savedRun.bugsCollected}/{hud.totalBugs} Böcək
              </span>
              {hud.savedRun.vistasDiscovered > 0 && (
                <>
                  <span aria-hidden="true" className="text-[#8eb29f]">
                    ·
                  </span>
                  <span className="font-num">
                    {hud.savedRun.vistasDiscovered}/{hud.totalVistas} Mənzərə
                  </span>
                </>
              )}
            </div>
          )}

          {hud.bestBugs > 0 && (
            <div className="title-best-bugs mt-2 inline-flex items-center gap-2 text-xs md:text-sm text-[#ffe28a] font-medium hud-text-stroke">
              <BugIcon />
              <span>
                Ən yaxşı böcək rekordu:{' '}
                <strong className="font-num font-bold">
                  {hud.bestBugs}/{hud.totalBugs}
                </strong>
              </span>
            </div>
          )}

          <div className="title-actions mt-4 md:mt-7 flex flex-wrap items-center gap-2.5 md:gap-3">
            {hud.savedRun ? (
              <>
                <button
                  type="button"
                  data-start="true"
                  data-continue="true"
                  onClick={handleContinueClick}
                  className="title-btn-primary pointer-events-auto px-6 md:px-7 py-2.5 md:py-3.5 rounded-xl bg-[#e69a2e] hover:bg-[#f0a83e] active:scale-[0.98] text-[#111c18] font-bold text-sm md:text-base tracking-tight border border-[#ffd88a] shadow-lg transition-all whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Davam Et
                </button>
                <button
                  type="button"
                  data-new-game="true"
                  onClick={handleStartClick}
                  className="title-btn-secondary pointer-events-auto px-4 md:px-5 py-2.5 md:py-3.5 rounded-xl bg-[#162824]/92 hover:bg-[#1f3832] text-[#e5efe8] font-semibold text-xs md:text-sm border border-[#3e6154] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Yeni Oyun
                </button>
              </>
            ) : (
              <button
                type="button"
                data-start="true"
                onClick={handleStartClick}
                className="title-btn-primary pointer-events-auto px-6 md:px-7 py-2.5 md:py-3.5 rounded-xl bg-[#e69a2e] hover:bg-[#f0a83e] active:scale-[0.98] text-[#111c18] font-bold text-sm md:text-base tracking-tight border border-[#ffd88a] shadow-lg transition-all whitespace-nowrap shrink-0 cursor-pointer"
              >
                Oyuna Başla
              </button>
            )}

            {!isFileProtocol && (
              <a
                href="/ucmertebeli-qurbagalar.html"
                download="ucmertebeli-qurbagalar.html"
                className="title-btn-secondary pointer-events-auto px-4 md:px-5 py-2.5 md:py-3.5 rounded-xl bg-[#162824]/92 hover:bg-[#1f3832] text-[#e5efe8] font-semibold text-xs md:text-sm border border-[#3e6154] transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-2"
              >
                <svg
                  viewBox="0 0 24 24"
                  className="w-4 h-4 shrink-0"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  aria-hidden="true"
                >
                  <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                  <polyline points="7 10 12 15 17 10" />
                  <line x1="12" y1="15" x2="12" y2="3" />
                </svg>
                Yüklə (.html)
              </a>
            )}
          </div>
        </div>

        {/* Bottom flat control hint */}
        <div className="relative z-10 desktop-controls-hint w-fit text-xs md:text-sm text-[#e1ece5] hud-text-stroke">
          WASD / Oxlar Hərəkət · Space Tullan / Süzül · Shift Sıxıl · E / Sol Klik Dil · V Mənzərə · Siçan Sürüklə Kamera
        </div>

        {portraitOverlay}
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-20 pointer-events-none">
      {/* Low-HP danger vignette */}
      {hud.hearts === 1 && hud.phase === 'playing' && (
        <div
          className="fixed inset-0 pointer-events-none"
          style={{ boxShadow: 'inset 0 0 90px rgba(204, 48, 36, 0.45)' }}
        />
      )}

      {/* Mini-cinematic letterbox bars and golden-rimmed caption */}
      {hud.phase === 'playing' && hud.cinematicActive && !portraitWarning && (
        <div data-testid="cinematic-overlay" className="fixed inset-0 pointer-events-none">
          <div className="fixed top-0 inset-x-0 h-9 md:h-12 bg-[#08120f]/82 transition-all" />
          <div className="fixed bottom-0 inset-x-0 h-9 md:h-12 bg-[#08120f]/82 transition-all" />
          {hud.cinematicCaptionAz && (
            <div className="fixed bottom-12 md:bottom-16 left-1/2 -translate-x-1/2 px-3 w-full max-w-[min(92vw,560px)] flex justify-center">
              <div
                data-testid="cinematic-caption"
                role="status"
                className="px-4 py-1.5 md:px-5 md:py-2 rounded-full bg-[#10211c]/94 border border-[#e6ba5c] text-xs md:text-sm font-semibold text-[#fff3cc] text-center shadow-[0_6px_24px_rgba(6,16,13,0.75)]"
              >
                {hud.cinematicCaptionAz}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Top HUD corners */}
      {!portraitWarning && (
      <div className="fixed top-0 left-0 right-0 flex items-start justify-between pt-2 md:pt-3.5 pl-[max(0.75rem,env(safe-area-inset-left))] pr-[max(0.75rem,env(safe-area-inset-right))] gap-2">
        {/* Top-left: Vitality + Zone + Active Objective + Ability/Hat badges */}
        <div className="flex flex-col gap-0.5 min-w-0 max-w-[min(27vw,215px)] lg:max-w-[min(30vw,330px)]">
          <div className="flex items-center gap-1 flex-wrap">
            <div
              className="flex items-center gap-1 md:gap-1.5 px-2 md:px-2.5 py-1 md:py-1.5 rounded-xl bg-[#12221e]/90 border border-[#355449] w-fit"
              aria-label={`Ürəklər: ${hud.hearts} / ${hud.maxHearts}`}
            >
              {Array.from({ length: hud.maxHearts }).map((_, idx) => (
                <HeartIcon key={idx} filled={idx < hud.hearts} danger={hud.hearts === 1} />
              ))}
            </div>
            {(hud.abilities.longTongue || hud.abilities.lilyGlide || hud.abilities.heatResist) && (
              <div className="flex items-center gap-1" data-testid="ability-badges">
                {hud.abilities.longTongue && (
                  <span
                    title="Uzun Dil (20m)"
                    className="px-1.5 py-0.5 rounded-lg bg-[#1d3c2e]/92 border border-[#5be09d]/70 text-[10px] font-bold text-[#a9ffd2]"
                  >
                    Uzun Dil
                  </span>
                )}
                {hud.abilities.lilyGlide && (
                  <span
                    title="Nilufər Süzülməsi"
                    className="px-1.5 py-0.5 rounded-lg bg-[#173642]/92 border border-[#6be6ff]/70 text-[10px] font-bold text-[#b8f4ff]"
                  >
                    Nilufər
                  </span>
                )}
                {hud.abilities.heatResist && (
                  <span
                    title="İsti Müqaviməti"
                    className="px-1.5 py-0.5 rounded-lg bg-[#40231b]/92 border border-[#ff9a5b]/70 text-[10px] font-bold text-[#ffd0ad]"
                  >
                    İsti Qoruma
                  </span>
                )}
              </div>
            )}
            {hud.unlockedHats.length > 0 && (
              <button
                type="button"
                tabIndex={-1}
                data-testid="active-hat-badge"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onCycleHat?.();
                }}
                title="Papağı dəyiş (H)"
                className="pointer-events-auto cursor-pointer px-1.5 py-0.5 rounded-lg bg-[#2d2312]/92 border border-[#f5c856]/80 text-[10px] font-bold text-[#ffeaa3] hover:bg-[#3f3119]"
              >
                {HAT_NAMES_AZ[hud.activeHat]}
              </button>
            )}
          </div>
          <div className="px-1.5 py-0.5 rounded-md bg-[#101e1a]/78 text-[11px] md:text-xs font-semibold text-[#eef5ef] w-fit truncate max-w-full">
            {hud.zoneNameAz}
          </div>
          {hud.activeObjectiveAz && (
            <div
              data-testid="active-objective"
              className="flex items-center gap-1.5 px-2 py-0.5 rounded-lg bg-[#122620]/88 border border-[#d6b15e]/60 text-[10px] md:text-[11px] font-semibold text-[#fff1c2] w-fit max-w-full"
            >
              <span className="truncate">{hud.activeObjectiveAz}</span>
              {hud.raceTimerSec !== null && (
                <span
                  data-testid="race-timer"
                  className="font-num px-1.5 py-0.2 rounded bg-[#4f1d24] text-[#ffd4d8] font-bold shrink-0"
                >
                  {hud.raceTimerSec.toFixed(1)}s
                </span>
              )}
            </div>
          )}
        </div>

        {/* Top-center: Compass, vista trigger, contextual hint, and tongue lock-on label (flex child — zero overlap!) */}
        <div className="flex-1 min-w-0 flex flex-col items-center">
          {hud.phase === 'playing' && !hud.cinematicActive && (
            <div
              data-testid="top-toast-stack"
              className="w-full max-w-[min(42vw,260px)] lg:max-w-[440px] flex flex-col items-center gap-1 lg:gap-1.5"
            >
              <CompassStrip compassYaw={hud.compassYaw} objectiveBearing={hud.objectiveBearing} />

              <div className="mt-0.5 lg:mt-2 flex flex-col items-center gap-1 w-full">
                {hud.nearbyVistaLabelAz && (
                  <button
                    type="button"
                    data-testid="vista-trigger-btn"
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      e.preventDefault();
                      onTriggerVista();
                    }}
                    onClick={(e) => {
                      e.stopPropagation();
                      e.currentTarget.blur();
                    }}
                    className="pointer-events-auto touch-none cursor-pointer inline-flex items-center gap-1.5 px-3 py-1 lg:px-4 lg:py-1.5 rounded-xl bg-[#132e29]/95 hover:bg-[#1b4039] active:scale-95 border border-[#e6ba5c] text-[11px] lg:text-sm font-bold text-[#fff3cc] shadow-[0_4px_18px_rgba(8,22,19,0.7)] transition-all max-w-full"
                  >
                    <VistaIcon />
                    <span className="truncate">
                      V · {hud.nearbyVistaDiscovered ? 'Yenidən Bax' : 'Mənzərəyə Bax'} — {hud.nearbyVistaLabelAz}
                    </span>
                  </button>
                )}

                {hud.hintText && (
                  <div
                    role="status"
                    className="px-2.5 py-1 lg:px-3.5 lg:py-1.5 rounded-xl bg-[#11221d]/92 border border-[#4f7863] text-[10px] lg:text-xs leading-snug text-[#f7f1df] text-center shadow-lg max-w-full"
                  >
                    {hud.hintText}
                  </div>
                )}

                {hud.targetLabelAz && (
                  <div className="px-2.5 py-0.5 lg:px-3 lg:py-1 rounded-lg bg-[#2e1726]/92 border border-[#ec6d96] text-[10px] lg:text-xs font-semibold text-[#ffe3ee] whitespace-nowrap shadow max-w-full truncate">
                    <span className="hidden lg:inline">Sol Klik / E · </span>
                    {hud.targetLabelAz}
                  </div>
                )}

                {hud.achievementToastAz && (
                  <div
                    data-testid="achievement-toast"
                    role="status"
                    className="inline-flex items-center gap-1.5 px-3 py-1 lg:px-4 lg:py-1.5 rounded-full bg-[#1a2216]/95 border border-[#f2c45a] text-[10px] lg:text-xs font-bold text-[#fff1bd] shadow-[0_6px_22px_rgba(8,18,14,0.8),0_0_14px_rgba(242,196,90,0.32)] text-center leading-tight max-w-full"
                  >
                    <MedalIcon unlocked={true} className="w-4 h-4 lg:w-5 lg:h-5 shrink-0" />
                    <span className="truncate">Nailiyyət açıldı · {hud.achievementToastAz}</span>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Top-right: Counters + Mute + Pause */}
        <div className="flex items-center gap-1 lg:gap-2 shrink-0">
          <div className="flex items-center gap-1.5 lg:gap-3 px-2 lg:px-3 py-1 lg:py-1.5 rounded-xl bg-[#12221e]/90 border border-[#355449]">
            <div className="flex items-center gap-1 lg:gap-1.5" aria-label={`Fənərlər: ${litCount} / 3`}>
              <LanternIcon litCount={litCount} />
              <div className="flex flex-col leading-none">
                <span className="hidden lg:inline text-[9px] text-[#9eb8aa] font-semibold">FƏNƏRLƏR</span>
                <span className="font-num text-[11px] lg:text-sm font-bold text-[#ffe28a]">{litCount}/3</span>
              </div>
            </div>

            <div className="w-px h-4 lg:h-5 bg-[#2f4b41]" aria-hidden="true" />

            <div
              className="flex items-center gap-1 lg:gap-1.5"
              data-testid="flies-counter"
              aria-label={`Milçəklər: ${hud.fliesCollected} / ${hud.totalFlies}`}
            >
              <span
                aria-hidden="true"
                className="w-3 h-3 lg:w-3.5 lg:h-3.5 rounded-full bg-gradient-to-tr from-[#d99212] via-[#ffda4a] to-[#fff5b8] shadow-[0_0_8px_rgba(255,214,74,0.8)] shrink-0"
              />
              <div className="flex flex-col leading-none">
                <span className="hidden lg:inline text-[9px] text-[#d9c47c] font-semibold">MİLÇƏKLƏR</span>
                <span className="font-num text-[11px] lg:text-sm font-bold text-[#ffe985]">
                  {hud.fliesCollected}/{hud.totalFlies}
                </span>
              </div>
            </div>

            <div className="hidden sm:block w-px h-4 lg:h-5 bg-[#2f4b41]" aria-hidden="true" />

            <div
              className="hidden sm:flex items-center gap-1 lg:gap-1.5"
              aria-label={`Böcəklər: ${hud.bugsCollected} / ${hud.totalBugs}`}
            >
              <BugIcon />
              <div className="flex flex-col leading-none">
                <span className="hidden lg:inline text-[9px] text-[#9eb8aa] font-semibold">BÖCƏK</span>
                <span className="font-num text-[11px] lg:text-sm font-bold text-[#f7f2dc]">
                  {hud.bugsCollected}/{hud.totalBugs}
                </span>
              </div>
            </div>

            <div className="hidden md:block w-px h-4 lg:h-5 bg-[#2f4b41]" aria-hidden="true" />

            <div
              className="hidden md:flex items-center gap-1 lg:gap-1.5"
              aria-label={`Mənzərələr: ${hud.vistasDiscovered} / ${hud.totalVistas}`}
            >
              <VistaIcon />
              <div className="flex flex-col leading-none">
                <span className="hidden lg:inline text-[9px] text-[#9eb8aa] font-semibold">MƏNZƏRƏ</span>
                <span className="font-num text-[11px] lg:text-sm font-bold text-[#8be6d8]">
                  {hud.vistasDiscovered}/{hud.totalVistas}
                </span>
              </div>
            </div>

            {(hud.waterCoolRemaining > 0 || hud.lavaCoolRemaining > 0) && (
              <>
                <div className="w-px h-5 bg-[#2f4b41]" aria-hidden="true" />
                <div
                  className="flex flex-col leading-none"
                  aria-label={`Soyuma vaxtı: ${Math.max(hud.waterCoolRemaining, hud.lavaCoolRemaining)} saniyə`}
                >
                  <span className="text-[9px] text-[#7ed6e6] font-semibold">SOYUMA</span>
                  <span className="font-num text-xs md:text-sm font-bold text-[#9cf0ff]">
                    {Math.max(hud.waterCoolRemaining, hud.lavaCoolRemaining)}s
                  </span>
                </div>
              </>
            )}
          </div>

          <button
            type="button"
            tabIndex={-1}
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleMute();
            }}
            aria-label={hud.muted ? 'Səsi aç (M)' : 'Səsi bağla (M)'}
            title={hud.muted ? 'Səsi aç (M)' : 'Səsi bağla (M)'}
            className="pointer-events-auto touch-none w-8 h-8 md:w-10 md:h-10 rounded-xl bg-[#12221e]/90 border border-[#355449] hover:bg-[#1d342e] text-[#f3ecd8] flex items-center justify-center transition-colors cursor-pointer shrink-0"
          >
            {hud.muted ? (
              <svg viewBox="0 0 24 24" className="w-4 h-4 md:w-5 md:h-5" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M11 5L6 9H2v6h4l5 4V5z" />
                <line x1="23" y1="9" x2="17" y2="15" />
                <line x1="17" y1="9" x2="23" y2="15" />
              </svg>
            ) : (
              <svg viewBox="0 0 24 24" className="w-4 h-4 md:w-5 md:h-5" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M11 5L6 9H2v6h4l5 4V5z" />
                <path d="M15.5 8.5a5 5 0 0 1 0 7" />
              </svg>
            )}
          </button>

          <button
            type="button"
            tabIndex={-1}
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.currentTarget.blur();
              onPause();
            }}
            aria-label="Fasilə (P)"
            title="Fasilə (P)"
            className="pointer-events-auto touch-none w-8 h-8 md:w-10 md:h-10 rounded-xl bg-[#12221e]/90 border border-[#355449] hover:bg-[#1d342e] text-[#f3ecd8] flex items-center justify-center transition-colors cursor-pointer shrink-0"
          >
            <svg viewBox="0 0 24 24" className="w-4 h-4 md:w-5 md:h-5" fill="currentColor">
              <rect x="6" y="5" width="4" height="14" rx="1" />
              <rect x="14" y="5" width="4" height="14" rx="1" />
            </svg>
          </button>
        </div>
      </div>
      )}

      {/* Achievement toast during mini-cinematic (positioned cleanly beneath top letterbox bar) */}
      {hud.phase === 'playing' && hud.cinematicActive && !portraitWarning && hud.achievementToastAz && (
        <div className="fixed top-11 md:top-14 left-1/2 -translate-x-1/2 px-3 w-full max-w-[min(92vw,420px)] flex justify-center pointer-events-none">
          <div
            data-testid="achievement-toast"
            role="status"
            className="inline-flex items-center gap-1.5 px-3 py-1 lg:px-4 lg:py-1.5 rounded-full bg-[#1a2216]/95 border border-[#f2c45a] text-[11px] lg:text-xs font-bold text-[#fff1bd] shadow-[0_6px_22px_rgba(8,18,14,0.8),0_0_14px_rgba(242,196,90,0.32)] text-center leading-tight max-w-full"
          >
            <MedalIcon unlocked={true} className="w-4 h-4 lg:w-5 lg:h-5 shrink-0" />
            <span className="truncate">Nailiyyət açıldı · {hud.achievementToastAz}</span>
          </div>
        </div>
      )}

      {/* Desktop bottom controls line */}
      {hud.phase === 'playing' && !hud.cinematicActive && (
        <div className="fixed bottom-3.5 left-1/2 -translate-x-1/2 pointer-events-none">
          <div className="desktop-controls-hint items-center text-xs text-[#e7f1ea] hud-text-stroke whitespace-nowrap">
            WASD Hərəkət · Siçan Baxış · Sol Klik / E Dil · Space Tullan / Süzül · Shift Sıxıl · V Mənzərə · Esc Fasilə
          </div>
        </div>
      )}

      {/* Touch / Mobile controls bar — ergonomically inset from corners in natural thumb arc */}
      {hud.phase === 'playing' && !hud.cinematicActive && !portraitWarning && (
        <div className="touch-controls-bar fixed inset-x-0 bottom-0 items-end justify-between pointer-events-none">
          <div
            ref={stickRef}
            data-testid="mobile-joystick"
            onPointerDown={handleStickDown}
            onPointerMove={handleStickMove}
            onPointerUp={handleStickUp}
            onPointerCancel={handleStickUp}
            className="mobile-joystick pointer-events-auto relative w-[104px] h-[104px] rounded-full bg-[#10201c]/78 border-2 border-[#5b8774]/85 shadow-[0_6px_22px_rgba(4,12,10,0.52)] flex items-center justify-center touch-none"
            aria-label="Hərəkət joystiki"
          >
            {/* Subtle cardinal thumb-guide ring & ticks */}
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-2.5 rounded-full border border-[#84b89f]/22"
            />
            <span
              aria-hidden="true"
              className="pointer-events-none absolute top-1.5 left-1/2 -translate-x-1/2 w-1 h-1 rounded-full bg-[#a8d4bc]/45"
            />
            <span
              aria-hidden="true"
              className="pointer-events-none absolute bottom-1.5 left-1/2 -translate-x-1/2 w-1 h-1 rounded-full bg-[#a8d4bc]/45"
            />
            <span
              aria-hidden="true"
              className="pointer-events-none absolute left-1.5 top-1/2 -translate-y-1/2 w-1 h-1 rounded-full bg-[#a8d4bc]/45"
            />
            <span
              aria-hidden="true"
              className="pointer-events-none absolute right-1.5 top-1/2 -translate-y-1/2 w-1 h-1 rounded-full bg-[#a8d4bc]/45"
            />
            <div
              className="w-11 h-11 rounded-full bg-[#5c9469]/95 border-2 border-[#d4eed0] shadow-[0_2px_10px_rgba(0,0,0,0.45)]"
              style={{ transform: `translate(${knobOffset.x}px, ${knobOffset.y}px)` }}
            />
          </div>

          <div className="mobile-action-cluster pointer-events-auto relative w-[206px] h-[138px] shrink-0">
            <button
              type="button"
              onPointerDown={handleSquashDown}
              onPointerMove={(e) => e.stopPropagation()}
              onPointerUp={handleSquashRelease}
              onPointerCancel={handleSquashRelease}
              onLostPointerCapture={handleSquashRelease}
              aria-pressed={hud.isSquashed}
              className={`absolute left-0 bottom-2 touch-none w-[58px] h-[58px] rounded-full border-2 text-xs font-bold shadow-[0_5px_16px_rgba(4,12,10,0.52)] active:scale-95 transition-all ${
                hud.isSquashed
                  ? 'bg-[#54a664] border-[#dcffbe] text-[#0e1f14] ring-2 ring-[#a8eb86]/75 shadow-[0_0_14px_rgba(130,224,116,0.7)] scale-95'
                  : 'bg-[#2a4a38]/90 border-[#75b085] text-[#eef6ec]'
              }`}
            >
              Sıxıl
            </button>

            <button
              type="button"
              onPointerDown={(e) => {
                e.stopPropagation();
                e.preventDefault();
                onMobileTongue();
              }}
              onPointerMove={(e) => e.stopPropagation()}
              onPointerUp={(e) => e.stopPropagation()}
              onPointerCancel={(e) => e.stopPropagation()}
              className={`absolute right-[78px] bottom-[50px] touch-none w-[66px] h-[66px] rounded-full border-2 text-sm font-bold shadow-[0_5px_18px_rgba(4,12,10,0.55)] active:scale-95 transition-all ${
                hud.targetLabelAz
                  ? 'tongue-lock-pulse bg-[#de4782] border-[#ffe399] text-[#ffffff] ring-2 ring-[#ff9ec4]/85'
                  : 'bg-[#b53f6c]/92 border-[#f79ec0] text-[#fff2f7]'
              }`}
            >
              Dil
              {hud.targetLabelAz && (
                <span
                  aria-hidden="true"
                  className="absolute -top-0.5 -right-0.5 w-3.5 h-3.5 rounded-full bg-[#ffe399] border-2 border-[#2e1726] shadow-[0_0_8px_rgba(255,227,153,0.95)]"
                />
              )}
            </button>

            <button
              type="button"
              onPointerDown={handleJumpDown}
              onPointerMove={(e) => e.stopPropagation()}
              onPointerUp={handleJumpRelease}
              onPointerCancel={handleJumpRelease}
              onLostPointerCapture={handleJumpRelease}
              aria-pressed={hud.isGliding}
              className={`absolute right-0 bottom-4 touch-none w-[76px] h-[76px] rounded-full border-2 text-[11px] leading-tight font-bold shadow-[0_6px_20px_rgba(4,12,10,0.58)] active:scale-95 px-1 transition-all ${
                hud.isGliding
                  ? 'bg-[#f8c94e] border-[#fff7c9] text-[#141f1b] ring-2 ring-[#ffe484]/90 shadow-[0_0_18px_rgba(255,220,115,0.9)] scale-105'
                  : 'bg-[#e09128]/94 border-[#ffe099] text-[#141f1b]'
              }`}
            >
              {hud.isGliding ? 'Süzül' : 'Tullan / Süzül'}
            </button>
          </div>
        </div>
      )}

      {/* Pause Modal */}
      {hud.phase === 'paused' && (
        <div className="fixed inset-0 z-30 pointer-events-auto bg-[#0a1412]/76 flex items-center justify-center p-3 md:p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Fasilə"
            className="w-full max-w-sm max-h-[90vh] overflow-y-auto rounded-2xl bg-[#142521] border border-[#3a5c4f] p-4 md:p-6 shadow-2xl text-center"
          >
            <h2 className="font-display text-2xl md:text-3xl font-bold text-[#f7f1df]">Fasilə</h2>
            <p className="mt-1 text-xs md:text-sm text-[#a9c2b4]">{hud.zoneNameAz}</p>

            <div className="mt-3 md:mt-4 grid grid-cols-4 gap-1.5 py-2 md:py-2.5 border-y border-[#273f37]">
              <div>
                <div className="text-[10px] md:text-[11px] text-[#94b0a1]">Fənərlər</div>
                <div className="font-num text-sm md:text-base font-bold text-[#ffe28a]">{litCount}/3</div>
              </div>
              <div>
                <div className="text-[10px] md:text-[11px] text-[#94b0a1]">Böcəklər</div>
                <div className="font-num text-sm md:text-base font-bold text-[#f5efe0]">
                  {hud.bugsCollected}/{hud.totalBugs}
                </div>
              </div>
              <div>
                <div className="text-[10px] md:text-[11px] text-[#94b0a1]">Mənzərə</div>
                <div className="font-num text-sm md:text-base font-bold text-[#8be6d8]">
                  {hud.vistasDiscovered}/{hud.totalVistas}
                </div>
              </div>
              <div>
                <div className="text-[10px] md:text-[11px] text-[#94b0a1]">Vaxt</div>
                <div className="font-num text-sm md:text-base font-bold text-[#f5efe0]">
                  {formatDuration(hud.elapsedSec)}
                </div>
              </div>
            </div>

            <div className="mt-3 text-left">
              <div className="text-[11px] font-semibold text-[#9eb8aa] mb-1.5 text-center">
                Qrafika Keyfiyyəti
              </div>
              <div className="grid grid-cols-3 gap-1.5" role="group" aria-label="Qrafika Keyfiyyəti">
                {GRAPHICS_QUALITY_OPTIONS.map((opt) => {
                  const active = hud.graphicsQuality === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      data-testid={`graphics-quality-${opt.value}`}
                      aria-pressed={active}
                      onClick={(e) => {
                        e.currentTarget.blur();
                        onSelectGraphicsQuality(opt.value);
                      }}
                      className={`py-1.5 px-2 rounded-lg text-xs border transition-all cursor-pointer ${
                        active
                          ? 'bg-[#e69a2e] border-[#ffd88a] text-[#111c18] font-bold shadow-sm'
                          : 'bg-[#1a302a] hover:bg-[#234038] border-[#35564a] text-[#cde0d5] font-medium'
                      }`}
                    >
                      {opt.labelAz}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="mt-2.5 text-left">
              <div className="text-[11px] font-semibold text-[#9eb8aa] mb-1.5 text-center">
                Kamera Həssaslığı
              </div>
              <div className="grid grid-cols-3 gap-1.5" role="group" aria-label="Kamera Həssaslığı">
                {CAMERA_SENSITIVITY_OPTIONS.map((opt) => {
                  const active = hud.cameraSensitivity === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      data-testid={`cam-sens-${opt.value}`}
                      aria-pressed={active}
                      onClick={(e) => {
                        e.currentTarget.blur();
                        onSelectCameraSensitivity(opt.value);
                      }}
                      className={`py-1.5 px-2 rounded-lg text-xs border transition-all cursor-pointer ${
                        active
                          ? 'bg-[#e69a2e] border-[#ffd88a] text-[#111c18] font-bold shadow-sm'
                          : 'bg-[#1a302a] hover:bg-[#234038] border-[#35564a] text-[#cde0d5] font-medium'
                      }`}
                    >
                      {opt.labelAz}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="mt-2.5 text-left" data-testid="pause-achievements">
              <div className="text-[11px] font-semibold text-[#9eb8aa] mb-1.5 text-center">
                Nailiyyətlər (
                <span className="font-num text-[#ffe28a]">
                  {hud.unlockedAchievements.length}/{ACHIEVEMENTS.length}
                </span>
                )
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {ACHIEVEMENTS.map((ach) => {
                  const unlocked = unlockedAchievementSet.has(ach.id);
                  return (
                    <div
                      key={ach.id}
                      data-testid={`achievement-badge-${ach.id}`}
                      data-unlocked={unlocked ? 'true' : 'false'}
                      title={ach.descAz}
                      className={`flex items-center gap-1.5 px-2 py-1.5 rounded-lg border text-[11px] leading-tight transition-colors ${
                        unlocked
                          ? 'bg-[#2a2716]/90 border-[#e0b24d] text-[#ffeaa3] font-semibold shadow-[0_0_10px_rgba(224,178,77,0.18)]'
                          : 'bg-[#162823]/80 border-[#2b453c] text-[#83a194] font-medium'
                      }`}
                    >
                      <MedalIcon unlocked={unlocked} className="w-4 h-4 shrink-0" />
                      <span className="truncate">{ach.titleAz}</span>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="mt-3 lg:mt-4 flex flex-col gap-1.5 lg:gap-2">
              <button
                type="button"
                onClick={onResume}
                className="w-full py-2 lg:py-2.5 rounded-xl bg-[#e69a2e] hover:bg-[#f0a83e] text-[#111c18] font-bold text-sm cursor-pointer"
              >
                Davam Et
              </button>
              <button
                type="button"
                onClick={onRestart}
                className="w-full py-2 rounded-xl bg-[#1f3630] hover:bg-[#28453d] text-[#eaf2ec] font-semibold text-sm border border-[#395b4e] cursor-pointer"
              >
                Yenidən Başla
              </button>
              {!isFileProtocol && (
                <a
                  href="/ucmertebeli-qurbagalar.html"
                  download="ucmertebeli-qurbagalar.html"
                  className="w-full py-2 rounded-xl bg-[#1a302a] hover:bg-[#234038] text-[#d9ebe0] font-semibold text-sm border border-[#35564a] text-center block"
                >
                  Son Versiyanı Yüklə (.html)
                </a>
              )}
              <button
                type="button"
                onClick={onReturnTitle}
                className="w-full py-1.5 lg:py-2 rounded-xl text-[#aec6b8] hover:text-[#f5efe0] font-medium text-sm cursor-pointer"
              >
                Başlanğıc Ekranı
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Defeat Modal */}
      {hud.phase === 'defeat' && (
        <div className="fixed inset-0 z-30 pointer-events-auto bg-[#0c1211]/80 flex items-center justify-center p-3 md:p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Qığılcım Söndü"
            className="w-full max-w-sm max-h-[90vh] overflow-y-auto rounded-2xl bg-[#1a2220] border border-[#6e3a34] p-4 md:p-6 shadow-2xl text-center"
          >
            <h2 className="font-display text-2xl md:text-3xl font-bold text-[#f7d8cc]">Qığılcım Söndü</h2>
            <p className="mt-1.5 md:mt-2 text-xs md:text-sm text-[#c7b7b0]">
              Üç qurbağa dincəlib yenidən yola çıxmağa hazırdır.
            </p>

            <div className="mt-3.5 md:mt-5 grid grid-cols-2 gap-3 py-2.5 md:py-3 border-y border-[#382d2b]">
              <div>
                <div className="text-[11px] text-[#b8a59e]">Yanan Fənərlər</div>
                <div className="font-num text-lg md:text-xl font-bold text-[#ffe28a]">{litCount}/3</div>
              </div>
              <div>
                <div className="text-[11px] text-[#b8a59e]">Parıldayan Böcəklər</div>
                <div className="font-num text-lg md:text-xl font-bold text-[#f5efe0]">
                  {hud.bugsCollected}/{hud.totalBugs}
                </div>
              </div>
            </div>

            <div className="mt-4 md:mt-6 flex flex-col gap-2">
              {hud.savedRun ? (
                <>
                  <button
                    type="button"
                    data-start="true"
                    onClick={onContinue}
                    className="w-full py-2.5 md:py-3 rounded-xl bg-[#e69a2e] hover:bg-[#f0a83e] text-[#111c18] font-bold text-sm cursor-pointer"
                  >
                    Son Keçiddən Davam
                  </button>
                  <button
                    type="button"
                    onClick={onRestart}
                    className="w-full py-2 md:py-2.5 rounded-xl bg-[#243430] hover:bg-[#2d423d] text-[#eaf2ec] font-semibold text-sm border border-[#445c55] cursor-pointer"
                  >
                    Yenidən Başla
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  data-start="true"
                  onClick={onRestart}
                  className="w-full py-2.5 md:py-3 rounded-xl bg-[#e69a2e] hover:bg-[#f0a83e] text-[#111c18] font-bold text-sm cursor-pointer"
                >
                  Yenidən Cəhd Et
                </button>
              )}
              <button
                type="button"
                onClick={onReturnTitle}
                className="w-full py-2 md:py-2.5 rounded-xl text-[#b8c4bc] hover:text-[#f5efe0] font-medium text-sm cursor-pointer"
              >
                Başlanğıc Ekranı
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Victory Modal */}
      {hud.phase === 'victory' && (
        <div className="fixed inset-0 z-30 pointer-events-auto bg-[#0c1916]/78 flex items-center justify-center p-3 md:p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Ada İşıqlandı"
            className="w-full max-w-md max-h-[90vh] overflow-y-auto rounded-2xl bg-[#152923] border border-[#c99d4a] p-4 md:p-6 shadow-2xl text-center"
          >
            <h2 className="font-display text-2xl md:text-4xl font-bold text-[#ffe699]">Ada Yenidən İşıqlandı!</h2>
            <p className="mt-1.5 md:mt-2 text-xs md:text-sm text-[#d3e3d8]">
              Final Mayakı oyandı, duman çəkildi və üç qurbağanın qığılcımı bütün meşəni isitdi.
            </p>

            <div className="mt-3.5 md:mt-5 grid grid-cols-2 gap-2.5 py-2.5 md:py-3.5 border-y border-[#315246]">
              <div>
                <div className="text-[11px] text-[#9eb9aa]">Fənərlər</div>
                <div className="font-num text-base md:text-lg font-bold text-[#ffe28a]">3/3 + Mayak</div>
              </div>
              <div>
                <div className="text-[11px] text-[#9eb9aa]">Böcəklər</div>
                <div className="font-num text-base md:text-lg font-bold text-[#f7f2dc]">
                  {hud.bugsCollected}/{hud.totalBugs}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-[#9eb9aa]">Mənzərələr</div>
                <div className="font-num text-base md:text-lg font-bold text-[#8be6d8]">
                  {hud.vistasDiscovered}/{hud.totalVistas}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-[#9eb9aa]">Vaxt</div>
                <div className="font-num text-base md:text-lg font-bold text-[#f7f2dc]">
                  {formatDuration(hud.elapsedSec)}
                </div>
              </div>
            </div>

            <div className="mt-3 text-left" data-testid="victory-achievements">
              <div className="text-[11px] font-semibold text-[#9eb9aa] mb-1.5 text-center">
                Nailiyyətlər (
                <span className="font-num text-[#ffe28a]">
                  {hud.unlockedAchievements.length}/{ACHIEVEMENTS.length}
                </span>
                )
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {ACHIEVEMENTS.map((ach) => {
                  const unlocked = unlockedAchievementSet.has(ach.id);
                  return (
                    <div
                      key={ach.id}
                      data-testid={`victory-achievement-badge-${ach.id}`}
                      data-unlocked={unlocked ? 'true' : 'false'}
                      title={ach.descAz}
                      className={`flex items-center gap-1.5 px-2 py-1.5 rounded-lg border text-[11px] leading-tight transition-colors ${
                        unlocked
                          ? 'bg-[#2a2716]/90 border-[#e0b24d] text-[#ffeaa3] font-semibold shadow-[0_0_10px_rgba(224,178,77,0.18)]'
                          : 'bg-[#162823]/80 border-[#2b453c] text-[#83a194] font-medium'
                      }`}
                    >
                      <MedalIcon unlocked={unlocked} className="w-4 h-4 shrink-0" />
                      <span className="truncate">{ach.titleAz}</span>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="mt-3.5 md:mt-5 flex flex-col gap-2">
              <button
                type="button"
                onClick={onFreeExplore}
                className="w-full py-2.5 md:py-3 rounded-xl bg-[#e69a2e] hover:bg-[#f0a83e] text-[#111c18] font-bold text-sm cursor-pointer"
              >
                Sərbəst Kəşfiyyat
              </button>
              <button
                type="button"
                data-start="true"
                onClick={onRestart}
                className="w-full py-2 md:py-2.5 rounded-xl bg-[#1f3831] hover:bg-[#294840] text-[#eaf2ec] font-semibold text-sm border border-[#416859] cursor-pointer"
              >
                Yenidən Başla
              </button>
            </div>
          </div>
        </div>
      )}

      {portraitOverlay}
    </div>
  );
};
