import * as THREE from 'three';
import { WeatherMode } from './types';

export interface AtmosphereController {
  group: THREE.Group;
  skyMesh: THREE.Mesh;
  oceanMesh: THREE.Mesh;
  helicopter: THREE.Group;
  update: (
    timeSec: number,
    sunDir: THREE.Vector3,
    mode: 'day' | 'sunset' | 'night',
    weather?: WeatherMode,
  ) => void;
  setSkylineEmissive: (intensity: number) => void;
}

const SKY_VERT = /* glsl */ `
  varying vec3 vWorldDir;
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldDir = normalize(position);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const SKY_FRAG = /* glsl */ `
  uniform vec3 uZenith;
  uniform vec3 uHorizon;
  uniform vec3 uGround;
  uniform vec3 uSunDir;
  uniform vec3 uSunColor;
  uniform vec3 uCloudLight;
  uniform vec3 uCloudShadow;
  uniform float uTime;
  uniform float uCloudAmount;
  uniform float uStarAmount;
  varying vec3 vWorldDir;

  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  float vnoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash21(i);
    float b = hash21(i + vec2(1.0, 0.0));
    float c = hash21(i + vec2(0.0, 1.0));
    float d = hash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }

  float fbm(vec2 p) {
    float v = 0.0;
    float amp = 0.52;
    mat2 m = mat2(0.80, -0.60, 0.60, 0.80);
    for (int i = 0; i < 4; i++) {
      v += amp * vnoise(p);
      p = m * p * 2.04 + vec2(17.1, 31.7);
      amp *= 0.48;
    }
    return v;
  }

  void main() {
    vec3 dir = normalize(vWorldDir);
    float h = dir.y;

    // Smooth atmospheric sky gradient with warm Mie horizon glow
    float skyT = clamp(pow(max(h, 0.0), 0.52), 0.0, 1.0);
    vec3 col = mix(uHorizon, uZenith, skyT);
    if (h < 0.0) {
      col = mix(uHorizon, uGround, clamp(-h * 4.0, 0.0, 1.0));
    }

    // Mie solar scattering & blazing crisp sun disc
    float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);
    float halo = pow(sunDot, 10.0) * 0.34 + pow(sunDot, 72.0) * 0.52;
    float disc = smoothstep(0.9987, 0.99945, sunDot) * 2.4;
    col += uSunColor * (halo + disc) * smoothstep(-0.08, 0.06, h);

    // Subtle procedural stars at night
    if (uStarAmount > 0.01 && h > 0.08) {
      vec2 suv = dir.xz / (h + 0.15) * 120.0;
      float st = hash21(floor(suv));
      if (st > 0.995) {
        float tw = 0.5 + 0.5 * sin(uTime * 2.2 + st * 900.0);
        col += vec3(0.88, 0.93, 1.0) * tw * uStarAmount * smoothstep(0.08, 0.35, h);
      }
    }

    // Drifting sunlit cumulus clouds layered above horizon
    if (h > 0.015) {
      vec2 cuv = dir.xz / (h + 0.14) * 1.45 + vec2(uTime * 0.012, uTime * 0.004);
      float n = fbm(cuv);
      float n2 = fbm(cuv + vec2(0.09, -0.05) + normalize(uSunDir).xz * 0.08);
      float density = smoothstep(0.49 - uCloudAmount * 0.08, 0.78, n);
      float lit = clamp(0.55 + (n - n2) * 3.1 + sunDot * 0.35, 0.0, 1.0);
      vec3 ccol = mix(uCloudShadow, uCloudLight, lit);
      float horizonFade = smoothstep(0.015, 0.18, h);
      col = mix(col, ccol, density * horizonFade * 0.9);
    }

    gl_FragColor = vec4(col, 1.0);
  }
