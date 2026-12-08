// The cutscene stage: what the map shows at time t. The pure half (stageAt) turns a cutscene and a time into camera,
// token positions and the words, pictures and videos on the map. The Foundry half (createStage) pans the canvas, holds
// the tokens where the cutscene puts them, keeps one PIXI object per clip in a container on the canvas, and fires the
// effects and sounds that start. PIXI, canvas, foundry and game are only touched inside functions, so this file imports
// under plain node.
import { cameraAt, tokenAt, clipsAt, startsBetween, fadeAlpha, textLook, textPx, clipPlace, brokenAt, worldAt, finDirection, finPoseAt, finEffects } from "../engines/cutscene/cutscene-model.mjs";
import { combineMotionPoses } from "../engines/motion/motion.mjs";
import { createFragmentRenderer } from "../engines/fragments/fragment-render.mjs";

const DEFAULT_SCREEN_W = 1920;
const GM_HIDDEN_ALPHA = 0.3;
const VIDEO_EXT = /\.(webm|mp4|m4v|ogv)(\?.*)?$/i;
const isVideoFile = (file) => VIDEO_EXT.test(String(file ?? ""));

// ---- Pure: what the screen shows at time t ----

// `opts.tokens`: a Set of the token ids on the scene now. A token with no keys is left out, so the real one stays as it
// is; one no longer on the scene is left out too, and so are clips placed on it. `opts.gm`: in the director's view a
// hidden token still shows, faintly. `opts.screenWidth`: the screen's width in pixels, for the size of words.
// Animater recipe clips and sounds are fired, not painted, so they are not objects.
// opts.placing (the GM editing, not playing): words and pictures inside their time show at least PLACING_ALPHA and
// typed words in full, so one dropped at the playhead (where it starts faded out) can be seen and grabbed.
export const PLACING_ALPHA = 0.5;
export function stageAt(cs, t, opts = {}) {
  const live = opts?.tokens;
  const gm = !!opts?.gm;
  const placing = !!opts?.placing;
  const camera = cameraAt(cs, t);
  const tokens = {};
  for (const id of Object.keys(cs?.tokens || {})) {
    if (live && !live.has(id)) continue;
    const at = tokenAt(cs, id, t);
    if (!at) continue;
    // The GM's floor applies to every token on purpose: director view shows hidden ones faintly (visible ones are 1).
    tokens[id] = { x: at.x, y: at.y, alpha: gm ? Math.max(GM_HIDDEN_ALPHA, at.alpha) : at.alpha };
  }
  // A broken token is gone, even in the director's view (its pieces are what shows). One with no keys stays where it
  // stands (`stay`), only unseen.
  for (const id of brokenAt(cs, t)) {
    if (live && !live.has(id)) continue;
    tokens[id] = tokens[id] ? { ...tokens[id], alpha: 0 } : { stay: true, alpha: 0 };
  }
  // A finisher poses its token from its start on (in squares: the painter turns them into px) and holds it after. One
  // with no keys plays it where it stands (`stay`), seen as the real one is. `opts.spot(id)`: a token's box on the map
  // {x, y, w, h, hidden} (default: the canvas), for its size and for one with no keys.
  const spot = opts?.spot ?? canvasSpot;
  for (const clip of cs?.clips ?? []) {
    if (clip.type !== 'fin' || !(clip.t <= t) || (live && !live.has(clip.on))) continue;
    const dir = finDirection(clip, centreOf(cs, clip.on, clip.t, spot), clip.from ? centreOf(cs, clip.from, clip.t, spot) : null);
    const pose = finPoseAt(clip, t, dir);
    if (!pose) continue;
    const cur = tokens[clip.on] ?? { stay: true, alpha: spot(clip.on)?.hidden ? (gm ? GM_HIDDEN_ALPHA : 0) : 1 };
    tokens[clip.on] = { ...cur, pose: cur.pose ? combineMotionPoses([cur.pose, pose]) : pose };
  }
  const camWidth = (opts?.screenWidth ?? DEFAULT_SCREEN_W) / (camera?.scale ?? opts?.fallbackScale ?? 1);
  const objects = [];
  for (const clip of clipsAt(cs, t)) {
    if (clip.on && live && !live.has(clip.on)) continue;
    const obj = objectOf(clip, t, camWidth, tokens, cs);
    if (!obj) continue;
    if (placing && (clip.type === 'text' || clip.type === 'img')) {
      obj.alpha = Math.max(PLACING_ALPHA, obj.alpha);
      if (clip.type === 'text') { obj.text = String(clip.text ?? ''); obj.scale = 1; }
    }
    objects.push(obj);
  }
  return { camera, tokens, objects, world: worldAt(cs, t) };
}

