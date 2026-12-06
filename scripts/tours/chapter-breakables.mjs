// Chapter 26 of the welcome tour's The map, Breakable props, doors and walls. A scene with Breakable props on lets prop
// tiles (barrels, bottles, crates, braziers, statues) break, doors and glass windows smash, and walls marked breakable
// be breached (engines/props/*). The show breaks a barrel, a door and a statue in the practice room; the setup steps go
// through the scene's Breaking switches, a prop tile's fields, a door's, the PF2e door stats, a window's and a plain
// wall's, then what breaks them in play, the Tile HUD's hammer, the GM's Shift+right-click on a door, Breach wall, and
// the four ways things are put back.
//
// What the chapter writes stays on the practice scene: its Breakable props, Doors and windows break and miss chance
// flags, the room's walls and the five props (practice pieces made once by their key), and what breaking and repairing
// them writes. The two buttons it needs are shown through ctx.set (the layer gives the GM's choice back). Every break,
// press on the map, HUD and tool runs only while this screen shows the practice scene. Sheets are closed unsaved; the
// Breach wall aim, the Tidy up palette and the Repair confirm get a closer with the runner before the press that opens
// them (left armed after a Stop, the aim would eat the GM's next click), the dialogs themselves when they come, and each
// is put away in the step's finally while the run is current. Never made: a Force open, Pick a lock or Attack the door
// roll (a player's right-click; its chat message would outlive the tour). The door's right press always carries Shift.
// Never pressed: Make all doors and windows breakable, Make none breakable (they write every wall of the scene).
//
// The room is a closed painted building with its roof (tour-kit practiceRoom): walls of timber, a painted door and glass
// window, its roof over it. Every prop stands inside, so a step first shows the roofed building as it stands, then
// stands Aria inside and takes hold of her (tour-kit insideView): the roof fades as it does in play for the creature you
// hold, and the door, the window, the walls and the props are seen. Every stage lets go and puts Aria and Brute back on
// their squares. A sheet a step opens sits aside at the right edge, the room framed in the map left of it.
import { ID } from "../core/model.mjs";
import { here, waitFor, point, tool, animaterControls, showTools, frame, spot, lookAt, gesture, cancelAim, onPractice, live, api, dialogOpen, inSheet, shut, revealTab, practiceRoom, practiceRoomBox, practiceProp, insideView, releaseAll, resetPracticeTokens, cleanFloor, walkTo, PRACTICE_ROOM } from "./tour-kit.mjs";
import { demoKit, clickIf, chooseIf, onField } from "./tour-demo.mjs";
import { DOOR_ATTACK_SYSTEMS } from "../engines/props/door-attack.mjs";
import { LOCK_QUALITIES } from "../engines/props/pick-lock.mjs";
import { wallHurt } from "../engines/props/wall-break.mjs";

// The chapter's turns and warnings (tour-demo.mjs).
const kit = demoKit("Breakables");
const { safe } = kit;

// ---- the practice room (tour-kit practiceRoom) and its props, placed as squares inside it
const { left: L, top: T } = PRACTICE_ROOM;
const PROPS = Object.freeze([
  ["barrel", [L + 2, T + 2], { material: "wood" }, [1, 1], "icons/svg/barrel.svg"],
  ["bottle", [L + 4, T + 2], { material: "glass", contents: "wine" }, [1, 1], "icons/svg/tankard.svg"],
  ["crate", [L + 6, T + 2], { material: "wood", style: "collapse", contents: "grain" }, [1, 1], "icons/svg/chest.svg"],
  ["brazier", [L + 2, T + 4], { material: "metal", tips: "yes" }, [1, 1], "icons/svg/fire.svg"],
  ["statue", [L + 6, T + 4], { material: "stone", style: "topple" }, [1, 2], "icons/svg/statue.svg"],
]);
// The room's walls and props: { walls: { key: wall }, props: { key: tile } }.
async function field(ctx) {
  const walls = (await safe("the room", () => practiceRoom(ctx))) ?? {};
  const props = {};
  for (const [key, square, prop, size, src] of PROPS) props[key] = (await safe(`the ${key}`, () => practiceProp(ctx, key, square, prop, size, { src }))) ?? null;
  return { walls, props };
}
const tileBroken = (tile) => !!tile?.flags?.[ID]?.prop?.broken;
const wallBroken = (wall) => !!wall?.flags?.[ID]?.breakWall?.broken;
// Anything to put back: a broken prop, or a room wall broken, hit or breached (a breach's split-off piece included).
const ROOM_KEYS = new Set(["room-n", "room-e", "room-s", "room-w", "door", "window"]);
const hurt = (ctx, { props }) => Object.values(props).some(tileBroken)
  || [...(ctx.scene?.walls ?? [])].some((d) => ROOM_KEYS.has(d?.flags?.[ID]?.tourPiece) && wallHurt(d.flags[ID].breakWall));
