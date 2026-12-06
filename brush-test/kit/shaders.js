// Extra shaders for the kit: composite quad, bloom/bright/blur, media-card
// dissolve, and instanced fireflies.

export const quadVert = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

export const cardVert = /* glsl */ `
varying vec2 vUv;
varying vec2 vScreen;
void main() {
  vUv = uv;
  vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  vScreen = (p.xy / p.w + 1.0) / 2.0;
  gl_Position = p;
}
`;

// A media card that dissolves into whatever is behind it — the reference
// site's trick: the card samples the frame that was already rendered
// (tScene) and bleeds toward it through a noise-modulated hover mask, while
// its UVs slide along the pointer's flow vectors.
export const cardFrag = /* glsl */ `
precision highp float;

uniform sampler2D tMap;
uniform sampler2D tScene;
uniform sampler2D tFlow;
uniform sampler2D tNoise;
uniform vec2  uMouse;
uniform float uTime;
uniform float uHover;
uniform float uAspect;
uniform float uNoiseScale;
uniform float uDesaturate;

varying vec2 vUv;
varying vec2 vScreen;

void main() {
  vec4 flow = texture2D(tFlow, vScreen);

  vec2 mouseDiff = uMouse - vScreen;
  mouseDiff.x *= uAspect;
  float falloff = smoothstep(uHover * 0.7 + sin(uTime) * 0.05, 0.0, length(mouseDiff));

  vec2 noiseUv = vUv * uNoiseScale + vec2(-0.001, -0.002) * uTime;
  float n = texture2D(tNoise, noiseUv).g;
  float mask = smoothstep(0.3, 0.45, falloff * uHover * n);

  vec2 uv = vUv + flow.rg * 0.02 * uHover - flow.rg * flow.b * 0.1;

  vec4 img = texture2D(tMap, uv);
  float grey = dot(img.rgb, vec3(0.299, 0.587, 0.114));
  vec3 color = mix(img.rgb, vec3(grey), mask * uDesaturate);

  vec3 behind = texture2D(tScene, vScreen).rgb;
  color = mix(color, behind, mask * 0.35);
  color *= 1.0 - uHover * 0.18;

  gl_FragColor = vec4(color, 1.0);
}
`;

export const brightFrag = /* glsl */ `
precision highp float;
uniform sampler2D tMap;
uniform float uThreshold;
uniform vec2 uTexel;
varying vec2 vUv;
void main() {
  vec3 c = texture2D(tMap, vUv).rgb;
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  // Soft-knee bright pass: only the energy ABOVE the threshold reaches bloom.
  // The old version smoothstepped the colour itself, which re-adds the base
  // level and turns any pale surface into a white frame (a 0.745 wall bloomed
  // straight past 1.0).
  float excess = max(l - uThreshold, 0.0);
  float k = smoothstep(0.0, 0.15, excess) * (excess / max(l, 1e-4));
  gl_FragColor = vec4(c * k, 1.0);
}
`;

export const blurFrag = /* glsl */ `
precision highp float;
uniform sampler2D tMap;
uniform vec2 uDir;
varying vec2 vUv;
void main() {
  // 9-tap gaussian, weights normalised
  float w[5];
  w[0] = 0.2270270270; w[1] = 0.1945945946; w[2] = 0.1216216216; w[3] = 0.0540540541; w[4] = 0.0162162162;
  vec3 sum = texture2D(tMap, vUv).rgb * w[0];
  for (int i = 1; i < 5; i++) {
    vec2 o = uDir * float(i);
    sum += texture2D(tMap, vUv + o).rgb * w[i];
    sum += texture2D(tMap, vUv - o).rgb * w[i];
  }
  gl_FragColor = vec4(sum, 1.0);
}
`;

