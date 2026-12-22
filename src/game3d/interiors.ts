import * as THREE from 'three';
import { cloneStaticModel, LoadedAssets } from './assetRegistry';
import { INTERIOR_DOORS } from './rules';
import { AABBCollider, InteriorId } from './types';

export interface WorldPickup {
  id: string;
  kind: 'cash' | 'medkit' | 'ammo';
  mesh: THREE.Group;
  x: number;
  y: number;
  z: number;
  value: number;
  respawnTimer: number;
  active: boolean;
}

export interface FuelBarrel {
  id: string;
  mesh: THREE.Group;
  x: number;
  y: number;
  z: number;
  hp: number;
  alive: boolean;
  respawnTimer: number;
}

export interface BuiltPhase2World {
  group: THREE.Group;
  doorMarkers: THREE.Mesh[];
  interiorColliders: Record<'police_hq' | 'bay_fuel', AABBCollider[]>;
  pickups: WorldPickup[];
  barrels: FuelBarrel[];
}

function makeRoomSign(text: string, bg: string, fg: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 512, 128);
  ctx.fillStyle = fg;
  ctx.font = '700 54px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 256, 66);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function buildRoomShell(
  parent: THREE.Group,
  cx: number,
  cz: number,
  w: number,
  d: number,
  h: number,
  wallColor: number,
  floorColor: number,
  accentColor: number,
  title: string,
  colliders: AABBCollider[],
  roomId: string,
): void {
  const room = new THREE.Group();
  room.position.set(cx, 0, cz);

  const floorMat = new THREE.MeshStandardMaterial({ color: floorColor, roughness: 0.72, metalness: 0.08 });
  const floor = new THREE.Mesh(new THREE.BoxGeometry(w, 0.2, d), floorMat);
  floor.position.y = -0.1;
  floor.receiveShadow = true;
  room.add(floor);

  const ceiling = new THREE.Mesh(
    new THREE.BoxGeometry(w, 0.2, d),
    new THREE.MeshStandardMaterial({ color: 0xe8eaed, roughness: 0.92 }),
  );
  ceiling.position.y = h + 0.1;
  room.add(ceiling);

  const wallMat = new THREE.MeshStandardMaterial({ color: wallColor, roughness: 0.85, metalness: 0.05 });
  const backW = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.4), wallMat);
  backW.position.set(0, h / 2, -d / 2);
  const frontW = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.4), wallMat);
  frontW.position.set(0, h / 2, d / 2);
  const leftW = new THREE.Mesh(new THREE.BoxGeometry(0.4, h, d), wallMat);
  leftW.position.set(-w / 2, h / 2, 0);
  const rightW = new THREE.Mesh(new THREE.BoxGeometry(0.4, h, d), wallMat);
  rightW.position.set(w / 2, h / 2, 0);
  room.add(backW, frontW, leftW, rightW);

  // Subtle recessed LED ceiling light strips
  const ledMat = new THREE.MeshBasicMaterial({ color: 0xfff8e6 });
  for (const lz of [-d * 0.24, d * 0.24]) {
    const strip = new THREE.Mesh(new THREE.BoxGeometry(w * 0.55, 0.08, 0.45), ledMat);
    strip.position.set(0, h - 0.05, lz);
    room.add(strip);
  }

  // Interior sign on back wall
  const sign = new THREE.Mesh(
    new THREE.BoxGeometry(5.6, 1.25, 0.15),
    new THREE.MeshStandardMaterial({
      map: makeRoomSign(title, '#101826', '#f4b942'),
      emissive: new THREE.Color(accentColor),
      emissiveIntensity: 0.18,
    }),
  );
  sign.position.set(0, h * 0.72, -d / 2 + 0.3);
  room.add(sign);

  // Glowing EXIT door on front wall
  const door = new THREE.Mesh(
    new THREE.BoxGeometry(2.1, 2.7, 0.22),
    new THREE.MeshStandardMaterial({ color: accentColor, emissive: accentColor, emissiveIntensity: 0.45 }),
  );
  door.position.set(0, 1.35, d / 2 - 0.32);
  room.add(door);

  const exitSign = new THREE.Mesh(
    new THREE.BoxGeometry(1.4, 0.38, 0.12),
    new THREE.MeshBasicMaterial({ color: 0x22c55e }),
  );
  exitSign.position.set(0, 3.05, d / 2 - 0.28);
  room.add(exitSign);

  parent.add(room);

  // Interior perimeter AABB wall constraints
  const hw = w / 2 - 0.4;
  const hd = d / 2 - 0.4;
  colliders.push(
    { id: `${roomId}_n`, minX: cx - hw, maxX: cx + hw, minZ: cz - hd - 1, maxZ: cz - hd, height: h, kind: 'building' },
    { id: `${roomId}_s`, minX: cx - hw, maxX: cx + hw, minZ: cz + hd, maxZ: cz + hd + 1, height: h, kind: 'building' },
    { id: `${roomId}_w`, minX: cx - hw - 1, maxX: cx - hw, minZ: cz - hd, maxZ: cz + hd, height: h, kind: 'building' },
    { id: `${roomId}_e`, minX: cx + hw, maxX: cx + hw + 1, minZ: cz - hd, maxZ: cz + hd, height: h, kind: 'building' },
  );
}

