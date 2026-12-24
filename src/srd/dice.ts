import { AbilityScores, D20Roll } from './types';

export function abilityMod(score: number): number {
  return Math.floor((score - 10) / 2);
}

export function proficiencyBonus(level: number): number {
  return Math.floor((Math.max(1, level) - 1) / 4) + 2;
}

export function rollDie(sides: number): number {
  return Math.floor(Math.random() * sides) + 1;
}

export function rollD20(
  modifier: number,
  advantageState: 'normal' | 'advantage' | 'disadvantage' = 'normal',
  critThreshold = 20
): D20Roll {
  const r1 = rollDie(20);
  let natural = r1;
  const rolls = [r1];

  if (advantageState !== 'normal') {
    const r2 = rollDie(20);
    rolls.push(r2);
    natural = advantageState === 'advantage' ? Math.max(r1, r2) : Math.min(r1, r2);
  }

  return {
    natural,
    rolls,
    advantageState,
    modifier,
    total: natural + modifier,
    isCrit: natural >= critThreshold,
    isFumble: natural === 1,
  };
}

export function rollDice(
  count: number,
  sides: number,
  flatBonus = 0,
  isCrit = false
): { total: number; diceRolls: number[] } {
  const actualCount = isCrit ? count * 2 : count;
  const diceRolls: number[] = [];
  let sum = 0;
  for (let i = 0; i < actualCount; i++) {
    const v = rollDie(sides);
    diceRolls.push(v);
    sum += v;
  }
  return {
    total: Math.max(1, sum + flatBonus),
    diceRolls,
  };
}

export function xpForNextLevel(level: number): number {
  const table = [0, 300, 900, 2700, 6500, 14000, 23000, 34000, 48000, 64000, 85000];
  return table[Math.min(level, table.length - 1)] ?? level * 15000;
}

export function getMaxSpellSlots(classId: string, level: number): [number, number, number] {
  // Full casters (Wizard, Cleric) SRD 5.2 spell slots for levels 1-3
  if (classId === 'wizard' || classId === 'cleric') {
    const table: [number, number, number][] = [
      [2, 0, 0], // L1
      [3, 0, 0], // L2
      [4, 2, 0], // L3
      [4, 3, 0], // L4
      [4, 3, 2], // L5
      [4, 3, 3], // L6
      [4, 3, 3], // L7+
    ];
    return table[Math.min(level - 1, table.length - 1)];
  }
  return [0, 0, 0];
}

export function formatMod(mod: number): string {
  return mod >= 0 ? `+${mod}` : `${mod}`;
}

export function cloneStats(stats: AbilityScores): AbilityScores {
  return { ...stats };
}
