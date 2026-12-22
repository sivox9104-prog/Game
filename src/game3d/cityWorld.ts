import * as THREE from 'three';
import {
  addGroundAo,
  ArchTexturePack,
  buildFuelStation,
  buildKeysStorefront,
  buildMarinaAndBeach,
  buildMiamiCondoTower,
  buildPalmTree,
  buildParkingDeck,
  buildPoliceHQ,
  buildSaggingWire,
  buildTropicalShrub,
  buildUtilityPole,
  createArchTexturePack,
} from './architecture';
import { cloneStaticModel, LoadedAssets } from './assetRegistry';
import { CITY_HALF_SIZE } from './rules';
import { AABBCollider } from './types';

export interface TrafficSignalGroup {
  nsLights: THREE.MeshBasicMaterial[];
  ewLights: THREE.MeshBasicMaterial[];
}

export interface BuiltCityWorld {
  group: THREE.Group;
  colliders: AABBCollider[];
  raycastMeshes: THREE.Object3D[];
  streetLampBulbs: THREE.MeshBasicMaterial[];
  streetLights: THREE.PointLight[];
  trafficSignals: TrafficSignalGroup;
  windowGlowMaterials: THREE.MeshStandardMaterial[];
  palmFrondGroups: THREE.Object3D[];
  asphaltMaterial: THREE.MeshPhysicalMaterial;
  wetPuddleMats: THREE.MeshStandardMaterial[];
  craneJib: THREE.Object3D | null;
  roadLanes: {
    xRoads: number[];
    zRoads: number[];
  };
  objectivePos: THREE.Vector3;
}

function registerBuilding(
  obj: THREE.Object3D,
  parent: THREE.Group,
  x: number,
  z: number,
  rotY: number,
  yOffset: number,
  id: string,
  colliders: AABBCollider[],
  raycastMeshes: THREE.Object3D[],
  pad = 0.25,
): void {
  obj.position.set(x, yOffset, z);
  obj.rotation.y = rotY;
  obj.updateMatrixWorld(true);
  obj.traverse((child) => {
    if ((child as THREE.Mesh).isMesh) {
      const m = child as THREE.Mesh;
      m.castShadow = true;
      m.receiveShadow = true;
      raycastMeshes.push(m);
    }
  });
  parent.add(obj);

  const box = new THREE.Box3().setFromObject(obj);
  colliders.push({
    id,
    minX: box.min.x + pad,
    maxX: box.max.x - pad,
    minZ: box.min.z + pad,
    maxZ: box.max.z - pad,
    height: box.max.y,
    kind: 'building',
  });
}

function makeDoubleYellowTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, 512, 512);
  ctx.fillStyle = '#d9ac43';
  ctx.fillRect(240, 0, 9, 512);
  ctx.fillRect(263, 0, 9, 512);
  // Subtle weathered white shoulder edge stripes
  ctx.fillStyle = 'rgba(235, 234, 228, 0.72)';
  ctx.fillRect(18, 0, 10, 512);
  ctx.fillRect(484, 0, 10, 512);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function makeCrosswalkTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, 512, 256);
  ctx.fillStyle = 'rgba(238, 236, 228, 0.88)';
  for (let x = 22; x < 490; x += 56) {
    ctx.fillRect(x, 28, 32, 200);
  }
  // White stop bar
  ctx.fillRect(12, 238, 488, 14);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeFallbackConcreteTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#bdb8ae';
  ctx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 650; i++) {
    const shade = 172 + Math.floor(Math.random() * 28);
    ctx.fillStyle = `rgb(${shade},${shade - 2},${shade - 7})`;
    ctx.fillRect(Math.random() * 512, Math.random() * 512, 10 + Math.random() * 14, 10 + Math.random() * 14);
  }
  ctx.strokeStyle = 'rgba(92,86,78,0.28)';
  ctx.lineWidth = 2;
  for (let p = 0; p <= 512; p += 128) {
    ctx.beginPath();
    ctx.moveTo(p, 0);
    ctx.lineTo(p, 512);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, p);
    ctx.lineTo(512, p);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(6, 6);
  return tex;
}

function cloneRepeat(t: THREE.Texture | undefined, rx: number, ry: number): THREE.Texture | undefined {
  if (!t) return undefined;
  const c = t.clone();
  c.repeat.set(rx, ry);
  c.wrapS = THREE.RepeatWrapping;
  c.wrapT = THREE.RepeatWrapping;
  c.needsUpdate = true;
  return c;
}

/**
 * Builds a realistic fountain plaza centerpiece with stone basin,
 * sparkling turquoise water disc, and tiered bronze spout.
 */
