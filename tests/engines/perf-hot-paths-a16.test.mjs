// A16: search typing and the floor-regions editor must not redo whole-catalog or whole-map work per event.
import test from "node:test";
import assert from "node:assert/strict";
import { Workspace, SEARCH_RENDER_DELAY } from "../../scripts/ui/workspace.mjs";
import { featCatalogHTML, abilityMatches, ABILITY_PAGE_PROFILES } from "../../scripts/ui/feat-catalog-ui.mjs";
import { PF2E_FEATS, filterFeats } from "../../scripts/catalogs/pf2e/feats/feat-catalog.mjs";
import { withRenderMemo } from "../../scripts/core/render-memo.mjs";
import { floorRegionsWindow, paintAreaPreview } from "../../scripts/ui/floor-regions-ui.mjs";

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// ── Workspace search ──────────────────────────────────────────────────────────
const searching = () => {
  const w = Object.create(Workspace.prototype);
  w.renders = 0;
  w.render = function () { clearTimeout(this.searchRender); this.searchRender = null; this.renders++; };
  return w;
};
const typed = (value, search = "recipes") => ({ target: { dataset: { search }, value, hasAttribute: () => false, closest: () => null, matches: () => false } });

test("typing in a search box redraws once the typing pauses, keeping every typed character", async () => {
  const w = searching();
  for (const value of ["f", "fi", "fir"]) w.onInput(typed(value));
  assert.equal(w.search, "fir", "the search follows every key at once");
  assert.equal(w.renders, 0, "no redraw per key");
  await wait(SEARCH_RENDER_DELAY + 60);
  assert.equal(w.renders, 1, "one redraw after the pause");
  assert.ok(SEARCH_RENDER_DELAY >= 100 && SEARCH_RENDER_DELAY <= 250);
});

test("a redraw for another reason takes the waiting search redraw with it; closing drops it", async () => {
  const w = searching();
  w.render = Workspace.prototype.render.bind(w);
  let drawn = 0;
  w.renderPage = () => { drawn++; };
  w.scheduleMessageFade = () => {};
  w.onInput(typed("ray"));
  w.render();
  assert.equal(drawn, 1);
  await wait(SEARCH_RENDER_DELAY + 60);
  assert.equal(drawn, 1, "the search redraw was already covered");
  const closing = searching();
  Object.assign(closing, { abort: new AbortController(), root: { querySelectorAll: () => [] }, stopEditorPreview() {} });
  globalThis.cancelAnimationFrame ??= () => {};
  closing.onInput(typed("ray"));
  closing.destroy();
  await wait(SEARCH_RENDER_DELAY + 60);
  assert.equal(closing.renders, 0, "a closed window is not redrawn");
});

// ── PF2e ability pages ────────────────────────────────────────────────────────
const featView = (profile, filters) => ({
  featFilters: filters, featPage: 0, busy: false,
  recipePreviewHTML: () => "<div data-recipe-scene></div>", previewDuration: () => 1500,
  host: { featCatalogState: () => ({}), recipes: () => [], enabled: () => false,
    environment: () => ({ systemId: "pf2e", ready: true, motionReady: true }) },
});
const countingProfile = () => {
  const base = ABILITY_PAGE_PROFILES.feats, counts = { filter: 0, flatMap: 0, map: 0 };
  const entries = [...PF2E_FEATS];
  entries.flatMap = function (...args) { counts.flatMap++; return Array.prototype.flatMap.apply(this, args); };
  entries.map = function (...args) { counts.map++; return Array.prototype.map.apply(this, args); };
  const catalog = { ...base.catalog, entries, filter: (f) => { counts.filter++; return base.catalog.filter(f); } };
  return { profile: { ...base, catalog }, counts };
};

test("one render scans the ability catalog once, though the workspace and the page both need the matches", () => {
  const { profile, counts } = countingProfile();
  const filters = { search: "charge", level: "all", activity: "all", category: "all", classTrait: "all", theme: "all", quality: "all" };
  const w = featView(profile, filters);
  const html = withRenderMemo(w, () => { abilityMatches(w, profile, w.featFilters); return featCatalogHTML(w, profile); });
  assert.equal(counts.filter, 1);
  const expected = ABILITY_PAGE_PROFILES.feats.catalog.filter(filters).length;
  assert.match(html, new RegExp(`<span>${expected.toLocaleString()} results?</span>`));
  filters.search = "sudden";
  withRenderMemo(w, () => featCatalogHTML(w, profile));
  assert.equal(counts.filter, 2, "the next render sees the new search");
});

