// Plays one boss arrival or defeat on its token: fires the timeline's events, drives the token's look through one colour
// matrix filter of our own, and puts the token, the lights and the kit back when it ends. Everything Foundry comes in on host.
// A defeat that finishes keeps its final look on the token (burned away, slumped) until release(tokenId): healed or deleted.
import { arrivalTimeline } from './boss-arrivals.mjs';
import { defeatTimeline } from './boss-defeats.mjs';
import { arrivalSounds, defeatSounds } from './boss-sounds.mjs';

const gone = (m) => !m || m.destroyed;

export function createBossPresence(host) {
  const seen = new Set(), held = new Map();
  let run = null;

  // The mesh's own fields, as Foundry last left them: what the look rides on and what a restore writes back.
  const base = (mesh, snap = {}) => Object.assign(snap, { tint: mesh.tint, alpha: mesh.alpha, sx: mesh.scale.x, sy: mesh.scale.y, x: mesh.position.x, y: mesh.position.y, rotation: mesh.rotation });
  function grab(mesh) {
    const Filter = host.PIXI.ColorMatrixFilter ?? host.PIXI.filters?.ColorMatrixFilter, filter = new Filter();
    const snap = base(mesh, { filters: mesh.filters });
    mesh.filters = [...(mesh.filters ?? []), filter];
    // `wrote` is what we last put in each field; until the first look that is the mesh's own value.
    return { mesh, snap, filter, state: null, wrote: base(mesh) };
  }
  // Removes only our filter (others may have added theirs meanwhile) and writes every field back.
  function putBack({ mesh, snap, filter }) {
    filter.destroy?.();
    if (gone(mesh)) return;
    const rest = (mesh.filters ?? []).filter((f) => f !== filter);
    mesh.filters = rest.length || snap.filters ? rest : null;
    mesh.tint = snap.tint; mesh.alpha = snap.alpha; mesh.rotation = snap.rotation;
    mesh.scale.set(snap.sx, snap.sy); mesh.position.set(snap.x, snap.y);
  }
  // The mock's bossLook on our filter; the body fields on the mesh, relative to where it stood.
  function look(grip, s) {
    const { mesh, snap, filter } = grip;
    grip.state = s;
    if (gone(mesh)) return;
    filter.reset(); filter.saturate(s.sat - 1, true); filter.brightness(s.bright, true);
    if (s.tint && s.amount > 0) {
      const m = filter.matrix;
      for (let i = 0; i < 3; i++) { for (let j = 0; j < 3; j++) m[i * 5 + j] *= 1 - s.amount; m[i * 5 + 4] += s.tint[i] * s.amount; }
    }
    // Alpha multiplies the token's own (a GM's hidden token stays see-through), so a neutral look writes the base exactly
    // and refreshed() can tell Foundry's writes from ours.
    mesh.alpha = snap.alpha * s.alpha;
    // Rotation is added, so a token turned on the map keeps its facing.
    mesh.rotation = snap.rotation + s.rotation;
    mesh.position.set(snap.x + s.dx, snap.y + s.dy);
    mesh.scale.set(snap.sx * s.scale * s.scaleX, snap.sy * s.scale * s.scaleY);
    base(mesh, grip.wrote);
  }

  // Foundry's token refresh rewrote the mesh (an unhide, a move, a resize, a hover): take that as the new base and put the
  // current look (or the held death pose) straight back on top, so it neither pops back nor restores stale values later.
  // Per field: one still holding what we last wrote was not touched by this refresh (a refreshPosition alone, say), so its
  // base stays; taking it would carry our offset into the base.
  function refreshed(tokenId) {
    const grip = run?.tokenId === tokenId ? run.grip : held.get(tokenId);
    if (!grip || gone(grip.mesh)) return;
    const now = base(grip.mesh);
    for (const k of Object.keys(now)) if (now[k] !== grip.wrote[k]) grip.snap[k] = now[k];
    if (grip.state) look(grip, grip.state);
  }

  function release(tokenId) {
    if (run?.tokenId === tokenId) stop();
    const h = held.get(tokenId);
    if (!h) return;
    held.delete(tokenId); putBack(h);
  }
  // Ends the run with the token as it was; what was drawn is left to fade out.
  function stop() {
    if (!run) return;
    const r = run; run = null;
    putBack(r.grip);
    if (r.kind === 'defeat') host.fx.embers(0);
    host.lights.restore(); host.fx.fadeStains(4); host.fx.dropShadows(); host.fx.dropRibbons();
  }
  function finish() {
    const r = run; run = null;
    host.fx.dropShadows(); host.fx.dropRibbons();
    if (r.kind === 'defeat') {
      look(r.grip, r.tl.hold);
      held.set(r.tokenId, r.grip);
      host.lights.restore(); host.fx.fadeStains(8);
    } else {
      putBack(r.grip);
      host.lights.restore(); host.fx.fadeStains(4);
    }
  }
  // The token was deleted or the canvas redrawn under us: nothing to put back on it.
  function vanish() {
    const r = run; run = null;
    r.grip.filter.destroy?.(); held.delete(r.tokenId);
    host.lights.restore(); host.fx.clear();
  }

  function play(call) {
    if (!call || seen.has(call.id) || !host.sameScene(call.sceneId) || !(host.quality() > 0)) return false;
    const info = host.tokenInfo(call.tokenId), mesh = host.meshOf(call.tokenId);
    if (!info || gone(mesh)) return false;
    seen.add(call.id); if (seen.size > 100) seen.delete(seen.values().next().value);
    stop();
    release(call.tokenId);
    // One run's fx at a time: the last one's leftovers go before this one draws.
    host.fx.clear();
    const tokenId = call.tokenId, at = { x: info.x, y: info.y }, map = host.mapPoints() ?? {};
    const grip = grab(host.meshOf(tokenId));
    const ctx = {
      fx: host.fx, at, R: info.R, weight: call.weight ?? info.weight, energy: call.energy, blood: info.blood, texture: info.texture,
      grid: host.grid?.(), water: map.water, wall: map.wall, edges: map.edges, reach: map.reach, walkFrom: map.walkFrom, random: Math.random,
      look: (s) => look(grip, s),
      kick: (amp, seconds) => host.kick(amp, seconds),
      flinch: (power) => host.flinchNear(at, power),
      lightsFor: (fn) => host.lights.apply(fn),
      blast: (kind, radius) => host.blast({ x: at.x, y: at.y, radius, kind }),
      react: (reaction, seconds) => host.react(reaction, tokenId, seconds),
      flyover: (ask) => host.flyover(ask),
      unhide: () => host.unhide(tokenId),
    };
    const tl = call.kind === 'defeat' ? defeatTimeline(call.killKind, ctx) : arrivalTimeline(call.mode, ctx);
    // Its sounds are events of the same run, so they keep time with what is drawn and stop with it. A flyer roars when
    // its flyover actually lands.
    const cues = call.kind === 'defeat' ? defeatSounds({ kind: call.killKind, weight: ctx.weight })
      : arrivalSounds({ mode: call.mode, weight: ctx.weight, energy: call.energy, landsAt: call.mode === 'fly' ? tl.reveal : undefined });
    const heard = cues.map(([t, cue, opts]) => [t, () => host.sound?.(cue, { x: at.x, y: at.y }, opts, tokenId)]);
    // Stable: at the same moment the timeline's own events go first.
    const events = [...tl.events, ...heard].sort((a, b) => a[0] - b[0]);
    run = { kind: call.kind, tokenId, grip, tl, events, t: 0, next: 0 };
    // The first frame now, so the token never shows a frame of itself before the moment takes it.
    step(0);
    return true;
  }

  function step(dt) {
    const r = run, { tl, events } = r;
    r.t = Math.min(tl.dur, r.t + dt);
    try {
      while (r.next < events.length && events[r.next][0] <= r.t + 1e-9) events[r.next++][1]();
      tl.tick(r.t, dt);
    } catch (err) { if (run === r) stop(); throw err; }
    if (run === r && r.t >= tl.dur) finish();
  }

  function tick(seconds) {
    host.fx.tick(seconds);
    for (const [id, h] of held) if (gone(h.mesh)) { held.delete(id); h.filter.destroy?.(); }
    if (!run) return;
    const mesh = host.meshOf(run.tokenId);
    if (gone(mesh) || mesh !== run.grip.mesh) return vanish();
    step(Math.max(0, seconds));
  }

  function clear() {
    stop();
    for (const id of [...held.keys()]) release(id);
    host.lights.restore(); host.fx.clear();
  }

  // A boss already fallen (flags.animater.bossFallen, seen again after a redraw or reload): its death pose straight onto
  // the fresh mesh, held as a finished defeat is. Nothing drawn, heard or lit; a moment playing on it is left alone.
  const INERT = new Proxy({}, { get: () => () => null });
  function holdNow(tokenId, kind) {
    // The same gate as play(): a screen on quality Off shows no boss moment, so no death pose either.
    if (run?.tokenId === tokenId || !(host.quality() > 0)) return false;
    if (held.has(tokenId)) return true;
    const info = host.tokenInfo(tokenId), mesh = host.meshOf(tokenId);
    if (!info || gone(mesh)) return false;
    const ctx = { fx: INERT, at: { x: info.x, y: info.y }, R: info.R, weight: info.weight, blood: info.blood, grid: host.grid?.(), random: Math.random };
    for (const k of ['look', 'kick', 'flinch', 'lightsFor', 'blast', 'react', 'flyover', 'unhide']) ctx[k] = () => null;
    const grip = grab(mesh);
    look(grip, defeatTimeline(kind, ctx).hold);
    held.set(tokenId, grip);
    return true;
  }

  // When an arrival's reveal falls, seconds in, without playing it: the GM's unhide runs on its own timer from this, so a
  // hidden boss still appears where this screen draws nothing (quality Off) or its run ends early.
  function arrivalTimes(call) {
    if (call?.kind !== 'arrival') return null;
    const info = host.tokenInfo(call.tokenId); if (!info) return null;
    const map = host.mapPoints() ?? {};
    const ctx = { fx: INERT, at: { x: info.x, y: info.y }, R: info.R, weight: call.weight ?? info.weight, energy: call.energy, texture: info.texture,
      grid: host.grid?.(), water: map.water, wall: map.wall, edges: map.edges, reach: map.reach, walkFrom: map.walkFrom, random: Math.random };
    for (const k of ['look', 'kick', 'flinch', 'lightsFor', 'blast', 'react', 'flyover', 'unhide']) ctx[k] = () => null;
    return arrivalTimeline(call.mode, ctx);
  }
  function revealAt(call) {
    // The unhide: the reveal, or earlier for a walker, which is seen as it steps out.
    const t = arrivalTimes(call), at = t?.unhide ?? t?.reveal;
    return Number.isFinite(at) ? at : null;
  }
  // When the whole arrival is over, seconds in: the title card waits for it, so it never covers the boss coming in.
  function doneAt(call) {
    const t = arrivalTimes(call), ends = [t?.dur, t?.reveal].filter(Number.isFinite);
    return ends.length ? Math.max(...ends) : null;
  }

  // While a moment plays on a token or holds its death pose, the creature is not where or how its token says (still in
  // the pond, unseen, burned away): the shell keeps its own per-token touches, such as breath vapor, off it.
  // A title card that follows holds its boss too, until the card ends (its breath drew over the card: live run 3).
  // hold(tokenId) -> let go (once); clear() lets every hold go.
  const holds = new Map();
  function hold(tokenId) {
    holds.set(tokenId, (holds.get(tokenId) ?? 0) + 1);
    let on = true;
    return () => { if (!on) return; on = false; const n = (holds.get(tokenId) ?? 0) - 1; if (n > 0) holds.set(tokenId, n); else holds.delete(tokenId); };
  }
  const owns = (tokenId) => run?.tokenId === tokenId || held.has(tokenId) || holds.has(tokenId);

  return { play, stop, tick, clear: () => { holds.clear(); clear(); }, release, refreshed, owns, hold, holdNow, revealAt, doneAt, playing: () => !!run };
}
