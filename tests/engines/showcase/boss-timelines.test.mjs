import test from 'node:test';
import assert from 'node:assert/strict';
import { MOVES, KILL_KINDS, walkPlan } from '../../../scripts/engines/showcase/boss-presence-model.mjs';
import { arrivalTimeline } from '../../../scripts/engines/showcase/boss-arrivals.mjs';
import { defeatTimeline } from '../../../scripts/engines/showcase/boss-defeats.mjs';

const PHYSICAL = ['slashing', 'piercing', 'bludgeoning'];
const FADES = ['fire', 'cold', 'void', 'acid', 'radiant'];
const BLOOD = 0x7a0a0a;

// A seeded random so runs repeat.
const seeded = (seed = 1) => () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
// A sprite the kit would hand back: enough surface for the timelines to move it about.
// Destroyed as PIXI destroys a sprite: its transform is gone, so sizing or moving it throws.
const kill = (s) => {
  if (s.destroyed) return;
  s.destroyed = true; s.position = null; s.scale = null;
  for (const k of ['width', 'height', 'alpha', 'rotation']) Object.defineProperty(s, k, { get: () => { throw new TypeError(`${k} of destroyed sprite`); }, set: () => { throw new TypeError(`${k} of destroyed sprite`); } });
};
const sprite = () => ({ alpha: 1, width: 1, height: 1, rotation: 0, texture: { width: 100, height: 100 }, blur: { blur: 0 }, position: { set() {} }, scale: { set() {} } });

// A fake ctx where every call, fx calls too, is logged as [name, args, t].
function rig(over = {}) {
  const log = [], clock = { t: 0 };
  const rec = (name, ret) => (...args) => { log.push([name, args, clock.t]); return typeof ret === 'function' ? ret(...args) : ret; };
  const lights = [{ data: { x: 100, y: 100 } }, { x: 900, y: 300 }, { data: { x: 520, y: 480 } }, { data: { x: 300, y: 700 } }];
  const fx = {};
  for (const m of ['puff', 'dustRing', 'plume', 'ripple', 'fadeStains', 'glints', 'embers', 'tick', 'clear']) fx[m] = rec('fx.' + m);
  fx.stain = rec('fx.stain', () => sprite());
  fx.shadow = rec('fx.shadow', () => sprite());
  // A ribbon handle logs each draw as ['ribbon.draw', [n, band], t] and its destroy as ['ribbon.destroy', [n], t].
  let ribbons = 0;
  fx.ribbon = rec('fx.ribbon', () => { const n = ribbons++; return { draw: (band) => log.push(['ribbon.draw', [n, band], clock.t]), destroy: () => log.push(['ribbon.destroy', [n], clock.t]) }; });
  const ctx = {
    fx, at: { x: 500, y: 400 }, R: 150, weight: 4, energy: 'none', grid: 100, texture: { width: 100, height: 100 },
    look: rec('look'), kick: rec('kick'), flinch: rec('flinch'), blast: rec('blast'), react: rec('react'), flyover: rec('flyover'), unhide: rec('unhide'),
    lightsFor: (fn) => { const out = lights.map((s, i) => fn(i, s)); log.push(['lightsFor', [out], clock.t]); },
    water: { x: 800, y: 150 }, wall: { x: 30, y: 400 }, edges: [{ x: -60, y: 100 }, { x: 1060, y: 90 }, { x: 1040, y: 840 }, { x: 120, y: 860 }],
    blood: BLOOD, random: seeded(7), ...over,
  };
  return { ctx, log, clock };
}

// Steps a timeline at 1/30 s to its end, firing each event once when it is due, then ticking.
function play(tl, clock) {
  const due = tl.events.map((e) => [...e]);
  let t = 0;
  const fire = () => { while (due.length && due[0][0] <= t + 1e-9) due.shift()[1](); };
  fire(); tl.tick(0, 0);
  while (t < tl.dur) {
    const dt = Math.min(1 / 30, tl.dur - t); t = Math.min(tl.dur, t + dt); clock.t = t;
    fire(); tl.tick(t, dt);
  }
}
const sorted = (events) => events.every((e, i) => i === 0 || events[i - 1][0] <= e[0]);

