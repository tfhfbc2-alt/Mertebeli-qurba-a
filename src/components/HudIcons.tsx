import React from 'react';

export const HeartIcon: React.FC<{ filled: boolean; danger: boolean }> = ({ filled, danger }) => (
  <svg viewBox="0 0 28 28" className="w-5 h-5 md:w-6 md:h-6 shrink-0" aria-hidden="true">
    <path
      d="M14 24.4C13.4 24.4 4.2 18.2 3.2 11.4C2.5 6.8 6.0 3.6 9.8 4.2C11.8 4.5 13.2 5.9 14 7.4C14.8 5.9 16.2 4.5 18.2 4.2C22.0 3.6 25.5 6.8 24.8 11.4C23.8 18.2 14.6 24.4 14 24.4Z"
      fill={filled ? (danger ? '#e04538' : '#e85042') : '#1c2a26'}
      stroke="#0c1513"
      strokeWidth="2.2"
      strokeLinejoin="round"
    />
    {filled ? (
      <path
        d="M8.6 7.5C6.8 7.8 5.9 9.5 6.3 11.4"
        stroke="#ffd4c4"
        strokeWidth="1.9"
        strokeLinecap="round"
        fill="none"
      />
    ) : (
      <path
        d="M14 20.6C13.6 20.6 7.2 16.2 6.5 11.5C6.1 8.8 8.0 7.1 10.1 7.4C11.7 7.7 13.0 9.0 14 10.6C15.0 9.0 16.3 7.7 17.9 7.4C20.0 7.1 21.9 8.8 21.5 11.5C20.8 16.2 14.4 20.6 14 20.6Z"
        fill="#111b18"
      />
    )}
  </svg>
);

export const LanternIcon: React.FC<{ litCount: number }> = ({ litCount }) => {
  const lit = litCount > 0;
  return (
    <svg viewBox="0 0 28 28" className="w-5 h-5 md:w-6 md:h-6 shrink-0" aria-hidden="true">
      <path d="M7 9L14 4L21 9H7Z" fill="#7c877f" stroke="#0c1513" strokeWidth="1.8" strokeLinejoin="round" />
      <rect
        x="8.5"
        y="9"
        width="11"
        height="11"
        rx="1.5"
        fill={lit ? '#f7b749' : '#2a3834'}
        stroke="#0c1513"
        strokeWidth="1.8"
      />
      {lit && <circle cx="14" cy="14.5" r="3" fill="#fff3b0" />}
      <rect x="6.5" y="20" width="15" height="3.5" rx="1" fill="#637069" stroke="#0c1513" strokeWidth="1.8" />
    </svg>
  );
};

export const BugIcon: React.FC = () => (
  <svg viewBox="0 0 28 28" className="w-5 h-5 md:w-6 md:h-6 shrink-0" aria-hidden="true">
    <ellipse
      cx="9.2"
      cy="11"
      rx="4.5"
      ry="2.6"
      transform="rotate(-24 9.2 11)"
      fill="#f7f2cf"
      fillOpacity="0.82"
      stroke="#0c1513"
      strokeWidth="1.5"
    />
    <ellipse
      cx="18.8"
      cy="11"
      rx="4.5"
      ry="2.6"
      transform="rotate(24 18.8 11)"
      fill="#f7f2cf"
      fillOpacity="0.82"
      stroke="#0c1513"
      strokeWidth="1.5"
    />
    <ellipse cx="14" cy="16" rx="4.4" ry="5.5" fill="#ffd95a" stroke="#0c1513" strokeWidth="1.8" />
    <circle cx="14" cy="10.2" r="2.6" fill="#3a2c1c" stroke="#0c1513" strokeWidth="1.5" />
  </svg>
);

export const VistaIcon: React.FC = () => (
  <svg viewBox="0 0 28 28" className="w-5 h-5 md:w-6 md:h-6 shrink-0" aria-hidden="true">
    <circle cx="18.8" cy="8.2" r="3.1" fill="#f7c85c" stroke="#0c1513" strokeWidth="1.5" />
    <path
      d="M18.8 3.2V4.1M23.3 8.2H22.4M22.1 4.9L21.4 5.6"
      stroke="#ffe699"
      strokeWidth="1.3"
      strokeLinecap="round"
    />
    <path
      d="M10.5 21.5L17.4 12.2L24.5 21.5H10.5Z"
      fill="#267d78"
      stroke="#0c1513"
      strokeWidth="1.7"
      strokeLinejoin="round"
    />
    <path
      d="M3.5 21.5L10.8 10.6L18.2 21.5H3.5Z"
      fill="#4ab8ab"
      stroke="#0c1513"
      strokeWidth="1.7"
      strokeLinejoin="round"
    />
    <path
      d="M8.6 13.9L10.8 10.6L13.0 13.9L11.6 13.1L10.8 14.3L10.0 13.1L8.6 13.9Z"
      fill="#fff1b8"
    />
    <path d="M3 22.8H25" stroke="#f4be5e" strokeWidth="1.8" strokeLinecap="round" />
  </svg>
);

