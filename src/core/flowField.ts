/**
 * 流场寻路：以玩家所在格为源做 BFS，得到每格到玩家的距离；
 * 敌人查询自身格周围 8 邻格中距离最小的可走格，朝该格中心移动。
 * 500 只怪共享一张 32×32 的距离表。
 */
import { isBlockedKind, tileAt, type GameMap } from "./terrain";
import type { Vec2 } from "./iso";

const UNVISITED = 0x7fffffff;

const NEIGHBORS: ReadonlyArray<readonly [number, number]> = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
  [1, 1],
  [1, -1],
  [-1, 1],
  [-1, -1],
];

export class FlowField {
  readonly w: number;
  readonly h: number;
  private readonly dist: Int32Array;
  private readonly queue: Int32Array;
  private targetTx = -1;
  private targetTy = -1;
  /** 最近一次 update 计算出的目标世界坐标（用于同格内直线靠近） */
  private targetX = 0;
  private targetY = 0;

  constructor(map: GameMap) {
    this.w = map.w;
    this.h = map.h;
    this.dist = new Int32Array(map.w * map.h).fill(UNVISITED);
    this.queue = new Int32Array(map.w * map.h);
  }

  /** 以 (tx, ty) 为源重算；返回 false 表示目标格不可走且保持旧流场 */
  update(
    map: GameMap,
    tx: number,
    ty: number,
    targetX: number,
    targetY: number,
  ): boolean {
    if (isBlockedKind(tileAt(map, tx, ty))) return false;
    this.targetTx = tx;
    this.targetTy = ty;
    this.targetX = targetX;
    this.targetY = targetY;
    this.dist.fill(UNVISITED);
    let head = 0;
    let tail = 0;
    const start = ty * map.w + tx;
    this.dist[start] = 0;
    this.queue[tail++] = start;
    while (head < tail) {
      const cur = this.queue[head++] as number;
      const cx = cur % map.w;
      const cy = (cur / map.w) | 0;
      const nd = (this.dist[cur] as number) + 1;
      for (let i = 0; i < 4; i++) {
        const [ox, oy] = NEIGHBORS[i] as readonly [number, number];
        const nx = cx + ox;
        const ny = cy + oy;
        if (nx < 0 || ny < 0 || nx >= map.w || ny >= map.h) continue;
        const ni = ny * map.w + nx;
        if ((this.dist[ni] as number) !== UNVISITED) continue;
        if (isBlockedKind(tileAt(map, nx, ny))) continue;
        this.dist[ni] = nd;
        this.queue[tail++] = ni;
      }
    }
    return true;
  }

  get targetTileX(): number {
    return this.targetTx;
  }

  get targetTileY(): number {
    return this.targetTy;
  }

  distanceAt(tx: number, ty: number): number {
    if (tx < 0 || ty < 0 || tx >= this.w || ty >= this.h) return UNVISITED;
    return this.dist[ty * this.w + tx] as number;
  }

  /** 写入 (x, y) 处敌人应移动的归一化方向；无路可走时返回 false 并由调用方退化处理 */
  directionAt(x: number, y: number, out: Vec2): boolean {
    const cx = Math.floor(x);
    const cy = Math.floor(y);
    const here = this.distanceAt(cx, cy);
    let best = here;
    let bestX = -1;
    let bestY = -1;
    for (const [ox, oy] of NEIGHBORS) {
      const nx = cx + ox;
      const ny = cy + oy;
      const d = this.distanceAt(nx, ny);
      if (d >= best) continue;
      // 斜向不允许穿墙角
      if (ox !== 0 && oy !== 0) {
        if (
          this.distanceAt(cx + ox, cy) === UNVISITED ||
          this.distanceAt(cx, cy + oy) === UNVISITED
        )
          continue;
      }
      best = d;
      bestX = nx;
      bestY = ny;
    }
    if (bestX >= 0 && best < here) {
      const tx = bestX + 0.5;
      const ty = bestY + 0.5;
      const dx = tx - x;
      const dy = ty - y;
      const len = Math.hypot(dx, dy);
      if (len > 1e-6) {
        out.x = dx / len;
        out.y = dy / len;
        return true;
      }
    }
    // 同格 / 当前格不可达 / 贴到格中心：直接朝目标坐标靠近
    const dx = this.targetX - x;
    const dy = this.targetY - y;
    const len = Math.hypot(dx, dy);
    if (len < 1e-6) {
      out.x = 0;
      out.y = 0;
      return false;
    }
    out.x = dx / len;
    out.y = dy / len;
    return true;
  }
}
