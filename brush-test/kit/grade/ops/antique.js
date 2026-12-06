// Antique — Hand-coloured plate: sepia body, warm highlights, soft haze.
import { head, lib } from './_lib.js';

export const spec = {
  id: 'antique',
  name: 'Antique',
  group: 'Creative',
  oneliner: 'Hand-coloured plate: sepia body, warm highlights, soft haze.',
  params: {
    balance: {"default": 0.45, "min": 0, "max": 1, "label": "Balance"},
    brightness: {"default": 0.05, "min": 0, "max": 0.5, "label": "Brightness"},
    hilites: {"default": 0.35, "min": 0, "max": 1, "label": "Highlight warmth"},
    shadows: {"default": 0.2, "min": 0, "max": 1, "label": "Shadow warmth"},
    haze: {"default": 0.05, "min": 0, "max": 0.4, "label": "Haze"},
    saturation: {"default": -0.4, "min": -1, "max": 0.2, "label": "Saturation"}
  },
  styles: [{"id": "plate", "name": "Plate", "params": {}}, {"id": "sepia", "name": "Sepia", "params": {"saturation": -0.75, "hilites": 0.2}}, {"id": "hand", "name": "Hand coloured", "params": {"saturation": -0.15, "balance": 0.5}}],
};

export const frag = head + lib + /* glsl */ `
void main() {
  vec3 c = texture2D(tMap, vUv).rgb;

  float l = luma(c);
  vec3 warmS = vec3(0.36, 0.24, 0.16);
  vec3 warmH = vec3(0.62, 0.52, 0.36);
  vec3 a = mix(vec3(l), c, 1.0 + u_saturation);
  a = mix(a, a * warmS * 2.2, (1.0 - u_balance) * u_shadows * 1.6);
  a = mix(a, a * warmH * 2.0, u_balance * u_hilites * 1.6);
  a = mix(a, vec3(luma(a)) * vec3(1.04, 0.98, 0.88), 0.5);
  a += u_brightness * 0.2 + u_haze * vec3(0.12, 0.1, 0.07);
  a = contrastCurve(a, 0.1, 0.45);

  gl_FragColor = vec4(clamp(a, 0.0, 1.0), 1.0);
}
`;
