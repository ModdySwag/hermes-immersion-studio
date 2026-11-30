import*as re from"three";var pt=class{constructor(t){this.canvas=t,this.renderer=new re.WebGLRenderer({canvas:t,antialias:!1,alpha:!1,powerPreference:"high-performance"}),this.renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,1.75)),this.renderer.outputColorSpace=re.LinearSRGBColorSpace,this.renderer.autoClear=!1,this.renderer.info.autoReset=!1,re.ColorManagement.enabled=!1,this.camera=new re.PerspectiveCamera(30,1,1,40),this.camera.position.z=15,this.world=new re.Scene,this.overlay=new re.Scene,this.quadScene=new re.Scene,this.ortho=new re.OrthographicCamera(-1,1,1,-1,0,1),this.quad=new re.Mesh(new re.PlaneGeometry(2,2),new re.ShaderMaterial({vertexShader:"varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }",fragmentShader:"uniform sampler2D tA; varying vec2 vUv; void main(){ gl_FragColor = texture2D(tA, vUv); }",uniforms:{tA:{value:null}},depthTest:!1,depthWrite:!1})),this.quad.frustumCulled=!1,this.quadScene.add(this.quad);let r={minFilter:re.LinearFilter,magFilter:re.LinearFilter,stencilBuffer:!1};this.rtWorld=new re.WebGLRenderTarget(2,2,{...r,depthBuffer:!0}),this.rtComposite=new re.WebGLRenderTarget(2,2,{...r,depthBuffer:!1}),this.layers=[],this.time=0,this.reduceMotion=window.matchMedia("(prefers-reduced-motion: reduce)").matches,this.post=null,this.transition=null,this.resize=this.resize.bind(this),this.tick=this.tick.bind(this),window.addEventListener("resize",this.resize),this.resize()}add(t){this.layers.push(t);let r=this.canvas.clientWidth||window.innerWidth,o=this.canvas.clientHeight||window.innerHeight;return t.setSize&&t.setSize(r,o,this.camera),t}setPost(t){this.post=t}resize(){let t=this.canvas.clientWidth||window.innerWidth,r=this.canvas.clientHeight||window.innerHeight;this.renderer.setSize(t,r,!1),this.camera.aspect=t/r,this.camera.updateProjectionMatrix();let o=this.renderer.getPixelRatio(),a=Math.max(2,Math.floor(t*o)),d=Math.max(2,Math.floor(r*o));this.rtWorld.setSize(a,d),this.rtComposite.setSize(a,d),this.post&&this.post.setSize(a,d),this.transition&&this.transition.setSize&&this.transition.setSize(a,d),this.layers.forEach(C=>C.setSize&&C.setSize(t,r,this.camera))}start(){this.clock=new re.Clock,this.running=!0,this.onVisibility=()=>{document.hidden?(this.running=!1,cancelAnimationFrame(this.raf)):this.running||(this.running=!0,this.clock.getDelta(),this.raf=requestAnimationFrame(this.tick))},document.addEventListener("visibilitychange",this.onVisibility),this.raf=requestAnimationFrame(this.tick)}tick(){if(!this.running)return;let t=Math.min(this.clock.getDelta(),.1);this.time+=t;for(let a of this.layers)if(a.enabled!==!1&&a.update)try{a.update(t,this.time,this.camera)}catch(d){a.__errored||(a.__errored=!0,console.error("[layer "+(a.name||"?")+"]",d))}if(this.transition&&this.transition.update)try{this.transition.update(t,this.time)}catch(a){this.transition.__errored||(this.transition.__errored=!0,console.error("[transition]",a))}let r=this.renderer;r.info.reset(),r.setRenderTarget(this.rtWorld),r.clear(),r.render(this.world,this.camera),r.setRenderTarget(this.rtComposite),r.clear(),this.quad.material.uniforms.tA.value=this.rtWorld.texture,r.render(this.quadScene,this.ortho),r.render(this.overlay,this.camera);let o=this.rtComposite;if(this.transition&&this.transition.active){let a=this.transition.compose(r,this.rtComposite);a&&(o=a)}this.post&&this.post.enabled?this.post.render(o,null):(this.quad.material.uniforms.tA.value=o.texture,r.setRenderTarget(null),r.clear(),r.render(this.quadScene,this.ortho)),this.stats={calls:r.info.render.calls,triangles:r.info.render.triangles,points:r.info.render.points,lines:r.info.render.lines,frames:r.info.render.frame},this.raf=requestAnimationFrame(this.tick)}};import*as ie from"three";var Ut=`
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
`,Ot=`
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
`,It=`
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
`,_t=`
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 1.0, 1.0);
}
`,Gt=`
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
`;var Re=`
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`,gt=`
varying vec2 vUv;
varying vec2 vScreen;
void main() {
  vUv = uv;
  vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  vScreen = (p.xy / p.w + 1.0) / 2.0;
  gl_Position = p;
}
`,xt=`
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
`,yt=`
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
`,Et=`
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
`,bt=`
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
`,wt=`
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
`,Tt=`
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
`,St=`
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
`,Rt=`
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
`,Mt=`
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
`;var Ht=class{constructor(t,{size:r=256,falloff:o=.38,alpha:a=1,dissipation:d=.953,noiseTexture:C}){this.renderer=t,this.uniform={value:null},this.mouse=new ie.Vector2(.5,.5),this.velocity=new ie.Vector2,this.mouse2=new ie.Vector2(-1,-1),this.velocity2=new ie.Vector2,this.aspect=1,this.target=new ie.Vector2(.5,.5),this.prev=new ie.Vector2(.5,.5);let E={type:ie.UnsignedByteType,depthBuffer:!1,stencilBuffer:!1,minFilter:ie.LinearFilter,magFilter:ie.LinearFilter};this.read=new ie.WebGLRenderTarget(r,r,E),this.write=new ie.WebGLRenderTarget(r,r,E),this.uniform.value=this.read.texture,this.material=new ie.ShaderMaterial({vertexShader:Re,fragmentShader:It,depthTest:!1,depthWrite:!1,uniforms:{tMap:this.uniform,tNoise:{value:C},uTime:{value:0},uFalloff:{value:o*.5},uAlpha:{value:a},uDissipation:{value:d},uDeltaMult:{value:1},uOffset:{value:0},uAspect:{value:1},uMouse:{value:this.mouse},uVelocity:{value:this.velocity},uMouse2:{value:this.mouse2},uVelocity2:{value:this.velocity2}}}),this.scene=new ie.Scene,this.camera=new ie.OrthographicCamera(-1,1,1,-1,0,1);let g=new ie.Mesh(new ie.PlaneGeometry(2,2),this.material);g.frustumCulled=!1,this.scene.add(g)}setFalloff(t){this.material.uniforms.uFalloff.value=t*.5}setDissipation(t){this.material.uniforms.uDissipation.value=t}pointer(t,r){this.target.set(t,r)}update(t){let r=this.material.uniforms;r.uAspect.value=this.aspect,r.uTime.value+=t,r.uDeltaMult.value=Math.min(t*1e3,32)/16,this.prev.copy(this.mouse),this.mouse.lerp(this.target,.4);let o=this.mouse.clone().sub(this.prev);this.velocity.lerp(o,o.length()>1e-4?.1:.04);let a=this.renderer.getRenderTarget();this.renderer.setRenderTarget(this.write),this.renderer.render(this.scene,this.camera),this.renderer.setRenderTarget(a);let d=this.read;this.read=this.write,this.write=d,this.uniform.value=this.read.texture}},Ft=class{constructor(t,{minDelay:r=1,maxDelay:o=3,enabled:a=!0}={}){this.flowmap=t,this.minDelay=r,this.maxDelay=o,this.enabled=a,this.next=0,this.target=new ie.Vector2(.5,.5)}update(t,r){let o=this.flowmap;if(!this.enabled){o.mouse2.set(-1,-1),o.velocity2.set(0,0);return}r>=this.next&&(this.target.set(.28+Math.random()*.44,.3+Math.random()*.4),this.next=r+this.minDelay+Math.random()*(this.maxDelay-this.minDelay)),o.mouse2.lerp(this.target,.03),o.velocity2.set(.6,.6)}};import*as ae from"three";var _e=class{constructor(t,{sim:r=128,dye:o=256}={}){this.renderer=t;let a={minFilter:ae.LinearFilter,magFilter:ae.LinearFilter,depthBuffer:!1,stencilBuffer:!1,type:ae.UnsignedByteType};this.simSize=r,this.dyeSize=o,this.velRT=[new ae.WebGLRenderTarget(r,r,a),new ae.WebGLRenderTarget(r,r,a)],this.dyeRT=[new ae.WebGLRenderTarget(o,o,a),new ae.WebGLRenderTarget(o,o,a)];let d=(s,n)=>{let b=new ae.ShaderMaterial({vertexShader:Re,fragmentShader:s,uniforms:n,depthTest:!1,depthWrite:!1}),l=new ae.Scene,u=new ae.Mesh(new ae.PlaneGeometry(2,2),b);u.frustumCulled=!1,l.add(u);let S=new ae.OrthographicCamera(-1,1,1,-1,0,1);return{m:b,scene:l,camera:S}},C=`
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
      }`;this.advectVel=d(C+`
      void main() {
        vec2 uv = backtrace();
        vec2 v = (texture2D(tPrev, clamp(uv, 0.0, 1.0)).xy * 2.0 - 1.0) * uDecay * insideOf(uv);
        gl_FragColor = vec4(v * 0.5 + 0.5, 0.5, 1.0);
      }`,{tPrev:{value:null},tVel:{value:null},uDt:{value:.016},uDecay:{value:.965}}),this.advectDye=d(C+`
      void main() {
        vec2 uv = backtrace();
        vec3 c = texture2D(tPrev, clamp(uv, 0.0, 1.0)).rgb * uDecay * insideOf(uv);
        gl_FragColor = vec4(c, 1.0);
      }`,{tPrev:{value:null},tVel:{value:null},uDt:{value:.016},uDecay:{value:.992}});let E=`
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
      }`;this.splatVel=d(E+`
      uniform vec2 uDelta;
      void main() {
        vec2 v = (texture2D(tPrev, vUv).xy * 2.0 - 1.0) + uDelta * lobe();
        float m = length(v);
        if (m > 1.0) v /= m;
        gl_FragColor = vec4(v * 0.5 + 0.5, 0.5, 1.0);
      }`,{tPrev:{value:null},uPoint:{value:new ae.Vector2(.5,.5)},uDelta:{value:new ae.Vector2},uRadius:{value:.06},uAspect:{value:1}}),this.splatDye=d(E+`
      uniform vec3 uColor;
      void main() {
        vec4 prev = texture2D(tPrev, vUv);
        gl_FragColor = vec4(prev.rgb + uColor * lobe(), 1.0);
      }`,{tPrev:{value:null},uPoint:{value:new ae.Vector2(.5,.5)},uColor:{value:new ae.Vector3},uRadius:{value:.06},uAspect:{value:1}});let g=t.getClearColor(new ae.Color),y=t.getClearAlpha();t.setClearColor(8421504,1);for(let s of this.velRT)t.setRenderTarget(s),t.clear();t.setRenderTarget(null),t.setClearColor(g,y),this.index=0,this.dyeIndex=0,this.texture=this.dyeRT[0].texture,this.aspect=1}dispose(){for(let t of[...this.velRT,...this.dyeRT])t.dispose();for(let t of[this.advectVel,this.advectDye,this.splatVel,this.splatDye])t.scene.traverse(r=>{r.geometry&&r.geometry.dispose(),r.material&&r.material.dispose()})}get splatPass(){return this.splatDye}setAspect(t){this.aspect=t,this.splatVel.m.uniforms.uAspect.value=t,this.splatDye.m.uniforms.uAspect.value=t}_pass(t,r){let o=this.renderer.getRenderTarget();this.renderer.setRenderTarget(r),this.renderer.render(t.scene,t.camera),this.renderer.setRenderTarget(o)}splat(t,r,o,a,d,C=.06){let E=this.splatVel.m.uniforms;E.uPoint.value.set(t,r),E.uRadius.value=C,E.uDelta.value.set(o,a),E.uAspect.value=this.aspect,E.tPrev.value=this.velRT[this.index].texture,this._pass(this.splatVel,this.velRT[1-this.index]),this.index=1-this.index;let g=this.splatDye.m.uniforms;g.uPoint.value.set(t,r),g.uRadius.value=C,g.uColor.value.set(d[0],d[1],d[2]),g.uAspect.value=this.aspect,g.tPrev.value=this.dyeRT[this.dyeIndex].texture,this._pass(this.splatDye,this.dyeRT[1-this.dyeIndex]),this.dyeIndex=1-this.dyeIndex,this.texture=this.dyeRT[this.dyeIndex].texture}update(t){let r=Math.min(Math.max(t,5e-4),.05),o=this.advectVel.m.uniforms;o.uDt.value=r*4,o.uDecay.value=.965,o.tPrev.value=this.velRT[this.index].texture,o.tVel.value=this.velRT[this.index].texture,this._pass(this.advectVel,this.velRT[1-this.index]),this.index=1-this.index;let a=this.advectDye.m.uniforms;a.uDt.value=r*4,a.uDecay.value=.992,a.tPrev.value=this.dyeRT[this.dyeIndex].texture,a.tVel.value=this.velRT[this.index].texture,this._pass(this.advectDye,this.dyeRT[1-this.dyeIndex]),this.dyeIndex=1-this.dyeIndex,this.texture=this.dyeRT[this.dyeIndex].texture}};import*as me from"three";var ot=class{constructor(t){this.material=t,this.scene=new me.Scene,this.camera=new me.OrthographicCamera(-1,1,1,-1,0,1);let r=new me.Mesh(new me.PlaneGeometry(2,2),t);r.frustumCulled=!1,this.scene.add(r)}render(t,r){t.setRenderTarget(r),t.clear(),t.render(this.scene,this.camera)}},kt=class{constructor(t,{threshold:r=.8,bloom:o=.25,split:a=0}={}){this.renderer=t,this.enabled=!0,this.bloom=o,this.split=a;let d={minFilter:me.LinearFilter,magFilter:me.LinearFilter,depthBuffer:!1,stencilBuffer:!1};this.rtBright=new me.WebGLRenderTarget(2,2,d),this.rtBlurA=new me.WebGLRenderTarget(2,2,d),this.rtBlurB=new me.WebGLRenderTarget(2,2,d),this.bright=new ot(new me.ShaderMaterial({vertexShader:Re,fragmentShader:yt,uniforms:{tMap:{value:null},uThreshold:{value:r},uTexel:{value:new me.Vector2}},depthTest:!1,depthWrite:!1})),this.blur=new ot(new me.ShaderMaterial({vertexShader:Re,fragmentShader:Et,uniforms:{tMap:{value:null},uDir:{value:new me.Vector2}},depthTest:!1,depthWrite:!1})),this.composite=new ot(new me.ShaderMaterial({vertexShader:Re,fragmentShader:bt,uniforms:{tMap:{value:null},tBloom:{value:null},uBloom:{value:o},uSplit:{value:a},uResolution:{value:new me.Vector2(1,1)}},depthTest:!1,depthWrite:!1}))}setSize(t,r){let o=Math.max(2,Math.floor(t/4)),a=Math.max(2,Math.floor(r/4));this.rtBright.setSize(o,a),this.rtBlurA.setSize(o,a),this.rtBlurB.setSize(o,a),this.composite.material.uniforms.uResolution.value.set(t,r),this.blur.material.uniforms.uDir.value.set(1/o,0)}render(t,r){let o=this.bright.material.uniforms;o.tMap.value=t.texture,o.uTexel.value.set(1/t.width,1/t.height),this.bright.render(this.renderer,this.rtBright);let a=this.blur.material.uniforms;a.tMap.value=this.rtBright.texture,a.uDir.value.set(1.4/this.rtBright.width,0),this.blur.render(this.renderer,this.rtBlurA),a.tMap.value=this.rtBlurA.texture,a.uDir.value.set(0,1.4/this.rtBright.height),this.blur.render(this.renderer,this.rtBlurB);let d=this.composite.material.uniforms;d.tMap.value=t.texture,d.tBloom.value=this.rtBlurB.texture,d.uBloom.value=this.bloom,d.uSplit.value=this.split,this.composite.render(this.renderer,r)}};import*as qt from"three";var $e={ink:[.16,.55,.55],accent:[1,.86,.62],cool:[.72,.86,1],surface:[.85,.845,.81]},nt=e=>Math.min(1,Math.max(0,e));function lt(e,t){if(!e)return t.slice();let r=String(e).trim(),o=/^#([0-9a-f]{3})$/i.exec(r);if(o)return o[1].split("").map(a=>parseInt(a+a,16)/255);if(o=/^#([0-9a-f]{6})$/i.exec(r),o)return[0,2,4].map(a=>parseInt(o[1].slice(a,a+2),16)/255);if(o=/^rgba?\(([^)]+)\)$/i.exec(r),o){let a=o[1].split(/[,\s/]+/).filter(Boolean).map(Number);if(a.length>=3&&a.slice(0,3).every(d=>!Number.isNaN(d)))return a.slice(0,3).map(d=>nt(d/255))}return t.slice()}function se(e){let t=e||(typeof document<"u"?document.documentElement:null);if(!t||typeof getComputedStyle!="function")return{...$e,present:!1};let r=getComputedStyle(t),o=d=>(r.getPropertyValue(d)||"").trim();return{ink:lt(o("--fx-ink"),$e.ink),accent:lt(o("--fx-accent"),$e.accent),cool:lt(o("--fx-cool"),$e.cool),surface:lt(o("--fx-surface"),$e.surface),present:o("--fx-ink")!==""}}var Oe=e=>.2126*e[0]+.7152*e[1]+.0722*e[2];function Ne(e,t,r=.45){if(!Array.isArray(e)||e.length<3)return t.slice();let o=Math.abs(e[0]-t[0])+Math.abs(e[1]-t[1])+Math.abs(e[2]-t[2]);if(o<=r||o===0)return[nt(e[0]),nt(e[1]),nt(e[2])];let a=r/o;return[0,1,2].map(d=>nt(t[d]+(e[d]-t[d])*a))}function Ct(e){return Oe(e.surface)>.5}var Xe=e=>new qt.Vector3(e[0],e[1],e[2]);import*as le from"three";var ar=.54504,or=()=>{let e=new le.DataTexture(new Uint8Array([0,0,0,255]),1,1);return e.needsUpdate=!0,e};async function nr(e,t,{pack:r,plaster:o,fit:a="cover",depthScale:d=.5}){let C=new le.TextureLoader,E=`${r}/`,g=await(await fetch(`${E}meta.json`)).json(),y=async P=>{let B=await C.loadAsync(`${E}${P}`);return B.colorSpace=le.NoColorSpace,B.wrapS=B.wrapT=le.ClampToEdgeWrapping,B.needsUpdate=!0,B},[s,n,b]=await Promise.all([y(g.packed01),y(g.packed02),y(g.heightmap||"height.png")]),l={value:g.plate||ar},u=or(),S=se(),p={value:Oe(S.surface)<.5?1:0},w={value:new le.Vector2(3.6,.55)},T=Math.max(S.surface[0],S.surface[1],S.surface[2],1e-4),i={value:new le.Vector3(S.surface[0]/T,S.surface[1]/T,S.surface[2]/T)},f=new le.Mesh(new le.PlaneGeometry(2,2),new le.ShaderMaterial({vertexShader:_t,fragmentShader:Gt,depthTest:!1,depthWrite:!1,uniforms:{tPlaster:{value:o},uTextureStrength:{value:1},uGradientStrength:{value:.17},uPlate:l,uNight:p,uNightCurve:w,uNightTint:i}}));f.frustumCulled=!1,f.renderOrder=-1,e.world.add(f);let R={uTime:{value:0},uResolution:{value:new le.Vector2(1,1)},uOpacity:{value:0},uExtrudeStrength:{value:1},uScroll:{value:0},tFlow:t.uniform,tBake1:{value:s},tBake2:{value:n},tHeight:{value:b},tPlaster:{value:o},tDye:{value:u},uDyeStrength:{value:0},uPlate:l,uNight:p,uNightCurve:w,uNightTint:i,uTextureStrength:{value:1},uGradientStrength:{value:.17},uBrightnessFactor:{value:.6},uBrightnessOffset:{value:.4},uFresnelSharpness:{value:35},uFresnelOpacity:{value:.98},uShadowRange:{value:new le.Vector2(.2,.42)},uShadowOpacity:{value:.25},uFluidAmplitude:{value:.57},uFluidMagnitude:{value:.15},uFluidCoef:{value:new le.Vector3(2,1,1.5)},uHueShift:{value:-.52},uColorRange:{value:2},uDepth:{value:d*(g.depth||2.4)}},F=new le.ShaderMaterial({vertexShader:Ot,fragmentShader:Ut,uniforms:R,side:le.DoubleSide}),A=new le.Mesh(new le.PlaneGeometry(1,1,220,220),F);A.frustumCulled=!1,e.world.add(A);let V=0,N=null;function x(P,B,O){let K=2*Math.tan(e.camera.fov*Math.PI/360)*e.camera.position.z,Q=K*O,k=g.aspect||1,G=Q,m=G/k;a==="contain"?m>K&&(m=K,G=m*k):m<K&&(m=K,G=m*k),A.scale.set(G*1.02,m*1.02,1)}let M={name:"relief",label:"Bas-relief wall",enabled:!0,update(P,B){R.uTime.value=B,N&&(R.tDye.value=N.texture),V<1&&(V=Math.min(1,V+P/1.6),R.uOpacity.value=e.reduceMotion?1:V),R.uResolution.value.set(e.renderer.domElement.width,e.renderer.domElement.height)},setSize(P,B,O){x(P,B,O.aspect),R.uResolution.value.set(Math.floor(P*e.renderer.getPixelRatio()),Math.floor(B*e.renderer.getPixelRatio()))}};return x(window.innerWidth,window.innerHeight,e.camera.aspect),M.uniforms=R,M.setEnabled=P=>{M.enabled=P,A.visible=P},M.setInk=(P,B=.6)=>{N=P||null,R.uDyeStrength.value=N?B:0,N||(R.tDye.value=u)},M.setScrollVelocity=P=>{let B=Math.max(-1,Math.min(1,Number(P)||0));R.uScroll.value=B},M.destroy=()=>{e.world.remove(f),e.world.remove(A),f.geometry.dispose(),f.material.dispose(),A.geometry.dispose(),A.material.dispose(),s.dispose(),n.dispose(),b.dispose(),R.tDye.value===u&&u.dispose()},M}import*as xe from"three";async function ir(e,t,{images:r,noise:o,layout:a=[]}){let d=new xe.TextureLoader,C=await Promise.all(r.map(l=>d.loadAsync(l))),E=new xe.Group;e.overlay.add(E);let g=C.map((l,u)=>{l.colorSpace=xe.NoColorSpace,l.wrapS=l.wrapT=xe.ClampToEdgeWrapping,l.anisotropy=4;let S=l.image&&l.image.width/l.image.height||.75,c=5.6,v=c*S,p={tMap:{value:l},tScene:{value:e.rtWorld.texture},tFlow:t.uniform,tNoise:{value:o},uMouse:{value:new xe.Vector2(.5,.5)},uTime:{value:0},uHover:{value:0},uAspect:{value:1},uNoiseScale:{value:1.6+u*.25},uDesaturate:{value:.92}},w=new xe.Mesh(new xe.PlaneGeometry(v,c,24,24),new xe.ShaderMaterial({vertexShader:gt,fragmentShader:xt,uniforms:p,side:xe.DoubleSide})),T=a[u]||{x:(u-(C.length-1)/2)*(v+.9),y:0,z:0};return w.position.set(T.x,T.y,T.z),E.add(w),{mesh:w,uniforms:p,hover:0,hoverTarget:0,base:w.position.clone(),baseScale:1}}),y=new xe.Raycaster,s=new xe.Vector2,n={x:.5,y:.5},b={name:"cards",label:"Media cards",enabled:!0,pointer(l){n=l},update(l,u){y.setFromCamera(s.set(n.x*2-1,n.y*2-1),e.camera);let S=y.intersectObjects(E.children,!1),c=S[0]?S[0].object:null;for(let v of g){v.hoverTarget=v.mesh===c?1:0,v.hover+=(v.hoverTarget-v.hover)*Math.min(1,l*8);let p=v.uniforms;p.uHover.value=v.hover,p.uTime.value=u,p.uMouse.value.set(n.x,n.y),p.uAspect.value=e.camera.aspect,p.tScene.value=e.rtWorld.texture,v.mesh.position.z=v.base.z+v.hover*.35;let w=1+v.hover*.015;v.mesh.scale.setScalar(w)}},setSize(l,u){let c=0;g.forEach(i=>c+=i.mesh.geometry.parameters.width*(i.baseScale||1)+.9);let v=-c/2+.9/2;g.forEach(i=>{let f=i.mesh.geometry.parameters.width;i.base.x=v+f/2,i.mesh.position.x=i.base.x,v+=f+.9});let w=2*Math.tan(e.camera.fov*Math.PI/360)*e.camera.position.z*e.camera.aspect,T=Math.min(1,w*.92/Math.max(c,.001));E.scale.setScalar(T)},setEnabled(l){b.enabled=l,E.visible=l},setDesaturate(l){g.forEach(u=>u.uniforms.uDesaturate.value=l)},destroy(){e.overlay.remove(E);for(let l of g)l.mesh.geometry.dispose(),l.mesh.material.dispose();C.forEach(l=>l.dispose())}};return b}import*as Te from"three";function sr(e,{count:t=260,spread:r=26,heightRange:o=9,z:a=2.6,color:d=null,cool:C=null}={}){let E=new Float32Array(t*3),g=new Float32Array(t),y=new Float32Array(t);for(let p=0;p<t;p++)E[p*3]=(Math.random()-.5)*r,E[p*3+1]=(Math.random()-.5)*o,E[p*3+2]=a+(Math.random()-.5)*3.5,g[p]=Math.random(),y[p]=.5+Math.random()*1.6;let s=new Te.BufferGeometry;s.setAttribute("position",new Te.BufferAttribute(E,3)),s.setAttribute("aSeed",new Te.BufferAttribute(g,1)),s.setAttribute("aSize",new Te.BufferAttribute(y,1));let n=se(),b=d?Ne(d,n.accent):n.accent.slice(),l=C?Ne(C,n.cool):n.cool.slice(),u=Oe(n.surface)<.5?3.4:1,S={uTime:{value:0},uPixelRatio:{value:e.renderer.getPixelRatio()},uBounds:{value:new Te.Vector2(r,o)},uSizeScale:{value:u},uWarm:{value:new Te.Vector3(b[0],b[1],b[2])},uCool:{value:new Te.Vector3(l[0],l[1],l[2])}},c=new Te.ShaderMaterial({vertexShader:wt,fragmentShader:Tt,uniforms:S,transparent:!0,depthWrite:!1,blending:Te.AdditiveBlending}),v=new Te.Points(s,c);return v.frustumCulled=!1,e.world.add(v),{name:"fireflies",label:"Fireflies",enabled:!0,update(p,w){S.uTime.value=w},setSize(){S.uPixelRatio.value=e.renderer.getPixelRatio()},setEnabled(p){this.enabled=p,v.visible=p},destroy(){e.world.remove(v),s.dispose(),c.dispose()}}}import*as Pe from"three";function lr(e,t,{color:r=null,radius:o=.07,strength:a=1,opacity:d=.85,mode:C=null,idle:E=!0}={}){let g=se();r=r?Ne(r,g.ink):g.ink.slice(),C||(C=Ct(g)?"stain":"glow");let y=new _e(e.renderer,{sim:128,dye:256}),s=Math.max(r[0],r[1],r[2],.001),n=C!=="glow",b=!!e.reduceMotion,l=new Pe.ShaderMaterial({vertexShader:Re,fragmentShader:`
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
      }`,uniforms:{tDye:{value:null},uOpacity:{value:d},uInkPeak:{value:s},uStain:{value:n?1:0}},transparent:!0,depthTest:!1,depthWrite:!1,blending:n?Pe.MultiplyBlending:Pe.AdditiveBlending,premultipliedAlpha:n}),u=new Pe.Mesh(new Pe.PlaneGeometry(2,2),l);u.frustumCulled=!1,u.renderOrder=10,e.overlay.add(u);let S=i=>[r[0]*i,r[1]*i,r[2]*i];y.splat(.5,.5,0,0,S(1),o*1.6),l.uniforms.tDye.value=y.texture;let c=new Pe.Vector2(.5,.5),v=0,p=.5,w=.5;return{name:"fluid-ink",label:"Fluid ink",enabled:!0,object:u,fluid:y,mode:C,get texture(){return y.texture},update(i,f){if(!b){let R=t.mouse,F=R.x-c.x,A=R.y-c.y;if(c.copy(R),Math.abs(F)+Math.abs(A)>8e-4&&y.splat(R.x,R.y,F*26*a,A*26*a,r,o),E){v+=i;let V=.5+.3*Math.sin(v*.31)*Math.cos(v*.11),N=.5+.26*Math.sin(v*.23+1.7),x=(V-p)*8*a,M=(N-w)*8*a;y.splat(V,N,x,M,S(.1),o*1.8),p=V,w=N}y.update(i)}l.uniforms.tDye.value=y.texture,l.uniforms.uOpacity.value=d},setSize(i,f){y.setAspect(i/f),t.aspect=i/f},setEnabled(i){this.enabled=i,u.visible=i},destroy(){e.overlay.remove(u),u.geometry.dispose(),l.dispose(),y.dispose()},setColor(i){r=Ne(i,se().ink),l.uniforms.uInkPeak.value=Math.max(r[0],r[1],r[2],.001)},setRadius(i){o=i},setOpacity(i){d=i,l.uniforms.uOpacity.value=i},setStrength(i){a=i}}}import*as fe from"three";var it=8;function ur(){let e=document.createElement("canvas");e.width=256,e.height=128;let t=e.getContext("2d");t.beginPath(),t.moveTo(246,64),t.bezierCurveTo(224,30,150,22,92,52),t.bezierCurveTo(72,62,72,66,92,76),t.bezierCurveTo(150,106,224,98,246,64),t.closePath(),t.fillStyle="rgba(255,255,255,0.98)",t.fill(),t.beginPath(),t.moveTo(98,64),t.lineTo(14,18),t.quadraticCurveTo(44,64,14,110),t.closePath(),t.fillStyle="rgba(255,255,255,0.60)",t.fill(),t.beginPath(),t.moveTo(154,78),t.quadraticCurveTo(124,100,172,90),t.closePath(),t.fillStyle="rgba(255,255,255,0.48)",t.fill(),t.globalCompositeOperation="destination-out",t.beginPath(),t.arc(220,56,6,0,Math.PI*2),t.fill(),t.globalCompositeOperation="source-over";let r=new fe.CanvasTexture(e);return r.colorSpace=fe.NoColorSpace,r.minFilter=fe.LinearFilter,r.magFilter=fe.LinearFilter,r}var cr=`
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
uniform vec4 uFish[${it}];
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
  for (int i = 0; i < ${it}; i++) {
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
}`;function dr(e,t,{painting:r=null,noise:o=null,ink:a=null,fish:d=4,strength:C=1,radius:E=.05,opacity:g=.9,speed:y=1}={}){if(!r)throw new Error("fish-ink needs a painting texture");r.colorSpace=fe.NoColorSpace,r.wrapS=r.wrapT=fe.ClampToEdgeWrapping,r.anisotropy=4;let s=se();a=a?Ne(a,s.ink):s.ink.slice();let n=new _e(e.renderer,{sim:128,dye:256}),b=!!e.reduceMotion,l=new fe.ShaderMaterial({vertexShader:Re,fragmentShader:cr,uniforms:{tPainting:{value:r},tFish:{value:ur()},tDye:{value:null},tNoise:{value:o},uTime:{value:0},uOpacity:{value:g},uAspect:{value:1},uPaintingAspect:{value:r.image&&r.image.width/r.image.height||1.5},uShock:{value:0},uShockPoint:{value:new fe.Vector2(.5,.5)},uInk:{value:new fe.Vector3(a[0],a[1],a[2])},uFish:{value:Array.from({length:it},()=>new fe.Vector4(0,0,0,0))},uFishCount:{value:Math.min(d,it)},uFishInk:{value:.85}},transparent:!1,depthTest:!1,depthWrite:!1}),u=new fe.Mesh(new fe.PlaneGeometry(2,2),l);u.frustumCulled=!1,u.renderOrder=9,e.overlay.add(u);let S=(x,M,P)=>n.splat(x,M,0,0,[a[0]*.5,a[1]*.5,a[2]*.5],P);S(.32,.42,E*1.4),S(.58,.55,E*1.2),S(.72,.35,E*1.1),l.uniforms.tDye.value=n.texture;let c=(x,M)=>x+Math.random()*(M-x),v=Array.from({length:Math.min(d,it)},(x,M)=>({x:.3+M/Math.max(1,d)*.4,y:.35+M*37%11/22,angle:c(0,Math.PI*2),vx:0,vy:0,tx:c(.2,.8),ty:c(.25,.75),phase:c(0,Math.PI*2),wait:c(.2,1.2)})),p=new fe.Vector2(.5,.5),w=0,T=new fe.Vector2(.5,.5),i=-1,f=[0,1,2,3].map(x=>{let M=P=>Math.min(1,Math.max(0,P+x*.18-.2));return[M(a[0]),M(a[1]),M(a[2])]}),R=0,F=0,A=0,V=x=>{if(b)return;let M=e.renderer.domElement.getBoundingClientRect();T.set((x.clientX-M.left)/M.width,1-(x.clientY-M.top)/M.height),w=0,i=0,R=(R+1)%f.length;let P=f[R];l.uniforms.uInk.value.set(P[0],P[1],P[2]),n.splat(T.x,T.y,0,0,[P[0]*1.4,P[1]*1.4,P[2]*1.4],E*2.2)};e.renderer.domElement.addEventListener("pointerdown",V);let N={name:"fish-ink",label:"Fish ink",enabled:!0,object:u,setEnabled(x){this.enabled=!!x,u.visible=!!x},setStrength(x){C=x},setRadius(x){E=x},setOpacity(x){g=x,l.uniforms.uOpacity.value=x},setSpeed(x){y=x},fluid:n,painting:r,get texture(){return n.texture},update(x,M){F+=x;let P=l.uniforms;if(P.uTime.value=M,P.uAspect.value=e.camera.aspect,p.set(t.mouse.x,t.mouse.y),!b){for(let Q=0;Q<v.length;Q++){let k=v[Q];k.wait-=x;let G=k.tx-k.x,m=k.ty-k.y,W=Math.hypot(G,m);(W<.06||k.wait<=0)&&(k.tx=c(.15,.85),k.ty=c(.2,.8),k.wait=c(.8,2.4));let D=k.x-p.x,J=k.y-p.y,ce=Math.hypot(D,J),Me=W>1e-4?G/W*6:0,ke=W>1e-4?m/W*6:0;ce<.16&&(Me+=D/Math.max(ce,1e-4)*40*(1-ce/.16),ke+=J/Math.max(ce,1e-4)*40*(1-ce/.16));for(let H=0;H<v.length;H++){if(Q===H)continue;let L=k.x-v[H].x,q=k.y-v[H].y,_=Math.hypot(L,q);_<.12&&_>1e-4&&(Me+=L/_*8*(1-_/.12),ke+=q/_*8*(1-_/.12))}k.vx+=Me*x*.9*y,k.vy+=ke*x*.9*y;let De=.16*y,ee=Math.hypot(k.vx,k.vy);if(ee>De&&(k.vx=k.vx/ee*De,k.vy=k.vy/ee*De),k.x+=k.vx*x,k.y+=k.vy*x,(k.x<.06||k.x>.94)&&(k.vx*=-1,k.x=Math.min(.94,Math.max(.06,k.x))),(k.y<.08||k.y>.92)&&(k.vy*=-1,k.y=Math.min(.92,Math.max(.08,k.y))),k.angle=Math.atan2(k.vy,k.vx),k.phase+=x*(6+ee*40),P.uFish.value[Q].set(k.x,k.y,k.angle,k.phase),A+=x*(3*C),A>=1){A-=1;let H=.22*C;n.splat(k.x,k.y,k.vx*.06,k.vy*.06,[a[0]*H,a[1]*H,a[2]*H],E)}}let B=p.x-N._lastX,O=p.y-N._lastY;Math.hypot(B,O)>.002&&n.splat(p.x,p.y,B*.35,O*.35,[a[0]*.16,a[1]*.16,a[2]*.16],E*1.3),N._lastX=p.x,N._lastY=p.y,i>=0&&(i+=x,w=Math.min(1,i/1.2),P.uShock.value=w,P.uShockPoint.value.copy(T),i>1.2&&(w=0,i=-1,P.uShock.value=0))}n.update(x),P.tDye.value=n.texture},_lastX:.5,_lastY:.5,dispose(){e.renderer.domElement.removeEventListener("pointerdown",V),e.overlay.remove(u),u.geometry.dispose(),l.dispose(),l.uniforms.tFish.value?.dispose?.(),n.dispose()},destroy(){this.dispose()}};return N}import*as pe from"three";var At={day:new pe.Color(14209734),night:new pe.Color(2897216)};function fr(){let e=document.createElement("canvas");e.width=e.height=256;let t=e.getContext("2d");t.fillStyle="#8f8b83",t.fillRect(0,0,256,256);let r=t.createRadialGradient(92,78,8,128,128,176);r.addColorStop(0,"#fffdf6"),r.addColorStop(.28,"#d9d4c8"),r.addColorStop(.62,"#8d877c"),r.addColorStop(.86,"#4a463f"),r.addColorStop(1,"#171512"),t.fillStyle=r,t.beginPath(),t.arc(128,128,126,0,Math.PI*2),t.fill();let o=t.createLinearGradient(0,150,0,256);o.addColorStop(0,"rgba(140,160,170,0)"),o.addColorStop(1,"rgba(140,160,170,0.28)"),t.fillStyle=o,t.beginPath(),t.arc(128,128,126,0,Math.PI*2),t.fill();let a=new pe.CanvasTexture(e);return a.colorSpace=pe.NoColorSpace,a.minFilter=pe.LinearFilter,a.magFilter=pe.LinearFilter,a}function mr(e,t=3){let r=new pe.IcosahedronGeometry(1,t),o=r.attributes.position,a=new pe.Vector3;for(let d=0;d<o.count;d++){a.fromBufferAttribute(o,d);let C=Math.sin(a.x*3.1+e*1.7)*.55+Math.sin(a.y*4.3+e*2.3)*.3+Math.sin(a.z*5.7+e*.9)*.15,E=Math.abs(Math.sin(a.x*9.3+e*2.1)*Math.sin(a.z*8.1-e)),g=1+C*.22+E*.1+.04*Math.sin(a.y*13+e);a.multiplyScalar(g),a.y<0&&(a.y*=.62),o.setXYZ(d,a.x,a.y,a.z)}return r.computeVertexNormals(),r}function hr(e,{rocks:t=7,spread:r=1,explode:o=0,night:a=0,speed:d=1}={}){let C=Math.max(1,Math.min(12,Math.round(t))),E=fr(),g=new pe.Group;e.world.add(g);let y=[],s=(w,T,i)=>w+(Math.sin(i*127.1)*43758.5453%1+1)%1*(T-w);for(let w=0;w<C;w++){let T=w*3.17+1.3,i=mr(T,2),f=new pe.MeshMatcapMaterial({matcap:E,color:At.day.clone(),flatShading:!0}),R=new pe.Mesh(i,f),F=(w/Math.max(1,C-1)-.5)*8.4*r+s(-.5,.5,T)*.8,A=-1.9+s(0,.9,T+1)-w%3*.18,V=2.4+s(0,1.6,T+2),N=.55+s(0,.8,T+3);R.position.set(F,A,V),R.scale.set(N*s(.9,1.35,T+12),N*s(.55,.78,T+13),N*s(.82,1.15,T+14)),R.rotation.set(s(0,3,T+4),s(0,3,T+5),s(0,3,T+6));let x=new pe.Vector3(F,A+.6,V).normalize();y.push({mesh:R,mat:f,base:R.position.clone(),baseRot:R.rotation.clone(),baseScale:R.scale.clone(),dir:x,spin:new pe.Vector3(s(-1,1,T+7),s(-1,1,T+8),s(-1,1,T+9)),phase:s(0,Math.PI*2,T+10),rate:.4+s(0,.5,T+11)}),g.add(R)}let n=!!e.reduceMotion,b=d,l=Math.min(1,Math.max(0,o)),u=l,S=Math.min(1,Math.max(0,a)),c=S,v=()=>{n||(u=u>.5?0:1)};return e.renderer.domElement.addEventListener("pointerdown",v),{name:"rock-landscape",label:"Rock landscape",enabled:!0,group:g,setEnabled(w){this.enabled=!!w,g.visible=!!w},rocks:y,setSpeed(w){b=Math.max(0,w)},setExplode(w){u=Math.min(1,Math.max(0,w)),n&&(l=u)},setNight(w){c=Math.min(1,Math.max(0,w)),n&&(S=c)},update(w,T){let i=n?1:Math.min(1,w*1.8);l+=(u-l)*i,S+=(c-S)*i;for(let f of y){let R=l,F=n?0:Math.sin(T*f.rate*b+f.phase)*.09,A=n?0:Math.sin(T*f.rate*.6+f.phase*1.7)*.05;f.mesh.position.copy(f.base),f.mesh.position.x+=f.dir.x*R*6.2*r+A,f.mesh.position.y+=f.dir.y*R*6.2*r+F,f.mesh.position.z+=f.dir.z*R*6.2*r,f.mesh.rotation.set(f.baseRot.x+f.spin.x*R*2.6+(n?0:T*.05*d),f.baseRot.y+f.spin.y*R*2.6+(n?0:T*.07*d),f.baseRot.z+f.spin.z*R*2.6),f.mesh.scale.copy(f.baseScale).multiplyScalar((1-.18*R)*(1+(n?0:F*.12))),f.mat.color.copy(At.day).lerp(At.night,S)}},dispose(){e.renderer.domElement.removeEventListener("pointerdown",v)},destroy(){this.dispose(),e.world.remove(g);for(let w of y)w.mesh.geometry.dispose(),w.mat.dispose();E.dispose()}}}import*as X from"three";import{GLTFLoader as vr}from"three/addons/loaders/GLTFLoader.js";var pr=`
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`,gr=`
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
}`;async function xr(e,t,{model:r="assets/models/gem.glb",noise:o=null,size:a=3.4,spin:d=1,tilt:C=1,opacity:E=1}={}){let g=se(),n=(await new vr().loadAsync(r)).scene,b=new X.Box3().setFromObject(n),l=b.getCenter(new X.Vector3),u=b.getSize(new X.Vector3),S=Math.max(u.x,u.y,u.z)||1;n.position.sub(l);let c=new X.Group;c.add(n),c.scale.setScalar(1.15/S);let v=new X.WebGLRenderTarget(512,512,{minFilter:X.LinearFilter,magFilter:X.LinearFilter,depthBuffer:!0,alpha:!0});v.texture.colorSpace=X.NoColorSpace;let p=new X.Scene;p.add(c),p.add(new X.AmbientLight(16777215,2.2));let w=new X.DirectionalLight(16774112,3.2);w.position.set(2.4,3.2,3.6),p.add(w);let T=new X.DirectionalLight(10475775,1.4);T.position.set(-3,.6,-2.4),p.add(T);let i=new X.PerspectiveCamera(32,1,.1,20);i.position.set(0,0,2.7);let f=new X.Mesh(new X.PlaneGeometry(a,a),new X.ShaderMaterial({vertexShader:pr,fragmentShader:gr,uniforms:{tModel:{value:v.texture},tNoise:{value:null},uOpacity:{value:E},uTime:{value:0},uPointer:{value:new X.Vector2(.5,.5)},uInk:{value:new X.Vector3(g.ink[0],g.ink[1],g.ink[2])}},transparent:!0,depthTest:!1,depthWrite:!1}));f.frustumCulled=!1,f.renderOrder=8,e.overlay.add(f);let R=!!e.reduceMotion,F=0,A=d,V=C,N=a;return f.material.uniforms.tNoise.value=o,{name:"glb-card",label:"GLB card",enabled:!0,object:f,setEnabled(M){this.enabled=!!M,f.visible=!!M},model:n,holder:c,scene:p,camera:i,target:v,setNoise(M){f.material.uniforms.tNoise.value=M},setSpin(M){A=M},setTilt(M){V=M},setOpacity(M){f.material.uniforms.uOpacity.value=M},setCardSize(M){f.scale.setScalar(Math.max(.05,M/N))},update(M,P){let B=f.material.uniforms;if(B.uTime.value=P,!R){F+=M*.5*A,c.rotation.set(.18+Math.sin(P*.5)*.06,F,0);let G=t.mouse;c.rotation.x+=(G.y-.5)*.35*V,c.rotation.y+=(G.x-.5)*.45*V,f.rotation.z=(G.x-.5)*.02*V}let O=e.renderer,K=O.getRenderTarget(),Q=O.getClearColor(new X.Color),k=O.getClearAlpha();O.setRenderTarget(v),O.setClearColor(0,0),O.clear(),O.render(p,i),O.setClearColor(Q,k),O.setRenderTarget(K)},destroy(){e.overlay.remove(f),f.geometry.dispose(),f.material.dispose(),v.dispose(),n.traverse(M=>{M.geometry&&M.geometry.dispose();let P=Array.isArray(M.material)?M.material:M.material?[M.material]:[];for(let B of P){for(let O of["map","normalMap","emissiveMap","roughnessMap","metalnessMap","aoMap"])B[O]&&B[O].dispose();B.dispose()}})}}}import*as U from"three";import{GLTFLoader as yr}from"three/addons/loaders/GLTFLoader.js";var Er=`
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`,br=`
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
}`,wr={"@plinth":{token:"ink",weight:.42,neutral:3093555,delay:0},"@arch":{token:"accent",weight:.3,neutral:13617078,delay:.12},"@stone-a":{token:"cool",weight:.26,neutral:10198423,delay:.28},"@stone-b":{token:"cool",weight:.26,neutral:10198423,delay:.36},"@stone-c":{token:"cool",weight:.3,neutral:10198423,delay:.44}},Tr={token:"cool",weight:.18,neutral:10198423,delay:.2},jt=e=>1-(1-e)*(1-e)*(1-e),Ue=e=>Math.min(1,Math.max(0,e)),Dt=e=>{let t=String(e||"").trim().toLowerCase();return t?t.startsWith("@")?t:"@"+t:""};function Sr(){let e=document.createElement("canvas");e.width=e.height=256;let t=e.getContext("2d"),r=t.createRadialGradient(128,128,10,128,128,124);r.addColorStop(0,"rgba(12,16,15,0.55)"),r.addColorStop(.55,"rgba(12,16,15,0.26)"),r.addColorStop(1,"rgba(12,16,15,0)"),t.fillStyle=r,t.fillRect(0,0,256,256);let o=new U.CanvasTexture(e);return o.colorSpace=U.NoColorSpace,o}async function Rr(e,t,{model:r="assets/models/footer.glb",reach:o=.22,fade:a=1,tint:d=1,tags:C=null}={}){let E=se(),g=!!e.reduceMotion,s=(await new yr().loadAsync(r)).scene,n=new U.Box3().setFromObject(s),b=n.getSize(new U.Vector3),l=n.getCenter(new U.Vector3),u=2.4/Math.max(1e-4,b.y);s.scale.setScalar(u),s.position.set(-l.x*u,-n.min.y*u,-l.z*u);let S=new Map,c=0;s.traverse(H=>{if(!H.isMesh)return;let L=Dt(H.name)||`@mesh-${++c}`;S.has(L)||(H.material=Array.isArray(H.material)?H.material.map(q=>q.clone()):H.material.clone(),S.set(L,H))});let v=new U.Scene,p=new U.PerspectiveCamera(30,1,.1,40);p.position.set(0,1.5,9.2);let w=new U.Vector3(0,1.2,0);p.lookAt(w),v.add(new U.AmbientLight(16777215,1.9));let T=new U.DirectionalLight(16773597,3);T.position.set(2.8,4.4,4.2),v.add(T);let i=new U.DirectionalLight(new U.Color(E.cool[0],E.cool[1],E.cool[2]).getHex(),1.9);i.position.set(-3.6,1.8,-2.4),v.add(i);let f=new U.DirectionalLight(new U.Color(E.ink[0],E.ink[1],E.ink[2]).getHex(),.55);f.position.set(0,-1.2,3.5),v.add(f);let R=new U.Group;R.add(s),v.add(R);let F=Sr();s.updateMatrixWorld(!0),v.updateMatrixWorld(!0);function A(H){let L=S.get(H);if(!L)return null;let q=new U.Box3().setFromObject(L),_=q.getSize(new U.Vector3),ne=q.getCenter(new U.Vector3),z=H==="@plinth",j=new U.Mesh(new U.PlaneGeometry(Math.max(.24,_.x*(z?1.45:2.15)),Math.max(.2,_.z*(z?1.45:2.15))),new U.MeshBasicMaterial({map:F,transparent:!0,depthWrite:!1,opacity:z?.62:.5}));return j.rotation.x=-Math.PI/2,j.position.set(ne.x,q.min.y+.002,ne.z),v.add(j),j}let V=Ue(d),N=new Map,x=H=>H==="ink"?E.ink:H==="accent"?E.accent:E.cool;function M(H){return Object.assign({},Tr,wr[H]||{})}for(let[H,L]of S){let q=M(H),_=C&&C[H]||{};N.set(H,{style:q,color:_.color!=null?new U.Color(_.color):null,scale:_.scale!=null?Number(_.scale):1,visible:_.visible!==!1,delay:_.delay!=null?Number(_.delay):q.delay,contact:A(H)})}function P(H){let L=N.get(H),q=S.get(H);if(!L||!q)return;let _=Array.isArray(q.material)?q.material:[q.material];if(L.color){for(let j of _)j.color&&j.color.copy(L.color);return}let ne=new U.Color(L.style.neutral),z=new U.Color(...x(L.style.token));ne.lerp(z,L.style.weight*V);for(let j of _)j.color&&j.color.copy(ne)}for(let H of S.keys())P(H);let B=new U.WebGLRenderTarget(2,2,{minFilter:U.LinearFilter,magFilter:U.LinearFilter,depthBuffer:!0,stencilBuffer:!1,alpha:!0,samples:4});B.texture.colorSpace=U.NoColorSpace;let O=new U.Mesh(new U.PlaneGeometry(2,2),new U.ShaderMaterial({vertexShader:Er,fragmentShader:br,uniforms:{tScene:{value:B.texture},uFade:{value:0},uInk:{value:new U.Vector3(E.ink[0],E.ink[1],E.ink[2])}},transparent:!0,depthTest:!1,depthWrite:!1}));O.frustumCulled=!1,O.renderOrder=9,O.visible=!1,e.overlay.add(O);let K=Ue(o),Q=Ue(a),k=0,G=!1,m=!0,W=0,D=0,J=!1,ce={renders:0,updates:0,visible:!1,reveal:0,fade:0,meshes:S.size};function Me(){if(typeof document>"u")return 1;let H=document.scrollingElement||document.documentElement,L=Math.max(0,(H.scrollHeight||0)-innerHeight);if(L<=8)return 1;let q=H.scrollTop||window.scrollY||window.pageYOffset||0,_=Ue(q/L),ne=1-Math.max(.02,K);return U.MathUtils.smoothstep(_,ne,1)}function ke(){let H=e.renderer,L=H.getRenderTarget(),q=H.getClearColor(new U.Color),_=H.getClearAlpha();H.setRenderTarget(B),H.setClearColor(0,0),H.clear(),H.render(v,p),H.setClearColor(q,_),H.setRenderTarget(L),W+=1,ce.renders=W,m=!1}function De(H,L){let q=Math.min(e.renderer.getPixelRatio(),1.25),_=Math.max(2,Math.floor(H*q)),ne=Math.max(2,Math.floor(L*q));p.aspect=H/Math.max(1,L),p.updateProjectionMatrix(),(B.width!==_||B.height!==ne)&&(B.setSize(_,ne),m=!0)}let ee={name:"footer-scene",label:"Footer scene",enabled:!0,object:O,scene:v,camera:p,target:B,meshes:S,tags:N,stats:ce,setEnabled(H){this.enabled=!!H,O.visible=this.enabled&&G},setReach(H){K=Ue(H),m=!0},setFade(H){Q=Ue(H)},setTint(H){V=Ue(H);for(let L of S.keys())P(L);m=!0},setTag(H,L={}){let q=Dt(H),_=N.get(q);return _?(L.color!=null&&(_.color=new U.Color(L.color)),L.scale!=null&&(_.scale=Number(L.scale)),L.visible!=null&&(_.visible=!!L.visible),L.delay!=null&&(_.delay=Number(L.delay)),P(q),m=!0,!0):!1},getTag(H){let L=N.get(Dt(H));return L?{visible:L.visible,scale:L.scale,delay:L.delay,color:L.color?"#"+L.color.getHexString():null}:null},setSize(H,L){De(H,L)},update(H,L){if(!this.enabled)return;D+=1,ce.updates=D,k=Me();let q=k*Q;if(G=q>.002,ce.visible=G,ce.reveal=+k.toFixed(4),ce.fade=+q.toFixed(4),O.visible=G,!!G)if(O.material.uniforms.uFade.value=q,g){if(m){for(let[_,ne]of N){let z=S.get(_);z&&(z.scale.setScalar(ne.scale),z.visible=ne.visible,ne.contact&&(ne.contact.visible=ne.visible))}ke()}}else{let _=(t.mouse.x-.5)*2,ne=(t.mouse.y-.5)*2;p.position.set(_*.26*k,1.5+ne*.12+.08*k,7.6+1.7*k),p.lookAt(w.x+_*.12,w.y+ne*.04,0);let z=jt(Ue(k));for(let[j,de]of N){let te=S.get(j);if(!te)continue;let Ae=Ue((z-de.delay)/Math.max(1e-4,1-de.delay));te.scale.setScalar(de.scale*(.62+.38*jt(Ae))),te.visible=de.visible,de.contact&&(de.contact.visible=de.visible)}ke()}},destroy(){if(!J){J=!0,e.overlay.remove(O),O.geometry.dispose(),O.material.dispose(),B.dispose(),F.dispose();for(let H of N.values())H.contact&&(v.remove(H.contact),H.contact.geometry.dispose(),H.contact.material.dispose());s.traverse(H=>{H.geometry&&H.geometry.dispose();let L=Array.isArray(H.material)?H.material:H.material?[H.material]:[];for(let q of L){for(let _ of["map","normalMap","emissiveMap","roughnessMap","metalnessMap","aoMap"])q[_]&&q[_].dispose();q.dispose()}})}}};De(typeof innerWidth=="number"?innerWidth:1440,typeof innerHeight=="number"?innerHeight:900);for(let[H,L]of N){let q=S.get(H);q&&q.scale.setScalar(L.scale)}return ee}import*as ue from"three";var Mr=`
attribute vec2 aEm;
varying vec2 vUv;
varying vec2 vEm;
void main() {
  vUv = uv;
  vEm = aEm;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`,Hr=`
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
}`;async function Fr(e,t,{font:r="assets/fonts/dmserif-msdf.json",atlas:o="assets/fonts/dmserif-msdf.png",text:a="Surfaces that answer.",thickness:d=1,noise:C=10,duration:E=6,progress:g=null}={}){let y=se(),[s,n]=await Promise.all([fetch(r).then(m=>m.json()),new ue.TextureLoader().loadAsync(o)]);n.colorSpace=ue.NoColorSpace,n.minFilter=ue.LinearMipmapLinearFilter,n.magFilter=ue.LinearFilter;let b=s.atlas.width,l=s.atlas.height,u=String(s.atlas.yOrigin||"top").toLowerCase()!=="bottom",S=new Map(s.glyphs.map(m=>[m.unicode,m])),c=[],v=0,p=1/0,w=-1/0;for(let m of a){let W=S.get(m.codePointAt(0));if(!W){v+=.32;continue}let D=W.planeBounds;D&&(c.push({x0:v+D.left,y0:D.bottom,x1:v+D.right,y1:D.top,ab:W.atlasBounds}),p=Math.min(p,D.bottom),w=Math.max(w,D.top)),v+=W.advance}if(!c.length)throw new Error('msdf-title: atlas has no glyphs for "'+a+'"');let T=v,i=T/2,f=(p+w)/2,R=[],F=[],A=[],V=(m,W,D,J)=>{R.push(m-i,W-f,0),F.push(D,J),A.push(m-i,W-f)};for(let m of c){let W=m.ab.left/b,D=m.ab.right/b,J=u?1-m.ab.top/l:m.ab.top/l,ce=u?1-m.ab.bottom/l:m.ab.bottom/l;V(m.x0,m.y0,W,ce),V(m.x1,m.y0,D,ce),V(m.x1,m.y1,D,J),V(m.x0,m.y0,W,ce),V(m.x1,m.y1,D,J),V(m.x0,m.y1,W,J)}let N=new ue.BufferGeometry;N.setAttribute("position",new ue.Float32BufferAttribute(R,3)),N.setAttribute("uv",new ue.Float32BufferAttribute(F,2)),N.setAttribute("aEm",new ue.Float32BufferAttribute(A,2));let x=new ue.ShaderMaterial({vertexShader:Mr,fragmentShader:Hr,uniforms:{tAtlas:{value:n},uProgress:{value:g??0},uThickness:{value:d},uNoise:{value:C},uPxRange:{value:8},uDuration:{value:Math.max(.01,E)},uRadius:{value:new ue.Vector2(Math.max(.2,T/2),Math.max(.2,(w-p)/2))},uInk:{value:new ue.Vector3(y.ink[0],y.ink[1],y.ink[2])},uCool:{value:new ue.Vector3(y.cool[0],y.cool[1],y.cool[2])}},transparent:!0,depthTest:!1,depthWrite:!1,side:ue.DoubleSide}),M=new ue.Mesh(N,x);M.frustumCulled=!1,M.renderOrder=10,e.overlay.add(M);let P=!!e.reduceMotion,B=g,O=Math.max(.01,E),K=d,Q={glyphs:c.length,progress:g??0};function k(m,W){let D=2*Math.tan(30*Math.PI/360)*15,J=D*(m/Math.max(1,W)),ce=Math.min(1,J*.84/Math.max(.001,T));M.scale.setScalar(ce),M.position.set(0,-D*.16,0);let Me=ce/D*W;x.uniforms.uPxRange.value=Math.max(1,Me*(s.atlas.distanceRange/s.atlas.size))}let G={name:"msdf-title",label:"MSDF title",enabled:!0,object:M,material:x,stats:Q,setEnabled(m){this.enabled=!!m,M.visible=!!m},setThickness(m){K=Math.max(0,m),x.uniforms.uThickness.value=K},setNoise(m){x.uniforms.uNoise.value=Math.max(0,m)},setDuration(m){O=Math.max(.01,m)},setProgress(m){B=m==null?null:Math.max(0,Math.min(1,m)),B!=null&&(x.uniforms.uProgress.value=B)},setSize(m,W){k(m,W)},update(m,W){if(!this.enabled)return;let D=B??(P?1:Math.min(1,W/O));Q.progress=+D.toFixed(3),x.uniforms.uProgress.value=D},destroy(){e.overlay.remove(M),N.dispose(),x.dispose(),n.dispose()}};return k(typeof innerWidth=="number"?innerWidth:1440,typeof innerHeight=="number"?innerHeight:900),g!=null&&(x.uniforms.uProgress.value=g),G}import*as ye from"three";var kr=`
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`,Cr=`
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
}`;async function Ar(e,t,{src:r="assets/video/loop.mp4",poster:o="assets/video/loop-poster.jpg",amount:a=4,progress:d=null,still:C=!1,duration:E=3}={}){let g=se(),y=!!e.reduceMotion,s=await new ye.TextureLoader().loadAsync(o);s.colorSpace=ye.NoColorSpace;let n=document.createElement("video");n.muted=!0,n.loop=!0,n.playsInline=!0,n.preload="auto",n.src=r;let b=new ye.VideoTexture(n);b.colorSpace=ye.NoColorSpace,b.minFilter=ye.LinearFilter,b.magFilter=ye.LinearFilter;let l=!1;!C&&!y?(n.addEventListener("canplay",()=>{n.play().then(()=>{l=!0}).catch(()=>{l=!1})},{once:!0}),n.load()):C||n.load();let u=new ye.ShaderMaterial({vertexShader:kr,fragmentShader:Cr,uniforms:{tVideo:{value:C||y?s:b},uProgress:{value:d??(y?1:0)},uAmount:{value:y?0:a},uMouse:{value:new ye.Vector2(.5,.5)},uAspect:{value:1.6}},transparent:!1,depthTest:!1,depthWrite:!1}),S=new ye.PlaneGeometry(1,1),c=new ye.Mesh(S,u);c.frustumCulled=!1,c.renderOrder=9,e.overlay.add(c);let v=d,p=a,w=Math.max(.2,E),T=!1,i={ready:!1,playing:!1,progress:0,videoTime:0,still:!!C};i.playing=l;let f=2*Math.tan(30*Math.PI/360)*15;function R(A,V){let N=u.uniforms.uProgress.value,M=f*(A/Math.max(1,V))*(.56+.44*N),P=f*(.34+.66*N);c.scale.set(M,P,1),c.position.set(0,0,0),u.uniforms.uAspect.value=A/Math.max(1,V)}let F={name:"video-bulge",label:"Video bulge",enabled:!0,object:c,material:u,video:n,stats:i,setEnabled(A){this.enabled=!!A,c.visible=!!A,A?l&&n.play().catch(()=>{}):n.pause()},setAmount(A){p=Math.max(0,A),u.uniforms.uAmount.value=y?0:p},setProgress(A){v=A==null?null:Math.max(0,Math.min(1,A)),v!=null&&(u.uniforms.uProgress.value=v)},setDuration(A){w=Math.max(.2,A)},setSize(A,V){R(A,V)},update(A,V){if(!this.enabled)return;let N=v??(y?1:Math.min(1,V/w));u.uniforms.uProgress.value=N,u.uniforms.uMouse.value.set(t.mouse.x,t.mouse.y);let x=n.readyState>=2;if(i.ready=x,i.playing=l&&!n.paused,i.progress=+N.toFixed(3),i.videoTime=+n.currentTime.toFixed(2),!C&&!y){let M=x?b:s;u.uniforms.tVideo.value!==M&&(u.uniforms.tVideo.value=M)}R(e.renderer.getSize(new ye.Vector2).x,e.renderer.getSize(new ye.Vector2).y)},destroy(){e.overlay.remove(c),S.dispose(),u.dispose(),n.pause(),n.removeAttribute("src"),n.load(),b.dispose(),s.dispose()}};return R(typeof innerWidth=="number"?innerWidth:1440,typeof innerHeight=="number"?innerHeight:900),F}import*as he from"three";var Dr=`
varying vec3 vWorld;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorld = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}`,Nr=`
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
}`;function Pr(e,t,{level:r=-1.35,wave:o=1,ripple:a=1,opacity:d=.9,caustics:C=1,reflection:E=!0}={}){let g=se(),y=typeof window<"u"&&window.matchMedia?window.matchMedia("(pointer: coarse)").matches:!1,s=E&&!y,n=new he.PlaneGeometry(34,24,1,1);n.rotateX(-Math.PI/2);let b=new he.WebGLRenderTarget(2,2,{minFilter:he.LinearFilter,magFilter:he.LinearFilter,depthBuffer:!0,stencilBuffer:!1}),l=new he.PerspectiveCamera,u=new he.Vector3,S=new he.ShaderMaterial({vertexShader:Dr,fragmentShader:Nr,uniforms:{tScene:{value:e.rtWorld.texture},tReflect:{value:b.texture},tNoise:{value:null},uRes:{value:new he.Vector2(1,1)},uMouse:{value:new he.Vector2(.5,.5)},uTime:{value:0},uWave:{value:o},uRipple:{value:a},uOpacity:{value:d},uCaustics:{value:C},uHasReflect:{value:0},uInk:{value:new he.Vector3(g.ink[0],g.ink[1],g.ink[2])},uCool:{value:new he.Vector3(g.cool[0],g.cool[1],g.cool[2])}},transparent:!0,depthTest:!1,depthWrite:!1}),c=new he.Mesh(n,S);c.position.set(0,r,5),c.frustumCulled=!1,c.renderOrder=5,e.overlay.add(c);let v=!!e.reduceMotion,p=!0;function w(){let i=e.camera,f=i.position;l.position.set(f.x,2*r-f.y,f.z),i.getWorldDirection(u);let R=f.x+u.x,F=f.y+u.y,A=f.z+u.z;l.up.set(0,-1,0),l.lookAt(R,2*r-F,A),l.fov=i.fov,l.aspect=i.aspect,l.near=i.near,l.far=i.far,l.updateProjectionMatrix();let V=e.renderer,N=V.getRenderTarget(),x=V.getClearColor(new he.Color),M=V.getClearAlpha();V.setRenderTarget(b),V.clear(),V.render(e.world,l),V.setRenderTarget(N),V.setClearColor(x,M)}return{name:"water-ripples",label:"Water surface",enabled:!0,object:c,material:S,rtReflect:b,reflecting:s,setEnabled(i){this.enabled=!!i,c.visible=!!i},setNoise(i){S.uniforms.tNoise.value=i},setCaustics(i){S.uniforms.uCaustics.value=i},setLevel(i){r=i,c.position.y=i},setWave(i){S.uniforms.uWave.value=i},setRipple(i){a=i,S.uniforms.uRipple.value=v?0:i},setOpacity(i){d=i,S.uniforms.uOpacity.value=i},setSize(i,f){let R=e.renderer.getPixelRatio(),F=Math.max(2,Math.floor(i*R*.5)),A=Math.max(2,Math.floor(f*R*.5));b.width===F&&b.height===A||(b.setSize(F,A),p=!0)},update(i,f){let R=S.uniforms,F=e.renderer.getSize(new he.Vector2);R.uRes.value.set(F.x,F.y),R.tScene.value=e.rtWorld.texture,R.uMouse.value.set(t.mouse.x,t.mouse.y),R.uTime.value=v?1.7:f,R.uRipple.value=v?0:a,c.position.y=r,s?((!v||p)&&(w(),p=!1),R.tReflect.value=b.texture,R.uHasReflect.value=1):R.uHasReflect.value=0},destroy(){e.overlay.remove(c),n.dispose(),S.dispose(),b.dispose()}}}import"three";function zr(e,{range:t=3.2,ease:r=.09,z0:o=15,invert:a=!1}={}){let d=0,C=0,E=t,g=r,y=()=>{let u=document.scrollingElement||document.documentElement,S=Math.max(0,(u.scrollHeight||0)-innerHeight);if(S>8){let c=u.scrollTop||window.scrollY||window.pageYOffset||0,v=Math.min(1,Math.max(0,c/S));return d=a?1-v:v,!0}return!1},s=()=>{y()};addEventListener("scroll",s,{passive:!0}),addEventListener("resize",s);let n=u=>{y()||(d=Math.min(1,Math.max(0,1-u.clientY/innerHeight)))};addEventListener("pointermove",n,{passive:!0}),y();let b=o;return{name:"scroll-dolly",label:"Scroll dolly",enabled:!0,progress:0,update(u){y();let S=Math.min(1,Math.max(0,u*6))*(g/.09);C+=(d-C)*S,this.progress=C,b=o-C*E,e.camera.position.z=b,e.camera.updateProjectionMatrix()},setEnabled(u){this.enabled=u,u||(e.camera.position.z=o,e.camera.updateProjectionMatrix())},setSize(){},setRange(u){E=u},setEase(u){g=Math.max(.001,u)},setProgress(u){C=d=Math.min(1,Math.max(0,u))},dispose(){removeEventListener("scroll",s),removeEventListener("resize",s),removeEventListener("pointermove",n)},destroy(){this.dispose()}}}function Vr(e,{gain:t=1}={}){let r=Math.max(0,Math.min(1,t)),o=null,a=0,d=()=>document.scrollingElement||document.documentElement;return{name:"fast-scroll-extrude",label:"Fast-scroll extrusion",enabled:!0,velocity:0,update(E){let y=d().scrollTop||window.scrollY||window.pageYOffset||0;o==null&&(o=y);let s=Math.max(.001,E),n=(y-o)/s*r;o=y;let b=Math.max(-1,Math.min(1,n/1200));a+=(b-a)*Math.min(1,s*6),e.reduceMotion&&(a=0),this.velocity=a;let l=e.layers.find(u=>u.name==="relief");l&&l.setScrollVelocity&&l.setScrollVelocity(a)},setSize(){},setEnabled(E){if(this.enabled=E,!E){a=0;let g=e.layers.find(y=>y.name==="relief");g&&g.setScrollVelocity&&g.setScrollVelocity(0)}},setGain(E){r=Math.max(0,Math.min(1,Number(E)||0))}}}import*as Fe from"three";function Wr(e,{count:t=400,spread:r=30,heightRange:o=12,z:a=2.6,drift:d=.5,size:C=1,color:E=null,cool:g=null}={}){let y=Math.max(1,Math.round(t)),s=new Float32Array(y*3),n=new Float32Array(y),b=new Float32Array(y);for(let F=0;F<y;F++)s[F*3]=(Math.random()-.5)*r,s[F*3+1]=(Math.random()-.5)*o,s[F*3+2]=a+(Math.random()-.5)*3.5,n[F]=Math.random(),b[F]=.4+Math.random()*.9;let l=new Fe.BufferGeometry;l.setAttribute("position",new Fe.BufferAttribute(s,3)),l.setAttribute("aSeed",new Fe.BufferAttribute(n,1)),l.setAttribute("aSize",new Fe.BufferAttribute(b,1));let u=se(),S=E?Ne(E,u.accent):u.accent.slice(),c=g?Ne(g,u.cool):u.cool.slice(),v=Oe(u.surface)<.5?3.4:1,p=Math.max(0,Math.min(1,d)),w=!!e.reduceMotion,T={uTime:{value:0},uPixelRatio:{value:e.renderer.getPixelRatio()},uSizeScale:{value:v},uMoteSize:{value:Math.max(.05,Number(C)||1)},uDrift:{value:p},uOpacity:{value:w?.55:1},uWarm:{value:new Fe.Vector3(S[0],S[1],S[2])},uCool:{value:new Fe.Vector3(c[0],c[1],c[2])}},i=new Fe.ShaderMaterial({vertexShader:St,fragmentShader:Rt,uniforms:T,transparent:!0,depthWrite:!1,blending:Fe.AdditiveBlending}),f=new Fe.Points(l,i);f.frustumCulled=!1,e.world.add(f);let R=0;return{name:"dust-motes",label:"Dust motes",enabled:!0,uniforms:T,update(F,A){R=w?0:A,T.uTime.value=R},setSize(){T.uPixelRatio.value=e.renderer.getPixelRatio()},setEnabled(F){this.enabled=F,f.visible=F},setDrift(F){p=Math.max(0,Math.min(1,Number(F)||0)),T.uDrift.value=p},setMoteSize(F){T.uMoteSize.value=Math.max(.05,Number(F)||1)},destroy(){e.world.remove(f),l.dispose(),i.dispose()}}}import*as Z from"three";function Br(e=256,t=11){let r=new Uint8Array(e*e*4),o=(g,y)=>{let s=Math.imul(g,374761393)^Math.imul(y,668265263)^Math.imul(t,1442695041);return s=Math.imul(s^s>>>13,1274126177),s^=s>>>16,(s>>>0)/4294967296},a=(g,y,s)=>g+(y-g)*s,d=g=>g*g*(3-2*g),C=(g,y,s)=>{let n=Math.floor(g),b=Math.floor(y),l=d(g-n),u=d(y-b),S=(n%s+s)%s,c=(S+1)%s,v=(b%s+s)%s,p=(v+1)%s;return a(a(o(S,v),o(c,v),l),a(o(S,p),o(c,p),l),u)};for(let g=0;g<e;g++)for(let y=0;y<e;y++){let s=0,n=.5,b=4;for(let u=0;u<5;u++)s+=n*C(y/e*b,g/e*b,b),n*=.5,b*=2;s=Math.min(1,Math.max(0,(s-.34)/.5));let l=(g*e+y)*4;r[l]=r[l+1]=r[l+2]=Math.round(s*255),r[l+3]=255}let E=new Z.DataTexture(r,e,e,Z.RGBAFormat);return E.wrapS=E.wrapT=Z.RepeatWrapping,E.minFilter=Z.LinearFilter,E.magFilter=Z.LinearFilter,E.colorSpace=Z.NoColorSpace,E.needsUpdate=!0,E}var ze=(e,t,r)=>Math.min(r,Math.max(t,e));function Lr(e,{duration:t=.9,noiseScale:r=.63,feather:o=.15,uiSmear:a=.4,angle:d=0,swapAt:C=.5,scrollTop:E=!0,focusSwap:g=!0,ink:y=null,preview:s=!1,previewDelay:n=420}={}){let b=e.renderer,l=typeof matchMedia=="function"&&matchMedia("(prefers-reduced-motion: reduce)").matches,u=se(),S=y&&y.length===3?Xe(y):Xe(u.ink),c=ze(Number(t)||.9,.25,3),v=ze(Number(C)||.5,.2,.8),p=!1,w=0,T=0,i=null,f=!1,R=!1,F=0,A=0,V=0,N=!0,x=new Z.ShaderMaterial({vertexShader:Re,fragmentShader:Mt,uniforms:{tFrom:{value:null},tLive:{value:null},tNoise:{value:Br()},uProgress:{value:0},uDir:{value:new Z.Vector2(1,0)},uNoiseScale:{value:ze(Number(r)||.63,.05,4)},uFeather:{value:ze(Number(o)||.15,.01,.6)},uSmear:{value:ze(Number(a)??.4,0,2)},uInk:{value:S},uInkAmount:{value:.55}},depthTest:!1,depthWrite:!1}),M=new Z.ShaderMaterial({vertexShader:Re,fragmentShader:"precision highp float; uniform sampler2D tSrc; varying vec2 vUv; void main(){ gl_FragColor = texture2D(tSrc, vUv); }",uniforms:{tSrc:{value:null}},depthTest:!1,depthWrite:!1}),P=new Z.Scene,B=new Z.Scene,O=new Z.OrthographicCamera(-1,1,1,-1,0,1),K=new Z.Mesh(new Z.PlaneGeometry(2,2),x);K.frustumCulled=!1,P.add(K);let Q=new Z.Mesh(new Z.PlaneGeometry(2,2),M);Q.frustumCulled=!1,B.add(Q);let k={minFilter:Z.LinearFilter,magFilter:Z.LinearFilter,depthBuffer:!1,stencilBuffer:!1},G=null,m=null;function W(){let z=Math.max(2,e.rtComposite.width),j=Math.max(2,e.rtComposite.height);G?(G.width!==z||G.height!==j)&&(G.setSize(z,j),m.setSize(z,j)):(G=new Z.WebGLRenderTarget(z,j,k),m=new Z.WebGLRenderTarget(z,j,k))}let D=()=>[...document.querySelectorAll("[data-fx-route]")],J=z=>D().find(j=>j.getAttribute("data-fx-route")===z)||null;function ce(){let z=document.scrollingElement||document.documentElement;z&&z.scrollTo?z.scrollTo(0,0):typeof scrollTo=="function"&&scrollTo(0,0)}function Me(z,{focus:j=g}={}){let de=J(z);if(!de)return!1;for(let te of D())te===de?(te.hidden=!1,te.setAttribute("data-fx-active","")):(te.hidden=!0,te.removeAttribute("data-fx-active"));for(let te of document.querySelectorAll("[data-fx-to]"))te.getAttribute("data-fx-to")===z?te.setAttribute("aria-current","page"):te.removeAttribute("aria-current");if(de.hasAttribute("tabindex")||de.setAttribute("tabindex","-1"),j)try{de.focus({preventScroll:!0})}catch{de.focus()}return E&&ce(),document.dispatchEvent(new CustomEvent("fx:route",{detail:{to:z,id:de.id||null}})),!0}function ke(){for(let z of D())z.style.transition="",z.style.opacity=""}function De(){W(),M.uniforms.tSrc.value=e.rtComposite.texture,b.setRenderTarget(G),b.clear(),b.render(B,O),b.setRenderTarget(null)}function ee(z=null){if(!N)return!1;if(l)return z!=null&&Me(z),!0;p&&H(),De(),i=z,w=0,T=0,f=!1,R=!1,p=!0,F++;for(let j of D())j.style.transition="opacity 180ms ease";return!0}function H(){p&&(i!=null&&!f&&Me(i)&&A++,p=!1,w=1,i=null,ke())}function L(z){return!N||!J(z)?!1:(l||p&&H(),ee(z))}function q(z){if(!N)return;let j=z.target,de=j&&j.closest?j.closest("[data-fx-to]"):null;if(!de)return;let te=de.getAttribute("data-fx-to");J(te)&&(z.preventDefault(),L(te))}document.addEventListener("click",q);function _(){if(!p||l)return;let z=D();if(z.length){if(!R&&w>=v-.12){R=!0;for(let j of z)j.hidden||(j.style.opacity="0")}if(f)for(let j of z)!j.hidden&&j.style.opacity==="0"&&(j.offsetWidth,j.style.opacity="1")}}let ne={name:"page-transition",label:"Page transition",get enabled(){return N},get active(){return p},get progress(){return w},get maxProgress(){return T},get plays(){return F},get swaps(){return A},get frames(){return V},get duration(){return c},hasRoutes(){return D().length>0},go:L,play:()=>ee(null),applyRoute:Me,update(z){p&&(V++,w=Math.min(1,w+Math.max(1e-4,z)/c),T=Math.max(T,w),_(),!f&&w>=v&&(f=!0,i!=null&&Me(i)&&A++),w>=1&&(p=!1,i=null,w=1,ke()))},setSize(){G&&W()},compose(z,j){W();let de=w*w*(3-2*w),te=(Number(d)||0)*(Math.PI/180),Ae=x.uniforms;return Ae.tFrom.value=G.texture,Ae.tLive.value=j.texture,Ae.uProgress.value=de,Ae.uDir.value.set(Math.cos(te),Math.sin(te)),Ae.uNoiseScale.value=ze(Number(r)||.63,.05,4),Ae.uFeather.value=ze(Number(o)||.15,.01,.6),Ae.uSmear.value=ze(Number(a)??.4,0,2),z.setRenderTarget(m),z.clear(),z.render(P,O),m},setEnabled(z){N=!!z,N||(p=!1,i=null,ke())},setNoiseScale(z){r=ze(Number(z)||.63,.05,4)},setFeather(z){o=ze(Number(z)||.15,.01,.6)},setUiSmear(z){a=ze(Number(z)??.4,0,2)},setAngle(z){d=((Number(z)||0)%360+360)%360},setDuration(z){c=ze(Number(z)||.9,.25,3)},probe(){return{active:p,progress:Number(w.toFixed(3)),maxProgress:Number(T.toFixed(3)),plays:F,swaps:A,frames:V,routes:D().length}},destroy(){document.removeEventListener("click",q),ke(),p=!1,G&&G.dispose(),m&&m.dispose(),x.uniforms.tNoise.value.dispose(),x.dispose(),M.dispose(),K.geometry.dispose(),Q.geometry.dispose(),e.transition===ne&&(e.transition=null)}};return s&&setTimeout(()=>{N&&!p&&ee(null)},Math.max(120,n)),ne}import*as $ from"three";function Ur(e){return()=>{e|=0,e=e+1831565813|0;let t=Math.imul(e^e>>>15,1|e);return t=t+Math.imul(t^t>>>7,61|t)^t,((t^t>>>14)>>>0)/4294967296}}var oe=(e,t,r)=>Math.min(r,Math.max(t,e));function Yt(e,t){if(Array.isArray(e)&&e.length>=3)return new $.Color(Number(e[0])||0,Number(e[1])||0,Number(e[2])||0);if(typeof e=="string"&&e.trim()){let r=new $.Color;try{return r.set(e.trim()),r}catch{}}return new $.Color(t.ink[0],t.ink[1],t.ink[2])}var $t=`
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
`,Or=`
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
`,Ir=`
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
`;function _r(e,{atlas:t=null,meta:r=null,flowmap:o=null,count:a=10,wind:d=1,stiffness:C=.4,speed:E=1,smooth:g=.6,reach:y=.38,scale:s=1,opacity:n=.92,tint:b=null,grade:l=.45,shade:u=.55,edge:S=.045,offsetX:c=0,offsetY:v=0,seed:p=7,safe:w=null,layout:et=null}={}){if(!t)return null;let i=!!(e.reduceMotion??(typeof matchMedia=="function"&&matchMedia("(prefers-reduced-motion: reduce)").matches)),f=se(),R=Xe(f.ink),F=Math.max(1,Math.round(a)),A=oe(Number.isFinite(Number(d))?Number(d):1,0,2),V=oe(Number.isFinite(Number(C))?Number(C):.4,0,1),N=oe(Number.isFinite(Number(E))?Number(E):1,0,3),x=oe(Number.isFinite(Number(g))?Number(g):.6,0,1),M=oe(Number.isFinite(Number(y))?Number(y):.38,.05,.85),P=oe(Number.isFinite(Number(s))?Number(s):1,.5,2),B=oe(Number.isFinite(Number(n))?Number(n):.92,.05,1),O=oe(Number.isFinite(Number(l))?Number(l):.45,0,1),K=oe(Number.isFinite(Number(u))?Number(u):.55,0,1),Q=oe(Number.isFinite(Number(S))?Number(S):.045,0,.2),k=oe(Number.isFinite(Number(c))?Number(c):0,-1.5,1.5),G=oe(Number.isFinite(Number(v))?Number(v):0,-1.5,1.5),m=Yt(b,f),W=!0,D={left:0,right:0,top:0,bottom:0};if(w&&typeof w=="object")for(let h of["left","right","top","bottom"])D[h]=Math.max(0,Number(w[h])||0);let J=r&&r.size||2048,ce=(r&&Array.isArray(r.sprites)&&r.sprites.length?r.sprites:Array.from({length:6},(h,Y)=>({index:Y,x:Y%3*682,y:Math.floor(Y/3)*682,w:682,h:682}))).slice(0,9),Me=ce.map(h=>[h.x/J,1-(h.y+h.h)/J,h.w/J,h.h/J]),ke=ce.map(h=>Array.isArray(h.bbox)&&h.bbox[3]?h.bbox[3]/h.h:1),De=new $.PlaneGeometry(1,1,1,1),ee=new $.InstancedBufferGeometry;ee.index=De.index,ee.setAttribute("position",De.getAttribute("position")),ee.setAttribute("uv",De.getAttribute("uv")),ee.instanceCount=F,ee.boundingSphere=new $.Sphere(new $.Vector3(0,0,0),60);let H=new $.InstancedBufferAttribute(new Float32Array(F*4),4),L=new $.InstancedBufferAttribute(new Float32Array(F*3),3),q=new $.InstancedBufferAttribute(new Float32Array(F),1),_=new $.InstancedBufferAttribute(new Float32Array(F),1),ne=new $.InstancedBufferAttribute(new Float32Array(F),1),z=new $.InstancedBufferAttribute(new Float32Array(F),1),j=new $.InstancedBufferAttribute(new Float32Array(F),1),de=new $.InstancedBufferAttribute(new Float32Array(F*2),2),te=new $.InstancedBufferAttribute(new Float32Array(F*2),2);ee.setAttribute("aRect",H),ee.setAttribute("aCentre",L),ee.setAttribute("aSize",q),ee.setAttribute("aRot",_),ee.setAttribute("aSeed",ne),ee.setAttribute("aPhase",z),ee.setAttribute("aAnchor",j),ee.setAttribute("aSpan",de),ee.setAttribute("aOffset",te);let Ae=()=>({tAtlas:{value:t},tFlow:{value:o&&o.uniform?o.uniform:null},uTime:{value:0},uWind:{value:i?0:A},uStiffness:{value:V},uSpeed:{value:N},uSmooth:{value:x},uScale:{value:P},uPointer:{value:new $.Vector2(0,0)},uOffset:{value:new $.Vector2(k,G)},uShadowShift:{value:new $.Vector2(.045,-.055)},uHasFlow:{value:o&&o.uniform?1:0}}),we={...Ae(),uOpacity:{value:B},uGrade:{value:O},uEdge:{value:Q},uTint:{value:m.clone()}},Nt=new $.ShaderMaterial({transparent:!0,depthWrite:!1,side:$.DoubleSide,uniforms:we,vertexShader:$t,fragmentShader:Or}),Ce={...Ae(),uOpacity:{value:B},uEdge:{value:Q},uShade:{value:K},uInk:{value:R}},Pt=new $.ShaderMaterial({transparent:!0,depthWrite:!1,side:$.DoubleSide,defines:{PASS_SHADOW:1},uniforms:Ce,vertexShader:$t,fragmentShader:Ir}),Ge=new $.Mesh(ee,Nt);Ge.frustumCulled=!1,Ge.renderOrder=3,e.world.add(Ge);let Ze=new $.Mesh(ee,Pt);Ze.frustumCulled=!1,Ze.renderOrder=2,e.world.add(Ze);let Se={tan:Math.tan(30*Math.PI/360),aspect:1,camZ:15},Je=[],Ee=new Float32Array(F*2);function zt(h){if(Array.isArray(h)){for(let Y=0;Y<F&&Y<h.length;Y++){let I=h[Y];Array.isArray(I)&&I.length>=2&&(Ee[Y*2]=oe(Number(I[0])||0,-1.5,1.5),Ee[Y*2+1]=oe(Number(I[1])||0,-1.5,1.5))}te.array.set(Ee),te.needsUpdate=!0}}zt(et);let Qe=[];{let h=Math.max(1,Math.floor(F/3)),Y=F-h*3;for(let I=0;I<h;I++)Qe.push(0);for(let I=0;I<h;I++)Qe.push(1);for(let I=0;I<h+Y;I++)Qe.push(2)}function et(){let h=Ur(p),Y=Se.w||(typeof innerWidth=="number"?innerWidth:1440),I=Se.h||(typeof innerHeight=="number"?innerHeight:900),ge=Se.aspect||Y/Math.max(1,I),We=Se.tan,Ve=0,Be=0,be=0,ct=Qe.reduce((ve,He)=>(ve[He]=(ve[He]||0)+1,ve),{});for(let ve=0;ve<F;ve++){let He=Qe[ve],dt=He===0?Ve++:He===1?Be++:be++,Ie=ct[He]||1,je=Ie>1?(dt+.5)/Ie:.5,Kt=Math.max(.3,ke[ve%ke.length]),Zt=.9+.22*Math.abs(je*2-1),Le=((He===2?1.55:2)+h()*(He===2?.65:.8))*Zt/Kt,ft=2.6+h()*1.8,Jt=Math.max(1.5,Se.camZ-ft),Ye=We*Jt,tt=Ye*ge,Wt=vt=>vt/Math.max(1,Y)*2*tt,Bt=vt=>vt/Math.max(1,I)*2*Ye,mt=-tt+Wt(D.left),Lt=tt-Wt(D.right),ht=Ye-Bt(D.top),st=-Ye+Bt(D.bottom),rt,at;He===0?(rt=mt-(.5-M)*Le,at=st+.35*Le+(je+(h()-.5)*(.7/Ie))*(ht-st-.7*Le)):He===1?(rt=Lt+(.5-M)*Le,at=st+.35*Le+(je+(h()-.5)*(.7/Ie))*(ht-st-.7*Le)):(rt=mt+(je+(h()-.5)*(.24/Ie))*(Lt-mt),at=ht+(.5-M)*Le);let Qt=(h()*2-1)*(He===2?.09:.13),er=h()*Math.PI*2,tr=h(),rr=Me[ve%Me.length];L.array.set([rt,at,ft],ve*3),q.array[ve]=Le,_.array[ve]=Qt,ne.array[ve]=tr,z.array[ve]=er,j.array[ve]=He,de.array.set([tt,Ye],ve*2),H.array.set(rr,ve*4),Je[ve]={x:rt,y:at,z:ft,h:Le,spanX:tt,spanY:Ye,side:He}}for(let ve of[L,q,_,ne,z,j,de,H])ve.needsUpdate=!0}function Vt(h,Y,I){let ge=h||e.camera;Se.tan=Math.tan(ge.fov*Math.PI/360),Se.aspect=ge.aspect||1,Se.camZ=ge.position.z;let We=Y||(e.canvas?e.canvas.clientWidth:0)||(typeof innerWidth=="number"?innerWidth:1440),Ve=I||(e.canvas?e.canvas.clientHeight:0)||(typeof innerHeight=="number"?innerHeight:900);Se.w=We,Se.h=Ve,et()}function ut(){let h=W&&Ce.uShade.value>.001;Ze.visible=h,Ge.visible=W}let qe=new $.Vector2(0,0);Vt(e.camera);let Xt={name:"foliage-wind",label:"Foliage wind",get enabled(){return W},get count(){return F},cards:Je,update(h){if(i){we.uWind.value=0,Ce.uWind.value=0;return}let Y=Math.max(0,Math.min(h,.1));we.uTime.value+=Y,Ce.uTime.value=we.uTime.value,we.uWind.value=A,Ce.uWind.value=A;let I=o&&o.mouse?o.mouse:{x:.5,y:.5},ge=I.x*2-1,We=I.y*2-1,Ve=1-Math.exp(-Y*(2.5+2.5*(1-x)));qe.x+=(ge-qe.x)*Ve,qe.y+=(We-qe.y)*Ve,we.uPointer.value.copy(qe),Ce.uPointer.value.copy(qe)},setSize(h,Y,I){Vt(I,h,Y)},setSafeArea(h){let Y=h||{};for(let I of["left","right","top","bottom"])D[I]=Math.max(0,Number(Y[I])||0);et()},setEnabled(h){W=!!h,ut()},setWind(h){A=oe(Number(h)||0,0,2),i||(we.uWind.value=A,Ce.uWind.value=A)},setStiffness(h){V=oe(Number.isFinite(Number(h))?Number(h):V,0,1),we.uStiffness.value=V,Ce.uStiffness.value=V},setSpeed(h){N=oe(Number.isFinite(Number(h))?Number(h):N,0,3),we.uSpeed.value=N,Ce.uSpeed.value=N},setSmooth(h){x=oe(Number.isFinite(Number(h))?Number(h):x,0,1),we.uSmooth.value=x,Ce.uSmooth.value=x},setReach(h){M=oe(Number.isFinite(Number(h))?Number(h):M,.05,.85),et()},setScale(h){P=oe(Number(h)||1,.5,2),we.uScale.value=P,Ce.uScale.value=P},setOpacity(h){B=oe(Number.isFinite(Number(h))?Number(h):B,.05,1),we.uOpacity.value=B,Ce.uOpacity.value=B},setGrade(h){O=oe(Number.isFinite(Number(h))?Number(h):O,0,1),we.uGrade.value=O},setTint(h){m=Yt(h,f),we.uTint.value.copy(m)},setShade(h){K=oe(Number.isFinite(Number(h))?Number(h):K,0,1),Ce.uShade.value=K,ut()},setOffset(h,Y){k=oe(Number.isFinite(Number(h))?Number(h):k,-1.5,1.5),G=oe(Number.isFinite(Number(Y))?Number(Y):G,-1.5,1.5),we.uOffset.value.set(k,G),Ce.uOffset.value.set(k,G)},setLayout(h){Ee.fill(0),Array.isArray(h)?zt(h):(te.array.set(Ee),te.needsUpdate=!0)},getLayout(){let h=[];for(let Y=0;Y<F;Y++)h.push([+Ee[Y*2].toFixed(4),+Ee[Y*2+1].toFixed(4)]);return h},pick(h,Y){let I=Se.w||innerWidth,ge=Se.h||innerHeight,We=-1,Ve=-1/0;for(let Be=0;Be<F;Be++){let be=Je[Be];if(!be)continue;let ct=be.x+Ee[Be*2]*be.spanX+k*be.spanX,ve=be.y+Ee[Be*2+1]*be.spanY+G*be.spanY,He=(ct/(2*be.spanX)+.5)*I,dt=(.5-ve/(2*be.spanY))*ge,Ie=.5*be.h*P/(2*be.spanX)*I,je=.5*be.h*P/(2*be.spanY)*ge;Math.abs(h-He)<=Ie*.92&&Math.abs(Y-dt)<=je*.92&&be.z>Ve&&(We=Be,Ve=be.z)}return We},beginDrag(h,Y,I){return h<0||h>=F?!1:{i:h,x0:Y,y0:I,ox:Ee[h*2],oy:Ee[h*2+1]}},dragTo(h,Y,I){if(!h||h.i<0||h.i>=F)return;let ge=Je[h.i];if(!ge)return;let We=Se.w||innerWidth,Ve=Se.h||innerHeight,Be=(Y-h.x0)/We*2*ge.spanX,be=(I-h.y0)/Ve*2*ge.spanY;Ee[h.i*2]=oe(h.ox+Be/ge.spanX,-1.5,1.5),Ee[h.i*2+1]=oe(h.oy-be/ge.spanY,-1.5,1.5),te.array[h.i*2]=Ee[h.i*2],te.array[h.i*2+1]=Ee[h.i*2+1],te.needsUpdate=!0},probe(){let h=Se.w||innerWidth,Y=Se.h||innerHeight;return{count:F,wind:Number(we.uWind.value.toFixed(3)),stiffness:V,speed:N,smooth:x,reach:M,scale:P,opacity:B,grade:O,shade:K,tint:"#"+m.getHexString(),time:Number(we.uTime.value.toFixed(2)),reduce:i,swaying:!i&&A>0&&N>0,visible:Ge.visible,safe:{...D},offset:[k,G],cards:Je.map((I,ge)=>({side:I.side,z:+I.z.toFixed(2),sx:+(((I.x+Ee[ge*2]*I.spanX+k*I.spanX)/(2*I.spanX)+.5)*h).toFixed(1),sy:+((.5-(I.y+Ee[ge*2+1]*I.spanY+G*I.spanY)/(2*I.spanY))*Y).toFixed(1),halfW:+(.5*I.h*P/(2*I.spanX)*h).toFixed(1),halfH:+(.5*I.h*P/(2*I.spanY)*Y).toFixed(1),drag:[+Ee[ge*2].toFixed(3),+Ee[ge*2+1].toFixed(3)]}))}},destroy(){e.world.remove(Ge),e.world.remove(Ze),ee.dispose(),Nt.dispose(),Pt.dispose()}};return ut(),Xt}function Gr({host:e=document.body,label:t="Loading",hue:r=168,drift:o=.5,autoplay:a=!1,duration:d=2.6,loop:C=!1,width:E="min(420px, 72vw)"}={}){let g=typeof matchMedia=="function"&&matchMedia("(prefers-reduced-motion: reduce)").matches,y=r,s=Math.max(0,Math.min(1,o)),n=0,b=0,l=0,u=0,S=!1,c=document.createElement("div");c.className="fx-loader",c.setAttribute("role","progressbar"),c.setAttribute("aria-valuemin","0"),c.setAttribute("aria-valuemax","100"),c.setAttribute("aria-valuenow","0"),c.setAttribute("aria-label",t),c.style.cssText=`display:flex;flex-direction:column;gap:7px;box-sizing:border-box;width:${E};padding:10px 14px;border-radius:10px;background:rgba(10,14,13,.55);border:1px solid rgba(255,255,255,.16);backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px);color:#f2f7f5;font:11px/1.2 ui-monospace,SFMono-Regular,Menlo,monospace;letter-spacing:.14em;text-transform:uppercase;text-shadow:0 1px 2px rgba(0,0,0,.5)`;let v=document.createElement("div");v.style.cssText="display:flex;justify-content:space-between;gap:12px";let p=document.createElement("span");p.textContent=t;let w=document.createElement("span");w.textContent="0%",w.style.opacity="0.7",v.append(p,w);let T=document.createElement("canvas");T.style.cssText="display:block;width:100%;height:14px",T.setAttribute("aria-hidden","true"),c.append(v,T),e.appendChild(c);let i=T.getContext("2d");function f(){let x=T.width,M=T.height;if(!x||!M)return;i.clearRect(0,0,x,M),i.fillStyle="rgba(255,255,255,.16)",i.fillRect(0,Math.round(M*.52),x,Math.max(1,Math.round(M*.1)));let P=Math.min(1,Math.max(0,n)),B=Math.round(x*P),O=b*(.6+s*1.8);for(let K=0;K<B;K++){let Q=K/Math.max(1,x),k=.5+.28*Math.sin(Q*9+O*2.1)+.14*Math.sin(Q*23-O*3.3)+.08*Math.sin(Q*47+O*1.2),G=Math.max(8,Math.min(78,34+k*38+(K>B-3?14:0)));i.fillStyle=`hsl(${y}, 62%, ${G.toFixed(1)}%)`,i.fillRect(K,Math.round(M*.3),1,Math.round(M*.4))}c.dataset.progress=P.toFixed(3),c.dataset.lit=(B/x).toFixed(3),w.textContent=Math.round(P*100)+"%",c.setAttribute("aria-valuenow",String(Math.round(P*100)))}function R(){let x=Math.min(typeof devicePixelRatio=="number"?devicePixelRatio:1,2),M=Math.max(1,Math.round(c.clientWidth||T.clientWidth||320));T.width=Math.round(M*x),T.height=Math.round(14*x),f()}function F(){S=!1,u&&cancelAnimationFrame(u),u=0}function A(x){if(S){if(l||(l=x),b=(x-l)/1e3,C){let M=d+.9;n=Math.min(1,b%M/d)}else if(n=Math.min(1,b/d),n>=1){n=1,f(),F();return}f(),u=requestAnimationFrame(A)}}function V(){if(g){n=1,f();return}F(),l=0,b=0,S=!0,u=requestAnimationFrame(A)}function N(x){n=Math.min(1,Math.max(0,Number(x)||0)),S||f()}return addEventListener("resize",R),requestAnimationFrame(R),a?V():f(),{el:c,canvas:T,get progress(){return n},setProgress:N,done(){F(),n=1,f()},setLabel(x){p.textContent=x,c.setAttribute("aria-label",x)},setHue(x){y=Number(x)||0,f()},setDrift(x){s=Math.max(0,Math.min(1,Number(x)||0))},setEnabled(x){c.style.display=x?"":"none",x?a&&!S?V():f():F()},probe(){return{progress:n,lit:Number(c.dataset.lit||0)}},destroy(){F(),removeEventListener("resize",R),c.remove()}}}function qr(e,t,r){let o=getComputedStyle(e),a=document.createElement("span");a.textContent=e.textContent||"Hamburgefonstiv",a.style.cssText=`position:absolute;left:-9999px;top:0;white-space:nowrap;visibility:hidden;font-family:${o.fontFamily};font-size:${o.fontSize};font-style:${o.fontStyle};letter-spacing:${o.letterSpacing};`,document.body.appendChild(a),a.style.fontWeight=String(t);let d=a.getBoundingClientRect().width;a.style.fontWeight=String(r);let C=a.getBoundingClientRect().width;return a.remove(),Math.abs(C-d)>.5}function jr(e,t,{minWght:r=300,maxWght:o=700,reach:a=.6}={}){let d=Math.max(1,Number(r)||300),C=Math.max(d+1,Number(o)||700),E=Math.max(.05,Number(a)||.6),g=typeof matchMedia=="function"&&matchMedia("(prefers-reduced-motion: reduce)").matches,y=qr(e,d,C),s=(d+C)/2,n={x:.5,y:.5},b=!1,l=null;function u(){let c=Math.round(s);c!==l&&(l=c,e.style.fontWeight=String(c),e.dataset.wght=String(c),e.dataset.supported="1")}y?e.dataset.supported="1":(e.dataset.supported="0",e.dataset.wght="");let S={name:"title-thickness",label:"Headline weight",enabled:!0,supported:y,get weight(){return s},update(c){if(!y)return;if(g){s=(d+C)/2,u();return}let v=t&&t.mouse?t.mouse:{x:.5,y:.5};Math.abs(v.x-n.x)+Math.abs(v.y-n.y)>1e-4&&(b=!0,n.x=v.x,n.y=v.y);let p=e.getBoundingClientRect(),w=(p.left+p.width/2)/Math.max(1,innerWidth),T=1-(p.top+p.height/2)/Math.max(1,innerHeight),i=v.x-w,f=(v.y-T)*(innerHeight/Math.max(1,innerWidth)),R=Math.hypot(i,f),F=b?Math.max(0,1-R/E):0,A=document.scrollingElement||document.documentElement,V=Math.max(0,(A.scrollHeight||0)-innerHeight),N=V>8?Math.min(1,Math.max(0,(A.scrollTop||0)/V)):0,x=d+(C-d)*Math.min(1,F*.78+N*.5);s+=(x-s)*Math.min(1,Math.max(.001,c)*5),u()},setSize(){},setEnabled(c){this.enabled=c,c||(e.style.fontWeight="")},setMinWeight(c){d=Math.max(1,Number(c)||d)},setMaxWeight(c){C=Math.max(d+1,Number(c)||C)},setReach(c){E=Math.max(.05,Number(c)||E)}};return y&&u(),S}var Ke=(e,t,r,o)=>{let a=Number(e);return Number.isFinite(a)?Math.min(r,Math.max(t,a)):o};function Yr(e,t){let r=e.dataset?String(e.dataset.chapterTitle||"").trim():"";if(r)return r;let o=e.querySelector("h1,h2,h3,h4,h5,h6");return(o?String(o.textContent||"").replace(/\s+/g," ").trim():"")||`Chapter ${t+1}`}function $r(e,t,r){return{name:"chapter-numbers",label:"Chapter numbers",enabled:!0,count:0,get active(){return-1},update(){},setSize(){},setEnabled(){},setNumeralSize(){},setFade(){},setWeight(){},sync(){return-1},go(){},probe(){return{count:0,active:-1,id:null,weight:r,fade:t,size:e,visible:!1}},destroy(){}}}function Xr({root:e=typeof document>"u"?null:document,size:t=1,fade:r=.6,weight:o=600,inset:a=28}={}){let d=Ke(t,.5,3,1),C=Ke(r,0,1,.6),E=Ke(o,100,900,600),g=Math.max(0,Number(a)||0),y=[];if(e&&typeof e.querySelectorAll=="function")try{y=Array.from(e.querySelectorAll("[data-chapter]"))}catch{y=[]}let s=y.length;if(!s)return $r(d,C,E);let n=e.nodeType===9?e:e.ownerDocument||(typeof document>"u"?null:document),b=n&&n.defaultView||(typeof window>"u"?null:window),l=()=>{try{return!!(b&&typeof b.matchMedia=="function"&&b.matchMedia("(prefers-reduced-motion: reduce)").matches)}catch{return!1}},u=[],S=[],c=new Set;for(let m=0;m<s;m++){let W=y[m],D=W.id;if(!D){D=`fx-chapter-${m+1}`;let J=1;for(;c.has(D)||n&&typeof n.getElementById=="function"&&n.getElementById(D);)J+=1,D=`fx-chapter-${m+1}-${J}`;W.id=D}c.add(D),u.push(D),S.push(Yr(W,m))}let v=d,p=C,w=E,T=-1,i=!0,f=0,R=n.createElement("nav");R.className="fx-chapters",R.setAttribute("aria-label","Chapters"),R.dataset.chapters=String(s),R.style.cssText=`position:fixed;box-sizing:border-box;right:${g}px;top:50%;transform:translateY(-50%);z-index:6;background:rgba(8,11,10,.78);border:1px solid rgba(255,255,255,.16);border-radius:12px;padding:10px 8px;backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px);color:#f2f7f5;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:calc(11px * ${v});letter-spacing:.08em;line-height:1.15;text-shadow:0 1px 2px rgba(0,0,0,.45);pointer-events:none;user-select:none;`;let F=n.createElement("ol");F.style.cssText="list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:6px;align-items:flex-end";let A=[];for(let m=0;m<s;m++){let W=n.createElement("li");W.style.cssText="margin:0;padding:0;line-height:1";let D=n.createElement("a");D.className="fx-chapter-link",D.href=`#${u[m]}`,D.dataset.index=String(m),D.textContent=String(m+1).padStart(2,"0"),D.setAttribute("aria-label",S[m]),D.style.cssText="display:block;padding:3px 4px;border:0;background:none;color:#f2f7f5;font-family:inherit;font-size:inherit;text-decoration:none;font-variant-numeric:tabular-nums;pointer-events:auto;",W.appendChild(D),F.appendChild(W),A.push(D)}R.appendChild(F);let V=n&&n.body||(e.nodeType===1?e:null);V&&typeof V.appendChild=="function"&&V.appendChild(R);function N(){R.dataset.activeIndex=String(T);for(let m=0;m<s;m++){let W=A[m],D=m===T;W.style.opacity=D?"1":String(p),W.style.fontWeight=D?String(w):"400",D?(W.setAttribute("aria-current","location"),W.dataset.active="1"):(W.removeAttribute("aria-current"),W.removeAttribute("data-active"))}}function x(){let W=(b&&b.innerHeight||0)*.45,D=0;for(let J=0;J<s&&y[J].getBoundingClientRect().top<=W;J++)D=J;return D}function M(){!n||typeof CustomEvent!="function"||n.dispatchEvent(new CustomEvent("fx:chapter",{detail:{index:T,id:u[T]}}))}function P(){if(!i)return T;let m=x();if(m===T)return T;let W=T<0;return T=m,N(),W||M(),T}function B(){if(!i||f)return;let m=b&&typeof b.requestAnimationFrame=="function"?b.requestAnimationFrame:null;if(!m){P();return}f=m.call(b,()=>{f=0,P()})}function O(){!b||typeof b.addEventListener!="function"||(b.addEventListener("scroll",B,{passive:!0}),b.addEventListener("resize",B))}function K(){!b||typeof b.removeEventListener!="function"||(b.removeEventListener("scroll",B),b.removeEventListener("resize",B))}function Q(){f&&b&&typeof b.cancelAnimationFrame=="function"&&b.cancelAnimationFrame(f),f=0}function k(m){let W=Math.max(0,Math.min(s-1,Math.floor(Number(m))||0)),D=y[W];return D&&typeof D.scrollIntoView=="function"&&D.scrollIntoView({behavior:l()?"auto":"smooth",block:"start"}),P()}let G={name:"chapter-numbers",label:"Chapter numbers",enabled:!0,count:s,get active(){return T},update(){},setSize(){},setNumeralSize(m){v=Ke(m,.5,3,v),R.style.fontSize=`calc(11px * ${v})`},setFade(m){p=Ke(m,0,1,p),N()},setWeight(m){w=Ke(m,100,900,w),N()},setEnabled(m){let W=!!m;W!==i&&(i=W,G.enabled=W,R.style.display=W?"":"none",W?(O(),P()):(K(),Q()))},sync:P,go:k,probe(){return{count:s,active:T,id:T>=0?u[T]:null,weight:w,fade:p,size:v,visible:i&&R.isConnected!==!1}},destroy(){K(),Q(),R.remove()}};return O(),T=x(),N(),G}export{$e as DEFAULTS,pt as Engine,Ht as Flowmap,_e as Fluid,kt as Post,Ft as Wanderer,Et as blurFrag,yt as brightFrag,xt as cardFrag,gt as cardVert,Ne as clampToTokens,ir as createCards,Xr as createChapters,Wr as createDustMotes,Vr as createFastScrollExtrude,sr as createFireflies,dr as createFishInk,lr as createFluid,_r as createFoliage,Rr as createFooterScene,xr as createGLBCard,Gr as createLoader,Fr as createMSDFTitle,Lr as createPageTransition,nr as createRelief,hr as createRockLandscape,zr as createScrollDolly,jr as createTitle,Ar as createVideoBulge,Pr as createWaterRipples,Rt as dustFrag,St as dustVert,Tt as fireflyFrag,wt as fireflyVert,Oe as luminance,bt as postFrag,Ct as prefersStain,Re as quadVert,se as readTokens,Xe as tokenVec3,Mt as wipeFrag};
//# sourceMappingURL=kit.esm.js.map
