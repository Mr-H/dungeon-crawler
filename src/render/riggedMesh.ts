import * as THREE from 'three';
import { CLASSES, HIRELINGS, ITEMS, SPECIES } from '../srd/compendium';
import { ClassId, HirelingId, ItemDef, MonsterDef, SpeciesId } from '../srd/types';
import { getArmorTextureSet } from './textures';

export interface ArticulatedRig {
  root: THREE.Group;
  hips: THREE.Group;
  torso: THREE.Group;
  armorTorsoSlot: THREE.Group;
  armorHipSlot: THREE.Group;
  head: THREE.Group;
  capeTop: THREE.Group;
  capeBottom: THREE.Group;
  leftShoulder: THREE.Group;
  leftPauldronSlot: THREE.Group;
  leftElbow: THREE.Group;
  leftHand: THREE.Group;
  rightShoulder: THREE.Group;
  rightPauldronSlot: THREE.Group;
  rightElbow: THREE.Group;
  rightHand: THREE.Group;
  leftHip: THREE.Group;
  leftKnee: THREE.Group;
  rightHip: THREE.Group;
  rightKnee: THREE.Group;
  shadow: THREE.Mesh;
  materials: THREE.MeshStandardMaterial[];
  currentWeaponId: string;
  currentOffhandId: string | null;
  currentArmorId: string;
  cloakColor: string;
  accentColor: string;
  classStyle?: ClassId;
  wasAirborne?: boolean;
  landSquash?: number;
}

export interface RigAnimInput {
  yaw: number;
  time: number;
  dt?: number;
  isMoving: boolean;
  strideDist: number;
  jumpY: number;
  jumpVy: number;
  rollProgress: number; // 0 = not rolling, 0..1 = active 360 combat roll
  rollStyle?: 'forward' | 'back' | 'left' | 'right';
  attackProgress: number; // 0 = idle, 0..1 = swing/cast animation
  attackStyle: 'melee' | 'spin' | 'cast';
  attackVariant?: 'slash' | 'backhand' | 'thrust' | 'slam';
  hitFlash: number;
  isProne?: boolean;
}

// === SHARED HIGH-DENSITY SCULPTED LATHE GEOMETRIES (20-segment smooth gothic contours!) ===
const torsoLathePoints = [
  new THREE.Vector2(0.0, 0.0),
  new THREE.Vector2(0.22, 0.02),
  new THREE.Vector2(0.21, 0.14),
  new THREE.Vector2(0.27, 0.3),
  new THREE.Vector2(0.34, 0.48),
  new THREE.Vector2(0.31, 0.56),
  new THREE.Vector2(0.18, 0.58),
  new THREE.Vector2(0.0, 0.58),
];
const SCULPTED_TORSO_GEO = new THREE.LatheGeometry(torsoLathePoints, 20);
SCULPTED_TORSO_GEO.scale(1.06, 1, 0.72);

const robeSkirtPoints = [
  new THREE.Vector2(0.38, -0.68),
  new THREE.Vector2(0.34, -0.45),
  new THREE.Vector2(0.29, -0.2),
  new THREE.Vector2(0.25, 0.04),
];
const SCULPTED_ROBE_SKIRT_GEO = new THREE.LatheGeometry(robeSkirtPoints, 20);
SCULPTED_ROBE_SKIRT_GEO.scale(1.05, 1, 0.85);

const thighPoints = [
  new THREE.Vector2(0.082, -0.42),
  new THREE.Vector2(0.105, -0.24),
  new THREE.Vector2(0.125, -0.06),
  new THREE.Vector2(0.11, 0.0),
];
const SCULPTED_THIGH_GEO = new THREE.LatheGeometry(thighPoints, 16);

const greavePoints = [
  new THREE.Vector2(0.072, -0.38),
  new THREE.Vector2(0.088, -0.22),
  new THREE.Vector2(0.102, -0.06),
  new THREE.Vector2(0.09, 0.0),
];
const SCULPTED_GREAVE_GEO = new THREE.LatheGeometry(greavePoints, 16);

const vambracePoints = [
  new THREE.Vector2(0.066, -0.32),
  new THREE.Vector2(0.082, -0.18),
  new THREE.Vector2(0.094, -0.04),
  new THREE.Vector2(0.082, 0.0),
];
const SCULPTED_VAMBRACE_GEO = new THREE.LatheGeometry(vambracePoints, 16);

