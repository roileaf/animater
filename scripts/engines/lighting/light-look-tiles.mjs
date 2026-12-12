// The little pictures in the light look picker (ui/light-look-picker.mjs): each of Animater's looks drawn small over a photo
// of the map under the light. The 27 light looks draw themselves with their own shaders (light-look-shaders.mjs); the four
// electric ones, whose light is Foundry's own shader on the map, are drawn here from the same timing (electric-looks.mjs).
// It has a drawing surface of its own, so nothing here touches Foundry's, and gives it back on close.

import { LOOK_HEADER, LOOK_BODIES } from './light-look-shaders.mjs';
import { ELECTRIC_LOOKS, electricAt } from './electric-looks.mjs';
import { LIGHT_LOOKS, FANTASY, SQUARE, deepen } from './light-looks.mjs';
import { REACTIVE, CREATURES, think } from './light-reactions.mjs';
import { DARK_LOOKS } from './darkness-looks.mjs';
import { DARK_HEADER, DARK_BODIES } from './darkness-look-shaders.mjs';

const ELECTRIC_COLORS = { tube: 0xdcfff2, strobe: 0xff3018, neon: 0xff2a5c, sparking: 0xb8dbff };
// Every look there is to pick: { type, look, label, color, kind: 'fantasy' | 'sci', reacts, electric, dark }. `dark`: for
// a light turned into darkness (lighting/darkness-looks.mjs), which has its own list.
export const LOOK_TILES = Object.freeze([
  ...Object.entries(LIGHT_LOOKS).map(([type, e]) => Object.freeze({ type, look: e.look, label: e.label, color: e.color, kind: e.group === FANTASY ? 'fantasy' : 'sci', reacts: REACTIVE.includes(e.look), electric: null, dark: false })),
  ...Object.entries(ELECTRIC_LOOKS).map(([type, e]) => Object.freeze({ type, look: e.look, label: e.label, color: ELECTRIC_COLORS[e.look], kind: 'sci', reacts: false, electric: e, dark: false })),
  ...Object.entries(DARK_LOOKS).map(([type, e]) => Object.freeze({ type, look: e.look, label: e.label, color: e.color, kind: e.group === FANTASY ? 'fantasy' : 'sci', reacts: false, electric: null, dark: true })),
]);

// How far a tile's light reaches, in look pixels (pure): as far as the light's own, but never so far that its picture is
// too small to read, nor so near that it has no room.
export const tileReach = (radius) => Math.min(430, Math.max(150, Number(radius) > 0 ? radius : SQUARE * 4));
// How much of the map a tile shows round its light (pure), in look pixels: all of the light, at the tile's 4 to 3.
export const tileSpan = (R) => [R * 2.04 * 4 / 3, R * 2.04];

// The moment a still tile shows (pure): the look's clock where it is well lit.
const litMoment = (look) => {
  let best = 60, top = -1;
  for (let t = 60; t < 75; t += 0.04) { const e = electricAt(look, t), v = e.level + (e.burst && e.burst.age > 0.1 && e.burst.age < 0.2 ? 1 : 0); if (v > top) { top = v; best = t; } }
  return best;
};
// The blackout's still is a moment its power is out.
export const STILL_AT = Object.freeze(Object.fromEntries(LOOK_TILES.map((i) => [i.look, i.electric ? litMoment(i.look) : i.look === 'blackout' ? 70 : 66])));

// Somebody walking through the tile of a look that reacts (pure), `t` seconds in: { x, y, face } from the light.
export function stroll(look, t, R, dir = [0, 1]) {
  const u = (t % 5.4) / 5.4, along = (v) => ({ x: dir[0] * v * R, y: dir[1] * v * R, face: Math.atan2(dir[1], dir[0]) });
  if (look === 'torches' || look === 'runway') return along(-1.05 + Math.min(1, u * 1.5) * (look === 'torches' ? 1.62 : 2.1));
  if (look === 'scanner') return along((u < 0.3 ? -0.9 + u * 3 : u < 0.8 ? 0 : (u - 0.8) * 5) + 0.35);
  if (look === 'rune') return { x: (u < 0.25 ? -1.2 + u * 4.8 : u < 0.9 ? 0 : (u - 0.9) * 13) * R, y: 0, face: 0 };
  return { x: (-1.35 + u * 2.7) * R, y: (look === 'eyes' ? 0.1 : 0.16) * R, face: 0 };
}