test('every mode runs', () => {
  for (const mode of Object.keys(MOVES)) {
    for (const energy of ['none', 'fire', 'electricity', 'radiant', 'force', 'sonic', 'psychic', 'void']) {
      const { ctx, log, clock } = rig({ energy });
      const tl = arrivalTimeline(mode, ctx);
      assert.ok(tl.dur > 0 && Number.isFinite(tl.reveal), mode);
      assert.ok(sorted(tl.events), `${mode} events sorted`);
      assert.doesNotThrow(() => play(tl, clock), mode);
      const looks = log.filter((e) => e[0] === 'look');
      assert.ok(looks.length > 10, mode);
      const last = looks.at(-1)[1][0];
      assert.equal(last.alpha, 1, `${mode}/${energy} ends shown`);
      assert.equal(last.dx, 0, mode); assert.equal(last.dy, 0, mode); assert.equal(last.scale, 1, mode);
      assert.ok(log.some((e) => e[0] === 'lightsFor'), mode);
      for (const [n, [list]] of log.filter((e) => e[0] === 'lightsFor')) for (const l of list) assert.ok(Number.isFinite(l.mul) && l.mul >= 0, `${mode} light mul`);
    }
  }
});

test('every kind runs', () => {
  for (const kind of KILL_KINDS) {
    for (const weight of [3, 4.75, 5.75]) {
      const { ctx, log, clock } = rig({ weight });
      const tl = defeatTimeline(kind, ctx);
      assert.ok(tl.dur > 0, kind);
      assert.ok(sorted(tl.events), `${kind} events sorted`);
      assert.doesNotThrow(() => play(tl, clock), kind);
      const looks = log.filter((e) => e[0] === 'look');
      assert.ok(looks.length > 10, kind);
      // The body keeps its death: burned, frozen, rotted, melted or lit away to nothing; the rest left lying as they fell.
      const last = looks.at(-1)[1][0];
      if (FADES.includes(kind)) assert.equal(last.alpha, 0, `${kind} fades away`);
      else assert.ok(last.alpha > 0, `${kind} leaves a body`);
      assert.deepEqual(tl.hold, last, `${kind}/${weight} hold is the final look`);
    }
  }
});

test('defeats keep the death pose', () => {
  const end = (kind, weight = 3) => { const { ctx, log, clock } = rig({ weight }); play(defeatTimeline(kind, ctx), clock); return log.filter((e) => e[0] === 'look').at(-1)[1][0]; };
  assert.ok(end('force').dx > 0, 'thrown back and left there');
  assert.ok(end('bludgeoning').rotation > 0, 'slumped');
  assert.ok(end('psychic').bright < 1, 'darkened');
  assert.ok(end('fire', 4.75).rotation > 0, 'heavy topples');
});

test('a defeat ticks on after its stains are gone', () => {
  for (const kind of ['slashing', 'piercing', 'acid', 'force']) {
    const made = [];
    const { ctx, clock } = rig();
    ctx.fx.stain = (...a) => { const s = sprite(); made.push(s); return s; };
    const tl = defeatTimeline(kind, ctx), due = tl.events.map((e) => [...e]);
    let t = 0;
    while (t < tl.dur) {
      t = Math.min(tl.dur, t + 1 / 30); clock.t = t;
      while (due.length && due[0][0] <= t) due.shift()[1]();
      // A fadeStains or clear halfway through destroys them under the timeline, as PIXI does: no position, no scale.
      if (t > 1.5) made.forEach(kill);
      assert.doesNotThrow(() => tl.tick(t, 1 / 30), kind);
    }
  }
});

test('an arrival ticks on after its stains and shadow are gone', () => {
  for (const mode of ['amorphous', 'incorporeal', 'swim', 'climb', 'burrow']) {
    const made = [];
    const { ctx, clock } = rig();
    const keep = () => { const s = sprite(); made.push(s); return s; };
    ctx.fx.stain = keep; ctx.fx.shadow = keep;
    const tl = arrivalTimeline(mode, ctx), due = tl.events.map((e) => [...e]);
    let t = 0;
    while (t < tl.dur) {
      t = Math.min(tl.dur, t + 1 / 30); clock.t = t;
      while (due.length && due[0][0] <= t) due.shift()[1]();
      if (t > 1.5) made.forEach(kill);
      assert.doesNotThrow(() => tl.tick(t, 1 / 30), mode);
    }
  }
});

