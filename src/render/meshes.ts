import * as THREE from 'three';
import { CLASSES, HIRELINGS, SPECIES } from '../srd/compendium';
import { ClassId, HirelingId, MonsterDef, SpeciesId } from '../srd/types';

export interface CharacterRig {
  root: THREE.Group;
  body: THREE.Group;
  weaponPivot: THREE.Group;
  auraRing: THREE.Mesh;
  materials: THREE.MeshStandardMaterial[];
}

export function createHeroMesh(classId: ClassId, speciesId: SpeciesId): CharacterRig {
  const cls = CLASSES[classId];
  const sp = SPECIES[speciesId];
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  const materials: THREE.MeshStandardMaterial[] = [];
  const makeMat = (color: string, roughness = 0.65, metalness = 0.25, emissive = '#000000', emissiveInt = 0) => {
    const m = new THREE.MeshStandardMaterial({
      color,
      roughness,
      metalness,
      emissive,
      emissiveIntensity: emissiveInt,
    });
    materials.push(m);
    return m;
  };

  // Diablo-style grounded contact ring
  const ringGeo = new THREE.RingGeometry(0.55, 0.72, 24);
  ringGeo.rotateX(-Math.PI / 2);
  const ringMat = new THREE.MeshBasicMaterial({
    color: cls.accentColor,
    transparent: true,
    opacity: 0.55,
    side: THREE.DoubleSide,
  });
  const auraRing = new THREE.Mesh(ringGeo, ringMat);
  auraRing.position.y = 0.04;
  root.add(auraRing);

  // Stylized chunky Diablo III proportions (broad pauldrons, crisp silhouette)
  const armorMat = makeMat(cls.armorColor, 0.45, 0.55);
  const cloakMat = makeMat(cls.cloakColor, 0.85, 0.05);
  const skinMat = makeMat(sp.skinColor, 0.7, 0.05);
  const accentMat = makeMat(cls.accentColor, 0.35, 0.6, cls.accentColor, 0.2);

  // Legs / Lower Robe
  const lower = new THREE.Mesh(
    classId === 'wizard'
      ? new THREE.ConeGeometry(0.45, 0.85, 8)
      : new THREE.CylinderGeometry(0.28, 0.34, 0.75, 8),
    classId === 'wizard' ? cloakMat : armorMat
  );
  lower.position.y = 0.4;
  lower.castShadow = true;
  body.add(lower);

  // Torso
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.68, 0.44), armorMat);
  torso.position.y = 1.02;
  torso.castShadow = true;
  body.add(torso);

  // Iconic Oversized Pauldrons
  const pauldronGeo = new THREE.SphereGeometry(0.25, 8, 8);
  const leftP = new THREE.Mesh(pauldronGeo, accentMat);
  leftP.position.set(-0.44, 1.24, 0);
  leftP.castShadow = true;
  const rightP = leftP.clone();
  rightP.position.x = 0.44;
  body.add(leftP, rightP);

  // Flowing Gothic Cloak
  const cloak = new THREE.Mesh(new THREE.BoxGeometry(0.62, 1.0, 0.14), cloakMat);
  cloak.position.set(0, 0.86, -0.26);
  cloak.rotation.x = 0.14;
  cloak.castShadow = true;
  body.add(cloak);

  // Head
  const head = new THREE.Mesh(new THREE.DodecahedronGeometry(0.26, 0), skinMat);
  head.position.y = 1.58;
  head.castShadow = true;
  body.add(head);

  // Class headgear silhouette
  if (classId === 'wizard') {
    const hat = new THREE.Mesh(new THREE.ConeGeometry(0.38, 0.65, 8), cloakMat);
    hat.position.y = 1.98;
    hat.rotation.x = -0.15;
    body.add(hat);
  } else if (classId === 'fighter' || classId === 'cleric') {
    const helm = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.32, 0.46), armorMat);
    helm.position.y = 1.68;
    body.add(helm);
    const crest = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.25, 0.42), accentMat);
    crest.position.y = 1.9;
    body.add(crest);
  } else if (classId === 'rogue') {
    const hood = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.45, 7), cloakMat);
    hood.position.set(0, 1.78, -0.05);
    body.add(hood);
  }

  // Weapon Pivot (swings dramatically on attack!)
  const weaponPivot = new THREE.Group();
  weaponPivot.position.set(0.48, 1.05, 0.22);
  body.add(weaponPivot);

  const bladeMat = makeMat('#d8e2ec', 0.25, 0.85, cls.accentColor, 0.15);
  const hiltMat = makeMat('#6e4b2c', 0.8, 0.1);

  if (classId === 'wizard') {
    const staff = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 1.95, 6), hiltMat);
    staff.position.set(0, 0.2, 0.35);
    staff.rotation.x = 0.35;
    const orb = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.18, 0),
      makeMat('#66ccff', 0.1, 0.1, '#44b8ff', 1.6)
    );
    orb.position.set(0, 1.15, 0.7);
    weaponPivot.add(staff, orb);
  } else if (classId === 'cleric') {
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.1, 6), hiltMat);
    handle.rotation.x = Math.PI / 2.6;
    handle.position.set(0, 0.1, 0.4);
    const maceHead = new THREE.Mesh(new THREE.OctahedronGeometry(0.22, 0), accentMat);
    maceHead.position.set(0, 0.3, 0.82);
    weaponPivot.add(handle, maceHead);
    // Shield on off-hand
    const shield = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.78, 0.56), accentMat);
    shield.position.set(-0.52, 0.98, 0.28);
    body.add(shield);
  } else {
    const blade = new THREE.Mesh(
      new THREE.BoxGeometry(classId === 'fighter' ? 0.16 : 0.1, 0.08, classId === 'fighter' ? 1.55 : 1.05),
      bladeMat
    );
    blade.position.set(0, 0.08, classId === 'fighter' ? 0.85 : 0.55);
    const guard = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.1, 0.1), accentMat);
    guard.position.set(0, 0.08, 0.15);
    weaponPivot.add(blade, guard);
  }

  return { root, body, weaponPivot, auraRing, materials };
}

