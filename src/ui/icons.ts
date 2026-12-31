import portraitWarriorUrl from "../assets/sprites/v2/portrait-warrior.webp";
import portraitPaladinUrl from "../assets/sprites/v2/portrait-paladin.webp";
import portraitMageUrl from "../assets/sprites/v2/portrait-mage.webp";
import portraitPriestUrl from "../assets/sprites/v2/portrait-priest.webp";
import portraitHunterUrl from "../assets/sprites/v2/portrait-hunter.webp";
import portraitRogueUrl from "../assets/sprites/v2/portrait-rogue.webp";
import portraitShamanUrl from "../assets/sprites/v2/portrait-shaman.webp";
import portraitDemonHunterUrl from "../assets/sprites/v2/portrait-demon-hunter.webp";
import portraitMonkUrl from "../assets/sprites/v2/portrait-monk.webp";

/**
 * 图标资源（来源与署名见 README.md「第三方素材与许可声明」附录）：
 * - 职业技能 / 终结技 / 大招 / 卡牌 / 摇杆图标：game-icons.net，CC BY 3.0，已去掉黑色背景并改为 currentColor
 * 这里只做 raw SVG 的导入与映射，不包含任何业务逻辑。
 */
import type { ClassId } from "../core/classes";

import classWarrior from "../assets/icons/class-warrior.svg?raw";
import classMage from "../assets/icons/class-mage.svg?raw";
import classHunter from "../assets/icons/class-hunter.svg?raw";
import classRogue from "../assets/icons/class-rogue.svg?raw";
import classPriest from "../assets/icons/class-priest.svg?raw";
import classPaladin from "../assets/icons/class-paladin.svg?raw";
import classShaman from "../assets/icons/class-shaman.svg?raw";
import classDemonHunter from "../assets/icons/class-demon-hunter.svg?raw";
import classMonk from "../assets/icons/class-monk.svg?raw";

import skillLightningBolt from "../assets/icons/skill-lightning-bolt.svg?raw";
import skillChainJab from "../assets/icons/skill-chain-jab.svg?raw";
import skillWarglaiveStrike from "../assets/icons/skill-warglaive-strike.svg?raw";
import finOverload from "../assets/icons/fin-overload.svg?raw";
import ultBloodlust from "../assets/icons/ult-bloodlust.svg?raw";
import ultMetamorphosis from "../assets/icons/ult-metamorphosis.svg?raw";
import ultDiamondBody from "../assets/icons/ult-diamond-body.svg?raw";
import skillThunderChain from "../assets/icons/skill-thunder-chain.svg?raw";
import skillEarthquake from "../assets/icons/skill-earthquake.svg?raw";
import skillMagmaTotem from "../assets/icons/skill-magma-totem.svg?raw";
import skillArcChain from "../assets/icons/skill-arc-chain.svg?raw";
import skillThunderBeam from "../assets/icons/skill-thunder-beam.svg?raw";
import skillEyeBeam from "../assets/icons/skill-eye-beam.svg?raw";
import skillGlaiveToss from "../assets/icons/skill-glaive-toss.svg?raw";
import skillImmolationAura from "../assets/icons/skill-immolation-aura.svg?raw";
import skillFelRush from "../assets/icons/skill-fel-rush.svg?raw";
import skillWarglaiveSweep from "../assets/icons/skill-warglaive-sweep.svg?raw";
import skillCrushingBlow from "../assets/icons/skill-crushing-blow.svg?raw";
import skillWhirlKick from "../assets/icons/skill-whirl-kick.svg?raw";
import skillPalmWave from "../assets/icons/skill-palm-wave.svg?raw";
import skillFlyingKick from "../assets/icons/skill-flying-kick.svg?raw";
import skillChiBurst from "../assets/icons/skill-chi-burst.svg?raw";

import skillCleave from "../assets/icons/skill-cleave.svg?raw";
import skillFireball from "../assets/icons/skill-fireball.svg?raw";
import skillArcaneShot from "../assets/icons/skill-arcane-shot.svg?raw";
import skillShadowStrike from "../assets/icons/skill-shadow-strike.svg?raw";
import skillSmite from "../assets/icons/skill-smite.svg?raw";
import skillCrusaderStrike from "../assets/icons/skill-crusader-strike.svg?raw";

