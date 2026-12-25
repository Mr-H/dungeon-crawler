import {
  DungeonFloor,
  DungeonProp,
  generateDungeonFloor,
  generateTrainingFloor,
  isPointWalkable,
  revealFogAround,
} from '../dungeon/generator';
import { resolveAttackRoll, resolveSaveEffect } from '../srd/combatResolver';
import {
  CLASSES,
  HIRELINGS,
  ITEMS,
  LOOT_POOL_BY_TIER,
  MONSTERS,
  SKILLS,
  SPECIES,
} from '../srd/compendium';
import {
  abilityMod,
  cloneStats,
  formatMod,
  getMaxSpellSlots,
  proficiencyBonus,
  rollD20,
  rollDice,
  xpForNextLevel,
} from '../srd/dice';
import {
  Ability,
  AbilityScores,
  ActiveCondition,
  ClassId,
  CombatLogEntry,
  ConditionType,
  DamageType,
  HirelingId,
  ItemDef,
  ItemInstance,
  ItemRarity,
  MonsterDef,
  SkillDef,
  SpeciesId,
} from '../srd/types';
import { soundFX } from './audio';
import {
  applyImpulse,
  createPhysicsBody,
  createTrainingBlockStacks,
  impulseBlocksInRadius,
  PhysicsBlock,
  PhysicsBody,
  resolveBodySeparation,
  resolveCharacterCollision,
  stepPhysicsBlocks,
  stepPhysicsBody,
} from './physics';

export interface FloatingTextEvent {
  id: number;
  wx: number;
  wy: number;
  wz: number;
  text: string;
  color: string;
  isCrit?: boolean;
  isSmall?: boolean;
}

export interface VfxEvent {
  id: number;
  kind: 'slash' | 'aoe' | 'cone' | 'ring' | 'hit' | 'heal' | 'blink' | 'levelup' | 'boss_nova' | 'step';
  style?: 'slash' | 'backhand' | 'thrust' | 'slam';
  wx: number;
  wz: number;
  yaw?: number;
  radius?: number;
  angleDeg?: number;
  color: string;
  duration: number;
  age: number;
}

export interface ProjectileEntity {
  id: number;
  fromPlayer: boolean;
  wx: number;
  wz: number;
  vx: number;
  vz: number;
  speed: number;
  remainingRange: number;
  color: string;
  radius: number;
  skillId?: string;
  targetEnemyId?: number; // for homing Magic Missile
  attackerName: string;
  attackBonus: number;
  damageDice: [number, number];
  damageBonus: number;
  damageType: DamageType;
  autoHit?: boolean;
  appliesCondition?: ConditionType;
  conditionDuration?: number;
}

export interface GroundTelegraph {
  id: number;
  wx: number;
  wz: number;
  radius: number;
  remaining: number;
  maxDuration: number;
  damageDice: [number, number];
  damageBonus: number;
  damageType: DamageType;
  saveAbility: Ability;
  dc: number;
  casterName: string;
  color: string;
}

export interface LootDrop {
  id: number;
  wx: number;
  wz: number;
  kind: 'item' | 'gold' | 'mote';
  item?: ItemInstance;
  goldAmount?: number;
  rarity: ItemRarity;
  label: string;
}

export interface EnemyEntity {
  id: number;
  def: MonsterDef;
  name: string;
  wx: number;
  wz: number;
  yaw: number;
  hp: number;
  maxHp: number;
  ac: number;
  isElite: boolean;
  eliteAffix?: string;
  conditions: ActiveCondition[];
  attackCooldown: number;
  windupTimer: number;
  windupMax: number;
  hitFlash: number;
  knockVx: number;
  knockVz: number;
  body: PhysicsBody;
  aggro: boolean;
  bossSpecialCd: number;
  bossSummonedHalf: boolean;
  isMoving: boolean;
  strideDist: number;
  dead: boolean;
}

export interface HirelingEntity {
  defId: HirelingId;
  name: string;
  wx: number;
  wz: number;
  yaw: number;
  hp: number;
  maxHp: number;
  ac: number;
  attackCooldown: number;
  supportCooldown: number;
  downedTimer: number;
  hitFlash: number;
  isMoving: boolean;
  strideDist: number;
  body: PhysicsBody;
}

export interface HeroEquipment {
  weapon: ItemInstance;
  offhand: ItemInstance | null;
  armor: ItemInstance;
  trinkets: (ItemInstance | null)[];
}

export interface FeatDef {
  id: string;
  name: string;
  description: string;
}

export const SRD_FEATS: FeatDef[] = [
  { id: 'tough', name: 'Tough', description: '+2 Max HP per level (retroactive) & instant heal.' },
  { id: 'alert', name: 'Alert', description: '+1 Armor Class & +0.75 m/s movement speed.' },
  { id: 'savage_attacker', name: 'Savage Attacker', description: '+2 bonus damage on all weapon attacks.' },
  { id: 'war_caster', name: 'War Caster', description: '+1 Spell Save DC, +1 Spell Attack, and Advantage on Concentration.' },
  { id: 'asi_primary', name: 'Ability Score Improvement', description: '+2 to your Class Primary Ability Score.' },
];

export const TOWN_SHOP_IDS = [
  'potion_healing',
  'explorer_pack',
  'adventurer_haversack',
  'bag_of_holding',
  'longsword_p1',
  'greataxe_p1',
  'rapier_p1',
  'shield_p1',
  'cloak_protection',
  'boots_striding',
  'flame_tongue',
  'sun_blade',
  'staff_of_power',
];

const SAVE_KEY = 'sanctum_of_the_dice_save_v1';

export interface PlayerState {
  name: string;
  classId: ClassId;
  speciesId: SpeciesId;
  level: number;
  xp: number;
  nextXp: number;
  hp: number;
  maxHp: number;
  gold: number;
  potions: number;
  baseStats: AbilityScores;
  wx: number;
  wz: number;
  yaw: number;
  moveTarget: { x: number; z: number } | null;
  pendingAttack: { slotIndex: number; targetId: number } | null;
  leapSlamPending: boolean;
  conditions: ActiveCondition[];
  spellSlots: [number, number, number];
  maxSpellSlots: [number, number, number];
  shortRestCharges: Record<string, number>;
  cooldowns: Record<string, number>;
  skillBar: string[];
  dashCooldown: number;
  dashTimer: number;
  dashDuration: number;
  dashVx: number;
  dashVz: number;
  rollStyle: 'forward' | 'back' | 'left' | 'right';
  stableYaw: number;
  yawHoldTimer: number;
  jumpY: number;
  jumpVy: number;
  jumpVx: number;
  jumpVz: number;
  body: PhysicsBody;
  invulnTimer: number;
  attackAnimTimer: number;
  attackAnimDuration: number;
  attackAnimStyle: 'melee' | 'spin' | 'cast';
  attackAnimVariant: 'slash' | 'backhand' | 'thrust' | 'slam';
  comboStep: number;
  hitFlash: number;
  relentlessUsed: boolean;
  concentration: {
    skillId: string;
    remaining: number;
    tickTimer: number;
  } | null;
  equipment: HeroEquipment;
  inventory: ItemInstance[];
  feats: string[];
  pendingFeatChoices: number;
  kills: number;
  isMoving: boolean;
  strideDist: number;
  lastStepCount: number;
  downed: boolean;
  reviveProgress: number;
  dead: boolean;
}

export interface TrainingProgress {
  active: boolean;
  spokeToInstructor: boolean;
  moved: boolean;
  dashed: boolean;
  openedChest: boolean;
  equippedItem: boolean;
  hitDummy: boolean;
  usedSkill: boolean;
  rested: boolean;
  clearedGate: boolean;
  completed: boolean;
}

export class GameEngine {
  public floor!: DungeonFloor;
  public player!: PlayerState;
  public hireling: HirelingEntity | null = null;
  public instructorBody: PhysicsBody | null = null;
  public propBodies = new Map<string, PhysicsBody>();
  public enemies: EnemyEntity[] = [];
  public projectiles: ProjectileEntity[] = [];
  public telegraphs: GroundTelegraph[] = [];
  public lootDrops: LootDrop[] = [];
  public blocks: PhysicsBlock[] = [];
  public vfx: VfxEvent[] = [];
  public combatLog: CombatLogEntry[] = [];
  public training: TrainingProgress = {
    active: false,
    spokeToInstructor: false,
    moved: false,
    dashed: false,
    openedChest: false,
    equippedItem: false,
    hitDummy: false,
    usedSkill: false,
    rested: false,
    clearedGate: false,
    completed: false,
  };

  public paused = false;
  public victory = false;
  public hitstopTimer = 0;
  public screenShake = 0;
  public portalUnlocked = false;
  public portalCooldown = 0;
  public lockedTargetId: number | null = null;
  public floorBannerTimer = 0;
  public floorBannerText = '';
  public instructorCalloutTimer = 0;

  // Callbacks to UI / Renderer
  public onFloatingText?: (ev: FloatingTextEvent) => void;
  public onFloorChanged?: (floor: DungeonFloor) => void;
  public onStateDirty?: () => void;
  public onLevelUpChoice?: () => void;

  private nextId = 1;
  private itemUid = 1;
  private logId = 1;
  private elapsed = 0;

  public startNewGame(params: {
    heroName: string;
    classId: ClassId;
    speciesId: SpeciesId;
    hirelingId: HirelingId;
    startInTraining?: boolean;
  }): void {
    const cls = CLASSES[params.classId];
    const sp = SPECIES[params.speciesId];
    const stats = cloneStats(cls.baseStats);
    if (params.speciesId === 'human') {
      (Object.keys(stats) as Ability[]).forEach((k) => {
        stats[k] += 1;
      });
    }

    const conMod = abilityMod(stats.CON);
    const maxHp = cls.hitDie + conMod + (sp.hpPerLevelBonus ?? 0) + 6; // slight ARPG survivability pad at L1
    const maxSlots = getMaxSpellSlots(params.classId, 1);

    const skillBar = [...cls.defaultSkillIds];
    if (sp.bonusSkillId && !skillBar.includes(sp.bonusSkillId)) {
      skillBar[5] = sp.bonusSkillId;
    }

    const shortRestCharges: Record<string, number> = {};
    for (const sid of skillBar) {
      const sk = SKILLS[sid];
      if (sk?.shortRestCharges) shortRestCharges[sid] = sk.shortRestCharges;
    }

    const startWeapon: ItemInstance = { uid: `item_${this.itemUid++}`, defId: cls.startingWeaponId };
    const startOffhand: ItemInstance | null = cls.startingOffhandId
      ? { uid: `item_${this.itemUid++}`, defId: cls.startingOffhandId }
      : null;
    const startArmor: ItemInstance = { uid: `item_${this.itemUid++}`, defId: cls.startingArmorId };

    this.player = {
      name: params.heroName.trim() || `${sp.name} ${cls.name}`,
      classId: params.classId,
      speciesId: params.speciesId,
      level: 1,
      xp: 0,
      nextXp: xpForNextLevel(1),
      hp: maxHp,
      maxHp,
      gold: 40,
      potions: 3,
      baseStats: stats,
      wx: 0,
      wz: 0,
      yaw: 0,
      moveTarget: null,
      pendingAttack: null,
      leapSlamPending: false,
      conditions: [],
      spellSlots: [...maxSlots] as [number, number, number],
      maxSpellSlots: [...maxSlots] as [number, number, number],
      shortRestCharges,
      cooldowns: {},
      skillBar,
      dashCooldown: 0,
      dashTimer: 0,
      dashDuration: 0.34,
      dashVx: 0,
      dashVz: 0,
      rollStyle: 'forward',
      stableYaw: 0,
      yawHoldTimer: 0,
      jumpY: 0,
      jumpVy: 0,
      jumpVx: 0,
      jumpVz: 0,
      body: createPhysicsBody(0, 0, 0.45, 1.2),
      invulnTimer: 0,
      attackAnimTimer: 0,
      attackAnimDuration: 0.32,
      attackAnimStyle: 'melee',
      attackAnimVariant: 'slash',
      comboStep: 0,
      hitFlash: 0,
      relentlessUsed: false,
      concentration: null,
      equipment: {
        weapon: startWeapon,
        offhand: startOffhand,
        armor: startArmor,
        trinkets: [null, null, null],
      },
      inventory: [
        { uid: `item_${this.itemUid++}`, defId: 'greatsword' },
        { uid: `item_${this.itemUid++}`, defId: 'cloak_protection', attuned: false },
      ],
      feats: [],
      pendingFeatChoices: 0,
      kills: 0,
      isMoving: false,
      strideDist: 0,
      lastStepCount: 0,
      downed: false,
      reviveProgress: 0,
      dead: false,
    };

    if (params.hirelingId !== 'none') {
      const hDef = HIRELINGS[params.hirelingId];
      this.hireling = {
        defId: params.hirelingId,
        name: hDef.name,
        wx: 0,
        wz: 0,
        yaw: 0,
        hp: hDef.hpBase,
        maxHp: hDef.hpBase,
        ac: hDef.ac,
        attackCooldown: 0,
        supportCooldown: 0,
        downedTimer: 0,
        hitFlash: 0,
        isMoving: false,
        strideDist: 0,
        body: createPhysicsBody(0, 0, 0.44, params.hirelingId === 'vanguard' ? 1.15 : 0.85),
      };
    } else {
      this.hireling = null;
    }

    this.combatLog = [];
    this.victory = false;
    this.paused = false;
    const useTraining = params.startInTraining !== false;
    this.training = {
      active: useTraining,
      spokeToInstructor: false,
      moved: false,
      dashed: false,
      openedChest: false,
      equippedItem: false,
      hitDummy: false,
      usedSkill: false,
      rested: false,
      clearedGate: false,
      completed: false,
    };
    if (useTraining) {
      this.log(`Welcome to the Proving Grounds, ${this.player.name}! Follow the Training Objectives to master movement, gear, and SRD 5.2 combat.`, 'system');
      this.loadFloor(0);
    } else {
      this.log(`Entered The Sunken Ossuary as ${this.player.name} (SRD 5.2 ${cls.name} — ${cls.subclass}).`, 'system');
      this.loadFloor(1);
    }
  }

  public resetTrainingBlocks(): void {
    if (this.floor.floorNumber !== 0) return;
    this.blocks = createTrainingBlockStacks(this.floor.startWorld.x, this.floor.startWorld.z);
    this.emitFloat(this.floor.startWorld.x - 2.4, 2.0, this.floor.startWorld.z - 2.0, 'BLOCKS RESET!', '#ffd740', false, true);
    soundFX.playSpell('arcane');
  }

  public skipTraining(): void {
    if (!this.training.active) return;
    this.training.active = false;
    this.loadFloor(1);
  }

  public loadFloor(floorNumber: number): void {
    this.floor = floorNumber === 0 ? generateTrainingFloor() : generateDungeonFloor(floorNumber);
    this.training.active = floorNumber === 0;
    this.enemies = [];
    this.projectiles = [];
    this.telegraphs = [];
    this.lootDrops = [];
    this.blocks = floorNumber === 0 ? createTrainingBlockStacks(this.floor.startWorld.x, this.floor.startWorld.z) : [];
    this.vfx = [];
    this.portalUnlocked = false;
    this.portalCooldown = 1.5;
    this.lockedTargetId = null;

    this.player.wx = this.floor.startWorld.x;
    this.player.wz = this.floor.startWorld.z;
    this.player.body = createPhysicsBody(this.player.wx, this.player.wz, 0.45, 1.2);
    this.player.jumpY = 0;
    this.player.jumpVy = 0;
    this.player.moveTarget = null;
    this.player.pendingAttack = null;
    this.player.leapSlamPending = false;
    revealFogAround(this.floor, this.player.wx, this.player.wz, 7);

    if (this.hireling) {
      this.hireling.wx = this.player.wx - 1.8;
      this.hireling.wz = this.player.wz + 1.4;
      this.hireling.body = createPhysicsBody(
        this.hireling.wx,
        this.hireling.wz,
        0.44,
        this.hireling.defId === 'vanguard' ? 1.15 : 0.85
      );
      if (this.hireling.hp <= 0) this.hireling.hp = Math.max(1, Math.round(this.hireling.maxHp * 0.25));
      this.hireling.downedTimer = 0;
    }

    // Heavy armored Captain Veyra in the Proving Grounds (mass 2.4 -> rebounds hero if you ram her!)
    this.instructorBody =
      floorNumber === 0
        ? createPhysicsBody(this.floor.startWorld.x + 2.8, this.floor.startWorld.z - 2.2, 0.5, 2.4)
        : null;

    // Solid physical bodies for heavy oak chests (move a little when bumped, block at walls) & iron braziers
    this.propBodies.clear();
    for (const prop of this.floor.props) {
      if (prop.kind === 'chest') {
        this.propBodies.set(prop.id, createPhysicsBody(prop.wx, prop.wz, 0.65, 1.55));
      } else if (prop.kind === 'brazier') {
        this.propBodies.set(prop.id, createPhysicsBody(prop.wx, prop.wz, 0.62, 3.2));
      }
    }

    for (const sp of this.floor.spawns) {
      const def = MONSTERS[sp.monsterId];
      if (!def) continue;
      const scaleHp = sp.isElite && !def.isBoss ? Math.round(def.hp * 1.65) : def.hp;
      const hp = Math.round(scaleHp * (1 + (floorNumber - 1) * 0.2));
      const ac = def.ac + (sp.eliteAffix === 'Arcane Shielded' ? 2 : 0);
      this.enemies.push({
        id: this.nextId++,
        def,
        name: sp.isElite && !def.isBoss ? `Elite ${def.name}` : def.name,
        wx: sp.wx,
        wz: sp.wz,
        yaw: Math.random() * Math.PI * 2,
        hp,
        maxHp: hp,
        ac,
        isElite: sp.isElite,
        eliteAffix: sp.eliteAffix,
        conditions: [],
        attackCooldown: 0.4 + Math.random() * 0.5,
        windupTimer: 0,
        windupMax: 0,
        hitFlash: 0,
        knockVx: 0,
        knockVz: 0,
        body: createPhysicsBody(
          sp.wx,
          sp.wz,
          def.size * 0.72,
          def.isBoss
            ? 4.8
            : def.id === 'armored_dummy'
              ? 2.5
              : def.id === 'training_dummy'
                ? 0.85
                : def.id === 'gargoyle' || sp.isElite
                  ? 2.3
                  : def.id === 'skeleton' || def.id === 'skeleton_archer'
                    ? 0.75
                    : 1.05
        ),
        aggro: false,
        bossSpecialCd: 5,
        bossSummonedHalf: false,
        isMoving: false,
        strideDist: 0,
        dead: false,
      });
    }

    const titles = [
      'Proving Grounds — Sanctuary Training Yard',
      'Floor I — The Sunken Ossuary',
      'Floor II — Halls of the Fallen',
      'Floor III — Sanctum of Lord Malakor',
    ];
    this.floorBannerText = titles[floorNumber] ?? `Abyssal Delve — Floor ${floorNumber}`;
    this.floorBannerTimer = 3.2;
    this.instructorCalloutTimer = floorNumber === 0 ? 10 : 0;
    if (floorNumber === 0) {
      this.log('Training Grounds ready: Move north to the Proving Yard, loot the West Armory Chest, test your skills on the Dummies, and clear the North Gate!', 'system');
    } else {
      this.log(`Descended to ${this.floorBannerText}. Slay the Floor Guardian to unlock the Descent Portal!`, 'system');
    }
    this.onFloorChanged?.(this.floor);
    this.saveGame();
    this.onStateDirty?.();
  }

