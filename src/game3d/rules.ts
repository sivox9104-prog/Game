import {
  AABBCollider,
  CrimeType,
  GraphicsQuality,
  MissionDef,
  MissionHudInfo,
  MissionState,
  VehicleKind,
  VehicleSpec,
  WantedState,
  WeaponDef,
  WeaponId,
  WeaponState,
  WeatherMode,
} from './types';

export const CITY_HALF_SIZE = 104;
export const CITY_BLOCK_CENTERS: ReadonlyArray<number> = [-34, 34];

/**
 * Thresholds for the natural crime-severity 0-6 star wanted system.
 * Repeated minor incidents within a short window escalate heat smoothly
 * instead of mechanically adding +1 star per kill.
 */
export const WANTED_STAR_THRESHOLDS: ReadonlyArray<number> = [
  0,   // 0 stars
  35,  // 1 star: minor crime / suspicious
  100, // 2 stars: repeated minor or witnessed disturbance
  190, // 3 stars: serious violent crime / attacking police
  300, // 4 stars: major criminal activity & active pursuit
  430, // 5 stars: extreme danger
  580, // 6 stars: maximum coordinated pursuit
];

export const CRIME_BASE_SEVERITY: Record<CrimeType, { heat: number; label: string }> = {
  gunshot_public: { heat: 16, label: 'Shots Fired' },
  reckless_driving: { heat: 14, label: 'Reckless Driving' },
  vehicle_theft: { heat: 38, label: 'Vehicle Theft' },
  assault_npc: { heat: 28, label: 'Assault Reported' },
  hit_and_run: { heat: 44, label: 'Hit & Run' },
  attack_police: { heat: 72, label: 'Officer Under Fire' },
  vehicle_explosion: { heat: 95, label: 'Major Destruction' },
};

export function heatToStars(heat: number): number {
  const h = Math.max(0, heat);
  let stars = 0;
  for (let i = 1; i < WANTED_STAR_THRESHOLDS.length; i++) {
    if (h >= WANTED_STAR_THRESHOLDS[i]) stars = i;
  }
  return stars;
}

export function createWantedState(): WantedState {
  return {
    heat: 0,
    stars: 0,
    alert: 'clear',
    lastKnownX: 0,
    lastKnownZ: 0,
    timeSinceSeen: 0,
    searchDuration: 12,
    recentEventTimes: [],
    lastCrimeLabel: null,
  };
}

/**
 * Registers a crime event with witness visibility & recent-incident clustering.
 * Never naively bumps +1 star per action.
 */
export function registerCrime(
  state: WantedState,
  crime: CrimeType,
  nowSec: number,
  x: number,
  z: number,
  policeSees: boolean,
  witnessed: boolean,
): boolean {
  if (!policeSees && !witnessed) {
    // Unwitnessed minor offenses do not instantly alert police
    if (crime === 'gunshot_public' || crime === 'reckless_driving' || crime === 'vehicle_theft') {
      return false;
    }
  }

  // Keep only events from the last 10 seconds to group related incidents
  state.recentEventTimes = state.recentEventTimes.filter((t) => nowSec - t <= 10);
  const recentCount = state.recentEventTimes.length;
  state.recentEventTimes.push(nowSec);

  const info = CRIME_BASE_SEVERITY[crime];
  let delta = info.heat;

  // Unseen witness report is delayed/reduced compared to direct police LOS
  if (!policeSees) {
    delta *= 0.65;
  }
  // Diminishing + grouped burst scaling avoids mechanical +1 star spamming
  if (crime === 'gunshot_public' && recentCount >= 2) {
    delta *= 0.35;
  } else if (recentCount >= 3) {
    delta *= 0.72;
  }

  // Already pursued escalates slightly faster on severe crimes
  if (state.alert === 'pursuing' && (crime === 'attack_police' || crime === 'vehicle_explosion')) {
    delta *= 1.15;
  }

  state.heat = Math.min(680, state.heat + delta);
  state.stars = heatToStars(state.heat);
  state.lastCrimeLabel = info.label;

  if (state.stars >= 1) {
    state.lastKnownX = x;
    state.lastKnownZ = z;
    state.timeSinceSeen = 0;
    state.alert = policeSees ? 'pursuing' : 'searching';
    state.searchDuration = 10 + state.stars * 3.5;
  }
  return true;
}

