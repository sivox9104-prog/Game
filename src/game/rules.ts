import { EnemyKind, HitStopState, Pillar, TraumaState } from './types';

export const ARENA_WIDTH = 1280;
export const ARENA_HEIGHT = 800;
export const ARENA_MARGIN = 64;

export const SLASH_RADIUS = 88;
export const SLASH_HALF_ARC = Math.PI * 0.44; // ~158° wide arc

export const COMBO_DURATION = 3.2;

export const DEFAULT_PILLARS: ReadonlyArray<Pillar> = [
  { x: 310, y: 240, r: 34 },
  { x: 970, y: 240, r: 34 },
  { x: 310, y: 560, r: 34 },
  { x: 970, y: 560, r: 34 },
];

export function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function damp(current: number, target: number, lambda: number, dt: number): number {
  return lerp(current, target, 1 - Math.exp(-lambda * dt));
}

export function clampDt(rawDt: number): number {
  if (!Number.isFinite(rawDt) || rawDt < 0) return 0;
  return Math.min(rawDt, 0.05);
}

export function angleDiff(a: number, b: number): number {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}

export function normalize(x: number, y: number): { x: number; y: number; len: number } {
  const len = Math.hypot(x, y);
  if (len <= 1e-6) return { x: 0, y: 0, len: 0 };
  return { x: x / len, y: y / len, len };
}

/**
 * Quadratic slider-to-linear-gain mapping from audio-design skill.
 * Ensures smooth perceptual fade over full slider travel and true silence at 0.
 */
export function sliderToGain(slider01: number): number {
  const clamped = clamp(slider01, 0, 1);
  if (clamped <= 0) return 0;
  return clamped * clamped;
}

/**
 * Overlapping hit-stop manager (from game-feel skill).
 * Single owner: keeps the slowest timeScale until the latest deadline expires,
 * then restores the scale that was active before the first hit-stop started.
 */
export function createHitStop(): HitStopState {
  return { until: 0, previousScale: 1, currentScale: 1 };
}

export function triggerHitStop(
  state: HitStopState,
  nowSec: number,
  durationSec: number,
  slowScale = 0.05,
): void {
  if (durationSec <= 0) return;
  if (state.until === 0) {
    state.previousScale = state.currentScale;
  }
  state.until = Math.max(state.until, nowSec + durationSec);
  state.currentScale = Math.min(state.currentScale, Math.max(0, slowScale));
}

export function updateHitStop(state: HitStopState, nowSec: number): number {
  if (state.until > 0 && nowSec >= state.until) {
    state.currentScale = state.previousScale;
    state.until = 0;
  }
  return state.currentScale;
}

export function resetHitStop(state: HitStopState): void {
  if (state.until > 0) {
    state.currentScale = state.previousScale;
    state.until = 0;
  } else {
    state.currentScale = 1;
    state.previousScale = 1;
  }
}

/**
 * Trauma-based decaying screen shake (from game-feel skill).
 * Uses summed sines under trauma^2 and always ticks on real (unscaled) dt.
 */
export function createTraumaState(decay = 1.9): TraumaState {
  return {
    trauma: 0,
    t: 0,
    decay,
    maxOffsetX: 14,
    maxOffsetY: 11,
    maxRoll: 0.028,
  };
}

export function addTrauma(state: TraumaState, amount: number): void {
  state.trauma = clamp(state.trauma + Math.max(0, amount), 0, 1);
}

export function stepTrauma(
  state: TraumaState,
  realDt: number,
  strength: number,
): { offsetX: number; offsetY: number; roll: number } {
  if (state.trauma <= 0) {
    return { offsetX: 0, offsetY: 0, roll: 0 };
  }
  state.trauma = Math.max(0, state.trauma - state.decay * Math.max(0, realDt));
  if (state.trauma <= 0) {
    return { offsetX: 0, offsetY: 0, roll: 0 };
  }
  state.t += Math.max(0, realDt) * 34;
  const s = state.trauma * state.trauma * clamp(strength, 0, 1);
  return {
    offsetX: state.maxOffsetX * Math.sin(state.t * 1.7) * s,
    offsetY: state.maxOffsetY * Math.sin(state.t * 2.3 + 0.7) * s,
    roll: state.maxRoll * Math.sin(state.t * 1.1) * s,
  };
}

