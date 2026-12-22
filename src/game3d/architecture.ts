import * as THREE from 'three';
import { LoadedAssets } from './assetRegistry';

export interface ArchTexturePack {
  plasterDiff?: THREE.Texture;
  plasterRough?: THREE.Texture;
  woodDiff?: THREE.Texture;
  sandDiff?: THREE.Texture;
  grassDiff?: THREE.Texture;
  glassOffice: THREE.CanvasTexture;
  glassOfficeEmissive: THREE.CanvasTexture;
  glassCondo: THREE.CanvasTexture;
  glassCondoEmissive: THREE.CanvasTexture;
  palmFrond: THREE.CanvasTexture;
  palmBark: THREE.CanvasTexture;
  awningRed: THREE.CanvasTexture;
  awningTeal: THREE.CanvasTexture;
  contactAo: THREE.CanvasTexture;
  windowGlowMats: THREE.MeshStandardMaterial[];
  palmFrondGroups: THREE.Object3D[];
}

function makeRepeat(tex: THREE.Texture | undefined, rx: number, ry: number): THREE.Texture | undefined {
  if (!tex) return undefined;
  const c = tex.clone();
  c.wrapS = THREE.RepeatWrapping;
  c.wrapT = THREE.RepeatWrapping;
  c.repeat.set(rx, ry);
  c.needsUpdate = true;
  return c;
}

function createGlassFacadeMaps(
  style: 'office' | 'condo',
): { diff: THREE.CanvasTexture; emissive: THREE.CanvasTexture } {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d')!;

  const ec = document.createElement('canvas');
  ec.width = 512;
  ec.height = 512;
  const ectx = ec.getContext('2d')!;
  ectx.fillStyle = '#000000';
  ectx.fillRect(0, 0, 512, 512);

  if (style === 'office') {
    ctx.fillStyle = '#1d3244';
    ctx.fillRect(0, 0, 512, 512);
    for (let y = 0; y < 512; y += 64) {
      // Horizontal architectural aluminum spandrel band
      ctx.fillStyle = '#9aa8b6';
      ctx.fillRect(0, y, 512, 10);
      ctx.fillStyle = '#6f7e8e';
      ctx.fillRect(0, y + 10, 512, 3);
      for (let x = 0; x < 512; x += 48) {
        const shade = Math.random();
        const grad = ctx.createLinearGradient(x, y + 13, x + 44, y + 60);
        if (shade > 0.65) {
          grad.addColorStop(0, '#5a8ab0');
          grad.addColorStop(0.55, '#2b5272');
          grad.addColorStop(1, '#193247');
        } else {
          grad.addColorStop(0, '#3e6d92');
          grad.addColorStop(1, '#172c3f');
        }
        ctx.fillStyle = grad;
        ctx.fillRect(x + 3, y + 13, 42, 48);

        // Subtle interior venetian blind hint
        if (shade > 0.45) {
          ctx.fillStyle = 'rgba(220,232,242,0.16)';
          ctx.fillRect(x + 3, y + 13, 42, 16);
        }
        // Subtle vertical mullion
        ctx.fillStyle = '#25313d';
        ctx.fillRect(x, y + 10, 3, 54);

        // Emissive warm office glow for dusk/night
        if (shade > 0.62) {
          ectx.fillStyle = shade > 0.84 ? '#ffe4ad' : '#d6b078';
          ectx.fillRect(x + 4, y + 15, 40, 44);
        }
      }
    }
  } else {
    // Sunlit Miami luxury condo windows & sliding doors
    ctx.fillStyle = '#e7e2d9';
    ctx.fillRect(0, 0, 512, 512);
    for (let y = 0; y < 512; y += 128) {
      // Concrete slab band
      ctx.fillStyle = '#f2efe9';
      ctx.fillRect(0, y, 512, 22);
      ctx.fillStyle = '#c8c2b7';
      ctx.fillRect(0, y + 22, 512, 6);
      for (let x = 0; x < 512; x += 128) {
        const g = ctx.createLinearGradient(x + 14, y + 30, x + 114, y + 124);
        g.addColorStop(0, '#4f7f9e');
        g.addColorStop(0.5, '#274d68');
        g.addColorStop(1, '#1a3347');
        ctx.fillStyle = g;
        ctx.fillRect(x + 14, y + 30, 100, 96);

        // Sliding door vertical divider & cream drape hint
        ctx.fillStyle = '#d9dee2';
        ctx.fillRect(x + 62, y + 30, 4, 96);
        ctx.fillStyle = 'rgba(245,238,225,0.28)';
        ctx.fillRect(x + 14, y + 30, 16, 96);
        ctx.fillRect(x + 98, y + 30, 16, 96);

        if (Math.random() > 0.55) {
          ectx.fillStyle = Math.random() > 0.5 ? '#ffdfaa' : '#f2b872';
          ectx.fillRect(x + 16, y + 32, 96, 92);
        }
      }
    }
  }

  const diff = new THREE.CanvasTexture(c);
  diff.colorSpace = THREE.SRGBColorSpace;
  diff.wrapS = THREE.RepeatWrapping;
  diff.wrapT = THREE.RepeatWrapping;

  const emissive = new THREE.CanvasTexture(ec);
  emissive.colorSpace = THREE.SRGBColorSpace;
  emissive.wrapS = THREE.RepeatWrapping;
  emissive.wrapT = THREE.RepeatWrapping;

  return { diff, emissive };
}

function createPalmFrondTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 512;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, 256, 512);

  // Central arching woody spine
  ctx.strokeStyle = '#3f5722';
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.moveTo(128, 512);
  ctx.lineTo(128, 12);
  ctx.stroke();

  // Dense individual palm leaflets fanning outward cleanly
  const count = 34;
  for (let i = 0; i < count; i++) {
    const t = i / (count - 1);
    const y = 492 - t * 468;
    const envelope = Math.sin(Math.pow(t, 0.72) * Math.PI);
    const len = envelope * 116 + 14;
    const droop = 16 + t * 34;
    const gVal = Math.floor(78 + (1 - t * 0.35) * 44 + (i % 3) * 7);
    const rVal = Math.floor(32 + t * 18);
    ctx.strokeStyle = `rgb(${rVal}, ${gVal}, ${20 + Math.floor(t * 10)})`;
    ctx.lineWidth = Math.max(4, 11 - t * 4.5);
    ctx.lineCap = 'round';

    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(128, y);
      ctx.quadraticCurveTo(128 + side * len * 0.56, y - droop * 0.45, 128 + side * len, y + droop * 0.45);
      ctx.stroke();
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createPalmBarkTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 512;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#7c6e5c';
  ctx.fillRect(0, 0, 256, 512);
  for (let y = 0; y < 512; y += 16) {
    ctx.fillStyle = y % 32 === 0 ? '#655848' : '#8b7b66';
    ctx.fillRect(0, y, 256, 8);
    ctx.fillStyle = 'rgba(42,35,28,0.45)';
    ctx.fillRect(0, y + 7, 256, 3);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 3);
  return tex;
}

function createAwningTexture(stripeHex: string, creamHex = '#f1ece2'): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  for (let x = 0; x < 256; x += 32) {
    ctx.fillStyle = (x / 32) % 2 === 0 ? stripeHex : creamHex;
    ctx.fillRect(x, 0, 32, 128);
  }
  // Subtle lower sun fade & hem shadow
  const g = ctx.createLinearGradient(0, 0, 0, 128);
  g.addColorStop(0, 'rgba(0,0,0,0.08)');
  g.addColorStop(0.85, 'rgba(0,0,0,0.02)');
  g.addColorStop(1, 'rgba(0,0,0,0.28)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 128);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

function createContactAoTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(64, 64, 6, 64, 64, 62);
  g.addColorStop(0, 'rgba(10, 14, 20, 0.56)');
  g.addColorStop(0.55, 'rgba(10, 14, 20, 0.28)');
  g.addColorStop(1, 'rgba(10, 14, 20, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createArchSignTexture(
  title: string,
  subtitle: string,
  bg: string,
  fg: string,
  accent: string,
): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 144;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 512, 144);
  ctx.strokeStyle = accent;
  ctx.lineWidth = 6;
  ctx.strokeRect(8, 8, 496, 128);
  ctx.fillStyle = fg;
  ctx.font = '800 50px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(title, 256, subtitle ? 56 : 74);
  if (subtitle) {
    ctx.fillStyle = accent;
    ctx.font = '700 22px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(subtitle, 256, 106);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createArchTexturePack(assets: LoadedAssets): ArchTexturePack {
  const office = createGlassFacadeMaps('office');
  const condo = createGlassFacadeMaps('condo');
  return {
    plasterDiff: assets.textures.get('tex_plaster_diff'),
    plasterRough: assets.textures.get('tex_plaster_rough'),
    woodDiff: assets.textures.get('tex_wood_diff'),
    sandDiff: assets.textures.get('tex_sand_diff'),
    grassDiff: assets.textures.get('tex_grass_diff'),
    glassOffice: office.diff,
    glassOfficeEmissive: office.emissive,
    glassCondo: condo.diff,
    glassCondoEmissive: condo.emissive,
    palmFrond: createPalmFrondTexture(),
    palmBark: createPalmBarkTexture(),
    awningRed: createAwningTexture('#9e2b25', '#efe8db'),
    awningTeal: createAwningTexture('#1b6d75', '#f0ede4'),
    contactAo: createContactAoTexture(),
    windowGlowMats: [],
    palmFrondGroups: [],
  };
}

