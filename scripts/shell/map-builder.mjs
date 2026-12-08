// Build a map: lays a whole map out on the scene being looked at, from nothing — no map picture, nothing sent
// anywhere. The layouts are engines/mapbuild/map-presets.mjs and what they are made into is map-plan.mjs; this is
// the window and the writes to the scene.
//
// What it writes is an ordinary painted map (floor regions, painted walls, roofs, a decorations region, a fire), so
// the Map painting brush and the region panel edit it afterwards like any other. Everything it makes is marked as
// built, and building again or clearing takes away only that: a GM's own walls, regions and roofs are never touched.

import { ID } from '../core/model.mjs';
import { planDocuments, builtOf } from '../engines/mapbuild/map-plan.mjs';
import { buildPlan, MAP_PRESETS, MAP_PRESET_IDS, TREE_AMOUNTS } from '../engines/mapbuild/map-presets.mjs';
import { DRESS_DEALS, DRESS_SLOTS, dressChoices, dressOn, dressPlan, slotArt } from '../engines/mapbuild/map-dress.mjs';
import { ownArtList } from '../engines/mapbuild/own-art.mjs';
import { storeyLevels, storeyOf, tiered, stairsTileOf, withStoreys, STOREY_AMOUNTS, STOREY_AMOUNT_LABELS } from '../engines/mapbuild/room-plan.mjs';
import { planFromBuildings, planDocuments as roomPlanDocuments, cleanPlan, faPieceFor, tileOf, planSig, planChanges, isPlanRoof, planRoofs, roofsGone } from '../engines/mapbuild/room-plan.mjs';

const TREE_LABELS = { none: 'None', few: 'A few', usual: 'The usual', thick: 'Thick' };
const escapeHtml = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/** A seed nobody chose: any whole number up to six digits, easy to read out and type back in. */
export const randomSeed = (random = Math.random) => 1 + Math.floor(random() * 999999);
/** The seed a GM typed, or none (pure): a whole number of one to nine digits. */
export const seedOf = (raw) => { const text = String(raw ?? '').trim(); return /^\d{1,9}$/.test(text) && Number(text) > 0 ? Number(text) : null; };

/**
 * The window's form (pure). `last` what was built here before ({ preset, seed, trees }), `own` what the scene already
 * holds that the builder did not make ({ walls, regions, picture }), `built` whether anything here is the builder's.
 */
const SLOT_LABELS = { wall: 'Walls', roof: 'Roofs', door: 'Doors', window: 'Windows', floor: 'Room floors', ground: 'Ground', water: 'Water', decor: 'Decorations' };
// (A picture unticked in one row stays ticked in another that takes the same kind: a ground picture for the roads and not the rooms.)
const offKey = (slot, url) => `${slot}|${url}`;
/** One of the GM's pictures as a tick in a row (pure). */
export const dressChip = (slot, it, on) => `<label style="${CHIP}" title="${escapeHtml(it.name)}"><span style="width:62px;height:26px;border-radius:3px;background:#3a3024 center / ${slot === 'wall' ? 'auto 280%' : slot === 'decor' ? 'contain no-repeat' : 'cover'} url('${escapeHtml(encodeURI(it.thumb || it.url))}')"></span><span>${escapeHtml(it.name.split(' ').slice(0, 3).join(' '))}</span><input type="checkbox" name="dress-${slot}" value="${escapeHtml(it.url)}" ${on ? 'checked' : ''}></label>`;
/** The tick that keeps our own painted ones in a row's mix (pure). */
export const oursChip = (slot, on) => `<label style="${CHIP};border-style:dashed" title="Our own painted ones stay in the mix for this"><span style="width:62px;height:26px;border-radius:3px;background:repeating-linear-gradient(45deg,#5a5348,#5a5348 4px,#4a443a 4px,#4a443a 8px)"></span><span>Ours too</span><input type="checkbox" name="dress-ours-${slot}" ${on ? 'checked' : ''}></label>`;
const CHIP = 'display:inline-flex;flex-direction:column;align-items:center;gap:2px;width:74px;padding:4px 3px;margin:0 4px 4px 0;border:1px solid #7a6a55;border-radius:6px;font-size:11px;text-align:center;cursor:pointer;line-height:1.15';
/**
 * The part of the window that dresses the map in the GM's own pictures (pure): which of them may be used (a tick
 * each, from their "Yours" rows; `art` what ownArtList gives), how much of the map, and how they are dealt. `kept`
 * what was chosen last time ({ much, deal, suit, whole, off: [urls unticked], ours: { slot: false } }). Nothing when
 * the GM has picked no picture that a building or its ground can wear.
 */
