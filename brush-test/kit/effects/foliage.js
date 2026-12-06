import * as THREE from 'three';
import { readTokens, tokenVec3 } from '../core/tokens.js';

/**
 * createFoliage — instanced alpha-cut foliage cards along the frame edges.
 *
 * The atlas is a 3x3 grid of painted sprigs (kit/assets/foliage/atlas.json says
 * which cell holds what). One instanced quad per card, one draw call for the
 * whole frame: each instance carries its atlas rect, a centre, a size, a
 * rotation, an anchor and a seed.
 *
 * Motion is anchored, not global: a card knows which frame edge it grows out
 * of, and only the free end travels. A card hanging from the top pivots at the
 * top edge; a card entering from the left pivots at the left edge. The sway is
 * two sine bands plus a slow gust, so it does not read as one pendulum; `speed`
 * and `smoothness` are the two controls a designer actually reaches for.
 *
 * Look: the photographs are graded into the page's palette (`tint`, `grade`),
 * the frame edge dissolves the last few percent of every card, and a second
 * instanced pass lays the plant's own silhouette on the wall as a soft leaf
 * shadow. Those three together are what stop a cut-out reading as a sticker.
 *
 * Placement honours a safe area (the studio's panels and bar), so the
 * composition is visible while editing and returns to the true frame edges in
 * preview and on the built page. `offsetX/offsetY` move the whole planting;
 * `layout` carries per-card drags made in the studio.
 *
 * Reduced motion: the clock freezes and the wind is pinned to 0. The composed
 * frame still renders; nothing about the layer's own clock runs.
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

/** "#1f6f6f" | [r,g,b] | null (palette ink) -> THREE.Color */
function tintOf(raw, tokens) {
  if (Array.isArray(raw) && raw.length >= 3) {
    return new THREE.Color(Number(raw[0]) || 0, Number(raw[1]) || 0, Number(raw[2]) || 0);
  }
  if (typeof raw === 'string' && raw.trim()) {
    const c = new THREE.Color();
    try {
      c.set(raw.trim());
      return c;
    } catch {
      /* fall through to the palette */
    }
  }
  return new THREE.Color(tokens.ink[0], tokens.ink[1], tokens.ink[2]);
}

