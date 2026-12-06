// Blend modes for the grade chain.
//
// The composite runs once per layer: grade(src) -> layerOutput, then
// blend(src, layerOutput) weighted by mask * opacity. Keeping blend in one
// shared pass means a new op never re-implements blending, and the same code
// serves the mask preview.
//
// All modes are the separable/Photoshop definitions; `colour` and `luminosity`
// are the non-separable pair and go through the standard SetLum/SetSat form.

export const BLEND_IDS = [
  'normal', 'multiply', 'screen', 'overlay', 'soft-light', 'hard-light',
  'darken', 'lighten', 'colour', 'luminosity',
];

export const blendFrag = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform sampler2D tBase;
uniform sampler2D tOver;
uniform sampler2D tMask;
uniform float uMode;
uniform float uOpacity;
uniform float uHasMask;
uniform float uMix;

const vec3 LUMA = vec3(0.2126, 0.7152, 0.0722);

float luma(vec3 c) { return dot(c, LUMA); }

vec3 clipColor(vec3 c) {
  float l = luma(c);
  float n = min(min(c.r, c.g), c.b);
  float x = max(max(c.r, c.g), c.b);
  if (n < 0.0) c = l + (c - l) * l / max(l - n, 1e-5);
  if (x > 1.0) c = l + (c - l) * (1.0 - l) / max(x - l, 1e-5);
  return c;
}

vec3 setLum(vec3 c, float l) { return clipColor(c + (l - luma(c))); }
float sat(vec3 c) { return max(max(c.r, c.g), c.b) - min(min(c.r, c.g), c.b); }
vec3 setSat(vec3 c, float s) {
  float mn = min(min(c.r, c.g), c.b);
  float mx = max(max(c.r, c.g), c.b);
  return (mx - mn) > 1e-5 ? (c - mn) * s / (mx - mn) : vec3(0.0);
}

vec3 blend(vec3 b, vec3 o) {
  int m = int(uMode + 0.5);
  if (m == 1) return b * o;
  if (m == 2) return b + o - b * o;
  if (m == 3) return mix(2.0 * b * o, 1.0 - 2.0 * (1.0 - b) * (1.0 - o), step(vec3(0.5), b));
  if (m == 4) {
    vec3 d = mix(2.0 * b * o, b + (2.0 * b - 1.0) * (sqrt(max(o, 0.0)) - b), step(0.5, b));
    return d;
  }
  if (m == 5) return mix(2.0 * b * o, 1.0 - 2.0 * (1.0 - b) * (1.0 - o), step(vec3(0.5), b));
  if (m == 6) return min(b, o);
  if (m == 7) return max(b, o);
  if (m == 8) return setLum(setSat(o, sat(b)), luma(b));
  if (m == 9) return setLum(b, luma(o));
  return o;
}

