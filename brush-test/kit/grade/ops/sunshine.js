// Sunshine — Warm directional light from a point, with soft falloff and a glow core.
import { head, lib } from './_lib.js';

export const spec = {
  id: 'sunshine',
  name: 'Sunshine',
  group: 'Light',
  oneliner: 'Warm directional light from a point, with soft falloff and a glow core.',
  params: {
    amount: { default: 0.5, min: 0, max: 1, label: 'Amount' },
    warmth: { default: 0.5, min: 0, max: 1, label: 'Warmth' },
    glow: { default: 0.15, min: 0, max: 0.5, label: 'Glow' },
    saturation: { default: 0, min: -0.5, max: 0.2, label: 'Saturation' },
    x: { default: 0.7, min: 0, max: 1, label: 'X' },
    y: { default: 0.25, min: 0, max: 1, label: 'Y' },
    fade: { default: 0.05, min: 0, max: 0.3, label: 'Fade' },
  },
  styles: [
    { id: 'golden', name: 'Golden Hour', params: { amount: 0.72, warmth: 0.82, glow: 0.34, y: 0.16, fade: 0.12 } },
    { id: 'backlit', name: 'Backlit', params: { amount: 0.9, warmth: 0.62, glow: 0.5, x: 0.5, y: 0.46, fade: 0.26 } },
    { id: 'cold-morning', name: 'Cold Morning', params: { amount: 0.42, warmth: 0.16, glow: 0.06, saturation: -0.14, x: 0.22, y: 0.18 } },
  ],
};

export const frag = head + lib + /* glsl */ `
void main() {
  vec3 c = texture2D(tMap, vUv).rgb;

  float aspect = uTexel.y / max(uTexel.x, 1e-6);
  vec2 p = (vUv - vec2(u_x, u_y)) * vec2(aspect, 1.0);
  float d = length(p);
  vec2 dir = p / max(d, 1e-5);

  // Wide falloff: the frame warms toward the point and falls away from it.
  float fall = exp(-d * mix(5.0, 1.5, u_fade)) * (1.0 + u_fade * 0.9);
  // Rake the light so it reads as coming from off-frame, not a lamp in shot.
  float rake = 0.7 + 0.3 * clamp(0.5 - dir.y * 0.7 + dir.x * 0.3, 0.0, 1.0);
  float lit = clamp(fall * rake * u_amount, 0.0, 1.0);

  vec3 warm = mix(vec3(1.0, 0.96, 0.84), vec3(1.0, 0.71, 0.38), u_warmth);
  c += warm * lit * 0.5;
  c = mix(c, c * warm, lit * 0.35);

  // Glow core with a veiling haze around it, both riding the amount.
  float core = exp(-d * 24.0);
  c += warm * core * u_glow * u_amount * 3.2;
  c += warm * exp(-d * 4.0) * u_glow * u_amount * 0.2;

  c = scaleSat(c, 1.0 + u_saturation * lit);

  gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
}
`;
