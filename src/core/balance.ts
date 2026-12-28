/**
 * 全局玩法与对象池数值入口：数值本体保存在 src/data/balance.json，
 * 各模块通过命名常量转发引用，既集中调参又保持既有导出兼容。
 */
import balanceData from "../data/balance.json";

function deepFreeze<T>(value: T): T {
  if (value && typeof value === "object") {
    for (const v of Object.values(value)) deepFreeze(v);
    Object.freeze(value);
  }
  return value;
}

function assertFiniteNumbers(value: unknown, path = "balance"): void {
  if (typeof value === "number") {
    if (!Number.isFinite(value)) {
      throw new Error(`数值配置 ${path} 不是有限数：${String(value)}`);
    }
    return;
  }
  if (value && typeof value === "object") {
    for (const [k, v] of Object.entries(value)) {
      assertFiniteNumbers(v, `${path}.${k}`);
    }
    return;
  }
  throw new Error(`数值配置 ${path} 含非数值字段：${typeof value}`);
}

assertFiniteNumbers(balanceData);

export const BALANCE = deepFreeze(balanceData);
