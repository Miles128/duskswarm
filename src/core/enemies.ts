import enemiesJson from "../data/enemies.json";

export type EnemyKindId =
  | "slime"
  | "runner"
  | "brute"
  | "spitter"
  | "charger"
  | "bulwark"
  | "bomber"
  | "weaver"
  | "frostcaster"
  | "medic"
  | "necro"
  | "nightwing"
  | "gargoyle"
  | "hurler"
  | "butcher"
  | "archer";
export type EnemyRole =
  | "chaser"
  | "spitter"
  | "charger"
  | "bulwark"
  | "bomber"
  | "weaver"
  | "frostcaster"
  | "medic"
  | "necro"
  | "nightwing"
  | "gargoyle"
  | "hurler"
  | "butcher"
  | "archer";

export interface EnemyAbilitySpec {
  cooldown?: number;
  windup?: number;
  recover?: number;
  triggerRange?: number;
  attackRange?: number;
  minKeepDist?: number;
  maxKeepDist?: number;
  effectRadius?: number;
  duration?: number;
  damageMul?: number;
  childDamageMul?: number;
  deathDamageMul?: number;
  deathEnemyDamagePct?: number;
  deathEnemyDamageCapMul?: number;
  count?: number;
  angleDeg?: number;
  frontReduction?: number;
  knockback?: number;
  slowPct?: number;
  slowDuration?: number;
  healPct?: number;
  eliteHealMul?: number;
  targetLockDuration?: number;
  projSpeed?: number;
  projLife?: number;
  childProjSpeed?: number;
  childProjLife?: number;
  summonHpMul?: number;
  summonDamageMul?: number;
  perCasterCap?: number;
  globalCap?: number;
  orbitRadius?: number;
  diveSpeedMul?: number;
  diveTime?: number;
  minTriggerRange?: number;
  petrifyDamageTakenMul?: number;
  landTime?: number;
  tickInterval?: number;
  tickDamageMul?: number;
  pullDistance?: number;
}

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
  /** 行为模板（省略默认 chaser 直线追踪） */
  role?: EnemyRole;
  ability?: EnemyAbilitySpec;
}

const ENEMY_IDS: readonly EnemyKindId[] = [
  "slime",
  "runner",
  "brute",
  "spitter",
  "charger",
  "bulwark",
  "bomber",
  "weaver",
  "frostcaster",
  "medic",
  "necro",
  "nightwing",
  "gargoyle",
  "hurler",
  "butcher",
  "archer",
];
const ENEMY_ROLES: readonly EnemyRole[] = [
  "chaser",
  "spitter",
  "charger",
  "bulwark",
  "bomber",
  "weaver",
  "frostcaster",
  "medic",
  "necro",
  "nightwing",
  "gargoyle",
  "hurler",
  "butcher",
  "archer",
];

const REQUIRED_ABILITY_KEYS: Partial<
  Record<EnemyRole, readonly (keyof EnemyAbilitySpec)[]>
> = {
  bulwark: [
    "cooldown",
    "windup",
    "recover",
    "triggerRange",
    "angleDeg",
    "damageMul",
    "knockback",
    "frontReduction",
  ],
  bomber: [
    "triggerRange",
    "windup",
    "effectRadius",
    "damageMul",
    "deathDamageMul",
    "deathEnemyDamagePct",
    "deathEnemyDamageCapMul",
  ],
  weaver: [
    "cooldown",
    "windup",
    "minKeepDist",
    "maxKeepDist",
    "attackRange",
    "effectRadius",
    "duration",
    "slowPct",
    "slowDuration",
  ],
  frostcaster: [
    "cooldown",
    "minKeepDist",
    "maxKeepDist",
    "attackRange",
    "damageMul",
    "childDamageMul",
    "count",
    "projSpeed",
    "projLife",
    "childProjSpeed",
    "childProjLife",
    "slowPct",
    "slowDuration",
  ],
  medic: [
    "cooldown",
    "windup",
    "minKeepDist",
    "maxKeepDist",
    "effectRadius",
    "healPct",
    "eliteHealMul",
    "count",
    "targetLockDuration",
  ],
  necro: [
    "cooldown",
    "windup",
    "minKeepDist",
    "maxKeepDist",
    "attackRange",
    "effectRadius",
    "count",
    "summonHpMul",
    "summonDamageMul",
    "perCasterCap",
    "globalCap",
  ],
  nightwing: [
    "cooldown",
    "windup",
    "recover",
    "triggerRange",
    "orbitRadius",
    "diveSpeedMul",
    "diveTime",
  ],
  gargoyle: [
    "cooldown",
    "windup",
    "recover",
    "minTriggerRange",
    "triggerRange",
    "diveSpeedMul",
    "diveTime",
    "petrifyDamageTakenMul",
  ],
  hurler: [
    "cooldown",
    "windup",
    "recover",
    "minKeepDist",
    "maxKeepDist",
    "attackRange",
    "effectRadius",
    "landTime",
    "duration",
    "damageMul",
    "tickInterval",
    "tickDamageMul",
    "slowPct",
    "slowDuration",
  ],
  butcher: [
    "cooldown",
    "windup",
    "recover",
    "minKeepDist",
    "attackRange",
    "damageMul",
    "pullDistance",
    "projSpeed",
    "projLife",
  ],
  archer: [
    "cooldown",
    "windup",
    "recover",
    "minKeepDist",
    "maxKeepDist",
    "attackRange",
    "damageMul",
    "projSpeed",
    "projLife",
  ],
};