// Unhidden at the reveal, but a walker as it steps out (it is seen walking), so `unhide` is the time to trust.
test('unhide at reveal, a walker as it steps out', () => {
  for (const mode of Object.keys(MOVES)) {
    const { ctx, log, clock } = rig();
    const tl = arrivalTimeline(mode, ctx);
    play(tl, clock);
    const un = log.filter((e) => e[0] === 'unhide');
    assert.equal(un.length, 1, mode);
    assert.ok(Math.abs(un[0][2] - tl.unhide) < 1 / 30 + 1e-9, `${mode} unhides at ${tl.unhide}, got ${un[0][2]}`);
    assert.ok(tl.events.some(([at]) => at === tl.unhide), mode);
    assert.ok(tl.unhide <= tl.reveal, mode);
  }
});

// Audit: a hidden boss is unhidden the moment any of it shows, never after (players saw it pop in partway), and not long
// before either (nothing drawn while it is already unhidden but still invisible).
test('every arrival is unhidden exactly when it first shows', () => {
  for (const mode of Object.keys(MOVES)) {
    const { ctx, log } = rig({ weight: 3 }), tl = arrivalTimeline(mode, ctx);
    let first = null;
    for (let t = 0; t <= tl.dur && first === null; t += 1 / 60) {
      log.length = 0; tl.tick(t, 1 / 60);
      const l = log.filter((e) => e[0] === 'look').at(-1)?.[1]?.[0];
      if ((l?.alpha ?? 0) > 0.01) first = t;
    }
    assert.ok(first !== null, `${mode} shows`);
    assert.ok(first >= tl.unhide - 1e-9, `${mode}: drawn at ${first.toFixed(2)} before its unhide at ${tl.unhide}`);
    assert.ok(first - tl.unhide < 0.25, `${mode}: unhidden at ${tl.unhide} but first drawn at ${first.toFixed(2)}`);
  }
});

test('fly sends a landing flyover and lands with the downdraft', () => {
  const { ctx, log, clock } = rig();
  const tl = arrivalTimeline('fly', ctx);
  play(tl, clock);
  const fly = log.filter((e) => e[0] === 'flyover');
  assert.equal(fly.length, 1);
  assert.equal(fly[0][2], 0);
  assert.equal(fly[0][1][0].pass, 'land');
  assert.equal(fly[0][1][0].squares, 3);
  assert.ok(tl.reveal > 3 && tl.reveal < 4, `reveal ${tl.reveal}`);
  assert.ok(log.some((e) => e[0] === 'fx.dustRing' && Math.abs(e[2] - tl.reveal) < 0.05), 'downdraft at touchdown');
  assert.ok(!log.some((e) => e[0] === 'fx.shadow'), 'the flyover draws the shadow');
});

// It really walks: unhidden as it steps out, offset a few body-lengths along its path at first, closing in step by step,
// on its own square when it stops; a footfall each step, dust for the small, rings for the big.
test('a walker walks in from off its square and stops on it', () => {
  const p = walkPlan(3), small = rig({ weight: 3 }), tl = arrivalTimeline('walk', small.ctx);
  assert.equal(tl.unhide, p.start);assert.equal(tl.reveal, p.arrive);assert.ok(tl.dur > p.arrive);
  assert.ok(tl.events.some(([t]) => t === p.start), 'the unhide as it steps out');
  const offAt = (t) => { small.log.length = 0; tl.tick(t, 0.016); const l = small.log.filter((e) => e[0] === 'look').at(-1)?.[1]?.[0]; return Math.hypot(l?.dx ?? 0, l?.dy ?? 0); };
  const start = offAt(p.start + 0.05), mid = offAt((p.start + p.arrive) / 2), end = offAt(p.arrive + 0.1);
  assert.ok(start > mid && mid > end, `${start} > ${mid} > ${end}`);assert.ok(start > 200, 'a few body-lengths off');assert.ok(end < 1, 'on its own square');
  const run = rig({ weight: 3 }); play(arrivalTimeline('walk', run.ctx), run.clock);
  assert.ok(run.log.filter((e) => e[0] === 'fx.puff').length >= p.steps * 3, 'dust at every footfall');
});

