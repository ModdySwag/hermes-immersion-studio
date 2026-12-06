// Vintage — Aged film: matte lift, muted colour and grain.
import { head, lib } from './_lib.js';

export const spec = {
  id: 'vintage',
  name: 'Vintage',
  group: 'Creative',
  oneliner: 'Aged film: matte lift, muted colour and grain.',
  params: {
    amount: {"default": 0.6, "min": 0, "max": 1, "label": "Amount"},
    saturation: {"default": -0.35, "min": -1, "max": 0.3, "label": "Saturation"},
    fade: {"default": 0.35, "min": 0, "max": 1, "label": "Fade"},
    hue: {"default": 38, "min": 0, "max": 360, "label": "Hue"},
    grain: {"default": 0.2, "min": 0, "max": 1, "label": "Grain"},
    grainSize: {"default": 0.6, "min": 0.01, "max": 2, "label": "Grain size"}
  },
  styles: [{"id": "70s", "name": "70s", "params": {}}, {"id": "faded", "name": "Faded", "params": {"fade": 0.6, "saturation": -0.5}}, {"id": "warm", "name": "Warm", "params": {"hue": 28, "saturation": -0.2}}],
};

export const frag = head + lib + /* glsl */ `
void main() {
  vec3 c = texture2D(tMap, vUv).rgb;

  float l = luma(c);
  vec3 tint = hsv2rgb(vec3(u_hue / 360.0, 0.35, 1.0));
  vec3 v = mix(c, vec3(l) * tint * 1.08, 0.45);
  v = scaleSat(v, 1.0 + u_saturation);
  // Matte lift: pull the black point up and roll the highlight off.
  v = mix(v, v * 0.82 + 0.14, u_fade);
  v = contrastCurve(v, 0.12, 0.5);
  float n = hash12(floor(vUv / max(uTexel, vec2(1e-5)) * u_grainSize) + vec2(uTime * 0.4));
  v += (n - 0.5) * u_grain * 0.14;
  c = mix(c, v, u_amount);

  gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
}
`;
