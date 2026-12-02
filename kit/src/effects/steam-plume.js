import * as THREE from 'three';
import { readTokens } from '../core/tokens.js';

/**
 * steam-plume — a rising curl-noise plume from a screen-space emitter box.
 *
 * Ported from the Shinya Ramen reference's steam pass (research archive
 * shaders/shader_04.glsl): 4-octave fbm, a domain-warped rise, a widening
 * tapered envelope with no rectangular edge, a convective heat shimmer at the
 * base, and a pointer wake that spins twin counter-rotating eddies.
 *
 * The emitter is authored with x/y (base centre) + width/height in screen
 * fractions. `pointer()` drives the wake; without a pointer the plume is just
 * the wind + sway field.
 *
 * Reduced motion freezes the rise at t=0.75 (a still plume, not a dead one).
 * Colours are the page accent mixed into the reference's warm core/edge, so a
 * re-palette moves the steam with the theme.
 */
export function createSteamPlume(engine, {
  x = 0.5,
  y = 0.18,
  width = 0.3,
  height = 0.62,
  amount = 1,
  wind = 0.6,
  opacity = 0.55,
  speed = 1,
  heat = 0.6,
  swirl = 0.8,
  warmth = 0.5,
} = {}) {
  const tokens = readTokens();
  const a = tokens.accent || [1, 0.8, 0.5];
  const accent = new THREE.Vector3(a[0], a[1], a[2]);
  // The reference's warm core/edge, nudged toward the page accent. The warm
  // value is live, so the colour is rebuilt from this pair on setWarmth.
  const warmAt = (w) => new THREE.Vector3(0.98, 0.9, 0.76).lerp(accent, w * 0.3);
  const edgeAt = (w) => new THREE.Vector3(0.84, 0.74, 0.62).lerp(accent, w * 0.45);

  const uniforms = {
    uTime: { value: 0 },
    uX: { value: clamp(x, 0, 1) },
    uY: { value: clamp(y, 0, 1) },
    uWidth: { value: clamp(width, 0.03, 1) },
    uHeight: { value: clamp(height, 0.05, 1.2) },
    uAmount: { value: clamp(amount, 0, 2) },
    uWind: { value: clamp(wind, 0, 2) },
    uOpacity: { value: clamp(opacity, 0, 1) },
    uSpeed: { value: clamp(speed, 0.2, 3) },
    uHeat: { value: clamp(heat, 0, 2) },
    uSwirl: { value: clamp(swirl, 0, 1.4) },
    uAspect: { value: 1 },
    uCursor: { value: new THREE.Vector2(0.5, 0.2) },
    uCursorVel: { value: new THREE.Vector2(0, 0) },
    uCursorOn: { value: 0 },
    uWarm: { value: warmAt(clamp(warmth, 0, 1)) },
    uEdge: { value: edgeAt(clamp(warmth, 0, 1)) },
  };

  const material = new THREE.ShaderMaterial({
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: /* glsl */ `
      precision highp float;
      varying vec2 vUv;
      uniform float uTime, uX, uY, uWidth, uHeight, uAmount, uWind, uOpacity;
      uniform float uSpeed, uHeat, uSwirl, uAspect, uCursorOn;
      uniform vec2 uCursor, uCursorVel;
      uniform vec3 uWarm, uEdge;

      // Smooth polynomial hash: no sin() banding on a moving field.
      float hash21(vec2 p) {
        vec3 p3 = fract(vec3(p.xyx) * 0.1031);
        p3 += dot(p3, p3.yzx + 33.33);
        return fract((p3.x + p3.y) * p3.z);
      }
      float vnoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        float a = hash21(i);
        float b = hash21(i + vec2(1.0, 0.0));
        float c = hash21(i + vec2(0.0, 1.0));
        float d = hash21(i + vec2(1.0, 1.0));
        return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
      }
      float fbm(vec2 p) {
        float sum = 0.0;
        float amp = 0.52;
        mat2 rot = mat2(0.80, 0.60, -0.60, 0.80);
        for (int i = 0; i < 4; i++) {
          sum += amp * vnoise(p);
          p = rot * p * 2.04 + vec2(1.7, 3.1);
          amp *= 0.50;
        }
        return sum;
      }

      void main() {
        float steamAmt = clamp(uAmount, 0.0, 2.0);
        if (steamAmt <= 0.005) discard;

        // Local emitter space: x is 0..1 across the box (0.5 = centre), y is
        // 0 at the base and 1 at the dissipated top.
        vec2 e;
        e.x = (vUv.x - uX) / max(uWidth, 1e-4) + 0.5;
        e.y = (vUv.y - uY) / max(uHeight, 1e-4);
        if (e.y < 0.0 || e.y > 1.0 || e.x < 0.0 || e.x > 1.0) discard;
        float y = e.y;
        float xCentered = (e.x - 0.5) * 2.0; // [-1, 1]

        // Pointer wake: twin counter-rotating eddies + a soft radial part.
        vec2 curlDisp = vec2(0.0);
        float partAtten = 1.0;
        float rimCurlBoost = 1.0;
        if (uSwirl > 0.001 && uCursorOn > 0.5) {
          float swirlAspect = (uWidth * uAspect) / max(uHeight, 1e-4);
          vec2 d = (e - uCursor) * vec2(swirlAspect, 1.0);
          float dist = length(d);
          float influence = exp(-dot(d, d) / (0.092 * 0.092)) * uSwirl;
          if (influence > 0.001) {
            vec2 velAsp = vec2(uCursorVel.x * swirlAspect, uCursorVel.y);
            float spd = length(velAsp);
            vec2 radial = d / max(dist, 0.003);
            vec2 tangent = vec2(-radial.y, radial.x);
            float crossSign = (spd > 0.015)
              ? clamp((velAsp.x * d.y - velAsp.y * d.x) / (spd * max(dist, 0.012)), -1.0, 1.0)
              : 0.72;
            float swirlGain = influence * (0.72 + clamp(spd * 1.45, 0.0, 1.75));
            curlDisp =
              tangent * crossSign * swirlGain * 1.18 +
              radial * influence * 0.52 -
              clamp(velAsp, vec2(-1.45), vec2(1.45)) * influence * 0.54;
            float corePart = exp(-dot(d, d) / (0.036 * 0.036)) * clamp(uSwirl, 0.0, 1.15);
            partAtten = clamp(1.0 - 0.54 * corePart, 0.32, 1.0);
            rimCurlBoost = 1.0 + 0.30 * smoothstep(0.016, 0.048, dist) * clamp(influence, 0.0, 1.0);
          }
        }

        // Wind lean + slow sway as the plume rises.
        float windDrift = (0.04 + 0.12 * clamp(uWind, 0.0, 2.0)) * y * y;
        float sway = sin(uTime * 0.85 + y * 3.8) * 0.08 * y;
        float xWarped = xCentered - windDrift - sway - curlDisp.x * 0.62;

        // Tapered envelope: no rectangular card edge. All smoothsteps are
        // edge0<edge1 and inverted where the reference walked them backwards
        // (reversed smoothstep is undefined on ANGLE and can discard the lot).
        float halfWidth = mix(0.46, 0.82, smoothstep(0.0, 0.85, y));
        float horizMask = 1.0 - smoothstep(halfWidth * 0.14, halfWidth, abs(xWarped));
        float vertBase = smoothstep(0.0, 0.15, y);
        float vertTop = pow(1.0 - smoothstep(0.12, 1.0, y), 1.25);
        float edgeGuard = (1.0 - smoothstep(0.72, 1.0, abs(xCentered))) * smoothstep(0.0, 0.05, y) * (1.0 - smoothstep(0.90, 1.0, y));
        float envelope = horizMask * vertBase * vertTop * edgeGuard;
        if (envelope <= 0.003) discard;

        // Curl-warped painterly wisps, rising continuously.
        float riseSpeed = (0.42 + 0.08 * clamp(uWind, 0.0, 2.0)) * uSpeed;
        vec2 baseCoord = vec2(xWarped * 2.15, y * 2.65 - uTime * riseSpeed);

        // Convective shimmer just above the hot base.
        float shimmerBase = (1.0 - smoothstep(0.0, 0.60, y)) * clamp(uHeat, 0.0, 2.0);
        vec2 heatWave = vec2(
          sin(y * 17.5 - uTime * 5.6 + xWarped * 5.4) * 0.085,
          cos(xWarped * 12.0 - uTime * 4.2 + y * 8.0) * 0.045
        ) * shimmerBase;

        vec2 curlField = vec2(
          fbm(baseCoord + vec2(1.3, -uTime * 0.16)) - 0.5,
          fbm(baseCoord + vec2(5.7, 2.4 - uTime * 0.12)) - 0.5
        );
        vec2 interactiveWarp = vec2(-curlDisp.x * 2.35, curlDisp.y * 2.05);
        vec2 warpedCoord = baseCoord + curlField * (0.85 + 0.65 * y) + interactiveWarp + heatWave;
        float wispA = fbm(warpedCoord * 1.15);
        float wispB = fbm(warpedCoord * 2.10 + vec2(-uTime * 0.14, -uTime * 0.34));

        float filamentA = smoothstep(0.38, 0.76, wispA);
        float filamentB = smoothstep(0.44, 0.80, wispB);
        float ridges = 1.0 - abs(wispA * 2.0 - 1.0);
        float painterlyWisps = filamentA * 0.52 + filamentB * 0.28 + pow(ridges, 2.4) * 0.36;

        float alpha = envelope * painterlyWisps * uOpacity * clamp(steamAmt, 0.0, 1.85) * partAtten * rimCurlBoost;
        if (alpha <= 0.004) discard;

        vec3 col = mix(uEdge, uWarm, clamp(filamentA * 0.75 + (1.0 - y) * 0.25, 0.0, 1.0));
        gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.68));
      }
    `,
    uniforms,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    blending: THREE.NormalBlending,
  });

  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
  quad.frustumCulled = false;
  quad.renderOrder = 6;
  engine.overlay.add(quad);

  // Pointer state: screen uv from the pointer contract, converted to emitter
  // local space in update() so moving the emitter keeps the wake on it.
  const target = new THREE.Vector2(0.5, 0.1);
  const cursor = new THREE.Vector2(0.5, 0.1);
  const cursorVel = new THREE.Vector2(0, 0);
  let hasPointer = false;

  const layer = {
    name: 'steam-plume',
    label: 'Steam plume',
    enabled: true,
    uniforms,
    update(dt, time) {
      uniforms.uTime.value = engine.reduceMotion ? 0.75 : time * uniforms.uSpeed.value;
      uniforms.uAspect.value = (engine.canvas.clientWidth || 1) / Math.max(1, engine.canvas.clientHeight || 1);
      const w = Math.max(0.03, uniforms.uWidth.value);
      const h = Math.max(0.05, uniforms.uHeight.value);
      const tx = (target.x - uniforms.uX.value) / w + 0.5;
      const ty = (target.y - uniforms.uY.value) / h;
      const k = 1 - Math.exp(-Math.max(dt, 0.001) * 10);
      const px = cursor.x;
      const py = cursor.y;
      cursor.x += (tx - cursor.x) * k;
      cursor.y += (ty - cursor.y) * k;
      cursorVel.set((cursor.x - px) / Math.max(dt, 0.001), (cursor.y - py) / Math.max(dt, 0.001));
      uniforms.uCursor.value.copy(cursor);
      uniforms.uCursorVel.value.copy(cursorVel);
      uniforms.uCursorOn.value = hasPointer ? 1 : 0;
    },
    pointer(p) {
      if (!p) return;
      hasPointer = true;
      target.set(clamp(p.x, 0, 1), clamp(p.y, 0, 1));
    },
    setX(v) { uniforms.uX.value = clamp(v, 0, 1); },
    setY(v) { uniforms.uY.value = clamp(v, 0, 1); },
    setWidth(v) { uniforms.uWidth.value = clamp(v, 0.03, 1); },
    setHeight(v) { uniforms.uHeight.value = clamp(v, 0.05, 1.2); },
    setAmount(v) { uniforms.uAmount.value = clamp(v, 0, 2); },
    setWind(v) { uniforms.uWind.value = clamp(v, 0, 2); },
    setOpacity(v) { uniforms.uOpacity.value = clamp(v, 0, 1); },
    setSpeed(v) { uniforms.uSpeed.value = clamp(v, 0.2, 3); },
    setHeat(v) { uniforms.uHeat.value = clamp(v, 0, 2); },
    setSwirl(v) { uniforms.uSwirl.value = clamp(v, 0, 1.4); },
    setWarmth(v) {
      const w = clamp(v, 0, 1);
      uniforms.uWarm.value.copy(warmAt(w));
      uniforms.uEdge.value.copy(edgeAt(w));
    },
    setEnabled(v) {
      layer.enabled = v;
      quad.visible = v;
    },
    destroy() {
      engine.overlay.remove(quad);
      quad.geometry.dispose();
      material.dispose();
    },
  };

  return layer;
}

function clamp(v, lo, hi) {
  return Math.min(hi, Math.max(lo, Number(v) || 0));
}