let contactShadowTex: THREE.CanvasTexture | null = null;
function getContactShadowTexture(): THREE.CanvasTexture {
  if (contactShadowTex) return contactShadowTex;
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(64, 64, 6, 64, 64, 60);
  g.addColorStop(0.0, 'rgba(2, 2, 6, 0.92)');
  g.addColorStop(0.48, 'rgba(4, 5, 10, 0.72)');
  g.addColorStop(0.8, 'rgba(4, 5, 10, 0.22)');
  g.addColorStop(1.0, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  contactShadowTex = new THREE.CanvasTexture(c);
  return contactShadowTex;
}

function damp(cur: number, target: number, lambda: number, dt: number): number {
  return cur + (target - cur) * (1 - Math.exp(-lambda * dt));
}

function dampAngle(cur: number, target: number, lambda: number, dt: number): number {
  const diff = Math.atan2(Math.sin(target - cur), Math.cos(target - cur));
  return cur + diff * (1 - Math.exp(-lambda * dt));
}

function makeMat(
  materials: THREE.MeshStandardMaterial[],
  color: string,
  roughness = 0.45,
  metalness = 0.4,
  emissive = '#000000',
  emissiveIntensity = 0,
  pbrKind?: 'plate' | 'scale' | 'leather' | 'cloth'
): THREE.MeshStandardMaterial {
  const pbr = pbrKind ? getArmorTextureSet(pbrKind) : undefined;
  const m = new THREE.MeshPhysicalMaterial({
    color,
    roughness,
    metalness,
    emissive,
    emissiveIntensity,
    bumpMap: pbr?.bumpMap,
    bumpScale: pbrKind === 'scale' ? 0.045 : pbrKind === 'plate' ? 0.022 : 0.018,
    roughnessMap: pbr?.roughnessMap,
    clearcoat: pbrKind === 'plate' ? 0.35 : 0,
    clearcoatRoughness: 0.25,
    sheen: pbrKind === 'cloth' ? 0.55 : 0,
    sheenColor: new THREE.Color('#7a95c9'),
  });
  materials.push(m);
  return m;
}

/**
 * Builds high-density sculpted Diablo III 3D weapon meshes attached to the right hand bone.
 */
export function buildWeaponMesh(weapon: ItemDef): THREE.Group {
  const g = new THREE.Group();
  const hiltMat = new THREE.MeshStandardMaterial({ color: '#4d321c', roughness: 0.82, metalness: 0.14 });
  const wrapMat = new THREE.MeshStandardMaterial({ color: '#6e2323', roughness: 0.88 });
  const steelColor =
    weapon.colorHex ??
    (weapon.rarity === 'uncommon' ? '#cfe4ff' : weapon.rarity === 'rare' ? '#ffe8b8' : '#e0e8f2');
  const glowColor =
    weapon.colorHex ??
    (weapon.rarity === 'uncommon'
      ? '#4da6ff'
      : weapon.rarity === 'rare'
        ? '#ffaa33'
        : weapon.rarity === 'legendary'
          ? '#ff8811'
          : '#000000');
  const glowInt = weapon.colorHex
    ? 1.35
    : weapon.rarity === 'legendary'
      ? 0.85
      : weapon.rarity === 'rare'
        ? 0.55
        : weapon.rarity === 'uncommon'
          ? 0.25
          : 0;

  const bladeMat = new THREE.MeshStandardMaterial({
    color: steelColor,
    roughness: 0.2,
    metalness: 0.88,
    emissive: glowColor,
    emissiveIntensity: glowInt,
  });
  const trimMat = new THREE.MeshStandardMaterial({ color: '#cfa349', roughness: 0.28, metalness: 0.82 });

  const id = weapon.id;
  if (id.includes('axe')) {
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.04, 1.68, 14), hiltMat);
    shaft.rotation.x = Math.PI / 2;
    shaft.position.z = 0.56;
    const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.043, 0.043, 0.38, 14), wrapMat);
    grip.rotation.x = Math.PI / 2;
    grip.position.z = 0.05;
    const pommel = new THREE.Mesh(new THREE.OctahedronGeometry(0.068, 1), trimMat);
    pommel.position.z = -0.27;
    const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.056, 0.24, 14), trimMat);
    collar.rotation.x = Math.PI / 2;
    collar.position.z = 1.12;

    const bladeShape = new THREE.Shape();
    bladeShape.moveTo(0, -0.15);
    bladeShape.quadraticCurveTo(0.28, -0.36, 0.46, -0.28);
    bladeShape.quadraticCurveTo(0.55, 0, 0.46, 0.28);
    bladeShape.quadraticCurveTo(0.28, 0.36, 0, 0.15);
    bladeShape.closePath();
    const axeGeo = new THREE.ExtrudeGeometry(bladeShape, {
      depth: 0.045,
      bevelEnabled: true,
      bevelThickness: 0.018,
      bevelSize: 0.018,
      bevelSegments: 4,
    });
    axeGeo.center();
    const bladeR = new THREE.Mesh(axeGeo, bladeMat);
    bladeR.rotation.x = Math.PI / 2;
    bladeR.position.set(0.23, 0, 1.15);
    const bladeL = bladeR.clone();
    bladeL.rotation.z = Math.PI;
    bladeL.scale.set(0.8, 0.84, 1);
    bladeL.position.set(-0.19, 0, 1.15);

    const topSpike = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.3, 10), trimMat);
    topSpike.rotation.x = Math.PI / 2;
    topSpike.position.z = 1.5;
    g.add(shaft, grip, pommel, collar, bladeR, bladeL, topSpike);
  } else if (id.includes('staff')) {
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.044, 1.92, 14), hiltMat);
    shaft.rotation.x = Math.PI / 2;
    shaft.position.z = 0.58;
    const ring1 = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.022, 10, 20), trimMat);
    ring1.position.z = 1.56;
    const ring2 = ring1.clone();
    ring2.rotation.y = Math.PI / 2;
    const orbColor = id === 'staff_of_power' ? '#c266ff' : '#44e5ff';
    const orb = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.15, 1),
      new THREE.MeshStandardMaterial({
        color: orbColor,
        emissive: orbColor,
        emissiveIntensity: 2.3,
        roughness: 0.08,
      })
    );
    orb.position.z = 1.56;
    g.add(shaft, ring1, ring2, orb);
  } else if (id.includes('mace') || id.includes('maul')) {
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.04, 1.2, 14), hiltMat);
    shaft.rotation.x = Math.PI / 2;
    shaft.position.z = 0.42;
    const core = new THREE.Mesh(new THREE.SphereGeometry(0.15, 14, 12), bladeMat);
    core.position.z = 1.0;
    for (let i = 0; i < 6; i++) {
      const flange = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.03, 0.24), trimMat);
      flange.position.z = 1.0;
      flange.rotation.z = (i * Math.PI) / 6;
      g.add(flange);
    }
    const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.14, 14), trimMat);
    collar.rotation.x = Math.PI / 2;
    collar.position.z = 0.78;
    g.add(shaft, core, collar);
  } else if (id.includes('bow')) {
    const arc = new THREE.Mesh(new THREE.TorusGeometry(0.64, 0.032, 10, 24, Math.PI), hiltMat);
    arc.rotation.y = Math.PI / 2;
    arc.position.z = 0.22;
    g.add(arc);
  } else {
    const isHeavy = weapon.isHeavy || weapon.isTwoHanded;
    const isShort = weapon.isLight;
    const len = isHeavy ? 1.56 : isShort ? 0.8 : 1.2;
    const width = isHeavy ? 0.175 : isShort ? 0.078 : 0.118;

    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.036, 0.34, 12), wrapMat);
    handle.rotation.x = Math.PI / 2;
    handle.position.z = 0.02;
    const pommel = new THREE.Mesh(new THREE.SphereGeometry(0.056, 12, 10), trimMat);
    pommel.position.z = -0.17;
    const guard = new THREE.Mesh(new THREE.BoxGeometry(isHeavy ? 0.5 : 0.36, 0.055, 0.085), trimMat);
    guard.position.z = 0.2;
    const blade = new THREE.Mesh(new THREE.BoxGeometry(width, 0.032, len), bladeMat);
    blade.position.z = 0.22 + len / 2;
    const fuller = new THREE.Mesh(new THREE.BoxGeometry(width * 0.32, 0.044, len * 0.76), trimMat);
    fuller.position.z = 0.22 + len * 0.42;
    const tip = new THREE.Mesh(new THREE.ConeGeometry(width * 0.56, 0.26, 4), bladeMat);
    tip.rotation.x = Math.PI / 2;
    tip.rotation.y = Math.PI / 4;
    tip.position.z = 0.22 + len + 0.12;
    g.add(handle, pommel, guard, blade, fuller, tip);
  }

  g.traverse((c) => {
    if (c instanceof THREE.Mesh) c.castShadow = true;
  });
  return g;
}

