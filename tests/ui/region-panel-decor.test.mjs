import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { decorSummary, moreSections, panelSections, summaryOf } from '../../scripts/ui/region-panel-model.mjs';
import { SECTIONS } from '../../scripts/ui/region-panel-sections.mjs';
import { decorSettings } from '../../scripts/engines/motion/decor-regions.mjs';

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
// The brush moved to shell/map-painting.mjs; these guards are about the Foundry side as a whole, so they read both.
const shell = () => `${read('scripts/main.mjs')}\n${read('scripts/shell/map-painting.mjs')}`;

test('the Decorations section: its summary says where, how many kinds and what was painted by hand', () => {
  assert.equal(summaryOf('decor', {}), 'None');
  assert.equal(summaryOf('decor', { decor: { on: true, where: 'cave', kinds: { rock: {}, bones: { off: true } }, brushed: [{}, {}] } }), 'Underground, 1 kind, 2 by hand');
  assert.equal(summaryOf('decor', { decor: { on: true, kinds: { rock: {}, oak: {} } } }), 'Outdoors, 2 kinds');
});

test('any region whose decorations are on shows the section; others can add it', () => {
  assert.ok(panelSections('water', { decor: { on: true } }).some((s) => s.id === 'decor'));
  assert.ok(moreSections('water', {}).some((s) => s.id === 'decor'));
});

test('an unticked kind keeps its size and amount but scatters nothing', () => {
  const s = decorSettings({ on: true, kinds: { rock: { size: 2, amount: 1, off: true }, oak: { size: 1, amount: 1 } } });
  assert.deepEqual(Object.keys(s.kinds), ['oak']);
});

