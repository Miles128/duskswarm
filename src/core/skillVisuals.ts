import type { BulletVisual, ClassId } from "./classes";

export type SkillSigilKind =
  | "fissure"
  | "slash"
  | "rune"
  | "snowflake"
  | "crosshair"
  | "venom"
  | "shadow-cross"
  | "holy-seal"
  | "dark-eye"
  | "net"
  | "smoke"
  | "shield"
  | "halo"
  | "star";

export type SkillCallBody =
  "meteor" | "arrow" | "hammer" | "greatsword" | "light-pillar" | "net";

export type SkillOrbitBody = "knife" | "holy-cross" | "hammer";

export type SkillBeamStyle = "fissure" | "arcane" | "shadow" | "holy";

export type SkillImpactStyle =
  | "charge"
  | "crescent"
  | "thunder"
  | "fissure"
  | "sword-fall"
  | "ice-lance"
  | "fire"
  | "frost"
  | "meteor"
  | "arcane"
  | "venom"
  | "explosive"
  | "wind"
  | "net"
  | "arrow-rain"
  | "shadow-blink"
  | "knives"
  | "smoke"
  | "shadow-cross"
  | "blades"
  | "curse"
  | "light-pillar"
  | "void"
  | "halo"
  | "seraph"
  | "hammer"
  | "hammer-bounce"
  | "consecration"
  | "holy-lance"
  | "shield-bash"
  | "cleave"
  | "sweep-cone"
  | "shield-wave"
  | "knife-fan"
  | "arrow-fan"
  | "venom-fan";

export interface SkillSignatureSpec {
  skillId: string;
  owner: ClassId | "general";
  /** 唯一视觉母题 id（默认池内不重复） */
  motif: string;
  /** 唯一动作/表现编排标签（默认池内不重复） */
  signatureTag: string;
  accent: string;
  sigil: SkillSigilKind;
  impact: SkillImpactStyle;
  bulletVisual?: BulletVisual;
  callBody?: SkillCallBody;
  orbitBody?: SkillOrbitBody;
  beamStyle?: SkillBeamStyle;
}

