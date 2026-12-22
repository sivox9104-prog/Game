import { useState } from 'react';
import { X, Play, RotateCcw, Swords, ShieldCheck, Smartphone, Download } from 'lucide-react';
import { ASSET_REGISTRY } from '../game3d/assetRegistry';
import { WEAPON_CATALOG, WEAPON_ORDER } from '../game3d/rules';
import { CityHudSnapshot, CitySettings, WeaponId } from '../game3d/types';
import { usePWAInstall } from './usePWAInstall';

export function CityLoadingScreen({ progress, label }: { progress: number; label: string }) {
  return (
    <div className="fixed inset-0 z-40 flex flex-col items-center justify-center bg-[#0c131d] text-[#f8fafc] px-6">
      <div className="w-full max-w-sm">
        <div className="text-center mb-6">
          <h1
            className="text-4xl font-bold tracking-[0.18em] text-[#f4b942] uppercase"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            Bayside
          </h1>
          <p className="text-xs tracking-[0.26em] uppercase text-[#94a3b8] mt-1">
            Loading 3D City Assets
          </p>
        </div>
        <div className="w-full h-2.5 bg-[#1e293b] border border-white/15 rounded-xs overflow-hidden">
          <div
            className="h-full bg-[#f4b942] transition-all duration-150"
            style={{ width: `${Math.max(4, Math.min(100, progress))}%` }}
          />
        </div>
        <div className="flex justify-between items-center mt-2 text-xs text-[#cbd5e1]">
          <span className="capitalize truncate pr-3">{label || 'Preparing city'}</span>
          <span className="hud-numeral font-bold text-[#f4b942]">{progress}%</span>
        </div>
      </div>
    </div>
  );
}

export function CityTitleOverlay({
  onPlay,
  onSwitchTo2D,
}: {
  onPlay: () => void;
  onSwitchTo2D: () => void;
}) {
  return (
    <div className="fixed inset-0 z-20 flex flex-col items-center justify-between py-8 sm:py-12 px-4 pointer-events-none">
      <div className="flex flex-col items-center text-center mt-2">
        <h1
          className="text-5xl sm:text-7xl font-black tracking-[0.22em] text-white uppercase"
          style={{
            fontFamily: 'var(--font-display)',
            WebkitTextStroke: '1.5px rgba(10,20,35,0.65)',
            textShadow: '0 4px 20px rgba(0,0,0,0.45)',
          }}
        >
          Bayside
        </h1>
        <p
          className="mt-1 text-[11px] sm:text-xs font-bold tracking-[0.34em] uppercase text-[#fff1c9]"
          style={{ textShadow: '0 2px 10px rgba(0,0,0,0.75)' }}
        >
          Coastal Open-World District
        </p>
      </div>

      <div className="flex flex-col items-center gap-3 pointer-events-auto mb-2">
        <div className="flex items-center gap-3">
          <button
            type="button"
            data-start="true"
            onClick={onPlay}
            className="flex items-center gap-2.5 px-10 py-3.5 bg-[#f4b942] hover:bg-[#fbca63] active:translate-y-0.5 text-[#0d121a] text-lg font-extrabold tracking-[0.14em] uppercase border-[3px] border-[#0d121a] shadow-[0_5px_0_#0d121a] transition-transform cursor-pointer"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            <Play className="w-5 h-5 fill-current" />
            Play
          </button>

          <button
            type="button"
            onClick={onSwitchTo2D}
            className="flex items-center gap-2 px-4 py-3.5 bg-[#0d121a]/90 hover:bg-[#1a2433] text-[#f8fafc] text-xs font-bold tracking-wider uppercase border-2 border-[#f4b942]/75 shadow-[0_4px_0_#0d121a] cursor-pointer"
          >
            <Swords className="w-4 h-4 text-[#f4b942]" />
            SUNSHARD 2D
          </button>

          <PWAInstallButton />
        </div>

        <p className="px-3 py-1 bg-[#0d121a]/72 text-[#f1f5f9] text-[11px] sm:text-xs font-semibold tracking-wide text-center rounded-xs">
          WASD Move · E Drive/Enter · Click Fire · 1-8 Weapons · Gyro &amp; Landscape Ready
        </p>
      </div>
    </div>
  );
}

