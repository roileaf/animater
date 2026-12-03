// The cutscene director window: what it looks like, written once and apart from the shell that drives it.
//
// Pure: this builds a string. No Foundry, no document, no listeners. The shell renders it inside an ApplicationV2
// window (Foundry draws the title bar) and hangs listeners on the data-act / data-kind attributes. Every item sits at a
// percentage of the cutscene's length, so the shell does no layout maths either.

// Takes are gone from the model; Task 2 rewrites this panel around shots.
const takesOf = () => [];

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const COLS = { camera: '#ff6a3d', token: '#c9a26b', effect: '#9a6ad6', line: '#4f8a9b', sound: '#5b8a4f', title: '#b0a070' };

export const CUTSCENE_CSS = `
.animater-cutscene { position: relative; --ink: #16171b; --panel: #1f2026f0; --line: #34363e; --text: #ddd; --dim: #9a9cab; --gold: #c9a26b; --rec: #e0413a; color: var(--text); font: 13px system-ui, sans-serif; background: var(--panel); }
.animater-cutscene button { background: #2a2c33; color: var(--text); border: 1px solid #45474f; border-radius: 6px; padding: 5px 11px; cursor: pointer; font: inherit; width: auto; line-height: normal; }
.animater-cutscene button:hover { border-color: #6b6e78; }
.animater-cutscene button.main { background: #6b4f2a; border-color: #a77b3f; color: #fff; }
.animater-cutscene button.recb { background: #4a1d1b; border-color: #8f2f2a; color: #ffd9d6; }
.animater-cutscene button.recb.on { background: var(--rec); color: #fff; }
.animater-cutscene .picker { display: flex; gap: 6px; align-items: center; padding: 7px 8px; border-bottom: 1px solid var(--line); }
.animater-cutscene .picker select { flex: 1; background: #15161a; color: var(--text); border: 1px solid var(--line); border-radius: 4px; padding: 4px 6px; font: inherit; }
.animater-cutscene .empty { padding: 18px 12px; color: var(--dim); display: flex; gap: 12px; align-items: center; }
.animater-cutscene .tools { display: flex; gap: 6px; align-items: center; padding: 7px 8px; border-bottom: 1px solid var(--line); position: relative; }
.animater-cutscene .time { font-variant-numeric: tabular-nums; color: var(--gold); min-width: 92px; text-align: center; }
.animater-cutscene .grow { flex: 1; }
.animater-cutscene .menu { position: absolute; top: 40px; background: #24262d; border: 1px solid #45474f; border-radius: 6px; padding: 4px; display: none; z-index: 9; box-shadow: 0 6px 18px #000a; }
.animater-cutscene .menu.open { display: block; }
.animater-cutscene .menu button { display: block; width: 100%; text-align: left; border: 0; background: none; padding: 6px 12px; }
.animater-cutscene .menu button:hover { background: #33363e; }
.animater-cutscene .rows { position: relative; }
.animater-cutscene .row { display: flex; height: 25px; border-bottom: 1px solid #2a2b31; }
.animater-cutscene .row.ruler { height: 18px; color: #777; font-size: 10px; border-bottom-color: var(--line); }
.animater-cutscene .lab { width: 110px; flex: none; display: flex; align-items: center; padding-left: 10px; color: var(--dim); font-size: 12px; box-sizing: border-box; border-right: 1px solid var(--line); white-space: nowrap; }
.animater-cutscene .lab.sub { padding-left: 28px; font-size: 11px; }
.animater-cutscene .lab.fold { cursor: pointer; }
.animater-cutscene .lab.fold:hover { color: var(--text); }
.animater-cutscene .lane { flex: 1; position: relative; }
.animater-cutscene .clip { position: absolute; top: 3px; height: 19px; border-radius: 4px; padding: 0 7px; display: flex; align-items: center; font-size: 11px; white-space: nowrap; overflow: hidden; cursor: grab; box-sizing: border-box; border: 1px solid #0006; color: #fff; }
.animater-cutscene .clip .grip { position: absolute; right: 0; top: 0; bottom: 0; width: 7px; cursor: ew-resize; }
.animater-cutscene .key { position: absolute; top: 6px; width: 11px; height: 11px; margin-left: -6px; transform: rotate(45deg); border-radius: 2px; cursor: grab; border: 1px solid #0008; }
.animater-cutscene .take { position: absolute; top: 4px; height: 17px; border-radius: 4px; cursor: grab; box-sizing: border-box; border: 1px solid; overflow: hidden; }
.animater-cutscene .take span { position: absolute; left: 5px; top: 1px; font-size: 10px; color: #fff; text-shadow: 0 1px 2px #000; white-space: nowrap; }
.animater-cutscene .tick { position: absolute; top: 3px; width: 1px; height: 9px; background: #fff8; }
.animater-cutscene .beat { position: absolute; top: 2px; width: 14px; height: 19px; margin-left: -7px; cursor: grab; display: flex; align-items: center; justify-content: center; background: #e8e2d0; color: #222; border-radius: 3px; font-size: 10px; font-weight: 700; }
.animater-cutscene .sel { outline: 2px solid #fff; }
.animater-cutscene .head { position: absolute; top: 0; bottom: 0; width: 2px; background: #ff6a3d; pointer-events: none; z-index: 2; }
.animater-cutscene .headlane { position: absolute; top: 0; bottom: 0; left: 110px; right: 0; pointer-events: none; }
.animater-cutscene .insp { padding: 7px 10px; border-top: 1px solid var(--line); color: var(--dim); min-height: 30px; display: flex; gap: 10px; align-items: center; flex-wrap: wrap; }
.animater-cutscene .insp input:not([type]), .animater-cutscene .insp input[type="number"], .animater-cutscene .insp select { background: #15161a; color: var(--text); border: 1px solid var(--line); border-radius: 4px; padding: 4px 6px; font: inherit; }
.animater-cutscene .insp input.long { width: 380px; }
.animater-cutscene .insp input[type="number"] { width: 64px; }
.animater-cutscene .insp .what { color: var(--gold); }
`;

