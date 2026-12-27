// Which look a hazard's strike or action gets by itself (engines/traps/trap-model.mjs), from its name, what it deals and what kind of
// hazard it is. Pathfinder 2e and Starfinder 2e: both have actors of the type "hazard" with "melee" and "action" items.
//
// Never from the description: a trap that mentions a pit, a poison or an arrow somewhere in its text is not one of those.
import { trapDefaults } from "../../engines/traps/trap-model.mjs";

const NOTHING = null;
// Read by hand: "hazard|item", in lower case. Each is what differs from the look's own settings; null plays nothing.
export const REVIEWED = Object.freeze({
  "armageddon orb|burn it all": { kind: "rune", colour: "orange", energy: "fire" },
  "banshee's symphony|scream": { kind: "haunt", colour: "white", amount: 3 },
  "bottomless pit|infinite pitfall": { kind: "pit", bottom: "bare" },
  "brown mold|leech warmth": { kind: "gas", colour: "blue" },
  "brown mold|emit cold": { kind: "gas", colour: "blue", amount: 1 },
  "drowning pit|pitfall": { kind: "pit", bottom: "water" },
  "eternal flame|searing agony": { kind: "haunt", colour: "orange" },
  "frozen moment|adrift in time": NOTHING,
  "grasp of the damned|mark for damnation": { kind: "haunt", colour: "violet" },
  "green slime|dissolving ambush": { kind: "gas", colour: "green", amount: 1 },
  "hallucination powder trap|powder burst": { kind: "gas", colour: "violet" },
  "hammer of forbiddance|forbid entry": NOTHING,
  "hammer of forbiddance|hammer": NOTHING,
  "malevolent mannequins|awaken": NOTHING,
  "malevolent mannequins|clockwork fist": NOTHING,
  "perilous flash flood|burst free": NOTHING,
  "poisoned dart gallery|continuous barrage": { kind: "darts" },
  "poisoned lock|spring": { kind: "spikes", amount: 1 },
  "poisoned lock|spine": { kind: "spikes", amount: 1 },
  "poisonous mold|feed on decay": NOTHING,
  "quicksand|submerge": NOTHING,
  "shrieker|shriek": NOTHING,
  "slamming door|slam shut": { kind: "rocks", amount: 1 },
  "snowfall|snowdrop": { kind: "gas", colour: "white", amount: 3 },
  "spear launcher|spear": { kind: "darts", amount: 1 },
  "spectral reflection|sap vitality": { kind: "haunt", colour: "violet" },
  "spectral reflection|special": NOTHING,
  "spectral reflection|spectral impale": { kind: "haunt", colour: "violet" },
  "steam vents|steam blast": { kind: "jet", colour: "white" },
  "telekinetic swarm trap|agitate": NOTHING,
  "telekinetic swarm trap|objects": NOTHING,
  "titanic flytrap|snap shut": NOTHING,
  "vorpal executioner|decapitation": NOTHING,
  "yellow mold|yellow mold spores": NOTHING,
});

// What a name says, first match wins (whole words, so that a "spirit" is no pit and a "network" no net).
const NAMES = [
  ["arcs", /\b(electri\w*|electro\w*|shock(s|ing)?|lightning|jolt(s|ing)?|zap(s|ping)?|tesla)\b/],
  ["jet", /\b(laser|flames?|flamethrower|flaming|scorch\w*|steam|lava|flume|magma|fire (breath|jet|vent|spout)|inferno)\b/],
  ["rune", /\b(fireball|runes?|glyphs?|sigils?)\b/],
  ["blade", /\b(blades?|scythes?|saws?|sawblades?|buzzsaws?|axes?|axe|guillotine|swords?|pendulums?|cleavers?|razors?|decapitation|sickles?)\b/],
  ["darts", /\b(darts?|arrows?|spears?|needles?|quills?|javelins?|ballista|crossbows?|harpoons?|bolts?)\b/],
  ["rocks", /\b(rocks?|boulders?|rockslide|landslide|rockfall|avalanche|deadfall|cave-?in|rubble|debris|collapses?|collapsing|falling (stones?|ceiling|masonry))\b/],
  ["net", /\b(nets?|webs?|webbing|noose|snares?|ensnare)\b/],
  ["pit", /\b(pit|pits|pitfall|trapdoor)\b/],
  ["spikes", /\b(spikes?|spiked|spines?|impal(e|es|ing)|stakes)\b/],
  ["gas", /\b(gas|gases|spores?|fumes?|smoke|mist|fog|clouds?|miasma|vapou?rs?|powder|exhaust|haze|pollen|dust)\b/],
  ["haunt", /\b(ghost(s|ly)?|spectral|spirits?|haunt\w*|phantoms?|wail\w*|souls?)\b/],
];
const named = (name) => NAMES.find(([, words]) => words.test(name))?.[0] ?? null;