import finWhirlwind from "../assets/icons/fin-whirlwind.svg?raw";
import finPyroblast from "../assets/icons/fin-pyroblast.svg?raw";
import finMultishot from "../assets/icons/fin-multishot.svg?raw";
import finEviscerate from "../assets/icons/fin-eviscerate.svg?raw";
import finHeal from "../assets/icons/fin-heal.svg?raw";
import finConsecration from "../assets/icons/fin-consecration.svg?raw";

import ultShieldWall from "../assets/icons/ult-shield-wall.svg?raw";
import ultBlizzard from "../assets/icons/ult-blizzard.svg?raw";
import ultWildFury from "../assets/icons/ult-wild-fury.svg?raw";
import ultBladeFlurry from "../assets/icons/ult-blade-flurry.svg?raw";
import ultAvengingWrath from "../assets/icons/ult-avenging-wrath.svg?raw";

import cardBlade from "../assets/icons/card-blade.svg?raw";
import cardHaste from "../assets/icons/card-haste.svg?raw";
import cardFocus from "../assets/icons/card-focus.svg?raw";
import cardVitality from "../assets/icons/card-vitality.svg?raw";
import cardSwift from "../assets/icons/card-swift.svg?raw";
import cardPrecise from "../assets/icons/card-precise.svg?raw";
import cardLethal from "../assets/icons/card-lethal.svg?raw";
import cardExpanse from "../assets/icons/card-expanse.svg?raw";
import cardMagnet from "../assets/icons/card-magnet.svg?raw";
import cardScholar from "../assets/icons/card-scholar.svg?raw";
import cardWind from "../assets/icons/card-wind.svg?raw";
import cardRegen from "../assets/icons/card-regen.svg?raw";
import cardHeal from "../assets/icons/card-heal.svg?raw";
import cardCorpseBlast from "../assets/icons/card-corpse-blast.svg?raw";
import cardRicochet from "../assets/icons/card-ricochet.svg?raw";
import cardChainLightning from "../assets/icons/card-chain-lightning.svg?raw";
import cardManaOrb from "../assets/icons/card-mana-orb.svg?raw";
import uiDash from "../assets/icons/ui-dash.svg?raw";
import uiJumpBack from "../assets/icons/ui-jump-back.svg?raw";
import uiWake from "../assets/icons/ui-wake.svg?raw";

import skillMeteor from "../assets/icons/skill-meteor.svg?raw";
import skillStormOrb from "../assets/icons/skill-storm-orb.svg?raw";
import skillBladeRing from "../assets/icons/skill-blade-ring.svg?raw";
import skillVenomNova from "../assets/icons/skill-venom-nova.svg?raw";
import skillHolyFan from "../assets/icons/skill-holy-fan.svg?raw";
import skillArcaneBarrier from "../assets/icons/skill-arcane-barrier.svg?raw";

import terrainLava from "../assets/icons/terrain-lava.svg?raw";
import terrainIce from "../assets/icons/terrain-ice.svg?raw";
import terrainSwamp from "../assets/icons/terrain-swamp.svg?raw";
import terrainGrass from "../assets/icons/terrain-grass.svg?raw";
import terrainTree from "../assets/icons/terrain-tree.svg?raw";
import terrainWater from "../assets/icons/terrain-water.svg?raw";
import terrainRune from "../assets/icons/terrain-rune.svg?raw";
import terrainPath from "../assets/icons/terrain-path.svg?raw";
import terrainBridge from "../assets/icons/terrain-bridge.svg?raw";

