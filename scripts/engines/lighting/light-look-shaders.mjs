// What each of Animater's light looks draws (lighting/light-looks.mjs), one GLSL function a look. All our own, worked out on
// tools/fx-gallery/light-looks-mock.html and light-reactions-mock.html, where Roi approved them (2026-12-11): all seen from
// straight above. Each is given `q`, the way from the light, `p`, a place on the map, and `d`, how far from the light, all in
// look pixels (62 to a square), and sets `m`, light falling on the map, and `g`, light in the air over it.
// Uniforms: R the light's reach, T its own clock (s), K its intensity (1 at Foundry's 5), C its colour, uDir the way it
// faces, B the creatures it heeds (from the light; z how much), A what the look remembers (lighting/light-reactions.mjs;
// x -99 when it heeds nobody), W a walk's rows, half its width, and whether it ends in a ring.

export const LOOK_HEADER = `
uniform float R, T, K, lkPower;
uniform vec2 uDir, lkPlace;
uniform vec3 C, B[4];
uniform vec4 A, W;
float h1(float n){ return fract(sin(n * 12.9898) * 43758.5453); }
float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
vec2 h22(vec2 p){ return vec2(h21(p), h21(p + 17.17)); }
float h31(vec3 p){ p = fract(p * vec3(.1031, .1130, .0973)); p += dot(p, p.yzx + 33.33); return fract((p.x + p.y) * p.z); }
float n2(vec2 p){ vec2 i = floor(p), f = fract(p), u = f*f*(3.-2.*f); return mix(mix(h21(i), h21(i+vec2(1,0)), u.x), mix(h21(i+vec2(0,1)), h21(i+vec2(1,1)), u.x), u.y); }
float n3(vec3 p){ vec3 i = floor(p), f = fract(p), u = f*f*(3.-2.*f);
  return mix(mix(mix(h31(i), h31(i+vec3(1,0,0)), u.x), mix(h31(i+vec3(0,1,0)), h31(i+vec3(1,1,0)), u.x), u.y), mix(mix(h31(i+vec3(0,0,1)), h31(i+vec3(1,0,1)), u.x), mix(h31(i+vec3(0,1,1)), h31(i+vec3(1,1,1)), u.x), u.y), u.z); }
float fbm(vec3 p){ return n3(p) * .53 + n3(p * 2.03 + 7.1) * .3 + n3(p * 4.1 + 3.7) * .17; }
mat2 rot(float a){ float s = sin(a), c = cos(a); return mat2(c, -s, s, c); }
float seg(vec2 p, vec2 a, vec2 b){ vec2 e = b - a, q = p - a; return length(q - e * clamp(dot(q, e) / dot(e, e), 0., 1.)); }
float ragged(vec2 p){ return (n2(p * .02) - .5) * 22. + (n2(p * .07) - .5) * 6.; }
float reach(float d){ return smoothstep(R, R * .25, d); }
`;

