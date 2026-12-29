// The panel's controls for a trap or hazard: which look, when it goes off, and the look's own settings. A region's panel and a hazard
// sheet's window both show these (region-panel-sections.mjs, hazard-window.mjs).
import { BLAST_TYPES } from "../engines/motion/energy-blast.mjs";
import { TRAP_KINDS, FORMS, FORM_NAMES, METALS, COLOURS, LIQUIDS, MOST_SETS, trapKind, makesWalls, metalFree, hasAmount, goesAway, liquidRuns, trapDefaults, cleanTrap } from "../engines/traps/trap-model.mjs";
import { keepsSounding } from "../engines/traps/trap-loops.mjs";
import { asksOf, cleanRolls, goodDice, rollKey, rollSystem, rollsStart } from "../engines/traps/trap-rolls.mjs";
import { HOLES, MOST, doesName, doesOf, holeSize } from "../engines/traps/trap-switch.mjs";
import { element, button, icon, tip, row, seg, toggle, range } from "./region-panel-sections.mjs";
import { choice } from "./region-steps-ui.mjs";

const COLOUR_NAMES = { green: "Green", violet: "Violet", blue: "Blue", cyan: "Cyan", red: "Red", gold: "Gold", orange: "Orange", white: "White" };
// Kept from one look to the next: when it goes off, and what the GM chose to go with it.
const KEPT = ["when", "by", "wait", "after", "empty", "pause", "rest", "speed", "volume", "recipe", "shake", "changes", "sets", "heard", "heardFor", "rolls"];
/** What marks one of the other traps, in the panel and on the map. */
export const letterOf = (i) => String.fromCharCode(65 + i);
const fileName = (path) => decodeURIComponent(String(path ?? "").split("/").pop());
const PLAIN_PICTURE = /\.(webp|png|jpe?g|gif|avif|svg)(\?|$)/i;

const tile = (name, picture, on, pick, key, value) => {
  const b = button("", on ? "an-trap-look an-rp-on" : "an-trap-look", pick); b.setAttribute(key, String(value)); b.setAttribute("aria-label", name); b.setAttribute("aria-pressed", String(on));
  if (picture) { const img = element("img"); img.src = picture; img.alt = ""; b.append(img); } else { const blank = element("span", "an-trap-blank"); blank.append(icon("fa-image")); b.append(blank); }
  b.append(element("span", "an-trap-name", name)); return b;
};

/**
 * The parts of a trap's controls, each a list of elements: { trap, goes, wall, sets, rolls, custom }. `trap` is a whole one (trap-model.mjs cleanTrap)
 * or null; save(trap) takes a whole one. `mine` [{ name, trap }] the GM's own, saveMine(trap) and dropMine(index); pickFile(type, now,
 * done) asks for a file; `recipes` [[id, name]]; thumb(trap) a look's picture, or null until it is drawn. `onSheet`: for a hazard's
 * sheet, which decides itself when it goes off and where from. `systemId`: the game played, for the rolls. `remove`: takes the trap off, where the kind of region does not.
 */
