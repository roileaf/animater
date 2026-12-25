// Floating text: lettering as distance fields. Every pixel holds how far it is from the edge of the ink, in pixels
// (positive inside), which is what lets the shaders burn, crack and outline the letters. A letter's field takes
// about a millisecond, so each is worked out once and strings are put together from them.
export const FONT_SIZE = 110, MARGIN = 74, REACH = 70;
const KEPT = 64;

// Squared distance to the nearest zero of f, in place: Felzenszwalb and Huttenlocher's lower envelope of parabolas,
// one pass down the columns and one along the rows.
function squaredDistances(f, w, h) {
  const m = Math.max(w, h), row = new Float32Array(m), at = new Int32Array(m), edge = new Float32Array(m + 1);
  const pass = (offset, step, n) => {
    for (let q = 0; q < n; q++) row[q] = f[offset + q * step];
    let k = 0; at[0] = 0; edge[0] = -1e20; edge[1] = 1e20;
    for (let q = 1; q < n; q++) {
      let x;
      do { const r = at[k]; x = (row[q] + q * q - row[r] - r * r) / (2 * q - 2 * r); } while (x <= edge[k] && --k > -1);
      k++; at[k] = q; edge[k] = x; edge[k + 1] = 1e20;
    }
    k = 0;
    for (let q = 0; q < n; q++) { while (edge[k + 1] < q) k++; const r = at[k]; f[offset + q * step] = (q - r) * (q - r) + row[r]; }
  };
  for (let x = 0; x < w; x++) pass(x, w, h);
  for (let y = 0; y < h; y++) pass(y * w, 1, w);
}

export function distanceField(alpha, w, h) {
  const n = w * h, outside = new Float32Array(n), inside = new Float32Array(n), out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const a = alpha[i] / 255;
    outside[i] = a >= 1 ? 0 : a <= 0 ? 1e20 : Math.max(0, 0.5 - a) ** 2;
    inside[i] = a <= 0 ? 0 : a >= 1 ? 1e20 : Math.max(0, a - 0.5) ** 2;
  }
  squaredDistances(outside, w, h); squaredDistances(inside, w, h);
  for (let i = 0; i < n; i++) out[i] = Math.max(-REACH, Math.min(REACH, Math.sqrt(inside[i]) - Math.sqrt(outside[i])));
  return out;
}

// Several letters in one field: at every pixel, the nearest letter counts.
export function composeField(glyphs, w, h) {
  const out = new Float32Array(w * h).fill(-REACH);
  for (const g of glyphs) {
    const from = Math.max(0, -g.x), to = Math.min(g.w, w - g.x), rows = Math.min(h, g.h);
    for (let y = 0; y < rows; y++) for (let x = from; x < to; x++) {
      const v = g.field[y * g.w + x], i = y * w + g.x + x;
      if (v > out[i]) out[i] = v;
    }
  }
  return out;
}

// 32 to 16 bit floats. The fields stay within ±70 and never need denormals: anything that small is 0.
const single = new Float32Array(1), bits = new Uint32Array(single.buffer);
export function toHalf(values) {
  const out = new Uint16Array(values.length);
  for (let i = 0; i < values.length; i++) {
    single[0] = values[i];
    const b = bits[0], exponent = ((b >>> 23) & 255) - 112;
    out[i] = exponent <= 0 ? 0 : ((b >>> 16) & 0x8000) | (exponent << 10) | ((b >>> 13) & 0x3ff);
  }
  return out;
}

// Hebrew, Arabic, Syriac, Indic, Thai, Khmer...: letters that join, stack or run right to left. The browser lays the
// whole string out; taking it apart would spell it wrong.
export const needsShaping = (text) => /[\u0590-\u08FF\u0900-\u109F\u1780-\u17FF\uFB1D-\uFDFF\uFE70-\uFEFF]/.test(text);

