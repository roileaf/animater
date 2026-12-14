// Condition body treatments: the creature itself reacts while a lasting condition
// is active (trembling in fear, swaying with nausea, turned to grey stone…).
// Applied locally to the token's sprite every frame and fully restored on removal;
// the token document never moves. One-off token motions (attacks, recoils) take
// priority: the treatment steps aside while they play.

import { nextFrame, cancelFrame } from './canvas-frame.mjs';

// Condition names (D&D 5e, PF2e, SF2e) → treatment.
const BY_NAME = {
  frightened: 'tremble', fleeing: 'tremble', glitching: 'tremble',
  poisoned: 'sway', diseased: 'sway', sickened: 'sway', charmed: 'sway', fascinated: 'sway', controlled: 'sway', untethered: 'sway',
  stunned: 'wobble', incapacitated: 'wobble', confused: 'wobble', stupefied: 'wobble',
  exhaustion: 'sag', fatigued: 'sag', encumbered: 'sag', 'heavily encumbered': 'sag', 'exceeding carrying capacity': 'sag', drained: 'sag', enfeebled: 'sag', slowed: 'sag', dehydration: 'sag', malnutrition: 'sag',
  grappled: 'struggle', grabbed: 'struggle', restrained: 'struggle', immobilized: 'struggle',
  blinded: 'search',
  // Daggerheart: Vulnerable is off balance.
  vulnerable: 'wobble',
  unconscious: 'breathe', sleeping: 'breathe', dying: 'breathe', stable: 'breathe',
  petrified: 'stone', prone: 'prone',
  paralyzed: 'still', dead: 'still',
};
// With several conditions, the token shows the most telling one: a body turned to
// stone or held still does not move at all, a body knocked down lies on its side, a body on the ground only breathes, and
// a grapple outweighs fear, sickness or weariness. Equal ranks: the latest applied.
export const BODY_PRIORITY = ['stone', 'still', 'shove', 'prone', 'breathe', 'struggle', 'wobble', 'tremble', 'sway', 'search', 'sag', 'limp', 'hunch', 'idle-hover', 'idle-swim', 'idle-breathe'];
// Idle life (engines/motion/idle-life.mjs): the lowest ranks, so any condition wins. It
// does not claim the token from other modules' motions (see moves()). Wounded looks
// (engines/playback/wounded-looks.mjs) rank just above it: a limp while moving, a hunch
// while still. A hunch is a held pose, so it does not claim the token either.
const IDLE_KINDS = new Set(['idle-hover', 'idle-swim', 'idle-breathe', 'hunch']);
const rank = (kind) => { const i = BODY_PRIORITY.indexOf(kind); return i < 0 ? BODY_PRIORITY.length : i; };
// The treatment a token shows for its active treatments (null: none, or no motion).
export function shownTreatment(kinds) {
  let best = null;
  for (const kind of kinds) if (best === null || rank(kind) <= rank(best)) best = kind;
  return best && !['stone', 'still'].includes(best) ? best : null;
}
// `entry`: a condition's name, or the condition itself (an item or ActiveEffect). The condition is known by its English
// slug (PF2e / SF2e system.slug) or status ids (D&D 5e, core) first, so a translated "Effrayé" still trembles; its name last.
export function bodyTreatment(entry = '') {
  if (entry && typeof entry === 'object') {
    for (const id of [entry.system?.slug, ...(entry.statuses ?? [])]) {
      const kind = id ? bodyTreatment(String(id).replace(/-/g, ' ')) : null;
      if (kind) return kind;
    }
    return bodyTreatment(entry.name ?? '');
  }
  const name = entry;
  const key = String(name).toLowerCase().replace(/^(?:condition|effect)\s*:\s*/, '').replace(/\s+\d+$/, '').trim();
  return BY_NAME[key] ?? null;
}
const RISE = 400, TIP_RISE = 900, SETTLED_MS = 60000;
// How far over a fallen creature is, 0 standing to 1 lying (pure). `t` seconds since it fell: gravity takes it, then a small
// bounce. `leaving` seconds since it began to get up: it gathers itself, pushes halfway, a beat, then the rest.
export function proneTip(t, leaving = null) {
  const fall = 0.36, ease = (x) => 1 - (1 - x) ** 2;
  const down = t < fall ? (Math.max(0, t) / fall) ** 2 : 1 - Math.exp(-7 * (t - fall)) * Math.abs(Math.sin((t - fall) * 15)) * 0.09;
  if (leaving === null) return down;
  if (leaving < 0.18) return down;
  if (leaving < 0.48) return down * (1 - 0.55 * ease((leaving - 0.18) / 0.3));
  if (leaving < 0.62) return down * 0.45;
  return leaving < TIP_RISE / 1000 ? down * 0.45 * (1 - ease((leaving - 0.62) / 0.28)) : 0;
}
const TAU = Math.PI * 2, wave = (t, period) => Math.sin((TAU * t) / period);
// Pose deltas: x/y in token widths, rotation in degrees, sy as a scale factor.
export function bodyPose(kind, t, strength = 1, { period, dir } = {}) {
  const k = strength;
  switch (kind) {
    case 'tremble': return { x: 0.012 * k * wave(t, 0.11), y: 0.006 * k * wave(t, 0.17), r: 0.8 * k * wave(t, 0.13) };
    // Thrown back by a blast (`dir` the unit way, x and y): out half a body in a quarter second, a little rock, back.
    case 'shove': {
      const d = dir ?? { x: 0, y: 1 }, out = t < 0.25 ? 1 - (1 - t / 0.25) ** 3 : t < 1.3 ? 1 - ((t - 0.25) / 1.05) ** 2 * (3 - 2 * ((t - 0.25) / 1.05)) : 0;
      const off = 0.45 * k * out;
      return { x: d.x * off, y: d.y * off, r: 6 * k * out * (d.x >= 0 ? 1 : -1) };
    }
    case 'sway': return { x: 0.02 * k * wave(t, 2.6), r: 4 * k * wave(t, 2.6) };
    case 'wobble': return { y: 0.012 * k * wave(t, 0.7), r: 6 * k * wave(t, 1.4) };
    case 'sag': { const s = 0.5 + 0.5 * wave(t, 3.6); return { y: 0.02 * k * s, sy: 1 - 0.04 * k * s }; }
    case 'struggle': { const burst = wave(t, 1.7) > 0.3 ? 1 : 0.2; return { x: 0.008 * k * burst * wave(t, 0.23), r: 3 * k * burst * wave(t, 0.33) }; }
    case 'search': return { r: 9 * k * wave(t, 3.2) };
    case 'breathe': return { sy: 1 - 0.025 * k * (0.5 + 0.5 * wave(t, 4)) };
    // Knocked down: the token lies on its side, a little lower, still breathing.
    case 'prone': { const f = Math.min(1, t / 0.4), fall = 1 - (1 - f) ** 3; return { r: 80 * fall, y: 0.06 * fall, sy: 1 - 0.02 * (0.5 + 0.5 * wave(t, 4)) }; }
    // Knocked down and tipped over (proneTip, the 'tip' filter): only its breath moves the sprite.
    case 'prone-tip': { const breath = 1 - 0.012 * (0.5 + 0.5 * wave(t, 4.5)); return { sx: breath, sy: breath }; }
    // Knocked down, seen from above (top-down art): turning it would only spin it, so it drops flat where it is,
    // settling smaller with a little bounce, and breathes slowly in place.
    case 'prone-top': {
      const f = Math.min(1, t / 0.45), fall = 1 - (1 - f) ** 3, bounce = f < 1 ? 0.03 * Math.sin(Math.PI * f) : 0;
      const s = 1 - 0.1 * fall + bounce, breath = 1 - 0.015 * (0.5 + 0.5 * wave(t, 4.5));
      return { sx: s * breath, sy: s * breath };
    }
    // Idle life: a ~1% breath; a flier bobs ±3% of its height (yh: in token heights).
    case 'idle-breathe': return { sy: 1 - 0.025 * k * (0.5 + 0.5 * wave(t, period ?? 4)) };
    case 'idle-hover': return { yh: 0.05 * k * wave(t, period ?? 2.4) };
    // Riding the swell: gentler and slower than a flier.
    case 'idle-swim': return { yh: 0.028 * k * wave(t, period ?? 3.4) };
    // Badly hurt and moving: every other step (`period` s each) favours the bad leg, a
    // deeper dip and a tilt toward it; the good step is a shallow bob, leaning back.
    case 'limp': {
      const step = t / (period ?? 0.55), bad = Math.floor(step) % 2 === 1, s = Math.sin(Math.PI * (step - Math.floor(step)));
      return bad ? { y: 0.035 * k * s, r: 5 * k * s } : { y: 0.01 * k * s, r: -1.5 * k * s };
    }
    // Badly hurt and still: a slight lean and squash, breathing a little heavily.
    case 'hunch': return { r: 3 * k, y: 0.01 * k, sy: 1 - 0.03 * k - 0.008 * k * (0.5 + 0.5 * wave(t, period ?? 3.2)) };
    default: return {};
  }
}