export function trapSections({ trap, save, mine = [], saveMine = () => {}, dropMine = () => {}, pickFile = () => {}, recipes = [], thumb = () => null, onSheet = false, remove = null, walls = null, traps = null, systemId = "" }) {
  const set = (change) => save({ ...trap, ...change }), same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const picks = [], own = mine.map((m) => cleanTrap(m.trap)), here = { changes: trap?.changes ?? [], sets: trap?.sets ?? [] }, ownNow = trap ? own.findIndex((m) => same({ ...m, ...here }, trap)) : -1;
  for (const group of ["Traps", "Hazards"]) {
    const grid = element("div", "an-trap-looks");
    for (const k of TRAP_KINDS.filter((q) => q.group === group && !(onSheet && makesWalls(q.id)))) {
      const start = trapDefaults(k.id), picture = k.id === "own" ? (trap?.kind === "own" && PLAIN_PICTURE.test(trap.art) ? trap.art : null) : thumb(start);
      grid.append(tile(k.name, picture, trap?.kind === k.id && ownNow < 0, () => { if (trap?.kind !== k.id || ownNow >= 0) save({ ...start, ...(trap ? Object.fromEntries(KEPT.map((key) => [key, trap[key]])) : {}), ...(trap?.rolls?.asks === "none" ? { rolls: null } : {}), ...(trap && trap.wait === trapDefaults(trap.kind).wait ? { wait: start.wait } : {}) }); }, "data-trap", k.id));
    }
    picks.push(element("div", "an-rp-group", group), grid);
  }
  if (mine.length) {
    const grid = element("div", "an-trap-looks");
    mine.forEach((m, i) => {
      if (!own[i]) return;
      const box = element("div", "an-trap-mine"), drop = button("", "an-trap-drop", (e) => { e?.stopPropagation?.(); dropMine(i); });
      drop.setAttribute("data-drop", String(i)); drop.setAttribute("aria-label", `Delete ${m.name}`); drop.append(icon("fa-xmark"));
      box.append(tile(m.name, own[i].kind === "own" ? (PLAIN_PICTURE.test(own[i].art) ? own[i].art : null) : thumb(own[i]), i === ownNow, () => save({ ...own[i], ...here }), "data-mine", i), drop); grid.append(box);
    });
    picks.push(element("div", "an-rp-group", "Mine"), grid);
  }
  if (!trap) return { trap: picks, goes: [], wall: [], sets: [], rolls: [], custom: [] };
  if (remove) { const b = button("", "an-trap-act", remove); b.setAttribute("data-do", "remove"); b.append(icon("fa-xmark"), element("span", "", "Take the trap off")); picks.push(b); }

  const goes = [];
  if (!onSheet) {
    const always = trap.when === "always", real = makesWalls(trap.kind);
    goes.push(row("When", seg([["step", "Stepped on"], ["say", "I say"], ...(real ? [] : [["always", "Always"]])], trap.when, (when) => set({ when }), "When"), trap.kind === "cage" ? "Whoever sets off a cage stops there. A big creature does once its middle is inside." : ""));
    if (trap.when === "step") goes.push(row("By", seg([["any", "Anyone"], ["pc", "Player characters"]], trap.by, (by) => set({ by }), "By"), "Player characters: any creature a player owns. Hidden creatures, and those flying, never set one off."));
    if (!always) {
      goes.push(row("Afterwards", seg([["stays", "Stays"], ["reset", "Resets"], ["once", "Once only"]], trap.after, (after) => set({ after }), "Afterwards"), real ? "Its walls are real ones on the map, and stand until it is reset." : "Stays: it keeps going (flames burn, the blade swings) until you reset it."));
      goes.splice(-1, 0, range("Waits first", { min: 0, max: 3 }, trap.wait, (v) => (v ? `${v} s` : "none"), (wait) => set({ wait }), 0.5));
      if (trapKind(trap.kind).uses.includes("warn")) { goes.splice(-1, 0, row("Warning", seg([["none", "None"], ["shadow", "Shadow"], ["crumbs", "Crumbs"], ["both", "Both"]], trap.warn, (warn) => set({ warn, ...(warn !== "none" && !trap.wait ? { wait: 1.5 } : {}) }), "Warning"), "Seen by everyone while it waits: its shadow grows on the floor, crumbs of it come down first.")); if (trap.warn !== "none" && !trap.wait) goes.splice(-1, 0, element("p", "an-trap-note", "The warning has no time to show: set Waits first.")); }
      if (trap.after === "stays" && !real) goes.push(toggle("Keeps going when empty", trap.empty, (empty) => set({ empty }), "Off: it stops soon after the last creature leaves, and goes off again when someone steps on it."));
      if (trap.after === "reset") goes.push(range("Resets after", { min: 1, max: 20 }, trap.rest, (v) => `${v} s`, (rest) => set({ rest }), 1));
      goes.push(toggle("Pause game when triggered", trap.pause, (pause) => set({ pause }), "The game pauses for everyone the moment it goes off, and whoever set it off stops on that square. You unpause it."));
    }
  }

  const uses = trapKind(trap.kind).uses, custom = [], energy = ["gas", "haunt", "jet", "arcs", "flood", "shriek", "splash"].includes(trap.kind);
  const file = (label, now, type, take) => { const b = button("", "an-trap-act", () => pickFile(type, now, take)); b.append(icon("fa-folder-open"), element("span", "", now ? fileName(now) : label)); return b; };
  if (uses.includes("art")) custom.push(row("Picture", file("Picture or video…", trap.art, "imagevideo", (art) => set({ art }))));
  if (uses.includes("enter")) custom.push(row("Appears", seg([["now", "At once"], ["grows", "Grows"], ["drops", "Drops"], ["slides", "Slides"]], trap.enter, (enter) => set({ enter }), "Appears")));
  if (uses.includes("walls")) custom.push(row("Closes from", seg([["both", "Both sides"], ["one", "One side"]], trap.walls, (walls) => set({ walls }), "Closes from"), "One side: a single wall pushes everyone up against the far side. Turned picks which way it goes."));
  if (uses.includes("comes")) custom.push(row("Comes from", choice([["above", "Above"], ["below", "The floor"], ["start", "One end"], ["end", "The other end"], ["both", "Both ends"]], trap.comes, "Comes from", (comes) => set({ comes }))));
  if (trap.kind === "falls") { const grid = element("div", "an-trap-looks"); for (const [form, name] of FORMS.falls) grid.append(tile(name, thumb({ ...trapDefaults("falls"), form }), trap.form === form, () => { if (trap.form !== form) set({ form }); }, "data-falls", form)); custom.push(element("div", "an-rp-group", "What falls"), grid); }
  else if (uses.includes("form")) { const name = FORM_NAMES[trap.kind] ?? "Shape"; custom.push(row(name, seg(FORMS[trap.kind], trap.form, (form) => set({ form }), name))); }
  if (uses.includes("metal") && !metalFree(trap)) custom.push(row("Made of", choice(Object.entries(METALS).map(([id, m]) => [id, m.name]), trap.metal, "Made of", (metal) => set({ metal }))));
  if (uses.includes("bottom")) custom.push(row("At the bottom", seg([["bare", "Bare"], ["spikes", "Spikes"], ["water", "Water"], ["snakes", "Snakes"], ["rats", "Rats"]], trap.bottom, (bottom) => set({ bottom }), "At the bottom")));
  if (uses.includes("energy")) custom.push(row("Bursts into", choice(BLAST_TYPES.map((t) => [t.id, t.name]), trap.energy, "Bursts into", (e) => set({ energy: e }))));
  if (uses.includes("colour")) {
    const box = element("div", "an-trap-colours"); box.setAttribute("role", "group"); box.setAttribute("aria-label", "Colour");
    for (const [id, [body]] of Object.entries(COLOURS)) { const b = button("", trap.colour === id ? "an-rp-on" : "", () => set({ colour: id })); b.style.background = body; b.setAttribute("aria-label", COLOUR_NAMES[id]); b.setAttribute("aria-pressed", String(trap.colour === id)); box.append(tip(b, COLOUR_NAMES[id])); }
    custom.push(row("Colour", box));
  }
  if (uses.includes("liquid")) {
    const box = element("div", "an-trap-colours"); box.setAttribute("role", "group"); box.setAttribute("aria-label", "Liquid"); const pour = (liquid) => set({ liquid, thick: liquidRuns(liquid) ?? trap.thick });
    for (const [name, colour] of LIQUIDS) { const b = button("", trap.liquid === colour ? "an-rp-on" : "", () => pour(colour)); b.style.background = colour; b.setAttribute("aria-label", name); b.setAttribute("aria-pressed", String(trap.liquid === colour)); box.append(tip(b, name)); }
    const any = element("input", liquidRuns(trap.liquid) === null ? "an-rp-on" : ""); any.type = "color"; any.value = trap.liquid; any.setAttribute("aria-label", "Any other colour"); any.addEventListener("change", () => pour(any.value)); box.append(tip(any, "Any other colour"));
    custom.push(row("Liquid", box), row("It is", seg([[true, "Thick"], [false, "Thin"]], trap.thick, (thick) => set({ thick }), "It is"), "The floor is seen through a thin one."));
  }
  if (hasAmount(trap)) { const sand = trap.form === "sand", name = energy ? "Strength" : sand ? "How much" : "How many"; custom.push(row(name, seg(energy ? [[1, "Light"], [2, "Medium"], [3, "Heavy"]] : sand ? [[1, "Little"], [2, "Some"], [3, "Lots"]] : trap.form === "log" || trap.kind === "saws" ? [[1, "One"], [2, "Two"], [3, "Three"]] : trap.kind === "mirror" ? [[1, "Two"], [2, "Three"], [3, "Four"]] : [[1, "Few"], [2, "Some"], [3, "Many"]], trap.amount, (amount) => set({ amount }), name))); }
  if (goesAway(trap)) custom.push(row("Then they", seg([[true, trap.form === "snakes" ? "Slither off" : "Run off"], [false, "Stay"]], trap.leaves, (leaves) => set({ leaves }), "Then they")));
  if (uses.includes("ends")) custom.push(row(trap.comes === "above" ? "Falls along" : "Stands along", element("span", "", "Drag its two ends on the map"), "Hold Shift to put an end off the grid."));
  if (uses.includes("way") && !onSheet) {
    custom.push(row("Its path", element("span", "", "Drag its points on the map"), "Pull a small dot out to bend it. Drop a point on another to take it out. Hold Shift to put a point off the grid. It strikes everyone on its path, outside the region too."));
    if (trap.way) { const b = button("", "an-trap-act", () => set({ way: null })); b.setAttribute("data-do", "straight"); b.append(icon("fa-rotate-left"), element("span", "", "Straight again")); custom.push(b); }
  }
  if (uses.includes("figure")) custom.push(toggle("Draws the statue", trap.figure, (figure) => set({ figure }), "It stands there for everyone from the start. Off: only its breath, for a statue that is on your map already."));
  if (uses.includes("from") && !onSheet) custom.push(row("Comes from", element("span", "", "Drag the ring on the map")), range("Circle size", { min: 0.4, max: 6 }, trap.mouth, (v) => `${v} squares`, (mouth) => set({ mouth: Math.round(mouth * 10) / 10 }), 0.2));
  if (uses.includes("turn")) custom.push(range("Turned", { min: 0, max: 345 }, trap.turn % 360, (v) => `${v}°`, (turn) => set({ turn }), 15, "It turns with its region already. This turns it further."));
  if (uses.includes("closes")) custom.push(range("Closes in", { min: 1, max: 30 }, trap.closes, (v) => `${v} s`, (closes) => set({ closes }), 1, trap.walls === "one" ? "How long the wall takes to come across. It pushes everyone it reaches ahead of it." : "How long the walls take to meet. They push everyone they reach ahead of them."));
  else custom.push(range("Speed", { min: 0.5, max: 2 }, trap.speed, (v) => `${Math.round(v * 100)}%`, (speed) => set({ speed }), 0.1));
  const askSound = () => pickFile("audio", trap.soundFile, (soundFile) => set({ sound: "file", soundFile }));
  custom.push(row("Sound", choice([["own", "Its own"], ["file", "Choose a file…"], ["none", "None"]], trap.sound, "Sound", (sound) => { if (sound === "file" && !trap.soundFile) askSound(); else set({ sound }); })));
  if (trap.sound === "file") custom.push(row("Sound file", file("Choose…", trap.soundFile, "audio", (soundFile) => set({ soundFile }))));
  if (trap.sound !== "none") custom.push(range("Volume", { min: 0, max: 100 }, trap.volume, (v) => `${v}%`, (volume) => set({ volume }), 5));
  if (!onSheet && trap.sound !== "none" && keepsSounding(trap)) {
    custom.push(row("Heard", seg([["always", "All the time"], ["once", "Once"], ["for", "A while"]], trap.heard, (heard) => set({ heard }), "Heard"), "Only its sound stops. The trap keeps going."));
    if (trap.heard === "for") custom.push(range("Falls silent after", { min: 1, max: 60 }, trap.heardFor, (v) => `${v} s`, (heardFor) => set({ heardFor }), 1));
  }
  custom.push(row("Also play", choice([["", "No recipe"], ...(trap.recipe && !recipes.some(([id]) => id === trap.recipe) ? [[trap.recipe, "A recipe that is gone"]] : []), ...recipes], trap.recipe, "Also play", (recipe) => set({ recipe }))));
  custom.push(toggle("Shakes the screen", trap.shake, (shake) => set({ shake })));
  const keep = button("", "an-trap-act", () => saveMine(trap)); keep.setAttribute("data-do", "save"); keep.append(icon("fa-bookmark"), element("span", "", "Save as my trap")); custom.push(keep);
  return { trap: picks, goes, wall: walls && !onSheet ? wallPart(trap, set, walls) : [], sets: traps && !onSheet ? setsPart(trap, set, traps) : [], rolls: onSheet ? [] : rollsPart(trap, set, systemId), custom };
}

