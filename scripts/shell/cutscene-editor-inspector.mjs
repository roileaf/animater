// The cutscene editor's inspector: its buttons (camera key, token key, clip) and the fields of every panel (the
// inspector's, the library search, the timeline zoom, the top bar's cutscene list and "Tokens stay"). Split out of
// cutscene-editor.mjs, which owns the editor state and hands this part what it needs through `host`. Foundry and the
// DOM are touched only inside functions, so this file imports under plain node.
import { tokenAt, setTokenKey, removeKey, addClip, keyNear, cleanFrag, fragEdit, finisherInfo, setSunKey, PROP_DAMAGE, LIGHT_TURNS, LIGHT_ANIMS } from "../engines/cutscene/cutscene-model.mjs";
import { libAct, attachFx } from "./cutscene-editor-timeline.mjs";
import { WEATHERS } from "../engines/motion/sky-weather.mjs";
import { WIND_FROM } from "../engines/motion/sky-light.mjs";

const FRAME_ON_SQUARES = 6;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

// host: { state (the open editor, read live), edit, select, render, endGesture, deleteSelection, switchTo, hint,
// screenDims, isField, tokens (the cutscene's and the scene's tokens: id -> { name, gone }) }.
export function inspectorPart(host) {
  const E = () => host.state;
  const { edit, select, render, endGesture, deleteSelection, switchTo, hint, screenDims, isField, setTime } = host;
  const cv = () => globalThis.canvas;

  const selClip = () => (E().sel?.kind === "clip" ? E().cs.clips.find((c) => c.id === E().sel.id) : null);
  const selSunKey = (cs = E().cs) => (E().sel?.kind === "sun" ? (cs.sun ?? []).find((k) => k.id === E().sel.id) : null);
  const selCamKey = (cs = E().cs) => (E().sel?.kind === "cam" ? cs.cam.find((k) => k.id === E().sel.id) : null);
  function selTokKey(cs = E().cs) {
    const sel = E().sel;
    if (sel?.kind !== "tok" && sel?.kind !== "tokkey") return null;
    const keys = cs.tokens[sel.tok] ?? [];
    return sel.kind === "tokkey" ? keys.find((k) => k.id === sel.id) ?? null : keyNear(keys, E().t);
  }

  // Where a token is at time t: its cutscene position, or (with no keys yet) where it stands on the scene.
  function tokenSpot(id, t) {
    const at = tokenAt(E().cs, id, t);
    if (at) return { x: at.x, y: at.y };
    const doc = cv()?.tokens?.get?.(id)?.document;
    return doc && Number.isFinite(doc.x) ? { x: doc.x, y: doc.y } : null;
  }

  // The middle of a token at time t, where an effect on it shows.
  function tokenCentre(id, t) {
    const spot = tokenSpot(id, t);
    const tk = cv()?.tokens?.get?.(id);
    const grid = cv()?.dimensions?.size ?? 100;
    return spot ? { x: spot.x + (tk?.w ?? grid) / 2, y: spot.y + (tk?.h ?? grid) / 2 } : null;
  }

  function setFxOn(c, id) {
    if (!c) return;
    const centre = c.on ? tokenCentre(c.on, Math.max(c.t, Math.min(E().t, c.t + c.d))) : null;
    edit(() => { attachFx(c, id, centre); });
  }

  // Pieces settings go through the model's fragEdit (the engine's own clean-up), so the stage never sees a value it does
  // not know. The cutscene's tokens in the inspector's order (by name) pick the token a new "drawn to" or "cut from"
  // starts on.
  const FRAG_FIELDS = { "frag-pattern": "pattern", "frag-behavior": "behavior", "frag-tint": "tint", "frag-pieces": "pieces", "frag-spread": "spread", "frag-spin": "spin", "frag-fall": "fall", "frag-angle": "angle",
    "frag-drift": "drift", "frag-fade": "fade", "frag-fx": "fragmentFx", "frag-toward": "toward", "frag-cutfrom": "cutFrom", "frag-like": "like" };
  const tokenOrder = () => Object.entries(host.tokens?.() ?? {}).filter(([, t]) => !t.gone).sort((a, b) => String(a[1].name).localeCompare(String(b[1].name))).map(([id]) => id);
  function setFrag(c, key, v) {
    if (c?.type !== "frag") return;
    const out = fragEdit(c, key, v, tokenOrder());
    if (!out) return;
    c.frag = out.frag;
    if (out.d) c.d = out.d;
  }

  function inspectorAct(act, val) {
    const sel = E().sel;
    switch (act) {
      case "cam-mode": edit((cs) => { const k = selCamKey(cs); if (k) k.mode = val === "cut" ? "cut" : "glide"; }); return true;
      case "cam-zoom": {
        const f = Number(val);
        const lim = cv()?.dimensions?.scale ?? { min: 0.1, max: 3 };
        edit((cs) => { const k = selCamKey(cs); if (k && f > 0) k.scale = clamp((k.scale || 1) * f, lim.min, lim.max); });
        return true;
      }
      case "cam-frame": {
        const token = cv()?.tokens?.get?.(val);
        const grid = cv()?.dimensions?.size ?? 100;
        const lim = cv()?.dimensions?.scale ?? { min: 0.1, max: 3 };
        edit((cs) => {
          const k = selCamKey(cs);
          const spot = k && tokenSpot(val, k.t);
          if (!spot) return;
          Object.assign(k, { x: spot.x + (token?.w ?? grid) / 2, y: spot.y + (token?.h ?? grid) / 2, scale: clamp(screenDims()[0] / (grid * FRAME_ON_SQUARES), lim.min, lim.max) });
        });
        return true;
      }
      case "key-delete":
        if (sel?.kind === "sun") { deleteSelection(); return true; }
        edit((cs) => {
          if (sel?.kind === "cam") removeKey(cs, "cam", sel.id);
          else { const k = selTokKey(cs); if (k) removeKey(cs, "tok", k.id); }
        });
        if (sel?.kind === "cam" || sel?.kind === "tokkey") select(sel.kind === "tokkey" ? { kind: "tok", tok: sel.tok } : null);
        return true;
      case "sun-add": {
        const hour = Number(val);
        if (!Number.isFinite(hour)) return true;
        let made = null;
        edit((cs) => { made = setSunKey(cs, clamp(E().t, 0, cs.length), hour); });
        if (made) select({ kind: "sun", id: made.id });
        return true;
      }
      case "sun-hour": edit((cs) => { const k = selSunKey(cs); const h = Number(val); if (k && Number.isFinite(h)) k.hour = clamp(h, 0, 24); }); return true;
      case "sun-mode": edit((cs) => { const k = selSunKey(cs); if (k) k.mode = val === "cut" ? "cut" : "glide"; }); return true;
      case "tok-vis": edit((cs) => { const k = selTokKey(cs); if (k) k.hidden = val === "0"; }); return true;
      case "tok-appear":
      case "tok-vanish": {
        const id = sel?.tok;
        const spot = id && tokenSpot(id, E().t);
        if (!spot) return true;
        let made = null;
        edit((cs) => { made = setTokenKey(cs, id, E().t, { ...spot, hidden: act === "tok-vanish" }); });
        if (made) select({ kind: "tokkey", tok: id, id: made.id });
        return true;
      }
      case "tok-fx":
        E().lib = { ...E().lib, tab: "fx" };
        render("lib");
        hint("Drag an effect from the left onto the token.");
        return true;
      case "tok-frag":
        E().lib = { ...E().lib, tab: "frag" };
        render("lib");
        hint("Drag a cut from the left onto the token: it breaks apart at that moment.");
        return true;
      case "text-color": edit(() => { const c = selClip(); if (c && /^#[0-9a-f]{6}$/i.test(String(val))) c.color = val; }); return true;
      case "text-anim": edit(() => { const c = selClip(); if (c && ["fade", "type", "pop"].includes(val)) c.anim = val; }); return true;
      case "light-turn": edit(() => { const c = selClip(); if (c?.type === "light" && LIGHT_TURNS.includes(val)) c.turn = val; }); return true;
      case "light-color": edit(() => { const c = selClip(); if (c?.type === "light" && /^#[0-9a-f]{6}$/i.test(String(val))) c.color = val; }); return true;
      case "light-anim": edit(() => { const c = selClip(); if (c?.type === "light" && LIGHT_ANIMS.includes(val)) c.anim = val; }); return true;
      case "fx-loop": edit(() => { const c = selClip(); if (c) c.loop = val === "1"; }); return true;
      case "clip-move-del": edit(() => { const c = selClip(); if (!c?.moves) return; c.moves = c.moves.filter((m) => m.id !== val); if (!c.moves.length) delete c.moves; }); return true;
      case "clip-move-go": { const c = selClip(); const m = c?.moves?.find((q) => q.id === val); if (m) setTime?.(c.t + m.t); return true; }
      case "clip-moves-clear": edit(() => { const c = selClip(); if (c) delete c.moves; }); return true;
      case "fx-detach": setFxOn(selClip(), ""); return true;
      case "fx-other":
        E().lib = { ...libAct({ ...E().lib, tab: "fx" }, "lib-src", "jb2a"), open: null };
        render("lib");
        hint("Drag another JB2A effect in; delete this one if you are swapping it.");
        return true;
      case "clip-dup": {
        const c = selClip();
        if (!c) return true;
        let made = null;
        edit((cs) => { made = addClip(cs, { ...c, t: Math.min(c.t + c.d, Math.max(0, cs.length - c.d)) }); });
        if (made) select({ kind: "clip", id: made.id });
        return true;
      }
      case "clip-delete": deleteSelection(); return true;
      case "frag-cutby": edit(() => { const c = selClip(); setFrag(c, "cutby", val); }); return true;
      // Struck from a token (the first other one by name, to start) or from an angle.
      case "fin-by": edit(() => {
        const c = selClip();
        if (c?.type !== "fin") return;
        if (val === "token") { const other = c.from ?? tokenOrder().find((id) => id !== c.on); if (other) c.from = other; } else delete c.from;
      }); return true;
      case "frag-reseed": edit(() => { const c = selClip(); if (c?.type === "frag") c.frag = cleanFrag({ ...c.frag, seed: undefined }); }); return true;
      default: return false;
    }
  }

  // ---- Fields ----
  function onFocusIn(e) {
    // A text field is one gesture per focus: a fresh focus starts a fresh undo step.
    if (isField(e.target)) endGesture();
  }

  function onFocusOut(e) {
    endGesture(e.target);
    if (!E().panels.insp.contains(e.target)) return;
    // Focus moves after focusout: look once it has landed.
    setTimeout(() => { if (E()?.inspPending) render("insp"); }, 0);
  }

  function onInput(e) {
    const el = e.target?.closest?.("[data-field]");
    if (!el) return;
    const field = el.dataset.field;
    const v = el.value;
    const n = Number(v);
    if (field === "lib-q") { E().lib = libAct(E().lib, "lib-q", v); render("lib"); return; }
    if (field === "pps") { E().pps = clamp(n || 80, 40, 160); render("tl"); return; }
    if (el.type !== "range" && el.tagName !== "TEXTAREA" && el.type !== "text") return;
    const c = selClip();
    switch (field) {
      case "text": if (c) edit(() => { c.text = String(v).slice(0, 500); }, el, { parts: ["top", "tl"] }); break;
      case "size": if (c && n > 0) edit(() => { c.size = n; }, el, { parts: ["top", "tl"] }); break;
      case "fx-scale":
      case "img-scale": if (c && n > 0) edit(() => { c.scale = n; }, el, { parts: ["top", "tl"] }); break;
      case "fin-angle":
        if (c?.type === "fin" && Number.isFinite(n)) edit(() => { c.angle = clamp(Math.round(n), 0, 355); }, el, { parts: ["top", "tl"] });
        if (el.nextElementSibling) el.nextElementSibling.textContent = `${n}°`;
        break;
      case "frag-pieces": case "frag-spread": case "frag-spin": case "frag-fall": case "frag-angle": case "frag-drift": case "frag-fade":
        if (c && Number.isFinite(n)) edit(() => { setFrag(c, FRAG_FIELDS[field], n); }, el, { parts: ["top", "tl"] });
        if (el.nextElementSibling) el.nextElementSibling.textContent = `${n}${field === "frag-angle" || field === "frag-spin" ? "°" : field === "frag-fade" ? " s" : ""}`;
        break;
      case "light-bright":
        if (c?.type === "light" && Number.isFinite(n)) edit(() => { c.bright = clamp(n, 10, 200); }, el, { parts: ["top", "tl"] });
        if (el.nextElementSibling) el.nextElementSibling.textContent = `${n}%`;
        break;
      case "wx-strength":
        if (c?.type === "wx" && Number.isFinite(n)) edit(() => { c.strength = clamp(n / 100, 0, 1); }, el, { parts: ["top", "tl"] });
        if (el.nextElementSibling) el.nextElementSibling.textContent = `${n}%`;
        break;
      case "light-fade":
        if (c?.type === "light" && Number.isFinite(n)) edit((cs) => { c.d = clamp(n, 0.3, Math.max(0.3, cs.length - c.t)); }, el, { parts: ["top", "tl"] });
        if (el.nextElementSibling) el.nextElementSibling.textContent = `${n.toFixed(1)} s`;
        break;
      case "volume": if (c && Number.isFinite(n)) edit(() => { c.volume = clamp(n, 0, 1); }, el, { parts: ["top"] }); break;
      case "glide":
        if (Number.isFinite(n)) edit((cs) => { const k = selCamKey(cs); if (k) k.glide = Math.max(0, n); }, el, { parts: ["top", "tl"] });
        if (el.nextElementSibling) el.nextElementSibling.textContent = `${n.toFixed(1)}s`;
        break;
      default: break;
    }
  }

  function onChange(e) {
    const el = e.target?.closest?.("[data-field]");
    if (!el) return;
    const field = el.dataset.field;
    // A slider's release ends its gesture; its value already went in on input.
    if (el.type === "range") { endGesture(el); if (!E().panels.insp.contains(globalThis.document?.activeElement)) render("insp"); return; }
    if (el.tagName === "TEXTAREA" || el.type === "text") return;
    const v = el.value;
    const n = Number(v);
    const c = selClip();
    switch (field) {
      case "cut": switchTo(v); break;
      case "keepEnd": edit((cs) => { cs.keepEnd = !!el.checked; }, null, { parts: ["top"] }); break;
      case "lib-cat": E().lib = libAct(E().lib, "lib-cat", v); render("lib"); break;
      case "font": if (c && ["title", "speech", "hand", "rune"].includes(v)) edit(() => { c.font = v; }); break;
      case "who": if (c) edit(() => { if (v) c.who = v; else delete c.who; }); break;
      case "fx-recipe": if (c && v) edit(() => { c.recipe = v; }); break;
      case "fx-on": setFxOn(c, v); break;
      case "frag-on": if (c?.type === "frag" && v) edit(() => { c.on = v; }); break;
      // A finisher keeps its own length; the token it finishes is never the one striking it.
      case "fin-id": { const f = finisherInfo(v); if (c?.type === "fin" && f) edit(() => { c.finisher = f.id; c.d = f.d; }); break; }
      case "fin-on": if (c?.type === "fin" && v) edit(() => { c.on = v; if (c.from === v) delete c.from; }); break;
      case "fin-from": if (c?.type === "fin" && v && v !== c.on) edit(() => { c.from = v; }); break;
      case "fin-effects": if (c?.type === "fin") edit(() => { c.effects = !!el.checked; }); break;
      case "prop-tile": if (c?.type === "prop" && v) edit(() => { c.tile = v; }); break;
      case "sun-time": {
        const m = /^(\d{1,2}):(\d{2})/.exec(String(v));
        if (m) edit((cs) => { const k = selSunKey(cs); if (k) k.hour = clamp(Number(m[1]) + Number(m[2]) / 60, 0, 24); });
        break;
      }
      case "wx-weather": if (c?.type === "wx" && WEATHERS.includes(v)) edit(() => { c.weather = v; }); break;
      case "wx-wind": if (c?.type === "wx") edit(() => { if (Object.hasOwn(WIND_FROM, v)) c.windFrom = v; else delete c.windFrom; }); break;
      case "light-light": if (c?.type === "light" && v) edit(() => { c.light = v; }); break;
      case "prop-damage": if (c?.type === "prop" && PROP_DAMAGE.includes(v)) edit(() => { c.damage = v; }); break;
      case "frag-pattern": case "frag-behavior": case "frag-tint": case "frag-toward": case "frag-cutfrom": case "frag-like": if (c && v) edit(() => { setFrag(c, FRAG_FIELDS[field], v); }); break;
      case "frag-fx": if (c) edit(() => { setFrag(c, "fragmentFx", v); }); break;
      case "jb-look":
        if (c && v) {
          const label = (E().lib.jb2a ?? []).find((g) => g.key === c.key)?.files?.find((f) => f.file === v)?.label;
          edit(() => { c.file = v; if (label) c.look = label; });
        }
        break;
      case "fadeOut": if (c && Number.isFinite(n)) edit(() => { c.fadeOut = Math.max(0, n); }); break;
      case "t": if (c && Number.isFinite(n)) edit((cs) => { c.t = clamp(n, 0, Math.max(0, cs.length - c.d)); }); break;
      case "d": if (c && Number.isFinite(n)) edit((cs) => { c.d = clamp(n, 0.3, Math.max(0.3, cs.length - c.t)); }); break;
      default: break;
    }
  }

  return { inspectorAct, onFocusIn, onFocusOut, onInput, onChange, selClip, tokenSpot };
}
