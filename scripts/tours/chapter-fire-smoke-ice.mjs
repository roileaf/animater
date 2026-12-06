// Chapter 27 of the welcome tour's The map, Fire spreading, smoke and ice. On a scene with Breakable props and Fire
// spreads on, a wooden prop set alight burns round by round and the fire jumps to what stands beside it
// (engines/props/fire-spread.mjs, fire-rounds.mjs); with Fires fill rooms with smoke on, a fire indoors fills its room
// and the smoke drains out of an open door (engines/props/smoke-*.mjs, shell/smoke.mjs); a fire light can smoke too
// (its "Fills the room with smoke"); a region's Ground can burn; a powder keg goes off; and with Cold freezes water a
// cold spell lays thin ice on a still pond, which fire melts. The show sets a crate alight in the practice room; the
// setup steps take Fire spreads off and on, the burn time, the smoke, the hearth's own smoke, the grass, the keg and the
// ice.
//
// Fire rounds come every six seconds of real time, or each tracker round. The chapter does not wait for them: it asks
// for one round at a time through Animater's debug fireRoundHere, which runs only while a tour shows its own practice
// scene (a real scene, and a real combat on one, are left be).
//
// What the chapter writes stays on the practice scene: its Breakable props, Fire spreads, Fires fill rooms with smoke,
// Fires burn for and Cold freezes water flags, the room (tour-kit practiceRoom) and its door, the practice pieces (three
// crates and a hearth light in the room; a still pond, a grass field with a crate in it, and a powder keg with a crate
// beside it outside, made once by their keys), and what burning, freezing and repairing them writes. No setting is
// changed. Every light, round, freeze, panel and sheet runs only while this screen shows the practice scene. The hearth's
// configuration is closed unsaved (its box ticked in the form only; the light's flag is written on the practice light
// itself); the region panel saves Burns on the practice field, which every stage puts back.
//
// The room is a closed painted building with its roof (tour-kit practiceRoom), and from outside it stays roofed: its
// "Practice roof" region is what makes it indoors to the smoke (shell/smoke.mjs counts only a region that keeps the
// weather out), and the smoke's cloud is drawn on the floor, under the painted roof. So a step that shows the inside
// (the crates burning, the smoke filling, the hearth smoking) first shows the roofed building, then stands Aria inside
// and takes hold of her (tour-kit insideView), and the roof fades as it does in play for the creature you hold; the
// smoke step lets go of her before the door opens, so the roof is back while the smoke drains out of the doorway. Every
// stage lets go and puts Aria and Brute back on their squares.
import { ID } from "../core/model.mjs";
import { here, waitFor, point, frame, spot, lookAt, toScreen, onPractice, api, piece, inSheet, showField, shut, revealTab, practiceRoom, practiceRoomBox, practiceProp, insideView, releaseAll, resetPracticeTokens, cleanFloor, panelOn, freshField, openSection, panelSwitch, PRACTICE_ROOM } from "./tour-kit.mjs";
import { demoKit, onField } from "./tour-demo.mjs";
import { kindFlags } from "../ui/region-panel-model.mjs";
import { waterKindFlags } from "../engines/motion/region-steps.mjs";

// The chapter's turns and warnings (tour-demo.mjs).
const kit = demoKit("Fire, smoke and ice");
const { safe } = kit;

