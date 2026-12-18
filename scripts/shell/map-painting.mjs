// The Map painting bar and the strokes it lays: floors, decorations, structures and heights.
//
// This is the shell for map making — the pointer, the ghost under it, the undo stack and the writes to the scene —
// lifted out of main.mjs, which had grown to twenty thousand lines of every feature at once. The bar itself is
// ui/decor-brush-bar.mjs and the thinking is in the engines; what is here is the hand that holds them.
//
// Everything it needs from the rest of the module arrives in `ctx`, so what map making depends on is a list you can
// read rather than a file you have to search.

import { ID } from "../core/model.mjs";
import { quietSave } from "../engines/props/quiet-writes.mjs";
import { readDecorBroken, carryDecorBroken } from "../engines/props/decor-break.mjs";
import { DOOR_KINDS, doorFor, doorwaySpan } from "../engines/motion/door-paint.mjs";
import { roomAt, roofsOf, under as underRoof } from "../engines/motion/roof-looks.mjs";
import { buildingAt as buildingPlanAt, roomCells, roomOutline } from "../engines/motion/building-plan.mjs";
import { rectRoom, roundRoom } from "../engines/motion/room-shapes.mjs";
import { DRESSING_COLOURS_MOST } from "../engines/motion/holiday-dressing.mjs";
import { ROOF_IDS, ROOF_FORM_IDS, roofFor, formFits } from "../engines/motion/roof-paint.mjs";
import { artName, artSuits, cardAsset, ownArtAs, ownArtList, stampOwn, weathersAs, withOwnArt, withoutOwnArt } from "../engines/mapbuild/own-art.mjs";
import { cutPixels, liftMask, liftPlaces, liftTileData, maskBox, roomyBox } from "../engines/mapbuild/map-lift.mjs";
import { WINDOW_ART, windowFor } from "../engines/motion/window-paint.mjs";
import { alongStretch } from "../engines/motion/wall-looks.mjs";
import { WALL_MATERIAL_CHOICES, WALL_MATERIAL_IDS, WALL_THICK, WALL_LIFT, smoothRun } from "../engines/motion/wall-paint.mjs";
import { WATER_KINDS } from "../engines/motion/region-steps.mjs";
import { colourAt as floorColourAt, dabCells as floorDabCells, planFloorStroke, floorRegionName, modelMaskFor, hoverLine as floorHoverLine, blankMap } from "../engines/regions/floor-brush.mjs";
import { toRegionData as floorRegionData, floorColour as floorTint, fitSize as floorFitSize, areaPixels as floorAreaPixels, toCaveRegionData, caveName, caveColour, floorName } from "../engines/regions/floor-detect.mjs";
import { nearbyClicks as smartNearbyClicks, cleanSelection } from "../engines/regions/smart-select.mjs";
import { decorSettings, strokeShapes, decorPlacements, trunkWalls, carryDecor, shapesBox } from "../engines/motion/decor-regions.mjs";
import { openBrushBar, brushChoices, BRUSH_EDGE, BRUSH_SIZE } from "../ui/decor-brush-bar.mjs";
import { edgeTouches, openAt as heightOpenAt, OPEN_EDGES_MOST, nextHeight, rampFromDrag, rampOutline, heightRegionData, rampRegionData, heightsHoverLine, heightName, refitHeights } from "../engines/regions/heights.mjs";
import { DECOR_KINDS, stampDecor, paintDecor } from "../engines/motion/decor-paint.mjs";
import { pathRegion, pathKind, areaRegion, pathUnder, pointAt, legAt } from "../engines/mapbuild/path-lay.mjs";
import { planDocuments, houseFrom } from "../engines/mapbuild/map-plan.mjs";
import { furnishRoom, ROOM_KINDS } from "../engines/mapbuild/furnish.mjs";
import { dressWalls, dressRoofs, dressFloor, floorRegionData as houseFloorData, isBuildingFloor, isRoad, stylesInScene } from "../engines/mapbuild/house-styles.mjs";
import { mineStore } from "./house-styles-store.mjs";
import { openHouseStyles } from "../ui/house-styles-panel.mjs";
import { faStyles, faNexusOn } from "./fa-bridge.mjs";
import { pickable, pickAt, pickBox, movedBy, turnedBy, sizedBy, copiesOf, listAfter, growFor, reachOf, SELECT_TURN, SELECT_GROW, mirroredOver, snappedDrag, prefabOf, prefabRegion, prefabsOf, mapParts, selectionBox, turnTo, sizeTo, scaledAbout } from "../engines/mapbuild/decor-select.mjs";

// The stand-in id a stroke on open ground paints under, until the region it is drawing is actually made.
export const NEW_DECOR_REGION = "animater-decor-new";

