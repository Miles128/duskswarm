# AGENTS.md

面向在此仓库工作的 AI 编码代理。**改动前先读本文件、[`README.md`](README.md)、[`docs/PRD.md`](docs/PRD.md)、[`REFERENCES.md`](REFERENCES.md) 与 [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md)。**

## 项目

《暮潮幸存者 / Duskswarm》：45° 俯视等距的暗黑地牢割草肉鸽。Phaser 3 + TypeScript strict + Vite + Vitest；纯前端单机、零后端；DOM 覆盖层 UI；素材 = 程序化贴图 + 少量 CC0 / CC-BY 开放素材。

当前状态（P0 垂直切片，可玩）：

- 6 个职业（战士 / 法师 / 猎人 / 潜行者 / 牧师 / 圣骑士），每个职业：1 初始自动技能（冷却 1.1–2.2 秒）+ 1 资源终结技（自动）+ 1 主动大招 + 1 被动 + 2 个可学习新技能（升级卡池以「新技能」卡出现）。
- 12 个可学习技能，效果类型：`projectile`（含减速 / DoT / AOE / 扇形齐射）、`nova`（周围 AOE，可带减速与护盾）、`dash`（突进 AOE）、`shield`（自动护盾）。
- 48×48 地牢大厅地图：中央大厅（四向闸门）+ 四角区域 / 走廊、5 种特殊地形（岩浆 / 冰面 / 毒沼 / 草丛 / 加速符文）、46 根石柱立牌；BFS 流场寻路。
- 3 种小怪（骷髅兵 / 地狱犬 / 憎恶）、按时间加速的刷怪节奏、暴击 / AOE / 减速 / 持续伤害、金币 = 经验、升级四选一。
- 卡池：13 张静态通用卡 + 当前职业未学会的 2 张「新技能」卡（学会后移除）；稀有度 `common / rare / heal / skill`。
- 表现：等距投影、地面烘焙 RenderTexture、深度排序（`x+y`）、对象池、7 种预设粒子（`ParticleFx`）、50 个 game-icons SVG 图标、10 张 CC0 立牌 PNG。
- 尚未实现：精英与词缀、Boss、事件波、威胁等级、觉醒 / 进化、稀有卡 / 诅咒卡扩展、局外成长与存档、音效 / 音乐、多地图、可破坏物、移动端专项优化。

## 命令与验收

```bash
npm install
npm run dev          # Vite 开发服；5173 被占用会自动顺延端口，以终端输出为准
npm test             # vitest run（12 个测试文件 / 79 项）
npm run lint         # eslint src
npm run build        # tsc --noEmit && vite build
npm run format       # prettier 格式化（src/**/*.{ts,css} 与根目录 json/md/html）
npm run format:check # 格式门禁
```

- **验收标准**：`npm test` / `npm run lint` / `npm run build` / `npm run format:check` 全部零错误。
- **默认不要开浏览器做验收**：只做单测、类型检查与构建；仅在用户当次明确要求看画面时才允许启动开发服、截图或人工检查。开发服通常跑在 `http://127.0.0.1:5176/`（若 5173 起其他项目占用）。
- 机制改动必须补纯逻辑单测，不接受“靠试玩代替验证”。
- 调试入口：`window.__DUSKSWARM__` 为 `Phaser.Game` 实例。
- Bun 已验证可用：`bun run test /* build / lint / format:check` 与 `bunx --bun vitest run` 均通过；但仓库锁文件目前仍是 `package-lock.json`，**未经用户要求不要切换 lockfile / 包管理器**。
- 提交信息用 `<type>(scope): <summary>`（如 `feat(skills): ...`）；不要直接 push 到 `main`，需要推送时走分支 / PR。

## 目录地图

