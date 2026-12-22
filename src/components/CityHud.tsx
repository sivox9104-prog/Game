import React, { useEffect, useRef, useState } from 'react';
import {
  Crosshair,
  Gauge,
  Pause,
  RotateCw,
  ShieldAlert,
  Volume2,
  VolumeX,
  Car,
  ArrowUp,
  RotateCcw,
  Backpack,
  ChevronLeft,
  ChevronRight,
  Megaphone,
  Smartphone,
  DoorOpen,
  Sun,
  Cloud,
  CloudRain,
  MapPin,
} from 'lucide-react';
import { CITY_BLOCK_CENTERS, CITY_HALF_SIZE, isPortraitViewport } from '../game3d/rules';
import { CityHudSnapshot, CitySettings, CityTouchInput, WeaponId } from '../game3d/types';

interface CityHudProps {
  hud: CityHudSnapshot;
  settings: CitySettings;
  onToggleMute: () => void;
  onTogglePause: () => void;
  onOpenWeapons: () => void;
  onInteract: () => void;
  onJump: () => void;
  onReload: () => void;
  onFireOnce: () => void;
  onHorn: () => void;
  onToggleGyro: () => void;
  onCalibrateGyro: () => void;
  onTouchInput: (patch: Partial<CityTouchInput>) => void;
  onTouchLook: (dx: number, dy: number) => void;
}

function WeaponIcon({ id }: { id: WeaponId }) {
  if (id === 'unarmed') {
    return (
      <svg viewBox="0 0 64 24" className="w-11 h-5 fill-current opacity-70" aria-hidden="true">
        <path d="M26 7a6 6 0 1 1 12 0v5a6 6 0 0 1-12 0V7zm-8 5h6v6h-6v-6zm22 0h6v6h-6v-6z" />
      </svg>
    );
  }
  if (id === 'pistol') {
    return (
      <svg viewBox="0 0 64 24" className="w-12 h-5 fill-current" aria-hidden="true">
        <path d="M10 5h36v5h-9v2H26l-3 10h-9l3-10h-7V5zm36 2h6v2h-6V7z" />
      </svg>
    );
  }
  if (id === 'revolver') {
    return (
      <svg viewBox="0 0 64 24" className="w-12 h-5 fill-current" aria-hidden="true">
        <path d="M8 6h24v6H20l-4 10H9l4-10H8V6zm24-1h24v4H32V5zm-11 2h9v5h-9V7z" />
      </svg>
    );
  }
  if (id === 'smg') {
    return (
      <svg viewBox="0 0 64 24" className="w-14 h-5 fill-current" aria-hidden="true">
        <path d="M6 6h40v5h12v2H46v2H32l-2 7h-5l1-7H18l-2 7H9l3-9H6V6z" />
      </svg>
    );
  }
  if (id === 'rifle') {
    return (
      <svg viewBox="0 0 72 24" className="w-16 h-5 fill-current" aria-hidden="true">
        <path d="M2 7h14v4h36V8h18v2H54v4H42l-2 8h-5l1-8H26l-3 8h-5l2-8H16l-2 4H2V7z" />
      </svg>
    );
  }
  if (id === 'knife') {
    return (
      <svg viewBox="0 0 64 24" className="w-12 h-5 fill-current" aria-hidden="true">
        <path d="M8 10h16v4H8v-4zm16-2h3v8h-3V8zm3 1h20l8 3-8 3H27V9z" />
      </svg>
    );
  }
  if (id === 'sniper') {
    return (
      <svg viewBox="0 0 80 24" className="w-16 h-5 fill-current" aria-hidden="true">
        <path d="M2 10h16v3h14V7h14v2H34v2h44v2H42l-2 7h-4l1-7H22l-2 5h-4l2-5H2v-3z" />
      </svg>
    );
  }
  // shotgun
  return (
    <svg viewBox="0 0 72 24" className="w-16 h-5 fill-current" aria-hidden="true">
      <path d="M2 8h18v5h22v-1h28v3H42v1H20l-4 6H8l5-8H2V8z" />
    </svg>
  );
}