export function circlesOverlap(
  ax: number,
  ay: number,
  ar: number,
  bx: number,
  by: number,
  br: number,
): boolean {
  const dx = bx - ax;
  const dy = by - ay;
  const rSum = ar + br;
  return dx * dx + dy * dy <= rSum * rSum;
}

/**
 * Checks if a target circle intersects the player's melee slash arc.
 */
export function isTargetInSlashArc(
  originX: number,
  originY: number,
  slashAngle: number,
  slashRadius: number,
  halfArc: number,
  targetX: number,
  targetY: number,
  targetR: number,
): boolean {
  const dx = targetX - originX;
  const dy = targetY - originY;
  const dist = Math.hypot(dx, dy);
  if (dist > slashRadius + targetR) return false;
  if (dist <= targetR + 12) return true; // right on top of player
  const targetAngle = Math.atan2(dy, dx);
  const diff = Math.abs(angleDiff(slashAngle, targetAngle));
  const angularPad = Math.asin(clamp(targetR / Math.max(dist, 1), 0, 1));
  return diff <= halfArc + angularPad;
}

/**
 * Resolves a moving circle against courtyard bounds and stone pillars.
 */
export function resolveArenaCollision(
  x: number,
  y: number,
  r: number,
  pillars: ReadonlyArray<Pillar> = DEFAULT_PILLARS,
): { x: number; y: number; hitWall: boolean; hitPillar: boolean } {
  let nx = x;
  let ny = y;
  let hitWall = false;
  let hitPillar = false;

  const minX = ARENA_MARGIN + r;
  const maxX = ARENA_WIDTH - ARENA_MARGIN - r;
  const minY = ARENA_MARGIN + r;
  const maxY = ARENA_HEIGHT - ARENA_MARGIN - r;

  if (nx < minX) {
    nx = minX;
    hitWall = true;
  } else if (nx > maxX) {
    nx = maxX;
    hitWall = true;
  }
  if (ny < minY) {
    ny = minY;
    hitWall = true;
  } else if (ny > maxY) {
    ny = maxY;
    hitWall = true;
  }

  for (let i = 0; i < pillars.length; i++) {
    const p = pillars[i];
    const dx = nx - p.x;
    const dy = ny - p.y;
    const minDist = r + p.r;
    const distSq = dx * dx + dy * dy;
    if (distSq < minDist * minDist) {
      const dist = Math.sqrt(distSq);
      if (dist > 1e-4) {
        nx = p.x + (dx / dist) * minDist;
        ny = p.y + (dy / dist) * minDist;
      } else {
        nx = p.x + minDist;
      }
      hitPillar = true;
    }
  }

  return { x: nx, y: ny, hitWall, hitPillar };
}

/**
 * Pure damage helper — guarantees reachable defeat (no hidden HP floor).
 */
export function applyDamage(hp: number, amount: number): number {
  if (amount <= 0) return hp;
  return Math.max(0, hp - amount);
}

/**
 * Score calculation with combo multiplier and bonus tiers.
 */
export function calculateKillScore(
  kind: EnemyKind,
  combo: number,
  bonus: 'normal' | 'deflect' | 'shatter',
): number {
  const base: Record<EnemyKind, number> = {
    beetle: 100,
    archer: 160,
    charger: 240,
    bomber: 200,
  };
  const mult = bonus === 'shatter' ? 2 : bonus === 'deflect' ? 1.75 : 1;
  const comboFactor = 1 + Math.min(combo, 12) * 0.15;
  return Math.round(base[kind] * mult * comboFactor);
}

