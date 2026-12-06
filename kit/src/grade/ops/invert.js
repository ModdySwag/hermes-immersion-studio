// Invert — Straight channel invert, mixed by amount.
import { head, lib } from './_lib.js';

export const spec = {
  id: 'invert',
  name: 'Invert',
  group: 'Essentials',
  oneliner: 'Straight channel invert, mixed by amount.',
  params: {
    amount: { default: 1, min: 0, max: 1, label: 'Amount' },
  },
  styles: [
    { id: 'full', name: 'Full', params: { amount: 1 } },
    { id: 'half', name: 'Half', params: { amount: 0.5 } },
    { id: 'silver', name: 'Silver', params: { amount: 0.72 } },
  ],
};

export const frag = head + lib + /* glsl */ `
void main() {
  vec3 c = texture2D(tMap, vUv).rgb;
  c = mix(c, 1.0 - c, u_amount);
  gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
}
`;