const pct = (t, length) => `${Math.max(0, (t / length) * 100)}%`;
const baseName = (src) => String(src ?? '').split(/[\\/]/).pop();
const secs = (n) => (Number.isFinite(n) ? n : 0).toFixed(1);

function isSel(sel, kind, index, track, take) {
  if (!sel || sel.kind !== kind) return false;
  if (kind === 'take') return sel.track === track && sel.take === take;
  if (kind === 'token' && sel.track !== track) return false;
  return sel.index === index;
}

const attrs = (kind, index, track, take) =>
  `data-kind="${kind}"${index != null ? ` data-index="${index}"` : ''}${track != null ? ` data-track="${esc(track)}"` : ''}${take != null ? ` data-take="${take}"` : ''}`;

function handKeys(list, kind, track, cs, sel) {
  return (list || [])
    .map((k, index) => ({ k, index }))
    .filter(({ k }) => k.take == null)
    .map(({ k, index }) => `<div class="key${isSel(sel, kind, index, track) ? ' sel' : ''}" ${attrs(kind, index, track)} style="left: ${pct(k.t, cs.length)}; background: ${COLS[kind]}"></div>`)
    .join('');
}

function takeBars(list, kind, track, cs, sel) {
  return takesOf(list || [])
    .map((tk) => {
      const ticks = (list || [])
        .filter((k) => k.take === tk.take)
        .map((k) => `<div class="tick" style="left: ${tk.t1 > tk.t0 ? (k.t - tk.t0) / (tk.t1 - tk.t0) * 100 : 0}%"></div>`)
        .join('');
      const width = Math.max(0.5, (tk.t1 - tk.t0) / cs.length * 100);
      return `<div class="take${isSel(sel, 'take', null, track, tk.take) ? ' sel' : ''}" ${attrs('take', null, track, tk.take)} style="left: ${pct(tk.t0, cs.length)}; width: ${width}%; background: ${COLS[kind]}55; border-color: ${COLS[kind]}">${ticks}<span>take ${tk.take}</span></div>`;
    })
    .join('');
}