const middle = (wall) => (wall?.c ? { x: (wall.c[0] + wall.c[2]) / 2, y: (wall.c[1] + wall.c[3]) / 2 } : null);
// Where the camera stands on the room, and the square outside its west wall Brute is slammed into it from.
const ROOM_VIEW = Object.freeze([L + 4, T + 3]), SLAM_FROM = Object.freeze([L - 1, T + 3]);

// ---- the room seen from inside (tour-kit insideView): the camera on the room, a moment on the roofed building as it
// stands, then Aria stood on its middle square and held, so the roof fades. Only on the practice scene.
async function goInside(hand, ctx) {
  if (!onPractice(ctx)) return;
  await frame(ctx, ...ROOM_VIEW, 0.8);
  await hand.pause(700);
  await safe("Aria inside the room", () => insideView(ctx, practiceRoomBox(), { hand, ms: 900 }));
}
// The camera on the room in the open map left of where a sheet opening aside at the right edge sits (the region panel's
// dock is the same strip: lookAt `panel: true`), so the prop, door or wall the sheet is about stays in view; and back
// on the room in the middle of the clear map for the demo after it.
const besideSheet = (ctx) => (onPractice(ctx) ? lookAt(ctx, spot(...ROOM_VIEW), { scale: 0.8, ms: 400, panel: true }) : null);
const onRoom = (ctx) => (onPractice(ctx) ? frame(ctx, ...ROOM_VIEW, 0.8) : null);

