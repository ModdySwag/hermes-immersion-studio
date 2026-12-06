import * as THREE from 'three';
import { fireflyVert, fireflyFrag } from '../shaders.js';
import { readTokens, clampToTokens, luminance } from '../core/tokens.js';

/**
 * Fireflies — one instanced draw, no texture. Positions drift on sine paths,
 * brightness twinkles on a per-seed phase, size falls off with distance.
 * The same module covers dust, snow and plankton by changing two colours —
 * which come from the page tokens (--fx-accent / --fx-cool) unless passed in.
 */
export function createFireflies(engine, { count = 260, spread = 26, heightRange = 9, z = 2.6, color = null, cool = null } = {}) {
  const positions = new Float32Array(count * 3);
  const seeds = new Float32Array(count);
  const sizes = new Float32Array(count);

  for (let i = 0; i < count; i++) {
    positions[i * 3] = (Math.random() - 0.5) * spread;
    positions[i * 3 + 1] = (Math.random() - 0.5) * heightRange;
    positions[i * 3 + 2] = z + (Math.random() - 0.5) * 3.5;
    seeds[i] = Math.random();
    sizes[i] = 0.5 + Math.random() * 1.6;
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));
  geometry.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));

  const tokens = readTokens();
  const warm = color ? clampToTokens(color, tokens.accent) : tokens.accent.slice();
  const cold = cool ? clampToTokens(cool, tokens.cool) : tokens.cool.slice();
  // Dark page: the motes become the subject and need to be visible; pale page:
  // exactly 1.0 so the verified frames do not move.
  const sizeScale = luminance(tokens.surface) < 0.5 ? 3.4 : 1;

  const uniforms = {
    uTime: { value: 0 },
    uPixelRatio: { value: engine.renderer.getPixelRatio() },
    uBounds: { value: new THREE.Vector2(spread, heightRange) },
    uSizeScale: { value: sizeScale },
    uWarm: { value: new THREE.Vector3(warm[0], warm[1], warm[2]) },
    uCool: { value: new THREE.Vector3(cold[0], cold[1], cold[2]) },
  };

  const material = new THREE.ShaderMaterial({
    vertexShader: fireflyVert,
    fragmentShader: fireflyFrag,
    uniforms,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  engine.world.add(points);

  return {
    name: 'fireflies',
    label: 'Fireflies',
    enabled: true,
    update(dt, time) {
      uniforms.uTime.value = time;
    },
    setSize() {
      uniforms.uPixelRatio.value = engine.renderer.getPixelRatio();
    },
    setEnabled(v) {
      this.enabled = v;
      points.visible = v;
    },
    destroy() {
      engine.world.remove(points);
      geometry.dispose();
      material.dispose();
    },
  };
}