export function createMapPainting(ctx) {
  const { openMapBuilder = null, floorLayer, regionsHere, regionAreas, syncDecorations, decorations, decorLook, heightUnits, heightStep, heightsSceneOn, heightsOf, cliffsTopDown, floorTextures, openFloorRegionsTool, paintWallList, wallsOutsideAir, insideWall, leadGM, lifeAfterPaint, hotSetting, bothSettingsOn, pointInPolygon, sunLit } = ctx;

  // The decorations brush: paints decorations by hand, each dab a few within its circle, kept off what already stands there.
  // From a region's Decorations section (Brush) it paints that region's ticked kinds into it. From the Decorations tool in
  // Animater's controls it paints the kinds ticked on its bar (ui/decor-brush-bar.mjs): into the region a stroke starts in, when
  // that one has decorations on, or, starting on open ground, into a new region drawn round the stroke as it goes. Shift-drag
  // rubs out (the scatter leaves those places bare). What a stroke paints shows at once and is saved when it ends.
  // [ and ] make the brush smaller or bigger; right-click or Esc stops.
  let decorBrushing = null;
  // (One layer for the brush's ghost, made once: made afresh on each open, an empty container was left behind every time.)
  const decorBrushRoot = floorLayer("decorBrush");
  // While a stroke paints: its decorations shown again at most every tenth of a second, not on every dab (each built the whole
  // region again: every sprite, its filters and its snow); built whole, snow and canopy too, once the stroke ends.
  let decorBrushSyncAt = 0, decorBrushSyncTimer = null;
  const decorBrushSyncSoon = () => { if (decorBrushSyncTimer) return; const wait = Math.max(0, 100 - (performance.now() - decorBrushSyncAt)); decorBrushSyncTimer = setTimeout(() => { decorBrushSyncTimer = null; decorBrushSyncAt = performance.now(); if (decorBrushing) syncDecorations(); }, wait); };
  // The bar's own bounds, not a second copy of them: the keys and the wheel move the brush by the step its slider uses.
  const DECOR_BRUSH = BRUSH_SIZE;
  const decorBrushTarget = (p) => regionsHere().find((r) => decorSettings(r.flags?.[ID]?.decor) && regionPointIn(p, regionAreas(r)));
  // The GM's own pictures for walls, doors and roofs, kept with the GM (a flag of theirs, as their prefabs are), and the
  // two ways of picking another. In their asset browser: its window is opened on the kind of thing wanted, and the
  // next asset clicked there is taken instead of being set down — read off the card that was clicked, which says its
  // name, where it is kept and its size. Nothing of that module is called but the one thing it offers for opening
  // its window, and if it changes how its cards are marked this stops finding them and the file browser still works.
  const ownArtFor = () => {
    let held = null;
    const now = () => held ?? (held = ownArtList(game.user?.getFlag?.(ID, "ownArt")));
    const keep = (list) => { held = list; try { void game.user?.setFlag?.(ID, "ownArt", list); } catch { /* kept for this sitting */ } };
    const add = (item) => { keep(withOwnArt(now(), item)); return now().find((it) => it.what === item.what && it.url === item.url) ?? null; };
    const browserOn = () => game.modules?.get?.("fa-nexus")?.active === true && typeof globalThis.faNexus?.open === "function";
    const TAB = { wall: "paths", roof: "textures", door: "assets", window: "assets", decor: "assets", ground: "textures", water: "textures" }, FIND = { wall: "Wall", roof: "Roof", door: "Door", window: "Window", decor: "", ground: "", water: "Water" }, NOUN = { wall: "a strip of wall", roof: "roofing", door: "a door leaf", window: "a window", decor: "an asset", ground: "a ground texture", water: "a water texture" };
    const pause = (ms) => new Promise((r) => setTimeout(r, ms));
    const pick = (what) => new Promise((done) => {
      const TYPES = ["pointerdown", "mousedown", "pointerup", "mouseup", "click", "dblclick", "dragstart"], win = () => document.getElementById("fa-nexus-app");
      let over = false, timer = null;
      const end = (item) => { if (over) return; over = true; clearInterval(timer); for (const type of TYPES) document.removeEventListener(type, on, true); document.removeEventListener("keydown", key, true); done(item); };
      const on = (e) => {
        const card = e.target?.closest?.("#fa-nexus-app .fa-nexus-card"); if (!card) return;
        // (Taken here, so the browser does not start setting it down on the map.)
        e.preventDefault(); e.stopImmediatePropagation();
        if (e.type !== "click") return;
        const img = card.querySelector("img"), art = cardAsset({ ...card.dataset }, img?.currentSrc || img?.src || "");
        if (!art) { ui.notifications?.warn("Animater: that one cannot be used here."); return; }
        const fit = artSuits(what, art);
        if (!fit.ok) { ui.notifications?.warn(`Animater: ${fit.why}`); return; }
        if (!art.url) { ui.notifications?.warn("Animater: that one's picture could not be found. Set it down as a tile and pick its file instead."); return; }
        // (An asset pack's pictures are 200 to the square: its longer side says how big it is laid.)
        const item = add({ what, url: art.url, name: art.name, thumb: art.thumb, as: weathersAs(what, what === "decor" ? art.path : `${art.path} ${art.name}`), ...(Math.max(art.width, art.height) > 0 ? { size: Math.max(art.width, art.height) / 200 } : {}) });
        try { void foundry.applications.instances?.get?.("fa-nexus-app")?.close?.(); } catch { /* it stays open */ }
        end(item);
      };
      const key = (e) => { if (e.key === "Escape") { e.stopPropagation(); end(null); } };
      Promise.resolve().then(() => globalThis.faNexus.open()).then(async () => {
        await pause(700);
        try { win()?.querySelector(`.fa-nexus-tab[data-nexus-tab="${TAB[what]}"]`)?.click(); } catch { /* whichever tab it is on */ }
        await pause(500);
        try { const s = win()?.querySelector('input[type="search"], input[placeholder^="Search"]'); if (s && !s.value && FIND[what]) { s.value = FIND[what]; s.dispatchEvent(new Event("input", { bubbles: true })); } } catch { /* unsearched */ }
        if (!win()) { end(null); return; }
        ui.notifications?.info(`Animater: click ${NOUN[what]} in the asset browser to use it here. Esc: not now.`);
        for (const type of TYPES) document.addEventListener(type, on, true);
        document.addEventListener("keydown", key, true);
        timer = setInterval(() => { if (!win()) end(null); }, 500);
      }).catch(() => end(null));
    });
    const file = async (what) => {
      const path = await pickFile(""); if (!path) return null;
      const fit = artSuits(what, { path, name: artName(path) });
      if (!fit.ok) { ui.notifications?.warn(`Animater: ${fit.why}`); return null; }
      return add({ what, url: path, name: artName(path), thumb: path, as: weathersAs(what, path) });
    };
    return { list: (what) => now().filter((it) => it.what === what), browser: browserOn, pick, file, drop: (what, url) => keep(withoutOwnArt(now(), what, url)), as: (what, url, as) => keep(ownArtAs(now(), what, url, as)) };
  };
  // Foundry's own file browser: the path it answers with, or nothing.
  const pickFile = (current = "") => new Promise((done) => { try { const Picker = foundry.applications.apps?.FilePicker?.implementation ?? globalThis.FilePicker; const picker = new Picker({ type: "image", current, callback: (path) => done(path || null) }); picker.addEventListener?.("close", () => done(null), { once: true }); void (picker.browse?.() ?? picker.render?.(true)); } catch { done(null); } });
  const startDecorBrush = (doc = null) => {
    stopDecorBrush();
    if (!canvas?.ready || !game.user?.isGM) return;
    const view = canvas.app.view, ring = new PIXI.Graphics(), grid = () => canvas.grid.size;
    // A ghost of what the next click lays, under the ring, following the pointer and changing as the bar's choices change.
    const ghost = new PIXI.Container(); ghost.eventMode = "none"; ghost.alpha = 0.55;
    // (The ghost lies lit on the floor like the decorations it shows; the ring and the Floors tab's previews sit above the
    // scene's lighting, in canvas.interface, so they show in their own colours at night too.)
    const top = new PIXI.Container(); top.eventMode = "none"; canvas.interface.addChild(top);
    ring.eventMode = "none"; decorBrushRoot().addChild(ghost); top.addChild(ring);
    // (Over the painted roofs, which live in the same layer at 250: a selection's box and handles, a path's line and
    // a wall being drawn have to show on a roofed building too.)
    top.zIndex = 900; try { canvas.interface.sortChildren?.(); } catch { /* sorted on its next frame */ }
    const state = decorBrushing = { id: null, doc: null, brushed: [], erased: [], circles: [], fresh: null, size: DECOR_BRUSH.usual, down: false, last: null, at: null, seed: Date.now() % 1e6, ring, ghost, ghostKey: null, ghostItems: [], ghostSeed: Date.now() % 1e5, bar: null };
    // A region's own brush shows the bar too, with only its place and its ticked kinds; either way it paints one kind at a time.
    const own = doc ? decorSettings(doc.flags?.[ID]?.decor) : null;
    const region = own ? { name: doc.name, where: own.where, kinds: Object.keys(own.kinds).filter((id) => DECOR_KINDS[id] && (DECOR_KINDS[id].set === "both" || DECOR_KINDS[id].set === own.where)) } : null;
    // Map painting: the bar's Floors tab paints floor regions, its Decorations tab decorations (each kind with its own picture).
    const thumbs = new Map(), thumb = (kind) => { if (!thumbs.has(kind)) { let pic = null; try { pic = paintDecor(kind, 7, 48, decorLook({ where: brushChoices().where }))?.canvas ?? null; } catch { /* no picture */ } thumbs.set(kind, pic); } return thumbs.get(kind); };
    // The parts of the map (engines/mapbuild/decor-select.mjs mapParts): every region the map-making tools laid on this
    // level, named so two fences can be told apart. Defined before the bar is opened: the bar draws itself as it opens.
    const partsList = () => { const rect = canvas.dimensions?.sceneRect; return mapParts(regionsHere().map((r) => ({ id: r.id, name: r.name, own: r.flags?.[ID], box: shapesBox(r.shapes ?? []) })), rect ? { x: rect.x, y: rect.y, width: rect.width, height: rect.height } : null); };
    state.bar = openBrushBar({ onClose: () => stopDecorBrush(), onChange: () => { draw(); state.houseWindow?.(); if ((floorsOn() || (heightsOn() && brushChoices().heightMode === "raise")) && modelOn()) void loadSam(); refreshHeights(); refreshStatus(); }, region, thumb,
      onSelectAct: (act) => (act === "fillMap" ? void pathFillMap() : selectAct(act)),
      parts: partsList, onPart: (act, id) => partAct(act, id), first: "select",
      // (The whole-map builder writes to the scene itself; the brush is put away while it does.)
      onBuildMap: openMapBuilder ? () => { stopDecorBrush(); void openMapBuilder(); } : null,
      // (Read straight from the GM's flags: the bar draws itself as it opens, before the rest of the brush is set up.)
      prefabs: () => prefabsOf(game.user?.getFlag?.(ID, "prefabs")).map((p) => `${p.name} (${p.items.length})`),
      onTab: () => { pathClear(); state.houseWindow?.(); selectGhost(false); Object.assign(sl, { picked: [], drag: null, box: null, hover: null, placing: null, part: null, partsKey: null, spin: null, grow: null, over: null }); if (state.float) state.float.hidden = true; if (selectOn()) selectRefresh(); if (floorsOn() || heightsOn()) void readMap(); if (!floorsOn()) hideHover(); refreshHeights(); draw(); refreshStatus(); },
      sceneTicks: { get: () => ({ walls: heightsSceneOn("walls"), shadows: heightsSceneOn("shadows"), topdown: cliffsTopDown() }), set: (key, on) => void canvas.scene?.update(key === "topdown" ? { [`flags.${ID}.cliffView`]: on ? "topdown" : "side" } : { [`flags.${ID}.${key === "walls" ? "cliffWalls" : "heightShadows"}`]: on }) },
      // The feast the GM has called on this scene, with no calendar behind it.
      // The GM's own pictures for walls, doors and roofs (engines/mapbuild/own-art.mjs): kept with the GM, shown as
      // tiles beside our own materials, picked in their asset browser where they have one or from a file.
      ownArt: ownArtFor(),
      // Foundry's own file browser, for a picture of roofing the GM owns: the path it answers with, or nothing.
      pickRoofing: (current = "") => new Promise((done) => { try { const Picker = foundry.applications.apps?.FilePicker?.implementation ?? globalThis.FilePicker; const picker = new Picker({ type: "image", current, callback: (path) => done(path || null) }); picker.addEventListener?.("close", () => done(null), { once: true }); void (picker.browse?.() ?? picker.render?.(true)); } catch { done(null); } }),
      sceneHoliday: { get: () => canvas.scene?.flags?.[ID]?.holiday ?? null, set: (said) => void canvas.scene?.update({ [`flags.${ID}.holiday`]: { on: said?.on === true, colours: (said?.colours ?? []).slice(0, DRESSING_COLOURS_MOST) } }) },
      onUndo: () => { if (!state.down) void undoDecorStep().then(refreshStatus); }, onRedo: () => { if (!state.down) void redoDecorStep().then(refreshStatus); },
      onReadMap: game.settings.get(ID, "experimentalWaterRegions") === true ? () => { stopDecorBrush(); void openFloorRegionsTool(); } : null });
    const sizeNow = () => brushChoices().size;
    const at = (e) => { const p = canvas.canvasCoordinatesFromClient?.({ x: e.clientX, y: e.clientY }) ?? canvas.stage.toLocal({ x: e.clientX, y: e.clientY }); return { x: p.x, y: p.y }; };
    // Floors (engines/regions/floor-brush.mjs): the level's map read once; a stroke painted as a mask over it and shown as it goes;
    // the level's floor regions tinted while the brush is out; each stroke saved as it ends (growing the region of its floor it
    // touches, or a new one), Shift rubbing out any floor.
    const fl = state.floors = { map: null, reading: null, why: "", stroke: null, erasing: false, seed: null, claimed: null, saved: [], preview: null, pixels: null, overlay: new PIXI.Graphics() };
    fl.overlay.eventMode = "none"; top.addChildAt(fl.overlay, 0);
    const floorsOn = () => brushChoices().tab === "floors";
    // Heights (engines/regions/heights.mjs): the level's raised parts and ramps outlined with their heights while the tab is open.
    // Raise: a click raises the outline under it (Edges finds it), or picks a raised part for the wheel; Ramp: a drag up across a
    // raised edge lays a ramp; Shift-click takes either away. Each is a region of its own, saved at once.
    const heightsOn = () => brushChoices().tab === "heights";
    const hz = state.heights = { overlay: new PIXI.Graphics(), labels: new PIXI.Container(), sel: null, drag: null, busy: "", hoverText: "", wheel: null, wheelTimer: null };
    hz.overlay.eventMode = "none"; hz.labels.eventMode = "none"; top.addChild(hz.overlay, hz.labels);
    const heightsHere = () => heightsOf(canvas.scene, canvas.level?.id ?? null);
    // Paths (engines/mapbuild/path-lay.mjs): a line clicked point by point, or dragged freehand, and laid on Enter or a
    // double-click as what the bar says it is — a road, a stream, a run of fence. Each is a region of its own, saved at
    // once, so Foundry's Region tools pick the whole road or fence up and move it. Nothing here reads the map's picture,
    // so paths are drawn on a scene that has none.
    const pathsOn = () => brushChoices().tab === "paths";
    const pt = state.paths = { points: [], dragging: false, clickAt: 0, overlay: new PIXI.Graphics() };
    pt.overlay.eventMode = "none"; top.addChild(pt.overlay);
    // (Shift puts a point on the grid: its corners and the middles of its squares' sides.)
    const pathSnap = (p, snap) => { if (!snap) return [Math.round(p.x), Math.round(p.y)]; const half = grid() / 2; return [Math.round(p.x / half) * half, Math.round(p.y / half) * half]; };
    const pathClear = () => { pt.points = []; pt.dragging = false; pt.box = null; pt.edit = null; pt.grab = null; pt.touched = null; pt.overlay.clear(); };
    const pathPreview = () => {
      const g = pt.overlay; g.clear();
      // (Leaving Edit lets go of the path that was held.)
      if (pt.edit && brushChoices().pathShape !== "edit") { pt.points = []; pt.edit = null; pt.grab = null; pt.touched = null; }
      // (A path being edited is shown as what it is, at its own width, and ends where its last point is.)
      const c = brushChoices(), kind = pathKind(pt.edit?.kind ?? c.pathKind), line = state.at && !pt.dragging && !pt.edit && c.pathShape === "line" ? [...pt.points, [state.at.x, state.at.y]] : pt.points;
      if (pt.edit) c.pathWide = pt.edit.wide ?? kind.wide;
      // Ground being filled in: the outline so far closed up and tinted with its floor, or the box being dragged.
      if (c.pathShape !== "line" && c.pathShape !== "edit") {
        const fill = Number.parseInt(String(floorTint(c.areaFloor)).slice(1), 16) || 0xffffff;
        g.lineStyle(2, 0xffffff, 0.9);
        if (pt.box) { g.beginFill(fill, 0.3); g.drawRect(Math.min(pt.box.a[0], pt.box.b[0]), Math.min(pt.box.a[1], pt.box.b[1]), Math.abs(pt.box.b[0] - pt.box.a[0]), Math.abs(pt.box.b[1] - pt.box.a[1])); g.endFill(); }
        else if (c.pathShape === "area" && line.length > 1) { g.beginFill(fill, 0.3); g.drawPolygon(line.flat()); g.endFill(); }
        g.lineStyle(2, 0x1e160e, 0.9);
        for (const p of pt.points) { g.beginFill(0xf3e4c4, 1); g.drawCircle(p[0], p[1], Math.max(4, grid() * 0.06)); g.endFill(); }
        return;
      }
      const wide = kind.type === "pieces" ? (DECOR_KINDS[kind.kind]?.size ?? 1) * c.pathWide * 0.35 * grid() : c.pathWide * grid();
      const tint = kind.type === "pieces" ? 0xd9b46a : (Number.parseInt(String(floorTint(kind.type === "water" ? "water" : kind.floor)).slice(1), 16) || 0xffffff);
      const trace = () => { g.moveTo(line[0][0], line[0][1]); for (const p of line.slice(1)) g.lineTo(p[0], p[1]); };
      // How wide it will lie, and the line itself down its middle.
      if (line.length > 1) { g.lineStyle({ width: wide, color: tint, alpha: 0.35, join: "round", cap: "butt" }); trace(); g.lineStyle(2, 0xffffff, 0.9); trace(); }
      g.lineStyle(2, 0x1e160e, 0.9);
      for (const p of pt.points) { g.beginFill(0xf3e4c4, 1); g.drawCircle(p[0], p[1], Math.max(4, grid() * 0.06)); g.endFill(); }
      if (state.at && !pt.points.length && c.pathShape === "line") { g.lineStyle(2, tint, 0.95); g.drawCircle(state.at.x, state.at.y, Math.max(6, wide / 2)); }
    };
    // A laid path laid again along the line its points were moved to: the old region goes and the new one comes in one
    // step, so Ctrl+Z puts the path back exactly as it was (a fence's walls go and come with their region).
    const pathRelay = async () => {
      const edit = pt.edit, drawn = pt.points; pathClear();
      const old = edit ? decorRegion(edit.id) : null; if (!old) return;
      const data = pathRegion(edit.kind, drawn, { grid: grid(), wide: edit.wide, smooth: edit.smooth, seed: edit.seed, levelId: canvas.level?.id ?? null, blocks: edit.blocks });
      if (!data) return;
      try {
        const removes = [{ id: old.id, data: old.toObject() }];
        await canvas.scene.deleteEmbeddedDocuments("Region", [old.id]);
        const [made] = await canvas.scene.createEmbeddedDocuments("Region", [data]);
        if (made) rememberDecorStep({ kind: "floor", updates: [], creates: [{ id: made.id, data }], removes });
      } catch (err) { console.warn("Animater | paths", err); ui.notifications?.warn?.("The path could not be laid again."); }
    };
    // Edit a path: the first click takes hold of the path under it; after that a click on a point picks it up, and a
    // click on the line between two puts a new point there and picks that up.
    const pathEditDown = (p, e) => {
      const reach = Math.max(12, grid() * 0.3);
      if (!pt.edit) {
        const found = pathUnder(regionsHere().map((r) => ({ id: r.id, own: r.flags?.[ID] })), p.x, p.y, { grid: grid(), reach });
        if (!found) { ui.notifications?.info?.("Animater: no path there that remembers how it was drawn. Paths laid before today's update have to be drawn again."); return; }
        pt.edit = found; pt.points = found.line; return;
      }
      let i = pointAt(pt.points, p.x, p.y, reach);
      if (i < 0) { const leg = legAt(pt.points, p.x, p.y, reach); if (leg < 0) return; pt.points.splice(leg + 1, 0, pathSnap(p, e.shiftKey)); i = leg + 1; }
      pt.grab = i; pt.touched = i;
    };
    const pathFinish = async () => {
      if (pt.edit) return pathRelay();
      const drawn = pt.points; pathClear();
      const c = brushChoices(), levelId = canvas.level?.id ?? null;
      const data = c.pathShape === "area" ? areaRegion(c.areaFloor, { points: drawn, style: c.areaStyle, edge: c.edge, levelId, image: c.pathImage || "" })
        : c.pathShape === "line" ? pathRegion(c.pathKind, drawn, { grid: grid(), wide: c.pathWide, smooth: c.pathSmooth, seed: state.seed++, levelId, blocks: c.pathBlocks, image: c.pathImage || "" }) : null;
      if (!data) return;
      try { const [made] = await canvas.scene.createEmbeddedDocuments("Region", [data]); if (made) rememberDecorStep({ kind: "create", id: made.id, data }); }
      catch (err) { console.warn("Animater | paths", err); ui.notifications?.warn?.("The path could not be saved."); }
    };
    // A box of ground, dragged from corner to corner.
    const pathBoxFinish = async () => {
      const box = pt.box; pt.box = null; pt.overlay.clear();
      const c = brushChoices(), x = Math.min(box.a[0], box.b[0]), y = Math.min(box.a[1], box.b[1]), width = Math.abs(box.b[0] - box.a[0]), height = Math.abs(box.b[1] - box.a[1]);
      if (width < grid() * 0.3 || height < grid() * 0.3) return;
      const data = areaRegion(c.areaFloor, { box: { x, y, width, height }, style: c.areaStyle, edge: c.edge, levelId: canvas.level?.id ?? null, image: c.pathImage || "" });
      try { const [made] = await canvas.scene.createEmbeddedDocuments("Region", [data]); if (made) rememberDecorStep({ kind: "create", id: made.id, data }); }
      catch (err) { console.warn("Animater | paths", err); ui.notifications?.warn?.("The ground could not be saved."); }
    };
    // The ground under the whole map: one floor from edge to edge, in place of whichever was laid there before (by
    // this, or by Build a map). It lies under every other floor, being the biggest.
    const pathFillMap = async () => {
      const rect = canvas.dimensions?.sceneRect, c = brushChoices(); if (!rect) return;
      const data = areaRegion(c.areaFloor, { box: { x: rect.x, y: rect.y, width: rect.width, height: rect.height }, style: c.areaStyle, whole: true, levelId: canvas.level?.id ?? null, image: c.pathImage || "" });
      if (!data) return;
      try {
        const removes = regionsHere().filter((r) => r.flags?.[ID]?.wholeMap === true).map((r) => ({ id: r.id, data: r.toObject() }));
        if (removes.length) await canvas.scene.deleteEmbeddedDocuments("Region", removes.map((r) => r.id));
        const [made] = await canvas.scene.createEmbeddedDocuments("Region", [data]);
        if (made) rememberDecorStep({ kind: "floor", updates: [], creates: [{ id: made.id, data }], removes });
      } catch (err) { console.warn("Animater | paths", err); ui.notifications?.warn?.("The ground could not be saved."); }
      refreshStatus();
    };
    const pathDown = (p, e) => {
      const shape = brushChoices().pathShape;
      if (shape === "all") return;
      if (shape === "edit") { pathEditDown(p, e); return; }
      if (shape === "box") { const q = pathSnap(p, e.shiftKey); pt.box = { a: q, b: q }; return; }
      const q = pathSnap(p, e.shiftKey), last = pt.points.at(-1), now = Date.now();
      // A second click on the same spot, straight after the first: that is the end of the line.
      if (last && now - pt.clickAt < 400 && Math.hypot(q[0] - last[0], q[1] - last[1]) < grid() * 0.3) { void pathFinish().then(refreshStatus); return; }
      pt.clickAt = now; pt.points.push(q); pt.dragging = true;
    };
    // Held and dragged, it draws freehand: a point every square or so.
    const pathDrag = (p, snap) => { const q = pathSnap(p, snap), last = pt.points.at(-1); if (last && Math.hypot(q[0] - last[0], q[1] - last[1]) >= grid() * 0.9) pt.points.push(q); };
    // Select (engines/mapbuild/decor-select.mjs): picks up what was laid by hand — by the brush, a path or Build a map —
    // one at a click, more with Shift or a box, and moves, turns, sizes, copies or removes it. What a region scatters by
    // itself is not there to pick: it is not kept anywhere, only worked out. Each edit is one step of undo, and the
    // edits wait their turn, so a spin of the wheel is written in order.
    const selectOn = () => brushChoices().tab === "select";
    const sl = state.select = { all: [], picked: [], drag: null, box: null, hover: null, busy: Promise.resolve(), overlay: new PIXI.Graphics() };
    sl.overlay.eventMode = "none"; top.addChild(sl.overlay);
    const sameItem = (a, b) => a.id === b.id && a.i === b.i;
    // (As the region keeps them once cleaned: that is the list an edit is written back as, so a place in it stays a place.)
    const selectRefresh = () => { sl.all = pickable(regionsHere().map((r) => ({ id: r.id, brushed: decorSettings(r.flags?.[ID]?.decor)?.brushed ?? [] }))); sl.picked = sl.picked.filter((p) => sl.all.some((it) => sameItem(it, p))); };
    const selectedNow = () => sl.picked.map((p) => sl.all.find((it) => sameItem(it, p))).filter(Boolean);
    // What is picked shows itself on the map: a box round it, a round handle above the box that turns it, a square one
    // at its corner that sizes it. Dragged anywhere else, it moves. The few other things to do to it float beside it.
    const HANDLE = 9;
    const boxNow = () => selectionBox(selectedNow().map((it) => it.d), grid(), (HANDLE * 3.4) / (canvas.stage?.scale?.x || 1));
    const selectDraw = () => {
      const g = sl.overlay; g.clear();
      const px = 1 / (canvas.stage?.scale?.x || 1), held = selectedNow(), box = boxNow();
      const off = sl.drag?.moved ? sl.drag : { dx: 0, dy: 0 }, busy = !!(sl.drag?.moved || sl.spin || sl.grow);
      // A part of the map picked from the list: its outline, so a road or a pond can be seen to be the one meant.
      const part = sl.part ? decorRegion(sl.part) : null;
      if (part && !held.length) { try { for (const area of regionAreas(part)) { g.lineStyle(4 * px, 0x1e160e, 0.8); g.drawPolygon(Array.from(area)); g.lineStyle(2 * px, 0xf3d27a, 1); g.drawPolygon(Array.from(area)); } } catch { /* a shape it cannot outline */ } }
      // What a click would pick, before it is clicked.
      if (sl.hover && !busy && !sl.box && !sl.picked.some((p) => sameItem(p, sl.hover))) { g.lineStyle(2 * px, 0xffffff, 0.75); g.drawCircle(sl.hover.d.x, sl.hover.d.y, reachOf(sl.hover.d, grid())); }
      if (box) {
        // (While it is being turned or sized the ghost shows where it is going; the box stays where it was.)
        const x = box.x0 + off.dx, y = box.y0 + off.dy, w = box.x1 - box.x0, h = box.y1 - box.y0;
        g.lineStyle(3 * px, 0x1e160e, 0.7); g.drawRect(x, y, w, h); g.lineStyle(1.5 * px, 0xf3d27a, 1); g.drawRect(x, y, w, h);
        if (!busy) {
          const [tx, ty] = box.turn, [sx, sy] = box.size, r = HANDLE * px;
          g.lineStyle(1.5 * px, 0xf3d27a, 1); g.moveTo(tx, box.y0); g.lineTo(tx, ty);
          g.lineStyle(2 * px, 0x1e160e, 1); g.beginFill(sl.over === "turn" ? 0xffffff : 0xf3d27a, 1); g.drawCircle(tx, ty, r); g.endFill();
          g.beginFill(sl.over === "size" ? 0xffffff : 0xf3d27a, 1); g.drawRect(sx - r, sy - r, r * 2, r * 2); g.endFill();
        }
      }
      // A prefab about to be set down: where each of its pieces would stand.
      if (sl.placing && state.at) { const k = grid() / (sl.placing.grid || 100); g.lineStyle(2 * px, 0xf3d27a, 0.9); for (const it of sl.placing.items) g.drawCircle(state.at.x + it.dx * k, state.at.y + it.dy * k, reachOf(it, grid())); }
      if (sl.box) { g.lineStyle(1.5 * px, 0xf3d27a, 0.9); g.beginFill(0xf3d27a, 0.08); g.drawRect(Math.min(sl.box.a.x, sl.box.b.x), Math.min(sl.box.a.y, sl.box.b.y), Math.abs(sl.box.b.x - sl.box.a.x), Math.abs(sl.box.b.y - sl.box.a.y)); g.endFill(); }
      floatPlace(busy || sl.box ? null : box, held, part);
    };
    // The things to do to what is picked that have no handle: beside it on the map, as icons. Put where the box is on
    // the screen (under its left corner), and away when nothing is held or it is being dragged.
    const floatBar = state.float = document.createElement("div");
    floatBar.id = "an-map-float"; floatBar.className = "an-map-float"; floatBar.hidden = true; document.body.append(floatBar);
    const floatActs = [["flip", "fa-solid fa-left-right", "Mirror (F)"], ["copy", "fa-solid fa-clone", "Copy (Ctrl+D)"], ["all", "fa-solid fa-object-group", "Pick all of its kind here (Ctrl+A)"], ["savePrefab", "fa-solid fa-bookmark", "Keep as a prefab"], ["remove", "fa-solid fa-trash", "Take off the map (Delete)"]];
    for (const [act, icon, tip] of floatActs) { const b = document.createElement("button"); b.type = "button"; b.dataset.selectAct = act; b.title = tip; b.setAttribute("aria-label", tip); b.innerHTML = `<i class="${icon}"></i>`; b.addEventListener("click", () => (act === "remove" && !sl.picked.length && sl.part ? partAct("delete", sl.part) : selectAct(act))); floatBar.append(b); }
    const floatPlace = (box, held, part) => {
      const show = selectOn() && (held.length > 0 || !!part);
      if (!show || (!box && held.length)) { floatBar.hidden = true; return; }
      let wx, wy;
      if (box) { wx = box.x0; wy = box.y1; }
      else { const b = shapesBox(part.shapes ?? []); if (!b) { floatBar.hidden = true; return; } wx = b.x; wy = b.y + b.h; }
      const t = canvas.stage.worldTransform, r = canvas.app.view.getBoundingClientRect();
      // (A part held with none of its pieces picked — a road, a pond — has only Remove to offer.)
      for (const b of floatBar.children) b.hidden = !held.length && b.dataset.selectAct !== "remove";
      floatBar.hidden = false;
      floatBar.style.left = `${Math.round(Math.min(window.innerWidth - 220, Math.max(8, t.a * wx + t.tx + r.left)))}px`;
      floatBar.style.top = `${Math.round(Math.min(window.innerHeight - 48, Math.max(8, t.d * wy + t.ty + r.top + 10)))}px`;
    };
    // One edit to what is picked. `change(ds)`: what each becomes (null: taken off the map). `add(ds)`: more to lay with
    // them. `then`: what is picked afterwards — the same ones, none, or what was added.
    const selectEdit = (change, { add = null, then = "same" } = {}) => {
      sl.busy = sl.busy.then(async () => {
        selectRefresh();
        const picked = selectedNow(); if (!picked.length) return;
        const was = picked.map((it) => it.d), now = change ? change(was) : was, more = add ? add(was) : [];
        const byRegion = new Map();
        picked.forEach((it, n) => { const r = byRegion.get(it.id) ?? { changes: new Map(), added: [], stands: [] }; if (change) { r.changes.set(it.i, now[n]); if (now[n]) r.stands.push(now[n]); } if (more[n]) { r.added.push(more[n]); r.stands.push(more[n]); } byRegion.set(it.id, r); });
        const changed = [], next = [];
        for (const [id, r] of byRegion) {
          const doc = decorRegion(id), s = doc ? decorSettings(doc.flags?.[ID]?.decor) : null; if (!s) continue;
          const list = listAfter(s.brushed, r.changes, r.added), own = doc.flags?.[ID] ?? {}, shapesBefore = doc.toObject().shapes;
          // Carried out of its region, a decoration takes the region with it — unless the region's shape is a floor's.
          const grow = own.floor || own.height != null || own.ramp ? [] : growFor(r.stands, shapesBox(shapesBefore), grid());
          const update = { flags: { [ID]: { decor: { brushed: list, erased: s.erased } } } }; if (grow.length) update.shapes = [...shapesBefore, ...grow];
          await doc.update(update, { render: false });
          changed.push({ id, before: { brushed: s.brushed, erased: s.erased }, after: { brushed: list, erased: s.erased }, shapesBefore: grow.length ? shapesBefore : null, shapesAfter: grow.length ? update.shapes : null });
          if (then === "added") for (let k = 0; k < r.added.length; k++) next.push({ id, i: list.length - r.added.length + k });
        }
        if (changed.length) rememberDecorStep({ kind: "edits", changed });
        if (then === "none") sl.picked = []; else if (then === "added") sl.picked = next;
      }).catch((err) => { console.warn("Animater | select", err); ui.notifications?.warn?.("That could not be saved."); }).then(() => { if (decorBrushing !== state) return; selectRefresh(); draw(); refreshStatus(); });
    };
    // Prefabs: what is picked, saved under a name and set down again anywhere, on any map. Kept with the GM who made
    // them (their user's flags), so they are there in every world scene and nobody else's list is touched.
    const prefabsNow = () => prefabsOf(game.user?.getFlag?.(ID, "prefabs"));
    const prefabSave = async () => {
      selectRefresh();
      const held = selectedNow(); if (!held.length) { ui.notifications?.info?.("Pick what the prefab is made of first."); return; }
      let name = null;
      try { name = await foundry.applications.api.DialogV2.prompt({ window: { title: "Save as prefab (Animater)" }, content: `<div class="form-group"><label>Name</label><input type="text" name="name" value="" placeholder="A furnished bedroom" autofocus></div><p class="hint">${held.length} decoration${held.length === 1 ? "" : "s"}, as they stand to each other now. Set it down again from the Select tab, on any map.</p>`, ok: { label: "Save", icon: "fa-solid fa-floppy-disk", callback: (_event, button) => button.form?.elements?.name?.value ?? "" }, rejectClose: false }); } catch { name = null; }
      if (name === null || name === undefined) return;
      const list = [...prefabsNow(), { ...prefabOf(held.map((it) => it.d), name), grid: grid() }].slice(-60);
      await game.user.setFlag(ID, "prefabs", list);
      state.bar?.refresh?.(); ui.notifications?.info?.(`Animater: saved the prefab "${list.at(-1).name}".`);
    };
    const prefabSet = async (prefab, p, snap) => {
      const half = grid() / 2, x = snap ? Math.round(p.x / half) * half : p.x, y = snap ? Math.round(p.y / half) * half : p.y;
      const data = prefabRegion(prefab, x, y, { grid: grid(), was: prefab.grid ?? 100, seed: state.seed++, levelId: canvas.level?.id ?? null });
      if (!data) return;
      try { const [made] = await canvas.scene.createEmbeddedDocuments("Region", [data]); if (made) { rememberDecorStep({ kind: "create", id: made.id, data }); selectRefresh(); sl.picked = sl.all.filter((it) => it.id === made.id).map((it) => ({ id: it.id, i: it.i })); } }
      catch (err) { console.warn("Animater | prefab", err); ui.notifications?.warn?.("The prefab could not be set down."); }
    };
    // A part of the map, from the bar's list. Picked: its pieces are all picked up (a fence, a room's furniture), or,
    // for a floor, a road or water, the part itself is held and outlined. Named: asked for, and saved as the region's
    // name. Taken away: the whole region goes, and Ctrl+Z puts it back.
    const partAct = (act, id) => {
      const doc = decorRegion(id);
      if (!doc) { state.bar?.refresh?.(); return; }
      if (act === "pick") { selectRefresh(); sl.picked = sl.all.filter((it) => it.id === id).map((it) => ({ id: it.id, i: it.i })); sl.part = id; draw(); refreshStatus(); return; }
      if (act === "delete") {
        const data = doc.toObject();
        void doc.delete().then(() => { rememberDecorStep({ kind: "floor", updates: [], creates: [], removes: [{ id, data }] }); if (sl.part === id) sl.part = null; selectRefresh(); draw(); refreshStatus(); })
          .catch((err) => { console.warn("Animater | map parts", err); ui.notifications?.warn?.("That could not be taken off the map."); });
        return;
      }
      if (act === "rename") {
        void (async () => {
          let name = null;
          try { name = await foundry.applications.api.DialogV2.prompt({ window: { title: "Name this part (Animater)" }, content: `<div class="form-group"><label>Name</label><input type="text" name="name" value="${String(doc.name ?? "").replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`)}" autofocus></div>`, ok: { label: "Save", icon: "fa-solid fa-check", callback: (_event, button) => button.form?.elements?.name?.value ?? "" }, rejectClose: false }); } catch { name = null; }
          const next = String(name ?? "").trim();
          if (next && next !== doc.name) { await doc.update({ name: next.slice(0, 80) }); refreshStatus(); }
        })();
      }
    };
    const selectAct = (act) => {
      if (act === "savePrefab") { void prefabSave(); return; }
      if (String(act).startsWith("placePrefab:") || String(act).startsWith("dropPrefab:")) {
        const list = prefabsNow(), n = Number(String(act).split(":")[1]), prefab = list[n]; if (!prefab) return;
        if (String(act).startsWith("placePrefab:")) { sl.placing = prefab; sl.picked = []; draw(); refreshStatus(); }
        else void game.user.setFlag(ID, "prefabs", list.filter((_, i) => i !== n)).then(() => { state.bar?.refresh?.(); });
        return;
      }
      selectRefresh();
      if (!sl.picked.length) { ui.notifications?.info?.("Pick a decoration first: click one on the map."); return; }
      if (act === "all") { const first = selectedNow()[0]; if (first) sl.picked = sl.all.filter((it) => it.id === first.id && it.d.kind === first.d.kind).map((it) => ({ id: it.id, i: it.i })); draw(); refreshStatus(); return; }
      if (act === "flip") selectEdit((ds) => mirroredOver(ds));
      else if (act === "turnLeft" || act === "turnRight") selectEdit((ds) => turnedBy(ds, act === "turnLeft" ? -SELECT_TURN : SELECT_TURN));
      else if (act === "smaller" || act === "bigger") selectEdit((ds) => sizedBy(ds, act === "bigger" ? SELECT_GROW : 1 / SELECT_GROW));
      else if (act === "copy") selectEdit(null, { add: (ds) => copiesOf(ds, grid() * 0.5, grid() * 0.5, state.seed++), then: "added" });
      else if (act === "remove") selectEdit((ds) => ds.map(() => null), { then: "none" });
    };
    // What is being dragged, shown going with the pointer: the same pictures, a little faint, over where they stood.
    const selectGhost = (on) => {
      if (!on) { try { sl.ghost?.destroy({ children: true }); } catch { /* gone */ } sl.ghost = null; return; }
      if (sl.ghost) return;
      sl.ghost = new PIXI.Container(); sl.ghost.eventMode = "none"; sl.ghost.alpha = 0.7; decorBrushRoot().addChild(sl.ghost);
      const look = decorLook({ where: brushChoices().where });
      for (const it of selectedNow().slice(0, 150)) { try { const s = decorations.sprite(it.d, look); if (s) sl.ghost.addChild(s); } catch { /* one picture missing: the rings still show it */ } }
    };
    const selectDown = (p, e) => {
      if (sl.placing) { const prefab = sl.placing; sl.placing = null; void prefabSet(prefab, p, e.shiftKey).then(() => { draw(); refreshStatus(); }); return; }
      // A handle of what is already picked comes before anything under it: the round one turns, the square one sizes.
      const box = boxNow(), reach = (HANDLE * 1.7) / (canvas.stage?.scale?.x || 1), on = (q) => Math.hypot(p.x - q[0], p.y - q[1]) <= reach;
      if (box && on(box.turn)) { sl.spin = { box, from: p, by: 0 }; return; }
      if (box && on(box.size)) { sl.grow = { box, from: p, k: 1 }; return; }
      sl.part = null;
      selectRefresh();
      const hit = pickAt(sl.all, p.x, p.y, grid()), has = (it) => sl.picked.some((q) => sameItem(q, it));
      if (!hit) { if (!e.shiftKey) sl.picked = []; sl.box = { a: p, b: p, add: e.shiftKey }; return; }
      if (e.shiftKey) sl.picked = has(hit) ? sl.picked.filter((q) => !sameItem(q, hit)) : [...sl.picked, { id: hit.id, i: hit.i }];
      else if (!has(hit)) sl.picked = [{ id: hit.id, i: hit.i }];
      if (has(hit)) sl.drag = { from: p, dx: 0, dy: 0, moved: false };
    };
    const selectMove = (p, e) => {
      // Turned by its round handle, a step at a time (Alt: freely); sized by its square one. The ghost shows it going.
      if (sl.spin || sl.grow) {
        const b = (sl.spin ?? sl.grow).box;
        if (sl.spin) sl.spin.by = turnTo(b, sl.spin.from, p, { free: e?.altKey === true }); else sl.grow.k = sizeTo(b, sl.grow.from, p);
        selectGhost(true);
        if (sl.ghost) { sl.ghost.pivot.set(b.cx, b.cy); sl.ghost.position.set(b.cx, b.cy); sl.ghost.rotation = sl.spin?.by ?? 0; sl.ghost.scale.set(sl.grow?.k ?? 1); }
        return;
      }
      if (!sl.drag && !sl.box) { const box = boxNow(), reach = (HANDLE * 1.7) / (canvas.stage?.scale?.x || 1), on = (q) => Math.hypot(p.x - q[0], p.y - q[1]) <= reach; sl.over = box && on(box.turn) ? "turn" : box && on(box.size) ? "size" : null; }
      if (sl.drag) {
        let dx = p.x - sl.drag.from.x, dy = p.y - sl.drag.from.y;
        if (Math.hypot(dx, dy) > 3) sl.drag.moved = true;
        // Shift keeps it to the grid: the first one picked lands on a half square, the rest keeping their places by it.
        if (e?.shiftKey) ({ dx, dy } = snappedDrag(selectedNow()[0]?.d, dx, dy, grid()));
        sl.drag.dx = dx; sl.drag.dy = dy;
        if (sl.drag.moved) { selectGhost(true); sl.ghost?.position.set(dx, dy); }
      }
      else if (sl.box) sl.box.b = p;
      else sl.hover = pickAt(sl.all, p.x, p.y, grid());
    };
    const selectUp = () => {
      if (sl.spin) { const by = sl.spin.by; sl.spin = null; selectGhost(false); if (by) selectEdit((ds) => turnedBy(ds, by)); return; }
      if (sl.grow) { const k = sl.grow.k; sl.grow = null; selectGhost(false); if (Math.abs(k - 1) > 0.01) selectEdit((ds) => scaledAbout(ds, k)); return; }
      if (sl.drag) { const { dx, dy, moved } = sl.drag; sl.drag = null; selectGhost(false); if (moved) selectEdit((ds) => ds.map((d) => movedBy(d, dx, dy))); return; }
      if (!sl.box) return;
      const box = sl.box, got = pickBox(sl.all, box.a, box.b).map((it) => ({ id: it.id, i: it.i })); sl.box = null;
      sl.picked = box.add ? [...sl.picked, ...got.filter((g) => !sl.picked.some((q) => sameItem(q, g)))] : got;
    };
    const heightLabel = (text, x, y) => { const t = new PIXI.Text(text, { fontFamily: "Signika, sans-serif", fontSize: Math.max(14, Math.round(grid() * 0.28)), fill: 0xf3e4c4, stroke: 0x1e160e, strokeThickness: 4, fontWeight: "bold" }); t.anchor.set(0.5); t.position.set(x, y); hz.labels.addChild(t); };
    // (A label in the middle of the biggest outline's box.)
    const labelSpot = (areas) => { let best = null; for (const a of areas) { let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (let i = 0; i < a.length; i += 2) { x0 = Math.min(x0, a[i]); x1 = Math.max(x1, a[i]); y0 = Math.min(y0, a[i + 1]); y1 = Math.max(y1, a[i + 1]); } const size = (x1 - x0) * (y1 - y0); if (!best || size > best.size) best = { size, x: (x0 + x1) / 2, y: (y0 + y1) / 2 }; } return best ?? { x: 0, y: 0 }; };
    const shownHeight = (part) => (hz.wheel?.id === part.id ? hz.wheel.height : part.height);
    const drawRamp = (ramp, field, units, ghost) => {
      const o = hz.overlay, [lo, hi] = field.rampEnds(ramp), vx = ramp.b.x - ramp.a.x, vy = ramp.b.y - ramp.a.y, len = Math.hypot(vx, vy) || 1, ux = vx / len, uy = vy / len, nx = (-uy * ramp.w) / 2, ny = (ux * ramp.w) / 2;
      o.lineStyle(3, 0x22180e, ghost ? 0.6 : 0.95); o.beginFill(0xb08c5a, ghost ? 0.35 : 0.6); o.drawPolygon(rampOutline(ramp)); o.endFill();
      o.lineStyle(2, 0x5a4126, 0.9); const n = Math.max(3, Math.round(len / (grid() / 5))); for (let i = 1; i < n; i++) { const cx = ramp.a.x + (vx * i) / n, cy = ramp.a.y + (vy * i) / n; o.moveTo(cx + nx, cy + ny); o.lineTo(cx - nx, cy - ny); }
      // (An arrow at the end it climbs to.)
      const up = hi >= lo ? 1 : -1, end = up > 0 ? ramp.b : ramp.a, tip = grid() * 0.12, back = grid() * 0.25, tx = end.x - up * ux * back, ty = end.y - up * uy * back;
      o.lineStyle(0); o.beginFill(0xf3d27a, 0.95); o.drawPolygon([end.x + up * ux * tip, end.y + up * uy * tip, tx + nx * 0.6, ty + ny * 0.6, tx - nx * 0.6, ty - ny * 0.6]); o.endFill();
      if (lo !== hi) heightLabel(`${ramp.kind ?? "ramp"} ${Math.min(lo, hi)} → ${Math.max(lo, hi)} ${units}`, (ramp.a.x + ramp.b.x) / 2, Math.max(ramp.a.y, ramp.b.y) + ramp.w);
    };
    const refreshHeights = () => {
      if (decorBrushing !== state) return;
      hz.overlay.clear(); for (const c of hz.labels.removeChildren()) { try { c.destroy(); } catch { /* gone */ } }
      const on = heightsOn(); hz.overlay.visible = hz.labels.visible = on; if (!on) return;
      const { parts, ramps, field } = heightsHere(), units = heightUnits();
      for (const part of [...parts].sort((a, b) => a.height - b.height)) {
        const picked = part.id === hz.sel;
        hz.overlay.lineStyle(0); hz.overlay.beginFill(0x8a7a5c, 0.18);
        for (const a of part.areas) { hz.overlay.drawPolygon(a); for (const h of a.holes ?? []) { hz.overlay.beginHole(); hz.overlay.drawPolygon(h); hz.overlay.endHole(); } }
        hz.overlay.endFill();
        // Its outline, left out where an edge is open (Roi: "it doesnt actually remove the yellow line?").
        hz.overlay.lineStyle(picked ? 4 : 2, picked ? 0xffe9a8 : 0xd9b46a, 0.95);
        for (const a of part.areas) for (const loop of [a, ...(a.holes ?? [])]) {
          const n = loop.length / 2; let down = false;
          for (let i = 0; i <= n; i++) {
            const x1 = loop[(i % n) * 2], y1 = loop[(i % n) * 2 + 1], x2 = loop[((i + 1) % n) * 2], y2 = loop[((i + 1) % n) * 2 + 1], steps = i === n ? 0 : Math.max(1, Math.ceil(Math.hypot(x2 - x1, y2 - y1) / 6));
            for (let k = 0; k <= steps; k++) { const x = x1 + ((x2 - x1) * k) / Math.max(1, steps), y = y1 + ((y2 - y1) * k) / Math.max(1, steps); if (heightOpenAt(part, { x, y })) { down = false; continue; } if (down) hz.overlay.lineTo(x, y); else { hz.overlay.moveTo(x, y); down = true; } }
            if (i === n) break;
          }
        }
        const c = labelSpot(part.areas); heightLabel(`${shownHeight(part)} ${units}`, c.x, c.y);
      }
      for (const ramp of ramps) drawRamp(ramp, field, units, false);
      if (hz.drag) drawRamp(hz.drag.ramp, field, units, true);
      // Open edges, faint green; an open-edge stroke as it goes (red when closing).
      hz.overlay.lineStyle(0);
      for (const part of parts) { hz.overlay.beginFill(0x7fd17a, 0.16); for (const c of part.open ?? []) hz.overlay.drawCircle(c.x, c.y, c.r); hz.overlay.endFill(); }
      if (hz.open) { hz.overlay.beginFill(hz.open.erase ? 0xff6a5a : 0x7fd17a, 0.3); for (const c of hz.open.circles) hz.overlay.drawCircle(c.x, c.y, c.r); hz.overlay.endFill(); }
    };
    const heightsSummary = () => { const { parts, ramps } = heightsHere(), units = heightUnits(); if (!parts.length && !ramps.length) return "Nothing raised yet"; return `Heights here: ${[...parts.map((p) => `${p.height} ${units}`), ...(ramps.length ? [`${ramps.length} ramp${ramps.length > 1 ? "s" : ""}`] : [])].join(" · ")}`; };
    const heightsHover = (p) => { const text = heightsHoverLine({ field: heightsHere().field, at: p, mode: brushChoices().heightMode, units: heightUnits() }); if (hz.hoverText !== text) { hz.hoverText = text; refreshStatus(); } };
    const readMap = () => fl.reading ??= (async () => {
      const level = canvas.level, src = level?.background?.src, rect = canvas.dimensions?.sceneRect;
      if (!(rect?.width > 0) || !(rect?.height > 0)) { fl.why = "This scene has no size to paint floors on."; return; }
      const ui = await import("../ui/floor-regions-ui.mjs");
      // No map picture (a bare grid): a plain one the size of the scene, so the brush paints whole dabs (no edges to follow,
      // and no smart model: modelOn).
      if (!src) {
        if (decorBrushing !== state) return;
        const fit = floorFitSize(rect.width, rect.height);
        fl.map = { ...blankMap(fit.width, fit.height), rect: { x: rect.x, y: rect.y, width: rect.width, height: rect.height }, levelId: level?.id, ui };
        refreshFloors(); return;
      }
      if (!ui.levelMapIsPlain(level?.textures)) { fl.why = "This level's map is moved, scaled or rotated in its configuration, so floors painted on it would land in the wrong place."; return; }
      const loaded = await ui.loadMapRgba(src, floorFitSize(rect.width, rect.height));
      if (!loaded?.ok) { fl.why = "The map image could not be read."; return; }
      if (decorBrushing !== state) return;
      fl.map = { rgba: loaded.rgba, width: loaded.width, height: loaded.height, rect: { x: rect.x, y: rect.y, width: rect.width, height: rect.height }, levelId: level?.id, ui };
      refreshFloors();
    })().catch((err) => { console.warn("Animater | map painting floors", err); fl.why = "The map image could not be read."; });
    // The level's floor regions as the brush sees them, and tinted on the map in their floor's colour.
    const refreshFloors = () => {
      const m = fl.map; fl.overlay.clear(); if (!m) return;
      try { fl.saved = m.ui.savedAreaProposals(canvas.scene?.regions, { levelId: m.levelId, sceneRect: m.rect, width: m.width, height: m.height }).filter((s) => s.floor && !s.overhead).map((s) => ({ ...s, key: floorKeyOf(s.floor, s.savedChoices?.waterKind) })); }
      catch (err) { console.warn("Animater | map painting floors", err); fl.saved = []; }
      // (Cave growth the brush laid: its own regions over the floors, drawn fainter in its growth's colour.)
      try { fl.caves = m.ui.savedCaveAreas(canvas.scene?.regions, { levelId: m.levelId, sceneRect: m.rect, width: m.width, height: m.height }); }
      catch (err) { console.warn("Animater | map painting cave growth", err); fl.caves = []; }
      const sx = m.rect.width / m.width, sy = m.rect.height / m.height, toScene = (pts) => Array.from(pts, (v, i) => (i % 2 ? m.rect.y + v * sy : m.rect.x + v * sx));
      for (const s of [...fl.saved, ...fl.caves]) {
        const tint = Number.parseInt(String(s.cave ? caveColour(s.floor) : floorTint(s.floor)).slice(1), 16) || 0x2c7da0;
        fl.overlay.lineStyle(2, tint, s.cave ? 0.7 : 0.9); fl.overlay.beginFill(tint, s.cave ? 0.14 : 0.22);
        for (const loop of s.loops ?? []) { if (loop.hole) { fl.overlay.beginHole(); fl.overlay.drawPolygon(toScene(loop.points)); fl.overlay.endHole(); } else fl.overlay.drawPolygon(toScene(loop.points)); }
        fl.overlay.endFill();
      }
      fl.overlay.visible = floorsOn();
    };
    // The header's line: what floors this level has, and how many decorations are painted here.
    const refreshStatus = () => {
      if (decorBrushing !== state) return;
      const counts = new Map(); for (const s of fl.saved) counts.set(s.floor, (counts.get(s.floor) ?? 0) + 1);
      const floorsText = [...counts].map(([f, n]) => `${floorRegionName(f, []).replace(/ 1$/, "")}${n > 1 ? ` ×${n}` : ""}`);
      if (fl.caves?.length) floorsText.push(`Cave growth${fl.caves.length > 1 ? ` ×${fl.caves.length}` : ""}`);
      let painted = 0; for (const r of regionsHere()) painted += decorSettings(r.flags?.[ID]?.decor)?.brushed?.length ?? 0;
      const parts = [...floorsText, ...(painted ? [`${painted} decorations`] : [])];
      // (Hovering the map on Floors: what is under the pointer, and what a dab there would do.)
      const pathText = () => brushChoices().pathShape === "edit" ? (pt.edit ? `Editing the ${pathKind(pt.edit.kind).label.toLowerCase()}: ${pt.points.length} points · Enter lays it again · Esc leaves it` : "Click a path to take hold of its points") : (pt.points.length ? `${pt.points.length} point${pt.points.length === 1 ? "" : "s"} · Enter or double-click lays the ${pathKind(brushChoices().pathKind).label.toLowerCase()}` : "Click along the map to draw a path");
      // (What is picked is looked up again whenever the map may have changed under it — an undo, another GM — so its
      // box is the size it is now and not the size it was.)
      if (selectOn() && !sl.drag && !sl.spin && !sl.grow) { selectRefresh(); selectDraw(); }
      // (The bar's list of parts is drawn afresh when the parts have changed: laid, named, taken away, by anyone.)
      if (selectOn()) { const key = partsList().map((p) => `${p.id}:${p.name}:${p.count}`).join("|"); if (key !== sl.partsKey) { sl.partsKey = key; state.bar?.refresh?.(); } }
      const selectText = () => { if (sl.placing) return `Click where "${sl.placing.name}" goes · Shift: on the grid · Esc: not now`; const held = selectedNow(); if (!held.length) return sl.all.length ? "Click a decoration to pick it up" : "Nothing laid by hand here yet"; const kinds = [...new Set(held.map((it) => DECOR_KINDS[it.d.kind].label))]; return `${held.length} picked: ${kinds.slice(0, 3).join(", ")}${kinds.length > 3 ? "…" : ""} · drag to move`; };
      const text = selectOn() ? selectText() : pathsOn() ? pathText() : heightsOn() ? (hz.busy || (modelOn() && brushChoices().heightMode === "raise" && sam.status) || hz.hoverText || heightsSummary()) : floorsOn() && !fl.map ? (fl.why || "Reading the map…") : floorsOn() && fl.map.blank && brushChoices().edges !== "off" && !fl.hoverText ? "No map image here: the brush paints whole circles (Edges need a picture to follow)" : floorsOn() && modelOn() && sam.status ? sam.status : floorsOn() && fl.hoverText ? fl.hoverText : parts.length ? `On this level: ${parts.join(" · ")}` : "Nothing painted yet";
      state.bar?.setStatus(text, { undo: decorSteps.undo.length > 0, redo: decorSteps.redo.length > 0 });
    };
    const toImage = (p) => ({ x: ((p.x - fl.map.rect.x) * fl.map.width) / fl.map.rect.width, y: ((p.y - fl.map.rect.y) * fl.map.height) / fl.map.rect.height });
    // The stroke as it goes: a picture the size of the map image, over the map, each dab's pixels coloured in.
    const showStroke = (cells) => {
      const m = fl.map;
      if (!fl.preview) { const c = document.createElement("canvas"); c.width = m.width; c.height = m.height; fl.pixels = c.getContext("2d").createImageData(m.width, m.height); fl.preview = new PIXI.Sprite(PIXI.Texture.from(c)); fl.preview.canvas = c; fl.preview.eventMode = "none"; fl.preview.position.set(m.rect.x, m.rect.y); fl.preview.scale.set(m.rect.width / m.width, m.rect.height / m.height); top.addChildAt(fl.preview, 1); }
      const d = fl.pixels.data, hex = fl.erasing ? "#ff6a5a" : fl.heights ? "#d9b46a" : brushTint(brushChoices()), r = parseInt(hex.slice(1, 3), 16), g = parseInt(hex.slice(3, 5), 16), b = parseInt(hex.slice(5, 7), 16);
      const look = fl.erasing || fl.heights ? null : textureLook();
      if (!cells.length) return;
      // Only the box the dab touched is copied in (the picture is the whole map: copying all of it every dab made the brush lag),
      // and the picture goes to the screen at most once a frame.
      let x0 = Infinity, y0 = Infinity, x1 = -1, y1 = -1;
      for (const i of cells) { d[i * 4] = r; d[i * 4 + 1] = g; d[i * 4 + 2] = b; d[i * 4 + 3] = look ? 225 : 130; const x = i % m.width, y = (i / m.width) | 0; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
      const pg = fl.preview.canvas.getContext("2d"), w = x1 - x0 + 1, h = y1 - y0 + 1;
      pg.putImageData(fl.pixels, 0, 0, x0, y0, w, h);
      if (look) { pg.save(); pg.beginPath(); pg.rect(x0, y0, w, h); pg.clip(); texturise(pg, m.width, m.height, 0, 0, look); pg.restore(); }
      fl.preview.visible = true;
      if (!fl.uploading) { fl.uploading = true; requestAnimationFrame(() => { fl.uploading = false; if (!fl.preview || fl.preview.destroyed) return; fl.preview.texture.update?.(); fl.preview.texture.baseTexture?.update?.(); }); }
    };
    // Hovering: what the next dab would take there, in the floor's colour (Smart edges shows it stopping at the bank), drawn
    // into a small picture the size of the ring, at most every few frames.
    let hoverAt = null, hoverTimer = null, claimedKey = null, claimedMask = null;
    // What the floor will look like when it is painted (Texture: Paint it, or As the scene says on a scene that paints floors):
    // the scene's own tile of it, at its size on the map (four squares a tile), for the previews; null to show the floor's tint.
    const textureLook = () => {
      const c = brushChoices(), m = fl.map; if (!m || c.cave) return null;
      if (!m.ui.paintsTexture(c.floor, c.texture, canvas.scene?.flags?.[ID]?.floorTextures ?? "")) return null;
      const styles = m.ui.patternOptions(c.floor), style = styles.find(([k]) => k && k === c.pattern)?.[0] ?? styles[0]?.[0] ?? "", key = `${c.floor}/${style}`;
      fl.tiles ??= new Map();
      if (!fl.tiles.get(key)) { let tile = null; try { tile = floorTextures.tileImage(c.floor, style) ?? null; } catch { /* not drawn yet */ } if (tile) fl.tiles.set(key, tile); else return null; }
      return { tile: fl.tiles.get(key), size: grid() * 4 * (m.width / m.rect.width) };
    };
    // Lays the texture over what a preview picture shows, aligned to the map (the picture's corner at x0, y0 of the map image).
    const texturise = (g, w, h, x0, y0, look) => {
      const pattern = g.createPattern(look.tile, "repeat"); if (!pattern) return;
      const k = look.size / (look.tile.width || 1); pattern.setTransform?.(new DOMMatrix([k, 0, 0, k, -x0, -y0]));
      g.save(); g.globalCompositeOperation = "source-in"; g.fillStyle = pattern; g.fillRect(0, 0, w, h); g.restore();
    };
    // The pixels other floors' regions hold, which painting `floor` keeps off (made again when the regions or the floor change).
    // (Decorations stand on the floor: the brush paints under them, and they show above it.)
    // Cave growth (the Cave tile) paints its own regions, over the floors: it keeps off other growth, not off floors, and floors off
    // neither. What the brush paints and the regions it keeps to: the floor, or the growth's word with the brush's cave regions.
    // Water of one kind is its own floor to the brush: a waterfall painted up against a lake used to be folded into the lake and
    // come out a still pool. Each kind keeps to its own regions, keeps off the others' and is rubbed out with its own kind picked.
    const WATER_KEY_NAMES = Object.fromEntries(WATER_KINDS.map(([key, label]) => [`water:${key}`, label]));
    const floorKeyOf = (floor, kind) => (floor === "water" ? `water:${WATER_KEY_NAMES[`water:${kind}`] ? kind : "still"}` : floor);
    const keyName = (key) => WATER_KEY_NAMES[key] ?? floorName(key);
    const brushKey = (c) => (c.cave ? c.cave.cavern : floorKeyOf(c.floor, c.waterKind));
    const brushPool = (c) => (c.cave ? fl.caves ?? [] : fl.saved);
    const brushName = (c) => (c.cave ? caveName : keyName);
    // What a saved region is to the brush: its floor, or its water's kind.
    const floorKey = (s) => s.key ?? s.floor;
    const brushTint = (c) => (c.cave ? caveColour(c.cave.cavern) : floorTint(c.floor));
    const claimedBy = (floor, pool = fl.saved) => {
      if (claimedKey?.saved === pool && claimedKey.floor === floor) return claimedMask;
      claimedMask = new Uint8Array(fl.map.width * fl.map.height); for (const s of pool) if (floorKey(s) !== floor) for (const px of s.pixels) claimedMask[px] = 1;
      claimedKey = { saved: pool, floor }; return claimedMask;
    };
    // Which floor region holds each pixel of the map image (the saved region's floor, or none), made again when the regions change.
    let ownerKey = null, ownerMap = null;
    const floorUnder = (i, pool = fl.saved) => {
      if (ownerKey !== pool) { ownerMap = new Uint16Array(fl.map.width * fl.map.height); pool.forEach((s, n) => { for (const px of s.pixels) ownerMap[px] = n + 1; }); ownerKey = pool; }
      const s = pool[ownerMap[i] - 1]; return s ? floorKey(s) : null;
    };
    const setHoverText = (text) => { if ((fl.hoverText ?? "") === (text ?? "")) return; fl.hoverText = text ?? ""; refreshStatus(); };
    // What rubbing out `floor` may not touch: every pixel outside that floor's regions.
    const notFloor = (floor, pool = fl.saved) => { const out = new Uint8Array(fl.map.width * fl.map.height).fill(1); for (const s of pool) if (floorKey(s) === floor) for (const px of s.pixels) out[px] = 0; return out; };
    const hideHover = () => { hoverAt = null; if (fl.hover) fl.hover.visible = false; setHoverText(""); };
    const drawHover = () => {
      hoverTimer = null; const p = hoverAt, m = fl.map; if (!p || !m || state.down || !floorsOn() || decorBrushing !== state) return hideHover();
      const c = brushChoices(), q = toImage(p);
      if (q.x < 0 || q.y < 0 || q.x >= m.width || q.y >= m.height) return hideHover();
      setHoverText(floorHoverLine(floorUnder(Math.floor(q.y) * m.width + Math.floor(q.x), brushPool(c)), brushKey(c), brushName(c)));
      const radius = ((sizeNow() * grid()) / 2) * (m.width / m.rect.width), R = Math.ceil(radius) + 1;
      const x0 = Math.max(0, Math.floor(q.x) - R), y0 = Math.max(0, Math.floor(q.y) - R), w = Math.max(1, Math.min(m.width, Math.floor(q.x) + R + 1) - x0), h = Math.max(1, Math.min(m.height, Math.floor(q.y) + R + 1) - y0);
      const claimed = claimedBy(brushKey(c), brushPool(c));
      // With the model: the outline under the pointer, asked once the pointer rests a moment (and kept while it stays inside).
      let within = null;
      if (modelOn()) {
        if (!sam.ready) { void loadSam(); if (fl.hover) fl.hover.visible = false; return; }
        if (!fl.hoverWithin?.[Math.round(q.y) * m.width + Math.round(q.x)]) {
          clearTimeout(fl.hoverAsk); if (fl.hover) fl.hover.visible = false;
          // (One quick question, once the pointer has rested a little: the model runs on this page, so the five-point read a
          // stroke makes would hold the brush up while it moves.)
          fl.hoverAsk = setTimeout(async () => { const at = hoverAt; if (!at || state.down || decorBrushing !== state) return; try { fl.hoverWithin = await askModel(toImage(at), { quick: true }); } catch (err) { console.warn("Animater | map painting smart model", err); return; } if (hoverAt) hoverFloor(hoverAt); }, 450);
          return;
        }
        within = fl.hoverWithin;
      }
      const cells = floorDabCells({ rgba: m.rgba, width: m.width, height: m.height, x: q.x, y: q.y, radius, seed: floorColourAt(m.rgba, m.width, m.height, q.x, q.y), tolerance: c.tol, smart: c.smart, allowed: (i) => !claimed[i], within });
      if (!fl.hover) { const cv = document.createElement("canvas"); fl.hover = new PIXI.Sprite(PIXI.Texture.from(cv)); fl.hover.canvas = cv; fl.hover.eventMode = "none"; top.addChildAt(fl.hover, 1); }
      const cv = fl.hover.canvas; if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
      const g = cv.getContext("2d"), img = g.createImageData(w, h), d = img.data, hex = brushTint(c), r = parseInt(hex.slice(1, 3), 16), gr = parseInt(hex.slice(3, 5), 16), b = parseInt(hex.slice(5, 7), 16);
      const look = textureLook(), alpha = look ? 225 : 105;
      for (const i of cells) { const x = (i % m.width) - x0, y = ((i / m.width) | 0) - y0; if (x < 0 || y < 0 || x >= w || y >= h) continue; const k = (y * w + x) * 4; d[k] = r; d[k + 1] = gr; d[k + 2] = b; d[k + 3] = alpha; }
      g.putImageData(img, 0, 0); if (look) texturise(g, w, h, x0, y0, look); fl.hover.texture.baseTexture?.setSize?.(w, h); fl.hover.texture.update?.(); fl.hover.texture.baseTexture?.update?.();
      const sx = m.rect.width / m.width, sy = m.rect.height / m.height; fl.hover.position.set(m.rect.x + x0 * sx, m.rect.y + y0 * sy); fl.hover.scale.set(sx, sy); fl.hover.visible = true;
    };
    const hoverFloor = (p) => { hoverAt = p; if (!hoverTimer) hoverTimer = setTimeout(drawHover, 40); };
    const clearStroke = () => { fl.stroke = null; if (fl.pixels) fl.pixels.data.fill(0); if (fl.preview) { fl.preview.canvas.getContext("2d").clearRect(0, 0, fl.map.width, fl.map.height); fl.preview.texture.update?.(); fl.preview.texture.baseTexture?.update?.(); fl.preview.visible = false; } };
    // Edges: Model (ui/smart-model.mjs): SAM 2.1, after the GM agrees once to its download (as Floor regions asks, and remembered
    // with it), reads the map once (about 2 s on WebGPU) and then says in about 0.2 s what outline lies under a point.
    const sam = fl.sam = { ready: null, loading: null, status: "" };
    const modelOn = () => brushChoices().edges === "model" && !fl.map?.blank;
    const SAM_PREFS = "animater.floorRegions";
    const samPrefs = () => { try { return JSON.parse(globalThis.localStorage?.getItem(SAM_PREFS) ?? "{}") ?? {}; } catch { return {}; } };
    const samStatus = (text) => { sam.status = text ?? ""; refreshStatus(); };
    // (The model runs in a background worker (ui/smart-model.mjs smartModelWorker), one for the page, kept between uses of the
    // brush: Foundry keeps drawing while it loads, reads and answers. Without WebGPU it is slow, never frozen.)
    const loadSam = () => sam.loading ??= (async () => {
      await readMap(); if (!fl.map) throw new Error(fl.why || "no map");
      if (fl.map.blank) { sam.loading = null; return null; }
      const { smartModelShared, isSmartModelCached, SMART_MODEL } = await import("../ui/smart-model.mjs");
      // (transformers.js reports progress while it reads a cached model back too: that is loading, not downloading.)
      const cached = await isSmartModelCached();
      if (samPrefs().smartAgreed !== SMART_MODEL.repo && !cached) {
        const { SMART_CONSENT } = await import("../ui/floor-regions-ui.mjs");
        const ok = await foundry.applications.api.DialogV2.confirm({ window: { title: "Map painting: smart model" }, content: `<p>${SMART_CONSENT}</p>` });
        if (!ok) throw new Error("declined");
        try { globalThis.localStorage?.setItem(SAM_PREFS, JSON.stringify({ ...samPrefs(), smartAgreed: SMART_MODEL.repo })); } catch { /* storage unavailable */ }
      }
      samStatus("Loading the smart model…");
      const seg = await smartModelShared({ onProgress: (loaded, total) => samStatus(`${cached ? "Loading" : "Downloading"} the smart model… ${Math.round((loaded / Math.max(1, total)) * 100)}%`) });
      samStatus(seg.device === "webgpu" ? "The smart model is reading the map…" : "The smart model is reading the map (no WebGPU here, so this takes a while)…");
      const view = await seg.read(fl.map.rgba, fl.map.width, fl.map.height);
      if (decorBrushing !== state) { void seg.drop(view); return; }
      sam.ready = { seg, view }; samStatus("");
    })().catch((err) => {
      sam.loading = null; samStatus("");
      if (err?.message !== "declined") { console.warn("Animater | map painting smart model", err); ui.notifications?.warn?.("The smart model could not load, so Edges is back on Colour."); }
      if (decorBrushing === state) state.bar?.setEdges("colour");
    });
    // The model's outline under a point of the map image (pure: floor-brush modelMaskFor).
    // (Asked as Floor regions' Smart selection asks about a click: the point and four round it, the outline they most agree
    // on, kept to the clicked floor's colours, so a bush or a rock inside the outline is not painted.)
    // `quick` (the hover): the point alone, one call.
    const askModel = async (q, { quick = false } = {}) => {
      const m = fl.map, at = { x: Math.round(q.x), y: Math.round(q.y) };
      if (quick) { const r = await sam.ready.seg.masks(sam.ready.view, [{ ...at, label: 1 }]); return modelMaskFor({ masks: r.masks, scores: r.scores, rgba: m.rgba, width: m.width, height: m.height, at: q }); }
      const sets = [];
      // (A breath between the model's calls, so the screen keeps drawing while it answers.)
      for (const spot of smartNearbyClicks(at, m.width, m.height)) { sets.push((await sam.ready.seg.masks(sam.ready.view, [spot])).masks); await new Promise((r) => setTimeout(r, 0)); }
      return modelMaskFor({ sets, rgba: m.rgba, width: m.width, height: m.height, at: q });
    };
    // Lift from map (engines/mapbuild/map-lift.mjs): a click on a thing painted into the map's picture — a bush, a rock, a
    // barrel — cuts it out and lays it as a tile exactly over where it was painted, told to stand as an object. From then
    // on it is the engines': its shadow turns with the sun, snow lies on it, it can be given a material and broken.
    // The outline is the smart model's, the same one Edges: Model asks; the picture is cut from the map's full picture,
    // not the smaller one the model read, and kept in the world's own folder.
    const lf = { busy: false, picture: null, from: "" };
    const liftOn = () => brushChoices().lift === true && !floorsOn() && !heightsOn() && !pathsOn() && !selectOn() && !wallsOn();
    const liftPicture = async (src) => { if (lf.from === src && lf.picture) return lf.picture; const img = new Image(); img.crossOrigin = "anonymous"; await new Promise((done, fail) => { img.onload = done; img.onerror = () => fail(new Error("the map picture could not be read")); img.src = src; }); lf.picture = img; lf.from = src; return img; };
    const liftAt = async (p) => {
      if (lf.busy) return;
      lf.busy = true;
      try {
        await readMap();
        const m = fl.map; if (!m) { ui.notifications?.warn?.(`Animater: ${fl.why || "this level has no map picture to lift from."}`); return; }
        if (!sam.ready) { void loadSam(); ui.notifications?.info?.("Animater: the smart model is getting ready; click the thing again in a moment."); return; }
        const q = toImage(p); if (q.x < 0 || q.y < 0 || q.x >= m.width || q.y >= m.height) return;
        const answer = await sam.ready.seg.masks(sam.ready.view, [{ x: Math.round(q.x), y: Math.round(q.y), label: 1 }]);
        const mask = liftMask({ masks: answer.masks, scores: answer.scores, width: m.width, height: m.height }), found = mask ? maskBox(mask, m.width, m.height) : null;
        if (!found || found.count < 12) { ui.notifications?.info?.("Animater: nothing was found there to lift. Click nearer the middle of the thing."); return; }
        const src = canvas.level?.background?.src, img = await liftPicture(src), box = roomyBox(found, m.width, m.height), at = liftPlaces(box, m, { width: img.naturalWidth, height: img.naturalHeight });
        const cut = document.createElement("canvas"); cut.width = at.cut.width; cut.height = at.cut.height;
        const g = cut.getContext("2d", { willReadFrequently: true }); g.drawImage(img, at.source.x, at.source.y, at.source.width, at.source.height, 0, 0, cut.width, cut.height);
        const px = g.getImageData(0, 0, cut.width, cut.height);
        g.putImageData(new ImageData(cutPixels(px.data, cut.width, cut.height, mask, m.width, m.height, box), cut.width, cut.height), 0, 0);
        const Picker = foundry.applications.apps.FilePicker.implementation, folder = `worlds/${game.world.id}/animater-lifted`;
        const blob = await new Promise((done) => cut.toBlob(done, "image/webp", 0.95)); if (!blob) throw new Error("the cut picture could not be made");
        try { await Picker.createDirectory("data", folder, { notify: false }); } catch { /* there already */ }
        const saved = (await Picker.upload("data", folder, new File([blob], `lifted-${canvas.scene.id}-${Date.now().toString(36)}.webp`, { type: "image/webp" }), {}, { notify: false }))?.path;
        if (!saved) throw new Error("the cut picture could not be saved");
        const level = canvas.level, data = liftTileData({ src: saved, scene: at.scene, stands: brushChoices().liftStands, tree: brushChoices().liftTree, breaks: brushChoices().liftBreaks, per: Number(canvas.grid?.distance) || 5, levelId: level?.id ?? null, elevation: Number(level?.elevation?.base ?? level?.elevation?.bottom) || 0 });
        const [made] = await canvas.scene.createEmbeddedDocuments("Tile", [data]);
        if (made) { rememberDecorStep({ kind: "tile", id: made.id, data: made.toObject() }); ui.notifications?.info?.(`Animater: lifted. It stands on the map as a tile now; Ctrl+Z puts it back in the picture.${data.flags.animater.prop && canvas.scene.flags?.animater?.breakableProps !== true ? " Breakable props is off for this scene: it breaks once that is on (Scene configuration → Animater)." : ""}`); }
      } catch (err) { console.warn("Animater | lift from map", err); ui.notifications?.warn?.(`Animater: that could not be lifted (${err?.message ?? err}).`); }
      finally { lf.busy = false; }
    };
    // Heights: Raise is a brush, as Floors is (Edges and How alike, the brush's size): a stroke grows the raised part it starts on,
    // or, on lower ground, raises a new one a step over it, joining any of that height it touches; Shift-drag rubs out of the
    // raised part it starts on. Each saved as the stroke ends. Ramps are dragged, and the wheel over a raised part sets its height.
    const heightBegin = (p, erase) => {
      if (!fl.map) { void readMap().then(() => { if (fl.why) ui.notifications?.warn?.(fl.why); refreshStatus(); }); refreshStatus(); return false; }
      if (fl.finishing) return false;
      const model = modelOn() && !erase;
      if (model && !sam.ready) { void loadSam(); ui.notifications?.info?.("The smart model is getting ready; paint again in a moment (or set Edges to Colour)."); return false; }
      const m = fl.map, q = toImage(p), { field } = heightsHere(), part = field.partAt(p);
      if (erase && !part) return false;
      fl.stroke = new Uint8Array(m.width * m.height); fl.erasing = erase; fl.seed = floorColourAt(m.rgba, m.width, m.height, q.x, q.y);
      // (Started on a raised part: that height. On lower ground: a step over it.)
      fl.heights = { height: part ? part.height : nextHeight(field.groundAt(p), true, heightStep()) };
      // Raising keeps off nothing (raised ground lies over any floor); rubbing out takes only from the parts of that height.
      fl.claimed = erase ? notHeight(fl.heights.height) : new Uint8Array(m.width * m.height);
      fl.model = model; fl.dabs = []; fl.asking = null; fl.within = model ? new Uint8Array(m.width * m.height) : null;
      if (model && fl.hoverWithin?.[Math.round(q.y) * m.width + Math.round(q.x)]) fl.within.set(fl.hoverWithin);
      hideHover(); return true;
    };
    // A raised part's outline in the map image's pixels, as the floor brush keeps its floors' (areaPixels).
    const heightPixels = (part) => { const m = fl.map, sx = m.width / m.rect.width, sy = m.height / m.rect.height, img = (pts) => Array.from(pts, (v, i) => (i % 2 ? (v - m.rect.y) * sy : (v - m.rect.x) * sx)); const loops = []; for (const a of part.areas) { loops.push({ points: img(a), hole: false }); for (const h of a.holes ?? []) loops.push({ points: img(h), hole: true }); } return floorAreaPixels(loops, m.width, m.height); };
    const heightSaved = () => heightsHere().parts.map((part) => ({ regionId: part.id, floor: `h${part.height}`, pixels: heightPixels(part) }));
    const notHeight = (height) => { const out = new Uint8Array(fl.map.width * fl.map.height).fill(1); for (const s of heightSaved()) if (s.floor === `h${height}`) for (const px of s.pixels) out[px] = 0; return out; };
    const heightFinish = async () => {
      const m = fl.map, height = fl.heights.height;
      try {
        // (Raised ground is solid: the holes Colour edges leave in a stroke over textured ground are filled; each would be a cliff.)
        const stroke = fl.erasing ? fl.stroke : cleanSelection(fl.stroke, m.width, m.height, []);
        const plan = planFloorStroke({ saved: heightSaved(), floor: `h${height}`, stroke, erase: fl.erasing, width: m.width, height: m.height });
        const scene = canvas.scene, shapesOf = (loops) => floorRegionData({ loops }, { sceneRect: m.rect, imageWidth: m.width, imageHeight: m.height }).shapes;
        const updates = [], creates = [], removes = [];
        for (const u of plan.updates) { const doc = scene.regions.get(u.regionId); if (!doc) continue; const before = doc.toObject().shapes, after = shapesOf(u.loops); await doc.update({ shapes: after }); updates.push({ id: doc.id, before, after }); }
        for (const id of plan.removes) { const doc = scene.regions.get(id); if (!doc) continue; const data = doc.toObject(); delete data._id; await doc.delete(); removes.push({ id, data }); }
        for (const made of plan.creates) { const data = heightRegionData({ shapes: shapesOf(made.loops), height, levelId: m.levelId ?? null, units: heightUnits() }); const [doc] = await scene.createEmbeddedDocuments("Region", [data]); if (doc) creates.push({ id: doc.id, data }); }
        if (updates.length || creates.length || removes.length) rememberDecorStep({ kind: "floor", updates, creates, removes });
      } catch (err) { console.warn("Animater | heights", err); ui.notifications?.warn?.("The raised ground could not be saved."); }
    };
    const layRamp = async (drag) => {
      const kind = drag.ramp.kind ?? "ramp", ramp = rampFromDrag({ a: drag.ramp.a, b: drag.ramp.b, w: drag.ramp.w, field: heightsHere().field, min: grid() * 0.5, kind });
      if (!ramp) { refreshHeights(); ui.notifications?.info?.(kind === "bridge" ? "A bridge spans from raised ground: drag from one raised part to another." : `A ${kind} climbs a raised edge: drag from lower ground up onto a raised part.`); return; }
      try { const data = rampRegionData({ ...ramp, levelId: canvas.level?.id ?? null }); const [doc] = await canvas.scene.createEmbeddedDocuments("Region", [data]); if (doc) rememberDecorStep({ kind: "floor", updates: [], creates: [{ id: doc.id, data }], removes: [] }); }
      catch (err) { console.warn("Animater | heights", err); ui.notifications?.warn?.("The ramp could not be saved."); }
      if (decorBrushing === state) { refreshHeights(); refreshStatus(); }
    };
    // An open-edge stroke saved onto each raised part whose rim it crossed (or, closing, taken off them), one step to take back.
    const saveOpenEdges = async (open) => {
      const changed = [];
      try {
        for (const part of heightsHere().parts) {
          const touched = open.circles.filter((c) => edgeTouches(part, c)); if (!touched.length) continue;
          const doc = canvas.scene.regions.get(part.id); if (!doc) continue;
          const before = Array.isArray(doc.flags?.[ID]?.openEdges) ? doc.flags[ID].openEdges : [];
          const after = open.erase ? before.filter(([x, y, r]) => !open.circles.some((c) => Math.hypot(x - c.x, y - c.y) < r + c.r)) : [...before, ...touched.map((c) => [c.x, c.y, c.r])].slice(-OPEN_EDGES_MOST);
          if (after.length === before.length && open.erase) continue;
          await doc.update({ [`flags.${ID}.openEdges`]: after }); changed.push({ id: doc.id, before, after });
        }
        if (changed.length) rememberDecorStep({ kind: "open", changed });
        else if (!open.erase) ui.notifications?.info?.("Alt-drag along a raised part's edge to open it.");
      } catch (err) { console.warn("Animater | heights", err); }
      if (decorBrushing === state) { refreshHeights(); refreshStatus(); }
    };
    const removeHeight = async (id) => {
      const doc = canvas.scene?.regions?.get(id); if (!doc) return;
      try { const data = doc.toObject(); delete data._id; await doc.delete(); rememberDecorStep({ kind: "floor", updates: [], creates: [], removes: [{ id, data }] }); }
      catch (err) { console.warn("Animater | heights", err); }
      if (hz.sel === id) hz.sel = null;
      if (decorBrushing === state) { refreshHeights(); refreshStatus(); }
    };
    // True when a stroke began (the pointer then paints it as a floor stroke is painted).
    const heightsDown = (p, shift, alt = false) => {
      const { field } = heightsHere(), ramp = field.rampAt(p)?.ramp;
      // Alt-drag along a raised part's rim opens that stretch of its edge (no cliff, no walls); with Shift, closes it again.
      if (alt && brushChoices().heightMode === "raise") { const r = Math.max(grid() * 0.25, (sizeNow() * grid()) / 2); hz.open = { erase: shift, r, circles: [{ x: Math.round(p.x), y: Math.round(p.y), r: Math.round(r) }] }; state.down = true; refreshHeights(); return false; }
      if (brushChoices().heightMode === "ramp") {
        if (shift) { const hit = ramp ?? field.partAt(p); if (hit) void removeHeight(hit.id); return false; }
        // (A ramp or a bridge as wide as the brush: a whole side of a raised part can be a slope. A ladder or a rope its own width.)
        const kind = brushChoices().crossKind, w = kind === "ladder" ? grid() * 0.45 : kind === "rope" ? grid() * 0.3 : Math.max(grid() * 0.5, sizeNow() * grid());
        hz.drag = { ramp: { a: p, b: p, w, kind } }; state.down = true; return false;
      }
      if (shift && ramp) { void removeHeight(ramp.id); return false; }
      return heightBegin(p, shift);
    };
    // The wheel over a raised part: a step higher or lower, shown at once and saved once the wheel rests.
    const flushWheel = () => {
      clearTimeout(hz.wheelTimer); const w = hz.wheel; hz.wheel = null; if (!w || w.height === w.from) return;
      const doc = canvas.scene?.regions?.get(w.id); if (!doc) return;
      void doc.update({ ...(/^Raised\b/.test(doc.name ?? "") ? { name: heightName(w.height, heightUnits()) } : {}), [`flags.${ID}.height`]: w.height }).then(() => rememberDecorStep({ kind: "height", id: w.id, before: w.from, after: w.height })).catch((err) => console.warn("Animater | heights", err));
    };
    const wheelHeight = (part, up) => {
      if (hz.wheel && hz.wheel.id !== part.id) flushWheel();
      hz.sel = part.id; const next = nextHeight(shownHeight(part), up, heightStep());
      if (hz.wheel) hz.wheel.height = next; else hz.wheel = { id: part.id, from: part.height, height: next };
      hz.hoverText = `Over: raised ${next} ${heightUnits()} · a stroke grows it, the wheel raises or lowers it, Shift-drag rubs it out`;
      refreshHeights(); refreshStatus();
      clearTimeout(hz.wheelTimer); hz.wheelTimer = setTimeout(flushWheel, 350);
    };
    const floorBegin = (p, erase) => {
      if (!fl.map) { void readMap().then(() => { if (fl.why) ui.notifications?.warn?.(fl.why); refreshStatus(); }); refreshStatus(); return false; }
      if (fl.finishing) return false;
      const model = modelOn() && !erase;
      if (model && !sam.ready) { void loadSam(); ui.notifications?.info?.("The smart model is getting ready; paint again in a moment (or set Edges to Colour)."); return false; }
      const m = fl.map, c = brushChoices(), q = toImage(p);
      fl.stroke = new Uint8Array(m.width * m.height); fl.erasing = erase; fl.seed = floorColourAt(m.rgba, m.width, m.height, q.x, q.y); fl.heights = null;
      // Painting keeps off the other floors' regions; rubbing out takes only from the picked floor's.
      fl.claimed = erase ? notFloor(brushKey(c), brushPool(c)) : claimedBy(brushKey(c), brushPool(c));
      // With the model, the stroke paints inside the outlines it has asked for, starting from the one hovering already found.
      fl.model = model; fl.dabs = []; fl.asking = null; fl.within = model ? new Uint8Array(m.width * m.height) : null;
      if (model && fl.hoverWithin?.[Math.round(q.y) * m.width + Math.round(q.x)]) fl.within.set(fl.hoverWithin);
      hideHover(); return true;
    };
    const radiusNow = () => ((sizeNow() * grid()) / 2) * (fl.map.width / fl.map.rect.width);
    const paintDab = (q) => {
      const m = fl.map, c = brushChoices();
      const cells = floorDabCells({ rgba: m.rgba, width: m.width, height: m.height, x: q.x, y: q.y, radius: radiusNow(), seed: fl.seed, tolerance: c.tol, smart: c.smart && !fl.erasing, allowed: (i) => !fl.claimed[i], within: fl.model ? fl.within : null });
      for (const i of cells) fl.stroke[i] = 1;
      showStroke(cells);
    };
    // A dab whose middle lies outside the outlines so far asks the model about it (one question at a time); when the answer
    // comes, every dab of the stroke paints again inside the outlines.
    const askAt = (q) => {
      if (fl.asking) return;
      const stroke = fl.stroke;
      fl.asking = askModel(q).then((mask) => {
        if (fl.stroke !== stroke) return;
        if (mask) for (let i = 0; i < mask.length; i++) if (mask[i]) fl.within[i] = 1;
        for (const d of fl.dabs) paintDab(d);
      }).catch((err) => console.warn("Animater | map painting smart model", err)).finally(() => {
        if (fl.stroke !== stroke) return; fl.asking = null;
        const last = fl.dabs.at(-1); if (last && !fl.within[Math.round(last.y) * fl.map.width + Math.round(last.x)]) askAt(last);
      });
    };
    const floorDab = (p) => {
      const q = toImage(p);
      if (!fl.model) return paintDab(q);
      fl.dabs.push(q);
      if (fl.within[Math.round(q.y) * fl.map.width + Math.round(q.x)]) paintDab(q); else askAt(q);
    };
    // (Always in a finally: `fl.finishing` holds every new stroke off while one is being saved, so a throw on the way out left the
    // brush showing what a dab would do and doing nothing, until the scene changed or the page was reloaded.)
    const floorFinish = async () => { try { await floorSave(); } finally { fl.finishing = false; } };
    const floorSave = async () => {
      // (A stroke still waiting on the model's answer is saved once it comes.)
      fl.finishing = true;
      while (fl.asking) await fl.asking;
      if (fl.heights) { await heightFinish(); fl.heights = null; if (decorBrushing === state) { clearStroke(); refreshHeights(); refreshStatus(); } return; }
      const c = brushChoices(), saved = brushPool(c), m = fl.map;
      try {
        // (The planner joins by the floor it is given: water's kind is part of that key, so one kind never folds into another's region.)
        const plan = planFloorStroke({ saved: saved.map((s) => ({ ...s, floor: floorKey(s) })), floor: brushKey(c), stroke: fl.stroke, erase: fl.erasing, width: fl.map.width, height: fl.map.height });
        const scene = canvas.scene, opts = { sceneRect: m.rect, imageWidth: m.width, imageHeight: m.height, levelId: m.levelId }, shapesOf = (loops) => floorRegionData({ loops }, opts).shapes;
        const updates = [], creates = [], removes = [];
        for (const u of plan.updates) { const doc = scene.regions.get(u.regionId); if (!doc) continue; const before = doc.toObject().shapes, after = shapesOf(u.loops); await doc.update({ shapes: after }); updates.push({ id: doc.id, before, after }); }
        for (const id of plan.removes) { const doc = scene.regions.get(id); if (!doc) continue; const data = doc.toObject(); delete data._id; await doc.delete(); removes.push({ id, data }); }
        const names = scene.regions.map((r) => r.name);
        for (const made of plan.creates) {
          const data = c.cave ? toCaveRegionData({ loops: made.loops }, { ...opts, ...c.cave, name: floorRegionName(c.cave.cavern, names, caveName) })
            : floorRegionData({ loops: made.loops }, { ...opts, name: floorRegionName(c.floor, names), floor: c.floor, texture: c.texture, pattern: c.pattern, waterKind: c.waterKind, overWater: c.overWater, edge: c.edge === BRUSH_EDGE.usual ? "" : c.edge });
          const [doc] = await scene.createEmbeddedDocuments("Region", [data]); if (doc) { creates.push({ id: doc.id, data }); names.push(data.name); }
        }
        if (updates.length || creates.length || removes.length) rememberDecorStep({ kind: "floor", updates, creates, removes });
      } catch (err) { console.warn("Animater | map painting floors", err); ui.notifications?.warn?.("The floor could not be saved."); }
      if (decorBrushing === state) { clearStroke(); refreshFloors(); refreshStatus(); }
    };
    const regionHooks = ["createRegion", "updateRegion", "deleteRegion"].map((hook) => [hook, Hooks.on(hook, () => { if (decorBrushing === state && !state.down) { refreshFloors(); refreshHeights(); refreshStatus(); } })]);
    // The ghost: one dab's worth laid out round the pointer (the very ones a click puts down), drawn again only when the choices change.
    const refreshGhost = () => {
      const radius = (sizeNow() * grid()) / 2, using = paintWith(), key = JSON.stringify([using, radius, state.ghostSeed]);
      if (key === state.ghostKey) return;
      state.ghostKey = key;
      for (const c of ghost.removeChildren()) { try { c.destroy(); } catch { /* gone */ } }
      const placed = [];
      for (let i = 0, n = dabCount(using.density); i < n; i++) { const d = stampAny({ own: using.own, x: 0, y: 0, radius, grid: grid(), kinds: using.kinds, seed: state.ghostSeed * 131 + i * 7919, existing: placed, scale: using.scale, turn: using.turn }); if (d) placed.push(d); }
      state.ghostItems = placed;
      const look = decorLook({ where: brushChoices().where });
      for (const d of [...placed].sort((a, b) => (DECOR_KINDS[a.kind].flat ? 0 : 1) - (DECOR_KINDS[b.kind].flat ? 0 : 1) || a.size - b.size)) { const s = decorations.sprite(d, look); if (s) ghost.addChild(s); }
    };
    const draw = () => {
      ring.clear();
      // Paths have no brush either: the line so far, and where the next point would take it.
      // Select has none: a ring round what is picked, and round what a click would pick.
      sl.overlay.visible = selectOn();
      if (selectOn()) { ghost.visible = false; fl.overlay.visible = false; wl.overlay.visible = false; pt.overlay.visible = false; selectDraw(); return; }
      pt.overlay.visible = pathsOn();
      if (pathsOn()) { ghost.visible = false; fl.overlay.visible = false; wl.overlay.visible = false; pathPreview(); return; }
      const floors = floorsOn(); fl.overlay.visible = floors;
      // Walls have no brush and lay no decoration: the ring and the ghost would both be lying about what a drag does.
      if (wallsOn()) { ghost.visible = false; wl.overlay.visible = true; if (!state.down) wallsHover(); return; }
      wl.overlay.visible = false;
      // (Lifting has no brush and lays nothing: no ring, no ghost.)
      if (liftOn()) { ghost.visible = false; fl.overlay.visible = false; return; }
      if (heightsOn()) {
        ghost.visible = false;
        // (Raise is a brush: its ring, in the raised ground's colour.)
        if (brushChoices().heightMode === "raise" && state.at) { ring.lineStyle(2, state.erasing ? 0xff7a64 : 0xd9b46a, 0.95); ring.drawCircle(state.at.x, state.at.y, (sizeNow() * grid()) / 2); }
        return;
      }
      const showGhost = !!state.at && !state.down && !state.erasing && !floors; ghost.visible = showGhost;
      if (!state.at) return;
      if (showGhost) { refreshGhost(); ghost.position.set(state.at.x, state.at.y); }
      // On Floors the ring is in the floor's colour.
      const ringTint = state.erasing ? 0xff7a64 : floors ? (Number.parseInt(String(floorTint(brushChoices().floor)).slice(1), 16) || 0xffffff) : 0xffffff;
      ring.lineStyle(2, ringTint, 0.95); ring.drawCircle(state.at.x, state.at.y, (sizeNow() * grid()) / 2);
    };
    // Where a stroke goes: the region the brush was opened on; else the region it starts in; else a new one round it.
    const begin = (p) => {
      const target = doc ?? decorBrushTarget(p);
      if (target) { const s = decorSettings(target.flags?.[ID]?.decor) ?? { brushed: [], erased: [] }; Object.assign(state, { id: target.id, doc: target, brushed: [...s.brushed], erased: [...s.erased], circles: [], fresh: null }); }
      else { const c = brushChoices(); Object.assign(state, { id: NEW_DECOR_REGION, doc: null, brushed: [], erased: [], circles: [], fresh: { where: c.where, kinds: Object.fromEntries(c.kinds.map((k) => [k, { size: 1, amount: 1 }])) } }); }
    };
    const paintWith = () => {
      // The kind picked on the bar, at the bar's size. (Into a region, its own Size and the kind's size there apply as it is drawn, so
      // turning them later scales what was painted too.)
      const c = brushChoices();
      // (One of the GM's own pictures, when that is what is picked: laid in place of a kind of ours.)
      return { kinds: c.kinds.filter((id) => DECOR_KINDS[id]).map((id) => ({ id, size: 1, amount: 1 })), density: c.thick, scale: c.scale, turn: c.turn, own: c.ownDecor?.url ? { url: c.ownDecor.url, size: c.ownDecor.size, as: c.ownDecor.as } : null };
    };
    const stampAny = (given) => (given.own ? stampOwn(given) : stampDecor(given));
    const dabCount = (density) => Math.max(1, Math.round(sizeNow() * Math.max(0.2, density) * 1.5));
    // How it breaks, as picked on the bar for the kind (decor-options.mjs): saved on each one laid, never moving where it stands.
    // And the bar's Decoration height (how long its shadows reach), when it isn't the usual.
    const withProp = (d) => { const c = brushChoices(), look = d && c.tall !== 1 ? { ...d, tall: c.tall } : d; return look && Object.keys(c.prop ?? {}).length ? { ...look, prop: c.prop } : look; };
    const dab = (p, erase, first = false) => {
      const radius = (sizeNow() * grid()) / 2;
      if (erase) { state.brushed = state.brushed.filter((b) => (b.x - p.x) ** 2 + (b.y - p.y) ** 2 > radius * radius); if (state.doc) state.erased.push([Math.round(p.x), Math.round(p.y), Math.round(radius)]); }
      else {
        if (!state.doc) state.circles.push([Math.round(p.x), Math.round(p.y), Math.round(radius)]);
        const areas = state.doc ? regionAreas(state.doc) : null, { kinds, density, scale, turn, own } = paintWith();
        // A click lays exactly what its ghost showed; then a new ghost is dealt for the next.
        if (first && state.ghostItems.length) { for (const g of state.ghostItems) { const d = withProp({ ...g, x: Math.round(p.x + g.x), y: Math.round(p.y + g.y), seed: (g.seed ^ state.seed++) >>> 0 }); if (!areas || regionPointIn(d, areas)) state.brushed.push(d); } state.ghostSeed++; }
        else for (let i = 0, n = dabCount(density); i < n; i++) { const d = withProp(stampAny({ own, x: p.x, y: p.y, radius, grid: grid(), kinds, seed: state.seed++, existing: state.brushed, scale, turn })); if (d && (!areas || regionPointIn(d, areas))) state.brushed.push(d); }
      }
      decorBrushSyncSoon();
    };
    const finish = async () => {
      const { doc: target, brushed, erased, circles, fresh } = state;
      try {
        if (target) {
          // What it held before the stroke, for Ctrl+Z.
          const before = decorSettings(target.flags?.[ID]?.decor) ?? { brushed: [], erased: [] }, after = { brushed: brushed.slice(-600), erased: erased.slice(-400) };
          await target.update({ flags: { [ID]: { decor: after } } }, { render: false });
          rememberDecorStep({ kind: "edit", id: target.id, before: { brushed: before.brushed, erased: before.erased }, after });
        } else if (circles.length && brushed.length) {
          const data = { name: "Decorations", color: "#7a9a4a", shapes: strokeShapes(circles), flags: { [ID]: { decor: { on: true, where: fresh.where, density: 0, scale: 1, seed: state.seed, kinds: fresh.kinds, brushed: brushed.slice(-600), erased: [] } } } };
          const [made] = await canvas.scene.createEmbeddedDocuments("Region", [data]);
          if (made) rememberDecorStep({ kind: "create", id: made.id, data });
        }
      } catch (err) { console.warn("Animater | decorations brush", err); ui.notifications?.warn?.("The decorations could not be saved."); }
      if (decorBrushing === state) Object.assign(state, { id: null, doc: null, brushed: [], erased: [], circles: [], fresh: null });
    };
    // (A right-drag pans the map as ever, and a right-click does nothing to the brush: Esc puts it away.)
    // Walls (engines/motion/wall-paint.mjs): a drag lays a run of Foundry's own walls — which is what the vision and the
    // movement need — each carrying the material that paints it. Nothing of a map's existing walls is touched: Animater
    // paints only what was drawn here. Shift-click takes a painted wall away again.
    const wl = state.walls = { points: null, round: null, rect: null, move: null, rubbing: false, rubbed: new Set(), gone: [], overlay: new PIXI.Graphics() };
    wl.overlay.eventMode = "none"; top.addChild(wl.overlay);
    const wallsOn = () => brushChoices().tab === "walls";
    // To the nearest grid corner, which is where a wall belongs; the grid's own answer where Foundry gives one.
    const wallSnap = (p) => {
      try {
        const mode = CONST?.GRID_SNAPPING_MODES?.VERTEX;
        if (mode && canvas.grid?.getSnappedPoint) { const s = canvas.grid.getSnappedPoint(p, { mode, resolution: 1 }); if (Number.isFinite(s?.x)) return { x: s.x, y: s.y }; }
      } catch { /* an older grid, or a kind that has no corners */ }
      const g = grid(), r = canvas.dimensions?.sceneRect ?? { x: 0, y: 0 };
      return { x: r.x + Math.round((p.x - r.x) / g) * g, y: r.y + Math.round((p.y - r.y) / g) * g };
    };
    const wallsSame = (a, b) => a && b && Math.hypot(a.x - b.x, a.y - b.y) < 1;
    // The painted wall under the pointer, if any: only ones drawn here, never a wall the map came with.
    const wallsUnder = (p) => {
      // About the wall's own width, not half a square: on a 200px grid half a square was 100px, so rubbing out near a
      // corner took the wall round the corner with it and left the room full of gaps.
      const reach = grid() * Math.max(WALL_THICK, 0.12);
      let best = null;
      for (const w of canvas.walls?.placeables ?? []) {
        if (!WALL_MATERIAL_IDS.includes(w.document.flags?.[ID]?.material)) continue;
        // One already rubbed out this stroke: its placeable is still on the canvas for a frame or two after its
        // document has gone, and asking Foundry to delete it again is what shouted "Wall ... does not exist!".
        if (wl.rubbed.has(w.id) || !w.document.parent?.walls?.get(w.id)) continue;
        const [x1, y1, x2, y2] = w.document.c, dx = x2 - x1, dy = y2 - y1, len2 = dx * dx + dy * dy || 1;
        const t = Math.max(0, Math.min(1, ((p.x - x1) * dx + (p.y - y1) * dy) / len2));
        const away = Math.hypot(p.x - (x1 + dx * t), p.y - (y1 + dy * t));
        if (away <= reach && (!best || away < best.away)) best = { doc: w.document, away };
      }
      return best?.doc ?? null;
    };
    // Erase is a mode of its own on the bar, with Shift as the shortcut either way round: a GM should be able to see
    // that the next drag takes walls away, not have to remember it.
    const wallsErasing = (shift) => (brushChoices().wallMode === "erase") !== (shift === true);
    // Rubbing out is a drag, so the same wall comes under the pointer many times over: each is remembered, and asked
    // to go only once. A delete that fails because somebody else got there first is not worth shouting about.
    const wallsRub = (p) => {
      const had = wallsUnder(p);
      if (!had) return false;
      wl.rubbed.add(had.id);
      wl.gone.push(had.toObject());
      void Promise.resolve(had.delete()).catch(() => { /* already gone */ });
      return true;
    };
    // A doorway is cut, not drawn: the wall under the click is split, and the middle of it becomes a door of Foundry's
    // own with the leaf's kind on it. The stone either side carries on exactly as it was, which is why a doorway reads
    // as a gap in a wall rather than as something laid over one.
    // A window set into an opening. One that opens and closes is left as the wall has it — window-state.mjs shapes its
    // edge from its own flags, as it always has. One that never closes is an opening in the stone, so sight goes
    // through it; an arrow slit is deep enough that sound does not.
    const windowDoc = (c, keep, choice) => {
      const kind = WINDOW_ART[choice.windowKind] ? choice.windowKind : windowFor(keep.material);
      const flags = { ...keep, window: kind, windowOpen: false, windowSlats: false, windowWalk: choice.windowWalk === true, swing: choice.swing === "out" ? "out" : "in", ...(choice.windowCover ? { windowCover: String(choice.windowCover).slice(0, 400) } : {}) };
      const doc = { c, flags: { [ID]: flags } };
      // (0 is NONE: it lets that sense through. The named constants are a deprecated proxy that warns on every read,
      // so the numbers are used here as engines/motion/window-state.mjs uses them.)
      if (!WINDOW_ART[kind].opens) {
        doc.sight = 0;
        if (kind !== "arrowWindow") doc.sound = 0;
      }
      return doc;
    };
    // What is in an opening is changed by clicking it, rather than being refused: a door becomes another kind of door,
    // or a window, and the other way about. The stone either side is not touched — only what hangs in the gap.
    const wallsFillOpening = async (found, as, choice) => {
      const own = found.flags?.[ID] ?? {}, was = found.toObject();
      const NORMAL = 20, swing = choice.swing === "out" ? "out" : "in";
      // Taking a flag away: v14 wants a ForcedDeletion, and warns on the old `-=` spelling. Older cores only know `-=`.
      const forget = (...fields) => Object.fromEntries(fields.map((f) => {
        const Gone = foundry?.data?.operators?.ForcedDeletion;
        return Gone ? [`flags.${ID}.${f}`, new Gone()] : [`flags.${ID}.-=${f}`, null];
      }));
      let change;
      if (as === "window") {
        const kind = WINDOW_ART[choice.windowKind] ? choice.windowKind : windowFor(own.material);
        const opens = WINDOW_ART[kind].opens;
        // (0 is NONE, 20 NORMAL. A window that closes is left as the wall has it — window-state.mjs shapes its edge.)
        change = {
          door: 0, ds: 0, sight: opens ? NORMAL : 0, sound: opens || kind === "arrowWindow" ? NORMAL : 0,
          [`flags.${ID}.window`]: kind, [`flags.${ID}.windowOpen`]: false, [`flags.${ID}.windowSlats`]: false,
          [`flags.${ID}.windowWalk`]: choice.windowWalk === true, [`flags.${ID}.swing`]: swing, [`flags.${ID}.windowCover`]: choice.windowCover ? String(choice.windowCover).slice(0, 400) : null,
          ...forget("door", "hinge"),
        };
      } else {
        change = {
          door: 1, ds: 0, sight: NORMAL, sound: NORMAL,
          [`flags.${ID}.door`]: DOOR_KINDS[choice.doorKind] ? choice.doorKind : doorFor(own.material),
          [`flags.${ID}.hinge`]: choice.doorFlip ? "far" : "near", [`flags.${ID}.swing`]: swing, [`flags.${ID}.doorCover`]: choice.doorCover ? String(choice.doorCover).slice(0, 400) : null,
          ...forget("window", "windowOpen", "windowSlats", "windowWalk"),
        };
      }
      try {
        await found.update(change);
        rememberDecorStep({ kind: "walls", made: [found.toObject()], gone: [was] });
      } catch (err) { ui.notifications?.warn("Animater: that opening could not be changed."); console.warn("Animater | opening", err); }
    };
    const wallsCutDoor = async (p, as = "door") => {
      const thing = as === "window" ? "window" : "doorway";
      const found = wallsUnder(p);
      if (!found) { ui.notifications?.info(`Animater: click a painted wall to cut a ${thing} in it.`); return; }
      if (Number(found.door) > 0 || found.flags?.[ID]?.window) { await wallsFillOpening(found, as, brushChoices()); return; }
      const g = grid(), choice = brushChoices();
      const own = found.flags?.[ID] ?? {}, material = own.material;
      const kind = DOOR_KINDS[choice.doorKind] ? choice.doorKind : doorFor(material);
      // A GM draws a wall a square at a time, so the wall clicked on is usually one square long. The opening is cut
      // from the whole straight stretch it belongs to, not from that one square, or the bar could ask for three
      // squares and get one (Roi: "this is NOT 3 squares wide").
      const stretch = alongStretch(paintWallList(), found.id);
      if (!stretch) { ui.notifications?.info(`Animater: click a painted wall to cut a ${thing} in it.`); return; }
      const { a: head, d, length: len, parts } = stretch;
      // As wide as the bar asks for, but never wider than the wall it is cut from.
      const wide = Math.min(len * 0.9, g * (choice.doorWide ?? 1));
      // Where along the wall: under the click, then slid so it sits wholly inside the wall it is cut from.
      const t = Math.max(wide / 2, Math.min(len - wide / 2, ((p.x - head[0]) * d[0] + (p.y - head[1]) * d[1])));
      // A stub too short to be a wall is not dropped — dropping it left a hole in the room (Roi: "why is there a whole
      // in the wall it's supposed to be a complete room"). The doorway is slid flush to that end instead, so the stone
      // either side always reaches the corner it is meant to reach.
      const cut = doorwaySpan(len, t, wide);
      const at = (k) => [Math.round(head[0] + d[0] * k), Math.round(head[1] + d[1] * k)];
      const a = at(cut.from), b = at(cut.to);
      const keep = { ...own };
      const swing = choice.swing === "out" ? "out" : "in";
      const door = (one, two, hinge, pair = false) => ({ c: [...one, ...two], door: 1, ds: 0, flags: { [ID]: { ...keep, door: kind, hinge, swing, ...(pair ? { pair: true } : {}), ...(choice.doorCover ? { doorCover: String(choice.doorCover).slice(0, 400) } : {}) } } });
      // A pair is ONE doorway with one door in it, marked as a pair: one Foundry door, so one control and one thing
      // to open, and the painting hangs two leaves in it, each at its own end, meeting in the middle. Cut as two
      // Foundry doors it had two controls side by side and each half opened on its own, which is not a pair of hall
      // doors but two doors in one hole (Roi: "thats not how foundry double doors work").
      const pair = as !== "window" && choice.doorDouble === true && cut.to - cut.from > g * 0.5;
      const docs = as === "window"
        ? [windowDoc([...a, ...b], keep, choice)]
        : [door(a, b, choice.doorFlip ? "far" : "near", pair)];
      // Every wall the opening reaches into goes, and whatever is left of each at either end comes back as its own
      // wall, keeping that wall's own material and years.
      const gone = [];
      const SCRAP = 1; // a leftover shorter than this is not a wall, it is a rounding error
      for (const part of parts) {
        if (part.to <= cut.from + SCRAP || part.from >= cut.to - SCRAP) continue;
        const doc = canvas.scene?.walls?.get(part.id);
        if (!doc) continue;
        gone.push(doc);
        const mine = { ...(doc.flags?.[ID] ?? {}) };
        if (part.from < cut.from - SCRAP) docs.push({ c: [...at(part.from), ...a], flags: { [ID]: mine } });
        if (part.to > cut.to + SCRAP) docs.push({ c: [...b, ...at(part.to)], flags: { [ID]: mine } });
      }
      if (!gone.length) gone.push(found);
      try {
        const was = gone.map((doc) => doc.toObject());
        const made = await canvas.scene?.createEmbeddedDocuments("Wall", docs);
        await canvas.scene?.deleteEmbeddedDocuments("Wall", gone.map((doc) => doc.id));
        if (made?.length) rememberDecorStep({ kind: "walls", made: made.map((d) => d.toObject()), gone: was });
      } catch (err) { ui.notifications?.warn(`Animater: that ${thing} could not be cut.`); console.warn("Animater | opening", err); }
    };
    // A roof is laid over a room, not drawn: the click says which room, and the walls say where that room ends. A
    // click on a roof already there takes it off again.
    const roofHere = (p) => {
      const grid = canvas?.grid?.size ?? 100;
      return roofsOf(canvas?.scene?.flags?.[ID] ?? {}, { grid }).find((r) => underRoof(r.room, p.x, p.y)) ?? null;
    };
    // The room under a point, worked out at most once a square: walking a room is cheap, doing it sixty times a
    // second over every wall on the map is not.
    let roomSeen = { key: "", room: null };
    const roomUnder = (p) => {
      const g = grid(), key = `${Math.floor(p.x / g)},${Math.floor(p.y / g)}:${canvas.walls?.placeables?.length ?? 0}`;
      if (key === roomSeen.key) return roomSeen.room;
      const rect = canvas.dimensions?.sceneRect;
      const room = roomAt(p, (canvas.walls?.placeables ?? []).map((w) => ({ c: w.document.c })), {
        grid: g, most: 900,
        bounds: rect ? { x: rect.x, y: rect.y, w: rect.width, h: rect.height } : null,
      });
      roomSeen = { key, room };
      return room;
    };
    // A whole building: the room under the click, the painted walls that close it in — doorways and windows among
    // them, since those are walls too — and the roof over it. Foundry's own Walls layer moves walls and nothing else,
    // and a roof is a box kept in the scene's flags, so moving a house that way left its roof behind (Roi: "how do we
    // move a whole building somewhere else?").
    const buildingAt = (p) => {
      // The whole building, not the room clicked. Asked of roomUnder, a house with a wall down the middle answered
      // with half of itself, so Move building picked up one room and left the rest standing (Roi: "move building
      // doesnt select all the building"). building-plan.mjs walks the indoor squares straight through partitions,
      // which is the same question the Shift roof asks; roomUnder is only the fallback for a point that is not
      // indoors at all, where there is nothing to walk.
      const air = wallsOutsideAir();
      const whole = air
        ? buildingPlanAt(p, (canvas.walls?.placeables ?? []).map((w) => ({ c: w.document.c })), { grid: grid(), bounds: air.bounds, outside: air.outside })
        : null;
      const room = whole ?? roomUnder(p);
      if (!room) return null;
      const g = grid(), edge = g * 0.6;
      const round = { x: room.x - edge, y: room.y - edge, w: room.w + edge * 2, h: room.h + edge * 2 };
      const walls = (canvas.walls?.placeables ?? [])
        .filter((w) => WALL_MATERIAL_IDS.includes(w.document.flags?.[ID]?.material))
        .filter((w) => underRoof(round, (w.document.c[0] + w.document.c[2]) / 2, (w.document.c[1] + w.document.c[3]) / 2))
        .map((w) => w.document);
      if (!walls.length) return null;
      // Whichever roofs stand over this room: a roof is kept by its box, and the one over this room is the one whose
      // middle is in it.
      const roofs = (canvas.scene?.flags?.[ID]?.roofs ?? []).filter((r) => Number.isFinite(r?.x)
        && underRoof(round, r.x + r.w / 2, r.y + r.h / 2));
      return { room, walls, roofs };
    };
    // What the building would look like once it had been moved: its walls and its roof, drawn where they would land.
    const buildingShow = (move) => {
      wl.overlay.clear();
      if (!move) return;
      const [dx, dy] = move.by;
      wl.overlay.lineStyle({ width: Math.max(2, grid() * 0.08), color: 0xf3e4c4, alpha: 0.85, cap: "round" });
      for (const w of move.building.walls) {
        const [ax, ay, bx, by] = w.c;
        wl.overlay.moveTo(ax + dx, ay + dy); wl.overlay.lineTo(bx + dx, by + dy);
      }
      for (const r of move.building.roofs) {
        wl.overlay.lineStyle(2, 0xf3e4c4, 0.6);
        wl.overlay.drawRect(r.x + dx, r.y + dy, r.w, r.h);
      }
    };
    const buildingMove = async (move) => {
      const here = canvas?.scene;
      const [dx, dy] = move?.by ?? [0, 0];
      if (!here || (!dx && !dy)) return;
      const walls = move.building.walls.filter((w) => here.walls.get(w.id));
      const updates = walls.map((w) => ({ _id: w.id, c: [w.c[0] + dx, w.c[1] + dy, w.c[2] + dx, w.c[3] + dy] }));
      const was = (here.flags?.[ID]?.roofs ?? []);
      const moved = new Set(move.building.roofs.map((r) => r.id));
      const roofs = was.map((r) => (moved.has(r.id) ? { ...r, x: r.x + dx, y: r.y + dy } : r));
      try {
        // Where everything stood, and where it stands now: taken back, each goes back to exactly where it was, rather
        // than being stepped back by the same distance. A step is a sum, and sums go wrong when something else has
        // moved in between.
        const step = {
          kind: "moved",
          walls: walls.map((w, i) => ({ id: w.id, was: [...w.c], now: [...updates[i].c] })),
          roofs: [...moved].map((id) => { const r = was.find((x) => x.id === id); return { id, was: [r.x, r.y], now: [r.x + dx, r.y + dy] }; }),
        };
        if (updates.length) await here.updateEmbeddedDocuments("Wall", updates);
        if (moved.size) await here.update({ [`flags.${ID}.roofs`]: roofs });
        rememberDecorStep(step);
      } catch (err) { ui.notifications?.warn("Animater: that building could not be moved."); console.warn("Animater | move", err); }
    };
    const roofLay = async (p, whole = false) => {
      const here = canvas?.scene;
      if (!here) return;
      const was = roofsOf(here.flags?.[ID] ?? {}, { grid: canvas?.grid?.size ?? 100 });
      const had = was.find((r) => underRoof(r.room, p.x, p.y));
      if (had) {
        // Take it off again.
        await here.update({ [`flags.${ID}.roofs`]: (here.flags?.[ID]?.roofs ?? []).filter((r) => (r?.id ?? "") !== had.id) });
        return;
      }
      const grid = canvas.grid?.size ?? 100;
      // Shift lays one roof over the whole building rather than over the room clicked: a house with a wall down the
      // middle is two rooms and one roof (Roi: "we need to know how to deal with inside walls").
      const air = whole ? wallsOutsideAir() : null;
      const found = whole && air
        ? buildingPlanAt(p, (canvas.walls?.placeables ?? []).map((w) => ({ c: w.document.c })), { grid, bounds: air.bounds, outside: air.outside })
        : roomUnder(p);
      if (!found) { ui.notifications?.info(whole ? "Animater: no building there — the walls round that spot do not close anything in." : "Animater: that is not a room — the walls there do not close it in."); return; }
      const choice = brushChoices();
      // What the walls of that room are made of, so a roof can match them.
      const near = (canvas.walls?.placeables ?? []).filter((w) => WALL_MATERIAL_IDS.includes(w.document.flags?.[ID]?.material))
        .filter((w) => underRoof({ ...found, x: found.x - grid, y: found.y - grid, w: found.w + grid * 2, h: found.h + grid * 2 }, (w.document.c[0] + w.document.c[2]) / 2, (w.document.c[1] + w.document.c[3]) / 2));
      // Whether the room is round, asked of the walls rather than of the squares it covers. A tower two squares
      // across fills every square of its own box, so counting squares called it a box and refused it a cone; the
      // walls round it are a ring of short legs, most of them lying across the grid rather than along it.
      const legs = near.map((w) => w.document.c).filter(([ax, ay, bx, by]) => Math.hypot(bx - ax, by - ay) > 1);
      const askew = legs.filter(([ax, ay, bx, by]) => Math.abs(bx - ax) > 1 && Math.abs(by - ay) > 1).length;
      const round = legs.length >= 8 && askew >= legs.length * 0.5;
      // A round room's squares are not its size. The floor of a tower 3 squares across only fills the 2x2 of squares
      // its circle wholly covers, so a roof laid on that box stopped short of its own walls (Roi: "shouldnt the roof
      // pass the wall?"). Where the walls are a ring, the ring is what the roof is measured against.
      let box = { x: found.x, y: found.y, w: found.w, h: found.h };
      if (round) {
        // The ring itself, not whatever else stands nearby: its legs all lie the same distance from the middle of the
        // room, so the ones that do not are another building's walls and have no say in how far this roof reaches.
        const cx = found.x + found.w / 2, cy = found.y + found.h / 2;
        const outFrom = ([ax, ay, bx, by]) => Math.hypot((ax + bx) / 2 - cx, (ay + by) / 2 - cy);
        const askewLegs = legs.filter(([ax, ay, bx, by]) => Math.abs(bx - ax) > 1 && Math.abs(by - ay) > 1);
        const sorted = askewLegs.map(outFrom).sort((a, b) => a - b);
        const usual = sorted[Math.floor(sorted.length / 2)] || 0;
        const ring = usual > 0 ? legs.filter((l) => Math.abs(outFrom(l) - usual) <= usual * 0.25) : [];
        const xs = ring.flatMap(([ax, , bx]) => [ax, bx]), ys = ring.flatMap(([, ay, , by]) => [ay, by]);
        if (xs.length) {
          const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
          if (x1 > x0 && y1 > y0) box = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
        }
      }
      const room = { ...found, ...box, round };
      // A cone is a circle, so it only covers a room that is actually round — a tower, a mill. On a square or an
      // oblong one its corners are left open to the sky. The roof still goes on, it just takes the shape that fits,
      // and says so.
      if (choice.roofForm && !formFits(choice.roofForm, room, { grid })) {
        ui.notifications?.info("Animater: a conical roof only fits a round room, so this one takes the shape that does.");
      }
      const material = near[0]?.document?.flags?.[ID]?.material ?? "fieldstone";
      const roof = {
        id: foundry?.utils?.randomID?.() ?? `roof${Date.now()}`,
        x: Math.round(room.x), y: Math.round(room.y), w: Math.round(room.w), h: Math.round(room.h),
        kind: ROOF_IDS.includes(choice.roofKind) ? choice.roofKind : roofFor(material),
        form: ROOF_FORM_IDS.includes(choice.roofForm) ? choice.roofForm : undefined,
        age: Math.max(0, Math.min(1, Number(choice.roofAge) || 0)),
        chimney: choice.roofChimney === "brick" || choice.roofChimney === "stone" ? choice.roofChimney : null,
        dressed: choice.roofDressed === true,
        tint: choice.roofTint || null,
        // A picture of roofing laid on it in place of the painted courses (roof-cover.mjs), where the GM keeps it.
        ...(choice.roofCover ? { cover: String(choice.roofCover).slice(0, 400) } : {}),
        // What this building hangs out is its own, kept with it like its chimney and its colour — not a live
        // setting on the bar, which was both the same for every building and forgotten on reload.
        hangs: choice.dressingKind || "garlands",
        material,
        // Only the box is kept, and a round room's box is a square one's box, so whether the room was round is
        // remembered here: it is the one thing a cone needs and the box cannot say.
        round: formFits("cone", room, { grid }),
      };
      try { await here.update({ [`flags.${ID}.roofs`]: [...(here.flags?.[ID]?.roofs ?? []), roof] }); }
      catch (err) { ui.notifications?.warn("Animater: that roof could not be laid."); console.warn("Animater | roof", err); }
    };
    // A round room, laid as a ring of walls. A wall drawn by hand snaps to the grid's corners, so a circle could only
    // ever be stepped out of right angles, and a conical roof — which wants a room that is actually round — had
    // nothing to sit on (Roi: "i cant manage to put a circle wall to use conical roof"). Here the centre is a corner
    // and the drag is the radius; the ring itself is laid off the grid, which is what makes it round.
    // The shapes themselves are engines/motion/room-shapes.mjs; what is here is only where the drag started and
    // where the pointer is. A rectangle is dragged corner to corner and snaps to the grid both ends; a ring is laid
    // off the grid on purpose, which is what makes it round, so only its middle is snapped.
    const ringRoom = (middle, p) => roundRoom(middle, p, grid());
    const boxRoom = (corner, p) => rectRoom(corner, wallSnap(p), grid());
    // A region shaped to what the walls close in: click inside a room and it is drawn round that room, Shift-click
    // and it is drawn round the whole building, partitions and all (Roi: "is there a way to choose an area
    // delimited by walls and make that an animater region?"). Everything else that makes a region here works from
    // the map's picture or from a stroke; this one works from the stone.
    const roomRegion = async (p, whole = false) => {
      const air = wallsOutsideAir();
      if (!air) { ui.notifications?.info("Animater: the walls have not been worked out yet — try again in a moment."); return; }
      const g = grid();
      const walls = (canvas.walls?.placeables ?? []).map((w) => ({ c: w.document.c }));
      const cells = roomCells(p, walls, { grid: g, bounds: air.bounds, outside: air.outside, through: whole });
      if (!cells.size) { ui.notifications?.info("Animater: that spot is not inside anything — the walls there do not close it in."); return; }
      // In by the stone: a wall's own drawn half-thickness, taken from the thickest painted wall round this room so
      // the region never lies under one. A wall the map came with has no thickness of ours; those get the usual.
      const near = (canvas.walls?.placeables ?? []).filter((w) => {
        const own = w.document.flags?.[ID];
        if (!WALL_MATERIAL_IDS.includes(own?.material)) return false;
        const mx = (w.document.c[0] + w.document.c[2]) / 2, my = (w.document.c[1] + w.document.c[3]) / 2;
        return cells.has(`${Math.floor(mx / g)},${Math.floor(my / g)}`) || cells.has(`${Math.round(mx / g)},${Math.round(my / g)}`)
          || [...cells].some((k) => { const [cx, cy] = k.split(',').map(Number); return Math.abs(cx * g + g / 2 - mx) <= g && Math.abs(cy * g + g / 2 - my) <= g; });
      });
      const thick = Math.max(WALL_THICK, ...near.map((w) => Number(w.document.flags?.[ID]?.thick) || 0));
      const loops = roomOutline(cells, { grid: g, inset: thick * g });
      if (!loops.length) { ui.notifications?.info("Animater: that room has no outline to draw."); return; }
      // The biggest loop is the room's own edge; the rest are the holes in it, which the region keeps as holes.
      const span = (l) => { const xs = l.filter((_, i) => i % 2 === 0), ys = l.filter((_, i) => i % 2 === 1); return (Math.max(...xs) - Math.min(...xs)) * (Math.max(...ys) - Math.min(...ys)); };
      const sorted = loops.slice().sort((a, b) => span(b) - span(a));
      const data = {
        name: whole ? "Building" : "Room",
        color: "#6c8ebf",
        shapes: sorted.map((points, i) => ({ type: "polygon", points: points.map((n) => Math.round(n)), hole: i > 0 })),
        ...(canvas.level?.id ? { elevation: { bottom: Number(canvas.level?.elevation?.base) || 0 } } : {}),
      };
      try {
        const [made] = await canvas.scene.createEmbeddedDocuments("Region", [data]);
        if (made) {
          rememberDecorStep({ kind: "create", id: made.id, data });
          ui.notifications?.info(`Animater: a region over ${cells.size} square${cells.size === 1 ? "" : "s"}. Ctrl+Z takes it back.`);
        }
      } catch (err) { console.warn("Animater | room region", err); ui.notifications?.warn?.("That region could not be made."); }
    };
    // House styles (engines/mapbuild/house-styles.mjs): a click inside a building dresses it in the style picked in the
    // House styles window — its painted walls, the leaf in each doorway, the window in each opening, the roof over it
    // and its floor — changing what is there and moving nothing. Shift-click dresses one room's floor. Each dressing is
    // one step to take back, the whole map's included.
    const houseDel = () => { const Gone = foundry?.data?.operators?.ForcedDeletion; return Gone ? () => new Gone() : null; };
    // The squares a click means: the whole building (through its partitions), or with `room` the one room.
    const houseCells = (p, room = false) => {
      const air = wallsOutsideAir();
      if (!air) return null;
      const cells = roomCells(p, (canvas.walls?.placeables ?? []).map((w) => ({ c: w.document.c })), { grid: grid(), bounds: air.bounds, outside: air.outside, through: !room });
      return cells.size ? cells : null;
    };
    const cellsBox = (cells) => {
      const g = grid(); let lx = Infinity, ly = Infinity, hx = -Infinity, hy = -Infinity;
      for (const k of cells) { const [cx, cy] = k.split(",").map(Number); lx = Math.min(lx, cx); hx = Math.max(hx, cx); ly = Math.min(ly, cy); hy = Math.max(hy, cy); }
      return { x: lx * g, y: ly * g, w: (hx - lx + 1) * g, h: (hy - ly + 1) * g };
    };
    // Is a point over these squares, or within half a square of one (a wall runs along their edge, not through them)?
    const nearCells = (cells, x, y, reach = 0.5) => {
      const g = grid();
      for (const dx of [-reach, 0, reach]) for (const dy of [-reach, 0, reach]) if (cells.has(`${Math.floor((x + dx * g) / g)},${Math.floor((y + dy * g) / g)}`)) return true;
      return false;
    };
    // The floor regions laid inside these squares: a painted floor whose box sits in them (the ground, a road and the
    // water are never one), on the level on view.
    const floorsIn = (cells) => regionsHere().filter((r) => {
      if (!isBuildingFloor(r.flags?.[ID])) return false;
      const b = shapesBox(r.shapes ?? []);
      if (!b || !(b.w > 0)) return false;
      const g = grid(), ins = [[b.x + g / 2, b.y + g / 2], [b.x + b.w - g / 2, b.y + g / 2], [b.x + g / 2, b.y + b.h - g / 2], [b.x + b.w - g / 2, b.y + b.h - g / 2], [b.x + b.w / 2, b.y + b.h / 2]];
      return ins.every(([x, y]) => nearCells(cells, x, y, 0.25));
    });
    // A floor shaped to these squares, in by the thickness of the stone round them, as Region mode draws one.
    const floorLoops = (cells) => {
      const thick = WALL_THICK;
      const loops = roomOutline(cells, { grid: grid(), inset: thick * grid() });
      const span = (l) => { const xs = l.filter((_, i) => i % 2 === 0), ys = l.filter((_, i) => i % 2 === 1); return (Math.max(...xs) - Math.min(...xs)) * (Math.max(...ys) - Math.min(...ys)); };
      return loops.slice().sort((a, b) => span(b) - span(a));
    };
    // What dressing one building changes: its walls, its roofs, its floors. Added to `step`, written by houseWrite.
    const housePlan = (cells, style, styleId, step, roofs) => {
      const box = cellsBox(cells), del = houseDel();
      const walls = (canvas.walls?.placeables ?? []).map((w) => w.document).filter((d) => WALL_MATERIAL_IDS.includes(d.flags?.[ID]?.material) && nearCells(cells, (d.c[0] + d.c[2]) / 2, (d.c[1] + d.c[3]) / 2));
      if (!walls.length) return roofs;
      step.walls.push(...dressWalls(walls.map((d) => ({ _id: d.id, door: d.door, flags: d.flags })), style, { id: ID, styleId, del }));
      const over = roofs.filter((r) => Number.isFinite(r?.x) && nearCells(cells, r.x + r.w / 2, r.y + r.h / 2, 0)).map((r) => r.id);
      roofs = dressRoofs(roofs, { ids: over, box, newId: foundry.utils.randomID(10), grid: grid(), styleId }, style);
      const floors = floorsIn(cells);
      if (floors.length) floors.forEach((r, i) => step.regions.push(dressFloor({ _id: r.id, color: r.color, flags: r.flags }, style, { id: ID, styleId, whole: i === 0, del })));
      else { const data = houseFloorData(floorLoops(cells), style, { id: ID, styleId, whole: true, name: "Building floor", elevation: canvas.level?.id ? Number(canvas.level?.elevation?.base) || 0 : null }); if (data) step.made.push({ data: { ...data, levels: canvas.level?.id ? [canvas.level.id] : [] } }); }
      step.buildings += 1;
      return roofs;
    };
    const houseWrite = async (step, roofsBefore, roofsAfter) => {
      const here = canvas?.scene;
      if (step.walls.length) await here.updateEmbeddedDocuments("Wall", step.walls.map((w) => ({ _id: w._id, ...w.after })));
      if (step.regions.length) await here.updateEmbeddedDocuments("Region", step.regions.map((r) => ({ _id: r._id, ...r.after })));
      if (step.made.length) { const made = await here.createEmbeddedDocuments("Region", step.made.map((m) => m.data)); made.forEach((d, i) => { step.made[i].id = d.id; }); }
      if (JSON.stringify(roofsBefore) !== JSON.stringify(roofsAfter)) await here.update({ [`flags.${ID}.roofs`]: roofsAfter });
      step.roofsBefore = roofsBefore; step.roofsAfter = roofsAfter;
    };
    const houseDress = async (p, room = false) => {
      const here = canvas?.scene, hs = state.houseStyles;
      if (!here || !hs) return;
      const cells = houseCells(p, room);
      if (!cells) { ui.notifications?.info("Animater: click inside a building — the walls there do not close anything in."); return; }
      const { style, styleId } = hs.choice(), step = { kind: "dress", walls: [], regions: [], made: [], paths: [], buildings: 0 };
      const roofsBefore = foundry.utils.deepClone(here.flags?.[ID]?.roofs ?? []);
      let roofsAfter = roofsBefore;
      if (room) {
        // One room: its floor, and nothing else of the building.
        const floors = floorsIn(cells), del = houseDel();
        if (floors.length) floors.forEach((r) => step.regions.push(dressFloor({ _id: r.id, color: r.color, flags: r.flags }, style, { id: ID, del })));
        else { const data = houseFloorData(floorLoops(cells), style, { id: ID, name: "Room floor", elevation: canvas.level?.id ? Number(canvas.level?.elevation?.base) || 0 : null }); if (data) step.made.push({ data: { ...data, levels: canvas.level?.id ? [canvas.level.id] : [] } }); }
      } else {
        roofsAfter = housePlan(cells, style, styleId, step, roofsBefore);
        if (!step.buildings) { ui.notifications?.info("Animater: that building has no walls painted here to dress. Draw its walls on this tab first."); return; }
      }
      try { await houseWrite(step, roofsBefore, roofsAfter); rememberDecorStep(step); state.houseStyles?.refresh(); }
      catch (err) { ui.notifications?.warn("Animater: that building could not be dressed."); console.warn("Animater | house style", err); }
    };
    // The whole map: every building on the level on view, and every road drawn with the Paths tab, as one step.
    const houseDressAll = async (style, styleId) => {
      const here = canvas?.scene, air = wallsOutsideAir();
      if (!here || !air) return;
      const g = grid(), step = { kind: "dress", walls: [], regions: [], made: [], paths: [], buildings: 0 };
      const roofsBefore = foundry.utils.deepClone(here.flags?.[ID]?.roofs ?? []);
      let roofsAfter = roofsBefore;
      const plain = (canvas.walls?.placeables ?? []).map((w) => ({ c: w.document.c })), seen = new Set();
      const x0 = Math.floor(air.bounds.x / g), y0 = Math.floor(air.bounds.y / g), x1 = Math.ceil((air.bounds.x + air.bounds.w) / g) - 1, y1 = Math.ceil((air.bounds.y + air.bounds.h) / g) - 1;
      for (let cy = y0; cy <= y1; cy++) for (let cx = x0; cx <= x1; cx++) {
        const k = `${cx},${cy}`;
        if (seen.has(k) || air.outside.has(k)) continue;
        const cells = roomCells({ x: cx * g + g / 2, y: cy * g + g / 2 }, plain, { grid: g, bounds: air.bounds, outside: air.outside, through: true });
        for (const c of cells) seen.add(c);
        if (cells.size) roofsAfter = housePlan(cells, style, styleId, step, roofsAfter);
      }
      // The roads: laid again along the line they were drawn on, as the style's road.
      for (const r of regionsHere()) {
        const own = r.flags?.[ID];
        if (!isRoad(own) || own.path === style.path) continue;
        const data = pathRegion(style.path, own.pathLine, { grid: g, smooth: own.pathSmooth !== false, seed: own.pathSeed ?? 1, levelId: canvas.level?.id ?? null });
        if (!data) continue;
        step.paths.push({ id: r.id, before: { name: r.name, color: r.color, shapes: r.toObject().shapes, flags: { [ID]: foundry.utils.deepClone(own) } }, after: { name: data.name, color: data.color, shapes: data.shapes, flags: data.flags } });
      }
      if (!step.buildings && !step.paths.length) { ui.notifications?.info("Animater: nothing here to dress — no painted buildings or drawn roads on this level."); return; }
      try {
        await houseWrite(step, roofsBefore, roofsAfter);
        for (const p of step.paths) await decorRegion(p.id)?.update(p.after);
        rememberDecorStep(step); state.houseStyles?.refresh(); refreshStatus();
        ui.notifications?.info(`Animater: ${step.buildings} building${step.buildings === 1 ? "" : "s"}${step.paths.length ? ` and ${step.paths.length} road${step.paths.length === 1 ? "" : "s"}` : ""} dressed. Ctrl+Z takes it back.`);
      } catch (err) { ui.notifications?.warn("Animater: the map could not be dressed."); console.warn("Animater | house style", err); }
    };
    // The window, open while Style is the mode in hand and shut otherwise.
    const houseWindow = () => {
      let on = false; try { on = wallsOn() && brushChoices().wallMode === "style"; } catch { on = false; }
      if (on && !state.houseStyles) {
        state.houseStyles = openHouseStyles({
          ownArt: ownArtFor(),
          fa: ctx.fa && faNexusOn() ? faStyles(ctx.fa, () => state.houseStyles?.refresh()) : null,
          // (Kept here as well as in the GM's flag: the flag is written in the background, and the Mine tab is drawn at once.)
          mine: mineStore(),
          counts: () => stylesInScene(regionsHere().map((r) => ({ flags: r.flags })), { id: ID }),
          onWhole: (style, styleId) => void houseDressAll(style, styleId),
          onClose: () => { state.bar?.setWallMode?.("draw"); houseWindow(); },
        });
      } else if (!on && state.houseStyles) { state.houseStyles.close(); state.houseStyles = null; }
    };
    state.houseWindow = houseWindow;
    const wallsDown = (p, shift) => {
      const mode = brushChoices().wallMode;
      // (A roof put on or taken off is a step to take back like any other: the scene's roofs as they were, and as they are.)
      if (mode === "roof") { const before = foundry.utils.deepClone(canvas.scene?.flags?.[ID]?.roofs ?? []); void roofLay(p, shift).then(() => { const after = foundry.utils.deepClone(canvas.scene?.flags?.[ID]?.roofs ?? []); if (JSON.stringify(before) !== JSON.stringify(after)) rememberDecorStep({ kind: "roofs", before, after }); }).then(refreshStatus); return; }
      if (mode === "round" && !shift) { wl.round = wallSnap(p); wl.points = ringRoom(wl.round, p); wallsShow(); return; }
      if (mode === "rect" && !shift) { wl.rect = wallSnap(p); wl.points = boxRoom(wl.rect, p); wallsShow(); return; }
      // A whole building: the same box, and on letting go its walls, door, windows, floor and roof together.
      if (mode === "house" && !shift) { wl.rect = wallSnap(p); wl.house = { from: { x: p.x, y: p.y } }; wl.points = boxRoom(wl.rect, p); wallsShow(); return; }
      if (mode === "style") { void houseDress(p, shift).then(refreshStatus); return; }
      if (mode === "region") { void roomRegion(p, shift).then(refreshStatus); return; }
      if (mode === "furnish") { void roomFurnish(p).then(refreshStatus); return; }
      if (mode === "move" && !shift) {
        // On a wall, that wall alone; inside a room, the whole building (Roi: "we should be able to also just move
        // a walls").
        const one = wallsUnder(p);
        const building = one ? { room: null, walls: [one], roofs: [] } : buildingAt(p);
        if (!building) { ui.notifications?.info("Animater: click a painted wall to move it, or inside a building to move the whole of it."); return; }
        wl.move = { building, from: wallSnap(p), by: [0, 0] };
        buildingShow(wl.move);
        return;
      }
      if ((mode === "door" || mode === "window") && !shift) { void wallsCutDoor(p, mode).then(refreshStatus); return; }
      if (wallsErasing(shift)) { wl.rubbing = true; wl.rubbed.clear(); wl.gone = []; wallsRub(p); return; }
      wl.points = [wallSnap(p)];
      wallsShow();
    };
    const wallsMove = (p) => {
      if (wl.rubbing) { wallsRub(p); return; }
      if (wl.move) { const to = wallSnap(p); wl.move.by = [to.x - wl.move.from.x, to.y - wl.move.from.y]; buildingShow(wl.move); return; }
      if (wl.round) { wl.points = ringRoom(wl.round, p); wallsShow(); return; }
      if (wl.rect) { wl.points = boxRoom(wl.rect, p); wallsShow(); return; }
      const s = wallSnap(p);
      if (wallsSame(s, wl.points.at(-1))) return;
      // Back over the last corner takes that leg off again, so a wrong turn is undone without letting go.
      if (wl.points.length > 1 && wallsSame(s, wl.points.at(-2))) wl.points.pop();
      else wl.points.push(s);
      wallsShow();
    };
    // Hovering: the corner a drag would start from, or, when rubbing out, the wall that would go.
    const wallsHover = () => {
      wl.overlay.clear();
      const p = state.at;
      if (!p) return;
      const mode = brushChoices().wallMode;
      if (mode === "roof") {
        // The roof that is there, or what a roof would cover: the room under the pointer, or — with Shift held — the
        // whole building it belongs to. Finding either means walking squares, so it is worked out once a square
        // rather than once a mouse move: it was once a move, and the page stopped answering.
        const had = roofHere(p);
        const air = state.erasing ? wallsOutsideAir() : null;
        const box = had?.room ?? (air
          ? buildingPlanAt(p, (canvas.walls?.placeables ?? []).map((w) => ({ c: w.document.c })), { grid: grid(), bounds: air.bounds, outside: air.outside })
          : roomUnder(p));
        if (!box) return;
        wl.overlay.lineStyle(2, had ? 0xff7a64 : 0xf3e4c4, 0.9);
        wl.overlay.beginFill(had ? 0xff7a64 : 0xf3e4c4, 0.1);
        wl.overlay.drawRect(box.x, box.y, box.w, box.h);
        wl.overlay.endFill();
        return;
      }
      if (mode === "style") {
        // What a click would dress: the whole building, or with Shift held the one room — walked once a square, as the roof's is.
        const g = grid(), key = `${Math.floor(p.x / g)},${Math.floor(p.y / g)}:${state.erasing ? 1 : 0}:${canvas.walls?.placeables?.length ?? 0}`;
        if (wl.styleKey !== key) { wl.styleKey = key; const cells = houseCells(p, state.erasing); wl.styleLoops = cells ? roomOutline(cells, { grid: g }) : []; }
        wl.overlay.lineStyle(2, 0xffd24a, 0.9);
        for (const loop of wl.styleLoops ?? []) { wl.overlay.beginFill(0xffd24a, 0.08); wl.overlay.drawPolygon(loop); wl.overlay.endFill(); }
        return;
      }
      if (mode === "move" && !state.erasing) {
        // What a drag would pick up: the one wall under the pointer, or, between walls, the whole building — its
        // walls and the roof that would travel with them.
        const one = wallsUnder(p);
        const building = one ? { walls: [one], roofs: [] } : buildingAt(p);
        if (!building) return;
        wl.overlay.lineStyle({ width: Math.max(2, grid() * 0.08), color: 0xf3e4c4, alpha: 0.6, cap: "round" });
        for (const w of building.walls) { wl.overlay.moveTo(w.c[0], w.c[1]); wl.overlay.lineTo(w.c[2], w.c[3]); }
        for (const r of building.roofs) { wl.overlay.lineStyle(2, 0xf3e4c4, 0.4); wl.overlay.drawRect(r.x, r.y, r.w, r.h); }
        return;
      }
      if ((mode === "door" || mode === "window") && !state.erasing) {
        const had = wallsUnder(p);
        if (!had) return;
        // An opening already there would be filled with something else, so it is marked whole rather than part-way.
        if (Number(had.door) > 0 || had.flags?.[ID]?.window) {
          const [ax, ay, bx, by] = had.c;
          wl.overlay.lineStyle({ width: Math.max(3, grid() * 0.34), color: 0xf3e4c4, alpha: 0.4, cap: "butt" });
          wl.overlay.moveTo(ax, ay); wl.overlay.lineTo(bx, by);
          return;
        }
        // Where the opening would be cut, marked on the straight stretch it would be cut from — the same stretch the
        // cut itself uses, so what is shown is what is got.
        const stretch = alongStretch(paintWallList(), had.id);
        if (!stretch) return;
        const { a: head, d, length: len } = stretch;
        const g = grid(), wide = Math.min(len * 0.9, g * (brushChoices().doorWide ?? 1));
        const t = Math.max(wide / 2, Math.min(len - wide / 2, (p.x - head[0]) * d[0] + (p.y - head[1]) * d[1]));
        // A painted wall is drawn as a wall seen from a little to one side, so its picture sits lifted off the line the
        // wall really runs along. The mark is lifted the same way, or it points at bare ground beside the stone.
        const up = sunLit() ?? [-0.62, -0.78], lift = g * WALL_LIFT;
        wl.overlay.lineStyle({ width: Math.max(3, g * 0.34), color: 0xf3e4c4, alpha: 0.5, cap: "butt" });
        wl.overlay.moveTo(head[0] + d[0] * (t - wide / 2) + up[0] * lift, head[1] + d[1] * (t - wide / 2) + up[1] * lift);
        wl.overlay.lineTo(head[0] + d[0] * (t + wide / 2) + up[0] * lift, head[1] + d[1] * (t + wide / 2) + up[1] * lift);
        return;
      }
      if (wallsErasing(state.erasing)) {
        const had = wallsUnder(p);
        if (!had) return;
        const [x1, y1, x2, y2] = had.c;
        wl.overlay.lineStyle({ width: Math.max(3, grid() * 0.1), color: 0xff7a64, alpha: 0.85, cap: "round" });
        wl.overlay.moveTo(x1, y1); wl.overlay.lineTo(x2, y2);
        return;
      }
      const s = wallSnap(p), r = Math.max(3, grid() * 0.07);
      wl.overlay.lineStyle(2, 0xf3e4c4, 0.9);
      wl.overlay.drawCircle(s.x, s.y, r);
    };
    // The run as it goes: a band as thick as the wall will be drawn, in its own colour.
    // The corners a drag has been through, bent into a curve when the bar asks for one.
    const wallsPath = (points) => {
      const choice = brushChoices();
      if (!choice.wallCurve || points.length < 3) return points.map((p) => [p.x, p.y]);
      return smoothRun(points, Math.max(8, grid() * 0.25));
    };
    const wallsShow = () => {
      wl.overlay.clear();
      const points = wl.points;
      if (!points?.length) return;
      const choice = brushChoices(), colour = Number.parseInt((WALL_MATERIAL_CHOICES.find((c) => c.id === choice.wallMaterial)?.base ?? "#6c6a62").slice(1), 16);
      const thick = Math.max(2, (choice.wallWidth ?? WALL_THICK) * 2 * grid()), path = wallsPath(points);
      wl.overlay.lineStyle({ width: thick, color: colour, alpha: 0.75, cap: "round", join: "round" });
      wl.overlay.moveTo(path[0][0], path[0][1]);
      for (const p of path.slice(1)) wl.overlay.lineTo(p[0], p[1]);
      if (path.length === 1) { wl.overlay.lineStyle(0); wl.overlay.beginFill(colour, 0.6); wl.overlay.drawCircle(path[0][0], path[0][1], thick * 0.5); wl.overlay.endFill(); }
      // The corners themselves, so a curve shows what it was drawn through. A ring has nothing to show that way: it is
      // the circle that is being drawn, not the corners it happens to be made of.
      // A ring is drawn as the shape it is, so the corners it happens to be made of are not marked: for a circle
      // that is its middle, for a rectangle the corner it is being dragged out of.
      if (wl.round) { wl.overlay.lineStyle(2, 0xf3e4c4, 0.8); wl.overlay.drawCircle(wl.round.x, wl.round.y, Math.max(2, grid() * 0.05)); return; }
      if (wl.rect) { wl.overlay.lineStyle(2, 0xf3e4c4, 0.8); wl.overlay.drawCircle(wl.rect.x, wl.rect.y, Math.max(2, grid() * 0.05)); return; }
      wl.overlay.lineStyle(2, 0xf3e4c4, 0.8);
      for (const p of points) wl.overlay.drawCircle(p.x, p.y, Math.max(2, grid() * 0.04));
    };
    // Letting go lays them: one Foundry wall a leg, each with its material and its years on it.
    const wallsLay = async (points, ring = false) => {
      if (!Array.isArray(points) || points.length < 2) return;
      // A ring is already the shape it is meant to be: curving it again, or throwing away its shorter legs, would
      // leave a round room with a gap in it.
      const choice = brushChoices(), path = ring ? points.map((p) => [p.x, p.y]) : wallsPath(points), least = ring ? 2 : choice.wallCurve ? 2 : grid() * 0.4;
      const docs = [];
      for (let i = 0; i < path.length - 1; i++) {
        const a = path[i], b = path[i + 1];
        if (Math.hypot(b[0] - a[0], b[1] - a[1]) < least) continue;
        // The colour it is painted in is kept on the wall, like its years and its thickness: the walls already up
        // keep the colour they were drawn in when the GM picks another.
        docs.push({ c: [Math.round(a[0]), Math.round(a[1]), Math.round(b[0]), Math.round(b[1])], flags: { [ID]: { material: choice.wallMaterial, age: choice.wallAge ?? 0, thick: choice.wallWidth ?? WALL_THICK, ...(choice.wallTint ? { tint: choice.wallTint } : {}), ...(choice.wallCover ? { cover: String(choice.wallCover).slice(0, 400) } : {}) } } });
      }
      if (!docs.length) return;
      try {
        const made = await canvas.scene?.createEmbeddedDocuments("Wall", docs);
        if (made?.length) rememberDecorStep(wallStepOf(made, []));
      } catch (err) { ui.notifications?.warn("Animater: those walls could not be laid."); console.warn("Animater | walls", err); }
    };
    // Furnish (engines/mapbuild/furnish.mjs): the room under a click set out as what the bar says it is — beds in a
    // bedroom, a counter and tables in a tavern — clear of its doors. It is a decorations region of its own, laid by
    // hand as far as the rest of the module knows, so Select moves any piece of it. Clicked again, the room is set out
    // afresh in place of what this laid there before; whatever else stands in the room is left alone.
    const roomFurnish = async (p) => {
      const room = roomUnder(p);
      if (!room) { ui.notifications?.info("Animater: that is not a room — the walls there do not close it in."); return; }
      const g = grid(), c = brushChoices(), key = [room.x, room.y, room.w, room.h].map(Math.round).join(",");
      const doors = (canvas.walls?.placeables ?? []).filter((w) => w.document.door > 0).map((w) => [(w.document.c[0] + w.document.c[2]) / 2, (w.document.c[1] + w.document.c[3]) / 2])
        .filter(([x, y]) => x >= room.x - g * 0.6 && x <= room.x + room.w + g * 0.6 && y >= room.y - g * 0.6 && y <= room.y + room.h + g * 0.6);
      // (The squares the room really covers, so a round or an L-shaped one is furnished where it is and not in the
      // corners of the box round it. A spot counts when it and a little either side of it are all in the room.)
      let inside = null;
      try { const air = wallsOutsideAir(); if (air) { const cells = roomCells(p, (canvas.walls?.placeables ?? []).map((w) => ({ c: w.document.c })), { grid: g, bounds: air.bounds, outside: air.outside, through: false }); if (cells.size) inside = (x, y) => [[0, 0], [0.3, 0], [-0.3, 0], [0, 0.3], [0, -0.3]].every(([dx, dy]) => cells.has(`${Math.floor(x / g + dx)},${Math.floor(y / g + dy)}`)); } } catch { inside = null; }
      const seed = state.seed++, { things } = furnishRoom({ x: room.x, y: room.y, w: room.w, h: room.h }, c.furnishKind, { grid: g, seed, doors, inside });
      if (!things.length) { ui.notifications?.info("Animater: that room is too small to furnish."); return; }
      const brushed = things.map((t, n) => ({ kind: t.kind, x: Math.round(t.x), y: Math.round(t.y), size: t.size, turn: t.turn, seed: ((seed + (n + 1) * 7919) >>> 0), flip: false, fixed: true }));
      const levelId = canvas.level?.id ?? null, inset = g * 0.15;
      const data = { name: `${ROOM_KINDS[c.furnishKind]?.label ?? "Room"} furnishings`, color: "#c0a060", levels: levelId ? [levelId] : [], shapes: [{ type: "rectangle", x: Math.round(room.x + inset), y: Math.round(room.y + inset), width: Math.round(room.w - inset * 2), height: Math.round(room.h - inset * 2), rotation: 0, hole: false }],
        flags: { [ID]: { furnishOf: key, decor: { on: true, where: "surface", density: 0, scale: 1, height: 1, seed, kinds: {}, brushed, erased: [] } } } };
      try {
        const removes = regionsHere().filter((r) => r.flags?.[ID]?.furnishOf === key).map((r) => ({ id: r.id, data: r.toObject() }));
        if (removes.length) await canvas.scene.deleteEmbeddedDocuments("Region", removes.map((r) => r.id));
        const [made] = await canvas.scene.createEmbeddedDocuments("Region", [data]);
        if (made) rememberDecorStep({ kind: "floor", updates: [], creates: [{ id: made.id, data }], removes });
      } catch (err) { ui.notifications?.warn("Animater: that room could not be furnished."); console.warn("Animater | furnish", err); }
    };
    // A whole building from one drag (engines/mapbuild/map-plan.mjs houseFrom): four walls of the bar's material with a
    // door and windows let into them, the floor that goes with it, and a roof over it. The door is on the side the drag
    // ended toward: dragged down the map it faces south, dragged up it faces north. All of it is the GM's own work —
    // nothing is marked as built — and all of it is one step to take back.
    const houseLay = async (points, from, to) => {
      const here = canvas?.scene; if (!here || !Array.isArray(points) || points.length < 4) return;
      const xs = points.map((p) => p.x), ys = points.map((p) => p.y), g = grid(), c = brushChoices();
      const house = houseFrom({ x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) }, { grid: g, face: to.y >= from.y ? "s" : "n", material: c.wallMaterial, age: c.wallAge ?? 0, thick: c.wallWidth ?? WALL_THICK, tint: c.wallTint, doorKind: c.doorKind, windowKind: c.windowKind,
        roof: { ...(c.roofKind ? { kind: c.roofKind } : {}), ...(c.roofForm ? { form: c.roofForm } : {}), chimney: c.roofChimney || null, ...(c.roofTint ? { tint: c.roofTint } : {}), ...(c.roofDressed ? { dressed: true } : {}) }, id: foundry.utils.randomID(10) });
      if (!house) { ui.notifications?.info("Animater: drag a box at least a square each way for a building."); return; }
      const docs = planDocuments({ buildings: [house] }, { grid: g, mark: false }), levelId = canvas.level?.id ?? null;
      try {
        const roofsBefore = foundry.utils.deepClone(here.flags?.[ID]?.roofs ?? []), roofsAfter = [...roofsBefore, ...docs.roofs];
        const walls = await here.createEmbeddedDocuments("Wall", docs.walls);
        const regionData = docs.regions.map((r) => ({ ...r, levels: levelId ? [levelId] : [] })), regions = regionData.length ? await here.createEmbeddedDocuments("Region", regionData) : [];
        await here.update({ [`flags.${ID}.roofs`]: roofsAfter });
        rememberDecorStep({ kind: "building", walls: walls.map((w) => w.toObject()), regions: regions.map((r, i) => ({ id: r.id, data: regionData[i] })), roofsBefore, roofsAfter });
      } catch (err) { ui.notifications?.warn("Animater: that building could not be laid."); console.warn("Animater | building", err); }
    };

    // (Heard on the window before Foundry's canvas hears them, and kept from it while painting, so a stroke never draws
    // Foundry's drag-select box or selects what it passes over.)
    const down = (e) => {
      if (e.target !== view) return; if (e.button === 2) { state.rightAt = { x: e.clientX, y: e.clientY }; return; } if (e.button !== 0) return; e.stopImmediatePropagation(); e.preventDefault(); const p = at(e);
      if (selectOn()) { state.at = p; selectDown(p, e); draw(); refreshStatus(); return; }
      if (pathsOn()) { state.at = p; pathDown(p, e); draw(); refreshStatus(); return; }
      if (wallsOn()) { wallsDown(p, e.shiftKey); state.down = !!wl.points || !!wl.move || wl.rubbing; state.erasing = e.shiftKey; draw(); return; }
      if (heightsOn()) { if (!heightsDown(p, e.shiftKey, e.altKey)) return; state.down = true; state.erasing = e.shiftKey; state.last = p; draw(); floorDab(p); return; }
      if (floorsOn()) { if (!floorBegin(p, e.shiftKey)) return; state.down = true; state.erasing = e.shiftKey; state.last = p; draw(); floorDab(p); return; }
      // (Lifting is a click, not a stroke: nothing is laid, a thing is taken up out of the map's picture.)
      if (liftOn()) { void liftAt(p); return; }
      begin(p); state.down = true; state.erasing = e.shiftKey; state.last = p; draw(); dab(p, e.shiftKey, true);
    };
    const move = (e) => {
      // Off the map (over the bar, say): the ring and the ghost go with the pointer, instead of being left standing at the last
      // place it was over the map and redrawn there by every choice the bar changes.
      if (!state.down && e.target !== view) { hideHover(); if (state.at) { state.at = null; draw(); } return; } const p = at(e); state.at = p; if (!state.down) state.erasing = e.shiftKey; draw();
      if (hz.drag) { e.stopImmediatePropagation(); hz.drag.ramp.b = p; refreshHeights(); return; }
      if (hz.open) { e.stopImmediatePropagation(); const last = hz.open.circles.at(-1); if (Math.hypot(p.x - last.x, p.y - last.y) >= hz.open.r * 0.5) { hz.open.circles.push({ x: Math.round(p.x), y: Math.round(p.y), r: Math.round(hz.open.r) }); refreshHeights(); } return; }
      if (selectOn()) { hideHover(); if (sl.drag || sl.box || sl.spin || sl.grow) e.stopImmediatePropagation(); selectMove(p, e); draw(); return; }
      if (pathsOn() && pt.box) { e.stopImmediatePropagation(); pt.box.b = pathSnap(p, e.shiftKey); draw(); return; }
      if (pathsOn() && pt.grab != null) { e.stopImmediatePropagation(); pt.points[pt.grab] = pathSnap(p, e.shiftKey); draw(); return; }
      if (pathsOn()) { hideHover(); if (pt.dragging) { e.stopImmediatePropagation(); pathDrag(p, e.shiftKey); draw(); } return; }
      if (wallsOn()) { if (state.down && (wl.points || wl.move || wl.rubbing)) { e.stopImmediatePropagation(); wallsMove(p); } else hideHover(); return; }
      if (!state.down && heightsOn()) { hideHover(); heightsHover(p); return; }
      if (!state.down) { if (floorsOn() && fl.map && !e.shiftKey) hoverFloor(p); else hideHover(); return; } e.stopImmediatePropagation();
      // A floor stroke dabs every third of the ring, filling the gaps between, so a quick drag paints a band, not beads.
      if (fl.stroke) { const step = sizeNow() * grid() / 6, dist = Math.hypot(p.x - state.last.x, p.y - state.last.y); if (dist < step) return; for (let s = step; s <= dist; s += step) floorDab({ x: state.last.x + ((p.x - state.last.x) * s) / dist, y: state.last.y + ((p.y - state.last.y) * s) / dist }); state.last = p; return; }
      if (Math.hypot(p.x - state.last.x, p.y - state.last.y) > sizeNow() * grid() * 0.35) { state.last = p; dab(p, e.shiftKey); }
    };
    const up = (e) => { if (sl.drag || sl.box || sl.spin || sl.grow) { e.stopImmediatePropagation(); selectUp(); draw(); refreshStatus(); return; }
      if (pt.box) { e.stopImmediatePropagation(); void pathBoxFinish().then(refreshStatus); return; }
      if (pt.grab != null) { e.stopImmediatePropagation(); pt.grab = null; draw(); refreshStatus(); return; }
      if (pt.dragging) { e.stopImmediatePropagation(); pt.dragging = false; draw(); refreshStatus(); return; }
      if (wl.rubbing) { e.stopImmediatePropagation(); state.down = false; wl.rubbing = false;
        // One stroke, one step: a drag that rubbed out a dozen walls is taken back in one go.
        if (wl.gone.length) { rememberDecorStep({ kind: "walls", made: [], gone: wl.gone }); wl.gone = []; }
        refreshStatus(); return; }
      if (wl.move) { e.stopImmediatePropagation(); state.down = false; const move = wl.move; wl.move = null; wl.overlay.clear(); void buildingMove(move).then(refreshStatus); return; }
      if (wl.points) { e.stopImmediatePropagation(); state.down = false; const run = wl.points, ring = !!wl.round || !!wl.rect, house = wl.house; wl.points = null; wl.round = null; wl.rect = null; wl.house = null; wl.overlay.clear(); void (house ? houseLay(run, house.from, at(e)) : wallsLay(run, ring)).then(refreshStatus); return; }
      if (hz.open) { e.stopImmediatePropagation(); state.down = false; const open = hz.open; hz.open = null; void saveOpenEdges(open); return; } if (hz.drag) { e.stopImmediatePropagation(); state.down = false; const drag = hz.drag; hz.drag = null; void layRamp(drag); return; } if (!state.down) return; e.stopImmediatePropagation(); state.down = false; draw(); if (fl.stroke) void floorFinish(); else void finish().then(refreshStatus); };
    const key = (e) => {
      // Typing in a field is typing. A tick or a slider that was just clicked still has the focus, though, and is no
      // place to type: Enter after ticking "Blocks movement" has to lay the fence, not vanish into the tick.
      const field = e.target?.closest?.("input, textarea");
      if (field && !["checkbox", "range", "color", "button"].includes(field.type)) return;
      // Ctrl+Z takes back the last stroke, Ctrl+Shift+Z or Ctrl+Y puts it back (Foundry's own undo waits while the brush is out).
      const z = e.key === "z" || e.key === "Z", undo = (e.ctrlKey || e.metaKey) && z && !e.shiftKey, redo = (e.ctrlKey || e.metaKey) && ((z && e.shiftKey) || e.key === "y" || e.key === "Y");
      if (undo || redo) { e.preventDefault(); e.stopImmediatePropagation(); if (!state.down) void (undo ? undoDecorStep() : redoDecorStep()).then(refreshStatus); return; }
      // 1, 2 and 3 switch the tabs (kept from Foundry's macro bar while the brush is out).
      if (["1", "2", "3", "4", "5", "6"].includes(e.key) && !(e.ctrlKey || e.metaKey || e.altKey)) { e.preventDefault(); e.stopImmediatePropagation(); state.bar?.setTab({ 1: "select", 2: "floors", 3: "paths", 4: "walls", 5: "decor", 6: "heights" }[e.key]); return; }
      // Something picked up: the arrows nudge it (Shift: a whole square), Delete takes it off the map, Ctrl+D copies it,
      // Ctrl+A picks all of its kind in its region, and Esc lets go of it (and only then, with nothing held, puts the brush away).
      // A part held from the list and nothing of it picked up (a road, a floor): Delete takes the part away, Esc lets go.
      if (selectOn() && sl.part && !sl.picked.length && (e.key === "Delete" || e.key === "Backspace" || e.key === "Escape")) { e.preventDefault(); e.stopImmediatePropagation(); if (e.key === "Escape") { sl.part = null; draw(); refreshStatus(); } else partAct("delete", sl.part); return; }
      if (selectOn() && sl.placing && e.key === "Escape") { e.preventDefault(); e.stopImmediatePropagation(); sl.placing = null; draw(); refreshStatus(); return; }
      if (selectOn() && sl.picked.length) {
        const step = (e.shiftKey ? 1 : 0.1) * grid(), nudge = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key], ctrl = e.ctrlKey || e.metaKey;
        const act = e.key === "Delete" || e.key === "Backspace" ? "remove" : ctrl && (e.key === "d" || e.key === "D") ? "copy" : ctrl && (e.key === "a" || e.key === "A") ? "all" : !ctrl && (e.key === "f" || e.key === "F") ? "flip" : null;
        if (nudge || act || e.key === "Escape") { e.preventDefault(); e.stopImmediatePropagation(); if (nudge) selectEdit((ds) => ds.map((d) => movedBy(d, nudge[0], nudge[1]))); else if (act) selectAct(act); else { sl.picked = []; draw(); refreshStatus(); } return; }
      }
      // A path being drawn: Enter lays it, Backspace takes its last point back, Esc starts it again (and only then, with
      // nothing drawn, puts the brush away).
      if (pathsOn() && pt.points.length && (e.key === "Enter" || e.key === "Backspace" || e.key === "Escape")) { e.preventDefault(); e.stopImmediatePropagation(); if (e.key === "Enter") void pathFinish().then(refreshStatus); else { if (e.key === "Backspace") { if (!pt.edit) pt.points.pop(); else if (pt.points.length > 2) { pt.points.splice(Math.min(pt.touched ?? pt.points.length - 1, pt.points.length - 1), 1); pt.touched = null; } } else pathClear(); draw(); refreshStatus(); } return; }
      if (e.key === "Escape") stopDecorBrush();
      else if (e.key === "[" || e.key === "]") { const next = Math.min(DECOR_BRUSH.max, Math.max(DECOR_BRUSH.min, sizeNow() + (e.key === "]" ? DECOR_BRUSH.step : -DECOR_BRUSH.step))); state.bar?.setSize(next); draw(); }
    };
    // The wheel still zooms the map; Ctrl+wheel sets the brush's size and Shift+wheel how thick it lays them (both kept from
    // Foundry, whose Ctrl or Shift+wheel would turn the selected tokens).
    const wheel = (e) => {
      // (The map zooms under what is picked: its handles and the actions beside it are put back where it now is.)
      if (selectOn() && sl.picked.length) setTimeout(() => { if (decorBrushing === state) draw(); }, 80);
      // On Heights (Raise), the plain wheel over a raised part raises or lowers it; elsewhere it zooms as ever.
      if (e.target === view && heightsOn() && brushChoices().heightMode === "raise" && !(e.ctrlKey || e.metaKey || e.shiftKey || e.altKey)) { const part = heightsHere().field.partAt(at(e)); if (part) { e.preventDefault(); e.stopImmediatePropagation(); wheelHeight(part, (e.deltaY || e.deltaX) < 0); return; } }
      if (e.target !== view || !(e.ctrlKey || e.metaKey || e.shiftKey || e.altKey)) return;
      e.preventDefault(); e.stopImmediatePropagation();
      const up = (e.deltaY || e.deltaX) < 0;
      // On Select the wheel is for what is picked: Ctrl+wheel turns it, Alt+wheel makes it bigger or smaller.
      if (selectOn()) { if (sl.picked.length && !e.shiftKey) selectAct(e.altKey ? (up ? "bigger" : "smaller") : (up ? "turnLeft" : "turnRight")); return; }
      // On Walls there is no brush to size, so the wheel moves what the mode is about instead: Ctrl+wheel a wider
      // doorway or a thicker wall, Shift+wheel the years on it. A mode with nothing to move leaves the wheel alone.
      if (wallsOn()) {
        const main = (e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey, second = e.shiftKey && !(e.ctrlKey || e.metaKey || e.altKey);
        if ((main || second) && state.bar?.nudge(main ? "main" : "second", up ? 1 : -1)) refreshStatus();
        return;
      }
      // On Floors, Alt+wheel is How alike; Shift+wheel turns nothing.
      if ((floorsOn() || heightsOn()) && e.altKey && !(e.ctrlKey || e.metaKey || e.shiftKey)) state.bar?.setTol(brushChoices().tol + (up ? 2 : -2));
      else if ((floorsOn() || heightsOn()) && e.shiftKey) return;
      else if (e.altKey && !(e.ctrlKey || e.metaKey || e.shiftKey)) state.bar?.setScale(brushChoices().scale + (up ? 0.1 : -0.1));
      else if (e.shiftKey && !(e.ctrlKey || e.metaKey)) state.bar?.turnBy(up ? -1 : 1);
      else if (e.shiftKey) state.bar?.setThick(brushChoices().thick + (up ? 0.1 : -0.1));
      else { const next = Math.min(DECOR_BRUSH.max, Math.max(DECOR_BRUSH.min, sizeNow() + (up ? DECOR_BRUSH.step : -DECOR_BRUSH.step))); state.bar?.setSize(next); }
      draw();
    };
    // The browser's own menu is kept off the map while painting, and that is all it does now. A right-click that
    // stayed put used to put the brush away, which is a hair's breadth from a right-drag that panned the map and a
    // two-finger tap that is a right-click to the browser: the bar went out from under whoever was painting with it.
    // It is put away with Esc, or with the cross on the bar (Roi: "it only needs to be closed with Esc").
    const menu = (e) => { state.rightAt = null; e.preventDefault(); };
    window.addEventListener("pointerdown", down, true); window.addEventListener("pointermove", move, true); window.addEventListener("pointerup", up, true); window.addEventListener("keydown", key, true); view.addEventListener("contextmenu", menu, true); window.addEventListener("wheel", wheel, { capture: true, passive: false });
    state.stop = () => { flushWheel(); window.removeEventListener("pointerdown", down, true); window.removeEventListener("pointermove", move, true); window.removeEventListener("pointerup", up, true); window.removeEventListener("keydown", key, true); view.removeEventListener("contextmenu", menu, true); window.removeEventListener("wheel", wheel, { capture: true }); for (const [hook, id] of regionHooks) Hooks.off(hook, id); try { ring.destroy(); ghost.destroy({ children: true }); fl.overlay.destroy(); hz.overlay.destroy(); hz.labels.destroy({ children: true }); pt.overlay.destroy(); sl.overlay.destroy(); sl.ghost?.destroy({ children: true }); state.float?.remove(); fl.preview?.destroy({ texture: true, baseTexture: true }); clearTimeout(hoverTimer); clearTimeout(fl.hoverAsk); fl.hover?.destroy({ texture: true, baseTexture: true }); top.parent?.removeChild(top); top.destroy(); state.houseStyles?.close(); state.houseStyles = null; if (sam.ready) void sam.ready.seg.drop(sam.ready.view); } catch { /* gone */ } state.bar?.close(); };
    if (floorsOn()) void readMap().then(refreshStatus);
    if (heightsOn()) { void readMap(); refreshHeights(); }
    refreshStatus();
    // The smart model already downloaded (this browser keeps it): the brush starts on Model, never asking for a download,
    // unless the GM picked Edges themselves this session.
    void (async () => {
      try {
        const { isSmartModelCached } = await import("../ui/smart-model.mjs");
        if (!brushChoices().edgesChosen && await isSmartModelCached() && decorBrushing === state) { state.bar?.setEdges("model"); if (floorsOn() || heightsOn()) void loadSam(); }
      } catch { /* the cache unreadable: stays as it is */ }
    })();
  };
  // Trunks that block (a region's "Trunks block movement, sight and light"): a small ring of real walls round each tree's trunk and
  // each stump, made by the lead GM and kept in step with the trees as they are reshuffled, brushed, rubbed out or turned off, and
  // removed with their region. Each is marked as its region's (flags.animater.trunkOf), so no other wall is ever touched.
  let trunkWallsTimer = null;
  // (The GM who changed the region builds them; on a scene shown afresh, the lead GM checks them.)
  const trunkWallsSoon = (mine = false) => { clearTimeout(trunkWallsTimer); trunkWallsTimer = setTimeout(() => { trunkWallsTimer = null; void syncTrunkWalls(mine); }, 700); };
  const trunkKey = (list) => list.map((w) => w.c.join(",")).sort().join("|");
  const syncTrunkWalls = async (mine = false) => {
    if (!canvas?.ready || !game.user?.isGM || !(mine || leadGM(canvas.scene))) return;
    const scene = canvas.scene, g = canvas.grid?.size ?? 100, want = new Map(), have = new Map();
    for (const region of scene.regions ?? []) {
      try { const s = decorSettings(region.flags?.[ID]?.decor); if (s?.blocks) want.set(region.id, { walls: trunkWalls(decorPlacements({ settings: s, areas: regionAreas(region), grid: g, id: region.id }), g), levels: [...(region.levels ?? [])] }); } catch { /* a broken region never breaks the rest */ }
    }
    for (const wall of scene.walls ?? []) { const of = wall.flags?.[ID]?.trunkOf; if (!of) continue; if (!have.has(of)) have.set(of, []); have.get(of).push(wall); }
    const gone = [], made = [];
    for (const [id, walls] of have) { const w = want.get(id); if (!w || trunkKey(walls) !== trunkKey(w.walls)) gone.push(...walls.map((x) => x.id)); }
    for (const [id, w] of want) { const had = have.get(id); if (had && trunkKey(had) === trunkKey(w.walls)) continue; for (const { c, low } of w.walls) made.push({ c, move: CONST.WALL_MOVEMENT_TYPES.NORMAL, sight: low ? 0 : 20, light: low ? 0 : 20, sound: 0, levels: w.levels, flags: { [ID]: { trunkOf: id } } }); }
    try { if (gone.length) await scene.deleteEmbeddedDocuments("Wall", gone); if (made.length) await scene.createEmbeddedDocuments("Wall", made); }
    catch (err) { console.warn("Animater | trunk walls", err); }
  };
  // Dragging a region carries what was painted into it by hand (and the spots rubbed out) along with it, in the same update, and
  // the breaks of those hand decorations too (decor-break carryDecorBroken).
  Hooks.on("preUpdateRegion", (doc, change) => { if (!change?.shapes) return; try { const moved = carryDecor(doc.flags?.[ID]?.decor, doc.toObject().shapes, change.shapes); if (moved) { foundry.utils.setProperty(change, `flags.${ID}.decor.brushed`, moved.brushed); foundry.utils.setProperty(change, `flags.${ID}.decor.erased`, moved.erased); const broken = readDecorBroken(doc.flags?.[ID]?.decorBroken); if (broken.length) foundry.utils.setProperty(change, `flags.${ID}.decorBroken`, carryDecorBroken(broken, moved.dx, moved.dy)); } } catch (err) { console.warn("Animater | moving a region's decorations", err); } });
  // Dragging a crossing's region carries its ends (the ladder, rope or bridge with them), a raised part's its open edges;
  // stretching it stretches them, so a bridge grows to fill its bigger region.
  Hooks.on("preUpdateRegion", (doc, change) => { if (!change?.shapes) return; try { const own = doc.flags?.[ID]; if (!own?.ramp && !own?.openEdges?.length) return; for (const [k, v] of Object.entries(refitHeights(own, shapesBox(doc.toObject().shapes), shapesBox(change.shapes)))) foundry.utils.setProperty(change, `flags.${ID}.${k}`, v); } catch (err) { console.warn("Animater | moving a region's crossing", err); } });
  // (A decoration break or repair write moves no trunk: trees never break.)
  for (const hook of ["createRegion", "updateRegion", "deleteRegion"]) Hooks.on(hook, (first, changes, options, ...more) => { if (quietSave(first, changes, options)) return; const userId = [changes, options, ...more].at(-1); if (first?.parent === canvas?.scene) trunkWallsSoon(userId === game.user?.id); });
  Hooks.on("canvasReady", () => { trunkWallsSoon(); });
  const stopDecorBrush = () => { const s = decorBrushing; decorBrushing = null; if (s) { s.stop?.(); syncDecorations(); } lifeAfterPaint(); };
  /** Is a GM drawing walls at this moment? (The living world holds still while they are.) */
  const paintingWalls = () => { try { return !!decorBrushing && brushChoices().tab === "walls"; } catch { return false; } };
  // The brush's strokes, to take back and put back (this screen, this scene, the last 30): a stroke into a region (what it held
  // before and after) or one that made a new region (taken back, the region goes; put back, it is made again).
  const decorSteps = { undo: [], redo: [] };
  const rememberDecorStep = (step) => { decorSteps.undo.push(step); if (decorSteps.undo.length > 30) decorSteps.undo.shift(); decorSteps.redo = []; };
  const decorRegion = (id) => canvas.scene?.regions?.get(id) ?? null;
  // A stroke of the Structures tab, taken back and put back: what it made, and what it took away to make it. Both sides are
  // kept whole, with their ids, so a doorway undone puts the one wall back exactly as it was and redone cuts it again.
  const wallStepOf = (made, gone) => ({ kind: "walls", made: made.map((d) => d.toObject()), gone: gone.map((d) => d.toObject()) });
  const wallsBack = async (drop, make) => {
    const here = canvas?.scene;
    if (!here) return;
    const ids = drop.map((w) => w._id).filter((id) => here.walls.get(id));
    if (ids.length) await here.deleteEmbeddedDocuments("Wall", ids);
    const missing = make.filter((w) => !here.walls.get(w._id));
    if (missing.length) await here.createEmbeddedDocuments("Wall", missing, { keepId: true });
  };
  const undoWallStep = (step) => wallsBack(step.made, step.gone);
  const redoWallStep = (step) => wallsBack(step.gone, step.made);
  // A building carried somewhere else: its walls went by the same step, and so did the roofs over it. Taken back, both
  // go the other way; put back, they go again.
  const moveStepTo = async (step, which) => {
    const here = canvas?.scene;
    if (!here) return;
    const updates = (step.walls ?? []).filter((w) => here.walls.get(w.id)).map((w) => ({ _id: w.id, c: [...w[which]] }));
    if (updates.length) await here.updateEmbeddedDocuments("Wall", updates);
    const spots = new Map((step.roofs ?? []).map((r) => [r.id, r[which]]));
    if (spots.size) {
      const roofs = (here.flags?.[ID]?.roofs ?? []).map((r) => (spots.has(r.id) ? { ...r, x: spots.get(r.id)[0], y: spots.get(r.id)[1] } : r));
      await here.update({ [`flags.${ID}.roofs`]: roofs });
    }
  };
  // A House styles dressing, either way: the walls' and floors' own updates, the floors it laid made or taken away, the
  // roads laid again as they were or as they became, and the scene's roofs list as it stood.
  const dressStepTo = async (step, which) => {
    const here = canvas?.scene;
    if (!here) return;
    const walls = step.walls.filter((w) => here.walls.get(w._id)).map((w) => ({ _id: w._id, ...w[which] }));
    if (walls.length) await here.updateEmbeddedDocuments("Wall", walls);
    const regions = step.regions.filter((r) => here.regions.get(r._id)).map((r) => ({ _id: r._id, ...r[which] }));
    if (regions.length) await here.updateEmbeddedDocuments("Region", regions);
    for (const p of step.paths ?? []) await decorRegion(p.id)?.update(p[which]);
    if (which === "before") { const ids = step.made.map((m) => m.id).filter((id) => here.regions.get(id)); if (ids.length) await here.deleteEmbeddedDocuments("Region", ids); }
    else if (step.made.length) { const made = await here.createEmbeddedDocuments("Region", step.made.map((m) => m.data)); made.forEach((d, i) => { step.made[i].id = d.id; }); }
    await here.update({ [`flags.${ID}.roofs`]: which === "before" ? step.roofsBefore : step.roofsAfter });
  };
  const undoDecorStep = async () => {
    const step = decorSteps.undo.pop(); if (!step) { ui.notifications?.info?.("No brush stroke to take back."); return; }
    try {
      if (step.kind === "walls") await undoWallStep(step);
      else if (step.kind === "moved") await moveStepTo(step, "was");
      else if (step.kind === "floor") await undoFloorStep(step);
      else if (step.kind === "open") { for (const c of step.changed) await decorRegion(c.id)?.update({ [`flags.${ID}.openEdges`]: c.before }); }
      else if (step.kind === "height") await decorRegion(step.id)?.update({ [`flags.${ID}.height`]: step.before, ...(/^Raised\b/.test(decorRegion(step.id)?.name ?? "") ? { name: heightName(step.before, heightUnits()) } : {}) });
      else if (step.kind === "edit") await decorRegion(step.id)?.update({ flags: { [ID]: { decor: step.before } } }, { render: false });
      else if (step.kind === "roofs") await canvas.scene?.update({ [`flags.${ID}.roofs`]: step.before });
      // (A dressing: every wall, floor and road back as it was, the floors it laid gone, the roofs as they were.)
      else if (step.kind === "dress") await dressStepTo(step, "before");
      // (A whole building: its walls, its floor and its roof go together, as they came.)
      else if (step.kind === "building") { await wallsBack(step.walls, []); for (const r of step.regions) await decorRegion(r.id)?.delete(); await canvas.scene?.update({ [`flags.${ID}.roofs`]: step.roofsBefore }); }
      // (Select's: every region it touched, and a region it grew goes back to the shape it had.)
      else if (step.kind === "edits") { for (const c of step.changed) await decorRegion(c.id)?.update({ flags: { [ID]: { decor: c.before } }, ...(c.shapesBefore ? { shapes: c.shapesBefore } : {}) }, { render: false }); }
      // (A thing lifted out of the map: its tile goes, and it is only paint again.)
      else if (step.kind === "tile") await canvas.scene?.tiles?.get(step.id)?.delete();
      else await decorRegion(step.id)?.delete();
      decorSteps.redo.push(step);
    } catch (err) { console.warn("Animater | decorations undo", err); }
  };
  const redoDecorStep = async () => {
    const step = decorSteps.redo.pop(); if (!step) return;
    try {
      if (step.kind === "walls") await redoWallStep(step);
      else if (step.kind === "moved") await moveStepTo(step, "now");
      else if (step.kind === "floor") await redoFloorStep(step);
      else if (step.kind === "open") { for (const c of step.changed) await decorRegion(c.id)?.update({ [`flags.${ID}.openEdges`]: c.after }); }
      else if (step.kind === "height") await decorRegion(step.id)?.update({ [`flags.${ID}.height`]: step.after, ...(/^Raised\b/.test(decorRegion(step.id)?.name ?? "") ? { name: heightName(step.after, heightUnits()) } : {}) });
      else if (step.kind === "edit") await decorRegion(step.id)?.update({ flags: { [ID]: { decor: step.after } } }, { render: false });
      else if (step.kind === "roofs") await canvas.scene?.update({ [`flags.${ID}.roofs`]: step.after });
      else if (step.kind === "dress") await dressStepTo(step, "after");
      else if (step.kind === "building") { await wallsBack([], step.walls); for (const r of step.regions) { const [made] = await canvas.scene.createEmbeddedDocuments("Region", [r.data]); if (made) r.id = made.id; } await canvas.scene?.update({ [`flags.${ID}.roofs`]: step.roofsAfter }); }
      else if (step.kind === "edits") { for (const c of step.changed) await decorRegion(c.id)?.update({ flags: { [ID]: { decor: c.after } }, ...(c.shapesAfter ? { shapes: c.shapesAfter } : {}) }, { render: false }); }
      else if (step.kind === "tile") { const { _id, ...data } = step.data; void _id; const [made] = await canvas.scene.createEmbeddedDocuments("Tile", [data]); if (made) step.id = made.id; }
      else { const [made] = await canvas.scene.createEmbeddedDocuments("Region", [step.data]); if (made) step.id = made.id; }
      decorSteps.undo.push(step);
    } catch (err) { console.warn("Animater | decorations redo", err); }
  };
  // A floor stroke (Map painting's Floors tab): the regions it reshaped (their shapes before and after), made and removed.
  // Taken back, reshaped ones get their old shapes, made ones go and removed ones come back; put back, the other way.
  const undoFloorStep = async (step) => {
    for (const u of step.updates) await decorRegion(u.id)?.update({ shapes: u.before });
    for (const c of step.creates) await decorRegion(c.id)?.delete();
    for (const r of step.removes) { const [made] = await canvas.scene.createEmbeddedDocuments("Region", [r.data]); if (made) r.id = made.id; }
  };
  const redoFloorStep = async (step) => {
    for (const u of step.updates) await decorRegion(u.id)?.update({ shapes: u.after });
    for (const c of step.creates) { const [made] = await canvas.scene.createEmbeddedDocuments("Region", [c.data]); if (made) c.id = made.id; }
    for (const r of step.removes) await decorRegion(r.id)?.delete();
  };
  Hooks.on("canvasTearDown", () => { stopDecorBrush(); decorSteps.undo = []; decorSteps.redo = []; });
  const regionPointIn = (p, areas) => areas.some((a) => pointInPolygon(p, a) && !(a.holes ?? []).some((h) => pointInPolygon(p, h)));
  return { start: startDecorBrush, stop: stopDecorBrush, brushing: () => decorBrushing, NEW_DECOR_REGION, paintingWalls, ownArt: ownArtFor };
}
