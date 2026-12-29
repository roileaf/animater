// A PIXI and a canvas just real enough to build the trap looks: what is on a layer, where, and whether it shows.
class Point { constructor(x = 0, y = 0) { this.x = x; this.y = y; } set(x = 0, y = x) { this.x = x; this.y = y; return this; } copyFrom(p) { return this.set(p.x, p.y); } }
class Container {
  constructor() { this.children = []; this.parent = null; this.destroyed = false; this.visible = true; this.alpha = 1; this.rotation = 0; this.tint = 0xffffff; this.position = new Point(); this.scale = new Point(1, 1); this.pivot = new Point(); }
  get x() { return this.position.x; } set x(v) { this.position.x = v; } get y() { return this.position.y; } set y(v) { this.position.y = v; }
  // (What masks another is itself never drawn.)
  get mask() { return this._mask ?? null; } set mask(m) { this._mask = m; if (m) m.masks = true; }
  addChild(...kids) { for (const k of kids) { k.parent?.removeChild(k); k.parent = this; this.children.push(k); } return kids[0]; }
  addChildAt(k, i) { k.parent?.removeChild(k); k.parent = this; this.children.splice(i, 0, k); return k; }
  removeChild(k) { this.children = this.children.filter((c) => c !== k); k.parent = null; return k; }
  destroy(o) { this.parent?.removeChild(this); this.destroyed = true; if (o?.children) for (const c of [...this.children]) c.destroy(o); }
}
class SimpleRope extends Container { constructor(texture, points) { super(); this.texture = texture; this.points = points; } }
class Sprite extends Container { constructor(texture) { super(); this.texture = texture; this.anchor = new Point(); } }
class TilingSprite extends Sprite { constructor(texture, width, height) { super(texture); this.width = width; this.height = height; this.tilePosition = new Point(); } }
class Graphics extends Container { constructor() { super(); this.calls = 0; } }
for (const m of ["clear", "lineStyle", "beginFill", "beginTextureFill", "endFill", "moveTo", "lineTo", "arc", "closePath", "drawPolygon", "drawCircle", "drawRect", "drawRoundedRect", "drawEllipse", "quadraticCurveTo", "beginHole", "endHole"]) Graphics.prototype[m] = function () { this.calls++; return this; };
class Texture { constructor(width = 10, height = 10) { this.width = width; this.height = height; this.baseTexture = { valid: true }; this.destroyed = false; Texture.live.add(this); } destroy() { this.destroyed = true; Texture.live.delete(this); } static from(c) { return new Texture(c?.width, c?.height); } }
Texture.live = new Set(); Texture.WHITE = new Texture(1, 1); Texture.live.clear();
class Geometry { got = {}; addAttribute(name, list) { this.got[name] = list; return this; } addIndex() { return this; } destroy() {} }
class Program { constructor(v, f) { this.v = v; this.f = f; } }
class Matrix { constructor(a = 1, b = 0, c = 0, d = 1, tx = 0, ty = 0) { Object.assign(this, { a, b, c, d, tx, ty }); } translate(x, y) { this.tx += x; this.ty += y; return this; } }
class Shader { constructor(program, uniforms) { this.program = program; this.uniforms = uniforms; } }
class Mesh extends Container { constructor(geometry, shader) { super(); this.geometry = geometry; this.shader = shader; } }
export const PIXI = { Point, SimpleRope, Container, Sprite, TilingSprite, Graphics, Texture, Geometry, Program, Shader, Mesh, Matrix, BLEND_MODES: { ADD: 1 }, MIPMAP_MODES: { ON: 1 } };
const ctx = () => new Proxy({}, { get: (t, k) => t[k] ?? (k === "createImageData" ? (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }) : /^create/.test(String(k)) ? () => ({ addColorStop() {} }) : () => {}), set: (t, k, v) => { t[k] = v; return true; } });
export const fakeCanvas = () => ({ width: 0, height: 0, getContext: ctx });
export const layersNow = () => ({ low: new Container(), mid: new Container(), high: new Container(), glow: new Container() });
// How many leaves on these layers can be seen.
export const visible = (layers) => { const walk = (n) => (!n.visible || n.alpha === 0 || n.masks ? 0 : n.children.length ? n.children.reduce((s, c) => s + walk(c), 0) : n.constructor === Container ? 0 : n instanceof Graphics && !n.shown() ? 0 : 1); return Object.values(layers).reduce((s, l) => s + walk(l), 0); };
Graphics.prototype.shown = function () { return this.painted === true; };
for (const m of ["endFill", "lineTo", "quadraticCurveTo"]) Graphics.prototype[m] = function () { this.painted = true; return this; };
Graphics.prototype.clear = function () { this.painted = false; return this; };
globalThis.Path2D ??= class { moveTo() {} lineTo() {} bezierCurveTo() {} quadraticCurveTo() {} closePath() {} };
