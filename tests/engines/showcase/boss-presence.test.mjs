import test from 'node:test';
import assert from 'node:assert/strict';
import { createBossPresence } from '../../../scripts/engines/showcase/boss-presence.mjs';

// A PIXI with just the colour matrix filter the runtime drives.
class ColorMatrixFilter {
  constructor() { this.matrix = new Array(20).fill(0); this.reset(); this.calls = []; }
  reset() { this.matrix = [1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0]; }
  saturate(v, multiply) { this.calls.push(['saturate', v, multiply]); }
  brightness(v, multiply) { this.calls.push(['brightness', v, multiply]); }
  destroy() { this.destroyed = true; }
}
const PIXI = { ColorMatrixFilter };
const sprite = () => ({ alpha: 1, width: 1, height: 1, rotation: 0, texture: { width: 100, height: 100 }, blur: { blur: 0 }, position: { set() {} }, scale: { set() {} } });
const point = (x, y) => ({ x, y, set(a, b = a) { this.x = a; this.y = b; } });
const mesh = () => ({ filters: ['a'], tint: 0x88ffff, alpha: 0.8, scale: point(1.2, 1.2), position: point(300, 200), rotation: 0.3, destroyed: false });

// A host whose every call is logged; fx is a stub kit whose stains and shadows are plain sprites.
function rig(over = {}) {
  const log = [], rec = (name, ret) => (...args) => { log.push([name, ...args]); return typeof ret === 'function' ? ret(...args) : ret; };
  const fx = {};
  for (const m of ['puff', 'dustRing', 'plume', 'ripple', 'fadeStains', 'glints', 'embers', 'tick', 'clear', 'dropShadows', 'dropRibbons']) fx[m] = rec('fx.' + m);
  fx.stain = rec('fx.stain', () => sprite()); fx.shadow = rec('fx.shadow', () => sprite());
  const meshes = { boss: mesh(), other: mesh() };
  const host = {
    PIXI, fx, lights: { apply: rec('lights.apply'), restore: rec('lights.restore') },
    meshOf: (id) => meshes[id] ?? null,
    tokenInfo: (id) => (meshes[id] ? { x: 500, y: 400, R: 150, weight: 4, blood: 0x7a0a0a, texture: { width: 100, height: 100 } } : null),
    sameScene: (id) => id === 'scene', quality: () => 2, grid: () => 100,
    blast: rec('blast'), react: rec('react'), flyover: rec('flyover'), kick: rec('kick'), flinchNear: rec('flinchNear'), unhide: rec('unhide'),
    mapPoints: () => ({ water: { x: 800, y: 150 }, wall: { x: 30, y: 400 }, edges: [], reach: 2000 }),
    ...over,
  };
  return { host, log, meshes, fx };
}
let n = 0;
const arrival = (o = {}) => ({ kind: 'arrival', id: 'a' + (n++), sceneId: 'scene', tokenId: 'boss', mode: 'amorphous', energy: 'none', weight: 4, ...o });
const defeat = (o = {}) => ({ kind: 'defeat', id: 'd' + (n++), sceneId: 'scene', tokenId: 'boss', killKind: 'fire', weight: 4, ...o });
const run = (bp, seconds, step = 1 / 30) => { for (let t = 0; t < seconds; t += step) bp.tick(step); };
const original = (m) => {
  assert.deepEqual(m.filters, ['a']); assert.equal(m.tint, 0x88ffff); assert.equal(m.alpha, 0.8);
  assert.equal(m.scale.x, 1.2); assert.equal(m.scale.y, 1.2); assert.equal(m.position.x, 300); assert.equal(m.position.y, 200); assert.equal(m.rotation, 0.3);
};

test('ignores another scene', () => {
  const { host, meshes } = rig(), bp = createBossPresence(host);
  bp.play(arrival({ sceneId: 'elsewhere' }));
  assert.equal(bp.playing(), false); assert.deepEqual(meshes.boss.filters, ['a']);
});

// The walker's start (main's walkFrom: on the map, clear of walls) reaches the timeline, and the timing reads it too.
test('a walker starts from the map point walkFrom', () => {
  const { host, meshes } = rig({ mapPoints: () => ({ walkFrom: { x: 900, y: 400 }, edges: [] }) }), bp = createBossPresence(host);
  bp.play(arrival({ mode: 'walk' }));
  assert.equal(meshes.boss.position.x, 700, 'drawn 400 px to the right of its square');
  assert.equal(meshes.boss.position.y, 200);
  assert.ok(Number.isFinite(bp.revealAt(arrival({ mode: 'walk' }))) && Number.isFinite(bp.doneAt(arrival({ mode: 'walk' }))));
});

