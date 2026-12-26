import*as ce from"three";var Pt=class{constructor(t){this.canvas=t,this.renderer=new ce.WebGLRenderer({canvas:t,antialias:!1,alpha:!1,powerPreference:"high-performance"}),this.renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,1.75)),this.renderer.outputColorSpace=ce.LinearSRGBColorSpace,this.renderer.autoClear=!1,this.renderer.info.autoReset=!1,ce.ColorManagement.enabled=!1,this.camera=new ce.PerspectiveCamera(30,1,1,40),this.camera.position.z=15,this.world=new ce.Scene,this.overlay=new ce.Scene,this.quadScene=new ce.Scene,this.ortho=new ce.OrthographicCamera(-1,1,1,-1,0,1),this.quad=new ce.Mesh(new ce.PlaneGeometry(2,2),new ce.ShaderMaterial({vertexShader:"varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }",fragmentShader:"uniform sampler2D tA; varying vec2 vUv; void main(){ gl_FragColor = texture2D(tA, vUv); }",uniforms:{tA:{value:null}},depthTest:!1,depthWrite:!1})),this.quad.frustumCulled=!1,this.quadScene.add(this.quad);let a={minFilter:ce.LinearFilter,magFilter:ce.LinearFilter,stencilBuffer:!1};this.rtWorld=new ce.WebGLRenderTarget(2,2,{...a,depthBuffer:!0}),this.rtComposite=new ce.WebGLRenderTarget(2,2,{...a,depthBuffer:!1}),this.layers=[],this.time=0,this.reduceMotion=window.matchMedia("(prefers-reduced-motion: reduce)").matches,this.paused=!1,this.post=null,this.grade=null,this.transition=null,this.resize=this.resize.bind(this),this.tick=this.tick.bind(this),window.addEventListener("resize",this.resize),this.resize()}add(t){this.layers.push(t);let a=this.canvas.clientWidth||window.innerWidth,i=this.canvas.clientHeight||window.innerHeight;return t.setSize&&t.setSize(a,i,this.camera),t}setPost(t){this.post=t}setGrade(t){if(this.grade=t,t){let a=this.renderer.getPixelRatio();t.setSize(Math.max(2,Math.floor((this.canvas.clientWidth||window.innerWidth)*a)),Math.max(2,Math.floor((this.canvas.clientHeight||window.innerHeight)*a)))}}resize(){let t=this.canvas.clientWidth||window.innerWidth,a=this.canvas.clientHeight||window.innerHeight;this.renderer.setSize(t,a,!1),this.camera.aspect=t/a,this.camera.updateProjectionMatrix();let i=this.renderer.getPixelRatio(),o=Math.max(2,Math.floor(t*i)),x=Math.max(2,Math.floor(a*i));this.rtWorld.setSize(o,x),this.rtComposite.setSize(o,x),this.post&&this.post.setSize(o,x),this.grade&&this.grade.setSize(o,x),this.transition&&this.transition.setSize&&this.transition.setSize(o,x),this.layers.forEach(A=>A.setSize&&A.setSize(t,a,this.camera))}start(){this.clock=new ce.Clock,this.running=!0,this.onVisibility=()=>{document.hidden?(this.running=!1,cancelAnimationFrame(this.raf)):!this.running&&!this.paused&&(this.running=!0,this.clock.getDelta(),this.raf=requestAnimationFrame(this.tick))},document.addEventListener("visibilitychange",this.onVisibility),this.raf=requestAnimationFrame(this.tick)}setPaused(t){let a=!!t;this.paused=a,a?(this.running=!1,cancelAnimationFrame(this.raf)):this.clock&&!document.hidden&&!this.running&&(this.running=!0,this.clock.getDelta(),this.raf=requestAnimationFrame(this.tick))}tick(){if(!this.running)return;let t=Math.min(this.clock.getDelta(),.1);this.time+=t;for(let o of this.layers)if(o.enabled!==!1&&o.update)try{o.update(t,this.time,this.camera)}catch(x){o.__errored||(o.__errored=!0,console.error("[layer "+(o.name||"?")+"]",x))}if(this.transition&&this.transition.update)try{this.transition.update(t,this.time)}catch(o){this.transition.__errored||(this.transition.__errored=!0,console.error("[transition]",o))}if(this.post&&this.post.update)try{this.post.update(t,this.time)}catch(o){this.post.__errored||(this.post.__errored=!0,console.error("[post]",o))}let a=this.renderer;a.info.reset(),a.setRenderTarget(this.rtWorld),a.clear(),a.render(this.world,this.camera),a.setRenderTarget(this.rtComposite),a.clear(),this.quad.material.uniforms.tA.value=this.rtWorld.texture,a.render(this.quadScene,this.ortho),a.render(this.overlay,this.camera);let i=this.rtComposite;if(this.transition&&this.transition.active){let o=this.transition.compose(a,this.rtComposite);o&&(i=o)}this.grade&&this.grade.active?(this.post&&this.post.enabled?this.post.render(i,this.grade.source):(this.quad.material.uniforms.tA.value=i.texture,a.setRenderTarget(this.grade.source),a.clear(),a.render(this.quadScene,this.ortho)),this.grade.update&&this.grade.update(t),this.grade.render(this.grade.source,null)):this.post&&this.post.enabled?this.post.render(i,null):(this.quad.material.uniforms.tA.value=i.texture,a.setRenderTarget(null),a.clear(),a.render(this.quadScene,this.ortho)),this.stats={calls:a.info.render.calls,triangles:a.info.render.triangles,points:a.info.render.points,lines:a.info.render.lines,frames:a.info.render.frame},this.raf=requestAnimationFrame(this.tick)}};import*as fe from"three";var ea=`
precision highp float;

uniform float uTime;
uniform vec2  uResolution;

uniform sampler2D tFlow;
uniform sampler2D tBake1;   // levels 3,4,5 in b,g,r
uniform sampler2D tBake2;   // levels 0,1,2 in b,g,r
uniform sampler2D tPlaster;
uniform float uPlasterScale;   // object-space tiling divisor: big = coarse blobs, small = fine tooth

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
  // uPlasterScale is the tiling divisor: 10 was eight screen pixels per texel on
  // an 819 px stage (the texture's own blobs enlarged into coarse mottling);
  // ~2.4 reads as a fine plaster tooth at the same size.
  vec2 uvPlaster = vPos.xy / uPlasterScale;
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
`,ta=`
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
`,aa=`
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
`,ra=`
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 1.0, 1.0);
}
`,oa=`
precision highp float;
uniform sampler2D tPlaster;
uniform float uPlasterScale;   // object-space tiling divisor: big = coarse blobs, small = fine tooth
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
  // The plate reads the plaster at vPos / uPlasterScale; the wash behind it
  // must sample at the same frequency or a contain-fit edge shows two grains.
  float plaster = texture2D(tPlaster, vUv * (10.0 / uPlasterScale)).g;
  color = mix(color, color * plaster, uTextureStrength);

  vec2 uv = vUv + rand(vUv) * 0.01;
  float gradient = mix(1.0, 0.5, length(uv - vec2(0.0, 0.8)));
  color += gradient * 0.7 * uGradientStrength;
  color = color * 0.6 + 0.4;
  color = mix(color, pow(max(color, vec3(0.0)), vec3(uNightCurve.x)) * uNightCurve.y * uNightTint, uNight);

  gl_FragColor = vec4(color, 1.0);
}
`;var De=`
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`,Wt=`
varying vec2 vUv;
varying vec2 vScreen;
void main() {
  vUv = uv;
  vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  vScreen = (p.xy / p.w + 1.0) / 2.0;
  gl_Position = p;
}
`,zt=`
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
`,Vt=`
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
`,Ut=`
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
`,Lt=`
precision highp float;
uniform sampler2D tMap;
uniform sampler2D tBloom;
uniform float uBloom;
uniform float uSplit;
uniform float uFlicker;
uniform float uTime;
uniform vec2 uResolution;
varying vec2 vUv;

float hash11(float p) {
  p = fract(p * 0.1031);
  p *= p + 33.33;
  p *= p + p;
  return fract(p);
}

void main() {
  vec2 dir = vUv - 0.5;
  vec2 off = dir * uSplit / uResolution;
  vec3 base;
  base.r = texture2D(tMap, vUv + off).r;
  base.g = texture2D(tMap, vUv).g;
  base.b = texture2D(tMap, vUv - off).b;
  vec3 bloom = texture2D(tBloom, vUv).rgb;

  // Neon brownout: a per-column hashed gate, not an even pulse. At flicker = 0
  // every multiplier below is exactly 1.0, so verified frames do not move.
  float col = hash11(floor(vUv.x * 48.0) + floor(uTime * 9.0) * 7.0);
  float gate = step(0.82, hash11(floor(uTime * 11.0) + 3.0));
  float dip = uFlicker * gate * (0.18 + 0.24 * col);
  vec3 color = base + bloom * uBloom * (1.0 - dip);
  color *= 1.0 + uFlicker * 0.02 * sin(uTime * 61.0);
  gl_FragColor = vec4(color, 1.0);
}
`,Ot=`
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
`,Bt=`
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
`,Gt=`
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
`,It=`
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
`,_t=`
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
`;var qt=class{constructor(t,{size:a=256,falloff:i=.38,alpha:o=1,dissipation:x=.953,noiseTexture:A}){this.renderer=t,this.uniform={value:null},this.mouse=new fe.Vector2(.5,.5),this.velocity=new fe.Vector2,this.mouse2=new fe.Vector2(-1,-1),this.velocity2=new fe.Vector2,this.aspect=1,this.target=new fe.Vector2(.5,.5),this.prev=new fe.Vector2(.5,.5);let g={type:fe.UnsignedByteType,depthBuffer:!1,stencilBuffer:!1,minFilter:fe.LinearFilter,magFilter:fe.LinearFilter};this.read=new fe.WebGLRenderTarget(a,a,g),this.write=new fe.WebGLRenderTarget(a,a,g),this.uniform.value=this.read.texture,this.material=new fe.ShaderMaterial({vertexShader:De,fragmentShader:aa,depthTest:!1,depthWrite:!1,uniforms:{tMap:this.uniform,tNoise:{value:A},uTime:{value:0},uFalloff:{value:i*.5},uAlpha:{value:o},uDissipation:{value:x},uDeltaMult:{value:1},uOffset:{value:0},uAspect:{value:1},uMouse:{value:this.mouse},uVelocity:{value:this.velocity},uMouse2:{value:this.mouse2},uVelocity2:{value:this.velocity2}}}),this.scene=new fe.Scene,this.camera=new fe.OrthographicCamera(-1,1,1,-1,0,1);let T=new fe.Mesh(new fe.PlaneGeometry(2,2),this.material);T.frustumCulled=!1,this.scene.add(T)}setFalloff(t){this.material.uniforms.uFalloff.value=t*.5}setDissipation(t){this.material.uniforms.uDissipation.value=t}pointer(t,a){this.target.set(t,a)}update(t){let a=this.material.uniforms;a.uAspect.value=this.aspect,a.uTime.value+=t,a.uDeltaMult.value=Math.min(t*1e3,32)/16,this.prev.copy(this.mouse),this.mouse.lerp(this.target,.4);let i=this.mouse.clone().sub(this.prev);this.velocity.lerp(i,i.length()>1e-4?.1:.04);let o=this.renderer.getRenderTarget();this.renderer.setRenderTarget(this.write),this.renderer.render(this.scene,this.camera),this.renderer.setRenderTarget(o);let x=this.read;this.read=this.write,this.write=x,this.uniform.value=this.read.texture}},jt=class{constructor(t,{minDelay:a=1,maxDelay:i=3,enabled:o=!0}={}){this.flowmap=t,this.minDelay=a,this.maxDelay=i,this.enabled=o,this.next=0,this.target=new fe.Vector2(.5,.5)}update(t,a){let i=this.flowmap;if(!this.enabled){i.mouse2.set(-1,-1),i.velocity2.set(0,0);return}a>=this.next&&(this.target.set(.28+Math.random()*.44,.3+Math.random()*.4),this.next=a+this.minDelay+Math.random()*(this.maxDelay-this.minDelay)),i.mouse2.lerp(this.target,.03),i.velocity2.set(.6,.6)}};import*as de from"three";var ut=class{constructor(t,{sim:a=128,dye:i=256,velDecay:o=.965,dyeDecay:x=.992}={}){this.renderer=t,this.velDecay=Math.min(.999,Math.max(.8,Number(o)||.965)),this.dyeDecay=Math.min(.9995,Math.max(.8,Number(x)||.992));let A={minFilter:de.LinearFilter,magFilter:de.LinearFilter,depthBuffer:!1,stencilBuffer:!1,type:de.UnsignedByteType};this.simSize=a,this.dyeSize=i,this.velRT=[new de.WebGLRenderTarget(a,a,A),new de.WebGLRenderTarget(a,a,A)],this.dyeRT=[new de.WebGLRenderTarget(i,i,A),new de.WebGLRenderTarget(i,i,A)];let g=(y,m)=>{let s=new de.ShaderMaterial({vertexShader:De,fragmentShader:y,uniforms:m,depthTest:!1,depthWrite:!1}),R=new de.Scene,r=new de.Mesh(new de.PlaneGeometry(2,2),s);r.frustumCulled=!1,R.add(r);let n=new de.OrthographicCamera(-1,1,1,-1,0,1);return{m:s,scene:R,camera:n}},T=`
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
      }`;this.advectVel=g(T+`
      void main() {
        vec2 uv = backtrace();
        vec2 v = (texture2D(tPrev, clamp(uv, 0.0, 1.0)).xy * 2.0 - 1.0) * uDecay * insideOf(uv);
        gl_FragColor = vec4(v * 0.5 + 0.5, 0.5, 1.0);
      }`,{tPrev:{value:null},tVel:{value:null},uDt:{value:.016},uDecay:{value:.965}}),this.advectDye=g(T+`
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
      }`;this.splatVel=g(w+`
      uniform vec2 uDelta;
      void main() {
        vec2 v = (texture2D(tPrev, vUv).xy * 2.0 - 1.0) + uDelta * lobe();
        float m = length(v);
        if (m > 1.0) v /= m;
        gl_FragColor = vec4(v * 0.5 + 0.5, 0.5, 1.0);
      }`,{tPrev:{value:null},uPoint:{value:new de.Vector2(.5,.5)},uDelta:{value:new de.Vector2},uRadius:{value:.06},uAspect:{value:1}}),this.splatDye=g(w+`
      uniform vec3 uColor;
      void main() {
        vec4 prev = texture2D(tPrev, vUv);
        gl_FragColor = vec4(prev.rgb + uColor * lobe(), 1.0);
      }`,{tPrev:{value:null},uPoint:{value:new de.Vector2(.5,.5)},uColor:{value:new de.Vector3},uRadius:{value:.06},uAspect:{value:1}});let l=t.getClearColor(new de.Color),u=t.getClearAlpha();t.setClearColor(8421504,1);for(let y of this.velRT)t.setRenderTarget(y),t.clear();t.setRenderTarget(null),t.setClearColor(l,u),this.index=0,this.dyeIndex=0,this.texture=this.dyeRT[0].texture,this.aspect=1}dispose(){for(let t of[...this.velRT,...this.dyeRT])t.dispose();for(let t of[this.advectVel,this.advectDye,this.splatVel,this.splatDye])t.scene.traverse(a=>{a.geometry&&a.geometry.dispose(),a.material&&a.material.dispose()})}get splatPass(){return this.splatDye}setAspect(t){this.aspect=t,this.splatVel.m.uniforms.uAspect.value=t,this.splatDye.m.uniforms.uAspect.value=t}_pass(t,a){let i=this.renderer.getRenderTarget();this.renderer.setRenderTarget(a),this.renderer.render(t.scene,t.camera),this.renderer.setRenderTarget(i)}splat(t,a,i,o,x,A=.06){let g=this.splatVel.m.uniforms;g.uPoint.value.set(t,a),g.uRadius.value=A,g.uDelta.value.set(i,o),g.uAspect.value=this.aspect,g.tPrev.value=this.velRT[this.index].texture,this._pass(this.splatVel,this.velRT[1-this.index]),this.index=1-this.index;let T=this.splatDye.m.uniforms;T.uPoint.value.set(t,a),T.uRadius.value=A,T.uColor.value.set(x[0],x[1],x[2]),T.uAspect.value=this.aspect,T.tPrev.value=this.dyeRT[this.dyeIndex].texture,this._pass(this.splatDye,this.dyeRT[1-this.dyeIndex]),this.dyeIndex=1-this.dyeIndex,this.texture=this.dyeRT[this.dyeIndex].texture}update(t){let a=Math.min(Math.max(t,5e-4),.05),i=this.advectVel.m.uniforms;i.uDt.value=a*4,i.uDecay.value=this.velDecay,i.tPrev.value=this.velRT[this.index].texture,i.tVel.value=this.velRT[this.index].texture,this._pass(this.advectVel,this.velRT[1-this.index]),this.index=1-this.index;let o=this.advectDye.m.uniforms;o.uDt.value=a*4,o.uDecay.value=this.dyeDecay,o.tPrev.value=this.dyeRT[this.dyeIndex].texture,o.tVel.value=this.velRT[this.index].texture,this._pass(this.advectDye,this.dyeRT[1-this.dyeIndex]),this.dyeIndex=1-this.dyeIndex,this.texture=this.dyeRT[this.dyeIndex].texture}};import*as ye from"three";var bt=class{constructor(t){this.material=t,this.scene=new ye.Scene,this.camera=new ye.OrthographicCamera(-1,1,1,-1,0,1);let a=new ye.Mesh(new ye.PlaneGeometry(2,2),t);a.frustumCulled=!1,this.scene.add(a)}render(t,a){t.setRenderTarget(a),t.clear(),t.render(this.scene,this.camera)}},Yt=class{constructor(t,{threshold:a=.8,bloom:i=.25,split:o=0,flicker:x=0,flickerRate:A=1}={}){this.renderer=t,this.enabled=!0,this.bloom=i,this.split=o,this.flicker=x,this.flickerRate=A;let g={minFilter:ye.LinearFilter,magFilter:ye.LinearFilter,depthBuffer:!1,stencilBuffer:!1};this.rtBright=new ye.WebGLRenderTarget(2,2,g),this.rtBlurA=new ye.WebGLRenderTarget(2,2,g),this.rtBlurB=new ye.WebGLRenderTarget(2,2,g),this.bright=new bt(new ye.ShaderMaterial({vertexShader:De,fragmentShader:Vt,uniforms:{tMap:{value:null},uThreshold:{value:a},uTexel:{value:new ye.Vector2}},depthTest:!1,depthWrite:!1})),this.blur=new bt(new ye.ShaderMaterial({vertexShader:De,fragmentShader:Ut,uniforms:{tMap:{value:null},uDir:{value:new ye.Vector2}},depthTest:!1,depthWrite:!1})),this.composite=new bt(new ye.ShaderMaterial({vertexShader:De,fragmentShader:Lt,uniforms:{tMap:{value:null},tBloom:{value:null},uBloom:{value:i},uSplit:{value:o},uFlicker:{value:x},uTime:{value:0},uResolution:{value:new ye.Vector2(1,1)}},depthTest:!1,depthWrite:!1}))}setSize(t,a){let i=Math.max(2,Math.floor(t/4)),o=Math.max(2,Math.floor(a/4));this.rtBright.setSize(i,o),this.rtBlurA.setSize(i,o),this.rtBlurB.setSize(i,o),this.composite.material.uniforms.uResolution.value.set(t,a),this.blur.material.uniforms.uDir.value.set(1/i,0)}update(t,a){this.composite.material.uniforms.uTime.value=a*this.flickerRate,this.composite.material.uniforms.uFlicker.value=this.flicker}render(t,a){let i=this.bright.material.uniforms;i.tMap.value=t.texture,i.uTexel.value.set(1/t.width,1/t.height),this.bright.render(this.renderer,this.rtBright);let o=this.blur.material.uniforms;o.tMap.value=this.rtBright.texture,o.uDir.value.set(1.4/this.rtBright.width,0),this.blur.render(this.renderer,this.rtBlurA),o.tMap.value=this.rtBlurA.texture,o.uDir.value.set(0,1.4/this.rtBright.height),this.blur.render(this.renderer,this.rtBlurB);let x=this.composite.material.uniforms;x.tMap.value=t.texture,x.tBloom.value=this.rtBlurB.texture,x.uBloom.value=this.bloom,x.uSplit.value=this.split,this.composite.render(this.renderer,a)}};import*as na from"three";var ht={ink:[.16,.55,.55],accent:[1,.86,.62],cool:[.72,.86,1],surface:[.85,.845,.81]},Et=e=>Math.min(1,Math.max(0,e));function Rt(e,t){if(!e)return t.slice();let a=String(e).trim(),i=/^#([0-9a-f]{3})$/i.exec(a);if(i)return i[1].split("").map(o=>parseInt(o+o,16)/255);if(i=/^#([0-9a-f]{6})$/i.exec(a),i)return[0,2,4].map(o=>parseInt(i[1].slice(o,o+2),16)/255);if(i=/^rgba?\(([^)]+)\)$/i.exec(a),i){let o=i[1].split(/[,\s/]+/).filter(Boolean).map(Number);if(o.length>=3&&o.slice(0,3).every(x=>!Number.isNaN(x)))return o.slice(0,3).map(x=>Et(x/255))}return t.slice()}function te(e){let t=e||(typeof document<"u"?document.documentElement:null);if(!t||typeof getComputedStyle!="function")return{...ht,present:!1};let a=getComputedStyle(t),i=x=>(a.getPropertyValue(x)||"").trim();return{ink:Rt(i("--fx-ink"),ht.ink),accent:Rt(i("--fx-accent"),ht.accent),cool:Rt(i("--fx-cool"),ht.cool),surface:Rt(i("--fx-surface"),ht.surface),present:i("--fx-ink")!==""}}var ot=e=>.2126*e[0]+.7152*e[1]+.0722*e[2];function Ie(e,t,a=.45){if(!Array.isArray(e)||e.length<3)return t.slice();let i=Math.abs(e[0]-t[0])+Math.abs(e[1]-t[1])+Math.abs(e[2]-t[2]);if(i<=a||i===0)return[Et(e[0]),Et(e[1]),Et(e[2])];let o=a/i;return[0,1,2].map(x=>Et(t[x]+(e[x]-t[x])*o))}function Xt(e){return ot(e.surface)>.5}var pt=e=>new na.Vector3(e[0],e[1],e[2]);import*as he from"three";var ya=.54504,ba=()=>{let e=new he.DataTexture(new Uint8Array([0,0,0,255]),1,1);return e.needsUpdate=!0,e};async function Ea(e,t,{pack:a,plaster:i,fit:o="cover",depthScale:x=.5,grain:A=1,grainScale:g=2.4}){let T=new he.TextureLoader,w=`${a}/`,l=await(await fetch(`${w}meta.json`)).json(),u=async U=>{let h=await T.loadAsync(`${w}${U}`);return h.colorSpace=he.NoColorSpace,h.wrapS=h.wrapT=he.ClampToEdgeWrapping,h.needsUpdate=!0,h},[y,m,s]=await Promise.all([u(l.packed01),u(l.packed02),u(l.heightmap||"height.png")]),R=Math.max(.5,Math.min(24,Number(g)||2.4)),r=Math.max(0,Math.min(1,Number.isFinite(+A)?+A:1)),n={value:l.plate||ya},p=ba(),f=te(),d={value:ot(f.surface)<.5?1:0},H={value:new he.Vector2(3.6,.55)},S=Math.max(f.surface[0],f.surface[1],f.surface[2],1e-4),v={value:new he.Vector3(f.surface[0]/S,f.surface[1]/S,f.surface[2]/S)},P=new he.Mesh(new he.PlaneGeometry(2,2),new he.ShaderMaterial({vertexShader:ra,fragmentShader:oa,depthTest:!1,depthWrite:!1,uniforms:{tPlaster:{value:i},uPlasterScale:{value:R},uTextureStrength:{value:r},uGradientStrength:{value:.17},uPlate:n,uNight:d,uNightCurve:H,uNightTint:v}}));P.frustumCulled=!1,P.renderOrder=-1,e.world.add(P);let F={uTime:{value:0},uResolution:{value:new he.Vector2(1,1)},uOpacity:{value:0},uExtrudeStrength:{value:1},uScroll:{value:0},tFlow:t.uniform,tBake1:{value:y},tBake2:{value:m},tHeight:{value:s},tPlaster:{value:i},uPlasterScale:{value:R},tDye:{value:p},uDyeStrength:{value:0},uPlate:n,uNight:d,uNightCurve:H,uNightTint:v,uTextureStrength:{value:r},uGradientStrength:{value:.17},uBrightnessFactor:{value:.6},uBrightnessOffset:{value:.4},uFresnelSharpness:{value:35},uFresnelOpacity:{value:.98},uShadowRange:{value:new he.Vector2(.2,.42)},uShadowOpacity:{value:.25},uFluidAmplitude:{value:.57},uFluidMagnitude:{value:.15},uFluidCoef:{value:new he.Vector3(2,1,1.5)},uHueShift:{value:-.52},uColorRange:{value:2},uDepth:{value:x*(l.depth||2.4)}},D=new he.ShaderMaterial({vertexShader:ta,fragmentShader:ea,uniforms:F,side:he.DoubleSide}),N=new he.Mesh(new he.PlaneGeometry(1,1,220,220),D);N.frustumCulled=!1,e.world.add(N);let k=0,b=null;function L(U,h,O){let z=2*Math.tan(e.camera.fov*Math.PI/360)*e.camera.position.z,ee=z*O,ae=l.aspect||1,q=ee,le=q/ae;o==="contain"?le>z&&(le=z,q=le*ae):le<z&&(le=z,q=le*ae),N.scale.set(q*1.02,le*1.02,1)}let I={name:"relief",label:"Bas-relief wall",enabled:!0,update(U,h){F.uTime.value=h,b&&(F.tDye.value=b.texture),k<1&&(k=Math.min(1,k+U/1.6),F.uOpacity.value=e.reduceMotion?1:k),F.uResolution.value.set(e.renderer.domElement.width,e.renderer.domElement.height)},setSize(U,h,O){L(U,h,O.aspect),F.uResolution.value.set(Math.floor(U*e.renderer.getPixelRatio()),Math.floor(h*e.renderer.getPixelRatio()))}};L(window.innerWidth,window.innerHeight,e.camera.aspect),I.uniforms=F,I.setEnabled=U=>{I.enabled=U,N.visible=U},I.setInk=(U,h=.6)=>{b=U||null,F.uDyeStrength.value=b?h:0,b||(F.tDye.value=p)},I.setScrollVelocity=U=>{let h=Math.max(-1,Math.min(1,Number(U)||0));F.uScroll.value=h};let Z=U=>{let h=Math.max(0,Math.min(1,Number(U)));F.uTextureStrength.value=h,P.material.uniforms.uTextureStrength.value=h},W=U=>{let h=Math.max(.5,Math.min(24,Number(U)||10));F.uPlasterScale.value=h,P.material.uniforms.uPlasterScale.value=h};return I.setGrain=Z,I.setGrainScale=W,I.destroy=()=>{e.world.remove(P),e.world.remove(N),P.geometry.dispose(),P.material.dispose(),N.geometry.dispose(),N.material.dispose(),y.dispose(),m.dispose(),s.dispose(),F.tDye.value===p&&p.dispose()},I}import*as ke from"three";async function wa(e,t,{images:a,noise:i,layout:o=[]}){let x=new ke.TextureLoader,A=await Promise.all(a.map(m=>x.loadAsync(m))),g=new ke.Group;e.overlay.add(g);let T=A.map((m,s)=>{m.colorSpace=ke.NoColorSpace,m.wrapS=m.wrapT=ke.ClampToEdgeWrapping,m.anisotropy=4;let R=m.image&&m.image.width/m.image.height||.75,r=5.6,n=r*R,p={tMap:{value:m},tScene:{value:e.rtWorld.texture},tFlow:t.uniform,tNoise:{value:i},uMouse:{value:new ke.Vector2(.5,.5)},uTime:{value:0},uHover:{value:0},uAspect:{value:1},uNoiseScale:{value:1.6+s*.25},uDesaturate:{value:.92}},f=new ke.Mesh(new ke.PlaneGeometry(n,r,24,24),new ke.ShaderMaterial({vertexShader:Wt,fragmentShader:zt,uniforms:p,side:ke.DoubleSide})),E=o[s]||{x:(s-(A.length-1)/2)*(n+.9),y:0,z:0};return f.position.set(E.x,E.y,E.z),g.add(f),{mesh:f,uniforms:p,hover:0,hoverTarget:0,base:f.position.clone(),baseScale:1}}),w=new ke.Raycaster,l=new ke.Vector2,u={x:.5,y:.5},y={name:"cards",label:"Media cards",enabled:!0,pointer(m){u=m},update(m,s){w.setFromCamera(l.set(u.x*2-1,u.y*2-1),e.camera);let R=w.intersectObjects(g.children,!1),r=R[0]?R[0].object:null;for(let n of T){n.hoverTarget=n.mesh===r?1:0,n.hover+=(n.hoverTarget-n.hover)*Math.min(1,m*8);let p=n.uniforms;p.uHover.value=n.hover,p.uTime.value=s,p.uMouse.value.set(u.x,u.y),p.uAspect.value=e.camera.aspect,p.tScene.value=e.rtWorld.texture,n.mesh.position.z=n.base.z+n.hover*.35;let f=1+n.hover*.015;n.mesh.scale.setScalar(f)}},setSize(m,s){let r=0;T.forEach(c=>r+=c.mesh.geometry.parameters.width*(c.baseScale||1)+.9);let n=-r/2+.9/2;T.forEach(c=>{let d=c.mesh.geometry.parameters.width;c.base.x=n+d/2,c.mesh.position.x=c.base.x,n+=d+.9});let f=2*Math.tan(e.camera.fov*Math.PI/360)*e.camera.position.z*e.camera.aspect,E=Math.min(1,f*.92/Math.max(r,.001));g.scale.setScalar(E)},setEnabled(m){y.enabled=m,g.visible=m},setDesaturate(m){T.forEach(s=>s.uniforms.uDesaturate.value=m)},destroy(){e.overlay.remove(g);for(let m of T)m.mesh.geometry.dispose(),m.mesh.material.dispose();A.forEach(m=>m.dispose())}};return y}import*as ze from"three";function Ta(e,{count:t=260,spread:a=26,heightRange:i=9,z:o=2.6,color:x=null,cool:A=null}={}){let g=new Float32Array(t*3),T=new Float32Array(t),w=new Float32Array(t);for(let p=0;p<t;p++)g[p*3]=(Math.random()-.5)*a,g[p*3+1]=(Math.random()-.5)*i,g[p*3+2]=o+(Math.random()-.5)*3.5,T[p]=Math.random(),w[p]=.5+Math.random()*1.6;let l=new ze.BufferGeometry;l.setAttribute("position",new ze.BufferAttribute(g,3)),l.setAttribute("aSeed",new ze.BufferAttribute(T,1)),l.setAttribute("aSize",new ze.BufferAttribute(w,1));let u=te(),y=x?Ie(x,u.accent):u.accent.slice(),m=A?Ie(A,u.cool):u.cool.slice(),s=ot(u.surface)<.5?3.4:1,R={uTime:{value:0},uPixelRatio:{value:e.renderer.getPixelRatio()},uBounds:{value:new ze.Vector2(a,i)},uSizeScale:{value:s},uWarm:{value:new ze.Vector3(y[0],y[1],y[2])},uCool:{value:new ze.Vector3(m[0],m[1],m[2])}},r=new ze.ShaderMaterial({vertexShader:Ot,fragmentShader:Bt,uniforms:R,transparent:!0,depthWrite:!1,blending:ze.AdditiveBlending}),n=new ze.Points(l,r);return n.frustumCulled=!1,e.world.add(n),{name:"fireflies",label:"Fireflies",enabled:!0,update(p,f){R.uTime.value=f},setSize(){R.uPixelRatio.value=e.renderer.getPixelRatio()},setEnabled(p){this.enabled=p,n.visible=p},destroy(){e.world.remove(n),l.dispose(),r.dispose()}}}import*as _e from"three";function Sa(e,t,{color:a=null,radius:i=.07,strength:o=1,opacity:x=.85,mode:A=null,idle:g=!0}={}){let T=te();a=a?Ie(a,T.ink):T.ink.slice(),A||(A=Xt(T)?"stain":"glow");let w=new ut(e.renderer,{sim:128,dye:256}),l=Math.max(a[0],a[1],a[2],.001),u=A!=="glow",y=!!e.reduceMotion,m=new _e.ShaderMaterial({vertexShader:De,fragmentShader:`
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
      }`,uniforms:{tDye:{value:null},uOpacity:{value:x},uInkPeak:{value:l},uStain:{value:u?1:0}},transparent:!0,depthTest:!1,depthWrite:!1,blending:u?_e.MultiplyBlending:_e.AdditiveBlending,premultipliedAlpha:u}),s=new _e.Mesh(new _e.PlaneGeometry(2,2),m);s.frustumCulled=!1,s.renderOrder=10,e.overlay.add(s);let R=c=>[a[0]*c,a[1]*c,a[2]*c];w.splat(.5,.5,0,0,R(1),i*1.6),m.uniforms.tDye.value=w.texture;let r=new _e.Vector2(.5,.5),n=0,p=.5,f=.5;return{name:"fluid-ink",label:"Fluid ink",enabled:!0,object:s,fluid:w,mode:A,get texture(){return w.texture},update(c,d){if(!y){let H=t.mouse,S=H.x-r.x,v=H.y-r.y;if(r.copy(H),Math.abs(S)+Math.abs(v)>8e-4&&w.splat(H.x,H.y,S*26*o,v*26*o,a,i),g){n+=c;let P=.5+.3*Math.sin(n*.31)*Math.cos(n*.11),F=.5+.26*Math.sin(n*.23+1.7),D=(P-p)*8*o,N=(F-f)*8*o;w.splat(P,F,D,N,R(.1),i*1.8),p=P,f=F}w.update(c)}m.uniforms.tDye.value=w.texture,m.uniforms.uOpacity.value=x},setSize(c,d){w.setAspect(c/d),t.aspect=c/d},setEnabled(c){this.enabled=c,s.visible=c},destroy(){e.overlay.remove(s),s.geometry.dispose(),m.dispose(),w.dispose()},setColor(c){a=Ie(c,te().ink),m.uniforms.uInkPeak.value=Math.max(a[0],a[1],a[2],.001)},setRadius(c){i=c},setOpacity(c){x=c,m.uniforms.uOpacity.value=c},setStrength(c){o=c}}}import*as ge from"three";var wt=8;function Ra(){let e=document.createElement("canvas");e.width=256,e.height=128;let t=e.getContext("2d");t.beginPath(),t.moveTo(246,64),t.bezierCurveTo(224,30,150,22,92,52),t.bezierCurveTo(72,62,72,66,92,76),t.bezierCurveTo(150,106,224,98,246,64),t.closePath(),t.fillStyle="rgba(255,255,255,0.98)",t.fill(),t.beginPath(),t.moveTo(98,64),t.lineTo(14,18),t.quadraticCurveTo(44,64,14,110),t.closePath(),t.fillStyle="rgba(255,255,255,0.60)",t.fill(),t.beginPath(),t.moveTo(154,78),t.quadraticCurveTo(124,100,172,90),t.closePath(),t.fillStyle="rgba(255,255,255,0.48)",t.fill(),t.globalCompositeOperation="destination-out",t.beginPath(),t.arc(220,56,6,0,Math.PI*2),t.fill(),t.globalCompositeOperation="source-over";let a=new ge.CanvasTexture(e);return a.colorSpace=ge.NoColorSpace,a.minFilter=ge.LinearFilter,a.magFilter=ge.LinearFilter,a}var Ma=`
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
uniform vec4 uFish[${wt}];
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
  for (int i = 0; i < ${wt}; i++) {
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
}`;function Ha(e,t,{painting:a=null,noise:i=null,ink:o=null,fish:x=4,strength:A=1,radius:g=.05,opacity:T=.9,speed:w=1}={}){if(!a)throw new Error("fish-ink needs a painting texture");a.colorSpace=ge.NoColorSpace,a.wrapS=a.wrapT=ge.ClampToEdgeWrapping,a.anisotropy=4;let l=te();o=o?Ie(o,l.ink):l.ink.slice();let u=new ut(e.renderer,{sim:128,dye:256}),y=!!e.reduceMotion,m=new ge.ShaderMaterial({vertexShader:De,fragmentShader:Ma,uniforms:{tPainting:{value:a},tFish:{value:Ra()},tDye:{value:null},tNoise:{value:i},uTime:{value:0},uOpacity:{value:T},uAspect:{value:1},uPaintingAspect:{value:a.image&&a.image.width/a.image.height||1.5},uShock:{value:0},uShockPoint:{value:new ge.Vector2(.5,.5)},uInk:{value:new ge.Vector3(o[0],o[1],o[2])},uFish:{value:Array.from({length:wt},()=>new ge.Vector4(0,0,0,0))},uFishCount:{value:Math.min(x,wt)},uFishInk:{value:.85}},transparent:!1,depthTest:!1,depthWrite:!1}),s=new ge.Mesh(new ge.PlaneGeometry(2,2),m);s.frustumCulled=!1,s.renderOrder=9,e.overlay.add(s);let R=(D,N,k)=>u.splat(D,N,0,0,[o[0]*.5,o[1]*.5,o[2]*.5],k);R(.32,.42,g*1.4),R(.58,.55,g*1.2),R(.72,.35,g*1.1),m.uniforms.tDye.value=u.texture;let r=(D,N)=>D+Math.random()*(N-D),n=Array.from({length:Math.min(x,wt)},(D,N)=>({x:.3+N/Math.max(1,x)*.4,y:.35+N*37%11/22,angle:r(0,Math.PI*2),vx:0,vy:0,tx:r(.2,.8),ty:r(.25,.75),phase:r(0,Math.PI*2),wait:r(.2,1.2)})),p=new ge.Vector2(.5,.5),f=0,E=new ge.Vector2(.5,.5),c=-1,d=[0,1,2,3].map(D=>{let N=k=>Math.min(1,Math.max(0,k+D*.18-.2));return[N(o[0]),N(o[1]),N(o[2])]}),H=0,S=0,v=0,P=D=>{if(y)return;let N=e.renderer.domElement.getBoundingClientRect();E.set((D.clientX-N.left)/N.width,1-(D.clientY-N.top)/N.height),f=0,c=0,H=(H+1)%d.length;let k=d[H];m.uniforms.uInk.value.set(k[0],k[1],k[2]),u.splat(E.x,E.y,0,0,[k[0]*1.4,k[1]*1.4,k[2]*1.4],g*2.2)};e.renderer.domElement.addEventListener("pointerdown",P);let F={name:"fish-ink",label:"Fish ink",enabled:!0,object:s,setEnabled(D){this.enabled=!!D,s.visible=!!D},setStrength(D){A=D},setRadius(D){g=D},setOpacity(D){T=D,m.uniforms.uOpacity.value=D},setSpeed(D){w=D},fluid:u,painting:a,get texture(){return u.texture},update(D,N){S+=D;let k=m.uniforms;if(k.uTime.value=N,k.uAspect.value=e.camera.aspect,p.set(t.mouse.x,t.mouse.y),!y){for(let Z=0;Z<n.length;Z++){let W=n[Z];W.wait-=D;let U=W.tx-W.x,h=W.ty-W.y,O=Math.hypot(U,h);(O<.06||W.wait<=0)&&(W.tx=r(.15,.85),W.ty=r(.2,.8),W.wait=r(.8,2.4));let z=W.x-p.x,ee=W.y-p.y,ae=Math.hypot(z,ee),q=O>1e-4?U/O*6:0,le=O>1e-4?h/O*6:0;ae<.16&&(q+=z/Math.max(ae,1e-4)*40*(1-ae/.16),le+=ee/Math.max(ae,1e-4)*40*(1-ae/.16));for(let M=0;M<n.length;M++){if(Z===M)continue;let V=W.x-n[M].x,_=W.y-n[M].y,j=Math.hypot(V,_);j<.12&&j>1e-4&&(q+=V/j*8*(1-j/.12),le+=_/j*8*(1-j/.12))}W.vx+=q*D*.9*w,W.vy+=le*D*.9*w;let B=.16*w,Y=Math.hypot(W.vx,W.vy);if(Y>B&&(W.vx=W.vx/Y*B,W.vy=W.vy/Y*B),W.x+=W.vx*D,W.y+=W.vy*D,(W.x<.06||W.x>.94)&&(W.vx*=-1,W.x=Math.min(.94,Math.max(.06,W.x))),(W.y<.08||W.y>.92)&&(W.vy*=-1,W.y=Math.min(.92,Math.max(.08,W.y))),W.angle=Math.atan2(W.vy,W.vx),W.phase+=D*(6+Y*40),k.uFish.value[Z].set(W.x,W.y,W.angle,W.phase),v+=D*(3*A),v>=1){v-=1;let M=.22*A;u.splat(W.x,W.y,W.vx*.06,W.vy*.06,[o[0]*M,o[1]*M,o[2]*M],g)}}let b=p.x-F._lastX,L=p.y-F._lastY;Math.hypot(b,L)>.002&&u.splat(p.x,p.y,b*.35,L*.35,[o[0]*.16,o[1]*.16,o[2]*.16],g*1.3),F._lastX=p.x,F._lastY=p.y,c>=0&&(c+=D,f=Math.min(1,c/1.2),k.uShock.value=f,k.uShockPoint.value.copy(E),c>1.2&&(f=0,c=-1,k.uShock.value=0))}u.update(D),k.tDye.value=u.texture},_lastX:.5,_lastY:.5,dispose(){e.renderer.domElement.removeEventListener("pointerdown",P),e.overlay.remove(s),s.geometry.dispose(),m.dispose(),m.uniforms.tFish.value?.dispose?.(),u.dispose()},destroy(){this.dispose()}};return F}import*as Se from"three";var $t={day:new Se.Color(14209734),night:new Se.Color(2897216)};function ka(){let e=document.createElement("canvas");e.width=e.height=256;let t=e.getContext("2d");t.fillStyle="#8f8b83",t.fillRect(0,0,256,256);let a=t.createRadialGradient(92,78,8,128,128,176);a.addColorStop(0,"#fffdf6"),a.addColorStop(.28,"#d9d4c8"),a.addColorStop(.62,"#8d877c"),a.addColorStop(.86,"#4a463f"),a.addColorStop(1,"#171512"),t.fillStyle=a,t.beginPath(),t.arc(128,128,126,0,Math.PI*2),t.fill();let i=t.createLinearGradient(0,150,0,256);i.addColorStop(0,"rgba(140,160,170,0)"),i.addColorStop(1,"rgba(140,160,170,0.28)"),t.fillStyle=i,t.beginPath(),t.arc(128,128,126,0,Math.PI*2),t.fill();let o=new Se.CanvasTexture(e);return o.colorSpace=Se.NoColorSpace,o.minFilter=Se.LinearFilter,o.magFilter=Se.LinearFilter,o}function Ca(e,t=3){let a=new Se.IcosahedronGeometry(1,t),i=a.attributes.position,o=new Se.Vector3;for(let x=0;x<i.count;x++){o.fromBufferAttribute(i,x);let A=Math.sin(o.x*3.1+e*1.7)*.55+Math.sin(o.y*4.3+e*2.3)*.3+Math.sin(o.z*5.7+e*.9)*.15,g=Math.abs(Math.sin(o.x*9.3+e*2.1)*Math.sin(o.z*8.1-e)),T=1+A*.22+g*.1+.04*Math.sin(o.y*13+e);o.multiplyScalar(T),o.y<0&&(o.y*=.62),i.setXYZ(x,o.x,o.y,o.z)}return a.computeVertexNormals(),a}function Aa(e,{rocks:t=7,spread:a=1,explode:i=0,night:o=0,speed:x=1}={}){let A=Math.max(1,Math.min(12,Math.round(t))),g=ka(),T=new Se.Group;e.world.add(T);let w=[],l=(f,E,c)=>f+(Math.sin(c*127.1)*43758.5453%1+1)%1*(E-f);for(let f=0;f<A;f++){let E=f*3.17+1.3,c=Ca(E,2),d=new Se.MeshMatcapMaterial({matcap:g,color:$t.day.clone(),flatShading:!0}),H=new Se.Mesh(c,d),S=(f/Math.max(1,A-1)-.5)*8.4*a+l(-.5,.5,E)*.8,v=-1.9+l(0,.9,E+1)-f%3*.18,P=2.4+l(0,1.6,E+2),F=.55+l(0,.8,E+3);H.position.set(S,v,P),H.scale.set(F*l(.9,1.35,E+12),F*l(.55,.78,E+13),F*l(.82,1.15,E+14)),H.rotation.set(l(0,3,E+4),l(0,3,E+5),l(0,3,E+6));let D=new Se.Vector3(S,v+.6,P).normalize();w.push({mesh:H,mat:d,base:H.position.clone(),baseRot:H.rotation.clone(),baseScale:H.scale.clone(),dir:D,spin:new Se.Vector3(l(-1,1,E+7),l(-1,1,E+8),l(-1,1,E+9)),phase:l(0,Math.PI*2,E+10),rate:.4+l(0,.5,E+11)}),T.add(H)}let u=!!e.reduceMotion,y=x,m=Math.min(1,Math.max(0,i)),s=m,R=Math.min(1,Math.max(0,o)),r=R,n=()=>{u||(s=s>.5?0:1)};return e.renderer.domElement.addEventListener("pointerdown",n),{name:"rock-landscape",label:"Rock landscape",enabled:!0,group:T,setEnabled(f){this.enabled=!!f,T.visible=!!f},rocks:w,setSpeed(f){y=Math.max(0,f)},setExplode(f){s=Math.min(1,Math.max(0,f)),u&&(m=s)},setNight(f){r=Math.min(1,Math.max(0,f)),u&&(R=r)},update(f,E){let c=u?1:Math.min(1,f*1.8);m+=(s-m)*c,R+=(r-R)*c;for(let d of w){let H=m,S=u?0:Math.sin(E*d.rate*y+d.phase)*.09,v=u?0:Math.sin(E*d.rate*.6+d.phase*1.7)*.05;d.mesh.position.copy(d.base),d.mesh.position.x+=d.dir.x*H*6.2*a+v,d.mesh.position.y+=d.dir.y*H*6.2*a+S,d.mesh.position.z+=d.dir.z*H*6.2*a,d.mesh.rotation.set(d.baseRot.x+d.spin.x*H*2.6+(u?0:E*.05*x),d.baseRot.y+d.spin.y*H*2.6+(u?0:E*.07*x),d.baseRot.z+d.spin.z*H*2.6),d.mesh.scale.copy(d.baseScale).multiplyScalar((1-.18*H)*(1+(u?0:S*.12))),d.mat.color.copy($t.day).lerp($t.night,R)}},dispose(){e.renderer.domElement.removeEventListener("pointerdown",n)},destroy(){this.dispose(),e.world.remove(T);for(let f of w)f.mesh.geometry.dispose(),f.mat.dispose();g.dispose()}}}import*as ie from"three";import{GLTFLoader as Fa}from"three/addons/loaders/GLTFLoader.js";var Da=`
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`,Na=`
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
}`;async function Pa(e,t,{model:a="assets/models/gem.glb",noise:i=null,size:o=3.4,spin:x=1,tilt:A=1,opacity:g=1}={}){let T=te(),u=(await new Fa().loadAsync(a)).scene,y=new ie.Box3().setFromObject(u),m=y.getCenter(new ie.Vector3),s=y.getSize(new ie.Vector3),R=Math.max(s.x,s.y,s.z)||1;u.position.sub(m);let r=new ie.Group;r.add(u),r.scale.setScalar(1.15/R);let n=new ie.WebGLRenderTarget(512,512,{minFilter:ie.LinearFilter,magFilter:ie.LinearFilter,depthBuffer:!0,alpha:!0});n.texture.colorSpace=ie.NoColorSpace;let p=new ie.Scene;p.add(r),p.add(new ie.AmbientLight(16777215,2.2));let f=new ie.DirectionalLight(16774112,3.2);f.position.set(2.4,3.2,3.6),p.add(f);let E=new ie.DirectionalLight(10475775,1.4);E.position.set(-3,.6,-2.4),p.add(E);let c=new ie.PerspectiveCamera(32,1,.1,20);c.position.set(0,0,2.7);let d=new ie.Mesh(new ie.PlaneGeometry(o,o),new ie.ShaderMaterial({vertexShader:Da,fragmentShader:Na,uniforms:{tModel:{value:n.texture},tNoise:{value:null},uOpacity:{value:g},uTime:{value:0},uPointer:{value:new ie.Vector2(.5,.5)},uInk:{value:new ie.Vector3(T.ink[0],T.ink[1],T.ink[2])}},transparent:!0,depthTest:!1,depthWrite:!1}));d.frustumCulled=!1,d.renderOrder=8,e.overlay.add(d);let H=!!e.reduceMotion,S=0,v=x,P=A,F=o;return d.material.uniforms.tNoise.value=i,{name:"glb-card",label:"GLB card",enabled:!0,object:d,setEnabled(N){this.enabled=!!N,d.visible=!!N},model:u,holder:r,scene:p,camera:c,target:n,setNoise(N){d.material.uniforms.tNoise.value=N},setSpin(N){v=N},setTilt(N){P=N},setOpacity(N){d.material.uniforms.uOpacity.value=N},setCardSize(N){d.scale.setScalar(Math.max(.05,N/F))},update(N,k){let b=d.material.uniforms;if(b.uTime.value=k,!H){S+=N*.5*v,r.rotation.set(.18+Math.sin(k*.5)*.06,S,0);let U=t.mouse;r.rotation.x+=(U.y-.5)*.35*P,r.rotation.y+=(U.x-.5)*.45*P,d.rotation.z=(U.x-.5)*.02*P}let L=e.renderer,I=L.getRenderTarget(),Z=L.getClearColor(new ie.Color),W=L.getClearAlpha();L.setRenderTarget(n),L.setClearColor(0,0),L.clear(),L.render(p,c),L.setClearColor(Z,W),L.setRenderTarget(I)},destroy(){e.overlay.remove(d),d.geometry.dispose(),d.material.dispose(),n.dispose(),u.traverse(N=>{N.geometry&&N.geometry.dispose();let k=Array.isArray(N.material)?N.material:N.material?[N.material]:[];for(let b of k){for(let L of["map","normalMap","emissiveMap","roughnessMap","metalnessMap","aoMap"])b[L]&&b[L].dispose();b.dispose()}})}}}import*as X from"three";import{GLTFLoader as Wa}from"three/addons/loaders/GLTFLoader.js";var za=`
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`,Va=`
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
}`,Ua={"@plinth":{token:"ink",weight:.42,neutral:3093555,delay:0},"@arch":{token:"accent",weight:.3,neutral:13617078,delay:.12},"@stone-a":{token:"cool",weight:.26,neutral:10198423,delay:.28},"@stone-b":{token:"cool",weight:.26,neutral:10198423,delay:.36},"@stone-c":{token:"cool",weight:.3,neutral:10198423,delay:.44}},La={token:"cool",weight:.18,neutral:10198423,delay:.2},ia=e=>1-(1-e)*(1-e)*(1-e),at=e=>Math.min(1,Math.max(0,e)),Kt=e=>{let t=String(e||"").trim().toLowerCase();return t?t.startsWith("@")?t:"@"+t:""};function Oa(){let e=document.createElement("canvas");e.width=e.height=256;let t=e.getContext("2d"),a=t.createRadialGradient(128,128,10,128,128,124);a.addColorStop(0,"rgba(12,16,15,0.55)"),a.addColorStop(.55,"rgba(12,16,15,0.26)"),a.addColorStop(1,"rgba(12,16,15,0)"),t.fillStyle=a,t.fillRect(0,0,256,256);let i=new X.CanvasTexture(e);return i.colorSpace=X.NoColorSpace,i}async function Ba(e,t,{model:a="assets/models/footer.glb",reach:i=.22,fade:o=1,tint:x=1,tags:A=null}={}){let g=te(),T=!!e.reduceMotion,l=(await new Wa().loadAsync(a)).scene,u=new X.Box3().setFromObject(l),y=u.getSize(new X.Vector3),m=u.getCenter(new X.Vector3),s=2.4/Math.max(1e-4,y.y);l.scale.setScalar(s),l.position.set(-m.x*s,-u.min.y*s,-m.z*s);let R=new Map,r=0;l.traverse(M=>{if(!M.isMesh)return;let V=Kt(M.name)||`@mesh-${++r}`;R.has(V)||(M.material=Array.isArray(M.material)?M.material.map(_=>_.clone()):M.material.clone(),R.set(V,M))});let n=new X.Scene,p=new X.PerspectiveCamera(30,1,.1,40);p.position.set(0,1.5,9.2);let f=new X.Vector3(0,1.2,0);p.lookAt(f),n.add(new X.AmbientLight(16777215,1.9));let E=new X.DirectionalLight(16773597,3);E.position.set(2.8,4.4,4.2),n.add(E);let c=new X.DirectionalLight(new X.Color(g.cool[0],g.cool[1],g.cool[2]).getHex(),1.9);c.position.set(-3.6,1.8,-2.4),n.add(c);let d=new X.DirectionalLight(new X.Color(g.ink[0],g.ink[1],g.ink[2]).getHex(),.55);d.position.set(0,-1.2,3.5),n.add(d);let H=new X.Group;H.add(l),n.add(H);let S=Oa();l.updateMatrixWorld(!0),n.updateMatrixWorld(!0);function v(M){let V=R.get(M);if(!V)return null;let _=new X.Box3().setFromObject(V),j=_.getSize(new X.Vector3),re=_.getCenter(new X.Vector3),G=M==="@plinth",K=new X.Mesh(new X.PlaneGeometry(Math.max(.24,j.x*(G?1.45:2.15)),Math.max(.2,j.z*(G?1.45:2.15))),new X.MeshBasicMaterial({map:S,transparent:!0,depthWrite:!1,opacity:G?.62:.5}));return K.rotation.x=-Math.PI/2,K.position.set(re.x,_.min.y+.002,re.z),n.add(K),K}let P=at(x),F=new Map,D=M=>M==="ink"?g.ink:M==="accent"?g.accent:g.cool;function N(M){return Object.assign({},La,Ua[M]||{})}for(let[M,V]of R){let _=N(M),j=A&&A[M]||{};F.set(M,{style:_,color:j.color!=null?new X.Color(j.color):null,scale:j.scale!=null?Number(j.scale):1,visible:j.visible!==!1,delay:j.delay!=null?Number(j.delay):_.delay,contact:v(M)})}function k(M){let V=F.get(M),_=R.get(M);if(!V||!_)return;let j=Array.isArray(_.material)?_.material:[_.material];if(V.color){for(let K of j)K.color&&K.color.copy(V.color);return}let re=new X.Color(V.style.neutral),G=new X.Color(...D(V.style.token));re.lerp(G,V.style.weight*P);for(let K of j)K.color&&K.color.copy(re)}for(let M of R.keys())k(M);let b=new X.WebGLRenderTarget(2,2,{minFilter:X.LinearFilter,magFilter:X.LinearFilter,depthBuffer:!0,stencilBuffer:!1,alpha:!0,samples:4});b.texture.colorSpace=X.NoColorSpace;let L=new X.Mesh(new X.PlaneGeometry(2,2),new X.ShaderMaterial({vertexShader:za,fragmentShader:Va,uniforms:{tScene:{value:b.texture},uFade:{value:0},uInk:{value:new X.Vector3(g.ink[0],g.ink[1],g.ink[2])}},transparent:!0,depthTest:!1,depthWrite:!1}));L.frustumCulled=!1,L.renderOrder=9,L.visible=!1,e.overlay.add(L);let I=at(i),Z=at(o),W=0,U=!1,h=!0,O=0,z=0,ee=!1,ae={renders:0,updates:0,visible:!1,reveal:0,fade:0,meshes:R.size};function q(){if(typeof document>"u")return 1;let M=document.scrollingElement||document.documentElement,V=Math.max(0,(M.scrollHeight||0)-innerHeight);if(V<=8)return 1;let _=M.scrollTop||window.scrollY||window.pageYOffset||0,j=at(_/V),re=1-Math.max(.02,I);return X.MathUtils.smoothstep(j,re,1)}function le(){let M=e.renderer,V=M.getRenderTarget(),_=M.getClearColor(new X.Color),j=M.getClearAlpha();M.setRenderTarget(b),M.setClearColor(0,0),M.clear(),M.render(n,p),M.setClearColor(_,j),M.setRenderTarget(V),O+=1,ae.renders=O,h=!1}function B(M,V){let _=Math.min(e.renderer.getPixelRatio(),1.25),j=Math.max(2,Math.floor(M*_)),re=Math.max(2,Math.floor(V*_));p.aspect=M/Math.max(1,V),p.updateProjectionMatrix(),(b.width!==j||b.height!==re)&&(b.setSize(j,re),h=!0)}let Y={name:"footer-scene",label:"Footer scene",enabled:!0,object:L,scene:n,camera:p,target:b,meshes:R,tags:F,stats:ae,setEnabled(M){this.enabled=!!M,L.visible=this.enabled&&U},setReach(M){I=at(M),h=!0},setFade(M){Z=at(M)},setTint(M){P=at(M);for(let V of R.keys())k(V);h=!0},setTag(M,V={}){let _=Kt(M),j=F.get(_);return j?(V.color!=null&&(j.color=new X.Color(V.color)),V.scale!=null&&(j.scale=Number(V.scale)),V.visible!=null&&(j.visible=!!V.visible),V.delay!=null&&(j.delay=Number(V.delay)),k(_),h=!0,!0):!1},getTag(M){let V=F.get(Kt(M));return V?{visible:V.visible,scale:V.scale,delay:V.delay,color:V.color?"#"+V.color.getHexString():null}:null},setSize(M,V){B(M,V)},update(M,V){if(!this.enabled)return;z+=1,ae.updates=z,W=q();let _=W*Z;if(U=_>.002,ae.visible=U,ae.reveal=+W.toFixed(4),ae.fade=+_.toFixed(4),L.visible=U,!!U)if(L.material.uniforms.uFade.value=_,T){if(h){for(let[j,re]of F){let G=R.get(j);G&&(G.scale.setScalar(re.scale),G.visible=re.visible,re.contact&&(re.contact.visible=re.visible))}le()}}else{let j=(t.mouse.x-.5)*2,re=(t.mouse.y-.5)*2;p.position.set(j*.26*W,1.5+re*.12+.08*W,7.6+1.7*W),p.lookAt(f.x+j*.12,f.y+re*.04,0);let G=ia(at(W));for(let[K,ue]of F){let ne=R.get(K);if(!ne)continue;let Pe=at((G-ue.delay)/Math.max(1e-4,1-ue.delay));ne.scale.setScalar(ue.scale*(.62+.38*ia(Pe))),ne.visible=ue.visible,ue.contact&&(ue.contact.visible=ue.visible)}le()}},destroy(){if(!ee){ee=!0,e.overlay.remove(L),L.geometry.dispose(),L.material.dispose(),b.dispose(),S.dispose();for(let M of F.values())M.contact&&(n.remove(M.contact),M.contact.geometry.dispose(),M.contact.material.dispose());l.traverse(M=>{M.geometry&&M.geometry.dispose();let V=Array.isArray(M.material)?M.material:M.material?[M.material]:[];for(let _ of V){for(let j of["map","normalMap","emissiveMap","roughnessMap","metalnessMap","aoMap"])_[j]&&_[j].dispose();_.dispose()}})}}};B(typeof innerWidth=="number"?innerWidth:1440,typeof innerHeight=="number"?innerHeight:900);for(let[M,V]of F){let _=R.get(M);_&&_.scale.setScalar(V.scale)}return Y}import*as ve from"three";var Ga=`
attribute vec2 aEm;
varying vec2 vUv;
varying vec2 vEm;
void main() {
  vUv = uv;
  vEm = aEm;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`,Ia=`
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
}`;async function _a(e,t,{font:a="assets/fonts/dmserif-msdf.json",atlas:i="assets/fonts/dmserif-msdf.png",text:o="Surfaces that answer.",thickness:x=1,noise:A=10,duration:g=6,progress:T=null}={}){let w=te(),[l,u]=await Promise.all([fetch(a).then(h=>h.json()),new ve.TextureLoader().loadAsync(i)]);u.colorSpace=ve.NoColorSpace,u.minFilter=ve.LinearMipmapLinearFilter,u.magFilter=ve.LinearFilter;let y=l.atlas.width,m=l.atlas.height,s=String(l.atlas.yOrigin||"top").toLowerCase()!=="bottom",R=new Map(l.glyphs.map(h=>[h.unicode,h])),r=[],n=0,p=1/0,f=-1/0;for(let h of o){let O=R.get(h.codePointAt(0));if(!O){n+=.32;continue}let z=O.planeBounds;z&&(r.push({x0:n+z.left,y0:z.bottom,x1:n+z.right,y1:z.top,ab:O.atlasBounds}),p=Math.min(p,z.bottom),f=Math.max(f,z.top)),n+=O.advance}if(!r.length)throw new Error('msdf-title: atlas has no glyphs for "'+o+'"');let E=n,c=E/2,d=(p+f)/2,H=[],S=[],v=[],P=(h,O,z,ee)=>{H.push(h-c,O-d,0),S.push(z,ee),v.push(h-c,O-d)};for(let h of r){let O=h.ab.left/y,z=h.ab.right/y,ee=s?1-h.ab.top/m:h.ab.top/m,ae=s?1-h.ab.bottom/m:h.ab.bottom/m;P(h.x0,h.y0,O,ae),P(h.x1,h.y0,z,ae),P(h.x1,h.y1,z,ee),P(h.x0,h.y0,O,ae),P(h.x1,h.y1,z,ee),P(h.x0,h.y1,O,ee)}let F=new ve.BufferGeometry;F.setAttribute("position",new ve.Float32BufferAttribute(H,3)),F.setAttribute("uv",new ve.Float32BufferAttribute(S,2)),F.setAttribute("aEm",new ve.Float32BufferAttribute(v,2));let D=new ve.ShaderMaterial({vertexShader:Ga,fragmentShader:Ia,uniforms:{tAtlas:{value:u},uProgress:{value:T??0},uThickness:{value:x},uNoise:{value:A},uPxRange:{value:8},uDuration:{value:Math.max(.01,g)},uRadius:{value:new ve.Vector2(Math.max(.2,E/2),Math.max(.2,(f-p)/2))},uInk:{value:new ve.Vector3(w.ink[0],w.ink[1],w.ink[2])},uCool:{value:new ve.Vector3(w.cool[0],w.cool[1],w.cool[2])}},transparent:!0,depthTest:!1,depthWrite:!1,side:ve.DoubleSide}),N=new ve.Mesh(F,D);N.frustumCulled=!1,N.renderOrder=10,e.overlay.add(N);let k=!!e.reduceMotion,b=T,L=Math.max(.01,g),I=x,Z={glyphs:r.length,progress:T??0};function W(h,O){let z=2*Math.tan(30*Math.PI/360)*15,ee=z*(h/Math.max(1,O)),ae=Math.min(1,ee*.84/Math.max(.001,E));N.scale.setScalar(ae),N.position.set(0,-z*.16,0);let q=ae/z*O;D.uniforms.uPxRange.value=Math.max(1,q*(l.atlas.distanceRange/l.atlas.size))}let U={name:"msdf-title",label:"MSDF title",enabled:!0,object:N,material:D,stats:Z,setEnabled(h){this.enabled=!!h,N.visible=!!h},setThickness(h){I=Math.max(0,h),D.uniforms.uThickness.value=I},setNoise(h){D.uniforms.uNoise.value=Math.max(0,h)},setDuration(h){L=Math.max(.01,h)},setProgress(h){b=h==null?null:Math.max(0,Math.min(1,h)),b!=null&&(D.uniforms.uProgress.value=b)},setSize(h,O){W(h,O)},update(h,O){if(!this.enabled)return;let z=b??(k?1:Math.min(1,O/L));Z.progress=+z.toFixed(3),D.uniforms.uProgress.value=z},destroy(){e.overlay.remove(N),F.dispose(),D.dispose(),u.dispose()}};return W(typeof innerWidth=="number"?innerWidth:1440,typeof innerHeight=="number"?innerHeight:900),T!=null&&(D.uniforms.uProgress.value=T),U}import*as Ce from"three";var qa=`
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`,ja=`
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
}`;async function Ya(e,t,{src:a="assets/video/loop.mp4",poster:i="assets/video/loop-poster.jpg",amount:o=4,progress:x=null,still:A=!1,duration:g=3}={}){let T=te(),w=!!e.reduceMotion,l=await new Ce.TextureLoader().loadAsync(i);l.colorSpace=Ce.NoColorSpace;let u=document.createElement("video");u.muted=!0,u.loop=!0,u.playsInline=!0,u.preload="auto",u.src=a;let y=new Ce.VideoTexture(u);y.colorSpace=Ce.NoColorSpace,y.minFilter=Ce.LinearFilter,y.magFilter=Ce.LinearFilter;let m=!1;!A&&!w?(u.addEventListener("canplay",()=>{u.play().then(()=>{m=!0}).catch(()=>{m=!1})},{once:!0}),u.load()):A||u.load();let s=new Ce.ShaderMaterial({vertexShader:qa,fragmentShader:ja,uniforms:{tVideo:{value:A||w?l:y},uProgress:{value:x??(w?1:0)},uAmount:{value:w?0:o},uMouse:{value:new Ce.Vector2(.5,.5)},uAspect:{value:1.6}},transparent:!1,depthTest:!1,depthWrite:!1}),R=new Ce.PlaneGeometry(1,1),r=new Ce.Mesh(R,s);r.frustumCulled=!1,r.renderOrder=9,e.overlay.add(r);let n=x,p=o,f=Math.max(.2,g),E=!1,c={ready:!1,playing:!1,progress:0,videoTime:0,still:!!A};c.playing=m;let d=2*Math.tan(30*Math.PI/360)*15;function H(v,P){let F=s.uniforms.uProgress.value,N=d*(v/Math.max(1,P))*(.56+.44*F),k=d*(.34+.66*F);r.scale.set(N,k,1),r.position.set(0,0,0),s.uniforms.uAspect.value=v/Math.max(1,P)}let S={name:"video-bulge",label:"Video bulge",enabled:!0,object:r,material:s,video:u,stats:c,setEnabled(v){this.enabled=!!v,r.visible=!!v,v?m&&u.play().catch(()=>{}):u.pause()},setAmount(v){p=Math.max(0,v),s.uniforms.uAmount.value=w?0:p},setProgress(v){n=v==null?null:Math.max(0,Math.min(1,v)),n!=null&&(s.uniforms.uProgress.value=n)},setDuration(v){f=Math.max(.2,v)},setSize(v,P){H(v,P)},update(v,P){if(!this.enabled)return;let F=n??(w?1:Math.min(1,P/f));s.uniforms.uProgress.value=F,s.uniforms.uMouse.value.set(t.mouse.x,t.mouse.y);let D=u.readyState>=2;if(c.ready=D,c.playing=m&&!u.paused,c.progress=+F.toFixed(3),c.videoTime=+u.currentTime.toFixed(2),!A&&!w){let N=D?y:l;s.uniforms.tVideo.value!==N&&(s.uniforms.tVideo.value=N)}H(e.renderer.getSize(new Ce.Vector2).x,e.renderer.getSize(new Ce.Vector2).y)},destroy(){e.overlay.remove(r),R.dispose(),s.dispose(),u.pause(),u.removeAttribute("src"),u.load(),y.dispose(),l.dispose()}};return H(typeof innerWidth=="number"?innerWidth:1440,typeof innerHeight=="number"?innerHeight:900),S}import*as be from"three";var Xa=`
varying vec3 vWorld;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorld = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}`,$a=`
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
}`;function Ka(e,t,{level:a=-1.35,wave:i=1,ripple:o=1,opacity:x=.9,caustics:A=1,reflection:g=!0}={}){let T=te(),w=typeof window<"u"&&window.matchMedia?window.matchMedia("(pointer: coarse)").matches:!1,l=g&&!w,u=new be.PlaneGeometry(34,24,1,1);u.rotateX(-Math.PI/2);let y=new be.WebGLRenderTarget(2,2,{minFilter:be.LinearFilter,magFilter:be.LinearFilter,depthBuffer:!0,stencilBuffer:!1}),m=new be.PerspectiveCamera,s=new be.Vector3,R=new be.ShaderMaterial({vertexShader:Xa,fragmentShader:$a,uniforms:{tScene:{value:e.rtWorld.texture},tReflect:{value:y.texture},tNoise:{value:null},uRes:{value:new be.Vector2(1,1)},uMouse:{value:new be.Vector2(.5,.5)},uTime:{value:0},uWave:{value:i},uRipple:{value:o},uOpacity:{value:x},uCaustics:{value:A},uHasReflect:{value:0},uInk:{value:new be.Vector3(T.ink[0],T.ink[1],T.ink[2])},uCool:{value:new be.Vector3(T.cool[0],T.cool[1],T.cool[2])}},transparent:!0,depthTest:!1,depthWrite:!1}),r=new be.Mesh(u,R);r.position.set(0,a,5),r.frustumCulled=!1,r.renderOrder=5,e.overlay.add(r);let n=!!e.reduceMotion,p=!0;function f(){let c=e.camera,d=c.position;m.position.set(d.x,2*a-d.y,d.z),c.getWorldDirection(s);let H=d.x+s.x,S=d.y+s.y,v=d.z+s.z;m.up.set(0,-1,0),m.lookAt(H,2*a-S,v),m.fov=c.fov,m.aspect=c.aspect,m.near=c.near,m.far=c.far,m.updateProjectionMatrix();let P=e.renderer,F=P.getRenderTarget(),D=P.getClearColor(new be.Color),N=P.getClearAlpha();P.setRenderTarget(y),P.clear(),P.render(e.world,m),P.setRenderTarget(F),P.setClearColor(D,N)}return{name:"water-ripples",label:"Water surface",enabled:!0,object:r,material:R,rtReflect:y,reflecting:l,setEnabled(c){this.enabled=!!c,r.visible=!!c},setNoise(c){R.uniforms.tNoise.value=c},setCaustics(c){R.uniforms.uCaustics.value=c},setLevel(c){a=c,r.position.y=c},setWave(c){R.uniforms.uWave.value=c},setRipple(c){o=c,R.uniforms.uRipple.value=n?0:c},setOpacity(c){x=c,R.uniforms.uOpacity.value=c},setSize(c,d){let H=e.renderer.getPixelRatio(),S=Math.max(2,Math.floor(c*H*.5)),v=Math.max(2,Math.floor(d*H*.5));y.width===S&&y.height===v||(y.setSize(S,v),p=!0)},update(c,d){let H=R.uniforms,S=e.renderer.getSize(new be.Vector2);H.uRes.value.set(S.x,S.y),H.tScene.value=e.rtWorld.texture,H.uMouse.value.set(t.mouse.x,t.mouse.y),H.uTime.value=n?1.7:d,H.uRipple.value=n?0:o,r.position.y=a,l?((!n||p)&&(f(),p=!1),H.tReflect.value=y.texture,H.uHasReflect.value=1):H.uHasReflect.value=0},destroy(){e.overlay.remove(r),u.dispose(),R.dispose(),y.dispose()}}}import"three";function Za(e,{range:t=3.2,ease:a=.09,z0:i=15,invert:o=!1}={}){let x=0,A=0,g=t,T=a,w=()=>{let s=document.scrollingElement||document.documentElement,R=Math.max(0,(s.scrollHeight||0)-innerHeight);if(R>8){let r=s.scrollTop||window.scrollY||window.pageYOffset||0,n=Math.min(1,Math.max(0,r/R));return x=o?1-n:n,!0}return!1},l=()=>{w()};addEventListener("scroll",l,{passive:!0}),addEventListener("resize",l);let u=s=>{w()||(x=Math.min(1,Math.max(0,1-s.clientY/innerHeight)))};addEventListener("pointermove",u,{passive:!0}),w();let y=i;return{name:"scroll-dolly",label:"Scroll dolly",enabled:!0,progress:0,update(s){w();let R=Math.min(1,Math.max(0,s*6))*(T/.09);A+=(x-A)*R,this.progress=A,y=i-A*g,e.camera.position.z=y,e.camera.updateProjectionMatrix()},setEnabled(s){this.enabled=s,s||(e.camera.position.z=i,e.camera.updateProjectionMatrix())},setSize(){},setRange(s){g=s},setEase(s){T=Math.max(.001,s)},setProgress(s){A=x=Math.min(1,Math.max(0,s))},dispose(){removeEventListener("scroll",l),removeEventListener("resize",l),removeEventListener("pointermove",u)},destroy(){this.dispose()}}}function Qa(e,{gain:t=1}={}){let a=Math.max(0,Math.min(1,t)),i=null,o=0,x=()=>document.scrollingElement||document.documentElement;return{name:"fast-scroll-extrude",label:"Fast-scroll extrusion",enabled:!0,velocity:0,update(g){let w=x().scrollTop||window.scrollY||window.pageYOffset||0;i==null&&(i=w);let l=Math.max(.001,g),u=(w-i)/l*a;i=w;let y=Math.max(-1,Math.min(1,u/1200));o+=(y-o)*Math.min(1,l*6),e.reduceMotion&&(o=0),this.velocity=o;let m=e.layers.find(s=>s.name==="relief");m&&m.setScrollVelocity&&m.setScrollVelocity(o)},setSize(){},setEnabled(g){if(this.enabled=g,!g){o=0;let T=e.layers.find(w=>w.name==="relief");T&&T.setScrollVelocity&&T.setScrollVelocity(0)}},setGain(g){a=Math.max(0,Math.min(1,Number(g)||0))}}}import*as Le from"three";function Ja(e,{count:t=400,spread:a=30,heightRange:i=12,z:o=2.6,drift:x=.5,size:A=1,color:g=null,cool:T=null}={}){let w=Math.max(1,Math.round(t)),l=new Float32Array(w*3),u=new Float32Array(w),y=new Float32Array(w);for(let S=0;S<w;S++)l[S*3]=(Math.random()-.5)*a,l[S*3+1]=(Math.random()-.5)*i,l[S*3+2]=o+(Math.random()-.5)*3.5,u[S]=Math.random(),y[S]=.4+Math.random()*.9;let m=new Le.BufferGeometry;m.setAttribute("position",new Le.BufferAttribute(l,3)),m.setAttribute("aSeed",new Le.BufferAttribute(u,1)),m.setAttribute("aSize",new Le.BufferAttribute(y,1));let s=te(),R=g?Ie(g,s.accent):s.accent.slice(),r=T?Ie(T,s.cool):s.cool.slice(),n=ot(s.surface)<.5?3.4:1,p=Math.max(0,Math.min(1,x)),f=!!e.reduceMotion,E={uTime:{value:0},uPixelRatio:{value:e.renderer.getPixelRatio()},uSizeScale:{value:n},uMoteSize:{value:Math.max(.05,Number(A)||1)},uDrift:{value:p},uOpacity:{value:f?.55:1},uWarm:{value:new Le.Vector3(R[0],R[1],R[2])},uCool:{value:new Le.Vector3(r[0],r[1],r[2])}},c=new Le.ShaderMaterial({vertexShader:Gt,fragmentShader:It,uniforms:E,transparent:!0,depthWrite:!1,blending:Le.AdditiveBlending}),d=new Le.Points(m,c);d.frustumCulled=!1,e.world.add(d);let H=0;return{name:"dust-motes",label:"Dust motes",enabled:!0,uniforms:E,update(S,v){H=f?0:v,E.uTime.value=H},setSize(){E.uPixelRatio.value=e.renderer.getPixelRatio()},setEnabled(S){this.enabled=S,d.visible=S},setDrift(S){p=Math.max(0,Math.min(1,Number(S)||0)),E.uDrift.value=p},setMoteSize(S){E.uMoteSize.value=Math.max(.05,Number(S)||1)},destroy(){e.world.remove(d),m.dispose(),c.dispose()}}}import*as se from"three";function er(e=256,t=11){let a=new Uint8Array(e*e*4),i=(T,w)=>{let l=Math.imul(T,374761393)^Math.imul(w,668265263)^Math.imul(t,1442695041);return l=Math.imul(l^l>>>13,1274126177),l^=l>>>16,(l>>>0)/4294967296},o=(T,w,l)=>T+(w-T)*l,x=T=>T*T*(3-2*T),A=(T,w,l)=>{let u=Math.floor(T),y=Math.floor(w),m=x(T-u),s=x(w-y),R=(u%l+l)%l,r=(R+1)%l,n=(y%l+l)%l,p=(n+1)%l;return o(o(i(R,n),i(r,n),m),o(i(R,p),i(r,p),m),s)};for(let T=0;T<e;T++)for(let w=0;w<e;w++){let l=0,u=.5,y=4;for(let s=0;s<5;s++)l+=u*A(w/e*y,T/e*y,y),u*=.5,y*=2;l=Math.min(1,Math.max(0,(l-.34)/.5));let m=(T*e+w)*4;a[m]=a[m+1]=a[m+2]=Math.round(l*255),a[m+3]=255}let g=new se.DataTexture(a,e,e,se.RGBAFormat);return g.wrapS=g.wrapT=se.RepeatWrapping,g.minFilter=se.LinearFilter,g.magFilter=se.LinearFilter,g.colorSpace=se.NoColorSpace,g.needsUpdate=!0,g}var qe=(e,t,a)=>Math.min(a,Math.max(t,e));function tr(e,{duration:t=.9,noiseScale:a=.63,feather:i=.15,uiSmear:o=.4,angle:x=0,swapAt:A=.5,scrollTop:g=!0,focusSwap:T=!0,ink:w=null,preview:l=!1,previewDelay:u=420}={}){let y=e.renderer,m=typeof matchMedia=="function"&&matchMedia("(prefers-reduced-motion: reduce)").matches,s=te(),R=w&&w.length===3?pt(w):pt(s.ink),r=qe(Number(t)||.9,.25,3),n=qe(Number(A)||.5,.2,.8),p=!1,f=0,E=0,c=null,d=!1,H=!1,S=0,v=0,P=0,F=!0,D=new se.ShaderMaterial({vertexShader:De,fragmentShader:_t,uniforms:{tFrom:{value:null},tLive:{value:null},tNoise:{value:er()},uProgress:{value:0},uDir:{value:new se.Vector2(1,0)},uNoiseScale:{value:qe(Number(a)||.63,.05,4)},uFeather:{value:qe(Number(i)||.15,.01,.6)},uSmear:{value:qe(Number(o)??.4,0,2)},uInk:{value:R},uInkAmount:{value:.55}},depthTest:!1,depthWrite:!1}),N=new se.ShaderMaterial({vertexShader:De,fragmentShader:"precision highp float; uniform sampler2D tSrc; varying vec2 vUv; void main(){ gl_FragColor = texture2D(tSrc, vUv); }",uniforms:{tSrc:{value:null}},depthTest:!1,depthWrite:!1}),k=new se.Scene,b=new se.Scene,L=new se.OrthographicCamera(-1,1,1,-1,0,1),I=new se.Mesh(new se.PlaneGeometry(2,2),D);I.frustumCulled=!1,k.add(I);let Z=new se.Mesh(new se.PlaneGeometry(2,2),N);Z.frustumCulled=!1,b.add(Z);let W={minFilter:se.LinearFilter,magFilter:se.LinearFilter,depthBuffer:!1,stencilBuffer:!1},U=null,h=null;function O(){let G=Math.max(2,e.rtComposite.width),K=Math.max(2,e.rtComposite.height);U?(U.width!==G||U.height!==K)&&(U.setSize(G,K),h.setSize(G,K)):(U=new se.WebGLRenderTarget(G,K,W),h=new se.WebGLRenderTarget(G,K,W))}let z=()=>[...document.querySelectorAll("[data-fx-route]")],ee=G=>z().find(K=>K.getAttribute("data-fx-route")===G)||null;function ae(){let G=document.scrollingElement||document.documentElement;G&&G.scrollTo?G.scrollTo(0,0):typeof scrollTo=="function"&&scrollTo(0,0)}function q(G,{focus:K=T}={}){let ue=ee(G);if(!ue)return!1;for(let ne of z())ne===ue?(ne.hidden=!1,ne.setAttribute("data-fx-active","")):(ne.hidden=!0,ne.removeAttribute("data-fx-active"));for(let ne of document.querySelectorAll("[data-fx-to]"))ne.getAttribute("data-fx-to")===G?ne.setAttribute("aria-current","page"):ne.removeAttribute("aria-current");if(ue.hasAttribute("tabindex")||ue.setAttribute("tabindex","-1"),K)try{ue.focus({preventScroll:!0})}catch{ue.focus()}return g&&ae(),document.dispatchEvent(new CustomEvent("fx:route",{detail:{to:G,id:ue.id||null}})),!0}function le(){for(let G of z())G.style.transition="",G.style.opacity=""}function B(){O(),N.uniforms.tSrc.value=e.rtComposite.texture,y.setRenderTarget(U),y.clear(),y.render(b,L),y.setRenderTarget(null)}function Y(G=null){if(!F)return!1;if(m)return G!=null&&q(G),!0;p&&M(),B(),c=G,f=0,E=0,d=!1,H=!1,p=!0,S++;for(let K of z())K.style.transition="opacity 180ms ease";return!0}function M(){p&&(c!=null&&!d&&q(c)&&v++,p=!1,f=1,c=null,le())}function V(G){return!F||!ee(G)?!1:(m||p&&M(),Y(G))}function _(G){if(!F)return;let K=G.target,ue=K&&K.closest?K.closest("[data-fx-to]"):null;if(!ue)return;let ne=ue.getAttribute("data-fx-to");ee(ne)&&(G.preventDefault(),V(ne))}document.addEventListener("click",_);function j(){if(!p||m)return;let G=z();if(G.length){if(!H&&f>=n-.12){H=!0;for(let K of G)K.hidden||(K.style.opacity="0")}if(d)for(let K of G)!K.hidden&&K.style.opacity==="0"&&(K.offsetWidth,K.style.opacity="1")}}let re={name:"page-transition",label:"Page transition",get enabled(){return F},get active(){return p},get progress(){return f},get maxProgress(){return E},get plays(){return S},get swaps(){return v},get frames(){return P},get duration(){return r},hasRoutes(){return z().length>0},go:V,play:()=>Y(null),applyRoute:q,update(G){p&&(P++,f=Math.min(1,f+Math.max(1e-4,G)/r),E=Math.max(E,f),j(),!d&&f>=n&&(d=!0,c!=null&&q(c)&&v++),f>=1&&(p=!1,c=null,f=1,le()))},setSize(){U&&O()},compose(G,K){O();let ue=f*f*(3-2*f),ne=(Number(x)||0)*(Math.PI/180),Pe=D.uniforms;return Pe.tFrom.value=U.texture,Pe.tLive.value=K.texture,Pe.uProgress.value=ue,Pe.uDir.value.set(Math.cos(ne),Math.sin(ne)),Pe.uNoiseScale.value=qe(Number(a)||.63,.05,4),Pe.uFeather.value=qe(Number(i)||.15,.01,.6),Pe.uSmear.value=qe(Number(o)??.4,0,2),G.setRenderTarget(h),G.clear(),G.render(k,L),h},setEnabled(G){F=!!G,F||(p=!1,c=null,le())},setNoiseScale(G){a=qe(Number(G)||.63,.05,4)},setFeather(G){i=qe(Number(G)||.15,.01,.6)},setUiSmear(G){o=qe(Number(G)??.4,0,2)},setAngle(G){x=((Number(G)||0)%360+360)%360},setDuration(G){r=qe(Number(G)||.9,.25,3)},probe(){return{active:p,progress:Number(f.toFixed(3)),maxProgress:Number(E.toFixed(3)),plays:S,swaps:v,frames:P,routes:z().length}},destroy(){document.removeEventListener("click",_),le(),p=!1,U&&U.dispose(),h&&h.dispose(),D.uniforms.tNoise.value.dispose(),D.dispose(),N.dispose(),I.geometry.dispose(),Z.geometry.dispose(),e.transition===re&&(e.transition=null)}};return l&&setTimeout(()=>{F&&!p&&Y(null)},Math.max(120,u)),re}import*as oe from"three";function ar(e){return()=>{e|=0,e=e+1831565813|0;let t=Math.imul(e^e>>>15,1|e);return t=t+Math.imul(t^t>>>7,61|t)^t,((t^t>>>14)>>>0)/4294967296}}var me=(e,t,a)=>Math.min(a,Math.max(t,e));function sa(e,t){if(Array.isArray(e)&&e.length>=3)return new oe.Color(Number(e[0])||0,Number(e[1])||0,Number(e[2])||0);if(typeof e=="string"&&e.trim()){let a=new oe.Color;try{return a.set(e.trim()),a}catch{}}return new oe.Color(t.ink[0],t.ink[1],t.ink[2])}var la=`
  attribute vec4 aRect;
  attribute vec3 aCentre;
  attribute float aSize;
  attribute float aRot;
  attribute float aSeed;
  attribute float aPhase;
  attribute float aAnchor;   // 0 left, 1 right, 2 top
  attribute vec2 aSpan;      // frame half-extents at this card's depth
  attribute vec2 aOffset;    // per-card drag, in span units

  uniform float uTime;
  uniform float uWind;
  uniform float uStiffness;
  uniform float uSpeed;
  uniform float uSmooth;
  uniform float uScale;
  uniform vec2 uPointer;     // -1..1, eased in JS
  uniform vec2 uOffset;      // whole-planting move, in span units
  uniform vec2 uShadowShift; // world offset per unit of card size
  uniform sampler2D tFlow;
  uniform float uHasFlow;

  varying vec2 vUv;
  varying vec4 vRect;
  varying vec2 vScreen;

  void main() {
    vUv = uv;
    vRect = aRect;

    vec2 span = max(aSpan, vec2(1e-4));
    vec2 centre = aCentre.xy + (aOffset + uOffset) * span;

    // The free end travels; the edge the card grows out of is the pivot.
    float w;
    vec2 dir;
    if (aAnchor > 1.5) {
      w = 1.0 - uv.y;
      dir = vec2(1.0, 0.30);
    } else if (aAnchor > 0.5) {
      w = 1.0 - uv.x;
      dir = vec2(0.22, 1.0);
    } else {
      w = uv.x;
      dir = vec2(0.22, 1.0);
    }
    // A stiff stem bends close to the tip only.
    w = pow(smoothstep(0.0, 1.0, w), 1.0 + uStiffness * 1.5);

    // Two bands plus a gust. One sine reads mechanical; the fast band is what
    // "smooth" removes, leaving a long, eased drift.
    float t = uTime * uSpeed * (0.55 + aSeed * 0.55) + aPhase;
    float flutter = 1.0 - 0.8 * uSmooth;
    float s = sin(t) * 0.68 + sin(t * 2.17 + aPhase * 2.7) * 0.32 * flutter;
    s += sin(t * 0.29 + aPhase * 0.6) * 0.35;

    // The flow field leans the whole planting; sampled where the card sits.
    vec4 clipC = projectionMatrix * modelViewMatrix * vec4(centre, aCentre.z, 1.0);
    vec2 suv = clipC.xy / max(clipC.w, 1e-4) * 0.5 + 0.5;
    if (uHasFlow > 0.5) {
      vec4 flow = texture2D(tFlow, suv);
      // The flow lean is part of the animation: speed 0 has to mean still.
      s += (flow.r - 0.5) * 0.6 * clamp(uSpeed, 0.0, 1.0);
    }

    float amp = uWind * (1.0 - 0.55 * uStiffness) * aSize * 0.075 * w;
    vec2 p = position.xy * aSize * uScale;
    p += dir * (s * amp);

    // Pointer: push the free end away. uPointer is eased in JS, so this
    // breathes instead of snapping with every pointer sample.
    vec2 nd = (centre - uPointer * span) / span;
    float prox = smoothstep(0.35, 0.0, length(nd));
    p += normalize(nd + vec2(1e-4)) * prox * 0.18 * aSize * w;

    float c = cos(aRot);
    float sn = sin(aRot);
    vec2 local = vec2(p.x * c - p.y * sn, p.x * sn + p.y * c);
    vec3 world = vec3(centre + local, aCentre.z);

    #ifdef PASS_SHADOW
      world.xy += uShadowShift * aSize * uScale;
    #endif

    vec4 clip = projectionMatrix * modelViewMatrix * vec4(world, 1.0);
    vScreen = clip.xy / clip.w * 0.5 + 0.5;
    gl_Position = clip;
  }