/**
 * Steps police pursuit -> searching -> natural cooldown & star loss.
 */
export function stepWantedState(
  state: WantedState,
  dt: number,
  policeHasLOS: boolean,
  playerX: number,
  playerZ: number,
): boolean {
  if (state.stars <= 0 && state.heat <= 0) {
    state.alert = 'clear';
    state.heat = 0;
    state.stars = 0;
    return false;
  }

  if (policeHasLOS) {
    state.alert = 'pursuing';
    state.lastKnownX = playerX;
    state.lastKnownZ = playerZ;
    state.timeSinceSeen = 0;
    return false;
  }

  state.timeSinceSeen += dt;
  if (state.timeSinceSeen >= 2.2) {
    state.alert = 'searching';
  }

  // Decay heat gradually once player evades detection
  if (state.timeSinceSeen >= state.searchDuration) {
    const decayRate = 26 + Math.max(0, state.timeSinceSeen - state.searchDuration) * 4;
    const prevStars = state.stars;
    state.heat = Math.max(0, state.heat - decayRate * dt);
    state.stars = heatToStars(state.heat);
    if (state.heat <= 0) {
      state.alert = 'clear';
      state.lastCrimeLabel = null;
      return prevStars > 0; // player escaped!
    }
  }
  return false;
}

export const WEAPON_CATALOG: Record<WeaponId, WeaponDef> = {
  unarmed: {
    id: 'unarmed',
    name: 'Holstered',
    role: 'Unarmed / Sprint',
    damage: 0,
    fireRate: 0,
    magSize: 0,
    maxReserve: 0,
    reloadTime: 0,
    spread: 0,
    pellets: 0,
    range: 0,
    recoil: 0,
    tracerColor: 0xffffff,
    automatic: false,
  },
  pistol: {
    id: 'pistol',
    name: 'Service Pistol',
    role: 'Accurate Sidearm',
    damage: 28,
    fireRate: 4.5,
    magSize: 15,
    maxReserve: 120,
    reloadTime: 1.25,
    spread: 0.018,
    pellets: 1,
    range: 85,
    recoil: 0.018,
    tracerColor: 0xffd166,
    automatic: false,
  },
  revolver: {
    id: 'revolver',
    name: 'Heavy Revolver',
    role: 'High-Impact Magnum',
    damage: 62,
    fireRate: 1.8,
    magSize: 6,
    maxReserve: 48,
    reloadTime: 1.75,
    spread: 0.012,
    pellets: 1,
    range: 95,
    recoil: 0.045,
    tracerColor: 0xffae42,
    automatic: false,
  },
  smg: {
    id: 'smg',
    name: 'Compact SMG',
    role: 'Rapid Close-Range',
    damage: 19,
    fireRate: 11.5,
    magSize: 30,
    maxReserve: 180,
    reloadTime: 1.55,
    spread: 0.048,
    pellets: 1,
    range: 62,
    recoil: 0.015,
    tracerColor: 0xffdf80,
    automatic: true,
  },
  rifle: {
    id: 'rifle',
    name: 'Tactical Rifle',
    role: 'Balanced Auto Carbine',
    damage: 32,
    fireRate: 8.2,
    magSize: 30,
    maxReserve: 150,
    reloadTime: 1.85,
    spread: 0.024,
    pellets: 1,
    range: 125,
    recoil: 0.024,
    tracerColor: 0xffc857,
    automatic: true,
  },
  shotgun: {
    id: 'shotgun',
    name: 'Pump Shotgun',
    role: 'Wide 6-Pellet Spread',
    damage: 18,
    fireRate: 1.15,
    magSize: 6,
    maxReserve: 36,
    reloadTime: 2.0,
    spread: 0.095,
    pellets: 6,
    range: 36,
    recoil: 0.068,
    tracerColor: 0xff9f43,
    automatic: false,
  },
  sniper: {
    id: 'sniper',
    name: 'Tactical Sniper',
    role: 'Long-Range Scope',
    damage: 110,
    fireRate: 0.72,
    magSize: 5,
    maxReserve: 25,
    reloadTime: 2.25,
    spread: 0.002,
    pellets: 1,
    range: 190,
    recoil: 0.08,
    tracerColor: 0xffe8a3,
    automatic: false,
  },
  knife: {
    id: 'knife',
    name: 'Combat Knife',
    role: 'Silent Melee Slash',
    damage: 42,
    fireRate: 2.2,
    magSize: 0,
    maxReserve: 0,
    reloadTime: 0,
    spread: 0,
    pellets: 1,
    range: 2.8,
    recoil: 0.01,
    tracerColor: 0xffffff,
    automatic: false,
  },
};

