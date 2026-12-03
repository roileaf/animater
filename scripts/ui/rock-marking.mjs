// Checking a river's rocks on the map: rings over the rocks found in the map picture, kept or dropped with a click, the GM's own
// added by clicking open water (dragged to move, the wheel to size, clicked again to take away), and Done. The water breaks on the
// kept ones as they change (river-rocks.mjs, water-engine.mjs). One region at a time; Escape or Done ends it.

import { cleanRocks, findRocks, mergeFound, onRock } from '../engines/motion/river-rocks.mjs';

// The rocks the map's picture shows inside a region's water (scene px). `source` the picture, drawn over `rect` (the scene's
// rectangle); `areas` the region's flat outlines (holes in `.holes`); `grid` px to a square. Read at 50 px a square.
export function rocksInPicture({ source, rect, areas, grid }) {
  const CELL = 50, scale = CELL / Math.max(1, grid);
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const a of areas) for (let i = 0; i + 1 < a.length; i += 2) { x0 = Math.min(x0, a[i]); x1 = Math.max(x1, a[i]); y0 = Math.min(y0, a[i + 1]); y1 = Math.max(y1, a[i + 1]); }
  if (!Number.isFinite(x0) || !source?.width) return [];
  const w = Math.max(2, Math.ceil((x1 - x0) * scale)), h = Math.max(2, Math.ceil((y1 - y0) * scale));
  if (w * h > 16e6) return [];
  const pic = document.createElement('canvas'); pic.width = w; pic.height = h;
  const g = pic.getContext('2d', { willReadFrequently: true }), across = source.width / rect.width, down = source.height / rect.height;
  g.drawImage(source, (x0 - rect.x) * across, (y0 - rect.y) * down, (x1 - x0) * across, (y1 - y0) * down, 0, 0, w, h);
  let pixels;
  try { pixels = g.getImageData(0, 0, w, h).data; } catch { return []; }
  // Inside the water, its edge pulled in a little, so the pale line along a bank is never a rock.
  const m = document.createElement('canvas'); m.width = w; m.height = h;
  const mg = m.getContext('2d', { willReadFrequently: true }), trace = (p) => { mg.moveTo((p[0] - x0) * scale, (p[1] - y0) * scale); for (let i = 2; i + 1 < p.length; i += 2) mg.lineTo((p[i] - x0) * scale, (p[i + 1] - y0) * scale); mg.closePath(); };
  mg.beginPath(); for (const a of areas) { trace(a); for (const hole of a.holes ?? []) trace(hole); }
  mg.fillStyle = '#fff'; mg.fill('evenodd');
  mg.globalCompositeOperation = 'destination-out'; mg.lineWidth = CELL * 0.35; mg.stroke();
  const md = mg.getImageData(0, 0, w, h).data, inside = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) inside[i] = md[i * 4 + 3] > 127 ? 1 : 0;
  return findRocks(pixels, w, h, inside, CELL).map((r) => ({ x: x0 + r.x / scale, y: y0 + r.y / scale, rx: (r.rx + 2) / scale, ry: (r.ry + 2) / scale }));
}

/**
 * start({ doc, saved, found, inside(x, y), grid, save(list), done() }): shows the rocks on the map. `saved` the region's list
 * (cleanRocks), `found` what the picture shows (merged in, the GM's choices kept), `inside(x, y)` whether a point is in its
 * water, `save(list)` keeps the list (often; debounced here). Needs `PIXI` and `layer()` (where the rings go, in scene px).
 */
