import { SoundEngine } from './audio';
import { ArenaRenderer } from './renderer';
import {
  addTrauma,
  applyDamage,
  ARENA_HEIGHT,
  ARENA_MARGIN,
  ARENA_WIDTH,
  buildWavePlan,
  calculateKillScore,
  circlesOverlap,
  clamp,
  clampDt,
  COMBO_DURATION,
  countActiveTokens,
  createHitStop,
  createTraumaState,
  damp,
  isTargetInSlashArc,
  normalize,
  pickEdgeSpawn,
  resetHitStop,
  resolveArenaCollision,
  SLASH_HALF_ARC,
  SLASH_RADIUS,
  stepTrauma,
  triggerHitStop,
  updateHitStop,
} from './rules';
import {
  Banner,
  DustMote,
  Enemy,
  EnemyKind,
  FloatingCallout,
  GamePhase,
  GameSettings,
  HazardRing,
  HudSnapshot,
  Particle,
  Player,
  Projectile,
  RunSummary,
  ShardPickup,
} from './types';

const STORAGE_BEST_KEY = 'sunshard_best_v1';
const STORAGE_SETTINGS_KEY = 'sunshard_settings_v1';

const PARTICLE_POOL_SIZE = 240;
const CALLOUT_POOL_SIZE = 24;

const DEFAULT_SETTINGS: GameSettings = {
  muted: false,
  sfxVolume: 0.75,
  shakeStrength: 0.85,
  reduceFlashing: false,
};

function loadBest(): { bestScore: number; highestWave: number } {
  try {
    const raw = localStorage.getItem(STORAGE_BEST_KEY);
    if (!raw) return { bestScore: 0, highestWave: 0 };
    const parsed = JSON.parse(raw);
    return {
      bestScore: typeof parsed.bestScore === 'number' ? parsed.bestScore : 0,
      highestWave: typeof parsed.highestWave === 'number' ? parsed.highestWave : 0,
    };
  } catch {
    return { bestScore: 0, highestWave: 0 };
  }
}

function saveBest(bestScore: number, highestWave: number): void {
  try {
    localStorage.setItem(STORAGE_BEST_KEY, JSON.stringify({ bestScore, highestWave }));
  } catch {
    // ignore storage errors
  }
}

