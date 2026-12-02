import * as THREE from 'three';
import { readTokens } from '../core/tokens.js';

/**
 * candle-relight — the Lumina Canvas relight pass on a depth+normal pack.
 *
 * Unlike candle-glow (an additive halo), this is a surface: it draws the pack's
 * albedo, displaces it by the depth map (7% of the frame at relief 1) and lights
 * it with one warm point light. The maths are the reference's measured values:
 *
 *   falloff    1/(0.20 + 2.55 d^2)          (1900 K beeswax, linear 1.00/0.72/0.38)
 *   flicker    1 + 0.036 N(2.4t) + 0.019 N(6.8t) + 0.095 gust N(17.5t), clamp 0.86..1.14
 *   shadows    32 fixed height-march steps, penumbra 0.020+0.24t, decay exp(-4.4t)
 *   shading    GGX (F0 0.04) + wrap SSS + crevice ambient, soft-knee -> ACES
 *
 * The pack is packer/pack.py output: albedo.webp + depth.png + normal.png +
 * meta.json. Old packs without the relight maps still mount: the shader derives
 * normals from depth.png and uses the level-5 bake as a grey-tinted albedo.
 */
export async function createCandleRelight(engine, {
  pack = 'assets/packs/demo',
  lightX = 0.38,
  lightY = 0.32,
  lightZ = 0.18,
  intensity = 1.8,
  shadow = 1.1,
  relief = 1,
  flicker = 0.6,
  speed = 1,
  roughness = 0.65,
  ambient = 0.12,
  fit = 'cover',
} = {}) {
  const loader = new THREE.TextureLoader();
  const base = /\/$/.test(pack) ? pack : `${pack}/`;
  const meta = await (await fetch(`${base}meta.json`)).json();

  const tex = async (file) => {
    const t = await loader.loadAsync(`${base}${file}`);
    t.colorSpace = THREE.NoColorSpace;
    t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
    t.needsUpdate = true;
    return t;
  };

  const albedoFile = meta.albedo || meta.packed01;
  const depthFile = meta.depthmap || meta.heightmap || 'height.png';
  const [albedo, depth] = await Promise.all([tex(albedoFile), tex(depthFile)]);
  // A pack without a normal map is still usable: the shader derives one from
  // depth. A flat 1x1 sampler keeps every texture slot bound (null is UB).
  const normal = meta.normalmap ? await tex(meta.normalmap) : flatNormal();

  const uniforms = {
    uTime: { value: 0 },
    uLight: { value: new THREE.Vector3(clamp(lightX, 0, 1), clamp(lightY, 0, 1), clamp(lightZ, 0.05, 1)) },
    uIntensity: { value: clamp(intensity, 0, 4) },
    uShadow: { value: clamp(shadow, 0, 1.5) },
    uRelief: { value: clamp(relief, 0, 2) },
    uFlicker: { value: clamp(flicker, 0, 1.5) },
    uSpeed: { value: clamp(speed, 0.2, 3) },
    uRoughness: { value: clamp(roughness, 0.15, 1) },
    uAmbient: { value: clamp(ambient, 0, 1) },
    uAspect: { value: 1 },
    uDepthTexel: { value: new THREE.Vector2(1 / 932, 1 / 932) },
    uNormalOn: { value: meta.normalmap ? 1 : 0 },
    tAlbedo: { value: albedo },
    tDepth: { value: depth },
    tNormal: { value: normal },
    uWarm: { value: new THREE.Vector3(1.0, 0.72, 0.38) },
    uAmbientTint: { value: ambientTint() },
  };

  const material = new THREE.ShaderMaterial({
    vertexShader: /* glsl */ `
      precision highp float;
      uniform sampler2D tDepth;
      uniform float uRelief;
      varying vec2 vUv;
      varying float vDepth;
      void main() {
        vUv = uv;
        // 7% of the frame at relief 1. The mesh's z scale is the view height,
        // so this local offset stays a fixed fraction at every viewport size.
        float d = texture2D(tDepth, uv).r;
        vDepth = d;
        vec3 p = position;
        p.z += d * 0.07 * uRelief;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      varying vec2 vUv;
      varying float vDepth;

      uniform sampler2D tAlbedo, tDepth, tNormal;
      uniform float uTime, uIntensity, uShadow, uRelief, uFlicker, uSpeed;
      uniform float uRoughness, uAmbient, uAspect, uNormalOn;
      uniform vec2 uDepthTexel;
      uniform vec3 uLight, uWarm, uAmbientTint;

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

      // 32 fixed height-march steps toward the light. The map and the ray are
      // both in the SAME height field units (0.17 * relief), so a fragment is
      // never inside its own occluder; the actual vertex displacement is 0.07.
      float shadowMarch(vec3 pos, vec3 Lv, float dist, float ndl) {
        if (ndl < -0.35) return 0.14;
        float hScale = 0.17 * uRelief;
        float bias = 0.0065 + 0.0055 * (1.0 - max(ndl, 0.0));
        vec2 dir = normalize(Lv.xy + vec2(1e-5));
        float marchLen = min(0.78 * dist, 0.30);
        float occ = 0.0;
        for (int i = 0; i < 32; i++) {
          float t = (float(i) + 0.5) / 32.0;
          vec2 suv = vUv + vec2(dir.x * t * marchLen / uAspect, dir.y * t * marchLen);
          float rayH = vDepth * hScale + bias + (Lv.z / dist) * (t * marchLen);
          float mapH = texture2D(tDepth, suv).r * hScale;
          float pen = 0.020 + 0.24 * t;
          occ = max(occ, smoothstep(rayH - pen, rayH + pen, mapH));
        }
        return 1.0 - clamp(occ * 0.86 * uShadow, 0.0, 0.88);
      }

      vec3 aces(vec3 x) {
        return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
      }

      void main() {
        vec3 albedo = pow(texture2D(tAlbedo, vUv).rgb, vec3(2.2));

        vec3 N;
        if (uNormalOn > 0.5) {
          vec3 nm = texture2D(tNormal, vUv).xyz * 2.0 - 1.0;
          // The plane spans 'aspect' in x and 1 in y, so a UV-space x slope is
          // shallower in world units by the aspect ratio.
          N = normalize(vec3(nm.x / max(uAspect, 1e-3), nm.y, max(nm.z, 0.05)));
        } else {
          float dx = texture2D(tDepth, vUv + vec2(uDepthTexel.x, 0.0)).r
                   - texture2D(tDepth, vUv - vec2(uDepthTexel.x, 0.0)).r;
          float dy = texture2D(tDepth, vUv + vec2(0.0, uDepthTexel.y)).r
                   - texture2D(tDepth, vUv - vec2(0.0, uDepthTexel.y)).r;
          float k = 4.0 * max(uRelief, 0.1);
          N = normalize(vec3(-dx * k, -dy * k, 1.0));
        }

        // Space: x in [0, aspect], y in [0, 1], z in frame-height units.
        float hScale = 0.17 * uRelief;
        vec3 pos = vec3(vUv.x * uAspect, vUv.y, vDepth * hScale);
        vec3 lp = vec3(uLight.x * uAspect, uLight.y, uLight.z);
        vec3 Lv = lp - pos;
        float dist = length(Lv);
        vec3 L = Lv / max(dist, 1e-4);

        float ndl = dot(N, L);
        float sh = uShadow > 0.0 ? shadowMarch(pos, Lv, dist, ndl) : 1.0;

        float flick = 1.0 + uFlicker * (
          0.036 * noise1(uTime * 2.4 * uSpeed) +
          0.019 * noise1(uTime * 6.8 * uSpeed + 13.7) +
          0.095 * noise1(uTime * 17.5 * uSpeed)
        );
        flick = clamp(flick, 0.86, 1.14);

        float att = 1.0 / (0.20 + 2.55 * dist * dist);
        vec3 V = normalize(vec3(0.0, 0.0, 1.0) - pos);
        vec3 H = normalize(L + V);
        float a = max(uRoughness * uRoughness, 0.002);
        float a2 = a * a;
        float nh = max(dot(N, H), 0.0);
        float ndv = max(dot(N, V), 1e-4);
        float ndl0 = max(ndl, 1e-4);
        float D = a2 / (3.14159265 * pow(nh * nh * (a2 - 1.0) + 1.0, 2.0));
        float kk = a * 0.5;
        float G = (ndv / (ndv * (1.0 - kk) + kk)) * (ndl0 / (ndl0 * (1.0 - kk) + kk));
        float vh = max(dot(V, H), 0.0);
        vec3 F = vec3(0.04) + 0.96 * pow(1.0 - vh, 5.0);
        vec3 spec = F * (D * G / (4.0 * ndv * ndl0));

        vec3 direct = (albedo * max(ndl, 0.0) + spec * 0.9) * uWarm * (uIntensity * flick * att * sh);
        float wrap = max((ndl + 0.18) / 1.18, 0.0);
        vec3 sss = uWarm * vec3(0.84, 0.62, 0.46) * (0.11 * wrap * sh * uIntensity * flick);
        vec3 bounce = albedo * uWarm * (1.0 / (0.42 + 1.45 * dist * dist)) * (0.18 * uIntensity * flick);
        // Crevice AO: recessed texels lose more of the ambient than raised ones.
        vec3 amb = albedo * uAmbientTint * (uAmbient * mix(0.35, 1.0, vDepth));

        vec3 col = direct + sss + bounce + amb;
        // Soft knee 0.76, then the reference's ACES -> sRGB. The engine writes
        // linear values with no encoding pass, so the sRGB encode is ours.
        vec3 over = max(col - 0.76, 0.0);
        col = min(col, vec3(0.76)) + over / (1.0 + 0.35 * over / 0.24);
        col = aces(col);
        gl_FragColor = vec4(pow(col, vec3(1.0 / 2.2)), 1.0);
      }
    `,
    uniforms,
    side: THREE.DoubleSide,
  });

  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1, 160, 160), material);
  mesh.frustumCulled = false;
  engine.world.add(mesh);

  const light = uniforms.uLight.value.clone();
  const baseLight = light.clone();
  let viewH = 8;

  function place(width, height, aspect) {
    viewH = 2 * Math.tan((engine.camera.fov * Math.PI) / 360) * engine.camera.position.z;
    const viewW = viewH * aspect;
    const imgAspect = meta.aspect || 1;
    let w = viewW;
    let h = w / imgAspect;
    if (fit === 'contain') {
      if (h > viewH) { h = viewH; w = h * imgAspect; }
    } else if (h < viewH) {
      h = viewH; w = h * imgAspect;
    }
    // z scale = view height, so the vertex shader's 0.07 * relief is 7% of
    // the frame at relief 1 (the reference's 0.14 on a 2-unit canvas).
    mesh.scale.set(w * 1.02, h * 1.02, viewH);
  }

  const layer = {
    name: 'candle-relight',
    label: 'Candle relight',
    enabled: true,
    uniforms,
    update(dt, time) {
      const t = engine.reduceMotion ? 0.75 : time;
      uniforms.uTime.value = t;
      // The reference's measured sway, gated by the flicker amount.
      const st = t * uniforms.uSpeed.value;
      const amt = uniforms.uFlicker.value * 0.6;
      light.x = clamp(baseLight.x + amt * (0.014 * noise1(st * 1.95) + 0.0045 * Math.sin(4.35 * st)), 0, 1);
      light.y = clamp(baseLight.y + amt * (0.010 * noise1(st * 2.35) + 0.0032 * Math.cos(3.65 * st)), 0, 1);
      light.z = baseLight.z;
      uniforms.uLight.value.copy(light);
      uniforms.uAspect.value = (engine.canvas.clientWidth || 1) / Math.max(1, engine.canvas.clientHeight || 1);
    },
    setSize(w, h, camera) {
      place(w, h, camera.aspect);
      uniforms.uAspect.value = camera.aspect;
      uniforms.uDepthTexel.value.set(1 / (depth.image.width || 932), 1 / (depth.image.height || 932));
    },
    setLightX(v) { baseLight.x = clamp(v, 0, 1); },
    setLightY(v) { baseLight.y = clamp(v, 0, 1); },
    setLightZ(v) { baseLight.z = clamp(v, 0.05, 1); },
    setIntensity(v) { uniforms.uIntensity.value = clamp(v, 0, 4); },
    setShadow(v) { uniforms.uShadow.value = clamp(v, 0, 1.5); },
    setRelief(v) { uniforms.uRelief.value = clamp(v, 0, 2); },
    setFlicker(v) { uniforms.uFlicker.value = clamp(v, 0, 1.5); },
    setSpeed(v) { uniforms.uSpeed.value = clamp(v, 0.2, 3); },
    setRoughness(v) { uniforms.uRoughness.value = clamp(v, 0.15, 1); },
    setAmbient(v) { uniforms.uAmbient.value = clamp(v, 0, 1); },
    setEnabled(v) {
      layer.enabled = v;
      mesh.visible = v;
    },
    destroy() {
      engine.world.remove(mesh);
      mesh.geometry.dispose();
      material.dispose();
      albedo.dispose();
      depth.dispose();
      normal.dispose();
    },
  };

  place(engine.canvas.clientWidth || 1, engine.canvas.clientHeight || 1, engine.camera.aspect);
  uniforms.uDepthTexel.value.set(1 / (depth.image.width || 932), 1 / (depth.image.height || 932));
  return layer;
}

function ambientTint() {
  const t = readTokens();
  const a = t.accent || [1, 0.8, 0.5];
  // A dim cool room; a nudge of the page accent keeps it from reading grey.
  return new THREE.Vector3(
    0.46 * 0.82 + a[0] * 0.18,
    0.52 * 0.82 + a[1] * 0.18,
    0.62 * 0.82 + a[2] * 0.18
  );
}

function flatNormal() {
  const t = new THREE.DataTexture(new Uint8Array([128, 128, 255, 255]), 1, 1);
  t.colorSpace = THREE.NoColorSpace;
  t.needsUpdate = true;
  return t;
}

function hash11(p) {
  p = (p * 0.1031) % 1;
  p *= p + 33.33;
  p *= p + p;
  return p % 1;
}

function noise1(x) {
  const i = Math.floor(x);
  const f = x - i;
  const u = f * f * (3 - 2 * f);
  return hash11(i) * (1 - u) + hash11(i + 1) * u;
}

function clamp(v, lo, hi) {
  return Math.min(hi, Math.max(lo, Number(v) || 0));
}
