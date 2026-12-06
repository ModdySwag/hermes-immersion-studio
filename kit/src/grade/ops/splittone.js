// Split Tone — Two hues, one in the shadows one in the highlights, with a balance point.
import { head, lib } from './_lib.js';

export const spec = {
  id: 'splittone',
  name: 'Split Tone',
  group: 'Creative',
  oneliner: 'Two hues, one in the shadows one in the highlights, with a balance point.',
  params: {
    shadowHue: {"default": 210, "min": 0, "max": 360, "label": "Shadow hue"},
    shadowAmount: {"default": 0.3, "min": 0, "max": 1, "label": "Shadow amount"},
    hiliteHue: {"default": 40, "min": 0, "max": 360, "label": "Highlight hue"},
    hiliteAmount: {"default": 0.2, "min": 0, "max": 1, "label": "Highlight amount"},
    balance: {"default": 0.5, "min": 0, "max": 1, "label": "Balance"},
    saturation: {"default": 0.6, "min": 0, "max": 1, "label": "Saturation"},
    blendStyle: {"default": 0, "min": 0, "max": 2, "label": "Style"}
  },
  styles: [{"id": "classic", "name": "Classic", "params": {}}, {"id": "cinema", "name": "Cinema", "params": {"shadowHue": 195, "shadowAmount": 0.5, "hiliteHue": 35, "hiliteAmount": 0.3}}, {"id": "neon", "name": "Neon", "params": {"shadowHue": 280, "shadowAmount": 0.55, "hiliteHue": 160, "hiliteAmount": 0.45, "saturation": 0.9}}],
};

export const frag = head + lib + /* glsl */ `
void main() {
  vec3 c = texture2D(tMap, vUv).rgb;

  float l = luma(c);
  float pivot = mix(0.25, 0.75, u_balance);
  float sMask = 1.0 - smoothstep(pivot - 0.35, pivot + 0.15, l);
  float hMask = smoothstep(pivot - 0.15, pivot + 0.35, l);
  vec3 sc = hsv2rgb(vec3(u_shadowHue / 360.0, 0.9, 1.0));
  vec3 hc = hsv2rgb(vec3(u_hiliteHue / 360.0, 0.9, 1.0));
  // Style 1 is soft light, 2 is a straight tint multiply, 0 is additive.
  float sAmt = u_shadowAmount * sMask;
  float hAmt = u_hiliteAmount * hMask;
  if (u_blendStyle < 0.5) {
    c += (sc - 0.5) * sAmt * u_saturation + (hc - 0.5) * hAmt * u_saturation;
  } else if (u_blendStyle < 1.5) {
    c = softLight(c, mix(vec3(0.5), sc, sAmt) );
    c = softLight(c, mix(vec3(0.5), hc, hAmt));
  } else {
    c *= mix(vec3(1.0), sc, sAmt * 0.55);
    c *= mix(vec3(1.0), hc, hAmt * 0.55);
  }

  gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
}
`;
