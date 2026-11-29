// Shader snippets shared by the store-fire effects (scripts/store-fire.js and
// scripts/fire-damage.js): value noise, a fractal sum and a blackbody-like
// colour ramp from dull red through orange and yellow to a white-hot core.
export const NOISE = /* glsl */`
float fh(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float fn(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(fh(i), fh(i + vec2(1.0, 0.0)), f.x), mix(fh(i + vec2(0.0, 1.0)), fh(i + vec2(1.0, 1.0)), f.x), f.y);
}
float fbm(vec2 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { s += a * fn(p); p = p * 2.02 + vec2(3.1, 1.7); a *= 0.5; } return s / 0.9375; }
vec3 fireRamp(float t) {
  vec3 c = mix(vec3(0.0), vec3(0.55, 0.06, 0.0), smoothstep(0.0, 0.25, t));
  c = mix(c, vec3(1.0, 0.36, 0.04), smoothstep(0.2, 0.5, t));
  c = mix(c, vec3(1.0, 0.72, 0.22), smoothstep(0.45, 0.8, t));
  return mix(c, vec3(1.0, 0.95, 0.78), smoothstep(0.8, 1.1, t));
}`;

// Every fragment shader ends with these so the effects take the page's tone
// mapping and sRGB output like the built-in materials.
export const OUTPUT = /* glsl */`
  #include <tonemapping_fragment>
  #include <colorspace_fragment>`;
