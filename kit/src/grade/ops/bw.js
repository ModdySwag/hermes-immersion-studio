// Black & White — Channel-mixed monochrome with its own tone controls and grain.
import { head, lib } from './_lib.js';

export const spec = {
  id: 'bw',
  name: 'Black & White',
  group: 'Creative',
  oneliner: 'Channel-mixed monochrome with its own tone controls and grain.',
  params: {
    red: {"default": 0.3, "min": -1, "max": 2, "label": "Red"},
    green: {"default": 0.59, "min": -1, "max": 2, "label": "Green"},
    blue: {"default": 0.11, "min": -1, "max": 2, "label": "Blue"},
    brightness: {"default": 0, "min": -1, "max": 1, "label": "Brightness"},
    contrast: {"default": 0, "min": -1, "max": 1, "label": "Contrast"},
    shadows: {"default": 0, "min": -1, "max": 1, "label": "Shadows"},
    highlights: {"default": 0, "min": -1, "max": 1, "label": "Highlights"},
    detail: {"default": 0, "min": -0.5, "max": 1, "label": "Detail"},
    grain: {"default": 0, "min": 0, "max": 1, "label": "Grain"},
    grainSize: {"default": 0.4, "min": 0.01, "max": 2, "label": "Grain size"},
    tone: {"default": 0, "min": -1, "max": 1, "label": "Toning"}
  },
  styles: [{"id": "neutral", "name": "Neutral", "params": {}}, {"id": "contrast", "name": "Contrast", "params": {"contrast": 0.35, "detail": 0.3}}, {"id": "film", "name": "Film", "params": {"red": 0.42, "blue": 0.05, "grain": 0.25, "tone": 0.15}}, {"id": "bright", "name": "Bright", "params": {"shadows": 0.3, "highlights": 0.2, "brightness": 0.15}}],
};

export const frag = head + lib + /* glsl */ `
void main() {
  vec3 c = texture2D(tMap, vUv).rgb;

  float l = dot(c, vec3(u_red, u_green, u_blue));
  l += u_brightness * 0.22;
  float sh = 1.0 - smoothstep(0.0, 0.55, l);
  float hi = smoothstep(0.45, 1.0, l);
  l += u_shadows * 0.3 * sh + u_highlights * 0.3 * hi;
  float ld = lumaBlur(tMap, vUv, uTexel * 1.5);
  l += (l - ld) * u_detail * 1.3;
  l = contrastCurve(vec3(l), u_contrast, 0.5).r;
  float n = hash12(floor(vUv / max(uTexel, vec2(1e-5)) * u_grainSize) + vec2(uTime * 0.6));
  l += (n - 0.5) * u_grain * 0.18;
  // Toning pushes the monochrome toward sepia (positive) or selenium (negative).
  vec3 tint = mix(vec3(0.94, 0.96, 1.04), vec3(1.05, 0.99, 0.9), smoothstep(-0.05, 0.05, u_tone));
  c = vec3(l) * mix(vec3(1.0), tint, abs(u_tone));

  gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
}
`;