// Final composite: bloom add + chromatic split around the centre.
export const postFrag = /* glsl */ `
precision highp float;
uniform sampler2D tMap;
uniform sampler2D tBloom;
uniform float uBloom;
uniform float uSplit;
uniform float uFlicker;
uniform float uTime;
uniform vec2 uResolution;
varying vec2 vUv;

float hash11(float p) {
  p = fract(p * 0.1031);
  p *= p + 33.33;
  p *= p + p;
  return fract(p);
}

void main() {
  vec2 dir = vUv - 0.5;
  vec2 off = dir * uSplit / uResolution;
  vec3 base;
  base.r = texture2D(tMap, vUv + off).r;
  base.g = texture2D(tMap, vUv).g;
  base.b = texture2D(tMap, vUv - off).b;
  vec3 bloom = texture2D(tBloom, vUv).rgb;

  // Neon brownout: a per-column hashed gate, not an even pulse. At flicker = 0
  // every multiplier below is exactly 1.0, so verified frames do not move.
  float col = hash11(floor(vUv.x * 48.0) + floor(uTime * 9.0) * 7.0);
  float gate = step(0.82, hash11(floor(uTime * 11.0) + 3.0));
  float dip = uFlicker * gate * (0.18 + 0.24 * col);
  vec3 color = base + bloom * uBloom * (1.0 - dip);
  color *= 1.0 + uFlicker * 0.02 * sin(uTime * 61.0);
  gl_FragColor = vec4(color, 1.0);
}
`;

export const fireflyVert = /* glsl */ `
attribute float aSeed;
attribute float aSize;
uniform float uTime;
uniform float uPixelRatio;
uniform vec2 uBounds;
// On a pale wall the motes are texture; on a dark scene (--fx-surface dark)
// they are the subject, and a 0.6-2.5 px point reads as noise. Scale them up.
uniform float uSizeScale;
varying float vTwinkle;
varying float vSeed;

void main() {
  vSeed = aSeed;
  float t = uTime * (0.12 + 0.1 * fract(aSeed * 7.31)) + aSeed * 6.2831;
  vec3 p = position;
  p.x += sin(t * 1.7 + position.y * 0.3) * 1.3;
  p.y += sin(t * 2.3 + position.x * 0.21) * 0.9 + mod(uTime * 0.08 + aSeed, 1.0) * 2.0 - 1.0;
  p.z += cos(t * 1.3) * 0.6;

  vTwinkle = 0.35 + 0.65 * pow(0.5 + 0.5 * sin(uTime * 2.2 + aSeed * 31.0), 3.0);

  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = uSizeScale * aSize * uPixelRatio * (14.0 / -mv.z);
}
`;

export const fireflyFrag = /* glsl */ `
precision highp float;
uniform vec3 uWarm;
uniform vec3 uCool;
varying float vTwinkle;
varying float vSeed;
void main() {
  vec2 d = gl_PointCoord - 0.5;
  float r = length(d);
  float core = smoothstep(0.5, 0.0, r);
  float halo = smoothstep(0.5, 0.15, r) * 0.35;
  float a = (core * core * 0.9 + halo) * vTwinkle;
  vec3 col = mix(uWarm, uCool, step(0.75, fract(vSeed * 13.7)));
  gl_FragColor = vec4(col * a, a);
}
`;

// Dust differs from fireflies in three ways, all deliberate: no twinkle (a
// steady ember), a slow fall instead of a float, and a strong fade at the
// frame's floor/ceiling so motes live in the beam rather than at the edges.
// vScreen is clip-space uv — object-space position would fade per mote, not
// per frame, and a mote crossing the bottom would pop.
export const dustVert = /* glsl */ `
attribute float aSeed;
attribute float aSize;
uniform float uTime;
uniform float uPixelRatio;
uniform float uSizeScale;
uniform float uMoteSize;
uniform float uDrift;
varying float vEdge;
varying float vSeed;

void main() {
  vSeed = aSeed;
  float t = uTime * (0.06 + 0.05 * fract(aSeed * 7.31)) + aSeed * 6.2831;
  vec3 p = position;
  p.x += sin(t * 1.3 + position.y * 0.25) * 1.6;
  // Settling dust: a slow, per-mote fall, not the fireflies' upward float.
  p.y -= mod(uTime * 0.035 * uDrift + aSeed, 1.0) * 2.6 * uDrift;
  p.z += cos(t * 1.1) * 0.5;

  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  vec2 screen = gl_Position.xy / gl_Position.w * 0.5 + 0.5;
  vEdge = smoothstep(0.0, 0.28, screen.y) * smoothstep(1.0, 0.72, screen.y);
  gl_PointSize = uSizeScale * uMoteSize * aSize * uPixelRatio * (14.0 / -mv.z);
}
`;

