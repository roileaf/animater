// Animater's own procedural smoke, dust, ripples, stains, glints, embers and shadow for boss moments.
// Ported from the approved mock (tools/fx-gallery/boss-presence-mock.html); no assets, no other module's effects.
export const MOST_PUFFS = 240, MOST_STAINS = 40, MOST_GLINTS = 30;
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v)), lerp = (a, b, t) => a + (b - a) * t, sm = (t) => t * t * (3 - 2 * t);
const PUFF_SEEDS = [3, 7, 11, 17, 23, 29], EMBER_SPOTS = 8;

// Smooth value noise from a seeded table: the same seed always paints the same cloud.
function valueNoise(seed) {
  const p = new Float32Array(256); let s = seed * 9301 + 49297;
  for (let i = 0; i < 256; i++) { s = (s * 16807) % 2147483647; p[i] = s / 2147483647; }
  const h = (x, y) => p[(x * 57 + y * 131) & 255];
  return (x, y) => {
    const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi, u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
    return lerp(lerp(h(xi, yi), h(xi + 1, yi), u), lerp(h(xi, yi + 1), h(xi + 1, yi + 1), u), v);
  };
}
const defaultCanvas = (w, h) => {
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(w, h);
  const c = document.createElement('canvas'); c.width = w; c.height = h; return c;
};

