// The cutscene director window: what it looks like, written once and apart from the shell that drives it.
//
// Pure: this builds a string. No Foundry, no document, no listeners. The shell renders it inside an ApplicationV2
// window (Foundry draws the title bar) and hangs listeners on the data-act / data-field attributes. A cutscene is a
// row of shots shown as a storyboard; the shot picked underneath is edited in three groups.

import { driftPose, shotsLength, endState } from '../engines/cutscene/cutscene-model.mjs';

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const CUTSCENE_CSS = `
.animater-cutscene { position: relative; --ink: #16171b; --panel: #1f2026f0; --line: #34363e; --text: #ddd; --dim: #9a9cab; --gold: #c9a26b; --cam: #ff6a3d; color: var(--text); font: 13px system-ui, sans-serif; background: var(--panel); }
.animater-cutscene button { background: #2a2c33; color: var(--text); border: 1px solid #45474f; border-radius: 6px; padding: 5px 11px; cursor: pointer; font: inherit; width: auto; line-height: normal; }
.animater-cutscene button:hover { border-color: #6b6e78; }
.animater-cutscene button.main { background: #6b4f2a; border-color: #a77b3f; color: #fff; }
.animater-cutscene button:disabled { opacity: .4; cursor: default; }
.animater-cutscene .picker { display: flex; gap: 6px; align-items: center; padding: 7px 8px; border-bottom: 1px solid var(--line); }
.animater-cutscene .picker select { flex: 1; background: #15161a; color: var(--text); border: 1px solid var(--line); border-radius: 4px; padding: 4px 6px; font: inherit; }
.animater-cutscene .picker input { width: 140px; }
.animater-cutscene .empty { padding: 18px 12px; color: var(--dim); display: flex; gap: 12px; align-items: center; }
.animater-cutscene .tools { display: flex; gap: 6px; align-items: center; padding: 7px 8px; border-bottom: 1px solid var(--line); }
.animater-cutscene .tools label { color: var(--dim); }
.animater-cutscene .time { font-variant-numeric: tabular-nums; color: var(--gold); min-width: 92px; text-align: center; }
.animater-cutscene .grow { flex: 1; }
.animater-cutscene .picking { padding: 5px 10px; background: #6b4f2a; color: #fff; }
.animater-cutscene .board { display: flex; gap: 0; padding: 8px; overflow-x: auto; border-bottom: 1px solid var(--line); align-items: center; }
.animater-cutscene .card { flex: none; width: 150px; border: 2px solid #3a3c44; border-radius: 6px; background: #15161a; cursor: pointer; position: relative; overflow: hidden; }
.animater-cutscene .card:hover { border-color: #5a5c66; }
.animater-cutscene .card.sel { border-color: var(--cam); outline: none; }
.animater-cutscene .card .pic { position: relative; width: 146px; background-color: #000; background-repeat: no-repeat; overflow: hidden; }
.animater-cutscene .card .dot { position: absolute; width: 8px; height: 8px; margin: -4px 0 0 -4px; border-radius: 50%; background: var(--gold); border: 1px solid #000; }
.animater-cutscene .card .dot.hid { opacity: .3; }
.animater-cutscene .card .cap { padding: 3px 6px; font-size: 11px; color: var(--dim); display: flex; gap: 6px; align-items: center; white-space: nowrap; overflow: hidden; }
.animater-cutscene .card .cap span { overflow: hidden; text-overflow: ellipsis; flex: 1; }
.animater-cutscene .card .n { position: absolute; left: 5px; top: 4px; background: #000b; color: #fff; font-size: 11px; padding: 1px 6px; border-radius: 3px; z-index: 1; }
.animater-cutscene .card .wait { position: absolute; right: 5px; top: 4px; background: #e8e2d0; color: #222; font-size: 10px; padding: 1px 5px; border-radius: 3px; font-weight: 700; z-index: 1; }
.animater-cutscene .card.add { display: flex; align-items: center; justify-content: center; height: 104px; color: var(--gold); border-style: dashed; margin-left: 8px; }
.animater-cutscene .join { flex: none; width: 52px; text-align: center; color: var(--dim); font-size: 10px; cursor: pointer; line-height: 1.2; border-radius: 4px; padding: 3px 0; }
.animater-cutscene .join:hover { background: #2a2c33; color: var(--text); }
.animater-cutscene .join b { display: block; font-size: 15px; color: var(--gold); }
.animater-cutscene .shot { display: grid; grid-template-columns: 1.1fr 1fr 1.2fr; gap: 0 18px; padding: 8px 12px 10px; }
.animater-cutscene .grp h4 { margin: 2px 0 6px; font-size: 11px; letter-spacing: .06em; text-transform: uppercase; color: var(--gold); }
.animater-cutscene .grp .r { display: flex; gap: 6px; align-items: center; margin: 5px 0; flex-wrap: wrap; }
.animater-cutscene .grp .help { color: var(--dim); font-size: 11.5px; line-height: 1.35; }
.animater-cutscene .seg { display: inline-flex; border: 1px solid #45474f; border-radius: 6px; overflow: hidden; }
.animater-cutscene .seg button { border: 0; border-radius: 0; padding: 4px 9px; }
.animater-cutscene .seg button.on { background: #6b4f2a; color: #fff; }
.animater-cutscene input:not([type]), .animater-cutscene input[type="number"], .animater-cutscene select { background: #15161a; color: var(--text); border: 1px solid var(--line); border-radius: 4px; padding: 4px 6px; font: inherit; }
.animater-cutscene input.num { width: 44px; }
.animater-cutscene input.wide { flex: 1; min-width: 120px; }
.animater-cutscene input.who { width: 80px; }
.animater-cutscene .chip { display: inline-flex; gap: 5px; align-items: center; background: #2a2c33; border: 1px solid #45474f; border-radius: 10px; padding: 2px 8px; font-size: 11.5px; }
.animater-cutscene .chip i { cursor: pointer; font-style: normal; color: var(--dim); }
.animater-cutscene .chip i:hover { color: #fff; }
.animater-cutscene .chip select, .animater-cutscene .chip input:not([type]) { padding: 0 2px; font-size: 11px; border: 0; background: none; }
.animater-cutscene .chip input:not([type]) { width: 110px; border-bottom: 1px solid #45474f; }
`;