import skillCharge from "../assets/icons/skill-charge.svg?raw";
import skillFrostbolt from "../assets/icons/skill-frostbolt.svg?raw";
import skillFrostNova from "../assets/icons/skill-frost-nova.svg?raw";
import skillSerpentSting from "../assets/icons/skill-serpent-sting.svg?raw";
import skillVolley from "../assets/icons/skill-volley.svg?raw";
import skillFanOfKnives from "../assets/icons/skill-fan-of-knives.svg?raw";
import skillShadowstep from "../assets/icons/skill-shadowstep.svg?raw";
import skillShadowWordPain from "../assets/icons/skill-shadow-word-pain.svg?raw";
import skillSeismicRend from "../assets/icons/skill-seismic-rend.svg?raw";
import skillSwordFall from "../assets/icons/skill-sword-fall.svg?raw";
import skillArcaneBeam from "../assets/icons/skill-arcane-beam.svg?raw";
import skillWindPiercer from "../assets/icons/skill-wind-piercer.svg?raw";
import skillHunterNet from "../assets/icons/skill-hunter-net.svg?raw";
import skillHunterBacklash from "../assets/icons/skill-hunter-backlash.svg?raw";
import skillRogueBacklash from "../assets/icons/skill-rogue-backlash.svg?raw";
import skillShadowCross from "../assets/icons/skill-shadow-cross.svg?raw";
import skillBladeDance from "../assets/icons/skill-blade-dance.svg?raw";
import skillSacredHalo from "../assets/icons/skill-sacred-halo.svg?raw";
import skillSeraphOrbit from "../assets/icons/skill-seraph-orbit.svg?raw";
import skillHolyLance from "../assets/icons/skill-holy-lance.svg?raw";
import skillShieldBash from "../assets/icons/skill-shield-bash.svg?raw";
import skillHammerToss from "../assets/icons/skill-hammer-toss.svg?raw";
import skillExplosiveShot from "../assets/icons/skill-explosive-shot.svg?raw";
import skillVanish from "../assets/icons/skill-vanish.svg?raw";
import skillBloodEdge from "../assets/icons/skill-blood-edge.svg?raw";
import skillShadowWhip from "../assets/icons/skill-shadow-whip.svg?raw";
import skillHolySurge from "../assets/icons/skill-holy-surge.svg?raw";
import skillDevouringPlague from "../assets/icons/skill-devouring-plague.svg?raw";
import skillPowerWordShield from "../assets/icons/skill-power-word-shield.svg?raw";
import skillJudgement from "../assets/icons/skill-judgement.svg?raw";
import skillHolyShield from "../assets/icons/skill-holy-shield.svg?raw";

export function icon(raw: string, extraClass = ""): string {
  const cls = extraClass ? `icon ${extraClass}` : "icon";
  return `<span class="${cls}" aria-hidden="true">${raw}</span>`;
}

export const CLASS_ICON: Record<ClassId, string> = {
  warrior: classWarrior,
  mage: classMage,
  hunter: classHunter,
  rogue: classRogue,
  priest: classPriest,
  paladin: classPaladin,
  shaman: classShaman,
  "demon-hunter": classDemonHunter,
  monk: classMonk,
};

export const START_SKILL_ICON: Record<ClassId, string> = {
  warrior: skillCleave,
  mage: skillFireball,
  hunter: skillArcaneShot,
  rogue: skillShadowStrike,
  priest: skillSmite,
  paladin: skillCrusaderStrike,
  shaman: skillLightningBolt,
  "demon-hunter": skillWarglaiveStrike,
  monk: skillChainJab,
};

export const FINISHER_ICON: Record<ClassId, string> = {
  warrior: finWhirlwind,
  mage: finPyroblast,
  hunter: finMultishot,
  rogue: finEviscerate,
  priest: finHeal,
  paladin: finConsecration,
  shaman: finOverload,
  "demon-hunter": finWhirlwind,
  monk: finEviscerate,
};

export const ULT_ICON: Record<ClassId, string> = {
  warrior: ultShieldWall,
  mage: ultBlizzard,
  hunter: ultWildFury,
  rogue: ultBladeFlurry,
  priest: skillDevouringPlague,
  paladin: ultAvengingWrath,
  shaman: ultBloodlust,
  "demon-hunter": ultMetamorphosis,
  monk: ultDiamondBody,
};