function clips(list, kind, label, cs, sel, color = COLS[kind]) {
  return (list || [])
    .map((c, index) => {
      const width = Math.max(1, (c.d || 0) / cs.length * 100);
      return `<div class="clip${isSel(sel, kind, index) ? ' sel' : ''}" ${attrs(kind, index)} style="left: ${pct(c.t, cs.length)}; width: ${width}%; background: ${color}">${esc(label(c))}<div class="grip" data-grip="1"></div></div>`;
    })
    .join('');
}

const row = (label, lane, { sub = false, fold = false, cls = '' } = {}) =>
  `<div class="row${cls}"><div class="lab${sub ? ' sub' : ''}${fold ? ' fold' : ''}"${fold ? ' data-act="fold"' : ''}>${label}</div><div class="lane">${lane}</div></div>`;

function ruler(length) {
  const n = Math.floor(length);
  let out = '';
  for (let s = 0; s <= n; s++) out += `<div style="position:absolute;left:${(s / length) * 100}%;top:2px;border-left:1px solid #444;padding-left:3px;height:13px">${s}s</div>`;
  return row('', out, { cls: ' ruler' });
}

function rowsHtml(cs, tokens, open, sel) {
  const ids = Object.keys(cs.tokens || {});
  const tokName = (id) => tokens?.[id]?.name ?? id;
  let out = ruler(cs.length);
  out += row('🎥 Camera', handKeys(cs.camera, 'camera', 'camera', cs, sel) + takeBars(cs.camera, 'camera', 'camera', cs, sel));
  out += row('⏸ Beats', (cs.beats || []).map((b, index) => `<div class="beat${isSel(sel, 'beat', index) ? ' sel' : ''}" ${attrs('beat', index)} style="left: ${pct(b.t, cs.length)}">❚❚</div>`).join(''));
  const folded = open ? '' : ids.map((id) => handKeys(cs.tokens[id], 'token', id, cs, sel)).join('');
  out += row(`${open ? '▾' : '▸'} ♟ Tokens`, folded, { fold: true });
  if (open) for (const id of ids) out += row(esc(tokName(id)), handKeys(cs.tokens[id], 'token', id, cs, sel) + takeBars(cs.tokens[id], 'token', id, cs, sel), { sub: true });
  out += row('✨ Effects', clips(cs.effects, 'effect', (e) => (e.effect || 'Effect') + (e.attach ? ` → ${tokName(e.attach)}` : ''), cs, sel));
  out += row('💬 Lines', clips(cs.lines, 'line', (l) => (l.who ? `${l.who}: ` : '') + (l.text || '…'), cs, sel) + clips(cs.titles, 'title', (l) => `🅣 ${l.text ?? ''}`, cs, sel));
  out += row('🔊 Sound', clips(cs.sounds, 'sound', (s) => baseName(s.src), cs, sel));
  return out;
}

const field = (label, name, value, long = false, placeholder = '') =>
  `<label>${esc(label)} <input value="${esc(value)}" data-field="${name}"${long ? ' class="long"' : ''}${placeholder ? ` placeholder="${esc(placeholder)}"` : ''}></label>`;
const what = (txt) => `<span class="what">${esc(txt)}</span>`;
const hint = (txt) => `<span>${esc(txt)}</span>`;

