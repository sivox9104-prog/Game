import * as THREE from 'three';
import { LoadedAssets, cloneStaticModel } from './assetRegistry';
import { VehicleKind, VehicleSpec } from './types';

export interface BuiltVehicleModel {
  root: THREE.Group;
  bodyNode: THREE.Object3D | null;
  frontWheels: THREE.Object3D[];
  rearWheels: THREE.Object3D[];
  headlightMats: THREE.MeshBasicMaterial[];
  taillightMats: THREE.MeshBasicMaterial[];
  /** True when headlights/taillights are integrated into the sculpted body (skip box overlays) */
  hasIntegratedLights: boolean;
}

// Realistic coastal Miami / Vice City automotive clearcoat paint palettes
const PAINT_PALETTES: Record<VehicleKind, number[]> = {
  sports: [0x123966, 0x8f1d28, 0xd9dee3, 0x1a222b],
  race: [0xb81422, 0xe8a823, 0x0d5c8c, 0xeaecef],
  sedan: [0x2b3c4f, 0x7b8288, 0xdad7d0, 0x455849, 0x6e242a],
  suv: [0x1e2228, 0xd6d4cf, 0x3b4956, 0x5c4c3f],
  offroad: [0x4c5d3f, 0x9b5a2e, 0x2e4152, 0xcbc6ba],
  motorcycle: [0xd92626, 0x1e6091, 0x1d232a, 0xe8a823],
  hatchback: [0x26658c, 0x9c3b36, 0xd8dce0, 0x3a6349],
  police: [0x151a22],
  ambulance: [0xedeff2],
  firetruck: [0x9e1b18],
  taxi: [0xd9a120],
  van: [0xe6e4de, 0x394b59, 0x5c6166],
  delivery: [0xe8e8e6],
  truck: [0xc9921e, 0x24496e, 0x7b2b27, 0x4d5459],
};

let paletteCursor = 0;

function pickPaint(kind: VehicleKind): number {
  const list = PAINT_PALETTES[kind];
  const col = list[paletteCursor % list.length];
  paletteCursor++;
  return col;
}

/**
 * Adds a crisp grounded radial/rectangular contact shadow beneath every vehicle
 * so cars never float even on software WebGL without real-time shadows.
 */
function createVehicleShadow(halfW: number, halfL: number, customTex?: THREE.Texture): THREE.Mesh {
  let tex = customTex;
  if (!tex) {
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 128;
    const ctx = c.getContext('2d')!;
    const g = ctx.createRadialGradient(64, 64, 18, 64, 64, 62);
    g.addColorStop(0, 'rgba(6, 9, 14, 0.72)');
    g.addColorStop(0.68, 'rgba(6, 9, 14, 0.42)');
    g.addColorStop(1, 'rgba(6, 9, 14, 0.0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
    tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
  }
  const mat = new THREE.MeshBasicMaterial({
    map: tex,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    opacity: customTex ? 0.85 : 1.0,
  });
  const m = new THREE.Mesh(
    new THREE.PlaneGeometry(halfW * (customTex ? 2.48 : 2.55), halfL * (customTex ? 2.3 : 2.38)),
    mat,
  );
  m.rotation.x = -Math.PI * 0.5;
  m.position.y = 0.03;
  return m;
}

/**
 * Builds a sleek, high-craft multi-part PBR wheel with matte rubber tire tread,
 * beveled sidewall, and metallic alloy rim + red brake caliper hint.
 */
function buildAlloyWheel(radius: number, width: number, name: string, caliper = false): THREE.Group {
  const wg = new THREE.Group();
  wg.name = name;
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x16181c, roughness: 0.9, metalness: 0.05 });
  const rimMat = new THREE.MeshStandardMaterial({ color: 0xcbd2d9, roughness: 0.22, metalness: 0.88 });
  const hubMat = new THREE.MeshStandardMaterial({ color: 0x22262c, roughness: 0.4, metalness: 0.7 });

  const tire = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, width, 20), tireMat);
  tire.rotation.z = Math.PI * 0.5;
  tire.castShadow = true;

  const rim = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.64, radius * 0.64, width + 0.025, 14), rimMat);
  rim.rotation.z = Math.PI * 0.5;

  const hub = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.22, radius * 0.22, width + 0.05, 8), hubMat);
  hub.rotation.z = Math.PI * 0.5;

  wg.add(tire, rim, hub);
  if (caliper) {
    const disc = new THREE.Mesh(
      new THREE.CylinderGeometry(radius * 0.48, radius * 0.48, width * 0.24, 14),
      new THREE.MeshStandardMaterial({ color: 0x8e96a0, roughness: 0.35, metalness: 0.88 }),
    );
    disc.rotation.z = Math.PI * 0.5;
    wg.add(disc);
  }
  return wg;
}

