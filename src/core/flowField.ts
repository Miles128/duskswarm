/**
 * 固定窗口加权流场：以玩家所在格为源做桶式最短路（Dial 算法），只覆盖窗口内格子。
 * 内存与单次计算量只取决于 windowSize，与地图是 128、256 还是无尽模式无关。
 * 距离单位为整数代价刻度（普通格 4），供 isReachable 与梯度方向查询。
 */
import { isBlockedKind, tileAt, type GameMap, type TileKind } from "./terrain";
import type { Vec2 } from "./iso";

export const FLOW_UNVISITED = 0x7fffffff;
export const FLOW_WINDOW_SIZE = 80;

const BUCKET_COUNT = 64;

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

/** 进入目标格的整数步进代价（≥ 3 且 ≤ 28，桶环大小 64 必须大于最大单步代价） */
export function terrainStepCost(kind: TileKind): number {
  switch (kind) {
    case "water":
      return 6;
    case "swamp":
      return 8;
    case "lava":
      return 28;
    case "rune":
    case "path":
    case "bridge":
      return 3;
    default:
      return 4;
  }
}

export class FlowField {
  readonly size: number;
  private readonly dist: Int32Array;
  private readonly finalized: Uint8Array;
  private readonly buckets: number[][];
  private originTx = 0;
  private originTy = 0;
  private targetTx = -1;
  private targetTy = -1;
  /** 最近一次 update 计算出的目标世界坐标（用于同格内直线靠近） */
  private targetX = 0;
  private targetY = 0;

  constructor(windowSize: number = FLOW_WINDOW_SIZE) {
    this.size = Math.max(8, Math.floor(windowSize));
    const n = this.size * this.size;
    this.dist = new Int32Array(n).fill(FLOW_UNVISITED);
    this.finalized = new Uint8Array(n);
    this.buckets = Array.from({ length: BUCKET_COUNT }, () => []);
  }

  /** 以 (tx, ty) 为窗口中心重算；返回 false 表示目标格不可走且保持旧流场 */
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
    const half = Math.floor(this.size / 2);
    this.originTx = tx - half;
    this.originTy = ty - half;
    this.dist.fill(FLOW_UNVISITED);
    this.finalized.fill(0);
    for (const b of this.buckets) b.length = 0;

    const size = this.size;
    const start = half * size + half;
    this.dist[start] = 0;
    this.buckets[0]?.push(start);
    let pending = 1;
    let curDist = 0;

    while (pending > 0) {
      const bucket = this.buckets[curDist & (BUCKET_COUNT - 1)] as number[];
      if (bucket.length === 0) {
        curDist++;
        continue;
      }
      const cur = bucket.pop() as number;
      pending--;
      if (this.dist[cur] !== curDist || this.finalized[cur]) continue;
      this.finalized[cur] = 1;

      const lx = cur % size;
      const ly = (cur / size) | 0;
      for (let i = 0; i < 4; i++) {
        const [ox, oy] = NEIGHBORS[i] as readonly [number, number];
        const nlx = lx + ox;
        const nly = ly + oy;
        if (nlx < 0 || nly < 0 || nlx >= size || nly >= size) continue;
        const ni = nly * size + nlx;
        if (this.finalized[ni]) continue;
        const kind = tileAt(map, this.originTx + nlx, this.originTy + nly);
        if (isBlockedKind(kind)) continue;
        const nd = curDist + terrainStepCost(kind);
        if (nd < (this.dist[ni] as number)) {
          this.dist[ni] = nd;
          this.buckets[nd & (BUCKET_COUNT - 1)]?.push(ni);
          pending++;
        }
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

  /** 查询世界格 (tx, ty) 的代价距离；窗口外或不可达返回 FLOW_UNVISITED */
  distanceAt(tx: number, ty: number): number {
    const lx = Math.floor(tx) - this.originTx;
    const ly = Math.floor(ty) - this.originTy;
    if (lx < 0 || ly < 0 || lx >= this.size || ly >= this.size)
      return FLOW_UNVISITED;
    return this.dist[ly * this.size + lx] as number;
  }

  isReachable(tx: number, ty: number): boolean {
    return this.distanceAt(tx, ty) !== FLOW_UNVISITED;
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
          this.distanceAt(cx + ox, cy) === FLOW_UNVISITED ||
          this.distanceAt(cx, cy + oy) === FLOW_UNVISITED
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
    // 同格 / 当前格在窗口外或不可达 / 贴到格中心：直接朝目标坐标靠近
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
