// The light look picker (a light's or a token's configuration → Animation Type → Browse): Animater's looks as pictures of this map, under
// this light, in its colour. The one pointed at moves, with somebody walking through it if it can react; a click tries it on
// the light (Foundry's own preview, on this screen only), Use it keeps it in the light's window, Cancel puts back what was
// there. Foundry's own animations stay in the list beside it. Mock approved by Roi, 2026-12-11.

import { LOOK_TILES, createLookTiles, tileReach, tileSpan } from '../engines/lighting/light-look-tiles.mjs';
import { SQUARE, facing } from '../engines/lighting/light-looks.mjs';
import { walkOf } from '../engines/lighting/light-reactions.mjs';

const ID = 'animater', COLUMNS = 3;
export const ABOUT = Object.freeze({
  torches: 'Torches in pairs down a hall. They can catch two by two ahead of whoever walks in, and close a ring at the end.',
  candles: 'A group of candles. Their flames can bow as somebody passes.',
  rune: 'A circle of runes and a star. It can sleep until somebody steps inside.',
  holy: 'Warm shafts falling on one spot.',
  portal: 'A swirl pulling into a dark heart.',
  witch: 'Ragged rings of violet rolling outward.',
  ghost: 'A drifting wisp. It can back away from whoever comes near.',
  fairy: "Small lights wandering about. They can scatter out of a creature's way.",
  eyes: 'Pairs of eyes in the dark. They can follow a creature, and shut when it comes close.',
  heart: 'Veins that beat. The beat can quicken as somebody comes near.',
  stars: 'A ring of stars, joined into constellations.',
  prism: 'White light split into slow beams of colour.',
  veils: 'Curtains of green and violet, like northern lights.',
  water: 'Light off moving water.',
  gleam: 'Glints off gold, here and there.',
  mist: 'Banks of lit mist rolling through.',
  scanner: 'A line sweeping a lane. It can turn red and mark whoever it crosses.',
  radar: 'A sweep over a round screen, with echoes.',
  dome: 'A shield of hexagons. Crossing its edge can ripple it.',
  coil: 'Arcs leaping from the middle. One can reach for whoever is near.',
  reactor: 'A blue core, its rings turning.',
  circuit: 'Pulses running along tracks in the floor.',
  beacon: 'One turning beam.',
  runway: 'Two rows of lamps. They can wake around whoever walks along them.',
  patrol: 'Red and blue, taking turns.',
  weld: 'A welder at work: bright spells, then dark.',
  ball: 'Spots of colour turning round the room.',
  tube: 'A long tube that stutters, drops out and strikes again.',
  strobe: 'Two hard flashes, then dark.',
  tendrils: 'Dark arms creeping out over the floor, feeling about and drawing back.',
  eclipse: 'A black disc with a burning ring round its rim, in deep shade.',
  rot: 'Dark veins cracking across the ground, swelling and drawing in.',
  rift: 'A ragged tear with far stars inside it. Rotation turns it.',
  ink: 'Clouds of dark curling and folding into each other.',
  darkEyes: 'Pitch black, with eyes opening, looking about and blinking.',
  swarm: 'A dim cloud with bats wheeling inside it. Intensity sets how many.',
  blackout: 'The power stutters off, stays dark a while, and flickers back.',
  neon: 'A sign along a wall, with one letter working loose.',
  sparking: 'Nearly dead, then it snaps and throws sparks.',
});
// What is said of a look; of one on a light that never reacts (a token's), only what it is.
export const aboutLook = (look, heeds = true) => (heeds || !LOOK_TILES.find((i) => i.look === look)?.reacts ? ABOUT[look] : ABOUT[look].slice(0, ABOUT[look].indexOf('. ') + 1));
const tileOf = (type) => LOOK_TILES.find((i) => i.type === type) ?? null;

