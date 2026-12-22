/**
 * 图标资源（来源与署名见仓库根目录 THIRD_PARTY_NOTICES.md）：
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
import ultHolyNova from "../assets/icons/ult-holy-nova.svg?raw";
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
import uiDash from "../assets/icons/ui-dash.svg?raw";

import skillCharge from "../assets/icons/skill-charge.svg?raw";
import skillThunderclap from "../assets/icons/skill-thunderclap.svg?raw";
import skillFrostbolt from "../assets/icons/skill-frostbolt.svg?raw";
import skillFrostNova from "../assets/icons/skill-frost-nova.svg?raw";
import skillSerpentSting from "../assets/icons/skill-serpent-sting.svg?raw";
import skillVolley from "../assets/icons/skill-volley.svg?raw";
import skillFanOfKnives from "../assets/icons/skill-fan-of-knives.svg?raw";
import skillShadowstep from "../assets/icons/skill-shadowstep.svg?raw";
import skillShadowWordPain from "../assets/icons/skill-shadow-word-pain.svg?raw";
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
};

export const START_SKILL_ICON: Record<ClassId, string> = {
  warrior: skillCleave,
  mage: skillFireball,
  hunter: skillArcaneShot,
  rogue: skillShadowStrike,
  priest: skillSmite,
  paladin: skillCrusaderStrike,
};

export const FINISHER_ICON: Record<ClassId, string> = {
  warrior: finWhirlwind,
  mage: finPyroblast,
  hunter: finMultishot,
  rogue: finEviscerate,
  priest: finHeal,
  paladin: finConsecration,
};

export const ULT_ICON: Record<ClassId, string> = {
  warrior: ultShieldWall,
  mage: ultBlizzard,
  hunter: ultWildFury,
  rogue: ultBladeFlurry,
  priest: ultHolyNova,
  paladin: ultAvengingWrath,
};

export const CARD_ICON: Record<string, string> = {
  blade: cardBlade,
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
};

export const DASH_ICON: string = uiDash;

/** 可学习技能图标（键为技能 id） */
export const SKILL_ICON: Record<string, string> = {
  charge: skillCharge,
  thunderclap: skillThunderclap,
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
};

/** 卡牌 id → SVG（静态卡用 CARD_ICON，新技能卡用 skill-<id>） */
export function cardIconSvg(cardId: string): string {
  const fixed = CARD_ICON[cardId];
  if (fixed) return fixed;
  if (cardId.startsWith("skill-"))
    return SKILL_ICON[cardId.slice("skill-".length)] ?? "";
  return "";
}
