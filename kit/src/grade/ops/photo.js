// Photo Filter — Two-colour wash gradient laid on as soft light.
import { head, lib } from './_lib.js';

export const spec = {
  id: 'photo',
  name: 'Photo Filter',
  group: 'Landscape',
  oneliner: 'Two-colour wash gradient laid on as soft light.',
  params: {
    colour1: { default: '#ffb36b', label: 'Colour 1', type: 'colour' },
    colour2: { default: '#6b9bff', label: 'Colour 2', type: 'colour' },
    amount1: { default: 0.4, min: 0, max: 1, label: 'Amount 1' },
    amount2: { default: 0.2, min: 0, max: 1, label: 'Amount 2' },
    gradientType: {
      default: 0, min: 0, max: 4, label: 'Gradient', type: 'enum',
      options: [
        { v: 0, label: 'Linear' }, { v: 1, label: 'Radial' }, { v: 2, label: 'Reflected' },
        { v: 3, label: 'Diamond' }, { v: 4, label: 'Angle' },
      ],
    },
    angle: { default: 0, min: 0, max: 360, label: 'Angle' },
    distance: { default: 0.6, min: 0, max: 1, label: 'Distance' },
  },
  styles: [
    { id: 'warm-wash', name: 'Warm Wash', params: { colour1: '#ffb36b', amount1: 0.55, gradientType: 0 } },
    { id: 'cool-vignette', name: 'Cool Vignette', params: { colour1: '#6b9bff', amount1: 0.5, gradientType: 1, distance: 0.85 } },
    { id: 'duotone', name: 'Duotone', params: { colour1: '#ff7a45', colour2: '#2a6bff', amount1: 0.5, amount2: 0.5, gradientType: 3 } },
  ],
};

export const frag = head + lib + /* glsl */ `
void main() {
  vec3 c = texture2D(tMap, vUv).rgb;

  float aspect = uTexel.y / max(uTexel.x, 1e-6);
  vec2 p = (vUv - 0.5) * vec2(aspect, 1.0);
  float a = radians(u_angle);
  vec2 dir = vec2(cos(a), sin(a));
  vec2 r = mat2(cos(a), -sin(a), sin(a), cos(a)) * p;
  float spread = 0.55 + u_distance * 1.5;

  float g;
  if (u_gradientType < 0.5) {
    g = 0.5 + dot(p, dir) * spread * 1.7;
  } else if (u_gradientType < 1.5) {
    g = length(p) / max(u_distance * 0.6, 1e-3) * 0.5;
  } else if (u_gradientType < 2.5) {
    g = 1.0 - abs(dot(p, dir)) * spread * 3.4;
  } else if (u_gradientType < 3.5) {
    g = (abs(r.x) + abs(r.y)) / max(u_distance * 0.8, 1e-3) * 0.6;
  } else {
    g = fract(atan(r.y, r.x) / 6.2831853 + 0.5 + u_distance * 0.5);
  }
  g = clamp(g, 0.0, 1.0);

  float k = smoothstep(0.0, 1.0, g);
  vec3 wash = mix(u_colour1, u_colour2, k);
  float amt = mix(u_amount1, u_amount2, k);
  c = mix(c, softLight(c, wash), amt);

  gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
}
`;
