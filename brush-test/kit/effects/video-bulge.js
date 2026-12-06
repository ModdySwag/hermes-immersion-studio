import * as THREE from 'three';
import { readTokens } from '../core/tokens.js';

/**
 * video-bulge — a media plane that lerps to a screen quad while a quadratic
 * cross-term bends it like glass.
 *
 * The clip is generated in-house (`_probe/make-video-loop.py`): a seamless ink
 * field, so the kit ships no stock footage and no licence file. `still: 1`
 * swaps the video for its poster — deterministic frames for the rig and the
 * golden — while the live path plays a muted, looping VideoTexture.
 *
 * `progress` lerps the plane from a media card (0) to the full frame (1); the
 * cross-term bend and the pointer lens scale with `amount`. Reduced motion (and
 * poster fallback, i.e. autoplay refused) is the catalogue's "plain scale-up":
 * full-frame poster, no bend, no clock.
 */

const vert = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const frag = /* glsl */ `
precision highp float;
uniform sampler2D tVideo;
uniform float uProgress;
uniform float uAmount;
uniform vec2 uMouse;
uniform float uAspect;
varying vec2 vUv;

void main() {
  // Quadratic cross-term: the plane bends like glass, strongest mid-transition.
  vec2 c = vUv - 0.5;
  vec2 uv = vUv + uAmount * 0.006 * vec2(c.y * c.y - c.x * c.x, 2.0 * c.x * c.y);
  // Pointer lens.
  vec2 d = vUv - uMouse;
  d.x *= uAspect;
  float r = length(d);
  uv -= normalize(d + 1e-5) * smoothstep(0.5, 0.0, r) * 0.045 * uAmount;
  gl_FragColor = vec4(texture2D(tVideo, clamp(uv, 0.002, 0.998)).rgb, 1.0);
}`;

export async function createVideoBulge(engine, flowmap, {
  src = 'assets/video/loop.mp4',
  poster = 'assets/video/loop-poster.jpg',
  amount = 4,
  progress = null,
  still = false,
  duration = 3,
} = {}) {
  const tokens = readTokens();
  const reduced = !!engine.reduceMotion;

  const posterTex = await new THREE.TextureLoader().loadAsync(poster);
  posterTex.colorSpace = THREE.NoColorSpace;

  const video = document.createElement('video');
  video.muted = true;
  video.loop = true;
  video.playsInline = true;
  video.preload = 'auto';
  video.src = src;

  const videoTex = new THREE.VideoTexture(video);
  videoTex.colorSpace = THREE.NoColorSpace;
  videoTex.minFilter = THREE.LinearFilter;
  videoTex.magFilter = THREE.LinearFilter;

  // Play only in the live path. A refused autoplay is the poster, not a hole.
  let playing = false;
  if (!still && !reduced) {
    video.addEventListener('canplay', () => {
      video.play().then(() => { playing = true; }).catch(() => { playing = false; });
    }, { once: true });
    video.load();
  } else if (!still) {
    video.load();
  }

  const material = new THREE.ShaderMaterial({
    vertexShader: vert,
    fragmentShader: frag,
    uniforms: {
      tVideo: { value: still || reduced ? posterTex : videoTex },
      uProgress: { value: progress != null ? progress : reduced ? 1 : 0 },
      uAmount: { value: reduced ? 0 : amount },
      uMouse: { value: new THREE.Vector2(0.5, 0.5) },
      uAspect: { value: 1.6 },
    },
    transparent: false,
    depthTest: false,
    depthWrite: false,
  });
  const geo = new THREE.PlaneGeometry(1, 1);
  const mesh = new THREE.Mesh(geo, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 9;
  engine.overlay.add(mesh);

  let progressNow = progress;
  let amountNow = amount;
  let durationNow = Math.max(0.2, duration);
  let videoShown = false;

  const stats = { ready: false, playing: false, progress: 0, videoTime: 0, still: !!still };
  stats.playing = playing;

  // The overlay camera sees 8.04 world units at z=0 (fov 30, z 15).
  const VH = 2 * Math.tan((30 * Math.PI) / 360) * 15;
  function fit(w, h) {
    const p = material.uniforms.uProgress.value;
    const vw = VH * (w / Math.max(1, h));
    const ww = vw * (0.56 + 0.44 * p);
    const hh = VH * (0.34 + 0.66 * p);
    mesh.scale.set(ww, hh, 1);
    mesh.position.set(0, 0, 0);
    material.uniforms.uAspect.value = w / Math.max(1, h);
  }

  const layer = {
    name: 'video-bulge',
    label: 'Video bulge',
    enabled: true,
    object: mesh,
    material,
    video,
    stats,
    setEnabled(on) {
      this.enabled = !!on;
      mesh.visible = !!on;
      if (!on) video.pause();
      else if (playing) video.play().catch(() => {});
    },
    setAmount(v) { amountNow = Math.max(0, v); material.uniforms.uAmount.value = reduced ? 0 : amountNow; },
    setProgress(v) {
      progressNow = v == null ? null : Math.max(0, Math.min(1, v));
      if (progressNow != null) material.uniforms.uProgress.value = progressNow;
    },
    setDuration(v) { durationNow = Math.max(0.2, v); },
    setSize(w, h) { fit(w, h); },
    update(dt, time) {
      if (!this.enabled) return;
      const p = progressNow != null ? progressNow : reduced ? 1 : Math.min(1, time / durationNow);
      material.uniforms.uProgress.value = p;
      material.uniforms.uMouse.value.set(flowmap.mouse.x, flowmap.mouse.y);
      // Show the video only once a frame exists; before that the poster is the
      // honest picture (a VideoTexture at readyState 0 is black).
      const ready = video.readyState >= 2;
      stats.ready = ready;
      stats.playing = playing && !video.paused;
      stats.progress = +p.toFixed(3);
      stats.videoTime = +video.currentTime.toFixed(2);
      if (!still && !reduced) {
        const want = ready ? videoTex : posterTex;
        if (material.uniforms.tVideo.value !== want) material.uniforms.tVideo.value = want;
      }
      fit(engine.renderer.getSize(new THREE.Vector2()).x, engine.renderer.getSize(new THREE.Vector2()).y);
    },
    destroy() {
      engine.overlay.remove(mesh);
      geo.dispose();
      material.dispose();
      video.pause();
      video.removeAttribute('src');
      video.load();
      videoTex.dispose();
      posterTex.dispose();
    },
  };

  fit(typeof innerWidth === 'number' ? innerWidth : 1440, typeof innerHeight === 'number' ? innerHeight : 900);
  return layer;
}
