// Floating text: where each text stands and how it moves. Times are milliseconds, places are scene pixels; every
// distance is written for a 100 pixel square and scaled by the scene's grid. No canvas here.
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const easeOut = (x) => 1 - (1 - x) ** 3;
const BETWEEN_HITS = 220, BETWEEN_LINES = 200, SWAP = 0.6, SETTLE = 90;
export const LIST_LONGEST = 5;

// Which way the blow throws the number: away from the attacker. Null when there is no attacker, or when this viewer
// cannot see them, so the number gives nothing away.
export function blowDirection(source, target, sourceVisible) {
  if (!source || !target || !sourceVisible) return null;
  const dx = target.x - source.x, dy = target.y - source.y, length = Math.hypot(dx, dy);
  return length ? [dx / length, dy / length] : null;
}

const ends = (item) => item.born + item.time;
const firstFree = (items) => { const used = new Set(items.map((i) => i.slot)); let slot = 0; while (used.has(slot)) slot++; return slot; };

export function createPlacer() {
  let items = [], settled = null;
  const live = (now) => (items = items.filter((i) => ends(i) > now));
  const of = (tokenId, list) => items.filter((i) => i.view.tokenId === tokenId && i.view.list === list);
  return {
    live, drop(tokenId) { items = items.filter((i) => i.view.tokenId !== tokenId); }, clear() { items = []; },
    remove(item) { items = items.filter((i) => i !== item); },
    // Lines keep their order, and close up when one is done. On the creature they are centred on it together.
    settle(now) {
      const step = settled == null ? 0 : 1 - Math.exp(-Math.max(0, now - settled) / SETTLE); settled = now;
      const lists = new Map(); for (const i of items) if (i.view.list) lists.set(i.view.tokenId, [...(lists.get(i.view.tokenId) ?? []), i]);
      for (const lines of lists.values()) lines.sort((a, b) => a.slot - b.slot).forEach((i, n) => { const row = i.on ? n - (lines.length - 1) / 2 : n; i.row = i.row == null ? row : i.row + (row - i.row) * step; });
    },
    // place: where the GM wants conditions listed: "under", "above" or "on" the creature.
    add(view, now, { dir = null, place = "under" } = {}) {
      live(now);
      const item = { view, dir, seed: Math.random() * 50, side: 1, dodge: false }, seconds = view.style.seconds * 1000;
      const lines = of(view.tokenId, true), hits = of(view.tokenId, false);
      if (view.list) {
        const same = lines.find((i) => i.view.styleId === view.styleId && i.view.text === view.text);
        const gone = same ?? (lines.length >= LIST_LONGEST ? lines[0] : null);
        if (gone) { items = items.filter((i) => i !== gone); lines.splice(lines.indexOf(gone), 1); }
        const last = Math.max(now, ...lines.map((i) => i.born + BETWEEN_LINES));
        Object.assign(item, {
          move: view.style.move, slot: gone ? gone.slot : Math.max(-1, ...lines.map((i) => i.slot)) + 1, row: gone?.row, on: (lines[0] ?? gone)?.on ?? place === "on", big: 0.74, gap: 0.74, time: seconds * (view.event === "gain" ? 1.15 : 1),
          // The list keeps clear of where damage is flying.
          side: (lines[0] ?? gone)?.side ?? (place === "above" ? (hits.some((i) => (i.move === "knock" ? i.dir[1] < -0.05 : i.move === "rise" || i.move === "drop")) ? 1 : -1) : hits.some((i) => i.move === "knock" && i.dir[1] > 0.05) ? -1 : 1),
          // A line that never got its turn hands it on, so many at once do not queue for seconds.
          born: gone && gone.born > now ? gone.born : last,
        });
      } else {
        const crit = Boolean(view.caption), quiet = view.styleId === "miss" || view.styleId === "tier";
        let move = view.style.move === "list" ? "knock" : view.style.move;
        if (move === "knock" && !dir) move = "rise";
        const big = quiet ? 0.72 : [0.72, 1, 1.32][view.power] * (crit ? 1.22 : 1) * (/\d/.test(view.text) ? 1 : 0.72);
        Object.assign(item, {
          move, big, crit, slot: firstFree(hits), time: seconds * (crit ? 1.25 : 1), born: Math.max(now, ...hits.map((i) => i.born + BETWEEN_HITS)),
          gap: Math.max(big, ...hits.map((i) => i.big + (i.crit ? 0.45 : 0))) + (crit ? 0.45 : 0),
        });
        const side = lines[0]?.side, on = lines[0]?.on;
        if (side && !on && move === "knock" && dir[1] * side > 0.05) item.dir = [dir[0], -dir[1]];
        else if ((side < 0 || on) && move !== "knock") item.dodge = true;
      }
      items.push(item);
      return item;
    },
  };
}