export function buildShieldMesh(accentColor: string, isEnchanted = false): THREE.Group {
  const g = new THREE.Group();
  const faceMat = new THREE.MeshStandardMaterial({
    color: isEnchanted ? '#4e6282' : '#434c5c',
    roughness: 0.32,
    metalness: 0.78,
    emissive: isEnchanted ? '#2b5ea8' : '#000000',
    emissiveIntensity: isEnchanted ? 0.45 : 0,
  });
  const rimMat = new THREE.MeshStandardMaterial({
    color: accentColor,
    roughness: 0.26,
    metalness: 0.84,
  });

  const shape = new THREE.Shape();
  shape.moveTo(-0.27, 0.38);
  shape.lineTo(0.27, 0.38);
  shape.lineTo(0.25, -0.05);
  shape.quadraticCurveTo(0.19, -0.34, 0, -0.46);
  shape.quadraticCurveTo(-0.19, -0.34, -0.25, -0.05);
  shape.closePath();

  const shieldGeo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.058,
    bevelEnabled: true,
    bevelThickness: 0.022,
    bevelSize: 0.022,
    bevelSegments: 4,
  });
  shieldGeo.center();
  const body = new THREE.Mesh(shieldGeo, faceMat);
  body.rotation.y = Math.PI / 2;
  const crossV = new THREE.Mesh(new THREE.BoxGeometry(0.115, 0.6, 0.082), rimMat);
  const crossH = new THREE.Mesh(new THREE.BoxGeometry(0.115, 0.082, 0.36), rimMat);
  crossH.position.y = 0.1;
  g.add(body, crossV, crossH);
  g.position.set(-0.1, -0.04, 0.14);
  g.traverse((c) => {
    if (c instanceof THREE.Mesh) c.castShadow = true;
  });
  return g;
}

/**
 * Dynamically rebuilds the Hero's visible 3D Armor Tier (Robes, Studded Leather, Scale Mail,
 * Chain Mail, Sanctum Plate +1, Robe of the Archmagi) on torso, hips, and pauldrons!
 */
