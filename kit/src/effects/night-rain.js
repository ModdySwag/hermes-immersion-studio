import * as THREE from 'three';
import { quadVert } from '../shaders.js';
import { readTokens } from '../core/tokens.js';

/**
 * night-rain — weather as a screen-space layer, not an object.
 *
 * Three streak strata at different scales and speeds give the rain depth
 * without a particle buffer: the near stratum is sparse, long and slow, the
 * far one dense, short and fast. A low-frequency mist sits behind them, and a
 * dry mask (red channel, 0..1) suppresses every stratum where the artwork is
 * sheltered. With no mask the frame is simply outdoors — honest for a hero.
 *
 * Lightning is scheduled in JS (never in the shader) so it can dispatch
 * `fx-lightning` for the ambience layer to answer with thunder. Under reduced
 * motion the time uniform freezes and the flash never fires: the streaks stay
 * as a static texture instead of a strobing one.
 */
export function createNightRain(engine, {
  intensity = 1,
  wind = 0.8,
  mist = 0.6,
  lightning = 0.25,
  dry = null,
  tint = null,
} = {}) {
  const tokens = readTokens();
  const cool = tokens.cool;
  const warm = tokens.accent;
  const reduced = !!engine.reduceMotion;

  const white = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
  white.needsUpdate = true;

  const uniforms = {
    uTime: { value: 0 },
    uRes: { value: new THREE.Vector2(1, 1) },
    uIntensity: { value: clamp(intensity, 0, 2) },
    uWind: { value: clamp(wind, 0, 2) },
    uMist: { value: clamp(mist, 0, 1.5) },
    uFlash: { value: 0 },
    uGust: { value: 0 },
    uCool: { value: new THREE.Vector3(cool[0], cool[1], cool[2]) },
    uWarm: { value: new THREE.Vector3(warm[0], warm[1], warm[2]) },
    uDry: { value: dry || white },
    uHasDry: { value: dry ? 1 : 0 },
    uTint: { value: tint ? new THREE.Color(tint) : new THREE.Color(1, 1, 1) },
  };

  const material = new THREE.ShaderMaterial({
    vertexShader: quadVert,
    fragmentShader: /* glsl */ `
      precision highp float;
      varying vec2 vUv;

      uniform float uTime;
      uniform vec2 uRes;
      uniform float uIntensity;
      uniform float uWind;
      uniform float uMist;
      uniform float uFlash;
      uniform float uGust;
      uniform vec3 uCool;
      uniform vec3 uWarm;
      uniform sampler2D uDry;
      uniform float uHasDry;
      uniform vec3 uTint;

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
        float v = 0.0;
        float a = 0.5;
        mat2 r = mat2(0.80, 0.60, -0.60, 0.80);
        for (int i = 0; i < 4; i++) {
          v += a * vnoise(p);
          p = r * p * 2.02 + vec2(2.1, 1.7);
          a *= 0.5;
        }
        return v;
      }

      // One streak stratum. Columns are hashed so drops never repeat across a
      // row; the vertical dash length is per-column so the rain is uneven.
      float stratum(vec2 uv, float scale, float speed, float density, float seed) {
        vec2 p = uv * vec2(scale, scale * 0.62);
        p.x += uv.y * uWind * 0.22 * scale;
        p.x -= uTime * 0.05 * uWind * scale;
        p.y -= uTime * speed;
        float col = floor(p.x);
        float r = hash21(vec2(col, seed));
        if (r > density) return 0.0;
        float x = fract(p.x) - (0.18 + 0.64 * hash21(vec2(col + 3.7, seed)));
        float y = fract(p.y);
        float len = 0.10 + 0.26 * hash21(vec2(col + 9.1, seed + 4.0));
        float line = smoothstep(0.045, 0.0, abs(x));
        float tail = smoothstep(len, 0.0, y) * smoothstep(0.0, 0.05, y);
        return line * tail * (0.55 + 0.45 * r);
      }

      void main() {
        vec2 uv = vUv;
        float dry = uHasDry > 0.5 ? texture2D(uDry, uv).r : 1.0;
        dry = smoothstep(0.05, 0.55, dry);
        if (dry <= 0.002) discard;

        float gustShift = uGust * 0.06;
        vec2 duv = uv + vec2(gustShift, 0.0);

        float near = stratum(duv, 11.0, 1.35, 0.30, 1.7);
        float mid = stratum(duv, 23.0, 2.15, 0.42, 5.3);
        float far = stratum(duv, 43.0, 3.30, 0.50, 9.1);

        float rain = near * 0.75 + mid * 0.55 + far * 0.35;
        rain *= clamp(uIntensity, 0.0, 2.0);

        // Mist: broad, slow, and mostly behind the streaks.
        float m = fbm(uv * vec2(2.3, 1.5) + vec2(uTime * 0.008 * (0.4 + uWind), uTime * 0.004));
        float mistMask = smoothstep(0.34, 0.78, m) * (1.0 - smoothstep(0.2, 0.95, uv.y));
        float mistAlpha = mistMask * uMist * (0.10 + 0.10 * uFlash);

        // Splash ticks: only in the lower fifth, only where the frame is wet.
        vec2 sp = uv * vec2(46.0, 30.0);
        sp.y += uTime * 5.0;
        float spark = step(0.985, hash21(floor(sp))) * smoothstep(0.28, 0.0, uv.y);
        spark *= smoothstep(0.15, 0.5, uIntensity);

        vec3 streakCol = mix(uCool, vec3(0.86, 0.93, 1.0), 0.35) * uTint;
        vec3 mistCol = mix(uCool, uWarm, 0.18) * 0.9;

        float rainA = clamp(rain * 0.72, 0.0, 0.72);
        float a = clamp(rainA + mistAlpha + spark * 0.10, 0.0, 0.85);
        vec3 col = (streakCol * rainA + mistCol * mistAlpha + streakCol * spark * 0.10) / max(a, 1e-4);

        // Lightning lifts the whole layer toward blue-white for a few frames.
        col = mix(col, vec3(0.78, 0.86, 1.0) * uTint, uFlash * 0.55);
        a = clamp(a + uFlash * 0.16 * dry, 0.0, 0.92);

        gl_FragColor = vec4(col, a * dry);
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

  // Lightning: a decaying double-flash envelope plus a window event.
  let flash = 0;
  let next = lightning > 0 && !reduced ? 4 + Math.random() * 10 / Math.max(0.15, lightning) : Infinity;
  let gust = 0;
  let gustTarget = 0;

  const onStrike = () => {
    flash = 1;
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('fx-lightning', { detail: { intensity: uniforms.uIntensity.value } }));
    }
  };

  const layer = {
    name: 'night-rain',
    label: 'Night rain',
    enabled: true,
    uniforms,
    strike: onStrike,
    pointer(uv, vx = 0) {
      gustTarget = clamp(vx * 2.5, -1, 1);
    },
    update(dt, time) {
      uniforms.uTime.value = reduced ? 0.75 : time;
      uniforms.uRes.value.set(engine.canvas.clientWidth || 1, engine.canvas.clientHeight || 1);
      uniforms.uGust.value += (gustTarget - uniforms.uGust.value) * Math.min(1, dt * 3);
      gustTarget *= 0.94;

      if (flash > 0.001) {
        flash = Math.max(0, flash - dt * 3.4);
        // double-flicker: a fast spike then a softer tail
        uniforms.uFlash.value = flash > 0.55 ? 1.0 : flash * 0.55;
      } else {
        uniforms.uFlash.value = 0;
      }

      if (!reduced && Number.isFinite(next)) {
        next -= dt;
        if (next <= 0) {
          onStrike();
          next = (6 + Math.random() * 12) / Math.max(0.15, uniforms.uIntensity.value + 0.2);
        }
      }
    },
    setSize() {
      uniforms.uRes.value.set(engine.canvas.clientWidth || 1, engine.canvas.clientHeight || 1);
    },
    setIntensity(v) { uniforms.uIntensity.value = clamp(v, 0, 2); },
    setWind(v) { uniforms.uWind.value = clamp(v, 0, 2); },
    setMist(v) { uniforms.uMist.value = clamp(v, 0, 1.5); },
    setLightning(v) {
      uniforms.uFlash.value = 0;
      next = reduced || v <= 0 ? Infinity : (6 + Math.random() * 8) / Math.max(0.2, v);
    },
    setEnabled(v) {
      layer.enabled = v;
      quad.visible = v;
    },
    destroy() {
      engine.overlay.remove(quad);
      quad.geometry.dispose();
      material.dispose();
      if (white) white.dispose();
      if (dry) dry.dispose();
    },
  };

  return layer;
}

function clamp(v, lo, hi) {
  return Math.min(hi, Math.max(lo, Number(v) || 0));
}