// The looks a search finds (pure): every word in its name or what is said of it, of one kind or all.
export function findLooks(text = '', kind = '', heeds = true, dark = false) {
  const words = String(text).toLowerCase().split(/\s+/).filter(Boolean);
  return LOOK_TILES.filter((i) => i.dark === dark && (!kind || i.kind === kind) && words.every((w) => `${i.label} ${aboutLook(i.look, heeds)}`.toLowerCase().includes(w)));
}

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const tileHTML = (i, chosen, heeds) => `<button type="button" class="an-look-tile" data-look-type="${i.type}" aria-pressed="${i.type === chosen}"><canvas width="264" height="198"></canvas>${i.reacts && heeds ? '<i class="fa-solid fa-shoe-prints" role="img" aria-label="Can react to creatures" data-tooltip="Can react to creatures"></i>' : ''}<span>${esc(i.label)}</span></button>`;
export function gridHTML({ text = '', kind = '', chosen = '', heeds = true, dark = false } = {}) {
  const found = findLooks(text, kind, heeds, dark);
  if (!found.length) return '<p class="an-look-none">No look matches that.</p>';
  return [['fantasy', 'Fantasy'], ['sci', 'Sci-fi and modern']].map(([k, title]) => {
    const own = found.filter((i) => i.kind === k);
    return own.length ? `${kind ? '' : `<h3>${title}</h3>`}<div class="an-look-tiles">${own.map((i) => tileHTML(i, chosen, heeds)).join('')}</div>` : '';
  }).join('');
}
const aboutHTML = (type, heeds) => { const i = tileOf(type); return i ? `<b>${esc(i.label)}</b><span>${esc(aboutLook(i.look, heeds))}</span>` : "<b>None of Animater's looks yet</b><span>Point at one to see it move. Click it to try it on your light.</span>"; };
const bodyHTML = (type, heeds, dark) => `<div class="an-looks">
    <div class="an-look-find"><input type="search" data-look-search placeholder="Search" aria-label="Search looks"><div class="an-look-kinds" role="group" aria-label="Kind">${[['', 'All'], ['fantasy', 'Fantasy'], ['sci', 'Sci-fi']].map(([k, l]) => `<button type="button" data-look-kind="${k}" aria-pressed="${k === ''}">${l}</button>`).join('')}</div></div>
    <div class="an-look-grid">${gridHTML({ chosen: type, heeds, dark })}</div>
    <footer class="an-look-foot"><p aria-live="polite">${aboutHTML(type, heeds)}</p><button type="button" data-look-cancel>Cancel</button><button type="button" class="an-look-use" data-look-use${tileOf(type) ? '' : ' disabled'}>Use it</button></footer>
  </div>`;

// Where a window keeps its light's fields: a placed light's under "config", a token's under "light".
const fieldsOf = (root) => (root?.querySelector?.('[name="light.animation.type"]') ? 'light' : 'config');
const typeField = (root) => root?.querySelector?.(`[name="${fieldsOf(root)}.animation.type"]`) ?? null;
// Whether its list has Animater's looks, and whether they are darkness looks: a light turned into darkness has another list.
const hasLooks = (field) => [...(field?.options ?? [])].some((o) => tileOf(o.value));
const darkList = (field) => [...(field?.options ?? [])].some((o) => tileOf(o.value)?.dark);
// What the light's window says of its light now (its fields, saved or not), falling back to the light as it is kept.
// `at`: where a token's light stands, { x, y, extra } px, `extra` how far from its middle its reach is counted.
export function readLight(root, doc, at = null) {
  const part = fieldsOf(root), kept = doc?.[part === 'light' || doc?.light ? 'light' : 'config'];
  const field = (name) => root?.querySelector?.(`[name="${name}"]`)?.value, own = (name) => field(`${part}.${name}`), or = (a, b) => (a === undefined || a === '' ? b : a), flags = doc?.flags?.[ID] ?? {};
  const color = own('color') ?? kept?.color ?? null, hex = /^#[0-9a-f]{6}$/i.test(String(color?.css ?? color)) ? parseInt(String(color?.css ?? color).slice(1), 16) : null;
  return {
    type: own('animation.type') ?? kept?.animation?.type ?? '', color: hex,
    x: Number(at?.x ?? or(field('x'), doc?.x)) || 0, y: Number(at?.y ?? or(field('y'), doc?.y)) || 0, extra: Number(at?.extra) || 0, rotation: Number(or(field('rotation'), doc?.rotation)) || 0,
    reach: Math.max(Number(or(own('dim'), kept?.dim)) || 0, Number(or(own('bright'), kept?.bright)) || 0),
    size: or(field(`flags.${ID}.flameSize`), flags.flameSize),
    walk: walkOf({ walkRows: or(field(`flags.${ID}.walkRows`), flags.walkRows), walkWidth: or(field(`flags.${ID}.walkWidth`), flags.walkWidth), walkRing: field(`flags.${ID}.walkRing`) ?? flags.walkRing }),
  };
}

