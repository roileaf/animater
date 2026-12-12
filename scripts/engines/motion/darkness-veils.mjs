// A darkness look as players see it from outside (lighting/darkness-looks.mjs). Foundry's darkness blocks sight like a wall,
// so a player without darkvision sees only the flat grey of what they cannot see where the darkness stands. This draws the
// look itself over that grey: its dark and its glow, never the map or anybody under it, inside the darkness's own shape
// (walls cut it as they cut the darkness), and only where this screen's sight does not reach (there Foundry's own shows).

import { LOOK_HEADER } from '../lighting/light-look-shaders.mjs';
import { DARK_HEADER, DARK_BODIES } from '../lighting/darkness-look-shaders.mjs';

const VERTEX = `precision highp float;
  attribute vec2 aVertexPosition, aTextureCoord;
  uniform mat3 projectionMatrix, translationMatrix;
  uniform vec2 screenDimensions;
  varying vec2 vUvs, vSamplerUvs;
  void main() {
    vUvs = aTextureCoord;
    vec3 tPos = translationMatrix * vec3(aVertexPosition, 1.0);
    vSamplerUvs = tPos.xy / screenDimensions;
    gl_Position = vec4((projectionMatrix * tPos).xy, 0.0, 1.0);
  }`;
// Premultiplied: black where it is dark (alpha k), its colour and glow added.
export const veilFragment = (look) => `precision highp float;
  varying vec2 vUvs, vSamplerUvs;
  uniform sampler2D uVision;
  ${LOOK_HEADER}${DARK_HEADER}${DARK_BODIES[look]}
  void main() {
    vec2 q = (vUvs * 2.0 - 1.0) * R;
    float d = length(q), k = 0.0;
    vec3 g = vec3(0.0);
    if ( d >= R || lkPower <= 0.0 ) { gl_FragColor = vec4(0.0); return; }
    look(q, q + lkPlace, d, k, g);
    k = (1.0 - pow(1.0 - clamp(k, 0.0, 1.0), K)) * min(lkPower, 1.0);
    float out_ = (1.0 - step(texture2D(uVision, vSamplerUvs).r, 0.0)) > 0.5 ? 0.0 : 1.0, fade = smoothstep(R, R * 0.96, d) * out_;
    gl_FragColor = vec4((C * 0.28 * k * (1.0 - k) + max(g, 0.0) * lkPower) * fade, k * fade);
  }`;

const SHARED = ['R', 'T', 'K', 'lkPower'], PAIRS = ['uDir', 'lkPlace'];

/**
 * createDarknessVeils({ PIXI, root() container, vision() texture, screen() [w, h] }):
 * sync([{ key, look, x, y, radius (px), uniforms (the darkness shader's), shape (flat points or null) }]) each frame; clear().
 */
export function createDarknessVeils({ PIXI, root, vision, screen }) {
  const veils = new Map(), programs = new Map();
  const geometry = () => new PIXI.Geometry().addAttribute('aVertexPosition', [-1, -1, 1, -1, 1, 1, -1, 1], 2).addAttribute('aTextureCoord', [0, 0, 1, 0, 1, 1, 0, 1], 2).addIndex([0, 1, 2, 0, 2, 3]);
  const programOf = (look) => { let p = programs.get(look); if (!p) programs.set(look, (p = PIXI.Program.from(VERTEX, veilFragment(look), `animater-veil-${look}`))); return p; };
  const drop = (v) => { try { v.box.destroy({ children: true }); } catch { /* gone */ } };
  function build(spec) {
    const uniforms = { R: 250, T: 60, K: 1, lkPower: 1, uDir: new Float32Array([0, 1]), lkPlace: new Float32Array([0, 0]), C: new Float32Array([0.1, 0.05, 0.2]), uVision: PIXI.Texture.EMPTY, screenDimensions: new Float32Array([1, 1]), B: new Float32Array(12), A: new Float32Array([-99, 0, 0, 0]), W: new Float32Array(4) };
    const mesh = new PIXI.Mesh(geometry(), new PIXI.Shader(programOf(spec.look), uniforms)), box = new PIXI.Container(), mask = new PIXI.Graphics();
    box.addChild(mesh, mask); box.mask = mask; box.eventMode = 'none'; root().addChild(box);
    return { box, mesh, mask, look: spec.look, uniforms, shape: '' };
  }
  return {
    sync(list = []) {
      const want = new Set(), [w, h] = screen(), seen = vision();
      for (const spec of list) {
        want.add(spec.key);
        let v = veils.get(spec.key);
        if (v && (v.box.destroyed || v.look !== spec.look)) { drop(v); veils.delete(spec.key); v = null; }
        if (!v) veils.set(spec.key, (v = build(spec)));
        v.mesh.position.set(spec.x, spec.y); v.mesh.scale.set(spec.radius);
        const u = v.uniforms, from = spec.uniforms ?? {};
        for (const n of SHARED) if (Number.isFinite(from[n])) u[n] = from[n];
        for (const n of PAIRS) if (from[n]) { u[n][0] = from[n][0]; u[n][1] = from[n][1]; }
        if (from.C) for (let i = 0; i < 3; i++) u.C[i] = from.C[i];
        u.uVision = seen ?? PIXI.Texture.EMPTY; u.screenDimensions[0] = w; u.screenDimensions[1] = h;
        // Walls cut it as they cut the darkness: its own shape, drawn again only when that changes.
        const shape = spec.shape ? `${spec.shape.length}:${spec.shape[0]}:${spec.shape[1]}:${spec.shape[spec.shape.length >> 1]}` : 'round';
        if (shape !== v.shape) { v.shape = shape; v.mask.clear().beginFill(0xffffff); if (spec.shape?.length >= 6) v.mask.drawPolygon(spec.shape); else v.mask.drawCircle(spec.x, spec.y, spec.radius); v.mask.endFill(); }
      }
      for (const [key, v] of veils) if (!want.has(key)) { drop(v); veils.delete(key); }
    },
    clear() { for (const v of veils.values()) drop(v); veils.clear(); },
    get count() { return veils.size; },
  };
}
