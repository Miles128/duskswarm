/** 伤害与暴击结算（纯函数） */
import type { Rng } from "./rng";

export interface CritMods {
  critChance: number;
  critDmgMul: number;
}

export interface DamageRoll {
  amount: number;
  crit: boolean;
}

export function rollDamage(
  base: number,
  mods: CritMods,
  rng: Rng,
  critBonus = 0,
  forceCrit = false,
): DamageRoll {
  const chance = Math.max(0, Math.min(1, mods.critChance + critBonus));
  const crit = forceCrit || rng.next() < chance;
  return { amount: base * (crit ? mods.critDmgMul : 1), crit };
}