// One text at one moment, or null once it is over. scale turns letter pixels (float-letters.mjs) into scene pixels.
export function poseOf(item, now, { x, y, radius, grid, clear = 0, calm = false }) {
  const { view, move, side } = item;
  if (now >= ends(item)) return null;
  const t = Math.max(0, now - item.born) / 1000, life = Math.max(0, now - item.born) / item.time, unit = grid / 100, r = radius / unit, size = view.style.size / 100;
  const across = item.slot ? (item.slot % 2 ? 1 : -1) * Math.ceil(item.slot / 2) * 92 * item.gap * size : 0;
  let px = 0, py = 0, rotation = 0, pop = 1;
  if (move === "knock") {
    const [dx, dy] = item.dir, e = easeOut(clamp(t / 0.55)), far = r + 24 + item.big * 14;
    px = dx * far * e - dy * across * e; py = dy * far * e + dx * across * e - Math.sin(clamp(t / 0.55) * Math.PI) * 20 + dy * 8 * life;
    rotation = dx * 0.2 * (1 - e);
  } else if (move === "list") {
    // Lines clear the creature's own edge: the mock's 76 pixels are a one square creature's.
    const row = item.row ?? (item.on ? 0 : item.slot);
    py = (item.on ? row * 49 * size : side * (r + 26 + clear + row * 49 * size)) + (view.event === "end" ? side * 14 * life * life : 0);
    if (view.styleId === "prone" && view.event !== "end") { const b = clamp(t / 0.3); rotation = 0.1 * b * b + Math.sin(clamp((t - 0.3) / 0.35) * Math.PI * 2) * 0.02; }
  } else if (move === "rise") {
    px = across + (item.dodge ? r + 44 : 0); py = -(r * 0.35 + (r * 0.55 + 46) * easeOut(life));
  } else if (move === "drop") {
    const b = clamp(t / 0.42); px = across;
    py = -(r + 12) - (1 - (b < 0.55 ? (b / 0.55) ** 2 : 1 - Math.sin(((b - 0.55) / 0.45) * Math.PI) * 0.14)) * 95;
  } else if (move === "drift") {
    const s = (item.dir?.[0] ?? 1) >= 0 ? 1 : -1; px = s * (r * 0.7 + 48 * easeOut(life)); py = -r * 0.5 + across - 8 * life; rotation = s * 0.06;
  } else { px = across; py = -r * 0.05; }

  if (view.list) { const s = clamp(t / 0.2); pop = view.event === "gain" ? 1 + (1 - s) * (1 - s) * 0.75 : view.event === "end" ? 1 : 0.92 + 0.08 * easeOut(s); }
  else if (view.power === 2 || item.crit) {
    const s = clamp(t / 0.15), shake = calm || t <= 0.15 ? 0 : clamp(1 - (t - 0.15) / 0.22);
    pop = 1 + (1 - s * s) * 1.15; px += Math.sin(t * 95) * 5 * shake; py += Math.cos(t * 83) * 4 * shake;
  } else if (move !== "drop") { const s = clamp(t / 0.24); pop = 0.45 + 0.55 * (1 + 2.2 * (s - 1) ** 3 + 1.2 * (s - 1) ** 2); }

  const from = view.event === "end" ? 0.5 : 0.68;
  return {
    x: x + px * unit, y: y + py * unit, rotation, pop, scale: 0.5 * item.big * size * pop * unit, alpha: now < item.born ? 0 : clamp(t / 0.07), t, life,
    end: clamp((life - from) / (1 - from)), oldValueEnd: clamp((t - SWAP) / 0.35), newValue: clamp((t - SWAP - 0.12) / 0.2),
  };
}

// The strings one text is made of at one moment, back to front, each with its own look and place. `width` gives a
// string's ink width in letter pixels. Always the same strings in the same order for one item, so whoever draws
// them can keep its meshes.
const CAPTION = "#f7ebd1", ENDED = "#e6ded1";
export function layoutOf(item, pose, width, unit) {
  const { view } = item, { x, y, scale, rotation, alpha, t } = pose, size = view.style.size / 100;
  const base = { look: view.look, color: view.style.color, x, y, scale, rotation, alpha, end: pose.end, grow: 0, hollow: 0, effect: view.style.effect / 100, seed: item.seed };
  if (!view.list) {
    const word = { ...base, text: view.text };
    if (!item.crit) return [word];
    const still = scale / pose.pop, caption = 0.235 * item.big * size * unit;
    return [
      { ...base, text: view.text, look: "brush", y: y + 3 * unit, scale: still * 1.02, rotation: rotation - 0.07, alpha: t > 0.1 ? alpha : 0, grow: easeOut(clamp((t - 0.1) / 0.3)) },
      word,
      { ...base, text: view.caption, look: "miss", color: CAPTION, y: y + 44 * item.big * size * unit, scale: caption, rotation: rotation - 0.07, alpha: clamp((t - 0.2) / 0.15) },
    ];
  }
  const ended = view.event === "end", changed = view.from != null && view.to != null, side = [];
  if (ended) side.push({ text: "ended", look: "miss", color: ENDED, scale: scale * 0.68, down: 3 });
  else if (changed) {
    const up = view.to > view.from, land = 1 - pose.newValue;
    side.push({ text: String(view.from), end: pose.oldValueEnd, alpha: alpha * (1 - clamp((t - SWAP - 0.15) / 0.2)), down: (up ? 16 : -16) * pose.oldValueEnd });
    side.push({ text: String(view.to), scale: scale * (1 + land * land * (up ? 1.5 : 0.5)), alpha: pose.newValue, seed: item.seed + 9 });
  } else if (view.to != null) side.push({ text: String(view.to) });
  const name = width(view.text) * scale, beside = Math.max(0, ...side.map((s) => width(s.text) * (ended ? s.scale : scale))), total = name + (beside ? 9 * size * unit + beside : 0);
  const cos = Math.cos(rotation), sin = Math.sin(rotation), at = (dx, dy) => ({ x: x + dx * cos - dy * sin, y: y + dx * sin + dy * cos });
  return [
    { ...base, text: view.text, ...at((name - total) / 2, 0), hollow: ended ? 0.85 * clamp(t / 0.35) : 0, effect: base.effect * (ended ? 0.45 : 1) },
    ...side.map(({ down = 0, ...s }) => ({ ...base, ...s, ...at((total - beside) / 2, down * unit) })),
  ];
}
