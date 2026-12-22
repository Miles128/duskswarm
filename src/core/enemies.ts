import enemiesJson from "../data/enemies.json";

export type EnemyKindId = "slime" | "runner" | "brute";

export interface EnemyDef {
  id: EnemyKindId;
  name: string;
  hp: number;
  /** 世界单位 / 秒（1 单位 = 1 格） */
  speed: number;
  radius: number;
  damage: number;
  xp: number;
  size: "small" | "large";
  color: string;
  colorDark: string;
}

const ENEMY_IDS: readonly EnemyKindId[] = ["slime", "runner", "brute"];

export const ENEMIES: readonly EnemyDef[] = (
  enemiesJson as unknown as EnemyDef[]
).filter((e) => {
  if (!ENEMY_IDS.includes(e.id))
    throw new Error(`未知敌人 id: ${String(e.id)}`);
  if (!(e.hp > 0) || !(e.speed > 0) || !(e.radius > 0))
    throw new Error(`敌人 ${e.id}: 数值非法`);
  return true;
});

const BY_ID = new Map<EnemyKindId, EnemyDef>(ENEMIES.map((e) => [e.id, e]));

export function getEnemy(id: EnemyKindId): EnemyDef {
  const def = BY_ID.get(id);
  if (!def) throw new Error(`未找到敌人：${id}`);
  return def;
}