export function dressHtml(art = [], kept = {}) {
  const mine = Object.fromEntries(DRESS_SLOTS.map((slot) => [slot, art.filter((it) => it.what === slotArt(slot))]));
  const off = new Set(Array.isArray(kept.off) ? kept.off : []), much = Math.round(Math.min(1, Math.max(0, Number(kept.much ?? 0.7))) * 100), deal = DRESS_DEALS.some(([id]) => id === kept.deal) ? kept.deal : 'building';
  const chip = CHIP, isOff = (slot, url) => off.has(offKey(slot, url)) || off.has(url);
  // (A picture of the GM's own added here, in their asset browser or from a file: it joins this row, ticked.)
  const add = (slot) => `<button type="button" class="an-build-add" data-add="${slot}" title="Add a picture of your own for this" style="flex:none;width:auto;min-width:0;height:26px;margin:0 4px 4px 0;padding:0 8px;line-height:24px;font-size:11px"><i class="fa-solid fa-plus"></i> Add</button>`;
  const row = (slot) => {
    if (!mine[slot].length) return `<div class="form-group" data-dress-row="${slot}"><label>${SLOT_LABELS[slot]}</label><div class="form-fields" style="flex-wrap:wrap;justify-content:flex-start;align-items:center"><em class="an-build-none" style="opacity:.65;margin-right:8px">None of yours yet: ours is used.</em>${add(slot)}</div></div>`;
    const chips = mine[slot].map((it) => dressChip(slot, it, !isOff(slot, it.url))).join('');
    return `<div class="form-group" data-dress-row="${slot}" style="align-items:flex-start"><label>${SLOT_LABELS[slot]}</label><div class="form-fields" style="flex-wrap:wrap;justify-content:flex-start">${chips}${add(slot)}${oursChip(slot, kept.ours?.[slot] !== false)}</div></div>`;
  };
  return `<fieldset><legend>Dress it with your pictures</legend>
    <div class="form-group"><label for="animater-build-much">How much</label><div class="form-fields"><input id="animater-build-much" type="range" name="dress-much" min="0" max="100" step="10" value="${much}"></div><p class="hint">How much of the map wears your pictures (its buildings, water and decorations): none at the left, all of it at the right. The rest are painted.</p></div>
    ${DRESS_SLOTS.map(row).join('')}
    <div class="form-group"><label for="animater-build-deal">Dealt out</label><select id="animater-build-deal" name="dress-deal">${DRESS_DEALS.map(([id, label]) => `<option value="${id}" ${id === deal ? 'selected' : ''}>${label}</option>`).join('')}</select></div>
    <div class="form-group"><label for="animater-build-suit">Only where it suits</label><div class="form-fields"><input id="animater-build-suit" type="checkbox" name="dress-suit" ${kept.suit === false ? '' : 'checked'}></div><p class="hint">A brick strip only on a house that would have been brick, slate only where slate would have been. What each picture stands for is its "Weathers as" on the bar.</p></div>
    <div class="form-group"><label for="animater-build-whole">All yours or none</label><div class="form-fields"><input id="animater-build-whole" type="checkbox" name="dress-whole" ${kept.whole === false ? '' : 'checked'}></div><p class="hint">A building wears your walls and your roofing together, or neither: never your walls under our roof.</p></div>
    <p class="hint">Dealt by the seed: the same seed and the same ticks build the same map.</p>
  </fieldset>`;
}
/** What the GM chose in that part of the window (pure): what dressPlan takes, and what to remember for next time. */
export function dressFrom(form, art = []) {
  if (!form?.querySelector?.('[name="dress-much"]')) return null;
  const ticked = (name) => new Set([...form.querySelectorAll(`input[name="${name}"]:checked`)].map((i) => i.value));
  const pools = {}, ours = {}, off = [];
  for (const slot of DRESS_SLOTS) { const on = ticked(`dress-${slot}`), mine = art.filter((it) => it.what === slotArt(slot)); pools[slot] = mine.filter((it) => on.has(it.url)).map((it) => ({ url: it.url, as: it.as, ...(it.size ? { size: it.size } : {}) })); off.push(...mine.filter((it) => !on.has(it.url)).map((it) => offKey(slot, it.url))); const box = form.querySelector(`input[name="dress-ours-${slot}"]`); ours[slot] = box ? box.checked : true; }
  const much = (Number(form.querySelector('[name="dress-much"]').value) || 0) / 100, deal = form.querySelector('[name="dress-deal"]')?.value, suit = form.querySelector('[name="dress-suit"]')?.checked !== false, whole = form.querySelector('[name="dress-whole"]')?.checked !== false;
  return { dress: dressChoices({ much, deal, suit, whole, pools, ours }), kept: { much, deal, suit, whole, off, ours } };
}