export function addGroundAo(pack: ArchTexturePack, parent: THREE.Group, x: number, y: number, z: number, w: number, d: number, opacity = 0.55): void {
  const mat = new THREE.MeshBasicMaterial({
    map: pack.contactAo,
    transparent: true,
    opacity,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat);
  m.rotation.x = -Math.PI * 0.5;
  m.position.set(x, y + 0.015, z);
  parent.add(m);
}

/**
 * Curved realistic coconut/royal palm tree with ringed bark trunk,
 * coconuts, and 12 arched drooping feather-frond blades.
 */
export function buildPalmTree(
  pack: ArchTexturePack,
  height = 9.5,
  leanX = 1.2,
  leanZ = 0.6,
): THREE.Group {
  const g = new THREE.Group();

  const p0 = new THREE.Vector3(0, 0, 0);
  const p1 = new THREE.Vector3(leanX * 0.35, height * 0.38, leanZ * 0.3);
  const p2 = new THREE.Vector3(leanX * 0.85, height * 0.72, leanZ * 0.8);
  const p3 = new THREE.Vector3(leanX, height, leanZ);
  const curve = new THREE.CatmullRomCurve3([p0, p1, p2, p3]);

  const trunkGeo = new THREE.TubeGeometry(curve, 12, 0.24, 8, false);
  // Subtle natural taper from base to crown
  const pos = trunkGeo.attributes.position as THREE.BufferAttribute;
  const v = new THREE.Vector3();
  const cPt = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const t = Math.max(0, Math.min(1, v.y / height));
    curve.getPointAt(t, cPt);
    const scale = 1.48 - t * 0.72;
    v.sub(cPt).multiplyScalar(scale).add(cPt);
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  trunkGeo.computeVertexNormals();

  const trunkMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: pack.palmBark,
    roughness: 0.92,
    metalness: 0.02,
  });
  const trunk = new THREE.Mesh(trunkGeo, trunkMat);
  trunk.castShadow = true;
  trunk.receiveShadow = true;
  g.add(trunk);

  // Frond crown group (animated with gentle coastal breeze!)
  const crown = new THREE.Group();
  crown.position.copy(p3);

  const frondMat = new THREE.MeshStandardMaterial({
    map: pack.palmFrond,
    alphaTest: 0.32,
    side: THREE.DoubleSide,
    roughness: 0.72,
    metalness: 0.02,
  });

  // Build horizontal outward-sweeping palm frond curving UP then gracefully DROOPING DOWN
  // (t clamped strictly to [0,1] to guarantee zero NaN positions!)
  const makeFrondGeo = (len: number, width: number, archLift: number, tipDrop: number) => {
    const geo = new THREE.PlaneGeometry(width, len, 2, 8);
    geo.rotateX(-Math.PI * 0.5); // now extends along -Z
    geo.translate(0, 0, -len * 0.5);
    const fp = geo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < fp.count; i++) {
      const z = fp.getZ(i);
      const x = fp.getX(i);
      const t = Math.max(0, Math.min(1, -z / len));
      // Graceful arching silhouette: lift near crown, sweep horizontally, droop tips sharply
      const yCurve = Math.sin(t * Math.PI * 0.85) * archLift - t * t * tipDrop;
      // Subtle natural V-fold across leaflet width
      const vFold = -Math.abs(x / (width * 0.5)) * 0.24;
      fp.setY(i, yCurve + vFold);
    }
    geo.computeVertexNormals();
    geo.computeBoundingSphere();
    return geo;
  };

  const upperGeo = makeFrondGeo(4.4, 2.0, 1.35, 1.15);
  const midGeo = makeFrondGeo(5.3, 2.3, 0.9, 2.15);
  const lowerGeo = makeFrondGeo(5.0, 2.15, 0.35, 2.95);

  for (let i = 0; i < 5; i++) {
    const angle = (i / 5) * Math.PI * 2 + 0.15;
    const f = new THREE.Mesh(upperGeo, frondMat);
    f.rotation.y = angle;
    f.rotation.z = (i % 2 === 0 ? 1 : -1) * 0.08;
    f.castShadow = true;
    crown.add(f);
  }
  for (let i = 0; i < 6; i++) {
    const angle = (i / 6) * Math.PI * 2 + 0.45;
    const f = new THREE.Mesh(midGeo, frondMat);
    f.rotation.y = angle;
    f.position.y = -0.1;
    f.castShadow = true;
    crown.add(f);
  }
  for (let i = 0; i < 5; i++) {
    const angle = (i / 5) * Math.PI * 2 + 0.8;
    const f = new THREE.Mesh(lowerGeo, frondMat);
    f.rotation.y = angle;
    f.position.y = -0.22;
    f.castShadow = true;
    crown.add(f);
  }

  // Cluster of coconuts tucked beneath crown
  const cocoMat = new THREE.MeshStandardMaterial({ color: 0x4f3923, roughness: 0.85 });
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2;
    const c = new THREE.Mesh(new THREE.SphereGeometry(0.16, 7, 7), cocoMat);
    c.position.set(Math.cos(a) * 0.25, -0.25, Math.sin(a) * 0.25);
    crown.add(c);
  }

  g.add(crown);
  pack.palmFrondGroups.push(crown);
  addGroundAo(pack, g, 0, 0, 0, 4.2, 4.2, 0.36);
  return g;
}

/**
 * Lush tropical shrub / hedge cluster with subtle coral bougainvillea blooms.
 */
