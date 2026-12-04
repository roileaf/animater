// The cutscene editor's left library: its data and its live thumbnails.
//
// Pure (importable under plain node): groupJb2a, filterJb2a, recipeList, jb2aCategory, pushRecent, imageRows, soundRows.
// Foundry part (touched only inside functions): libraryFactory, which cutscene-editor.mjs registers with
// setEditorLibrary. It fills api.state.lib (recipes, jb2a, images, sounds), wires "From your files…" to Foundry's
// FilePicker, and plays the video thumbnails only while they are on screen.
import { assetColor, title, words } from "../engines/media/media-library-model.mjs";

const ID = "animater";
const RECENT_KEY = "cutsceneRecentImages";
const RECENT_MAX = 12;
const SOUND_PLAYLIST_MAX = 400;
const JB2A_RETRY_MS = 2000;

// ---- JB2A: the media library's items (one per Sequencer database key) become one card per entry ----
// A key ends in the parts that only choose a look: a colour (orange), a playback part (loop, intro), a size
// (600px, 5ft, 400x400) or a shade (regular, dark_blue). Those come off; what is left names the effect. The parts that
// came off label the look ("Intro Blue"). A number at the end is a look too (explosion.01.blue and explosion.blue are one
// Explosion, its looks "01 Blue" and "Blue"), as long as a name is left before it.
const PLAYBACK = new Set(["intro", "loop", "outro", "complete", "burst", "outburst", "in", "out", "pulse", "start", "end", "idle", "cast", "fade", "explode"]);
const SIZE = /^(?:\d+px|\d+ft|\d+x\d+|tiny|small|medium|large|huge|gargantuan)$/i;
const isColour = (part) => assetColor(part) !== "none";
const isLook = (part) => isColour(part) || PLAYBACK.has(part) || SIZE.test(part) || part === "regular" || /^dark_/.test(part);
const CATEGORY_NAMES = { markers: "Marker", healing_generic: "Healing" };
const REP_LOOK = /orange|regular|blue/i;

// A readable category from the key's first segment after the namespace: "explosion" -> Explosion.
export function jb2aCategory(key) {
  const seg = String(key ?? "").split(".")[1] ?? "";
  return CATEGORY_NAMES[seg] ?? (title(seg) || "Other");
}

function splitKey(key) {
  const parts = key.split(".");
  let end = parts.length;
  while (end > 2) {
    const part = parts[end - 1].toLowerCase();
    if (isLook(part) || /^\d+$/.test(part)) end--;
    else break;
  }
  return { base: parts.slice(0, end).join("."), variant: parts.slice(end) };
}

const fileColour = (file) => title(assetColor("", String(file).split("/").pop()));

export function groupJb2a(items) {
  if (!Array.isArray(items)) return null;
  const groups = new Map();
  for (const item of items) {
    const key = typeof item?.key === "string" ? item.key : "";
    if (!key.startsWith("jb2a.") || item.type === "audio" || item.type === "tokenfx" || !item.file) continue;
    const { base, variant } = splitKey(key);
    let group = groups.get(base);
    if (!group) {
      groups.set(base, group = { key: base, name: title(base.split(".").slice(1).join(" ")) || base, cat: jb2aCategory(base), files: [], rep: 0 });
    }
    const label = title(variant.join(" ")) || "Default";
    // One entry whose files differ by colour is one look per colour.
    const files = Array.isArray(item.files) ? item.files : [item.file];
    const colours = new Set(files.map((f) => assetColor("", String(f).split("/").pop())));
    if (!variant.length && files.length > 1 && colours.size > 1) {
      const seen = new Set();
      for (const f of files) {
        const c = assetColor("", String(f).split("/").pop());
        if (seen.has(c)) continue;
        seen.add(c);
        group.files.push({ file: f, label: c === "none" ? "Default" : fileColour(f) });
      }
    } else group.files.push({ file: item.file, label });
  }
  const list = [...groups.values()].filter((g) => g.files.length);
  for (const g of list) {
    const seen = new Set();
    g.files = g.files.filter((f) => !seen.has(f.file) && seen.add(f.file));
    g.files.sort((a, b) => a.label.localeCompare(b.label, "en", { numeric: true }));
    g.rep = Math.max(0, g.files.findIndex((f) => REP_LOOK.test(f.label)));
  }
  if (!list.length) return null;
  return list.sort((a, b) => a.cat.localeCompare(b.cat) || a.name.localeCompare(b.name, "en", { numeric: true }));
}

