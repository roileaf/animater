// Floating text: every kind of text, how it looks by default, the table's saved styles, and what a given viewer may
// read. No canvas and no Foundry here, so all of it is tested as plain data.
import { normalizeDamageType } from "../playback/damage-moments.mjs";

export const FONTS = Object.freeze(["Modesto Condensed", "Signika", "Amiri", "Bruno Ace"]);
export const LETTERS = Object.freeze(["painted", "metal", "plain"]);
export const MOVES = Object.freeze(["knock", "rise", "drop", "drift", "hold", "list"]);
export const RANGES = Object.freeze({ size: [60, 170], seconds: [1, 5], effect: [0, 100] });

// id: [name in the style window, colour, look (one shader each, float-shaders.mjs)]
const DAMAGE = {
  slashing: ["Slashing", "#e9ddc6", "cut"], piercing: ["Piercing", "#ccd6dc", "pierce"], bludgeoning: ["Blunt", "#c9a987", "crack"],
  fire: ["Fire", "#ff8a2b", "fire"], cold: ["Cold", "#8fd2f7", "cold"], electricity: ["Electric", "#a9d4ff", "electric"],
  acid: ["Acid", "#a5dc3f", "acid"], poison: ["Poison", "#7fa65a", "poison"], void: ["Void", "#9660d8", "void"],
  vitality: ["Vitality", "#ffd766", "radiant"], force: ["Force", "#b494ff", "force"], mental: ["Mental", "#e07ad6", "mental"],
  sonic: ["Sonic", "#c4d2e6", "sonic"], spirit: ["Spirit", "#dfe9f5", "spirit"], untyped: ["Other damage", "#e9ddc6", "crack"],
};
const OTHERS = {
  heal: ["Healing", "#79d36b", "heal"], temp: ["Temporary HP", "#8fd2f7", "heal"], miss: ["Miss", "#b9b4aa", "miss"], tier: ["Power roll tier", "#e9ddc6", "miss"],
};
const CONDITIONS = {
  frightened: ["Frightened", "#b9a3d9", "fear"], sickened: ["Sickened", "#9db34a", "poison"], stunned: ["Stunned", "#f0cd5c", "stun"],
  slowed: ["Slowed", "#8fa9c4", "slow"], grabbed: ["Grabbed", "#c99a62", "grab"], prone: ["Prone", "#b59b7c", "crack"],
  blinded: ["Blinded", "#a9a6ad", "blind"], paralyzed: ["Paralyzed", "#ffe27a", "electric"], unconscious: ["Unconscious", "#9fb3d6", "spirit"],
  invisible: ["Invisible", "#bfe6ee", "unseen"], bleeding: ["Bleeding", "#c9302c", "blood"], blessed: ["Blessed", "#ffd766", "radiant"],
  condition: ["Other conditions", "#d8d2e4", "painted"],
};
const ALL = { ...DAMAGE, ...OTHERS, ...CONDITIONS };
export const DAMAGE_IDS = Object.freeze([...Object.keys(DAMAGE), ...Object.keys(OTHERS)]);
export const CONDITION_IDS = Object.freeze(Object.keys(CONDITIONS));
export const STYLE_IDS = Object.freeze(Object.keys(ALL));
export const styleName = (id) => ALL[id]?.[0] ?? "";
export const lookOf = (id) => ALL[id]?.[2] ?? "painted";

const MOVE_OF = { heal: "rise", temp: "rise", miss: "drift", tier: "drift" };
export const defaultStyle = (id) => ({
  letter: "painted", font: FONTS[0], move: CONDITIONS[id] ? "list" : MOVE_OF[id] ?? "knock",
  color: (ALL[id] ?? ALL.untyped)[1], size: id === "miss" || id === "tier" ? 80 : 100, seconds: 2.6, effect: 100,
});

