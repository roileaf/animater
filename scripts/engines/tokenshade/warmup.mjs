// Tokenshade shader warm-up. On Windows (ANGLE → Direct3D) a Tokenshade shader's first
// compile takes 0.1–0.9 s, and PIXI does it on the main thread the first time a look
// shows: the frame freezes just as a fireball's Burning look lands on its targets.
// With KHR_parallel_shader_compile the driver compiles in the background instead. Each
// program is compiled and linked exactly as PIXI will (same sources, same attribute
// binding); once it is ready, PIXI builds its own from them, which the browser's shader
// cache answers in a few milliseconds. Without the extension compiling up front freezes the
// canvas just the same, so only what would freeze a moment of play is built ahead, while the
// scene loads and settles: map distortion's single scene program (buildSceneWarpNow), and the
// damage looks every hit can bring, one per idle moment (buildWhenIdle).
import { shaderSource, fieldSource } from './filter-factory.mjs';
import { SPECS } from './filters/index.mjs';
import { sceneWarpProgram } from './filters/scene-warp.mjs';

export const parallelCompile = renderer => Boolean(renderer?.gl?.getExtension?.('KHR_parallel_shader_compile'));

const COMPLETION_STATUS = 0x91b1; // COMPLETION_STATUS_KHR
// Looks the catalogs reach for first (damage accents, hit reactions), then everything else.
const FIRST = ['fire', 'xfire', 'frost', 'electric', 'adjustment', 'glow', 'corrode', 'fumes', 'veins', 'xbloom', 'xray',
  'shockwave', 'bulgepinch', 'rgbSplit', 'twist', 'transform', 'ripples', 'images', 'liquid', 'xglow', 'smoke', 'zapshadow', 'distortion'];
export const warmOrder = (types = Object.keys(SPECS)) => [...FIRST.filter(t => types.includes(t)), ...types.filter(t => !FIRST.includes(t))];

// PIXI's Program objects for every Tokenshade pass, in warm-up order. Program.from caches
// by source, so these are the very programs the filters will use.
export function tokenshadePrograms(PIXI, types = Object.keys(SPECS)) {
  const vertex = PIXI.Filter.defaultVertexSrc, out = [];
  for (const type of warmOrder(types)) {
    const spec = SPECS[type];
    if (!spec) continue;
    for (const source of [shaderSource(spec), fieldSource(spec)]) if (source) out.push(PIXI.Program.from(vertex, source));
  }
  return out;
}

// Without KHR_parallel_shader_compile, map distortion's one scene program is built at once, on the main thread:
// called while the scene loads, so the first blast does not freeze the canvas compiling it. Returns whether
// it built it (false with the extension: warmShaders does it in the background).
export function buildSceneWarpNow(PIXI, renderer) {
  const gl = renderer?.gl, uid = renderer?.CONTEXT_UID;
  if (!gl || gl.getExtension?.('KHR_parallel_shader_compile') || gl.isContextLost?.()) return false;
  const program = sceneWarpProgram(PIXI);
  if (program.glPrograms[uid]) return false;
  renderer.shader.generateProgram({ program });
  return true;
}

// Warms every program PIXI has not built yet (`sceneWarp`: map distortion's scene filter too,
// first). Resolves with how many were warmed; `stop()` on the returned promise ends it early. A build that still takes long means the cache is
// not helping on this machine, so warming stops rather than freezing the canvas itself.
// It gives way to what the scene draws now (`background`): Tokenshade's ~90 programs are for the hits to come.
export function warmShaders(PIXI, renderer, { types, sceneWarp = false, parallel = 3, tick = 40, slowBuild = 120, now = () => performance.now() } = {}) {
  return warmPrograms(renderer, [...(sceneWarp ? [sceneWarpProgram(PIXI)] : []), ...tokenshadePrograms(PIXI, types)], { parallel, tick, slowBuild, now, background: true });
}

// The Tokenshade passes a list of looks draws (presets as builtinPreset gives them), each once, in warm-up order.
export function presetTypes(presets = []) {
  const types = new Set();
  for (const preset of presets) for (const p of preset?.params ?? []) if (SPECS[p?.filterType]) types.add(p.filterType);
  return warmOrder([...types]);
}