function pickerWindow(ApplicationV2) {
  return class AnimaterLightLooks extends ApplicationV2 {
    static DEFAULT_OPTIONS = {
      id: `${ID}-light-looks`, classes: ['animater', 'animater-light-looks'],
      window: { title: 'Light looks', icon: 'fa-solid fa-lightbulb', resizable: true }, position: { width: 490, height: 640 },
    };
    constructor(light, asks, options) { super(options); this.light = light; this.asks = asks; this.dark = darkList(typeField(light.element)); this.heeds = asks.heeds !== false && !this.dark; this.before = this.read().type; this.kind = ''; this.text = ''; this.queue = []; }
    get title() { return this.dark ? 'Darkness looks' : 'Light looks'; }
    // The light's own window may draw itself again (Reset): its fields are looked up each time.
    read() { return readLight(this.light.element, this.light.document ?? this.light.token, this.asks.at?.()); }
    async _renderHTML() { return bodyHTML(this.read().type, this.heeds, this.dark); }
    _replaceHTML(html, content) { content.innerHTML = html; }
    _onRender(context, options) {
      super._onRender?.(context, options);
      if (this._wired) return;
      this._wired = true;
      const root = this.element, grid = root.querySelector('.an-look-grid'), tile = (event) => event.target.closest?.('.an-look-tile');
      try { this.tiles = createLookTiles(); } catch (error) { console.warn('Animater | no pictures of the light looks', error); }
      root.addEventListener('click', (event) => {
        const picked = tile(event), kind = event.target.closest?.('[data-look-kind]');
        if (picked) this.choose(picked.dataset.lookType);
        else if (kind) { this.kind = kind.dataset.lookKind; for (const b of root.querySelectorAll('[data-look-kind]')) b.setAttribute('aria-pressed', String(b === kind)); this.list(); grid.scrollTop = 0; }
        else if (event.target.closest?.('[data-look-use]')) this.keep();
        else if (event.target.closest?.('[data-look-cancel]')) void this.close();
      });
      root.addEventListener('dblclick', (event) => { if (tile(event)) this.keep(); });
      root.addEventListener('input', (event) => { if (event.target.matches?.('[data-look-search]')) { this.text = event.target.value; this.list(); } });
      grid.addEventListener('pointerover', (event) => this.point(tile(event)));
      grid.addEventListener('pointerleave', () => this.point(null));
      grid.addEventListener('focusin', (event) => { if (event.target.matches?.('.an-look-tile:focus-visible')) this.point(event.target); });
      root.addEventListener('keydown', (event) => {
        if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); void this.close(); return; }
        const now = tile(event), step = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: COLUMNS, ArrowUp: -COLUMNS }[event.key];
        if (!now || !step) return;
        event.preventDefault(); event.stopPropagation();
        const all = [...grid.querySelectorAll('.an-look-tile')]; all[all.indexOf(now) + step]?.focus();
      });
      const chosen = grid.querySelector('[aria-pressed="true"]');
      if (chosen) grid.scrollTop = chosen.offsetTop - 120;
      root.querySelector('[data-look-search]')?.focus({ preventScroll: true });
      this.redraw(); this.last = performance.now(); this.frame = requestAnimationFrame((now) => this.tick(now));
    }
    // Every frame while a tile moves or stills are left to draw; otherwise only the four-times-a-second look at the light.
    next() {
      if (this.frame || this.idle) return;
      if (this.over?.tile.isConnected || this.queue.length) this.frame = requestAnimationFrame((at) => this.tick(at));
      else this.idle = setTimeout(() => this.tick(performance.now()), 250);
    }
    wake() {
      if (!this.idle || !this.tiles) return;
      clearTimeout(this.idle); this.idle = null; this.last = performance.now(); this.next();
    }
    list() { this.over = null; this.element.querySelector('.an-look-grid').innerHTML = gridHTML({ text: this.text, kind: this.kind, chosen: this.read().type, heeds: this.heeds, dark: this.dark }); this.redraw(); }
    redraw() { this.queue = [...this.element.querySelectorAll('.an-look-tile')]; this.wake(); }
    point(tile) {
      if (this.over?.tile === (tile ?? undefined)) return;
      if (this.over?.tile.isConnected) this.queue.unshift(this.over.tile);
      this.over = tile ? { tile, run: {} } : null;
      this.wake();
    }
    // Tells the light's own window, which shows it on the map as it does any choice from its list.
    choose(type) {
      const field = typeField(this.light.element); if (!field) return;
      if (field.value !== type) { field.value = type; field.dispatchEvent(new Event('change', { bubbles: true })); }
      this.mark(type);
    }
    mark(type) {
      this.shown = type;
      for (const t of this.element.querySelectorAll('.an-look-tile')) t.setAttribute('aria-pressed', String(t.dataset.lookType === type));
      this.element.querySelector('.an-look-foot p').innerHTML = aboutHTML(type, this.heeds);
      this.element.querySelector('[data-look-use]').disabled = !tileOf(type);
    }
    keep() { if (tileOf(this.read().type)) { this.kept = true; void this.close(); } }
    // Four times a second: has the light been given another colour, reach, place or look in its own window?
    look(now) {
      if (now - (this.lookedAt ?? -1e9) < 250) return;
      this.lookedAt = now;
      const field = typeField(this.light.element); if (field && (!hasLooks(field) || darkList(field) !== this.dark)) { this.kept = true; void this.close(); return; }   // turned into darkness, or back
      const l = this.read(), { key, ...view } = this.asks.view(l);
      if (l.type !== this.shown) this.mark(l.type);
      if (key === this.viewed) return;
      this.viewed = key; this.tiles.view({ ...view, heeds: this.heeds, photo: view.photo() }); this.redraw();
    }
    tick(now) {
      this.frame = this.idle = null;
      if (!this.tiles || !this.element?.isConnected || this.state < 0) return;
      const dt = Math.min(0.05, Math.max(0.001, (now - this.last) / 1000)); this.last = now;
      try {
        this.look(now);
        if (this.over?.tile.isConnected) this.tiles.moving(tileOf(this.over.tile.dataset.lookType), this.over.tile.querySelector('canvas'), this.over.run, dt);
        this.queue = this.queue.filter((t) => t.isConnected);
        this.tiles.want(this.queue.map((t) => tileOf(t.dataset.lookType)));
        // The stills fill in as their shaders are built, two a frame.
        let drawn = 0;
        this.queue = this.queue.filter((t) => { if (drawn >= 2 || t === this.over?.tile) return t !== this.over?.tile; if (!this.tiles.still(tileOf(t.dataset.lookType), t.querySelector('canvas'))) return true; drawn++; return false; });
      } catch (error) { console.warn('Animater | the light looks stopped drawing', error); return; }
      this.next();
    }
    _onClose(options) {
      cancelAnimationFrame(this.frame); clearTimeout(this.idle); this.frame = this.idle = null; this.tiles?.destroy(); this.tiles = null;
      if (open === this) open = null;
      // Not kept: the light goes back to what it was (its window may be gone already, and its preview with it).
      if (!this.kept && this.light.rendered) {
        const field = typeField(this.light.element);
        if (field && field.value !== this.before) { field.value = this.before; field.dispatchEvent(new Event('change', { bubbles: true })); }
      }
      return super._onClose?.(options);
    }
  };
}

