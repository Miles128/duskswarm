# AGENTS.md

面向在此仓库工作的 AI 编码代理。改动前先读本文件、`README.md` 与 `docs/PRD.md`。

## 项目

《暮潮幸存者 / Duskswarm》：45° 俯视暗黑地牢割草肉鸽。Phaser 3 + TypeScript strict + Vite + Vitest；纯前端单机、零后端。

## 命令与验收

```bash
npm install
npm run dev          # http://127.0.0.1:5173
npm test             # vitest 单元测试
npm run lint         # eslint 检查 src
npm run build        # tsc --noEmit + vite build
npm run format       # prettier 格式化
npm run format:check # 格式门禁
```

- 验收标准：`npm test` / `npm run lint` / `npm run build` / `npm run format:check` 全部零错误。
- **不要开浏览器做验收**：只做单测、类型检查与构建；用户当次明确要求看画面时才允许启动开发服或截图。
- 战斗 / 刷怪 / 地形 / 职业资源等机制改动必须补纯逻辑单测。
- 保留 `window.__DUSKSWARM__` 调试入口。

## 架构约定

- `src/core/` 是纯逻辑层，**不 import Phaser**，全部由 Vitest 覆盖。改规则先改这里并补测试。
- `src/scenes/` 负责 Phaser 渲染、输入与编排；`BootScene` 在 `preload()` 加载 `src/assets/sprites/` 的 CC0 立牌（敌人、英雄、石柱道具）并设 `NEAREST` 过滤，其余贴图用 Graphics 程序化生成（素材缺失时自动回退到程序化立牌）。
- 地图上的 `pillar` 图块除了烘焙底座外，还由 `GameScene.buildProps()` 放置参与 `x+y` 深度排序的石柱立牌（原点见 `PROP_PILLAR_ORIGIN_Y`）。
- 外部美术素材只允许开放许可（CC0 / CC-BY / MIT / ISC 等）：图标放 `src/assets/icons/`（game-icons，CC BY 3.0，经 `?raw` 由 `src/ui/icons.ts` 映射为 inline SVG），并在 `THIRD_PARTY_NOTICES.md` 登记作者与许可。
- `src/ui/ui.ts` 是 DOM 覆盖层界面，通过回调与 `GameScene` 交互；不要在 Phaser 里画 HUD 文字。
- 数据（职业 / 敌人 / 地图）放 `src/data/*.json`，启动或导入时校验（`classes.ts` / `enemies.ts` / `terrain.parseMap`）。
- 等距投影：世界坐标仍是平面 `(x, y)`，`sx=(x-y)*K`、`sy=(x+y)*0.5*K - z*K`，深度 `x+y`。规则逻辑不要感知屏幕投影。
- 高频实体（敌人 / 弹体 / 金币 / 特效 / 飘字）全部走预分配对象池，每帧循环不新建对象；地面一次性烘焙为 RenderTexture。
- 粒子特效统一走 `src/scenes/particles.ts` 的 `ParticleFx`（7 种预设，每种预设复用一个 `ParticleEmitter`，不要每次施法新建）。用世界坐标调用 `pf.burst(preset, color, wx, wy, count, { z, angle, spread })` / `pf.emit(...)`；`ParticleFx` 内部负责投影到屏幕坐标。方向角以屏幕度为单位（0 = 向右，顺时针）；修改方向直接改 `emitter.ops.angle.start/end`，不要用 `setEmitterAngle({min,max})`（对区间 op 无效）。每种预设已有 `maxParticles` 上限，新增爆发效果时注意控制粒子数量。
- 初始技能历史模板：`GameScene` 内按 `classDef.startSkill.kind`（`cone` / `strike` / `projectile`）与职业 id 分支；新增职业时同步 `CLASSES` 数据、`BootScene.drawHero` 轮廓与对应资源逻辑。
- 单局状态集中在 `RunState`（`src/core/run.ts`）；重开通过 `GameScene.startRun()` 重建并清空对象池。
- 可学习技能：数据在 `src/data/skills.json`，校验/查询/学习在 `src/core/skills.ts`（每职业 2 个，共 12 个）。`GameScene.tryCastLearnable` 支持 `projectile` / `nova` / `dash` / `shield` 四种效果（`cone` / `strike` 仅初始技能使用）；持续伤害走 `EnemyEntity.dotDps/dotTimer`，减速复用 `slowMul/slowTimer`。新增技能必须同时补：`skills.json`、同名图标 `src/assets/icons/skill-<id>.svg`（登记 THIRD_PARTY_NOTICES）、`src/ui/icons.ts` 的 `SKILL_ICON`；开始页与 HUD 技能栏会自动读取。
- 冷却：初始技能冷却在 `classes.json`（1.1–2.2 秒），新技能冷却在 `skills.json`（≥ 2 秒）；`skillCooldownTotal(run, def)` 乘以 `run.modifiers.cooldownMul`（「疾风」卡同时影响冲刺 / 大招 / 新技能）。新技能卡由 `cards.ts` 的 `skillCardsFor(run)` 动态生成，`eligibleCards` / `pickCard` / `rollCards` 已合并静态卡与未学技能卡。
- 地图尺寸：`GameScene.setupView(map)` 按 `map.w/map.h` 推导地面尺寸（`GROUND_W = (w+h)*K`、`GROUND_H = (w+h)*K/2`、`OFF_X = h*K`），不要写死常量；当前 `dungeon-hall.json` 为 48×48（烘焙 RT 3840×1920）。改动地图后 `data.test.ts` 会校验边界、出生点安全与全图连通性。
- 样式只写在 `src/style.css`（当前未拆分）；系统字体栈，不改外部字体。

## 常见坑

- 输入方向是屏幕方向（WASD），必须经 `screenDirToWorld` 再用于世界移动；不要直接用键盘向量。
- 四选一 / 暂停 / 结算时用 `this.mode` 冻结 `update()`，恢复时必须重置虚拟摇杆（`resetStick`）。
- 升级面板选卡回调 `onPickCard` 只接受当前 `offeredCards` 中存在的卡；连续升级靠 `run.pendingLevelUps`。
- 法师资源在施放时结算（`consumeMageCharge`：满层后下一发强化并清零）；其余职业走 `gainClassResource` 满值即触发 `castFinisher`。
- 地图出生点 3×3 内不能有阻挡或伤害地形（`validateSpawnSafe`）；关卡数据改动后先跑 `npm test`。
- 子弹被阻挡格拦截、穿越特殊地形；地形对玩家和敌人同规则生效（Boss 豁免规则见 `terrainEffectAt`）。
- 测试里不要依赖浮点精确相等（例如 90×1.15 的四舍五入），必要时用 `toBeCloseTo`。

## 调参入口

| 目标                              | 位置                                                                  |
| --------------------------------- | --------------------------------------------------------------------- |
| 职业数值 / 初始技能 / 资源 / 大招 | `src/data/classes.json`、`src/core/run.ts`、`src/scenes/GameScene.ts` |
| 敌人基础属性                      | `src/data/enemies.json`                                               |
| 刷怪节奏与怪种权重                | `src/core/spawn.ts`                                                   |
| 经验曲线 / 升级奖励 / 卡池        | `src/core/run.ts`、`src/core/cards.ts`                                |
| 地形效果                          | `src/core/terrain.ts` 的 `terrainEffectAt`                            |
| 地图布局                          | `src/data/maps/dungeon-hall.json`                                     |
| 等距投影与缩放                    | `src/core/iso.ts`、`src/scenes/GameScene.ts` 的 `updateZoom`          |
