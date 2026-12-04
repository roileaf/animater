import test from "node:test";
import assert from "node:assert/strict";
import {
  newCutscene, cameraAt, tokenAt, clipsAt, startsBetween, waitBetween, fadeAlpha, textLook, textPx, keyNear,
  setCamKey, setTokenKey, removeKey, addClip, removeClip, splitClip, contentEnd, fitLength, endState,
  packCutscene, unpackCutscene, clockAt, clipPlace, setClipPlace, MAX_MOVES,
} from "../../../scripts/engines/cutscene/cutscene-model.mjs";

const cam = (t, x, scale = 1, mode = "glide", glide = 0) => ({ id: "c" + t, t, x, y: 100, scale, mode, glide });

test("newCutscene has the stored shape and a 16-character id", () => {
  const cs = newCutscene("Intro");
  assert.match(cs.id, /^[A-Za-z0-9]{16}$/);
  assert.deepEqual({ ...cs, id: 0 }, { id: 0, name: "Intro", keepEnd: false, length: 10, cam: [], tokens: {}, clips: [], waits: [], sun: [] });
});

test("cameraAt: a cut key holds the earlier key until its own time", () => {
  const cs = newCutscene("a");
  cs.cam = [cam(0, 100, 1), cam(4, 500, 2, "cut")];
  assert.equal(cameraAt(cs, 3.99).x, 100);
  const at = cameraAt(cs, 4);
  assert.equal(at.x, 500);
  assert.equal(at.scale, 2);
});

test("cameraAt: a glide of 2 over a 4 s gap holds, then eases with smoothstep", () => {
  const cs = newCutscene("a");
  cs.cam = [cam(0, 100), cam(4, 500, 1, "glide", 2)];
  assert.equal(cameraAt(cs, 1).x, 100);
  assert.equal(cameraAt(cs, 3).x, 300);
  assert.equal(cameraAt(cs, 4).x, 500);
});

test("cameraAt: glide 0 means the whole gap", () => {
  const cs = newCutscene("a");
  cs.cam = [cam(0, 100), cam(4, 500)];
  assert.equal(cameraAt(cs, 2).x, 300);
});

test("cameraAt: no keys is null; before the first key it is the first key; after the last it is the last", () => {
  const cs = newCutscene("a");
  assert.equal(cameraAt(cs, 1), null);
  cs.cam = [cam(2, 100), cam(4, 500)];
  assert.equal(cameraAt(cs, 0).x, 100);
  assert.equal(cameraAt(cs, 9).x, 500);
});

test("tokenAt walks with smoothstep and fades over the last half second before a hidden flag changes", () => {
  const cs = newCutscene("a");
  cs.tokens.T = [{ id: "a", t: 0, x: 0, y: 0, hidden: false }, { id: "b", t: 4, x: 400, y: 0, hidden: false }];
  assert.equal(tokenAt(cs, "T", 2).x, 200);
  assert.equal(tokenAt(cs, "T", 2).alpha, 1);
  assert.equal(tokenAt(cs, "nobody", 2), null);
  cs.tokens.H = [{ id: "a", t: 0, x: 0, y: 0, hidden: true }, { id: "b", t: 4, x: 0, y: 0, hidden: false }];
  assert.equal(tokenAt(cs, "H", 3.5).alpha, 0);
  assert.equal(tokenAt(cs, "H", 3.75).alpha, 0.5);
  assert.equal(tokenAt(cs, "H", 4).alpha, 1);
  assert.equal(tokenAt(cs, "H", 1).hidden, true);
});

test("waitBetween finds the first wait in (t0, t1]", () => {
  const cs = newCutscene("a");
  cs.waits = [7.6];
  assert.equal(waitBetween(cs, 6, 7.6), 7.6);
  assert.equal(waitBetween(cs, 7.6, 9), null);
});

test("startsBetween excludes t0 and includes t1; clipsAt is t <= time < t + d", () => {
  const cs = newCutscene("a");
  const c = addClip(cs, { type: "sound", t: 2, d: 1, file: "a.ogg" });
  assert.equal(startsBetween(cs, 2, 3).length, 0);
  assert.equal(startsBetween(cs, 1, 2).length, 1);
  assert.equal(clipsAt(cs, 2)[0].id, c.id);
  assert.equal(clipsAt(cs, 3).length, 0);
});

test("setCamKey near an existing key updates it instead of adding one", () => {
  const cs = newCutscene("a");
  cs.cam = [cam(3, 100)];
  const key = setCamKey(cs, 3.02, { x: 9, y: 8, scale: 2 });
  assert.equal(cs.cam.length, 1);
  assert.equal(key, cs.cam[0]);
  assert.equal(key.x, 9);
  const fresh = setCamKey(cs, 6, { x: 1, y: 2, scale: 1 });
  assert.equal(cs.cam.length, 2);
  assert.equal(fresh.mode, "glide");
  assert.equal(fresh.glide, 0);
});

