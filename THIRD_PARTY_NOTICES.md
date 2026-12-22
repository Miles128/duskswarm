# 第三方资源与许可声明（THIRD_PARTY_NOTICES）

本项目使用的外部美术资源与依赖库如下。所有素材均只取所需子集并记录在此；如后续新增素材，请同步更新本文件。

## 1. Game Icons（CC BY 3.0）

- 来源：<https://game-icons.net/> · 仓库：<https://github.com/game-icons/icons>
- 许可：[Creative Commons Attribution 3.0 Unported (CC BY 3.0)](https://creativecommons.org/licenses/by/3.0/)
- 修改：删除图标自带的黑色方形背景；将前景填充改为 `currentColor` 以便界面按主题染色；重命名为本项目使用的文件名。
- 文件位置：`src/assets/icons/*.svg`（共 50 个：职业 6、初始技能 6、终结技 6、大招 6、可学习技能 12、卡牌 13、冲刺 1）

| 本项目文件                  | 原图标             | 作者                                | 来源页                                                       |
| --------------------------- | ------------------ | ----------------------------------- | ------------------------------------------------------------ |
| `class-warrior.svg`         | `crossed-swords`   | lorc（game-icons.net 贡献者）       | <https://game-icons.net/1x1/lorc/crossed-swords.html>        |
| `class-mage.svg`            | `wizard-staff`     | lorc（game-icons.net 贡献者）       | <https://game-icons.net/1x1/lorc/wizard-staff.html>          |
| `class-hunter.svg`          | `bow-arrow`        | delapouite（game-icons.net 贡献者） | <https://game-icons.net/1x1/delapouite/bow-arrow.html>       |
| `class-rogue.svg`           | `cloak-dagger`     | lorc（game-icons.net 贡献者）       | <https://game-icons.net/1x1/lorc/cloak-dagger.html>          |
| `class-priest.svg`          | `holy-symbol`      | lorc（game-icons.net 贡献者）       | <https://game-icons.net/1x1/lorc/holy-symbol.html>           |
| `class-paladin.svg`         | `checked-shield`   | lorc（game-icons.net 贡献者）       | <https://game-icons.net/1x1/lorc/checked-shield.html>        |
| `skill-cleave.svg`          | `quick-slash`      | lorc（game-icons.net 贡献者）       | <https://game-icons.net/1x1/lorc/quick-slash.html>           |
| `skill-fireball.svg`        | `fireball`         | lorc（game-icons.net 贡献者）       | <https://game-icons.net/1x1/lorc/fireball.html>              |
| `skill-arcane-shot.svg`     | `arrow-flights`    | lorc（game-icons.net 贡献者）       | <https://game-icons.net/1x1/lorc/arrow-flights.html>         |
| `skill-shadow-strike.svg`   | `backstab`         | lorc（game-icons.net 贡献者）       | <https://game-icons.net/1x1/lorc/backstab.html>              |
| `skill-smite.svg`           | `glowing-hands`    | lorc（game-icons.net 贡献者）       | <https://game-icons.net/1x1/lorc/glowing-hands.html>         |
| `skill-crusader-strike.svg` | `sword-brandish`   | delapouite（game-icons.net 贡献者） | <https://game-icons.net/1x1/delapouite/sword-brandish.html>  |
| `fin-whirlwind.svg`         | `whirlwind`        | lorc（game-icons.net 贡献者）       | <https://game-icons.net/1x1/lorc/whirlwind.html>             |
| `fin-pyroblast.svg`         | `fire-spell-cast`  | delapouite（game-icons.net 贡献者） | <https://game-icons.net/1x1/delapouite/fire-spell-cast.html> |
| `fin-multishot.svg`         | `target-arrows`    | lorc（game-icons.net 贡献者）       | <https://game-icons.net/1x1/lorc/target-arrows.html>         |
| `fin-eviscerate.svg`        | `stiletto`         | lorc（game-icons.net 贡献者）       | <https://game-icons.net/1x1/lorc/stiletto.html>              |
| `fin-heal.svg`              | `regeneration`     | sbed（game-icons.net 贡献者）       | <https://game-icons.net/1x1/sbed/regeneration.html>          |
| `fin-consecration.svg`      | `beams-aura`       | lorc（game-icons.net 贡献者）       | <https://game-icons.net/1x1/lorc/beams-aura.html>            |
| `ult-shield-wall.svg`       | `winged-shield`    | lorc（game-icons.net 贡献者）       | <https://game-icons.net/1x1/lorc/winged-shield.html>         |
| `ult-blizzard.svg`          | `snowflake-1`      | lorc（game-icons.net 贡献者）       | <https://game-icons.net/1x1/lorc/snowflake-1.html>           |
| `ult-wild-fury.svg`         | `wolf-howl`        | lorc（game-icons.net 贡献者）       | <https://game-icons.net/1x1/lorc/wolf-howl.html>             |
| `ult-blade-flurry.svg`      | `spinning-sword`   | lorc（game-icons.net 贡献者）       | <https://game-icons.net/1x1/lorc/spinning-sword.html>        |
| `ult-holy-nova.svg`         | `bright-explosion` | lorc（game-icons.net 贡献者）       | <https://game-icons.net/1x1/lorc/bright-explosion.html>      |
| `ult-avenging-wrath.svg`    | `angel-wings`      | lorc（game-icons.net 贡献者）       | <https://game-icons.net/1x1/lorc/angel-wings.html>           |
| `card-blade.svg`            | `broadsword`       | lorc（game-icons.net 贡献者）       | <https://game-icons.net/1x1/lorc/broadsword.html>            |
| `card-haste.svg`            | `wingfoot`         | lorc（game-icons.net 贡献者）       | <https://game-icons.net/1x1/lorc/wingfoot.html>              |
| `card-focus.svg`            | `upgrade`          | delapouite（game-icons.net 贡献者） | <https://game-icons.net/1x1/delapouite/upgrade.html>         |
| `card-vitality.svg`         | `health-increase`  | sbed（game-icons.net 贡献者）       | <https://game-icons.net/1x1/sbed/health-increase.html>       |
| `card-swift.svg`            | `sprint`           | lorc（game-icons.net 贡献者）       | <https://game-icons.net/1x1/lorc/sprint.html>                |
| `card-precise.svg`          | `on-target`        | lorc（game-icons.net 贡献者）       | <https://game-icons.net/1x1/lorc/on-target.html>             |
| `card-lethal.svg`           | `sword-wound`      | lorc（game-icons.net 贡献者）       | <https://game-icons.net/1x1/lorc/sword-wound.html>           |
| `card-expanse.svg`          | `aura`             | lorc（game-icons.net 贡献者）       | <https://game-icons.net/1x1/lorc/aura.html>                  |
| `card-magnet.svg`           | `magnet`           | lorc（game-icons.net 贡献者）       | <https://game-icons.net/1x1/lorc/magnet.html>                |
| `card-scholar.svg`          | `open-book`        | lorc（game-icons.net 贡献者）       | <https://game-icons.net/1x1/lorc/open-book.html>             |
| `card-wind.svg`             | `hourglass`        | lorc（game-icons.net 贡献者）       | <https://game-icons.net/1x1/lorc/hourglass.html>             |
| `card-regen.svg`            | `heart-beats`      | delapouite（game-icons.net 贡献者） | <https://game-icons.net/1x1/delapouite/heart-beats.html>     |
| `card-heal.svg`             | `healing`          | delapouite（game-icons.net 贡献者） | <https://game-icons.net/1x1/delapouite/healing.html>         |
| `ui-dash.svg`               | `run`              | lorc（game-icons.net 贡献者）       | <https://game-icons.net/1x1/lorc/run.html>                   |

| `skill-charge.svg` | `charging-bull` | delapouite（game-icons.net 贡献者） | <https://game-icons.net/1x1/delapouite/charging-bull.html> |
| `skill-thunderclap.svg` | `thunder-struck` | lorc（game-icons.net 贡献者） | <https://game-icons.net/1x1/lorc/thunder-struck.html> |
| `skill-frostbolt.svg` | `ice-bolt` | lorc（game-icons.net 贡献者） | <https://game-icons.net/1x1/lorc/ice-bolt.html> |
| `skill-frost-nova.svg` | `frozen-orb` | lorc（game-icons.net 贡献者） | <https://game-icons.net/1x1/lorc/frozen-orb.html> |
| `skill-serpent-sting.svg` | `rattlesnake` | delapouite（game-icons.net 贡献者） | <https://game-icons.net/1x1/delapouite/rattlesnake.html> |
| `skill-volley.svg` | `arrow-cluster` | lorc（game-icons.net 贡献者） | <https://game-icons.net/1x1/lorc/arrow-cluster.html> |
| `skill-fan-of-knives.svg` | `daggers` | lorc（game-icons.net 贡献者） | <https://game-icons.net/1x1/lorc/daggers.html> |
| `skill-shadowstep.svg` | `shadow-grasp` | lorc（game-icons.net 贡献者） | <https://game-icons.net/1x1/lorc/shadow-grasp.html> |
| `skill-shadow-word-pain.svg` | `thunder-skull` | lorc（game-icons.net 贡献者） | <https://game-icons.net/1x1/lorc/thunder-skull.html> |
| `skill-power-word-shield.svg` | `magic-shield` | lorc（game-icons.net 贡献者） | <https://game-icons.net/1x1/lorc/magic-shield.html> |
| `skill-judgement.svg` | `warhammer` | delapouite（game-icons.net 贡献者） | <https://game-icons.net/1x1/delapouite/warhammer.html> |
| `skill-holy-shield.svg` | `templar-shield` | delapouite（game-icons.net 贡献者） | <https://game-icons.net/1x1/delapouite/templar-shield.html> |

## 2. Dungeon Crawl Stone Soup tiles（CC0 1.0）

- 来源：Dungeon Crawl Stone Soup 官方仓库 `crawl/crawl` 的 `crawl-ref/source/rltiles`（导出快照：<https://github.com/crawl/tiles>）
- 许可：CC0 1.0 Universal（<https://creativecommons.org/publicdomain/zero/1.0/>）。所选文件均不在 `crawl/tiles` 的 `TILES_UNDER_UNKNOWN_LICENSE.md` 清单中；上游声明绝大多数 tiles 以 CC0 发布。
- 修改：32×32 像素原图以最近邻放大 2 倍（猎犬 1.9 倍），叠加程序化脚底阴影，统一为 64×72 的立牌贴图（脚底 y=62）。
- 作者致谢：参见 `crawl/tiles` 的 `ARTISTS.md`。

| 本项目文件                            | 原始文件（rltiles/）                               | 用途           |
| ------------------------------------- | -------------------------------------------------- | -------------- |
| `src/assets/sprites/enemy-slime.png`  | `mon/undead/skeletons/skeleton_humanoid_large.png` | 小怪「骷髅兵」 |
| `src/assets/sprites/enemy-runner.png` | `mon/animals/hell_hound.png`                       | 小怪「地狱犬」 |
| `src/assets/sprites/enemy-brute.png`  | `mon/ogre.png`                                     | 小怪「憎恶」   |

## 3. 0x72 · 16×16 DungeonTileset II（CC0 1.0）

- 作者：Robert Norenberg（0x72）
- 原始发布：<https://0x72.itch.io/dungeontileset-ii>（作者声明可自由使用、修改与商用，无需署名）
- 获取来源（GitHub 镜像）：<https://github.com/Tiddybub/2d-assets/tree/main/fantasy/0x72-dungeon-tileset-ii>（`frames/` 逐帧文件）
- 许可：CC0 1.0 Universal（<https://creativecommons.org/publicdomain/zero/1.0/>）
- 修改：石柱裁去透明边后按最近邻放大；角色按最近邻放大（常规角色 2 倍、天使 3 倍），叠加程序化脚底阴影与职业色脚环（角色）/ 脚底阴影（石柱）；统一为 64×72（角色）与 64×120（石柱）立牌。
- 文件位置：`src/assets/sprites/`

| 本项目文件         | 原始帧                       | 用途                 |
| ------------------ | ---------------------------- | -------------------- |
| `hero-warrior.png` | `dwarf_m_idle_anim_f0.png`   | 战士立牌             |
| `hero-mage.png`    | `wizzard_m_idle_anim_f0.png` | 法师立牌             |
| `hero-hunter.png`  | `elf_m_idle_anim_f0.png`     | 猎人立牌             |
| `hero-rogue.png`   | `doc_idle_anim_f0.png`       | 潜行者立牌           |
| `hero-priest.png`  | `angel_idle_anim_f0.png`     | 牧师立牌             |
| `hero-paladin.png` | `knight_m_idle_anim_f0.png`  | 圣骑士立牌           |
| `prop-pillar.png`  | `column.png`                 | 地图「石柱」立牌道具 |

## 4. 依赖库

| 库                                                | 许可 | 用途             |
| ------------------------------------------------- | ---- | ---------------- |
| [Phaser](https://github.com/phaserjs/phaser) 3.90 | MIT  | 渲染、场景、输入 |
