import * as THREE from 'three';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { GLTF, GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';

export interface AssetSourceRecord {
  key: string;
  path: string;
  source: string;
  license: string;
  category: 'character' | 'vehicle' | 'city' | 'prop' | 'texture';
}

/**
 * Verified local asset registry — zero external runtime hotlinks.
 * Every model & texture below was downloaded into /public/assets/ from its
 * official repository or CC0 archive.
 */
export const ASSET_REGISTRY: ReadonlyArray<AssetSourceRecord> = [
  {
    key: 'player_human',
    path: '/assets/models/characters/readyplayer.me.glb',
    source: 'https://github.com/mrdoob/three.js/blob/dev/examples/models/gltf/readyplayer.me.glb',
    license: 'MIT (Three.js official example; Ready Player Me rigged human)',
    category: 'character',
  },
  {
    key: 'player_soldier',
    path: '/assets/models/characters/soldier.glb',
    source: 'https://github.com/mrdoob/three.js/blob/dev/examples/models/gltf/Soldier.glb',
    license: 'MIT (Three.js official example; Mixamo tactical officer)',
    category: 'character',
  },
  {
    key: 'npc_michelle',
    path: '/assets/models/characters/michelle.glb',
    source: 'https://github.com/mrdoob/three.js/blob/dev/examples/models/gltf/Michelle.glb',
    license: 'MIT (Three.js official example; Mixamo rigged character)',
    category: 'character',
  },
  {
    key: 'npc_xbot',
    path: '/assets/models/characters/xbot.glb',
    source: 'https://github.com/mrdoob/three.js/blob/dev/examples/models/gltf/Xbot.glb',
    license: 'MIT (Three.js official example; Mixamo animation library rig)',
    category: 'character',
  },
  {
    key: 'veh_ferrari',
    path: '/assets/models/vehicles/ferrari.glb',
    source: 'https://github.com/mrdoob/three.js/blob/dev/examples/models/gltf/ferrari.glb',
    license: 'MIT (Three.js official example; Draco-compressed Ferrari 458)',
    category: 'vehicle',
  },
  {
    key: 'veh_sports',
    path: '/assets/models/vehicles/sedan-sports.glb',
    source: 'https://kenney.nl/assets/car-kit (via Arslan12216775/kenney_car-kit)',
    license: 'CC0 1.0 Universal',
    category: 'vehicle',
  },
  {
    key: 'veh_sedan',
    path: '/assets/models/vehicles/sedan.glb',
    source: 'https://kenney.nl/assets/car-kit',
    license: 'CC0 1.0 Universal',
    category: 'vehicle',
  },
  {
    key: 'veh_suv',
    path: '/assets/models/vehicles/suv-luxury.glb',
    source: 'https://kenney.nl/assets/car-kit',
    license: 'CC0 1.0 Universal',
    category: 'vehicle',
  },
  {
    key: 'veh_offroad',
    path: '/assets/models/vehicles/suv.glb',
    source: 'https://kenney.nl/assets/car-kit (via Arslan12216775/kenney_car-kit)',
    license: 'CC0 1.0 Universal',
    category: 'vehicle',
  },
  {
    key: 'veh_hatchback',
    path: '/assets/models/vehicles/hatchback-sports.glb',
    source: 'https://kenney.nl/assets/car-kit',
    license: 'CC0 1.0 Universal',
    category: 'vehicle',
  },
  {
    key: 'veh_police',
    path: '/assets/models/vehicles/police.glb',
    source: 'https://kenney.nl/assets/car-kit',
    license: 'CC0 1.0 Universal',
    category: 'vehicle',
  },
  {
    key: 'veh_taxi',
    path: '/assets/models/vehicles/taxi.glb',
    source: 'https://kenney.nl/assets/car-kit',
    license: 'CC0 1.0 Universal',
    category: 'vehicle',
  },
  {
    key: 'veh_van',
    path: '/assets/models/vehicles/van.glb',
    source: 'https://kenney.nl/assets/car-kit',
    license: 'CC0 1.0 Universal',
    category: 'vehicle',
  },
  {
    key: 'veh_truck',
    path: '/assets/models/vehicles/truck.glb',
    source: 'https://kenney.nl/assets/car-kit',
    license: 'CC0 1.0 Universal',
    category: 'vehicle',
  },
  {
    key: 'veh_ambulance',
    path: '/assets/models/vehicles/ambulance.glb',
    source: 'https://kenney.nl/assets/car-kit (via Arslan12216775/kenney_car-kit)',
    license: 'CC0 1.0 Universal',
    category: 'vehicle',
  },
  {
    key: 'veh_firetruck',
    path: '/assets/models/vehicles/firetruck.glb',
    source: 'https://kenney.nl/assets/car-kit (via Arslan12216775/kenney_car-kit)',
    license: 'CC0 1.0 Universal',
    category: 'vehicle',
  },
  {
    key: 'veh_race',
    path: '/assets/models/vehicles/race.glb',
    source: 'https://kenney.nl/assets/car-kit (via Arslan12216775/kenney_car-kit)',
    license: 'CC0 1.0 Universal',
    category: 'vehicle',
  },
  {
    key: 'veh_delivery',
    path: '/assets/models/vehicles/delivery.glb',
    source: 'https://kenney.nl/assets/car-kit (via Arslan12216775/kenney_car-kit)',
    license: 'CC0 1.0 Universal',
    category: 'vehicle',
  },
  {
    key: 'prop_cone',
    path: '/assets/models/props/cone.glb',
    source: 'https://kenney.nl/assets/car-kit',
    license: 'CC0 1.0 Universal',
    category: 'prop',
  },
  {
    key: 'prop_box',
    path: '/assets/models/props/box.glb',
    source: 'https://kenney.nl/assets/car-kit (via Arslan12216775/kenney_car-kit)',
    license: 'CC0 1.0 Universal',
    category: 'prop',
  },
  {
    key: 'prop_loader',
    path: '/assets/models/props/tractor-shovel.glb',
    source: 'https://kenney.nl/assets/car-kit (via Arslan12216775/kenney_car-kit)',
    license: 'CC0 1.0 Universal',
    category: 'prop',
  },
  {
    key: 'tex_ferrari_ao',
    path: '/assets/models/vehicles/ferrari_ao.png',
    source: 'https://github.com/mrdoob/three.js/blob/dev/examples/models/gltf/ferrari_ao.png',
    license: 'MIT (Three.js official example)',
    category: 'texture',
  },
  {
    key: 'tex_asphalt_diff',
    path: '/assets/textures/asphalt_diff.jpg',
    source: 'https://polyhaven.com/a/asphalt_02',
    license: 'CC0 1.0 Universal',
    category: 'texture',
  },
  {
    key: 'tex_asphalt_nor',
    path: '/assets/textures/asphalt_nor.jpg',
    source: 'https://polyhaven.com/a/asphalt_02',
    license: 'CC0 1.0 Universal',
    category: 'texture',
  },
  {
    key: 'tex_asphalt_rough',
    path: '/assets/textures/asphalt_rough.jpg',
    source: 'https://polyhaven.com/a/asphalt_02',
    license: 'CC0 1.0 Universal',
    category: 'texture',
  },
  {
    key: 'tex_concrete_diff',
    path: '/assets/textures/concrete_diff.jpg',
    source: 'https://polyhaven.com/a/concrete_pavement_02',
    license: 'CC0 1.0 Universal',
    category: 'texture',
  },
  {
    key: 'tex_concrete_rough',
    path: '/assets/textures/concrete_rough.jpg',
    source: 'https://polyhaven.com/a/concrete_pavement_02',
    license: 'CC0 1.0 Universal',
    category: 'texture',
  },
  {
    key: 'tex_plaster_diff',
    path: '/assets/textures/plaster_diff.jpg',
    source: 'https://polyhaven.com/a/painted_plaster_wall',
    license: 'CC0 1.0 Universal',
    category: 'texture',
  },
  {
    key: 'tex_plaster_rough',
    path: '/assets/textures/plaster_rough.jpg',
    source: 'https://polyhaven.com/a/painted_plaster_wall',
    license: 'CC0 1.0 Universal',
    category: 'texture',
  },
  {
    key: 'tex_sand_diff',
    path: '/assets/textures/sand_diff.jpg',
    source: 'https://polyhaven.com/a/sand_01',
    license: 'CC0 1.0 Universal',
    category: 'texture',
  },
  {
    key: 'tex_wood_diff',
    path: '/assets/textures/wood_diff.jpg',
    source: 'https://polyhaven.com/a/weathered_planks',
    license: 'CC0 1.0 Universal',
    category: 'texture',
  },
  {
    key: 'tex_grass_diff',
    path: '/assets/textures/grass_diff.jpg',
    source: 'https://polyhaven.com/a/leafy_grass',
    license: 'CC0 1.0 Universal',
    category: 'texture',
  },
];

export interface LoadedAssets {
  gltfs: Map<string, GLTF>;
  textures: Map<string, THREE.Texture>;
}

export async function loadAllCityAssets(
  renderer: THREE.WebGLRenderer,
  onProgress: (percent: number, label: string) => void,
): Promise<LoadedAssets> {
  const gltfs = new Map<string, GLTF>();
  const textures = new Map<string, THREE.Texture>();
  const dracoLoader = new DRACOLoader();
  dracoLoader.setDecoderPath('/draco/');
  const gltfLoader = new GLTFLoader();
  gltfLoader.setDRACOLoader(dracoLoader);
  const texLoader = new THREE.TextureLoader();
  const maxAniso = renderer.capabilities.getMaxAnisotropy();

  const total = ASSET_REGISTRY.length;
  let done = 0;

  const update = (label: string) => {
    done++;
    onProgress(Math.round((done / total) * 100), label);
  };

  await Promise.all(
    ASSET_REGISTRY.map(async (entry) => {
      if (entry.category === 'texture') {
        try {
          const tex = await texLoader.loadAsync(entry.path);
          tex.wrapS = THREE.RepeatWrapping;
          tex.wrapT = THREE.RepeatWrapping;
          tex.anisotropy = maxAniso;
          if (entry.key.endsWith('_diff')) {
            tex.colorSpace = THREE.SRGBColorSpace;
          }
          textures.set(entry.key, tex);
        } catch (err) {
          console.warn(`Texture load failed: ${entry.path}`, err);
        } finally {
          update(entry.key.replace('tex_', ''));
        }
      } else {
        try {
          const gltf = await gltfLoader.loadAsync(entry.path);
          gltfs.set(entry.key, gltf);
        } catch (err) {
          console.warn(`Model load failed: ${entry.path}`, err);
        } finally {
          update(entry.key);
        }
      }
    }),
  );

  dracoLoader.dispose();
  return { gltfs, textures };
}

export function cloneStaticModel(assets: LoadedAssets, key: string): THREE.Object3D | null {
  const gltf = assets.gltfs.get(key);
  if (!gltf) return null;
  return gltf.scene.clone(true);
}

export function cloneRiggedCharacter(assets: LoadedAssets, key: string): THREE.Object3D | null {
  const gltf = assets.gltfs.get(key);
  if (!gltf) return null;
  return cloneSkinned(gltf.scene);
}
