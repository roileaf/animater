// The traps on this screen: which are going off, how far along each is, whom it has caught, and when it is put back.
// It draws nothing for a trap that is only armed, and decides nothing: the state comes from the region (shell/traps.mjs).
import { buildPaintedLook } from "./trap-looks.mjs";
import { buildFieldLook } from "./trap-fields.mjs";
import { goesAway } from "./trap-model.mjs";
import { keepsSounding, soundsOn } from "./trap-loops.mjs";
import { shape, voiceOf } from "./trap-sounds.mjs";

const FIELDS = new Set(["jet", "gas", "arcs", "haunt", "flood", "quicksand", "shriek"]);
// Looks that never rest while they are on: nothing is worked out for one out of view.
const RESTLESS = new Set([...FIELDS, "swarm", "time", "blade", "saws", "pillar", "statue", "web", "tar", "mimic", "hands", "mirror", "freeze"]);
const restless = (trap) => RESTLESS.has(trap.kind) || (trap.kind === "pit" && ["snakes", "rats"].includes(trap.bottom)) || goesAway(trap);
// Whether something is seen of it before it goes off, while it waits (trap-signs.mjs).
const warns = (trap) => trap.wait > 0 && trap.when !== "always" && !!trap.warn && trap.warn !== "none";
// One that is a thing on the map whether it goes off or not: it stands there from the start, for everyone.
const standsThere = (trap) => trap.kind === "statue" && trap.figure !== false;
export const buildLook = (o) => (FIELDS.has(o.kind) ? buildFieldLook(o) : buildPaintedLook(o));
// Touches that go on for as long as the trap does: whoever walks in is taken, whoever walks out is let go.
const HOLDING = new Set(["fall", "burn", "shock", "choke", "chill"]);
// (A big creature is in a trap with any of the squares it stands on: `cells`, their middles.)
const stands = (k, inside) => (k.cells ?? [k]).some((p) => inside(p.x, p.y));
const BACK = 0.7, SEEN_WITHIN = 2, LONG_AGO = 60;
// A creature down a pit: this small and this dark (a look may say its own: `deep`, `dark`, and `takes`, the seconds it goes down).
const DEEP = 0.54, FALL = 0.55, DARK = [0x5c, 0x56, 0x50];

/**
 * layers(kind) gives { low, mid, high, glow }; tokens() the creatures as drawn now, [{ id, x, y, w, mesh, cells }]; react(touch,
 * token, on) and sound(trap, at, look, voice) (one that keeps going: hum(id, trap, at, late, ends, voice) until hush(id)) and shake(strength, at) and blast(x, y, radius, energy) are the outside's; warn(error, id) hears of a
 * look that failed; caught(region id, token id) of whom a trap with rolls has caught (once, and again when it has left and come back); prepare(trap) that one is on the map now, so what is slow to paint can be got ready; moving(id) whether a motion has a creature's picture now, before(id) lets go of whatever else poses it. sync(list) takes every trap of the scene ({ id, trap, state, areas, box, inside, from }); a region whose
 * state's `n` has gone up goes off here.
 */