// A cloaked traveller seen from straight above, about a square across.
function traveller(c, m) {
  c.save(); c.translate(m.x, m.y); c.rotate(m.face); c.lineJoin = 'round'; c.strokeStyle = '#0b0b0d'; c.lineWidth = 2.6;
  const blob = (fill, shape) => { c.fillStyle = fill; c.beginPath(); shape(); c.fill(); c.stroke(); };
  blob('#8a3a30', () => { c.moveTo(6, -24); c.quadraticCurveTo(-34, -20, -32, 2); c.quadraticCurveTo(-34, 22, 6, 24); c.quadraticCurveTo(-4, 0, 6, -24); });
  blob('#b98a52', () => c.ellipse(11, -20, 8, 6, 0.4, 0, 7)); blob('#b98a52', () => c.ellipse(11, 20, 8, 6, -0.4, 0, 7));
  blob('#6d5238', () => c.ellipse(0, 0, 14, 23, 0, 0, 7)); blob('#c9a06a', () => c.arc(4, 0, 11, 0, 7));
  c.restore();
}

// A tube, a sign, a strobe or a sparking lamp, its light and the lamp itself.
const ELECTRIC_BODY = `
  uniform float E[6], elShape, elHalf, elAge, elSeed;
  uniform vec2 elAlong;
  void look(vec2 q, vec2 p, float d, out vec3 m, out vec3 g) {
    vec2 al = elShape > 0.5 ? elAlong : vec2(0.0), down = vec2(-elAlong.y, elAlong.x);
    float lit = 0.0, rag = ragged(p) * 0.4;
    g = vec3(0.0);
    for (int i = 0; i < 6; i++) {
      float k = (float(i) + 0.5) / 3.0 - 1.0;
      vec2 o = q - al * k * elHalf;
      float e = max(0.0, length(o) + rag), w = 1.0 / (1.0 + e * e / 5200.0);
      if (elShape > 1.5) w *= smoothstep(-0.05, 0.55, dot(o, down) / max(length(o), 6.0));
      lit += E[i] * w / 6.0;
      if (elShape > 0.5) {
        float h = elHalf / 6.0 - (elShape > 1.5 ? 3.0 : -1.0), s = seg(q, al * (k * elHalf - h), al * (k * elHalf + h));
        g += mix(C, vec3(1.0), 0.65) * E[i] * smoothstep(3.4, 1.6, s) + C * E[i] * exp(-s / 11.0) * 0.28;
      }
    }
    m = C * 1.9 * lit * reach(d + rag);
    if (elShape < 0.5) g += mix(C, vec3(1.0), 0.6) * E[0] * exp(-d / 9.0) + C * E[0] * exp(-d / 44.0) * 0.35;
    if (elAge >= 0.0) for (int i = 0; i < 22; i++) {
      float f = float(i), life = 0.35 + 1.15 * h1(f + elSeed);
      if (elAge > life) continue;
      float a = h1(f * 3.0 + elSeed) * 6.2832, v = 190.0 + 420.0 * h1(f * 7.0 + elSeed), u = elAge / life;
      float far = v / 3.4 * (1.0 - exp(-3.4 * elAge)), back = v / 3.4 * (1.0 - exp(-3.4 * max(0.0, elAge - 0.04)));
      vec2 w = vec2(cos(a), sin(a));
      float s = seg(q, w * back, w * far + 0.01);
      g += mix(vec3(1.0, 0.9, 0.7), vec3(1.0, 0.35, 0.05), u) * (smoothstep(2.0, 0.7, s) + exp(-s / 5.0) * 0.3) * (1.0 - u * u);
    }
  }`;