// Without KHR_parallel_shader_compile (Firefox on Windows) a program compiles on the main thread the first time
// it is used, so the first Electrocuted look on a struck token held the canvas for over a second. Building ahead
// freezes just as long, but then it happens while the scene settles, not as a hit lands: one program per idle
// moment (requestIdleCallback), `gap` ms apart, so frames still come between them. PIXI's own build
// (generateProgram) asks for the link status, which is what makes the browser compile, and keeps the result, so
// nothing is built twice. With the extension it does nothing: warmPrograms compiles in the background instead.
// Resolves with how many it built; `stop()` on the returned promise ends it early.
export function buildWhenIdle(renderer, programs = [], {
  gap = 250, timeout = 2000,
  idle = globalThis.requestIdleCallback ? (fn, o) => globalThis.requestIdleCallback(fn, o) : (fn) => setTimeout(fn, 0),
  later = (fn, ms) => setTimeout(fn, ms),
} = {}) {
  const gl = renderer?.gl, uid = renderer?.CONTEXT_UID;
  let stopped = false;
  const done = new Promise(resolve => {
    if (!gl || gl.getExtension?.('KHR_parallel_shader_compile')) return resolve(0);
    const queue = programs.filter((p, i) => p && programs.indexOf(p) === i);
    let built = 0;
    const next = () => {
      if (stopped || gl.isContextLost?.()) return resolve(built);
      while (queue.length && queue[0].glPrograms[uid]) queue.shift();
      if (!queue.length) return resolve(built);
      idle(() => {
        if (stopped || gl.isContextLost?.()) return resolve(built);
        const program = queue.shift();
        if (!program.glPrograms[uid]) {
          try { renderer.shader.generateProgram({ program }); built++; } catch { /* a look this GPU cannot draw: PIXI reports it when it shows */ }
        }
        later(next, gap);
      }, { timeout });
    };
    next();
  });
  done.stop = () => { stopped = true; };
  return done;
}

// The programs some warm-up has in hand (queued or compiling), so another does not compile them a second time.
const claimed = new WeakSet();
// The programs a warm-up of drawableNow's ended without building (stopped early, or a link this GPU refused): drawn
// anyway, so PIXI builds them itself (and reports a real failure) instead of their meshes waiting forever.
const givenUp = new WeakSet();

// Whether drawing `program` now would not hold the frame compiling it: PIXI has built it, or this browser cannot
// compile in the background (then drawing it is no worse than warming it). Otherwise it makes sure a warm-up has it
// and says to wait: on Windows the sky's shader once took ~45 s to link, twice, on the main thread, as the game loaded.
export function drawableNow(renderer, program, { tick = 40 } = {}) {
  const gl = renderer?.gl, uid = renderer?.CONTEXT_UID;
  if (!program || program.glPrograms?.[uid] || givenUp.has(program)) return true;
  if (!gl?.getExtension?.('KHR_parallel_shader_compile') || gl.isContextLost?.()) return true;
  if (!claimed.has(program)) {
    warmPrograms(renderer, [program], { parallel: 1, tick, slowBuild: Infinity })
      .then(() => { if (!program.glPrograms[uid] && !claimed.has(program)) givenUp.add(program); })
      .catch(() => { givenUp.add(program); });
  }
  return false;
}

// The attributes a vertex shader declares (GLSL 1 `attribute`, GLSL 3 `in` at the top level), in name order as PIXI binds them.
export function attributeNames(source = '') {
  const names = new Set(), code = String(source).replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
  for (const m of code.matchAll(/^\s*(?:attribute|in)\s+(?:(?:highp|mediump|lowp)\s+)?\w+\s+(\w+)\s*;/gm)) names.add(m[1]);
  return [...names].sort((a, b) => (a > b ? 1 : -1));
}

// How many warm-ups of what is drawn now (not `background`) are running. The browser compiles on a few threads, first
// come first served: on a cold cache the water's program, wanted on screen, once waited ~18 s behind Tokenshade's.
let urgentRunning = 0;