export const SKILL_SIGNATURES: Readonly<Record<string, SkillSignatureSpec>> = {
  charge: {
    skillId: "charge",
    owner: "warrior",
    motif: "warrior-iron-rupture",
    signatureTag: "dash-shield-rush-fissure",
    accent: "#ff6b3d",
    sigil: "fissure",
    impact: "charge",
  },
  "sword-wave": {
    skillId: "sword-wave",
    owner: "warrior",
    motif: "warrior-whirlwind-sweep",
    signatureTag: "cone-melee-cleave-sweep",
    accent: "#ffb067",
    sigil: "slash",
    impact: "sweep-cone",
  },
  thunderclap: {
    skillId: "thunderclap",
    owner: "warrior",
    motif: "warrior-whirlwind-steel-tempest",
    signatureTag: "nova-whirlwind-steel-ring",
    accent: "#ff9f45",
    sigil: "slash",
    impact: "cleave",
  },
  "seismic-rend": {
    skillId: "seismic-rend",
    owner: "warrior",
    motif: "warrior-earth-split",
    signatureTag: "beam-ground-fissure-line",
    accent: "#ff5733",
    sigil: "fissure",
    impact: "fissure",
    beamStyle: "fissure",
  },
  "sword-fall": {
    skillId: "sword-fall",
    owner: "warrior",
    motif: "warrior-iron-bulwark",
    signatureTag: "cone-shield-bulwark-burst",
    accent: "#f6bd60",
    sigil: "shield",
    impact: "shield-wave",
  },

  frostbolt: {
    skillId: "frostbolt",
    owner: "mage",
    motif: "mage-glacial-lance",
    signatureTag: "projectile-pierce-crystal-spear",
    accent: "#4cc3ff",
    sigil: "snowflake",
    impact: "ice-lance",
    bulletVisual: "ice-lance",
  },
  "flame-volley": {
    skillId: "flame-volley",
    owner: "mage",
    motif: "mage-hellfire-salvo",
    signatureTag: "projectile-fireball-fan",
    accent: "#ff7b29",
    sigil: "rune",
    impact: "fire",
    bulletVisual: "fireball",
  },
  "frost-nova": {
    skillId: "frost-nova",
    owner: "mage",
    motif: "mage-frost-crystal-bloom",
    signatureTag: "nova-snowflake-crystal-spikes",
    accent: "#22d3ee",
    sigil: "snowflake",
    impact: "frost",
  },
  meteor: {
    skillId: "meteor",
    owner: "mage",
    motif: "mage-starfall-crater",
    signatureTag: "call-flaming-meteors",
    accent: "#ff5a36",
    sigil: "rune",
    impact: "meteor",
    callBody: "meteor",
  },
  "arcane-beam": {
    skillId: "arcane-beam",
    owner: "mage",
    motif: "mage-arcane-prism-ray",
    signatureTag: "beam-arcane-rune-ray",
    accent: "#8b5cf6",
    sigil: "rune",
    impact: "arcane",
    beamStyle: "arcane",
  },

  "serpent-sting": {
    skillId: "serpent-sting",
    owner: "hunter",
    motif: "hunter-viper-venom-lock",
    signatureTag: "projectile-fang-acid-dot",
    accent: "#65e85a",
    sigil: "crosshair",
    impact: "venom",
    bulletVisual: "fang",
  },
  "explosive-shot": {
    skillId: "explosive-shot",
    owner: "hunter",
    motif: "hunter-blast-broadhead",
    signatureTag: "projectile-heavy-blast-arrow",
    accent: "#ff7043",
    sigil: "crosshair",
    impact: "explosive",
    bulletVisual: "arrow",
  },
  "multi-shot": {
    skillId: "multi-shot",
    owner: "hunter",
    motif: "hunter-storm-multishot-volley",
    signatureTag: "projectile-wide-fan-gold-arrows",
    accent: "#ffd166",
    sigil: "crosshair",
    impact: "arrow-fan",
    bulletVisual: "arrow",
  },
  volley: {
    skillId: "volley",
    owner: "hunter",
    motif: "hunter-sky-arrow-rain",
    signatureTag: "call-arrow-rain-stuck-shafts",
    accent: "#f6c453",
    sigil: "crosshair",
    impact: "arrow-rain",
    callBody: "arrow",
  },
  "piercing-shot": {
    skillId: "piercing-shot",
    owner: "hunter",
    motif: "hunter-piercing-shot-line",
    signatureTag: "projectile-pierce-piercing-shot-arrow",
    accent: "#b8e986",
    sigil: "crosshair",
    impact: "wind",
    bulletVisual: "gale-lance",
  },
  "wind-piercer": {
    skillId: "wind-piercer",
    owner: "hunter",
    motif: "hunter-gale-skewer",
    signatureTag: "projectile-single-gale-lance-pierce",
    accent: "#5ce1e6",
    sigil: "star",
    impact: "wind",
    bulletVisual: "gale-lance",
  },
  "hunter-net": {
    skillId: "hunter-net",
    owner: "hunter",
    motif: "hunter-snare-net-throw",
    signatureTag: "projectile-net-slow-snare",
    accent: "#6ee7a8",
    sigil: "net",
    impact: "net",
    bulletVisual: "net",
  },
  "hunter-backlash": {
    skillId: "hunter-backlash",
    owner: "hunter",
    motif: "hunter-backarc-bow-limb-lash",
    signatureTag: "cone-backswing-bow-limb-arc",
    accent: "#7ef0c8",
    sigil: "slash",
    impact: "sweep-cone",
  },

  shadowstep: {
    skillId: "shadowstep",
    owner: "rogue",
    motif: "rogue-smoke-blink-x",
    signatureTag: "dash-smoke-blink-x-slash",
    accent: "#f048b6",
    sigil: "shadow-cross",
    impact: "shadow-blink",
  },
  vanish: {
    skillId: "vanish",
    owner: "rogue",
    motif: "rogue-vanish-void-smoke",
    signatureTag: "nova-vanish-smoke-decoy",
    accent: "#c026d3",
    sigil: "smoke",
    impact: "smoke",
  },
  "fan-of-knives": {
    skillId: "fan-of-knives",
    owner: "rogue",
    motif: "rogue-iron-dagger-wheel",
    signatureTag: "cone-knife-fan-spray",
    accent: "#c4b5fd",
    sigil: "slash",
    impact: "knife-fan",
  },
  "smoke-bomb": {
    skillId: "smoke-bomb",
    owner: "rogue",
    motif: "rogue-venom-shadow-fog",
    signatureTag: "projectile-smoke-bomb-burst",
    accent: "#a855f7",
    sigil: "smoke",
    impact: "smoke",
    bulletVisual: "bomb",
  },
  "venom-spray": {
    skillId: "venom-spray",
    owner: "rogue",
    motif: "rogue-venom-fan-spray",
    signatureTag: "cone-poison-fan-spray",
    accent: "#7cf05a",
    sigil: "venom",
    impact: "venom-fan",
  },
  "rogue-backlash": {
    skillId: "rogue-backlash",
    owner: "rogue",
    motif: "rogue-boomerang-blade-arc",
    signatureTag: "projectile-boomerang-blade-return",
    accent: "#e879f9",
    sigil: "slash",
    impact: "knife-fan",
    bulletVisual: "knife",
  },
  "shadow-cross": {
    skillId: "shadow-cross",
    owner: "rogue",
    motif: "rogue-eight-point-assassin-star",
    signatureTag: "beam-cross-target-slash",
    accent: "#ff3d9a",
    sigil: "shadow-cross",
    impact: "shadow-cross",
    beamStyle: "shadow",
  },
  "blade-dance": {
    skillId: "blade-dance",
    owner: "rogue",
    motif: "rogue-dagger-halo",
    signatureTag: "orbit-close-dagger-ring",
    accent: "#fb4fa8",
    sigil: "slash",
    impact: "blades",
    orbitBody: "knife",
  },
  eviscerate: {
    skillId: "eviscerate",
    owner: "rogue",
    motif: "rogue-bone-carving-thrust",
    signatureTag: "cone-narrow-eviscerate-finisher",
    accent: "#ff4d8d",
    sigil: "slash",
    impact: "cleave",
  },
  "slice-and-dice": {
    skillId: "slice-and-dice",
    owner: "rogue",
    motif: "rogue-blade-rhythm-slice",
    signatureTag: "buff-blade-rhythm-haste",
    accent: "#f472b6",
    sigil: "slash",
    impact: "knives",
  },
  "blood-edge": {
    skillId: "blood-edge",
    owner: "rogue",
    motif: "rogue-blood-edge-siphon",
    signatureTag: "buff-blood-edge-lifesteal",
    accent: "#e11d48",
    sigil: "slash",
    impact: "knives",
  },

  "shadow-word-pain": {
    skillId: "shadow-word-pain",
    owner: "priest",
    motif: "priest-void-lance-curse",
    signatureTag: "beam-shadow-curse-shield",
    accent: "#c026d3",
    sigil: "dark-eye",
    impact: "curse",
    beamStyle: "shadow",
  },
  "holy-surge": {
    skillId: "holy-surge",
    owner: "priest",
    motif: "priest-holy-nova-choir",
    signatureTag: "nova-holy-seal-radiance",
    accent: "#ffe082",
    sigil: "holy-seal",
    impact: "halo",
  },
  "shadow-whip": {
    skillId: "shadow-whip",
    owner: "priest",
    motif: "priest-abyss-shadow-whip",
    signatureTag: "channel-shadow-wave-lash",
    accent: "#9333ea",
    sigil: "dark-eye",
    impact: "curse",
    beamStyle: "shadow",
  },
  "shadow-blast": {
    skillId: "shadow-blast",
    owner: "priest",
    motif: "priest-eclipse-void-orb",
    signatureTag: "projectile-eclipse-void-implosion",
    accent: "#a855f7",
    sigil: "dark-eye",
    impact: "void",
    bulletVisual: "shadow-orb",
  },
  "sacred-halo": {
    skillId: "sacred-halo",
    owner: "priest",
    motif: "priest-radiant-scripture-ring",
    signatureTag: "orbit-holy-cross-halo",
    accent: "#fcd34d",
    sigil: "halo",
    impact: "halo",
    orbitBody: "holy-cross",
  },
  "seraph-orbit": {
    skillId: "seraph-orbit",
    owner: "priest",
    motif: "priest-seraph-radiant-ray",
    signatureTag: "beam-holy-seraph-light",
    accent: "#ffd166",
    sigil: "holy-seal",
    impact: "seraph",
    beamStyle: "holy",
  },

  judgement: {
    skillId: "judgement",
    owner: "paladin",
    motif: "paladin-titan-warhammer-verdict",
    signatureTag: "call-giant-warhammer-drop",
    accent: "#ffcf3f",
    sigil: "holy-seal",
    impact: "hammer",
    callBody: "hammer",
  },
  "hammer-toss": {
    skillId: "hammer-toss",
    owner: "paladin",
    motif: "paladin-divine-hammer-storm",
    signatureTag: "cone-holy-hammer-storm-sweep",
    accent: "#ffd75e",
    sigil: "holy-seal",
    impact: "sweep-cone",
  },
  "consecration-wave": {
    skillId: "consecration-wave",
    owner: "paladin",
    motif: "paladin-sacred-cross-domain",
    signatureTag: "nova-golden-cross-seal-slow",
    accent: "#ffca3a",
    sigil: "holy-seal",
    impact: "consecration",
  },
  "holy-beacon": {
    skillId: "holy-beacon",
    owner: "paladin",
    motif: "paladin-holy-beacon-bombardment",
    signatureTag: "call-barrage-holy-beacon-light-bombs",
    accent: "#ffd75e",
    sigil: "holy-seal",
    impact: "light-pillar",
    callBody: "light-pillar",
  },
  "holy-lance": {
    skillId: "holy-lance",
    owner: "paladin",
    motif: "paladin-radiant-javelin-ray",
    signatureTag: "beam-holy-lance-shaft",
    accent: "#fff3b0",
    sigil: "holy-seal",
    impact: "holy-lance",
    beamStyle: "holy",
  },
  "shield-bash": {
    skillId: "shield-bash",
    owner: "paladin",
    motif: "paladin-aegis-bulwark-rush",
    signatureTag: "dash-holy-shield-barrier",
    accent: "#ffb703",
    sigil: "shield",
    impact: "shield-bash",
  },
  "avengers-shield": {
    skillId: "avengers-shield",
    owner: "paladin",
    motif: "paladin-avengers-shield-ricochet",
    signatureTag: "projectile-bouncing-shield",
    accent: "#ffd23f",
    sigil: "shield",
    impact: "hammer-bounce",
    bulletVisual: "shield",
  },

  "power-word-shield": {
    skillId: "power-word-shield",
    owner: "priest",
    motif: "priest-power-word-ward",
    signatureTag: "shield-holy-ward",
    accent: "#0ea5e9",
    sigil: "shield",
    impact: "halo",
  },
  "holy-shield": {
    skillId: "holy-shield",
    owner: "paladin",
    motif: "paladin-divine-aegis",
    signatureTag: "nova-divine-shield",
    accent: "#f59e0b",
    sigil: "shield",
    impact: "consecration",
  },
  "blade-ring": {
    skillId: "blade-ring",
    owner: "general",
    motif: "general-steel-ring",
    signatureTag: "nova-ring-blades-legacy",
    accent: "#fb923c",
    sigil: "slash",
    impact: "knives",
  },
  "holy-fan": {
    skillId: "holy-fan",
    owner: "general",
    motif: "general-holy-burst",
    signatureTag: "projectile-holy-fan-legacy",
    accent: "#eab308",
    sigil: "holy-seal",
    impact: "halo",
    bulletVisual: "holy",
  },
  "arcane-barrier": {
    skillId: "arcane-barrier",
    owner: "general",
    motif: "general-arcane-ward",
    signatureTag: "shield-arcane-legacy",
    accent: "#6366f1",
    sigil: "shield",
    impact: "arcane",
  },
  "storm-orb": {
    skillId: "storm-orb",
    owner: "general",
    motif: "general-storm-orb",
    signatureTag: "projectile-bounce-storm-legacy",
    accent: "#06b6d4",
    sigil: "rune",
    impact: "arcane",
    bulletVisual: "orb",
  },
  "venom-nova": {
    skillId: "venom-nova",
    owner: "general",
    motif: "general-venom-burst",
    signatureTag: "nova-venom-dot-legacy",
    accent: "#65d926",
    sigil: "venom",
    impact: "venom",
  },
  "devouring-plague": {
    skillId: "devouring-plague",
    owner: "priest",
    motif: "priest-devouring-plague-miasma",
    signatureTag: "nova-devouring-plague-lifesteal",
    accent: "#a855f7",
    sigil: "venom",
    impact: "curse",
  },
  "thunder-chain": {
    skillId: "thunder-chain",
    owner: "shaman",
    motif: "shaman-storm-arc-javelin",
    signatureTag: "projectile-burst-chain-lightning-arc",
    accent: "#4cc9f0",
    sigil: "star",
    impact: "thunder",
    bulletVisual: "ice-lance",
  },
  earthquake: {
    skillId: "earthquake",
    owner: "shaman",
    motif: "shaman-tectonic-earth-quake",
    signatureTag: "nova-aoe-earthquake-fissure-knockback",
    accent: "#d8a45b",
    sigil: "fissure",
    impact: "fissure",
  },
  "magma-totem": {
    skillId: "magma-totem",
    owner: "shaman",
    motif: "shaman-magma-totem-ember",
    signatureTag: "nova-ground-zone-magma-totem-lava",
    accent: "#ff7b39",
    sigil: "rune",
    impact: "fire",
  },
  "arc-chain": {
    skillId: "arc-chain",
    owner: "shaman",
    motif: "shaman-volt-arc-lattice",
    signatureTag: "projectile-aoe-arc-chain-bounce",
    accent: "#62e6ff",
    sigil: "rune",
    impact: "thunder",
    bulletVisual: "ice-lance",
  },
  "thunder-beam": {
    skillId: "thunder-beam",
    owner: "shaman",
    motif: "shaman-sky-thunder-lance",
    signatureTag: "beam-linear-thunder-bolt-pierce",
    accent: "#4cc9f0",
    sigil: "star",
    impact: "thunder",
    beamStyle: "arcane",
  },
  "eye-beam": {
    skillId: "eye-beam",
    owner: "demon-hunter",
    motif: "demon-hunter-fel-eye-ray",
    signatureTag: "beam-burst-eye-beam-fel-ray",
    accent: "#8be84a",
    sigil: "dark-eye",
    impact: "fire",
    beamStyle: "arcane",
  },
  "glaive-toss": {
    skillId: "glaive-toss",
    owner: "demon-hunter",
    motif: "demon-hunter-fel-crescent-glaive",
    signatureTag: "projectile-bounce-crescent-warglaive",
    accent: "#8be84a",
    sigil: "slash",
    impact: "crescent",
    bulletVisual: "crescent",
  },
  "immolation-aura": {
    skillId: "immolation-aura",
    owner: "demon-hunter",
    motif: "demon-hunter-immolation-ring",
    signatureTag: "nova-burst-immolation-fel-ring",
    accent: "#a4f249",
    sigil: "rune",
    impact: "fire",
  },
  "fel-rush": {
    skillId: "fel-rush",
    owner: "demon-hunter",
    motif: "demon-hunter-fel-rush-trail",
    signatureTag: "dash-burst-fel-rush-slam",
    accent: "#7bd948",
    sigil: "slash",
    impact: "charge",
  },
  "warglaive-sweep": {
    skillId: "warglaive-sweep",
    owner: "demon-hunter",
    motif: "demon-hunter-twin-blade-arc",
    signatureTag: "cone-cleave-warglaive-sweep-arc",
    accent: "#b0ff6b",
    sigil: "slash",
    impact: "sweep-cone",
  },
  "crushing-blow": {
    skillId: "crushing-blow",
    owner: "monk",
    motif: "monk-vermilion-crushing-fist",
    signatureTag: "strike-burst-crushing-blow-chi-fist",
    accent: "#ff6b4a",
    sigil: "rune",
    impact: "cleave",
  },
  "whirl-kick": {
    skillId: "whirl-kick",
    owner: "monk",
    motif: "monk-cyclone-spinning-kick",
    signatureTag: "nova-channel-whirl-kick-cyclone",
    accent: "#f27d42",
    sigil: "slash",
    impact: "sweep-cone",
  },
  "palm-wave": {
    skillId: "palm-wave",
    owner: "monk",
    motif: "monk-golden-palm-tide",
    signatureTag: "cone-pull-palm-wave-vortex",
    accent: "#ffcf70",
    sigil: "halo",
    impact: "sweep-cone",
  },
  "flying-kick": {
    skillId: "flying-kick",
    owner: "monk",
    motif: "monk-gale-flying-kick",
    signatureTag: "dash-aoe-flying-kick-impact",
    accent: "#e2543e",
    sigil: "slash",
    impact: "charge",
  },
  "chi-burst": {
    skillId: "chi-burst",
    owner: "monk",
    motif: "monk-diamond-chi-detonation",
    signatureTag: "nova-aoe-chi-burst-knockback",
    accent: "#ffd166",
    sigil: "halo",
    impact: "fissure",
  },
};