`,rr=`
  precision highp float;
  uniform sampler2D tAtlas;
  uniform float uOpacity;
  uniform float uGrade;
  uniform float uEdge;
  uniform vec3 uTint;
  varying vec2 vUv;
  varying vec4 vRect;
  varying vec2 vScreen;

  void main() {
    vec4 tex = texture2D(tAtlas, vRect.xy + vUv * vRect.zw);
    float a = tex.a;
    if (a < 0.004) discard;

    vec3 c = tex.rgb;
    float l = dot(c, vec3(0.299, 0.587, 0.114));

    // Grade the photograph into the wall: the tint is a single hue, so mixing
    // toward it both desaturates and re-lights the plant in the page palette.
    vec3 tinted = uTint * (0.55 + 0.85 * l);
    c = mix(c, tinted, uGrade);
    c *= 0.94;

    // A subject that reaches the frame boundary must dissolve there, not be
    // chopped by it. Same width as the documented 4.5%.
    float e = min(min(vScreen.x, 1.0 - vScreen.x), min(vScreen.y, 1.0 - vScreen.y));
    float edgeA = smoothstep(0.0, uEdge, e);

    float outA = a * uOpacity * edgeA;
    if (outA < 0.004) discard;
    gl_FragColor = vec4(c, outA);
  }