| 路径                              | 职责                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| --------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `index.html` / `src/main.ts`      | 页面骨架；创建 `Phaser.Game`（`Phaser.Scale.RESIZE`、`parent: "game"`），注册 `BootScene` + `GameScene`，暴露 `window.__DUSKSWARM__`                                                                                                                                                                                                                                                                                                                 |
| `src/style.css`                   | 全部 DOM 覆盖层样式（单文件；`.icon`、HUD、技能栏、升级卡、开始页、暂停、结算、虚拟摇杆、移动端 `@media (max-width: 640px)`）                                                                                                                                                                                                                                                                                                                        |
| `src/core/iso.ts`                 | 等距投影：`ISO_K = 40`、`project`、`depthOf`、`screenDirToWorld`、`worldDirToScreen`                                                                                                                                                                                                                                                                                                                                                                 |
| `src/core/rng.ts`                 | 种子随机数（mulberry32）：`next / range / int / pick / shuffle`                                                                                                                                                                                                                                                                                                                                                                                      |
| `src/core/terrain.ts`             | `TileKind`、`parseMap`、`tileAt`、`validateSpawnSafe`、`terrainEffectAt`（Boss 豁免规则）与地形效果；地图字符：`.` 地面、`#` 墙、`P` 石柱、`~` 岩浆、`I` 冰面、`S` 毒沼、`G` 草丛、`R` 符文                                                                                                                                                                                                                                                          |
| `src/core/collision.ts`           | 实体（圆形半径 + AABB 近似）对阻挡格的逐轴滑动碰撞 `moveWithCollision`、`isBlockedAt`、`isBlockedPoint`                                                                                                                                                                                                                                                                                                                                              |
| `src/core/flowField.ts`           | 32×… 任意尺寸地图的 BFS 流场（以玩家格为源），敌人共享距离场；`directionAt` 输出归一化方向                                                                                                                                                                                                                                                                                                                                                           |
| `src/core/classes.ts`             | `ClassId` / `SkillDef` / `ClassDef`、`CLASSES`（来自 `classes.json` 并校验）、法师充能 `consumeMageCharge`、`gainResource`、`resetResource`                                                                                                                                                                                                                                                                                                          |
| `src/core/skills.ts`              | 可学习技能 `LearnableSkillDef`、`LEARNABLE_SKILLS`（来自 `skills.json`，校验每职业 2 个）、`getLearnableSkill`、`learnableSkillsOf`、`skillCardId`、`learnSkill`、`skillCooldownTotal`                                                                                                                                                                                                                                                               |
| `src/core/enemies.ts`             | `EnemyKindId`、`EnemyDef`、`ENEMIES`（来自 `enemies.json`）、`getEnemy`                                                                                                                                                                                                                                                                                                                                                                              |
| `src/core/spawn.ts`               | 刷怪节奏 `spawnTuning(time)`（间隔 / 批量 / 血量倍率 / 伤害倍率）与 `pickEnemyKind(time, rng)`                                                                                                                                                                                                                                                                                                                                                       |
| `src/core/run.ts`                 | `RunState`（单局全部状态：等级 / 经验 / 生命 / 护盾 / 资源 / 修饰器 / 卡牌层数 / `pendingLevelUps` / `learnedSkills` / `skillCooldowns` / 冲刺与大招冷却等）、`createRun`、`applyClassPassive`、`xpForLevel` / `addXp`、`recalcMaxHp`、`heal`、`skillBaseDamage`、`attackIntervalOf`、`moveSpeedOf`、大招增益函数（`ultAttackSpeedMul` / `ultCritBonus` / `ultDamageMul` / `ultDamageTakenMul` / `ultRegenPerSec`）、`applyDamage`、`damageTakenMul` |
| `src/core/cards.ts`               | 13 张静态卡 `CARDS`、动态技能卡 `skillCardsFor(run)`、`eligibleCards`、`rollCards`（权重不放回）、`pickCard`（静态 + 动态技能卡）                                                                                                                                                                                                                                                                                                                    |
| `src/core/combat.ts`              | `rollDamage`（暴击率 + 额外暴击 + 强制暴击）                                                                                                                                                                                                                                                                                                                                                                                                         |
| `src/data/classes.json`           | 6 职业：颜色、基础生命、移速、被动、初始技能（cooldown / damage / range / halfAngle / projSpeed / projRadius / aoeRadius）、资源与终结技名、大招冷却与持续时间                                                                                                                                                                                                                                                                                       |
| `src/data/skills.json`            | 12 个可学习技能（每职业 2 个）：`id / classId / name / desc / kind / cooldown / damage / range / halfAngle / projSpeed / projRadius / aoeRadius` + 可选 `slow / slowDur / dotDps / dotDur / count / spread / distance / duration / shieldPct / critBonus`                                                                                                                                                                                            |
| `src/data/enemies.json`           | 3 种小怪：`id / name / hp / speed / radius / damage / xp / size / color / colorDark`                                                                                                                                                                                                                                                                                                                                                                 |
| `src/data/maps/dungeon-hall.json` | 48×48 地图：`rows`（48 行 × 48 字符）+ `spawn`（默认 `[24, 24]`）                                                                                                                                                                                                                                                                                                                                                                                    |
| `src/scenes/BootScene.ts`         | `preload()` 加载 `src/assets/sprites/` 的 CC0 立牌（敌人 / 英雄 / 石柱，注册在 `UNIT_TEXTURES`）并设 `NEAREST` 过滤；`create()` 用 Graphics 生成地砖（80×40 菱形）、程序化兜底立牌、`fx-bullet / fx-coin / fx-ring / fx-burst / fx-particle / fx-shard`。导出 `UNIT_ORIGIN_Y = 62/72`、`PROP_PILLAR_ORIGIN_Y = 104/120`                                                                                                                              |
| `src/scenes/GameScene.ts`         | 主编排：视图尺寸 `setupView(map)`、地面烘焙 `bakeGround()`、石柱立牌 `buildProps()`、开始 / 重开 / 清场、输入（键盘 + 指针 / 触屏摇杆）、冲刺、大招、初始技能（`cone / strike / projectile`）、可学习技能（`tryCastLearnable`）、敌人刷新 / 流场移动 / 接触伤害 / DoT、弹体 / 爆炸 / 持续区域、金币与升级、粒子调用、飘字、环形 / 爆发特效、受伤与死亡、HUD 同步、升级三选一流程                                                                     |
| `src/scenes/particles.ts`         | `ParticleFx`：7 种预设 `spark / ember / shard / smoke / ice / heal / trail`，每种复用一个 `ParticleEmitter`；`burst(preset, color, wx, wy, count, { z, angle, spread })`、`emit(...)`；世界坐标 → `project`（`toScreen`）                                                                                                                                                                                                                            |
| `src/ui/ui.ts`                    | DOM 覆盖层：`Ui` 类（开始页、HUD、技能栏 `#hud-skills`、升级选卡、暂停、结算、虚拟摇杆）、回调 `UiCallbacks`（`onStart / onPickCard / onUlt / onDash / onPauseToggle / onResume / onRestartSame / onBackToStart`）、`HudData`、`GameOverData`                                                                                                                                                                                                        |
| `src/ui/icons.ts`                 | 50 个 game-icons `?raw` 导入；`icon(raw)`、`CLASS_ICON`、`START_SKILL_ICON`、`FINISHER_ICON`、`ULT_ICON`、`CARD_ICON`、`SKILL_ICON`（键为技能 id）、`DASH_ICON`、`cardIconSvg(cardId)`                                                                                                                                                                                                                                                               |
| `src/assets/icons/*.svg`          | 50 个处理过的单色 SVG（`fill="currentColor"`，无背景）                                                                                                                                                                                                                                                                                                                                                                                               |
| `src/assets/sprites/*.png`        | 10 张 CC0 立牌 PNG：`enemy-*.png`、`hero-*.png`、`prop-pillar.png`                                                                                                                                                                                                                                                                                                                                                                                   |
| `docs/PRD.md`                     | 产品需求文档（注意：部分内容为早期规划，与现状差异以本文件为准）                                                                                                                                                                                                                                                                                                                                                                                     |
| `REFERENCES.md`                   | 可用美术资源与参考项目清单（含许可、来源、已接入状态、接入规范）                                                                                                                                                                                                                                                                                                                                                                                     |
| `THIRD_PARTY_NOTICES.md`          | 第三方素材逐文件署名（CC BY 3.0 的 50 个图标、CC0 的 10 张立牌、Phaser）                                                                                                                                                                                                                                                                                                                                                                             |
| `src/core/*.test.ts`              | 12 个测试文件覆盖投影、RNG、地形、碰撞、流场、职业 / 技能 / 资源、经验升级、卡池、刷怪、伤害、真实地图数据                                                                                                                                                                                                                                                                                                                                           |

