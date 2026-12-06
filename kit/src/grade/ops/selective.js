// Colour Editor — Shift hue, saturation and lightness in one hue band only.
import { head, lib } from './_lib.js';

export const spec = {
  id: 'selective',
  name: 'Colour Editor',
  group: 'Creative',
  oneliner: 'Shift hue, saturation and lightness in one hue band only.',
  params: {
    hueCentre: { default: 40, min: 0, max: 360, label: 'Hue centre' },
    hueWidth: { default: 30, min: 0, max: 120, label: 'Hue width' },
    hueShift: { default: 0, min: -180, max: 180, label: 'Hue shift' },
    satShift: { default: 0, min: -1, max: 1, label: 'Saturation' },
    lightShift: { default: 0, min: -0.5, max: 0.5, label: 'Lightness' },
  },
  styles: [
    { id: 'golden', name: 'Golden', params: { hueCentre: 40, hueWidth: 30, satShift: 0.35, lightShift: 0.08 } },
    { id: 'sky', name: 'Sky', params: { hueCentre: 210, hueWidth: 46, hueShift: 12, satShift: 0.3 } },
    { id: 'pull-red', name: 'Pull Red', params: { hueCentre: 0, hueWidth: 24, satShift: -0.5, lightShift: 0.05 } },
  ],
};

export const frag = head + lib + /* glsl */ `
void main() {
  vec3 c = texture2D(tMap, vUv).rgb;

  float h = hueOf(c) * 360.0;
  float dh = abs(h - u_hueCentre);
  dh = min(dh, 360.0 - dh);
  float w = max(u_hueWidth, 1.0);
  float m = 1.0 - smoothstep(w * 0.55, w, dh);
  // Grey pixels have no reliable hue, so fade the mask out on them.
  m *= smoothstep(0.015, 0.11, sat(c));

  if (abs(u_hueShift) > 0.001) c = mix(c, hueRotate(c, u_hueShift), m);
  if (abs(u_satShift) > 0.001) c = mix(c, scaleSat(c, 1.0 + u_satShift), m);
  c += m * u_lightShift * 0.4;

  gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
}
`;
