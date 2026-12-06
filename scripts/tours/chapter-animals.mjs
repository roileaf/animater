// Chapter 29 of the welcome tour's The map, Animals and town life. A scene with Outdoor life on fills its open ground with
// rabbits, birds, deer and the rest, and its water with ducks and fish; the Animals panel sets how lively, counts and sizes
// each kind and puts animals down by hand; a GM's right-click on an animal gives it orders (the animal HUD); a region can
// keep animals of its own or keep others out; a door can send bats or rats through as it opens; and an underground scene
// has rats and bats. The show stages the field; the setup steps go through the panel, the HUD, the region panel, the
// scene's Life and tracks rows and the door; then every row of the Life tab.
//
// What the chapter writes stays on the practice scene: its floor, Outdoor life, Underground and animal flags (put back to
// the usual by every stage, the hand-placed animals cleared), a pond and a meadow (practice pieces made once by their
// keys), the room's walls (tour-kit practiceRoom), the door's burst for its option step (taken off again by every
// stage), and Brute grown huge for Huge creatures scare animals (put back by every stage). The Animals panel's saves
// write the scene on screen, so it is pressed only while that is the practice scene. Settings go through ctx.set. Sheets
// are closed unsaved. The Animals panel gets a closer with the runner before the press that opens it (its close ends a
// placing aim, which left armed would put animals on the GM's own scene), the animal HUD one before the right press that
// opens it, and the immersion demos (Animater's debug immersionDemo, on this screen only) are undone however a step ends.
//
// Bodies drawing flies, town life and the tavern's murmur are shown through the immersion demos, which draw whatever the
// switches say: so off, nothing is shown; on, the demo plays. They draw near the middle of the view, so they play with the
// settings window out of the way (onField) and the camera framed across the whole map; the flies and crows gather on
// Brute, marked Defeated for that step and back on his feet at the next stage.
//
// The room (for the vermin, the door and the tavern) is the practice room as a closed painted building with its roof
// (tour-kit practiceRoom), made only for the steps that ask for it and taken off the field again by every stage that
// does not (its walls, its floor and roof regions and its painted roof), so the field steps play on the open field.
// The vermin, which run along its walls inside, are shown with Aria stood in it and held (tour-kit insideView), so its
// roof fades; the door and the tavern are seen from outside, roofed.
import { ID } from "../core/model.mjs";
import { here, waitFor, point, tool, animaterControls, appOpen, closeApp, showTools, frame, spot, lookAt, gesture, onPractice, api, piece, inSheet, shut, revealTab, practiceRoom, practiceRoomBox, insideView, PRACTICE_ROOM, practiceToken, practiceCreature, restoreCreatures, cleanFloor, walkTo, releaseAll, offAndOn, panelOn, showMarking, showField, freshField, openSection, panelSwitch, closePanel, PANEL, CLEAR, sky } from "./tour-kit.mjs";
import { demoKit, clickIf, chooseIf, ensure, onField } from "./tour-demo.mjs";
import { optionFor } from "./tour-options.mjs";
import { fullQuality } from "./chapter-catalogs.mjs";
import { kindFlags } from "../ui/region-panel-model.mjs";
import { waterKindFlags } from "../engines/motion/region-steps.mjs";
import { animalPreset } from "../ui/animals-panel.mjs";
import { defeatedStatusId } from "../engines/playback/defeated-look.mjs";

// The chapter's turns, warnings and setting demos (tour-demo.mjs).
const kit = demoKit("Animals");
const { safe, offOn } = kit;

// Each claimed row's screen switch, where it has one of its own (Rats and bats on my screen...): turned on for its demo.
// Kept here, since importing settings-window.mjs would make an import cycle through the welcome tour; the test holds it
// against SETTINGS_TABS. Birds, rabbits and fish, Fireflies, Dawn chorus and Bodies draw flies are screen settings
// themselves; Huge creatures scare animals has no screen switch.
export const LOCAL = Object.freeze({ vermin: "verminLocal", verminSounds: "verminSoundsLocal", doorBurst: "doorBurstLocal", wildlifeSounds: "wildlifeSoundsLocal", townLife: "townLifeLocal", tavernMurmur: "tavernMurmurLocal" });

// ---- the practice pieces, in squares of the scene (spot). Aria (square 7, 6) and Brute (12, 6) are put on their squares
// by every stage, and everything here is two squares and more clear of them. The pond and the meadow lie east of the
// practice room, off the ground marks chapter's floors and deep pond (rows 0 to 3) and the fire chapter's field; the deer
// are put down on the open ground west of Aria, off the floors and the fire chapter's pond.
const SIZE = () => globalThis.canvas?.dimensions?.size ?? 100;
const POND = Object.freeze({ left: 25, top: 5, w: 5, h: 5 });
const MEADOW = Object.freeze({ left: 25, top: 11, w: 5, h: 6 });
// The meadow as it was made: two rabbits of its own, at the usual size and pace, heard, in by night, keeping none out.
const MEADOW_RABBITS = "2";
const ARIA = Object.freeze([7, 6]), BRUTE = Object.freeze([12, 6]);
// Where the deer are put down by hand (the panel's aim), where the HUD's deer stands and is sent, and the deer Brute
// walks past, his walk's end.
const PLACE = Object.freeze([[2, 4], [3, 5]]);
const HUD_DEER = Object.freeze([2, 2]), GO_TO = Object.freeze([2, 8]);
const SHY_DEER = Object.freeze([9, 9]), PAST = Object.freeze([12, 9]);
// A square with nothing on it (no region, no token): where the HUD's closer presses.
const AWAY = Object.freeze([1, 1]);
const FIELD_VIEW = Object.freeze([14, 9, 0.5]);
const POND_VIEW = Object.freeze([POND.left + (POND.w - 1) / 2, POND.top + (POND.h - 1) / 2, 0.8]);

