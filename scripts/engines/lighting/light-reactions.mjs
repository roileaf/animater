// How Animater's light looks answer the creatures near them (Light configuration → Animater → Reacts to): eyes that follow
// and shut, a rune circle that wakes underfoot, torches that catch two by two. Only looks: no damage, no rules. All pure:
// what each light remembers is in `s`, places are from the light in look pixels (62 to a square), x to the right, y down.
// Approved by Roi on tools/fx-gallery/light-reactions-mock.html (2026-12-11).

// Who a light heeds (flags.animater.reactsTo). Nobody unless it is asked to.
export const REACTS_TO = Object.freeze({
  '': 'Nobody', pc: 'Characters', all: 'Anyone', gm: 'When I say',
});
export const reactsToOf = (flag) => (Object.hasOwn(REACTS_TO, flag ?? '') ? flag ?? '' : '');
// With the world's switch off a light heeds no creature; one the GM lights by hand still waits for the GM.
export const heeding = (flag, on = true) => { const v = reactsToOf(flag); return v === 'gm' || on ? v : ''; };

// Whether a creature sets a light off on this screen. A player's creature does wherever it stands; any other only where this
// screen shows it, so that a light never gives away an ambush. Never one the GM has hidden.
export function setsOff({ hidden = false, secret = false, pc = false, owned = false, seen = true } = {}, to = '') {
  if (hidden || secret) return false;
  return (owned || seen) && (to === 'pc' ? pc : to === 'all');
}

// A walk (runway, torch walk): how many rows, how far apart its sides, whether it ends in a ring. A torch walk of one pair
// stands it across the light's centre, to fit two sconces the map draws, and never ends in a ring.
export const WALK = Object.freeze({ rows: { min: 1, max: 8, value: 5 }, width: { min: 0.5, max: 10, value: 2.5 } });
const within = (v, { min, max, value }) => { const n = Number(v); return v !== null && v !== '' && Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : value; };
export function walkOf(flags = {}) {
  const rows = Math.round(within(flags?.walkRows, WALK.rows));
  return { rows, width: within(flags?.walkWidth, WALK.width), ring: rows > 1 && !(flags?.walkRing === false || flags?.walkRing === 'false') };
}

// Fit to sconces (pure): a light's place, Rotation and Walk width so that its first pair of torches stands on `a` and `b`
// (map px). `rotation` the way it faced, kept if it can be (else turned round); `rows` its pairs, `reach` its reach in px,
// `grid` px to a square. A longer walk's first pair stands 0.8 of the walk (0.86 of its reach) behind its centre, so the
// light goes that far ahead. null for two clicks on one spot; `capped` when they are further apart than the widest walk.
export function fitPair({ a, b, rotation = 0, rows = 1, reach = 0, grid = 100 }) {
  const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy);
  if (!(d >= 1) || !(grid > 0)) return null;
  // Its pair stands across (-cos, -sin) of its Rotation: that across along a→b.
  let turn = (Math.atan2(-dy, -dx) * 180) / Math.PI;
  if (Math.abs((((turn - (Number(rotation) || 0)) % 360) + 540) % 360 - 180) > 90) turn += 180;
  turn = ((turn % 360) + 360) % 360;
  const wide = d / grid, width = Math.min(WALK.width.max, Math.max(WALK.width.min, wide));
  const r = (turn * Math.PI) / 180, ahead = rows > 1 ? 0.8 * 0.86 * Math.max(0, Number(reach) || 0) : 0;
  return { x: (a.x + b.x) / 2 - Math.sin(r) * ahead, y: (a.y + b.y) / 2 + Math.cos(r) * ahead, rotation: turn, width, capped: wide > WALK.width.max };
}

const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const soft = (a, b, v) => { const x = clamp((v - a) / (b - a)); return x * x * (3 - 2 * x); };
export const ease = (a, b, dt, s) => a + (b - a) * (1 - Math.exp(-dt / s));

export const CREATURES = 4;
// The creatures a light heeds, each keeping its place in the list while it stays, coming in and going out softly.
// `near`: [{ id, x, y }], nearest first. Fills s.slots: [{ id, x, y, d, z (0-1 how much), vx, vy }].
export function follow(s, near, dt) {
  const slots = (s.slots ??= Array.from({ length: CREATURES }, () => ({ id: null, x: 0, y: 0, d: 1, z: 0, vx: 0, vy: 0, here: false })));
  for (const c of slots) c.here = false;
  for (const n of near.slice(0, CREATURES)) {
    let c = slots.find((o) => o.id === n.id);
    if (!c) { c = slots.find((o) => o.id === null) ?? slots.find((o) => !o.here && o.z < 0.02); if (!c) continue; Object.assign(c, { id: n.id, x: n.x, y: n.y, z: 0, vx: 0, vy: 0 }); }
    // A creature put down elsewhere (a teleport, a drop) has not run there.
    const vx = (n.x - c.x) / dt, vy = (n.y - c.y) / dt, far = Math.hypot(vx, vy) > 1500;
    c.vx = ease(c.vx, far ? 0 : vx, dt, 0.25); c.vy = ease(c.vy, far ? 0 : vy, dt, 0.25);
    c.x = n.x; c.y = n.y; c.d = Math.max(1, Math.hypot(n.x, n.y)); c.here = true;
  }
  for (const c of slots) { c.z = ease(c.z, c.here ? 1 : 0, dt, 0.25); if (!c.here) { c.vx = ease(c.vx, 0, dt, 0.25); c.vy = ease(c.vy, 0, dt, 0.25); if (c.z < 0.01) { c.id = null; c.z = 0; } } }
  return slots.filter((c) => c.here);
}

