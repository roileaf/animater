// What each of Animater's darkness looks draws (lighting/darkness-looks.mjs), one GLSL function a look. All our own, worked
// out on tools/fx-gallery/darkness-looks-mock.html, where Roi approved them (2026-12-12): all seen from straight above.
// Each is given `q`, the way from the middle, `p`, a place on the map, and `d`, how far from the middle, in look pixels (62 to
// a square), with the light looks' uniforms (light-look-shaders.mjs: R reach, T clock, K intensity, C colour, uDir facing),
// and sets `k`, how dark it makes the ground (0 to 1), and `g`, a glow of its own (the eclipse's ring, the rift's stars, the
// eyes), which lights nothing round it.

// Darkening that fades out before the edge (pure GLSL helper).
export const DARK_HEADER = `
float edge(float d, float r){ return smoothstep(r, r * .7, d); }
`;

export const DARK_BODIES = Object.freeze({
tendrils: `void look(vec2 q, vec2 p, float d, out float k, out vec3 g){
  g = vec3(0.); float a = atan(q.y, q.x), e = d + ragged(p) * .8;
  k = smoothstep(R * .36, R * .22, e) + .3 * edge(e, R);
  for (int i = 0; i < 9; i++) { float f = float(i), base = f * .698 + h1(f) * .5;
    float len = R * (.45 + .5 * (.5 + .5 * sin(T * (.35 + .15 * h1(f + 3.)) + f * 2.1)));
    float bend = .35 * sin(d * .012 - T * .7 + f * 1.7) * (d / R) + .2 * (n2(vec2(d * .01, f * 9.)) - .5);
    float da = mod(a - base - bend + 3.14159, 6.28318) - 3.14159, side = abs(da) * d;
    float w = mix(R * .085, 1.2, clamp(d / len, 0., 1.)) * (.8 + .4 * n2(vec2(d * .03, f)));
    k = max(k, smoothstep(w, w * .35, side) * smoothstep(len, len * .9, d) * .97); }
}`,
eclipse: `void look(vec2 q, vec2 p, float d, out float k, out vec3 g){
  float r0 = R * .42, a = atan(q.y, q.x), t = T * .08;
  float disc = smoothstep(r0 + 1.5, r0 - 1.5, d);
  k = max(disc * .985, .78 * smoothstep(R, r0, d + ragged(p) * .6));
  float ring = exp(-abs(d - r0) / (2.2 + 2. * fbm(vec3(cos(a) * 2., sin(a) * 2., t))));
  float out_ = max(0., d - r0), streak = pow(fbm(vec3(cos(a) * 3.5, sin(a) * 3.5, t + out_ * .004)), 2.2) * exp(-out_ / (R * .16));
  g = C * (ring * 1.3 + streak * 1.4 * (1. - disc)) * (.85 + .15 * sin(T * 1.3 + a * 3.));
}`,
rot: `void look(vec2 q, vec2 p, float d, out float k, out vec3 g){
  float front = R * (.68 + .2 * sin(T * .22)) + ragged(p) * 2.;
  vec2 w = vec2(n2(p * .006), n2(p * .006 + 9.)) * 60.;
  float v1 = 1. - abs(2. * n2((p + w) * .022) - 1.), v2 = 1. - abs(2. * n2((p - w) * .05 + 4.) - 1.);
  float veins = max(smoothstep(.8, .93, v1), smoothstep(.88, .96, v2) * .85);
  float inside = smoothstep(front, front * .55, d), thick = smoothstep(front, 0., d);
  veins *= smoothstep(front + 4., front - 10., d);
  k = max(thick * .92 * smoothstep(.2, .7, n2(p * .01) * .5 + thick), veins * .96);
  k = max(k, inside * .4);
  g = C * veins * .5 * smoothstep(front - 90., front, d);
}`,
rift: `void look(vec2 q, vec2 p, float d, out float k, out vec3 g){
  vec2 o = vec2(dot(q, uDir), dot(q, vec2(-uDir.y, uDir.x))); float L = R * .78, x = o.x / L;
  float w = R * .16 * max(0., 1. - x * x) * (.75 + .5 * n2(vec2(o.x * .03, 3.))) + (n2(vec2(o.x * .12, T * .3)) - .5) * 7. * (1. - x * x);
  float s = abs(o.y) - w, inside = smoothstep(1.5, -1.5, s);
  k = max(inside, .8 * smoothstep(R, R * .15, d + ragged(p)));
  vec2 c = floor(o / 7.); float star = step(.985, h21(c)) * (.5 + .5 * sin(T * 2. + h21(c + 3.) * 30.));
  float neb = fbm(vec3(o * .015, T * .05));
  g = inside * (vec3(star) + C * neb * neb * .55) + C * exp(-abs(s) / 2.5) * (.7 + .5 * n2(vec2(o.x * .05, T * 3.))) * step(-w * 2., 0.) * smoothstep(1., .9, abs(x));
}`,
ink: `void look(vec2 q, vec2 p, float d, out float k, out vec3 g){
  g = vec3(0.); vec2 s = q / R * 1.6; float t = T * .09;
  vec2 w = vec2(fbm(vec3(s, t)), fbm(vec3(s + 5.2, t))) - .5;
  vec2 w2 = vec2(fbm(vec3(s * 1.7 + w * 3., t * 1.3 + 2.)), fbm(vec3(s * 1.7 + w * 3. + 8., t * 1.3))) - .5;
  float f = fbm(vec3(s * 1.3 + w2 * 2.4, t * .7));
  float body = smoothstep(R, R * .3, d + ragged(p) * 2.5);
  k = body * smoothstep(.3, .62, f + body * .25) * .96;
}`,
darkEyes: `void look(vec2 q, vec2 p, float d, out float k, out vec3 g){
  k = .96 * smoothstep(R, R * .55, d + ragged(p) * 1.5); g = vec3(0.);
  for (int i = 0; i < 6; i++) { float f = float(i), cyc = T * .11 + h1(f * 7.), n = floor(cyc), u = fract(cyc);
    vec2 at = (h22(vec2(f, n)) - .5) * R * 1.05; if (length(at) > R * .55) at *= R * .55 / length(at);
    float open = smoothstep(.05, .18, u) * smoothstep(.85, .7, u), bl = fract(T * .23 + h1(f + n));
    open *= 1. - smoothstep(.0, .015, .03 - abs(bl - .5));
    float a = (h1(f + n * 3.) - .5) * .6, sz = 11. + 6. * h1(f * 2. + n);
    vec2 o = rot(a) * (q - at), gz = vec2(sin(T * .5 + f), cos(T * .4 + f * 2.)) * sz * .35;
    for (int s = 0; s < 2; s++) { vec2 l = o - vec2(s == 0 ? -sz * 1.9 : sz * 1.9, 0.);
      float e = length(vec2(l.x / sz, l.y / (sz * .55 * max(open, .02)))), lid = smoothstep(1., .8, e) * step(.03, open);
      float pupil = smoothstep(1.6, .6, abs(l.x - gz.x)) * smoothstep(sz * .5, sz * .3, abs(l.y));
      g += C * lid * (1.25 - e * .6) * (1. - .9 * pupil) + C * exp(-e * 1.4) * .08 * open; } }
}`,
blackout: `void look(vec2 q, vec2 p, float d, out float k, out vec3 g){
  g = vec3(0.); float cyc = T * .09, u = fract(cyc), n = floor(cyc);
  float tick = floor(T * 7.), fl = step(.5, h1(tick + n * 31.));
  float dark = u < .08 ? fl : u < .55 ? 1. : u < .64 ? 1. - fl * step(.3, h1(tick * 1.7)) : u < .97 ? 0. + .7 * step(.985, h1(tick * 3.1)) : fl;
  k = dark * .93 * smoothstep(R, R * .8, d);
}`,
swarm: `void look(vec2 q, vec2 p, float d, out float k, out vec3 g){
  g = vec3(0.); k = .72 * smoothstep(R, R * .25, d + ragged(p) * 2.) * (.8 + .2 * fbm(vec3(q * .01, T * .1)));
  for (int i = 0; i < 48; i++) { float f = float(i); if (f >= 18. + 18. * K) break;
    float orb = R * (.12 + .7 * pow(h1(f * 3.1), .8)), sp = (.5 + .7 * h1(f * 5.3)) * (h1(f * 7.7) > .3 ? 1. : -1.) * 140. / orb;
    float a = T * sp + h1(f) * 6.28, wob = sin(T * 1.3 + f) * .18;
    vec2 at = vec2(cos(a), sin(a) * (.8 + wob)) * orb + vec2(sin(T * .4 + f), cos(T * .5 + f * 2.)) * 14.;
    vec2 dir = normalize(vec2(-sin(a), cos(a) * (.8 + wob)) * sign(sp)), o = q - at; o = vec2(dot(o, dir), dot(o, vec2(-dir.y, dir.x)));
    float sz = 5. + 3. * h1(f * 9.), flap = .35 + .65 * abs(sin(T * 9. + f * 3.));
    float body = length(o / vec2(sz * .55, sz * .3));
    float wing = length(vec2(o.x + abs(o.y) * .45 / flap - sz * .1, o.y) / vec2(sz * .35, sz * 1.25 * flap));
    k = max(k, smoothstep(1.15, .8, min(body, wing)) * .97); }
}`,
});
