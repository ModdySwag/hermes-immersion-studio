// Sun Flare — Anamorphic streak, ghost ring and bloom core around a light point.
import { head, lib } from './_lib.js';

export const spec = {
  id: 'sunflare',
  name: 'Sun Flare',
  group: 'Light',
  oneliner: 'Anamorphic streak, ghost ring and bloom core around a light point.',
  params: {
    x: { default: 0.5, min: 0, max: 1, label: 'X' },
    y: { default: 0.4, min: 0, max: 1, label: 'Y' },
    size: { default: 0.35, min: 0, max: 1, label: 'Size' },
    intensity: { default: 0.5, min: 0, max: 1, label: 'Intensity' },
    bloom: { default: 0.4, min: 0, max: 1, label: 'Bloom' },
    ghosts: { default: 0.4, min: 0, max: 1, label: 'Ghosts' },
    streaks: { default: 0.5, min: 0, max: 1, label: 'Streaks' },
    warmth: { default: 0.4, min: 0, max: 1, label: 'Warmth' },
  },
  styles: [
    { id: 'anamorphic', name: 'Anamorphic', params: { streaks: 1, bloom: 0.18, ghosts: 0.08, warmth: 0.2 } },
    { id: 'veil', name: 'Bokeh Veil', params: { ghosts: 0.9, bloom: 0.82, size: 0.62, intensity: 0.38, streaks: 0.2 } },
    { id: 'prime', name: 'Prime', params: { size: 0.18, intensity: 0.36, bloom: 0.3, streaks: 0.18, ghosts: 0.25 } },
  ],
};

export const frag = head + lib + /* glsl */ `
void main() {
  vec3 c = texture2D(tMap, vUv).rgb;

  float aspect = uTexel.y / max(uTexel.x, 1e-6);
  vec2 A = vec2(aspect, 1.0);
  vec2 pt = vec2(u_x, u_y) * A;
  vec2 q = vUv * A;
  vec2 p = q - pt;
  float d = length(p);

  vec3 warm = mix(vec3(0.84, 0.93, 1.0), vec3(1.0, 0.79, 0.47), u_warmth);
  float rad = 0.014 + u_size * 0.1;

  // Core: a hot disc with a soft rim.
  float disc = 1.0 - smoothstep(rad * 0.45, rad, d);
  disc = pow(disc, 1.8);
  // Bloom: a wide halo that also veils the frame.
  float halo = exp(-d / max(rad * (1.5 + 7.0 * u_bloom), 1e-4));
  // Anamorphic streak: a thin bar through the point, long on x.
  float bar = exp(-abs(p.y) / max(uTexel.y * (1.0 + 6.0 * (1.0 - u_streaks)), 1e-5));
  bar *= exp(-abs(p.x) * (2.5 + 9.0 * u_streaks));

  // Ghost ring: discs stepping along the point-to-centre axis, tinted per index.
  vec2 axis = vec2(0.5) * A - pt;
  float al = max(length(axis), 1e-4);
  vec2 axisN = axis / al;
  vec3 ghost = vec3(0.0);
  for (int i = 0; i < 6; i++) {
    float fi = float(i) + 1.0;
    vec2 gp = pt + axisN * al * (0.85 + fi * 0.44);
    float gr = (0.012 + 0.028 * hash12(vec2(fi, 2.0))) * (0.5 + u_size);
    float dd = length(q - gp);
    vec3 gc = hsv2rgb(vec3(hash12(vec2(fi, 7.0)), 0.3, 1.0));
    ghost += gc * (1.0 - smoothstep(gr * 0.45, gr, dd)) * (1.0 - fi / 8.0);
  }
  ghost *= u_ghosts * 0.45;

  float k = u_intensity;
  c += warm * disc * k * 1.7;
  c += warm * halo * k * 0.55;
  c += warm * bar * u_streaks * k * 0.8;
  c += ghost * k;
  c = mix(c, c + warm * 0.07, u_bloom * k);

  gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
}
`;
