// What a trap asks of whoever it catches: a save, damage, or both, in the words of the game being played. Only the choices are here;
// the card is shell/trap-rolls.mjs, and what each system rolls systems/trap-roll-adapters.mjs.
const cap = (s) => s[0].toUpperCase() + s.slice(1), named = (...list) => list.map((id) => [id, cap(id)]);
const COMMON = ["bludgeoning", "piercing", "slashing", "acid", "cold", "fire", "poison"];

// Per system: `save` what its save is called, `kinds` which there are, `dc` { name, from, least, most } (or `levels`, of a difficulty that
// is no number), `types` of damage, `half` the switch for half damage, `by` which save dodging, toughness and a clear mind are, `calls`
// what a look's own damage is called there, `whole` one roll of the hazard's own in place of saves and damage.
export const ROLL_SYSTEMS = Object.freeze({
  pf2e: { save: "Save", kinds: named("fortitude", "reflex", "will"), dc: { name: "DC", from: 18, least: 1, most: 60 }, types: named(...COMMON, "electricity", "sonic", "mental", "void", "vitality", "spirit", "force"), half: "Basic save", dice: "2d6",
    by: { dodge: "reflex", tough: "fortitude", mind: "will" }, calls: { shock: "electricity", sound: "sonic", dread: "mental" } },
  dnd5e: { save: "Save", kinds: [["str", "Strength"], ["dex", "Dexterity"], ["con", "Constitution"], ["int", "Intelligence"], ["wis", "Wisdom"], ["cha", "Charisma"]], dc: { name: "DC", from: 13, least: 1, most: 40 }, types: named(...COMMON, "lightning", "thunder", "necrotic", "psychic", "radiant", "force"), half: "Half damage on a success", dice: "2d10",
    by: { dodge: "dex", tough: "con", mind: "wis" }, calls: { shock: "lightning", sound: "thunder", dread: "psychic" } },
  daggerheart: { save: "Reaction roll", kinds: named("agility", "strength", "finesse", "instinct", "presence", "knowledge"), dc: { name: "Difficulty", from: 14, least: 1, most: 30 }, types: named("physical", "magical"), half: "Half damage on a success", dice: "2d8+3",
    by: { dodge: "agility", tough: "strength", mind: "instinct" }, calls: { bludgeoning: "physical", piercing: "physical", slashing: "physical", acid: "physical", cold: "magical", fire: "magical", poison: "magical", shock: "magical", sound: "magical", dread: "magical" } },
  "draw-steel": { save: "Test", kinds: named("might", "agility", "reason", "intuition", "presence"), levels: named("easy", "medium", "hard"), types: [["", "Untyped"], ...named("acid", "cold", "corruption", "fire", "holy", "lightning", "poison", "psychic", "sonic")], dice: "2d6",
    by: { dodge: "agility", tough: "might", mind: "intuition" }, calls: { bludgeoning: "", piercing: "", slashing: "", shock: "lightning", sound: "sonic", dread: "psychic" } },
  crucible: { whole: true, save: "Against", kinds: named("physical", "fortitude", "reflex", "willpower"), dc: { name: "Danger", from: 3, least: 0, most: 20 }, types: named(...COMMON, "corruption", "electricity", "psychic", "radiant", "void"),
    by: { dodge: "reflex", tough: "fortitude", mind: "willpower" }, calls: { shock: "electricity", sound: "bludgeoning", dread: "psychic" } },
  other: { dice: "2d6" },
});
/** The system of ROLL_SYSTEMS a game's id plays by. (Starfinder 2e rolls as Pathfinder 2e does.) */
export const rollKey = (systemId) => (systemId === "sf2e" ? "pf2e" : Object.hasOwn(ROLL_SYSTEMS, systemId) ? systemId : "other");
export const rollSystem = (systemId) => ROLL_SYSTEMS[rollKey(systemId)];

// [how it is met, its damage, what the card says]. A look's form may have its own.
const LOOKS = {
  spikes: ["dodge", "piercing", "Spikes shoot up from the floor."], darts: ["dodge", "piercing", "Darts fly from the wall."], blade: ["dodge", "slashing", "A great blade swings through."], hammer: ["dodge", "bludgeoning", "A heavy weight comes swinging down."],
  jaws: ["dodge", "piercing", "Jaws snap shut."], pit: ["dodge", "bludgeoning", "The floor gives way."], net: ["dodge", "bludgeoning", "A net drops from above."], rocks: ["dodge", "bludgeoning", "Rocks crash down."], roll: ["dodge", "bludgeoning", "A boulder comes rolling through."],
  crush: ["tough", "bludgeoning", "The walls grind together."], collapse: ["dodge", "bludgeoning", "The floor crumbles away."], saws: ["dodge", "slashing", "Saws race along the floor."], pillar: ["dodge", "slashing", "Blades whirl round the pillar."], falls: ["dodge", "bludgeoning", "Something falls from above."],
  jet: ["dodge", "fire", "Flames burst out."], statue: ["dodge", "fire", "The statue breathes out."], arcs: ["dodge", "shock", "Lightning runs through the floor."], rune: ["dodge", "fire", "The rune bursts."], tar: ["dodge", "fire", "The tar catches fire."], splash: ["dodge", "acid", "Something spills from above."],
  gas: ["tough", "poison", "Gas pours in."], swarm: ["tough", "piercing", "A swarm boils out."], flood: ["tough", "bludgeoning", "Water rushes in."], quicksand: ["tough", "bludgeoning", "The ground pulls down."], freeze: ["tough", "cold", "The floor freezes over."], hands: ["tough", "bludgeoning", "Hands claw up from the ground."],
  mimic: ["dodge", "piercing", "The floor opens its mouth."], web: ["dodge", "poison", "A web closes in."], haunt: ["mind", "dread", "Something whispers from the walls."], shriek: ["mind", "sound", "A shriek fills the air."], time: ["mind", "dread", "Time stands still."], mirror: ["mind", "dread", "The mirror breaks, and something looks out."],
};
const FORMS = { "statue frost": ["dodge", "cold"], "statue poison": ["tough", "poison"], "falls spiders": ["tough", "poison"], "falls snakes": ["tough", "poison", "Snakes drop from above."], "falls rats": ["dodge", "piercing"], "falls icicles": ["dodge", "piercing"] };
const PLAIN = ["dodge", "bludgeoning", "The trap goes off."], lookOf = (kind) => LOOKS[kind] ?? PLAIN;
/** The line a card has under a trap's name. */
export const sayOf = (kind, form = "") => FORMS[`${kind} ${form}`]?.[2] ?? lookOf(kind)[2];

