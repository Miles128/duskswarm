# 可用美术资源与参考项目

本文档记录《暮潮幸存者 / Duskswarm》可以使用（或已经使用）的开放许可美术资源，以及可参考的开源项目。
**新增素材或借鉴代码前请先读本文件与 [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md)。**

- 已接入素材的署名与逐文件清单：`THIRD_PARTY_NOTICES.md`
- 游戏设计文档：`docs/PRD.md`
- 工程约定：`AGENTS.md`

## 许可速查

| 许可                               | 能否用于本项目            | 义务                                                                     |
| ---------------------------------- | ------------------------- | ------------------------------------------------------------------------ |
| CC0 1.0                            | ✅ 可改、可商用、可再分发 | 无（建议在 README 致谢）                                                 |
| CC BY 3.0 / 4.0                    | ✅                        | 必须署名作者、标注许可、注明是否修改；写入 `THIRD_PARTY_NOTICES.md`      |
| MIT / ISC / BSD / Apache-2.0       | ✅ 代码可复用             | 保留版权与许可声明                                                       |
| OFL-1.1                            | ✅ 字体                   | 随包附带许可，不改字体名                                                 |
| CC BY-SA / GPL / AGPL / LGPL       | ❌ 不复制进本仓库         | 仅可阅读学习设计思路，代码与美术都不要拷                                 |
| 无 `LICENSE` 的仓库 / 官方商业素材 | ❌                        | 默认保留所有权利；暴雪（WoW / 暗黑）官方模型、图标、原画、音乐一律不可用 |

---

## 一、美术资源

### 已接入（v0 当前状态）

| 资源                               | 许可                                                                        | 已用内容（→ 仓库文件）                                                                                                                                                                              | 原始来源                                                                                                                                                                                          | 处理方式                                                                                                                                                            |
| ---------------------------------- | --------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Dungeon Crawl Stone Soup tiles** | CC0 1.0（多数 tiles；所选文件均不在 `TILES_UNDER_UNKNOWN_LICENSE.md` 清单） | 骷髅兵 `mon/undead/skeletons/skeleton_humanoid_large.png` → `src/assets/sprites/enemy-slime.png`；地狱犬 `mon/animals/hell_hound.png` → `enemy-runner.png`；憎恶 `mon/ogre.png` → `enemy-brute.png` | 上游 `crawl/crawl` 的 `crawl-ref/source/rltiles/`；素材快照仓库 <https://github.com/crawl/tiles>                                                                                                  | 最近邻放大 2 倍（地狱犬 1.9 倍），叠加程序化脚底阴影，统一为 64×72、脚底 y=62 的立牌                                                                                |
| **0x72 · 16×16 DungeonTileset II** | CC0 1.0（作者 Robert Norenberg 声明可自由使用 / 修改 / 商用）               | 6 个英雄立牌 `hero-{warrior,mage,hunter,rogue,priest,paladin}.png`；石柱道具 `prop-pillar.png`                                                                                                      | 原始发布 <https://0x72.itch.io/dungeontileset-ii>；本次获取镜像 <https://github.com/Tiddybub/2d-assets/tree/main/fantasy/0x72-dungeon-tileset-ii>（`frames/` 逐帧目录，含 v1.7 整图与墙地砖图集） | 角色帧逐帧映射见 `THIRD_PARTY_NOTICES.md`；最近邻放大（角色 2 倍、天使 3 倍），叠加脚底阴影与职业色脚环；石柱裁掉透明边后放大 2 倍加阴影，输出 64×120（脚底 y=104） |
| **game-icons.net**                 | CC BY 3.0（部分 Public Domain）                                             | 50 个单色 SVG 图标 → `src/assets/icons/*.svg`：职业 6、初始技能 6、终结技 6、大招 6、可学习技能 12、卡牌 13、冲刺 1                                                                                 | <https://game-icons.net/> · 仓库 <https://github.com/game-icons/icons>                                                                                                                            | 删除黑色方形背景、填充改为 `currentColor`、重命名；逐图标作者与链接见 `THIRD_PARTY_NOTICES.md`；通过 Vite `?raw` 内联到 `src/ui/icons.ts`                           |

### 可直接接入（候选，尚未使用）

