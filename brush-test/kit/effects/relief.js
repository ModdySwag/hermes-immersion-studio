import * as THREE from 'three';
import { reliefHeightVert, reliefFrag } from '../relief-shaders.js';
import { bgVert, bgFrag } from '../relief-shaders.js';
import { readTokens, luminance } from '../core/tokens.js';

const PLATE = 0.54504;

const black1x1 = () => {
  const t = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
  t.needsUpdate = true;
  return t;
};

/**
 * ReliefLayer — a flat plate that extrudes where the pointer's flow lives.
 * Needs an art pack from packer/pack.py: packed_01/02 + height.png + meta.json.
 */
export async function createRelief(engine, flowmap, { pack, plaster, fit = 'cover', depthScale = 0.5, grain = 1, grainScale = 2.4 }) {
  const loader = new THREE.TextureLoader();
  const base = `${pack}/`;
  const meta = await (await fetch(`${base}meta.json`)).json();

  const tex = async (file) => {
    const t = await loader.loadAsync(`${base}${file}`);
    t.colorSpace = THREE.NoColorSpace;
    t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
    t.needsUpdate = true;
    return t;
  };
  const [bake1, bake2, height] = await Promise.all([tex(meta.packed01), tex(meta.packed02), tex(meta.heightmap || 'height.png')]);

  // Clamp once: the shader divides by this, and a 0 from a stored project
  // would blank the wall.
  const grainScale0 = Math.max(0.5, Math.min(24, Number(grainScale) || 2.4));
  const grain0 = Math.max(0, Math.min(1, Number.isFinite(+grain) ? +grain : 1));
  const uPlate = { value: meta.plate || PLATE };
  // One 1×1 black sampler owned by this layer; setInk(null) reuses it, so a
  // chip toggle never leaves a texture behind.
  const black = black1x1();

  // A pale page is untouched (uNight = 0), so every verified frame stays
  // bit-identical. A dark --fx-surface switches on a night curve: the gamma
  // steepens the carve so it keeps contrast on a dark wall (a flat multiply
  // flattened it to black), and the gain sets how dark the wall sits.
  const tokens = readTokens();
  const surfLum = luminance(tokens.surface);
  const isDark = surfLum < 0.5;
  const uNight = { value: isDark ? 1 : 0 };
  const uNightCurve = { value: new THREE.Vector2(3.6, 0.55) };
  // The night tint is the page surface itself, normalised to its brightest
  // channel: a dark token both switches the grade on AND decides the wall's
  // hue. A warm surface gives a warm night instead of a grey one; the brightest
  // channel stays 1, so the tint colours the wall without darkening it further.
  const tintMax = Math.max(tokens.surface[0], tokens.surface[1], tokens.surface[2], 1e-4);
  const uNightTint = {
    value: new THREE.Vector3(
      tokens.surface[0] / tintMax,
      tokens.surface[1] / tintMax,
      tokens.surface[2] / tintMax
    ),
  };

  // Background wash, drawn first in the world scene.
  const bg = new THREE.Mesh(
    new THREE.PlaneGeometry(2, 2),
    new THREE.ShaderMaterial({
      vertexShader: bgVert,
      fragmentShader: bgFrag,
      depthTest: false,
      depthWrite: false,
      uniforms: {
        tPlaster: { value: plaster },
        uPlasterScale: { value: grainScale0 },
        uTextureStrength: { value: grain0 },
        uGradientStrength: { value: 0.17 },
        uPlate,
        uNight,
        uNightCurve,
        uNightTint,
      },
    })
  );
  bg.frustumCulled = false;
  bg.renderOrder = -1;
  engine.world.add(bg);

  const uniforms = {
    uTime: { value: 0 },
    uResolution: { value: new THREE.Vector2(1, 1) },
    uOpacity: { value: 0 },
    uExtrudeStrength: { value: 1 },
    // fed by fast-scroll-extrude; 0 leaves the verified frames untouched
    uScroll: { value: 0 },
    tFlow: flowmap.uniform,
    tBake1: { value: bake1 },
    tBake2: { value: bake2 },
    tHeight: { value: height },
    tPlaster: { value: plaster },
    uPlasterScale: { value: grainScale0 },
    // Null samplers are undefined behaviour in WebGL — bind a 1×1 black texture
    // and gate with uDyeStrength (0 until setInk is called).
    tDye: { value: black },
    uDyeStrength: { value: 0 },
    uPlate,
    uNight,
    uNightCurve,
    uNightTint,
    uTextureStrength: { value: grain0 },
    uGradientStrength: { value: 0.17 },
    uBrightnessFactor: { value: 0.6 },
    uBrightnessOffset: { value: 0.4 },
    uFresnelSharpness: { value: 35 },
    uFresnelOpacity: { value: 0.98 },
    uShadowRange: { value: new THREE.Vector2(0.2, 0.42) },
    uShadowOpacity: { value: 0.25 },
    uFluidAmplitude: { value: 0.57 },
    uFluidMagnitude: { value: 0.15 },
    uFluidCoef: { value: new THREE.Vector3(2, 1, 1.5) },
    uHueShift: { value: -0.52 },
    uColorRange: { value: 2 },
    uDepth: { value: depthScale * (meta.depth || 2.4) },
  };

  const material = new THREE.ShaderMaterial({
    vertexShader: reliefHeightVert,
    fragmentShader: reliefFrag,
    uniforms,
    side: THREE.DoubleSide,
  });

  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1, 220, 220), material);
  mesh.frustumCulled = false;
  engine.world.add(mesh);

  let intro = 0;
  let ink = null;

  function place(width, height2, aspect) {
    const viewH = 2 * Math.tan((engine.camera.fov * Math.PI) / 360) * engine.camera.position.z;
    const viewW = viewH * aspect;
    const imgAspect = meta.aspect || 1;
    let w = viewW;
    let h = w / imgAspect;
    if (fit === 'contain') {
      if (h > viewH) { h = viewH; w = h * imgAspect; }
    } else if (h < viewH) {
      h = viewH; w = h * imgAspect;
    }
    mesh.scale.set(w * 1.02, h * 1.02, 1);
  }

  const layer = {
    name: 'relief',
    label: 'Bas-relief wall',
    enabled: true,
    update(dt, time) {
      uniforms.uTime.value = time;
      // The fluid ping-pongs its dye target, so re-point every frame.
      if (ink) uniforms.tDye.value = ink.texture;
      if (intro < 1) {
        intro = Math.min(1, intro + dt / 1.6);
        uniforms.uOpacity.value = engine.reduceMotion ? 1 : intro;
      }
      uniforms.uResolution.value.set(engine.renderer.domElement.width, engine.renderer.domElement.height);
    },
    setSize(w, h, camera) {
      place(w, h, camera.aspect);
      uniforms.uResolution.value.set(Math.floor(w * engine.renderer.getPixelRatio()), Math.floor(h * engine.renderer.getPixelRatio()));
    },
  };

  place(window.innerWidth, window.innerHeight, engine.camera.aspect);
  layer.uniforms = uniforms;
  layer.setEnabled = (v) => {
    layer.enabled = v;
    mesh.visible = v;
  };

  /**
   * Bind a Fluid instance so the ink stains and swells the plate.
   * strength 0 (the default) leaves the shader path inert.
   */
  layer.setInk = (fluid, strength = 0.6) => {
    ink = fluid || null;
    uniforms.uDyeStrength.value = ink ? strength : 0;
    if (!ink) uniforms.tDye.value = black;
  };

  /**
   * Fast-scroll input. v is a signed velocity in [-1, 1]; the shader scales the
   * extrusion by (1 + v * 0.35). Default 0 keeps every earlier frame identical.
   */
  layer.setScrollVelocity = (v) => {
    const c = Math.max(-1, Math.min(1, Number(v) || 0));
    uniforms.uScroll.value = c;
  };
  // Plaster variability, live: grain is how much of the plaster texture shows
  // (0 = bare plate), grainScale is the tiling divisor (big = coarse blobs,
  // small = fine tooth). Both drive the wash behind the plate in step.
  const setGrain = (v) => {
    const g = Math.max(0, Math.min(1, Number(v)));
    uniforms.uTextureStrength.value = g;
    bg.material.uniforms.uTextureStrength.value = g;
  };
  const setGrainScale = (v) => {
    const s = Math.max(0.5, Math.min(24, Number(v) || 10));
    uniforms.uPlasterScale.value = s;
    bg.material.uniforms.uPlasterScale.value = s;
  };
  layer.setGrain = setGrain;
  layer.setGrainScale = setGrainScale;

  layer.destroy = () => {
    engine.world.remove(bg);
    engine.world.remove(mesh);
    bg.geometry.dispose();
    bg.material.dispose();
    mesh.geometry.dispose();
    mesh.material.dispose();
    // The bake files are loaded by this layer; plaster is passed in and shared.
    bake1.dispose();
    bake2.dispose();
    height.dispose();
    if (uniforms.tDye.value === black) black.dispose();
  };
  return layer;
}
