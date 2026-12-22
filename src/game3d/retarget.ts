import * as THREE from 'three';

export interface HumanStyleVariant {
  topColor: number;
  bottomColor: number;
  shoeColor: number;
  skinTint?: number;
  showHeadwear?: boolean;
  headwearColor?: number;
}

/**
 * Retargets Mixamo T-pose GLB animation clips (e.g. Xbot `idle`, `walk`, `run`)
 * onto a Ready Player Me / Wolf3D human rig (`readyplayer.me.glb`) whose bones
 * lack the `mixamorig:` prefix and store an A-pose bind orientation in local space.
 *
 * Uses world-space rest-pose quaternion conversion:
 *   q_target_local(t) = inv(P_tw) * (P_sw * q_source_local(t) * inv(Q_sw)) * Q_tw
 *
 * Translation & scale tracks are intentionally skipped (except gentle hip Y
 * bounce delta scaled from cm -> m) so proportions never distort across rigs.
 */
export function retargetMixamoClipToHuman(
  clip: THREE.AnimationClip,
  sourceRoot: THREE.Object3D,
  targetRoot: THREE.Object3D,
  newName: string,
): THREE.AnimationClip {
  sourceRoot.updateMatrixWorld(true);
  targetRoot.updateMatrixWorld(true);

  // Collect bone lookup maps (normalized name without `mixamorig:` prefix), preferring actual Bone nodes
  const srcBones = new Map<string, THREE.Object3D>();
  sourceRoot.traverse((o) => {
    if (!o.name) return;
    const clean = o.name.replace(/^mixamorig:?/, '');
    if (!srcBones.has(clean) || (o as THREE.Bone).isBone) {
      srcBones.set(clean, o);
    }
  });
  const tgtBones = new Map<string, THREE.Object3D>();
  targetRoot.traverse((o) => {
    if (!o.name) return;
    if (!tgtBones.has(o.name) || (o as THREE.Bone).isBone) {
      tgtBones.set(o.name, o);
    }
  });

  // Precompute world rest quaternions for both skeletons
  const srcWorldRest = new Map<string, THREE.Quaternion>();
  const tgtWorldRest = new Map<string, THREE.Quaternion>();
  const qTmp = new THREE.Quaternion();

  for (const [name, obj] of srcBones) {
    obj.getWorldQuaternion(qTmp);
    srcWorldRest.set(name, qTmp.clone());
  }
  for (const [name, obj] of tgtBones) {
    obj.getWorldQuaternion(qTmp);
    tgtWorldRest.set(name, qTmp.clone());
  }

  // Align A-pose target limb bones (Ready Player Me) onto source T-pose directions (Mixamo Xbot)
  // so world-space rest deltas never double-lower arms behind the torso.
  const limbAlignPairs: Array<[string, string]> = [
    ['LeftArm', 'LeftForeArm'],
    ['LeftForeArm', 'LeftHand'],
    ['RightArm', 'RightForeArm'],
    ['RightForeArm', 'RightHand'],
    ['LeftUpLeg', 'LeftLeg'],
    ['RightUpLeg', 'RightLeg'],
  ];
  const pA = new THREE.Vector3();
  const pB = new THREE.Vector3();
  const sDir = new THREE.Vector3();
  const tDir = new THREE.Vector3();
  const qAlign = new THREE.Quaternion();
  const tgtWorldEff = new Map<string, THREE.Quaternion>(tgtWorldRest);
  for (const [boneName, childName] of limbAlignPairs) {
    const sA = srcBones.get(boneName);
    const sB = srcBones.get(childName);
    const tA = tgtBones.get(boneName);
    const tB = tgtBones.get(childName);
    const tBase = tgtWorldRest.get(boneName);
    if (!sA || !sB || !tA || !tB || !tBase) continue;
    sA.getWorldPosition(pA);
    sB.getWorldPosition(pB);
    sDir.subVectors(pB, pA);
    tA.getWorldPosition(pA);
    tB.getWorldPosition(pB);
    tDir.subVectors(pB, pA);
    if (sDir.lengthSq() > 1e-6 && tDir.lengthSq() > 1e-6) {
      qAlign.setFromUnitVectors(tDir.normalize(), sDir.normalize());
      tgtWorldEff.set(boneName, qAlign.clone().multiply(tBase));
    }
  }

  // Get root world rest inverses for clean conversion
  const srcHips = srcBones.get('Hips');
  const tgtHips = tgtBones.get('Hips');
  const srcHipPos = new THREE.Vector3();
  const tgtHipPos = new THREE.Vector3();
  if (srcHips) srcHips.getWorldPosition(srcHipPos);
  if (tgtHips) tgtHips.getWorldPosition(tgtHipPos);
  const posScale =
    srcHipPos.y > 0.01 && tgtHipPos.y > 0.01 ? tgtHipPos.y / srcHipPos.y : 0.01;

  const newTracks: THREE.KeyframeTrack[] = [];

  for (const track of clip.tracks) {
    const dotIdx = track.name.lastIndexOf('.');
    if (dotIdx < 0) continue;
    const rawNodeName = track.name.slice(0, dotIdx);
    const prop = track.name.slice(dotIdx + 1);
    const cleanName = rawNodeName.replace(/^mixamorig:?/, '');

    const srcBone = srcBones.get(cleanName);
    const tgtBone = tgtBones.get(cleanName);
    if (!srcBone || !tgtBone) continue;

    if (prop === 'quaternion' && track instanceof THREE.QuaternionKeyframeTrack) {
      const Q_sw = srcWorldRest.get(cleanName);
      const Q_tw = tgtWorldEff.get(cleanName);
      const srcParentName = srcBone.parent?.name?.replace(/^mixamorig:?/, '') ?? '';
      const tgtParentName = tgtBone.parent?.name ?? '';
      const P_sw = srcWorldRest.get(srcParentName) ?? new THREE.Quaternion();
      const P_tw = tgtWorldEff.get(tgtParentName) ?? new THREE.Quaternion();
      if (!Q_sw || !Q_tw) continue;

      const invQ_sw = Q_sw.clone().invert();
      const invP_tw = P_tw.clone().invert();

      const outVals = new Float32Array(track.values.length);
      const qSrc = new THREE.Quaternion();
      const qDeltaWorld = new THREE.Quaternion();
      const qRes = new THREE.Quaternion();

      for (let i = 0; i < track.values.length; i += 4) {
        qSrc.set(
          track.values[i],
          track.values[i + 1],
          track.values[i + 2],
          track.values[i + 3],
        );
        // Delta world rotation applied from source rest to source animated pose
        qDeltaWorld.copy(P_sw).multiply(qSrc).multiply(invQ_sw);
        // Apply that same world-space delta to target rest, then back to target parent local space
        qRes.copy(invP_tw).multiply(qDeltaWorld).multiply(Q_tw).normalize();

        outVals[i] = qRes.x;
        outVals[i + 1] = qRes.y;
        outVals[i + 2] = qRes.z;
        outVals[i + 3] = qRes.w;
      }

      newTracks.push(
        new THREE.QuaternionKeyframeTrack(`${cleanName}.quaternion`, track.times, outVals),
      );
    } else if (
      prop === 'position' &&
      cleanName === 'Hips' &&
      track instanceof THREE.VectorKeyframeTrack
    ) {
      // Preserve subtle vertical bounce during walk/run while locking horizontal root drift
      const baseSrcY = srcHips ? srcHips.position.y : track.values[1];
      const baseTgtY = tgtHips ? tgtHips.position.y : 1.02;
      const baseTgtX = tgtHips ? tgtHips.position.x : 0;
      const baseTgtZ = tgtHips ? tgtHips.position.z : 0;
      const outVals = new Float32Array(track.values.length);
      for (let i = 0; i < track.values.length; i += 3) {
        const dy = (track.values[i + 1] - baseSrcY) * posScale;
        outVals[i] = baseTgtX;
        outVals[i + 1] = baseTgtY + Math.max(-0.14, Math.min(0.14, dy));
        outVals[i + 2] = baseTgtZ;
      }
      newTracks.push(
        new THREE.VectorKeyframeTrack(`${cleanName}.position`, track.times, outVals),
      );
    }
  }

  return new THREE.AnimationClip(newName, clip.duration, newTracks);
}