test("setTokenKey starts from tokenAt, or from the patch when the token has no keys; removeKey drops it", () => {
  const cs = newCutscene("a");
  const first = setTokenKey(cs, "T", 1, { x: 10, y: 20 });
  assert.deepEqual([first.x, first.y, first.hidden], [10, 20, false]);
  const second = setTokenKey(cs, "T", 5, { hidden: true });
  assert.deepEqual([second.x, second.y, second.hidden], [10, 20, true]);
  assert.equal(cs.tokens.T.length, 2);
  assert.equal(removeKey(cs, "token", second.id), true);
  assert.equal(removeKey(cs, "token", second.id), false);
  const k = setCamKey(cs, 0, { x: 1, y: 1, scale: 1 });
  assert.equal(removeKey(cs, "cam", k.id), true);
  assert.equal(cs.cam.length, 0);
});

test("addClip assigns an id and clamps; removeClip removes", () => {
  const cs = newCutscene("a");
  const c = addClip(cs, { type: "text", t: 99, d: 0.01, text: "x" });
  assert.match(c.id, /^[A-Za-z0-9]{16}$/);
  assert.equal(c.t, 10);
  assert.equal(c.d, 0.3);
  assert.equal(removeClip(cs, c.id), true);
  assert.equal(cs.clips.length, 0);
});

test("splitClip at the middle gives two clips covering the original; outside gives null", () => {
  const cs = newCutscene("a");
  const c = addClip(cs, { type: "img", t: 2, d: 4, file: "a.png", x: 0, y: 0, scale: 1 });
  const tail = splitClip(cs, c.id, 4);
  assert.equal(cs.clips.length, 2);
  assert.deepEqual([c.t, c.d, tail.t, tail.d], [2, 2, 4, 2]);
  assert.notEqual(tail.id, c.id);
  assert.equal(splitClip(cs, c.id, 9), null);
  assert.equal(splitClip(cs, c.id, 2), null);
});

test("textLook: Typed shows floor(elapsed * 22) characters; Pop scales 0.6 to 1", () => {
  const clip = { t: 1, d: 5, text: "Who dares", anim: "type" };
  assert.equal(textLook(clip, 1.5).text, "Who dares");
  assert.equal(textLook(clip, 1.1).text.length, 2);
  const pop = { t: 0, d: 5, text: "x", anim: "pop" };
  assert.equal(textLook(pop, 0).scale, 0.6);
  assert.equal(textLook(pop, 0.25).scale, 1);
  assert.equal(textPx({ size: 50 }, 2000), 100);
  assert.equal(fadeAlpha({ t: 0, d: 5 }, 0), 0);
  assert.equal(fadeAlpha({ t: 0, d: 5 }, 2), 1);
  assert.equal(fadeAlpha({ t: 0, d: 5 }, 5), 0);
});

test("keyNear finds the closest key within eps", () => {
  const list = [{ t: 1 }, { t: 1.05 }];
  assert.equal(keyNear(list, 1.04).t, 1.05);
  assert.equal(keyNear(list, 2), null);
});

test("unpackCutscene: missing arrays load empty keeping id and name", () => {
  const cs = unpackCutscene({ id: "abc", name: "x" });
  assert.equal(cs.id, "abc");
  assert.equal(cs.name, "x");
  assert.deepEqual([cs.cam, cs.clips, cs.waits, cs.tokens], [[], [], [], {}]);
  assert.equal(unpackCutscene(null), null);
});

test("unpackCutscene sanitises numbers, types and lengths", () => {
  const long = "a".repeat(600);
  const cs = unpackCutscene({
    id: "abc", name: "n", length: 10,
    cam: [{ t: NaN, x: 1, y: 1 }, { id: "k", t: 50, x: 1, y: 1, scale: -3 }],
    tokens: { T: [{ t: 1, x: 1, y: 1 }, { t: "z", x: 1, y: 1 }] },
    clips: [
      { id: "ok", type: "text", t: 1, d: 0, x: 0, y: 0, text: long, file: "no" },
      { id: "bad", type: "video", t: 1, d: 1 },
      { id: "nan", type: "text", t: NaN, d: 1, x: 0, y: 0 },
      { id: "f", type: "sound", t: 1, d: 1, file: "f".repeat(600) },
    ],
    waits: [NaN, 99, 3],
  });
  assert.equal(cs.cam.length, 1);
  assert.equal(cs.cam[0].id, "k");
  assert.equal(cs.cam[0].t, 10);
  assert.equal(cs.cam[0].scale, 1);
  assert.equal(cs.tokens.T.length, 1);
  assert.deepEqual(cs.clips.map((c) => c.id), ["ok", "f"]);
  assert.equal(cs.clips[0].text.length, 500);
  assert.equal(cs.clips[0].d, 0.3);
  assert.equal(cs.clips[1].file.length, 512);
  assert.deepEqual(cs.waits, [3, 10]);
  assert.deepEqual(packCutscene(cs), cs);
});

