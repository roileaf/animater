import test from "node:test";
import assert from "node:assert/strict";
import { PIXI, fakeCanvas, layersNow, visible } from "../../helpers/trap-fakes.mjs";
import { buildPaintedLook } from "../../../scripts/engines/traps/trap-looks.mjs";
import { createTraps } from "../../../scripts/engines/traps/traps.mjs";
import { trapSound } from "../../../scripts/engines/traps/trap-sounds.mjs";
import { FORMS, TRAP_KINDS, trapDefaults, cleanTrap, trapName, trapToSave, trapEnds, hasAmount } from "../../../scripts/engines/traps/trap-model.mjs";

const THINGS = ["spiders", "snakes", "rats", "log", "chandelier", "icicles", "sand", "bones"], box = { x: 1000, y: 2000, w: 400, h: 400 };
const build = (form, over = {}, trap = {}, kind = "falls") => {
  const layers = layersNow(), b = over.box ?? box;
  const look = buildPaintedLook({ PIXI, kind, trap: { ...trapDefaults(kind), ...(form ? { form } : {}), ...trap }, box: b, inside: (x, y) => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h, from: null, layers, grid: 100, seed: 3, canvas: fakeCanvas, paint: () => ({ canvas: fakeCanvas() }), ...over });
  return { look, layers };
};
const play = (look, to, from = 0) => { for (let t = from; t <= to; t += 0.05) look.set(t, 0, t); };
const leaves = (n, out = []) => { if (n.children.length) n.children.forEach((c) => leaves(c, out)); else out.push(n); return out; };
const count = (layers) => Object.values(layers).reduce((s, l) => s + leaves(l).length, 0);