## 架构与关键机制

- **分层**：`src/core/` 是纯逻辑（**不 import Phaser**，不碰 DOM）；`src/scenes/` 负责 Phaser 渲染 / 输入 / 编排与粒子；`src/ui/` 只操作 DOM 并通过 `UiCallbacks` 回调 `GameScene`。规则改动先改 `core/` 并补单测。
- **等距投影**：世界坐标是平面 `(x, y)`（1 单位 = 1 格）；`sx = (x-y)·K`、`sy = (x+y)·0.5·K - z·K`，`depth = x+y`。`GameScene.toScreen(x,y,z)` 额外加 `OFF_X` 水平偏移，与烘焙地面同一坐标系；规则层不要感知屏幕坐标。
- **视图尺寸**：`setupView(map)` 推导 `GROUND_W = (w+h)·K`、`GROUND_H = (w+h)·K/2`、`OFF_X = h·K`。48×48 地图的 `RenderTexture` 为 3840×1920（约 29.5 MB GPU）。`camera.setBounds(0, 0, GROUND_W, GROUND_H)` 并跟随 `playerSprite`；`updateZoom()` 按视口尺寸缩放（0.58–1.08）。
- **模式状态机**：`this.mode: "start" | "playing" | "levelup" | "paused" | "dead"`。`update()` 仅在 `playing` 时推进逻辑；升级 / 暂停 / 死亡时冻结。恢复时必须 `resetStick()`。
- **输入**：键盘 WASD / 方向键（屏幕方向）经 `screenDirToWorld` 转世界方向；空格 / Shift 冲刺；Q / E 大招；Esc / P 暂停；数字键 `1/2/3` 由 `Ui` 的 window `keydown` 选卡。指针 / 触屏：画布上按住生成虚拟摇杆（`onPointerDown/Move/Up`，阈值 0.15，最大半径 46px），摇杆偏移存 `stickVec`（屏幕坐标系）。
- **职业资源**：法师在施放时用 `consumeMageCharge(resource, max)` 结算（满 4 层后下一发火球强化为炎爆并清零）；其余职业在命中 / 受击 / 定时调用 `gainClassResource(amount)`，满值立即 `castFinisher()` 并清零。初始技能伤害 = `skillBaseDamage(run, skill)`（含 `damageMul × skillDmgMul × ultDamageMul`）；初始技能间隔 = `attackIntervalOf(run, skill)`（`cooldown / (attackSpeedMul × ultAttackSpeedMul)`，只影响初始技能）。
- **可学习技能**：`updateAutoAttack` 中遍历 `run.learnedSkills`，递减 `run.skillCooldowns[id]`；冷却为 0 时调用 `tryCastLearnable(def)`，成功才把冷却设为 `skillCooldownTotal(run, def)`（= `def.cooldown × cooldownMul`）；没有目标 / 条件不满足时返回 `false`，冷却保持 0，等条件满足立即施放。`tryCastLearnable` 按 `kind` 分支：`projectile`（可 `count` 发扇形齐射 + 可选 slow / DoT / AOE）、`nova`（周围 AOE，可减速 / 加护盾 / 触发护盾）、`dash`（按 0.25 步长 `moveWithCollision` 突进到最近敌人附近，落点 AOE）、`shield`（已有护盾时等待，护盾消失后自动补盾）。`cone / strike` 只用于初始技能。
- **减速与 DoT**：敌人 `slowTimer / slowMul`（`applySlow` 取更强减速与更长时间；到期恢复 1）；`dotTimer / dotDps`（`applyDot` 取更大 DPS 与更长时间；在 `updateEnemies` 里按 `dotDps * dt` 扣血，死亡走 `killEnemy`）。弹体携带 `slow / slowDur / dotDps / dotDur`，命中或爆炸时传递（`explode` 同样带这 4 个可选参数）。地形效果也复用 `slowMul` 思路（`terrainEffectAt` 独立计算，不写入实体）。
- **卡池**：`CARDS` 是 13 张静态卡；`skillCardsFor(run)` 为当前职业尚未学习的可学习技能生成 `id = "skill-" + skillId`、`rarity = "skill"`、`weight = 11`、`maxStacks = 1` 的动态卡。`eligibleCards = 静态可用卡 + 动态技能卡`。`pickCard` 先查静态表再查动态卡；学会后 `learnedSkills` 包含该技能，动态卡自动从池中消失；`cardStacks[cardId]` 记为 1。
- **刷怪**：`spawnTuning(time)` 给出 `interval`（1.25→下限 0.32 秒）、`batch`（2→5）、`hpMul`、`dmgMul`；`pickEnemyKind` 控制 骷髅兵 / 地狱犬 / 憎恶权重（40 秒后出现憎恶）。`spawnEnemy()` 在玩家周围 11–14.5 格环形取点，重试 6 次（避开阻挡与 < 5.5 格），池上限 260。`run.rng` 用于刷怪 / 卡牌 / 掉落，种子固定（`createRun` 默认 `20261223`）。
- **地形**：阻挡（`wall / pillar`）挡玩家、敌人与弹道；岩浆 / 毒沼每 0.25 秒跳伤（Boss 减半）；冰面 / 毒沼 / 草丛 / 符文影响移速（`terrainEffectAt`）。植物 / 特殊地形不挡弹道。石柱 `pillar` 图块除烘焙底座外由 `buildProps()` 放置 `prop-pillar` 立牌参与深度排序。
- **粒子**：`ParticleFx` 懒创建发射器（depth 2500）；`burst()` 前调用 `setParticleTint(color)`，改方向直接写 `emitter.ops.angle.start/end`（见常见坑）；`emit()` 用于拖尾；预设各带 `maxParticles` 上限（60–160）。挂点：初始技能（扇形 / 突刺 / 施法口）、可学习技能、爆炸、区域（`spawnZone` 初始 + `updateZones` 每跳）、终结技、大招（增益类在 `updateUltAura` 每 0.06 秒环绕发射）、击杀 / 暴击 / 拾取 / 冲刺 / 受伤 / 升级。
- **游戏流程**：`startRun(classId)` → `createRun` → 清场 `clearField()` → 重置计时器 → `flow.update` → `ui.startGame()` → `syncHud()`。`onPickCard`：校验 `offeredCards` → `pickCard` → `hideLevelUp` → `openNextLevelUp()`（`pendingLevelUps` 减一，仍 >0 继续弹面板，否则回到 `playing` 并给 0.35 秒无敌）。`die()` → 显示结算；`onRestartSame` 重建同职业，`onBackToStart` 清场回开始页。

