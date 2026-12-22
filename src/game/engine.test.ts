import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addTrauma,
  applyDamage,
  ARENA_HEIGHT,
  ARENA_MARGIN,
  ARENA_WIDTH,
  buildWavePlan,
  calculateKillScore,
  clampDt,
  countActiveTokens,
  createHitStop,
  createTraumaState,
  isTargetInSlashArc,
  pickEdgeSpawn,
  resetHitStop,
  resolveArenaCollision,
  SLASH_HALF_ARC,
  SLASH_RADIUS,
  sliderToGain,
  stepTrauma,
  triggerHitStop,
  updateHitStop,
} from './rules';

test('clampDt caps spikes to 0.05s and rejects invalid values', () => {
  assert.equal(clampDt(0.016), 0.016);
  assert.equal(clampDt(2.5), 0.05);
  assert.equal(clampDt(-1), 0);
  assert.equal(clampDt(Number.NaN), 0);
});

test('overlapping hit-stops preserve previous timeScale and wait for longest deadline', () => {
  const hs = createHitStop();
  triggerHitStop(hs, 1.0, 0.08, 0.05);
  assert.equal(updateHitStop(hs, 1.02), 0.05);

  // Overlapping second hit 30ms later extends deadline without corrupting previousScale
  triggerHitStop(hs, 1.03, 0.08, 0.05);
  assert.equal(updateHitStop(hs, 1.09), 0.05); // first expired, second still active!
  assert.equal(updateHitStop(hs, 1.12), 1.0); // both expired, restored to 1.0

  resetHitStop(hs);
  assert.equal(hs.currentScale, 1);
  assert.equal(hs.until, 0);
});

test('trauma decays to 0 within 1/decay real seconds and yields zero offset', () => {
  const t = createTraumaState(2.0);
  addTrauma(t, 1.0);
  assert.equal(t.trauma, 1.0);

  stepTrauma(t, 0.25, 1.0);
  assert.equal(t.trauma, 0.5);

  const final = stepTrauma(t, 0.3, 1.0);
  assert.equal(t.trauma, 0);
  assert.equal(final.offsetX, 0);
  assert.equal(final.offsetY, 0);
  assert.equal(final.roll, 0);
});

test('sliderToGain uses quadratic curve with true silence at 0', () => {
  assert.equal(sliderToGain(0), 0);
  assert.equal(sliderToGain(-0.5), 0);
  assert.equal(sliderToGain(0.5), 0.25);
  assert.equal(sliderToGain(1), 1);
  assert.equal(sliderToGain(2), 1);
});

test('isTargetInSlashArc hits enemies in front arc and misses behind', () => {
  assert.equal(
    isTargetInSlashArc(100, 100, 0, SLASH_RADIUS, SLASH_HALF_ARC, 165, 100, 16),
    true,
  );
  assert.equal(
    isTargetInSlashArc(100, 100, 0, SLASH_RADIUS, SLASH_HALF_ARC, 20, 100, 16),
    false,
  );
  assert.equal(
    isTargetInSlashArc(100, 100, 0, SLASH_RADIUS, SLASH_HALF_ARC, 260, 100, 16),
    false,
  );
});

test('resolveArenaCollision clamps entity inside walls and pushes out of pillars', () => {
  const wall = resolveArenaCollision(10, 400, 20);
  assert.equal(wall.hitWall, true);
  assert.equal(wall.x, ARENA_MARGIN + 20);

  const pillarHit = resolveArenaCollision(310, 245, 20);
  assert.equal(pillarHit.hitPillar, true);
  assert.ok(Math.hypot(pillarHit.x - 310, pillarHit.y - 240) >= 34 + 20 - 0.01);
});

test('applyDamage reaches 0 cleanly for reachable game over', () => {
  assert.equal(applyDamage(1, 1), 0);
  assert.equal(applyDamage(2, 5), 0);
  assert.equal(applyDamage(5, 0), 5);
});

test('buildWavePlan escalates spawn count, archetype mix, token pool, and speed', () => {
  const w1 = buildWavePlan(1);
  const w3 = buildWavePlan(3);
  const w6 = buildWavePlan(6);

  assert.equal(w1.enemies.length, 3);
  assert.ok(w1.enemies.includes('beetle'));
  assert.ok(w1.enemies.includes('archer'));
  assert.ok(w3.enemies.length > w1.enemies.length);
  assert.ok(w3.enemies.includes('charger'));
  assert.ok(w3.enemies.includes('bomber'));
  assert.ok(w6.maxAttackTokens >= w1.maxAttackTokens && w6.maxAttackTokens <= 5);
  assert.ok(w6.speedScale > w1.speedScale);
});

test('calculateKillScore rewards shatter and deflect bonuses with combo scaling', () => {
  const normal = calculateKillScore('charger', 0, 'normal');
  const deflect = calculateKillScore('charger', 0, 'deflect');
  const shatter = calculateKillScore('charger', 4, 'shatter');
  assert.ok(deflect > normal);
  assert.ok(shatter > deflect);
});

test('countActiveTokens ignores KO enemies', () => {
  const count = countActiveTokens([
    { hasToken: true, state: 'windup' },
    { hasToken: true, state: 'ko' },
    { hasToken: false, state: 'approach' },
    { hasToken: true, state: 'active' },
  ]);
  assert.equal(count, 2);
});

test('pickEdgeSpawn keeps spawns inside courtyard and away from player', () => {
  let seed = 42;
  const rng = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let i = 0; i < 20; i++) {
    const p = pickEdgeSpawn(ARENA_WIDTH / 2, ARENA_HEIGHT / 2, rng);
    assert.ok(p.x >= ARENA_MARGIN && p.x <= ARENA_WIDTH - ARENA_MARGIN);
    assert.ok(p.y >= ARENA_MARGIN && p.y <= ARENA_HEIGHT - ARENA_MARGIN);
    assert.ok(Math.hypot(p.x - ARENA_WIDTH / 2, p.y - ARENA_HEIGHT / 2) >= 240);
  }
});