export function createBossFx({ PIXI, ground, smoke, glow, makeCanvas = defaultCanvas }) {
  let puffTex = null, glowTex = null;
  let puffs = [], rings = [], stains = [], glints = [], shadows = [], ribbons = [], emberSprites = null;
  let ringG = null, glintG = null, emberLevel = 0, emberAt = null, clock = 0, fadeOver = 0;
  const emberNoise = valueNoise(5);

  // Textures are made on first use and kept for the kit's life.
  function puffTextures() {
    if (puffTex) return puffTex;
    const n = 128;
    return (puffTex = PUFF_SEEDS.map((seed) => {
      const c = makeCanvas(n, n), g = c.getContext('2d'), img = g.createImageData(n, n), nz = valueNoise(seed);
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
        const u = x / n * 2 - 1, v = y / n * 2 - 1, d = Math.hypot(u, v);
        let f = 0, a = 1, fr = 3;
        for (let o = 0; o < 5; o++) { f += a * nz(x / n * fr + seed, y / n * fr - seed); a *= 0.5; fr *= 2; }
        f /= 1.94;
        const edge = clamp(1 - d) ** 1.6, al = clamp((f - 0.32) * 2.1) * edge, i = (y * n + x) * 4;
        img.data[i] = img.data[i + 1] = img.data[i + 2] = 255; img.data[i + 3] = al * 255;
      }
      g.putImageData(img, 0, 0);
      return PIXI.Texture.from(c);
    }));
  }
  // A radial picture from [at, alpha] stops, white, made once per shape.
  const radial = (stops) => {
    const n = 128, c = makeCanvas(n, n), g = c.getContext('2d'), gr = g.createRadialGradient(n / 2, n / 2, 0, n / 2, n / 2, n / 2);
    for (const [at, a] of stops) gr.addColorStop(at, `rgba(255,255,255,${a})`);
    g.fillStyle = gr; g.fillRect(0, 0, n, n);
    return PIXI.Texture.from(c);
  };
  function glowTexture() {
    return (glowTex ??= radial([[0, 1], [0.35, 0.45], [1, 0]]));
  }
  // A puddle with a defined edge (the soft glow read as a vignette: live run 3), and the thin ring of its glossy rim.
  const shapes = {};
  const SHAPES = { pool: [[0, 1], [0.78, 1], [0.86, 0.85], [0.95, 0.25], [1, 0]], rim: [[0, 0], [0.8, 0], [0.88, 1], [0.95, 0.15], [1, 0]] };
  const stainTexture = (shape) => (SHAPES[shape] ? (shapes[shape] ??= radial(SHAPES[shape])) : glowTexture());

  const attach = (g, layer) => { if (layer && g.parent !== layer) layer.addChild(g); };
  function puff({ x, y, vx = 0, vy = 0, size = 40, grow = 1.8, life = 2, alpha = 0.4, tint = 0x9a8b74, layer = 'smoke', drag = 1.2, delay = 0, rise = 0 }) {
    const host = layer === 'glow' ? glow() : smoke();
    if (!host) return;
    const tex = puffTextures(), s = new PIXI.Sprite(tex[Math.floor(Math.random() * tex.length)]);
    s.anchor.set(0.5); s.tint = tint; s.alpha = 0; s.rotation = Math.random() * 6.28;
    if (layer === 'glow') s.blendMode = PIXI.BLEND_MODES.ADD;
    host.addChild(s);
    puffs.push({ s, x, y, vx, vy, size, grow, life, alpha, drag, t: -delay, spin: (Math.random() * 2 - 1) * 0.35, rise });
    while (puffs.length > MOST_PUFFS) puffs.shift().s.destroy();
  }
  function dustRing(x, y, R, amt = 1) {
    const n = Math.round(14 * amt);
    for (let i = 0; i < n; i++) {
      const a = i / n * 6.283 + Math.random() * 0.4, v = R * (1.1 + Math.random() * 0.8);
      puff({ x: x + Math.cos(a) * R * 0.25, y: y + Math.sin(a) * R * 0.25, vx: Math.cos(a) * v, vy: Math.sin(a) * v, size: R * (0.45 + Math.random() * 0.3), grow: 2.1, life: 1.6 + Math.random() * 0.8, alpha: 0.32 * Math.min(1.3, amt), tint: 0x9c8d76, drag: 2.6, layer: 'dust' });
    }
  }
  function plume(x, y, R, { tint = 0x7d756a, alpha = 0.5, n = 22, life = 2.6, spread = 0.5, rise = 0 } = {}) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.283, v = R * spread * Math.random();
      puff({ x: x + Math.cos(a) * R * 0.3 * Math.random(), y: y + Math.sin(a) * R * 0.3 * Math.random(), vx: Math.cos(a) * v, vy: Math.sin(a) * v, size: R * (0.6 + Math.random() * 0.6), grow: 2, life: life * (0.7 + Math.random() * 0.6), alpha, tint, drag: 1, rise, delay: Math.random() * 0.3 });
    }
  }
  function tickPuffs(dt) {
    for (const p of puffs) {
      p.t += dt; if (p.t < 0) continue;
      const k = p.t / p.life, d = Math.exp(-p.drag * dt);
      p.vx *= d; p.vy *= d; p.vy -= p.rise * dt; p.x += p.vx * dt; p.y += p.vy * dt;
      p.s.position.set(p.x, p.y); p.s.width = p.s.height = p.size * (1 + (p.grow - 1) * (1 - (1 - k) ** 2));
      p.s.rotation += p.spin * dt; p.s.alpha = p.alpha * clamp(p.t / 0.25) * (1 - sm(clamp((k - 0.35) / 0.65)));
    }
    puffs = puffs.filter((p) => { if (p.t < p.life) return true; p.s.destroy(); return false; });
  }

  function ripple(x, y, r0, r1, life = 1.6, alpha = 0.35, color = 0xdff0ff, width = 2, delay = 0) {
    if (!ground()) return;
    rings.push({ x, y, r0, r1, life, alpha, color, width, t: -delay });
  }
  function drawRings(dt) {
    if (!rings.length && !ringG) return;
    if (!ringG || ringG.destroyed) { ringG = new PIXI.Graphics(); }
    attach(ringG, ground());
    ringG.clear();
    for (const g of rings) {
      g.t += dt; if (g.t < 0 || g.t >= g.life) continue;
      const k = clamp(g.t / g.life), r = lerp(g.r0, g.r1, 1 - (1 - k) ** 2);
      ringG.lineStyle(g.width * (1 - k * 0.5), g.color, g.alpha * (1 - k)); ringG.drawCircle(g.x, g.y, r);
    }
    rings = rings.filter((g) => g.t < g.life);
  }

  // `shape`: 'soft' (a glow, the default), 'pool' (a hard-edged puddle) or 'rim' (a thin ring round one).
  function stain(x, y, size, alpha, tint = 0x000000, shape = 'soft') {
    const host = ground(); if (!host) return null;
    const s = new PIXI.Sprite(stainTexture(shape));
    s.anchor.set(0.5); s.position.set(x, y); s.width = s.height = size; s.tint = tint; s.alpha = alpha; s.baseAlpha = alpha;
    host.addChild(s); stains.push(s);
    while (stains.length > MOST_STAINS) stains.shift().destroy();
    return s;
  }
  // Stains stay until asked to go; then they thin out together and are destroyed.
  function fadeStains(seconds) {
    if (!stains.length) return;
    fadeOver = Math.max(seconds, 0.001);
    for (const s of stains) { s.fadeFrom = s.alpha; s.fadeT = 0; }
  }
  function tickStains(dt) {
    let gone = false;
    for (const s of stains) {
      if (s.fadeT === undefined) continue;
      s.fadeT += dt; const k = clamp(s.fadeT / fadeOver); s.alpha = s.fadeFrom * (1 - k);
      if (k >= 1) { s.destroy(); gone = true; }
    }
    if (gone) stains = stains.filter((s) => !s.destroyed);
  }

  function glintList(list) {
    const host = glow(); if (!host || !list?.length) return;
    for (const g of list.slice(0, MOST_GLINTS)) {
      if (glints.length >= MOST_GLINTS * 2) break;
      glints.push({ x: g.x, y: g.y, vx: g.vx ?? 0, vy: g.vy ?? 0, t: 0, life: g.life ?? 1, c: g.color ?? 0xffffff, s: g.size ?? 1.4 });
    }
  }
  function drawGlints(dt) {
    if (!glints.length && !glintG) return;
    if (!glintG || glintG.destroyed) { glintG = new PIXI.Graphics(); glintG.blendMode = PIXI.BLEND_MODES.ADD; }
    attach(glintG, glow());
    glintG.clear();
    for (const g of glints) {
      g.t += dt; const d = Math.exp(-1.5 * dt); g.vx *= d; g.vy *= d; g.x += g.vx * dt; g.y += g.vy * dt;
      glintG.beginFill(g.c, Math.sin(clamp(g.t / g.life) * Math.PI) * 0.9); glintG.drawCircle(g.x, g.y, g.s); glintG.endFill();
    }
    glints = glints.filter((g) => g.t < g.life);
  }

  // The ember bed: a few warm additive glows breathing over the spot, with the odd spark rising off it.
  function embers(level, at) {
    emberLevel = clamp(level); emberAt = at ? { x: at.x, y: at.y, R: at.R } : emberAt;
  }
  function drawEmbers(dt) {
    const host = glow();
    if (!host || !emberAt || (!emberLevel && !emberSprites)) return;
    if (!emberSprites) {
      emberSprites = Array.from({ length: EMBER_SPOTS }, (_, i) => {
        const s = new PIXI.Sprite(glowTexture()); s.anchor.set(0.5); s.tint = i % 2 ? 0xff6a20 : 0xffa040; s.blendMode = PIXI.BLEND_MODES.ADD; s.alpha = 0; return s;
      });
    }
    const { x, y, R } = emberAt;
    emberSprites.forEach((s, i) => {
      attach(s, host);
      const a = i * 2.4, d = R * (0.12 + 0.42 * ((i * 37) % 10) / 10);
      s.position.set(x + Math.cos(a) * d, y + Math.sin(a) * d); s.width = s.height = R * (0.7 + 0.25 * Math.sin(i));
      s.alpha = emberLevel * (0.35 + 0.3 * emberNoise(clock * 0.7, i));
    });
    // The mock rolled .12 per frame at 60fps; scale by time so frame rate does not change the sparks.
    if (Math.random() < emberLevel * 0.12 * dt * 60) glintList([{ x: x + (Math.random() * 2 - 1) * R * 0.7, y: y + (Math.random() * 2 - 1) * R * 0.7, vx: -6 + Math.random() * 12, vy: -14 - Math.random() * 16, life: 0.9 + Math.random(), color: 0xffa850, size: 1.4 }]);
  }

  function shadow(texture) {
    const host = ground(); if (!host) return null;
    const s = new PIXI.Sprite(texture), b = new PIXI.BlurFilter(8);
    s.anchor.set(0.5); s.tint = 0x000000; s.alpha = 0; s.filters = [b]; s.blur = b;
    host.addChild(s); shadows.push(s);
    return s;
  }
  // A shadow belongs to its arrival alone: gone with it (stopped or ended), while the rest fades out.
  function dropShadows() {
    for (const s of shadows) s.destroy();
    shadows = [];
  }

  // A swarm ribbon (boss-ribbon.mjs gives its shape): a soft black shadow on the floor, the black body with a crisp dusty
  // edge (what reads on dark ground), and light wing streaks. Three Graphics on the layer under the token, cleared and
  // redrawn each frame, never remade. The mock blurred the body 1.5 px too; left sharp, it saves a filter pass a ribbon.
  const NO_RIBBON = { draw() {}, destroy() {} };
  // A closed outline rounded off (two passes of corner cutting), as flat x,y pairs: no straight facets along the edge.
  const smoothRing = (pts) => {
    let ring = pts;
    for (let pass = 0; pass < 2 && ring.length > 2; pass++) {
      const next = [];
      for (let i = 0; i < ring.length; i++) { const a = ring[i], b = ring[(i + 1) % ring.length]; next.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25], [a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]); }
      ring = next;
    }
    return ring.flat();
  };
  function ribbon() {
    const host = smoke(); if (!host) return NO_RIBBON;
    const shade = new PIXI.Graphics(), body = new PIXI.Graphics(), edge = new PIXI.Graphics(), wings = new PIXI.Graphics(), parts = [shade, body, edge, wings];
    // Live run 6: a hard faceted edge read as wire, so the edge is its own softly blurred line over a smoothed outline.
    shade.filters = [new PIXI.BlurFilter(6)]; edge.filters = [new PIXI.BlurFilter(1.2)];
    for (const g of parts) host.addChild(g);
    const cap = PIXI.LINE_CAP?.ROUND ?? 'round';
    const handle = {
      draw({ left, right, streaks = [], alpha = 1 }) {
        if (parts.some((g) => g.destroyed)) return;
        for (const g of parts) g.clear();
        if (!(alpha > 0) || !left?.length || left.length < 2) return;
        const flat = smoothRing([...left, ...[...right].reverse()]);
        // Black, not see-through brown over a lit floor (live run 6); the edge fades faster than the body, so a fading
        // coil does not linger as outlines.
        shade.beginFill(0x000000, Math.min(1, alpha * 0.55)); shade.drawPolygon(flat); shade.endFill();
        body.beginFill(0x050404, Math.min(1, alpha * 1.15)); body.drawPolygon(flat); body.endFill();
        edge.lineStyle({ width: 2, color: 0xc9b494, alpha: alpha * alpha * 0.5 }); edge.drawPolygon(flat);
        for (const [x0, y0, x1, y1, a, w] of streaks) { wings.lineStyle({ width: w, color: 0xe6d6b8, alpha: alpha * a, cap }); wings.moveTo(x0, y0); wings.lineTo(x1, y1); }
      },
      destroy() { for (const g of parts) if (!g.destroyed) g.destroy(); ribbons = ribbons.filter((h) => h !== handle); },
    };
    ribbons.push(handle);
    return handle;
  }
  // Ribbons belong to their arrival alone, as shadows do.
  function dropRibbons() {
    for (const h of [...ribbons]) h.destroy();
    ribbons = [];
  }

  function tick(seconds) {
    clock += seconds;
    tickPuffs(seconds); tickStains(seconds); drawRings(seconds); drawEmbers(seconds); drawGlints(seconds);
    shadows = shadows.filter((s) => !s.destroyed);
  }
  // Destroys what was drawn; the textures stay for the next moment.
  function clear() {
    for (const p of puffs) p.s.destroy();
    for (const s of stains) s.destroy();
    for (const s of shadows) s.destroy();
    for (const s of emberSprites ?? []) s.destroy();
    dropRibbons();
    ringG?.destroy(); glintG?.destroy();
    puffs = []; rings = []; stains = []; glints = []; shadows = []; emberSprites = null; ringG = glintG = null; emberLevel = 0; emberAt = null;
  }

  return {
    puff, dustRing, plume, ripple, stain, fadeStains, glints: glintList, embers, shadow, dropShadows, ribbon, dropRibbons, tick, clear,
    get puffCount() { return puffs.length; }, get ribbonCount() { return ribbons.length; }, get stainCount() { return stains.length; }, get glintCount() { return glints.length; },
  };
}