| 资源                              | 许可                          | 可补充什么                                                                                                                                                                                                              | 获取 / 注意                                                                                                                                                                                                                                                                                                      |
| --------------------------------- | ----------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Kenney**（kenney.nl）           | CC0 1.0                       | 2:1 等距地砖 / 墙、柱子、木桶、箱子、楼梯、道具；UI 图标；Impact / Interface Sounds 音效                                                                                                                                | <https://kenney.nl/assets>；重点看 `Isometric Dungeon Tiles`、`Isometric Miniature Dungeon`（约 70 个精灵）、`Tiny Dungeon`、`Roguelike/RPG Pack`、`UI Pack`、`Impact Sounds`、`Interface Sounds`。无官方高星 GitHub 仓库，直接官网下载；也可从 `Tiddybub/2d-assets` 的 `fantasy/isometric-miniature-dungeon` 取 |
| **0x72 DungeonTileset II 其余帧** | CC0 1.0                       | 怪物（`skelet`、`big_zombie`、`imp`、`goblin`、`ogre`、`big_demon`、`lizard_*` 等）、武器 `weapon_*.png`、`skull.png`、`coin_anim_*`、`chest_*_open_anim_*`、`flask_*`、`doors_*`、`floor_*`、`wall_*`、`wall_banner_*` | 同一镜像的 `frames/` 与 `atlas_*` 图集；适合做掉落物、可破坏木桶 / 宝箱、Boss 与地牢道具，风格与现有英雄 / 敌人一致，**优先选它**                                                                                                                                                                                |
| **Tabler Icons**                  | MIT                           | HUD / 设置界面小图标（暂停、音量、时钟、金币等）                                                                                                                                                                        | <https://github.com/tabler/tabler-icons>（7000+ SVG）                                                                                                                                                                                                                                                            |
| **Lucide**                        | ISC                           | 同上的备选 UI 图标                                                                                                                                                                                                      | <https://github.com/lucide-icons/lucide>；与 Tabler 二选一，别混用风格                                                                                                                                                                                                                                           |
| **DiceBear**                      | MIT（各头像风格许可单独标注） | 职业 / NPC 头像（如果后续加局外或对话界面）                                                                                                                                                                             | <https://github.com/dicebear/dicebear>；使用前确认所用风格许可                                                                                                                                                                                                                                                   |
| **字体**                          | OFL-1.1                       | 像素字体（例如 `fusion-pixel.woff2`，已按文案子集化约 45 KB）                                                                                                                                                           | 当前项目用系统字体栈；若切像素字体，需要中文子集化并随包附带 OFL 许可                                                                                                                                                                                                                                            |

### 素材索引站（找新素材时先查许可）

