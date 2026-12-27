// Which look a hazard's strike or action gets by itself (engines/traps/trap-model.mjs), from its name, what it deals and what kind of
// hazard it is. Pathfinder 2e and Starfinder 2e: both have actors of the type "hazard" with "melee" and "action" items.
//
// Never from the description: a trap that mentions a pit, a poison or an arrow somewhere in its text is not one of those.
import { trapDefaults } from "../../engines/traps/trap-model.mjs";

// Read by hand: "hazard|item", in lower case. Each is what differs from the look's own settings.
export const REVIEWED = Object.freeze({
  "armageddon orb|burn it all": { kind: "rune", colour: "orange", energy: "fire" },
  "banshee's symphony|scream": { kind: "haunt", colour: "white", amount: 3 },
  "bottomless pit|infinite pitfall": { kind: "pit", bottom: "bare" },
  "brown mold|leech warmth": { kind: "gas", colour: "blue" },
  "brown mold|emit cold": { kind: "gas", colour: "blue", amount: 1 },
  "drowning pit|pitfall": { kind: "pit", bottom: "water" },
  "eternal flame|searing agony": { kind: "haunt", colour: "orange" },
  "frozen moment|adrift in time": { kind: "time" },
  "grasp of the damned|mark for damnation": { kind: "haunt", colour: "violet" },
  "green slime|dissolving ambush": { kind: "gas", colour: "green", amount: 1 },
  "hallucination powder trap|powder burst": { kind: "gas", colour: "violet" },
  "hammer of forbiddance|forbid entry": { kind: "hammer" },
  "hammer of forbiddance|hammer": { kind: "hammer" },
  "malevolent mannequins|awaken": { kind: "haunt", colour: "violet" },
  "malevolent mannequins|clockwork fist": { kind: "hammer", form: "fist", metal: "bronze" },
  "perilous flash flood|burst free": { kind: "flood", amount: 3 },
  "poisoned dart gallery|continuous barrage": { kind: "darts" },
  "poisoned lock|spring": { kind: "spikes", amount: 1 },
  "poisoned lock|spine": { kind: "spikes", amount: 1 },
  "poisonous mold|feed on decay": { kind: "gas", colour: "green", amount: 1 },
  "quicksand|submerge": { kind: "quicksand" },
  "second chance|in the beginning": { kind: "time", colour: "gold" },
  "shrieker|shriek": { kind: "shriek" },
  "slamming door|slam shut": { kind: "rocks", amount: 1 },
  "snowfall|snowdrop": { kind: "gas", colour: "white", amount: 3 },
  "spear launcher|spear": { kind: "darts", amount: 1 },
  "spectral reflection|sap vitality": { kind: "haunt", colour: "violet" },
  "spectral reflection|special": { kind: "haunt", colour: "violet", amount: 1 },
  "spectral reflection|spectral impale": { kind: "haunt", colour: "violet" },
  "spinning blade pillar|speed": { kind: "blade" },
  "sportlebore|mimic food": { kind: "swarm", form: "insects" },
  "sportlebore|sportlebore infestation": { kind: "swarm", form: "insects", amount: 1 },
  "steam vents|steam blast": { kind: "jet", colour: "white" },
  "telekinetic swarm trap|agitate": { kind: "swarm", amount: 3 },
  "telekinetic swarm trap|objects": { kind: "swarm" },
  "titanic flytrap|devour": { kind: "jaws", form: "plant" },
  "titanic flytrap|jaws": { kind: "jaws", form: "plant" },
  "titanic flytrap|snap shut": { kind: "jaws", form: "plant" },
  "vorpal executioner|decapitation": { kind: "blade", amount: 1 },
  "yellow mold|yellow mold spores": { kind: "gas", colour: "green", amount: 1 },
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
  ["flood", /\b(floods?|flooding|deluge|torrents?|tidal wave|tsunami|rushing water)\b/],
  ["quicksand", /\b(quicksand|sinking sand)\b/],
  ["jaws", /\b(jaws?|bites?|maw|fangs|mandibles|flytrap|bear trap)\b/],
  ["shriek", /\b(shriek\w*|scream\w*|alarms?|sirens?|klaxons?)\b/],
  ["hammer", /\b(hammers?|fists?|pistons?|crushers?)\b/],
  ["swarm", /\b(swarms?|telekinetic|poltergeists?|insects|locusts|wasps|hornets|bees)\b/],
  ["time", /\b(temporal|chrono\w*|time (stop|stops|loop|warp|freeze|trap)|stopped time|frozen in time)\b/],
  ["haunt", /\b(ghost(s|ly)?|spectral|spirits?|haunt\w*|phantoms?|wail\w*|souls?)\b/],
];
// (Of the hazard's own name these say nothing about what each of its actions is.)
const ITS_OWN = ["jaws", "shriek", "hammer", "swarm"];
// A name's look that does not suit this hazard: a beast's bite is no iron trap, and a ghost strikes with no iron.
const suits = (kind, words, about) => (kind === "jaws" ? formOf(kind, words) === "plant" || about.includes("mechanical") || /\btrap\b/.test(words) : true) && !(about.includes("haunt") && !about.includes("mechanical") && (["jaws", "hammer"].includes(kind) || formOf(kind, words) === "insects"));
const named = (name) => NAMES.find(([, words]) => words.test(name))?.[0] ?? null;

// The shape a look takes, by the hazard's name and its own.
const formOf = (kind, words) => (kind === "jaws" && /\b(plants?|vines?|flytrap|flowers?|carnivorous|blossoms?)\b/.test(words) ? "plant" : kind === "hammer" && /\bfists?\b/.test(words) ? "fist" : kind === "swarm" && !/\b(telekinetic|poltergeists?|objects?|debris|clockwork|drones?)\b/.test(words) ? "insects" : null);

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
  if (Object.hasOwn(REVIEWED, key)) return { ...trapDefaults(REVIEWED[key].kind), ...REVIEWED[key] };
  // (A poison's or a disease's own card: a little of it in the air, whatever the hazard that carries it.)
  if (AILMENT.test(name)) return { ...trapDefaults("gas"), amount: 1 };
  const strike = item.type === "melee", traits = traitsOf(item), about = traitsOf(actor), magical = about.includes("magical");
  const damage = Object.values(item.system?.damageRolls ?? {}).map((d) => lower(d?.damageType));
  const deals = [...damage, ...traits].filter((t) => DEALS[t]), haunted = about.includes("haunt");
  // (A passive card with a name that says nothing is a note, unless it is an aura.)
  const card = item.system?.actionType?.value === "passive" && !traits.includes("aura");
  const words = `${hazard} ${name}`, said = named(name);
  let kind = (suits(said, words, about) ? said : null) ?? (card ? null : byWhatItDeals(deals, { strike, magical: magical && about.includes("trap"), haunted, traits }));
  if (!kind) {
    if (card) return null;
    // (A strike with a name that says nothing: only what a hazard of that name would strike with.)
    kind = (ITS_OWN.includes(named(hazard)) ? null : named(hazard)) ?? (haunted ? "haunt" : !strike && magical && about.includes("trap") ? "rune" : null);
    if (strike && ["pit", "gas", "rune"].includes(kind)) kind = null;
  }
  if (!kind) return null;
  const look = trapDefaults(kind), [colour, energy] = DEALS[deals[0] ?? about.find((t) => DEALS[t])] ?? (kind === "rune" ? MAGIC[[...traits, ...about].find((t) => MAGIC[t])] ?? MAGIC.arcane : []);
  if (colour && ["jet", "rune", "gas", "arcs", "haunt"].includes(kind)) look.colour = colour;
  if (kind === "rune" && energy) look.energy = energy;
  const form = formOf(kind, words); if (form) look.form = form;
  return look;
}