export function buildTropicalShrub(scale = 1, withFlowers = false): THREE.Group {
  const g = new THREE.Group();
  const greens = [0x2a5c32, 0x346f3b, 0x224b29];
  for (let i = 0; i < 5; i++) {
    const m = new THREE.Mesh(
      new THREE.DodecahedronGeometry(0.55 + (i % 2) * 0.18, 1),
      new THREE.MeshStandardMaterial({ color: greens[i % greens.length], roughness: 0.86 }),
    );
    const a = (i / 5) * Math.PI * 2;
    m.position.set(Math.cos(a) * 0.38, 0.35 + (i % 2) * 0.18, Math.sin(a) * 0.38);
    m.scale.set(1.2, 0.78, 1.1);
    m.castShadow = true;
    m.receiveShadow = true;
    g.add(m);
  }
  if (withFlowers) {
    const bloomMat = new THREE.MeshStandardMaterial({ color: 0xc93b6b, roughness: 0.65 });
    for (let i = 0; i < 4; i++) {
      const b = new THREE.Mesh(new THREE.DodecahedronGeometry(0.16, 0), bloomMat);
      b.position.set((i - 1.5) * 0.32, 0.65 + (i % 2) * 0.15, (i % 2 === 0 ? 1 : -1) * 0.25);
      g.add(b);
    }
  }
  g.scale.setScalar(scale);
  return g;
}

/**
 * Sleek coastal motor yacht for the Bayside marina pier (photo #1 & #6).
 */
export function buildYacht(scale = 1, hullColor = 0xf2f4f7): THREE.Group {
  const g = new THREE.Group();
  const hullMat = new THREE.MeshPhysicalMaterial({
    color: hullColor,
    roughness: 0.18,
    metalness: 0.1,
    clearcoat: 1.0,
    clearcoatRoughness: 0.06,
  });
  const stripeMat = new THREE.MeshStandardMaterial({ color: 0x183c5e, roughness: 0.28, metalness: 0.25 });
  const deckMat = new THREE.MeshStandardMaterial({ color: 0xb68d5c, roughness: 0.75 });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x152d3e,
    roughness: 0.08,
    metalness: 0.85,
    clearcoat: 1.0,
  });

  // Tapered extruded hull silhouette
  const shape = new THREE.Shape();
  shape.moveTo(-2.1, -6.5);
  shape.lineTo(2.1, -6.5);
  shape.lineTo(2.3, 1.5);
  shape.quadraticCurveTo(1.8, 6.2, 0, 7.6);
  shape.quadraticCurveTo(-1.8, 6.2, -2.3, 1.5);
  shape.closePath();

  const hullGeo = new THREE.ExtrudeGeometry(shape, { depth: 1.9, bevelEnabled: true, bevelThickness: 0.18, bevelSize: 0.14, bevelSegments: 2 });
  hullGeo.rotateX(-Math.PI * 0.5);
  const hull = new THREE.Mesh(hullGeo, hullMat);
  hull.position.y = -0.3;
  hull.castShadow = true;

  const deck = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.14, 10.6), deckMat);
  deck.position.set(0, 1.72, -0.8);

  const waterline = new THREE.Mesh(new THREE.BoxGeometry(4.45, 0.35, 11.4), stripeMat);
  waterline.position.set(0, 0.35, -0.6);

  const cabin = new THREE.Mesh(new THREE.BoxGeometry(3.2, 1.55, 5.6), hullMat);
  cabin.position.set(0, 2.5, -1.2);
  const winBand = new THREE.Mesh(new THREE.BoxGeometry(3.3, 0.72, 4.8), glassMat);
  winBand.position.set(0, 2.65, -0.8);

  const flybridge = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.95, 3.2), hullMat);
  flybridge.position.set(0, 3.65, -1.7);
  const arch = new THREE.Mesh(new THREE.BoxGeometry(2.8, 1.1, 0.35), hullMat);
  arch.position.set(0, 4.15, -2.9);

  g.add(hull, deck, waterline, cabin, winBand, flybridge, arch);
  g.scale.setScalar(scale);
  return g;
}

/**
 * Wooden utility pole with crossarms & insulators for authentic Florida Keys streets (photo #3 & #7).
 */
export function buildUtilityPole(pack: ArchTexturePack): THREE.Group {
  const g = new THREE.Group();
  const woodMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: pack.woodDiff,
    roughness: 0.92,
  });
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.2, 10.5, 8), woodMat);
  pole.position.y = 5.25;
  pole.castShadow = true;
  const cross1 = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.18, 0.18), woodMat);
  cross1.position.y = 9.4;
  const cross2 = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.16, 0.16), woodMat);
  cross2.position.y = 8.4;
  const insMat = new THREE.MeshStandardMaterial({ color: 0xc2d1d9, roughness: 0.3 });
  for (const ix of [-1.3, 0, 1.3]) {
    const ins = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 0.24, 6), insMat);
    ins.position.set(ix, 9.6, 0);
    g.add(ins);
  }
  g.add(pole, cross1, cross2);
  addGroundAo(pack, g, 0, 0, 0, 1.8, 1.8, 0.35);
  return g;
}

export function buildSaggingWire(a: THREE.Vector3, b: THREE.Vector3, sag = 0.75): THREE.Line {
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i <= 10; i++) {
    const t = i / 10;
    const p = new THREE.Vector3().lerpVectors(a, b, t);
    p.y -= Math.sin(t * Math.PI) * sag;
    pts.push(p);
  }
  const geo = new THREE.BufferGeometry().setFromPoints(pts);
  return new THREE.Line(geo, new THREE.LineBasicMaterial({ color: 0x1b2026 }));
}