export function equipRigArmor(rig: ArticulatedRig, armorId: string): void {
  if (rig.currentArmorId === armorId) return;
  rig.currentArmorId = armorId;

  const clear = (g: THREE.Group) => {
    while (g.children.length > 0) g.remove(g.children[0]);
  };
  clear(rig.armorTorsoSlot);
  clear(rig.armorHipSlot);
  clear(rig.leftPauldronSlot);
  clear(rig.rightPauldronSlot);

  const isRobe = armorId === 'robes' || armorId === 'robe_archmagi';
  const isArchmagi = armorId === 'robe_archmagi';
  const isLeather = armorId === 'leather_armor';
  const isScale = armorId === 'scale_mail';
  const isPlatePlus = armorId === 'plate_p1';

  const baseColor = isArchmagi
    ? '#263f8c'
    : isRobe
      ? rig.cloakColor
      : isLeather
        ? '#3f2e24'
        : isScale
          ? '#a69674'
          : isPlatePlus
            ? '#cfd8e8'
            : '#8d99ae';

  const pbrKind: 'plate' | 'scale' | 'leather' | 'cloth' = isRobe
    ? 'cloth'
    : isLeather
      ? 'leather'
      : isScale
        ? 'scale'
        : 'plate';
  const pbr = getArmorTextureSet(pbrKind);

  const mainMat = new THREE.MeshPhysicalMaterial({
    color: baseColor,
    roughness: isRobe ? 0.88 : isLeather ? 0.76 : isPlatePlus ? 0.22 : 0.36,
    metalness: isRobe ? 0.08 : isLeather ? 0.18 : isPlatePlus ? 0.92 : 0.78,
    emissive: isArchmagi ? '#2255cc' : isPlatePlus ? '#382d1a' : '#000000',
    emissiveIntensity: isArchmagi ? 0.45 : isPlatePlus ? 0.22 : 0,
    bumpMap: pbr.bumpMap,
    bumpScale: isScale ? 0.05 : isRobe ? 0.016 : 0.025,
    roughnessMap: pbr.roughnessMap,
    clearcoat: !isRobe && !isLeather ? 0.4 : 0,
    clearcoatRoughness: 0.22,
    sheen: isRobe ? 0.65 : 0,
    sheenColor: new THREE.Color(isArchmagi ? '#78b8ff' : '#96a8d4'),
  });
  const trimMat = new THREE.MeshPhysicalMaterial({
    color: isArchmagi ? '#ffe27a' : isLeather ? '#8f7245' : '#d6aa4e',
    roughness: 0.24,
    metalness: 0.88,
    clearcoat: 0.45,
    clearcoatRoughness: 0.2,
    emissive: isArchmagi ? '#ffbb33' : '#000000',
    emissiveIntensity: isArchmagi ? 0.35 : 0,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: rig.accentColor,
    roughness: 0.32,
    metalness: 0.7,
    emissive: rig.accentColor,
    emissiveIntensity: 0.16,
  });

  // 1. High-Density Sculpted Cuirass / Tunic / Robe Chest
  const cuirass = new THREE.Mesh(SCULPTED_TORSO_GEO, mainMat);
  cuirass.castShadow = true;
  rig.armorTorsoSlot.add(cuirass);

  const gorget = new THREE.Mesh(new THREE.TorusGeometry(0.19, 0.042, 10, 20), trimMat);
  gorget.rotation.x = Math.PI / 2;
  gorget.position.y = 0.56;
  rig.armorTorsoSlot.add(gorget);

  if (isLeather) {
    // Studded Leather diagonal bandolier + brass rivets
    const band = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.085, 0.09), trimMat);
    band.position.set(0, 0.33, 0.21);
    band.rotation.z = 0.58;
    rig.armorTorsoSlot.add(band);
  } else if (isRobe) {
    // Embroidered vertical wizard stole
    const stoleL = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.54, 0.06), trimMat);
    stoleL.position.set(-0.11, 0.3, 0.21);
    const stoleR = stoleL.clone();
    stoleR.position.x = 0.11;
    rig.armorTorsoSlot.add(stoleL, stoleR);
  } else {
    // Embossed gothic breastplate ridge + chest crest
    const ridge = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.44, 0.08), trimMat);
    ridge.position.set(0, 0.31, 0.21);
    const emblem = new THREE.Mesh(new THREE.OctahedronGeometry(0.11, 1), isPlatePlus ? trimMat : accentMat);
    emblem.position.set(0, 0.36, 0.23);
    rig.armorTorsoSlot.add(ridge, emblem);
  }

  // 2. Hip Armor: Flowing Mage Robe Skirt vs. Armored Tassets & Tabard
  if (isRobe) {
    const skirt = new THREE.Mesh(SCULPTED_ROBE_SKIRT_GEO, mainMat);
    skirt.castShadow = true;
    const hem = new THREE.Mesh(new THREE.TorusGeometry(0.38, 0.025, 8, 20), trimMat);
    hem.rotation.x = Math.PI / 2;
    hem.scale.set(1.05, 0.85, 1);
    hem.position.y = -0.66;
    rig.armorHipSlot.add(skirt, hem);
  } else {
    const tabard = new THREE.Mesh(
      new THREE.BoxGeometry(0.24, 0.46, 0.045),
      new THREE.MeshStandardMaterial({ color: rig.cloakColor, roughness: 0.85 })
    );
    tabard.position.set(0, -0.2, 0.19);
    const tassetGeo = new THREE.BoxGeometry(0.065, isPlatePlus ? 0.32 : 0.26, 0.26);
    const tasL = new THREE.Mesh(tassetGeo, mainMat);
    tasL.position.set(-0.28, -0.1, 0);
    tasL.rotation.z = 0.2;
    const tasR = tasL.clone();
    tasR.position.x = 0.28;
    tasR.rotation.z = -0.2;
    rig.armorHipSlot.add(tabard, tasL, tasR);
  }

  // 3. Tier-Adapted Pauldrons (from nimble leather guards up to massive Sanctum Plate!)
  const buildPauldron = (side: -1 | 1) => {
    const g = new THREE.Group();
    if (isRobe) {
      const mantle = new THREE.Mesh(
        new THREE.SphereGeometry(0.18, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.55),
        mainMat
      );
      mantle.rotation.z = side * -0.4;
      const trim = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.022, 8, 18), trimMat);
      trim.rotation.x = Math.PI / 2;
      trim.rotation.y = side * 0.4;
      g.add(mantle, trim);
      if (isArchmagi) {
        const halo = new THREE.Mesh(
          new THREE.TorusGeometry(0.23, 0.014, 8, 20),
          new THREE.MeshBasicMaterial({ color: '#66d9ff' })
        );
        halo.position.set(side * 0.06, 0.12, 0);
        halo.rotation.y = Math.PI / 2;
        g.add(halo);
      }
    } else if (isLeather) {
      const pad = new THREE.Mesh(
        new THREE.SphereGeometry(0.185, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.55),
        mainMat
      );
      pad.rotation.z = side * -0.45;
      const strap = new THREE.Mesh(new THREE.TorusGeometry(0.175, 0.02, 8, 16), trimMat);
      strap.rotation.x = Math.PI / 2;
      g.add(pad, strap);
    } else {
      // Heavy Layered Gothic Diablo III Pauldrons (Scale / Chain / Sanctum Plate +1)
      const rad = isPlatePlus ? 0.26 : isScale ? 0.215 : 0.235;
      const upperPlate = new THREE.Mesh(
        new THREE.SphereGeometry(rad, 18, 14, 0, Math.PI * 2, 0, Math.PI * 0.62),
        mainMat
      );
      upperPlate.rotation.z = side * -0.45;
      upperPlate.position.y = 0.05;
      upperPlate.castShadow = true;

      const lowerPlate = new THREE.Mesh(
        new THREE.SphereGeometry(rad * 0.92, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.48),
        trimMat
      );
      lowerPlate.rotation.z = side * -0.58;
      lowerPlate.position.set(side * 0.05, -0.04, 0);

      const rim = new THREE.Mesh(new THREE.TorusGeometry(rad * 0.96, 0.026, 10, 20), trimMat);
      rim.rotation.x = Math.PI / 2;
      rim.rotation.y = side * 0.45;
      rim.position.y = -0.02;
      g.add(upperPlate, lowerPlate, rim);

      if (rig.classStyle === 'fighter' || isPlatePlus) {
        const spike = new THREE.Mesh(new THREE.ConeGeometry(0.048, isPlatePlus ? 0.26 : 0.21, 10), isPlatePlus ? trimMat : accentMat);
        spike.position.set(side * 0.16, 0.22, 0);
        spike.rotation.z = side * -0.52;
        g.add(spike);
      }
    }
    return g;
  };

  rig.leftPauldronSlot.add(buildPauldron(-1));
  rig.rightPauldronSlot.add(buildPauldron(1));
}

export function createArticulatedHeroRig(
  classId: ClassId,
  speciesId: SpeciesId,
  weaponId: string,
  offhandId: string | null,
  armorId?: string
): ArticulatedRig {
  const cls = CLASSES[classId];
  const sp = SPECIES[speciesId];
  const rig = buildBaseHumanoidRig({
    armorColor: cls.armorColor,
    cloakColor: cls.cloakColor,
    accentColor: cls.accentColor,
    skinColor: sp.skinColor,
    ringColor: cls.accentColor,
    ringRadius: 0.74,
    headStyle: classId === 'wizard' ? 'wizard_hat' : classId === 'rogue' ? 'hood' : 'helm',
    classStyle: classId,
    scale: 1.12,
  });

  equipRigArmor(rig, armorId ?? cls.startingArmorId);
  equipRigWeapons(rig, weaponId, offhandId, cls.accentColor);
  return rig;
}

export function createArticulatedHirelingRig(hirelingId: HirelingId): ArticulatedRig {
  const def = HIRELINGS[hirelingId];
  const rig = buildBaseHumanoidRig({
    armorColor: def.armorColor,
    cloakColor: def.cloakColor,
    accentColor: '#d4af5f',
    skinColor: '#d9b38c',
    ringColor: '#55ddff',
    ringRadius: 0.58,
    headStyle: hirelingId === 'scholar' ? 'wizard_hat' : 'helm',
    classStyle: hirelingId === 'scholar' ? 'wizard' : hirelingId === 'acolyte' ? 'cleric' : 'fighter',
    scale: 0.98,
  });

  const armorId = hirelingId === 'scholar' ? 'robes' : hirelingId === 'acolyte' ? 'scale_mail' : 'chain_mail';
  const weaponId = hirelingId === 'scholar' ? 'quarterstaff' : hirelingId === 'acolyte' ? 'mace' : 'longsword';
  const offhandId = hirelingId === 'vanguard' ? 'shield' : null;
  equipRigArmor(rig, armorId);
  equipRigWeapons(rig, weaponId, offhandId, '#d4af5f');
  return rig;
}

