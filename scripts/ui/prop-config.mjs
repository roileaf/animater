// Breakable props: the tile's material and contents fields, the scene's switch, chance and Repair button.
import { MATERIALS } from "../engines/props/prop-material.mjs";
import { CONTENTS, STYLE_CHOICES, propGuesses, burstOf } from "../engines/props/prop-traits.mjs";
import { defaultForceDC, ownForceDC, forceOpenWording } from "../engines/props/force-open.mjs";
import { LOCKS, LOCK_QUALITIES, lockQualityOf, ownLockDC, ownLockSuccesses, lockDCOf, lockSuccessesNeeded, pickLockWording } from "../engines/props/pick-lock.mjs";
import { wallMaterialOf, wallHurt, GLASS_PANES, WALL_MATERIALS } from "../engines/props/wall-break.mjs";
import { sceneRowHTML } from "./scene-tab.mjs";
import { DOOR_ATTACK_SYSTEMS, DOOR_STAT_KEYS, defaultDoorStats, ownDoorStat, doorStats, doorHp, defaultWallStats } from "../engines/props/door-attack.mjs";

const ID = "animater";
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
export const MATERIAL_LABELS = { wood: "Wood", glass: "Glass", clay: "Clay", metal: "Metal", stone: "Stone", plant: "Plant", none: "Won't break" };
export const CONTENT_LABELS = { none: "Nothing", water: "Water", wine: "Wine", oil: "Oil", grain: "Grain", goods: "Loose goods", books: "Books", potions: "Potions", lampoil: "Lamp oil", powder: "Black powder" };
export const STYLE_LABELS = { shatter: "Shatter", collapse: "Collapse", topple: "Topple", burn: "Burn away" };
const options = (list, value) => list.map(([v, l]) => `<option value="${v}"${v === value ? " selected" : ""}>${l}</option>`).join("");