function makePlasterMat(pack: ArchTexturePack, color: number, rx = 2, ry = 2): THREE.MeshStandardMaterial {
  const opts: THREE.MeshStandardMaterialParameters = {
    color,
    roughness: 0.86,
    metalness: 0.03,
  };
  const map = makeRepeat(pack.plasterDiff, rx, ry);
  const rough = makeRepeat(pack.plasterRough, rx, ry);
  if (map) opts.map = map;
  if (rough) opts.roughnessMap = rough;
  return new THREE.MeshStandardMaterial(opts);
}

function makeGlassMat(pack: ArchTexturePack, style: 'office' | 'condo', rx = 2, ry = 2): THREE.MeshStandardMaterial {
  const srcDiff = style === 'office' ? pack.glassOffice : pack.glassCondo;
  const srcEm = style === 'office' ? pack.glassOfficeEmissive : pack.glassCondoEmissive;
  const m = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: makeRepeat(srcDiff, rx, ry),
    emissive: new THREE.Color(0xffcc88),
    emissiveMap: makeRepeat(srcEm, rx, ry),
    emissiveIntensity: 0.06,
    metalness: style === 'office' ? 0.62 : 0.25,
    roughness: style === 'office' ? 0.22 : 0.48,
  });
  pack.windowGlowMats.push(m);
  return m;
}

/**
 * Modern Limestone & Glass Coastal Police HQ (replaces pastel purple Kenney block!)
 */
export function buildPoliceHQ(pack: ArchTexturePack): THREE.Group {
  const g = new THREE.Group();
  const stoneMat = makePlasterMat(pack, 0xd8d5ce, 3, 2);
  const darkTrim = new THREE.MeshStandardMaterial({ color: 0x1b2838, roughness: 0.45, metalness: 0.45 });
  const glassMat = makeGlassMat(pack, 'office', 2, 1.5);

  // Main modern massing
  const body = new THREE.Mesh(new THREE.BoxGeometry(19, 14, 15), stoneMat);
  body.position.y = 7;
  body.castShadow = true;
  body.receiveShadow = true;
  g.add(body);

  // Recessed glass curtain wall facade wrapping front & side
  const frontGlass = new THREE.Mesh(new THREE.BoxGeometry(14.5, 10.5, 0.4), glassMat);
  frontGlass.position.set(0, 7.2, 7.45);
  const sideGlass = new THREE.Mesh(new THREE.BoxGeometry(0.4, 10.5, 11.2), glassMat);
  sideGlass.position.set(9.45, 7.2, 0);
  g.add(frontGlass, sideGlass);

  // Roof cornice & dark aluminum fascia
  const roof = new THREE.Mesh(new THREE.BoxGeometry(19.8, 0.85, 15.8), darkTrim);
  roof.position.y = 14.3;
  const mech = new THREE.Mesh(new THREE.BoxGeometry(8, 2.1, 6), stoneMat);
  mech.position.set(-2, 15.6, -2);
  g.add(roof, mech);

  // Cantilevered civic entrance canopy facing East/South plaza
  const canopy = new THREE.Mesh(new THREE.BoxGeometry(12, 0.65, 5.2), darkTrim);
  canopy.position.set(0, 4.2, 9.8);
  canopy.castShadow = true;
  for (const cx of [-4.8, 4.8]) {
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.28, 4.2, 10), stoneMat);
    col.position.set(cx, 2.1, 11.8);
    g.add(col);
  }
  g.add(canopy);

  // Illuminated rooftop precinct signage raised clearly above entrance canopy
  const sign = new THREE.Mesh(
    new THREE.BoxGeometry(10.6, 2.35, 0.45),
    new THREE.MeshStandardMaterial({
      map: createArchSignTexture('POLICE DEPT', 'BAYSIDE PRECINCT 04', '#0b1e36', '#f5f8fc', '#4da6ff'),
      roughness: 0.35,
      emissive: new THREE.Color(0x0b1e36),
      emissiveIntensity: 0.4,
    }),
  );
  sign.position.set(0, 12.6, 7.85);
  g.add(sign);

  // Planter beds flanking entrance
  for (const px of [-7.4, 7.4]) {
    const bed = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.7, 2.2), stoneMat);
    bed.position.set(px, 0.35, 9.2);
    const bush = buildTropicalShrub(0.9, false);
    bush.position.set(px, 0.7, 9.2);
    g.add(bed, bush);
  }

  addGroundAo(pack, g, 0, 0, 1, 24, 22, 0.52);
  return g;
}

/**
 * Multi-level open concrete parking structure beside Police HQ.
 */
