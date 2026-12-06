// HDR Look — Local-contrast stack with compression, glow and grain.
import { head, lib } from './_lib.js';

export const spec = {
  id: 'hdr',
  name: 'HDR Look',
  group: 'Light',
  oneliner: 'Local-contrast stack with compression, glow and grain.',
  params: {
    clarity: { default: 0.3, min: 0, max: 1, label: 'Clarity' },
    compression: { default: 0.3, min: 0, max: 1, label: 'Compression' },
    detail: { default: 0.2, min: 0, max: 1, label: 'Detail' },
    glow: { default: 0.15, min: 0, max: 0.5, label: 'Glow' },
    grunge: { default: 0.1, min: 0, max: 0.5, label: 'Grunge' },
    shadows: { default: 0, min: -0.5, max: 0.5, label: 'Shadows' },
    highlights: { default: 0, min: -0.5, max: 0.5, label: 'Highlights' },
    vibrance: { default: 0, min: -0.5, max: 0.5, label: 'Vibrance' },
  },
  styles: [
    { id: 'landscape', name: 'Landscape', params: { clarity: 0.5, compression: 0.42, detail: 0.3 } },
    { id: 'grit', name: 'Grit', params: { grunge: 0.4, detail: 0.5, clarity: 0.62, shadows: -0.12 } },
    { id: 'glow', name: 'Glow', params: { glow: 0.42, highlights: -0.22, shadows: 0.16, clarity: 0.18 } },
  ],
};

export const frag = head + lib + /* glsl */ `
void main() {
  vec3 c = texture2D(tMap, vUv).rgb;
  float l = luma(c);

  // Three-radius local contrast stack, finest first.
  float b1 = lumaBlur(tMap, vUv, uTexel * 2.5);
  float b2 = lumaBlur(tMap, vUv, uTexel * 10.0);
  float b3 = lumaBlur(tMap, vUv, uTexel * 26.0);
  c += (l - b1) * u_detail * 1.2;
  c += (b1 - b2) * u_clarity * 1.05;
  c += (b2 - b3) * u_glow * 0.9;

  // Compression squeezes the range: highlights down, shadows up.
  c += u_compression * (0.10 * (1.0 - smoothstep(0.0, 0.62, l)) - 0.12 * smoothstep(0.35, 1.0, l));
  c += u_shadows * 0.3 * (1.0 - smoothstep(0.0, 0.5, l));
  c += u_highlights * 0.3 * smoothstep(0.5, 1.0, l);

  // Glow gathers the mid blur's highlights back in.
  c += vec3(smoothstep(0.55, 1.0, b2)) * u_glow * 0.4;

  // Grunge sits in the darker half, where HDR tone maps pool it.
  float n = hash12(floor(vUv / max(uTexel, vec2(1e-5))));
  c += (n - 0.5) * u_grunge * 0.34 * (1.0 - smoothstep(0.55, 1.0, l));

  c = scaleSat(c, 1.0 + u_vibrance * (1.0 - sat(c)));

  gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
}
`;
