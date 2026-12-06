// Sharpening — Unsharp, high-pass or progressive detail with a threshold.
import { head, lib } from './_lib.js';

export const spec = {
  id: 'sharpen',
  name: 'Sharpening',
  group: 'Essentials',
  oneliner: 'Unsharp, high-pass or progressive detail with a threshold.',
  params: {
    amount: {"default": 0, "min": 0, "max": 1.5, "label": "Amount"},
    radius: {"default": 4, "min": 0.5, "max": 30, "label": "Radius"},
    threshold: {"default": 0.08, "min": 0, "max": 1, "label": "Threshold"},
    detail: {"default": 0.3, "min": 0, "max": 1, "label": "Detail"},
    mode: {"default": 0, "min": 0, "max": 2, "label": "Mode", "type": "enum", "options": [{"v": 0, "label": "Unsharp"}, {"v": 1, "label": "High pass"}, {"v": 2, "label": "Progressive"}]}
  },
  styles: [{"id": "gentle", "name": "Gentle", "params": {"amount": 0.3, "threshold": 0.15}}, {"id": "crisp", "name": "Crisp", "params": {"amount": 0.7, "radius": 2, "threshold": 0.04}}, {"id": "structure", "name": "Structure", "params": {"mode": 2, "amount": 0.6, "detail": 0.6}}],
};

export const frag = head + lib + /* glsl */ `
void main() {
  vec3 c = texture2D(tMap, vUv).rgb;

  vec2 r = uTexel * u_radius;
  vec3 blur = (texture2D(tMap, vUv + vec2(r.x, 0.0)).rgb + texture2D(tMap, vUv - vec2(r.x, 0.0)).rgb
             + texture2D(tMap, vUv + vec2(0.0, r.y)).rgb + texture2D(tMap, vUv - vec2(0.0, r.y)).rgb) * 0.25;
  vec3 d = c - blur;
  float gate = smoothstep(u_threshold, u_threshold + 0.02, length(d));
  if (u_mode > 0.5 && u_mode < 1.5) {
    c = mix(c, 0.5 + d * 1.8, u_amount * gate);
  } else if (u_mode > 1.5) {
    float e = edgeAt(tMap, vUv, uTexel);
    c += d * u_amount * gate * (0.6 + u_detail);
    c += vec3(e) * u_detail * 0.25;
  } else {
    c += d * u_amount * gate;
  }

  gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
}
`;
