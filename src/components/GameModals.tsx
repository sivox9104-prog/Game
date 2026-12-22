import React from 'react';
import { GameSettings, RunSummary } from '../game/types';

interface PauseModalProps {
  settings: GameSettings;
  onResume: () => void;
  onRestart: () => void;
  onTitle: () => void;
  onUpdateSettings: (patch: Partial<GameSettings>) => void;
}

export function PauseModal({
  settings,
  onResume,
  onRestart,
  onTitle,
  onUpdateSettings,
}: PauseModalProps) {
  return (
    <div
      className="fixed inset-0 z-20 flex items-center justify-center bg-[#1E1914]/62 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pause-title"
    >
      <div className="w-full max-w-sm bg-[#2A2621] text-[#F6E9C8] border-2 border-[#B88435] shadow-[0_14px_0_rgba(20,16,12,0.45)] p-6">
        <h2
          id="pause-title"
          className="text-2xl font-bold tracking-widest text-center text-[#F6E9C8] mb-5"
          style={{ fontFamily: 'var(--font-display)' }}
        >
          PAUSED
        </h2>

        {/* Accessibility & Audio Settings (from saved game-feel & audio-design skills) */}
        <div className="space-y-4 mb-6 pb-5 border-b border-[#6E5A44]/50">
          <div className="flex flex-col gap-1.5">
            <div className="flex justify-between text-xs font-semibold text-[#D6C5A5]">
              <label htmlFor="sfx-volume">SFX Volume</label>
              <span className="font-mono tabular-nums">
                {settings.muted ? 'MUTED' : `${Math.round(settings.sfxVolume * 100)}%`}
              </span>
            </div>
            <input
              id="sfx-volume"
              type="range"
              min={0}
              max={100}
              value={settings.muted ? 0 : Math.round(settings.sfxVolume * 100)}
              onChange={(e) => {
                const v = Number(e.target.value) / 100;
                onUpdateSettings({ sfxVolume: v, muted: v <= 0 });
              }}
              className="w-full accent-[#E08E1B]"
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <div className="flex justify-between text-xs font-semibold text-[#D6C5A5]">
              <label htmlFor="shake-strength">Screen Shake</label>
              <span className="font-mono tabular-nums">
                {Math.round(settings.shakeStrength * 100)}%
              </span>
            </div>
            <input
              id="shake-strength"
              type="range"
              min={0}
              max={100}
              value={Math.round(settings.shakeStrength * 100)}
              onChange={(e) =>
                onUpdateSettings({ shakeStrength: Number(e.target.value) / 100 })
              }
              className="w-full accent-[#E08E1B]"
            />
          </div>

          <label className="flex items-center justify-between text-xs font-semibold text-[#D6C5A5] cursor-pointer">
            <span>Reduce Flashing</span>
            <input
              type="checkbox"
              checked={settings.reduceFlashing}
              onChange={(e) => onUpdateSettings({ reduceFlashing: e.target.checked })}
              className="w-4 h-4 accent-[#1F7A8C]"
            />
          </label>
        </div>

        <div className="flex flex-col gap-2.5">
          <button
            type="button"
            autoFocus
            onClick={onResume}
            className="w-full py-2.5 px-5 bg-[#E08E1B] hover:bg-[#EDA02E] text-[#1D1813] font-bold tracking-wide text-sm border-2 border-[#1D1813] transition-colors whitespace-nowrap"
          >
            Resume
          </button>
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={onRestart}
              className="py-2 px-4 bg-[#3B342C] hover:bg-[#4B4237] text-[#F6E9C8] font-semibold text-sm border border-[#6E5A44] transition-colors whitespace-nowrap"
            >
              Restart
            </button>
            <button
              type="button"
              onClick={onTitle}
              className="py-2 px-4 bg-[#3B342C] hover:bg-[#4B4237] text-[#F6E9C8] font-semibold text-sm border border-[#6E5A44] transition-colors whitespace-nowrap"
            >
              Title
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

interface GameOverModalProps {
  summary: RunSummary;
  onRetry: () => void;
  onTitle: () => void;
}

export function GameOverModal({ summary, onRetry, onTitle }: GameOverModalProps) {
  return (
    <div
      className="fixed inset-0 z-20 flex items-center justify-center bg-[#1E1914]/66 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="gameover-title"
    >
      <div className="w-full max-w-md bg-[#2A2621] text-[#F6E9C8] border-2 border-[#B88435] shadow-[0_14px_0_rgba(20,16,12,0.5)] p-6">
        <div className="text-center mb-5">
          <h2
            id="gameover-title"
            className="text-3xl font-bold tracking-widest text-[#F6E9C8]"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            FALLEN
          </h2>
          {summary.isNewBest && (
            <p className="text-xs font-semibold tracking-wider text-[#F5B73B] mt-1">
              New Best Score
            </p>
          )}
        </div>

        {/* 3 crisp tabular stat tiles */}
        <div className="grid grid-cols-3 gap-3 mb-5">
          <div className="bg-[#1F1C18] border border-[#5A4B38] p-3 text-center">
            <div className="text-[11px] font-semibold tracking-wider uppercase text-[#B8A689]">
              Score
            </div>
            <div className="font-mono tabular-nums text-2xl font-bold text-[#F5B73B] mt-1">
              {Math.round(summary.score)}
            </div>
          </div>
          <div className="bg-[#1F1C18] border border-[#5A4B38] p-3 text-center">
            <div className="text-[11px] font-semibold tracking-wider uppercase text-[#B8A689]">
              Best
            </div>
            <div className="font-mono tabular-nums text-2xl font-bold text-[#F6E9C8] mt-1">
              {Math.round(summary.bestScore)}
            </div>
          </div>
          <div className="bg-[#1F1C18] border border-[#5A4B38] p-3 text-center">
            <div className="text-[11px] font-semibold tracking-wider uppercase text-[#B8A689]">
              Wave
            </div>
            <div className="font-mono tabular-nums text-2xl font-bold text-[#1F7A8C] mt-1">
              {summary.wave}
            </div>
          </div>
        </div>

        <p className="text-center text-xs text-[#C7B698] mb-6 tabular-nums">
          {summary.enemiesDefeated} defeated · {summary.deflects} deflected · {summary.shatters} shattered · {summary.elapsedSec}s
        </p>

        <div className="flex flex-col gap-2.5">
          <button
            type="button"
            autoFocus
            data-start="true"
            onClick={onRetry}
            className="w-full py-3 px-6 bg-[#E08E1B] hover:bg-[#EDA02E] text-[#1D1813] font-bold tracking-wide text-sm border-2 border-[#1D1813] transition-colors whitespace-nowrap"
          >
            Try Again
          </button>
          <button
            type="button"
            onClick={onTitle}
            className="w-full py-2 px-4 bg-[#3B342C] hover:bg-[#4B4237] text-[#F6E9C8] font-semibold text-sm border border-[#6E5A44] transition-colors whitespace-nowrap"
          >
            Title
          </button>
        </div>
      </div>
    </div>
  );
}