// A rectangle of squares (col, row its top left; w by h), in scene pixels.
function area({ left, top, w, h }) {
  const a = spot(left, top), half = SIZE() / 2;
  return { type: "rectangle", x: a.x - half, y: a.y - half, width: w * SIZE(), height: h * SIZE() };
}
const middle = ({ left, top, w, h }) => spot(left + (w - 1) / 2, top + (h - 1) / 2);
// The point of the pond nearest `p` (the view's middle), half a square inside its edge; its middle when there is no `p`.
function pondNearest(p) {
  if (!Number.isFinite(p?.x) || !Number.isFinite(p?.y)) return middle(POND);
  const a = area(POND), m = SIZE() / 2;
  return { x: Math.min(a.x + a.width - m, Math.max(a.x + m, p.x)), y: Math.min(a.y + a.height - m, Math.max(a.y + m, p.y)) };
}
const first = (docs) => [].concat(docs ?? [])[0] ?? null;

// The pond and the meadow, each made once by its key (Back and Replay find them again).
async function field(ctx) {
  const pond = first(await safe("the pond", () => piece(ctx, "Region", "animal-pond", [{ name: "Practice duck pond", shapes: [area(POND)], flags: { [ID]: { ...kindFlags("water"), ...waterKindFlags({}, "still") } } }])));
  const meadow = first(await safe("the meadow", () => piece(ctx, "Region", "animal-meadow", [{ name: "Practice meadow", shapes: [area(MEADOW)], flags: { [ID]: { ...kindFlags("ground"), floor: "grass", regionAnimals: { rabbits: MEADOW_RABBITS } } } }])));
  return { pond, meadow };
}
// The meadow's own animals back as they were made (the region panel step saves them).
async function meadowBack(meadow) {
  const own = meadow?.flags?.[ID] ?? {}, change = {};
  if (own.regionAnimals?.rabbits !== MEADOW_RABBITS) change[`flags.${ID}.regionAnimals.rabbits`] = MEADOW_RABBITS;
  for (const key of ["regionAnimalSize", "regionAnimalPace"]) if ((own[key] ?? null) !== null) change[`flags.${ID}.${key}`] = null;
  if (own.animalSound === "off") change[`flags.${ID}.animalSound`] = "";
  if (own.animalHours === "all") change[`flags.${ID}.animalHours`] = "";
  if (own.keepOut?.deer === true) change[`flags.${ID}.keepOut.deer`] = false;
  if (Object.keys(change).length) await safe("the meadow put back", () => meadow.update(change));
}
// The room's door (made by practiceRoom, the original rather than a breach's split-off piece), if the scene has it.
const doorOf = (ctx) => [...(ctx.scene?.walls ?? [])].find((d) => d?.flags?.[ID]?.tourPiece === "door" && !d.flags[ID].breakWall?.breachOf) ?? null;
// The door shut and sending nothing (its option step sets bats going through it).
async function doorBack(door) {
  if (!door) return;
  const change = {};
  if (door.flags?.[ID]?.doorBurst) Object.assign(change, { [`flags.${ID}.doorBurst`]: "", [`flags.${ID}.doorBurstWhen`]: "once" });
  if ((door.ds ?? 0) !== 0) change.ds = 0;
  if (Object.keys(change).length) await safe("the door put back", () => door.update(change));
}
// The practice room taken off the field (a stage that does not ask for it, after a step that made it): its walls (every
// part practiceRoom tags, a breach's split-off piece too), its floor and roof regions, and its painted roof in the
// scene's roofs. Seen live: its shadow lay across the field for the rest of the chapter. Only the practice scene's own.
const ROOM_WALLS = new Set(["room", "room-n", "room-e", "room-s", "room-w", "door", "window"]);
const ROOM_REGIONS = new Set(["room-floor", "room-roof"]);
async function roomAway(ctx) {
  const scene = ctx.scene;
  const walls = [...(scene?.walls ?? [])].filter((d) => ROOM_WALLS.has(d?.flags?.[ID]?.tourPiece)).map((d) => d.id);
  const regions = [...(scene?.regions ?? [])].filter((d) => ROOM_REGIONS.has(d?.flags?.[ID]?.tourPiece)).map((d) => d.id);
  const roofs = scene?.flags?.[ID]?.roofs;
  if (walls.length) await safe("the room's walls taken away", () => scene.deleteEmbeddedDocuments("Wall", walls));
  if (regions.length) await safe("the room's regions taken away", () => scene.deleteEmbeddedDocuments("Region", regions));
  if (Array.isArray(roofs) && roofs.some((r) => r?.id === "tour-room")) await safe("the room's roof taken away", () => scene.update({ [`flags.${ID}.roofs`]: roofs.filter((r) => r?.id !== "tour-room") }));
}