export const CARD_ICON: Record<string, string> = {
  blade: cardBlade,
  "ember-essence": cardBlade,
  haste: cardHaste,
  focus: cardFocus,
  vitality: cardVitality,
  swift: cardSwift,
  precise: cardPrecise,
  lethal: cardLethal,
  expanse: cardExpanse,
  magnet: cardMagnet,
  scholar: cardScholar,
  wind: cardWind,
  regen: cardRegen,
  heal: cardHeal,
  "corpse-blast": cardCorpseBlast,
  ricochet: cardRicochet,
  "chain-lightning": cardChainLightning,
  "relic-storm-ring": skillStormOrb,
  "relic-crimson-necklace": cardLethal,
  "relic-shadow-cloak": skillShadowstep,
  "relic-prism-shard": skillVolley,
  "relic-alchemist-chalice": cardHeal,
  "relic-greed-heart": cardMagnet,
  "relic-magnet-core": cardChainLightning,
  "relic-immortal-sigil": skillHolyShield,
  "relic-hunter-hourglass": cardHaste,
  "relic-blood-gem": cardLethal,
  "relic-supply-heal": cardHeal,
  "relic-supply-gold": cardVitality,
  "chest-hp": cardVitality,
  "chest-speed": cardSwift,
  "chest-attack-speed": cardHaste,
  "chest-damage": cardBlade,
  "chest-regen": cardRegen,
  "chest-mana-orb": cardManaOrb,
  "talent-warrior-flurry": cardHaste,
  "talent-warrior-titans-grip": cardBlade,
  "talent-warrior-blood-craze": cardVitality,
  "talent-warrior-second-wind": cardRegen,
  "talent-mage-ignite": skillFireball,
  "talent-mage-shatter": skillFrostNova,
  "talent-mage-clearcasting": cardFocus,
  "talent-mage-hot-streak": finPyroblast,
  "talent-hunter-piercing-shots": skillWindPiercer,
  "talent-hunter-lone-wolf": classHunter,
  "talent-hunter-lock-and-load": skillExplosiveShot,
  "talent-hunter-sniper-training": skillVolley,
  "talent-rogue-seal-fate": skillShadowStrike,
  "talent-rogue-lethality": cardLethal,
  "talent-rogue-deadly-poison": skillVenomNova,
  "talent-rogue-nightstalker": skillShadowstep,
  "talent-priest-surge-of-light": finHeal,
  "talent-priest-vampiric-embrace": skillShadowWordPain,
  "talent-priest-spirit-tap": cardScholar,
  "talent-priest-spirit-of-redemption": skillHolySurge,
  "talent-paladin-seal-of-command": skillJudgement,
  "talent-paladin-vengeance": ultAvengingWrath,
  "talent-paladin-ardent-defender": skillHolyShield,
  "talent-paladin-reckoning": finConsecration,
  "talent-demon-hunter-fel-carapace": ultMetamorphosis,
  "talent-demon-hunter-soul-harvest": cardVitality,
  "talent-demon-hunter-evasive-leap": skillFelRush,
  "talent-demon-hunter-relentless-hunt": cardHaste,
  "talent-shaman-earth-ward": skillEarthquake,
  "talent-shaman-storm-renewal": cardRegen,
  "talent-shaman-conduction": skillThunderBeam,
  "talent-shaman-earth-resonance": skillThunderChain,
  "talent-monk-drunk-guard": skillHolyShield,
  "talent-monk-breath": cardVitality,
  "talent-monk-iron-step": cardSwift,
  "talent-monk-flowing-dodge": cardHaste,
};

export const DASH_ICON: string = uiDash;

/** 固定职业主动技能图标（按职业映射：法师「唤醒」/ 萨满「大地护盾」/ 猎人「向后跳跃」） */
export const CLASS_SKILL_ICON: Partial<Record<ClassId, string>> = {
  mage: uiWake,
  hunter: uiJumpBack,
  shaman: skillEarthquake,
};

/** 特殊地形图标（键为 TileKind，floor / wall 等不显示） */
export const TERRAIN_ICON: Record<string, string> = {
  lava: terrainLava,
  ice: terrainIce,
  swamp: terrainSwamp,
  grass: terrainGrass,
  rune: terrainRune,
  tree: terrainTree,
  water: terrainWater,
  path: terrainPath,
  bridge: terrainBridge,
};