/**
 * Multi-knob wave generator: scales spawn count, archetype mix,
 * simultaneous attack token limit, and speed multiplier.
 */
export interface WavePlan {
  wave: number;
  enemies: EnemyKind[];
  maxAttackTokens: number;
  speedScale: number;
}

export function buildWavePlan(wave: number): WavePlan {
  const w = Math.max(1, Math.floor(wave));
  const enemies: EnemyKind[] = [];

  if (w === 1) {
    // Approachable opening: teach movement, slash, and deflect immediately
    enemies.push('beetle', 'beetle', 'archer');
  } else if (w === 2) {
    enemies.push('beetle', 'beetle', 'archer', 'charger');
  } else if (w === 3) {
    enemies.push('beetle', 'beetle', 'archer', 'archer', 'charger', 'bomber');
  } else {
    const beetleCount = 2 + Math.min(4, Math.floor(w / 2));
    const archerCount = 1 + Math.min(3, Math.floor((w - 1) / 2));
    const chargerCount = Math.min(3, 1 + Math.floor((w - 2) / 2));
    const bomberCount = Math.min(2, Math.floor((w - 1) / 3));
    for (let i = 0; i < beetleCount; i++) enemies.push('beetle');
    for (let i = 0; i < archerCount; i++) enemies.push('archer');
    for (let i = 0; i < chargerCount; i++) enemies.push('charger');
    for (let i = 0; i < bomberCount; i++) enemies.push('bomber');
  }

  return {
    wave: w,
    enemies,
    maxAttackTokens: clamp(1 + Math.floor(w / 2), 2, 5),
    speedScale: 1 + Math.min(0.45, (w - 1) * 0.055),
  };
}

/**
 * Crowd attack token pool check (from game_title_and_hud.md).
 * Limits concurrent attackers so waves remain readable and fair.
 */
export function countActiveTokens(enemies: ReadonlyArray<{ hasToken: boolean; state: string }>): number {
  let count = 0;
  for (let i = 0; i < enemies.length; i++) {
    if (enemies[i].hasToken && enemies[i].state !== 'ko') {
      count++;
    }
  }
  return count;
}

/**
 * Picks a safe spawn point along courtyard edges well away from the player.
 */
export function pickEdgeSpawn(
  playerX: number,
  playerY: number,
  rng: () => number = Math.random,
): { x: number; y: number } {
  let best = { x: ARENA_MARGIN + 60, y: ARENA_MARGIN + 60 };
  let bestDistSq = -1;

  for (let attempt = 0; attempt < 12; attempt++) {
    const side = Math.floor(rng() * 4);
    let x = ARENA_MARGIN + 52;
    let y = ARENA_MARGIN + 52;
    if (side === 0) {
      x = ARENA_MARGIN + 70 + rng() * (ARENA_WIDTH - ARENA_MARGIN * 2 - 140);
      y = ARENA_MARGIN + 46;
    } else if (side === 1) {
      x = ARENA_MARGIN + 70 + rng() * (ARENA_WIDTH - ARENA_MARGIN * 2 - 140);
      y = ARENA_HEIGHT - ARENA_MARGIN - 46;
    } else if (side === 2) {
      x = ARENA_MARGIN + 46;
      y = ARENA_MARGIN + 70 + rng() * (ARENA_HEIGHT - ARENA_MARGIN * 2 - 140);
    } else {
      x = ARENA_WIDTH - ARENA_MARGIN - 46;
      y = ARENA_MARGIN + 70 + rng() * (ARENA_HEIGHT - ARENA_MARGIN * 2 - 140);
    }
    const dx = x - playerX;
    const dy = y - playerY;
    const dSq = dx * dx + dy * dy;
    if (dSq >= 260 * 260) {
      return { x, y };
    }
    if (dSq > bestDistSq) {
      bestDistSq = dSq;
      best = { x, y };
    }
  }
  return best;
}