// ---- the practice pieces. The room is tour-kit's (squares 16 to 23 across, 3 to 8 down, its door on the south wall),
// clear of Aria and Brute; the crates stand in a row inside it, touching, so the fire jumps from one to the next, and
// the hearth by the far wall. Outside, south of the room: the grass field with a crate in it, the powder keg and the
// crate beside it on bare ground west of the field, and the pond west of them, below the tokens. The keg stands apart
// from the field's crate: beside it (where it stood before), the grass step's fire set it off before its own step.
const { left: L, top: T } = PRACTICE_ROOM;
const CRATES = Object.freeze([["crate1", [L + 2, T + 2]], ["crate2", [L + 3, T + 2]], ["crate3", [L + 4, T + 2]]]);
const HEARTH_AT = Object.freeze([L + 6, T + 1]);
const HEARTH = Object.freeze({ config: { bright: 2, dim: 4, color: "#ff9a3c", animation: { type: "torch" } } });
const POND = Object.freeze([[2, 11], [8, 16]]), FIELD = Object.freeze([[14, 11], [22, 16]]);
const KEG = Object.freeze({ material: "wood", contents: "powder", burst: 2 });
const KEG_AT = Object.freeze([10, 12]), KEG_CRATE_AT = Object.freeze([11, 12]);
// Where the camera stands: on the room, and a little south of it for the smoke draining out of the south door (the
// plume runs some squares out of the doorway).
const ROOM_VIEW = Object.freeze([L + 4, T + 3]), DOOR_VIEW = Object.freeze([L + 4, T + 4.5]);
const box = ([[c0, r0], [c1, r1]]) => { const a = spot(c0, r0), b = spot(c1, r1); return { type: "rectangle", x: a.x, y: a.y, width: b.x - a.x, height: b.y - a.y }; };
const middle = ([[c0, r0], [c1, r1]]) => spot((c0 + c1) / 2, (r0 + r1) / 2);
// The field as it was made: grass whose Burns switch is off, so the panel step turns it on.
const FIELD_OWN = Object.freeze({ burns: false });
const first = (docs) => [].concat(docs ?? [])[0] ?? null;

async function field(ctx) {
  const walls = (await safe("the room", () => practiceRoom(ctx))) ?? {};
  const props = {};
  for (const [key, square] of CRATES) props[key] = (await safe(`the ${key}`, () => practiceProp(ctx, key, square, { material: "wood" }, [1, 1], { src: "icons/svg/chest.svg" }))) ?? null;
  props.keg = (await safe("the keg", () => practiceProp(ctx, "keg", KEG_AT, KEG, [1, 1], { src: "icons/svg/barrel.svg" }))) ?? null;
  props.kegCrate = (await safe("the crate by the keg", () => practiceProp(ctx, "crate5", KEG_CRATE_AT, { material: "wood" }, [1, 1], { src: "icons/svg/chest.svg" }))) ?? null;
  props.crate4 = (await safe("the crate outside", () => practiceProp(ctx, "crate4", [16, 12], { material: "wood" }, [1, 1], { src: "icons/svg/chest.svg" }))) ?? null;
  const hearth = first(await safe("the hearth", () => piece(ctx, "AmbientLight", "hearth", [{ ...spot(...HEARTH_AT), ...structuredClone(HEARTH), flags: { [ID]: { smokeSource: false } } }])));
  const pond = first(await safe("the pond", () => piece(ctx, "Region", "pond", [{ name: "Practice pond", shapes: [box(POND)], flags: { [ID]: { ...kindFlags("water"), ...waterKindFlags({}, "still") } } }])));
  const grass = first(await safe("the field", () => piece(ctx, "Region", "field", [{ name: "Practice field", shapes: [box(FIELD)], flags: { [ID]: { ...kindFlags("ground"), floor: "grass", ...FIELD_OWN } } }])));
  return { walls, props, hearth, pond, grass };
}

// ---- what to put back: a prop broken or alight (its own fire), and anything a step set going since the last repair
// (the fire it lit spreads to grass and smokes rooms; the ice it laid cracks), which the debug repair clears whole.
const stirred = new WeakSet();
const tileHurt = (tile) => { const own = tile?.flags?.[ID]?.prop; return !!own?.broken || !!own?.fire; };
async function mend(ctx) {
  stirred.delete(ctx);
  if (onPractice(ctx)) await safe("the repair", () => api()?.debug?.repairProps?.());
}