// ---- the practice scene's own life: its floor, Outdoor life, Underground and animals, written where they differ (an
// unset amount or size reads as the usual, as the panel shows it)
const plain = (v) => (v === undefined || v === null || v === "" || v === false || (Array.isArray(v) && !v.length) ? null : JSON.stringify(v));
const SIZES = Object.freeze(["deerSize", "foxesSize", "animalScale", "birdHeight", "animalPace"]);
async function sceneLife(ctx, { underground }) {
  const own = ctx.scene?.flags?.[ID] ?? {};
  const want = { floor: "grass", outdoorLife: "on", underground, placedAnimals: [], ...animalPreset(""), ...Object.fromEntries(SIZES.map((k) => [k, null])) };
  const change = Object.fromEntries(Object.entries(want).filter(([k, v]) => plain(own[k]) !== plain(v)).map(([k, v]) => [`flags.${ID}.${k}`, v]));
  if (Object.keys(change).length) await safe("the scene's own life", () => ctx.scene.update(change));
}
// One animal put down by hand on the practice scene (its placed animals), as the panel's aim saves one.
async function putDown(ctx, id, kind, [col, row]) {
  if (!onPractice(ctx)) return;
  const p = spot(col, row);
  await safe(`a ${kind} put down`, () => ctx.scene.update({ [`flags.${ID}.placedAnimals`]: [{ id, kind, x: Math.round(p.x), y: Math.round(p.y) }] }));
}

// ---- Aria and Brute on their own squares, Brute his own size: only ctx.scene's tokens are ever moved
const aria = (ctx) => practiceToken(ctx, "Aria");
const brute = (ctx) => practiceToken(ctx, "Brute");
async function home(token, [col, row]) {
  if (!token) return;
  const p = spot(col, row), half = SIZE() / 2, want = { x: p.x - half, y: p.y - half, width: 1, height: 1 };
  if (Object.entries(want).some(([k, v]) => (token[k] ?? (k === "width" || k === "height" ? 1 : undefined)) !== v)) await safe(`${token.name} on their square`, () => token.update(want, { animate: false }));
}
const centre = (token) => (token ? { x: token.x + ((token.width ?? 1) * SIZE()) / 2, y: token.y + ((token.height ?? 1) * SIZE()) / 2 } : null);

// ---- Animater's debug api: it acts on the scene on screen, so only while that is the practice scene
function debug(ctx, what, fn) {
  if (!onPractice(ctx)) return undefined;
  try { return fn(api()?.debug ?? {}); } catch (error) { kit.quiet(what, error); return undefined; }
}
// An immersion demo on screen for `ms`, undone however the step ends. One demo at a time per play: a new one, or the
// next stage, undoes the one before (a cut step's late finally then finds it already gone and leaves the new one be).
const demos = new WeakMap(), demoTracked = new WeakSet();
function demoOff(ctx) {
  const undo = demos.get(ctx);
  demos.delete(ctx);
  if (undo) { try { undo(); } catch (error) { kit.quiet("an immersion demo undone", error); } }
}
async function immersion(hand, ctx, id, ms = 3500) {
  demoOff(ctx);
  if (!demoTracked.has(ctx)) { demoTracked.add(ctx); ctx.track?.({ close: () => demoOff(ctx) }); }
  const shown = debug(ctx, `the ${id} demo`, (d) => d.immersionDemo?.(id)) ?? {};
  const undo = typeof shown.undo === "function" ? shown.undo : null;
  if (undo) demos.set(ctx, undo);
  try { await hand.pause(ms); } finally { if (undo && demos.get(ctx) === undo) demoOff(ctx); }
}

// ---- the Animals panel (ui/animals-panel.mjs), opened from its button in the Animater controls. Its closer goes to the
// runner once per play, before the press: closing it ends a placing aim.
const PANEL_ID = "animater-animals", ANIMALS = `#${PANEL_ID}`;
const panelTracked = new WeakSet();
const shutAnimals = () => closeApp(PANEL_ID);
async function openAnimals(hand, ctx) {
  if (!onPractice(ctx)) return null;
  if (!panelTracked.has(ctx)) { panelTracked.add(ctx); ctx.track?.({ close: shutAnimals }); }
  if (here(ANIMALS)) return ANIMALS;
  await animaterControls(hand, "animaterAnimals");
  if (!onPractice(ctx) || !here(tool("animaterAnimals"))) return null;
  await hand.click(tool("animaterAnimals"));
  return (await appOpen(hand, ctx, PANEL_ID)) ? ANIMALS : null;
}
// A panel button pressed (its save writes the scene on screen: only the practice scene), with a moment to see it.
async function press(hand, ctx, sel, ms = 600) {
  if (!onPractice(ctx) || !(await clickIf(hand, `${ANIMALS} ${sel}`, 10))) return false;
  await hand.pause(ms);
  return true;
}
// A size slider moved and let go (it saves when let go).
async function slide(hand, ctx, key, value, ms = 700) {
  const sel = `${ANIMALS} input[data-size-key="${key}"]`;
  if (!onPractice(ctx) || !(await waitFor(hand, sel, 10))) return false;
  await hand.choose(sel, String(value));
  await hand.pause(ms);
  return true;
}

