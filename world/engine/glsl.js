// Shader pieces used by the paintings and by everything that lives in them.

/** Picture pixels and nearness to the screen. A thing at nearness d stands at ray / d. */
export const PLACE = /* glsl */ `
uniform vec4 uPic; // picture width and height, half width and half height of its view in rays
vec2 toRay(vec2 px) { return vec2(px.x / uPic.x * 2. - 1., 1. - px.y / uPic.y * 2.) * uPic.zw; }
vec4 place(vec2 px, float d) {
  vec4 p = projectionMatrix * viewMatrix * vec4(toRay(px), -1., d);
  p.z = min(p.z, p.w * .99999);
  return p;
}
`

export const NOISE = /* glsl */ `
float hash(vec2 p) {
  p = fract(p * vec2(234.34, 435.345));
  p += dot(p, p + 34.23);
  return fract(p.x * p.y);
}
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float fbm(vec2 p) {
  float v = 0., a = .5;
  for (int i = 0; i < 4; i++) { v += a * noise(p); p = p * 2.03 + 17.1; a *= .5; }
  return v;
}
`