`;

const WATER_VERT = /* glsl */ `
  uniform float uTime;
  varying vec3 vWorldPos;
  varying float vWaveH;
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    float w1 = sin(wp.x * 0.09 + uTime * 1.15) * cos(wp.z * 0.07 + uTime * 0.95);
    float w2 = sin((wp.x * 0.16 - wp.z * 0.13) + uTime * 1.55) * 0.45;
    float wave = (w1 + w2) * 0.18;
    wp.y += wave;
    vWorldPos = wp.xyz;
    vWaveH = wave;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const WATER_FRAG = /* glsl */ `
  uniform float uTime;
  uniform vec3 uSunDir;
  uniform vec3 uSunColor;
  uniform vec3 uShallowColor;
  uniform vec3 uDeepColor;
  uniform vec3 uSkyColor;
  uniform vec3 uFogColor;
  varying vec3 vWorldPos;
  varying float vWaveH;

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
  }

  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
      mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x),
      f.y
    );
  }

  void main() {
    vec3 V = normalize(cameraPosition - vWorldPos);
    vec2 p = vWorldPos.xz;

    // Animated layered wave normal approximation
    float r1 = noise(p * 0.16 + vec2(uTime * 0.32, -uTime * 0.18));
    float r2 = noise(p * 0.38 + vec2(-uTime * 0.24, uTime * 0.42));
    float r3 = noise(p * 0.85 + vec2(uTime * 0.55, uTime * 0.2));
    float eps = 0.25;
    float rx = noise((p + vec2(eps, 0.0)) * 0.38 + vec2(-uTime * 0.24, uTime * 0.42));
    float rz = noise((p + vec2(0.0, eps)) * 0.38 + vec2(-uTime * 0.24, uTime * 0.42));
    vec3 N = normalize(vec3((r2 - rx) * 2.2 + (r3 - 0.5) * 0.28, 1.0, (r2 - rz) * 2.2 + (r1 - 0.5) * 0.24));

    // Distance from city island perimeter (shallow turquoise -> deep ocean teal)
    float edgeDist = max(abs(p.x) - 102.0, abs(p.y) - 102.0);
    float shallowT = 1.0 - smoothstep(0.0, 95.0, max(edgeDist, 0.0));
    vec3 waterBase = mix(uDeepColor, uShallowColor, shallowT * 0.85 + clamp(vWaveH * 1.4, 0.0, 0.2));

    // Fresnel sky reflection
    float fresnel = pow(1.0 - max(dot(N, V), 0.0), 3.4);
    vec3 col = mix(waterBase, uSkyColor, clamp(fresnel * 0.82 + 0.1, 0.0, 0.88));

    // Crisp sun specular sparkles across the bay (photo #1 & #6 signature!)
    vec3 L = normalize(uSunDir);
    vec3 H = normalize(L + V);
    float spec = pow(max(dot(N, H), 0.0), 140.0) * 1.8 + pow(max(dot(N, H), 0.0), 22.0) * 0.28;
    col += uSunColor * spec;

    // Animated shoreline white foam hugging the seawall/beach
    float foamLine = 1.0 - smoothstep(0.0, 8.5, max(edgeDist, 0.0));
    float foamWave = sin(edgeDist * 0.9 - uTime * 2.0 + r1 * 5.0) * 0.5 + 0.5;
    float foam = foamLine * smoothstep(0.45, 0.82, foamWave + foamLine * 0.35);
    col = mix(col, vec3(0.92, 0.96, 0.97), foam * 0.65);

    // Horizon atmospheric fog blend
    float camDist = length(cameraPosition - vWorldPos);
    float fogF = smoothstep(140.0, 620.0, camDist);
    col = mix(col, uFogColor, fogF);

    gl_FragColor = vec4(col, 1.0);
  }
`;

function makeSkylineWindowTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 512;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#25394d';
  ctx.fillRect(0, 0, 256, 512);
  for (let y = 10; y < 504; y += 16) {
    // Crisp architectural slab band
    ctx.fillStyle = '#7990a6';
    ctx.fillRect(0, y - 3, 256, 3);
    for (let x = 6; x < 250; x += 18) {
      const lit = Math.random();
      if (lit > 0.72) ctx.fillStyle = '#8eb8d6';
      else if (lit > 0.42) ctx.fillStyle = '#426e91';
      else ctx.fillStyle = '#192f44';
      ctx.fillRect(x, y + 1, 14, 11);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function makeSkylineEmissiveTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 512;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, 256, 512);
  for (let y = 10; y < 504; y += 16) {
    for (let x = 6; x < 250; x += 18) {
      const lit = Math.random();
      if (lit > 0.64) {
        ctx.fillStyle = lit > 0.85 ? '#ffe7b3' : '#ffbd69';
        ctx.fillRect(x, y + 2, 13, 10);
      }
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

/**
 * Builds the atmospheric Sky Dome, GLSL turquoise coastal ocean,
 * distant Miami high-rise skyline, misty coastal mountain ridge,
 * elevated bay causeway bridge, and orbiting patrol helicopter.
 */
export function buildAtmosphere(isSoftwareGl: boolean): AtmosphereController {
  const group = new THREE.Group();

  // 1. Atmospheric Sky Dome
  const skyMat = new THREE.ShaderMaterial({
    uniforms: {
      uZenith: { value: new THREE.Color(0x2d6eb8) },
      uHorizon: { value: new THREE.Color(0xc5e1f5) },
      uGround: { value: new THREE.Color(0x5282a6) },
      uSunDir: { value: new THREE.Vector3(0.45, 0.55, -0.7).normalize() },
      uSunColor: { value: new THREE.Color(0xfff1cc) },
      uCloudLight: { value: new THREE.Color(0xffffff) },
      uCloudShadow: { value: new THREE.Color(0xa6bfd6) },
      uTime: { value: 0 },
      uCloudAmount: { value: 0.52 },
      uStarAmount: { value: 0 },
    },
    vertexShader: SKY_VERT,
    fragmentShader: SKY_FRAG,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
  });
  const skyMesh = new THREE.Mesh(new THREE.SphereGeometry(560, 32, 18), skyMat);
  skyMesh.frustumCulled = false;
  group.add(skyMesh);

  // 2. Animated Turquoise Coastal Ocean Shader
  const waterMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uSunDir: { value: new THREE.Vector3(0.45, 0.55, -0.7).normalize() },
      uSunColor: { value: new THREE.Color(0xfff0c8) },
      uShallowColor: { value: new THREE.Color(0x1f9ca8) },
      uDeepColor: { value: new THREE.Color(0x0c4a6e) },
      uSkyColor: { value: new THREE.Color(0x90c6e8) },
      uFogColor: { value: new THREE.Color(0xc5e1f5) },
    },
    vertexShader: WATER_VERT,
    fragmentShader: WATER_FRAG,
  });
  const segs = isSoftwareGl ? 36 : 72;
  const oceanMesh = new THREE.Mesh(new THREE.PlaneGeometry(1400, 1400, segs, segs), waterMat);
  oceanMesh.rotation.x = -Math.PI * 0.5;
  oceanMesh.position.y = -1.65;
  group.add(oceanMesh);

  // 3. Distant Downtown Miami Skyline ringing the bay (visible right down central avenue!)
  const winDiff = makeSkylineWindowTexture();
  const winEm = makeSkylineEmissiveTexture();
  const towerGlassMats: THREE.MeshStandardMaterial[] = [];

  const skylineColors = [0x6d8aa6, 0x4f7191, 0x8ea2b5, 0x3b5875, 0x9e9aa0];
  const makeTowerMat = (color: number, metalness: number, roughness: number) => {
    const m = new THREE.MeshStandardMaterial({
      color,
      map: winDiff,
      emissive: new THREE.Color(0xffcc88),
      emissiveMap: winEm,
      emissiveIntensity: 0.05,
      metalness,
      roughness,
    });
    towerGlassMats.push(m);
    return m;
  };
  const mats = skylineColors.map((c, i) => makeTowerMat(c, i % 2 === 0 ? 0.62 : 0.38, i % 2 === 0 ? 0.2 : 0.36));
  const capMat = new THREE.MeshStandardMaterial({ color: 0x627385, roughness: 0.48, metalness: 0.35 });
  const beaconMat = new THREE.MeshBasicMaterial({ color: 0xff3b30 });
  const islandBaseMat = new THREE.MeshStandardMaterial({ color: 0x8a958d, roughness: 0.9 });

  // Distant island landmass north across the bay
  const northIsland = new THREE.Mesh(new THREE.BoxGeometry(460, 3.6, 130), islandBaseMat);
  northIsland.position.set(0, -1.4, -275);
  group.add(northIsland);

  const westIsland = new THREE.Mesh(new THREE.BoxGeometry(110, 3.2, 340), islandBaseMat);
  westIsland.position.set(-280, -1.6, -40);
  group.add(westIsland);

  // Iconic stepped high-rise skyscrapers across the bay
  const towers: Array<[number, number, number, number, number, number]> = [
    [-115, -255, 22, 58, 22, 0],
    [-82, -268, 26, 76, 24, 1],
    [-50, -250, 20, 48, 20, 2],
    [-18, -266, 28, 94, 24, 3], // signature supertall framed straight down Bayside Avenue!
    [18, -258, 24, 68, 22, 0],
    [48, -272, 22, 82, 24, 4],
    [82, -256, 28, 62, 22, 1],
    [118, -264, 24, 54, 22, 2],
    [148, -252, 20, 44, 18, 3],
    [-150, -258, 22, 46, 20, 4],
    // West bay skyline
    [-255, -110, 22, 52, 20, 1],
    [-268, -68, 24, 66, 22, 3],
    [-258, -24, 20, 46, 20, 0],
    [-266, 28, 24, 58, 22, 2],
    [-256, 78, 22, 42, 20, 4],
  ];

  towers.forEach(([tx, tz, w, h, d, mi]) => {
    const g = new THREE.Group();
    const base = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mats[mi % mats.length]);
    base.position.y = h * 0.5;
    g.add(base);

    // Stepped upper crown / mechanical penthouse for authentic Miami skyline silhouette
    const crown = new THREE.Mesh(
      new THREE.BoxGeometry(w * 0.68, h * 0.16, d * 0.68),
      capMat,
    );
    crown.position.y = h + h * 0.08;
    g.add(crown);

    if (h > 65) {
      const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.48, 12, 6), capMat);
      spire.position.y = h + h * 0.16 + 6;
      const b = new THREE.Mesh(new THREE.SphereGeometry(0.75, 6, 6), beaconMat);
      b.position.y = spire.position.y + 6;
      g.add(spire, b);
    }

    g.position.set(tx, -0.5, tz);
    group.add(g);
  });

  // Distant misty coastal ridge / mountains behind skyline (photo #3 vibe)
  const mountainMat = new THREE.MeshStandardMaterial({
    color: 0x6f8fa8,
    roughness: 1.0,
    metalness: 0.0,
  });
  for (let i = 0; i < 10; i++) {
    const ang = -Math.PI * 0.95 + (i / 9) * Math.PI * 1.1;
    const rad = 420 + (i % 3) * 28;
    const mh = 28 + ((i * 17) % 34);
    const mw = 95 + ((i * 23) % 45);
    const ridge = new THREE.Mesh(new THREE.ConeGeometry(mw, mh, 5), mountainMat);
    ridge.position.set(Math.sin(ang) * rad, mh * 0.42 - 4, -Math.abs(Math.cos(ang) * rad) - 10);
    ridge.scale.set(1.4, 1, 0.65);
    group.add(ridge);
  }

  // 4. Elevated Concrete Coastal Causeway Bridge (photo #1 & #6!)
  const bridgeGroup = new THREE.Group();
  const bridgeMat = new THREE.MeshStandardMaterial({ color: 0xc8c3ba, roughness: 0.85, metalness: 0.05 });
  const roadTopMat = new THREE.MeshStandardMaterial({ color: 0x45494f, roughness: 0.82 });
  const deck = new THREE.Mesh(new THREE.BoxGeometry(360, 1.8, 12.5), bridgeMat);
  deck.position.set(0, 7.2, -162);
  const deckRoad = new THREE.Mesh(new THREE.BoxGeometry(360, 0.25, 10.6), roadTopMat);
  deckRoad.position.set(0, 8.2, -162);
  const railGeo = new THREE.BoxGeometry(360, 1.1, 0.45);
  const railN = new THREE.Mesh(railGeo, bridgeMat);
  railN.position.set(0, 8.8, -168.0);
  const railS = new THREE.Mesh(railGeo, bridgeMat);
  railS.position.set(0, 8.8, -156.0);
  bridgeGroup.add(deck, deckRoad, railN, railS);

  // Concrete piers standing in turquoise bay water
  for (let px = -150; px <= 150; px += 30) {
    const pier = new THREE.Mesh(new THREE.BoxGeometry(2.8, 10.5, 9.2), bridgeMat);
    pier.position.set(px, 2.0, -162);
    bridgeGroup.add(pier);
  }
  group.add(bridgeGroup);

  // 5. Animated Harbor Patrol Helicopter with searchlight beam (photo #1 & #4!)
  const heli = new THREE.Group();
  const hBodyMat = new THREE.MeshStandardMaterial({ color: 0x1c2530, roughness: 0.35, metalness: 0.6 });
  const hGlassMat = new THREE.MeshStandardMaterial({ color: 0x3b6e8c, roughness: 0.12, metalness: 0.75 });
  const fuselage = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.6, 5.2), hBodyMat);
  const cockpit = new THREE.Mesh(new THREE.BoxGeometry(1.9, 1.1, 1.8), hGlassMat);
  cockpit.position.set(0, 0.1, 2.3);
  const tail = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.6, 5.2), hBodyMat);
  tail.position.set(0, 0.3, -4.6);
  const fin = new THREE.Mesh(new THREE.BoxGeometry(0.25, 1.8, 1.1), hBodyMat);
  fin.position.set(0, 0.85, -7.0);
  const rotor = new THREE.Mesh(
    new THREE.BoxGeometry(10.5, 0.1, 0.45),
    new THREE.MeshBasicMaterial({ color: 0x11151a }),
  );
  rotor.position.set(0, 1.25, 0.2);
  rotor.name = 'mainRotor';
  const beamMat = new THREE.MeshBasicMaterial({
    color: 0xeaf4ff,
    transparent: true,
    opacity: 0.0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
  const searchBeam = new THREE.Mesh(new THREE.ConeGeometry(8.5, 58, 16, 1, true), beamMat);
  searchBeam.position.set(0, -28, 12);
  searchBeam.rotation.x = -0.35;
  searchBeam.name = 'searchBeam';
  const strobe = new THREE.Mesh(new THREE.SphereGeometry(0.28, 6, 6), beaconMat);
  strobe.position.set(0, -0.9, 0);
  heli.add(fuselage, cockpit, tail, fin, rotor, searchBeam, strobe);
  heli.position.set(45, 54, -120);
  group.add(heli);

  const setSkylineEmissive = (intensity: number) => {
    for (const m of towerGlassMats) {
      m.emissiveIntensity = intensity;
    }
  };

  const update = (
    timeSec: number,
    sunDir: THREE.Vector3,
    mode: 'day' | 'sunset' | 'night',
    weather: WeatherMode = 'clear',
  ) => {
    skyMat.uniforms.uTime.value = timeSec;
    skyMat.uniforms.uSunDir.value.copy(sunDir).normalize();
    waterMat.uniforms.uTime.value = timeSec;
    waterMat.uniforms.uSunDir.value.copy(sunDir).normalize();

    const isCloudy = weather === 'cloudy';
    const isRain = weather === 'rain';

    if (mode === 'night') {
      skyMat.uniforms.uZenith.value.setHex(isRain ? 0x070d1c : isCloudy ? 0x0a1326 : 0x0b1630);
      skyMat.uniforms.uHorizon.value.setHex(isRain ? 0x18253d : isCloudy ? 0x1d2f52 : 0x233862);
      skyMat.uniforms.uGround.value.setHex(0x09101d);
      skyMat.uniforms.uSunColor.value.setHex(isRain ? 0x455675 : isCloudy ? 0x768eb8 : 0xb8d0ff);
      skyMat.uniforms.uCloudLight.value.setHex(isRain ? 0x212c42 : isCloudy ? 0x2f405e : 0x3a4d70);
      skyMat.uniforms.uCloudShadow.value.setHex(isRain ? 0x0c1324 : 0x16223b);
      skyMat.uniforms.uCloudAmount.value = isRain ? 0.92 : isCloudy ? 0.78 : 0.38;
      skyMat.uniforms.uStarAmount.value = isRain ? 0.0 : isCloudy ? 0.18 : 0.9;
      waterMat.uniforms.uShallowColor.value.setHex(isRain ? 0x0b2538 : 0x0f3b5c);
      waterMat.uniforms.uDeepColor.value.setHex(isRain ? 0x05101f : 0x071a30);
      waterMat.uniforms.uSkyColor.value.setHex(isRain ? 0x17243b : 0x1f365c);
      waterMat.uniforms.uFogColor.value.setHex(isRain ? 0x142136 : 0x1a2c4a);
      waterMat.uniforms.uSunColor.value.setHex(isRain ? 0x3f5270 : 0xbcd6ff);
      setSkylineEmissive(isRain ? 1.55 : 1.25);
      beamMat.opacity = isRain ? 0.22 : 0.16;
    } else if (mode === 'sunset') {
      skyMat.uniforms.uZenith.value.setHex(isRain ? 0x465173 : isCloudy ? 0x363d69 : 0x3c4390);
      skyMat.uniforms.uHorizon.value.setHex(isRain ? 0x99807e : isCloudy ? 0xb8867a : 0xff9c6e);
      skyMat.uniforms.uGround.value.setHex(isRain ? 0x524c54 : 0x6b4766);
      skyMat.uniforms.uSunColor.value.setHex(isRain ? 0xd9a88c : isCloudy ? 0xd9a482 : 0xffcc88);
      skyMat.uniforms.uCloudLight.value.setHex(isRain ? 0x9e8b8a : isCloudy ? 0xc29886 : 0xffbc88);
      skyMat.uniforms.uCloudShadow.value.setHex(isRain ? 0x474f66 : 0x6d5780);
      skyMat.uniforms.uCloudAmount.value = isRain ? 0.86 : isCloudy ? 0.78 : 0.56;
      skyMat.uniforms.uStarAmount.value = isRain || isCloudy ? 0.0 : 0.12;
      waterMat.uniforms.uShallowColor.value.setHex(isRain ? 0x3c5d6b : 0x28677e);
      waterMat.uniforms.uDeepColor.value.setHex(isRain ? 0x243447 : 0x222e56);
      waterMat.uniforms.uSkyColor.value.setHex(isRain ? 0x877b85 : 0xf29f79);
      waterMat.uniforms.uFogColor.value.setHex(isRain ? 0x82767d : 0xde9172);
      waterMat.uniforms.uSunColor.value.setHex(isRain ? 0xc9a896 : 0xffc97a);
      setSkylineEmissive(isRain ? 0.92 : 0.75);
      beamMat.opacity = isRain ? 0.15 : 0.11;
    } else {
      skyMat.uniforms.uZenith.value.setHex(isRain ? 0x3d4d5e : isCloudy ? 0x5a7896 : 0x2872bf);
      skyMat.uniforms.uHorizon.value.setHex(isRain ? 0x6f7f8f : isCloudy ? 0xaabccc : 0xcbe3f5);
      skyMat.uniforms.uGround.value.setHex(isRain ? 0x4b5b6b : 0x4c8fb5);
      skyMat.uniforms.uSunColor.value.setHex(isRain ? 0x8d9aa8 : isCloudy ? 0xd9e1e8 : 0xfff4d6);
      skyMat.uniforms.uCloudLight.value.setHex(isRain ? 0x7d8c9c : isCloudy ? 0xd2dce6 : 0xffffff);
      skyMat.uniforms.uCloudShadow.value.setHex(isRain ? 0x3d4b5c : isCloudy ? 0x7a8fa3 : 0xaac2d8);
      skyMat.uniforms.uCloudAmount.value = isRain ? 0.88 : isCloudy ? 0.76 : 0.52;
      skyMat.uniforms.uStarAmount.value = 0;
      waterMat.uniforms.uShallowColor.value.setHex(isRain ? 0x2d5e6b : isCloudy ? 0x2b8694 : 0x22a6b3);
      waterMat.uniforms.uDeepColor.value.setHex(isRain ? 0x183040 : isCloudy ? 0x124463 : 0x0c4f78);
      waterMat.uniforms.uSkyColor.value.setHex(isRain ? 0x627382 : isCloudy ? 0x9ab0c4 : 0x98cdee);
      waterMat.uniforms.uFogColor.value.setHex(isRain ? 0x68798a : isCloudy ? 0xa6b9c9 : 0xc5def2);
      waterMat.uniforms.uSunColor.value.setHex(isRain ? 0x8fa1b0 : isCloudy ? 0xdce4eb : 0xfff4cf);
      setSkylineEmissive(isRain ? 0.45 : isCloudy ? 0.12 : 0.04);
      beamMat.opacity = isRain ? 0.08 : 0;
    }

    // Patrol helicopter slow harbor orbit
    const hAng = timeSec * 0.12;
    heli.position.set(
      Math.cos(hAng) * 105,
      46 + Math.sin(timeSec * 0.6) * 2.5,
      -135 + Math.sin(hAng) * 38,
    );
    heli.rotation.y = -hAng + Math.PI * 0.5;
    const mainRotor = heli.getObjectByName('mainRotor');
    if (mainRotor) mainRotor.rotation.y = timeSec * 22;
  };

  return { group, skyMesh, oceanMesh, helicopter: heli, update, setSkylineEmissive };
}