/**
 * Loads and customizes the real Draco-compressed Ferrari 458 GLB (`ferrari.glb`)
 * from Three.js official examples (real cockpit, leather seats, steering wheel,
 * brake calipers, vents, projector headlights & sculpted taillights!).
 */
function buildFerrariFromGltf(
  assets: LoadedAssets,
  spec: VehicleSpec,
  paintHex: number,
): BuiltVehicleModel | null {
  const gltf = assets.gltfs.get('veh_ferrari');
  if (!gltf) return null;

  const model = gltf.scene.clone(true);
  const root = new THREE.Group();
  const frontWheels: THREE.Object3D[] = [];
  const rearWheels: THREE.Object3D[] = [];
  const headlightMats: THREE.MeshBasicMaterial[] = [];
  const taillightMats: THREE.MeshBasicMaterial[] = [];
  let bodyNode: THREE.Object3D | null = null;

  const bodyPaintMat = new THREE.MeshPhysicalMaterial({
    color: paintHex,
    metalness: 0.82,
    roughness: 0.2,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
  });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    metalness: 0.25,
    roughness: 0.04,
    transparent: true,
    opacity: 0.42,
    clearcoat: 1.0,
  });
  const detailCarbon = new THREE.MeshStandardMaterial({
    color: 0x1e2228,
    metalness: 0.35,
    roughness: 0.42,
  });
  const tireMat = new THREE.MeshStandardMaterial({
    color: 0x14161a,
    roughness: 0.92,
    metalness: 0.05,
  });
  const rimMat = new THREE.MeshStandardMaterial({
    color: 0xd0d6dc,
    roughness: 0.2,
    metalness: 0.92,
  });

  // Dedicated dynamic basic headlight/taillight emissive strips matching Ferrari lenses
  const hlMat = new THREE.MeshBasicMaterial({ color: 0xc8ccd0 });
  const tlMat = new THREE.MeshBasicMaterial({ color: 0x8f1a16 });
  headlightMats.push(hlMat);
  taillightMats.push(tlMat);

  model.traverse((obj) => {
    if (obj.name === 'wheel_fl' || obj.name === 'wheel_fr') frontWheels.push(obj);
    else if (obj.name === 'wheel_rl' || obj.name === 'wheel_rr') rearWheels.push(obj);
    else if (obj.name === 'body') bodyNode = obj;

    if (!(obj as THREE.Mesh).isMesh) return;
    const mesh = obj as THREE.Mesh;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    const nm = mesh.name.toLowerCase();
    const rawMat = mesh.material as THREE.MeshStandardMaterial;
    const mn = (rawMat?.name || '').toLowerCase();

    if (nm === 'body' || mn.includes('body_color')) {
      mesh.material = bodyPaintMat;
    } else if (nm === 'glass' || mn.includes('glass_gray')) {
      mesh.material = glassMat;
    } else if (nm.includes('tire') || mn.includes('tires')) {
      mesh.material = tireMat;
    } else if (nm.includes('rim') || mn.includes('chrome')) {
      mesh.material = rimMat;
    } else if (nm.includes('carbon') || mn.includes('carbon')) {
      mesh.material = detailCarbon;
    } else if (nm === 'lights_red' || mn.includes('taillight')) {
      mesh.material = tlMat;
    } else if (nm === 'lights' || nm === 'leds' || mn.includes('projector')) {
      mesh.material = hlMat;
    }
  });

  // Normalize Ferrari scale & orient nose toward +Z forward (source nose points -Z)
  model.rotation.y = Math.PI;
  model.scale.setScalar(1.0);
  model.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(model);
  model.position.y -= box.min.y;
  root.add(model);

  // Clean transparent radial contact shadow (avoids white quad edges from opaque AO map)
  root.add(createVehicleShadow(spec.halfW, spec.halfL));

  return {
    root,
    bodyNode,
    frontWheels,
    rearWheels,
    headlightMats,
    taillightMats,
    hasIntegratedLights: true,
  };
}

/**
 * Builds a sleek, high-craft street sport motorcycle (`motorcycle` class)
 * with trellis frame, twin alloy wheels + brake rotors, inverted front forks,
 * exposed engine block, sculpted fuel tank, exhausts, fairing, seat & LED lights.
 */