// One vertex shader for the plants and their shadows: #ifdef PASS_SHADOW adds
// the small world offset that turns the same silhouette into a cast shadow.
const foliageVert = /* glsl */ `
  attribute vec4 aRect;
  attribute vec3 aCentre;
  attribute float aSize;
  attribute float aRot;
  attribute float aSeed;
  attribute float aPhase;
  attribute float aAnchor;   // 0 left, 1 right, 2 top
  attribute vec2 aSpan;      // frame half-extents at this card's depth
  attribute vec2 aOffset;    // per-card drag, in span units

  uniform float uTime;
  uniform float uWind;
  uniform float uStiffness;
  uniform float uSpeed;
  uniform float uSmooth;
  uniform float uScale;
  uniform vec2 uPointer;     // -1..1, eased in JS
  uniform vec2 uOffset;      // whole-planting move, in span units
  uniform vec2 uShadowShift; // world offset per unit of card size
  uniform sampler2D tFlow;
  uniform float uHasFlow;

  varying vec2 vUv;
  varying vec4 vRect;
  varying vec2 vScreen;

  void main() {
    vUv = uv;
    vRect = aRect;

    vec2 span = max(aSpan, vec2(1e-4));
    vec2 centre = aCentre.xy + (aOffset + uOffset) * span;

    // The free end travels; the edge the card grows out of is the pivot.
    float w;
    vec2 dir;
    if (aAnchor > 1.5) {
      w = 1.0 - uv.y;
      dir = vec2(1.0, 0.30);
    } else if (aAnchor > 0.5) {
      w = 1.0 - uv.x;
      dir = vec2(0.22, 1.0);
    } else {
      w = uv.x;
      dir = vec2(0.22, 1.0);
    }
    // A stiff stem bends close to the tip only.
    w = pow(smoothstep(0.0, 1.0, w), 1.0 + uStiffness * 1.5);

    // Two bands plus a gust. One sine reads mechanical; the fast band is what
    // "smooth" removes, leaving a long, eased drift.
    float t = uTime * uSpeed * (0.55 + aSeed * 0.55) + aPhase;
    float flutter = 1.0 - 0.8 * uSmooth;
    float s = sin(t) * 0.68 + sin(t * 2.17 + aPhase * 2.7) * 0.32 * flutter;
    s += sin(t * 0.29 + aPhase * 0.6) * 0.35;

    // The flow field leans the whole planting; sampled where the card sits.
    vec4 clipC = projectionMatrix * modelViewMatrix * vec4(centre, aCentre.z, 1.0);
    vec2 suv = clipC.xy / max(clipC.w, 1e-4) * 0.5 + 0.5;
    if (uHasFlow > 0.5) {
      vec4 flow = texture2D(tFlow, suv);
      // The flow lean is part of the animation: speed 0 has to mean still.
      s += (flow.r - 0.5) * 0.6 * clamp(uSpeed, 0.0, 1.0);
    }

    float amp = uWind * (1.0 - 0.55 * uStiffness) * aSize * 0.075 * w;
    vec2 p = position.xy * aSize * uScale;
    p += dir * (s * amp);

    // Pointer: push the free end away. uPointer is eased in JS, so this
    // breathes instead of snapping with every pointer sample.
    vec2 nd = (centre - uPointer * span) / span;
    float prox = smoothstep(0.35, 0.0, length(nd));
    p += normalize(nd + vec2(1e-4)) * prox * 0.18 * aSize * w;

    float c = cos(aRot);
    float sn = sin(aRot);
    vec2 local = vec2(p.x * c - p.y * sn, p.x * sn + p.y * c);
    vec3 world = vec3(centre + local, aCentre.z);

    #ifdef PASS_SHADOW
      world.xy += uShadowShift * aSize * uScale;
    #endif

    vec4 clip = projectionMatrix * modelViewMatrix * vec4(world, 1.0);
    vScreen = clip.xy / clip.w * 0.5 + 0.5;
    gl_Position = clip;
  }
`;

const foliageFrag = /* glsl */ `
  precision highp float;
  uniform sampler2D tAtlas;
  uniform float uOpacity;
  uniform float uGrade;
  uniform float uEdge;
  uniform vec3 uTint;
  varying vec2 vUv;
  varying vec4 vRect;
  varying vec2 vScreen;

  void main() {
    vec4 tex = texture2D(tAtlas, vRect.xy + vUv * vRect.zw);
    float a = tex.a;
    if (a < 0.004) discard;

    vec3 c = tex.rgb;
    float l = dot(c, vec3(0.299, 0.587, 0.114));

    // Grade the photograph into the wall: the tint is a single hue, so mixing
    // toward it both desaturates and re-lights the plant in the page palette.
    vec3 tinted = uTint * (0.55 + 0.85 * l);
    c = mix(c, tinted, uGrade);
    c *= 0.94;

    // A subject that reaches the frame boundary must dissolve there, not be
    // chopped by it. Same width as the documented 4.5%.
    float e = min(min(vScreen.x, 1.0 - vScreen.x), min(vScreen.y, 1.0 - vScreen.y));
    float edgeA = smoothstep(0.0, uEdge, e);

    float outA = a * uOpacity * edgeA;
    if (outA < 0.004) discard;
    gl_FragColor = vec4(c, outA);
  }
`;