function buildRealisticFountain(pack: ArchTexturePack): THREE.Group {
  const g = new THREE.Group();
  const stoneMat = new THREE.MeshStandardMaterial({
    color: 0xd8d3ca,
    roughness: 0.8,
    metalness: 0.05,
  });
  const waterMat = new THREE.MeshPhysicalMaterial({
    color: 0x1e8fa0,
    roughness: 0.08,
    metalness: 0.25,
    clearcoat: 1.0,
    transparent: true,
    opacity: 0.88,
  });
  const bronzeMat = new THREE.MeshStandardMaterial({ color: 0x5c4a38, roughness: 0.35, metalness: 0.72 });

  const rim = new THREE.Mesh(new THREE.CylinderGeometry(4.4, 4.7, 0.9, 24), stoneMat);
  rim.position.y = 0.45;
  rim.castShadow = true;
  rim.receiveShadow = true;
  const water = new THREE.Mesh(new THREE.CylinderGeometry(3.85, 3.85, 0.78, 24), waterMat);
  water.position.y = 0.44;
  const col = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.65, 2.3, 14), stoneMat);
  col.position.y = 1.45;
  const bowl = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 0.65, 0.42, 16), bronzeMat);
  bowl.position.y = 2.4;
  const topJet = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.26, 0.9, 10), bronzeMat);
  topJet.position.y = 2.9;

  g.add(rim, water, col, bowl, topJet);
  addGroundAo(pack, g, 0, 0, 0, 11.2, 11.2, 0.42);
  return g;
}

/**
 * Constructs the upgraded, photorealistic Bayside coastal Miami / Florida Keys
 * district using scanned Poly Haven CC0 PBR materials, custom GLSL ocean/sky
 * integration, realistic architectural facades, swaying palms, marina & yachts.
 */
