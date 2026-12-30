import React from 'react';

interface CompassStripProps {
  compassYaw: number;
  objectiveBearing: number | null;
}

const COMPASS_TICKS: ReadonlyArray<{ label: string; angle: number; major: boolean }> = [
  { label: 'Ş', angle: 0, major: true },
  { label: '·', angle: Math.PI * 0.25, major: false },
  { label: 'Şq', angle: Math.PI * 0.5, major: true },
  { label: '·', angle: Math.PI * 0.75, major: false },
  { label: 'C', angle: Math.PI, major: true },
  { label: '·', angle: -Math.PI * 0.75, major: false },
  { label: 'Q', angle: -Math.PI * 0.5, major: true },
  { label: '·', angle: -Math.PI * 0.25, major: false },
];

function wrapAngle(rad: number): number {
  let a = rad;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

export const CompassStrip: React.FC<CompassStripProps> = ({ compassYaw, objectiveBearing }) => {
  const halfFov = Math.PI * 0.58;
  let objPercent: number | null = null;
  let clampedDir = 0;

  if (objectiveBearing !== null) {
    const diff = wrapAngle(objectiveBearing - compassYaw);
    if (diff > halfFov) {
      objPercent = 95;
      clampedDir = 1;
    } else if (diff < -halfFov) {
      objPercent = 5;
      clampedDir = -1;
    } else {
      objPercent = 50 + (diff / halfFov) * 46;
    }
  }

  return (
    <div
      data-testid="compass-strip"
      aria-label="Kompas"
      className="relative w-full min-w-[84px] max-w-[144px] sm:max-w-[176px] lg:max-w-[248px] h-6 rounded-full bg-[#101f1b]/82 border border-[#3a5c4f]/80 overflow-hidden shadow-md select-none"
    >
      <div className="absolute top-0 left-1/2 -translate-x-1/2 w-0.5 h-1.5 bg-[#f7e7b4]/85 rounded-b" />

      {COMPASS_TICKS.map((tick) => {
        const rel = wrapAngle(tick.angle - compassYaw);
        if (Math.abs(rel) > halfFov) return null;
        const pct = 50 + (rel / halfFov) * 46;
        const isNorth = tick.label === 'Ş';
        return (
          <span
            key={tick.angle}
            style={{ left: `${pct.toFixed(1)}%` }}
            className={`absolute top-1/2 -translate-x-1/2 -translate-y-1/2 font-semibold leading-none ${
              tick.major
                ? isNorth
                  ? 'text-[11px] text-[#ffe184]'
                  : 'text-[10px] text-[#d5e5da]'
                : 'text-[10px] text-[#6a8a7b]'
            }`}
          >
            {tick.label}
          </span>
        );
      })}

      {objPercent !== null && (
        <span
          data-testid="compass-objective"
          style={{ left: `${objPercent.toFixed(1)}%` }}
          className="absolute bottom-0.5 -translate-x-1/2 flex items-center justify-center"
        >
          <span
            className={`block rounded-full bg-[#ffd35c] border border-[#fff7cf] shadow-[0_0_7px_rgba(255,215,100,0.95)] ${
              clampedDir !== 0 ? 'w-1.5 h-1.5 opacity-80' : 'w-2 h-2'
            }`}
          />
        </span>
      )}
    </div>
  );
};
