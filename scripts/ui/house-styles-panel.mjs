// The House styles window: beside the map while the Structures tab's Style mode is in hand.
//
// A style is one look for a whole place (engines/mapbuild/house-styles.mjs). The window holds which one is picked and
// any part changed from it; a click on the map lays it (shell/map-painting.mjs reads `choice()`). Ours, the GM's own,
// and the ones this scene already wears are three tabs over one grid; under it the six parts, each a row that opens
// onto its choices, with the GM's own pictures among them; then how long the place has stood, and the one button that
// dresses the whole map at once. One line of help; the rest behind the question mark.

import { HOUSE_STYLES, STYLE_PARTS, PART_NAMES, PART_CHOICES, PART_OWN_ART, NO_ROOF, FURNISH_PARTS, FURNISH_NAMES, FURNISH_CHOICES, cleanStyle, changedParts, partLabel, furnishLabel, ageWord } from '../engines/mapbuild/house-styles.mjs';
import { partSwatch, showSwatch, floorSwatchSoon } from './decor-brush-bar.mjs';
import { floated, movableByHead } from './float-panel.mjs';

const HELP = 'Pick a style, then click a building. Shift+click: one room\'s floor.';
const MORE = 'A style dresses what is already there: the walls\' material, the leaf in each doorway, the window in each opening, the roof (a building with none gets one) and the floor. Nothing is moved, so vision and doors stay as they were. Dress the whole map also lays every road drawn with the Paths tab again as the style\'s road. Change any part to make the style your own, and save it to keep it. Ctrl+Z takes back the last dressing.';

// The parts Forgotten Adventures has pieces for (fa-things.mjs faStructures).
const FA_PARTS = new Set(['walls', 'door', 'window']);

const all0 = (mine) => [...HOUSE_STYLES, ...(mine?.list?.() ?? [])];

/** What a part's swatch shows (pure): a painted picture where the part has one, else null and its colour. */
export const swatchKey = (part, value) => (value && typeof value === 'object' ? { url: value.cover, colour: '#5a5246' }
  : part === 'floor' ? { floor: String(value).split(':')[0], colour: PART_CHOICES.floor.find((c) => c.id === value)?.base ?? '#777' }
  : { part, id: value, colour: PART_CHOICES[part]?.find((c) => c.id === value)?.base ?? '#555' });

/**
 * Open the window. `ownArt` the GM's own pictures (shell/map-painting.mjs ownArtFor), `mine` their saved styles
 * `{ list(), save(style, name) }`, `counts()` how many buildings here wear each style, `onWhole(style, id)` dresses the
 * whole map, `onClose()` when the cross is clicked. Returns `{ el, choice(), refresh(), close() }`.
 * From the Plan view: `onPick(choice)` each time the style changes, `furnishThumb(part, id)` a picture of an FA piece in
 * that wood, stone or metal (or null), `start` the style to open on, and `words` { help, whole, wholeTitle } in place of
 * the Structures tab's.
 * `fa` Forgotten Adventures' walls, doors and windows where FA Nexus is on: `{ list(part) }` the pieces for walls, door
 * or window (null while still being read), `thumb(variant)` a picture to show, `take(piece)` fetches it, giving its address.
 */