// ---- the animal HUD (ui/animal-hud.mjs): a GM's right press and release on an animal. Go asks for a spot, Follow and
// Circle for a token. Its closer goes to the runner once per play, before the first right press: on the practice scene
// a right press ends a pick it asks for, then a left press closes it (a scene change closes it by itself).
const HUD = "#animater-animal-hud";
const hudTracked = new WeakSet();
// A press of ours on the map (`fn`, which says whether the map saw it) that lands over a region may open that region's
// panel: one that came with it is closed, never one the GM already had open. A press cut short (Next, Back, Stop out of
// its pause) leaves its note (`strays`) for the closer and the next stage, which close what it opened.
const strays = new WeakSet();
function strayGone(ctx, pressed = true) {
  if (!strays.has(ctx)) return;
  strays.delete(ctx);
  if (pressed && here(PANEL)) closePanel();
}
async function ownPress(ctx, fn) {
  if (!here(PANEL)) strays.add(ctx);
  const pressed = await fn();
  strayGone(ctx, pressed);
  return pressed;
}
async function hudAway(ctx) {
  strayGone(ctx);
  if (!onPractice(ctx)) return;
  try {
    if (here(`${HUD} .an-ahud-pick`)) await ownPress(ctx, () => gesture(null, [spot(...AWAY)], { button: 2 }));
    if (here(HUD)) await ownPress(ctx, () => gesture(null, [spot(...AWAY)], { button: 0 }));
  } catch (error) { kit.quiet("the animal HUD put away", error); }
}
// The HUD opened by a right press on an animal near `p` (scene pixels): at it, then a third of a square each way. True
// once it came. A press that finds no animal goes on to the map, where over a region it may open that region's panel:
// put away again (ownPress).
// `want`: only the HUD of that kind counts (its name), another animal's (a wild rabbit wandering by) is put away again.
async function hudNear(hand, ctx, mine, p, { exact = false, want = null } = {}) {
  if (!p) return false;
  if (!hudTracked.has(ctx)) { hudTracked.add(ctx); ctx.track?.({ close: () => hudAway(ctx) }); }
  const d = SIZE() * 0.3;
  for (const [dx, dy] of exact ? [[0, 0]] : [[0, 0], [d, 0], [-d, 0], [0, d], [0, -d]]) {
    // Never on a token: a right press there is the token's own (Foundry's token HUD), not the animal's.
    if (onToken({ x: p.x + dx, y: p.y + dy })) continue;
    let came = false, went = false;
    await ownPress(ctx, async () => {
      if (!(await gesture(hand, [{ x: p.x + dx, y: p.y + dy }], { button: 2, onlyIf: () => onPractice(ctx) && mine() }))) return false;
      went = true;
      came = !!(await waitFor(hand, HUD, 10));
      // (A HUD that came took the press: the map never saw it.)
      return !came;
    });
    if (came && want && !want.test(here(`${HUD} .an-ahud-name b`)?.textContent ?? "")) { await hudAway(ctx); continue; }
    if (came) return true;
    if (!went) return false;
  }
  return false;
}
// One of the HUD's orders, then the click it asks for (a spot or a token), only on the practice scene while current.
async function order(hand, ctx, mine, action, at) {
  if (!(await clickIf(hand, `${HUD} [data-ahud="${action}"]`, 5))) return false;
  await hand.pause(500);
  if (at) await gesture(hand, [at], { onlyIf: () => onPractice(ctx) && mine() });
  await hand.pause(2500);
  return true;
}
// Whether a scene point is on a token (its box, a little margin): the engine leaves such a right press to Foundry.
const onToken = (p) => (globalThis.canvas?.tokens?.placeables ?? []).some((t) => t.visible !== false && p.x >= t.x - 4 && p.y >= t.y - 4 && p.x <= t.x + (t.w ?? SIZE()) + 4 && p.y <= t.y + (t.h ?? SIZE()) + 4);
// Round a token, off it, where an animal following it stands: the engine stops it about a square short of the token, on
// the side it came from (`from`), so that side first, a little either way and nearer and further; then the other sides.
function roundToken(c, from) {
  if (!c) return [];
  const toward = from ? Math.atan2(from.y - c.y, from.x - c.x) : Math.PI / 2, out = [];
  for (const turn of [0, 0.45, -0.45, 0.9, -0.9]) for (const r of [1, 1.3, 0.8, 1.6]) out.push({ x: c.x + Math.cos(toward + turn) * r * SIZE(), y: c.y + Math.sin(toward + turn) * r * SIZE() });
  for (const turn of [Math.PI / 2, -Math.PI / 2, Math.PI]) out.push({ x: c.x + Math.cos(toward + turn) * SIZE(), y: c.y + Math.sin(toward + turn) * SIZE() });
  return out.filter((p) => !onToken(p));
}
async function hudRound(hand, ctx, mine, c, from) {
  // The points are close enough together (the engine picks within 0.45 of a square) to press each once.
  for (const p of roundToken(c, from)) if (await hudNear(hand, ctx, mine, p, { exact: true, want: /deer/i })) return true;
  return false;
}

// ---- the sheets the chapter opens (closed unsaved; the next stage closes one a cut step left). Each goes to the runner
// once per play BEFORE its render: a Stop while it draws still closes it.
const opened = new WeakMap();
function keepSheet(ctx, doc) {
  const sheet = doc?.sheet;
  if (!sheet) return;
  if (!opened.has(ctx)) opened.set(ctx, new Set());
  const mine = opened.get(ctx);
  if (mine.has(sheet)) return;
  mine.add(sheet);
  ctx.track?.({ close: async () => { try { await sheet.close?.(); } catch { /* closed */ } } });
}
async function shutSheets(ctx) { for (const sheet of opened.get(ctx) ?? []) await shut(sheet); }
// A wall's configuration on the tab holding `field`, a look inside (`look(root)`), closed unsaved however it ends, while
// the run is current.
async function wallConfig(hand, ctx, wall, field, look) {
  if (!wall) return;
  keepSheet(ctx, wall);
  await inSheet(hand, ctx, wall, { mine: kit.mine(ctx) }, async (root) => {
    if (!(await waitFor(hand, `${root} ${field}`, 20))) return;
    await revealTab(hand, root, field);
    await look(root);
  });
}

