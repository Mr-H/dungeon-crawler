import * as THREE from 'three';
import { GLTF, GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import { ITEMS } from '../srd/compendium';
import { ClassId } from '../srd/types';
import { buildShieldMesh, buildWeaponMesh, RigAnimInput } from './riggedMesh';
import { getArmorTextureSet } from './textures';

const loader = new GLTFLoader();
const gltfCache = new Map<string, Promise<GLTF | null>>();

function loadGltfCached(url: string): Promise<GLTF | null> {
  const existing = gltfCache.get(url);
  if (existing) return existing;
  const p = new Promise<GLTF | null>((resolve) => {
    loader.load(
      url,
      (gltf) => resolve(gltf),
      undefined,
      () => resolve(null)
    );
  });
  gltfCache.set(url, p);
  return p;
}

type AnimStateKey = 'idle' | 'walk' | 'jump' | 'roll' | 'melee' | 'spin' | 'cast';

export interface GltfCharacterInstance {
  root: THREE.Group;
  modelHolder: THREE.Group;
  rollPivot: THREE.Group;
  shadow: THREE.Mesh;
  mixer: THREE.AnimationMixer | null;
  actions: Partial<Record<AnimStateKey, THREE.AnimationAction>>;
  currentState: AnimStateKey | null;
  rightHandBone: THREE.Object3D | null;
  leftHandBone: THREE.Object3D | null;
  rightArmBone: THREE.Object3D | null;
  rightForeArmBone: THREE.Object3D | null;
  leftArmBone: THREE.Object3D | null;
  spineBone: THREE.Object3D | null;
  headBone: THREE.Object3D | null;
  rightWeaponMount: THREE.Group;
  swingPivot: THREE.Group;
  leftOffhandMount: THREE.Group;
  materials: THREE.MeshStandardMaterial[];
  currentWeaponId: string;
  currentOffhandId: string | null;
  isMixamo: boolean;
  boneAttachScale: number;
  classStyle?: ClassId;
  enemyStyle?: 'skeleton' | 'zombie' | 'ghoul' | 'wight' | 'boss';
  accentColor: string;
  cloakColor: string;
  ready: boolean;
}

function findClip(clips: THREE.AnimationClip[], candidates: string[]): THREE.AnimationClip | undefined {
  for (const name of candidates) {
    const exact = clips.find((c) => c.name.toLowerCase() === name.toLowerCase());
    if (exact) return exact;
  }
  for (const name of candidates) {
    const partial = clips.find((c) => c.name.toLowerCase().includes(name.toLowerCase()));
    if (partial) return partial;
  }
  return undefined;
}

let sharedShadowTex: THREE.CanvasTexture | null = null;
function getRadialShadowTex(): THREE.CanvasTexture {
  if (sharedShadowTex) return sharedShadowTex;
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(64, 64, 6, 64, 64, 60);
  g.addColorStop(0.0, 'rgba(2, 2, 6, 0.92)');
  g.addColorStop(0.5, 'rgba(4, 5, 10, 0.68)');
  g.addColorStop(0.82, 'rgba(4, 5, 10, 0.22)');
  g.addColorStop(1.0, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  sharedShadowTex = new THREE.CanvasTexture(c);
  return sharedShadowTex;
}

export function createGltfCharacter(params: {
  modelUrl: string;
  scale: number;
  ringColor: string;
  ringRadius: number;
  accentColor: string;
  cloakColor?: string;
  tintColor?: string;
  classStyle?: ClassId;
  enemyStyle?: 'skeleton' | 'zombie' | 'ghoul' | 'wight' | 'boss';
  weaponId?: string;
  offhandId?: string | null;
  deChibify?: boolean;
  fallbackRoot?: THREE.Group;
}): GltfCharacterInstance {
  const root = new THREE.Group();
  const modelHolder = new THREE.Group();
  const rollPivot = new THREE.Group();
  // Pivot rolls around the character's center of mass (y = 0.9m) so head never clips underground!
  rollPivot.position.y = 0.9;
  modelHolder.add(rollPivot);
  root.add(modelHolder);

  const shadowGeo = new THREE.PlaneGeometry(params.ringRadius * 2.15, params.ringRadius * 2.15);
  shadowGeo.rotateX(-Math.PI / 2);
  const shadow = new THREE.Mesh(
    shadowGeo,
    new THREE.MeshBasicMaterial({
      map: getRadialShadowTex(),
      transparent: true,
      opacity: 0.94,
      depthWrite: false,
    })
  );
  shadow.position.y = 0.015;
  root.add(shadow);

  const ringGeo = new THREE.RingGeometry(params.ringRadius * 0.85, params.ringRadius, 32);
  ringGeo.rotateX(-Math.PI / 2);
  const ring = new THREE.Mesh(
    ringGeo,
    new THREE.MeshBasicMaterial({
      color: params.ringColor,
      transparent: true,
      opacity: 0.56,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );
  ring.position.y = 0.025;
  root.add(ring);

  if (params.fallbackRoot) {
    root.add(params.fallbackRoot);
  }

  const rightWeaponMount = new THREE.Group();
  const swingPivot = new THREE.Group();
  swingPivot.visible = false;
  // Mounted on rollPivot (y = 0.9) so y = +0.26 puts the swinging weapon right at torso/shoulder height (1.16m)!
  swingPivot.position.set(0, 0.26, 0.15);
  rollPivot.add(swingPivot);
  const leftOffhandMount = new THREE.Group();
  const isMixamo = params.modelUrl.toLowerCase().includes('soldier');

  const inst: GltfCharacterInstance = {
    root,
    modelHolder,
    rollPivot,
    shadow,
    mixer: null,
    actions: {},
    currentState: null,
    rightHandBone: null,
    leftHandBone: null,
    rightArmBone: null,
    rightForeArmBone: null,
    leftArmBone: null,
    spineBone: null,
    headBone: null,
    rightWeaponMount,
    swingPivot,
    leftOffhandMount,
    materials: [],
    currentWeaponId: '',
    currentOffhandId: null,
    isMixamo,
    boneAttachScale: isMixamo ? 112 : 0.95,
    classStyle: params.classStyle,
    enemyStyle: params.enemyStyle,
    accentColor: params.accentColor,
    cloakColor: params.cloakColor ?? '#6e191e',
    ready: false,
  };

  loadGltfCached(params.modelUrl).then((gltf) => {
    if (!gltf) return;
    const cloned = SkeletonUtils.clone(gltf.scene);

    if (params.enemyStyle === 'skeleton') {
      // Lean, realistic adult undead skeletal warrior proportions
      cloned.scale.set(params.scale * 0.88, params.scale * 1.03, params.scale * 0.88);
    } else if (params.enemyStyle === 'ghoul') {
      cloned.scale.set(params.scale * 0.86, params.scale * 0.96, params.scale * 0.9);
    } else if (params.enemyStyle === 'zombie') {
      cloned.scale.set(params.scale * 1.04, params.scale * 0.98, params.scale * 1.04);
    } else if (params.deChibify) {
      cloned.scale.set(params.scale * 0.82, params.scale * 1.12, params.scale * 0.82);
    } else {
      cloned.scale.setScalar(params.scale);
    }
    // Mixamo Soldier.glb faces -Z by default; flip to +Z so yaw aligns with forward movement
    if (isMixamo) {
      cloned.rotation.y = Math.PI;
    }

    const platePbr = getArmorTextureSet('plate');
    cloned.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.castShadow = true;
        obj.receiveShadow = true;
        // Prevent Three.js SkinnedMesh bounding-sphere frustum culling from hiding characters!
        obj.frustumCulled = false;
        if (obj.material) {
          const mat = (obj.material as THREE.MeshStandardMaterial).clone();
          if (isMixamo) {
            if (params.enemyStyle === 'zombie' || params.enemyStyle === 'ghoul') {
              mat.metalness = 0.18;
              mat.roughness = 0.84;
            } else if (params.enemyStyle === 'skeleton') {
              mat.metalness = 0.42;
              mat.roughness = 0.62;
            } else {
              // Give Mixamo Vanguard rich dark-fantasy hammered gothic steel PBR finish!
              mat.metalness = Math.max(0.65, mat.metalness ?? 0.65);
              mat.roughness = Math.min(0.45, Math.max(0.24, mat.roughness ?? 0.35));
            }
            mat.bumpMap = platePbr.bumpMap;
            mat.bumpScale = 0.015;
          }
          if (params.tintColor && mat.color) {
            mat.color.lerp(
              new THREE.Color(params.tintColor),
              params.enemyStyle ? 0.68 : isMixamo ? 0.42 : 0.25
            );
          }
          obj.material = mat;
          inst.materials.push(mat);
        }
      }
      const n = obj.name.toLowerCase().replace(/[:_\-\.]/g, '');
      if (!inst.rightHandBone && (n === 'handslotr' || n === 'mixamorigrighthand' || n === 'handr' || n === 'righthand')) {
        inst.rightHandBone = obj;
      }
      if (!inst.leftHandBone && (n === 'handslotl' || n === 'mixamoriglefthand' || n === 'handl' || n === 'lefthand')) {
        inst.leftHandBone = obj;
      }
      if (!inst.rightArmBone && (n === 'mixamorigrightarm' || n === 'upperarmr' || n === 'rightarm')) {
        inst.rightArmBone = obj;
      }
      if (!inst.rightForeArmBone && (n === 'mixamorigrightforearm' || n === 'lowerarmr' || n === 'rightforearm')) {
        inst.rightForeArmBone = obj;
      }
      if (!inst.leftArmBone && (n === 'mixamorigleftarm' || n === 'upperarml' || n === 'leftarm')) {
        inst.leftArmBone = obj;
      }
      if (!inst.spineBone && (n === 'mixamorigspine2' || n === 'chest' || n === 'spine2')) {
        inst.spineBone = obj;
      }
      if (!inst.headBone && (n === 'mixamorighead' || n === 'head')) {
        inst.headBone = obj;
      }
    });

    // Shrink oversized chibi head bone on KayKit skeletons so they look realistic & gaunt
    if (params.deChibify && inst.headBone) {
      inst.headBone.scale.setScalar(0.62);
    }

    // Hide any baked-in default KayKit weapons/shields on hand sockets
    if (!isMixamo) {
      if (inst.rightHandBone) inst.rightHandBone.children.forEach((c) => (c.visible = false));
      if (inst.leftHandBone) inst.leftHandBone.children.forEach((c) => (c.visible = false));
    }

    // Socket weapon & shield mounts onto real skeleton hand bones
    if (inst.rightHandBone) {
      if (isMixamo) {
        // Angle blade/axe/staff cleanly forward & upward out of the hand so it's always clearly visible!
        inst.rightWeaponMount.rotation.set(-0.45, 0.3, 0.15);
        inst.rightWeaponMount.position.set(0, 12, 8);
      }
      inst.rightHandBone.add(inst.rightWeaponMount);
    }
    if (inst.leftHandBone) {
      if (isMixamo) {
        inst.leftOffhandMount.rotation.set(0, 0, 0);
        inst.leftOffhandMount.position.set(-6, 8, 6);
      }
      inst.leftHandBone.add(inst.leftOffhandMount);
    }

    // Attach Gothic Dark-Fantasy Cape & Class/Undead Headgear to Mixamo skeleton!
    if (isMixamo) {
      if (inst.enemyStyle) attachUndeadDress(inst);
      else attachDarkFantasyDress(inst);
    }

    // Offset model down by -0.9 inside rollPivot so boots rest flush at y=0 while tumbling around waist!
    cloned.position.y = -0.9;
    rollPivot.add(cloned);

    // Setup AnimationMixer & bind motion-capture animation clips
    if (gltf.animations.length > 0) {
      const mixer = new THREE.AnimationMixer(cloned);
      inst.mixer = mixer;

      const clipMap: Record<AnimStateKey, string[]> = {
        idle: ['Idle', '1H_Melee_Idle', '2H_Melee_Idle'],
        walk: ['Run', 'Running_A', 'Walk', 'Walking_A'],
        jump: ['Jump_Full_Short', 'Jump_Idle', 'Run'],
        roll: ['Dodge_Forward', 'Run'],
        melee: ['1H_Melee_Attack_Slice_Diagonal', '2H_Melee_Attack_Slice', '1H_Melee_Attack_Chop'],
        spin: ['2H_Melee_Attack_Spin', '1H_Melee_Attack_Slice_Horizontal'],
        cast: ['Spellcast_Shoot', 'Spellcast_Raise', 'Spellcasting'],
      };

      (Object.keys(clipMap) as AnimStateKey[]).forEach((key) => {
        const clip = findClip(gltf.animations, clipMap[key]);
        if (clip) {
          const action = mixer.clipAction(clip);
          if (!isMixamo && (key === 'melee' || key === 'spin' || key === 'cast' || key === 'roll' || key === 'jump')) {
            action.setLoop(THREE.LoopOnce, 1);
            action.clampWhenFinished = true;
          }
          inst.actions[key] = action;
        }
      });

      if (inst.actions.idle) {
        inst.actions.idle.play();
        inst.currentState = 'idle';
      }
    }

    if (params.fallbackRoot) {
      params.fallbackRoot.visible = false;
    }
    inst.ready = true;

    if (params.weaponId) {
      equipGltfWeapons(inst, params.weaponId, params.offhandId ?? null);
    }
  });

  return inst;
}

/** Attaches a flowing Gothic Cape + Class Plume/Hat/Hood onto the realistic Mixamo skeleton */
function attachDarkFantasyDress(inst: GltfCharacterInstance): void {
  const clothPbr = getArmorTextureSet('cloth');
  const capeMat = new THREE.MeshPhysicalMaterial({
    color: inst.cloakColor,
    roughness: 0.88,
    metalness: 0.06,
    bumpMap: clothPbr.bumpMap,
    bumpScale: 0.018,
    sheen: 0.55,
    sheenColor: new THREE.Color('#8aa4d6'),
    side: THREE.DoubleSide,
  });
  const goldMat = new THREE.MeshStandardMaterial({
    color: '#d4aa4e',
    roughness: 0.25,
    metalness: 0.86,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: inst.accentColor,
    roughness: 0.35,
    metalness: 0.55,
  });

  // Flowing Gothic Cape anchored broadly across upper back/shoulders (Mixamo units = cm)
  if (inst.spineBone) {
    const capeGroup = new THREE.Group();
    capeGroup.position.set(0, 18, -16);
    const cape = new THREE.Mesh(new THREE.BoxGeometry(54, 104, 3.5), capeMat);
    cape.position.set(0, -52, -8);
    cape.rotation.x = 0.2;
    cape.castShadow = true;
    const hem = new THREE.Mesh(new THREE.BoxGeometry(55, 5, 4), goldMat);
    hem.position.set(0, -101, -18);
    capeGroup.add(cape, hem);
    inst.spineBone.add(capeGroup);
  }

  // Class-specific gothic headgear crest on Head bone
  if (inst.headBone) {
    if (inst.classStyle === 'wizard') {
      const hatGroup = new THREE.Group();
      hatGroup.position.set(0, 16, 0);
      const brim = new THREE.Mesh(new THREE.CylinderGeometry(30, 32, 2.5, 22), capeMat);
      const cone = new THREE.Mesh(new THREE.ConeGeometry(16, 40, 16), capeMat);
      cone.position.set(0, 20, -3);
      cone.rotation.x = -0.22;
      const band = new THREE.Mesh(new THREE.CylinderGeometry(15, 16.5, 4.5, 16), goldMat);
      band.position.y = 3;
      hatGroup.add(brim, cone, band);
      inst.headBone.add(hatGroup);
    } else if (inst.classStyle === 'rogue') {
      const cowl = new THREE.Mesh(new THREE.SphereGeometry(16.5, 16, 12), capeMat);
      cowl.position.set(0, 10, -2);
      inst.headBone.add(cowl);
    } else if (inst.classStyle === 'cleric') {
      const crest = new THREE.Mesh(new THREE.BoxGeometry(4, 16, 26), goldMat);
      crest.position.set(0, 22, -2);
      inst.headBone.add(crest);
    } else {
      // Sweeping Fighter Horsehair Plume
      const plume = new THREE.Mesh(new THREE.ConeGeometry(5.5, 28, 10), accentMat);
      plume.position.set(0, 22, -8);
      plume.rotation.x = -1.05;
      inst.headBone.add(plume);
    }
  }
}

/** Attaches realistic dark-fantasy undead gear (skulls, glowing eyes, horned helms, sovereign crown, tattered shrouds) */
function attachUndeadDress(inst: GltfCharacterInstance): void {
  const style = inst.enemyStyle!;
  const clothPbr = getArmorTextureSet('cloth');
  const shroudMat = new THREE.MeshPhysicalMaterial({
    color: inst.cloakColor,
    roughness: 0.92,
    metalness: 0.05,
    bumpMap: clothPbr.bumpMap,
    bumpScale: 0.02,
    side: THREE.DoubleSide,
  });
  const boneMat = new THREE.MeshStandardMaterial({
    color: '#d8ccb2',
    roughness: 0.65,
    metalness: 0.08,
  });
  const darkIronMat = new THREE.MeshStandardMaterial({
    color: '#222630',
    roughness: 0.38,
    metalness: 0.82,
  });
  const eyeColor =
    style === 'boss' || style === 'wight'
      ? '#00ffd5'
      : style === 'zombie'
        ? '#88ff44'
        : '#ff3b22';
  const eyeMat = new THREE.MeshStandardMaterial({
    color: eyeColor,
    emissive: eyeColor,
    emissiveIntensity: 3.2,
  });

  // Tattered crypt shroud/cape on spine (except feral ghouls)
  if (inst.spineBone && style !== 'ghoul') {
    const capeGroup = new THREE.Group();
    capeGroup.position.set(0, 18, -16);
    const capeW = style === 'boss' ? 62 : 48;
    const capeH = style === 'boss' ? 112 : 92;
    const cape = new THREE.Mesh(new THREE.BoxGeometry(capeW, capeH, 3), shroudMat);
    cape.position.set(0, -capeH / 2, -8);
    cape.rotation.x = 0.22;
    cape.castShadow = true;
    capeGroup.add(cape);
    inst.spineBone.add(capeGroup);
  }

  // Headgear + Glowing Undead Eyes (Mixamo head bone faces +Z in local cm space)
  if (inst.headBone) {
    const eyeL = new THREE.Mesh(new THREE.SphereGeometry(2.4, 8, 8), eyeMat);
    eyeL.position.set(-4.6, 8, 12.8);
    const eyeR = eyeL.clone();
    eyeR.position.x = 4.6;
    inst.headBone.add(eyeL, eyeR);

    if (style === 'skeleton') {
      // Sculpted bone skull faceplate + cranium over the helmet
      const skull = new THREE.Mesh(new THREE.SphereGeometry(12.8, 14, 12), boneMat);
      skull.position.set(0, 10, 1.5);
      const jaw = new THREE.Mesh(new THREE.BoxGeometry(11, 8, 10), boneMat);
      jaw.position.set(0, 1.5, 5.5);
      inst.headBone.add(skull, jaw);
    } else if (style === 'wight' || style === 'boss') {
      // Curved obsidian death-knight war horns
      const hornGeo = new THREE.ConeGeometry(3.2, 22, 8);
      const hornL = new THREE.Mesh(hornGeo, darkIronMat);
      hornL.position.set(-12, 20, -1);
      hornL.rotation.z = 0.55;
      hornL.rotation.x = 0.25;
      const hornR = new THREE.Mesh(hornGeo, darkIronMat);
      hornR.position.set(12, 20, -1);
      hornR.rotation.z = -0.55;
      hornR.rotation.x = 0.25;
      inst.headBone.add(hornL, hornR);

      if (style === 'boss') {
        // 5-spired glowing Sovereign Crown for Lord Malakor
        const crownBand = new THREE.Mesh(new THREE.CylinderGeometry(13.5, 13.5, 4, 16, 1, true), darkIronMat);
        crownBand.position.set(0, 18, 0);
        inst.headBone.add(crownBand);
        for (let i = 0; i < 5; i++) {
          const ang = (i / 5) * Math.PI * 2;
          const spire = new THREE.Mesh(new THREE.ConeGeometry(2.2, 13, 6), eyeMat);
          spire.position.set(Math.sin(ang) * 13, 25, Math.cos(ang) * 13);
          inst.headBone.add(spire);
        }
      }
    }
  }
}

export function equipGltfWeapons(
  inst: GltfCharacterInstance,
  weaponId: string,
  offhandId: string | null
): void {
  if (!inst.ready) return;

  if (inst.currentWeaponId !== weaponId && inst.rightHandBone) {
    while (inst.rightWeaponMount.children.length > 0) {
      inst.rightWeaponMount.remove(inst.rightWeaponMount.children[0]);
    }
    while (inst.swingPivot.children.length > 0) {
      inst.swingPivot.remove(inst.swingPivot.children[0]);
    }
    const wDef = ITEMS[weaponId];
    if (wDef) {
      const wMesh = buildWeaponMesh(wDef);
      wMesh.scale.setScalar(inst.boneAttachScale);
      inst.rightWeaponMount.add(wMesh);

      // Dedicated clean-axis 3D weapon mesh for unmistakable full-arc swings, stabs & overhead slams!
      const swingMesh = buildWeaponMesh(wDef);
      swingMesh.scale.setScalar(1.38);
      swingMesh.position.set(0, 0, 0.36);
      inst.swingPivot.add(swingMesh);
    }
    inst.currentWeaponId = weaponId;
  }

  const effectiveOffhand =
    offhandId ?? (inst.classStyle === 'rogue' ? '__rogue_dagger' : inst.classStyle === 'wizard' ? '__wizard_orb' : null);

  if (inst.currentOffhandId !== effectiveOffhand && inst.leftHandBone) {
    while (inst.leftOffhandMount.children.length > 0) {
      inst.leftOffhandMount.remove(inst.leftOffhandMount.children[0]);
    }
    if (effectiveOffhand === '__rogue_dagger') {
      const d = buildWeaponMesh(ITEMS.dagger_twin);
      d.scale.setScalar(inst.boneAttachScale * 0.9);
      inst.leftOffhandMount.add(d);
    } else if (effectiveOffhand === '__wizard_orb') {
      const orb = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.11, 1),
        new THREE.MeshStandardMaterial({
          color: '#55e5ff',
          emissive: '#33ccff',
          emissiveIntensity: 2.2,
          roughness: 0.1,
        })
      );
      orb.scale.setScalar(inst.boneAttachScale);
      inst.leftOffhandMount.add(orb);
    } else if (effectiveOffhand) {
      const sh = buildShieldMesh(inst.accentColor, effectiveOffhand === 'shield_p1');
      sh.scale.setScalar(inst.boneAttachScale * 0.92);
      inst.leftOffhandMount.add(sh);
    }
    inst.currentOffhandId = effectiveOffhand;
  }
}