test("fitLength grows to the last end + 1 and never shrinks", () => {
  const cs = newCutscene("a");
  cs.length = 5;
  cs.clips = [{ id: "a", type: "text", t: 8, d: 4 }];
  assert.equal(contentEnd(cs), 12);
  assert.equal(fitLength(cs), 13);
  cs.clips = [];
  assert.equal(fitLength(cs), 13);
});

test("endState gives each token's last key position and hidden flag", () => {
  const cs = newCutscene("a");
  cs.tokens.T = [{ id: "a", t: 0, x: 0, y: 0, hidden: false }, { id: "b", t: 4, x: 7, y: 9, hidden: true }];
  assert.deepEqual(endState(cs), { tokens: { T: { x: 7, y: 9, hidden: true } } });
});

test("clockAt runs from the server clock unless held", () => {
  assert.equal(clockAt({ held: false, from: 2, startedAt: 1000 }, 4000), 5);
  assert.equal(clockAt({ held: true, from: 2, startedAt: 1000 }, 4000), 2);
});

test("clockAt holds at from while the start is still ahead (the present's lead)", () => {
  assert.equal(clockAt({ held: false, from: 0, startedAt: 5000 }, 3500), 0);
  assert.equal(clockAt({ held: false, from: 2, startedAt: 5000 }, 4999), 2);
  assert.equal(clockAt({ held: false, from: 0, startedAt: 5000 }, 6000), 1);
});

test("splitClip refuses a cut that would leave a half under 0.3 s", () => {
  const cs = newCutscene("a");
  const c = addClip(cs, { type: "img", t: 2, d: 4, file: "a.png", x: 0, y: 0, scale: 1 });
  assert.equal(splitClip(cs, c.id, 2.01), null);
  assert.equal(splitClip(cs, c.id, 5.9), null);
  assert.equal(cs.clips.length, 1);
  assert.equal(c.d, 4);
  assert.notEqual(splitClip(cs, c.id, 4), null);
});

test("cameraAt: a glide longer than the gap is clamped to the gap", () => {
  const cs = newCutscene("a");
  cs.cam = [cam(0, 100), cam(4, 500, 1, "glide", 10)];
  assert.equal(cameraAt(cs, 0).x, 100);
  assert.equal(cameraAt(cs, 2).x, 300);
  assert.equal(cameraAt(cs, 4).x, 500);
});

test("tokenAt: the hidden fade spans the whole gap when it is under half a second", () => {
  const cs = newCutscene("a");
  cs.tokens.H = [{ id: "a", t: 1, x: 0, y: 0, hidden: true }, { id: "b", t: 1.4, x: 0, y: 0, hidden: false }];
  assert.equal(tokenAt(cs, "H", 1).alpha, 0);
  assert.ok(Math.abs(tokenAt(cs, "H", 1.2).alpha - 0.5) < 1e-9);
  assert.equal(tokenAt(cs, "H", 1.4).alpha, 1);
});

test("words glide between their start spot and their moves, then stay", () => {
  const clip = { type: "text", t: 2, d: 6, x: 0, y: 0, moves: [{ id: "m", t: 2, x: 100, y: 50 }] };
  assert.deepEqual(clipPlace(clip, 1), { x: 0, y: 0 });
  assert.deepEqual(clipPlace(clip, 2), { x: 0, y: 0 });
  const mid = clipPlace(clip, 3);
  assert.ok(mid.x > 0 && mid.x < 100);
  assert.deepEqual(clipPlace(clip, 4), { x: 100, y: 50 });
  assert.deepEqual(clipPlace(clip, 7), { x: 100, y: 50 });
  assert.deepEqual(clipPlace({ type: "img", t: 0, d: 3, x: 5, y: 6 }, 1), { x: 5, y: 6 });
});

test("setClipPlace moves the start spot at the clip start and adds or changes a move later", () => {
  const clip = { type: "text", t: 1, d: 5, x: 0, y: 0 };
  assert.equal(setClipPlace(clip, 1, { x: 10, y: 20 }), null);
  assert.deepEqual([clip.x, clip.y, clip.moves], [10, 20, undefined]);
  const m = setClipPlace(clip, 3, { x: 40, y: 50 });
  assert.deepEqual([m.t, m.x, m.y], [2, 40, 50]);
  setClipPlace(clip, 3.03, { x: 41, y: 51 });
  assert.equal(clip.moves.length, 1);
  assert.deepEqual([clip.moves[0].x, clip.moves[0].y], [41, 51]);
  setClipPlace(clip, 2, { x: 1, y: 1 });
  assert.deepEqual(clip.moves.map((k) => k.t), [1, 2]);
  setClipPlace(clip, 99, { x: 0, y: 0 });
  assert.equal(clip.moves.at(-1).t, 5);
  const fx = { type: "fx", t: 0, d: 3, x: 0, y: 0 };
  setClipPlace(fx, 2, { x: 7, y: 8 });
  assert.deepEqual([fx.x, fx.y, fx.moves], [7, 8, undefined]);
});