// Groups marked data-show-for="powder" show only while Contents resolves to black powder (the GM's pick, else the
// guess in data-guess-contents); data-show-for="topple" only while Breaks as resolves to Topple (the pick, else
// data-guess-style). A hidden group's inputs are disabled so they do not submit. The tile config hook toggles them
// when Contents or Breaks as changes.
export function propTileFieldsHTML({ src, material = "", contents = "", style = "", light = "", tips = "", burst, rubble = "" } = {}) {
  const guesses = propGuesses(src), guess = guesses.material, mat = MATERIALS.includes(material) ? material : "", own = CONTENTS.includes(contents) ? contents : "", sty = STYLE_CHOICES.includes(style) ? style : "";
  const mats = [["", `Automatic (${guess === "none" ? "won't break" : guess})`], ...MATERIALS.map((m) => [m, MATERIAL_LABELS[m]])];
  // a tall name is only a statue that topples while it is stone, a plant name only burns away while it is a plant
  const resolved = mat || guesses.material;
  const auto = (guesses.style === "topple" && resolved !== "stone") || (guesses.style === "burn" && resolved !== "plant") ? "shatter" : guesses.style;
  const styles = [["", `Automatic (${STYLE_LABELS[auto].toLowerCase()})`], ...STYLE_CHOICES.map((c) => [c, STYLE_LABELS[c]])];
  const conts = [["", `Automatic (${CONTENT_LABELS[guesses.contents]})`], ...CONTENTS.map((c) => [c, CONTENT_LABELS[c]])];
  const lit = light === "yes" || light === "no" ? light : "";
  const lightOpts = [["", `Automatic (${guesses.light ? "yes" : "no"})`], ["yes", "Yes"], ["no", "No"]];
  const tip = tips === "yes" || tips === "no" ? tips : "";
  const tipOpts = [["", `Automatic (${guesses.tips ? "yes" : "no"})`], ["yes", "Yes"], ["no", "No"]];
  const powder = (own || guesses.contents) === "powder", topple = (sty || auto) === "topple";
  const rub = rubble === "yes" || rubble === "no" ? rubble : "";
  const rubbleOpts = [["", "Scene default"], ["yes", "Yes"], ["no", "No"]];
  return `<fieldset data-animater-prop data-src="${esc(src)}" data-guess-contents="${esc(guesses.contents)}" data-guess-style="${esc(guesses.style)}" data-guess-material="${esc(guesses.material)}"><legend>Breakable prop</legend>
    <div class="form-group"><label>Material</label><div class="form-fields"><select name="flags.${ID}.prop.material">${options(mats, mat)}</select></div><p class="hint">What the prop is made of decides what can break it. Automatic goes by the file name. Plants (webs, vines, bushes) only burn, and webs and vines can also be cut; a plant prop may be up to 6 squares long.</p></div>
    <div class="form-group"><label>Breaks as</label><div class="form-fields"><select name="flags.${ID}.prop.style">${options(styles, sty)}</select></div><p class="hint">How it comes apart. Automatic goes by the file name: furniture collapses, tall stone statues and pillars topple, plants burn away, everything else shatters. Topple needs force or a heavy slam. Burn away needs fire; a plant always burns away from fire, and a web or vine is cut apart by slashing.</p></div>
    <div class="form-group" data-show-for="topple"${topple ? "" : " hidden"}><label>Rubble is difficult terrain</label><div class="form-fields"><select name="flags.${ID}.prop.rubble"${topple ? "" : " disabled"}>${options(rubbleOpts, rub)}</select></div><p class="hint">Where it falls, the rubble costs double to walk through. Scene default follows the scene's setting.</p></div>
    <div class="form-group"><label>Contents</label><div class="form-fields"><select name="flags.${ID}.prop.contents">${options(conts, own)}</select></div><p class="hint">What spills when it breaks. Black powder explodes from fire, electricity or another blast; anything else spills it, and a later fire spell can still set it off.</p></div>
    <div class="form-group" data-show-for="powder"${powder ? "" : " hidden"}><label>Burst (squares)</label><div class="form-fields"><input type="number" name="flags.${ID}.prop.burst" min="1" max="4" step="1" value="${burstOf(burst)}"${powder ? "" : " disabled"}></div><p class="hint">How far the explosion reaches. Every prop, door and window inside it breaks, and the GM is told who stands in it.</p></div>
    <div class="form-group"><label>Light prop</label><div class="form-fields"><select name="flags.${ID}.prop.light">${options(lightOpts, lit)}</select></div><p class="hint">A lantern, brazier or candelabra puts out the lights on it when it breaks, and Repair lights them again. Automatic goes by the file name.</p></div>
    <div class="form-group"><label>Tips over instead of breaking</label><div class="form-fields"><select name="flags.${ID}.prop.tips">${options(tipOpts, tip)}</select></div><p class="hint">A brazier is knocked over by any shove: its fire goes out and hot coals scatter. Spells and blows still go by its material. Automatic goes by the file name.</p></div>
  </fieldset>`;
}

const DOOR_MATERIALS = ["wood", "reinforced", "metal", "stone"];
const STAT_LABELS = { ac: "AC", hardness: "Hardness", maxHp: "HP", bt: "Broken Threshold" };

// PF2e: the door's AC, Hardness, HP and Broken Threshold for Attack the door (door-attack.mjs), each blank = Automatic
// by material (Table 11-4); each field carries every material's automatic value in data-auto-*, so the wall config
// hook can follow the Material select. A hit door says how much HP it has left.
function doorStatFields({ own, mat, system, disabled }) {
  if (!DOOR_ATTACK_SYSTEMS.has(system)) return "";
  const auto = defaultDoorStats(mat), stats = doorStats(own, mat), hp = doorHp(own, stats);
  const fields = DOOR_STAT_KEYS.map((k) => {
    const data = DOOR_MATERIALS.map((m) => `data-auto-${m}="${defaultDoorStats(m)[k]}"`).join(" "), value = ownDoorStat(own, k) ?? "";
    return `<div class="form-group"><label>${STAT_LABELS[k]}</label><div class="form-fields"><input type="number" name="flags.${ID}.breakWall.${k}" min="${k === "ac" || k === "maxHp" ? 1 : 0}" max="999" step="1" value="${value}" placeholder="Automatic (${auto[k]})" ${data}${disabled ? " disabled" : ""}></div></div>`;
  }).join("");
  const left = hp < stats.maxHp ? ` This door has ${hp} of ${stats.maxHp} HP left; Repair restores it.` : "";
  return `${fields}<p class="hint">Attack the door: right-click the closed door and pick one of your token's Strikes in reach, or in range with line of sight. A hit takes the damage less Hardness off its HP; at the Broken Threshold it cracks, at 0 it breaks. Blank goes by material.${left}</p>`;
}

