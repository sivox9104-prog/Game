import React from 'react';

export function SunshardTitleEmblem() {
  return (
    <svg
      viewBox="0 0 540 148"
      className="w-[340px] sm:w-[440px] md:w-[500px] h-auto drop-shadow-[0_6px_0_rgba(35,32,27,0.32)]"
      role="img"
      aria-label="SUNSHARD"
    >
      {/* Sun-compass crest behind lettering */}
      <g transform="translate(270 52)">
        <circle r="44" fill="#E08E1B" fillOpacity="0.22" stroke="#23201B" strokeWidth="2.5" />
        <path
          d="M0 -56 L8 -38 L0 -32 L-8 -38 Z"
          fill="#E08E1B"
          stroke="#23201B"
          strokeWidth="2.2"
        />
        <path
          d="M42 -36 L34 -18 L24 -22 L30 -32 Z"
          fill="#D19A36"
          stroke="#23201B"
          strokeWidth="2"
        />
        <path
          d="M-42 -36 L-34 -18 L-24 -22 L-30 -32 Z"
          fill="#D19A36"
          stroke="#23201B"
          strokeWidth="2"
        />
        <circle r="28" fill="none" stroke="#8C6226" strokeWidth="1.5" strokeDasharray="6 4" />
      </g>

      {/* Carved slate ribbon plaque */}
      <path
        d="M36 58 L504 58 L488 122 L52 122 Z"
        fill="#2A2621"
        stroke="#E08E1B"
        strokeWidth="3"
      />
      <path
        d="M48 66 L492 66 L480 114 L60 114 Z"
        fill="none"
        stroke="#8F6A30"
        strokeWidth="1.2"
        strokeOpacity="0.65"
      />

      {/* Side shard inlays */}
      <path d="M18 90 L38 78 L46 90 L38 102 Z" fill="#1F7A8C" stroke="#23201B" strokeWidth="2.5" />
      <path d="M522 90 L502 78 L494 90 L502 102 Z" fill="#1F7A8C" stroke="#23201B" strokeWidth="2.5" />

      {/* Title lettering */}
      <text
        x="270"
        y="104"
        textAnchor="middle"
        fill="#F6E9C8"
        fontFamily="Cinzel, Georgia, serif"
        fontWeight="700"
        fontSize="50"
        letterSpacing="8"
      >
        SUNSHARD
      </text>
    </svg>
  );
}

export function VitalitySocket({ state }: { state: 'full' | 'damaged' | 'empty' }) {
  return (
    <svg viewBox="0 0 28 28" className="w-7 h-7 sm:w-8 sm:h-8 shrink-0" aria-hidden="true">
      {/* Outer dark carved stone hex */}
      <polygon
        points="14,2 25,8 25,20 14,26 3,20 3,8"
        fill="#23201B"
        stroke="#171411"
        strokeWidth="1.5"
      />
      {/* Inner recessed socket */}
      <polygon
        points="14,4.8 22.5,9.5 22.5,18.5 14,23.2 5.5,18.5 5.5,9.5"
        fill={state === 'empty' ? '#3E362E' : state === 'damaged' ? '#C8372D' : '#E08E1B'}
      />
      {/* Top sunlit bevel */}
      {state !== 'empty' && (
        <polygon
          points="14,5.4 21.8,9.8 14,13.8 6.2,9.8"
          fill={state === 'damaged' ? '#F29A8E' : '#FAD988'}
          fillOpacity="0.88"
        />
      )}
      {/* Structural crack line when damaged */}
      {state === 'damaged' && (
        <path
          d="M11 7 L15 14 L12 18 L16 22"
          fill="none"
          stroke="#23201B"
          strokeWidth="2"
          strokeLinecap="round"
        />
      )}
      {/* Hollow inner notch when empty */}
      {state === 'empty' && (
        <polygon
          points="14,8.5 19,11.2 19,16.8 14,19.5 9,16.8 9,11.2"
          fill="#2B251F"
        />
      )}
    </svg>
  );
}

export function MuteIcon({ muted }: { muted: boolean }) {
  return (
    <svg viewBox="0 0 24 24" className="w-4.5 h-4.5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
      <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" fill="currentColor" fillOpacity="0.18" />
      {muted ? (
        <>
          <line x1="22" y1="9" x2="16" y2="15" />
          <line x1="16" y1="9" x2="22" y2="15" />
        </>
      ) : (
        <>
          <path d="M15.5 8.5a5 5 0 0 1 0 7" />
          <path d="M19 5a9 9 0 0 1 0 14" />
        </>
      )}
    </svg>
  );
}

export function PauseIcon() {
  return (
    <svg viewBox="0 0 24 24" className="w-4.5 h-4.5" fill="currentColor">
      <rect x="6" y="4.5" width="4.5" height="15" rx="1" />
      <rect x="13.5" y="4.5" width="4.5" height="15" rx="1" />
    </svg>
  );
}

export function RestartIcon() {
  return (
    <svg viewBox="0 0 24 24" className="w-4.5 h-4.5" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round">
      <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
      <polyline points="3 3 3 8 8 8" />
    </svg>
  );
}
