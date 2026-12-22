# 暮潮幸存者 · Duskswarm

45° 俯视暗黑地牢割草肉鸽。选一个魔兽式职业，在秘境里自动施法、走位读地形、抽卡升级，顶住潮水般的怪物。

纯前端单机网页游戏：Phaser 3 + TypeScript + Vite + Vitest，无后端。玩法骨架脱胎于 BulletSwarm，职业原型参照《魔兽世界》，视觉走抽象几何的 2.5D 等距风。

## 快速开始

```bash
npm install
npm run dev          # http://127.0.0.1:5173
npm test             # vitest 单元测试
npm run lint         # eslint 检查 src
npm run build        # tsc --noEmit + vite build
npm run format       # prettier 格式化
npm run format:check # 格式门禁
```

## 当前进度：P0 垂直切片（可玩原型）

已实现：

- **45° 等距投影**：2:1 菱形等距（`sx=(x-y)·K`、`sy=(x+y)·K/2 - z·K`），地面一次性烘焙到 RenderTexture，单位按 `x+y` 深度排序，脚底阴影烘焙进贴图。
- **48×48 地牢大厅地图**（种子可复现）：中央大厅四面闸门 + 四角房间 / 走廊 + 46 根石柱立牌（按深度排序）、岩浆 / 冰面 / 毒沼 / 草丛 / 加速符文；静态网格碰撞 + 流场寻路（BFS，48×48 距离场）。
- **6 个职业**（战士 / 法师 / 猎人 / 潜行者 / 牧师 / 圣骑士），各有：
  - 初始自动技能（顺劈斩 / 火球术 / 奥术射击 / 影袭 / 惩击 / 十字军打击），冷却已拉长到 1.1–2.2 秒，单次伤害相应提高
  - 职业资源与自动终结技（怒气→旋风斩、奥术充能→炎爆术、集中值→多重射击、连击点→剔骨、神圣能量→治疗术、圣能→奉献）
  - 主动大招（盾墙 / 暴风雪 / 狂野怒火 / 剑刃乱舞 / 神圣新星 / 复仇之怒）
  - 职业被动（写进修饰器）
  - **2 个可学习新技能**（升级时以「新技能」卡出现，学会后自动施放；冷却 2.4–8 秒，HUD 底部显示技能图标与冷却）：
    - 战士：冲锋（突进 AOE）、雷霆一击（周围 AOE + 减速）
    - 法师：寒冰箭（减速弹）、冰霜新星（周围 AOE + 减速）
    - 猎人：毒蛇钉刺（持续伤害）、乱射（7 箭扇形齐射）
    - 潜行者：刀扇（周围 AOE）、暗影步（瞬步 AOE）
    - 牧师：暗言术·痛（持续伤害弹）、真言术·盾（自动护盾）
    - 圣骑士：审判（爆炸战锤）、神圣之盾（AOE + 护盾）
- **割草战斗**：自动索敌、近战扇形、短程突刺、投射物与 AOE 爆炸、持续区域（暴风雪 / 奉献）、暴击与伤害飘字、受击闪白、屏震、顿挫反馈。
- **粒子特效**：`src/scenes/particles.ts` 基于 Phaser 内置粒子系统的 `ParticleFx`，7 种预设（spark / ember / shard / smoke / ice / heal / trail）。顺劈斩与十字军打击带方向性火星、火球带拖尾与爆炸余烬、暴风雪与奉献持续飘落冰晶/圣光、大招带光环粒子、击杀掉落碎片、拾取金币冒金色星点、弹道自动拖尾；每种预设复用一个发射器，已发射粒子的颜色互不影响。
- **成长循环**：金币 = 经验，磁吸拾取；升级弹出四选一（13 张通用卡：锋刃 / 急速 / 技能精进 / 体质 / 疾行 / 精准 / 致命 / 扩张 / 磁力 / 学识 / 疾风 / 再生 / 疗伤 + 当前职业未学会的 2 张「新技能」卡；技能卡学会后从卡池移除）。
- **3 种小怪**（骷髅兵、地狱犬、憎恶）与随时间加速的刷怪节奏（间隔缩短、批量增加、血量与伤害成长、40 秒后出现重型怪）。
- **冲刺**（短暂无敌 + 冷却）、**暂停**（Esc / P / 按钮）、**死亡结算与重开**、切后台自动暂停。
- **操作**：WASD / 方向键（屏幕方向自动映射到等距世界）、空格冲刺、Q / E 大招、数字键 1/2/3 选卡、Esc 暂停；支持鼠标 / 触屏按住画布拖出虚拟摇杆。
- **美术与图标**：
  - 地砖、英雄立牌、特效与兜底贴图由 `BootScene` 用 Graphics 运行时生成
  - 敌人立牌（骷髅兵 / 地狱犬 / 憎恶）使用 Dungeon Crawl Stone Soup tiles（CC0，`src/assets/sprites/`）
  - 英雄立牌（6 职业）与石柱立牌使用 0x72 · 16×16 DungeonTileset II（CC0，`src/assets/sprites/`），带脚底阴影与职业色脚环
  - 职业 / 技能 / 终结技 / 大招 / 卡牌 / 冲刺图标使用 game-icons.net（CC BY 3.0，`src/assets/icons/`，已改色为 currentColor）
  - 全部外部素材的来源、作者与许可记录在 `THIRD_PARTY_NOTICES.md`

