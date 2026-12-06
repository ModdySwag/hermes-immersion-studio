// Cross Process — The wrong chemistry look: green shadows, yellow highlights, snap.
import { head, lib } from './_lib.js';

export const spec = {
  id: 'crossproc',
  name: 'Cross Process',
  group: 'Creative',
  oneliner: 'The wrong chemistry look: green shadows, yellow highlights, snap.',
  params: {
    amount: {"default": 0.6, "min": 0, "max": 1, "label": "Amount"},
    brightness: {"default": 0, "min": -1, "max": 1, "label": "Brightness"},
    contrast: {"default": 0.25, "min": -1, "max": 1, "label": "Contrast"},
    saturation: {"default": -0.15, "min": -1, "max": 1, "label": "Saturation"}
  },
  styles: [{"id": "classic", "name": "Classic", "params": {}}, {"id": "mild", "name": "Mild", "params": {"amount": 0.3, "contrast": 0.1, "saturation": 0}}, {"id": "acid", "name": "Acid", "params": {"amount": 0.9, "contrast": 0.5, "saturation": 0.3}}],
};

export const frag = head + lib + /* glsl */ `
void main() {
  vec3 c = texture2D(tMap, vUv).rgb;

  float l = luma(c);
  vec3 x = c;
  x.r = clamp(x.r * (1.0 + smoothstep(0.4, 1.0, l) * 0.35), 0.0, 1.0);
  x.g = clamp(x.g * (1.0 - smoothstep(0.0, 0.55, l) * 0.22 + 0.08), 0.0, 1.0);
  x.b = clamp(x.b * (0.82 + smoothstep(0.0, 0.5, l) * 0.24), 0.0, 1.0);
  x = contrastCurve(x, u_contrast, 0.42);
  x += u_brightness * 0.2;
  x = scaleSat(x, 1.0 + u_saturation);
  c = mix(c, x, u_amount);

  gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
}
`;