export function buildParkingDeck(pack: ArchTexturePack): THREE.Group {
  const g = new THREE.Group();
  const conc = makePlasterMat(pack, 0xbab6ae, 2, 1);
  const darkCore = new THREE.MeshStandardMaterial({ color: 0x1a1f24, roughness: 0.92 });
  const core = new THREE.Mesh(new THREE.BoxGeometry(13.2, 7.6, 11.2), darkCore);
  core.position.y = 3.8;
  g.add(core);

  for (const y of [0.35, 3.8, 7.4, 10.6]) {
    const slab = new THREE.Mesh(new THREE.BoxGeometry(15.2, 0.72, 13.0), conc);
    slab.position.y = y;
    slab.castShadow = true;
    slab.receiveShadow = true;
    g.add(slab);
    if (y > 0.5) {
      const parapet = new THREE.Mesh(new THREE.BoxGeometry(15.3, 1.05, 0.45), conc);
      parapet.position.set(0, y + 0.85, 6.35);
      g.add(parapet);
    }
  }
  for (const px of [-7.1, -2.4, 2.4, 7.1]) {
    for (const pz of [-6.0, 6.0]) {
      const p = new THREE.Mesh(new THREE.BoxGeometry(0.65, 10.6, 0.65), conc);
      p.position.set(px, 5.3, pz);
      g.add(p);
    }
  }
  const sign = new THREE.Mesh(
    new THREE.BoxGeometry(4.2, 1.1, 0.3),
    new THREE.MeshStandardMaterial({
      map: createArchSignTexture('PARKING', 'PUBLIC DECK', '#1b2634', '#f8fafc', '#f4b942'),
      roughness: 0.45,
    }),
  );
  sign.position.set(0, 4.9, 6.6);
  g.add(sign);
  addGroundAo(pack, g, 0, 0, 0, 19, 17, 0.48);
  return g;
}

/**
 * Iconic Miami Luxury Condo Tower with real 3D projecting balconies & tinted glass railings (photo #2 & #6).
 */
export function buildMiamiCondoTower(
  pack: ArchTexturePack,
  width = 18,
  depth = 16,
  floors = 6,
  tint = 0xeee9df,
): THREE.Group {
  const g = new THREE.Group();
  const floorH = 3.55;
  const totalH = floors * floorH;
  const stucco = makePlasterMat(pack, tint, 2, floors * 0.5);
  const condoGlass = makeGlassMat(pack, 'condo', width / 7, floors * 0.7);
  const railMat = new THREE.MeshPhysicalMaterial({
    color: 0x6ea7c2,
    transparent: true,
    opacity: 0.52,
    roughness: 0.12,
    metalness: 0.4,
  });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0xf6f3ee, roughness: 0.65 });

  // Core building tower with recessed windows
  const core = new THREE.Mesh(new THREE.BoxGeometry(width, totalH, depth), condoGlass);
  core.position.y = totalH * 0.5;
  core.castShadow = true;
  core.receiveShadow = true;
  g.add(core);

  // Solid architectural vertical corner piers
  const pierW = 2.2;
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const pier = new THREE.Mesh(new THREE.BoxGeometry(pierW, totalH + 0.6, pierW), stucco);
      pier.position.set(sx * (width * 0.5 - pierW * 0.35), (totalH + 0.6) * 0.5, sz * (depth * 0.5 - pierW * 0.35));
      pier.castShadow = true;
      g.add(pier);
    }
  }

  // Real projecting 3D wraparound balconies per floor!
  for (let i = 1; i <= floors; i++) {
    const by = i * floorH;
    const slab = new THREE.Mesh(new THREE.BoxGeometry(width + 2.4, 0.38, depth + 2.4), trimMat);
    slab.position.y = by;
    slab.castShadow = true;
    slab.receiveShadow = true;
    g.add(slab);

    if (i < floors) {
      const railF = new THREE.Mesh(new THREE.BoxGeometry(width + 2.2, 0.95, 0.14), railMat);
      railF.position.set(0, by + 0.65, depth * 0.5 + 1.1);
      const railB = railF.clone();
      railB.position.z = -(depth * 0.5 + 1.1);
      const railL = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.95, depth + 2.2), railMat);
      railL.position.set(-(width * 0.5 + 1.1), by + 0.65, 0);
      const railR = railL.clone();
      railR.position.x = width * 0.5 + 1.1;
      g.add(railF, railB, railL, railR);
    }
  }

  // Penthouse crown & mechanical shade pergola
  const pent = new THREE.Mesh(new THREE.BoxGeometry(width * 0.62, 3.2, depth * 0.62), stucco);
  pent.position.y = totalH + 1.6;
  pent.castShadow = true;
  const crownCap = new THREE.Mesh(new THREE.BoxGeometry(width * 0.68, 0.45, depth * 0.68), trimMat);
  crownCap.position.y = totalH + 3.3;
  g.add(pent, crownCap);

  addGroundAo(pack, g, 0, 0, 0, width + 7, depth + 7, 0.54);
  return g;
}

/**
 * Authentic Florida Keys coastal storefront strip with striped awnings & real signage (photo #5 & #7!).
 */