export function createArticulatedMonsterRig(def: MonsterDef, isElite: boolean): {
  rig: ArticulatedRig;
  hpBarFill: THREE.Mesh;
} {
  const scale = def.isBoss ? 1.52 : isElite ? 1.2 : 0.98;
  const rig = buildBaseHumanoidRig({
    armorColor: def.bodyColor,
    cloakColor: def.accentColor,
    accentColor: def.isBoss ? '#00ffd5' : isElite ? '#ffaa22' : def.accentColor,
    skinColor: def.bodyColor,
    ringColor: def.isBoss ? '#00ffd5' : isElite ? '#ffaa22' : '#c93838',
    ringRadius: def.size * 1.05,
    headStyle: def.isBoss ? 'helm' : def.meshStyle === 'shadow' ? 'hood' : 'skull',
    scale,
  });

  equipRigArmor(rig, def.isBoss ? 'plate_p1' : def.meshStyle === 'shadow' ? 'robes' : 'leather_armor');

  // Glowing monster eyes
  const eyeMat = new THREE.MeshStandardMaterial({
    color: def.eyeColor,
    emissive: def.eyeColor,
    emissiveIntensity: 2.6,
  });
  const eyeL = new THREE.Mesh(new THREE.SphereGeometry(0.044, 10, 8), eyeMat);
  eyeL.position.set(-0.072, 0.2, 0.19);
  const eyeR = eyeL.clone();
  eyeR.position.x = 0.072;
  rig.head.add(eyeL, eyeR);

  if (def.meshStyle === 'gargoyle') {
    const wMat = new THREE.MeshStandardMaterial({ color: def.accentColor, roughness: 0.85 });
    const wGeo = new THREE.BoxGeometry(0.92, 0.64, 0.07);
    const wL = new THREE.Mesh(wGeo, wMat);
    wL.position.set(-0.52, 0.46, -0.2);
    wL.rotation.set(0, -0.35, 0.32);
    const wR = wL.clone();
    wR.position.x = 0.52;
    wR.rotation.set(0, 0.35, -0.32);
    rig.torso.add(wL, wR);
  }

  if (def.isBoss) {
    equipRigWeapons(rig, 'vorpal_greatsword', null, '#00ffd5');
  } else if (def.isRanged) {
    equipRigWeapons(rig, 'longbow', null, def.accentColor);
  } else if (def.meshStyle === 'skeleton' || def.meshStyle === 'wight') {
    equipRigWeapons(rig, 'longsword', null, def.accentColor);
  }

  const barWidth = def.isBoss ? 2.0 : isElite ? 1.3 : 0.95;
  const barY = def.height + 0.58;
  const barBg = new THREE.Mesh(
    new THREE.PlaneGeometry(barWidth, 0.11),
    new THREE.MeshBasicMaterial({ color: '#110d14', side: THREE.DoubleSide })
  );
  barBg.position.set(0, barY, 0);
  const hpBarFill = new THREE.Mesh(
    new THREE.PlaneGeometry(barWidth - 0.04, 0.07),
    new THREE.MeshBasicMaterial({
      color: def.isBoss ? '#00ffd5' : isElite ? '#ffaa22' : '#d93636',
      side: THREE.DoubleSide,
    })
  );
  hpBarFill.position.set(0, barY, 0.01);
  rig.root.add(barBg, hpBarFill);

  return { rig, hpBarFill };
}

export function equipRigWeapons(
  rig: ArticulatedRig,
  weaponId: string,
  offhandId: string | null,
  accentColor: string
): void {
  if (rig.currentWeaponId !== weaponId) {
    while (rig.rightHand.children.length > 0) rig.rightHand.remove(rig.rightHand.children[0]);
    const wDef = ITEMS[weaponId];
    if (wDef) {
      rig.rightHand.add(buildWeaponMesh(wDef));
    }
    rig.currentWeaponId = weaponId;
  }

  const effectiveOffhand =
    offhandId ?? (rig.classStyle === 'rogue' ? '__rogue_dagger' : rig.classStyle === 'wizard' ? '__wizard_orb' : null);

  if (rig.currentOffhandId !== effectiveOffhand) {
    while (rig.leftHand.children.length > 0) rig.leftHand.remove(rig.leftHand.children[0]);
    if (effectiveOffhand === '__rogue_dagger') {
      rig.leftHand.add(buildWeaponMesh(ITEMS.dagger_twin));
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
      orb.position.set(0, -0.06, 0.14);
      rig.leftHand.add(orb);
    } else if (effectiveOffhand) {
      rig.leftHand.add(buildShieldMesh(accentColor, effectiveOffhand === 'shield_p1'));
    }
    rig.currentOffhandId = effectiveOffhand;
  }
}