test("moves survive pack and bad ones are dropped", () => {
  const cs = newCutscene("M");
  cs.clips = [
    { id: "a", type: "text", t: 0, d: 4, text: "Hi", x: 0, y: 0, moves: [{ id: "k2", t: 9, x: 3, y: 3 }, { t: 1, x: 1, y: 1 }, { t: 0, x: 9, y: 9 }, { t: 1, x: "no" }] },
    { id: "b", type: "img", t: 0, d: 4, file: "a.webp", x: 0, y: 0, moves: [] },
    { id: "c", type: "sound", t: 0, d: 4, file: "a.ogg", moves: [{ t: 1, x: 1, y: 1 }] },
  ];
  const out = unpackCutscene(packCutscene(cs));
  const a = out.clips.find((c) => c.id === "a");
  assert.deepEqual(a.moves.map((k) => [k.t, k.x]), [[1, 1], [4, 3]]);
  assert.equal(out.clips.find((c) => c.id === "b").moves, undefined);
  assert.equal(out.clips.find((c) => c.id === "c").moves, undefined);
  const many = { id: "z", type: "text", t: 0, d: 999, text: "", x: 0, y: 0, moves: Array.from({ length: MAX_MOVES + 5 }, (_, i) => ({ t: i + 1, x: i, y: i })) };
  cs.clips = [many]; cs.length = 999;
  assert.equal(unpackCutscene(packCutscene(cs)).clips[0].moves.length, MAX_MOVES);
});

// ---- Pieces ----
import { cleanFrag, brokenAt, FRAG_BEHAVIORS } from "../../../scripts/engines/cutscene/cutscene-model.mjs";

test('pieces clips need a token and keep only clean fragments settings', () => {
  const cs = { ...newCutscene('P'), clips: [
    { id: 'a', type: 'frag', t: 2, d: 1.5, on: 'T1', frag: { pattern: 'shards', pieces: 99, behavior: 'absorb', tint: 'frozen', seed: 5, junk: 1 } },
    { id: 'b', type: 'frag', t: 1, d: 1 },
  ] };
  const out = unpackCutscene(cs);
  assert.equal(out.clips.length, 1);
  const c = out.clips[0];
  assert.equal(c.on, 'T1');
  assert.equal(c.frag.pattern, 'shards');
  assert.equal(c.frag.pieces, 10);
  assert.equal(c.frag.behavior, undefined, 'drawn to a token needs a token: dropped without one');
  assert.equal(c.frag.tint, 'frozen');
  assert.equal(c.frag.seed, 5);
  assert.equal(c.frag.junk, undefined);
  assert.equal(FRAG_BEHAVIORS.absorb, 'Drawn to a token');
});

test('cleanFrag always gives a seed so every screen cuts alike', () => {
  assert.ok(Number.isInteger(cleanFrag({ pattern: 'dust' }).seed));
  assert.equal(cleanFrag({ pattern: 'nope' }).pattern, 'halves');
});

test('brokenAt: a token is broken from its pieces clip start on', () => {
  const cs = { clips: [{ type: 'frag', t: 3, d: 1, on: 'T1' }, { type: 'fx', t: 0, d: 9, on: 'T2' }] };
  assert.deepEqual([...brokenAt(cs, 2.9)], []);
  assert.deepEqual([...brokenAt(cs, 3)], ['T1']);
  assert.deepEqual([...brokenAt(cs, 50)], ['T1']);
});

// ---- World: props, lights, weather, the sun ----
import { sunAt, worldAt, worldMoments, PROP_DAMAGE } from "../../../scripts/engines/cutscene/cutscene-model.mjs";