void main() {
  vec4 base = texture2D(tBase, vUv);
  vec3 over = texture2D(tOver, vUv).rgb;
  float m = uOpacity;
  if (uHasMask > 0.5) m *= texture2D(tMask, vUv).r;
  m *= uMix;
  vec3 outc = blend(base.rgb, over);
  gl_FragColor = vec4(mix(base.rgb, outc, clamp(m, 0.0, 1.0)), base.a);
}
`;

export const maskFrag = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform sampler2D tSrc;
uniform sampler2D tPaint;
uniform sampler2D tSky;
uniform sampler2D tSubject;
uniform sampler2D tDepth;
uniform float uHasSky;
uniform float uHasSubject;
uniform float uHasDepth;
uniform vec2 uTexel;
uniform float uType;      // 1 radial, 2 linear, 3 luminance, 4 colour range, 5 brush
uniform vec2 uCentre;
uniform vec2 uRadii;
uniform float uAngle;
uniform float uFeather;
uniform float uInvert;
uniform float uLo;
uniform float uHi;
uniform vec3 uTarget;
uniform float uTolerance;
uniform vec2 uLineP0;
uniform vec2 uLineP1;
uniform float uAspect;

const vec3 LUMA = vec3(0.2126, 0.7152, 0.0722);

// Local detail weight (Sobel-lite). The mask shader has no ops/_lib include.
float edgeAt(sampler2D t, vec2 uv, vec2 texel) {
  float c = dot(texture2D(t, uv).rgb, LUMA);
  float a = dot(texture2D(t, uv + vec2(texel.x, 0.0)).rgb, LUMA);
  float b = dot(texture2D(t, uv - vec2(texel.x, 0.0)).rgb, LUMA);
  float d = dot(texture2D(t, uv + vec2(0.0, texel.y)).rgb, LUMA);
  float e = dot(texture2D(t, uv - vec2(0.0, texel.y)).rgb, LUMA);
  return abs(a + b + d + e - 4.0 * c);
}

// Signed distance to an ellipse, rotated by uAngle. Negative inside.
float ellipse(vec2 p, vec2 c, vec2 r, float a) {
  vec2 d = p - c;
  float s = sin(a), co = cos(a);
  d = vec2(d.x * co - d.y * s, d.x * s + d.y * co);
  d /= max(r, vec2(1e-4));
  return (length(d) - 1.0) * min(r.x, r.y);
}

void main() {
  float m = 1.0;
  if (uType > 0.5 && uType < 1.5) {
    float d = ellipse(vUv, uCentre, uRadii, uAngle);
    float f = max(uFeather, 1e-3);
    m = smoothstep(f, 0.0, -d);
    m = 1.0 - smoothstep(-f, 0.0, d);
  } else if (uType > 1.5 && uType < 2.5) {
    vec2 p = vUv * vec2(uAspect, 1.0);
    vec2 a = uLineP0 * vec2(uAspect, 1.0);
    vec2 b = uLineP1 * vec2(uAspect, 1.0);
    vec2 ab = b - a;
    float t = clamp(dot(p - a, ab) / max(dot(ab, ab), 1e-5), 0.0, 1.0);
    float d = length(p - (a + ab * t));
    m = 1.0 - smoothstep(0.0, max(uFeather, 1e-3), d);
  } else if (uType > 2.5 && uType < 3.5) {
    float l = dot(texture2D(tSrc, vUv).rgb, LUMA);
    m = smoothstep(uLo, max(uHi, uLo + 1e-3), l);
  } else if (uType > 3.5 && uType < 4.5) {
    vec3 c = texture2D(tSrc, vUv).rgb;
    float d = distance(c, uTarget);
    m = 1.0 - smoothstep(uTolerance * 0.5, max(uTolerance, 1e-3), d);
  } else if (uType > 4.5 && uType < 5.5) {
    m = texture2D(tPaint, vUv).r;
  } else if (uType > 5.5 && uType < 6.5) {
    // Sky: the pack's segmentation map when there is one; otherwise a heuristic
    // (high in the frame, blue-ish, bright). lo is the horizon, hi the affinity.
    if (uHasSky > 0.5) {
      m = texture2D(tSky, vUv).r;
    } else {
      vec3 col = texture2D(tSrc, vUv).rgb;
      float height = smoothstep(uLo, uLo + 0.18, vUv.y); // v = 1 at the top
      float blue = smoothstep(0.02, 0.22, col.b - max(col.r, col.g) * 0.55);
      float bright = smoothstep(0.25, 0.65, dot(col, LUMA));
      m = height * mix(1.0, blue, uHi) * mix(0.55, 1.0, bright);
    }
  } else if (uType > 7.5) {
    // Depth: a real map when the pack carries one (far dark, near bright);
    // otherwise the lower frame and detailed areas as a proxy.
    if (uHasDepth > 0.5) {
      m = texture2D(tDepth, vUv).r;
    } else {
      float edge = clamp(edgeAt(tSrc, vUv, uTexel) * 6.0, 0.0, 1.0);
      float d = (1.0 - vUv.y) * 0.68 + edge * 0.32;
      m = smoothstep(uLo, max(uHi, uLo + 1e-3), d);
    }
  } else if (uType > 6.5 && uType < 7.5) {
    // Background: the subject map inverted when available; otherwise everything
    // outside a soft centre ellipse standing in for "subject".
    if (uHasSubject > 0.5) {
      m = 1.0 - texture2D(tSubject, vUv).r;
    } else {
      float d = ellipse(vUv, uCentre, uRadii, uAngle);
      m = smoothstep(0.0, max(uFeather, 1e-3), d);
    }
  }
  if (uInvert > 0.5) m = 1.0 - m;
  gl_FragColor = vec4(m, m, m, 1.0);
}
`;
