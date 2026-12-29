# 暮潮幸存者 · Duskswarm

45° 俯视等距割草肉鸽：低饱和材质场景 + 暗金石铁 UI。选魔兽原型职业，自动连续普攻、按键施放职业技能、读地形走位、四选一构筑觉醒，在无限秘境中抵御怪潮。

纯前端单机网页游戏：Phaser 3.90 + TypeScript strict + Vite + Vitest，无后端，唯一运行时依赖是 `phaser`；UI 为 DOM 覆盖层，音乐音效由 WebAudio 实时合成。代码采用 MIT 许可（见 [`LICENSE`](LICENSE)）。

## 文档结构

仓库只保留三份项目文档：

- [`README.md`](README.md)：当前已实现功能、操作与运行方式、素材来源及第三方许可署名（本文件）。
- [`AGENTS.md`](AGENTS.md)：工程分层、硬性约定、高频踩坑点与扩展清单（AI 编码代理与贡献者改代码前阅读）。
- [`PROPOSAL.md`](PROPOSAL.md)：尚未实现的功能与后续路线提案（大关 Boss、稀有/诅咒卡、局外成长、新职业等）。

## 快速开始与验收

```bash
npm install
npm run dev          # http://127.0.0.1:5173
npm test             # vitest 纯逻辑单测
npm run lint         # eslint src
npm run build        # tsc --noEmit + vite build
npm run format       # prettier 格式化（根目录 md/json/html 与 src 下 ts/css）
npm run format:check # 格式门禁
```

- 验收标准：`npm test`、`npm run lint`、`npm run build`、`npm run format:check` 全部零错误。
- 浏览器调试入口：`window.__DUSKSWARM__`（`Phaser.Game` 实例）。第三方素材许可规则：仅用 CC0 / CC-BY / MIT / ISC / BSD / Apache-2.0 / OFL-1.1，禁用暴雪官方素材、GPL/CC-BY-SA 与 AI 生成素材。

## 已实现功能

- **4 种无限流式地图与确定性种子**：无尽荒野（默认）、无尽地牢、无尽熔岩工坊、无尽冰霜墓穴。以 **96×96 片区蓝图**为生成单元（3×3 个 32×32 数据块，`core/districtMapgen.ts`），每个片区只由 `(mapSeed, 片区坐标, 主题)` 决定（支持负坐标、LRU 缓存、读取顺序无关，不消费战斗随机 `run.rng`）。2×2 片区组成超级块：块内互通、块间按确定性桥接，形成有主次、环路与死路的宏观拓扑；每片区从 6 种主题原型（如荒野的村落/破败庄园/磨坊池塘/十字路口，地牢的兵营长厅/柱厅墓穴/蓄水回廊，工坊的铸造大厅/熔岩栈道/机械柱厅，冰霜的冰封礼拜堂/冰湖庭院/雪葬地窖）中抽取，生成十字/环路/大道/巷道骨架、中央广场与 3×3 符文台，以及 **5 格宽主街 / 3 格支路 / 2 格窄巷** 的多级路网。地形以开阔连通为先：自然岩脊/树篱只保留在未桥接的封闭边（每侧 1–2 格，开放边以开阔地面自然衔接），每片区保留 1 座可进入主建筑 + 1–4 座中型建筑 + 1–4 座小建筑（约半数为带坡屋顶的封闭民居），石墙占比压到约 2%–4%；草地、成片树丛（约 5%–8%）与散树只作点缀且由生成器逐格回退保证全图连通。荒野另有按全局河带（间距 168 格、82% 河带活跃）生成的纵向蜿蜒**河流**：河道中心线由全局 `y` 连续正弦叠加，跨片区无缝衔接、河宽 4–6 格并带高草河岸，道路跨河自动变成同宽木桥，另补 2 格宽步行桥保证两岸连通；每片水塘同样强制架 2 格宽木桥，地牢蓄水回廊与混合危险区也生成带桥水域；另有椭圆/水道状的岩浆、冰面、毒沼、草甸贴片与断柱列，所有危险地形剪枝去孤立单格后才落盘。**地牢 / 工坊 / 冰霜的室内空间明确分档**：每片区包含 1–2 座屋顶封闭房舍 + 1–2 间 9–12×7–9 中型厅室（L/U/十字/礼拜堂）+ 1–2 间 6–7×5–6 小型房室 + 2–3 间 4–5×4–5 微型石室/囚室，主建筑作为大型厅堂（空间不足时退化为 14×10 矩形大厅兜底），每档均保证落成且门洞连通。建筑墙体与地块通过 `structureAt(tx,ty)` 侧通道关联（世界坐标、门格、屋顶/开放类型）；v2 由 `StructurePool` 渲染墙片与程序化坡屋顶（主题染色、走近/遮挡淡出），`GroundChunkPool` 为开放建筑铺室内暗色地板、为封闭建筑铺深色基座。支持种子输入框、`?seed=` 与 `?map=`。
- **地形、寻路与周期事件**：墙/石柱/岩石/树木阻挡移动与弹道（碰撞沿墙滑动），深水只挡移动不挡弹道，土路（×1.12）与木桥（×1.05）加速，岩浆/冰面/毒沼各有效果；草丛无基础移速加成（仅作物形事件增益地形）；踩上加速符文获得 **6 秒移速 ×1.25**（站上即刷新，离开后仍持续剩余时间，HUD 显示剩余秒数；站在符文上仍获得冷却回复 ×1.25）。怪物共享固定 80×80 窗口加权流场（绕开深水/泥沼/岩浆，窗外退化直线 + 滑墙）。**地面事件合并为约 60 秒一次**（首触发 35 秒、不连续重复；权重在 `balance.json`，4 种地形潮汐按主题加权 + 3 种临时场地事件各低权重，场地事件合计约占 1/4）：① 4 种 14 秒**地形潮汐**（熔岩喷发 / 寒霜侵袭 / 瘴气弥漫 / 符文共鸣）——「危险地形强化怪物 + 增益地形强化玩家移速/冷却/减伤 + 2.4 秒周期脉冲」，瘴气期间草丛限时回血（净草复苏）；② 3 种**临时场地事件**（不改写地图图块、不重算流场，固定槽位池）——**烈焰栅栏**（1.4 秒直线预警后燃烧 4 秒，每 0.25 秒对线两侧 0.55 格结算：怪物 18/跳 + 2 秒灼烧，玩家 6/跳）、**地雷阵**（11.5 秒内每 1.2 秒在玩家 3–7 格外布设地雷，0.7 秒武装、8 秒失效，敌人/玩家进入 1.15 格引爆 2.4 格爆炸：怪物 30 + 击退，玩家 8，最多 1 层相邻连锁）、**空投补给**（4–6 格外 1 秒落地预警后生成存在 12 秒的补给信标，走近 1.05 格开启：20 枚金币 + 治疗宝珠，10% 概率额外重抽、磁吸宝珠按基础 10% 概率且随角色等级衰减，不进入宝箱三选一队列）。HUD 右侧有雷达小地图、坐标与最近地标方向指引（手机屏幕与触屏横屏下隐藏小地图，把右侧视野留给战斗）。
- **全主题交互地标**：四张无限地图每个非出生片区预留下 4 处地标空地（出生片区为 1 处灵泉）：2 处**灵泉石环**（半径 3.4 格内每秒回复 6% 最大生命，单池上限 60%，满血不耗储量，吸干枯竭）、1 处**古老祭坛**（首次踏入 3.4 格自动点亮，在坛心显现 1 个白银宝箱，只能点亮一次）与 1 处**古遗迹藏宝点**（首次踏入触发 8–16 只含词缀混编守卫战，清完得治疗宝珠 + 金币喷泉 + 额外 1 次重抽，基础 10% 概率附赠磁吸宝珠（随角色等级衰减），75 秒超时兜底）。地标落点与交互圈（3.4/4.2 格）内保证无阻挡、无伤害地形并连通广场；外圈由 6 根（灵泉 / 祭坛）或 8 根（藏宝）石柱围成石环、中心铺 3×3 符文台，石柱自动接入火盆灯位；小地图点色、罗盘方向与光环实时反映状态。
- **片区滞留与探访记忆**：以 96×96 片区为单位累计停留时间（`RunState.regions`，`core/regions.ts` 纯逻辑）：在同一片区超过 20 秒宽限期后，该片区刷怪速率在随后 60 秒内线性降至**本身的 20%**（刷怪间隔拉长到 5 倍，巨型精英 / 短事件 / Boss 不受影响），离开再回来继续累计。**刷到 20% 触底后永久锁定**：离开再回来、继续停留或再次触发地标事件都不会恢复刷怪速度。触底前，**点亮祭坛、首次触发未枯竭的灵泉石环或触发古遗迹守卫战**会把所在片区登记为「已探访」并重置该片区滞留值；小地图标签显示当前片区坐标、是否已探访、当前刷怪倍率与累计探访片区数。
- **6 职业与差异化资源**：
  - **自动普攻 + 主动技能**：初始技能自动连续普攻（不耗蓝，近战射程严格 < 4 格：战 3.6 / 贼 3.2 / 骑 3.5）；学会的职业技能按 **1–6 键或点击 HUD 技能槽**主动施放（如战士冲锋、潜行者血刃）。冷却中、蓝量/能量/连击点不足、切割增益存续（剩余 >1 秒）或无有效目标时不扣资源不进冷却（「消失」周围无敌人也可施放用于脱战；神圣新星无敌人也可空放自疗）。自动普攻锁定射程内最近敌人；烟雾弹或消失隐身期间自动普攻停手，手动施放成功才打破隐身。大招手动按 Q/E 或点击按钮，基础冷却统一 30 秒（受 `cooldownMul` 缩短）：盾墙（5s 减伤 70% + 开启 20% 最大生命护盾与周围 6 格减速 50%/3s）、暴风雪（5s，每 0.4s 造成 45 点基础伤害、减速 40%）、狂野怒火（6s 攻速 +100%、暴击 +20%）、剑刃乱舞（5s 半径 6 格持续旋风斩，每 0.5s 一跳，保留攻速 +70%/暴击 +10%，自身隐身不再暂停旋风跳伤）、噬灵瘟疫大招（半径 9 格先造成 230 点基础暗影冲击（可致死），再铺 6 秒暗影腐蚀：每秒 35 基础伤害且绝不致死，实际伤害 5% 回血）、复仇之怒（5s 全伤 +50% + 每秒回 2% 血）；冰霜新星基础伤害为 120（冻结 1 秒并附加 40% 减速 2.5 秒）。另有主动冲刺与职业被动。
  - **资源**：战士怒气（攻击命中积攒，受击按实际掉血比例获得：损失 100% 最大生命折算 200 怒气；在池可学习技能消耗怒气（冲锋除外：不耗怒且命中积攒 10 怒气），满值自动狂怒旋风）；潜行者连击点（上限 10，影袭/刀扇积攒，不自动释放；暗影步已移出默认池保留）+ 能量（上限 100、每秒回复 20，刀扇为 7 格 80 伤害无冷却全向刀环、耗 80 能量，烟雾弹/剔骨/切割/血刃消耗连击点增伤、加速或吸血（毒雾已移出默认池保留），回身甩刃为向后甩出的回旋飞刃（CD 10 秒、不耗连击，自由转向追踪最近敌人并穿透，飞出约 7.5 格或撞墙后折返，去程/回程各命中一次、每次 65 伤害）；切割持续 12 秒、剩余 >1 秒时不重复施放、覆盖倍率不锁高且攻速增益随精研每层成长；血刃持续 12 秒，每点连击点使普攻伤害 +10%（10 点达 +100%）、普攻造成伤害的 10% 回复生命）；法师 / 猎人 / 牧师 / 圣骑士为法力职业（上限 120/100/110/100，基础回蓝统一 **5/秒**，仍随冷却恢复倍率同步加快；在池 burst 蓝耗统一 30、在池 AoE 蓝耗 10–22），蓝量不足时 HUD 技能槽变暗。各法力职业的专属回蓝机制：**法师**固定职业主动技能「唤醒」（不占可学习技能槽，**F 键 / 点击 HUD「唤醒」按钮**，冷却 30 秒受 `cooldownMul` 缩短）持续 10 秒，每秒回复 10% 最大法力与最大生命（不被打断共 100%），期间被攻击后接下来 2 秒回复效果减半（可重复受击刷新）；**圣骑士**普通攻击（十字军打击）每次施放回复 5 点法力；**牧师**溢出的治疗按 100% 转化为法力（被动回血、技能回血、治疗宝珠等所有经 `heal` 的治疗均生效）；**猎人**依赖基础回蓝与回蓝宝珠。回身甩刃与猎人回身甩击按独立移动朝向的反方向甩出（不受普攻/其他技能瞄准朝向干扰）。
  - **DoT 叠加与持续伤害**：每次施加的 DoT 都是独立实例各占一槽（每怪最多 8 个并发实例）并各自独立计时，每秒伤害直接相加——**同一技能也能叠层**（如双生毒牙两颗毒牙同时叠加两份毒伤、多颗法球叠多层蚀伤），不同技能之间同样叠加共存；8 个实例满员时再施加会替换剩余时间最短的实例，保证持续 DPS 有上限不会无限滚雪球。易伤（`vulnAmp`）仍取最强不叠乘。毒蛇钉刺中毒目标死亡时只把其中一份毒伤传染给周围最多 2 个敌人（最多传 2 层），不连带打包其它实例或来源 DoT。持续伤害还包括地面持续灼烧区（奉献 8 秒圣域等每 0.5 秒一跳）与移动流血（箭雨按移动距离扣血），与 DoT 实例彼此独立可同时生效。特例：噬灵瘟疫的 DoT 槽带 `nonLethal` 非致死保底（每个腐蚀实例最多把怪打到剩 1 血，绝不直接击杀）并按 `lifestealPct` 将该实例实际掉血的 5% 回复给玩家。
  - **定位分档**：战士/潜行者/圣骑士近战为主（战士剑气 ≤ 9 格、直线劈刺 ≤ 7 格、其余非冲锋技能 ≤ 6.75 格；特例：圣骑士审判改为 10 格远程小范围天降重锤、潜行者近身烟幕弹投掷与 7.5 格往返回旋飞刃回身甩刃）；法师 ≥ 3 个在池技能射程 ≥ 8 且重范围控场（陨石改为瞬发烈焰风暴+点燃 DoT，冰霜新星控场，奥术洪流自动瞄准怪物最密集方向）；猎人初始「迅捷射击」与全部在池射击射程 ≥ 12 格（非射击的回身甩击除外：回身甩击为 10 格 30° 窄扇远程风筝弧击），射击形态分工明确：初始细长疾风快箭普攻、多重射击 72° 七箭宽扇面散射（觉醒 108° 十一箭）、贯星重箭单支超高速巨箭直线贯穿；牧师圣光护盾 + 回血 + 暗影鞭笞（`shadow-whip` 持续 4 秒、每 0.5 秒持续鞭笞射程内最近的同一目标跳伤并以连续暗影波线连接，按单体持续通道校准面板；在池「神圣新星」回血为 5%、无击退、无敌人也可空放自疗，光轮 `sacred-halo` 在默认片伤池）；噬灵瘟疫已升为大招生技能、不再进普通卡池；圣骑士近战圣锤圣盾 + 圣光回复（`healPct` 仅圣骑士与牧师可用；奉献改为脚下 8 秒持续灼烧地面圈，神圣风暴环绕战锤且施放回 4% 最大生命、复仇者之盾远程弹射保留）。