function forceOpenHint(system) {
  const w = forceOpenWording(system);
  if (!w) return "This game system has no Force open roll here: the GM smashes the door with Shift+right-click.";
  return `A player right-clicks the closed door to roll ${w.skill} for their token beside it; a GM does it for a selected token with Alt+right-click. A roll that meets the DC breaks the door open.`;
}

// The door's Force open DC; none where the system has no DC (Draw Steel goes by tier, other systems have no roll here).
function forceDCField({ own, mat, system, disabled }) {
  const w = forceOpenWording(system);
  if (!w) return "";
  if (!w.dc) return `<p class="hint">Draw Steel has no DC here: a Might test of tier 2 or 3 breaks a wooden door, only tier 3 a metal or stone one.</p>`;
  const auto = defaultForceDC(mat, system), value = ownForceDC(own) ?? "";
  const data = DOOR_MATERIALS.map((m) => `data-dc-${m}="${defaultForceDC(m, system)}"`).join(" ");
  return `<div class="form-group"><label>Force open ${w.dc}</label><div class="form-fields"><input type="number" name="flags.${ID}.breakWall.forceDC" min="1" max="60" step="1" value="${value}" placeholder="Automatic (${auto})" ${data}${disabled ? " disabled" : ""}></div><p class="hint">Blank goes by material. A roll from the sheet is checked against the closest door's ${w.dc}.</p></div>`;
}

// Whether a spell's area breaks this door, window or wall (wall-break spellsBreak). No bars the fireball and nothing
// else: hands, weapons, shoves, a Force Open roll and a powder keg still break it, which is the whole point of the
// field — a door that only yields to someone standing at it. It sits outside the door and window groups and belongs to
// all three kinds at once, so there is one field of this name on the form and no two-into-one merge to do on save.
function spellsField({ own = {} } = {}) {
  const no = own.spells === false || own.spells === "no";
  return `<div class="form-group"><label>Spells break it</label><div class="form-fields"><select name="flags.${ID}.breakWall.spells">${options([["yes", "Yes"], ["no", "No"]], no ? "no" : "yes")}</select></div><p class="hint">No keeps a spell's area from breaking this door, window or wall: a fireball over it leaves it standing. Everything done by hand still breaks it — a shove, a weapon, a strike through it, a Force Open roll, a powder keg beside it.</p></div>`;
}

// This one wall put back, without touching the rest of the scene. Only on a wall with something to put back: a
// button that does nothing is worse than no button, and on an intact door there is nothing to do.
function wallRepairField({ own = {} } = {}) {
  if (!wallHurt(own)) return "";
  const line = own.broken ? "This one is broken."
    : typeof own.breachOf === "string" && own.breachOf ? "This is one of the two pieces a breach left."
      : "This one has taken damage and is still standing.";
  return `<div class="form-group"><label>Repair</label><div class="form-fields"><button type="button" data-action="animater-repair-wall"><i class="fa-solid fa-hammer"></i> Put this one back</button></div><p class="hint">${line} Puts this door, window or wall back as it was — whole, closed, its HP restored, and a breach closed up with the piece it was split into — and leaves everything else on the scene exactly where it is.</p></div>`;
}

// Break this door now (GM only): no roll and no attack, down the same path as the GM's Shift+right-click smash, so the
// wreck, the sound and the wall's new state are a won roll's. Only where pressing it can do something: a door the scene
// lets break, that is not set to Never and is not broken already.
function doorBreakNowField({ own = {}, sceneOn = false, isGM = false, disabled = false } = {}) {
  if (!isGM || !sceneOn || own.door === "never" || own.broken) return "";
  return `<div class="form-group"><label>Break</label><div class="form-fields"><button type="button" data-action="animater-break-door"${disabled ? " disabled" : ""}><i class="fa-solid fa-burst"></i> Break door</button></div><p class="hint">Breaks this door now, with no roll, exactly as a roll that broke it would. Repair puts it back.</p></div>`;
}