test('world clips need their target and keep clean values', () => {
  const out = unpackCutscene({ ...newCutscene('W'), length: 20, clips: [
    { id: 'p', type: 'prop', t: 1, d: 1, tile: 'TILE1', damage: 'fire' },
    { id: 'p2', type: 'prop', t: 1, d: 1 },
    { id: 'p3', type: 'prop', t: 1, d: 1, tile: 'TILE2', damage: 'nope' },
    { id: 'l', type: 'light', t: 2, d: 1.5, light: 'L1', turn: 'change', color: '#ff0000', bright: 900, anim: 'torch' },
    { id: 'l2', type: 'light', t: 2, d: 1.5, turn: 'off' },
    { id: 'l3', type: 'light', t: 2, d: 1.5, light: 'L2', turn: 'blink', color: 'red' },
    { id: 'w', type: 'wx', t: 3, d: 6, weather: 'rain', strength: 3, windFrom: 'n' },
    { id: 'w2', type: 'wx', t: 3, d: 6, weather: 'lava' },
  ], sun: [{ id: 's', t: 0, hour: 30, mode: 'cut' }, { id: 's2', t: 4, hour: 18 }, { t: 'x', hour: 3 }] });
  const by = Object.fromEntries(out.clips.map((c) => [c.id, c]));
  assert.deepEqual(Object.keys(by).sort(), ['l', 'l3', 'p', 'p3', 'w']);
  assert.equal(by.p.damage, 'fire');
  assert.equal(by.p3.damage, 'bludgeoning');
  assert.ok(PROP_DAMAGE.includes('force'));
  assert.equal(by.l.bright, 200);
  assert.equal(by.l.anim, 'torch');
  assert.equal(by.l3.turn, 'off');
  assert.equal(by.l3.color, undefined);
  assert.equal(by.w.strength, 1);
  assert.equal(by.w.windFrom, 'n');
  assert.equal(out.sun.length, 2);
  assert.equal(out.sun[0].hour, 24);
  assert.equal(out.sun[1].mode, 'glide');
  assert.deepEqual(unpackCutscene({ ...newCutscene('x') }).sun, []);
});

test('sunAt glides forward through midnight, cut holds', () => {
  const cs = { sun: [{ t: 0, hour: 22, mode: 'glide' }, { t: 4, hour: 2, mode: 'glide' }] };
  assert.equal(sunAt(cs, 0), 22);
  assert.equal(sunAt(cs, 2), 0);
  assert.equal(sunAt(cs, 9), 2);
  assert.equal(sunAt({ sun: [] }, 1), null);
  const cut = { sun: [{ t: 0, hour: 8 }, { t: 4, hour: 12, mode: 'cut' }] };
  assert.equal(sunAt(cut, 3.9), 8);
  assert.equal(sunAt(cut, 4), 12);
  assert.equal(sunAt({ sun: [{ t: 2, hour: 6 }] }, 0), 6, 'before the first key, the first key');
});

test('worldAt: latest weather, each light fading, props broken', () => {
  const cs = { clips: [
    { type: 'wx', t: 1, d: 9, weather: 'rain', strength: 0.5 },
    { type: 'wx', t: 4, d: 2, weather: 'snow', strength: 1 },
    { type: 'light', t: 2, d: 2, light: 'L1', turn: 'off' },
    { type: 'light', t: 6, d: 1, light: 'L1', turn: 'change', color: '#ff0000', bright: 50 },
    { type: 'prop', t: 3, d: 1, tile: 'T1', damage: 'fire' },
  ], sun: [{ t: 0, hour: 12 }] };
  const a = worldAt(cs, 3);
  assert.equal(a.weather.weather, 'rain');
  assert.deepEqual(a.lights.L1, { on: false, turn: 'off', k: 0.5 });
  assert.deepEqual([...a.props], [['T1', 'fire']]);
  assert.equal(a.sun, 12);
  const b = worldAt(cs, 5);
  assert.equal(b.weather.weather, 'snow', 'the later-started one wins');
  assert.equal(b.lights.L1.k, 1);
  const c = worldAt(cs, 6.5);
  assert.deepEqual(c.lights.L1, { on: true, turn: 'change', color: '#ff0000', bright: 50, k: 0.5 });
  const z = worldAt(cs, 0.5);
  assert.equal(z.weather, null);
  assert.deepEqual(z.lights, {});
  assert.equal(z.props.size, 0);
});

test('worldMoments: props and weather at their start, lights at their end, once each', () => {
  const cs = { clips: [
    { type: 'prop', t: 1, d: 1, tile: 'T1', damage: 'fire' },
    { type: 'wx', t: 2, d: 5, weather: 'snow', strength: 0.4, windFrom: 'n' },
    { type: 'light', t: 1, d: 2, light: 'L1', turn: 'change', color: '#00ff00', bright: 80 },
    { type: 'text', t: 1, d: 1, text: 'x' },
  ] };
  assert.deepEqual(worldMoments(cs, 0, 1), [{ kind: 'prop', tile: 'T1', damage: 'fire' }]);
  assert.deepEqual(worldMoments(cs, 1, 2), [{ kind: 'wx', weather: 'snow', strength: 0.4, windFrom: 'n' }]);
  assert.deepEqual(worldMoments(cs, 2, 3), [{ kind: 'light', light: 'L1', on: true, turn: 'change', color: '#00ff00', bright: 80 }]);
  assert.deepEqual(worldMoments(cs, 3, 9), []);
  assert.equal(worldMoments(cs, -1, 9).length, 3);
});

