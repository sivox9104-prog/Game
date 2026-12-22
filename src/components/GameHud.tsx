import React from 'react';
import { HudSnapshot } from '../game/types';
import { MuteIcon, PauseIcon, RestartIcon, VitalitySocket } from './SunshardArt';

interface GameHudProps {
  hud: HudSnapshot;
  onToggleMute: () => void;
  onTogglePause: () => void;
  onRestart: () => void;
}

export function GameHud({ hud, onToggleMute, onTogglePause, onRestart }: GameHudProps) {
  return (
    <div
      className="fixed inset-0 pointer-events-none z-10 flex flex-col justify-between p-4 sm:p-5"
      aria-live="polite"
    >
      {/* Top Perimeter Clusters (>=85% unobstructed center playfield) */}
      <div className="flex items-start justify-between gap-4">
        {/* Top-Left: Vitality Hearth Sockets + Wave Numeral */}
        <div className="flex flex-col gap-1.5">
          <div
            className="flex items-center gap-1"
            role="status"
            aria-label={`Health ${hud.hp} of ${hud.maxHp}`}
            data-testid="hud-hp"
          >
            {Array.from({ length: hud.maxHp }).map((_, idx) => {
              const state =
                idx < hud.hp
                  ? 'full'
                  : hud.damagedSlot === idx
                    ? 'damaged'
                    : 'empty';
              return <VitalitySocket key={idx} state={state} />;
            })}
          </div>
          <div className="flex items-baseline gap-2 pl-0.5">
            <span className="hud-kicker text-[11px] font-bold uppercase">
              Wave
            </span>
            <span
              className="hud-numeral text-2xl font-bold leading-none text-[#F6E9C8]"
              data-testid="hud-wave"
            >
              {hud.wave}
            </span>
            <span className="hud-kicker text-xs font-semibold normal-case tracking-normal">
              · {hud.enemiesLeft} left
            </span>
          </div>
        </div>

        {/* Top-Center: Transient Wave Announcement */}
        {hud.waveBanner && (
          <div className="mt-1 px-4 py-1 text-center">
            <p
              className="hud-numeral text-3xl sm:text-4xl font-bold tracking-wider text-[#F6E9C8]"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              {hud.waveBanner}
            </p>
          </div>
        )}

        {/* Top-Right: Score / Combo Display + Utility Square Icon Buttons */}
        <div className="flex items-start gap-3">
          <div className="flex flex-col items-end">
            <div className="flex items-baseline gap-2">
              <span className="hud-kicker text-[11px] font-bold uppercase">
                Score
              </span>
              <span
                className="hud-numeral text-3xl font-bold leading-none text-[#F6E9C8]"
                data-testid="hud-score"
              >
                {Math.round(hud.score)}
              </span>
            </div>
            {hud.combo > 1 && (
              <div className="flex items-center gap-2 mt-1">
                <span className="hud-numeral text-sm font-bold text-[#F5B73B]">
                  {hud.combo}x
                </span>
                <div className="w-16 h-1.5 bg-[#23201B]/80 overflow-hidden">
                  <div
                    className="h-full bg-[#1F7A8C] origin-left"
                    style={{ transform: `scaleX(${hud.comboTimerRatio})` }}
                  />
                </div>
              </div>
            )}
          </div>

          <div className="flex items-center gap-1.5 pointer-events-auto">
            <button
              type="button"
              tabIndex={-1}
              aria-label={hud.muted ? 'Unmute audio (M)' : 'Mute audio (M)'}
              onClick={(e) => {
                e.currentTarget.blur();
                onToggleMute();
              }}
              className="w-9 h-9 flex items-center justify-center bg-[#2A2621]/92 text-[#F6E9C8] border-2 border-[#B88435] hover:bg-[#3A332B] active:scale-95 transition-transform"
            >
              <MuteIcon muted={hud.muted} />
            </button>
            <button
              type="button"
              tabIndex={-1}
              aria-label="Pause game (P)"
              onClick={(e) => {
                e.currentTarget.blur();
                onTogglePause();
              }}
              className="w-9 h-9 flex items-center justify-center bg-[#2A2621]/92 text-[#F6E9C8] border-2 border-[#B88435] hover:bg-[#3A332B] active:scale-95 transition-transform"
            >
              <PauseIcon />
            </button>
            <button
              type="button"
              tabIndex={-1}
              aria-label="Restart run (R)"
              onClick={(e) => {
                e.currentTarget.blur();
                onRestart();
              }}
              className="w-9 h-9 flex items-center justify-center bg-[#2A2621]/92 text-[#F6E9C8] border-2 border-[#B88435] hover:bg-[#3A332B] active:scale-95 transition-transform"
            >
              <RestartIcon />
            </button>
          </div>
        </div>
      </div>

      {/* Bottom Safe Margin: Flat Fading Control Hint */}
      <div
        className={`flex justify-center transition-opacity duration-500 ${
          hud.hintVisible ? 'opacity-90' : 'opacity-0'
        }`}
      >
        <p className="hint-text text-xs sm:text-[13px] font-semibold tracking-wide whitespace-nowrap">
          WASD Move · Click / Space Slash · Shift Dash · Esc Pause
        </p>
      </div>
    </div>
  );
}