// The runtime hands it where to start from (walkFrom: on the map, clear of walls); it walks from there in a straight line.
test('a walker starts from ctx.walkFrom when given', () => {
  const p = walkPlan(5), run = rig({ weight: 5, walkFrom: { x: 900, y: 400 } }), tl = arrivalTimeline('walk', run.ctx);
  const lookAt = (t) => { run.log.length = 0; tl.tick(t, 0.016); return run.log.filter((e) => e[0] === 'look').at(-1)[1][0]; };
  const s = lookAt(p.start), m = lookAt((p.start + p.arrive) / 2);
  assert.ok(Math.abs(s.dx - 400) < 1 && Math.abs(s.dy) < 1, `starts at walkFrom: ${s.dx},${s.dy}`);
  assert.ok(m.dx > 0 && m.dx < 400 && Math.abs(m.dy) < 1, 'along the straight line to its square');
  const still = rig({ walkFrom: { x: 500, y: 400 } }), t2 = arrivalTimeline('walk', still.ctx);
  assert.doesNotThrow(() => play(t2, still.clock), 'walkFrom on its own square: it steps out where it stands');
});

// Live run 3: a small walker's footfall dust (alpha 0.32, tan) barely showed on a painted floor. Darker, bigger, stronger
// puffs, and a faint footprint each step (a stain, faded with the rest when the arrival ends).
test('a small walker\'s footfalls show: stronger dust and a faint footprint each step', () => {
  const p = walkPlan(2), run = rig({ weight: 2, R: 50 }); play(arrivalTimeline('walk', run.ctx), run.clock);
  const puffs = run.log.filter((e) => e[0] === 'fx.puff' && e[2] < p.arrive).map((e) => e[1][0]);
  assert.ok(puffs.length >= p.steps * 3);
  for (const q of puffs) { assert.equal(q.alpha, 0.55); assert.equal(q.size, 50 * 0.4); assert.equal(q.tint, 0x8a7a60); }
  const prints = run.log.filter((e) => e[0] === 'fx.stain' && e[2] < p.arrive);
  assert.equal(prints.length, p.steps, 'a footprint each step');
  for (const [, [, , size, alpha]] of prints) { assert.equal(size, 50 * 0.3); assert.equal(alpha, 0.25); }
});

// Live run 3: from brightness 0.35 its first square was a dim smudge. It ramps up from 0.6.
test('a walker steps out of the dark at brightness 0.6, full on its square', () => {
  const p = walkPlan(2), run = rig({ weight: 2 }), tl = arrivalTimeline('walk', run.ctx);
  const bright = (t) => { run.log.length = 0; tl.tick(t, 0); return run.log.filter((e) => e[0] === 'look').at(-1)[1][0].bright; };
  assert.equal(bright(p.start), 0.6);assert.equal(bright(p.arrive), 1);
});

// Live run 3: the surfacing frame washed the kraken to white (plume 0.45 white, brightness 1.25, the ripple ring). The
// boost is capped near 1.08 and the plume is a thin blue-grey spray; the ripple stays.
test('a surfacer breaks the water without washing out white', () => {
  const run = rig(), tl = arrivalTimeline('swim', run.ctx); play(tl, run.clock);
  const brightest = Math.max(...run.log.filter((e) => e[0] === 'look').map((e) => e[1][0].bright));
  assert.ok(brightest <= 1.08 + 1e-9, `brightness ${brightest}`);
  const plume = run.log.filter((e) => e[0] === 'fx.plume' && Math.abs(e[2] - 3.0) < 0.05).map((e) => e[1][3]);
  assert.equal(plume.length, 1);assert.equal(plume[0].alpha, 0.3);assert.equal(plume[0].tint, 0xcfe0ec);
  assert.ok(run.log.some((e) => e[0] === 'fx.ripple' && Math.abs(e[2] - 3.0) < 0.05 && e[1][3] === run.ctx.R * 2.4), 'the ripple stays');
});