// Every step starts a new turn: no region panel, Animals panel, animal HUD, sheet or immersion demo a cut step left (its
// finally runs late and no longer counts as current), then, on the practice scene: this screen at Balanced quality or
// better with its animals on, the scene grass with Outdoor life on (underground for the vermin), its animals at the usual
// and none put down by hand, the pond and meadow made or found and the meadow as made, the room when asked for, the door
// shut and sending nothing (and the room taken away when not asked for), nobody held, Aria and Brute on their squares and
// on their feet, the floor clean of earlier walks, a clear summer morning, the Animals button there and the camera on
// the field. The pieces, else null off the practice scene.
async function stage(ctx, { underground = false, room = false } = {}) {
  await freshField(kit, ctx);
  demoOff(ctx);
  await shutSheets(ctx);
  if (panelTracked.has(ctx)) await shutAnimals();
  if (hudTracked.has(ctx)) await hudAway(ctx);
  if (!onPractice(ctx)) return null;
  await fullQuality(ctx);
  await ensure(ctx, "wildlifeLocal");
  await sceneLife(ctx, { underground });
  const pieces = await field(ctx);
  await meadowBack(pieces.meadow);
  await tavernAway(ctx);
  const walls = room ? ((await safe("the room", () => practiceRoom(ctx))) ?? {}) : {};
  if (room) await doorBack(walls.door ?? doorOf(ctx));
  else await roomAway(ctx);
  releaseAll();
  await home(aria(ctx), ARIA);
  await home(brute(ctx), BRUTE);
  await safe("Brute on his feet", () => restoreCreatures(ctx));
  await cleanFloor(ctx);
  ctx.clock({ hour: 10, season: "summer", weather: CLEAR });
  await showTools(ctx, ["toolAnimals"]);
  await frame(ctx, ...FIELD_VIEW);
  return { ...pieces, walls };
}
// A show or setup step: staged (`more` for the stage), then `look(hand, ctx, pieces, mine)`. Off the practice scene the
// caption still gets its moment.
const step = (kind, say, look, more = {}) => ({ kind, say,
  show: async (hand, ctx) => {
    const pieces = await stage(ctx, more);
    if (!pieces) return hand.pause(2500);
    await look(hand, ctx, pieces, kit.mine(ctx));
  } });