export function createRockMarking({ PIXI, layer, view = () => null }) {
  let live = null;
  const end = () => {
    if (!live) return;
    const was = live; live = null;
    clearTimeout(was.timer); was.save(was.rocks);
    try { was.box.parent?.removeChild(was.box); was.box.destroy({ children: true }); } catch { /* gone with the canvas */ }
    was.bar.remove(); window.removeEventListener('keydown', was.onKey, true); window.removeEventListener('wheel', was.onWheel, { capture: true });
    try { was.done?.(); } catch { /* the caller's own */ }
  };
  const start = ({ doc, saved, found = [], inside, grid = 100, save, done = null }) => {
    end();
    const rocks = mergeFound(cleanRocks(saved), found), box = new PIXI.Container(), catcher = new PIXI.Graphics(), rings = new PIXI.Graphics();
    box.addChild(catcher, rings); layer().addChild(box);
    const state = { doc, rocks, box, save, done, timer: 0, drag: null, hover: -1 };
    live = state;
    const keep = () => { clearTimeout(state.timer); state.timer = setTimeout(() => save(state.rocks), 250); count(); };
    // Everything is caught while checking, so a click never selects or moves anything else on the map.
    const big = 1e7; catcher.beginFill(0x000000, 0.001).drawRect(-big / 2, -big / 2, big, big).endFill();
    catcher.eventMode = 'static'; catcher.cursor = 'crosshair';
    // The rings lie over the catcher; hit-tested, they would take a click on a ring for themselves and the catcher never hear it.
    rings.eventMode = 'none';
    const draw = () => {
      rings.clear();
      const width = Math.max(2, grid * 0.04);
      for (const r of state.rocks) {
        if (r.kept) rings.lineStyle(width, 0x4fc3c7, 1).beginFill(0x4fc3c7, 0.08);
        else rings.lineStyle(width, 0xc9ced4, 0.9).beginFill(0x000000, 0.25);
        rings.drawEllipse(r.x, r.y, r.rx + grid * 0.06, r.ry + grid * 0.06).endFill();
        if (!r.kept) { const s = Math.min(r.rx, r.ry) * 0.45; rings.lineStyle(width, 0xffffff, 0.9).moveTo(r.x - s, r.y - s).lineTo(r.x + s, r.y + s).moveTo(r.x + s, r.y - s).lineTo(r.x - s, r.y + s); }
        if (r.added) rings.lineStyle(0).beginFill(0x4fc3c7, 1).drawCircle(r.x, r.y - r.ry - grid * 0.14, grid * 0.04).endFill();
      }
    };
    const hit = (x, y) => { for (let i = state.rocks.length - 1; i >= 0; i--) if (onRock(state.rocks[i], x, y, grid * 0.08)) return i; return -1; };
    catcher.on('pointerdown', (event) => {
      event.stopPropagation();
      const p = event.getLocalPosition(box), i = hit(p.x, p.y);
      if (i >= 0) {
        const r = state.rocks[i];
        if (r.added) { state.drag = { r, dx: p.x - r.x, dy: p.y - r.y, moved: false }; return; }
        r.kept = !r.kept; draw(); keep(); return;
      }
      if (!inside(p.x, p.y)) return;
      state.rocks.push({ x: p.x, y: p.y, rx: grid * 0.28, ry: grid * 0.24, added: true, kept: true }); draw(); keep();
    });
    catcher.on('globalpointermove', (event) => {
      const p = event.getLocalPosition(box); state.hover = hit(p.x, p.y);
      const d = state.drag; if (!d) return;
      d.r.x = p.x - d.dx; d.r.y = p.y - d.dy; d.moved = true; draw();
    });
    const up = (event) => { event?.stopPropagation?.(); const d = state.drag; if (!d) return; state.drag = null; if (!d.moved) state.rocks.splice(state.rocks.indexOf(d.r), 1); draw(); keep(); };
    catcher.on('pointerup', up); catcher.on('pointerupoutside', up);
    // The wheel sizes one of the GM's own rocks under the pointer; anywhere else it zooms the map as ever.
    state.onWheel = (event) => {
      const r = state.rocks[state.hover]; if (!r?.added) return;
      event.preventDefault(); event.stopImmediatePropagation();
      const k = event.deltaY < 0 ? 1.12 : 0.89; r.rx = Math.min(grid * 3, Math.max(grid * 0.08, r.rx * k)); r.ry = Math.min(grid * 3, Math.max(grid * 0.08, r.ry * k)); draw(); keep();
    };
    window.addEventListener('wheel', state.onWheel, { capture: true, passive: false });
    state.onKey = (event) => { if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); end(); } };
    window.addEventListener('keydown', state.onKey, true);
    // The bar: what this is, how many, one line of help, Done.
    const bar = document.createElement('div'); bar.className = 'animater-rock-bar';
    bar.style.cssText = 'position:fixed;left:50%;top:70px;transform:translateX(-50%);z-index:100;display:flex;gap:12px;align-items:center;background:rgba(20,23,27,.94);color:#dfe3e8;border:1px solid #343a42;border-radius:8px;padding:7px 12px;font:13px system-ui,sans-serif;box-shadow:0 4px 14px rgba(0,0,0,.45)';
    const title = document.createElement('b'); title.textContent = 'Rocks in this water';
    const counted = document.createElement('span'), help = document.createElement('span');
    help.style.color = '#9aa3ad'; help.textContent = 'Click a ring to drop it · click water to add one · drag yours to move, wheel to size';
    const doneButton = document.createElement('button'); doneButton.type = 'button'; doneButton.textContent = 'Done';
    doneButton.style.cssText = 'background:#4fc3c7;color:#0d2224;border:none;border-radius:5px;padding:4px 12px;font-weight:600;cursor:pointer;width:auto;line-height:1.4';
    doneButton.addEventListener('click', end);
    bar.append(title, counted, help, doneButton); (view() ?? document.body).append(bar);
    state.bar = bar;
    const count = () => { const foundHere = state.rocks.filter((r) => !r.added).length, kept = state.rocks.filter((r) => r.kept).length; counted.textContent = `${foundHere} found in the map · ${kept} kept`; };
    draw(); count(); save(state.rocks);
    return state;
  };
  return { start, end, get active() { return !!live; }, get rocks() { return live?.rocks ?? null; } };
}
