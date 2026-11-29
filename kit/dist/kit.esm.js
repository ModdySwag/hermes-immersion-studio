import*as K from"three";var ze=class{constructor(t){this.canvas=t,this.renderer=new K.WebGLRenderer({canvas:t,antialias:!1,alpha:!1,powerPreference:"high-performance"}),this.renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,1.75)),this.renderer.outputColorSpace=K.LinearSRGBColorSpace,this.renderer.autoClear=!1,this.renderer.info.autoReset=!1,K.ColorManagement.enabled=!1,this.camera=new K.PerspectiveCamera(30,1,1,40),this.camera.position.z=15,this.world=new K.Scene,this.overlay=new K.Scene,this.quadScene=new K.Scene,this.ortho=new K.OrthographicCamera(-1,1,1,-1,0,1),this.quad=new K.Mesh(new K.PlaneGeometry(2,2),new K.ShaderMaterial({vertexShader:"varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }",fragmentShader:"uniform sampler2D tA; varying vec2 vUv; void main(){ gl_FragColor = texture2D(tA, vUv); }",uniforms:{tA:{value:null}},depthTest:!1,depthWrite:!1})),this.quad.frustumCulled=!1,this.quadScene.add(this.quad);let r={minFilter:K.LinearFilter,magFilter:K.LinearFilter,stencilBuffer:!1};this.rtWorld=new K.WebGLRenderTarget(2,2,{...r,depthBuffer:!0}),this.rtComposite=new K.WebGLRenderTarget(2,2,{...r,depthBuffer:!1}),this.layers=[],this.time=0,this.reduceMotion=window.matchMedia("(prefers-reduced-motion: reduce)").matches,this.post=null,this.transition=null,this.resize=this.resize.bind(this),this.tick=this.tick.bind(this),window.addEventListener("resize",this.resize),this.resize()}add(t){return this.layers.push(t),t}setPost(t){this.post=t}resize(){let t=window.innerWidth,r=window.innerHeight;this.renderer.setSize(t,r,!1),this.camera.aspect=t/r,this.camera.updateProjectionMatrix();let o=this.renderer.getPixelRatio(),a=Math.max(2,Math.floor(t*o)),d=Math.max(2,Math.floor(r*o));this.rtWorld.setSize(a,d),this.rtComposite.setSize(a,d),this.post&&this.post.setSize(a,d),this.transition&&this.transition.setSize&&this.transition.setSize(a,d),this.layers.forEach(k=>k.setSize&&k.setSize(t,r,this.camera))}start(){this.clock=new K.Clock,this.running=!0,this.onVisibility=()=>{document.hidden?(this.running=!1,cancelAnimationFrame(this.raf)):this.running||(this.running=!0,this.clock.getDelta(),this.raf=requestAnimationFrame(this.tick))},document.addEventListener("visibilitychange",this.onVisibility),this.raf=requestAnimationFrame(this.tick)}tick(){if(!this.running)return;let t=Math.min(this.clock.getDelta(),.1);this.time+=t;for(let a of this.layers)if(a.enabled!==!1&&a.update)try{a.update(t,this.time,this.camera)}catch(d){a.__errored||(a.__errored=!0,console.error("[layer "+(a.name||"?")+"]",d))}if(this.transition&&this.transition.update)try{this.transition.update(t,this.time)}catch(a){this.transition.__errored||(this.transition.__errored=!0,console.error("[transition]",a))}let r=this.renderer;r.info.reset(),r.setRenderTarget(this.rtWorld),r.clear(),r.render(this.world,this.camera),r.setRenderTarget(this.rtComposite),r.clear(),this.quad.material.uniforms.tA.value=this.rtWorld.texture,r.render(this.quadScene,this.ortho),r.render(this.overlay,this.camera);let o=this.rtComposite;if(this.transition&&this.transition.active){let a=this.transition.compose(r,this.rtComposite);a&&(o=a)}this.post&&this.post.enabled?this.post.render(o,null):(this.quad.material.uniforms.tA.value=o.texture,r.setRenderTarget(null),r.clear(),r.render(this.quadScene,this.ortho)),this.stats={calls:r.info.render.calls,triangles:r.info.render.triangles,points:r.info.render.points,lines:r.info.render.lines,frames:r.info.render.frame},this.raf=requestAnimationFrame(this.tick)}};import*as ee from"three";var Qe=`
precision highp float;

uniform float uTime;
uniform vec2  uResolution;

uniform sampler2D tFlow;
uniform sampler2D tBake1;   // levels 3,4,5 in b,g,r
uniform sampler2D tBake2;   // levels 0,1,2 in b,g,r
uniform sampler2D tPlaster;

uniform float uTextureStrength;
uniform float uGradientStrength;
uniform float uOpacity;
uniform float uExtrudeStrength;
uniform float uPlate;
// Fast-scroll velocity, shared with the vertex stage.
uniform float uScroll;
uniform float uBrightnessFactor;
uniform float uBrightnessOffset;
// Night grade: on a pale page uNight = 0 and the frame is untouched. A dark
// --fx-surface steepens the tone curve instead of scaling it, so the carving
// keeps its contrast on a dark wall (a flat multiply flattened it to black).
uniform float uNight;
uniform vec2 uNightCurve; // x = gamma, y = gain
uniform vec3 uNightTint;  // the page surface, normalised: the night wall takes its hue

uniform float uFresnelSharpness;
uniform float uFresnelOpacity;
uniform vec2  uShadowRange;
uniform float uShadowOpacity;

uniform float uFluidAmplitude;
uniform float uFluidMagnitude;
uniform vec3  uFluidCoef;
uniform float uHueShift;
uniform float uColorRange;

// Ink from a fluid layer (fluid-ink). uDyeStrength 0 disables the whole path,
// so a relief with no fluid layer renders bit-identically to before.
uniform sampler2D tDye;
uniform float uDyeStrength;

varying vec2 vUv;
varying vec3 vPos;
varying vec3 vEye;
varying vec3 vNormal;

float cremap(float value, float start1, float stop1, float start2, float stop2) {
  float r = start2 + (stop2 - start2) * ((value - start1) / (stop1 - start1));
  return clamp(r, min(start2, stop2), max(start2, stop2));
}

vec3 rgb2hsv(vec3 c) {
  vec4 K = vec4(0.0, -1.0 / 3.0, 2.0 / 3.0, -1.0);
  vec4 p = mix(vec4(c.bg, K.wz), vec4(c.gb, K.xy), step(c.b, c.g));
  vec4 q = mix(vec4(p.xyw, c.r), vec4(c.r, p.yzx), step(p.x, c.r));
  float d = q.x - min(q.w, q.y);
  float e = 1.0e-10;
  return vec3(abs(q.z + (q.w - q.y) / (6.0 * d + e)), d / (q.x + e), q.x);
}

vec3 hsv2rgb(vec3 c) {
  vec4 K = vec4(1.0, 2.0 / 3.0, 1.0 / 3.0, 3.0);
  vec3 p = abs(fract(c.xxx + K.xyz) * 6.0 - K.www);
  return c.z * mix(K.xxx, clamp(p - K.xxx, 0.0, 1.0), c.y);
}

vec3 applyFluid(vec3 color, vec4 fluid, vec2 uv, float time, float mask, vec3 normal) {
  float fluidEdges = smoothstep(0.0, 1.0, fluid.b * uFluidMagnitude);

  vec3 normalVector = normal;
  normalVector.z *= uColorRange;
  normalVector = normalize(normalVector);
  vec3 normalColor = rgb2hsv((normalVector + 1.0) / 2.0);
  normalColor.r = fract(normalColor.r + uHueShift);
  vec3 effectColor = hsv2rgb(normalColor);

  return mix(color, effectColor, mask * fluidEdges * uFluidAmplitude);
}

void main() {
  vec2 uvScreen = gl_FragCoord.xy / uResolution;

  vec4 flow = texture2D(tFlow, uvScreen) * 2.0;
  float extrude = mix(flow.b, flow.a, 0.5) * uOpacity * uExtrudeStrength;
  // Fast scroll digs the whole carve one level deeper: the vertex stage lifts
  // the plate, and the stepped bake ramp has to follow it or the pixels barely
  // move (vertex-only measured 0.16 on the frame; the shading shift is what
  // reads). abs() so a reverse flick deepens too.
  extrude = clamp(extrude * (1.0 + uScroll * 0.5) + abs(uScroll) * 0.16, 0.0, 1.0);

  float gradient = mix(1.0, 0.5, length(uvScreen - vec2(0.0, 0.8)));

  vec3 bake1 = texture2D(tBake1, vUv).rgb;
  vec3 bake2 = texture2D(tBake2, vUv).rgb;

  float level0 = bake2.b;
  float level1 = bake2.g;
  float level2 = bake2.r;
  float level3 = bake1.b;
  float level4 = bake1.g;
  float level5 = bake1.r;

  // Stepped depth ramp: the deeper the extrusion, the more lit/shaded bake.
  float o = uPlate;
  o = mix(o, level1, smoothstep(0.0, 0.2, extrude));
  o = mix(o, level2, smoothstep(0.2, 0.4, extrude));
  o = mix(o, level3, smoothstep(0.4, 0.6, extrude));
  o = mix(o, level4, smoothstep(0.6, 0.8, extrude));
  o = mix(o, level5, smoothstep(0.8, 1.0, extrude));

  vec3 color = vec3(o);

  // Plaster grain lives in object space, so it stays put while the plate extrudes.
  vec2 uvPlaster = vPos.xy / 10.0;
  float plaster = texture2D(tPlaster, uvPlaster).g;
  color = mix(color, color * plaster, uTextureStrength);

  color += gradient * 0.7 * uGradientStrength;
  color = color * uBrightnessFactor + uBrightnessOffset;

  // Faceted normal from screen derivatives -> fresnel rim.
  vec3 normal = normalize(cross(dFdx(vEye), dFdy(vEye)));
  float fresnelFactor = abs(dot(normal, vec3(0.0, 0.0, 1.0)));
  float inv = 1.0 - pow(1.0 - fresnelFactor, uFresnelSharpness);

  float waveMask = max(
    smoothstep(1.0, 0.1, mix(inv, 1.0, 1.0 - uFresnelOpacity)),
    smoothstep(uShadowRange.y, uShadowRange.x, level5) * uShadowOpacity
  ) * uOpacity;

  vec4 fluid = texture2D(tFlow, uvScreen);
  color = applyFluid(color, fluid, vUv, uTime, waveMask, normal);

  // Ink stains the plaster rather than sitting on top of it: a multiplicative
  // tint keeps the relief's own shading and grain intact, and the amount is
  // driven by dye density so thin ink stays a wash.
  vec4 dyeC = texture2D(tDye, uvScreen);
  float dyeRaw = max(dyeC.r, max(dyeC.g, dyeC.b));
  float inkAmount = clamp(dyeRaw * 1.8 * uDyeStrength, 0.0, 1.0);
  vec3 inkHue = dyeC.rgb / max(dyeRaw, 1e-4);
  color = mix(color, color * inkHue * 1.15, inkAmount * 0.9);

  // Night grade last, so ink and grain are graded with the wall.
  color = mix(color, pow(max(color, vec3(0.0)), vec3(uNightCurve.x)) * uNightCurve.y * uNightTint, uNight);

  gl_FragColor = vec4(color, 1.0);
}
`,Je=`
precision highp float;

uniform sampler2D tFlow;
uniform sampler2D tHeight;
uniform sampler2D tDye;
uniform float uOpacity;
uniform float uExtrudeStrength;
uniform float uDyeStrength;
uniform float uDepth;
uniform float uScroll;

varying vec2 vUv;
varying vec3 vPos;
varying vec3 vEye;
varying vec3 vNormal;

void main() {
  vUv = uv;
  vPos = position;
  vNormal = normalize(normalMatrix * normal);

  vec4 pos = vec4(position, 1.0);

  vec4 ndc = projectionMatrix * modelViewMatrix * pos;
  vec2 uvScreen = (ndc.xy / ndc.w + 1.0) / 2.0;

  vec4 flow = texture2D(tFlow, uvScreen);
  float extrude = mix(flow.b, flow.a, 0.5) * uOpacity * uExtrudeStrength;
  // Fast scroll (fast-scroll-extrude): deepen the carve for a beat.
  extrude = clamp(extrude * (1.0 + uScroll * 0.35), 0.0, 1.0);

  // Ink swells the wall where it is dense, so the stain reads as pigment in the
  // plaster rather than a decal over it.
  vec4 dyeC = texture2D(tDye, uvScreen);
  float dye = max(dyeC.r, max(dyeC.g, dyeC.b)) * 1.8 * uDyeStrength;
  extrude = max(extrude, clamp(dye, 0.0, 1.0));

  // Displacement comes from a height map instead of baked geometry.
  float h = texture2D(tHeight, uv).r;
  pos.z = h * uDepth;
  pos.z *= mix(0.05, 1.0, extrude);

  vEye = (modelMatrix * vec4(position, 1.0)).xyz - cameraPosition;
  gl_Position = projectionMatrix * modelViewMatrix * pos;
}
`,et=`
precision highp float;

uniform sampler2D tMap;
uniform sampler2D tNoise;
uniform float uTime;
uniform float uFalloff;
uniform float uAlpha;
uniform float uDissipation;
uniform float uDeltaMult;
uniform float uOffset;
uniform float uAspect;
uniform vec2 uMouse;
uniform vec2 uVelocity;
uniform vec2 uMouse2;
uniform vec2 uVelocity2;

varying vec2 vUv;

vec4 getStamp(vec2 velocity, vec2 mouse) {
  vec2 cursor = vUv - mouse;
  cursor.x *= uAspect;

  velocity *= 50.0;
  float magnitude = 1.0 - pow(1.0 - min(1.0, length(velocity)), 2.0);

  vec4 stamp = vec4(velocity, magnitude, 1.0);
  float falloff = smoothstep(uFalloff, 0.0, length(cursor)) * uAlpha;
  return stamp * falloff;
}

void main() {
  vec2 uv = vUv;
  uv.y += uOffset;

  vec4 data = texture2D(tMap, uv);

  float friction = (1.0 / uDissipation) - 1.0;
  float dissipation = 1.0 / (1.0 + (uDeltaMult * friction));
  data *= dissipation;

  float noise  = smoothstep(0.4, 1.0, texture2D(tNoise, (vUv * vec2(uAspect, 1.0)) * 0.35 + vec2(0.01, 0.01) * uTime).g);
  float noise2 = 0.15 + 0.85 * smoothstep(0.4, 1.0, texture2D(tNoise, (vUv * vec2(uAspect, 1.0)) * 0.8 + vec2(0.01, 0.01) * uTime).g);

  vec4 stamp = getStamp(uVelocity, uMouse);
  data += stamp * noise2 * uDeltaMult;

  // Idle wander channel: magnitude only, no directional smear, stronger.
  vec4 stamp2 = getStamp(uVelocity2, uMouse2) * 3.0;
  stamp2.a = stamp2.b;
  stamp2.rg *= 0.0;
  data += stamp2 * noise * uDeltaMult;

  data = min(data, vec4(1.0));
  data.rgb = max(data.rgb, vec3(-1.0));

  gl_FragColor = data;
}
`,tt=`
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 1.0, 1.0);
}
`,rt=`
precision highp float;
uniform sampler2D tPlaster;
uniform float uTextureStrength;
uniform float uGradientStrength;
uniform float uPlate;
uniform float uNight;
uniform vec2 uNightCurve;
uniform vec3 uNightTint;
varying vec2 vUv;

highp float rand(const in vec2 uv) {
  const highp float a = 12.9898, b = 78.233, c = 43758.5453;
  highp float dt = dot(uv.xy, vec2(a, b)), sn = mod(dt, 3.141592653589793);
  return fract(sin(sn) * c);
}

void main() {
  vec3 color = vec3(uPlate);
  float plaster = texture2D(tPlaster, vUv).g;
  color = mix(color, color * plaster, uTextureStrength);

  vec2 uv = vUv + rand(vUv) * 0.01;
  float gradient = mix(1.0, 0.5, length(uv - vec2(0.0, 0.8)));
  color += gradient * 0.7 * uGradientStrength;
  color = color * 0.6 + 0.4;
  color = mix(color, pow(max(color, vec3(0.0)), vec3(uNightCurve.x)) * uNightCurve.y * uNightTint, uNight);

  gl_FragColor = vec4(color, 1.0);
}
`;var ve=`
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`,Ve=`
varying vec2 vUv;
varying vec2 vScreen;
void main() {
  vUv = uv;
  vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  vScreen = (p.xy / p.w + 1.0) / 2.0;
  gl_Position = p;
}
`,We=`
precision highp float;

uniform sampler2D tMap;
uniform sampler2D tScene;
uniform sampler2D tFlow;
uniform sampler2D tNoise;
uniform vec2  uMouse;
uniform float uTime;
uniform float uHover;
uniform float uAspect;
uniform float uNoiseScale;
uniform float uDesaturate;

varying vec2 vUv;
varying vec2 vScreen;

void main() {
  vec4 flow = texture2D(tFlow, vScreen);

  vec2 mouseDiff = uMouse - vScreen;
  mouseDiff.x *= uAspect;
  float falloff = smoothstep(uHover * 0.7 + sin(uTime) * 0.05, 0.0, length(mouseDiff));

  vec2 noiseUv = vUv * uNoiseScale + vec2(-0.001, -0.002) * uTime;
  float n = texture2D(tNoise, noiseUv).g;
  float mask = smoothstep(0.3, 0.45, falloff * uHover * n);

  vec2 uv = vUv + flow.rg * 0.02 * uHover - flow.rg * flow.b * 0.1;

  vec4 img = texture2D(tMap, uv);
  float grey = dot(img.rgb, vec3(0.299, 0.587, 0.114));
  vec3 color = mix(img.rgb, vec3(grey), mask * uDesaturate);

  vec3 behind = texture2D(tScene, vScreen).rgb;
  color = mix(color, behind, mask * 0.35);
  color *= 1.0 - uHover * 0.18;

  gl_FragColor = vec4(color, 1.0);
}
`,Le=`
precision highp float;
uniform sampler2D tMap;
uniform float uThreshold;
uniform vec2 uTexel;
varying vec2 vUv;
void main() {
  vec3 c = texture2D(tMap, vUv).rgb;
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  // Soft-knee bright pass: only the energy ABOVE the threshold reaches bloom.
  // The old version smoothstepped the colour itself, which re-adds the base
  // level and turns any pale surface into a white frame (a 0.745 wall bloomed
  // straight past 1.0).
  float excess = max(l - uThreshold, 0.0);
  float k = smoothstep(0.0, 0.15, excess) * (excess / max(l, 1e-4));
  gl_FragColor = vec4(c * k, 1.0);
}
`,Ue=`
precision highp float;
uniform sampler2D tMap;
uniform vec2 uDir;
varying vec2 vUv;
void main() {
  // 9-tap gaussian, weights normalised
  float w[5];
  w[0] = 0.2270270270; w[1] = 0.1945945946; w[2] = 0.1216216216; w[3] = 0.0540540541; w[4] = 0.0162162162;
  vec3 sum = texture2D(tMap, vUv).rgb * w[0];
  for (int i = 1; i < 5; i++) {
    vec2 o = uDir * float(i);
    sum += texture2D(tMap, vUv + o).rgb * w[i];
    sum += texture2D(tMap, vUv - o).rgb * w[i];
  }
  gl_FragColor = vec4(sum, 1.0);
}
`,Be=`
precision highp float;
uniform sampler2D tMap;
uniform sampler2D tBloom;
uniform float uBloom;
uniform float uSplit;
uniform vec2 uResolution;
varying vec2 vUv;
void main() {
  vec2 dir = vUv - 0.5;
  vec2 off = dir * uSplit / uResolution;
  vec3 base;
  base.r = texture2D(tMap, vUv + off).r;
  base.g = texture2D(tMap, vUv).g;
  base.b = texture2D(tMap, vUv - off).b;
  vec3 bloom = texture2D(tBloom, vUv).rgb;
  vec3 color = base + bloom * uBloom;
  gl_FragColor = vec4(color, 1.0);
}
`,Ie=`
attribute float aSeed;
attribute float aSize;
uniform float uTime;
uniform float uPixelRatio;
uniform vec2 uBounds;
// On a pale wall the motes are texture; on a dark scene (--fx-surface dark)
// they are the subject, and a 0.6-2.5 px point reads as noise. Scale them up.
uniform float uSizeScale;
varying float vTwinkle;
varying float vSeed;

void main() {
  vSeed = aSeed;
  float t = uTime * (0.12 + 0.1 * fract(aSeed * 7.31)) + aSeed * 6.2831;
  vec3 p = position;
  p.x += sin(t * 1.7 + position.y * 0.3) * 1.3;
  p.y += sin(t * 2.3 + position.x * 0.21) * 0.9 + mod(uTime * 0.08 + aSeed, 1.0) * 2.0 - 1.0;
  p.z += cos(t * 1.3) * 0.6;

  vTwinkle = 0.35 + 0.65 * pow(0.5 + 0.5 * sin(uTime * 2.2 + aSeed * 31.0), 3.0);

  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = uSizeScale * aSize * uPixelRatio * (14.0 / -mv.z);
}
`,Oe=`
precision highp float;
uniform vec3 uWarm;
uniform vec3 uCool;
varying float vTwinkle;
varying float vSeed;
void main() {
  vec2 d = gl_PointCoord - 0.5;
  float r = length(d);
  float core = smoothstep(0.5, 0.0, r);
  float halo = smoothstep(0.5, 0.15, r) * 0.35;
  float a = (core * core * 0.9 + halo) * vTwinkle;
  vec3 col = mix(uWarm, uCool, step(0.75, fract(vSeed * 13.7)));
  gl_FragColor = vec4(col * a, a);
}
`,_e=`
attribute float aSeed;
attribute float aSize;
uniform float uTime;
uniform float uPixelRatio;
uniform float uSizeScale;
uniform float uMoteSize;
uniform float uDrift;
varying float vEdge;
varying float vSeed;

void main() {
  vSeed = aSeed;
  float t = uTime * (0.06 + 0.05 * fract(aSeed * 7.31)) + aSeed * 6.2831;
  vec3 p = position;
  p.x += sin(t * 1.3 + position.y * 0.25) * 1.6;
  // Settling dust: a slow, per-mote fall, not the fireflies' upward float.
  p.y -= mod(uTime * 0.035 * uDrift + aSeed, 1.0) * 2.6 * uDrift;
  p.z += cos(t * 1.1) * 0.5;

  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  vec2 screen = gl_Position.xy / gl_Position.w * 0.5 + 0.5;
  vEdge = smoothstep(0.0, 0.28, screen.y) * smoothstep(1.0, 0.72, screen.y);
  gl_PointSize = uSizeScale * uMoteSize * aSize * uPixelRatio * (14.0 / -mv.z);
}
`,Ge=`
precision highp float;
uniform vec3 uWarm;
uniform vec3 uCool;
uniform float uOpacity;
varying float vEdge;
varying float vSeed;
void main() {
  vec2 d = gl_PointCoord - 0.5;
  float r = length(d);
  float core = smoothstep(0.5, 0.0, r);
  float a = core * core * 0.8 * vEdge * uOpacity;
  vec3 col = mix(uWarm, uCool, step(0.6, fract(vSeed * 13.7)));
  gl_FragColor = vec4(col * a, a);
}
`,qe=`
precision highp float;
uniform sampler2D tFrom;
uniform sampler2D tLive;
uniform sampler2D tNoise;
uniform float uProgress;
uniform vec2  uDir;
uniform float uNoiseScale;
uniform float uFeather;
uniform float uSmear;
uniform vec3  uInk;
uniform float uInkAmount;
varying vec2 vUv;

void main() {
  float n  = texture2D(tNoise, vUv * uNoiseScale).g;
  float n2 = texture2D(tNoise, vUv * uNoiseScale * 2.7 + vec2(0.37, 0.11)).g;

  // Position along the sweep, torn by two noise octaves. The tear is kept small:
  // a large one spreads the front over half the frame and the wipe reads as a
  // haze. The edge is legible because of the core term below, not the tear.
  float along = dot(vUv - 0.5, uDir) + 0.5;
  along += (n - 0.5) * 0.20 + (n2 - 0.5) * 0.06;

  float front = mix(-uFeather, 1.0 + uFeather, uProgress);
  float d = abs(along - front);
  float band = 1.0 - smoothstep(0.0, max(uFeather * 2.2, 1e-3), d);   // halo
  float core = 1.0 - smoothstep(0.0, max(uFeather * 0.45, 1e-3), d);  // the line
  float edge = smoothstep(front - uFeather, front + uFeather, along);

  // Smear: samples near the front slide along the sweep, strongest on the line,
  // so the wall reads as ink pushed across it, not a mask sliding over a photo.
  vec2 off = uDir * (n2 - 0.5) * uSmear * 0.10 * (0.35 * band + 0.65 * core);
  off += vec2(-uDir.y, uDir.x) * (n - 0.5) * uSmear * 0.03 * band;
  vec3 a = texture2D(tFrom, clamp(vUv + off, 0.0, 1.0)).rgb;
  vec3 b = texture2D(tLive, clamp(vUv + off * 0.35, 0.0, 1.0)).rgb;
  vec3 col = mix(a, b, edge);

  // The seam: a dark line on the front inside a softer halo. Without the core
  // the two halves of a same-image wipe are identical and the pass is invisible.
  float seam = min(1.0, band * (0.22 + 0.20 * n) + core * 0.85);
  col = mix(col, uInk * 0.42, seam * uInkAmount);
  gl_FragColor = vec4(col, 1.0);
}
`;var je=class{constructor(t,{size:r=256,falloff:o=.38,alpha:a=1,dissipation:d=.953,noiseTexture:k}){this.renderer=t,this.uniform={value:null},this.mouse=new ee.Vector2(.5,.5),this.velocity=new ee.Vector2,this.mouse2=new ee.Vector2(-1,-1),this.velocity2=new ee.Vector2,this.aspect=1,this.target=new ee.Vector2(.5,.5),this.prev=new ee.Vector2(.5,.5);let w={type:ee.UnsignedByteType,depthBuffer:!1,stencilBuffer:!1,minFilter:ee.LinearFilter,magFilter:ee.LinearFilter};this.read=new ee.WebGLRenderTarget(r,r,w),this.write=new ee.WebGLRenderTarget(r,r,w),this.uniform.value=this.read.texture,this.material=new ee.ShaderMaterial({vertexShader:ve,fragmentShader:et,depthTest:!1,depthWrite:!1,uniforms:{tMap:this.uniform,tNoise:{value:k},uTime:{value:0},uFalloff:{value:o*.5},uAlpha:{value:a},uDissipation:{value:d},uDeltaMult:{value:1},uOffset:{value:0},uAspect:{value:1},uMouse:{value:this.mouse},uVelocity:{value:this.velocity},uMouse2:{value:this.mouse2},uVelocity2:{value:this.velocity2}}}),this.scene=new ee.Scene,this.camera=new ee.OrthographicCamera(-1,1,1,-1,0,1);let p=new ee.Mesh(new ee.PlaneGeometry(2,2),this.material);p.frustumCulled=!1,this.scene.add(p)}setFalloff(t){this.material.uniforms.uFalloff.value=t*.5}setDissipation(t){this.material.uniforms.uDissipation.value=t}pointer(t,r){this.target.set(t,r)}update(t){let r=this.material.uniforms;r.uAspect.value=this.aspect,r.uTime.value+=t,r.uDeltaMult.value=Math.min(t*1e3,32)/16,this.prev.copy(this.mouse),this.mouse.lerp(this.target,.4);let o=this.mouse.clone().sub(this.prev);this.velocity.lerp(o,o.length()>1e-4?.1:.04);let a=this.renderer.getRenderTarget();this.renderer.setRenderTarget(this.write),this.renderer.render(this.scene,this.camera),this.renderer.setRenderTarget(a);let d=this.read;this.read=this.write,this.write=d,this.uniform.value=this.read.texture}},$e=class{constructor(t,{minDelay:r=1,maxDelay:o=3,enabled:a=!0}={}){this.flowmap=t,this.minDelay=r,this.maxDelay=o,this.enabled=a,this.next=0,this.target=new ee.Vector2(.5,.5)}update(t,r){let o=this.flowmap;if(!this.enabled){o.mouse2.set(-1,-1),o.velocity2.set(0,0);return}r>=this.next&&(this.target.set(.28+Math.random()*.44,.3+Math.random()*.4),this.next=r+this.minDelay+Math.random()*(this.maxDelay-this.minDelay)),o.mouse2.lerp(this.target,.03),o.velocity2.set(.6,.6)}};import*as Z from"three";var He=class{constructor(t,{sim:r=128,dye:o=256}={}){this.renderer=t;let a={minFilter:Z.LinearFilter,magFilter:Z.LinearFilter,depthBuffer:!1,stencilBuffer:!1,type:Z.UnsignedByteType};this.simSize=r,this.dyeSize=o,this.velRT=[new Z.WebGLRenderTarget(r,r,a),new Z.WebGLRenderTarget(r,r,a)],this.dyeRT=[new Z.WebGLRenderTarget(o,o,a),new Z.WebGLRenderTarget(o,o,a)];let d=(u,n)=>{let b=new Z.ShaderMaterial({vertexShader:ve,fragmentShader:u,uniforms:n,depthTest:!1,depthWrite:!1}),c=new Z.Scene,i=new Z.Mesh(new Z.PlaneGeometry(2,2),b);i.frustumCulled=!1,c.add(i);let R=new Z.OrthographicCamera(-1,1,1,-1,0,1);return{m:b,scene:c,camera:R}},k=`
      precision highp float;
      uniform sampler2D tPrev;
      uniform sampler2D tVel;
      uniform float uDt;
      uniform float uDecay;
      varying vec2 vUv;
      vec2 backtrace() {
        vec2 vel = texture2D(tVel, vUv).xy * 2.0 - 1.0;
        return vUv - vel * uDt;
      }
      float insideOf(vec2 uv) {
        return step(0.0, uv.x) * step(uv.x, 1.0) * step(0.0, uv.y) * step(uv.y, 1.0);
      }`;this.advectVel=d(k+`
      void main() {
        vec2 uv = backtrace();
        vec2 v = (texture2D(tPrev, clamp(uv, 0.0, 1.0)).xy * 2.0 - 1.0) * uDecay * insideOf(uv);
        gl_FragColor = vec4(v * 0.5 + 0.5, 0.5, 1.0);
      }`,{tPrev:{value:null},tVel:{value:null},uDt:{value:.016},uDecay:{value:.965}}),this.advectDye=d(k+`
      void main() {
        vec2 uv = backtrace();
        vec3 c = texture2D(tPrev, clamp(uv, 0.0, 1.0)).rgb * uDecay * insideOf(uv);
        gl_FragColor = vec4(c, 1.0);
      }`,{tPrev:{value:null},tVel:{value:null},uDt:{value:.016},uDecay:{value:.992}});let w=`
      precision highp float;
      uniform sampler2D tPrev;
      uniform vec2 uPoint;
      uniform float uRadius;
      uniform float uAspect;
      varying vec2 vUv;
      float lobe() {
        vec2 d = vUv - uPoint;
        d.x *= uAspect;
        return exp(-dot(d, d) / (uRadius * uRadius));
      }`;this.splatVel=d(w+`
      uniform vec2 uDelta;
      void main() {
        vec2 v = (texture2D(tPrev, vUv).xy * 2.0 - 1.0) + uDelta * lobe();
        float m = length(v);
        if (m > 1.0) v /= m;
        gl_FragColor = vec4(v * 0.5 + 0.5, 0.5, 1.0);
      }`,{tPrev:{value:null},uPoint:{value:new Z.Vector2(.5,.5)},uDelta:{value:new Z.Vector2},uRadius:{value:.06},uAspect:{value:1}}),this.splatDye=d(w+`
      uniform vec3 uColor;
      void main() {
        vec4 prev = texture2D(tPrev, vUv);
        gl_FragColor = vec4(prev.rgb + uColor * lobe(), 1.0);
      }`,{tPrev:{value:null},uPoint:{value:new Z.Vector2(.5,.5)},uColor:{value:new Z.Vector3},uRadius:{value:.06},uAspect:{value:1}});let p=t.getClearColor(new Z.Color),x=t.getClearAlpha();t.setClearColor(8421504,1);for(let u of this.velRT)t.setRenderTarget(u),t.clear();t.setRenderTarget(null),t.setClearColor(p,x),this.index=0,this.dyeIndex=0,this.texture=this.dyeRT[0].texture,this.aspect=1}dispose(){for(let t of[...this.velRT,...this.dyeRT])t.dispose();for(let t of[this.advectVel,this.advectDye,this.splatVel,this.splatDye])t.scene.traverse(r=>{r.geometry&&r.geometry.dispose(),r.material&&r.material.dispose()})}get splatPass(){return this.splatDye}setAspect(t){this.aspect=t,this.splatVel.m.uniforms.uAspect.value=t,this.splatDye.m.uniforms.uAspect.value=t}_pass(t,r){let o=this.renderer.getRenderTarget();this.renderer.setRenderTarget(r),this.renderer.render(t.scene,t.camera),this.renderer.setRenderTarget(o)}splat(t,r,o,a,d,k=.06){let w=this.splatVel.m.uniforms;w.uPoint.value.set(t,r),w.uRadius.value=k,w.uDelta.value.set(o,a),w.uAspect.value=this.aspect,w.tPrev.value=this.velRT[this.index].texture,this._pass(this.splatVel,this.velRT[1-this.index]),this.index=1-this.index;let p=this.splatDye.m.uniforms;p.uPoint.value.set(t,r),p.uRadius.value=k,p.uColor.value.set(d[0],d[1],d[2]),p.uAspect.value=this.aspect,p.tPrev.value=this.dyeRT[this.dyeIndex].texture,this._pass(this.splatDye,this.dyeRT[1-this.dyeIndex]),this.dyeIndex=1-this.dyeIndex,this.texture=this.dyeRT[this.dyeIndex].texture}update(t){let r=Math.min(Math.max(t,5e-4),.05),o=this.advectVel.m.uniforms;o.uDt.value=r*4,o.uDecay.value=.965,o.tPrev.value=this.velRT[this.index].texture,o.tVel.value=this.velRT[this.index].texture,this._pass(this.advectVel,this.velRT[1-this.index]),this.index=1-this.index;let a=this.advectDye.m.uniforms;a.uDt.value=r*4,a.uDecay.value=.992,a.tPrev.value=this.dyeRT[this.dyeIndex].texture,a.tVel.value=this.velRT[this.index].texture,this._pass(this.advectDye,this.dyeRT[1-this.dyeIndex]),this.dyeIndex=1-this.dyeIndex,this.texture=this.dyeRT[this.dyeIndex].texture}};import*as ne from"three";var De=class{constructor(t){this.material=t,this.scene=new ne.Scene,this.camera=new ne.OrthographicCamera(-1,1,1,-1,0,1);let r=new ne.Mesh(new ne.PlaneGeometry(2,2),t);r.frustumCulled=!1,this.scene.add(r)}render(t,r){t.setRenderTarget(r),t.clear(),t.render(this.scene,this.camera)}},Ye=class{constructor(t,{threshold:r=.8,bloom:o=.25,split:a=0}={}){this.renderer=t,this.enabled=!0,this.bloom=o,this.split=a;let d={minFilter:ne.LinearFilter,magFilter:ne.LinearFilter,depthBuffer:!1,stencilBuffer:!1};this.rtBright=new ne.WebGLRenderTarget(2,2,d),this.rtBlurA=new ne.WebGLRenderTarget(2,2,d),this.rtBlurB=new ne.WebGLRenderTarget(2,2,d),this.bright=new De(new ne.ShaderMaterial({vertexShader:ve,fragmentShader:Le,uniforms:{tMap:{value:null},uThreshold:{value:r},uTexel:{value:new ne.Vector2}},depthTest:!1,depthWrite:!1})),this.blur=new De(new ne.ShaderMaterial({vertexShader:ve,fragmentShader:Ue,uniforms:{tMap:{value:null},uDir:{value:new ne.Vector2}},depthTest:!1,depthWrite:!1})),this.composite=new De(new ne.ShaderMaterial({vertexShader:ve,fragmentShader:Be,uniforms:{tMap:{value:null},tBloom:{value:null},uBloom:{value:o},uSplit:{value:a},uResolution:{value:new ne.Vector2(1,1)}},depthTest:!1,depthWrite:!1}))}setSize(t,r){let o=Math.max(2,Math.floor(t/4)),a=Math.max(2,Math.floor(r/4));this.rtBright.setSize(o,a),this.rtBlurA.setSize(o,a),this.rtBlurB.setSize(o,a),this.composite.material.uniforms.uResolution.value.set(t,r),this.blur.material.uniforms.uDir.value.set(1/o,0)}render(t,r){let o=this.bright.material.uniforms;o.tMap.value=t.texture,o.uTexel.value.set(1/t.width,1/t.height),this.bright.render(this.renderer,this.rtBright);let a=this.blur.material.uniforms;a.tMap.value=this.rtBright.texture,a.uDir.value.set(1.4/this.rtBright.width,0),this.blur.render(this.renderer,this.rtBlurA),a.tMap.value=this.rtBlurA.texture,a.uDir.value.set(0,1.4/this.rtBright.height),this.blur.render(this.renderer,this.rtBlurB);let d=this.composite.material.uniforms;d.tMap.value=t.texture,d.tBloom.value=this.rtBlurB.texture,d.uBloom.value=this.bloom,d.uSplit.value=this.split,this.composite.render(this.renderer,r)}};import*as at from"three";var Fe={ink:[.16,.55,.55],accent:[1,.86,.62],cool:[.72,.86,1],surface:[.85,.845,.81]},Ae=e=>Math.min(1,Math.max(0,e));function Ne(e,t){if(!e)return t.slice();let r=String(e).trim(),o=/^#([0-9a-f]{3})$/i.exec(r);if(o)return o[1].split("").map(a=>parseInt(a+a,16)/255);if(o=/^#([0-9a-f]{6})$/i.exec(r),o)return[0,2,4].map(a=>parseInt(o[1].slice(a,a+2),16)/255);if(o=/^rgba?\(([^)]+)\)$/i.exec(r),o){let a=o[1].split(/[,\s/]+/).filter(Boolean).map(Number);if(a.length>=3&&a.slice(0,3).every(d=>!Number.isNaN(d)))return a.slice(0,3).map(d=>Ae(d/255))}return t.slice()}function te(e){let t=e||(typeof document<"u"?document.documentElement:null);if(!t||typeof getComputedStyle!="function")return{...Fe,present:!1};let r=getComputedStyle(t),o=d=>(r.getPropertyValue(d)||"").trim();return{ink:Ne(o("--fx-ink"),Fe.ink),accent:Ne(o("--fx-accent"),Fe.accent),cool:Ne(o("--fx-cool"),Fe.cool),surface:Ne(o("--fx-surface"),Fe.surface),present:o("--fx-ink")!==""}}var Se=e=>.2126*e[0]+.7152*e[1]+.0722*e[2];function Ee(e,t,r=.45){if(!Array.isArray(e)||e.length<3)return t.slice();let o=Math.abs(e[0]-t[0])+Math.abs(e[1]-t[1])+Math.abs(e[2]-t[2]);if(o<=r||o===0)return[Ae(e[0]),Ae(e[1]),Ae(e[2])];let a=r/o;return[0,1,2].map(d=>Ae(t[d]+(e[d]-t[d])*a))}function Xe(e){return Se(e.surface)>.5}var Ce=e=>new at.Vector3(e[0],e[1],e[2]);import*as re from"three";var nt=.54504,it=()=>{let e=new re.DataTexture(new Uint8Array([0,0,0,255]),1,1);return e.needsUpdate=!0,e};async function st(e,t,{pack:r,plaster:o,fit:a="cover",depthScale:d=.5}){let k=new re.TextureLoader,w=`${r}/`,p=await(await fetch(`${w}meta.json`)).json(),x=async N=>{let V=await k.loadAsync(`${w}${N}`);return V.colorSpace=re.NoColorSpace,V.wrapS=V.wrapT=re.ClampToEdgeWrapping,V.needsUpdate=!0,V},[u,n,b]=await Promise.all([x(p.packed01),x(p.packed02),x(p.heightmap||"height.png")]),c={value:p.plate||nt},i=it(),R=te(),h={value:Se(R.surface)<.5?1:0},T={value:new re.Vector2(3.6,.55)},y=Math.max(R.surface[0],R.surface[1],R.surface[2],1e-4),s={value:new re.Vector3(R.surface[0]/y,R.surface[1]/y,R.surface[2]/y)},m=new re.Mesh(new re.PlaneGeometry(2,2),new re.ShaderMaterial({vertexShader:tt,fragmentShader:rt,depthTest:!1,depthWrite:!1,uniforms:{tPlaster:{value:o},uTextureStrength:{value:1},uGradientStrength:{value:.17},uPlate:c,uNight:h,uNightCurve:T,uNightTint:s}}));m.frustumCulled=!1,m.renderOrder=-1,e.world.add(m);let M={uTime:{value:0},uResolution:{value:new re.Vector2(1,1)},uOpacity:{value:0},uExtrudeStrength:{value:1},uScroll:{value:0},tFlow:t.uniform,tBake1:{value:u},tBake2:{value:n},tHeight:{value:b},tPlaster:{value:o},tDye:{value:i},uDyeStrength:{value:0},uPlate:c,uNight:h,uNightCurve:T,uNightTint:s,uTextureStrength:{value:1},uGradientStrength:{value:.17},uBrightnessFactor:{value:.6},uBrightnessOffset:{value:.4},uFresnelSharpness:{value:35},uFresnelOpacity:{value:.98},uShadowRange:{value:new re.Vector2(.2,.42)},uShadowOpacity:{value:.25},uFluidAmplitude:{value:.57},uFluidMagnitude:{value:.15},uFluidCoef:{value:new re.Vector3(2,1,1.5)},uHueShift:{value:-.52},uColorRange:{value:2},uDepth:{value:d*(p.depth||2.4)}},A=new re.ShaderMaterial({vertexShader:Je,fragmentShader:Qe,uniforms:M,side:re.DoubleSide}),C=new re.Mesh(new re.PlaneGeometry(1,1,220,220),A);C.frustumCulled=!1,e.world.add(C);let z=0,P=null;function E(N,V,B){let Y=2*Math.tan(e.camera.fov*Math.PI/360)*e.camera.position.z,X=Y*B,F=p.aspect||1,q=X,f=q/F;a==="contain"?f>Y&&(f=Y,q=f*F):f<Y&&(f=Y,q=f*F),C.scale.set(q*1.02,f*1.02,1)}let S={name:"relief",label:"Bas-relief wall",enabled:!0,update(N,V){M.uTime.value=V,P&&(M.tDye.value=P.texture),z<1&&(z=Math.min(1,z+N/1.6),M.uOpacity.value=e.reduceMotion?1:z),M.uResolution.value.set(e.renderer.domElement.width,e.renderer.domElement.height)},setSize(N,V,B){E(N,V,B.aspect),M.uResolution.value.set(Math.floor(N*e.renderer.getPixelRatio()),Math.floor(V*e.renderer.getPixelRatio()))}};return E(window.innerWidth,window.innerHeight,e.camera.aspect),S.uniforms=M,S.setEnabled=N=>{S.enabled=N,C.visible=N},S.setInk=(N,V=.6)=>{P=N||null,M.uDyeStrength.value=P?V:0,P||(M.tDye.value=i)},S.setScrollVelocity=N=>{let V=Math.max(-1,Math.min(1,Number(N)||0));M.uScroll.value=V},S.destroy=()=>{e.world.remove(m),e.world.remove(C),m.geometry.dispose(),m.material.dispose(),C.geometry.dispose(),C.material.dispose(),u.dispose(),n.dispose(),b.dispose(),M.tDye.value===i&&i.dispose()},S}import*as ce from"three";async function lt(e,t,{images:r,noise:o,layout:a=[]}){let d=new ce.TextureLoader,k=await Promise.all(r.map(c=>d.loadAsync(c))),w=new ce.Group;e.overlay.add(w);let p=k.map((c,i)=>{c.colorSpace=ce.NoColorSpace,c.wrapS=c.wrapT=ce.ClampToEdgeWrapping,c.anisotropy=4;let R=c.image&&c.image.width/c.image.height||.75,l=5.6,v=l*R,h={tMap:{value:c},tScene:{value:e.rtWorld.texture},tFlow:t.uniform,tNoise:{value:o},uMouse:{value:new ce.Vector2(.5,.5)},uTime:{value:0},uHover:{value:0},uAspect:{value:1},uNoiseScale:{value:1.6+i*.25},uDesaturate:{value:.92}},T=new ce.Mesh(new ce.PlaneGeometry(v,l,24,24),new ce.ShaderMaterial({vertexShader:Ve,fragmentShader:We,uniforms:h,side:ce.DoubleSide})),y=a[i]||{x:(i-(k.length-1)/2)*(v+.9),y:0,z:0};return T.position.set(y.x,y.y,y.z),w.add(T),{mesh:T,uniforms:h,hover:0,hoverTarget:0,base:T.position.clone(),baseScale:1}}),x=new ce.Raycaster,u=new ce.Vector2,n={x:.5,y:.5},b={name:"cards",label:"Media cards",enabled:!0,pointer(c){n=c},update(c,i){x.setFromCamera(u.set(n.x*2-1,n.y*2-1),e.camera);let R=x.intersectObjects(w.children,!1),l=R[0]?R[0].object:null;for(let v of p){v.hoverTarget=v.mesh===l?1:0,v.hover+=(v.hoverTarget-v.hover)*Math.min(1,c*8);let h=v.uniforms;h.uHover.value=v.hover,h.uTime.value=i,h.uMouse.value.set(n.x,n.y),h.uAspect.value=e.camera.aspect,h.tScene.value=e.rtWorld.texture,v.mesh.position.z=v.base.z+v.hover*.35;let T=1+v.hover*.015;v.mesh.scale.setScalar(T)}},setSize(c,i){let l=0;p.forEach(s=>l+=s.mesh.geometry.parameters.width*(s.baseScale||1)+.9);let v=-l/2+.9/2;p.forEach(s=>{let m=s.mesh.geometry.parameters.width;s.base.x=v+m/2,s.mesh.position.x=s.base.x,v+=m+.9});let T=2*Math.tan(e.camera.fov*Math.PI/360)*e.camera.position.z*e.camera.aspect,y=Math.min(1,T*.92/Math.max(l,.001));w.scale.setScalar(y)},setEnabled(c){b.enabled=c,w.visible=c},setDesaturate(c){p.forEach(i=>i.uniforms.uDesaturate.value=c)},destroy(){e.overlay.remove(w);for(let c of p)c.mesh.geometry.dispose(),c.mesh.material.dispose();k.forEach(c=>c.dispose())}};return b}import*as he from"three";function ut(e,{count:t=260,spread:r=26,heightRange:o=9,z:a=2.6,color:d=null,cool:k=null}={}){let w=new Float32Array(t*3),p=new Float32Array(t),x=new Float32Array(t);for(let h=0;h<t;h++)w[h*3]=(Math.random()-.5)*r,w[h*3+1]=(Math.random()-.5)*o,w[h*3+2]=a+(Math.random()-.5)*3.5,p[h]=Math.random(),x[h]=.5+Math.random()*1.6;let u=new he.BufferGeometry;u.setAttribute("position",new he.BufferAttribute(w,3)),u.setAttribute("aSeed",new he.BufferAttribute(p,1)),u.setAttribute("aSize",new he.BufferAttribute(x,1));let n=te(),b=d?Ee(d,n.accent):n.accent.slice(),c=k?Ee(k,n.cool):n.cool.slice(),i=Se(n.surface)<.5?3.4:1,R={uTime:{value:0},uPixelRatio:{value:e.renderer.getPixelRatio()},uBounds:{value:new he.Vector2(r,o)},uSizeScale:{value:i},uWarm:{value:new he.Vector3(b[0],b[1],b[2])},uCool:{value:new he.Vector3(c[0],c[1],c[2])}},l=new he.ShaderMaterial({vertexShader:Ie,fragmentShader:Oe,uniforms:R,transparent:!0,depthWrite:!1,blending:he.AdditiveBlending}),v=new he.Points(u,l);return v.frustumCulled=!1,e.world.add(v),{name:"fireflies",label:"Fireflies",enabled:!0,update(h,T){R.uTime.value=T},setSize(){R.uPixelRatio.value=e.renderer.getPixelRatio()},setEnabled(h){this.enabled=h,v.visible=h},destroy(){e.world.remove(v),u.dispose(),l.dispose()}}}import*as we from"three";function ct(e,t,{color:r=null,radius:o=.07,strength:a=1,opacity:d=.85,mode:k=null,idle:w=!0}={}){let p=te();r=r?Ee(r,p.ink):p.ink.slice(),k||(k=Xe(p)?"stain":"glow");let x=new He(e.renderer,{sim:128,dye:256}),u=Math.max(r[0],r[1],r[2],.001),n=k!=="glow",b=!!e.reduceMotion,c=new we.ShaderMaterial({vertexShader:ve,fragmentShader:`
      precision highp float;
      uniform sampler2D tDye;
      uniform float uOpacity;
      uniform float uInkPeak;
      uniform float uStain;
      varying vec2 vUv;
      void main() {
        vec3 c = texture2D(tDye, vUv).rgb;
        float d = max(c.r, max(c.g, c.b));
        if (uStain > 0.5) {
          vec3 tint = c / max(d, 1e-4);
          // 1.0 = one full-strength splat of this ink, so opacity reads as
          // "how much ink", not "how bright".
          float a = clamp(d / uInkPeak * uOpacity, 0.0, 1.0);
          gl_FragColor = vec4(mix(vec3(1.0), tint, a), 1.0);
        } else {
          gl_FragColor = vec4(c * uOpacity, 1.0);
        }
      }`,uniforms:{tDye:{value:null},uOpacity:{value:d},uInkPeak:{value:u},uStain:{value:n?1:0}},transparent:!0,depthTest:!1,depthWrite:!1,blending:n?we.MultiplyBlending:we.AdditiveBlending,premultipliedAlpha:n}),i=new we.Mesh(new we.PlaneGeometry(2,2),c);i.frustumCulled=!1,i.renderOrder=10,e.overlay.add(i);let R=s=>[r[0]*s,r[1]*s,r[2]*s];x.splat(.5,.5,0,0,R(1),o*1.6),c.uniforms.tDye.value=x.texture;let l=new we.Vector2(.5,.5),v=0,h=.5,T=.5;return{name:"fluid-ink",label:"Fluid ink",enabled:!0,object:i,fluid:x,mode:k,get texture(){return x.texture},update(s,m){if(!b){let M=t.mouse,A=M.x-l.x,C=M.y-l.y;if(l.copy(M),Math.abs(A)+Math.abs(C)>8e-4&&x.splat(M.x,M.y,A*26*a,C*26*a,r,o),w){v+=s;let z=.5+.3*Math.sin(v*.31)*Math.cos(v*.11),P=.5+.26*Math.sin(v*.23+1.7),E=(z-h)*8*a,S=(P-T)*8*a;x.splat(z,P,E,S,R(.1),o*1.8),h=z,T=P}x.update(s)}c.uniforms.tDye.value=x.texture,c.uniforms.uOpacity.value=d},setSize(s,m){x.setAspect(s/m),t.aspect=s/m},setEnabled(s){this.enabled=s,i.visible=s},destroy(){e.overlay.remove(i),i.geometry.dispose(),c.dispose(),x.dispose()},setColor(s){r=Ee(s,te().ink),c.uniforms.uInkPeak.value=Math.max(r[0],r[1],r[2],.001)},setRadius(s){o=s},setOpacity(s){d=s,c.uniforms.uOpacity.value=s},setStrength(s){a=s}}}import*as oe from"three";var Pe=8;function dt(){let e=document.createElement("canvas");e.width=256,e.height=128;let t=e.getContext("2d");t.beginPath(),t.moveTo(246,64),t.bezierCurveTo(224,30,150,22,92,52),t.bezierCurveTo(72,62,72,66,92,76),t.bezierCurveTo(150,106,224,98,246,64),t.closePath(),t.fillStyle="rgba(255,255,255,0.98)",t.fill(),t.beginPath(),t.moveTo(98,64),t.lineTo(14,18),t.quadraticCurveTo(44,64,14,110),t.closePath(),t.fillStyle="rgba(255,255,255,0.60)",t.fill(),t.beginPath(),t.moveTo(154,78),t.quadraticCurveTo(124,100,172,90),t.closePath(),t.fillStyle="rgba(255,255,255,0.48)",t.fill(),t.globalCompositeOperation="destination-out",t.beginPath(),t.arc(220,56,6,0,Math.PI*2),t.fill(),t.globalCompositeOperation="source-over";let r=new oe.CanvasTexture(e);return r.colorSpace=oe.NoColorSpace,r.minFilter=oe.LinearFilter,r.magFilter=oe.LinearFilter,r}var mt=`
precision highp float;
uniform sampler2D tPainting;
uniform sampler2D tDye;
uniform sampler2D tNoise;
uniform sampler2D tFish;
uniform float uTime;
uniform float uOpacity;
uniform float uAspect;
uniform float uPaintingAspect;
uniform float uShock;
uniform vec2 uShockPoint;
uniform vec3 uInk;
uniform vec4 uFish[${Pe}];
uniform float uFishCount;
uniform float uFishInk;
varying vec2 vUv;

vec2 coverUv(vec2 uv) {
  vec2 s = uPaintingAspect > uAspect
    ? vec2(uAspect / uPaintingAspect, 1.0)
    : vec2(1.0, uPaintingAspect / uAspect);
  return (uv - 0.5) * s + 0.5;
}

// Fish body: a sprite drawn once on a 2D canvas (no GLB, no third-party art).
// Sampling it with a shear for the tail beat reads far better than an SDF:
// the outline carries a nose, a fan tail, a pectoral fin and an eye hole.
float fishMask(vec2 p, float phase) {
  p.x *= uAspect;
  vec2 fuv = vec2(p.x / 0.200, p.y / 0.100) + 0.5;
  fuv.x += sin(phase) * 0.055 * (0.5 - fuv.y);
  if (fuv.x < 0.01 || fuv.x > 0.99 || fuv.y < 0.01 || fuv.y > 0.99) return 0.0;
  return texture2D(tFish, fuv).a;
}

void main() {
  vec2 uv = vUv;
  float shock = uShock;
  if (shock > 0.001) {
    vec2 dir = uv - uShockPoint;
    float r = length(dir * vec2(uAspect, 1.0));
    float ring = smoothstep(0.02, 0.0, abs(r - shock * 0.55)) * (1.0 - shock);
    uv += normalize(dir + 1e-5) * ring * 0.035;
  }

  // the painting, cover-fitted, with a slow grain breath
  vec3 painting = texture2D(tPainting, coverUv(uv)).rgb;
  float grain = texture2D(tNoise, vUv * vec2(uAspect, 1.0) * 1.7 + uTime * 0.004).r;
  painting *= 0.92 + grain * 0.08;   // grain may only darken: >1 would clip white

  // ink: dye density stains the painting toward the palette ink
  vec4 dye = texture2D(tDye, uv);
  float peak = max(dye.r, max(dye.g, dye.b));
  float d = clamp(peak * uOpacity, 0.0, 1.0);
  vec3 tint = dye.rgb / max(peak, 1e-4);
  vec3 col = mix(painting, painting * mix(vec3(1.0), tint, 0.85) * 0.55, d);

  // fish, painted as ink silhouettes over the wet paint
  for (int i = 0; i < ${Pe}; i++) {
    if (float(i) >= uFishCount) break;
    vec4 f = uFish[i];
    vec2 p = uv - f.xy;
    float s = sin(f.z), c = cos(f.z);
    p = mat2(c, -s, s, c) * p;
    float m = fishMask(p, f.w);
    // solid ink body, the tail darker like a brush running dry \u2014 never the
    // full palette colour: these are brush strokes, not stickers
    vec3 fishCol = uInk * 0.34;
    col = mix(col, fishCol, m * uFishInk);
  }

  gl_FragColor = vec4(col, 1.0);
}`;function ft(e,t,{painting:r=null,noise:o=null,ink:a=null,fish:d=4,strength:k=1,radius:w=.05,opacity:p=.9,speed:x=1}={}){if(!r)throw new Error("fish-ink needs a painting texture");r.colorSpace=oe.NoColorSpace,r.wrapS=r.wrapT=oe.ClampToEdgeWrapping,r.anisotropy=4;let u=te();a=a?Ee(a,u.ink):u.ink.slice();let n=new He(e.renderer,{sim:128,dye:256}),b=!!e.reduceMotion,c=new oe.ShaderMaterial({vertexShader:ve,fragmentShader:mt,uniforms:{tPainting:{value:r},tFish:{value:dt()},tDye:{value:null},tNoise:{value:o},uTime:{value:0},uOpacity:{value:p},uAspect:{value:1},uPaintingAspect:{value:r.image&&r.image.width/r.image.height||1.5},uShock:{value:0},uShockPoint:{value:new oe.Vector2(.5,.5)},uInk:{value:new oe.Vector3(a[0],a[1],a[2])},uFish:{value:Array.from({length:Pe},()=>new oe.Vector4(0,0,0,0))},uFishCount:{value:Math.min(d,Pe)},uFishInk:{value:.85}},transparent:!1,depthTest:!1,depthWrite:!1}),i=new oe.Mesh(new oe.PlaneGeometry(2,2),c);i.frustumCulled=!1,i.renderOrder=9,e.overlay.add(i);let R=(E,S,N)=>n.splat(E,S,0,0,[a[0]*.5,a[1]*.5,a[2]*.5],N);R(.32,.42,w*1.4),R(.58,.55,w*1.2),R(.72,.35,w*1.1),c.uniforms.tDye.value=n.texture;let l=(E,S)=>E+Math.random()*(S-E),v=Array.from({length:Math.min(d,Pe)},(E,S)=>({x:.3+S/Math.max(1,d)*.4,y:.35+S*37%11/22,angle:l(0,Math.PI*2),vx:0,vy:0,tx:l(.2,.8),ty:l(.25,.75),phase:l(0,Math.PI*2),wait:l(.2,1.2)})),h=new oe.Vector2(.5,.5),T=0,y=new oe.Vector2(.5,.5),s=-1,m=[0,1,2,3].map(E=>{let S=N=>Math.min(1,Math.max(0,N+E*.18-.2));return[S(a[0]),S(a[1]),S(a[2])]}),M=0,A=0,C=0,z=E=>{if(b)return;let S=e.renderer.domElement.getBoundingClientRect();y.set((E.clientX-S.left)/S.width,1-(E.clientY-S.top)/S.height),T=0,s=0,M=(M+1)%m.length;let N=m[M];c.uniforms.uInk.value.set(N[0],N[1],N[2]),n.splat(y.x,y.y,0,0,[N[0]*1.4,N[1]*1.4,N[2]*1.4],w*2.2)};e.renderer.domElement.addEventListener("pointerdown",z);let P={name:"fish-ink",label:"Fish ink",enabled:!0,object:i,setEnabled(E){this.enabled=!!E,i.visible=!!E},setStrength(E){k=E},setRadius(E){w=E},setOpacity(E){p=E,c.uniforms.uOpacity.value=E},setSpeed(E){x=E},fluid:n,painting:r,get texture(){return n.texture},update(E,S){A+=E;let N=c.uniforms;if(N.uTime.value=S,N.uAspect.value=e.camera.aspect,h.set(t.mouse.x,t.mouse.y),!b){for(let X=0;X<v.length;X++){let F=v[X];F.wait-=E;let q=F.tx-F.x,f=F.ty-F.y,W=Math.hypot(q,f);(W<.06||F.wait<=0)&&(F.tx=l(.15,.85),F.ty=l(.2,.8),F.wait=l(.8,2.4));let g=F.x-h.x,I=F.y-h.y,Q=Math.hypot(g,I),ge=W>1e-4?q/W*6:0,ye=W>1e-4?f/W*6:0;Q<.16&&(ge+=g/Math.max(Q,1e-4)*40*(1-Q/.16),ye+=I/Math.max(Q,1e-4)*40*(1-Q/.16));for(let H=0;H<v.length;H++){if(X===H)continue;let L=F.x-v[H].x,_=F.y-v[H].y,O=Math.hypot(L,_);O<.12&&O>1e-4&&(ge+=L/O*8*(1-O/.12),ye+=_/O*8*(1-O/.12))}F.vx+=ge*E*.9*x,F.vy+=ye*E*.9*x;let se=.16*x,xe=Math.hypot(F.vx,F.vy);if(xe>se&&(F.vx=F.vx/xe*se,F.vy=F.vy/xe*se),F.x+=F.vx*E,F.y+=F.vy*E,(F.x<.06||F.x>.94)&&(F.vx*=-1,F.x=Math.min(.94,Math.max(.06,F.x))),(F.y<.08||F.y>.92)&&(F.vy*=-1,F.y=Math.min(.92,Math.max(.08,F.y))),F.angle=Math.atan2(F.vy,F.vx),F.phase+=E*(6+xe*40),N.uFish.value[X].set(F.x,F.y,F.angle,F.phase),C+=E*(3*k),C>=1){C-=1;let H=.22*k;n.splat(F.x,F.y,F.vx*.06,F.vy*.06,[a[0]*H,a[1]*H,a[2]*H],w)}}let V=h.x-P._lastX,B=h.y-P._lastY;Math.hypot(V,B)>.002&&n.splat(h.x,h.y,V*.35,B*.35,[a[0]*.16,a[1]*.16,a[2]*.16],w*1.3),P._lastX=h.x,P._lastY=h.y,s>=0&&(s+=E,T=Math.min(1,s/1.2),N.uShock.value=T,N.uShockPoint.value.copy(y),s>1.2&&(T=0,s=-1,N.uShock.value=0))}n.update(E),N.tDye.value=n.texture},_lastX:.5,_lastY:.5,dispose(){e.renderer.domElement.removeEventListener("pointerdown",z),e.overlay.remove(i),i.geometry.dispose(),c.dispose(),c.uniforms.tFish.value?.dispose?.(),n.dispose()},destroy(){this.dispose()}};return P}import*as le from"three";var Ke={day:new le.Color(14209734),night:new le.Color(2897216)};function ht(){let e=document.createElement("canvas");e.width=e.height=256;let t=e.getContext("2d");t.fillStyle="#8f8b83",t.fillRect(0,0,256,256);let r=t.createRadialGradient(92,78,8,128,128,176);r.addColorStop(0,"#fffdf6"),r.addColorStop(.28,"#d9d4c8"),r.addColorStop(.62,"#8d877c"),r.addColorStop(.86,"#4a463f"),r.addColorStop(1,"#171512"),t.fillStyle=r,t.beginPath(),t.arc(128,128,126,0,Math.PI*2),t.fill();let o=t.createLinearGradient(0,150,0,256);o.addColorStop(0,"rgba(140,160,170,0)"),o.addColorStop(1,"rgba(140,160,170,0.28)"),t.fillStyle=o,t.beginPath(),t.arc(128,128,126,0,Math.PI*2),t.fill();let a=new le.CanvasTexture(e);return a.colorSpace=le.NoColorSpace,a.minFilter=le.LinearFilter,a.magFilter=le.LinearFilter,a}function vt(e,t=3){let r=new le.IcosahedronGeometry(1,t),o=r.attributes.position,a=new le.Vector3;for(let d=0;d<o.count;d++){a.fromBufferAttribute(o,d);let k=Math.sin(a.x*3.1+e*1.7)*.55+Math.sin(a.y*4.3+e*2.3)*.3+Math.sin(a.z*5.7+e*.9)*.15,w=Math.abs(Math.sin(a.x*9.3+e*2.1)*Math.sin(a.z*8.1-e)),p=1+k*.22+w*.1+.04*Math.sin(a.y*13+e);a.multiplyScalar(p),a.y<0&&(a.y*=.62),o.setXYZ(d,a.x,a.y,a.z)}return r.computeVertexNormals(),r}function pt(e,{rocks:t=7,spread:r=1,explode:o=0,night:a=0,speed:d=1}={}){let k=Math.max(1,Math.min(12,Math.round(t))),w=ht(),p=new le.Group;e.world.add(p);let x=[],u=(T,y,s)=>T+(Math.sin(s*127.1)*43758.5453%1+1)%1*(y-T);for(let T=0;T<k;T++){let y=T*3.17+1.3,s=vt(y,2),m=new le.MeshMatcapMaterial({matcap:w,color:Ke.day.clone(),flatShading:!0}),M=new le.Mesh(s,m),A=(T/Math.max(1,k-1)-.5)*8.4*r+u(-.5,.5,y)*.8,C=-1.9+u(0,.9,y+1)-T%3*.18,z=2.4+u(0,1.6,y+2),P=.55+u(0,.8,y+3);M.position.set(A,C,z),M.scale.set(P*u(.9,1.35,y+12),P*u(.55,.78,y+13),P*u(.82,1.15,y+14)),M.rotation.set(u(0,3,y+4),u(0,3,y+5),u(0,3,y+6));let E=new le.Vector3(A,C+.6,z).normalize();x.push({mesh:M,mat:m,base:M.position.clone(),baseRot:M.rotation.clone(),baseScale:M.scale.clone(),dir:E,spin:new le.Vector3(u(-1,1,y+7),u(-1,1,y+8),u(-1,1,y+9)),phase:u(0,Math.PI*2,y+10),rate:.4+u(0,.5,y+11)}),p.add(M)}let n=!!e.reduceMotion,b=d,c=Math.min(1,Math.max(0,o)),i=c,R=Math.min(1,Math.max(0,a)),l=R,v=()=>{n||(i=i>.5?0:1)};return e.renderer.domElement.addEventListener("pointerdown",v),{name:"rock-landscape",label:"Rock landscape",enabled:!0,group:p,setEnabled(T){this.enabled=!!T,p.visible=!!T},rocks:x,setSpeed(T){b=Math.max(0,T)},setExplode(T){i=Math.min(1,Math.max(0,T)),n&&(c=i)},setNight(T){l=Math.min(1,Math.max(0,T)),n&&(R=l)},update(T,y){let s=n?1:Math.min(1,T*1.8);c+=(i-c)*s,R+=(l-R)*s;for(let m of x){let M=c,A=n?0:Math.sin(y*m.rate*b+m.phase)*.09,C=n?0:Math.sin(y*m.rate*.6+m.phase*1.7)*.05;m.mesh.position.copy(m.base),m.mesh.position.x+=m.dir.x*M*6.2*r+C,m.mesh.position.y+=m.dir.y*M*6.2*r+A,m.mesh.position.z+=m.dir.z*M*6.2*r,m.mesh.rotation.set(m.baseRot.x+m.spin.x*M*2.6+(n?0:y*.05*d),m.baseRot.y+m.spin.y*M*2.6+(n?0:y*.07*d),m.baseRot.z+m.spin.z*M*2.6),m.mesh.scale.copy(m.baseScale).multiplyScalar((1-.18*M)*(1+(n?0:A*.12))),m.mat.color.copy(Ke.day).lerp(Ke.night,R)}},dispose(){e.renderer.domElement.removeEventListener("pointerdown",v)},destroy(){this.dispose(),e.world.remove(p);for(let T of x)T.mesh.geometry.dispose(),T.mat.dispose();w.dispose()}}}import*as j from"three";import{GLTFLoader as gt}from"three/addons/loaders/GLTFLoader.js";var xt=`
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`,yt=`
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
}`;async function Et(e,t,{model:r="assets/models/gem.glb",noise:o=null,size:a=3.4,spin:d=1,tilt:k=1,opacity:w=1}={}){let p=te(),n=(await new gt().loadAsync(r)).scene,b=new j.Box3().setFromObject(n),c=b.getCenter(new j.Vector3),i=b.getSize(new j.Vector3),R=Math.max(i.x,i.y,i.z)||1;n.position.sub(c);let l=new j.Group;l.add(n),l.scale.setScalar(1.15/R);let v=new j.WebGLRenderTarget(512,512,{minFilter:j.LinearFilter,magFilter:j.LinearFilter,depthBuffer:!0,alpha:!0});v.texture.colorSpace=j.NoColorSpace;let h=new j.Scene;h.add(l),h.add(new j.AmbientLight(16777215,2.2));let T=new j.DirectionalLight(16774112,3.2);T.position.set(2.4,3.2,3.6),h.add(T);let y=new j.DirectionalLight(10475775,1.4);y.position.set(-3,.6,-2.4),h.add(y);let s=new j.PerspectiveCamera(32,1,.1,20);s.position.set(0,0,2.7);let m=new j.Mesh(new j.PlaneGeometry(a,a),new j.ShaderMaterial({vertexShader:xt,fragmentShader:yt,uniforms:{tModel:{value:v.texture},tNoise:{value:null},uOpacity:{value:w},uTime:{value:0},uPointer:{value:new j.Vector2(.5,.5)},uInk:{value:new j.Vector3(p.ink[0],p.ink[1],p.ink[2])}},transparent:!0,depthTest:!1,depthWrite:!1}));m.frustumCulled=!1,m.renderOrder=8,e.overlay.add(m);let M=!!e.reduceMotion,A=0,C=d,z=k,P=a;return m.material.uniforms.tNoise.value=o,{name:"glb-card",label:"GLB card",enabled:!0,object:m,setEnabled(S){this.enabled=!!S,m.visible=!!S},model:n,holder:l,scene:h,camera:s,target:v,setNoise(S){m.material.uniforms.tNoise.value=S},setSpin(S){C=S},setTilt(S){z=S},setOpacity(S){m.material.uniforms.uOpacity.value=S},setCardSize(S){m.scale.setScalar(Math.max(.05,S/P))},update(S,N){let V=m.material.uniforms;if(V.uTime.value=N,!M){A+=S*.5*C,l.rotation.set(.18+Math.sin(N*.5)*.06,A,0);let q=t.mouse;l.rotation.x+=(q.y-.5)*.35*z,l.rotation.y+=(q.x-.5)*.45*z,m.rotation.z=(q.x-.5)*.02*z}let B=e.renderer,Y=B.getRenderTarget(),X=B.getClearColor(new j.Color),F=B.getClearAlpha();B.setRenderTarget(v),B.setClearColor(0,0),B.clear(),B.render(h,s),B.setClearColor(X,F),B.setRenderTarget(Y)},destroy(){e.overlay.remove(m),m.geometry.dispose(),m.material.dispose(),v.dispose(),n.traverse(S=>{S.geometry&&S.geometry.dispose();let N=Array.isArray(S.material)?S.material:S.material?[S.material]:[];for(let V of N){for(let B of["map","normalMap","emissiveMap","roughnessMap","metalnessMap","aoMap"])V[B]&&V[B].dispose();V.dispose()}})}}}import*as U from"three";import{GLTFLoader as wt}from"three/addons/loaders/GLTFLoader.js";var bt=`
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`,Tt=`
precision highp float;
uniform sampler2D tScene;
uniform float uFade;
uniform vec3 uInk;
varying vec2 vUv;

