// Shared GLSL for grade ops. Every op includes what it needs; nothing here
// samples outside its own taps, so an op stays a pure function of the frame.

export const lib = /* glsl */ `
const vec3 LUMA = vec3(0.2126, 0.7152, 0.0722);
float luma(vec3 c) { return dot(c, LUMA); }
float sat(vec3 c) { return max(max(c.r, c.g), c.b) - min(min(c.r, c.g), c.b); }

vec3 srgbToLinear(vec3 c) {
  return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c));
}
vec3 linearToSrgb(vec3 c) {
  c = max(c, 0.0);
  return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
}

// Filmic-ish S-curve, pivot at the given lift point.
vec3 contrastCurve(vec3 c, float amount, float pivot) {
  vec3 x = c - pivot;
  // k must be 0 at amount 0 or the curve doubles contrast by existing.
  float k = amount;
  // Rational curve: monotone, no clipping blowout like pow() gives.
  x = (x * (1.0 + k)) / (1.0 + k * abs(x));
  return clamp(x + pivot, 0.0, 1.0);
}

vec3 softLight(vec3 b, vec3 o) {
  return mix(2.0 * b * o, b + (2.0 * b - 1.0) * (sqrt(max(o, 0.0)) - b), step(0.5, b));
}

// Three-tap luminance blur along a direction, in page UV.
float lumaBlur(sampler2D t, vec2 uv, vec2 dir) {
  return (luma(texture2D(t, uv + dir).rgb) + luma(texture2D(t, uv).rgb) * 2.0 + luma(texture2D(t, uv - dir).rgb)) * 0.25;
}

// Sobel-lite edge weight: high where the frame has detail.
float edgeAt(sampler2D t, vec2 uv, vec2 texel) {
  float c = luma(texture2D(t, uv).rgb);
  float a = luma(texture2D(t, uv + vec2(texel.x, 0.0)).rgb);
  float b = luma(texture2D(t, uv - vec2(texel.x, 0.0)).rgb);
  float d = luma(texture2D(t, uv + vec2(0.0, texel.y)).rgb);
  float e = luma(texture2D(t, uv - vec2(0.0, texel.y)).rgb);
  return abs(a + b + d + e - 4.0 * c);
}

float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

vec3 hsv2rgb(vec3 c) {
  vec4 K = vec4(1.0, 2.0 / 3.0, 1.0 / 3.0, 3.0);
  vec3 p = abs(fract(c.xxx + K.xyz) * 6.0 - K.www);
  return c.z * mix(K.xxx, clamp(p - K.xxx, 0.0, 1.0), c.y);
}

float hueOf(vec3 c) {
  vec3 d = c - min(min(c.r, c.g), c.b);
  float mx = max(max(c.r, c.g), c.b);
  if (mx < 1e-5) return 0.0;
  float h = d.b > max(d.r, d.g) ? 4.0 + (d.r - d.g) / mx
          : d.g > d.r ? 2.0 + (d.b - d.r) / mx
          : (d.g - d.b) / mx;
  return fract(h / 6.0);
}

vec3 hueRotate(vec3 c, float deg) {
  float a = radians(deg);
  float s = sin(a), co = cos(a);
  mat3 m = mat3(
    0.213 + co * 0.787 - s * 0.213, 0.213 - co * 0.213 + s * 0.143, 0.213 - co * 0.213 - s * 0.787,
    0.715 - co * 0.715 - s * 0.715, 0.715 + co * 0.285 + s * 0.140, 0.715 - co * 0.715 + s * 0.715,
    0.072 - co * 0.072 + s * 0.928, 0.072 - co * 0.072 - s * 0.283, 0.072 + co * 0.928 + s * 0.072
  );
  return clamp(m * c, 0.0, 1.0);
}

// OKLab-ish lightness/chroma scaling, cheap and hue-stable.
vec3 scaleSat(vec3 c, float k) {
  float l = luma(c);
  return clamp(mix(vec3(l), c, k), 0.0, 1.0);
}

// Directional spotlight falloff used by sunshine / sunshine flares.
float spot(vec2 uv, vec2 at, float radius, float soft) {
  float d = distance(uv * vec2(1.0, 1.0), at);
  return smoothstep(radius, radius * (1.0 - soft), d) * step(d, radius);
}
`;

export const head = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform sampler2D tMap;
uniform vec2 uTexel;
uniform float uTime;
`;