// ---- Animater's debug api (it acts on the scene on screen, so only on the practice scene). A light or a freeze is asked
// for and the step moves on: what it sets going plays while the hand pauses.
async function ask(hand, ctx, what, call, ms) {
  if (onPractice(ctx)) {
    stirred.add(ctx);
    try { Promise.resolve(call(api()?.debug ?? {})).catch((error) => kit.quiet(what, error)); } catch (error) { kit.quiet(what, error); }
  }
  await hand.pause(ms);
}
// A prop set alight as a fire area over it would (with Fire spreads on it catches and burns; off, it only breaks), the
// hand first over it, so what catches is the thing pointed at.
async function light(hand, ctx, tile, ms = 900) {
  const p = tile && onPractice(ctx) ? toScreen({ x: tile.x + (tile.width ?? 100) / 2, y: tile.y + (tile.height ?? 100) / 2 }) : null;
  if (p && Number.isFinite(p.x) && Number.isFinite(p.y)) await hand.moveTo?.(p, 400);
  await ask(hand, ctx, `the ${tile?.flags?.[ID]?.tourPiece ?? "prop"} alight`, (d) => tile && d.breakProp?.(tile.id, { damageType: "fire" }), ms);
}
// ---- the room seen from inside (tour-kit insideView): the camera back on the room on a clear map (a sheet the step
// showed first had it framed beside it), a moment on the roofed building as it stands, then Aria stood inside and held,
// so the roof fades. What lets go of her (the roof back), else a no-op when there is no Aria. Only on the practice scene.
async function goInside(hand, ctx) {
  if (!onPractice(ctx)) return async () => {};
  await frame(ctx, ...ROOM_VIEW, 0.8);
  await hand.pause(700);
  return (await safe("Aria inside the room", () => insideView(ctx, practiceRoomBox(), { hand, ms: 900 }))) ?? (async () => {});
}
// The camera on `p` (the room unless said) in the open map left of where a sheet opening aside at the right edge sits
// (the region panel's dock is the same strip: lookAt `panel: true`), so the piece the sheet's row is about stays in view.
const besideSheet = (ctx, p = spot(...ROOM_VIEW)) => lookAt(ctx, p, { scale: 0.8, ms: 400, sheet: true });
// `n` fire rounds, one at a time, each with a moment to watch it. Each round is waited for before the next is asked:
// the fire ticker passes by a scene whose round is still writing, so a round asked for while the one before still ran
// was dropped without a word (a fire round and its smoke round can take longer than the moment between them).
// fireRoundHere resolves once its round has run; the wait is bounded (ROUND_WAIT) and goes a tenth of a second at a time,
// so Next, Back and Stop still end the step at once.
const ROUND_WAIT = 8000;
async function oneRound(hand) {
  let done = true;
  try {
    const round = api()?.debug?.fireRoundHere?.();
    if (typeof round?.then === "function") {
      done = false;
      Promise.resolve(round).catch((error) => kit.quiet("a fire round", error)).finally(() => { done = true; });
    }
  } catch (error) { kit.quiet("a fire round", error); }
  for (let t = 0; !done && t < ROUND_WAIT; t += 100) await hand.pause(100);
}
async function rounds(hand, ctx, n, ms = 1500) {
  for (let i = 0; i < n; i++) {
    if (onPractice(ctx)) await oneRound(hand);
    await hand.pause(ms);
  }
}
// A scene flag of the practice scene, written when it differs.
async function sceneFlags(ctx, want) {
  const own = ctx.scene?.flags?.[ID] ?? {};
  const change = Object.fromEntries(Object.entries(want).filter(([k, v]) => (own[k] ?? null) !== v).map(([k, v]) => [`flags.${ID}.${k}`, v]));
  if (Object.keys(change).length) await safe("the scene's fire switches", () => ctx.scene.update(change));
}

// ---- the sheets the chapter opens, the hearth's configuration and the field's (whose Animater tab opens the panel):
// closed unsaved, and the next stage closes one a cut step left. Each goes to the runner once per play BEFORE its
// render: a Stop while it draws still closes it.
const opened = new WeakMap();
async function shutSheets(ctx) { for (const sheet of opened.get(ctx) ?? []) await shut(sheet); }
function keepSheet(ctx, doc) {
  const sheet = doc?.sheet;
  if (!sheet) return;
  if (!opened.has(ctx)) opened.set(ctx, new Set());
  const mine = opened.get(ctx);
  if (mine.has(sheet)) return;
  mine.add(sheet);
  ctx.track?.({ close: async () => { try { await sheet.close?.(); } catch { /* closed */ } } });
}