// Live run 3: the boss's breath vapor drew over its title card. A card holds the boss as owned (no per-token touches)
// until it ends, whether or not a moment plays on it; each hold is let go on its own.
test('hold keeps a token owned until it is let go', () => {
  const { host } = rig(), bp = createBossPresence(host);
  assert.equal(bp.owns('boss'), false);
  const a = bp.hold('boss'), b = bp.hold('boss');
  assert.equal(bp.owns('boss'), true);
  a(); a(); assert.equal(bp.owns('boss'), true, 'another hold still on it');
  b(); assert.equal(bp.owns('boss'), false);
  bp.play(arrival({ mode: 'teleport' })); const c = bp.hold('boss'); run(bp, 12);
  assert.equal(bp.playing(), false); assert.equal(bp.owns('boss'), true, 'the arrival over, the card still on');
  c(); assert.equal(bp.owns('boss'), false);
  const d = bp.hold('boss'); bp.clear(); assert.equal(bp.owns('boss'), false, 'clear lets every hold go'); d();
});

test('ignores an unknown token', () => {
  const { host } = rig(), bp = createBossPresence(host);
  bp.play(arrival({ tokenId: 'nobody' }));
  assert.equal(bp.playing(), false);
});

test('restores the mesh', () => {
  const { host, log, meshes } = rig(), bp = createBossPresence(host);
  bp.play(arrival());
  assert.equal(bp.playing(), true);
  assert.equal(meshes.boss.filters.length, 2); assert.equal(meshes.boss.filters[0], 'a'); assert.ok(meshes.boss.filters[1] instanceof ColorMatrixFilter);
  run(bp, 12);
  assert.equal(bp.playing(), false);
  original(meshes.boss);
  assert.ok(log.some((e) => e[0] === 'lights.restore'));
  assert.deepEqual(log.filter((e) => e[0] === 'fx.fadeStains').map((e) => e[1]), [4]);
  assert.ok(log.some((e) => e[0] === 'unhide' && e[1] === 'boss'), 'the boss is unhidden at the reveal');
});

test('the last frame lands exactly on the end', () => {
  const { host, log, meshes } = rig(), bp = createBossPresence(host);
  bp.play(defeat({ killKind: 'fire' }));
  // A huge step still fires every event once and ends the run on its final look.
  bp.tick(100);
  assert.equal(bp.playing(), false);
  assert.equal(meshes.boss.alpha, 0);
  assert.equal(log.filter((e) => e[0] === 'blast').length, 1);
  assert.equal(log.filter((e) => e[0] === 'react').length, 1);
  bp.tick(1);
  assert.equal(log.filter((e) => e[0] === 'fx.fadeStains').length, 1);
});

test('stop mid-run restores', () => {
  const { host, log, meshes } = rig(), bp = createBossPresence(host);
  bp.play(arrival());
  run(bp, 1);
  assert.notEqual(meshes.boss.alpha, 0.8);
  bp.stop();
  assert.equal(bp.playing(), false);
  original(meshes.boss);
  assert.ok(log.some((e) => e[0] === 'lights.restore'));
  assert.ok(log.some((e) => e[0] === 'fx.fadeStains' && e[1] === 4));
});

test('clear restores lights', () => {
  const { host, log, meshes } = rig(), bp = createBossPresence(host);
  bp.play(arrival()); run(bp, 1);
  bp.clear();
  assert.ok(log.some((e) => e[0] === 'lights.restore'));
  assert.ok(log.some((e) => e[0] === 'fx.clear'));
  original(meshes.boss);
});

test('quality zero draws nothing', () => {
  const { host, log, meshes } = rig({ quality: () => 0 }), bp = createBossPresence(host);
  bp.play(arrival()); run(bp, 1);
  assert.equal(bp.playing(), false); assert.deepEqual(meshes.boss.filters, ['a']);
  assert.equal(log.filter((e) => e[0].startsWith('fx.') && e[0] !== 'fx.tick').length, 0);
});

test('same id once', () => {
  const { host, log } = rig(), bp = createBossPresence(host), call = arrival();
  bp.play(call); run(bp, 12);
  bp.play(call);
  assert.equal(bp.playing(), false);
  assert.equal(log.filter((e) => e[0] === 'unhide').length, 1);
});

