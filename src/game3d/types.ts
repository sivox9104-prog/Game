export type GraphicsQuality = 'low' | 'medium' | 'high' | 'ultra';

export type WeatherMode = 'clear' | 'cloudy' | 'rain';

export type WeaponId =
  | 'unarmed'
  | 'knife'
  | 'pistol'
  | 'revolver'
  | 'smg'
  | 'rifle'
  | 'shotgun'
  | 'sniper';

export type VehicleKind =
  | 'sports'
  | 'race'
  | 'sedan'
  | 'suv'
  | 'offroad'
  | 'motorcycle'
  | 'hatchback'
  | 'police'
  | 'ambulance'
  | 'firetruck'
  | 'taxi'
  | 'van'
  | 'delivery'
  | 'truck';

export type InteriorId = 'police_hq' | 'bay_fuel' | null;

export type PoliceAlertState = 'clear' | 'pursuing' | 'searching';

export type CrimeType =
  | 'gunshot_public'
  | 'reckless_driving'
  | 'vehicle_theft'
  | 'assault_npc'
  | 'attack_police'
  | 'hit_and_run'
  | 'vehicle_explosion';

export interface WeaponDef {
  id: WeaponId;
  name: string;
  role: string;
  damage: number;
  fireRate: number; // shots per second
  magSize: number;
  maxReserve: number;
  reloadTime: number; // seconds
  spread: number; // radians
  pellets: number;
  range: number;
  recoil: number;
  tracerColor: number;
  automatic: boolean;
}

export interface WeaponState {
  id: WeaponId;
  ammoInMag: number;
  reserveAmmo: number;
}

export interface VehicleSpec {
  kind: VehicleKind;
  name: string;
  modelKey: string;
  maxSpeed: number; // m/s
  reverseSpeed: number;
  accel: number;
  brakeDecel: number;
  turnSpeed: number;
  halfW: number;
  halfL: number;
  height: number;
  scale: number;
  isPolice?: boolean;
  isTwoWheel?: boolean;
}

export interface AABBCollider {
  id: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  height: number;
  kind: 'building' | 'prop' | 'pillar';
}

export interface WantedState {
  heat: number; // 0..660
  stars: number; // 0..6
  alert: PoliceAlertState;
  lastKnownX: number;
  lastKnownZ: number;
  timeSinceSeen: number;
  searchDuration: number;
  recentEventTimes: number[];
  lastCrimeLabel: string | null;
}

export interface MissionCheckpoint {
  x: number;
  z: number;
  label: string;
}

export interface MissionDef {
  id: string;
  title: string;
  reward: number;
  checkpoints: ReadonlyArray<MissionCheckpoint>;
}

export interface MissionState {
  missionIndex: number;
  checkpointIndex: number;
  completedCount: number;
}

export interface MissionHudInfo {
  title: string;
  objectiveLabel: string;
  targetX: number;
  targetZ: number;
  distanceM: number;
  reward: number;
  checkpointIndex: number;
  checkpointCount: number;
  completedCount: number;
}

export interface CitySettings {
  muted: boolean;
  sfxVolume: number; // 0..1
  cameraSensitivity: number; // 0.3..2.0
  graphics: GraphicsQuality;
  touchControlsMode: 'auto' | 'on' | 'off';
  timeOfDay: 'cycle' | 'day' | 'sunset' | 'night';
  weather: WeatherMode;
  gyroEnabled: boolean;
  gyroSteer: boolean;
  gyroSensitivity: number; // 0.3..2.5
}

export interface MinimapEntity {
  x: number;
  z: number;
  heading?: number;
  kind: 'vehicle' | 'police' | 'npc' | 'objective';
  alert?: boolean;
}

export interface CityHudSnapshot {
  phase: 'loading' | 'title' | 'playing' | 'paused' | 'gameover';
  loadProgress: number; // 0..100
  loadLabel: string;
  hp: number;
  maxHp: number;
  stamina: number;
  score: number;
  speedKmh: number;
  inVehicle: boolean;
  vehicleName: string | null;
  interactPrompt: string | null;
  wantedStars: number;
  wantedAlert: PoliceAlertState;
  wantedLabel: string | null;
  weaponId: WeaponId;
  weaponName: string;
  ammoInMag: number;
  reserveAmmo: number;
  magSize: number;
  reloading: boolean;
  aiming: boolean;
  hitMarkerAlpha: number;
  dayTimeLabel: string;
  timeHours: number;
  weather: WeatherMode;
  mission: MissionHudInfo;
  playerX: number;
  playerZ: number;
  playerHeading: number;
  minimapEntities: MinimapEntity[];
  weapons: WeaponState[];
  kills: number;
  evasions: number;
  muted: boolean;
  damageFlash: number;
  statusMessage: string | null;
  activeInterior: InteriorId;
  interiorPrompt: string | null;
  sniperScoped: boolean;
  gyroEnabled: boolean;
  gyroSteer: boolean;
  gyroSupported: boolean;
}

export interface CityTouchInput {
  moveX: number; // -1..1
  moveY: number; // -1..1 (-1 forward)
  lookDeltaX: number;
  lookDeltaY: number;
  sprint: boolean;
  fire: boolean;
  aim: boolean;
  steerLeft: boolean;
  steerRight: boolean;
  gas: boolean;
  brake: boolean;
}