// Where the picker opens (pure): beside the light's window, right of it where there is room, else on the roomier side and
// narrower if need be, so that it does not cover the fields it follows.
export function besideWindow({ left = 0, top = 60, width = 560 } = {}, screen) {
  const from = Number(left) || 0, to = from + (Number(width) || 560), rooms = { right: screen.width - to - 16, left: from - 16 }, side = rooms.right >= 490 || rooms.right >= rooms.left ? 'right' : 'left';
  const wide = Math.max(Math.min(340, screen.width - 16), Math.min(490, rooms[side])), height = Math.min(640, screen.height - 40);
  return { width: wide, height, left: side === 'right' ? Math.min(to + 8, screen.width - wide - 8) : Math.max(8, from - wide - 8), top: Math.max(10, Math.min(Number(top) || 60, screen.height - height - 10)) };
}

let open = null, WindowClass = null;
/** Opens the picker for a light's configuration window (`light`, the application). `asks.view(light's fields)` → { key, photo(), R, place, dir, walk, scale, color, room, calm }, `asks.heeds` false for a light that never reacts, `asks.at()` where a token's stands. */
export function openLightLooks(light, asks) {
  const ApplicationV2 = globalThis.foundry?.applications?.api?.ApplicationV2; if (!ApplicationV2) return;
  if (open) { if (open.light === light) { open.bringToFront?.(); return; } void open.close(); }
  WindowClass ??= pickerWindow(ApplicationV2);
  open = new WindowClass(light, asks, { position: besideWindow(light.position ?? {}, { width: globalThis.innerWidth || 1600, height: globalThis.innerHeight || 800 }) });
  void open.render({ force: true });
}
// The light's window closed: the picker goes with it.
export const closeLightLooks = (light) => { if (open?.light === light) { open.kept = true; void open.close(); } };