## 硬性约定

- **TypeScript strict**：禁止 `any`、`@ts-ignore`、关闭类型检查；`noUnusedLocals / noUnusedParameters` 开启。
- **纯逻辑层**：`src/core/` 不 import Phaser / 不访问 DOM；所有规则函数尽量纯函数、可单测。
- **数据驱动 + 校验**：职业、技能、敌人、地图都放 `src/data/*.json`；模块加载时校验（`classes.ts` / `skills.ts` / `enemies.ts` / `terrain.parseMap`）。加数据后先 `npm test`。
- **零新建依赖**：除 `phaser` 外不新增运行时依赖；不引入物理引擎 / 3D 引擎；测试与工具链保持现有 devDependencies（当前未引入额外库）。
- **素材许可**：仅 CC0 / CC-BY / MIT / ISC / BSD / Apache-2.0；来源、作者、许可、修改与本仓库文件逐一登记在 `THIRD_PARTY_NOTICES.md`（新增前先更新 `REFERENCES.md` 的状态）。禁用 GPL / AGPL / CC-BY-SA / 无 LICENSE / 暴雪官方素材 / AI 生成图片。
- **字体**：当前用系统字体栈（不加载外部字体文件）；若改像素字体需自带 OFL 许可、按文案子集化并同步 `style.css`。
- **对象池优先**：敌人 / 弹体 / 金币 / 区域 / 环 / 爆闪 / 飘字全部是固定槽位数组（`MAX_ENEMIES=260`、`MAX_BULLETS=140`、`MAX_COINS=260`、`MAX_ZONES=6`、`MAX_RINGS=14`、`MAX_BURSTS=30`、`MAX_TEXTS=30`）；每帧循环不新建对象 / 不建 tween；Sprite 懒创建后复用，归还时 `setVisible(false).setActive(false)`。
- **单局状态集中**：所有跨帧数值放 `RunState`；不要在 `GameScene` 新增散落单局字段（场景字段只放计时器、对象池、视图引用）。重开走 `startRun()` 重建 `RunState` 并清场。
- **粒子统一走 `ParticleFx`**：不要每次施法新建 `ParticleEmitter`；新增爆发效果注意 `maxParticles` 上限与粒子数量；方向用屏幕度（0 = 向右，顺时针，来自 `screenAngle(dx, dy)`）。
- **图标统一走 `src/ui/icons.ts`**：DOM 里不要手写内联 SVG 字符串；新图标文件放 `src/assets/icons/`，处理为单色 `fill="currentColor"`，在 `icons.ts` 加映射与 `THIRD_PARTY_NOTICES.md` 加署名。
- **中文文案与注释**：界面文本、按钮、报错信息、注释使用中文。
- **样式**：全部写在 `src/style.css`（当前单文件、px 值、系统字体栈、移动端断点 640px）；新 HUD 元素注意 `pointer-events`（`#ui` 为 none，可交互元素显式 `pointer-events: auto`）。
- **响应式**：依赖屏幕尺寸的逻辑兼容 `Phaser.Scale.RESIZE`；resize 时通过 `updateZoom()` 调整缩放。
- **不主动删功能**：关闭 / 替换内容用数据开关或保留旧实现，不要静默删除数据与代码。