function buildMotorcycleHero(paintHex: number, spec: VehicleSpec): BuiltVehicleModel {
  const root = new THREE.Group();
  const body = new THREE.Group();
  body.name = 'body';

  const paintMat = new THREE.MeshPhysicalMaterial({
    color: paintHex,
    roughness: 0.18,
    metalness: 0.68,
    clearcoat: 1.0,
    clearcoatRoughness: 0.05,
  });
  const frameMat = new THREE.MeshStandardMaterial({ color: 0x1b1f25, roughness: 0.45, metalness: 0.78 });
  const chromeMat = new THREE.MeshStandardMaterial({ color: 0xd8dde2, roughness: 0.16, metalness: 0.94 });
  const seatMat = new THREE.MeshStandardMaterial({ color: 0x191a1d, roughness: 0.88, metalness: 0.04 });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x183044,
    roughness: 0.08,
    metalness: 0.4,
    transparent: true,
    opacity: 0.55,
  });
  const hlMat = new THREE.MeshBasicMaterial({ color: 0xfff3cc });
  const tlMat = new THREE.MeshBasicMaterial({ color: 0x991b1b });

  // Engine block & trellis frame
  const engine = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.34, 0.62), frameMat);
  engine.position.set(0, 0.44, 0.04);
  const frameL = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.1, 0.92), frameMat);
  frameL.position.set(-0.19, 0.62, 0.08);
  frameL.rotation.x = 0.25;
  const frameR = frameL.clone();
  frameR.position.x = 0.19;
  body.add(engine, frameL, frameR);

  // Sculpted fuel tank & lower fairing
  const tank = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.22, 0.68, 12), paintMat);
  tank.rotation.x = Math.PI * 0.46;
  tank.scale.set(1.08, 1.0, 0.85);
  tank.position.set(0, 0.82, 0.14);
  const fairing = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.34, 0.46), paintMat);
  fairing.position.set(0, 0.83, 0.56);
  fairing.rotation.x = 0.4;
  const sideWingL = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.34, 0.58), paintMat);
  sideWingL.position.set(-0.22, 0.62, 0.32);
  sideWingL.rotation.x = 0.18;
  const sideWingR = sideWingL.clone();
  sideWingR.position.x = 0.22;
  const windshield = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.26, 0.05), glassMat);
  windshield.position.set(0, 1.06, 0.64);
  windshield.rotation.x = -0.62;
  body.add(tank, fairing, sideWingL, sideWingR, windshield);

  // Rider saddle, sculpted tapered tail cowl & rear fender/plate
  const seat = new THREE.Mesh(new THREE.BoxGeometry(0.31, 0.1, 0.56), seatMat);
  seat.position.set(0, 0.72, -0.3);
  const tailGeo = new THREE.CylinderGeometry(0.08, 0.18, 0.58, 10);
  const tail = new THREE.Mesh(tailGeo, paintMat);
  tail.rotation.x = Math.PI * 0.42;
  tail.scale.set(1.25, 1.0, 0.58);
  tail.position.set(0, 0.83, -0.76);
  const tailUnder = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.06, 0.34), frameMat);
  tailUnder.position.set(0, 0.76, -0.82);
  const fender = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.22, 0.05), frameMat);
  fender.position.set(0, 0.66, -1.03);
  fender.rotation.x = -0.45;
  const plate = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.11, 0.02), new THREE.MeshBasicMaterial({ color: 0xe6eaf0 }));
  plate.position.set(0, 0.63, -1.07);
  plate.rotation.x = -0.45;
  body.add(seat, tail, tailUnder, fender, plate);

  // Dual angled chrome exhaust mufflers with dark outlets
  const tipMat = new THREE.MeshBasicMaterial({ color: 0x0b0d10 });
  for (const sx of [-0.23, 0.23]) {
    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.054, 0.72, 12), chromeMat);
    pipe.rotation.x = Math.PI * 0.39;
    pipe.position.set(sx, 0.46, -0.52);
    const tip = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.04, 10), tipMat);
    tip.rotation.x = Math.PI * 0.39;
    tip.position.set(sx, 0.58, -0.86);
    body.add(pipe, tip);
  }

  // Inverted front forks, clip-on handlebars & mirrors
  for (const sx of [-0.14, 0.14]) {
    const fork = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.026, 0.74, 8), chromeMat);
    fork.position.set(sx, 0.6, 0.68);
    fork.rotation.x = -0.36;
    const mirrorStem = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.16, 6), frameMat);
    mirrorStem.position.set(sx * 2.1, 1.04, 0.55);
    mirrorStem.rotation.z = sx > 0 ? -0.45 : 0.45;
    const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.06, 0.04), frameMat);
    mirror.position.set(sx * 2.55, 1.1, 0.55);
    body.add(fork, mirrorStem, mirror);
  }
  const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.74, 8), frameMat);
  bar.rotation.z = Math.PI * 0.5;
  bar.position.set(0, 0.98, 0.52);
  body.add(bar);

  // Integrated LED headlight & sleek horizontal tailbar
  const hl = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.11, 0.06), hlMat);
  hl.position.set(0, 0.82, 0.81);
  const tl = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.04, 0.04), tlMat);
  tl.position.set(0, 0.86, -1.04);
  body.add(hl, tl);

  body.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) {
      o.castShadow = true;
      o.receiveShadow = true;
    }
  });
  root.add(body);

  // Rounded sport motorcycle tires with alloy rims & brake rotors
  const buildSportTire = (radius: number, tube: number, name: string) => {
    const wg = new THREE.Group();
    wg.name = name;
    const tireMat = new THREE.MeshStandardMaterial({ color: 0x15171b, roughness: 0.88, metalness: 0.06 });
    const rimMat = new THREE.MeshStandardMaterial({ color: 0xd0d7de, roughness: 0.2, metalness: 0.9 });
    const tire = new THREE.Mesh(new THREE.TorusGeometry(radius - tube * 0.78, tube, 12, 24), tireMat);
    tire.rotation.y = Math.PI * 0.5;
    tire.castShadow = true;
    const rim = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.62, radius * 0.62, tube * 0.95, 16), rimMat);
    rim.rotation.z = Math.PI * 0.5;
    const rotor = new THREE.Mesh(
      new THREE.CylinderGeometry(radius * 0.48, radius * 0.48, tube * 0.25, 14),
      new THREE.MeshStandardMaterial({ color: 0x8e96a0, roughness: 0.3, metalness: 0.9 }),
    );
    rotor.rotation.z = Math.PI * 0.5;
    wg.add(tire, rim, rotor);
    return wg;
  };
  const fw = buildSportTire(0.35, 0.088, 'wheel-front-center');
  fw.position.set(0, 0.35, 0.82);
  const rw = buildSportTire(0.36, 0.118, 'wheel-back-center');
  rw.position.set(0, 0.36, -0.78);
  root.add(fw, rw);
  root.add(createVehicleShadow(spec.halfW * 1.15, spec.halfL * 1.05));

  return {
    root,
    bodyNode: body,
    frontWheels: [fw],
    rearWheels: [rw],
    headlightMats: [hlMat],
    taillightMats: [tlMat],
    hasIntegratedLights: true,
  };
}