export const dustFrag = /* glsl */ `
precision highp float;
uniform vec3 uWarm;
uniform vec3 uCool;
uniform float uOpacity;
varying float vEdge;
varying float vSeed;
void main() {
  vec2 d = gl_PointCoord - 0.5;
  float r = length(d);
  float core = smoothstep(0.5, 0.0, r);
  float a = core * core * 0.8 * vEdge * uOpacity;
  vec3 col = mix(uWarm, uCool, step(0.6, fract(vSeed * 13.7)));
  gl_FragColor = vec4(col * a, a);
}
`;

// Noise-wipe between two frames of the same page (page-transition).
//
// The reference composites bg + UI targets and blends them with a noise mask.
// A one-page site has only one WebGL frame, so the two inputs are: the frame
// captured when the wipe began (tFrom), and the live composite (tLive). With
// identical inputs the wipe still reads, because the front itself is drawn —
// the samples displace along the sweep and an ink seam rides the edge. The
// shader does not care where the route state came from, which is what lets a
// real router reuse it later.
export const wipeFrag = /* glsl */ `
precision highp float;
uniform sampler2D tFrom;
uniform sampler2D tLive;
uniform sampler2D tNoise;
uniform float uProgress;
uniform vec2  uDir;
uniform float uNoiseScale;
uniform float uFeather;
uniform float uSmear;
uniform vec3  uInk;
uniform float uInkAmount;
varying vec2 vUv;

void main() {
  float n  = texture2D(tNoise, vUv * uNoiseScale).g;
  float n2 = texture2D(tNoise, vUv * uNoiseScale * 2.7 + vec2(0.37, 0.11)).g;

  // Position along the sweep, torn by two noise octaves. The tear is kept small:
  // a large one spreads the front over half the frame and the wipe reads as a
  // haze. The edge is legible because of the core term below, not the tear.
  float along = dot(vUv - 0.5, uDir) + 0.5;
  along += (n - 0.5) * 0.20 + (n2 - 0.5) * 0.06;

  float front = mix(-uFeather, 1.0 + uFeather, uProgress);
  float d = abs(along - front);
  float band = 1.0 - smoothstep(0.0, max(uFeather * 2.2, 1e-3), d);   // halo
  float core = 1.0 - smoothstep(0.0, max(uFeather * 0.45, 1e-3), d);  // the line
  float edge = smoothstep(front - uFeather, front + uFeather, along);

  // Smear: samples near the front slide along the sweep, strongest on the line,
  // so the wall reads as ink pushed across it, not a mask sliding over a photo.
  vec2 off = uDir * (n2 - 0.5) * uSmear * 0.10 * (0.35 * band + 0.65 * core);
  off += vec2(-uDir.y, uDir.x) * (n - 0.5) * uSmear * 0.03 * band;
  vec3 a = texture2D(tFrom, clamp(vUv + off, 0.0, 1.0)).rgb;
  vec3 b = texture2D(tLive, clamp(vUv + off * 0.35, 0.0, 1.0)).rgb;
  vec3 col = mix(a, b, edge);

  // The seam: a dark line on the front inside a softer halo. Without the core
  // the two halves of a same-image wipe are identical and the pass is invisible.
  float seam = min(1.0, band * (0.22 + 0.20 * n) + core * 0.85);
  col = mix(col, uInk * 0.42, seam * uInkAmount);
  gl_FragColor = vec4(col, 1.0);
}
`;