// A token's box on the canvas now {x, y, w, h, hidden} (its document's spot), or null.
function canvasSpot(id) {
  const token = globalThis.canvas?.tokens?.get?.(id);
  if (!token) return null;
  const doc = token.document;
  return { x: doc?.x ?? token.x ?? 0, y: doc?.y ?? token.y ?? 0, w: token.w ?? 0, h: token.h ?? 0, hidden: !!doc?.hidden };
}
// A token's centre at time t (map px): where the cutscene has it, else where it stands; null when neither knows.
function centreOf(cs, id, t, spot) {
  const q = tokenAt(cs, id, t), s = spot?.(id);
  const x = q ? q.x : s?.x, y = q ? q.y : s?.y;
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  return { x: x + (s?.w ?? 0) / 2, y: y + (s?.h ?? 0) / 2 };
}

function objectOf(clip, t, camWidth, tokens, cs) {
  if (clip.type === 'frag') {
    // The pieces fly from where the token stood when it broke (null: its own spot, it has no keys).
    const from = tokenAt(cs, clip.on, clip.t);
    // The token the pieces fly into, where it is as they arrive; the one whose blow the cut runs along, as it breaks
    // (x, y null: no keys of its own, found on the map).
    const place = (id, at) => { if (!id) return null; const q = tokenAt(cs, id, at); return { id, x: q ? q.x : null, y: q ? q.y : null }; };
    const toward = clip.frag?.behavior === 'absorb' ? place(clip.frag.toward, clip.t + clip.d) : null, cutFrom = place(clip.frag?.cutFrom, clip.t);
    return { id: clip.id, type: 'frag', on: clip.on, alpha: 1, p: Math.min(1, Math.max(0, (t - clip.t) / clip.d)), d: clip.d, frag: clip.frag, from: from ? { x: from.x, y: from.y } : null,
      ...(toward ? { toward } : {}), ...(cutFrom ? { cutFrom } : {}) };
  }
  if (clip.type === 'text') {
    const look = textLook(clip, t);
    const at = clipPlace(clip, t);
    return { id: clip.id, type: 'text', x: at.x, y: at.y, alpha: look.alpha, text: look.text, font: clip.font, size: textPx(clip, camWidth), color: clip.color, scale: look.scale, who: clip.who };
  }
  const alpha = fadeAlpha(clip, t);
  const mediaTime = t - clip.t;
  if (clip.type === 'img') {
    if (!clip.file) return null;
    const at = clipPlace(clip, t);
    const base = { id: clip.id, x: at.x, y: at.y, alpha, file: clip.file, scale: clip.scale };
    return isVideoFile(clip.file) ? { ...base, type: 'video', loop: true, mediaTime } : { ...base, type: 'img' };
  }
  if (clip.type === 'fx' && clip.source !== 'animater' && clip.file) {
    const own = clip.on && tokens[clip.on] && !tokens[clip.on].stay ? tokens[clip.on] : null;
    const out = { id: clip.id, type: 'video', x: own ? own.x : clip.x, y: own ? own.y : clip.y, alpha, file: clip.file, scale: clip.scale, loop: !!clip.loop, mediaTime };
    if (clip.on) { out.on = clip.on; out.live = !own; }
    return out;
  }
  return null;
}

// Where a video should be: looping wraps, once clamps at the last frame.
export function mediaTarget(mediaTime, duration, loop) {
  const t = Math.max(0, mediaTime);
  if (!(duration > 0) || !Number.isFinite(duration)) return t;
  return loop ? t % duration : Math.min(t, Math.max(0, duration - 0.001));
}

// The top-most box holding the point. `boxes` run bottom to top, each {id, x, y, width, height}.
export function pickTopmost(boxes, p) {
  for (let i = boxes.length - 1; i >= 0; i--) {
    const b = boxes[i];
    if (p.x >= b.x && p.y >= b.y && p.x <= b.x + b.width && p.y <= b.y + b.height) return b.id;
  }
  return null;
}

// ---- Token pictures held by the cutscene ----
// main.mjs's ConditionBody asks cutsceneHolds() and steps aside for these, or its breathing would write the picture
// back to the token's real spot every frame.
const held = new Map();
let hold = null;
export const cutsceneHolds = (token) => held.has(token?.id) && held.get(token.id).token === token;