// [colour, what a rune bursts into] of what it deals.
const DEALS = {
  fire: ["orange", "fire"], cold: ["blue", "cold"], electricity: ["blue", "electricity"], acid: ["green", "acid"], poison: ["green", "poison"],
  void: ["violet", "void"], negative: ["violet", "void"], vitality: ["white", "radiant"], positive: ["white", "radiant"], sonic: ["white", "sonic"],
  force: ["violet", "force"], spirit: ["white", "radiant"], mental: ["violet", "psychic"],
};
// What a rune with no damage of its own bursts into, by its magic.
const MAGIC = { divine: ["gold", "radiant"], occult: ["violet", "psychic"], primal: ["green", "acid"], arcane: ["blue", "force"] };
const EERIE = ["void", "negative", "mental", "emotion", "fear", "illusion", "spirit"];
const AILMENT = /\b(poison|toxin|venom|fever|disease|infestation|plague|rot|sickness|blight)$/;

const lower = (s) => String(s ?? "").trim().toLowerCase();
const traitsOf = (doc) => [...(doc?.system?.traits?.value ?? [])].map(lower);

function byWhatItDeals(deals, { strike, magical, haunted, traits }) {
  if (deals.includes("electricity")) return "arcs";
  if (haunted) return "haunt";
  const energy = deals.find((d) => ["fire", "cold", "acid", "poison"].includes(d));
  if (energy) return strike ? "jet" : magical ? "rune" : energy === "fire" ? "jet" : "gas";
  if (deals.some((d) => EERIE.includes(d)) || traits.some((t) => EERIE.includes(t))) return "haunt";
  return null;
}

/** The look a hazard's strike or action gets by itself, whole (trap-model.mjs cleanTrap), or null for none. */
export function hazardLookFor({ item, actor } = {}) {
  if (actor?.type !== "hazard" || !["melee", "action"].includes(item?.type)) return null;
  const name = lower(item.name), hazard = lower(actor.name), key = `${hazard}|${name}`;
  if (Object.hasOwn(REVIEWED, key)) return REVIEWED[key] && { ...trapDefaults(REVIEWED[key].kind), ...REVIEWED[key] };
  // (A poison's or a disease's own card, or a note on the sheet, is not the hazard going off.)
  if (AILMENT.test(name)) return null;
  const strike = item.type === "melee", traits = traitsOf(item), about = traitsOf(actor), magical = about.includes("magical");
  const damage = Object.values(item.system?.damageRolls ?? {}).map((d) => lower(d?.damageType));
  const deals = [...damage, ...traits].filter((t) => DEALS[t]), haunted = about.includes("haunt");
  // (A passive card with a name that says nothing is an affliction or a note, unless it is an aura.)
  const card = item.system?.actionType?.value === "passive" && !traits.includes("aura");
  let kind = named(name) ?? (card ? null : byWhatItDeals(deals, { strike, magical: magical && about.includes("trap"), haunted, traits }));
  if (!kind) {
    if (card) return null;
    // (A strike with a name that says nothing: only what a hazard of that name would strike with.)
    kind = named(hazard) ?? (haunted ? "haunt" : !strike && magical && about.includes("trap") ? "rune" : null);
    if (strike && ["pit", "gas", "rune"].includes(kind)) kind = null;
  }
  if (!kind) return null;
  const look = trapDefaults(kind), [colour, energy] = DEALS[deals[0] ?? about.find((t) => DEALS[t])] ?? (kind === "rune" ? MAGIC[[...traits, ...about].find((t) => MAGIC[t])] ?? MAGIC.arcane : []);
  if (colour && ["jet", "rune", "gas", "arcs", "haunt"].includes(kind)) look.colour = colour;
  if (kind === "rune" && energy) look.energy = energy;
  return look;
}
