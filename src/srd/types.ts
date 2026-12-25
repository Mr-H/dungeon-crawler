export type Ability = 'STR' | 'DEX' | 'CON' | 'INT' | 'WIS' | 'CHA';

export type AbilityScores = Record<Ability, number>;

export type DamageType =
  | 'slashing'
  | 'piercing'
  | 'bludgeoning'
  | 'fire'
  | 'cold'
  | 'lightning'
  | 'radiant'
  | 'necrotic'
  | 'force'
  | 'poison'
  | 'acid';

export type WeaponMastery =
  | 'Cleave'
  | 'Graze'
  | 'Nick'
  | 'Push'
  | 'Sap'
  | 'Slow'
  | 'Topple'
  | 'Vex';

export type ConditionType =
  | 'Prone'
  | 'Frightened'
  | 'Poisoned'
  | 'Paralyzed'
  | 'Slowed'
  | 'Sapped'
  | 'Vexed'
  | 'Blessed'
  | 'Shielded'
  | 'Raging';

export interface ActiveCondition {
  type: ConditionType;
  remaining: number; // seconds
  sourceId?: string;
}

export type ItemRarity = 'common' | 'uncommon' | 'rare' | 'very_rare' | 'legendary';

export type ItemSlot = 'weapon' | 'offhand' | 'armor' | 'trinket' | 'consumable';

export interface ItemDef {
  id: string;
  name: string;
  slot: ItemSlot;
  rarity: ItemRarity;
  requiresAttunement?: boolean;
  description: string;
  // Weapon properties
  damageDice?: [number, number]; // [count, sides]
  damageType?: DamageType;
  bonusDamageDice?: [number, number];
  bonusDamageType?: DamageType;
  mastery?: WeaponMastery;
  isRanged?: boolean;
  isFinesse?: boolean;
  isHeavy?: boolean;
  isLight?: boolean;
  isTwoHanded?: boolean;
  attackCooldown?: number; // seconds between swings
  range?: number; // meters
  attackBonus?: number;
  // Armor / Shield properties
  baseAC?: number;
  maxDexBonus?: number; // undefined = unlimited, 0 = heavy
  acBonus?: number;
  // Stat / Passive bonuses
  saveBonus?: number;
  spellAttackBonus?: number;
  spellDCBonus?: number;
  speedBonus?: number; // m/s
  setAbilityScore?: Partial<AbilityScores>;
  // Carrying capacity & weight (SRD 5.2 lb)
  weight?: number;
  carryCapacityBonus?: number;
  // Consumable
  healDice?: [number, number, number]; // [count, sides, flat]
  valueGold: number;
  colorHex?: string;
}

export interface ItemInstance {
  uid: string;
  defId: string;
  attuned?: boolean;
}

export type ClassId = 'fighter' | 'wizard' | 'rogue' | 'cleric';
export type SpeciesId = 'human' | 'dwarf' | 'elf' | 'dragonborn' | 'orc';
export type HirelingId = 'none' | 'vanguard' | 'scholar' | 'acolyte';

export type AbilityTargetType =
  | 'melee_arc'
  | 'projectile'
  | 'aoe_ground'
  | 'cone'
  | 'self_aura'
  | 'self_buff'
  | 'blink'
  | 'auto_missile';

export interface SkillDef {
  id: string;
  name: string;
  icon: string;
  description: string;
  slotLevel: number; // 0 = cantrip or martial/class feature
  cooldown: number; // seconds
  shortRestCharges?: number;
  targetType: AbilityTargetType;
  range: number;
  radius?: number;
  angleDeg?: number;
  damageDice?: [number, number];
  damageType?: DamageType;
  healDice?: [number, number];
  saveAbility?: Ability;
  halfOnSave?: boolean;
  isAttackRoll?: boolean;
  isWeaponAttack?: boolean;
  usesSpellMod?: boolean;
  concentration?: boolean;
  duration?: number;
  appliesCondition?: ConditionType;
  conditionDuration?: number;
  vfxColor: string;
  minLevel?: number;
}

export interface ClassDef {
  id: ClassId;
  name: string;
  subclass: string;
  tagline: string;
  hitDie: number;
  primaryAbility: Ability;
  spellAbility?: Ability;
  saveProficiencies: [Ability, Ability];
  baseStats: AbilityScores;
  startingWeaponId: string;
  startingOffhandId?: string;
  startingArmorId: string;
  defaultSkillIds: string[]; // up to 6: [LMB, RMB, 1, 2, 3, 4]
  accentColor: string;
  cloakColor: string;
  armorColor: string;
  critThreshold: number; // 20 normal, 19 for Champion Fighter at lvl 3+
}

export interface SpeciesDef {
  id: SpeciesId;
  name: string;
  tagline: string;
  speedBonus: number;
  hpPerLevelBonus?: number;
  resistances?: DamageType[];
  bonusSkillId?: string;
  relentlessEndurance?: boolean;
  skinColor: string;
}

export interface HirelingDef {
  id: HirelingId;
  name: string;
  role: string;
  tagline: string;
  hpBase: number;
  ac: number;
  damageDice: [number, number];
  damageBonus: number;
  damageType: DamageType;
  range: number;
  attackCooldown: number;
  supportSpellId?: string;
  supportCooldown?: number;
  cloakColor: string;
  armorColor: string;
}

export interface MonsterDef {
  id: string;
  name: string;
  cr: number;
  xp: number;
  hp: number;
  ac: number;
  speed: number;
  size: number; // radius in meters
  height: number;
  stats: AbilityScores;
  attackBonus: number;
  damageDice: [number, number];
  damageBonus: number;
  damageType: DamageType;
  attackRange: number;
  attackCooldown: number;
  isRanged?: boolean;
  isBoss?: boolean;
  resistances?: DamageType[];
  vulnerabilities?: DamageType[];
  immunities?: DamageType[];
  undeadFortitude?: boolean;
  onHitCondition?: {
    type: ConditionType;
    saveAbility: Ability;
    dc: number;
    duration: number;
  };
  bodyColor: string;
  accentColor: string;
  eyeColor: string;
  meshStyle: 'skeleton' | 'zombie' | 'ghoul' | 'shadow' | 'gargoyle' | 'wight' | 'boss' | 'dummy';
  isStationary?: boolean;
}

export interface D20Roll {
  natural: number;
  rolls: number[];
  advantageState: 'normal' | 'advantage' | 'disadvantage';
  modifier: number;
  total: number;
  isCrit: boolean;
  isFumble: boolean;
}

export interface CombatLogEntry {
  id: number;
  timestamp: string;
  text: string;
  category: 'hit' | 'crit' | 'miss' | 'spell' | 'loot' | 'system' | 'danger' | 'heal';
}