/** The save and damage it asks for, in the words of the game played. */
function rollsPart(trap, set, systemId) {
  const s = rollSystem(systemId), was = cleanRolls(trap.rolls), r = was?.system === rollKey(systemId) ? was : rollsStart(trap, systemId), put = (change) => set({ rolls: { ...r, ...change } }), out = [];
  const typed = (value, name, take) => { const e = element("input", "an-trap-typed"); e.value = value; e.setAttribute("aria-label", name); e.addEventListener("change", () => take(e.value)); return e; };
  out.push(row("Asks for", seg(asksOf(systemId), r.asks, (asks) => put({ asks }), "Asks for"), "A card in chat, with a button for each creature it catches. Nothing is rolled or applied by itself."));
  if (r.asks === "none") return out;
  const saves = !!s.kinds && r.asks !== "damage", hurts = !s.whole && r.asks !== "save", types = (name) => choice(s.types, r.type, name, (type) => put({ type }));
  if (saves) {
    out.push(row(s.save, choice(s.kinds, r.kind, s.save, (kind) => put({ kind }))));
    if (s.levels) out.push(row("Difficulty", seg(s.levels, r.dc, (dc) => put({ dc }), "Difficulty")));
    else { const e = typed(String(r.dc), s.dc.name, (v) => put({ dc: v.trim() === "" ? r.dc : Number(v) })); e.type = "number"; e.min = String(s.dc.least); e.max = String(s.dc.most); out.push(row(s.dc.name, e, "The card does not tell players what it is.")); }
  }
  if (s.whole) out.push(row("Damage", types("Damage type")), element("p", "an-trap-note", "The hazard rolls against everyone it caught, and its damage comes with the roll."));
  if (hurts) {
    const good = goodDice(r.dice), dice = typed(r.dice, "Damage dice", (v) => put({ dice: v.trim() })); if (!good) { dice.className += " an-trap-bad"; dice.setAttribute("aria-invalid", "true"); }
    if (s.types) { const both = element("div", "an-trap-hurt"); both.append(dice, types("Damage type")); out.push(row("Damage", both)); } else out.push(row("Damage", dice));
    if (!good) out.push(element("p", "an-trap-note an-trap-wrong", "Write dice such as 2d6 or 3d8+4."));
  }
  if (s.half && r.asks === "both") out.push(toggle(s.half, r.half, (half) => put({ half }), "Written on the damage. You choose how much each one takes."));
  out.push(row("Card shown to", seg([["all", "Everyone"], ["gm", "GM only"]], r.show, (show) => put({ show }), "Card shown to")));
  if (!s.kinds) out.push(element("p", "an-trap-note", "Animater has no save buttons for this system, so the card rolls the damage only."));
  return out;
}

