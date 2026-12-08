// The Plan view's window: beside the map while the plan is in hand (shell/plan-view.mjs draws the plan itself).
//
// Plan or Painted at the top; the style the place is painted in (the House styles window opens from it); then the
// room that is picked: what it is, the things in it by name, and what can be added to it — Forgotten Adventures'
// pieces through FA Nexus where it is on (the ones that suit the room first, a search over all of them, and the other
// looks of each), else our own painted decorations. One line of help; the rest behind the question mark.

import { PLAN_KINDS, PLAN_KIND_IDS, styleOf, storeyOf, stairsOn, STOREY_NAMES, bunchOf, itemsUnder, MOST_LIFT } from '../engines/mapbuild/room-plan.mjs';
import { PART_CHOICES } from '../engines/mapbuild/house-styles.mjs';
import { ROOM_KINDS } from '../engines/mapbuild/furnish.mjs';
import { DECOR_KINDS } from '../engines/motion/decor-paint.mjs';
import { ROOM_FA, FA_CATEGORIES, faFind, faSearch, faLookName, faVariant } from '../engines/mapbuild/fa-things.mjs';
import { floated, movableByHead } from './float-panel.mjs';

const HELP = 'Drag a room to move it, its sides to size it, bare rock for a new one. Click a wall between rooms for a door; pick a room and click its outside wall for a window.';
const MORE = 'A wall between two rooms is a wall, a door or an open archway, a click each; drag a door along its wall. On a picked room, a click on an outside wall puts one of our windows in it, which players open and shut; click the window again for a door, once more to take it away, and drag either along the wall. The House styles button dresses the picked room\'s building, or every building when no room is picked. Drag a thing to move it inside its room; Delete takes away what is picked. Painted shows the map as it is painted from the plan: the walls with real doors, the floors, and the things in the rooms. Storey picks the floor you draw on: Upstairs and Cellar rooms stand over the ground rooms, which show dashed beneath; each storey is painted on one of the scene\'s Levels. Stairs up or down go in a square that has a room on both storeys; tokens walking onto them are asked to change level. A roof covers each building\'s top storey. Things can be piled: drop one on another and it goes on top, or + One on top puts another of it there; ▲ and ▼ lay it over or under. Shift+click picks several, and Group makes them one group, picked, dragged and turned together; double-click picks one thing in a group. Ctrl+Z takes back the last change.';

/** What a thing in a room is called in the window (pure). */
export const itemName = (it) => it.label || it.fa || DECOR_KINDS[it.what]?.label || it.what || 'Thing';

/**
 * The floors a room can be given (pure): its building's first (named), then every floor a style offers, then the GM's own
 * ground pictures, as [value, label] for the Floor list. `grounds` own-art items { url, name }.
 */
export function floorChoices(buildingFloor, grounds = []) {
  const name = (id) => { const c = PART_CHOICES.floor.find((x) => x.id === id); return c ? `${c.group} · ${c.label}` : id; };
  return [['', `As its building (${name(buildingFloor)})`], ...PART_CHOICES.floor.map((c) => [c.id, `${c.group} · ${c.label}`]), ...grounds.map((g) => [`own:${g.url}`, `Yours · ${g.name || g.url.split('/').pop()}`])];
}

/** Our decorations that suit a room (pure): what a room of its kind is furnished with, then a few that go anywhere. */
export const decorFor = (kind) => [...new Set([...(ROOM_KINDS[kind]?.items ?? []).map(([k]) => k), 'barrel', 'crate', 'sacks', 'candles', 'rug', 'bench'])].filter((k) => DECOR_KINDS[k]);

/**
 * Open the window. `view` the Plan view (shell/plan-view.mjs): `get()` its state `{ plan, sel, mode, busy, things,
 * faOn, styleName, newKind }`, `act` what the buttons do, `thumb(variant)` a picture of an FA piece.
 */
