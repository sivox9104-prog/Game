/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useRef, useState } from 'react';
import { Building2 } from 'lucide-react';
import { CityHud } from './components/CityHud';
import {
  CityGameOverModal,
  CityLoadingScreen,
  CityPauseModal,
  CityTitleOverlay,
  WeaponInventoryModal,
} from './components/CityModals';
import { GameHud } from './components/GameHud';
import { GameOverModal, PauseModal } from './components/GameModals';
import { SunshardTitleEmblem } from './components/SunshardArt';
import { BaysideCityEngine } from './game3d/gameEngine';
import { CityHudSnapshot, CitySettings } from './game3d/types';
import { usePWAInstall, useOnlineStatus } from './components/usePWAInstall';
import { GameEngine } from './game/simulation';
import { GameSettings, HudSnapshot } from './game/types';

type AppMode = 'city3d' | 'sunshard2d';

const INITIAL_CITY_HUD: CityHudSnapshot = {
  phase: 'loading',
  loadProgress: 0,
  loadLabel: 'Initializing renderer',
  hp: 100,
  maxHp: 100,
  stamina: 100,
  score: 0,
  speedKmh: 0,
  inVehicle: false,
  vehicleName: null,
  interactPrompt: null,
  wantedStars: 0,
  wantedAlert: 'clear',
  wantedLabel: null,
  weaponId: 'pistol',
  weaponName: 'Service Pistol',
  ammoInMag: 15,
  reserveAmmo: 120,
  magSize: 15,
  reloading: false,
  aiming: false,
  hitMarkerAlpha: 0,
  dayTimeLabel: 'Day · 15:12',
  timeHours: 15.2,
  weather: 'clear',
  mission: {
    title: 'Harbor Drop',
    objectiveLabel: 'Reach the North Marina Pier',
    targetX: 0,
    targetZ: -88,
    distanceM: 102,
    reward: 1200,
    checkpointIndex: 0,
    checkpointCount: 2,
    completedCount: 0,
  },
  playerX: 0,
  playerZ: 14,
  playerHeading: Math.PI,
  minimapEntities: [],
  weapons: [],
  kills: 0,
  evasions: 0,
  muted: false,
  damageFlash: 0,
  statusMessage: null,
  activeInterior: null,
  interiorPrompt: null,
  sniperScoped: false,
  gyroEnabled: false,
  gyroSteer: true,
  gyroSupported: false,
};

const INITIAL_CITY_SETTINGS: CitySettings = {
  muted: false,
  sfxVolume: 0.75,
  cameraSensitivity: 1.0,
  graphics: 'high',
  touchControlsMode: 'auto',
  timeOfDay: 'cycle',
  weather: 'clear',
  gyroEnabled: false,
  gyroSteer: true,
  gyroSensitivity: 1.0,
};

const INITIAL_2D_HUD: HudSnapshot = {
  phase: 'title',
  hp: 5,
  maxHp: 5,
  damagedSlot: null,
  score: 0,
  bestScore: 0,
  combo: 0,
  comboTimerRatio: 0,
  wave: 1,
  waveBanner: null,
  enemiesLeft: 0,
  deflects: 0,
  shatters: 0,
  dashReadyRatio: 1,
  muted: false,
  hintVisible: true,
  summary: null,
};

const INITIAL_2D_SETTINGS: GameSettings = {
  muted: false,
  sfxVolume: 0.75,
  shakeStrength: 0.85,
  reduceFlashing: false,
};