const shadowFrag = /* glsl */ `
  precision highp float;
  uniform sampler2D tAtlas;
  uniform float uOpacity;
  uniform float uEdge;
  uniform float uShade;
  uniform vec3 uInk;
  varying vec2 vUv;
  varying vec4 vRect;
  varying vec2 vScreen;

  void main() {
    // Blur the silhouette so the shadow reads as light across plaster, not a
    // second cut-out. Five taps at 1.6% of the cell is ~5 px on screen.
    vec2 uv = vRect.xy + vUv * vRect.zw;
    vec2 o = vRect.zw * 0.016;
    float a = texture2D(tAtlas, uv).a * 0.30;
    a += texture2D(tAtlas, uv + vec2(o.x, 0.0)).a * 0.18;
    a += texture2D(tAtlas, uv - vec2(o.x, 0.0)).a * 0.18;
    a += texture2D(tAtlas, uv + vec2(0.0, o.y)).a * 0.17;
    a += texture2D(tAtlas, uv - vec2(0.0, o.y)).a * 0.17;

    float e = min(min(vScreen.x, 1.0 - vScreen.x), min(vScreen.y, 1.0 - vScreen.y));
    float edgeA = smoothstep(0.0, uEdge, e);

    float outA = a * uShade * uOpacity * 0.55 * edgeA;
    if (outA < 0.004) discard;
    gl_FragColor = vec4(mix(vec3(0.035, 0.045, 0.04), uInk * 0.24, 0.55), outA);
  }
`;