`,or=`
  precision highp float;
  uniform sampler2D tAtlas;
  uniform float uOpacity;
  uniform float uEdge;
  uniform float uShade;
  uniform vec3 uInk;
  varying vec2 vUv;
  varying vec4 vRect;
  varying vec2 vScreen;

  void main() {
    // Blur the silhouette so the shadow reads as light across plaster, not a
    // second cut-out. Five taps at 1.6% of the cell is ~5 px on screen.
    vec2 uv = vRect.xy + vUv * vRect.zw;
    vec2 o = vRect.zw * 0.016;
    float a = texture2D(tAtlas, uv).a * 0.30;
    a += texture2D(tAtlas, uv + vec2(o.x, 0.0)).a * 0.18;
    a += texture2D(tAtlas, uv - vec2(o.x, 0.0)).a * 0.18;
    a += texture2D(tAtlas, uv + vec2(0.0, o.y)).a * 0.17;
    a += texture2D(tAtlas, uv - vec2(0.0, o.y)).a * 0.17;

    float e = min(min(vScreen.x, 1.0 - vScreen.x), min(vScreen.y, 1.0 - vScreen.y));
    float edgeA = smoothstep(0.0, uEdge, e);

    float outA = a * uShade * uOpacity * 0.55 * edgeA;
    if (outA < 0.004) discard;
    gl_FragColor = vec4(mix(vec3(0.035, 0.045, 0.04), uInk * 0.24, 0.55), outA);
  }
