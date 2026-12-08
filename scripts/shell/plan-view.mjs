// The Plan view: a built map as a plan — rooms, doors and labelled things — moved about, then painted.
//
// Over the scene it draws the plan (engines/mapbuild/room-plan.mjs) as a plan is drawn on paper: a tinted box a room
// with its name, the walls dark, a door a gap with its leaf, an archway open, each thing a labelled shape where it
// stands. The GM drags rooms, their sides, the things in them and the doors along their walls, draws new rooms on bare
// rock, and clicks a wall between two rooms for a door. Painted puts the real map back, painted again from the plan
// where it changed (shell/map-builder.mjs paintPlan). The window beside it is ui/plan-view-panel.mjs.
// Roi: "Plan first, paint second".

import { ID } from '../core/model.mjs';
import { PLAN_KINDS, cleanPlan, sharedWalls, wallRuns, itemBox, hitAt, fits, resized, withRoom, withNewRoom, withDoorTurned, withDoorSlid, withoutRoom, withKind, withRoomFloor, withItem, withoutItem, withoutItems, withItemAdded, bunchOf, itemsUnder, itemsOn, withItemsMoved, withItemsTurned, withBunch, withoutBunch, withItemOnTop, withLift, withItemCopiedOnTop, faPieceFor, styleOf, withGroup, withOpeningAt, withOpeningTurned, withOpeningSlid, sidesOf, roofsStale, roofsGone, storeyOf, onStorey, stairsOn, stairsAt, withStairs, withStairsMoved, withStairsTurned, withStairsLength, stairBox, withoutStairs, standsOver } from '../engines/mapbuild/room-plan.mjs';
import { HOUSE_STYLES, NO_ROOF } from '../engines/mapbuild/house-styles.mjs';
import { mineStore } from './house-styles-store.mjs';
import { faFind, faVariant, faLookName } from '../engines/mapbuild/fa-things.mjs';
import { openPlanPanel, itemName } from '../ui/plan-view-panel.mjs';
import { openHouseStyles } from '../ui/house-styles-panel.mjs';
import { planFromWalls, planFromLevels } from '../engines/mapbuild/plan-read.mjs';
import { storeyLevels } from '../engines/mapbuild/room-plan.mjs';
import { faNexusOn, faStyles } from './fa-bridge.mjs';
import { DECOR_KINDS } from '../engines/motion/decor-paint.mjs';

const UNDO_MOST = 60;
const hex = (c) => Number.parseInt(String(c).replace('#', ''), 16);
// (A sample piece for each furniture choice's swatch in the House styles window.)
const SAMPLE = { wood: 'Chest', stone: 'Altar', metal: 'Weapon Rack', upkeep: 'Barrel' };
// The Plan view open now, for the welcome tour (tours/chapter-build-map.mjs): what its buttons do, the plan, and where a
// room or thing is on screen. Null while none is open. (setLivePlanView is for the tests.)
let live = null;
export const livePlanView = () => live;
export const setLivePlanView = (v) => { live = v; };