// Browse, beside the light window's own list of animations.
export function addLightLookButton(root, press) {
  const field = typeField(root); if (!field || field.disabled || !hasLooks(field) || root.querySelector('[data-light-looks]')) return;
  const button = document.createElement('button');
  button.type = 'button'; button.dataset.lightLooks = ''; button.className = 'animater-look-browse'; button.textContent = 'Browse';
  button.dataset.tooltip = "Animater's looks as pictures, under this light";
  button.addEventListener('click', press); field.after(button);
}

/** What the tiles show of a light (pure but for `photo`, called only when something changed): its fields in look pixels. */
export function lookView(l, { grid = 100, distance = 5, scale = 1, darkness = 0, calm = false, level = '', photo = () => null } = {}) {
  const S = SQUARE / (grid * scale), R = tileReach(l.reach > 0 ? ((l.reach / Math.max(0.001, distance)) * grid + (l.extra || 0)) * S : 0), [w, h] = tileSpan(R).map((v) => v / S);
  return {
    key: JSON.stringify([l.x, l.y, l.rotation, l.color, l.walk, grid, scale, R, darkness.toFixed(2), calm, level]),
    photo: () => photo({ x: l.x - w / 2, y: l.y - h / 2, width: w, height: h }),
    R, scale, color: l.color, calm, dir: facing(l.rotation), place: [(l.x * S) % 900, (l.y * S) % 900], walk: { ...l.walk, half: (l.walk.width / 2) * SQUARE / scale },
    // As dark as the map is there, but never so bright that a look is lost in daylight.
    room: 0.34 - 0.2 * Math.min(1, Math.max(0, darkness)),
  };
}

/** A photo of the map in `rect` (map pixels) as a canvas: the map's own pictures, and over them what this screen shows there now. */
export function photoOfMap({ PIXI, canvas, rect, width = 264, height = 198, top = Infinity }) {
  const renderer = canvas.app.renderer, texture = PIXI.RenderTexture.create({ width, height }), root = new PIXI.Container(), s = width / rect.width;
  try {
    const meshes = [...(canvas.primary.levelTextures ?? []), ...(canvas.primary.tiles?.values?.() ?? [])].map((m) => m?.mesh ?? m)
      .filter((m) => m?.texture?.valid && m.visible !== false && !m.destroyed && (Number(m.elevation) || 0) <= top)
      .sort((a, b) => (a.elevation - b.elevation) || ((a.sortLayer ?? 0) - (b.sortLayer ?? 0)) || ((a.sort ?? 0) - (b.sort ?? 0)));
    for (const m of meshes) {
      const copy = new PIXI.Sprite(m.texture);
      copy.anchor.set(m.anchor?.x ?? 0, m.anchor?.y ?? 0); copy.position.copyFrom(m.position); copy.rotation = m.rotation; copy.scale.copyFrom(m.scale); copy.alpha = Number(m.alpha ?? 1); root.addChild(copy);
    }
    const screen = new PIXI.Sprite(canvas.primary.renderTexture);
    screen.transform.setFromMatrix(canvas.stage.worldTransform.clone().invert()); root.addChild(screen);
    renderer.render(root, { renderTexture: texture, clear: true, transform: new PIXI.Matrix(s, 0, 0, s, -rect.x * s, -rect.y * s) });
    return renderer.extract.canvas(texture);
  } catch (error) { console.warn('Animater | no photo of the map for the light looks', error); return null; }
  finally { root.destroy({ children: true, texture: false, baseTexture: false }); texture.destroy(true); }
}