// ---- breaking through Animater's debug api (it acts on the scene on screen, so only on the practice scene). The break
// is asked for and the step moves on: its animation plays while the hand pauses.
async function hit(hand, ctx, what, call, ms = 1500) {
  if (onPractice(ctx)) {
    try { Promise.resolve(call(api()?.debug ?? {})).catch((error) => kit.quiet(what, error)); } catch (error) { kit.quiet(what, error); }
  }
  await hand.pause(ms);
}
const breakProp = (hand, ctx, tile, cause, ms) => hit(hand, ctx, `the ${tile?.flags?.[ID]?.tourPiece ?? "prop"} breaking`, (d) => tile && d.breakProp?.(tile.id, cause), ms);
const breakWall = (hand, ctx, wall, cause, ms) => hit(hand, ctx, `the ${wall?.flags?.[ID]?.tourPiece ?? "wall"} breaking`, (d) => wall && d.breakWall?.(wall.id, cause), ms);
// Until the write has landed (a tenth of a second at a time): true when it did.
async function until(hand, fn, tries = 30) {
  for (let i = 0; i < tries; i++) { if (fn()) return true; await hand.pause(100); }
  return fn();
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
// A wall or tile's configuration on the tab holding Animater's fieldset `set`, a look inside (`look(sel)`, `sel` the
// fieldset's selector), closed unsaved however it ends, while the run is current.
async function configure(hand, ctx, doc, set, look) {
  if (!doc) return;
  await besideSheet(ctx);
  keepSheet(ctx, doc);
  await inSheet(hand, ctx, doc, { mine: kit.mine(ctx) }, async (root) => {
    const sel = `${root} ${set}`;
    if (!(await waitFor(hand, sel, 20))) return;
    await revealTab(hand, root, set);
    await look(sel);
  });
}
// A field of Animater's fieldset by its flag key.
const named = (set, kind, key) => `${set} ${kind}[name="flags.${ID}.${key}"]`;
// A drop-down set in the form (never saved), with a moment to see it.
async function pick(hand, sel, value, ms = 600) {
  if (!(await chooseIf(hand, sel, value))) return false;
  await hand.pause(ms);
  return true;
}
async function show(hand, sel, ms = 600) {
  if (!here(sel)) return false;
  await point(hand, sel);
  await hand.pause(ms);
  return true;
}

// ---- the Tile HUD's hammer (main.mjs propHudButton): the tiles layer, the HUD bound on the prop, the button pressed.
// The HUD is closed and the tokens layer back in the step's finally while the run is current; the runner's closer only
// closes the HUD. The layer is switched only while the play is still on and the practice scene is on screen: after Stop
// the GM may be back on their own scene, whose active layer is theirs.
const HUD_BTN = "#tile-hud .animater-prop-break";
const hudTracked = new WeakSet();
function hudOff(ctx) {
  try { globalThis.canvas?.tiles?.hud?.close?.(); } catch { /* closed */ }
  if (!live(ctx) || !onPractice(ctx)) return;
  try { globalThis.canvas?.tokens?.activate?.(); } catch { /* no canvas */ }
}
async function hudPress(hand, ctx, tile) {
  const tiles = globalThis.canvas?.tiles;
  if (!onPractice(ctx) || !tiles?.hud?.bind || !tile?.object) return false;
  if (!hudTracked.has(ctx)) { hudTracked.add(ctx); ctx.track?.({ close: () => { try { tiles.hud.close?.(); } catch { /* closed */ } } }); }
  try { tiles.activate?.(); tiles.hud.bind(tile.object); } catch (error) { kit.quiet("the Tile HUD", error); return false; }
  if (!onPractice(ctx) || !(await waitFor(hand, HUD_BTN, 20))) return false;
  // Pointed at first (measured again once the HUD has settled), then pressed.
  await point(hand, HUD_BTN);
  await hand.click(HUD_BTN);
  return true;
}

// ---- Breach wall (main.mjs aimBreach): armed by its button, ended by any press on the map; a right press cancels it
const armed = new WeakSet(), aimTracked = new WeakSet();
// The engine keeps its aim to itself, so the play notes when it armed one and when its press ended it. A right press only
// while this play's aim is armed and the practice scene is on screen (a scene change tears the aim down by itself).
async function disarm(ctx) {
  if (!armed.has(ctx)) return;
  armed.delete(ctx);
  await cancelAim(ctx);
}
// ---- what the Decorations chapter's brush laid on this field (its own decoration regions, not tour pieces): taken off
// again, so the room does not stand among another chapter's strokes.
async function strokesGone(ctx) {
  const ids = [...(ctx.scene?.regions ?? [])].filter((d) => d?.flags?.[ID]?.decor && d.flags[ID].tourPiece === undefined).map((d) => d.id);
  if (ids.length && onPractice(ctx)) await ctx.scene.deleteEmbeddedDocuments?.("Region", ids);
}

// ---- the Tidy up palette and the Repair broken props confirm (DialogV2s found by their titles)
const TIDY = "Tidy up (Animater)", REPAIR = "Repair broken props";
const titled = (title) => [...(globalThis.foundry?.applications?.instances?.values?.() ?? [])].filter((a) => a?.options?.window?.title === title && a.rendered);
async function shutDialogs() {
  for (const app of [...titled(TIDY), ...titled(REPAIR)]) { try { await app.close?.(); } catch { /* closed */ } }
}
// The plays that opened a palette or confirm themselves: a closer went to the runner before the press.
const asked = new WeakSet();
const askOnce = (ctx) => { if (!asked.has(ctx)) { asked.add(ctx); ctx.track?.({ close: shutDialogs }); } };
const shutOurs = (ctx) => (asked.has(ctx) ? shutDialogs() : undefined);
// Yes on the Repair confirm once it comes, only on the practice scene while the run is current.
async function confirmRepair(hand, ctx, mine) {
  const root = await dialogOpen(hand, ctx, REPAIR);
  if (!root) return false;
  await hand.pause(600);
  if (!onPractice(ctx) || !mine()) return false;
  return clickIf(hand, `${root} button[data-action="yes"]`, 10);
}

// Every step starts a new turn: no sheet, HUD, aim or dialog a cut step left (its finally runs late and no longer counts
// as current), then, on the practice scene, its Breaking flags on, nobody held and Aria and Brute on their squares (a step
// before stood Aria in the room and slammed Brute into its wall), the room and props made or found, nothing broken, the
// floor clean, the two buttons there and the camera on the room. The field, else null off the practice scene.
async function stage(ctx) {
  kit.begin(ctx);
  await shutSheets(ctx);
  await shutOurs(ctx);
  if (hudTracked.has(ctx)) hudOff(ctx);
  if (onPractice(ctx)) await disarm(ctx);
  if (!onPractice(ctx)) return null;
  releaseAll();
  await safe("Aria and Brute on their squares", () => resetPracticeTokens(ctx, { animate: false }));
  const own = ctx.scene.flags?.[ID] ?? {}, want = { breakableProps: true, breakWalls: true, propMissChance: 25 };
  const change = Object.fromEntries(Object.entries(want).filter(([k, v]) => own[k] !== v).map(([k, v]) => [`flags.${ID}.${k}`, v]));
  if (Object.keys(change).length) await safe("the Breaking switches", () => ctx.scene.update(change));
  await safe("a field clear of brush strokes", () => strokesGone(ctx));
  const pieces = await field(ctx);
  // repairProps acts on the scene on screen: asked only while that is still the practice scene.
  if (hurt(ctx, pieces) && onPractice(ctx)) await safe("the repair", () => api()?.debug?.repairProps?.());
  await cleanFloor(ctx);
  await showTools(ctx, ["toolRepairProps", "toolBreachWall"]);
  await frame(ctx, ...ROOM_VIEW, 0.8);
  return pieces;
}
// A step on the practice field: staged, the room seen from inside (goInside; `inside: false` keeps the roofed building
// as it stands from outside), then `look(hand, ctx, field, mine)`. Off the practice scene the caption still gets its
// moment.
const step = (kind, say, look, { inside = true, ...more } = {}) => ({ kind, say, ...more,
  show: async (hand, ctx) => {
    const pieces = await stage(ctx);
    if (!pieces) return hand.pause(2500);
    if (inside) await goInside(hand, ctx);
    await look(hand, ctx, pieces, kit.mine(ctx));
  } });

// ---- the chapter
const SHOW = [
  step("show", "A barrel bursts, the door gives way and the statue topples.", (hand, ctx, { walls, props }) => onField(async () => {
    await hand.pause(300);
    await breakProp(hand, ctx, props.barrel, {}, 1200);
    await breakWall(hand, ctx, walls.door, { kind: "smash" }, 1200);
    await breakProp(hand, ctx, props.statue, { kind: "smash" }, 2000);
  })),
];

const SETUP = [
  // The scene's own sheet: the roofed building beside it, as it stands from outside.
  step("setup", "The scene's <b>Breaking</b> switches: props, misses, rubble, doors, and asking you first.", async (hand, ctx, pieces, mine) => {
    await besideSheet(ctx);
    keepSheet(ctx, ctx.scene);
    await inSheet(hand, ctx, ctx.scene, { mine, tab: "animater" }, async (root) => {
      const row = (key) => `${root} [data-scene-row="${key}"]`, box = `${root} input[name="flags.${ID}.breakableProps"]`;
      // Off and on again, in the form only (it is closed unsaved).
      if (await waitFor(hand, box, 10)) {
        await hand.tick(box);
        await hand.pause(700);
        await hand.tick(box);
        await hand.pause(500);
      }
      for (const key of ["propMissChance", "rubbleDifficult", "breakWalls", "wearDoors", "askSuccess"]) await show(hand, row(key), 700);
      // Pointed at, never pressed: they write every door and window of the scene.
      for (const action of ["animater-breakable-all", "animater-breakable-none"]) await show(hand, `${root} [data-action="${action}"]`, 800);
    });
  }, { inside: false }),
  step("setup", "A prop tile's material, how it breaks, what spills, and whether it's a lamp or tips over.", async (hand, ctx, { props }) => {
    await configure(hand, ctx, props.barrel, "fieldset[data-animater-prop]", async (set) => {
      const sel = (key) => named(set, "select", `prop.${key}`);
      await pick(hand, sel("material"), "glass");
      await pick(hand, sel("style"), "shatter");
      // Black powder shows its burst.
      if (await pick(hand, sel("contents"), "powder")) await show(hand, `${set} [data-show-for="powder"]`, 800);
      await pick(hand, sel("contents"), "wine");
      await pick(hand, sel("light"), "yes");
      await pick(hand, sel("tips"), "yes", 900);
    });
    await onField(async () => {
      await onRoom(ctx);
      await breakProp(hand, ctx, props.bottle, {});
      await breakProp(hand, ctx, props.crate, {});
      await breakProp(hand, ctx, props.brazier, { kind: "shove" });
    });
  }),
  step("setup", "A door's material, whether it can be forced, its lock, and whether spells break it.", async (hand, ctx, { walls }) => {
    await configure(hand, ctx, walls.door, "fieldset[data-animater-break-wall]", async (set) => {
      const sel = (kind, key) => named(set, kind, `breakWall.${key}`);
      await show(hand, sel("select", "door"));
      await pick(hand, sel("select", "material"), "reinforced");
      await pick(hand, sel("select", "material"), "wood");
      const force = sel("input", "forceOpen");
      if (here(force)) {
        await hand.tick(force);
        await hand.pause(600);
        await hand.tick(force);
        await hand.pause(400);
      }
      await show(hand, sel("input", "forceDC"));
      if (LOCK_QUALITIES[1]) await pick(hand, sel("select", "lock"), LOCK_QUALITIES[1]);
      await show(hand, sel("input", "lockDC"));
      await show(hand, sel("input", "lockSuccesses"));
      await pick(hand, sel("select", "spells"), "no");
      await pick(hand, sel("select", "spells"), "yes", 800);
    });
  }),
  step("setup", "With PF2e, a door has AC, Hardness and HP, and a Strike at it wears it down.", async (hand, ctx, { walls }) => {
    await configure(hand, ctx, walls.door, "fieldset[data-animater-break-wall]", async (set) => {
      for (const key of ["ac", "hardness", "maxHp", "bt"]) await show(hand, named(set, "input", `breakWall.${key}`), 900);
    });
  }, { explainOnly: true, when: (env) => DOOR_ATTACK_SYSTEMS.has(env?.systemId ?? globalThis.game?.system?.id) }),
  step("setup", "A window can shatter, and a plain wall can be marked breakable and breached.", async (hand, ctx, { walls }) => {
    await configure(hand, ctx, walls.window, "fieldset[data-animater-break-wall]", async (set) => {
      await pick(hand, named(set, "select", "breakWall.window"), "yes");
      await pick(hand, named(set, "select", "breakWall.windowMaterial"), "glass", 800);
    });
    await configure(hand, ctx, walls["room-w"], "fieldset[data-animater-break-wall]", async (set) => {
      await pick(hand, named(set, "select", "breakWall.wall"), "yes");
      await pick(hand, named(set, "select", "breakWall.wallMaterial"), "brick", 800);
      await pick(hand, named(set, "select", "breakWall.wallMaterial"), "wood");
    });
  }),
  // The creature: Brute walked hard into the breakable west wall from outside, and the wall breached where he struck it
  // (a breach at his side of the wall, so the cut runs from him through it). The next stage puts him back.
  step("setup", "In play: a spell's area, a strike through glass and a creature slammed into a wall.", (hand, ctx, { walls, props }) => onField(async () => {
    await breakProp(hand, ctx, props.barrel, { damageType: "fire" });
    await breakWall(hand, ctx, walls.window, { damageType: "piercing" });
    const wall = walls["room-w"], from = spot(...SLAM_FROM);
    const brute = onPractice(ctx) && wall ? await safe("Brute's charge", () => walkTo(hand, ctx, "Brute", from, 500)) : null;
    await breakWall(hand, ctx, wall, brute ? { kind: "breach", at: from } : { kind: "breach" }, 2000);
  })),
  step("setup", "The Tile HUD's hammer breaks a prop where it stands, and puts it back.", async (hand, ctx, { props }, mine) => {
    try {
      if (!(await hudPress(hand, ctx, props.barrel))) return;
      await until(hand, () => tileBroken(props.barrel));
      await hand.pause(1500);
      // Bound again: the button now puts it back.
      if (await hudPress(hand, ctx, props.barrel)) await hand.pause(1200);
    } finally { if (mine()) hudOff(ctx); }
  }),
  step("setup", "The GM's Shift+right-click on a door smashes it; players right-click to force it, pick its lock or attack it.", async (hand, ctx, { walls }, mine) => {
    const mid = middle(walls.door);
    if (!mid || !onPractice(ctx)) return;
    await onField(async () => {
      // Always with Shift: the GM's own smash, never a Force open. Checked again once the hand is there.
      await gesture(hand, [mid], { button: 2, shiftKey: true, onlyIf: () => onPractice(ctx) && mine() });
      await hand.pause(1500);
      if (!wallBroken(walls.door)) await breakWall(hand, ctx, walls.door, { kind: "smash" });
      else await hand.pause(1200);
    });
  }),
  step("setup", "<b>Breach wall</b> smashes a gap where you click on a wall marked breakable.", async (hand, ctx, { walls }, mine) => {
    const at = middle(walls["room-w"]);
    if (!at) return;
    await animaterControls(hand, "animaterBreachWall");
    if (!onPractice(ctx) || !here(tool("animaterBreachWall"))) return;
    // The runner's closer before the press: armed after a Stop, the aim would take the GM's next click on the map.
    if (!aimTracked.has(ctx)) { aimTracked.add(ctx); ctx.track?.({ close: () => disarm(ctx) }); }
    armed.add(ctx);
    try {
      await hand.click(tool("animaterBreachWall"));
      await hand.pause(600);
      if (!onPractice(ctx)) return;
      await onField(async () => {
        // The press breaches the wall and ends the aim (only once the hand is there, still on the practice scene and current).
        if (await gesture(hand, [at], { onlyIf: () => onPractice(ctx) && mine() })) armed.delete(ctx);
        await hand.pause(2000);
      });
    } finally { if (mine()) await disarm(ctx); }
  }),
  step("setup", "Put back from the Tile HUD, the wall's own Repair, or Tidy up.", async (hand, ctx, { walls, props }, mine) => {
    await onField(async () => {
      await breakProp(hand, ctx, props.barrel, {}, 600);
      await breakWall(hand, ctx, walls.door, { kind: "smash" }, 600);
    });
    try {
      if (await until(hand, () => tileBroken(props.barrel)) && (await hudPress(hand, ctx, props.barrel))) await hand.pause(1200);
    } finally { if (mine()) hudOff(ctx); }
    // The door's own Repair button closes its configuration.
    if (onPractice(ctx) && (await until(hand, () => wallBroken(walls.door)))) {
      await configure(hand, ctx, walls.door, "fieldset[data-animater-break-wall]", async (set) => {
        const mend = `${set} [data-action="animater-repair-wall"]`;
        if (await show(hand, mend, 400)) { await hand.click(mend); await hand.pause(1200); }
      });
    }
    await onField(async () => { await onRoom(ctx); await breakProp(hand, ctx, props.bottle, {}, 1200); });
    // Tidy up's Repair broken props, then its confirm. Never over a palette or confirm the GM has open themselves.
    if (!onPractice(ctx) || (!asked.has(ctx) && (titled(TIDY).length || titled(REPAIR).length))) return;
    await animaterControls(hand, "animaterTidy");
    if (!onPractice(ctx) || !here(tool("animaterTidy"))) return;
    try {
      askOnce(ctx);
      await hand.click(tool("animaterTidy"));
      const root = await dialogOpen(hand, ctx, TIDY);
      if (!root) return;
      await hand.pause(800);
      if (!onPractice(ctx) || !mine() || !(await clickIf(hand, `${root} button[data-action="toolRepairProps"]`, 10))) return;
      if (await confirmRepair(hand, ctx, mine)) await hand.pause(1500);
    } finally { if (mine()) await shutDialogs(); }
  }),
  step("setup", "Or from the scene's Repair button, or by showing a broken tile again.", async (hand, ctx, { props }, mine) => {
    await onField(() => breakProp(hand, ctx, props.crate, {}, 1200));
    if (asked.has(ctx) || !titled(REPAIR).length) {
      await besideSheet(ctx);
      keepSheet(ctx, ctx.scene);
      try {
        await inSheet(hand, ctx, ctx.scene, { mine, tab: "animater" }, async (root) => {
          const mend = `${root} [data-action="animater-repair-props"]`;
          if (!(await waitFor(hand, mend, 10)) || !onPractice(ctx)) return;
          askOnce(ctx);
          await point(hand, mend);
          await hand.click(mend);
          if (await confirmRepair(hand, ctx, mine)) await hand.pause(1200);
        });
      } finally { if (mine()) await shutDialogs(); }
    }
    // Showing a broken tile again is its repair (the engine's undo runs on an unhidden broken tile).
    const brazier = props.brazier;
    await onField(async () => {
      await onRoom(ctx);
      await breakProp(hand, ctx, brazier, { kind: "smash" }, 600);
      if (brazier && onPractice(ctx) && (await until(hand, () => tileBroken(brazier)))) {
        await hand.pause(900);
        await safe("the brazier shown again", () => (ctx.scene.tiles?.get?.(brazier.id) ?? brazier).update({ hidden: false }));
      }
      await hand.pause(1500);
    });
  }),
];

export const BREAKABLES_STEPS = Object.freeze([...SHOW, ...SETUP].map((s) => Object.freeze(s)));
