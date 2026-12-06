// Split Field — A split line with one side blurred, one side sharp and scaled.
import { head, lib } from './_lib.js';

export const spec = {
  id: 'splitfield',
  name: 'Split Field',
  group: 'Lens',
  oneliner: 'A split line with one side blurred, one side sharp and scaled.',
  params: {
    angle: { default: 0, min: 0, max: 360, label: 'Angle' },
    distance: { default: 0.5, min: 0, max: 1, label: 'Distance' },
    blur: { default: 10, min: 0, max: 40, label: 'Blur' },
    transition: { default: 0.12, min: 0, max: 0.5, label: 'Transition' },
    scale: { default: 1, min: 0, max: 1, label: 'Scale' },
  },
  styles: [
    { id: 'tilt', name: 'Tilt', params: { angle: 0, blur: 18, transition: 0.26 } },
    { id: 'diagonal', name: 'Diagonal', params: { angle: 45, blur: 24, distance: 0.56 } },
    { id: 'portrait', name: 'Portrait', params: { angle: 90, blur: 30, transition: 0.36, scale: 0.8 } },
  ],
};

export const frag = head + lib + /* glsl */ `
void main() {
  vec3 c = texture2D(tMap, vUv).rgb;

  float aspect = uTexel.y / max(uTexel.x, 1e-6);
  vec2 A = vec2(aspect, 1.0);
  float a = radians(u_angle);
  vec2 n = vec2(cos(a), sin(a));
  float sd = dot((vUv - 0.5) * A, n) - (u_distance - 0.5) * 1.1;
  float tr = max(u_transition, 0.002) * 0.5;
  float m = smoothstep(-tr, tr, sd);   // 1 = sharp side

  // Blurred half: a wide symmetric disc gather.
  vec2 rad = uTexel * u_blur;
  vec3 acc = c;
  float wsum = 1.0;
  for (int i = 0; i < 12; i++) {
    float fi = float(i);
    float ang = fi * 2.39996323;
    float rr = sqrt((fi + 0.6) / 12.0);
    acc += texture2D(tMap, vUv + vec2(cos(ang), sin(ang)) * rr * rad).rgb;
    wsum += 1.0;
  }
  vec3 blurred = acc / wsum;

  // Sharp half: a small scale shift so the split reads as two planes.
  vec3 sharp = texture2D(tMap, 0.5 + (vUv - 0.5) * (1.0 + u_scale * 0.12)).rgb;

  vec3 col = mix(blurred, sharp, m);
  gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
`;