function applyHold() {
  for (const [id, h] of held) {
    const token = h.token;
    if (!token || token.destroyed || !token.mesh || token.mesh.destroyed) { held.delete(id); continue; }
    // A finisher's pose (squares) moves, turns, squashes and fades the picture, with its nameplate and bars.
    const pose = h.at.pose, grid = globalThis.canvas?.dimensions?.size ?? 100;
    const ox = pose ? pose.x * grid : 0, oy = pose ? pose.y * grid : 0;
    const alpha = h.at.alpha * (pose?.alpha ?? 1);
    // `stay`: a token with no keys keeps the spot it was grabbed at.
    const x = h.at.stay ? h.x : h.at.x, y = h.at.stay ? h.y : h.at.y;
    token.position.set(x + ox, y + oy);
    if (h.at.stay) token.mesh.position.set(h.meshX + ox, h.meshY + oy); else token.mesh.position.set(x + token.w / 2 + ox, y + token.h / 2 + oy);
    if (pose) {
      token.mesh.rotation = h.rotation + pose.rotation;
      token.mesh.scale.set(h.sx * pose.scale * (pose.scaleX ?? 1), h.sy * pose.scale * (pose.scaleY ?? 1));
      h.posed = true;
    } else if (h.posed) { token.mesh.rotation = h.rotation; token.mesh.scale.set(h.sx, h.sy); h.posed = false; }
    // The cutscene's alpha is absolute (times the token's own configured opacity), not times the look the token had when
    // it was grabbed: a token grabbed while hidden must still fade in fully.
    const own = Number.isFinite(token.document?.alpha) ? token.document.alpha : 1;
    token.mesh.alpha = own * alpha;
    // The picture is only the mesh: the nameplate, border, bars and effect icons live on the token itself.
    token.alpha = alpha;
    token.renderable = h.renderable && alpha > 0;
  }
}

function holdTokens(tokens) {
  const canvas = globalThis.canvas;
  for (const id of [...held.keys()]) if (!(id in tokens)) releaseToken(id);
  for (const [id, at] of Object.entries(tokens)) {
    const token = canvas?.tokens?.get?.(id);
    if (!token?.mesh) continue;
    let h = held.get(id);
    if (!h || h.token !== token) {
      h = { token, x: token.position.x, y: token.position.y, meshX: token.mesh.position.x, meshY: token.mesh.position.y, alpha: token.mesh.alpha, tokenAlpha: token.alpha, renderable: token.renderable, rotation: token.mesh.rotation ?? 0, sx: token.mesh.scale?.x ?? 1, sy: token.mesh.scale?.y ?? 1, docX: token.document?.x, docY: token.document?.y, hidden: !!token.document?.hidden, at };
      held.set(id, h);
    }
    h.at = at;
  }
  // Foundry and Animater's own body both write the picture back each frame; this runs after them and before the draw.
  if (held.size && !hold && canvas?.app?.ticker) {
    hold = applyHold;
    canvas.app.ticker.add(hold, null, globalThis.PIXI?.UPDATE_PRIORITY?.NORMAL ?? 0);
  }
  applyHold();
}

function releaseToken(id) {
  const h = held.get(id);
  held.delete(id);
  const token = h?.token;
  if (!token || token.destroyed) return;
  try {
    // Back where it stood, unless its document moved meanwhile (the cutscene's end written to it): then where the
    // document now is, or the old spot would show for a frame or two before Foundry's own refresh.
    const doc = token.document;
    const moved = doc && Number.isFinite(doc.x) && Number.isFinite(doc.y) && (doc.x !== h.docX || doc.y !== h.docY);
    const x = moved ? doc.x : h.x, y = moved ? doc.y : h.y;
    token.position.set(x, y);
    if (token.mesh && !token.mesh.destroyed) {
      if (moved) token.mesh.position.set(x + token.w / 2, y + token.h / 2); else token.mesh.position.set(h.meshX, h.meshY);
    }
    // The alphas saved at the grab were the hidden look if the cutscene revealed the token meanwhile: then Foundry's own
    // target alpha for it now, or it would blink out for a frame before the refresh.
    const revealed = h.hidden && !token.document?.hidden;
    token.alpha = revealed ? (token._getTargetAlpha?.() ?? 1) : h.tokenAlpha;
    if (token.mesh && !token.mesh.destroyed) token.mesh.alpha = revealed ? token.alpha * (token.document?.alpha ?? 1) : h.alpha;
    token.renderable = h.renderable;
    if (h.posed && token.mesh && !token.mesh.destroyed) { token.mesh.rotation = h.rotation; token.mesh.scale.set(h.sx, h.sy); }
    token.renderFlags?.set?.({ refreshPosition: true, refreshMesh: true, refreshState: true, refreshVisibility: true });
  } catch { /* the token went away meanwhile */ }
}

// ---- Loading ----
const LOAD_TIMEOUT_MS = 15000;

async function loadImage(file) {
  const load = globalThis.foundry?.canvas?.loadTexture ?? globalThis.loadTexture;
  if (!load) throw new Error('no texture loader');
  const texture = await load(file);
  if (!texture) throw new Error('image did not load');
  return texture;
}

