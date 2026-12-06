import * as THREE from 'three';
import { quadVert, brightFrag, blurFrag, postFrag } from '../shaders.js';

class FullScreenPass {
  constructor(material) {
    this.material = material;
    this.scene = new THREE.Scene();
    this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
    quad.frustumCulled = false;
    this.scene.add(quad);
  }
  render(renderer, target) {
    renderer.setRenderTarget(target);
    renderer.clear();
    renderer.render(this.scene, this.camera);
  }
}

/**
 * Bloom with a chromatic split.
 * Bright pass at quarter res -> separable blur -> composite (base + bloom,
 * with R and B sampled at opposite offsets from the centre).
 */
export class Post {
  constructor(renderer, { threshold = 0.8, bloom = 0.25, split = 0.0, flicker = 0, flickerRate = 1 } = {}) {
    this.renderer = renderer;
    this.enabled = true;
    this.bloom = bloom;
    this.split = split;
    this.flicker = flicker;
    this.flickerRate = flickerRate;

    const opts = { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false, stencilBuffer: false };
    this.rtBright = new THREE.WebGLRenderTarget(2, 2, opts);
    this.rtBlurA = new THREE.WebGLRenderTarget(2, 2, opts);
    this.rtBlurB = new THREE.WebGLRenderTarget(2, 2, opts);

    this.bright = new FullScreenPass(
      new THREE.ShaderMaterial({
        vertexShader: quadVert,
        fragmentShader: brightFrag,
        uniforms: { tMap: { value: null }, uThreshold: { value: threshold }, uTexel: { value: new THREE.Vector2() } },
        depthTest: false,
        depthWrite: false,
      })
    );
    this.blur = new FullScreenPass(
      new THREE.ShaderMaterial({
        vertexShader: quadVert,
        fragmentShader: blurFrag,
        uniforms: { tMap: { value: null }, uDir: { value: new THREE.Vector2() } },
        depthTest: false,
        depthWrite: false,
      })
    );
    this.composite = new FullScreenPass(
      new THREE.ShaderMaterial({
        vertexShader: quadVert,
        fragmentShader: postFrag,
        uniforms: {
          tMap: { value: null },
          tBloom: { value: null },
          uBloom: { value: bloom },
          uSplit: { value: split },
          uFlicker: { value: flicker },
          uTime: { value: 0 },
          uResolution: { value: new THREE.Vector2(1, 1) },
        },
        depthTest: false,
        depthWrite: false,
      })
    );
  }

  setSize(w, h) {
    const bw = Math.max(2, Math.floor(w / 4));
    const bh = Math.max(2, Math.floor(h / 4));
    this.rtBright.setSize(bw, bh);
    this.rtBlurA.setSize(bw, bh);
    this.rtBlurB.setSize(bw, bh);
    this.composite.material.uniforms.uResolution.value.set(w, h);
    this.blur.material.uniforms.uDir.value.set(1 / bw, 0);
  }

  /** The composite's flicker needs a clock; the engine calls this per frame. */
  update(dt, time) {
    this.composite.material.uniforms.uTime.value = time * this.flickerRate;
    this.composite.material.uniforms.uFlicker.value = this.flicker;
  }

  render(src, target) {
    const b = this.bright.material.uniforms;
    b.tMap.value = src.texture;
    b.uTexel.value.set(1 / src.width, 1 / src.height);
    this.bright.render(this.renderer, this.rtBright);

    const u = this.blur.material.uniforms;
    u.tMap.value = this.rtBright.texture;
    u.uDir.value.set(1.4 / this.rtBright.width, 0);
    this.blur.render(this.renderer, this.rtBlurA);

    u.tMap.value = this.rtBlurA.texture;
    u.uDir.value.set(0, 1.4 / this.rtBright.height);
    this.blur.render(this.renderer, this.rtBlurB);

    const c = this.composite.material.uniforms;
    c.tMap.value = src.texture;
    c.tBloom.value = this.rtBlurB.texture;
    c.uBloom.value = this.bloom;
    c.uSplit.value = this.split;
    this.composite.render(this.renderer, target);
  }
}
