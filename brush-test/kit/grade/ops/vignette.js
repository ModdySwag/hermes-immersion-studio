// Vignette — Darkens or lifts the corners, with roundness and highlight guard.
import { head, lib } from './_lib.js';

export const spec = {
  id: 'vignette',
  name: 'Vignette',
  group: 'Essentials',
  oneliner: 'Darkens or lifts the corners, with roundness and highlight guard.',
  params: {
    brightness: {"default": -0.45, "min": -1, "max": 1, "label": "Brightness"},
    size: {"default": 0.55, "min": 0, "max": 1, "label": "Size"},
    feather: {"default": 0.5, "min": 0, "max": 1, "label": "Feather"},
    roundness: {"default": 0, "min": -1, "max": 1, "label": "Roundness"},
    highlights: {"default": 0.25, "min": 0, "max": 1, "label": "Protect highlights"},
    mode: {"default": 0, "min": 0, "max": 2, "label": "Type", "type": "enum", "options": [{"v": 0, "label": "Normal"}, {"v": 1, "label": "Soft"}, {"v": 2, "label": "Hard"}]}
  },
  styles: [{"id": "subtle", "name": "Subtle", "params": {"brightness": -0.28, "size": 0.62}}, {"id": "strong", "name": "Strong", "params": {"brightness": -0.7, "size": 0.4}}, {"id": "big-softy", "name": "Big Softy", "params": {"brightness": -0.35, "size": 0.85, "feather": 0.9}}, {"id": "edges", "name": "Edges", "params": {"brightness": -0.5, "size": 0.72, "feather": 0.2, "roundness": -0.5}}, {"id": "lift", "name": "Lift", "params": {"brightness": 0.4, "size": 0.7}}],
};

export const frag = head + lib + /* glsl */ `
void main() {
  vec3 c = texture2D(tMap, vUv).rgb;

  vec2 p = vUv - 0.5;
  float aspect = uTexel.y / max(uTexel.x, 1e-6);
  // Roundness morphs the falloff between an ellipse and a rectangle-ish frame.
  p.x *= mix(1.0, 1.0 / max(aspect, 0.05), 0.0);
  float rr = 1.0 + u_roundness * 0.6;
  vec2 q = p * vec2(2.0 / max(rr, 0.2), 2.0);
  float d = length(q);
  if (u_roundness < 0.0) {
    float box = max(abs(q.x), abs(q.y));
    d = mix(d, box, -u_roundness);
  }
  float inner = mix(0.9, 0.15, u_size);
  float soft = mix(0.06, 0.85, u_feather) * (u_mode < 0.5 ? 1.0 : u_mode < 1.5 ? 1.6 : 0.35);
  float v = smoothstep(inner, inner + soft, d);
  float l = luma(c);
  float guard = 1.0 - smoothstep(0.65, 1.0, l) * u_highlights;
  c *= 1.0 + u_brightness * v * guard;

  gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
}
`;
