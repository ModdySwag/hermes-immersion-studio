import * as THREE from 'three';
import { readTokens } from '../core/tokens.js';

/**
 * candle-glow — the Lumina Canvas light, without the relight pass.
 *
 * A full-screen additive halo built from the reference's three Gaussians
 * (exp(-r²30), 0.55 exp(-r²11.2), 0.30 exp(-r²4.5)) and its measured flicker:
 *
 *   1 + 0.036 N(2.4t) + 0.019 N(6.8t) + 0.095 N(17.5t), clamped 0.86..1.14
 *
 * The light colour is linear (1.00, 0.72, 0.38), warmed toward the page accent.
 * No depth/normal pack is needed: this is atmosphere, not a relighting pass.
 */
export function createCandleGlow(engine, {
  intensity = 1,
  x = 0.5,
  y = 0.35,
  radius = 0.45,
  flicker = 0.6,
  speed = 1,
  warmth = 0.5,
} = {}) {
  const tokens = readTokens();
  const accent = tokens.accent;

  const uniforms = {
    uTime: { value: 0 },
    uIntensity: { value: clamp(intensity, 0, 2.5) },
    uX: { value: clamp(x, 0, 1) },
    uY: { value: clamp(y, 0, 1) },
    uRadius: { value: clamp(radius, 0.05, 1.5) },
    uFlicker: { value: clamp(flicker, 0, 1.5) },
    uSpeed: { value: clamp(speed, 0.2, 3) },
    uWarmth: { value: clamp(warmth, 0, 1) },
    uAspect: { value: 1 },
    uWarm: { value: new THREE.Vector3(1.0, 0.72, 0.38) },
    uAccent: { value: new THREE.Vector3(accent[0], accent[1], accent[2]) },
  };

  const material = new THREE.ShaderMaterial({
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: /* glsl */ `
      precision highp float;
      varying vec2 vUv;
      uniform float uTime, uIntensity, uX, uY, uRadius, uFlicker, uSpeed, uWarmth, uAspect;
      uniform vec3 uWarm, uAccent;

      float hash11(float p) {
        p = fract(p * 0.1031);
        p *= p + 33.33;
        p *= p + p;
        return fract(p);
      }
      float noise1(float x) {
        float i = floor(x), f = fract(x);
        float u = f * f * (3.0 - 2.0 * f);
        return mix(hash11(i), hash11(i + 1.0), u);
      }

      void main() {
        vec2 p = (vUv - vec2(uX, uY)) * vec2(uAspect, 1.0);
        float r2 = dot(p, p) / max(uRadius * uRadius, 1e-4);
        // Lumina's measured halo: three Gaussians, tight core.
        float halo = exp(-r2 * 30.0) + 0.55 * exp(-r2 * 11.2) + 0.30 * exp(-r2 * 4.5);
        float flick = 1.0 + uFlicker * (
          0.036 * noise1(uTime * 2.4 * uSpeed) +
          0.019 * noise1(uTime * 6.8 * uSpeed) +
          0.095 * noise1(uTime * 17.5 * uSpeed)
        );
        flick = clamp(flick, 0.86, 1.14);
        vec3 col = mix(uAccent, uWarm, uWarmth);
        gl_FragColor = vec4(col * halo * 0.255 * uIntensity * flick, 1.0);
      }
    `,
    uniforms,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
  quad.frustumCulled = false;
  quad.renderOrder = 5;
  engine.overlay.add(quad);

  const layer = {
    name: 'candle-glow',
    label: 'Candle glow',
    enabled: true,
    uniforms,
    update(dt, time) {
      uniforms.uTime.value = engine.reduceMotion ? 0.75 : time;
      uniforms.uAspect.value = (engine.canvas.clientWidth || 1) / Math.max(1, engine.canvas.clientHeight || 1);
    },
    setSize() {
      uniforms.uAspect.value = (engine.canvas.clientWidth || 1) / Math.max(1, engine.canvas.clientHeight || 1);
    },
    setIntensity(v) { uniforms.uIntensity.value = clamp(v, 0, 2.5); },
    setX(v) { uniforms.uX.value = clamp(v, 0, 1); },
    setY(v) { uniforms.uY.value = clamp(v, 0, 1); },
    setRadius(v) { uniforms.uRadius.value = clamp(v, 0.05, 1.5); },
    setFlicker(v) { uniforms.uFlicker.value = clamp(v, 0, 1.5); },
    setSpeed(v) { uniforms.uSpeed.value = clamp(v, 0.2, 3); },
    setWarmth(v) { uniforms.uWarmth.value = clamp(v, 0, 1); },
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