function buildBaseHumanoidRig(cfg: {
  armorColor: string;
  cloakColor: string;
  accentColor: string;
  skinColor: string;
  ringColor: string;
  ringRadius: number;
  headStyle: 'helm' | 'wizard_hat' | 'hood' | 'skull';
  classStyle?: ClassId;
  scale: number;
}): ArticulatedRig {
  const root = new THREE.Group();
  const materials: THREE.MeshStandardMaterial[] = [];

  const armorMat = makeMat(materials, cfg.armorColor, 0.34, 0.78, '#000000', 0, 'plate');
  const darkMetalMat = makeMat(materials, '#262a34', 0.48, 0.68, '#000000', 0, 'plate');
  const leatherMat = makeMat(materials, '#3d281b', 0.8, 0.14, '#000000', 0, 'leather');
  const cloakMat = makeMat(materials, cfg.cloakColor, 0.88, 0.06, '#000000', 0, 'cloth');
  const accentMat = makeMat(materials, cfg.accentColor, 0.28, 0.78, cfg.accentColor, 0.14, 'plate');
  const goldTrimMat = makeMat(materials, '#d6aa4e', 0.24, 0.88, '#000000', 0, 'plate');
  const skinMat = makeMat(materials, cfg.skinColor, 0.68, 0.05);

  const shadowGeo = new THREE.PlaneGeometry(cfg.ringRadius * 2.15, cfg.ringRadius * 2.15);
  shadowGeo.rotateX(-Math.PI / 2);
  const shadow = new THREE.Mesh(
    shadowGeo,
    new THREE.MeshBasicMaterial({
      map: getContactShadowTexture(),
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
    })
  );
  shadow.position.y = 0.015;
  root.add(shadow);

  const ringGeo = new THREE.RingGeometry(cfg.ringRadius * 0.85, cfg.ringRadius, 32);
  ringGeo.rotateX(-Math.PI / 2);
  const ring = new THREE.Mesh(
    ringGeo,
    new THREE.MeshBasicMaterial({
      color: cfg.ringColor,
      transparent: true,
      opacity: 0.55,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );
  ring.position.y = 0.025;
  root.add(ring);

  // === HIPS ===
  const hips = new THREE.Group();
  hips.position.y = 0.85 * cfg.scale;
  hips.scale.setScalar(cfg.scale);
  root.add(hips);

  const pelvis = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.22, 0.22, 18), darkMetalMat);
  pelvis.scale.set(1.1, 1, 0.78);
  const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.268, 0.268, 0.095, 18), leatherMat);
  belt.scale.set(1.12, 1, 0.82);
  belt.position.y = 0.06;
  const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.115, 0.115, 0.055), goldTrimMat);
  buckle.position.set(0, 0.06, 0.215);
  const armorHipSlot = new THREE.Group();
  hips.add(pelvis, belt, buckle, armorHipSlot);

  // === HIGH-DENSITY SCULPTED LEGS ===
  const buildLeg = (side: -1 | 1) => {
    const hip = new THREE.Group();
    hip.position.set(side * 0.15, -0.08, 0);
    hips.add(hip);

    const thigh = new THREE.Mesh(SCULPTED_THIGH_GEO, darkMetalMat);
    thigh.castShadow = true;
    hip.add(thigh);

    const knee = new THREE.Group();
    knee.position.set(0, -0.42, 0);
    hip.add(knee);

    const kneeCap = new THREE.Mesh(new THREE.SphereGeometry(0.098, 14, 12), armorMat);
    kneeCap.scale.set(0.95, 1.1, 1.15);
    kneeCap.position.set(0, 0, 0.035);
    const greave = new THREE.Mesh(SCULPTED_GREAVE_GEO, armorMat);
    greave.castShadow = true;
    const bootBase = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.11, 0.28), leatherMat);
    bootBase.position.set(0, -0.37, 0.055);
    bootBase.castShadow = true;
    const toeCap = new THREE.Mesh(new THREE.SphereGeometry(0.08, 14, 10), armorMat);
    toeCap.scale.set(1, 0.65, 1.35);
    toeCap.position.set(0, -0.37, 0.17);
    knee.add(kneeCap, greave, bootBase, toeCap);
    return { hip, knee };
  };
  const leftLeg = buildLeg(-1);
  const rightLeg = buildLeg(1);

  // === TORSO + DYNAMIC ARMOR SLOT ===
  const torso = new THREE.Group();
  torso.position.y = 0.12;
  hips.add(torso);

  const armorTorsoSlot = new THREE.Group();
  torso.add(armorTorsoSlot);

  // === 2-SEGMENT ARTICULATED FLOWING CAPE ===
  const capeTop = new THREE.Group();
  capeTop.position.set(0, 0.53, -0.19);
  torso.add(capeTop);
  const capeUpper = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.52, 0.05), cloakMat);
  capeUpper.position.set(0, -0.26, -0.04);
  capeUpper.castShadow = true;
  capeTop.add(capeUpper);

  const capeBottom = new THREE.Group();
  capeBottom.position.set(0, -0.5, -0.04);
  capeTop.add(capeBottom);
  const capeLower = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.48, 0.045), cloakMat);
  capeLower.position.set(0, -0.24, 0);
  capeLower.castShadow = true;
  const capeHem = new THREE.Mesh(new THREE.BoxGeometry(0.67, 0.06, 0.05), goldTrimMat);
  capeHem.position.set(0, -0.46, 0);
  capeBottom.add(capeLower, capeHem);

  // === HIGH-DENSITY HEAD & ICONIC HEADGEAR ===
  const head = new THREE.Group();
  head.position.set(0, 0.62, 0);
  torso.add(head);

  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.2, 18, 14), skinMat);
  skull.position.y = 0.18;
  skull.castShadow = true;
  head.add(skull);

  if (cfg.headStyle === 'helm') {
    const dome = new THREE.Mesh(new THREE.SphereGeometry(0.228, 20, 14), armorMat);
    dome.position.y = 0.23;
    const faceGuard = new THREE.Mesh(new THREE.CylinderGeometry(0.215, 0.18, 0.24, 18), armorMat);
    faceGuard.position.y = 0.14;
    const visorSlit = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.042, 0.19), darkMetalMat);
    visorSlit.position.set(0, 0.2, 0.14);
    const browTrim = new THREE.Mesh(new THREE.TorusGeometry(0.215, 0.022, 10, 22), goldTrimMat);
    browTrim.rotation.x = Math.PI / 2;
    browTrim.position.y = 0.25;
    head.add(dome, faceGuard, visorSlit, browTrim);

    if (cfg.classStyle === 'cleric') {
      const crestPlate = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.24, 0.36), goldTrimMat);
      crestPlate.position.set(0, 0.45, 0);
      head.add(crestPlate);
    } else {
      const plume1 = new THREE.Mesh(new THREE.ConeGeometry(0.082, 0.34, 12), accentMat);
      plume1.position.set(0, 0.46, -0.04);
      plume1.rotation.x = -0.68;
      const plume2 = new THREE.Mesh(new THREE.ConeGeometry(0.068, 0.36, 12), accentMat);
      plume2.position.set(0, 0.41, -0.22);
      plume2.rotation.x = -1.32;
      const plume3 = new THREE.Mesh(new THREE.ConeGeometry(0.052, 0.3, 10), accentMat);
      plume3.position.set(0, 0.3, -0.36);
      plume3.rotation.x = -1.75;
      head.add(plume1, plume2, plume3);
    }
  } else if (cfg.headStyle === 'wizard_hat') {
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.5, 0.04, 24), cloakMat);
    brim.position.y = 0.3;
    brim.rotation.x = -0.06;
    const coneLower = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.48, 18), cloakMat);
    coneLower.position.set(0, 0.52, -0.03);
    coneLower.rotation.x = -0.14;
    const coneTip = new THREE.Mesh(new THREE.ConeGeometry(0.115, 0.34, 14), cloakMat);
    coneTip.position.set(0, 0.75, -0.16);
    coneTip.rotation.x = -0.68;
    const hatBand = new THREE.Mesh(new THREE.CylinderGeometry(0.23, 0.25, 0.068, 18), goldTrimMat);
    hatBand.position.y = 0.34;
    head.add(brim, coneLower, coneTip, hatBand);
  } else if (cfg.headStyle === 'hood') {
    const cowl = new THREE.Mesh(new THREE.SphereGeometry(0.255, 18, 14), cloakMat);
    cowl.position.set(0, 0.22, -0.02);
    const hoodTail = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.4, 14), cloakMat);
    hoodTail.position.set(0, 0.32, -0.18);
    hoodTail.rotation.x = -0.95;
    const mask = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.12, 0.16), darkMetalMat);
    mask.position.set(0, 0.11, 0.14);
    head.add(cowl, hoodTail, mask);
  }

  // === HIGH-DENSITY SCULPTED ARMS ===
  const buildArm = (side: -1 | 1) => {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * 0.4, 0.5, 0);
    torso.add(shoulder);

    const pauldronSlot = new THREE.Group();
    shoulder.add(pauldronSlot);

    const upperArm = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.08, 0.36, 14), darkMetalMat);
    upperArm.position.y = -0.2;
    upperArm.castShadow = true;
    shoulder.add(upperArm);

    const elbow = new THREE.Group();
    elbow.position.set(0, -0.38, 0);
    shoulder.add(elbow);

    const elbowCap = new THREE.Mesh(new THREE.SphereGeometry(0.082, 12, 10), armorMat);
    const vambrace = new THREE.Mesh(SCULPTED_VAMBRACE_GEO, armorMat);
    vambrace.castShadow = true;
    elbow.add(elbowCap, vambrace);

    const hand = new THREE.Group();
    hand.position.set(0, -0.32, 0.04);
    elbow.add(hand);

    const gauntlet = new THREE.Mesh(new THREE.SphereGeometry(0.086, 12, 10), armorMat);
    hand.add(gauntlet);

    return { shoulder, pauldronSlot, elbow, hand };
  };

  const leftArm = buildArm(-1);
  const rightArm = buildArm(1);

  return {
    root,
    hips,
    torso,
    armorTorsoSlot,
    armorHipSlot,
    head,
    capeTop,
    capeBottom,
    leftShoulder: leftArm.shoulder,
    leftPauldronSlot: leftArm.pauldronSlot,
    leftElbow: leftArm.elbow,
    leftHand: leftArm.hand,
    rightShoulder: rightArm.shoulder,
    rightPauldronSlot: rightArm.pauldronSlot,
    rightElbow: rightArm.elbow,
    rightHand: rightArm.hand,
    leftHip: leftLeg.hip,
    leftKnee: leftLeg.knee,
    rightHip: rightLeg.hip,
    rightKnee: rightLeg.knee,
    shadow,
    materials,
    currentWeaponId: '',
    currentOffhandId: null,
    currentArmorId: '',
    cloakColor: cfg.cloakColor,
    accentColor: cfg.accentColor,
    classStyle: cfg.classStyle,
  };
}

