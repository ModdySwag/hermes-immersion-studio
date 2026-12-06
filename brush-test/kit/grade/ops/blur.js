// Blur — Gaussian, box or luma-preserving surface blur.
import { head, lib } from './_lib.js';

export const spec = {
  id: 'blur',
  name: 'Blur',
  group: 'Lens',
  oneliner: 'Gaussian, box or luma-preserving surface blur.',
  params: {
    radius: { default: 8, min: 0, max: 40, label: 'Radius' },
    quality: { default: 0.6, min: 0, max: 1, label: 'Quality' },
    mode: {
      default: 0, min: 0, max: 2, label: 'Mode', type: 'enum',
      options: [{ v: 0, label: 'Gaussian' }, { v: 1, label: 'Box' }, { v: 2, label: 'Surface' }],
    },
  },
  styles: [
    { id: 'soft-focus', name: 'Soft Focus', params: { mode: 0, radius: 16, quality: 0.95 } },
    { id: 'box', name: 'Box', params: { mode: 1, radius: 20 } },
    { id: 'surface', name: 'Surface', params: { mode: 2, radius: 12, quality: 0.9 } },
  ],
};

export const frag = head + lib + /* glsl */ `
void main() {
  vec3 base = texture2D(tMap, vUv).rgb;
  if (u_radius < 0.25) {
    gl_FragColor = vec4(clamp(base, 0.0, 1.0), 1.0);
    return;
  }

  int taps = int(mix(4.0, 18.0, u_quality));
  float tapsF = float(taps);
  vec2 rad = uTexel * u_radius;
  float l0 = luma(base);

  vec3 acc = base;
  float wsum = 1.0;
  for (int i = 0; i < 18; i++) {
    if (i >= taps) break;
    float fi = float(i);
    float a = fi * 2.39996323;
    float rr = sqrt((fi + 0.6) / tapsF);
    vec3 s = texture2D(tMap, vUv + vec2(cos(a), sin(a)) * rr * rad).rgb;
    float w;
    if (u_mode < 0.5) w = exp(-rr * rr * 2.6);
    else if (u_mode < 1.5) w = 1.0;
    // Surface: keep taps that sit near the centre luma, so edges survive.
    else w = exp(-abs(luma(s) - l0) * 9.0);
    acc += s * w;
    wsum += w;
  }

  vec3 c = acc / wsum;
  gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
}
`;