## 扩展指南

### 新增可学习技能

1. `src/data/skills.json` 增加条目：`id`（不要以 `skill-` 开头）、`classId`、`name`、`desc`（写清冷却与数值）、`kind`（`projectile / nova / dash / shield` 之一）、`cooldown`（≥ 2）、`damage`、`range`、`halfAngle`、`projSpeed`、`projRadius`、`aoeRadius`，以及所需可选字段（`slow / slowDur / dotDps / dotDur / count / spread / distance / duration / shieldPct / critBonus`）。当前校验要求每个职业恰好 2 个。
2. 若使用新效果类型，在 `GameScene.tryCastLearnable` 加 `case`；现有字段已覆盖：减速、DoT、扇形齐射、AOE、护盾、突进。
3. 图标：新增 `src/assets/icons/skill-<id>.svg`（game-icons，去背景、`currentColor`）→ `src/ui/icons.ts` 导入并加入 `SKILL_ICON`（键为技能 id，不是文件名）→ 在 `THIRD_PARTY_NOTICES.md` 追加署名行。
4. 单测：`src/core/skills.test.ts` 会校验每职业数量、字段合法性；如改数量 / 类型，请同步更新断言。开始页「可学新技能」与 HUD 技能栏自动读取，无需改 UI 模板。

### 新增职业

