import test from "node:test";
import assert from "node:assert/strict";
import { EDITOR_CSS, esc, topBarHtml, libraryHtml, inspectorHtml, timelineHtml, editorHtml, jb2aKeyName } from "../../scripts/ui/cutscene-editor-html.mjs";

const base = () => ({
  list: [{ id: "a", name: "The Lich wakes" }, { id: "b", name: "Second" }],
  cs: {
    id: "a", name: "The Lich wakes", keepEnd: false, length: 12,
    cam: [
      { id: "c1", t: 0, x: 10, y: 10, scale: 1, mode: "glide", glide: 0 },
      { id: "c2", t: 3, x: 20, y: 20, scale: 2, mode: "glide", glide: 2 },
      { id: "c3", t: 8, x: 30, y: 30, scale: 1.5, mode: "cut", glide: 0 },
    ],
    tokens: {
      T1: [{ id: "k1", t: 0, x: 1, y: 1, hidden: true }, { id: "k2", t: 4, x: 2, y: 2, hidden: false }],
      T2: [{ id: "k3", t: 0, x: 1, y: 1, hidden: false }],
    },
    clips: [
      { id: "w1", type: "text", t: 0.5, d: 2.5, text: "Hello <b>", x: 0, y: 0, font: "title", size: 48, color: "#ffffff", anim: "fade" },
      { id: "f1", type: "fx", t: 1, d: 2, source: "animater", recipe: "fire", x: 0, y: 0, scale: 1, loop: false },
      { id: "f2", type: "fx", t: 2, d: 2, source: "animater", recipe: "fire", x: 0, y: 0, scale: 1, loop: false },
      { id: "i1", type: "img", t: 1, d: 3, file: "art/scroll.webp", x: 0, y: 0, scale: 0.8 },
      { id: "s1", type: "sound", t: 3.4, d: 3, file: "sounds/rumble.ogg", volume: 0.8, fadeOut: 0 },
    ],
    waits: [7.6],
  },
  t: 3.2, playing: false, held: false, view: "dir", follow: true, canUndo: true, canRedo: false, sel: null, pps: 80,
  lib: {
    tab: "fx", fxSrc: "own", q: "", cat: "All", open: null, shown: 2,
    recipes: [{ id: "fire", name: "Fire burst", group: "Fire" }, { id: "rain", name: "Rain squall", group: "Weather" }],
    jb2a: null,
    images: [{ file: "art/scroll.webp", name: "Scroll" }],
    sounds: [{ file: "sounds/rumble.ogg", name: "Low rumble" }],
  },
  tokens: { T1: { name: "Lich", img: "l.webp", gone: false }, T2: { name: "Valeros", img: "v.webp", gone: false } },
  missing: new Set(),
});

const jb = () => [1, 2, 3, 4, 5].map((n) => ({
  key: "jb2a.k" + n, name: "Effect " + n, cat: "Fire", rep: 0,
  files: [{ file: `jb/${n}/red.webm`, label: "Red" }, { file: `jb/${n}/blue.webm`, label: "Blue" }],
}));

test("esc escapes the five characters", () => {
  assert.equal(esc(`<a href="x" t='y'>&`), "&lt;a href=&quot;x&quot; t=&#39;y&#39;&gt;&amp;");
  assert.equal(esc(null), "");
});