export function mapBuilderHtml({ last = {}, own = {}, built = false, art = [], dress = {}, breaks = false } = {}) {
  const preset = MAP_PRESETS[last.preset] ? last.preset : MAP_PRESET_IDS[0], trees = last.trees in TREE_AMOUNTS ? last.trees : 'usual';
  const mine = [own.picture ? 'a map picture' : '', own.walls ? `${own.walls} wall${own.walls === 1 ? '' : 's'}` : '', own.regions ? `${own.regions} region${own.regions === 1 ? '' : 's'}` : ''].filter(Boolean);
  return `<div class="animater-map-builder">
    <p>Lays out a whole map on this scene: ground, roads, water, buildings with their doors, windows and roofs, and what stands in and around them. Made on this computer; nothing is sent anywhere.</p>
    <div class="form-group"><label for="animater-build-preset">What to build</label><select id="animater-build-preset" name="preset">${MAP_PRESET_IDS.map((id) => `<option value="${id}" ${id === preset ? 'selected' : ''} title="${escapeHtml(MAP_PRESETS[id].hint)}">${escapeHtml(MAP_PRESETS[id].label)}</option>`).join('')}</select></div>
    <div class="form-group"><label for="animater-build-trees">Trees</label><select id="animater-build-trees" name="trees">${Object.keys(TREE_AMOUNTS).map((id) => `<option value="${id}" ${id === trees ? 'selected' : ''}>${TREE_LABELS[id]}</option>`).join('')}</select></div>
    ${['upstairs', 'cellars'].map((k) => { const v = last[k] in STOREY_AMOUNTS ? last[k] : 'none'; return `<div class="form-group"><label for="animater-build-${k}">${k === 'upstairs' ? 'Upstairs' : 'Cellars'}</label><select id="animater-build-${k}" name="${k}">${Object.keys(STOREY_AMOUNTS).map((id) => `<option value="${id}" ${id === v ? 'selected' : ''}>${STOREY_AMOUNT_LABELS[id]}</option>`).join('')}</select></div>`; }).join('')}
    <p class="hint">${'Upstairs: inns get bedrooms, houses a loft; a cellar is a wine cellar or a storeroom. Each storey goes on its own Level of the scene, with stairs between them.'}</p>
    <div class="form-group"><label for="animater-build-seed">Seed</label><input id="animater-build-seed" type="text" name="seed" inputmode="numeric" value="" placeholder="${last.seed ? `last: ${escapeHtml(last.seed)}` : 'a new one each time'}"><p class="hint">Leave empty for a different map each time. The same seed always builds the same map on a scene of the same size.</p></div>
    <div class="form-group"><label for="animater-build-breakable">Things can break</label><div class="form-fields"><input id="animater-build-breakable" type="checkbox" name="breakable" ${(last.breakable ?? breaks) === true ? 'checked' : ''}></div><p class="hint">On: its doors, glass windows, furniture and decorations can be smashed, as breakable props are (turned on for this scene with it). Off: nothing it lays breaks.</p></div>
    ${dressHtml(art, dress)}
    ${built ? '<p class="notes">Building again replaces what was built here before. What you made yourself stays.</p>' : ''}
    ${mine.length ? `<p class="notes">This scene already has ${escapeHtml(mine.join(', '))} of its own. The builder leaves them alone and builds over the top.</p>` : ''}
  </div>`;
}

// (The seed a built map was laid out by, numbered: what its storeys are dealt by too.)
const plan0Seed = (bare, seed) => Number(bare?.seed ?? seed) || 1;

/**
 * A built map without the buildings a room plan was made of (pure): the plan the room plan paints in their place.
 * Those buildings (their walls, floors, inner walls, roofs) and the things in their rooms go; the roads, the way in,
 * the lights, the trees and every building the plan could not take stay as they were.
 */
export function withoutRooms(plan, { used = [], things = new Set() } = {}) {
  if (!used.length) return plan;
  const gone = new Set(used);
  return { ...plan, buildings: plan.buildings.filter((x) => !gone.has(x.id)), things: plan.things.filter((_, i) => !things.has(i)) };
}