// Live run 3: the Drops shadow barely showed on a dark, hushed map (peak alpha 0.78, blur 18 at the start). It is darker,
// larger at the start and sharper, peaking at 0.9. (It stays on the boss ground layer under the token: a black shadow is
// black under any lighting; the darkness only takes contrast from the floor around it, which no layer gives back.)
test('the Drops shadow reads: darker, larger at first, sharper, peak alpha 0.9', () => {
  const placed = [], sh = { ...{ alpha: 0, rotation: 0, texture: { width: 100, height: 100 }, position: { set() {} } }, blur: { blur: 0 } };
  sh.scale = { set: (s) => placed.push({ size: s * 100, blur: sh.blur.blur }) };
  const run = rig({ R: 50 }); run.ctx.fx.shadow = () => sh;
  const tl = arrivalTimeline('climb', run.ctx), alphas = [];
  for (let t = 0; t <= 3.2; t += 1 / 30) { tl.tick(t, 1 / 30); alphas.push(sh.alpha); }
  const peak = Math.max(...alphas);
  assert.ok(Math.abs(peak - 0.9) < 0.01, `peak ${peak}`);
  assert.ok(alphas[Math.round(0.5 * 30)] >= 0.45, `already dark as it starts prowling: ${alphas[15]}`);
  assert.ok(placed[0].size >= 100 * 2.3 - 1e-6, `large at first: ${placed[0].size}`);
  assert.ok(placed[0].blur <= 10, `less blurred: ${placed[0].blur}`);
  assert.equal(alphas.at(-1), 0, 'gone once it has landed');
});

// Roi chose the Ribbons look (tools/fx-gallery/boss-swarm-mock.html): four ragged dark ribbons from about five squares
// out, in view, coil round the boss and fade as it forms. The puff streams from the scene corners are gone.
test('the swarm is four ribbons drawn every frame until they fade, with no corner puffs', () => {
  const run = rig({ R: 50 }), tl = arrivalTimeline('swarm', run.ctx);
  assert.equal(tl.unhide, 2.9); assert.equal(tl.reveal, 3.1); assert.equal(tl.dur, 5.6);
  play(tl, run.clock);
  const made = run.log.filter((e) => e[0] === 'fx.ribbon');
  assert.equal(made.length, 4); assert.ok(made.every((e) => e[2] === 0), 'made on the first frame');
  assert.equal(run.log.filter((e) => e[0] === 'fx.puff').length, 0, 'no puff streams');
  const draws = run.log.filter((e) => e[0] === 'ribbon.draw'), shown = draws.filter((e) => e[1][1].alpha > 0 && e[1][1].left.length >= 2);
  const frames = [...new Set(run.log.filter((e) => e[0] === 'look').map((e) => e[2]))];
  // The last starts at 0.79 s and is a band of points by 1.2 s.
  for (const t of frames.filter((t) => t > 1.2 && t < 3.45)) {
    const now = shown.filter((e) => e[2] === t);
    assert.equal(new Set(now.map((e) => e[1][0])).size, 4, `all four drawn at ${t.toFixed(2)}`);
    for (const e of now) { const b = e[1][1]; assert.equal(b.left.length, b.right.length); assert.ok(Array.isArray(b.streaks)); }
  }
  assert.equal(shown.filter((e) => e[2] > 3.5).length, 0, 'gone once the boss has formed');
  assert.ok(run.log.filter((e) => e[0] === 'ribbon.destroy').length === 4, 'let go once faded');
  // Light 0 at (100,100) lies 500 px off at -2.5 rad, where the first ribbon starts: it dips as the ribbon passes.
  const l0 = run.log.filter((e) => e[0] === 'lightsFor' && e[2] > 0.2 && e[2] < 1.2).map((e) => e[1][0][0].mul);
  assert.ok(Math.min(...l0) < 0.9, `the lights dip as a ribbon passes: ${Math.min(...l0)}`);
});