export function createHirelingMesh(hirelingId: HirelingId): CharacterRig {
  const def = HIRELINGS[hirelingId];
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const materials: THREE.MeshStandardMaterial[] = [];

  const armorMat = new THREE.MeshStandardMaterial({ color: def.armorColor, roughness: 0.5, metalness: 0.45 });
  const cloakMat = new THREE.MeshStandardMaterial({ color: def.cloakColor, roughness: 0.85 });
  materials.push(armorMat, cloakMat);

  const ringGeo = new THREE.RingGeometry(0.42, 0.54, 20);
  ringGeo.rotateX(-Math.PI / 2);
  const auraRing = new THREE.Mesh(
    ringGeo,
    new THREE.MeshBasicMaterial({ color: '#55ddff', transparent: true, opacity: 0.45, side: THREE.DoubleSide })
  );
  auraRing.position.y = 0.04;
  root.add(auraRing);

  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.38, 1.15, 7), armorMat);
  torso.position.y = 0.65;
  torso.castShadow = true;
  const cloak = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.9, 0.12), cloakMat);
  cloak.position.set(0, 0.72, -0.24);
  const head = new THREE.Mesh(
    new THREE.SphereGeometry(0.22, 8, 8),
    new THREE.MeshStandardMaterial({ color: '#dfb895', roughness: 0.7 })
  );
  head.position.y = 1.42;
  body.add(torso, cloak, head);

  const weaponPivot = new THREE.Group();
  weaponPivot.position.set(0.38, 0.95, 0.2);
  const wMesh = new THREE.Mesh(
    new THREE.BoxGeometry(0.1, 0.1, 1.05),
    new THREE.MeshStandardMaterial({ color: '#dce6f2', metalness: 0.75, roughness: 0.25 })
  );
  wMesh.position.z = 0.5;
  weaponPivot.add(wMesh);
  body.add(weaponPivot);

  return { root, body, weaponPivot, auraRing, materials };
}

