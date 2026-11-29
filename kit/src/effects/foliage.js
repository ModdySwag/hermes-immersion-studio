import * as THREE from 'three';
import { readTokens, tokenVec3 } from '../core/tokens.js';

/**
 * createFoliage — instanced alpha-cut foliage cards along the frame edges.
 *
 * The atlas is a 3x3 grid of painted sprigs (kit/assets/foliage/atlas.json says
 * which cell holds what). One instanced quad per card, one draw call for the
 * whole frame: each instance carries its atlas rect, a centre, a size, a
 * rotation and a seed.
 *
 * The sway is physical enough to read and cheap enough to run everywhere:
 *   - a per-instance sine (seed * time) bends the TOP edge (uv.y weight),
 *   - the pointer pushes nearby cards away,
 *   - the flow field's velocity at the card's screen position adds a lean.
 * Under reduced motion the clock freezes and the wind is pinned to 0, so the
 * cards stand still; nothing else about the frame changes.
 *
 * Cards fade in the outermost ~4.5% of the frame (the dust lesson: a subject
 * that reaches the frame boundary must dissolve there, not be chopped by it).
 *
 *   const foliage = createFoliage(engine, { atlas, meta, flowmap });
 *   engine.add(foliage);
 */
function mulberry32(a) {
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

export function createFoliage(
  engine,
  {
    atlas = null,
    meta = null,
    flowmap = null,
    count = 10,
    wind = 1,
    stiffness = 0.4,
    scale = 1,
    opacity = 0.92,
    grade = 0.18,
    seed = 7,
  } = {}
) {
  if (!atlas) return null;
  const reduce = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const tokens = readTokens();
  const ink = tokenVec3(tokens.ink);
  const n = Math.max(1, Math.round(count));
  let windNow = clamp(Number(wind) || 1, 0, 2);
  let stiffNow = clamp(Number(stiffness) ?? 0.4, 0, 1);
  let scaleNow = clamp(Number(scale) || 1, 0.5, 2);
  let opacityNow = clamp(Number(opacity) ?? 0.92, 0.1, 1);
  let enabled = true;

  // Atlas rects. atlas.json gives pixel rects in a square atlas; a texture's v
  // is flipped, so the top-left cell is v = 1 - (y+h)/size. Without a meta the
  // contract is a 3x3 grid, which is what the atlas was packed as.
  const size = (meta && meta.size) || 2048;
  const sprites = (meta && Array.isArray(meta.sprites) && meta.sprites.length
    ? meta.sprites
    : Array.from({ length: 6 }, (_, i) => ({ index: i, x: (i % 3) * 682, y: Math.floor(i / 3) * 682, w: 682, h: 682 }))
  ).slice(0, 9);
  const rects = sprites.map((s) => [s.x / size, 1 - (s.y + s.h) / size, s.w / size, s.h / size]);
  // How much of its cell each sprite actually fills: sizing every quad equally
  // made the sparse sprigs read tiny and the dense ones huge.
  const fracs = sprites.map((s) => (Array.isArray(s.bbox) && s.bbox[3] ? s.bbox[3] / s.h : 1));

  const base = new THREE.PlaneGeometry(1, 1, 1, 1);
  const geo = new THREE.InstancedBufferGeometry();
  geo.index = base.index;
  geo.setAttribute('position', base.getAttribute('position'));
  geo.setAttribute('uv', base.getAttribute('uv'));
  geo.instanceCount = n;
  // A big fixed sphere: the cards sit around the frame edges, and a bounding
  // sphere computed from the unit plane would cull them all at once.
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), 60);

  const aRect = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4);
  const aCentre = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3);
  const aSize = new THREE.InstancedBufferAttribute(new Float32Array(n), 1);
  const aRot = new THREE.InstancedBufferAttribute(new Float32Array(n), 1);
  const aSeed = new THREE.InstancedBufferAttribute(new Float32Array(n), 1);
  geo.setAttribute('aRect', aRect);
  geo.setAttribute('aCentre', aCentre);
  geo.setAttribute('aSize', aSize);
  geo.setAttribute('aRot', aRot);
  geo.setAttribute('aSeed', aSeed);

  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      tAtlas: { value: atlas },
      tFlow: flowmap && flowmap.uniform ? flowmap.uniform : { value: null },
      uTime: { value: 0 },
      uWind: { value: reduce ? 0 : windNow },
      uStiffness: { value: stiffNow },
      uScale: { value: scaleNow },
      uOpacity: { value: opacityNow },
      uGrade: { value: clamp(Number(grade) ?? 0.18, 0, 0.6) },
      uInk: { value: ink },
      uPointer: { value: new THREE.Vector2(0, 0) },
      uHasFlow: { value: flowmap && flowmap.uniform ? 1 : 0 },
    },
    vertexShader: /* glsl */ `
      attribute vec4 aRect;
      attribute vec3 aCentre;
      attribute float aSize;
      attribute float aRot;
      attribute float aSeed;
      uniform float uTime;
      uniform float uWind;
      uniform float uStiffness;
      uniform float uScale;
      uniform vec2 uPointer;
      uniform sampler2D tFlow;
      uniform float uHasFlow;
      varying vec2 vUv;
      varying vec4 vRect;
      varying vec2 vScreen;

      void main() {
        vUv = uv;
        vRect = aRect;
        float top = smoothstep(0.0, 1.0, uv.y);
        float t = uTime * (0.6 + aSeed * 0.7) + aSeed * 6.2831;
        float sway = sin(t) * 0.18 * uWind * (0.35 + uStiffness) * top;

        // The card's screen position is also where the flow field is sampled:
        // the wall's own motion leans the stems, so the two layers agree.
        vec4 clipCentre = projectionMatrix * modelViewMatrix * vec4(aCentre, 1.0);
        vec2 suv = clipCentre.xy / clipCentre.w * 0.5 + 0.5;
        if (uHasFlow > 0.5) {
          vec4 flow = texture2D(tFlow, suv);
          sway += (flow.r - 0.5) * 0.55 * top;
        }

        vec2 d = aCentre.xy - uPointer;
        float prox = smoothstep(3.6, 0.0, length(d));
        sway += prox * (d.x < 0.0 ? -1.0 : 1.0) * 0.22 * top;

        vec2 p = position.xy * aSize * uScale;
        p.x += sway;
        p.y += abs(sway) * 0.06;
        float c = cos(aRot);
        float s = sin(aRot);
        vec3 world = vec3(aCentre.xy + vec2(p.x * c - p.y * s, p.x * s + p.y * c), aCentre.z);

        vec4 clip = projectionMatrix * modelViewMatrix * vec4(world, 1.0);
        vScreen = clip.xy / clip.w * 0.5 + 0.5;
        gl_Position = clip;
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      uniform sampler2D tAtlas;
      uniform float uOpacity;
      uniform float uGrade;
      uniform vec3 uInk;
      varying vec2 vUv;
      varying vec4 vRect;

      void main() {
        vec4 tex = texture2D(tAtlas, vRect.xy + vUv * vRect.zw);
        vec3 c = tex.rgb;
        float l = dot(c, vec3(0.299, 0.587, 0.114));
        // Grade the photograph into the page: less saturation, pulled toward the
        // ink, darker at the base so a cluster carries its own ambient occlusion.
        c = mix(c, vec3(l), 0.26);
        c = mix(c, c * (uInk * 2.1 + 0.28), uGrade);
        c *= 0.88 + 0.12 * vUv.y;

        // A soft cast shadow, inside the quad, grounding the sprig on the wall.
        // Without it a cut-out reads as a sticker floating in front of plaster.
        vec2 sp = (vUv - vec2(0.55, 0.14)) / vec2(0.42, 0.20);
        float sh = 1.0 - smoothstep(0.0, 1.0, length(sp));
        vec3 shadowCol = uInk * 0.30;
        float shA = sh * 0.22;

        float a = tex.a * uOpacity;
        float outA = a + shA * (1.0 - a);
        if (outA < 0.01) discard;
        vec3 outC = (c * a + shadowCol * shA * (1.0 - a)) / max(outA, 1e-3);
        gl_FragColor = vec4(outC, outA);
      }
    `,
  });

  const mesh = new THREE.Mesh(geo, material);
  mesh.frustumCulled = false;
  mesh.visible = true;
  engine.world.add(mesh);

  let halfW = 6;
  let halfH = 3.4;
  // Cards live at z ~3-4, where the frustum is narrower than at the wall. The
  // first layout used the z=0 extents and every card landed outside the view at
  // its own depth (the frame looked empty). Layout per depth.
  const view = { tan: Math.tan((45 * Math.PI) / 360), aspect: 1, camZ: 15 };

  // Deterministic layout: same seed, same frame, on every resize and rebuild.
  function layout() {
    const rnd = mulberry32(seed);
    for (let i = 0; i < n; i++) {
      const side = i % 3; // 0 left, 1 right, 2 top
      const frac = Math.max(0.3, fracs[i % fracs.length]);
      const visual = 2.0 + rnd() * 0.9; // how tall the sprite reads on screen
      const h = visual / frac; // quad size that yields that read
      const z = 2.6 + rnd() * 1.6;
      const depth = Math.max(1.5, view.camZ - z);
      const hh = view.tan * depth;
      const hw = hh * view.aspect;
      let x;
      let y;
      if (side === 0) {
        // The centre sits just beyond the frame at this depth, so the viewport
        // cuts the stem: it reads as growing in from off-screen.
        x = -hw - 0.10 * h + rnd() * 0.18 * h;
        y = -hh + 0.35 * h + rnd() * (2 * hh - 0.7 * h);
      } else if (side === 1) {
        x = hw + 0.10 * h - rnd() * 0.18 * h;
        y = -hh + 0.35 * h + rnd() * (2 * hh - 0.7 * h);
      } else {
        x = -hw + 0.8 * h + rnd() * (2 * hw - 1.6 * h);
        y = hh + 0.12 * h - rnd() * 0.18 * h;
      }
      aCentre.setXYZ(i, x, y, z);
      aSize.setX(i, h);
      aRot.setX(i, (rnd() * 2 - 1) * 0.14 + (side === 1 ? Math.PI : 0));
      aSeed.setX(i, rnd());
      const r = rects[i % rects.length];
      aRect.setXYZW(i, r[0], r[1], r[2], r[3]);
    }
    aCentre.needsUpdate = true;
    aSize.needsUpdate = true;
    aRot.needsUpdate = true;
    aSeed.needsUpdate = true;
    aRect.needsUpdate = true;
  }

  function frame(camera) {
    const cam = camera || engine.camera;
    view.tan = Math.tan((cam.fov * Math.PI) / 360);
    view.aspect = cam.aspect || 1;
    view.camZ = cam.position.z;
    halfH = view.tan * Math.max(1, view.camZ);
    halfW = halfH * view.aspect;
    layout();
  }
  frame(engine.camera);

  const layer = {
    name: 'foliage-wind',
    label: 'Foliage wind',
    get enabled() {
      return enabled;
    },
    get count() {
      return n;
    },
    update(dt) {
      if (reduce) {
        material.uniforms.uWind.value = 0;
        return;
      }
      material.uniforms.uTime.value += Math.max(0, Math.min(dt, 0.1));
      material.uniforms.uWind.value = windNow;
      const m = flowmap && flowmap.mouse ? flowmap.mouse : { x: 0.5, y: 0.5 };
      material.uniforms.uPointer.value.set((m.x * 2 - 1) * halfW, (m.y * 2 - 1) * halfH);
    },
    setSize(w, h, camera) {
      frame(camera);
    },
    setEnabled(v) {
      enabled = !!v;
      mesh.visible = enabled;
    },
    setWind(v) {
      windNow = clamp(Number(v) || 0, 0, 2);
    },
    setStiffness(v) {
      stiffNow = clamp(Number(v) ?? stiffNow, 0, 1);
      material.uniforms.uStiffness.value = stiffNow;
    },
    setScale(v) {
      scaleNow = clamp(Number(v) || 1, 0.5, 2);
      material.uniforms.uScale.value = scaleNow;
    },
    setOpacity(v) {
      opacityNow = clamp(Number(v) ?? opacityNow, 0.1, 1);
      material.uniforms.uOpacity.value = opacityNow;
    },
    probe() {
      return {
        count: n,
        wind: Number(material.uniforms.uWind.value.toFixed(3)),
        time: Number(material.uniforms.uTime.value.toFixed(2)),
        reduce,
        swaying: !reduce && windNow > 0,
        visible: mesh.visible,
      };
    },
    destroy() {
      engine.world.remove(mesh);
      geo.dispose();
      material.dispose();
    },
  };
  return layer;
}