// A ghost seeps out of its wall (ctx.wall), the lights failing outward from it; with no wall near, it drifts in from about
// four squares off, and the lights fail around the token instead.
test('a ghost comes out of its wall; with none it drifts in and the lights fail around it', () => {
  const lightsAt = (run, t) => run.log.filter((e) => e[0] === 'lightsFor' && Math.abs(e[2] - t) < 0.02).at(-1)[1][0].map((l) => l.mul);
  const walled = rig({ wall: { x: 100, y: 100 } }); play(arrivalTimeline('incorporeal', walled.ctx), walled.clock);
  const a = lightsAt(walled, 0.9); assert.ok(a[0] < a[1], 'the light by the wall fails first');
  const look0 = (run) => run.log.filter((e) => e[0] === 'look' && e[2] >= 1.05).at(0)[1][0];
  const w = look0(walled); assert.ok(Math.hypot(w.dx + 400, w.dy + 300) < 40, `from the wall: ${w.dx},${w.dy}`);
  const open = rig({ wall: null }); play(arrivalTimeline('incorporeal', open.ctx), open.clock);
  const o = look0(open), d = Math.hypot(o.dx, o.dy);
  assert.ok(d > 300 && d < 450, `drifts in from about four squares: ${d}`);
  // Lights: [0] at (100,100) 500 px off, [2] at (520,480) 85 px off the token (500,400): the near one fails first.
  const b = lightsAt(open, 0.6); assert.ok(b[2] < b[0], `around the token: ${b}`);
});

// Live run 3: as the lights came back after the blink they glowed x1.35, washing the boss's art pale. A gentle 1.15 that
// is gone within a second.
test('after a blink the lights come back gently: peak 1.15, plain a second later', () => {
  for (const energy of ['none', 'radiant']) {
    const run = rig({ energy }); play(arrivalTimeline('teleport', run.ctx), run.clock);
    const after = run.log.filter((e) => e[0] === 'lightsFor' && e[2] >= 1.6).map((e) => [e[2], Math.max(...e[1][0].map((l) => l.mul))]);
    const peak = Math.max(...after.map((a) => a[1]));
    assert.ok(peak <= 1.15 + 1e-9 && peak > 1.1, `${energy} peak ${peak}`);
    for (const [t, m] of after) if (t >= 2.62) assert.equal(m, 1, `${energy} plain at ${t}`);
  }
});

// The ooze's pool asks the kit for its hard-edged pool and a thin glossy rim (additive) of the same size, under the
// creature and fading as before.
test('the ooze pool has a defined edge and a glossy rim', () => {
  const made = [], run = rig();
  run.ctx.fx.stain = (...a) => { const s = { ...sprite(), args: a }; made.push(s); return s; };
  const tl = arrivalTimeline('amorphous', run.ctx); play(tl, run.clock);
  const pool = made.find((s) => s.args[5] === 'pool'), rim = made.find((s) => s.args[5] === 'rim');
  assert.ok(pool && rim, 'a pool and a rim');
  assert.equal(pool.args[4], 0x0b0907);assert.equal(rim.blendMode, 1, 'the rim is additive gloss');
  assert.equal(rim.width, pool.width, 'the rim rings the pool');
  assert.ok(rim.alpha > 0 && rim.alpha <= 0.35, `a thin gloss: ${rim.alpha}`);
});

test('heavy walk kicks per footfall', () => {
  const heavy = rig({ weight: 4 }); play(arrivalTimeline('walk', heavy.ctx), heavy.clock);
  assert.ok(heavy.log.filter((e) => e[0] === 'kick').length >= 4, 'three steps and the arrival');
  const light = rig({ weight: 2 }); play(arrivalTimeline('walk', light.ctx), light.clock);
  assert.equal(light.log.filter((e) => e[0] === 'kick').length, 0);
});