export function skillSignatureFor(skillId: string): SkillSignatureSpec {
  const found = SKILL_SIGNATURES[skillId];
  if (found) return found;
  return {
    skillId,
    owner: "general",
    motif: `custom-${skillId}`,
    signatureTag: `custom-${skillId}`,
    accent: "#f59e0b",
    sigil: "rune",
    impact: "arcane",
  };
}

export function skillSignatureAccent(skillId: string): string {
  return skillSignatureFor(skillId).accent;
}

export function skillSigilTextureKey(sigil: SkillSigilKind): string {
  return `fx-sig-${sigil}`;
}

export function callBodyTextureKey(body: SkillCallBody): string {
  if (body === "arrow") return "fx-sig-body-arrow";
  if (body === "light-pillar") return "fx-sig-body-light-pillar";
  return `fx-sig-body-${body}`;
}

export function orbitBodyTextureKey(body: SkillOrbitBody): string {
  if (body === "knife") return "fx-sig-body-knife";
  if (body === "hammer") return "fx-sig-body-hammer";
  return "fx-sig-body-holy-cross";
}

/* ------------------------------------------------------------------ */
/* 普攻/近战攻击的职业技能化刀光映射（纯逻辑，供场景与测试共用）             */
/* ------------------------------------------------------------------ */