void main() {
  // The vignette climbs the last few percent as it fades in: it assembles out
  // of the page instead of switching on.
  vec2 uv = vUv;
  uv.y += (1.0 - uFade) * 0.035;
  if (uv.y < 0.0 || uv.y > 1.0) discard;
  vec4 tex = texture2D(tScene, uv);
  float a = tex.a * uFade;
  if (a < 0.004) discard;
  // A whisper of the page ink keeps a neutral model from reading as a foreign
  // object pasted onto the wall.
  vec3 col = mix(tex.rgb, uInk, 0.05);
  gl_FragColor = vec4(col, clamp(a, 0.0, 1.0));
}`,Rt={"@plinth":{token:"ink",weight:.42,neutral:3093555,delay:0},"@arch":{token:"accent",weight:.3,neutral:13617078,delay:.12},"@stone-a":{token:"cool",weight:.26,neutral:10198423,delay:.28},"@stone-b":{token:"cool",weight:.26,neutral:10198423,delay:.36},"@stone-c":{token:"cool",weight:.3,neutral:10198423,delay:.44}},Mt={token:"cool",weight:.18,neutral:10198423,delay:.2},ot=e=>1-(1-e)*(1-e)*(1-e),Re=e=>Math.min(1,Math.max(0,e)),Ze=e=>{let t=String(e||"").trim().toLowerCase();return t?t.startsWith("@")?t:"@"+t:""};function St(){let e=document.createElement("canvas");e.width=e.height=256;let t=e.getContext("2d"),r=t.createRadialGradient(128,128,10,128,128,124);r.addColorStop(0,"rgba(12,16,15,0.55)"),r.addColorStop(.55,"rgba(12,16,15,0.26)"),r.addColorStop(1,"rgba(12,16,15,0)"),t.fillStyle=r,t.fillRect(0,0,256,256);let o=new U.CanvasTexture(e);return o.colorSpace=U.NoColorSpace,o}async function Ht(e,t,{model:r="assets/models/footer.glb",reach:o=.22,fade:a=1,tint:d=1,tags:k=null}={}){let w=te(),p=!!e.reduceMotion,u=(await new wt().loadAsync(r)).scene,n=new U.Box3().setFromObject(u),b=n.getSize(new U.Vector3),c=n.getCenter(new U.Vector3),i=2.4/Math.max(1e-4,b.y);u.scale.setScalar(i),u.position.set(-c.x*i,-n.min.y*i,-c.z*i);let R=new Map,l=0;u.traverse(H=>{if(!H.isMesh)return;let L=Ze(H.name)||`@mesh-${++l}`;R.has(L)||(H.material=Array.isArray(H.material)?H.material.map(_=>_.clone()):H.material.clone(),R.set(L,H))});let v=new U.Scene,h=new U.PerspectiveCamera(30,1,.1,40);h.position.set(0,1.5,9.2);let T=new U.Vector3(0,1.2,0);h.lookAt(T),v.add(new U.AmbientLight(16777215,1.9));let y=new U.DirectionalLight(16773597,3);y.position.set(2.8,4.4,4.2),v.add(y);let s=new U.DirectionalLight(new U.Color(w.cool[0],w.cool[1],w.cool[2]).getHex(),1.9);s.position.set(-3.6,1.8,-2.4),v.add(s);let m=new U.DirectionalLight(new U.Color(w.ink[0],w.ink[1],w.ink[2]).getHex(),.55);m.position.set(0,-1.2,3.5),v.add(m);let M=new U.Group;M.add(u),v.add(M);let A=St();u.updateMatrixWorld(!0),v.updateMatrixWorld(!0);function C(H){let L=R.get(H);if(!L)return null;let _=new U.Box3().setFromObject(L),O=_.getSize(new U.Vector3),J=_.getCenter(new U.Vector3),D=H==="@plinth",G=new U.Mesh(new U.PlaneGeometry(Math.max(.24,O.x*(D?1.45:2.15)),Math.max(.2,O.z*(D?1.45:2.15))),new U.MeshBasicMaterial({map:A,transparent:!0,depthWrite:!1,opacity:D?.62:.5}));return G.rotation.x=-Math.PI/2,G.position.set(J.x,_.min.y+.002,J.z),v.add(G),G}let z=Re(d),P=new Map,E=H=>H==="ink"?w.ink:H==="accent"?w.accent:w.cool;function S(H){return Object.assign({},Mt,Rt[H]||{})}for(let[H,L]of R){let _=S(H),O=k&&k[H]||{};P.set(H,{style:_,color:O.color!=null?new U.Color(O.color):null,scale:O.scale!=null?Number(O.scale):1,visible:O.visible!==!1,delay:O.delay!=null?Number(O.delay):_.delay,contact:C(H)})}function N(H){let L=P.get(H),_=R.get(H);if(!L||!_)return;let O=Array.isArray(_.material)?_.material:[_.material];if(L.color){for(let G of O)G.color&&G.color.copy(L.color);return}let J=new U.Color(L.style.neutral),D=new U.Color(...E(L.style.token));J.lerp(D,L.style.weight*z);for(let G of O)G.color&&G.color.copy(J)}for(let H of R.keys())N(H);let V=new U.WebGLRenderTarget(2,2,{minFilter:U.LinearFilter,magFilter:U.LinearFilter,depthBuffer:!0,stencilBuffer:!1,alpha:!0,samples:4});V.texture.colorSpace=U.NoColorSpace;let B=new U.Mesh(new U.PlaneGeometry(2,2),new U.ShaderMaterial({vertexShader:bt,fragmentShader:Tt,uniforms:{tScene:{value:V.texture},uFade:{value:0},uInk:{value:new U.Vector3(w.ink[0],w.ink[1],w.ink[2])}},transparent:!0,depthTest:!1,depthWrite:!1}));B.frustumCulled=!1,B.renderOrder=9,B.visible=!1,e.overlay.add(B);let Y=Re(o),X=Re(a),F=0,q=!1,f=!0,W=0,g=0,I=!1,Q={renders:0,updates:0,visible:!1,reveal:0,fade:0,meshes:R.size};function ge(){if(typeof document>"u")return 1;let H=document.scrollingElement||document.documentElement,L=Math.max(0,(H.scrollHeight||0)-innerHeight);if(L<=8)return 1;let _=H.scrollTop||window.scrollY||window.pageYOffset||0,O=Re(_/L),J=1-Math.max(.02,Y);return U.MathUtils.smoothstep(O,J,1)}function ye(){let H=e.renderer,L=H.getRenderTarget(),_=H.getClearColor(new U.Color),O=H.getClearAlpha();H.setRenderTarget(V),H.setClearColor(0,0),H.clear(),H.render(v,h),H.setClearColor(_,O),H.setRenderTarget(L),W+=1,Q.renders=W,f=!1}function se(H,L){let _=Math.min(e.renderer.getPixelRatio(),1.25),O=Math.max(2,Math.floor(H*_)),J=Math.max(2,Math.floor(L*_));h.aspect=H/Math.max(1,L),h.updateProjectionMatrix(),(V.width!==O||V.height!==J)&&(V.setSize(O,J),f=!0)}let xe={name:"footer-scene",label:"Footer scene",enabled:!0,object:B,scene:v,camera:h,target:V,meshes:R,tags:P,stats:Q,setEnabled(H){this.enabled=!!H,B.visible=this.enabled&&q},setReach(H){Y=Re(H),f=!0},setFade(H){X=Re(H)},setTint(H){z=Re(H);for(let L of R.keys())N(L);f=!0},setTag(H,L={}){let _=Ze(H),O=P.get(_);return O?(L.color!=null&&(O.color=new U.Color(L.color)),L.scale!=null&&(O.scale=Number(L.scale)),L.visible!=null&&(O.visible=!!L.visible),L.delay!=null&&(O.delay=Number(L.delay)),N(_),f=!0,!0):!1},getTag(H){let L=P.get(Ze(H));return L?{visible:L.visible,scale:L.scale,delay:L.delay,color:L.color?"#"+L.color.getHexString():null}:null},setSize(H,L){se(H,L)},update(H,L){if(!this.enabled)return;g+=1,Q.updates=g,F=ge();let _=F*X;if(q=_>.002,Q.visible=q,Q.reveal=+F.toFixed(4),Q.fade=+_.toFixed(4),B.visible=q,!!q)if(B.material.uniforms.uFade.value=_,p){if(f){for(let[O,J]of P){let D=R.get(O);D&&(D.scale.setScalar(J.scale),D.visible=J.visible,J.contact&&(J.contact.visible=J.visible))}ye()}}else{let O=(t.mouse.x-.5)*2,J=(t.mouse.y-.5)*2;h.position.set(O*.26*F,1.5+J*.12+.08*F,7.6+1.7*F),h.lookAt(T.x+O*.12,T.y+J*.04,0);let D=ot(Re(F));for(let[G,de]of P){let fe=R.get(G);if(!fe)continue;let Te=Re((D-de.delay)/Math.max(1e-4,1-de.delay));fe.scale.setScalar(de.scale*(.62+.38*ot(Te))),fe.visible=de.visible,de.contact&&(de.contact.visible=de.visible)}ye()}},destroy(){if(!I){I=!0,e.overlay.remove(B),B.geometry.dispose(),B.material.dispose(),V.dispose(),A.dispose();for(let H of P.values())H.contact&&(v.remove(H.contact),H.contact.geometry.dispose(),H.contact.material.dispose());u.traverse(H=>{H.geometry&&H.geometry.dispose();let L=Array.isArray(H.material)?H.material:H.material?[H.material]:[];for(let _ of L){for(let O of["map","normalMap","emissiveMap","roughnessMap","metalnessMap","aoMap"])_[O]&&_[O].dispose();_.dispose()}})}}};se(typeof innerWidth=="number"?innerWidth:1440,typeof innerHeight=="number"?innerHeight:900);for(let[H,L]of P){let _=R.get(H);_&&_.scale.setScalar(L.scale)}return xe}import*as ae from"three";var Ft=`
attribute vec2 aEm;
varying vec2 vUv;
varying vec2 vEm;
void main() {
  vUv = uv;
  vEm = aEm;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`,Ct=`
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
}`;async function kt(e,t,{font:r="assets/fonts/dmserif-msdf.json",atlas:o="assets/fonts/dmserif-msdf.png",text:a="Surfaces that answer.",thickness:d=1,noise:k=10,duration:w=6,progress:p=null}={}){let x=te(),[u,n]=await Promise.all([fetch(r).then(f=>f.json()),new ae.TextureLoader().loadAsync(o)]);n.colorSpace=ae.NoColorSpace,n.minFilter=ae.LinearMipmapLinearFilter,n.magFilter=ae.LinearFilter;let b=u.atlas.width,c=u.atlas.height,i=String(u.atlas.yOrigin||"top").toLowerCase()!=="bottom",R=new Map(u.glyphs.map(f=>[f.unicode,f])),l=[],v=0,h=1/0,T=-1/0;for(let f of a){let W=R.get(f.codePointAt(0));if(!W){v+=.32;continue}let g=W.planeBounds;g&&(l.push({x0:v+g.left,y0:g.bottom,x1:v+g.right,y1:g.top,ab:W.atlasBounds}),h=Math.min(h,g.bottom),T=Math.max(T,g.top)),v+=W.advance}if(!l.length)throw new Error('msdf-title: atlas has no glyphs for "'+a+'"');let y=v,s=y/2,m=(h+T)/2,M=[],A=[],C=[],z=(f,W,g,I)=>{M.push(f-s,W-m,0),A.push(g,I),C.push(f-s,W-m)};for(let f of l){let W=f.ab.left/b,g=f.ab.right/b,I=i?1-f.ab.top/c:f.ab.top/c,Q=i?1-f.ab.bottom/c:f.ab.bottom/c;z(f.x0,f.y0,W,Q),z(f.x1,f.y0,g,Q),z(f.x1,f.y1,g,I),z(f.x0,f.y0,W,Q),z(f.x1,f.y1,g,I),z(f.x0,f.y1,W,I)}let P=new ae.BufferGeometry;P.setAttribute("position",new ae.Float32BufferAttribute(M,3)),P.setAttribute("uv",new ae.Float32BufferAttribute(A,2)),P.setAttribute("aEm",new ae.Float32BufferAttribute(C,2));let E=new ae.ShaderMaterial({vertexShader:Ft,fragmentShader:Ct,uniforms:{tAtlas:{value:n},uProgress:{value:p??0},uThickness:{value:d},uNoise:{value:k},uPxRange:{value:8},uDuration:{value:Math.max(.01,w)},uRadius:{value:new ae.Vector2(Math.max(.2,y/2),Math.max(.2,(T-h)/2))},uInk:{value:new ae.Vector3(x.ink[0],x.ink[1],x.ink[2])},uCool:{value:new ae.Vector3(x.cool[0],x.cool[1],x.cool[2])}},transparent:!0,depthTest:!1,depthWrite:!1,side:ae.DoubleSide}),S=new ae.Mesh(P,E);S.frustumCulled=!1,S.renderOrder=10,e.overlay.add(S);let N=!!e.reduceMotion,V=p,B=Math.max(.01,w),Y=d,X={glyphs:l.length,progress:p??0};function F(f,W){let g=2*Math.tan(30*Math.PI/360)*15,I=g*(f/Math.max(1,W)),Q=Math.min(1,I*.84/Math.max(.001,y));S.scale.setScalar(Q),S.position.set(0,-g*.16,0);let ge=Q/g*W;E.uniforms.uPxRange.value=Math.max(1,ge*(u.atlas.distanceRange/u.atlas.size))}let q={name:"msdf-title",label:"MSDF title",enabled:!0,object:S,material:E,stats:X,setEnabled(f){this.enabled=!!f,S.visible=!!f},setThickness(f){Y=Math.max(0,f),E.uniforms.uThickness.value=Y},setNoise(f){E.uniforms.uNoise.value=Math.max(0,f)},setDuration(f){B=Math.max(.01,f)},setProgress(f){V=f==null?null:Math.max(0,Math.min(1,f)),V!=null&&(E.uniforms.uProgress.value=V)},setSize(f,W){F(f,W)},update(f,W){if(!this.enabled)return;let g=V??(N?1:Math.min(1,W/B));X.progress=+g.toFixed(3),E.uniforms.uProgress.value=g},destroy(){e.overlay.remove(S),P.dispose(),E.dispose(),n.dispose()}};return F(typeof innerWidth=="number"?innerWidth:1440,typeof innerHeight=="number"?innerHeight:900),p!=null&&(E.uniforms.uProgress.value=p),q}import*as me from"three";var Dt=`
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`,At=`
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
}`;async function Pt(e,t,{src:r="assets/video/loop.mp4",poster:o="assets/video/loop-poster.jpg",amount:a=4,progress:d=null,still:k=!1,duration:w=3}={}){let p=te(),x=!!e.reduceMotion,u=await new me.TextureLoader().loadAsync(o);u.colorSpace=me.NoColorSpace;let n=document.createElement("video");n.muted=!0,n.loop=!0,n.playsInline=!0,n.preload="auto",n.src=r;let b=new me.VideoTexture(n);b.colorSpace=me.NoColorSpace,b.minFilter=me.LinearFilter,b.magFilter=me.LinearFilter;let c=!1;!k&&!x?(n.addEventListener("canplay",()=>{n.play().then(()=>{c=!0}).catch(()=>{c=!1})},{once:!0}),n.load()):k||n.load();let i=new me.ShaderMaterial({vertexShader:Dt,fragmentShader:At,uniforms:{tVideo:{value:k||x?u:b},uProgress:{value:d??(x?1:0)},uAmount:{value:x?0:a},uMouse:{value:new me.Vector2(.5,.5)},uAspect:{value:1.6}},transparent:!1,depthTest:!1,depthWrite:!1}),R=new me.PlaneGeometry(1,1),l=new me.Mesh(R,i);l.frustumCulled=!1,l.renderOrder=9,e.overlay.add(l);let v=d,h=a,T=Math.max(.2,w),y=!1,s={ready:!1,playing:!1,progress:0,videoTime:0,still:!!k};s.playing=c;let m=2*Math.tan(30*Math.PI/360)*15;function M(C,z){let P=i.uniforms.uProgress.value,S=m*(C/Math.max(1,z))*(.56+.44*P),N=m*(.34+.66*P);l.scale.set(S,N,1),l.position.set(0,0,0),i.uniforms.uAspect.value=C/Math.max(1,z)}let A={name:"video-bulge",label:"Video bulge",enabled:!0,object:l,material:i,video:n,stats:s,setEnabled(C){this.enabled=!!C,l.visible=!!C,C?c&&n.play().catch(()=>{}):n.pause()},setAmount(C){h=Math.max(0,C),i.uniforms.uAmount.value=x?0:h},setProgress(C){v=C==null?null:Math.max(0,Math.min(1,C)),v!=null&&(i.uniforms.uProgress.value=v)},setDuration(C){T=Math.max(.2,C)},setSize(C,z){M(C,z)},update(C,z){if(!this.enabled)return;let P=v??(x?1:Math.min(1,z/T));i.uniforms.uProgress.value=P,i.uniforms.uMouse.value.set(t.mouse.x,t.mouse.y);let E=n.readyState>=2;if(s.ready=E,s.playing=c&&!n.paused,s.progress=+P.toFixed(3),s.videoTime=+n.currentTime.toFixed(2),!k&&!x){let S=E?b:u;i.uniforms.tVideo.value!==S&&(i.uniforms.tVideo.value=S)}M(e.renderer.getSize(new me.Vector2).x,e.renderer.getSize(new me.Vector2).y)},destroy(){e.overlay.remove(l),R.dispose(),i.dispose(),n.pause(),n.removeAttribute("src"),n.load(),b.dispose(),u.dispose()}};return M(typeof innerWidth=="number"?innerWidth:1440,typeof innerHeight=="number"?innerHeight:900),A}import*as ie from"three";var Nt=`
varying vec3 vWorld;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorld = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}`,zt=`
precision highp float;
uniform sampler2D tScene;
uniform sampler2D tReflect;
uniform sampler2D tNoise;
uniform vec2 uRes;
uniform vec2 uMouse;
uniform float uTime;
uniform float uWave;
uniform float uRipple;
uniform float uOpacity;
uniform float uCaustics;
uniform float uHasReflect;
uniform vec3 uInk;
uniform vec3 uCool;
varying vec3 vWorld;