test('energy kinds blast', () => {
  for (const kind of KILL_KINDS) {
    const { ctx, log, clock } = rig();
    play(defeatTimeline(kind, ctx), clock);
    const b = log.filter((e) => e[0] === 'blast');
    if (PHYSICAL.includes(kind)) { assert.equal(b.length, 0, kind); continue; }
    assert.equal(b.length, 1, kind);
    assert.deepEqual(b[0][1], [kind, ctx.R * 1.5]);
    assert.equal(b[0][2], 0);
  }
});

test('heavy collapses', () => {
  const hit = (weight) => { const { ctx, log, clock } = rig({ weight }); play(defeatTimeline('fire', ctx), clock); return log.filter((e) => e[0] === 'kick' && e[1][0] >= 7 && Math.abs(e[2] - 1.25) < 0.05); };
  assert.equal(hit(4.75).length, 1);
  assert.equal(hit(3).length, 0);
});

test('blood only for cuts and thrusts', () => {
  for (const kind of ['slashing', 'piercing']) {
    const { ctx, log, clock } = rig(); play(defeatTimeline(kind, ctx), clock);
    assert.ok(log.some((e) => e[0] === 'fx.stain' && e[1][4] === BLOOD), kind);
  }
  const { ctx, log, clock } = rig(); play(defeatTimeline('bludgeoning', ctx), clock);
  assert.ok(!log.some((e) => e[0] === 'fx.stain' && e[1][4] === BLOOD));
});

test('glints stay capped', () => {
  const calls = [];
  for (const kind of KILL_KINDS) { const { ctx, log, clock } = rig(); play(defeatTimeline(kind, ctx), clock); calls.push(...log.filter((e) => e[0] === 'fx.glints')); }
  for (const mode of Object.keys(MOVES)) { const { ctx, log, clock } = rig({ energy: 'radiant' }); play(arrivalTimeline(mode, ctx), clock); calls.push(...log.filter((e) => e[0] === 'fx.glints')); }
  assert.ok(calls.length > 0);
  for (const c of calls) assert.ok(c[1][0].length <= 30, `glints ${c[1][0].length}`);
});

test('fire embers end at zero', () => {
  const { ctx, log, clock } = rig(); play(defeatTimeline('fire', ctx), clock);
  const e = log.filter((x) => x[0] === 'fx.embers');
  assert.ok(e.some((x) => x[1][0] > 0.5));
  assert.equal(e.at(-1)[1][0], 0);
});

test('electricity lights pop out with sparks', () => {
  const { ctx, log, clock } = rig(); play(defeatTimeline('electricity', ctx), clock);
  const mid = log.filter((e) => e[0] === 'lightsFor' && e[2] > 2.6 - 0.04 && e[2] < 2.6).at(-1);
  assert.ok(mid[1][0].every((l) => l.out), 'all four out by 2.6 s');
  assert.ok(log.filter((e) => e[0] === 'fx.glints').length >= 4, 'a spark burst per light');
});

// The live test saw a bright white cloud at the boss's spot. Not ours: every puff and plume the timelines make, in every
// mode, energy and kind, carries its own tint and stays on the lit smoke layer (the kit's additive glow layer is never
// asked for); the cloud was the room's breath vapor over the hidden boss (see boss-presence.test.mjs, owns()).
test('no untinted or additive puff in any boss moment', () => {
  const check = (log, what) => {
    for (const [name, args] of log) {
      if (name === 'fx.puff') { assert.equal(typeof args[0].tint, 'number', `${what} puff tint`); assert.notEqual(args[0].layer, 'glow', `${what} puff layer`); }
      if (name === 'fx.plume') assert.equal(typeof args[3]?.tint, 'number', `${what} plume tint`);
    }
  };
  for (const mode of Object.keys(MOVES)) for (const energy of ['none', 'fire', 'cold', 'electricity', 'void', 'acid', 'poison', 'radiant', 'force', 'sonic', 'psychic']) {
    const { ctx, log, clock } = rig({ energy }); play(arrivalTimeline(mode, ctx), clock); check(log, `${mode}/${energy}`);
  }
  for (const kind of KILL_KINDS) for (const weight of [3, 5.75]) { const { ctx, log, clock } = rig({ weight }); play(defeatTimeline(kind, ctx), clock); check(log, kind); }
});