/** The walls and doors it changes. `walls`: { find(id) { kind, broken, holed: breaks in a hole } or null when it is gone, picking, pick(), light(id or null),
 *  breaks whether things break in this scene, turnOn() }. */
function wallPart(trap, set, walls) {
  if (trap.when === "always") return [element("p", "an-trap-note", "A trap that is always on never goes off, so it changes no walls.")];
  const list = trap.changes, out = list.map((change, i) => {
    const wall = walls.find(change.wall), card = element("div", "an-trap-wall"), top = element("div", "an-trap-wall-top"), leave = button("", "an-trap-leave", () => { walls.light(null); set({ changes: list.filter((_, n) => n !== i) }); }), name = !wall ? "Deleted wall" : wall.kind === "door" ? "Door" : "Wall";
    card.setAttribute("data-wall", change.wall); card.addEventListener("pointerenter", () => walls.light(change.wall)); card.addEventListener("pointerleave", () => walls.light(null));
    leave.setAttribute("data-do", "leave"); leave.setAttribute("aria-label", `Leave ${name.toLowerCase()} ${i + 1} alone`); leave.append(icon("fa-xmark"));
    top.append(element("span", "an-trap-n", String(i + 1)), element("b", "", name), ...(wall?.broken ? [element("small", "", "Broken")] : []), tip(leave, "Leave it alone")); card.append(top);
    if (wall) { const can = doesOf(wall.kind), now = can.some(([id]) => id === change.does) ? change.does : can[0][0]; const put = (over) => set({ changes: list.map((c, n) => (n === i ? { ...c, ...over } : c)) });
      card.append(seg(can, now, (does) => { if (does !== now) put({ does, ...(does === "break" && wall.holed && change.hole === undefined ? { hole: "whole" } : {}) }); }, `What happens to ${name.toLowerCase()} ${i + 1}`));
      if (now === "break" && wall.holed) { const size = seg(HOLES, holeSize(change), (hole) => put({ hole }), `How much of ${name.toLowerCase()} ${i + 1} breaks`); size.className += " an-trap-hole"; card.append(size); } }
    return card;
  });
  if (list.length < MOST) { const pick = button("", walls.picking ? "an-trap-act an-rp-on" : "an-trap-act", () => walls.pick()); pick.setAttribute("data-do", "pick"); pick.append(icon("fa-crosshairs"), element("span", "", walls.picking ? "Click it on the map…" : list.length ? "Pick another" : "Pick a wall or door")); out.push(pick); }
  if (list.some((c) => c.does === "break")) {
    out.push(element("p", "an-trap-note", `${list.some((c) => c.does === "break" && holeSize(c) !== "whole" && walls.find(c.wall)?.holed) ? "A hole opens where you clicked. " : ""}What breaks stays broken after a reset, until you repair it.`));
    if (!walls.breaks) { const on = button("", "an-trap-act", () => walls.turnOn()); on.setAttribute("data-do", "breakable"); on.append(icon("fa-hammer"), element("span", "", "Turn on Breakable props")); out.push(element("p", "an-trap-note", "Nothing breaks in this scene yet: Breakable props is off."), on); }
  }
  return out;
}

