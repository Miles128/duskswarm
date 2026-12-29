import { describe, expect, it } from "vitest";
import {
  findSweptBulletTargetIndex,
  beamFanHit,
  crossFanHit,
  beamAngleAt,
  callStrikeDelay,
  callStrikeOffset,
  groundTextureScale,
  hasRecordedHit,
  orbitBladeAngle,
  pointInBand,
  pointInCross,
  recordBulletHit,
  backSwingDir,
  pointInCone,
  pickDensestBeamAngle,
  projectileFanAngle,
  rotateAngleToward,
} from "./skillPatterns";

describe("直线光束与十字斩几何", () => {
  it("点在线段带宽内判定准确，端点帽与带宽外点不命中", () => {
    expect(pointInBand(5, 0, 0, 0, 10, 0, 0.8, 0.2)).toBe(true);
    expect(pointInBand(5, 0.9, 0, 0, 10, 0, 0.8, 0.2)).toBe(true);
    expect(pointInBand(5, 1.05, 0, 0, 10, 0, 0.8, 0.2)).toBe(false);
    expect(pointInBand(-0.8, 0, 0, 0, 10, 0, 0.8, 0.2)).toBe(true);
    expect(pointInBand(10.9, 0, 0, 0, 10, 0, 0.8, 0.2)).toBe(true);
    expect(pointInBand(11.05, 0, 0, 0, 10, 0, 0.8, 0.2)).toBe(false);
  });

  it("斜向光束垂直距离正确", () => {
    const d = Math.SQRT1_2;
    expect(pointInBand(5 * d, 5 * d + 0.4, 0, 0, 10 * d, 10 * d, 0.5, 0)).toBe(
      true,
    );
    expect(
      pointInBand(5 * d + 0.6, 5 * d - 0.6, 0, 0, 10 * d, 10 * d, 0.5, 0),
    ).toBe(false);
  });

  it("十字斩覆盖两条正交臂且不命中对角空隙", () => {
    const cx = 10;
    const cy = -5;
    const angle = 0.3;
    expect(pointInCross(cx + 3, cy + 0.9, cx, cy, angle, 4, 0.5, 0)).toBe(true);
    expect(pointInCross(cx - 2, cy - 2, cx, cy, angle, 4, 0.5, 0)).toBe(false);
    const ux = Math.cos(angle);
    const uy = Math.sin(angle);
    expect(
      pointInCross(
        cx + ux * 3.5 - uy * 0.2,
        cy + uy * 3.5 + ux * 0.2,
        cx,
        cy,
        angle,
        4,
        0.4,
        0,
      ),
    ).toBe(true);
  });

  it("多重光束与多重十字以并集判定，不让中心重叠目标被同一击重复结算", () => {
    expect(beamFanHit(4, 0.05, 0, 0, 0, 2, 0.1, 10, 0.4, 0)).toBe(true);
    expect(crossFanHit(0.05, 0.05, 0, 0, 0, 2, Math.PI / 4, 4, 0.5, 0)).toBe(
      true,
    );
    expect(crossFanHit(0.6, 0.6, 0, 0, 0, 1, 0, 4, 0.2, 0)).toBe(false);
  });

  it("多光束角度对称分布，十字多形态绕中心旋转", () => {
    expect(beamAngleAt(1, 1, 0.8, 0)).toBeCloseTo(1, 8);
    expect(beamAngleAt(0, 3, 0.6, 0)).toBeCloseTo(-0.3, 8);
    expect(beamAngleAt(0, 3, 0.6, 2)).toBeCloseTo(0.3, 8);
    expect(beamAngleAt(0.2, 2, Math.PI / 4, 1)).toBeCloseTo(
      0.2 + Math.PI / 8,
      8,
    );
  });

  it("偶数发投射物扇面内侧两发贴近瞄准线，外侧仍展开到 ±半扇角", () => {
    const spread = (44 * Math.PI) / 180;
    const angles = [0, 1, 2, 3].map((i) => projectileFanAngle(0, spread, 4, i));
    expect(angles[0]).toBeCloseTo(-spread / 2, 8);
    expect(angles[1]).toBeCloseTo(-angles[2]!, 8);
    expect(Math.abs(angles[1]!)).toBeLessThan(0.05);
    expect(angles[3]).toBeCloseTo(spread / 2, 8);
    // 距离 11 格、半径 0.34 的目标可被内侧两发直击（弹体半径 0.3）
    expect(11 * Math.abs(Math.sin(angles[1]!))).toBeLessThan(0.3 + 0.34);
    expect(11 * Math.abs(Math.sin(angles[3]!))).toBeGreaterThan(0.3 + 0.34);
    // 奇数发保持均分且含中心瞄准弹
    expect(projectileFanAngle(0, 0.1, 5, 2)).toBeCloseTo(0, 8);
    expect(projectileFanAngle(0, 0.1, 5, 0)).toBeCloseTo(-0.05, 8);
  });

  it("奥术洪流瞄准怪物最密集方向，平局保留最近目标方向并忽略失效目标", () => {
    const none = pickDensestBeamAngle(0, 0, [], 10, 0.5);
    expect(none).toBeNull();
    const outOfRange = pickDensestBeamAngle(
      0,
      0,
      [{ x: 20, y: 0, radius: 0.3 }],
      10,
      0.5,
    );
    expect(outOfRange).toBeNull();

    const targets = [
      { x: 5, y: 0, radius: 0.3 },
      { x: 7, y: 0.1, radius: 0.3 },
      { x: 9, y: -0.1, radius: 0.3 },
      { x: 0, y: 5, radius: 0.3 },
      { x: 0, y: 7, radius: 0.3 },
      { x: -6, y: 0, radius: 0.3, active: false },
      { x: -6, y: 0.2, radius: 0.3, active: false },
    ];
    const dense = pickDensestBeamAngle(0, 0, targets, 10, 0.5)!;
    expect(dense).toBeCloseTo(0, 2);
    const ex = Math.cos(dense) * 10;
    const ey = Math.sin(dense) * 10;
    expect(pointInBand(5, 0, 0, 0, ex, ey, 0.5, 0.3)).toBe(true);
    expect(pointInBand(7, 0.1, 0, 0, ex, ey, 0.5, 0.3)).toBe(true);
    expect(pointInBand(9, -0.1, 0, 0, ex, ey, 0.5, 0.3)).toBe(true);

    const centered = pickDensestBeamAngle(
      0,
      0,
      [
        { x: 5, y: 0.3, radius: 0.2 },
        { x: 5, y: -0.3, radius: 0.2 },
      ],
      10,
      0.3,
    )!;
    expect(centered).toBeCloseTo(0, 3);
  });
});