export function filterJb2a(groups, { q = "", cat = "All" } = {}) {
  if (!Array.isArray(groups)) return [];
  const ql = String(q ?? "").trim().toLowerCase();
  const cl = String(cat || "All").toLowerCase();
  return groups.filter((g) => (cl === "all" || g.cat.toLowerCase() === cl) && (!ql || `${g.name} ${g.cat} ${g.key}`.toLowerCase().includes(ql)));
}

export function recipeList(recipes) {
  return (Array.isArray(recipes) ? recipes : [])
    .map((r) => ({ id: String(r?.id ?? r?.name ?? ""), name: String(r?.name ?? ""), group: r?.group ? String(r.group) : "" }))
    .filter((r) => r.id);
}

// ---- Pictures and sounds ----
export function pushRecent(list, file, max = RECENT_MAX) {
  const prior = (Array.isArray(list) ? list : []).filter((f) => typeof f === "string" && f);
  if (typeof file !== "string" || !file) return prior.slice(0, max);
  return [file, ...prior.filter((f) => f !== file)].slice(0, max);
}

const stem = (file) => { try { return decodeURIComponent(String(file).split("/").pop()).replace(/\.[^.]+$/, ""); } catch { return String(file).split("/").pop().replace(/\.[^.]+$/, ""); } };
export const imageRows = (files) => (Array.isArray(files) ? files : []).filter((f) => typeof f === "string" && f).map((file) => ({ file, name: words(stem(file).replace(/_/g, " ")).replace(/\s+/g, " ") || stem(file) }));

// Animater's bundled sounds, one row per take group, then the playlists' sounds. A file is listed once.
export function soundRows(bundled, playlist = []) {
  const rows = [];
  const files = new Set();
  const families = new Set();
  const own = (Array.isArray(bundled) ? bundled : []).filter((s) => s?.file).sort((a, b) =>
    String(a.category ?? "").localeCompare(String(b.category ?? "")) || String(a.label ?? "").localeCompare(String(b.label ?? ""), "en", { numeric: true }));
  for (const s of own) {
    const fam = s.family ?? s.file;
    if (families.has(fam)) continue;
    families.add(fam);
    files.add(s.file);
    rows.push({ file: s.file, name: String(s.label ?? stem(s.file)) });
  }
  for (const s of Array.isArray(playlist) ? playlist : []) {
    if (!s?.file || files.has(s.file)) continue;
    files.add(s.file);
    rows.push({ file: s.file, name: s.playlist ? `${s.playlist} · ${s.name}` : String(s.name ?? stem(s.file)) });
  }
  return rows;
}

// ---- Foundry part ----
let loader = null;

// deps.mediaLoader is main.mjs's shared MediaLibraryLoader: its cached answer costs nothing. Without it the editor keeps a
// private loader (no folder scan and no saved index: sharing the saved index's key without the folder scan would overwrite
// what the workspace saved).
async function jb2aGroups(shared) {
  let source = shared;
  if (!source?.load) {
    const { MediaLibraryLoader } = await import("../engines/media/media-library-sources.mjs");
    loader ??= new MediaLibraryLoader(() => ({ modules: globalThis.game?.modules, database: globalThis.Sequencer?.Database, folderSources: [] }));
    source = loader;
  }
  const result = (typeof source.peek === "function" ? source.peek() : null) ?? await source.load();
  return groupJb2a(result?.entries);
}

const filePicker = () => globalThis.foundry?.applications?.apps?.FilePicker?.implementation ?? null;

// Registered on first use, so nothing is added to the world's settings until someone picks a file, and registered again
// (idempotently) before every read so a reload still finds what was stored.
function ensureSetting() {
  try {
    const settings = globalThis.game?.settings;
    if (!settings) return false;
    if (!settings.settings?.has?.(`${ID}.${RECENT_KEY}`)) settings.register(ID, RECENT_KEY, { scope: "client", config: false, type: Array, default: [] });
    return true;
  } catch { return false; }
}

function readRecent() {
  try { return ensureSetting() ? pushRecent(globalThis.game.settings.get(ID, RECENT_KEY), null) : []; } catch { return []; }
}