export function openPlanPanel(view) {
  const el = document.createElement('div'); el.id = 'an-plan-view'; el.className = 'an-plan-view';
  let query = '', cat = '', openLooks = null;
  const make = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
  const button = (cls, text, fn, title = '') => { const b = make('button', cls, text); b.type = 'button'; if (title) b.title = title; b.addEventListener('click', (e) => { e.stopPropagation(); fn(); }); return b; };
  const pic = (url, colour = '#4a4236') => { const s = make('span', 'an-pv-pic'); s.style.background = url ? `${colour} center / contain no-repeat url("${url}")` : colour; return s; };
  const select = (cls, list, value, fn) => {
    const s = make('select', cls);
    for (const [id, label] of list) { const o = make('option', '', label); o.value = id; if (id === value) o.selected = true; s.append(o); }
    s.addEventListener('change', () => fn(s.value));
    return s;
  };

  // A chip that adds an FA thing to the room: its picture in the style's materials, and its name.
  const faChip = (st, thing) => {
    const v = faVariant(thing, st.plan.style?.furnish ?? {});
    const c = button('an-pv-chip', '', () => view.act.addItem({ fa: thing.name }), `${thing.name} · ${thing.variants.length} look${thing.variants.length === 1 ? '' : 's'}`);
    c.append(pic(view.thumb(v)), make('span', '', thing.name));
    return c;
  };

  const roomPart = (st, room) => {
    const box = make('section', 'an-pv-room');
    const head = make('div', 'an-pv-row');
    head.append(make('span', 'an-pv-k', 'Room'), select('an-pv-kind', PLAN_KIND_IDS.map((k) => [k, PLAN_KINDS[k].label]), room.kind, (k) => view.act.kind(k)));
    head.append(button('an-pv-btn', 'Furnish afresh', () => view.act.refurnish(), 'Take out what is in it and furnish it again for what it is'), button('an-pv-btn an-pv-warn', '', () => view.act.removeRoom(), 'Take this room away'));
    head.lastChild.innerHTML = '<i class="fa-solid fa-trash"></i>';
    box.append(head);
    // Its floor: its building's unless one is picked for it here (a floor we paint, or a ground picture of the GM's).
    const floorRow = make('div', 'an-pv-row');
    floorRow.append(make('span', 'an-pv-k', 'Floor'), select('an-pv-floor', floorChoices(styleOf(st.plan, room).floor, st.grounds ?? []), room.floorImage ? `own:${room.floorImage}` : room.floor ?? '', (v) => view.act.floor(v)));
    box.append(floorRow);
    // Piles and groups: what the picked things can be made (room-plan.mjs). Shift+click picks more.
    const ids = st.sel?.items ?? (st.sel?.item ? [st.sel.item] : []), first = room.items.find((x) => x.id === st.sel?.item);
    const sizeOf = (it, r) => { const p = view.pieceOf(it, r); return p ? [p.w, p.h] : null; };
    const wholeBunch = first?.bunch && bunchOf(room, first.bunch).every((x) => ids.includes(x.id)) && ids.length === bunchOf(room, first.bunch).length;
    if (ids.length) {
      const pile = make('div', 'an-pv-row an-pv-pile');
      const b = (text, on, fn, title, key) => { const x = button('an-pv-btn', text, fn, title); x.disabled = !on; x.dataset.act = key; pile.append(x); };
      b('Group', ids.length > 1 && !wholeBunch, () => view.act.group(), 'Make the picked things one group: picked, moved and turned together (Shift+click picks more)', 'group');
      b('Ungroup', !!wholeBunch, () => view.act.ungroup(), 'Let the group go: its things are picked one by one again', 'ungroup');
      if (ids.length > 1) b('⟳ Turn', true, () => view.act.turn(), 'Turn them a quarter together, round their middle', 'turn');
      b('+ One on top', ids.length === 1, () => view.act.oneOnTop(), 'Put another of it on top, a little askew, for a pile', 'ontop');
      b('▲', ids.length === 1 && (first?.lift ?? 0) < MOST_LIFT, () => view.act.lift(1), 'Lay it over what it is on', 'up');
      b('▼', ids.length === 1 && (first?.lift ?? 0) > 0, () => view.act.lift(-1), 'Lay it under', 'down');
      box.append(pile);
    }
    // The things in it, by name, a group as a heading with its things under it (the top of a pile first); the picked one
    // opens onto its other looks.
    const list = make('div', 'an-pv-things');
    if (!room.items.length) list.append(make('div', 'an-pv-empty', 'Nothing in it yet. Add something below.'));
    const bunches = [...new Set(room.items.map((it) => it.bunch).filter(Boolean))];
    const order = [...bunches.flatMap((bn) => [{ head: bn }, ...[...bunchOf(room, bn)].sort((p, q) => (q.lift ?? 0) - (p.lift ?? 0))]), ...room.items.filter((it) => !it.bunch)];
    for (const it of order) {
      if (it.head) {
        const mine = bunchOf(room, it.head), names = [...new Set(mine.map(itemName))], all = mine.every((x) => ids.includes(x.id));
        const head = make('div', all ? 'an-pv-thing an-pv-bunch is-on' : 'an-pv-thing an-pv-bunch');
        head.append(make('span', 'an-pv-tname', `▾ ${names.length === 1 ? `Pile of ${names[0].toLowerCase()}` : 'Group'}`), make('em', '', `${mine.length} things`));
        head.addEventListener('click', (e) => { view.act.select(room.id, mine[0].id, { more: e.shiftKey }); openLooks = null; });
        list.append(head);
        continue;
      }
      const on = ids.includes(it.id), row = make('div', `an-pv-thing${on ? ' is-on' : ''}${it.bunch ? ' an-pv-member' : ''}`); row.dataset.item = it.id;
      const piece = view.pieceOf(it, room), under = itemsUnder(room, it, sizeOf).sort((p, q) => (q.lift ?? 0) - (p.lift ?? 0) || !!DECOR_KINDS[p.what]?.flat - !!DECOR_KINDS[q.what]?.flat || (q.what === it.what && (q.fa ?? '') === (it.fa ?? '')) - (p.what === it.what && (p.fa ?? '') === (it.fa ?? '')))[0];
      row.append(piece ? pic(view.thumb(piece.variant)) : pic(null, '#6a5a44'), make('span', 'an-pv-tname', itemName(it)));
      if (under) row.append(make('span', 'an-pv-on', `on ${itemName(under)}`));
      if (piece) row.append(make('em', '', faLookName(piece.key)));
      row.addEventListener('click', (e) => { view.act.select(room.id, it.id, { more: e.shiftKey, single: !!it.bunch && !e.shiftKey }); openLooks = null; });
      if (on && ids.length === 1) {
        row.append(button('an-pv-ico', '⟳', () => view.act.turn(), 'Turn it a quarter'));
        if (piece) row.append(button('an-pv-ico', '◐', () => { openLooks = openLooks === it.id ? null : it.id; draw(); }, 'Other looks'));
        row.append(button('an-pv-ico an-pv-warn', '✕', () => view.act.removeItem(), 'Take it out'));
      }
      list.append(row);
      if (on && piece && openLooks === it.id) {
        const thing = faFind(st.things, it.fa ?? piece.name), looks = make('div', 'an-pv-looks');
        for (const v of thing?.variants ?? []) {
          const c = button(v.key === piece.key ? 'an-pv-chip is-on' : 'an-pv-chip', '', () => { view.act.item({ look: v.key }); openLooks = null; }, faLookName(v.key));
          c.append(pic(view.thumb(v)), make('span', '', faLookName(v.key))); looks.append(c);
        }
        list.append(looks);
      }
    }
    box.append(list);
    // What can be added: FA's pieces (the room's own first, then a search), or our decorations.
    const add = make('div', 'an-pv-add'); add.append(make('div', 'an-pv-sub', 'Add to this room'));
    if (st.faOn && st.things.length) {
      const sugg = make('div', 'an-pv-chips');
      for (const name of ROOM_FA[room.kind] ?? []) { const t = faFind(st.things, name); if (t) sugg.append(faChip(st, t)); }
      add.append(sugg);
      const find = make('div', 'an-pv-row');
      const q = make('input', 'an-pv-q'); q.type = 'search'; q.placeholder = `Search ${st.things.length.toLocaleString()} FA things`; q.value = query;
      q.addEventListener('input', () => { query = q.value; drawResults(); });
      q.addEventListener('keydown', (e) => e.stopPropagation());
      find.append(q, select('an-pv-cat', [['', 'All'], ...FA_CATEGORIES], cat, (v) => { cat = v; drawResults(); }));
      add.append(find);
      const results = make('div', 'an-pv-chips an-pv-results');
      const drawResults = () => {
        results.replaceChildren();
        if (!query.trim() && !cat) return;
        const { list: found, more } = faSearch(st.things, query, { cat: cat || null, limit: 30 });
        for (const t of found) results.append(faChip(st, t));
        if (!found.length) results.append(make('div', 'an-pv-empty', 'Nothing by that name.'));
        if (more) results.append(make('div', 'an-pv-empty', `${more} more: say more of the name.`));
      };
      add.append(results); drawResults();
    } else {
      const ours = make('div', 'an-pv-chips');
      for (const k of decorFor(room.kind)) { const c = button('an-pv-chip', '', () => view.act.addItem({ what: k }), DECOR_KINDS[k].label); c.append(pic(null, '#6a5a44'), make('span', '', DECOR_KINDS[k].label)); ours.append(c); }
      add.append(ours);
      add.append(make('div', 'an-pv-hint', st.faOn ? 'Fetching FA Nexus\'s list…' : 'Turn on FA Nexus to furnish rooms with Forgotten Adventures\' pieces.'));
    }
    box.append(add);
    return box;
  };

  const draw = () => {
    const st = view.get();
    el.replaceChildren();
    const head = make('header', 'an-pv-head'); head.append(make('span', 'an-pv-title', 'Plan view'));
    const q = make('span', 'an-pv-qm', '?'); q.title = MORE; head.append(q);
    const x = button('an-pv-x', '', () => view.act.close(), 'Close'); x.innerHTML = '<i class="fa-solid fa-xmark"></i>'; head.append(x);
    el.append(head);
    const sw = make('div', 'an-pv-switch');
    for (const [m, label] of [['plan', 'Plan'], ['painted', 'Painted']]) { const b = button(st.mode === m ? 'is-on' : '', label, () => view.act.mode(m)); b.dataset.mode = m; sw.append(b); }
    el.append(sw, make('div', st.step ? 'an-pv-help is-busy' : 'an-pv-help', st.step ?? (st.busy ? 'Painting…' : HELP)));
    const tools = make('div', 'an-pv-row an-pv-tools');
    const style = button('an-pv-btn an-pv-style', '', () => view.act.style(), 'The House styles window: walls, doors, floor, years, and what the furniture is made of');
    style.append(make('i', 'fa-solid fa-palette'), make('span', '', ` ${st.styleName}`));
    tools.append(style, button('an-pv-btn', 'Undo', () => view.act.undo(), 'Ctrl+Z'), button('an-pv-btn an-pv-main', st.dirty ? 'Paint it' : 'Painted', () => view.act.paint(), 'Paint the map from the plan'));
    el.append(tools);
    const opts = make('div', 'an-pv-row');
    opts.append(make('span', 'an-pv-k', 'New rooms'), select('an-pv-newkind', PLAN_KIND_IDS.map((k) => [k, PLAN_KINDS[k].label]), st.newKind, (k) => view.act.newKind(k)));
    if (st.faOn) {
      const lab = make('label', 'an-pv-fa'), box = make('input'); box.type = 'checkbox'; box.checked = st.plan.fa;
      box.addEventListener('change', () => view.act.useFa(box.checked));
      lab.append(box, make('span', '', 'FA pieces')); lab.title = 'Lay the things in the rooms as Forgotten Adventures\' pieces (else our own painted ones)'; opts.append(lab);
    }
    {
      // Whether what it paints can be smashed: doors, glass windows, the things in the rooms (fire-lights.mjs withBreakable).
      const lab = make('label', 'an-pv-fa an-pv-break'), box = make('input'); box.type = 'checkbox'; box.checked = st.plan.breakable === true;
      box.addEventListener('change', () => view.act.useBreak(box.checked));
      lab.append(box, make('span', '', 'Can break')); lab.title = 'On: its doors, glass windows and the things in the rooms can be smashed, as breakable props are (turned on for this scene with it). Off: nothing it paints breaks.'; opts.append(lab);
    }
    el.append(opts);
    // Which storey is drawn on, and stairs between them (room-plan.mjs storeys).
    const floors = make('div', 'an-pv-row an-pv-storeys');
    const seg = make('div', 'an-pv-seg');
    for (const n of [-1, 0, 1]) {
      const count = st.plan.rooms.filter((r) => storeyOf(r) === n).length;
      const b = button(st.storey === n ? 'is-on' : '', STOREY_NAMES[n], () => view.act.storey(n), n ? `${count} room${count === 1 ? '' : 's'} ${n === 1 ? 'upstairs' : 'in the cellar'}` : 'The ground storey');
      b.dataset.storey = String(n);
      if (n && count) b.append(make('em', '', ` ${count}`));
      seg.append(b);
    }
    floors.append(make('span', 'an-pv-k', 'Storey'), seg);
    el.append(floors);
    const stairRow = make('div', 'an-pv-row an-pv-stairs');
    const dirs = st.storey === 0 ? ['up', 'down'] : st.storey === 1 ? ['down'] : ['up'];
    for (const d of dirs) {
      const b = button(st.placing === d ? 'an-pv-btn is-on' : 'an-pv-btn', d === 'up' ? '+ Stairs up' : '+ Stairs down', () => view.act.stairs(d), st.placing === d ? 'Click a square on the map for them (again to stop)' : 'Then click a square that has a room on both storeys');
      b.dataset.stairs = d; stairRow.append(b);
    }
    const n = stairsOn(st.plan, st.storey).length;
    if (n) stairRow.append(make('span', 'an-pv-k', `${n} stair${n === 1 ? '' : 's'} on this storey`));
    el.append(stairRow);
    const stairs = (st.plan.stairs ?? []).find((x) => x.id === st.sel?.stairs);
    if (stairs) {
      const box = make('section', 'an-pv-room an-pv-stairsel'), row = make('div', 'an-pv-row');
      row.append(make('span', 'an-pv-k', stairs.to === 1 ? 'Stairs: ground ↔ upstairs' : 'Stairs: ground ↔ cellar'), button('an-pv-btn', '⟳ Turn', () => view.act.turnStairs(), 'Turn them a quarter: which way they rise'), button('an-pv-btn', stairs.len === 2 ? '1 square' : '2 squares', () => view.act.lengthStairs(), stairs.len === 2 ? 'Make them a square long again' : 'Make them a long flight, two squares in a row'), button('an-pv-btn an-pv-warn', '', () => view.act.removeStairs(), 'Take the stairs away'));
      row.lastChild.innerHTML = '<i class="fa-solid fa-trash"></i>';
      box.append(row, make('div', 'an-pv-hint', 'Drag them to another square with rooms on both storeys.'));
      el.append(box);
      return;
    }
    // A map painted by hand: its walls offered as the plan's rooms; and, once painted from them, given back on asking.
    if (st.found && !st.plan.rooms.length) {
      const n = st.found.plan.rooms.length, b = Object.keys(st.found.plan.groups).length, read = make('section', 'an-pv-read');
      read.append(make('div', '', `Your painted walls close off ${n} room${n === 1 ? '' : 's'} in ${b} building${b === 1 ? '' : 's'}.`), button('an-pv-btn an-pv-main', 'Read them as the plan', () => view.act.readMap(), 'Make the plan from the walls you painted: painting it puts the plan in their place, and you can give them back'));
      if (st.found.left) read.append(make('div', 'an-pv-k', `${st.found.left} closed space${st.found.left === 1 ? '' : 's'} could not be made rooms, and stay as painted.`));
      el.append(read);
    }
    if (st.taken) { const back = button('an-pv-btn an-pv-back', ' Give back my painted walls', () => view.act.giveBack(), 'Take away what the plan painted and put back the walls you painted yourself'); back.prepend(make('i', 'fa-solid fa-rotate-left')); el.append(back); }
    const room = st.plan.rooms.find((r) => r.id === st.sel?.room);
    if (room) el.append(roomPart(st, room));
    else el.append(make('div', 'an-pv-empty an-pv-none', st.placing ? 'Click a square for the stairs.' : st.storey && !st.plan.rooms.some((r) => storeyOf(r) === st.storey) ? `No rooms ${st.storey === 1 ? 'upstairs' : 'in the cellar'} yet: drag over a ground room to draw one.` : st.plan.rooms.length ? 'Click a room to see what is in it.' : 'No rooms yet: drag on the map to draw the first.'));
  };
  el.addEventListener('keydown', (e) => e.stopPropagation());
  draw();
  floated(el, 'panel');
  movableByHead(el, '.an-pv-head', 'planView');
  return { el, refresh: () => { if (el.isConnected) draw(); }, close: () => el.remove() };
}
