import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import {
  cloneRiggedCharacter,
  loadAllCityAssets,
  LoadedAssets,
} from './assetRegistry';
import { AtmosphereController, buildAtmosphere } from './atmosphere';
import { CityAudioEngine } from './audio';
import { buildCityWorld, BuiltCityWorld } from './cityWorld';
import { GyroController } from './gyro';
import { buildPhase2World, BuiltPhase2World, FuelBarrel } from './interiors';
import { retargetMixamoClipToHuman, styleHumanVariant } from './retarget';
import { buildRealisticVehicleModel } from './vehicleVisuals';
import { buildWeatherSystem, WeatherController } from './weather';
import {
  advanceMission,
  CITY_HALF_SIZE,
  createInitialInventory,
  createMissionState,
  createWantedState,
  findNearestInteriorDoor,
  formatTimeHours,
  getGraphicsProfile,
  getMissionHud,
  getWeatherBrakeMultiplier,
  getWeatherGripMultiplier,
  hasLineOfSight,
  INTERIOR_DOORS,
  normalizeGyroSteer,
  performReload,
  registerCrime,
  resolveCircleAgainstWorld,
  stepWantedState,
  VEHICLE_SPECS,
  WEAPON_CATALOG,
  WEAPON_ORDER,
} from './rules';
import {
  CityHudSnapshot,
  CitySettings,
  CityTouchInput,
  GraphicsQuality,
  InteriorId,
  MinimapEntity,
  MissionState,
  VehicleKind,
  VehicleSpec,
  WantedState,
  WeaponId,
  WeaponState,
  WeatherMode,
} from './types';
import { buildWeaponMesh } from './weapons';

const SETTINGS_KEY = 'bayside3d_settings_v1';

const DEFAULT_CITY_SETTINGS: CitySettings = {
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

function loadCitySettings(): CitySettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_CITY_SETTINGS };
    const p = JSON.parse(raw);
    const gfx: GraphicsQuality =
      p.graphics === 'low' || p.graphics === 'medium' || p.graphics === 'high' || p.graphics === 'ultra'
        ? p.graphics
        : 'high';
    const weather: WeatherMode =
      p.weather === 'cloudy' || p.weather === 'rain' ? p.weather : 'clear';
    return {
      muted: Boolean(p.muted),
      sfxVolume: typeof p.sfxVolume === 'number' ? p.sfxVolume : 0.75,
      cameraSensitivity: typeof p.cameraSensitivity === 'number' ? p.cameraSensitivity : 1.0,
      graphics: gfx,
      touchControlsMode:
        p.touchControlsMode === 'on' || p.touchControlsMode === 'off' ? p.touchControlsMode : 'auto',
      timeOfDay:
        p.timeOfDay === 'day' || p.timeOfDay === 'sunset' || p.timeOfDay === 'night'
          ? p.timeOfDay
          : 'cycle',
      weather,
      gyroEnabled: Boolean(p.gyroEnabled),
      gyroSteer: typeof p.gyroSteer === 'boolean' ? p.gyroSteer : true,
      gyroSensitivity: typeof p.gyroSensitivity === 'number' ? p.gyroSensitivity : 1.0,
    };
  } catch {
    return { ...DEFAULT_CITY_SETTINGS };
  }
}

function saveCitySettings(s: CitySettings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(s));
  } catch {
    // ignore
  }
}

function detectSoftwareGl(): boolean {
  const probeCanvas = document.createElement('canvas');
  const gl = probeCanvas.getContext('webgl2');
  if (!gl) return true;
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
  const gpu = String(gl.getParameter(param));
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
}

interface VehicleEntity {
  id: number;
  kind: VehicleKind;
  spec: VehicleSpec;
  root: THREE.Group;
  bodyNode: THREE.Object3D | null;
  frontWheels: THREE.Object3D[];
  rearWheels: THREE.Object3D[];
  headlightMeshes: THREE.MeshBasicMaterial[];
  taillightMeshes: THREE.MeshBasicMaterial[];
  policeRedMat?: THREE.MeshBasicMaterial;
  policeBlueMat?: THREE.MeshBasicMaterial;
  x: number;
  z: number;
  heading: number; // radians, +Z forward
  speed: number;
  steerAngle: number;
  wheelSpin: number;
  hp: number;
  pitch: number;
  roll: number;
  isTraffic: boolean;
  trafficAxis: 'x' | 'z';
  trafficDir: 1 | -1;
  laneCoord: number;
  isPolice: boolean;
  policeCooldown: number;
}

interface NpcEntity {
  id: number;
  root: THREE.Object3D;
  mixer: THREE.AnimationMixer | null;
  actions: Record<string, THREE.AnimationAction>;
  activeClip: string;
  x: number;
  z: number;
  heading: number;
  speed: number;
  hp: number;
  isPolice: boolean;
  alive: boolean;
  fleeTimer: number;
  fleeDirX: number;
  fleeDirZ: number;
  walkTargetX: number;
  walkTargetZ: number;
  shootCooldown: number;
  respawnTimer: number;
}

interface TracerEffect {
  line: THREE.Line;
  life: number;
}

interface SparkParticle {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  life: number;
}

const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _v4 = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _raycaster = new THREE.Raycaster();

export class BaysideCityEngine {
  private container: HTMLElement;
  private onHud: (snapshot: CityHudSnapshot) => void;
  private onSettings: (settings: CitySettings) => void;

  private isSoftwareGl = detectSoftwareGl();
  private renderer!: THREE.WebGLRenderer;
  private composer: EffectComposer | null = null;
  private scene!: THREE.Scene;
  private camera!: THREE.PerspectiveCamera;
  private sunLight!: THREE.DirectionalLight;
  private hemiLight!: THREE.HemisphereLight;
  private fog!: THREE.Fog;
  private muzzleLight!: THREE.PointLight;
  private assets: LoadedAssets | null = null;
  private atmosphere: AtmosphereController | null = null;
  private weatherSys: WeatherController | null = null;
  private wetness = 0;
  private city: BuiltCityWorld | null = null;
  private phase2: BuiltPhase2World | null = null;
  private audio = new CityAudioEngine();
  private gyro = new GyroController();
  private activeInterior: InteriorId = null;
  private interiorReturnX = 0;
  private interiorReturnZ = 14;
  private nearestDoorPrompt: string | null = null;
  private blastLight!: THREE.PointLight;
  private gyroSteerDeg = 0;
  private missionState: MissionState = createMissionState();
  private missionBeacon: THREE.Group | null = null;
  private tireSlipNow = 0;

  private settings: CitySettings = loadCitySettings();
  private phase: CityHudSnapshot['phase'] = 'loading';
  private loadProgress = 0;
  private loadLabel = 'Initializing renderer';

  private frameId = 0;
  private disposed = false;
  private lastTimeMs = 0;
  private elapsedSec = 0;
  private lastHudMs = 0;
  private timeHours = 15.2; // bright golden afternoon start!

  // Player state
  private playerRoot = new THREE.Group();
  private playerModel: THREE.Object3D | null = null;
  private playerMixer: THREE.AnimationMixer | null = null;
  private playerActions: Record<string, THREE.AnimationAction> = {};
  private activePlayerClip = 'Idle';
  private rightHandBone: THREE.Object3D | null = null;
  private currentWeaponObj: THREE.Group | null = null;
  private weaponMuzzleLocal = new THREE.Vector3(0, 0.08, 0.35);

  private px = 0;
  private py = 0.22;
  private pz = 14;
  private pVy = 0;
  private pGrounded = true;
  private pHeading = Math.PI; // facing down central avenue toward skyline!
  private pSpeed = 0;
  private pHp = 100;
  private pMaxHp = 100;
  private pStamina = 100;
  private stepAccum = 0;
  private score = 0;
  private kills = 0;
  private evasions = 0;
  private damageFlash = 0;
  private hitMarkerAlpha = 0;
  private statusMessage: string | null = null;
  private statusTimer = 0;

  // Camera orbit state (yaw=0 sits behind player at +Z looking North -Z toward city!)
  private camYaw = 0;
  private camPitch = 0.22;
  private camDist = 6.8;
  private camCurrentPos = new THREE.Vector3(0, 3.8, 20.8);
  private camCurrentLook = new THREE.Vector3(0, 1.8, 10);
  private cameraShakeTrauma = 0;
  private pointerDragging = false;
  private lastPointerX = 0;
  private lastPointerY = 0;

  // Weapons & inventory
  private weapons: WeaponState[] = createInitialInventory();
  private weaponIdx = 2; // start holding Service Pistol (index 2 after unarmed, knife!)
  private fireCooldown = 0;
  private reloadTimer = 0;

  // World entities
  private vehicles: VehicleEntity[] = [];
  private activeVehicle: VehicleEntity | null = null;
  private nearestVehicle: VehicleEntity | null = null;
  private npcs: NpcEntity[] = [];
  private michelleMixer: THREE.AnimationMixer | null = null;
  private wanted: WantedState = createWantedState();
  private nextEntityId = 1;
  private tracers: TracerEffect[] = [];
  private sparks: SparkParticle[] = [];
  private sparkGeo = new THREE.BoxGeometry(0.11, 0.11, 0.11);
  private sparkMatYellow = new THREE.MeshBasicMaterial({ color: 0xffd166 });
  private sparkMatRed = new THREE.MeshBasicMaterial({ color: 0xff5a4f });
  private trafficTimer = 0;
  private nsGreen = true;

  // Input state
  private keys = new Set<string>();
  private mouseDown = false;
  private rightMouseDown = false;
  private touch: CityTouchInput = {
    moveX: 0,
    moveY: 0,
    lookDeltaX: 0,
    lookDeltaY: 0,
    sprint: false,
    fire: false,
    aim: false,
    steerLeft: false,
    steerRight: false,
    gas: false,
    brake: false,
  };
  private autostart: boolean;

  constructor(
    container: HTMLElement,
    onHud: (snapshot: CityHudSnapshot) => void,
    onSettings: (settings: CitySettings) => void,
    autostart: boolean,
  ) {
    this.container = container;
    this.onHud = onHud;
    this.onSettings = onSettings;
    this.autostart = autostart;

    this.initRendererAndScene();
    this.applySettings(this.settings);
    this.bindEvents();
    this.pushHud(true);

    this.bootstrapAssets();
  }

  private initRendererAndScene(): void {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.setSize(w, h);
    this.renderer.setPixelRatio(this.computePixelRatio());
    this.renderer.shadowMap.enabled = !this.isSoftwareGl && this.settings.graphics !== 'low';
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0xb8dcf5);
    this.fog = new THREE.Fog(0xc4e0f4, 110, 440);
    this.scene.fog = this.fog;

    // Studio RoomEnvironment IBL so metallic clearcoat cars, glass towers & bay reflections shine
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    this.camera = new THREE.PerspectiveCamera(58, w / Math.max(1, h), 0.2, 920);
    this.camera.position.copy(this.camCurrentPos);