test('the look drives our filter the way the mock did', () => {
  const { host, meshes } = rig(), bp = createBossPresence(host);
  bp.play(defeat({ killKind: 'cold' })); run(bp, 1);
  const f = meshes.boss.filters[1];
  assert.deepEqual(f.calls.slice(-2).map((c) => [c[0], c[2]]), [['saturate', true], ['brightness', true]]);
  // Cold tints toward ice blue: the offset column carries some of the tint.
  assert.ok(f.matrix[4] > 0 && f.matrix[14] > f.matrix[4] * 0.9);
});

test('defeat holds the pose', () => {
  const { host, log, meshes } = rig(), bp = createBossPresence(host);
  bp.play(defeat({ killKind: 'fire' })); run(bp, 8);
  assert.equal(bp.playing(), false);
  assert.equal(meshes.boss.alpha, 0, 'burned away');
  assert.equal(meshes.boss.filters.length, 2); assert.ok(meshes.boss.filters[1] instanceof ColorMatrixFilter);
  assert.ok(log.some((e) => e[0] === 'lights.restore'));
  assert.deepEqual(log.filter((e) => e[0] === 'fx.fadeStains').map((e) => e[1]), [8]);
  bp.release('boss');
  original(meshes.boss);
  bp.release('boss');
  original(meshes.boss);
});

test('stop on a running defeat restores fully', () => {
  const { host, meshes } = rig(), bp = createBossPresence(host);
  bp.play(defeat({ killKind: 'force' })); run(bp, 1);
  bp.stop();
  original(meshes.boss);
});

test('clear releases held tokens', () => {
  const { host, log, meshes } = rig(), bp = createBossPresence(host);
  bp.play(defeat()); run(bp, 8);
  bp.clear();
  original(meshes.boss);
  assert.ok(log.some((e) => e[0] === 'fx.clear'));
});

test('play releases a held token first', () => {
  const { host, meshes } = rig(), bp = createBossPresence(host);
  bp.play(defeat({ tokenId: 'other' })); run(bp, 8);
  bp.play(defeat()); run(bp, 8);
  assert.equal(meshes.other.alpha, 0, 'a held defeat on another token stays held');
  bp.play(arrival()); run(bp, 12);
  original(meshes.boss);
  assert.equal(meshes.other.alpha, 0);
  assert.equal(meshes.other.filters.length, 2);
});

test('a new play stops the current run first and never overlaps fx', () => {
  const { host, log, meshes } = rig(), bp = createBossPresence(host);
  bp.play(arrival()); run(bp, 1);
  bp.play(arrival({ tokenId: 'other' }));
  original(meshes.boss);
  assert.equal(meshes.other.filters.length, 2);
  const i = log.findIndex((e) => e[0] === 'fx.fadeStains'), j = log.findLastIndex((e) => e[0] === 'fx.clear');
  assert.ok(i >= 0 && j > i, 'the old run ends, then the kit is cleared before the new run draws');
});

test('mesh gone mid-run ends quietly', () => {
  const { host, log, meshes } = rig(), bp = createBossPresence(host);
  bp.play(arrival()); run(bp, 1);
  meshes.boss.destroyed = true;
  assert.doesNotThrow(() => bp.tick(1 / 30));
  assert.equal(bp.playing(), false);
  assert.ok(log.some((e) => e[0] === 'lights.restore'));
  assert.ok(log.some((e) => e[0] === 'fx.clear'));
  assert.doesNotThrow(() => bp.release('boss'));
});

test('the ctx hands calls to the host unchanged', () => {
  const { host, log } = rig(), bp = createBossPresence(host);
  bp.play(arrival({ mode: 'fly' })); run(bp, 1);
  const fly = log.find((e) => e[0] === 'flyover');
  assert.ok(fly && fly[1].pass === 'land' && !('angle' in fly[1]), 'the ask is passed through, never given an angle');
  bp.stop();
  bp.play(defeat({ killKind: 'fire' })); run(bp, 0.5);
  const b = log.find((e) => e[0] === 'blast');
  assert.deepEqual(b[1], { x: 500, y: 400, radius: 225, kind: 'fire' });
  assert.ok(log.some((e) => e[0] === 'react' && e[1] === 'burn' && e[2] === 'boss' && e[3] === 4));
  assert.ok(log.some((e) => e[0] === 'kick'));
});

// What Foundry's refresh does to a mesh: writes its own base values over ours.
const foundryRefresh = (m, { alpha = 0.8, x = 300, y = 200, s = 1.2 } = {}) => { m.alpha = alpha; m.position.set(x, y); m.scale.set(s, s); m.rotation = 0.3; };

