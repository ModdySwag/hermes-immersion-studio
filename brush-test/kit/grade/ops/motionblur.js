// Motion Blur — Directional smear along an angle, with a quality control.
import { head, lib } from './_lib.js';

export const spec = {
  id: 'motionblur',
  name: 'Motion Blur',
  group: 'Lens',
  oneliner: 'Directional smear along an angle, with a quality control.',
  params: {
    angle: { default: 0, min: 0, max: 360, label: 'Angle' },
    distance: { default: 8, min: 0, max: 60, label: 'Distance' },
    quality: { default: 0.6, min: 0, max: 1, label: 'Quality' },
  },
  styles: [
    { id: 'pan', name: 'Pan', params: { angle: 0, distance: 20 } },
    { id: 'whip', name: 'Whip', params: { angle: 200, distance: 46, quality: 0.9 } },
    { id: 'shutter', name: 'Shutter', params: { angle: 12, distance: 6, quality: 0.95 } },
  ],
};

export const frag = head + lib + /* glsl */ `
void main() {
  float a = radians(u_angle);
  vec2 stepUV = vec2(cos(a), sin(a)) * uTexel * u_distance;
  int taps = int(mix(4.0, 16.0, u_quality));
  float tapsF = float(taps);

  vec3 acc = vec3(0.0);
  float wsum = 0.0;
  for (int i = 0; i < 16; i++) {
    if (i >= taps) break;
    float t = (float(i) + 0.5) / tapsF - 0.5;
    // Triangle weight: the ends of the smear fade out.
    float w = 1.0 - abs(t) * 1.3;
    acc += texture2D(tMap, vUv + stepUV * t).rgb * w;
    wsum += w;
  }
  vec3 c = acc / max(wsum, 1e-4);

  gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
}
`;