// What is done to a creature where it is: it is struck, shaken, pressed, made to flinch. One lying on the floor takes
// these lying down. (Every other motion is the creature doing something — a lunge, a leap, a throw — and it is shown
// on its feet for that, as before.) Reported from a table: a creature toppled prone, then its failed saving throw's
// stagger stood it up for a second and laid it down again.
export const FLOOR_MOTIONS = new Set(['stagger', 'shake', 'recoil', 'brace', 'cower', 'press', 'squash', 'electrocute']);

export class ConditionBody {
  // `follow(token, dx, dy)`: the body moved this far from its place (0, 0 when it is back), for what rides on it.
  // `cutOut(token)`: its art is a top-down or pop-out creature on a clear background (lies flat when prone).
  // `carried()`: tokens something else moves them with (a rocking ship's deck), and `carry(token)` how far, { x, y } px and
  // `r` radians, added over whatever pose it shows here, so the two never fight over its sprite.
  // `staysDown(token)`: the motion playing on it now is one a fallen creature takes lying down (FLOOR_MOTIONS).
  constructor({ tokenFx = () => null, now = () => performance.now(), frame = nextFrame, cancel = cancelFrame, busy = () => false, staysDown = () => false, enabled = () => true, follow = () => {}, cutOut = () => false, carried = () => [], carry = () => null } = {}) {
    Object.assign(this, { tokenFx, now, frame, cancel, busy, staysDown, enabled, follow, cutOut, carried, carry });
    this.riders = new Set();
    this.records = new Map();
    // One pose per token: several conditions (PF2e Dying brings Unconscious) must not
    // each treat the other's offset as the natural pose, or the deltas compound
    // every frame until the sprite collapses to nothing.
    this.poses = new Map();
    this.handle = null;
  }
  add(name, token, kind, { strength = 1, phase = 0, period, dir, settled = false } = {}) {
    if (!kind || !token?.mesh) return;
    this.remove(name, { immediate: true });
    // phase: seconds into the cycle at the start (idle life seeds it by token id). settled: the condition was already
    // on the creature before this screen showed it (back in sight, redrawn), so it is shown lying down, not falling.
    const record = { token, kind, strength, start: this.now() - phase * 1000 - (settled ? SETTLED_MS : 0), period, dir };
    if (kind === 'stone') {
      // Turned to stone: drain the colour, no overlay at all, with animater's own
      // adjustment filter (this screen only, nothing saved). Without the FX engine
      // the sprite is tinted stone grey.
      const api = this.tokenFx?.();
      if (api?.apply) {
        try { record.stone = api.apply(token, { name: `animater-stone-${name}`, library: 'animater', params: [{ filterType: 'adjustment', saturation: 0.08, brightness: 0.95, contrast: 1.1 }] }, { always: true }); }
        catch { record.stone = null; }
      }
      if (!record.stone) {
        record.tint = token.mesh.tint;
        token.mesh.tint = 0xa39e94;
      }
    }
    if (kind === 'prone' && this.enabled()) {
      // Tips over like a cutout laid on the floor; with no shader engine it lies on its side instead.
      const api = this.tokenFx?.();
      try { record.tip = api?.apply?.(token, { name: `animater-tip-${name}`, library: 'animater', params: [{ filterType: 'tip', amount: 0 }] }, { always: true, blend: false }) ?? null; }
      catch { record.tip = null; }
      record.tipFilter = record.tip?.filters?.[0] ?? null;
    }
    this.records.set(name, record);
    if (!this.handle) this.handle = this.frame(() => this.tick());
  }
  // A token lying down stands back up over RISE ms (the end of a preview, or the condition
  // removed) instead of snapping upright; everything else ends at once.
  remove(name, { immediate = false } = {}) {
    const r = this.records.get(name);
    if (!r) return;
    if (!immediate && r.kind === 'prone' && this.enabled()) {
      r.leaving ??= this.now();
      if (!this.handle) this.handle = this.frame(() => this.tick());
      return;
    }
    this.records.delete(name);
    if (![...this.records.values()].some(o => o.token === r.token)) this.restore(r.token);
    if (r.stone) { try { r.stone(); } catch { /* the canvas already went away */ } }
    if (r.tip) { try { r.tip(); } catch { /* the canvas already went away */ } }
    if (r.tint !== undefined && r.token.mesh && !r.token.mesh.destroyed) r.token.mesh.tint = r.tint;
    if (!this.records.size && !this.riders.size && this.handle) { this.cancel(this.handle); this.handle = null; }
    // What is left may move again (stillness lifted off a frightened creature); a tick asks for its own next frame.
    else if (this.records.size && !this.handle && !this.ticking) this.handle = this.frame(() => this.tick());
  }
  // Something began carrying tokens (a ship's deck started rocking): tick if not already.
  wake() { if (!this.handle) this.handle = this.frame(() => this.tick()); }
  clear() { for (const name of [...this.records.keys()]) this.remove(name, { immediate: true }); }
  // Is this token shown lying on the floor now (fallen, not getting up, and nothing that outranks it holding it)?
  fallen(token) {
    if (!this.enabled()) return false;
    const list = [...this.records.values()].filter(r => r.token === token);
    return shownTreatment(list.map(r => r.kind)) === 'prone' && list.some(r => r.kind === 'prone' && r.leaving === undefined);
  }
  // Is a treatment moving this token's sprite right now (stone and stillness hold it still)?
  moves(token) { return shownTreatment([...this.records.values()].filter(r => r.token === token && !IDLE_KINDS.has(r.kind)).map(r => r.kind)) !== null; }
  // Undo only what this treatment set; if the token refreshed in between, its
  // pose is already natural and there is nothing to undo.
  restore(token) {
    const mesh = token?.mesh, a = this.poses.get(token);
    this.poses.delete(token);
    if (!a || !mesh || mesh.destroyed) return;
    this.layFlat(mesh, a, false);
    const center=token.center;
    if(Number.isFinite(center?.x)&&Number.isFinite(center?.y)) {
      mesh.position.x=center.x;mesh.position.y=center.y;
    } else {
      if (mesh.position.x === a.setX) mesh.position.x = a.baseX;
      if (mesh.position.y === a.setY) mesh.position.y = a.baseY;
    }
    if (mesh.rotation === a.setR || (a.prone && a.docR === token.document?.rotation)) mesh.rotation = a.baseR;
    if (mesh.scale.y === a.setSY) mesh.scale.y = a.baseSY;
    if (mesh.scale.x === a.setSX) mesh.scale.x = a.baseSX;
    try { this.follow(token, 0, 0); } catch { /* optional */ }
  }
  // Lying on the floor it draws under anyone standing there; whatever else sets its order since is its new place.
  layFlat(mesh, was, down) {
    if (!down) { if (was?.lowSort !== undefined && mesh.sort === was.lowSort) { mesh.sort = was.baseSort; if (mesh.parent) mesh.parent.sortDirty = true; } return null; }
    if (was?.lowSort !== undefined && mesh.sort === was.lowSort) return { lowSort: was.lowSort, baseSort: was.baseSort };
    const baseSort = Number(mesh.sort) || 0, lowSort = baseSort - 1000;
    mesh.sort = lowSort; if (mesh.parent) mesh.parent.sortDirty = true;
    return { lowSort, baseSort };
  }
  tick() {
    this.handle = null;
    const time = this.now(), on = this.enabled();
    this.ticking = true;
    try { for (const [name, r] of [...this.records]) if (r.leaving !== undefined && time - r.leaving >= (r.tipFilter ? TIP_RISE : RISE)) this.remove(name, { immediate: true }); }
    finally { this.ticking = false; }
    let riding = [];
    try { riding = [...(this.carried() ?? [])].filter((t) => t?.mesh && !t.destroyed); } catch { riding = []; }
    const rides = new Set(riding);
    if (!this.records.size && !rides.size && !this.riders.size) return;
    // Each token shows its highest-priority treatment (see BODY_PRIORITY); stone or
    // stillness anywhere on the token holds it in its natural pose.
    const byToken = new Map();
    for (const r of this.records.values()) byToken.set(r.token, [...(byToken.get(r.token) ?? []), r]);
    const shown = new Map();
    for (const [token, list] of byToken) {
      const kind = shownTreatment(list.map((r) => r.kind));
      if (kind) shown.set(token, list.findLast((r) => r.kind === kind));
    }
    // A fallen creature not shown fallen (still, stone, an animation playing) stands as it was.
    // (But for a motion it takes lying down: struck or shaken on the floor, it stays there.)
    const down = (token) => { try { return this.staysDown(token) === true; } catch { return false; } };
    for (const r of this.records.values()) if (r.tipFilter && (shown.get(r.token) !== r || !on || (this.busy(r.token) && !down(r.token)))) r.tipFilter.current.amount = 0;
    for (const token of new Set([...this.records.values()].map(r => r.token))) if (!shown.has(token) && !rides.has(token)) this.restore(token);
    for (const token of this.riders) if (!rides.has(token) && !shown.has(token)) this.restore(token);
    const posed = new Map(shown);
    for (const token of rides) if (!posed.has(token)) posed.set(token, null);
    for (const [token, r] of posed) {
      const mesh = token?.mesh;
      if (!mesh || mesh.destroyed || token.destroyed) continue;
      // Struck where it lies: it stays as it lies (still falling, it goes on falling) and the motion has its sprite
      // until it ends; the pose kept here is taken up again from there.
      if (on && r?.kind === 'prone' && this.busy(token) && down(token)) {
        if (r.tipFilter) r.tipFilter.current.amount = proneTip((time - r.start) / 1000, r.leaving === undefined ? null : (time - r.leaving) / 1000);
        continue;
      }
      if (!on || this.busy(token)) { this.restore(token); continue; }
      const a = this.poses.get(token);
      // Natural pose: what Foundry last set, minus our own delta if still in place.
      // The drawn token center follows native movement. Never promote another
      // animation's shake/recoil into the resting location of a wounded body.
      const center=token.center,anchored=Number.isFinite(center?.x)&&Number.isFinite(center?.y);
      const baseX = anchored?center.x:a && mesh.position.x === a.setX ? a.baseX : mesh.position.x;
      const baseY = anchored?center.y:a && mesh.position.y === a.setY ? a.baseY : mesh.position.y;
      // A temporary Trip/action animation can also write this mesh. While prone,
      // it must not become the new upright direction and gain a second quarter
      // turn. Native document rotation changes still establish a new baseline.
      const baseR = a && (mesh.rotation === a.setR || (a.prone && a.docR === token.document?.rotation)) ? a.baseR : mesh.rotation;
      const baseSY = a && mesh.scale.y === a.setSY ? a.baseSY : mesh.scale.y;
      const baseSX = a && mesh.scale.x === a.setSX ? a.baseSX : mesh.scale.x;
      let flat = false, pose = { x: 0, y: 0, r: 0, sy: 1, sx: 1 };
      const w = token.w ?? 100;
      if (r) {
        if (r.kind === 'prone') { try { flat = this.cutOut(token) === true; } catch { /* lies on its side */ } }
        if (r.tipFilter) r.tipFilter.current.amount = proneTip((time - r.start) / 1000, r.leaving === undefined ? null : (time - r.leaving) / 1000);
        const full = bodyPose(r.tipFilter ? 'prone-tip' : flat ? 'prone-top' : r.kind, (time - r.start) / 1000, r.strength, { period: r.period, dir: r.dir });
        if (full.yh) full.y = (full.y ?? 0) + (full.yh * (token.h ?? w)) / w;
        // Standing back up: the pose eases away.
        const f = r.leaving === undefined ? 1 : (1 - Math.min(1, (time - r.leaving) / (r.tipFilter ? TIP_RISE : RISE))) ** 2;
        pose = { x: (full.x ?? 0) * f, y: (full.y ?? 0) * f, r: (full.r ?? 0) * f, sy: 1 - (1 - (full.sy ?? 1)) * f, sx: 1 - (1 - (full.sx ?? 1)) * f };
      }
      let c = null;
      if (rides.has(token)) { try { c = this.carry(token); } catch { c = null; } }
      mesh.position.x = baseX + (pose.x ?? 0) * w + (Number(c?.x) || 0);
      mesh.position.y = baseY + (pose.y ?? 0) * w + (Number(c?.y) || 0);
      mesh.rotation = baseR + ((pose.r ?? 0) * Math.PI) / 180 + (Number(c?.r) || 0);
      mesh.scale.y = baseSY * (pose.sy ?? 1);
      mesh.scale.x = baseSX * pose.sx;
      try { this.follow(token, mesh.position.x - baseX, mesh.position.y - baseY); } catch { /* optional */ }
      const order = this.layFlat(mesh, a, !!r?.tipFilter && r.leaving === undefined);
      this.poses.set(token, { baseX, baseY, baseR, baseSY, prone:!!r&&r.kind==='prone'&&!flat&&!r.tipFilter,docR:token.document?.rotation,setX: mesh.position.x, setY: mesh.position.y, setR: mesh.rotation, setSY: mesh.scale.y,
        baseSX, setSX: mesh.scale.x, ...(order ?? {}) });
    }
    this.riders = rides;
    // Stone and stillness hold the natural pose: with nothing posed, carried or getting up, no frame is needed until
    // add, remove or wake asks for one.
    if (posed.size || [...this.records.values()].some((r) => r.leaving !== undefined)) this.handle = this.frame(() => this.tick());
  }
}