const VERTEX = 'attribute vec2 p; varying vec2 uv; void main() { uv = vec2(p.x * 0.5 + 0.5, 0.5 - p.y * 0.5); gl_Position = vec4(p, 0.0, 1.0); }';
// A darkness look over the map as the room is lit (as lighting/darkness-looks.mjs darkens it, before the lighting).
const darkTile = (item) => `precision highp float;
  varying vec2 uv;
  uniform sampler2D uMap;
  uniform vec2 uSpan;
  uniform float uRoom;
  ${LOOK_HEADER}${DARK_HEADER}${DARK_BODIES[item.look]}
  void main() {
    vec2 q = (uv - 0.5) * uSpan;
    float d = length(q), k = 0.0;
    vec3 map = texture2D(uMap, uv).rgb * min(1.0, uRoom * 2.6), g = vec3(0.0);
    if (d < R) look(q, q + lkPlace, d, k, g);
    k = clamp(k, 0.0, 1.0) * min(lkPower, 1.0);
    gl_FragColor = vec4(map * (1.0 - k) + C * 0.28 * k * (1.0 - k) + max(g, 0.0) * lkPower, 1.0);
  }`;
export const tileShader = (item) => item.dark ? darkTile(item) : `precision highp float;
  varying vec2 uv;
  uniform sampler2D uMap;
  uniform vec2 uSpan;
  uniform float uRoom;
  ${LOOK_HEADER}
  ${item.electric ? ELECTRIC_BODY : LOOK_BODIES[item.look]}
  void main() {
    vec2 q = (uv - 0.5) * uSpan;
    float d = length(q);
    vec3 map = texture2D(uMap, uv).rgb, m = vec3(0.0), g = vec3(0.0);
    if (d < R) look(q, q + lkPlace, d, m, g);
    gl_FragColor = vec4(map * uRoom + (map * 3.2 * (1.0 - exp(-max(m, 0.0) * 0.75)) + max(g, 0.0)) * smoothstep(R, R * 0.96, d) * lkPower, 1.0);
  }`;

const AT_ONCE = 4;   // shaders asked for together, so the one pointed at never waits behind all the rest

/**
 * The tiles' painter, or null where this browser gives no drawing surface.
 * `view(v)` what every tile shows from now on: { photo (a canvas of the map, or null), R, place [x, y], dir, walk, scale, color (or null: each its own), room (0-1), calm, heeds (whether this light can react: somebody then walks through) }.
 * `still(item, canvas)` draws its well-lit moment, `moving(item, canvas, run, dt)` a moment on (`run` is this tile's memory, {} to begin with);
 * both false while its shader is still being built. `want(items)` asks for shaders ahead, in order. `destroy()`.
 */
