import * as THREE from 'three';
import { dustVert, dustFrag } from '../shaders.js';
import { readTokens, clampToTokens, luminance } from '../core/tokens.js';

/**
 * Dust motes — the slower, softer sibling of fireflies.
 *
 * Same one-draw instanced approach, three deliberate differences: the twinkle
 * is pinned at a steady ember, the drift settles downward instead of floating
 * up, and the fragment fades hard at the frame's floor and ceiling so motes
 * read as dust inside a light beam rather than noise at the edges.
 *
 * Palette comes from the page tokens (--fx-accent / --fx-cool) unless passed
 * in, so a re-palette is CSS, not a rebuild.
 */
export function createDustMotes(
  engine,
  { count = 400, spread = 30, heightRange = 12, z = 2.6, drift = 0.5, size = 1, color = null, cool = null } = {}
) {
  const n = Math.max(1, Math.round(count));
  const positions = new Float32Array(n * 3);
  const seeds = new Float32Array(n);
  const sizes = new Float32Array(n);

  for (let i = 0; i < n; i++) {
    positions[i * 3] = (Math.random() - 0.5) * spread;
    positions[i * 3 + 1] = (Math.random() - 0.5) * heightRange;
    positions[i * 3 + 2] = z + (Math.random() - 0.5) * 3.5;
    seeds[i] = Math.random();
    sizes[i] = 0.4 + Math.random() * 0.9;
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));
  geometry.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));

  const tokens = readTokens();
  const warm = color ? clampToTokens(color, tokens.accent) : tokens.accent.slice();
  const cold = cool ? clampToTokens(cool, tokens.cool) : tokens.cool.slice();
  // Same policy as fireflies: on a dark wall the motes are the subject and a
  // sub-pixel ember is invisible, so scale them up; on a pale wall keep 1.0.
  const sizeScale = luminance(tokens.surface) < 0.5 ? 3.4 : 1;

  let driftNow = Math.max(0, Math.min(1, drift));
  const reduce = !!engine.reduceMotion;

  const uniforms = {
    uTime: { value: 0 },
    uPixelRatio: { value: engine.renderer.getPixelRatio() },
    uSizeScale: { value: sizeScale },
    uMoteSize: { value: Math.max(0.05, Number(size) || 1) },
    uDrift: { value: driftNow },
    uOpacity: { value: reduce ? 0.55 : 1 },
    uWarm: { value: new THREE.Vector3(warm[0], warm[1], warm[2]) },
    uCool: { value: new THREE.Vector3(cold[0], cold[1], cold[2]) },
  };

  const material = new THREE.ShaderMaterial({
    vertexShader: dustVert,
    fragmentShader: dustFrag,
    uniforms,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  engine.world.add(points);

  // Reduced motion freezes the clock (time stops advancing) and dims the field;
  // the motes stay where they are rather than vanishing.
  let t = 0;

  return {
    name: 'dust-motes',
    label: 'Dust motes',
    enabled: true,
    uniforms,
    update(dt, time) {
      t = reduce ? 0 : time;
      uniforms.uTime.value = t;
    },
    setSize() {
      uniforms.uPixelRatio.value = engine.renderer.getPixelRatio();
    },
    setEnabled(v) {
      this.enabled = v;
      points.visible = v;
    },
    setDrift(v) {
      driftNow = Math.max(0, Math.min(1, Number(v) || 0));
      uniforms.uDrift.value = driftNow;
    },
    // `size` is a parameter; setSize() is the layout contract, so the setter
    // carries the long name (the GLB card uses setCardSize for the same reason).
    setMoteSize(v) {
      uniforms.uMoteSize.value = Math.max(0.05, Number(v) || 1);
    },
    destroy() {
      engine.world.remove(points);
      geometry.dispose();
      material.dispose();
    },
  };
}