- **专属技能池、形态与视觉签名**：单局上限 1 个单伤（burst）槽 + 5 个片伤（aoe）槽（共 6 个可学习技能；常规职业在池 1 burst + 4 aoe 共 5 个，潜行者 1 burst + 5 aoe 共 6 个，均可全部学会）。默认池 31 个技能全部本职业专属（每职业 1 burst + 4 aoe，潜行者另多 1 个片伤技能选项即 5 aoe；通用在池 0 个），另有 17 个旧通用/护盾/被替换技能 `inPool: false` 保留兼容（含暗影步 `shadowstep`、圣光射线 `seraph-orbit`、转为大招后保留条目的 `devouring-plague` 与移出默认池的「消失」`vanish`）。潜行者「回身甩刃」`rogue-backlash` 重做为向后甩出的回旋飞刃（`kind: projectile` + `boomerang: true`，CD 10 秒，自由转向追踪最近敌人、穿透往返两次伤害）。盗贼 burst 位为「血刃」（`blood-edge`，CD 10s，消耗连击点的普攻增伤+吸血增益，替代原「消失」）；原「消失」（`vanish`，CD 11s，隐身 4 秒+闪避+残影+必暴）退池保留兼容。牧师在池神圣新星（原光柱 `holy-surge` 改造）为自身中心 6 格大范围圣光爆发并回 5% 最大生命（无击退）；牧师大招为「噬灵瘟疫」（基础 CD 30s，半径 9 格先落 230 点基础冲击伤害再铺 6 秒非致死腐蚀、腐蚀伤害 5% 回血），不再与在池技能同名。天降（`call`）家族统一预警落地骨架：烈焰风暴（瞬发冲击 + 点燃 DoT）、箭雨（持续 4 秒散布落下、半径 3.8 格大圈 + 移动流血）、审判（10 格远程、1.7 格小范围战锤处决）。技能形态含 `projectile`（穿透/爆炸/投掷/弹射护盾/回旋飞刃）、`nova`（冰霜新星/旋风斩/刀扇/神圣新星/奉献地圈/消失烟爆）、`dash`、`beam`（直线/十字并集与持续通道鞭笞）、`call`（预警天降）、`orbit`（圣光十字/战锤随身环绕）、`cone`（扇形挥砍/剑气/窄远与宽近甩击）、`strike`（剔骨单体突刺+小溅射）与 `buff`（切割自身攻速增益、血刃普攻增伤+吸血增益）。所有在池技能在 `core/skillVisuals.ts` 有归属一致、`motif` 唯一的视觉签名。
- **构筑、精研觉醒与卡池标尺**：升级弹出**四选一**（`1`–`4` 键或点击），每局 2 次重抽（`R` 键或按钮，上限 9，藏宝与巨型精英可补重抽）。技能按等级解锁（`balance.json#cards.skillUnlockLevels`，当前 **Lv.2 / 4 / 6 / 8 / 10 / 12**）：到达这些等级的那次升级四选一只出未学本职业新技能卡（权重单伤 18 / 片伤 12，任选其一，保证每档学一个新技能直到学满，常规职业 10 级学满 5 个、潜行者 12 级学满 6 个）；其他等级只出属性 / 精研 / 恢复卡，不刷新技能卡。默认静态卡 6 张：锋刃、急速、技能精进、精准（属性卡约 +8% 等效 DPS）、体质（最大生命 +10% 并立即额外回复 15% 最大生命，权重 11）、疗伤（立即回复 35% 最大生命，生命 <95% 时出现，权重 8）；每次升级本身基础生命 +5%（复利）并回复 5% 最大生命。初始与已学技能各有 3 级精研（未觉醒每层伤害 ×1.25，不叠冷却），第 3 级触发专属觉醒：初始技能主伤害保持满额精研成长、附加形态为纯增量（各交战距离单目标 L3/L2 不低于 +25%，环/余震附加目标在群模型按重叠净面积折算）；可学习技能由 `core/skillModel.ts`（与场景同几何结算的单轮伤害模型）在**同一空间探针集**上反解 `damageMul`/`dotMul` 归一（形态 `dotMul` 不被覆盖）：按参考怪群校准群伤，同时对所有在池与保留非护盾技能逐探针保证 Lv3/Lv2 单伤在 1.08–4.0 区间内、均值不超过 2.8，避免单伤缩水、漏单或 0 伤。连击消耗模型参考连击点取 `balance.json` 的 `comboConsumeModelPoints`（当前 5）；`groupDpsFactor` 作为与模型群伤排序一致的离线分档标签（普通 AoE 预算兑现率约 0.6–2.0，切割与单体鞭笞除外）。其余 10 张旧属性/功能卡（致命/扩张/疾行/磁力/学识/疾风/再生/尸爆/弹射/连锁闪电）仍以 `inDefaultPool: false` 保留实现、不进默认池。当所有非疗伤卡满层且满血导致候选抽空时，`eligibleCards` 自动返回兜底卡「余烬精华」（`ember-essence`，`inDefaultPool: false`、每层 +3% 伤害可反复叠加），升级弹窗在候选仅 1 张时禁用重抽（含 R 键且不扣次数），彻底杜绝满级抽空锁死。后期技能强度已按全技能学满 + 全觉醒模型重标：冰枪术改为低穿透（`pierce: 1`）高伤单体冰枪、毒蛇钉刺/冲锋/审判/暗言术·痛/鞭笞上调、旋风斩群伤与烟雾弹连击倍率微调，复仇之怒时长 5 秒。自疗职业执行「治疗税」：保留全部 healPct 自疗，牧师可学习技能伤害整体下调约 15%、吸血大招基础伤害下调约 12%（实测毕业群伤 -14.5%、对单 -12.8%），圣骑士可学习技能伤害整体下调约 12%（实测毕业群伤 -11.7%、对单 -10.1%）；冰霜新星伤害 120 / 冻结 1 秒 / 减速 40%（2.5 秒）/ 易伤 10%（1.5 秒）/ 半径 4.2 / 蓝耗 18，烈焰风暴冲击 300 + 点燃 25/s（`groupDpsFactor: 2.8`），火球齐射基础 4 颗（44° 扇面）且觉醒 Lv3 群伤归一为平滑 ×1.25 无跳变，奥术洪流自动瞄准怪物最密集方向，暴风雪每 0.4 秒跳伤 45。技能解锁节点提前至 Lv.2 / 4 / 6 / 8 / 10 / 12，潜行者 12 级即可学满 6 个在池技能（含切割）。
- **职业被动天赋卡**：每职业 4 张、共 24 张 WoW 经典被动天赋致敬机制卡（`cards.json` 中 `category: "talent"`、`classId` 限定职业、权重 9、`inDefaultPool: true`、`maxStacks: 1`），只在非技能解锁升级轮次进入本职业卡池（与属性/精研/恢复同池抽取，抽到后移出本局池），全部为触发/条件机制而非纯数值卡：战士（乱舞：暴击叠层攻速；泰坦之握：顺劈溅射 2 目标；血之狂热：受击持续回血；复苏之风：低血触发回血并减速周围）；法师（点燃：暴击灼烧 DoT；碎冰：减速/冻结目标暴击引爆冰晶；奥术专注：概率清晰预兆使下一技能免蓝并缩冷却；炽热连击：暴击叠满后必暴并引爆烈焰）；猎人（穿刺射击：暴击流血 DoT；独狼：击杀后下次迅捷射击分裂 2 箭；荷枪实弹：周期免费技能充能、击杀概率刷新；狙击训练：静止 2 秒后下一发必暴并额外穿透）；潜行者（封印命运：影袭暴击额外连击点；致命偷袭：低血目标暴击追加暗影突刺；致命毒药：影袭附带毒 DoT；夜行者：消失后下一击必暴+连击点+暗影溅射）；牧师（圣光涌动：暴击概率回血回蓝；吸血鬼的拥抱：伤害吸血 4%；精神分流：击杀后 6 秒回蓝且惩击弹射；救赎之魂：每局首次致命伤免死回血无敌）；圣骑士（命令圣印：打击概率追加神圣新星；复仇：暴击叠满后下次打击追加圣光冲击；炽热防御者：低血减伤+周期免死；清算：受击概率使下一击必暴增伤）。纯逻辑辅助在 `core/talents.ts`，升级卡角标「天赋」与金色卡面。
- **敌潮、精英与随机事件**：共 **15 种小怪**——原有 5 种保留手感（骷髅兵、地狱犬直线追击；暗影萨满 20 秒后保持距离发射暗影弹；兽人蛮兵 35 秒后橙色蓄力预警冲锋、撞墙硬直；憎恶 40 秒后高血推线）。第一批新增 6 种特色怪（纯逻辑 AI 在 `core/enemyAbilities.ts`，数据与技能参数在 `enemies.json` 的 `ability`）：骸骨盾卫（25s 起，正面 ±55° 直接伤害减 50%、DoT 不减，2.2 格扇形盾击推离）、爆桶工兵（30s 起，近身 1.7 格触发 0.95s 膨胀预警自爆；被击杀则原地小殉爆并对周围敌人造成生命百分比伤害，不叠爆裂词缀二次爆炸）、缚网猎手（35s 起，投网预警后铺 5s 减速 30% 网区）、霜语术士（50s 起，慢速霜星母弹直击不裂变、到期/撞墙炸成 6 向冰晶并减速 15%）、血祭医师（110s 起，同屏软上限 3，吟唱连线治疗最虚弱的 3 名友军，禁自疗/互奶/奶巨型精英，同目标 1.5s 治疗间隔，精英治疗减半）、死灵祭司（125s 起，同屏软上限 4，吟唱召唤 3 只脆骨骷髅；召唤物 XP 为 0、不掉金币宝珠、不续连杀、不触发尸爆，每祭司上限 5 只、全场 24 只）。第二批新增 4 种（同一 `enemyAbilities.ts` 纯逻辑驱动）：夜翼蝠（28s 起，半径 3.2 格环绕盘旋后预警直线俯冲，俯冲速度 ×3.3 持续 0.5s，血 14）、石像鬼（70s 起，2.2–6.5 格触发阴影预警直线滑翔，速度 ×10 持续 0.65s，落地硬直 1.6s 期间承受伤害 ×1.35，血 92）、腐尸投手（55s 起，9 格射程迫击炮式抛射，0.95s 落地后留 3.6s 毒池，每 0.5s 跳伤 0.42 倍并减速 18%/0.6s，同屏软上限 6）、钩魂屠夫（85s 起，2.3–7.4 格锁向甩出高速铁链钩索，命中将玩家朝自身拉回 2.4 格，同屏软上限 6）。医师与祭司不会 roll 出「分裂」词缀；敌方对玩家减速分技能/区域两槽取最强不叠乘、上限 30%。刷怪总权重为 10 种扩充怪划出封顶 32% 的份额（前 20s 为 0，旧 5 种内部比例不变），按地图主题调整内部构成并应用同屏软上限，每次选种仍只消耗 1 次 `rng`。45 秒后出现带词缀精英（迅捷/爆裂/分裂，血 ×2.6、经验 ×3，基础 10% 概率掉磁吸宝珠且随角色等级衰减）。每 90 秒降临巨型精英（词缀轮换、专属血条、100% 掉白银宝箱、1 治疗宝珠与重抽，基础 10% 概率掉磁吸宝珠且随等级衰减）；首 45 秒、之后每 50 秒触发短事件（环形合围留突围缺口、宝箱斥候限时追猎、精英双人组，不连续重复）。刷怪间隔 2.5→0.64 秒、批量 2→5，属性随时间成长。
- **掉落、回血、连杀与完美闪避**：金币 = 经验，落地 12 秒后自动磁吸；磁吸宝珠吸全屏金币（精英/巨型精英/宝箱斥候/Boss/遗迹宝藏/空投补给均为基础 10% 概率掉落，实际掉率每升 1 级为上一级的 90%，无保底）；治疗宝珠回复 15% 最大生命（普通小怪基础 0.4%、非精英大型怪基础 5%、普通精英基础 30% 概率掉，随机掉率每升 1 级为上一级的 90%；宝箱斥候必掉 1 颗、巨型精英必掉 1 颗，固定掉落不受等级影响）；基础拾取半径 3.2 格。除灵泉外，平时回血来源包括每次升级回血、体质/疗伤卡、治疗宝珠、金银宝箱开箱回血以及炼金圣杯圣遗物。2 秒连杀窗口维持 Combo，最高 +30% 金币/经验加成（60 连杀封顶）并有里程碑提示。冲刺无敌帧躲过接触/爆炸触发**完美闪避**：立即刷新冲刺、回复 5% 生命并回 15% 职业技能资源（每次冲刺限一次）。
- **特殊功能宝珠（狂热 / 雷暴）**：狂热宝珠（橙色）自动飞向玩家，拾取获得 8 秒狂热（移速 ×1.25、普攻攻速 ×1.2、全部技能/冲刺/大招冷却恢复速度 ×1.25）；雷暴宝珠（紫白色）自动飞向玩家，拾取立即释放半径 12 格落雷并联动闪电链视觉。普通精英各有 14% 概率掉落其中一种，巨型精英必掉 1 颗雷暴宝珠。磁吸、治疗、狂热、雷暴四种特殊宝珠统一走 `acquireSpecialOrbSlot`（满池只回收普通金币、不顶掉其它宝珠），普通金币满池合并也只进普通金币槽。
- **金 / 银宝箱与 9 件在池圣遗物**：普通精英 25% 概率掉**白银宝箱**（地面程序化绘制宝箱贴图 + 地面光环，玩家走近 1.05 格自动开启），巨型精英 100% 掉**白银宝箱**；Boss 掉**黄金宝箱**并直接排入奖励队列自动开启。宝箱开启立即发放回血（白银 10% / 黄金 20% 最大生命）、治疗宝珠（1 / 2 颗）、地上金币与重抽（黄金 +1），随后弹出**宝箱三选一**（复用升级选卡界面，不可重抽、不消耗 `cardPicks`）：先按档次掷出「宝箱属性卡」分支概率（**白银 75% / 黄金 50%**），命中时提供 3 张不重复且未满 10 层的属性卡（不足用圣遗物/补给补齐），未命中走圣遗物三选一。6 张宝箱专属属性卡（数值与元数据在 `src/data/cards.json`，效果与抽取在 `core/cards.ts` + `core/chest.ts` 纯逻辑，**不是圣遗物**、不进升级卡池，每张最多累加 **10 层**）：体魄强化（最大生命 + 基础生命的 10%）、疾步（移动速度 +2%）、迅击（攻击速度 +5%）、锋刃强化（所有伤害 +8%）、回春（每秒回复 0.5 生命）、回蓝宝珠（每秒回复 1 点法力、1 点怒气、1 点能量值，固定加成不受冷却缩放放大）。圣遗物最多持有 6 种，同名获得升至 ★2（满星或超 6 槽自动折算回血与金币，圣遗物三选一不足 3 项时由「治愈秘药 / 秘金宝箱」补给项补齐）。9 件在池圣遗物（`core/relics.ts` 纯逻辑；共定义 10 件，原「棱镜碎片」以 `inPool: false` 保留实现，不再进入宝箱池）：雷暴指环（每第 5 次主动技能在 12 格内最近敌人处落雷，半径 2.6 格）、猩红项链（击杀叠全伤、受击掉层）、残影斗篷（冲刺结束留减速伤害区）、炼金圣杯（周期凝结治疗宝珠）、贪婪魔像心（扩大拾取半径、拾金币攒必暴）、磁暴核心（拾磁吸宝珠引爆全屏磁暴，固定伤害基础 22.5 + 4/级、普通怪另加当前生命 20%，★2 ×1.6）、不朽徽记（受到致命伤害时 50% 概率免死，★1 每局 1 次 / ★2 每局 2 次，回 15% 生命给 2.5s 无敌）、追猎沙漏（每第 3 次冲刺接触敌人时随机使一个冷却中的已学技能剩余冷却 -2 秒，★2 -4 秒）、嗜血宝石（紫色稀有：每次暴击回复自身 0.5% 最大生命，★2 为 1%）。HUD 左上实时显示圣遗物图标与 ★ 星级（图标复用已署名 Game Icons）。
- **大关 Boss、通关选择与局外存档**：
  - **3 / 6 / 9 分钟 Boss**：依次迎战**地牢典狱长**（蓄力冲锋、弹幕环、裂隙延迟轰炸）、**熔岩领主**（多波扇形烈焰、5 点陨石预警爆炸、火环）与**霜墓巫妖**（冰环、暗言扇形连射、召唤亡者、冰爆），基础数值表在 `src/data/bosses.json`、技能循环状态机在 `core/boss.ts` 纯逻辑实现并配单测，场景复用现有怪模与弹体/爆炸池，不占新怪种 id。Boss 减免危险地形伤害并免疫基础冰面/毒沼减速、冻结时长缩减 65% 且不被医师治疗；顶部居中大血条与地面金环提示位置，Boss 存活时音乐强度接入 `boss` 层。
  - **Boss 奖励与收束**：击破 Boss 立即得重抽与场上金币经验全屏吸附、必掉治疗宝珠与基础 10% 概率磁吸宝珠（随角色等级衰减），黄金宝箱直接入队开启宝箱奖励；第 3 只 Boss 的黄金宝箱与升级队列全部选完后弹出「**凯旋结算 / 继续无尽秘境**」：凯旋进入胜利结算页并拿通关钱包奖励；继续无尽则每 150 秒循环来袭 Boss，生命与伤害按轮次递增。
  - **存档、钱包与结算统计**（`core/meta.ts` / `core/stats.ts`）：`localStorage` 独立键 `duskswarm.meta.v1`（与音频键分离，带 `version` 校验与损坏回退）。每局结束（胜利或死亡）按「累计金币 25% + Boss 击杀 ×25 + 通关 100」入账秘境钱包，并更新总局数/总击杀/通关次数与各职业最佳生存时间、击杀与 Boss 击破；开始页显示钱包与最佳存活摘要。结算页展示钱包入账、击破 Boss 数、累计治疗、峰值 DPS（10 秒滑动窗口）与伤害构成 TOP6 占比条（按真实来源统计初始普攻、各职业技能、大招、终结技、DoT、圣遗物、宝珠、尸爆/连锁闪电与地形）。弹体采用整段扫掠碰撞（不穿薄墙、优先命中墙前与近处目标），远程怪无视线时绕路停火。