export function createTraps({ PIXI, layers, grid, tokens, ready, blast, react = () => {}, sound = () => {}, hum = () => {}, hush = () => {}, shake = () => {}, reducedMotion = () => false, warn = () => {}, view = () => null, moving = () => false, before = () => {}, art, build = buildLook, prepare = () => {}, caught = () => {}, ...more }) {
  const all = new Map(), once = new Set(), fallen = new Map();
  let clock = 0, count = 0;
  const onView = (b) => { const v = view(), pad = grid() * 3; return !v || (b.x < v.x + v.w + pad && b.x + b.w > v.x - pad && b.y < v.y + v.h + pad && b.y + b.h > v.y - pad); };

  // ---- A creature down a pit. Its picture is Foundry's, drawn again whenever Foundry likes: what is not as it was left here is a
  // new picture to start from, never one already made small.
  const settleBase = (f, mesh) => {
    for (const k of ["x", "y"]) if (mesh.scale[k] !== f.set[k]) f.base[k] = mesh.scale[k];
    if (mesh.tint !== f.set.tint) f.base.tint = mesh.tint;
  };
  // (While a motion plays on it the pit neither starts, holds nor lets go: the two would each take the other's size for a new picture.)
  const drop = (token, e) => { const f = fallen.get(token.id); if (f) { f.by = e; f.rising = false; f.deep = e.look?.deep ?? DEEP; f.dark = e.look?.dark ?? DARK; } else if (token.mesh && !token.mesh.destroyed) fallen.set(token.id, { mesh: token.mesh, by: e, base: null, deep: e.look?.deep ?? DEEP, dark: e.look?.dark ?? DARK, takes: e.look?.takes ?? FALL }); };
  const lift = (id, now = false) => {
    const f = fallen.get(id); if (!f) return; if (!now && moving(id)) { f.rising = true; return; } fallen.delete(id);
    try { if (!f.base || f.mesh.destroyed || !f.mesh.scale) return; settleBase(f, f.mesh); f.mesh.scale.x = f.base.x; f.mesh.scale.y = f.base.y; f.mesh.tint = f.base.tint; } catch { /* the creature is gone */ }
  };
  const holdFallen = () => {
    for (const [id, f] of [...fallen]) {
      if (f.mesh.destroyed || !f.mesh.scale) { fallen.delete(id); continue; }
      if (moving(id)) continue;
      if (f.rising) { lift(id); continue; }
      if (!f.base) { before(id); const { x, y } = f.mesh.scale, tint = f.mesh.tint; f.at = clock; f.base = { x, y, tint }; f.set = { x, y, tint }; }
      settleBase(f, f.mesh);
      const k = Math.min(1, (clock - f.at) / f.takes) ** 2 * (1 - (f.by.back ?? 0)), size = 1 - (1 - f.deep) * k;
      const tint = [16, 8, 0].reduce((sum, bits, i) => sum + (Math.round(((f.base.tint >> bits) & 255) * (1 + (f.dark[i] / 255 - 1) * k)) << bits), 0);
      f.mesh.scale.x = f.base.x * size; f.mesh.scale.y = f.base.y * size; f.mesh.tint = tint;
      f.set = { x: f.mesh.scale.x, y: f.mesh.scale.y, tint: f.mesh.tint };
    }
  };
  // Who is told of: whoever stood in it already when this screen first saw it was told of then, or never.
  const staysOn = (trap) => trap.when === "always" || trap.after === "stays";
  const keepTold = (e) => {
    if (e.single || !e.spec.trap.rolls) return; const here = () => tokens().filter((k) => stands(k, e.spec.inside)).map((k) => k.id);
    if (!e.told) e.told = new Set(e.quiet || e.opening ? here() : []);
    else if (e.told.size && staysOn(e.spec.trap) && !e.look?.everywhere) { const ids = new Set(here()); for (const id of [...e.told]) if (!ids.has(id)) e.told.delete(id); }
  };
  const tell = (e, token) => { if (!e.told || e.told.has(token.id)) return; e.told.add(token.id); caught(e.id, token.id); };
  const take = (e, token) => { if (e.caught.has(token.id)) return; e.caught.set(token.id, token); tell(e, token); if (e.look.touch === "fall") drop(token, e); else if (!e.quiet) react(e.look.touch, token, true); };
  const release = (e, id) => { const token = e.caught.get(id); if (!token) return; e.caught.delete(id); if (e.look?.touch === "fall") lift(id); else if (HOLDING.has(e.look?.touch)) react(e.look.touch, token, false); };

  const quiet = (e) => { if (e.hums) { e.hums = false; hush(e.id); } };
  const stop = (e) => { quiet(e); for (const id of [...e.caught.keys()]) release(e, id); try { e.look?.destroy(); } catch { /* gone */ } e.look = null; e.drawn = -1; e.is = "idle"; e.back = 0; e.came = null; };
  const fail = (e, error) => { stop(e); if (e.broken) return; e.broken = true; warn(error, e.id); };
  const make = (e) => {
    if (e.look) return e.look;
    const { trap, box, inside, areas, from } = e.spec;
    return (e.look = build({ PIXI, kind: trap.kind, trap, box, inside, areas, from: trap.from ?? from ?? null, layers: layers(trap.kind), grid: grid(), seed: e.seed, single: e.single === true, ready, art, who: () => { const id = e.spec.state?.token ?? null; return id ? tokens().find((k) => k.id === id) ?? null : null; }, here: () => tokens().filter((k) => stands(k, e.spec.inside)), ...more, blast: (...a) => { if (!e.quiet) blast(...a); } }));
  };
  // Off it goes: at once, or as soon as whoever set it off is seen to stand there (Foundry saves a step before it is walked).
  const start = (e, tokenId = null) => { if (e.is !== "idle") stop(e); e.is = "coming"; e.quiet = false; e.opening = false; e.told = null; e.came = { tokenId, by: clock + SEEN_WITHIN }; };
  const go = (e, at) => { e.is = "going"; e.began = at; e.struck = false; e.next = 0; e.shook = e.quiet ? Infinity : 0; };
  const settled = (e) => { stop(e); e.quiet = true; e.told = null; go(e, clock - LONG_AGO / e.spec.trap.speed); };
  const putBack = (e) => { quiet(e); if (e.is === "going" && e.look) { e.is = "back"; e.backAt = clock; e.held = (clock - e.began) * e.spec.trap.speed; } else stop(e); };
  const entry = (spec, voice = spec.id) => ({ id: spec.id, spec, voice: voiceOf(voice), is: "idle", n: spec.state?.n ?? 0, state: spec.state?.is ?? "armed", caught: new Map(), when: new Map(), look: null, back: 0, seed: [...String(spec.id)].reduce((s, c) => (s * 31 + c.charCodeAt(0)) >>> 0, 7) % 9973 });
  const keyOf = (s) => JSON.stringify([s.trap, s.box, (s.areas ?? []).map((a) => [Array.from(a), a.holes ?? []]), s.from, grid()]);

  const run = (e) => {
    const { trap, box, inside } = e.spec;
    if (e.is === "coming") {
      const who = e.came.tokenId ? tokens().find((t) => t.id === e.came.tokenId) : null;
      if (who && clock < e.came.by && !stands(who, inside)) return;
      go(e, clock + trap.wait);
    }
    const since = (e.is === "back" ? e.backAt : clock) - e.began + trap.wait;
    if (e.is === "going" && clock < e.began) { if (warns(trap)) { const look = make(e); look.signs?.(since, 0); e.drawn = -1; } return; }
    const look = make(e), t = e.is === "back" ? e.held : (clock - e.began) * trap.speed;
    const middle = { x: box.x + box.w / 2, y: box.y + box.h / 2 };
    const kept = !e.single && keepsSounding(trap);
    if (e.is === "going" && soundsOn(trap) && !(kept && trap.heard === "once")) {
      // (One heard for some seconds is not heard again by a screen that sees it later.)
      e.sounded = true; const on = !kept || trap.heard !== "for" || (!e.quiet && clock - e.began < trap.heardFor);
      if (!on) quiet(e); else if (!e.hums) { e.hums = true; hum(e.id, trap, middle, e.quiet === true, kept ? Infinity : (Math.min(look.lasts ?? Infinity, look.settles ?? Infinity) - t) / trap.speed, e.voice); }
    }
    else if (e.is === "going" && !e.sounded) { e.sounded = true; if (!e.quiet) sound(trap, middle, look, e.voice); }
    e.back = e.is === "back" ? Math.min(1, (clock - e.backAt) / BACK) : 0;
    const still = e.is === "going" && done(e, t), unseen = e.is === "going" && restless(trap) && !onView(box) && !(trap.from && onView({ ...trap.from, w: 0, h: 0 }));
    if (!still && !unseen) { look.set(t < 0 ? -1 : Math.max(t, 1e-4), e.back, clock); if (warns(trap)) look.signs?.(since, e.back); e.drawn = e.is === "back" ? -1 : t; }
    if (e.back >= 1) { stop(e); return; }
    if (e.is === "back") { if (look.touch !== "fall") for (const id of [...e.caught.keys()]) release(e, id); return; }
    // It shakes the ground again: each time its own, where it is then.
    for (const jolt = look.shakes ?? []; e.shook < jolt.length && t >= jolt[e.shook].at; e.shook++) if (trap.shake && !reducedMotion()) shake(jolt[e.shook].by, jolt[e.shook].on ?? middle);
    // Whom it has.
    keepTold(e);
    if (t >= look.hit) {
      const first = !e.struck; e.struck = true;
      if (first && look.shake && trap.shake && !e.quiet && !reducedMotion()) shake(look.shake, { x: box.x + box.w / 2, y: box.y + box.h / 2 });
      const holding = HOLDING.has(look.touch), on = trap.when === "always" || t < Math.min(look.lasts, holding ? Infinity : look.settles);
      // One that reaches each creature in its own time: whoever it touches is taken once, and again when it comes back.
      if (look.touches) {
        const reached = new Set(on ? tokens().filter((k) => (look.everywhere || stands(k, inside)) && look.touches(k, t)).map((k) => { if (!e.caught.has(k.id)) { take(e, k); e.when.set(k.id, clock); } return k.id; }) : []);
        for (const id of [...e.caught.keys()]) if (!reached.has(id) && (holding || !on || clock - e.when.get(id) >= (look.again || 0.5))) release(e, id);
      } else if (holding || first || (look.again && on && t >= e.next)) {
        const here = tokens().filter((k) => stands(k, inside)), ids = new Set(here.map((k) => k.id));
        for (const id of [...e.caught.keys()]) if (!ids.has(id) || (holding && !on)) release(e, id);
        if (!holding) e.caught.clear();
        if (on || first) for (const k of here) take(e, k);
        e.next = t + (look.again || Infinity);
      }
    }
    if (e.single && t > Math.max(trap.rest * trap.speed, Number.isFinite(look.lasts) ? look.lasts : 0, look.plays ?? 0)) putBack(e);
  };
  // Nothing of it moves any more: it is left as it was last drawn. (An open pit is still, but goes on taking who walks in.)
  const done = (e, t) => e.spec.trap.when !== "always" && t > Math.min(e.look.settles, e.look.lasts + 2.5) && e.drawn > Math.min(e.look.settles, e.look.lasts + 2.5);
  const missing = (e) => !e.look && !e.single && !e.broken && standsThere(e.spec.trap);
  const active = (e) => e.is === "coming" || e.is === "back" || (e.is === "going" && (e.single || !e.look || (e.look.touch === "fall") || !done(e, e.drawn)));

  return {
    sync(list) {
      const seen = new Set();
      for (const spec of list) {
        seen.add(spec.id);
        const key = keyOf(spec), was = all.get(spec.id), e = was ?? entry(spec), sprung = ["sprung", "spent"].includes(spec.state.is), always = spec.trap.when === "always";
        const fresh = !was || was.key !== key;
        if (was && fresh) { stop(e); e.broken = false; }
        e.spec = spec; e.key = key; all.set(spec.id, e);
        const n = spec.state.n, went = !!was && n !== e.n, wasSprung = ["sprung", "spent"].includes(e.state) || e.is !== "idle";
        e.n = n; e.state = spec.state.is; if (e.broken) continue; if (fresh) prepare(spec.trap);
        if (always) { if (spec.state.is === "off") { if (e.is === "going") putBack(e); } else if (e.is === "idle" || e.is === "back") { stop(e); e.quiet = false; e.opening = fresh; e.told = null; e.sounded = !(keepsSounding(spec.trap) && spec.trap.heard === "once"); go(e, clock); } continue; }
        if (sprung && went) { e.sounded = false; start(e, spec.state.token); } else if (sprung && (fresh || !wasSprung)) settled(e);
        else if (!sprung && wasSprung && e.is !== "back") putBack(e);
      }
      for (const [id, e] of [...all]) if (!seen.has(id)) { stop(e); all.delete(id); }
    },
    /** A hazard's own action: its trap where it is told, once, and gone again. */
    playOnce({ trap, box, inside = () => true, areas = [], from = null, tokenId = null }) { const e = entry({ id: `once-${count++}`, trap, box, inside, areas, from, state: { is: "sprung", n: 1 } }, shape(trap)); e.single = true; once.add(e); start(e, tokenId); },
    tick(seconds) {
      clock += Math.min(0.1, Math.max(0, seconds));
      for (const e of [...all.values(), ...once]) { try { if (e.is !== "idle" && (active(e) || e.caught.size)) run(e); if (missing(e)) make(e).set(-1, 0, clock); } catch (error) { fail(e, error); } }
      for (const e of [...once]) if (e.is === "idle") once.delete(e);
      if (fallen.size) holdFallen();
    },
    holds: (id) => fallen.has(id),
    /** How far along one trap is on this screen, in its own seconds (below 0: it waits); null where it is not going here. */
    at(id) { const e = all.get(id); return e?.is === "coming" ? -1 : e?.is === "going" ? (clock - e.began) * e.spec.trap.speed : null; },
    /** How far along a creature that a trap pushes is here (trap-press.mjs carried), 0 to 1; null where that trap is not going. */
    carries(id, push) { const e = all.get(id), t = this.at(id); return t === null || e.broken ? null : e.look?.carries ? e.look.carries(push, t) : t < 0 ? 0 : null; },
    get busy() { return fallen.size > 0 || [...all.values(), ...once].some((e) => active(e) || missing(e)); },
    clear() { for (const e of [...all.values(), ...once]) stop(e); for (const id of [...fallen.keys()]) lift(id, true); all.clear(); once.clear(); },
  };
}