test('the panel saves where, how dense and how big; no per-kind size rows, Reshuffle, Clear by hand or Trunks', () => {
  const sections = read('scripts/ui/region-panel-sections.mjs');
  assert.match(sections, /decor: decorSection/);
  for (const saved of ['decor: { where', 'decor: { density', 'decor: { scale']) assert.match(sections, new RegExp(saved));
  // (Kind ticks and the region's own brush came back on Paulomat's ask, as chips and one button: still no size sliders per kind.)
  for (const gone of ["'Reshuffle'", "'Clear by hand'", "'Trunks block movement", 'an-rp-decor-kinds', 'decorKindRow']) assert.doesNotMatch(sections, new RegExp(gone));
  const main = shell();
  assert.match(main, /createRegionPanel\(\{ brush: \(doc\) => startDecorBrush\(doc\)/);
  assert.match(main, /decorSettings\(region\.flags\?\.\[ID\]\?\.decor\)/);
});

test('a brush stroke on open ground makes a region of circles along it, not one every dab', async () => {
  const { strokeShapes, circleArea } = await import('../../scripts/engines/motion/decor-regions.mjs');
  const dabs = Array.from({ length: 20 }, (_, i) => [100 + i * 10, 200, 60]), shapes = strokeShapes(dabs);
  assert.ok(shapes.length >= 5 && shapes.length < 20);
  for (const s of shapes) { assert.equal(s.type, 'ellipse'); assert.equal(s.radiusX, 60); assert.equal(s.hole, false); }
  assert.equal(strokeShapes([]).length, 0);
  assert.equal(circleArea(0, 0, 10).length, 32);
});

test('the brush bar offers each place its own kinds and remembers what is ticked', async () => {
  const { brushKindsFor, brushChoices } = await import('../../scripts/ui/decor-brush-bar.mjs');
  assert.ok(brushKindsFor('surface').includes('oak') && !brushKindsFor('surface').includes('stalagmite'));
  assert.ok(brushKindsFor('cave').includes('stalagmite') && brushKindsFor('cave').includes('rock'));
  const c = brushChoices(); assert.equal(c.where, 'surface'); assert.ok(c.size > 0 && c.thick > 0);
  // It paints one kind at a time: picking a chip puts out the one lit before.
  assert.equal(c.kinds.length, 1);
  const bar = read('scripts/ui/decor-brush-bar.mjs');
  assert.match(bar, /const pick = \(id\) => \{ if \(lock\) lock\.pick = id; else remembered\.kinds\[remembered\.where\] = \[id\]; remembered\.ownDecor = null; draw\(\); onChange\(\); \};/);
  assert.doesNotMatch(bar, /Select all/);
  // Its Decoration size scales what it lays, on open ground and on top of a region's own scale.
  assert.equal(c.scale, 1);
  assert.match(bar, /slider\('Decoration size', BRUSH_SCALE, 'scale', 0\.1\)/);
  const main = shell();
  assert.match(main, /density: c\.thick, scale: c\.scale, turn: c\.turn, own: /);
});

test('the Decorations tool sits in Animater\'s controls and can be hidden', () => {
  const main = shell();
  assert.match(main, /name: "animaterDecorate"[^\n]*icon: "fa-solid fa-paintbrush"[^\n]*visible: toolShown\("toolDecorate"\)/);
  // (The brush itself lives in shell/map-painting.mjs, so the button asks it whether it is already painting.)
  assert.match(main, /onChange: \(\) => \(mapPainting\?\.brushing\(\) \? stopDecorBrush\(\) : startDecorBrush\(\)\)/);
  assert.match(main, /\['toolDecorate','Show the Map painting button'/);
  assert.match(main, /const data = \{ name: "Decorations", color: "#7a9a4a", shapes: strokeShapes\(circles\)/);
  assert.match(main, /await canvas\.scene\.createEmbeddedDocuments\("Region", \[data\]\)/);
  assert.match(read('scripts/ui/settings-window.mjs'), /\["toolDecorate", "Map painting"\]/, 'a tick in the Buttons in the Animater controls row');
  // A stroke is heard on the window first and kept from Foundry's canvas, so its drag-select box never shows.
  assert.match(main, /window\.addEventListener\("pointerdown", down, true\); window\.addEventListener\("pointermove", move, true\)/);
  assert.match(main, /if \(e\.button !== 0\) return; e\.stopImmediatePropagation\(\); e\.preventDefault\(\);/);
  // Panning (a right-drag) keeps the brush, and so does a right-click: Esc is what puts it away. A right-click
  // that stayed put used to stop it, which is a two-finger tap away from losing the bar mid-stroke (Roi: "it only
  // needs to be closed with Esc").
  assert.match(main, /if \(e\.button === 2\) \{ state\.rightAt = \{ x: e\.clientX, y: e\.clientY \}; return; \}/);
  assert.match(main, /const menu = \(e\) => \{ state\.rightAt = null; e\.preventDefault\(\); \};/);
  assert.doesNotMatch(main, /const menu = \(e\) => \{[^\n]*stopDecorBrush\(\)/, 'a right-click no longer puts the brush away');
  assert.match(main, /if \(e\.key === "Escape"\) stopDecorBrush\(\);/, 'Esc still does');
});

test('Ctrl+Z takes back a brush stroke and Ctrl+Shift+Z or Ctrl+Y puts it back, ahead of Foundry\'s own undo', () => {
  const main = shell();
  assert.match(main, /rememberDecorStep\(\{ kind: "edit", id: target\.id, before: \{ brushed: before\.brushed, erased: before\.erased \}, after \}\)/);
  assert.match(main, /rememberDecorStep\(\{ kind: "create", id: made\.id, data \}\)/);
  assert.match(main, /if \(undo \|\| redo\) \{ e\.preventDefault\(\); e\.stopImmediatePropagation\(\);/);
  // Taken back, a stroke into a region restores what it held; one that made a region deletes it; put back makes it again.
  assert.match(main, /if \(step\.kind === "edit"\) await decorRegion\(step\.id\)\?\.update\(\{ flags: \{ \[ID\]: \{ decor: step\.before \} \} \}/);
  assert.match(main, /else await decorRegion\(step\.id\)\?\.delete\(\);/);
  assert.match(main, /const \[made\] = await canvas\.scene\.createEmbeddedDocuments\("Region", \[step\.data\]\); if \(made\) step\.id = made\.id;/);
  assert.match(read('scripts/ui/decor-brush-bar.mjs'), /Ctrl\+Z undo/);
});

test('the wheel still zooms; Ctrl+wheel sets the brush size and Shift+wheel its density', () => {
  const main = shell(), bar = read('scripts/ui/decor-brush-bar.mjs');
  assert.match(main, /if \(e\.target !== view \|\| !\(e\.ctrlKey \|\| e\.metaKey \|\| e\.shiftKey \|\| e\.altKey\)\) return;/);
  assert.match(main, /else if \(e\.shiftKey && !\(e\.ctrlKey \|\| e\.metaKey\)\) state\.bar\?\.turnBy\(up \? -1 : 1\);/);
  assert.match(main, /else if \(e\.shiftKey\) state\.bar\?\.setThick\(brushChoices\(\)\.thick \+ \(up \? 0\.1 : -0\.1\)\);/);
  assert.match(main, /window\.addEventListener\("wheel", wheel, \{ capture: true, passive: false \}\)/);
  assert.match(main, /window\.removeEventListener\("wheel", wheel, \{ capture: true \}\)/);
  assert.match(bar, /setThick: \(v\) =>/);
  assert.match(bar, /Ctrl\+wheel: size · Shift\+wheel: rotate/);
  // Alt+wheel: the decorations' own size.
  assert.match(main, /if \(e\.altKey && !\(e\.ctrlKey \|\| e\.metaKey \|\| e\.shiftKey\)\) state\.bar\?\.setScale\(brushChoices\(\)\.scale \+ \(up \? 0\.1 : -0\.1\)\);/);
  assert.match(bar, /setScale: \(v\) =>/);
  assert.match(bar, /Alt\+wheel: decoration size/);
});

test('decorations feed the other engines: canopy trees, moving water, the cavern', () => {
  const main = shell();
  assert.match(main, /\[\.\.\.tree, \.\.\.decorations\.trees\(\)\]/);
  assert.match(main, /for \(const pool of decorations\.water\(\)\)/);
  assert.match(main, /decor = decorations\.cavern\(\)/);
  // (The tick is handed what is on the screen too, for the shadow layers it can leave undrawn — decorations.test.mjs.)
  assert.match(main, /decorations\.creatures\(tokensOnFloor\(\)\); decorations\.wind\(.*?\}\); decorations\.tick\(seconds, viewNow\(\)\)/);
});

test('a ghost of the next dab follows the brush, changes with the bar, and a click lays exactly it', () => {
  const main = shell();
  // The ghost lies lit on the floor; the ring sits above the lighting (Roi: the Floors preview was lost in a night scene).
  assert.match(main, /decorBrushRoot\(\)\.addChild\(ghost\); top\.addChild\(ring\);/);
  assert.match(main, /const top = new PIXI\.Container\(\); top\.eventMode = "none"; canvas\.interface\.addChild\(top\);/);
  assert.match(main, /top\.addChildAt\(fl\.preview, 1\)/); assert.match(main, /top\.addChildAt\(fl\.hover, 1\)/); assert.match(main, /top\.addChildAt\(fl\.overlay, 0\)/);
  assert.match(main, /openBrushBar\(\{ onClose: \(\) => stopDecorBrush\(\), onChange: \(\) => \{ draw\(\);[^\n]*region, thumb,/);
  // (Not on the Floors tab, which paints no decorations.)
  assert.match(main, /const showGhost = !!state\.at && !state\.down && !state\.erasing && !floors; ghost\.visible = showGhost;/);
  assert.match(main, /if \(first && state\.ghostItems\.length\) \{ for \(const g of state\.ghostItems\)/);
  assert.match(main, /dab\(p, e\.shiftKey, true\)/);
  assert.match(read('scripts/engines/motion/decorations.mjs'), /sprite\(d, look = \{\}\) \{ const \{ pic, scale \} = picture\(d, look\);/);
});

test('a region\'s own brush shows the bar with only its place and its ticked kinds, one at a time', async () => {
  const main = shell();
  assert.match(main, /state\.bar = openBrushBar\(\{ onClose: \(\) => stopDecorBrush\(\), onChange: \(\) => \{ draw\(\);[^\n]*region, thumb,/);
  const { brushChoices } = await import('../../scripts/ui/decor-brush-bar.mjs');
  const bar = read('scripts/ui/decor-brush-bar.mjs');
  assert.match(bar, /if \(lock\) lock\.pick = id; else remembered\.kinds\[remembered\.where\] = \[id\];/);
  assert.match(bar, /if \(!lock\) pickRow\.append\(where\);/);
  assert.equal(brushChoices().kinds.length, 1);
});

const fakeDom = () => {
  const make = (tag) => ({ tagName: tag.toUpperCase(), className: '', textContent: '', children: [], attrs: {}, listeners: {}, style: {}, value: '', type: '',
    append(...k) { for (const c of k) if (typeof c === 'object') this.children.push(c); }, setAttribute(k, v) { this.attrs[k] = String(v); },
    addEventListener(t, fn) { (this.listeners[t] ??= []).push(fn); } });
  globalThis.document = { createElement: make };
};
const walk = function* (n) { yield n; for (const c of n.children ?? []) yield* walk(c); };
const findIn = (parts, pred) => parts.flatMap((p) => [...walk(p)]).find(pred);
test('Decorations can break: a switch saved in the decor flags, the scene warning, and Repair decorations', () => {
  fakeDom();
  const acts = [], repairs = [], doc = { parent: { flags: { animater: { breakableProps: false } } } };
  const c = (decor, extra = {}) => ({ own: { decor: { on: true, kinds: {}, ...decor } }, act: (f) => acts.push(f), doc, repairDecor: (d) => repairs.push(d), ...extra });
  let parts = SECTIONS.decor(c({}));
  const sw = findIn(parts, (n) => n.attrs?.['aria-label'] === 'Decorations can break');
  assert.equal(sw.attrs['aria-checked'], 'false');
  sw.listeners.click[0]({}); assert.deepEqual(acts.pop(), { decor: { canBreak: true } });
  assert.equal(findIn(parts, (n) => n.textContent === 'Repair decorations'), undefined);
  parts = SECTIONS.decor(c({ canBreak: true }));
  assert.ok(findIn(parts, (n) => /Breakable props is off for this scene/.test(n.textContent)));
  findIn(parts, (n) => n.textContent === 'Repair decorations').listeners.click[0]({}); assert.equal(repairs[0], doc);
  doc.parent.flags.animater.breakableProps = true;
  assert.equal(findIn(SECTIONS.decor(c({ canBreak: true })), (n) => /Breakable props is off/.test(n.textContent)), undefined);
  assert.ok(findIn(SECTIONS.decor({ ...c({}), own: { decor: { on: true, kinds: {} }, decorBroken: [{}] } }), (n) => n.textContent === 'Repair decorations'));
  assert.equal(findIn(SECTIONS.decor(c({ canBreak: true }, { repairDecor: null })), (n) => n.textContent === 'Repair decorations'), undefined);
  assert.match(shell(), /repairDecor: \(doc\) => repairDecorRegionAsk\(doc\)/);
  assert.match(read('scripts/ui/region-panel.mjs'), /repairDecor = null/);
  // The hint names the town and dungeon kinds too (final review M3).
  assert.match(read('scripts/ui/region-panel-sections.mjs'), /'Decorations can break'[^\n]*sacks[^\n]*tables[^\n]*braziers[^\n]*street lamps/);
  assert.match(read('scripts/ui/region-panel.mjs'), /const c = \{[^\n]*\brepairDecor\b/);
});
test('both Repair broken props questions name decorations', () => {
  const main = shell();
  assert.equal((main.match(/put its walls, doors, windows, breached walls and decorations back/g) ?? []).length, 2);
  assert.doesNotMatch(main, /put its walls, doors and windows back\?/);
  assert.match(main, /put every broken prop, decoration, door, window and breached wall in this scene back/);
});

test('the brush bar has a search over its kinds', async () => {
  const { kindMatches } = await import('../../scripts/ui/decor-brush-bar.mjs');
  assert.ok(kindMatches('fruitTree', 'tree') && kindMatches('deadTree', 'TREE') && kindMatches('oak', ''));
  assert.ok(!kindMatches('rock', 'tree'));
  assert.ok(kindMatches('oak', 'tree') && kindMatches('pine', 'Tree') && kindMatches('puddle', 'water') && kindMatches('stalagmite', 'cave'));
  assert.ok(kindMatches('glowShrooms', 'glow') && kindMatches('mushrooms', 'mush'));
  const bar = read('scripts/ui/decor-brush-bar.mjs');
  assert.match(bar, /search\.placeholder = 'Search kinds…'/);
  assert.match(bar, /if \(e\.key === 'Enter'\) \{ e\.preventDefault\(\); const first = \[\.\.\.chips\.children\]\.find\(\(c\) => !c\.hidden && c\.dataset\.kind\); if \(first\) pick\(first\.dataset\.kind\); \}/);
  // While typing in it the brush's own keys ([, ], Esc, Ctrl+Z) stay out of the way.
  // (A tick or a slider just clicked keeps the focus and is no place to type: the keys still work past those.)
  assert.match(shell(), /const field = e\.target\?\.closest\?\.\("input, textarea"\);\n\s+if \(field && !\["checkbox", "range", "color", "button"\]\.includes\(field\.type\)\) return;/);
});

test('the brush bar has three places: outdoors keeps to the wild, town has the built things, underground the caves and dungeons', async () => {
  const { brushKindsFor, BRUSH_PLACES } = await import('../../scripts/ui/decor-brush-bar.mjs');
  assert.deepEqual(BRUSH_PLACES.map(([k]) => k), ['surface', 'town', 'indoor', 'water', 'cave']);
  assert.ok(brushKindsFor('indoor').includes('bed') && brushKindsFor('water').includes('lilyPads') && !brushKindsFor('surface').includes('bed') && !brushKindsFor('surface').includes('rowboat'));
  const wild = brushKindsFor('surface'), town = brushKindsFor('town'), cave = brushKindsFor('cave');
  assert.ok(town.includes('well') && town.includes('haystack') && town.includes('tombstone') && !town.includes('oak'));
  assert.ok(wild.includes('oak') && !wild.includes('well') && !wild.includes('sarcophagus') && !wild.includes('treasure'));
  assert.ok(cave.includes('sarcophagus') && cave.includes('treasure') && !cave.includes('well'));
});

test('Shift+wheel turns what the brush lays; a turned stamp keeps its whole turn, whatever its kind', async () => {
  const { stampDecor } = await import('../../scripts/engines/motion/decor-paint.mjs');
  const { turnOf } = await import('../../scripts/engines/motion/decorations.mjs');
  const d = stampDecor({ x: 0, y: 0, radius: 50, grid: 100, kinds: ['crate'], seed: 3, turn: 1.2 });
  assert.equal(d.turn, 1.2); assert.equal(d.fixed, true); assert.equal(turnOf(d), 1.2);
  const free = stampDecor({ x: 0, y: 0, radius: 50, grid: 100, kinds: ['crate'], seed: 3 });
  assert.equal(free.fixed, undefined); assert.equal(turnOf(free), free.turn * 0.4);
  // Same seed, same place: turning only turns it, the layout stays.
  assert.deepEqual([d.x, d.y, d.size], [free.x, free.y, free.size]);
  const bar = read('scripts/ui/decor-brush-bar.mjs');
  assert.match(bar, /Shift\+wheel: rotate · Ctrl\+Shift\+wheel: density/);
  assert.match(bar, /turnBy: \(dir\) =>/);
});

test("the Decorations can break tip names the indoor and water things that break too", () => {
  const src = readFileSync(new URL("../../scripts/ui/region-panel-sections.mjs", import.meta.url), "utf8"), line = src.split(/\r?\n/).find((l) => l.includes("toggle('Decorations can break'"));
  for (const w of ["bookshelves", "beds", "thrones", "statues", "rowboats", "mooring posts", "cattails"]) assert.ok(line.includes(w), w);
});

// Roi: a thing lifted from the map "should be considered as a decoration to be set as breakable".
test('a region with lifted things in it offers Decorations can break without any decorations of its own', () => {
  fakeDom();
  const acts = [], doc = { parent: { flags: { animater: { breakableProps: true } } } };
  const c = (decor, lifted) => ({ own: decor ? { decor } : {}, act: (f) => acts.push(f), doc, repairDecor: () => {}, lifted: () => lifted });
  const label = (parts) => parts.flatMap((p) => [...walk(p)]).map((n) => n.attrs?.['aria-label']).filter(Boolean);
  // None lifted, decorations off: only the Decorations switch, as ever.
  assert.deepEqual(label(SECTIONS.decor(c(null, 0))), ['Decorations']);
  // Lifted things: the break switch too, and none of the scatter's own rows.
  let parts = SECTIONS.decor(c(null, 3));
  assert.deepEqual(label(parts), ['Decorations', 'Decorations can break']);
  assert.ok(findIn(parts, (n) => /^3 things lifted from the map stand here/.test(n.textContent ?? '')));
  assert.ok(findIn(SECTIONS.decor(c(null, 1)), (n) => /^1 thing lifted from the map stands here/.test(n.textContent ?? '')));
  findIn(parts, (n) => n.attrs?.['aria-label'] === 'Decorations can break').listeners.click[0]({});
  assert.deepEqual(acts.pop(), { decor: { canBreak: true } });
  // On: how they break, and no Repair decorations (a lifted thing is a tile: the scene's Repair mends it).
  parts = SECTIONS.decor(c({ canBreak: true }, 3));
  assert.ok(label(parts).includes('Material'));
  assert.equal(findIn(parts, (n) => n.textContent === 'Repair decorations'), undefined);
  assert.equal(findIn(parts, (n) => n.attrs?.['aria-label'] === 'How dense'), undefined);
  // The section shows, and says so, once it is on.
  assert.ok(panelSections('indoors', { decor: { canBreak: true } }).some((s) => s.id === 'decor'));
  assert.equal(summaryOf('decor', { decor: { canBreak: true } }), 'Lifted things break');
  assert.equal(summaryOf('decor', { decor: { on: false } }), 'None');
  assert.match(read('scripts/ui/region-panel.mjs'), /const c = \{[^\n]*\blifted\b/);
  // Its heading counts them, and the section shows for any kind of region that has some.
  assert.equal(decorSummary({}, 0), 'None');
  assert.equal(decorSummary({}, 3), '3 lifted');
  assert.equal(decorSummary({ decor: { canBreak: true } }, 3), '3 lifted, can break');
  assert.equal(decorSummary({ decor: { on: true, kinds: { rock: {} } } }, 2), 'Outdoors, 1 kind, 2 lifted');
  assert.match(read('scripts/ui/region-panel.mjs'), /liftedHere && kind !== 'none' \? \[\.\.\.added, 'decor'\] : \[\.\.\.added\]/);
  assert.match(read('scripts/ui/region-panel.mjs'), /s\.id === 'decor' \? decorSummary\(own, liftedHere\) : s\.summary/);
});