// An option step on the Life tab: staged (above ground, or underground with the room for the rats, or with the room for
// the door), the screen switch on, then the demo on the field (the GM's windows out of the way, the settings kept). Off
// the practice scene the caption still gets its moment.
// The steps with the room frame it (their focus) beside the settings window.
const builder = (more) => optionFor({ tab: "life", locals: LOCAL, stage: (hand, ctx) => stage(ctx, more), focus: more.room ? () => practiceRoomBox() : null });
const above = builder({}), below = builder({ underground: true, room: true }), withRoom = builder({ room: true });
// `mark(hand, ctx, mine)`: where a GM marks it, when the caption names a window or the region panel, shown first. The
// demo then plays with every window out of the way (the settings window too, peeking for a press in it), the camera on
// `view` (the field unless said) across the whole map.
const opt = (make, row, demo, { view, mark = null, focus } = {}) => make(row, null, async (hand, ctx) => {
  if (!onPractice(ctx)) return hand.pause(2500);
  if (view) await frame(ctx, ...view);
  if (mark) await mark(hand, ctx, kit.mine(ctx));
  await onField(async () => {
    await frame(ctx, ...(view ?? FIELD_VIEW));
    await demo(hand, ctx, kit.mine(ctx));
  });
}, focus ? { focus } : {});
// ---- where a GM marks what an option step's caption names: the window or the panel opened on the practice piece, the
// hand pointing at the field (never clicking it), then closed unsaved.
// Scene configuration → Animater: underground (the stage made the practice scene underground for the vermin).
const UNDERGROUND = async (hand, ctx, mine) => {
  keepSheet(ctx, ctx.scene);
  await showField(hand, ctx, ctx.scene, { control: `input[name="flags.${ID}.underground"]`, mine });
};
// Wall configuration → Animater door, on the room's door (its Bursting through, once the step has set it).
const DOOR = async (hand, ctx, mine) => {
  const door = doorOf(ctx);
  keepSheet(ctx, door);
  await showField(hand, ctx, door, { tab: null, control: `select[name="flags.${ID}.doorBurst"]`, mine });
};
// The Animals panel opened, the hand on the row for `kind`, then closed however the step ends (while the run is current).
const animalRow = (kind) => async (hand, ctx, mine) => {
  try {
    if (!(await openAnimals(hand, ctx))) return;
    const row = `${ANIMALS} .animater-an-row[data-kind="${kind}"]`;
    if ((await waitFor(hand, row, 10)) && (await point(hand, row))) await hand.pause(900);
  } finally { if (mine()) await shutAnimals(); }
};
// Animals panel → Town: its first row.
const TOWN = animalRow("pigeons");
// "Each scene sets how many in its Animals panel": a wild kind's row.
const WILD = animalRow("foxes");
// The tavern: a room marked as one (Air → Tavern murmur), made for its step only (it would murmur through every other
// step), inside the practice room's walls. Every stage takes it away again.
const TAVERN = Object.freeze({ left: PRACTICE_ROOM.left, top: PRACTICE_ROOM.top, w: PRACTICE_ROOM.right - PRACTICE_ROOM.left, h: PRACTICE_ROOM.bottom - PRACTICE_ROOM.top });
const tavernOf = (ctx) => [...(ctx.scene?.regions ?? [])].filter((r) => r?.flags?.[ID]?.tourPiece === "animal-tavern");
async function tavernAway(ctx) {
  const ids = tavernOf(ctx).map((r) => r.id);
  if (ids.length) await safe("the tavern taken away", () => ctx.scene.deleteEmbeddedDocuments("Region", ids));
}
const TAVERN_MARK = async (hand, ctx, mine) => {
  const tavern = first(await safe("the tavern", () => piece(ctx, "Region", "animal-tavern", [{ name: "Practice tavern", shapes: [area(TAVERN)], flags: { [ID]: { ...kindFlags("indoors"), tavern: true } } }])));
  await showMarking(hand, ctx, tavern, { section: "air", control: 'button[role="switch"][aria-label="Tavern murmur"]', more: "air", at: middle(TAVERN), mine });
};
const ROOM_VIEW = Object.freeze([20, 6, 0.7]);
// The camera on the room in the open map left of where a sheet opening aside at the right edge sits (the region panel's
// dock is the same strip: lookAt `panel: true`), so the door the sheet is about stays in view.
const besideSheet = (ctx) => lookAt(ctx, spot(ROOM_VIEW[0], ROOM_VIEW[1]), { scale: ROOM_VIEW[2], ms: 400, panel: true });
// The rats and bats run along the room's walls inside it: Aria stood in it and held, so its roof fades (tour-kit
// insideView). The next stage lets go of her and puts her back.
const inRoom = (hand, ctx) => (onPractice(ctx) ? safe("Aria inside the room", () => insideView(ctx, practiceRoomBox(), { hand, ms: 600 })) : null);
// Brute marked Defeated (a body, as the engine finds one: carrion gathers on it), the camera on him so the demo's flies
// and crows, drawn near the middle of the view, gather on him. The next stage puts him back on his feet
// (restoreCreatures).
async function bodyOnField(hand, ctx) {
  if (!onPractice(ctx)) return;
  const actor = await safe("Brute's actor", () => practiceCreature(ctx, "Brute"));
  if (actor && !actor.statuses?.has?.(defeatedStatusId())) await safe("Brute defeated", () => actor.toggleStatusEffect?.(defeatedStatusId(), { active: true, overlay: true }));
  await frame(ctx, ...BRUTE, 0.8);
  await hand.pause(900);
}
// The door opened and shut again, as a creature would, with a moment to see what comes through.
async function swing(hand, ctx, door) {
  if (!door || !onPractice(ctx)) return hand.pause(1800);
  await safe("the door opened", () => door.update({ ds: 1 }));
  await hand.pause(2200);
  if (onPractice(ctx)) await safe("the door shut", () => door.update({ ds: 0 }));
  await hand.pause(600);
}
// Brute grown huge on his square, walked past the shy deer and back, then his own size on his square again however it
// ends, while the run is current.
async function giant(hand, ctx, mine, look) {
  const b = brute(ctx);
  if (!b) return hand.pause(2500);
  try {
    const p = spot(...BRUTE), size = SIZE();
    await safe("Brute grown huge", () => b.update({ width: 3, height: 3, x: p.x - 1.5 * size, y: p.y - 1.5 * size }, { animate: false }));
    await hand.pause(600);
    await look(b);
  } finally { if (mine()) await home(brute(ctx), BRUTE); }
}
// The clock moving `from` one hour `to` another over `ms`, on a clear summer day.
async function hours(hand, ctx, from, to, ms = 3000, steps = 6) {
  for (let i = 0; i <= steps; i++) {
    ctx.clock({ hour: from + ((to - from) * i) / steps, season: "summer", weather: CLEAR });
    if (i < steps) await hand.pause(ms / steps);
  }
}
const WARM_NIGHT = sky("clear", "Clear", { degrees: 22 });
// A demo that draws whatever the switch says (an immersion demo): off, nothing is shown; on, the demo plays.
const onlyOn = (hand, ctx, key, id) => offOn(hand, ctx, key, (on) => (on ? immersion(hand, ctx, id) : hand.pause(1800)));

// ---- the chapter
const SHOW = [
  step("show", "Rabbits, birds and deer come out on the field, and ducks on the pond.", (hand) => onField(() => hand.pause(3500))),
];