// Where a will-o'-wisp drifts of itself.
const drift = (T, R) => { const t = T * 0.16; return [(Math.sin(t) * 0.16 + Math.sin(t * 2.3 + 1) * 0.07) * R, (Math.cos(t * 0.8) * 0.16 + Math.sin(t * 1.9 + 2) * 0.07) * R]; };

// How far up the walk each torch stands, as a share of its length (the shader's own places).
const WALK_SHARE = 0.86, LAST = (ring) => (ring ? 0.12 : 0.95);

// Each look's memory: ({ s, near, dt, R, T, dir, walk, told }) → { A: [x, y, z, w] for its shader, rate (its clock),
// alarm (0-1 toward red) }. `near` are the creatures it heeds, `told` the GM's own word (true lit, false out), else null.
const MINDS = {
  eyes: () => ({ A: [0, 0, 0, 0] }),
  coil: () => ({ A: [0, 0, 0, 0] }),
  fairy: () => ({ A: [0, 0, 0, 0] }),
  runway: () => ({ A: [0, 0, 0, 0] }),
  rune({ s, near, dt, R, told }) {
    s.u ??= -0.3;
    if (told ?? near.some((n) => n.d < R * 0.74)) s.u = s.u > 7.55 ? (s.u > 7.7 ? -0.3 : 7.5) : Math.min(7.5, s.u + dt * 1.7);
    else if (s.u >= 5.5) s.u = Math.max(s.u, 7.4) + dt * 1.2; else s.u = Math.max(-0.3, s.u - dt * 2.4);
    if (s.u > 9.4) s.u = -0.3;
    return { A: [s.u, 0, 0, 0] };
  },
  scanner({ s, near, dt, R, T, dir }) {
    const u = (T % 5) / 5, th = u < 0.5 ? u * 2 : 2 - u * 2, line = R * (0.02 + 0.96 * th * th * (3 - 2 * th));
    s.hold = Math.max(0, (s.hold ?? 0) - dt);
    for (const n of near) { const x = n.x * dir[0] + n.y * dir[1], y = n.y * dir[0] - n.x * dir[1]; if (Math.abs(x - line) < 9 && x > -10 && x < R && Math.abs(y) < R * 0.27 + 8) { s.on = n; s.hold = 1.1; } }
    s.heat = ease(s.heat ?? 0, s.hold > 0 ? 1 : 0, dt, s.hold > 0 ? 0.18 : 0.9);
    return { A: [s.on?.x ?? 0, s.on?.y ?? 0, s.heat, 0], alarm: clamp(s.heat * 1.2) };
  },
  ghost({ s, near, dt, R, T }) {
    const [hx, hy] = drift(T, R); s.x ??= hx; s.y ??= hy; let gx = hx, gy = hy, fear = 0;
    for (const n of near) { const dx = s.x - n.x, dy = s.y - n.y, d = Math.max(1, Math.hypot(dx, dy)), f = soft(170, 70, d); gx += (n.x + (dx / d) * 150 - gx) * f; gy += (n.y + (dy / d) * 150 - gy) * f; fear = Math.max(fear, f); }
    const far = Math.hypot(gx, gy) / (R * 0.72); if (far > 1) { gx /= far; gy /= far; }
    const ox = s.x, oy = s.y; s.x = ease(s.x, gx, dt, 0.7); s.y = ease(s.y, gy, dt, 0.7);
    s.v = ease(s.v ?? 0, soft(8, 45, Math.hypot(s.x - ox, s.y - oy) / dt), dt, 0.3); s.f = ease(s.f ?? 0, fear, dt, 0.5);
    return { A: [s.x, s.y, s.f, s.v] };
  },
  heart({ s, near, dt, R }) {
    s.n = ease(s.n ?? 0, near.reduce((v, n) => Math.max(v, soft(R * 0.95, 50, n.d)), 0), dt, 0.6);
    return { A: [s.n, 0, 0, 0], rate: 0.75 + 1.05 * s.n };
  },
  dome({ s, near, dt, R }) {
    const D = R * 0.84, was = (s.was ??= new Map()); s.age = (s.age ?? 9) + dt;
    const here = new Set();
    for (const n of near) { here.add(n.id); const in_ = n.d < D, w = was.get(n.id); if (w !== undefined && w !== in_ && s.age > 0.45) { s.hx = (n.x / n.d) * 0.97; s.hy = (n.y / n.d) * 0.97; s.age = 0; } was.set(n.id, in_); }
    for (const id of was.keys()) if (!here.has(id)) was.delete(id);
    return { A: [s.hx ?? 0, s.hy ?? 0, s.age / 2.2, 0] };
  },
  candles({ s, near, dt }) {
    let vx = 0, vy = 0, most = 0; for (const n of near) { const w = Math.hypot(n.vx, n.vy) * soft(230, 90, n.d); if (w > most) { most = w; vx = n.vx; vy = n.vy; } }
    s.x = ease(s.x ?? 0, vx, dt, 0.2); s.y = ease(s.y ?? 0, vy, dt, 0.2);
    // A draught never blows a flame further than its candle.
    const v = Math.max(1, Math.hypot(s.x, s.y) / 110); return { A: [s.x / 100 / v, s.y / 100 / v, 0, 0] };
  },
  torches({ s, near, dt, R, dir, walk, told }) {
    const n = walk.rows, L = R * WALK_SHARE, last = LAST(walk.ring), step = (last + 0.8) / (n - 1), half = walk.half;
    s.a ??= -0.2; s.b ??= -0.2; let row = -1, end = false;
    if (told !== null) { row = told ? n : -2; end = told; s.away = told ? 0 : 9; }
    else {
      for (const c of near) {
        // One pair: lit whole by anybody within its reach.
        if (n === 1) { if (c.d < R) row = 1; continue; }
        const v = (c.x * dir[0] + c.y * dir[1]) / L, x = Math.abs(c.y * dir[0] - c.x * dir[1]);
        if (x < half * 1.8 && v < last + 0.4) row = Math.max(row, (v + 0.9) / step + 0.6);
        if (walk.ring && Math.hypot(x, (v - 0.68) * L) < L * 0.52) end = true;
      }
      // Out once everybody has gone, and not the moment they step round a corner.
      s.away = near.length ? 0 : (s.away ?? 9) + dt; if (s.away > 1.5) row = -2;
    }
    s.want = row < -1 ? row : Math.max(s.want ?? -2, row);
    const aim = s.want < 0 ? -0.2 : s.want > n - 1 ? n + 2 : s.want;
    if (s.want < -1) { s.a = Math.max(-0.2, Math.min(s.a, n) - dt * 2.5); if (!end) s.ring = false; }
    else if (s.a < aim) s.a = Math.min(aim, s.a + dt * 2.6);
    // The ring waits for the walk before it; whoever comes straight to it, past the walk, has it alone.
    if (end && (s.a > n - 0.1 || (told === null && s.a < 0.5))) s.ring = true;
    s.b = clamp(s.b + (s.ring ? dt * 2.2 : -dt * 3), -0.2, 8);
    return { A: [s.a, s.b, 0, 0] };
  },
};
export const REACTIVE = Object.freeze(Object.keys(MINDS));
// A look heeding nobody: its ordinary self. A wisp still drifts, and every torch on the walk burns.
const ALONE = { ghost: ({ s, T, R }) => { const [x, y] = drift(T, R); s.x = x; s.y = y; return { A: [x, y, 0, 0] }; }, torches: () => ({ A: [20, 20, 0, 0] }) };
const OWN_SEQUENCE = new Set(['rune', 'torches']);

/** One look's memory a moment on: think(look, { s, near, dt, R, T, dir, walk, to, told }) → { A, rate, alarm, power, slots }. `to` as heeding() gives it. */
export function think(look, { s, near = [], dt, R, T, dir = [0, 1], walk = { rows: 5, half: 78, ring: true }, to = '', told = null }) {
  const mine = REACTIVE.includes(look) ? to : '';
  const here = follow(s, mine && mine !== 'gm' ? near : [], dt), arg = { s, near: here, dt, R, T, dir, walk, told: mine === 'gm' ? told === true : null };
  // The GM's word: a circle or a walk lights in its own order; any other look swells up from nothing.
  const bySelf = mine === 'gm' && !OWN_SEQUENCE.has(look), up = !bySelf || told === true;
  s.power = s.power === undefined ? (up ? 1 : 0) : clamp(s.power + (up ? dt : -dt) / 1.2);
  const said = !mine || bySelf ? ALONE[look]?.(arg) : MINDS[look](arg);
  return { A: said?.A ?? [-99, 0, 0, 0], rate: said?.rate ?? 1, alarm: said?.alarm ?? 0, power: s.power * s.power * (3 - 2 * s.power), slots: s.slots };
}
