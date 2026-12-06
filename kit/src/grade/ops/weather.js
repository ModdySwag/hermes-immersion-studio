// Weather — Fog bank, angled rain streaks and drifting snow.
import { head, lib } from './_lib.js';

export const spec = {
  id: 'weather',
  name: 'Weather',
  group: 'Landscape',
  oneliner: 'Fog bank, angled rain streaks and drifting snow.',
  params: {
    fog: { default: 0.3, min: 0, max: 1, label: 'Fog' },
    fogDistance: { default: 0, min: -1, max: 1, label: 'Fog distance' },
    rain: { default: 0, min: 0, max: 1, label: 'Rain' },
    snow: { default: 0, min: 0, max: 1, label: 'Snow' },
    angle: { default: 12, min: -45, max: 45, label: 'Angle' },
    warmth: { default: 0, min: -0.5, max: 0.5, label: 'Warmth' },
  },
  styles: [
    { id: 'mist', name: 'Mist', params: { fog: 0.62, fogDistance: 0.32 } },
    { id: 'storm', name: 'Storm', params: { rain: 0.72, angle: 26, fog: 0.4, warmth: -0.12 } },
    { id: 'snowfall', name: 'Snowfall', params: { snow: 0.62, angle: 8, fog: 0.26, warmth: 0.22 } },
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

void main() {
  vec3 c = texture2D(tMap, vUv).rgb;

  // Fog: depth-ish band broken up by two drifting noise octaves.
  float n = vnoise(vUv * vec2(3.2, 2.4) + vec2(uTime * 0.02, 0.0)) * 0.65
          + vnoise(vUv * vec2(9.0, 7.0) - uTime * 0.03) * 0.35;
  float band = 1.0 - smoothstep(0.0, 0.9, abs(vUv.y - 0.5 - u_fogDistance * 0.32));
  float fog = u_fog * clamp(band * (0.5 + n * 0.8) + n * 0.18, 0.0, 1.0);
  vec3 fogCol = mix(vec3(0.60, 0.66, 0.74), vec3(0.86, 0.78, 0.64), clamp(u_warmth + 0.5, 0.0, 1.0));
  c = mix(c, fogCol, clamp(fog, 0.0, 0.85));

  // Both falls live in a rotated space so the angle tilts the whole field.
  float a = radians(u_angle);
  vec2 rp = mat2(cos(a), -sin(a), sin(a), cos(a)) * (vUv - 0.5);

  if (u_rain > 0.001) {
    vec2 ruv = rp + vec2(0.0, uTime * 0.85);
    float colStep = ruv.x * 220.0;
    float h = hash12(vec2(floor(colStep), 5.0));
    float line = 1.0 - smoothstep(0.0, 0.3, abs(fract(colStep) - 0.5) * 2.0);
    float seg = abs(fract(ruv.y * 6.5 + h * 13.0) - 0.5) * 2.0;
    float drop = (1.0 - smoothstep(0.4, 1.0, seg)) * step(0.4, h);
    float rain = line * drop * u_rain;
    c += vec3(rain) * 0.5;
    c *= 1.0 - rain * 0.06;
  }

  if (u_snow > 0.001) {
    vec2 suv = rp * vec2(1.0, 0.72) + vec2(uTime * 0.05, uTime * 0.1);
    vec2 cell = floor(suv * 44.0);
    vec2 f = fract(suv * 44.0) - 0.5;
    float h = hash12(cell);
    vec2 off = vec2(hash12(cell + 3.0), hash12(cell + 7.0)) - 0.5;
    float dd = length(f - off * 0.7);
    float flake = (1.0 - smoothstep(0.03, 0.12, dd)) * step(0.55, h);
    c = mix(c, vec3(0.97, 0.98, 1.0), flake * u_snow * 0.85);
  }

  gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
}
`;