function makePickupMesh(kind: 'cash' | 'medkit' | 'ammo'): THREE.Group {
  const g = new THREE.Group();
  if (kind === 'cash') {
    const stack = new THREE.Mesh(
      new THREE.BoxGeometry(0.68, 0.26, 0.44),
      new THREE.MeshStandardMaterial({ color: 0x22c55e, emissive: 0x15803d, emissiveIntensity: 0.45, roughness: 0.4 }),
    );
    const band = new THREE.Mesh(
      new THREE.BoxGeometry(0.18, 0.28, 0.46),
      new THREE.MeshStandardMaterial({ color: 0xf4b942, roughness: 0.35 }),
    );
    g.add(stack, band);
  } else if (kind === 'medkit') {
    const box = new THREE.Mesh(
      new THREE.BoxGeometry(0.62, 0.44, 0.28),
      new THREE.MeshStandardMaterial({ color: 0xf8fafc, emissive: 0x22c55e, emissiveIntensity: 0.25, roughness: 0.35 }),
    );
    const c1 = new THREE.Mesh(
      new THREE.BoxGeometry(0.32, 0.09, 0.31),
      new THREE.MeshBasicMaterial({ color: 0xef4444 }),
    );
    const c2 = new THREE.Mesh(
      new THREE.BoxGeometry(0.09, 0.32, 0.31),
      new THREE.MeshBasicMaterial({ color: 0xef4444 }),
    );
    g.add(box, c1, c2);
  } else {
    const crate = new THREE.Mesh(
      new THREE.BoxGeometry(0.62, 0.42, 0.42),
      new THREE.MeshStandardMaterial({ color: 0x3b82f6, emissive: 0x1d4ed8, emissiveIntensity: 0.35, roughness: 0.4 }),
    );
    const stripe = new THREE.Mesh(
      new THREE.BoxGeometry(0.64, 0.08, 0.44),
      new THREE.MeshBasicMaterial({ color: 0xf4b942 }),
    );
    g.add(crate, stripe);
  }
  return g;
}

function makeBarrelMesh(): THREE.Group {
  const g = new THREE.Group();
  const body = new THREE.Mesh(
    new THREE.CylinderGeometry(0.42, 0.42, 1.18, 12),
    new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.48, metalness: 0.35 }),
  );
  body.position.y = 0.59;
  body.castShadow = true;
  const bandMat = new THREE.MeshStandardMaterial({ color: 0xfef08a, roughness: 0.4, metalness: 0.2 });
  const b1 = new THREE.Mesh(new THREE.CylinderGeometry(0.44, 0.44, 0.14, 12), bandMat);
  b1.position.y = 0.85;
  const b2 = new THREE.Mesh(new THREE.CylinderGeometry(0.44, 0.44, 0.1, 12), new THREE.MeshStandardMaterial({ color: 0x1f2937, metalness: 0.7 }));
  b2.position.y = 0.28;
  g.add(body, b1, b2);
  return g;
}

