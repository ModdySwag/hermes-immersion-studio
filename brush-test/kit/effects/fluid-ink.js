import * as THREE from 'three';
import { Fluid } from '../core/fluid.js';
import { quadVert } from '../shaders.js';
import { readTokens, clampToTokens, prefersStain } from '../core/tokens.js';

/**
 * fluid-ink — the fluid field rendered as a layer over the scene.
 *
 * Two compositing modes, because ink and glow are different physics:
 *
 *   stain (default)  the dye is an ink DENSITY: the layer outputs
 *                    mix(white, hue, density) with MultiplyBlending, so it
 *                    stains pale plaster darker instead of adding light.
 *                    Additive ink over a light wall can only clip to white —
 *                    that is what the first build did.
 *   glow             additive `dye * opacity`, for dark scenes where the ink
 *                    should emit.
 *
 * The dye RT stays a plain RGB colour field, so any other material can sample
 * `layer.texture` directly (see the relief fragment's tFlow hook). Density and
 * hue are derived at composite time, never baked in.
 *
 * Motion: pointer splats plus a slow lissajous wanderer, so the surface lives
 * without a pointer — that is the whole point of this module. Both stop under
 * `prefers-reduced-motion`: the seed field stays as a static tint, matching the
 * registry's degrade note.
 */
export function createFluid(engine, flowmap, {
  color = null,
  radius = 0.07,
  strength = 1,
  opacity = 0.85,
  mode = null,
  idle = true,
} = {}) {
  // Palette comes from the page (kit/src/core/tokens.js), never from a literal
  // baked into the module. An explicit colour is pulled into the token
  // neighbourhood so an arriving effect cannot land off-palette.
  const tokens = readTokens();
  color = color ? clampToTokens(color, tokens.ink) : tokens.ink.slice();
  if (!mode) mode = prefersStain(tokens) ? 'stain' : 'glow';

  const fluid = new Fluid(engine.renderer, { sim: 128, dye: 256 });

  const peak = Math.max(color[0], color[1], color[2], 0.001);
  const stain = mode !== 'glow';
  const reduced = !!engine.reduceMotion;

  const material = new THREE.ShaderMaterial({
    vertexShader: quadVert,
    fragmentShader: /* glsl */ `
      precision highp float;
      uniform sampler2D tDye;
      uniform float uOpacity;
      uniform float uInkPeak;
      uniform float uStain;
      varying vec2 vUv;
      void main() {
        vec3 c = texture2D(tDye, vUv).rgb;
        float d = max(c.r, max(c.g, c.b));
        if (uStain > 0.5) {
          vec3 tint = c / max(d, 1e-4);
          // 1.0 = one full-strength splat of this ink, so opacity reads as
          // "how much ink", not "how bright".
          float a = clamp(d / uInkPeak * uOpacity, 0.0, 1.0);
          gl_FragColor = vec4(mix(vec3(1.0), tint, a), 1.0);
        } else {
          gl_FragColor = vec4(c * uOpacity, 1.0);
        }
      }`,
    uniforms: {
      tDye: { value: null },
      uOpacity: { value: opacity },
      uInkPeak: { value: peak },
      uStain: { value: stain ? 1 : 0 },
    },
    transparent: true,
    depthTest: false,
    depthWrite: false,
    blending: stain ? THREE.MultiplyBlending : THREE.AdditiveBlending,
    // three r180 REFUSES MultiplyBlending when premultipliedAlpha is false: it
    // console.errors and sets no blend state at all, so the quad draws opaque
    // white over the whole frame. The premultiplied path uses
    // (DST_COLOR, ONE_MINUS_SRC_ALPHA), which with alpha = 1 is a plain
    // dst * src multiply.
    premultipliedAlpha: stain,
  });

  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
  quad.frustumCulled = false;
  quad.renderOrder = 10;
  engine.overlay.add(quad);

  const shade = (k) => [color[0] * k, color[1] * k, color[2] * k];

  // seed so the first frame has something in it (and the reduced-motion tint)
  fluid.splat(0.5, 0.5, 0, 0, shade(1), radius * 1.6);
  material.uniforms.tDye.value = fluid.texture;

  const last = new THREE.Vector2(0.5, 0.5);
  let idleT = 0;
  let ix = 0.5;
  let iy = 0.5;

  const layer = {
    name: 'fluid-ink',
    label: 'Fluid ink',
    enabled: true,
    object: quad,
    fluid,
    mode,
    get texture() {
      return fluid.texture;
    },
    update(dt, time) {
      if (!reduced) {
        // pointer — splat along the motion, not at the position
        const m = flowmap.mouse;
        const dx = m.x - last.x;
        const dy = m.y - last.y;
        last.copy(m);
        if (Math.abs(dx) + Math.abs(dy) > 0.0008) {
          fluid.splat(m.x, m.y, dx * 26 * strength, dy * 26 * strength, color, radius);
        }

        // idle — slow wandering source keeps the ink alive with no pointer.
        // Two incommensurate frequencies so it never visibly loops.
        if (idle) {
          idleT += dt;
          const nx = 0.5 + 0.30 * Math.sin(idleT * 0.31) * Math.cos(idleT * 0.11);
          const ny = 0.5 + 0.26 * Math.sin(idleT * 0.23 + 1.7);
          const vx = (nx - ix) * 8 * strength;
          const vy = (ny - iy) * 8 * strength;
          fluid.splat(nx, ny, vx, vy, shade(0.10), radius * 1.8);
          ix = nx;
          iy = ny;
        }

        fluid.update(dt);
      }
      material.uniforms.tDye.value = fluid.texture;
      material.uniforms.uOpacity.value = opacity;
    },
    setSize(w, h) {
      // dye is screen-space; keep the splat lobe round
      fluid.setAspect(w / h);
      flowmap.aspect = w / h;
    },
    setEnabled(v) {
      this.enabled = v;
      quad.visible = v;
    },
    destroy() {
      engine.overlay.remove(quad);
      quad.geometry.dispose();
      material.dispose();
      fluid.dispose();
    },
    setColor(c) {
      color = clampToTokens(c, readTokens().ink);
      material.uniforms.uInkPeak.value = Math.max(color[0], color[1], color[2], 0.001);
    },
    setRadius(r) {
      radius = r;
    },
    setOpacity(o) {
      opacity = o;
      material.uniforms.uOpacity.value = o;
    },
    setStrength(s) {
      strength = s;
    },
  };

  return layer;
}