import { lightBlend } from "../../../scripts/engines/cutscene/cutscene-model.mjs";
test('lightBlend: off fades the reach to nothing, on grows it, change blends colour and brightness', () => {
  const lit = { on: true, color: '#ffffff', bright: 100, dim: 200, anim: null };
  const dark = { ...lit, on: false };
  assert.deepEqual(lightBlend(lit, { on: false, turn: 'off', k: 0.25 }), { ...lit, bright: 75, dim: 150 });
  assert.deepEqual(lightBlend(lit, { on: false, turn: 'off', k: 1 }), { ...lit, on: false, bright: 0, dim: 0 });
  assert.deepEqual(lightBlend(dark, { on: false, turn: 'off', k: 0.5 }), dark, 'already off stays off');
  assert.deepEqual(lightBlend(dark, { on: true, turn: 'on', k: 0.5 }), { ...lit, bright: 50, dim: 100 });
  assert.deepEqual(lightBlend(dark, { on: true, turn: 'on', k: 0 }), { ...lit, on: false, bright: 0, dim: 0 });
  assert.deepEqual(lightBlend(lit, { on: true, turn: 'on', k: 0.5 }), lit, 'already on stays as it is');
  const half = lightBlend(lit, { on: true, turn: 'change', color: '#000000', bright: 50, anim: 'torch', k: 0.5 });
  assert.equal(half.color, '#808080');
  assert.equal(half.bright, 75);
  assert.equal(half.dim, 150);
  assert.equal(half.anim, 'torch');
  assert.deepEqual(lightBlend(lit, { on: true, turn: 'change', k: 1 }), lit, 'a change of nothing changes nothing');
  assert.deepEqual(lightBlend(dark, { on: true, turn: 'change', color: '#ff0000', k: 1 }), { ...dark, color: '#ff0000' }, 'a change keeps it off');
  assert.equal(lightBlend({ ...lit, color: null }, { on: true, turn: 'change', color: '#000000', k: 0.5 }).color, '#808080', 'no colour of its own blends from white');
  assert.equal(lightBlend({ ...lit, color: null }, { on: false, turn: 'off', k: 0.5 }).color, null, 'and keeps none when the colour is not changed');
  assert.equal(lightBlend(null, { on: false, k: 1 }), null);
});

import { aheadOf, setSunKey } from "../../../scripts/engines/cutscene/cutscene-model.mjs";
test('aheadOf: how far forward to a target, never back (an earlier one is the next day)', () => {
  assert.ok(Math.abs(aheadOf(15 + 20 / 60, 22) - (6 + 40 / 60)) < 1e-9);
  assert.equal(aheadOf(22, 6), 8);
  assert.equal(aheadOf(10, 10), 0);
  assert.equal(aheadOf(0.75, 0.25, 1), 0.5);
});

test('setSunKey: one key per moment, kept in time order', () => {
  const cs = newCutscene('x');
  const a = setSunKey(cs, 5, 19.5);
  const b = setSunKey(cs, 0, 17);
  assert.deepEqual(cs.sun.map((k) => k.hour), [17, 19.5]);
  assert.equal(a.mode, 'glide');
  const again = setSunKey(cs, 5.02, 21);
  assert.equal(again, a, 'a key at the same moment is the same key');
  assert.equal(a.hour, 21);
  assert.equal(setSunKey(cs, 3, 30).hour, 24, 'hours stay in the day');
  assert.ok(b.id && a.id !== b.id);
});

import { lightOwnReach } from "../../../scripts/engines/cutscene/cutscene-model.mjs";
test('lightOwnReach: a light a cutscene wrote scales from its own reach again, not the written one (presented twice)', () => {
  // Never written: its reach now.
  assert.deepEqual(lightOwnReach({ bright: 10, dim: 20 }, undefined), { bright: 10, dim: 20 });
  // Written at 140% and untouched since: its own 10/20 again, not 14/28.
  const kept = { bright: 10, dim: 20, wrote: { bright: 14, dim: 28 } };
  assert.deepEqual(lightOwnReach({ bright: 14, dim: 28 }, kept), { bright: 10, dim: 20 });
  // Changed by hand since the write: that is its own reach now.
  assert.deepEqual(lightOwnReach({ bright: 30, dim: 60 }, kept), { bright: 30, dim: 60 });
});

import { FRAG_OVERLAYS, finisherPieces } from "../../../scripts/engines/cutscene/cutscene-model.mjs";
test('cleanFrag keeps the token pieces fly into, the token the cut comes from, drift, fade and the overlay', () => {
  const f = cleanFrag({ pattern: 'starburst', behavior: 'absorb', toward: 'W1', cutFrom: 'W2', drift: 0.4, fade: 900, fragmentFx: 'Ethereal', seed: 1 });
  assert.equal(f.behavior, 'absorb');
  assert.equal(f.toward, 'W1');
  assert.equal(f.cutFrom, 'W2');
  assert.equal(f.drift, 0.4);
  assert.equal(f.fade, 900);
  assert.equal(f.fragmentFx, 'Ethereal');
  // The pieces go nowhere without a token to fly into; an overlay we do not offer is dropped; ids are strings.
  assert.equal(cleanFrag({ behavior: 'absorb' }).behavior, undefined);
  assert.equal(cleanFrag({ fragmentFx: 'Anything' }).fragmentFx, undefined);
  assert.equal(cleanFrag({ toward: { x: 1 }, behavior: 'absorb' }).toward, undefined);
  assert.equal(cleanFrag({ cutFrom: '' }).cutFrom, undefined);
  assert.deepEqual(FRAG_OVERLAYS, ['Ethereal', 'Frozen Solid', 'Burn away', 'Derez']);
});