// The lock on a door or a window: its quality, and the GM's own DC over the top of it. Both live in the same place
// for either kind, because a wall is one or the other and never both. Drawn once, outside the door and window groups:
// Foundry submits a hidden group's disabled inputs too, and two inputs of one name save as a list that reads as
// Automatic (issue #31).
function lockFields({ own, system, disabled, kind }) {
  const w = pickLockWording(system);
  if (!w) return "";
  const quality = lockQualityOf(own), needed = lockSuccessesNeeded(own, system);
  const ways = needed > 1 ? ` It takes ${needed} successes.` : "";
  const list = LOCK_QUALITIES.map((q) => [q, `${LOCKS[q].label}${w.dc ? ` (${w.dc} ${lockDCOf({ lock: q }, system)})` : ""}`]);
  // How many ways in it takes, over the top of the quality's own number: a stubborn lock on a vault door, a tired one
  // on a cellar hatch. Blank goes by the quality, which outside PF2e and SF2e is one success.
  const autoWays = lockSuccessesNeeded({ lock: quality }, system);
  const waysField = `<div class="form-group"><label>Successes to pick</label><div class="form-fields"><input type="number" name="flags.${ID}.breakWall.lockSuccesses" min="1" max="20" step="1" value="${ownLockSuccesses(own) ?? ""}" placeholder="Automatic (${autoWays})"${disabled ? " disabled" : ""}></div><p class="hint">How many successful checks open it. Blank goes by the lock's quality.</p></div>`;
  const dcField = w.dc
    ? `<div class="form-group"><label>Lock ${w.dc}</label><div class="form-fields"><input type="number" name="flags.${ID}.breakWall.lockDC" min="1" max="60" step="1" value="${ownLockDC(own) ?? ""}" placeholder="Automatic (${lockDCOf({ lock: quality }, system)})"${disabled ? " disabled" : ""}></div><p class="hint">Blank goes by the lock's quality.</p></div>`
    : `<p class="hint">Draw Steel has no DC here: an Agility test of tier 2 opens most locks, tier 3 a good or superior one.</p>`;
  return `<div class="form-group"><label>Lock</label><div class="form-fields"><select name="flags.${ID}.breakWall.lock"${disabled ? " disabled" : ""}>${options(list, quality)}</select></div><p class="hint">What is picked when this ${kind} is locked: a player right-clicks it with their token beside it and rolls ${w.skill}.${ways} A critical success is worth two, a critical failure breaks the picks, and what has been got so far is never lost.</p></div>
      ${dcField}
      ${waysField}`;
}

// A fire light's own "Fills the room with smoke" (flags.animater.smokeSource), for the light configuration's Animater
// tab. It lives here beside the scene's own switch, not inline in main.mjs, so the two halves of one GM-facing
// decision are written and read in one place — and so the flag name is checkable without reading main.mjs's text.
// NOTE the three names that are deliberately NOT each other: the scene's switch is smokeFills, a light's own is
// smokeSource, and the old settings pair "Smoke in the air" keeps roomSmoke. None of them is a spelling of another.
export const SMOKE_LIGHT_FLAG = "smokeSource";
export function smokeLightFieldHTML({ on = false } = {}) {
  const tip = "With the scene's Fires fill rooms with smoke on, this light's fire fills the room it stands in: thick smoke blocks sight, thin smoke conceals. Off for a hearth or a brazier, so a lit fireplace does not fog the inn; tick it for a fire that really is smoking the place out.";
  return `<div class="form-group"><label data-tooltip="${esc(tip)}">Fills the room with smoke</label><div class="form-fields"><input type="checkbox" name="flags.${ID}.${SMOKE_LIGHT_FLAG}"${on === true ? " checked" : ""}></div></div>`;
}