test("one trap, eight things to drop, and it warns before it falls", () => {
  assert.deepEqual(FORMS.falls.map(([id]) => id), THINGS); assert.ok(TRAP_KINDS.some((k) => k.id === "falls" && k.name === "Falling things"));
  const t = trapDefaults("falls"); assert.equal(t.warn, "both"); assert.equal(t.wait, 1.5); assert.equal(t.form, "spiders");
  assert.equal(cleanTrap({ kind: "falls", form: "piano", warn: "siren" }).form, "spiders"); assert.equal(cleanTrap({ kind: "falls", warn: "siren" }).warn, "both");
  assert.deepEqual(trapToSave({ ...t, form: "log", warn: "shadow" }), { kind: "falls", warn: "shadow", form: "log" });
});
test("rocks and snakes made before warn of nothing until they are told to", () => { for (const kind of ["rocks", "snakes"]) { assert.equal(cleanTrap({ kind, wait: 2 }).warn, "none"); assert.equal(cleanTrap({ kind, warn: "crumbs" }).warn, "crumbs"); } });
test("there is only ever one chandelier", () => { assert.equal(hasAmount({ kind: "falls", form: "chandelier" }), false); assert.equal(hasAmount({ kind: "falls", form: "log" }), true); assert.equal(hasAmount({ kind: "rocks", form: "boulder" }), false); assert.equal(hasAmount({ kind: "net" }), true); });
for (const form of THINGS) {
  test(`${form}: nothing before, something after, gone once put back, nothing left behind`, () => {
    const { look, layers } = build(form); look.set(-1, 0, 0); assert.equal(visible(layers), 0); play(look, 3); assert.ok(visible(layers) > 0);
    look.set(3, 1, 4); assert.equal(visible(layers), 0); look.destroy(); assert.equal(count(layers), 0 + Object.keys(layers).length); assert.equal(PIXI.Texture.live.size, 0);
  });
  test(`${form}: a small, a long, a huge and an L-shaped region all work`, () => {
    for (const [b, extra] of [[{ x: 0, y: 0, w: 100, h: 100 }], [{ x: 0, y: 0, w: 1000, h: 100 }], [{ x: 0, y: 0, w: 6000, h: 6000 }], [box, { inside: (x, y) => x >= 1000 && x <= 1400 && y >= 2000 && y <= 2400 && (x < 1200 || y > 2200), areas: [Object.assign([1000, 2000, 1200, 2000, 1200, 2200, 1400, 2200, 1400, 2400, 1000, 2400], { holes: [] })] }]]) {
      const { look, layers } = build(form, { box: b, ...extra }, { amount: 3 }); play(look, 3); assert.ok(visible(layers) > 0); const n = count(layers); assert.ok(n < 1700, `${form} ${b.w}x${b.h}: ${n}`);
      for (const l of Object.values(layers)) for (const s of leaves(l)) assert.ok(Number.isFinite(s.x) && Number.isFinite(s.y) && Number.isFinite(s.scale.x), `${form} has a place`); look.destroy();
    }
  });
}
for (const form of ["spiders", "rats"]) test(`${form} run off and leave nothing, or stay for as long as they are told to`, () => {
  for (const goes of [true, false]) { const { look, layers } = build(form, {}, { leaves: goes }); assert.equal(Number.isFinite(look.lasts), goes); play(look, 9); assert.equal(visible(layers) > 0, !goes); look.destroy(); }
  assert.ok(trapEnds({ ...trapDefaults("falls"), form }) > 5); assert.equal(trapEnds({ ...trapDefaults("falls"), form, leaves: false }), 0);
});
test("sand has poured out before the trap resets itself", () => { assert.ok(trapEnds({ ...trapDefaults("falls"), form: "sand" }) > 4); });
test("a log and a chandelier come down on whoever set them off, and stay inside the region", () => {
  for (const form of ["log", "chandelier"]) {
    const b = { x: 0, y: 0, w: 1200, h: 1200 }, { look, layers } = build(form, { box: b, who: () => ({ x: 300, y: 900, w: 100 }) }, { amount: 1 }); play(look, 0.55);
    const top = layers.high.children[0].children.find((n) => n.children.length) ?? layers.high.children[0].children[0]; assert.ok(Math.hypot(top.x - 300, top.y - 900) < 130, `${form} at ${top.x}, ${top.y}`); look.destroy();
  }
});
test("sand fills a long region with more than one heap", () => {
  const heaps = (w) => { const { look } = build("sand", { box: { x: 0, y: 0, w, h: 200 } }); const n = look.marks.length; look.destroy(); return n; }; assert.equal(heaps(200), 1); assert.ok(heaps(800) >= 3);
});
test("signs show what is wanted, only while there is a wait, and go when it is put back", () => {
  for (const [warn, some] of [["none", false], ["shadow", true], ["crumbs", true], ["both", true]]) for (const [kind, form] of [...THINGS.map((f) => ["falls", f]), ["rocks", "many"], ["rocks", "boulder"]]) {
    const { look, layers } = build(form, {}, { warn, wait: 1.5 }, kind); look.set(-1, 0, 0); look.signs(0, 0); assert.equal(visible(layers), 0, `${kind} ${form} ${warn}: not yet`);
    for (let t = 0; t <= 1.3; t += 0.05) look.signs(t, 0); assert.equal(visible(layers) > 0, some, `${kind} ${form} ${warn}`); look.signs(1.3, 1); assert.equal(visible(layers), 0, "put back"); look.destroy();
    const none = build(form, {}, { warn, wait: 0 }, kind); none.look.set(-1, 0, 0); none.look.signs(1, 0); assert.equal(visible(none.layers), 0); none.look.destroy(); assert.equal(PIXI.Texture.live.size, 0);
  }
});
test("other looks have no signs", () => { const { look } = build("", {}, { wait: 2 }, "spikes"); assert.equal(look.signs, undefined); look.destroy(); });

