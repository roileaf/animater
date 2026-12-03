// Cutscene model: what a cutscene is, and what it looks like at any moment.
//
// A cutscene is only data: a camera path, token paths, and things that start at a time (effects, lines, titles,
// sounds, beats). Recording writes into it, the window edits it, presenting reads it. All three need the same answer
// to "where is the camera at 3.2 seconds?", so that answer lives here once, with no Foundry, PIXI or DOM in sight.
//
// Keys are sorted on every call. A cutscene has a handful of them and the editor may append out of order, so sorting
// is cheaper than keeping the lists in order everywhere else.

const ID_CHARS = 'abcdefghijklmnopqrstuvwxyz0123456789';

export function newCutscene(name) {
  let id = '';
  for (let i = 0; i < 16; i++) id += ID_CHARS[Math.floor(Math.random() * ID_CHARS.length)];
  return { id, name, length: 16, keepEnd: false, camera: [], beats: [], tokens: {}, effects: [], lines: [], titles: [], sounds: [] };
}

const byTime = (list) => [...list].sort((a, b) => a.t - b.t);
// Hand-placed keys glide in and out; keys from one recorded take are already a real path, so they stay linear.
const smooth = (u) => u * u * (3 - 2 * u);
const sameTake = (a, b) => a.take != null && a.take === b.take;
const span = (a, b) => (b.t - a.t) || 1;

export function cameraAt(cs, t) {
  const k = byTime(cs.camera || []);
  if (!k.length) return null;
  const pose = (key) => ({ x: key.x, y: key.y, scale: key.scale });
  if (t <= k[0].t) return pose(k[0]);
  for (let i = 0; i < k.length - 1; i++) {
    const a = k[i];
    const b = k[i + 1];
    if (t > b.t) continue;
    let u = (t - a.t) / span(a, b);
    if (!sameTake(a, b)) u = smooth(u);
    return { x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u, scale: a.scale + (b.scale - a.scale) * u };
  }
  return pose(k[k.length - 1]);
}

export function tokenAt(cs, tokenId, t) {
  const list = cs.tokens?.[tokenId];
  if (!list?.length) return null;
  const k = byTime(list);
  const rest = (key) => ({ x: key.x, y: key.y, alpha: key.hidden ? 0 : 1 });
  if (t <= k[0].t) return rest(k[0]);
  for (let i = 0; i < k.length - 1; i++) {
    const a = k[i];
    const b = k[i + 1];
    if (t > b.t) continue;
    const u = (t - a.t) / span(a, b);
    // A token coming out of hiding fades in quickly rather than creeping up over the whole stretch.
    const alpha = a.hidden ? (b.hidden ? 0 : Math.min(1, u * 4)) : 1;
    return { x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u, alpha };
  }
  return rest(k[k.length - 1]);
}

const inWindow = (item, t) => t >= item.t && t < item.t + item.d;
export const lineAt = (cs, t) => (cs.lines || []).find((l) => inWindow(l, t)) ?? null;
export const titleAt = (cs, t) => (cs.titles || []).find((l) => inWindow(l, t)) ?? null;

// Playback calls these once per frame with last frame's time and this frame's, so each thing fires exactly once.
export const startsBetween = (list, t0, t1) => (list || []).filter((i) => i.t > t0 && i.t <= t1);
export const beatBetween = (cs, t0, t1) => byTime(cs.beats || []).find((b) => b.t > t0 && b.t <= t1) ?? null;

export function appearsBetween(cs, t0, t1) {
  const out = [];
  for (const [id, list] of Object.entries(cs.tokens || {})) {
    const k = byTime(list);
    for (let i = 1; i < k.length; i++) {
      if (k[i - 1].hidden && !k[i].hidden && k[i].t > t0 && k[i].t <= t1) { out.push(id); break; }
    }
  }
  return out;
}

// Every screen derives the time from the same server clock, so they agree without sending ticks around.
export const clockAt = (state, serverNow) => (state.held ? state.from : state.from + (serverNow - state.startedAt) / 1000);