尚未实现（后续阶段）：

- 精英与词缀、Boss（3 / 6 / 9 分钟）、事件波、威胁等级
- 觉醒 / 进化、稀有卡与诅咒卡、卡池按职业分化、重抽
- 多张地图模板（熔岩工坊、冰霜墓穴）与可破坏物（木桶、墓碑、宝箱）
- 局外成长（钱包、11 项升级、职业 / 地图解锁、成就、图鉴）与存档
- 音效（WebAudio 程序化合成）与音乐
- 移动端细节（安全区、触控手感）与真机性能降档（DPR 降档）

## 操作

| 操作 | 桌面               | 移动端                     |
| ---- | ------------------ | -------------------------- |
| 移动 | WASD / 方向键      | 按住画布空白处拖出虚拟摇杆 |
| 冲刺 | 空格               | 右下「冲」按钮             |
| 大招 | Q / E / 点击按钮   | 右下大招按钮               |
| 选卡 | 点击或 1 / 2 / 3   | 点击                       |
| 暂停 | Esc / P / 暂停按钮 | 「暂停」按钮               |

## 目录结构

```
src/
  main.ts                 入口：创建 Phaser.Game、注册 BootScene + GameScene
  style.css               DOM 覆盖层样式（开始页 / HUD / 升级 / 暂停 / 结算）
  core/                   纯逻辑（不依赖 Phaser，全部有 Vitest 覆盖）
    iso.ts                等距投影、深度、屏幕↔世界方向映射
    rng.ts                种子随机数（mulberry32）
    terrain.ts            图块类型、地图解析与出生点安全校验、地形效果
    collision.ts          阻挡格碰撞与沿墙滑动
    flowField.ts          BFS 流场寻路（随地图尺寸自适应，当前 48×48）
    classes.ts            职业数据（classes.json）与资源规则
    enemies.ts            敌人数据（enemies.json）
    spawn.ts              刷怪节奏与怪种权重
    run.ts                单局状态、经验升级、修饰器、职业被动、大招增益、受伤 / 护盾
    cards.ts              升级卡池与抽取
    combat.ts             伤害与暴击
    skills.ts             可学习技能数据（skills.json）与学习 / 冷却规则
  scenes/
    BootScene.ts          加载 CC0 立牌 + Graphics 生成图块 / 兜底立牌 / 特效与粒子贴图
    GameScene.ts          等距渲染、战斗编排、输入、spawn、掉落、升级、特效、HUD 同步
    particles.ts          ParticleFx：Phaser 粒子系统封装（预设 / 颜色 / 方向 / 拖尾）
  ui/
    ui.ts                  DOM 界面（开始页、HUD、升级选卡、暂停、结算、虚拟摇杆）
    icons.ts               图标 raw SVG 导入与映射（职业 / 技能 / 卡牌 / 冲刺）
  assets/
    icons/*.svg            50 个 game-icons 图标（CC BY 3.0，已处理）
    sprites/               CC0 立牌：enemy-*.png（DCSS）、hero-*.png / prop-pillar.png（0x72）
  data/
    classes.json          6 职业数据（初始技能 / 资源 / 大招）
    skills.json           12 个可学习技能（每职业 2 个）
    enemies.json          小怪数据
    maps/dungeon-hall.json 地牢大厅地图（48×48）
docs/PRD.md               产品需求文档 v1.0
THIRD_PARTY_NOTICES.md    第三方素材与许可声明
REFERENCES.md             可用美术资源与参考项目清单
```

## 验收

- `npm test` / `npm run lint` / `npm run build` / `npm run format:check` 全部零错误。
- 默认不开浏览器做验收：逻辑（投影、碰撞、流场、地形、职业资源、抽卡、刷怪、经验）全部由 Vitest 纯逻辑测试覆盖；只有镜头、打击感等必须人工试玩确认。
- 调试入口：浏览器控制台 `window.__DUSKSWARM__` 为 Phaser.Game 实例。

更多设计细节见 [docs/PRD.md](docs/PRD.md)；可用素材、参考项目与许可说明见 [REFERENCES.md](REFERENCES.md) 和 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。
