import * as THREE from 'three';
import { readTokens } from '../core/tokens.js';

/**
 * night-rain — an image-space rain composite (Tatarchuk & Isidoro, 2006).
 *
 * The first build hashed one streak per screen column: every streak shared the
 * same angle and spacing, so the rain read as ruled lines, and its "splash
 * ticks" were axis-aligned cells that looked like boxes on the floor. This
 * version samples a 2D cell field instead:
 *
 *   - each cell places its drop at a random point inside the cell;
 *   - the drop has its own angle (wind shear + turbulence + static jitter),
 *     length, width and speed;
 *   - length is drawn from an exponential tail (`-log(1-u)`), so most streaks
 *     are short and a few are long — the visual equivalent of an exponential
 *     drop-size distribution (Marshall–Palmer gives N(D) ∝ exp(-ΛD));
 *   - three layers at 11/21/39 cells across run at 1.25/2.1/3.1 screen
 *     heights per second, so near rain is long and slow, far rain short and
 *     fast (motion blur: streak length = v · shutter);
 *   - cells drop out with a density threshold, so the field is irregular
 *     rather than a lattice.
 *
 * A low-frequency mist sits behind the streaks. Lightning is scheduled in JS
 * (not in the shader) so it can dispatch `fx-lightning` for the ambience layer;
 * reduced motion freezes the clock and never fires it.
 */
