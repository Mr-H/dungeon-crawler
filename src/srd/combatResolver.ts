import { formatMod, rollD20, rollDice } from './dice';
import { Ability, D20Roll, DamageType, WeaponMastery } from './types';

export interface DefenseProfile {
  name: string;
  ac: number;
  resistances?: DamageType[];
  vulnerabilities?: DamageType[];
  immunities?: DamageType[];
}

export interface AttackOutcome {
  hit: boolean;
  isCrit: boolean;
  isFumble: boolean;
  isGraze: boolean;
  d20: D20Roll;
  damage: number;
  damageType: DamageType;
  bonusDamage: number;
  bonusDamageType?: DamageType;
  totalDamage: number;
  masteryTriggered?: WeaponMastery;
  logText: string;
  tag?: 'IMMUNE' | 'RESIST' | 'VULN';
}

export function applyDamageModifiers(
  raw: number,
  type: DamageType,
  defense: DefenseProfile
): { final: number; tag?: 'IMMUNE' | 'RESIST' | 'VULN' } {
  if (defense.immunities?.includes(type)) {
    return { final: 0, tag: 'IMMUNE' };
  }
  if (defense.vulnerabilities?.includes(type)) {
    return { final: raw * 2, tag: 'VULN' };
  }
  if (defense.resistances?.includes(type)) {
    return { final: Math.max(1, Math.floor(raw / 2)), tag: 'RESIST' };
  }
  return { final: raw };
}

export function resolveAttackRoll(params: {
  attackerName: string;
  attackName: string;
  attackBonus: number;
  damageDice: [number, number];
  damageBonus: number;
  damageType: DamageType;
  bonusDamageDice?: [number, number];
  bonusDamageType?: DamageType;
  extraDiceCount?: number; // e.g., Rogue Sneak Attack d6s
  extraDiceSides?: number;
  mastery?: WeaponMastery;
  grazeMod?: number;
  advantageState?: 'normal' | 'advantage' | 'disadvantage';
  critThreshold?: number;
  target: DefenseProfile;
}): AttackOutcome {
  const d20 = rollD20(
    params.attackBonus,
    params.advantageState ?? 'normal',
    params.critThreshold ?? 20
  );

  const hit = d20.isCrit || (!d20.isFumble && d20.total >= params.target.ac);
  const advTag =
    d20.advantageState === 'advantage'
      ? ' [ADV]'
      : d20.advantageState === 'disadvantage'
        ? ' [DIS]'
        : '';

  if (!hit) {
    // SRD 5.2 Graze Mastery: still deals ability modifier damage on a miss!
    if (params.mastery === 'Graze' && (params.grazeMod ?? 0) > 0) {
      const grazeRaw = Math.max(1, params.grazeMod!);
      const modRes = applyDamageModifiers(grazeRaw, params.damageType, params.target);
      return {
        hit: false,
        isCrit: false,
        isFumble: d20.isFumble,
        isGraze: true,
        d20,
        damage: modRes.final,
        damageType: params.damageType,
        bonusDamage: 0,
        totalDamage: modRes.final,
        masteryTriggered: 'Graze',
        tag: modRes.tag,
        logText: `${params.attackerName} ${params.attackName} vs ${params.target.name} (AC ${params.target.ac}): d20(${d20.natural})${formatMod(params.attackBonus)}=${d20.total}${advTag} MISS → GRAZE ${modRes.final} ${params.damageType}`,
      };
    }

    return {
      hit: false,
      isCrit: false,
      isFumble: d20.isFumble,
      isGraze: false,
      d20,
      damage: 0,
      damageType: params.damageType,
      bonusDamage: 0,
      totalDamage: 0,
      logText: `${params.attackerName} ${params.attackName} vs ${params.target.name} (AC ${params.target.ac}): d20(${d20.natural})${formatMod(params.attackBonus)}=${d20.total}${advTag} MISS`,
    };
  }

  const baseRoll = rollDice(
    params.damageDice[0],
    params.damageDice[1],
    params.damageBonus,
    d20.isCrit
  );
  let primaryRaw = baseRoll.total;
  let sneakText = '';

  if (params.extraDiceCount && params.extraDiceSides) {
    const sneakRoll = rollDice(params.extraDiceCount, params.extraDiceSides, 0, d20.isCrit);
    primaryRaw += sneakRoll.total;
    sneakText = ` +${sneakRoll.total} Sneak`;
  }

  const primaryMod = applyDamageModifiers(primaryRaw, params.damageType, params.target);

  let bonusFinal = 0;
  let bonusText = '';
  if (params.bonusDamageDice && params.bonusDamageType) {
    const bRoll = rollDice(
      params.bonusDamageDice[0],
      params.bonusDamageDice[1],
      0,
      d20.isCrit
    );
    const bMod = applyDamageModifiers(bRoll.total, params.bonusDamageType, params.target);
    bonusFinal = bMod.final;
    bonusText = ` +${bonusFinal} ${params.bonusDamageType}`;
  }

  const totalDamage = primaryMod.final + bonusFinal;
  const critPrefix = d20.isCrit ? 'CRIT! ' : '';
  const tagText = primaryMod.tag ? ` [${primaryMod.tag}]` : '';
  const masteryText = params.mastery ? ` [${params.mastery}]` : '';

  return {
    hit: true,
    isCrit: d20.isCrit,
    isFumble: false,
    isGraze: false,
    d20,
    damage: primaryMod.final,
    damageType: params.damageType,
    bonusDamage: bonusFinal,
    bonusDamageType: params.bonusDamageType,
    totalDamage,
    masteryTriggered: params.mastery,
    tag: primaryMod.tag,
    logText: `${critPrefix}${params.attackerName} ${params.attackName} vs ${params.target.name} (AC ${params.target.ac}): d20(${d20.natural})${formatMod(params.attackBonus)}=${d20.total}${advTag} → ${primaryMod.final} ${params.damageType}${sneakText}${bonusText}${tagText}${masteryText}`,
  };
}

export interface SaveOutcome {
  saved: boolean;
  d20: D20Roll;
  dc: number;
  damage: number;
  damageType: DamageType;
  tag?: 'IMMUNE' | 'RESIST' | 'VULN';
  logText: string;
}

export function resolveSaveEffect(params: {
  casterName: string;
  effectName: string;
  saveAbility: Ability;
  saveMod: number;
  dc: number;
  damageDice: [number, number];
  damageBonus?: number;
  damageType: DamageType;
  halfOnSave: boolean;
  target: DefenseProfile;
}): SaveOutcome {
  const d20 = rollD20(params.saveMod, 'normal');
  const saved = d20.total >= params.dc;

  const rolled = rollDice(params.damageDice[0], params.damageDice[1], params.damageBonus ?? 0, false);
  let raw = rolled.total;
  if (saved) {
    raw = params.halfOnSave ? Math.floor(raw / 2) : 0;
  }

  const modRes = raw > 0 ? applyDamageModifiers(raw, params.damageType, params.target) : { final: 0 };
  const resultLabel = saved ? 'SAVED' : 'FAILED';
  const tagText = modRes.tag ? ` [${modRes.tag}]` : '';

  return {
    saved,
    d20,
    dc: params.dc,
    damage: modRes.final,
    damageType: params.damageType,
    tag: modRes.tag,
    logText: `${params.target.name} ${params.saveAbility} Save vs ${params.effectName} (DC ${params.dc}): d20(${d20.natural})${formatMod(params.saveMod)}=${d20.total} ${resultLabel} → ${modRes.final} ${params.damageType}${tagText}`,
  };
}