export function updateGltfCharacter(inst: GltfCharacterInstance, a: RigAnimInput): void {
  if (!inst.ready) return;
  const dt = Math.min(0.05, a.dt ?? 0.016);

  inst.modelHolder.rotation.order = 'YXZ';
  const diff = Math.atan2(
    Math.sin(a.yaw - inst.modelHolder.rotation.y),
    Math.cos(a.yaw - inst.modelHolder.rotation.y)
  );
  inst.modelHolder.rotation.y += diff * (1 - Math.exp(-18 * dt));

  if (a.rollProgress > 0) {
    const arcY = Math.sin(a.rollProgress * Math.PI) * 0.35;
    inst.modelHolder.position.y = arcY;
    const style = a.rollStyle ?? 'forward';
    if (inst.isMixamo || !inst.actions.roll) {
      inst.rollPivot.rotation.x =
        style === 'forward' ? a.rollProgress * Math.PI * 2 : style === 'back' ? -a.rollProgress * Math.PI * 2 : 0;
      inst.rollPivot.rotation.z =
        style === 'left' ? a.rollProgress * Math.PI * 2 : style === 'right' ? -a.rollProgress * Math.PI * 2 : 0;
    } else {
      inst.rollPivot.rotation.set(0, 0, 0);
    }
    inst.shadow.scale.setScalar(1.0 - arcY * 0.35);
  } else if (a.jumpY > 0.02) {
    inst.modelHolder.position.y = a.jumpY;
    inst.rollPivot.rotation.set(0, 0, 0);
    inst.shadow.scale.setScalar(Math.max(0.42, 1.0 - a.jumpY * 0.22));
  } else {
    inst.modelHolder.position.y = 0;
    inst.rollPivot.rotation.set(a.isProne ? Math.PI / 2.1 : 0, 0, 0);
    inst.shadow.scale.setScalar(1.0);
  }

  // Pick AnimationMixer state (Mixamo uses Idle/Run + procedural combat bone overlay!)
  let desired: AnimStateKey = 'idle';
  if (!inst.isMixamo) {
    if (a.rollProgress > 0) desired = 'roll';
    else if (a.attackProgress > 0) desired = a.attackStyle;
    else if (a.jumpY > 0.05) desired = 'jump';
    else if (a.isMoving) desired = 'walk';
  } else {
    desired = a.isMoving || a.jumpY > 0.05 ? 'walk' : 'idle';
  }

  const targetAction = inst.actions[desired] ?? inst.actions.idle;
  if (inst.mixer && targetAction && inst.currentState !== desired) {
    const prev = inst.currentState ? inst.actions[inst.currentState] : undefined;
    targetAction.reset();
    targetAction.setEffectiveTimeScale(
      desired === 'melee' || desired === 'spin' ? 1.55 : desired === 'walk' && inst.isMixamo ? 1.15 : 1.0
    );
    targetAction.setEffectiveWeight(1);
    targetAction.play();
    if (prev && prev !== targetAction) {
      prev.crossFadeTo(targetAction, 0.14, false);
    }
    inst.currentState = desired;
  }

  inst.mixer?.update(dt);

  // Additive Full-Body Weapon Swing / Backhand / Thrust / Overhead Slam overlay for Mixamo Soldier.glb!
  if (inst.isMixamo && a.attackProgress > 0 && a.rollProgress <= 0) {
    const p = a.attackProgress;
    const variant = a.attackVariant ?? 'slash';
    const showSwingWeapon = a.attackStyle === 'melee' || a.attackStyle === 'spin';
    inst.rightWeaponMount.visible = !showSwingWeapon;
    inst.swingPivot.visible = showSwingWeapon;

    // Subtle forward combat step-lunge during impact window so strikes feel weighty!
    const lunge = Math.sin(Math.min(1, p * 1.15) * Math.PI) * (variant === 'thrust' ? 0.34 : 0.2);
    inst.modelHolder.position.x = Math.sin(a.yaw) * lunge;
    inst.modelHolder.position.z = Math.cos(a.yaw) * lunge;

    if (a.attackStyle === 'spin') {
      inst.modelHolder.rotation.y = a.yaw + p * Math.PI * 2;
      inst.swingPivot.position.set(0, 0.26, 0.15);
      inst.swingPivot.rotation.set(0, p * Math.PI * 2, Math.PI / 2);
      if (inst.rightArmBone) inst.rightArmBone.rotation.z -= 1.35;
      if (inst.rightForeArmBone) inst.rightForeArmBone.rotation.y -= 0.7;
    } else if (a.attackStyle === 'cast') {
      const thrust = Math.sin(p * Math.PI);
      if (inst.rightArmBone) inst.rightArmBone.rotation.x -= 1.25 * thrust;
      if (inst.leftArmBone) inst.leftArmBone.rotation.x -= 1.25 * thrust;
      if (inst.spineBone) inst.spineBone.rotation.x += 0.22 * thrust;
    } else if (variant === 'thrust') {
      // Piercing Lunge Thrust: draw back to hip -> stab straight forward (+Z) into target!
      const thrust = p < 0.24 ? -(p / 0.24) * 0.45 : p < 0.65 ? -0.45 + ((p - 0.24) / 0.41) * 1.45 : 1.0 * (1 - (p - 0.65) / 0.35);
      inst.swingPivot.position.set(-0.22, 0.24, 0.15 + thrust * 0.85);
      inst.swingPivot.rotation.set(0.05, 0, 0);
      if (inst.rightArmBone) {
        inst.rightArmBone.rotation.x -= thrust * 0.95;
        inst.rightArmBone.rotation.z -= 0.45;
      }
      if (inst.rightForeArmBone) inst.rightForeArmBone.rotation.x -= thrust * 0.55;
      if (inst.spineBone) {
        inst.spineBone.rotation.x += Math.max(0, thrust) * 0.26;
        inst.spineBone.rotation.y += thrust * 0.32;
      }
    } else if (variant === 'slam') {
      // Heavy Overhead Cleave / Crush: hoist blade/hammer high overhead -> smash straight down!
      const slamT = p < 0.32 ? p / 0.32 : p < 0.68 ? 1 - ((p - 0.32) / 0.36) * 2.1 : -1.1 + ((p - 0.68) / 0.32) * 0.7;
      inst.swingPivot.position.set(-0.12, 0.42 + Math.max(0, slamT) * 0.35, 0.2);
      inst.swingPivot.rotation.set(-slamT * 1.35, 0, 0);
      if (inst.rightArmBone) {
        inst.rightArmBone.rotation.x -= slamT * 1.15;
        inst.rightArmBone.rotation.z -= 0.35;
      }
      if (inst.rightForeArmBone) inst.rightForeArmBone.rotation.x -= slamT * 0.45;
      if (inst.spineBone) inst.spineBone.rotation.x -= slamT * 0.25;
    } else {
      // Wide Forehand ('slash') or Reverse Backhand ('backhand') 160-degree horizontal weapon sweep!
      const dir = variant === 'backhand' ? -1 : 1;
      const sweepNorm = p < 0.22 ? -(p / 0.22) : p < 0.72 ? -1 + ((p - 0.22) / 0.5) * 2.15 : 1.15 * (1 - (p - 0.72) / 0.28);
      inst.swingPivot.position.set(0, 0.28, 0.18);
      inst.swingPivot.rotation.set(0.18 * dir, sweepNorm * 1.45 * dir, (Math.PI / 2 - 0.25) * dir);
      if (inst.rightArmBone) {
        inst.rightArmBone.rotation.x += sweepNorm * 1.15 * dir;
        inst.rightArmBone.rotation.y += sweepNorm * 0.95 * dir;
        inst.rightArmBone.rotation.z -= 0.65;
      }
      if (inst.rightForeArmBone) {
        inst.rightForeArmBone.rotation.y += sweepNorm * 0.6 * dir;
      }
      if (inst.spineBone) {
        inst.spineBone.rotation.y += sweepNorm * 0.58 * dir;
        inst.spineBone.rotation.x += Math.sin(p * Math.PI) * 0.22;
      }
    }
  } else if (inst.isMixamo) {
    inst.rightWeaponMount.visible = true;
    inst.swingPivot.visible = false;
    inst.modelHolder.position.x = 0;
    inst.modelHolder.position.z = 0;
  }

  for (const m of inst.materials) {
    if (a.hitFlash > 0) {
      m.emissive.set('#ff3333');
      m.emissiveIntensity = 1.1;
    } else if (m.emissiveIntensity > 0.3) {
      m.emissive.set('#000000');
      m.emissiveIntensity = 0;
    }
  }
}