async function writeRecent(list) {
  try { if (ensureSetting()) await globalThis.game.settings.set(ID, RECENT_KEY, list); } catch (error) { console.warn("Animater | cutscene recent pictures", error); }
}

function playlistSounds() {
  const out = [];
  try {
    for (const playlist of globalThis.game?.playlists?.contents ?? []) {
      for (const sound of playlist.sounds?.contents ?? []) {
        if (sound.path) out.push({ file: sound.path, name: sound.name || stem(sound.path), playlist: playlist.name });
        if (out.length >= SOUND_PLAYLIST_MAX) return out;
      }
    }
  } catch { /* playlists unavailable */ }
  return out;
}

// A recipe has no still to show, so its thumbnail is a small painted glow tinted by its group, with a few seeded sparks.
function drawRecipeThumb(canvas) {
  const g = canvas.getContext?.("2d");
  if (!g) return;
  const id = canvas.dataset.thumb ?? "";
  let h = 7;
  for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const hue = h % 360;
  const w = canvas.width, ht = canvas.height;
  const glow = g.createRadialGradient(w / 2, ht / 2, 2, w / 2, ht / 2, ht * 0.6);
  glow.addColorStop(0, `hsla(${hue},90%,75%,.95)`);
  glow.addColorStop(0.45, `hsla(${hue},85%,55%,.45)`);
  glow.addColorStop(1, `hsla(${hue},80%,40%,0)`);
  g.fillStyle = "#0b0c0f";
  g.fillRect(0, 0, w, ht);
  g.fillStyle = glow;
  g.fillRect(0, 0, w, ht);
  let s = h || 1;
  const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  g.fillStyle = `hsla(${hue},95%,85%,.8)`;
  for (let i = 0; i < 14; i++) {
    const a = rnd() * Math.PI * 2, r = ht * (0.12 + rnd() * 0.38);
    g.beginPath();
    g.arc(w / 2 + Math.cos(a) * r * 1.4, ht / 2 + Math.sin(a) * r, 1 + rnd() * 2.2, 0, Math.PI * 2);
    g.fill();
  }
  canvas.dataset.drawn = "1";
}

// A video thumbnail starts from its middle: the first frame of most effects is empty (the blast has not begun yet).
export const thumbStart = (duration) => (Number.isFinite(duration) && duration > 0 ? duration * 0.5 : 0);

function startThumb(video) {
  const play = () => { try { video.play?.()?.catch?.(() => {}); } catch { /* not playable */ } };
  if (video.getAttribute?.("src")) { play(); return; }
  video.addEventListener?.("loadedmetadata", () => {
    try { video.currentTime = thumbStart(video.duration); } catch { /* not seekable */ }
    play();
  }, { once: true });
  // The tag says preload="none" so nothing loads off screen; now it is wanted, metadata first.
  video.preload = "auto";
  video.src = video.dataset.vsrc;
}

