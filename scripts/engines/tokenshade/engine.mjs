// Tokenshade runtime (animater's token shader engine). Effects are local to this client: nothing is written to
// documents, nothing is synced through sockets; sync* animations share the world clock.
import { fxFilterClass } from './filter-factory.mjs';
import { specFor } from './filters/index.mjs';
import { forArt, artPace } from './top-down.mjs';
import { tokenArtScale } from '../media/media-preview.mjs';
import { hostKind, hostMesh, hostSize } from './hosts.mjs';

// Build the filters for a preset (sorted by stacking order). Unknown filter types are
// skipped so a user's preset with an exotic filter still shows the rest.
export function presetFilters(PIXI, preset, { tokenSize = null, key = '', textures = null } = {}) {
  const FxFilter = fxFilterClass(PIXI);
  const filters = [];
  for (const [i, params] of (preset?.params ?? []).entries()) {
    if (!params || !specFor(params.filterType) || params.enabled === false) continue;
    try { filters.push(new FxFilter(params, { tokenSize, key: `${key}:${preset.name}:${i}`, textures })); }
    catch (error) { console.warn(`Animater FX: ${params.filterType} skipped:`, error.message); }
  }
  return filters.sort((a, b) => a.zOrder - b.zOrder);
}

// The size a look's rings and halos are drawn for: the token's square at its art's scale (media-preview tokenArtScale), so
// a token the GM scaled up gets a bigger look, one scaled down a smaller one. A tile or a drawing: its own size on
// the map (hosts.mjs).
export const tokenFxSize = token => {
  if (hostKind(token) !== 'token') return hostSize(token);
  const w = Number(token?.w ?? token?.width), h = Number(token?.h ?? token?.height);
  if (!(w > 0 && h > 0)) return null;
  const k = tokenArtScale(token);
  return { width: w * k, height: h * k };
};