export function buildPhase2World(assets: LoadedAssets): BuiltPhase2World {
  const group = new THREE.Group();
  const doorMarkers: THREE.Mesh[] = [];
  const interiorColliders: Record<'police_hq' | 'bay_fuel', AABBCollider[]> = {
    police_hq: [],
    bay_fuel: [],
  };
  const pickups: WorldPickup[] = [];
  const barrels: FuelBarrel[] = [];

  // Glowing exterior entrance markers for enterable buildings
  for (const door of INTERIOR_DOORS) {
    const marker = new THREE.Mesh(
      new THREE.CylinderGeometry(1.15, 1.15, 0.08, 20),
      new THREE.MeshBasicMaterial({
        color: door.id === 'police_hq' ? 0x3b82f6 : 0xf4b942,
        transparent: true,
        opacity: 0.72,
      }),
    );
    marker.position.set(door.exteriorX, 0.28, door.exteriorZ);
    group.add(marker);
    doorMarkers.push(marker);
  }

  // --- Interior 1: Police HQ Precinct ---
  const pd = INTERIOR_DOORS[0];
  buildRoomShell(
    group,
    pd.interiorCenterX,
    pd.interiorCenterZ,
    18,
    14,
    4.6,
    0x273549,
    0x454f5d,
    0x3b82f6,
    'BAYSIDE POLICE HQ',
    interiorColliders.police_hq,
    'pd',
  );
  // Reception desk
  const desk = new THREE.Mesh(
    new THREE.BoxGeometry(6.8, 1.1, 1.2),
    new THREE.MeshStandardMaterial({ color: 0x1f2937, roughness: 0.45, metalness: 0.2 }),
  );
  desk.position.set(pd.interiorCenterX, 0.55, pd.interiorCenterZ - 2.2);
  group.add(desk);
  interiorColliders.police_hq.push({
    id: 'pd_desk',
    minX: pd.interiorCenterX - 3.4,
    maxX: pd.interiorCenterX + 3.4,
    minZ: pd.interiorCenterZ - 2.8,
    maxZ: pd.interiorCenterZ - 1.6,
    height: 1.1,
    kind: 'prop',
  });
  // Weapon locker crates inside Police HQ using real Kenney box.glb
  for (const ox of [-5.8, -4.4, 5.2]) {
    const crate = cloneStaticModel(assets, 'prop_box');
    if (crate) {
      crate.scale.setScalar(1.8);
      crate.position.set(pd.interiorCenterX + ox, 0, pd.interiorCenterZ - 4.6);
      group.add(crate);
    }
  }

  // --- Interior 2: Bay Fuel Convenience Store ---
  const bf = INTERIOR_DOORS[1];
  buildRoomShell(
    group,
    bf.interiorCenterX,
    bf.interiorCenterZ,
    16,
    13,
    4.2,
    0x6e4736,
    0xb5afa3,
    0xf4b942,
    'BAY FUEL MARKET',
    interiorColliders.bay_fuel,
    'bf',
  );
  const counter = new THREE.Mesh(
    new THREE.BoxGeometry(5.6, 1.05, 1.1),
    new THREE.MeshStandardMaterial({ color: 0x9c2f27, roughness: 0.42 }),
  );
  counter.position.set(bf.interiorCenterX - 2.6, 0.525, bf.interiorCenterZ - 2.4);
  group.add(counter);
  interiorColliders.bay_fuel.push({
    id: 'bf_counter',
    minX: bf.interiorCenterX - 5.4,
    maxX: bf.interiorCenterX + 0.2,
    minZ: bf.interiorCenterZ - 3.0,
    maxZ: bf.interiorCenterZ - 1.8,
    height: 1.1,
    kind: 'prop',
  });
  for (const sz of [-1.2, 1.4]) {
    const shelf = new THREE.Mesh(
      new THREE.BoxGeometry(1.1, 1.9, 4.2),
      new THREE.MeshStandardMaterial({ color: 0xd1d5db, roughness: 0.55 }),
    );
    shelf.position.set(bf.interiorCenterX + 4.2, 0.95, bf.interiorCenterZ + sz);
    group.add(shelf);
    interiorColliders.bay_fuel.push({
      id: `bf_shelf_${sz}`,
      minX: bf.interiorCenterX + 3.6,
      maxX: bf.interiorCenterX + 4.8,
      minZ: bf.interiorCenterZ + sz - 2.1,
      maxZ: bf.interiorCenterZ + sz + 2.1,
      height: 1.9,
      kind: 'prop',
    });
  }

  // --- Street + Interior Collectibles (Cash, Medkits, Ammo) ---
  const pickupConfigs: Array<[string, 'cash' | 'medkit' | 'ammo', number, number, number, number]> = [
    ['p_fountain_cash', 'cash', -24, 0.85, 18.5, 500],
    ['p_gas_cash', 'cash', 34, 0.85, -16, 400],
    ['p_alley_ammo', 'ammo', 14, 0.85, 22, 1],
    ['p_pd_ammo', 'ammo', pd.interiorCenterX + 5.2, 0.85, pd.interiorCenterZ - 2.4, 1],
    ['p_pd_med', 'medkit', pd.interiorCenterX - 4.8, 0.85, pd.interiorCenterZ - 2.4, 100],
    ['p_bf_cash', 'cash', bf.interiorCenterX - 2.6, 0.85, bf.interiorCenterZ - 0.6, 750],
    ['p_bf_med', 'medkit', bf.interiorCenterX + 1.5, 0.85, bf.interiorCenterZ - 3.5, 100],
    ['p_se_med', 'medkit', 26, 0.85, 26, 100],
  ];
  for (const [id, kind, x, y, z, value] of pickupConfigs) {
    const mesh = makePickupMesh(kind);
    mesh.position.set(x, y, z);
    group.add(mesh);
    pickups.push({ id, kind, mesh, x, y, z, value, respawnTimer: 0, active: true });
  }

  // --- Explodable Fuel Barrels (shoot for chain blast!) ---
  const barrelCoords: Array<[number, number]> = [
    [29, -24],
    [39, -24],
    [18, 16],
    [-16, -34],
  ];
  barrelCoords.forEach(([bx, bz], i) => {
    const mesh = makeBarrelMesh();
    mesh.position.set(bx, 0.22, bz);
    group.add(mesh);
    barrels.push({
      id: `barrel_${i}`,
      mesh,
      x: bx,
      y: 0.22,
      z: bz,
      hp: 30,
      alive: true,
      respawnTimer: 0,
    });
  });

  // Scatter shipping crates around Bay Fuel / SE warehouse using real Kenney box.glb
  const crateSpots: Array<[number, number, number]> = [
    [28, -36, 0.2],
    [30.2, -36, -0.35],
    [47, 16, 0.45],
    [47, 18.2, 0.1],
  ];
  crateSpots.forEach(([cx, cz, ry]) => {
    const crate = cloneStaticModel(assets, 'prop_box');
    if (crate) {
      crate.scale.setScalar(1.9);
      crate.rotation.y = ry;
      crate.position.set(cx, 0.22, cz);
      group.add(crate);
    }
  });

  return { group, doorMarkers, interiorColliders, pickups, barrels };
}

export function getInteriorBounds(id: InteriorId): { cx: number; cz: number } | null {
  if (!id) return null;
  const def = INTERIOR_DOORS.find((d) => d.id === id);
  return def ? { cx: def.interiorCenterX, cz: def.interiorCenterZ } : null;
}