const RATIO_KEYS: readonly (keyof EnemyAbilitySpec)[] = [
  "frontReduction",
  "slowPct",
  "healPct",
  "summonHpMul",
  "summonDamageMul",
  "deathEnemyDamagePct",
];
const INT_KEYS: readonly (keyof EnemyAbilitySpec)[] = [
  "count",
  "perCasterCap",
  "globalCap",
];

export function parseEnemyDef(raw: unknown): EnemyDef {
  if (!raw || typeof raw !== "object") throw new Error("敌人数据非法");
  const e = raw as Record<string, unknown>;
  if (typeof e.id !== "string" || !ENEMY_IDS.includes(e.id as EnemyKindId)) {
    throw new Error(`未知敌人 id: ${String(e.id)}`);
  }
  if (
    !(Number(e.hp) > 0) ||
    !(Number(e.speed) > 0) ||
    !(Number(e.radius) > 0) ||
    !(Number(e.damage) >= 0) ||
    !(Number(e.xp) > 0)
  ) {
    throw new Error(`敌人 ${String(e.id)}: 数值非法`);
  }
  if (e.size !== "small" && e.size !== "large") {
    throw new Error(`敌人 ${String(e.id)}: size 非法`);
  }
  if (e.role !== undefined) {
    if (
      typeof e.role !== "string" ||
      !ENEMY_ROLES.includes(e.role as EnemyRole)
    ) {
      throw new Error(`敌人 ${e.id}: 未知行为模板 ${String(e.role)}`);
    }
  }
  if (e.ability !== undefined) {
    if (!e.ability || typeof e.ability !== "object") {
      throw new Error(`敌人 ${e.id}: ability 非法`);
    }
    const a = e.ability as Record<string, unknown>;
    for (const [k, v] of Object.entries(a)) {
      if (typeof v !== "number" || !Number.isFinite(v) || v <= 0) {
        throw new Error(`敌人 ${e.id}: ability.${k} 必须为正数`);
      }
    }
    for (const k of RATIO_KEYS) {
      const v = a[k];
      if (typeof v === "number" && (v <= 0 || v >= 1)) {
        throw new Error(`敌人 ${e.id}: ability.${k} 比例参数越界`);
      }
    }
    for (const k of INT_KEYS) {
      const v = a[k];
      if (v !== undefined && !Number.isInteger(v)) {
        throw new Error(`敌人 ${e.id}: ability.${k} 必须为正整数`);
      }
    }
    const role = (e.role as EnemyRole | undefined) ?? "chaser";
    const required = REQUIRED_ABILITY_KEYS[role];
    if (required) {
      for (const k of required) {
        if (typeof a[k] !== "number") {
          throw new Error(`敌人 ${e.id}: 缺少必需技能参数 ability.${k}`);
        }
      }
    }
  }
  return e as unknown as EnemyDef;
}

export const ENEMIES: readonly EnemyDef[] = (
  enemiesJson as unknown as EnemyDef[]
).map(parseEnemyDef);

const BY_ID = new Map<EnemyKindId, EnemyDef>(ENEMIES.map((e) => [e.id, e]));

export function getEnemy(id: EnemyKindId): EnemyDef {
  const def = BY_ID.get(id);
  if (!def) throw new Error(`未找到敌人：${id}`);
  return def;
}