// Is a host's picture anywhere on the screen (pure)? `box` its bounds on the screen { x, y, width, height }, `view`
// the screen { width, height }, `pad` how far its looks reach beyond it. Every filter on a creature is a pass over a
// texture of its own whether or not a pixel of it can be seen, so one off the screen has its filters switched off: on
// a big map most creatures are off the screen most of the time. The margin lets one that is sliding into view be
// dressed before its first pixel shows (the bounds are the frame before's).
export const FX_SCREEN_MARGIN = 160;
export function onScreen(box, view, pad = 0) {
  if (!box || !view || !(view.width > 0) || !(view.height > 0) || !Number.isFinite(box.x) || !Number.isFinite(box.y)) return true;
  const m = FX_SCREEN_MARGIN + Math.max(0, Number(pad) || 0);
  return box.x + (box.width || 0) >= -m && box.y + (box.height || 0) >= -m && box.x <= view.width + m && box.y <= view.height + m;
}
// Foundry draws every token a second time, from the token layer, to cut its outline out of what lies over it (its
// "void", PrimarySpriteMesh._renderVoid) — and runs every filter on the token again to do it, each a pass over a
// texture of its own. Most of our looks are left out of that drawing, so the cut is the plain art's outline: an aura
// may tint a soft glow beyond the art, which is far cheaper than drawing each look twice.
// The exceptions say `cutsVoid` in their spec: true, or a test of the look's current values. They take the art from where
// it stood (a dissolve, a creature tipped over, or a little smaller while weakened), and left out would cut a hole where
// nothing is drawn; or they paint solid well beyond it (flames, wings), and an aura would show through them.
export const paintOnly = (f) => f?.spec?.paintOnly === true && !(Number(f.current?.alpha) < 1);
export function cutsVoid(f) {
  if (!f?.spec) return true; // another module's: drawn as Foundry would
  if (f.spec.paintOnly === true) return !paintOnly(f); // a tint that is fading the art out
  const cuts = f.spec.cutsVoid;
  return typeof cuts === 'function' ? cuts(f.current ?? {}) === true : cuts === true;
}
const leaned = new WeakSet();
export function leanVoid(mesh) {
  if (!mesh || leaned.has(mesh) || typeof mesh._renderVoid !== 'function') return;
  leaned.add(mesh);
  const draw = mesh._renderVoid;
  mesh._renderVoid = function (...args) {
    const all = this.filters;
    if (!all?.length || all.every(cutsVoid)) return draw.apply(this, args);
    const rest = all.filter(cutsVoid);
    this.filters = rest.length ? rest : null;
    try { return draw.apply(this, args); } finally { this.filters = all; }
  };
}
// Live values eased toward their target over about this long, so a hit or a take-off shades in, never snaps.
const DRIVE_EASE_MS = 400;
// A settled look's clock starts this far back: longer than any one-time animation, so each is over and holds its end.
const SETTLED_MS = 60000;
// How strongly an effect shows while it fades in (from `start`) and out (from `leavingAt`) over `fadeMs`, 0..1.
export function blendMix({ start = 0, leavingAt = 0, fadeMs = 0 } = {}, time) {
  if (!(fadeMs > 0)) return leavingAt ? 0 : 1;
  const fadeIn = Math.min(1, Math.max(0, (time - start) / fadeMs));
  const fadeOut = leavingAt ? Math.min(1, Math.max(0, 1 - (time - leavingAt) / fadeMs)) : 1;
  return fadeIn * fadeOut;
}
export class TokenFxEngine {
  // `drive(token, sources)`: the creature's live values (animation.mjs DRIVE_SOURCES), 0..1, for effects that follow
  // the game; main.mjs supplies it. `blendMs()`: how long an effect fades in and out, so a look that changes
  // crossfades (0: at once). `cutOut(token)`: its art is a top-down or pop-out creature on a clear background, which
  // shows each look's top-down form (top-down.mjs).
  constructor({ PIXI = null, ticker = () => globalThis.canvas?.app?.ticker,
    now = () => performance.now(), world = () => globalThis.game?.time?.serverTime ?? Date.now(), enabled = () => true, drive = () => ({}), blendMs = () => 0, cutOut = () => false,
    // `view()`: the screen { width, height }, so nothing is drawn for a host that is off it (onScreen).
    view = () => globalThis.canvas?.app?.renderer?.screen ?? null } = {}) {
    Object.assign(this, { PIXI, ticker, now, world, enabled, drive, blendMs, cutOut, view });
    this.entries = new Set();
    this.listening = null;
    // Animated art this engine has slowed or held still: its video, how it played before.
    this.paced = new Map();
  }
  // Show `preset` on `token` until the returned function is called. `always`: a state
  // look (a creature turned to stone) that stays even while decorative effects are off.
  // `blend: false`: no fade in or out (a teleport's dissolve, which must not show the plain art first).
  // `settled`: a look already on the creature before this screen drew it (it came back into sight, was redrawn): shown
  // as it lasts, its clock already past its fade in and its one-time animations (a prone creature's dust). It still
  // fades out when it ends.
  apply(token, preset, { key = '', always = false, speed = 1, blend = true, settled = false } = {}) {
    if (!token || token.destroyed) return () => {};
    // (Top-down forms are for creatures: a tile or a drawing shows the look as it is.)
    let cutOut = false;
    try { cutOut = hostKind(token) === 'token' && this.cutOut(token) === true; } catch { /* drawn as for any token */ }
    const filters = presetFilters(this.PIXI ?? globalThis.PIXI, forArt(preset, cutOut), { tokenSize: tokenFxSize(token), key });
    if (!filters.length) return () => {};
    const sources = [...new Set(filters.flatMap(f => f.animations?.sources ?? []))];
    let fadeMs = 0;
    try { fadeMs = blend === false ? 0 : Math.max(0, Number(this.blendMs()) || 0); } catch { /* at once */ }
    const entry = { token, name: preset?.name ?? '', filters, start: this.now() - (settled ? SETTLED_MS : 0), mesh: null, always, speed: Number.isFinite(+speed) && +speed > 0 ? +speed : 1, sources, live: null, liveAt: 0, fadeMs, leavingAt: 0 };
    this.entries.add(entry);
    this.advance(entry, this.now(), this.world());
    this.attach(entry);
    this.listen();
    this.pace(token);
    const remove = () => this.remove(entry);
    // Whoever applied it can drive its filters (condition-body.mjs tips a fallen creature over).
    remove.filters = filters;
    return remove;
  }
  // The token's animated art (a Tokener video) plays at the pace its looks ask: held still while it is paralyzed or
  // turned to stone, slower while slowed or worn out, faster while quickened; as it was once none ask.
  // `ending`: a look on its way out, which no longer counts.
  pace(token, ending = null) {
    // Only a creature's art: a tile's video keeps the pace its own controls give it.
    if (hostKind(token) !== 'token') return;
    const video = token?.mesh?.texture?.baseTexture?.resource?.source;
    const wanted = artPace([...this.entries].filter(e => e.token === token && e !== ending && !e.leavingAt).map(e => e.name));
    for (const [v, was] of this.paced) {
      if (was.token?.destroyed) { this.paced.delete(v); continue; }
      if (v === video && wanted !== null) continue;
      if (was.token !== token && v !== video) continue;
      this.paced.delete(v);
      try { v.playbackRate = was.rate; if (!was.paused && v.paused) v.play?.()?.catch?.(() => {}); } catch { /* gone with the token */ }
    }
    if (wanted === null || !video || typeof video.pause !== 'function' || !('playbackRate' in video)) return;
    if (!this.paced.has(video)) this.paced.set(video, { token, rate: video.playbackRate || 1, paused: video.paused });
    try {
      if (wanted === 0) video.pause();
      else { video.playbackRate = wanted; if (!this.paced.get(video).paused && video.paused) video.play?.()?.catch?.(() => {}); }
    } catch { /* plays as it was */ }
  }
  // Ends an effect: it fades out over its blend time first (a look replaced by another crossfades into it).
  remove(entry) {
    if (!this.entries.has(entry) || entry.leavingAt) return;
    this.pace(entry.token, entry);
    if (!(entry.fadeMs > 0) || !entry.mesh || entry.token?.destroyed) { this.drop(entry); return; }
    entry.leavingAt = this.now();
  }
  drop(entry) {
    if (!this.entries.delete(entry)) return;
    this.detach(entry);
    for (const f of entry.filters) { try { f.destroy(); } catch { /* already gone with the canvas */ } }
    if (!this.entries.size) this.unlisten();
  }
  clear() {
    const tokens = new Set([...this.entries].map(e => e.token));
    for (const entry of [...this.entries]) this.drop(entry);
    for (const token of tokens) this.pace(token);
  }
  has(token) { return [...this.entries].some(e => e.token === token); }
  // Does a shown look move the token's art (a transform: rocking, swaying, trembling)?
  moves(token) { return [...this.entries].some(e => e.token === token && e.filters.some(f => f.spec?.type === 'transform' && f.enabled !== false)); }

