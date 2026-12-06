import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { readTokens } from '../core/tokens.js';

/**
 * glb-card — a 3D object rendered to a texture and shown as a media card.
 *
 * The fifth, smaller trick: instead of a photo, a
 * card is a live render of a GLB. The model is lit in a tiny private scene and
 * drawn into a 512² target every frame; the card is a quad in the overlay that
 * samples that target, so the thing on the page is literally a texture made
 * from a 3D object — not a flat image with a fake highlight.
 *
 * Assets: the model is an asset slot. The kit ships `models/gem.glb`, generated
 * by `_probe/make-glb.html` (a torus knot exported with GLTFExporter), so the
 * module has a shippable demo with no third-party art. Point `model` at any GLB.
 *
 * Reduced motion: the object stops spinning and the pointer tilt is ignored;
 * the render target still holds the last frame, so the card stays an object.
 */

// A real plane vertex shader, not the fullscreen quad helper: quadVert maps a
// 3.4-unit plane to a 3.4-unit CLIP-space quad (170% of the screen). The card
// has to be projected like the geometry it is.
const vert = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const frag = /* glsl */ `
precision highp float;
uniform sampler2D tModel;
uniform sampler2D tNoise;
uniform float uOpacity;
uniform float uTime;
uniform vec2 uPointer;
uniform vec3 uInk;
varying vec2 vUv;

void main() {
  vec4 tex = texture2D(tModel, vUv);
  float n = texture2D(tNoise, vUv * 1.6 + vec2(uTime * 0.004, uTime * 0.002)).r;

  // the target has a transparent background, so the card is the object's own
  // silhouette: no rectangle to hide. The noise breaks the edge so the object
  // sits in the wall instead of looking pasted on.
  float edge = smoothstep(0.0, 0.10, min(min(vUv.x, 1.0 - vUv.x), min(vUv.y, 1.0 - vUv.y)));
  float a = tex.a * uOpacity * mix(0.82, 1.0, edge);
  a *= smoothstep(0.02, 0.16, n * 0.5 + tex.a * 0.7);

  // a cool rim on the silhouette edge reads as the wall's bounce light
  float rim = smoothstep(0.35, 0.0, tex.a) * smoothstep(0.02, 0.25, tex.a);
  vec3 col = tex.rgb + uInk * rim * 0.18;
  gl_FragColor = vec4(col, clamp(a, 0.0, 1.0));
}`;

export async function createGLBCard(engine, flowmap, {
  model = 'assets/models/gem.glb',
  noise = null,
  size = 3.4,
  spin = 1,
  tilt = 1,
  opacity = 1,
} = {}) {
  const tokens = readTokens();

  const loader = new GLTFLoader();
  const gltf = await loader.loadAsync(model);
  const object = gltf.scene;

  // normalise: centre on the origin and fit a 1.4-unit sphere, so any GLB
  // lands at the same card scale
  const box = new THREE.Box3().setFromObject(object);
  const centre = box.getCenter(new THREE.Vector3());
  const dim = box.getSize(new THREE.Vector3());
  const maxDim = Math.max(dim.x, dim.y, dim.z) || 1;
  object.position.sub(centre);
  const holder = new THREE.Group();
  holder.add(object);
  holder.scale.setScalar(1.15 / maxDim);

  const rt = new THREE.WebGLRenderTarget(512, 512, {
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    depthBuffer: true,
    alpha: true,
  });
  rt.texture.colorSpace = THREE.NoColorSpace;

  const scene = new THREE.Scene();
  scene.add(holder);
  scene.add(new THREE.AmbientLight(0xffffff, 2.2));
  const key = new THREE.DirectionalLight(0xfff3e0, 3.2);
  key.position.set(2.4, 3.2, 3.6);
  scene.add(key);
  const rim = new THREE.DirectionalLight(0x9fd8ff, 1.4);
  rim.position.set(-3, 0.6, -2.4);
  scene.add(rim);

  const cam = new THREE.PerspectiveCamera(32, 1, 0.1, 20);
  cam.position.set(0, 0, 2.7);

  const card = new THREE.Mesh(
    new THREE.PlaneGeometry(size, size),
    new THREE.ShaderMaterial({
      vertexShader: vert,
      fragmentShader: frag,
      uniforms: {
        tModel: { value: rt.texture },
        tNoise: { value: null },
        uOpacity: { value: opacity },
        uTime: { value: 0 },
        uPointer: { value: new THREE.Vector2(0.5, 0.5) },
        uInk: { value: new THREE.Vector3(tokens.ink[0], tokens.ink[1], tokens.ink[2]) },
      },
      transparent: true,
      depthTest: false,
      depthWrite: false,
    })
  );
  card.frustumCulled = false;
  card.renderOrder = 8;
  engine.overlay.add(card);

  const reduced = !!engine.reduceMotion;
  let angle = 0;
  let spinNow = spin;
  let tiltNow = tilt;
  const size0 = size;

  // the shared mask noise breaks the silhouette edge
  card.material.uniforms.tNoise.value = noise;

  const layer = {
    name: 'glb-card',
    label: 'GLB card',
    enabled: true,
    object: card,
    setEnabled(on) { this.enabled = !!on; card.visible = !!on; },
    model: object,
    holder,
    scene,
    camera: cam,
    target: rt,
    setNoise(texture) {
      card.material.uniforms.tNoise.value = texture;
    },
    setSpin(v) { spinNow = v; },
    setTilt(v) { tiltNow = v; },
    setOpacity(v) { card.material.uniforms.uOpacity.value = v; },
    // 'size' must not be called setSize — that is the layout contract.
    setCardSize(v) { card.scale.setScalar(Math.max(0.05, v / size0)); },
    update(dt, time) {
      const u = card.material.uniforms;
      u.uTime.value = time;
      if (!reduced) {
        angle += dt * 0.5 * spinNow;
        holder.rotation.set(0.18 + Math.sin(time * 0.5) * 0.06, angle, 0);
        const p = flowmap.mouse;
        // pointer tilts the object a little, never enough to lose the silhouette
        holder.rotation.x += (p.y - 0.5) * 0.35 * tiltNow;
        holder.rotation.y += (p.x - 0.5) * 0.45 * tiltNow;
        card.rotation.z = (p.x - 0.5) * 0.02 * tiltNow;
      }
      // render the object into its texture; the card is whatever came out.
      // Save the clear colour as well as the target: leaving black/alpha-0
      // behind makes every later engine pass clear to transparent black.
      const r = engine.renderer;
      const prev = r.getRenderTarget();
      const prevColour = r.getClearColor(new THREE.Color());
      const prevAlpha = r.getClearAlpha();
      r.setRenderTarget(rt);
      r.setClearColor(0x000000, 0);
      r.clear();
      r.render(scene, cam);
      r.setClearColor(prevColour, prevAlpha);
      r.setRenderTarget(prev);
    },
    destroy() {
      engine.overlay.remove(card);
      card.geometry.dispose();
      card.material.dispose();
      rt.dispose();
      object.traverse((o) => {
        if (o.geometry) o.geometry.dispose();
        const mats = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
        for (const m of mats) {
          for (const key of ['map', 'normalMap', 'emissiveMap', 'roughnessMap', 'metalnessMap', 'aoMap']) {
            if (m[key]) m[key].dispose();
          }
          m.dispose();
        }
      });
    },
  };
  return layer;
}