export function buildKeysStorefront(
  pack: ArchTexturePack,
  title: string,
  subtitle: string,
  wallTint: number,
  awningStyle: 'red' | 'teal',
  signBg: string,
  signAccent: string,
): THREE.Group {
  const g = new THREE.Group();
  const wallMat = makePlasterMat(pack, wallTint, 2.5, 1.2);
  const woodMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: makeRepeat(pack.woodDiff, 2, 1),
    roughness: 0.88,
  });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x203747,
    roughness: 0.14,
    metalness: 0.65,
    clearcoat: 1.0,
  });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0xf4efe6, roughness: 0.7 });

  const body = new THREE.Mesh(new THREE.BoxGeometry(16, 5.4, 10.5), wallMat);
  body.position.y = 2.7;
  body.castShadow = true;
  body.receiveShadow = true;
  g.add(body);

  // Coastal parapet roofline & trim band
  const cornice = new THREE.Mesh(new THREE.BoxGeometry(16.6, 0.55, 11.1), trimMat);
  cornice.position.y = 5.55;
  const acUnit = new THREE.Mesh(
    new THREE.BoxGeometry(2.1, 1.15, 1.6),
    new THREE.MeshStandardMaterial({ color: 0xaab0b5, roughness: 0.6, metalness: 0.3 }),
  );
  acUnit.position.set(-4.2, 6.2, -1.5);
  g.add(cornice, acUnit);

  // Recessed glass storefront windows & wood door
  for (const wx of [-4.6, 4.6]) {
    const win = new THREE.Mesh(new THREE.BoxGeometry(4.2, 2.4, 0.25), glassMat);
    win.position.set(wx, 2.1, 5.25);
    const frame = new THREE.Mesh(new THREE.BoxGeometry(4.45, 2.65, 0.18), trimMat);
    frame.position.set(wx, 2.1, 5.18);
    g.add(frame, win);
  }
  const door = new THREE.Mesh(new THREE.BoxGeometry(1.7, 2.7, 0.25), woodMat);
  door.position.set(0, 1.35, 5.26);
  g.add(door);

  // Iconic sloped striped fabric awning (photo #5 & #7!)
  const awningTex = awningStyle === 'red' ? pack.awningRed : pack.awningTeal;
  const awning = new THREE.Mesh(
    new THREE.BoxGeometry(15.6, 0.18, 3.2),
    new THREE.MeshStandardMaterial({ map: awningTex, roughness: 0.85 }),
  );
  awning.position.set(0, 3.85, 6.6);
  awning.rotation.x = 0.28;
  awning.castShadow = true;
  g.add(awning);

  // Timber porch columns & concrete deck
  const deck = new THREE.Mesh(new THREE.BoxGeometry(16.4, 0.3, 3.2), trimMat);
  deck.position.set(0, 0.15, 6.75);
  g.add(deck);
  for (const px of [-7.2, -2.5, 2.5, 7.2]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.24, 3.45, 0.24), woodMat);
    post.position.set(px, 1.85, 7.9);
    g.add(post);
  }

  // Painted vintage coastal fascia sign above awning
  const sign = new THREE.Mesh(
    new THREE.BoxGeometry(6.8, 1.85, 0.32),
    new THREE.MeshStandardMaterial({
      map: createArchSignTexture(title, subtitle, signBg, '#fff8ed', signAccent),
      roughness: 0.48,
    }),
  );
  sign.position.set(0, 4.95, 5.55);
  g.add(sign);

  addGroundAo(pack, g, 0, 0, 1.8, 20, 16, 0.46);
  return g;
}

/**
 * Modern Bay Fuel Service Station Canopy + Stainless Pumps + Bollards.
 */
export function buildFuelStation(pack: ArchTexturePack): THREE.Group {
  const g = new THREE.Group();
  const roofMat = new THREE.MeshStandardMaterial({ color: 0xf0ede6, roughness: 0.38, metalness: 0.18 });
  const accentMat = new THREE.MeshStandardMaterial({ color: 0xb92e28, roughness: 0.35, metalness: 0.22 });
  const steelMat = new THREE.MeshStandardMaterial({ color: 0xbfc5cb, roughness: 0.32, metalness: 0.72 });
  const soffitLight = new THREE.MeshBasicMaterial({ color: 0xfff6dc });

  const canopy = new THREE.Mesh(new THREE.BoxGeometry(15.6, 0.85, 9.6), roofMat);
  canopy.position.set(0, 5.5, 0);
  canopy.castShadow = true;
  const band = new THREE.Mesh(new THREE.BoxGeometry(15.8, 0.42, 9.8), accentMat);
  band.position.set(0, 5.25, 0);
  g.add(canopy, band);

  // Soffit LED panel strips
  for (const lx of [-3.6, 0, 3.6]) {
    const strip = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.08, 6.2), soffitLight);
    strip.position.set(lx, 5.04, 0);
    g.add(strip);
  }

  for (const px of [-5.8, 5.8]) {
    const col = new THREE.Mesh(new THREE.BoxGeometry(0.65, 5.1, 0.65), roofMat);
    col.position.set(px, 2.55, 0);
    col.castShadow = true;
    g.add(col);
  }

  // Pump islands with protective yellow bollards
  const bollardMat = new THREE.MeshStandardMaterial({ color: 0xdca52a, roughness: 0.5 });
  for (const px of [-2.8, 2.8]) {
    const island = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.22, 4.4), new THREE.MeshStandardMaterial({ color: 0xa6a39b, roughness: 0.9 }));
    island.position.set(px, 0.11, 0);
    const pump = new THREE.Mesh(new THREE.BoxGeometry(1.15, 2.25, 0.85), roofMat);
    pump.position.set(px, 1.25, 0);
    pump.castShadow = true;
    const screen = new THREE.Mesh(
      new THREE.BoxGeometry(0.78, 0.46, 0.9),
      new THREE.MeshStandardMaterial({ color: 0x10212b, emissive: 0x2689a3, emissiveIntensity: 0.55 }),
    );
    screen.position.set(px, 1.72, 0);
    const topBar = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.35, 0.92), accentMat);
    topBar.position.set(px, 2.35, 0);
    const b1 = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.95, 8), bollardMat);
    b1.position.set(px, 0.55, 1.9);
    const b2 = b1.clone();
    b2.position.z = -1.9;
    g.add(island, pump, screen, topBar, b1, b2);
  }

  const sign = new THREE.Mesh(
    new THREE.BoxGeometry(6.8, 1.35, 0.28),
    new THREE.MeshStandardMaterial({
      map: createArchSignTexture('BAY FUEL', 'OPEN 24 HOURS', '#9e2620', '#fffaf0', '#f4b942'),
      roughness: 0.38,
    }),
  );
  sign.position.set(0, 5.55, 4.95);
  g.add(sign);

  // Subtle stainless steel trim rails along curb
  const curbRail = new THREE.Mesh(new THREE.BoxGeometry(14, 0.12, 0.12), steelMat);
  curbRail.position.set(0, 5.05, 4.5);
  g.add(curbRail);

  addGroundAo(pack, g, 0, 0, 0, 17, 11, 0.36);
  return g;
}

