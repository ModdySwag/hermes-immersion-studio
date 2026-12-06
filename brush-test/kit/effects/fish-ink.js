import * as THREE from 'three';
import { Fluid } from '../core/fluid.js';
import { quadVert } from '../shaders.js';
import { readTokens, clampToTokens } from '../core/tokens.js';

/**
 * fish-ink — fish that paint.
 *
 * This layer is a multi-instance fluid paint: pointer
 * strokes feed a dye field, the dye is composed as the painting, and fish swim
 * over it. This module keeps that core and drops the parts that depend on
 * third-party art (fish.glb, matcap textures): the fish are drawn analytically in
 * the composite, so the module ships with one painting texture and nothing
 * else.
 *
 * What is faithful:
 *   - the ink is a fluid dye field (velocity + dye ping-pong, 128²/256²),
 *     advected and dissipated by the shared `Fluid` core;
 *   - fish deposit ink as they swim (the trail is the painting), the pointer
 *     paints too, and a click fires a shockwave plus a palette colour change;
 *   - reduced motion freezes the school and keeps a static seeded painting —
 *     the registry's degrade path, not an afterthought.
 *
 * What is simplified, and says so in the meta: no 3-joint bending chain and no
 * GLB. Steering is a two-mode wander/flee with a smooth heading; the body is an
 * SDF ellipse + tail drawn per fragment. The study's chain math is the
 * upgrade path for a real fish mesh.
 */

const MAX_FISH = 8;

/**
 * One fish, drawn on a 2D canvas and uploaded as an alpha mask.
 * Nose to the right, fan tail to the left, pectoral fin under the belly and an
 * eye punched through so the painting shows in it. White = body; the tail is
 * filled at lower alpha so it reads as a brush running dry.
 */
function makeFishSprite() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');

  ctx.beginPath();
  ctx.moveTo(246, 64);
  ctx.bezierCurveTo(224, 30, 150, 22, 92, 52);
  ctx.bezierCurveTo(72, 62, 72, 66, 92, 76);
  ctx.bezierCurveTo(150, 106, 224, 98, 246, 64);
  ctx.closePath();
  ctx.fillStyle = 'rgba(255,255,255,0.98)';
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(98, 64);
  ctx.lineTo(14, 18);
  ctx.quadraticCurveTo(44, 64, 14, 110);
  ctx.closePath();
  ctx.fillStyle = 'rgba(255,255,255,0.60)';
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(154, 78);
  ctx.quadraticCurveTo(124, 100, 172, 90);
  ctx.closePath();
  ctx.fillStyle = 'rgba(255,255,255,0.48)';
  ctx.fill();

  ctx.globalCompositeOperation = 'destination-out';
  ctx.beginPath();
  ctx.arc(220, 56, 6, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalCompositeOperation = 'source-over';

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.NoColorSpace;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  return tex;
}

const frag = /* glsl */ `
precision highp float;
uniform sampler2D tPainting;
uniform sampler2D tDye;
uniform sampler2D tNoise;
uniform sampler2D tFish;
uniform float uTime;
uniform float uOpacity;
uniform float uAspect;
uniform float uPaintingAspect;
uniform float uShock;
uniform vec2 uShockPoint;
uniform vec3 uInk;
uniform vec4 uFish[${MAX_FISH}];
uniform float uFishCount;
uniform float uFishInk;
varying vec2 vUv;

vec2 coverUv(vec2 uv) {
  vec2 s = uPaintingAspect > uAspect
    ? vec2(uAspect / uPaintingAspect, 1.0)
    : vec2(1.0, uPaintingAspect / uAspect);
  return (uv - 0.5) * s + 0.5;
}

// Fish body: a sprite drawn once on a 2D canvas (no GLB, no third-party art).
// Sampling it with a shear for the tail beat reads far better than an SDF:
// the outline carries a nose, a fan tail, a pectoral fin and an eye hole.
float fishMask(vec2 p, float phase) {
  p.x *= uAspect;
  vec2 fuv = vec2(p.x / 0.200, p.y / 0.100) + 0.5;
  fuv.x += sin(phase) * 0.055 * (0.5 - fuv.y);
  if (fuv.x < 0.01 || fuv.x > 0.99 || fuv.y < 0.01 || fuv.y > 0.99) return 0.0;
  return texture2D(tFish, fuv).a;
}

void main() {
  vec2 uv = vUv;
  float shock = uShock;
  if (shock > 0.001) {
    vec2 dir = uv - uShockPoint;
    float r = length(dir * vec2(uAspect, 1.0));
    float ring = smoothstep(0.02, 0.0, abs(r - shock * 0.55)) * (1.0 - shock);
    uv += normalize(dir + 1e-5) * ring * 0.035;
  }

  // the painting, cover-fitted, with a slow grain breath
  vec3 painting = texture2D(tPainting, coverUv(uv)).rgb;
  float grain = texture2D(tNoise, vUv * vec2(uAspect, 1.0) * 1.7 + uTime * 0.004).r;
  painting *= 0.92 + grain * 0.08;   // grain may only darken: >1 would clip white

  // ink: dye density stains the painting toward the palette ink
  vec4 dye = texture2D(tDye, uv);
  float peak = max(dye.r, max(dye.g, dye.b));
  float d = clamp(peak * uOpacity, 0.0, 1.0);
  vec3 tint = dye.rgb / max(peak, 1e-4);
  vec3 col = mix(painting, painting * mix(vec3(1.0), tint, 0.85) * 0.55, d);

  // fish, painted as ink silhouettes over the wet paint
  for (int i = 0; i < ${MAX_FISH}; i++) {
    if (float(i) >= uFishCount) break;
    vec4 f = uFish[i];
    vec2 p = uv - f.xy;
    float s = sin(f.z), c = cos(f.z);
    p = mat2(c, -s, s, c) * p;
    float m = fishMask(p, f.w);
    // solid ink body, the tail darker like a brush running dry — never the
    // full palette colour: these are brush strokes, not stickers
    vec3 fishCol = uInk * 0.34;
    col = mix(col, fishCol, m * uFishInk);
  }

  gl_FragColor = vec4(col, 1.0);
}`;