function inspectorHtml(cs, tokens, sel) {
  const tokName = (id) => tokens?.[id]?.name ?? id;
  const del = '<button data-act="delete" style="margin-left: auto">Delete</button>';
  if (!sel) {
    return what('Cutscene') + field('Name', 'name', cs.name)
      + `<label>Length (s) <input type="number" min="1" step="0.5" value="${esc(String(Math.round(cs.length * 10) / 10))}" data-field="length"></label>`
      + `<label><input type="checkbox" data-field="keepEnd"${cs.keepEnd ? ' checked' : ''}> Tokens stay where the cutscene leaves them</label>`
      + (cs.keepEnd ? '' : hint('(off: tokens are stand-ins and go back afterwards)'));
  }
  const list = { camera: cs.camera, beat: cs.beats, effect: cs.effects, line: cs.lines, title: cs.titles, sound: cs.sounds }[sel.kind] || (sel.kind === 'token' ? cs.tokens?.[sel.track] : null);
  const item = sel.kind === 'take' ? null : (list || [])[sel.index];
  let body = '';
  if (sel.kind === 'take') {
    const keys = sel.track === 'camera' ? cs.camera : cs.tokens?.[sel.track];
    const tk = takesOf(keys).find((x) => x.take === sel.take);
    const dur = tk ? tk.t1 - tk.t0 : 0;
    body = what(`Recorded take ${sel.take}: ${sel.track === 'camera' ? 'camera' : tokName(sel.track)}, ${secs(dur)} s`) + hint('Drag it to slide in time. Record over it to replace it.');
  } else if (!item) {
    return del;
  } else if (sel.kind === 'beat') {
    body = what(`Beat at ${secs(item.t)} s`) + hint('Playback holds here until you press Continue. Players see the scene held, with "…" in the top bar.');
  } else if (sel.kind === 'camera') {
    body = what(`Camera shot at ${secs(item.t)} s`) + hint('Pan the map, then + Add → Camera shot here at this time to replace it.');
  } else if (sel.kind === 'token') {
    body = what(`${tokName(sel.track)} mark at ${secs(item.t)} s`) + hint(item.hidden ? 'hidden until the next mark' : 'walks to this mark');
  } else if (sel.kind === 'line') {
    body = what('Line') + field('Speaker', 'who', item.who) + field('Text', 'text', item.text, true, 'New line…');
  } else if (sel.kind === 'title') {
    body = what('Title card') + field('Text', 'text', item.text, true);
  } else if (sel.kind === 'sound') {
    body = what('Sound') + field('Sound', 'src', item.src, true);
  } else if (sel.kind === 'effect') {
    body = what('Effect') + field('Effect', 'effect', item.effect, true) + hint(item.attach ? `follows ${tokName(item.attach)}` : 'placed on the map') + hint('(any Animater effect or recipe)');
  }
  return body + del;
}

function pickerHtml(list, cs) {
  const opts = (list || []).map((c) => `<option value="${esc(c.id)}"${cs && c.id === cs.id ? ' selected' : ''}>${esc(c.name)}</option>`).join('');
  return `<div class="picker"><select data-act="pick">${opts}</select>`
    + '<button data-act="new" title="New cutscene">＋</button><button data-act="rename" title="Rename">✎</button><button data-act="delete-cutscene" title="Delete cutscene">🗑</button></div>';
}

export function cutscenePanelHtml({ list = [], cs: given = null, t = 0, tokens = {}, open = true, sel = null, recording = false, held = false, playing = false } = {}) {
  const cs = given && { ...given, length: given.length > 0 && Number.isFinite(given.length) ? given.length : 16 };
  const head = `<style>${CUTSCENE_CSS}</style>${pickerHtml(list, cs)}`;
  if (!cs) {
    return `<div class="animater-cutscene">${head}<div class="empty"><span>No cutscene on this scene yet.</span><button class="main" data-act="new">New cutscene</button></div></div>`;
  }
  const bar = '<div class="tools">'
    + `<button class="recb${recording ? ' on' : ''}" data-act="record">${recording ? '■ Stop recording' : '● Record'}</button>`
    + `<button class="main" data-act="play">${held ? '▶ Continue' : playing && !recording ? '❚❚ Pause' : '▶ Play'}</button>`
    + '<button data-act="stop">■</button>'
    + `<span class="time">${secs(t)} / ${secs(cs.length)} s</span>`
    + '<button data-act="add">+ Add ▾</button>'
    + '<span class="grow"></span>'
    + '<button class="main" data-act="present">Present to players</button>'
    + '</div>'
    + '<div class="menu">'
    + '<button data-act="add-camera">🎥 Camera shot here</button><button data-act="add-beat">⏸ Beat (wait for me)</button><button data-act="add-effect">✨ Effect</button>'
    + '<button data-act="add-line">💬 Line</button><button data-act="add-title">🅣 Title card</button><button data-act="add-sound">🔊 Sound</button>'
    + '</div>';
  const rows = `<div class="rows">${rowsHtml(cs, tokens, open, sel)}<div class="headlane"><div class="head" style="left: ${Math.min(100, Math.max(0, t / cs.length * 100))}%"></div></div></div>`;
  return `<div class="animater-cutscene">${head}${bar}${rows}<div class="insp">${inspectorHtml(cs, tokens, sel)}</div></div>`;
}