- **美术与表现（v2 默认）**：KayKit 低模 3D 角色/怪物经 Blender 按 30° 正交相机与卡通三点布光离线渲染为 WebP 序列立牌（128×144 帧、1024×288、Linear），并叠加程序化原创配件（肩甲/十字/光环/箭袋箭羽/兽角/骨刺/法杖发光宝珠）与 1px 深色外描边；怪物同样走整体 Q 版卡通化（明亮卡通三点布光、高饱和哑光纯色材质、干净色块，不放大头部），地狱犬用 Fox 模型改绯红/酒红/奶白三色毛色加骨刺弯角；第二批扩充怪进一步用原创大型剪影配件拉开辨识度：夜翼蝠的蓝紫蝠翼+粉紫发光眼、石像鬼的炭黑石翼/余烬角/胸核、腐尸投手的瘟疫鸟喙+酸绿护目镜/腐胀肚腹/背囊、钩魂屠夫的铁面罩+余烬眼缝+巨大铁钩锁链与血渍围裙，覆盖暗紫蓝、炭石灰+琥珀、黄绿酸液、黑褐+血红四组配色，与四主题的低饱和冷/暖地面形成对比；钩索弹体 `fx-v2-hook.webp` 亦为 `tools/art/build_bullets.py` 程序化原创绘制。正/背/死亡/攻击共用正面标定相机参数保证比例不跳，正/背立牌由 `stepUnitFacing` 迟滞切换，另有独立死亡倒地池、职业攻击动作叠加与胸像。地面用 `GroundChunkPool` 按屏幕矩形（1280×640）分块，独占 `CanvasTexture` 合成手绘/程序化无缝材质、有机过渡与墙根暗角；立牌平铺池按 `x+y` 深度排序并做树冠淡出。配 Kenney 粒子贴图、12 帧爆炸序列、刀光/旋风/焦痕、接触阴影、火盆暖光、低饱和调色矩阵与低强度 Bloom，以及专属法印/天降落点/环绕武器签名贴图。UI 为暗金石铁切角面板 + Cinzel 英文展示字体 + Fusion Pixel 像素字体。`?art=legacy` 可回退 0x72 像素立牌与旧墙砖。
- **程序化音频**：零外部音频文件，WebAudio 合成标题曲与局内三层同步音乐（explore / combat / elite / boss，16 分步进同相；Boss 存活时切入 Boss 层），按近身敌数、精英在场与连杀自动淡入淡出，选卡/暂停/死亡 ducking，5–7 分钟渐入后期平和段（只留稀疏慢拍鼓与半拍贝斯）。20 余种合成音效带节流与元素差异；首次点击/按键解锁，HUD「音乐」或 `M` 键静音写入 `localStorage`，切后台挂起并自动暂停游戏。

### 怪物图鉴：类型、机制与美术定位（15 种）

**类型结构**：9 近战 / 6 远程及支援，严格近战为主；速度从 0.82（石像鬼）到 2.75（夜翼蝠），高速突击（≥1.9：地狱犬、爆桶工兵、夜翼蝠）与慢速重装（≤1.25：憎恶、骸骨盾卫、石像鬼、腐尸投手、钩魂屠夫）分层清晰；坦克（憎恶 78 血、石像鬼 92 血、盾卫正面减伤）、爆发输出（蛮兵冲锋、屠夫钩索、爆桶自爆）、远程炮台/控场/召唤/治疗各有专属反制窗口。