1. `src/core/classes.ts` 的 `ClassId` 联合类型加入新 id；`src/data/classes.json` 增加职业（`id / name / role / color / colorDark / glyph / baseHp / moveSpeed / passive / startSkill / resource / ultimate`）。`startSkill.kind` 目前初始技能只支持 `cone / strike / projectile`。
2. `src/core/run.ts` 的 `applyClassPassive` 增加被动；`GameScene.castFinisher()` 与 `tryUlt()` 增加 `case`；`GameScene.gainClassResource` / `updateBullets`（猎人集中值）按需加资源来源；`PRIEST_RESOURCE_INTERVAL` 类定时资源在 `updatePassiveResource`。
3. 视觉效果：`BootScene.drawHero` 补程序化兜底形状（可选）；新立牌 PNG 放 `src/assets/sprites/hero-<id>.png`（64×72、脚底 y=62）并加入 `UNIT_TEXTURES`。
4. 图标：`src/assets/icons/class-<id>.svg`、`skill-*.svg`（初始技能）、`fin-*.svg`（终结技）、`ult-*.svg`（大招）→ `src/ui/icons.ts` 映射 → 署名。
5. 技能：`skills.json` 为新职业补 2 个可学习技能（校验会检查）。测试同步 `data.test.ts`（职业数）、`classes.test.ts`、`skills.test.ts` 等断言。

### 新增卡牌

1. `src/core/cards.ts` 的 `CARDS` 增加对象（`id / name / desc / weight / maxStacks / rarity: common | rare | heal` 以及 `apply(run)`；注意 power 曲线，改修饰器时同步 `recalcMaxHp` 等）。
2. 图标：`src/assets/icons/card-<id>.svg` → `src/ui/icons.ts` 的 `CARD_ICON` → 署名。稀有度标签在 `src/ui/ui.ts` 的 `RARITY_LABEL` 与 `style.css` 的 `.pick-card.rarity-*`。
3. 单测：`cards.test.ts` 覆盖权重、上限、效果；改静态卡数量时注意 `rollCards` 测试与 `data.test`。

### 新增怪物

1. `src/core/enemies.ts` 的 `EnemyKindId` 联合类型加入 id，`ENEMIES` 校验列表同步；`src/data/enemies.json` 增加条目。
2. 贴图：新 PNG 放 `src/assets/sprites/enemy-<id>.png`（64×72、脚底 y=62，建议 32×32 原图 2 倍最近邻 + 程序化阴影），在 `BootScene.UNIT_TEXTURES` 注册并 preload；或在 `BootScene.drawEnemy` 加程序化兜底并保持 `bake` 的 key 规则。
3. 刷新：`src/core/spawn.ts` 的 `pickEnemyKind` 调整权重；行为若不同于现有「直线追踪 + 接触伤害」，在 `GameScene.updateEnemies` 中扩展（DoT / 减速 / 包围等通用字段可直接复用）。
4. 颜色 `color / colorDark` 用于死亡粒子与击杀特效；`size` 用于视觉档位（可自行扩展用途）。测试：`data.test.ts`、`spawn.test.ts` 可能需同步。

### 新增 / 修改地图

1. 编辑 `src/data/maps/dungeon-hall.json`：`rows` 每行等长，四周必须为 `#`；`spawn` 为 `[x, y]` 格坐标，出生点 3×3 内不能有 `#`、`P`、`~`、`S`；除边界外不存在被封死 / 不可达的非阻挡格（`data.test.ts` 会做全图连通性检查）。
2. 尺寸可以改（代码按 `setupView(map)` 自动推导），但注意 `RenderTexture` 显存随 `(w+h)×40 × (w+h)×20` 增长：48×48 已约 29.5 MB，再大要评估移动端。
3. 目前地图是静态 `import rawMap from "../data/maps/dungeon-hall.json"`（`GameScene.create`）；增加多地图时扩展为按选择加载，并保持 `parseMap` 校验与 `setupView`。

### 新增地形效果 / 粒子预设 / 图标

- **地形**：`core/terrain.ts` 扩展 `TileKind`、`CHAR_TO_KIND`、`terrainEffectAt`；`BootScene` 的 `TILE_PALETTE` 与 `drawTile` 增加对应颜色 / 装饰；`GameScene.bakeGround` 会自动烘焙；`data.test.ts` 的「地图包含全部 5 种特殊地形」断言按需更新；`syncHud` 的地形提示自动读取 `terrainEffectAt`。
- **粒子预设**：`scenes/particles.ts` 的 `ParticlePreset` 与 `PRESETS` 增加配置（贴图来自 `BootScene.drawFx` 的 `fx-particle` / `fx-shard` 或自行新增程序化贴图），保持 `maxParticles` 上限；调用用 `this.pf.burst / emit`。
- **图标**：见上；`icons.ts` 必须与实际文件同名导入，`?raw` 由 Vite 处理（TS 已带 `vite/client` 类型）。

## 常见坑

