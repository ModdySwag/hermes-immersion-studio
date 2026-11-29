import * as THREE from 'three';
import { readTokens } from '../core/tokens.js';

/**
 * water-ripples — a pond in front of the scene.
 *
 * The reference's water is a Refractor/Reflector pair around a sculpted pond:
 * a mirrored camera renders the reflection, a second pass renders refraction.
 * This module now does the same thing at half resolution:
 *
 *   - every frame a virtual camera is mirrored across the water plane (eye and
 *     look-at reflected, up flipped) and the WORLD pass is rendered into a
 *     half-res target — a true planar reflection, so rocks and the GLB card on
 *     the surface reflect with their own perspective instead of a flipped copy
 *     of the screen;
 *   - refraction stays cheap: the frame the world pass already rendered, pushed
 *     around by wave normals;
 *   - caustics are a procedural light web (two scrolling noise layers,
 *     sharpened) that reads where the pond is shallow, near the wall contact;
 *   - waves are two scrolling noise octaves, the pointer adds decaying rings.
 *
 * Cost and gating: the reflection is one extra world render. It is half-res, it
 * is skipped on coarse pointers (phones fall back to the mirror-the-frame look),
 * and under reduced motion it renders once and then holds — the registry's
 * "still water" degrade. Note that `engine.stats` resets before the passes, so
 * the reflection's draw calls do NOT appear there; budget it as +1 world render.
 */

const vert = /* glsl */ `
varying vec3 vWorld;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorld = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;

const frag = /* glsl */ `
precision highp float;
uniform sampler2D tScene;
uniform sampler2D tReflect;
uniform sampler2D tNoise;
uniform vec2 uRes;
uniform vec2 uMouse;
uniform float uTime;
uniform float uWave;
uniform float uRipple;
uniform float uOpacity;
uniform float uCaustics;
uniform float uHasReflect;
uniform vec3 uInk;
uniform vec3 uCool;
varying vec3 vWorld;

vec2 wave(vec2 p) {
  float t = uTime * 0.05;
  vec2 n = vec2(0.0);
  n += vec2(
    texture2D(tNoise, p * 0.32 + vec2(t, t * 0.6)).r,
    texture2D(tNoise, p * 0.32 + vec2(-t * 0.7, t)).r
  ) - 0.5;
  n += 0.5 * (vec2(
    texture2D(tNoise, p * 1.15 + vec2(t * 1.8, 0.0)).r,
    texture2D(tNoise, p * 1.15 + vec2(0.0, -t * 1.5)).r
  ) - 0.5);
  return n * uWave * 1.6;
}

// Caustics: two counter-scrolling noise layers multiplied and sharpened into a
// web. Cheap, deterministic, and frozen with uTime under reduced motion.
float causticWeb(vec2 p) {
  float t = uTime * 0.06;
  float a = texture2D(tNoise, p * 1.7 + vec2(t * 1.3, t * 0.9)).r;
  float b = texture2D(tNoise, p * 2.3 + vec2(-t * 0.9, t * 1.4)).r;
  return pow(clamp(a * b * 3.2, 0.0, 1.0), 3.0);
}

