import * as THREE from 'three';
import { flowFrag } from '../relief-shaders.js';
import { quadVert } from '../shaders.js';

/**
 * Flowmap — the pointer as a force field.
 *
 * A 256x256 ping-pong buffer. RG = velocity, B = magnitude, A = coverage.
 * Every frame: decay, then stamp a radial splat at the smoothed pointer.
 * Two noise lookups mottle the splat edge; an optional second "mouse"
 * (driven by an idle wander) stamps magnitude only, 3x stronger, so the
 * surface keeps breathing when nobody is touching it.
 */
export class Flowmap {
  constructor(renderer, { size = 256, falloff = 0.38, alpha = 1, dissipation = 0.953, noiseTexture }) {
    this.renderer = renderer;
    this.uniform = { value: null };
    this.mouse = new THREE.Vector2(0.5, 0.5);
    this.velocity = new THREE.Vector2();
    this.mouse2 = new THREE.Vector2(-1, -1);
    this.velocity2 = new THREE.Vector2();
    this.aspect = 1;
    this.target = new THREE.Vector2(0.5, 0.5);
    this.prev = new THREE.Vector2(0.5, 0.5);

    const opts = { type: THREE.UnsignedByteType, depthBuffer: false, stencilBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter };
    this.read = new THREE.WebGLRenderTarget(size, size, opts);
    this.write = new THREE.WebGLRenderTarget(size, size, opts);
    this.uniform.value = this.read.texture;

    this.material = new THREE.ShaderMaterial({
      vertexShader: quadVert,
      fragmentShader: flowFrag,
      depthTest: false,
      depthWrite: false,
      uniforms: {
        tMap: this.uniform,
        tNoise: { value: noiseTexture },
        uTime: { value: 0 },
        uFalloff: { value: falloff * 0.5 },
        uAlpha: { value: alpha },
        uDissipation: { value: dissipation },
        uDeltaMult: { value: 1 },
        uOffset: { value: 0 },
        uAspect: { value: 1 },
        uMouse: { value: this.mouse },
        uVelocity: { value: this.velocity },
        uMouse2: { value: this.mouse2 },
        uVelocity2: { value: this.velocity2 },
      },
    });

    this.scene = new THREE.Scene();
    this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.material);
    quad.frustumCulled = false;
    this.scene.add(quad);
  }

  setFalloff(v) {
    this.material.uniforms.uFalloff.value = v * 0.5;
  }

  setDissipation(v) {
    this.material.uniforms.uDissipation.value = v;
  }

  /** Feed a normalised pointer position (uv space, y up). */
  pointer(x, y) {
    this.target.set(x, y);
  }

  update(dt) {
    const u = this.material.uniforms;
    u.uAspect.value = this.aspect;
    u.uTime.value += dt;
    u.uDeltaMult.value = Math.min(dt * 1000, 32) / 16;

    // Ease the pointer, then derive velocity from the frame delta.
    this.prev.copy(this.mouse);
    this.mouse.lerp(this.target, 0.4);
    const vel = this.mouse.clone().sub(this.prev);
    this.velocity.lerp(vel, vel.length() > 0.0001 ? 0.1 : 0.04);

    const prevTarget = this.renderer.getRenderTarget();
    this.renderer.setRenderTarget(this.write);
    this.renderer.render(this.scene, this.camera);
    this.renderer.setRenderTarget(prevTarget);

    const t = this.read;
    this.read = this.write;
    this.write = t;
    this.uniform.value = this.read.texture;
  }
}

/** Idle wander: nudges mouse2 around so the surface lives on its own. */
export class Wanderer {
  constructor(flowmap, { minDelay = 1.0, maxDelay = 3.0, enabled = true } = {}) {
    this.flowmap = flowmap;
    this.minDelay = minDelay;
    this.maxDelay = maxDelay;
    this.enabled = enabled;
    this.next = 0;
    this.target = new THREE.Vector2(0.5, 0.5);
  }

  update(dt, time) {
    const f = this.flowmap;
    if (!this.enabled) {
      f.mouse2.set(-1, -1);
      f.velocity2.set(0, 0);
      return;
    }
    if (time >= this.next) {
      this.target.set(0.28 + Math.random() * 0.44, 0.3 + Math.random() * 0.4);
      this.next = time + this.minDelay + Math.random() * (this.maxDelay - this.minDelay);
    }
    f.mouse2.lerp(this.target, 0.03);
    f.velocity2.set(0.6, 0.6);
  }
}
