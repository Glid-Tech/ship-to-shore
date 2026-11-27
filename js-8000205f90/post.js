// The film's look: the world in HDR, then air (height haze and aerial perspective), then
// the intelligence layer drawn over it against the world's depth, bloom, depth of field, and the grade (AgX with a
// punchier look, split tone, vignette, grain), and a dissolve from the last shot's held frame. The glass cards skip all
// of it: they are drawn at the screen's full resolution into a layer of their own and laid over the graded frame.
import * as THREE from 'three';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { CARD_LAYER } from './ai.js';

const VS = /* glsl */`varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
const HASH = /* glsl */`float hash12(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }`;

const AIR_FS = /* glsl */`precision highp float;
varying vec2 vUv;
uniform sampler2D tColor; uniform sampler2D tDepth;
uniform mat4 uProjInv; uniform mat4 uCamWorld; uniform vec3 uCamPos;
uniform vec3 uSunDir; uniform vec3 uSunColor; uniform vec3 uHazeColor;
uniform float uHaze; uniform float uHazeH; uniform float uFar; uniform float uGroundFog; uniform float uGroundFogH;
float hgPhase(float c, float g) { float g2 = g * g; return (1.0 - g2) / (4.0 * 3.14159265 * pow(max(1.0 + g2 - 2.0 * g * c, 1e-4), 1.5)); }
void main() {
  vec3 col = texture2D(tColor, vUv).rgb;
  if (any(isnan(col)) || any(isinf(col))) col = vec3(0.0);   // one bad pixel stays one pixel: bloom would spread it into a dark block
  float z = texture2D(tDepth, vUv).r;
  vec4 clip = vec4(vUv * 2.0 - 1.0, z * 2.0 - 1.0, 1.0);
  vec4 vp = uProjInv * clip; vp /= vp.w;
  bool sky = z >= 0.999999;
  vec3 wp = (uCamWorld * vec4(vp.xyz, 1.0)).xyz;
  vec3 rd = normalize(wp - uCamPos);
  float dist = sky ? uFar : length(wp - uCamPos);
  float mu = dot(rd, uSunDir);
  // exponential height haze, closed form
  float k = rd.y / uHazeH;
  float d0 = uHaze * exp(-max(uCamPos.y, -50.0) / uHazeH);
  float tau = abs(k) < 1e-5 ? d0 * dist : d0 * (1.0 - exp(-k * dist)) / k;
  // a low ground fog that hugs the first meters (pre-dawn yards, wet fields at dusk)
  float kg = rd.y / uGroundFogH;
  float g0 = uGroundFog * exp(-max(uCamPos.y, 0.0) / uGroundFogH);
  tau += abs(kg) < 1e-5 ? g0 * dist : g0 * (1.0 - exp(-kg * dist)) / kg;
  tau = min(tau, 60.0);
  float T = exp(-tau);
  vec3 inscat = uHazeColor + uSunColor * hgPhase(mu, 0.62) * 1.2;
  if (!sky) col = col * T + inscat * (1.0 - T);
  else col = mix(col, inscat, (1.0 - T) * 0.3);
  gl_FragColor = vec4(col, 1.0);
}`;

// writes the world's depth into the air target's depth buffer, so the intelligence layer is hidden behind what is solid
const DEPTH_FS = /* glsl */`precision highp float;
in vec2 vUv; uniform sampler2D tDepth; out vec4 o;
void main() { gl_FragDepth = texture(tDepth, vUv).r; o = vec4(0.0); }`;
const DEPTH_VS = /* glsl */`out vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