const SETUP = [
  step("setup", "The <b>Animals</b> panel: outdoor life on, a preset for how lively, and animals put down by hand.", async (hand, ctx, pieces, mine) => {
    try {
      if (!(await openAnimals(hand, ctx))) return;
      await press(hand, ctx, '[data-action="setLife"][data-value="on"]');
      await press(hand, ctx, '[data-action="presetAnimals"][data-value="many"]', 2000);
      await press(hand, ctx, '[data-action="presetAnimals"][data-value="few"]', 1200);
      const placing = '[data-action="placeAnimal"][data-kind="deer"]';
      if (await press(hand, ctx, placing, 400)) {
        // On a clear map: the panel steps aside while the deer go down (its aim stays armed), and comes back for the
        // press that stops placing.
        await onField(async () => {
          for (const square of PLACE) {
            await gesture(hand, [spot(...square)], { onlyIf: () => onPractice(ctx) && mine() });
            await hand.pause(700);
          }
        });
        // Pressed again, it stops placing.
        await press(hand, ctx, placing, 400);
      }
      await press(hand, ctx, '[data-action="removeAnimal"][data-kind="deer"]', 1200);
    } finally { if (mine()) await shutAnimals(); }
  }),
  step("setup", "Each kind counted and sized, all animals scaled for the map, birds' height and the pace of life.", async (hand, ctx, pieces, mine) => {
    try {
      if (!(await openAnimals(hand, ctx))) return;
      for (let i = 0; i < 2; i++) await press(hand, ctx, '.animater-an-row[data-kind="foxes"] .animater-an-step[aria-label="Foxes: One more"]', 500);
      for (const [key, value] of [["deerSize", 150], ["animalScale", 120], ["birdHeight", 200], ["animalPace", 150]]) await slide(hand, ctx, key, value);
      await press(hand, ctx, '[data-action="reshuffleAnimals"]', 1500);
      // Back to the usual: the count left to the map, every size at 100.
      await press(hand, ctx, '[data-action="setAnimal"][data-key="foxes"][data-value=""]', 400);
      for (const key of ["deerSize", "animalScale", "birdHeight", "animalPace"]) await slide(hand, ctx, key, 100, 400);
    } finally { if (mine()) await shutAnimals(); }
  }),
  step("setup", "Right-click an animal for its orders: go somewhere, follow or circle a creature, let it go.", async (hand, ctx, pieces, mine) => {
    await putDown(ctx, "tour-deer", "deer", HUD_DEER);
    await hand.pause(1200);
    try {
      await onField(async () => {
        if (!(await hudNear(hand, ctx, mine, spot(...HUD_DEER)))) return;
        if (!(await order(hand, ctx, mine, "go", spot(...GO_TO)))) return;
        if (!(await hudNear(hand, ctx, mine, spot(...GO_TO)))) return;
        const a = centre(aria(ctx));
        if (!(await order(hand, ctx, mine, "follow", a))) return;
        if (!(await hudRound(hand, ctx, mine, centre(aria(ctx)), spot(...GO_TO)))) return;
        if (!(await order(hand, ctx, mine, "release"))) return;
        if (await hudRound(hand, ctx, mine, centre(aria(ctx)), spot(...GO_TO))) await order(hand, ctx, mine, "remove");
      });
    } finally { if (mine()) await hudAway(ctx); }
  }),
  step("setup", "A region can hold animals of its own, size and pace them, keep them up at night, or keep others out.", async (hand, ctx, { meadow }, mine) => {
    if (!meadow) return;
    keepSheet(ctx, meadow);
    await panelOn(hand, ctx, meadow, { mine, at: middle(MEADOW) }, async () => {
      if (!(await openSection(hand, "animals"))) return;
      const sec = `${PANEL} [data-section="animals"]`, rabbits = `${PANEL} [data-animal="rabbits"]`;
      for (let i = 0; i < 3; i++) { if (await clickIf(hand, rabbits, 10)) await hand.pause(500); }
      // A right-click takes one away (the hand only clicks: the menu event goes to the card itself).
      if (await waitFor(hand, rabbits, 10)) {
        await point(hand, rabbits);
        const Menu = globalThis.MouseEvent ?? Event;
        here(rabbits)?.dispatchEvent?.(new Menu("contextmenu", { bubbles: true, cancelable: true, button: 2 }));
        await hand.pause(600);
      }
      for (const [label, value] of [["Their size", 1.4], ["Their pace", 150]]) {
        const sel = `${sec} input[aria-label="${label}"]`;
        if (await waitFor(hand, sel, 10)) { await hand.choose(sel, String(value)); await hand.pause(500); }
      }
      for (const label of ["Animal sounds", "Out in the dark too"]) for (let i = 0; i < 2; i++) { if (await panelSwitch(hand, label)) await hand.pause(400); }
      if (await clickIf(hand, `${PANEL} [data-more="keep"]`, 10)) {
        await hand.pause(400);
        for (let i = 0; i < 2; i++) { if (await clickIf(hand, `${PANEL} [data-keep-out="deer"]`, 10)) await hand.pause(500); }
      }
    });
  }),
  step("setup", "The scene's own <b>Life and tracks</b> rows: the panel, and quiet nights.", async (hand, ctx, pieces, mine) => {
    keepSheet(ctx, ctx.scene);
    await inSheet(hand, ctx, ctx.scene, { mine, tab: "animater" }, async (root) => {
      const open = `${root} [data-scene-row="animals"] [data-animater-open-animals]`, nights = `${root} [data-scene-row="nightSounds"] select`;
      // Pointed at, not pressed: the panel has its own steps.
      if (await waitFor(hand, open, 10)) { await point(hand, open); await hand.pause(900); }
      // In the form only (it is closed unsaved).
      if (await chooseIf(hand, nights, "off")) { await hand.pause(900); await chooseIf(hand, nights, ""); await hand.pause(500); }
    });
  }),
  step("setup", "A door can send bats or rats through when it opens, and animals can pass a wall others can't.", async (hand, ctx, { walls }) => {
    await besideSheet(ctx);
    // In the forms only (they are closed unsaved).
    await wallConfig(hand, ctx, walls.door, `select[name="flags.${ID}.doorBurst"]`, async (root) => {
      const sel = (key) => `${root} select[name="flags.${ID}.${key}"]`;
      if (await chooseIf(hand, sel("doorBurst"), "bats")) await hand.pause(700);
      if (await chooseIf(hand, sel("doorBurstWhen"), "always")) await hand.pause(700);
      if (here(sel("doorBurstSize"))) { await point(hand, sel("doorBurstSize")); await hand.pause(700); }
    });
    await wallConfig(hand, ctx, walls["room-n"], `input[name="flags.${ID}.wildlifePasses"]`, async (root) => {
      await hand.tick(`${root} input[name="flags.${ID}.wildlifePasses"]`);
      await hand.pause(900);
    });
  }, { room: true }),
];