export function buildCityWorld(
  assets: LoadedAssets,
  isSoftwareGl: boolean,
): BuiltCityWorld {
  const group = new THREE.Group();
  const colliders: AABBCollider[] = [];
  const raycastMeshes: THREE.Object3D[] = [];
  const streetLampBulbs: THREE.MeshBasicMaterial[] = [];
  const streetLights: THREE.PointLight[] = [];
  const nsLights: THREE.MeshBasicMaterial[] = [];
  const ewLights: THREE.MeshBasicMaterial[] = [];

  const pack = createArchTexturePack(assets);

  // Concrete coastal seawall island slab (extends cleanly to beach promenade)
  const landMat = new THREE.MeshStandardMaterial({
    color: 0x99958c,
    roughness: 0.9,
    metalness: 0.04,
  });
  const landMesh = new THREE.Mesh(
    new THREE.BoxGeometry(CITY_HALF_SIZE * 2 + 22, 1.9, CITY_HALF_SIZE * 2 + 12),
    landMat,
  );
  landMesh.position.set(0, -0.95, 5);
  landMesh.receiveShadow = true;
  group.add(landMesh);

  // Real Poly Haven CC0 Asphalt PBR material for the road network
  const asphaltDiff = assets.textures.get('tex_asphalt_diff');
  const asphaltNor = assets.textures.get('tex_asphalt_nor');
  const asphaltRough = assets.textures.get('tex_asphalt_rough');

  const asphaltMatOpts: THREE.MeshPhysicalMaterialParameters = {
    color: asphaltDiff ? 0x6b6f75 : 0x35383e,
    roughness: asphaltRough ? 0.88 : 0.82,
    metalness: 0.08,
    clearcoat: 0,
    clearcoatRoughness: 0.14,
  };
  const aMap = cloneRepeat(asphaltDiff, 14, 14);
  const aNor = isSoftwareGl ? undefined : cloneRepeat(asphaltNor, 14, 14);
  const aRough = cloneRepeat(asphaltRough, 14, 14);
  if (aMap) asphaltMatOpts.map = aMap;
  if (aNor) asphaltMatOpts.normalMap = aNor;
  if (aRough) asphaltMatOpts.roughnessMap = aRough;
  const mainAsphaltMat = new THREE.MeshPhysicalMaterial(asphaltMatOpts);

  const roadBase = new THREE.Mesh(
    new THREE.PlaneGeometry(CITY_HALF_SIZE * 2 + 2, CITY_HALF_SIZE * 2 + 2),
    mainAsphaltMat,
  );
  roadBase.rotation.x = -Math.PI * 0.5;
  roadBase.position.y = 0.01;
  roadBase.receiveShadow = true;
  raycastMeshes.push(roadBase);
  group.add(roadBase);

  // Specular wet-road puddles scattered along Bayside Avenue & intersections
  const wetPuddleMats: THREE.MeshStandardMaterial[] = [];
  const puddleSpots: Array<[number, number, number, number, number]> = [
    [0, 10, 4.4, 2.8, 0.2],
    [-3.2, 2.4, 3.6, 2.4, -0.4],
    [3.8, -4.5, 4.8, 2.9, 0.5],
    [0, -22, 5.2, 3.1, -0.25],
    [-2.8, -36, 4.1, 2.5, 0.35],
    [2.6, -52, 4.5, 2.8, -0.1],
    [0, -64, 5.6, 3.6, 0.15],
    [-18, 0, 4.2, 2.6, 0.45],
    [19, 2.2, 4.6, 2.9, -0.35],
    [64, -18, 4.2, 2.7, 0.12],
    [-64, -22, 4.0, 2.4, -0.22],
  ];
  for (const [px, pz, pw, pd, rot] of puddleSpots) {
    const pm = new THREE.MeshStandardMaterial({
      color: 0x3b4e5c,
      roughness: 0.04,
      metalness: 0.9,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
    });
    pm.visible = false;
    wetPuddleMats.push(pm);
    const disc = new THREE.Mesh(new THREE.CircleGeometry(1, 20), pm);
    disc.rotation.x = -Math.PI * 0.5;
    disc.rotation.z = rot;
    disc.scale.set(pw, pd, 1);
    disc.position.set(px, 0.042, pz);
    group.add(disc);
  }

  // Road lane centers: x = -66, 0, 66 and z = -66, 0, 66
  const xRoads = [-66, 0, 66];
  const zRoads = [-66, 0, 66];
  const lineTex = makeDoubleYellowTexture();
  const lineMat = new THREE.MeshBasicMaterial({
    map: lineTex,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });

  for (const rx of xRoads) {
    for (let z = -88; z <= 88; z += 16) {
      if (Math.abs(z) < 8 || Math.abs(Math.abs(z) - 66) < 8) continue;
      const strip = new THREE.Mesh(new THREE.PlaneGeometry(15.2, 15.8), lineMat);
      strip.rotation.x = -Math.PI * 0.5;
      strip.position.set(rx, 0.03, z);
      group.add(strip);
    }
  }
  for (const rz of zRoads) {
    for (let x = -88; x <= 88; x += 16) {
      if (Math.abs(x) < 8 || Math.abs(Math.abs(x) - 66) < 8) continue;
      const strip = new THREE.Mesh(new THREE.PlaneGeometry(15.2, 15.8), lineMat);
      strip.rotation.x = -Math.PI * 0.5;
      strip.rotation.z = Math.PI * 0.5;
      strip.position.set(x, 0.03, rz);
      group.add(strip);
    }
  }

  // Crisp crosswalks + stop bars at every intersection
  const crossTex = makeCrosswalkTexture();
  const crossMat = new THREE.MeshBasicMaterial({
    map: crossTex,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
  });
  const addIntersectionCrosswalks = (ix: number, iz: number) => {
    const offsets: Array<[number, number, number]> = [
      [0, -9.8, 0],
      [0, 9.8, Math.PI],
      [-9.8, 0, Math.PI * 0.5],
      [9.8, 0, -Math.PI * 0.5],
    ];
    for (const [dx, dz, rot] of offsets) {
      const cw = new THREE.Mesh(new THREE.PlaneGeometry(13.6, 3.8), crossMat);
      cw.rotation.x = -Math.PI * 0.5;
      cw.rotation.z = rot;
      cw.position.set(ix + dx, 0.035, iz + dz);
      group.add(cw);
    }
  };
  for (const ix of xRoads) {
    for (const iz of zRoads) {
      addIntersectionCrosswalks(ix, iz);
    }
  }

  // Real Poly Haven CC0 concrete sidewalks + beveled curbstone!
  const concDiff = cloneRepeat(assets.textures.get('tex_concrete_diff'), 5, 5);
  const concRough = cloneRepeat(assets.textures.get('tex_concrete_rough'), 5, 5);
  const sidewalkOpts: THREE.MeshStandardMaterialParameters = {
    color: concDiff ? 0xccc7be : 0xffffff,
    map: concDiff ?? makeFallbackConcreteTexture(),
    roughness: 0.88,
    metalness: 0.03,
  };
  if (concRough) sidewalkOpts.roughnessMap = concRough;
  const sidewalkMat = new THREE.MeshStandardMaterial(sidewalkOpts);
  const curbMat = new THREE.MeshStandardMaterial({ color: 0x8d8880, roughness: 0.9, metalness: 0.04 });

  // Lush coastal tropical grass material for park courtyards & waterfront verges
  const grassDiff = cloneRepeat(assets.textures.get('tex_grass_diff'), 4, 4);
  const grassMat = new THREE.MeshStandardMaterial({
    color: grassDiff ? 0xc2d1b2 : 0x456e3a,
    map: grassDiff ?? undefined,
    roughness: 0.95,
    metalness: 0.01,
  });

  const blockSize = 48;
  const blocks: Array<[number, number]> = [
    [-33, -33],
    [33, -33],
    [-33, 33],
    [33, 33],
  ];
  for (const [bx, bz] of blocks) {
    const pad = new THREE.Mesh(new THREE.BoxGeometry(blockSize, 0.22, blockSize), sidewalkMat);
    pad.position.set(bx, 0.11, bz);
    pad.receiveShadow = true;
    raycastMeshes.push(pad);
    group.add(pad);

    const curb = new THREE.Mesh(new THREE.BoxGeometry(blockSize + 0.55, 0.16, blockSize + 0.55), curbMat);
    curb.position.set(bx, 0.08, bz);
    curb.receiveShadow = true;
    group.add(curb);
  }

  // Lush grassy lawn verge on SW park block & NE strip corners (photo #3 vibe!)
  const swLawn = new THREE.Mesh(new THREE.PlaneGeometry(34, 34), grassMat);
  swLawn.rotation.x = -Math.PI * 0.5;
  swLawn.position.set(-30, 0.235, 29);
  swLawn.receiveShadow = true;
  group.add(swLawn);

  const nwLawn = new THREE.Mesh(new THREE.PlaneGeometry(14, 18), grassMat);
  nwLawn.rotation.x = -Math.PI * 0.5;
  nwLawn.position.set(-48, 0.235, -21);
  nwLawn.receiveShadow = true;
  group.add(nwLawn);

  // Waterfront Steel Highway Guardrails flanking the North beach promenade (photo #3!)
  const railMetal = new THREE.MeshStandardMaterial({ color: 0xaab0b8, roughness: 0.42, metalness: 0.72 });
  const postMetal = new THREE.MeshStandardMaterial({ color: 0x5c626a, roughness: 0.55, metalness: 0.65 });
  const buildGuardrail = (x0: number, x1: number, z: number) => {
    const len = Math.abs(x1 - x0);
    const midX = (x0 + x1) * 0.5;
    const beam = new THREE.Mesh(new THREE.BoxGeometry(len, 0.34, 0.14), railMetal);
    beam.position.set(midX, 0.72, z);
    beam.castShadow = true;
    group.add(beam);
    for (let px = x0; px <= x1; px += 4.5) {
      const p = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.9, 0.14), postMetal);
      p.position.set(px, 0.45, z);
      group.add(p);
    }
  };
  buildGuardrail(-96, -8, -96);
  buildGuardrail(8, 96, -96);
  buildGuardrail(-96, 96, 96);

  // Marina Beach + Pier + Moored Luxury Yachts extending straight out from North avenue!
  group.add(buildMarinaAndBeach(pack));

  // --- BLOCK 1 (NW: -33, -33): Modern Limestone/Glass Police HQ & Parking Deck ---
  registerBuilding(buildPoliceHQ(pack), group, -41, -41, Math.PI * 0.25, 0.22, 'police_hq', colliders, raycastMeshes);
  registerBuilding(buildParkingDeck(pack), group, -21, -44, 0, 0.22, 'police_garage', colliders, raycastMeshes);

  // Police parking lot white space stripes
  const parkLineMat = new THREE.MeshBasicMaterial({ color: 0xebebe6, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1 });
  for (let i = 0; i < 4; i++) {
    const ln = new THREE.Mesh(new THREE.PlaneGeometry(0.18, 5.4), parkLineMat);
    ln.rotation.x = -Math.PI * 0.5;
    ln.position.set(-28 + i * 3.8, 0.24, -25.5);
    group.add(ln);
  }

  // --- BLOCK 2 (NE: 33, -33): Florida Keys Storefront Strip & Bay Fuel Station ---
  registerBuilding(
    buildKeysStorefront(pack, 'THREE PALMS', 'SPIRITS & PROVISIONS', 0xdcd4c6, 'red', '#2c221b', '#d9a441'),
    group,
    24,
    -44,
    0,
    0.22,
    'shop_b',
    colliders,
    raycastMeshes,
  );
  registerBuilding(
    buildKeysStorefront(pack, 'BAYSIDE CAFE', 'COFFEE · SEAFOOD · PATIO', 0xe6e1d5, 'teal', '#153a42', '#5dd3c8'),
    group,
    43,
    -43,
    -Math.PI * 0.5,
    0.22,
    'shop_a',
    colliders,
    raycastMeshes,
  );
  const fuel = buildFuelStation(pack);
  fuel.position.set(34, 0.22, -21);
  group.add(fuel);
  colliders.push({ id: 'fuel_pumps', minX: 28, maxX: 40, minZ: -21.8, maxZ: -20.2, height: 2.3, kind: 'prop' });

  // --- BLOCK 3 (SW: -33, 33): Luxury Miami Glass Condo Tower & Fountain Plaza ---
  registerBuilding(
    buildMiamiCondoTower(pack, 17, 15, 7, 0xede9e1),
    group,
    -42,
    42,
    Math.PI * 0.15,
    0.22,
    'apt_sw',
    colliders,
    raycastMeshes,
  );
  const fountain = buildRealisticFountain(pack);
  fountain.position.set(-24, 0.22, 24);
  group.add(fountain);
  const objectivePos = new THREE.Vector3(-24, 0.5, 24);

  // Park benches framing the fountain
  const benchWood = new THREE.MeshStandardMaterial({ color: 0x6e4a2d, roughness: 0.8 });
  const benchIron = new THREE.MeshStandardMaterial({ color: 0x24282c, roughness: 0.45, metalness: 0.72 });
  const benchCoords: Array<[number, number, number]> = [
    [-24, 15.8, 0],
    [-24, 32.2, Math.PI],
    [-15.8, 24, -Math.PI * 0.5],
    [-32.2, 24, Math.PI * 0.5],
  ];
  for (const [bx, bz, ry] of benchCoords) {
    const bg = new THREE.Group();
    const seat = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.14, 0.65), benchWood);
    seat.position.y = 0.52;
    const back = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.5, 0.1), benchWood);
    back.position.set(0, 0.82, -0.28);
    const l1 = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.52, 0.55), benchIron);
    l1.position.set(-1.05, 0.26, 0);
    const l2 = l1.clone();
    l2.position.x = 1.05;
    bg.add(seat, back, l1, l2);
    bg.position.set(bx, 0.22, bz);
    bg.rotation.y = ry;
    bg.traverse((o) => ((o as THREE.Mesh).castShadow = true));
    group.add(bg);
  }

  // --- BLOCK 4 (SE: 33, 33): Modern Condo Tower + Coastal Hotel & Surf Shop ---
  registerBuilding(
    buildMiamiCondoTower(pack, 18, 16, 6, 0xe8e2d8),
    group,
    41,
    41,
    -Math.PI * 0.5,
    0.22,
    'office_se',
    colliders,
    raycastMeshes,
  );
  registerBuilding(
    buildKeysStorefront(pack, 'SURF & TACKLE', 'BOAT CHARTERS · RENTALS', 0xd6e1e0, 'teal', '#123d4f', '#f4b942'),
    group,
    21,
    42,
    Math.PI,
    0.22,
    'shop_se',
    colliders,
    raycastMeshes,
  );
  registerBuilding(
    buildKeysStorefront(pack, 'SUNSET GRILL', 'FRESH CATCH · DRINKS', 0xe8dcd1, 'red', '#4a1d1f', '#ffd280'),
    group,
    42,
    20,
    -Math.PI * 0.5,
    0.22,
    'cafe_se',
    colliders,
    raycastMeshes,
  );

  // --- Outer Ring Realistic Miami Mid-Rise Towers (replacing outer Kenney toy blocks!) ---
  const outerSpecs: Array<[number, number, number, number, number, number, number]> = [
    [-86, -38, 18, 16, 8, 0xeae6df, Math.PI * 0.5],
    [-86, 24, 16, 16, 6, 0xdfe4e8, Math.PI * 0.5],
    [86, -36, 18, 16, 7, 0xebe4da, -Math.PI * 0.5],
    [86, 30, 18, 15, 5, 0xe4e8ea, -Math.PI * 0.5],
    [-34, -84, 18, 15, 5, 0xece7de, 0],
    [36, -84, 17, 15, 6, 0xe1e6e8, 0],
    [-36, 84, 19, 16, 7, 0xe8e2d8, Math.PI],
    [34, 84, 18, 16, 6, 0xeee9e2, Math.PI],
  ];
  outerSpecs.forEach(([ox, oz, w, d, f, tint, rot], i) => {
    registerBuilding(buildMiamiCondoTower(pack, w, d, f, tint), group, ox, oz, rot, 0.02, `outer_${i}`, colliders, raycastMeshes);
  });

  // --- Swaying Realistic Coconut & Royal Palm Trees lining Bayside Avenue & Parks ---
  const palmSpots: Array<[number, number, number, number, number]> = [
    // Hero Avenue boulevard palms framing the iconic skyline & marina vista!
    [-11.8, -19, 10.6, -1.1, 0.4],
    [11.8, -19, 11.2, 1.3, -0.3],
    [-11.8, -37, 9.8, -0.9, -0.5],
    [11.8, -37, 10.5, 1.1, 0.4],
    [-11.8, -54, 11.4, -1.2, 0.2],
    [11.8, -54, 10.2, 1.0, 0.5],
    [-11.8, 19, 10.8, -1.0, -0.4],
    [11.8, 19, 10.4, 1.2, 0.3],
    [-11.8, 38, 11.0, -1.2, 0.2],
    [11.8, 38, 9.9, 1.1, -0.5],
    // Park & storefront tropical palms
    [-46, -19, 10.2, 0.8, 1.0],
    [-44, 18, 11.6, 1.1, -0.9],
    [-20, 44, 9.6, -0.8, -1.0],
    [22, 22, 10.8, -1.0, 0.8],
    [51, -18, 10.4, 0.9, 0.7],
    [-51, -13, 9.5, -1.0, 0.5],
    // Outer avenue palm lines
    [-76, -14, 10.4, -0.8, 0.4],
    [76, -14, 10.8, 0.9, -0.5],
  ];
  palmSpots.forEach(([px, pz, h, lx, lz]) => {
    const p = buildPalmTree(pack, h, lx, lz);
    p.position.set(px, 0.22, pz);
    group.add(p);
  });

  // Lush tropical hedges & bougainvillea shrubs along sidewalks and storefronts
  const shrubSpots: Array<[number, number, number, boolean]> = [
    [-13.5, -24, 1.0, true],
    [-13.5, -31, 0.9, false],
    [13.5, -28, 0.95, true],
    [14, -39, 1.1, false],
    [-14, 24, 1.05, true],
    [-34, 15, 1.15, false],
    [15, 22, 1.0, true],
    [24, 14, 1.1, false],
    [-34, 48, 1.15, true],
    [48, 29, 0.95, false],
  ];
  shrubSpots.forEach(([sx, sz, sc, flowers]) => {
    const sh = buildTropicalShrub(sc, flowers);
    sh.position.set(sx, 0.22, sz);
    group.add(sh);
  });

  // Wooden Utility Poles & sagging catenary power lines (photo #3 & #7!)
  const poleCoords: Array<[number, number]> = [
    [14.2, -55],
    [14.2, -13],
    [14.2, 15],
    [14.2, 54],
  ];
  poleCoords.forEach(([px, pz]) => {
    const pole = buildUtilityPole(pack);
    pole.position.set(px, 0.22, pz);
    pole.rotation.y = Math.PI * 0.5;
    group.add(pole);
  });
  for (let i = 0; i < poleCoords.length - 1; i++) {
    const [x0, z0] = poleCoords[i];
    const [x1, z1] = poleCoords[i + 1];
    for (const off of [-1.1, 1.1]) {
      group.add(
        buildSaggingWire(
          new THREE.Vector3(x0, 9.8, z0 + off),
          new THREE.Vector3(x1, 9.8, z1 + off),
          0.65,
        ),
      );
    }
  }

  // Scattered traffic cones near roadwork corner using real Kenney cone.glb
  const cones: Array<[number, number]> = [
    [10, -14],
    [12.5, -14],
    [-11, 14],
    [29, -15],
    [39, -15],
    [-75, -75],
    [-78, -75],
    [-74, -84],
  ];
  cones.forEach(([cx, cz]) => {
    const c = cloneStaticModel(assets, 'prop_cone');
    if (!c) return;
    c.scale.setScalar(1.6);
    c.position.set(cx, 0.22, cz);
    c.rotation.y = Math.random() * Math.PI;
    group.add(c);
  });

  // --- Construction Site District (NW Waterfront Lot: x=-84, z=-84) ---
  const constructionGroup = new THREE.Group();
  constructionGroup.position.set(-84, 0.02, -84);

  const gravelMat = new THREE.MeshStandardMaterial({ color: 0x877b6a, roughness: 0.96, metalness: 0.02 });
  const gravelPad = new THREE.Mesh(new THREE.BoxGeometry(20, 0.14, 18), gravelMat);
  gravelPad.position.set(0, 0.07, 0);
  gravelPad.receiveShadow = true;
  constructionGroup.add(gravelPad);

  const craneYellowMat = new THREE.MeshStandardMaterial({ color: 0xd99b1e, roughness: 0.42, metalness: 0.45 });
  const steelMat = new THREE.MeshStandardMaterial({ color: 0x565f68, roughness: 0.48, metalness: 0.72 });
  const barrierMat = new THREE.MeshStandardMaterial({ color: 0x9fa3a8, roughness: 0.88, metalness: 0.05 });
  const warningMat = new THREE.MeshBasicMaterial({ color: 0xff3b30 });

  // Tower Crane Mast + Counterweight + Rotating Jib
  const mastBase = new THREE.Mesh(new THREE.BoxGeometry(3.2, 1.2, 3.2), barrierMat);
  mastBase.position.set(-4.5, 0.65, -3.5);
  mastBase.castShadow = true;
  mastBase.receiveShadow = true;
  constructionGroup.add(mastBase);

  const mast = new THREE.Mesh(new THREE.BoxGeometry(1.3, 30, 1.3), craneYellowMat);
  mast.position.set(-4.5, 16.2, -3.5);
  mast.castShadow = true;
  constructionGroup.add(mast);

  // Diagonal lattice cross-bracing rings up the crane mast
  for (let my = 3; my <= 29; my += 3.2) {
    const brace = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.16, 1.42), steelMat);
    brace.position.set(-4.5, my, -3.5);
    constructionGroup.add(brace);
  }

  const craneJib = new THREE.Group();
  craneJib.position.set(-4.5, 31.2, -3.5);
  const cab = new THREE.Mesh(new THREE.BoxGeometry(1.8, 2.0, 2.2), craneYellowMat);
  cab.position.set(0, 0.4, 0.9);
  const jibArm = new THREE.Mesh(new THREE.BoxGeometry(0.9, 1.1, 24), craneYellowMat);
  jibArm.position.set(0, 0.6, 8.2);
  jibArm.castShadow = true;
  const counterArm = new THREE.Mesh(new THREE.BoxGeometry(1.2, 1.0, 6.5), craneYellowMat);
  counterArm.position.set(0, 0.55, -5.2);
  const counterWeight = new THREE.Mesh(new THREE.BoxGeometry(2.0, 1.6, 2.2), barrierMat);
  counterWeight.position.set(0, 0.6, -7.8);
  const apex = new THREE.Mesh(new THREE.ConeGeometry(0.8, 4.2, 4), craneYellowMat);
  apex.position.set(0, 3.2, 0);
  const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 14, 6), steelMat);
  cable.position.set(0, -6.4, 16.5);
  const hook = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.65, 0.55), craneYellowMat);
  hook.position.set(0, -13.6, 16.5);
  const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.32, 8, 8), warningMat);
  beacon.position.set(0, 5.4, 0);
  craneJib.add(cab, jibArm, counterArm, counterWeight, apex, cable, hook, beacon);
  craneJib.rotation.y = Math.PI * 0.32;
  constructionGroup.add(craneJib);

  // Under-construction concrete core & steel scaffolding
  const coreSlab1 = new THREE.Mesh(new THREE.BoxGeometry(8.5, 0.4, 7.5), barrierMat);
  coreSlab1.position.set(4.0, 0.35, -3.5);
  const coreSlab2 = new THREE.Mesh(new THREE.BoxGeometry(8.5, 0.4, 7.5), barrierMat);
  coreSlab2.position.set(4.0, 3.9, -3.5);
  const coreSlab3 = new THREE.Mesh(new THREE.BoxGeometry(8.5, 0.4, 7.5), barrierMat);
  coreSlab3.position.set(4.0, 7.5, -3.5);
  coreSlab1.receiveShadow = coreSlab2.receiveShadow = coreSlab3.receiveShadow = true;
  coreSlab2.castShadow = coreSlab3.castShadow = true;
  constructionGroup.add(coreSlab1, coreSlab2, coreSlab3);
  for (const cx of [0.2, 4.0, 7.8]) {
    for (const cz of [-6.8, -0.2]) {
      const col = new THREE.Mesh(new THREE.BoxGeometry(0.42, 8.6, 0.42), steelMat);
      col.position.set(cx, 4.4, cz);
      col.castShadow = true;
      constructionGroup.add(col);
    }
  }
  // Stacked steel I-beams
  for (let i = 0; i < 3; i++) {
    const beam = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.28, 0.38), steelMat);
    beam.position.set(-4.0, 0.28 + i * 0.3, 4.5);
    beam.castShadow = true;
    constructionGroup.add(beam);
  }
  // Concrete Jersey barriers ringing South edge of site
  for (let bx = -7.5; bx <= 7.5; bx += 3.6) {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.9, 0.55), barrierMat);
    bar.position.set(bx, 0.55, 8.2);
    bar.castShadow = true;
    bar.receiveShadow = true;
    constructionGroup.add(bar);
  }

  // Real CC0 Kenney tractor-shovel.glb front loader parked inside site!
  const loader = cloneStaticModel(assets, 'prop_loader');
  if (loader) {
    loader.scale.setScalar(1.48);
    loader.position.set(3.2, 0.14, 4.2);
    loader.rotation.y = Math.PI * 0.72;
    loader.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) {
        o.castShadow = true;
        o.receiveShadow = true;
      }
    });
    constructionGroup.add(loader);
  }

  group.add(constructionGroup);
  colliders.push({ id: 'construction_crane', minX: -90.5, maxX: -86.5, minZ: -89.5, maxZ: -85.5, height: 32, kind: 'prop' });
  colliders.push({ id: 'construction_core', minX: -84.2, maxX: -75.8, minZ: -91.2, maxZ: -83.8, height: 9, kind: 'building' });

  // --- Street Life Props: Café Patio Umbrellas & Steel Trash Bins ---
  const addCafePatioSet = (px: number, pz: number, canopyColor: number) => {
    const pg = new THREE.Group();
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 2.35, 8), benchIron);
    pole.position.y = 1.18;
    const tableTop = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.68, 0.08, 12), benchWood);
    tableTop.position.y = 0.76;
    tableTop.castShadow = true;
    const canopy = new THREE.Mesh(
      new THREE.ConeGeometry(1.65, 0.62, 8),
      new THREE.MeshStandardMaterial({ color: canopyColor, roughness: 0.78, side: THREE.DoubleSide }),
    );
    canopy.position.y = 2.45;
    canopy.castShadow = true;
    pg.add(pole, tableTop, canopy);
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2 + 0.3;
      const chair = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.45, 0.42), benchWood);
      chair.position.set(Math.cos(a) * 0.92, 0.24, Math.sin(a) * 0.92);
      chair.castShadow = true;
      pg.add(chair);
    }
    pg.position.set(px, 0.22, pz);
    group.add(pg);
  };
  addCafePatioSet(36.2, -41.5, 0x1a7f8a);
  addCafePatioSet(36.2, -45.5, 0x1a7f8a);
  addCafePatioSet(34.5, 18.2, 0xb8372e);
  addCafePatioSet(34.5, 22.8, 0xb8372e);
  addCafePatioSet(22.5, -35.8, 0xd49a38);

  const binMat = new THREE.MeshStandardMaterial({ color: 0x222933, roughness: 0.45, metalness: 0.68 });
  const binSpots: Array<[number, number]> = [
    [-12.2, -12.5],
    [12.2, -12.5],
    [-12.2, 12.5],
    [12.2, 12.5],
    [13.4, -34],
    [-13.4, 34],
  ];
  binSpots.forEach(([bx, bz]) => {
    const bin = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.28, 0.92, 10), binMat);
    bin.position.set(bx, 0.68, bz);
    bin.castShadow = true;
    bin.receiveShadow = true;
    group.add(bin);
  });

  // --- Streetlights (Instanced poles + dynamic night emissive bulbs) ---
  const lampPositions: Array<[number, number, number]> = [
    [-10, -10, Math.PI * 0.25],
    [10, -10, -Math.PI * 0.25],
    [-10, 10, Math.PI * 0.75],
    [10, 10, -Math.PI * 0.75],
    [-55, -10, 0],
    [-55, 10, Math.PI],
    [55, -10, 0],
    [55, 10, Math.PI],
    [-10, -55, Math.PI * 0.5],
    [10, -55, -Math.PI * 0.5],
    [-10, 55, Math.PI * 0.5],
    [10, 55, -Math.PI * 0.5],
  ];

  const poleGeo = new THREE.CylinderGeometry(0.11, 0.16, 7.6, 8);
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x2c333a, roughness: 0.45, metalness: 0.78 });
  const poleInst = new THREE.InstancedMesh(poleGeo, poleMat, lampPositions.length);
  const armGeo = new THREE.BoxGeometry(1.8, 0.14, 0.14);
  const armInst = new THREE.InstancedMesh(armGeo, poleMat, lampPositions.length);
  const dummy = new THREE.Object3D();

  lampPositions.forEach(([lx, lz, rot], idx) => {
    dummy.position.set(lx, 4.0, lz);
    dummy.rotation.set(0, rot, 0);
    dummy.scale.setScalar(1);
    dummy.updateMatrix();
    poleInst.setMatrixAt(idx, dummy.matrix);

    dummy.position.set(lx + Math.cos(rot) * 0.85, 7.75, lz - Math.sin(rot) * 0.85);
    dummy.rotation.set(0, rot, 0);
    dummy.updateMatrix();
    armInst.setMatrixAt(idx, dummy.matrix);

    const bulbMat = new THREE.MeshBasicMaterial({ color: 0xffe4aa });
    const bulb = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.16, 0.36), bulbMat);
    bulb.position.set(lx + Math.cos(rot) * 1.45, 7.62, lz - Math.sin(rot) * 1.45);
    bulb.rotation.y = rot;
    group.add(bulb);
    streetLampBulbs.push(bulbMat);

    if (idx < 4 && !isSoftwareGl) {
      const pl = new THREE.PointLight(0xffd28a, 0, 28, 1.5);
      pl.position.set(bulb.position.x, 7.1, bulb.position.z);
      group.add(pl);
      streetLights.push(pl);
    }
  });
  poleInst.computeBoundingSphere();
  armInst.computeBoundingSphere();
  group.add(poleInst, armInst);

  // --- Traffic Signals at Central Intersection (0, 0) ---
  const signalCorners: Array<[number, number, boolean]> = [
    [-9.5, -9.5, true],
    [9.5, 9.5, true],
    [9.5, -9.5, false],
    [-9.5, 9.5, false],
  ];
  for (const [sx, sz, isNS] of signalCorners) {
    const sg = new THREE.Group();
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 5.4, 8), poleMat);
    post.position.y = 2.7;
    const box = new THREE.Mesh(new THREE.BoxGeometry(0.55, 1.35, 0.55), new THREE.MeshStandardMaterial({ color: 0x1d2024, roughness: 0.48 }));
    box.position.y = 5.1;
    const lightMat = new THREE.MeshBasicMaterial({ color: 0x2ecc71 });
    const lens = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 8), lightMat);
    lens.position.set(isNS ? 0 : 0.28, 5.1, isNS ? 0.28 : 0);
    sg.add(post, box, lens);
    sg.position.set(sx, 0.22, sz);
    group.add(sg);
    if (isNS) nsLights.push(lightMat);
    else ewLights.push(lightMat);
  }

  return {
    group,
    colliders,
    raycastMeshes,
    streetLampBulbs,
    streetLights,
    trafficSignals: { nsLights, ewLights },
    windowGlowMaterials: pack.windowGlowMats,
    palmFrondGroups: pack.palmFrondGroups,
    asphaltMaterial: mainAsphaltMat,
    wetPuddleMats,
    craneJib,
    roadLanes: { xRoads, zRoads },
    objectivePos,
  };
}