const FINAL_FS = /* glsl */`precision highp float;
varying vec2 vUv;
uniform sampler2D tColor; uniform sampler2D tDepth;
uniform vec2 uRes; uniform float uTime; uniform float uExposure;
uniform float uDof; uniform float uFocus; uniform float uAperture; uniform float uNear; uniform float uFar2;
uniform float uVignette; uniform float uGrain; uniform vec3 uLift; uniform vec3 uGain; uniform float uSat; uniform float uContrast;
uniform float uFade; uniform float uAberr; uniform vec3 uTint; uniform float uFlash;
${HASH}
const mat3 LINEAR_REC2020_TO_LINEAR_SRGB = mat3(vec3(1.6605, -0.1246, -0.0182), vec3(-0.5876, 1.1329, -0.1006), vec3(-0.0728, -0.0083, 1.1187));
const mat3 LINEAR_SRGB_TO_LINEAR_REC2020 = mat3(vec3(0.6274, 0.0691, 0.0164), vec3(0.3293, 0.9195, 0.0880), vec3(0.0433, 0.0113, 0.8956));
vec3 agxContrast(vec3 x) { vec3 x2 = x * x; vec3 x4 = x2 * x2; return 15.5 * x4 * x2 - 40.14 * x4 * x + 31.96 * x4 - 6.868 * x2 * x + 0.4298 * x2 + 0.1191 * x - 0.00232; }
vec3 agx(vec3 color) {
  const mat3 inset = mat3(vec3(0.856627153315983, 0.137318972929847, 0.11189821299995), vec3(0.0951212405381588, 0.761241990602591, 0.0767994186031903), vec3(0.0482516061458583, 0.101439036467562, 0.811302368396859));
  const mat3 outset = mat3(vec3(1.1271005818144368, -0.1413297634984383, -0.14132976349843826), vec3(-0.11060664309660323, 1.157823702216272, -0.11060664309660294), vec3(-0.016493938717834573, -0.016493938717834257, 1.2519364065950405));
  const float minEv = -12.47393, maxEv = 4.026069;
  color = LINEAR_SRGB_TO_LINEAR_REC2020 * color;
  color = inset * color;
  color = max(color, 1e-10); color = log2(color);
  color = clamp((color - minEv) / (maxEv - minEv), 0.0, 1.0);
  color = agxContrast(color);
  float luma = dot(color, vec3(0.2126, 0.7152, 0.0722));
  color = clamp(color, 0.0, 1.0);
  vec3 sLo = 0.5 * pow(max(color / 0.5, vec3(1e-5)), vec3(uContrast));
  vec3 sHi = 1.0 - 0.5 * pow(max((1.0 - color) / 0.5, vec3(1e-5)), vec3(uContrast));
  color = mix(sLo, sHi, step(0.5, color));
  color = luma + uSat * (color - luma);
  color = outset * color;
  color = pow(max(vec3(0.0), color), vec3(2.2));
  color = LINEAR_REC2020_TO_LINEAR_SRGB * color;
  return clamp(color, 0.0, 1.0);
}
float linDepth(float z) { float ndc = z * 2.0 - 1.0; return 2.0 * uNear * uFar2 / (uFar2 + uNear - ndc * (uFar2 - uNear)); }
float coc(float z) { float d = linDepth(z); return clamp(abs(1.0 / uFocus - 1.0 / d) * uAperture, 0.0, 1.0); }
vec3 srgb(vec3 c) { return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }
vec3 tap(vec2 uv) {
  if (uAberr <= 0.0) return texture2D(tColor, uv).rgb;
  vec2 d = (uv - 0.5) * uAberr / uRes * 2.0;
  return vec3(texture2D(tColor, uv + d).r, texture2D(tColor, uv).g, texture2D(tColor, uv - d).b);
}
void main() {
  vec3 col = tap(vUv);
  if (uDof > 0.0) {
    float c0 = coc(texture2D(tDepth, vUv).r);
    vec3 acc = col; float wsum = 1.0;
    const int NT = 22;
    for (int i = 0; i < NT; i++) {
      float fi = float(i) + 0.5;
      float r = sqrt(fi / float(NT));
      float a = fi * 2.39996323;
      vec2 o = vec2(cos(a), sin(a)) * r * uDof / uRes;
      float cz = coc(texture2D(tDepth, vUv + o).r);
      float w = smoothstep(r - 0.15, r + 0.05, max(min(cz, c0 + 0.25), 0.0));
      acc += texture2D(tColor, vUv + o).rgb * w; wsum += w;
    }
    col = acc / wsum;
  }
  col *= uExposure * uTint;
  col += uFlash;
  col = agx(col);
  float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
  col = col * uGain + uLift * (1.0 - col);
  col = mix(col, col * vec3(0.95, 1.0, 1.04), (1.0 - smoothstep(0.0, 0.45, l)) * 0.45);
  col = mix(col, col * vec3(1.05, 1.0, 0.93), smoothstep(0.45, 1.0, l) * 0.4);
  vec2 q = vUv - 0.5; q.x *= uRes.x / uRes.y;
  col *= 1.0 - uVignette * smoothstep(0.35, 1.05, length(q));
  vec3 outc = srgb(clamp(col, 0.0, 1.0));
  float g = hash12(gl_FragCoord.xy + fract(uTime * 13.17) * 517.0) + hash12(gl_FragCoord.xy * 1.37 + fract(uTime * 7.7) * 211.0) - 1.0;
  outc += g * uGrain * (0.35 + 0.65 * (1.0 - abs(l * 2.0 - 1.0)));
  outc *= uFade;
  gl_FragColor = vec4(outc, 1.0);
}`;