function BaysideCityApp({ onSwitchTo2D }: { onSwitchTo2D: () => void }) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<BaysideCityEngine | null>(null);

  const [hud, setHud] = useState<CityHudSnapshot>(INITIAL_CITY_HUD);
  const [settings, setSettings] = useState<CitySettings>(INITIAL_CITY_SETTINGS);
  const [inventoryOpen, setInventoryOpen] = useState(false);
  const inventoryOpenRef = useRef(false);
  inventoryOpenRef.current = inventoryOpen;

  useEffect(() => {
    const el = mountRef.current;
    if (!el) return;
    const params = new URLSearchParams(window.location.search);
    const autostart = params.get('autostart') === '1';

    const engine = new BaysideCityEngine(
      el,
      (snapshot) => setHud(snapshot),
      (nextSettings) => setSettings(nextSettings),
      autostart,
    );
    engineRef.current = engine;

    const handleKey = (e: KeyboardEvent) => {
      if (e.code === 'Tab' || e.code === 'KeyQ') {
        e.preventDefault();
        setInventoryOpen((open) => !open);
      }
    };
    window.addEventListener('keydown', handleKey);

    const win = window as unknown as { __baysideHandleBack?: () => 'handled' | 'exit' };
    win.__baysideHandleBack = () => {
      if (inventoryOpenRef.current) {
        setInventoryOpen(false);
        return 'handled';
      }
      if (engine.getPhase() === 'playing') {
        engine.pauseGame();
        return 'handled';
      }
      return 'exit';
    };

    return () => {
      window.removeEventListener('keydown', handleKey);
      delete win.__baysideHandleBack;
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  return (
    <main className="relative w-full h-full overflow-hidden bg-[#0c131d]">
      <div
        ref={mountRef}
        data-testid="city-viewport"
        aria-label="Bayside 3D open-world city"
        className="w-full h-full"
      />

      {hud.phase === 'loading' && (
        <CityLoadingScreen progress={hud.loadProgress} label={hud.loadLabel} />
      )}

      {hud.phase === 'title' && (
        <CityTitleOverlay
          onPlay={() => engineRef.current?.startGame()}
          onSwitchTo2D={onSwitchTo2D}
        />
      )}

      {hud.phase === 'playing' && (
        <CityHud
          hud={hud}
          settings={settings}
          onToggleMute={() => engineRef.current?.toggleMute()}
          onTogglePause={() => {
            setInventoryOpen(false);
            engineRef.current?.togglePause();
          }}
          onOpenWeapons={() => setInventoryOpen(true)}
          onInteract={() => engineRef.current?.triggerInteract()}
          onJump={() => engineRef.current?.triggerJump()}
          onReload={() => engineRef.current?.triggerReload()}
          onFireOnce={() => engineRef.current?.triggerFireOnce()}
          onHorn={() => engineRef.current?.triggerHorn()}
          onToggleGyro={() => void engineRef.current?.toggleGyro()}
          onCalibrateGyro={() => engineRef.current?.calibrateGyro()}
          onTouchInput={(patch) => engineRef.current?.setTouchInput(patch)}
          onTouchLook={(dx, dy) => engineRef.current?.addTouchLook(dx, dy)}
        />
      )}

      {hud.phase === 'playing' && inventoryOpen && (
        <WeaponInventoryModal
          hud={hud}
          onSelect={(id) => engineRef.current?.selectWeapon(id)}
          onClose={() => setInventoryOpen(false)}
        />
      )}

      {hud.phase === 'paused' && (
        <CityPauseModal
          settings={settings}
          onResume={() => engineRef.current?.togglePause()}
          onRestart={() => engineRef.current?.restartRun()}
          onUpdateSettings={(patch) => engineRef.current?.updateSettings(patch)}
          onToggleGyro={() => void engineRef.current?.toggleGyro()}
          onCalibrateGyro={() => engineRef.current?.calibrateGyro()}
          onSwitchTo2D={onSwitchTo2D}
        />
      )}

      {hud.phase === 'gameover' && (
        <CityGameOverModal
          hud={hud}
          onRespawn={() => engineRef.current?.restartRun()}
          onSwitchTo2D={onSwitchTo2D}
        />
      )}
    </main>
  );
}

function Sunshard2DApp({ onSwitchTo3D }: { onSwitchTo3D: () => void }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<GameEngine | null>(null);

  const [hud, setHud] = useState<HudSnapshot>(INITIAL_2D_HUD);
  const [settings, setSettings] = useState<GameSettings>(INITIAL_2D_SETTINGS);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const params = new URLSearchParams(window.location.search);
    const autostart = params.get('autostart') === '1';

    const engine = new GameEngine(
      canvas,
      (snapshot) => setHud(snapshot),
      (nextSettings) => setSettings(nextSettings),
      autostart,
    );
    engineRef.current = engine;

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  return (
    <main className="relative w-full h-full overflow-hidden bg-[#28221D]">
      <canvas
        ref={canvasRef}
        tabIndex={0}
        data-testid="game-canvas"
        aria-label="SUNSHARD courtyard arena"
        className="block w-full h-full outline-none"
      />

      {hud.phase === 'title' && (
        <div className="fixed inset-0 z-10 flex flex-col items-center justify-between py-10 px-4 pointer-events-none">
          <div className="flex flex-col items-center mt-2 sm:mt-4">
            <SunshardTitleEmblem />
          </div>

          <div className="flex flex-col items-center gap-4 mb-2 pointer-events-auto">
            <div className="flex items-center gap-3">
              <button
                type="button"
                data-start="true"
                onClick={() => engineRef.current?.startNewRun()}
                className="px-11 py-3.5 bg-[#E08E1B] hover:bg-[#EDA02E] active:translate-y-0.5 text-[#1D1813] text-lg font-bold tracking-[0.14em] uppercase border-[3px] border-[#1D1813] shadow-[0_5px_0_#1D1813] transition-transform whitespace-nowrap cursor-pointer"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                Play
              </button>
              <button
                type="button"
                onClick={onSwitchTo3D}
                className="flex items-center gap-2 px-4 py-3.5 bg-[#1D1813]/90 text-[#F4E9D8] text-xs font-bold uppercase tracking-wider border-2 border-[#E08E1B] cursor-pointer"
              >
                <Building2 className="w-4 h-4 text-[#E08E1B]" />
                3D City
              </button>
            </div>

            <p className="hint-text text-xs sm:text-sm font-semibold tracking-wide text-center whitespace-nowrap">
              WASD Move · Click / Space Slash · Shift Dash · Esc Pause
            </p>
          </div>
        </div>
      )}

      {hud.phase === 'playing' && (
        <GameHud
          hud={hud}
          onToggleMute={() => engineRef.current?.toggleMute()}
          onTogglePause={() => engineRef.current?.togglePause()}
          onRestart={() => engineRef.current?.startNewRun()}
        />
      )}

      {hud.phase === 'paused' && (
        <PauseModal
          settings={settings}
          onResume={() => engineRef.current?.togglePause()}
          onRestart={() => engineRef.current?.startNewRun()}
          onTitle={() => engineRef.current?.returnToTitle()}
          onUpdateSettings={(patch) => engineRef.current?.updateSettings(patch)}
        />
      )}

      {hud.phase === 'gameover' && hud.summary && (
        <GameOverModal
          summary={hud.summary}
          onRetry={() => engineRef.current?.startNewRun()}
          onTitle={() => engineRef.current?.returnToTitle()}
        />
      )}
    </main>
  );
}

function OfflineIndicator() {
  const isOnline = useOnlineStatus();
  const isNative = Boolean(
    (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor?.isNativePlatform?.(),
  );
  if (isOnline || isNative) return null;
  return (
    <div className="fixed top-2 left-1/2 -translate-x-1/2 z-50 px-3 py-1 bg-[#d97706] text-[#0d121a] text-[11px] font-bold uppercase tracking-wider rounded-xs shadow-md">
      Offline Mode — Cached Assets Active
    </div>
  );
}

export default function App() {
  const [mode, setMode] = useState<AppMode>(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('mode') === '2d' ? 'sunshard2d' : 'city3d';
  });

  usePWAInstall();

  return (
    <>
      <OfflineIndicator />
      {mode === 'sunshard2d' ? (
        <Sunshard2DApp onSwitchTo3D={() => setMode('city3d')} />
      ) : (
        <BaysideCityApp onSwitchTo2D={() => setMode('sunshard2d')} />
      )}
    </>
  );
}