// The scene's Breakable props block for the Animater tab: the master switch, the rows under it (ui/scene-tab.mjs
// nests and hides them), Cold freezes water (its own switch: it works without Breakable props), and the GM's actions.
// Each row has a one-line hint and the whole explanation behind its (i).
export function propSceneFieldsHTML({ on = false, chance = 25, breakWalls, rubble = false, fireSpreads = false, burnRounds = null, smokeFills = false, askSuccess = false, wearDoors = false, wearSystem = false, coldFreezes = false } = {}) {
  // Empty until the GM sets one: a blank is "as long as a fire usually burns", never a number the form made up.
  const burn = Math.floor(Number(burnRounds)), burnValue = burnRounds !== null && burnRounds !== "" && Number.isFinite(burn) && burn > 0 ? burn : "";
  const n = Number(chance), pct = Number.isFinite(n) && n >= 0 && n <= 100 ? n : 25;
  const check = (name, checked) => `<input type="checkbox" name="flags.${ID}.${name}"${checked ? " checked" : ""}>`;
  const rows = [
    sceneRowHTML({ key: "breakableProps", label: "Breakable props", control: check("breakableProps", on === true),
      hint: "Barrels, crates and pots break from spells, shoves and missed swings.",
      tip: "Prop tiles (barrels, crates, pots) break from spells, shoves and missed swings and leave wreckage. Everything under it needs it on." }),
    sceneRowHTML({ key: "propMissChance", label: "Chance a miss breaks a prop or window", control: `<input type="number" min="0" max="100" step="1" name="flags.${ID}.propMissChance" value="${pct}"><span>%</span>`,
      hint: "A missed ranged attack can break what it passes.",
      tip: "The chance that a missed ranged attack breaks a prop or a window it passes. A strike made through a window, hit or miss, always breaks it." }),
    sceneRowHTML({ key: "rubbleDifficult", label: "Rubble is difficult terrain", control: check("rubbleDifficult", rubble === true),
      hint: "Toppled statues and pillars leave rubble. Each tile can override this.",
      tip: "A statue or pillar that topples leaves rubble that costs double to walk through. Each tile can override this. Read when it topples: changing it later does not change rubble already there." }),
    sceneRowHTML({ key: "breakWalls", label: "Doors and windows break", control: check("breakWalls", breakWalls !== false),
      hint: "Smashed by hits, Force Open and shoves; marked walls can be breached.",
      tip: "Doors (and windows the GM marks breakable) can be smashed open by hits, Force Open and heavy shoves, and walls the GM marks breakable can be breached by powder kegs, some spells and huge creatures slammed into them." }),
    wearSystem ? sceneRowHTML({ key: "wearDoors", label: "Spells wear doors down", control: check("wearDoors", wearDoors === true),
      hint: "A spell takes Hardness and HP off a door instead of blowing it open.",
      tip: "A spell's area stops blowing a door open on the strength of its damage type alone. Instead it waits for the damage to be rolled, takes the door's Hardness off that, and the rest off its HP (Wall Configuration → Breakable): at the Broken Threshold it cracks, and only at 0 does it break. Breakable plain walls go the same way; windows still shatter, and so does everything else a spell breaks. A spell nobody ever rolls damage for now leaves a door standing. Off by default, because it changes what a fireball already does to a door." }) : "",
    sceneRowHTML({ key: "askSuccess", label: "Ask me what a success does", control: check("askSuccess", askSuccess === true),
      hint: "A won Force Open or lockpicking roll waits for your call.",
      tip: "A won Force Open or lockpicking roll waits for you before anything moves, so you can say what happens first and let the door go when you are ready. You can break it open, let it hold while you take HP off it, or rule that it does not open at all; a critical Force Open can also push it open without wrecking it. Off by default: with it off a success does what the rules say at once, as it always has." }),
    sceneRowHTML({ key: "fireSpreads", label: "Fire spreads", control: check("fireSpreads", fireSpreads === true),
      hint: "A burning prop sets fire to what is next to it, round by round.",
      tip: "A burning prop sets fire to what is next to it, round by round, and a fire spell lights the grass it lands on." }),
    sceneRowHTML({ key: "fireBurnRounds", label: "Fires burn for", control: `<input type="number" min="0" max="600" step="1" placeholder="3" name="flags.${ID}.fireBurnRounds" value="${burnValue}"><span>rounds</span>`,
      hint: "Empty: a prop burns 3 rounds and grass 2. 10 rounds is a minute.",
      tip: "How many rounds a fire goes on burning, and making smoke, before it chars what it is burning. A round is six seconds out of combat, so 10 is a minute and 600, the most, an hour. Left empty, a prop burns 3 rounds and grass 2, as always. A longer fire burns where it is: it spreads no further than a usual one, and open doors and windows let its smoke out but do not put it out." }),
    sceneRowHTML({ key: "smokeFills", label: "Fires fill rooms with smoke", control: check("smokeFills", smokeFills === true),
      hint: "Indoors only; the smoke drains out of open doors and windows.",
      tip: "A fire indoors fills its room with smoke, round by round, and the smoke drains out of open doors and windows. Thick smoke blocks sight; thin smoke conceals a creature standing in it (with PF2e Visioner). Only rooms: a fire out of doors fills nothing. Off by default, because it suits a closed inn or a mine far better than an open market." }),
    sceneRowHTML({ key: "coldFreezes", label: "Cold freezes water", control: check("coldFreezes", coldFreezes === true),
      hint: "A cold spell lays thin ice on the still ponds and lakes it covers.",
      tip: "A cold spell's area freezes the part of a still pond or lake it covers: a sheet of thin ice in the shape of the spell, which holds a Medium creature and breaks under a heavier one, while the rest stays open water. Not a river, a waterfall or the sea. Fire melts its own shape out of it and Repair takes the ice away again. Works without Breakable props. Cold already mends the holes in a region you set to Thin ice yourself, with this off. Off by default, because a pond that freezes changes where creatures can walk." }),
    `<div class="form-group animater-scene-actions" data-scene-row="propActions"><label>On this scene</label><div class="form-fields">`
      + `<button type="button" data-action="animater-repair-props" data-tooltip="Puts back every broken prop, door, window, breached wall and decoration on this scene."><i class="fa-solid fa-hammer"></i> Repair broken props</button>`
      + `<button type="button" data-action="animater-breakable-all" data-tooltip="Every door and window on this scene at once. Ones already broken are left alone."><i class="fa-solid fa-door-open"></i> Make all doors and windows breakable</button>`
      + `<button type="button" data-action="animater-breakable-none"><i class="fa-solid fa-ban"></i> Make none breakable</button></div></div>`,
  ];
  return rows.filter(Boolean).join("\n    ");
}