// A video of its own per clip (not Foundry's shared cache), so two clips of one file can sit at different moments.
function loadVideo(file, loop) {
  return new Promise((resolve, reject) => {
    const doc = globalThis.document;
    if (!doc?.createElement || !globalThis.PIXI?.Texture) { reject(new Error('no video support')); return; }
    const video = doc.createElement('video');
    video.muted = true;
    video.loop = !!loop;
    video.playsInline = true;
    video.crossOrigin = 'anonymous';
    video.preload = 'auto';
    const drop = () => { try { video.pause(); video.removeAttribute('src'); video.load(); } catch { /* gone */ } };
    const timer = setTimeout(() => { drop(); reject(new Error('video timed out')); }, LOAD_TIMEOUT_MS);
    video.addEventListener('loadeddata', () => {
      clearTimeout(timer);
      try {
        const texture = globalThis.PIXI.Texture.from(video, { resourceOptions: { autoPlay: false } });
        resolve({ texture, video });
      } catch (error) { drop(); reject(error); }
    }, { once: true });
    video.addEventListener('error', () => { clearTimeout(timer); drop(); reject(new Error('video did not load')); }, { once: true });
    video.src = file;
  });
}

// ---- Words ----
const FONT_STYLES = {
  title: (px, color) => ({ fontFamily: 'Georgia, "Times New Roman", serif', fontWeight: 'bold', fill: color, letterSpacing: px * 0.06, dropShadow: true, dropShadowColor: '#000000', dropShadowAlpha: 0.85, dropShadowBlur: Math.max(2, px * 0.12), dropShadowDistance: px * 0.06, dropShadowAngle: Math.PI / 2 }),
  speech: (px, color) => ({ fontFamily: '"Segoe UI", Arial, sans-serif', fill: color, wordWrap: true, wordWrapWidth: px * 16, align: 'left' }),
  hand: (px, color) => ({ fontFamily: '"Segoe Script", "Bradley Hand", "Comic Sans MS", cursive', fontStyle: 'italic', fill: color, stroke: '#000000', strokeThickness: Math.max(1, px * 0.06), wordWrap: true, wordWrapWidth: px * 20 }),
  rune: (px, color) => ({ fontFamily: 'Papyrus, Copperplate, "Palatino Linotype", fantasy', fill: color, letterSpacing: px * 0.14, stroke: '#1a0f2e', strokeThickness: Math.max(1, px * 0.08), dropShadow: true, dropShadowColor: color, dropShadowAlpha: 0.6, dropShadowBlur: Math.max(3, px * 0.25), dropShadowDistance: 0 }),
};

function paintText(entry, obj) {
  const PIXI = globalThis.PIXI;
  // Rounded to 2 px, so a camera zoom does not re-rasterise the text every frame.
  const size = Math.max(2, Math.round(obj.size / 2) * 2);
  const key = `${obj.font}|${size}|${obj.color}`;
  if (!entry.text) {
    entry.text = new PIXI.Text('', new PIXI.TextStyle({ fill: '#ffffff' }));
    entry.text.anchor.set(0.5);
    entry.text.resolution = 2;
    entry.bg = new PIXI.Graphics();
    entry.container.addChild(entry.bg);
    entry.container.addChild(entry.text);
  }
  if (entry.styleKey !== key) {
    entry.styleKey = key;
    const make = FONT_STYLES[obj.font] ?? FONT_STYLES.title;
    entry.text.style = new PIXI.TextStyle({ ...make(size, obj.color), fontSize: size });
    entry.boxed = null;
  }
  const who = obj.font === 'speech' ? speakerLabel(obj.who, (id) => globalThis.canvas?.scene?.tokens?.get?.(id)?.name) : '';
  const shown = who ? `${who}: ${obj.text}` : obj.text;
  if (entry.text.text !== shown) { entry.text.text = shown; entry.boxed = null; }
  // Speech sits in a dark rounded box sized to the words.
  if (obj.font === 'speech' && entry.boxed !== shown + key) {
    entry.boxed = shown + key;
    const w = (entry.text.width ?? 0), h = (entry.text.height ?? 0), pad = size * 0.45;
    entry.bg.clear().beginFill(0x10101a, 0.78).drawRoundedRect(-w / 2 - pad, -h / 2 - pad * 0.7, w + pad * 2, h + pad * 1.4, size * 0.5).endFill();
  } else if (obj.font !== 'speech' && entry.boxed !== 'none') {
    entry.boxed = 'none';
    entry.bg.clear();
  }
}