`;function nr(e,{atlas:t=null,meta:a=null,flowmap:i=null,count:o=10,wind:x=1,stiffness:A=.4,speed:g=1,smooth:T=.6,reach:w=.38,scale:l=1,opacity:u=.92,tint:y=null,grade:m=.45,shade:s=.55,edge:R=.045,offsetX:r=0,offsetY:n=0,seed:p=7,safe:f=null,layout:st=null}={}){if(!t)return null;let c=!!(e.reduceMotion??(typeof matchMedia=="function"&&matchMedia("(prefers-reduced-motion: reduce)").matches)),d=te(),H=pt(d.ink),S=Math.max(1,Math.round(o)),v=me(Number.isFinite(Number(x))?Number(x):1,0,2),P=me(Number.isFinite(Number(A))?Number(A):.4,0,1),F=me(Number.isFinite(Number(g))?Number(g):1,0,3),D=me(Number.isFinite(Number(T))?Number(T):.6,0,1),N=me(Number.isFinite(Number(w))?Number(w):.38,.05,.85),k=me(Number.isFinite(Number(l))?Number(l):1,.5,2),b=me(Number.isFinite(Number(u))?Number(u):.92,.05,1),L=me(Number.isFinite(Number(m))?Number(m):.45,0,1),I=me(Number.isFinite(Number(s))?Number(s):.55,0,1),Z=me(Number.isFinite(Number(R))?Number(R):.045,0,.2),W=me(Number.isFinite(Number(r))?Number(r):0,-1.5,1.5),U=me(Number.isFinite(Number(n))?Number(n):0,-1.5,1.5),h=sa(y,d),O=!0,z={left:0,right:0,top:0,bottom:0};if(f&&typeof f=="object")for(let C of["left","right","top","bottom"])z[C]=Math.max(0,Number(f[C])||0);let ee=a&&a.size||2048,ae=(a&&Array.isArray(a.sprites)&&a.sprites.length?a.sprites:Array.from({length:6},(C,Q)=>({index:Q,x:Q%3*682,y:Math.floor(Q/3)*682,w:682,h:682}))).slice(0,9),q=ae.map(C=>[C.x/ee,1-(C.y+C.h)/ee,C.w/ee,C.h/ee]),le=ae.map(C=>Array.isArray(C.bbox)&&C.bbox[3]?C.bbox[3]/C.h:1),B=new oe.PlaneGeometry(1,1,1,1),Y=new oe.InstancedBufferGeometry;Y.index=B.index,Y.setAttribute("position",B.getAttribute("position")),Y.setAttribute("uv",B.getAttribute("uv")),Y.instanceCount=S,Y.boundingSphere=new oe.Sphere(new oe.Vector3(0,0,0),60);let M=new oe.InstancedBufferAttribute(new Float32Array(S*4),4),V=new oe.InstancedBufferAttribute(new Float32Array(S*3),3),_=new oe.InstancedBufferAttribute(new Float32Array(S),1),j=new oe.InstancedBufferAttribute(new Float32Array(S),1),re=new oe.InstancedBufferAttribute(new Float32Array(S),1),G=new oe.InstancedBufferAttribute(new Float32Array(S),1),K=new oe.InstancedBufferAttribute(new Float32Array(S),1),ue=new oe.InstancedBufferAttribute(new Float32Array(S*2),2),ne=new oe.InstancedBufferAttribute(new Float32Array(S*2),2);Y.setAttribute("aRect",M),Y.setAttribute("aCentre",V),Y.setAttribute("aSize",_),Y.setAttribute("aRot",j),Y.setAttribute("aSeed",re),Y.setAttribute("aPhase",G),Y.setAttribute("aAnchor",K),Y.setAttribute("aSpan",ue),Y.setAttribute("aOffset",ne);let Pe=()=>({tAtlas:{value:t},tFlow:{value:i&&i.uniform?i.uniform:null},uTime:{value:0},uWind:{value:c?0:v},uStiffness:{value:P},uSpeed:{value:F},uSmooth:{value:D},uScale:{value:k},uPointer:{value:new oe.Vector2(0,0)},uOffset:{value:new oe.Vector2(W,U)},uShadowShift:{value:new oe.Vector2(.045,-.055)},uHasFlow:{value:i&&i.uniform?1:0}}),Me={...Pe(),uOpacity:{value:b},uGrade:{value:L},uEdge:{value:Z},uTint:{value:h.clone()}},nt=new oe.ShaderMaterial({transparent:!0,depthWrite:!1,side:oe.DoubleSide,uniforms:Me,vertexShader:la,fragmentShader:rr}),Ae={...Pe(),uOpacity:{value:b},uEdge:{value:Z},uShade:{value:I},uInk:{value:H}},ct=new oe.ShaderMaterial({transparent:!0,depthWrite:!1,side:oe.DoubleSide,defines:{PASS_SHADOW:1},uniforms:Ae,vertexShader:la,fragmentShader:or}),je=new oe.Mesh(Y,nt);je.frustumCulled=!1,je.renderOrder=3,e.world.add(je);let Ye=new oe.Mesh(Y,ct);Ye.frustumCulled=!1,Ye.renderOrder=2,e.world.add(Ye);let we={tan:Math.tan(30*Math.PI/360),aspect:1,camZ:15},Ge=[],pe=new Float32Array(S*2);function it(C){if(Array.isArray(C)){for(let Q=0;Q<S&&Q<C.length;Q++){let $=C[Q];Array.isArray($)&&$.length>=2&&(pe[Q*2]=me(Number($[0])||0,-1.5,1.5),pe[Q*2+1]=me(Number($[1])||0,-1.5,1.5))}ne.array.set(pe),ne.needsUpdate=!0}}it(st);let Ke=[];{let C=Math.max(1,Math.floor(S/3)),Q=S-C*3;for(let $=0;$<C;$++)Ke.push(0);for(let $=0;$<C;$++)Ke.push(1);for(let $=0;$<C+Q;$++)Ke.push(2)}function st(){let C=ar(p),Q=we.w||(typeof innerWidth=="number"?innerWidth:1440),$=we.h||(typeof innerHeight=="number"?innerHeight:900),He=we.aspect||Q/Math.max(1,$),Qe=we.tan,Xe=0,Je=0,Fe=0,kt=Ke.reduce((Te,Ue)=>(Te[Ue]=(Te[Ue]||0)+1,Te),{});for(let Te=0;Te<S;Te++){let Ue=Ke[Te],Ct=Ue===0?Xe++:Ue===1?Je++:Fe++,lt=kt[Ue]||1,mt=lt>1?(Ct+.5)/lt:.5,ma=Math.max(.3,le[Te%le.length]),fa=.9+.22*Math.abs(mt*2-1),tt=((Ue===2?1.55:2)+C()*(Ue===2?.65:.8))*fa/ma,At=2.6+C()*1.8,ha=Math.max(1.5,we.camZ-At),ft=Qe*ha,xt=ft*He,Zt=Nt=>Nt/Math.max(1,Q)*2*xt,Qt=Nt=>Nt/Math.max(1,$)*2*ft,Ft=-xt+Zt(z.left),Jt=xt-Zt(z.right),Dt=ft-Qt(z.top),St=-ft+Qt(z.bottom),gt,yt;Ue===0?(gt=Ft-(.5-N)*tt,yt=St+.35*tt+(mt+(C()-.5)*(.7/lt))*(Dt-St-.7*tt)):Ue===1?(gt=Jt+(.5-N)*tt,yt=St+.35*tt+(mt+(C()-.5)*(.7/lt))*(Dt-St-.7*tt)):(gt=Ft+(mt+(C()-.5)*(.24/lt))*(Jt-Ft),yt=Dt+(.5-N)*tt);let pa=(C()*2-1)*(Ue===2?.09:.13),va=C()*Math.PI*2,xa=C(),ga=q[Te%q.length];V.array.set([gt,yt,At],Te*3),_.array[Te]=tt,j.array[Te]=pa,re.array[Te]=xa,G.array[Te]=va,K.array[Te]=Ue,ue.array.set([xt,ft],Te*2),M.array.set(ga,Te*4),Ge[Te]={x:gt,y:yt,z:At,h:tt,spanX:xt,spanY:ft,side:Ue}}for(let Te of[V,_,j,re,G,K,ue,M])Te.needsUpdate=!0}function dt(C,Q,$){let He=C||e.camera;we.tan=Math.tan(He.fov*Math.PI/360),we.aspect=He.aspect||1,we.camZ=He.position.z;let Qe=Q||(e.canvas?e.canvas.clientWidth:0)||(typeof innerWidth=="number"?innerWidth:1440),Xe=$||(e.canvas?e.canvas.clientHeight:0)||(typeof innerHeight=="number"?innerHeight:900);we.w=Qe,we.h=Xe,st()}function rt(){let C=O&&Ae.uShade.value>.001;Ye.visible=C,je.visible=O}let Ze=new oe.Vector2(0,0);dt(e.camera);let da={name:"foliage-wind",label:"Foliage wind",get enabled(){return O},get count(){return S},cards:Ge,update(C){if(c){Me.uWind.value=0,Ae.uWind.value=0;return}let Q=Math.max(0,Math.min(C,.1));Me.uTime.value+=Q,Ae.uTime.value=Me.uTime.value,Me.uWind.value=v,Ae.uWind.value=v;let $=i&&i.mouse?i.mouse:{x:.5,y:.5},He=$.x*2-1,Qe=$.y*2-1,Xe=1-Math.exp(-Q*(2.5+2.5*(1-D)));Ze.x+=(He-Ze.x)*Xe,Ze.y+=(Qe-Ze.y)*Xe,Me.uPointer.value.copy(Ze),Ae.uPointer.value.copy(Ze)},setSize(C,Q,$){dt($,C,Q)},setSafeArea(C){let Q=C||{};for(let $ of["left","right","top","bottom"])z[$]=Math.max(0,Number(Q[$])||0);st()},setEnabled(C){O=!!C,rt()},setWind(C){v=me(Number(C)||0,0,2),c||(Me.uWind.value=v,Ae.uWind.value=v)},setStiffness(C){P=me(Number.isFinite(Number(C))?Number(C):P,0,1),Me.uStiffness.value=P,Ae.uStiffness.value=P},setSpeed(C){F=me(Number.isFinite(Number(C))?Number(C):F,0,3),Me.uSpeed.value=F,Ae.uSpeed.value=F},setSmooth(C){D=me(Number.isFinite(Number(C))?Number(C):D,0,1),Me.uSmooth.value=D,Ae.uSmooth.value=D},setReach(C){N=me(Number.isFinite(Number(C))?Number(C):N,.05,.85),st()},setScale(C){k=me(Number(C)||1,.5,2),Me.uScale.value=k,Ae.uScale.value=k},setOpacity(C){b=me(Number.isFinite(Number(C))?Number(C):b,.05,1),Me.uOpacity.value=b,Ae.uOpacity.value=b},setGrade(C){L=me(Number.isFinite(Number(C))?Number(C):L,0,1),Me.uGrade.value=L},setTint(C){h=sa(C,d),Me.uTint.value.copy(h)},setShade(C){I=me(Number.isFinite(Number(C))?Number(C):I,0,1),Ae.uShade.value=I,rt()},setOffset(C,Q){W=me(Number.isFinite(Number(C))?Number(C):W,-1.5,1.5),U=me(Number.isFinite(Number(Q))?Number(Q):U,-1.5,1.5),Me.uOffset.value.set(W,U),Ae.uOffset.value.set(W,U)},setLayout(C){pe.fill(0),Array.isArray(C)?it(C):(ne.array.set(pe),ne.needsUpdate=!0)},getLayout(){let C=[];for(let Q=0;Q<S;Q++)C.push([+pe[Q*2].toFixed(4),+pe[Q*2+1].toFixed(4)]);return C},pick(C,Q){let $=we.w||innerWidth,He=we.h||innerHeight,Qe=-1,Xe=-1/0;for(let Je=0;Je<S;Je++){let Fe=Ge[Je];if(!Fe)continue;let kt=Fe.x+pe[Je*2]*Fe.spanX+W*Fe.spanX,Te=Fe.y+pe[Je*2+1]*Fe.spanY+U*Fe.spanY,Ue=(kt/(2*Fe.spanX)+.5)*$,Ct=(.5-Te/(2*Fe.spanY))*He,lt=.5*Fe.h*k/(2*Fe.spanX)*$,mt=.5*Fe.h*k/(2*Fe.spanY)*He;Math.abs(C-Ue)<=lt*.92&&Math.abs(Q-Ct)<=mt*.92&&Fe.z>Xe&&(Qe=Je,Xe=Fe.z)}return Qe},beginDrag(C,Q,$){return C<0||C>=S?!1:{i:C,x0:Q,y0:$,ox:pe[C*2],oy:pe[C*2+1]}},dragTo(C,Q,$){if(!C||C.i<0||C.i>=S)return;let He=Ge[C.i];if(!He)return;let Qe=we.w||innerWidth,Xe=we.h||innerHeight,Je=(Q-C.x0)/Qe*2*He.spanX,Fe=($-C.y0)/Xe*2*He.spanY;pe[C.i*2]=me(C.ox+Je/He.spanX,-1.5,1.5),pe[C.i*2+1]=me(C.oy-Fe/He.spanY,-1.5,1.5),ne.array[C.i*2]=pe[C.i*2],ne.array[C.i*2+1]=pe[C.i*2+1],ne.needsUpdate=!0},probe(){let C=we.w||innerWidth,Q=we.h||innerHeight;return{count:S,wind:Number(Me.uWind.value.toFixed(3)),stiffness:P,speed:F,smooth:D,reach:N,scale:k,opacity:b,grade:L,shade:I,tint:"#"+h.getHexString(),time:Number(Me.uTime.value.toFixed(2)),reduce:c,swaying:!c&&v>0&&F>0,visible:je.visible,safe:{...z},offset:[W,U],cards:Ge.map(($,He)=>({side:$.side,z:+$.z.toFixed(2),sx:+((($.x+pe[He*2]*$.spanX+W*$.spanX)/(2*$.spanX)+.5)*C).toFixed(1),sy:+((.5-($.y+pe[He*2+1]*$.spanY+U*$.spanY)/(2*$.spanY))*Q).toFixed(1),halfW:+(.5*$.h*k/(2*$.spanX)*C).toFixed(1),halfH:+(.5*$.h*k/(2*$.spanY)*Q).toFixed(1),drag:[+pe[He*2].toFixed(3),+pe[He*2+1].toFixed(3)]}))}},destroy(){e.world.remove(je),e.world.remove(Ye),Y.dispose(),nt.dispose(),ct.dispose()}};return rt(),da}import*as Ve from"three";function ir(e,{intensity:t=1,wind:a=.8,mist:i=.6,mistOn:o=!0,lightning:x=.25,lightningOn:A=!0,dry:g=null,tint:T=null,drops:w=1500,length:l=1,speed:u=1,spread:y=1,opacity:m=1,size:s=1}={}){let R=te(),r=R.cool,n=R.accent,p=!!e.reduceMotion,f=new Ve.DataTexture(new Uint8Array([255,255,255,255]),1,1);f.needsUpdate=!0;let E={uTime:{value:0},uIntensity:{value:Ne(t,0,2)},uWind:{value:Ne(a,0,2)},uMist:{value:Ne(i,0,1.5)},uMistOn:{value:o?1:0},uFlash:{value:0},uSpread:{value:Ne(y,0,2)},uLength:{value:Ne(l,.2,2.5)},uSpeed:{value:Ne(u,.3,2)},uOpacity:{value:Ne(m,0,1.5)},uSize:{value:Ne(s,.3,2.5)},uDensity:{value:Math.max(.15,Math.min(2.2,w/1500*1.15))},uCool:{value:new Ve.Vector3(r[0],r[1],r[2])},uWarm:{value:new Ve.Vector3(n[0],n[1],n[2])},uTint:{value:T?new Ve.Color(T):new Ve.Color(1,1,1)},uDry:{value:g||f},uHasDry:{value:g?1:0}},c=new Ve.ShaderMaterial({vertexShader:`
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = vec4(position.xy, 0.0, 1.0);
      }
    `,fragmentShader:`
      precision highp float;
      varying vec2 vUv;

      uniform float uTime, uIntensity, uWind, uMist, uFlash;
      uniform float uSpread, uLength, uSpeed, uOpacity, uSize, uDensity;
      uniform float uMistOn;
      uniform vec3 uCool, uWarm, uTint;
      uniform sampler2D uDry;
      uniform float uHasDry;

      float hash21(vec2 p) {
        vec3 p3 = fract(vec3(p.xyx) * 0.1031);
        p3 += dot(p3, p3.yzx + 33.33);
        return fract((p3.x + p3.y) * p3.z);
      }

      float vnoise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
                   mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x), u.y);
      }

      float fbm(vec2 p) {
        float v = 0.0, a = 0.5;
        mat2 r = mat2(0.80, 0.60, -0.60, 0.80);
        for (int i = 0; i < 4; i++) { v += a * vnoise(p); p = r * p * 2.02 + vec2(2.1, 1.7); a *= 0.5; }
        return v;
      }

      // One depth layer of cell-based streaks.
      float cellRain(vec2 uv, float scale, float speed, float density, float seed) {
        vec2 p = uv * vec2(scale, scale * 0.62);
        p.x += uv.y * uWind * 0.10 * scale;      // wind shear (kept small: the per-drop angle carries the variety)
        p.x -= uTime * uWind * 0.018 * scale;    // lateral drift
        p.y += uTime * speed * uSpeed;           // fall speed (p.y grows downward in cell space)

        vec2 cell = floor(p);
        vec2 f = fract(p);
        float r = hash21(cell + seed);
        if (r > density * uDensity) return 0.0;

        // Drop position inside the cell: no column grid.
        vec2 center = vec2(0.15 + 0.70 * hash21(cell + seed + 1.7),
                           0.10 + 0.80 * hash21(cell + seed + 4.3));
        vec2 d = f - center;

        // Per-drop angle: wind + a slow turbulent component + static jitter.
        float ang = (hash21(cell + seed + 7.1) - 0.5) * 0.35 * uSpread
                  + uWind * 0.06
                  + sin(uTime * 0.7 + cell.x * 0.9 + cell.y * 1.3) * 0.04 * uSpread;
        float ca = cos(ang), sa = sin(ang);
        d = mat2(ca, -sa, sa, ca) * d;

        // Exponential tail: most streaks short, a few long.
        float lu = hash21(cell + seed + 2.9);
        float len = (0.16 + 0.16 * lu * lu) * uLength;
        float wid = (0.0012 + 0.0012 * hash21(cell + seed + 6.1)) * uSize;

        float body = 1.0 - smoothstep(0.0, wid, abs(d.x));
        float tail = 1.0 - smoothstep(0.0, len, abs(d.y));
        float lead = 0.85 + 0.15 * smoothstep(-len, len, d.y);
        return body * tail * lead * (0.80 + 0.30 * r);
      }

      void main() {
        vec2 uv = vUv;
        float dry = uHasDry > 0.5 ? smoothstep(0.08, 0.55, texture2D(uDry, uv).r) : 1.0;

        // Three perspective layers: near long/slow, far short/fast.
        float near = cellRain(uv, 11.0, 12.96, 0.45, 1.3);
        float mid  = cellRain(uv, 21.0, 16.28, 0.60, 5.7);
        float far  = cellRain(uv, 39.0, 18.86, 0.75, 9.1);
        float rain = near * 1.00 + mid * 0.70 + far * 0.48;
        rain *= uIntensity;

        // Low mist bank behind the streaks.
        float mn = fbm(uv * vec2(2.4, 1.4) + vec2(uTime * 0.008, uTime * 0.004));
        float band = exp(-pow((uv.y - 0.36) / 0.30, 2.0));
        float mistA = smoothstep(0.32, 0.78, mn) * band * uMist * 0.10 * uMistOn;

        float aRain = clamp(rain * 0.55, 0.0, 0.85) * uOpacity;
        float aFlash = uFlash * 0.16;
        float a = clamp((aRain + mistA + aFlash) * dry, 0.0, 0.9);

        vec3 rainCol = mix(uCool, vec3(0.88, 0.94, 1.0), 0.40) * uTint;
        vec3 mistCol = mix(uCool, uWarm, 0.20);
        vec3 flashCol = vec3(0.80, 0.88, 1.0);
        vec3 col = (rainCol * aRain + mistCol * mistA + flashCol * aFlash)
                 / max(aRain + mistA + aFlash, 1e-4);
        col = mix(col, flashCol, uFlash * 0.35);

        gl_FragColor = vec4(col, a);
      }
    `,uniforms:E,transparent:!0,depthTest:!1,depthWrite:!1,blending:Ve.NormalBlending}),d=new Ve.Mesh(new Ve.PlaneGeometry(2,2),c);d.frustumCulled=!1,d.renderOrder=6,e.overlay.add(d);let H=!!A,S=0,v=x>0&&!p?4+Math.random()*10/Math.max(.15,x):1/0,P=0,F=0,D=Ne(a,0,2),N=()=>{H&&(S=1,typeof window<"u"&&window.dispatchEvent(new CustomEvent("fx-lightning",{detail:{intensity:E.uIntensity.value}})))},k={name:"night-rain",label:"Night rain",enabled:!0,uniforms:E,strike:N,pointer(b,L=0){P=Math.min(1,Math.max(-1,L*2.5))},update(b,L){E.uTime.value=p?.75:L,F+=(P-F)*Math.min(1,b*3),P*=.94,E.uWind.value=Ne(D+F*.35,0,2),S>.001?(S=Math.max(0,S-b*3.4),E.uFlash.value=S>.55?1:S*.55):E.uFlash.value=0,!p&&H&&Number.isFinite(v)&&(v-=b,v<=0&&(N(),v=(6+Math.random()*12)/Math.max(.15,E.uIntensity.value+.2)))},setSize(){},setIntensity(b){E.uIntensity.value=Ne(b,0,2)},setWind(b){D=Ne(b,0,2),E.uWind.value=D},setMist(b){E.uMist.value=Ne(b,0,1.5)},setMistOn(b){E.uMistOn.value=b?1:0},setLightningOn(b){H=!!b,E.uFlash.value=0},setSpread(b){E.uSpread.value=Ne(b,0,2)},setLength(b){E.uLength.value=Ne(b,.2,2.5)},setSpeed(b){E.uSpeed.value=Ne(b,.3,2)},setOpacity(b){E.uOpacity.value=Ne(b,0,1.5)},setWidthScale(b){E.uSize.value=Ne(b,.3,2.5)},setDensity(b){E.uDensity.value=Ne(b,.15,2.2)},setLightning(b){E.uFlash.value=0,v=p||b<=0?1/0:(6+Math.random()*8)/Math.max(.2,b)},setEnabled(b){k.enabled=b,d.visible=b},destroy(){e.overlay.remove(d),d.geometry.dispose(),c.dispose(),f.dispose(),g&&g!==f&&g.dispose()}};return k}function Ne(e,t,a){return Math.min(a,Math.max(t,Number(e)||0))}import*as J from"three";var Mt=720,Ht=450,Tt=8;function sr(e,{coverage:t=.45,waves:a=1,reflection:i=.8,rain:o=.5,autoSplash:x=!0,reflections:A=!0,darkness:g=1,glint:T=1,softness:w=1,opacity:l=1,splashAmount:u=1,noise:y=null,mask:m=null}={}){let s=te(),R=s.cool,r=s.accent,n=!!e.reduceMotion,p=!!m,f=m||null,E=!!e.renderer.extensions.get("EXT_color_buffer_float"),c={type:E?J.HalfFloatType:J.UnsignedByteType,minFilter:J.LinearFilter,magFilter:J.LinearFilter,wrapS:J.ClampToEdgeWrapping,wrapT:J.ClampToEdgeWrapping,depthBuffer:!1,stencilBuffer:!1},d=new J.WebGLRenderTarget(Mt,Ht,c),H=new J.WebGLRenderTarget(Mt,Ht,c),S=new J.DataTexture(new Uint8Array([255,255,255,255]),1,1);S.needsUpdate=!0;let v=Array.from({length:Tt},()=>new J.Vector4(0,0,0,0)),P=0,F=0,D={uPrev:{value:null},uTexel:{value:new J.Vector2(1/Mt,1/Ht)},uEncoded:{value:E?0:1},uDamp:{value:.014},uWaveX:{value:.3},uWaveY:{value:.3},uMask:{value:f||S},uHasMask:{value:p?1:0},uSplashes:{value:v},uSplashCount:{value:0},uClear:{value:0}},N=new J.ShaderMaterial({vertexShader:De,fragmentShader:`
      precision highp float;
      varying vec2 vUv;
      uniform sampler2D uPrev;
      uniform sampler2D uMask;
      uniform float uHasMask;
      uniform vec2 uTexel;
      uniform float uDamp;
      uniform float uWaveX;
      uniform float uWaveY;
      uniform float uEncoded;
      uniform vec4 uSplashes[${Tt}];
      uniform int uSplashCount;
      uniform float uClear;

      float decodeH(float v) { return mix(v, (v - 0.5) * 2.0, uEncoded); }
      float encodeH(float h) { return mix(clamp(h, -1.0, 1.0), 0.5 + 0.5 * clamp(h, -1.0, 1.0), uEncoded); }

      void main() {
        if (uClear > 0.5) {
          float z = encodeH(0.0);
          gl_FragColor = vec4(z, z, 0.0, 1.0);
          return;
        }

        float wetC = uHasMask > 0.5 ? texture2D(uMask, vUv).r : 1.0;
        if (wetC < 0.04) {
          float z = encodeH(0.0);
          gl_FragColor = vec4(z, z, 0.0, 1.0);
          return;
        }

        vec2 dx = vec2(uTexel.x, 0.0);
        vec2 dy = vec2(0.0, uTexel.y);
        vec2 uvE = clamp(vUv + dx, vec2(0.0), vec2(1.0));
        vec2 uvW = clamp(vUv - dx, vec2(0.0), vec2(1.0));
        vec2 uvN = clamp(vUv + dy, vec2(0.0), vec2(1.0));
        vec2 uvS = clamp(vUv - dy, vec2(0.0), vec2(1.0));

        vec4 stateC = texture2D(uPrev, vUv);
        float h = decodeH(stateC.r);
        float hp = decodeH(stateC.g);
        float hE = decodeH(texture2D(uPrev, uvE).r);
        float hW = decodeH(texture2D(uPrev, uvW).r);
        float hN = decodeH(texture2D(uPrev, uvN).r);
        float hS = decodeH(texture2D(uPrev, uvS).r);

        // Reflective boundaries: a neighbour on dry ground mirrors the centre
        // height, so waves bounce off curbs instead of leaking through them.
        if (uHasMask > 0.5) {
          float oE = smoothstep(0.04, 0.22, texture2D(uMask, uvE).r);
          float oW = smoothstep(0.04, 0.22, texture2D(uMask, uvW).r);
          float oN = smoothstep(0.04, 0.22, texture2D(uMask, uvN).r);
          float oS = smoothstep(0.04, 0.22, texture2D(uMask, uvS).r);
          hE = mix(h, hE, oE);
          hW = mix(h, hW, oW);
          hN = mix(h, hN, oN);
          hS = mix(h, hS, oS);
        }

        // Waves are slightly faster in the foreground (the band is nearer).
        float persp = mix(0.7, 1.0, smoothstep(0.0, 0.55, vUv.y));
        float lap = uWaveX * persp * (hE + hW - 2.0 * h) + uWaveY * persp * (hN + hS - 2.0 * h);

        float border = smoothstep(0.94, 1.0, vUv.x) + smoothstep(0.94, 1.0, vUv.y)
                     + (1.0 - smoothstep(0.0, 0.06, vUv.y));
        float damp = clamp(uDamp + border * 0.09, 0.01, 0.22);

        float hn = ((2.0 - damp) * h - (1.0 - damp) * hp + lap) * 0.9955;

        for (int i = 0; i < ${Tt}; i++) {
          if (i >= uSplashCount) break;
          vec4 sp = uSplashes[i];
          vec2 d = vUv - sp.xy;
          d.y *= 1.15;
          float r2 = dot(d, d) / max(sp.z * sp.z, 1e-6);
          if (r2 < 5.5) {
            // Mexican hat: zero net volume, one clean ring.
            hn += sp.w * (1.0 - 1.45 * r2) * exp(-1.45 * r2);
          }
        }

        float taper = uHasMask > 0.5 ? smoothstep(0.04, 0.2, wetC) : 1.0;
        hn = clamp(hn * taper, -1.4, 1.4);
        float energy = clamp(abs(hn - h) * 4.0 + abs(hn) * 0.6, 0.0, 1.0);
        gl_FragColor = vec4(encodeH(hn), encodeH(h), energy, 1.0);
      }
    `,uniforms:D,depthTest:!1,depthWrite:!1}),k=new J.Scene,b=new J.OrthographicCamera(-1,1,1,-1,0,1),L=new J.Mesh(new J.PlaneGeometry(2,2),N);L.frustumCulled=!1,k.add(L),D.uClear.value=1;for(let q of[d,H])e.renderer.setRenderTarget(q),e.renderer.clear(),e.renderer.render(k,b);D.uClear.value=0;let I={tScene:{value:e.rtWorld.texture},tState:{value:H.texture},tNoise:{value:y||S},tMask:{value:f||S},uHasMask:{value:p?1:0},uRes:{value:new J.Vector2(1,1)},uTexel:{value:new J.Vector2(1/Mt,1/Ht)},uEncoded:{value:E?0:1},uCoverage:{value:t},uWaves:{value:a},uReflection:{value:i},uRain:{value:o},uReflectOn:{value:A?1:0},uDark:{value:g},uGlint:{value:T},uSoft:{value:w},uOpacity:{value:l},uTime:{value:0},uCool:{value:new J.Vector3(R[0],R[1],R[2])},uWarm:{value:new J.Vector3(r[0],r[1],r[2])}},Z=new J.ShaderMaterial({vertexShader:De,fragmentShader:`
      precision highp float;
      varying vec2 vUv;
      uniform sampler2D tScene;
      uniform sampler2D tState;
      uniform sampler2D tNoise;
      uniform sampler2D tMask;
      uniform float uHasMask;
      uniform vec2 uRes;
      uniform vec2 uTexel;
      uniform float uCoverage;
      uniform float uWaves;
      uniform float uEncoded;
      uniform float uReflection;
      uniform float uRain;
      uniform float uReflectOn;
      uniform float uDark;
      uniform float uGlint;
      uniform float uSoft;
      uniform float uOpacity;
      uniform float uTime;
      uniform vec3 uCool;
      uniform vec3 uWarm;

      float decodeH(float v) { return mix(v, (v - 0.5) * 2.0, uEncoded); }
      float hs(vec2 uv) { return decodeH(texture2D(tState, clamp(uv, 0.0, 1.0)).r); }

      void main() {
        float band = 0.0;
        if (uHasMask > 0.5) {
          band = texture2D(tMask, vUv).r;
        } else {
          float horizon = 0.30 + uCoverage * 0.52;
          band = 1.0 - smoothstep(horizon - 0.18, horizon + 0.16, vUv.y);
          // One low-frequency modulation only. The previous second noise blob
          // stamped hard-edged patches into the band; at 1440px they read as
          // random boxes on the floor.
          float n = texture2D(tNoise, vUv * vec2(2.2, 1.5)).r;
          band *= 0.86 + 0.14 * n;
          band = clamp(band, 0.0, 1.0);
        }
        if (band < 0.002) discard;

        vec2 tex = uTexel * clamp(uSoft, 0.4, 3.0);
        vec2 dx = vec2(tex.x, 0.0);
        vec2 dy = vec2(0.0, tex.y);
        // A 5-tap average before the gradient takes the sim's 256\xB2 cells out of
        // the highlight; without it a splash crest can look like a stack of
        // squares when magnified to 1440p.
        float hC = (hs(vUv) + hs(vUv + dx) + hs(vUv - dx) + hs(vUv + dy) + hs(vUv - dy)) * 0.2;
        float hE = (hs(vUv + dx) + hs(vUv + dx + dy) + hs(vUv + dx - dy)) * 0.3333;
        float hW = (hs(vUv - dx) + hs(vUv - dx + dy) + hs(vUv - dx - dy)) * 0.3333;
        float hN = (hs(vUv + dy) + hs(vUv + dx + dy) + hs(vUv - dx + dy)) * 0.3333;
        float hS = (hs(vUv - dy) + hs(vUv + dx - dy) + hs(vUv - dx - dy)) * 0.3333;
        float energy = (texture2D(tState, vUv).b
                      + texture2D(tState, clamp(vUv + dx, 0.0, 1.0)).b
                      + texture2D(tState, clamp(vUv - dx, 0.0, 1.0)).b
                      + texture2D(tState, clamp(vUv + dy, 0.0, 1.0)).b
                      + texture2D(tState, clamp(vUv - dy, 0.0, 1.0)).b) * 0.2;

        vec2 grad = vec2(hE - hW, hN - hS);
        float slope = length(grad);

        // A sharp-ish grazing offset: 1.2-4 px at 1440.
        vec2 disp = clamp(grad * vec2(0.20, 0.14) * uWaves, vec2(-0.004), vec2(0.004));
        vec2 rUv = clamp(vUv + disp * band, vec2(0.002), vec2(0.998));

        vec3 base = texture2D(tScene, vUv).rgb;
        vec3 refr = texture2D(tScene, rUv).rgb;

        float refl = clamp(uReflection, 0.0, 1.0) * uReflectOn;
        // Wet stone is darker than dry stone. The reflection is a DARK copy of
        // the scene, not a blend back toward the dry value \u2014 mixing a dark and
        // a bright copy at a high weight lands back on the dry value, which is
        // how the first build's band became invisible.
        vec3 wetCol = refr * (0.52 + 0.24 * refl) * uDark;
        vec3 tint = mix(uCool, uWarm, smoothstep(0.1, 0.9, vUv.x));
        float crest = pow(clamp(energy * 1.6 + slope * 2.2, 0.0, 1.0), 1.8);
        wetCol += tint * crest * (0.25 + 0.60 * refl) * uGlint;

        // A faint colour fringe so the reflection reads liquid, not glossy.
        wetCol.r += (refr.r - base.r) * 0.08 * slope;
        wetCol.b -= (refr.b - base.b) * 0.05 * slope;

        float alpha = band * (0.55 + 0.34 * refl) * uOpacity;
        gl_FragColor = vec4(wetCol, clamp(alpha, 0.0, 0.94));
      }
    `,uniforms:I,transparent:!0,depthTest:!1,depthWrite:!1,blending:J.NormalBlending}),W=new J.Mesh(new J.PlaneGeometry(2,2),Z);W.frustumCulled=!1,W.renderOrder=4,e.overlay.add(W);let U=.4,h=et(u,0,1.5),O=!!x,z=new J.Vector2(.5,.5);function ee(q,le=.5,B=.012){v[F%Tt].set(q.x,q.y,B,le),F+=1,P=Math.min(Tt,P+1),D.uSplashCount.value=P}let ae={name:"wet-ground",label:"Wet ground",enabled:!0,uniforms:I,splash:ee,pointer(q){z.set(q.x,1-q.y)},pointerDown(q){ee(q,n?.3:.55,.01+Math.random()*.004)},update(q,le){if(I.uTime.value=le,I.tScene.value=e.rtWorld.texture,!n&&O&&o>.01&&h>.01&&(U-=q,U<=0)){U=.08+Math.random()*.24/Math.max(.2,o*h);let B=.3+t*.52;ee({x:Math.random(),y:Math.random()*B},(.14+Math.random()*.24)*h,.01+Math.random()*.004)}D.uPrev.value=H.texture,D.uSplashCount.value=P,D.uMask.value=f||S,e.renderer.setRenderTarget(d),e.renderer.clear(),e.renderer.render(k,b),[d,H]=[H,d],I.tState.value=H.texture,P=0,D.uSplashCount.value=0},setSize(q,le){I.uRes.value.set(q,le)},setCoverage(q){I.uCoverage.value=et(q,.05,.95)},setWaves(q){I.uWaves.value=et(q,0,2)},setReflection(q){I.uReflection.value=et(q,0,1)},setReflections(q){I.uReflectOn.value=q?1:0},setAutoSplash(q){O=!!q},setRain(q){I.uRain.value=et(q,0,2)},setDarkness(q){I.uDark.value=et(q,.4,1.6)},setGlint(q){I.uGlint.value=et(q,0,2)},setSoftness(q){I.uSoft.value=et(q,.4,3)},setOpacity(q){I.uOpacity.value=et(q,0,1.5)},setSplash(q){h=et(q,0,1.5)},setEnabled(q){ae.enabled=q,W.visible=q},destroy(){e.overlay.remove(W),W.geometry.dispose(),Z.dispose(),L.geometry.dispose(),N.dispose(),d.dispose(),H.dispose(),S.dispose()}};return ae}function et(e,t,a){return Math.min(a,Math.max(t,Number(e)||0))}var lr=`
