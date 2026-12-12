// Fit to sconces (Ambient Light configuration → Animater, a torch walk): the window steps aside, the GM clicks the two
// sconces the map draws, and the light is moved between them, turned and widened so its first pair of torches stands on
// them (light-reactions.mjs fitPair). Written into the window's own fields, so Foundry's preview follows and Save keeps it.
// Worked out on tools/fx-gallery/torch-pair-fit-mock.html with Roi (2026-12-11).

import { fitPair } from '../engines/lighting/light-reactions.mjs';

let aim = null;
export const stopTorchPairFit = () => aim?.stop();

const fieldOf = (root, name) => root?.querySelector?.(`[name="${name}"]`) ?? null;
const valueOf = (root, name, fallback) => { const v = fieldOf(root, name)?.value; return v === undefined || v === '' ? fallback : v; };

/** Arms the two clicks for a light's configuration window. `id` the module's, `say(text)` a warning to the GM. */
export function startTorchPairFit(app, { id, say = () => {} } = {}) {
  stopTorchPairFit();
  const canvas = globalThis.canvas, root = app?.element instanceof HTMLElement ? app.element : app?.element?.[0];
  if (!canvas?.ready || !root) return;
  const doc = app.document ?? app.object, grid = canvas.dimensions?.size || 100, perUnit = canvas.dimensions?.distancePixels || grid / (canvas.dimensions?.distance || 5);
  const part = fieldOf(root, 'light.dim') ? 'light' : 'config';
  const reach = Math.max(Number(valueOf(root, `${part}.dim`, doc?.config?.dim)) || 0, Number(valueOf(root, `${part}.bright`, doc?.config?.bright)) || 0) * perUnit;
  const rows = Number(valueOf(root, `flags.${id}.walkRows`, doc?.flags?.[id]?.walkRows ?? 5)) || 5;
  const rotation = Number(valueOf(root, 'rotation', doc?.rotation)) || 0;

  const line = new PIXI.Graphics(), label = new PIXI.Text('', { fontFamily: 'Signika, sans-serif', fontSize: Math.max(14, grid * 0.22), fill: 0xffe0b0, stroke: 0x000000, strokeThickness: 4 });
  canvas.controls.addChild(line, label);
  const banner = document.createElement('div');
  banner.className = 'animater-fit-banner';
  banner.style.cssText = 'position:fixed;left:50%;top:12px;transform:translateX(-50%);z-index:100;padding:6px 14px;border-radius:5px;border:1px solid #ff9b3d;background:rgba(0,0,0,.8);color:#f0e6d2;font-size:14px;pointer-events:none';
  document.body.append(banner);
  let first = null, mouse = null;
  const tell = () => { banner.textContent = first ? 'Click the second sconce · Escape or right click to stop' : 'Click the first sconce · Escape or right click to stop'; };
  const ring = (p) => { const r = grid * 0.18; line.drawCircle(p.x, p.y, r); line.moveTo(p.x - r * 1.5, p.y).lineTo(p.x + r * 1.5, p.y).moveTo(p.x, p.y - r * 1.5).lineTo(p.x, p.y + r * 1.5); };
  const draw = () => {
    line.clear(); label.text = ''; if (!mouse) return;
    line.lineStyle(Math.max(2, grid * 0.03), 0xffb35c, 1); ring(mouse);
    if (!first) return; ring(first);
    const dx = mouse.x - first.x, dy = mouse.y - first.y, d = Math.hypot(dx, dy), dash = grid * 0.12;
    for (let s = 0; s < d; s += dash * 2) { const e = Math.min(d, s + dash); line.moveTo(first.x + (dx * s) / d, first.y + (dy * s) / d).lineTo(first.x + (dx * e) / d, first.y + (dy * e) / d); }
    label.text = `${(d / grid).toFixed(2)} sq`; label.position.set((first.x + mouse.x) / 2 + grid * 0.15, (first.y + mouse.y) / 2 - grid * 0.3);
  };
  const at = (e) => canvas.canvasCoordinatesFromClient({ x: e.clientX, y: e.clientY });
  const onCanvas = (e) => e.target === canvas.app.view;
  const move = (e) => { if (onCanvas(e)) { mouse = at(e); draw(); } };
  const down = (e) => {
    if (!onCanvas(e)) return;
    e.stopImmediatePropagation(); e.preventDefault();
    if (e.button !== 0) { stop(); return; }
    const p = at(e);
    if (!first) { first = { x: p.x, y: p.y }; tell(); draw(); return; }
    const fit = fitPair({ a: first, b: { x: p.x, y: p.y }, rotation, rows, reach, grid });
    if (!fit) return;
    stop(); write(fit);
  };
  const key = (e) => { if (e.key === 'Escape') { e.stopImmediatePropagation(); e.preventDefault(); stop(); } };
  const menu = (e) => { if (onCanvas(e)) e.preventDefault(); };
  const write = (fit) => {
    const values = { x: Math.round(fit.x), y: Math.round(fit.y), rotation: Math.round(fit.rotation * 10) / 10, [`flags.${id}.walkWidth`]: Math.round(fit.width * 100) / 100 };
    const missing = {};
    for (const [name, v] of Object.entries(values)) {
      const field = fieldOf(root, name);
      if (!field) { missing[name] = v; continue; }
      field.value = v; field.dispatchEvent(new Event('input', { bubbles: true })); field.dispatchEvent(new Event('change', { bubbles: true }));
    }
    // A window without its own place fields: a light already on the map is moved itself.
    if (Object.keys(missing).length && doc?.id && doc.parent) void doc.update(missing);
    if (fit.capped) say('Those sconces stand further apart than the widest torch walk (10 squares): it is as wide as it goes.');
  };
  const stop = () => {
    if (!aim) return;
    window.removeEventListener('pointerdown', down, true); window.removeEventListener('pointermove', move, true);
    window.removeEventListener('keydown', key, true); window.removeEventListener('contextmenu', menu, true);
    line.destroy(); label.destroy(); banner.remove(); aim = null;
    if (app.rendered !== false) void app.maximize?.();
  };
  aim = { stop };
  tell();
  window.addEventListener('pointerdown', down, true); window.addEventListener('pointermove', move, true);
  window.addEventListener('keydown', key, true); window.addEventListener('contextmenu', menu, true);
  void app.minimize?.();
}