export const WEAPON_ORDER: ReadonlyArray<WeaponId> = [
  'unarmed',
  'knife',
  'pistol',
  'revolver',
  'smg',
  'rifle',
  'shotgun',
  'sniper',
];

export function createInitialInventory(): WeaponState[] {
  return WEAPON_ORDER.map((id) => ({
    id,
    ammoInMag: WEAPON_CATALOG[id].magSize,
    reserveAmmo: WEAPON_CATALOG[id].maxReserve,
  }));
}

export function performReload(state: WeaponState): boolean {
  const def = WEAPON_CATALOG[state.id];
  if (def.magSize <= 0) return false;
  const needed = def.magSize - state.ammoInMag;
  if (needed <= 0 || state.reserveAmmo <= 0) return false;
  const take = Math.min(needed, state.reserveAmmo);
  state.ammoInMag += take;
  state.reserveAmmo -= take;
  return true;
}

export const VEHICLE_SPECS: Record<VehicleKind, VehicleSpec> = {
  sports: {
    kind: 'sports',
    name: 'GT Coupe',
    modelKey: 'veh_sports',
    maxSpeed: 31,
    reverseSpeed: 10,
    accel: 18,
    brakeDecel: 26,
    turnSpeed: 2.25,
    halfW: 1.12,
    halfL: 2.32,
    height: 1.35,
    scale: 1.48,
  },
  hatchback: {
    kind: 'hatchback',
    name: 'Sport Hatch',
    modelKey: 'veh_hatchback',
    maxSpeed: 25,
    reverseSpeed: 9,
    accel: 15,
    brakeDecel: 22,
    turnSpeed: 2.35,
    halfW: 1.05,
    halfL: 2.02,
    height: 1.5,
    scale: 1.42,
  },
  sedan: {
    kind: 'sedan',
    name: 'City Sedan',
    modelKey: 'veh_sedan',
    maxSpeed: 23,
    reverseSpeed: 8.5,
    accel: 12.5,
    brakeDecel: 20,
    turnSpeed: 2.0,
    halfW: 1.08,
    halfL: 2.22,
    height: 1.52,
    scale: 1.45,
  },
  suv: {
    kind: 'suv',
    name: 'Luxury SUV',
    modelKey: 'veh_suv',
    maxSpeed: 22,
    reverseSpeed: 8,
    accel: 11.5,
    brakeDecel: 19,
    turnSpeed: 1.85,
    halfW: 1.18,
    halfL: 2.36,
    height: 1.82,
    scale: 1.5,
  },
  offroad: {
    kind: 'offroad',
    name: 'Ridge 4×4',
    modelKey: 'veh_offroad',
    maxSpeed: 24,
    reverseSpeed: 8.5,
    accel: 13.5,
    brakeDecel: 20,
    turnSpeed: 1.95,
    halfW: 1.18,
    halfL: 2.34,
    height: 1.88,
    scale: 1.52,
  },
  motorcycle: {
    kind: 'motorcycle',
    name: 'Apex Streetbike',
    modelKey: 'veh_motorcycle',
    maxSpeed: 36,
    reverseSpeed: 5,
    accel: 26,
    brakeDecel: 28,
    turnSpeed: 2.85,
    halfW: 0.52,
    halfL: 1.28,
    height: 1.18,
    scale: 1.0,
    isTwoWheel: true,
  },
  police: {
    kind: 'police',
    name: 'Police Cruiser',
    modelKey: 'veh_police',
    maxSpeed: 27,
    reverseSpeed: 9.5,
    accel: 15.5,
    brakeDecel: 24,
    turnSpeed: 2.18,
    halfW: 1.1,
    halfL: 2.32,
    height: 1.62,
    scale: 1.48,
    isPolice: true,
  },
  taxi: {
    kind: 'taxi',
    name: 'City Cab',
    modelKey: 'veh_taxi',
    maxSpeed: 22.5,
    reverseSpeed: 8.5,
    accel: 12,
    brakeDecel: 20,
    turnSpeed: 2.05,
    halfW: 1.08,
    halfL: 2.22,
    height: 1.6,
    scale: 1.45,
  },
  van: {
    kind: 'van',
    name: 'Cargo Van',
    modelKey: 'veh_van',
    maxSpeed: 19.5,
    reverseSpeed: 7.5,
    accel: 9.5,
    brakeDecel: 16,
    turnSpeed: 1.65,
    halfW: 1.16,
    halfL: 2.55,
    height: 2.1,
    scale: 1.5,
  },
  truck: {
    kind: 'truck',
    name: 'Utility Truck',
    modelKey: 'veh_truck',
    maxSpeed: 18,
    reverseSpeed: 7,
    accel: 8.5,
    brakeDecel: 15,
    turnSpeed: 1.55,
    halfW: 1.24,
    halfL: 2.65,
    height: 2.2,
    scale: 1.52,
  },
  race: {
    kind: 'race',
    name: 'Apex Formula GT',
    modelKey: 'veh_race',
    maxSpeed: 37,
    reverseSpeed: 11,
    accel: 23,
    brakeDecel: 30,
    turnSpeed: 2.45,
    halfW: 1.15,
    halfL: 2.45,
    height: 1.18,
    scale: 1.52,
  },
  ambulance: {
    kind: 'ambulance',
    name: 'Rescue Ambulance',
    modelKey: 'veh_ambulance',
    maxSpeed: 24,
    reverseSpeed: 8.5,
    accel: 12.5,
    brakeDecel: 20,
    turnSpeed: 1.85,
    halfW: 1.2,
    halfL: 2.65,
    height: 2.25,
    scale: 1.5,
    isPolice: false,
  },
  firetruck: {
    kind: 'firetruck',
    name: 'Fire Engine',
    modelKey: 'veh_firetruck',
    maxSpeed: 21,
    reverseSpeed: 7.5,
    accel: 9.5,
    brakeDecel: 18,
    turnSpeed: 1.48,
    halfW: 1.32,
    halfL: 3.1,
    height: 2.55,
    scale: 1.56,
  },
  delivery: {
    kind: 'delivery',
    name: 'Cargo Delivery',
    modelKey: 'veh_delivery',
    maxSpeed: 20,
    reverseSpeed: 7.5,
    accel: 10,
    brakeDecel: 17,
    turnSpeed: 1.7,
    halfW: 1.18,
    halfL: 2.6,
    height: 2.22,
    scale: 1.5,
  },
};