// One step per claimed row of the Life tab, in the window's order.
const OPTIONS = [
  // Rats and bats now, whatever the scene says; off, they go; on, they come back along the room's walls.
  opt(below, "vermin", async (hand, ctx) => {
    await inRoom(hand, ctx);
    debug(ctx, "rats and bats", (d) => d.verminHere?.(10));
    await hand.pause(1500);
    await offAndOn(hand, ctx, "vermin");
  }, { view: ROOM_VIEW, mark: UNDERGROUND }),
  opt(below, "verminSounds", async (hand, ctx) => {
    await inRoom(hand, ctx);
    debug(ctx, "rats and bats", (d) => d.verminHere?.(10));
    await hand.pause(1500);
    await offAndOn(hand, ctx, "verminSounds");
  }, { view: ROOM_VIEW }),
  // Bats through the practice room's door as it opens: off, nothing comes; on, they burst through. Sent through it only
  // for this step: nothing again however it ends, while the run is current.
  opt(withRoom, "doorBurst", async (hand, ctx, mine) => {
    const door = doorOf(ctx);
    try {
      if (door) await safe("the door's bats", () => door.update({ [`flags.${ID}.doorBurst`]: "bats", [`flags.${ID}.doorBurstWhen`]: "always" }));
      // Where a door is set to it (the caption's Wall configuration → Animater door), now that it sends bats.
      await DOOR(hand, ctx, mine);
      await offOn(hand, ctx, "doorBurst", () => swing(hand, ctx, doorOf(ctx)));
    } finally { if (mine()) await doorBack(doorOf(ctx)); }
  }, { view: ROOM_VIEW }),
  opt(above, "wildlifeLocal", (hand, ctx) => offAndOn(hand, ctx, "wildlifeLocal"), { mark: WILD }),
  // Off, a hawk's cry is not heard; on, it is, and a duck on the pond. The camera on the pond and nothing selected, so the
  // GM hears from the middle of the view (a selected token would be the listener), and the duck where the pond is nearest
  // to it: within its reach (12 squares). The selection stays cleared after the step.
  opt(above, "wildlifeSounds", async (hand, ctx) => {
    releaseAll();
    await frame(ctx, ...POND_VIEW);
    await offOn(hand, ctx, "wildlifeSounds", async (on) => {
      debug(ctx, "a hawk", (d) => d.wildlife?.voice?.("hawkCry"));
      await hand.pause(1500);
      if (!on) return;
      if (onPractice(ctx)) releaseAll();
      debug(ctx, "a duck", (d) => d.wildlife?.voice?.("duckQuack", pondNearest(globalThis.canvas?.stage?.pivot)));
      await hand.pause(1500);
    });
  }),
  opt(above, "firefliesLocal", async (hand, ctx) => {
    ctx.clock({ hour: 21.5, season: "summer", weather: WARM_NIGHT });
    await hand.pause(1200);
    await offAndOn(hand, ctx, "firefliesLocal");
  }),
  opt(above, "dawnChorusLocal", async (hand, ctx) => {
    await hours(hand, ctx, 4.5, 7);
    await offAndOn(hand, ctx, "dawnChorusLocal");
  }),
  // A body on the field (Brute, Defeated) and the camera on it: off, he lies there with nothing round him; on, the demo
  // lays the arrows, the flies and the crows near the middle of the view, on him (the debug api has no flies without its
  // own body spot, and a real body draws them only after half a minute).
  opt(above, "carrionLocal", async (hand, ctx) => {
    await bodyOnField(hand, ctx);
    await onlyOn(hand, ctx, "carrionLocal", "aftermath");
  }),
  // Brute grown huge walks past a deer: on, it runs (a noise near him makes sure it does); off, it stays.
  opt(above, "giantsScare", async (hand, ctx, mine) => {
    await putDown(ctx, "tour-shy-deer", "deer", SHY_DEER);
    await hand.pause(1200);
    await giant(hand, ctx, mine, () => offOn(hand, ctx, "giantsScare", async (on) => {
      await walkTo(hand, ctx, "Brute", spot(...PAST), 1000);
      const at = centre(brute(ctx));
      if (on && at) debug(ctx, "a scare", (d) => d.wildlife?.noise?.(at.x, at.y, 300));
      await hand.pause(1500);
      await walkTo(hand, ctx, "Brute", spot(...BRUTE), 800);
    }));
  }, { focus: () => [spot(...SHY_DEER), spot(...PAST), spot(BRUTE[0] - 1, BRUTE[1] - 1), spot(BRUTE[0] + 1, BRUTE[1] + 1)] }),
  opt(above, "townLife", (hand, ctx) => onlyOn(hand, ctx, "townLife", "town"), { mark: TOWN }),
  // In the practice room, made a tavern for this step (TAVERN_MARK).
  opt(withRoom, "tavernMurmur", (hand, ctx) => onlyOn(hand, ctx, "tavernMurmur", "tavern"), { view: ROOM_VIEW, mark: TAVERN_MARK }),
];

export const ANIMALS_STEPS = Object.freeze([...SHOW, ...SETUP, ...OPTIONS].map((s) => Object.freeze(s)));
