// Bleach Bypass — Silver retention: desaturated, hard contrast, detail forward.
import { head, lib } from './_lib.js';

export const spec = {
  id: 'bleach',
  name: 'Bleach Bypass',
  group: 'Creative',
  oneliner: 'Silver retention: desaturated, hard contrast, detail forward.',
  params: {
    amount: {"default": 0.6, "min": 0, "max": 1, "label": "Amount"},
    brightness: {"default": 0, "min": -0.5, "max": 0.5, "label": "Brightness"},
    contrast: {"default": 0.2, "min": -0.5, "max": 0.5, "label": "Contrast"},
    saturation: {"default": -0.35, "min": -0.8, "max": 0.5, "label": "Saturation"},
    detail: {"default": 0.1, "min": 0, "max": 0.5, "label": "Detail"},
    tint: {"default": 0, "min": 0, "max": 0.3, "label": "Tint"}
  },
  styles: [{"id": "classic", "name": "Classic", "params": {}}, {"id": "steel", "name": "Steel", "params": {"tint": 0.08, "saturation": -0.5}}, {"id": "flash", "name": "Flash", "params": {"amount": 0.85, "contrast": 0.35, "brightness": 0.1}}],
};

export const frag = head + lib + /* glsl */ `
void main() {
  vec3 c = texture2D(tMap, vUv).rgb;

  float l = luma(c);
  vec3 b = mix(vec3(l), c, 1.0 + u_saturation);
  // Overlay the luma back over itself: the bypass crunch.
  b = softLight(b, vec3(l));
  b = contrastCurve(b, u_contrast, 0.45);
  b += u_brightness * 0.25;
  float ld = lumaBlur(tMap, vUv, uTexel);
  b += (luma(b) - ld) * u_detail * 1.4;
  b += vec3(0.02, 0.012, 0.0) * u_tint * 8.0;
  c = mix(c, b, u_amount);

  gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
}
`;
