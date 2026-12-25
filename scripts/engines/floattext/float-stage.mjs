// Floating text: draws the texts on the map. One mesh per string, over everything on the interface layer, moved every
// frame while any text lives; with none, nothing runs.
import { blowDirection, createPlacer, layoutOf, poseOf } from "./float-motion.mjs";
import { VERTEX, fragmentFor } from "./float-shaders.mjs";

const MOST = 40;
const FLASHING = new Set(["electricity", "paralyzed", "stunned"]);
const CALM_EFFECT = 0.3;
const LETTER = { painted: 0, metal: 1, plain: 2 };
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);

// letters: createLetters(). covered(token): { below, above }, what the token HUD takes past its edges.
// conditionsAt(): "under", "above" or "on", where a creature's conditions are listed. visible(token): may this viewer see it. drawable(program): false while it still compiles.
export function createFloatStage({ PIXI, letters, canvas, tokenOf, visible, drawable, covered = () => null, conditionsAt = () => "under", calm = () => false, plain = () => false, now = () => performance.now() }) {
  const placer = createPlacer(), programs = new Map();
  let texts = [], root = null, host = null, ticker = null, geometry = null;

  const programOf = (look) => { if (!programs.has(look)) programs.set(look, PIXI.Program.from(VERTEX, fragmentFor(look), `animater-float-${look}`)); return programs.get(look); };
  const quad = () => {
    if (!geometry) { geometry = new PIXI.Geometry().addAttribute("aVertexPosition", [-0.5, -0.5, 0.5, -0.5, 0.5, 0.5, -0.5, 0.5], 2).addIndex([0, 1, 2, 0, 2, 3]); geometry.refCount = (geometry.refCount ?? 0) + 1; } // kept for the next text
    return geometry;
  };
  const drop = (text) => {
    for (const part of text.parts) { part.string.held--; if (part.mesh && !part.mesh.destroyed) part.mesh.destroy(); }
    text.parts = []; placer.remove(text.item);
  };
  const rest = () => { if (ticker) { try { ticker.remove(frame); } catch { /* the canvas is gone */ } ticker = null; } };
  const place = () => {
    const view = canvas();
    if (!view?.interface) return false;
    if (!root || root.destroyed || host !== view.interface) {
      root = new PIXI.Container(); root.eventMode = "none"; root.interactiveChildren = false;
      root.zIndex = globalThis.CONFIG?.Canvas?.groups?.interface?.zIndexScrollingText ?? 1100;
      host = view.interface; host.addChild(root);
    }
    if (!ticker) { ticker = view.app.ticker; ticker.add(frame); }
    return true;
  };

  function meshOf(part, look) {
    const program = programOf(look);
    if (!drawable(program)) return null;
    const mesh = new PIXI.Mesh(quad(), new PIXI.Shader(program, { uT: part.string.texture, uSize: [1, 1], uTime: 0, uLife: 0, uEnd: 0, uAmt: 1, uSeed: 0, uAlpha: 0, uGrow: 0, uHollow: 0, uLetter: 0, uC: [1, 1, 1] }));
    mesh.eventMode = "none"; mesh.visible = false;
    return mesh;
  }
  // Conditions are given from the HUD itself, whose HP box stands where their list starts: the whole list moves past it,
  // and stays there until its lines are done, so closing the HUD does not make it jump.
  function clearOf(item, token) {
    const list = texts.map((t) => t.item).filter((i) => i.view.list && i.view.tokenId === item.view.tokenId), over = covered(token);
    return (item.clear = Math.max(item.clear ?? 0, (item.side > 0 ? over?.below : over?.above) ?? 0, ...list.map((i) => i.clear ?? 0)));
  }
  function draw(text, time) {
    const { item } = text, { view } = item, token = tokenOf(view.tokenId);
    if (!token) return false;
    const unit = canvas()?.dimensions?.uiScale ?? 1, quiet = calm();
    const pose = poseOf(item, time, { clear: view.list && !item.on ? clearOf(item, token) : 0, x: token.center.x, y: token.center.y, radius: Math.max(token.w, token.h) / 2, grid: 100 * unit, calm: quiet });
    if (!pose) return false;
    const shown = visible(token), strength = plain() ? 0 : quiet && FLASHING.has(view.styleId) ? CALM_EFFECT : 1;
    const layout = layoutOf(item, pose, (s) => letters.get(s, view.style.font).inkWidth, unit);
    layout.forEach((p, i) => {
      const part = (text.parts[i] ??= hold(p.text, view.style.font));
      if (!part.mesh) {
        const mesh = shown && p.alpha > 0 ? meshOf(part, p.look) : null;
        if (!mesh) return;
        part.mesh = mesh; text.box.addChild(mesh);
        // The stroke is ready behind the number whichever of them compiled first.
        text.box.children.sort((a, b) => text.parts.findIndex((q) => q.mesh === a) - text.parts.findIndex((q) => q.mesh === b));
      }
      const { mesh, string } = part, u = mesh.shader.uniforms;
      mesh.visible = shown && p.alpha > 0;
      if (!mesh.visible) return;
      const w = p.look === "brush" ? string.inkWidth + 190 : string.w, h = p.look === "brush" ? 150 : string.h;
      mesh.position.set(p.x, p.y); mesh.rotation = p.rotation; mesh.scale.set(w * p.scale, h * p.scale);
      u.uSize = [w, h]; u.uTime = pose.t; u.uLife = pose.life; u.uEnd = p.end; u.uAmt = p.effect * strength; u.uSeed = p.seed;
      u.uAlpha = p.alpha; u.uGrow = p.grow; u.uHollow = p.hollow; u.uLetter = LETTER[view.style.letter] ?? 0; u.uC = rgb(p.color);
    });
    return true;
  }
  const hold = (string, font) => { const s = letters.get(string, font); s.held++; return { string: s, mesh: null }; };

  function frame() {
    if (!canvas()?.interface || !root || root.destroyed || host !== canvas().interface) return clear();
    const time = now(), live = new Set(placer.live(time));
    placer.settle(time);
    texts = texts.filter((text) => { if (live.has(text.item) && draw(text, time)) return true; drop(text); text.box.destroy(); return false; });
    if (!texts.length) rest();
  }
  function clear() {
    for (const text of texts) { drop(text); if (!text.box.destroyed) text.box.destroy(); }
    texts = []; placer.clear(); rest();
    if (root && !root.destroyed) root.destroy();
    root = host = null;
  }

  return {
    // False when this text cannot be drawn now, so the caller lets the system's own text show instead.
    show(view) {
      const token = tokenOf(view.tokenId);
      if (!token || !visible(token) || !canvas()?.interface || !drawable(programOf(view.look)) || !place()) return false;
      const source = view.sourceTokenId && view.sourceTokenId !== view.tokenId ? tokenOf(view.sourceTokenId) : null, time = now();
      const item = placer.add(view, time, { dir: blowDirection(source?.center, token.center, Boolean(source && visible(source))), place: conditionsAt() });
      const box = new PIXI.Container(); root.addChild(box);
      const text = { item, parts: [], box };
      texts.push(text);
      // A line this one replaced, and the oldest beyond what a screen can hold.
      const live = new Set(placer.live(time));
      texts = texts.filter((t) => { if (live.has(t.item)) return true; drop(t); t.box.destroy(); return false; });
      while (texts.length > MOST) { const old = texts.shift(); drop(old); old.box.destroy(); }
      return true;
    },
    dropToken(id) { texts = texts.filter((t) => { if (t.item.view.tokenId !== id) return true; drop(t); t.box.destroy(); return false; }); if (!texts.length) rest(); },
    clear, count: () => texts.length,
    // For compiling ahead (shell/floating-text.mjs).
    programs: (looks) => looks.map(programOf),
  };
}