/** 可学习技能图标（键为技能 id） */
export const SKILL_ICON: Record<string, string> = {
  charge: skillCharge,
  thunderclap: finWhirlwind,
  frostbolt: skillFrostbolt,
  "frost-nova": skillFrostNova,
  "serpent-sting": skillSerpentSting,
  volley: skillVolley,
  "fan-of-knives": skillFanOfKnives,
  shadowstep: skillShadowstep,
  "shadow-word-pain": skillShadowWordPain,
  "power-word-shield": skillPowerWordShield,
  judgement: skillJudgement,
  "holy-shield": skillHolyShield,
  meteor: skillMeteor,
  "storm-orb": skillStormOrb,
  "blade-ring": skillBladeRing,
  "venom-nova": skillVenomNova,
  "holy-fan": skillHolyFan,
  "arcane-barrier": skillArcaneBarrier,
  "sword-wave": skillCleave,
  "flame-volley": skillFireball,
  "smoke-bomb": skillVenomNova,
  "venom-spray": skillVenomNova,
  "shadow-blast": skillStormOrb,
  "consecration-wave": finConsecration,
  "seismic-rend": skillSeismicRend,
  "sword-fall": skillSwordFall,
  "arcane-beam": skillArcaneBeam,
  "wind-piercer": skillWindPiercer,
  "piercing-shot": skillWindPiercer,
  "hunter-net": skillHunterNet,
  "hunter-backlash": skillHunterBacklash,
  "rogue-backlash": skillRogueBacklash,
  "shadow-cross": skillShadowCross,
  "blade-dance": skillBladeDance,
  "sacred-halo": skillSacredHalo,
  "seraph-orbit": skillSeraphOrbit,
  "holy-beacon": skillHolyLance,
  "holy-lance": skillHolyLance,
  "shield-bash": skillShieldBash,
  "avengers-shield": skillShieldBash,
  "hammer-toss": skillHammerToss,
  "explosive-shot": skillExplosiveShot,
  "multi-shot": finMultishot,
  eviscerate: finEviscerate,
  "slice-and-dice": ultBladeFlurry,
  "holy-surge": skillHolySurge,
  "devouring-plague": skillDevouringPlague,
  vanish: skillVanish,
  "blood-edge": skillBloodEdge,
  "shadow-whip": skillShadowWhip,
  "thunder-chain": skillThunderChain,
  earthquake: skillEarthquake,
  "magma-totem": skillMagmaTotem,
  "arc-chain": skillArcChain,
  "thunder-beam": skillThunderBeam,
  "eye-beam": skillEyeBeam,
  "glaive-toss": skillGlaiveToss,
  "immolation-aura": skillImmolationAura,
  "fel-rush": skillFelRush,
  "warglaive-sweep": skillWarglaiveSweep,
  "crushing-blow": skillCrushingBlow,
  "whirl-kick": skillWhirlKick,
  "palm-wave": skillPalmWave,
  "flying-kick": skillFlyingKick,
  "chi-burst": skillChiBurst,
};

/**
 * 卡牌 id → SVG
 * - 静态卡：CARD_ICON
 * - 新技能卡：skill-<技能 id>
 * - 精研 / 觉醒卡：mastery-start-<职业 id>（用初始技能图标）/ mastery-<技能 id>
 */
export function cardIconSvg(cardId: string): string {
  const fixed = CARD_ICON[cardId];
  if (fixed) return fixed;
  if (cardId.startsWith("skill-"))
    return SKILL_ICON[cardId.slice("skill-".length)] ?? "";
  if (cardId.startsWith("mastery-start-")) {
    const cls = cardId.slice("mastery-start-".length) as ClassId;
    return START_SKILL_ICON[cls] ?? "";
  }
  if (cardId.startsWith("mastery-"))
    return SKILL_ICON[cardId.slice("mastery-".length)] ?? "";
  return "";
}

/** v2 职业 3D 预渲染胸像（KayKit CC0 模型离线渲染，src/assets/sprites/v2/） */
export const CLASS_PORTRAIT: Readonly<Record<string, string>> = {
  warrior: portraitWarriorUrl,
  paladin: portraitPaladinUrl,
  mage: portraitMageUrl,
  priest: portraitPriestUrl,
  hunter: portraitHunterUrl,
  rogue: portraitRogueUrl,
  shaman: portraitShamanUrl,
  "demon-hunter": portraitDemonHunterUrl,
  monk: portraitMonkUrl,
};