test('finisherPieces: every finisher that breaks into pieces, its settings and length, to start a clip from', () => {
  const list = finisherPieces();
  const soul = list.find((f) => f.id === 'soul-drain');
  assert.equal(soul.name, 'Soul drain');
  assert.equal(soul.d, 1.8);
  assert.equal(soul.frag.behavior, 'absorb');
  assert.equal(soul.frag.fragmentFx, 'Ethereal');
  assert.equal(soul.frag.pattern, 'starburst');
  assert.equal(soul.frag.seed, undefined, 'the clip keeps its own seed');
  assert.ok(list.some((f) => f.id === 'claw-shred'));
  assert.ok(!list.some((f) => f.id === 'launch'), 'a flung finisher has no pieces');
  // Cut along the blow: from the attacker.
  assert.equal(list.find((f) => f.frag.pattern === 'halves')?.frag.cutFrom, undefined, 'no token picked yet');
});

import { fragEdit } from "../../../scripts/engines/cutscene/cutscene-model.mjs";
test('fragEdit: a finisher fills the clip; drawn-to and cut-from pick another token; fade in seconds', () => {
  const clip = { type: 'frag', on: 'T1', d: 1, frag: { pattern: 'shards', seed: 7 } };
  const ids = ['T1', 'T2', 'T3'];
  const soul = fragEdit(clip, 'like', 'soul-drain', ids);
  assert.equal(soul.d, 1.8);
  assert.equal(soul.frag.seed, 7, 'keeps its own cut');
  assert.equal(soul.frag.behavior, 'absorb');
  assert.equal(soul.frag.toward, 'T2', 'the first token that is not the broken one');
  assert.equal(soul.frag.fragmentFx, 'Ethereal');
  assert.equal(fragEdit(clip, 'like', 'nope', ids), null);
  assert.equal(fragEdit(clip, 'behavior', 'absorb', ids).frag.toward, 'T2');
  assert.equal(fragEdit({ ...clip, frag: { ...clip.frag, toward: 'T3' } }, 'behavior', 'absorb', ids).frag.toward, 'T3');
  assert.equal(fragEdit(clip, 'behavior', 'absorb', ['T1']).frag.behavior, undefined, 'no other token: nothing to fly into');
  assert.equal(fragEdit(clip, 'cutby', 'token', ids).frag.cutFrom, 'T2');
  assert.equal(fragEdit({ ...clip, frag: { ...clip.frag, cutFrom: 'T3' } }, 'cutby', 'angle', ids).frag.cutFrom, undefined);
  assert.equal(fragEdit(clip, 'fade', 1.5, ids).frag.fade, 1500);
  assert.equal(fragEdit({ ...clip, frag: { ...clip.frag, fragmentFx: 'Derez' } }, 'fragmentFx', '', ids).frag.fragmentFx, undefined);
  assert.equal(fragEdit({ ...clip, frag: { pattern: 'shards', pieces: 9, seed: 1 } }, 'pattern', 'dust', ids).frag.pieces > 9, true, 'a new cut starts at its own count');
  assert.equal(fragEdit(clip, 'like', 'soul-drain', ids).frag.seed, 7);
  assert.equal(clip.frag.behavior, undefined, 'the clip itself is untouched');
});

// ---- Finishers: a token plays a finisher's moves (no attacker: a token or an angle stands for the blow) ----
import { FIN_GROUPS, finisherInfo, finPoseAt, finDirection } from "../../../scripts/engines/cutscene/cutscene-model.mjs";

test("finisher clip: cleaned to a known finisher on a token, at the finisher's own length", () => {
  const base = { ...newCutscene("F"), length: 10 };
  const cs = unpackCutscene({ ...base, clips: [
    { type: "fin", t: 1, d: 9, on: "G", finisher: "launch", from: "W", angle: 400, effects: false },
    { type: "fin", t: 1, on: "G", finisher: "nope" },
    { type: "fin", t: 1, finisher: "launch" },
    { type: "fin", t: 2, on: "G", finisher: "cleave" },
  ] });
  const fins = cs.clips.filter((c) => c.type === "fin");
  assert.equal(fins.length, 2);
  assert.equal(fins[0].d, finisherInfo("launch").d);
  assert.equal(fins[0].from, "W");
  assert.equal(fins[0].angle, 355);
  assert.equal(fins[0].effects, false);
  assert.equal(fins[1].effects, true, "effects on by default");
  assert.equal(fins[1].angle, 0);
});