export function libraryFactory(api) {
  let dead = false;
  let observer = null;
  let preview = null;
  let retryTimer = null;
  const picked = []; // sounds picked from files this session, kept when the list reloads
  const setLib = (patch) => { if (api.state) api.state.lib = { ...api.state.lib, ...patch }; };

  setLib({ images: imageRows(readRecent()), sounds: [] });
  const loadSounds = async () => {
    try {
      const { bundledSounds } = await import("../engines/media/bundled-sounds.mjs");
      if (dead) return;
      const base = soundRows(bundledSounds(), playlistSounds()).filter((r) => !picked.some((p) => p.file === r.file));
      setLib({ sounds: [...picked, ...base] });
      api.render("lib");
    } catch (error) { console.warn("Animater | cutscene sounds", error); }
  };
  void loadSounds();
  const loadJb2a = (retry) => jb2aGroups(api.deps?.mediaLoader).then((groups) => {
    if (dead) return;
    // Sequencer registers its database late: try once more shortly after.
    if (!groups && retry && globalThis.Sequencer) { retryTimer = setTimeout(() => { retryTimer = null; if (!dead) void loadJb2a(false); }, JB2A_RETRY_MS); return; }
    setLib({ jb2a: groups, ...(groups ? {} : { fxSrc: "own" }) });
    api.render("lib");
  }).catch((error) => {
    console.warn("Animater | cutscene JB2A library", error);
    // A first load that throws (Sequencer still starting up) gets the same single retry as one that found nothing.
    if (retry && !dead && !retryTimer) retryTimer = setTimeout(() => { retryTimer = null; if (!dead) void loadJb2a(false); }, JB2A_RETRY_MS);
  });
  void loadJb2a(true);

  const pick = (type, current, done) => {
    const Picker = filePicker();
    if (!Picker) { api.hint?.("The file picker is not available."); return; }
    new Picker({ type, current, callback: (path) => { if (!dead && path) done(path); } }).render(true);
  };

  const act = (name, val) => {
    if (name === "pick-image") {
      pick("imagevideo", api.state?.lib?.images?.[0]?.file ?? "", (path) => {
        const recent = pushRecent(readRecent(), path);
        void writeRecent(recent);
        setLib({ images: imageRows(recent) });
        api.render("lib");
      });
      return true;
    }
    if (name === "pick-sound") {
      pick("audio", "modules/animater/assets/sounds/", (path) => {
        const at = picked.findIndex((p) => p.file === path);
        if (at >= 0) picked.splice(at, 1);
        picked.unshift({ file: path, name: stem(path) });
        const rest = (api.state?.lib?.sounds ?? []).filter((s) => s.file !== path);
        setLib({ sounds: [picked[0], ...rest] });
        api.render("lib");
      });
      return true;
    }
    if (name === "sound-preview") {
      const helper = globalThis.foundry?.audio?.AudioHelper;
      if (!val || !helper) return false;
      const again = api.state?.lib?.hearing === val;
      stopHearing();
      // The same sound's ■ only stops it.
      if (again) return true;
      const mine = Promise.resolve(helper.play({ src: val, volume: 0.8, loop: false }, false)).catch(() => null);
      preview = mine;
      setLib({ hearing: val });
      api.render("lib");
      // When it ends by itself, its button turns back to ▶.
      mine.then((s) => s?.addEventListener?.("end", () => { if (preview === mine) { preview = null; setLib({ hearing: null }); if (!dead) api.render("lib"); } }, { once: true })).catch(() => {});
      return true;
    }
    // The search box is shared by Effects and Sound: it starts empty on each tab.
    if (name === "lib-tab") { if (api.state?.lib?.tab !== val) setLib({ q: "" }); if (val === "sound") void loadSounds(); }
    return false;
  };

  const rendered = (panel, part) => {
    if ((part !== "lib" && part !== "insp") || !panel?.querySelectorAll) return;
    for (const canvas of panel.querySelectorAll("canvas[data-thumb]")) if (!canvas.dataset.drawn) { try { drawRecipeThumb(canvas); } catch { /* blank thumb */ } }
    // The inspector shows one preview of the selected effect: it plays at once (it is always in view).
    if (part === "insp") {
      const video = panel.querySelector("video[data-vsrc]");
      if (video) startThumb(video);
      return;
    }
    observer?.disconnect();
    const videos = panel.querySelectorAll("video[data-vsrc]");
    if (!videos.length || typeof globalThis.IntersectionObserver !== "function") return;
    observer = new globalThis.IntersectionObserver((entries) => {
      for (const entry of entries) {
        const video = entry.target;
        if (entry.isIntersecting) startThumb(video);
        else {
          // Off screen: free the decoder. It reloads from data-vsrc when it scrolls back.
          video.pause?.();
          if (video.getAttribute("src")) { video.removeAttribute("src"); video.load?.(); }
        }
      }
    }, { root: panel.querySelector(".body") ?? null, rootMargin: "80px" });
    for (const video of videos) observer.observe(video);
  };

  // Stops the sound being auditioned, if any, and turns its button back to ▶.
  function stopHearing() {
    const was = preview;
    preview = null;
    try { Promise.resolve(was).then((s) => s?.stop?.()).catch(() => {}); } catch { /* nothing playing */ }
    if (api.state?.lib?.hearing) { setLib({ hearing: null }); if (!dead) api.render("lib"); }
  }

  const destroy = () => {
    dead = true;
    if (retryTimer) clearTimeout(retryTimer);
    observer?.disconnect();
    observer = null;
    Promise.resolve(preview).then((s) => s?.stop?.()).catch(() => {});
    preview = null;
  };

  return { act, rendered, destroy };
}