export function createMonsterMesh(def: MonsterDef, isElite: boolean): {
  root: THREE.Group;
  body: THREE.Group;
  materials: THREE.MeshStandardMaterial[];
  hpBarFill: THREE.Mesh;
} {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  const scale = def.isBoss ? 1.55 : isElite ? 1.24 : 1.0;
  body.scale.setScalar(scale);

  const materials: THREE.MeshStandardMaterial[] = [];
  const mainMat = new THREE.MeshStandardMaterial({
    color: def.bodyColor,
    roughness: def.meshStyle === 'gargoyle' ? 0.88 : 0.65,
    metalness: def.meshStyle === 'wight' || def.meshStyle === 'boss' ? 0.5 : 0.15,
    transparent: def.meshStyle === 'shadow',
    opacity: def.meshStyle === 'shadow' ? 0.78 : 1.0,
  });
  const accMat = new THREE.MeshStandardMaterial({
    color: def.accentColor,
    roughness: 0.5,
    metalness: 0.4,
    emissive: def.isBoss ? def.accentColor : '#000000',
    emissiveIntensity: def.isBoss ? 0.25 : 0,
  });
  const eyeMat = new THREE.MeshStandardMaterial({
    color: def.eyeColor,
    emissive: def.eyeColor,
    emissiveIntensity: 2.2,
  });
  materials.push(mainMat, accMat);

  // Elite / Boss glowing ground ring
  if (isElite || def.isBoss) {
    const ringGeo = new THREE.RingGeometry(def.size * 0.85, def.size * 1.12, 24);
    ringGeo.rotateX(-Math.PI / 2);
    const ring = new THREE.Mesh(
      ringGeo,
      new THREE.MeshBasicMaterial({
        color: def.isBoss ? '#00ffd5' : '#ffaa22',
        transparent: true,
        opacity: 0.6,
        side: THREE.DoubleSide,
      })
    );
    ring.position.y = 0.04;
    root.add(ring);
  }

  // Body silhouette per SRD monster type
  if (def.meshStyle === 'dummy') {
    // Iconic Wooden Post + Crossbeam + Stuffed Straw/Armored Target Dummy!
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 1.8, 6), accMat);
    post.position.y = 0.9;
    post.castShadow = true;
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.48, 0.16, 8), accMat);
    base.position.y = 0.08;
    const arms = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.12, 0.12), accMat);
    arms.position.y = 1.28;
    const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.34, 0.78, 8), mainMat);
    torso.position.y = 1.05;
    torso.castShadow = true;
    // Painted crimson bullseye on chest
    const bullOuter = new THREE.Mesh(
      new THREE.CircleGeometry(0.18, 12),
      new THREE.MeshBasicMaterial({ color: '#b82525', side: THREE.DoubleSide })
    );
    bullOuter.position.set(0, 1.08, 0.32);
    const bullInner = new THREE.Mesh(
      new THREE.CircleGeometry(0.08, 10),
      new THREE.MeshBasicMaterial({ color: '#f5e6c8', side: THREE.DoubleSide })
    );
    bullInner.position.set(0, 1.08, 0.33);
    body.add(post, base, arms, torso, bullOuter, bullInner);
  } else if (def.meshStyle === 'shadow') {
    const cloak = new THREE.Mesh(new THREE.ConeGeometry(0.45, 1.65, 7), mainMat);
    cloak.position.y = 0.95;
    body.add(cloak);
  } else {
    const torso = new THREE.Mesh(
      def.meshStyle === 'skeleton'
        ? new THREE.CylinderGeometry(0.22, 0.16, 0.72, 6)
        : new THREE.BoxGeometry(0.58, 0.78, 0.4),
      mainMat
    );
    torso.position.y = 0.92;
    torso.castShadow = true;
    const legs = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.26, 0.62, 6), accMat);
    legs.position.y = 0.32;
    body.add(torso, legs);
  }

  // Head / Skull
  const head = new THREE.Mesh(new THREE.DodecahedronGeometry(0.24, 0), mainMat);
  head.position.y = 1.48;
  head.castShadow = true;
  body.add(head);

  // Glowing Monster Eyes (iconic Diablo visibility — skipped on Training Dummies)
  if (def.meshStyle !== 'dummy') {
    const eyeL = new THREE.Mesh(new THREE.SphereGeometry(0.045, 6, 6), eyeMat);
    eyeL.position.set(-0.08, 1.5, 0.21);
    const eyeR = eyeL.clone();
    eyeR.position.x = 0.08;
    body.add(eyeL, eyeR);
  }

  // Gargoyle wings
  if (def.meshStyle === 'gargoyle') {
    const wingGeo = new THREE.BoxGeometry(0.95, 0.65, 0.08);
    const wL = new THREE.Mesh(wingGeo, accMat);
    wL.position.set(-0.55, 1.2, -0.2);
    wL.rotation.z = 0.35;
    wL.rotation.y = -0.3;
    const wR = wL.clone();
    wR.position.x = 0.55;
    wR.rotation.z = -0.35;
    wR.rotation.y = 0.3;
    body.add(wL, wR);
  }

  // Boss Sovereign Crown & Runeblade
  if (def.isBoss) {
    const crown = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.05, 6, 8), accMat);
    crown.rotation.x = Math.PI / 2;
    crown.position.y = 1.75;
    const sword = new THREE.Mesh(
      new THREE.BoxGeometry(0.16, 0.08, 1.9),
      new THREE.MeshStandardMaterial({
        color: '#222a33',
        emissive: '#00ffd5',
        emissiveIntensity: 0.9,
        metalness: 0.8,
      })
    );
    sword.position.set(0.52, 0.95, 0.85);
    body.add(crown, sword);
  } else if (def.meshStyle === 'skeleton' || def.meshStyle === 'wight') {
    const weapon = new THREE.Mesh(
      new THREE.BoxGeometry(0.08, 0.08, 1.0),
      accMat
    );
    weapon.position.set(0.36, 0.9, 0.42);
    body.add(weapon);
  }

  // World-space floating mini HP bar above enemy
  const barWidth = def.isBoss ? 1.8 : isElite ? 1.25 : 0.95;
  const barBg = new THREE.Mesh(
    new THREE.PlaneGeometry(barWidth, 0.11),
    new THREE.MeshBasicMaterial({ color: '#110d14', side: THREE.DoubleSide })
  );
  barBg.position.set(0, def.height + 0.35, 0);
  const hpBarFill = new THREE.Mesh(
    new THREE.PlaneGeometry(barWidth - 0.04, 0.07),
    new THREE.MeshBasicMaterial({
      color: def.isBoss ? '#00ffd5' : isElite ? '#ffaa22' : '#d93636',
      side: THREE.DoubleSide,
    })
  );
  hpBarFill.position.set(0, def.height + 0.35, 0.01);
  root.add(barBg, hpBarFill);

  return { root, body, materials, hpBarFill };
}
