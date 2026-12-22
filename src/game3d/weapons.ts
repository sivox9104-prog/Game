import * as THREE from 'three';
import { WeaponId } from './types';

export interface BuiltWeapon {
  group: THREE.Group;
  muzzleLocal: THREE.Vector3;
}

/**
 * Builds detailed multi-part composite PBR 3D weapons (5-9 distinct parts each,
 * varied metalness/roughness) attached to the player's RightHand bone.
 */
export function buildWeaponMesh(id: WeaponId): BuiltWeapon | null {
  if (id === 'unarmed') return null;

  const group = new THREE.Group();
  const gunMetal = new THREE.MeshStandardMaterial({
    color: 0x26292e,
    metalness: 0.82,
    roughness: 0.28,
  });
  const brushedSteel = new THREE.MeshStandardMaterial({
    color: 0x8d959e,
    metalness: 0.9,
    roughness: 0.22,
  });
  const polymer = new THREE.MeshStandardMaterial({
    color: 0x1d1f22,
    metalness: 0.08,
    roughness: 0.72,
  });
  const walnut = new THREE.MeshStandardMaterial({
    color: 0x5c3822,
    metalness: 0.05,
    roughness: 0.68,
  });

  let muzzleZ = 0.34;
  let muzzleY = 0.07;

  if (id === 'pistol') {
    const grip = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.12, 0.052), polymer);
    grip.position.set(0, -0.02, -0.02);
    grip.rotation.x = 0.22;
    const frame = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.038, 0.22), polymer);
    frame.position.set(0, 0.04, 0.06);
    const slide = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.042, 0.23), gunMetal);
    slide.position.set(0, 0.072, 0.06);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.09, 8), brushedSteel);
    barrel.rotation.x = Math.PI * 0.5;
    barrel.position.set(0, 0.072, 0.18);
    const sight = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.016, 0.018), brushedSteel);
    sight.position.set(0, 0.098, 0.155);
    group.add(grip, frame, slide, barrel, sight);
    muzzleZ = 0.24;
    muzzleY = 0.072;
  } else if (id === 'revolver') {
    const grip = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.13, 0.056), walnut);
    grip.position.set(0, -0.025, -0.03);
    grip.rotation.x = 0.34;
    const frame = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.06, 0.12), brushedSteel);
    frame.position.set(0, 0.055, 0.03);
    const cylinder = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.034, 0.065, 10), gunMetal);
    cylinder.rotation.x = Math.PI * 0.5;
    cylinder.position.set(0, 0.062, 0.045);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.017, 0.24, 10), brushedSteel);
    barrel.rotation.x = Math.PI * 0.5;
    barrel.position.set(0, 0.078, 0.19);
    const rib = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.022, 0.22), brushedSteel);
    rib.position.set(0, 0.092, 0.18);
    group.add(grip, frame, cylinder, barrel, rib);
    muzzleZ = 0.32;
    muzzleY = 0.078;
  } else if (id === 'smg') {
    const grip = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.13, 0.055), polymer);
    grip.position.set(0, -0.02, -0.02);
    grip.rotation.x = 0.18;
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.058, 0.09, 0.34), gunMetal);
    body.position.set(0, 0.068, 0.11);
    const mag = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.18, 0.052), polymer);
    mag.position.set(0, -0.02, 0.16);
    mag.rotation.x = -0.14;
    const stock = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.065, 0.18), polymer);
    stock.position.set(0, 0.055, -0.13);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.14, 8), brushedSteel);
    barrel.rotation.x = Math.PI * 0.5;
    barrel.position.set(0, 0.075, 0.32);
    const foregrip = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.09, 0.04), polymer);
    foregrip.position.set(0, 0.005, 0.24);
    group.add(grip, body, mag, stock, barrel, foregrip);
    muzzleZ = 0.4;
    muzzleY = 0.075;
  } else if (id === 'rifle') {
    const grip = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.13, 0.055), polymer);
    grip.position.set(0, -0.02, -0.01);
    grip.rotation.x = 0.2;
    const receiver = new THREE.Mesh(new THREE.BoxGeometry(0.056, 0.088, 0.38), gunMetal);
    receiver.position.set(0, 0.072, 0.12);
    const handguard = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.066, 0.26), polymer);
    handguard.position.set(0, 0.072, 0.39);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.015, 0.24, 8), brushedSteel);
    barrel.rotation.x = Math.PI * 0.5;
    barrel.position.set(0, 0.075, 0.58);
    const mag = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.2, 0.068), polymer);
    mag.position.set(0, -0.03, 0.2);
    mag.rotation.x = -0.22;
    const stock = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.1, 0.24), polymer);
    stock.position.set(0, 0.062, -0.18);
    const optic = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.048, 0.13), gunMetal);
    optic.position.set(0, 0.135, 0.13);
    group.add(grip, receiver, handguard, barrel, mag, stock, optic);
    muzzleZ = 0.72;
    muzzleY = 0.075;
  } else if (id === 'sniper') {
    const stock = new THREE.Mesh(new THREE.BoxGeometry(0.044, 0.11, 0.3), polymer);
    stock.position.set(0, 0.045, -0.18);
    const receiver = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.078, 0.34), gunMetal);
    receiver.position.set(0, 0.075, 0.12);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.017, 0.72, 10), brushedSteel);
    barrel.rotation.x = Math.PI * 0.5;
    barrel.position.set(0, 0.082, 0.62);
    const muzzleBrake = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.036, 0.08), gunMetal);
    muzzleBrake.position.set(0, 0.082, 0.99);
    const scopeTube = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.34, 10), gunMetal);
    scopeTube.rotation.x = Math.PI * 0.5;
    scopeTube.position.set(0, 0.145, 0.16);
    const scopeLens = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.024, 0.07, 10), brushedSteel);
    scopeLens.rotation.x = Math.PI * 0.5;
    scopeLens.position.set(0, 0.145, 0.34);
    const mag = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.13, 0.07), polymer);
    mag.position.set(0, -0.005, 0.14);
    const grip = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.12, 0.052), polymer);
    grip.position.set(0, -0.02, -0.02);
    grip.rotation.x = 0.22;
    group.add(stock, receiver, barrel, muzzleBrake, scopeTube, scopeLens, mag, grip);
    muzzleZ = 1.03;
    muzzleY = 0.082;
  } else if (id === 'knife') {
    const grip = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.036, 0.14), polymer);
    grip.position.set(0, 0.03, -0.03);
    const guard = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.026, 0.02), gunMetal);
    guard.position.set(0, 0.03, 0.045);
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.009, 0.038, 0.24), brushedSteel);
    blade.position.set(0, 0.032, 0.17);
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.022, 0.065, 4), brushedSteel);
    tip.rotation.x = Math.PI * 0.5;
    tip.scale.set(0.35, 1, 1);
    tip.position.set(0, 0.032, 0.31);
    group.add(grip, guard, blade, tip);
    muzzleZ = 0.34;
    muzzleY = 0.032;
  } else {
    // Pump Shotgun
    const stock = new THREE.Mesh(new THREE.BoxGeometry(0.046, 0.11, 0.28), walnut);
    stock.position.set(0, 0.032, -0.14);
    stock.rotation.x = -0.12;
    const receiver = new THREE.Mesh(new THREE.BoxGeometry(0.058, 0.088, 0.24), gunMetal);
    receiver.position.set(0, 0.07, 0.1);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.022, 0.52, 10), brushedSteel);
    barrel.rotation.x = Math.PI * 0.5;
    barrel.position.set(0, 0.088, 0.44);
    const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.44, 10), gunMetal);
    tube.rotation.x = Math.PI * 0.5;
    tube.position.set(0, 0.05, 0.4);
    const pump = new THREE.Mesh(new THREE.BoxGeometry(0.056, 0.06, 0.18), walnut);
    pump.position.set(0, 0.045, 0.36);
    group.add(stock, receiver, barrel, tube, pump);
    muzzleZ = 0.72;
    muzzleY = 0.088;
  }

  group.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) {
      obj.castShadow = true;
      obj.receiveShadow = false;
    }
  });

  return { group, muzzleLocal: new THREE.Vector3(0, muzzleY, muzzleZ) };
}
