import * as THREE from 'three';
import { quadVert } from '../shaders.js';
import { readTokens } from '../core/tokens.js';

/**
 * wet-ground — a shallow-water puddle in the lower frame.
 *
 * A 512x512 RGBA ping-pong heightfield runs a damped 2D wave equation with a
 * gentle mean-level restore. Where a wet mask exists (red channel) the domain
 * is clamped to it and the boundaries reflect (Neumann); without a mask the
 * shader uses a procedural wet band with noise erosion, so any hero scene gets
 * a believable floor without an authored mask.
 *
 * The composite pass samples the world pass for the reflection, so the neon /
 * accent colour on the wall actually bends in the water. Pointer taps and
 * drags inject volume-conserving Mexican-hat impulses; the auto-rain option
 * seeds the same impulses from the sky.
 */
const SIM_W = 720;
const SIM_H = 450;
const SLOTS = 8;

export function createWetGround(engine, {
  coverage = 0.45,
  waves = 1,
  reflection = 0.8,
  rain = 0.5,
  autoSplash = true,
  reflections = true,
  darkness = 1,
  glint = 1,
  softness = 1,
  opacity = 1,
  splashAmount = 1,
  noise = null,
  mask = null,
} = {}) {
  const tokens = readTokens();
  const cool = tokens.cool;
  const warm = tokens.accent;
  const reduced = !!engine.reduceMotion;

  const hasMask = !!mask;
  const maskTex = mask || null;

  const useFloat = !!engine.renderer.extensions.get('EXT_color_buffer_float');
  const rtOpts = {
    type: useFloat ? THREE.HalfFloatType : THREE.UnsignedByteType,
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    wrapS: THREE.ClampToEdgeWrapping,
    wrapT: THREE.ClampToEdgeWrapping,
    depthBuffer: false,
    stencilBuffer: false,
  };
  let rtA = new THREE.WebGLRenderTarget(SIM_W, SIM_H, rtOpts);
  let rtB = new THREE.WebGLRenderTarget(SIM_W, SIM_H, rtOpts);

  const white = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
  white.needsUpdate = true;

  const splashes = Array.from({ length: SLOTS }, () => new THREE.Vector4(0, 0, 0, 0));
  let splashCount = 0;
  let splashHead = 0;

  const simUniforms = {
    uPrev: { value: null },
    uTexel: { value: new THREE.Vector2(1 / SIM_W, 1 / SIM_H) },
    uEncoded: { value: useFloat ? 0 : 1 },
    uDamp: { value: 0.014 },
    uWaveX: { value: 0.30 },
    uWaveY: { value: 0.30 },
    uMask: { value: maskTex || white },
    uHasMask: { value: hasMask ? 1 : 0 },
    uSplashes: { value: splashes },
    uSplashCount: { value: 0 },
    uClear: { value: 0 },
  };

  const simMaterial = new THREE.ShaderMaterial({
    vertexShader: quadVert,
    fragmentShader: /* glsl */ `
      precision highp float;
      varying vec2 vUv;
      uniform sampler2D uPrev;
      uniform sampler2D uMask;
      uniform float uHasMask;
      uniform vec2 uTexel;
      uniform float uDamp;
      uniform float uWaveX;
      uniform float uWaveY;
      uniform float uEncoded;
      uniform vec4 uSplashes[${SLOTS}];
      uniform int uSplashCount;
      uniform float uClear;

      float decodeH(float v) { return mix(v, (v - 0.5) * 2.0, uEncoded); }
      float encodeH(float h) { return mix(clamp(h, -1.0, 1.0), 0.5 + 0.5 * clamp(h, -1.0, 1.0), uEncoded); }

      void main() {
        if (uClear > 0.5) {
          float z = encodeH(0.0);
          gl_FragColor = vec4(z, z, 0.0, 1.0);
          return;
        }

        float wetC = uHasMask > 0.5 ? texture2D(uMask, vUv).r : 1.0;
        if (wetC < 0.04) {
          float z = encodeH(0.0);
          gl_FragColor = vec4(z, z, 0.0, 1.0);
          return;
        }

        vec2 dx = vec2(uTexel.x, 0.0);
        vec2 dy = vec2(0.0, uTexel.y);
        vec2 uvE = clamp(vUv + dx, vec2(0.0), vec2(1.0));
        vec2 uvW = clamp(vUv - dx, vec2(0.0), vec2(1.0));
        vec2 uvN = clamp(vUv + dy, vec2(0.0), vec2(1.0));
        vec2 uvS = clamp(vUv - dy, vec2(0.0), vec2(1.0));

        vec4 stateC = texture2D(uPrev, vUv);
        float h = decodeH(stateC.r);
        float hp = decodeH(stateC.g);
        float hE = decodeH(texture2D(uPrev, uvE).r);
        float hW = decodeH(texture2D(uPrev, uvW).r);
        float hN = decodeH(texture2D(uPrev, uvN).r);
        float hS = decodeH(texture2D(uPrev, uvS).r);

        // Reflective boundaries: a neighbour on dry ground mirrors the centre
        // height, so waves bounce off curbs instead of leaking through them.
        if (uHasMask > 0.5) {
          float oE = smoothstep(0.04, 0.22, texture2D(uMask, uvE).r);
          float oW = smoothstep(0.04, 0.22, texture2D(uMask, uvW).r);
          float oN = smoothstep(0.04, 0.22, texture2D(uMask, uvN).r);
          float oS = smoothstep(0.04, 0.22, texture2D(uMask, uvS).r);
          hE = mix(h, hE, oE);
          hW = mix(h, hW, oW);
          hN = mix(h, hN, oN);
          hS = mix(h, hS, oS);
        }

        // Waves are slightly faster in the foreground (the band is nearer).
        float persp = mix(0.7, 1.0, smoothstep(0.0, 0.55, vUv.y));
        float lap = uWaveX * persp * (hE + hW - 2.0 * h) + uWaveY * persp * (hN + hS - 2.0 * h);

        float border = smoothstep(0.94, 1.0, vUv.x) + smoothstep(0.94, 1.0, vUv.y)
                     + (1.0 - smoothstep(0.0, 0.06, vUv.y));
        float damp = clamp(uDamp + border * 0.09, 0.01, 0.22);

        float hn = ((2.0 - damp) * h - (1.0 - damp) * hp + lap) * 0.9955;

        for (int i = 0; i < ${SLOTS}; i++) {
          if (i >= uSplashCount) break;
          vec4 sp = uSplashes[i];
          vec2 d = vUv - sp.xy;
          d.y *= 1.15;
          float r2 = dot(d, d) / max(sp.z * sp.z, 1e-6);
          if (r2 < 5.5) {
            // Mexican hat: zero net volume, one clean ring.
            hn += sp.w * (1.0 - 1.45 * r2) * exp(-1.45 * r2);
          }
        }

        float taper = uHasMask > 0.5 ? smoothstep(0.04, 0.2, wetC) : 1.0;
        hn = clamp(hn * taper, -1.4, 1.4);
        float energy = clamp(abs(hn - h) * 4.0 + abs(hn) * 0.6, 0.0, 1.0);
        gl_FragColor = vec4(encodeH(hn), encodeH(h), energy, 1.0);
      }
    `,
    uniforms: simUniforms,
    depthTest: false,
    depthWrite: false,
  });

  const simScene = new THREE.Scene();
  const simCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const simQuad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), simMaterial);
  simQuad.frustumCulled = false;
  simScene.add(simQuad);

  // Clear both targets to rest state before the first frame.
  simUniforms.uClear.value = 1;
  for (const rt of [rtA, rtB]) {
    engine.renderer.setRenderTarget(rt);
    engine.renderer.clear();
    engine.renderer.render(simScene, simCam);
  }
  simUniforms.uClear.value = 0;

  const compositeUniforms = {
    tScene: { value: engine.rtWorld.texture },
    tState: { value: rtB.texture },
    tNoise: { value: noise || white },
    tMask: { value: maskTex || white },
    uHasMask: { value: hasMask ? 1 : 0 },
    uRes: { value: new THREE.Vector2(1, 1) },
    uTexel: { value: new THREE.Vector2(1 / SIM_W, 1 / SIM_H) },
    uEncoded: { value: useFloat ? 0 : 1 },
    uCoverage: { value: coverage },
    uWaves: { value: waves },
    uReflection: { value: reflection },
    uRain: { value: rain },
    uReflectOn: { value: reflections ? 1 : 0 },
    uDark: { value: darkness },
    uGlint: { value: glint },
    uSoft: { value: softness },
    uOpacity: { value: opacity },
    uTime: { value: 0 },
    uCool: { value: new THREE.Vector3(cool[0], cool[1], cool[2]) },
    uWarm: { value: new THREE.Vector3(warm[0], warm[1], warm[2]) },
  };

  const compositeMaterial = new THREE.ShaderMaterial({
    vertexShader: quadVert,
    fragmentShader: /* glsl */ `
      precision highp float;
      varying vec2 vUv;
      uniform sampler2D tScene;
      uniform sampler2D tState;
      uniform sampler2D tNoise;
      uniform sampler2D tMask;
      uniform float uHasMask;
      uniform vec2 uRes;
      uniform vec2 uTexel;
      uniform float uCoverage;
      uniform float uWaves;
      uniform float uEncoded;
      uniform float uReflection;
      uniform float uRain;
      uniform float uReflectOn;
      uniform float uDark;
      uniform float uGlint;
      uniform float uSoft;
      uniform float uOpacity;
      uniform float uTime;
      uniform vec3 uCool;
      uniform vec3 uWarm;

      float decodeH(float v) { return mix(v, (v - 0.5) * 2.0, uEncoded); }
      float hs(vec2 uv) { return decodeH(texture2D(tState, clamp(uv, 0.0, 1.0)).r); }

      void main() {
        float band = 0.0;
        if (uHasMask > 0.5) {
          band = texture2D(tMask, vUv).r;
        } else {
          float horizon = 0.30 + uCoverage * 0.52;
          band = 1.0 - smoothstep(horizon - 0.18, horizon + 0.16, vUv.y);
          // One low-frequency modulation only. The previous second noise blob
          // stamped hard-edged patches into the band; at 1440px they read as
          // random boxes on the floor.
          float n = texture2D(tNoise, vUv * vec2(2.2, 1.5)).r;
          band *= 0.86 + 0.14 * n;
          band = clamp(band, 0.0, 1.0);
        }
        if (band < 0.002) discard;

        vec2 tex = uTexel * clamp(uSoft, 0.4, 3.0);
        vec2 dx = vec2(tex.x, 0.0);
        vec2 dy = vec2(0.0, tex.y);
        // A 5-tap average before the gradient takes the sim's 256² cells out of
        // the highlight; without it a splash crest can look like a stack of
        // squares when magnified to 1440p.
        float hC = (hs(vUv) + hs(vUv + dx) + hs(vUv - dx) + hs(vUv + dy) + hs(vUv - dy)) * 0.2;
        float hE = (hs(vUv + dx) + hs(vUv + dx + dy) + hs(vUv + dx - dy)) * 0.3333;
        float hW = (hs(vUv - dx) + hs(vUv - dx + dy) + hs(vUv - dx - dy)) * 0.3333;
        float hN = (hs(vUv + dy) + hs(vUv + dx + dy) + hs(vUv - dx + dy)) * 0.3333;
        float hS = (hs(vUv - dy) + hs(vUv + dx - dy) + hs(vUv - dx - dy)) * 0.3333;
        float energy = (texture2D(tState, vUv).b
                      + texture2D(tState, clamp(vUv + dx, 0.0, 1.0)).b
                      + texture2D(tState, clamp(vUv - dx, 0.0, 1.0)).b
                      + texture2D(tState, clamp(vUv + dy, 0.0, 1.0)).b
                      + texture2D(tState, clamp(vUv - dy, 0.0, 1.0)).b) * 0.2;

        vec2 grad = vec2(hE - hW, hN - hS);
        float slope = length(grad);

        // A sharp-ish grazing offset: 1.2-4 px at 1440.
        vec2 disp = clamp(grad * vec2(0.20, 0.14) * uWaves, vec2(-0.004), vec2(0.004));
        vec2 rUv = clamp(vUv + disp * band, vec2(0.002), vec2(0.998));

        vec3 base = texture2D(tScene, vUv).rgb;
        vec3 refr = texture2D(tScene, rUv).rgb;

        float refl = clamp(uReflection, 0.0, 1.0) * uReflectOn;
        // Wet stone is darker than dry stone. The reflection is a DARK copy of
        // the scene, not a blend back toward the dry value — mixing a dark and
        // a bright copy at a high weight lands back on the dry value, which is
        // how the first build's band became invisible.
        vec3 wetCol = refr * (0.52 + 0.24 * refl) * uDark;
        vec3 tint = mix(uCool, uWarm, smoothstep(0.1, 0.9, vUv.x));
        float crest = pow(clamp(energy * 1.6 + slope * 2.2, 0.0, 1.0), 1.8);
        wetCol += tint * crest * (0.25 + 0.60 * refl) * uGlint;

        // A faint colour fringe so the reflection reads liquid, not glossy.
        wetCol.r += (refr.r - base.r) * 0.08 * slope;
        wetCol.b -= (refr.b - base.b) * 0.05 * slope;

        float alpha = band * (0.55 + 0.34 * refl) * uOpacity;
        gl_FragColor = vec4(wetCol, clamp(alpha, 0.0, 0.94));
      }
    `,
    uniforms: compositeUniforms,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    blending: THREE.NormalBlending,
  });

  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), compositeMaterial);
  quad.frustumCulled = false;
  quad.renderOrder = 4;
  engine.overlay.add(quad);

  let autoTimer = 0.4;
  let splashStrength = clamp(splashAmount, 0, 1.5);
  let autoSplashOn = !!autoSplash;
  let pointerUv = new THREE.Vector2(0.5, 0.5);

  function splash(uv, strength = 0.5, radius = 0.012) {
    const s = splashes[splashHead % SLOTS];
    s.set(uv.x, uv.y, radius, strength);
    splashHead += 1;
    splashCount = Math.min(SLOTS, splashCount + 1);
    simUniforms.uSplashCount.value = splashCount;
  }

  const layer = {
    name: 'wet-ground',
    label: 'Wet ground',
    enabled: true,
    uniforms: compositeUniforms,
    splash,
    pointer(uv) {
      pointerUv.set(uv.x, 1 - uv.y);
    },
    pointerDown(uv) {
      splash(uv, reduced ? 0.3 : 0.55, 0.010 + Math.random() * 0.004);
    },
    update(dt, time) {
      compositeUniforms.uTime.value = time;
      compositeUniforms.tScene.value = engine.rtWorld.texture;

      // Auto splashes: a Poisson-ish trickle, not a metronome.
      if (!reduced && autoSplashOn && rain > 0.01 && splashStrength > 0.01) {
        autoTimer -= dt;
        if (autoTimer <= 0) {
          autoTimer = 0.08 + Math.random() * 0.24 / Math.max(0.2, rain * splashStrength);
          const horizon = 0.30 + coverage * 0.52;
          splash(
            { x: Math.random(), y: Math.random() * horizon },
            (0.14 + Math.random() * 0.24) * splashStrength,
            0.010 + Math.random() * 0.004
          );
        }
      }

      simUniforms.uPrev.value = rtB.texture;
      simUniforms.uSplashCount.value = splashCount;
      simUniforms.uMask.value = maskTex || white;
      engine.renderer.setRenderTarget(rtA);
      engine.renderer.clear();
      engine.renderer.render(simScene, simCam);
      [rtA, rtB] = [rtB, rtA];
      compositeUniforms.tState.value = rtB.texture;

      // Splash slots expire after two frames of injection (the ring lives on
      // in the heightfield), so a held pointer cannot pin the array.
      splashCount = 0;
      simUniforms.uSplashCount.value = 0;
    },
    setSize(w, h) {
      compositeUniforms.uRes.value.set(w, h);
    },
    setCoverage(v) { compositeUniforms.uCoverage.value = clamp(v, 0.05, 0.95); },
    setWaves(v) { compositeUniforms.uWaves.value = clamp(v, 0, 2); },
    setReflection(v) { compositeUniforms.uReflection.value = clamp(v, 0, 1); },
    setReflections(v) { compositeUniforms.uReflectOn.value = v ? 1 : 0; },
    setAutoSplash(v) { autoSplashOn = !!v; },
    setRain(v) { compositeUniforms.uRain.value = clamp(v, 0, 2); },
    setDarkness(v) { compositeUniforms.uDark.value = clamp(v, 0.4, 1.6); },
    setGlint(v) { compositeUniforms.uGlint.value = clamp(v, 0, 2); },
    setSoftness(v) { compositeUniforms.uSoft.value = clamp(v, 0.4, 3); },
    setOpacity(v) { compositeUniforms.uOpacity.value = clamp(v, 0, 1.5); },
    setSplash(v) { splashStrength = clamp(v, 0, 1.5); },
    setEnabled(v) {
      layer.enabled = v;
      quad.visible = v;
    },
    destroy() {
      engine.overlay.remove(quad);
      quad.geometry.dispose();
      compositeMaterial.dispose();
      simQuad.geometry.dispose();
      simMaterial.dispose();
      rtA.dispose();
      rtB.dispose();
      white.dispose();
    },
  };

  return layer;
}

function clamp(v, lo, hi) {
  return Math.min(hi, Math.max(lo, Number(v) || 0));
}