export function createNightRain(engine, {
  intensity = 1,
  wind = 0.8,
  mist = 0.6,
  mistOn = true,
  lightning = 0.25,
  lightningOn = true,
  dry = null,
  tint = null,
  drops = 1500,
  length = 1,
  speed = 1,
  spread = 1,
  opacity = 1,
  size = 1,
} = {}) {
  const tokens = readTokens();
  const cool = tokens.cool;
  const warm = tokens.accent;
  const reduced = !!engine.reduceMotion;

  const white = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
  white.needsUpdate = true;

  const uniforms = {
    uTime: { value: 0 },
    uIntensity: { value: clamp(intensity, 0, 2) },
    uWind: { value: clamp(wind, 0, 2) },
    uMist: { value: clamp(mist, 0, 1.5) },
    uMistOn: { value: mistOn ? 1 : 0 },
    uFlash: { value: 0 },
    uSpread: { value: clamp(spread, 0, 2) },
    uLength: { value: clamp(length, 0.2, 2.5) },
    uSpeed: { value: clamp(speed, 0.3, 2) },
    uOpacity: { value: clamp(opacity, 0, 1.5) },
    uSize: { value: clamp(size, 0.3, 2.5) },
    uDensity: { value: Math.max(0.15, Math.min(2.2, (drops / 1500) * 1.15)) },
    uCool: { value: new THREE.Vector3(cool[0], cool[1], cool[2]) },
    uWarm: { value: new THREE.Vector3(warm[0], warm[1], warm[2]) },
    uTint: { value: tint ? new THREE.Color(tint) : new THREE.Color(1, 1, 1) },
    uDry: { value: dry || white },
    uHasDry: { value: dry ? 1 : 0 },
  };

  const material = new THREE.ShaderMaterial({
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = vec4(position.xy, 0.0, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      varying vec2 vUv;

      uniform float uTime, uIntensity, uWind, uMist, uFlash;
      uniform float uSpread, uLength, uSpeed, uOpacity, uSize, uDensity;
      uniform float uMistOn;
      uniform vec3 uCool, uWarm, uTint;
      uniform sampler2D uDry;
      uniform float uHasDry;

      float hash21(vec2 p) {
        vec3 p3 = fract(vec3(p.xyx) * 0.1031);
        p3 += dot(p3, p3.yzx + 33.33);
        return fract((p3.x + p3.y) * p3.z);
      }

      float vnoise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
                   mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x), u.y);
      }

      float fbm(vec2 p) {
        float v = 0.0, a = 0.5;
        mat2 r = mat2(0.80, 0.60, -0.60, 0.80);
        for (int i = 0; i < 4; i++) { v += a * vnoise(p); p = r * p * 2.02 + vec2(2.1, 1.7); a *= 0.5; }
        return v;
      }

      // One depth layer of cell-based streaks.
      float cellRain(vec2 uv, float scale, float speed, float density, float seed) {
        vec2 p = uv * vec2(scale, scale * 0.62);
        p.x += uv.y * uWind * 0.10 * scale;      // wind shear (kept small: the per-drop angle carries the variety)
        p.x -= uTime * uWind * 0.018 * scale;    // lateral drift
        p.y += uTime * speed * uSpeed;           // fall speed (p.y grows downward in cell space)

        vec2 cell = floor(p);
        vec2 f = fract(p);
        float r = hash21(cell + seed);
        if (r > density * uDensity) return 0.0;

        // Drop position inside the cell: no column grid.
        vec2 center = vec2(0.15 + 0.70 * hash21(cell + seed + 1.7),
                           0.10 + 0.80 * hash21(cell + seed + 4.3));
        vec2 d = f - center;

        // Per-drop angle: wind + a slow turbulent component + static jitter.
        float ang = (hash21(cell + seed + 7.1) - 0.5) * 0.35 * uSpread
                  + uWind * 0.06
                  + sin(uTime * 0.7 + cell.x * 0.9 + cell.y * 1.3) * 0.04 * uSpread;
        float ca = cos(ang), sa = sin(ang);
        d = mat2(ca, -sa, sa, ca) * d;

        // Exponential tail: most streaks short, a few long.
        float e = max(0.001, 1.0 - hash21(cell + seed + 2.9));
        float len = (0.04 + 0.06 * -log(e)) * uLength;
        float wid = (0.0035 + 0.0050 * hash21(cell + seed + 6.1)) * uSize;

        float body = 1.0 - smoothstep(0.0, wid, abs(d.x));
        float tail = 1.0 - smoothstep(0.0, len, abs(d.y));
        float head = 1.0 - smoothstep(-len * 0.6, -len * 0.1, d.y);
        return body * tail * (0.55 + 0.25 * head) * (0.55 + 0.45 * r);
      }

      void main() {
        vec2 uv = vUv;
        float dry = uHasDry > 0.5 ? smoothstep(0.08, 0.55, texture2D(uDry, uv).r) : 1.0;

        // Three perspective layers: near long/slow, far short/fast.
        float near = cellRain(uv, 11.0, 1.25, 0.45, 1.3);
        float mid  = cellRain(uv, 21.0, 2.10, 0.60, 5.7);
        float far  = cellRain(uv, 39.0, 3.10, 0.75, 9.1);
        float rain = near * 1.00 + mid * 0.70 + far * 0.48;
        rain *= uIntensity;

        // Low mist bank behind the streaks.
        float mn = fbm(uv * vec2(2.4, 1.4) + vec2(uTime * 0.008, uTime * 0.004));
        float band = exp(-pow((uv.y - 0.36) / 0.30, 2.0));
        float mistA = smoothstep(0.32, 0.78, mn) * band * uMist * 0.10 * uMistOn;

        float aRain = clamp(rain * 0.72, 0.0, 0.85) * uOpacity;
        float aFlash = uFlash * 0.16;
        float a = clamp((aRain + mistA + aFlash) * dry, 0.0, 0.9);

        vec3 rainCol = mix(uCool, vec3(0.88, 0.94, 1.0), 0.40) * uTint;
        vec3 mistCol = mix(uCool, uWarm, 0.20);
        vec3 flashCol = vec3(0.80, 0.88, 1.0);
        vec3 col = (rainCol * aRain + mistCol * mistA + flashCol * aFlash)
                 / max(aRain + mistA + aFlash, 1e-4);
        col = mix(col, flashCol, uFlash * 0.35);

        gl_FragColor = vec4(col, a);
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

  // --- lightning scheduler --------------------------------------------------
  let lightningEnabled = !!lightningOn;
  let flash = 0;
  let next = lightning > 0 && !reduced ? 4 + Math.random() * 10 / Math.max(0.15, lightning) : Infinity;
  let gustTarget = 0;
  let gust = 0;
  let windBase = clamp(wind, 0, 2);

  const onStrike = () => {
    if (!lightningEnabled) return;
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
      gustTarget = Math.min(1, Math.max(-1, vx * 2.5));
    },
    update(dt, time) {
      uniforms.uTime.value = reduced ? 0.75 : time;
      gust += (gustTarget - gust) * Math.min(1, dt * 3);
      gustTarget *= 0.94;
      uniforms.uWind.value = clamp(windBase + gust * 0.35, 0, 2);

      if (flash > 0.001) {
        flash = Math.max(0, flash - dt * 3.4);
        uniforms.uFlash.value = flash > 0.55 ? 1 : flash * 0.55;
      } else {
        uniforms.uFlash.value = 0;
      }

      if (!reduced && lightningEnabled && Number.isFinite(next)) {
        next -= dt;
        if (next <= 0) {
          onStrike();
          next = (6 + Math.random() * 12) / Math.max(0.15, uniforms.uIntensity.value + 0.2);
        }
      }
    },
    setSize() {},
    setIntensity(v) { uniforms.uIntensity.value = clamp(v, 0, 2); },
    setWind(v) { windBase = clamp(v, 0, 2); uniforms.uWind.value = windBase; },
    setMist(v) { uniforms.uMist.value = clamp(v, 0, 1.5); },
    setMistOn(v) { uniforms.uMistOn.value = v ? 1 : 0; },
    setLightningOn(v) { lightningEnabled = !!v; uniforms.uFlash.value = 0; },
    setSpread(v) { uniforms.uSpread.value = clamp(v, 0, 2); },
    setLength(v) { uniforms.uLength.value = clamp(v, 0.2, 2.5); },
    setSpeed(v) { uniforms.uSpeed.value = clamp(v, 0.3, 2); },
    setOpacity(v) { uniforms.uOpacity.value = clamp(v, 0, 1.5); },
    setWidthScale(v) { uniforms.uSize.value = clamp(v, 0.3, 2.5); },
    setDensity(v) { uniforms.uDensity.value = clamp(v, 0.15, 2.2); },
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
      white.dispose();
      if (dry && dry !== white) dry.dispose();
    },
  };

  return layer;
}

function clamp(v, lo, hi) {
  return Math.min(hi, Math.max(lo, Number(v) || 0));
}