| 怪物     | 解锁 / 同屏上限 | 定位与速度     | 血 / 伤 / 经验 | 核心机制与读招                                                            | 主题倾向与美术识别点                                            |
| -------- | --------------- | -------------- | -------------- | ------------------------------------------------------------------------- | --------------------------------------------------------------- |
| 骷髅兵   | 0s / —          | 近战·基础·1.45 | 20 / 8 / 1     | 直线追击、接触伤害                                                        | 全主题；象牙骨+宝蓝披风+青蓝眼，最小基线立牌                    |
| 地狱犬   | 0s / —          | 近战·高速·2.45 | 12 / 6 / 1     | 直线追击、最快旧怪                                                        | 全主题；唯一四足兽形，绯红/酒红/奶白毛色+骨刺弯角               |
| 暗影萨满 | 20s / —         | 远程·1.55      | 26 / 9 / 2     | 保持 4.5–7.2 格发射暗影弹                                                 | 全主题；亮紫尖帽+粉紫法球，远程起手基线                         |
| 兽人蛮兵 | 35s / —         | 近战·冲锋·1.45 | 46 / 14 / 3    | 6.2 格内 0.75s 橙色预警直线冲锋、撞墙硬直                                 | 全主题；暖橙皮肤+炭铁盔+象牙角，橙/黑对比                       |
| 憎恶     | 40s / —         | 近战·坦克·1.05 | 78 / 18 / 4    | 高血慢速推线、巨斧压制                                                    | 全主题；亮草绿巨躯+单侧尖刺肩甲+背骨刺+獠牙                     |
| 骸骨盾卫 | 25s / 12        | 近战·坦克·1.2  | 32 / 11 / 2    | 正面 ±55° 直接伤害减 50%（DoT 不减），2.2 格盾击推离                      | 地牢/冰霜；藏青披风+铁青重盾+双肩钢板与胸十字                   |
| 爆桶工兵 | 30s / 14        | 近战·自爆·1.95 | 22 / 8 / 2     | 1.7 格内 0.95s 膨胀预警自爆；被击杀触发小殉爆伤敌                         | 荒野/熔炉；焦橙小骷髅+背负火药桶+引线火花+胸前炸弹              |
| 缚网猎手 | 35s / 8         | 远程·控场·1.55 | 26 / 8 / 2     | 8 格投网，0.55s 预警后铺 5s 减速 30% 网区                                 | 荒野/冰霜；苔绿兜帽+深紫披风+背负捕网木环                       |
| 霜语术士 | 50s / 6         | 远程·弹幕·1.5  | 30 / 9 / 2     | 慢速霜星母弹，到期/撞墙裂成 6 向冰晶并减速 15%                            | 冰霜；冰蓝尖帽袍+双肩冰晶簇+法杖冰青宝珠                        |
| 血祭医师 | 110s / 3        | 远程·支援·1.3  | 38 / 8 / 3     | 吟唱连线治疗最虚弱的 3 名友军，禁自疗/互奶/奶巨型精英                     | 地牢；深绯红袍+头顶血环+血珠挂饰+红宝珠                         |
| 死灵祭司 | 125s / 4        | 远程·召唤·1.3  | 44 / 10 / 3    | 吟唱召唤 3 只无收益脆骨骷髅（每祭司 5 / 全场 24 上限）                    | 地牢/冰霜；青碧尖帽袍+骨冠+三颗悬浮魂火晶石                     |
| 夜翼蝠   | 28s / 14        | 近战·高速·2.75 | 14 / 6 / 1     | 半径 3.2 格环绕盘旋，0.45s 紫蓝预警后 ×3.3 俯冲 0.5s，扑空拉起            | 荒野/地牢；暗紫蓝翼兽+亮蓝折面蝠翼+粉紫发光眼，最小非人形空军   |
| 石像鬼   | 70s / 5         | 近战·坦克·0.82 | 92 / 18 / 4    | 2.2–6.5 格 0.55s 阴影预警后 ×10 滑翔 0.65s，落地石化 1.6s 且承伤 ×1.35    | 地牢/冰霜；炭黑石甲+展开石翼+余烬双角/胸核/眼缝，最厚重剪影     |
| 腐尸投手 | 55s / 6         | 远程·炮击·0.95 | 46 / 11 / 2    | 9 格抛射，0.95s 落点预警后范围伤害并留 3.6s 毒池（每 0.5s 跳伤+减速 18%） | 荒野/熔炉；黄绿腐肤+鸟喙瘟疫面具+酸绿护目镜+腐胀肚腹+背囊       |
| 钩魂屠夫 | 85s / 6         | 近战·控制·1.25 | 58 / 15 / 3    | 2.3–7.4 格细红线锁向甩出钩索，命中把玩家拉回 2.4 格（可闪避/被墙挡）      | 地牢/熔炉；黑褐兜帽+铁面罩余烬眼+巨大铁钩锁链+血渍围裙+暗红披风 |

**主题生态**：四张地图共享全部 15 种怪，但扩充怪按 4 套主题权重形成辨识度——荒野多缚网猎手 / 爆桶工兵 / 夜翼蝠 / 腐尸投手；地牢多骸骨盾卫 / 血祭医师 / 死灵祭司 / 石像鬼 / 钩魂屠夫；熔岩工坊多爆桶工兵 / 腐尸投手 / 钩魂屠夫；冰霜墓穴多霜语术士 / 石像鬼 / 骸骨盾卫。主题只改变扩充怪内部构成，总份额（封顶 32%）与前 20s 旧 5 种手感不变，每次选种只消费 1 次 `rng`。

**美工分析**：全局遵循「30° 正交低模 + 三阶赛璐璐 + 高饱和固有色 + 1px 深描边 + 不放大头部」的 Q 版卡通语言，使怪物与四主题地面（低饱和冷灰石台/暖褐熔炉/冰蓝墓穴/草绿荒野）天然分层；差异度靠三层设计保证——① **剪影**：人形/兽形/翼兽/重甲翼像/臃肿鸟喙/兜帽铁钩六类外轮廓，小型怪约 39–53px、大型怪约 49–77px（夜翼蝠 39px 最灵巧，石像鬼约 65px、腐尸投手约 66px、钩魂屠夫约 58px，憎恶约 77px 最魁梧）；② **主色占位**：每种怪独占一组主色+发光强调色（骨白+宝蓝、绯红、草绿、亮紫、暖橙+炭黑、铁青+藏青、焦橙、苔绿+紫、冰蓝、深红+白、青碧、暗紫蓝+亮蓝+洋红、炭灰+琥珀、黄绿+酸绿、黑褐+血红），避免与相邻怪撞色；③ **读招色**：橙色粗线=蛮兵冲锋、蓝白扇形=盾卫盾击、橙红扩散=爆桶、草绿准星=网区、紫蓝警示带=蝠扑、宽黑带+琥珀=石像鬼滑翔、黄绿缩圈+毒泡=投手炮击、细红线+准星=屠夫钩索，预警形状、颜色、粗细互不混淆。正/背/死亡序列共用同一相机标定与脚底锚点，背身逃跑与倒地尸体同样保持辨识度。

## 操作与 URL 参数

| 操作         | 桌面                                  | 移动端                     |
| ------------ | ------------------------------------- | -------------------------- |
| 移动         | WASD / 方向键（屏幕方向映射等距世界） | 按住画布空白处拖出虚拟摇杆 |
| 初始普攻     | 自动连续施放                          | 自动连续施放               |
| 已学职业技能 | 1–6 键 / 点击技能槽                   | 点击技能槽                 |
| 冲刺         | 空格                                  | 右下「冲」按钮             |
| 大招         | Q / E / 点击大招按钮                  | 点击大招按钮               |
| 职业主动技能 | F（法师「唤醒」）/ 点击唤醒按钮       | 点击「唤醒」按钮           |
| 选卡         | 点击或 1 / 2 / 3 / 4                  | 点击                       |
| 重抽         | R / 点击重抽按钮                      | 点击重抽按钮               |
| 静音         | M / HUD「音乐」按钮                   | HUD「音乐」按钮            |
| 暂停         | Esc / P / 暂停按钮（切后台自动暂停）  | 「暂停」按钮               |

- `?map=wilds-infinite|dungeon-infinite|forge-infinite|frost-infinite`：指定地图主题。
- `?seed=<整数>`：固定单局种子与地图布局（优先于开始页种子输入框）。
- `?art=legacy`：切回 0x72 像素立牌与程序化墙砖（默认 v2 预渲染美术）。
- `?fx=low`：关闭相机 Bloom 与调色矩阵并缩减爆炸/刀光/焦痕等特效池槽位。

### 移动端体验

- **高分屏清晰度**：画布 backing store 按设备像素比放大（手机最高 2.5 倍、桌面最高 2 倍，并按总像素预算封顶），相机缩放同步乘以 DPR 保持视野大小不变；由 `src/core/viewport.ts` 纯逻辑推导，`scale` 使用 `NONE + zoom` 模式并在视口变化时重建尺寸。
- **取消页面缩放**：`viewport-fit=cover` + `user-scalable=no`，CSS `touch-action`（画布 `none`、面板 `pan-y`）与 JS 拦截 iOS `gesture*`、多指触摸、双击与 Ctrl+滚轮；输入框字号 16px 防止 iOS 聚焦自动放大。
- **减少误触**：HUD 面板与底部操作区接收触摸不再穿透到画布摇杆；手机底部按钮改为右下 3 列技能网格，技能槽 46px、冲刺 50px、大招 60px 并加大间距，摇杆带 10px 径向死区与归一化输出；触屏去掉粘滞 hover 位移，切后台 / 失焦自动松开摇杆；刘海屏与底部 Home 条通过 `env(safe-area-inset-*)` 留白。

## 目录概览

```text
src/
  main.ts / style.css       入口（Phaser.Game、BootScene + GameScene）与全部 DOM UI 样式
  core/                     纯逻辑（无 Phaser / DOM）：iso、terrain、mapgen、districtMapgen（96×96 片区蓝图）、flowField、collision、
                            classes、skills、mastery、cards、run、skillPatterns、skillVisuals、
                            landmarks、regions（片区滞留与探访记忆）、terrainEvents、fieldEvents、minimap、viewport（移动端清晰度/缩放/摇杆死区）、enemies、spawn、enemyAi、events、
                            loot、mechanics、combat、pool、rng、artStyle、audioState、relics、boss、meta、stats、
                            balance（加载校验并冻结 balance.json）、rewardQueue（奖励弹窗队列纯推导）（均有单测）
  scenes/                   BootScene、GameScene（主编排，MAX_* 上限取自 balance.json）、skillImpactVfx（技能命中/范围表现）、
                            fxPalette、groundChunks、propPool、structurePool（建筑墙片/屋顶）、structureTextures（程序化坡屋顶）、
                            particles、spriteFxPools、worldDressing、skillSignatureFx/Textures
  ui/                       ui.ts（DOM 界面）、icons.ts（SVG 映射）、hudState.ts（纯展示推导）
  audio/                    core.ts（AudioContext/总线/持久化）、music.ts、sfx.ts、audio.ts
  data/                     balance.json（集中玩法数值与池上限）、classes.json、skills.json、enemies.json、
                            cards.json、bosses.json、maps/dungeon-hall.json（测试样例）
  assets/                   icons/、fonts/（含 OFL 许可文本）、sprites/（legacy PNG 与 v2 WebP）、vfx/
tools/art/                  离线素材拉取（sources.json / fetch_assets.py）、legacy 降采样脚本与 Blender/PIL 复现管线（build_all.sh）
```

## 第三方素材与许可声明

外部资源只取所需子集。**新增素材前必须核对许可**：允许 CC0 / CC-BY / MIT / ISC / BSD / Apache-2.0 / OFL-1.1；禁用暴雪官方素材、GPL / AGPL / CC-BY-SA、无 LICENSE 素材及 AI 生成图片/音频。新增素材须在 `tools/art/sources.json` 记录固定 URL 与 SHA256，并把来源、作者、许可、修改说明与逐文件清单追加到本节。候选未接入素材清单见 [`PROPOSAL.md`](PROPOSAL.md)。

### 已接入资源总览

| 资源                                                            | 许可                             | 作者 / 来源                                                                         | 用途                                                                                                            |
| --------------------------------------------------------------- | -------------------------------- | ----------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| 0x72 · 16×16 DungeonTileset II                                  | CC0 1.0                          | Robert Norenberg（0x72），重上色 GrafxKid；<https://0x72.itch.io/dungeontileset-ii> | legacy 立牌、石柱、金币、旗帜与摆件（`src/assets/sprites/*.png`）                                               |
| Game Icons                                                      | CC BY 3.0（部分 Public Domain）  | lorc、delapouite、sbed 等（<https://game-icons.net/>）                              | 66 个单色 SVG 图标（去背景改 `currentColor`，逐文件作者见下表）；另有 25 个项目原创 SVG                         |
| KayKit Dungeon Remastered 1.0 / Adventurers 1.0 / Skeletons 1.0 | CC0 1.0                          | Kay Lousberg（KayKit）；GitHub `KayKit-Game-Assets`（固定 commit 见下表）           | v2 英雄/怪物立牌、正背/死亡/攻击动作、胸像、地砖墙柱、火盆与地面碎石蜡烛装饰（Blender 离线渲染衍生）            |
| Fox 模型与骨骼动画                                              | 模型 CC0 1.0；绑定动画 CC BY 4.0 | 模型 PixelMannen；绑定与动画 @tomkranis；Khronos glTF-Sample-Models `Fox.glb`       | 地狱犬 v2 正/背立牌与侧倒衍生序列（完整 CC BY 署名见下文第 5 节）                                               |
| Kenney Particle Pack 1.1 / Nature Kit 2.1                       | CC0 1.0                          | Kenney Vleugels（<https://kenney.nl/>）                                             | VFX 粒子/刀光贴图（`src/assets/vfx/`）与树木岩石立牌、草丛蕨类睡莲地面装饰                                      |
| Unity Labs Explosion00 Flipbook                                 | CC0 1.0                          | Unity Labs Paris / Thomas Iché（Unity Technologies）                                | `explosion-sheet.webp` 与可染色 `burst-sheet.webp`（25 帧抽 12 帧重排）                                         |
| Drummyfish · 4 hand-painted ground textures                     | CC0 1.0                          | Drummyfish（<https://opengameart.org/content/4-hand-painted-ground-textures>）      | 取 `grass_34.png` / `dirt_9.png` 等距重采样为荒野草甸/草丛/土路/湿泥材质                                        |
| Cinzel / Fusion Pixel Font                                      | OFL-1.1                          | The Cinzel Project Authors；TakWolf                                                 | 英文展示子集 `cinzel-700.woff2` 与中文像素子集 `fusion-pixel-12px.woff2`（许可文本随 `src/assets/fonts/` 分发） |
| Phaser 3.90                                                     | MIT                              | Phaser Contributors（<https://github.com/phaserjs/phaser>）                         | 唯一运行时 npm 依赖                                                                                             |

