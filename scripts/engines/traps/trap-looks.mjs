// The painted trap looks, all seen from straight above: spikes, darts, a swinging blade, falling rocks, a pit, a net, a rune
// and the GM's own picture. Each is built once for its region and then drawn as a function of the seconds since it went off
// (`t`, nothing at all at 0 or less) and of how far it has been put back (`back`, 0 to 1), so it can be drawn settled, or
// again from the start, at any moment.
import { paintKitPiece } from '../motion/decor-kit.mjs';
import { METALS, COLOURS, trapEnds } from './trap-model.mjs';
import { G, clamp, mix, out3, over, bump, seeded, tex, keep, sprite, wear, softDisc, dust, trapContext, cutToRegion } from './trap-paint.mjs';
import { MORE_LOOKS } from './trap-looks-more.mjs';
import { WALL_LOOKS, boulder } from './trap-looks-walls.mjs';
import { SPLASH_LOOKS } from './trap-looks-splash.mjs';
import { SNAKE_LOOKS, pitSnakes } from './trap-looks-snakes.mjs';
import { PLATE_LOOKS } from './trap-looks-plate.mjs';
import { FALL_LOOKS } from './trap-looks-falls.mjs';
import { pitRats } from './trap-looks-rats.mjs';
import { trapSigns } from './trap-signs.mjs';
import { HEAVY_LOOKS } from './trap-looks-heavy.mjs';
import { GRIM_LOOKS } from './trap-looks-grim.mjs';
import { STRANGE_LOOKS } from './trap-looks-strange.mjs';

// The rougher looks know only how they go on: put back, or done (`brief`: one that would never rest, and was not told to stay), they fade
// (`fades`: only those layers of it; what stands there anyway stays).
const FADE = 0.8, EASED = Object.fromEntries(Object.entries({ ...HEAVY_LOOKS, ...GRIM_LOOKS, ...STRANGE_LOOKS }).map(([kind, make]) => [kind, (c) => {
  const look = make(c), { cfg } = c, ends = look.brief && (c.single || (cfg.when !== 'always' && cfg.after !== 'stays')) ? trapEnds({ ...cfg, speed: 1 }) : Infinity, all = Object.values(c.layers);
  return { ...look, lasts: ends, settles: Math.min(ends, look.settles ?? Infinity), set(t, back) { const left = (1 - back) * clamp((ends - t) / FADE); look.set(left > 0 ? t : -1); for (const l of look.fades ?? all) l.alpha = left; } };
}]));

