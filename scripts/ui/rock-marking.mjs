// Checking a river's rocks on the map: rings over the rocks found in the map picture, kept or dropped with a click, the GM's own
// added by clicking open water (dragged to move, the wheel to size, clicked again to take away), outlines drawn round a rock by hand
// (Draw outline: drag round it or click points; its dots dragged to adjust it, clicked to take it away), and Done. The water breaks on
// the kept ones as they change (river-rocks.mjs, water-engine.mjs). One region at a time; Escape or Done ends it.

import { cleanRocks, findRocks, insideOutline, mergeFound, onRock, outlineRock, smoothOutline, withBounds } from '../engines/motion/river-rocks.mjs';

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
export function createRockMarking({ PIXI, layer, view = () => null, hooks = globalThis.Hooks }) {
  let live = null;
  const end = () => {
    if (!live) return;
    const was = live; live = null;
    clearTimeout(was.timer); was.save(was.rocks);
    try { was.box.parent?.removeChild(was.box); was.box.destroy({ children: true }); } catch { /* gone with the canvas */ }
    was.bar.remove(); window.removeEventListener('keydown', was.onKey, true); window.removeEventListener('wheel', was.onWheel, { capture: true });
    if (was.panHook != null) hooks?.off?.('canvasPan', was.panHook);
    try { was.done?.(); } catch { /* the caller's own */ }
  };
  const start = ({ doc, saved, found = [], inside, grid = 100, save, done = null }) => {
    end();
    const rocks = mergeFound(cleanRocks(saved), found), box = new PIXI.Container(), catcher = new PIXI.Graphics(), rings = new PIXI.Graphics();
    box.addChild(catcher, rings); layer().addChild(box);
    // drawing: the "Draw outline" tool is on; pen: the outline being drawn ({ pts, down, from, dragged, hover }).
    const state = { doc, rocks, box, save, done, timer: 0, drag: null, hover: -1, drawing: false, pen: null, lastDown: 0 };
    live = state;
    const keep = () => { clearTimeout(state.timer); state.timer = setTimeout(() => save(state.rocks), 250); count(); };
    // Scene px to one px on screen, so the marks keep their size at any zoom.
    const unit = () => 1 / Math.max(1e-6, Math.abs(box.worldTransform?.a ?? 1));
    // Everything is caught while checking, so a click never selects or moves anything else on the map.
    const big = 1e7; catcher.beginFill(0x000000, 0.001).drawRect(-big / 2, -big / 2, big, big).endFill();
    catcher.eventMode = 'static'; catcher.cursor = 'crosshair';
    // The rings lie over the catcher; hit-tested, they would take a click on a ring for themselves and the catcher never hear it.
    rings.eventMode = 'none';
    const draw = () => {
      rings.clear();
      const u = unit(), width = 2.5 * u;
      for (const r of state.rocks) {
        if (r.replaced) continue; // a found rock the GM drew round: the drawn one stands for it
        if (r.ctrl) {
          const edge = smoothOutline(r.ctrl);
          rings.lineStyle({ width: 2.2 * u, color: 0x4fc3c7, alpha: 1, join: 'round' }).beginFill(0x4fc3c7, 0.1).drawPolygon(edge.flatMap((q) => [q.x, q.y])).endFill();
          if (!state.drawing) for (let h = 0; h + 1 < r.ctrl.length; h += 2) rings.lineStyle(1.8 * u, 0x4fc3c7, 1).beginFill(0x0d2224, 1).drawCircle(r.ctrl[h], r.ctrl[h + 1], 5 * u).endFill();
          continue;
        }
        if (r.kept) rings.lineStyle(width, 0x4fc3c7, 1).beginFill(0x4fc3c7, 0.08);
        else rings.lineStyle(width, 0xc9ced4, 0.9).beginFill(0x000000, 0.25);
        rings.drawEllipse(r.x, r.y, r.rx + 4 * u, r.ry + 4 * u).endFill();
        if (!r.kept) { const s = Math.min(r.rx, r.ry) * 0.45; rings.lineStyle(width, 0xffffff, 0.9).moveTo(r.x - s, r.y - s).lineTo(r.x + s, r.y + s).moveTo(r.x + s, r.y - s).lineTo(r.x - s, r.y + s); }
        if (r.added) rings.lineStyle(0).beginFill(0x4fc3c7, 1).drawCircle(r.x, r.y - r.ry - 10 * u, 3 * u).endFill();
      }
      // The outline being drawn: its line so far, the stretch to the pointer, the first point to close on.
      const pen = state.pen;
      if (pen) {
        const [first] = pen.pts, last = pen.pts[pen.pts.length - 1];
        rings.lineStyle({ width: 2 * u, color: 0xffffff, alpha: 1, join: 'round', cap: 'round' }).moveTo(first.x, first.y);
        for (const q of pen.pts.slice(1)) rings.lineTo(q.x, q.y);
        if (pen.hover && !pen.down) rings.lineStyle(1.5 * u, 0xffffff, 0.6).moveTo(last.x, last.y).lineTo(pen.hover.x, pen.hover.y);
        rings.lineStyle(1.5 * u, 0xffffff, 1).beginFill(0x4fc3c7, 1).drawCircle(first.x, first.y, (pen.pts.length >= 3 ? 7 : 4) * u).endFill();
      }
    };
    const hit = (x, y) => { for (let i = state.rocks.length - 1; i >= 0; i--) if (!state.rocks[i].replaced && onRock(state.rocks[i], x, y, 8 * unit())) return i; return -1; };
    // A drawn rock's point under the pointer: [rock, index into its ctrl].
    const handleAt = (x, y) => {
      const reach = 8 * unit();
      for (let i = state.rocks.length - 1; i >= 0; i--) { const c = state.rocks[i].ctrl; if (c) for (let h = 0; h + 1 < c.length; h += 2) if (Math.hypot(c[h] - x, c[h + 1] - y) <= reach) return [state.rocks[i], h]; }
      return null;
    };
    const tool = (on) => { state.drawing = on; state.pen = null; drawButton.classList.toggle('on', on); paint(drawButton, on); help.textContent = on ? HELP_DRAWING : HELP; draw(); };
    // The outline closed: it stands for any found rock (or added ellipse) whose middle it encloses.
    const finishPen = () => {
      const pts = state.pen?.pts ?? []; state.pen = null;
      const r = outlineRock(pts, 20 * unit());
      if (r) {
        const edge = smoothOutline(r.ctrl);
        for (let j = state.rocks.length - 1; j >= 0; j--) {
          const o = state.rocks[j]; if (o.ctrl || !insideOutline(edge, o.x, o.y)) continue;
          if (o.added) state.rocks.splice(j, 1); else { o.replaced = true; o.kept = false; }
        }
        state.rocks.push(r); keep();
      }
      tool(false);
    };
    catcher.on('pointerdown', (event) => {
      event.stopPropagation();
      const p = event.getLocalPosition(box), u = unit();
      if (state.drawing) {
        // Clicks lay points; a drag traces the line. Clicking the first point closes it, as does a double-click (two on one spot,
        // not two quick clicks laying points) or Enter.
        const pen = state.pen, now = performance.now(), double = pen && now - state.lastDown < 350 && Math.hypot(p.x - pen.pts.at(-1).x, p.y - pen.pts.at(-1).y) < 5 * u;
        state.lastDown = now;
        if (pen && pen.pts.length >= 3 && (Math.hypot(p.x - pen.pts[0].x, p.y - pen.pts[0].y) < 9 * u || double)) { finishPen(); return; }
        if (!pen) state.pen = { pts: [{ x: p.x, y: p.y }] }; else pen.pts.push({ x: p.x, y: p.y });
        Object.assign(state.pen, { down: true, from: { x: p.x, y: p.y }, dragged: false }); draw(); return;
      }
      const handle = handleAt(p.x, p.y);
      if (handle) { state.drag = { r: handle[0], h: handle[1], moved: false }; return; }
      const i = hit(p.x, p.y);
      if (i >= 0) {
        const r = state.rocks[i];
        if (r.ctrl) { state.drag = { r, from: { x: p.x, y: p.y }, moved: false }; return; }
        if (r.added) { state.drag = { r, dx: p.x - r.x, dy: p.y - r.y, moved: false }; return; }
        r.kept = !r.kept; draw(); keep(); return;
      }
      if (!inside(p.x, p.y)) return;
      state.rocks.push({ x: p.x, y: p.y, rx: grid * 0.28, ry: grid * 0.24, added: true, kept: true }); draw(); keep();
    });
    catcher.on('globalpointermove', (event) => {
      const p = event.getLocalPosition(box), u = unit();
      const pen = state.pen;
      if (state.drawing) {
        if (!pen) return;
        if (pen.down) { if (Math.hypot(p.x - pen.from.x, p.y - pen.from.y) > 4 * u) pen.dragged = true; const last = pen.pts.at(-1); if (pen.dragged && Math.hypot(p.x - last.x, p.y - last.y) > 2 * u) pen.pts.push({ x: p.x, y: p.y }); }
        pen.hover = { x: p.x, y: p.y }; draw(); return;
      }
      state.hover = hit(p.x, p.y);
      const d = state.drag; if (!d) return;
      if (d.h != null) { d.r.ctrl[d.h] = p.x; d.r.ctrl[d.h + 1] = p.y; withBounds(d.r); }
      else if (d.r.ctrl) {
        const dx = p.x - d.from.x, dy = p.y - d.from.y; if (!d.moved && Math.hypot(dx, dy) < 3 * u) return;
        d.r.ctrl = d.r.ctrl.map((v, j) => v + (j % 2 ? dy : dx)); d.from = { x: p.x, y: p.y }; withBounds(d.r);
      } else { d.r.x = p.x - d.dx; d.r.y = p.y - d.dy; }
      d.moved = true; draw();
    });
    const up = (event) => {
      event?.stopPropagation?.();
      const pen = state.pen;
      if (state.drawing) {
        if (!pen) return;
        pen.down = false;
        if (pen.dragged && outlineLength(pen.pts) > 40 * unit()) finishPen(); else draw();
        return;
      }
      const d = state.drag; if (!d) return; state.drag = null;
      // A click, not a drag: takes the GM's own away; a drawn outline brings back the found rocks it stood for.
      if (!d.moved && d.h == null) {
        state.rocks.splice(state.rocks.indexOf(d.r), 1);
        if (d.r.ctrl) { const edge = smoothOutline(d.r.ctrl); for (const o of state.rocks) if (o.replaced && insideOutline(edge, o.x, o.y)) { delete o.replaced; o.kept = true; } }
      }
      draw(); keep();
    };
    catcher.on('pointerup', up); catcher.on('pointerupoutside', up);
    // The wheel sizes one of the GM's own ellipses under the pointer; anywhere else it zooms the map as ever (and the marks keep size).
    state.onWheel = (event) => {
      const r = state.rocks[state.hover]; if (!r?.added || r.ctrl || state.drawing) return;
      event.preventDefault(); event.stopImmediatePropagation();
      const k = event.deltaY < 0 ? 1.12 : 0.89; r.rx = Math.min(grid * 3, Math.max(grid * 0.08, r.rx * k)); r.ry = Math.min(grid * 3, Math.max(grid * 0.08, r.ry * k)); draw(); keep();
    };
    window.addEventListener('wheel', state.onWheel, { capture: true, passive: false });
    state.panHook = hooks?.on?.('canvasPan', () => draw()) ?? null;
    // Escape stops drawing (or ends the check when not drawing); Enter closes the outline being drawn.
    state.onKey = (event) => {
      if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); if (state.drawing) tool(false); else end(); }
      else if (event.key === 'Enter' && state.drawing && state.pen) { event.preventDefault(); event.stopPropagation(); finishPen(); }
    };
    window.addEventListener('keydown', state.onKey, true);
    // The bar: what this is, how many, one line of help, Draw outline, Done.
    const bar = document.createElement('div'); bar.className = 'animater-rock-bar';
    bar.style.cssText = 'position:fixed;left:50%;top:70px;transform:translateX(-50%);z-index:100;display:flex;gap:12px;align-items:center;background:rgba(20,23,27,.94);color:#dfe3e8;border:1px solid #343a42;border-radius:8px;padding:7px 12px;font:13px system-ui,sans-serif;box-shadow:0 4px 14px rgba(0,0,0,.45)';
    // (Set at the middle, a fixed bar would only be given half the window; its own width, held inside the window, wraps the help.)
    bar.style.width = 'max-content'; bar.style.maxWidth = 'calc(100vw - 180px)'; bar.style.boxSizing = 'border-box';
    const title = document.createElement('b'); title.textContent = 'Rocks in this water'; title.style.whiteSpace = 'nowrap';
    const counted = document.createElement('span'), help = document.createElement('span');
    counted.style.whiteSpace = 'nowrap';
    help.style.cssText = 'color:#9aa3ad;min-width:0;flex:1 1 260px'; help.textContent = HELP;
    const button = (text) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = text; b.style.cssText = 'border-radius:5px;padding:4px 12px;font-weight:600;cursor:pointer;width:auto;flex:none;line-height:1.4;white-space:nowrap;border:1px solid #4fc3c7'; return b; };
    // (Foundry's own button looks win over a plain inline style, on hover and focus too: these are set as important.)
    const paint = (b, on) => { b.style.setProperty('background', on ? '#4fc3c7' : 'transparent', 'important'); b.style.setProperty('color', on ? '#0d2224' : '#dfe3e8', 'important'); };
    const drawButton = button('Draw outline'); paint(drawButton, false);
    drawButton.className = 'animater-rock-draw';
    drawButton.addEventListener('click', () => tool(!state.drawing));
    const doneButton = button('Done'); paint(doneButton, true);
    doneButton.addEventListener('click', end);
    bar.append(title, counted, help, drawButton, doneButton); (view() ?? document.body).append(bar);
    state.bar = bar;
    const count = () => { const foundHere = state.rocks.filter((r) => !r.added).length, kept = state.rocks.filter((r) => r.kept).length, drawn = state.rocks.filter((r) => r.ctrl).length; counted.textContent = `${foundHere} found in the map · ${kept} kept${drawn ? ` (${drawn} drawn)` : ''}`; };
    draw(); count(); save(state.rocks);
    return state;
  };
  return { start, end, get active() { return !!live; }, get rocks() { return live?.rocks ?? null; }, get drawing() { return !!live?.drawing; } };
}
const HELP = 'Click a ring to drop it · click water to add one · Draw outline round a rock and the water skips it · drag a drawn one\'s dots to adjust it, click it to take it away';
const HELP_DRAWING = 'Drag round a rock, or click points round it and click the first one to close · Esc to stop';
const outlineLength = (pts) => pts.reduce((s, q, j) => (j ? s + Math.hypot(q.x - pts[j - 1].x, q.y - pts[j - 1].y) : 0), 0);