- **`setEmitterAngle({min,max})` 无效**：粒子 `angle` 以 `{min,max}` 初始化后在 `EmitterOp` 里属于随机区间方法，`setEmitterAngle` 只改 `current`。必须直接改 `emitter.ops.angle.start/end`（`ParticleFx` 已处理）。
- **粒子重新着色**：`setParticleTint(color)` 只影响之后发射的粒子（粒子在 `fire()` 时保存自己的 tint），可在同预设发射器上安全切换颜色；但不要改发射器其它 `onUpdate` 类属性（例如 `scale/alpha` 的 `{start,end}`）来“临时改效果”，那会影响已在场的粒子。
- **出生点与连通性**：地图改动后 `data.test.ts` 的 BFS 连通性、边界检查、3×3 出生安全很容易挂；生成新地图先跑 `npm test`。
- **地图尺寸常量**：不要再写死 `32×32` / `OFF_X = 1280`；统一走 `setupView(map)`。`toScreen()` 依赖 `OFF_X`，必须在 `create()` 的 `parseMap` 之后立即调用 `setupView`。
- **输入方向**：WASD 是屏幕方向，必须 `screenDirToWorld`；虚拟摇杆 `stickVec` 同样是屏幕向量。不要直接把屏幕向量当世界坐标用。
- **模式冻结**：`levelup / paused / dead` 时 `update()` 直接 return，所有计时器 / 冷却 / 粒子发射都冻结（粒子发射器自身仍由 Phaser 更新已存在粒子）。恢复必须 `resetStick()`；`openNextLevelUp`、`setPaused(true)`、`backToStart`、`die` 都要重置摇杆状态。
- **升级弹窗**：`onPickCard` 只接受 `offeredCards` 中的 id；连续升级由 `run.pendingLevelUps` 控制，`openNextLevelUp` 每弹一次先减 1，全部选完后才切回 `playing` 并加 0.35s 保护。动态技能卡在 `pickCard` 时才生成 `CardDef`，其 `id` 是 `skill-<skillId>`，`cardStacks` 记 1；不要往 `CARDS` 静态数组里塞动态技能卡。
- **冷却语义**：初始技能冷却吃 `attackSpeedMul`（`attackIntervalOf`），新技能只吃 `cooldownMul`（`skillCooldownTotal`），冲刺 / 大招冷却都吃 `cooldownMul`。大招增益 `ultTimer` 只对战士 / 猎人 / 潜行者 / 圣骑士生效；法师暴风雪、牧师神圣新星是瞬发，`ultTimer` 保持 0（`updateUltAura` 不会误发射）。
- **资源规则**：法师充能在 `castProjectile` 中 `consumeMageCharge` 并决定本次是否强化；不要在 `gainClassResource` 里给法师加资源。其它职业技能的资源增长只来自初始技能 / 受击 / 定时器，可学习技能**不**产生资源（避免套娃终结技）。
- **DoT 与击杀**：`updateEnemies` 里 DoT 致死会 `killEnemy(e); continue;`；DoT 伤害在 `e.hp` 上按 `dt` 连续结算，不产生受击闪白 / 飘字（设计如此）。`applyDot` / `applySlow` 都先判断 `e.active`。
- **子弹与地形**：`isBlockedPoint` 只检查弹体中心格，高速弹体在极低帧率下可能穿过 1 格薄墙（目前 `dt` 上限 0.05s、弹速 11–16 格/秒，单帧位移 < 0.8 格，正常不会穿；改更快弹速时注意）。弹体穿越特殊地形不销毁；爆炸在撞墙点也会触发。
- **升级选卡卡池**：`skillCardsFor(run)` 在每次 `eligibleCards` / `rollCards` / `pickCard` 时重新生成，别缓存；`pickCard` 对已学技能抛「未知卡牌」。
- **UI 生命周期**：`#ui` 初始 `pointer-events: none`，可交互控件必须显式 `pointer-events: auto`（`.overlay`、`button`、`.hud-pause-btn` 等已设）；HUD 技能栏只在技能集合变化时重建 DOM（`skillKey`），每个 tick 只改数字避免每帧重建。
- **测试数值**：不要依赖浮点精确相等（`90×1.15` 会得到 `103.4999…` → 四舍五入 103）；用 `toBeCloseTo` 或按实现公式断言。`data.test.ts` 与 `skills.test.ts` 对地图尺寸 / 技能数量有硬断言，改内容时同步改测试。
- **立牌 / 道具原点**：单位统一 64×72、脚底 y=62（`UNIT_ORIGIN_Y`）；石柱 64×120、脚底 y=104（`PROP_PILLAR_ORIGIN_Y`）。新增 PNG 不要改这两个约定，否则深度 / 脚底会错位。
- **构建产物体积**：业务 JS 约 170 KB（gzip 约 75 KB，含内联 SVG 与 PNG）；新增图标 / 图片注意不要引入大图（Vite 默认 <4 KB 内联为 data URL）；Phaser 单独分包约 1.48 MB（gzip 338 KB）。

## 调参入口