test('refresh keeps the held pose', () => {
  const { host, meshes } = rig(), bp = createBossPresence(host);
  bp.play(defeat({ killKind: 'bludgeoning' })); run(bp, 8);
  const pose = { alpha: meshes.boss.alpha, rotation: meshes.boss.rotation, sx: meshes.boss.scale.x };
  bp.release('boss');
  bp.play(defeat({ killKind: 'fire' })); run(bp, 8);
  foundryRefresh(meshes.boss, { alpha: 1 });
  bp.refreshed('boss');
  assert.equal(meshes.boss.alpha, 0, 'burned away again');
  assert.equal(meshes.boss.scale.x, 1.2); assert.equal(meshes.boss.filters.length, 2);
  bp.release('boss');
  bp.play(defeat({ killKind: 'bludgeoning' })); run(bp, 8);
  foundryRefresh(meshes.boss);
  bp.refreshed('boss');
  assert.equal(meshes.boss.rotation, pose.rotation, 'the slump comes back'); assert.equal(meshes.boss.scale.x, pose.sx); assert.equal(meshes.boss.alpha, pose.alpha);
});

test('unhide during arrival survives restore', () => {
  const { host, meshes } = rig(), bp = createBossPresence(host);
  bp.play(arrival()); run(bp, 4);
  foundryRefresh(meshes.boss, { alpha: 1 });
  bp.refreshed('boss');
  assert.equal(bp.playing(), true);
  run(bp, 10);
  assert.equal(bp.playing(), false);
  assert.equal(meshes.boss.alpha, 1, 'the unhidden alpha, not the hidden one from play time');
  assert.deepEqual(meshes.boss.filters, ['a']);
});

test('move while held is kept on release', () => {
  const { host, meshes } = rig(), bp = createBossPresence(host);
  bp.play(defeat({ killKind: 'force' })); run(bp, 8);
  foundryRefresh(meshes.boss, { x: 700, y: 650 });
  bp.refreshed('boss');
  assert.notEqual(meshes.boss.position.x, 700, 'the thrown-back pose rides on the new spot');
  bp.release('boss');
  assert.equal(meshes.boss.position.x, 700); assert.equal(meshes.boss.position.y, 650);
  assert.deepEqual(meshes.boss.filters, ['a']);
});

test('partial refresh keeps the other bases', () => {
  const { host, meshes } = rig(), bp = createBossPresence(host);
  // Burrow grows the boss from small, so mid-run its scale and alpha are both ours, not its own.
  bp.play(arrival({ mode: 'burrow' })); run(bp, 3.2);
  const ours = { alpha: meshes.boss.alpha, sx: meshes.boss.scale.x };
  assert.ok(ours.alpha < 0.8 && ours.sx < 1.2, 'mid-run the look is on the mesh');
  // A refreshPosition alone: Foundry moves it and touches nothing else.
  meshes.boss.position.set(700, 650);
  bp.refreshed('boss');
  run(bp, 10);
  assert.equal(bp.playing(), false);
  assert.equal(meshes.boss.position.x, 700); assert.equal(meshes.boss.position.y, 650);
  assert.equal(meshes.boss.alpha, 0.8); assert.equal(meshes.boss.scale.x, 1.2); assert.equal(meshes.boss.scale.y, 1.2); assert.equal(meshes.boss.rotation, 0.3);
});

test('refreshed is a no-op for tokens we are not running or holding', () => {
  const { host, meshes } = rig(), bp = createBossPresence(host);
  meshes.boss.alpha = 0.5;
  assert.doesNotThrow(() => bp.refreshed('boss'));
  assert.equal(meshes.boss.alpha, 0.5); assert.deepEqual(meshes.boss.filters, ['a']);
});

// The boss's sounds are events of the run: each reaches host.sound with the boss's spot, timed by the same tick.
const heard = () => {
  const calls = [];
  let t = 0;
  const { host } = rig({ sound: (cue, at, opts, tokenId) => calls.push({ t, cue, at, opts, tokenId }) });
  const bp = createBossPresence(host);
  const go = (seconds, step = 1 / 30) => { for (let s = 0; s < seconds; s += step) { t += step; bp.tick(step); } };
  return { calls, bp, go };
};

