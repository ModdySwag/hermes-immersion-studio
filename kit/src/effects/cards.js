import * as THREE from 'three';
import { cardVert, cardFrag } from '../shaders.js';

/**
 * MediaCards — images that dissolve into the wall behind them.
 *
 * Each card samples the frame pass 1 already rendered (tScene) and bleeds
 * toward it through a noise mask that opens around the pointer, while its
 * UVs slide along the flowmap's velocity. That is the reference behaviour:
 * "the photo is carved out of the plaster" read.
 */
export async function createCards(engine, flowmap, { images, noise, layout = [] }) {
  const loader = new THREE.TextureLoader();
  const textures = await Promise.all(images.map((src) => loader.loadAsync(src)));
  const group = new THREE.Group();
  engine.overlay.add(group);

  const cards = textures.map((tex, i) => {
    tex.colorSpace = THREE.NoColorSpace;
    tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.anisotropy = 4;

    const aspect = (tex.image && tex.image.width / tex.image.height) || 0.75;
    const h = 5.6;
    const w = h * aspect;

    const uniforms = {
      tMap: { value: tex },
      tScene: { value: engine.rtWorld.texture },
      tFlow: flowmap.uniform,
      tNoise: { value: noise },
      uMouse: { value: new THREE.Vector2(0.5, 0.5) },
      uTime: { value: 0 },
      uHover: { value: 0 },
      uAspect: { value: 1 },
      uNoiseScale: { value: 1.6 + i * 0.25 },
      uDesaturate: { value: 0.92 },
    };

    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(w, h, 24, 24),
      new THREE.ShaderMaterial({ vertexShader: cardVert, fragmentShader: cardFrag, uniforms, side: THREE.DoubleSide })
    );
    // Overlay renders into its own cleared-depth target, so z here is about
    // framing only — cards sit on the plate's plane (z=0), which is the
    // geometry every verified frame was captured with. Do not "fix" occlusion
    // by pushing them forward: the composite target has no wall depth to fight.
    const pos = layout[i] || { x: (i - (textures.length - 1) / 2) * (w + 0.9), y: 0, z: 0 };
    mesh.position.set(pos.x, pos.y, pos.z);
    group.add(mesh);

    return { mesh, uniforms, hover: 0, hoverTarget: 0, base: mesh.position.clone(), baseScale: 1 };
  });

  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  let pointer = { x: 0.5, y: 0.5 };

  const layer = {
    name: 'cards',
    label: 'Media cards',
    enabled: true,
    pointer(uv) {
      pointer = uv;
    },
    update(dt, time) {
      raycaster.setFromCamera(ndc.set(pointer.x * 2 - 1, pointer.y * 2 - 1), engine.camera);
      const hits = raycaster.intersectObjects(group.children, false);
      const hit = hits[0] ? hits[0].object : null;

      for (const c of cards) {
        c.hoverTarget = c.mesh === hit ? 1 : 0;
        c.hover += (c.hoverTarget - c.hover) * Math.min(1, dt * 8);
        const u = c.uniforms;
        u.uHover.value = c.hover;
        u.uTime.value = time;
        u.uMouse.value.set(pointer.x, pointer.y);
        u.uAspect.value = engine.camera.aspect;
        u.tScene.value = engine.rtWorld.texture;

        // gentle lift toward the camera on hover
        c.mesh.position.z = c.base.z + c.hover * 0.35;
        const s = 1 + c.hover * 0.015;
        c.mesh.scale.setScalar(s);
      }
    },
    setSize(w, h) {
      // re-flow the row for the current aspect
      const gap = 0.9;
      let totalW = 0;
      cards.forEach((c) => (totalW += c.mesh.geometry.parameters.width * (c.baseScale || 1) + gap));
      let x = -totalW / 2 + gap / 2;
      cards.forEach((c) => {
        const cw = c.mesh.geometry.parameters.width;
        c.base.x = x + cw / 2;
        c.mesh.position.x = c.base.x;
        x += cw + gap;
      });
      const viewH = 2 * Math.tan((engine.camera.fov * Math.PI) / 360) * engine.camera.position.z;
      const viewW = viewH * engine.camera.aspect;
      const scale = Math.min(1, (viewW * 0.92) / Math.max(totalW, 0.001));
      group.scale.setScalar(scale);
    },
    setEnabled(v) {
      layer.enabled = v;
      group.visible = v;
    },
    setDesaturate(v) {
      cards.forEach((c) => (c.uniforms.uDesaturate.value = v));
    },
    destroy() {
      engine.overlay.remove(group);
      for (const c of cards) {
        c.mesh.geometry.dispose();
        c.mesh.material.dispose();
      }
      // The card images belong to this layer; the noise mask is shared with the
      // page and must survive a chip toggle.
      textures.forEach((t) => t.dispose());
    },
  };

  return layer;
}