  // Our filters sit after any other module's on the token mesh, in our stacking order (and beside Animater's own
  // on a tile: a tree's sway, a blast's warp).
  attach(entry) {
    const mesh = hostMesh(entry.token);
    if (!mesh || mesh.destroyed) return;
    entry.mesh = mesh;
    leanVoid(mesh);
    const ours = new Set(entry.filters);
    const others = (mesh.filters ?? []).filter(f => !ours.has(f));
    const all = [...others, ...entry.filters];
    // A creature tipped over takes all the rest with it (a stain stays on its chest): the tip draws last.
    mesh.filters = [...all.filter(f => f.spec?.type !== 'tip'), ...all.filter(f => f.spec?.type === 'tip')];
  }
  detach(entry) {
    const mesh = entry.mesh;
    entry.mesh = null;
    if (!mesh || mesh.destroyed || !mesh.filters) return;
    const ours = new Set(entry.filters);
    const rest = mesh.filters.filter(f => !ours.has(f));
    mesh.filters = rest.length ? rest : null;
  }
  advance(entry, time, world) {
    // Speed scales both clocks, so clients at the same speed stay in phase.
    const local = (time - entry.start) * entry.speed;
    const live = entry.sources.length ? this.liveValues(entry, time) : null;
    const mix = blendMix(entry, time);
    for (const f of entry.filters) { f.fxBlend = mix; f.update(local, world * entry.speed, live); }
  }
  // The creature's live values, eased toward what the game says now (first read: straight to it).
  liveValues(entry, time) {
    let target = {};
    try { target = this.drive(entry.token, entry.sources) ?? {}; } catch { /* keep the last values */ }
    const k = entry.live ? Math.min(1, Math.max(0, (time - entry.liveAt) / DRIVE_EASE_MS)) : 1;
    entry.live ??= {};
    for (const s of entry.sources) {
      const goal = Math.min(1, Math.max(0, Number(target[s]) || 0));
      entry.live[s] = (entry.live[s] ?? goal) + (goal - (entry.live[s] ?? goal)) * k;
    }
    entry.liveAt = time;
    return entry.live;
  }
  tick() {
    if (!this.entries.size) return;
    const time = this.now(), world = this.world(), on = this.enabled();
    let view = null;
    try { view = this.view(); } catch { /* drawn wherever it is */ }
    // A snapshot (dropping an entry deletes it from the set mid-walk), in one array kept for every frame.
    const kept = this.tickList ??= [], list = kept.length ? [] : kept; // (a fresh one should a tick ever run inside a tick)
    for (const entry of this.entries) list.push(entry);
    try { for (const entry of list) this.tickEntry(entry, time, world, on, view); }
    finally { list.length = 0; }
  }
  tickEntry(entry, time, world, on, view) {
    const token = entry.token;
    if (!token || token.destroyed) { this.drop(entry); return; }
    if (entry.leavingAt && time - entry.leavingAt >= entry.fadeMs) { this.drop(entry); return; }
    // A redraw gives the token a new mesh (a drawing a new shape): follow it. And whatever set the mesh's filters
    // anew without ours gets them back.
    if (hostMesh(token) !== entry.mesh) { this.detach(entry); this.attach(entry); this.pace(token); }
    else if (entry.mesh && !entry.mesh.destroyed && !entry.mesh.filters?.includes(entry.filters[0])) this.attach(entry);
    const mesh = entry.mesh;
    if (!mesh) return;
    const visible = (on || entry.always) && token.visible !== false && mesh.visible !== false && mesh.renderable !== false && mesh.worldAlpha > 0 && this.seen(entry, mesh, view);
    for (const f of entry.filters) f.enabled = visible;
    if (!visible) return;
    this.advance(entry, time, world);
    for (const f of entry.filters) f.measure(mesh);
  }
  // Whether any of the host's picture, with its looks' reach, is on the screen (onScreen). A host whose bounds cannot
  // be read is drawn as before.
  seen(entry, mesh, view) {
    if (!view || typeof mesh.getBounds !== 'function') return true;
    let box = null, pad = 0;
    try { box = mesh.getBounds(true); for (const f of entry.filters) pad = Math.max(pad, f.padding || 0); } catch { return true; }
    return onScreen(box, view, pad);
  }
  listen() {
    const ticker = this.ticker();
    if (!ticker || this.listening === ticker) return;
    this.unlisten();
    // Before Foundry renders the frame, after token refreshes have moved meshes.
    ticker.add(this.tick, this, ((this.PIXI ?? globalThis.PIXI)?.UPDATE_PRIORITY?.LOW ?? -25) + 1);
    this.listening = ticker;
  }
  unlisten() {
    try { this.listening?.remove(this.tick, this); } catch { /* ticker destroyed */ }
    this.listening = null;
  }
}