function Minimap({ hud }: { hud: CityHudSnapshot }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const size = canvas.width;
    const half = size / 2;
    const scale = 1.68; // pixels per world meter

    ctx.clearRect(0, 0, size, size);

    // Turquoise coastal bay water
    ctx.fillStyle = '#0e5a72';
    ctx.fillRect(0, 0, size, size);

    ctx.save();
    ctx.translate(half, half);

    const toMap = (wx: number, wz: number) => [
      (wx - hud.playerX) * scale,
      (wz - hud.playerZ) * scale,
    ] as const;

    // Sandy North beach & marina pier
    const [bx0, by0] = toMap(-CITY_HALF_SIZE, -CITY_HALF_SIZE - 14);
    ctx.fillStyle = '#d4c39c';
    ctx.fillRect(bx0, by0, CITY_HALF_SIZE * 2 * scale, 18 * scale);
    const [px0, py0] = toMap(-4, -CITY_HALF_SIZE - 42);
    ctx.fillStyle = '#8b6f4e';
    ctx.fillRect(px0, py0, 8 * scale, 42 * scale);

    // Landmass island
    const [l0x, l0y] = toMap(-CITY_HALF_SIZE, -CITY_HALF_SIZE);
    const landW = CITY_HALF_SIZE * 2 * scale;
    ctx.fillStyle = '#2f3d37';
    ctx.fillRect(l0x, l0y, landW, landW);

    // Raised city blocks
    ctx.fillStyle = '#394352';
    for (const bx of CITY_BLOCK_CENTERS) {
      for (const bz of CITY_BLOCK_CENTERS) {
        const [x0, y0] = toMap(bx - 22, bz - 22);
        ctx.fillRect(x0, y0, 44 * scale, 44 * scale);
      }
    }

    // Roads (-66, 0, 66)
    ctx.fillStyle = '#141920';
    for (const r of [-66, 0, 66]) {
      const [vx, vy] = toMap(r - 7, -CITY_HALF_SIZE);
      ctx.fillRect(vx, vy, 14 * scale, landW);
      const [hx, hy] = toMap(-CITY_HALF_SIZE, r - 7);
      ctx.fillRect(hx, hy, landW, 14 * scale);
    }

    // Golden dashed route line from player to active mission checkpoint
    const [tx, ty] = toMap(hud.mission.targetX, hud.mission.targetZ);
    ctx.save();
    ctx.strokeStyle = 'rgba(244, 185, 66, 0.85)';
    ctx.lineWidth = 2;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(tx, ty);
    ctx.stroke();
    ctx.restore();

    // Entities (vehicles, police, NPCs, mission checkpoint)
    const pulse = Math.sin(performance.now() * 0.012) > 0;
    for (const e of hud.minimapEntities) {
      const [ex, ey] = toMap(e.x, e.z);
      if (Math.hypot(ex, ey) > half + 6 && e.kind !== 'objective') continue;
      if (e.kind === 'objective') {
        const clampedLen = Math.hypot(ex, ey);
        const mx = clampedLen > half - 7 ? (ex / clampedLen) * (half - 7) : ex;
        const my = clampedLen > half - 7 ? (ey / clampedLen) * (half - 7) : ey;
        ctx.fillStyle = '#f4b942';
        ctx.beginPath();
        ctx.arc(mx, my, 4.4, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#101620';
        ctx.lineWidth = 1.5;
        ctx.stroke();
      } else if (e.kind === 'police') {
        ctx.fillStyle = e.alert ? (pulse ? '#ef4444' : '#3b82f6') : '#60a5fa';
        ctx.beginPath();
        ctx.arc(ex, ey, e.alert ? 4.2 : 3.1, 0, Math.PI * 2);
        ctx.fill();
      } else if (e.kind === 'vehicle') {
        ctx.fillStyle = '#cbd5e1';
        ctx.fillRect(ex - 2.3, ey - 2.3, 4.6, 4.6);
      } else {
        ctx.fillStyle = 'rgba(226, 232, 240, 0.55)';
        ctx.beginPath();
        ctx.arc(ex, ey, 1.9, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Player heading chevron centered
    ctx.rotate(-hud.playerHeading + Math.PI);
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#0d121a';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(0, -7);
    ctx.lineTo(5.2, 5.5);
    ctx.lineTo(0, 2.8);
    ctx.lineTo(-5.2, 5.5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.restore();

    // Subtle North indicator
    ctx.fillStyle = '#f4b942';
    ctx.font = '700 9px "Plus Jakarta Sans", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('N', half, 11);
  }, [hud]);

  return (
    <div className="relative rounded-xs overflow-hidden border border-white/55 bg-[#0a2d3c] shadow-[0_6px_20px_rgba(0,0,0,0.45)]">
      <canvas ref={canvasRef} width={148} height={116} className="block w-[124px] h-[96px] sm:w-[152px] sm:h-[118px]" />
    </div>
  );
}

function CompassBar({ headingRad }: { headingRad: number }) {
  // Heading in degrees where Math.PI = North (-Z)
  const deg = (((Math.PI - headingRad) * 180) / Math.PI + 360) % 360;
  const ticks: Array<{ label: string; angle: number }> = [
    { label: 'N', angle: 0 },
    { label: 'NE', angle: 45 },
    { label: 'E', angle: 90 },
    { label: 'SE', angle: 135 },
    { label: 'S', angle: 180 },
    { label: 'SW', angle: 225 },
    { label: 'W', angle: 270 },
    { label: 'NW', angle: 315 },
  ];

  return (
    <div
      className="fixed left-1/2 -translate-x-1/2 pointer-events-none hidden sm:flex items-center justify-center w-64 h-6"
      style={{ top: 'max(10px, env(safe-area-inset-top))' }}
    >
      <div className="relative w-full h-full overflow-hidden border-t border-white/40">
        {ticks.map((t) => {
          let diff = t.angle - deg;
          if (diff > 180) diff -= 360;
          if (diff < -180) diff += 360;
          if (Math.abs(diff) > 88) return null;
          const pct = 50 + (diff / 90) * 48;
          return (
            <div
              key={t.label}
              className="absolute top-1 -translate-x-1/2 text-[10px] font-bold tracking-widest text-white"
              style={{
                left: `${pct}%`,
                textShadow: '0 1px 4px rgba(0,0,0,0.9)',
                opacity: t.label.length === 1 ? 1 : 0.72,
              }}
            >
              {t.label}
            </div>
          );
        })}
        <div className="absolute top-0 left-1/2 -translate-x-1/2 w-1.5 h-1.5 rotate-45 bg-[#f4b942] shadow-[0_1px_3px_#000]" />
      </div>
    </div>
  );
}

export function RotatePhoneOverlay() {
  const [hint, setHint] = useState<string | null>(null);

  const handleLock = async () => {
    try {
      const orientation = screen.orientation as ScreenOrientation & {
        lock?: (mode: string) => Promise<void>;
      };
      if (orientation?.lock) {
        await orientation.lock('landscape');
        return;
      }
    } catch {
      // browsers outside fullscreen may reject orientation.lock
    }
    setHint('Please turn your phone sideways to play in landscape mode.');
  };

  return (
    <div
      data-testid="rotate-overlay"
      className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#0b1119] text-[#f8fafc] px-6 text-center"
    >
      <div className="mb-6 flex items-center justify-center w-20 h-20 rounded-2xl border-2 border-[#f4b942]/70 bg-[#141d2b]">
        <RotateCw className="w-10 h-10 text-[#f4b942]" />
      </div>
      <h2
        className="text-2xl font-bold tracking-[0.1em] uppercase mb-2"
        style={{ fontFamily: 'var(--font-display)' }}
      >
        Rotate Your Phone
      </h2>
      <p className="text-sm text-[#cbd5e1] max-w-xs mb-6 leading-relaxed">
        Bayside District is built for landscape gameplay so driving, aiming, and touch controls feel spacious.
      </p>
      <button
        type="button"
        onClick={handleLock}
        className="px-6 py-3 rounded-md bg-[#f4b942] text-[#0d121a] font-bold tracking-wider uppercase text-sm border border-[#1d1813]"
      >
        Switch to Landscape
      </button>
      {hint && <p className="mt-4 text-xs text-[#f4b942]">{hint}</p>}
    </div>
  );
}

export function CityHud({
  hud,
  settings,
  onToggleMute,
  onTogglePause,
  onOpenWeapons,
  onInteract,
  onJump,
  onReload,
  onFireOnce,
  onHorn,
  onToggleGyro,
  onCalibrateGyro,
  onTouchInput,
  onTouchLook,
}: CityHudProps) {
  const [viewport, setViewport] = useState(() => ({
    w: typeof window !== 'undefined' ? window.innerWidth : 1280,
    h: typeof window !== 'undefined' ? window.innerHeight : 720,
    coarse:
      typeof window !== 'undefined'
        ? window.matchMedia?.('(pointer: coarse)').matches || navigator.maxTouchPoints > 0
        : false,
  }));
  const [flashTick, setFlashTick] = useState(false);

  // Virtual joystick state
  const joyBaseRef = useRef<HTMLDivElement | null>(null);
  const joyPointerId = useRef<number | null>(null);
  const [joyKnob, setJoyKnob] = useState({ x: 0, y: 0 });

  // Right look drag zone state
  const lookPointerId = useRef<number | null>(null);
  const lastLookPos = useRef({ x: 0, y: 0 });

  useEffect(() => {
    const onResize = () => {
      setViewport({
        w: window.innerWidth,
        h: window.innerHeight,
        coarse: window.matchMedia?.('(pointer: coarse)').matches || navigator.maxTouchPoints > 0,
      });
    };
    window.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', onResize);
    return () => {
      window.removeEventListener('resize', onResize);
      window.removeEventListener('orientationchange', onResize);
    };
  }, []);

  useEffect(() => {
    if (hud.wantedAlert === 'clear') return;
    const id = window.setInterval(() => setFlashTick((t) => !t), 320);
    return () => window.clearInterval(id);
  }, [hud.wantedAlert]);

  const showTouch =
    settings.touchControlsMode === 'on' ||
    (settings.touchControlsMode === 'auto' && (viewport.coarse || viewport.w <= 920));

  const showRotate = showTouch && isPortraitViewport(viewport.w, viewport.h);

  const handleJoyDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    joyPointerId.current = e.pointerId;
    e.currentTarget.setPointerCapture(e.pointerId);
    updateJoystick(e.clientX, e.clientY);
  };

  const handleJoyMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (joyPointerId.current !== e.pointerId) return;
    e.stopPropagation();
    updateJoystick(e.clientX, e.clientY);
  };

  const handleJoyUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (joyPointerId.current !== e.pointerId) return;
    joyPointerId.current = null;
    setJoyKnob({ x: 0, y: 0 });
    onTouchInput({ moveX: 0, moveY: 0, sprint: false });
  };

  const updateJoystick = (clientX: number, clientY: number) => {
    const el = joyBaseRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const maxR = rect.width * 0.42;
    let dx = clientX - cx;
    let dy = clientY - cy;
    const dist = Math.hypot(dx, dy);
    if (dist > maxR) {
      dx = (dx / dist) * maxR;
      dy = (dy / dist) * maxR;
    }
    setJoyKnob({ x: dx, y: dy });
    const nx = dx / maxR;
    const ny = dy / maxR;
    onTouchInput({
      moveX: nx,
      moveY: ny,
      sprint: Math.hypot(nx, ny) > 0.85,
    });
  };

  const handleLookDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (lookPointerId.current !== null) return;
    lookPointerId.current = e.pointerId;
    lastLookPos.current = { x: e.clientX, y: e.clientY };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handleLookMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (lookPointerId.current !== e.pointerId) return;
    const dx = e.clientX - lastLookPos.current.x;
    const dy = e.clientY - lastLookPos.current.y;
    lastLookPos.current = { x: e.clientX, y: e.clientY };
    onTouchLook(dx, dy);
  };

  const handleLookUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (lookPointerId.current !== e.pointerId) return;
    lookPointerId.current = null;
  };

  if (showRotate) {
    return <RotatePhoneOverlay />;
  }

  const hpPct = Math.max(0, Math.min(100, (hud.hp / Math.max(1, hud.maxHp)) * 100));
  const stamPct = Math.max(0, Math.min(100, hud.stamina));

  return (
    <div className="fixed inset-0 z-20 pointer-events-none select-none overflow-hidden">
      {/* Damage Flash Vignette */}
      {hud.damageFlash > 0.02 && (
        <div
          className="fixed inset-0 pointer-events-none"
          style={{
            background: `radial-gradient(circle, rgba(220,38,38,0) 48%, rgba(220,38,38,${(
              hud.damageFlash * 0.55
            ).toFixed(3)}) 100%)`,
          }}
        />
      )}

      {/* Touch Look Zone on Right Half (sits beneath buttons) */}
      {showTouch && (
        <div
          className="fixed top-14 right-0 bottom-0 left-[38%] pointer-events-auto"
          style={{ touchAction: 'none' }}
          onPointerDown={handleLookDown}
          onPointerMove={handleLookMove}
          onPointerUp={handleLookUp}
          onPointerCancel={handleLookUp}
        />
      )}

      {/* Real Optical Sniper Scope Overlay when scoped */}
      {hud.sniperScoped && (
        <div
          data-testid="sniper-scope"
          className="fixed inset-0 z-10 pointer-events-none flex items-center justify-center"
          style={{
            background:
              'radial-gradient(circle, rgba(0,0,0,0) 24%, rgba(0,0,0,0.88) 38%, rgba(0,0,0,0.98) 100%)',
          }}
        >
          <div className="relative w-[62vmin] h-[62vmin] rounded-full border-2 border-[#f4b942]/80 flex items-center justify-center">
            <div className="absolute w-full h-[1px] bg-[#0d121a]" />
            <div className="absolute h-full w-[1px] bg-[#0d121a]" />
            <div className="w-1.5 h-1.5 rounded-full bg-[#ef4444]" />
          </div>
        </div>
      )}

      {/* Center Reticle & Hit Marker */}
      {!hud.inVehicle && hud.weaponId !== 'unarmed' && !hud.sniperScoped && (
        <div className="fixed inset-0 flex items-center justify-center pointer-events-none">
          <div className="relative flex items-center justify-center">
            <div
              className={`rounded-full border transition-all duration-100 ${
                hud.aiming ? 'w-3.5 h-3.5 border-[#f4b942]' : 'w-5 h-5 border-white/80'
              }`}
            />
            <div className="absolute w-1 h-1 rounded-full bg-white shadow-[0_0_2px_#000]" />
            {hud.hitMarkerAlpha > 0.04 && (
              <div
                className="absolute w-6 h-6 rotate-45 border-2 border-[#ef4444]"
                style={{ opacity: hud.hitMarkerAlpha }}
              />
            )}
          </div>
        </div>
      )}

      {/* Minimalist Top-Center Compass Strip (matching reference photos #3 & #7) */}
      <CompassBar headingRad={hud.playerHeading} />

      {/* Top Left: Sleek Gradient Health & Stamina Bars */}
      <div
        className="fixed flex flex-col gap-1.5"
        style={{
          top: 'max(10px, env(safe-area-inset-top))',
          left: 'max(12px, env(safe-area-inset-left))',
        }}
      >
        <div className="w-36 sm:w-44 flex flex-col gap-1">
          <div className="w-full h-2.5 bg-[#0d121a]/65 border border-white/35 overflow-hidden">
            <div
              className="h-full transition-all duration-100"
              style={{
                width: `${hpPct}%`,
                backgroundColor: hpPct < 30 ? '#ef4444' : '#e0569c',
              }}
            />
          </div>
          <div className="w-[82%] h-2 bg-[#0d121a]/65 border border-white/30 overflow-hidden">
            <div className="h-full bg-[#38d9c0] transition-all duration-100" style={{ width: `${stamPct}%` }} />
          </div>
        </div>

        {/* Compact Mission Objective Tracker */}
        <div
          data-testid="mission-tracker"
          className="bg-[#0d121a]/82 border-l-2 border-[#f4b942] px-2 py-1 sm:px-2.5 sm:py-1.5 max-w-[172px] sm:max-w-[228px]"
        >
          <div className="flex items-center justify-between gap-2 text-[9px] font-bold uppercase tracking-wider text-[#f4b942] leading-none">
            <span className="flex items-center gap-1 truncate">
              <MapPin className="w-2.5 h-2.5 shrink-0" />
              {hud.mission.title}
            </span>
            <span className="hud-numeral shrink-0">${hud.mission.reward}</span>
          </div>
          <div className="text-[9px] sm:text-[10px] font-medium text-[#f8fafc] leading-tight mt-0.5 truncate">
            {hud.mission.objectiveLabel}
          </div>
          <div className="hud-numeral text-[8px] sm:text-[9px] text-[#94a3b8] leading-tight">
            {hud.mission.distanceM}m · Step {hud.mission.checkpointIndex + 1}/{hud.mission.checkpointCount}
          </div>
        </div>

        {/* Interior indicator badge */}
        {hud.activeInterior && (
          <div className="bg-[#0d121a]/88 border-l-2 border-[#38bdf8] px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-[#38bdf8]">
            {hud.activeInterior === 'police_hq' ? 'Police HQ Interior' : 'Bay Fuel Market'}
          </div>
        )}

        {/* Transient status toast */}
        {hud.statusMessage && (
          <div className="bg-[#0d121a]/88 border-l-2 border-[#f4b942] px-2.5 py-1 text-[11px] font-semibold text-[#f8fafc] tracking-wide max-w-[220px]">
            {hud.statusMessage}
          </div>
        )}
      </div>

      {/* Top Right: Wanted Stars, Cash/Score, Time, Weather & Quick Icons */}
      <div
        className="fixed flex flex-col items-end gap-1.5"
        style={{
          top: 'max(10px, env(safe-area-inset-top))',
          right: 'max(12px, env(safe-area-inset-right))',
        }}
      >
        <div className="flex items-center gap-1.5 pointer-events-auto">
          <div className="bg-[#0d121a]/82 border border-white/15 rounded-sm px-2.5 py-1 text-right">
            <div className="hud-numeral text-xs sm:text-sm font-bold text-[#f4b942] leading-tight">
              ${hud.score.toLocaleString()}
            </div>
            <div className="hud-numeral text-[10px] text-[#cbd5e1] leading-tight flex items-center justify-end gap-1">
              {hud.weather === 'rain' ? (
                <CloudRain className="w-3 h-3 text-[#7dd3fc]" />
              ) : hud.weather === 'cloudy' ? (
                <Cloud className="w-3 h-3 text-[#cbd5e1]" />
              ) : (
                <Sun className="w-3 h-3 text-[#f4b942]" />
              )}
              <span>{hud.dayTimeLabel}</span>
            </div>
          </div>

          <button
            type="button"
            onClick={onToggleGyro}
            onDoubleClick={onCalibrateGyro}
            title={hud.gyroEnabled ? 'Gyro ON (Tap to disable)' : 'Enable Gyroscope Aim/Steer'}
            className={`w-9 h-9 flex items-center justify-center rounded-sm border active:scale-95 ${
              hud.gyroEnabled
                ? 'bg-[#f4b942] border-[#f4b942] text-[#0d121a]'
                : 'bg-[#0d121a]/85 border-white/20 text-[#f8fafc] hover:border-[#f4b942]'
            }`}
          >
            <Smartphone className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={onOpenWeapons}
            title="Weapons (Tab)"
            className="w-9 h-9 flex items-center justify-center rounded-sm bg-[#0d121a]/85 border border-white/20 text-[#f8fafc] hover:border-[#f4b942] active:scale-95"
          >
            <Backpack className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={onToggleMute}
            title={hud.muted ? 'Unmute (M)' : 'Mute (M)'}
            className="w-9 h-9 flex items-center justify-center rounded-sm bg-[#0d121a]/85 border border-white/20 text-[#f8fafc] hover:border-[#f4b942] active:scale-95"
          >
            {hud.muted ? <VolumeX className="w-4 h-4 text-[#ef4444]" /> : <Volume2 className="w-4 h-4" />}
          </button>

          <button
            type="button"
            onClick={onTogglePause}
            title="Pause (Esc)"
            className="w-9 h-9 flex items-center justify-center rounded-sm bg-[#0d121a]/85 border border-white/20 text-[#f8fafc] hover:border-[#f4b942] active:scale-95"
          >
            <Pause className="w-4 h-4" />
          </button>
        </div>

        {/* 0-6 Wanted Stars Bar */}
        <div
          data-testid="wanted-stars"
          className="flex items-center gap-1 bg-[#0d121a]/82 border border-white/15 rounded-sm px-2 py-1"
        >
          {hud.wantedStars > 0 && (
            <ShieldAlert
              className="w-3.5 h-3.5 mr-0.5"
              style={{
                color:
                  hud.wantedAlert === 'pursuing'
                    ? flashTick
                      ? '#ef4444'
                      : '#3b82f6'
                    : '#f4b942',
              }}
            />
          )}
          {[1, 2, 3, 4, 5, 6].map((starIdx) => {
            const active = starIdx <= hud.wantedStars;
            let fill = '#334155';
            if (active) {
              fill =
                hud.wantedAlert === 'pursuing'
                  ? flashTick
                    ? '#ef4444'
                    : '#60a5fa'
                  : hud.wantedAlert === 'searching'
                    ? flashTick
                      ? '#f4b942'
                      : '#fef08a'
                    : '#f4b942';
            }
            return (
              <svg key={starIdx} viewBox="0 0 24 24" className="w-4 h-4" style={{ fill }} aria-hidden="true">
                <path d="M12 2l2.9 6.26L22 9.27l-5 4.87L18.18 22 12 18.27 5.82 22 7 14.14l-5-4.87 7.1-1.01L12 2z" />
              </svg>
            );
          })}
        </div>

        {hud.wantedStars > 0 && hud.wantedLabel && (
          <div className="bg-[#0d121a]/88 border border-white/15 rounded-sm px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[#f8fafc]">
            {hud.wantedAlert === 'pursuing' ? 'Pursuit' : 'Searching'} · {hud.wantedLabel}
          </div>
        )}
      </div>

      {/* Bottom Left: Live Minimap + Optional Touch Controls */}
      <div
        className="fixed flex items-end gap-3"
        style={{
          bottom: 'max(10px, env(safe-area-inset-bottom))',
          left: 'max(12px, env(safe-area-inset-left))',
        }}
      >
        {/* Hide minimap slightly smaller on mobile portrait/compact screens; always visible in landscape */}
        <div className={showTouch ? 'hidden sm:block' : 'block'}>
          <Minimap hud={hud} />
        </div>

        {/* Left Touch Controls: Virtual Analog Joystick on foot, Steer L/R when driving */}
        {showTouch && !hud.inVehicle && (
          <div
            ref={joyBaseRef}
            onPointerDown={handleJoyDown}
            onPointerMove={handleJoyMove}
            onPointerUp={handleJoyUp}
            onPointerCancel={handleJoyUp}
            className="pointer-events-auto relative w-28 h-28 rounded-full bg-[#0d121a]/55 border-2 border-white/30 flex items-center justify-center"
            style={{ touchAction: 'none' }}
          >
            <div
              className="w-12 h-12 rounded-full bg-[#f4b942]/85 border-2 border-[#0d121a] shadow-[0_2px_8px_rgba(0,0,0,0.5)]"
              style={{
                transform: `translate(${joyKnob.x}px, ${joyKnob.y}px)`,
              }}
            />
          </div>
        )}

        {showTouch && hud.inVehicle && (
          <div className="pointer-events-auto flex items-center gap-2.5">
            <button
              type="button"
              onPointerDown={() => onTouchInput({ steerLeft: true })}
              onPointerUp={() => onTouchInput({ steerLeft: false })}
              onPointerCancel={() => onTouchInput({ steerLeft: false })}
              onPointerLeave={() => onTouchInput({ steerLeft: false })}
              style={{ touchAction: 'none' }}
              className="w-16 h-16 rounded-md bg-[#0d121a]/75 border-2 border-white/35 text-white flex items-center justify-center active:bg-[#f4b942] active:text-[#0d121a]"
            >
              <ChevronLeft className="w-9 h-9" />
            </button>
            <button
              type="button"
              onPointerDown={() => onTouchInput({ steerRight: true })}
              onPointerUp={() => onTouchInput({ steerRight: false })}
              onPointerCancel={() => onTouchInput({ steerRight: false })}
              onPointerLeave={() => onTouchInput({ steerRight: false })}
              style={{ touchAction: 'none' }}
              className="w-16 h-16 rounded-md bg-[#0d121a]/75 border-2 border-white/35 text-white flex items-center justify-center active:bg-[#f4b942] active:text-[#0d121a]"
            >
              <ChevronRight className="w-9 h-9" />
            </button>
          </div>
        )}
      </div>

      {/* Contextual Interact Prompt (Desktop & Touch) */}
      {hud.interactPrompt && !showTouch && (
        <div className="fixed bottom-8 left-1/2 -translate-x-1/2 pointer-events-auto">
          <button
            type="button"
            onClick={onInteract}
            className="flex items-center gap-2 px-4 py-2 rounded-sm bg-[#0d121a]/90 border border-[#f4b942] text-[#f8fafc] text-xs font-bold tracking-wider uppercase shadow-[0_4px_12px_rgba(0,0,0,0.5)] hover:bg-[#1a2433]"
          >
            <span className="px-1.5 py-0.5 bg-[#f4b942] text-[#0d121a] rounded-xs">E</span>
            <span>{hud.interactPrompt}</span>
          </button>
        </div>
      )}

      {/* Bottom Right: Weapon Card / Vehicle Speedometer + Mobile Action Buttons */}
      <div
        className="fixed flex flex-col items-end gap-2"
        style={{
          bottom: 'max(10px, env(safe-area-inset-bottom))',
          right: 'max(12px, env(safe-area-inset-right))',
        }}
      >
        {/* Active Vehicle Speedometer OR Weapon Readout */}
        {hud.inVehicle ? (
          <div className="bg-[#0d121a]/88 border border-[#f4b942]/70 rounded-sm px-3 py-1.5 flex items-center gap-2.5 text-right">
            <Gauge className="w-5 h-5 text-[#f4b942]" />
            <div>
              <div className="hud-numeral text-xl font-bold text-white leading-none">
                {hud.speedKmh} <span className="text-[10px] font-semibold text-[#f4b942]">KM/H</span>
              </div>
              <div className="text-[10px] font-semibold uppercase tracking-wider text-[#cbd5e1] mt-0.5">
                {hud.vehicleName}
              </div>
            </div>
          </div>
        ) : (
          <button
            type="button"
            onClick={onOpenWeapons}
            className="pointer-events-auto bg-[#0d121a]/85 border border-white/20 hover:border-[#f4b942] rounded-sm px-3 py-1.5 flex items-center gap-2.5 text-[#f8fafc]"
          >
            <WeaponIcon id={hud.weaponId} />
            <div className="text-right">
              <div className="text-[10px] font-bold uppercase tracking-wider text-[#f4b942] leading-tight">
                {hud.weaponName}
              </div>
              <div className="hud-numeral text-xs font-semibold text-white leading-tight">
                {hud.magSize > 0
                  ? hud.reloading
                    ? 'RELOADING...'
                    : `${hud.ammoInMag} / ${hud.reserveAmmo}`
                  : hud.weaponId === 'knife'
                    ? 'MELEE'
                    : '1-8 / TAB'}
              </div>
            </div>
          </button>
        )}

        {/* Touch Action Pads on Right Side */}
        {showTouch && !hud.inVehicle && (
          <div className="pointer-events-auto grid grid-cols-3 gap-2 items-center justify-items-center">
            {hud.interactPrompt ? (
              <button
                type="button"
                onClick={onInteract}
                style={{ touchAction: 'none' }}
                className="w-12 h-12 rounded-md bg-[#f4b942] border-2 border-[#0d121a] text-[#0d121a] flex items-center justify-center active:scale-95"
              >
                {hud.interiorPrompt ? <DoorOpen className="w-5 h-5" /> : <Car className="w-5 h-5" />}
              </button>
            ) : (
              <button
                type="button"
                onClick={onReload}
                style={{ touchAction: 'none' }}
                className="w-12 h-12 rounded-md bg-[#0d121a]/75 border border-white/30 text-white flex items-center justify-center active:bg-[#f4b942] active:text-[#0d121a]"
              >
                <RotateCcw className="w-5 h-5" />
              </button>
            )}

            <button
              type="button"
              onPointerDown={() => onTouchInput({ aim: true })}
              onPointerUp={() => onTouchInput({ aim: false })}
              onPointerCancel={() => onTouchInput({ aim: false })}
              style={{ touchAction: 'none' }}
              className="w-12 h-12 rounded-md bg-[#0d121a]/75 border border-white/30 text-white flex items-center justify-center active:bg-[#38bdf8] active:text-[#0d121a]"
            >
              <Crosshair className="w-5 h-5" />
            </button>

            <button
              type="button"
              onClick={onJump}
              style={{ touchAction: 'none' }}
              className="w-12 h-12 rounded-md bg-[#0d121a]/75 border border-white/30 text-white flex items-center justify-center active:bg-[#f4b942] active:text-[#0d121a]"
            >
              <ArrowUp className="w-5 h-5" />
            </button>

            <button
              type="button"
              onClick={onOpenWeapons}
              style={{ touchAction: 'none' }}
              className="w-12 h-12 rounded-md bg-[#0d121a]/75 border border-white/30 text-white flex items-center justify-center active:bg-[#f4b942] active:text-[#0d121a]"
            >
              <Backpack className="w-5 h-5" />
            </button>

            <button
              type="button"
              onPointerDown={() => {
                onFireOnce();
                onTouchInput({ fire: true });
              }}
              onPointerUp={() => onTouchInput({ fire: false })}
              onPointerCancel={() => onTouchInput({ fire: false })}
              onPointerLeave={() => onTouchInput({ fire: false })}
              style={{ touchAction: 'none' }}
              className="col-span-2 w-full h-14 rounded-md bg-[#f06449] border-2 border-[#0d121a] text-white font-bold tracking-wider uppercase text-xs flex items-center justify-center active:scale-95"
            >
              FIRE
            </button>
          </div>
        )}

        {showTouch && hud.inVehicle && (
          <div className="pointer-events-auto flex items-end gap-2">
            <div className="flex flex-col gap-2">
              <button
                type="button"
                onClick={onHorn}
                style={{ touchAction: 'none' }}
                className="w-12 h-12 rounded-md bg-[#0d121a]/75 border border-white/30 text-white flex items-center justify-center active:bg-[#f4b942] active:text-[#0d121a]"
              >
                <Megaphone className="w-5 h-5" />
              </button>
              <button
                type="button"
                onClick={onInteract}
                style={{ touchAction: 'none' }}
                className="w-12 h-12 rounded-md bg-[#f4b942] border-2 border-[#0d121a] text-[#0d121a] font-bold text-[10px] uppercase flex items-center justify-center"
              >
                EXIT
              </button>
            </div>
            <button
              type="button"
              onPointerDown={() => onTouchInput({ brake: true })}
              onPointerUp={() => onTouchInput({ brake: false })}
              onPointerCancel={() => onTouchInput({ brake: false })}
              onPointerLeave={() => onTouchInput({ brake: false })}
              style={{ touchAction: 'none' }}
              className="w-14 h-16 rounded-md bg-[#dc2626]/85 border-2 border-[#0d121a] text-white font-bold text-[11px] uppercase flex items-center justify-center"
            >
              BRK
            </button>
            <button
              type="button"
              onPointerDown={() => onTouchInput({ gas: true })}
              onPointerUp={() => onTouchInput({ gas: false })}
              onPointerCancel={() => onTouchInput({ gas: false })}
              onPointerLeave={() => onTouchInput({ gas: false })}
              style={{ touchAction: 'none' }}
              className="w-16 h-20 rounded-md bg-[#22c55e]/90 border-2 border-[#0d121a] text-[#0d121a] font-bold text-xs uppercase flex items-center justify-center"
            >
              GAS
            </button>
          </div>
        )}
      </div>

      {/* Desktop Compact Key Hint Strip */}
      {!showTouch && !hud.interactPrompt && (
        <div className="fixed bottom-2.5 left-1/2 -translate-x-1/2 pointer-events-none">
          <p className="px-3 py-1 bg-[#0d121a]/78 border border-white/10 text-[#f1f5f9] text-[11px] font-medium tracking-wide whitespace-nowrap rounded-xs">
            {hud.inVehicle
              ? 'WASD Drive · H Horn · E Exit · Drag Mouse Camera · Esc Pause'
              : 'WASD Move · Shift Sprint · Space Jump · Click Fire · RMB Aim/Scope · E Enter · 1-8 Weapons'}
          </p>
        </div>
      )}
    </div>
  );
}
