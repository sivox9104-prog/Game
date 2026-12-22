import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createInitialInventory,
  createWantedState,
  formatTimeHours,
  hasLineOfSight,
  heatToStars,
  isPortraitViewport,
  performReload,
  registerCrime,
  resolveCircleAgainstWorld,
  stepWantedState,
  WEAPON_CATALOG,
} from './rules';

test('wanted system uses severity thresholds instead of +1 star per action', () => {
  const w = createWantedState();
  // Unwitnessed minor gunshot does NOT trigger wanted status
  assert.equal(registerCrime(w, 'gunshot_public', 1, 0, 0, false, false), false);
  assert.equal(w.stars, 0);

  // Witnessed minor gunshot increases heat gently, still below 1 star
  assert.equal(registerCrime(w, 'gunshot_public', 2, 0, 0, false, true), true);
  assert.equal(w.stars, 0);
  assert.ok(w.heat > 0 && w.heat < 35);

  // Vehicle theft seen by police reaches 1 star
  registerCrime(w, 'vehicle_theft', 4, 10, 10, true, true);
  assert.equal(w.stars, 1);
  assert.equal(w.alert, 'pursuing');

  // Attacking police jumps severity meaningfully
  registerCrime(w, 'attack_police', 5, 10, 10, true, true);
  assert.ok(w.stars >= 2);
});

test('wanted stars decrease naturally after player escapes LOS', () => {
  const w = createWantedState();
  registerCrime(w, 'vehicle_theft', 1, 0, 0, true, true);
  assert.equal(w.stars, 1);

  // Lose LOS -> enters searching state
  stepWantedState(w, 3.0, false, 30, 30);
  assert.equal(w.alert, 'searching');

  // Stay hidden past search duration -> cools down to clear
  for (let i = 0; i < 40; i++) {
    stepWantedState(w, 0.5, false, 60, 60);
  }
  assert.equal(w.stars, 0);
  assert.equal(w.alert, 'clear');
  assert.equal(heatToStars(580), 6);
});

test('weapon reload pulls accurately from reserve ammo without inventing bullets', () => {
  const inv = createInitialInventory();
  const pistol = inv.find((x) => x.id === 'pistol')!;
  pistol.ammoInMag = 5;
  pistol.reserveAmmo = 8;

  assert.equal(performReload(pistol), true);
  assert.equal(pistol.ammoInMag, 13);
  assert.equal(pistol.reserveAmmo, 0);
  assert.equal(performReload(pistol), false);
  assert.ok(WEAPON_CATALOG.shotgun.pellets > 1);
});

test('resolveCircleAgainstWorld pushes actor smoothly out of buildings', () => {
  const box = [{ id: 'b1', minX: -5, maxX: 5, minZ: -5, maxZ: 5, height: 10, kind: 'building' as const }];
  const res = resolveCircleAgainstWorld(4.8, 0, 1.0, box);
  assert.equal(res.collided, true);
  assert.ok(res.x >= 6.0 - 0.01);
});

test('hasLineOfSight detects building occlusion accurately', () => {
  const box = [{ id: 'b1', minX: -2, maxX: 2, minZ: -2, maxZ: 2, height: 10, kind: 'building' as const }];
  assert.equal(hasLineOfSight(-10, 0, 10, 0, box), false);
  assert.equal(hasLineOfSight(-10, 8, 10, 8, box), true);
});

test('formatTimeHours and isPortraitViewport behave accurately', () => {
  assert.equal(formatTimeHours(14.5).label, 'Day');
  assert.equal(formatTimeHours(18.5).label, 'Sunset');
  assert.equal(formatTimeHours(23).label, 'Night');
  assert.equal(isPortraitViewport(390, 844), true);
  assert.equal(isPortraitViewport(844, 390), false);
  assert.equal(isPortraitViewport(1440, 900), false);
});

test('Phase 2 sniper, knife, interior door detection, and gyro deadzone', async () => {
  const { findNearestInteriorDoor, normalizeGyroSteer, VEHICLE_SPECS } = await import('./rules');
  assert.ok(WEAPON_CATALOG.sniper.damage >= 100);
  assert.equal(WEAPON_CATALOG.knife.magSize, 0);
  assert.ok(VEHICLE_SPECS.race.maxSpeed > VEHICLE_SPECS.sports.maxSpeed);
  assert.ok(VEHICLE_SPECS.ambulance && VEHICLE_SPECS.firetruck && VEHICLE_SPECS.delivery);

  assert.equal(findNearestInteriorDoor(-32.8, -29.8)?.id, 'police_hq');
  assert.equal(findNearestInteriorDoor(25, -31.8)?.id, 'bay_fuel');
  assert.equal(findNearestInteriorDoor(0, 0), null);

  assert.equal(normalizeGyroSteer(2.0), 0); // inside deadzone
  assert.ok(normalizeGyroSteer(18) > 0.4);
  assert.ok(normalizeGyroSteer(-40) === -1);
});

test('AAA upgrade: motorcycle/offroad, weather physics, ultra graphics, and mission cycling', async () => {
  const {
    VEHICLE_SPECS,
    getWeatherGripMultiplier,
    getWeatherBrakeMultiplier,
    getGraphicsProfile,
    createMissionState,
    advanceMission,
    getMissionHud,
    MISSION_CATALOG,
  } = await import('./rules');

  assert.equal(VEHICLE_SPECS.motorcycle.isTwoWheel, true);
  assert.ok(VEHICLE_SPECS.motorcycle.maxSpeed > VEHICLE_SPECS.sports.maxSpeed);
  assert.ok(VEHICLE_SPECS.offroad.height > VEHICLE_SPECS.sedan.height);

  assert.ok(getWeatherGripMultiplier('rain') < getWeatherGripMultiplier('cloudy'));
  assert.ok(getWeatherGripMultiplier('cloudy') < getWeatherGripMultiplier('clear'));
  assert.ok(getWeatherBrakeMultiplier('rain') < getWeatherBrakeMultiplier('clear'));

  assert.equal(getGraphicsProfile('ultra').bloom, true);
  assert.equal(getGraphicsProfile('ultra').shadows, true);
  assert.equal(getGraphicsProfile('low').shadows, false);
  assert.equal(getGraphicsProfile('high').bloom, false);

  const ms = createMissionState();
  const h0 = getMissionHud(ms, 0, 14);
  assert.equal(h0.title, MISSION_CATALOG[0].title);
  assert.ok(h0.distanceM > 50);

  // Far away -> does not advance
  assert.equal(advanceMission(ms, 0, 14).advanced, false);

  // Reach all checkpoints in mission 0 -> awards full reward and cycles to mission 1
  const firstDef = MISSION_CATALOG[0];
  for (let i = 0; i < firstDef.checkpoints.length - 1; i++) {
    const cp = firstDef.checkpoints[i];
    const r = advanceMission(ms, cp.x, cp.z);
    assert.equal(r.advanced, true);
    assert.equal(r.completedMission, null);
    assert.equal(r.reward, 150);
  }
  const lastCp = firstDef.checkpoints[firstDef.checkpoints.length - 1];
  const done = advanceMission(ms, lastCp.x, lastCp.z);
  assert.equal(done.advanced, true);
  assert.equal(done.completedMission?.id, firstDef.id);
  assert.equal(done.reward, firstDef.reward);
  assert.equal(ms.missionIndex, 1);
  assert.equal(ms.completedCount, 1);
});