| 目标                                                             | 位置                                                                                                                                                                |
| ---------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 职业基础属性 / 初始技能（冷却、伤害、范围）/ 资源名称 / 大招冷却 | `src/data/classes.json`                                                                                                                                             |
| 职业被动 / 资源上限逻辑 / 经验曲线 / 升级回血 / 大招增益         | `src/core/run.ts`                                                                                                                                                   |
| 初始技能施放（cone / strike / projectile）与终结技、大招实现     | `src/scenes/GameScene.ts`（`castCone` / `castStrike` / `castProjectile` / `castFinisher` / `tryUlt`）                                                               |
| 可学习技能数据（冷却、伤害、减速、DoT、护盾、齐射、距离）        | `src/data/skills.json`；效果实现在 `GameScene.tryCastLearnable`                                                                                                     |
| 技能卡出现权重 / 卡池生成                                        | `src/core/cards.ts`（`skillCardsFor` 的 `weight = 11`、`eligibleCards`、`CARDS`）                                                                                   |
| 静态卡牌效果与上限                                               | `src/core/cards.ts` 的 `CARDS`                                                                                                                                      |
| 敌人属性                                                         | `src/data/enemies.json`                                                                                                                                             |
| 刷怪间隔 / 批量 / 血量与伤害成长 / 怪种权重                      | `src/core/spawn.ts` 的 `spawnTuning` / `pickEnemyKind`                                                                                                              |
| 地形效果（移速、跳伤、Boss 豁免）                                | `src/core/terrain.ts` 的 `terrainEffectAt`                                                                                                                          |
| 地图布局、出生点                                                 | `src/data/maps/dungeon-hall.json`（结构见 `terrain.parseMap`）                                                                                                      |
| 粒子预设（速度、寿命、缩放、重力、上限）                         | `src/scenes/particles.ts` 的 `PRESETS`；粒子贴图在 `BootScene.drawFx`                                                                                               |
| 等距投影 / 镜头缩放                                              | `src/core/iso.ts`（`ISO_K`）、`GameScene.updateZoom`                                                                                                                |
| 场景池上限 / 冲刺冷却 / 体力间隔                                 | `GameScene.ts` 顶部常量（`MAX_*`、`DASH_*`、`HUD_INTERVAL`、`FLOW_INTERVAL`、`TERRAIN_TICK`、`FX_COLOR`）、`run.ts` 的 `DASH_COOLDOWN` / `PRIEST_RESOURCE_INTERVAL` |
| 主题配色 / HUD 样式                                              | `src/style.css`、`src/ui/ui.ts` 模板                                                                                                                                |

## 测试清单

`npm test` 当前 12 个文件：

- `iso.test.ts`：投影、深度、屏幕↔世界方向、零向量
- `rng.test.ts`：种子复现、范围、洗牌、空 pick 抛错
- `terrain.test.ts`：地图解析 / 校验、出生点安全、5 种地形效果与 Boss 豁免、真实地图可解析
- `collision.test.ts`：阻挡判定、逐轴滑动、边界拦截
- `flowField.test.ts`：绕过竖墙的 BFS 距离、不可达目标不更新、沿梯度抵达玩家、同格直线靠近
- `classes.test.ts`：6 职业字段、法师充能序列、通用资源增长 / 清零
- `skills.test.ts`：12 个技能数据、每职业 2 个、字段合法、初始技能冷却已拉长、学习 / 冷却缩减、技能卡池出现 / 移除 / 不重复
- `run.test.ts`：各职业被动与初始面板、经验曲线与连续升级、上限 / 回血、受击 / 护盾 / 大招增益
- `cards.test.ts`：静态卡唯一性与权重、抽取不放回、满层排除、各修饰器生效、体质 / 疗伤即时效果、池子不足时返回剩余（含动态技能卡）
- `spawn.test.ts`：间隔递减有下限、批量有界、成长倍率、40 秒前无重型怪、怪种集合
- `combat.test.ts`：强制暴击、暴击率叠加与夹紧、同种子可复现
- `data.test.ts`：真实地图 48×48 / 边界 / 3×3 出生安全 / 全图连通 / 5 种特殊地形、职业与敌人数据、刷怪有界

新增逻辑请按所在域补测试；场景层（Phaser）代码不写单测，但其中可抽出的数值计算（如平衡公式）尽量放回 `core/` 并测试。

## 后续路线（按 PRD，尚未做）

1. Boss（3 / 6 / 9 分钟）与精英词缀、事件波、地形事件、威胁等级。
2. 觉醒 / 进化（技能满级质变）、稀有卡 / 诅咒卡、更多的静态卡与卡牌种类。
3. 局外成长：钱包、11 项升级、职业 / 地图解锁、成就、图鉴、`localStorage` 存档与迁移。
4. 多地图模板（熔岩工坊 / 冰霜墓穴）、可破坏物（木桶 / 墓碑 / 宝箱）。
5. 音效与音乐（WebAudio 程序化合成优先）、移动端触控手感、低端设备降档（DPR / 粒子数量 / 减少 RT 尺寸或降低 `ISO_K`）。
6. 若升级真 3D：替换渲染层，保留 `core/` 规则与 `RunState`（当前等距投影不与规则耦合）。

素材与参考项目的新增、许可核对与接入规范见 [`REFERENCES.md`](REFERENCES.md)。