export function createFoliage(
  engine,
  {
    atlas = null,
    meta = null,
    flowmap = null,
    count = 10,
    wind = 1,
    stiffness = 0.4,
    speed = 1,
    smooth = 0.6,
    reach = 0.38,
    scale = 1,
    opacity = 0.92,
    tint = null,
    grade = 0.45,
    shade = 0.55,
    edge = 0.045,
    offsetX = 0,
    offsetY = 0,
    seed = 7,
    safe = null,
    layout = null,
  } = {}
) {
  if (!atlas) return null;
  const reduce = !!(engine.reduceMotion ?? (typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches));
  const tokens = readTokens();
  const ink = tokenVec3(tokens.ink);
  const n = Math.max(1, Math.round(count));

  let windNow = clamp(Number.isFinite(Number(wind)) ? Number(wind) : 1, 0, 2);
  let stiffNow = clamp(Number.isFinite(Number(stiffness)) ? Number(stiffness) : 0.4, 0, 1);
  let speedNow = clamp(Number.isFinite(Number(speed)) ? Number(speed) : 1, 0, 3);
  let smoothNow = clamp(Number.isFinite(Number(smooth)) ? Number(smooth) : 0.6, 0, 1);
  let reachNow = clamp(Number.isFinite(Number(reach)) ? Number(reach) : 0.38, 0.05, 0.85);
  let scaleNow = clamp(Number.isFinite(Number(scale)) ? Number(scale) : 1, 0.5, 2);
  let opacityNow = clamp(Number.isFinite(Number(opacity)) ? Number(opacity) : 0.92, 0.05, 1);
  let gradeNow = clamp(Number.isFinite(Number(grade)) ? Number(grade) : 0.45, 0, 1);
  let shadeNow = clamp(Number.isFinite(Number(shade)) ? Number(shade) : 0.55, 0, 1);
  let edgeNow = clamp(Number.isFinite(Number(edge)) ? Number(edge) : 0.045, 0, 0.2);
  let offX = clamp(Number.isFinite(Number(offsetX)) ? Number(offsetX) : 0, -1.5, 1.5);
  let offY = clamp(Number.isFinite(Number(offsetY)) ? Number(offsetY) : 0, -1.5, 1.5);
  let tintNow = tintOf(tint, tokens);
  let enabled = true;

  // Safe area in CSS pixels: the studio's panels/bar. Zero on a built page.
  const safeNow = { left: 0, right: 0, top: 0, bottom: 0 };
  if (safe && typeof safe === 'object') {
    for (const k of ['left', 'right', 'top', 'bottom']) {
      safeNow[k] = Math.max(0, Number(safe[k]) || 0);
    }
  }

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
  const aPhase = new THREE.InstancedBufferAttribute(new Float32Array(n), 1);
  const aAnchor = new THREE.InstancedBufferAttribute(new Float32Array(n), 1);
  const aSpan = new THREE.InstancedBufferAttribute(new Float32Array(n * 2), 2);
  const aOffset = new THREE.InstancedBufferAttribute(new Float32Array(n * 2), 2);
  geo.setAttribute('aRect', aRect);
  geo.setAttribute('aCentre', aCentre);
  geo.setAttribute('aSize', aSize);
  geo.setAttribute('aRot', aRot);
  geo.setAttribute('aSeed', aSeed);
  geo.setAttribute('aPhase', aPhase);
  geo.setAttribute('aAnchor', aAnchor);
  geo.setAttribute('aSpan', aSpan);
  geo.setAttribute('aOffset', aOffset);

  const sharedUniforms = () => ({
    tAtlas: { value: atlas },
    tFlow: { value: flowmap && flowmap.uniform ? flowmap.uniform : null },
    uTime: { value: 0 },
    uWind: { value: reduce ? 0 : windNow },
    uStiffness: { value: stiffNow },
    uSpeed: { value: speedNow },
    uSmooth: { value: smoothNow },
    uScale: { value: scaleNow },
    uPointer: { value: new THREE.Vector2(0, 0) },
    uOffset: { value: new THREE.Vector2(offX, offY) },
    uShadowShift: { value: new THREE.Vector2(0.045, -0.055) },
    uHasFlow: { value: flowmap && flowmap.uniform ? 1 : 0 },
  });

  const plantUniforms = {
    ...sharedUniforms(),
    uOpacity: { value: opacityNow },
    uGrade: { value: gradeNow },
    uEdge: { value: edgeNow },
    uTint: { value: tintNow.clone() },
  };

  const plantMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: plantUniforms,
    vertexShader: foliageVert,
    fragmentShader: foliageFrag,
  });

  const shadowUniforms = {
    ...sharedUniforms(),
    uOpacity: { value: opacityNow },
    uEdge: { value: edgeNow },
    uShade: { value: shadeNow },
    uInk: { value: ink },
  };

  const shadowMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    defines: { PASS_SHADOW: 1 },
    uniforms: shadowUniforms,
    vertexShader: foliageVert,
    fragmentShader: shadowFrag,
  });

  const plant = new THREE.Mesh(geo, plantMat);
  plant.frustumCulled = false;
  plant.renderOrder = 3;
  engine.world.add(plant);

  const shadow = new THREE.Mesh(geo, shadowMat);
  shadow.frustumCulled = false;
  shadow.renderOrder = 2; // behind the plants; both depthWrite:false
  engine.world.add(shadow);

  // --- layout ---------------------------------------------------------------
  const view = { tan: Math.tan((30 * Math.PI) / 360), aspect: 1, camZ: 15 };
  const cards = []; // { x, y, z, h, spanX, spanY, side } — read by probe/pick
  const offsets = new Float32Array(n * 2); // per-card drag, in span units

  function applyLayoutOption(raw) {
    if (!Array.isArray(raw)) return;
    for (let i = 0; i < n && i < raw.length; i++) {
      const o = raw[i];
      if (Array.isArray(o) && o.length >= 2) {
        offsets[i * 2] = clamp(Number(o[0]) || 0, -1.5, 1.5);
        offsets[i * 2 + 1] = clamp(Number(o[1]) || 0, -1.5, 1.5);
      }
    }
    aOffset.array.set(offsets);
    aOffset.needsUpdate = true;
  }
  applyLayoutOption(layout);

  // Balanced frame: with 10 cards, 3 per side and 4 along the top. Positions
  // are stratified along each edge (not random), so no two sprigs stack in the
  // same place; jitter and depth keep the row from reading as a fence.
  const sides = [];
  {
    const per = Math.max(1, Math.floor(n / 3));
    const extra = n - per * 3;
    for (let k = 0; k < per; k++) sides.push(0);
    for (let k = 0; k < per; k++) sides.push(1);
    for (let k = 0; k < per + extra; k++) sides.push(2);
  }

  function layout() {
    const rnd = mulberry32(seed);
    const W = view.w || (typeof innerWidth === 'number' ? innerWidth : 1440);
    const H = view.h || (typeof innerHeight === 'number' ? innerHeight : 900);
    const aspect = view.aspect || W / Math.max(1, H);
    const tan = view.tan;
    let li = 0;
    let ri = 0;
    let ti = 0;
    const counts = sides.reduce((a, s) => ((a[s] = (a[s] || 0) + 1), a), {});

    for (let i = 0; i < n; i++) {
      const side = sides[i];
      const k = side === 0 ? li++ : side === 1 ? ri++ : ti++;
      const per = counts[side] || 1;
      const t = per > 1 ? (k + 0.5) / per : 0.5;

      const frac = Math.max(0.3, fracs[i % fracs.length]);
      // Bigger clusters at the corners, smaller along the middle: a frame that
      // reads as planted, not wallpapered.
      const corner = 0.9 + 0.22 * Math.abs(t * 2 - 1);
      const visual = ((side === 2 ? 1.55 : 2.0) + rnd() * (side === 2 ? 0.65 : 0.8)) * corner;
      const h = visual / frac;
      const z = 2.6 + rnd() * 1.8;
      const depth = Math.max(1.5, view.camZ - z);
      const hh = tan * depth;
      const hw = hh * aspect;

      // Safe area at this card's depth: the studio's chrome, in world units.
      const safeX = (px) => (px / Math.max(1, W)) * 2 * hw;
      const safeY = (px) => (px / Math.max(1, H)) * 2 * hh;
      const edgeL = -hw + safeX(safeNow.left);
      const edgeR = hw - safeX(safeNow.right);
      const edgeT = hh - safeY(safeNow.top);
      const edgeB = -hh + safeY(safeNow.bottom);

      let x;
      let y;
      if (side === 0) {
        x = edgeL - (0.5 - reachNow) * h;
        y = edgeB + 0.35 * h + (t + (rnd() - 0.5) * (0.7 / per)) * (edgeT - edgeB - 0.7 * h);
      } else if (side === 1) {
        x = edgeR + (0.5 - reachNow) * h;
        y = edgeB + 0.35 * h + (t + (rnd() - 0.5) * (0.7 / per)) * (edgeT - edgeB - 0.7 * h);
      } else {
        // The top row spans the safe width; the outer cards run under the
        // corners so the planting wraps the frame instead of stopping short.
        x = edgeL + (t + (rnd() - 0.5) * (0.24 / per)) * (edgeR - edgeL);
        y = edgeT + (0.5 - reachNow) * h;
      }

      const rot = (rnd() * 2 - 1) * (side === 2 ? 0.09 : 0.13);
      const phase = rnd() * Math.PI * 2;
      const sd = rnd();
      const r = rects[i % rects.length];

      aCentre.array.set([x, y, z], i * 3);
      aSize.array[i] = h;
      aRot.array[i] = rot;
      aSeed.array[i] = sd;
      aPhase.array[i] = phase;
      aAnchor.array[i] = side;
      aSpan.array.set([hw, hh], i * 2);
      aRect.array.set(r, i * 4);

      cards[i] = { x, y, z, h, spanX: hw, spanY: hh, side };
    }

    for (const a of [aCentre, aSize, aRot, aSeed, aPhase, aAnchor, aSpan, aRect]) a.needsUpdate = true;
  }

  function frame(camera, w, h) {
    const cam = camera || engine.camera;
    view.tan = Math.tan((cam.fov * Math.PI) / 360);
    view.aspect = cam.aspect || 1;
    view.camZ = cam.position.z;
    // The canvas, not the window: in the studio shell the canvas is a grid cell.
    const cw = w || (engine.canvas ? engine.canvas.clientWidth : 0) || (typeof innerWidth === 'number' ? innerWidth : 1440);
    const ch = h || (engine.canvas ? engine.canvas.clientHeight : 0) || (typeof innerHeight === 'number' ? innerHeight : 900);
    view.w = cw;
    view.h = ch;
    layout();
  }

  function syncVisibility() {
    const on = enabled && shadowUniforms.uShade.value > 0.001;
    shadow.visible = on;
    plant.visible = enabled;
  }

  // --- clock / pointer ------------------------------------------------------
  const pointerNow = new THREE.Vector2(0, 0);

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
    cards,
    update(dt) {
      if (reduce) {
        plantUniforms.uWind.value = 0;
        shadowUniforms.uWind.value = 0;
        return;
      }
      const d = Math.max(0, Math.min(dt, 0.1));
      plantUniforms.uTime.value += d;
      shadowUniforms.uTime.value = plantUniforms.uTime.value;
      plantUniforms.uWind.value = windNow;
      shadowUniforms.uWind.value = windNow;

      // Ease the pointer: a raw pointer is a step function, and stepping the
      // shader push is what made the old cards twitch.
      const m = flowmap && flowmap.mouse ? flowmap.mouse : { x: 0.5, y: 0.5 };
      const tx = (m.x * 2 - 1);
      const ty = (m.y * 2 - 1);
      const k = 1 - Math.exp(-d * (2.5 + 2.5 * (1 - smoothNow)));
      pointerNow.x += (tx - pointerNow.x) * k;
      pointerNow.y += (ty - pointerNow.y) * k;
      plantUniforms.uPointer.value.copy(pointerNow);
      shadowUniforms.uPointer.value.copy(pointerNow);
    },
    setSize(w, h, camera) {
      frame(camera, w, h);
    },
    /** The studio's chrome, in CSS pixels. Zero on a built page. */
    setSafeArea(rect) {
      const r = rect || {};
      for (const k of ['left', 'right', 'top', 'bottom']) {
        safeNow[k] = Math.max(0, Number(r[k]) || 0);
      }
      layout();
    },
    setEnabled(v) {
      enabled = !!v;
      syncVisibility();
    },
    setWind(v) {
      windNow = clamp(Number(v) || 0, 0, 2);
      if (!reduce) {
        plantUniforms.uWind.value = windNow;
        shadowUniforms.uWind.value = windNow;
      }
    },
    setStiffness(v) {
      stiffNow = clamp(Number.isFinite(Number(v)) ? Number(v) : stiffNow, 0, 1);
      plantUniforms.uStiffness.value = stiffNow;
      shadowUniforms.uStiffness.value = stiffNow;
    },
    setSpeed(v) {
      speedNow = clamp(Number.isFinite(Number(v)) ? Number(v) : speedNow, 0, 3);
      plantUniforms.uSpeed.value = speedNow;
      shadowUniforms.uSpeed.value = speedNow;
    },
    setSmooth(v) {
      smoothNow = clamp(Number.isFinite(Number(v)) ? Number(v) : smoothNow, 0, 1);
      plantUniforms.uSmooth.value = smoothNow;
      shadowUniforms.uSmooth.value = smoothNow;
    },
    setReach(v) {
      reachNow = clamp(Number.isFinite(Number(v)) ? Number(v) : reachNow, 0.05, 0.85);
      layout();
    },
    setScale(v) {
      scaleNow = clamp(Number(v) || 1, 0.5, 2);
      plantUniforms.uScale.value = scaleNow;
      shadowUniforms.uScale.value = scaleNow;
    },
    setOpacity(v) {
      opacityNow = clamp(Number.isFinite(Number(v)) ? Number(v) : opacityNow, 0.05, 1);
      plantUniforms.uOpacity.value = opacityNow;
      shadowUniforms.uOpacity.value = opacityNow;
    },
    setGrade(v) {
      gradeNow = clamp(Number.isFinite(Number(v)) ? Number(v) : gradeNow, 0, 1);
      plantUniforms.uGrade.value = gradeNow;
    },
    setTint(v) {
      tintNow = tintOf(v, tokens);
      plantUniforms.uTint.value.copy(tintNow);
    },
    setShade(v) {
      shadeNow = clamp(Number.isFinite(Number(v)) ? Number(v) : shadeNow, 0, 1);
      shadowUniforms.uShade.value = shadeNow;
      syncVisibility();
    },
    setOffset(x, y) {
      offX = clamp(Number.isFinite(Number(x)) ? Number(x) : offX, -1.5, 1.5);
      offY = clamp(Number.isFinite(Number(y)) ? Number(y) : offY, -1.5, 1.5);
      plantUniforms.uOffset.value.set(offX, offY);
      shadowUniforms.uOffset.value.set(offX, offY);
    },
    setLayout(raw) {
      offsets.fill(0);
      if (Array.isArray(raw)) applyLayoutOption(raw);
      else {
        aOffset.array.set(offsets);
        aOffset.needsUpdate = true;
      }
    },
    getLayout() {
      const out = [];
      for (let i = 0; i < n; i++) {
        out.push([+offsets[i * 2].toFixed(4), +offsets[i * 2 + 1].toFixed(4)]);
      }
      return out;
    },
    /** Index of the card under a client point, or -1. Topmost card wins. */
    pick(clientX, clientY) {
      const W = view.w || innerWidth;
      const H = view.h || innerHeight;
      let best = -1;
      let bestZ = -Infinity;
      for (let i = 0; i < n; i++) {
        const c = cards[i];
        if (!c) continue;
        const cx = c.x + offsets[i * 2] * c.spanX + offX * c.spanX;
        const cy = c.y + offsets[i * 2 + 1] * c.spanY + offY * c.spanY;
        const sx = (cx / (2 * c.spanX) + 0.5) * W;
        const sy = (0.5 - cy / (2 * c.spanY)) * H;
        const hx = (0.5 * c.h * scaleNow) / (2 * c.spanX) * W;
        const hy = (0.5 * c.h * scaleNow) / (2 * c.spanY) * H;
        if (Math.abs(clientX - sx) <= hx * 0.92 && Math.abs(clientY - sy) <= hy * 0.92 && c.z > bestZ) {
          best = i;
          bestZ = c.z;
        }
      }
      return best;
    },
    /** Drag API used by the studio: begin, move in client pixels, commit by reading getLayout(). */
    beginDrag(i, clientX, clientY) {
      if (i < 0 || i >= n) return false;
      return { i, x0: clientX, y0: clientY, ox: offsets[i * 2], oy: offsets[i * 2 + 1] };
    },
    dragTo(state, clientX, clientY) {
      if (!state || state.i < 0 || state.i >= n) return;
      const c = cards[state.i];
      if (!c) return;
      const W = view.w || innerWidth;
      const H = view.h || innerHeight;
      const dx = ((clientX - state.x0) / W) * 2 * c.spanX;
      const dy = ((clientY - state.y0) / H) * 2 * c.spanY;
      offsets[state.i * 2] = clamp(state.ox + dx / c.spanX, -1.5, 1.5);
      offsets[state.i * 2 + 1] = clamp(state.oy - dy / c.spanY, -1.5, 1.5);
      aOffset.array[state.i * 2] = offsets[state.i * 2];
      aOffset.array[state.i * 2 + 1] = offsets[state.i * 2 + 1];
      aOffset.needsUpdate = true;
    },
    probe() {
      const W = view.w || innerWidth;
      const H = view.h || innerHeight;
      return {
        count: n,
        wind: Number(plantUniforms.uWind.value.toFixed(3)),
        stiffness: stiffNow,
        speed: speedNow,
        smooth: smoothNow,
        reach: reachNow,
        scale: scaleNow,
        opacity: opacityNow,
        grade: gradeNow,
        shade: shadeNow,
        tint: '#' + tintNow.getHexString(),
        time: Number(plantUniforms.uTime.value.toFixed(2)),
        reduce,
        swaying: !reduce && windNow > 0 && speedNow > 0,
        visible: plant.visible,
        safe: { ...safeNow },
        offset: [offX, offY],
        cards: cards.map((c, i) => ({
          side: c.side,
          z: +c.z.toFixed(2),
          sx: +(((c.x + offsets[i * 2] * c.spanX + offX * c.spanX) / (2 * c.spanX) + 0.5) * W).toFixed(1),
          sy: +((0.5 - (c.y + offsets[i * 2 + 1] * c.spanY + offY * c.spanY) / (2 * c.spanY)) * H).toFixed(1),
          halfW: +(((0.5 * c.h * scaleNow) / (2 * c.spanX)) * W).toFixed(1),
          halfH: +(((0.5 * c.h * scaleNow) / (2 * c.spanY)) * H).toFixed(1),
          drag: [+offsets[i * 2].toFixed(3), +offsets[i * 2 + 1].toFixed(3)],
        })),
      };
    },
    destroy() {
      engine.world.remove(plant);
      engine.world.remove(shadow);
      geo.dispose();
      plantMat.dispose();
      shadowMat.dispose();
    },
  };

  syncVisibility();
  return layer;
}