// The same for any of PIXI's Program objects, in the order given. `background`: starts nothing new while a warm-up of
// what is drawn now runs.
export function warmPrograms(renderer, programs = [], { parallel = 3, tick = 40, slowBuild = 120, now = () => performance.now(), background = false } = {}) {
  const gl = renderer?.gl, uid = renderer?.CONTEXT_UID;
  let stopped = false;
  const done = new Promise(resolve => {
    if (!gl?.getExtension?.('KHR_parallel_shader_compile') || gl.isContextLost?.()) return resolve(0);
    const queue = programs.filter((p, i) => !p.glPrograms[uid] && programs.indexOf(p) === i && !claimed.has(p));
    const active = [];
    for (const p of queue) claimed.add(p);
    let warmed = 0, urgent = !background && queue.length > 0;
    if (urgent) urgentRunning++;
    const finish = () => {
      if (urgent) { urgent = false; urgentRunning--; }
      for (const p of queue) claimed.delete(p); for (const job of active) claimed.delete(job.program); resolve(warmed);
    };
    const start = program => {
      const shader = (type, source) => { const s = gl.createShader(type); gl.shaderSource(s, source); gl.compileShader(s); return s; };
      const vs = shader(gl.VERTEX_SHADER, program.vertexSrc), fs = shader(gl.FRAGMENT_SHADER, program.fragmentSrc), link = (names = []) => {
        const glp = gl.createProgram();
        gl.attachShader(glp, vs); gl.attachShader(glp, fs);
        names.forEach((name, i) => gl.bindAttribLocation(glp, i, name));
        gl.linkProgram(glp);
        return glp;
      };
      // PIXI links once as written, then again with its attributes bound in name order. The second is linked alongside
      // the first, its attributes as the vertex shader declares them (on a cold cache the water's waited ~5 s for the first).
      const declared = attributeNames(program.vertexSrc);
      active.push({ program, vs, fs, glp: link(), names: declared, ahead: declared.length ? link(declared) : null, bound: false });
    };
    const release = job => { gl.deleteShader(job.vs); gl.deleteShader(job.fs); gl.deleteProgram(job.glp); if (job.ahead) gl.deleteProgram(job.ahead); };
    const step = () => {
      if (stopped || gl.isContextLost()) { active.forEach(release); return finish(); }
      // PIXI's own build of a warmed program still takes up to ~140 ms on a big one (uniform lookups), so one a tick:
      // several ready at once no longer land in the same frame.
      let builtThisStep = false;
      for (const job of [...active]) {
        const waiting = job.bound && job.ahead ? job.ahead : job.glp;
        if (!gl.getProgramParameter(waiting, COMPLETION_STATUS)) continue;
        if (!gl.getProgramParameter(waiting, gl.LINK_STATUS)) { active.splice(active.indexOf(job), 1); release(job); claimed.delete(job.program); continue; }
        if (!job.bound) {
          const names = [];
          for (let i = 0, n = gl.getProgramParameter(job.glp, gl.ACTIVE_ATTRIBUTES); i < n; i++) names.push(gl.getActiveAttrib(job.glp, i).name);
          names.sort((a, b) => (a > b ? 1 : -1));
          job.bound = true;
          // The one linked ahead is PIXI's second link if every attribute declared is in use; otherwise link it now.
          if (job.ahead && names.length === job.names.length && names.every((name, i) => name === job.names[i])) continue;
          if (job.ahead) { gl.deleteProgram(job.ahead); job.ahead = null; }
          names.forEach((name, i) => gl.bindAttribLocation(job.glp, i, name));
          gl.linkProgram(job.glp);
          continue;
        }
        if (builtThisStep && !job.program.glPrograms[uid]) continue;
        active.splice(active.indexOf(job), 1);
        release(job);
        claimed.delete(job.program);
        if (job.program.glPrograms[uid]) continue;
        const t0 = now();
        try { renderer.shader.generateProgram({ program: job.program }); warmed++; } catch { /* PIXI reports it when it is drawn */ }
        builtThisStep = true;
        if (now() - t0 > slowBuild) stopped = true;
      }
      while (!stopped && !(background && urgentRunning > 0) && active.length < parallel && queue.length) {
        const program = queue.shift();
        if (!program.glPrograms[uid]) start(program); else claimed.delete(program);
      }
      if (!active.length && !queue.length) return finish();
      setTimeout(step, tick);
    };
    step();
  });
  done.stop = () => { stopped = true; };
  return done;
}