.fx-ambience-pill{position:fixed;right:16px;bottom:16px;z-index:40;display:inline-flex;align-items:center;gap:7px;
min-height:34px;padding:6px 12px;border-radius:999px;border:1px solid rgba(196,214,236,.22);
background:rgba(9,13,21,.82);color:#eef3f8;font:600 11px/1 ui-sans-serif,system-ui,sans-serif;
letter-spacing:.08em;text-transform:uppercase;cursor:pointer;backdrop-filter:blur(14px) saturate(130%);
-webkit-backdrop-filter:blur(14px) saturate(130%);box-shadow:0 8px 24px rgba(2,5,12,.45),inset 0 1px rgba(255,255,255,.08);
transition:background-color .15s ease,border-color .15s ease,color .15s ease}
.fx-ambience-pill:hover{background:rgba(30,42,62,.86);border-color:rgba(108,224,242,.35)}
.fx-ambience-pill:focus-visible{outline:2px solid #8ef2ff;outline-offset:3px}
.fx-ambience-pill[aria-pressed="true"]{border-color:rgba(245,169,76,.55);color:#ffc878;background:rgba(45,32,18,.82)}
.fx-ambience-pill svg{width:14px;height:14px;flex:none}
.fx-ambience-pill .fx-amb-bar{display:inline-block;width:2px;background:currentColor;border-radius:1px;
transform-origin:bottom;animation:fx-amb 1.1s ease-in-out infinite}
.fx-ambience-pill .fx-amb-bar:nth-child(2){height:6px;animation-delay:-.2s}
.fx-ambience-pill .fx-amb-bar:nth-child(3){height:10px;animation-delay:-.45s}
.fx-ambience-pill .fx-amb-bar:nth-child(4){height:7px;animation-delay:-.7s}
@keyframes fx-amb{0%,100%{transform:scaleY(.55)}50%{transform:scaleY(1)}}
@media (prefers-reduced-motion:reduce){.fx-ambience-pill .fx-amb-bar{animation:none;transform:scaleY(.8)}}
`;function ur(e,{rain:t=.7,hum:a=.35,drips:i=.5,volume:o=.6,wind:x=.35,thunder:Z=.6,thunderOn:g=!0,space:T=.3,panWidth:w=1,brightness:l=.4,autoplay:u=!1,host:y=null}={}){let m=te(),s=cr(m.accent),R=!!e.reduceMotion,r=null,n=null,p=!1,f=!1,E=null,c=0,d=0,H=0,S=Be(x,0,1),v=Be(Z,0,1),P=!!g,F=Be(T,0,1),D=Be(l,0,1),N=document.createElement("style");N.textContent=lr,document.head.appendChild(N);let k=document.createElement("button");k.type="button",k.className="fx-ambience-pill",k.setAttribute("aria-pressed","false"),k.setAttribute("aria-label","Toggle ambience audio"),k.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9v6h4l5 4V5L8 9H4z"/><path d="M16.5 8.5a5 5 0 0 1 0 7"/></svg><span>Sound</span><span aria-hidden="true" style="display:inline-flex;align-items:flex-end;gap:2px;height:10px"><i class="fx-amb-bar"></i><i class="fx-amb-bar"></i><i class="fx-amb-bar"></i><i class="fx-amb-bar"></i></span>',k.style.setProperty("--fx-warm",s),(y||document.body).appendChild(k);function b(B=2){let Y=Math.floor(r.sampleRate*B),M=r.createBuffer(1,Y,r.sampleRate),V=M.getChannelData(0),_=0;for(let j=0;j<Y;j++){let re=Math.random()*2-1;_=_*.985+re*.015,V[j]=_*3.2+re*.18}return M}function L(){let B=window.AudioContext||window.webkitAudioContext;if(!B)return!1;r=new B;let Y=r.currentTime,M=r.createGain();M.gain.setValueAtTime(0,Y);let V=r.createDynamicsCompressor();V.threshold.value=-18,V.knee.value=20,V.ratio.value=4,V.attack.value=.01,V.release.value=.24;let _=r.createAnalyser();_.fftSize=1024,M.connect(V),V.connect(_),_.connect(r.destination);let j=b(3),re=r.createBufferSource();re.buffer=j,re.loop=!0;let G=r.createBiquadFilter();G.type="lowpass",G.frequency.value=460,G.Q.value=.6;let K=r.createGain();K.gain.value=.5*t,re.connect(G),G.connect(K),K.connect(M);let ue=r.createBiquadFilter();ue.type="bandpass",ue.frequency.value=3100,ue.Q.value=.9;let ne=r.createGain();ne.gain.value=.16*t,re.connect(ue),ue.connect(ne),ne.connect(M);let Pe=r.createOscillator();Pe.frequency.value=.13;let Me=r.createGain();Me.gain.value=.05*t*S,Pe.connect(Me),Me.connect(ne.gain);let nt=r.createGain();nt.gain.value=.035*a;let Ae=r.createBiquadFilter();Ae.type="lowpass",Ae.frequency.value=700,[120,240,360].forEach((st,dt)=>{let rt=r.createOscillator();rt.type=dt===0?"sine":"triangle",rt.frequency.value=st;let Ze=r.createGain();Ze.gain.value=dt===0?1:.28/(dt+1),rt.connect(Ze),Ze.connect(Ae),rt.start(Y)}),Ae.connect(nt),nt.connect(M);let ct=r.createStereoPanner();ct.pan.value=0,ct.connect(M);let je=r.createGain();je.gain.value=.16*a*F;let Ye=r.createDelay(.2);Ye.delayTime.value=.043;let we=r.createDelay(.2);we.delayTime.value=.061;let Ge=r.createBiquadFilter();Ge.type="lowpass",Ge.frequency.value=1600;let pe=r.createGain();pe.gain.value=.18;let it=r.createGain();it.gain.value=.5;let Ke=r.createChannelMerger(2);return je.connect(Ye),je.connect(we),Ye.connect(Ke,0,0),we.connect(Ke,0,1),Ke.connect(Ge),Ge.connect(it),Ge.connect(pe),pe.connect(Ye),pe.connect(we),it.connect(M),re.start(Y),Pe.start(Y),n={master:M,analyser:_,body:G,bodyGain:K,hiss:ue,hissGain:ne,humGain:nt,panNode:ct,send:je,src:re,lfo:Pe,noiseBuf:j,dl:Ye,dr:we,dlp:Ge,fb:pe,wet:it,merger:Ke},M.gain.setTargetAtTime(o,Y,.35),E=setInterval(I,900),!0}function I(){if(!r||!n||!p||i<=.01||Math.random()>i*.55)return;let B=r.currentTime+.02,Y=r.createOscillator();Y.type="sine";let M=900+Math.random()*1400;Y.frequency.setValueAtTime(M,B),Y.frequency.exponentialRampToValueAtTime(M*.32,B+.11);let V=r.createGain();V.gain.setValueAtTime(0,B),V.gain.linearRampToValueAtTime(.05+Math.random()*.05,B+.004),V.gain.exponentialRampToValueAtTime(1e-4,B+.22);let _=r.createStereoPanner();_.pan.setValueAtTime((Math.random()*2-1)*.85,B),Y.connect(V),V.connect(_),_.connect(n.master),Y.start(B),Y.stop(B+.24)}function Z(){if(!r||!n||!p||f||!P||v<=.01)return;let B=r.currentTime;if(B-H<1.8)return;H=B;let Y=2.4+Math.random()*1.4,M=r.createBufferSource();M.buffer=n.noiseBuf,M.loop=!0;let V=r.createBiquadFilter();V.type="lowpass",V.frequency.setValueAtTime(520,B),V.frequency.exponentialRampToValueAtTime(70,B+Y);let _=r.createGain();_.gain.setValueAtTime(0,B),_.gain.linearRampToValueAtTime(.55*v,B+.06),_.gain.exponentialRampToValueAtTime(1e-4,B+Y);let j=r.createStereoPanner();j.pan.setValueAtTime(c,B),M.connect(V),V.connect(_),_.connect(j),j.connect(n.master),M.start(B),M.stop(B+Y+.1)}async function W(){if(f||!r&&!L())return!1;try{await r.resume()}catch{}return p=r.state==="running",O(),p}function U(){p=!1,n&&n.master.gain.setTargetAtTime(0,r.currentTime,.08),O()}function h(){p?U():W()}function O(){k.setAttribute("aria-pressed",p?"true":"false"),k.setAttribute("aria-label",p?"Mute ambience audio":"Play ambience audio"),k.querySelector("span").textContent=p?"Sound on":"Sound"}let z=B=>{d=(B.clientX/Math.max(1,innerWidth)-.5)*1.6*w},ee=()=>{e.reduceMotion||Z()},ae=()=>{p||W(),q()},q=()=>{window.removeEventListener("pointerdown",ae,!0),window.removeEventListener("keydown",ae,!0)};window.addEventListener("pointermove",z,{passive:!0}),window.addEventListener("fx-lightning",ee),u&&(window.addEventListener("pointerdown",ae,!0),window.addEventListener("keydown",ae,!0)),k.addEventListener("click",B=>{B.stopPropagation(),h()}),O();let le={name:"ambience",label:"Procedural ambience",enabled:!0,start:W,stop:U,toggle:h,state(){if(!r)return{running:!1,context:"none",level:0};let B=0;if(n){let Y=new Float32Array(n.analyser.fftSize);n.analyser.getFloatTimeDomainData(Y);let M=0;for(let V=0;V<Y.length;V++)M+=Y[V]*Y[V];B=Math.sqrt(M/Y.length)}return{running:p,context:r.state,level:B}},update(B){!r||!n||(c+=(d-c)*Math.min(1,B*2.2),n.panNode.pan.setTargetAtTime(c,r.currentTime,.08),n.hissGain.gain.setTargetAtTime(.16*t*(.55+.9*D),r.currentTime,.2),n.bodyGain.gain.setTargetAtTime(.5*t*(1.25-.45*D),r.currentTime,.2),n.humGain.gain.setTargetAtTime(.035*a,r.currentTime,.2),n.master.gain.setTargetAtTime(p?o:0,r.currentTime,.12),n.send&&n.send.gain.setTargetAtTime(.16*a*F,r.currentTime,.2))},setRain(B){t=Be(B,0,1.5)},setHum(B){a=Be(B,0,1.2)},setDrips(B){i=Be(B,0,1)},setVolume(B){o=Be(B,0,1)},setWind(B){S=Be(B,0,1)},setThunder(B){v=Be(B,0,1)},setThunderOn(B){P=!!B},setSpace(B){F=Be(B,0,1)},setPan(B){w=Be(B,0,1)},setBrightness(B){D=Be(B,0,1)},setEnabled(B){le.enabled=B,B||U(),k.style.display=B?"":"none"},destroy(){if(f=!0,window.removeEventListener("pointermove",z),window.removeEventListener("fx-lightning",ee),q(),E&&clearInterval(E),k.remove(),N.remove(),r){try{n&&n.src&&n.src.stop()}catch{}try{n&&n.lfo&&n.lfo.stop()}catch{}r.close().catch(()=>{})}r=null,n=null}};return le}function Be(e,t,a){return Math.min(a,Math.max(t,Number(e)||0))}function cr(e){let t=a=>Math.round(Math.max(0,Math.min(1,a))*255);return`rgb(${t(e[0])}, ${t(e[1])}, ${t(e[2])})`}import*as $e from"three";function dr(e,{intensity:t=1,x:a=.5,y:i=.35,radius:o=.45,flicker:x=.6,speed:A=1,warmth:g=.5}={}){let w=te().accent,l={uTime:{value:0},uIntensity:{value:Oe(t,0,2.5)},uX:{value:Oe(a,0,1)},uY:{value:Oe(i,0,1)},uRadius:{value:Oe(o,.05,1.5)},uFlicker:{value:Oe(x,0,1.5)},uSpeed:{value:Oe(A,.2,3)},uWarmth:{value:Oe(g,0,1)},uAspect:{value:1},uWarm:{value:new $e.Vector3(1,.72,.38)},uAccent:{value:new $e.Vector3(w[0],w[1],w[2])}},u=new $e.ShaderMaterial({vertexShader:"varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }",fragmentShader:`
      precision highp float;
      varying vec2 vUv;
      uniform float uTime, uIntensity, uX, uY, uRadius, uFlicker, uSpeed, uWarmth, uAspect;
      uniform vec3 uWarm, uAccent;

      float hash11(float p) {
        p = fract(p * 0.1031);
        p *= p + 33.33;
        p *= p + p;
        return fract(p);
      }
      float noise1(float x) {
        float i = floor(x), f = fract(x);
        float u = f * f * (3.0 - 2.0 * f);
        return mix(hash11(i), hash11(i + 1.0), u);
      }

      void main() {
        vec2 p = (vUv - vec2(uX, uY)) * vec2(uAspect, 1.0);
        float r2 = dot(p, p) / max(uRadius * uRadius, 1e-4);
        // Lumina's measured halo: three Gaussians, tight core.
        float halo = exp(-r2 * 30.0) + 0.55 * exp(-r2 * 11.2) + 0.30 * exp(-r2 * 4.5);
        float flick = 1.0 + uFlicker * (
          0.036 * noise1(uTime * 2.4 * uSpeed) +
          0.019 * noise1(uTime * 6.8 * uSpeed) +
          0.095 * noise1(uTime * 17.5 * uSpeed)
        );
        flick = clamp(flick, 0.86, 1.14);
        vec3 col = mix(uAccent, uWarm, uWarmth);
        gl_FragColor = vec4(col * halo * 0.255 * uIntensity * flick, 1.0);
      }
    `,uniforms:l,transparent:!0,depthTest:!1,depthWrite:!1,blending:$e.AdditiveBlending}),y=new $e.Mesh(new $e.PlaneGeometry(2,2),u);y.frustumCulled=!1,y.renderOrder=5,e.overlay.add(y);let m={name:"candle-glow",label:"Candle glow",enabled:!0,uniforms:l,update(s,R){l.uTime.value=e.reduceMotion?.75:R,l.uAspect.value=(e.canvas.clientWidth||1)/Math.max(1,e.canvas.clientHeight||1)},setSize(){l.uAspect.value=(e.canvas.clientWidth||1)/Math.max(1,e.canvas.clientHeight||1)},setIntensity(s){l.uIntensity.value=Oe(s,0,2.5)},setX(s){l.uX.value=Oe(s,0,1)},setY(s){l.uY.value=Oe(s,0,1)},setRadius(s){l.uRadius.value=Oe(s,.05,1.5)},setFlicker(s){l.uFlicker.value=Oe(s,0,1.5)},setSpeed(s){l.uSpeed.value=Oe(s,.2,3)},setWarmth(s){l.uWarmth.value=Oe(s,0,1)},setEnabled(s){m.enabled=s,y.visible=s},destroy(){e.overlay.remove(y),y.geometry.dispose(),u.dispose()}};return m}function Oe(e,t,a){return Math.min(a,Math.max(t,Number(e)||0))}import*as Ee from"three";async function mr(e,{pack:t="assets/packs/demo",lightX:a=.38,lightY:i=.32,lightZ:o=.18,intensity:x=1.8,shadow:A=1.1,relief:g=1,flicker:T=.6,speed:w=1,roughness:l=.65,ambient:u=.12,fit:y="cover"}={}){let m=new Ee.TextureLoader,s=/\/$/.test(t)?t:`${t}/`,R=await(await fetch(`${s}meta.json`)).json(),r=async k=>{let b=await m.loadAsync(`${s}${k}`);return b.colorSpace=Ee.NoColorSpace,b.wrapS=b.wrapT=Ee.ClampToEdgeWrapping,b.needsUpdate=!0,b},n=R.albedo||R.packed01,p=R.depthmap||R.heightmap||"height.png",[f,E]=await Promise.all([r(n),r(p)]),c=R.normalmap?await r(R.normalmap):hr(),d={uTime:{value:0},uLight:{value:new Ee.Vector3(Re(a,0,1),Re(i,0,1),Re(o,.05,1))},uIntensity:{value:Re(x,0,4)},uShadow:{value:Re(A,0,1.5)},uRelief:{value:Re(g,0,2)},uFlicker:{value:Re(T,0,1.5)},uSpeed:{value:Re(w,.2,3)},uRoughness:{value:Re(l,.15,1)},uAmbient:{value:Re(u,0,1)},uAspect:{value:1},uDepthTexel:{value:new Ee.Vector2(1/932,1/932)},uNormalOn:{value:R.normalmap?1:0},tAlbedo:{value:f},tDepth:{value:E},tNormal:{value:c},uWarm:{value:new Ee.Vector3(1,.72,.38)},uAmbientTint:{value:fr()}},H=new Ee.ShaderMaterial({vertexShader:`
      precision highp float;
      uniform sampler2D tDepth;
      uniform float uRelief;
      varying vec2 vUv;
      varying float vDepth;
      void main() {
        vUv = uv;
        // 7% of the frame at relief 1. The mesh's z scale is the view height,
        // so this local offset stays a fixed fraction at every viewport size.
        float d = texture2D(tDepth, uv).r;
        vDepth = d;
        vec3 p = position;
        p.z += d * 0.07 * uRelief;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
      }
    `,fragmentShader:`
      precision highp float;
      varying vec2 vUv;
      varying float vDepth;

      uniform sampler2D tAlbedo, tDepth, tNormal;
      uniform float uTime, uIntensity, uShadow, uRelief, uFlicker, uSpeed;
      uniform float uRoughness, uAmbient, uAspect, uNormalOn;
      uniform vec2 uDepthTexel;
      uniform vec3 uLight, uWarm, uAmbientTint;

      float hash11(float p) {
        p = fract(p * 0.1031);
        p *= p + 33.33;
        p *= p + p;
        return fract(p);
      }
      float noise1(float x) {
        float i = floor(x), f = fract(x);
        float u = f * f * (3.0 - 2.0 * f);
        return mix(hash11(i), hash11(i + 1.0), u);
      }

      // 32 fixed height-march steps toward the light. The map and the ray are
      // both in the SAME height field units (0.17 * relief), so a fragment is
      // never inside its own occluder; the actual vertex displacement is 0.07.
      float shadowMarch(vec3 pos, vec3 Lv, float dist, float ndl) {
        if (ndl < -0.35) return 0.14;
        float hScale = 0.17 * uRelief;
        float bias = 0.0065 + 0.0055 * (1.0 - max(ndl, 0.0));
        vec2 dir = normalize(Lv.xy + vec2(1e-5));
        float marchLen = min(0.78 * dist, 0.30);
        float occ = 0.0;
        for (int i = 0; i < 32; i++) {
          float t = (float(i) + 0.5) / 32.0;
          vec2 suv = vUv + vec2(dir.x * t * marchLen / uAspect, dir.y * t * marchLen);
          float rayH = vDepth * hScale + bias + (Lv.z / dist) * (t * marchLen);
          float mapH = texture2D(tDepth, suv).r * hScale;
          float pen = 0.020 + 0.24 * t;
          occ = max(occ, smoothstep(rayH - pen, rayH + pen, mapH));
        }
        return 1.0 - clamp(occ * 0.86 * uShadow, 0.0, 0.88);
      }

      vec3 aces(vec3 x) {
        return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
      }

      void main() {
        vec3 albedo = pow(texture2D(tAlbedo, vUv).rgb, vec3(2.2));

        vec3 N;
        if (uNormalOn > 0.5) {
          vec3 nm = texture2D(tNormal, vUv).xyz * 2.0 - 1.0;
          // The plane spans 'aspect' in x and 1 in y, so a UV-space x slope is
          // shallower in world units by the aspect ratio.
          N = normalize(vec3(nm.x / max(uAspect, 1e-3), nm.y, max(nm.z, 0.05)));
        } else {
          float dx = texture2D(tDepth, vUv + vec2(uDepthTexel.x, 0.0)).r
                   - texture2D(tDepth, vUv - vec2(uDepthTexel.x, 0.0)).r;
          float dy = texture2D(tDepth, vUv + vec2(0.0, uDepthTexel.y)).r
                   - texture2D(tDepth, vUv - vec2(0.0, uDepthTexel.y)).r;
          float k = 4.0 * max(uRelief, 0.1);
          N = normalize(vec3(-dx * k, -dy * k, 1.0));
        }

        // Space: x in [0, aspect], y in [0, 1], z in frame-height units.
        float hScale = 0.17 * uRelief;
        vec3 pos = vec3(vUv.x * uAspect, vUv.y, vDepth * hScale);
        vec3 lp = vec3(uLight.x * uAspect, uLight.y, uLight.z);
        vec3 Lv = lp - pos;
        float dist = length(Lv);
        vec3 L = Lv / max(dist, 1e-4);

        float ndl = dot(N, L);
        float sh = uShadow > 0.0 ? shadowMarch(pos, Lv, dist, ndl) : 1.0;

        float flick = 1.0 + uFlicker * (
          0.036 * noise1(uTime * 2.4 * uSpeed) +
          0.019 * noise1(uTime * 6.8 * uSpeed + 13.7) +
          0.095 * noise1(uTime * 17.5 * uSpeed)
        );
        flick = clamp(flick, 0.86, 1.14);

        float att = 1.0 / (0.20 + 2.55 * dist * dist);
        vec3 V = normalize(vec3(0.0, 0.0, 1.0) - pos);
        vec3 H = normalize(L + V);
        float a = max(uRoughness * uRoughness, 0.002);
        float a2 = a * a;
        float nh = max(dot(N, H), 0.0);
        float ndv = max(dot(N, V), 1e-4);
        float ndl0 = max(ndl, 1e-4);
        float D = a2 / (3.14159265 * pow(nh * nh * (a2 - 1.0) + 1.0, 2.0));
        float kk = a * 0.5;
        float G = (ndv / (ndv * (1.0 - kk) + kk)) * (ndl0 / (ndl0 * (1.0 - kk) + kk));
        float vh = max(dot(V, H), 0.0);
        vec3 F = vec3(0.04) + 0.96 * pow(1.0 - vh, 5.0);
        vec3 spec = F * (D * G / (4.0 * ndv * ndl0));

        vec3 direct = (albedo * max(ndl, 0.0) + spec * 0.9) * uWarm * (uIntensity * flick * att * sh);
        float wrap = max((ndl + 0.18) / 1.18, 0.0);
        vec3 sss = uWarm * vec3(0.84, 0.62, 0.46) * (0.11 * wrap * sh * uIntensity * flick);
        vec3 bounce = albedo * uWarm * (1.0 / (0.42 + 1.45 * dist * dist)) * (0.18 * uIntensity * flick);
        // Crevice AO: recessed texels lose more of the ambient than raised ones.
        vec3 amb = albedo * uAmbientTint * (uAmbient * mix(0.35, 1.0, vDepth));

        vec3 col = direct + sss + bounce + amb;
        // Soft knee 0.76, then the reference's ACES -> sRGB. The engine writes
        // linear values with no encoding pass, so the sRGB encode is ours.
        vec3 over = max(col - 0.76, 0.0);
        col = min(col, vec3(0.76)) + over / (1.0 + 0.35 * over / 0.24);
        col = aces(col);
        gl_FragColor = vec4(pow(col, vec3(1.0 / 2.2)), 1.0);
      }
    `,uniforms:d,side:Ee.DoubleSide}),S=new Ee.Mesh(new Ee.PlaneGeometry(1,1,160,160),H);S.frustumCulled=!1,e.world.add(S);let v=d.uLight.value.clone(),P=v.clone(),F=8;function D(k,b,L){F=2*Math.tan(e.camera.fov*Math.PI/360)*e.camera.position.z;let I=F*L,Z=R.aspect||1,W=I,U=W/Z;y==="contain"?U>F&&(U=F,W=U*Z):U<F&&(U=F,W=U*Z),S.scale.set(W*1.02,U*1.02,F)}let N={name:"candle-relight",label:"Candle relight",enabled:!0,uniforms:d,update(k,b){let L=e.reduceMotion?.75:b;d.uTime.value=L;let I=L*d.uSpeed.value,Z=d.uFlicker.value*.6;v.x=Re(P.x+Z*(.014*ca(I*1.95)+.0045*Math.sin(4.35*I)),0,1),v.y=Re(P.y+Z*(.01*ca(I*2.35)+.0032*Math.cos(3.65*I)),0,1),v.z=P.z,d.uLight.value.copy(v),d.uAspect.value=(e.canvas.clientWidth||1)/Math.max(1,e.canvas.clientHeight||1)},setSize(k,b,L){D(k,b,L.aspect),d.uAspect.value=L.aspect,d.uDepthTexel.value.set(1/(E.image.width||932),1/(E.image.height||932))},setLightX(k){P.x=Re(k,0,1)},setLightY(k){P.y=Re(k,0,1)},setLightZ(k){P.z=Re(k,.05,1)},setIntensity(k){d.uIntensity.value=Re(k,0,4)},setShadow(k){d.uShadow.value=Re(k,0,1.5)},setRelief(k){d.uRelief.value=Re(k,0,2)},setFlicker(k){d.uFlicker.value=Re(k,0,1.5)},setSpeed(k){d.uSpeed.value=Re(k,.2,3)},setRoughness(k){d.uRoughness.value=Re(k,.15,1)},setAmbient(k){d.uAmbient.value=Re(k,0,1)},setEnabled(k){N.enabled=k,S.visible=k},destroy(){e.world.remove(S),S.geometry.dispose(),H.dispose(),f.dispose(),E.dispose(),c.dispose()}};return D(e.canvas.clientWidth||1,e.canvas.clientHeight||1,e.camera.aspect),d.uDepthTexel.value.set(1/(E.image.width||932),1/(E.image.height||932)),N}function fr(){let t=te().accent||[1,.8,.5];return new Ee.Vector3(.46*.82+t[0]*.18,.52*.82+t[1]*.18,.62*.82+t[2]*.18)}function hr(){let e=new Ee.DataTexture(new Uint8Array([128,128,255,255]),1,1);return e.colorSpace=Ee.NoColorSpace,e.needsUpdate=!0,e}function ua(e){return e=e*.1031%1,e*=e+33.33,e*=e+e,e%1}function ca(e){let t=Math.floor(e),a=e-t,i=a*a*(3-2*a);return ua(t)*(1-i)+ua(t+1)*i}function Re(e,t,a){return Math.min(a,Math.max(t,Number(e)||0))}import*as We from"three";function pr(e,{x:t=.5,y:a=.18,width:i=.3,height:o=.62,amount:x=1,wind:A=.6,opacity:g=.55,speed:T=1,heat:w=.6,swirl:l=.8,warmth:u=.5}={}){let m=te().accent||[1,.8,.5],s=new We.Vector3(m[0],m[1],m[2]),R=v=>new We.Vector3(.98,.9,.76).lerp(s,v*.3),r=v=>new We.Vector3(.84,.74,.62).lerp(s,v*.45),n={uTime:{value:0},uX:{value:xe(t,0,1)},uY:{value:xe(a,0,1)},uWidth:{value:xe(i,.03,1)},uHeight:{value:xe(o,.05,1.2)},uAmount:{value:xe(x,0,2)},uWind:{value:xe(A,0,2)},uOpacity:{value:xe(g,0,1)},uSpeed:{value:xe(T,.2,3)},uHeat:{value:xe(w,0,2)},uSwirl:{value:xe(l,0,1.4)},uAspect:{value:1},uCursor:{value:new We.Vector2(.5,.2)},uCursorVel:{value:new We.Vector2(0,0)},uCursorOn:{value:0},uWarm:{value:R(xe(u,0,1))},uEdge:{value:r(xe(u,0,1))}},p=new We.ShaderMaterial({vertexShader:"varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }",fragmentShader:`
      precision highp float;
      varying vec2 vUv;
      uniform float uTime, uX, uY, uWidth, uHeight, uAmount, uWind, uOpacity;
      uniform float uSpeed, uHeat, uSwirl, uAspect, uCursorOn;
      uniform vec2 uCursor, uCursorVel;
      uniform vec3 uWarm, uEdge;

      // Smooth polynomial hash: no sin() banding on a moving field.
      float hash21(vec2 p) {
        vec3 p3 = fract(vec3(p.xyx) * 0.1031);
        p3 += dot(p3, p3.yzx + 33.33);
        return fract((p3.x + p3.y) * p3.z);
      }
      float vnoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        float a = hash21(i);
        float b = hash21(i + vec2(1.0, 0.0));
        float c = hash21(i + vec2(0.0, 1.0));
        float d = hash21(i + vec2(1.0, 1.0));
        return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
      }
      float fbm(vec2 p) {
        float sum = 0.0;
        float amp = 0.52;
        mat2 rot = mat2(0.80, 0.60, -0.60, 0.80);
        for (int i = 0; i < 4; i++) {
          sum += amp * vnoise(p);
          p = rot * p * 2.04 + vec2(1.7, 3.1);
          amp *= 0.50;
        }
        return sum;
      }

      void main() {
        float steamAmt = clamp(uAmount, 0.0, 2.0);
        if (steamAmt <= 0.005) discard;

        // Local emitter space: x is 0..1 across the box (0.5 = centre), y is
        // 0 at the base and 1 at the dissipated top.
        vec2 e;
        e.x = (vUv.x - uX) / max(uWidth, 1e-4) + 0.5;
        e.y = (vUv.y - uY) / max(uHeight, 1e-4);
        if (e.y < 0.0 || e.y > 1.0 || e.x < 0.0 || e.x > 1.0) discard;
        float y = e.y;
        float xCentered = (e.x - 0.5) * 2.0; // [-1, 1]

        // Pointer wake: twin counter-rotating eddies + a soft radial part.
        vec2 curlDisp = vec2(0.0);
        float partAtten = 1.0;
        float rimCurlBoost = 1.0;
        if (uSwirl > 0.001 && uCursorOn > 0.5) {
          float swirlAspect = (uWidth * uAspect) / max(uHeight, 1e-4);
          vec2 d = (e - uCursor) * vec2(swirlAspect, 1.0);
          float dist = length(d);
          float influence = exp(-dot(d, d) / (0.092 * 0.092)) * uSwirl;
          if (influence > 0.001) {
            vec2 velAsp = vec2(uCursorVel.x * swirlAspect, uCursorVel.y);
            float spd = length(velAsp);
            vec2 radial = d / max(dist, 0.003);
            vec2 tangent = vec2(-radial.y, radial.x);
            float crossSign = (spd > 0.015)
              ? clamp((velAsp.x * d.y - velAsp.y * d.x) / (spd * max(dist, 0.012)), -1.0, 1.0)
              : 0.72;
            float swirlGain = influence * (0.72 + clamp(spd * 1.45, 0.0, 1.75));
            curlDisp =
              tangent * crossSign * swirlGain * 1.18 +
              radial * influence * 0.52 -
              clamp(velAsp, vec2(-1.45), vec2(1.45)) * influence * 0.54;
            float corePart = exp(-dot(d, d) / (0.036 * 0.036)) * clamp(uSwirl, 0.0, 1.15);
            partAtten = clamp(1.0 - 0.54 * corePart, 0.32, 1.0);
            rimCurlBoost = 1.0 + 0.30 * smoothstep(0.016, 0.048, dist) * clamp(influence, 0.0, 1.0);
          }
        }

        // Wind lean + slow sway as the plume rises.
        float windDrift = (0.04 + 0.12 * clamp(uWind, 0.0, 2.0)) * y * y;
        float sway = sin(uTime * 0.85 + y * 3.8) * 0.08 * y;
        float xWarped = xCentered - windDrift - sway - curlDisp.x * 0.62;

        // Tapered envelope: no rectangular card edge. All smoothsteps are
        // edge0<edge1 and inverted where the reference walked them backwards
        // (reversed smoothstep is undefined on ANGLE and can discard the lot).
        float halfWidth = mix(0.46, 0.82, smoothstep(0.0, 0.85, y));
        float horizMask = 1.0 - smoothstep(halfWidth * 0.14, halfWidth, abs(xWarped));
        float vertBase = smoothstep(0.0, 0.15, y);
        float vertTop = pow(1.0 - smoothstep(0.12, 1.0, y), 1.25);
        float edgeGuard = (1.0 - smoothstep(0.72, 1.0, abs(xCentered))) * smoothstep(0.0, 0.05, y) * (1.0 - smoothstep(0.90, 1.0, y));
        float envelope = horizMask * vertBase * vertTop * edgeGuard;
        if (envelope <= 0.003) discard;

        // Curl-warped painterly wisps, rising continuously.
        float riseSpeed = (0.42 + 0.08 * clamp(uWind, 0.0, 2.0)) * uSpeed;
        vec2 baseCoord = vec2(xWarped * 2.15, y * 2.65 - uTime * riseSpeed);

        // Convective shimmer just above the hot base.
        float shimmerBase = (1.0 - smoothstep(0.0, 0.60, y)) * clamp(uHeat, 0.0, 2.0);
        vec2 heatWave = vec2(
          sin(y * 17.5 - uTime * 5.6 + xWarped * 5.4) * 0.085,
          cos(xWarped * 12.0 - uTime * 4.2 + y * 8.0) * 0.045
        ) * shimmerBase;

        vec2 curlField = vec2(
          fbm(baseCoord + vec2(1.3, -uTime * 0.16)) - 0.5,
          fbm(baseCoord + vec2(5.7, 2.4 - uTime * 0.12)) - 0.5
        );
        vec2 interactiveWarp = vec2(-curlDisp.x * 2.35, curlDisp.y * 2.05);
        vec2 warpedCoord = baseCoord + curlField * (0.85 + 0.65 * y) + interactiveWarp + heatWave;
        float wispA = fbm(warpedCoord * 1.15);
        float wispB = fbm(warpedCoord * 2.10 + vec2(-uTime * 0.14, -uTime * 0.34));

        float filamentA = smoothstep(0.38, 0.76, wispA);
        float filamentB = smoothstep(0.44, 0.80, wispB);
        float ridges = 1.0 - abs(wispA * 2.0 - 1.0);
        float painterlyWisps = filamentA * 0.52 + filamentB * 0.28 + pow(ridges, 2.4) * 0.36;

        float alpha = envelope * painterlyWisps * uOpacity * clamp(steamAmt, 0.0, 1.85) * partAtten * rimCurlBoost;
        if (alpha <= 0.004) discard;

        vec3 col = mix(uEdge, uWarm, clamp(filamentA * 0.75 + (1.0 - y) * 0.25, 0.0, 1.0));
        gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.68));
      }
    `,uniforms:n,transparent:!0,depthTest:!1,depthWrite:!1,blending:We.NormalBlending}),f=new We.Mesh(new We.PlaneGeometry(2,2),p);f.frustumCulled=!1,f.renderOrder=6,e.overlay.add(f);let E=new We.Vector2(.5,.1),c=new We.Vector2(.5,.1),d=new We.Vector2(0,0),H=!1,S={name:"steam-plume",label:"Steam plume",enabled:!0,uniforms:n,update(v,P){n.uTime.value=e.reduceMotion?.75:P*n.uSpeed.value,n.uAspect.value=(e.canvas.clientWidth||1)/Math.max(1,e.canvas.clientHeight||1);let F=Math.max(.03,n.uWidth.value),D=Math.max(.05,n.uHeight.value),N=(E.x-n.uX.value)/F+.5,k=(E.y-n.uY.value)/D,b=1-Math.exp(-Math.max(v,.001)*10),L=c.x,I=c.y;c.x+=(N-c.x)*b,c.y+=(k-c.y)*b,d.set((c.x-L)/Math.max(v,.001),(c.y-I)/Math.max(v,.001)),n.uCursor.value.copy(c),n.uCursorVel.value.copy(d),n.uCursorOn.value=H?1:0},pointer(v){v&&(H=!0,E.set(xe(v.x,0,1),xe(v.y,0,1)))},setX(v){n.uX.value=xe(v,0,1)},setY(v){n.uY.value=xe(v,0,1)},setWidth(v){n.uWidth.value=xe(v,.03,1)},setHeight(v){n.uHeight.value=xe(v,.05,1.2)},setAmount(v){n.uAmount.value=xe(v,0,2)},setWind(v){n.uWind.value=xe(v,0,2)},setOpacity(v){n.uOpacity.value=xe(v,0,1)},setSpeed(v){n.uSpeed.value=xe(v,.2,3)},setHeat(v){n.uHeat.value=xe(v,0,2)},setSwirl(v){n.uSwirl.value=xe(v,0,1.4)},setWarmth(v){let P=xe(v,0,1);n.uWarm.value.copy(R(P)),n.uEdge.value.copy(r(P))},setEnabled(v){S.enabled=v,f.visible=v},destroy(){e.overlay.remove(f),f.geometry.dispose(),p.dispose()}};return S}function xe(e,t,a){return Math.min(a,Math.max(t,Number(e)||0))}function vr({host:e=document.body,label:t="Loading",hue:a=168,drift:i=.5,autoplay:o=!1,duration:x=2.6,loop:A=!1,width:g="min(420px, 72vw)",onComplete:T=null}={}){let w=typeof matchMedia=="function"&&matchMedia("(prefers-reduced-motion: reduce)").matches,l=a,u=Math.max(0,Math.min(1,i)),y=0,m=0,s=0,R=0,r=!1,n=!1;function p(){if(!n&&(n=!0,typeof T=="function"))try{T()}catch(b){console.error("[loader] onComplete failed",b)}}let f=document.createElement("div");f.className="fx-loader",f.setAttribute("role","progressbar"),f.setAttribute("aria-valuemin","0"),f.setAttribute("aria-valuemax","100"),f.setAttribute("aria-valuenow","0"),f.setAttribute("aria-label",t),f.style.cssText=`display:flex;flex-direction:column;gap:7px;box-sizing:border-box;width:${g};padding:10px 14px;border-radius:10px;background:rgba(10,14,13,.55);border:1px solid rgba(255,255,255,.16);backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px);color:#f2f7f5;font:11px/1.2 ui-monospace,SFMono-Regular,Menlo,monospace;letter-spacing:.14em;text-transform:uppercase;text-shadow:0 1px 2px rgba(0,0,0,.5)`;let E=document.createElement("div");E.style.cssText="display:flex;justify-content:space-between;gap:12px";let c=document.createElement("span");c.textContent=t;let d=document.createElement("span");d.textContent="0%",d.style.opacity="0.7",E.append(c,d);let H=document.createElement("canvas");H.style.cssText="display:block;width:100%;height:14px",H.setAttribute("aria-hidden","true"),f.append(E,H),e.appendChild(f);let S=H.getContext("2d");function v(){let b=H.width,L=H.height;if(!b||!L)return;S.clearRect(0,0,b,L),S.fillStyle="rgba(255,255,255,.16)",S.fillRect(0,Math.round(L*.52),b,Math.max(1,Math.round(L*.1)));let I=Math.min(1,Math.max(0,y)),Z=Math.round(b*I),W=m*(.6+u*1.8);for(let U=0;U<Z;U++){let h=U/Math.max(1,b),O=.5+.28*Math.sin(h*9+W*2.1)+.14*Math.sin(h*23-W*3.3)+.08*Math.sin(h*47+W*1.2),z=Math.max(8,Math.min(78,34+O*38+(U>Z-3?14:0)));S.fillStyle=`hsl(${l}, 62%, ${z.toFixed(1)}%)`,S.fillRect(U,Math.round(L*.3),1,Math.round(L*.4))}f.dataset.progress=I.toFixed(3),f.dataset.lit=(Z/b).toFixed(3),d.textContent=Math.round(I*100)+"%",f.setAttribute("aria-valuenow",String(Math.round(I*100)))}function P(){let b=Math.min(typeof devicePixelRatio=="number"?devicePixelRatio:1,2),L=Math.max(1,Math.round(f.clientWidth||H.clientWidth||320));H.width=Math.round(L*b),H.height=Math.round(14*b),v()}function F(){r=!1,R&&cancelAnimationFrame(R),R=0}function D(b){if(r){if(s||(s=b),m=(b-s)/1e3,A){let L=x+.9;y=Math.min(1,m%L/x)}else if(y=Math.min(1,m/x),y>=1){y=1,v(),F(),p();return}v(),R=requestAnimationFrame(D)}}function N(){if(n=!1,w){y=1,v(),A||queueMicrotask(p);return}F(),s=0,m=0,r=!0,R=requestAnimationFrame(D)}function k(b){y=Math.min(1,Math.max(0,Number(b)||0)),r||v()}return addEventListener("resize",P),requestAnimationFrame(P),o?N():v(),{el:f,canvas:H,get progress(){return y},setProgress:k,done(){F(),y=1,v(),p()},setLabel(b){c.textContent=b,f.setAttribute("aria-label",b)},setHue(b){l=Number(b)||0,v()},setDrift(b){u=Math.max(0,Math.min(1,Number(b)||0))},setEnabled(b){f.style.display=b?"":"none",b?o&&!r?N():v():F()},probe(){return{progress:y,lit:Number(f.dataset.lit||0)}},destroy(){F(),removeEventListener("resize",P),f.remove()}}}function xr(e,t,a){let i=getComputedStyle(e),o=document.createElement("span");o.textContent=e.textContent||"Hamburgefonstiv",o.style.cssText=`position:absolute;left:-9999px;top:0;white-space:nowrap;visibility:hidden;font-family:${i.fontFamily};font-size:${i.fontSize};font-style:${i.fontStyle};letter-spacing:${i.letterSpacing};`,document.body.appendChild(o),o.style.fontWeight=String(t);let x=o.getBoundingClientRect().width;o.style.fontWeight=String(a);let A=o.getBoundingClientRect().width;return o.remove(),Math.abs(A-x)>.5}function gr(e,t,{minWght:a=300,maxWght:i=700,reach:o=.6}={}){let x=Math.max(1,Number(a)||300),A=Math.max(x+1,Number(i)||700),g=Math.max(.05,Number(o)||.6),T=typeof matchMedia=="function"&&matchMedia("(prefers-reduced-motion: reduce)").matches,w=xr(e,x,A),l=(x+A)/2,u={x:.5,y:.5},y=!1,m=null;function s(){let r=Math.round(l);r!==m&&(m=r,e.style.fontWeight=String(r),e.dataset.wght=String(r),e.dataset.supported="1")}w?e.dataset.supported="1":(e.dataset.supported="0",e.dataset.wght="");let R={name:"title-thickness",label:"Headline weight",enabled:!0,supported:w,get weight(){return l},update(r){if(!w)return;if(T){l=(x+A)/2,s();return}let n=t&&t.mouse?t.mouse:{x:.5,y:.5};Math.abs(n.x-u.x)+Math.abs(n.y-u.y)>1e-4&&(y=!0,u.x=n.x,u.y=n.y);let p=e.getBoundingClientRect(),f=(p.left+p.width/2)/Math.max(1,innerWidth),E=1-(p.top+p.height/2)/Math.max(1,innerHeight),c=n.x-f,d=(n.y-E)*(innerHeight/Math.max(1,innerWidth)),H=Math.hypot(c,d),S=y?Math.max(0,1-H/g):0,v=document.scrollingElement||document.documentElement,P=Math.max(0,(v.scrollHeight||0)-innerHeight),F=P>8?Math.min(1,Math.max(0,(v.scrollTop||0)/P)):0,D=x+(A-x)*Math.min(1,S*.78+F*.5);l+=(D-l)*Math.min(1,Math.max(.001,r)*5),s()},setSize(){},setEnabled(r){this.enabled=r,r||(e.style.fontWeight="")},setMinWeight(r){x=Math.max(1,Number(r)||x)},setMaxWeight(r){A=Math.max(x+1,Number(r)||A)},setReach(r){g=Math.max(.05,Number(r)||g)}};return w&&s(),R}var vt=(e,t,a,i)=>{let o=Number(e);return Number.isFinite(o)?Math.min(a,Math.max(t,o)):i};function yr(e,t){let a=e.dataset?String(e.dataset.chapterTitle||"").trim():"";if(a)return a;let i=e.querySelector("h1,h2,h3,h4,h5,h6");return(i?String(i.textContent||"").replace(/\s+/g," ").trim():"")||`Chapter ${t+1}`}function br(e,t,a){return{name:"chapter-numbers",label:"Chapter numbers",enabled:!0,count:0,get active(){return-1},update(){},setSize(){},setEnabled(){},setNumeralSize(){},setFade(){},setWeight(){},sync(){return-1},go(){},probe(){return{count:0,active:-1,id:null,weight:a,fade:t,size:e,visible:!1}},destroy(){}}}function Er({root:e=typeof document>"u"?null:document,size:t=1,fade:a=.6,weight:i=600,inset:o=28}={}){let x=vt(t,.5,3,1),A=vt(a,0,1,.6),g=vt(i,100,900,600),T=Math.max(0,Number(o)||0),w=[];if(e&&typeof e.querySelectorAll=="function")try{w=Array.from(e.querySelectorAll("[data-chapter]"))}catch{w=[]}let l=w.length;if(!l)return br(x,A,g);let u=e.nodeType===9?e:e.ownerDocument||(typeof document>"u"?null:document),y=u&&u.defaultView||(typeof window>"u"?null:window),m=()=>{try{return!!(y&&typeof y.matchMedia=="function"&&y.matchMedia("(prefers-reduced-motion: reduce)").matches)}catch{return!1}},s=[],R=[],r=new Set;for(let h=0;h<l;h++){let O=w[h],z=O.id;if(!z){z=`fx-chapter-${h+1}`;let ee=1;for(;r.has(z)||u&&typeof u.getElementById=="function"&&u.getElementById(z);)ee+=1,z=`fx-chapter-${h+1}-${ee}`;O.id=z}r.add(z),s.push(z),R.push(yr(O,h))}let n=x,p=A,f=g,E=-1,c=!0,d=0,H=u.createElement("nav");H.className="fx-chapters",H.setAttribute("aria-label","Chapters"),H.dataset.chapters=String(l),H.style.cssText=`position:fixed;box-sizing:border-box;right:${T}px;top:50%;transform:translateY(-50%);z-index:6;background:rgba(8,11,10,.78);border:1px solid rgba(255,255,255,.16);border-radius:12px;padding:10px 8px;backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px);color:#f2f7f5;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:calc(11px * ${n});letter-spacing:.08em;line-height:1.15;text-shadow:0 1px 2px rgba(0,0,0,.45);pointer-events:none;user-select:none;`;let S=u.createElement("ol");S.style.cssText="list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:6px;align-items:flex-end";let v=[];for(let h=0;h<l;h++){let O=u.createElement("li");O.style.cssText="margin:0;padding:0;line-height:1";let z=u.createElement("a");z.className="fx-chapter-link",z.href=`#${s[h]}`,z.dataset.index=String(h),z.textContent=String(h+1).padStart(2,"0"),z.setAttribute("aria-label",R[h]),z.style.cssText="display:block;padding:3px 4px;border:0;background:none;color:#f2f7f5;font-family:inherit;font-size:inherit;text-decoration:none;font-variant-numeric:tabular-nums;pointer-events:auto;",O.appendChild(z),S.appendChild(O),v.push(z)}H.appendChild(S);let P=u&&u.body||(e.nodeType===1?e:null);P&&typeof P.appendChild=="function"&&P.appendChild(H);function F(){H.dataset.activeIndex=String(E);for(let h=0;h<l;h++){let O=v[h],z=h===E;O.style.opacity=z?"1":String(p),O.style.fontWeight=z?String(f):"400",z?(O.setAttribute("aria-current","location"),O.dataset.active="1"):(O.removeAttribute("aria-current"),O.removeAttribute("data-active"))}}function D(){let O=(y&&y.innerHeight||0)*.45,z=0;for(let ee=0;ee<l&&w[ee].getBoundingClientRect().top<=O;ee++)z=ee;return z}function N(){!u||typeof CustomEvent!="function"||u.dispatchEvent(new CustomEvent("fx:chapter",{detail:{index:E,id:s[E]}}))}function k(){if(!c)return E;let h=D();if(h===E)return E;let O=E<0;return E=h,F(),O||N(),E}function b(){if(!c||d)return;let h=y&&typeof y.requestAnimationFrame=="function"?y.requestAnimationFrame:null;if(!h){k();return}d=h.call(y,()=>{d=0,k()})}function L(){!y||typeof y.addEventListener!="function"||(y.addEventListener("scroll",b,{passive:!0}),y.addEventListener("resize",b))}function I(){!y||typeof y.removeEventListener!="function"||(y.removeEventListener("scroll",b),y.removeEventListener("resize",b))}function Z(){d&&y&&typeof y.cancelAnimationFrame=="function"&&y.cancelAnimationFrame(d),d=0}function W(h){let O=Math.max(0,Math.min(l-1,Math.floor(Number(h))||0)),z=w[O];return z&&typeof z.scrollIntoView=="function"&&z.scrollIntoView({behavior:m()?"auto":"smooth",block:"start"}),k()}let U={name:"chapter-numbers",label:"Chapter numbers",enabled:!0,count:l,get active(){return E},update(){},setSize(){},setNumeralSize(h){n=vt(h,.5,3,n),H.style.fontSize=`calc(11px * ${n})`},setFade(h){p=vt(h,0,1,p),F()},setWeight(h){f=vt(h,100,900,f),F()},setEnabled(h){let O=!!h;O!==c&&(c=O,U.enabled=O,H.style.display=O?"":"none",O?(L(),k()):(I(),Z()))},sync:k,go:W,probe(){return{count:l,active:E,id:E>=0?s[E]:null,weight:f,fade:p,size:n,visible:c&&H.isConnected!==!1}},destroy(){I(),Z(),H.remove()}};return L(),E=D(),F(),U}function wr({engine:e,effects:t=[],host:a=document.body}={}){if(!e)throw new Error("createHud needs the engine");let i=t.map(r=>typeof r=="string"?r:r&&r.name).filter(Boolean),o=i.length>3?`${i.slice(0,3).join(" \xB7 ")} +${i.length-3}`:i.join(" \xB7 "),x=document.createElement("style");x.id="fxhud-css",x.textContent=`
  .fxhud{position:fixed;right:16px;bottom:16px;z-index:8;font:10px/1.4 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;letter-spacing:.12em;text-transform:uppercase;color:var(--type,#112b2b)}
  .fxhud summary{display:inline-flex;align-items:center;gap:8px;min-height:32px;padding:0 12px;background:rgba(217,215,207,.9);background:color-mix(in srgb,var(--fx-surface,#d9d7cf) 88%,transparent);border:1px solid color-mix(in srgb,var(--type,#112b2b) 24%,transparent);border-radius:999px;cursor:pointer;list-style:none;backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px)}
  .fxhud summary::-webkit-details-marker{display:none}
  .fxhud summary:hover,.fxhud summary:focus-visible{border-color:var(--fx-accent,#ffdb9e);outline:none}
  .fxhud[open] summary{border-color:var(--fx-accent,#ffdb9e)}
  .fxhud-dot{width:5px;height:5px;background:var(--fx-accent,#ffdb9e)}
  .fxhud-panel{position:absolute;right:0;bottom:40px;width:216px;padding:12px 14px 13px;background:rgba(217,215,207,.94);background:color-mix(in srgb,var(--fx-surface,#d9d7cf) 92%,transparent);border:1px solid color-mix(in srgb,var(--type,#112b2b) 24%,transparent);backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px)}
  .fxhud-kicker{margin:0 0 6px;color:var(--muted,#4a5c5a);font-size:9px}
  .fxhud-stack{margin:0 0 12px;text-transform:none;letter-spacing:.02em;font-size:11px;line-height:1.45}
  .fxhud-btn{display:block;width:100%;min-height:32px;padding:0 10px;background:transparent;border:1px solid color-mix(in srgb,var(--type,#112b2b) 24%,transparent);color:inherit;font:inherit;letter-spacing:.1em;text-transform:uppercase;text-align:left;cursor:pointer}
  .fxhud-btn:hover,.fxhud-btn:focus-visible{border-color:var(--fx-accent,#ffdb9e);outline:none}
  .fxhud-btn[aria-pressed="true"]{border-color:var(--fx-accent,#ffdb9e)}
  .fxhud-note{margin:10px 0 0;color:var(--muted,#4a5c5a);text-transform:none;letter-spacing:.02em;font-size:10px;line-height:1.45}
  @media (max-width:640px){.fxhud{right:12px;bottom:12px}.fxhud-panel{width:min(216px,calc(100vw - 24px))}}
  @media (prefers-reduced-motion:reduce){.fxhud summary,.fxhud-btn{transition:none}}
  `;let A=document.createElement("details");A.className="fxhud";let g=document.createElement("summary");g.setAttribute("aria-label","Scene controls"),g.innerHTML='<span class="fxhud-dot" aria-hidden="true"></span><span>FX</span>';let T=document.createElement("div");T.className="fxhud-panel",T.setAttribute("role","group"),T.setAttribute("aria-label","Scene");let w=document.createElement("p");w.className="fxhud-kicker",w.textContent="This scene";let l=document.createElement("p");l.className="fxhud-stack",l.textContent=o||"No effects";let u=document.createElement("button");u.type="button",u.className="fxhud-btn",u.setAttribute("data-pause",""),u.setAttribute("aria-pressed","false"),u.textContent="Pause motion";let y=document.createElement("p");y.className="fxhud-note",y.textContent="Reduced motion is on in your system; the scene holds its quiet frame.",y.hidden=!e.reduceMotion,T.append(w,l,u,y),A.append(g,T),a.appendChild(A),document.head.appendChild(x);let m=r=>{let n=!!r;e.setPaused(n),u.setAttribute("aria-pressed",n?"true":"false"),u.textContent=n?"Resume motion":"Pause motion"};u.addEventListener("click",()=>m(!e.paused));let s=r=>{r.key==="Escape"&&A.open&&(A.open=!1,g.focus())},R=r=>{A.open&&!A.contains(r.target)&&(A.open=!1)};return document.addEventListener("keydown",s),document.addEventListener("pointerdown",R,!0),{el:A,setPaused:m,destroy(){document.removeEventListener("keydown",s),document.removeEventListener("pointerdown",R,!0),A.remove(),x.remove()}}}export{ht as DEFAULTS,Pt as Engine,qt as Flowmap,ut as Fluid,Yt as Post,jt as Wanderer,Ut as blurFrag,Vt as brightFrag,zt as cardFrag,Wt as cardVert,Ie as clampToTokens,ur as createAmbience,dr as createCandleGlow,mr as createCandleRelight,wa as createCards,Er as createChapters,Ja as createDustMotes,Qa as createFastScrollExtrude,Ta as createFireflies,Ha as createFishInk,Sa as createFluid,nr as createFoliage,Ba as createFooterScene,Pa as createGLBCard,wr as createHud,vr as createLoader,_a as createMSDFTitle,ir as createNightRain,tr as createPageTransition,Ea as createRelief,Aa as createRockLandscape,Za as createScrollDolly,pr as createSteamPlume,gr as createTitle,Ya as createVideoBulge,Ka as createWaterRipples,sr as createWetGround,It as dustFrag,Gt as dustVert,Bt as fireflyFrag,Ot as fireflyVert,ot as luminance,Lt as postFrag,Xt as prefersStain,De as quadVert,te as readTokens,pt as tokenVec3,_t as wipeFrag};
//# sourceMappingURL=kit.esm.js.map