// Where a fire switch is set, as its caption names it: the practice scene's configuration, Animater tab, "Breaking, fire
// and ice", the hand on the switch's row, then closed unsaved (the stage has the switches on, so the rows under Fire
// spreads show). The camera first on `at` (the room unless said) beside where the sheet opens (besideSheet).
async function sceneRow(hand, ctx, key, mine, at) {
  if (!onPractice(ctx)) return;
  await besideSheet(ctx, at);
  keepSheet(ctx, ctx.scene);
  await showField(hand, ctx, ctx.scene, { control: `[data-scene-row="${key}"]`, mine });
}

// Every step starts a new turn: no region panel or sheet a cut step left (its finally runs late and no longer counts as
// current), then, on the practice scene, the fire switches on (`flags` over them), the room and pieces made or found,
// the door shut, the hearth not smoking, the field's Burns off, nothing burning, broken, smoking or frozen, nobody held
// and Aria and Brute on their squares (a step before stood Aria in the room), the floor clean of what earlier fires
// left on it, and the camera on `view` (a square; the room by default). The pieces, else null off the practice scene.
async function stage(ctx, flags = {}, view = ROOM_VIEW) {
  await freshField(kit, ctx);
  await shutSheets(ctx);
  if (!onPractice(ctx)) return null;
  releaseAll();
  await safe("Aria and Brute on their squares", () => resetPracticeTokens(ctx, { animate: false }));
  await sceneFlags(ctx, { breakableProps: true, fireSpreads: true, smokeFills: true, coldFreezes: true, fireBurnRounds: null, ...flags });
  const pieces = await field(ctx);
  const { walls, props, hearth, grass } = pieces;
  if (walls.door && (walls.door.ds ?? 0) !== 0) await safe("the door shut", () => walls.door.update({ ds: 0 }));
  if (hearth && hearth.flags?.[ID]?.smokeSource !== false) await safe("the hearth", () => hearth.update({ [`flags.${ID}.smokeSource`]: false }));
  if (grass && grass.flags?.[ID]?.burns !== FIELD_OWN.burns) await safe("the field", () => grass.update({ [`flags.${ID}.burns`]: FIELD_OWN.burns }));
  if (stirred.has(ctx) || Object.values(props).some(tileHurt)) await mend(ctx);
  await cleanFloor(ctx);
  await frame(ctx, ...view, 0.8);
  return pieces;
}
// A step on the practice field: staged, then `look(hand, ctx, pieces, mine)`. Off the practice scene the caption still
// gets its moment. `view`: the square the camera starts on (the room by default).
const step = (kind, say, look, view) => ({ kind, say,
  show: async (hand, ctx) => {
    const pieces = await stage(ctx, {}, view);
    if (!pieces) return hand.pause(2500);
    await look(hand, ctx, pieces, kit.mine(ctx));
  } });

// ---- the chapter
const SHOW = [
  // The roofed building first, then the inside: the fire and the smoke it fills the room with are under the roof.
  step("show", "A crate catches, the fire jumps crate to crate, and smoke fills the room.", (hand, ctx, { props }) => onField(async () => {
    await goInside(hand, ctx);
    await light(hand, ctx, props.crate1);
    await rounds(hand, ctx, 5);
  })),
];