export function openHouseStyles({ ownArt = null, mine = { list: () => [], save: () => {} }, counts = () => new Map(), onWhole = () => {}, onClose = () => {}, onPick = null, furnishThumb = null, start = null, words = {}, fa = null } = {}) {
  const begin = start ? all0(mine).find((s) => s.id === start.id) : null;
  let src = begin && String(begin.id).startsWith('mine') ? 'mine' : 'ours', picked = begin ?? HOUSE_STYLES[0], working = cleanStyle(start ?? picked), open = null, naming = false;
  const told = () => { if (onPick) onPick({ style: cleanStyle(working), styleId: changedParts(working, picked).length ? 'custom' : picked.id }); };
  const el = document.createElement('div'); el.id = 'an-house-styles'; el.className = 'an-house-styles';
  const make = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
  const swatch = (sw, part, value) => {
    const k = swatchKey(part, value);
    if (k.url) showSwatch(sw, k.url, k.colour);
    else if (k.floor) { sw.style.background = k.colour; floorSwatchSoon(sw, k.floor, k.colour); }
    else showSwatch(sw, k.id === NO_ROOF ? null : partSwatch(k.part, k.id), k.colour);
  };
  const all = () => all0(mine);
  // A furniture choice's swatch: an FA piece in that material where FA Nexus has one, else its colour.
  const fsw = (part, id) => {
    const sw = make('span', 'an-hs-sw'), url = furnishThumb?.(part, id), base = FURNISH_CHOICES[part].find((c) => c.id === id)?.base ?? '#666';
    sw.style.background = url ? `${base} center / contain no-repeat url("${url}")` : base;
    return sw;
  };
  const styleId = () => (changedParts(working, picked).length ? 'custom' : picked.id);
  // A style's card: its roof, the wall along the bottom with the door in it, its name, and how many buildings here wear it.
  const card = (s, n) => {
    const c = make('button', s.id === picked.id ? 'an-hs-card is-on' : 'an-hs-card'); c.type = 'button'; c.dataset.style = s.id; c.title = `${s.name}: ${STYLE_PARTS.map((p) => `${PART_NAMES[p]} ${partLabel(p, s[p])}`).join(' · ')}`;
    const pic = make('span', 'an-hs-pic');
    const roof = make('span', 'an-hs-roof'); swatch(roof, s.roof === NO_ROOF ? 'floor' : 'roof', s.roof === NO_ROOF ? s.floor : s.roof);
    const wall = make('span', 'an-hs-wall'); swatch(wall, 'walls', s.walls);
    const door = make('span', 'an-hs-door'); swatch(door, 'door', s.door);
    pic.append(roof, wall, door);
    if (n) pic.append(make('span', 'an-hs-used', `${n} here`));
    c.append(pic, make('span', 'an-hs-name', s.name));
    c.addEventListener('click', () => { picked = s; working = cleanStyle(s); open = null; naming = false; draw(); told(); });
    return c;
  };
  const chip = (part, value, label, on, fn) => {
    const t = make('button', on ? 'an-hs-chip is-on' : 'an-hs-chip'); t.type = 'button'; t.title = label;
    const sw = make('span', 'an-hs-sw'); swatch(sw, part, value);
    t.append(sw, make('span', '', label)); t.addEventListener('click', (e) => { e.stopPropagation(); fn(); }); return t;
  };
  // A part's choices, opened under its row: ours, then the GM's own pictures for it, then one to add.
  const choices = (part) => {
    const box = make('div', 'an-hs-pop');
    const take = (v) => { working = { ...working, [part]: v }; open = null; draw(); told(); };
    for (const c of PART_CHOICES[part]) box.append(chip(part, c.id, c.group ? `${c.label}` : c.label, working[part] === c.id, () => take(c.id)));
    const what = PART_OWN_ART[part];
    if (what && ownArt) {
      for (const it of ownArt.list(what) ?? []) box.append(chip(part, { cover: it.url }, it.name, working[part]?.cover === it.url, () => take({ cover: it.url, as: it.as, name: it.name })));
      const add = make('button', 'an-hs-chip an-hs-add'); add.type = 'button'; add.title = 'A picture of your own for this part';
      add.append(make('span', 'an-hs-sw', '+'), make('span', '', 'Your picture'));
      add.addEventListener('click', async (e) => { e.stopPropagation(); const it = await (ownArt.browser?.() ? ownArt.pick(what) : ownArt.file(what)); if (it) take({ cover: it.url, as: it.as, name: it.name }); });
      box.append(add);
    }
    if (FA_PARTS.has(part) && fa) box.append(...faChoices(part, take));
    return box;
  };
  // Forgotten Adventures' walls, doors or windows (FA Nexus, free ones only): a tab per kind, then its pieces. A pick is
  // fetched into the world first and laid as the GM's own picture would be.
  const faTab = {};
  const faChoices = (part, take) => {
    const items = fa.list(part);
    if (items === null) return [make('div', 'an-hs-fanote', 'Reading Forgotten Adventures\' pieces…')];
    if (!items?.length) return [];
    const groups = [...new Set(items.map((it) => it.group))], g = groups.includes(faTab[part]) ? faTab[part] : groups[0];
    const head = make('div', 'an-hs-fahead'); head.append(make('span', 'an-hs-fat', 'Forgotten Adventures'));
    for (const name of groups) {
      const b = make('button', name === g ? 'is-on' : '', name); b.type = 'button'; b.dataset.faGroup = name;
      b.addEventListener('click', (e) => { e.stopPropagation(); faTab[part] = name; draw(); });
      head.append(b);
    }
    const out = [head];
    for (const it of items.filter((x) => x.group === g)) {
      const name = `FA · ${it.name}`;
      const t = chip(part, { cover: fa.thumb(it.variant) }, it.name, working[part]?.name === name, async () => {
        if (t.disabled) return;
        t.disabled = true; t.classList.add('is-busy'); t.lastChild.textContent = 'Fetching…';
        const url = await fa.take(it).catch(() => null);
        if (url && el.isConnected) take({ cover: url, as: it.as, name });
        else { t.disabled = false; t.classList.remove('is-busy'); t.lastChild.textContent = it.name; if (!url && el.isConnected) fa.failed?.(it); }
      });
      t.classList.add('an-hs-fachip'); t.dataset.fa = it.key;
      // (A wall strip is a thin wall down the middle of a clear band: shown close. A door or window is a square piece: whole.)
      Object.assign(t.firstChild.style, part === 'walls' ? { backgroundSize: 'auto 320%' } : { backgroundSize: 'contain', backgroundRepeat: 'no-repeat', height: '34px' });
      out.push(t);
    }
    return out;
  };
  const draw = () => {
    el.replaceChildren();
    const head = make('header', 'an-hs-head'); head.append(make('span', 'an-hs-title', 'House styles'));
    const q = make('span', 'an-hs-q', '?'); q.title = MORE; head.append(q);
    const x = make('button', 'an-hs-x'); x.type = 'button'; x.title = 'Close'; x.setAttribute('aria-label', 'Close'); x.innerHTML = '<i class="fa-solid fa-xmark"></i>'; x.addEventListener('click', () => onClose()); head.append(x);
    el.append(head, make('div', 'an-hs-help', words.help ?? HELP));
    const here = counts(), mineNow = mine.list();
    const tabs = make('div', 'an-hs-tabs');
    for (const [k, label] of [['ours', 'Ours'], ['mine', mineNow.length ? `Mine (${mineNow.length})` : 'Mine'], ['map', 'In this map']]) {
      const b = make('button', src === k ? 'is-on' : '', label); b.type = 'button'; b.dataset.src = k; b.addEventListener('click', () => { src = k; draw(); }); tabs.append(b);
    }
    el.append(tabs);
    const grid = make('div', 'an-hs-grid');
    const list = src === 'ours' ? HOUSE_STYLES : src === 'mine' ? mineNow : all().filter((s) => here.get(s.id));
    for (const s of list) grid.append(card(s, here.get(s.id) ?? 0));
    if (!list.length) grid.append(make('div', 'an-hs-empty', src === 'mine' ? 'Change a part of any style and save it. It shows here.' : 'No building here wears a style yet.'));
    el.append(grid);
    // Mine to a file and back: kept past this world, or handed to another GM.
    if (src === 'mine' && (mine.toFile || mine.fromFile)) {
      const files = make('div', 'an-hs-files');
      if (mine.toFile) { const b = make('button', 'an-hs-btn', 'Save to file'); b.type = 'button'; b.dataset.file = 'save'; b.disabled = !mineNow.length; b.title = 'Keep your styles as a file, for another world or another GM'; b.addEventListener('click', () => mine.toFile()); files.append(b); }
      if (mine.fromFile) { const b = make('button', 'an-hs-btn', 'Load file'); b.type = 'button'; b.dataset.file = 'load'; b.title = 'Add the styles from a file saved here'; b.addEventListener('click', () => { void Promise.resolve(mine.fromFile()).then((added) => { if (added) draw(); }); }); files.append(b); }
      el.append(files);
    }
    const parts = make('div', 'an-hs-parts'), changed = changedParts(working, picked);
    const title = make('div', 'an-hs-ptitle'); title.append(make('span', '', picked.name), make('em', '', changed.length ? `${changed.length} changed` : ''));
    parts.append(title);
    for (const part of STYLE_PARTS) {
      const row = make('div', open === part ? 'an-hs-row is-open' : 'an-hs-row'); row.dataset.part = part; row.tabIndex = 0;
      const sw = make('span', 'an-hs-sw'); swatch(sw, part, working[part]);
      row.append(sw, make('span', 'an-hs-k', PART_NAMES[part]), make('span', changed.includes(part) ? 'an-hs-v is-changed' : 'an-hs-v', partLabel(part, working[part])), make('span', 'an-hs-chev', '▾'));
      row.addEventListener('click', () => { open = open === part ? null : part; draw(); });
      parts.append(row);
      if (open === part) parts.append(choices(part));
    }
    const age = make('label', 'an-hs-age'); age.append(make('span', '', 'Years on it'));
    const range = make('input'); range.type = 'range'; range.min = '0'; range.max = '1'; range.step = '0.05'; range.value = String(working.age);
    const said = make('b', '', ageWord(working.age));
    range.addEventListener('input', () => { working = { ...working, age: Number(range.value) }; said.textContent = ageWord(working.age); });
    range.addEventListener('change', () => { draw(); told(); });
    age.append(range, said); parts.append(age);
    // What the things in the rooms are made of: the variant of every FA piece laid (fa-things.mjs faVariant).
    parts.append(make('div', 'an-hs-ptitle an-hs-fhead', 'Furniture'));
    for (const part of FURNISH_PARTS) {
      const key = `f:${part}`, value = working.furnish[part];
      const row = make('div', open === key ? 'an-hs-row is-open' : 'an-hs-row'); row.dataset.furnish = part; row.tabIndex = 0;
      row.append(fsw(part, value), make('span', 'an-hs-k', FURNISH_NAMES[part]), make('span', changed.includes('furnish') && value !== picked.furnish?.[part] ? 'an-hs-v is-changed' : 'an-hs-v', furnishLabel(part, value)), make('span', 'an-hs-chev', '▾'));
      row.addEventListener('click', () => { open = open === key ? null : key; draw(); });
      parts.append(row);
      if (open === key) {
        const box = make('div', 'an-hs-pop');
        for (const c of FURNISH_CHOICES[part]) {
          const t = make('button', value === c.id ? 'an-hs-chip is-on' : 'an-hs-chip'); t.type = 'button'; t.title = c.label; t.dataset.value = c.id;
          t.append(fsw(part, c.id), make('span', '', c.label));
          t.addEventListener('click', (e) => { e.stopPropagation(); working = { ...working, furnish: { ...working.furnish, [part]: c.id } }; open = null; draw(); told(); });
          box.append(t);
        }
        parts.append(box);
      }
    }
    el.append(parts);
    const foot = make('div', 'an-hs-foot');
    if (naming) {
      const name = make('input', 'an-hs-namein'); name.type = 'text'; name.maxLength = 60; name.value = `My ${picked.name.toLowerCase()}`;
      const ok = make('button', 'an-hs-btn an-hs-main', 'Save'); ok.type = 'button';
      const no = make('button', 'an-hs-btn', 'Cancel'); no.type = 'button';
      const save = () => { const n = name.value.trim(); if (!n) return; const s = mine.save(working, n); naming = false; if (s) { picked = s; working = cleanStyle(s); src = 'mine'; } draw(); told(); };
      ok.addEventListener('click', save); no.addEventListener('click', () => { naming = false; draw(); });
      name.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') save(); if (e.key === 'Escape') { naming = false; draw(); } });
      foot.append(name, ok, no);
      queueMicrotask(() => { name.focus(); name.select(); });
    } else {
      const whole = make('button', 'an-hs-btn an-hs-main', words.whole ?? 'Dress the whole map'); whole.type = 'button'; whole.dataset.whole = '1';
      whole.title = words.wholeTitle ?? 'Every building on this level, and every road drawn with the Paths tab, in this style. Ctrl+Z takes it back.';
      whole.addEventListener('click', () => onWhole(cleanStyle(working), styleId()));
      foot.append(whole);
      if (changed.length) {
        const save = make('button', 'an-hs-btn', 'Save as mine'); save.type = 'button'; save.addEventListener('click', () => { naming = true; draw(); });
        const reset = make('button', 'an-hs-btn', 'Reset'); reset.type = 'button'; reset.title = 'Back to the style as it was'; reset.addEventListener('click', () => { working = cleanStyle(picked); draw(); told(); });
        foot.append(save, reset);
      }
    }
    el.append(foot);
  };
  // (A click anywhere else in the window closes an open list of choices.)
  el.addEventListener('click', (e) => { if (open && !e.target.closest('.an-hs-row, .an-hs-pop')) { open = null; draw(); } });
  // (Keys typed here are the window's, not the map's: the bar's number keys and Esc listen on the window.)
  el.addEventListener('keydown', (e) => e.stopPropagation());
  draw();
  floated(el, 'panel');
  movableByHead(el, '.an-hs-head', 'houseStyles');
  return {
    el,
    choice: () => ({ style: cleanStyle(working), styleId: styleId() }),
    refresh: () => { if (!naming && el.isConnected) draw(); },
    close: () => el.remove(),
  };
}