export function createFishInk(engine, flowmap, {
  painting = null,
  noise = null,
  ink = null,
  fish = 4,
  strength = 1,
  radius = 0.05,
  opacity = 0.9,
  speed = 1,
} = {}) {
  if (!painting) throw new Error('fish-ink needs a painting texture');
  painting.colorSpace = THREE.NoColorSpace;
  painting.wrapS = painting.wrapT = THREE.ClampToEdgeWrapping;
  painting.anisotropy = 4;

  const tokens = readTokens();
  ink = ink ? clampToTokens(ink, tokens.ink) : tokens.ink.slice();

  const fluid = new Fluid(engine.renderer, { sim: 128, dye: 256 });
  const reduced = !!engine.reduceMotion;

  const material = new THREE.ShaderMaterial({
    vertexShader: quadVert,
    fragmentShader: frag,
    uniforms: {
      tPainting: { value: painting },
      tFish: { value: makeFishSprite() },
      tDye: { value: null },
      tNoise: { value: noise },
      uTime: { value: 0 },
      uOpacity: { value: opacity },
      uAspect: { value: 1 },
      uPaintingAspect: { value: (painting.image && painting.image.width / painting.image.height) || 1.5 },
      uShock: { value: 0 },
      uShockPoint: { value: new THREE.Vector2(0.5, 0.5) },
      uInk: { value: new THREE.Vector3(ink[0], ink[1], ink[2]) },
      uFish: { value: Array.from({ length: MAX_FISH }, () => new THREE.Vector4(0, 0, 0, 0)) },
      uFishCount: { value: Math.min(fish, MAX_FISH) },
      uFishInk: { value: 0.85 },
    },
    transparent: false,
    depthTest: false,
    depthWrite: false,
  });

  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
  quad.frustumCulled = false;
  quad.renderOrder = 9;
  engine.overlay.add(quad);

  // seed: a few brush loads so the first frame already reads as painted, and
  // the reduced-motion state is a painting rather than a bare photo
  const seed = (x, y, r) => fluid.splat(x, y, 0, 0, [ink[0] * 0.5, ink[1] * 0.5, ink[2] * 0.5], r);
  seed(0.32, 0.42, radius * 1.4);
  seed(0.58, 0.55, radius * 1.2);
  seed(0.72, 0.35, radius * 1.1);
  material.uniforms.tDye.value = fluid.texture;

  // --- school -------------------------------------------------------------
  const rnd = (a, b) => a + Math.random() * (b - a);
  const school = Array.from({ length: Math.min(fish, MAX_FISH) }, (_, i) => ({
    x: 0.3 + (i / Math.max(1, fish)) * 0.4,
    y: 0.35 + ((i * 37) % 11) / 22,
    angle: rnd(0, Math.PI * 2),
    vx: 0,
    vy: 0,
    tx: rnd(0.2, 0.8),
    ty: rnd(0.25, 0.75),
    phase: rnd(0, Math.PI * 2),
    wait: rnd(0.2, 1.2),
  }));

  const pointer = new THREE.Vector2(0.5, 0.5);
  let shock = 0;
  let shockPoint = new THREE.Vector2(0.5, 0.5);
  let shockT = -1;
  const palette = [0, 1, 2, 3].map((k) => {
    const mixv = (a) => Math.min(1, Math.max(0, a + k * 0.18 - 0.2));
    return [mixv(ink[0]), mixv(ink[1]), mixv(ink[2])];
  });
  let colour = 0;
  let elapsed = 0;
  let deposit = 0;

  const onDown = (e) => {
    if (reduced) return;
    const r = engine.renderer.domElement.getBoundingClientRect();
    shockPoint.set((e.clientX - r.left) / r.width, 1 - (e.clientY - r.top) / r.height);
    shock = 0;
    shockT = 0;
    colour = (colour + 1) % palette.length;
    const p = palette[colour];
    material.uniforms.uInk.value.set(p[0], p[1], p[2]);
    fluid.splat(shockPoint.x, shockPoint.y, 0, 0, [p[0] * 1.4, p[1] * 1.4, p[2] * 1.4], radius * 2.2);
  };
  engine.renderer.domElement.addEventListener('pointerdown', onDown);

  const layer = {
    name: 'fish-ink',
    label: 'Fish ink',
    enabled: true,
    object: quad,
    setEnabled(on) { this.enabled = !!on; quad.visible = !!on; },
    // Live parameters. The destructured options are mutable bindings and the
    // update loop reads them every frame; opacity also owns a uniform.
    setStrength(v) { strength = v; },
    setRadius(v) { radius = v; },
    setOpacity(v) { opacity = v; material.uniforms.uOpacity.value = v; },
    setSpeed(v) { speed = v; },
    fluid,
    painting,
    get texture() {
      return fluid.texture;
    },
    update(dt, time) {
      elapsed += dt;
      const u = material.uniforms;
      u.uTime.value = time;
      u.uAspect.value = engine.camera.aspect;

      pointer.set(flowmap.mouse.x, flowmap.mouse.y);

      if (!reduced) {
        // fish steering: seek a wander target, flee the pointer when close
        for (let i = 0; i < school.length; i++) {
          const f = school[i];
          f.wait -= dt;
          const dx = f.tx - f.x;
          const dy = f.ty - f.y;
          const dist = Math.hypot(dx, dy);
          if (dist < 0.06 || f.wait <= 0) {
            f.tx = rnd(0.15, 0.85);
            f.ty = rnd(0.2, 0.8);
            f.wait = rnd(0.8, 2.4);
          }
          const fdx = f.x - pointer.x;
          const fdy = f.y - pointer.y;
          const flee = Math.hypot(fdx, fdy);
          let ax = dist > 1e-4 ? (dx / dist) * 6 : 0;
          let ay = dist > 1e-4 ? (dy / dist) * 6 : 0;
          if (flee < 0.16) {
            ax += (fdx / Math.max(flee, 1e-4)) * 40 * (1 - flee / 0.16);
            ay += (fdy / Math.max(flee, 1e-4)) * 40 * (1 - flee / 0.16);
          }
          // gentle separation so the school does not collapse into one blob
          for (let j = 0; j < school.length; j++) {
            if (i === j) continue;
            const sx = f.x - school[j].x;
            const sy = f.y - school[j].y;
            const sd = Math.hypot(sx, sy);
            if (sd < 0.12 && sd > 1e-4) {
              ax += (sx / sd) * 8 * (1 - sd / 0.12);
              ay += (sy / sd) * 8 * (1 - sd / 0.12);
            }
          }
          f.vx += ax * dt * 0.9 * speed;
          f.vy += ay * dt * 0.9 * speed;
          const vmax = 0.16 * speed;
          const vm = Math.hypot(f.vx, f.vy);
          if (vm > vmax) {
            f.vx = (f.vx / vm) * vmax;
            f.vy = (f.vy / vm) * vmax;
          }
          f.x += f.vx * dt;
          f.y += f.vy * dt;
          if (f.x < 0.06 || f.x > 0.94) { f.vx *= -1; f.x = Math.min(0.94, Math.max(0.06, f.x)); }
          if (f.y < 0.08 || f.y > 0.92) { f.vy *= -1; f.y = Math.min(0.92, Math.max(0.08, f.y)); }
          f.angle = Math.atan2(f.vy, f.vx);
          f.phase += dt * (6 + vm * 40);
          u.uFish.value[i].set(f.x, f.y, f.angle, f.phase);

          // ink: each fish deposits along its own path, rate-limited so the
          // field does not saturate in a second
          deposit += dt * (3.0 * strength);
          if (deposit >= 1) {
            deposit -= 1;
            const amount = 0.22 * strength;
            fluid.splat(f.x, f.y, f.vx * 0.06, f.vy * 0.06, [ink[0] * amount, ink[1] * amount, ink[2] * amount], radius);
          }
        }

        // pointer paints too — same contract as fluid-ink, slower on purpose
        const dx = pointer.x - layer._lastX;
        const dy = pointer.y - layer._lastY;
        const move = Math.hypot(dx, dy);
        if (move > 0.002) {
          fluid.splat(pointer.x, pointer.y, dx * 0.35, dy * 0.35, [ink[0] * 0.16, ink[1] * 0.16, ink[2] * 0.16], radius * 1.3);
        }
        layer._lastX = pointer.x;
        layer._lastY = pointer.y;

        if (shockT >= 0) {
          shockT += dt;
          shock = Math.min(1, shockT / 1.2);
          u.uShock.value = shock;
          u.uShockPoint.value.copy(shockPoint);
          if (shockT > 1.2) { shock = 0; shockT = -1; u.uShock.value = 0; }
        }
      }

      fluid.update(dt);
      u.tDye.value = fluid.texture;
    },
    _lastX: 0.5,
    _lastY: 0.5,
    dispose() {
      engine.renderer.domElement.removeEventListener('pointerdown', onDown);
      engine.overlay.remove(quad);
      quad.geometry.dispose();
      material.dispose();
      material.uniforms.tFish.value?.dispose?.();
      fluid.dispose();
    },
    destroy() {
      this.dispose();
    },
  };

  return layer;
}