另有大量纯代码程序化原创贴图（`mat-*` 主题材质、法阵与桥板、`fx-v2-*` 高清弹体含第二批新增铁链钩索 `fx-v2-hook.webp`、软阴影、`fx-sig-*` 技能签名贴图、legacy 地砖兜底、运行时 Canvas 烘焙的 fx-chest 宝箱贴图与 25 个原创 SVG；圣遗物卡片与 HUD 图标复用上方已署名 Game Icons）均无外部像素采样或第三方版权负担。离线工具链 `bash tools/art/build_all.sh` 可复现 v2 立牌与材质（原始包在 gitignore 的 `assets_src/`，按 `tools/art/sources.json` 固定 SHA256 校验）。

<details>
<summary>展开查看完整第三方逐文件署名与修改说明</summary>

### 1. Game Icons（CC BY 3.0）

- 来源：<https://game-icons.net/> · 仓库：<https://github.com/game-icons/icons>
- 许可：[Creative Commons Attribution 3.0 Unported (CC BY 3.0)](https://creativecommons.org/licenses/by/3.0/)
- 修改：删除图标自带的黑色方形背景；将前景填充改为 `currentColor` 以便界面按主题染色；重命名为本项目使用的文件名。
- 文件位置：`src/assets/icons/*.svg` 中来自 game-icons.net 的 66 个图标（其余 25 个为本项目原创 SVG，见下文「项目原创图标与程序化技能特效贴图」）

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
| `terrain-lava.svg` | `lava` | sbed（game-icons.net 贡献者） | <https://game-icons.net/1x1/sbed/lava.html> |
| `terrain-ice.svg` | `snowflake-2` | lorc（game-icons.net 贡献者） | <https://game-icons.net/1x1/lorc/snowflake-2.html> |
| `terrain-swamp.svg` | `poison` | sbed（game-icons.net 贡献者） | <https://game-icons.net/1x1/sbed/poison.html> |
| `terrain-grass.svg` | `grass` | delapouite（game-icons.net 贡献者） | <https://game-icons.net/1x1/delapouite/grass.html> |
| `terrain-rune.svg` | `rune-stone` | lorc（game-icons.net 贡献者） | <https://game-icons.net/1x1/lorc/rune-stone.html> |
| `terrain-tree.svg` | `oak` | lorc（game-icons.net 贡献者） | <https://game-icons.net/1x1/lorc/oak.html> |
| `terrain-water.svg` | `river` | delapouite（game-icons.net 贡献者） | <https://game-icons.net/1x1/delapouite/river.html> |
| `skill-meteor.svg` | `burning-meteor` | lorc（game-icons.net 贡献者） | <https://game-icons.net/1x1/lorc/burning-meteor.html> |
| `skill-storm-orb.svg` | `thunderball` | lorc（game-icons.net 贡献者） | <https://game-icons.net/1x1/lorc/thunderball.html> |
| `skill-blade-ring.svg` | `spinning-blades` | lorc（game-icons.net 贡献者） | <https://game-icons.net/1x1/lorc/spinning-blades.html> |
| `skill-venom-nova.svg` | `poison-gas` | lorc（game-icons.net 贡献者） | <https://game-icons.net/1x1/lorc/poison-gas.html> |
| `skill-holy-fan.svg` | `sparkles` | delapouite（game-icons.net 贡献者） | <https://game-icons.net/1x1/delapouite/sparkles.html> |
| `skill-arcane-barrier.svg` | `barrier` | delapouite（game-icons.net 贡献者） | <https://game-icons.net/1x1/delapouite/barrier.html> |
| `card-corpse-blast.svg` | `explosion-rays` | lorc（game-icons.net 贡献者） | <https://game-icons.net/1x1/lorc/explosion-rays.html> |
| `card-ricochet.svg` | `bouncing-sword` | lorc（game-icons.net 贡献者） | <https://game-icons.net/1x1/lorc/bouncing-sword.html> |
| `card-chain-lightning.svg` | `lightning-arc` | lorc（game-icons.net 贡献者） | <https://game-icons.net/1x1/lorc/lightning-arc.html> |

#### 1.1 项目原创图标与程序化技能特效贴图（无外部版权依赖）

- 以下 25 个图标（21 个技能图标、2 个地形图标 `terrain-path.svg`、`terrain-bridge.svg` 与 2 个新增原创图标 `ui-wake.svg`、`card-mana-orb.svg`）为本项目原创矢量绘制（单色 `fill="currentColor"`），随项目代码一并许可，不涉及第三方版权：
  `skill-seismic-rend.svg`、`skill-sword-fall.svg`、`skill-arcane-beam.svg`、`skill-wind-piercer.svg`、`skill-hunter-net.svg`、`skill-shadow-cross.svg`、`skill-blade-dance.svg`、`skill-sacred-halo.svg`、`skill-seraph-orbit.svg`、`skill-holy-lance.svg`、`skill-shield-bash.svg`、`skill-hammer-toss.svg`、`skill-explosive-shot.svg`、`skill-light-pillar.svg`、`skill-hunter-backlash.svg`、`skill-rogue-backlash.svg`、`skill-vanish.svg`、`skill-shadow-whip.svg`、`skill-holy-surge.svg`、`skill-devouring-plague.svg`（噬灵瘟疫原创骷髅瘟疫波图标）、`skill-blood-edge.svg`（血刃原创血滴双刃图标）、`ui-wake.svg`（法师「唤醒」奥术日芒图标）、`card-mana-orb.svg`（回蓝宝珠圆环水滴图标）。
- 职业技能专属视觉签名贴图（法阵、准星、捕兽网、地缝、十字影刃、圣盾、月牙剑气、冰晶枪、猎人迅捷快箭与贯星重箭、毒牙、日食法球、战锤、巨剑、捕兽网、光柱、冰刺、岩刺等 `fx-sig-*` 贴图）由 `src/scenes/skillSignatureTextures.ts` 在运行时以 Phaser Graphics 程序化绘制，未使用任何外部图片素材。

### 2. 0x72 · 16×16 DungeonTileset II（CC0 1.0）

- 作者：Robert Norenberg（0x72），重上色：GrafxKid
- 原始发布：<https://0x72.itch.io/dungeontileset-ii>（作者声明可自由使用、修改与商用，无需署名）
- 获取来源（GitHub 镜像）：<https://github.com/Tiddybub/2d-assets/tree/main/fantasy/0x72-dungeon-tileset-ii>（`frames/` 逐帧文件）
- 许可：CC0 1.0 Universal（<https://creativecommons.org/publicdomain/zero/1.0/>）
- 修改：
  - 角色立牌按最近邻放大（常规 16×28 帧 2 倍、天使 16×16 帧 3 倍、食人魔 32×36 帧 1.5 倍），逐帧叠加程序化柔边脚底阴影与职业色脚环（英雄）/ 脚底阴影（敌人），拼成 8 帧横向序列图（512×72，每帧 64×72，0–3 待机 / 4–7 奔跑，脚底对齐 y=62）。
  - 石柱裁去透明边后按最近邻放大 2 倍并加阴影，输出 64×120（脚底 y=104）。
  - 金币 `coin_anim_f0..3` 按最近邻放大 2 倍并居中拼成 4 帧序列（16×16 帧，64×16）；旗帜 `wall_banner_{red,blue,green,yellow}` 与地面小摆件（`skull`、`flask_*`）按最近邻放大 2 倍，分别拼成 4 帧（32×32 帧，128×32）与 8 帧（32×32 帧，256×32）横向序列图。
- 文件位置：`src/assets/sprites/`

| 本项目文件          | 原始帧（`frames/`）                                                                                     | 用途                               |
| ------------------- | ------------------------------------------------------------------------------------------------------- | ---------------------------------- |
| `hero-warrior.png`  | `dwarf_m_idle_anim_f0..3.png` + `dwarf_m_run_anim_f0..3.png`                                            | 战士立牌序列                       |
| `hero-mage.png`     | `wizzard_m_idle_anim_f0..3.png` + `wizzard_m_run_anim_f0..3.png`                                        | 法师立牌序列                       |
| `hero-hunter.png`   | `elf_m_idle_anim_f0..3.png` + `elf_m_run_anim_f0..3.png`                                                | 猎人立牌序列                       |
| `hero-rogue.png`    | `doc_idle_anim_f0..3.png` + `doc_run_anim_f0..3.png`                                                    | 潜行者立牌序列                     |
| `hero-priest.png`   | `angel_idle_anim_f0..3.png` + `angel_run_anim_f0..3.png`                                                | 牧师立牌序列                       |
| `hero-paladin.png`  | `knight_m_idle_anim_f0..3.png` + `knight_m_run_anim_f0..3.png`                                          | 圣骑士立牌序列                     |
| `enemy-slime.png`   | `skelet_idle_anim_f0..3.png` + `skelet_run_anim_f0..3.png`                                              | 小怪「骷髅兵」序列                 |
| `enemy-runner.png`  | `imp_idle_anim_f0..3.png` + `imp_run_anim_f0..3.png`                                                    | 小怪「地狱犬」序列                 |
| `enemy-brute.png`   | `ogre_idle_anim_f0..3.png` + `ogre_run_anim_f0..3.png`                                                  | 小怪「憎恶」序列                   |
| `enemy-spitter.png` | `orc_shaman_idle_anim_f0..3.png` + `orc_shaman_run_anim_f0..3.png`（2 倍最近邻，64×72 帧、脚底 y=62）   | 小怪「暗影萨满」序列（远程暗影弹） |
| `enemy-charger.png` | `orc_warrior_idle_anim_f0..3.png` + `orc_warrior_run_anim_f0..3.png`（2 倍最近邻，64×72 帧、脚底 y=62） | 小怪「兽人蛮兵」序列（蓄力冲锋）   |
| `prop-pillar.png`   | `column.png`                                                                                            | 地图「石柱」立牌道具               |
| `fx-coin.png`       | `coin_anim_f0..3.png`                                                                                   | 金币 4 帧旋转动画                  |
| `prop-banner.png`   | `wall_banner_{red,blue,green,yellow}.png`                                                               | 墙面旗帜（4 色）                   |
| `decor-items.png`   | `skull.png`、`flask_{red,blue,green}.png`、`flask_big_{red,blue,green,yellow}.png`                      | 地面小摆件（8 帧）                 |

### 3. Fusion Pixel Font（OFL-1.1）

- 名称：缝合像素字体 Fusion Pixel Font（12px proportional · zh_hans）
- 作者：TakWolf（<https://github.com/TakWolf/fusion-pixel-font>）
- 许可：SIL Open Font License 1.1（<https://openfontlicense.org>）；完整许可文本与上游内嵌字体许可见 `src/assets/fonts/OFL.txt` 与 `src/assets/fonts/licenses/`
- 修改：按本项目当前界面 / 文案用到的全部字符（约 1033 字）使用 `pyftsubset` 子集化为 `fusion-pixel-12px.woff2`（约 38 KB），未改动字形轮廓；现主要用于 HUD 数字、按钮与小标签等像素展示文字（v2 大标题用 CinzelDS / 中文衬线展示栈，正文保留系统字体栈）。
- 文件位置：`src/assets/fonts/`

### 4. KayKit 3D 模型包（CC0 1.0，离线预渲染为 2D 立牌与场景贴图）

- 作者：Kay Lousberg（KayKit，<https://www.kaylousberg.com/>）
- 许可：[Creative Commons Zero 1.0 Universal (CC0 1.0)](https://creativecommons.org/publicdomain/zero/1.0/)（各包内 `LICENSE.txt` 已逐一核对为 CC0）
- 总修改说明：用 Blender 从原始 GLB / glTF 导入模型，按本场景相机角度（地面仰角 30° 正交相机）与卡通三点布光 `add_hero_lighting`（英雄与怪物统一使用；另有环境道具用 `add_unit_lighting`）离线渲染为 2D 图像；卡通单位统一经 `convert_material_to_cel` 做三阶色阶化（`ShaderToRGB` 明暗分阶乘固有色后 Emission 直出）；角色选择特定装备节点显隐、HSV 材质重染、低高光哑光卡通纯色材质（`flat` 线性色）或按多边形 UV 贴图颜色分面染色（`dye_polygons` 仅染布料/皮肤面、保留皮革毛发与原材质面；`recolor_uv_palette` 按调色板整体替换色块）；挂载纯代码 bmesh 构建的原创几何配件（无外部素材、零第三方许可负担）与同包其他装备网格（如将 `Rogue_Hooded.glb` 兜帽蒙皮迁移至法师骨架作牧师兜帽）；背面、死亡与攻击序列直接复用正面全量渲染保存的 `cam_meta.json` 相机参数，经 PIL 水平镜像匹配游戏投影、围绕脚底锚点 `(64,124)` 对齐并叠加细深色外描边（`tools/art/sprite_post.py`）后压缩为 WebP。属于对原始 3D 模型的渲染与改编，未使用任何 AI 生成图片。

| 原始包（固定 commit）                                                               | 来源                                                                                                | 本仓库生成文件                                                                                            | 使用原始模型与修改要点                                                                                                                                                                                                                                            |
| ----------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| KayKit Dungeon Remastered 1.0（`b0ca9bd96a8072ab36a3a5464f00ed1e06a16d07`）         | <https://github.com/KayKit-Game-Assets/KayKit-Dungeon-Remastered-1.0>                               | `src/assets/sprites/v2/tile-floor.webp`、`tile-floor-v1.webp`、`tile-floor-v2.webp`、`tile-floor-v3.webp` | `floor_tile_large` / `floor_tile_small` / `floor_tile_small_broken_A` / `floor_tile_small_broken_B`；顶视正交渲染后精确仿射为 80×40 菱形并做冷灰蓝调色                                                                                                            |
| 同上                                                                                | 同上                                                                                                | `src/assets/sprites/v2/prop-wall.webp`、`prop-wall-1.webp`、`prop-wall-2.webp`                            | 由 `wall` 或 `wall_cracked` 两面 4m 墙段 + `floor_tile_large` 顶盖拼成 4×4m 实心墙块渲染，`prop-wall-2` 做暖色石色调；WebP（显示尺寸 80×72）                                                                                                                      |
| 同上                                                                                | 同上                                                                                                | `src/assets/sprites/v2/prop-pillar.webp`                                                                  | `pillar.gltf.glb` 按 (x,y) 1.35、z 1.8 比例缩放渲染，精确仿射为 128×240 贴图（显示尺寸 64×120）                                                                                                                                                                   |
| KayKit Adventurers Character Pack 1.0（`672074b73ba276876a19e8816ecdc5241817ab47`） | <https://github.com/KayKit-Game-Assets/KayKit-Character-Pack-Adventures-1.0>                        | `src/assets/sprites/v2/hero-warrior.webp`                                                                 | `Knight.glb`：`2H_Sword`（隐藏其余刀剑盾），原生 Q 版比例 + 赛璐璐三阶色阶材质与明亮卡通布光，冷亮银甲、鲜红披风、亮钢金边肩甲与原创红盔缨，`Idle` + `Running_A` 各 8 帧                                                                                          |
| 同上                                                                                | 同上                                                                                                | `src/assets/sprites/v2/hero-paladin.webp`                                                                 | `Knight.glb`：`1H_Sword` + `Rectangle_Shield`（隐藏其余武器），原生 Q 版比例 + 赛璐璐三阶色阶材质与明亮卡通布光，暖金甲与金披风、原创金翼肩甲与自适应头盔金十字冠，`Idle` + `Running_A`                                                                           |
| 同上                                                                                | 同上                                                                                                | `src/assets/sprites/v2/hero-mage.webp`                                                                    | `Mage.glb`：保留 `Mage_Hat` + `2H_Staff`，原生 Q 版比例 + 赛璐璐三阶色阶材质与明亮卡通布光，宝蓝纯色帽与蓝袍（UV 分面保留手/皮带原色），法杖顶原绿珠位置覆盖蓝色发光宝珠，`Idle` + `Running_A`                                                                    |
| 同上                                                                                | 同上                                                                                                | `src/assets/sprites/v2/hero-priest.webp`                                                                  | `Mage.glb`：隐藏 `Mage_Hat` 与 `Mage_Head`，借用同骨架 `Rogue_Hooded.glb` 的 `Rogue_Head_Hooded` 蒙皮（原生 Q 版比例，UV 染象牙白兜帽布、脸发原色），象牙白袍、金披风、金色领环与头顶水平金环圣光环，`2H_Staff` 金色杖珠 + `Spellbook_open`，`Idle` + `Running_A` |
| 同上                                                                                | 同上                                                                                                | `src/assets/sprites/v2/hero-hunter.webp`                                                                  | `Rogue_Hooded.glb`：保留 `Rogue_Head_Hooded`（兜帽布染翠绿）、`Rogue_Cape` 与 `2H_Crossbow`，原生 Q 版比例，背部斜跨 `Assets/gltf/quiver.gltf` 箭袋与红白箭羽，兜帽侧插原创红色单片羽饰，`2H_Ranged_Aiming` + `Running_A`                                         |
| 同上                                                                                | 同上                                                                                                | `src/assets/sprites/v2/hero-rogue.webp`                                                                   | `Rogue_Hooded.glb`：隐藏 `Rogue_Cape` 呈修身刺客剪影，保留双刃与兜帽，原生 Q 版比例，兜帽染鲜亮紫罗兰、衣身/袖子染深紫黑（脸与手保留原肤色），`Idle` + `Running_A`                                                                                                |
| 同上                                                                                | 同上                                                                                                | `src/assets/sprites/v2/enemy-brute.webp`（小怪「憎恶」）                                                  | `Barbarian.glb`：隐藏帽与披风，保留 `2H_Axe`，根缩放 (1.14,1.14,0.98) 加宽体格，UV 分面 `non_skin` 仅染亮草绿皮肤（保留皮甲/毛发/裤装原材质），原创单侧大尖刺肩甲、背部骨刺与下颌獠牙，卡通三点布光，`Idle` + `Running_A`                                         |
| 同上                                                                                | 同上                                                                                                | `src/assets/sprites/v2/enemy-charger.webp`（小怪「兽人蛮兵」）                                            | `Barbarian.glb`：保留 `Barbarian_Hat` + `1H_Axe` + `Barbarian_Round_Shield`，深炭铁盔纯色材质与暖橙皮肤（`non_skin` UV 分面仅染皮肤），铁肩甲与原创头盔两侧外展象牙弯角，卡通三点布光，`Idle` + `Running_A`                                                       |
| KayKit Character Pack: Skeletons 1.0（`15b62b9bad122f72926c10fb14d622c73819fa54`）  | <https://github.com/KayKit-Game-Assets/KayKit-Character-Pack-Skeletons-1.0>                         | `src/assets/sprites/v2/enemy-slime.webp`（小怪「骷髅兵」）                                                | `Skeleton_Warrior.glb` + `Assets/gltf/Skeleton_Blade.gltf`（绑 `handslot.r`）+ `Skeleton_Shield_Small_A.gltf`（绑 `handslot.l`），亮象牙骨色、宝蓝披风纯色材质与钢蓝灰头盔、眼部青蓝自发光，卡通三点布光，`Idle` + `Running_A`                                    |
| 同上                                                                                | 同上                                                                                                | `src/assets/sprites/v2/enemy-spitter.webp`（小怪「暗影萨满」）                                            | `Skeleton_Mage.glb` + `Skeleton_Staff.gltf`（绑 `handslot.r`），亮紫罗兰帽纯色材质与紫袍重染、亮象牙颅骨、粉紫眼部自发光与杖端粉紫发光宝珠，卡通三点布光，`Idle` + `Running_A`                                                                                    |
| KayKit Character Pack: Skeletons 1.0（`15b62b9bad122f72926c10fb14d622c73819fa54`）  | <https://github.com/KayKit-Game-Assets/KayKit-Character-Pack-Skeletons-1.0>                         | `src/assets/sprites/v2/enemy-bulwark.webp`（骸骨盾卫）                                                    | `Skeleton_Warrior.glb` + `Skeleton_Blade.gltf` + 大号盾 `Skeleton_Shield_Large_A.gltf`，藏青披风与铁青盔甲纯色材质，原创 bmesh 双肩钢板、铁尖与胸前十字徽，`Idle` + `Running_A`，CC0 1.0 Kay Lousberg 衍生                                                        |
| 同上                                                                                | 同上                                                                                                | `src/assets/sprites/v2/enemy-bomber.webp`（爆桶工兵）                                                     | `Skeleton_Minion.glb` 暖橙披风与焦橙皮肤重染，原创 bmesh 背负铁箍火药木桶、引线火花球与胸前铁炸弹（自发光材质保留 `keep_emissive`），`Idle` + `Running_A`，CC0 1.0 Kay Lousberg 衍生                                                                              |
| 同上                                                                                | 同上                                                                                                | `src/assets/sprites/v2/enemy-weaver.webp`（缚网猎手）                                                     | `Skeleton_Rogue.glb` + `Skeleton_Blade.gltf`，苔绿兜帽、深紫披风与绿甲纯色材质，原创 bmesh 肩上方斜挂捕网木环与交叉网线，`Idle` + `Running_A`，CC0 1.0 Kay Lousberg 衍生                                                                                          |
| KayKit Character Pack: Adventurers 1.0                                              | <https://github.com/KayKit-Game-Assets/KayKit-Character-Pack-Adventurers-1.0>                       | `src/assets/sprites/v2/enemy-frostcaster.webp`（霜语术士）                                                | `Mage.glb` + 自带 `Mage_Hat`/`2H_Staff`，冰蓝帽袍披风纯色材质、双肩原创 bmesh 冰晶簇与法杖顶冰青发光宝珠（UV 绿珠位覆盖），`Idle` + `Running_A`，CC0 1.0 Kay Lousberg 衍生                                                                                        |
| KayKit Character Pack: Skeletons 1.0（`15b62b9bad122f72926c10fb14d622c73819fa54`）  | <https://github.com/KayKit-Game-Assets/KayKit-Character-Pack-Skeletons-1.0>                         | `src/assets/sprites/v2/enemy-medic.webp`（血祭医师）                                                      | `Skeleton_Mage.glb`（隐藏帽）+ `Skeleton_Staff.gltf`，深绯红袍与绯红眼部自发光、杖端红宝珠，原创 bmesh 头顶水平血环与背部血珠挂饰，敌方治疗特效统一暗红/绯红，`Idle` + `Running_A`，CC0 1.0 Kay Lousberg 衍生                                                     |
| 同上                                                                                | 同上                                                                                                | `src/assets/sprites/v2/enemy-necro.webp`（死灵祭司）                                                      | `Skeleton_Mage.glb` + `Skeleton_Mage_Hat` + `Skeleton_Staff.gltf`，青碧帽袍与青绿魂火眼部自发光、杖端青绿宝珠，原创 bmesh 骨冠尖角与三颗悬浮魂火晶石，`Idle` + `Running_A`，CC0 1.0 Kay Lousberg 衍生                                                             |
| Fox（同「地狱犬」）模型 CC0 1.0 / 绑定动画 CC BY 4.0（@tomkranis）                  | <https://github.com/KhronosGroup/glTF-Sample-Models/tree/main/2.0/Fox/glTF-Binary>（说明见第 5 节） | `src/assets/sprites/v2/enemy-nightwing.webp`（夜翼蝠）                                                    | `Fox.glb`（模型 CC0，绑定与 `Survey`/`Run` 动画 CC BY 4.0 @tomkranis，同 `enemy-runner`）：UV 色板重染为暗紫蓝蝠色，根缩放 (1.0,1.0,0.94)，原创 bmesh 双翼（翼膜、亮蓝翼骨与翼爪）及粉紫自发光眼，`Survey` + `Run`，明亮卡通布光 + 1px 描边                       |
| KayKit Character Pack: Adventurers 1.0                                              | <https://github.com/KayKit-Game-Assets/KayKit-Character-Pack-Adventurers-1.0>                       | `src/assets/sprites/v2/enemy-gargoyle.webp`（石像鬼）                                                     | `Knight.glb`（保留头/身/四肢/头盔），深炭石肤与石板蓝灰纯色材质，原创 bmesh 双翼、肩甲、双角与琥珀发光眼，`Idle` + `Running_A`，CC0 1.0 Kay Lousberg 衍生                                                                                                         |
| KayKit Character Pack: Adventurers 1.0                                              | <https://github.com/KayKit-Game-Assets/KayKit-Character-Pack-Adventurers-1.0>                       | `src/assets/sprites/v2/enemy-hurler.webp`（腐尸投手）                                                     | `Barbarian.glb`（保留身/帽/披风），`non_skin` UV 分面染黄绿腐肤、深褐皮帽披风，原创 bmesh 腐胀腹部（酸绿发光脓包）、背囊酸液罐与铁瘟疫面具（酸绿镜片），`Idle` + `Running_A`，CC0 1.0 Kay Lousberg 衍生                                                           |
| KayKit Character Pack: Adventurers 1.0                                              | <https://github.com/KayKit-Game-Assets/KayKit-Character-Pack-Adventurers-1.0>                       | `src/assets/sprites/v2/enemy-butcher.webp`（钩魂屠夫）                                                    | `Rogue_Hooded.glb`（保留兜帽/身/披风），黑褐装束与暗红披风，原创 bmesh 脏皮围裙与血渍、铁面罩与余烬红眼、背挂带血铁钩与锁链，`Idle` + `Running_A`，CC0 1.0 Kay Lousberg 衍生                                                                                      |

#### KayKit 衍生扩展贴图补充（同包 CC0，新增于 v2 后续迭代）

- **背面立牌序列**（`src/assets/sprites/v2/` 下，1024×288 WebP，128×144 帧，0–7 待机 / 8–15 奔跑）：
  - 来自 Adventurers 包：`hero-warrior-back.webp`、`hero-paladin-back.webp`（`Knight.glb`）、`hero-mage-back.webp`、`hero-priest-back.webp`（`Mage.glb`）、`hero-hunter-back.webp`（`Rogue_Hooded.glb`）、`hero-rogue-back.webp`（`Rogue_Hooded.glb`）。
  - 来自 Adventurers 包 `Barbarian.glb`：`enemy-brute-back.webp`、`enemy-charger-back.webp`。
  - 来自 Skeletons 包：`enemy-slime-back.webp`（`Skeleton_Warrior.glb` + 同前刀剑盾）、`enemy-spitter-back.webp`（`Skeleton_Mage.glb` + 法杖）。
  - 第一批新怪背面：`enemy-bulwark-back.webp`、`enemy-bomber-back.webp`、`enemy-weaver-back.webp`、`enemy-medic-back.webp`、`enemy-necro-back.webp`（Skeletons 包），以及 `enemy-frostcaster-back.webp`（Adventurers 包 `Mage.glb` 冰蓝变体），许可与处理同各自正面。
  - 第二批扩充怪背面：`enemy-nightwing-back.webp`（Fox CC0 模型 / CC BY 4.0 绑定动画）、`enemy-gargoyle-back.webp`（`Knight.glb`）、`enemy-hurler-back.webp`（`Barbarian.glb`）、`enemy-butcher-back.webp`（`Rogue_Hooded.glb`），许可与处理同各自正面。
  - 处理方式：装备、材质与配件同正面；直接读取正面全量渲染写出的 `cam_meta.json` 相机参数（`ortho_scale`/`location`/`rotation_euler`），模型外层 Empty 绕竖直轴旋转 180° 后渲染，PIL 镜像并按 `min(正面 fit_k, 背面安全 k)` 围绕脚底 `(64,124)` 统一收边并叠加 1px 描边。死亡序列同样加载正面 `cam_meta.json` 保证倒地前后同比例。
- **死亡倒地序列**（`src/assets/sprites/v2/` 下，1024×144 WebP，8 帧 × 128×144）：
  - `hero-warrior-death.webp`、`hero-paladin-death.webp`、`hero-mage-death.webp`、`hero-priest-death.webp`、`hero-hunter-death.webp`、`hero-rogue-death.webp`（对应上表英雄各自模型播放 `Death_A`）；`enemy-slime-death.webp`（`Skeleton_Warrior` `Death_A`）、`enemy-spitter-death.webp`（`Skeleton_Mage` `Death_A`）；`enemy-brute-death.webp`、`enemy-charger-death.webp`（`Barbarian` `Death_A`）。 第一批新怪死亡序列：`enemy-bulwark-death.webp`、`enemy-bomber-death.webp`、`enemy-weaver-death.webp`、`enemy-frostcaster-death.webp`、`enemy-medic-death.webp`、`enemy-necro-death.webp`（各自底模 `Death_A`）。第二批新怪死亡序列：`enemy-gargoyle-death.webp`、`enemy-hurler-death.webp`、`enemy-butcher-death.webp`（各自底模 `Death_A`），`enemy-nightwing-death.webp` 与 `enemy-runner` 相同用正面站立帧绕脚底旋转 0/-14/-30/-46/-60/-70/-74/-74 度生成。
  - **第一批新怪 legacy 立牌**（`src/assets/sprites/enemy-bulwark.png`、`enemy-bomber.png`、`enemy-weaver.png`、`enemy-frostcaster.png`、`enemy-medic.png`、`enemy-necro.png`）：取上述 KayKit CC0 模型的正面 8 帧待机立牌降采样为 64×72 帧（512×72、脚底 y=62），不来自 0x72，许可随对应 KayKit CC0 1.0 衍生。
  - **第二批扩充怪 legacy 立牌**（`src/assets/sprites/enemy-nightwing.png`、`enemy-gargoyle.png`、`enemy-hurler.png`、`enemy-butcher.png`）：由 `tools/art/assemble_legacy_units.py` 从各自 v2 正面立牌（Fox / KayKit CC0 衍生）抽样 4 待机 + 4 奔跑帧降采样为 64×72 帧（512×72、脚底 y=62），许可随各自正面来源。
  - 处理方式：同一 `Death_A` 动作前 6 帧过渡、后 2 帧停在躺地终态，PIL 按正面同一 `fit_k` 缩放并确保不越出单元边界。狐狸（CC0/CC-BY）死亡序列见下一节单独说明。
- **职业 3D 胸像**（192×192 WebP，CSS 引用）：
  - `src/assets/sprites/v2/portrait-warrior.webp`、`portrait-paladin.webp`（`Knight.glb`）；`portrait-mage.webp`、`portrait-priest.webp`（`Mage.glb`）；`portrait-hunter.webp`（`Rogue_Hooded.glb`）；`portrait-rogue.webp`（`Rogue_Hooded.glb`）。
  - 修改：使用与对应立牌相同的装备/材质/配件与角色三点布光，近景正交胸像构图渲染（脖子/头部高度锚点，`c=130`），叠加细描边后底部 22% alpha 线性渐隐并整体下移 14px 留白，输出 WebP。
- **火盆立牌** `src/assets/sprites/v2/prop-torch.webp`：来自 Dungeon Remastered 的 `torch_lit.gltf.glb`，整体缩放至约 3.3m 高度离线渲染并精确仿射到 128×192 贴图（脚底锚点 y=184）。

#### KayKit 第三批衍生资源：攻击动作、建筑墙构件与主题换色皮肤（CC0 1.0）

以下文件均由本节前列出的同一批 KayKit CC0 模型离线渲染或由这些渲染结果在 PIL 中调色生成，许可均为 **CC0 1.0**（作者 Kay Lousberg，来源链接见本节上表），属衍生修改产物，未使用 AI 生成图片。

- **6 套攻击 / 施法动作序列**（`1024×144` WebP，8 帧横向、单帧 128×144、脚底 y=124）：
  - `src/assets/sprites/v2/hero-warrior-attack.webp`：`Knight.glb` 播放 `2H_Melee_Attack_Slice`；
  - `src/assets/sprites/v2/hero-paladin-attack.webp`：`Knight.glb` 播放 `1H_Melee_Attack_Slice_Horizontal`；
  - `src/assets/sprites/v2/hero-mage-attack.webp`：`Mage.glb` 播放 `Spellcast_Shoot`；
  - `src/assets/sprites/v2/hero-priest-attack.webp`：`Mage.glb`（牧师装备配置）播放 `Spellcast_Shoot`；
  - `src/assets/sprites/v2/hero-hunter-attack.webp`：`Rogue_Hooded.glb`（猎人装备配置）播放 `2H_Ranged_Shoot`；
  - `src/assets/sprites/v2/hero-rogue-attack.webp`：`Rogue_Hooded.glb` 播放 `Dualwield_Melee_Attack_Slice`。
  - 处理方式：直接加载正面 `cam_meta.json` 相机参数（与站立立牌完全同缩放、同锚点），前 7 帧覆盖完整动作后第 8 帧落在收势末态，PIL 水平镜像并按 `min(正面 fit_k, 动作安全 fit_k)` 围绕脚底 `(64,124)` 收边并叠加 1px 描边。显示缩放集中在 `src/core/artStyle.ts` 的 `V2_UNIT_SCALES`（英雄项按赛璐璐立牌实测标定，局内整体高约 61–65px，略大于普通怪物的约 48–50px）。
- **3 种新建筑墙构件贴图**（`160×144` WebP，显示尺寸 80×72，与 `prop-wall` 相同的 L 形墙块结构与仿射锚点）：
  - `src/assets/sprites/v2/prop-wall-buttress.webp`：`wall_pillar.gltf.glb`（扶壁柱墙）与 `floor_tile_large.gltf.glb` 顶盖组合渲染；
  - `src/assets/sprites/v2/prop-wall-gate.webp`：`wall_archedwindow_gated.gltf.glb`（铁栅窗墙）与石板顶盖组合渲染；
  - `src/assets/sprites/v2/prop-wall-broken.webp`：`wall_broken.gltf.glb`（残破墙垛）与石板顶盖组合渲染。
- **熔岩工坊 / 冰霜墓穴主题换色皮肤**（由本仓库已渲染的 KayKit 地砖 / 墙 / 柱 WebP 在 PIL 中调色与程序化叠加生成）：
  - 熔岩工坊（暗玄武岩调色 + 确定性砖缝余烬色点 / 暖色提亮）：`src/assets/sprites/v2/tile-forge-floor.webp`、`tile-forge-floor-v1.webp`、`tile-forge-floor-v2.webp`、`tile-forge-floor-v3.webp`、`tile-forge-lava.webp`、`tile-forge-lava-v1.webp`、`tile-forge-rune.webp`（原金符文亮度重映射为炽橙）、`prop-wall-forge.webp`、`prop-wall-forge-1.webp`、`prop-pillar-forge.webp`；
  - 冰霜墓穴（冷蓝石调色 + 斑块雪霜覆盖）：`src/assets/sprites/v2/tile-frost-floor.webp`、`tile-frost-floor-v1.webp`、`tile-frost-floor-v2.webp`、`tile-frost-floor-v3.webp`、`tile-frost-ice.webp`、`tile-frost-ice-v1.webp`、`tile-frost-rune.webp`（金符文重映射为冰蓝）、`prop-wall-frost.webp`、`prop-wall-frost-1.webp`、`prop-pillar-frost.webp`。

### 5. Fox 模型与骨骼动画（模型 CC0 1.0；绑定与动画 CC BY 4.0）

- 用途：小怪「地狱犬」v2 立牌 `src/assets/sprites/v2/enemy-runner.webp`。
- 原始包来源：Khronos glTF Sample Models — Fox（固定 commit `d7a3cc8e51d7c573771ae77a57f16b0662a905c6`）：<https://github.com/KhronosGroup/glTF-Sample-Models/tree/main/2.0/Fox/glTF-Binary/Fox.glb>
- **模型（Mesh）**：低模狐狸，作者 **PixelMannen**，来源页 <https://opengameart.org/content/fox-and-shiba>，许可 **[CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/)**。
- **骨骼绑定与动画（Rigging and animations：`Survey` / `Walk` / `Run`）**：作者 **@tomkranis**，原始发布页 <https://sketchfab.com/models/371dea88d7e04a76af5763f2a36866bc>，许可 **[Creative Commons Attribution 4.0 International (CC BY 4.0)](https://creativecommons.org/licenses/by/4.0/)**（许可文本 <https://creativecommons.org/licenses/by/4.0/legalcode>）。
- glTF 格式转换：AsoboStudio 与 scurest（Khronos 仓库 PR #150）。
- **修改说明**：按模型 UV 贴图色块匹配替换（`recolor_uv_palette`）为哑光纯色三花地狱犬毛色（绯红主毛、深酒红耳腿、暖奶白吻部尾尖与深褐鼻尖），整体根缩放 `(1.06,1.06,0.95)` 略压身高加宽体格，使用明亮卡通三点布光 `add_hero_lighting` 与哑光材质，挂载纯代码 bmesh 原创骨白背刺与头顶弯角（绑至脊柱/头部骨骼），使用 `Survey` 前段往返插值渲染 8 帧待机、`Run` 渲染 8 帧奔跑，离线渲染成 128×144 帧并加 1px 深色描边拼成 1024×288 WebP 序列图。此处按 CC BY 4.0 要求标明原作者、来源链接、许可链接与修改事实。

- **衍生序列文件补充**：`src/assets/sprites/v2/enemy-runner-back.webp`（同一 Fox 模型旋转 180° 后复用正面相机渲染的背面 `Survey`/`Run` 各 8 帧序列，1024×288 WebP，同绯红三色毛色与背刺弯角）与 `src/assets/sprites/v2/enemy-runner-death.webp`（因 Fox 包无骨骼死亡动作，取其站立渲染原帧在 PIL 中绕脚底中心 `(64,124)` 依次旋转 `0/-14/-30/-46/-60/-70/-74/-74` 度生成的 8 帧侧倒序列，1024×144 WebP）。上述衍生文件同样适用本节 CC0（模型）与 CC BY 4.0（绑定/动画，@tomkranis）许可与署名。

### 6. Kenney Particle Pack 1.1（CC0 1.0）

- 名称：Particle Pack 1.1
- 作者：Kenney Vleugels（Kenney.nl，<https://www.kenney.nl/>）；滤镜模板额外贡献者（原包注明）：Indigo Ray、Craig Nisbet、Zoltan Erdokovy、Heliagon、ThreeDee、Killst4r、Tim2501
- 原始发布页：<https://kenney.nl/assets/particle-pack>
- 本次拉取镜像（含原包 `License.txt`）：<https://github.com/Calinou/kenney-particle-pack>（commit `ab7086639ee73be31abd87feb21bf1402d4e8144`）
- 许可：[CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/)（包内 `addons/kenney_particle_pack/LICENSE.txt` 已核对）
- 修改：从白色剪影 PNG 中取 9 张（`light_01`、`flame_01`、`spark_04`、`spark_01`、`smoke_05`、`magic_03`、`slash_01`、`twirl_01`、`scorch_01`），缩放为 128×128 或 256×256 后转 WebP；运行时在游戏内通过 `setTint` 染色，不改变原贴图像素配色。
- 文件位置：`src/assets/vfx/fx-vfx-glow.webp`、`fx-vfx-flame.webp`、`fx-vfx-spark.webp`、`fx-vfx-shard.webp`、`fx-vfx-smoke.webp`、`fx-vfx-star.webp`、`fx-vfx-slash.webp`、`fx-vfx-twirl.webp`、`fx-vfx-scorch.webp`

### 7. Unity Labs Free VFX Image Sequences & Flipbooks — Explosion00（CC0）

- 名称：`Explosion00` 爆炸图像序列（`Explosion00_5x5` flipbook）
- 作者 / 发布方：Unity Labs Paris（Thomas Iché / Unity Technologies）
- 官方发布页：<https://unity.com/blog/engine-platform/free-vfx-image-sequences-flipbooks>（官方发布说明明确以 CC0 发布这些序列供任意项目使用）
- 原始压缩包地址：<https://unity3d.com/files/labs/downloads/vfx/assets01/Explosion00/Explosion00-flipbooks.zip>（制作时原 CDN 返回 504，改用镜像中已导出的 PNG 表）
- PNG 表获取镜像：<https://github.com/LukeTsengTW/threejs-multiplayer-fps/blob/271dcd660ca9f2ce54697acb74007fed165866fa/client/public/textures/effects/Explosion00-flipbooks/Explosion00_5x5.png>（该仓库 README「Unity VFX Flipbooks」一节同样声明 Unity 以 CC0 发布这些纹理）
- 许可：**CC0 1.0**（<https://creativecommons.org/publicdomain/zero/1.0/>）
- 修改：
  - 从 1024×1024（5×5 网格、25 帧）按索引 `[0,2,4,6,8,10,12,14,16,19,22,24]` 抽取 12 帧，重排为 4 列 × 3 行、单帧 192×192（共 768×576）的 `src/assets/vfx/explosion-sheet.webp`；
  - 衍生可染色版本 `src/assets/vfx/burst-sheet.webp`：将每帧亮度信息折算进 alpha 通道并填充纯白（保留体积亮暗层次），用于 `setTint` 染色配合 ADD 混合的魔法爆炸。

### 8. Cinzel Font（OFL-1.1）

- 名称：Cinzel（可变字体实例化为 Bold wght=700）
- 作者：The Cinzel Project Authors（<https://github.com/NDISCOVER/Cinzel>）
- 获取来源：google/fonts 仓库（commit `ba5b6e57f9ba58c967fbe54dafb5eaa12fcc77c9`）`ofl/cinzel/Cinzel[wght].ttf` 与 `ofl/cinzel/OFL.txt`：<https://github.com/google/fonts/tree/main/ofl/cinzel>
- 许可：**SIL Open Font License 1.1**（完整文本已随包保存到 `src/assets/fonts/licenses/cinzel/OFL.txt`）
- 修改：用 `fontTools.varLib.instancer` 固定 `wght=700` 静态实例，仅保留 ASCII 可打印字符与常用标点后输出 `woff2`（文件名标识为子集版本），界面中以自定义字体族名 `CinzelDS` 引用（原字体未声明 Reserved Font Name，且界面引用族名另设为 CinzelDS）。
- 文件位置：`src/assets/fonts/cinzel-700.woff2`、`src/assets/fonts/licenses/cinzel/OFL.txt`

### 9. 依赖库

| 库                                                | 许可 | 用途             |
| ------------------------------------------------- | ---- | ---------------- |
| [Phaser](https://github.com/phaserjs/phaser) 3.90 | MIT  | 渲染、场景、输入 |

### Kenney Nature Kit 2.1（CC0 1.0）

- 名称：Nature Kit 2.1（330 个低模户外模型，本项目取其中立牌与低矮地面装饰模型渲染）
- 作者：Kenney Vleugels（Kenney，<https://www.kenney.nl/>）
- 原始发布页：<https://kenney.nl/assets/nature-kit>
- 许可：Creative Commons Zero 1.0 Universal（包内 `License.txt` 已核对 CC0）
- 固定 SHA256：`fa7974a0d342bfe63c38664ba9f8ec1a4aab8ea25f099bdc56870e33588c4d9d`（拉取接口 `https://kenney.nl/download-link/6173736574732f6e61747572652d6b6974`，经 `tools/art/fetch_assets.py` 解析）
- 修改与生成文件：
  - `src/assets/sprites/v2/prop-tree-a.webp`：`tree_oak_dark.glb` 渲染，HSV 青色相校色至自然绿后乘色，192×256 WebP
  - `src/assets/sprites/v2/prop-tree-b.webp`：`tree_pineDefaultA.glb` 渲染，HSV 青色相校色后乘色，192×256 WebP
  - `src/assets/sprites/v2/prop-tree-c.webp`：`tree_detailed.glb` 渲染，HSV 青色相校色后乘色，192×256 WebP
  - `src/assets/sprites/v2/prop-cliff.webp`：`rock_largeB.glb` 与 `rock_largeD.glb` 拼成岩壁簇渲染、苔顶校色降饱和，192×256 WebP
  - `src/assets/sprites/v2/prop-rock.webp`：`rock_largeC.glb` 渲染、校色降饱和，192×256 WebP
  - 上述模型均经 Blender 30° 仰角 2:1 正交相机渲染，PIL 水平镜像匹配游戏投影并仿射对齐至地面锚点 `(96,214)`；另 `tile-turf*.webp` 与 `patch-*.webp` 为项目 Python 脚本程序化生成，无第三方素材。

### 地面材质与地面装饰批次（v2 地面升级，CC0 衍生与程序化原创）

#### A. Drummyfish · 4 hand-painted ground textures（CC0 1.0）

- 名称：4 hand-painted ground textures（本项目仅使用其中 2 个文件：`grass_34.png` 与 `dirt_9.png`）
- 作者：Drummyfish
- 原始发布页：<https://opengameart.org/content/4-hand-painted-ground-textures>
- 许可：**CC0 1.0**（OpenGameArt 页面 `License(s): CC0` 已核对；公共领域，可修改、可商用、无需署名）
- 原始文件与 SHA256（记录于 `tools/art/sources.json`，经 `tools/art/fetch_assets.py` 校验下载到 `assets_src/drummyfish_ground/`，不进运行时包）：
  - `grass_34.png`（512×512）：`8ad5d6826e118af89fd6d262098fef3f6020e25d0db3bac065652571f660e473`
  - `dirt_9.png`（512×512）：`356c83de281a5c51c710f50ea1321757bc60399b9695cd327b614d05e89f6bae`
- 修改与逐文件清单（均由 `tools/art/build_ground_materials.py` 按世界坐标 `U=x/2, V=y/2` 双线性周期采样并仿射为 640×320（屏幕周期对应世界位移 `(8,-8)` 与 `(8,8)`）等距无缝材质，再做明度/色度重映射）：
  - `src/assets/sprites/v2/mat-meadow-wilds.webp`：源自 `grass_34.png`，重采样后与低频明度噪声叠加为暖橄榄草甸色
  - `src/assets/sprites/v2/mat-grass-wilds.webp`：源自 `grass_34.png`，保留草团笔触、映射为浓郁草绿
  - `src/assets/sprites/v2/mat-path-wilds.webp`：源自 `dirt_9.png` 低对比重映射为赭土棕并叠加程序化小石子点
  - `src/assets/sprites/v2/mat-mud-wilds.webp`：源自 `dirt_9.png` 低对比重映射为深褐湿泥色

#### B. KayKit Dungeon Remastered 1.0 地面装饰衍生（CC0 1.0，许可与来源同上文 KayKit 条目）

经 `tools/art/render_ground_props.py` Blender 渲染与 `build_ground_materials.py` 精确仿射为 2:1 透明贴图（非危险装饰，仅烘入地面分块）：

- `src/assets/sprites/v2/gd-rubble-a.webp`：`rubble_half.gltf.glb`
- `src/assets/sprites/v2/gd-rubble-b.webp`：`rubble_large.gltf.glb` 与 `rubble_half.gltf.glb`
- `src/assets/sprites/v2/gd-candle-a.webp`：`candle_melted.gltf.glb`（叠加程序化烛火暖光点）
- `src/assets/sprites/v2/gd-candle-b.webp`：`candle_triple.gltf.glb`（叠加程序化烛火暖光点）

#### C. Kenney Nature Kit 2.1 地面装饰衍生（CC0 1.0，许可与来源同上文 Nature Kit 条目）

- `src/assets/sprites/v2/gd-tuft-a.webp`：`grass_leafs.glb`（HSV 青色校色至草绿）
- `src/assets/sprites/v2/gd-tuft-b.webp`：`grass_large.glb` 与 `grass.glb`（HSV 青色校色）
- `src/assets/sprites/v2/gd-flower-a.webp`：`flower_yellowB.glb`、`flower_purpleA.glb` 与 `grass_leafs.glb`（草叶校色）
- `src/assets/sprites/v2/gd-fern.webp`：`plant_flatShort.glb`（HSV 青色校色）
- `src/assets/sprites/v2/gd-lily.webp`：`lily_large.glb` 与 `lily_small.glb`（HSV 校色）

#### D. 纯代码程序化原创地面材质（非 AI、无第三方素材像素、无版权负担）

以下贴图全部由 `tools/art/build_ground_materials.py` 使用数学周期噪声 / Voronoi / 多边形绘制生成，不采样任何外部图片：

- `src/assets/sprites/v2/mat-floor-dungeon.webp`：世界坐标错缝石板（1.0×0.5 格）+ 程序化石纹颗粒，中性暖灰石
- `src/assets/sprites/v2/mat-floor-forge.webp`：玄武岩方板错缝（1.0×1.0 格）暖褐灰调色
- `src/assets/sprites/v2/mat-floor-frost.webp`：霜灰蓝错缝石砖
- `src/assets/sprites/v2/mat-abyss.webp`：低频暗色岩面（外围暗岩，无砖缝）
- `src/assets/sprites/v2/mat-lava.webp`：域扭曲 Voronoi 细弯裂纹网 + 局部橙红热池（暗壳/红边/金橙缝色板插值）
- `src/assets/sprites/v2/mat-ice.webp`：长条 Voronoi 冰晶棱线 + 多边形高光切面 + 冰雾渐变
- `src/assets/sprites/v2/mat-water.webp`：深青蓝噪声水色 + 周期 2:1 椭圆涟漪弧
- `src/assets/sprites/v2/mat-swamp.webp`：暗青绿沼泥 + 酸绿椭圆毒液池洼与泡环
- `src/assets/sprites/v2/rune-mandala.webp`：3×3 符文台中央法阵（2:1 椭圆环、内接菱形几何线与刻度星点）
- `src/assets/sprites/v2/bridge-plank.webp`：80×40 菱形无缝桥板（板缝与木纹确定性哈希）

</details>
