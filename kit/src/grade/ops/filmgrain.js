// Film Grain — Luminance-weighted grain with size and colour roughness.
import { head, lib } from './_lib.js';

export const spec = {
  id: 'filmgrain',
  name: 'Film Grain',
  group: 'Creative',
  oneliner: 'Luminance-weighted grain with size and colour roughness.',
  params: {
    amount: {"default": 0.35, "min": 0, "max": 1, "label": "Amount"},
    size: {"default": 0.5, "min": 0.01, "max": 2, "label": "Size"},
    colourOpacity: {"default": 0.15, "min": 0, "max": 1, "label": "Colour grain"},
    rough: {"default": 0.3, "min": 0, "max": 1, "label": "Roughness"}
  },
  styles: [{"id": "fine", "name": "Fine", "params": {"amount": 0.25, "size": 0.9}}, {"id": "35mm", "name": "35mm", "params": {"amount": 0.5, "size": 0.45, "colourOpacity": 0.3}}, {"id": "push", "name": "Push", "params": {"amount": 0.8, "size": 0.3, "rough": 0.6}}],
};

export const frag = head + lib + /* glsl */ `
void main() {
  vec3 c = texture2D(tMap, vUv).rgb;

  vec2 px = floor(vUv / max(uTexel, vec2(1e-5)) * u_size);
  float n = hash12(px + vec2(uTime * 13.0, uTime * 7.0));
  float n2 = hash12(px * 1.7 - vec2(uTime * 5.0));
  float l = luma(c);
  // Grain peaks in the midtones, as silver does.
  float w = mix(0.35, 1.0, 1.0 - abs(l - 0.45) * 1.8) * mix(0.55, 1.0, u_rough);
  c += (n - 0.5) * u_amount * w * 0.24;
  c += vec3(n2 - 0.5, n - 0.5, n2 - 0.5) * u_amount * u_colourOpacity * w * 0.20;

  gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
}
`;