const SETUP = [
  // Each fire switch is first shown where it is set (sceneRow), then played inside the room (goInside).
  step("setup", "With <b>Fire spreads</b> off a fire stays where it started; on, it spreads round by round.", async (hand, ctx, { props }, mine) => {
    await sceneRow(hand, ctx, "fireSpreads", mine);
    await onField(async () => {
      await goInside(hand, ctx);
      await sceneFlags(ctx, { fireSpreads: false });
      await light(hand, ctx, props.crate1);
      await rounds(hand, ctx, 2);
      await mend(ctx);
      await sceneFlags(ctx, { fireSpreads: true });
      await light(hand, ctx, props.crate1);
      await rounds(hand, ctx, 3);
    });
  }),
  step("setup", "<b>Fires burn for</b> sets how many rounds before what burns is charred.", async (hand, ctx, { props }, mine) => {
    await sceneRow(hand, ctx, "fireBurnRounds", mine);
    await onField(async () => {
      await goInside(hand, ctx);
      // The engine only lengthens a burn (burnRoundsOf: below the 3-round default counts as the default), so the short
      // run is the default, charred by round 4, and the long one still burns at round 4.
      await sceneFlags(ctx, { fireBurnRounds: null });
      await light(hand, ctx, props.crate1);
      await rounds(hand, ctx, 4);
      await mend(ctx);
      await sceneFlags(ctx, { fireBurnRounds: 8 });
      await light(hand, ctx, props.crate1);
      await rounds(hand, ctx, 4);
    });
  }),
  // Inside while the smoke fills the shut room; then Aria let go, so the roof is back over it as it stands from outside,
  // and the camera a little south while the door opens and the smoke pours out of the doorway.
  step("setup", "Smoke fills a closed room, then drains out of an open door.", async (hand, ctx, { walls, props }, mine) => {
    await sceneRow(hand, ctx, "smokeFills", mine);
    await onField(async () => {
      const release = await goInside(hand, ctx);
      await light(hand, ctx, props.crate2);
      await rounds(hand, ctx, 6);
      await release();
      await frame(ctx, ...DOOR_VIEW, 0.8);
      await hand.pause(700);
      if (walls.door && onPractice(ctx)) await safe("the door open", () => walls.door.update({ ds: 1 }));
      await rounds(hand, ctx, 4);
    });
  }),
  step("setup", "A fire light can fill its room too: tick <b>Fills the room with smoke</b> on a hearth that really smokes.", async (hand, ctx, { hearth }, mine) => {
    if (!hearth) return;
    const name = `input[name="flags.${ID}.smokeSource"]`;
    keepSheet(ctx, hearth);
    if (onPractice(ctx)) await besideSheet(ctx);
    // Ticked in the form only: the configuration is closed unsaved.
    await inSheet(hand, ctx, hearth, { mine }, async (root) => {
      const sel = `${root} ${name}`;
      if (!(await waitFor(hand, sel, 20))) return;
      await revealTab(hand, root, name);
      await point(hand, sel);
      await hand.tick(sel);
      await hand.pause(1200);
    });
    if (!onPractice(ctx)) return;
    await safe("the hearth smoking", () => hearth.update({ [`flags.${ID}.smokeSource`]: true }));
    stirred.add(ctx);
    await onField(async () => {
      await goInside(hand, ctx);
      await rounds(hand, ctx, 5);
    });
    await safe("the hearth", () => hearth.update({ [`flags.${ID}.smokeSource`]: false }));
  }),
  // Outside, south of the room: its own crate in the grass, the keg well away from it.
  step("setup", "A region's Ground can burn: grass catches from a fire beside it.", async (hand, ctx, { props, grass }, mine) => {
    if (!grass || !onPractice(ctx)) return;
    keepSheet(ctx, grass);
    // Saved on the practice field by the panel itself; the next stage turns it off again.
    await panelOn(hand, ctx, grass, { mine, at: middle(FIELD) }, async () => {
      if (!(await openSection(hand, "ground"))) return;
      await panelSwitch(hand, "Burns");
      await hand.pause(900);
    });
    await onField(async () => {
      await frame(ctx, 18, 13, 0.8);
      await light(hand, ctx, props.crate4);
      await rounds(hand, ctx, 3);
    });
  }, [18, 13]),
  // The stage has repaired whatever an earlier step set going. The keg and the crate beside it in view first, the hand
  // over the keg, then the blast.
  step("setup", "A powder keg goes off from fire and breaks everything near it.", (hand, ctx, { props }) => onField(async () => {
    await hand.pause(600);
    await light(hand, ctx, props.keg, 2500);
  }), [KEG_AT[0] + 0.5, KEG_AT[1]]),
  step("setup", "<b>Cold freezes water</b>: a cold spell lays thin ice on a still pond, and fire melts it.", async (hand, ctx, { pond }, mine) => {
    await sceneRow(hand, ctx, "coldFreezes", mine, spot(5, 13.5));
    if (!pond) return;
    const at = middle(POND);
    await onField(async () => {
      await frame(ctx, 5, 13.5, 0.8);
      await ask(hand, ctx, "the ice", (d) => d.freezeIce?.(at, 200), 2000);
      await ask(hand, ctx, "the thaw", (d) => d.meltIce?.(at, 120), 2000);
    });
  }, [5, 13.5]),
];

export const FIRE_SMOKE_ICE_STEPS = Object.freeze([...SHOW, ...SETUP].map((s) => Object.freeze(s)));
