import { readTokens } from '../core/tokens.js';

/**
 * ambience — a procedural weather bed, zero audio files.
 *
 * The graph is deliberately small: one looping pink-ish noise source feeding a
 * low-pass "rain body" and a band-pass "hiss", two sine partials for a neon
 * hum, scheduled pitched drips, and a rolling thunder burst triggered by the
 * `fx-lightning` window event. Everything lands on a compressor and one
 * StereoPanner follows the pointer.
 *
 * Autoplay is never assumed: the layer mounts a Sound pill, starts muted, and
 * only creates the AudioContext after a trusted click. `autoplay: true` opts
 * into starting on the next pointerdown anywhere, still after a gesture.
 */
const CSS = `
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
`;

export function createAmbience(engine, {
  rain = 0.7,
  hum = 0.35,
  drips = 0.5,
  volume = 0.6,
  wind = 0.35,
  thunder = 0.6,
  thunderOn = true,
  space = 0.3,
  panWidth = 1,
  brightness = 0.4,
  autoplay = false,
  host = null,
} = {}) {
  const tokens = readTokens();
  const warm = rgb(tokens.accent);
  const reduced = !!engine.reduceMotion;

  let ctx = null;
  let graph = null;
  let running = false;
  let disposed = false;
  let dripTimer = null;
  let pan = 0;
  let panTarget = 0;
  let lastThunder = 0;
  let windAmount = clamp(wind, 0, 1);
  let thunderAmount = clamp(thunder, 0, 1);
  let thunderEnabled = !!thunderOn;
  let spaceAmount = clamp(space, 0, 1);
  let brightAmount = clamp(brightness, 0, 1);

  const style = document.createElement('style');
  style.textContent = CSS;
  document.head.appendChild(style);

  const pill = document.createElement('button');
  pill.type = 'button';
  pill.className = 'fx-ambience-pill';
  pill.setAttribute('aria-pressed', 'false');
  pill.setAttribute('aria-label', 'Toggle ambience audio');
  pill.innerHTML =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<path d="M4 9v6h4l5 4V5L8 9H4z"/><path d="M16.5 8.5a5 5 0 0 1 0 7"/></svg>' +
    '<span>Sound</span>' +
    '<span aria-hidden="true" style="display:inline-flex;align-items:flex-end;gap:2px;height:10px">' +
    '<i class="fx-amb-bar"></i><i class="fx-amb-bar"></i><i class="fx-amb-bar"></i><i class="fx-amb-bar"></i></span>';
  pill.style.setProperty('--fx-warm', warm);
  (host || document.body).appendChild(pill);

  function makeNoise(seconds = 2) {
    const len = Math.floor(ctx.sampleRate * seconds);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      last = last * 0.985 + white * 0.015;
      d[i] = last * 3.2 + white * 0.18;
    }
    return buf;
  }

  function build() {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    ctx = new AC();
    const now = ctx.currentTime;

    const master = ctx.createGain();
    master.gain.setValueAtTime(0, now);
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -18;
    comp.knee.value = 20;
    comp.ratio.value = 4;
    comp.attack.value = 0.01;
    comp.release.value = 0.24;
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 1024;
    master.connect(comp);
    comp.connect(analyser);
    analyser.connect(ctx.destination);

    const noiseBuf = makeNoise(3);
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    src.loop = true;

    const body = ctx.createBiquadFilter();
    body.type = 'lowpass';
    body.frequency.value = 460;
    body.Q.value = 0.6;
    const bodyGain = ctx.createGain();
    bodyGain.gain.value = 0.5 * rain;
    src.connect(body);
    body.connect(bodyGain);
    bodyGain.connect(master);

    const hiss = ctx.createBiquadFilter();
    hiss.type = 'bandpass';
    hiss.frequency.value = 3100;
    hiss.Q.value = 0.9;
    const hissGain = ctx.createGain();
    hissGain.gain.value = 0.16 * rain;
    src.connect(hiss);
    hiss.connect(hissGain);
    hissGain.connect(master);

    // A slow breathing of the hiss keeps the bed from sounding like a file.
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.13;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 0.05 * rain * windAmount;
    lfo.connect(lfoGain);
    lfoGain.connect(hissGain.gain);

    const humGain = ctx.createGain();
    humGain.gain.value = 0.035 * hum;
    const humFilter = ctx.createBiquadFilter();
    humFilter.type = 'lowpass';
    humFilter.frequency.value = 700;
    [120, 240, 360].forEach((f, i) => {
      const o = ctx.createOscillator();
      o.type = i === 0 ? 'sine' : 'triangle';
      o.frequency.value = f;
      const g = ctx.createGain();
      g.gain.value = i === 0 ? 1 : 0.28 / (i + 1);
      o.connect(g);
      g.connect(humFilter);
      o.start(now);
    });
    humFilter.connect(humGain);
    humGain.connect(master);

    const panNode = ctx.createStereoPanner();
    panNode.pan.value = 0;
    panNode.connect(master);

    // Two-tap delay "room": short, dark, low feedback.
    const send = ctx.createGain();
    send.gain.value = 0.16 * hum * spaceAmount;
    const dl = ctx.createDelay(0.2);
    dl.delayTime.value = 0.043;
    const dr = ctx.createDelay(0.2);
    dr.delayTime.value = 0.061;
    const dlp = ctx.createBiquadFilter();
    dlp.type = 'lowpass';
    dlp.frequency.value = 1600;
    const fb = ctx.createGain();
    fb.gain.value = 0.18;
    const wet = ctx.createGain();
    wet.gain.value = 0.5;
    const merger = ctx.createChannelMerger(2);
    send.connect(dl);
    send.connect(dr);
    dl.connect(merger, 0, 0);
    dr.connect(merger, 0, 1);
    merger.connect(dlp);
    dlp.connect(wet);
    dlp.connect(fb);
    fb.connect(dl);
    fb.connect(dr);
    wet.connect(master);

    src.start(now);
    lfo.start(now);

    graph = { master, analyser, body, bodyGain, hiss, hissGain, humGain, panNode, send, src, lfo, noiseBuf, dl, dr, dlp, fb, wet, merger };
    master.gain.setTargetAtTime(volume, now, 0.35);

    dripTimer = setInterval(scheduleDrip, 900);
    return true;
  }

  function scheduleDrip() {
    if (!ctx || !graph || !running || drips <= 0.01) return;
    if (Math.random() > drips * 0.55) return;
    const t = ctx.currentTime + 0.02;
    const o = ctx.createOscillator();
    o.type = 'sine';
    const f0 = 900 + Math.random() * 1400;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(f0 * 0.32, t + 0.11);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.05 + Math.random() * 0.05, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
    const p = ctx.createStereoPanner();
    p.pan.setValueAtTime((Math.random() * 2 - 1) * 0.85, t);
    o.connect(g);
    g.connect(p);
    p.connect(graph.master);
    o.start(t);
    o.stop(t + 0.24);
  }

  function thunder() {
    if (!ctx || !graph || !running || disposed || !thunderEnabled || thunderAmount <= 0.01) return;
    const now = ctx.currentTime;
    if (now - lastThunder < 1.8) return;
    lastThunder = now;
    const dur = 2.4 + Math.random() * 1.4;
    const src = ctx.createBufferSource();
    src.buffer = graph.noiseBuf;
    src.loop = true;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(520, now);
    lp.frequency.exponentialRampToValueAtTime(70, now + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, now);
    g.gain.linearRampToValueAtTime(0.55 * thunderAmount, now + 0.06);
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    const p = ctx.createStereoPanner();
    p.pan.setValueAtTime(pan, now);
    src.connect(lp);
    lp.connect(g);
    g.connect(p);
    p.connect(graph.master);
    src.start(now);
    src.stop(now + dur + 0.1);
  }

  async function start() {
    if (disposed) return false;
    if (!ctx) {
      if (!build()) return false;
    }
    try {
      await ctx.resume();
    } catch {}
    running = ctx.state === 'running';
    sync();
    return running;
  }

  function stop() {
    running = false;
    if (graph) graph.master.gain.setTargetAtTime(0, ctx.currentTime, 0.08);
    sync();
  }

  function toggle() {
    if (running) stop();
    else start();
  }

  function sync() {
    pill.setAttribute('aria-pressed', running ? 'true' : 'false');
    pill.setAttribute('aria-label', running ? 'Mute ambience audio' : 'Play ambience audio');
    pill.querySelector('span').textContent = running ? 'Sound on' : 'Sound';
  }

  const onPointerMove = (e) => {
    panTarget = (e.clientX / Math.max(1, innerWidth) - 0.5) * 1.6 * panWidth;
  };
  const onLightning = () => {
    if (engine.reduceMotion) return;
    thunder();
  };
  const onFirstGesture = () => {
    if (!running) start();
    removeGesture();
  };
  const removeGesture = () => {
    window.removeEventListener('pointerdown', onFirstGesture, true);
    window.removeEventListener('keydown', onFirstGesture, true);
  };

  window.addEventListener('pointermove', onPointerMove, { passive: true });
  window.addEventListener('fx-lightning', onLightning);
  if (autoplay) {
    window.addEventListener('pointerdown', onFirstGesture, true);
    window.addEventListener('keydown', onFirstGesture, true);
  }
  pill.addEventListener('click', (e) => {
    e.stopPropagation();
    toggle();
  });

  sync();

  const layer = {
    name: 'ambience',
    label: 'Procedural ambience',
    enabled: true,
    start,
    stop,
    toggle,
    state() {
      if (!ctx) return { running: false, context: 'none', level: 0 };
      let level = 0;
      if (graph) {
        const arr = new Float32Array(graph.analyser.fftSize);
        graph.analyser.getFloatTimeDomainData(arr);
        let sum = 0;
        for (let i = 0; i < arr.length; i++) sum += arr[i] * arr[i];
        level = Math.sqrt(sum / arr.length);
      }
      return { running, context: ctx.state, level };
    },
    update(dt) {
      if (!ctx || !graph) return;
      pan += (panTarget - pan) * Math.min(1, dt * 2.2);
      graph.panNode.pan.setTargetAtTime(pan, ctx.currentTime, 0.08);
      graph.hissGain.gain.setTargetAtTime(0.16 * rain * (0.55 + 0.9 * brightAmount), ctx.currentTime, 0.2);
      graph.bodyGain.gain.setTargetAtTime(0.5 * rain * (1.25 - 0.45 * brightAmount), ctx.currentTime, 0.2);
      graph.humGain.gain.setTargetAtTime(0.035 * hum, ctx.currentTime, 0.2);
      graph.master.gain.setTargetAtTime(running ? volume : 0, ctx.currentTime, 0.12);
      if (graph.send) graph.send.gain.setTargetAtTime(0.16 * hum * spaceAmount, ctx.currentTime, 0.2);
    },
    setRain(v) { rain = clamp(v, 0, 1.5); },
    setHum(v) { hum = clamp(v, 0, 1.2); },
    setDrips(v) { drips = clamp(v, 0, 1); },
    setVolume(v) { volume = clamp(v, 0, 1); },
    setWind(v) { windAmount = clamp(v, 0, 1); },
    setThunder(v) { thunderAmount = clamp(v, 0, 1); },
    setThunderOn(v) { thunderEnabled = !!v; },
    setSpace(v) { spaceAmount = clamp(v, 0, 1); },
    setPan(v) { panWidth = clamp(v, 0, 1); },
    setBrightness(v) { brightAmount = clamp(v, 0, 1); },
    setEnabled(v) {
      layer.enabled = v;
      if (!v) stop();
      pill.style.display = v ? '' : 'none';
    },
    destroy() {
      disposed = true;
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('fx-lightning', onLightning);
      removeGesture();
      if (dripTimer) clearInterval(dripTimer);
      pill.remove();
      style.remove();
      if (ctx) {
        try { if (graph && graph.src) graph.src.stop(); } catch {}
        try { if (graph && graph.lfo) graph.lfo.stop(); } catch {}
        ctx.close().catch(() => {});
      }
      ctx = null;
      graph = null;
    },
  };

  return layer;
}

function clamp(v, lo, hi) {
  return Math.min(hi, Math.max(lo, Number(v) || 0));
}

function rgb(c) {
  const k = (v) => Math.round(Math.max(0, Math.min(1, v)) * 255);
  return `rgb(${k(c[0])}, ${k(c[1])}, ${k(c[2])})`;
}
