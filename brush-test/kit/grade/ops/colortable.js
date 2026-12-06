// Colour Table — Named film tables with contrast and saturation trim.
import { head, lib } from './_lib.js';

export const spec = {
  id: 'colortable',
  name: 'Colour Table',
  group: 'Creative',
  oneliner: 'Named film tables with contrast and saturation trim.',
  params: {
    table: {"default": 1, "min": 0, "max": 7, "label": "Table", "type": "enum", "options": [{"v": 0, "label": "Neutral"}, {"v": 1, "label": "Teal & orange"}, {"v": 2, "label": "Fuji"}, {"v": 3, "label": "Kodachrome"}, {"v": 4, "label": "Cinestill"}, {"v": 5, "label": "Faded"}, {"v": 6, "label": "Selenium"}, {"v": 7, "label": "Night"}]},
    contrast: {"default": 0, "min": -1, "max": 1, "label": "Contrast"},
    saturation: {"default": 0, "min": -1, "max": 1, "label": "Saturation"},
    amount: {"default": 1, "min": 0, "max": 1, "label": "Amount"}
  },
  styles: [{"id": "teal", "name": "Teal & orange", "params": {"table": 1}}, {"id": "fuji", "name": "Fuji", "params": {"table": 2}}, {"id": "kodachrome", "name": "Kodachrome", "params": {"table": 3}}, {"id": "selenium", "name": "Selenium", "params": {"table": 6}}],
};

export const frag = head + lib + /* glsl */ `
void main() {
  vec3 c = texture2D(tMap, vUv).rgb;

  float l = luma(c);
  vec3 g = c;
  int t = int(u_table + 0.5);
  if (t == 1) { g = mix(g, mix(vec3(l) * vec3(0.86, 1.0, 1.14), vec3(l) * vec3(1.16, 1.0, 0.84), smoothstep(0.35, 0.8, l)), 0.9); }
  else if (t == 2) { g = mix(g, g * vec3(0.94, 1.05, 0.96) + vec3(0.02, 0.02, 0.0), 0.9); g = contrastCurve(g, 0.12, 0.5); }
  else if (t == 3) { g = g * vec3(1.12, 0.98, 0.9); g = contrastCurve(g, 0.3, 0.45); g = scaleSat(g, 1.15); }
  else if (t == 4) { g += vec3(0.05, 0.02, 0.0) * smoothstep(0.5, 1.0, l); g = mix(g, g * vec3(1.06, 1.0, 0.97), 0.8); }
  else if (t == 5) { g = mix(vec3(l), g, 0.72) + vec3(0.06); g = contrastCurve(g, -0.15, 0.5); }
  else if (t == 6) { g = vec3(dot(g, vec3(0.9, 0.95, 1.1))) * vec3(0.96, 0.99, 1.06); g = contrastCurve(g, 0.2, 0.45); }
  else if (t == 7) { g = g * vec3(0.86, 0.96, 1.2) + vec3(0.01, 0.01, 0.04); }
  g = contrastCurve(g, u_contrast, 0.5);
  g = scaleSat(g, 1.0 + u_saturation);
  c = mix(c, g, u_amount);

  gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
}
`;