/**
 * Customizes a cloned Ready Player Me human character with distinct casual
 * coastal Miami outfits (shirt, trousers, sneakers, skin tone, optional cap).
 */
export function styleHumanVariant(
  root: THREE.Object3D,
  variant: HumanStyleVariant,
): void {
  root.traverse((obj) => {
    if (!(obj as THREE.Mesh).isMesh) return;
    const mesh = obj as THREE.Mesh;
    mesh.castShadow = true;
    mesh.receiveShadow = true;

    const name = mesh.name || '';
    const mat = mesh.material;
    if (!(mat as THREE.MeshStandardMaterial).isMeshStandardMaterial) return;
    const m = (mat as THREE.MeshStandardMaterial).clone();
    const matName = m.name || '';

    if (name.includes('Headwear') || matName.includes('Headwear')) {
      mesh.visible = variant.showHeadwear !== false;
      if (variant.headwearColor !== undefined) {
        m.color.setHex(variant.headwearColor);
      }
      m.roughness = 0.8;
      m.metalness = 0.02;
    } else if (name.includes('Outfit_Top') || matName.includes('Outfit_Top')) {
      m.color.setHex(variant.topColor);
      m.roughness = 0.84;
      m.metalness = 0.02;
    } else if (name.includes('Outfit_Bottom') || matName.includes('Outfit_Bottom')) {
      m.color.setHex(variant.bottomColor);
      m.roughness = 0.86;
      m.metalness = 0.02;
    } else if (name.includes('Outfit_Footwear') || matName.includes('Outfit_Footwear')) {
      m.color.setHex(variant.shoeColor);
      m.roughness = 0.68;
      m.metalness = 0.05;
    } else if (
      (name.includes('Skin') || matName.includes('Skin') || name.includes('Body') || name.includes('Head')) &&
      variant.skinTint !== undefined
    ) {
      m.color.multiply(new THREE.Color(variant.skinTint));
      m.roughness = 0.62;
      m.metalness = 0.0;
    } else if (name.includes('Eye') || matName.includes('Eye')) {
      m.roughness = 0.14;
      m.metalness = 0.05;
    }
    mesh.material = m;
  });
}