export function PWAInstallButton() {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className="flex items-center gap-1.5 px-3.5 py-3.5 bg-[#16a34a] hover:bg-[#22c55e] text-[#0d121a] text-xs font-extrabold tracking-wider uppercase border-2 border-[#0d121a] shadow-[0_4px_0_#0d121a] cursor-pointer"
      >
        <Download className="w-4 h-4" />
        Install
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className="flex items-center gap-1.5 px-3.5 py-3.5 bg-[#0d121a]/90 text-[#f4b942] text-xs font-bold tracking-wider uppercase border-2 border-[#f4b942]/65 cursor-pointer"
        >
          <Download className="w-4 h-4" />
          Install iOS
        </button>
        {showIOSGuide && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 pointer-events-auto">
            <div className="w-full max-w-sm bg-[#111824] border-2 border-[#f4b942] text-[#f8fafc] p-5 text-left">
              <h3 className="text-base font-bold uppercase text-[#f4b942] mb-2">Install on iPhone / iPad</h3>
              <p className="text-xs text-[#cbd5e1] leading-relaxed mb-4">
                1. Tap the <strong>Share</strong> icon in Safari.<br />
                2. Scroll down and tap <strong>Add to Home Screen</strong>.
              </p>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="w-full py-2 bg-[#f4b942] text-[#0d121a] font-bold uppercase text-xs"
              >
                Close
              </button>
            </div>
          </div>
        )}
      </>
    );
  }
  return null;
}