const WALL_LABELS = { wood: "Wood (palisade, plank wall)", brick: "Brick", stone: "Stone (masonry)", metal: "Metal (iron plate)" };
const WALL_BREAKS = { wood: "Breached by fire or force spells, a powder keg, or a Huge or bigger creature slammed into it.", brick: "Breached by force spells, a powder keg, or a Gargantuan creature slammed into it.",
  stone: "Breached by a powder keg, or a Gargantuan creature slammed into it.", metal: "Breached only by a powder keg." };
const wallStatsLine = (m) => { const s = defaultWallStats(m); return `Hardness ${s.hardness}, HP ${s.maxHp}, Broken Threshold ${s.bt}.`; };
// A plain wall's Breakable wall (No by default) and its structure; what breaches it, and in PF2e its Table 11-4 Hardness,
// HP and Broken Threshold (recorded for later: a wall has no Attack yet). The hint lines follow the Material select
// (data-breaks-* and data-stats-* carry every material's).
function wallGroupHTML({ own, sceneOn, system, show }) {
  const mat = wallMaterialOf(own.wallMaterial, "wall"), on = own.wall === true || own.wall === "yes";
  const data = (key, f) => WALL_MATERIALS.map((m) => `data-${key}-${m}="${esc(f(m))}"`).join(" ");
  const stats = DOOR_ATTACK_SYSTEMS.has(system) ? `<p class="hint" data-wall-stats ${data("stats", wallStatsLine)}>${wallStatsLine(mat)}</p>` : "";
  return `<div data-group="wall"${show ? "" : " hidden"}>
      <div class="form-group"><label>Breakable wall</label><div class="form-fields"><select name="flags.${ID}.breakWall.wall"${show ? "" : " disabled"}>${options([["no", "No"], ["yes", "Yes"]], on ? "yes" : "no")}</select></div><p class="hint">${sceneOn ? "This scene has Breakable props on." : "Needs Breakable props on in the scene."} Yes lets this wall be breached: a gap a square wide (a powder keg's two) opens where it is hit, with debris, and the rest of the wall stands. A breached wall does not breach again until Repair closes it. The GM can also breach it with Breach wall in the Animater controls.</p></div>
      <div class="form-group"><label>Material</label><div class="form-fields"><select name="flags.${ID}.breakWall.wallMaterial"${show ? "" : " disabled"}>${options(WALL_MATERIALS.map((m) => [m, WALL_LABELS[m]]), mat)}</select></div><p class="hint" data-wall-breaks ${data("breaks", (m) => WALL_BREAKS[m])}>${WALL_BREAKS[mat]}</p>${stats}</div>
    </div>`;
}