export function makePost(renderer, quality) {
  const size = new THREE.Vector2();
  renderer.getDrawingBufferSize(size);
  // render at most ~2.6 MP whatever the display: big retina windows otherwise cost four times the pixels for little gain
  const scale = () => Math.min(quality.renderScale, Math.sqrt(2.6e6 / Math.max(1, size.x * size.y)));
  const W = () => Math.max(2, Math.floor(size.x * scale())), H = () => Math.max(2, Math.floor(size.y * scale()));
  const FW = () => Math.max(2, size.x), FH = () => Math.max(2, size.y);
  const mkDepth = (w, h) => { const d = new THREE.DepthTexture(w, h); d.type = THREE.FloatType; return d; };
  const rtScene = new THREE.WebGLRenderTarget(W(), H(), { type: THREE.HalfFloatType, samples: quality.msaa, depthTexture: mkDepth(W(), H()) });
  // single-sampled on purpose: air, the depth copy, the intelligence layer and bloom's blend all draw into this one in
  // separate passes, and three.js discards a multisampled buffer's contents after each pass's resolve
  const rtAir = new THREE.WebGLRenderTarget(W(), H(), { type: THREE.HalfFloatType, depthBuffer: true, samples: 0 });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
  quad.frustumCulled = false;
  const qScene = new THREE.Scene(); qScene.add(quad);
  const qCam = new THREE.Camera();

  const air = new THREE.ShaderMaterial({
    vertexShader: VS, fragmentShader: AIR_FS, depthTest: false, depthWrite: false,
    uniforms: {
      tColor: { value: rtScene.texture }, tDepth: { value: rtScene.depthTexture },
      uProjInv: { value: new THREE.Matrix4() }, uCamWorld: { value: new THREE.Matrix4() }, uCamPos: { value: new THREE.Vector3() },
      uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uSunColor: { value: new THREE.Color() },
      uHazeColor: { value: new THREE.Color() }, uHaze: { value: 1 / 20000 }, uHazeH: { value: 900 }, uFar: { value: 60000 },
      uGroundFog: { value: 0 }, uGroundFogH: { value: 6 },
    },
  });
  const depthCopy = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3, vertexShader: DEPTH_VS, fragmentShader: DEPTH_FS,
    depthTest: true, depthWrite: true, depthFunc: THREE.AlwaysDepth, colorWrite: false,
    uniforms: { tDepth: { value: rtScene.depthTexture } },
  });
  const fin = new THREE.ShaderMaterial({
    vertexShader: VS, fragmentShader: FINAL_FS, depthTest: false, depthWrite: false,
    uniforms: {
      tColor: { value: rtAir.texture }, tDepth: { value: rtScene.depthTexture }, uRes: { value: new THREE.Vector2() }, uTime: { value: 0 },
      uExposure: { value: 1 }, uDof: { value: 0 }, uFocus: { value: 100 }, uAperture: { value: 20 }, uNear: { value: 1 }, uFar2: { value: 1e5 },
      uVignette: { value: 0.34 }, uGrain: { value: 0.024 }, uLift: { value: new THREE.Vector3(0.010, 0.016, 0.014) }, uGain: { value: new THREE.Vector3(1, 1, 1) },
      uSat: { value: 1.22 }, uContrast: { value: 1.32 }, uFade: { value: 1 }, uAberr: { value: 0.9 }, uTint: { value: new THREE.Vector3(1, 1, 1) }, uFlash: { value: 0 },
    },
  });
  const bloom = new UnrealBloomPass(new THREE.Vector2(W(), H()), 0.32, 0.6, 1.0);
  let rtOut = new THREE.WebGLRenderTarget(W(), H(), { depthBuffer: false });
  let rtHold = new THREE.WebGLRenderTarget(W(), H(), { depthBuffer: false });
  // the cards' layer: full drawing-buffer size, the canvases' own premultiplied values; held in pairs like the frame, so
  // a held frame keeps its cards through a dissolve or wipe. Most of the film has no card up, and then it is skipped.
  const cardRT = () => new THREE.WebGLRenderTarget(FW(), FH(), { depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
  let rtCards = cardRT(), rtCardsHold = cardRT(), cardsUp = false, cardsHeld = false;
  const CARD_BIT = 1 << CARD_LAYER, _cc = new THREE.Color();
  const present = new THREE.ShaderMaterial({
    vertexShader: VS, depthTest: false, depthWrite: false,
    uniforms: { tA: { value: null }, tB: { value: null }, tCA: { value: null }, tCB: { value: null }, uKA: { value: 0 }, uKB: { value: 0 }, uMix: { value: 1 }, uMode: { value: 0 }, uRes: { value: new THREE.Vector2() } },
    fragmentShader: `precision highp float; varying vec2 vUv; uniform sampler2D tA; uniform sampler2D tB; uniform sampler2D tCA; uniform sampler2D tCB; uniform float uKA; uniform float uKB; uniform float uMix; uniform float uMode; uniform vec2 uRes;
      vec3 lin(vec3 c) { return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c)); }
      vec3 enc(vec3 c) { return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }
      // a card layer over its frame, ungraded but blended in linear light, so the glass lets the world through as it did
      // when it was blended in the HDR buffer
      vec3 over(sampler2D t, float k, vec3 c) { vec4 g = texture2D(t, vUv) * k; if (g.a < 1e-4) return c; return enc(lin(clamp(g.rgb / g.a, 0.0, 1.0)) * g.a + lin(c) * (1.0 - g.a)); }
      void main() {
        vec4 a = texture2D(tA, vUv), b = texture2D(tB, vUv);
        // each frame's cards over it (uKB carries the opening fade, as the frame does)
        if (uKA > 0.0) a.rgb = over(tCA, uKA, a.rgb);
        if (uKB > 0.0) b.rgb = over(tCB, uKB, b.rgb);
        float m = uMix;
        // mode 1: a light wipe, a soft green edge sweeping across (chapter changes)
        if (uMode > 0.5) { float e = vUv.x * 0.85 + vUv.y * 0.15; float w = smoothstep(m * 1.3 - 0.3, m * 1.3, e); vec4 c = mix(b, a, w);
          float edge = exp(-pow((e - (m * 1.3 - 0.15)) * 14.0, 2.0)) * (1.0 - m) * m * 4.0; c.rgb += vec3(0.0, 0.79, 0.32) * edge * 0.35; gl_FragColor = c; return; }
        gl_FragColor = mix(a, b, m);
      }`,
  });

  const sceneInfo = { calls: 0, tris: 0 };   // what the scene pass drew (for the budget check)
  function setSize() {
    renderer.getDrawingBufferSize(size);
    const w = W(), h = H();
    rtScene.setSize(w, h); rtAir.setSize(w, h); rtOut.setSize(w, h); rtHold.setSize(w, h);
    rtCards.setSize(FW(), FH()); rtCardsHold.setSize(FW(), FH());
    bloom.setSize(w, h);
  }
  function render(scene, holo, camera, opts) {
    renderer.getDrawingBufferSize(size);
    const w = W(), h = H(), mask = camera.layers.mask;
    if (rtScene.width !== w || rtScene.height !== h || rtCards.width !== FW() || rtCards.height !== FH()) setSize();
    renderer.setRenderTarget(rtScene);
    renderer.clear();
    renderer.render(scene, camera);
    sceneInfo.calls = renderer.info.render.calls; sceneInfo.tris = renderer.info.render.triangles;
    const u = air.uniforms;
    u.uProjInv.value.copy(camera.projectionMatrixInverse);
    u.uCamWorld.value.copy(camera.matrixWorld);
    u.uCamPos.value.copy(camera.position);
    u.uFar.value = camera.far;
    renderer.setRenderTarget(rtAir);
    renderer.clear(true, true, false);
    quad.material = air; renderer.render(qScene, qCam);
    // the intelligence layer, depth-tested against the world (the cards wait for their own pass)
    if (holo) {
      const ac = renderer.autoClear; renderer.autoClear = false;
      quad.material = depthCopy; renderer.render(qScene, qCam);
      camera.layers.disable(CARD_LAYER);
      renderer.render(holo, camera);
      camera.layers.mask = mask;
      renderer.autoClear = ac;
    }
    if (opts.bloom) bloom.render(renderer, null, rtAir, 0, false);
    const f = fin.uniforms;
    f.uRes.value.set(w, h); f.uNear.value = camera.near; f.uFar2.value = camera.far;
    quad.material = fin;
    renderer.setRenderTarget(rtOut);
    renderer.render(qScene, qCam);
    // the cards: after the grade, one texel per screen pixel, onto a clear layer
    cardsUp = false;
    if (holo) holo.traverseVisible((o) => { if (o.layers.mask & CARD_BIT) cardsUp = true; });
    if (cardsUp) {
      const cc = renderer.getClearColor(_cc), ca = renderer.getClearAlpha(), ac = renderer.autoClear;
      renderer.setRenderTarget(rtCards);
      renderer.setClearColor(0x000000, 0); renderer.clear(true, false, false);
      renderer.autoClear = false; camera.layers.set(CARD_LAYER);
      renderer.render(holo, camera);
      camera.layers.mask = mask; renderer.autoClear = ac; renderer.setClearColor(cc, ca);
    }
    const p = present.uniforms;
    p.tA.value = rtHold.texture; p.tB.value = rtOut.texture; p.tCA.value = rtCardsHold.texture; p.tCB.value = rtCards.texture;
    p.uKA.value = cardsHeld ? 1 : 0; p.uKB.value = cardsUp ? f.uFade.value : 0;
    p.uMix.value = opts.mix ?? 1; p.uMode.value = opts.wipe ? 1 : 0;
    quad.material = present;
    renderer.setRenderTarget(null);
    renderer.render(qScene, qCam);
  }
  function hold() { [rtHold, rtOut] = [rtOut, rtHold]; [rtCardsHold, rtCards] = [rtCards, rtCardsHold]; [cardsHeld, cardsUp] = [cardsUp, cardsHeld]; }
  return { render, hold, air, fin, bloom, setSize, sceneInfo };
}