export function createLetters({ PIXI, document }) {
  const canvas = document.createElement("canvas"), context = canvas.getContext("2d", { willReadFrequently: true });
  const glyphs = new Map(), strings = new Map();
  const css = (font) => `700 ${FONT_SIZE}px "${font}"`;
  const widthOf = (text) => context.measureText(text).width;
  // A font still loading draws in the browser's fallback. That is good enough to show, but not to keep.
  const ready = (font) => { try { return document.fonts?.check?.(css(font)) !== false; } catch { return true; } };

  function drawField(text, font) {
    context.font = css(font);
    const advance = widthOf(text), w = Math.ceil(advance) + MARGIN * 2, h = FONT_SIZE + MARGIN * 2;
    canvas.width = w; canvas.height = h; // this also clears it, and forgets the font
    context.font = css(font); context.textBaseline = "alphabetic"; context.fillStyle = "#fff";
    const digit = context.measureText("0"), pixels = (context.fillText(text, MARGIN, h / 2 + (digit.actualBoundingBoxAscent - digit.actualBoundingBoxDescent) / 2), context.getImageData(0, 0, w, h).data);
    const alpha = new Uint8ClampedArray(w * h);
    for (let i = 0; i < alpha.length; i++) alpha[i] = pixels[i * 4 + 3];
    return { field: distanceField(alpha, w, h), w, h, advance };
  }
  function glyph(char, font, known) {
    const key = `${font}|${char}`, kept = glyphs.get(key);
    if (kept) return kept;
    const made = drawField(char, font);
    if (known) glyphs.set(key, made);
    return made;
  }
  function build(text, font, known) {
    if (needsShaping(text)) { const whole = drawField(text, font); return { parts: [{ ...whole, x: 0 }], h: whole.h, inkWidth: whole.advance }; }
    const chars = [...text], fields = new Map();
    for (const char of chars) if (!fields.has(char)) fields.set(char, glyph(char, font, known));
    context.font = css(font);
    let before = "";
    // Placed by the width of the text up to and including each letter, which keeps the font's own kerning.
    const parts = chars.map((char) => { before += char; const g = fields.get(char); return { ...g, x: Math.round(widthOf(before) - g.advance) }; });
    return { parts, h: FONT_SIZE + MARGIN * 2, inkWidth: widthOf(text) };
  }
  function textureOf(field, w, h) {
    const resource = new PIXI.BufferResource(toHalf(field), { width: w, height: h });
    return new PIXI.Texture(new PIXI.BaseTexture(resource, {
      format: PIXI.FORMATS.RED, type: PIXI.TYPES.HALF_FLOAT, scaleMode: PIXI.SCALE_MODES.LINEAR, mipmap: PIXI.MIPMAP_MODES.OFF, alphaMode: PIXI.ALPHA_MODES.NPM, wrapMode: PIXI.WRAP_MODES.CLAMP,
    }));
  }
  return {
    // { texture, w, h, inkWidth, held }. Whoever draws it counts itself in `held`, so it is not thrown away meanwhile.
    get(text, font) {
      const known = ready(font), key = `${known ? "" : "~"}${font}|${text}`, kept = strings.get(key);
      if (kept) { strings.delete(key); strings.set(key, kept); return kept; }
      const { parts, h, inkWidth } = build(text, font, known);
      const w = (Math.ceil(inkWidth) + MARGIN * 2 + 1) & ~1; // even: two bytes a pixel, and rows must be four byte aligned
      const made = { texture: textureOf(composeField(parts, w, h), w, h), w, h, inkWidth, held: 0 };
      strings.set(key, made);
      for (const [k, s] of strings) { if (strings.size <= KEPT) break; if (!s.held && s !== made) { strings.delete(k); s.texture.destroy(true); } }
      return made;
    },
    // Loads the font, so the first text is not drawn in the fallback.
    async load(font) { try { await document.fonts?.load?.(css(font)); } catch { /* the fallback, then */ } },
    // One letter worked out ahead. False when it was already there (or its font is not).
    prepare(char, font) { if (!ready(font) || glyphs.has(`${font}|${char}`)) return false; glyph(char, font, true); return true; },
    destroy() { for (const s of strings.values()) s.texture.destroy(true); strings.clear(); glyphs.clear(); },
  };
}
