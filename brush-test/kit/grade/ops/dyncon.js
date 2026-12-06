// Dynamic Contrast — Local contrast at three radii plus a vibrance pass.
import { head, lib } from './_lib.js';

export const spec = {
  id: 'dyncon',
  name: 'Dynamic Contrast',
  group: 'Essentials',
  oneliner: 'Local contrast at three radii plus a vibrance pass.',
  params: {
    small: {"default": 0.2, "min": 0, "max": 1, "label": "Small"},
    medium: {"default": 0.15, "min": -0.5, "max": 1, "label": "Medium"},
    large: {"default": 0.15, "min": -1, "max": 1, "label": "Large"},
    shadows: {"default": 0, "min": -0.5, "max": 1, "label": "Shadows"},
    highlights: {"default": 0, "min": -0.5, "max": 1, "label": "Highlights"},
    whites: {"default": 0, "min": -0.5, "max": 1, "label": "Whites"},
    blacks: {"default": 0, "min": -0.5, "max": 1, "label": "Blacks"},
    vibrance: {"default": 0, "min": -1, "max": 1, "label": "Vibrance"}
  },
  styles: [{"id": "clean", "name": "Clean", "params": {"small": 0.28, "medium": 0.12, "large": 0}}, {"id": "structure", "name": "Structure", "params": {"medium": 0.4, "large": 0.3}}, {"id": "glow", "name": "Glow", "params": {"large": 0.45, "highlights": 0.2, "vibrance": 0.2}}],
};

export const frag = head + lib + /* glsl */ `
void main() {
  vec3 c = texture2D(tMap, vUv).rgb;

  float l = luma(c);
  float a = lumaBlur(tMap, vUv, vec2(uTexel.x, 0.0));
  float b = lumaBlur(tMap, vUv, vec2(uTexel.x * 6.0, uTexel.y * 6.0));
  float d = lumaBlur(tMap, vUv, vec2(uTexel.x * 22.0, uTexel.y * 22.0));
  float detail = (l - a) * u_small + (l - b) * u_medium + (l - d) * u_large;
  // Detail only in the midtones keeps flat skies and deep shadow noise clean.
  float mid = 1.0 - pow(abs(l - 0.5) * 2.0, 2.0);
  c += detail * mix(0.35, 1.0, mid) * 1.6;
  c += u_shadows * (1.0 - smoothstep(0.0, 0.5, l)) * 0.25;
  c += u_highlights * smoothstep(0.5, 1.0, l) * 0.25;
  c += u_whites * smoothstep(0.75, 1.0, l) * 0.22;
  c -= u_blacks * (1.0 - smoothstep(0.0, 0.25, l)) * 0.22;
  float s = sat(c);
  c = mix(vec3(luma(c)), c, 1.0 + u_vibrance * (1.0 - s) * 0.8);

  gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
}
`;