export const LOOK_BODIES = Object.freeze({
rune: `
// A rune on a -1..1 field: an upright stave, and two or three strokes off it that never repeat the last one's height.
float rune(vec2 p, float n){ float d = seg(p, vec2(0., -.9), vec2(0., .9)), k = mod(n, 6.), s = mod(n, 2.) < .5 ? 1. : -1.; p.x *= s;
  if (k < 1.) { d = min(d, seg(p, vec2(0., -.9), vec2(.6, -.45))); d = min(d, seg(p, vec2(.6, -.45), vec2(0., 0.))); }
  else if (k < 2.) { d = min(d, seg(p, vec2(0., -.85), vec2(.6, -.3))); d = min(d, seg(p, vec2(0., -.3), vec2(.6, .25))); }
  else if (k < 3.) { d = min(d, seg(p, vec2(0., -.35), vec2(-.6, -.9))); d = min(d, seg(p, vec2(0., -.35), vec2(.6, -.9))); }
  else if (k < 4.) { d = min(d, seg(p, vec2(0., -.6), vec2(.55, -.15))); d = min(d, seg(p, vec2(.55, -.15), vec2(0., .3))); d = min(d, seg(p, vec2(0., .3), vec2(.55, .85))); }
  else if (k < 5.) { d = min(d, seg(p, vec2(-.5, -.3), vec2(.5, .3))); }
  else { d = min(d, seg(p, vec2(.65, -.9), vec2(.65, .9))); d = min(d, seg(p, vec2(0., -.4), vec2(.65, .2))); }
  return d; }
void look(vec2 q, vec2 p, float d, out vec3 m, out vec3 g){
  q += (vec2(n2(p * .06), n2(p * .06 + 40.)) - .5) * 4.; d = length(q);                       // drawn by hand
  float S = R * .74, u = A.x > -50. ? A.x : mod(T, 10.), a = fract(atan(q.y, q.x) / 6.28318 + .25 + 1. / 24.), N = 12., id = min(floor(a * N), N - 1.), w = a * N - id - .5;
  float flare = smoothstep(5.1, 5.5, u) * exp(-max(0., u - 5.5) * .75), gone = 1. - smoothstep(7.6, 9.2, u);
  float on = smoothstep(0., .35, u - id * .42) * gone, fresh = exp(-max(0., u - id * .42) * 2.2) * step(0., u - id * .42) * gone;
  float H = S * .105, r = S * .83; vec2 l = vec2(w / N * 6.28318 * r, r - d) / H; float gd = rune(l * 1.25, id) * H / 1.25;
  float chalk = .72 + .28 * n2(p * .35), line = smoothstep(2.4, .8, gd) * chalk, halo = exp(-gd / 7.);
  float rings = min(min(abs(d - S), abs(d - S * .965)), abs(d - S * .69)), rl = smoothstep(2., .5, rings) * chalk, rh = exp(-rings / 8.);
  float star = 1e3; for (int i = 0; i < 7; i++) { float k = float(i) * 2.692794 - 1.5708; star = min(star, seg(q, vec2(cos(k), sin(k)) * S * .69, vec2(cos(k + 2.692794), sin(k + 2.692794)) * S * .69)); }
  float sl = smoothstep(2., .5, star) * chalk, sh = exp(-star / 10.), swept = smoothstep(-.2, .3, u - a * N * .42) * gone * min(1., smoothstep(0., .8, a * N) + smoothstep(4.6, 5.4, u));
  // The floor: each rune a small pool, joined as its neighbours wake; the flare fills the ring.
  float pool = 0.; for (int i = 0; i < 12; i++) { float k = float(i), b = k / 12. * 6.28318 - 1.5708; vec2 o = q - vec2(cos(b), sin(b)) * r; pool += smoothstep(-.1, .5, u - k * .42) * exp(-dot(o, o) / (S * S * .034)); }
  pool *= gone;
  float fill = flare * smoothstep(R, S * .55, d);
  m = C * (pool * 1.05 + fill * 1.05 * K) + vec3(.04) * fill;
  float ink = line * (.06 + on * (.75 + fresh * .6)) + rl * (.05 + swept * .42) + sl * (.04 + flare * .95 + swept * .05);
  g = mix(C, vec3(1.), .35 + .35 * flare) * ink + C * (halo * on * (.2 + fresh * .35) + rh * swept * .1 + sh * flare * .28) * K;
}
`,
scanner: `
void look(vec2 q, vec2 p, float d, out vec3 m, out vec3 g){
  float v = dot(q, uDir), x = dot(q, vec2(-uDir.y, uDir.x)), H = R * .27, P = 5., u = mod(T, P) / P;
  float there = u < .5 ? u * 2. : 2. - u * 2., s = R * (.02 + .96 * there * there * (3. - 2. * there)), way = u < .5 ? 1. : -1.;
  float behind = (s - v) * way, side = smoothstep(H + 3., H - 5., abs(x)), in_ = side * step(0., v) * step(v, R);
  float line = exp(-abs(v - s) / 1.3), soft = exp(-abs(v - s) / 13.), wash = behind > 0. ? exp(-behind / (R * .14)) : 0.;
  vec2 c = vec2(v, x) / 13.; vec2 f = fract(c) - .5; float dotty = smoothstep(.16, .06, length(f)) * (.45 + .55 * h21(floor(c)));
  float keep = behind > 0. ? exp(-behind / (R * .3)) : 0.;
  float edge = exp(-abs(abs(x) - H) / 1.6) * step(0., v) * step(v, R) * keep;
  m = C * (soft * 1.5 * smoothstep(H + 24., H - 6., abs(x)) + wash * 1.1 * in_);
  g = mix(C, vec3(1.), .55) * line * side * .95 + C * (soft * side * .28 + dotty * keep * in_ * .42 * K + edge * .3)
    + C * exp(-length(vec2(v * 3., max(0., abs(x) - H * .9))) / 7.) * .5;
  if (A.x > -50.) { vec2 o = abs(q - A.xy); float S = 34. + 14. * (1. - A.z), box = abs(max(o.x, o.y) - S); g += C * A.z * (smoothstep(1.8, .6, box) * step(S * .5, min(o.x, o.y)) * 1.1 + exp(-length(o) / 24.) * .18); m += C * A.z * exp(-length(o) / 46.) * .7; }
}
`,
runway: `
void look(vec2 q, vec2 p, float d, out vec3 m, out vec3 g){
  float v = dot(q, uDir), x = dot(q, vec2(-uDir.y, uDir.x)), P = 2.6, u = mod(T, P); m = vec3(0.); g = vec3(0.);
  for (int i = 0; i < 7; i++) { float k = float(i), at = mix(-R * .88, R * .88, k / 6.), a = u - .12 - k * .24; a += a < 0. ? P : 0.;
    float b = .07 + (a < .2 ? smoothstep(0., .2, a) : exp(-(a - .2) * 2.)) * (.75 + .25 * K);
    if (A.x > -50.) { float w = 0.; for (int c = 0; c < 4; c++) { float bv = dot(B[c].xy, uDir), bx = dot(B[c].xy, vec2(-uDir.y, uDir.x)); w = max(w, B[c].z * smoothstep(135., 95., abs(bx)) * exp(-pow((at - bv) / (R * .34), 2.))); } b = .05 + w * 1.05; }
    for (int j = 0; j < 2; j++) { vec2 o = vec2(v - at, x - (j == 0 ? -W.y : W.y)); float e = length(o), f = e + ragged(p) * .3;
      m += C * b * 2.1 / (1. + f * f / 900.) * smoothstep(150., 20., f);
      g += mix(C, vec3(1.), .55 * b) * smoothstep(5.8, 3.8, e) * (.16 + b) + C * exp(-e / 10.) * b * .5; } }
}
`,
beacon: `
void look(vec2 q, vec2 p, float d, out vec3 m, out vec3 g){
  float a = atan(q.y, q.x) - T * 1.5, two = 1.5708 - abs(mod(a, 3.14159) - 1.5708);           // how far round from the nearer beam
  float wide = .2 + 7. / (d + 22.), core = exp(-pow(two / wide, 2.)), skirt = exp(-pow(two / (wide * 2.4), 2.));
  float far = reach(d + ragged(p)) / (1. + d / (R * .55)), lamp = exp(-d / 26.);
  m = C * ((core * 3.2 + skirt * .85) * far * (.6 + .4 * K) + .22 * far + lamp * 1.6);
  g = C * (core * far * .16 + lamp * .55) + mix(C, vec3(1.), .75) * smoothstep(9., 3., d) * .9 + mix(C, vec3(1.), .4) * core * exp(-d / 60.) * .5;
}
`,
witch: `
void look(vec2 q, vec2 p, float d, out vec3 m, out vec3 g){
  float t = T * .17, w1 = fbm(vec3(q * .006, t * .8)), w2 = n3(vec3(q * .02 + 9., t * 1.6)), e = d * (1. + (w1 - .5) * .9) + (w2 - .5) * R * .1, L = 0.;
  for (int i = 0; i < 3; i++) { float c = t + float(i) / 3., f = fract(c), n = floor(c) * 7. + float(i) * 31., at = f * R * .98;
    float back = e < at ? exp(-(at - e) / (R * (.035 + .09 * f))) : exp(-(e - at) / (R * .022));      // a sharp front, a long soft tail
    float fray = mix(1., smoothstep(.32, .62, fbm(vec3(q * .016 + n, t * 1.5))), smoothstep(.15, .6, f));      // whole at first, torn as it goes
    L += back * fray * smoothstep(0., .15, f) * smoothstep(1., .45, f); }
  float low = reach(d + ragged(p)); vec3 cold = C.grb * .7 + C * .5, col = mix(C, cold, smoothstep(.4, .75, w1) * .55);
  float edge = smoothstep(R, R * .75, d); m = col * (L * 1.5 * K + low * (.28 + .3 * w2)) * edge; g = col * L * .13 * edge;
}
`,
ghost: `
void look(vec2 q, vec2 p, float d, out vec3 m, out vec3 g){
  float t = T * .2, life = .4 + .6 * smoothstep(.2, .75, n2(vec2(t * .9, 5.))); vec2 at = A.xy, o = q - at; life = mix(life, 1., A.z); float e = length(o);
  float turn = 1.25 * log(e / R + .16) + t * .15; vec2 s = rot(turn) * o / R; vec3 z = vec3(s * 3.4, t * .5); vec2 w = vec2(n3(z), n3(z + 11.)) - .5;
  float r = fbm(vec3(s * 3.2 + w * 1.9, t * .45 + 4.)), thread = pow(1. - abs(r * 2. - 1.), mix(8., 3.5, A.w)) * (1. - .72 * A.w) * smoothstep(R * .8, R * .12, e) * smoothstep(R * .02, R * .12, e);
  float pool = 1. / (1. + e * e / (R * R * .05)) * reach(d + ragged(p)), mott = .7 + .6 * fbm(vec3(p * .012, t * .6));
  m = C * pool * mott * 1.25 * life + C * thread * life * .6 * K; float core = exp(-e * e / 40.), halo = exp(-e / 17.);
  g = mix(C, vec3(1.), .7) * core * (.35 + .65 * life) + C * (halo * .5 * life + thread * .2 * life * K);
}
`,
fairy: `
// A slow drift, never a dart: two long loops each, well apart.
vec2 fly(float i, float t){ float a = h1(i), b = h1(i + 20.), c = h1(i + 40.), s = .1 + .1 * a, k = i * 2.39996; vec2 home = vec2(cos(k), sin(k)) * sqrt((i + .5) / 15.) * .72;
  return home + vec2(sin(t * s + a * 40.) + .45 * sin(t * s * 2.1 + b * 30.), cos(t * s * .87 + c * 40.) + .45 * cos(t * s * 1.9 + a * 50.)) * .14; }
vec2 shy(vec2 p){ for (int i = 0; i < 4; i++) { vec2 o = p - B[i].xy; float l = max(length(o), 1.); p += o / l * B[i].z * 84. * exp(-l * l / 9000.); } return p; }
void look(vec2 q, vec2 p, float d, out vec3 m, out vec3 g){
  m = C * .12 * reach(d + ragged(p)); g = vec3(0.); float rag = 1. + (n2(p * .05) - .5) * .4;
  for (int i = 0; i < 15; i++) { float f = float(i); if (f >= 5. + 6. * K) break; vec2 o = q - shy(fly(f, T) * R); float e = length(o);
    float glow = .72 + .28 * sin(T * (.35 + .3 * h1(f + 3.)) + f * 2.4), big = .75 + .5 * h1(f + 60.); vec3 c = mix(C, h1(f + 70.) < .5 ? C * vec3(1.7, .85, .5) : C * vec3(.6, 1., 2.1), h1(f + 80.));
    m += c * glow * big * 1.1 / (1. + e * e * rag / 330.) * smoothstep(R * .5, 10., e);
    g += mix(c, vec3(1.), .6) * glow * exp(-e * e / (14. * big)) * .9 + c * glow * exp(-e / (9. * big)) * .4; }
}
`,
holy: `
void look(vec2 q, vec2 p, float d, out vec3 m, out vec3 g){
  vec2 n = q / max(d, 1.); float t = T * .1; vec2 a = rot(t * .35) * n, b = rot(-t * .22) * n;
  float one = n3(vec3(a * 2.1, t)), two = n3(vec3(b * 4.6 + 5., t * 1.4)), three = n3(vec3(a * 9. + 2., t * 1.2));   // shafts broad, middling and fine
  float shaft = smoothstep(.36, .72, one * .58 + two * .3 + three * .12), out_ = smoothstep(R * .1, R * .42, d), len = R * (.72 + .28 * two);
  float f = smoothstep(len, R * .08, d + ragged(p) * .6), core = 1. / (1. + d * d / (R * R * .045)), breath = .93 + .07 * sin(T * .7);
  float L = core * .5 * f + f * mix(.55, shaft, out_) * .95 * (.5 + .5 * K);
  vec2 c = (p + vec2(T * 5., -T * 3.4)) / 34., i = floor(c), o = fract(c) - .2 - .6 * h22(i); float mote = exp(-dot(o, o) * 900.) * step(.45, h21(i + 9.)) * smoothstep(.2, 1., sin(T * (.6 + h21(i)) + h21(i + 4.) * 6.28));
  m = C * L * 1.5 * breath + vec3(.05) * core * f; g = C * (L * .05 + mote * f * .75 * (.3 + shaft));
}
`,
portal: `
void look(vec2 q, vec2 p, float d, out vec3 m, out vec3 g){
  float r = d / R, l = log(r + .02), t = T * .42; vec2 n = rot(1.15 * l + t * .25) * q / max(d, 1.);
  float far = fbm(vec3(n * 2.6, l * 1.1 + t)), fine = fbm(vec3(n * 7.5 + 3., l * 1.7 + t * 1.7));    // long along the pull, falling inward
  float streak = smoothstep(.48, .74, far * .55 + fine * .45 + .06), wob = r + (far - .5) * .06, M = .2 + .008 * sin(T * 1.1);
  float rim = exp(-abs(wob - M) / .014), glow = exp(-abs(wob - M) / .07), in_ = smoothstep(M + .01, M - .03, wob), f = smoothstep(1., .25, r + ragged(p) / R);
  vec2 s = rot(2.6 * l - t * 1.5) * q / R; float deep = fbm(vec3(s * 11., t * 1.2)); vec3 cold = mix(C, C.grb * vec3(.7, 1.1, 1.3), .5);
  m = C * (streak * f * 2.3 * K + glow * 1.4 + .28 * f) * (1. - in_ * .7);
  g = C * streak * f * smoothstep(.9, .25, r) * .2 * K + mix(C, vec3(1.), .55) * rim * (.55 + .45 * fine) + C * glow * .22 + in_ * mix(C * .25, cold * 1.1, smoothstep(.35, .75, deep)) * .8;
}
`,
dome: `
float cell(vec2 p){ vec2 s = vec2(1., 1.7320508), a = mod(p, s) - s * .5, b = mod(p - s * .5, s) - s * .5, c = dot(a, a) < dot(b, b) ? a : b; c = abs(c); return .5 - max(c.x, dot(c, vec2(.5, .8660254))); }
void look(vec2 q, vec2 p, float d, out vec3 m, out vec3 g){
  float D = R * .84, x = d / D, in_ = smoothstep(1.004, .992, x); vec3 up = vec3(q / D, sqrt(max(0., 1. - x * x)));
  vec2 s = q / D * (x > .001 ? asin(min(x, 1.)) / x : 1.); float e = cell(s * 6.2), line = smoothstep(.07, .015, e), rim = pow(min(x, 1.), 9.), hit = 0., blow = 0.;
  for (int i = 0; i < 2; i++) { float c = T / 3.4 + float(i) * .47, n = floor(c) * 13. + float(i) * 57., f = fract(c), a = h1(n) * 6.28318, k = .35 + .55 * h1(n + 3.);
    vec3 at = vec3(cos(a) * k, sin(a) * k, sqrt(1. - k * k)); float far = acos(clamp(dot(up, at), -1., 1.)), w = f * 1.7;
    hit += exp(-pow((far - w) / (.09 + .1 * f), 2.)) * pow(1. - f, 1.6) * smoothstep(0., .06, f); blow += exp(-far * far / .012) * exp(-f * 9.) * smoothstep(0., .06, f); }
  if (A.x > -50.) { hit *= .4; blow *= .4; }
  if (A.z > 0. && A.z < 1.) { vec3 at = normalize(vec3(A.xy, .24)); float f = A.z, far = acos(clamp(dot(up, at), -1., 1.)), w = f * 2.6; hit += exp(-pow((far - w) / (.1 + .12 * f), 2.)) * pow(1. - f, 1.2) * smoothstep(0., .07, f) * 2.6; blow += exp(-far * far / .06) * exp(-f * 4.) * smoothstep(0., .07, f) * 1.3; }
  hit *= K; float shim = .6 + .4 * fbm(vec3(s * 3., T * .3)), cells = line * (.025 + rim * .5 * shim + hit * .85) + (1. - line) * hit * .1;
  float wall = exp(-abs(d - D) / 2.2), air = exp(-abs(d - D) / 13.), spill = d > D ? exp(-(d - D) / (R * .09)) : pow(min(x, 1.), 5.);
  m = C * (spill * 1.5 + .3 * in_ + (cells * 1.5 + hit * .5 + blow * 2.) * in_) * smoothstep(R * 1.12, R * .9, d);
  g = mix(C, vec3(1.), .5) * wall * .7 * shim + C * (air * .26 + cells * in_ * .6) + mix(C, vec3(1.), .7) * blow * in_ * .55;
}
`,
water: `
// A net of light: the seams between slow swelling cells, as sun through water draws on a floor.
float seams(vec2 p, float t){ p += (vec2(n2(p * .8 + t), n2(p * .8 + 40. - t)) - .5) * .7; vec2 i = floor(p), f = fract(p); float a = 9., b = 9.;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 c = vec2(float(x), float(y)), h = h22(i + c), o = c + .5 + .42 * sin(t * 2.2 + h * 6.28) - f; float e = length(o); if (e < a) { b = a; a = e; } else if (e < b) b = e; }
  return b - a; }
void look(vec2 q, vec2 p, float d, out vec3 m, out vec3 g){
  float f = smoothstep(R, R * .35, d + ragged(p)), s1 = seams(q / R * 5.2, T * .2), s2 = seams(q / R * 7.4 + 30., T * .24), L = exp(-s1 * 9.) * .8 + exp(-s2 * 8.) * .45 + exp(-s1 * 4.) * exp(-s2 * 4.) * .9, big = .6 + .6 * n2(q / R * 2. + T * .06);
  m = C * f * (.16 + L * 1.55 * big * (.4 + .6 * K)); g = C * f * L * .05 * big;
}
`,
candles: `
void look(vec2 q, vec2 p, float d, out vec3 m, out vec3 g){
  m = vec3(0.); g = vec3(0.); float rag = 1. + (n2(p * .05) - .5) * .35;
  for (int i = 0; i < 11; i++) { float f = float(i); if (f >= 5. + 4. * K) break; float k = f * 2.39996 + .5 * h1(f); vec2 at = vec2(cos(k), sin(k)) * sqrt(f + .35) * R * .105, o = q - at; float e = length(o), sz = 6.5 + 4. * h1(f + 4.);
    // Each gutters in its own time: mostly steady, now and then pulled low and slow to come back.
    float low = smoothstep(.66, .84, n2(vec2(T * .22 + f * 9.7, f))), v = (.88 + .12 * n2(vec2(T * 2.2, f * 5.))) * (1. - .68 * low); vec2 lean = (vec2(n2(vec2(T * .8, f)), n2(vec2(T * .8, f + 30.))) - .5) * 3.2; if (A.x > -50.) { float air = 0.; for (int k = 0; k < 4; k++) air = max(air, B[k].z * exp(-pow(length(at - B[k].xy) / 125., 2.))); float gust = min(1., length(A.xy)) * air; lean += A.xy * air * 13.; v *= 1. - .88 * gust; }
    m += C * v * .3 / (1. + e * e * rag / (R * R * .05)) * smoothstep(R, R * .2, e);
    float wax = smoothstep(sz + .8, sz - .8, e), rim = smoothstep(2., .6, abs(e - sz + 1.4)), fl = exp(-dot(o - lean, o - lean) / 5.5);
    g += wax * (vec3(.34, .27, .18) * (.3 + v * .4) + rim * vec3(.12, .09, .05)) + (mix(C, vec3(1.), .7) * fl + C * exp(-length(o - lean) / 8.) * .5) * v; }
}
`,
gleam: `
// Light thrown back by a heap of gold: hundreds of small glints, each a facet that catches for a while.
void look(vec2 q, vec2 p, float d, out vec3 m, out vec3 g){
  float f = smoothstep(R, R * .15, d + ragged(p)); m = C * f * (.3 + .2 * n2(p * .03 + T * .05)); g = vec3(0.);
  for (int j = 0; j < 3; j++) { float s = j == 0 ? 24. : j == 1 ? 38. : 58., fj = float(j); vec2 c = rot(fj * .9 + .3) * q / s + fj * 31., i = floor(c), o = fract(c) - .5 - (h22(i) - .5) * .55; o = rot(h21(i + 3.) * 3.1) * o;
    float on = smoothstep(.45, .95, sin(T * (.45 + .5 * h21(i + 5.)) + h21(i + 8.) * 6.28)) * step(.42, h21(i + 2.)), shape = max(abs(o.x) * 1.0, abs(o.y) * 1.9), bit = smoothstep(.17, .05, shape);
    float close = smoothstep(R * (.95 - .12 * fj), R * .1, d); vec3 hue = mix(C, vec3(1., .95, .8), h21(i + 11.) * .5);
    m += hue * bit * on * close * (1.1 + 1.1 * K); g += hue * on * close * (exp(-dot(o, o) * 55.) * .22 + bit * .5 + (exp(-abs(o.x) * 46. - abs(o.y) * 7.) + exp(-abs(o.y) * 46. - abs(o.x) * 7.)) * .55) * K; }
}
`,
eyes: `
void look(vec2 q, vec2 p, float d, out vec3 m, out vec3 g){
  m = C * .1 * reach(d + ragged(p)); g = vec3(0.);
  for (int i = 0; i < 12; i++) { float f = float(i); if (f >= 4. + 4. * K) break; float k = f * 2.39996 + 1.; float c = T * .085 + h1(f) * 5., n = floor(c), u = fract(c);   // a pair opens, watches, shuts, and turns up elsewhere
    float r = sqrt((f + .6) / 12.) * .86; vec2 at = (vec2(cos(k), sin(k)) * r + (vec2(h1(f * 7. + n), h1(f * 11. + n + 3.)) - .5) * .22) * R, o = q - at;
    float wide = 7.5 + 4.5 * h1(f + 30.), a = (h1(f * 3. + n) - .5) * 1.1; o = rot(a) * o; float gap = wide * 1.35;
    float lid = smoothstep(.04, .1, u) * smoothstep(.82, .75, u), bl = fract(u * 4. + h1(f + 9.)); lid *= 1. - smoothstep(.035, 0., abs(bl - .5)) * step(.3, h1(f + n));
    vec2 gz = vec2(sin(T * .35 + f * 2.), cos(T * .27 + f)) * .2; float best = 1e4;
    for (int c = 0; c < 4; c++) { vec2 t = B[c].xy - at; float tl = length(t); lid *= 1. - B[c].z * smoothstep(105., 78., tl); if (B[c].z > .5 && tl < best) { best = tl; gz = rot(a) * t / max(tl, 1.) * .42; } }
    vec2 l = vec2(abs(o.x) - gap, o.y); l = rot(-.28 * sign(o.x) * 0. + .25) * l; float open = wide * .52 * lid, ex = l.x / wide, shape = abs(l.y) - open * (1. - ex * ex);   // an almond, slanted in
    float eye = smoothstep(.9, -.9, shape) * step(abs(ex), 1.) * step(.02, lid); vec2 gaze = gz * wide; float slit = smoothstep(1.7, .7, abs(l.x - gaze.x * sign(o.x)) + .02 * l.y * l.y);
    float halo = exp(-length(vec2(abs(o.x) - gap, o.y)) / (wide * 1.1)) * lid; vec3 c2 = mix(C, C * vec3(1.1, .75, .5), h1(f + 50.));
    g += mix(c2, vec3(1.), .25) * eye * (1. - slit * .95) * (.75 + .25 * (1. - abs(ex))) + c2 * halo * .16; m += c2 * halo * .5; }
}
`,
radar: `
void look(vec2 q, vec2 p, float d, out vec3 m, out vec3 g){
  float D = R * .9, a = atan(q.y, q.x), now = T * 1.1, behind = mod(now - a, 6.28318), in_ = smoothstep(D + 1., D - 1., d);
  float trail = exp(-behind * 1.5), line = exp(-behind * d / 1.6) + exp(-(6.28318 - behind) * d / 1.2); line = min(line, 1.) * step(4., d);
  float ring = 0.; for (int i = 1; i < 5; i++) ring = max(ring, smoothstep(1.3, .4, abs(d - D * float(i) / 4.)) * (i == 4 ? 1. : .4)); float cross_ = smoothstep(1.2, .4, min(abs(q.x), abs(q.y))) * .3;
  float tick = step(D * .94, d) * smoothstep(.06, .02, abs(fract(a / 6.28318 * 36. + .5) - .5)) * .8, blip = 0., bh = 0.;
  for (int i = 0; i < 7; i++) { float f = float(i); if (f >= 3. + 2.5 * K) break; float ba = h1(f + 2.) * 6.28318 + T * (.03 * (h1(f + 8.) - .5)), br = D * (.25 + .62 * h1(f + 5.)); vec2 o = q - vec2(cos(ba), sin(ba)) * br;
    float since = mod(now - ba, 6.28318), v = smoothstep(0., .12, since) * exp(-since * .62); blip += v * smoothstep(5.5, 2.5, length(o)); bh += v * exp(-length(o) / 11.); }
  m = C * in_ * (.1 + trail * 1.15) + C * .5 * exp(-max(0., d - D) / 22.) * smoothstep(R * 1.2, D, d) + C * bh * .6;
  g = C * in_ * (trail * .17 + (ring + cross_ + tick) * (.3 + trail * .35)) + mix(C, vec3(1.), .4) * (line * in_ * .75 + blip) + C * bh * .45;
}
`,
circuit: `
// Copper tracks run out from a chip, jog once at forty-five degrees and end in a pad; light runs along each in turn.
void look(vec2 q, vec2 p, float d, out vec3 m, out vec3 g){
  float B = R * .2, quad = q.x > abs(q.y) ? 0. : q.y > abs(q.x) ? 1. : -q.x > abs(q.y) ? 2. : 3.; vec2 w = quad < .5 ? q : quad < 1.5 ? vec2(q.y, -q.x) : quad < 2.5 ? -q : vec2(-q.y, q.x);
  float tr = 1e3, pulse = 0., pad = 1e3, padL = 0., glow = 0.;
  for (int i = 0; i < 7; i++) { float f = float(i), n = f + quad * 7., s = f - 3., y0 = s * B * .27, j = R * (.27 + .08 * abs(s) * .9 + .1 * h1(n)), sh = sign(s + .01) * (abs(s) * R * .062 + R * .03 * h1(n + 3.)), e = R * (.62 + .3 * h1(n + 6.)) - abs(s) * R * .05; e = max(e, max(abs(y0 + sh), j + abs(sh)) + 14.);
    vec2 a = vec2(B, y0), b = vec2(j, y0), c = vec2(j + abs(sh), y0 + sh), z = vec2(e, y0 + sh); float l1 = j - B, l2 = abs(sh) * 1.4142, l3 = e - c.x, all = l1 + l2 + l3;
    float d1 = seg(w, a, b), d2 = seg(w, b, c), d3 = seg(w, c, z), dd = min(d1, min(d2, d3)); float s1 = clamp(w.x - B, 0., l1), along = d1 <= dd ? s1 : d2 <= dd ? l1 + clamp(dot(w - b, (c - b) / max(l2, .1)), 0., l2) : l1 + l2 + clamp(w.x - c.x, 0., l3);
    float P = 3.4 + 2. * h1(n + 12.), u = mod(T + h1(n + 15.) * P, P) / P, head = u * (all + R * .5), back = head - along, v = back > 0. ? exp(-back / (R * .11)) : exp(back / 3.5);
    v *= step(h1(n + 18.), .45 + .5 * K); tr = min(tr, dd); pulse = max(pulse, v * smoothstep(2.1, .9, dd)); glow += v * exp(-dd / 8.); float pd = length(w - z); pad = min(pad, abs(pd - 3.6)); float hit = exp(-max(0., head - all) / (R * .14)) * smoothstep(all - 6., all + 4., head) * step(h1(n + 18.), .45 + .5 * K); padL += hit * (exp(-pd / 10.) + smoothstep(5., 3., pd)); }
  float chip = max(abs(q.x), abs(q.y)), box = abs(chip - B * .86), hum = .8 + .2 * sin(T * 1.3); float ic = smoothstep(1.8, .7, box) + smoothstep(1.4, .5, abs(chip - B * .5)) * .5, inside = smoothstep(B * .86, B * .8, chip);
  m = C * (glow * .8 + padL * .9 + .8 * exp(-max(0., chip - B * .8) / (R * .12)) * hum + .12 * reach(d)); float lines = smoothstep(1.6, .6, tr) * step(B * .86, chip) + smoothstep(1.5, .6, pad);
  g = C * (lines * .22 + glow * .16 + padL * .35 + inside * .14 * hum) + mix(C, vec3(1.), .55) * (pulse * step(B * .86, chip) * .95 + ic * .5 * hum);
}
`,
reactor: `
// A charge climbs round the ring piece by piece; when it is full it lets go, and a wave rolls out over the floor.
void look(vec2 q, vec2 p, float d, out vec3 m, out vec3 g){
  float P = 7., u = mod(T, P), full = smoothstep(0., 4.6, u), go = smoothstep(4.7, 5., u), fade = exp(-max(0., u - 5.) * 1.5), a = atan(q.y, q.x) / 6.28318 + .5, N = 18., r0 = R * .4;
  float w = fract(a * N) - .5, id = floor(a * N), half_ = abs(id - (N - 1.) * .5) / (N * .5); float lit = smoothstep(half_ - .04, half_ + .08, full * 1.1) * mix(1., fade, go);
  float bar = smoothstep(R * .024, R * .018, abs(d - r0)) * smoothstep(.43, .38, abs(w)), bh = exp(-abs(d - r0) / (R * .05)), thin = smoothstep(1.6, .6, abs(d - r0 * 1.13)) * .5 + smoothstep(1.6, .6, abs(d - r0 * .87)) * .5;
  float at = R * (.3 + .75 * (1. - exp(-max(0., u - 4.7) * 1.1))), wave = go * exp(-pow((d - at) / (R * (.05 + .05 * go)), 2.)) * smoothstep(P, 5.2, u) * smoothstep(R, R * .75, d);
  float core = exp(-d * d / (R * R * .018)), hum = .9 + .1 * sin(T * (1.2 + full * 1.2)), power = mix(.45 + .75 * full, .35 + .9 * fade, go), spoke = .75 + .25 * smoothstep(.4, .6, n2(vec2(a * 40., d * .03 - T * 1.2)));
  m = C * ((core * 1.3 + .55 * reach(d + ragged(p))) * power * hum * spoke + bh * lit * .9 + wave * 2.2 * K);
  g = mix(C, vec3(1.), .45) * bar * (.08 + lit * .85) + C * (bh * lit * .2 + thin * (.12 + .25 * power) + core * power * .3 + wave * .22);
}
`,
ball: `
// A mirror ball overhead: rows of small patches going round, wider apart and larger the further out.
void look(vec2 q, vec2 p, float d, out vec3 m, out vec3 g){
  m = C * .16 * reach(d + ragged(p)); g = vec3(0.); float x = d / R, k = log(x * 3.2 + .35) * 5.2; float a0 = atan(q.y, q.x) / 6.28318;
  for (int j = -1; j < 2; j++) { float row = floor(k) + float(j); float rr = (exp((row + .5) / 5.2) - .35) / 3.2 * R; if (rr < R * .06 || rr > R * .96) continue;
    float n = floor(7. + (row + 6.) * 2.1), a = fract(a0 - T * .018 + h1(row) * .5) * n, id = floor(a); vec2 l = vec2((a - id - .5) * 6.28318 * rr / n, d - rr); float s = R * (.012 + .03 * rr / R); l /= s;
    float box = length(max(abs(l) - vec2(.75, .55), 0.)) - .35, v = smoothstep(.35, -.25, box), h = h21(vec2(id, row + 40.)); if (h21(vec2(id, row)) > .55 + .3 * K) continue;
    vec3 c = h < .22 ? vec3(1., .3, .45) : h < .42 ? vec3(.35, .6, 1.) : h < .58 ? vec3(1., .75, .3) : h < .72 ? vec3(.55, .35, 1.) : vec3(1.); c = mix(c, vec3(1.), .15) * mix(C, vec3(1.), .2);
    float tw = .8 + .2 * sin(T * .6 + h * 30.), f = smoothstep(R, R * .55, rr); m += c * v * tw * f * 2.3; g += c * v * tw * f * .13; }
}
`,
patrol: `
void look(vec2 q, vec2 p, float d, out vec3 m, out vec3 g){
  vec2 al = vec2(-uDir.y, uDir.x); float P = 1.5, u = mod(T, P) / P, f = reach(d + ragged(p)) / (1. + d / (R * .5)); m = vec3(0.); g = vec3(0.); vec3 other = C.bgr * vec3(1.) + vec3(.06, .2, .1);
  for (int i = 0; i < 2; i++) { float s = i == 0 ? -1. : 1., ph = fract(u + (i == 0 ? 0. : .5)), v = smoothstep(0., .16, ph) * smoothstep(.62, .34, ph); vec3 c = i == 0 ? C : other; vec2 o = q - al * s * 17.; float e = length(o);
    float turn = atan(dot(o, al * s), dot(o, uDir)), lobe = .45 + .55 * pow(.5 + .5 * sin(turn), 1.5);    // each throws mostly to its own side
    m += c * v * f * lobe * 5.2 * (.6 + .4 * K) + c * v * exp(-e / 24.) * 1.2; vec2 b = vec2(dot(o, al), dot(o, uDir)); float lens = smoothstep(1., -1., max(abs(b.x) - 13., abs(b.y) - 5.));
    g += c * lens * (.14 + v * .8) + vec3(1.) * lens * v * .3 + c * v * (exp(-e / 18.) * .5 + f * .05); }
}
`,
weld: `
// Blue-white and shaking a little while the torch is on; then off, and the seam cools from yellow to dull red.
void look(vec2 q, vec2 p, float d, out vec3 m, out vec3 g){
  float P = 8., c = T / P, n = floor(c), u = fract(c) * P, on = smoothstep(.2, .6, u) * smoothstep(5.2, 4.9, u), len = 46.; vec2 dir = rot(h1(n) * .6 - .3) * uDir; float far = clamp((u - .4) / 4.6, 0., 1.);
  vec2 tip = dir * (far - .5) * len, o = q - tip; float e = length(o), shake = .9 + .1 * n2(vec2(T * 2.6, 2.)); float L = on * shake;
  float f = reach(d + ragged(p)) / (1. + e * e / (R * R * .07)); m = C * f * L * 2.9 * (.6 + .4 * K);
  float s = clamp(dot(q, dir) / len + .5, 0., 1.), bead = length(q - dir * (s - .5) * len), laid = step(s, far + .01), age = max(0., u - (.4 + s * 4.6)), heat = laid * exp(-age * .55) * step(.4, u); vec3 hot = heat > .6 ? vec3(1., .85, .5) : heat > .3 ? mix(vec3(1., .4, .08), vec3(1., .85, .5), (heat - .3) / .3) : vec3(1., .4, .08) * heat / .3;
  float ripple = .75 + .25 * sin(s * len * 1.1); m += vec3(1., .4, .12) * heat * exp(-bead / 24.) * 1.6;
  g = hot * smoothstep(3.4, 1.6, bead) * ripple * min(1., heat * 3.) + C * L * (exp(-e / 22.) * .55 + f * .05) + vec3(1.) * L * exp(-e * e / 26.);
  for (int i = 0; i < 14; i++) { float k = float(i), life = .9 + .5 * h1(k + 7.), t = mod(T + h1(k) * life, life), b = floor((T + h1(k) * life) / life), a = h1(k * 3. + b) * 6.28318, v = R * (.18 + .4 * h1(k * 5. + b)), x = t / life, r = v * (1. - exp(-3. * x));
    vec2 w = vec2(cos(a), sin(a)); float al = dot(o, w), ac = abs(dot(o, vec2(-w.y, w.x))), tail = 3. + 9. * (1. - x); float sp = smoothstep(1.7, .4, ac) * smoothstep(r - tail, r, al) * step(al, r + .8); g += mix(vec3(1., .85, .55), vec3(1., .35, .08), x) * sp * on * smoothstep(1., .6, x) * smoothstep(0., .15, x) * K * .9; }
}
`,
stars: `
vec2 star(float i){ float n = mod(i, 4.), k = floor(i / 4.), a = n * 1.5708 + .6; vec2 o = vec2((k - 2.) * .165, (mod(k, 2.) - .5) * .2 + (h1(i + 4.) - .5) * .22); return vec2(cos(a), sin(a)) * .47 + rot(h1(n + 2.) * 6.28) * o; }
void look(vec2 q, vec2 p, float d, out vec3 m, out vec3 g){
  float S = R * .92; vec2 s = rot(T * .025) * q; float cyc = mod(T * .22, 4.), link = 0., lh = 0., pts = 0., ph = 0., pool = 0.;
  for (int i = 0; i < 20; i++) { float f = float(i), grp = mod(f, 4.); vec2 a = star(f) * S; float e = length(s - a), tw = .65 + .35 * sin(T * (.4 + .5 * h1(f + 3.)) + f * 1.7), big = .7 + .9 * h1(f + 9.) * h1(f + 5.);
    float since = mod(cyc - grp + 4., 4.), on = smoothstep(0., .25, since) * smoothstep(1.35, .8, since);             // one figure at a time is drawn between its stars
    float v = tw * (.55 + .6 * on) * big; pts += smoothstep(2.6 * big, .8, e) * min(1., v + .2); ph += v * exp(-e / (6. * big)); vec2 o = s - a; pts += v * .5 * (exp(-abs(o.x) * 1.2 - abs(o.y) * .16) + exp(-abs(o.y) * 1.2 - abs(o.x) * .16)) * smoothstep(16., 2., e); pool += v / (1. + e * e / 330.);
    if (f < 16.) { vec2 b = star(f + 4.) * S; float l = seg(s, a, b), run = clamp(since * 3. , 0., 1.), al = clamp(dot(s - a, b - a) / dot(b - a, b - a), 0., 1.); float w = on * smoothstep(run + .02, run - .02, al - .01); link = max(link, w * smoothstep(1.5, .5, l)); lh += w * exp(-l / 7.); } }
  float an = atan(s.y, s.x) / 6.28318, rim = smoothstep(1.5, .5, abs(d - S)) + smoothstep(1.5, .5, abs(d - S * .95)), tick = smoothstep(S * .95, S * .955, d) * step(d, S) * smoothstep(.09, .03, abs(fract(an * 72.) - .5)); float dust = smoothstep(.62, .95, fbm(vec3(s * .012, T * .03)));
  m = C * ((pool * .85 + lh * .35) * K + reach(d + ragged(p)) * .3 + exp(-abs(d - S) / 12.) * .35 + dust * .3 * step(d, S));
  g = mix(C, vec3(1.), .6) * pts + C * (ph * .3 + link * .55 + lh * .07 + (rim * .3 + tick * .3) * smoothstep(.2, .7, n2(p * .05) + .35));
}
`,
coil: `
// Arcs crawl from a coil to the ground about it, each holding, writhing and letting go in its own time.
void look(vec2 q, vec2 p, float d, out vec3 m, out vec3 g){
  float arc = 0., halo = 0., foot = 0., sum = 0.;
  float lure = 0.; for (int i = 0; i < 4; i++) lure = max(lure, B[i].z * smoothstep(R, R * .82, length(B[i].xy)));
  for (int i = 0; i < 10; i++) { float f = float(i); if (f >= 2.5 + 2.5 * K && i < 6) continue; float P = 3. + 1.4 * h1(f + 2.), c = T / P + h1(f) * 4., n = floor(c), u = fract(c), v = smoothstep(0., .1, u) * smoothstep(1., .7, u);
    float a = (f + h1(f * 5. + n)) * 1.0472 + sin(T * .3 + f * 2.) * .14, len = R * (.45 + .45 * h1(f * 3. + n)); vec2 w = vec2(cos(a), sin(a));
    if (i < 6) v *= 1. - .65 * lure; else { vec3 b = i == 6 ? B[0] : i == 7 ? B[1] : i == 8 ? B[2] : B[3]; if (b.z < .01) continue; len = max(length(b.xy), 8.); w = b.xy / len; n = f; v = b.z * smoothstep(R, R * .82, len) * 1.15; } float s = dot(q, w) / len, side = dot(q, vec2(-w.y, w.x));
    float sc = clamp(s, 0., 1.), env = sin(sc * 3.14159) * .9 + .1, bend = (n2(vec2(sc * 4.5 + n * 7., T * .4 + f * 9.)) - .5) * .34 + (n2(vec2(sc * 13. + n * 3., T * .7 + f * 5.)) - .5) * .11 + (n2(vec2(sc * 34., T * .8 + f)) - .5) * .03;
    float off = length(vec2(side - bend * len * env, (s - sc) * len)); arc += v * smoothstep(2.4, .5, off); halo += v * exp(-off / 9.); vec2 end = q - w * len - vec2(-w.y, w.x) * bend * len * .1; foot += v * exp(-length(end) / 12.); sum += v; }
  float coil_ = exp(-d / 20.), f = reach(d + ragged(p)); m = C * (halo * 1.25 + foot * 1.6 + f * (.3 + .13 * sum) + coil_ * 1.2 * min(1.3, .5 + sum * .3));
  g = mix(C, vec3(1.), .75) * min(arc, 1.) * .95 + C * (halo * .26 + foot * .4 + coil_ * .5);
}
`,
heart: `
// Veins creep out over the ground from a thing that beats; each beat runs down them.
void look(vec2 q, vec2 p, float d, out vec3 m, out vec3 g){
  float x = d / R, P = 1.9, u = mod(T - x * .55, P); float beat = smoothstep(0., .1, u) * exp(-max(0., u - .1) * 5.) + .7 * smoothstep(.36, .46, u) * exp(-max(0., u - .46) * 4.2);
  vec2 n = q / max(d, 1.); float l = log(x + .06); vec2 wr = (vec2(n2(q * .022), n2(q * .022 + 50.)) - .5); vec2 a = n + wr * .55 * smoothstep(.02, .5, x);
  float v1 = abs(n3(vec3(a * 2.4, l * .55 + 2.)) - .5), v2 = abs(n3(vec3(a * 5.2 + 9., l * .9 + 5.)) - .5), grow = 1. - smoothstep(.55, 1., x + (n2(q * .03) - .5) * .35), w = mix(.085, .03, x);
  float big = smoothstep(w, w * .25, v1), small = smoothstep(w * 1.1, w * .2, v2) * smoothstep(.12, .35, x) * .7, vein = max(big, small) * grow, soft = (exp(-v1 * 14.) + .5 * exp(-v2 * 16.)) * grow;
  float core = exp(-d * d / (R * R * .012)), flesh = .7 + .5 * n2(q * .05 + T * .05); m = C * (soft * (.22 + beat * 1.5 * K) + core * (.7 + beat * 1.4) * (1. + .6 * max(0., A.x)) + reach(d + ragged(p)) * (.12 + beat * .22));
  g = C * (vein * (.12 + beat * .6) * flesh + core * (.22 + beat * .35)) + vec3(1., .75, .6) * vein * beat * beat * .25;
}
`,
prism: `
vec3 bow(float x){ return clamp(vec3(1.7 - abs(x - .16) * 4.2 + max(0., x - .84) * 4., 1.05 - abs(x - .45) * 4.4, 1.7 - abs(x - .76) * 4.2), 0., 1.); }
void look(vec2 q, vec2 p, float d, out vec3 m, out vec3 g){
  float x = d / R, a = atan(q.y, q.x); vec3 fan = vec3(0.); float white = 0.;
  for (int i = 0; i < 7; i++) { float f = float(i); if (f >= 3. + 3. * K) break; float spin = T * (i == 1 || i == 4 ? -.045 : .06), ctr = f * .8976 + h1(f) * .5 + spin, wide = .17 + .2 * h1(f + 4.), o = mod(a - ctr + 3.14159, 6.28318) - 3.14159, s = o / wide * .5 + .5;
    float start = .08 + .1 * h1(f + 7.), end = .85 + .25 * h1(f + 9.), body = smoothstep(start, start + .16, x) * smoothstep(end, end - .6, x), tw = .75 + .25 * sin(T * .5 + f * 2.1); float in_ = smoothstep(0., .3, s) * smoothstep(1., .7, s);
    fan += mix(bow(s), vec3(.75), .3) * in_ * body * tw * (.6 + .6 * n2(vec2(s * 5. + f * 9., T * .12))); float o2 = abs(mod(a - ctr - 1.9 - .5 * h1(f + 2.) + 3.14159, 6.28318) - 3.14159) * d; white += smoothstep(5. + x * 8., 1., o2) * smoothstep(.6, .1, x) * .22 * tw * step(f, 2.5); }
  float gem = 1e3; for (int i = 0; i < 6; i++) { float k = float(i) * 1.0472 + T * .06; gem = min(gem, 15. - dot(q, vec2(cos(k), sin(k)))); } float face = floor((a - T * .06) / 1.0472 + .5), fc = .4 + .6 * (.5 + .5 * sin(face * 2.1 + T * .5));
  float pool = exp(-x * x * 16.); m = C * (fan * 1.35 + vec3(white * .8 + pool * .45 + .1 * reach(d + ragged(p)))); g = C * (fan * .14 + white * .06) + C * step(0., gem) * (.35 * fc + .12) + vec3(.8) * smoothstep(1.4, .4, abs(gem)) * .7 + C * exp(-max(0., d - 13.) / 9.) * .2;
}
`,
veils: `
// Curtains of colour hanging in the air, lit hardest along their lower hem, folding slowly past each other.
void look(vec2 q, vec2 p, float d, out vec3 m, out vec3 g){
  vec3 L = vec3(0.); float f = smoothstep(R, R * .45, d + ragged(p) * 1.5); vec3 c1 = C, c2 = C.grb * vec3(.35, .75, 1.1) + C * .15, c3 = C.brg * .7 + vec3(.25, .05, .35);
  for (int i = 0; i < 3; i++) { float k = float(i), t = T * (.07 + .02 * k); vec2 s = rot(k * .5 - .4) * q / R; float y = s.y - (k - 1.) * .48 - (n2(vec2(s.x * 1.6 + k * 9., t)) - .5) * .75 - (n2(vec2(s.x * 4.2 + k * 5., t * 1.7)) - .5) * .2;
    float hem = y > 0. ? exp(-y / .035) : exp(y / (.2 + .1 * K)), ray = .5 + .65 * n2(vec2(s.x * 17. + y * 2., t * 2.4 + k * 3.)) * (.7 + .5 * n2(vec2(s.x * 41., t * 2.))), strong = .25 + .75 * smoothstep(.15, .6, n2(vec2(s.x * 1.3 - t * 1.5, k * 7. + 2.)));
    vec3 c = mix(c1, c2, smoothstep(0., -.22, y)); c = mix(c, c3, smoothstep(-.18, -.5, y) * .8); L += c * hem * ray * strong; }
  m = L * f * 1.0 + C * .07 * f; g = L * f * .14;
}
`,
mist: `
// Banks of mist rolling through the light: thick and thin, with real gaps the ground shows through.
void look(vec2 q, vec2 p, float d, out vec3 m, out vec3 g){
  float t = T * .07; vec2 s = q / R * 1.7; vec2 w = vec2(fbm(vec3(s * 1.1, t)), fbm(vec3(s * 1.1 + 5., t))) - .5; float a = fbm(vec3(s * 1.25 + w * 1.6 + vec2(t * 1.6, t * .5), t * .8)), b = fbm(vec3(s * 2.9 + w * 2.2 + vec2(t * 2.8, -t * .4), t * 1.1 + 8.));
  float bank = smoothstep(.44, .64, a * .72 + b * .28), top = smoothstep(.02, -.02, fbm(vec3((s + vec2(.05, .06)) * 1.25 + w * 1.6 + vec2(t * 1.6, t * .5), t * .8)) - a) , f = smoothstep(R, R * .45, d + ragged(p) * 1.5), near = 1. / (1. + d * d / (R * R * .16));
  m = C * f * (.3 + near * .25) * (1. - bank * .75); g = C * f * bank * (.75 + .55 * near) * (.72 + .28 * top) * (.6 + .4 * K);
}
`,
torches: `
// Animater's own fire seen from above (motion/light-flames.mjs), cut down to its flame: licks streaming out from the heart.
float fb(vec2 p){ float v = 0., a = .5; for (int i = 0; i < 4; i++) { v += a * n2(p); p = p * 2.03 + vec2(1.7, 9.2); a *= .5; } return v; }
float rdg(vec2 p){ float v = 0., a = .5; for (int i = 0; i < 4; i++) { v += a * (1. - abs(n2(p) * 2. - 1.)); p = p * 2.07 + vec2(3.1, 7.7); a *= .5; } return v; }
vec4 fire(vec2 p, float t, float seed){ float r = length(p); vec2 dir = p / max(r, .001), w = p + seed; t += seed * 13.;
  vec2 warp = .9 * vec2(fb(w * 2. + vec2(0., -t * .9)), fb(w * 2. + vec2(4.3, -t * .8))) - .45; float ph = fract(t * .22), ph2 = fract(ph + .5);
  float f1 = rdg(w * 3.2 * pow(.55, ph) + warp + vec2(1.7, 4.2) * floor(t * .22)), f2 = rdg(w * 3.2 * pow(.55, ph2) + warp + vec2(5.3, 2.9) * floor(t * .22 + .5));
  float f = pow(mix(f1, f2, abs(ph * 2. - 1.)), 2.4) * 2.3, edge = .95 + .6 * (fb(dir * 2.3 + vec2(t * .35, -t * .25)) - .5), k = smoothstep(edge, edge * .3, r), I = f * k * 1.15 + .3 * k * k;
  vec3 c = mix(C * .32, C, smoothstep(.12, .5, I)); c = mix(c, mix(C, vec3(1.), .3), smoothstep(.6, 1.05, I)); c = mix(c, mix(C, vec3(1.), .8), smoothstep(1.15, 1.7, I)); return vec4(c, smoothstep(.1, .4, I)); }
void look(vec2 q, vec2 p, float d, out vec3 m, out vec3 g){
  float RR = R * .86; vec2 al = vec2(-uDir.y, uDir.x), w = vec2(dot(q, al), dot(q, uDir)); m = vec3(0.); g = vec3(0.); float rag = 1. + (n2(p * .05) - .5) * .4, S = W.x > 1.5 ? RR * .088 : 23.5, dark = 1., best = 1e5; vec2 bo = vec2(0.); vec4 bf = vec4(0.);
  for (int i = 0; i < 24; i++) { float f = float(i), x; vec2 at;
    if (i < 16) { float row = floor(f / 2.); if (row >= W.x) continue; x = A.x - row; at = vec2((mod(f, 2.) < .5 ? -1. : 1.) * W.y, W.x > 1.5 ? RR * mix(-.8, W.z > .5 ? .12 : .95, row / (W.x - 1.)) : 0.); }        // the pairs along the walk (one pair: across its centre, a default walk's size)
    else { if (W.z < .5) break; float k = f - 16., a = (k + .5) * .7854 - 1.5708; at = vec2(sin(a + 3.14159), cos(a + 3.14159)) * RR * .31 + vec2(0., RR * .68); x = A.y - abs(k - 3.5) + .5; }   // then a ring, closing from the near side round to the far
    vec2 o = w - at; float e = length(o); float on = smoothstep(0., .9, x), rush = on * exp(-max(0., x - .5) * 1.6), v = on * (.93 + .07 * n2(vec2(T * 1.8, f * 7.))) + rush * .55;
    m += C * v * (.6 + .4 * K) * (.62 / (1. + e * e * rag / (RR * RR * .012)) + .035) * smoothstep(RR * .85, RR * .1, e);
    float bowl = smoothstep(S * .72, S * .66, e), rim = smoothstep(2., .8, abs(e - S * .7)); dark *= 1. - bowl * .85; g += rim * (vec3(.03, .028, .026) + C * v * .22);
    if (e < best) { best = e; bo = o; bf = vec4(on, rush, v, f); }   // the flame itself: only the nearest torch's, below
    g += C * v * exp(-e / (S * .95)) * .2;
    for (int j = 0; j < 3; j++) { if (e > S * 4.) break; float jf = float(j), c = T * (.3 + .12 * h1(f + jf * 5.)) + h1(f * 3. + jf), u = fract(c), a = h1(floor(c) * 7. + f + jf * 11.) * 6.2832; vec2 sp = vec2(cos(a), sin(a)) * S * (.3 + 2.1 * u); g += mix(C, vec3(1.), .5) * smoothstep(1.7, .5, length(o - sp)) * on * smoothstep(0., .15, u) * (1. - u) * .9; } }
  if (best < S * 1.9 && bf.x > .01) { vec4 z = fire(bo / (S * (.55 + .5 * bf.x + .3 * bf.y)), T * .34, h1(bf.w) * 9. + 1.); g = mix(g, z.rgb * (.75 + .3 * bf.z) + C * bf.z * .12, z.a * bf.x); dark *= 1. - z.a * bf.x; }
  m *= dark;
}
`,
});
