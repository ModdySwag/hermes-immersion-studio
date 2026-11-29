import * as THREE from 'three';
import { readTokens } from '../core/tokens.js';

/**
 * msdf-title — type that thickens.
 *
 * A line of text is laid out from an MSDF glyph atlas (msdf-atlas-gen output:
 * one PNG + one JSON) and drawn as one quad per glyph. The signed distance lets
 * the shader move the edge outward, so `thickness` genuinely swells the type
 * instead of scaling a bitmap. The reveal is a radial mask from the line's
 * centre, its edge perturbed per fragment, so the headline assembles outward.
 *
 * Assets: `assets/fonts/dmserif-msdf.png` + `.json`, generated from DM Serif
 * Display (SIL OFL 1.1 — the licence text ships beside the atlas). A different
 * atlas is a drop-in: the layout reads the JSON, nothing is hard-coded to this
 * face.
 *
 * Reduced motion: the title renders at its final thickness and opacity; only
 * the clock is frozen. `progress` can be pinned for deterministic frames.
 */

const vert = /* glsl */ `
attribute vec2 aEm;
varying vec2 vUv;
varying vec2 vEm;
void main() {
  vUv = uv;
  vEm = aEm;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const frag = /* glsl */ `
precision highp float;
uniform sampler2D tAtlas;
uniform float uProgress;
uniform float uThickness;
uniform float uNoise;
uniform float uPxRange;
uniform float uDuration;
uniform vec2 uRadius;
uniform vec3 uInk;
uniform vec3 uCool;
varying vec2 vUv;
varying vec2 vEm;

float median(vec3 v) { return max(min(v.r, v.g), min(max(v.r, v.g), v.b)); }
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }

void main() {
  vec4 tex = texture2D(tAtlas, vUv);
  float sd = median(tex.rgb) - 0.5;

  // Swell: the threshold walks outward, so the stroke thickens from inside.
  float grow = 0.5 + uThickness * 1.1 * (0.25 + 0.75 * uProgress);
  float a = clamp(sd * uPxRange * grow + 0.5, 0.0, 1.0);

  // Radial reveal from the line centre, edge roughened by a per-fragment hash.
  vec2 q = vEm / max(uRadius, vec2(0.001));
  float d = length(q);
  float n = (hash(floor(vEm * 26.0)) - 0.5) * (uNoise * 0.004);
  float reveal = smoothstep(0.0, 0.30, uProgress * 1.45 - (d + n));
  a *= reveal;

  if (a < 0.003) discard;
  vec3 col = mix(uInk, uCool, smoothstep(0.2, 1.3, d) * 0.3);
  gl_FragColor = vec4(col, a);
}`;

export async function createMSDFTitle(engine, flowmap, {
  font = 'assets/fonts/dmserif-msdf.json',
  atlas = 'assets/fonts/dmserif-msdf.png',
  text = 'Surfaces that answer.',
  thickness = 1,
  noise = 10,
  duration = 6,
  progress = null,
} = {}) {
  const tokens = readTokens();
  const [meta, tex] = await Promise.all([
    fetch(font).then((r) => r.json()),
    new THREE.TextureLoader().loadAsync(atlas),
  ]);
  tex.colorSpace = THREE.NoColorSpace;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;

  const W = meta.atlas.width;
  const H = meta.atlas.height;
  // msdf-atlas-gen writes `yOrigin`; bounds are measured from that edge. A
  // top-origin atlas flips against three's flipY upload, a bottom-origin one
  // does not. Getting this wrong samples another row of the atlas and the type
  // reads as shattered fragments — not a style, a UV bug.
  const yFromTop = String(meta.atlas.yOrigin || 'top').toLowerCase() !== 'bottom';
  const byChar = new Map(meta.glyphs.map((g) => [g.unicode, g]));

  // Lay the line out in em units, y up, baseline at 0.
  const quads = [];
  let x = 0;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const ch of text) {
    const g = byChar.get(ch.codePointAt(0));
    if (!g) { x += 0.32; continue; }
    const b = g.planeBounds;
    if (b) {
      quads.push({ x0: x + b.left, y0: b.bottom, x1: x + b.right, y1: b.top, ab: g.atlasBounds });
      minY = Math.min(minY, b.bottom);
      maxY = Math.max(maxY, b.top);
    }
    x += g.advance;
  }
  if (!quads.length) throw new Error('msdf-title: atlas has no glyphs for "' + text + '"');

  const lineW = x;
  const cx = lineW / 2;
  const cy = (minY + maxY) / 2;

  const pos = [];
  const uv = [];
  const em = [];
  const push = (px, py, u, v) => {
    pos.push(px - cx, py - cy, 0);
    uv.push(u, v);
    em.push(px - cx, py - cy);
  };
  for (const q of quads) {
    const u0 = q.ab.left / W;
    const u1 = q.ab.right / W;
    // Atlas y origin depends on the generator: map each edge to the v that
    // samples that edge, then pair it with the matching plane vertex.
    const vTop = yFromTop ? 1 - q.ab.top / H : q.ab.top / H;
    const vBot = yFromTop ? 1 - q.ab.bottom / H : q.ab.bottom / H;
    push(q.x0, q.y0, u0, vBot); push(q.x1, q.y0, u1, vBot); push(q.x1, q.y1, u1, vTop);
    push(q.x0, q.y0, u0, vBot); push(q.x1, q.y1, u1, vTop); push(q.x0, q.y1, u0, vTop);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setAttribute('aEm', new THREE.Float32BufferAttribute(em, 2));

  const material = new THREE.ShaderMaterial({
    vertexShader: vert,
    fragmentShader: frag,
    uniforms: {
      tAtlas: { value: tex },
      uProgress: { value: progress != null ? progress : 0 },
      uThickness: { value: thickness },
      uNoise: { value: noise },
      uPxRange: { value: 8 },
      uDuration: { value: Math.max(0.01, duration) },
      uRadius: { value: new THREE.Vector2(Math.max(0.2, lineW / 2), Math.max(0.2, (maxY - minY) / 2)) },
      uInk: { value: new THREE.Vector3(tokens.ink[0], tokens.ink[1], tokens.ink[2]) },
      uCool: { value: new THREE.Vector3(tokens.cool[0], tokens.cool[1], tokens.cool[2]) },
    },
    transparent: true,
    depthTest: false,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(geo, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 10;
  engine.overlay.add(mesh);

  const reduced = !!engine.reduceMotion;
  let progressNow = progress;
  let durationNow = Math.max(0.01, duration);
  let thicknessNow = thickness;
  const stats = { glyphs: quads.length, progress: progress != null ? progress : 0 };

  // Fit the line to the frame: 8.04 world units is the height the overlay camera
  // sees at z=0 (fov 30, z 15). Cap at 1 unit/em so a short title is not huge.
  function layout(w, h) {
    const vh = 2 * Math.tan((30 * Math.PI) / 360) * 15;
    const vw = vh * (w / Math.max(1, h));
    const s = Math.min(1, (vw * 0.84) / Math.max(0.001, lineW));
    mesh.scale.setScalar(s);
    mesh.position.set(0, -vh * 0.16, 0);
    const emPx = (s / vh) * h;
    material.uniforms.uPxRange.value = Math.max(1, emPx * (meta.atlas.distanceRange / meta.atlas.size));
  }

  const layer = {
    name: 'msdf-title',
    label: 'MSDF title',
    enabled: true,
    object: mesh,
    material,
    stats,
    setEnabled(on) {
      this.enabled = !!on;
      mesh.visible = !!on;
    },
    setThickness(v) { thicknessNow = Math.max(0, v); material.uniforms.uThickness.value = thicknessNow; },
    setNoise(v) { material.uniforms.uNoise.value = Math.max(0, v); },
    setDuration(v) { durationNow = Math.max(0.01, v); },
    // Pin the reveal for a deterministic frame; null hands it back to the clock.
    setProgress(v) {
      progressNow = v == null ? null : Math.max(0, Math.min(1, v));
      if (progressNow != null) material.uniforms.uProgress.value = progressNow;
    },
    setSize(w, h) { layout(w, h); },
    update(dt, time) {
      if (!this.enabled) return;
      const p = progressNow != null ? progressNow : reduced ? 1 : Math.min(1, time / durationNow);
      stats.progress = +p.toFixed(3);
      material.uniforms.uProgress.value = p;
    },
    destroy() {
      engine.overlay.remove(mesh);
      geo.dispose();
      material.dispose();
      tex.dispose();
    },
  };

  layout(typeof innerWidth === 'number' ? innerWidth : 1440, typeof innerHeight === 'number' ? innerHeight : 900);
  if (progress != null) material.uniforms.uProgress.value = progress;
  return layer;
}
