// The GM's own switch on the map for a light set to react "When I say" (Light configuration → Animater → Reacts to): a small
// button over the light, seen by the GM alone on any tool. A click lights it, its circle or its torches in their order; a
// click again puts it out. Saved on the light (flags.animater.lightNow), so every screen follows and it stays as left.

/** createLightCues({ PIXI, root() container, press(key) }): sync([{ key, x, y, on, size, label }]) keeps one button a light; clear(). */
export function createLightCues({ PIXI, root, press }) {
  const cues = new Map();
  const drop = (c) => { try { c.box.destroy({ children: true }); } catch { /* gone */ } };
  const draw = (c) => {
    const { size, on } = c.spec, s = size / 2, g = c.face;
    g.clear();
    g.lineStyle(Math.max(1, size * 0.05), c.hover ? 0xff9829 : 0x0b0b0d, 1).beginFill(on ? 0x5a3a10 : 0x1c1b20, 0.88).drawCircle(0, 0, s).endFill();
    // A lamp: rays round it while it is lit.
    const ink = on ? 0xffd27a : 0xb9b2a6, w = Math.max(1, size * 0.055);
    g.lineStyle(w, ink, 1).beginFill(ink, on ? 1 : 0).drawCircle(0, 0, s * 0.3).endFill();
    for (let i = 0; i < 8; i++) { const a = (i * Math.PI) / 4, far = on ? 0.74 : 0.56; g.moveTo(Math.cos(a) * s * 0.46, Math.sin(a) * s * 0.46).lineTo(Math.cos(a) * s * far, Math.sin(a) * s * far); }
    c.box.alpha = c.hover ? 1 : 0.75;
  };
  const build = (spec) => {
    const box = new PIXI.Container(), c = { box, spec, hover: false, face: new PIXI.Graphics() };
    box.addChild(c.face);
    box.eventMode = 'static'; box.cursor = 'pointer';
    box.on('pointerover', () => { c.hover = true; draw(c); }); box.on('pointerout', () => { c.hover = false; draw(c); });
    box.on('pointerdown', (event) => { if (event.button !== 0) return; event.stopPropagation(); press(c.spec.key); });
    root().addChild(box);
    return c;
  };
  return {
    sync(list = []) {
      const want = new Set();
      for (const spec of list) {
        want.add(spec.key);
        let c = cues.get(spec.key); if (c?.box.destroyed) { cues.delete(spec.key); c = null; }
        if (!c) cues.set(spec.key, (c = build(spec)));
        const made = `${spec.on}|${spec.size}`; c.spec = spec; c.box.position.set(spec.x, spec.y);
        if (c.made !== made) { c.made = made; c.box.hitArea = new PIXI.Circle(0, 0, spec.size / 2); draw(c); }
      }
      for (const [key, c] of cues) if (!want.has(key)) { drop(c); cues.delete(key); }
    },
    clear() { for (const c of cues.values()) drop(c); cues.clear(); },
    get count() { return cues.size; },
  };
}
