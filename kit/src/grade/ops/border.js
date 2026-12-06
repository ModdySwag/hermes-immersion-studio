// Borders — Hairline, plate, film, rough and rounded frames drawn from the edge inward.
import { head, lib } from './_lib.js';

export const spec = {
  id: 'border',
  name: 'Borders',
  group: 'Creative',
  oneliner: 'Hairline, plate, film, rough and rounded frames drawn from the edge inward.',
  params: {
    mode: {
      default: 0, min: 0, max: 4, label: 'Frame', type: 'enum',
      options: [
        { v: 0, label: 'Hairline' }, { v: 1, label: 'Plate' }, { v: 2, label: 'Film' },
        { v: 3, label: 'Rough' }, { v: 4, label: 'Rounded' },
      ],
    },
    thickness: { default: 0.06, min: 0, max: 0.25, label: 'Thickness' },
    warmth: { default: 0.4, min: 0, max: 1, label: 'Warmth' },
    opacity: { default: 0.9, min: 0, max: 1, label: 'Opacity' },
    fade: { default: 0.1, min: 0, max: 0.5, label: 'Fade' },
  },
  styles: [
    { id: 'film', name: 'Film', params: { mode: 2, thickness: 0.09, opacity: 1, fade: 0.04 } },
    { id: 'plate', name: 'Plate', params: { mode: 1, thickness: 0.12, warmth: 0.72, fade: 0.05 } },
    { id: 'rough', name: 'Rough', params: { mode: 3, thickness: 0.08, fade: 0.3, warmth: 0.55 } },
  ],
};

export const frag = head + lib + /* glsl */ `
void main() {
  vec3 c = texture2D(tMap, vUv).rgb;

  vec2 px = vec2(1.0 / max(uTexel.x, 1e-6), 1.0 / max(uTexel.y, 1e-6));
  float mn = max(min(px.x, px.y), 1.0);
  vec2 ep = min(vUv, 1.0 - vUv) * px;
  float d = min(ep.x, ep.y) / mn;
  float t = max(u_thickness, 0.0002);
  float fade = max(u_fade, 0.001) * 0.35;
  float band = 0.0;
  float lip = 0.0;
  float holes = 0.0;

  if (u_mode < 0.5) {
    band = 1.0 - smoothstep(1.0 / mn, 2.6 / mn, d);
  } else if (u_mode < 1.5) {
    band = 1.0 - smoothstep(t, t + fade, d);
    lip = 1.0 - smoothstep(0.0, 1.4 / mn, abs(d - t));
  } else if (u_mode < 2.5) {
    // Film: a soft band punched by held-out sprocket holes, with a rail at the frame line.
    float inBand = 1.0 - smoothstep(t * 0.92, t * 0.92 + fade, d);
    float sx = fract(vUv.x * px.x / (mn * 0.085));
    float hole = step(0.3, sx) * step(sx, 0.7) * step(d, t * 0.62);
    band = inBand * mix(1.0, 0.45, hole);
    holes = hole * inBand;
    band = max(band, 1.0 - smoothstep(0.0, 1.6 / mn, abs(d - t * 0.96)));
    lip = 0.0;
  } else if (u_mode < 3.5) {
    // Rough: the inner edge wanders per cell.
    float n = hash12(floor(vUv * px / (mn * 0.012)));
    band = 1.0 - smoothstep(t * (0.6 + n * 0.8), t * (0.85 + n * 0.8) + fade, d);
  } else {
    // Rounded: a rounded-rect corner mask, frame width from the border.
    vec2 h = 0.5 * px / mn;
    vec2 q = abs(vUv - 0.5) * px / mn;
    float r = t * 2.0 + 0.02;
    vec2 qq = q - (h - r);
    float sd = length(max(qq, 0.0)) + min(max(qq.x, qq.y), 0.0) - r;
    band = 1.0 - smoothstep(t, t + fade, -sd);
  }
  band = clamp(band, 0.0, 1.0);

  vec3 ink = mix(vec3(0.02, 0.02, 0.025), vec3(0.14, 0.10, 0.06), u_warmth);
  c = mix(c, ink, band * u_opacity);
  // Holes are held out to the paper, so they still read over black content.
  c = mix(c, mix(vec3(0.58, 0.57, 0.55), vec3(0.80, 0.73, 0.60), u_warmth), holes * u_opacity * 0.62);
  c += lip * u_opacity * 0.12;

  gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
}
`;