test("sand fills both arms of an L, and its heaps keep to it", () => {
  const L = { box: { x: 0, y: 0, w: 500, h: 600 }, inside: (x, y) => x >= 0 && y >= 0 && x <= 500 && y <= 600 && (x <= 200 || y >= 400), areas: [Object.assign([0, 0, 200, 0, 200, 400, 500, 400, 500, 600, 0, 600], { holes: [] })], who: () => ({ x: 100, y: 250, w: 100 }) };
  const { look } = build("sand", L); assert.ok(look.marks.length >= 4); assert.ok(look.marks.some((q) => q.x > 300)); for (const q of look.marks) { assert.ok(L.inside(q.x, q.y)); assert.ok(q.w < 170, `not wider than the arm it lies in: ${q.w}`); } look.destroy();
});
for (const form of ["spiders", "rats"]) test(`${form} come down all over the region, and their shadows with them`, () => {
  for (const seed of [1, 3, 8, 20]) { const { look } = build(form, { seed }), four = new Set(look.marks.map((q) => `${q.x < 1200}${q.y < 2200}`)); assert.equal(four.size, 4, `seed ${seed}`); look.destroy(); }
});

// The engine: what is drawn while a trap waits.
const region = (trap, state = {}) => ({ id: "r", trap: { ...trapDefaults("falls"), ...trap }, state: { is: "armed", n: 0, token: null, ...state }, areas: [], box: { x: 0, y: 0, w: 200, h: 200 }, inside: () => true, from: null });
const stand = (signs = true) => {
  const log = [], looks = [], engine = createTraps({ layers: () => ({}), grid: () => 100, tokens: () => [], ready: () => true, blast() {}, sound: () => log.push("sound"), hum: () => log.push("sound"),
    build: () => { const l = { hit: 0.1, touch: "crush", again: 0, lasts: Infinity, settles: 2, shake: 0, sets: [], said: [], set(t, back) { l.sets.push([t, back]); }, destroy() { l.gone = true; } }; if (signs) l.signs = (t, back) => l.said.push([t, back]); looks.push(l); return l; } });
  return { engine, looks, log, run: (s) => { for (let i = 0; i < Math.round(s * 20); i++) engine.tick(0.05); } };
};
test("signs are drawn while a trap waits; it is heard, and falls, only after", () => {
  const s = stand(); s.engine.sync([region({ wait: 1 })]); s.engine.sync([region({ wait: 1 }, { is: "sprung", n: 1 })]); s.run(0.8);
  assert.ok(s.looks[0].said.length > 5); assert.ok(s.looks[0].said.at(-1)[0] > 0.5 && s.looks[0].said.at(-1)[0] < 1); assert.ok(s.looks[0].sets.every(([t]) => t <= 0)); assert.deepEqual(s.log, []);
  s.run(0.5); assert.deepEqual(s.log, ["sound"]); assert.ok(s.looks[0].sets.at(-1)[0] > 0); assert.ok(s.looks[0].said.at(-1)[0] > 1);
});
test("signs keep their own time however fast the trap is", () => { const s = stand(); s.engine.sync([region({ wait: 1, speed: 2 })]); s.engine.sync([region({ wait: 1, speed: 2 }, { is: "sprung", n: 1 })]); s.run(0.6); assert.ok(s.looks[0].said.at(-1)[0] <= 0.61); });
test("a trap put back while it still waits never falls", () => {
  const s = stand(); s.engine.sync([region({ wait: 2 })]); s.engine.sync([region({ wait: 2 }, { is: "sprung", n: 1 })]); s.run(1); s.engine.sync([region({ wait: 2 }, { is: "armed", n: 1 })]); s.run(2);
  assert.ok(s.looks[0].sets.every(([t]) => t <= 0)); assert.equal(s.looks[0].gone, true); assert.deepEqual(s.log, []); assert.equal(s.engine.busy, false);
});
test("a trap with no signs is not even built while it waits, and one told to warn of nothing is not either", () => {
  for (const trap of [{ kind: "spikes", warn: "none" }, { warn: "none" }]) { const s = stand(false); s.engine.sync([region({ ...trap, wait: 1 })]); s.engine.sync([region({ ...trap, wait: 1 }, { is: "sprung", n: 1 })]); s.run(0.8); assert.equal(s.looks.length, 0); s.run(0.5); assert.equal(s.looks.length, 1); }
});
test("a trap whose signs are on keeps the picture going while it waits", () => { const s = stand(); s.engine.sync([region({ wait: 3 })]); s.engine.sync([region({ wait: 3 }, { is: "sprung", n: 1 })]); s.run(1); assert.equal(s.engine.busy, true); });
const heard = (form, over = {}, r = 0) => trapSound({ ...trapDefaults("falls"), form, ...over }, () => r), named = (h) => h.file.split("/").at(-1);
test("each thing is heard as itself: no glass in the ice or the chandelier, no wood in the spiders", () => {
  const word = { spiders: "spiders", snakes: "snake", rats: "rats", log: "log", chandelier: "chandelier", icicles: "icicles", sand: "sand", bones: "bones" };
  for (const form of THINGS) for (const r of [0, 0.5, 0.999]) { const h = heard(form, {}, r); assert.ok(named(h).startsWith(word[form]), `${form}: ${h.file}`); for (const a of h.also) assert.ok(/swoosh|^log-|^thud-heavy/.test(named(a)), `${form}: ${a.file}`); }
  assert.deepEqual(trapSound(trapDefaults("pit"), () => 0).also, []);
});
test("every log is heard as it lands", () => {
  const lands = (amount, speed = 1) => { const h = heard("log", { amount, speed }); return [h, ...h.also].filter((q) => named(q).startsWith("log")).map((q) => q.wait); };
  assert.deepEqual(lands(1), [0.5]); assert.deepEqual(lands(3).map((w) => +w.toFixed(2)), [0.5, 0.71, 0.92]); assert.deepEqual(lands(2, 0.5).map((w) => +w.toFixed(2)), [1, 1.42]);
});
test("sand is heard for about as long as it pours", () => {
  const long = (over) => Number(/-(\d+)\.ogg$/.exec(heard("sand", over).file)[1]); assert.ok(long({ amount: 1 }) < long({ amount: 2 })); assert.ok(long({ amount: 2 }) < long({ amount: 3 })); assert.equal(long({ amount: 3, speed: 2 }), long({ amount: 1 }));
});
test("everything big comes down with a deep thud, right as it lands; small things do not", () => {
  for (const [kind, form, speed] of [["falls", "log", 1], ["falls", "chandelier", 1], ["falls", "chandelier", 2], ["rocks", "boulder", 1], ["cage", "", 1], ["divider", "stone", 1], ["divider", "portcullis", 1]]) {
    const { look } = build(form, {}, {}, kind), thud = trapSound({ ...trapDefaults(kind), ...(form ? { form } : {}), speed }, () => 0).also.find((a) => /thud-heavy/.test(a.file)); assert.ok(thud, `${kind} ${form}`); assert.ok(Math.abs(thud.wait * speed - look.hit) < 0.03, `${kind} ${form}: heard at ${thud.wait * speed}, lands at ${look.hit}`); look.destroy();
  }
  for (const form of ["spiders", "rats", "icicles", "sand", "bones"]) assert.ok(!heard(form).also.some((a) => /thud/.test(a.file)), form); assert.deepEqual(trapSound({ ...trapDefaults("rocks") }, () => 0).also, []);
});
const bodies = (n, out = []) => { if (n.rat) out.push(n); n.children.forEach((q) => bodies(q, out)); return out; };
test("rats keep to an L-shaped region while they are about", () => {
  const inside = (x, y) => x >= 1000 && x <= 1400 && y >= 2000 && y <= 2400 && (x < 1200 || y > 2200), areas = [Object.assign([1000, 2000, 1200, 2000, 1200, 2200, 1400, 2200, 1400, 2400, 1000, 2400], { holes: [] })];
  for (const seed of [1, 2, 3]) { const { look, layers } = build("rats", { inside, areas, seed }, { leaves: false }); let out = 0, all = 0; for (let t = 2; t < 16; t += 0.5) { look.set(t, 0, t); for (const s of bodies(layers.low)) if (s.visible) { all++; if (!inside(s.x, s.y)) out++; } } assert.ok(all > 50); assert.ok(out <= all * 0.03, `${seed}: ${out} of ${all}`); look.destroy(); }
});
test("a rat never jumps from one place to the next, nor runs backwards", () => {
  const { look, layers } = build("rats", {}, { amount: 3 }); let was = null, far = 0, back = 0, moved = 0;
  for (let t = 1.6; t < 6; t += 1 / 60) { look.set(t, 0, t); const now = bodies(layers.low).map((s) => [s.x, s.y, s.rotation, s.visible]); if (was) now.forEach(([x, y, a, on], i) => { if (!on || !was[i][3]) return; const dx = x - was[i][0], dy = y - was[i][1], d = Math.hypot(dx, dy); far = Math.max(far, d); if (d > 0.8) { moved++; if (dx * Math.cos(a) + dy * Math.sin(a) < 0) back++; } }); was = now; }
  assert.ok(far < 9, String(far)); assert.ok(moved > 100); assert.ok(back < moved * 0.03, `${back} of ${moved}`); look.destroy();
});
test("a pit of rats: they mill about at its bottom, go on moving, and are heard with its doors", () => {
  assert.equal(cleanTrap({ kind: "pit", bottom: "rats" }).bottom, "rats");
  const { look, layers } = build("", {}, { bottom: "rats" }, "pit"); look.set(-1, 0, 0); assert.equal(bodies(layers.low.children[0]).length > 10, true); assert.equal(look.settles, Infinity);
  look.set(2, 0, 2); const list = bodies(layers.low), at = list.map((s) => [s.x, s.y]); look.set(3, 0, 3); assert.ok(list.filter((s, i) => Math.hypot(s.x - at[i][0], s.y - at[i][1]) > 3).length > list.length / 2);
  for (let t = 0; t < 20; t += 0.5) { look.set(t, 0, t); for (const s of list) assert.ok(s.x > 70 && s.x < 330 && s.y > 70 && s.y < 330, `${s.x}, ${s.y}`); } look.set(3, 1, 4); assert.equal(visible({ mid: layers.mid }), 0); look.destroy(); assert.equal(PIXI.Texture.live.size, 0);
  const s = trapSound({ ...trapDefaults("pit"), bottom: "rats" }, () => 0); assert.ok(/trapdoor|cellar/.test(s.file)); assert.ok(s.also.some((a) => /rats/.test(a.file) && a.wait > 0.2)); assert.equal(build("", {}, { bottom: "spikes" }, "pit").look.settles, 2.5);
});
test("the rats of a pit fill its floor to the corners", () => {
  const { look, layers } = build("", {}, { bottom: "rats" }, "pit"), seen = new Set(); for (let t = 1; t < 8; t += 0.25) { look.set(t, 0, t); for (const s of bodies(layers.low)) seen.add(`${Math.floor((s.x - 92) / 54)},${Math.floor((s.y - 92) / 54)}`); }
  for (const corner of ["0,0", "3,0", "0,3", "3,3"]) assert.ok(seen.has(corner), corner); look.destroy();
});
test("a trap of falling snakes saved before is one of the falling things now, and does all it did", () => {
  assert.ok(!TRAP_KINDS.some((k) => k.id === "snakes")); const old = cleanTrap({ kind: "snakes" }); assert.deepEqual([old.kind, old.form, old.warn, old.wait, old.amount, old.leaves], ["falls", "snakes", "none", 0, 2, true]);
  const own = cleanTrap({ kind: "snakes", amount: 3, wait: 2, warn: "shadow", leaves: false, when: "say" }); assert.deepEqual([own.form, own.amount, own.wait, own.warn, own.leaves, own.when], ["snakes", 3, 2, "shadow", false, "say"]);
  const saved = trapToSave({ kind: "snakes" }); assert.deepEqual(saved, { kind: "falls", warn: "none", wait: 0, form: "snakes" }); assert.deepEqual(cleanTrap(saved), old, "and the same once saved again");
});
test("where one trap is named, a falling thing goes by what falls", () => { const of = (kind, form) => trapName({ kind, form }); assert.equal(of("falls", "snakes"), "Falling snakes"); assert.equal(of("falls", "log"), "Falling log"); assert.equal(of("rocks", "many"), "Falling rocks"); assert.equal(of("own"), "Trap"); });
