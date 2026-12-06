// Glow — Directional bloom with soft, star and streak modes.
import { head, lib } from './_lib.js';

export const spec = {
  id: 'glow',
  name: 'Glow',
  group: 'Light',
  oneliner: 'Directional bloom with soft, star and streak modes.',
  params: {
    amount: {"default": 0.4, "min": 0, "max": 1, "label": "Amount"},
    radius: {"default": 14, "min": 1, "max": 40, "label": "Radius"},
    threshold: {"default": 0.62, "min": 0.2, "max": 1, "label": "Threshold"},
    warmth: {"default": 0.2, "min": 0, "max": 1, "label": "Warmth"},
    saturation: {"default": 0, "min": -1, "max": 1, "label": "Saturation"},
    style: {"default": 0, "min": 0, "max": 4, "label": "Style", "type": "enum", "options": [{"v": 0, "label": "Soft"}, {"v": 1, "label": "Bloom"}, {"v": 2, "label": "Star"}, {"v": 3, "label": "Streak"}, {"v": 4, "label": "Halo"}]}
  },
  styles: [{"id": "soft", "name": "Soft", "params": {"amount": 0.35, "radius": 18}}, {"id": "dream", "name": "Dream", "params": {"amount": 0.6, "radius": 28, "threshold": 0.45}}, {"id": "star", "name": "Star", "params": {"style": 2, "amount": 0.7, "radius": 26}}, {"id": "streak", "name": "Streak", "params": {"style": 3, "amount": 0.7, "radius": 20}}],
};

export const frag = head + lib + /* glsl */ `
void main() {
  vec3 c = texture2D(tMap, vUv).rgb;

  vec2 r = uTexel * u_radius;
  vec3 g = vec3(0.0);
  float wsum = 0.0;
  // 12 taps on two rings; directions change with the style.
  for (int i = 0; i < 12; i++) {
    float a = float(i) * 0.5235988;
    float w = 1.0;
    vec2 d = vec2(cos(a), sin(a));
    if (u_style > 1.5 && u_style < 2.5) { d = vec2(cos(a) * abs(cos(a)), sin(a) * abs(sin(a))); }
    if (u_style > 2.5 && u_style < 3.5) { d = vec2(cos(a) * 0.35, sin(a)); }
    vec3 s = texture2D(tMap, vUv + d * r).rgb;
    s *= smoothstep(u_threshold, 1.0, luma(s));
    g += s * w;
    wsum += w;
  }
  g /= max(wsum, 1.0);
  if (u_style > 3.5) {
    vec3 inner = texture2D(tMap, vUv + vec2(0.0, uTexel.y * u_radius * 0.35)).rgb;
    g = mix(g, inner, 0.45);
  }
  g *= vec3(1.0 + u_warmth * 0.35, 1.0 + u_warmth * 0.12, 1.0 - u_warmth * 0.18);
  g = scaleSat(g, 1.0 + u_saturation);
  // Bloom style adds, the rest screen; screen keeps highlights sane.
  c = u_style > 0.5 && u_style < 1.5 ? (c + g * u_amount) : (c + g * u_amount - c * g * u_amount * 0.6);

  gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
}
`;
