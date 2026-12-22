export type GamePhase = 'title' | 'playing' | 'paused' | 'gameover';

export type EnemyKind = 'beetle' | 'archer' | 'charger' | 'bomber';

export type EnemyState =
  | 'idle'
  | 'approach'
  | 'windup'
  | 'active'
  | 'recover'
  | 'stunned'
  | 'ko';

export interface Vec2 {
  x: number;
  y: number;
}

export interface Pillar {
  x: number;
  y: number;
  r: number;
}

export interface Player {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  angle: number;
  hp: number;
  maxHp: number;
  invulnTimer: number;
  flashTimer: number;
  walkDist: number;
  scaleX: number;
  scaleY: number;
  // Slash attack state (windup -> active -> recovery)
  slashPhase: 'none' | 'windup' | 'active' | 'recovery';
  slashTimer: number;
  slashAngle: number;
  slashDir: number; // alternates +1 / -1
  slashCooldown: number;
  slashHitIds: Set<number>;
  // Dash state
  dashTimer: number;
  dashCooldown: number;
  dashMaxCooldown: number;
  dashDirX: number;
  dashDirY: number;
  ghosts: Array<{ x: number; y: number; angle: number; alpha: number }>;
  // Input buffers
  slashBuffer: number;
  dashBuffer: number;
}

export interface Enemy {
  id: number;
  kind: EnemyKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  hp: number;
  maxHp: number;
  angle: number;
  state: EnemyState;
  stateTimer: number;
  flashTimer: number;
  scaleX: number;
  scaleY: number;
  hasToken: boolean;
  // Archetype specifics
  strafeSign: number;
  targetX: number;
  targetY: number;
  chargeDirX: number;
  chargeDirY: number;
  koRot: number;
  koSpin: number;
  walkDist: number;
  attackCooldown: number;
}

export interface Projectile {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  reflected: boolean;
  life: number;
  maxLife: number;
  damage: number;
}

export interface HazardRing {
  id: number;
  x: number;
  y: number;
  r: number;
  maxR: number;
  timer: number;
  duration: number;
  detonated: boolean;
  fadeTimer: number;
}

export interface ShardPickup {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  value: number;
  life: number;
  bobPhase: number;
  heals: boolean;
}

export interface Particle {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  life: number;
  maxLife: number;
  color: string;
  drag: number;
  kind: 'spark' | 'dust' | 'ring' | 'chip';
  rot: number;
  spin: number;
}

export interface FloatingCallout {
  active: boolean;
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
  scale: number;
}

export interface DustMote {
  x: number;
  y: number;
  r: number;
  speedX: number;
  speedY: number;
  alpha: number;
  phase: number;
}

export interface Banner {
  x: number;
  y: number;
  angle: number;
  phase: number;
  color: string;
}

export interface GameSettings {
  muted: boolean;
  sfxVolume: number; // 0..1
  shakeStrength: number; // 0..1
  reduceFlashing: boolean;
}

export interface RunSummary {
  score: number;
  bestScore: number;
  wave: number;
  highestWave: number;
  enemiesDefeated: number;
  deflects: number;
  shatters: number;
  elapsedSec: number;
  isNewBest: boolean;
}

export interface HudSnapshot {
  phase: GamePhase;
  hp: number;
  maxHp: number;
  damagedSlot: number | null;
  score: number;
  bestScore: number;
  combo: number;
  comboTimerRatio: number;
  wave: number;
  waveBanner: string | null;
  enemiesLeft: number;
  deflects: number;
  shatters: number;
  dashReadyRatio: number;
  muted: boolean;
  hintVisible: boolean;
  summary: RunSummary | null;
}

export interface HitStopState {
  until: number;
  previousScale: number;
  currentScale: number;
}

export interface TraumaState {
  trauma: number;
  t: number;
  decay: number;
  maxOffsetX: number;
  maxOffsetY: number;
  maxRoll: number;
}