/**
 * Procedural Skeletal Animation Solver with Fluid Bone Damping & Landing Recovery Crouch
 */
export function updateArticulatedRig(rig: ArticulatedRig, a: RigAnimInput): void {
  const dt = Math.min(0.05, a.dt ?? 0.016);
  const baseHipY = 0.85 * rig.hips.scale.y;

  // Detect touchdown from a jump to trigger a weighty landing recovery crouch!
  const isAirborne = a.jumpY > 0.04;
  if (rig.wasAirborne && !isAirborne) {
    rig.landSquash = 1.0;
  }
  rig.wasAirborne = isAirborne;
  if ((rig.landSquash ?? 0) > 0) {
    rig.landSquash = Math.max(0, (rig.landSquash ?? 0) - dt * 5.2);
  }
  const crouch = Math.sin((rig.landSquash ?? 0) * Math.PI) * 0.14;

  // Compute target pose angles first, then smoothly damp every bone toward target!
  let tHipY = baseHipY - crouch;
  let tHipPitch = 0;
  let tHipRollZ = 0;
  let tHipYaw = a.yaw;
  let tTorsoY = 0.12;
  let tTorsoPitch = crouch * 1.4;
  let tTorsoYaw = 0;
  let tHeadYaw = 0;
  let tLHip = -crouch * 2.2;
  let tLKnee = crouch * 4.0;
  let tRHip = -crouch * 2.2;
  let tRKnee = crouch * 4.0;
  let tLShX = -0.1;
  let tLShZ = 0.16;
  let tLElbX = -0.38;
  let tRShX = -0.24;
  let tRShY = 0;
  let tRShZ = -0.16;
  let tRElbX = -0.44;
  let tCapeTop = 0.14 + Math.sin(a.time * 2.5) * 0.05;
  let tCapeBot = Math.sin(a.time * 3.4 - 0.8) * 0.1;
  let tShadow = 1.0;

  if (a.rollProgress > 0) {
    const r = a.rollProgress;
    const arcY = Math.sin(r * Math.PI) * 0.45;
    tHipY = baseHipY - 0.18 + arcY;
    const style = a.rollStyle ?? 'forward';
    if (style === 'forward') tHipPitch = r * Math.PI * 2;
    else if (style === 'back') tHipPitch = -r * Math.PI * 2;
    else if (style === 'left') tHipRollZ = r * Math.PI * 2;
    else tHipRollZ = -r * Math.PI * 2;
    tLHip = -1.15;
    tLKnee = 1.65;
    tRHip = -1.15;
    tRKnee = 1.65;
    tLShX = -0.95;
    tRShX = -0.95;
    tCapeTop = 0.85;
    tCapeBot = 0.45;
    tShadow = 1.0 - arcY * 0.4;
  } else if (a.jumpY > 0.02) {
    tHipY = baseHipY + a.jumpY;
    const rising = a.jumpVy > 0;
    tTorsoPitch = rising ? -0.14 : 0.18;
    tLHip = rising ? -0.68 : -0.32;
    tLKnee = rising ? 1.1 : 0.55;
    tRHip = rising ? 0.32 : -0.15;
    tRKnee = rising ? 0.65 : 0.35;
    tLShX = rising ? -0.95 : -0.45;
    tLShZ = 0.44;
    tRShX = rising ? -1.18 : -0.52;
    tRShZ = -0.36;
    tCapeTop = rising ? 0.85 : 1.15;
    tCapeBot = rising ? 0.35 : -0.25;
    tShadow = Math.max(0.42, 1.0 - a.jumpY * 0.24);
  } else if (a.isMoving) {
    const phase = a.strideDist * 2.55;
    const s = Math.sin(phase);
    const c = Math.cos(phase);
    tHipY = baseHipY - Math.abs(s) * 0.045 - crouch;
    tLHip = s * 0.72;
    tLKnee = Math.max(0, -c) * 0.92 + 0.08;
    tRHip = -s * 0.72;
    tRKnee = Math.max(0, c) * 0.92 + 0.08;
    tTorsoPitch = 0.17 + crouch;
    tTorsoYaw = -s * 0.22;
    tHeadYaw = s * 0.14;
    tLShX = -s * 0.56;
    tLElbX = -0.56;
    tRShX = s * 0.48 - 0.18;
    tRElbX = -0.48;
    tCapeTop = 0.56 + Math.abs(s) * 0.26;
    tCapeBot = Math.sin(phase - 1.1) * 0.28 + 0.18;
    tShadow = 1.0 + Math.abs(s) * 0.06;
  } else {
    tTorsoY = 0.12 + Math.sin(a.time * 2.6) * 0.015;
    tTorsoYaw = Math.sin(a.time * 1.4) * 0.04;
  }

  if (a.attackProgress > 0 && a.rollProgress <= 0) {
    const p = a.attackProgress;
    if (a.attackStyle === 'spin') {
      tHipYaw = a.yaw + p * Math.PI * 2;
      tRShX = -0.2;
      tRShZ = -1.28;
      tRElbX = -0.18;
      tTorsoPitch = 0.24;
      tCapeTop = 1.05;
      tCapeBot = 0.35;
    } else if (a.attackStyle === 'cast') {
      const thrust = Math.sin(p * Math.PI);
      tTorsoPitch = -0.15 * thrust;
      tLShX = -1.38 * thrust;
      tLShZ = 0.36;
      tRShX = -1.48 * thrust;
      tRShZ = -0.36;
      tLElbX = -0.22;
      tRElbX = -0.22;
    } else {
      let swingYaw = 0;
      let swingPitch = 0;
      if (p < 0.28) {
        const t = p / 0.28;
        swingYaw = -0.92 * t;
        swingPitch = -1.45 * t;
      } else {
        const t = (p - 0.28) / 0.72;
        const ease = 1 - Math.pow(1 - t, 3);
        swingYaw = -0.92 + 2.25 * ease;
        swingPitch = -1.45 + 2.18 * ease;
      }
      tTorsoYaw += swingYaw * 0.68;
      tTorsoPitch += 0.2 * Math.sin(p * Math.PI);
      tRShX = swingPitch;
      tRShY = swingYaw * 0.45;
      tRShZ = -0.36;
      tRElbX = -0.24;
    }
  }

  // Smooth exponential damping across all skeletal joints (snappy during attacks/rolls, fluid between states!)
  const bodyRate = a.rollProgress > 0 || a.attackProgress > 0 ? 28 : 16;
  rig.hips.rotation.order = 'YXZ';
  rig.hips.position.y = a.jumpY > 0.02 ? tHipY : damp(rig.hips.position.y, tHipY, 20, dt);
  rig.hips.rotation.x = a.rollProgress > 0 ? tHipPitch : damp(rig.hips.rotation.x, tHipPitch, 22, dt);
  rig.hips.rotation.z = a.rollProgress > 0 ? tHipRollZ : damp(rig.hips.rotation.z, tHipRollZ, 22, dt);
  rig.hips.rotation.y =
    a.attackStyle === 'spin' && a.attackProgress > 0
      ? tHipYaw
      : dampAngle(rig.hips.rotation.y, tHipYaw, 18, dt);

  rig.torso.position.y = damp(rig.torso.position.y, tTorsoY, 16, dt);
  rig.torso.rotation.x = damp(rig.torso.rotation.x, tTorsoPitch, bodyRate, dt);
  rig.torso.rotation.y = damp(rig.torso.rotation.y, tTorsoYaw, bodyRate, dt);
  rig.head.rotation.y = damp(rig.head.rotation.y, tHeadYaw, 16, dt);

  rig.leftHip.rotation.x = damp(rig.leftHip.rotation.x, tLHip, 20, dt);
  rig.leftKnee.rotation.x = damp(rig.leftKnee.rotation.x, tLKnee, 20, dt);
  rig.rightHip.rotation.x = damp(rig.rightHip.rotation.x, tRHip, 20, dt);
  rig.rightKnee.rotation.x = damp(rig.rightKnee.rotation.x, tRKnee, 20, dt);

  rig.leftShoulder.rotation.x = damp(rig.leftShoulder.rotation.x, tLShX, bodyRate, dt);
  rig.leftShoulder.rotation.z = damp(rig.leftShoulder.rotation.z, tLShZ, bodyRate, dt);
  rig.leftElbow.rotation.x = damp(rig.leftElbow.rotation.x, tLElbX, bodyRate, dt);

  rig.rightShoulder.rotation.x = damp(rig.rightShoulder.rotation.x, tRShX, bodyRate, dt);
  rig.rightShoulder.rotation.y = damp(rig.rightShoulder.rotation.y, tRShY, bodyRate, dt);
  rig.rightShoulder.rotation.z = damp(rig.rightShoulder.rotation.z, tRShZ, bodyRate, dt);
  rig.rightElbow.rotation.x = damp(rig.rightElbow.rotation.x, tRElbX, bodyRate, dt);

  rig.capeTop.rotation.x = damp(rig.capeTop.rotation.x, tCapeTop, 12, dt);
  rig.capeBottom.rotation.x = damp(rig.capeBottom.rotation.x, tCapeBot, 10, dt);
  rig.shadow.scale.setScalar(damp(rig.shadow.scale.x, tShadow, 18, dt));

  for (const m of rig.materials) {
    if (a.hitFlash > 0) {
      m.emissive.set('#ff3333');
      m.emissiveIntensity = 1.25;
    } else if (m.emissiveIntensity > 0.4) {
      m.emissive.set('#000000');
      m.emissiveIntensity = 0;
    }
  }
}