export interface BasicAttackVisual {
  /** v2 刀光贴图 key（由 skillSignatureTextures 烘焙的白色剪影，场景按职业色染色） */
  slashKey: string;
  /** 职业专属普攻地面纹章贴图 key（与法印家族联动，区分九职业普攻签名） */
  sealKey: string;
  /** 刀光存续时长（秒） */
  duration: number;
  /** 刀光扫掠角度（度） */
  spinDeg: number;
  /** 是否追加第二道反向刀光 */
  second: boolean;
  secondColor: number;
  /** 第二刀相对主方向的偏移角（度） */
  secondOffsetDeg: number;
  /** 刀光跨度缩放（乘在攻击距离上） */
  spanMul: number;
}

const BASIC_ATTACK_VISUALS: Readonly<Record<string, BasicAttackVisual>> = {
  warrior: {
    slashKey: "fx-slash-heavy",
    sealKey: "fx-class-seal-warrior",
    duration: 0.21,
    spinDeg: 64,
    second: false,
    secondColor: 0xffd8a8,
    secondOffsetDeg: 0,
    spanMul: 1.02,
  },
  paladin: {
    slashKey: "fx-slash-heavy",
    sealKey: "fx-class-seal-paladin",
    duration: 0.19,
    spinDeg: 58,
    second: true,
    secondColor: 0xffe9a8,
    secondOffsetDeg: 90,
    spanMul: 0.96,
  },
  rogue: {
    slashKey: "fx-slash-dual",
    sealKey: "fx-class-seal-rogue",
    duration: 0.14,
    spinDeg: 68,
    second: false,
    secondColor: 0xe9d5ff,
    secondOffsetDeg: 0,
    spanMul: 0.9,
  },
  hunter: {
    slashKey: "fx-slash-feather",
    sealKey: "fx-class-seal-hunter",
    duration: 0.16,
    spinDeg: 46,
    second: true,
    secondColor: 0x7ef0c8,
    secondOffsetDeg: -18,
    spanMul: 0.92,
  },
  "demon-hunter": {
    slashKey: "fx-slash-crescent",
    sealKey: "fx-class-seal-demon-hunter",
    duration: 0.18,
    spinDeg: 62,
    second: true,
    secondColor: 0xa4f249,
    secondOffsetDeg: 18,
    spanMul: 0.98,
  },
  monk: {
    slashKey: "fx-slash-fist",
    sealKey: "fx-class-seal-monk",
    duration: 0.15,
    spinDeg: 22,
    second: false,
    secondColor: 0xffd166,
    secondOffsetDeg: 0,
    spanMul: 0.86,
  },
  shaman: {
    slashKey: "fx-slash-bolt",
    sealKey: "fx-class-seal-shaman",
    duration: 0.16,
    spinDeg: 34,
    second: true,
    secondColor: 0x9fe4ff,
    secondOffsetDeg: 26,
    spanMul: 0.94,
  },
  mage: {
    slashKey: "fx-slash-arcane",
    sealKey: "fx-class-seal-mage",
    duration: 0.17,
    spinDeg: 52,
    second: false,
    secondColor: 0x8b5cf6,
    secondOffsetDeg: 0,
    spanMul: 0.95,
  },
  priest: {
    slashKey: "fx-slash-halo",
    sealKey: "fx-class-seal-priest",
    duration: 0.18,
    spinDeg: 42,
    second: true,
    secondColor: 0xffe9a8,
    secondOffsetDeg: 90,
    spanMul: 0.95,
  },
};

/** 各职业普攻刀光参数；未知职业回落到通用弧形刀光 */
export function basicAttackVisualFor(classId: string): BasicAttackVisual {
  return (
    BASIC_ATTACK_VISUALS[classId] ?? {
      slashKey: "fx-vfx-slash",
      sealKey: "fx-class-seal-warrior",
      duration: 0.17,
      spinDeg: 52,
      second: false,
      secondColor: 0xffd8a8,
      secondOffsetDeg: 0,
      spanMul: 0.85,
    }
  );
}
