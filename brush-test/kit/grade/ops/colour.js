// Colour Enhancer — Saturation, vibrance and a temperature/tint shift with skin guard.
import { head, lib } from './_lib.js';

export const spec = {
  id: 'colour',
  name: 'Colour Enhancer',
  group: 'Essentials',
  oneliner: 'Saturation, vibrance and a temperature/tint shift with skin guard.',
  params: {
    saturation: {"default": 0, "min": -1, "max": 1, "label": "Saturation"},
    vibrance: {"default": 0, "min": -1, "max": 1, "label": "Vibrance"},
    temp: {"default": 0, "min": -1, "max": 1, "label": "Temperature"},
    tint: {"default": 0, "min": -1, "max": 1, "label": "Tint"},
    shadows: {"default": 0, "min": 0, "max": 1, "label": "Shadow colour"},
    highlights: {"default": 0, "min": 0, "max": 1, "label": "Highlight colour"},
    protectSkin: {"default": 0.4, "min": 0, "max": 1, "label": "Protect skin"}
  },
  styles: [{"id": "natural", "name": "Natural", "params": {"vibrance": 0.25}}, {"id": "vivid", "name": "Vivid", "params": {"saturation": 0.35, "vibrance": 0.3}}, {"id": "cool", "name": "Cool", "params": {"temp": -0.35, "tint": 0.08}}, {"id": "warm", "name": "Warm", "params": {"temp": 0.35, "tint": -0.05}}, {"id": "muted", "name": "Muted", "params": {"saturation": -0.35}}],
};

export const frag = head + lib + /* glsl */ `
void main() {
  vec3 c = texture2D(tMap, vUv).rgb;

  // Temperature is a white-balance style channel gain, tint the green axis.
  c.r *= 1.0 + u_temp * 0.22;
  c.b *= 1.0 - u_temp * 0.22;
  c.g *= 1.0 + u_tint * 0.16;
  float l = luma(c);
  float s = sat(c);
  // Vibrance leans on unsaturated pixels and protects skin hues.
  float skin = 1.0 - smoothstep(0.02, 0.16, abs(hueOf(c) - 0.055)) * u_protectSkin;
  c = mix(vec3(l), c, 1.0 + u_vibrance * (1.0 - s) * skin * 0.9);
  c = scaleSat(c, 1.0 + u_saturation);
  c += u_shadows * (1.0 - smoothstep(0.0, 0.45, l)) * 0.06;
  c -= u_highlights * smoothstep(0.55, 1.0, l) * 0.06;

  gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
}
`;
