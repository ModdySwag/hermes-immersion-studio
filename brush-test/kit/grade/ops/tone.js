// Tone Enhancer — Exposure, contrast and the four tone bands, with clarity and detail.
import { head, lib } from './_lib.js';

export const spec = {
  id: 'tone',
  name: 'Tone Enhancer',
  group: 'Essentials',
  oneliner: 'Exposure, contrast and the four tone bands, with clarity and detail.',
  params: {
    exposure: {"default": 0, "min": -2, "max": 2, "label": "Exposure"},
    contrast: {"default": 0, "min": -1, "max": 1, "label": "Contrast"},
    brightness: {"default": 0, "min": -1, "max": 1, "label": "Brightness"},
    shadows: {"default": 0, "min": -1, "max": 1, "label": "Shadows"},
    highlights: {"default": 0, "min": -1, "max": 1, "label": "Highlights"},
    whites: {"default": 0, "min": -1, "max": 1, "label": "Whites"},
    blacks: {"default": 0, "min": -1, "max": 1, "label": "Blacks"},
    compression: {"default": 0, "min": 0, "max": 1, "label": "Compression"},
    clarity: {"default": 0, "min": 0, "max": 1, "label": "Clarity"},
    detail: {"default": 0, "min": -0.5, "max": 1, "label": "Detail"}
  },
  styles: [{"id": "subtle", "name": "Subtle", "params": {"contrast": 0.12, "clarity": 0.15}}, {"id": "punch", "name": "Punch", "params": {"contrast": 0.34, "clarity": 0.32, "whites": 0.12, "blacks": -0.12}}, {"id": "soft", "name": "Soft", "params": {"contrast": -0.18, "compression": 0.35, "highlights": -0.15}}, {"id": "recover", "name": "Recover", "params": {"shadows": 0.35, "highlights": -0.35, "blacks": 0.1}}],
};

export const frag = head + lib + /* glsl */ `
void main() {
  vec3 c = texture2D(tMap, vUv).rgb;

  c *= pow(2.0, u_exposure);
  c += u_brightness * 0.22;
  float l = luma(c);
  float sh = 1.0 - smoothstep(0.0, 0.55, l);
  float hi = smoothstep(0.45, 1.0, l);
  c += u_shadows * 0.30 * sh + u_highlights * 0.30 * hi;
  c += u_whites * 0.26 * smoothstep(0.72, 1.0, l) - u_blacks * 0.26 * (1.0 - smoothstep(0.0, 0.28, l));
  float lb = lumaBlur(tMap, vUv, vec2(uTexel.x * 4.0, 0.0));
  c += (luma(c) - lb) * u_clarity * 1.5;
  float ld = lumaBlur(tMap, vUv, uTexel * 1.5);
  c += (luma(c) - ld) * u_detail * 1.1;
  c = contrastCurve(c, u_contrast, 0.5);
  c = mix(c, 0.5 + (c - 0.5) * (1.0 - u_compression * 0.55), 0.65 * step(0.001, u_compression));

  gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
}
`;