const held = (value, [low, high], fallback) => (value != null && value !== "" && Number.isFinite(Number(value)) ? Math.min(high, Math.max(low, Number(value))) : fallback);
const oneOf = (value, list, fallback) => (list.includes(value) ? value : fallback);
export function normalizeStyle(id, raw) {
  const base = defaultStyle(id), s = raw && typeof raw === "object" ? raw : {};
  return {
    letter: oneOf(s.letter, LETTERS, base.letter), font: oneOf(s.font, FONTS, base.font),
    // "list" belongs to conditions: a damage number has no list to stand in.
    move: oneOf(s.move, CONDITIONS[id] ? MOVES : MOVES.filter((m) => m !== "list"), base.move),
    color: /^#[0-9a-f]{6}$/i.test(s.color ?? "") ? s.color.toLowerCase() : base.color,
    size: held(s.size, RANGES.size, base.size), seconds: held(s.seconds, RANGES.seconds, base.seconds), effect: held(s.effect, RANGES.effect, base.effect),
  };
}
export const normalizeStyles = (raw) => Object.fromEntries(STYLE_IDS.map((id) => [id, normalizeStyle(id, raw?.[id])]));

const FAMILIES = {
  frightened: ["frightened", "fleeing"], sickened: ["sickened", "poisoned", "diseased"],
  stunned: ["stunned", "dazed", "incapacitated", "confused", "stupefied"],
  slowed: ["slowed", "exhaustion", "fatigued", "encumbered", "weakened", "enfeebled", "clumsy"],
  grabbed: ["grabbed", "grappled", "restrained", "immobilized"], prone: ["prone"], blinded: ["blinded", "dazzled"], paralyzed: ["paralyzed"],
  unconscious: ["unconscious", "dying"], invisible: ["invisible", "hidden", "undetected", "concealed"],
  bleeding: ["bleeding"], blessed: ["bless", "blessed", "heroism", "quickened"],
};
const FAMILY_OF = new Map(Object.entries(FAMILIES).flatMap(([id, slugs]) => slugs.map((slug) => [slug, id])));
const damageStyleId = (type) => { const t = normalizeDamageType(type); return t === "bleed" ? "bleeding" : DAMAGE[t] ? t : "untyped"; };
export function conditionStyleId(slug, damageType) {
  const s = String(slug ?? "").trim().toLowerCase();
  if (s === "persistent-damage") return damageStyleId(damageType);
  return FAMILY_OF.get(s) ?? "condition";
}

// Under a tenth of its maximum HP is a light hit, over three tenths a heavy one. Unknown maximum: in between.
export const powerOf = (amount, max) => { const share = max > 0 ? amount / max : 0.2; return share < 0.1 ? 0 : share > 0.3 ? 2 : 1; };
const WORDS = ["Scratched", "Wounded", "Crushed"];

const LONGEST = 24;
const escaped = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
function conditionName({ name, to, from }) {
  let text = String(name ?? "").trim().replace(/^(?:spell effect|effect|stance):\s*/i, "");
  // The value is drawn on its own, so that the old one can break as the new one lands.
  for (const value of [to, from]) if (value != null) text = text.replace(new RegExp(`\\s+${escaped(value)}$`), "");
  return text.length > LONGEST ? `${text.slice(0, LONGEST - 1).trimEnd()}…` : text;
}

// The text one viewer gets for one fact, or null when they get none.
export function describeFloat(fact, viewer) {
  const full = viewer.isGM || viewer.playerOwned;
  const view = (styleId, text, extra) => ({
    tokenId: fact.tokenId, styleId, look: lookOf(styleId), text, caption: "", power: 1, list: false, event: "gain", from: null, to: null,
    style: viewer.styles[styleId], sourceTokenId: fact.sourceTokenId ?? null, ...extra,
  });
  if (fact.kind === "miss") return viewer.misses ? view("miss", "Miss") : null;
  if (fact.kind === "tier") return viewer.misses ? view("tier", `Tier ${fact.tier}`) : null;
  if (fact.kind === "condition") {
    const text = conditionName(fact);
    if (!text || !(full || viewer.monsterConditions)) return null;
    return view(conditionStyleId(fact.slug, fact.damageType), text, { list: true, event: fact.event, from: fact.from ?? null, to: fact.to ?? null });
  }
  if (viewer.numbers === false || !(fact.amount > 0)) return null;
  const mode = full ? "number" : viewer.monsterDamage;
  if (mode === "none") return null;
  const power = powerOf(fact.amount, fact.max), words = mode === "word";
  if (fact.kind === "heal") return view("heal", words ? "Healed" : `+${fact.amount}`, { power });
  if (fact.kind === "temp") return view("temp", words ? "Protected" : `+${fact.amount}`, { power });
  return view(damageStyleId(fact.type), words ? WORDS[power] : String(fact.amount), { power, caption: fact.crit ? "Critical" : "" });
}