vec2 wave(vec2 p) {
  float t = uTime * 0.05;
  vec2 n = vec2(0.0);
  n += vec2(
    texture2D(tNoise, p * 0.32 + vec2(t, t * 0.6)).r,
    texture2D(tNoise, p * 0.32 + vec2(-t * 0.7, t)).r
  ) - 0.5;
  n += 0.5 * (vec2(
    texture2D(tNoise, p * 1.15 + vec2(t * 1.8, 0.0)).r,
    texture2D(tNoise, p * 1.15 + vec2(0.0, -t * 1.5)).r
  ) - 0.5);
  return n * uWave * 1.6;
}

// Caustics: two counter-scrolling noise layers multiplied and sharpened into a
// web. Cheap, deterministic, and frozen with uTime under reduced motion.
float causticWeb(vec2 p) {
  float t = uTime * 0.06;
  float a = texture2D(tNoise, p * 1.7 + vec2(t * 1.3, t * 0.9)).r;
  float b = texture2D(tNoise, p * 2.3 + vec2(-t * 0.9, t * 1.4)).r;
  return pow(clamp(a * b * 3.2, 0.0, 1.0), 3.0);
}

void main() {
  vec2 suv = gl_FragCoord.xy / uRes;

  // rings: pointer-driven, decaying with distance
  float d = distance(suv * vec2(uRes.x / uRes.y, 1.0), uMouse * vec2(uRes.x / uRes.y, 1.0));
  float ring = sin(d * 70.0 - uTime * 4.5) * smoothstep(0.30, 0.0, d) * uRipple;

  vec2 n = wave(vWorld.xz * 0.22);
  n += normalize(suv - uMouse + 1e-5) * ring * 0.18;

  // refraction: the wall as it was rendered, pushed around by the surface
  vec3 refr = texture2D(tScene, clamp(suv + n * 0.035, 0.001, 0.999)).rgb;

  // reflection: the mirrored camera's render when the layer has one, otherwise
  // the same frame flipped across the surface line (the old look)
  vec3 refl;
  if (uHasReflect > 0.5) {
    refl = texture2D(tReflect, clamp(suv + n * 0.02, 0.001, 0.999)).rgb;
  } else {
    vec2 ruv = vec2(suv.x, 1.0 - suv.y + 0.16) + n * 0.02;
    refl = mix(texture2D(tScene, clamp(ruv, 0.001, 0.999)).rgb, uCool, 0.35);
  }

  // Fresnel: the far edge of the pond is grazing, the near edge looks down into it
  float fres = smoothstep(0.15, 0.85, suv.y);
  vec3 col = mix(refr, refl, fres * 0.75);

  // caustics: a light web where the water is shallow, near the wall contact
  float cw = causticWeb(vWorld.xz * 0.30) * uCaustics;
  float shallow = smoothstep(2.6, 0.25, abs(vWorld.z - 0.35));
  col += cw * (0.06 + 0.16 * shallow) * vec3(1.0, 0.98, 0.92);

  col = mix(col, uInk * 0.9, 0.18 + 0.10 * fres);
  // wet edge where the water meets the wall (z = 0 in world space)
  float wet = smoothstep(1.1, 0.15, abs(vWorld.z - 0.35));
  col = mix(col, vec3(0.94), wet * 0.10);

  // specular glints on the crests
  float glint = smoothstep(0.55, 0.95, n.x * 0.7 + n.y * 0.7 + 0.45);
  col += vec3(1.0) * glint * 0.12;

  // contact softening at the wall: the surface fades in over the first 1.6 units
  float edge = smoothstep(0.0, 1.6, vWorld.z);
  gl_FragColor = vec4(col, uOpacity * edge);
}`;function Vt(e,t,{level:r=-1.35,wave:o=1,ripple:a=1,opacity:d=.9,caustics:k=1,reflection:w=!0}={}){let p=te(),x=typeof window<"u"&&window.matchMedia?window.matchMedia("(pointer: coarse)").matches:!1,u=w&&!x,n=new ie.PlaneGeometry(34,24,1,1);n.rotateX(-Math.PI/2);let b=new ie.WebGLRenderTarget(2,2,{minFilter:ie.LinearFilter,magFilter:ie.LinearFilter,depthBuffer:!0,stencilBuffer:!1}),c=new ie.PerspectiveCamera,i=new ie.Vector3,R=new ie.ShaderMaterial({vertexShader:Nt,fragmentShader:zt,uniforms:{tScene:{value:e.rtWorld.texture},tReflect:{value:b.texture},tNoise:{value:null},uRes:{value:new ie.Vector2(1,1)},uMouse:{value:new ie.Vector2(.5,.5)},uTime:{value:0},uWave:{value:o},uRipple:{value:a},uOpacity:{value:d},uCaustics:{value:k},uHasReflect:{value:0},uInk:{value:new ie.Vector3(p.ink[0],p.ink[1],p.ink[2])},uCool:{value:new ie.Vector3(p.cool[0],p.cool[1],p.cool[2])}},transparent:!0,depthTest:!1,depthWrite:!1}),l=new ie.Mesh(n,R);l.position.set(0,r,5),l.frustumCulled=!1,l.renderOrder=5,e.overlay.add(l);let v=!!e.reduceMotion,h=!0;function T(){let s=e.camera,m=s.position;c.position.set(m.x,2*r-m.y,m.z),s.getWorldDirection(i);let M=m.x+i.x,A=m.y+i.y,C=m.z+i.z;c.up.set(0,-1,0),c.lookAt(M,2*r-A,C),c.fov=s.fov,c.aspect=s.aspect,c.near=s.near,c.far=s.far,c.updateProjectionMatrix();let z=e.renderer,P=z.getRenderTarget(),E=z.getClearColor(new ie.Color),S=z.getClearAlpha();z.setRenderTarget(b),z.clear(),z.render(e.world,c),z.setRenderTarget(P),z.setClearColor(E,S)}return{name:"water-ripples",label:"Water surface",enabled:!0,object:l,material:R,rtReflect:b,reflecting:u,setEnabled(s){this.enabled=!!s,l.visible=!!s},setNoise(s){R.uniforms.tNoise.value=s},setCaustics(s){R.uniforms.uCaustics.value=s},setLevel(s){r=s,l.position.y=s},setWave(s){R.uniforms.uWave.value=s},setRipple(s){a=s,R.uniforms.uRipple.value=v?0:s},setOpacity(s){d=s,R.uniforms.uOpacity.value=s},setSize(s,m){let M=e.renderer.getPixelRatio(),A=Math.max(2,Math.floor(s*M*.5)),C=Math.max(2,Math.floor(m*M*.5));b.width===A&&b.height===C||(b.setSize(A,C),h=!0)},update(s,m){let M=R.uniforms,A=e.renderer.getSize(new ie.Vector2);M.uRes.value.set(A.x,A.y),M.tScene.value=e.rtWorld.texture,M.uMouse.value.set(t.mouse.x,t.mouse.y),M.uTime.value=v?1.7:m,M.uRipple.value=v?0:a,l.position.y=r,u?((!v||h)&&(T(),h=!1),M.tReflect.value=b.texture,M.uHasReflect.value=1):M.uHasReflect.value=0},destroy(){e.overlay.remove(l),n.dispose(),R.dispose(),b.dispose()}}}import"three";function Wt(e,{range:t=3.2,ease:r=.09,z0:o=15,invert:a=!1}={}){let d=0,k=0,w=t,p=r,x=()=>{let i=document.scrollingElement||document.documentElement,R=Math.max(0,(i.scrollHeight||0)-innerHeight);if(R>8){let l=i.scrollTop||window.scrollY||window.pageYOffset||0,v=Math.min(1,Math.max(0,l/R));return d=a?1-v:v,!0}return!1},u=()=>{x()};addEventListener("scroll",u,{passive:!0}),addEventListener("resize",u);let n=i=>{x()||(d=Math.min(1,Math.max(0,1-i.clientY/innerHeight)))};addEventListener("pointermove",n,{passive:!0}),x();let b=o;return{name:"scroll-dolly",label:"Scroll dolly",enabled:!0,progress:0,update(i){x();let R=Math.min(1,Math.max(0,i*6))*(p/.09);k+=(d-k)*R,this.progress=k,b=o-k*w,e.camera.position.z=b,e.camera.updateProjectionMatrix()},setEnabled(i){this.enabled=i,i||(e.camera.position.z=o,e.camera.updateProjectionMatrix())},setSize(){},setRange(i){w=i},setEase(i){p=Math.max(.001,i)},setProgress(i){k=d=Math.min(1,Math.max(0,i))},dispose(){removeEventListener("scroll",u),removeEventListener("resize",u),removeEventListener("pointermove",n)},destroy(){this.dispose()}}}function Lt(e,{gain:t=1}={}){let r=Math.max(0,Math.min(1,t)),o=null,a=0,d=()=>document.scrollingElement||document.documentElement;return{name:"fast-scroll-extrude",label:"Fast-scroll extrusion",enabled:!0,velocity:0,update(w){let x=d().scrollTop||window.scrollY||window.pageYOffset||0;o==null&&(o=x);let u=Math.max(.001,w),n=(x-o)/u*r;o=x;let b=Math.max(-1,Math.min(1,n/1200));a+=(b-a)*Math.min(1,u*6),e.reduceMotion&&(a=0),this.velocity=a;let c=e.layers.find(i=>i.name==="relief");c&&c.setScrollVelocity&&c.setScrollVelocity(a)},setSize(){},setEnabled(w){if(this.enabled=w,!w){a=0;let p=e.layers.find(x=>x.name==="relief");p&&p.setScrollVelocity&&p.setScrollVelocity(0)}},setGain(w){r=Math.max(0,Math.min(1,Number(w)||0))}}}import*as pe from"three";function Ut(e,{count:t=400,spread:r=30,heightRange:o=12,z:a=2.6,drift:d=.5,size:k=1,color:w=null,cool:p=null}={}){let x=Math.max(1,Math.round(t)),u=new Float32Array(x*3),n=new Float32Array(x),b=new Float32Array(x);for(let A=0;A<x;A++)u[A*3]=(Math.random()-.5)*r,u[A*3+1]=(Math.random()-.5)*o,u[A*3+2]=a+(Math.random()-.5)*3.5,n[A]=Math.random(),b[A]=.4+Math.random()*.9;let c=new pe.BufferGeometry;c.setAttribute("position",new pe.BufferAttribute(u,3)),c.setAttribute("aSeed",new pe.BufferAttribute(n,1)),c.setAttribute("aSize",new pe.BufferAttribute(b,1));let i=te(),R=w?Ee(w,i.accent):i.accent.slice(),l=p?Ee(p,i.cool):i.cool.slice(),v=Se(i.surface)<.5?3.4:1,h=Math.max(0,Math.min(1,d)),T=!!e.reduceMotion,y={uTime:{value:0},uPixelRatio:{value:e.renderer.getPixelRatio()},uSizeScale:{value:v},uMoteSize:{value:Math.max(.05,Number(k)||1)},uDrift:{value:h},uOpacity:{value:T?.55:1},uWarm:{value:new pe.Vector3(R[0],R[1],R[2])},uCool:{value:new pe.Vector3(l[0],l[1],l[2])}},s=new pe.ShaderMaterial({vertexShader:_e,fragmentShader:Ge,uniforms:y,transparent:!0,depthWrite:!1,blending:pe.AdditiveBlending}),m=new pe.Points(c,s);m.frustumCulled=!1,e.world.add(m);let M=0;return{name:"dust-motes",label:"Dust motes",enabled:!0,uniforms:y,update(A,C){M=T?0:C,y.uTime.value=M},setSize(){y.uPixelRatio.value=e.renderer.getPixelRatio()},setEnabled(A){this.enabled=A,m.visible=A},setDrift(A){h=Math.max(0,Math.min(1,Number(A)||0)),y.uDrift.value=h},setMoteSize(A){y.uMoteSize.value=Math.max(.05,Number(A)||1)},destroy(){e.world.remove(m),c.dispose(),s.dispose()}}}import*as $ from"three";function Bt(e=256,t=11){let r=new Uint8Array(e*e*4),o=(p,x)=>{let u=Math.imul(p,374761393)^Math.imul(x,668265263)^Math.imul(t,1442695041);return u=Math.imul(u^u>>>13,1274126177),u^=u>>>16,(u>>>0)/4294967296},a=(p,x,u)=>p+(x-p)*u,d=p=>p*p*(3-2*p),k=(p,x,u)=>{let n=Math.floor(p),b=Math.floor(x),c=d(p-n),i=d(x-b),R=(n%u+u)%u,l=(R+1)%u,v=(b%u+u)%u,h=(v+1)%u;return a(a(o(R,v),o(l,v),c),a(o(R,h),o(l,h),c),i)};for(let p=0;p<e;p++)for(let x=0;x<e;x++){let u=0,n=.5,b=4;for(let i=0;i<5;i++)u+=n*k(x/e*b,p/e*b,b),n*=.5,b*=2;u=Math.min(1,Math.max(0,(u-.34)/.5));let c=(p*e+x)*4;r[c]=r[c+1]=r[c+2]=Math.round(u*255),r[c+3]=255}let w=new $.DataTexture(r,e,e,$.RGBAFormat);return w.wrapS=w.wrapT=$.RepeatWrapping,w.minFilter=$.LinearFilter,w.magFilter=$.LinearFilter,w.colorSpace=$.NoColorSpace,w.needsUpdate=!0,w}var be=(e,t,r)=>Math.min(r,Math.max(t,e));function It(e,{duration:t=.9,noiseScale:r=.63,feather:o=.15,uiSmear:a=.4,angle:d=0,swapAt:k=.5,scrollTop:w=!0,focusSwap:p=!0,ink:x=null,preview:u=!1,previewDelay:n=420}={}){let b=e.renderer,c=typeof matchMedia=="function"&&matchMedia("(prefers-reduced-motion: reduce)").matches,i=te(),R=x&&x.length===3?Ce(x):Ce(i.ink),l=be(Number(t)||.9,.25,3),v=be(Number(k)||.5,.2,.8),h=!1,T=0,y=0,s=null,m=!1,M=!1,A=0,C=0,z=0,P=!0,E=new $.ShaderMaterial({vertexShader:ve,fragmentShader:qe,uniforms:{tFrom:{value:null},tLive:{value:null},tNoise:{value:Bt()},uProgress:{value:0},uDir:{value:new $.Vector2(1,0)},uNoiseScale:{value:be(Number(r)||.63,.05,4)},uFeather:{value:be(Number(o)||.15,.01,.6)},uSmear:{value:be(Number(a)??.4,0,2)},uInk:{value:R},uInkAmount:{value:.55}},depthTest:!1,depthWrite:!1}),S=new $.ShaderMaterial({vertexShader:ve,fragmentShader:"precision highp float; uniform sampler2D tSrc; varying vec2 vUv; void main(){ gl_FragColor = texture2D(tSrc, vUv); }",uniforms:{tSrc:{value:null}},depthTest:!1,depthWrite:!1}),N=new $.Scene,V=new $.Scene,B=new $.OrthographicCamera(-1,1,1,-1,0,1),Y=new $.Mesh(new $.PlaneGeometry(2,2),E);Y.frustumCulled=!1,N.add(Y);let X=new $.Mesh(new $.PlaneGeometry(2,2),S);X.frustumCulled=!1,V.add(X);let F={minFilter:$.LinearFilter,magFilter:$.LinearFilter,depthBuffer:!1,stencilBuffer:!1},q=null,f=null;function W(){let D=Math.max(2,e.rtComposite.width),G=Math.max(2,e.rtComposite.height);q?(q.width!==D||q.height!==G)&&(q.setSize(D,G),f.setSize(D,G)):(q=new $.WebGLRenderTarget(D,G,F),f=new $.WebGLRenderTarget(D,G,F))}let g=()=>[...document.querySelectorAll("[data-fx-route]")],I=D=>g().find(G=>G.getAttribute("data-fx-route")===D)||null;function Q(){let D=document.scrollingElement||document.documentElement;D&&D.scrollTo?D.scrollTo(0,0):typeof scrollTo=="function"&&scrollTo(0,0)}function ge(D,{focus:G=p}={}){let de=I(D);if(!de)return!1;for(let fe of g())fe===de?(fe.hidden=!1,fe.setAttribute("data-fx-active","")):(fe.hidden=!0,fe.removeAttribute("data-fx-active"));for(let fe of document.querySelectorAll("[data-fx-to]"))fe.getAttribute("data-fx-to")===D?fe.setAttribute("aria-current","page"):fe.removeAttribute("aria-current");if(de.hasAttribute("tabindex")||de.setAttribute("tabindex","-1"),G)try{de.focus({preventScroll:!0})}catch{de.focus()}return w&&Q(),document.dispatchEvent(new CustomEvent("fx:route",{detail:{to:D,id:de.id||null}})),!0}function ye(){for(let D of g())D.style.transition="",D.style.opacity=""}function se(){W(),S.uniforms.tSrc.value=e.rtComposite.texture,b.setRenderTarget(q),b.clear(),b.render(V,B),b.setRenderTarget(null)}function xe(D=null){if(!P)return!1;if(c)return D!=null&&ge(D),!0;h&&H(),se(),s=D,T=0,y=0,m=!1,M=!1,h=!0,A++;for(let G of g())G.style.transition="opacity 180ms ease";return!0}function H(){h&&(s!=null&&!m&&ge(s)&&C++,h=!1,T=1,s=null,ye())}function L(D){return!P||!I(D)?!1:(c||h&&H(),xe(D))}function _(D){if(!P)return;let G=D.target,de=G&&G.closest?G.closest("[data-fx-to]"):null;if(!de)return;let fe=de.getAttribute("data-fx-to");I(fe)&&(D.preventDefault(),L(fe))}document.addEventListener("click",_);function O(){if(!h||c)return;let D=g();if(D.length){if(!M&&T>=v-.12){M=!0;for(let G of D)G.hidden||(G.style.opacity="0")}if(m)for(let G of D)!G.hidden&&G.style.opacity==="0"&&(G.offsetWidth,G.style.opacity="1")}}let J={name:"page-transition",label:"Page transition",get enabled(){return P},get active(){return h},get progress(){return T},get maxProgress(){return y},get plays(){return A},get swaps(){return C},get frames(){return z},get duration(){return l},hasRoutes(){return g().length>0},go:L,play:()=>xe(null),applyRoute:ge,update(D){h&&(z++,T=Math.min(1,T+Math.max(1e-4,D)/l),y=Math.max(y,T),O(),!m&&T>=v&&(m=!0,s!=null&&ge(s)&&C++),T>=1&&(h=!1,s=null,T=1,ye()))},setSize(){q&&W()},compose(D,G){W();let de=T*T*(3-2*T),fe=(Number(d)||0)*(Math.PI/180),Te=E.uniforms;return Te.tFrom.value=q.texture,Te.tLive.value=G.texture,Te.uProgress.value=de,Te.uDir.value.set(Math.cos(fe),Math.sin(fe)),Te.uNoiseScale.value=be(Number(r)||.63,.05,4),Te.uFeather.value=be(Number(o)||.15,.01,.6),Te.uSmear.value=be(Number(a)??.4,0,2),D.setRenderTarget(f),D.clear(),D.render(N,B),f},setEnabled(D){P=!!D,P||(h=!1,s=null,ye())},setNoiseScale(D){r=be(Number(D)||.63,.05,4)},setFeather(D){o=be(Number(D)||.15,.01,.6)},setUiSmear(D){a=be(Number(D)??.4,0,2)},setAngle(D){d=((Number(D)||0)%360+360)%360},setDuration(D){l=be(Number(D)||.9,.25,3)},probe(){return{active:h,progress:Number(T.toFixed(3)),maxProgress:Number(y.toFixed(3)),plays:A,swaps:C,frames:z,routes:g().length}},destroy(){document.removeEventListener("click",_),ye(),h=!1,q&&q.dispose(),f&&f.dispose(),E.uniforms.tNoise.value.dispose(),E.dispose(),S.dispose(),Y.geometry.dispose(),X.geometry.dispose(),e.transition===J&&(e.transition=null)}};return u&&setTimeout(()=>{P&&!h&&xe(null)},Math.max(120,n)),J}import*as ue from"three";function Ot(e){return()=>{e|=0,e=e+1831565813|0;let t=Math.imul(e^e>>>15,1|e);return t=t+Math.imul(t^t>>>7,61|t)^t,((t^t>>>14)>>>0)/4294967296}}var Me=(e,t,r)=>Math.min(r,Math.max(t,e));function _t(e,{atlas:t=null,meta:r=null,flowmap:o=null,count:a=10,wind:d=1,stiffness:k=.4,scale:w=1,opacity:p=.92,grade:x=.18,seed:u=7}={}){if(!t)return null;let n=typeof matchMedia=="function"&&matchMedia("(prefers-reduced-motion: reduce)").matches,b=te(),c=Ce(b.ink),i=Math.max(1,Math.round(a)),R=Me(Number(d)||1,0,2),l=Me(Number(k)??.4,0,1),v=Me(Number(w)||1,.5,2),h=Me(Number(p)??.92,.1,1),T=!0,y=r&&r.size||2048,s=(r&&Array.isArray(r.sprites)&&r.sprites.length?r.sprites:Array.from({length:6},(g,I)=>({index:I,x:I%3*682,y:Math.floor(I/3)*682,w:682,h:682}))).slice(0,9),m=s.map(g=>[g.x/y,1-(g.y+g.h)/y,g.w/y,g.h/y]),M=s.map(g=>Array.isArray(g.bbox)&&g.bbox[3]?g.bbox[3]/g.h:1),A=new ue.PlaneGeometry(1,1,1,1),C=new ue.InstancedBufferGeometry;C.index=A.index,C.setAttribute("position",A.getAttribute("position")),C.setAttribute("uv",A.getAttribute("uv")),C.instanceCount=i,C.boundingSphere=new ue.Sphere(new ue.Vector3(0,0,0),60);let z=new ue.InstancedBufferAttribute(new Float32Array(i*4),4),P=new ue.InstancedBufferAttribute(new Float32Array(i*3),3),E=new ue.InstancedBufferAttribute(new Float32Array(i),1),S=new ue.InstancedBufferAttribute(new Float32Array(i),1),N=new ue.InstancedBufferAttribute(new Float32Array(i),1);C.setAttribute("aRect",z),C.setAttribute("aCentre",P),C.setAttribute("aSize",E),C.setAttribute("aRot",S),C.setAttribute("aSeed",N);let V=new ue.ShaderMaterial({transparent:!0,depthWrite:!1,side:ue.DoubleSide,uniforms:{tAtlas:{value:t},tFlow:o&&o.uniform?o.uniform:{value:null},uTime:{value:0},uWind:{value:n?0:R},uStiffness:{value:l},uScale:{value:v},uOpacity:{value:h},uGrade:{value:Me(Number(x)??.18,0,.6)},uInk:{value:c},uPointer:{value:new ue.Vector2(0,0)},uHasFlow:{value:o&&o.uniform?1:0}},vertexShader:`
      attribute vec4 aRect;
      attribute vec3 aCentre;
      attribute float aSize;
      attribute float aRot;
      attribute float aSeed;
      uniform float uTime;
      uniform float uWind;
      uniform float uStiffness;
      uniform float uScale;
      uniform vec2 uPointer;
      uniform sampler2D tFlow;
      uniform float uHasFlow;
      varying vec2 vUv;
      varying vec4 vRect;
      varying vec2 vScreen;

      void main() {
        vUv = uv;
        vRect = aRect;
        float top = smoothstep(0.0, 1.0, uv.y);
        float t = uTime * (0.6 + aSeed * 0.7) + aSeed * 6.2831;
        float sway = sin(t) * 0.18 * uWind * (0.35 + uStiffness) * top;

        // The card's screen position is also where the flow field is sampled:
        // the wall's own motion leans the stems, so the two layers agree.
        vec4 clipCentre = projectionMatrix * modelViewMatrix * vec4(aCentre, 1.0);
        vec2 suv = clipCentre.xy / clipCentre.w * 0.5 + 0.5;
        if (uHasFlow > 0.5) {
          vec4 flow = texture2D(tFlow, suv);
          sway += (flow.r - 0.5) * 0.55 * top;
        }

        vec2 d = aCentre.xy - uPointer;
        float prox = smoothstep(3.6, 0.0, length(d));
        sway += prox * (d.x < 0.0 ? -1.0 : 1.0) * 0.22 * top;

        vec2 p = position.xy * aSize * uScale;
        p.x += sway;
        p.y += abs(sway) * 0.06;
        float c = cos(aRot);
        float s = sin(aRot);
        vec3 world = vec3(aCentre.xy + vec2(p.x * c - p.y * s, p.x * s + p.y * c), aCentre.z);

        vec4 clip = projectionMatrix * modelViewMatrix * vec4(world, 1.0);
        vScreen = clip.xy / clip.w * 0.5 + 0.5;
        gl_Position = clip;
      }
    `,fragmentShader:`
      precision highp float;
      uniform sampler2D tAtlas;
      uniform float uOpacity;
      uniform float uGrade;
      uniform vec3 uInk;
      varying vec2 vUv;
      varying vec4 vRect;

      void main() {
        vec4 tex = texture2D(tAtlas, vRect.xy + vUv * vRect.zw);
        vec3 c = tex.rgb;
        float l = dot(c, vec3(0.299, 0.587, 0.114));
        // Grade the photograph into the page: less saturation, pulled toward the
        // ink, darker at the base so a cluster carries its own ambient occlusion.
        c = mix(c, vec3(l), 0.26);
        c = mix(c, c * (uInk * 2.1 + 0.28), uGrade);
        c *= 0.88 + 0.12 * vUv.y;

        // A soft cast shadow, inside the quad, grounding the sprig on the wall.
        // Without it a cut-out reads as a sticker floating in front of plaster.
        vec2 sp = (vUv - vec2(0.55, 0.14)) / vec2(0.42, 0.20);
        float sh = 1.0 - smoothstep(0.0, 1.0, length(sp));
        vec3 shadowCol = uInk * 0.30;
        float shA = sh * 0.22;

        float a = tex.a * uOpacity;
        float outA = a + shA * (1.0 - a);
        if (outA < 0.01) discard;
        vec3 outC = (c * a + shadowCol * shA * (1.0 - a)) / max(outA, 1e-3);
        gl_FragColor = vec4(outC, outA);
      }
    `}),B=new ue.Mesh(C,V);B.frustumCulled=!1,B.visible=!0,e.world.add(B);let Y=6,X=3.4,F={tan:Math.tan(45*Math.PI/360),aspect:1,camZ:15};function q(){let g=Ot(u);for(let I=0;I<i;I++){let Q=I%3,ge=Math.max(.3,M[I%M.length]),se=(2+g()*.9)/ge,xe=2.6+g()*1.6,H=Math.max(1.5,F.camZ-xe),L=F.tan*H,_=L*F.aspect,O,J;Q===0?(O=-_-.1*se+g()*.18*se,J=-L+.35*se+g()*(2*L-.7*se)):Q===1?(O=_+.1*se-g()*.18*se,J=-L+.35*se+g()*(2*L-.7*se)):(O=-_+.8*se+g()*(2*_-1.6*se),J=L+.12*se-g()*.18*se),P.setXYZ(I,O,J,xe),E.setX(I,se),S.setX(I,(g()*2-1)*.14+(Q===1?Math.PI:0)),N.setX(I,g());let D=m[I%m.length];z.setXYZW(I,D[0],D[1],D[2],D[3])}P.needsUpdate=!0,E.needsUpdate=!0,S.needsUpdate=!0,N.needsUpdate=!0,z.needsUpdate=!0}function f(g){let I=g||e.camera;F.tan=Math.tan(I.fov*Math.PI/360),F.aspect=I.aspect||1,F.camZ=I.position.z,X=F.tan*Math.max(1,F.camZ),Y=X*F.aspect,q()}return f(e.camera),{name:"foliage-wind",label:"Foliage wind",get enabled(){return T},get count(){return i},update(g){if(n){V.uniforms.uWind.value=0;return}V.uniforms.uTime.value+=Math.max(0,Math.min(g,.1)),V.uniforms.uWind.value=R;let I=o&&o.mouse?o.mouse:{x:.5,y:.5};V.uniforms.uPointer.value.set((I.x*2-1)*Y,(I.y*2-1)*X)},setSize(g,I,Q){f(Q)},setEnabled(g){T=!!g,B.visible=T},setWind(g){R=Me(Number(g)||0,0,2)},setStiffness(g){l=Me(Number(g)??l,0,1),V.uniforms.uStiffness.value=l},setScale(g){v=Me(Number(g)||1,.5,2),V.uniforms.uScale.value=v},setOpacity(g){h=Me(Number(g)??h,.1,1),V.uniforms.uOpacity.value=h},probe(){return{count:i,wind:Number(V.uniforms.uWind.value.toFixed(3)),time:Number(V.uniforms.uTime.value.toFixed(2)),reduce:n,swaying:!n&&R>0,visible:B.visible}},destroy(){e.world.remove(B),C.dispose(),V.dispose()}}}function Gt({host:e=document.body,label:t="Loading",hue:r=168,drift:o=.5,autoplay:a=!1,duration:d=2.6,loop:k=!1,width:w="min(420px, 72vw)"}={}){let p=typeof matchMedia=="function"&&matchMedia("(prefers-reduced-motion: reduce)").matches,x=r,u=Math.max(0,Math.min(1,o)),n=0,b=0,c=0,i=0,R=!1,l=document.createElement("div");l.className="fx-loader",l.setAttribute("role","progressbar"),l.setAttribute("aria-valuemin","0"),l.setAttribute("aria-valuemax","100"),l.setAttribute("aria-valuenow","0"),l.setAttribute("aria-label",t),l.style.cssText=`display:flex;flex-direction:column;gap:7px;box-sizing:border-box;width:${w};padding:10px 14px;border-radius:10px;background:rgba(10,14,13,.55);border:1px solid rgba(255,255,255,.16);backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px);color:#f2f7f5;font:11px/1.2 ui-monospace,SFMono-Regular,Menlo,monospace;letter-spacing:.14em;text-transform:uppercase;text-shadow:0 1px 2px rgba(0,0,0,.5)`;let v=document.createElement("div");v.style.cssText="display:flex;justify-content:space-between;gap:12px";let h=document.createElement("span");h.textContent=t;let T=document.createElement("span");T.textContent="0%",T.style.opacity="0.7",v.append(h,T);let y=document.createElement("canvas");y.style.cssText="display:block;width:100%;height:14px",y.setAttribute("aria-hidden","true"),l.append(v,y),e.appendChild(l);let s=y.getContext("2d");function m(){let E=y.width,S=y.height;if(!E||!S)return;s.clearRect(0,0,E,S),s.fillStyle="rgba(255,255,255,.16)",s.fillRect(0,Math.round(S*.52),E,Math.max(1,Math.round(S*.1)));let N=Math.min(1,Math.max(0,n)),V=Math.round(E*N),B=b*(.6+u*1.8);for(let Y=0;Y<V;Y++){let X=Y/Math.max(1,E),F=.5+.28*Math.sin(X*9+B*2.1)+.14*Math.sin(X*23-B*3.3)+.08*Math.sin(X*47+B*1.2),q=Math.max(8,Math.min(78,34+F*38+(Y>V-3?14:0)));s.fillStyle=`hsl(${x}, 62%, ${q.toFixed(1)}%)`,s.fillRect(Y,Math.round(S*.3),1,Math.round(S*.4))}l.dataset.progress=N.toFixed(3),l.dataset.lit=(V/E).toFixed(3),T.textContent=Math.round(N*100)+"%",l.setAttribute("aria-valuenow",String(Math.round(N*100)))}function M(){let E=Math.min(typeof devicePixelRatio=="number"?devicePixelRatio:1,2),S=Math.max(1,Math.round(l.clientWidth||y.clientWidth||320));y.width=Math.round(S*E),y.height=Math.round(14*E),m()}function A(){R=!1,i&&cancelAnimationFrame(i),i=0}function C(E){if(R){if(c||(c=E),b=(E-c)/1e3,k){let S=d+.9;n=Math.min(1,b%S/d)}else if(n=Math.min(1,b/d),n>=1){n=1,m(),A();return}m(),i=requestAnimationFrame(C)}}function z(){if(p){n=1,m();return}A(),c=0,b=0,R=!0,i=requestAnimationFrame(C)}function P(E){n=Math.min(1,Math.max(0,Number(E)||0)),R||m()}return addEventListener("resize",M),requestAnimationFrame(M),a?z():m(),{el:l,canvas:y,get progress(){return n},setProgress:P,done(){A(),n=1,m()},setLabel(E){h.textContent=E,l.setAttribute("aria-label",E)},setHue(E){x=Number(E)||0,m()},setDrift(E){u=Math.max(0,Math.min(1,Number(E)||0))},setEnabled(E){l.style.display=E?"":"none",E?a&&!R?z():m():A()},probe(){return{progress:n,lit:Number(l.dataset.lit||0)}},destroy(){A(),removeEventListener("resize",M),l.remove()}}}function qt(e,t,r){let o=getComputedStyle(e),a=document.createElement("span");a.textContent=e.textContent||"Hamburgefonstiv",a.style.cssText=`position:absolute;left:-9999px;top:0;white-space:nowrap;visibility:hidden;font-family:${o.fontFamily};font-size:${o.fontSize};font-style:${o.fontStyle};letter-spacing:${o.letterSpacing};`,document.body.appendChild(a),a.style.fontWeight=String(t);let d=a.getBoundingClientRect().width;a.style.fontWeight=String(r);let k=a.getBoundingClientRect().width;return a.remove(),Math.abs(k-d)>.5}function jt(e,t,{minWght:r=300,maxWght:o=700,reach:a=.6}={}){let d=Math.max(1,Number(r)||300),k=Math.max(d+1,Number(o)||700),w=Math.max(.05,Number(a)||.6),p=typeof matchMedia=="function"&&matchMedia("(prefers-reduced-motion: reduce)").matches,x=qt(e,d,k),u=(d+k)/2,n={x:.5,y:.5},b=!1,c=null;function i(){let l=Math.round(u);l!==c&&(c=l,e.style.fontWeight=String(l),e.dataset.wght=String(l),e.dataset.supported="1")}x?e.dataset.supported="1":(e.dataset.supported="0",e.dataset.wght="");let R={name:"title-thickness",label:"Headline weight",enabled:!0,supported:x,get weight(){return u},update(l){if(!x)return;if(p){u=(d+k)/2,i();return}let v=t&&t.mouse?t.mouse:{x:.5,y:.5};Math.abs(v.x-n.x)+Math.abs(v.y-n.y)>1e-4&&(b=!0,n.x=v.x,n.y=v.y);let h=e.getBoundingClientRect(),T=(h.left+h.width/2)/Math.max(1,innerWidth),y=1-(h.top+h.height/2)/Math.max(1,innerHeight),s=v.x-T,m=(v.y-y)*(innerHeight/Math.max(1,innerWidth)),M=Math.hypot(s,m),A=b?Math.max(0,1-M/w):0,C=document.scrollingElement||document.documentElement,z=Math.max(0,(C.scrollHeight||0)-innerHeight),P=z>8?Math.min(1,Math.max(0,(C.scrollTop||0)/z)):0,E=d+(k-d)*Math.min(1,A*.78+P*.5);u+=(E-u)*Math.min(1,Math.max(.001,l)*5),i()},setSize(){},setEnabled(l){this.enabled=l,l||(e.style.fontWeight="")},setMinWeight(l){d=Math.max(1,Number(l)||d)},setMaxWeight(l){k=Math.max(d+1,Number(l)||k)},setReach(l){w=Math.max(.05,Number(l)||w)}};return x&&i(),R}var ke=(e,t,r,o)=>{let a=Number(e);return Number.isFinite(a)?Math.min(r,Math.max(t,a)):o};function $t(e,t){let r=e.dataset?String(e.dataset.chapterTitle||"").trim():"";if(r)return r;let o=e.querySelector("h1,h2,h3,h4,h5,h6");return(o?String(o.textContent||"").replace(/\s+/g," ").trim():"")||`Chapter ${t+1}`}function Yt(e,t,r){return{name:"chapter-numbers",label:"Chapter numbers",enabled:!0,count:0,get active(){return-1},update(){},setSize(){},setEnabled(){},setNumeralSize(){},setFade(){},setWeight(){},sync(){return-1},go(){},probe(){return{count:0,active:-1,id:null,weight:r,fade:t,size:e,visible:!1}},destroy(){}}}function Xt({root:e=typeof document>"u"?null:document,size:t=1,fade:r=.6,weight:o=600,inset:a=28}={}){let d=ke(t,.5,3,1),k=ke(r,0,1,.6),w=ke(o,100,900,600),p=Math.max(0,Number(a)||0),x=[];if(e&&typeof e.querySelectorAll=="function")try{x=Array.from(e.querySelectorAll("[data-chapter]"))}catch{x=[]}let u=x.length;if(!u)return Yt(d,k,w);let n=e.nodeType===9?e:e.ownerDocument||(typeof document>"u"?null:document),b=n&&n.defaultView||(typeof window>"u"?null:window),c=()=>{try{return!!(b&&typeof b.matchMedia=="function"&&b.matchMedia("(prefers-reduced-motion: reduce)").matches)}catch{return!1}},i=[],R=[],l=new Set;for(let f=0;f<u;f++){let W=x[f],g=W.id;if(!g){g=`fx-chapter-${f+1}`;let I=1;for(;l.has(g)||n&&typeof n.getElementById=="function"&&n.getElementById(g);)I+=1,g=`fx-chapter-${f+1}-${I}`;W.id=g}l.add(g),i.push(g),R.push($t(W,f))}let v=d,h=k,T=w,y=-1,s=!0,m=0,M=n.createElement("nav");M.className="fx-chapters",M.setAttribute("aria-label","Chapters"),M.dataset.chapters=String(u),M.style.cssText=`position:fixed;box-sizing:border-box;right:${p}px;top:50%;transform:translateY(-50%);z-index:6;background:rgba(8,11,10,.78);border:1px solid rgba(255,255,255,.16);border-radius:12px;padding:10px 8px;backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px);color:#f2f7f5;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:calc(11px * ${v});letter-spacing:.08em;line-height:1.15;text-shadow:0 1px 2px rgba(0,0,0,.45);pointer-events:none;user-select:none;`;let A=n.createElement("ol");A.style.cssText="list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:6px;align-items:flex-end";let C=[];for(let f=0;f<u;f++){let W=n.createElement("li");W.style.cssText="margin:0;padding:0;line-height:1";let g=n.createElement("a");g.className="fx-chapter-link",g.href=`#${i[f]}`,g.dataset.index=String(f),g.textContent=String(f+1).padStart(2,"0"),g.setAttribute("aria-label",R[f]),g.style.cssText="display:block;padding:3px 4px;border:0;background:none;color:#f2f7f5;font-family:inherit;font-size:inherit;text-decoration:none;font-variant-numeric:tabular-nums;pointer-events:auto;",W.appendChild(g),A.appendChild(W),C.push(g)}M.appendChild(A);let z=n&&n.body||(e.nodeType===1?e:null);z&&typeof z.appendChild=="function"&&z.appendChild(M);function P(){M.dataset.activeIndex=String(y);for(let f=0;f<u;f++){let W=C[f],g=f===y;W.style.opacity=g?"1":String(h),W.style.fontWeight=g?String(T):"400",g?(W.setAttribute("aria-current","location"),W.dataset.active="1"):(W.removeAttribute("aria-current"),W.removeAttribute("data-active"))}}function E(){let W=(b&&b.innerHeight||0)*.45,g=0;for(let I=0;I<u&&x[I].getBoundingClientRect().top<=W;I++)g=I;return g}function S(){!n||typeof CustomEvent!="function"||n.dispatchEvent(new CustomEvent("fx:chapter",{detail:{index:y,id:i[y]}}))}function N(){if(!s)return y;let f=E();if(f===y)return y;let W=y<0;return y=f,P(),W||S(),y}function V(){if(!s||m)return;let f=b&&typeof b.requestAnimationFrame=="function"?b.requestAnimationFrame:null;if(!f){N();return}m=f.call(b,()=>{m=0,N()})}function B(){!b||typeof b.addEventListener!="function"||(b.addEventListener("scroll",V,{passive:!0}),b.addEventListener("resize",V))}function Y(){!b||typeof b.removeEventListener!="function"||(b.removeEventListener("scroll",V),b.removeEventListener("resize",V))}function X(){m&&b&&typeof b.cancelAnimationFrame=="function"&&b.cancelAnimationFrame(m),m=0}function F(f){let W=Math.max(0,Math.min(u-1,Math.floor(Number(f))||0)),g=x[W];return g&&typeof g.scrollIntoView=="function"&&g.scrollIntoView({behavior:c()?"auto":"smooth",block:"start"}),N()}let q={name:"chapter-numbers",label:"Chapter numbers",enabled:!0,count:u,get active(){return y},update(){},setSize(){},setNumeralSize(f){v=ke(f,.5,3,v),M.style.fontSize=`calc(11px * ${v})`},setFade(f){h=ke(f,0,1,h),P()},setWeight(f){T=ke(f,100,900,T),P()},setEnabled(f){let W=!!f;W!==s&&(s=W,q.enabled=W,M.style.display=W?"":"none",W?(B(),N()):(Y(),X()))},sync:N,go:F,probe(){return{count:u,active:y,id:y>=0?i[y]:null,weight:T,fade:h,size:v,visible:s&&M.isConnected!==!1}},destroy(){Y(),X(),M.remove()}};return B(),y=E(),P(),q}export{Fe as DEFAULTS,ze as Engine,je as Flowmap,He as Fluid,Ye as Post,$e as Wanderer,Ue as blurFrag,Le as brightFrag,We as cardFrag,Ve as cardVert,Ee as clampToTokens,lt as createCards,Xt as createChapters,Ut as createDustMotes,Lt as createFastScrollExtrude,ut as createFireflies,ft as createFishInk,ct as createFluid,_t as createFoliage,Ht as createFooterScene,Et as createGLBCard,Gt as createLoader,kt as createMSDFTitle,It as createPageTransition,st as createRelief,pt as createRockLandscape,Wt as createScrollDolly,jt as createTitle,Pt as createVideoBulge,Vt as createWaterRipples,Ge as dustFrag,_e as dustVert,Oe as fireflyFrag,Ie as fireflyVert,Se as luminance,Be as postFrag,Xe as prefersStain,ve as quadVert,te as readTokens,Ce as tokenVec3,qe as wipeFrag};
//# sourceMappingURL=kit.esm.js.map