// The Breakable fieldset in a wall's configuration: the door group for doors, the window group (Window box and Material)
// for a wall with no door. Only the group matching Door Type shows and the hidden group's inputs are disabled, but
// Foundry submits disabled inputs too: so the window group's Material is its own field (breakWall.windowMaterial) and
// the wall hooks merge the two into one material by the Door Type saved (wall-break wallBreakFormMerge). system: game.system.id, for the door's Force open DC (blank = Automatic, by material; the
// field carries each material's automatic DC in data-dc-*, so the wall config hook can follow the Material select).
// windowWall: the wall is a window here (wall-break-bulk isWindowWall), so its wall group stays hidden: the wall group is
// for plain walls (door type None). Its fields are their own (breakWall.wall, breakWall.wallMaterial), so no merge.
export function wallBreakFieldsHTML({ door, own = {}, sceneOn = false, system, windowKind, windowWall = false, isGM = false } = {}) {
  const isDoor = door === 1 || door === 2, off = (hidden) => (hidden ? " disabled" : ""), isWall = !isDoor && !windowWall;
  const mat = wallMaterialOf(own.material, "door");
  const pane = wallMaterialOf(["glass", "none"].includes(own.windowMaterial) ? own.windowMaterial : own.material, "window");
  const doors = [["", "Automatic (on when the scene has Breakable props)"], ["never", "Never"]];
  const mats = [["wood", "Wood"], ["reinforced", "Reinforced wood"], ["metal", "Metal"], ["stone", "Stone"]];
  const panes = [["glass", "Glass"], ["none", "Won't break"]];
  return `<fieldset data-animater-break-wall><legend>Breakable</legend>
    <div data-group="door"${isDoor ? "" : " hidden"}>
      <div class="form-group"><label>Breakable door</label><div class="form-fields"><select name="flags.${ID}.breakWall.door"${off(!isDoor)}>${options(doors, own.door === "never" ? "never" : "")}</select></div><p class="hint">${sceneOn ? "This scene has Breakable props on." : "Needs Breakable props on in the scene."} Never keeps this door whole.</p></div>
      <div class="form-group"><label>Material</label><div class="form-fields"><select name="flags.${ID}.breakWall.material"${off(!isDoor)}>${options(mats, mat)}</select></div><p class="hint">Wood gives way to blows, fire and hard shoves (reinforced wood only to a Huge shove); metal and stone only to force or a heavy slam.</p></div>
      <div class="form-group"><label>Can be forced open</label><div class="form-fields"><input type="checkbox" name="flags.${ID}.breakWall.forceOpen"${own.forceOpen === false ? "" : " checked"}${off(!isDoor)}></div><p class="hint">${forceOpenHint(system)}</p></div>
      ${forceDCField({ own, mat, system, disabled: !isDoor })}
      ${doorStatFields({ own, mat, system, disabled: !isDoor })}
      ${doorBreakNowField({ own, sceneOn, isGM, disabled: !isDoor })}
    </div>
    <div data-group="window"${isDoor ? " hidden" : ""}>
      <div class="form-group"><label>Window</label><div class="form-fields"><select name="flags.${ID}.breakWall.window"${off(isDoor)}>${options([["", `Automatic (${GLASS_PANES.includes(windowKind) ? "yes: a glass window" : "no"})`], ["yes", "Yes"], ["no", "No"]], own.window === true ? "yes" : own.window === false ? "no" : ["yes", "no"].includes(own.window) ? own.window : "")}</select></div><p class="hint">${sceneOn ? "This scene has Breakable props on." : "Needs Breakable props on in the scene."} Whether this wall is a window that can break. Automatic: yes when its Animater window (below) is glass, leaded, mosaic, rose or frosted. When it breaks it opens: a glass window becomes an open one, shutters stand open. Repair puts it back.</p></div>
      <div class="form-group"><label>Material</label><div class="form-fields"><select name="flags.${ID}.breakWall.windowMaterial"${off(isDoor)}>${options(panes, pane)}</select></div><p class="hint">Glass breaks to most blows, cold, fire and any shove, and a strike made through it, hit or miss, always shatters it. Won't break keeps it whole. A broken window lets sight, light and sound through but still blocks movement.</p></div>
    </div>
    ${lockFields({ own, system, disabled: false, kind: isDoor ? "door" : "window" })}
    ${wallGroupHTML({ own, sceneOn, system, show: isWall })}
    ${spellsField({ own })}
    ${wallRepairField({ own })}
  </fieldset>`;
}
