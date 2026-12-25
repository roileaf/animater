// Floating text: the style window's live preview. It draws with the map's own renderer (its shaders are already
// compiled) into a small picture, copied to the window's canvas thirty times a second while the window is open.
import { describeFloat, normalizeStyles } from "./float-styles.mjs";

const EVERY = 33, HEIGHT = 140, SCALE = 0.7; // smaller than on the map, so the largest size still fits
export function createFloatPreview({ PIXI, element, renderer, makeStage, ImageData = globalThis.ImageData, every = (f, ms) => setInterval(f, ms), cancel = (id) => clearInterval(id) }) {
  const layer = new PIXI.Container(), scene = new PIXI.Container(), ground = new PIXI.Graphics(), ticks = new Set(), context = element.getContext("2d");
  const token = { id: "preview", center: { x: 0, y: 0 }, w: 10, h: 10, visible: true };
  layer.scale?.set(SCALE); scene.addChild(ground); scene.addChild(layer);
  const stage = makeStage({ canvas: () => ({ interface: layer, dimensions: { uiScale: 1 }, app: { ticker: { add: (f) => ticks.add(f), remove: (f) => ticks.delete(f) } } }), tokenOf: () => token, visible: () => true });
  let picture = null, timer = null, now = null, seen = false, over = false;

  const play = () => { const view = describeFloat({ ...now.fact, tokenId: token.id }, { isGM: true, misses: true, styles: now.styles }); if (!view) return; token.center = { x: element.width / 2 / SCALE, y: (HEIGHT * (view.list ? 0.2 : 0.72)) / SCALE }; stage.show(view); };
  function sized() {
    const width = Math.max(200, Math.round(element.clientWidth || 480));
    if (picture?.width === width) return;
    picture?.destroy(true); picture = PIXI.RenderTexture.create({ width, height: HEIGHT, resolution: 1 });
    element.width = width; element.height = HEIGHT;
    ground.clear(); ground.beginFill(0x4b4a35); ground.drawRect(0, 0, width, HEIGHT); ground.endFill();
  }
  function frame() {
    // Foundry fills a window before putting it in the page: until then wait, and only once it has been there is it gone.
    if (!element.isConnected) return seen ? stop() : undefined;
    seen = true;
    const draw = renderer();
    if (!draw) return undefined;
    sized();
    if (!stage.count()) play();
    for (const f of [...ticks]) f();
    draw.render(scene, { renderTexture: picture, clear: true });
    context.putImageData(new ImageData(new Uint8ClampedArray(draw.extract.pixels(picture)), picture.width, picture.height), 0, 0);
    return undefined;
  }
  function stop() {
    if (over) return;
    over = true;
    if (timer != null) cancel(timer);
    timer = null; stage.clear(); picture?.destroy(true); picture = null;
    scene.destroy({ children: true });
  }
  return {
    show(fact, styles) { if (over) return; now = { fact, styles: normalizeStyles(styles) }; stage.clear(); timer ??= every(frame, EVERY); frame(); },
    stop,
  };
}