/**
 * Builds the iconic Florida Keys / Vice City Classic Muscle Coupe Pickup
 * with integrated headlights, taillights, bed liner, chrome bumpers & dual exhausts.
 */
function buildClassicPickupHero(paintHex: number, stripeHex: number | null, spec: VehicleSpec): BuiltVehicleModel {
  const root = new THREE.Group();
  const body = new THREE.Group();
  body.name = 'body';

  const paintMat = new THREE.MeshPhysicalMaterial({
    color: paintHex,
    roughness: 0.22,
    metalness: 0.58,
    clearcoat: 1.0,
    clearcoatRoughness: 0.06,
  });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x12222d,
    roughness: 0.06,
    metalness: 0.9,
    clearcoat: 1.0,
  });
  const chromeMat = new THREE.MeshStandardMaterial({ color: 0xd9dee3, roughness: 0.14, metalness: 0.95 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x1a1e24, roughness: 0.78, metalness: 0.15 });
  const hlMat = new THREE.MeshBasicMaterial({ color: 0xfff3cc });
  const tlMat = new THREE.MeshBasicMaterial({ color: 0x9e1b18 });

  const prof = new THREE.Shape();
  prof.moveTo(-2.35, 0.34);
  prof.lineTo(2.38, 0.34);
  prof.lineTo(2.42, 0.74);
  prof.lineTo(2.32, 0.88);
  prof.lineTo(0.85, 0.92);
  prof.lineTo(0.2, 1.44);
  prof.lineTo(-0.62, 1.44);
  prof.lineTo(-0.82, 0.96);
  prof.lineTo(-2.36, 0.92);
  prof.lineTo(-2.4, 0.38);
  prof.closePath();

  const extrude = new THREE.ExtrudeGeometry(prof, {
    depth: 1.72,
    bevelEnabled: true,
    bevelThickness: 0.09,
    bevelSize: 0.06,
    bevelSegments: 2,
  });
  extrude.translate(0, 0, -0.86);
  extrude.rotateY(-Math.PI * 0.5);
  const chassis = new THREE.Mesh(extrude, paintMat);
  chassis.castShadow = true;
  chassis.receiveShadow = true;
  body.add(chassis);

  const bed = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.12, 1.38), darkMat);
  bed.position.set(0, 0.94, -1.52);
  body.add(bed);

  if (stripeHex !== null) {
    const sm = new THREE.MeshPhysicalMaterial({ color: stripeHex, roughness: 0.24, metalness: 0.4, clearcoat: 1.0 });
    for (const side of [-0.95, 0.95]) {
      const st = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.18, 4.45), sm);
      st.position.set(side, 0.68, 0.02);
      body.add(st);
    }
  }

  const windshield = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.54, 0.72), glassMat);
  windshield.position.set(0, 1.18, 0.52);
  windshield.rotation.x = -0.82;
  const sideGlass = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.36, 0.88), glassMat);
  sideGlass.position.set(0, 1.18, -0.18);
  const rearWin = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.38, 0.1), glassMat);
  rearWin.position.set(0, 1.18, -0.74);
  body.add(windshield, sideGlass, rearWin);

  const fBump = new THREE.Mesh(new THREE.BoxGeometry(1.94, 0.18, 0.22), chromeMat);
  fBump.position.set(0, 0.42, 2.42);
  const rBump = fBump.clone();
  rBump.position.z = -2.42;
  const grille = new THREE.Mesh(new THREE.BoxGeometry(1.22, 0.28, 0.1), darkMat);
  grille.position.set(0, 0.66, 2.41);
  const tailPanel = new THREE.Mesh(new THREE.BoxGeometry(1.74, 0.22, 0.08), darkMat);
  tailPanel.position.set(0, 0.68, -2.4);
  const plate = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.18, 0.04), new THREE.MeshBasicMaterial({ color: 0xecf0f1 }));
  plate.position.set(0, 0.44, -2.53);
  const exL = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.28, 8), chromeMat);
  exL.rotation.x = Math.PI * 0.5;
  exL.position.set(-0.56, 0.28, -2.46);
  const exR = exL.clone();
  exR.position.x = 0.56;
  body.add(fBump, rBump, grille, tailPanel, plate, exL, exR);

  // Integrated recessed headlights & taillights (no box overlay duplication!)
  for (const side of [-0.68, 0.68]) {
    const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.12, 0.14), chromeMat);
    mirror.position.set(side > 0 ? 0.98 : -0.98, 0.98, 0.48);
    const hl = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.08, 12), hlMat);
    hl.rotation.x = Math.PI * 0.5;
    hl.position.set(side, 0.68, 2.43);
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.14, 0.06), tlMat);
    tl.position.set(side, 0.68, -2.43);
    body.add(mirror, hl, tl);
  }

  root.add(body);

  const frontWheels: THREE.Object3D[] = [];
  const rearWheels: THREE.Object3D[] = [];
  const r = 0.36;
  const wPos: Array<[string, number, number, boolean]> = [
    ['wheel-front-left', -0.92, 1.48, true],
    ['wheel-front-right', 0.92, 1.48, true],
    ['wheel-back-left', -0.92, -1.38, false],
    ['wheel-back-right', 0.92, -1.38, false],
  ];
  for (const [name, wx, wz, front] of wPos) {
    const wh = buildAlloyWheel(r, 0.28, name, true);
    wh.position.set(wx, r, wz);
    root.add(wh);
    if (front) frontWheels.push(wh);
    else rearWheels.push(wh);
  }
  root.add(createVehicleShadow(spec.halfW, spec.halfL));

  return {
    root,
    bodyNode: body,
    frontWheels,
    rearWheels,
    headlightMats: [hlMat],
    taillightMats: [tlMat],
    hasIntegratedLights: true,
  };
}