/** The other traps it sets off. `traps`: { find(id) { name, look, always } or null when it is gone, picking, pick(), light(id or null) }. */
function setsPart(trap, set, traps) {
  if (trap.when === "always") return [element("p", "an-trap-note", "A trap that is always on never goes off, so it sets off no others.")];
  const out = trap.sets.map((id, i) => {
    const other = traps.find(id), name = other ? other.name : "Deleted trap", card = element("div", "an-trap-wall an-trap-other"), top = element("div", "an-trap-wall-top"), leave = button("", "an-trap-leave", () => { traps.light(null); set({ sets: trap.sets.filter((q) => q !== id) }); });
    card.setAttribute("data-sets", id); card.addEventListener("pointerenter", () => traps.light(id)); card.addEventListener("pointerleave", () => traps.light(null));
    leave.setAttribute("data-do", "unset"); leave.setAttribute("aria-label", `Leave ${name} alone`); leave.append(icon("fa-xmark"));
    top.append(element("span", "an-trap-n", letterOf(i)), element("b", "", name), ...(other ? [element("small", "", other.always ? "always on" : other.look)] : []), tip(leave, "Leave it alone")); card.append(top); return card;
  });
  if (out.length < MOST_SETS) { const pick = button("", traps.picking ? "an-trap-act an-rp-on" : "an-trap-act", () => traps.pick()); pick.setAttribute("data-do", "pickTrap"); pick.append(icon("fa-crosshairs"), element("span", "", traps.picking ? "Click it on the map…" : out.length ? "Pick another" : "Pick a trap")); out.push(pick); }
  if (trap.sets.length) out.push(element("p", "an-trap-note", "They go off right after it. For a chain, give each its own Waits first. Resetting this one leaves them as they are."));
  return out;
}

/** Set off, Reset and Disarm, and the one thing the GM should know. */
export function trapFoot({ trap, state, act }) {
  const box = element("div", "an-trap-foot"), always = trap.when === "always", off = state.is === "off";
  const add = (action, glyph, text, on, main = false) => { const b = button("", main ? "an-trap-act an-trap-go" : "an-trap-act", () => { if (on) act(action); }); b.disabled = !on; b.setAttribute("data-do", action); b.append(icon(glyph), element("span", "", text)); box.append(b); };
  add("setOff", "fa-bolt", "Set off", state.is === "armed" && !always, true); add("reset", "fa-rotate-left", "Reset", (state.is === "sprung" || state.is === "spent") && !always); add(off ? "arm" : "disarm", off ? "fa-lock-open" : "fa-lock", off ? "Arm" : "Disarm", true);
  return [box, element("p", "an-trap-note", `${trap.kind === "statue" && trap.figure !== false ? "Everyone sees the statue, but not that it is a trap." : "Players see nothing until it goes off."} Someone reading Foundry's own data could still find it.`)];
}