/**
 * Resolves a circle in XZ plane against static AABB colliders and city boundary.
 */
export function resolveCircleAgainstWorld(
  x: number,
  z: number,
  r: number,
  colliders: ReadonlyArray<AABBCollider>,
  worldLimit = CITY_HALF_SIZE - 4,
): { x: number; z: number; collided: boolean } {
  let nx = x;
  let nz = z;
  let collided = false;

  if (nx < -worldLimit + r) {
    nx = -worldLimit + r;
    collided = true;
  } else if (nx > worldLimit - r) {
    nx = worldLimit - r;
    collided = true;
  }
  if (nz < -worldLimit + r) {
    nz = -worldLimit + r;
    collided = true;
  } else if (nz > worldLimit - r) {
    nz = worldLimit - r;
    collided = true;
  }

  for (let i = 0; i < colliders.length; i++) {
    const c = colliders[i];
    const closestX = Math.max(c.minX, Math.min(nx, c.maxX));
    const closestZ = Math.max(c.minZ, Math.min(nz, c.maxZ));
    const dx = nx - closestX;
    const dz = nz - closestZ;
    const distSq = dx * dx + dz * dz;

    if (distSq < r * r) {
      collided = true;
      const dist = Math.sqrt(distSq);
      if (dist > 1e-4) {
        const push = r - dist;
        nx += (dx / dist) * push;
        nz += (dz / dist) * push;
      } else {
        // Inside box: push out along shallowest axis
        const dLeft = Math.abs(nx - c.minX);
        const dRight = Math.abs(c.maxX - nx);
        const dTop = Math.abs(nz - c.minZ);
        const dBottom = Math.abs(c.maxZ - nz);
        const m = Math.min(dLeft, dRight, dTop, dBottom);
        if (m === dLeft) nx = c.minX - r;
        else if (m === dRight) nx = c.maxX + r;
        else if (m === dTop) nz = c.minZ - r;
        else nz = c.maxZ + r;
      }
    }
  }
  return { x: nx, z: nz, collided };
}