- [Tiddybub/2d-assets](https://github.com/Tiddybub/2d-assets)：按题材整理的 CC0 2D 素材库（本项目的 0x72 与 Kenney 等素材即由此索引）。
- [TMHSDigital/Free-Game-Dev-Assets](https://github.com/TMHSDigital/Free-Game-Dev-Assets)：免费游戏素材目录与许可记录。
- [OpenGameArt](https://opengameart.org/)：只筛 CC0；CC-BY-SA / GPL 的素材包不要拿。

### 明确不可用

- **暴雪官方素材**：WoW / 暗黑的模型、图标、原画、音乐、字体（版权，永不使用）。
- **GPL / AGPL / CC-BY-SA 传染性许可**：LPC（Liberated Pixel Cup）、Flare（代码 GPL，美术 CC-BY-SA）、Cataclysm-DDA（CC-BY-SA）、Shattered Pixel Dungeon（GPLv3）、OpenDiablo2（GPL-3.0）、DevilutionX、TrinityCore / AzerothCore（GPL-2.0）、Veloren（GPL-3.0 + CC-BY-SA）、BrogueCE 等 —— 只能读设计思路，不能拷代码 / 美术。
- **没有 `LICENSE` 的仓库**：默认保留所有权利（例如部分 AI 生成的游戏仓库、素材包）。
- **AI 生成的“美术”**：版权归属不清晰；`novaki-ai/strike-twice` 等只能参考代码结构，不要取用生成图片。

### 本项目素材接入规范

| 规范     | 内容                                                                                                                                                                                |
| -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 存放位置 | `src/assets/icons/*.svg`（图标）、`src/assets/sprites/*.png`（立牌 / 道具）；不要放 `public/`（当前全部走 Vite 导入，小文件会被内联）                                               |
| 立牌规范 | 单位贴图 64×72，脚底（阴影中心）`y=62`，原点 `(0.5, 62/72)`；石柱道具 64×120、脚底 `y=104`（`PROP_PILLAR_ORIGIN_Y`）；像素素材用最近邻缩放并设 `Phaser.Textures.FilterMode.NEAREST` |
| 地砖规范 | 当前地砖由程序化 80×40 菱形贴图烘焙到 `RenderTexture`（宽 `(map.w+map.h)×40`、高一半）；如换等距图块需保持同一菱形比例并重新校验地图尺寸                                            |
| 加载方式 | `BootScene.preload()` 里 `this.load.image(key, url)`；已存在同名纹理时代码会自动跳过程序化绘制（程序化兜底保留）                                                                    |
| 图标方式 | 单色 SVG、去掉背景、`fill="currentColor"`；`src/ui/icons.ts` 用 `?raw` 导入后经 `icon()` 注入 DOM                                                                                   |
| 许可记录 | 所有外部素材必须写入 `THIRD_PARTY_NOTICES.md`（来源、作者、许可、修改说明、本仓库文件名）；CC-BY 必须逐条列作者与来源页                                                             |
| 体积预算 | 单张位图 ≤ 100 KB；素材总量控制在 1.5 MB 内；优先取子集而不是整包放进仓库                                                                                                           |

---

## 二、可参考的开源项目

> 参考原则：**设计思路可以学，代码只在许可允许时复制并保留声明；GPL/AGPL 代码只读不抄。**
> 星数为 2026-12 左右的量级，仅用于判断社区验证程度。

### 玩法 / 架构 / 生产流程

| 项目                                                                                          | 许可                           | 参考什么                                                                            | 与本项目的关系                                              |
| --------------------------------------------------------------------------------------------- | ------------------------------ | ----------------------------------------------------------------------------------- | ----------------------------------------------------------- |
| **BulletSwarm**（自有项目，`~/Documents/My Projects/BulletSwarm`）                            | 自有                           | 四选一升级、武器三轨 / 进化、局外成长、威胁等级、Boss 与事件节奏、对象池 / 空间哈希 | 本项目玩法的直接来源；数值与设计可回查，但代码已独立重写    |
| [novaki-ai/strike-twice](https://github.com/novaki-ai/strike-twice)                           | MIT                            | AI 一次生成的俯视角动作 roguelite：循环结构、系统边界、隐藏测试写法                 | 低星但最贴题；只借代码结构，不拿 AI 生成美术                |
| [liyupi/binding-of-isaac-webgame](https://github.com/liyupi/binding-of-isaac-webgame)         | MIT                            | 零依赖 Canvas 俯视角肉鸽：全代码绘制、道具 / Boss 数据组织                          | 可借绘制与数据结构思路；与本项目“程序化 + 开放素材”路线一致 |
| [OutThisLife/azeroth-survivors-re](https://github.com/OutThisLife/azeroth-survivors-re)       | Apache-2.0（Rust + Bevy）      | WoW 主题与幸存者玩法的结合：职业 / 技能 / 资源的表现方式                            | 只作设计参考，非 Web 技术栈                                 |
| [00-Evan/shattered-pixel-dungeon](https://github.com/00-Evan/shattered-pixel-dungeon)         | GPLv3                          | 移动端轻量 roguelike 的系统克制、单局节奏、操作简化                                 | 仅设计参考；代码与美术不可用                                |
| [crawl/crawl](https://github.com/crawl/crawl)                                                 | GPLv2+（代码）；tiles 多数 CC0 | 怪物 / 法术 / 物品分类体系；tiles 素材库（见上）                                    | 美术可用（CC0 子集），代码只读                              |
| [mshumer/Claude-of-Duty](https://github.com/mshumer/Claude-of-Duty)                           | MIT（约 3.5k★）                | AI 生成的 Three.js FPS：零外部资源下的程序化贴图 / 材质 / 物理分层                  | 学“程序化资源 + 模块拆分”，本项目暂不需要 3D 部分           |
| [Kevin-Liu-01/Claude-of-Tanks](https://github.com/Kevin-Liu-01/Claude-of-Tanks)               | MIT                            | TypeScript + Vite + Three.js 的 AI 生成载具对战                                     | 同技术栈（TS/Vite）的参考                                   |
| [achimala/TheLongSilence](https://github.com/achimala/TheLongSilence)                         | MIT                            | Claude Opus 生成的原生 JS 浏览器游戏                                                | 轻量单页游戏结构参考                                        |
| [majidmanzarpour/threejs-game-skills](https://github.com/majidmanzarpour/threejs-game-skills) | MIT                            | Three.js 浏览器游戏的玩法 / 打磨规范（AI 生产技能库）                               | 若未来做真 3D 或扩展 AI 工作流时读                          |
| [Donchitos/Claude-Code-Game-Studios](https://github.com/Donchitos/Claude-Code-Game-Studios)   | 见仓库                         | 多 agent 游戏开发工作流与分工                                                       | 生产流程参考，不是游戏代码                                  |
| [op7418/guizang-game-skill](https://github.com/op7418/guizang-game-skill)                     | AGPL-3.0                       | 中文 3D 动作游戏 AI 生成流程与可玩 demo                                             | 许可为 AGPL，只读思路                                       |

### 引擎 / 工具 / 算法（按需取用）

| 项目                                                                                                                                                              | 许可         | 用途                                     | 当前是否需要                                                    |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------ | ---------------------------------------- | --------------------------------------------------------------- |
| [phaserjs/phaser](https://github.com/phaserjs/phaser)（3.90）                                                                                                     | MIT          | 渲染、输入、相机、内置粒子系统           | **已使用**                                                      |
| [ondras/rot.js](https://github.com/ondras/rot.js)                                                                                                                 | BSD-3-Clause | 可种子随机数、BFS / Dijkstra 寻路、FOV   | 我们的流场 / RNG 已自写；后续需要复杂寻路时可参考，注意保留声明 |
| [davidbau/seedrandom](https://github.com/davidbau/seedrandom)                                                                                                     | MIT          | 确定性随机数                             | 不需要（`src/core/rng.ts` 的 mulberry32 已够用）                |
| [jwagner/simplex-noise.js](https://github.com/jwagner/simplex-noise.js)                                                                                           | MIT          | 单纯形噪声                               | 可选：程序化地图装饰 / 纹理时                                   |
| [pmndrs/react-three-fiber](https://github.com/pmndrs/react-three-fiber) / [drei](https://github.com/pmndrs/drei) / [three.js](https://github.com/mrdoob/three.js) | MIT          | 若未来升级为真 3D / 斜 45° 3D            | 当前走 2.5D 等距投影，不需要                                    |
| [BabylonJS/Babylon.js](https://github.com/BabylonJS/Babylon.js)                                                                                                   | Apache-2.0   | 备选 3D 引擎                             | 不需要                                                          |
| [dimforge/rapier](https://github.com/dimforge/rapier)                                                                                                             | Apache-2.0   | 真物理引擎（胶囊角色 / 击退 / 动态障碍） | 不需要（当前是自写网格碰撞）                                    |
| [Mugen87/yuka](https://github.com/Mugen87/yuka)                                                                                                                   | MIT          | 游戏 AI：转向、感知、状态机、导航网格    | 可选：怪物行为复杂化时                                          |
| [rexrainbow/phaser3-rex-plugins](https://github.com/rexrainbow/phaser3-rex-plugins)                                                                               | MIT          | Phaser 生态 UI / Board / 寻路等插件      | 按需单文件摘取，目前未引入                                      |
| [colyseus/colyseus](https://github.com/colyseus/colyseus)                                                                                                         | MIT          | 联机房间服务器框架                       | 未来联机时再评估；当前纯单机                                    |
| [pmndrs/racing-game](https://github.com/pmndrs/racing-game)                                                                                                       | MIT          | 开源 3D 浏览器游戏架构参考               | 若未来做真 3D                                                   |

### 商业轻量肉鸽（闭源，只参考玩法与节奏，不可复用素材 / 代码）

- **Vampire Survivors / Brotato / Megabonk / 20 Minutes Till Dawn / Halls of Torment / Thronefall** 等：
  - 借鉴：短局时长、前 30 秒开打、升级频率、清屏反馈、单局质变节点、移动端单手可玩。
  - 不借鉴：其美术、音乐、具体文案与数值表。

---

## 三、把新资源 / 参考落地的步骤

1. **确认许可**：CC0 / CC-BY / MIT / ISC / BSD / Apache-2.0 才进入清单；不确定就当成不可用。
2. **只取需要的子集**：优先复制少量文件而不是整包；图片按 `AGENTS.md` 的立牌 / 地砖规范处理。
3. **登记**：在 `THIRD_PARTY_NOTICES.md` 追加来源、作者、许可、修改说明、本仓库文件名；在本文档对应的表格里更新状态（已接入 / 候选）。
4. **接入代码**：
   - 立牌 / 道具：放 `src/assets/sprites/` → `BootScene.preload()` 加载 → 在 `GameScene` 对应池 / 构建函数里使用；
   - 图标：放 `src/assets/icons/` → `src/ui/icons.ts` 导入并加入映射（`CLASS_ICON` / `SKILL_ICON` / `CARD_ICON` 等）；
   - 新技能图标同时需要在 `skills.json` 与 `THIRD_PARTY_NOTICES.md` 中登记。
5. **验收**：`npm test` / `npm run lint` / `npm run build` / `npm run format:check` 全绿；必要时用 `npm run dev` 由用户人工查看画面（默认不开浏览器验收）。