function loadSettings(): GameSettings {
  try {
    const raw = localStorage.getItem(STORAGE_SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    const p = JSON.parse(raw);
    return {
      muted: Boolean(p.muted),
      sfxVolume: typeof p.sfxVolume === 'number' ? clamp(p.sfxVolume, 0, 1) : DEFAULT_SETTINGS.sfxVolume,
      shakeStrength:
        typeof p.shakeStrength === 'number' ? clamp(p.shakeStrength, 0, 1) : DEFAULT_SETTINGS.shakeStrength,
      reduceFlashing: Boolean(p.reduceFlashing),
    };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

function saveSettings(s: GameSettings): void {
  try {
    localStorage.setItem(STORAGE_SETTINGS_KEY, JSON.stringify(s));
  } catch {
    // ignore storage errors
  }
}

export class GameEngine {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private renderer = new ArenaRenderer();
  private audio = new SoundEngine();
  private onHudUpdate: (snapshot: HudSnapshot) => void;
  private onSettingsUpdate: (settings: GameSettings) => void;

  private rafId: number | null = null;
  private resizeObserver: ResizeObserver | null = null;
  private dpr = 1;
  private lastFrameMs = 0;
  private realTime = 0;
  private simTime = 0;
  private runElapsed = 0;
  private lastHudPush = 0;

  private phase: GamePhase = 'title';
  private settings: GameSettings = loadSettings();
  private best = loadBest();
  private hitStop = createHitStop();
  private trauma = createTraumaState(2.1);
  private screenFlashAlpha = 0;
  private defeatDelayTimer = 0;

  private nextId = 1;
  private player: Player;
  private enemies: Enemy[] = [];
  private projectiles: Projectile[] = [];
  private hazards: HazardRing[] = [];
  private shards: ShardPickup[] = [];
  private particles: Particle[] = [];
  private particleCursor = 0;
  private callouts: FloatingCallout[] = [];
  private calloutCursor = 0;
  private dust: DustMote[] = [];
  private banners: Banner[] = [];

  private score = 0;
  private combo = 0;
  private comboTimer = 0;
  private wave = 1;
  private maxAttackTokens = 2;
  private speedScale = 1;
  private wavePendingClearTimer = 0;
  private waveBanner: string | null = null;
  private waveBannerTimer = 0;
  private enemiesDefeated = 0;
  private deflects = 0;
  private shatters = 0;
  private damagedSlot: number | null = null;
  private damagedSlotTimer = 0;
  private summary: RunSummary | null = null;

  // Input state (continuous held + focus-loss hygiene)
  private heldKeys = new Set<string>();
  private pointerWorldX = ARENA_WIDTH * 0.5 + 120;
  private pointerWorldY = ARENA_HEIGHT * 0.5;
  private pointerActive = false;
  private mouseDown = false;
  private pendingSlash = false;
  private pendingDash = false;
  private lastMoveDirX = 1;
  private lastMoveDirY = 0;
  private stepDustAccum = 0;

  constructor(
    canvas: HTMLCanvasElement,
    onHudUpdate: (snapshot: HudSnapshot) => void,
    onSettingsUpdate: (settings: GameSettings) => void,
    autostart: boolean,
  ) {
    this.canvas = canvas;
    const context = canvas.getContext('2d', { alpha: false });
    if (!context) throw new Error('Canvas 2D context unavailable');
    this.ctx = context;
    this.onHudUpdate = onHudUpdate;
    this.onSettingsUpdate = onSettingsUpdate;

    // Pre-allocate zero-GC pools
    for (let i = 0; i < PARTICLE_POOL_SIZE; i++) {
      this.particles.push({
        active: false,
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        size: 4,
        life: 0,
        maxLife: 0.4,
        color: '#E08E1B',
        drag: 0.92,
        kind: 'spark',
        rot: 0,
        spin: 0,
      });
    }
    for (let i = 0; i < CALLOUT_POOL_SIZE; i++) {
      this.callouts.push({
        active: false,
        x: 0,
        y: 0,
        vy: -55,
        text: '',
        color: '#FFF5D1',
        life: 0,
        maxLife: 0.7,
        scale: 1,
      });
    }

    this.initAmbientDecor();
    this.player = this.createPlayer();
    this.seedTitleScene();

    this.audio.setMuted(this.settings.muted);
    this.audio.setSfxVolume(this.settings.sfxVolume);
    this.onSettingsUpdate({ ...this.settings });

    this.bindEvents();
    this.handleResize();

    if (autostart) {
      this.startNewRun(false);
    } else {
      this.setPhase('title');
    }

    this.lastFrameMs = performance.now();
    this.loop(this.lastFrameMs);
  }

  private initAmbientDecor(): void {
    this.dust = [];
    for (let i = 0; i < 28; i++) {
      this.dust.push({
        x: ARENA_MARGIN + Math.random() * (ARENA_WIDTH - ARENA_MARGIN * 2),
        y: ARENA_MARGIN + Math.random() * (ARENA_HEIGHT - ARENA_MARGIN * 2),
        r: 1.4 + Math.random() * 2.2,
        speedX: 8 + Math.random() * 14,
        speedY: -4 + Math.random() * 8,
        alpha: 0.25 + Math.random() * 0.45,
        phase: Math.random() * Math.PI * 2,
      });
    }
    this.banners = [
      { x: 148, y: ARENA_MARGIN + 2, angle: 0, phase: 0.2, color: '#B8392E' },
      { x: ARENA_WIDTH - 148, y: ARENA_MARGIN + 2, angle: 0, phase: 1.5, color: '#B8392E' },
      { x: 256, y: ARENA_MARGIN + 2, angle: 0, phase: 2.8, color: '#1F7A8C' },
      { x: ARENA_WIDTH - 256, y: ARENA_MARGIN + 2, angle: 0, phase: 0.9, color: '#1F7A8C' },
    ];
  }

  private createPlayer(): Player {
    return {
      x: ARENA_WIDTH * 0.5,
      y: ARENA_HEIGHT * 0.5,
      vx: 0,
      vy: 0,
      r: 20,
      angle: 0,
      hp: 5,
      maxHp: 5,
      invulnTimer: 0,
      flashTimer: 0,
      walkDist: 0,
      scaleX: 1,
      scaleY: 1,
      slashPhase: 'none',
      slashTimer: 0,
      slashAngle: 0,
      slashDir: 1,
      slashCooldown: 0,
      slashHitIds: new Set<number>(),
      dashTimer: 0,
      dashCooldown: 0,
      dashMaxCooldown: 0.72,
      dashDirX: 1,
      dashDirY: 0,
      ghosts: [],
      slashBuffer: 0,
      dashBuffer: 0,
    };
  }

  private seedTitleScene(): void {
    this.enemies = [];
    this.projectiles = [];
    this.hazards = [];
    this.shards = [];
    this.player = this.createPlayer();
    this.player.y = ARENA_HEIGHT * 0.56;
    this.player.angle = -Math.PI * 0.12;
    // Ambient circling sentinels in open courtyard zones (clear of stone pillars)
    const e1 = this.createEnemy('beetle', 1085, 395);
    e1.state = 'idle';
    const e2 = this.createEnemy('archer', 865, 650);
    e2.state = 'idle';
    const e3 = this.createEnemy('charger', 195, 405);
    e3.state = 'idle';
    this.enemies.push(e1, e2, e3);
  }

  private createEnemy(kind: EnemyKind, x: number, y: number): Enemy {
    const stats: Record<EnemyKind, { r: number; hp: number }> = {
      beetle: { r: 16, hp: 2 },
      archer: { r: 18, hp: 2 },
      charger: { r: 24, hp: 4 },
      bomber: { r: 21, hp: 3 },
    };
    return {
      id: this.nextId++,
      kind,
      x,
      y,
      vx: 0,
      vy: 0,
      r: stats[kind].r,
      hp: stats[kind].hp,
      maxHp: stats[kind].hp,
      angle: Math.atan2(ARENA_HEIGHT * 0.5 - y, ARENA_WIDTH * 0.5 - x),
      state: 'approach',
      stateTimer: 0,
      flashTimer: 0,
      scaleX: 1,
      scaleY: 1,
      hasToken: false,
      strafeSign: Math.random() > 0.5 ? 1 : -1,
      targetX: x,
      targetY: y,
      chargeDirX: 1,
      chargeDirY: 0,
      koRot: 0,
      koSpin: 0,
      walkDist: 0,
      attackCooldown: 0.9 + Math.random() * 1.1,
    };
  }

  private setPhase(next: GamePhase): void {
    this.phase = next;
    document.body.dataset.state = next;
    this.audio.setGameplayActive(next === 'playing');
    if (next !== 'playing') {
      this.clearHeldInputs();
    }
    this.pushHud(true);
  }

  public startNewRun(fromUserGesture = true): void {
    if (fromUserGesture) {
      this.audio.unlock();
      this.audio.playUiClick();
    }

    // Cleanly reset all run state, timers, pools, and hit-stop
    resetHitStop(this.hitStop);
    this.trauma.trauma = 0;
    this.screenFlashAlpha = 0;
    this.defeatDelayTimer = 0;
    this.simTime = 0;
    this.runElapsed = 0;
    this.score = 0;
    this.combo = 0;
    this.comboTimer = 0;
    this.wave = 1;
    this.enemiesDefeated = 0;
    this.deflects = 0;
    this.shatters = 0;
    this.damagedSlot = null;
    this.damagedSlotTimer = 0;
    this.summary = null;
    this.wavePendingClearTimer = 0;

    this.enemies = [];
    this.projectiles = [];
    this.hazards = [];
    this.shards = [];
    for (let i = 0; i < this.particles.length; i++) this.particles[i].active = false;
    for (let i = 0; i < this.callouts.length; i++) this.callouts[i].active = false;

    this.player = this.createPlayer();
    this.lastMoveDirX = 1;
    this.lastMoveDirY = 0;
    this.clearHeldInputs();
    this.canvas.focus?.();

    this.spawnWave(1);
    this.setPhase('playing');
  }

  public togglePause(): void {
    if (this.phase === 'playing') {
      this.audio.playUiClick();
      this.setPhase('paused');
    } else if (this.phase === 'paused') {
      this.audio.unlock();
      this.audio.playUiClick();
      this.clearHeldInputs();
      this.setPhase('playing');
    }
  }

  public returnToTitle(): void {
    this.audio.playUiClick();
    resetHitStop(this.hitStop);
    this.trauma.trauma = 0;
    this.defeatDelayTimer = 0;
    this.summary = null;
    this.seedTitleScene();
    this.setPhase('title');
  }

  public toggleMute(): void {
    this.audio.unlock();
    this.settings = { ...this.settings, muted: !this.settings.muted };
    this.audio.setMuted(this.settings.muted);
    saveSettings(this.settings);
    this.onSettingsUpdate({ ...this.settings });
    this.pushHud(true);
  }

  public updateSettings(patch: Partial<GameSettings>): void {
    this.audio.unlock();
    this.settings = {
      ...this.settings,
      ...patch,
      sfxVolume: patch.sfxVolume !== undefined ? clamp(patch.sfxVolume, 0, 1) : this.settings.sfxVolume,
      shakeStrength:
        patch.shakeStrength !== undefined ? clamp(patch.shakeStrength, 0, 1) : this.settings.shakeStrength,
    };
    this.audio.setMuted(this.settings.muted);
    this.audio.setSfxVolume(this.settings.sfxVolume);
    saveSettings(this.settings);
    this.onSettingsUpdate({ ...this.settings });
    this.pushHud(true);
  }

  private spawnWave(waveNum: number): void {
    const plan = buildWavePlan(waveNum);
    this.wave = plan.wave;
    this.maxAttackTokens = plan.maxAttackTokens;
    this.speedScale = plan.speedScale;
    this.waveBanner = `Wave ${waveNum}`;
    this.waveBannerTimer = 1.9;

    for (let i = 0; i < plan.enemies.length; i++) {
      const kind = plan.enemies[i];
      const pos = pickEdgeSpawn(this.player.x, this.player.y);
      const enemy = this.createEnemy(kind, pos.x, pos.y);
      // Opening grace delay so player survives the first seconds with zero unfair hits
      enemy.attackCooldown = waveNum === 1 ? 3.2 + i * 0.85 : 1.0 + i * 0.4;
      this.enemies.push(enemy);
      this.emitBurst(pos.x, pos.y, 7, '#E08E1B', 'dust', 90);
    }

    if (waveNum > 1) {
      this.audio.playWaveClear();
      // Reward milestone sustain every 2 waves
      if (waveNum % 2 === 1 && this.player.hp < this.player.maxHp) {
        this.spawnShard(ARENA_WIDTH * 0.5, ARENA_HEIGHT * 0.5, 0, true);
      }
    }
    this.pushHud(true);
  }

  private clearHeldInputs(): void {
    this.heldKeys.clear();
    this.mouseDown = false;
    this.pendingSlash = false;
    this.pendingDash = false;
  }

  private bindEvents(): void {
    window.addEventListener('keydown', this.handleKeyDown, { passive: false });
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleBlur);
    document.addEventListener('visibilitychange', this.handleVisibilityChange);

    this.canvas.addEventListener('pointermove', this.handlePointerMove);
    this.canvas.addEventListener('pointerdown', this.handlePointerDown);
    window.addEventListener('pointerup', this.handlePointerUp);
    this.canvas.addEventListener('contextmenu', this.handleContextMenu);

    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => this.handleResize());
      if (this.canvas.parentElement) {
        this.resizeObserver.observe(this.canvas.parentElement);
      }
    }
    window.addEventListener('resize', this.handleResize);
  }

  public dispose(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleBlur);
    document.removeEventListener('visibilitychange', this.handleVisibilityChange);
    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('pointerup', this.handlePointerUp);

    this.canvas.removeEventListener('pointermove', this.handlePointerMove);
    this.canvas.removeEventListener('pointerdown', this.handlePointerDown);
    this.canvas.removeEventListener('contextmenu', this.handleContextMenu);

    this.resizeObserver?.disconnect();
    this.audio.dispose();
  }

  private handleResize = (): void => {
    const parent = this.canvas.parentElement;
    const width = parent ? parent.clientWidth : window.innerWidth;
    const height = parent ? parent.clientHeight : window.innerHeight;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.max(1, Math.floor(width * this.dpr));
    this.canvas.height = Math.max(1, Math.floor(height * this.dpr));
    this.canvas.style.width = `${width}px`;
    this.canvas.style.height = `${height}px`;
    this.renderer.computeViewport(width, height);
  };

  private handleBlur = (): void => {
    this.clearHeldInputs();
  };

  private handleVisibilityChange = (): void => {
    if (document.hidden) {
      this.clearHeldInputs();
    }
  };

  private handleContextMenu = (e: MouseEvent): void => {
    e.preventDefault();
  };

  private handleKeyDown = (e: KeyboardEvent): void => {
    const code = e.code;
    const isNavKey =
      code === 'ArrowUp' ||
      code === 'ArrowDown' ||
      code === 'ArrowLeft' ||
      code === 'ArrowRight' ||
      code === 'Space';
    if (isNavKey) {
      e.preventDefault();
    }

    const firstPress = !e.repeat && !this.heldKeys.has(code);
    this.heldKeys.add(code);

    if (firstPress && code === 'KeyM') {
      this.toggleMute();
      return;
    }

    if (this.phase === 'title') {
      if (firstPress && (code === 'Enter' || code === 'Space')) {
        this.startNewRun();
      }
      return;
    }

    if (this.phase === 'gameover') {
      if (firstPress && (code === 'Enter' || code === 'Space' || code === 'KeyR')) {
        this.startNewRun();
      }
      return;
    }

    if (firstPress && (code === 'Escape' || code === 'KeyP')) {
      this.togglePause();
      return;
    }

    if (firstPress && code === 'KeyR' && (this.phase === 'playing' || this.phase === 'paused')) {
      this.startNewRun();
      return;
    }

    if (this.phase === 'playing' && firstPress) {
      if (code === 'Space' || code === 'KeyJ' || code === 'KeyF') {
        this.audio.unlock();
        this.pendingSlash = true;
      }
      if (code === 'ShiftLeft' || code === 'ShiftRight' || code === 'KeyK') {
        this.audio.unlock();
        this.pendingDash = true;
      }
    }
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    this.heldKeys.delete(e.code);
  };

  private handlePointerMove = (e: PointerEvent): void => {
    const rect = this.canvas.getBoundingClientRect();
    const world = this.renderer.screenToWorld(e.clientX - rect.left, e.clientY - rect.top);
    this.pointerWorldX = world.x;
    this.pointerWorldY = world.y;
    this.pointerActive = true;
  };

  private handlePointerDown = (e: PointerEvent): void => {
    if (this.phase !== 'playing') return;
    this.audio.unlock();
    const rect = this.canvas.getBoundingClientRect();
    const world = this.renderer.screenToWorld(e.clientX - rect.left, e.clientY - rect.top);
    this.pointerWorldX = world.x;
    this.pointerWorldY = world.y;
    this.pointerActive = true;

    if (e.button === 2) {
      this.pendingDash = true;
    } else if (e.button === 0) {
      this.mouseDown = true;
      this.pendingSlash = true;
    }
  };

  private handlePointerUp = (e: PointerEvent): void => {
    if (e.button === 0) {
      this.mouseDown = false;
    }
  };

  private loop = (nowMs: number): void => {
    this.rafId = requestAnimationFrame(this.loop);
    const rawDt = (nowMs - this.lastFrameMs) / 1000;
    this.lastFrameMs = nowMs;
    const dt = clampDt(rawDt);
    this.realTime += dt;

    // Always animate screen shake & flash decay on REAL (unscaled) time
    const shake = stepTrauma(this.trauma, dt, this.settings.shakeStrength);
    if (this.screenFlashAlpha > 0) {
      this.screenFlashAlpha = Math.max(0, this.screenFlashAlpha - dt * 1.4);
    }

    // Tick ambient drifting dust even on title
    this.updateDust(dt);

    if (this.phase === 'title') {
      this.updateTitleScene(dt);
    } else if (this.phase === 'playing') {
      const timeScale = updateHitStop(this.hitStop, this.realTime);
      const simDt = dt * timeScale;
      this.updateParticlesAndCallouts(dt); // particles/callouts look snappier ticking slightly during hitstop

      if (this.defeatDelayTimer > 0) {
        this.defeatDelayTimer -= dt;
        if (this.defeatDelayTimer <= 0) {
          this.finalizeGameOver();
        }
      } else {
        this.runElapsed += dt;
        this.simTime += simDt;
        this.stepSimulation(simDt, dt);
      }
    }

    this.renderer.render(this.ctx, this.dpr, {
      phase: this.phase,
      time: this.realTime,
      player: this.player,
      enemies: this.enemies,
      projectiles: this.projectiles,
      hazards: this.hazards,
      shards: this.shards,
      particles: this.particles,
      callouts: this.callouts,
      dust: this.dust,
      banners: this.banners,
      shakeX: shake.offsetX,
      shakeY: shake.offsetY,
      shakeRoll: shake.roll,
      screenFlashAlpha: this.screenFlashAlpha,
      settings: this.settings,
    });

    // Throttled HUD updates for continuous gauges (never 60Hz React setState!)
    if (this.phase === 'playing' && nowMs - this.lastHudPush > 80) {
      this.pushHud(false);
    }
  };

  private updateDust(dt: number): void {
    for (let i = 0; i < this.dust.length; i++) {
      const m = this.dust[i];
      m.x += m.speedX * dt;
      m.y += (m.speedY + Math.sin(this.realTime + m.phase) * 4) * dt;
      if (m.x > ARENA_WIDTH - ARENA_MARGIN) m.x = ARENA_MARGIN;
      if (m.y < ARENA_MARGIN) m.y = ARENA_HEIGHT - ARENA_MARGIN;
      if (m.y > ARENA_HEIGHT - ARENA_MARGIN) m.y = ARENA_MARGIN;
    }
  }

  private updateTitleScene(dt: number): void {
    // Gentle living world on title screen
    this.player.walkDist += dt * 4;
    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i];
      e.walkDist += dt * 16;
      const orbitA = this.realTime * 0.25 + i * 2.1;
      e.angle = orbitA + Math.PI * 0.5;
      if (e.kind === 'beetle') {
        e.x = 1090 + Math.cos(orbitA) * 34;
        e.y = 395 + Math.sin(orbitA) * 44;
      } else if (e.kind === 'archer') {
        e.x = 875 + Math.cos(orbitA * 0.7) * 38;
        e.y = 650 + Math.sin(orbitA * 0.7) * 18;
      } else {
        e.x = 195 + Math.cos(orbitA * 0.5) * 26;
        e.y = 405 + Math.sin(orbitA * 0.5) * 42;
      }
    }
  }

  private stepSimulation(simDt: number, realDt: number): void {
    // Wave banner & combo timer
    if (this.waveBannerTimer > 0) {
      this.waveBannerTimer -= realDt;
      if (this.waveBannerTimer <= 0) {
        this.waveBanner = null;
        this.pushHud(true);
      }
    }
    if (this.damagedSlotTimer > 0) {
      this.damagedSlotTimer -= realDt;
      if (this.damagedSlotTimer <= 0) {
        this.damagedSlot = null;
        this.pushHud(true);
      }
    }
    if (this.combo > 0) {
      this.comboTimer -= simDt;
      if (this.comboTimer <= 0) {
        this.combo = 0;
        this.comboTimer = 0;
        this.pushHud(true);
      }
    }

    // Queue edge-triggered inputs into 0.12s buffers so presses during hitstop/cooldown fire crisply!
    if (this.pendingSlash) {
      this.player.slashBuffer = 0.12;
      this.pendingSlash = false;
    } else if (this.player.slashBuffer > 0) {
      this.player.slashBuffer = Math.max(0, this.player.slashBuffer - realDt);
    }

    if (this.pendingDash) {
      this.player.dashBuffer = 0.12;
      this.pendingDash = false;
    } else if (this.player.dashBuffer > 0) {
      this.player.dashBuffer = Math.max(0, this.player.dashBuffer - realDt);
    }

    if (simDt <= 0) return;

    this.updatePlayer(simDt);
    this.updateEnemies(simDt);
    this.updateProjectiles(simDt);
    this.updateHazards(simDt);
    this.updateShards(simDt);

    // Check wave completion
    let aliveCount = 0;
    for (let i = 0; i < this.enemies.length; i++) {
      if (this.enemies[i].state !== 'ko') aliveCount++;
    }
    if (aliveCount === 0) {
      this.wavePendingClearTimer += simDt;
      if (this.wavePendingClearTimer >= 0.85) {
        this.wavePendingClearTimer = 0;
        this.spawnWave(this.wave + 1);
      }
    }
  }

  private updatePlayer(dt: number): void {
    const p = this.player;
    if (p.invulnTimer > 0) p.invulnTimer = Math.max(0, p.invulnTimer - dt);
    if (p.flashTimer > 0) p.flashTimer = Math.max(0, p.flashTimer - dt);
    if (p.dashCooldown > 0) p.dashCooldown = Math.max(0, p.dashCooldown - dt);
    if (p.slashCooldown > 0) p.slashCooldown = Math.max(0, p.slashCooldown - dt);

    // Fade dash ghosts
    for (let i = p.ghosts.length - 1; i >= 0; i--) {
      p.ghosts[i].alpha -= dt * 4.5;
      if (p.ghosts[i].alpha <= 0) p.ghosts.splice(i, 1);
    }

    // Damp squash-and-stretch back to rest (1, 1)
    p.scaleX = damp(p.scaleX, 1, 14, dt);
    p.scaleY = damp(p.scaleY, 1, 14, dt);

    // Read directional input
    let ix = 0;
    let iy = 0;
    if (this.heldKeys.has('KeyW') || this.heldKeys.has('ArrowUp')) iy -= 1;
    if (this.heldKeys.has('KeyS') || this.heldKeys.has('ArrowDown')) iy += 1;
    if (this.heldKeys.has('KeyA') || this.heldKeys.has('ArrowLeft')) ix -= 1;
    if (this.heldKeys.has('KeyD') || this.heldKeys.has('ArrowRight')) ix += 1;
    const input = normalize(ix, iy);
    if (input.len > 0) {
      this.lastMoveDirX = input.x;
      this.lastMoveDirY = input.y;
    }

    // Aim angle: pointer when used, otherwise movement facing
    if (this.pointerActive) {
      p.angle = Math.atan2(this.pointerWorldY - p.y, this.pointerWorldX - p.x);
    } else if (input.len > 0) {
      p.angle = Math.atan2(input.y, input.x);
    }

    // Try Dash from buffer
    if (p.dashBuffer > 0 && p.dashCooldown <= 0 && p.dashTimer <= 0) {
      p.dashBuffer = 0;
      p.dashTimer = 0.17;
      p.dashCooldown = p.dashMaxCooldown;
      p.invulnTimer = Math.max(p.invulnTimer, 0.23);
      if (input.len > 0) {
        p.dashDirX = input.x;
        p.dashDirY = input.y;
      } else {
        p.dashDirX = this.lastMoveDirX;
        p.dashDirY = this.lastMoveDirY;
      }
      p.scaleX = 1.24;
      p.scaleY = 0.78;
      this.audio.playDash();
      this.emitBurst(p.x, p.y, 6, '#D9C59F', 'dust', 120);
    }

    // Try Slash from buffer (or slow held click cadence — never frame-spamming)
    const wantsSlash =
      p.slashBuffer > 0 ||
      (this.mouseDown && p.slashPhase === 'none' && p.slashCooldown <= 0);
    if (wantsSlash && p.slashPhase === 'none' && p.slashCooldown <= 0) {
      p.slashBuffer = 0;
      p.slashPhase = 'windup';
      p.slashTimer = 0.045;
      p.slashAngle = p.angle;
      p.slashDir *= -1;
      p.slashHitIds.clear();
      p.scaleX = 0.92;
      p.scaleY = 1.1;
    }

    // Slash state machine: windup -> active -> recovery
    if (p.slashPhase !== 'none') {
      p.slashTimer -= dt;
      if (p.slashPhase === 'windup' && p.slashTimer <= 0) {
        p.slashPhase = 'active';
        p.slashTimer = 0.12;
        p.scaleX = 1.18;
        p.scaleY = 0.86;
        // Slight forward lunge for melee punch
        p.vx += Math.cos(p.slashAngle) * 140;
        p.vy += Math.sin(p.slashAngle) * 140;
        this.audio.playSlash();
      } else if (p.slashPhase === 'active') {
        this.checkSlashHits();
        if (p.slashTimer <= 0) {
          p.slashPhase = 'recovery';
          p.slashTimer = 0.08;
        }
      } else if (p.slashPhase === 'recovery' && p.slashTimer <= 0) {
        p.slashPhase = 'none';
        p.slashCooldown = 0.14;
      }
    }

    // Movement velocity
    if (p.dashTimer > 0) {
      p.dashTimer -= dt;
      const dashSpeed = 760;
      p.vx = p.dashDirX * dashSpeed;
      p.vy = p.dashDirY * dashSpeed;
      p.ghosts.push({ x: p.x, y: p.y, angle: p.angle, alpha: 0.9 });
      this.checkDashShatter();
    } else {
      const moveSpeed = 300;
      const targetVx = input.x * moveSpeed;
      const targetVy = input.y * moveSpeed;
      const accel = input.len > 0 ? 15 : 13;
      p.vx = damp(p.vx, targetVx, accel, dt);
      p.vy = damp(p.vy, targetVy, accel, dt);
    }

    const prevX = p.x;
    const prevY = p.y;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    const resolved = resolveArenaCollision(p.x, p.y, p.r);
    p.x = resolved.x;
    p.y = resolved.y;

    const moved = Math.hypot(p.x - prevX, p.y - prevY);
    p.walkDist += moved;
    this.stepDustAccum += moved;
    if (this.stepDustAccum > 42 && p.dashTimer <= 0) {
      this.stepDustAccum = 0;
      this.spawnParticle(p.x - this.lastMoveDirX * 10, p.y + 12, (Math.random() - 0.5) * 24, -10, 4.5, 0.32, '#C9B591', 'dust', 0.9);
    }
  }

  private checkSlashHits(): void {
    const p = this.player;

    // 1. Deflect enemy projectiles back at double speed!
    for (let i = 0; i < this.projectiles.length; i++) {
      const pr = this.projectiles[i];
      if (pr.reflected) continue;
      if (
        isTargetInSlashArc(p.x, p.y, p.slashAngle, SLASH_RADIUS + 12, SLASH_HALF_ARC + 0.14, pr.x, pr.y, pr.r + 4)
      ) {
        pr.reflected = true;
        pr.life = 0;
        pr.damage = 3;
        const speed = Math.hypot(pr.vx, pr.vy) * 1.85;
        pr.vx = Math.cos(p.slashAngle) * speed;
        pr.vy = Math.sin(p.slashAngle) * speed;

        this.deflects++;
        this.incrementCombo();
        this.score += 50;
        addTrauma(this.trauma, 0.38);
        triggerHitStop(this.hitStop, this.realTime, 0.055, 0.04);
        this.screenFlashAlpha = 0.12;
        this.audio.playDeflect();
        this.emitBurst(pr.x, pr.y, 14, '#1F7A8C', 'spark', 220);
        this.spawnRing(pr.x, pr.y, 26, '#1F7A8C');
        this.spawnCallout(pr.x, pr.y - 20, 'DEFLECT!', '#1F7A8C', 1.1);
        this.pushHud(true);
      }
    }

    // 2. Strike enemies inside crescent arc
    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i];
      if (e.state === 'ko' || p.slashHitIds.has(e.id)) continue;
      if (isTargetInSlashArc(p.x, p.y, p.slashAngle, SLASH_RADIUS, SLASH_HALF_ARC, e.x, e.y, e.r)) {
        p.slashHitIds.add(e.id);
        const dir = normalize(e.x - p.x, e.y - p.y);
        const isCrit = e.state === 'stunned' || e.state === 'recover';
        this.damageEnemy(e, isCrit ? 3 : 1, dir.x, dir.y, isCrit ? 'shatter' : 'normal');
      }
    }
  }

  private checkDashShatter(): void {
    const p = this.player;
    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i];
      if (e.state === 'ko') continue;
      if (
        (e.state === 'stunned' || e.state === 'recover' || e.state === 'windup') &&
        circlesOverlap(p.x, p.y, p.r + 6, e.x, e.y, e.r)
      ) {
        const dir = normalize(p.dashDirX, p.dashDirY);
        this.damageEnemy(e, 2, dir.x, dir.y, 'shatter');
      }
    }
  }

  private damageEnemy(
    e: Enemy,
    dmg: number,
    knockX: number,
    knockY: number,
    bonus: 'normal' | 'deflect' | 'shatter',
  ): void {
    e.hp = Math.max(0, e.hp - dmg);
    e.flashTimer = 0.08;
    e.scaleX = 1.25;
    e.scaleY = 0.78;
    const knockForce = e.kind === 'charger' ? 210 : 340;
    e.vx += knockX * knockForce;
    e.vy += knockY * knockForce;

    if (bonus === 'shatter') {
      this.shatters++;
      this.spawnCallout(e.x, e.y - 24, 'SHATTER!', '#E08E1B', 1.15);
      this.audio.playShatter();
      triggerHitStop(this.hitStop, this.realTime, 0.065, 0.04);
      addTrauma(this.trauma, 0.48);
      this.screenFlashAlpha = 0.14;
      this.emitBurst(e.x, e.y, 18, '#F5B73B', 'chip', 260);
      this.spawnRing(e.x, e.y, 34, '#E08E1B');
    } else {
      this.audio.playHit(e.hp <= 0);
      triggerHitStop(this.hitStop, this.realTime, e.hp <= 0 ? 0.05 : 0.025, 0.05);
      addTrauma(this.trauma, e.hp <= 0 ? 0.34 : 0.18);
      this.emitBurst(e.x, e.y, e.hp <= 0 ? 16 : 8, '#D9643A', 'spark', 200);
    }

    if (e.hp <= 0) {
      e.state = 'ko';
      e.stateTimer = 0.36;
      e.hasToken = false;
      e.koRot = e.angle;
      e.koSpin = (Math.random() > 0.5 ? 1 : -1) * 9;
      e.vx = knockX * 360;
      e.vy = knockY * 360;
      this.enemiesDefeated++;
      this.incrementCombo();
      const pts = calculateKillScore(e.kind, this.combo, bonus);
      this.score += pts;
      this.spawnCallout(e.x, e.y - 8, `+${pts}`, '#FFF4CE', 0.95);
      this.spawnShard(e.x, e.y, 35, false);
      this.pushHud(true);
    } else if (bonus === 'shatter') {
      // Interrupt windup into brief stun
      e.state = 'stunned';
      e.stateTimer = 0.75;
      e.hasToken = false;
    }
  }

  private incrementCombo(): void {
    this.combo++;
    this.comboTimer = COMBO_DURATION;
  }

  private hurtPlayer(sourceX: number, sourceY: number, amount = 1): void {
    const p = this.player;
    if (p.invulnTimer > 0 || this.defeatDelayTimer > 0) return;

    const prevHp = p.hp;
    p.hp = applyDamage(p.hp, amount);
    this.damagedSlot = Math.max(0, prevHp - 1);
    this.damagedSlotTimer = 0.45;

    p.invulnTimer = 0.95;
    p.flashTimer = 0.14;
    p.scaleX = 0.78;
    p.scaleY = 1.24;
    this.combo = 0;
    this.comboTimer = 0;

    const away = normalize(p.x - sourceX, p.y - sourceY);
    p.vx += away.x * 320;
    p.vy += away.y * 320;

    addTrauma(this.trauma, 0.72);
    triggerHitStop(this.hitStop, this.realTime, 0.08, 0.03);
    this.screenFlashAlpha = 0.16;
    this.audio.playPlayerHurt();
    this.emitBurst(p.x, p.y, 18, '#C8372D', 'spark', 240);
    this.spawnRing(p.x, p.y, 40, '#C8372D');

    if (p.hp <= 0) {
      // Dramatic final beat before showing Game Over modal
      this.defeatDelayTimer = 0.55;
      this.audio.playDefeat();
    }
    this.pushHud(true);
  }

  private finalizeGameOver(): void {
    const isNewBest = this.score > this.best.bestScore;
    if (isNewBest) this.best.bestScore = this.score;
    if (this.wave > this.best.highestWave) this.best.highestWave = this.wave;
    saveBest(this.best.bestScore, this.best.highestWave);

    this.summary = {
      score: this.score,
      bestScore: this.best.bestScore,
      wave: this.wave,
      highestWave: this.best.highestWave,
      enemiesDefeated: this.enemiesDefeated,
      deflects: this.deflects,
      shatters: this.shatters,
      elapsedSec: Math.round(this.runElapsed),
      isNewBest,
    };
    this.setPhase('gameover');
  }

  private updateEnemies(dt: number): void {
    const p = this.player;
    let activeTokens = countActiveTokens(this.enemies);

    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      if (e.flashTimer > 0) e.flashTimer = Math.max(0, e.flashTimer - dt);
      e.scaleX = damp(e.scaleX, 1, 12, dt);
      e.scaleY = damp(e.scaleY, 1, 12, dt);

      // KO topple & dissolve transition
      if (e.state === 'ko') {
        e.stateTimer -= dt;
        e.koRot += e.koSpin * dt;
        e.x += e.vx * dt;
        e.y += e.vy * dt;
        e.vx *= Math.pow(0.06, dt);
        e.vy *= Math.pow(0.06, dt);
        if (e.stateTimer <= 0) {
          this.enemies.splice(i, 1);
        }
        continue;
      }

      if (e.state === 'stunned' || e.state === 'recover') {
        e.stateTimer -= dt;
        e.vx = damp(e.vx, 0, 8, dt);
        e.vy = damp(e.vy, 0, 8, dt);
        if (e.stateTimer <= 0) {
          e.state = 'approach';
          e.attackCooldown = 0.8 + Math.random() * 0.5;
        }
        this.moveAndCollideEnemy(e, dt);
        continue;
      }

      const toPlayer = normalize(p.x - e.x, p.y - e.y);
      const dist = toPlayer.len;
      if (e.attackCooldown > 0) e.attackCooldown = Math.max(0, e.attackCooldown - dt);

      // --- 4 genuinely distinct archetype policies ---
      if (e.kind === 'beetle') {
        // Archetype 1: Weaving Swarmer with crouch lunge telegraph
        if (e.state === 'approach') {
          e.angle = Math.atan2(toPlayer.y, toPlayer.x);
          const weaveX = -toPlayer.y * e.strafeSign * 0.35;
          const weaveY = toPlayer.x * e.strafeSign * 0.35;
          const speed = 138 * this.speedScale;
          e.vx = damp(e.vx, (toPlayer.x + weaveX) * speed, 6, dt);
          e.vy = damp(e.vy, (toPlayer.y + weaveY) * speed, 6, dt);

          if (dist < 140 && e.attackCooldown <= 0 && activeTokens < this.maxAttackTokens) {
            e.state = 'windup';
            e.stateTimer = 0.38;
            e.hasToken = true;
            activeTokens++;
            e.chargeDirX = toPlayer.x;
            e.chargeDirY = toPlayer.y;
            e.scaleX = 0.82;
            e.scaleY = 1.22;
          }
        } else if (e.state === 'windup') {
          e.stateTimer -= dt;
          e.vx = damp(e.vx, 0, 12, dt);
          e.vy = damp(e.vy, 0, 12, dt);
          if (e.stateTimer <= 0) {
            e.state = 'active';
            e.stateTimer = 0.24;
            e.vx = e.chargeDirX * 420 * this.speedScale;
            e.vy = e.chargeDirY * 420 * this.speedScale;
            e.scaleX = 1.24;
            e.scaleY = 0.8;
          }
        } else if (e.state === 'active') {
          e.stateTimer -= dt;
          if (circlesOverlap(e.x, e.y, e.r, p.x, p.y, p.r)) {
            this.hurtPlayer(e.x, e.y, 1);
            e.state = 'recover';
            e.stateTimer = 0.45;
            e.hasToken = false;
            activeTokens = Math.max(0, activeTokens - 1);
          } else if (e.stateTimer <= 0) {
            e.state = 'approach';
            e.hasToken = false;
            activeTokens = Math.max(0, activeTokens - 1);
            e.attackCooldown = 1.15;
          }
        }
      } else if (e.kind === 'archer') {
        // Archetype 2: Distance-keeping Kiter with sightline telegraph & parryable bolt
        e.angle = Math.atan2(toPlayer.y, toPlayer.x);
        if (e.state === 'approach') {
          let moveX = -toPlayer.y * e.strafeSign * 0.7;
          let moveY = toPlayer.x * e.strafeSign * 0.7;
          if (dist < 240) {
            moveX -= toPlayer.x * 0.85;
            moveY -= toPlayer.y * 0.85;
          } else if (dist > 370) {
            moveX += toPlayer.x * 0.85;
            moveY += toPlayer.y * 0.85;
          }
          const m = normalize(moveX, moveY);
          const speed = 108 * this.speedScale;
          e.vx = damp(e.vx, m.x * speed, 6, dt);
          e.vy = damp(e.vy, m.y * speed, 6, dt);

          if (e.attackCooldown <= 0 && activeTokens < this.maxAttackTokens) {
            e.state = 'windup';
            e.stateTimer = 0.68;
            e.hasToken = true;
            activeTokens++;
            this.audio.playTelegraph('archer');
          }
        } else if (e.state === 'windup') {
          e.stateTimer -= dt;
          e.vx = damp(e.vx, 0, 12, dt);
          e.vy = damp(e.vy, 0, 12, dt);
          if (e.stateTimer <= 0) {
            const boltSpeed = 320 * this.speedScale;
            this.projectiles.push({
              id: this.nextId++,
              x: e.x + Math.cos(e.angle) * (e.r + 8),
              y: e.y + Math.sin(e.angle) * (e.r + 8),
              vx: Math.cos(e.angle) * boltSpeed,
              vy: Math.sin(e.angle) * boltSpeed,
              r: 9,
              reflected: false,
              life: 0,
              maxLife: 4.5,
              damage: 1,
            });
            e.scaleX = 0.84;
            e.scaleY = 1.16;
            e.state = 'approach';
            e.hasToken = false;
            activeTokens = Math.max(0, activeTokens - 1);
            e.attackCooldown = 1.9 + Math.random() * 0.5;
            e.strafeSign *= -1;
          }
        }
      } else if (e.kind === 'charger') {
        // Archetype 3: Shielded Line-of-Sight Charger (wall slam stuns for SHATTER!)
        if (e.state === 'approach') {
          e.angle = Math.atan2(toPlayer.y, toPlayer.x);
          const speed = 78 * this.speedScale;
          e.vx = damp(e.vx, toPlayer.x * speed, 4, dt);
          e.vy = damp(e.vy, toPlayer.y * speed, 4, dt);

          if (dist < 420 && e.attackCooldown <= 0 && activeTokens < this.maxAttackTokens) {
            e.state = 'windup';
            e.stateTimer = 0.72;
            e.hasToken = true;
            activeTokens++;
            e.chargeDirX = toPlayer.x;
            e.chargeDirY = toPlayer.y;
            e.angle = Math.atan2(e.chargeDirY, e.chargeDirX);
            this.audio.playTelegraph('charger');
          }
        } else if (e.state === 'windup') {
          e.stateTimer -= dt;
          e.vx = damp(e.vx, 0, 14, dt);
          e.vy = damp(e.vy, 0, 14, dt);
          e.scaleX = 1.08 + Math.sin(this.realTime * 28) * 0.04;
          e.scaleY = 0.94;
          if (e.stateTimer <= 0) {
            e.state = 'active';
            e.stateTimer = 0.65;
            e.vx = e.chargeDirX * 520 * this.speedScale;
            e.vy = e.chargeDirY * 520 * this.speedScale;
          }
        } else if (e.state === 'active') {
          e.stateTimer -= dt;
          if (circlesOverlap(e.x, e.y, e.r, p.x, p.y, p.r)) {
            this.hurtPlayer(e.x, e.y, 1);
            e.state = 'recover';
            e.stateTimer = 0.85;
            e.hasToken = false;
            activeTokens = Math.max(0, activeTokens - 1);
          } else if (e.stateTimer <= 0) {
            e.state = 'recover';
            e.stateTimer = 0.95;
            e.hasToken = false;
            activeTokens = Math.max(0, activeTokens - 1);
          }
        }
      } else {
        // Archetype 4: Kiln Bomber (area-denial slag ring)
        e.angle = Math.atan2(toPlayer.y, toPlayer.x);
        if (e.state === 'approach') {
          let moveX = -toPlayer.y * e.strafeSign * 0.8;
          let moveY = toPlayer.x * e.strafeSign * 0.8;
          if (dist < 220) {
            moveX -= toPlayer.x;
            moveY -= toPlayer.y;
          }
          const m = normalize(moveX, moveY);
          const speed = 88 * this.speedScale;
          e.vx = damp(e.vx, m.x * speed, 5, dt);
          e.vy = damp(e.vy, m.y * speed, 5, dt);

          if (e.attackCooldown <= 0 && activeTokens < this.maxAttackTokens) {
            e.state = 'windup';
            e.stateTimer = 0.45;
            e.hasToken = true;
            activeTokens++;
            e.targetX = clamp(p.x + p.vx * 0.25, ARENA_MARGIN + 70, ARENA_WIDTH - ARENA_MARGIN - 70);
            e.targetY = clamp(p.y + p.vy * 0.25, ARENA_MARGIN + 70, ARENA_HEIGHT - ARENA_MARGIN - 70);
            this.audio.playTelegraph('bomber');
          }
        } else if (e.state === 'windup') {
          e.stateTimer -= dt;
          e.vx = damp(e.vx, 0, 10, dt);
          e.vy = damp(e.vy, 0, 10, dt);
          if (e.stateTimer <= 0) {
            this.hazards.push({
              id: this.nextId++,
              x: e.targetX,
              y: e.targetY,
              r: 10,
              maxR: 72,
              timer: 0,
              duration: 0.95,
              detonated: false,
              fadeTimer: 0.35,
            });
            e.state = 'approach';
            e.hasToken = false;
            activeTokens = Math.max(0, activeTokens - 1);
            e.attackCooldown = 2.6 + Math.random() * 0.7;
          }
        }
      }

      // Soft separation so enemies don't stack into a single blob
      for (let j = i + 1; j < this.enemies.length; j++) {
        const other = this.enemies[j];
        if (other.state === 'ko') continue;
        const dx = e.x - other.x;
        const dy = e.y - other.y;
        const minD = e.r + other.r + 6;
        const dSq = dx * dx + dy * dy;
        if (dSq > 0 && dSq < minD * minD) {
          const d = Math.sqrt(dSq);
          const push = (minD - d) * 4.5 * dt;
          const nx = dx / d;
          const ny = dy / d;
          e.x += nx * push;
          e.y += ny * push;
          other.x -= nx * push;
          other.y -= ny * push;
        }
      }

      const hitInfo = this.moveAndCollideEnemy(e, dt);
      if (e.kind === 'charger' && e.state === 'active' && (hitInfo.hitWall || hitInfo.hitPillar)) {
        // Wall slam stuns the charger for a juicy Dash-Shatter combo!
        e.state = 'stunned';
        e.stateTimer = 1.25;
        e.hasToken = false;
        e.vx = -e.chargeDirX * 140;
        e.vy = -e.chargeDirY * 140;
        addTrauma(this.trauma, 0.42);
        this.audio.playHit(true);
        this.emitBurst(e.x, e.y, 12, '#B89B72', 'chip', 200);
        this.spawnCallout(e.x, e.y - 26, 'STUNNED!', '#1F7A8C', 0.95);
      }
    }
  }

  private moveAndCollideEnemy(
    e: Enemy,
    dt: number,
  ): { hitWall: boolean; hitPillar: boolean } {
    const prevX = e.x;
    const prevY = e.y;
    e.x += e.vx * dt;
    e.y += e.vy * dt;
    const res = resolveArenaCollision(e.x, e.y, e.r);
    e.x = res.x;
    e.y = res.y;
    e.walkDist += Math.hypot(e.x - prevX, e.y - prevY);
    return { hitWall: res.hitWall, hitPillar: res.hitPillar };
  }

  private updateProjectiles(dt: number): void {
    const p = this.player;
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const pr = this.projectiles[i];
      pr.life += dt;
      pr.x += pr.vx * dt;
      pr.y += pr.vy * dt;

      const hitBound = resolveArenaCollision(pr.x, pr.y, pr.r);
      if (hitBound.hitWall || hitBound.hitPillar || pr.life >= pr.maxLife) {
        this.emitBurst(pr.x, pr.y, 6, pr.reflected ? '#1F7A8C' : '#C8372D', 'spark', 130);
        this.projectiles.splice(i, 1);
        continue;
      }

      if (!pr.reflected) {
        if (circlesOverlap(pr.x, pr.y, pr.r, p.x, p.y, p.r - 2)) {
          this.hurtPlayer(pr.x, pr.y, pr.damage);
          this.projectiles.splice(i, 1);
        }
      } else {
        for (let j = 0; j < this.enemies.length; j++) {
          const e = this.enemies[j];
          if (e.state === 'ko') continue;
          if (circlesOverlap(pr.x, pr.y, pr.r + 4, e.x, e.y, e.r)) {
            const dir = normalize(pr.vx, pr.vy);
            this.damageEnemy(e, pr.damage, dir.x, dir.y, 'deflect');
            this.projectiles.splice(i, 1);
            break;
          }
        }
      }
    }
  }

  private updateHazards(dt: number): void {
    const p = this.player;
    for (let i = this.hazards.length - 1; i >= 0; i--) {
      const h = this.hazards[i];
      if (!h.detonated) {
        h.timer += dt;
        if (h.timer >= h.duration) {
          h.detonated = true;
          this.audio.playHit(true);
          addTrauma(this.trauma, 0.35);
          this.emitBurst(h.x, h.y, 16, '#E08E1B', 'spark', 220);
          this.spawnRing(h.x, h.y, h.maxR * 0.65, '#C8372D');
          if (circlesOverlap(h.x, h.y, h.maxR - 6, p.x, p.y, p.r)) {
            this.hurtPlayer(h.x, h.y, 1);
          }
        }
      } else {
        h.fadeTimer -= dt;
        if (h.fadeTimer <= 0) {
          this.hazards.splice(i, 1);
        }
      }
    }
  }

  private spawnShard(x: number, y: number, value: number, heals: boolean): void {
    const a = Math.random() * Math.PI * 2;
    this.shards.push({
      id: this.nextId++,
      x,
      y,
      vx: Math.cos(a) * 90,
      vy: Math.sin(a) * 90,
      value,
      life: 10,
      bobPhase: Math.random() * Math.PI * 2,
      heals,
    });
  }

  private updateShards(dt: number): void {
    const p = this.player;
    for (let i = this.shards.length - 1; i >= 0; i--) {
      const s = this.shards[i];
      s.life -= dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.vx *= Math.pow(0.05, dt);
      s.vy *= Math.pow(0.05, dt);

      const dx = p.x - s.x;
      const dy = p.y - s.y;
      const dist = Math.hypot(dx, dy);
      if (dist < 130 && dist > 1) {
        const pull = (1 - dist / 130) * 520;
        s.x += (dx / dist) * pull * dt;
        s.y += (dy / dist) * pull * dt;
      }

      if (dist < p.r + 14) {
        if (s.heals && p.hp < p.maxHp) {
          p.hp = Math.min(p.maxHp, p.hp + 1);
          this.spawnCallout(s.x, s.y - 12, '+1 HP', '#2D9E78', 1.0);
        } else {
          this.score += s.value + this.combo * 5;
          this.spawnCallout(s.x, s.y - 12, `+${s.value}`, '#F5B73B', 0.85);
        }
        this.audio.playPickup(this.combo);
        this.emitBurst(s.x, s.y, 6, s.heals ? '#2D9E78' : '#F5B73B', 'spark', 120);
        this.shards.splice(i, 1);
        this.pushHud(true);
      } else if (s.life <= 0) {
        this.shards.splice(i, 1);
      }
    }
  }

  private updateParticlesAndCallouts(dt: number): void {
    for (let i = 0; i < this.particles.length; i++) {
      const pt = this.particles[i];
      if (!pt.active) continue;
      pt.life -= dt;
      if (pt.life <= 0) {
        pt.active = false;
        continue;
      }
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.vx *= Math.pow(pt.drag, dt * 60);
      pt.vy *= Math.pow(pt.drag, dt * 60);
      pt.rot += pt.spin * dt;
    }

    for (let i = 0; i < this.callouts.length; i++) {
      const c = this.callouts[i];
      if (!c.active) continue;
      c.life -= dt;
      if (c.life <= 0) {
        c.active = false;
        continue;
      }
      c.y += c.vy * dt;
      c.vy *= Math.pow(0.15, dt);
    }
  }

  private spawnParticle(
    x: number,
    y: number,
    vx: number,
    vy: number,
    size: number,
    maxLife: number,
    color: string,
    kind: Particle['kind'],
    drag: number,
  ): void {
    const pt = this.particles[this.particleCursor];
    this.particleCursor = (this.particleCursor + 1) % PARTICLE_POOL_SIZE;
    pt.active = true;
    pt.x = x;
    pt.y = y;
    pt.vx = vx;
    pt.vy = vy;
    pt.size = size;
    pt.life = maxLife;
    pt.maxLife = maxLife;
    pt.color = color;
    pt.kind = kind;
    pt.drag = drag;
    pt.rot = Math.random() * Math.PI * 2;
    pt.spin = (Math.random() - 0.5) * 14;
  }

  private emitBurst(
    x: number,
    y: number,
    count: number,
    color: string,
    kind: Particle['kind'],
    speed: number,
  ): void {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = speed * (0.45 + Math.random() * 0.75);
      this.spawnParticle(
        x,
        y,
        Math.cos(a) * sp,
        Math.sin(a) * sp,
        kind === 'chip' ? 7 + Math.random() * 4 : 3.5 + Math.random() * 3.5,
        0.26 + Math.random() * 0.24,
        color,
        kind,
        kind === 'dust' ? 0.88 : 0.91,
      );
    }
  }

  private spawnRing(x: number, y: number, size: number, color: string): void {
    this.spawnParticle(x, y, 0, 0, size, 0.28, color, 'ring', 1);
  }

  private spawnCallout(x: number, y: number, text: string, color: string, scale = 1): void {
    const c = this.callouts[this.calloutCursor];
    this.calloutCursor = (this.calloutCursor + 1) % CALLOUT_POOL_SIZE;
    c.active = true;
    c.x = x;
    c.y = y;
    c.vy = -78;
    c.text = text;
    c.color = color;
    c.life = 0.75;
    c.maxLife = 0.75;
    c.scale = scale;
  }

  private pushHud(force: boolean): void {
    const now = performance.now();
    if (!force && now - this.lastHudPush < 70) return;
    this.lastHudPush = now;

    let enemiesLeft = 0;
    for (let i = 0; i < this.enemies.length; i++) {
      if (this.enemies[i].state !== 'ko') enemiesLeft++;
    }

    this.onHudUpdate({
      phase: this.phase,
      hp: this.player.hp,
      maxHp: this.player.maxHp,
      damagedSlot: this.damagedSlot,
      score: this.score,
      bestScore: Math.max(this.best.bestScore, this.score),
      combo: this.combo,
      comboTimerRatio: this.combo > 0 ? clamp(this.comboTimer / COMBO_DURATION, 0, 1) : 0,
      wave: this.wave,
      waveBanner: this.waveBanner,
      enemiesLeft,
      deflects: this.deflects,
      shatters: this.shatters,
      dashReadyRatio:
        this.player.dashCooldown <= 0
          ? 1
          : clamp(1 - this.player.dashCooldown / this.player.dashMaxCooldown, 0, 1),
      muted: this.settings.muted,
      hintVisible: this.runElapsed < 8,
      summary: this.summary,
    });
  }
}