/** What a look asks for before anything is chosen, in this system: nothing yet, with the rest filled in to begin from. */
export function rollsStart(trap, systemId) {
  const system = rollKey(systemId), s = ROLL_SYSTEMS[system], [how, hurt] = FORMS[`${trap?.kind} ${trap?.form}`] ?? lookOf(trap?.kind);
  return { system, asks: "none", kind: s.by?.[how] ?? "", dc: s.levels ? "medium" : s.dc?.from ?? 0, dice: s.dice ?? "", type: s.types ? s.calls[hurt] ?? hurt : "", half: true, show: "all" };
}
const DICE = /^\s*(\d{0,3}d\d{1,4}|\d{1,4})(\s*[+-]\s*(\d{0,3}d\d{1,4}|\d{1,4}))*\s*$/i;
/** Whether these are dice every system can roll as they stand: 2d6, 3d8+4. */
export const goodDice = (text) => typeof text === "string" && text.length <= 60 && DICE.test(text);
const pick = (list, v, d) => (list?.some(([id]) => id === v) ? v : d);
/** What can be asked for in this system: [value, name]. */
export const asksOf = (systemId) => { const s = rollSystem(systemId); return s.whole ? [["none", "Nothing"], ["both", "Hazard roll"]] : s.kinds ? [["none", "Nothing"], ["save", s.levels ? "Test" : "Save"], ["damage", "Damage"], ["both", "Both"]] : [["none", "Nothing"], ["damage", "Damage"]]; };
/** Saved rolls made whole. Null where there are none. */
export function cleanRolls(raw) {
  if (!raw || typeof raw !== "object") return null;
  const system = rollKey(raw.system), s = ROLL_SYSTEMS[system], d = rollsStart(null, system), { dc } = s;
  return { system, asks: pick(asksOf(system), raw.asks, "none"), kind: pick(s.kinds, raw.kind, d.kind), dc: s.levels ? pick(s.levels, raw.dc, d.dc) : dc && Number.isFinite(raw.dc) ? Math.min(dc.most, Math.max(dc.least, Math.round(raw.dc))) : d.dc,
    dice: typeof raw.dice === "string" ? raw.dice.slice(0, 60) : d.dice, type: pick(s.types, raw.type, d.type), half: raw.half !== false, show: raw.show === "gm" ? "gm" : "all" };
}
/** What a trap asks for in this game now, or null: nothing, set up in another system, or damage without dice. */
export function rollsFor(trap, systemId) {
  const r = cleanRolls(trap?.rolls), key = rollKey(systemId); if (!r || r.asks === "none" || r.system !== key) return null;
  if (ROLL_SYSTEMS[key].whole || r.asks === "save" || goodDice(r.dice)) return r;
  return r.asks === "both" ? { ...r, asks: "save" } : null;
}
export const kindName = (r) => rollSystem(r.system).kinds?.find(([id]) => id === r.kind)?.[1] ?? "";
/** The section's heading. */
export function rollsSummary(trap, systemId) {
  const r = rollsFor(trap, systemId); if (!r) return "none";
  if (rollSystem(systemId).whole) return `danger ${r.dc} · ${kindName(r)} · ${r.type}`;
  return [r.asks !== "damage" && `${kindName(r)} ${r.dc}`, r.asks !== "save" && `${r.dice}${r.type ? ` ${r.type}` : ""}`].filter(Boolean).join(" · ");
}
/** What a player's screen may say of a save, by the system's own setting (`get(key)`; `mine`: a player's creature made it): its DC, and
 *  whether it was good enough. A system without such a setting tells the outcome and keeps the DC. */
export function playersSee(systemId, get, mine = false) {
  const read = (key) => { try { return get(key); } catch { return undefined; } };
  if (rollKey(systemId) === "pf2e") return { dc: read("metagame_showDC") === true, result: read("metagame_showResults") !== false };
  if (systemId === "dnd5e") { const who = read("challengeVisibility"); return { dc: who === "all", result: who === undefined || who === "all" || (who === "player" && mine) }; }
  if (systemId === "daggerheart") return { dc: false, result: read("Metagaming")?.hideObserverPermissionInChat !== true };
  return { dc: false, result: true };
}