  /** Raymarches tile grid to ensure no Wall or Pillar blocks line of sight */
  public hasLineOfSight(x1: number, z1: number, x2: number, z2: number): boolean {
    const dist = Math.hypot(x2 - x1, z2 - z1);
    const steps = Math.max(2, Math.ceil(dist / 0.65));
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      const sx = x1 + (x2 - x1) * t;
      const sz = z1 + (z2 - z1) * t;
      if (!isPointWalkable(this.floor, sx, sz, 0.12)) return false;
    }
    return true;
  }

  /** Enemy is visible only if lit by Hero's Orb (<= 9.5m) or a nearby Torch/Brazier (<= 6.5m) with clear Line of Sight */
  public isEnemyVisible(e: EnemyEntity): boolean {
    if (!this.player || e.dead) return false;
    const distToHero = Math.hypot(e.wx - this.player.wx, e.wz - this.player.wz);
    if (distToHero > 13.5) return false;

    let lit = distToHero <= 9.5;
    if (!lit) {
      for (const prop of this.floor.props) {
        if (prop.kind !== 'torch' && (prop.kind !== 'brazier' || prop.used)) continue;
        if (Math.hypot(e.wx - prop.wx, e.wz - prop.wz) <= 6.5) {
          lit = true;
          break;
        }
      }
    }
    if (!lit) return false;
    return this.hasLineOfSight(this.player.wx, this.player.wz, e.wx, e.wz);
  }

  public setLockedTarget(enemyId: number): void {
    const e = this.enemies.find((en) => en.id === enemyId && this.isEnemyVisible(en));
    if (!e) return;
    this.lockedTargetId = e.id;
    this.emitFloat(e.wx, e.def.height + 0.65, e.wz, `FOCUS: ${e.name}`, '#ffd740', false, true);
  }

  /** Returns the currently auto-targeted visible/lit enemy (auto-switches on death or if it leaves light/LOS) */
  public getAutoTarget(): EnemyEntity | null {
    if (!this.player) return null;
    if (this.lockedTargetId !== null) {
      const existing = this.enemies.find((e) => e.id === this.lockedTargetId && this.isEnemyVisible(e));
      if (existing) return existing;
      this.lockedTargetId = null;
    }

    let best: EnemyEntity | null = null;
    let bestScore = Infinity;
    for (const e of this.enemies) {
      if (!this.isEnemyVisible(e)) continue;
      const d = Math.hypot(e.wx - this.player.wx, e.wz - this.player.wz);
      // Prefer real monsters over training dummies when both are visible
      const score = d + (e.def.isStationary ? 3.5 : 0);
      if (score < bestScore) {
        bestScore = score;
        best = e;
      }
    }
    this.lockedTargetId = best?.id ?? null;
    return best;
  }

  /** Cycles target focus to the next visible/lit enemy (Tab or N key) */
  public cycleAutoTarget(): void {
    if (!this.player) return;
    const candidates = this.enemies
      .filter((e) => this.isEnemyVisible(e))
      .sort(
        (a, b) =>
          Math.hypot(a.wx - this.player.wx, a.wz - this.player.wz) -
          Math.hypot(b.wx - this.player.wx, b.wz - this.player.wz)
      );
    if (candidates.length === 0) {
      this.lockedTargetId = null;
      this.emitFloat(this.player.wx, 2.3, this.player.wz, 'No Visible Enemies', '#9aa5b1', false, true);
      return;
    }
    const idx = candidates.findIndex((e) => e.id === this.lockedTargetId);
    const next = candidates[(idx + 1) % candidates.length];
    this.lockedTargetId = next.id;
    this.emitFloat(next.wx, next.def.height + 0.65, next.wz, `FOCUS: ${next.name}`, '#ffd740', false, true);
  }

  // === EFFECTIVE SRD 5.2 STATS ===
  public getEquippedItems(): ItemDef[] {
    const list: ItemDef[] = [];
    const eq = this.player.equipment;
    if (eq.weapon) list.push(ITEMS[eq.weapon.defId]);
    if (eq.offhand) list.push(ITEMS[eq.offhand.defId]);
    if (eq.armor) list.push(ITEMS[eq.armor.defId]);
    for (const t of eq.trinkets) {
      if (t) list.push(ITEMS[t.defId]);
    }
    return list.filter(Boolean);
  }

  public getAttunedCount(): number {
    let count = 0;
    const eq = this.player.equipment;
    const all = [eq.weapon, eq.offhand, eq.armor, ...eq.trinkets];
    for (const inst of all) {
      if (inst && ITEMS[inst.defId]?.requiresAttunement) count++;
    }
    return count;
  }

  public getEffectiveStats(): AbilityScores {
    const s = cloneStats(this.player.baseStats);
    for (const item of this.getEquippedItems()) {
      if (item.setAbilityScore) {
        for (const [k, v] of Object.entries(item.setAbilityScore)) {
          const key = k as Ability;
          if (v && s[key] < v) s[key] = v;
        }
      }
    }
    return s;
  }

  public getPlayerAC(): number {
    const stats = this.getEffectiveStats();
    const dexMod = abilityMod(stats.DEX);
    const armor = ITEMS[this.player.equipment.armor.defId];
    let ac = 10 + dexMod;
    if (armor?.baseAC !== undefined) {
      const cappedDex =
        armor.maxDexBonus !== undefined ? Math.min(dexMod, armor.maxDexBonus) : dexMod;
      ac = armor.baseAC + Math.max(0, cappedDex);
    }
    for (const item of this.getEquippedItems()) {
      if (item.acBonus) ac += item.acBonus;
    }
    if (this.hasCondition(this.player.conditions, 'Shielded')) {
      ac += 5;
    }
    if (this.player.feats.includes('alert')) ac += 1;
    return ac;
  }

  public getSpellSaveDC(): number {
    const cls = CLASSES[this.player.classId];
    const stats = this.getEffectiveStats();
    const pb = proficiencyBonus(this.player.level);
    const ab = cls.spellAbility ?? cls.primaryAbility;
    let bonus = 0;
    for (const item of this.getEquippedItems()) {
      if (item.spellDCBonus) bonus += item.spellDCBonus;
    }
    if (this.player.feats.includes('war_caster')) bonus += 1;
    return 8 + pb + abilityMod(stats[ab]) + bonus;
  }

  public getSpellAttackBonus(): number {
    const cls = CLASSES[this.player.classId];
    const stats = this.getEffectiveStats();
    const pb = proficiencyBonus(this.player.level);
    const ab = cls.spellAbility ?? cls.primaryAbility;
    let bonus = 0;
    for (const item of this.getEquippedItems()) {
      if (item.spellAttackBonus) bonus += item.spellAttackBonus;
    }
    if (this.player.feats.includes('war_caster')) bonus += 1;
    return pb + abilityMod(stats[ab]) + bonus;
  }

  public getItemWeight(defId: string): number {
    const def = ITEMS[defId];
    if (!def) return 0;
    if (def.weight !== undefined) return def.weight;
    if (def.slot === 'armor') return 15;
    if (def.slot === 'offhand') return 6;
    if (def.slot === 'weapon') return def.isTwoHanded ? 6 : 3;
    if (def.slot === 'consumable') return 0.5;
    return 1;
  }

  public getEncumbrance(): {
    weight: number;
    normalCap: number;
    heavyCap: number;
    maxCap: number;
    packBonus: number;
    status: 'light' | 'encumbered' | 'heavy';
  } {
    const stats = this.getEffectiveStats();
    let packBonus = 0;
    for (const item of this.getEquippedItems()) {
      if (item.carryCapacityBonus) packBonus += item.carryCapacityBonus;
    }

    let weight = this.player.potions * 0.5 + this.player.gold / 50;
    const eq = this.player.equipment;
    if (eq.weapon) weight += this.getItemWeight(eq.weapon.defId);
    if (eq.offhand) weight += this.getItemWeight(eq.offhand.defId);
    if (eq.armor) weight += this.getItemWeight(eq.armor.defId);
    for (const t of eq.trinkets) {
      if (t) weight += this.getItemWeight(t.defId);
    }
    for (const inst of this.player.inventory) {
      weight += this.getItemWeight(inst.defId);
    }

    const normalCap = stats.STR * 5 + packBonus;
    const heavyCap = stats.STR * 10 + Math.round(packBonus * 1.5);
    const maxCap = stats.STR * 15 + packBonus * 2;
    const status: 'light' | 'encumbered' | 'heavy' =
      weight > heavyCap ? 'heavy' : weight > normalCap ? 'encumbered' : 'light';

    return {
      weight: Math.round(weight * 10) / 10,
      normalCap,
      heavyCap,
      maxCap,
      packBonus,
      status,
    };
  }

  public getPlayerSpeed(): number {
    const sp = SPECIES[this.player.speciesId];
    let speed = 5.8 + sp.speedBonus;
    for (const item of this.getEquippedItems()) {
      if (item.speedBonus) speed += item.speedBonus;
    }
    if (this.player.feats.includes('alert')) speed += 0.75;
    if (this.hasCondition(this.player.conditions, 'Blessed')) speed += 1.4;
    if (this.hasCondition(this.player.conditions, 'Slowed')) speed *= 0.65;
    const enc = this.getEncumbrance();
    if (enc.status === 'heavy') speed *= 0.5;
    else if (enc.status === 'encumbered') speed *= 0.75;
    return speed;
  }

  public hasCondition(list: ActiveCondition[], type: ConditionType): boolean {
    return list.some((c) => c.type === type && c.remaining > 0);
  }

  public addCondition(list: ActiveCondition[], type: ConditionType, duration: number): void {
    const existing = list.find((c) => c.type === type);
    if (existing) {
      existing.remaining = Math.max(existing.remaining, duration);
    } else {
      list.push({ type, remaining: duration });
    }
  }

  // === PLAYER ACTIONS ===
  public setMoveTarget(wx: number, wz: number): void {
    if (this.player.dead || this.player.downed || this.paused) return;
    this.player.moveTarget = { x: wx, z: wz };
    this.player.pendingAttack = null;
  }

  public stopMovement(): void {
    this.player.moveTarget = null;
    this.player.pendingAttack = null;
  }

  public triggerJump(dirX?: number, dirZ?: number): void {
    if (this.player.dead || this.player.downed || this.paused || !this.player.body.grounded || this.player.dashTimer > 0) return;
    const enc = this.getEncumbrance();
    const jumpScale = enc.status === 'heavy' ? 0.65 : enc.status === 'encumbered' ? 0.85 : 1.0;
    const b = this.player.body;
    // Compute true ballistic takeoff vector: if directional keys are held, launch cleanly along them;
    // otherwise preserve existing ground momentum (or a small forward hop if standing still).
    if (dirX !== undefined && dirZ !== undefined && (dirX !== 0 || dirZ !== 0)) {
      const len = Math.hypot(dirX, dirZ) || 1;
      const nx = dirX / len;
      const nz = dirZ / len;
      this.player.yaw = Math.atan2(nx, nz);
      const launchSpeed = Math.max(this.getPlayerSpeed() * 1.15, 7.6 * jumpScale);
      b.vx = nx * launchSpeed;
      b.vz = nz * launchSpeed;
      this.player.moveTarget = null;
    } else if (Math.hypot(b.vx, b.vz) < 0.8) {
      b.vx = Math.sin(this.player.yaw) * 2.8 * jumpScale;
      b.vz = Math.cos(this.player.yaw) * 2.8 * jumpScale;
    }
    b.vy = 0;
    applyImpulse(b, 0, 9.4 * jumpScale * b.mass, 0);
    this.player.jumpY = b.y;
    this.player.jumpVy = b.vy;
    this.spawnVfx({
      kind: 'step',
      wx: this.player.wx,
      wz: this.player.wz,
      radius: 0.55,
      color: '#b8c4d9',
      duration: 0.32,
    });
    soundFX.playSwing();
  }

  public triggerDash(targetWx: number, targetWz: number): void {
    if (this.player.dead || this.player.downed || this.paused || this.player.dashCooldown > 0 || !this.player.body.grounded) return;
    const enc = this.getEncumbrance();
    if (enc.status === 'heavy') {
      this.player.dashCooldown = 0.7;
      this.emitFloat(this.player.wx, 2.3, this.player.wz, 'TOO HEAVY TO ROLL!', '#ff6b6b', false, true);
      soundFX.playFootstep();
      return;
    }
    const dx = targetWx - this.player.wx;
    const dz = targetWz - this.player.wz;
    const len = Math.hypot(dx, dz) || 1;
    const nx = dx / len;
    const nz = dz / len;

    // Determine Diablo-style directional roll (Forward, Back, Left Side, Right Side)
    // relative to locked enemy OR your recent stable facing (so tapping A/D/S + Space does side/back rolls!)
    const target = this.getAutoTarget();
    let refYaw = this.player.stableYaw;
    if (target) {
      refYaw = Math.atan2(target.wx - this.player.wx, target.wz - this.player.wz);
    }
    const fx = Math.sin(refYaw);
    const fz = Math.cos(refYaw);
    // Character's local right vector in XZ plane is (-fz, fx)
    const forwardDot = nx * fx + nz * fz;
    const rightDot = nx * -fz + nz * fx;

    if (forwardDot < -0.4) {
      this.player.rollStyle = 'back';
      this.player.yaw = refYaw;
      this.emitFloat(this.player.wx, 2.2, this.player.wz, 'BACK ROLL', '#aaccff', false, true);
    } else if (Math.abs(rightDot) > 0.45) {
      this.player.rollStyle = rightDot > 0 ? 'right' : 'left';
      this.player.yaw = refYaw;
      this.emitFloat(
        this.player.wx,
        2.2,
        this.player.wz,
        rightDot > 0 ? 'RIGHT ROLL' : 'LEFT ROLL',
        '#aaccff',
        false,
        true
      );
    } else {
      this.player.rollStyle = 'forward';
      this.player.yaw = Math.atan2(nx, nz);
    }

    this.player.body.vx = nx * 14.2;
    this.player.body.vz = nz * 14.2;
    this.player.dashVx = nx * 14.2;
    this.player.dashVz = nz * 14.2;
    this.player.dashDuration = 0.34;
    this.player.dashTimer = 0.34;
    this.player.invulnTimer = 0.36;
    const baseDashCd = this.player.classId === 'rogue' ? 2.2 : 3.2;
    this.player.dashCooldown = enc.status === 'encumbered' ? baseDashCd * 1.35 : baseDashCd;
    this.player.moveTarget = null;
    this.spawnVfx({
      kind: 'blink',
      wx: this.player.wx,
      wz: this.player.wz,
      radius: 1.1,
      color: '#aaccff',
      duration: 0.3,
    });
    if (this.training.active && !this.training.dashed) {
      this.training.dashed = true;
      this.log('Training Complete: Combat Roll (Space) mastered!', 'heal');
    }
    soundFX.playSwing();
  }

  public drinkPotion(): void {
    if (this.player.dead || this.player.downed || this.paused) return;
    if (this.player.potions <= 0) {
      this.emitFloat(this.player.wx, 2.2, this.player.wz, 'No Potions!', '#ff7777', false, true);
      return;
    }
    if (this.player.hp >= this.player.maxHp) return;
    this.player.potions--;
    const heal = rollDice(2, 4, 2).total + Math.floor(this.player.level * 1.5);
    this.healPlayer(heal, 'Potion of Healing');
    soundFX.playSpell('heal');
    this.onStateDirty?.();
  }

  public useSkill(slotIndex: number, targetWx: number, targetWz: number): boolean {
    if (this.player.dead || this.player.downed || this.paused) return false;
    const skillId = this.player.skillBar[slotIndex];
    if (!skillId) return false;
    const skill = SKILLS[skillId];
    if (!skill) return false;

    if ((this.player.cooldowns[skillId] ?? 0) > 0) return false;

    // Check short rest charges
    if (skill.shortRestCharges !== undefined) {
      const rem = this.player.shortRestCharges[skillId] ?? 0;
      if (rem <= 0) {
        this.emitFloat(this.player.wx, 2.3, this.player.wz, 'Rest Required', '#ffaa55', false, true);
        return false;
      }
    }

    // Check SRD 5.2 Spell Slot
    if (skill.slotLevel > 0) {
      const slotIdx = skill.slotLevel - 1;
      if (this.player.spellSlots[slotIdx] <= 0) {
        // Try upcasting with higher available slot
        let upcastIdx = -1;
        for (let i = slotIdx + 1; i < 3; i++) {
          if (this.player.spellSlots[i] > 0) {
            upcastIdx = i;
            break;
          }
        }
        if (upcastIdx === -1) {
          this.emitFloat(this.player.wx, 2.3, this.player.wz, 'No Spell Slots!', '#88bbff', false, true);
          return false;
        }
        this.player.spellSlots[upcastIdx]--;
      } else {
        this.player.spellSlots[slotIdx]--;
      }
    }

    if (skill.shortRestCharges !== undefined) {
      this.player.shortRestCharges[skillId]--;
    }

    // Face cursor / target
    const dx = targetWx - this.player.wx;
    const dz = targetWz - this.player.wz;
    const distToCursor = Math.hypot(dx, dz) || 0.01;
    const dirX = dx / distToCursor;
    const dirZ = dz / distToCursor;

    // For melee attacks targeting an out-of-range enemy: smoothly RUN UP to melee reach first!
    const weapon = ITEMS[this.player.equipment.weapon.defId];
    const isMeleeSkill =
      (skill.id === 'weapon_strike' && !weapon.isRanged) ||
      (skill.targetType === 'self_aura' && skill.isWeaponAttack);
    if (isMeleeSkill) {
      const targetEnemy = this.enemies.find(
        (e) => !e.dead && Math.hypot(e.wx - targetWx, e.wz - targetWz) <= e.def.size + 1.0
      );
      const effectiveReach =
        skill.targetType === 'self_aura'
          ? (skill.radius ?? 3.2)
          : Math.max(skill.range, weapon.range ?? 2.4);
      if (targetEnemy && distToCursor > effectiveReach + targetEnemy.def.size * 0.6) {
        this.player.pendingAttack = { slotIndex, targetId: targetEnemy.id };
        this.player.moveTarget = { x: targetEnemy.wx, z: targetEnemy.wz };
        return true;
      }
    }
    this.player.pendingAttack = null;

    this.player.yaw = Math.atan2(dirX, dirZ);
    this.player.attackAnimStyle =
      skill.id === 'whirlwind_cleave'
        ? 'spin'
        : skill.isWeaponAttack
          ? 'melee'
          : 'cast';
    if (skill.isWeaponAttack && skill.id !== 'whirlwind_cleave') {
      const step = this.player.comboStep % 2;
      this.player.comboStep++;
      if (weapon.damageType === 'piercing') {
        this.player.attackAnimVariant = step === 0 ? 'thrust' : 'slash';
      } else if (weapon.damageType === 'bludgeoning') {
        this.player.attackAnimVariant = step === 0 ? 'slam' : 'slash';
      } else if (weapon.isHeavy) {
        this.player.attackAnimVariant = step === 0 ? 'slash' : 'slam';
      } else {
        this.player.attackAnimVariant = step === 0 ? 'slash' : 'backhand';
      }
    } else {
      this.player.attackAnimVariant = 'slash';
    }
    const enc = this.getEncumbrance();
    const encAttackMult = enc.status === 'heavy' ? 1.65 : enc.status === 'encumbered' ? 1.3 : 1.0;

    this.player.attackAnimDuration = (skill.id === 'whirlwind_cleave' ? 0.38 : 0.3) * encAttackMult;
    this.player.attackAnimTimer = this.player.attackAnimDuration;

    const hasteMult = this.hasCondition(this.player.conditions, 'Raging') ? 0.62 : 1.0;
    const extraAttackMult =
      skill.isWeaponAttack && this.player.level >= 5 && this.player.classId === 'fighter'
        ? 0.78
        : 1.0;

    let cd = skill.cooldown;
    if (skill.id === 'weapon_strike' && weapon.attackCooldown) {
      cd = weapon.attackCooldown;
    }
    this.player.cooldowns[skillId] = cd * hasteMult * extraAttackMult * encAttackMult;

    this.executeSkillEffect(skill, targetWx, targetWz, dirX, dirZ);
    if (this.training.active && slotIndex > 0 && !this.training.usedSkill) {
      this.training.usedSkill = true;
      this.log(`Training Complete: Cast ${skill.name}!`, 'heal');
    }
    this.onStateDirty?.();
    return true;
  }

  private executeSkillEffect(
    skill: SkillDef,
    targetWx: number,
    targetWz: number,
    dirX: number,
    dirZ: number
  ): void {
    const stats = this.getEffectiveStats();
    const pb = proficiencyBonus(this.player.level);
    const weapon = ITEMS[this.player.equipment.weapon.defId];

    // Ranged weapon override for Weapon Strike
    if (skill.id === 'weapon_strike' && weapon.isRanged) {
      const dexMod = abilityMod(stats.DEX);
      this.projectiles.push({
        id: this.nextId++,
        fromPlayer: true,
        wx: this.player.wx + dirX * 0.6,
        wz: this.player.wz + dirZ * 0.6,
        vx: dirX * 22,
        vz: dirZ * 22,
        speed: 22,
        remainingRange: weapon.range ?? 13,
        color: '#e8d5a8',
        radius: 0.35,
        skillId: skill.id,
        attackerName: this.player.name,
        attackBonus: pb + dexMod + (weapon.attackBonus ?? 0),
        damageDice: weapon.damageDice ?? [1, 8],
        damageBonus: dexMod + (weapon.attackBonus ?? 0),
        damageType: weapon.damageType ?? 'piercing',
        appliesCondition: weapon.mastery === 'Slow' ? 'Slowed' : undefined,
        conditionDuration: 4,
      });
      soundFX.playSwing();
      return;
    }

    if (skill.targetType === 'melee_arc') {
      const range = Math.max(skill.range, weapon.range ?? 2.4);
      const halfAngle = ((skill.angleDeg ?? 100) * Math.PI) / 360;
      soundFX.playSwing();
      this.spawnVfx({
        kind: 'slash',
        style: this.player.attackAnimVariant,
        wx: this.player.wx,
        wz: this.player.wz,
        yaw: this.player.yaw,
        radius: range,
        color: weapon.colorHex ?? skill.vfxColor,
        duration: this.player.attackAnimVariant === 'slam' ? 0.3 : 0.24,
      });
      if (this.player.attackAnimVariant === 'slam') {
        this.spawnVfx({
          kind: 'step',
          wx: this.player.wx + dirX * (range * 0.7),
          wz: this.player.wz + dirZ * (range * 0.7),
          radius: 1.35,
          color: '#c9b89c',
          duration: 0.36,
        });
      }

      // Break nearby urns & knock physics blocks right in front of the blade!
      this.smashNearbyUrns(this.player.wx + dirX * 1.4, this.player.wz + dirZ * 1.4, 2.0);
      const hitBlock1 = impulseBlocksInRadius(
        this.blocks,
        this.player.wx + dirX * 1.1,
        this.player.wz + dirZ * 1.1,
        range + 0.4,
        6.4,
        3.4
      );
      if (hitBlock1) {
        soundFX.playHit(false);
      }

      // Find enemies in arc
      const hits: EnemyEntity[] = [];
      for (const e of this.enemies) {
        if (e.dead) continue;
        const ex = e.wx - this.player.wx;
        const ez = e.wz - this.player.wz;
        const d = Math.hypot(ex, ez);
        if (d > range + e.def.size) continue;
        const ang = Math.atan2(ex, ez);
        const diff = Math.abs(Math.atan2(Math.sin(ang - this.player.yaw), Math.cos(ang - this.player.yaw)));
        if (diff <= halfAngle || d < 1.2) {
          hits.push(e);
        }
      }
      hits.sort(
        (a, b) =>
          Math.hypot(a.wx - this.player.wx, a.wz - this.player.wz) -
          Math.hypot(b.wx - this.player.wx, b.wz - this.player.wz)
      );

      // Primary target + Cleave mastery hits second target!
      const maxTargets = weapon.mastery === 'Cleave' ? 2 : 1;
      for (let i = 0; i < Math.min(hits.length, maxTargets); i++) {
        this.performWeaponHit(hits[i], weapon, false, i === 1);
      }
      // Nick mastery: rapid off-hand bonus slash on primary target!
      if (weapon.mastery === 'Nick' && hits.length > 0 && !hits[0].dead) {
        this.performWeaponHit(hits[0], weapon, false, true);
      }
      return;
    }

    if (skill.targetType === 'projectile') {
      const spellBonus = this.getSpellAttackBonus();
      const dice = skill.damageDice ?? [1, 10];
      const cantripScale = skill.slotLevel === 0 && this.player.level >= 5 ? 2 : 1;
      this.projectiles.push({
        id: this.nextId++,
        fromPlayer: true,
        wx: this.player.wx + dirX * 0.7,
        wz: this.player.wz + dirZ * 0.7,
        vx: dirX * 19,
        vz: dirZ * 19,
        speed: 19,
        remainingRange: skill.range,
        color: skill.vfxColor,
        radius: 0.48,
        skillId: skill.id,
        attackerName: this.player.name,
        attackBonus: spellBonus,
        damageDice: [dice[0] * cantripScale, dice[1]],
        damageBonus: 0,
        damageType: skill.damageType ?? 'fire',
        appliesCondition: skill.appliesCondition,
        conditionDuration: skill.conditionDuration,
      });
      soundFX.playSpell(skill.damageType === 'fire' ? 'fire' : skill.damageType === 'radiant' ? 'radiant' : 'arcane');
      return;
    }

    if (skill.targetType === 'auto_missile') {
      // SRD 5.2 Magic Missile: 3 unerring Force darts!
      const targets = this.enemies
        .filter((e) => !e.dead && Math.hypot(e.wx - this.player.wx, e.wz - this.player.wz) <= skill.range)
        .sort(
          (a, b) =>
            Math.hypot(a.wx - targetWx, a.wz - targetWz) - Math.hypot(b.wx - targetWx, b.wz - targetWz)
        );
      for (let i = 0; i < 3; i++) {
        const t = targets[i % Math.max(1, targets.length)];
        const spread = (i - 1) * 0.35;
        const sx = Math.cos(spread) * dirX - Math.sin(spread) * dirZ;
        const sz = Math.sin(spread) * dirX + Math.cos(spread) * dirZ;
        this.projectiles.push({
          id: this.nextId++,
          fromPlayer: true,
          wx: this.player.wx + sx * 0.6,
          wz: this.player.wz + sz * 0.6,
          vx: sx * 17,
          vz: sz * 17,
          speed: 17,
          remainingRange: skill.range + 4,
          color: skill.vfxColor,
          radius: 0.35,
          skillId: skill.id,
          targetEnemyId: t?.id,
          attackerName: this.player.name,
          attackBonus: 99,
          damageDice: [1, 4],
          damageBonus: 1,
          damageType: 'force',
          autoHit: true,
        });
      }
      soundFX.playSpell('arcane');
      return;
    }

    if (skill.targetType === 'aoe_ground') {
      const dist = Math.min(skill.range, Math.hypot(targetWx - this.player.wx, targetWz - this.player.wz));
      const cx = this.player.wx + dirX * dist;
      const cz = this.player.wz + dirZ * dist;
      const radius = skill.radius ?? 3.5;

      this.spawnVfx({
        kind: 'aoe',
        wx: cx,
        wz: cz,
        radius,
        color: skill.vfxColor,
        duration: 0.55,
      });
      this.smashNearbyUrns(cx, cz, radius);
      impulseBlocksInRadius(this.blocks, cx, cz, radius + 1.0, 7.5, 4.5);
      this.screenShake = Math.max(this.screenShake, skill.slotLevel >= 3 ? 0.55 : 0.2);
      soundFX.playSpell(skill.damageType === 'fire' ? 'fire' : 'radiant');

      const dc = this.getSpellSaveDC();
      for (const e of this.enemies) {
        if (e.dead) continue;
        if (Math.hypot(e.wx - cx, e.wz - cz) <= radius + e.def.size) {
          this.applySaveSpellToEnemy(e, skill, dc);
        }
      }
      return;
    }

    if (skill.targetType === 'cone') {
      const halfAngle = ((skill.angleDeg ?? 80) * Math.PI) / 360;
      this.spawnVfx({
        kind: 'cone',
        wx: this.player.wx,
        wz: this.player.wz,
        yaw: this.player.yaw,
        radius: skill.range,
        angleDeg: skill.angleDeg ?? 80,
        color: skill.vfxColor,
        duration: 0.42,
      });
      this.smashNearbyUrns(this.player.wx + dirX * 2.2, this.player.wz + dirZ * 2.2, 2.5);
      impulseBlocksInRadius(this.blocks, this.player.wx + dirX * 2.4, this.player.wz + dirZ * 2.4, skill.range * 0.7, 5.8, 3.2);
      soundFX.playSpell(skill.damageType === 'fire' ? 'fire' : 'arcane');
      const dc = this.getSpellSaveDC();

      for (const e of this.enemies) {
        if (e.dead) continue;
        const ex = e.wx - this.player.wx;
        const ez = e.wz - this.player.wz;
        const d = Math.hypot(ex, ez);
        if (d > skill.range + e.def.size) continue;
        const ang = Math.atan2(ex, ez);
        const diff = Math.abs(Math.atan2(Math.sin(ang - this.player.yaw), Math.cos(ang - this.player.yaw)));
        if (diff <= halfAngle || d < 1.1) {
          this.applySaveSpellToEnemy(e, skill, dc);
        }
      }
      return;
    }

    if (skill.targetType === 'self_aura') {
      const radius = skill.radius ?? 3.5;
      this.spawnVfx({
        kind: 'ring',
        wx: this.player.wx,
        wz: this.player.wz,
        radius,
        color: skill.vfxColor,
        duration: 0.45,
      });
      this.smashNearbyUrns(this.player.wx, this.player.wz, radius);
      impulseBlocksInRadius(this.blocks, this.player.wx, this.player.wz, radius + 0.5, 6.2, 3.5);

      if (skill.concentration && skill.duration) {
        this.player.concentration = {
          skillId: skill.id,
          remaining: skill.duration,
          tickTimer: 0.1,
        };
        this.log(`Concentrating on ${skill.name} (${skill.duration}s).`, 'spell');
        soundFX.playSpell('radiant');
        return;
      }

      if (skill.isWeaponAttack) {
        soundFX.playSwing();
        for (const e of this.enemies) {
          if (!e.dead && Math.hypot(e.wx - this.player.wx, e.wz - this.player.wz) <= radius + e.def.size) {
            this.performWeaponHit(e, weapon, false, false);
          }
        }
      } else {
        soundFX.playSpell('radiant');
        const dc = this.getSpellSaveDC();
        for (const e of this.enemies) {
          if (!e.dead && Math.hypot(e.wx - this.player.wx, e.wz - this.player.wz) <= radius + e.def.size) {
            this.applySaveSpellToEnemy(e, skill, dc);
          }
        }
      }
      return;
    }

    if (skill.targetType === 'blink') {
      // Heroic Leap & Shadow Lunge use a real parabolic physics vault instead of instant teleporting!
      if (skill.isWeaponAttack) {
        const jumpDist = Math.min(skill.range, Math.max(2.5, Math.hypot(targetWx - this.player.wx, targetWz - this.player.wz)));
        const flightTime = 0.72; // ~2 * vy / GRAVITY for vy = 9.4
        const b = this.player.body;
        b.vx = dirX * (jumpDist / flightTime);
        b.vz = dirZ * (jumpDist / flightTime);
        b.vy = 0;
        applyImpulse(b, 0, 9.4 * b.mass, 0);
        this.player.moveTarget = null;
        this.player.leapSlamPending = true;
        this.spawnVfx({ kind: 'step', wx: this.player.wx, wz: this.player.wz, radius: 1.0, color: skill.vfxColor, duration: 0.35 });
        soundFX.playSwing();
        return;
      }

      // True arcane teleport (Wizard Misty Step only!)
      const maxDist = Math.min(skill.range, Math.hypot(targetWx - this.player.wx, targetWz - this.player.wz));
      let destX = this.player.wx;
      let destZ = this.player.wz;
      const steps = 16;
      for (let i = 1; i <= steps; i++) {
        const tx = this.player.wx + dirX * ((maxDist * i) / steps);
        const tz = this.player.wz + dirZ * ((maxDist * i) / steps);
        if (isPointWalkable(this.floor, tx, tz, 0.45)) {
          destX = tx;
          destZ = tz;
        } else {
          break;
        }
      }
      this.spawnVfx({ kind: 'blink', wx: this.player.wx, wz: this.player.wz, radius: 1.2, color: skill.vfxColor, duration: 0.35 });
      this.player.wx = destX;
      this.player.wz = destZ;
      this.player.body.x = destX;
      this.player.body.z = destZ;
      this.player.moveTarget = null;
      this.spawnVfx({ kind: 'blink', wx: destX, wz: destZ, radius: 1.4, color: skill.vfxColor, duration: 0.4 });
      soundFX.playSpell('arcane');
      return;
    }

    if (skill.targetType === 'self_buff') {
      if (skill.healDice) {
        const mod = skill.usesSpellMod
          ? abilityMod(stats[CLASSES[this.player.classId].spellAbility ?? 'WIS']) + 3 // Life Domain Disciple of Life!
          : this.player.level;
        const heal = rollDice(skill.healDice[0], skill.healDice[1], mod).total;
        this.healPlayer(heal, skill.name);
        soundFX.playSpell('heal');
      }
      if (skill.appliesCondition && skill.conditionDuration) {
        this.addCondition(this.player.conditions, skill.appliesCondition, skill.conditionDuration);
        this.spawnVfx({
          kind: 'ring',
          wx: this.player.wx,
          wz: this.player.wz,
          radius: 1.8,
          color: skill.vfxColor,
          duration: 0.4,
        });
        this.log(`${this.player.name} activates ${skill.name}!`, 'spell');
        soundFX.playSpell('arcane');
      }
    }
  }

  private performWeaponHit(
    enemy: EnemyEntity,
    weapon: ItemDef,
    forcedAdvantage: boolean,
    isSecondaryStrike: boolean
  ): void {
    const stats = this.getEffectiveStats();
    const pb = proficiencyBonus(this.player.level);
    const strMod = abilityMod(stats.STR);
    const dexMod = abilityMod(stats.DEX);
    const atkMod = weapon.isFinesse ? Math.max(strMod, dexMod) : strMod;

    const hasAdv =
      forcedAdvantage ||
      this.hasCondition(enemy.conditions, 'Prone') ||
      this.hasCondition(enemy.conditions, 'Vexed') ||
      this.hasCondition(this.player.conditions, 'Raging') ||
      this.hasCondition(this.player.conditions, 'Blessed');

    // Rogue Sneak Attack (1d6 at L1-2, 2d6 at L3-4, 3d6 at L5+ when Advantage or Hireling adjacent!)
    let sneakDice = 0;
    if (this.player.classId === 'rogue' && !isSecondaryStrike) {
      const hirelingFlank =
        this.hireling &&
        this.hireling.hp > 0 &&
        Math.hypot(this.hireling.wx - enemy.wx, this.hireling.wz - enemy.wz) <= 2.8;
      if (hasAdv || hirelingFlank) {
        sneakDice = Math.ceil(this.player.level / 2);
      }
    }

    const critThresh =
      this.player.classId === 'fighter' && this.player.level >= 3
        ? CLASSES.fighter.critThreshold
        : 20;

    const savageBonus = this.player.feats.includes('savage_attacker') ? 2 : 0;
    const outcome = resolveAttackRoll({
      attackerName: this.player.name,
      attackName: weapon.name,
      attackBonus: pb + atkMod + (weapon.attackBonus ?? 0),
      damageDice: weapon.damageDice ?? [1, 6],
      damageBonus: (isSecondaryStrike ? weapon.attackBonus ?? 0 : atkMod + (weapon.attackBonus ?? 0)) + savageBonus,
      damageType: weapon.damageType ?? 'slashing',
      bonusDamageDice: weapon.bonusDamageDice,
      bonusDamageType: weapon.bonusDamageType,
      extraDiceCount: sneakDice,
      extraDiceSides: sneakDice > 0 ? 6 : undefined,
      mastery: weapon.mastery,
      grazeMod: atkMod,
      advantageState: hasAdv ? 'advantage' : 'normal',
      critThreshold: critThresh,
      target: {
        name: enemy.name,
        ac: enemy.ac,
        resistances: enemy.def.resistances,
        vulnerabilities: enemy.def.vulnerabilities,
        immunities: enemy.def.immunities,
      },
    });

    // Consume Vexed once used
    if (this.hasCondition(enemy.conditions, 'Vexed')) {
      enemy.conditions = enemy.conditions.filter((c) => c.type !== 'Vexed');
    }

    this.log(outcome.logText, outcome.isCrit ? 'crit' : outcome.hit || outcome.isGraze ? 'hit' : 'miss');

    if (!outcome.hit && !outcome.isGraze) {
      this.emitFloat(enemy.wx, enemy.def.height + 0.3, enemy.wz, 'MISS', '#9aa5b1', false, true);
      return;
    }

    // Apply damage
    const label = outcome.isGraze
      ? `GRAZE ${outcome.totalDamage}`
      : outcome.isCrit
        ? `CRIT ${outcome.totalDamage}!`
        : `${outcome.totalDamage}`;
    this.damageEnemy(enemy, outcome.totalDamage, outcome.damageType, outcome.isCrit, label);

    // Apply SRD 5.2 Weapon Mastery riders!
    if (outcome.hit && weapon.mastery && !enemy.dead) {
      if (weapon.mastery === 'Push') {
        const px = enemy.wx - this.player.wx;
        const pz = enemy.wz - this.player.wz;
        const pl = Math.hypot(px, pz) || 1;
        applyImpulse(enemy.body, (px / pl) * 14, 0, (pz / pl) * 14);
        this.emitFloat(enemy.wx, enemy.def.height + 0.8, enemy.wz, 'PUSHED', '#f3c677', false, true);
      } else if (weapon.mastery === 'Topple') {
        const dc = 8 + pb + atkMod;
        const save = rollD20(abilityMod(enemy.def.stats.CON));
        if (save.total < dc) {
          this.addCondition(enemy.conditions, 'Prone', 3.0);
          this.emitFloat(enemy.wx, enemy.def.height + 0.8, enemy.wz, 'PRONE!', '#ffcf56', false, true);
        }
      } else if (weapon.mastery === 'Sap') {
        this.addCondition(enemy.conditions, 'Sapped', 4.5);
      } else if (weapon.mastery === 'Slow') {
        this.addCondition(enemy.conditions, 'Slowed', 4.0);
      } else if (weapon.mastery === 'Vex') {
        this.addCondition(enemy.conditions, 'Vexed', 5.0);
      }
    }
  }

  private applySaveSpellToEnemy(enemy: EnemyEntity, skill: SkillDef, dc: number): void {
    const saveAb = skill.saveAbility ?? 'DEX';
    const saveMod = abilityMod(enemy.def.stats[saveAb]);
    const dice = skill.damageDice ?? [2, 6];
    const outcome = resolveSaveEffect({
      casterName: this.player.name,
      effectName: skill.name,
      saveAbility: saveAb,
      saveMod,
      dc,
      damageDice: dice,
      damageType: skill.damageType ?? 'fire',
      halfOnSave: skill.halfOnSave ?? true,
      target: {
        name: enemy.name,
        ac: enemy.ac,
        resistances: enemy.def.resistances,
        vulnerabilities: enemy.def.vulnerabilities,
        immunities: enemy.def.immunities,
      },
    });
    this.log(outcome.logText, 'spell');

    if (outcome.damage > 0) {
      this.damageEnemy(
        enemy,
        outcome.damage,
        outcome.damageType,
        false,
        outcome.saved ? `${outcome.damage} (Save)` : `${outcome.damage}`
      );
    } else {
      this.emitFloat(enemy.wx, enemy.def.height + 0.3, enemy.wz, 'SAVED', '#a8c6df', false, true);
    }

    if (!outcome.saved && skill.appliesCondition && skill.conditionDuration && !enemy.dead) {
      this.addCondition(enemy.conditions, skill.appliesCondition, skill.conditionDuration);
      this.emitFloat(
        enemy.wx,
        enemy.def.height + 0.8,
        enemy.wz,
        skill.appliesCondition.toUpperCase(),
        '#ffd966',
        false,
        true
      );
    }
  }

  private damageEnemy(
    enemy: EnemyEntity,
    amount: number,
    type: DamageType,
    isCrit: boolean,
    label: string
  ): void {
    if (enemy.dead) return;
    enemy.hp -= amount;
    enemy.hitFlash = 0.16;
    enemy.aggro = true;
    if (this.training.active && enemy.def.isStationary && !this.training.hitDummy) {
      this.training.hitDummy = true;
      this.log('Training Complete: Landed a real SRD 5.2 d20 hit on a Training Dummy!', 'heal');
    }

    const colorMap: Record<DamageType, string> = {
      slashing: '#f5efe6',
      piercing: '#e8e8ff',
      bludgeoning: '#e6cfa3',
      fire: '#ff7033',
      cold: '#66d9ff',
      lightning: '#99c2ff',
      radiant: '#ffe97d',
      necrotic: '#c87dff',
      force: '#d896ff',
      poison: '#66e07a',
      acid: '#a6ff4d',
    };

    this.emitFloat(enemy.wx, enemy.def.height + 0.35, enemy.wz, label, isCrit ? '#ffd700' : colorMap[type], isCrit);
    this.spawnVfx({ kind: 'hit', wx: enemy.wx, wz: enemy.wz, radius: 0.7, color: colorMap[type], duration: 0.22 });
    soundFX.playHit(isCrit);

    if (isCrit) {
      this.hitstopTimer = 0.042;
      this.screenShake = Math.max(this.screenShake, 0.26);
    }

    // SRD 5.2 Zombie Undead Fortitude!
    if (enemy.hp <= 0 && enemy.def.undeadFortitude && type !== 'radiant' && !isCrit) {
      const dc = 5 + amount;
      const save = rollD20(abilityMod(enemy.def.stats.CON));
      if (save.total >= dc) {
        enemy.hp = 1;
        this.emitFloat(enemy.wx, enemy.def.height + 0.9, enemy.wz, 'UNDEAD FORTITUDE!', '#99ff66', false, true);
        this.log(`${enemy.name} passes Undead Fortitude CON Save (${save.total} vs DC ${dc}) and clings to 1 HP!`, 'danger');
        return;
      }
    }

    if (enemy.hp <= 0) {
      enemy.hp = 0;
      enemy.dead = true;
      this.player.kills++;
      this.hitstopTimer = Math.max(this.hitstopTimer, enemy.isElite ? 0.055 : 0.025);
      this.grantXp(enemy.isElite && !enemy.def.isBoss ? Math.round(enemy.def.xp * 1.8) : enemy.def.xp);
      this.dropLootForEnemy(enemy);

      // Check if floor boss / guardian / training gate skeletons were slain
      if (this.floor.floorNumber === 0) {
        const livingRealFoes = this.enemies.some((en) => !en.dead && !en.def.isStationary);
        if (!livingRealFoes && !this.portalUnlocked) {
          this.portalUnlocked = true;
          this.training.clearedGate = true;
          this.log('Training Complete! Gate Skeletons defeated — step to the North Portal and press [E] to enter Floor 1!', 'crit');
          soundFX.playLevelUp();
        }
      } else if (enemy.def.isBoss) {
        this.portalUnlocked = true;
        this.victory = true;
        this.log('VICTORY! Lord Malakor, Wight Sovereign has fallen! The Sunken Ossuary is cleansed!', 'crit');
        soundFX.playLevelUp();
      } else if (enemy.isElite && enemy.wx && Math.hypot(enemy.wx - this.floor.stairsWorld.x, enemy.wz - this.floor.stairsWorld.z) < 12) {
        this.portalUnlocked = true;
        this.log('Floor Guardian defeated! The Descent Portal is now UNLOCKED!', 'crit');
        soundFX.playLevelUp();
      }
      this.onStateDirty?.();
    }
  }

  private dropLootForEnemy(enemy: EnemyEntity): void {
    // Practice dummies don't carry gold or treasure
    if (enemy.def.isStationary) return;

    // Gold drop proportional to SRD 5.2 monster strength (CR, XP, Elite/Boss tier, and floor depth)
    const powerBase = Math.max(4, enemy.def.cr * 22 + enemy.def.xp * 0.08);
    const tierMult = enemy.def.isBoss ? 2.2 : enemy.isElite ? 1.85 : 1.0;
    const floorMult = 1 + Math.max(0, this.floor.floorNumber - 1) * 0.25;
    const variance = 0.78 + Math.random() * 0.44;
    const totalGold = Math.max(3, Math.round(powerBase * tierMult * floorMult * variance));

    // Bosses burst into a Diablo-style shower of 4 gold piles; regular/elite foes drop 1 pile
    const piles = enemy.def.isBoss ? 4 : 1;
    const perPile = Math.max(1, Math.round(totalGold / piles));
    for (let i = 0; i < piles; i++) {
      const spread = piles > 1 ? 1.8 : 0.9;
      this.lootDrops.push({
        id: this.nextId++,
        wx: enemy.wx + (Math.random() - 0.5) * spread,
        wz: enemy.wz + (Math.random() - 0.5) * spread,
        kind: 'gold',
        goldAmount: perPile,
        rarity: 'common',
        label: `${perPile} Gold`,
      });
    }

    // Elites drop Arcane Focus Mote (restores a 1st-level spell slot or heals!)
    if (enemy.isElite) {
      this.lootDrops.push({
        id: this.nextId++,
        wx: enemy.wx + 0.7,
        wz: enemy.wz - 0.5,
        kind: 'mote',
        rarity: 'uncommon',
        label: 'Arcane Focus Mote',
      });
    }

    // Item drop chance
    const dropRoll = Math.random();
    if (enemy.def.isBoss) {
      this.spawnRandomItemDrop(enemy.wx - 0.8, enemy.wz + 0.6, 'legendary');
      this.spawnRandomItemDrop(enemy.wx + 0.9, enemy.wz + 0.7, 'rare');
    } else if (enemy.isElite) {
      this.spawnRandomItemDrop(enemy.wx, enemy.wz + 0.6, dropRoll < 0.45 ? 'rare' : 'uncommon');
    } else if (dropRoll < 0.24) {
      this.spawnRandomItemDrop(enemy.wx, enemy.wz + 0.5, dropRoll < 0.06 ? 'uncommon' : 'common');
    }
  }

  private spawnRandomItemDrop(
    wx: number,
    wz: number,
    tier: 'common' | 'uncommon' | 'rare' | 'legendary'
  ): void {
    const pool = LOOT_POOL_BY_TIER[tier];
    const defId = pool[Math.floor(Math.random() * pool.length)];
    const def = ITEMS[defId];
    if (!def) return;
    this.lootDrops.push({
      id: this.nextId++,
      wx,
      wz,
      kind: 'item',
      item: { uid: `item_${this.itemUid++}`, defId },
      rarity: def.rarity,
      label: def.name,
    });
    soundFX.playLoot(def.rarity === 'rare' || def.rarity === 'very_rare' || def.rarity === 'legendary');
  }

  public pickupLoot(dropId: number): void {
    const idx = this.lootDrops.findIndex((d) => d.id === dropId);
    if (idx === -1) return;
    const drop = this.lootDrops[idx];

    // Check max carrying capacity before picking up physical gear
    const prevEnc = this.getEncumbrance();
    if (drop.kind === 'item' && drop.item) {
      const addWeight = this.getItemWeight(drop.item.defId);
      if (prevEnc.weight + addWeight > prevEnc.maxCap) {
        this.emitFloat(this.player.wx, 2.35, this.player.wz, 'OVERBURDENED! Sell (T) or Drop (I)', '#ff5555', false, true);
        this.log(`Too heavy to carry ${drop.label} (${addWeight} lb)! Sell gear in Town (T), drop items (I), or equip a Pack.`, 'system');
        soundFX.playFootstep();
        return;
      }
    }

    this.lootDrops.splice(idx, 1);

    if (drop.kind === 'gold') {
      this.player.gold += drop.goldAmount ?? 0;
      this.emitFloat(this.player.wx, 2.2, this.player.wz, `+${drop.goldAmount}g`, '#ffd766', false, true);
    } else if (drop.kind === 'mote') {
      if (this.player.spellSlots[0] < this.player.maxSpellSlots[0]) {
        this.player.spellSlots[0]++;
        this.emitFloat(this.player.wx, 2.3, this.player.wz, '+1 Spell Slot', '#77ccff', false, true);
      } else {
        this.healPlayer(8, 'Arcane Mote');
      }
      soundFX.playSpell('arcane');
    } else if (drop.item) {
      const def = ITEMS[drop.item.defId];
      if (def.slot === 'consumable') {
        this.player.potions++;
        this.emitFloat(this.player.wx, 2.3, this.player.wz, `+1 ${def.name}`, '#ff7788', false, true);
      } else {
        this.player.inventory.push(drop.item);
        this.emitFloat(this.player.wx, 2.3, this.player.wz, `Looted: ${def.name}`, '#ffd966', false, true);
        this.log(`Acquired [${def.rarity.toUpperCase()}] ${def.name} (${this.getItemWeight(def.id)} lb)! Open Inventory (I) to equip.`, 'loot');
      }
      soundFX.playLoot(def.rarity === 'rare' || def.rarity === 'legendary');
    }

    const nextEnc = this.getEncumbrance();
    if (nextEnc.status !== prevEnc.status && nextEnc.status !== 'light') {
      const msg =
        nextEnc.status === 'heavy'
          ? 'HEAVILY ENCUMBERED! (-50% Speed, Slower Attacks, No Roll)'
          : 'ENCUMBERED! (-25% Speed, Slower Attacks — Equip a Pack or Sell)';
      this.emitFloat(this.player.wx, 2.75, this.player.wz, msg, nextEnc.status === 'heavy' ? '#ff5555' : '#ffb84d', false, true);
      this.log(`${msg} (${nextEnc.weight}/${nextEnc.normalCap} lb)`, 'system');
    }
    this.onStateDirty?.();
  }

  public dropInventoryItem(uid: string): void {
    const idx = this.player.inventory.findIndex((i) => i.uid === uid);
    if (idx === -1) return;
    const [inst] = this.player.inventory.splice(idx, 1);
    const def = ITEMS[inst.defId];
    if (def) {
      this.lootDrops.push({
        id: this.nextId++,
        wx: this.player.wx + (Math.random() - 0.5) * 1.1,
        wz: this.player.wz + (Math.random() - 0.5) * 1.1,
        kind: 'item',
        item: inst,
        rarity: def.rarity,
        label: def.name,
      });
      this.log(`Dropped ${def.name} (${this.getItemWeight(def.id)} lb) to lighten your load.`, 'system');
    }
    this.onStateDirty?.();
  }

  /** Returns null if hero can equip this item right now, or a short reason string if not. */
  public canEquipItem(defId: string): string | null {
    const def = ITEMS[defId];
    if (!def) return 'Unknown item';
    if (def.slot === 'consumable') return 'Consumable ([Q])';

    const cls = this.player.classId;
    const stats = this.getEffectiveStats();
    const eq = this.player.equipment;

    // 1. SRD 5.2 Class & Strength Proficiencies
    if (def.slot === 'armor') {
      if (def.id === 'plate_p1') {
        if (cls !== 'fighter' && cls !== 'cleric') return 'Requires Fighter or Cleric';
        if (stats.STR < 15) return 'Requires STR 15';
      } else if (def.id === 'chain_mail') {
        if (cls !== 'fighter' && cls !== 'cleric') return 'Requires Fighter or Cleric';
        if (stats.STR < 13) return 'Requires STR 13';
      } else if (def.id === 'scale_mail') {
        if (cls !== 'fighter' && cls !== 'cleric') return 'Requires Fighter or Cleric';
      } else if (def.id === 'leather_armor') {
        if (cls === 'wizard') return 'Not Proficient (Wizard)';
      } else if (def.id === 'robe_archmagi') {
        if (cls !== 'wizard' && cls !== 'cleric') return 'Requires Spellcaster';
      }
    } else if (def.slot === 'offhand') {
      if (cls !== 'fighter' && cls !== 'cleric') return 'Requires Shield Proficiency';
      if (ITEMS[eq.weapon.defId]?.isTwoHanded) return '2H Weapon Equipped';
    } else if (def.slot === 'weapon') {
      if (def.isHeavy && cls !== 'fighter') return 'Requires Fighter (Heavy)';
      if (def.id === 'staff_of_power' && cls !== 'wizard' && cls !== 'cleric') return 'Requires Spellcaster';
    }

    // 2. SRD 5.2 3-item Attunement Cap
    if (def.requiresAttunement) {
      let replacingAttuned = false;
      if (def.slot === 'weapon' && ITEMS[eq.weapon.defId]?.requiresAttunement) replacingAttuned = true;
      if (def.slot === 'armor' && ITEMS[eq.armor.defId]?.requiresAttunement) replacingAttuned = true;
      if (def.slot === 'offhand' && eq.offhand && ITEMS[eq.offhand.defId]?.requiresAttunement) replacingAttuned = true;
      if (def.slot === 'trinket' && eq.trinkets.every((t) => t !== null) && eq.trinkets[0] && ITEMS[eq.trinkets[0].defId]?.requiresAttunement) {
        replacingAttuned = true;
      }
      if (!replacingAttuned && this.getAttunedCount() >= 3) {
        return 'Attunement Full (3/3)';
      }
    }

    return null;
  }

  public equipItem(uid: string): string | null {
    const idx = this.player.inventory.findIndex((i) => i.uid === uid);
    if (idx === -1) return 'Item not found';
    const item = this.player.inventory[idx];
    const def = ITEMS[item.defId];
    const blockReason = this.canEquipItem(item.defId);
    if (blockReason) {
      this.log(`Cannot equip ${def?.name ?? 'item'}: ${blockReason}.`, 'danger');
      return blockReason;
    }

    const eq = this.player.equipment;

    this.player.inventory.splice(idx, 1);

    if (def.slot === 'weapon') {
      this.player.inventory.push(eq.weapon);
      eq.weapon = item;
      if (def.isTwoHanded && eq.offhand) {
        this.player.inventory.push(eq.offhand);
        eq.offhand = null;
      }
    } else if (def.slot === 'offhand') {
      if (ITEMS[eq.weapon.defId]?.isTwoHanded) {
        this.player.inventory.push(item);
        return 'Unequip Two-Handed weapon first';
      }
      if (eq.offhand) this.player.inventory.push(eq.offhand);
      eq.offhand = item;
    } else if (def.slot === 'armor') {
      this.player.inventory.push(eq.armor);
      eq.armor = item;
    } else if (def.slot === 'trinket') {
      const emptyIdx = eq.trinkets.findIndex((t) => t === null);
      if (emptyIdx !== -1) {
        eq.trinkets[emptyIdx] = item;
      } else {
        this.player.inventory.push(eq.trinkets[0]!);
        eq.trinkets[0] = item;
      }
    }

    this.log(`Equipped ${def.name}.`, 'loot');
    if (this.training.active && !this.training.equippedItem) {
      this.training.equippedItem = true;
      this.log('Training Complete: Equipped gear from Character Sheet!', 'heal');
    }
    this.onStateDirty?.();
    return null;
  }

  public unequipTrinket(slotIdx: number): void {
    const item = this.player.equipment.trinkets[slotIdx];
    if (!item) return;
    this.player.equipment.trinkets[slotIdx] = null;
    this.player.inventory.push(item);
    this.onStateDirty?.();
  }

  public interactNearby(): void {
    if (this.player.dead || this.player.downed || this.paused) return;

    // 0. Highest Priority: Revive a downed companion!
    if (this.hireling && this.hireling.downedTimer > 0) {
      const hDist = Math.hypot(this.hireling.wx - this.player.wx, this.hireling.wz - this.player.wz);
      if (hDist <= 3.6) {
        this.hireling.downedTimer = 0;
        this.hireling.hp = Math.max(1, Math.round(this.hireling.maxHp * 0.5));
        this.spawnVfx({
          kind: 'heal',
          wx: this.hireling.wx,
          wz: this.hireling.wz,
          radius: 1.8,
          color: '#66ffaa',
          duration: 0.7,
        });
        this.emitFloat(this.hireling.wx, 2.3, this.hireling.wz, `${this.hireling.name} REVIVED!`, '#66ffaa', true);
        this.log(`You revived ${this.hireling.name} (${this.hireling.hp}/${this.hireling.maxHp} HP)!`, 'heal');
        soundFX.playSpell('heal');
        this.onStateDirty?.();
        return;
      }
    }

    // 1. Prioritize unlocked Descent Portal if standing near it!
    for (const p of this.floor.props) {
      if (p.kind !== 'stairs') continue;
      if (Math.hypot(p.wx - this.player.wx, p.wz - this.player.wz) <= 3.8) {
        this.tryEnterPortal(p);
        return;
      }
    }

    // 2. Check nearby loot
    for (const d of this.lootDrops) {
      if (Math.hypot(d.wx - this.player.wx, d.wz - this.player.wz) <= 2.8) {
        this.pickupLoot(d.id);
        return;
      }
    }

    // 3. Check Proving Grounds Instructor (Captain Veyra)
    if (this.floor.floorNumber === 0 && this.instructorBody) {
      const idist = Math.hypot(this.instructorBody.x - this.player.wx, this.instructorBody.z - this.player.wz);
      if (idist <= 4.2) {
        this.training.spokeToInstructor = true;
        if (this.instructorCalloutTimer > 0) {
          this.instructorCalloutTimer = 0;
          this.onStateDirty?.();
          return;
        }
        this.instructorCalloutTimer = 10;
        const tr = this.training;
        const line = !tr.openedChest
          ? 'Head north into the yard, loot the West Armory chest (E), and press (I) to equip your gear!'
          : !tr.hitDummy
            ? 'Test your Weapon Mastery on the Training Dummies in the center—try J/K, F to Jump, and Space to Roll!'
            : 'Well fought! Rest at the East Brazier (E) or clear the North Gate skeletons to enter The Sunken Ossuary!';
        this.log(`Captain Veyra: "${line}"`, 'system');
        this.emitFloat(
          this.instructorBody.x,
          2.6,
          this.instructorBody.z,
          !tr.hitDummy ? 'Onward, recruit!' : 'Well fought!',
          '#ffd740',
          false,
          true
        );
        soundFX.playLoot(false);
        this.onStateDirty?.();
        return;
      }
    }

    // 4. Check other interactive props
    for (const p of this.floor.props) {
      const dist = Math.hypot(p.wx - this.player.wx, p.wz - this.player.wz);
      if (dist > 3.2) continue;

      if (p.kind === 'brazier') {
        this.performShortRest(p);
        return;
      }
      if (p.kind === 'chest') {
        if (!p.opened) {
          p.opened = true;
          if (!p.looted) {
            p.looted = true;
            if (this.floor.floorNumber === 0) {
              // Class-tailored Uncommon training reward + Potion!
              const classReward: Record<ClassId, string> = {
                fighter: 'greataxe_p1',
                wizard: 'ring_protection',
                rogue: 'rapier_p1',
                cleric: 'longsword_p1',
              };
              const rewardId = classReward[this.player.classId];
              const rewardDef = ITEMS[rewardId];
              this.lootDrops.push({
                id: this.nextId++,
                wx: p.wx + 0.7,
                wz: p.wz + 0.5,
                kind: 'item',
                item: { uid: `item_${this.itemUid++}`, defId: rewardId },
                rarity: rewardDef.rarity,
                label: rewardDef.name,
              });
              this.training.openedChest = true;
              this.log(`Opened the Training Supply Chest! Press [E] to loot ${rewardDef.name}, then press [I] to equip it.`, 'loot');
              soundFX.playLoot(true);
            } else {
              this.spawnRandomItemDrop(p.wx + 0.6, p.wz + 0.6, Math.random() < 0.35 ? 'rare' : 'uncommon');
              this.log('Opened a gothic treasure chest!', 'loot');
              soundFX.playLoot(true);
            }
            this.player.gold += 35 * Math.max(1, this.floor.floorNumber);
            this.emitFloat(p.wx, 1.8, p.wz, 'CHEST OPENED!', '#ffd700', true);
          } else {
            this.emitFloat(p.wx, 1.8, p.wz, 'Chest Opened (Empty)', '#c4b89b', false, true);
            soundFX.playFootstep();
          }
        } else {
          p.opened = false;
          this.emitFloat(p.wx, 1.8, p.wz, 'Chest Closed', '#c4b89b', false, true);
          soundFX.playFootstep();
        }
        this.onStateDirty?.();
        return;
      }
    }
  }

  public tryEnterPortal(portalProp?: DungeonProp): boolean {
    if (this.portalCooldown > 0) return false;
    if (this.floor.floorNumber === 0 && !this.portalUnlocked) {
      const livingFoes = this.enemies.some((e) => !e.dead && !e.def.isStationary);
      if (livingFoes) {
        const px = portalProp?.wx ?? this.floor.stairsWorld.x;
        const pz = portalProp?.wz ?? this.floor.stairsWorld.z;
        this.emitFloat(px, 2.2, pz, 'Defeat Gate Skeletons First!', '#ff7755', false, true);
        return false;
      }
      this.portalUnlocked = true;
    }
    if (
      this.floor.floorNumber > 0 &&
      !this.portalUnlocked &&
      this.enemies.some((e) => !e.dead && (e.isElite || e.def.isBoss))
    ) {
      const px = portalProp?.wx ?? this.floor.stairsWorld.x;
      const pz = portalProp?.wz ?? this.floor.stairsWorld.z;
      this.emitFloat(px, 2.2, pz, 'Slay Floor Guardian First!', '#ff7755', false, true);
      return false;
    }
    soundFX.playLevelUp();
    this.loadFloor(this.floor.floorNumber + 1);
    return true;
  }

  public performShortRest(brazier?: DungeonProp): void {
    const inDanger = this.enemies.some(
      (e) => !e.dead && Math.hypot(e.wx - this.player.wx, e.wz - this.player.wz) < 8.5
    );
    if (inDanger) {
      this.emitFloat(this.player.wx, 2.3, this.player.wz, 'Enemies Nearby!', '#ff6666', false, true);
      return;
    }
    if (brazier?.used) {
      this.emitFloat(brazier.wx, 2.0, brazier.wz, 'Brazier Spent', '#aaaaaa', false, true);
      return;
    }
    if (brazier) brazier.used = true;

    const heal = Math.round(this.player.maxHp * 0.6);
    this.healPlayer(heal, 'Short Rest (Hit Dice)');
    for (const sid of this.player.skillBar) {
      const sk = SKILLS[sid];
      if (sk?.shortRestCharges) this.player.shortRestCharges[sid] = sk.shortRestCharges;
    }
    // Arcane Recovery: restore up to 2 1st-level slots
    this.player.spellSlots[0] = Math.min(this.player.maxSpellSlots[0], this.player.spellSlots[0] + 2);
    this.player.relentlessUsed = false;
    if (this.hireling) {
      this.hireling.hp = this.hireling.maxHp;
      this.hireling.downedTimer = 0;
    }
    this.spawnVfx({ kind: 'heal', wx: this.player.wx, wz: this.player.wz, radius: 2.2, color: '#ffbb55', duration: 0.7 });
    soundFX.playSpell('heal');
    if (this.training.active && !this.training.rested) {
      this.training.rested = true;
    }
    this.log('Completed a Short Rest at the Sanctuary Brazier (HP, Hit Dice & Short-Rest features restored).', 'heal');
    this.onStateDirty?.();
  }

  private performLongRest(): void {
    this.player.hp = this.player.maxHp;
    this.player.spellSlots = [...this.player.maxSpellSlots] as [number, number, number];
    this.player.relentlessUsed = false;
    for (const sid of this.player.skillBar) {
      const sk = SKILLS[sid];
      if (sk?.shortRestCharges) this.player.shortRestCharges[sid] = sk.shortRestCharges;
    }
    this.log('Long Rest completed while descending — Full HP & Spell Slots restored!', 'heal');
  }

  private smashNearbyUrns(wx: number, wz: number, radius: number): void {
    for (const p of this.floor.props) {
      if (p.kind === 'urn' && !p.broken && Math.hypot(p.wx - wx, p.wz - wz) <= radius) {
        p.broken = true;
        if (Math.random() < 0.55) {
          this.lootDrops.push({
            id: this.nextId++,
            wx: p.wx,
            wz: p.wz,
            kind: 'gold',
            goldAmount: 6 + Math.floor(Math.random() * 10),
            rarity: 'common',
            label: 'Gold Coins',
          });
        } else if (Math.random() < 0.25) {
          this.lootDrops.push({
            id: this.nextId++,
            wx: p.wx,
            wz: p.wz,
            kind: 'item',
            item: { uid: `item_${this.itemUid++}`, defId: 'potion_healing' },
            rarity: 'common',
            label: 'Potion of Healing',
          });
        }
      }
    }
  }

  private grantXp(amount: number): void {
    this.player.xp += amount;
    while (this.player.xp >= this.player.nextXp) {
      this.player.level++;
      this.player.nextXp = xpForNextLevel(this.player.level);
      const cls = CLASSES[this.player.classId];
      const sp = SPECIES[this.player.speciesId];
      const conMod = abilityMod(this.getEffectiveStats().CON);
      const hpGain = Math.max(
        3,
        Math.ceil(cls.hitDie / 2) +
          1 +
          conMod +
          (sp.hpPerLevelBonus ?? 0) +
          (this.player.feats.includes('tough') ? 2 : 0)
      );
      this.player.maxHp += hpGain;
      this.player.hp = this.player.maxHp;

      // Grant an SRD 5.2 Feat / ASI choice on every even level!
      if (this.player.level % 2 === 0) {
        this.player.pendingFeatChoices++;
      }

      const newSlots = getMaxSpellSlots(this.player.classId, this.player.level);
      this.player.maxSpellSlots = [...newSlots] as [number, number, number];
      this.player.spellSlots = [...newSlots] as [number, number, number];

      if (this.hireling) {
        this.hireling.maxHp += 8;
        this.hireling.hp = this.hireling.maxHp;
      }

      this.spawnVfx({ kind: 'levelup', wx: this.player.wx, wz: this.player.wz, radius: 2.8, color: '#ffd700', duration: 1.0 });
      this.emitFloat(this.player.wx, 2.7, this.player.wz, `LEVEL ${this.player.level}!`, '#ffd700', true);
      this.log(`LEVEL UP! Reached Level ${this.player.level} (+${hpGain} Max HP, Proficiency Bonus +${proficiencyBonus(this.player.level)})!`, 'crit');
      soundFX.playLevelUp();
      this.saveGame();
      if (this.player.pendingFeatChoices > 0) {
        this.onLevelUpChoice?.();
      }
    }
  }

  public applyFeat(featId: string): void {
    if (this.player.pendingFeatChoices <= 0) return;
    this.player.pendingFeatChoices--;
    this.player.feats.push(featId);
    if (featId === 'tough') {
      const bonus = this.player.level * 2;
      this.player.maxHp += bonus;
      this.player.hp += bonus;
    } else if (featId === 'asi_primary') {
      const cls = CLASSES[this.player.classId];
      this.player.baseStats[cls.primaryAbility] = Math.min(20, this.player.baseStats[cls.primaryAbility] + 2);
    }
    const def = SRD_FEATS.find((f) => f.id === featId);
    this.log(`Gained SRD 5.2 Feat: ${def?.name ?? featId}!`, 'crit');
    soundFX.playLevelUp();
    this.saveGame();
    this.onStateDirty?.();
  }

  public buyShopItem(defId: string): string | null {
    const def = ITEMS[defId];
    if (!def) return 'Unknown item';
    if (this.player.gold < def.valueGold) return 'Not enough Gold!';
    this.player.gold -= def.valueGold;
    if (def.slot === 'consumable') {
      this.player.potions++;
    } else {
      this.player.inventory.push({ uid: `item_${Date.now()}_${this.itemUid++}`, defId });
    }
    this.log(`Purchased ${def.name} for ${def.valueGold}g.`, 'loot');
    soundFX.playLoot(def.rarity !== 'common');
    this.saveGame();
    this.onStateDirty?.();
    return null;
  }

  public sellInventoryItem(uid: string): { name: string; refund: number } | null {
    const idx = this.player.inventory.findIndex((i) => i.uid === uid);
    if (idx === -1) return null;
    const inst = this.player.inventory[idx];
    const def = ITEMS[inst.defId];
    const refund = Math.max(5, Math.floor((def?.valueGold ?? 10) * 0.5));
    const name = def?.name ?? 'item';
    this.player.inventory.splice(idx, 1);
    this.player.gold += refund;
    this.log(`Sold ${name} for +${refund}g.`, 'loot');
    soundFX.playLoot(false);
    this.saveGame();
    this.onStateDirty?.();
    return { name, refund };
  }

  public swapHireling(hirelingId: HirelingId): void {
    if (hirelingId === 'none') {
      this.hireling = null;
    } else {
      const hDef = HIRELINGS[hirelingId];
      this.hireling = {
        defId: hirelingId,
        name: hDef.name,
        wx: this.player.wx - 1.6,
        wz: this.player.wz + 1.4,
        yaw: 0,
        hp: hDef.hpBase + (this.player.level - 1) * 8,
        maxHp: hDef.hpBase + (this.player.level - 1) * 8,
        ac: hDef.ac,
        attackCooldown: 0,
        supportCooldown: 0,
        downedTimer: 0,
        hitFlash: 0,
        isMoving: false,
        strideDist: 0,
        body: createPhysicsBody(
          this.player.wx - 1.6,
          this.player.wz + 1.4,
          0.44,
          hirelingId === 'vanguard' ? 1.15 : 0.85
        ),
      };
    }
    this.log(`Companion updated: ${HIRELINGS[hirelingId].name}.`, 'system');
    this.onFloorChanged?.(this.floor);
    this.saveGame();
    this.onStateDirty?.();
  }

  public sanctuaryLongRest(): void {
    this.performLongRest();
    if (this.hireling) {
      this.hireling.hp = this.hireling.maxHp;
      this.hireling.downedTimer = 0;
    }
    soundFX.playSpell('heal');
    this.saveGame();
    this.onStateDirty?.();
  }

  public hasSavedGame(): boolean {
    try {
      return Boolean(localStorage.getItem(SAVE_KEY));
    } catch {
      return false;
    }
  }

  public saveGame(): void {
    if (!this.player || !this.floor) return;
    try {
      const payload = {
        floorNumber: this.floor.floorNumber,
        player: this.player,
        hirelingId: this.hireling?.defId ?? 'none',
        training: this.training,
      };
      localStorage.setItem(SAVE_KEY, JSON.stringify(payload));
    } catch {
      // ignore quota errors
    }
  }

  public loadSavedGame(): boolean {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return false;
      const data = JSON.parse(raw);
      if (!data?.player) return false;
      this.player = {
        ...data.player,
        feats: data.player.feats ?? [],
        pendingFeatChoices: data.player.pendingFeatChoices ?? 0,
        dashDuration: 0.34,
        rollStyle: 'forward',
        stableYaw: 0,
        yawHoldTimer: 0,
        jumpY: 0,
        jumpVy: 0,
        jumpVx: 0,
        jumpVz: 0,
        body: createPhysicsBody(0, 0, 0.45, 1.2),
        attackAnimDuration: 0.3,
        attackAnimStyle: 'melee',
        attackAnimVariant: 'slash',
        comboStep: 0,
        isMoving: false,
        strideDist: 0,
        lastStepCount: 0,
        downed: false,
        reviveProgress: 0,
        dead: false,
      };
    this.training = data.training ?? {
      active: data.floorNumber === 0,
      moved: false,
      dashed: false,
      openedChest: false,
      equippedItem: false,
      hitDummy: false,
      usedSkill: false,
      rested: false,
      clearedGate: false,
      completed: false,
    };
      const hireId = (data.hirelingId as HirelingId) ?? 'vanguard';
      if (hireId === 'none') {
        this.hireling = null;
      } else {
        const hDef = HIRELINGS[hireId];
        this.hireling = {
          defId: hireId,
          name: hDef.name,
          wx: 0,
          wz: 0,
          yaw: 0,
          hp: hDef.hpBase + (this.player.level - 1) * 8,
          maxHp: hDef.hpBase + (this.player.level - 1) * 8,
          ac: hDef.ac,
          attackCooldown: 0,
          supportCooldown: 0,
          downedTimer: 0,
          hitFlash: 0,
          isMoving: false,
          strideDist: 0,
          body: createPhysicsBody(0, 0, 0.44, hireId === 'vanguard' ? 1.15 : 0.85),
        };
      }
      this.combatLog = [];
      this.paused = false;
      this.loadFloor(data.floorNumber ?? 1);
      this.log(`Loaded saved hero ${this.player.name} (Level ${this.player.level}).`, 'system');
      return true;
    } catch {
      return false;
    }
  }

  public isInCombat(): boolean {
    if (!this.player || this.player.dead) return false;
    return this.enemies.some(
      (e) =>
        !e.dead &&
        !e.def.isStationary &&
        e.aggro &&
        Math.hypot(e.wx - this.player.wx, e.wz - this.player.wz) <= 9.5
    );
  }

  public getActiveBossOrElite(): EnemyEntity | null {
    if (!this.player) return null;
    let best: EnemyEntity | null = null;
    let bestDist = 18;
    for (const e of this.enemies) {
      if (e.dead || (!e.def.isBoss && !e.isElite)) continue;
      const d = Math.hypot(e.wx - this.player.wx, e.wz - this.player.wz);
      if (d < bestDist) {
        bestDist = d;
        best = e;
      }
    }
    return best;
  }

  public healPlayer(amount: number, source: string): void {
    const before = this.player.hp;
    this.player.hp = Math.min(this.player.maxHp, this.player.hp + amount);
    const actual = this.player.hp - before;
    this.emitFloat(this.player.wx, 2.2, this.player.wz, `+${amount} HP`, '#58e68d', false);
    this.spawnVfx({ kind: 'heal', wx: this.player.wx, wz: this.player.wz, radius: 1.5, color: '#58e68d', duration: 0.4 });
    this.log(`${this.player.name} healed ${actual} HP (${source}).`, 'heal');
  }

  private damagePlayer(amount: number, type: DamageType, attackerName: string): void {
    if (this.player.dead || this.player.invulnTimer > 0) return;

    const sp = SPECIES[this.player.speciesId];
    let finalDmg = amount;
    if (sp.resistances?.includes(type)) {
      finalDmg = Math.max(1, Math.floor(finalDmg / 2));
    }

    this.player.hp -= finalDmg;
    this.player.hitFlash = 0.2;
    this.screenShake = Math.max(this.screenShake, 0.24);
    this.emitFloat(this.player.wx, 2.1, this.player.wz, `-${finalDmg}`, '#ff4d4d', false);
    soundFX.playHit(false);

    // SRD 5.2 Concentration Check!
    if (this.player.concentration && finalDmg > 0) {
      const dc = Math.max(10, Math.floor(finalDmg / 2));
      const conMod = abilityMod(this.getEffectiveStats().CON);
      const cls = CLASSES[this.player.classId];
      const saveProf = cls.saveProficiencies.includes('CON') ? proficiencyBonus(this.player.level) : 0;
      const save = rollD20(
        conMod + saveProf,
        this.player.feats.includes('war_caster') ? 'advantage' : 'normal'
      );
      if (save.total < dc) {
        this.log(`Concentration on ${SKILLS[this.player.concentration.skillId]?.name} BROKEN! (CON Save ${save.total} vs DC ${dc})`, 'danger');
        this.emitFloat(this.player.wx, 2.6, this.player.wz, 'CONC. BROKEN!', '#ff88ff', false, true);
        this.player.concentration = null;
      }
    }

    // Orc Relentless Endurance
    if (this.player.hp <= 0 && sp.relentlessEndurance && !this.player.relentlessUsed) {
      this.player.hp = 1;
      this.player.relentlessUsed = true;
      this.emitFloat(this.player.wx, 2.5, this.player.wz, 'RELENTLESS ENDURANCE!', '#66ff88', true);
      this.log('Relentless Endurance triggers! You cling to 1 HP!', 'heal');
      return;
    }

    if (this.player.hp <= 0) {
      this.player.hp = 0;
      // If you have a standing companion, you drop DOWNED and they rush to revive you!
      // If solo or your companion is already downed, you are DEAD.
      if (this.hireling && this.hireling.downedTimer <= 0) {
        this.player.downed = true;
        this.player.reviveProgress = 0;
        this.player.moveTarget = null;
        this.player.pendingAttack = null;
        this.player.concentration = null;
        this.emitFloat(this.player.wx, 2.5, this.player.wz, `DOWNED! ${this.hireling.name} Rushing!`, '#ffaa33', true);
        this.log(`${this.player.name} is DOWNED by ${attackerName}! ${this.hireling.name} is rushing to revive you!`, 'danger');
      } else {
        this.player.dead = true;
        this.player.downed = false;
        this.log(
          this.hireling
            ? `Both ${this.player.name} and ${this.hireling.name} have fallen! You are dead.`
            : `${this.player.name} was slain by ${attackerName}!`,
          'danger'
        );
      }
      this.onStateDirty?.();
    }
  }

  private damageHireling(amount: number, attackerName: string): void {
    const h = this.hireling;
    if (!h || h.downedTimer > 0) return;
    h.hp = Math.max(0, h.hp - amount);
    h.hitFlash = 0.2;
    this.emitFloat(h.wx, 2.1, h.wz, `-${amount}`, '#ff6666', false, true);
    soundFX.playHit(false);
    if (h.hp <= 0) {
      h.hp = 0;
      h.downedTimer = 1; // Stays downed until revived by player with [E] or Town Long Rest!
      h.isMoving = false;
      h.body.vx = 0;
      h.body.vz = 0;
      if (this.player.downed) {
        // Both hero and companion are down -> Game Over!
        this.player.dead = true;
        this.player.downed = false;
        this.emitFloat(h.wx, 2.5, h.wz, 'BOTH FALLEN!', '#ff4444', true);
        this.log(`${h.name} fell to ${attackerName} while you were downed — BOTH are down! You are dead.`, 'danger');
      } else {
        this.emitFloat(h.wx, 2.4, h.wz, `${h.name} DOWNED! [E] Revive`, '#ff8844', true);
        this.log(`${h.name} was knocked DOWN by ${attackerName}! Run over and press [E] to revive them!`, 'danger');
      }
      this.onStateDirty?.();
    }
  }

  // === FIXED-TIMESTEP UPDATE ===
  public update(dt: number, wasdX: number, wasdZ: number): void {
    if (this.paused || !this.player) return;

    if (this.floorBannerTimer > 0) this.floorBannerTimer = Math.max(0, this.floorBannerTimer - dt);
    if (this.instructorCalloutTimer > 0) this.instructorCalloutTimer = Math.max(0, this.instructorCalloutTimer - dt);
    if (this.portalCooldown > 0) this.portalCooldown = Math.max(0, this.portalCooldown - dt);
    if (this.screenShake > 0) this.screenShake = Math.max(0, this.screenShake - dt * 1.8);

    // Hitstop micro-freeze for Diablo III impact feel
    if (this.hitstopTimer > 0) {
      this.hitstopTimer = Math.max(0, this.hitstopTimer - dt);
      return;
    }

    this.elapsed += dt;

    // Update VFX lifetimes
    for (let i = this.vfx.length - 1; i >= 0; i--) {
      this.vfx[i].age += dt;
      if (this.vfx[i].age >= this.vfx[i].duration) {
        this.vfx.splice(i, 1);
      }
    }

    if (this.player.dead) return;

    if (!this.player.downed) {
      this.updatePlayer(dt, wasdX, wasdZ);
    } else {
      this.player.isMoving = false;
    }
    if (this.blocks.length > 0) {
      // Physical weapon blade sweep vs. blocks during any melee swing!
      if (this.player.attackAnimTimer > 0 && this.player.attackAnimStyle !== 'cast') {
        const bx = this.player.wx + Math.sin(this.player.yaw) * 1.25;
        const bz = this.player.wz + Math.cos(this.player.yaw) * 1.25;
        if (impulseBlocksInRadius(this.blocks, bx, bz, 1.35, 5.5, 2.6)) {
          soundFX.playFootstep();
        }
      }
      const extraBlockBodies =
        this.hireling && this.hireling.downedTimer <= 0 ? [this.hireling.body] : [];
      if (stepPhysicsBlocks(this.blocks, this.player.body, this.floor, dt, extraBlockBodies)) {
        soundFX.playFootstep();
      }
    }
    this.updateHireling(dt);
    this.updateEnemies(dt);
    this.resolveHeroCharacterCollisions();
    for (const prop of this.floor.props) {
      if (prop.kind !== 'chest') continue;
      const body = this.propBodies.get(prop.id);
      if (!body) continue;
      if (Math.abs(body.vx) > 0.01 || Math.abs(body.vz) > 0.01) {
        stepPhysicsBody(body, this.floor, dt, { desiredVx: 0, desiredVz: 0, groundFriction: 14 });
        prop.wx = body.x;
        prop.wz = body.z;
      }
    }
    this.updateProjectiles(dt);
    this.updateTelegraphs(dt);

    // Check if all 8 Proving Grounds missions are complete!
    if (
      this.training.active &&
      !this.training.completed &&
      this.training.moved &&
      this.training.dashed &&
      this.training.openedChest &&
      this.training.equippedItem &&
      this.training.hitDummy &&
      this.training.usedSkill &&
      this.training.rested &&
      this.training.clearedGate
    ) {
      this.training.completed = true;
      this.floorBannerText = 'LEVEL COMPLETE — PROVING GROUNDS MASTERED!';
      this.floorBannerTimer = 4.5;
      this.spawnVfx({ kind: 'levelup', wx: this.player.wx, wz: this.player.wz, radius: 3.0, color: '#ffd740', duration: 1.1 });
      this.emitFloat(this.player.wx, 2.7, this.player.wz, 'LEVEL COMPLETE!', '#ffd740', true);
      this.log('LEVEL COMPLETE! All Proving Grounds trials mastered—enter the North Portal for Floor 1!', 'crit');
      soundFX.playLevelUp();
      this.onStateDirty?.();
    }

    // Auto-enter unlocked Descent Portal when walking right onto the glowing portal pad!
    if (this.portalUnlocked && this.portalCooldown <= 0) {
      const distPortal = Math.hypot(
        this.player.wx - this.floor.stairsWorld.x,
        this.player.wz - this.floor.stairsWorld.z
      );
      if (distPortal < 1.55) {
        this.tryEnterPortal();
        return;
      }
    }

    // Auto-pickup gold and motes when walking over them
    for (let i = this.lootDrops.length - 1; i >= 0; i--) {
      const d = this.lootDrops[i];
      if ((d.kind === 'gold' || d.kind === 'mote') && Math.hypot(d.wx - this.player.wx, d.wz - this.player.wz) < 1.35) {
        this.pickupLoot(d.id);
      }
    }
  }

  private updatePlayer(dt: number, wasdX: number, wasdZ: number): void {
    const p = this.player;
    if (p.dashCooldown > 0) p.dashCooldown = Math.max(0, p.dashCooldown - dt);
    if (p.invulnTimer > 0) p.invulnTimer = Math.max(0, p.invulnTimer - dt);
    if (p.attackAnimTimer > 0) p.attackAnimTimer = Math.max(0, p.attackAnimTimer - dt);
    if (p.hitFlash > 0) p.hitFlash = Math.max(0, p.hitFlash - dt);

    for (const k of Object.keys(p.cooldowns)) {
      if (p.cooldowns[k] > 0) p.cooldowns[k] = Math.max(0, p.cooldowns[k] - dt);
    }

    // Tick conditions
    for (let i = p.conditions.length - 1; i >= 0; i--) {
      p.conditions[i].remaining -= dt;
      if (p.conditions[i].remaining <= 0) p.conditions.splice(i, 1);
    }

    // Concentration aura tick (e.g. Spirit Guardians!)
    if (p.concentration) {
      p.concentration.remaining -= dt;
      p.concentration.tickTimer -= dt;
      if (p.concentration.tickTimer <= 0) {
        p.concentration.tickTimer = 1.6;
        const sk = SKILLS[p.concentration.skillId];
        if (sk) {
          const r = sk.radius ?? 4.2;
          this.spawnVfx({ kind: 'ring', wx: p.wx, wz: p.wz, radius: r, color: sk.vfxColor, duration: 0.45 });
          const dc = this.getSpellSaveDC();
          for (const e of this.enemies) {
            if (!e.dead && Math.hypot(e.wx - p.wx, e.wz - p.wz) <= r + e.def.size) {
              this.applySaveSpellToEnemy(e, sk, dc);
            }
          }
        }
      }
      if (p.concentration.remaining <= 0) {
        p.concentration = null;
      }
    }

    // Desired ground movement vector (WASD or Click-to-Move)
    const isRolling = p.dashTimer > 0;
    if (isRolling) p.dashTimer = Math.max(0, p.dashTimer - dt);

    let desiredVx = 0;
    let desiredVz = 0;
    if (!isRolling && p.body.grounded) {
      if (wasdX !== 0 || wasdZ !== 0) {
        p.moveTarget = null;
        p.pendingAttack = null;
        const spd = this.getPlayerSpeed();
        const len = Math.hypot(wasdX, wasdZ);
        desiredVx = (wasdX / len) * spd;
        desiredVz = (wasdZ / len) * spd;
        if (p.attackAnimTimer <= 0) {
          p.yaw = Math.atan2(desiredVx, desiredVz);
        }
      } else if (p.pendingAttack) {
        // Smoothly run up to the auto-targeted melee enemy, then strike automatically on arrival!
        const target = this.enemies.find((e) => e.id === p.pendingAttack!.targetId && !e.dead);
        if (!target) {
          p.pendingAttack = null;
          p.moveTarget = null;
        } else {
          const dx = target.wx - p.wx;
          const dz = target.wz - p.wz;
          const dist = Math.hypot(dx, dz);
          const weapon = ITEMS[p.equipment.weapon.defId];
          const reach = Math.max(2.4, weapon.range ?? 2.4) + target.def.size * 0.55;
          if (dist <= reach) {
            const slot = p.pendingAttack.slotIndex;
            p.pendingAttack = null;
            p.moveTarget = null;
            this.useSkill(slot, target.wx, target.wz);
          } else {
            const spd = this.getPlayerSpeed();
            desiredVx = (dx / dist) * spd;
            desiredVz = (dz / dist) * spd;
            p.yaw = Math.atan2(desiredVx, desiredVz);
          }
        }
      } else if (p.moveTarget) {
        const dx = p.moveTarget.x - p.wx;
        const dz = p.moveTarget.z - p.wz;
        const dist = Math.hypot(dx, dz);
        if (dist < 0.28) {
          p.moveTarget = null;
        } else {
          const spd = this.getPlayerSpeed();
          desiredVx = (dx / dist) * spd;
          desiredVz = (dz / dist) * spd;
          if (p.attackAnimTimer <= 0) {
            p.yaw = Math.atan2(desiredVx, desiredVz);
          }
        }
      }
    }

    // Track stable facing yaw (updates after holding a direction for 0.28s, so quick taps + Space trigger side/back rolls!)
    const yawDiff = Math.abs(Math.atan2(Math.sin(p.yaw - p.stableYaw), Math.cos(p.yaw - p.stableYaw)));
    if (yawDiff > 0.25 && p.dashTimer <= 0) {
      p.yawHoldTimer += dt;
      if (p.yawHoldTimer > 0.28) {
        p.stableYaw = p.yaw;
        p.yawHoldTimer = 0;
      }
    } else {
      p.yawHoldTimer = 0;
    }

    // Step real 3D PhysicsBody (true ballistic parabola in air — zero mid-air diagonal turning!)
    const phys = stepPhysicsBody(p.body, this.floor, dt, {
      desiredVx,
      desiredVz,
      isRolling,
      airControl: 0,
    });

    p.wx = p.body.x;
    p.wz = p.body.z;
    p.jumpY = p.body.y;
    p.jumpVy = p.body.vy;

    if (phys.justLanded) {
      soundFX.playFootstep();
      this.spawnVfx({
        kind: 'step',
        wx: p.wx,
        wz: p.wz,
        radius: 0.65,
        color: '#a8b5cc',
        duration: 0.28,
      });
      // Complete Heroic Leap / Shadow Lunge impact slam on landing!
      if (p.leapSlamPending) {
        p.leapSlamPending = false;
        const weapon = ITEMS[p.equipment.weapon.defId];
        this.spawnVfx({ kind: 'ring', wx: p.wx, wz: p.wz, radius: 3.0, color: '#ffaa44', duration: 0.4 });
        impulseBlocksInRadius(this.blocks, p.wx, p.wz, 3.2, 6.5, 3.8);
        this.screenShake = Math.max(this.screenShake, 0.28);
        const hit = this.enemies.find(
          (e) => !e.dead && Math.hypot(e.wx - p.wx, e.wz - p.wz) <= 3.0 + e.def.size
        );
        if (hit) {
          this.performWeaponHit(hit, weapon, true, false);
        }
      }
    }

    p.isMoving = p.body.grounded && !isRolling && phys.movedDist > 0.004;
    if (p.isMoving) {
      p.strideDist += phys.movedDist;
      const stepCount = Math.floor(p.strideDist / 1.35);
      if (stepCount > p.lastStepCount) {
        p.lastStepCount = stepCount;
        soundFX.playFootstep();
        this.spawnVfx({
          kind: 'step',
          wx: p.wx - Math.sin(p.yaw) * 0.25,
          wz: p.wz - Math.cos(p.yaw) * 0.25,
          radius: 0.34,
          color: '#9aa4b8',
          duration: 0.32,
        });
      }
    }
    if (phys.movedDist > 0.002) {
      revealFogAround(this.floor, p.wx, p.wz, 7);
      if (
        this.training.active &&
        !this.training.moved &&
        Math.hypot(p.wx - this.floor.startWorld.x, p.wz - this.floor.startWorld.z) > 3.5
      ) {
        this.training.moved = true;
        this.log('Training Complete: Movement & Exploration!', 'heal');
      }
    }
  }

  private updateHireling(dt: number): void {
    const h = this.hireling;
    if (!h) return;
    const def = HIRELINGS[h.defId];
    if (h.hitFlash > 0) h.hitFlash = Math.max(0, h.hitFlash - dt);

    // Downed companion stays unconscious on the floor until revived by hero with [E]!
    if (h.downedTimer > 0) {
      h.isMoving = false;
      return;
    }

    if (h.attackCooldown > 0) h.attackCooldown = Math.max(0, h.attackCooldown - dt);
    if (h.supportCooldown > 0) h.supportCooldown = Math.max(0, h.supportCooldown - dt);

    // RESCUE MODE: If the hero is downed, buddy drops everything and sprints to revive them!
    if (this.player.downed) {
      const dx = this.player.wx - h.wx;
      const dz = this.player.wz - h.wz;
      const d = Math.hypot(dx, dz) || 0.01;
      h.yaw = Math.atan2(dx, dz);
      let rvx = 0;
      let rvz = 0;
      if (d > 2.2) {
        rvx = (dx / d) * 6.0;
        rvz = (dz / d) * 6.0;
      } else {
        const prevProg = this.player.reviveProgress;
        this.player.reviveProgress += dt;
        if (Math.floor(prevProg / 0.7) !== Math.floor(this.player.reviveProgress / 0.7)) {
          this.spawnVfx({
            kind: 'heal',
            wx: this.player.wx,
            wz: this.player.wz,
            radius: 1.6,
            color: '#ffd740',
            duration: 0.55,
          });
          soundFX.playSpell('heal');
        }
        if (this.player.reviveProgress >= 2.2) {
          this.player.downed = false;
          this.player.reviveProgress = 0;
          this.player.hp = Math.max(1, Math.round(this.player.maxHp * 0.4));
          this.player.invulnTimer = 1.8;
          this.spawnVfx({
            kind: 'levelup',
            wx: this.player.wx,
            wz: this.player.wz,
            radius: 2.6,
            color: '#66ffaa',
            duration: 0.9,
          });
          this.emitFloat(this.player.wx, 2.6, this.player.wz, `REVIVED BY ${h.name.toUpperCase()}!`, '#66ffaa', true);
          this.log(`${h.name} revived you with ${this.player.hp}/${this.player.maxHp} HP!`, 'heal');
          soundFX.playLevelUp();
          this.onStateDirty?.();
        }
      }
      const rStep = stepPhysicsBody(h.body, this.floor, dt, {
        desiredVx: rvx,
        desiredVz: rvz,
        groundAccel: 36,
        groundFriction: 11,
      });
      h.wx = h.body.x;
      h.wz = h.body.z;
      h.isMoving = rStep.movedDist > 0.003;
      h.strideDist += rStep.movedDist;
      return;
    }

    // Acolyte heals player when below 55% HP
    if (def.supportSpellId === 'cure_wounds' && h.supportCooldown <= 0 && this.player.hp < this.player.maxHp * 0.55) {
      h.supportCooldown = def.supportCooldown ?? 11;
      const heal = rollDice(1, 8, 3).total;
      this.healPlayer(heal, `${h.name}'s Healing Word`);
      soundFX.playSpell('heal');
    }

    // Find nearest aggro enemy (don't steal untouched training dummies)
    let target: EnemyEntity | null = null;
    let bestD = 9.5;
    for (const e of this.enemies) {
      if (e.dead) continue;
      if (e.def.isStationary && e.hp === e.maxHp) continue;
      const d = Math.hypot(e.wx - this.player.wx, e.wz - this.player.wz);
      if (d < bestD) {
        bestD = d;
        target = e;
      }
    }

    const distToPlayer = Math.hypot(h.wx - this.player.wx, h.wz - this.player.wz);
    if (distToPlayer > 12) {
      const tx = isPointWalkable(this.floor, this.player.wx - 1.4, this.player.wz + 1.4, 0.44)
        ? this.player.wx - 1.4
        : this.player.wx;
      const tz = isPointWalkable(this.floor, this.player.wx - 1.4, this.player.wz + 1.4, 0.44)
        ? this.player.wz + 1.4
        : this.player.wz;
      h.wx = tx;
      h.wz = tz;
      h.body.x = tx;
      h.body.z = tz;
      h.body.vx = 0;
      h.body.vz = 0;
      return;
    }

    h.isMoving = false;
    let hDesiredVx = 0;
    let hDesiredVz = 0;
    if (target) {
      const dx = target.wx - h.wx;
      const dz = target.wz - h.wz;
      const d = Math.hypot(dx, dz) || 0.01;
      h.yaw = Math.atan2(dx, dz);
      if (d > def.range - 0.3) {
        hDesiredVx = (dx / d) * 4.9;
        hDesiredVz = (dz / d) * 4.9;
      } else if (h.attackCooldown <= 0) {
        h.attackCooldown = def.attackCooldown;
        if (def.range > 4) {
          this.projectiles.push({
            id: this.nextId++,
            fromPlayer: true,
            wx: h.wx,
            wz: h.wz,
            vx: (dx / d) * 16,
            vz: (dz / d) * 16,
            speed: 16,
            remainingRange: def.range + 2,
            color: def.damageType === 'cold' ? '#66d9ff' : '#ffe680',
            radius: 0.35,
            attackerName: h.name,
            attackBonus: 4 + Math.floor(this.player.level / 2),
            damageDice: def.damageDice,
            damageBonus: def.damageBonus,
            damageType: def.damageType,
            appliesCondition: def.damageType === 'cold' ? 'Slowed' : undefined,
            conditionDuration: 3,
          });
        } else {
          const res = resolveAttackRoll({
            attackerName: h.name,
            attackName: 'Strike',
            attackBonus: 4 + Math.floor(this.player.level / 2),
            damageDice: def.damageDice,
            damageBonus: def.damageBonus,
            damageType: def.damageType,
            target: {
              name: target.name,
              ac: target.ac,
              resistances: target.def.resistances,
              vulnerabilities: target.def.vulnerabilities,
              immunities: target.def.immunities,
            },
          });
          if (res.hit) {
            this.damageEnemy(target, res.totalDamage, res.damageType, res.isCrit, `${res.totalDamage}`);
          }
        }
      }
    } else if (distToPlayer > 2.6) {
      const dx = this.player.wx - h.wx;
      const dz = this.player.wz - h.wz;
      const d = Math.hypot(dx, dz) || 1;
      hDesiredVx = (dx / d) * 5.4;
      hDesiredVz = (dz / d) * 5.4;
      h.yaw = Math.atan2(dx, dz);
    }

    const hStep = stepPhysicsBody(h.body, this.floor, dt, {
      desiredVx: hDesiredVx,
      desiredVz: hDesiredVz,
      groundAccel: 36,
      groundFriction: 11,
    });
    h.wx = h.body.x;
    h.wz = h.body.z;
    h.isMoving = hStep.movedDist > 0.003;
    h.strideDist += hStep.movedDist;
  }

  private resolveHeroCharacterCollisions(): void {
    const p = this.player;
    const impactBoost = p.dashTimer > 0 || !p.body.grounded ? 1.45 : 1.0;

    // 1. Hero vs Hireling (light/medium — nudges aside, stops cleanly if against wall)
    if (this.hireling && this.hireling.downedTimer <= 0) {
      const res = resolveCharacterCollision(p.body, this.hireling.body, this.floor, impactBoost);
      if (res.collided) {
        p.wx = p.body.x;
        p.wz = p.body.z;
        this.hireling.wx = this.hireling.body.x;
        this.hireling.wz = this.hireling.body.z;
      }
    }

    // 2. Hero vs Proving Grounds Instructor Captain Veyra (heavy armored knight -> rebounds hero!)
    if (this.instructorBody) {
      if (
        !this.training.spokeToInstructor &&
        Math.hypot(this.instructorBody.x - p.wx, this.instructorBody.z - p.wz) <= 2.2
      ) {
        this.training.spokeToInstructor = true;
      }
      const res = resolveCharacterCollision(p.body, this.instructorBody, this.floor, impactBoost);
      if (res.collided) {
        p.wx = p.body.x;
        p.wz = p.body.z;
        if (res.heroRebounded) {
          p.dashTimer = 0;
          this.screenShake = Math.max(this.screenShake, 0.16);
          this.emitFloat(p.wx, 2.2, p.wz, 'SOLID ARMOR!', '#ffd780', false, true);
          soundFX.playHit(false);
        }
      }
    }

    // 4. Hero vs Solid Interactive Props (Chests nudge & block; Braziers rebound)
    if (p.body.y < 0.85) {
      for (const prop of this.floor.props) {
        const body = this.propBodies.get(prop.id);
        if (!body) continue;
        const res = resolveCharacterCollision(p.body, body, this.floor, impactBoost);
        if (!res.collided) continue;
        p.wx = p.body.x;
        p.wz = p.body.z;
        if (prop.kind === 'chest') {
          // Dampen chest impulse so heavy oak chests slide just a little instead of flying far
          body.vx *= 0.48;
          body.vz *= 0.48;
          prop.wx = body.x;
          prop.wz = body.z;
          if (res.otherKnocked && impactBoost > 1) {
            soundFX.playHit(false);
          }
        }
        if (res.heroRebounded) {
          p.dashTimer = 0;
          this.screenShake = Math.max(this.screenShake, 0.14);
          soundFX.playHit(false);
        }
      }
    }

    // 5. Companion vs Solid Props (Chests, Braziers), Instructor, Enemies & Urns
    if (this.hireling && this.hireling.downedTimer <= 0) {
      const h = this.hireling;
      for (const prop of this.floor.props) {
        const body = this.propBodies.get(prop.id);
        if (!body) continue;
        const res = resolveCharacterCollision(h.body, body, this.floor, 1.0);
        if (!res.collided) continue;
        h.wx = h.body.x;
        h.wz = h.body.z;
        if (prop.kind === 'chest') {
          body.vx *= 0.45;
          body.vz *= 0.45;
          prop.wx = body.x;
          prop.wz = body.z;
        }
      }
      if (this.instructorBody) {
        const res = resolveCharacterCollision(h.body, this.instructorBody, this.floor, 1.0);
        if (res.collided) {
          h.wx = h.body.x;
          h.wz = h.body.z;
        }
      }
      for (const e of this.enemies) {
        if (e.dead) continue;
        resolveBodySeparation(h.body, e.body, this.floor, 0.45);
        h.wx = h.body.x;
        h.wz = h.body.z;
        e.wx = e.body.x;
        e.wz = e.body.z;
      }
      if (h.isMoving) {
        this.smashNearbyUrns(h.wx, h.wz, 0.82);
      }
    }

    // 3. Hero vs All Living Enemies & Training Dummies
    for (const e of this.enemies) {
      if (e.dead) continue;
      const res = resolveCharacterCollision(p.body, e.body, this.floor, impactBoost);
      if (!res.collided) continue;
      p.wx = p.body.x;
      p.wz = p.body.z;
      e.wx = e.body.x;
      e.wz = e.body.z;

      if (res.heroRebounded) {
        p.dashTimer = 0;
        this.screenShake = Math.max(this.screenShake, 0.2);
        this.emitFloat(p.wx, 2.2, p.wz, 'REBOUND!', '#ffaa55', false, true);
        soundFX.playHit(false);
      } else if (res.otherKnocked) {
        e.hitFlash = 0.1;
        soundFX.playFootstep();
      }
    }
  }

  private updateEnemies(dt: number): void {
    const p = this.player;
    for (const e of this.enemies) {
      if (e.dead) continue;
      e.isMoving = false;
      if (e.hitFlash > 0) e.hitFlash = Math.max(0, e.hitFlash - dt);
      if (e.attackCooldown > 0) e.attackCooldown = Math.max(0, e.attackCooldown - dt);

      // Tick conditions
      for (let i = e.conditions.length - 1; i >= 0; i--) {
        e.conditions[i].remaining -= dt;
        if (e.conditions[i].remaining <= 0) e.conditions.splice(i, 1);
      }

      // Stationary Training Dummies never chase or attack back, only decay knockback momentum
      if (e.def.isStationary) {
        if (Math.hypot(e.body.vx, e.body.vz) > 0.05) {
          stepPhysicsBody(e.body, this.floor, dt, {
            desiredVx: 0,
            desiredVz: 0,
            groundFriction: 9.5,
          });
          e.wx = e.body.x;
          e.wz = e.body.z;
        }
        continue;
      }

      // Pick active target: if hero is downed, enemies attack the standing buddy!
      // Otherwise, if a standing buddy is noticeably closer (e.g. tanking in front), enemies can engage them too.
      const h = this.hireling;
      const buddyUp = h !== null && h.downedTimer <= 0;
      const distPlayer = Math.hypot(p.wx - e.wx, p.wz - e.wz) || 0.01;
      const distBuddy = buddyUp ? Math.hypot(h.wx - e.wx, h.wz - e.wz) || 0.01 : Infinity;
      const targetBuddy = buddyUp && (p.downed || distBuddy + 1.2 < distPlayer);
      const tx = targetBuddy ? h!.wx : p.wx;
      const tz = targetBuddy ? h!.wz : p.wz;
      const dx = tx - e.wx;
      const dz = tz - e.wz;
      const dist = Math.hypot(dx, dz) || 0.01;

      if (!e.aggro && dist < 11.5) e.aggro = true;
      if (!e.aggro) {
        if (Math.hypot(e.body.vx, e.body.vz) > 0.05) {
          stepPhysicsBody(e.body, this.floor, dt, {
            desiredVx: 0,
            desiredVz: 0,
            groundFriction: 8.5,
          });
          e.wx = e.body.x;
          e.wz = e.body.z;
        }
        continue;
      }

      if (this.hasCondition(e.conditions, 'Prone')) {
        if (Math.hypot(e.body.vx, e.body.vz) > 0.05) {
          stepPhysicsBody(e.body, this.floor, dt, {
            desiredVx: 0,
            desiredVz: 0,
            groundFriction: 8.5,
          });
          e.wx = e.body.x;
          e.wz = e.body.z;
        }
        continue;
      }

      // Boss special attacks (Lord Malakor!)
      if (e.def.isBoss) {
        e.bossSpecialCd -= dt;
        if (e.bossSpecialCd <= 0 && dist < 13) {
          e.bossSpecialCd = 6.5;
          this.telegraphs.push({
            id: this.nextId++,
            wx: p.wx,
            wz: p.wz,
            radius: 3.4,
            remaining: 1.35,
            maxDuration: 1.35,
            damageDice: [3, 8],
            damageBonus: 2,
            damageType: 'necrotic',
            saveAbility: 'CON',
            dc: 14,
            casterName: e.name,
            color: '#22ffcc',
          });
          this.log(`${e.name} channels Necrotic Blight! Dodge out of the circle!`, 'danger');
        }
        if (!e.bossSummonedHalf && e.hp < e.maxHp * 0.55) {
          e.bossSummonedHalf = true;
          this.log(`${e.name} raises Skeletal Minions from the ossuary!`, 'danger');
          for (let s = 0; s < 3; s++) {
            const ang = (s / 3) * Math.PI * 2;
            const skDef = MONSTERS.skeleton;
            this.enemies.push({
              id: this.nextId++,
              def: skDef,
              name: 'Risen Skeleton',
              wx: e.wx + Math.cos(ang) * 3.0,
              wz: e.wz + Math.sin(ang) * 3.0,
              yaw: 0,
              hp: skDef.hp,
              maxHp: skDef.hp,
              ac: skDef.ac,
              isElite: false,
              conditions: [],
              attackCooldown: 0.8,
              windupTimer: 0,
              windupMax: 0,
              hitFlash: 0,
              knockVx: 0,
              knockVz: 0,
              body: createPhysicsBody(e.wx + Math.cos(ang) * 3.0, e.wz + Math.sin(ang) * 3.0, skDef.size * 0.72, 1.0),
              aggro: true,
              bossSpecialCd: 0,
              bossSummonedHalf: false,
              isMoving: false,
              strideDist: 0,
              dead: false,
            });
          }
        }
      }

      // Frightened monsters flee smoothly from hero!
      if (this.hasCondition(e.conditions, 'Frightened')) {
        const spd = e.def.speed * 0.85;
        const res = stepPhysicsBody(e.body, this.floor, dt, {
          desiredVx: -(dx / dist) * spd,
          desiredVz: -(dz / dist) * spd,
          groundAccel: 22,
          groundFriction: 9,
        });
        e.wx = e.body.x;
        e.wz = e.body.z;
        e.isMoving = res.movedDist > 0.004;
        e.strideDist += res.movedDist;
        e.yaw = Math.atan2(-dx, -dz);
        continue;
      }

      e.yaw = Math.atan2(dx, dz);

      // Telegraphed attack wind-up (smoothly decelerate to a stop while swinging)
      if (e.windupTimer > 0) {
        stepPhysicsBody(e.body, this.floor, dt, {
          desiredVx: 0,
          desiredVz: 0,
          groundFriction: 12,
        });
        e.wx = e.body.x;
        e.wz = e.body.z;
        e.windupTimer -= dt;
        if (e.windupTimer <= 0) {
          this.resolveEnemyAttack(e, dx, dz, dist, targetBuddy);
        }
        continue;
      }

      if (dist <= e.def.attackRange) {
        stepPhysicsBody(e.body, this.floor, dt, {
          desiredVx: 0,
          desiredVz: 0,
          groundFriction: 12,
        });
        e.wx = e.body.x;
        e.wz = e.body.z;
        if (e.attackCooldown <= 0) {
          e.windupMax = e.def.isBoss ? 0.45 : 0.3;
          e.windupTimer = e.windupMax;
          e.attackCooldown = e.def.attackCooldown * (e.eliteAffix === 'Hasted' ? 0.72 : 1.0);
        }
      } else {
        let spd = e.def.speed;
        if (e.eliteAffix === 'Hasted') spd *= 1.3;
        if (this.hasCondition(e.conditions, 'Slowed')) spd *= 0.55;
        const res = stepPhysicsBody(e.body, this.floor, dt, {
          desiredVx: (dx / dist) * spd,
          desiredVz: (dz / dist) * spd,
          groundAccel: 22,
          groundFriction: 9,
        });
        e.wx = e.body.x;
        e.wz = e.body.z;
        e.isMoving = res.movedDist > 0.004;
        e.strideDist += res.movedDist;
      }
    }

    // Soft elastic separation between living monsters so packs don't stack on one pixel
    for (let i = 0; i < this.enemies.length; i++) {
      const a = this.enemies[i];
      if (a.dead || a.def.isStationary) continue;
      for (let j = i + 1; j < this.enemies.length; j++) {
        const b = this.enemies[j];
        if (b.dead || b.def.isStationary) continue;
        resolveBodySeparation(a.body, b.body, this.floor, 0.35);
        a.wx = a.body.x;
        a.wz = a.body.z;
        b.wx = b.body.x;
        b.wz = b.body.z;
      }
    }
  }

  private resolveEnemyAttack(
    e: EnemyEntity,
    dx: number,
    dz: number,
    dist: number,
    targetBuddy = false
  ): void {
    if (e.def.isRanged) {
      this.projectiles.push({
        id: this.nextId++,
        fromPlayer: false,
        wx: e.wx + (dx / dist) * 0.7,
        wz: e.wz + (dz / dist) * 0.7,
        vx: (dx / dist) * 13.5,
        vz: (dz / dist) * 13.5,
        speed: 13.5,
        remainingRange: e.def.attackRange + 3,
        color: '#ffaa44',
        radius: 0.35,
        attackerName: e.name,
        attackBonus: e.def.attackBonus,
        damageDice: e.def.damageDice,
        damageBonus: e.def.damageBonus,
        damageType: e.def.damageType,
      });
      return;
    }

    if (dist > e.def.attackRange + 0.85) return; // Target dodged out of reach!

    const hasDisadv =
      this.hasCondition(e.conditions, 'Sapped') || this.hasCondition(e.conditions, 'Poisoned');
    const h = this.hireling;
    const hitBuddy = targetBuddy && h !== null && h.downedTimer <= 0;
    const outcome = resolveAttackRoll({
      attackerName: e.name,
      attackName: 'Attack',
      attackBonus: e.def.attackBonus,
      damageDice: e.def.damageDice,
      damageBonus: e.def.damageBonus,
      damageType: e.def.damageType,
      advantageState: hasDisadv ? 'disadvantage' : 'normal',
      target: {
        name: hitBuddy ? h!.name : this.player.name,
        ac: hitBuddy ? h!.ac : this.getPlayerAC(),
      },
    });

    if (hasDisadv) {
      e.conditions = e.conditions.filter((c) => c.type !== 'Sapped');
    }

    if (outcome.hit) {
      this.log(outcome.logText, 'danger');
      if (hitBuddy) {
        this.damageHireling(outcome.totalDamage, e.name);
      } else {
        this.damagePlayer(outcome.totalDamage, outcome.damageType, e.name);
      }
      if (e.eliteAffix === 'Vampiric') {
        e.hp = Math.min(e.maxHp, e.hp + Math.ceil(outcome.totalDamage * 0.5));
      }
      if (e.def.onHitCondition) {
        const saveMod = abilityMod(this.getEffectiveStats()[e.def.onHitCondition.saveAbility]);
        if (rollD20(saveMod).total < e.def.onHitCondition.dc) {
          this.addCondition(
            this.player.conditions,
            e.def.onHitCondition.type,
            e.def.onHitCondition.duration
          );
        }
      }
    } else {
      this.emitFloat(this.player.wx, 2.1, this.player.wz, 'BLOCKED', '#88bbff', false, true);
    }
  }

  private updateProjectiles(dt: number): void {
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const pr = this.projectiles[i];

      // Homing for Magic Missile
      if (pr.targetEnemyId) {
        const t = this.enemies.find((e) => e.id === pr.targetEnemyId && !e.dead);
        if (t) {
          const dx = t.wx - pr.wx;
          const dz = t.wz - pr.wz;
          const d = Math.hypot(dx, dz) || 1;
          pr.vx = (dx / d) * pr.speed;
          pr.vz = (dz / d) * pr.speed;
        }
      }

      const step = pr.speed * dt;
      pr.wx += pr.vx * dt;
      pr.wz += pr.vz * dt;
      pr.remainingRange -= step;

      if (pr.remainingRange <= 0 || !isPointWalkable(this.floor, pr.wx, pr.wz, 0.2)) {
        this.projectiles.splice(i, 1);
        continue;
      }

      if (pr.fromPlayer) {
        this.smashNearbyUrns(pr.wx, pr.wz, 0.9);
        let hit = false;
        for (const e of this.enemies) {
          if (e.dead) continue;
          if (Math.hypot(e.wx - pr.wx, e.wz - pr.wz) <= e.def.size + pr.radius) {
            if (pr.autoHit) {
              const dmg = rollDice(pr.damageDice[0], pr.damageDice[1], pr.damageBonus).total;
              this.log(`${pr.attackerName} Magic Missile hits ${e.name} → ${dmg} force`, 'spell');
              this.damageEnemy(e, dmg, pr.damageType, false, `${dmg}`);
            } else {
              const outcome = resolveAttackRoll({
                attackerName: pr.attackerName,
                attackName: pr.skillId ? SKILLS[pr.skillId]?.name ?? 'Shot' : 'Bolt',
                attackBonus: pr.attackBonus,
                damageDice: pr.damageDice,
                damageBonus: pr.damageBonus,
                damageType: pr.damageType,
                target: {
                  name: e.name,
                  ac: e.ac,
                  resistances: e.def.resistances,
                  vulnerabilities: e.def.vulnerabilities,
                  immunities: e.def.immunities,
                },
              });
              this.log(outcome.logText, outcome.isCrit ? 'crit' : outcome.hit ? 'spell' : 'miss');
              if (outcome.hit) {
                this.damageEnemy(
                  e,
                  outcome.totalDamage,
                  outcome.damageType,
                  outcome.isCrit,
                  outcome.isCrit ? `CRIT ${outcome.totalDamage}!` : `${outcome.totalDamage}`
                );
                if (pr.appliesCondition && pr.conditionDuration && !e.dead) {
                  this.addCondition(e.conditions, pr.appliesCondition, pr.conditionDuration);
                }
              } else {
                this.emitFloat(e.wx, e.def.height + 0.3, e.wz, 'MISS', '#9aa5b1', false, true);
              }
            }
            hit = true;
            break;
          }
        }
        if (hit) this.projectiles.splice(i, 1);
      } else {
        // Enemy projectile vs Player
        if (Math.hypot(this.player.wx - pr.wx, this.player.wz - pr.wz) <= 0.75 + pr.radius) {
          const res = resolveAttackRoll({
            attackerName: pr.attackerName,
            attackName: 'Arrow',
            attackBonus: pr.attackBonus,
            damageDice: pr.damageDice,
            damageBonus: pr.damageBonus,
            damageType: pr.damageType,
            target: { name: this.player.name, ac: this.getPlayerAC() },
          });
          if (res.hit) {
            this.log(res.logText, 'danger');
            this.damagePlayer(res.totalDamage, res.damageType, pr.attackerName);
          } else {
            this.emitFloat(this.player.wx, 2.1, this.player.wz, 'DODGED', '#88bbff', false, true);
          }
          this.projectiles.splice(i, 1);
        }
      }
    }
  }

  private updateTelegraphs(dt: number): void {
    for (let i = this.telegraphs.length - 1; i >= 0; i--) {
      const t = this.telegraphs[i];
      t.remaining -= dt;
      if (t.remaining <= 0) {
        this.spawnVfx({ kind: 'boss_nova', wx: t.wx, wz: t.wz, radius: t.radius, color: t.color, duration: 0.55 });
        soundFX.playSpell('fire');
        if (Math.hypot(this.player.wx - t.wx, this.player.wz - t.wz) <= t.radius + 0.5) {
          const saveMod = abilityMod(this.getEffectiveStats()[t.saveAbility]);
          const res = resolveSaveEffect({
            casterName: t.casterName,
            effectName: 'Necrotic Blight',
            saveAbility: t.saveAbility,
            saveMod,
            dc: t.dc,
            damageDice: t.damageDice,
            damageBonus: t.damageBonus,
            damageType: t.damageType,
            halfOnSave: true,
            target: { name: this.player.name, ac: this.getPlayerAC() },
          });
          this.log(res.logText, 'danger');
          this.damagePlayer(res.damage, res.damageType, t.casterName);
        }
        this.telegraphs.splice(i, 1);
      }
    }
  }

  private spawnVfx(v: Omit<VfxEvent, 'id' | 'age'>): void {
    this.vfx.push({ ...v, id: this.nextId++, age: 0 });
  }

  private emitFloat(
    wx: number,
    wy: number,
    wz: number,
    text: string,
    color: string,
    isCrit = false,
    isSmall = false
  ): void {
    this.onFloatingText?.({ id: this.nextId++, wx, wy, wz, text, color, isCrit, isSmall });
  }

  public log(text: string, category: CombatLogEntry['category']): void {
    const mins = Math.floor(this.elapsed / 60)
      .toString()
      .padStart(2, '0');
    const secs = Math.floor(this.elapsed % 60)
      .toString()
      .padStart(2, '0');
    this.combatLog.push({
      id: this.logId++,
      timestamp: `${mins}:${secs}`,
      text,
      category,
    });
    if (this.combatLog.length > 80) {
      this.combatLog.shift();
    }
  }
}
