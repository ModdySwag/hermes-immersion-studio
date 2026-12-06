// Lens Blur — Polygonal bokeh with blade curvature and bright-pass blooming.
import { head, lib } from './_lib.js';

export const spec = {
  id: 'lensblur',
  name: 'Lens Blur',
  group: 'Lens',
  oneliner: 'Polygonal bokeh with blade curvature and bright-pass blooming.',
  params: {
    radius: { default: 12, min: 1, max: 60, label: 'Radius' },
    sides: { default: 6, min: 3, max: 9, label: 'Blades' },
    curvature: { default: 0, min: -1, max: 1, label: 'Curvature' },
    blooming: { default: 3, min: 0, max: 8, label: 'Blooming' },
    brightness: { default: 0, min: -1, max: 0, label: 'Brightness' },
  },
  styles: [
    { id: 'helios', name: 'Helios', params: { curvature: 0.8, sides: 5, blooming: 5.5, radius: 18 } },
    { id: 'octagon', name: 'Octagon', params: { sides: 8, blooming: 1.6, radius: 14 } },
    { id: 'cats-eye', name: 'Cat\u2019s Eye', params: { curvature: -0.8, sides: 6, radius: 26, brightness: -0.15 } },
  ],
};

export const frag = head + lib + /* glsl */ `
void main() {
  vec3 base = texture2D(tMap, vUv).rgb;

  int taps = int(clamp(u_radius * 0.5 + 4.0, 6.0, 24.0));
  float tapsF = float(taps);
  vec2 rad = uTexel * u_radius;
  float seg = 6.2831853 / max(u_sides, 3.0);
  float cosHalf = cos(3.14159265 / max(u_sides, 3.0));

  vec3 acc = vec3(0.0);
  vec3 hot = vec3(0.0);
  float wsum = 0.0;

  for (int i = 0; i < 24; i++) {
    if (i >= taps) break;
    float fi = float(i);
    float a = fi * 2.39996323 + 0.7;
    float rr = sqrt((fi + 0.5) / tapsF);
    // Blade edge: radius follows the polygon, bent out or in by curvature.
    float m = mod(a, seg) - seg * 0.5;
    float poly = cosHalf / max(cos(m), 1e-3);
    poly *= 1.0 + u_curvature * (1.0 - cos(m) * cos(m)) * 2.2;
    vec3 s = texture2D(tMap, vUv + vec2(cos(a), sin(a)) * rr * poly * rad).rgb;
    float bp = smoothstep(0.55, 0.95, luma(s));
    float w = 1.0 + bp * u_blooming * (1.0 - rr * 0.6);
    acc += s * w;
    hot += s * bp * (1.0 - rr * 0.5);
    wsum += w;
  }

  vec3 col = acc / max(wsum, 1e-3);
  // Blooming piles the gathered highlight energy back in as bokeh.
  col += hot / max(wsum, 1e-3) * 0.6;
  col *= 1.0 + u_brightness * 0.55;
  col = mix(base, col, 0.93);

  gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
`;