test("finisher groups: every id is a finisher with moves and none breaks into pieces", () => {
  const ids = Object.values(FIN_GROUPS).flat();
  assert.ok(ids.includes("launch") && ids.includes("cleave"));
  for (const id of ids) {
    const f = finisherInfo(id);
    assert.ok(f && f.d > 0, id);
    assert.ok(!f.recipe.stages.some((s) => s.motion === "fragments"), id);
  }
  assert.equal(finisherInfo("slice-in-half"), null, "pieces finishers live on the Pieces row");
});

test("finisher info: how far a flung one lands and how it ends", () => {
  assert.equal(finisherInfo("launch").lands, 3);
  assert.equal(finisherInfo("ragdoll-tumble").ending, "body");
  assert.ok(finisherInfo("ragdoll-tumble").lands > 2);
  assert.equal(finisherInfo("cleave").lands, 0);
  assert.equal(finisherInfo("ash").ending, "vanish");
});

test("finPoseAt: launch lands 3 squares along the blow and holds there", () => {
  const clip = { type: "fin", t: 1, d: finisherInfo("launch").d, on: "G", finisher: "launch" };
  assert.equal(finPoseAt(clip, 0.5, { x: 0, y: 1 }), null, "not started");
  const end = finPoseAt(clip, 1 + clip.d, { x: 0, y: 1 });
  assert.ok(Math.abs(end.x) < 1e-6 && Math.abs(end.y - 3) < 1e-6, JSON.stringify(end));
  const later = finPoseAt(clip, 8, { x: 0, y: 1 });
  assert.ok(Math.abs(later.y - 3) < 1e-6);
  const mid = finPoseAt(clip, 1 + clip.d / 2, { x: 0, y: 1 });
  assert.ok(mid.y > 0 && mid.y < 3);
});

test("finPoseAt: cleave stays down after the end; a vanisher is gone", () => {
  const cleave = { type: "fin", t: 0, d: finisherInfo("cleave").d, on: "G", finisher: "cleave" };
  const down = finPoseAt(cleave, 9, { x: 1, y: 0 });
  assert.ok(Math.abs(down.rotation) > 0.3, "tipped over");
  const ash = { type: "fin", t: 0, d: finisherInfo("ash").d, on: "G", finisher: "ash" };
  assert.equal(finPoseAt(ash, 9, { x: 1, y: 0 }).alpha, 0);
  assert.equal(finPoseAt(ash, 0.01, { x: 1, y: 0 }).alpha ?? 1, 1);
});

test("finDirection: away from the striking token, else the clip's angle", () => {
  const d = finDirection({ from: "W", angle: 90 }, { x: 300, y: 100 }, { x: 100, y: 100 });
  assert.deepEqual(d, { x: 1, y: 0 });
  const a = finDirection({ angle: 90 }, { x: 0, y: 0 }, null);
  assert.ok(Math.abs(a.x) < 1e-9 && Math.abs(a.y - 1) < 1e-9);
  assert.deepEqual(finDirection({ from: "W", angle: 0 }, { x: 5, y: 5 }, { x: 5, y: 5 }), { x: 1, y: 0 }, "same spot: the angle");
});

test("finEffects: the finisher's effects without its moves, hits on the token, the landing where it lands", async () => {
  const { finEffects } = await import("../../../scripts/engines/cutscene/cutscene-model.mjs");
  const clip = { type: "fin", t: 0, on: "G", finisher: "blast" };
  const r = finEffects(clip, { x: 500, y: 500 }, { x: 0, y: 1 }, 100);
  assert.ok(r.stages.length > 0);
  assert.ok(r.stages.every((s) => s.kind !== "motion"));
  const { validateRecipe } = await import("../../../scripts/core/model.mjs");
  assert.doesNotThrow(() => validateRecipe(r), "a recipe Animater plays");
  const land = r.stages.find((s) => s.stageId === "landing");
  assert.deepEqual(land.atPoint, { x: 500, y: 800 });
  const hit = r.stages.find((s) => s.stageId === "blast");
  assert.deepEqual(hit.atPoint, { x: 500, y: 500 });
  // Sky launch's twinkle sits 3 squares along the blow (drawn east, turned with it).
  const sky = finEffects({ type: "fin", t: 0, on: "G", finisher: "sky-launch" }, { x: 0, y: 0 }, { x: 0, y: 1 }, 100);
  const tw = sky.stages.find((s) => s.stageId === "twinkle");
  assert.ok(Math.abs(tw.offsetX) < 1e-9 && Math.abs(tw.offsetY - 3) < 1e-9, JSON.stringify(tw));
  assert.equal(finEffects({ type: "fin", finisher: "nope" }, { x: 0, y: 0 }, { x: 1, y: 0 }, 100), null);
});