test("the category and class lists are built once per catalog, again only when its data grows", () => {
  const { profile, counts } = countingProfile();
  const filters = { search: "sudden charge", level: "all", activity: "all", category: "all", classTrait: "all", theme: "all", quality: "all" };
  const first = featCatalogHTML(featView(profile, filters), profile);
  const built = { flatMap: counts.flatMap, map: counts.map };
  assert.ok(built.flatMap >= 1);
  const second = featCatalogHTML(featView(profile, filters), profile);
  assert.equal(counts.flatMap, built.flatMap, "class list reused");
  assert.equal(counts.map, built.map, "category list reused");
  const options = (html) => html.match(/data-feat-filter="(?:category|classTrait)">[\s\S]*?<\/select>/g);
  assert.deepEqual(options(second), options(first));
  profile.catalog.entries.push({ ...PF2E_FEATS[0], id: "a16-extra", category: "a16-new-category", classTraits: ["a16class"] });
  const grown = featCatalogHTML(featView(profile, filters), profile);
  assert.ok(counts.flatMap > built.flatMap, "rebuilt when entries arrive");
  assert.match(grown, /value="a16-new-category"/);
  assert.match(grown, /value="a16class"/);
});

test("filterFeats normalizes each feat's search text once, not on every keystroke", () => {
  let reads = 0;
  const feat = { ...PF2E_FEATS[0], id: "a16-probe", name: "Zyxwv Probe", slug: "zyxwv-probe", traits: ["fighter"] };
  Object.defineProperty(feat, "rationale", { get: () => { reads++; return "Quixotic Lunge"; }, enumerable: true });
  PF2E_FEATS.push(feat);
  try {
    assert.deepEqual(filterFeats({ search: "zyx" }).map((f) => f.id), ["a16-probe"]);
    assert.deepEqual(filterFeats({ search: "QUIXOTIC" }).map((f) => f.id), ["a16-probe"], "rationale still searched, case-folded");
    assert.equal(filterFeats({ search: "zyxwv nope" }).length, 0);
    assert.equal(reads, 1, "search text built once");
  } finally {
    PF2E_FEATS.splice(PF2E_FEATS.indexOf(feat), 1);
  }
});

// ── Floor-regions editor ──────────────────────────────────────────────────────
test("the floor editor redraws at most once a frame, and closing drops the waiting frame", async (t) => {
  const frames = new Map(); let next = 1; const cancelled = [];
  const saved = { raf: globalThis.requestAnimationFrame, caf: globalThis.cancelAnimationFrame };
  globalThis.requestAnimationFrame = (fn) => { frames.set(next, fn); return next++; };
  globalThis.cancelAnimationFrame = (id) => { cancelled.push(id); frames.delete(id); };
  t.after(() => {
    if (saved.raf) globalThis.requestAnimationFrame = saved.raf; else delete globalThis.requestAnimationFrame;
    if (saved.caf) globalThis.cancelAnimationFrame = saved.caf; else delete globalThis.cancelAnimationFrame;
  });
  const Window = floorRegionsWindow(class { async close() { return this; } });
  const app = new Window();
  let drawn = 0;
  app.paintNow = () => { drawn++; };
  for (let i = 0; i < 6; i++) app.paint(); // pointermoves within one frame
  assert.equal(drawn, 0);
  assert.equal(frames.size, 1, "one frame asked for");
  for (const [id, fn] of [...frames]) { frames.delete(id); fn(); }
  assert.equal(drawn, 1);
  app.paint();
  assert.equal(frames.size, 1, "a later move asks again");
  app.detect = null;
  await app.close({ force: true });
  assert.equal(frames.size, 0, "closing cancels the waiting frame");
  assert.equal(cancelled.length, 1);
  assert.equal(drawn, 1);
});

test("the read is turned into image data and a scaled canvas once, rebuilt only when its size changes", (t) => {
  const saved = { image: globalThis.ImageData, canvas: globalThis.OffscreenCanvas };
  let images = 0, canvases = 0;
  globalThis.ImageData = class { constructor(data, width, height) { images++; Object.assign(this, { data, width, height }); } };
  globalThis.OffscreenCanvas = class { constructor(width, height) { canvases++; Object.assign(this, { width, height }); } getContext() { return { putImageData() {} }; } };
  t.after(() => {
    if (saved.image) globalThis.ImageData = saved.image; else delete globalThis.ImageData;
    if (saved.canvas) globalThis.OffscreenCanvas = saved.canvas; else delete globalThis.OffscreenCanvas;
  });
  const rgba = new Uint8Array(4 * 4 * 4);
  const put = [], drawnFrom = [];
  const flat = { putImageData: (image) => put.push(image), clearRect() {} };
  paintAreaPreview(flat, rgba, 4, 4, []);
  paintAreaPreview(flat, rgba, 4, 4, []);
  assert.equal(images, 1, "image data made once");
  assert.strictEqual(put[0], put[1]);
  const scaled = { drawImage: (source) => drawnFrom.push(source), clearRect() {} };
  paintAreaPreview(scaled, rgba, 4, 4, [], "", null, { scale: 2 });
  paintAreaPreview(scaled, rgba, 4, 4, [], "", null, { scale: 2 });
  assert.equal(canvases, 1, "scaled canvas made once");
  assert.strictEqual(drawnFrom[0], drawnFrom[1]);
  paintAreaPreview(scaled, rgba, 2, 8, [], "", null, { scale: 2 });
  assert.equal(canvases, 2, "a new size gets a new canvas");
  assert.equal(drawnFrom[2].width, 2);
});
