// Radial Blur — Radial smear from a centre, with a zoom scale component.
import { head, lib } from './_lib.js';

export const spec = {
  id: 'radialblur',
  name: 'Radial Blur',
  group: 'Lens',
  oneliner: 'Radial smear from a centre, with a zoom scale component.',
  params: {
    cx: { default: 0.5, min: 0, max: 1, label: 'Centre X' },
    cy: { default: 0.5, min: 0, max: 1, label: 'Centre Y' },
    amount: { default: 0.3, min: 0, max: 1, label: 'Amount' },
    zoom: { default: 0.05, min: 0, max: 0.2, label: 'Zoom' },
    quality: { default: 0.6, min: 0, max: 1, label: 'Quality' },
  },
  styles: [
    { id: 'zoom-pull', name: 'Zoom Pull', params: { amount: 0.55, zoom: 0.12 } },
    { id: 'spin', name: 'Spin', params: { amount: 0.8, zoom: 0, quality: 0.95 } },
    { id: 'cinema', name: 'Cinema', params: { amount: 0.18, zoom: 0.04, quality: 0.9 } },
  ],
};

export const frag = head + lib + /* glsl */ `
void main() {
  float aspect = uTexel.y / max(uTexel.x, 1e-6);
  vec2 A = vec2(aspect, 1.0);
  vec2 ctr = vec2(u_cx, u_cy) * A;
  vec2 d = vUv * A - ctr;

  int taps = int(mix(4.0, 16.0, u_quality));
  float tapsF = float(taps);
  vec3 acc = texture2D(tMap, vUv).rgb;
  float wsum = 1.0;

  for (int i = 0; i < 16; i++) {
    if (i >= taps) break;
    float t = (float(i) + 0.5) / tapsF - 0.5;
    float k = 1.0 + t * (u_amount * 2.0 + u_zoom * 3.0);
    vec2 suv = (ctr + d * k) / A;
    float w = 1.0 - abs(t) * 0.9;
    acc += texture2D(tMap, suv).rgb * w;
    wsum += w;
  }

  vec3 c = acc / wsum;
  gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
}
`;