test('cues reach the host', () => {
  const { calls, bp, go } = heard();
  bp.play(defeat({ killKind: 'slashing' }));
  go(8);
  const death = calls.filter((c) => c.cue === 'death');
  assert.equal(death.length, 1);
  assert.ok(death[0].t >= 0.4 - 1e-9, `death at ${death[0].t}`);
  assert.deepEqual(death[0].at, { x: 500, y: 400 });
  assert.equal(death[0].tokenId, 'boss');
  assert.deepEqual(death[0].opts, { volume: 0.9, rate: 1 });
  // The blow lands on the first frame.
  assert.ok(calls.some((c) => c.cue === 'slice' && c.t === 0));
});

test('stop drops future cues', () => {
  const { calls, bp, go } = heard();
  bp.play(defeat({ killKind: 'fire' }));
  go(0.2); bp.stop(); go(3);
  assert.equal(calls.filter((c) => c.cue === 'death').length, 0);
  assert.ok(calls.some((c) => c.cue === 'fire'), 'the blow itself was heard');
});

test('an arrival schedules its cues too', () => {
  const { calls, bp, go } = heard();
  bp.play(arrival({ mode: 'walk', weight: 4.75 }));
  go(8);
  assert.equal(calls.filter((c) => /^thud/.test(c.cue)).length, 4);
  assert.equal(calls.filter((c) => c.cue === 'roar').length, 1);
});

// The room's breath vapor (and any other per-token decoration) asks this: while a moment plays on a token, or holds its
// death pose, the creature is not where or how its token says, so nothing should breathe from that spot.
test('owns(tokenId): true while a moment plays or holds the token, false once it lets go', () => {
  const { host } = rig(), bp = createBossPresence(host);
  assert.equal(bp.owns('boss'), false);
  bp.play(arrival({ mode: 'swim' }));
  assert.equal(bp.owns('boss'), true); assert.equal(bp.owns('other'), false);
  run(bp, 12);
  assert.equal(bp.owns('boss'), false, 'an arrival lets go when it ends');
  bp.play(defeat());
  run(bp, 8);
  assert.equal(bp.owns('boss'), true, 'a held defeat still owns it');
  bp.release('boss');
  assert.equal(bp.owns('boss'), false);
});

// A fallen boss stays down across a redraw or reload (flags.animater.bossFallen): the shell puts the death pose straight
// back on its fresh mesh, with nothing drawn, heard or lit.
test('holdNow(tokenId, kind): the held pose at once, no fx, sound or lights; release() still restores', () => {
  const log = [], { host, meshes } = rig({ sound: (...a) => log.push(['sound', ...a]) }), bp = createBossPresence(host);
  assert.equal(bp.holdNow('boss', 'fire'), true);
  assert.equal(meshes.boss.alpha, 0, 'burned away');
  assert.equal(bp.playing(), false);
  assert.equal(bp.owns('boss'), true);
  assert.deepEqual(log, [], 'no sound');
  run(bp, 2);
  assert.equal(meshes.boss.alpha, 0, 'still down after ticking');
  bp.release('boss');
  original(meshes.boss);
  assert.equal(bp.owns('boss'), false);
});
test('holdNow draws and lights nothing', () => {
  const { host, log } = rig(), bp = createBossPresence(host);
  bp.holdNow('boss', 'acid');
  run(bp, 2);
  assert.deepEqual(log.filter((e) => e[0] !== 'fx.tick'), [], JSON.stringify(log.filter((e) => e[0] !== 'fx.tick')));
});
test('holdNow: a slumped kind keeps the token shown, turned; unknown token or a playing one is left alone', () => {
  const { host, meshes } = rig(), bp = createBossPresence(host);
  assert.equal(bp.holdNow('nobody', 'fire'), false);
  assert.equal(bp.holdNow('boss', 'slashing'), true);
  assert.equal(meshes.boss.alpha, 0.8);
  assert.ok(meshes.boss.rotation > 0.3, 'slumped');
  assert.equal(bp.holdNow('boss', 'slashing'), true, 'already held: kept');
  bp.release('boss'); original(meshes.boss);
  bp.play(arrival());
  assert.equal(bp.holdNow('boss', 'fire'), false, 'a moment playing on it wins');
});

