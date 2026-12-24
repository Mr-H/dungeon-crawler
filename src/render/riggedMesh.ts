import * as THREE from 'three';
import { CLASSES, HIRELINGS, ITEMS, SPECIES } from '../srd/compendium';
import { ClassId, HirelingId, ItemDef, MonsterDef, SpeciesId } from '../srd/types';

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
}

export interface RigAnimInput {
  yaw: number;
  time: number;
  isMoving: boolean;
  strideDist: number;
  jumpY: number;
  jumpVy: number;
  rollProgress: number; // 0 = not rolling, 0..1 = active 360 combat roll
  attackProgress: number; // 0 = idle, 0..1 = swing/cast animation
  attackStyle: 'melee' | 'spin' | 'cast';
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

function makeMat(
  materials: THREE.MeshStandardMaterial[],
  color: string,
  roughness = 0.45,
  metalness = 0.4,
  emissive = '#000000',
  emissiveIntensity = 0
): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({
    color,
    roughness,
    metalness,
    emissive,
    emissiveIntensity,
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

  const mainMat = new THREE.MeshStandardMaterial({
    color: baseColor,
    roughness: isRobe ? 0.85 : isLeather ? 0.72 : isPlatePlus ? 0.22 : 0.36,
    metalness: isRobe ? 0.1 : isLeather ? 0.2 : isPlatePlus ? 0.88 : 0.68,
    emissive: isArchmagi ? '#2255cc' : isPlatePlus ? '#443822' : '#000000',
    emissiveIntensity: isArchmagi ? 0.45 : isPlatePlus ? 0.25 : 0,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: isArchmagi ? '#ffe27a' : isLeather ? '#8f7245' : '#cfa349',
    roughness: 0.28,
    metalness: 0.82,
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

  const armorMat = makeMat(materials, cfg.armorColor, 0.34, 0.72);
  const darkMetalMat = makeMat(materials, '#262a34', 0.48, 0.62);
  const leatherMat = makeMat(materials, '#3d281b', 0.8, 0.14);
  const cloakMat = makeMat(materials, cfg.cloakColor, 0.86, 0.06);
  const accentMat = makeMat(materials, cfg.accentColor, 0.28, 0.75, cfg.accentColor, 0.14);
  const goldTrimMat = makeMat(materials, '#cfa349', 0.28, 0.82);
  const skinMat = makeMat(materials, cfg.skinColor, 0.68, 0.06);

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
 * Procedural Skeletal Animation Solver (YXZ Euler order so 360° rolls align with facing!)
 */
export function updateArticulatedRig(rig: ArticulatedRig, a: RigAnimInput): void {
  const baseHipY = 0.85 * rig.hips.scale.y;

  rig.hips.rotation.order = 'YXZ';
  rig.hips.rotation.set(0, a.yaw, 0);
  rig.torso.position.y = 0.12;
  rig.torso.rotation.set(0, 0, 0);
  rig.head.rotation.set(0, 0, 0);
  rig.leftHip.rotation.set(0, 0, 0);
  rig.leftKnee.rotation.set(0, 0, 0);
  rig.rightHip.rotation.set(0, 0, 0);
  rig.rightKnee.rotation.set(0, 0, 0);
  rig.leftShoulder.rotation.set(-0.1, 0, 0.16);
  rig.leftElbow.rotation.set(-0.38, 0, 0);
  rig.rightShoulder.rotation.set(-0.24, 0, -0.16);
  rig.rightElbow.rotation.set(-0.44, 0, 0);

  let capeLift = 0.14 + Math.sin(a.time * 2.5) * 0.05;
  let capeRipple = Math.sin(a.time * 3.4 - 0.8) * 0.1;

  if (a.rollProgress > 0) {
    const r = a.rollProgress;
    const arcY = Math.sin(r * Math.PI) * 0.45;
    rig.hips.position.y = baseHipY - 0.18 + arcY;
    rig.hips.rotation.x = r * Math.PI * 2;
    rig.leftHip.rotation.x = -1.15;
    rig.leftKnee.rotation.x = 1.65;
    rig.rightHip.rotation.x = -1.15;
    rig.rightKnee.rotation.x = 1.65;
    rig.leftShoulder.rotation.x = -0.95;
    rig.rightShoulder.rotation.x = -0.95;
    rig.capeTop.rotation.x = 0.85;
    rig.capeBottom.rotation.x = 0.45;
    rig.shadow.scale.setScalar(1.0 - arcY * 0.4);
  } else if (a.jumpY > 0.02) {
    rig.hips.position.y = baseHipY + a.jumpY;
    const rising = a.jumpVy > 0;
    rig.torso.rotation.x = rising ? -0.14 : 0.18;
    rig.leftHip.rotation.x = rising ? -0.68 : -0.32;
    rig.leftKnee.rotation.x = rising ? 1.1 : 0.55;
    rig.rightHip.rotation.x = rising ? 0.32 : -0.15;
    rig.rightKnee.rotation.x = rising ? 0.65 : 0.35;
    rig.leftShoulder.rotation.x = rising ? -0.95 : -0.45;
    rig.leftShoulder.rotation.z = 0.44;
    rig.rightShoulder.rotation.x = rising ? -1.18 : -0.52;
    rig.rightShoulder.rotation.z = -0.36;
    rig.capeTop.rotation.x = rising ? 0.85 : 1.15;
    rig.capeBottom.rotation.x = rising ? 0.35 : -0.25;
    rig.shadow.scale.setScalar(Math.max(0.42, 1.0 - a.jumpY * 0.24));
  } else if (a.isMoving) {
    const phase = a.strideDist * 2.55;
    const s = Math.sin(phase);
    const c = Math.cos(phase);

    // Realistic grounded gait: hips dip slightly at wide stride so the planted boot stays on the floor!
    const hipDip = -Math.abs(s) * 0.045;
    rig.hips.position.y = baseHipY + hipDip;

    rig.leftHip.rotation.x = s * 0.72;
    rig.leftKnee.rotation.x = Math.max(0, -c) * 0.92 + 0.08;
    rig.rightHip.rotation.x = -s * 0.72;
    rig.rightKnee.rotation.x = Math.max(0, c) * 0.92 + 0.08;

    rig.torso.rotation.x = 0.17;
    rig.torso.rotation.y = -s * 0.22;
    rig.head.rotation.y = s * 0.14;

    rig.leftShoulder.rotation.x = -s * 0.56;
    rig.leftElbow.rotation.x = -0.56;
    rig.rightShoulder.rotation.x = s * 0.48 - 0.18;
    rig.rightElbow.rotation.x = -0.48;

    capeLift = 0.56 + Math.abs(s) * 0.26;
    capeRipple = Math.sin(phase - 1.1) * 0.28 + 0.18;
    rig.capeTop.rotation.x = capeLift;
    rig.capeBottom.rotation.x = capeRipple;
    rig.shadow.scale.setScalar(1.0 + Math.abs(s) * 0.06);
  } else {
    // Grounded Idle: boots stay 100% planted on the stone; only the upper torso breathes!
    rig.hips.position.y = baseHipY;
    rig.torso.position.y = 0.12 + Math.sin(a.time * 2.6) * 0.015;
    rig.torso.rotation.y = Math.sin(a.time * 1.4) * 0.04;
    rig.capeTop.rotation.x = capeLift;
    rig.capeBottom.rotation.x = capeRipple;
    rig.shadow.scale.setScalar(1.0);
  }

  if (a.attackProgress > 0 && a.rollProgress <= 0) {
    const p = a.attackProgress;
    if (a.attackStyle === 'spin') {
      rig.hips.rotation.y = a.yaw + p * Math.PI * 2;
      rig.rightShoulder.rotation.set(-0.2, 0, -1.28);
      rig.rightElbow.rotation.set(-0.18, 0, 0);
      rig.torso.rotation.x = 0.24;
      rig.capeTop.rotation.x = 1.05;
      rig.capeBottom.rotation.x = 0.35;
    } else if (a.attackStyle === 'cast') {
      const thrust = Math.sin(p * Math.PI);
      rig.torso.rotation.x = -0.15 * thrust;
      rig.leftShoulder.rotation.set(-1.38 * thrust, 0, 0.36);
      rig.rightShoulder.rotation.set(-1.48 * thrust, 0, -0.36);
      rig.leftElbow.rotation.set(-0.22, 0, 0);
      rig.rightElbow.rotation.set(-0.22, 0, 0);
    } else {
      let swingYaw = 0;
      let swingPitch = 0;
      if (p < 0.28) {
        const t = p / 0.28;
        swingYaw = -0.9 * t;
        swingPitch = -1.42 * t;
      } else {
        const t = (p - 0.28) / 0.72;
        const ease = 1 - Math.pow(1 - t, 3);
        swingYaw = -0.9 + 2.2 * ease;
        swingPitch = -1.42 + 2.15 * ease;
      }
      rig.torso.rotation.y += swingYaw * 0.68;
      rig.torso.rotation.x += 0.2 * Math.sin(p * Math.PI);
      rig.rightShoulder.rotation.set(swingPitch, swingYaw * 0.45, -0.36);
      rig.rightElbow.rotation.set(-0.24, 0, 0);
    }
  }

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