const num = (n) => (Number.isFinite(n) ? n : 0);
const secs = (n) => num(n).toFixed(1);
const tenth = (n) => Math.round(num(n) * 10) / 10;
const good = (n) => Number.isFinite(n);
// A src that is already encoded is decoded first so it is not encoded twice; one that can't be encoded (a lone
// surrogate) gives null, and the card goes without its picture.
function cssUrl(src) {
  let s = String(src);
  try { s = decodeURI(s); } catch { /* a bare % that is no escape: encode it as it is */ }
  try { return encodeURI(s).replace(/['()]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase()); } catch { return null; }
}
const baseName = (src) => String(src ?? '').split(/[\\/]/).pop();

// background-size / background-position showing the frame of `cam` cut out of a background that spans `rect`.
// The frame is screen.w/scale by screen.h/scale canvas px centred on the camera. CSS places a percentage position
// at p * (box - image), so the left edge of the frame inside the rect, over (rect.w - frame.w), is the x percentage.
export function cardPicture({ cam, screen, rect }) {
  if (![cam?.x, cam?.y, cam?.scale, screen?.w, screen?.h, rect?.x, rect?.y, rect?.w, rect?.h].every(good) || cam.scale <= 0 || screen.w <= 0 || screen.h <= 0 || rect.w <= 0 || rect.h <= 0) return null;
  const fw = screen.w / cam.scale;
  const fh = screen.h / cam.scale;
  const place = (edge, extent, frame) => (Math.abs(extent - frame) < 1e-9 ? 0 : (edge / (extent - frame)) * 100);
  const px = place(cam.x - fw / 2 - rect.x, rect.w, fw);
  const py = place(cam.y - fh / 2 - rect.y, rect.h, fh);
  const r = (n) => Math.round(n * 1000) / 1000;
  return { size: `${r((rect.w / fw) * 100)}% ${r((rect.h / fh) * 100)}%`, position: `${r(px)}% ${r(py)}%` };
}

function dotsHtml(cam, screen, tokens, state) {
  const fw = screen.w / cam.scale;
  const fh = screen.h / cam.scale;
  let out = '';
  for (const [id, s] of Object.entries(state || {})) {
    const w = tokens?.[id]?.w ?? 100;
    const h = tokens?.[id]?.h ?? 100;
    const u = (s.x + w / 2 - (cam.x - fw / 2)) / fw;
    const v = (s.y + h / 2 - (cam.y - fh / 2)) / fh;
    if (!good(u) || !good(v) || u < 0 || u > 1 || v < 0 || v > 1) continue;
    out += `<div class="dot${s.hidden ? ' hid' : ''}" style="left: ${Math.round(u * 1000) / 10}%; top: ${Math.round(v * 1000) / 10}%"></div>`;
  }
  return out;
}

function cardHtml(cs, i, { cur, scene, tokens, start }) {
  const sh = cs.shots[i];
  const screen = scene?.screen && scene.screen.w > 0 && scene.screen.h > 0 ? scene.screen : { w: 16, h: 9 };
  const cam = driftPose(sh, 1);
  let style = `aspect-ratio: ${num(screen.w)} / ${num(screen.h)};`;
  let dots = '';
  if (scene?.src && scene?.rect) {
    const pic = cardPicture({ cam, screen, rect: scene.rect });
    const url = pic && cssUrl(scene.src);
    if (url) style += ` background-image: url(${url}); background-size: ${pic.size}; background-position: ${pic.position};`;
  }
  if (start) dots = dotsHtml(cam, screen, tokens, endState(cs, start, i).tokens);
  const cap = sh.title ? `🅣 ${esc(sh.title)}` : sh.line ? `💬 ${esc(sh.line)}` : '…';
  return `<div class="card${i === cur ? ' sel' : ''}" data-act="shot" data-index="${i}"><div class="pic" style="${esc(style)}">${dots}</div>`
    + `<div class="n">${i + 1}</div>${sh.wait ? '<div class="wait">❚❚ wait</div>' : ''}<div class="cap"><span>${cap}</span>${tenth(sh.dur)}s</div></div>`;
}

function boardHtml(cs, ctx) {
  let out = '';
  cs.shots.forEach((sh, i) => {
    if (i > 0) out += `<div class="join" data-act="join" data-index="${i}" title="How the camera gets to shot ${i + 1}. Click to switch.">${sh.enter === 'cut' ? '<b>✂</b>Cut' : `<b>⟿</b>Glide ${tenth(sh.glide)}s`}</div>`;
    out += cardHtml(cs, i, ctx);
  });
  return `<div class="board">${out}<div class="card add" data-act="new-shot" title="Starts from your current view">+ New shot</div></div>`;
}

const seg = (act, opts, val) => `<span class="seg">${opts.map(([k, l]) => `<button data-act="${act}" data-v="${k}" class="${val === k ? 'on' : ''}">${l}</button>`).join('')}</span>`;

function shotHtml(cs, cur, tokens) {
  const sh = cs.shots[cur];
  const name = (id) => esc(tokens?.[id]?.name ?? id);
  const chips = [];
  for (const id of Object.keys(sh.show || {})) {
    chips.push(`<span class="chip">${sh.show[id] ? `👁 ${name(id)}${cur ? ' appears' : ' starts visible'}` : `🚫 ${name(id)}${cur ? ' vanishes' : ' starts hidden'}`}<i data-act="unshow" data-id="${esc(id)}">✕</i></span>`);
  }
  for (const id of Object.keys(sh.moves || {})) chips.push(`<span class="chip">♟ ${name(id)} walks<i data-act="unmove" data-id="${esc(id)}">✕</i></span>`);
  const fx = (sh.fx || []).map((f, k) => `<span class="chip">✦ <input data-field="fx-effect" data-index="${k}" value="${esc(f.effect)}" placeholder="Effect">${f.attach ? ` on ${name(f.attach)}` : ''}`
    + `<select data-act="fx-when" data-index="${k}">${['start', 'middle', 'end'].map((w) => `<option${f.when === w ? ' selected' : ''}>${w}</option>`).join('')}</select><i data-act="unfx" data-index="${k}">✕</i></span>`).join(' ');
  const gets = cur > 0
    ? `Gets here ${seg('enter', [['cut', '✂ Cut'], ['glide', '⟿ Glide']], sh.enter)}${sh.enter === 'glide' ? ` over <input class="num" type="number" step="0.5" min="0.5" data-field="glide" value="${tenth(sh.glide)}"> s` : ''}`
    : '<span class="help">First shot: players start here.</span>';
  const sound = sh.sound?.src
    ? `<span class="chip">🔊 ${esc(baseName(sh.sound.src))}<i data-act="clear-sound">✕</i></span>`
    : '<button data-act="pick-sound">🔊 Add sound…</button>';
  const last = cs.shots.length - 1;
  return `<div class="grp"><h4>Camera · shot ${cur + 1} of ${cs.shots.length}</h4>`
    + '<div class="help">Drag on the map to frame a new box, inside the frame too. Drag the frame’s edge or its label to slide it. Minimize this window to use the map as usual.</div>'
    + '<div class="r"><button data-act="myview">Use my view</button><button data-act="frametok">Frame a token…</button><button data-act="wide">Whole map</button></div>'
    + `<div class="r">${gets}</div>`
    + `<div class="r">During it ${seg('drift', [['none', 'Still'], ['in', 'Push in'], ['out', 'Pull out']], sh.drift)}</div></div>`
    + '<div class="grp"><h4>What happens</h4>'
    + `<div class="r">Lasts <input class="num" type="number" step="0.5" min="0.5" data-field="dur" value="${tenth(sh.dur)}"> s <label style="margin-left: 10px"><input type="checkbox" data-field="wait"${sh.wait ? ' checked' : ''}> Wait for me at the end</label></div>`
    + `<div class="r">${chips.join(' ') || '<span class="help">Drag a token on the map to walk it there. Click a token to make it appear or vanish.</span>'}</div>`
    + `<div class="r">${fx} <button data-act="add-fx">+ Effect</button></div></div>`
    + '<div class="grp"><h4>Words and sound</h4>'
    + `<div class="r"><input class="who" placeholder="Narrator" data-field="who" value="${esc(sh.who)}"><input class="wide" placeholder="What is said in this shot…" data-field="line" value="${esc(sh.line)}"></div>`
    + `<div class="r"><input class="wide" placeholder="Title card (optional)" data-field="title" value="${esc(sh.title)}">${sound}</div>`
    + `<div class="r"><button data-act="dup">⧉ Duplicate</button><button data-act="left"${cur > 0 ? '' : ' disabled'}>◀</button><button data-act="right"${cur < last ? '' : ' disabled'}>▶</button><button data-act="del-shot">Delete shot</button></div></div>`;
}

function pickerHtml(list, cs) {
  const opts = (list || []).map((c) => `<option value="${esc(c.id)}"${cs && c.id === cs.id ? ' selected' : ''}>${esc(c.name)}</option>`).join('');
  return `<div class="picker"><select data-act="pick">${opts}</select>`
    + (cs ? `<input data-field="name" value="${esc(cs.name)}" placeholder="Name">` : '')
    + '<button data-act="new" title="New cutscene">＋</button><button data-act="rename" title="Rename">✎</button><button data-act="delete-cutscene" title="Delete cutscene">🗑</button></div>';
}

export function cutscenePanelHtml({ list = [], cs = null, cur = 0, t = 0, tokens = {}, scene = null, start = null, playing = false, held = false, canUndo = false, picking = null } = {}) {
  const head = `<style>${CUTSCENE_CSS}</style>${pickerHtml(list, cs)}`;
  if (!cs) {
    return `<div class="animater-cutscene">${head}<div class="empty"><span>No cutscene on this scene yet.</span><button class="main" data-act="new">New cutscene</button></div></div>`;
  }
  const shots = cs.shots || [];
  const c = Math.min(Math.max(0, Math.floor(num(cur))), Math.max(0, shots.length - 1));
  const off = shots.length ? '' : ' disabled';
  const bar = '<div class="tools">'
    + `<button class="main" data-act="play"${off}>${held ? '▶ Continue' : playing ? '❚❚ Pause' : `▶ Play from shot ${c + 1}`}</button>`
    + `<button data-act="stop"${off}>■</button>`
    + `<span class="time">${secs(t)} / ${secs(shotsLength(shots))} s</span>`
    + `<button data-act="undo"${canUndo ? '' : ' disabled'}>↶ Undo</button>`
    + '<span class="grow"></span>'
    + `<label><input type="checkbox" data-act="keep"${cs.keepEnd ? ' checked' : ''}> Tokens stay where it ends</label>`
    + `<button class="main" data-act="present"${off}>Present to players</button>`
    + '</div>'
    + (picking ? `<div class="picking">${esc(picking === 'fx' ? 'Click the map to place the effect, or click a token to put it on them (Esc cancels)' : 'Click a token to frame the shot on it (Esc cancels)')}</div>` : '');
  if (!shots.length) {
    return `<div class="animater-cutscene">${head}${bar}<div class="empty"><button class="main" data-act="first-shot">＋ First shot (from your view)</button></div></div>`;
  }
  return `<div class="animater-cutscene">${head}${bar}${boardHtml({ ...cs, shots }, { cur: c, scene, tokens, start })}<div class="shot">${shotHtml({ ...cs, shots }, c, tokens)}</div></div>`;
}