describe("坠落轰炸、环绕武器与穿透命中去重", () => {
  it("首击落在中心，其余落点不超出散布半径且结果确定", () => {
    const out = { x: -1, y: -1 };
    callStrikeOffset(0, 8, 4, 0.9, 0.7, out);
    expect(out).toEqual({ x: 0, y: 0 });
    for (let i = 1; i < 8; i++) {
      callStrikeOffset(i, 8, 4, 0.25 + i * 0.05, 0.4, out);
      expect(Math.hypot(out.x, out.y)).toBeLessThanOrEqual(4 + 1e-9);
      expect(Math.hypot(out.x, out.y)).toBeGreaterThan(0);
    }
    callStrikeOffset(3, 8, 4, 0.42, 0.81, out);
    const first = { x: out.x, y: out.y };
    callStrikeOffset(3, 8, 4, 0.42, 0.81, out);
    expect(out).toEqual(first);
  });

  it("坠落延迟从 fallDelay 起在 duration 窗口内递增排开", () => {
    expect(callStrikeDelay(0, 1, 0.5, 1.2)).toBeCloseTo(0.5, 8);
    expect(callStrikeDelay(0, 5, 0.4, 1.0)).toBeCloseTo(0.4, 8);
    expect(callStrikeDelay(4, 5, 0.4, 1.0)).toBeCloseTo(1.4, 8);
    expect(callStrikeDelay(2, 5, 0.4, 1.0)).toBeCloseTo(0.9, 8);
  });

  it("环绕武器角度随时间与索引均匀分布", () => {
    expect(orbitBladeAngle(0, 4, 0, 2, 0.3)).toBeCloseTo(0.3, 8);
    expect(orbitBladeAngle(1, 4, 0, 2, 0.3)).toBeCloseTo(0.3 + Math.PI / 2, 8);
    expect(orbitBladeAngle(2, 4, 0.5, 2, 0)).toBeCloseTo(1 + Math.PI, 8);
  });

  it("地面贴图按世界半径映射为 2:1 等距椭圆且与纹理尺寸无关", () => {
    const a = groundTextureScale(4, 128);
    const b = groundTextureScale(4, 256);
    expect(a.x).toBeCloseTo(b.x * 2, 6);
    expect(a.y).toBeCloseTo(a.x * 0.5, 6);
    expect(a.x).toBeCloseTo((4 * Math.SQRT2 * 2 * 40) / 128, 6);
  });

  it("穿透弹记录命中过的敌人序号且固定容量内不重复记录", () => {
    const ids = new Int32Array(4);
    let count = 0;
    expect(hasRecordedHit(ids, count, 11)).toBe(false);
    count = recordBulletHit(ids, count, 11);
    count = recordBulletHit(ids, count, 12);
    count = recordBulletHit(ids, count, 11);
    expect(count).toBe(2);
    expect(hasRecordedHit(ids, count, 11)).toBe(true);
    expect(hasRecordedHit(ids, count, 12)).toBe(true);
    expect(hasRecordedHit(ids, count, 13)).toBe(false);
  });
});