test("EDITOR_CSS is scoped and holds the panel sizes", () => {
  assert.match(EDITOR_CSS, /\.anim-cut-editor/);
  for (const px of ["44px", "250px", "300px"]) assert.ok(EDITOR_CSS.includes(px), px);
  assert.match(EDITOR_CSS, /pointer-events:\s*none/);
  // every rule is under the root class: no bare element selectors that could leak
  const sels = EDITOR_CSS.replace(/\/\*[\s\S]*?\*\//g, "").split("}").map((r) => r.split("{")[0].trim()).filter((s) => s && !s.startsWith("@"));
  for (const s of sels) for (const part of s.split(",")) assert.ok(part.trim().startsWith(".anim-cut-editor"), part);
});

test("top bar: picker, play, time, undo/redo, views, keepEnd, present", () => {
  const h = topBarHtml(base());
  assert.match(h, /The Lich wakes/);
  assert.match(h, /data-act="play"/);
  assert.match(h, /3\.2 \/ 12\.0 s/);
  assert.match(h, /data-act="undo"(?![^>]*disabled)/);
  assert.match(h, /data-act="redo"[^>]*disabled/);
  assert.match(h, /Director view/);
  assert.match(h, /Player view/);
  assert.match(h, /Tokens stay where it ends/);
  assert.match(h, /Present to players/);
  assert.match(h, /data-act="close"/);
  assert.doesNotMatch(h, /data-act="continue"/);
});

test("top bar: playing, held and unfollowed states", () => {
  const s = base();
  s.playing = true;
  assert.match(topBarHtml(s), /❚❚ Pause/);
  s.held = true;
  s.follow = false;
  const h = topBarHtml(s);
  assert.match(h, /data-act="continue"/);
  assert.match(h, /data-act="follow"/);
  s.view = "pl";
  assert.doesNotMatch(topBarHtml(s), /data-act="follow"/);
});

test("top bar escapes cutscene names", () => {
  const s = base();
  s.list = [{ id: "a", name: "<img onerror=x>" }];
  const h = topBarHtml(s);
  assert.doesNotMatch(h, /<img onerror/);
  assert.match(h, /&lt;img onerror=x&gt;/);
});

test("camera key inspector: Cut/Glide and glide slider max is the gap", () => {
  const s = base();
  s.sel = { kind: "cam", id: "c2" };
  const h = inspectorHtml(s);
  assert.match(h, /Camera at 3\.0s/);
  assert.match(h, /data-act="cam-mode" data-val="cut"/);
  assert.match(h, /data-act="cam-mode" data-val="glide"/);
  assert.match(h, /data-field="glide"[^>]*max="3\.0"/);
  assert.match(h, /200%/);
  assert.match(h, /data-act="key-delete"/);
  assert.match(h, /data-act="cam-frame" data-val="T1"/);
});

test("camera key inspector: first key has no mode but can be removed, cut key has no slider", () => {
  const s = base();
  s.sel = { kind: "cam", id: "c1" };
  let h = inspectorHtml(s);
  assert.match(h, /Where the cutscene opens/);
  assert.doesNotMatch(h, /cam-mode/);
  assert.match(h, /data-act="key-delete"/);
  assert.match(h, /next key opens the cutscene/);
  s.sel = { kind: "cam", id: "c3" };
  h = inspectorHtml(s);
  assert.doesNotMatch(h, /data-field="glide"/);
  assert.match(h, /jumps here at once/);
});

test("token key inspector: Visible/Hidden and effect on token", () => {
  const s = base();
  s.sel = { kind: "tokkey", tok: "T1", id: "k2" };
  const h = inspectorHtml(s);
  assert.match(h, /Lich/);
  assert.match(h, /data-act="tok-vis" data-val="1" class="on"/);
  assert.match(h, /data-act="tok-vis" data-val="0"/);
  assert.match(h, /Effect on Lich/);
  assert.match(h, /key-delete/);
  s.sel = { kind: "tokkey", tok: "T1", id: "k1" };
  assert.match(inspectorHtml(s), /data-act="key-delete">🗑 Remove this key/);
  s.cs.tokens.T1 = s.cs.tokens.T1.filter((k) => k.id === "k1");
  assert.match(inspectorHtml(s), /Take Lich out of the cutscene/);
});

test("token selected with no key near the playhead offers Appear and Vanish", () => {
  const s = base();
  s.sel = { kind: "tok", tok: "T1" };
  const h = inspectorHtml(s);
  assert.match(h, /data-act="tok-appear"/);
  assert.match(h, /data-act="tok-vanish"/);
  s.t = 4.02;
  assert.match(inspectorHtml(s), /data-act="tok-vis"/);
});

test("nothing selected shows How it works", () => {
  assert.match(inspectorHtml(base()), /How it works/);
});

test("text clip inspector", () => {
  const s = base();
  s.sel = { kind: "clip", id: "w1" };
  const h = inspectorHtml(s);
  assert.match(h, /<textarea[^>]*data-field="text"[^>]*>Hello &lt;b&gt;<\/textarea>/);
  for (const f of ["font", "size", "who"]) assert.match(h, new RegExp(`data-field="${f}"`));
  assert.match(h, /data-act="text-color"/);
  assert.match(h, /data-act="text-anim" data-val="type"/);
  assert.match(h, /data-field="t"/);
  assert.match(h, /data-field="d"/);
  assert.match(h, /data-act="clip-dup"/);
  assert.match(h, /data-act="clip-delete"/);
  assert.match(h, /Lich/);
});

test("animater fx clip inspector", () => {
  const s = base();
  s.sel = { kind: "clip", id: "f1" };
  const h = inspectorHtml(s);
  assert.match(h, /Fire burst/);
  assert.match(h, /data-field="fx-scale"/);
  assert.match(h, /data-field="fx-recipe"/);
  assert.match(h, /<option value="">A spot on the map/);
});

test("jb2a fx clip inspector: look select and loop", () => {
  const s = base();
  s.lib.jb2a = jb();
  s.cs.clips.push({ id: "j1", type: "fx", t: 5, d: 2, source: "jb2a", key: "jb2a.k2", look: "jb/2/blue.webm", file: "jb/2/blue.webm", x: 0, y: 0, scale: 1, loop: true, on: "T2" });
  s.sel = { kind: "clip", id: "j1" };
  const h = inspectorHtml(s);
  assert.match(h, /Effect 2/);
  assert.match(h, /data-field="jb-look"/);
  assert.match(h, /<option value="jb\/2\/blue.webm" selected>Blue/);
  assert.match(h, /data-act="fx-loop" data-val="1" class="on"/);
  assert.match(h, /<option value="T2" selected>🔗 Valeros/);
  assert.match(h, /<video muted loop playsinline preload="none" data-vsrc="jb\/2\/blue.webm"/);
});

test("picture and sound clip inspectors", () => {
  const s = base();
  s.sel = { kind: "clip", id: "i1" };
  assert.match(inspectorHtml(s), /data-field="img-scale"/);
  s.sel = { kind: "clip", id: "s1" };
  const h = inspectorHtml(s);
  assert.match(h, /data-field="volume"/);
  assert.match(h, /data-field="fadeOut"/);
});

test("user text is escaped everywhere", () => {
  const s = base();
  const evil = `"><script>alert(1)</script>`;
  s.cs.clips[0].text = evil;
  s.cs.clips[0].color = evil;
  s.cs.clips[3].file = evil;
  s.tokens.T1.name = evil;
  s.lib.recipes[0].name = evil;
  s.lib.images[0].name = evil;
  s.lib.sounds[0].name = evil;
  s.lib.q = evil;
  s.sel = { kind: "clip", id: "w1" };
  for (const tab of ["fx", "text", "img", "sound"]) {
    s.lib.tab = tab;
    for (const h of [libraryHtml(s), inspectorHtml(s), timelineHtml(s), topBarHtml(s)]) assert.doesNotMatch(h, /<script>/);
  }
  assert.match(timelineHtml(s), /&lt;script&gt;/);
});

test("timeline rows are in spec order", () => {
  const h = timelineHtml(base());
  const at = (s) => h.indexOf(s);
  const order = ["Camera", "Lich", "Valeros", "Words", "Effects", "Pictures", "Sound"].map(at);
  assert.ok(order.every((n) => n >= 0), String(order));
  assert.deepEqual([...order].sort((a, b) => a - b), order);
  assert.match(h, /data-row="ruler"/);
});

test("a gone token gets a (gone) row", () => {
  const s = base();
  s.tokens.T1 = { name: "Lich", gone: true };
  delete s.tokens.T2;
  const h = timelineHtml(s);
  assert.match(h, /Lich \(gone\)/);
  assert.match(h, />♟ \(gone\)</);
});

test("overlapping clips go to lane 2 and X(t) = 10 + t * pps", () => {
  const h = timelineHtml(base());
  assert.match(h, /data-clip="f1"[^>]*data-lane="0"/);
  assert.match(h, /data-clip="f2"[^>]*data-lane="1"/);
  assert.match(h, /data-clip="f2"[^>]*style="left:170px;width:160px;top:31px"/);
  assert.match(h, /data-clip="f1"[^>]*style="left:90px;width:160px;top:3px"/);
  // a non-overlapping clip stays on lane 0
  assert.match(h, /data-clip="w1"[^>]*data-lane="0"/);
});

test("wait marker sits at X(w), playhead at X(t)", () => {
  const h = timelineHtml(base());
  assert.match(h, /data-wait="7.6"[^>]*style="left:618px"/);
  assert.match(h, /class="playhead" style="left:266px"/);
});

test("keys: camera cut, token hidden, selection", () => {
  const s = base();
  s.sel = { kind: "tokkey", tok: "T1", id: "k1" };
  const h = timelineHtml(s);
  assert.match(h, /data-key="cam:c3"[^>]*>/);
  assert.match(h, /class="key cam cut"[^>]*data-key="cam:c3"/);
  assert.match(h, /class="key tk hid sel"[^>]*data-key="tok:T1:k1"/);
  assert.match(h, /data-edge="l"/);
  assert.match(h, /data-edge="r"/);
});

test("missing clip gets the missing class and a warning icon", () => {
  const s = base();
  s.missing = new Set(["i1"]);
  const h = timelineHtml(s);
  assert.match(h, /class="clip img missing"[^>]*data-clip="i1"/);
  assert.match(h, /⚠/);
  assert.doesNotMatch(timelineHtml(base()), /⚠/);
});

test("timeline toolbar", () => {
  const h = timelineHtml(base());
  for (const a of ["wait-add", "split", "delete-selection"]) assert.match(h, new RegExp(`data-act="${a}"`));
  assert.match(h, /data-field="pps"[^>]*value="80"/);
});

test("library: animater effects filter by search and category", () => {
  const s = base();
  let h = libraryHtml(s);
  assert.match(h, /data-drag="fx:fire"/);
  assert.match(h, /data-drag="fx:rain"/);
  assert.doesNotMatch(h, /data-act="lib-src"/);
  s.lib.q = "rain";
  h = libraryHtml(s);
  assert.doesNotMatch(h, /data-drag="fx:fire"/);
  s.lib.q = "";
  s.lib.cat = "Fire";
  h = libraryHtml(s);
  assert.doesNotMatch(h, /data-drag="fx:rain"/);
});

test("library: no jb2a hides the switch", () => {
  const s = base();
  s.lib.jb2a = null;
  s.lib.fxSrc = "jb2a";
  const h = libraryHtml(s);
  assert.doesNotMatch(h, /JB2A/);
  assert.match(h, /data-drag="fx:fire"/);
});

test("library: jb2a grid shows `shown` items plus Show more", () => {
  const s = base();
  s.lib.jb2a = jb();
  s.lib.fxSrc = "jb2a";
  s.lib.shown = 2;
  const h = libraryHtml(s);
  assert.match(h, /data-act="lib-src" data-val="jb2a"[^>]*>JB2A/);
  assert.equal((h.match(/data-act="jb-open"/g) || []).length, 2);
  assert.match(h, /Show more \(3 left\)/);
  assert.match(h, /<video muted loop playsinline preload="none" data-vsrc="jb\/1\/red.webm"/);
  assert.doesNotMatch(h, /data-src=/);
  s.lib.shown = 40;
  assert.doesNotMatch(libraryHtml(s), /Show more/);
});

test("library: open jb2a entry lists all looks", () => {
  const s = base();
  s.lib.jb2a = jb();
  s.lib.fxSrc = "jb2a";
  s.lib.open = "jb2a.k3";
  const h = libraryHtml(s);
  assert.match(h, /Effect 3/);
  assert.match(h, /2 looks/);
  assert.match(h, /data-drag="jb2a\|jb2a\.k3\|jb\/3\/red\.webm"/);
  assert.match(h, /data-drag="jb2a\|jb2a\.k3\|jb\/3\/blue\.webm"/);
  assert.match(h, /data-act="jb-back"/);
  assert.doesNotMatch(h, /Show more/);
});

test("library: text, images and sound tabs", () => {
  const s = base();
  s.lib.tab = "text";
  let h = libraryHtml(s);
  for (const k of ["title", "speech", "hand", "rune"]) assert.match(h, new RegExp(`data-drag="text:${k}"`));
  s.lib.tab = "img";
  h = libraryHtml(s);
  assert.match(h, /data-drag="img:art\/scroll.webp"/);
  assert.match(h, /data-act="pick-image"/);
  s.lib.tab = "sound";
  h = libraryHtml(s);
  assert.match(h, /data-drag="sound:sounds\/rumble.ogg"/);
  assert.match(h, /data-act="sound-preview" data-val="sounds\/rumble.ogg"/);
  assert.match(h, /data-act="pick-sound"/);
});

test("editorHtml wraps the four panels in the root class", () => {
  const h = editorHtml(base());
  assert.match(h, /^<div class="anim-cut-editor"/);
  for (const c of ["ce-top", "ce-lib", "ce-mid", "ce-insp", "ce-tl"]) assert.match(h, new RegExp(`class="${c}"`));
});

// ---- Task 5: deferred review findings ----
test("heads column stays put when the timeline scrolls sideways", () => {
  assert.match(EDITOR_CSS, /\.heads\{[^}]*position:sticky;left:0/);
});

test("a recipe with no name does not throw and lists as blank", () => {
  const s = base();
  s.lib.recipes.push({ id: "odd", name: null, group: "Fire" });
  s.lib.q = "fi";
  assert.doesNotThrow(() => libraryHtml(s));
  s.lib.q = "";
  assert.match(libraryHtml(s), /data-drag="fx:odd"/);
});

test("a token on the scene with an empty name is labelled Token", () => {
  const s = base();
  s.tokens.T2 = { name: "", img: "", gone: false };
  const tl = timelineHtml(s);
  assert.match(tl, /♟ Token</);
  assert.doesNotMatch(tl, /\(gone\)/);
  s.sel = { kind: "tokkey", tok: "T2", id: "k3" };
  assert.match(inspectorHtml(s), /<h3>♟ Token<\/h3>/);
});

test("the ruler stays bounded for a long cutscene", () => {
  const s = base();
  s.cs.length = 3600;
  const ticks = timelineHtml(s).match(/class="tick/g) ?? [];
  assert.ok(ticks.length <= 1000, `too many ticks: ${ticks.length}`);
  assert.ok(ticks.length >= 100);
});

test("the ruler has a length handle at X(length)", () => {
  const s = base();
  assert.match(timelineHtml(s), /<div class="lenend" data-len="1" style="left:970px"/);
});

test("library: jb2a quick categories are the library's own, biggest first", () => {
  const s = base();
  s.lib.jb2a = [...jb(), { key: "jb2a.z", name: "Z", cat: "Ice", rep: 0, files: [{ file: "z.webm", label: "A" }] }];
  s.lib.fxSrc = "jb2a";
  const chips = [...libraryHtml(s).matchAll(/data-act="lib-cat" data-val="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(chips, ["All", "Fire", "Ice"]);
});

test("library: the sound tab has a search box that filters by name", () => {
  const s = base();
  s.lib.tab = "sound";
  s.lib.sounds = [{ file: "a.ogg", name: "Low rumble" }, { file: "b.ogg", name: "Bell" }];
  let h = libraryHtml(s);
  assert.match(h, /data-field="lib-q" placeholder="Search sounds/);
  assert.match(h, /data-drag="sound:b.ogg"/);
  s.lib.q = "RUM";
  h = libraryHtml(s);
  assert.match(h, /data-drag="sound:a.ogg"/);
  assert.doesNotMatch(h, /data-drag="sound:b.ogg"/);
});

test("top bar fits: it never wraps or clips, the cutscene list is capped, Follow is short, views shrink to icons", () => {
  assert.match(EDITOR_CSS, /\.ce-top\{[^}]*overflow:hidden/);
  assert.match(EDITOR_CSS, /\.ce-top>\*\{flex:none;white-space:nowrap\}/);
  assert.match(EDITOR_CSS, /\.ce-top select\{max-width:180px/);
  assert.match(EDITOR_CSS, /@media \(max-width:1400px\)\{[^}]*\.ce-top \.lbl\{display:none\}/);
  const h = topBarHtml({ ...base(), follow: false });
  assert.match(h, /<button data-act="follow" title="Follow the camera again">🎥 Follow<\/button>/);
  assert.doesNotMatch(h, />🎥 Follow the camera again</);
  // Each view keeps its name in its tooltip for when only its icon shows.
  assert.match(h, /data-val="dir"[^>]*title="Director view: [^"]+"><span class="ico">[^<]+<\/span><span class="lbl">Director view<\/span>/);
  assert.match(h, /data-val="pl"[^>]*title="Player view: [^"]+"><span class="ico">[^<]+<\/span><span class="lbl">Player view<\/span>/);
});

test("a JB2A clip whose key is not a library entry still reads as a name, not the raw key", () => {
  assert.equal(jb2aKeyName("jb2a.explosion.01"), "Explosion 01");
  assert.equal(jb2aKeyName("jb2a.magic_signs.rune"), "Magic Signs Rune");
  const s = base();
  s.lib.jb2a = [{ key: "jb2a.explosion", name: "Explosion", cat: "Explosion", rep: 0, files: [{ file: "j/e01b.webm", label: "01 Blue" }] }];
  s.cs.clips.push({ id: "j1", type: "fx", t: 5, d: 2, source: "jb2a", key: "jb2a.explosion.01", file: "j/e01b.webm", look: "Blue", x: 0, y: 0, scale: 1, loop: true });
  const tl = timelineHtml(s);
  assert.match(tl, /JB2A Explosion 01 · Blue/);
  assert.doesNotMatch(tl, /jb2a\.explosion\.01 ·/);
  const insp = inspectorHtml({ ...s, sel: { kind: "clip", id: "j1" } });
  assert.match(insp, /<h3>✦ Explosion 01 <span class="jbtag">JB2A<\/span>/);
  // Its looks come from the entry that holds its file.
  assert.match(insp, /<option value="j\/e01b\.webm" selected>01 Blue<\/option>/);
});

test('a selected wait is highlighted and the inspector offers to remove it', () => {
  const cs = { id: 'a', name: 'A', length: 10, cam: [], tokens: {}, clips: [], waits: [2.5] };
  const s = { cs, t: 0, sel: { kind: 'wait', t: 2.5 }, tokens: {}, pps: 80 };
  assert.match(timelineHtml(s), /class="wait sel" data-wait="2.5"/);
  const h = inspectorHtml(s);
  assert.match(h, /Wait at 2\.5s/);
  assert.match(h, /data-act="delete-selection"/);
});

test('an effect on a token: the clip says 🔗 and the inspector picks the token or detaches', () => {
  const cs = { id: 'a', name: 'A', length: 10, cam: [], tokens: {}, waits: [],
    clips: [{ id: 'f1', type: 'fx', source: 'animater', recipe: 'boom', t: 0, d: 2, x: 0, y: 0, scale: 1, on: 'T1' }] };
  const s = { cs, t: 0, sel: { kind: 'clip', id: 'f1' }, tokens: { T1: { name: 'Lich', gone: false }, T2: { name: 'Guard', gone: false } }, pps: 80, lib: { recipes: [] } };
  assert.match(timelineHtml(s), /🔗 Lich/);
  let h = inspectorHtml(s);
  assert.match(h, /data-field="fx-on"/);
  assert.match(h, /<option value="T1" selected>🔗 Lich/);
  assert.match(h, /<option value="T2">🔗 Guard/);
  assert.match(h, /data-act="fx-detach"/);
  delete cs.clips[0].on;
  h = inspectorHtml(s);
  assert.doesNotMatch(h, /fx-detach/);
  assert.match(h, /Drag it onto a token/);
});

test('the top bar has a Stop button beside Play', () => {
  const s = { cs: { id: 'a', name: 'A', length: 10, cam: [], tokens: {}, clips: [], waits: [] }, all: [], t: 3, playing: true };
  assert.match(topBarHtml(s), /data-act="play"[^>]*>❚❚ Pause<\/button><button data-act="stop"/);
});

test('the sound being auditioned shows ■ to stop it; the others show ▶', () => {
  const s = { cs: { id: 'a', name: 'A', length: 10, cam: [], tokens: {}, clips: [], waits: [] }, t: 0, lib: { tab: 'sound', q: '', hearing: 'a.ogg', sounds: [{ file: 'a.ogg', name: 'A' }, { file: 'b.ogg', name: 'B' }] } };
  const h = libraryHtml(s);
  assert.match(h, /data-act="sound-preview" data-val="a.ogg" class="on"[^>]*title="Stop">■/);
  assert.match(h, /data-act="sound-preview" data-val="b.ogg"[^>]*title="Listen">▶/);
});

test("a word with moves shows its marks on its bar, one row per move to go to or delete, and Clear all for several", () => {
  const cs = { id: "x", name: "T", length: 10, cam: [], tokens: {}, waits: [], clips: [{ id: "w", type: "text", t: 1, d: 4, text: "Go", x: 0, y: 0, font: "title", size: 48, color: "#fff", anim: "fade", moves: [{ id: "m", t: 2, x: 5, y: 5 }] }] };
  const s = { cs, t: 0, sel: { kind: "clip", id: "w" }, tokens: {}, lib: {}, zoom: 1 };
  assert.match(timelineHtml(s), /class="mv"/);
  assert.match(inspectorHtml(s), /data-act="clip-move-del" data-val="m"/);
  assert.match(inspectorHtml(s), /data-act="clip-move-go" data-val="m"[^>]*>◆ 3.0 s/);
  assert.doesNotMatch(inspectorHtml(s), /clip-moves-clear/);
  cs.clips[0].moves.push({ id: "m2", t: 3, x: 1, y: 1 });
  assert.match(inspectorHtml(s), /data-act="clip-moves-clear"/);
  assert.equal(inspectorHtml(s).match(/clip-move-del/g).length, 2);
  cs.clips[0].moves = undefined;
  assert.doesNotMatch(timelineHtml(s), /class="mv"/);
  assert.doesNotMatch(inspectorHtml(s), /clip-moves-clear/);
});

test('pieces: library tab of cuts, inspector knobs, timeline row', () => {
  const lib = libraryHtml({ lib: { tab: 'frag' } });
  assert.match(lib, /data-drag="frag:halves"/);
  assert.match(lib, /data-drag="frag:dust"/);
  assert.match(lib, /data-val="frag" class="on"/);
  const clip = { id: 'p1', type: 'frag', t: 1, d: 1.5, on: 'T1', frag: { pattern: 'shards', pieces: 7, seed: 3 } };
  const s = { cs: { length: 10, cam: [], tokens: {}, clips: [clip], waits: [] }, sel: { kind: 'clip', id: 'p1' }, tokens: { T1: { name: 'Goblin' } }, t: 1 };
  const insp = inspectorHtml(s);
  for (const f of ['frag-on', 'frag-pattern', 'frag-behavior', 'frag-tint', 'frag-pieces', 'frag-angle', 'frag-spread', 'frag-spin', 'frag-fall']) assert.match(insp, new RegExp(`data-field="${f}"`));
  assert.match(insp, /data-act="frag-reseed"/);
  assert.match(insp, /value="absorb">Drawn to a token/);
  assert.match(insp, /<svg class="an-fragments-preview"/);
  // halves has one fixed count: no "How many" slider
  assert.ok(!/frag-pieces/.test(inspectorHtml({ ...s, cs: { ...s.cs, clips: [{ ...clip, frag: { pattern: 'halves', seed: 3 } }] } })));
  const tl = timelineHtml({ ...s, pps: 80 });
  assert.match(tl, /data-row="frag"/);
  assert.match(tl, /Shards · Goblin/);
});

test('pieces: like a finisher, cut along a token, drawn to a token, overlay, drift and fade', () => {
  const clip = { id: 'p1', type: 'frag', t: 1, d: 1.5, on: 'T1', frag: { pattern: 'shards', pieces: 7, seed: 3, drift: 0.4, fade: 900 } };
  const s = { cs: { length: 10, cam: [], tokens: {}, clips: [clip], waits: [] }, sel: { kind: 'clip', id: 'p1' }, tokens: { T1: { name: 'Goblin' }, T2: { name: 'Wizard' } }, t: 1 };
  const insp = inspectorHtml(s);
  assert.match(insp, /data-field="frag-like"[\s\S]*value="soul-drain">Soul drain/);
  assert.match(insp, /data-act="frag-cutby" data-val="angle" class="on"/);
  assert.match(insp, /data-field="frag-angle"/);
  assert.ok(!/data-field="frag-cutfrom"/.test(insp));
  assert.ok(!/data-field="frag-toward"/.test(insp));
  assert.match(insp, /data-field="frag-fx"[\s\S]*value="Frozen Solid"/);
  assert.match(insp, /data-field="frag-drift"[^>]*value="0.4"/);
  assert.match(insp, /data-field="frag-fade"[^>]*value="0.9"/, 'fade in seconds');
  // Cut from the Wizard, pieces drawn into the Wizard: the token pickers show (never the broken token itself), the angle goes.
  const by = inspectorHtml({ ...s, cs: { ...s.cs, clips: [{ ...clip, frag: { ...clip.frag, cutFrom: 'T2', behavior: 'absorb', toward: 'T2' } }] } });
  assert.match(by, /data-act="frag-cutby" data-val="token" class="on"/);
  assert.match(by, /data-field="frag-cutfrom"[^>]*>(?:(?!<\/select>)[\s\S])*value="T2" selected>Wizard/);
  assert.match(by, /data-field="frag-toward"[^>]*>(?:(?!<\/select>)[\s\S])*value="T2" selected>Wizard/);
  assert.ok(!/data-field="frag-toward"[^>]*>(?:(?!<\/select>)[\s\S])*value="T1"/.test(by));
  assert.ok(!/data-field="frag-angle"/.test(by));
});

test('World tab: break a token, props & lights, time of day, weather', () => {
  const lib = libraryHtml({ lib: { tab: 'frag' } });
  assert.match(lib, /🌍<\/b>World/);
  for (const sec of ['Break a token', 'Props &amp; lights', 'Time of day', 'Weather']) assert.ok(lib.includes(sec), sec);
  assert.match(lib, /data-drag="frag:shards"/);
  assert.match(lib, /data-drag="world:prop"/);
  assert.match(lib, /data-drag="world:light"/);
  assert.match(lib, /data-act="sun-add" data-val="18"/);
  assert.match(lib, /data-drag="world:sun:6"/);
  assert.match(lib, /data-drag="wx:rain"/);
  assert.match(lib, /data-drag="wx:thunderstorm"/);
});

test('prop clip: inspector picks the prop and damage, warns it is real, has its row', () => {
  const clip = { id: 'p1', type: 'prop', t: 6.5, d: 1.2, tile: 'TL1', damage: 'fire' };
  const s = { cs: { length: 10, cam: [], tokens: {}, clips: [clip], waits: [], sun: [] }, sel: { kind: 'clip', id: 'p1' }, tokens: {}, t: 6.5, props: [{ id: 'TL1', name: 'Barrel' }, { id: 'TL2', name: 'Crate' }] };
  const insp = inspectorHtml(s);
  assert.match(insp, /🪓 Barrel/);
  assert.match(insp, /data-field="prop-tile"/);
  assert.match(insp, /<option value="TL1" selected>Barrel/);
  assert.match(insp, /data-field="prop-damage"/);
  assert.match(insp, /<option value="fire" selected>Fire/);
  assert.match(insp, /Present breaks it for real/);
  const gone = inspectorHtml({ ...s, props: [] });
  assert.match(gone, /A prop that is gone/);
  const tl = timelineHtml({ ...s, pps: 80 });
  assert.match(tl, /data-row="prop"/);
  assert.match(tl, /Barrel · fire/);
});

test('light clip: inspector turns it on, off or changes it, warns it is real, has its row', () => {
  const off = { id: 'l1', type: 'light', t: 1, d: 1.5, light: 'AL1', turn: 'off' };
  const red = { id: 'l2', type: 'light', t: 7, d: 0.6, light: 'AL1', turn: 'change', color: '#ff4d4d', bright: 140, anim: 'torch' };
  const s = { cs: { length: 10, cam: [], tokens: {}, clips: [off, red], waits: [], sun: [] }, sel: { kind: 'clip', id: 'l1' }, tokens: {}, t: 1, lights: [{ id: 'AL1', name: 'Torch 2' }, { id: 'AL2', name: 'Brazier' }] };
  const a = inspectorHtml(s);
  assert.match(a, /💡 Torch 2/);
  assert.match(a, /data-field="light-light"/);
  assert.match(a, /<option value="AL1" selected>Torch 2/);
  assert.match(a, /data-act="light-turn" data-val="off" class="on"/);
  assert.match(a, /data-field="light-fade"/);
  assert.doesNotMatch(a, /data-field="light-bright"/, 'colour and brightness only for a change');
  assert.match(a, /Present changes the light for real; it stays off after/);
  const b = inspectorHtml({ ...s, sel: { kind: 'clip', id: 'l2' } });
  assert.match(b, /data-act="light-turn" data-val="change" class="on"/);
  assert.match(b, /data-act="light-color" data-val="#ff4d4d" style="background:#ff4d4d"/);
  assert.match(b, /class="sw on" data-act="light-color" data-val="#ff4d4d"/);
  assert.match(b, /data-field="light-bright"[^>]*value="140"/);
  assert.match(b, /data-act="light-anim" data-val="torch" class="on"/);
  assert.match(b, /it stays like this after/);
  assert.match(inspectorHtml({ ...s, lights: [] }), /A light that is gone/);
  const tl = timelineHtml({ ...s, pps: 80 });
  assert.match(tl, /data-row="light"/);
  assert.match(tl, /Torch 2 → off/);
  assert.match(tl, /Torch 2 → changes/);
});

test('sun row: keys with their hour beside them; inspector sets the time and says where the clock goes', () => {
  const sun = [{ id: 's1', t: 0, hour: 17, mode: 'glide' }, { id: 's2', t: 5, hour: 19.5, mode: 'glide' }, { id: 's3', t: 9, hour: 22, mode: 'cut' }];
  const s = { cs: { length: 10, cam: [], tokens: {}, clips: [], waits: [], sun }, sel: { kind: 'sun', id: 's2' }, tokens: {}, t: 5, clock: 15 + 20 / 60, pps: 80 };
  const tl = timelineHtml(s);
  assert.match(tl, /data-row="sun"/);
  assert.match(tl, /class="key sun sel" data-key="sun:s2"/);
  assert.match(tl, /class="key sun cut" data-key="sun:s3"/);
  assert.match(tl, /<span class="sunhr" style="left:\d+px">19:30<\/span>/);
  assert.match(tl, /class="sunseg"/);
  const insp = inspectorHtml(s);
  assert.match(insp, /☀ Sun at 5\.0s/);
  assert.match(insp, /data-field="sun-time" type="time" value="19:30"/);
  assert.match(insp, /data-act="sun-hour" data-val="6"/);
  assert.match(insp, /data-act="sun-mode" data-val="glide" class="on"/);
  assert.match(insp, /moves forward to 22:00 \(it is 15:20 now\)/);
  assert.match(insp, /data-act="key-delete"/);
  const first = inspectorHtml({ ...s, sel: { kind: 'sun', id: 's1' } });
  assert.doesNotMatch(first, /data-act="sun-mode"/, 'the first key has nothing to glide from');
  assert.match(inspectorHtml({ ...s, clock: null, sel: { kind: 'sun', id: 's1' } }), /moves forward to 22:00\./);
});

test('weather clip: inspector picks the weather, strength and wind, warns it is real, has its row', () => {
  const clip = { id: 'w1', type: 'wx', t: 3, d: 9, weather: 'rain', strength: 0.7 };
  const s = { cs: { length: 12, cam: [], tokens: {}, clips: [clip], waits: [], sun: [] }, sel: { kind: 'clip', id: 'w1' }, tokens: {}, t: 3, pps: 80 };
  const insp = inspectorHtml(s);
  assert.match(insp, /🌧 Rain/);
  assert.match(insp, /data-field="wx-weather"/);
  assert.match(insp, /<option value="rain" selected>/);
  assert.match(insp, /data-field="wx-strength"[^>]*value="70"/);
  assert.match(insp, /data-field="wx-wind"/);
  assert.match(insp, /<option value="" selected>As now<\/option>/);
  assert.match(insp, /Present sets the scene's weather for real/);
  assert.match(inspectorHtml({ ...s, cs: { ...s.cs, clips: [{ ...clip, windFrom: 'nw' }] } }), /<option value="nw" selected>/);
  const tl = timelineHtml(s);
  assert.match(tl, /data-row="wx"/);
  assert.match(tl, /🌧 Rain · 70%/);
});

test('finishers: World cards in Flung and In place, a 🗡 Finishers row, and the inspector', () => {
  const lib = libraryHtml({ lib: { tab: 'frag' } });
  assert.ok(lib.includes('Finish a token'));
  assert.match(lib, /Flung[\s\S]*data-drag="fin:launch"[\s\S]*In place[\s\S]*data-drag="fin:cleave"/);
  assert.ok(!/data-drag="fin:slice-in-half"/.test(lib), 'pieces finishers stay under Break a token');
  const clip = { id: 'f1', type: 'fin', t: 4, d: 1.3, on: 'T1', finisher: 'launch', from: 'T2', angle: 0, effects: true };
  const s = { cs: { length: 10, cam: [], tokens: {}, clips: [clip], waits: [] }, sel: { kind: 'clip', id: 'f1' }, tokens: { T1: { name: 'Goblin' }, T2: { name: 'Wizard' }, T3: { name: 'Archer' } }, t: 4 };
  const tl = timelineHtml({ ...s, pps: 80 });
  assert.match(tl, /🗡 Finishers/);
  assert.match(tl, /data-row="fin"/);
  assert.match(tl, /Launch · Goblin/);
  assert.ok(!/data-clip="f1"[^>]*>(?:(?!<\/div>)[\s\S])*data-edge/.test(tl), 'no length edges on a finisher');
  const insp = inspectorHtml(s);
  assert.match(insp, /data-field="fin-id"[\s\S]*<optgroup label="Flung">[\s\S]*value="launch" selected>Launch[\s\S]*<optgroup label="In place">/);
  assert.match(insp, /data-field="fin-on"[^>]*>(?:(?!<\/select>)[\s\S])*value="T1" selected>Goblin/);
  assert.match(insp, /data-act="fin-by" data-val="token" class="on"/);
  assert.match(insp, /data-field="fin-from"[^>]*>(?:(?!<\/select>)[\s\S])*value="T2" selected>Wizard/);
  assert.ok(!/data-field="fin-from"[^>]*>(?:(?!<\/select>)[\s\S])*value="T1"/.test(insp), 'never struck by itself');
  assert.ok(!/data-field="fin-angle"/.test(insp));
  assert.match(insp, /data-field="fin-effects"[^>]*checked/);
  assert.match(insp, /lands 3 squares away/);
  assert.match(insp, /data-field="d"[^>]*disabled/, "the finisher's own length");
  // By an angle; an in-place one that vanishes.
  const ang = inspectorHtml({ ...s, cs: { ...s.cs, clips: [{ ...clip, from: undefined, angle: 45, finisher: 'ash', effects: false }] } });
  assert.match(ang, /data-act="fin-by" data-val="angle" class="on"/);
  assert.match(ang, /data-field="fin-angle"[^>]*value="45"/);
  assert.match(ang, /vanishes/);
  assert.ok(!/data-field="fin-effects"[^>]*checked/.test(ang));
});