/**
 * Creates a visually upgraded vehicle model:
 * - Real Draco-compressed Ferrari 458 GLB for `sports` & `race`
 * - Sculpted multi-part street sportbike for `motorcycle`
 * - Classic golden El-Camino muscle coupe pickup for `truck`
 * - Metallic clearcoat PBR + grounded contact shadows on all Kenney GLB classes
 *   (including rugged `offroad` suv.glb!)
 */
export function buildRealisticVehicleModel(
  assets: LoadedAssets,
  kind: VehicleKind,
  spec: VehicleSpec,
  overridePaint?: number,
): BuiltVehicleModel | null {
  if (kind === 'sports' || kind === 'race') {
    const ferrari = buildFerrariFromGltf(
      assets,
      spec,
      overridePaint ?? (kind === 'sports' ? 0x123966 : 0xb81422),
    );
    if (ferrari) return ferrari;
  }

  if (kind === 'motorcycle') {
    return buildMotorcycleHero(overridePaint ?? pickPaint(kind), spec);
  }

  if (kind === 'truck') {
    return buildClassicPickupHero(overridePaint ?? 0xc48e1c, 0xb8301c, spec);
  }

  const model = cloneStaticModel(assets, spec.modelKey);
  if (!model) return null;
  const root = new THREE.Group();
  model.scale.setScalar(spec.scale);
  model.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(model);
  model.position.y -= box.min.y;

  const frontWheels: THREE.Object3D[] = [];
  const rearWheels: THREE.Object3D[] = [];
  let bodyNode: THREE.Object3D | null = null;
  const paint = new THREE.Color(overridePaint ?? pickPaint(kind));

  model.traverse((obj) => {
    if (obj.name.startsWith('wheel-front')) frontWheels.push(obj);
    else if (obj.name.startsWith('wheel-back')) rearWheels.push(obj);
    else if (obj.name === 'body') bodyNode = obj;

    if (!(obj as THREE.Mesh).isMesh) return;
    const mesh = obj as THREE.Mesh;
    mesh.castShadow = true;
    mesh.receiveShadow = true;

    const isWheel = mesh.name.includes('wheel') || mesh.parent?.name.includes('wheel');
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    const upgraded = mats.map((raw) => {
      if (!(raw as THREE.MeshStandardMaterial).isMeshStandardMaterial) return raw;
      const m = raw as THREE.MeshStandardMaterial;
      const nameLower = (m.name || '').toLowerCase();

      if (isWheel || nameLower.includes('tire') || nameLower.includes('rubber')) {
        return new THREE.MeshStandardMaterial({
          color: 0x191b1f,
          roughness: 0.9,
          metalness: 0.08,
        });
      }
      if (nameLower.includes('glass') || nameLower.includes('window')) {
        return new THREE.MeshPhysicalMaterial({
          color: 0x142636,
          roughness: 0.06,
          metalness: 0.9,
          clearcoat: 1.0,
        });
      }
      if (kind !== 'police' && kind !== 'ambulance' && kind !== 'firetruck' && kind !== 'taxi') {
        if (nameLower.includes('paint') || nameLower.includes('body') || (m.color.r > 0.65 && m.color.g > 0.35 && m.color.b < 0.7)) {
          return new THREE.MeshPhysicalMaterial({
            color: paint,
            roughness: 0.22,
            metalness: 0.55,
            clearcoat: 1.0,
            clearcoatRoughness: 0.07,
          });
        }
      }
      return new THREE.MeshPhysicalMaterial({
        color: m.color.clone().multiplyScalar(0.86),
        map: m.map ?? null,
        roughness: 0.26,
        metalness: 0.42,
        clearcoat: 0.85,
        clearcoatRoughness: 0.09,
      });
    });
    mesh.material = Array.isArray(mesh.material) ? upgraded : upgraded[0];
  });
  root.add(model);

  // Subtle rugged roof rack & bullbar for offroad 4x4 SUV
  if (kind === 'offroad') {
    const rackMat = new THREE.MeshStandardMaterial({ color: 0x1a1e24, roughness: 0.5, metalness: 0.75 });
    const rack = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.1, 1.9), rackMat);
    rack.position.set(0, spec.height + 0.08, -0.15);
    const bull = new THREE.Mesh(new THREE.BoxGeometry(1.65, 0.45, 0.14), rackMat);
    bull.position.set(0, 0.62, spec.halfL + 0.02);
    root.add(rack, bull);
  }

  root.add(createVehicleShadow(spec.halfW, spec.halfL));
  return {
    root,
    bodyNode,
    frontWheels,
    rearWheels,
    headlightMats: [],
    taillightMats: [],
    hasIntegratedLights: false,
  };
}