export const MedalIcon: React.FC<{ unlocked?: boolean; className?: string }> = ({
  unlocked = false,
  className = 'w-5 h-5 shrink-0',
}) => (
  <svg viewBox="0 0 28 28" className={className} aria-hidden="true">
    <path
      d="M8.2 3.2H12.4L14 10.2H10.6L8.2 3.2Z"
      fill={unlocked ? '#d95b38' : '#3a4a44'}
      stroke="#0c1513"
      strokeWidth="1.5"
      strokeLinejoin="round"
    />
    <path
      d="M19.8 3.2H15.6L14 10.2H17.4L19.8 3.2Z"
      fill={unlocked ? '#f08b36' : '#4a5b54'}
      stroke="#0c1513"
      strokeWidth="1.5"
      strokeLinejoin="round"
    />
    {unlocked && <circle cx="14" cy="17.2" r="9.4" fill="#ffd966" fillOpacity="0.28" />}
    <circle
      cx="14"
      cy="17.2"
      r="7.8"
      fill={unlocked ? '#f4b53a' : '#4a5953'}
      stroke="#0c1513"
      strokeWidth="1.7"
    />
    <circle
      cx="14"
      cy="17.2"
      r="5.8"
      fill={unlocked ? '#ffd863' : '#283631'}
      stroke={unlocked ? '#bf7b16' : '#3b4a44'}
      strokeWidth="1.1"
    />
    <polygon
      points="14,13.2 15.06,15.74 17.8,15.96 15.71,17.76 16.35,20.44 14,19.0 11.65,20.44 12.29,17.76 10.2,15.96 12.94,15.74"
      fill={unlocked ? '#fff8d1' : '#5f7068'}
      stroke={unlocked ? '#b87212' : '#182420'}
      strokeWidth="0.9"
      strokeLinejoin="round"
    />
    {unlocked && <circle cx="11.2" cy="13.8" r="0.9" fill="#fffce8" />}
  </svg>
);

export const FrogTowerEmblem: React.FC = () => (
  <svg viewBox="0 0 112 112" className="w-16 h-16 md:w-24 md:h-24 shrink-0" aria-hidden="true">
    <circle cx="56" cy="58" r="46" fill="#182b27" fillOpacity="0.84" stroke="#62946e" strokeWidth="2" />
    <ellipse cx="56" cy="84" rx="26" ry="15" fill="#547842" stroke="#0d1815" strokeWidth="2.5" />
    <ellipse cx="56" cy="86" rx="15" ry="8" fill="#a2b87a" />
    <path d="M40 76Q56 82 72 76" stroke="#3c6b36" strokeWidth="4" fill="none" strokeLinecap="round" />
    <circle cx="44" cy="72" r="4.6" fill="#e5d5a3" stroke="#0d1815" strokeWidth="2" />
    <circle cx="68" cy="72" r="4.6" fill="#e5d5a3" stroke="#0d1815" strokeWidth="2" />
    <circle cx="44.6" cy="72" r="2.2" fill="#131c1a" />
    <circle cx="67.4" cy="72" r="2.2" fill="#131c1a" />
    <ellipse cx="56" cy="59" rx="19" ry="12" fill="#2f9e98" stroke="#0d1815" strokeWidth="2.3" />
    <path d="M38 64Q56 70 74 64" stroke="#cf692d" strokeWidth="5.5" strokeLinecap="round" fill="none" />
    <rect x="61" y="65" width="6" height="9" rx="2" fill="#cf692d" stroke="#0d1815" strokeWidth="1.4" />
    <circle cx="46" cy="50" r="4.0" fill="#e5d5a3" stroke="#0d1815" strokeWidth="1.8" />
    <circle cx="66" cy="50" r="4.0" fill="#e5d5a3" stroke="#0d1815" strokeWidth="1.8" />
    <circle cx="46.5" cy="50" r="1.9" fill="#131c1a" />
    <circle cx="65.5" cy="50" r="1.9" fill="#131c1a" />
    <circle cx="85" cy="58" r="9.5" fill="#ffbe42" fillOpacity="0.28" />
    <polygon points="85,51 90,58 85,65 80,58" fill="#ffe680" stroke="#0d1815" strokeWidth="1.8" />
    <ellipse cx="56" cy="39" rx="13" ry="9.5" fill="#f4edd8" stroke="#0d1815" strokeWidth="2.2" />
    <circle cx="48.5" cy="33" r="3.4" fill="#e5d5a3" stroke="#0d1815" strokeWidth="1.6" />
    <circle cx="63.5" cy="33" r="3.4" fill="#e5d5a3" stroke="#0d1815" strokeWidth="1.6" />
    <circle cx="49" cy="33" r="1.6" fill="#131c1a" />
    <circle cx="63" cy="33" r="1.6" fill="#131c1a" />
    <path
      d="M37 29Q56 22 75 29Q67 33 56 31Q45 33 37 29Z"
      fill="#c94f2d"
      stroke="#0d1815"
      strokeWidth="1.8"
      strokeLinejoin="round"
    />
    <path d="M44 28Q56 17 68 28Z" fill="#7c5230" stroke="#0d1815" strokeWidth="2" strokeLinejoin="round" />
    <path d="M56 20L59 14" stroke="#5c3a20" strokeWidth="2.4" strokeLinecap="round" />
  </svg>
);