export function WeaponInventoryModal({
  hud,
  onSelect,
  onClose,
}: {
  hud: CityHudSnapshot;
  onSelect: (id: WeaponId) => void;
  onClose: () => void;
}) {
  return (
    <div
      data-testid="weapon-inventory"
      className="fixed inset-0 z-40 flex items-center justify-center bg-[#090e16]/82 p-4"
    >
      <div className="w-full max-w-2xl bg-[#111824] border-2 border-[#f4b942]/75 text-[#f8fafc] p-5 shadow-[0_14px_40px_rgba(0,0,0,0.65)]">
        <div className="flex items-center justify-between mb-4 border-b border-white/15 pb-3">
          <div>
            <h2
              className="text-xl font-bold tracking-[0.12em] uppercase text-[#f4b942]"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              Weapon Loadout
            </h2>
            <p className="text-xs text-[#94a3b8]">Select a weapon slot (keys 1–8)</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 flex items-center justify-center border border-white/20 hover:border-[#f4b942] text-white cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
          {WEAPON_ORDER.map((id, idx) => {
            const def = WEAPON_CATALOG[id];
            const state = hud.weapons.find((w) => w.id === id);
            const active = hud.weaponId === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => {
                  onSelect(id);
                  onClose();
                }}
                className={`text-left p-3 border-2 transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#1c283a] border-[#f4b942]'
                    : 'bg-[#0c121c] border-white/15 hover:border-white/45'
                }`}
              >
                <div className="flex justify-between items-center text-[10px] font-bold text-[#94a3b8] mb-1">
                  <span>SLOT {idx + 1}</span>
                  {def.magSize > 0 && state && (
                    <span className="hud-numeral text-[#f4b942]">
                      {state.ammoInMag}/{state.reserveAmmo}
                    </span>
                  )}
                </div>
                <div className="text-sm font-bold text-white leading-tight">{def.name}</div>
                <div className="text-[11px] text-[#94a3b8] mt-0.5">{def.role}</div>
                {def.damage > 0 && (
                  <div className="flex gap-3 mt-2 text-[10px] hud-numeral text-[#cbd5e1]">
                    <span>DMG {def.damage}{def.pellets > 1 ? `×${def.pellets}` : ''}</span>
                    <span>{def.magSize > 0 ? `MAG ${def.magSize}` : 'MELEE'}</span>
                  </div>
                )}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

export function CityPauseModal({
  settings,
  onResume,
  onRestart,
  onUpdateSettings,
  onToggleGyro,
  onCalibrateGyro,
  onSwitchTo2D,
}: {
  settings: CitySettings;
  onResume: () => void;
  onRestart: () => void;
  onUpdateSettings: (patch: Partial<CitySettings>) => void;
  onToggleGyro: () => void;
  onCalibrateGyro: () => void;
  onSwitchTo2D: () => void;
}) {
  const [showAssets, setShowAssets] = useState(false);

  return (
    <div
      data-testid="city-pause-modal"
      className="fixed inset-0 z-40 flex items-center justify-center bg-[#090e16]/84 p-4"
    >
      <div className="w-full max-w-lg max-h-[90vh] overflow-y-auto bg-[#111824] border-2 border-[#f4b942]/75 text-[#f8fafc] p-5 shadow-[0_16px_44px_rgba(0,0,0,0.7)]">
        <div className="flex items-center justify-between border-b border-white/15 pb-3 mb-4">
          <h2
            className="text-2xl font-bold tracking-[0.14em] uppercase text-[#f4b942]"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            Paused
          </h2>
          <button
            type="button"
            onClick={onResume}
            className="w-9 h-9 flex items-center justify-center border border-white/20 hover:border-[#f4b942] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {!showAssets ? (
          <>
            <div className="grid grid-cols-2 gap-2.5 mb-5">
              <button
                type="button"
                onClick={onResume}
                className="flex items-center justify-center gap-2 py-2.5 bg-[#f4b942] text-[#0d121a] font-bold uppercase tracking-wider text-xs border-2 border-[#0d121a] cursor-pointer"
              >
                <Play className="w-4 h-4 fill-current" />
                Resume
              </button>
              <button
                type="button"
                onClick={onRestart}
                className="flex items-center justify-center gap-2 py-2.5 bg-[#1e293b] text-white font-bold uppercase tracking-wider text-xs border border-white/25 hover:border-[#f4b942] cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                Respawn
              </button>
            </div>

            <div className="space-y-4 text-xs">
              <div>
                <div className="flex justify-between mb-1.5 font-semibold text-[#cbd5e1] uppercase tracking-wider">
                  <span>Graphics Quality</span>
                </div>
                <div className="grid grid-cols-4 gap-2">
                  {(['low', 'medium', 'high', 'ultra'] as const).map((q) => (
                    <button
                      key={q}
                      type="button"
                      onClick={() => onUpdateSettings({ graphics: q })}
                      className={`py-2 uppercase font-bold border cursor-pointer ${
                        settings.graphics === q
                          ? 'bg-[#f4b942] text-[#0d121a] border-[#f4b942]'
                          : 'bg-[#0c121c] text-[#cbd5e1] border-white/15'
                      }`}
                    >
                      {q}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="flex justify-between mb-1.5 font-semibold text-[#cbd5e1] uppercase tracking-wider">
                  <span>Time of Day</span>
                </div>
                <div className="grid grid-cols-4 gap-2">
                  {(['cycle', 'day', 'sunset', 'night'] as const).map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => onUpdateSettings({ timeOfDay: t })}
                      className={`py-2 uppercase font-bold border cursor-pointer ${
                        settings.timeOfDay === t
                          ? 'bg-[#f4b942] text-[#0d121a] border-[#f4b942]'
                          : 'bg-[#0c121c] text-[#cbd5e1] border-white/15'
                      }`}
                    >
                      {t}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="flex justify-between mb-1.5 font-semibold text-[#cbd5e1] uppercase tracking-wider">
                  <span>Weather</span>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {(['clear', 'cloudy', 'rain'] as const).map((w) => (
                    <button
                      key={w}
                      type="button"
                      onClick={() => onUpdateSettings({ weather: w })}
                      className={`py-2 uppercase font-bold border cursor-pointer ${
                        settings.weather === w
                          ? 'bg-[#f4b942] text-[#0d121a] border-[#f4b942]'
                          : 'bg-[#0c121c] text-[#cbd5e1] border-white/15'
                      }`}
                    >
                      {w}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="flex justify-between mb-1.5 font-semibold text-[#cbd5e1] uppercase tracking-wider">
                  <span>Touch Controls</span>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {(['auto', 'on', 'off'] as const).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => onUpdateSettings({ touchControlsMode: m })}
                      className={`py-2 uppercase font-bold border cursor-pointer ${
                        settings.touchControlsMode === m
                          ? 'bg-[#f4b942] text-[#0d121a] border-[#f4b942]'
                          : 'bg-[#0c121c] text-[#cbd5e1] border-white/15'
                      }`}
                    >
                      {m}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="flex justify-between mb-1 text-[#cbd5e1] font-semibold">
                  <span>Camera Sensitivity</span>
                  <span className="hud-numeral text-[#f4b942]">{settings.cameraSensitivity.toFixed(1)}×</span>
                </div>
                <input
                  type="range"
                  min={0.4}
                  max={2.0}
                  step={0.1}
                  value={settings.cameraSensitivity}
                  onChange={(e) => onUpdateSettings({ cameraSensitivity: parseFloat(e.target.value) })}
                  className="w-full accent-[#f4b942]"
                />
              </div>

              <div>
                <div className="flex justify-between mb-1 text-[#cbd5e1] font-semibold">
                  <span>Sound Volume</span>
                  <span className="hud-numeral text-[#f4b942]">{Math.round(settings.sfxVolume * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={settings.sfxVolume}
                  onChange={(e) => onUpdateSettings({ sfxVolume: parseFloat(e.target.value) })}
                  className="w-full accent-[#f4b942]"
                />
              </div>

              <div className="pt-2 border-t border-white/10 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-1.5 font-semibold text-[#cbd5e1] uppercase tracking-wider">
                    <Smartphone className="w-3.5 h-3.5 text-[#f4b942]" />
                    Gyroscope Aim &amp; Steer
                  </span>
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      onClick={onToggleGyro}
                      className={`px-3 py-1 font-bold uppercase border cursor-pointer ${
                        settings.gyroEnabled
                          ? 'bg-[#f4b942] text-[#0d121a] border-[#f4b942]'
                          : 'bg-[#0c121c] text-[#cbd5e1] border-white/15'
                      }`}
                    >
                      {settings.gyroEnabled ? 'ON' : 'OFF'}
                    </button>
                    {settings.gyroEnabled && (
                      <button
                        type="button"
                        onClick={onCalibrateGyro}
                        className="px-2.5 py-1 font-bold uppercase border border-white/20 bg-[#0c121c] text-[#38bdf8] cursor-pointer"
                      >
                        Center
                      </button>
                    )}
                  </div>
                </div>
                {settings.gyroEnabled && (
                  <>
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-[#94a3b8]">Tilt-to-Steer Vehicles</span>
                      <button
                        type="button"
                        onClick={() => onUpdateSettings({ gyroSteer: !settings.gyroSteer })}
                        className={`px-2.5 py-0.5 font-bold uppercase border cursor-pointer ${
                          settings.gyroSteer
                            ? 'bg-[#22c55e] text-[#0d121a] border-[#22c55e]'
                            : 'bg-[#0c121c] text-[#cbd5e1] border-white/15'
                        }`}
                      >
                        {settings.gyroSteer ? 'ON' : 'OFF'}
                      </button>
                    </div>
                    <div>
                      <div className="flex justify-between mb-1 text-[11px] text-[#94a3b8]">
                        <span>Gyro Sensitivity</span>
                        <span className="hud-numeral text-[#f4b942]">{settings.gyroSensitivity.toFixed(1)}×</span>
                      </div>
                      <input
                        type="range"
                        min={0.4}
                        max={2.4}
                        step={0.1}
                        value={settings.gyroSensitivity}
                        onChange={(e) => onUpdateSettings({ gyroSensitivity: parseFloat(e.target.value) })}
                        className="w-full accent-[#f4b942]"
                      />
                    </div>
                  </>
                )}
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 mt-5 pt-4 border-t border-white/15">
              <button
                type="button"
                onClick={() => setShowAssets(true)}
                className="flex items-center gap-1.5 text-[11px] font-semibold text-[#94a3b8] hover:text-[#f4b942] cursor-pointer"
              >
                <ShieldCheck className="w-4 h-4" />
                3D Asset Credits ({ASSET_REGISTRY.length})
              </button>
              <button
                type="button"
                onClick={onSwitchTo2D}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-[#0c121c] border border-white/20 hover:border-[#f4b942] text-[11px] font-bold uppercase tracking-wider text-[#f8fafc] cursor-pointer"
              >
                <Swords className="w-3.5 h-3.5 text-[#f4b942]" />
                SUNSHARD 2D
              </button>
            </div>
          </>
        ) : (
          <div className="space-y-3">
            <p className="text-xs text-[#cbd5e1]">
              All 3D models and PBR textures below are bundled locally inside <code>/public/assets/</code> with zero external runtime hotlinks.
            </p>
            <div className="max-h-56 overflow-y-auto divide-y divide-white/10 border border-white/15 bg-[#0c121c] text-[11px]">
              {ASSET_REGISTRY.map((a) => (
                <div key={a.key} className="px-2.5 py-1.5 flex justify-between gap-2">
                  <span className="font-mono text-[#f8fafc] truncate">{a.key}</span>
                  <span className="text-[#94a3b8] text-right shrink-0">{a.license}</span>
                </div>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setShowAssets(false)}
              className="w-full py-2 bg-[#1e293b] text-white font-bold uppercase tracking-wider text-xs border border-white/25 cursor-pointer"
            >
              Back to Settings
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

export function CityGameOverModal({
  hud,
  onRespawn,
  onSwitchTo2D,
}: {
  hud: CityHudSnapshot;
  onRespawn: () => void;
  onSwitchTo2D: () => void;
}) {
  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#090e16]/86 p-4">
      <div className="w-full max-w-sm bg-[#111824] border-2 border-[#ef4444]/80 text-[#f8fafc] p-6 text-center shadow-[0_16px_44px_rgba(0,0,0,0.75)]">
        <h2
          className="text-3xl font-black tracking-[0.16em] uppercase text-[#ef4444] mb-1"
          style={{ fontFamily: 'var(--font-display)' }}
        >
          Wasted
        </h2>
        <p className="text-xs text-[#94a3b8] mb-5">Bayside Medical Center Respawn Ready</p>

        <div className="grid grid-cols-3 gap-2 mb-6 bg-[#0c121c] border border-white/15 p-3">
          <div>
            <div className="hud-numeral text-lg font-bold text-[#f4b942]">${hud.score}</div>
            <div className="text-[10px] uppercase text-[#94a3b8]">Score</div>
          </div>
          <div>
            <div className="hud-numeral text-lg font-bold text-white">{hud.kills}</div>
            <div className="text-[10px] uppercase text-[#94a3b8]">KO</div>
          </div>
          <div>
            <div className="hud-numeral text-lg font-bold text-[#38bdf8]">{hud.evasions}</div>
            <div className="text-[10px] uppercase text-[#94a3b8]">Escapes</div>
          </div>
        </div>

        <button
          type="button"
          data-start="true"
          onClick={onRespawn}
          className="w-full py-3 bg-[#f4b942] hover:bg-[#fbca63] text-[#0d121a] font-extrabold uppercase tracking-[0.14em] text-sm border-2 border-[#0d121a] mb-3 cursor-pointer"
          style={{ fontFamily: 'var(--font-display)' }}
        >
          Respawn
        </button>
        <button
          type="button"
          onClick={onSwitchTo2D}
          className="w-full py-2 bg-[#0c121c] text-[#cbd5e1] border border-white/20 text-xs font-semibold uppercase tracking-wider hover:border-[#f4b942] cursor-pointer"
        >
          Play SUNSHARD 2D
        </button>
      </div>
    </div>
  );
}
