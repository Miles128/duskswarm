/**
 * 武器锚点拖尾：固定槽位、共享 Graphics、每帧零临时对象分配。
 * 由攻击动作的出手进度驱动，围绕角色脚底按目标方向扫出两段渐隐 ribbon。
 */
import Phaser from "phaser";
import {
  weaponAnchorAtInto,
  weaponTrailSpecFor,
  type AttackClip,
  type WeaponAnchor,
} from "../core/attackAnim";

const MAX_POINTS = 20;
const LANES = 2;

function byAge(a: TrailPoint, b: TrailPoint): number {
  return a.age - b.age;
}

interface TrailPoint {
  active: boolean;
  x: number;
  y: number;
  age: number;
  width: number;
}

export class WeaponTrailFx {
  private readonly g: Phaser.GameObjects.Graphics;
  private readonly points: TrailPoint[][] = [];
  private readonly liveScratch: TrailPoint[] = [];
  private readonly anchorScratch: WeaponAnchor = { x: 0, y: 0 };
  private alive = false;

  constructor(scene: Phaser.Scene) {
    this.g = scene.add
      .graphics()
      .setDepth(2405)
      .setBlendMode(Phaser.BlendModes.ADD);
    for (let lane = 0; lane < LANES; lane++) {
      const arr: TrailPoint[] = [];
      for (let i = 0; i < MAX_POINTS; i++) {
        arr.push({ active: false, x: 0, y: 0, age: 0, width: 0 });
      }
      this.points.push(arr);
    }
  }

  clear(): void {
    for (const lane of this.points) {
      for (const p of lane) p.active = false;
    }
    this.g.clear();
    this.alive = false;
  }

  private addPoint(lane: number, x: number, y: number, width: number): void {
    const arr = this.points[lane];
    if (!arr) return;
    // 优先复用最老/失活槽位；全满时覆盖最久未更新的点
    let target = arr[0];
    let oldest = -1;
    for (const p of arr) {
      if (!p.active) {
        target = p;
        oldest = 999;
        break;
      }
      if (p.age > oldest) {
        oldest = p.age;
        target = p;
      }
    }
    if (!target) return;
    target.active = true;
    target.x = x;
    target.y = y;
    target.age = 0;
    target.width = width;
  }

  /**
   * @param sampleK 出手段进度 0..1；<0 表示当前不在出手段，仅推进渐隐
   */
  update(
    dt: number,
    classId: string,
    clip: AttackClip,
    aimAngle: number,
    footX: number,
    footY: number,
    sampleK: number,
    depth: number,
  ): void {
    const spec = weaponTrailSpecFor(classId);
    const life = spec.life;
    let any = false;
    for (let lane = 0; lane < LANES; lane++) {
      const arr = this.points[lane];
      if (!arr) continue;
      for (const p of arr) {
        if (!p.active) continue;
        p.age += dt;
        if (p.age >= life) p.active = false;
        else any = true;
      }
    }
    if (sampleK >= 0) {
      const a0 = weaponAnchorAtInto(
        classId,
        clip,
        sampleK,
        aimAngle,
        0,
        this.anchorScratch,
      );
      this.addPoint(0, footX + a0.x, footY + a0.y, spec.width);
      any = true;
      if (spec.dual) {
        const a1 = weaponAnchorAtInto(
          classId,
          clip,
          sampleK,
          aimAngle,
          1,
          this.anchorScratch,
        );
        this.addPoint(1, footX + a1.x, footY + a1.y, spec.width * 0.72);
      }
    }
    this.alive = any;
    if (depth > 0) this.g.setDepth(depth);
    this.g.clear();
    if (!any) return;
    const lanes = spec.dual ? 2 : 1;
    for (let lane = 0; lane < lanes; lane++) {
      const arr = this.points[lane];
      if (!arr) continue;
      const live = this.liveScratch;
      live.length = 0;
      for (const p of arr) {
        if (p.active) live.push(p);
      }
      if (live.length < 2) continue;
      live.sort(byAge);
      for (let i = 1; i < live.length; i++) {
        const a = live[i - 1];
        const b = live[i];
        if (!a || !b) continue;
        if (Math.hypot(b.x - a.x, b.y - a.y) < 1.5) continue;
        const ageA = Math.min(1, a.age / life);
        const ageB = Math.min(1, b.age / life);
        const alpha = Math.max(0, 1 - Math.max(ageA, ageB));
        if (alpha <= 0.02) continue;
        this.drawQuad(
          a.x,
          a.y,
          b.x,
          b.y,
          a.width * (0.35 + 0.65 * (1 - ageA)),
          b.width * (0.35 + 0.65 * (1 - ageB)),
          spec.color,
          alpha * 0.55,
        );
        this.drawQuad(
          a.x,
          a.y,
          b.x,
          b.y,
          a.width * 0.36 * (0.35 + 0.65 * (1 - ageA)),
          b.width * 0.36 * (0.35 + 0.65 * (1 - ageB)),
          spec.coreColor,
          alpha * 0.85,
        );
      }
    }
  }

  private drawQuad(
    ax: number,
    ay: number,
    bx: number,
    by: number,
    aw: number,
    bw: number,
    color: number,
    alpha: number,
  ): void {
    const dx = bx - ax;
    const dy = by - ay;
    const len = Math.hypot(dx, dy) || 1;
    const nx = (-dy / len) * 0.5;
    const ny = (dx / len) * 0.5;
    const a0x = ax + nx * aw;
    const a0y = ay + ny * aw;
    const a1x = ax - nx * aw;
    const a1y = ay - ny * aw;
    const b0x = bx + nx * bw;
    const b0y = by + ny * bw;
    const b1x = bx - nx * bw;
    const b1y = by - ny * bw;
    this.g.fillStyle(color, alpha);
    this.g.fillTriangle(a0x, a0y, a1x, a1y, b1x, b1y);
    this.g.fillTriangle(a0x, a0y, b1x, b1y, b0x, b0y);
  }

  /** 供调试/测试读取是否仍有可见拖尾 */
  isActive(): boolean {
    return this.alive;
  }
}