export function createLookTiles({ width = 264, height = 198, make = () => document.createElement('canvas') } = {}) {
  const sized = () => Object.assign(make(), { width, height }), surface = sized(), gl = surface.getContext('webgl', { alpha: false, antialias: false, preserveDrawingBuffer: true });
  if (!gl) return null;
  const ground = sized(), pen = ground.getContext('2d'), programs = new Map(), parallel = gl.getExtension('KHR_parallel_shader_compile');
  let v = { photo: null, R: 250, place: [0, 0], dir: [0, 1], walk: { rows: 5, half: 78, ring: true }, scale: 1, color: null, room: 0.2, calm: false, heeds: true };
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  for (const [k, value] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, value);

  const keyOf = (item) => (item.electric ? 'electric' : item.look), building = () => [...programs.values()].filter((e) => e.state === 'building').length;
  function ask(item) {
    const key = keyOf(item); if (programs.has(key)) return;
    const program = gl.createProgram(), shaders = [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, tileShader(item)]].map(([kind, source]) => { const s = gl.createShader(kind); gl.shaderSource(s, source); gl.compileShader(s); gl.attachShader(program, s); return s; });
    gl.bindAttribLocation(program, 0, 'p'); gl.linkProgram(program);
    programs.set(key, { state: 'building', program, shaders, at: null });
  }
  // The item's shader once it is built; asking never holds the frame where the browser can say how far it is.
  function ready(item) {
    const e = programs.get(keyOf(item)); if (!e) return null;
    if (e.state !== 'building') return e.state === 'ready' ? e : null;
    if (parallel && !gl.getProgramParameter(e.program, parallel.COMPLETION_STATUS_KHR)) return null;
    if (!gl.getProgramParameter(e.program, gl.LINK_STATUS)) { e.state = 'failed'; if (!gl.isContextLost()) console.warn(`Animater | no picture of the light look "${item.label}"`, gl.getShaderInfoLog(e.shaders[1]) || gl.getProgramInfoLog(e.program)); return null; }
    e.at = {}; const count = gl.getProgramParameter(e.program, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < count; i++) { const name = gl.getActiveUniform(e.program, i).name; e.at[name.replace('[0]', '')] = gl.getUniformLocation(e.program, name); }
    e.state = 'ready'; return e;
  }
  // Each moment's ground: the photo, and whoever walks there.
  function floor(walker) {
    const [w] = tileSpan(v.R), s = width / w;
    pen.setTransform(1, 0, 0, 1, 0, 0); pen.fillStyle = '#4b4640'; pen.fillRect(0, 0, width, height);
    if (v.photo) pen.drawImage(v.photo, 0, 0, width, height);
    if (walker) { pen.setTransform(s, 0, 0, s, width / 2, height / 2); traveller(pen, walker); }
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, ground);
  }
  function draw(item, e, canvas, T, out, walker) {
    const one = (n, x) => e.at[n] && gl.uniform1f(e.at[n], x), two = (n, x) => e.at[n] && gl.uniform2fv(e.at[n], x);
    floor(walker); gl.viewport(0, 0, width, height); gl.useProgram(e.program);
    const own = deepen(v.color ?? item.color), alarm = out?.alarm ?? 0;
    if (e.at.C) gl.uniform3fv(e.at.C, own.map((c, i) => c + ([1, 0.07, 0.03][i] - c) * alarm));
    two('uSpan', tileSpan(v.R)); two('uDir', v.dir); two('lkPlace', v.place); one('uRoom', v.room); one('R', v.R); one('T', T); one('K', 1); one('lkPower', out?.power ?? 1);
    if (e.at.W) gl.uniform4fv(e.at.W, [v.walk.rows, v.walk.half, v.walk.ring ? 1 : 0, 0]);
    if (e.at.A) gl.uniform4fv(e.at.A, out?.A ?? [-99, 0, 0, 0]);
    if (e.at.B) { const b = new Float32Array(CREATURES * 3); (out?.slots ?? []).forEach((c, i) => b.set([c.x, c.y, c.z], i * 3)); gl.uniform3fv(e.at.B, b); }
    if (item.electric) {
      const st = electricAt(item.look, T, { calm: v.calm });
      gl.uniform1fv(e.at.E, st.levels); one('elShape', item.electric.shape); one('elHalf', Math.min(v.R * 0.6, item.electric.length * SQUARE)); one('elAge', st.burst ? st.burst.age : -1); one('elSeed', Math.abs(st.burst?.n ?? 0) % 97);
      two('elAlong', [v.dir[1], -v.dir[0]]);
    }
    gl.drawArrays(gl.TRIANGLES, 0, 3); canvas.getContext('2d').drawImage(surface, 0, 0, canvas.width, canvas.height);
  }
  const mind = (item, s, near, dt, T, to) => (item.reacts ? think(item.look, { s, near, dt, R: v.R, T, dir: v.dir, walk: v.walk, to, told: null }) : null);
  return {
    width, height,
    view(next) { v = { ...v, ...next }; },
    want(items) { for (const item of items) { if (building() >= AT_ONCE) return; ask(item); } },
    still(item, canvas) {
      ask(item); const e = ready(item); if (!e) return programs.get(keyOf(item)).state === 'failed';
      const T = STILL_AT[item.look]; draw(item, e, canvas, T, mind(item, {}, [], 0.016, T, ''), null); return true;
    },
    moving(item, canvas, run, dt) {
      ask(item); const e = ready(item); if (!e) return false;
      run.t = (run.t ?? 0) + dt; run.T ??= item.reacts ? 60 : STILL_AT[item.look]; run.mind ??= {};
      const at = item.reacts && v.heeds ? stroll(item.look, run.t, v.R, v.dir) : null, near = at && Math.hypot(at.x, at.y) < v.R ? [{ id: 'a', x: at.x, y: at.y }] : [];
      const out = mind(item, run.mind, near, dt, run.T, v.heeds ? 'all' : ''); run.T += dt * (out?.rate ?? 1) * (v.calm && !item.electric ? 0.25 : 1);
      draw(item, e, canvas, run.T, out, at); return true;
    },
    destroy() { programs.clear(); gl.getExtension('WEBGL_lose_context')?.loseContext(); },
  };
}
