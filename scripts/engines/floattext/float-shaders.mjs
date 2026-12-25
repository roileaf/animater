// Floating text: one small shader per look, all sharing the lettering in HEAD and TAIL. Ours, from the approved mock.
// Each look has up to two pieces: `warp` moves the letters (w, in letter pixels), `paint` colours them.
//   uLife 0..1 over the text's life, uEnd 0..1 as it breaks up, uAmt how strong the effect is.
//   d distance into the ink (px), fill/outer the letter and its outline, col the ink, ink the outline,
//   keep 0..1 how much is left, add light on top, ext/extA something behind the letters (frost, smoke, drips).
export const VERTEX = `#version 300 es
precision highp float;
in vec2 aVertexPosition;
uniform mat3 projectionMatrix;
uniform mat3 translationMatrix;
out vec2 vUv;
void main() {
  vUv = aVertexPosition + .5;
  gl_Position = vec4((projectionMatrix * translationMatrix * vec3(aVertexPosition, 1.)).xy, 0., 1.);
}`;

const HEAD = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 o;
uniform sampler2D uT;
uniform vec2 uSize;
uniform float uTime, uLife, uEnd, uAmt, uSeed, uAlpha, uGrow, uHollow, uLetter;
uniform vec3 uC;
float h1(vec2 p) { p = fract(p * vec2(123.34, 345.45)); p += dot(p, p + 34.345); return fract(p.x * p.y); }
vec2 h2(vec2 p) { float n = h1(p); return vec2(n, h1(p + n + 7.1)); }
float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h1(i), h1(i + vec2(1, 0)), f.x), mix(h1(i + vec2(0, 1)), h1(i + vec2(1, 1)), f.x), f.y); }
float fbm(vec2 p) { float a = .5, s = 0.; for (int i = 0; i < 4; i++) { s += a * vn(p); p = p * 2.03 + vec2(17.3, 9.1); a *= .5; } return s / .9375; }
float sd(vec2 p) { return texture(uT, p / uSize).r; }
`;
// Broken into plates. xy the plate's own hash, z the distance to the nearest seam, w to its centre (squared).
const CELLS = `vec4 cells(vec2 p) {
  vec2 n = floor(p), f = p - n, mr, mg; float md = 9.;
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) { vec2 g = vec2(i, j), r = g + h2(n + g) - f; float d = dot(r, r); if (d < md) { md = d; mr = r; mg = g; } }
  float e = 9.;
  for (int j = -2; j <= 2; j++) for (int i = -2; i <= 2; i++) { vec2 g = mg + vec2(i, j), r = g + h2(n + g) - f; if (dot(mr - r, mr - r) > 1e-4) e = min(e, dot(.5 * (mr + r), normalize(r - mr))); }
  return vec4(h2(n + mg + 3.7), e, md);
}
`;
// Sparks and motes that leave the letters and drift.
const MOTES = `float motes(vec2 p, vec2 v, float sc, float size, float near) {
  float s = 0.;
  for (int k = 0; k < 2; k++) {
    vec2 q = p / sc - v * uTime + float(k) * 13.7 + uSeed, i = floor(q), f = q - i, c = .25 + .5 * h2(i + float(k));
    float on = step(.62, h1(i + 5.3));
    vec2 at = (i + c + v * uTime - float(k) * 13.7 - uSeed) * sc;
    float d = sd(at), a = smoothstep(-near, -4., d) * (1. - smoothstep(-2., 8., d));
    s += on * a * smoothstep(size, size * .35, length(f - c) * sc) * (.55 + .45 * sin(uTime * 7. + h1(i) * 40.));
  }
  return s;
}
`;
const START = `void main() {
  vec2 p = vUv * uSize, c = uSize * .5, q = (p - vec2(0, c.y)) / 110. + uSeed, w = vec2(0);
  float A = uAmt, t = uTime;
  vec3 L = mix(uC, vec3(1., .985, .94), .62), B = uC, D = uC * uC * .42, ink = mix(vec3(.055, .04, .045), uC * .12, .5);
`;
// The lettering itself: painted (stepped brush tones), metal (a bevel) or plain, lit from the top left.
const letters = (thin) => `
  vec2 pw = p + w;
  float d = sd(pw), oW = (uLetter < .5 ? 7.5 : uLetter < 1.5 ? 5. : 4.) - ${thin};
  vec2 g = vec2(sd(pw + vec2(3, 0)) - sd(pw - vec2(3, 0)), sd(pw + vec2(0, 3)) - sd(pw - vec2(0, 3))) / 6.;
  float fill = smoothstep(-.9, .9, d), outer = smoothstep(-oW - 1., -oW + 1., d + (uLetter < .5 ? (vn(q * 13.) - .5) * 3.2 : 0.));
  float bev = dot(g, vec2(.5, .85)), rim = smoothstep(uLetter > .5 && uLetter < 1.5 ? 11. : 9., 1., d), yy = (pw.y - c.y) / 80.;
  float br = fbm(vec2(q.x * 3. + q.y * 2., q.y * 16. - q.x * 5.)), tone;
  if (uLetter < .5) { tone = .60 - yy * .42 + bev * rim * .42 + (br - .5) * .42; float s = tone * 4.; tone = (floor(s) + smoothstep(.36, .64, fract(s))) / 4.; }
  else if (uLetter < 1.5) tone = .5 + bev * rim * .75 + .28 * sin(yy * 5. + .6) * (1. - rim);
  else tone = .72;
  tone = clamp(tone, 0., 1.);
  vec3 col = tone < .5 ? mix(D, B, tone * 2.) : mix(B, L, tone * 2. - 1.), add = vec3(0), ext = vec3(0);
  float keep = 1., extA = 0., n = fbm(q * 4.2), far = exp(min(d + oW, 0.) / 11.) * (1. - outer);
`;
const TAIL = `
  if (uHollow > 0.) keep *= 1. - uHollow * .72 * smoothstep(2., 5.5, d);
  if (uLetter < .5) ink *= .85 + .3 * br;
  float sh = smoothstep(-20., 0., sd(p - vec2(4., 7.) + w)) * .42 * (1. - smoothstep(0., .5, uEnd)), ea = clamp(extA, 0., 1.), oa = outer * keep;
  vec4 r = vec4(ext * ea, ea + sh * (1. - ea));
  r = vec4(mix(ink, col, fill) * oa + r.rgb * (1. - oa), oa + r.a * (1. - oa));
  r.rgb += add;
  o = vec4(min(r.rgb, vec3(1.)), r.a) * uAlpha;
}`;

// Plates that fly apart as the text ends (ice, stone).
const plates = (scale) => `vec4 ce = cells(q * ${scale}); w -= ((ce.xy - .5) * vec2(80., 60.) + normalize(p - c + .01) * 26.) * uEnd * uEnd;`;
const smoky = `w += (vec2(fbm(q * 3. + vec2(t * .5, 0)), fbm(q * 3. + vec2(3., t * .5))) - .5) * (2. + 34. * uEnd) * A;`;
const FADE = `keep = 1. - smoothstep(n * .5, n * .5 + .5, uEnd);`;
const PIECES = {
  painted: { paint: FADE },
  miss: { thin: "1.5", paint: `keep = .92 * (1. - smoothstep(0., 1., uEnd));` },
  fire: { uses: MOTES,
    warp: `w += (vec2(fbm(q * 5. + vec2(0, t * 1.1)), fbm(q * 5. + vec2(7., t * 1.1))) - .5) * (3. + 16. * uEnd) * A;`,
    paint: `float core = smoothstep(-1., 11., d + (fbm(q * 5. - vec2(0, t * .9)) - .5) * 15.);
  vec3 hot = mix(vec3(.90, .25, .03), B, smoothstep(0., .5, core)); hot = mix(hot, vec3(1., .89, .52), smoothstep(.5, 1., core)); col = mix(col, hot, .86 * A);
  float crust = smoothstep(.50, .60, fbm(q * 5.5 + 3.) + uEnd * .45 + uLife * .06); col = mix(col, vec3(.13, .045, .03), crust * .5 * A);
  float f = n - uEnd * 1.25 + .12; keep = smoothstep(.0, .03, f);
  float ember = smoothstep(.13, .0, f) * step(.01, uEnd); col = mix(col, vec3(1., .62, .18), ember); ink = mix(ink, vec3(.95, .30, .04), ember);
  add += vec3(1., .36, .06) * far * .42 * A * (1. - uEnd) + vec3(1., .55, .16) * motes(p, vec2(.12, -.5), 13., 2.6, 46.) * A;` },
  cold: { uses: CELLS, warp: plates("4.6"),
    paint: `vec3 ice = mix(mix(uC * .52, B, .6), vec3(.95, .99, 1.), smoothstep(.25, .95, ce.x * .65 + tone * .45)); col = mix(col, ice, .85 * A); col = mix(col, vec3(1.), smoothstep(.055, .0, ce.z) * .75 * A);
  vec4 c2 = cells(q * 9.); float spike = d + 9.5 * A * smoothstep(0., .16, uLife) * (.25 + c2.x * 1.25) - c2.w * 7.;
  ext = mix(vec3(.55, .77, .92), vec3(.97, 1., 1.), c2.y); extA = smoothstep(-oW - 1., -oW + 1.5, spike) * (1. - outer) * .93 * (1. - smoothstep(.0, .35, uEnd));
  ink = mix(ink, vec3(.10, .25, .37), .7 * A); keep = 1. - smoothstep(ce.y * .45 + .35, ce.y * .45 + .55, uEnd);` },
  electric: {
    warp: `w += vec2((step(.8, h1(vec2(floor(t * 16.), floor(p.y / 15.)))) * 7.) * (h1(vec2(floor(t * 21.), 3.)) - .5), 0) * A;`,
    paint: `float fl = .75 + .25 * vn(vec2(t * 17., 1.)), tk = floor(t * 13.); col = mix(col, mix(B, vec3(1.), smoothstep(0., 8., d) * .9), .8 * A) * mix(1., fl, .6 * A);
  for (int i = 0; i < 3; i++) {
    float fi = float(i), wander = (fbm(q * 4.6 + vec2(tk * 3.1 + fi * 9., fi * 4. + tk)) - .5) * 44., a = abs(d + 9. + fi * 4. + wander), gate = smoothstep(.46, .62, vn(q * 1.9 + vec2(tk * 1.7 + fi * 5., tk)));
    add += (mix(uC, vec3(1.), smoothstep(1.7, .4, a)) * smoothstep(2.1, .3, a) + uC * .28 * exp(-a / 4.)) * gate * A * smoothstep(-34., -14., d) * (1. - uEnd);
  }
  add += uC * far * .30 * A; keep = 1. - smoothstep(0., 1., uEnd * 1.7 - h1(vec2(floor(p.x / 9.), floor(t * 30.))) * .6);` },
  acid: { paint: `float f = fbm(q * 6.2) - (.17 + uLife * .17 + uEnd * .75) * mix(.55, 1., A) - smoothstep(9., 0., d) * .02; keep = smoothstep(-.01, .015, f);
  float e = smoothstep(.10, .0, f); col = mix(col, vec3(.90, 1., .46), e * .85); ink = mix(ink, vec3(.30, .46, .05), e);
  col = mix(col, B * vec3(.45, .62, .3), smoothstep(.5, .62, fbm(q * 7. + vec2(t * .2, 0))) * .4 * A); add += uC * vec3(.55, .8, .2) * far * .22 * A * (1. - uEnd);` },
  poison: { warp: `w += vec2(sin(q.y * 9. + t * 2.4), cos(q.x * 8. + t * 2.)) * (1.5 + 9. * uEnd) * A;`,
    paint: `float s = fbm(q * 2.7 + 2.2 * vec2(fbm(q * 2. + t * .35), fbm(q * 2. + 5. - t * .3)));
  vec3 m = mix(vec3(.18, .25, .10), mix(B, vec3(.86, .93, .50), .55), smoothstep(.34, .60, s)); m = mix(m, vec3(.42, .20, .46), smoothstep(.60, .74, s) * .6); col = mix(col, m, .82 * A);
  float hz = fbm(q * 2.6 - vec2(t * .25, t * .12)); ext = mix(uC * .35, uC, .4); extA = (1. - outer) * exp((d + oW) / 17.) * smoothstep(.32, .70, hz) * .85 * A * (1. - uEnd * .8);
  keep = 1. - smoothstep(n * .6, n * .6 + .4, uEnd);` },
  void: { warp: smoky,
    paint: `float core = smoothstep(1., 8., d + (fbm(q * 4. + t * .4) - .5) * 7.); col = mix(col, mix(mix(B, vec3(.95, .86, 1.), .55), vec3(.055, .02, .10), core), .95 * A);
  col += uC * .5 * smoothstep(.62, .78, fbm(q * 4.5 - vec2(t * .3))) * core * A;
  float hz = fbm(q * 3. - vec2(0., t * .35)); ext = vec3(.05, .015, .09); extA = (1. - outer) * exp((d + oW) / 15.) * smoothstep(.28, .62, hz) * .95 * A * (1. - uEnd);
  keep = 1. - smoothstep(n - .05, n + .25, uEnd * 1.2);` },
  radiant: { uses: MOTES,
    paint: `vec2 r7 = p - c; r7.x *= .55; float ray = smoothstep(.45, .95, vn(vec2(atan(r7.y, r7.x) * 7. + uSeed, t * .7))) * .8 + .25;
  add += vec3(1., .80, .36) * ray * exp(min(d + oW, 0.) / 24.) * (1. - outer) * .62 * A * (1. - uEnd);
  col = mix(col, mix(B, vec3(1., .985, .86), smoothstep(0., 9., d + tone * 4. - 2.)), .65 * A); ink = mix(ink, vec3(.38, .20, .03), .75 * A);
  keep = 1. - smoothstep(0., 1., uEnd); add += vec3(1., .93, .65) * fill * keep * uEnd * .8 + vec3(1., .9, .5) * motes(p, vec2(0., -.28), 17., 2.2, 44.) * A;` },
  force: { warp: `vec2 r8 = p - c; float l8 = length(r8); w += r8 / (l8 + 1.) * sin(l8 * .085 - t * 11.) * (1.2 + 5. * uEnd) * A;`,
    paint: `float ring = smoothstep(.55, 1., sin(l8 * .085 - t * 11.)); col = mix(col, vec3(.98, .95, 1.), ring * .55 * A);
  add += uC * (ring * .5 + .3) * far * .6 * A + uC * smoothstep(9., 0., abs(l8 - uEnd * 190.)) * (1. - uEnd) * step(.01, uEnd) * .7; keep = 1. - smoothstep(.0, 1., uEnd * 1.5 - (l8 / 300.));` },
  mental: { warp: `w += vec2(sin(p.y * .05 + t * 3.2), sin(p.x * .04 + t * 2.3)) * (1.6 + 10. * uEnd) * A;`,
    paint: `vec2 of = vec2(5. + 13. * uEnd, 0.) * A * (.7 + .6 * sin(t * 2.1)); float a1 = smoothstep(-2., .5, sd(pw + of)), a2 = smoothstep(-2., .5, sd(pw - of));
  add += (vec3(.95, .18, .62) * a1 + vec3(.16, .58, 1.) * a2) * (1. - fill) * .62 * A * (1. - uEnd); keep = 1. - smoothstep(.1, 1., uEnd);` },
  sonic: { warp: `w.x += sin(p.y * .30 + t * 34.) * (1.1 * (1. - uLife) + 6. * uEnd) * A;`,
    paint: `float l = -(d + oW), wave = smoothstep(.30, .08, abs(fract(l / 11. - t * 2.6) - .5)); ext = mix(uC, vec3(1.), .35); extA = wave * (1. - outer) * exp(-l / 19.) * .75 * A * (1. - uEnd); keep = 1. - smoothstep(.1, 1., uEnd);` },
  spirit: { warp: smoky,
    paint: `float s = fbm(q * 2.5 + vec2(t * .3, -t * .5)); col = mix(col, mix(uC * vec3(.52, .62, .78), vec3(1.), smoothstep(.3, .65, s)), .7 * A); ink = mix(ink, vec3(.13, .19, .31), .8 * A);
  keep = mix(1., .80 + .2 * s, A) * (1. - smoothstep(n * .5, n * .5 + .5, uEnd)); ext = vec3(.82, .90, 1.); extA = (1. - outer) * exp((d + oW) / 15.) * smoothstep(.42, .72, fbm(q * 3.6 + vec2(t * .35, -t * .8))) * .7 * A * (1. - uEnd);` },
  heal: { uses: MOTES,
    paint: `float sweep = smoothstep(.16, .0, abs((p.x + p.y * .4) / uSize.x - uLife * 2.2 + .2)); col = mix(col, vec3(.96, 1., .86), sweep * .75 * A); ink = mix(ink, uC * uC * .16, .75);
  add += uC * far * .26 * A * (1. - uEnd) + mix(uC, vec3(1.), .3) * motes(p, vec2(.05, -.3), 16., 2.5, 48.) * A; keep = 1. - smoothstep(0., 1., uEnd);` },
  // Cut in two along a slant; the halves slide apart.
  cut: { warp: `vec2 across = normalize(vec2(.52, 1.)); float side = dot(p - c, across), sg = sign(side); w -= vec2(1., -.52) * sg * 22. * uEnd * (uEnd * .5 + .5) + across * sg * 5. * smoothstep(0., .3, uEnd);`,
    paint: `col = mix(col, vec3(.60, .07, .06), smoothstep(.10, .62, yy + (br - .5) * .55) * .88 * A); keep = 1. - smoothstep(.35, 1., uEnd);
  add += vec3(1., .95, .88) * smoothstep(3.2, .0, abs(side)) * smoothstep(-26., 0., d) * smoothstep(.0, .06, uEnd) * (1. - smoothstep(.06, .4, uEnd));` },
  crack: { uses: CELLS, warp: plates("3.4"),
    paint: `float gr = smoothstep(.0, .22, uLife) * .045 + .02, ck = smoothstep(gr, gr * .3, ce.z + (vn(q * 20.) - .5) * .03) * step(.28, ce.x + .2);
  col = mix(col, D * .45, ck * .9 * A); col *= mix(1., .82 + .36 * ce.y, A); keep = 1. - smoothstep(ce.y * .45 + .3, ce.y * .45 + .5, uEnd);` },
  pierce: { paint: `vec2 r6 = p - c; col = mix(col, vec3(.58, .08, .07), smoothstep(26., 4., abs(r6.y) + (br - .5) * 20.) * .62 * A);
  keep = uEnd > .001 ? smoothstep(-2., 2., length(r6 * vec2(.45, 1.)) - uEnd * 130. + (n - .5) * 30. * uEnd) : 1.;` },
  fear: { warp: `w += (vec2(vn(vec2(p.x * .035, t * 24.)), vn(vec2(p.x * .035 + 40., t * 24.))) - .5) * (9. * (1. - .45 * uLife) + 16. * uEnd) * A;`,
    paint: `${FADE} col = mix(col, vec3(.93, .90, 1.), smoothstep(.45, .9, tone) * .5 * A); ext = vec3(.10, .05, .17); extA = (1. - outer) * exp((d + oW) / 14.) * (.55 + .25 * sin(t * 9.)) * A * (1. - uEnd);` },
  stun: { uses: MOTES, warp: `w += vec2(sin(t * 4.6 + p.y * .025) * 4., sin(t * 3.1 + p.x * .018) * 3.) * A;`,
    paint: `${FADE} vec2 of = vec2(cos(t * 4.6), sin(t * 4.6) * .6) * 12. * A; ext = mix(uC, vec3(1.), .3); extA = max(smoothstep(-2., .5, sd(pw + of)), smoothstep(-2., .5, sd(pw - of))) * (1. - outer) * .42 * (1. - uEnd);
  add += vec3(1., .88, .45) * motes(p, vec2(sin(t * .8) * .25, -.12), 19., 2.8, 46.) * A;` },
  slow: { paint: `${FADE} for (int i = 1; i <= 4; i++) { float fi = float(i); extA = max(extA, smoothstep(-3., .5, sd(p + vec2(fi * 13. * (1. - uEnd * .3), 0.))) * (.50 - fi * .10)); }
  ext = mix(uC * .6, uC, .5); extA *= (1. - outer) * A * (1. - uEnd); col = mix(col, col * vec3(.82, .92, 1.08), A);` },
  // Squeezed in the middle by an unseen fist.
  grab: { warp: `float grip = smoothstep(0., .10, uLife) * (1. + .22 * sin(t * 7.)) * (1. - uEnd); vec2 r4 = p - c; w += vec2(r4.x * .05, r4.y * (.12 + .62 * exp(-pow(r4.x / (uSize.x * .17), 2.)))) * grip * A;`,
    paint: `${FADE} col = mix(col, D, smoothstep(.45, .0, abs((p.x - c.x) / uSize.x * 2.4)) * .45 * A);` },
  blind: { paint: `${FADE} float fr = smoothstep(.0, .10, uLife * 1.9 - (p.x / uSize.x) * .75 + (n - .5) * .35), core = smoothstep(1.5, 5., d); col = mix(col, mix(vec3(.93, .92, .95), vec3(.035, .03, .045), core), fr * .96 * A);
  ext = vec3(.02, .018, .03); extA = (1. - outer) * exp((d + oW) / 20.) * smoothstep(.25, .6, fbm(q * 3. + t * .2)) * fr * A * (1. - uEnd);` },
  unseen: { paint: `${FADE} float core = smoothstep(1.5, 7., d), shimmer = smoothstep(.55, .95, vn(vec2(q.x * 3. + q.y * 2. - t * 1.4, q.y * 2.)));
  col = mix(vec3(.95, 1., 1.), mix(uC, vec3(1.), .4), core); keep *= mix(1., .16 + .45 * shimmer, core * A); ink = mix(ink, vec3(.13, .29, .34), A);` },
  blood: { uses: CELLS,
    paint: `${FADE} float st = smoothstep(.0, .16, uLife * 1.5 + .16 - fbm(q * 3.4) * .75); vec3 bl = mix(uC * uC * vec3(.74, .6, .8), min(uC * 1.21, vec3(1.)), tone); bl = mix(bl, vec3(1., .72, .66), smoothstep(.80, .97, tone + bev * rim * .3) * .7);
  col = mix(vec3(.92, .84, .76) * (.55 + .45 * tone), bl, mix(.55, 1., st) * A);
  vec4 dr = cells(q * 5.); float rad = dr.x * dr.x * .13 * smoothstep(0., .05, uLife) + 1e-4; ext = uC * vec3(.53, .13, .15); extA = smoothstep(rad, rad * .72, dr.w) * step(.35, dr.y) * smoothstep(-42., -14., d) * (1. - outer) * .95 * A * (1. - uEnd);` },
};
export const LOOKS = Object.freeze(Object.keys(PIECES));

// The brush stroke behind a critical. uSize is the stroke's own size, uGrow how far it has been pulled across.
const BRUSH = `${HEAD}${START}
  vec2 u = vec2(vUv.x, (vUv.y - .5) * 2.);
  float br = vn(vec2(u.x * 2.2 + uSeed, u.y * 17.)), lo = fbm(vec2(u.x * 4. + uSeed, u.y * 2.5)), edge = .60 + .16 * lo - .20 * pow(abs(u.x - .42) * 1.7, 2.);
  float body = smoothstep(edge + .05, edge - .05, abs(u.y + (lo - .5) * .18)), tip = uGrow * 1.12 - .06, dry = smoothstep(.45, 1., u.x) * .95;
  body *= smoothstep(tip + .02, tip - .05, u.x + br * .14) * smoothstep(.0, .05, u.x - br * .055) * smoothstep(dry - .32, dry - .12, br + .05);
  body *= 1. - smoothstep(1. - uEnd * 1.25 - .1, 1.05 - uEnd * 1.25, 1. - br * .6 - .4 * u.x);
  vec3 k = mix(uC * uC * .30, uC * .55, br * .55); k = mix(k, k * .45, smoothstep(edge - .28, edge, abs(u.y)));
  float a = body * uAlpha * .93; o = vec4(k * a, a);
}`;

const built = new Map();
export function fragmentFor(look) {
  if (look === "brush") return BRUSH;
  const name = PIECES[look] ? look : "painted";
  if (!built.has(name)) {
    const { uses = "", warp = "", thin = "0.", paint } = PIECES[name];
    built.set(name, `${HEAD}${uses}${START}  ${warp}${letters(thin)}  ${paint}${TAIL}`);
  }
  return built.get(name);
}