void main() {
  vec2 suv = gl_FragCoord.xy / uRes;

  // rings: pointer-driven, decaying with distance
  float d = distance(suv * vec2(uRes.x / uRes.y, 1.0), uMouse * vec2(uRes.x / uRes.y, 1.0));
  float ring = sin(d * 70.0 - uTime * 4.5) * smoothstep(0.30, 0.0, d) * uRipple;

  vec2 n = wave(vWorld.xz * 0.22);
  n += normalize(suv - uMouse + 1e-5) * ring * 0.18;

  // refraction: the wall as it was rendered, pushed around by the surface
  vec3 refr = texture2D(tScene, clamp(suv + n * 0.035, 0.001, 0.999)).rgb;

  // reflection: the mirrored camera's render when the layer has one, otherwise
  // the same frame flipped across the surface line (the old look)
  vec3 refl;
  if (uHasReflect > 0.5) {
    refl = texture2D(tReflect, clamp(suv + n * 0.02, 0.001, 0.999)).rgb;
  } else {
    vec2 ruv = vec2(suv.x, 1.0 - suv.y + 0.16) + n * 0.02;
    refl = mix(texture2D(tScene, clamp(ruv, 0.001, 0.999)).rgb, uCool, 0.35);
  }

  // Fresnel: the far edge of the pond is grazing, the near edge looks down into it
  float fres = smoothstep(0.15, 0.85, suv.y);
  vec3 col = mix(refr, refl, fres * 0.75);

  // caustics: a light web where the water is shallow, near the wall contact
  float cw = causticWeb(vWorld.xz * 0.30) * uCaustics;
  float shallow = smoothstep(2.6, 0.25, abs(vWorld.z - 0.35));
  col += cw * (0.06 + 0.16 * shallow) * vec3(1.0, 0.98, 0.92);

  col = mix(col, uInk * 0.9, 0.18 + 0.10 * fres);
  // wet edge where the water meets the wall (z = 0 in world space)
  float wet = smoothstep(1.1, 0.15, abs(vWorld.z - 0.35));
  col = mix(col, vec3(0.94), wet * 0.10);

  // specular glints on the crests
  float glint = smoothstep(0.55, 0.95, n.x * 0.7 + n.y * 0.7 + 0.45);
  col += vec3(1.0) * glint * 0.12;

  // contact softening at the wall: the surface fades in over the first 1.6 units
  float edge = smoothstep(0.0, 1.6, vWorld.z);
  gl_FragColor = vec4(col, uOpacity * edge);
}`;

export function createWaterRipples(engine, flowmap, {
  level = -1.35,
  wave = 1,
  ripple = 1,
  opacity = 0.9,
  caustics = 1,
  reflection = true,
} = {}) {
  const tokens = readTokens();
  // Phones fall back to the mirror-the-frame look: a second world render is the
  // one thing a coarse pointer cannot afford in this stack.
  const lowPower = typeof window !== 'undefined' && window.matchMedia
    ? window.matchMedia('(pointer: coarse)').matches
    : false;
  const useReflect = reflection && !lowPower;

  const geo = new THREE.PlaneGeometry(34, 24, 1, 1);
  geo.rotateX(-Math.PI / 2);

  const rtReflect = new THREE.WebGLRenderTarget(2, 2, {
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    depthBuffer: true,
    stencilBuffer: false,
  });
  const reflectCam = new THREE.PerspectiveCamera();
  const scratchDir = new THREE.Vector3();

  const material = new THREE.ShaderMaterial({
    vertexShader: vert,
    fragmentShader: frag,
    uniforms: {
      tScene: { value: engine.rtWorld.texture },
      tReflect: { value: rtReflect.texture },
      tNoise: { value: null },
      uRes: { value: new THREE.Vector2(1, 1) },
      uMouse: { value: new THREE.Vector2(0.5, 0.5) },
      uTime: { value: 0 },
      uWave: { value: wave },
      uRipple: { value: ripple },
      uOpacity: { value: opacity },
      uCaustics: { value: caustics },
      uHasReflect: { value: 0 },
      uInk: { value: new THREE.Vector3(tokens.ink[0], tokens.ink[1], tokens.ink[2]) },
      uCool: { value: new THREE.Vector3(tokens.cool[0], tokens.cool[1], tokens.cool[2]) },
    },
    transparent: true,
    depthTest: false,
    depthWrite: false,
  });

  const mesh = new THREE.Mesh(geo, material);
  mesh.position.set(0, level, 5);
  mesh.frustumCulled = false;
  mesh.renderOrder = 5;
  engine.overlay.add(mesh);

  const reduced = !!engine.reduceMotion;
  let reflectDirty = true;

  function renderReflection() {
    const cam = engine.camera;
    const p = cam.position;
    reflectCam.position.set(p.x, 2 * level - p.y, p.z);
    cam.getWorldDirection(scratchDir);
    const tx = p.x + scratchDir.x;
    const ty = p.y + scratchDir.y;
    const tz = p.z + scratchDir.z;
    reflectCam.up.set(0, -1, 0);
    reflectCam.lookAt(tx, 2 * level - ty, tz);
    reflectCam.fov = cam.fov;
    reflectCam.aspect = cam.aspect;
    reflectCam.near = cam.near;
    reflectCam.far = cam.far;
    reflectCam.updateProjectionMatrix();

    const r = engine.renderer;
    // The clear colour is global state (the glb-card lesson): save and restore.
    const prevTarget = r.getRenderTarget();
    const prevColor = r.getClearColor(new THREE.Color());
    const prevAlpha = r.getClearAlpha();
    r.setRenderTarget(rtReflect);
    r.clear();
    r.render(engine.world, reflectCam);
    r.setRenderTarget(prevTarget);
    r.setClearColor(prevColor, prevAlpha);
  }

  const layer = {
    name: 'water-ripples',
    label: 'Water surface',
    enabled: true,
    object: mesh,
    material,
    rtReflect,
    reflecting: useReflect,
    setEnabled(on) {
      this.enabled = !!on;
      mesh.visible = !!on;
    },
    setNoise(texture) {
      material.uniforms.tNoise.value = texture;
    },
    setCaustics(v) {
      material.uniforms.uCaustics.value = v;
    },
    setLevel(v) {
      level = v;
      mesh.position.y = v;
    },
    setWave(v) {
      material.uniforms.uWave.value = v;
    },
    setRipple(v) {
      ripple = v;
      material.uniforms.uRipple.value = reduced ? 0 : v;
    },
    setOpacity(v) {
      opacity = v;
      material.uniforms.uOpacity.value = v;
    },
    setSize(w, h) {
      const dpr = engine.renderer.getPixelRatio();
      const nw = Math.max(2, Math.floor(w * dpr * 0.5));
      const nh = Math.max(2, Math.floor(h * dpr * 0.5));
      // engine.resize() fires on every layer mount; WebGLRenderTarget.setSize
      // disposes and reallocates even when the size is identical, so only touch
      // the target when the dimensions actually change.
      if (rtReflect.width === nw && rtReflect.height === nh) return;
      rtReflect.setSize(nw, nh);
      reflectDirty = true;
    },
    update(dt, time) {
      const u = material.uniforms;
      const size = engine.renderer.getSize(new THREE.Vector2());
      u.uRes.value.set(size.x, size.y);
      u.tScene.value = engine.rtWorld.texture;
      u.uMouse.value.set(flowmap.mouse.x, flowmap.mouse.y);
      u.uTime.value = reduced ? 1.7 : time;
      u.uRipple.value = reduced ? 0 : ripple;
      mesh.position.y = level;

      if (useReflect) {
        // reduced motion: one reflection is enough — the pond is still.
        if (!reduced || reflectDirty) {
          renderReflection();
          reflectDirty = false;
        }
        u.tReflect.value = rtReflect.texture;
        u.uHasReflect.value = 1;
      } else {
        u.uHasReflect.value = 0;
      }
    },
    destroy() {
      engine.overlay.remove(mesh);
      geo.dispose();
      material.dispose();
      rtReflect.dispose();
    },
  };
  return layer;
}