/**
 * Checks clear line of sight between two XZ points against building colliders.
 */
export function hasLineOfSight(
  ax: number,
  az: number,
  bx: number,
  bz: number,
  colliders: ReadonlyArray<AABBCollider>,
): boolean {
  const dx = bx - ax;
  const dz = bz - az;
  const dist = Math.hypot(dx, dz);
  if (dist < 1) return true;
  const steps = Math.max(4, Math.ceil(dist / 3));
  for (let s = 1; s < steps; s++) {
    const t = s / steps;
    const px = ax + dx * t;
    const pz = az + dz * t;
    for (let i = 0; i < colliders.length; i++) {
      const c = colliders[i];
      if (c.kind !== 'building') continue;
      if (px >= c.minX && px <= c.maxX && pz >= c.minZ && pz <= c.maxZ) {
        return false;
      }
    }
  }
  return true;
}

export function formatTimeHours(hours: number): { label: string; hhmm: string } {
  const wrapped = ((hours % 24) + 24) % 24;
  const h = Math.floor(wrapped);
  const m = Math.floor((wrapped - h) * 60);
  const hhmm = `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  let label = 'Day';
  if (wrapped >= 5.5 && wrapped < 8.5) label = 'Dawn';
  else if (wrapped >= 8.5 && wrapped < 17) label = 'Day';
  else if (wrapped >= 17 && wrapped < 20) label = 'Sunset';
  else label = 'Night';
  return { label, hhmm };
}

export function isPortraitViewport(width: number, height: number): boolean {
  return height > width * 1.02 && width < 900;
}

export interface InteriorDoorDef {
  id: 'police_hq' | 'bay_fuel';
  label: string;
  exteriorX: number;
  exteriorZ: number;
  interiorCenterX: number;
  interiorCenterZ: number;
  exitLocalZ: number;
}

export const INTERIOR_DOORS: ReadonlyArray<InteriorDoorDef> = [
  {
    id: 'police_hq',
    label: 'Enter Police HQ',
    exteriorX: -32.8,
    exteriorZ: -29.8,
    interiorCenterX: 300,
    interiorCenterZ: 0,
    exitLocalZ: 6.2,
  },
  {
    id: 'bay_fuel',
    label: 'Enter Bay Fuel Shop',
    exteriorX: 25.0,
    exteriorZ: -31.8,
    interiorCenterX: 350,
    interiorCenterZ: 0,
    exitLocalZ: 5.8,
  },
];

export function findNearestInteriorDoor(
  x: number,
  z: number,
  radius = 3.2,
): InteriorDoorDef | null {
  for (const d of INTERIOR_DOORS) {
    if (Math.hypot(x - d.exteriorX, z - d.exteriorZ) <= radius) {
      return d;
    }
  }
  return null;
}

/**
 * Converts phone tilt angle (degrees, landscape beta) into smoothed [-1, 1] steering input
 * with a clean center deadzone so driving stays rock steady.
 */
export function normalizeGyroSteer(tiltDeg: number, sensitivity = 1.0): number {
  const deadzone = 3.5;
  if (Math.abs(tiltDeg) < deadzone) return 0;
  const signed = tiltDeg > 0 ? tiltDeg - deadzone : tiltDeg + deadzone;
  const maxAngle = 26 / Math.max(0.4, sensitivity);
  return Math.max(-1, Math.min(1, signed / maxAngle));
}

/**
 * Pure surface grip & braking multipliers driven by dynamic weather.
 */
export function getWeatherGripMultiplier(weather: WeatherMode): number {
  if (weather === 'rain') return 0.68;
  if (weather === 'cloudy') return 0.94;
  return 1.0;
}

export function getWeatherBrakeMultiplier(weather: WeatherMode): number {
  if (weather === 'rain') return 0.72;
  if (weather === 'cloudy') return 0.92;
  return 1.0;
}

/**
 * Graphics profile definitions covering Low, Medium, High, and Ultra tiers.
 */
export interface GraphicsProfile {
  pixelRatioCap: number;
  shadows: boolean;
  shadowMapSize: number;
  bloom: boolean;
  rainCount: number;
  envIntensity: number;
}

export function getGraphicsProfile(quality: GraphicsQuality): GraphicsProfile {
  switch (quality) {
    case 'low':
      return {
        pixelRatioCap: 1,
        shadows: false,
        shadowMapSize: 512,
        bloom: false,
        rainCount: 280,
        envIntensity: 0.85,
      };
    case 'medium':
      return {
        pixelRatioCap: 1.5,
        shadows: true,
        shadowMapSize: 1024,
        bloom: false,
        rainCount: 650,
        envIntensity: 1.0,
      };
    case 'ultra':
      return {
        pixelRatioCap: 2,
        shadows: true,
        shadowMapSize: 2048,
        bloom: true,
        rainCount: 1650,
        envIntensity: 1.25,
      };
    case 'high':
    default:
      return {
        pixelRatioCap: 2,
        shadows: true,
        shadowMapSize: 2048,
        bloom: false,
        rainCount: 1100,
        envIntensity: 1.05,
      };
  }
}

/**
 * Cycling open-world coastal mission contracts.
 */
export const MISSION_CATALOG: ReadonlyArray<MissionDef> = [
  {
    id: 'harbor_pickup',
    title: 'Harbor Drop',
    reward: 1200,
    checkpoints: [
      { x: 0, z: -88, label: 'Reach the North Marina Pier' },
      { x: -24, z: 24, label: 'Return to Fountain Plaza' },
    ],
  },
  {
    id: 'bayside_sprint',
    title: 'Bayside Sprint',
    reward: 1800,
    checkpoints: [
      { x: 0, z: -66, label: 'Hit North Avenue Intersection' },
      { x: 66, z: -66, label: 'Sweep East Corner' },
      { x: 66, z: 66, label: 'Cross South Causeway' },
      { x: 0, z: 14, label: 'Finish on Bayside Avenue' },
    ],
  },
  {
    id: 'fuel_run',
    title: 'Night Supply Run',
    reward: 1500,
    checkpoints: [
      { x: -66, z: -50, label: 'Inspect Construction Zone' },
      { x: 34, z: -26, label: 'Deliver Crate to Bay Fuel' },
    ],
  },
];

export function createMissionState(): MissionState {
  return {
    missionIndex: 0,
    checkpointIndex: 0,
    completedCount: 0,
  };
}

export function advanceMission(
  state: MissionState,
  playerX: number,
  playerZ: number,
  radius = 6.5,
): { advanced: boolean; completedMission: MissionDef | null; reward: number } {
  const def = MISSION_CATALOG[state.missionIndex % MISSION_CATALOG.length];
  const cp = def.checkpoints[state.checkpointIndex];
  if (!cp) return { advanced: false, completedMission: null, reward: 0 };
  if (Math.hypot(playerX - cp.x, playerZ - cp.z) > radius) {
    return { advanced: false, completedMission: null, reward: 0 };
  }
  state.checkpointIndex++;
  if (state.checkpointIndex >= def.checkpoints.length) {
    state.checkpointIndex = 0;
    state.missionIndex = (state.missionIndex + 1) % MISSION_CATALOG.length;
    state.completedCount++;
    return { advanced: true, completedMission: def, reward: def.reward };
  }
  return { advanced: true, completedMission: null, reward: 150 };
}

export function getMissionHud(
  state: MissionState,
  playerX: number,
  playerZ: number,
): MissionHudInfo {
  const def = MISSION_CATALOG[state.missionIndex % MISSION_CATALOG.length];
  const cp = def.checkpoints[state.checkpointIndex] ?? def.checkpoints[0];
  return {
    title: def.title,
    objectiveLabel: cp.label,
    targetX: cp.x,
    targetZ: cp.z,
    distanceM: Math.round(Math.hypot(cp.x - playerX, cp.z - playerZ)),
    reward: def.reward,
    checkpointIndex: state.checkpointIndex,
    checkpointCount: def.checkpoints.length,
    completedCount: state.completedCount,
  };
}