// The speaker is stored as a token id: it shows as that token's name. A token no longer on the scene shows no
// speaker; anything that is not an id (typed by hand) shows as it is.
const FOUNDRY_ID = /^[A-Za-z0-9]{16}$/;
export function speakerLabel(who, nameOf) {
  const id = typeof who === 'string' ? who.trim() : '';
  if (!id) return '';
  const name = typeof nameOf === 'function' ? nameOf(id) : null;
  if (typeof name === 'string' && name.trim()) return name.trim();
  return FOUNDRY_ID.test(id) ? '' : id;
}

// ---- The Foundry part ----
export function createStage(deps = {}) {
  const missing = new Set();
  const entries = new Map();   // clip id -> { id, kind, file, container, ... }
  let layer = null;
  let sounds = [];             // { playing, timers }
  let released = false;
  let lastPan = null;          // the camera last panned to: an unchanged one is not panned again
  const warm = new Map();      // file -> Promise<{texture, video}>: a video preload() started, taken by the first clip

  const canvas = () => globalThis.canvas;

  function ensureLayer() {
    const cv = canvas();
    const PIXI = globalThis.PIXI;
    if (!cv?.interface || !PIXI?.Container) return null;
    if (layer && !layer.destroyed && layer.parent === cv.interface) return layer;
    // A new layer means the canvas was redrawn: the old one took its containers with it, so drop their entries.
    for (const entry of [...entries.values()]) disposeEntry(entry);
    missing.clear();
    // A redrawn canvas has its own view again: the next camera pans even if it is the one panned to before.
    if (layer) lastPan = null;
    layer = new PIXI.Container();
    layer.sortableChildren = true;
    layer.zIndex = 400;
    layer.eventMode = 'none';
    cv.interface.addChild(layer);
    return layer;
  }

  function disposeEntry(entry) {
    entries.delete(entry.id);
    try { entry.pieces?.destroy(); } catch { /* already gone */ }
    entry.pieces = null;
    try {
      if (entry.video) { entry.video.pause(); entry.video.removeAttribute('src'); entry.video.load(); }
      entry.ownTexture?.destroy?.(true);
    } catch { /* already gone */ }
    try { if (!entry.container.destroyed) entry.container.destroy({ children: true }); } catch { /* already gone */ }
  }

  // A video preload() warmed is taken once, by the first clip that shows that file; later clips load their own.
  function takeWarm(file, loop) {
    const ready = warm.get(file);
    if (!ready) return loadVideo(file, loop);
    warm.delete(file);
    return ready.then((got) => { if (got?.video) got.video.loop = !!loop; return got; }, () => loadVideo(file, loop));
  }

  function startLoad(entry, obj) {
    const run = obj.type === 'video' ? takeWarm(obj.file, obj.loop) : loadImage(obj.file).then((texture) => ({ texture }));
    run.then(({ texture, video }) => {
      if (released || entries.get(entry.id) !== entry) {
        try { if (video) { video.pause(); video.removeAttribute('src'); video.load(); texture?.destroy?.(true); } } catch { /* gone */ }
        return;
      }
      // Held before anything can throw, so disposeEntry always finds the video to release.
      if (video) { entry.video = video; entry.ownTexture = texture; video.addEventListener('seeked', () => { try { texture.baseTexture?.resource?.update?.(); } catch { /* texture gone */ } }); }
      const sprite = new globalThis.PIXI.Sprite(texture);
      sprite.anchor.set(0.5);
      entry.container.addChild(sprite);
      entry.sprite = sprite;
      entry.loaded = true;
      // Shown now: a caller that skips repainting an unchanged frame would otherwise leave it hidden.
      if (!entry.container.destroyed) entry.container.visible = true;
    }).catch((error) => {
      if (released || entries.get(entry.id) !== entry) return;
      entry.failed = true;
      missing.add(entry.id);
      console.warn(`Animater | cutscene file "${obj.file}" did not load`, error?.message ?? error);
    });
  }

  function syncVideo(entry, obj, playing) {
    const v = entry.video;
    if (!v) return;
    v.loop = !!obj.loop;
    const want = mediaTarget(obj.mediaTime, v.duration, obj.loop);
    // A once-only video at its end holds the last frame: play() would restart it and it would end again at once.
    if (!obj.loop && Number.isFinite(v.duration) && want >= v.duration - 0.01) {
      if (!v.paused) v.pause();
      if (Math.abs(v.currentTime - want) > 0.02) { try { v.currentTime = want; } catch { /* not seekable */ } }
      return;
    }
    if (playing) {
      if (v.paused) { try { v.currentTime = want; } catch { /* not seekable yet */ } Promise.resolve(v.play()).catch(() => {}); }
      else if (Math.abs(v.currentTime - want) > 0.5 && !(obj.loop && v.duration && Math.abs(Math.abs(v.currentTime - want) - v.duration) < 0.5)) { try { v.currentTime = want; } catch { /* not seekable */ } }
    } else {
      if (!v.paused) v.pause();
      if (Math.abs(v.currentTime - want) > 0.02) { try { v.currentTime = want; } catch { /* not seekable */ } }
    }
  }

  function placeOf(obj, tokens) {
    if (!obj.on) return { x: obj.x, y: obj.y };
    const token = canvas()?.tokens?.get?.(obj.on);
    const held = tokens?.[obj.on];
    const at = held && !held.stay ? held : null;
    const w = token?.w ?? 0, h = token?.h ?? 0;
    if (at) return { x: at.x + w / 2, y: at.y + h / 2 };
    if (token && Number.isFinite(token.document?.x)) return { x: token.document.x + w / 2, y: token.document.y + h / 2 };
    return { x: obj.x, y: obj.y };
  }

  // A token broken into pieces: the fragments engine cuts its own artwork, made once per settings and moved to the
  // clip's progress every frame (so scrubbing back and forth replays it exactly).
  let pieceMaker = null;
  function paintPieces(entry, obj) {
    const key = JSON.stringify([obj.frag, obj.d, obj.from, obj.toward, obj.cutFrom]);
    if (entry.piecesKey !== key) {
      try { entry.pieces?.destroy(); } catch { /* already gone */ }
      entry.pieces = null;
      entry.piecesKey = key;
      const cv = canvas(), token = cv?.tokens?.get?.(obj.on);
      if (!token?.mesh || token.mesh.destroyed || !globalThis.PIXI) return;
      // The overlay (fragmentFx) is a Tokenshade preset main.mjs looks up by name (deps.tokenshade).
      pieceMaker ??= createFragmentRenderer({ PIXI: globalThis.PIXI, grid: () => canvas()?.grid?.size ?? 100, tokenshade: (name) => deps.tokenshade?.(name) ?? null });
      const centreOf = (t, at) => {
        const d = t?.document ?? {};
        return { x: (at && at.x !== null ? at.x : d.x ?? t?.position?.x ?? 0) + (t?.w ?? 0) / 2, y: (at && at.y !== null ? at.y : d.y ?? t?.position?.y ?? 0) + (t?.h ?? 0) / 2 };
      };
      const { x, y } = centreOf(token, obj.from);
      const grid = cv?.grid?.size ?? 100;
      const { toward: _t, cutFrom: _c, ...own } = obj.frag ?? {};
      const frag = { ...own, cut: 'fixed', duration: Math.round(obj.d * 1000) };
      // Drawn to a token: where it is, in squares from the broken one (the engine's "towards").
      const into = obj.toward ? cv?.tokens?.get?.(obj.toward.id) : null;
      if (into) { const c = centreOf(into, obj.toward); frag.towards = { x: (c.x - x) / grid, y: (c.y - y) / grid }; }
      // Cut along a token's blow: from it to the broken one.
      const by = obj.cutFrom ? cv?.tokens?.get?.(obj.cutFrom.id) : null, bc = by ? centreOf(by, obj.cutFrom) : null;
      const cutAngle = bc && (bc.x !== x || bc.y !== y) ? Math.atan2(y - bc.y, x - bc.x) : ((frag.angle ?? 0) * Math.PI) / 180;
      try { entry.pieces = pieceMaker.start(token, frag, cutAngle, { x, y }); }
      catch (error) { console.warn('Animater | cutscene pieces', error?.message ?? error); entry.pieces = null; }
    }
    try { entry.pieces?.update(obj.p); } catch { /* the token went away */ }
  }

  function paintObjects(stage, playing) {
    const parent = ensureLayer();
    if (!parent) return;
    const live = new Set((stage.objects ?? []).map((o) => o.id));
    for (const entry of [...entries.values()]) if (!live.has(entry.id)) { missing.delete(entry.id); disposeEntry(entry); }
    (stage.objects ?? []).forEach((obj, i) => {
      let entry = entries.get(obj.id);
      if (entry && entry.container.destroyed) { missing.delete(obj.id); disposeEntry(entry); entry = null; }
      if (entry && (entry.kind !== obj.type || entry.file !== obj.file)) { missing.delete(obj.id); disposeEntry(entry); entry = null; }
      if (!entry) {
        entry = { id: obj.id, kind: obj.type, file: obj.file, container: new globalThis.PIXI.Container(), loaded: false, failed: false };
        entries.set(obj.id, entry);
        parent.addChild(entry.container);
        if (obj.type !== 'text' && obj.type !== 'frag') startLoad(entry, obj);
      }
      if (obj.type === 'frag') { paintPieces(entry, obj); return; }
      if (entry.failed) { entry.container.visible = false; return; }
      const spot = placeOf(obj, stage.tokens);
      entry.container.position.set(spot.x, spot.y);
      entry.container.scale.set(obj.scale ?? 1);
      entry.container.alpha = obj.alpha;
      entry.container.zIndex = i;
      if (obj.type === 'text') { paintText(entry, obj); entry.container.visible = true; return; }
      entry.container.visible = entry.loaded;
      if (entry.video) syncVideo(entry, obj, playing);
    });
  }

  // Each pan runs Foundry's whole pan work, so an unchanged camera is not panned again. A frame with no camera forgets
  // the last one: the editor sends a camera only when it wants a pan, and then it always gets one.
  function paint(stage, { playing = false } = {}) {
    if (released) released = false;
    const cv = canvas();
    if (!cv) return;
    const cam = stage.camera;
    if (!cam) lastPan = null;
    else if (cv.ready) {
      const key = `${cam.x}|${cam.y}|${cam.scale}`;
      if (key !== lastPan) {
        lastPan = key;
        try { cv.pan({ x: cam.x, y: cam.y, scale: cam.scale }); } catch { /* canvas going away */ }
      }
    }
    holdTokens(stage.tokens ?? {});
    paintObjects(stage, playing);
    // The world (props, lights, sun, weather) shown on this screen as the cutscene has it now: main.mjs's own code does
    // it (deps.world), so this file stays free of the scene's own engines. `editing`: the director's editor, which also
    // previews what a present writes for real (props, weather).
    if (stage.world) { try { deps.world?.preview?.(stage.world, { editing: !!deps.editing }); } catch (error) { console.warn('Animater | cutscene world', error?.message ?? error); } }
  }

  // An Animater recipe clip plays on this screen only, at its spot or on its token.
  function fireRecipe(clip) {
    const token = clip.on ? canvas()?.tokens?.get?.(clip.on) : null;
    if (clip.on && !token) return;
    const spot = token ?? (Number.isFinite(clip.x) && Number.isFinite(clip.y) ? { x: clip.x, y: clip.y } : null);
    const name = String(clip.recipe ?? '').trim();
    if (!spot || !name) return;
    try {
      const recipe = deps.findRecipe?.(name);
      if (!recipe) { console.warn(`Animater | cutscene effect "${name}": no such recipe`); return; }
      Promise.resolve(deps.playLocal(recipe, { source: spot, targets: [spot] })).catch((error) => console.warn(`Animater | cutscene effect "${name}"`, error));
    } catch (error) { console.warn(`Animater | cutscene effect "${name}"`, error); }
  }

  // A finisher's hits, dust and flames (its moves are posed by stageAt), struck by its token or the token itself.
  function fireFinisher(cs, clip) {
    const token = canvas()?.tokens?.get?.(clip.on);
    if (!token) return;
    try {
      const centre = centreOf(cs, clip.on, clip.t, canvasSpot);
      const dir = finDirection(clip, centre, clip.from ? centreOf(cs, clip.from, clip.t, canvasSpot) : null);
      const recipe = finEffects(clip, centre, dir, canvas()?.dimensions?.size ?? 100);
      if (!recipe?.stages?.length) return;
      const source = (clip.from && canvas()?.tokens?.get?.(clip.from)) || token;
      Promise.resolve(deps.playLocal?.(recipe, { source, targets: [token] })).catch((error) => console.warn(`Animater | cutscene finisher "${clip.finisher}"`, error));
    } catch (error) { console.warn(`Animater | cutscene finisher "${clip.finisher}"`, error); }
  }

  function fireSound(clip) {
    const src = String(clip.file ?? '').trim();
    const helper = globalThis.foundry?.audio?.AudioHelper;
    if (!src || !helper || deps.silent?.()) return;
    try {
      const playing = Promise.resolve(helper.play({ src, volume: Number.isFinite(clip.volume) ? clip.volume : 0.8, loop: false }, false));
      const rec = { playing, timers: [] };
      sounds.push(rec);
      playing.catch((error) => console.warn(`Animater | cutscene sound "${src}"`, error));
      // The clip's length is the sound's length: at its end the sound stops, fading over fadeOut seconds before it.
      const fade = Math.min(Math.max(0, clip.fadeOut || 0), clip.d);
      rec.timers.push(setTimeout(() => {
        playing.then((s) => s?.stop?.(fade > 0 ? { fade: fade * 1000, volume: 0 } : undefined)).catch(() => {});
        sounds = sounds.filter((k) => k !== rec);
      }, Math.max(0, (clip.d - fade) * 1000)));
    } catch (error) { console.warn(`Animater | cutscene sound "${src}"`, error); }
  }

  function fire(cs, t0, t1) {
    for (const clip of startsBetween(cs, t0, t1)) {
      if (clip.type === 'fx' && clip.source === 'animater') fireRecipe(clip);
      else if (clip.type === 'sound') fireSound(clip);
      else if (clip.type === 'fin' && clip.effects) fireFinisher(cs, clip);
    }
  }

  function stopSounds() {
    for (const rec of sounds) {
      for (const timer of rec.timers) clearTimeout(timer);
      Promise.resolve(rec.playing).then((s) => s?.stop?.()).catch(() => {});
    }
    sounds = [];
  }

  // The clip under a point on the screen (client coordinates), top-most first, or null.
  function objectAt(point) {
    const cv = canvas();
    const view = cv?.app?.view;
    if (!view?.getBoundingClientRect || !point) return null;
    const rect = view.getBoundingClientRect();
    const ratio = rect.width ? (cv.app.renderer?.screen?.width ?? rect.width) / rect.width : 1;
    const p = { x: (point.x - rect.left) * ratio, y: (point.y - rect.top) * ratio };
    const boxes = [];
    for (const child of layer?.children ?? []) {
      if (!child.visible || child.destroyed || !(child.alpha > 0)) continue;
      const entry = [...entries.values()].find((e) => e.container === child);
      if (!entry || entry.failed) continue;
      const b = child.getBounds();
      boxes.push({ id: entry.id, x: b.x, y: b.y, width: b.width, height: b.height });
    }
    return pickTopmost(boxes, p);
  }

  // Clip id -> where it shows on the map now {x, y, w, h} (map px), or null while it has nothing to show.
  function boundsOf(id) {
    const entry = entries.get(id);
    const c = entry?.container;
    if (!c || c.destroyed || !c.visible || entry.failed || typeof c.getLocalBounds !== 'function') return null;
    const b = c.getLocalBounds();
    const sx = c.scale?.x ?? 1, sy = c.scale?.y ?? sx;
    if (!(b?.width > 0) || !(b?.height > 0)) return null;
    return { x: c.x + b.x * sx, y: c.y + b.y * sy, w: b.width * sx, h: b.height * sy };
  }

  // How many pictures and videos are still loading: a caller that skips repainting an unchanged frame keeps painting
  // until they have shown up.
  const pending = () => [...entries.values()].filter((e) => e.kind !== 'text' && !e.loaded && !e.failed).length;

  // Starts loading what a cutscene will show and play, before it plays: each distinct picture (Foundry's texture cache
  // keeps it), each distinct video (held here, taken by the first clip that shows it) and each sound (Foundry's audio
  // cache). Resolves when all have loaded or failed; never rejects.
  function preload(cs) {
    const jobs = [];
    const seen = new Set();
    for (const clip of cs?.clips ?? []) {
      const file = String(clip?.file ?? '').trim();
      if (!file || seen.has(`${clip.type}|${file}`)) continue;
      if (clip.type === 'sound') {
        seen.add(`sound|${file}`);
        const helper = globalThis.foundry?.audio?.AudioHelper;
        if (typeof helper?.preloadSound === 'function') jobs.push(Promise.resolve().then(() => helper.preloadSound(file)));
        continue;
      }
      if (!(clip.type === 'img' || (clip.type === 'fx' && clip.source !== 'animater'))) continue;
      seen.add(`${clip.type}|${file}`);
      if (isVideoFile(file)) {
        if (warm.has(file) || [...entries.values()].some((e) => e.file === file)) continue;
        const ready = loadVideo(file, !!clip.loop);
        ready.catch(() => {});
        warm.set(file, ready);
        jobs.push(ready);
      } else jobs.push(loadImage(file));
    }
    return Promise.allSettled(jobs).then(() => undefined);
  }

  function dropWarm() {
    for (const ready of warm.values()) {
      ready.then(({ texture, video }) => { try { video.pause(); video.removeAttribute('src'); video.load(); texture?.destroy?.(true); } catch { /* gone */ } }, () => {});
    }
    warm.clear();
  }

  function release() {
    released = true;
    try { deps.world?.clear?.(); } catch { /* the scene went away */ }
    stopSounds();
    dropWarm();
    lastPan = null;
    for (const entry of [...entries.values()]) disposeEntry(entry);
    missing.clear();
    try { if (layer && !layer.destroyed) layer.destroy({ children: true }); } catch { /* gone */ }
    layer = null;
    const ticker = canvas()?.app?.ticker;
    if (hold) { try { ticker?.remove(hold); } catch { /* canvas gone */ } hold = null; }
    for (const id of [...held.keys()]) releaseToken(id);
  }

  return { paint, fire, release, stopSounds, objectAt, boundsOf, pending, preload, missing };
}