describe("向后甩击方向与扇形判定", () => {
  it("甩击方向取朝向单位反方向，零朝向回退 (-1, 0)", () => {
    expect(backSwingDir(1, 0)).toEqual({ x: -1, y: 0 });
    const d = backSwingDir(3, 4);
    expect(d.x).toBeCloseTo(-0.6, 8);
    expect(d.y).toBeCloseTo(-0.8, 8);
    expect(backSwingDir(0, 0)).toEqual({ x: -1, y: 0 });
  });

  it("身后扇区命中追兵、身前目标不命中、射程外不命中", () => {
    const ox = -1;
    const oy = 0;
    const halfAngle = 1.05;
    expect(pointInCone(-3, 0, ox, oy, 4.8, halfAngle, 0.34)).toBe(true);
    expect(pointInCone(-2.5, 1.4, ox, oy, 4.8, halfAngle, 0.34)).toBe(true);
    expect(pointInCone(2.5, 0, ox, oy, 4.8, halfAngle, 0.34)).toBe(false);
    expect(pointInCone(-5.2, 0, ox, oy, 4.8, halfAngle, 0.34)).toBe(false);
    expect(pointInCone(-4.95, 0, ox, oy, 4.8, halfAngle, 0.34)).toBe(true);
  });
});

describe("回归：扫掠弹体最近目标与墙体先后判定", () => {
  it("数组靠后的近处敌人优先于数组靠前的远处敌人，不被墙后目标截胡", () => {
    const far = { active: true, x: 8, y: 0, radius: 0.3, activationId: 101 };
    const near = { active: true, x: 4, y: 0, radius: 0.3, activationId: 102 };
    const ids = new Int32Array(16);
    expect(
      findSweptBulletTargetIndex(0, 0, 10, 0, -1, 0.2, 0, ids, 0, [far, near]),
    ).toBe(1);
    // 墙在 t=0.5 (x=5)：near 在墙前，far 在墙后
    expect(
      findSweptBulletTargetIndex(0, 0, 10, 0, 0.5, 0.2, 0, ids, 0, [far, near]),
    ).toBe(1);
    // 只有墙后敌人时不命中敌人（交给撞墙分支结算）
    expect(
      findSweptBulletTargetIndex(0, 0, 10, 0, 0.5, 0.2, 0, ids, 0, [far]),
    ).toBe(-1);
  });

  it("跳过非活跃目标、lastHitId 与已记录穿透目标", () => {
    const a = { active: true, x: 2, y: 0, radius: 0.3, activationId: 11 };
    const b = { active: true, x: 4, y: 0, radius: 0.3, activationId: 22 };
    const ids = new Int32Array(16);
    ids[0] = 22;
    expect(
      findSweptBulletTargetIndex(0, 0, 6, 0, -1, 0.2, 11, ids, 1, [a, b]),
    ).toBe(-1);
  });
});

describe("回旋飞刃角度转向纯规则", () => {
  it("最短角差内转向、不超过步长、跨 ±π 不绕远路", () => {
    expect(rotateAngleToward(0, Math.PI / 2, 0.2)).toBeCloseTo(0.2, 8);
    expect(rotateAngleToward(0, 0.1, 0.2)).toBeCloseTo(0.1, 8);
    expect(rotateAngleToward(0, -Math.PI / 2, 0.2)).toBeCloseTo(-0.2, 8);
    expect(rotateAngleToward(Math.PI - 0.1, -Math.PI + 0.1, 0.3)).toBeCloseTo(
      -Math.PI + 0.1,
      8,
    );
  });
});