// The GM's reveal of a hidden boss runs on a timer of its own (quality Off draws nothing, a run can end early), so the
// shell asks the runtime when the arrival's reveal falls without playing it.
test('revealAt(call): the arrival\'s reveal time, drawn or not, with nothing drawn, heard or lit', () => {
  const { host, log } = rig({ quality: () => 0 }), bp = createBossPresence(host);
  // The unhide: as soon as any of it shows (a dropper's body appears at 2.6, before it lands at 2.95).
  assert.equal(bp.revealAt(arrival({ mode: 'climb' })), 2.6);
  assert.equal(bp.revealAt(arrival({ mode: 'dormant' })), 0, 'a statue that was there all along');
  assert.equal(bp.revealAt(arrival({ mode: 'swim' })), 3.0);
  const fly = bp.revealAt(arrival({ mode: 'fly' }));
  assert.ok(fly > 1 && Number.isFinite(fly), String(fly));
  assert.equal(bp.revealAt(arrival({ tokenId: 'nobody' })), null);
  assert.equal(bp.revealAt(defeat()), null, 'a defeat reveals nothing');
  assert.deepEqual(log, [], JSON.stringify(log));
  assert.equal(bp.playing(), false);
});

// The showcase's title card waits for the whole arrival, so it never covers the boss coming in.
test('doneAt(call): when the whole arrival is over, after its reveal, with nothing drawn, heard or lit', () => {
  const { host, log } = rig(), bp = createBossPresence(host);
  assert.equal(bp.doneAt(arrival({ mode: 'swim' })), 6.8);
  for (const mode of ['walk', 'fly', 'burrow', 'climb', 'teleport', 'incorporeal']) {
    const done = bp.doneAt(arrival({ mode })), reveal = bp.revealAt(arrival({ mode }));
    assert.ok(Number.isFinite(done) && done >= reveal, `${mode}: ${done} vs ${reveal}`);
  }
  assert.equal(bp.doneAt(arrival({ tokenId: 'nobody' })), null);
  assert.equal(bp.doneAt(defeat()), null);
  assert.deepEqual(log, [], JSON.stringify(log));
  assert.equal(bp.playing(), false);
});

// A player on quality Off sees no boss moment, so no death pose either (a burned-away boss would just vanish for them).
test('holdNow at quality 0 does nothing', () => {
  const { host, log, meshes } = rig({ quality: () => 0 }), bp = createBossPresence(host);
  assert.equal(bp.holdNow('boss', 'fire'), false);
  original(meshes.boss);
  assert.equal(bp.owns('boss'), false);
  assert.deepEqual(log, []);
});

// stop() fades what was drawn but never took the swim/climb shadow away: it stayed on the ground after a Stop or delete.
test('a climb arrival stopped mid-run leaves no shadow; one that ends leaves none either', () => {
  const made = [], { host, log } = rig(), bp = createBossPresence(host);
  host.fx.shadow = () => { const s = { ...sprite(), destroyed: false }; made.push(s); return s; };
  host.fx.dropShadows = () => { log.push(['fx.dropShadows']); for (const s of made) s.destroyed = true; };
  bp.play(arrival({ mode: 'climb' })); run(bp, 1);
  assert.equal(made.length, 1);
  bp.stop();
  assert.ok(made.every((s) => s.destroyed), 'stopped: no shadow sprite remains');
  bp.play(arrival({ mode: 'swim' })); run(bp, 12);
  assert.equal(bp.playing(), false);
  assert.equal(made.length, 2);
  assert.ok(made.every((s) => s.destroyed), 'finished: no shadow sprite remains');
});

// The swarm's ribbons belong to their arrival as the shadows do: a Stop mid-run takes them away, and so does the end.
test('a swarm arrival stopped mid-run leaves no ribbon; one that ends leaves none either', () => {
  const made = [], { host, log } = rig(), bp = createBossPresence(host);
  host.fx.ribbon = () => { const h = { draws: 0, destroyed: false, draw() { h.draws++; }, destroy() { h.destroyed = true; } }; made.push(h); return h; };
  host.fx.dropRibbons = () => { log.push(['fx.dropRibbons']); for (const h of made) h.destroyed = true; };
  bp.play(arrival({ mode: 'swarm' })); run(bp, 1.5);
  assert.equal(made.length, 4); assert.ok(made.every((h) => h.draws > 0), 'drawn as it runs');
  bp.stop();
  assert.ok(made.every((h) => h.destroyed), 'stopped: no ribbon remains');
  assert.ok(log.some((e) => e[0] === 'fx.dropRibbons'));
  made.length = 0;
  bp.play(arrival({ mode: 'swarm' })); run(bp, 12);
  assert.equal(bp.playing(), false); assert.equal(made.length, 4);
  assert.ok(made.every((h) => h.destroyed), 'finished: no ribbon remains');
});