/**
 * Wooden Coastal Marina Pier with pilings, cleats, sandy beach umbrellas & moored yachts (photo #1 & #6).
 */
export function buildMarinaAndBeach(pack: ArchTexturePack): THREE.Group {
  const g = new THREE.Group();
  const woodMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: makeRepeat(pack.woodDiff, 2, 8),
    roughness: 0.9,
  });
  const sandMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: makeRepeat(pack.sandDiff, 10, 4),
    roughness: 0.95,
  });
  const pilingMat = new THREE.MeshStandardMaterial({ color: 0x5c4c3c, roughness: 0.95 });

  // White sandy coastal beach along North waterfront edge facing the turquoise bay & skyline!
  const beach = new THREE.Mesh(new THREE.BoxGeometry(190, 0.9, 26), sandMat);
  beach.position.set(0, -0.55, -108);
  beach.receiveShadow = true;
  g.add(beach);

  // Beach cabanas / striped umbrellas & loungers (photo #6!)
  const umbrellaColors = [0xf4f0e8, 0x1b7c8a, 0xc94a38, 0xf4f0e8, 0x2f6fa3];
  for (let i = 0; i < 6; i++) {
    const ux = -66 + i * 16 + (i > 2 ? 26 : 0);
    const uz = -110 - (i % 2) * 4;
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 2.7, 6), pilingMat);
    pole.position.set(ux, 1.15, uz);
    const top = new THREE.Mesh(
      new THREE.ConeGeometry(2.15, 0.85, 8),
      new THREE.MeshStandardMaterial({ color: umbrellaColors[i % umbrellaColors.length], roughness: 0.78 }),
    );
    top.position.set(ux, 2.5, uz);
    top.castShadow = true;
    const chair = new THREE.Mesh(
      new THREE.BoxGeometry(0.95, 0.35, 1.85),
      new THREE.MeshStandardMaterial({ color: 0xf4f0e8, roughness: 0.72 }),
    );
    chair.position.set(ux + 1.1, 0.1, uz + 0.5);
    g.add(pole, top, chair);
  }

  // Wooden marina pier extending North straight out from Bayside Avenue into the turquoise bay!
  const pierDeck = new THREE.Mesh(new THREE.BoxGeometry(8.2, 0.45, 44), woodMat);
  pierDeck.position.set(0, 0.25, -124);
  pierDeck.receiveShadow = true;
  pierDeck.castShadow = true;
  g.add(pierDeck);

  // Pier wooden pilings standing in the bay
  for (let pz = -104; pz >= -144; pz -= 8) {
    for (const px of [-3.9, 3.9]) {
      const piling = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.32, 4.2, 8), pilingMat);
      piling.position.set(px, -0.45, pz);
      g.add(piling);
    }
  }

  // Moored luxury yachts gently framing the pier (photo #1!)
  const y1 = buildYacht(1.05, 0xf3f5f8);
  y1.position.set(-12, -1.35, -128);
  y1.rotation.y = Math.PI * 0.42;
  const y2 = buildYacht(0.85, 0xd9e4ed);
  y2.position.set(13, -1.35, -135);
  y2.rotation.y = -Math.PI * 0.38;
  const y3 = buildYacht(1.25, 0xf6f6f4);
  y3.position.set(42, -1.35, -132);
  y3.rotation.y = Math.PI * 0.18;
  g.add(y1, y2, y3);

  // Coastal palms lining the waterfront beach
  const beachPalms: Array<[number, number, number]> = [
    [-76, -104, 10.5],
    [-48, -105, 9.2],
    [-22, -104, 11.2],
    [22, -104, 10.8],
    [52, -105, 9.6],
    [76, -104, 10.2],
  ];
  beachPalms.forEach(([px, pz, h], idx) => {
    const p = buildPalmTree(pack, h, (idx % 2 === 0 ? 1 : -1) * 1.4, -0.9);
    p.position.set(px, -0.1, pz);
    g.add(p);
  });

  return g;
}