export function createPlanView({ builder, fa, ownArt = () => null, notify = (kind, text) => globalThis.ui?.notifications?.[kind]?.(text) } = {}) {
  let st = null;

  const scene = () => globalThis.canvas?.scene ?? null;
  const grid = () => globalThis.canvas?.grid?.size ?? 100;
  // A plan for a scene with none: the scene's own squares, no rooms yet.
  const freshPlan = () => {
    const r = globalThis.canvas.dimensions.sceneRect, g = grid();
    return cleanPlan({ ox: r.x, oy: r.y, grid: g, cols: Math.floor(r.width / g), rows: Math.floor(r.height / g), style: HOUSE_STYLES.find((s) => s.id === 'cave'), styleId: 'cave', rooms: [] });
  };
  // (Which FA piece a thing is laid as is looked up in a catalogue of thousands; the pointer asks for every thing on
  // every move, so each answer is kept until the catalogue or the style's furniture changes.)
  const pieces = new Map();
  const pieceOf = (it, room = null) => {
    const r = room ?? st.plan.rooms.find((x) => x.items.includes(it)) ?? null;
    const k = `${it.fa ?? ''}|${it.what ?? ''}|${it.look ?? ''}|${st.plan.fa}|${JSON.stringify(styleOf(st.plan, r).furnish ?? {})}|${st.things.length}`;
    if (!pieces.has(k)) pieces.set(k, faPieceFor(it, st.plan, st.things, r));
    return pieces.get(k);
  };
  // The scene's own painted walls read as rooms (plan-read.mjs): what a plan of them would be, and what it takes over.
  const readScene = (s) => {
    const r = globalThis.canvas.dimensions.sceneRect, g = grid(), own = (d) => d.flags?.[ID]?.fromPlan !== true;
    const dims = { ox: r.x, oy: r.y, grid: g, cols: Math.floor(r.width / g), rows: Math.floor(r.height / g) };
    // What one Level holds (a wall or region on no Level in particular counts as the ground storey's).
    const on = (id, ground) => (d) => (d.levels?.size ? d.levels.has(id) : id === ground);
    const part = (keep, roofs) => {
      const regions = (s.regions?.contents ?? []).filter(own).filter(keep);
      return {
        walls: (s.walls?.contents ?? []).filter(own).filter(keep).map((w) => ({ id: w.id, c: w.c, door: w.door, flags: w.flags })),
        floors: regions.filter((d) => d.flags?.[ID]?.floor).map((d) => ({ floor: d.flags[ID].floor, pattern: d.flags[ID].textureStyles?.[d.flags[ID].floor] ?? '', shapes: d.toObject().shapes })),
        roofs, decor: regions.filter((d) => Array.isArray(d.flags?.[ID]?.decor?.brushed)).map((d) => ({ id: d.id, brushed: d.flags[ID].decor.brushed })),
      };
    };
    const roofs = Array.isArray(s.flags?.[ID]?.roofs) ? s.flags[ID].roofs : [];
    const levels = (s.levels?.contents ?? []).map((l) => ({ id: l.id, elevation: l.elevation, flags: l.flags }));
    if (levels.length < 2) return planFromWalls(part(() => true, roofs), dims);
    // A map of several Levels: the ground storey's, the one just above it and the one just below, each read as a storey.
    const lv = storeyLevels(levels, { need: [1, -1], current: globalThis.canvas?.level?.id ?? null }), ground = lv.ground?.id;
    const byStorey = [0, 1, -1].filter((st) => lv.ids[st]).map((st) => ({ storey: st, ...part(on(lv.ids[st], ground), st === 0 ? roofs : []) }));
    return planFromLevels(byStorey, dims);
  };
  // The pictures of the pieces on the cards, loaded once each (PIXI keeps the texture; the card redraws often).
  const thumbs = new Map();
  const thumbTexture = (variant) => {
    const url = variant ? fa?.thumb?.(variant) ?? '' : '';
    if (!url) return null;
    if (!thumbs.has(url)) { try { thumbs.set(url, globalThis.PIXI.Texture.from(url, { resourceOptions: { crossorigin: 'anonymous' } })); } catch { thumbs.set(url, null); } }
    const tex = thumbs.get(url);
    return tex && !tex.baseTexture?.destroyed ? tex : null;
  };
  const sizeOf = (it, room = null) => { const p = pieceOf(it, room); return p ? [p.w, p.h] : null; };
  // How near a side counts, in squares: a few pixels on screen at the zoom the map is seen at, never more than a
  // fifth of a square. Outside a room only a sliver, so a drag on the rock beside one draws a new room.
  const zoom = () => globalThis.canvas?.stage?.scale?.x || 1;
  const reach = () => { const px = 7 / (zoom() * st.plan.grid); return { tol: Math.min(0.22, px), outside: Math.min(0.08, px * 0.35), sizeOf }; };
  const toSq = (p) => ({ x: (p.x - st.plan.ox) / st.plan.grid, y: (p.y - st.plan.oy) / st.plan.grid });

  // ---- Changes, each kept so Ctrl+Z takes it back -------------------------------------------------------------------
  const change = (next, { keep = true } = {}) => {
    if (!next || next === st.plan) return false;
    if (keep) { st.undo.push(st.plan); if (st.undo.length > UNDO_MOST) st.undo.shift(); }
    st.plan = next; st.dirty = true; draw(); st.panel?.refresh();
    return true;
  };
  const room = () => st.plan.rooms.find((r) => r.id === st.sel?.room) ?? null;
  // The things picked in the picked room: several with Shift, a whole group with one click.
  const picked = () => st?.sel?.items ?? (st?.sel?.item ? [st.sel.item] : []);
  // (The plan as the storey being drawn on sees it: picking and drawing are of its rooms alone.)
  const view = () => onStorey(st.plan, st.storey ?? 0);
  const act = {
    // A thing in a group picks the whole group, unless `single` (a double-click); `more` (Shift) adds to what is picked
    // in that room, or takes away what already was.
    select: (roomId, itemId = null, { more = false, single = false } = {}) => {
      if (!roomId) st.sel = null;
      else if (!itemId) st.sel = { room: roomId, item: null };
      else {
        const r = st.plan.rooms.find((x) => x.id === roomId), it = r?.items.find((x) => x.id === itemId);
        const ids = it?.bunch && !single ? bunchOf(r, it.bunch).map((x) => x.id) : [itemId];
        if (more && st.sel?.room === roomId) {
          const now = new Set(picked()), all = ids.every((i) => now.has(i));
          for (const i of ids) { if (all) now.delete(i); else now.add(i); }
          const list = [...now];
          st.sel = list.length ? { room: roomId, item: all ? list.at(-1) : itemId, items: list } : { room: roomId, item: null };
        } else st.sel = { room: roomId, item: itemId, items: ids };
      }
      draw(); st.panel?.refresh();
    },
    // The storey drawn on (-1 cellar, 0 ground, 1 upstairs), and stairs between them.
    storey: (n) => { st.storey = n === 1 || n === -1 ? n : 0; st.sel = null; st.placing = null; draw(); st.panel?.refresh(); },
    stairs: (dir) => { st.placing = st.placing === dir ? null : dir; st.sel = null; draw(); st.panel?.refresh(); },
    turnStairs: () => { const id = st.sel?.stairs; if (id) change(withStairsTurned(st.plan, id)); },
    lengthStairs: () => { const id = st.sel?.stairs; if (!id) return; const next = withStairsLength(st.plan, id); if (next === st.plan) notify('warn', 'Animater: no room for a two-square flight there: it needs two squares in a row inside one room on both storeys.'); else change(next); },
    removeStairs: () => { const id = st.sel?.stairs; if (id) { st.sel = null; change(withoutStairs(st.plan, id)); } },
    kind: (k) => { const r = room(); if (r) change(withKind(st.plan, r.id, k, { refurnish: !r.items.length, seed: Date.now() % 9973 })); },
    // Its own floor ("" its building's again; "own:<url>" one of the GM's ground pictures).
    floor: (v) => { const r = room(); if (r) change(withRoomFloor(st.plan, r.id, v)); },
    refurnish: () => { const r = room(); if (r) { st.sel.item = null; change(withKind(st.plan, r.id, r.kind, { refurnish: true, seed: Date.now() % 9973 })); } },
    removeRoom: () => { const r = room(); if (r) { st.sel = null; change(withoutRoom(st.plan, r.id)); } },
    addItem: (what) => { const r = room(); if (!r) return; const { plan, id } = withItemAdded(st.plan, r.id, what); if (id) { st.sel = { room: r.id, item: id }; change(plan); } },
    item: (patch) => { const r = room(); if (r && st.sel.item) change(withItem(st.plan, r.id, st.sel.item, patch)); },
    // (Several picked, or a group, turn together round their middle.)
    turn: () => { const r = room(), ids = picked(); if (r && ids.length) change(withItemsTurned(st.plan, r.id, ids)); },
    removeItem: () => { const r = room(), ids = picked(); if (r && ids.length) { st.sel = { room: r.id, item: null }; change(withoutItems(st.plan, r.id, ids)); } },
    // Piles and groups (room-plan.mjs).
    group: () => { const r = room(); if (!r) return; const { plan, id } = withBunch(st.plan, r.id, picked()); if (id) change(plan); },
    ungroup: () => { const r = room(), it = r?.items.find((x) => x.id === st.sel?.item); if (it?.bunch) change(withoutBunch(st.plan, r.id, it.bunch)); },
    oneOnTop: () => { const r = room(), ids = picked(); if (!r || ids.length !== 1) return; const { plan, id } = withItemCopiedOnTop(st.plan, r.id, ids[0], Date.now() % 9973, sizeOf); if (id) { st.sel = { room: r.id, item: id, items: [id] }; change(plan); } },
    // A thing dropped on another (as a drag lets go over it): moved to it, a little askew, and laid on top.
    dropOn: (roomId, id, onto) => { const r = st.plan.rooms.find((x) => x.id === roomId), o = r?.items.find((x) => x.id === onto); if (!o || id === onto) return; change(withItemOnTop(withItem(st.plan, roomId, id, { fx: o.fx + 0.04, fy: o.fy - 0.03 }), roomId, id, onto, sizeOf)); },
    lift: (by) => { const r = room(), ids = picked(); if (r && ids.length === 1) change(withLift(st.plan, r.id, ids[0], by)); },
    // The GM's own walls read as the plan's rooms; painting puts the plan in their place (and they can be given back).
    readMap: () => { const f = st.found; if (!f?.plan.rooms.length) return; change(f.plan); st.take = { walls: f.walls, roofs: f.roofs, decor: f.decor }; st.takeAt = st.undo.length; st.found = null; st.panel?.refresh(); },
    giveBack: () => void giveBack(),
    undo: () => { const prev = st.undo.pop(); if (prev && st.take && st.undo.length < st.takeAt) { st.take = null; st.found = readScene(scene()); } if (prev) { st.plan = prev; st.dirty = true; if (st.sel && !prev.rooms.some((r) => r.id === st.sel.room)) st.sel = null; draw(); st.panel?.refresh(); } },
    newKind: (k) => { st.newKind = k; st.panel?.refresh(); },
    useFa: (on) => change({ ...st.plan, fa: !!on }),
    useBreak: (on) => change({ ...st.plan, breakable: !!on }),
    mode: (m) => { if (m === 'painted') void paint(); else { st.mode = 'plan'; st.layer.visible = true; draw(); st.panel?.refresh(); } },
    paint: () => void paint({ stay: st.mode === 'plan' }),
    style: () => openStyles(),
    close: () => close(),
  };

  async function giveBack() {
    const s = scene(), DialogV2 = globalThis.foundry?.applications?.api?.DialogV2;
    if (!s?.flags?.[ID]?.planTaken || st?.busy) return;
    const yes = await DialogV2?.confirm?.({ window: { title: 'Give back the painted walls' }, content: '<p>Takes away what the plan painted and puts back the walls you painted yourself, the roofs over them and what you brushed in the rooms, as they were before the plan was read. Changes made in the Plan view since go with it.</p>', rejectClose: false });
    if (!yes || !st) return;
    st.busy = true; st.panel?.refresh();
    try { const back = await builder.giveBack(s); if (back) notify('info', `Animater: gave back your painted map (${back.walls} walls).`); }
    catch (err) { console.warn('Animater | Plan view give back', err); notify('error', 'Animater: the painted walls could not be given back. See the console (F12).'); }
    if (!st) return;
    st.busy = false; st.taken = false; st.undo = []; st.sel = null; st.plan = freshPlan(); st.dirty = true; st.found = readScene(s); draw(); st.panel?.refresh();
  }

  async function paint({ stay = false } = {}) {
    if (st.busy) return;
    if (st.dirty || !scene()?.flags?.[ID]?.roomPlan) {
      st.busy = true; st.panel?.refresh();
      const step = (text) => { if (st) { st.step = text; st.panel?.refresh(); } };
      try { const made = await builder.paintPlan(st.plan, scene(), { onStep: step, take: st.take }); if (made) { st.dirty = false; st.take = null; st.taken = true; if (scene()?.flags?.[ID]?.roomPlanUnpainted) await scene().unsetFlag(ID, 'roomPlanUnpainted'); } }
      catch (err) { console.warn('Animater | Plan view paint', err); notify('error', 'Animater: the plan could not be painted. See the console (F12).'); }
      if (!st) return;
      st.busy = false; st.step = null;
    }
    if (!st) return;
    if (!stay) { st.mode = 'painted'; st.layer.visible = false; }
    st.panel?.refresh();
  }

  // ---- The House styles window, opened from here ---------------------------------------------------------------------
  // (The building the House styles window dresses: the picked room's, else every building of the plan at once.)
  const groupNow = () => room()?.group ?? null;
  const styleNow = () => (groupNow() ? styleOf(st.plan, room()) : st.plan.groups && Object.values(st.plan.groups)[0]?.style) ?? st.plan.style;
  const restyled = (style, styleId) => { const gid = groupNow(), next = withGroup(st.plan, gid, { style, roof: style.roof !== NO_ROOF }); return gid ? next : { ...next, style, styleId }; };
  function openStyles() {
    if (st.styles) { st.styles.close(); st.styles = null; return; }
    st.styles = openHouseStyles({
      mine: mineStore({ notify }),
      // (A style changed from one of ours opens on that one, its changes shown.)
      start: styleNow() ? { ...styleNow(), id: !groupNow() && st.plan.styleId && st.plan.styleId !== 'custom' ? st.plan.styleId : styleNow().id } : null,
      words: { help: groupNow() ? 'Pick a style for the picked room\'s building: its walls, doors, windows, floor and roof. Furniture picks the look of its FA pieces.' : 'Pick a style for every building of the plan (pick a room first to style its building alone). Furniture picks the look of every FA piece.', whole: 'Paint the plan in it', wholeTitle: 'Paint the map from the plan, in this style' },
      onPick: ({ style, styleId }) => change(restyled(style, styleId)),
      onWhole: (style, styleId) => { change(restyled(style, styleId)); void paint({ stay: st.mode === 'plan' }); },
      onClose: () => { st.styles?.close(); st.styles = null; },
      furnishThumb: (part, id) => {
        const t = st.things.length ? faFind(st.things, SAMPLE[part]) : null;
        if (!t) return null;
        const want = { ...(styleNow()?.furnish ?? {}), [part]: id };
        return fa.thumb(faVariant(t, want));
      },
      fa: faNexusOn() ? faStyles(fa, () => st?.styles?.refresh()) : null,
      ownArt: ownArt(),
    });
    st.styles.el.classList.add('an-hs-beside-plan');
  }

  // ---- Drawing ------------------------------------------------------------------------------------------------------
  function draw() {
    if (!st?.layer) return;
    const PIXI = globalThis.PIXI, plan = view(), g = plan.grid, X = (v) => plan.ox + v * g, Y = (v) => plan.oy + v * g;
    const L = st.layer;
    st.drawnAt = zoom();
    for (const c of L.removeChildren()) c.destroy({ children: true });
    const paper = new PIXI.Graphics();
    paper.beginFill(0x2b2723, 0.94).drawRect(X(0), Y(0), plan.cols * g, plan.rows * g).endFill();
    paper.lineStyle(1, 0x4a443c, 0.5);
    for (let c = 0; c <= plan.cols; c++) paper.moveTo(X(c), Y(0)).lineTo(X(c), Y(plan.rows));
    for (let r = 0; r <= plan.rows; r++) paper.moveTo(X(0), Y(r)).lineTo(X(plan.cols), Y(r));
    L.addChild(paper);
    // (Words are kept the same size on screen at any zoom: a font size in pixels over the zoom.)
    const z = zoom(), px = (n) => n / z, font = { fontFamily: 'Signika, sans-serif' };
    // Upstairs or in the cellar, the ground storey's rooms show beneath, dashed, so a room is drawn inside its walls.
    if (st.storey) {
      const under = new PIXI.Graphics(), dash = (x0, y0, x1, y1) => { const len = Math.hypot(x1 - x0, y1 - y0), n = Math.max(1, Math.floor(len / px(12))); for (let i = 0; i < n; i += 2) { const a = i / n, b = Math.min(1, (i + 1) / n); under.moveTo(x0 + (x1 - x0) * a, y0 + (y1 - y0) * a).lineTo(x0 + (x1 - x0) * b, y0 + (y1 - y0) * b); } };
      for (const r of onStorey(st.plan, 0).rooms) {
        under.lineStyle(0).beginFill(0x8a7f70, 0.16).drawRect(X(r.x), Y(r.y), r.w * g, r.h * g).endFill();
        under.lineStyle(px(2), 0xb8ab96, 0.8);
        dash(X(r.x), Y(r.y), X(r.x + r.w), Y(r.y)); dash(X(r.x + r.w), Y(r.y), X(r.x + r.w), Y(r.y + r.h)); dash(X(r.x + r.w), Y(r.y + r.h), X(r.x), Y(r.y + r.h)); dash(X(r.x), Y(r.y + r.h), X(r.x), Y(r.y));
      }
      L.addChild(under);
    }
    const rooms = new PIXI.Graphics(), itemWords = new PIXI.Container(), roomWords = new PIXI.Container();
    for (const r of plan.rooms) {
      rooms.beginFill(hex(PLAN_KINDS[r.kind]?.tint ?? '#ddd'), 1).drawRect(X(r.x), Y(r.y), r.w * g, r.h * g).endFill();
      // (One left hanging past the ground rooms, when a ground room was moved from under it, is washed red.)
      if (r.storey && !standsOver(st.plan, r)) rooms.beginFill(0xc04030, 0.35).drawRect(X(r.x), Y(r.y), r.w * g, r.h * g).endFill();
      if (st.sel?.room === r.id) rooms.lineStyle(px(3), 0xe8a33a, 1).drawRect(X(r.x) + px(2), Y(r.y) + px(2), r.w * g - px(4), r.h * g - px(4)).lineStyle(0);
    }
    L.addChild(rooms);
    // The things, the biggest first so the small ones lie on top. An FA piece is drawn as itself, the size it is painted
    // and turned the way it faces, its name and look always on a tab over it (Roi: "do we even need plan mode if we show
    // it exactly like painted?", then the mock without cards, names always on). A thing with no FA piece keeps a card,
    // and a big flat one of those (a rug of ours) only a pale patch, so the room still reads.
    const things = new PIXI.Graphics(), pics = new PIXI.Container(), marks = new PIXI.Graphics(), list = [];
    for (const r of plan.rooms) for (const it of r.items) {
      const b = itemBox(r, it, sizeOf(it, r)), across = Math.abs(Math.round(b.turn / (Math.PI / 2))) % 2 === 1;
      list.push({ r, it, b, across, w: Math.max(0.5, across ? b.h : b.w) * g, h: Math.max(0.5, across ? b.w : b.h) * g });
    }
    list.sort((p, q) => (p.it.lift ?? 0) - (q.it.lift ?? 0) || q.w * q.h - p.w * p.h);
    const chosen = new Set(picked());
    // A dark tab of words in colours ([text, colour] each), the same size on screen at any zoom.
    const chipOf = (parts, strong = false) => {
      const chip = new PIXI.Container(), pad = px(5), gap = px(4), words = parts.map(([t, fill]) => new PIXI.Text(t, { ...font, fontSize: px(11), fill }));
      const cw = words.reduce((a, t) => a + t.width, 0) + gap * (words.length - 1) + pad * 2, ch = Math.max(...words.map((t) => t.height)) + px(2);
      chip.addChild(new PIXI.Graphics().beginFill(0x2b2723, strong ? 0.97 : 0.88).drawRoundedRect(-cw / 2, -ch / 2, cw, ch, px(4)).endFill());
      let x = -cw / 2 + pad;
      for (const t of words) { t.anchor.set(0, 0.5); t.position.set(x, 0); x += t.width + gap; chip.addChild(t); }
      return chip;
    };
    // Which way it faces: a small arrow at its front edge, turning with it, so a quarter turn shows even on a square
    // thing (Roi: "rotating doesnt actually rotates...").
    const faceArrow = (gfx, b, w, h, inset, colour) => {
      const a = (b.turn ?? 0) + Math.PI / 2, dx = Math.cos(a), dy = Math.sin(a), reach = Math.abs(dx) * (w / 2 - inset) + Math.abs(dy) * (h / 2 - inset) - px(4);
      const tip = Math.max(px(4), Math.min(px(9), Math.min(w, h) * 0.18)), cx = X(b.x) + dx * reach, cy = Y(b.y) + dy * reach;
      gfx.lineStyle(0).beginFill(colour, 0.9).drawPolygon([cx, cy, cx - dx * tip - dy * tip * 0.7, cy - dy * tip + dx * tip * 0.7, cx - dx * tip + dy * tip * 0.7, cy - dy * tip - dx * tip * 0.7]).endFill();
    };
    for (const { r, it, b, across, w, h } of list) {
      const on = chosen.has(it.id) && st.sel?.room === r.id, flat = w * h >= 6 * g * g || !!DECOR_KINDS[it.what]?.flat;
      const inset = Math.min(px(3), w * 0.1), x0 = X(b.x) - w / 2 + inset, y0 = Y(b.y) - h / 2 + inset;
      const piece = pieceOf(it, r), tex = piece ? thumbTexture(piece.variant) : null;
      if (tex) {
        // (Its picture stretched over the piece's own box, as the tile is painted; a soft shadow under it.)
        const uw = across ? h : w, uh = across ? w : h, shade = new PIXI.Sprite(tex), pic = new PIXI.Sprite(tex);
        for (const sp of [shade, pic]) { sp.anchor.set(0.5); sp.rotation = b.turn ?? 0; }
        pic.position.set(X(b.x), Y(b.y)); shade.position.set(X(b.x) + px(1.5), Y(b.y) + px(2.5)); shade.tint = 0x000000; shade.alpha = 0.32;
        const fit = () => { const tw = tex.width || 1, th = tex.height || 1; for (const sp of [shade, pic]) if (!sp.destroyed) sp.scale.set(uw / tw, uh / th); };
        fit();
        if (!tex.valid) tex.baseTexture?.once?.('loaded', fit);
        pics.addChild(shade, pic);
        if (on) { marks.lineStyle(px(3), 0xe8a33a, 1).beginFill(0xe8a33a, 0.1).drawRoundedRect(x0, y0, w - inset * 2, h - inset * 2, px(6)).endFill(); faceArrow(marks, b, w, h, inset, 0xe8a33a); }
        if (st.drag?.dropOn === it.id) marks.lineStyle(px(3), 0x7fc0ff, 1).drawRoundedRect(x0 - px(2), y0 - px(2), w - inset * 2 + px(4), h - inset * 2 + px(4), px(6));
        // Its name and the look it wears on a dark tab over its top edge (a big flat one, a rug, in its middle). A group
        // has one tab for all of it (drawn below); a loose pile one, on its top thing, saying how many are in it.
        if ((w * z < 14 && !on) || it.bunch) continue;
        const loose = (o) => !o.bunch;
        // (Hidden only under a thing standing on it, its middle over it: one leaning over its edge from the next pile
        // leaves its tab. A pile is as high as its top thing is lifted; seen live, a count of all it touched said "pile
        // of 7" for three crates and a barrel beside a table on a rug.)
        const half = [w / 2, h / 2], overIt = (o) => { const c = itemBox(r, o, sizeOf(o, r)); return Math.abs(c.x - b.x) * g < half[0] && Math.abs(c.y - b.y) * g < half[1]; };
        if (itemsOn(r, it, sizeOf).some((o) => loose(o) && overIt(o))) continue;
        const pile = (it.lift ?? 0) + 1;
        const chip = chipOf([[itemName(it), 0xfff6e0], [faLookName(piece.key), 0xe8a33a], ...(pile > 1 ? [[`pile of ${pile}`, 0x9fd0ff]] : [])], on);
        chip.position.set(X(b.x), flat ? Y(b.y) : Y(b.y) - h / 2 - chip.height / 2 + px(2));
        itemWords.addChild(chip);
        continue;
      }
      if (flat && !on) things.lineStyle(px(1), 0x8a7a62, 0.6).beginFill(0xf4ead4, 0.28).drawRoundedRect(x0, y0, w - inset * 2, h - inset * 2, px(6)).endFill();
      else things.lineStyle(on ? px(3) : px(1.5), on ? 0xe8a33a : 0x5a4a36, 1).beginFill(0xece2cc, 0.95).drawRoundedRect(x0, y0, w - inset * 2, h - inset * 2, px(6)).endFill();
      if (!flat || on) faceArrow(things, b, w, h, inset, on ? 0xe8a33a : 0x5a4a36);
      if (!on && (flat || w * z < 40 || h * z < 18)) continue;
      const t = new PIXI.Text(itemName(it), { ...font, fontSize: px(11), fill: 0x3a2e22, align: 'center', wordWrap: true, wordWrapWidth: Math.max(px(50), w - px(6)) });
      t.anchor.set(0.5); t.position.set(X(b.x), Y(b.y)); itemWords.addChild(t);
    }
    // Each group: a thin line round it (gold when picked) and one tab, "Pile of crates · 3 things".
    for (const r of plan.rooms) for (const bunch of new Set(r.items.map((it) => it.bunch).filter(Boolean))) {
      const mine = bunchOf(r, bunch), boxes = mine.map((it) => { const b = itemBox(r, it, sizeOf(it, r)), a = Math.abs(Math.round(b.turn / (Math.PI / 2))) % 2 === 1; return { x: b.x, y: b.y, hw: (a ? b.h : b.w) / 2, hh: (a ? b.w : b.h) / 2 }; });
      const m = 0.12, x0 = Math.min(...boxes.map((b) => b.x - b.hw)) - m, x1 = Math.max(...boxes.map((b) => b.x + b.hw)) + m, y0 = Math.min(...boxes.map((b) => b.y - b.hh)) - m, y1 = Math.max(...boxes.map((b) => b.y + b.hh)) + m;
      const all = st.sel?.room === r.id && mine.every((it) => chosen.has(it.id));
      marks.lineStyle(all ? px(2.5) : px(1.5), all ? 0xe8a33a : 0x3a2e22, all ? 1 : 0.55).drawRoundedRect(X(x0), Y(y0), (x1 - x0) * g, (y1 - y0) * g, px(8));
      const names = [...new Set(mine.map(itemName))];
      const chip = chipOf([[names.length === 1 ? `Pile of ${names[0].toLowerCase()}` : 'Group', 0xfff6e0], [`${mine.length} things`, 0xe8a33a]], all);
      chip.position.set(X((x0 + x1) / 2), Y(y0) - chip.height / 2 + px(2));
      itemWords.addChild(chip);
    }
    L.addChild(things, pics, marks);
    // The rooms' names on top of everything, each on a dark tab along its room's top.
    const tabs = new PIXI.Graphics();
    for (const r of plan.rooms) {
      const t = new PIXI.Text(r.label ?? PLAN_KINDS[r.kind]?.label ?? r.kind, { ...font, fontSize: px(13), fontWeight: '700', fill: 0xfff6e0 });
      if (t.width > r.w * g - px(8)) { t.destroy(); continue; }
      t.anchor.set(0.5, 0); t.position.set(X(r.x + r.w / 2), Y(r.y) + px(6));
      tabs.beginFill(st.sel?.room === r.id ? 0x7a5420 : 0x2b2723, 0.82).drawRoundedRect(t.x - t.width / 2 - px(6), t.y - px(2), t.width + px(12), t.height + px(4), px(5)).endFill();
      roomWords.addChild(t);
    }
    // The walls: rock walls thick and dark, doors a leaf across a gap, archways open with their jambs.
    const walls = new PIXI.Graphics();
    for (const run of wallRuns(plan)) {
      const [x0, y0, x1, y1] = run.vert ? [X(run.at), Y(run.s0), X(run.at), Y(run.s1)] : [X(run.s0), Y(run.at), X(run.s1), Y(run.at)];
      if (run.kind === 'door') {
        walls.lineStyle(Math.max(px(4), g * 0.08), run.key?.startsWith('o:') ? 0x7a3a1a : 0x8a5a2a, 1).moveTo(x0, y0).lineTo(x1, y1);
        walls.lineStyle(px(2), 0xd8c8a8, 1).drawCircle((x0 + x1) / 2, (y0 + y1) / 2, g * 0.08);
      } else if (run.kind === 'window') {
        // A window: its frame dark at either end, the glass pale between, as a window is drawn on a plan.
        const t = Math.max(px(5), g * 0.12);
        walls.lineStyle(t, 0x1e1a16, 1).moveTo(x0, y0).lineTo(x1, y1);
        walls.lineStyle(Math.max(px(2), t * 0.45), 0xbcd8e8, 1).moveTo(x0 + (x1 - x0) * 0.08, y0 + (y1 - y0) * 0.08).lineTo(x1 - (x1 - x0) * 0.08, y1 - (y1 - y0) * 0.08);
      } else walls.lineStyle(Math.max(px(5), g * 0.12), 0x1e1a16, 1).moveTo(x0, y0).lineTo(x1, y1);
    }
    for (const s of sharedWalls(plan)) if (s.door.kind === 'open') {
      walls.lineStyle(px(2), 0x1e1a16, 0.6);
      for (let a = s.s0; a < s.s1; a += 0.3) { const b = Math.min(s.s1, a + 0.15); if (s.vert) walls.moveTo(X(s.at), Y(a)).lineTo(X(s.at), Y(b)); else walls.moveTo(X(a), Y(s.at)).lineTo(X(b), Y(s.at)); }
    }
    // Stairs: treads across their squares (one, or two for a long flight) and which way they go; the picked ones ringed.
    const stairs = new PIXI.Graphics(), stairWords = new PIXI.Container();
    for (const sx of stairsOn(st.plan, st.storey)) {
      const on = st.sel?.stairs === sx.id, box = stairBox(sx), x0 = X(box.x), y0 = Y(box.y), bw = box.w * g, bh = box.h * g, inset = g * 0.08;
      stairs.lineStyle(on ? px(3) : px(1.5), on ? 0xe8a33a : 0x3a2a18, 1).beginFill(0xa8875a, 0.95).drawRect(x0 + inset, y0 + inset, bw - inset * 2, bh - inset * 2).endFill();
      stairs.lineStyle(px(1.5), 0x5a4026, 0.9);
      // (Treads across the way they rise; turned, they run the other way. Six to a square.)
      const across = (sx.turn ?? 0) % 2 === 1, n = 6 * (sx.len === 2 ? 2 : 1);
      for (let i = 1; i < n; i++) { if (across) { const a = inset + ((bw - inset * 2) * i) / n; stairs.moveTo(x0 + a, y0 + inset).lineTo(x0 + a, y0 + bh - inset); } else { const a = inset + ((bh - inset * 2) * i) / n; stairs.moveTo(x0 + inset, y0 + a).lineTo(x0 + bw - inset, y0 + a); } }
      const goes = st.storey ? (st.storey === 1 ? '↓' : '↑') : sx.to === 1 ? '↑' : '↓';
      const t = new PIXI.Text(goes, { ...font, fontSize: px(18), fontWeight: '700', fill: 0xfff6e0, stroke: 0x2b2723, strokeThickness: px(3) });
      t.anchor.set(0.5); t.position.set(x0 + bw / 2, y0 + bh / 2); t.rotation = ((sx.turn ?? 0) * Math.PI) / 2; stairWords.addChild(t);
    }
    L.addChild(walls, stairs, itemWords, tabs, roomWords, stairWords);
    // What is being drawn: a new room's box, red where it would not fit.
    if (st.drag?.type === 'new' && st.drag.box) {
      const b = st.drag.box, ok = st.drag.ok, ghost = new PIXI.Graphics();
      ghost.lineStyle(3, ok ? 0xe8a33a : 0xc04030, 1).beginFill(ok ? 0xe8a33a : 0xc04030, 0.18).drawRect(X(b.x), Y(b.y), b.w * g, b.h * g).endFill();
      L.addChild(ghost);
    }
  }

  // ---- The pointer --------------------------------------------------------------------------------------------------
  const snap = (v) => Math.round(v);
  function down(e) {
    if (st.mode !== 'plan' || e.button !== 0) return;
    e.stopPropagation();
    const p = toSq(e.getLocalPosition(st.layer));
    // Placing stairs: the square clicked, where there is a room on both storeys (from the ground: up or down; from
    // above or below: back to the ground).
    if (st.placing) {
      const to = st.storey || (st.placing === 'up' ? 1 : -1), made = withStairs(st.plan, p.x, p.y, to);
      if (made.id) { st.placing = null; st.sel = { stairs: made.id }; change(made.plan); }
      else notify('warn', `Animater: stairs ${to === 1 ? 'up' : 'down'} need a room there on the ground storey and ${to === 1 ? 'upstairs' : 'in the cellar'}.`);
      return;
    }
    const stairs = stairsAt(st.plan, p.x, p.y, st.storey);
    if (stairs) { st.sel = { stairs: stairs.id }; st.drag = { type: 'stairs', id: stairs.id, from: p, start: st.plan, moved: false }; draw(); st.panel?.refresh(); return; }
    const hit = hitAt(view(), p.x, p.y, reach());
    st.drag = { ...hit, from: p, start: st.plan, moved: false, wasPicked: !!hit.room && st.sel?.room === hit.room.id && !st.sel?.item };
    if (hit.type === 'item') {
      // (On one of several already picked, they stay picked so they can be dragged together; a click alone picks it.)
      const ids = picked();
      if (e.shiftKey) act.select(hit.room.id, hit.item.id, { more: true });
      else if (e.detail >= 2) act.select(hit.room.id, hit.item.id, { single: true });
      else if (ids.length > 1 && st.sel?.room === hit.room.id && ids.includes(hit.item.id)) st.drag.keepPick = true;
      else act.select(hit.room.id, hit.item.id);
    }
    else if (hit.type === 'room' || hit.type === 'edge') act.select(hit.room.id);
    else if (hit.type === 'bare') { st.sel = null; st.panel?.refresh(); }
  }
  function move(e) {
    const d = st?.drag;
    if (!d) { if (st?.mode === 'plan') hover(e); return; }
    const p = toSq(e.getLocalPosition(st.layer)), dx = p.x - d.from.x, dy = p.y - d.from.y;
    if (!d.moved && Math.hypot(dx, dy) < 0.15) return;
    d.moved = true;
    const base = d.start;
    // (Stairs go by whole squares from where they were, whichever of a long flight's squares was taken hold of.)
    if (d.type === 'stairs') { const s0 = (base.stairs ?? []).find((x) => x.id === d.id); if (s0) swap(withStairsMoved(base, d.id, s0.x + Math.round(dx), s0.y + Math.round(dy))); return; }
    if (d.type === 'room') { const r = base.rooms.find((x) => x.id === d.room.id), next = withRoom(base, r.id, { x: r.x + snap(dx), y: r.y + snap(dy) }); if (next) swap(next); }
    else if (d.type === 'edge') { const r = base.rooms.find((x) => x.id === d.room.id), next = withRoom(base, r.id, resized(r, d.edges, snap(dx), snap(dy))); if (next) swap(next); }
    else if (d.type === 'item') {
      const r = base.rooms.find((x) => x.id === d.room.id), ids = picked();
      if (!r || !ids.includes(d.item.id)) return;
      if (ids.length > 1) { swap(withItemsMoved(base, r.id, ids, dx, dy)); return; }
      const next = withItem(base, r.id, d.item.id, { fx: Math.min(1, Math.max(0, (p.x - r.x) / r.w)), fy: Math.min(1, Math.max(0, (p.y - r.y) / r.h)) });
      d.dropOn = dropTarget(next, r.id, d.item.id, p);
      swap(next);
    }
    else if (d.type === 'wall' && d.seg.door.kind === 'door') { const s = d.seg, along = s.vert ? p.y : p.x; swap(withDoorSlid(base, s.key, (along - s.s0) / (s.s1 - s.s0))); }
    else if (d.type === 'opening' && d.opening) { const o = d.opening, r = base.rooms.find((x) => x.id === o.room), [vert, , s0, s1] = sidesOf(r)[o.side]; swap(withOpeningSlid(base, o.id, ((vert ? p.y : p.x) - s0) / (s1 - s0))); }
    else if (d.type === 'bare') {
      const x0 = snap(Math.min(d.from.x, p.x)), y0 = snap(Math.min(d.from.y, p.y)), x1 = snap(Math.max(d.from.x, p.x)), y1 = snap(Math.max(d.from.y, p.y));
      d.type = 'new'; d.box = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
      d.ok = fits(st.plan, { id: '_new', ...d.box, storey: st.storey }); draw();
    } else if (d.type === 'new') {
      const x0 = snap(Math.min(d.from.x, p.x)), y0 = snap(Math.min(d.from.y, p.y)), x1 = snap(Math.max(d.from.x, p.x)), y1 = snap(Math.max(d.from.y, p.y));
      d.box = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }; d.ok = fits(st.plan, { id: '_new', ...d.box, storey: st.storey }); draw();
    }
  }
  // The thing a dragged one would land on: the top of what is under the pointer, not one of its own group.
  function dropTarget(plan, roomId, id, p) {
    const r = plan.rooms.find((x) => x.id === roomId), me = r?.items.find((x) => x.id === id);
    if (!me) return null;
    const under = r.items.filter((o) => o.id !== id && (!me.bunch || o.bunch !== me.bunch)).map((o) => ({ o, b: itemBox(r, o, sizeOf(o, r)) }))
      .filter(({ b }) => { const a = Math.abs(Math.round(b.turn / (Math.PI / 2))) % 2 === 1, hw = (a ? b.h : b.w) / 2, hh = (a ? b.w : b.h) / 2; return Math.abs(p.x - b.x) < hw && Math.abs(p.y - b.y) < hh; })
      .sort((x, y) => (y.o.lift ?? 0) - (x.o.lift ?? 0));
    return under[0]?.o.id ?? null;
  }
  // (While dragging, the plan changes on screen only; the change is kept once, when the button comes up.)
  const swap = (next) => { st.plan = next; draw(); };
  function up() {
    const d = st?.drag;
    if (!d) return;
    st.drag = null;
    if (d.type === 'wall' && !d.moved) { st.plan = d.start; change(withDoorTurned(d.start, d.seg.key)); return; }
    // A click on a window makes it a door, on a door takes it away; a click on an outside wall of the picked room
    // puts a window in it there.
    if (d.type === 'opening' && !d.moved && d.opening) { st.plan = d.start; change(withOpeningTurned(d.start, d.opening.id)); return; }
    if (d.type === 'edge' && !d.moved && d.wasPicked) {
      const sides = Object.keys(d.edges).filter((k) => d.edges[k]);
      if (sides.length === 1) { const side = sides[0], made = withOpeningAt(d.start, d.room.id, side, side === 'n' || side === 's' ? d.from.x : d.from.y); if (made.id) { st.plan = d.start; change(made.plan); return; } }
    }
    // A thing let go over another goes on top of its pile; let go over nothing, it is back on the floor.
    if (d.type === 'item' && d.moved && picked().length === 1) {
      const it = st.plan.rooms.find((r) => r.id === d.room.id)?.items.find((x) => x.id === d.item.id);
      let next = st.plan;
      if (d.dropOn) next = withItemOnTop(next, d.room.id, d.item.id, d.dropOn, sizeOf);
      else if (it?.lift && !itemsUnder(next.rooms.find((r) => r.id === d.room.id), it, sizeOf).length) next = withItemOnTop(next, d.room.id, d.item.id, null, sizeOf);
      st.plan = d.start; change(next); return;
    }
    if (d.type === 'item' && !d.moved && d.keepPick) { act.select(d.room.id, d.item.id); return; }
    if (d.type === 'new') { const next = d.ok ? withNewRoom(d.start, d.box, st.newKind, Date.now() % 9973, { storey: st.storey }) : null; st.plan = d.start; if (next) { st.sel = { room: next.rooms.at(-1).id, item: null }; change(next); } else draw(); return; }
    if (d.moved && st.plan !== d.start) { const next = st.plan; st.plan = d.start; change(next); return; }
    draw();
  }
  function hover(e) {
    const p = toSq(e.getLocalPosition(st.layer)), hit = hitAt(view(), p.x, p.y, reach());
    const e2 = hit.edges ?? {};
    if (st.placing || stairsAt(st.plan, p.x, p.y, st.storey)) { st.layer.cursor = st.placing ? 'cell' : 'move'; return; }
    st.layer.cursor = hit.type === 'wall' ? 'pointer' : hit.type === 'item' || hit.type === 'room' ? 'move' : hit.type === 'opening' ? 'pointer' : hit.type === 'edge' ? ((e2.n || e2.s) && (e2.e || e2.w) ? ((e2.n && e2.w) || (e2.s && e2.e) ? 'nwse-resize' : 'nesw-resize') : e2.n || e2.s ? 'ns-resize' : 'ew-resize') : 'crosshair';
  }
  function key(e) {
    if (!st || e.target?.closest?.('input, textarea, select, [contenteditable]')) return;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); e.stopPropagation(); act.undo(); return; }
    if (st.mode !== 'plan') return;
    if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); e.stopPropagation(); if (st.sel?.stairs) act.removeStairs(); else if (st.sel?.item) act.removeItem(); else if (st.sel?.room) act.removeRoom(); }
    else if (e.key === 'Escape') { e.stopPropagation(); if (st.placing) act.stairs(st.placing); else if (st.sel) act.select(null); else close(); }
  }

  // ---- Open and close -----------------------------------------------------------------------------------------------
  async function open() {
    const s = scene(), canvas = globalThis.canvas;
    if (st) { close(); return; }
    if (!s || globalThis.game?.user?.isGM !== true || !canvas?.ready) return;
    const kept = s.flags?.[ID]?.roomPlan;
    const take = kept ? s.flags?.[ID]?.roomPlanTake ?? null : null, found = kept ? null : readScene(s);
    st = { take, takeAt: 0, found: found?.plan.rooms.length ? found : null, taken: !!s.flags?.[ID]?.planTaken, plan: kept ? cleanPlan(kept) : freshPlan(), sel: null, mode: 'plan', dirty: !kept || !!s.flags?.[ID]?.roomPlanUnpainted || roofsStale(cleanPlan(kept), s.flags?.[ID]?.roofs ?? [], roofsGone(s.flags?.[ID]?.planRoofsLaid, s.flags?.[ID]?.roofs ?? [], s.flags?.[ID]?.planRoofsGone)), busy: false, undo: [], drag: null, things: [], newKind: 'storeroom', storey: 0, placing: null, panel: null, styles: null, layer: null };
    const PIXI = globalThis.PIXI, layer = new PIXI.Container();
    layer.eventMode = 'static'; layer.sortableChildren = false; layer.zIndex = 10000;
    const r = canvas.dimensions.sceneRect; layer.hitArea = new PIXI.Rectangle(r.x, r.y, r.width, r.height);
    layer.on('pointerdown', down); layer.on('globalpointermove', move); layer.on('pointerup', up); layer.on('pointerupoutside', up);
    canvas.interface.addChild(layer); st.layer = layer;
    st.key = key; globalThis.addEventListener('keydown', key, true);
    st.panel = openPlanPanel({ get: () => ({ ...st, faOn: faNexusOn(), grounds: (() => { try { return ownArt()?.list?.('ground') ?? []; } catch { return []; } })(), styleName: (groupNow() ? styleNow()?.name : Object.keys(st.plan.groups ?? {}).length > 1 ? 'Every building' : styleNow()?.name) ?? 'No style' }), act, thumb: (v) => fa.thumb(v), pieceOf });
    draw();
    {
      const mine = st, at = (x, y) => { const p = globalThis.canvas?.stage?.worldTransform?.apply?.({ x: mine.plan.ox + x * mine.plan.grid, y: mine.plan.oy + y * mine.plan.grid }); return p ? { x: p.x, y: p.y } : null; };
      const roomOf = (id) => mine.plan.rooms.find((r) => r.id === id) ?? null;
      live = {
        act, close, plan: () => mine.plan, sel: () => mine.sel, mode: () => mine.mode, busy: () => mine.busy, open: () => st === mine,
        roomAt: (id) => { const r = roomOf(id); return r ? at(r.x + r.w / 2, r.y + r.h / 2) : null; },
        // A spot on the room's bare floor for a thing of `what` (fx, fy), the nearest the middle; null when none.
        freeAt: (roomId, what) => {
          const r = roomOf(roomId); if (!r) return null;
          const ext = (b) => { const a = Math.abs(Math.round(b.turn / (Math.PI / 2))) % 2 === 1; return { x: b.x, y: b.y, hw: (a ? b.h : b.w) / 2, hh: (a ? b.w : b.h) / 2 }; };
          const taken = r.items.filter((it) => !DECOR_KINDS[it.what]?.flat).map((it) => ext(itemBox(r, it, sizeOf(it, r))));
          const spots = [];
          for (let fy = 0.15; fy <= 0.86; fy += 0.07) for (let fx = 0.12; fx <= 0.89; fx += 0.06) spots.push({ fx, fy });
          spots.sort((a, b) => Math.hypot(a.fx - 0.5, a.fy - 0.5) - Math.hypot(b.fx - 0.5, b.fy - 0.5));
          for (const p of spots) {
            const it = { id: '?', what, fx: p.fx, fy: p.fy, turn: 0 }, b = ext(itemBox(r, it, sizeOf(it, r)));
            if (taken.every((t) => Math.abs(t.x - b.x) >= t.hw + b.hw + 0.35 || Math.abs(t.y - b.y) >= t.hh + b.hh + 0.35)) return p;
          }
          return null;
        },
        itemAt: (roomId, id) => { const r = roomOf(roomId), it = r?.items.find((x) => x.id === id); if (!it) return null; const b = itemBox(r, it, sizeOf(it, r)); return at(b.x, b.y); },
      };
    }
    if (faNexusOn()) {
      const step = (text) => { if (st && !st.busy) { st.step = text; st.panel?.refresh(); } };
      fa.catalogue({ onStep: step }).then((things) => { if (!st) return; st.things = things; if (!st.busy) st.step = null; pieces.clear(); draw(); st.panel?.refresh(); });
    }
    st.hook = globalThis.Hooks?.on?.('canvasTearDown', () => close());
    st.drawnAt = zoom();
    st.panHook = globalThis.Hooks?.on?.('canvasPan', () => { if (st && st.mode === 'plan' && Math.abs(zoom() / st.drawnAt - 1) > 0.08) draw(); });
  }
  function close() {
    if (!st) return;
    const s = scene(), was = st;
    st = null;
    if (live?.close === close) live = null;
    globalThis.removeEventListener('keydown', was.key, true);
    if (was.hook != null) globalThis.Hooks?.off?.('canvasTearDown', was.hook);
    if (was.panHook != null) globalThis.Hooks?.off?.('canvasPan', was.panHook);
    was.layer?.parent?.removeChild(was.layer); was.layer?.destroy({ children: true });
    was.panel?.close(); was.styles?.close();
    // (A plan changed and not painted is kept, so the next Plan view opens on it; the map is as it was painted.)
    // (And, for one read from the GM's walls and not painted yet, what it is to take over when it is.)
    if (was.dirty && s && was.plan.rooms.length) void (async () => { for (const k of ['roomPlan', 'roomPlanTake']) if (s.flags?.[ID]?.[k]) await s.unsetFlag(ID, k); await s.update({ [`flags.${ID}.roomPlan`]: was.plan, [`flags.${ID}.roomPlanUnpainted`]: true, ...(was.take ? { [`flags.${ID}.roomPlanTake`]: was.take } : {}) }); })().catch(() => {});
  }

  return { open, close, isOpen: () => !!st };
}
