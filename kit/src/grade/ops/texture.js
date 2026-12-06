// Textures — Procedural concrete, paper, canvas, grunge and wall surfaces.
import { head, lib } from './_lib.js';

export const spec = {
  id: 'texture',
  name: 'Textures',
  group: 'Creative',
  oneliner: 'Procedural concrete, paper, canvas, grunge and wall surfaces.',
  params: {
    mode: {
      default: 0, min: 0, max: 4, label: 'Surface', type: 'enum',
      options: [
        { v: 0, label: 'Concrete' }, { v: 1, label: 'Paper' }, { v: 2, label: 'Canvas' },
        { v: 3, label: 'Grunge' }, { v: 4, label: 'Wall' },
      ],
    },
    opacity: { default: 0.5, min: 0, max: 1, label: 'Opacity' },
    scale: { default: 1, min: 0, max: 2, label: 'Scale' },
    brightness: { default: 0, min: -0.5, max: 0.5, label: 'Brightness' },
    hue: { default: 0, min: 0, max: 1, label: 'Hue' },
    invert: { default: 0, min: 0, max: 1, label: 'Invert' },
  },
  styles: [
    { id: 'concrete', name: 'Concrete', params: { mode: 0, opacity: 0.62, scale: 1.2 } },
    { id: 'canvas', name: 'Canvas', params: { mode: 2, opacity: 0.5, scale: 1.5 } },
    { id: 'grunge', name: 'Grunge', params: { mode: 3, opacity: 0.72, brightness: -0.08 } },
  ],
};

export const frag = head + lib + /* glsl */ `
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = hash12(i);
  float b = hash12(i + vec2(1.0, 0.0));
  float c2 = hash12(i + vec2(0.0, 1.0));
  float d = hash12(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c2, d, f.x), f.y);
}

float fbm2(vec2 p) {
  return vnoise(p) * 0.6 + vnoise(p * 2.13) * 0.28 + vnoise(p * 4.31) * 0.12;
}

void main() {
  vec3 c = texture2D(tMap, vUv).rgb;
  vec2 p = vUv * u_scale;
  vec2 px = vUv / max(uTexel, vec2(1e-5));
  float t = 0.5;

  if (u_mode < 0.5) {
    // Concrete: trowel blotches under a hard speckle.
    float blot = fbm2(p * 3.2 + 11.0);
    t = 0.44 + blot * 0.34 + (hash12(floor(px * 1.1)) - 0.5) * 0.22;
    t += vnoise(p * 26.0) * 0.08;
  } else if (u_mode < 1.5) {
    // Paper: laid fibres in both directions over a mottled pulp.
    float fib = vnoise(vec2(p.x * 4.0, p.y * 210.0)) * 0.5 + vnoise(vec2(p.x * 190.0, p.y * 4.0)) * 0.3;
    t = 0.62 + fib * 0.22 + (fbm2(p * 5.0 + 3.0) - 0.5) * 0.3;
  } else if (u_mode < 2.5) {
    // Canvas: warp and weft beats with slub unevenness.
    float weave = sin(p.x * 420.0) * sin(p.y * 420.0);
    t = 0.5 + weave * 0.17 + (vnoise(p * 60.0) - 0.5) * 0.3 + (vnoise(p * 7.0) - 0.5) * 0.2;
  } else if (u_mode < 3.5) {
    // Grunge: stains, then thin scratches and film of dirt.
    t = smoothstep(0.28, 0.78, fbm2(p * 2.4 + 7.0));
    float scratch = smoothstep(0.965, 1.0, vnoise(vec2(p.x * 9.0, p.y * 900.0)));
    t = mix(t, 0.16, scratch * 0.8);
    t += (hash12(floor(px)) - 0.5) * 0.12;
  } else {
    // Wall: brick courses in running bond under plaster grain.
    vec2 b = p * vec2(9.0, 22.0);
    b.x += step(1.0, mod(floor(b.y), 2.0)) * 0.5;
    vec2 f = fract(b);
    float mortar = 1.0 - step(0.06, min(min(f.x, 1.0 - f.x), min(f.y, 1.0 - f.y)));
    t = mix(0.42 + hash12(floor(b)) * 0.3 + fbm2(p * 40.0) * 0.4, 0.78, mortar);
  }

  t = clamp(t, 0.0, 1.0);
  t = mix(t, 1.0 - t, u_invert);

  // Tinted surface, laid on as a multiply around mid grey.
  vec3 tint = hsv2rgb(vec3(u_hue, 0.22, 1.0));
  vec3 lay = mix(vec3(0.55), vec3(1.45), t) * tint;
  c *= mix(vec3(1.0), lay, clamp(u_opacity, 0.0, 1.0) * 0.9);
  c += (t - 0.5) * u_opacity * 0.06;
  c += u_brightness * 0.25 * u_opacity;

  gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
}
`;
