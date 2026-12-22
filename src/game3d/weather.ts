import * as THREE from 'three';
import { WeatherMode } from './types';

export interface WeatherController {
  group: THREE.Group;
  update: (
    dt: number,
    timeSec: number,
    weather: WeatherMode,
    centerX: number,
    centerZ: number,
    inInterior: boolean,
  ) => void;
  setRainCount: (count: number) => void;
  applyWetnessToMaterials: (
    asphalt: THREE.MeshStandardMaterial | THREE.MeshPhysicalMaterial,
    puddles: THREE.MeshStandardMaterial[],
    wetness: number,
    baseEnvIntensity: number,
  ) => void;
}

const BOX_W = 58;
const BOX_H = 26;
const BOX_D = 58;
const MAX_DROPS = 1800;

/**
 * GPU-friendly single-draw-call 3D rain streak system (`THREE.LineSegments`)
 * wrapping seamlessly around the player/camera plus dynamic wet-road sheen control.
 */
export function buildWeatherSystem(): WeatherController {
  const group = new THREE.Group();

  const positions = new Float32Array(MAX_DROPS * 2 * 3);
  const speeds = new Float32Array(MAX_DROPS);
  const offsets = new Float32Array(MAX_DROPS * 3);

  for (let i = 0; i < MAX_DROPS; i++) {
    const ox = (Math.random() - 0.5) * BOX_W;
    const oy = Math.random() * BOX_H;
    const oz = (Math.random() - 0.5) * BOX_D;
    offsets[i * 3] = ox;
    offsets[i * 3 + 1] = oy;
    offsets[i * 3 + 2] = oz;
    speeds[i] = 24 + Math.random() * 14;

    const pIdx = i * 6;
    positions[pIdx] = ox;
    positions[pIdx + 1] = oy;
    positions[pIdx + 2] = oz;
    positions[pIdx + 3] = ox - 0.22;
    positions[pIdx + 4] = oy - 1.35;
    positions[pIdx + 5] = oz + 0.08;
  }

  const rainGeo = new THREE.BufferGeometry();
  const posAttr = new THREE.BufferAttribute(positions, 3);
  rainGeo.setAttribute('position', posAttr);
  rainGeo.setDrawRange(0, 1100 * 2);

  const rainMat = new THREE.LineBasicMaterial({
    color: 0xcfe4f7,
    transparent: true,
    opacity: 0.0,
    depthWrite: false,
  });

  const rainLines = new THREE.LineSegments(rainGeo, rainMat);
  rainLines.frustumCulled = false;
  rainLines.visible = false;
  group.add(rainLines);

  let activeCount = 1100;
  let currentOpacity = 0;

  const setRainCount = (count: number) => {
    activeCount = Math.max(0, Math.min(MAX_DROPS, Math.floor(count)));
    rainGeo.setDrawRange(0, activeCount * 2);
  };

  const update = (
    dt: number,
    timeSec: number,
    weather: WeatherMode,
    centerX: number,
    centerZ: number,
    inInterior: boolean,
  ) => {
    const targetOpacity = weather === 'rain' && !inInterior ? 0.52 : 0;
    currentOpacity = THREE.MathUtils.damp(currentOpacity, targetOpacity, 3.2, dt);

    if (currentOpacity < 0.015) {
      rainLines.visible = false;
      rainMat.opacity = 0;
      return;
    }

    rainLines.visible = true;
    rainMat.opacity = currentOpacity;
    rainLines.position.set(centerX, 0, centerZ);

    const windX = Math.sin(timeSec * 0.45) * 1.4 - 2.2;
    const arr = posAttr.array as Float32Array;
    for (let i = 0; i < activeCount; i++) {
      let oy = offsets[i * 3 + 1] - speeds[i] * dt;
      let ox = offsets[i * 3] + windX * dt;
      if (oy < 0.2) {
        oy = BOX_H - Math.random() * 1.5;
        ox = (Math.random() - 0.5) * BOX_W;
      }
      if (ox < -BOX_W * 0.5) ox += BOX_W;
      if (ox > BOX_W * 0.5) ox -= BOX_W;

      offsets[i * 3] = ox;
      offsets[i * 3 + 1] = oy;
      const oz = offsets[i * 3 + 2];

      const pIdx = i * 6;
      arr[pIdx] = ox;
      arr[pIdx + 1] = oy;
      arr[pIdx + 2] = oz;
      arr[pIdx + 3] = ox - windX * 0.045;
      arr[pIdx + 4] = oy - 1.38;
      arr[pIdx + 5] = oz + 0.06;
    }
    posAttr.needsUpdate = true;
  };

  const applyWetnessToMaterials = (
    asphalt: THREE.MeshStandardMaterial | THREE.MeshPhysicalMaterial,
    puddles: THREE.MeshStandardMaterial[],
    wetness: number,
    baseEnvIntensity: number,
  ) => {
    const w = THREE.MathUtils.clamp(wetness, 0, 1);
    // Dry asphalt ~0.88 rough, 0.08 metal; wet rain asphalt ~0.22 rough, glossy clearcoat reflection!
    asphalt.roughness = THREE.MathUtils.lerp(0.88, 0.22, w);
    asphalt.metalness = THREE.MathUtils.lerp(0.08, 0.42, w);
    asphalt.envMapIntensity = baseEnvIntensity * THREE.MathUtils.lerp(1.0, 2.05, w);
    if ((asphalt as THREE.MeshPhysicalMaterial).isMeshPhysicalMaterial) {
      const phys = asphalt as THREE.MeshPhysicalMaterial;
      phys.clearcoat = w * 0.92;
      phys.clearcoatRoughness = THREE.MathUtils.lerp(0.6, 0.08, w);
    }
    // Darken wet stone slightly for realistic light absorption
    const dryShade = THREE.MathUtils.lerp(0x6b / 255, 0x3b / 255, w);
    asphalt.color.setRGB(dryShade, dryShade * 1.03, dryShade * 1.09);

    for (const pm of puddles) {
      pm.opacity = w * 0.68;
      pm.envMapIntensity = baseEnvIntensity * 2.4;
      pm.visible = w > 0.03;
    }
  };

  return { group, update, setRainCount, applyWetnessToMaterials };
}