export function createMapBuilder({ notify = (kind, text) => globalThis.ui?.notifications?.[kind]?.(text), fa = null, ownArt = () => null } = {}) {
  const scene = () => globalThis.canvas?.scene ?? null;
  const flags = (s) => s?.flags?.[ID] ?? {};
  const found = (s) => builtOf({ regions: s.regions?.contents ?? [], walls: s.walls?.contents ?? [], lights: s.lights?.contents ?? [], roofs: flags(s).roofs });

  /**
   * Gives back what a plan read from the GM's own painted walls took over (plan-read.mjs): their walls as they were,
   * their roofs, what was brushed in the rooms; and takes away what the plan painted in their place. Returns how many
   * walls came back, or null when nothing was taken here.
   */
  async function giveBack(s = scene()) {
    const kept = flags(s).planTaken;
    if (!s || globalThis.game?.user?.isGM !== true || !kept) return null;
    const ours = (d) => d.flags?.[ID]?.fromPlan === true;
    for (const [kind, list] of [['Tile', s.tiles], ['Wall', s.walls], ['Region', s.regions], ['AmbientLight', s.lights]]) { const ids = (list?.contents ?? []).filter(ours).map((d) => d.id); if (ids.length) await s.deleteEmbeddedDocuments(kind, ids); }
    const roofs = (Array.isArray(flags(s).roofs) ? flags(s).roofs : []).filter((r) => !isPlanRoof(r));
    await s.update({ [`flags.${ID}.roofs`]: [...roofs, ...(kept.roofs ?? []).filter((r) => !roofs.some((q) => q.id === r.id))] });
    const walls = (kept.walls ?? []).filter((w) => !s.walls?.get?.(w._id));
    if (walls.length) await s.createEmbeddedDocuments('Wall', walls, { keepId: true });
    for (const [id, brushed] of Object.entries(kept.decor ?? {})) { const r = s.regions?.get?.(id); if (r) await r.update({ [`flags.${ID}.decor.brushed`]: brushed }); }
    for (const k of ['roomPlan', 'roomPlanUnpainted', 'roomPlanTake', 'planTaken', 'planRoofsLaid', 'planRoofsGone']) if (flags(s)[k] != null) await s.unsetFlag(ID, k);
    return { walls: walls.length };
  }

  // What a plan read from painted walls takes over when it is first painted: kept whole on the scene, so it can be given back.
  async function takeOver(s, take) {
    const was = flags(s).planTaken ?? { walls: [], roofs: [], decor: {} };
    const walls = (take.walls ?? []).map((id) => s.walls?.get?.(id)).filter(Boolean);
    const roofs = Array.isArray(flags(s).roofs) ? flags(s).roofs : [], gone = new Set(take.roofs ?? []);
    const kept = { walls: [...was.walls, ...walls.map((w) => w.toObject())], roofs: [...was.roofs, ...roofs.filter((r) => gone.has(r.id))], decor: { ...was.decor } };
    for (const [id, idx] of Object.entries(take.decor ?? {})) {
      const r = s.regions?.get?.(id), brushed = r?.flags?.[ID]?.decor?.brushed;
      if (!Array.isArray(brushed)) continue;
      kept.decor[id] ??= brushed;
      const out = new Set(idx);
      await r.update({ [`flags.${ID}.decor.brushed`]: brushed.filter((_, i) => !out.has(i)) });
    }
    if (flags(s).planTaken) await s.unsetFlag(ID, 'planTaken');
    await s.setFlag(ID, 'planTaken', kept);
    if (walls.length) await s.deleteEmbeddedDocuments('Wall', walls.map((w) => w.id));
    if (gone.size) await s.update({ [`flags.${ID}.roofs`]: roofs.filter((r) => !gone.has(r.id)) });
    if (flags(s).roomPlanTake) await s.unsetFlag(ID, 'roomPlanTake');
  }

  /** Takes away what the builder made on this scene, and only that. */
  async function clear(s = scene()) {
    if (!s || globalThis.game?.user?.isGM !== true) return null;
    // (Walls a plan took over from the GM come back first: the plan's own are about to go with the rest.)
    if (flags(s).planTaken) await giveBack(s);
    const mine = found(s), had = Array.isArray(flags(s).roofs) ? flags(s).roofs.length : 0;
    if (mine.walls.length) await s.deleteEmbeddedDocuments('Wall', mine.walls);
    if (mine.regions.length) await s.deleteEmbeddedDocuments('Region', mine.regions);
    if (mine.lights.length) await s.deleteEmbeddedDocuments('AmbientLight', mine.lights);
    if (had !== mine.roofsKept.length) await s.update({ [`flags.${ID}.roofs`]: mine.roofsKept });
    const tiles = (s.tiles?.contents ?? []).filter((t) => t.flags?.[ID]?.built === true).map((t) => t.id);
    if (tiles.length) await s.deleteEmbeddedDocuments('Tile', tiles);
    // (Cleared away, the roofs taken off by hand are forgotten too: what is built next starts whole.)
    for (const k of ['roomPlan', 'roomPlanUnpainted', 'planRoofsLaid', 'planRoofsGone']) if (flags(s)[k] != null) await s.unsetFlag?.(ID, k);
    // (The Upstairs and Cellar Levels a plan made go too, once nothing of anyone's is left on them.)
    const used = (id) => ['walls', 'regions', 'tiles', 'lights', 'tokens', 'drawings', 'sounds', 'notes'].some((k) => (s[k]?.contents ?? []).some((d) => d.levels?.has?.(id) || d._source?.level === id));
    const levelsGone = (s.levels?.contents ?? []).filter((l) => l.flags?.[ID]?.built === true && !used(l.id)).map((l) => l.id);
    if (levelsGone.length) await s.deleteEmbeddedDocuments('Level', levelsGone);
    return { walls: mine.walls.length, regions: mine.regions.length, lights: mine.lights.length, roofs: had - mine.roofsKept.length, tiles: tiles.length };
  }

  /**
   * Paints a room plan (room-plan.mjs) on this scene, in place of what the last painting of it made: its walls with
   * their doors, a floor a room, our decorations, and FA's pieces as tiles where FA Nexus is on. Keeps the plan on the
   * scene, so the Plan view opens on it again. Returns what was made.
   */
  async function paintPlan(raw, s = scene(), { onStep = () => {}, take = null } = {}) {
    if (!s || globalThis.game?.user?.isGM !== true) return null;
    const plan = cleanPlan(raw), things = fa ? await fa.catalogue({ onStep }) : [];
    // (A plan read from the GM's own walls paints in their place: they are kept, to be given back.)
    if (take) await takeOver(s, take);
    const distance = Number(s.grid?.distance) || Number(globalThis.canvas?.dimensions?.distance) || 5;
    const docs = roomPlanDocuments(plan, { fa: (it, room) => faPieceFor(it, plan, things, room), distance });
    const levelId = globalThis.canvas?.level?.id ?? null, ours = (d) => d.flags?.[ID]?.fromPlan === true;
    // Storeys: each on one of the scene's Levels, made where the scene has none for it (room-plan.mjs storeyLevels).
    const levelOf = await storeyLevelIds(s, plan, distance, levelId);
    const levelsFor = (doc) => {
      const own = doc.flags?.[ID] ?? {};
      if (Array.isArray(own.stairs)) return [...new Set(own.stairs.map(levelOf).filter(Boolean))];
      const id = 'storey' in own ? levelOf(own.storey) : levelId;
      return id ? [id] : [];
    };
    // (A tile is told apart by the piece it shows, not by where its picture was put; one laid from FA's free store
    // because the fetch failed counts as changed, so it is fetched again.)
    const raised = (doc, st) => (levelOf.base && st ? { ...doc, elevation: levelOf.base(st) } : doc);
    const tileWant = docs.pieces.map((p) => ({ p, doc: raised(tileOf(p, p.piece.variant.path, { level: 'storey' in p ? levelOf(p.storey) : levelId, breakable: plan.breakable }), p.storey) }));
    const sigOf = new Map(tileWant.map((t) => [t, planSig(t.doc)]));
    const have = {
      Wall: (s.walls?.contents ?? []).filter(ours), Region: (s.regions?.contents ?? []).filter(ours),
      StairTile: (s.tiles?.contents ?? []).filter((t) => ours(t) && t.flags?.[ID]?.planStairs),
      Tile: (s.tiles?.contents ?? []).filter((t) => ours(t) && !t.flags?.[ID]?.planStairs).map((t) => (String(t.texture?.src ?? '').startsWith('http') ? { id: t.id, flags: {} } : t)),
      AmbientLight: (s.lights?.contents ?? []).filter(ours),
    };
    const stairTiles = (docs.stairs ?? []).map((st) => stairsTileOf(st, { level: levelOf(st.storey), elevation: levelOf.base ? levelOf.base(st.storey) : 0 }));
    const todo = planChanges({ StairTile: stairTiles, Wall: docs.walls, Region: docs.regions, AmbientLight: docs.lights, Tile: tileWant.map((t) => ({ ...t.doc, flags: { ...t.doc.flags, animater: { ...t.doc.flags.animater, planSig: sigOf.get(t) } } })) }, have);
    // The pictures of the pieces to be laid, fetched into the world, the count shown as it goes.
    const lay = todo.Tile.create.map((doc) => tileWant.find((t) => sigOf.get(t) === doc.flags.animater.planSig && !t.used && (t.used = true)));
    let n = 0;
    const slow = lay.filter((t) => !fa?.fetched?.(t.p.piece.variant)).length;
    const pics = await Promise.all(lay.map((t) => fa.local(t.p.piece.variant).then((src) => { n++; if (slow) onStep(`Fetching FA's pieces… ${Math.min(n, slow)} of ${slow}`); return src; })));
    onStep('Painting…');
    for (const kind of ['Tile', 'Wall', 'Region', 'AmbientLight']) if (todo[kind].remove.length) await s.deleteEmbeddedDocuments(kind, todo[kind].remove);
    if (todo.StairTile.remove.length) await s.deleteEmbeddedDocuments('Tile', todo.StairTile.remove);
    if (todo.StairTile.create.length) await s.createEmbeddedDocuments('Tile', todo.StairTile.create);
    if (todo.Region.create.length) await s.createEmbeddedDocuments('Region', todo.Region.create.map((r) => ({ ...r, levels: levelsFor(r) })));
    // (A wall stands on every Level unless told; on a plan with storeys each stands on its own.)
    if (todo.Wall.create.length) await s.createEmbeddedDocuments('Wall', todo.Wall.create.map((w) => ('storey' in (w.flags?.[ID] ?? {}) ? { ...w, levels: levelsFor(w) } : w)));
    if (todo.AmbientLight.create.length) await s.createEmbeddedDocuments('AmbientLight', todo.AmbientLight.create.map((l) => { const lv = levelsFor(l); return raised({ ...l, ...(lv.length ? { levels: lv } : {}) }, l.flags?.[ID]?.storey); }));
    const tiles = todo.Tile.create.map((doc, i) => (pics[i] ? { ...doc, texture: { ...doc.texture, src: pics[i] } } : null)).filter(Boolean);
    if (tiles.length) await s.createEmbeddedDocuments('Tile', tiles);
    // Its roofs in place of the ones it painted last time, but for a building whose roofs the GM changed by hand since
    // (left as they are); every other roof stays.
    // A plan roof the GM took off by hand since stays off (roofsGone: laid last time, missing now).
    const roofs = Array.isArray(flags(s).roofs) ? flags(s).roofs : [], gone = roofsGone(flags(s).planRoofsLaid, roofs, flags(s).planRoofsGone), planned = planRoofs(plan, roofs, gone);
    await s.update({ [`flags.${ID}.roofs`]: [...roofs.filter((r) => !isPlanRoof(r)), ...planned], [`flags.${ID}.planRoofsLaid`]: planned.map((r) => r.id), [`flags.${ID}.planRoofsGone`]: gone });
    // (Unset first: a flag set over an old one is merged into it, and a door taken away would stay.)
    if (s.flags?.[ID]?.roomPlan) await s.unsetFlag(ID, 'roomPlan');
    await s.setFlag(ID, 'roomPlan', plan);
    // (Breakable: the scene's props switch on with it, or nothing would break; off leaves the scene's switch to the GM.)
    if (plan.breakable === true && flags(s).breakableProps !== true) await s.setFlag(ID, 'breakableProps', true);
    const changed = Object.fromEntries(Object.entries(todo).map(([k, v]) => [k, { made: v.create.length, gone: v.remove.length, kept: v.kept }]));
    return { walls: docs.walls.length, rooms: plan.rooms.length, roofs: docs.roofs.length, tiles: docs.pieces.length, changed, things: docs.regions.find((r) => r.flags?.[ID]?.decor)?.flags[ID].decor.brushed.length ?? 0 };
  }

  /**
   * The Level each storey of a plan paints onto (a function of the storey), making the ones the scene lacks and marking
   * the ground storey's, so it is found again whichever Level the GM is viewing. A plan without storeys paints on the
   * viewed Level, as before.
   */
  async function storeyLevelIds(s, plan, distance, levelId) {
    if (!tiered(plan) || !s.levels) return () => levelId;
    const have = (s.levels.contents ?? []).map((l) => ({ id: l.id, elevation: l.elevation, flags: l.flags }));
    const need = [...plan.rooms.map(storeyOf), ...plan.stairs.map((st) => st.to)];
    const lv = storeyLevels(have, { need, current: levelId, distance });
    if (lv.ground && lv.ground.flags?.[ID]?.storey !== 0) await s.updateEmbeddedDocuments('Level', [{ _id: lv.ground.id, [`flags.${ID}.storey`]: 0 }]);
    if (lv.adopt.length) await s.updateEmbeddedDocuments('Level', lv.adopt.map((a) => ({ _id: a.id, [`flags.${ID}.storey`]: a.storey })));
    if (lv.create.length) for (const made of await s.createEmbeddedDocuments('Level', lv.create)) lv.ids[made.flags?.[ID]?.storey] = made.id;
    const of = (st) => lv.ids[st] ?? levelId;
    // (Where a storey's Level starts: its tiles and lights stand there, or our floors drawn at that height cover them.)
    of.base = (st) => { const b = Number(s.levels.get(of(st))?.elevation?.bottom); return Number.isFinite(b) ? b : 0; };
    return of;
  }

  /** Builds `preset` on this scene from `seed`, in place of what was built here before. */
  async function build({ preset = 'village', seed = randomSeed(), trees = 'usual', dress = null, breakable = null, upstairs = 'none', cellars = 'none' } = {}, s = scene()) {
    const canvas = globalThis.canvas;
    if (!s || globalThis.game?.user?.isGM !== true || !canvas?.ready || canvas.scene?.id !== s.id) return null;
    const rect = canvas.dimensions?.sceneRect, grid = canvas.grid?.size ?? 100;
    if (!rect || !(rect.width > 0) || !(rect.height > 0)) return null;
    const bare = buildPlan(preset, { x: rect.x, y: rect.y, width: rect.width, height: rect.height, grid, seed, trees });
    // The GM's own pictures dealt over it, where they asked for that (map-dress.mjs): by the same seed.
    const worn = dressOn(dress) ? dressPlan(bare, dress, bare.seed ?? seed) : { plan: bare, dressed: 0 };
    // Its buildings are painted from their rooms (room-plan.mjs), so the Plan view can move them afterwards: every
    // map's, not a dungeon's only. (A round one, a ruin open to the sky or one in the GM's pictures stays as built.)
    const taken = planFromBuildings(worn.plan, { ox: rect.x, oy: rect.y, grid, cols: Math.floor(rect.width / grid), rows: Math.floor(rect.height / grid) });
    // (Upstairs rooms and cellars where the GM asked for them, by the same seed: room-plan.mjs withStoreys.)
    const rooms = taken.plan.rooms.length ? { ...withStoreys(taken.plan, { upstairs, cellars, seed: plan0Seed(bare, seed) }), breakable } : null;
    const plan = rooms ? withoutRooms(worn.plan, taken) : worn.plan;
    const distance = Number(s.grid?.distance) || Number(canvas.dimensions?.distance) || 5;
    await clear(s);
    // (With storeys, the rest of the map — the ground, the roads, the buildings left as built — is on the ground storey's
    // Level, so it is not seen from upstairs or the cellar.)
    const docs = planDocuments(plan, { grid, distance, breakable }), levelId = rooms && tiered(rooms) ? (await storeyLevelIds(s, cleanPlan(rooms), distance, canvas.level?.id ?? null))(0) : canvas.level?.id ?? null;
    // The ground first and the rest in the plan's order: regions made together keep it.
    if (docs.regions.length) await s.createEmbeddedDocuments('Region', docs.regions.map((r) => ({ ...r, levels: levelId ? [levelId] : [] })));
    if (docs.walls.length) await s.createEmbeddedDocuments('Wall', rooms && tiered(rooms) && levelId ? docs.walls.map((w) => ({ ...w, levels: [levelId] })) : docs.walls);
    if (docs.lights.length) await s.createEmbeddedDocuments('AmbientLight', docs.lights.map((l) => ({ ...l, ...(levelId ? { levels: [levelId] } : {}) })));
    await s.update({ [`flags.${ID}.roofs`]: [...found(s).roofsKept, ...docs.roofs], [`flags.${ID}.builtMap`]: { preset: plan.preset, seed: plan.seed, trees, breakable, upstairs, cellars }, ...(breakable === true ? { [`flags.${ID}.breakableProps`]: true } : {}) });
    const painted = rooms ? await paintPlan(rooms, s) : null;
    return { preset: plan.preset, seed: plan.seed, buildings: worn.plan.buildings.length, dressed: worn.dressed, held: worn.held ?? 0, things: worn.plan.things.length, walls: docs.walls.length + (painted?.walls ?? 0), rooms: painted?.rooms ?? 0, regions: docs.regions.length };
  }

  /** The window: what to build, how wooded, a seed. Build, or clear what was built. */
  async function open() {
    const s = scene();
    if (!s || globalThis.game?.user?.isGM !== true) return;
    const DialogV2 = globalThis.foundry?.applications?.api?.DialogV2;
    if (!DialogV2) return;
    const mine = found(s), built = mine.walls.length + mine.regions.length + mine.lights.length > 0;
    const own = { picture: !!(globalThis.canvas?.level?.background?.src ?? s.background?.src), walls: (s.walls?.size ?? 0) - mine.walls.length, regions: (s.regions?.size ?? 0) - mine.regions.length };
    // The GM's own pictures (their "Yours" rows), and what they chose to do with them here last time.
    const user = globalThis.game?.user, art = ownArtList(user?.getFlag?.(ID, 'ownArt')), keptDress = user?.getFlag?.(ID, 'buildDress') ?? {};
    // A row's Add: a picture of the GM's own picked in their asset browser (or from a file), kept with their others and
    // put in that row, ticked.
    const addPicture = async (button) => {
      const slot = button.dataset.add, what = slotArt(slot), pictures = ownArt();
      if (!pictures) { notify('warn', 'Animater: your pictures could not be reached here. Add them on the Map painting bar.'); return; }
      const it = await (pictures.browser?.() ? pictures.pick(what) : pictures.file(what)).catch(() => null);
      if (!it?.url || !button.isConnected) return;
      if (!art.some((a) => a.what === it.what && a.url === it.url)) art.push(it);
      // Every row that takes this kind of picture gets it, not just the one asked from (a ground picture is also a room's floor).
      const form = button.closest('form') ?? button.ownerDocument;
      for (const row of DRESS_SLOTS.filter((sl) => slotArt(sl) === what)) {
        const add = form.querySelector(`[data-add="${row}"]`), fields = add?.parentElement; if (!fields) continue;
        fields.querySelector('.an-build-none')?.remove();
        if (![...fields.querySelectorAll(`input[name="dress-${row}"]`)].some((i) => i.value === it.url)) add.insertAdjacentHTML('beforebegin', dressChip(row, it, true));
        if (!fields.querySelector(`input[name="dress-ours-${row}"]`)) fields.insertAdjacentHTML('beforeend', oursChip(row, true));
      }
    };
    const read = (_event, button) => { const form = button.form?.elements; return { preset: form?.preset?.value, trees: form?.trees?.value, upstairs: form?.upstairs?.value, cellars: form?.cellars?.value, seed: form?.seed?.value, breakable: form?.breakable?.checked === true, wear: dressFrom(button.form, art) }; };
    const answer = await DialogV2.wait({ window: { title: 'Build a map (Animater)', icon: 'fa-solid fa-map' }, classes: ['animater-map-builder-window'], position: { width: 440 }, rejectClose: false,
      content: mapBuilderHtml({ last: flags(s).builtMap ?? {}, own, built, art, dress: keptDress, breaks: flags(s).breakableProps === true }),
      buttons: [{ action: 'build', label: built ? 'Build again' : 'Build', icon: 'fa-solid fa-hammer', default: true, callback: (event, button) => ({ ...read(event, button), act: 'build' }) },
        ...(built ? [{ action: 'clear', label: 'Clear what was built', icon: 'fa-solid fa-eraser', callback: () => ({ act: 'clear' }) }] : []),
        { action: 'cancel', label: 'Close', icon: 'fa-solid fa-xmark' }],
      render: (_event, dialog) => { for (const b of dialog.element?.querySelectorAll?.('[data-add]') ?? []) b.addEventListener('click', (e) => { e.preventDefault(); void addPicture(b); }); } });
    if (!answer || typeof answer !== 'object') return;
    try {
      if (answer.act === 'clear') { const gone = await clear(s); if (gone) notify('info', `Animater: cleared the built map (${gone.walls} walls, ${gone.regions} regions, ${gone.roofs} roofs). Your own work is untouched.`); return; }
      if (answer.wear?.kept) { try { void user?.setFlag?.(ID, 'buildDress', answer.wear.kept); } catch { /* remembered for this sitting only */ } }
      const made = await build({ preset: answer.preset, trees: answer.trees, upstairs: answer.upstairs, cellars: answer.cellars, seed: seedOf(answer.seed) ?? randomSeed(), dress: answer.wear?.dress ?? null, breakable: answer.breakable === true }, s);
      if (made) notify('info', `Animater: built a ${MAP_PRESETS[made.preset].label.toLowerCase()} — seed ${made.seed}. ${made.buildings} building${made.buildings === 1 ? '' : 's'}${made.dressed ? `, ${made.dressed} in your pictures` : ''}${made.held ? ` (${made.held} left as ours: All yours or none wants your walls and your roofing both)` : ''}, ${made.things} things. Open Build a map again for another.`);
      else notify('warn', 'Animater: nothing was built. Open the scene you want to build on first.');
    } catch (err) { console.warn('Animater | build a map', err); notify('error', 'Animater: the map could not be built. See the console (F12).'); }
  }

  return { open, build, clear, paintPlan, giveBack };
}