    // Warm/cool 3-point outdoor Miami lighting rig
    this.hemiLight = new THREE.HemisphereLight(0xaad6fa, 0x6b6355, 0.85);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xfff1d0, 2.5);
    this.sunLight.position.set(60, 82, 48);
    if (!this.isSoftwareGl) {
      this.sunLight.castShadow = true;
      this.sunLight.shadow.mapSize.set(2048, 2048);
      const d = 88;
      this.sunLight.shadow.camera.left = -d;
      this.sunLight.shadow.camera.right = d;
      this.sunLight.shadow.camera.top = d;
      this.sunLight.shadow.camera.bottom = -d;
      this.sunLight.shadow.camera.near = 10;
      this.sunLight.shadow.camera.far = 260;
      this.sunLight.shadow.bias = -0.0004;
      this.sunLight.shadow.normalBias = 0.03;
    }
    this.scene.add(this.sunLight);

    // Muzzle flash point light (kept at intensity 0 until firing)
    this.muzzleLight = new THREE.PointLight(0xffcb66, 0, 14, 1.8);
    this.scene.add(this.muzzleLight);

    // Explosion blast light (kept at intensity 0 until barrel explodes)
    this.blastLight = new THREE.PointLight(0xff6b2b, 0, 32, 1.4);
    this.scene.add(this.blastLight);

    // Pre-allocate small spark pool
    for (let i = 0; i < 36; i++) {
      const m = new THREE.Mesh(this.sparkGeo, this.sparkMatYellow);
      m.visible = false;
      this.scene.add(m);
      this.sparks.push({ mesh: m, vx: 0, vy: 0, vz: 0, life: 0 });
    }

    // Subtle bloom post-processing pipeline enabled on Ultra graphics tier (real GPU only)
    if (!this.isSoftwareGl) {
      const comp = new EffectComposer(this.renderer);
      comp.addPass(new RenderPass(this.scene, this.camera));
      const bloomPass = new UnrealBloomPass(new THREE.Vector2(w, h), 0.22, 0.4, 0.94);
      comp.addPass(bloomPass);
      comp.addPass(new OutputPass());
      this.composer = comp;
    }

    this.scene.add(this.playerRoot);
  }

  private computePixelRatio(): number {
    if (this.isSoftwareGl) return 1;
    const profile = getGraphicsProfile(this.settings.graphics);
    return Math.min(window.devicePixelRatio || 1, profile.pixelRatioCap);
  }

  private createMissionBeacon(): THREE.Group {
    const g = new THREE.Group();
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xf4b942,
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const ring = new THREE.Mesh(new THREE.RingGeometry(2.6, 3.35, 32), ringMat);
    ring.rotation.x = -Math.PI * 0.5;
    ring.position.y = 0.08;
    const pillarMat = new THREE.MeshBasicMaterial({
      color: 0xf4b942,
      transparent: true,
      opacity: 0.16,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const pillar = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 2.5, 22, 16, 1, true), pillarMat);
    pillar.position.y = 11;
    g.add(ring, pillar);
    return g;
  }

  private async bootstrapAssets(): Promise<void> {
    this.assets = await loadAllCityAssets(this.renderer, (pct, label) => {
      if (this.disposed) return;
      this.loadProgress = pct;
      this.loadLabel = label;
      this.pushHud(true);
    });
    if (this.disposed) return;

    this.atmosphere = buildAtmosphere(this.isSoftwareGl);
    this.scene.add(this.atmosphere.group);

    this.weatherSys = buildWeatherSystem();
    this.weatherSys.setRainCount(getGraphicsProfile(this.settings.graphics).rainCount);
    this.scene.add(this.weatherSys.group);

    this.city = buildCityWorld(this.assets, this.isSoftwareGl);
    this.scene.add(this.city.group);
    this.phase2 = buildPhase2World(this.assets);
    this.scene.add(this.phase2.group);

    this.missionBeacon = this.createMissionBeacon();
    const mHud = getMissionHud(this.missionState, this.px, this.pz);
    this.missionBeacon.position.set(mHud.targetX, 0.22, mHud.targetZ);
    this.scene.add(this.missionBeacon);

    this.setupPlayerCharacter();
    this.spawnVehicles();
    this.spawnNpcs();
    this.equipWeapon(this.weaponIdx);

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    if (this.autostart) {
      this.camYaw = 0;
      this.camPitch = 0.22;
      this.pHeading = Math.PI;
      this.snapCameraBehindPlayer();
      this.setPhase('playing');
    } else {
      this.setPhase('title');
    }

    this.lastTimeMs = performance.now();
    this.scheduleNextTick();
  }

  private setupPlayerCharacter(): void {
    if (!this.assets) return;
    const humanGltf = this.assets.gltfs.get('player_human');
    const xbotGltf = this.assets.gltfs.get('npc_xbot');
    const humanModel = humanGltf ? cloneRiggedCharacter(this.assets, 'player_human') : null;

    if (humanModel && xbotGltf) {
      // Ready Player Me human rig: real-world meters, full fingers & eyes, faces +Z forward
      humanModel.scale.setScalar(1.04);
      humanModel.rotation.y = 0;
      styleHumanVariant(humanModel, {
        topColor: 0x1d4f6e,
        bottomColor: 0x263242,
        shoeColor: 0xe6e8eb,
        showHeadwear: true,
        headwearColor: 0x1d2633,
      });
      humanModel.traverse((obj) => {
        if (
          !this.rightHandBone &&
          obj.name.includes('RightHand') &&
          !obj.name.includes('Thumb') &&
          !obj.name.includes('Index') &&
          !obj.name.includes('Middle') &&
          !obj.name.includes('Ring') &&
          !obj.name.includes('Pinky')
        ) {
          this.rightHandBone = obj;
        }
      });

      this.playerModel = humanModel;
      this.playerRoot.add(humanModel);

      this.playerMixer = new THREE.AnimationMixer(humanModel);
      for (const clip of xbotGltf.animations) {
        const cap =
          clip.name === 'walk'
            ? 'Walk'
            : clip.name === 'run'
              ? 'Run'
              : clip.name === 'idle'
                ? 'Idle'
                : '';
        if (!cap) continue;
        const retargeted = retargetMixamoClipToHuman(clip, xbotGltf.scene, humanModel, cap);
        this.playerActions[cap] = this.playerMixer.clipAction(retargeted);
      }
      this.playerActions['Idle']?.play();
      this.activePlayerClip = 'Idle';
    } else {
      // Fallback to Soldier rig if human GLB failed to load
      const gltf = this.assets.gltfs.get('player_soldier');
      const model = cloneRiggedCharacter(this.assets, 'player_soldier');
      if (!gltf || !model) return;
      model.scale.setScalar(1.08);
      model.rotation.y = Math.PI;
      model.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const mesh = obj as THREE.Mesh;
          mesh.castShadow = true;
          mesh.receiveShadow = true;
          if (mesh.material && (mesh.material as THREE.MeshStandardMaterial).isMeshStandardMaterial) {
            const mat = (mesh.material as THREE.MeshStandardMaterial).clone();
            mat.color.multiply(new THREE.Color(0x46586e));
            mat.roughness = 0.82;
            mat.metalness = 0.08;
            mesh.material = mat;
          }
        }
        if (
          !this.rightHandBone &&
          obj.name.includes('RightHand') &&
          !obj.name.includes('Thumb') &&
          !obj.name.includes('Index') &&
          !obj.name.includes('Middle') &&
          !obj.name.includes('Ring') &&
          !obj.name.includes('Pinky')
        ) {
          this.rightHandBone = obj;
        }
      });
      this.playerModel = model;
      this.playerRoot.add(model);
      this.playerMixer = new THREE.AnimationMixer(model);
      for (const clip of gltf.animations) {
        this.playerActions[clip.name] = this.playerMixer.clipAction(clip);
      }
      this.playerActions['Idle']?.play();
      this.activePlayerClip = 'Idle';
    }

    // Subtle grounded contact shadow beneath feet
    const sh = new THREE.Mesh(
      new THREE.CircleGeometry(0.55, 16),
      new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.34, depthWrite: false }),
    );
    sh.rotation.x = -Math.PI * 0.5;
    sh.position.y = 0.03;
    this.playerRoot.add(sh);

    this.playerRoot.position.set(this.px, this.py, this.pz);
  }

  private switchPlayerAnim(name: 'Idle' | 'Walk' | 'Run', speedScale = 1): void {
    const next = this.playerActions[name];
    if (!next) return;
    next.timeScale = speedScale;
    if (this.activePlayerClip === name) return;
    const prev = this.playerActions[this.activePlayerClip];
    next.reset().play();
    if (prev) prev.crossFadeTo(next, 0.2, false);
    this.activePlayerClip = name;
  }

  private spawnVehicles(): void {
    if (!this.assets) return;

    const createVeh = (
      kind: VehicleKind,
      x: number,
      z: number,
      heading: number,
      isTraffic = false,
      trafficAxis: 'x' | 'z' = 'z',
      trafficDir: 1 | -1 = 1,
      laneCoord = 0,
    ): VehicleEntity | null => {
      const spec = VEHICLE_SPECS[kind];
      const built = buildRealisticVehicleModel(this.assets!, kind, spec);
      if (!built) return null;

      const root = built.root;
      const frontWheels = [...built.frontWheels];
      const rearWheels = [...built.rearWheels];
      const bodyNode = built.bodyNode;
      const headlightMeshes = [...built.headlightMats];
      const taillightMeshes = [...built.taillightMats];

      // Add box headlights & tail/brake lights only if the vehicle model lacks integrated lenses
      if (!built.hasIntegratedLights) {
        const hlMat = new THREE.MeshBasicMaterial({ color: 0xfff3cc });
        const tlMat = new THREE.MeshBasicMaterial({ color: 0x9e1b18 });
        const hlGeo = new THREE.BoxGeometry(0.32, 0.16, 0.08);
        for (const side of [-0.66, 0.66]) {
          const hl = new THREE.Mesh(hlGeo, hlMat);
          hl.position.set(side, 0.72, spec.halfL - 0.1);
          root.add(hl);
          const tl = new THREE.Mesh(hlGeo, tlMat);
          tl.position.set(side, 0.72, -spec.halfL + 0.1);
          root.add(tl);
        }
        headlightMeshes.push(hlMat);
        taillightMeshes.push(tlMat);
      }

      // Flashing Police Roof Lightbar
      let policeRedMat: THREE.MeshBasicMaterial | undefined;
      let policeBlueMat: THREE.MeshBasicMaterial | undefined;
      if (spec.isPolice) {
        policeRedMat = new THREE.MeshBasicMaterial({ color: 0x771010 });
        policeBlueMat = new THREE.MeshBasicMaterial({ color: 0x102877 });
        const barBase = new THREE.Mesh(
          new THREE.BoxGeometry(1.1, 0.1, 0.28),
          new THREE.MeshStandardMaterial({ color: 0x1a1c20, roughness: 0.4 }),
        );
        barBase.position.set(0, spec.height + 0.06, -0.05);
        const redPod = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.14, 0.24), policeRedMat);
        redPod.position.set(-0.3, spec.height + 0.13, -0.05);
        const bluePod = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.14, 0.24), policeBlueMat);
        bluePod.position.set(0.3, spec.height + 0.13, -0.05);
        root.add(barBase, redPod, bluePod);
      }

      root.position.set(x, this.getGroundY(x, z), z);
      root.rotation.y = heading;
      this.scene.add(root);

      const entity: VehicleEntity = {
        id: this.nextEntityId++,
        kind,
        spec,
        root,
        bodyNode,
        frontWheels,
        rearWheels,
        headlightMeshes,
        taillightMeshes,
        policeRedMat,
        policeBlueMat,
        x,
        z,
        heading,
        speed: isTraffic ? 7.5 : 0,
        steerAngle: 0,
        wheelSpin: 0,
        hp: 100,
        pitch: 0,
        roll: 0,
        isTraffic,
        trafficAxis,
        trafficDir,
        laneCoord,
        isPolice: Boolean(spec.isPolice),
        policeCooldown: 0,
      };
      this.vehicles.push(entity);
      return entity;
    };

    // Parked showcase vehicles right along avenues so player sees & can drive EVERY class!
    createVeh('sports', -4.2, 6.2, Math.PI * 0.96); // Draco Ferrari 458 Sapphire GT Supercar!
    createVeh('motorcycle', 1.8, 8.6, Math.PI * 0.94); // Apex Streetbike sport motorcycle!
    createVeh('truck', 5.2, 4.8, Math.PI * 0.9); // Iconic Golden El-Camino Muscle Pickup!
    createVeh('offroad', -14.8, 7.6, Math.PI * 0.85); // Ridge 4x4 off-roader (CC0 suv.glb)!
    createVeh('suv', -24, -22, 0);
    createVeh('hatchback', 20, 12, Math.PI * 0.5);
    createVeh('van', 44, -12, -Math.PI * 0.5);
    createVeh('police', -28, -25.5, 0); // Parked at Police HQ!
    createVeh('police', -20.5, -25.5, 0); // Parked at Police HQ!
    createVeh('race', 13, -10.5, Math.PI); // Crimson Ferrari 458 Formula GT near intersection!
    createVeh('ambulance', -15, -38, 0); // Rescue Ambulance near Police/Medical block!
    createVeh('firetruck', 46, -24, -Math.PI * 0.5); // Fire Engine near Bay Fuel!

    // Live ambient traffic + patrolling police cruiser following road lanes
    createVeh('sedan', 3.8, -42, 0, true, 'z', 1, 3.8);
    createVeh('taxi', -3.8, 38, Math.PI, true, 'z', -1, -3.8);
    createVeh('hatchback', -38, 3.8, Math.PI * 0.5, true, 'x', 1, 3.8);
    createVeh('suv', 42, -3.8, -Math.PI * 0.5, true, 'x', -1, -3.8);
    createVeh('delivery', 62.2, -34, Math.PI, true, 'z', -1, 62.2);
    createVeh('police', 62.2, 22, Math.PI, true, 'z', -1, 62.2);
  }

  private spawnNpcs(): void {
    if (!this.assets) return;
    const xbotGltf = this.assets.gltfs.get('npc_xbot');
    const humanGltf = this.assets.gltfs.get('player_human');

    // Diverse civilian NPCs built on Ready Player Me human rig with retargeted Mixamo locomotion
    if (humanGltf && xbotGltf) {
      const civilianVariants = [
        { x: -13, z: 18, top: 0xd96b43, bottom: 0x2c3d52, shoe: 0xf1f1f1, hat: true, hatColor: 0x222933, skin: 0xf5d6bf },
        { x: 14, z: 18, top: 0x2b8a82, bottom: 0x3b3832, shoe: 0x292d33, hat: false, hatColor: 0x222933, skin: 0xd8a27b },
        { x: 14, z: -15, top: 0xe6e4dc, bottom: 0x1e354d, shoe: 0x8b4513, hat: true, hatColor: 0xd4a348, skin: 0xf7dfc9 },
        { x: -14, z: -15, top: 0x8f4160, bottom: 0x262930, shoe: 0xdadada, hat: false, hatColor: 0x222933, skin: 0xb37854 },
        { x: 24, z: 13, top: 0x3d5c8c, bottom: 0xc2b295, shoe: 0x1f242b, hat: true, hatColor: 0x1c2b3d, skin: 0xe3b896 },
        { x: -26, z: 14, top: 0xc99c2c, bottom: 0x2f3b4a, shoe: 0xebebeb, hat: false, hatColor: 0x222933, skin: 0x996548 },
      ];

      civilianVariants.forEach((v) => {
        const clone = cloneRiggedCharacter(this.assets!, 'player_human');
        if (!clone) return;
        clone.scale.setScalar(1.0 + Math.random() * 0.06);
        clone.rotation.y = 0;
        styleHumanVariant(clone, {
          topColor: v.top,
          bottomColor: v.bottom,
          shoeColor: v.shoe,
          skinTint: v.skin,
          showHeadwear: v.hat,
          headwearColor: v.hatColor,
        });
        const holder = new THREE.Group();
        holder.add(clone);
        holder.position.set(v.x, 0.22, v.z);
        this.scene.add(holder);

        const mixer = new THREE.AnimationMixer(clone);
        const actions: Record<string, THREE.AnimationAction> = {};
        for (const clip of xbotGltf.animations) {
          const cap =
            clip.name === 'walk'
              ? 'Walk'
              : clip.name === 'run'
                ? 'Run'
                : clip.name === 'idle'
                  ? 'Idle'
                  : '';
          if (!cap) continue;
          const retargeted = retargetMixamoClipToHuman(clip, xbotGltf.scene, clone, cap);
          actions[cap] = mixer.clipAction(retargeted);
        }
        actions['Walk']?.play();

        this.npcs.push({
          id: this.nextEntityId++,
          root: holder,
          mixer,
          actions,
          activeClip: 'Walk',
          x: v.x,
          z: v.z,
          heading: Math.random() * Math.PI * 2,
          speed: 1.7 + Math.random() * 0.3,
          hp: 45,
          isPolice: false,
          alive: true,
          fleeTimer: 0,
          fleeDirX: 0,
          fleeDirZ: 1,
          walkTargetX: v.x + (Math.random() - 0.5) * 18,
          walkTargetZ: v.z + (Math.random() - 0.5) * 18,
          shootCooldown: 1.5,
          respawnTimer: 0,
        });
      });
    }

    // Tactical Police Foot Patrol Officers near Police HQ (Soldier rig in dark navy armor)
    const soldierGltf = this.assets.gltfs.get('player_soldier');
    if (soldierGltf) {
      const policeSpots: Array<[number, number]> = [
        [-30, -14],
        [-16, -24],
      ];
      policeSpots.forEach(([nx, nz]) => {
        const clone = cloneRiggedCharacter(this.assets!, 'player_soldier');
        if (!clone) return;
        clone.scale.setScalar(1.06);
        clone.rotation.y = Math.PI;
        clone.traverse((obj) => {
          if ((obj as THREE.Mesh).isMesh) {
            const mesh = obj as THREE.Mesh;
            mesh.castShadow = true;
            if (mesh.material && (mesh.material as THREE.MeshStandardMaterial).isMeshStandardMaterial) {
              const m = (mesh.material as THREE.MeshStandardMaterial).clone();
              m.color.multiply(new THREE.Color(0x1b3763));
              m.roughness = 0.72;
              mesh.material = m;
            }
          }
        });
        const holder = new THREE.Group();
        holder.add(clone);
        holder.position.set(nx, 0.22, nz);
        this.scene.add(holder);

        const mixer = new THREE.AnimationMixer(clone);
        const actions: Record<string, THREE.AnimationAction> = {};
        for (const clip of soldierGltf.animations) {
          actions[clip.name] = mixer.clipAction(clip);
        }
        actions['Walk']?.play();

        this.npcs.push({
          id: this.nextEntityId++,
          root: holder,
          mixer,
          actions,
          activeClip: 'Walk',
          x: nx,
          z: nz,
          heading: Math.random() * Math.PI * 2,
          speed: 1.9,
          hp: 85,
          isPolice: true,
          alive: true,
          fleeTimer: 0,
          fleeDirX: 0,
          fleeDirZ: 1,
          walkTargetX: nx,
          walkTargetZ: nz + 12,
          shootCooldown: 1.35,
          respawnTimer: 0,
        });
      });
    }

    // Bonus animated plaza character (Michelle.glb) near the central fountain!
    const michelleGltf = this.assets.gltfs.get('npc_michelle');
    const michelle = cloneRiggedCharacter(this.assets, 'npc_michelle');
    if (michelleGltf && michelle) {
      michelle.scale.setScalar(1.05);
      michelle.position.set(-19.5, 0.22, 24);
      michelle.rotation.y = -Math.PI * 0.5;
      michelle.traverse((o) => {
        if ((o as THREE.Mesh).isMesh) o.castShadow = true;
      });
      this.scene.add(michelle);
      this.michelleMixer = new THREE.AnimationMixer(michelle);
      const dance = michelleGltf.animations[0];
      if (dance) this.michelleMixer.clipAction(dance).play();
    }
  }

  private equipWeapon(index: number): void {
    this.weaponIdx = ((index % WEAPON_ORDER.length) + WEAPON_ORDER.length) % WEAPON_ORDER.length;
    const weaponId = WEAPON_ORDER[this.weaponIdx];
    this.reloadTimer = 0;

    if (this.currentWeaponObj && this.currentWeaponObj.parent) {
      this.currentWeaponObj.parent.remove(this.currentWeaponObj);
      this.currentWeaponObj = null;
    }

    if (weaponId === 'unarmed' || !this.rightHandBone || this.activeVehicle) {
      this.pushHud(true);
      return;
    }

    const built = buildWeaponMesh(weaponId);
    if (built) {
      // Compute inverse bone world scale dynamically so weapons are always real-world meter scale
      this.playerRoot.updateMatrixWorld(true);
      const boneWorldScale = new THREE.Vector3();
      this.rightHandBone.getWorldScale(boneWorldScale);
      const invScale = 1 / Math.max(0.005, boneWorldScale.x);

      built.group.position.set(0.02 * invScale, 0.08 * invScale, 0.03 * invScale);
      built.group.rotation.set(-Math.PI * 0.5, 0, Math.PI * 0.5);
      built.group.scale.setScalar(invScale * 1.15);
      this.rightHandBone.add(built.group);
      this.currentWeaponObj = built.group;
      this.weaponMuzzleLocal.copy(built.muzzleLocal);
    }
    this.pushHud(true);
  }

  private getGroundY(x: number, z: number): number {
    return Math.abs(x) < 57 && Math.abs(z) < 57 && Math.abs(x) > 9 && Math.abs(z) > 9 ? 0.22 : 0.02;
  }

  private snapCameraBehindPlayer(): void {
    const dist = this.activeVehicle ? this.camDist + 2.4 : this.camDist;
    const targetY = this.activeVehicle ? 1.75 : 1.62;
    this.camCurrentLook.set(this.px, this.py + targetY, this.pz);
    _v2.set(
      Math.sin(this.camYaw) * Math.cos(this.camPitch) * dist,
      Math.sin(this.camPitch) * dist + 0.9,
      Math.cos(this.camYaw) * Math.cos(this.camPitch) * dist,
    );
    this.camCurrentPos.copy(this.camCurrentLook).add(_v2);
    if (this.city) {
      _v4.copy(_v2).normalize();
      _raycaster.set(this.camCurrentLook, _v4);
      _raycaster.far = _v2.length();
      const hits = _raycaster.intersectObjects(this.city.raycastMeshes, false);
      if (hits.length > 0 && hits[0].distance > 1.2) {
        this.camCurrentPos.copy(this.camCurrentLook).addScaledVector(_v4, hits[0].distance - 0.55);
      }
    }
    this.camCurrentPos.y = Math.max(0.85, this.camCurrentPos.y);
    this.camera.position.copy(this.camCurrentPos);
    this.camera.lookAt(this.camCurrentLook);
  }

  public selectWeapon(id: WeaponId): void {
    const idx = WEAPON_ORDER.indexOf(id);
    if (idx >= 0) {
      this.equipWeapon(idx);
    }
  }

  public cycleWeapon(dir = 1): void {
    this.equipWeapon(this.weaponIdx + dir);
  }

  public startGame(): void {
    this.audio.unlock();
    if (this.phase === 'title' || this.phase === 'gameover') {
      if (this.phase === 'gameover') this.restartRun();
      else {
        this.camYaw = 0;
        this.camPitch = 0.22;
        this.pHeading = Math.PI;
        this.snapCameraBehindPlayer();
        this.setPhase('playing');
      }
    }
  }

  public restartRun(): void {
    this.audio.unlock();
    this.activeVehicle = null;
    this.px = 0;
    this.py = this.getGroundY(0, 14);
    this.pz = 14;
    this.pVy = 0;
    this.pGrounded = true;
    this.pHeading = Math.PI;
    this.pHp = this.pMaxHp;
    this.pStamina = 100;
    this.pSpeed = 0;
    this.score = 0;
    this.kills = 0;
    this.evasions = 0;
    this.damageFlash = 0;
    this.wanted = createWantedState();
    this.activeInterior = null;
    this.weapons = createInitialInventory();
    this.playerRoot.visible = true;
    this.playerRoot.position.set(this.px, this.py, this.pz);
    this.camYaw = 0;
    this.camPitch = 0.22;
    this.snapCameraBehindPlayer();
    this.equipWeapon(2);
    this.showStatus('Welcome to Bayside District');
    this.setPhase('playing');
  }

  public async toggleGyro(): Promise<boolean> {
    if (this.settings.gyroEnabled) {
      this.gyro.disable();
      this.applySettings({ ...this.settings, gyroEnabled: false });
      this.showStatus('Gyroscope Off');
      return false;
    }
    const ok = await this.gyro.enable();
    if (ok) {
      this.applySettings({ ...this.settings, gyroEnabled: true });
      this.showStatus('Gyroscope Active — Hold Steady');
    } else {
      this.showStatus('Gyro Unavailable or Permission Denied');
    }
    return ok;
  }

  public calibrateGyro(): void {
    this.gyro.calibrate();
    this.showStatus('Gyro Neutral Calibrated');
  }

  public getPhase(): CityHudSnapshot['phase'] {
    return this.phase;
  }

  public pauseGame(): void {
    if (this.phase === 'playing') {
      this.setPhase('paused');
    }
  }

  public togglePause(): void {
    if (this.phase === 'playing') this.setPhase('paused');
    else if (this.phase === 'paused') {
      this.audio.unlock();
      this.setPhase('playing');
    }
  }

  public toggleMute(): void {
    this.audio.unlock();
    this.applySettings({ ...this.settings, muted: !this.settings.muted });
  }

  public applySettings(next: CitySettings): void {
    this.settings = next;
    saveCitySettings(next);
    this.audio.setMuted(next.muted);
    this.audio.setVolume(next.sfxVolume);
    const profile = getGraphicsProfile(next.graphics);
    if (this.renderer) {
      this.renderer.setPixelRatio(this.computePixelRatio());
      this.renderer.shadowMap.enabled = !this.isSoftwareGl && profile.shadows;
      this.sunLight.castShadow = !this.isSoftwareGl && profile.shadows;
    }
    if (this.weatherSys) {
      this.weatherSys.setRainCount(profile.rainCount);
    }
    this.onSettings({ ...this.settings });
    this.pushHud(true);
  }

  public updateSettings(patch: Partial<CitySettings>): void {
    this.applySettings({ ...this.settings, ...patch });
  }

  public setTouchInput(patch: Partial<CityTouchInput>): void {
    this.touch = { ...this.touch, ...patch };
  }

  public addTouchLook(dx: number, dy: number): void {
    this.touch.lookDeltaX += dx;
    this.touch.lookDeltaY += dy;
  }

  public triggerJump(): void {
    if (this.phase !== 'playing' || this.activeVehicle || !this.pGrounded) return;
    this.pVy = 7.4;
    this.pGrounded = false;
    this.audio.playJump();
  }

  public triggerInteract(): void {
    if (this.phase !== 'playing') return;
    this.audio.unlock();

    // 1. Inside an interior -> Exit back to city!
    if (this.activeInterior) {
      const def = INTERIOR_DOORS.find((d) => d.id === this.activeInterior);
      if (def && Math.hypot(this.px - def.interiorCenterX, this.pz - (def.interiorCenterZ + def.exitLocalZ)) < 3.6) {
        this.activeInterior = null;
        this.px = this.interiorReturnX;
        this.pz = this.interiorReturnZ;
        this.py = this.getGroundY(this.px, this.pz);
        this.playerRoot.position.set(this.px, this.py, this.pz);
        this.snapCameraBehindPlayer();
        this.audio.playDoorClick();
        this.showStatus('Exited to Bayside District');
        this.pushHud(true);
        return;
      }
      return;
    }

    // 2. Exit active vehicle
    if (this.activeVehicle) {
      // Exit vehicle safely beside driver door
      const v = this.activeVehicle;
      const sideX = Math.cos(v.heading) * (v.spec.halfW + 1.45);
      const sideZ = -Math.sin(v.heading) * (v.spec.halfW + 1.45);
      this.px = v.x - sideX;
      this.pz = v.z - sideZ;
      this.py = this.getGroundY(this.px, this.pz);
      this.pHeading = v.heading;
      this.activeVehicle = null;
      this.playerRoot.visible = true;
      this.equipWeapon(this.weaponIdx);
      this.audio.playDoorClick();
      this.pushHud(true);
      return;
    }

    // 3. Enter nearby building interior (Police HQ / Bay Fuel Market)
    const door = findNearestInteriorDoor(this.px, this.pz, 3.4);
    if (door) {
      this.interiorReturnX = door.exteriorX;
      this.interiorReturnZ = door.exteriorZ + 2.2;
      this.activeInterior = door.id;
      this.px = door.interiorCenterX;
      this.pz = door.interiorCenterZ + door.exitLocalZ - 1.5;
      this.py = 0.02;
      this.pHeading = Math.PI;
      this.camYaw = 0;
      this.playerRoot.position.set(this.px, this.py, this.pz);
      this.snapCameraBehindPlayer();
      this.audio.playDoorClick();
      this.showStatus(door.id === 'police_hq' ? 'Inside Police HQ' : 'Inside Bay Fuel Market');
      this.pushHud(true);
      return;
    }

    if (this.nearestVehicle) {
      this.activeVehicle = this.nearestVehicle;
      this.activeVehicle.isTraffic = false;
      this.playerRoot.visible = false;
      this.audio.playDoorClick();
      this.showStatus(`Entered ${this.activeVehicle.spec.name}`);

      // Theft check (police or nearby witness reacts naturally)
      if (this.activeVehicle.isPolice || this.nearestVehicle.speed > 0.2) {
        const policeSee = this.doesPoliceSeePlayer();
        const witness = this.isWitnessNearby(22);
        if (registerCrime(this.wanted, 'vehicle_theft', this.elapsedSec, this.px, this.pz, policeSee, witness)) {
          this.showStatus(this.activeVehicle.isPolice ? 'Police Cruiser Stolen' : 'Vehicle Theft Reported');
        }
      }
      this.pushHud(true);
    }
  }

  public triggerReload(): void {
    if (this.phase !== 'playing' || this.activeVehicle || this.reloadTimer > 0) return;
    const state = this.weapons[this.weaponIdx];
    const def = WEAPON_CATALOG[state.id];
    if (def.magSize <= 0 || state.ammoInMag >= def.magSize || state.reserveAmmo <= 0) return;
    this.reloadTimer = def.reloadTime;
    this.audio.playReload();
    this.pushHud(true);
  }

  public triggerFireOnce(): void {
    if (this.phase !== 'playing' || this.activeVehicle) return;
    this.audio.unlock();
    this.attemptFire();
  }

  public triggerHorn(): void {
    if (this.activeVehicle) {
      this.audio.unlock();
      this.audio.playHorn();
    }
  }

  private setPhase(next: CityHudSnapshot['phase']): void {
    this.phase = next;
    document.body.dataset.state = next === 'loading' ? 'title' : next;
    this.audio.setActive(next === 'playing');
    if (next !== 'playing') {
      this.keys.clear();
      this.mouseDown = false;
      this.rightMouseDown = false;
    }
    this.pushHud(true);
  }

  private showStatus(msg: string): void {
    this.statusMessage = msg;
    this.statusTimer = 2.6;
  }

  private handleVisibilityChange = (): void => {
    if (document.hidden) {
      this.handleBlur();
      this.audio.suspend();
      if (this.phase === 'playing') {
        this.setPhase('paused');
      }
    } else if (this.phase === 'playing') {
      this.audio.resume();
    }
  };

  private bindEvents(): void {
    window.addEventListener('resize', this.handleResize);
    window.addEventListener('keydown', this.handleKeyDown, { passive: false });
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleBlur);
    document.addEventListener('visibilitychange', this.handleVisibilityChange);
    this.renderer.domElement.addEventListener('pointerdown', this.handlePointerDown);
    window.addEventListener('pointermove', this.handlePointerMove);
    window.addEventListener('pointerup', this.handlePointerUp);
    this.renderer.domElement.addEventListener('wheel', this.handleWheel, { passive: true });
    this.renderer.domElement.addEventListener('contextmenu', this.handleContext);
  }

  private handleResize = (): void => {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = w / Math.max(1, h);
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.renderer.setPixelRatio(this.computePixelRatio());
    this.composer?.setSize(w, h);
  };

  private handleBlur = (): void => {
    this.keys.clear();
    this.mouseDown = false;
    this.rightMouseDown = false;
    this.pointerDragging = false;
  };

  private handleContext = (e: MouseEvent): void => {
    e.preventDefault();
  };

  private handleKeyDown = (e: KeyboardEvent): void => {
    const c = e.code;
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'Tab'].includes(c)) {
      e.preventDefault();
    }
    const first = !e.repeat && !this.keys.has(c);
    this.keys.add(c);

    if (first && c === 'KeyM') {
      this.toggleMute();
      return;
    }
    if (this.phase === 'title' && first && (c === 'Enter' || c === 'Space')) {
      this.startGame();
      return;
    }
    if (first && (c === 'Escape' || c === 'KeyP') && (this.phase === 'playing' || this.phase === 'paused')) {
      this.togglePause();
      return;
    }
    if (this.phase !== 'playing') return;

    if (first) {
      if (c === 'KeyE' || c === 'KeyF') this.triggerInteract();
      else if (c === 'Space' && !this.activeVehicle) this.triggerJump();
      else if (c === 'KeyR') this.triggerReload();
      else if (c === 'KeyH') this.triggerHorn();
      else if (c === 'Digit1') this.equipWeapon(0);
      else if (c === 'Digit2') this.equipWeapon(1);
      else if (c === 'Digit3') this.equipWeapon(2);
      else if (c === 'Digit4') this.equipWeapon(3);
      else if (c === 'Digit5') this.equipWeapon(4);
      else if (c === 'Digit6') this.equipWeapon(5);
      else if (c === 'Digit7') this.equipWeapon(6);
      else if (c === 'Digit8') this.equipWeapon(7);
    }
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
  };

  private handlePointerDown = (e: PointerEvent): void => {
    if (this.phase !== 'playing') return;
    this.audio.unlock();
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;
    if (e.button === 2) {
      this.rightMouseDown = true;
    } else if (e.button === 0) {
      this.pointerDragging = true;
      if (!this.activeVehicle && WEAPON_ORDER[this.weaponIdx] !== 'unarmed' && e.pointerType === 'mouse') {
        this.mouseDown = true;
        this.attemptFire();
      }
    }
  };

  private handlePointerMove = (e: PointerEvent): void => {
    if (this.phase !== 'playing') return;
    if (!this.pointerDragging && !this.rightMouseDown) return;
    const dx = e.clientX - this.lastPointerX;
    const dy = e.clientY - this.lastPointerY;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;
    const sens = 0.0042 * this.settings.cameraSensitivity;
    this.camYaw -= dx * sens;
    this.camPitch = THREE.MathUtils.clamp(this.camPitch + dy * sens, 0.08, 0.92);
  };

  private handlePointerUp = (e: PointerEvent): void => {
    if (e.button === 0) {
      this.pointerDragging = false;
      this.mouseDown = false;
    } else if (e.button === 2) {
      this.rightMouseDown = false;
    }
  };

  private handleWheel = (e: WheelEvent): void => {
    this.camDist = THREE.MathUtils.clamp(this.camDist + Math.sign(e.deltaY) * 0.9, 4.5, 16);
  };

  private scheduleNextTick(): void {
    if (this.disposed) return;
    if (this.isSoftwareGl) {
      const gl = this.renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (this.disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const st = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (st === gl.UNSIGNALED) {
          this.frameId = window.setTimeout(poll, 8);
        } else {
          if (sync) gl.deleteSync(sync);
          this.frameId = window.setTimeout(this.tick, 80);
        }
      };
      this.frameId = window.setTimeout(poll, 8);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  }

  private tick = (): void => {
    if (this.disposed) return;
    const now = performance.now();
    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTimeMs) / 1000));
    this.lastTimeMs = now;
    this.elapsedSec += dt;

    this.updateDayNightCycle(dt);
    this.updateTrafficLights(dt);
    this.michelleMixer?.update(dt);

    if (this.phase === 'title') {
      // Heroic cinematic Miami waterfront vista gliding along palm-lined Bayside Avenue
      // looking across the supercar, golden classic pickup, marina pier & deep glass skyline!
      const sway = Math.sin(this.elapsedSec * 0.22);
      this.camera.position.set(
        5.8 + sway * 3.4,
        3.6 + Math.sin(this.elapsedSec * 0.16) * 0.35,
        15.8 + Math.cos(this.elapsedSec * 0.15) * 1.4,
      );
      this.camera.lookAt(-0.4 + sway * -0.8, 3.2, -32);
      this.playerMixer?.update(dt);
      for (const npc of this.npcs) npc.mixer?.update(dt);
      this.updateTrafficAndPatrols(dt);
    } else if (this.phase === 'playing') {
      this.stepGameplay(dt);
    }

    this.updateEffects(dt);
    if (this.composer && !this.isSoftwareGl && this.settings.graphics === 'ultra') {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }

    if (now - this.lastHudMs > 90) {
      this.pushHud(false);
    }
    this.scheduleNextTick();
  };

  private updateDayNightCycle(dt: number): void {
    if (this.settings.timeOfDay === 'day') this.timeHours = 13.5;
    else if (this.settings.timeOfDay === 'sunset') this.timeHours = 17.2;
    else if (this.settings.timeOfDay === 'night') this.timeHours = 22.8;
    else this.timeHours = (this.timeHours + dt * 0.08) % 24;

    const sunAngle = ((this.timeHours - 6) / 12) * Math.PI;
    const elevation = Math.sin(sunAngle);
    const isNight = elevation < 0.05;
    const isSunset = elevation >= 0.05 && elevation < 0.35;
    const weather = this.settings.weather;
    const isRain = weather === 'rain';
    const isCloudy = weather === 'cloudy';

    const sunX = Math.cos(sunAngle) * 140;
    const sunY = Math.max(16, Math.abs(elevation) * 115 + 16);
    const sunZ = -180;
    this.sunLight.position.set(sunX, sunY, sunZ);
    _v3.set(sunX, sunY, sunZ).normalize();

    const mode: 'day' | 'sunset' | 'night' = isNight ? 'night' : isSunset ? 'sunset' : 'day';
    this.atmosphere?.update(this.elapsedSec, _v3, mode, weather);

    // Smooth road wetness damping across weather transitions
    const targetWet = isRain ? 1.0 : isCloudy ? 0.2 : 0.0;
    this.wetness = THREE.MathUtils.damp(this.wetness, targetWet, 0.85, dt);

    const profile = getGraphicsProfile(this.settings.graphics);
    this.weatherSys?.update(
      dt,
      this.elapsedSec,
      weather,
      this.camCurrentPos.x,
      this.camCurrentPos.z,
      Boolean(this.activeInterior),
    );

    if (isNight) {
      this.scene.background = new THREE.Color(isRain ? 0x070d1c : 0x0b1630);
      this.fog.color.setHex(isRain ? 0x142136 : 0x1a2c4a);
      this.fog.near = isRain ? 58 : 90;
      this.fog.far = isRain ? 250 : 360;
      this.sunLight.color.setHex(isRain ? 0x627c9e : 0x8fb4e8);
      this.sunLight.intensity = isRain ? 0.42 : 0.65;
      this.hemiLight.color.setHex(isRain ? 0x1f3354 : 0x28436e);
      this.hemiLight.groundColor.setHex(0x141820);
      this.hemiLight.intensity = isRain ? 0.48 : 0.56;
    } else if (isSunset) {
      this.scene.background = new THREE.Color(isRain ? 0x82767d : isCloudy ? 0xb8867a : 0xdd8d6c);
      this.fog.color.setHex(isRain ? 0x82767d : isCloudy ? 0xbd8e82 : 0xde9172);
      this.fog.near = isRain ? 75 : 100;
      this.fog.far = isRain ? 310 : 420;
      this.sunLight.color.setHex(isRain ? 0xd9a88c : 0xffb875);
      this.sunLight.intensity = isRain ? 1.35 : isCloudy ? 1.4 : 2.05;
      this.hemiLight.color.setHex(isRain ? 0x918896 : 0xf2a985);
      this.hemiLight.groundColor.setHex(isRain ? 0x4c4445 : 0x473830);
      this.hemiLight.intensity = isRain ? 0.92 : 0.72;
    } else {
      this.scene.background = new THREE.Color(isRain ? 0x68798a : isCloudy ? 0xa6b9c9 : 0xb8dcf5);
      this.fog.color.setHex(isRain ? 0x68798a : isCloudy ? 0xa6b9c9 : 0xc5def2);
      this.fog.near = isRain ? 70 : isCloudy ? 120 : 155;
      this.fog.far = isRain ? 280 : isCloudy ? 440 : 540;
      this.sunLight.color.setHex(isRain ? 0xb8c6d4 : isCloudy ? 0xdce6f0 : 0xfff4d6);
      this.sunLight.intensity = isRain ? 1.05 : isCloudy ? 1.65 : 2.55;
      this.hemiLight.color.setHex(isRain ? 0x7a8d9e : isCloudy ? 0xa6bbd0 : 0xa8d6f8);
      this.hemiLight.groundColor.setHex(0x5d5a52);
      this.hemiLight.intensity = isRain ? 0.78 : 0.85;
    }

    if (this.city) {
      this.weatherSys?.applyWetnessToMaterials(
        this.city.asphaltMaterial,
        this.city.wetPuddleMats,
        this.wetness,
        profile.envIntensity,
      );

      // Gentle coastal breeze swaying all palm tree crowns
      const windAmp = isRain ? 0.085 : isCloudy ? 0.058 : 0.045;
      for (let i = 0; i < this.city.palmFrondGroups.length; i++) {
        const crown = this.city.palmFrondGroups[i];
        crown.rotation.z = Math.sin(this.elapsedSec * (isRain ? 1.85 : 1.15) + i * 0.9) * windAmp;
        crown.rotation.x = Math.cos(this.elapsedSec * 0.85 + i * 1.3) * (windAmp * 0.7);
      }

      // Gentle wind sway on construction tower crane jib
      if (this.city.craneJib) {
        this.city.craneJib.rotation.y = Math.PI * 0.32 + Math.sin(this.elapsedSec * 0.11) * 0.16;
      }

      const lampOn = isNight || isSunset || isRain;
      for (const wm of this.city.windowGlowMaterials) {
        wm.emissiveIntensity = isNight ? 1.1 : isSunset ? 0.58 : isRain ? 0.42 : 0.04;
      }
      for (const b of this.city.streetLampBulbs) {
        b.color.setHex(lampOn ? 0xffe49e : 0x9aa0a6);
      }
      for (const pl of this.city.streetLights) {
        pl.intensity = isNight ? 36 : isSunset ? 18 : isRain ? 16 : 0;
      }
      for (const v of this.vehicles) {
        for (const hl of v.headlightMeshes) {
          hl.color.setHex(lampOn ? 0xfff8d6 : 0xc8ccd0);
        }
      }
    }
  }

  private updateTrafficLights(dt: number): void {
    this.trafficTimer += dt;
    if (this.trafficTimer >= 7.5) {
      this.trafficTimer = 0;
      this.nsGreen = !this.nsGreen;
    }
    if (!this.city) return;
    const yellow = this.trafficTimer > 6.2;
    const nsColor = this.nsGreen ? (yellow ? 0xf1c40f : 0x2ecc71) : 0xe74c3c;
    const ewColor = !this.nsGreen ? (yellow ? 0xf1c40f : 0x2ecc71) : 0xe74c3c;
    for (const m of this.city.trafficSignals.nsLights) m.color.setHex(nsColor);
    for (const m of this.city.trafficSignals.ewLights) m.color.setHex(ewColor);
  }

  private stepGameplay(dt: number): void {
    // Apply touch & gyroscope look deltas
    if (this.touch.lookDeltaX !== 0 || this.touch.lookDeltaY !== 0) {
      const sens = 0.005 * this.settings.cameraSensitivity;
      this.camYaw -= this.touch.lookDeltaX * sens;
      this.camPitch = THREE.MathUtils.clamp(this.camPitch + this.touch.lookDeltaY * sens, 0.08, 0.92);
      this.touch.lookDeltaX = 0;
      this.touch.lookDeltaY = 0;
    }

    if (this.settings.gyroEnabled && this.gyro.isActive()) {
      const gs = this.gyro.consume();
      this.gyroSteerDeg = gs.steerDeg;
      if (!this.activeVehicle) {
        const gSens = 0.022 * this.settings.gyroSensitivity * (this.isSniperScoped() ? 0.35 : 1);
        this.camYaw -= gs.lookDeltaX * gSens;
        this.camPitch = THREE.MathUtils.clamp(this.camPitch + gs.lookDeltaY * gSens, 0.06, 0.92);
      }
    } else {
      this.gyroSteerDeg = 0;
    }

    if (this.statusTimer > 0) {
      this.statusTimer -= dt;
      if (this.statusTimer <= 0) this.statusMessage = null;
    }
    if (this.damageFlash > 0) this.damageFlash = Math.max(0, this.damageFlash - dt * 2.2);
    if (this.hitMarkerAlpha > 0) this.hitMarkerAlpha = Math.max(0, this.hitMarkerAlpha - dt * 3.5);
    if (this.cameraShakeTrauma > 0) this.cameraShakeTrauma = Math.max(0, this.cameraShakeTrauma - dt * 2.5);
    if (this.fireCooldown > 0) this.fireCooldown -= dt;
    if (this.reloadTimer > 0) {
      this.reloadTimer -= dt;
      if (this.reloadTimer <= 0) {
        performReload(this.weapons[this.weaponIdx]);
        this.pushHud(true);
      }
    }

    if (this.activeVehicle) {
      this.stepDriving(dt, this.activeVehicle);
    } else {
      this.stepOnFoot(dt);
    }

    this.updatePhase2PickupsAndBarrels(dt);
    this.updateMissions(dt);
    this.updateTrafficAndPatrols(dt);
    this.updateNpcs(dt);
    this.updatePoliceLightsAndWanted(dt);
    this.updateThirdPersonCamera(dt);

    // Update continuous engine + siren + rain + tire screech audio loops
    let nearestSiren = 0;
    if (this.wanted.stars > 0) {
      for (const v of this.vehicles) {
        if (!v.isPolice || v === this.activeVehicle) continue;
        const d = Math.hypot(v.x - this.px, v.z - this.pz);
        const p = Math.max(0, 1 - d / 80);
        if (p > nearestSiren) nearestSiren = p;
      }
    }
    const speedRatio = this.activeVehicle
      ? Math.min(1, Math.abs(this.activeVehicle.speed) / this.activeVehicle.spec.maxSpeed)
      : 0;
    const rainAmt = this.settings.weather === 'rain' && !this.activeInterior ? 1.0 : 0.0;
    const highRev = Boolean(
      this.activeVehicle &&
        (this.activeVehicle.kind === 'sports' ||
          this.activeVehicle.kind === 'race' ||
          this.activeVehicle.kind === 'motorcycle'),
    );
    this.audio.updateLoops(
      dt,
      Boolean(this.activeVehicle),
      speedRatio,
      nearestSiren,
      rainAmt,
      this.tireSlipNow,
      highRev,
    );
  }

  private updateMissions(dt: number): void {
    const res = advanceMission(this.missionState, this.px, this.pz);
    if (res.advanced) {
      this.score += res.reward;
      this.audio.playPickup();
      if (res.completedMission) {
        this.showStatus(`${res.completedMission.title} Complete! +$${res.reward}`);
      } else {
        this.showStatus(`Checkpoint Reached +$${res.reward}`);
      }
      this.pushHud(true);
    }
    if (this.missionBeacon) {
      this.missionBeacon.visible = !this.activeInterior && this.phase === 'playing';
      const mHud = getMissionHud(this.missionState, this.px, this.pz);
      this.missionBeacon.position.set(mHud.targetX, 0.22, mHud.targetZ);
      this.missionBeacon.scale.setScalar(1.0 + Math.sin(this.elapsedSec * 4.2) * 0.08);
    }
    void dt;
  }

  private stepOnFoot(dt: number): void {
    // Combine keyboard & touch joystick input
    let ix = this.touch.moveX;
    let iy = this.touch.moveY;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) iy -= 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) iy += 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) ix -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) ix += 1;

    const inputLen = Math.hypot(ix, iy);
    if (inputLen > 1) {
      ix /= inputLen;
      iy /= inputLen;
    }

    const wantsSprint =
      (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || this.touch.sprint) &&
      inputLen > 0.15 &&
      this.pStamina > 4;
    if (wantsSprint) this.pStamina = Math.max(0, this.pStamina - dt * 18);
    else this.pStamina = Math.min(100, this.pStamina + dt * 14);

    const maxMoveSpeed = wantsSprint ? 9.2 : inputLen > 0.7 ? 5.6 : 3.2;
    const forwardX = -Math.sin(this.camYaw);
    const forwardZ = -Math.cos(this.camYaw);
    const rightX = Math.cos(this.camYaw);
    const rightZ = -Math.sin(this.camYaw);

    const moveWorldX = rightX * ix - forwardX * iy;
    const moveWorldZ = rightZ * ix - forwardZ * iy;
    const moveMag = Math.hypot(moveWorldX, moveWorldZ);

    const targetSpeed = moveMag > 0.05 ? maxMoveSpeed * Math.min(1, inputLen) : 0;
    this.pSpeed = THREE.MathUtils.damp(this.pSpeed, targetSpeed, 11, dt);

    if (moveMag > 0.05) {
      const targetHeading = Math.atan2(moveWorldX, moveWorldZ);
      const diff = Math.atan2(Math.sin(targetHeading - this.pHeading), Math.cos(targetHeading - this.pHeading));
      this.pHeading += diff * (1 - Math.exp(-12 * dt));
      const nx = moveWorldX / moveMag;
      const nz = moveWorldZ / moveMag;
      this.px += nx * this.pSpeed * dt;
      this.pz += nz * this.pSpeed * dt;
    } else if (this.rightMouseDown || this.touch.aim) {
      // Aim turns character smoothly toward camera aim direction
      const aimHeading = this.camYaw + Math.PI;
      const diff = Math.atan2(Math.sin(aimHeading - this.pHeading), Math.cos(aimHeading - this.pHeading));
      this.pHeading += diff * (1 - Math.exp(-14 * dt));
    }

    // Resolve building / interior collisions
    if (this.activeInterior && this.phase2) {
      const ic = this.phase2.interiorColliders[this.activeInterior];
      const res = resolveCircleAgainstWorld(this.px, this.pz, 0.55, ic, 420);
      this.px = res.x;
      this.pz = res.z;
    } else if (this.city) {
      const res = resolveCircleAgainstWorld(this.px, this.pz, 0.55, this.city.colliders);
      this.px = res.x;
      this.pz = res.z;
    }

    // Gravity / jumping + landing foley
    const groundY = this.activeInterior ? 0.02 : this.getGroundY(this.px, this.pz);
    this.pVy -= 19.5 * dt;
    this.py += this.pVy * dt;
    if (this.py <= groundY) {
      if (!this.pGrounded && Math.abs(this.pVy) > 3.5) {
        this.audio.playLand(Math.min(1, Math.abs(this.pVy) / 10));
      }
      this.py = groundY;
      this.pVy = 0;
      this.pGrounded = true;
    }

    // Character transforms & skeletal animations
    this.playerRoot.position.set(this.px, this.py, this.pz);
    this.playerRoot.rotation.y = this.pHeading;
    if (this.pSpeed > 6.5) this.switchPlayerAnim('Run', 1.15);
    else if (this.pSpeed > 0.6) this.switchPlayerAnim('Walk', Math.max(0.7, this.pSpeed / 4.2));
    else this.switchPlayerAnim('Idle', 1);
    this.playerMixer?.update(dt);

    // Distance-synced footsteps
    if (this.pGrounded && this.pSpeed > 1) {
      this.stepAccum += this.pSpeed * dt;
      if (this.stepAccum > (wantsSprint ? 2.4 : 2.0)) {
        this.stepAccum = 0;
        this.audio.playStep();
      }
    }

    // Automatic fire for auto weapons
    const curWeapon = WEAPON_CATALOG[WEAPON_ORDER[this.weaponIdx]];
    if ((this.mouseDown || this.touch.fire) && curWeapon.automatic) {
      this.attemptFire();
    } else if (this.touch.fire && !curWeapon.automatic) {
      this.attemptFire();
    }

    // Find nearest drivable vehicle for Enter prompt
    let closest: VehicleEntity | null = null;
    let bestD = 4.6;
    for (const v of this.vehicles) {
      const d = Math.hypot(v.x - this.px, v.z - this.pz);
      if (d < bestD) {
        bestD = d;
        closest = v;
      }
    }
    this.nearestVehicle = this.activeInterior ? null : closest;
    if (this.activeInterior) {
      const def = INTERIOR_DOORS.find((d) => d.id === this.activeInterior);
      this.nearestDoorPrompt =
        def && Math.hypot(this.px - def.interiorCenterX, this.pz - (def.interiorCenterZ + def.exitLocalZ)) < 3.6
          ? 'Exit Building'
          : null;
    } else {
      const door = findNearestInteriorDoor(this.px, this.pz, 3.4);
      this.nearestDoorPrompt = door ? door.label : null;
    }
  }

  private stepDriving(dt: number, v: VehicleEntity): void {
    let gas = 0;
    let steer = 0;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp') || this.touch.gas) gas += 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown') || this.touch.brake) gas -= 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft') || this.touch.steerLeft) steer += 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight') || this.touch.steerRight) steer -= 1;
    if (this.settings.gyroEnabled && this.settings.gyroSteer && this.gyro.isActive()) {
      steer -= normalizeGyroSteer(this.gyroSteerDeg, this.settings.gyroSensitivity);
      steer = THREE.MathUtils.clamp(steer, -1, 1);
    }

    const sp = v.spec;
    const grip = getWeatherGripMultiplier(this.settings.weather);
    const brakeGrip = getWeatherBrakeMultiplier(this.settings.weather);
    let braking = false;
    if (gas > 0) {
      v.speed = Math.min(sp.maxSpeed, v.speed + sp.accel * THREE.MathUtils.lerp(0.84, 1.0, grip) * dt);
    } else if (gas < 0) {
      if (v.speed > 0.8) {
        v.speed = Math.max(0, v.speed - sp.brakeDecel * brakeGrip * dt);
        braking = true;
      } else {
        v.speed = Math.max(-sp.reverseSpeed, v.speed - sp.accel * 0.65 * dt);
      }
    } else {
      v.speed = THREE.MathUtils.damp(v.speed, 0, 2.2, dt);
    }

    const steerTarget = steer * 0.45;
    v.steerAngle = THREE.MathUtils.damp(v.steerAngle, steerTarget, 10 * grip, dt);

    const speedTurnScale = THREE.MathUtils.clamp(Math.abs(v.speed) / 5.5, 0, 1);
    const reverseSign = v.speed >= -0.05 ? 1 : -1;
    v.heading += steer * sp.turnSpeed * (0.78 + 0.22 * grip) * speedTurnScale * reverseSign * dt;

    const slipTurn = Math.abs(steer) > 0.6 && Math.abs(v.speed) > 10 ? 0.55 + (1 - grip) * 0.45 : 0;
    const slipBrake = braking && Math.abs(v.speed) > 8 ? 0.65 : 0;
    this.tireSlipNow = Math.max(slipTurn, slipBrake);

    const fwdX = Math.sin(v.heading);
    const fwdZ = Math.cos(v.heading);
    const nextX = v.x + fwdX * v.speed * dt;
    const nextZ = v.z + fwdZ * v.speed * dt;

    if (this.city) {
      const col = resolveCircleAgainstWorld(nextX, nextZ, Math.max(sp.halfW, 1.4), this.city.colliders);
      if (col.collided && Math.abs(v.speed) > 4.5) {
        this.audio.playCrash(Math.abs(v.speed) / sp.maxSpeed);
        this.cameraShakeTrauma = Math.min(0.8, this.cameraShakeTrauma + 0.35);
        v.speed *= -0.25;
        this.spawnSparkBurst(col.x, 0.8, col.z, 6, false);
      }
      v.x = col.x;
      v.z = col.z;
    }

    // Suspension pitch & roll (dramatic motorcycle lean on two-wheelers!)
    const targetPitch = braking ? -0.048 : gas > 0 ? 0.028 : 0;
    const targetRoll = sp.isTwoWheel
      ? -steer * speedTurnScale * 0.28
      : -steer * speedTurnScale * 0.055;
    v.pitch = THREE.MathUtils.damp(v.pitch, targetPitch, 8, dt);
    v.roll = THREE.MathUtils.damp(v.roll, targetRoll, sp.isTwoWheel ? 11 : 8, dt);

    v.wheelSpin += v.speed * dt * 2.2;
    for (const w of v.frontWheels) {
      w.rotation.y = v.steerAngle;
      w.rotation.x = v.wheelSpin;
    }
    for (const w of v.rearWheels) {
      w.rotation.x = v.wheelSpin;
    }
    for (const tl of v.taillightMeshes) {
      tl.color.setHex(braking ? 0xff3b30 : 0x7c1512);
    }

    v.root.position.set(v.x, this.getGroundY(v.x, v.z), v.z);
    v.root.rotation.order = 'YXZ';
    v.root.rotation.y = v.heading;
    v.root.rotation.x = v.pitch;
    v.root.rotation.z = v.roll;

    // Keep player coordinates synced to driven car
    this.px = v.x;
    this.pz = v.z;
    this.py = this.getGroundY(v.x, v.z);
    this.pHeading = v.heading;

    // Gently follow vehicle heading with camera if user isn't dragging mouse
    if (!this.pointerDragging && Math.abs(v.speed) > 1.5) {
      const targetYaw = v.heading + Math.PI;
      const diff = Math.atan2(Math.sin(targetYaw - this.camYaw), Math.cos(targetYaw - this.camYaw));
      this.camYaw += diff * (1 - Math.exp(-3.2 * dt));
    }

    // Hit NPCs with car -> hit_and_run crime event
    for (const npc of this.npcs) {
      if (!npc.alive) continue;
      if (Math.hypot(npc.x - v.x, npc.z - v.z) < 2.2 && Math.abs(v.speed) > 4.0) {
        this.damageNpc(npc, 100, v.x, v.z, true);
      }
    }
  }

  private attemptFire(): void {
    if (this.reloadTimer > 0 || this.fireCooldown > 0) return;
    const state = this.weapons[this.weaponIdx];
    const def = WEAPON_CATALOG[state.id];

    // Silent melee Combat Knife slash!
    if (def.id === 'knife') {
      this.fireCooldown = 1 / def.fireRate;
      this.audio.playGunshot('knife');
      this.cameraShakeTrauma = Math.min(0.25, this.cameraShakeTrauma + 0.08);
      let hit = false;
      for (const npc of this.npcs) {
        if (!npc.alive) continue;
        if (Math.hypot(npc.x - this.px, npc.z - this.pz) < 2.9) {
          this.damageNpc(npc, def.damage, this.px, this.pz, false);
          this.hitMarkerAlpha = 1;
          this.audio.playHitConfirm();
          this.spawnSparkBurst(npc.x, 1.1, npc.z, 4, true);
          hit = true;
          break;
        }
      }
      if (!hit && this.phase2) {
        for (const b of this.phase2.barrels) {
          if (b.alive && Math.hypot(b.x - this.px, b.z - this.pz) < 2.6) {
            this.damageBarrel(b, 15);
          }
        }
      }
      this.pushHud(true);
      return;
    }

    if (def.magSize <= 0) return;
    if (state.ammoInMag <= 0) {
      this.triggerReload();
      return;
    }

    state.ammoInMag--;
    this.fireCooldown = 1 / def.fireRate;
    this.audio.playGunshot(def.id);
    this.cameraShakeTrauma = Math.min(0.65, this.cameraShakeTrauma + def.recoil * 4.5);

    // Muzzle flash origin in world space
    _v1.set(this.px, this.py + 1.48, this.pz);
    _v1.x += Math.sin(this.pHeading) * 0.65;
    _v1.z += Math.cos(this.pHeading) * 0.65;
    this.muzzleLight.position.copy(_v1);
    this.muzzleLight.intensity = 10;

    // Camera center ray direction
    this.camera.getWorldDirection(_dir);
    for (let p = 0; p < def.pellets; p++) {
      _v2.copy(_dir);
      _v2.x += (Math.random() - 0.5) * def.spread;
      _v2.y += (Math.random() - 0.5) * def.spread * 0.6;
      _v2.z += (Math.random() - 0.5) * def.spread;
      _v2.normalize();

      _raycaster.set(this.camera.position, _v2);
      _raycaster.far = def.range;

      // Test explodable fuel barrels first!
      let hitBarrel: FuelBarrel | null = null;
      if (this.phase2) {
        for (const b of this.phase2.barrels) {
          if (!b.alive) continue;
          _v3.set(b.x, b.y + 0.6, b.z);
          const d = _raycaster.ray.distanceToPoint(_v3);
          const along = _v3.sub(this.camera.position).dot(_v2);
          if (d < 0.78 && along > 1 && along < def.range) {
            hitBarrel = b;
            break;
          }
        }
      }
      if (hitBarrel) {
        this.damageBarrel(hitBarrel, def.damage);
        this.hitMarkerAlpha = 1;
        this.audio.playHitConfirm();
        this.spawnSparkBurst(hitBarrel.x, hitBarrel.y + 0.7, hitBarrel.z, 6, false);
        this.spawnTracer(_v1, new THREE.Vector3(hitBarrel.x, hitBarrel.y + 0.7, hitBarrel.z), def.tracerColor);
        continue;
      }

      // Test NPCs (snappy sphere check along ray!)
      let hitPos: THREE.Vector3 | null = null;
      let hitNpc: NpcEntity | null = null;
      let bestDist = def.range;

      for (const npc of this.npcs) {
        if (!npc.alive) continue;
        _v3.set(npc.x, 1.15, npc.z);
        const d = _raycaster.ray.distanceToPoint(_v3);
        const along = _v3.sub(this.camera.position).dot(_v2);
        if (d < 0.72 && along > 1.2 && along < bestDist) {
          bestDist = along;
          hitNpc = npc;
          hitPos = this.camera.position.clone().addScaledVector(_v2, along);
        }
      }

      if (hitNpc && hitPos) {
        this.damageNpc(hitNpc, def.damage, this.px, this.pz, false);
        this.hitMarkerAlpha = 1;
        this.audio.playHitConfirm();
        this.spawnSparkBurst(hitPos.x, hitPos.y, hitPos.z, 5, true);
      } else {
        if (this.city) {
          const hits = _raycaster.intersectObjects(this.city.raycastMeshes, false);
          if (hits.length > 0) {
            hitPos = hits[0].point;
            this.spawnSparkBurst(hitPos.x, hitPos.y, hitPos.z, 3, false);
          }
        }
        if (!hitPos) {
          hitPos = _v1.clone().addScaledVector(_v2, Math.min(48, def.range));
        }
      }

      this.spawnTracer(_v1, hitPos, def.tracerColor);
    }

    // Crime system: gunfire raises heat naturally based on witnesses/police LOS
    const policeSee = this.doesPoliceSeePlayer();
    const witness = this.isWitnessNearby(30);
    registerCrime(this.wanted, 'gunshot_public', this.elapsedSec, this.px, this.pz, policeSee, witness);

    // Scare nearby civilians
    for (const npc of this.npcs) {
      if (!npc.alive || npc.isPolice) continue;
      const d = Math.hypot(npc.x - this.px, npc.z - this.pz);
      if (d < 28) {
        npc.fleeTimer = 5.5;
        const len = Math.max(0.1, d);
        npc.fleeDirX = (npc.x - this.px) / len;
        npc.fleeDirZ = (npc.z - this.pz) / len;
      }
    }

    if (state.ammoInMag === 0) {
      this.triggerReload();
    }
    this.pushHud(true);
  }

  private damageNpc(npc: NpcEntity, dmg: number, srcX: number, srcZ: number, byCar: boolean): void {
    npc.hp -= dmg;
    if (npc.hp <= 0) {
      npc.alive = false;
      npc.root.visible = false;
      npc.respawnTimer = 18;
      this.kills++;
      this.score += npc.isPolice ? 350 : 120;
      const crime = npc.isPolice ? 'attack_police' : byCar ? 'hit_and_run' : 'assault_npc';
      const policeSee = this.doesPoliceSeePlayer();
      const witness = this.isWitnessNearby(34);
      registerCrime(this.wanted, crime, this.elapsedSec, this.px, this.pz, policeSee, witness);
      this.showStatus(npc.isPolice ? 'Officer Down' : 'Civilian Down');
      this.pushHud(true);
    } else if (!npc.isPolice) {
      npc.fleeTimer = 6.5;
      const len = Math.max(0.1, Math.hypot(npc.x - srcX, npc.z - srcZ));
      npc.fleeDirX = (npc.x - srcX) / len;
      npc.fleeDirZ = (npc.z - srcZ) / len;
    } else {
      registerCrime(this.wanted, 'attack_police', this.elapsedSec, this.px, this.pz, true, true);
    }
  }

  private updateTrafficAndPatrols(dt: number): void {
    for (const v of this.vehicles) {
      if (v === this.activeVehicle) continue;

      if (v.isPolice && this.wanted.stars >= 1 && this.phase === 'playing') {
        // Active Police Cruiser Pursuit!
        const targetX = this.wanted.alert === 'pursuing' ? this.px : this.wanted.lastKnownX;
        const targetZ = this.wanted.alert === 'pursuing' ? this.pz : this.wanted.lastKnownZ;
        const dx = targetX - v.x;
        const dz = targetZ - v.z;
        const dist = Math.hypot(dx, dz);

        if (dist > 8.5) {
          const desired = Math.atan2(dx, dz);
          const diff = Math.atan2(Math.sin(desired - v.heading), Math.cos(desired - v.heading));
          v.heading += THREE.MathUtils.clamp(diff, -2.1 * dt, 2.1 * dt);
          const targetSpd = Math.min(v.spec.maxSpeed * 0.78, 12 + this.wanted.stars * 2.2);
          v.speed = THREE.MathUtils.damp(v.speed, targetSpd, 4, dt);
          const nx = v.x + Math.sin(v.heading) * v.speed * dt;
          const nz = v.z + Math.cos(v.heading) * v.speed * dt;
          if (this.city) {
            const col = resolveCircleAgainstWorld(nx, nz, 1.8, this.city.colliders);
            if (col.collided) {
              // Steer around buildings instead of driving through walls
              v.heading += 1.45 * dt;
              v.speed *= 0.6;
            }
            v.x = col.x;
            v.z = col.z;
          }
        } else {
          v.speed = THREE.MathUtils.damp(v.speed, 0, 5, dt);
          // Police officer fires warning/pursuit shots if player is pursuing high stars
          v.policeCooldown -= dt;
          if (v.policeCooldown <= 0 && this.wanted.alert === 'pursuing' && dist < 24) {
            v.policeCooldown = Math.max(0.7, 2.1 - this.wanted.stars * 0.2);
            this.damagePlayer(4 + this.wanted.stars * 1.4);
          }
        }
        v.wheelSpin += v.speed * dt * 2.2;
        for (const w of v.frontWheels) w.rotation.x = v.wheelSpin;
        for (const w of v.rearWheels) w.rotation.x = v.wheelSpin;
        v.root.position.set(v.x, this.getGroundY(v.x, v.z), v.z);
        v.root.rotation.y = v.heading;
        continue;
      }

      if (!v.isTraffic) continue;

      // Respect central intersection traffic signal
      let stop = false;
      if (v.trafficAxis === 'z' && !this.nsGreen && Math.abs(v.z - (-11 * v.trafficDir)) < 4) stop = true;
      if (v.trafficAxis === 'x' && this.nsGreen && Math.abs(v.x - (-11 * v.trafficDir)) < 4) stop = true;

      const targetSpd = stop ? 0 : 7.8;
      v.speed = THREE.MathUtils.damp(v.speed, targetSpd, 4, dt);

      if (v.trafficAxis === 'z') {
        v.z += v.trafficDir * v.speed * dt;
        v.heading = v.trafficDir > 0 ? 0 : Math.PI;
        if (Math.abs(v.z) > 66 && Math.random() < 0.04) {
          // Turn onto outer ring boulevard naturally!
          v.trafficAxis = 'x';
          v.trafficDir = v.z > 0 ? -1 : 1;
          v.z = v.z > 0 ? 62.2 : -62.2;
        }
        if (Math.abs(v.z) > 92) v.z = -92 * v.trafficDir;
      } else {
        v.x += v.trafficDir * v.speed * dt;
        v.heading = v.trafficDir > 0 ? Math.PI * 0.5 : -Math.PI * 0.5;
        if (Math.abs(v.x) > 66 && Math.random() < 0.04) {
          v.trafficAxis = 'z';
          v.trafficDir = v.x > 0 ? 1 : -1;
          v.x = v.x > 0 ? 62.2 : -62.2;
        }
        if (Math.abs(v.x) > 92) v.x = -92 * v.trafficDir;
      }

      v.wheelSpin += v.speed * dt * 2.2;
      for (const w of v.frontWheels) w.rotation.x = v.wheelSpin;
      for (const w of v.rearWheels) w.rotation.x = v.wheelSpin;
      v.root.position.set(v.x, 0.02, v.z);
      v.root.rotation.y = v.heading;
    }
  }

  private updateNpcs(dt: number): void {
    for (const npc of this.npcs) {
      if (!npc.alive) {
        npc.respawnTimer -= dt;
        if (npc.respawnTimer <= 0) {
          npc.alive = true;
          npc.hp = npc.isPolice ? 80 : 45;
          npc.root.visible = true;
        }
        continue;
      }

      let moveX = 0;
      let moveZ = 0;
      let spd = 1.8;

      if (npc.isPolice && this.wanted.stars >= 1) {
        // Officers pursue live coordinates only during active LOS pursuit, otherwise search last known location!
        const targetX = this.wanted.alert === 'pursuing' ? this.px : this.wanted.lastKnownX;
        const targetZ = this.wanted.alert === 'pursuing' ? this.pz : this.wanted.lastKnownZ;
        const dx = targetX - npc.x;
        const dz = targetZ - npc.z;
        const dist = Math.hypot(dx, dz);
        const liveDist = Math.hypot(this.px - npc.x, this.pz - npc.z);
        if (dist > 6 && dist < 56) {
          moveX = dx / dist;
          moveZ = dz / dist;
          spd = this.wanted.alert === 'pursuing' ? 4.6 : 3.2;
        } else if (liveDist <= 22 && this.wanted.alert === 'pursuing') {
          npc.shootCooldown -= dt;
          if (npc.shootCooldown <= 0) {
            npc.shootCooldown = 1.4;
            this.damagePlayer(5);
          }
        }
      } else if (npc.fleeTimer > 0) {
        npc.fleeTimer -= dt;
        moveX = npc.fleeDirX;
        moveZ = npc.fleeDirZ;
        spd = 5.4;
      } else {
        const dx = npc.walkTargetX - npc.x;
        const dz = npc.walkTargetZ - npc.z;
        const d = Math.hypot(dx, dz);
        if (d < 1.2) {
          npc.walkTargetX = (Math.random() - 0.5) * 80;
          npc.walkTargetZ = (Math.random() - 0.5) * 80;
        } else {
          moveX = dx / d;
          moveZ = dz / d;
        }
      }

      if (Math.hypot(moveX, moveZ) > 0.05) {
        npc.x += moveX * spd * dt;
        npc.z += moveZ * spd * dt;
        npc.heading = Math.atan2(moveX, moveZ);
        if (this.city) {
          const col = resolveCircleAgainstWorld(npc.x, npc.z, 0.55, this.city.colliders);
          if (col.collided) {
            npc.walkTargetX = (Math.random() - 0.5) * 70;
            npc.walkTargetZ = (Math.random() - 0.5) * 70;
          }
          npc.x = col.x;
          npc.z = col.z;
        }
        const clipName = spd > 4 ? 'Run' : 'Walk';
        if (npc.activeClip !== clipName && npc.actions[clipName]) {
          npc.actions[npc.activeClip]?.fadeOut(0.2);
          npc.actions[clipName].reset().fadeIn(0.2).play();
          npc.activeClip = clipName;
        }
      } else if (npc.activeClip !== 'Idle' && npc.actions['Idle']) {
        npc.actions[npc.activeClip]?.fadeOut(0.2);
        npc.actions['Idle'].reset().fadeIn(0.2).play();
        npc.activeClip = 'Idle';
      }

      npc.root.position.set(npc.x, 0.22, npc.z);
      npc.root.rotation.y = npc.heading;
      npc.mixer?.update(dt);
    }
  }

  private damagePlayer(amount: number): void {
    if (this.phase !== 'playing') return;
    this.pHp = Math.max(0, this.pHp - amount);
    this.damageFlash = 0.85;
    this.cameraShakeTrauma = Math.min(0.8, this.cameraShakeTrauma + 0.3);
    if (this.pHp <= 0) {
      this.setPhase('gameover');
    }
  }

  private doesPoliceSeePlayer(): boolean {
    if (!this.city) return false;
    for (const v of this.vehicles) {
      if (!v.isPolice || v === this.activeVehicle) continue;
      if (Math.hypot(v.x - this.px, v.z - this.pz) < 44) {
        if (hasLineOfSight(v.x, v.z, this.px, this.pz, this.city.colliders)) return true;
      }
    }
    for (const n of this.npcs) {
      if (!n.alive || !n.isPolice) continue;
      if (Math.hypot(n.x - this.px, n.z - this.pz) < 34) {
        if (hasLineOfSight(n.x, n.z, this.px, this.pz, this.city.colliders)) return true;
      }
    }
    return false;
  }

  private isWitnessNearby(range: number): boolean {
    for (const n of this.npcs) {
      if (!n.alive) continue;
      if (Math.hypot(n.x - this.px, n.z - this.pz) < range) return true;
    }
    return false;
  }

  private updatePoliceLightsAndWanted(dt: number): void {
    const policeLOS = this.doesPoliceSeePlayer();
    const escaped = stepWantedState(this.wanted, dt, policeLOS, this.px, this.pz);
    if (escaped) {
      this.evasions++;
      this.score += 200;
      this.showStatus('Wanted Evaded');
      this.pushHud(true);
    }

    const flash = Math.sin(this.elapsedSec * 14) > 0;
    const activeLight = this.wanted.stars > 0;
    for (const v of this.vehicles) {
      if (!v.isPolice || !v.policeRedMat || !v.policeBlueMat) continue;
      if (activeLight) {
        v.policeRedMat.color.setHex(flash ? 0xff2b2b : 0x3b0c0c);
        v.policeBlueMat.color.setHex(!flash ? 0x2b7bff : 0x0c1a3b);
      } else {
        v.policeRedMat.color.setHex(0x6e1414);
        v.policeBlueMat.color.setHex(0x142c6e);
      }
    }
  }

  private updateThirdPersonCamera(dt: number): void {
    const dist = this.activeVehicle ? this.camDist + 2.4 : this.rightMouseDown || this.touch.aim ? 3.8 : this.camDist;
    const targetY = this.activeVehicle ? 1.75 : 1.62;
    const shoulder = !this.activeVehicle && (this.rightMouseDown || this.touch.aim) ? 0.65 : 0;

    _v1.set(
      this.px + Math.cos(this.camYaw) * shoulder,
      this.py + targetY,
      this.pz - Math.sin(this.camYaw) * shoulder,
    );

    const desiredOffset = _v2.set(
      Math.sin(this.camYaw) * Math.cos(this.camPitch) * dist,
      Math.sin(this.camPitch) * dist + 1.0,
      Math.cos(this.camYaw) * Math.cos(this.camPitch) * dist,
    );
    const desiredPos = _v3.copy(_v1).add(desiredOffset);

    // Zero-alloc wall-aware camera pull-in raycast so camera NEVER clips behind buildings
    if (this.city) {
      const dirNorm = _v4.copy(desiredOffset).normalize();
      _raycaster.set(_v1, dirNorm);
      _raycaster.far = desiredOffset.length();
      const hits = _raycaster.intersectObjects(this.city.raycastMeshes, false);
      if (hits.length > 0 && hits[0].distance > 1.2) {
        desiredPos.copy(_v1).addScaledVector(dirNorm, hits[0].distance - 0.55);
      }
    }
    desiredPos.y = Math.max(0.85, desiredPos.y);

    const dampK = 1 - Math.exp(-10 * dt);
    this.camCurrentPos.lerp(desiredPos, dampK);
    this.camCurrentLook.lerp(_v1, 1 - Math.exp(-14 * dt));

    // Trauma shake on impacts / gunfire
    const shake = this.cameraShakeTrauma * this.cameraShakeTrauma * 0.25;
    this.camera.position.set(
      this.camCurrentPos.x + (Math.random() - 0.5) * shake,
      this.camCurrentPos.y + (Math.random() - 0.5) * shake,
      this.camCurrentPos.z + (Math.random() - 0.5) * shake,
    );
    this.camera.lookAt(this.camCurrentLook);

    // Subtle FOV speed kick while driving fast + true 22deg Sniper Scope zoom!
    const targetFov = this.activeVehicle
      ? 60 + (Math.abs(this.activeVehicle.speed) / this.activeVehicle.spec.maxSpeed) * 14
      : this.isSniperScoped()
        ? 22
        : this.rightMouseDown || this.touch.aim
          ? 46
          : 60;
    this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, this.isSniperScoped() ? 14 : 7, dt);
    this.camera.updateProjectionMatrix();
  }

  private isSniperScoped(): boolean {
    return (
      !this.activeVehicle &&
      WEAPON_ORDER[this.weaponIdx] === 'sniper' &&
      (this.rightMouseDown || this.touch.aim)
    );
  }

  private damageBarrel(barrel: FuelBarrel, dmg: number): void {
    barrel.hp -= dmg;
    if (barrel.hp <= 0 && barrel.alive) {
      barrel.alive = false;
      barrel.mesh.visible = false;
      barrel.respawnTimer = 28;
      this.audio.playExplosion();
      this.blastLight.position.set(barrel.x, 1.8, barrel.z);
      this.blastLight.intensity = 28;
      this.cameraShakeTrauma = Math.min(1, this.cameraShakeTrauma + 0.72);
      this.spawnSparkBurst(barrel.x, 1.1, barrel.z, 18, false);
      this.spawnSparkBurst(barrel.x, 1.6, barrel.z, 12, true);
      this.score += 180;
      for (const npc of this.npcs) {
        if (npc.alive && Math.hypot(npc.x - barrel.x, npc.z - barrel.z) < 9) {
          this.damageNpc(npc, 120, barrel.x, barrel.z, false);
        }
      }
      registerCrime(this.wanted, 'vehicle_explosion', this.elapsedSec, barrel.x, barrel.z, true, true);
      this.showStatus('Explosion!');
    }
  }

  private updatePhase2PickupsAndBarrels(dt: number): void {
    if (!this.phase2) return;
    for (const m of this.phase2.doorMarkers) {
      m.scale.setScalar(0.95 + Math.sin(this.elapsedSec * 4) * 0.08);
    }
    for (const p of this.phase2.pickups) {
      if (!p.active) {
        p.respawnTimer -= dt;
        if (p.respawnTimer <= 0) {
          p.active = true;
          p.mesh.visible = true;
        }
        continue;
      }
      p.mesh.rotation.y += dt * 1.9;
      p.mesh.position.y = p.y + Math.sin(this.elapsedSec * 3.2 + p.x) * 0.14;
      if (Math.hypot(this.px - p.x, this.pz - p.z) < 2.2) {
        p.active = false;
        p.mesh.visible = false;
        p.respawnTimer = 24;
        this.audio.playPickup();
        if (p.kind === 'cash') {
          this.score += p.value;
          this.showStatus(`+$${p.value} Cash Picked Up`);
        } else if (p.kind === 'medkit') {
          this.pHp = this.pMaxHp;
          this.showStatus('Health Restored!');
        } else {
          for (const w of this.weapons) {
            const def = WEAPON_CATALOG[w.id];
            if (def.maxReserve > 0) w.reserveAmmo = def.maxReserve;
          }
          this.showStatus('All Ammo Refilled!');
        }
        this.pushHud(true);
      }
    }
    for (const b of this.phase2.barrels) {
      if (!b.alive) {
        b.respawnTimer -= dt;
        if (b.respawnTimer <= 0) {
          b.alive = true;
          b.hp = 30;
          b.mesh.visible = true;
        }
      }
    }
  }

  private spawnTracer(from: THREE.Vector3, to: THREE.Vector3, color: number): void {
    const geo = new THREE.BufferGeometry().setFromPoints([from.clone(), to.clone()]);
    const mat = new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.9 });
    const line = new THREE.Line(geo, mat);
    this.scene.add(line);
    this.tracers.push({ line, life: 0.08 });
  }

  private spawnSparkBurst(x: number, y: number, z: number, count: number, red: boolean): void {
    let spawned = 0;
    for (const s of this.sparks) {
      if (s.life > 0) continue;
      s.mesh.visible = true;
      s.mesh.material = red ? this.sparkMatRed : this.sparkMatYellow;
      s.mesh.position.set(x, y, z);
      s.vx = (Math.random() - 0.5) * 6.5;
      s.vy = 1.5 + Math.random() * 4.5;
      s.vz = (Math.random() - 0.5) * 6.5;
      s.life = 0.25 + Math.random() * 0.2;
      spawned++;
      if (spawned >= count) break;
    }
  }

  private updateEffects(dt: number): void {
    if (this.muzzleLight.intensity > 0) {
      this.muzzleLight.intensity = Math.max(0, this.muzzleLight.intensity - dt * 95);
    }
    if (this.blastLight.intensity > 0) {
      this.blastLight.intensity = Math.max(0, this.blastLight.intensity - dt * 52);
    }
    for (let i = this.tracers.length - 1; i >= 0; i--) {
      const t = this.tracers[i];
      t.life -= dt;
      if (t.life <= 0) {
        this.scene.remove(t.line);
        t.line.geometry.dispose();
        (t.line.material as THREE.Material).dispose();
        this.tracers.splice(i, 1);
      }
    }
    for (const s of this.sparks) {
      if (s.life <= 0) continue;
      s.life -= dt;
      s.vy -= 14 * dt;
      s.mesh.position.x += s.vx * dt;
      s.mesh.position.y += s.vy * dt;
      s.mesh.position.z += s.vz * dt;
      if (s.life <= 0) s.mesh.visible = false;
    }
  }

  private pushHud(force: boolean): void {
    const now = performance.now();
    if (!force && now - this.lastHudMs < 85) return;
    this.lastHudMs = now;

    const wState = this.weapons[this.weaponIdx];
    const wDef = WEAPON_CATALOG[wState.id];
    const tf = formatTimeHours(this.timeHours);

    const minimapEntities: MinimapEntity[] = [];
    for (const v of this.vehicles) {
      if (v === this.activeVehicle) continue;
      minimapEntities.push({
        x: v.x,
        z: v.z,
        heading: v.heading,
        kind: v.isPolice ? 'police' : 'vehicle',
        alert: v.isPolice && this.wanted.stars > 0,
      });
    }
    for (const n of this.npcs) {
      if (!n.alive) continue;
      minimapEntities.push({
        x: n.x,
        z: n.z,
        kind: n.isPolice ? 'police' : 'npc',
        alert: n.isPolice && this.wanted.stars > 0,
      });
    }
    const mission = getMissionHud(this.missionState, this.px, this.pz);
    minimapEntities.push({ x: mission.targetX, z: mission.targetZ, kind: 'objective' });

    this.onHud({
      phase: this.phase,
      loadProgress: this.loadProgress,
      loadLabel: this.loadLabel,
      hp: Math.round(this.pHp),
      maxHp: this.pMaxHp,
      stamina: Math.round(this.pStamina),
      score: this.score,
      speedKmh: this.activeVehicle ? Math.round(Math.abs(this.activeVehicle.speed) * 4.2) : 0,
      inVehicle: Boolean(this.activeVehicle),
      vehicleName: this.activeVehicle?.spec.name ?? null,
      interactPrompt: this.nearestDoorPrompt
        ? this.nearestDoorPrompt
        : !this.activeVehicle && this.nearestVehicle
          ? `Enter ${this.nearestVehicle.spec.name}`
          : this.activeVehicle
            ? 'Exit Vehicle'
            : null,
      wantedStars: this.wanted.stars,
      wantedAlert: this.wanted.alert,
      wantedLabel: this.wanted.lastCrimeLabel,
      weaponId: wDef.id,
      weaponName: wDef.name,
      ammoInMag: wState.ammoInMag,
      reserveAmmo: wState.reserveAmmo,
      magSize: wDef.magSize,
      reloading: this.reloadTimer > 0,
      aiming: this.rightMouseDown || this.touch.aim,
      hitMarkerAlpha: this.hitMarkerAlpha,
      dayTimeLabel: `${tf.label} · ${tf.hhmm}`,
      timeHours: this.timeHours,
      weather: this.settings.weather,
      mission,
      playerX: this.px,
      playerZ: this.pz,
      playerHeading: this.pHeading,
      minimapEntities,
      weapons: this.weapons.map((w) => ({ ...w })),
      kills: this.kills,
      evasions: this.evasions,
      muted: this.settings.muted,
      damageFlash: this.damageFlash,
      statusMessage: this.statusMessage,
      activeInterior: this.activeInterior,
      interiorPrompt: this.nearestDoorPrompt,
      sniperScoped: this.isSniperScoped(),
      gyroEnabled: this.settings.gyroEnabled,
      gyroSteer: this.settings.gyroSteer,
      gyroSupported: this.gyro.isSupported(),
    });
  }

  public dispose(): void {
    this.disposed = true;
    this.gyro.disable();
    cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);
    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleBlur);
    document.removeEventListener('visibilitychange', this.handleVisibilityChange);
    window.removeEventListener('pointermove', this.handlePointerMove);
    window.removeEventListener('pointerup', this.handlePointerUp);
    this.renderer.domElement.removeEventListener('pointerdown', this.handlePointerDown);
    this.renderer.domElement.removeEventListener('wheel', this.handleWheel);
    this.renderer.domElement.removeEventListener('contextmenu', this.handleContext);
    this.audio.dispose();
    this.composer?.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode) {
      this.renderer.domElement.parentNode.removeChild(this.renderer.domElement);
    }
  }
}

export { CITY_HALF_SIZE };
export type { GraphicsQuality };