const LOOKS = {
  ...MORE_LOOKS, ...WALL_LOOKS, ...SPLASH_LOOKS, ...SNAKE_LOOKS, ...PLATE_LOOKS, ...FALL_LOOKS, ...EASED,
  spikes(c) {
    const { PIXI, r, layers, cfg } = c, m = METALS[cfg.metal], big = Math.max(1, Math.sqrt(r.w * r.h / G / G) / 8), per = (cfg.amount >= 3 ? 3 : cfg.amount <= 1 ? 1.5 : 2) / big, nx = Math.max(1, Math.round(r.w / G * per)), ny = Math.max(1, Math.round(r.h / G * per)), sx = r.w / nx, sy = r.h / ny, mid = { x: r.x + r.w / 2, y: r.y + r.h / 2 }, list = [];
    const hole = tex(c, 'spikehole', 24, 24, (g) => { const d = g.createRadialGradient(12, 12.6, 2, 12, 12, 9); d.addColorStop(0, '#050506'); d.addColorStop(0.75, '#0c0c0d'); d.addColorStop(1, '#24221f'); g.fillStyle = d; g.beginPath(); g.arc(12, 12, 8.4, 0, 7); g.fill(); g.lineWidth = 0.8; g.strokeStyle = 'rgba(214,205,186,.4)'; g.beginPath(); g.arc(12, 12, 8.7, 0.2, 2.2); g.stroke(); g.strokeStyle = 'rgba(0,0,0,.6)'; g.beginPath(); g.arc(12, 12, 8.7, 3.2, 5.4); g.stroke(); });
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const x = r.x + sx * (i + 0.5), y = r.y + sy * (j + 0.5); if (!c.inside(x, y)) continue; c.spots.push({ x, y }); const h = sprite(PIXI, hole); h.position.set(x, y); layers.low.addChild(h);
      const shade = sprite(PIXI, softDisc(c)); layers.low.addChild(shade);
      const g = new PIXI.Graphics(); g.position.set(x, y); layers.mid.addChild(g);
      const rng = seeded(i * 71 + j * 19 + 5); list.push({ x, y, h, shade, g, lean: [(x - mid.x) / 260 + (rng() - 0.5) * 0.14, (y - mid.y) / 260 + (rng() - 0.5) * 0.05], late: rng() * 0.05 + Math.hypot(x - mid.x, y - mid.y) / 2600, turn: rng() * 0.5, tall: 0.92 + rng() * 0.16 });
    }
    const hex = (s) => parseInt(s.slice(1), 16);
    const puffs = dust(c, layers.mid, [[mid.x, mid.y, 0.05, 8]], { size: r.w / 150 });
    return { settles: 2.2, hit: 0.08, touch: 'jolt', set(t, back) {
      puffs(t);
      for (const s of list) {
        const up = (t <= s.late ? 0 : over((t - s.late) / 0.13)) * (1 - back) * s.tall; s.h.visible = t > 0 || c.ghost; if (up === s.was) continue; s.was = up; s.g.clear(); s.shade.visible = up > 0.05; if (up <= 0.02) continue;
        s.shade.position.set(s.x + 9 * up, s.y + 10 * up); s.shade.scale.set(0.34 + 0.34 * up, 0.3 + 0.3 * up); s.shade.alpha = 0.6;
        // From above a spike is its base with the point standing over it, leaning out from the middle as the eye sees it.
        const R = 7.6 * (0.55 + 0.45 * up), tip = [s.lean[0] * 27 * up - 3.2 * up, s.lean[1] * 27 * up - 7 * up], n = 6, pts = Array.from({ length: n }, (_, k) => { const a = s.turn + k / n * 6.2832; return [Math.cos(a) * R, Math.sin(a) * R]; });
        s.g.beginFill(hex(m.edge)).drawPolygon(pts.flatMap(([a, b]) => [a * 1.14, b * 1.14])).endFill();
        for (let k = 0; k < n; k++) { const p = pts[k], q = pts[(k + 1) % n], nx2 = (p[0] + q[0]) / 2 / R, ny2 = (p[1] + q[1]) / 2 / R, lit = -(nx2 * 0.7 + ny2 * 0.72); s.g.beginFill(hex(lit > 0.45 ? m.light : lit > -0.25 ? m.mid : m.dark)).drawPolygon([...p, ...q, ...tip]).endFill(); }
        s.g.lineStyle(0.7, hex(m.light), 0.9); s.g.moveTo(pts[4][0] * 0.8, pts[4][1] * 0.8).lineTo(...tip); s.g.lineStyle(0); s.g.beginFill(0xffffff, 0.9).drawCircle(tip[0], tip[1], 1).endFill();
      }
    } };
  },
  darts(c) {
    const { PIXI, r, from, layers, cfg } = c, m = METALS[cfg.metal], n = [3, 6, 12][cfg.amount - 1] ?? 6, rng = seeded(c.seed ?? 11), list = [];
    const dart = tex(c, `dart${cfg.metal}`, 44, 12, (g) => {
      g.lineCap = 'round'; g.strokeStyle = '#23170c'; g.lineWidth = 2.5; g.beginPath(); g.moveTo(8, 6); g.lineTo(34, 6); g.stroke(); g.strokeStyle = '#8a6438'; g.lineWidth = 1.5; g.stroke(); g.strokeStyle = '#c79c63'; g.lineWidth = 0.5; g.beginPath(); g.moveTo(9, 5.6); g.lineTo(33, 5.6); g.stroke();
      g.fillStyle = m.edge; g.beginPath(); g.moveTo(43.4, 6); g.lineTo(33, 2.6); g.lineTo(34.4, 6); g.lineTo(33, 9.4); g.fill(); g.fillStyle = m.light; g.beginPath(); g.moveTo(42.2, 5.8); g.lineTo(34, 3.5); g.lineTo(35, 5.9); g.fill(); g.fillStyle = m.dark; g.beginPath(); g.moveTo(42.2, 6.2); g.lineTo(34, 8.5); g.lineTo(35, 6.1); g.fill();
      for (const s of [-1, 1]) { g.fillStyle = s < 0 ? '#c8bda4' : '#8f8268'; g.beginPath(); g.moveTo(14, 6); g.lineTo(9, 6 + s * 4.6); g.lineTo(1, 6 + s * 4.6); g.lineTo(5, 6); g.fill(); g.strokeStyle = 'rgba(40,30,18,.65)'; g.lineWidth = 0.35; for (let k = 0; k < 6; k++) { g.beginPath(); g.moveTo(12 - k * 1.6, 6); g.lineTo(8.6 - k * 1.5, 6 + s * 4.4); g.stroke(); } }
    });
    const streak = tex(c, 'streak', 120, 6, (g) => { const l = g.createLinearGradient(0, 0, 120, 0); l.addColorStop(0, 'rgba(235,228,210,0)'); l.addColorStop(1, 'rgba(235,228,210,.6)'); g.fillStyle = l; g.beginPath(); g.moveTo(0, 3); g.lineTo(120, 1.7); g.lineTo(120, 4.3); g.fill(); });
    const slot = tex(c, 'slot', 18, 18, (g) => { g.fillStyle = '#1b1712'; g.beginPath(); g.arc(9, 9, 6, 0, 7); g.fill(); g.fillStyle = '#030303'; g.beginPath(); g.arc(9, 9.4, 4, 0, 7); g.fill(); g.strokeStyle = 'rgba(220,208,180,.45)'; g.lineWidth = 0.7; g.beginPath(); g.arc(9, 9, 6, 0.3, 2.6); g.stroke(); });
    const mid = { x: r.x + r.w / 2, y: r.y + r.h / 2 }, aim = Math.atan2(mid.y - from.y, mid.x - from.x), wide = Math.min(r.w, r.h) * 0.34, side = [-Math.sin(aim), Math.cos(aim)], slots = Math.min(Math.ceil(n / 2), Math.max(3, Math.round(cfg.mouth * 2))), apart = cfg.mouth * G * Math.min(slots - 1, 2) / 2 / Math.max(1, slots - 1), holes = [];
    for (let i = 0; i < slots; i++) { const s = sprite(PIXI, slot), k = (i - (slots - 1) / 2) * apart; s.position.set(from.x + side[0] * k, from.y + side[1] * k); layers.low.addChild(s); holes.push(s); }
    for (let i = 0; i < n; i++) {
      const k = (i % slots - (slots - 1) / 2) * apart, a = { x: from.x + side[0] * k, y: from.y + side[1] * k }; let b = null; for (let go = 0; go < 12 && !(b && c.inside(b.x, b.y)); go++) { const spread = (rng() - 0.5) * 2 * wide, far = (rng() - 0.35) * Math.min(r.w, r.h) * 0.62; b = { x: mid.x + side[0] * spread + Math.cos(aim) * far, y: mid.y + side[1] * spread + Math.sin(aim) * far }; } if (!c.inside(b.x, b.y)) continue; c.spots.push(b);
      const shade = sprite(PIXI, dart, 0.98, 0.5), s = sprite(PIXI, dart, 0.98, 0.5), st = sprite(PIXI, streak, 1, 0.5); shade.tint = 0; layers.low.addChild(shade); layers.high.addChild(st, s); list.push({ a, b, s, st, shade, at: 0.05 + Math.floor(i / slots) * 0.16 + rng() * 0.05, rot: Math.atan2(b.y - a.y, b.x - a.x), len: Math.hypot(b.x - a.x, b.y - a.y), wob: rng() * 6 });
    }
    const puffs = dust(c, layers.mid, list.map((d) => [d.b.x, d.b.y, d.at + d.len / 1500, 2]), { size: 0.45 });
    return { settles: 4, hit: 0.05 + Math.hypot(from.x - mid.x, from.y - mid.y) / 1500, touch: 'jolt', set(t, back) {
      puffs(t); for (const h of holes) h.visible = t > 0 || c.ghost;
      for (const d of list) { const fly = d.len / 1500, k = (t - d.at) / fly, on = k > 0; d.s.visible = d.shade.visible = on; d.st.visible = on && k < 1.15; if (!on) continue; const e = clamp(k), x = mix(d.a.x, d.b.x, e), y = mix(d.a.y, d.b.y, e), since = Math.max(0, t - d.at - fly), quiver = Math.sin(since * 70 + d.wob) * 0.12 * Math.exp(-since * 9) * (k > 1 ? 1 : 0);
        d.s.position.set(x, y); d.s.rotation = d.rot + quiver; d.s.scale.set(k > 1 ? 1.2 : 1.4, 1.4); d.shade.scale.set(1.2, 1.4); d.s.alpha = d.shade.alpha = 1 - back; d.shade.alpha *= 0.45; const lift = k > 1 ? 3 : 10; d.shade.position.set(x + lift * 0.8, y + lift); d.shade.rotation = d.rot; d.st.position.set(x - Math.cos(d.rot) * 26, y - Math.sin(d.rot) * 26); d.st.rotation = d.rot; d.st.alpha = clamp((1.15 - k) * 5); }
    } };
  },
  blade(c) {
    const { PIXI, r, layers, cfg } = c, m = METALS[cfg.metal], long = c.long, n = clamp(Math.round((long ? r.w : r.h) / G * [0.5, 1, 1.5][cfg.amount - 1]), 1, 5), reach = (long ? r.h : r.w) / 2 + 26, list = [];
    // A pendulum hung over the middle of the region, seen down its length: the blade is a thin lens, nearer and larger at
    // the ends of its swing.
    const steel = tex(c, `blade${cfg.metal}`, 26, 124, (g, w, h) => {
      const shape = (k) => { g.beginPath(); g.moveTo(13, 2); g.quadraticCurveTo(13 + 10 * k, h / 2, 13, h - 2); g.quadraticCurveTo(13 - 10 * k, h / 2, 13, 2); g.closePath(); };
      shape(1.12); g.fillStyle = m.edge; g.fill(); shape(1); g.fillStyle = m.mid; g.fill(); g.save(); shape(1); g.clip(); g.fillStyle = m.light; g.fillRect(0, 0, 13, h); g.fillStyle = m.dark; g.fillRect(15.4, 0, 12, h); const s = g.createLinearGradient(0, 0, 0, h); s.addColorStop(0, 'rgba(255,255,255,.5)'); s.addColorStop(0.3, 'rgba(255,255,255,0)'); s.addColorStop(1, 'rgba(0,0,0,.35)'); g.fillStyle = s; g.fillRect(0, 0, w, h); g.restore(); wear(g, w, h, seeded(8), 150, '#fff', m.edge, 1.57);
      g.strokeStyle = 'rgba(255,255,255,.75)'; g.lineWidth = 0.6; g.beginPath(); g.moveTo(13, 4); g.lineTo(13, h - 4); g.stroke();
      g.fillStyle = m.edge; g.fillRect(7.6, h / 2 - 7, 10.8, 14); g.fillStyle = m.dark; g.fillRect(8.6, h / 2 - 6, 8.8, 12); g.fillStyle = m.light; for (const y of [-3.4, 3.4]) { g.beginPath(); g.arc(13, h / 2 + y, 1.3, 0, 7); g.fill(); }
    });
    for (let i = 0; i < n; i++) {
      const k = (i + 0.5) / n, x = long ? r.x + r.w * k : r.x + r.w / 2, y = long ? r.y + r.h / 2 : r.y + r.h * k, box = new PIXI.Container(), low = new PIXI.Container(); box.position.set(x, y); low.position.set(x, y); if (!long) { box.rotation = low.rotation = Math.PI / 2; } layers.low.addChild(low); layers.high.addChild(box);
      const cut = new PIXI.Graphics(); cut.beginFill(0x080706, 0.9).drawRoundedRect(-3, -reach + 6, 6, reach * 2 - 12, 3).endFill(); cut.lineStyle(0.8, 0xd8cbb0, 0.35).moveTo(3.4, -reach + 9).lineTo(3.4, reach - 9); low.addChild(cut);
      const shade = sprite(PIXI, steel); shade.tint = 0; low.addChild(shade); const ghosts = Array.from({ length: 5 }, () => { const s = sprite(PIXI, steel); box.addChild(s); return s; }), arm = new PIXI.Graphics(), s = sprite(PIXI, steel); box.addChild(arm, s); list.push({ cut, shade, ghosts, arm, s, phase: i % 2 ? Math.PI : 0 });
    }
    const stays = cfg.when === 'always' || cfg.after === 'stays';
    return { settles: stays ? Infinity : 14, hit: 0.24, touch: 'jolt', again: 0.62, set(t, back) {
      const swing = (at, p) => { const drop = out3(at / 0.25), die = stays ? 1 : Math.exp(-Math.max(0, at - 1.6) * 0.55); return Math.cos(at * 5 + p) * drop * die; };
      for (const b of list) { const on = t > 0 && back < 1; b.cut.visible = on || c.ghost; b.shade.visible = b.s.visible = b.arm.visible = on; b.ghosts.forEach((g) => { g.visible = on; }); if (!on) continue; const v = swing(t, b.phase), y = v * reach, high = v * v, k = (0.8 + 0.42 * high) * (1 - back * 0.4);
        b.s.position.set(0, y); b.s.scale.set(k); b.s.alpha = 1 - back; const off = c.cast(8 + 26 * high, 10 + 24 * high); b.shade.position.set(off.x, y + off.y); b.shade.scale.set(k * 0.94); b.shade.alpha = (0.5 - 0.22 * high) * (1 - back);
        b.ghosts.forEach((g, i) => { const w = swing(Math.max(0, t - (i + 1) * 0.016), b.phase); g.position.set(0, w * reach); g.scale.set((0.8 + 0.42 * w * w)); g.alpha = 0.2 * (1 - i / 5) * (1 - back) * clamp(Math.abs(w - v) * 9); });
        b.arm.clear().lineStyle(6.4, parseInt(m.edge.slice(1), 16), 1 - back).moveTo(0, 0).lineTo(0, y * 0.92).lineStyle(4.4, parseInt(m.dark.slice(1), 16), 1 - back).moveTo(0, 0).lineTo(0, y * 0.92).lineStyle(1, parseInt(m.light.slice(1), 16), 0.7 * (1 - back)).moveTo(-1.2, 0).lineTo(-1.2, y * 0.92); b.arm.lineStyle(0).beginFill(parseInt(m.edge.slice(1), 16), 1 - back).drawCircle(0, 0, 7).endFill().beginFill(parseInt(m.mid.slice(1), 16), 1 - back).drawCircle(-0.6, -0.8, 5).endFill();
      }
    } };
  },
  rocks(c) {
    if (c.cfg.form === 'boulder') return boulder(c);
    const { PIXI, r, layers, cfg } = c, n = [6, 13, 24][cfg.amount - 1], rng = seeded(c.seed ?? 21), list = [], area = r.w * r.h / 40000;
    const art = (i) => keep(c, `rock${i}`, () => PIXI.Texture.from(c.paint(i % 5 === 4 ? 'rubble' : 'boulder', 40 + i * 17, 260, {}).canvas, { mipmap: PIXI.MIPMAP_MODES.ON }));
    for (let i = 0; i < Math.min(60, Math.round(n * Math.max(0.6, area))); i++) { let x = 0, y = 0, found = false; for (let go = 0; go < 12 && !found; go++) { x = r.x + (0.1 + rng() * 0.8) * r.w; y = r.y + (0.1 + rng() * 0.8) * r.h; found = c.inside(x, y); } if (!found) continue; c.spots.push({ x, y }); const shade = sprite(PIXI, softDisc(c)), s = sprite(PIXI, art(i % 10)), big = i % 5 === 4 ? 0.75 : 0.32 + rng() ** 1.5 * 0.72; layers.low.addChild(shade); layers.mid.addChild(s); list.push({ s, shade, x, y, size: big * G / 332, at: 0.24 + i * 0.035 + rng() * 0.07, rot: rng() * 6.28, spin: (rng() - 0.5) * 2.4, dx: (rng() - 0.5) * 24, dy: (rng() - 0.5) * 24 }); }
    list.sort((a, b) => a.size - b.size).forEach((d) => layers.mid.addChild(d.s));
    const puffs = dust(c, layers.high, [...list.map((d) => [d.x, d.y, d.at + 0.3, 5]), [r.x + r.w / 2, r.y + r.h / 2, 0, 5]], { size: 1.25 });
    return { settles: 5, hit: 0.6, touch: 'crush', shake: 1, grit: ['#8f877a', '#6c655b', '#b5ab9a'], marks: list.map((d) => ({ x: d.x, y: d.y, w: d.size * 260, h: d.size * 260, dark: 0.32 })), set(t, back) { puffs(t); for (const d of list) { const k = clamp((t - d.at) / 0.3), fall = k * k, land = Math.max(0, t - d.at - 0.3), hop = Math.exp(-land * 7) * Math.abs(Math.sin(land * 14)) * 0.13, roll = out3(land / 0.35), high = 1 - fall; const on = t > d.at - 0.22; d.shade.visible = on; d.s.visible = k > 0; if (!on) continue;
      const x = d.x + d.dx * roll, y = d.y + d.dy * roll, z = d.size * (1 + high * 1.5 + hop); d.s.position.set(x - high * 18, y - high * 30); d.s.scale.set(z); d.s.rotation = d.rot + d.spin * (k + roll * 0.4); d.s.alpha = clamp(k * 5) * (1 - back); d.shade.position.set(x + 5 + high * 6, y + 6 + high * 8); d.shade.scale.set(d.size * 5.6 * (1 + high * 0.9)); d.shade.alpha = clamp((t - d.at + 0.22) * 4) * (0.7 - high * 0.42) * (1 - back); } } };
  },
  pit(c) {
    const { PIXI, r, layers, cfg } = c, m = METALS[cfg.metal], box = new PIXI.Container(); box.position.set(r.x, r.y); layers.low.addChild(box); const W = r.w, H = r.h;
    // Down a shaft: its floor is smaller than its mouth, the courses of its walls closing toward it, darker with the depth.
    const dim = (g) => { const s = g.createLinearGradient(0, 0, W * 0.75, H * 0.75); s.addColorStop(0, 'rgba(0,0,0,.72)'); s.addColorStop(0.45, 'rgba(0,0,0,.2)'); s.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = s; g.fillRect(0, 0, W, H); };
    const deep = tex(c, `pit${W}x${H}${cfg.bottom}`, W, H, (g) => {
      const rng = seeded(17), inset = Math.min(W, H) * 0.23; g.fillStyle = '#050505'; g.fillRect(0, 0, W, H);
      const rows = 7, ring = (k) => { const d = inset * (1 - (1 - k) ** 1.7); return [d, d, W - d, H - d]; };
      for (let q = 0; q < rows; q++) { const a = ring(q / rows), b = ring((q + 1) / rows), dim = 1 - (q / rows) * 0.86; const sides = [[[a[0], a[1]], [a[2], a[1]], [b[2], b[1]], [b[0], b[1]], 0.5], [[a[2], a[1]], [a[2], a[3]], [b[2], b[3]], [b[2], b[1]], 0.72], [[a[2], a[3]], [a[0], a[3]], [b[0], b[3]], [b[2], b[3]], 1], [[a[0], a[3]], [a[0], a[1]], [b[0], b[1]], [b[0], b[3]], 0.86]];
        for (const [p, s, u, v, lit] of sides) { const len = Math.hypot(s[0] - p[0], s[1] - p[1]), count = Math.max(2, Math.round(len / 27)); for (let i = -1; i < count + 1; i++) { const off = q % 2 ? 0.5 : 0, k0 = clamp((i + off + 0.03) / count), k1 = clamp((i + off + 0.97) / count); if (k1 <= k0) continue; const P = (x, y) => [mix(mix(p[0], s[0], x), mix(v[0], u[0], x), y), mix(mix(p[1], s[1], x), mix(v[1], u[1], x), y)], tone = (0.82 + rng() * 0.32) * dim * lit; const quad = [P(k0, 0.07), P(k1, 0.07), P(k1, 0.95), P(k0, 0.95)]; g.fillStyle = `rgb(${118 * tone},${108 * tone},${94 * tone})`; g.beginPath(); quad.forEach((z, w) => (w ? g.lineTo(...z) : g.moveTo(...z))); g.fill(); g.strokeStyle = `rgba(210,196,168,${0.24 * dim * lit})`; g.lineWidth = 0.5; g.beginPath(); g.moveTo(...quad[0]); g.lineTo(...quad[1]); g.stroke(); } } }
      const f = ring(1); g.save(); g.beginPath(); g.rect(f[0], f[1], f[2] - f[0], f[3] - f[1]); g.clip(); g.fillStyle = '#17130f'; g.fillRect(0, 0, W, H); for (let i = 0; i < 260; i++) { g.fillStyle = rng() < 0.5 ? 'rgba(70,58,44,.35)' : 'rgba(0,0,0,.4)'; g.beginPath(); g.ellipse(f[0] + rng() * (f[2] - f[0]), f[1] + rng() * (f[3] - f[1]), 1 + rng() * 5, 1 + rng() * 3, rng() * 3, 0, 7); g.fill(); }
      if (cfg.bottom === 'spikes') for (let y = f[1] + 12; y < f[3] - 6; y += 20) for (let x = f[0] + 12; x < f[2] - 6; x += 20) { const tx = x + (x - W / 2) * 0.1, ty = y + (y - H / 2) * 0.1; for (let k = 0; k < 5; k++) { const a = k / 5 * 6.283, b = (k + 1) / 5 * 6.283, lit = -(Math.cos((a + b) / 2) + Math.sin((a + b) / 2)); g.fillStyle = lit > 0.5 ? '#8d959b' : lit > -0.4 ? '#4c5258' : '#1d2023'; g.beginPath(); g.moveTo(x + Math.cos(a) * 4.6, y + Math.sin(a) * 4.6); g.lineTo(x + Math.cos(b) * 4.6, y + Math.sin(b) * 4.6); g.lineTo(tx, ty); g.fill(); } }
      if (cfg.bottom === 'water') { const s = g.createLinearGradient(0, f[1], W, f[3]); s.addColorStop(0, '#0f2a30'); s.addColorStop(0.5, '#1c4650'); s.addColorStop(1, '#0a1c22'); g.fillStyle = s; g.fillRect(0, 0, W, H); g.strokeStyle = 'rgba(190,226,226,.28)'; g.lineWidth = 0.7; for (let i = 0; i < 16; i++) { const x = f[0] + rng() * (f[2] - f[0]), y = f[1] + rng() * (f[3] - f[1]); g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + 7, y - 3, x + 15, y); g.stroke(); } }
      g.restore(); if (cfg.bottom !== 'water') dim(g);
    });
    const well = sprite(PIXI, deep, 0, 0); box.addChild(well);
    // Water moves (trap-water.mjs), over the painted water, which shows where it cannot be drawn. The mouth's shadow falls on both.
    if (cfg.bottom === 'water') {
      const pool = new PIXI.Container(), d = Math.min(W, H) * 0.23, [x0, y0, x1, y1] = [r.x + d, r.y + d, r.x + W - d, r.y + H - d]; c.mapped(pool, r.x, r.y);
      box.addChild(pool, sprite(PIXI, tex(c, `pitshade${W}x${H}`, W, H, dim), 0, 0)); c.leaving = c.pool?.({ root: pool, areas: [c.onMap([x0, y0, x1, y0, x1, y1, x0, y1])] }).remove;
    }
    const alive = { snakes: pitSnakes, rats: pitRats }[cfg.bottom]?.(c, box);
    const leaf = tex(c, `leaf${W}x${H}${cfg.metal}`, W / 2, H, (g, w, h) => { const rng = seeded(9), planks = Math.max(2, Math.round(w / 24)); for (let i = 0; i < planks; i++) { const x = i * w / planks, v = 0.88 + rng() * 0.26; g.fillStyle = `rgb(${104 * v},${76 * v},${47 * v})`; g.fillRect(x, 0, w / planks, h); for (let k = 0; k < 70; k++) { g.strokeStyle = rng() < 0.55 ? 'rgba(38,24,12,.3)' : 'rgba(205,165,112,.22)'; g.lineWidth = 0.35; const a = x + rng() * w / planks, y = rng() * h; g.beginPath(); g.moveTo(a, y); g.lineTo(a + (rng() - 0.5), y + 8 + rng() * 40); g.stroke(); } g.fillStyle = 'rgba(16,9,4,.85)'; g.fillRect(x - 0.6, 0, 1.2, h); g.fillStyle = 'rgba(226,190,138,.3)'; g.fillRect(x + 0.7, 0, 0.6, h); }
      for (const y of [h * 0.16, h * 0.84]) { g.fillStyle = m.edge; g.fillRect(0, y - 7, w, 14); g.fillStyle = m.mid; g.fillRect(0, y - 6, w, 12); g.fillStyle = m.light; g.fillRect(0, y - 6, w, 1.2); g.fillStyle = m.dark; g.fillRect(0, y + 4.4, w, 1.6); for (let x = 10; x < w; x += 22) { g.fillStyle = m.edge; g.beginPath(); g.arc(x + 0.5, y + 0.6, 2.6, 0, 7); g.fill(); g.fillStyle = m.light; g.beginPath(); g.arc(x, y, 1.9, 0, 7); g.fill(); } } g.strokeStyle = '#140c05'; g.lineWidth = 1.4; g.strokeRect(0.7, 0.7, w - 1.4, h - 1.4); });
    const left = sprite(PIXI, leaf, 0, 0), right = sprite(PIXI, leaf, 0, 0); right.position.x = W; box.addChild(left, right); const rim = new PIXI.Graphics(); rim.lineStyle(2, 0x0b0907, 0.9).drawRect(0, 0, W, H).lineStyle(1, 0xd9cbab, 0.35).moveTo(1, H + 1.4).lineTo(W + 1.4, H + 1.4).lineTo(W + 1.4, 1); box.addChild(rim); cutToRegion(c, box, layers.low);
    const puffs = dust(c, layers.mid, [[r.x + W / 2, r.y + H * 0.2, 0.2, 6], [r.x + W / 2, r.y + H * 0.8, 0.2, 6]], { size: 0.9 });
    return { settles: alive ? Infinity : 2.5, hit: 0.1, touch: 'fall', set(t, back, now) { puffs(t); alive?.(t, back, now); const a = clamp(bump(t / 0.62) * (1 - back)), f = Math.cos(a * Math.PI / 2 * 0.985); box.visible = t > 0 || c.ghost; left.scale.x = Math.max(0.03, f); right.scale.x = -Math.max(0.03, f); left.tint = right.tint = (() => { const v = Math.round(255 * (0.3 + 0.7 * f)); return (v << 16) | (v << 8) | v; })(); } };
  },
  net(c) {
    const { PIXI, r, layers, cfg } = c, W = r.w * 1.06, H = r.h * 1.06, cells = Math.max(6, Math.round(r.w / G * [4, 6, 9][cfg.amount - 1])), rows = Math.max(6, Math.round(cells * H / W)), g = new PIXI.Graphics(), sh = new PIXI.Graphics(), cx = r.x + r.w / 2, cy = r.y + r.h / 2; layers.mid.addChild(sh); layers.high.addChild(g); const rng = seeded(4), jig = Array.from({ length: (cells + 1) * (rows + 1) }, () => [rng() - 0.5, rng() - 0.5]);
    const puffs = dust(c, layers.mid, [[r.x + 20, r.y + 20, 0.42, 4], [r.x + r.w - 20, r.y + 20, 0.42, 4], [r.x + 20, r.y + r.h - 20, 0.42, 4], [r.x + r.w - 20, r.y + r.h - 20, 0.42, 4]], { size: 0.8 });
    const rope = cfg.metal === 'steel' || cfg.metal === 'dark' ? [0x14171a, 0x6c757d, 0xb9c3ca] : [0x24180c, 0x8c6d43, 0xd0b07c];
    return { settles: 5, hit: 0.42, touch: 'pin', set(t, back) { puffs(t); g.clear(); sh.clear(); if (t <= 0 || back >= 1) return; const k = clamp(t / 0.42), fall = k * k, high = 1 - fall, sag = Math.exp(-Math.max(0, t - 0.42) * 6) * Math.sin(Math.max(0, t - 0.42) * 26) * 0.05, open = mix(0.35, 1, out3(k * 1.15)), z = open * (1 + high * 0.6);
      const at = (i, j, drop) => { const u = i / cells * 2 - 1, v = j / rows * 2 - 1, q = jig[j * (cells + 1) + i], edge = Math.max(Math.abs(u), Math.abs(v)), flap = high * 0.12 * Math.sin(u * 4 + v * 3 + t * 24), wrap = 1 + (0.09 + sag) * Math.exp(-(u * u + v * v) * 5) * 1.6, pull = 1 - 0.07 * (1 - Math.abs(Math.abs(u) - Math.abs(v))) * edge; return [cx + (u * W / 2 * z * wrap * pull + (q[0] * 7) * (0.4 + fall)) + flap * 60 + drop[0], cy + (v * H / 2 * z * wrap * pull + (q[1] * 7) * (0.4 + fall)) + flap * 34 + drop[1]]; };
      const lay = (gfx, drop, width, colour, alpha) => { gfx.lineStyle({ width, color: colour, alpha, cap: 'round', join: 'round' }); const line = (list) => { gfx.moveTo(...list[0]); for (let i = 1; i < list.length - 1; i++) { const p = list[i], q = list[i + 1]; gfx.quadraticCurveTo(p[0], p[1], (p[0] + q[0]) / 2, (p[1] + q[1]) / 2); } gfx.lineTo(...list[list.length - 1]); }; for (let j = 0; j <= rows; j++) line(Array.from({ length: cells + 1 }, (_, i) => at(i, j, drop))); for (let i = 0; i <= cells; i++) line(Array.from({ length: rows + 1 }, (_, j) => at(i, j, drop))); };
      const a = 1 - back; lay(sh, [4 + high * 26, 5 + high * 32], 3, 0x000000, (0.42 - high * 0.25) * a); lay(g, [0, 0], 3.5, rope[0], a); lay(g, [0, 0], 2.2, rope[1], a); lay(g, [-0.5, -0.5], 0.7, rope[2], 0.85 * a);
      for (let j = 0; j <= rows; j++) for (let i = 0; i <= cells; i++) { const p = at(i, j, [0, 0]); g.lineStyle(0).beginFill(rope[0], a).drawCircle(p[0], p[1], 2.7).endFill().beginFill(rope[1], a).drawCircle(p[0] - 0.3, p[1] - 0.3, 2).endFill().beginFill(rope[2], 0.8 * a).drawCircle(p[0] - 0.8, p[1] - 0.8, 0.8).endFill(); if ((i % cells === 0) && (j % rows === 0)) g.beginFill(0x0c0d0f, a).drawCircle(p[0], p[1], 8).endFill().beginFill(0x565d64, a).drawCircle(p[0] - 0.6, p[1] - 0.8, 6.4).endFill().beginFill(0xaab3ba, 0.8 * a).drawCircle(p[0] - 2.2, p[1] - 2.4, 2).endFill(); } } };
  },
  rune(c) {
    const { PIXI, r, layers, cfg } = c, size = Math.min(r.w, r.h) * 0.94, [a, b] = COLOURS[cfg.colour], x = r.x + r.w / 2, y = r.y + r.h / 2, box = new PIXI.Container(); box.position.set(x, y); layers.low.addChild(box);
    const S = 200, paint = (g, ring) => { const rng = seeded(31), C = S / 2, line = (w, f) => { for (const [ww, al, col] of [[w * 6, 0.1, a], [w * 3, 0.24, a], [w * 1.25, 0.95, a], [w * 0.5, 1, b]]) { g.lineWidth = ww; g.globalAlpha = al; g.strokeStyle = col; g.beginPath(); f(); g.stroke(); } g.globalAlpha = 1; }; g.lineCap = 'round'; g.lineJoin = 'round';
      if (ring === 0) { line(1.7, () => g.arc(C, C, 92, 0, 6.2832)); line(1, () => g.arc(C, C, 73, 0, 6.2832)); for (let i = 0; i < 18; i++) { const t = i / 18 * 6.2832; g.save(); g.translate(C + Math.cos(t) * 82.5, C + Math.sin(t) * 82.5); g.rotate(t + 1.5708); const p = Array.from({ length: 4 }, () => [(rng() - 0.5) * 8, (rng() - 0.5) * 11]); line(0.85, () => { g.moveTo(0, -5.6); g.lineTo(0, 5.6); g.moveTo(0, p[0][1] * 0.6); g.lineTo(p[1][0] > 0 ? 4 : -4, p[1][1] * 0.8); g.lineTo(0, p[2][1] * 0.5); if (i % 3 === 0) { g.moveTo(-3.4, 3); g.lineTo(3.4, 3); } }); g.restore(); } }
      else { const pts = Array.from({ length: 7 }, (_, i) => [C + Math.cos(i / 7 * 6.2832 - 1.57) * 66, C + Math.sin(i / 7 * 6.2832 - 1.57) * 66]); line(1.1, () => { for (let i = 0; i <= 7; i++) { const p = pts[i * 3 % 7]; if (i) g.lineTo(...p); else g.moveTo(...p); } }); line(1, () => g.arc(C, C, 28, 0, 6.2832)); for (const p of pts) line(0.8, () => g.arc(p[0], p[1], 4.4, 0, 6.2832)); line(1.5, () => { g.moveTo(C, C - 17); g.lineTo(C + 11, C + 1); g.lineTo(C - 9, C + 4); g.lineTo(C + 1, C + 18); }); } };
    const outer = sprite(PIXI, tex(c, `rune0${cfg.colour}`, S, S, (g) => paint(g, 0))), inner = sprite(PIXI, tex(c, `rune1${cfg.colour}`, S, S, (g) => paint(g, 1))), warm = sprite(PIXI, tex(c, `runeglow${cfg.colour}`, 200, 200, (g) => { const s = g.createRadialGradient(100, 100, 0, 100, 100, 100); s.addColorStop(0, a); s.addColorStop(1, `${a}00`); g.fillStyle = s; g.fillRect(0, 0, 200, 200); })); for (const s of [outer, inner, warm]) { s.blendMode = PIXI.BLEND_MODES.ADD; box.addChild(s); s.scale.set(size / S); } const mask = new PIXI.Graphics(); box.addChild(mask); outer.mask = mask; const burnt = sprite(PIXI, outer.texture); burnt.tint = 0; burnt.scale.set(size / S); box.addChildAt(burnt, 0);
    const lead = 0.85; let fired = false; return { settles: 3, hit: lead + 0.05, touch: 'jolt', shake: 0.6, set(t, back, now) { const k = clamp(t / 0.5), gone = 1 - clamp((t - lead) / 0.35); if (t < lead) fired = false; mask.clear().beginFill(0xffffff).moveTo(0, 0).arc(0, 0, size, -1.57, -1.57 + 6.2832 * out3(k) + 0.001).closePath().endFill(); outer.visible = inner.visible = warm.visible = t > 0 && gone > 0; outer.alpha = gone; inner.alpha = clamp((t - 0.22) * 4) * gone; inner.rotation = -(1 - out3(t / 0.8)) * 1.3; warm.alpha = (0.12 + 0.75 * clamp((t - 0.45) / 0.4) ** 2) * k * gone * (0.92 + 0.08 * Math.sin(now * 30)); warm.scale.set(size / S * 1.15); burnt.visible = t > lead; burnt.alpha = 0.55 * clamp((t - lead) * 3) * (1 - back); if (t >= lead && !fired) { fired = true; if (!c.ghost) c.blast?.(x, y, size * 0.62, cfg.energy); } } };
  },
  own(c) {
    const { PIXI, r, layers, cfg } = c, box = new PIXI.Container(); layers.mid.addChild(box); let s = null;
    // The GM's picture or video, once it is loaded (`art`: a promise of its texture; none: nothing to show).
    void Promise.resolve(cfg.art ? c.art?.(cfg.art) : null).then((texture) => { if (!texture) return; if (texture.trapOwn) { const free = () => texture.destroy(true); if (c.gone) { free(); return; } c.freed = free; } if (c.gone) return; s = sprite(PIXI, texture); s.position.set(r.x + r.w / 2, r.y + r.h / 2); s.alpha = 0; box.addChild(s); }).catch(() => {});
    return { hit: 0.1, touch: 'jolt', set(t, back) { box.visible = t > 0; if (!s?.texture?.baseTexture?.valid) return; const fit = (w, h) => Math.min(w / s.texture.width, h / s.texture.height), q = Math.sin((cfg.turn ?? 0) * Math.PI / 180) ** 2, k = mix(fit(c.w0, c.h0), fit(c.h0, c.w0), q), e = out3(t / 0.3); s.alpha = clamp(t * 6) * (1 - back); s.scale.set(k * (cfg.enter === 'drops' ? 2 - e : cfg.enter === 'grows' ? e : 1)); s.position.y = r.y + r.h / 2 - (cfg.enter === 'slides' ? (1 - e) * r.h : 0); } };
  },
};
/** A painted look on a region: { hit (seconds until it reaches a creature), touch (how it takes one), again (it strikes again
 *  that often), signs(t, back) (what is seen of one that falls before it does), settles (still from then on), shake, spots (where its pieces land), set(t, back, now), destroy() }. */
export function buildPaintedLook({ kind, paint = paintKitPiece, ...given }) { const c = trapContext({ ...given, paint }), own = LOOKS[kind](c), look = c.finish(own.marks ? { ...own, signs: trapSigns(c, own) } : own); look.set(-1, 0, 0); look.signs?.(-1, 0); return look; }
