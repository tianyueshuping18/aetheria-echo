// js/audio.js — Aetheria Echo · 纯 WebAudio 程序化音频（零外部资源、零依赖）
// init() 绝不创建 AudioContext；首次 resume()/play() 才创建。无手势时一切调用静默返回，不 throw。

const SETTINGS_KEY = 'aetheria-echo.audio';
const LOOKAHEAD = 0.2; // 秒，update() 调度提前量
const XFADE = 1.2;     // 秒，音乐交叉淡入淡出
const MAX_VOICES = 48;
const VOL_DEFAULT = { master: 1, music: 0.5, sfx: 0.7 };

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const hz = (m) => 440 * Math.pow(2, (m - 69) / 12);

function rng32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ── 合成原语 ──────────────────────────────────────────────
let NOISE = null;
function noiseBuffer(c) {
  if (NOISE && NOISE.sampleRate === c.sampleRate) return NOISE;
  const n = Math.floor(c.sampleRate * 1.5);
  const b = c.createBuffer(1, n, c.sampleRate);
  const d = b.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
  NOISE = b;
  return b;
}

function env(p, t, a, dur, peak) {
  const atk = Math.max(0.001, Math.min(a, dur * 0.8));
  p.setValueAtTime(0.0001, t);
  p.linearRampToValueAtTime(Math.max(0.0002, peak), t + atk);
  p.exponentialRampToValueAtTime(0.0001, t + atk + Math.max(0.02, dur - atk));
}

function hold(p, now) {
  try {
    if (p.cancelAndHoldAtTime) p.cancelAndHoldAtTime(now);
    else { const v = p.value; p.cancelScheduledValues(now); p.setValueAtTime(v, now); }
  } catch (e) { /* noop */ }
}

function nz(c, out, t, dur, o = {}) {
  const s = c.createBufferSource();
  s.buffer = noiseBuffer(c); s.loop = true; s.playbackRate.value = o.rate || 1;
  const f = c.createBiquadFilter();
  f.type = o.type || 'bandpass'; f.Q.value = o.q ?? 1;
  f.frequency.setValueAtTime(Math.max(20, o.f0 || 1200), t);
  if (o.f1) f.frequency.exponentialRampToValueAtTime(Math.max(20, o.f1), t + dur);
  const g = c.createGain();
  env(g.gain, t, o.a ?? 0.004, dur, o.peak ?? 0.25);
  s.connect(f); f.connect(g); g.connect(out); s.start(t); s.stop(t + dur + 0.02);
  s.__end = t + dur + 0.02;
  return s;
}

function os(c, out, t, dur, o = {}) {
  const s = c.createOscillator();
  s.type = o.type || 'sine';
  s.frequency.setValueAtTime(Math.max(20, o.f0 || 440), t);
  if (o.f1) s.frequency.exponentialRampToValueAtTime(Math.max(20, o.f1), t + dur);
  if (o.detune) s.detune.setValueAtTime(o.detune, t);
  let tail = s;
  if (o.lp) {
    const f = c.createBiquadFilter();
    f.type = o.ftype || 'lowpass'; f.frequency.setValueAtTime(Math.max(20, o.lp), t);
    f.Q.value = o.q ?? 0.7; tail.connect(f); tail = f;
  }
  const g = c.createGain();
  env(g.gain, t, o.a ?? 0.005, dur, o.peak ?? 0.2);
  tail.connect(g); g.connect(out); s.start(t); s.stop(t + dur + 0.02);
  s.__end = t + dur + 0.02;
  return s;
}

function fm(c, out, t, dur, o = {}) {
  const f0 = Math.max(20, o.f0 || 220);
  const car = c.createOscillator(); car.frequency.setValueAtTime(f0, t);
  const mod = c.createOscillator(); mod.frequency.setValueAtTime(f0 * (o.ratio || 2), t);
  const mg = c.createGain(); mg.gain.setValueAtTime(o.index ?? f0 * 2, t);
  mod.connect(mg); mg.connect(car.frequency);
  const g = c.createGain(); env(g.gain, t, 0.004, dur, o.peak ?? 0.16);
  car.connect(g); g.connect(out); car.start(t); mod.start(t);
  car.stop(t + dur + 0.02); mod.stop(t + dur + 0.02);
  car.__end = t + dur + 0.02;
  return car;
}

function arp(c, out, t, notes, gap, dur, type, peak, k = 1) {
  return notes.map((m, i) => os(c, out, t + i * gap, dur, { type, f0: hz(m) * k, peak }));
}

// ── SFX 表：30 个，每个 0.08–0.8s；k = opts.pitch ─────────
const SFX = {
  sword(c, o, t, k) { return [ nz(c, o, t, 0.14, { f0: 2000 * k, f1: 700 * k, q: 1.1, peak: 0.3 }),
    os(c, o, t, 0.1, { type: 'sawtooth', f0: 540 * k, f1: 250 * k, peak: 0.07, lp: 1600 }) ]; },
  swordHeavy(c, o, t, k) { return [ nz(c, o, t, 0.34, { type: 'lowpass', f0: 1400, f1: 160, peak: 0.42 }),
    os(c, o, t, 0.3, { f0: 130 * k, f1: 44, peak: 0.3 }),
    nz(c, o, t + 0.02, 0.08, { f0: 2400 * k, f1: 1200 * k, peak: 0.16 }) ]; },
  hit(c, o, t, k) { return [ nz(c, o, t, 0.09, { type: 'lowpass', f0: 900, f1: 300, peak: 0.34 }),
    os(c, o, t, 0.12, { f0: 190 * k, f1: 62, peak: 0.36 }),
    os(c, o, t, 0.06, { type: 'square', f0: 420 * k, f1: 200 * k, peak: 0.05, lp: 1200 }) ]; },
  hitCrit(c, o, t, k) { return [ nz(c, o, t, 0.07, { type: 'highpass', f0: 2600, f1: 4800, peak: 0.22 }),
    fm(c, o, t, 0.18, { f0: 260 * k, ratio: 3.01, index: 700, peak: 0.12 }),
    os(c, o, t, 0.18, { type: 'triangle', f0: 1560 * k, f1: 1180 * k, peak: 0.1 }),
    os(c, o, t, 0.1, { f0: 210 * k, f1: 70, peak: 0.3 }) ]; },
  cast(c, o, t, k) { return [ os(c, o, t, 0.42, { type: 'triangle', f0: 300 * k, f1: 920 * k, peak: 0.13, lp: 3200, a: 0.03 }),
    os(c, o, t + 0.06, 0.34, { f0: 452 * k, f1: 1360 * k, peak: 0.07, a: 0.04 }),
    nz(c, o, t, 0.4, { type: 'highpass', f0: 1200, f1: 4200, peak: 0.05, a: 0.14 }) ]; },
  burst(c, o, t, k) { return [ os(c, o, t, 0.6, { f0: 95 * k, f1: 28, peak: 0.38 }),
    nz(c, o, t, 0.55, { type: 'lowpass', f0: 1600, f1: 120, peak: 0.34 }),
    nz(c, o, t, 0.2, { type: 'highpass', f0: 3000, f1: 6000, peak: 0.15 }),
    os(c, o, t, 0.45, { type: 'sawtooth', f0: 220 * k, f1: 60, peak: 0.09, lp: 800 }) ]; },
  arrow(c, o, t, k) { return [ nz(c, o, t, 0.2, { f0: 3200 * k, f1: 1100 * k, q: 1.4, peak: 0.22 }),
    os(c, o, t, 0.12, { type: 'triangle', f0: 700 * k, f1: 280 * k, peak: 0.12, lp: 2500 }) ]; },
  explosion(c, o, t, k) { return [ nz(c, o, t, 0.7, { type: 'lowpass', f0: 2200, f1: 60, peak: 0.45 }),
    os(c, o, t, 0.65, { f0: 72 * k, f1: 24, peak: 0.4 }),
    nz(c, o, t, 0.12, { type: 'highpass', f0: 3200, f1: 7000, peak: 0.2 }),
    nz(c, o, t + 0.15, 0.5, { type: 'lowpass', f0: 500, f1: 90, peak: 0.18 }) ]; },
  heal(c, o, t, k) { return [ ...arp(c, o, t, [523.25, 659.25, 783.99, 1046.5], 0.075, 0.45, 'sine', 0.09, k),
    os(c, o, t, 0.5, { type: 'triangle', f0: 261.63 * k, peak: 0.06, a: 0.12 }) ]; },
  pickup(c, o, t, k) { return arp(c, o, t, [880, 1174.66], 0.05, 0.12, 'triangle', 0.1, k); },
  coin(c, o, t, k) { return arp(c, o, t, [987.77, 1318.51], 0.06, 0.18, 'square', 0.07, k); },
  chest(c, o, t, k) { return [ os(c, o, t, 0.18, { f0: 90 * k, f1: 58, peak: 0.3 }),
    ...arp(c, o, t + 0.06, [392, 493.88, 587.33, 783.99], 0.07, 0.3, 'triangle', 0.07, k),
    nz(c, o, t, 0.2, { f0: 900 * k, f1: 400, q: 2, peak: 0.08 }) ]; },
  levelup(c, o, t, k) { return [ ...arp(c, o, t, [587.33, 739.99, 880, 1174.66, 1479.98], 0.07, 0.5, 'triangle', 0.1, k),
    ...[293.66, 440, 587.33].map((f) => os(c, o, t + 0.15, 0.6, { f0: f * k, peak: 0.05, a: 0.15 })) ]; },
  uiClick(c, o, t, k) { return [ os(c, o, t, 0.07, { type: 'square', f0: 1400 * k, f1: 900, peak: 0.08, lp: 3200 }),
    nz(c, o, t, 0.04, { type: 'highpass', f0: 3000, peak: 0.04 }) ]; },
  uiHover(c, o, t, k) { return [ os(c, o, t, 0.06, { f0: 1900 * k, f1: 1700, peak: 0.045, a: 0.004 }),
    nz(c, o, t, 0.04, { type: 'highpass', f0: 4000, peak: 0.022 }) ]; },
  switch(c, o, t, k) { return [ nz(c, o, t, 0.26, { f0: 500, f1: 2600, q: 2, peak: 0.18 }),
    os(c, o, t + 0.04, 0.14, { type: 'triangle', f0: 660 * k, peak: 0.07 }),
    os(c, o, t + 0.12, 0.16, { type: 'triangle', f0: 990 * k, peak: 0.06 }) ]; },
  glide(c, o, t, k) { return [ nz(c, o, t, 0.55, { f0: 700 * k, f1: 1500 * k, q: 0.8, peak: 0.1, a: 0.2 }),
    os(c, o, t, 0.5, { f0: 220 * k, f1: 330 * k, peak: 0.035, a: 0.12 }) ]; },
  land(c, o, t, k) { return [ os(c, o, t, 0.18, { f0: 140 * k, f1: 48, peak: 0.35 }),
    nz(c, o, t, 0.14, { type: 'lowpass', f0: 600, f1: 200, peak: 0.2 }) ]; },
  step(c, o, t, k) { return [ nz(c, o, t, 0.07, { type: 'lowpass', f0: 700 * k, f1: 300, peak: 0.12 }),
    os(c, o, t, 0.06, { f0: 90 * k, peak: 0.08 }) ]; },
  water(c, o, t, k) { return [ nz(c, o, t, 0.26, { f0: 1200 * k, f1: 350, q: 1.2, peak: 0.2 }),
    os(c, o, t, 0.2, { f0: 700 * k, f1: 250, peak: 0.08 }),
    nz(c, o, t + 0.02, 0.1, { type: 'highpass', f0: 3000, peak: 0.06 }) ]; },
  enemyHurt(c, o, t, k) { return [ os(c, o, t, 0.12, { type: 'sawtooth', f0: 330 * k, f1: 170 * k, peak: 0.16, lp: 1400 }),
    nz(c, o, t, 0.08, { f0: 1100 * k, f1: 600, q: 1.5, peak: 0.12 }) ]; },
  enemyDie(c, o, t, k) { return [ os(c, o, t, 0.4, { type: 'sawtooth', f0: 420 * k, f1: 70, peak: 0.18, lp: 1800 }),
    nz(c, o, t, 0.35, { type: 'lowpass', f0: 900, f1: 150, peak: 0.18 }),
    os(c, o, t, 0.4, { f0: 60 * k, peak: 0.2 }) ]; },
  shield(c, o, t, k) { return [ os(c, o, t, 0.4, { type: 'triangle', f0: 220 * k, peak: 0.08, a: 0.08 }),
    os(c, o, t, 0.35, { type: 'triangle', f0: 330 * k, peak: 0.06, a: 0.1 }),
    nz(c, o, t, 0.25, { type: 'highpass', f0: 2200, peak: 0.05, a: 0.05 }) ]; },
  freeze(c, o, t, k) { return [ ...arp(c, o, t, [2093, 2637, 3136], 0.05, 0.3, 'triangle', 0.055, k),
    nz(c, o, t, 0.4, { type: 'highpass', f0: 5000, f1: 3000, peak: 0.07, a: 0.1 }),
    os(c, o, t, 0.3, { f0: 1200 * k, f1: 600, peak: 0.05 }) ]; },
  burn(c, o, t, k) { return [ nz(c, o, t, 0.35, { type: 'lowpass', f0: 900, f1: 300, peak: 0.16 }),
    nz(c, o, t + 0.05, 0.18, { f0: 2000 * k, f1: 800, q: 2, peak: 0.07 }),
    os(c, o, t, 0.3, { type: 'sawtooth', f0: 120 * k, peak: 0.05, lp: 500 }) ]; },
  thunder(c, o, t, k) { return [ nz(c, o, t, 0.12, { type: 'highpass', f0: 3000, f1: 7000, peak: 0.25 }),
    nz(c, o, t + 0.04, 0.7, { type: 'lowpass', f0: 4000, f1: 70, peak: 0.45 }),
    os(c, o, t + 0.04, 0.65, { f0: 55 * k, f1: 30, peak: 0.35 }),
    nz(c, o, t + 0.2, 0.5, { type: 'lowpass', f0: 500, f1: 80, peak: 0.2 }) ]; },
  wind(c, o, t, k) { return [ nz(c, o, t, 0.6, { f0: 500 * k, f1: 1200 * k, q: 0.7, peak: 0.1, a: 0.25 }),
    nz(c, o, t, 0.5, { f0: 1500 * k, f1: 900, q: 0.9, peak: 0.05, a: 0.3 }) ]; },
  boss(c, o, t, k) { return [ os(c, o, t, 0.7, { type: 'sawtooth', f0: 55 * k, peak: 0.16, a: 0.15, lp: 300 }),
    os(c, o, t, 0.7, { type: 'sawtooth', f0: 82.5 * k, peak: 0.1, a: 0.2, lp: 420 }),
    os(c, o, t, 0.7, { f0: 41 * k, peak: 0.24, a: 0.1 }),
    nz(c, o, t, 0.5, { type: 'lowpass', f0: 220, f1: 120, peak: 0.08, a: 0.15 }) ]; },
  wish(c, o, t, k) { return [ ...arp(c, o, t, [1174.66, 1479.98, 1760, 2349.32, 2959.96], 0.06, 0.5, 'triangle', 0.055, k),
    ...[587.33, 880, 1174.66].map((f) => os(c, o, t + 0.1, 0.65, { f0: f * k, peak: 0.04, a: 0.2 })) ]; },
  death(c, o, t, k) { return [ os(c, o, t, 0.7, { type: 'sawtooth', f0: 300 * k, f1: 80, peak: 0.14, lp: 900 }),
    os(c, o, t, 0.6, { type: 'triangle', f0: 440 * k, f1: 110, peak: 0.07 }),
    os(c, o, t, 0.7, { f0: 55 * k, peak: 0.2 }),
    nz(c, o, t, 0.6, { type: 'lowpass', f0: 500, f1: 100, peak: 0.12 }) ]; },
};

// ── 程序化音乐 ────────────────────────────────────────────
const MOODS = {
  explore: { bpm: 84, bars: 16, root: 62, scale: [0, 2, 4, 7, 9], prog: [0, 0, 2, 3, 4, 2, 0, 4, 0, 3, 2, 4, 1, 0, 2, 4], density: 0.46 },
  battle: { bpm: 132, bars: 8, root: 57, scale: [0, 3, 5, 7, 10], prog: [0, 0, 2, 3, 0, 4, 3, 2], density: 0.72, drums: 1 },
  boss: { bpm: 96, bars: 8, root: 57, scale: [0, 3, 5, 7, 10], prog: [0, 1, 0, 3, 0, 4, 2, 1], density: 0.5, drums: 1, drone: 1 },
  menu: { bpm: 72, bars: 8, root: 62, scale: [0, 2, 4, 7, 9], prog: [0, 4, 2, 0, 3, 4, 0, 0], density: 0.32 },
  night: { bpm: 60, bars: 12, root: 57, scale: [0, 3, 5, 7, 10], prog: [0, 3, 0, 2, 4, 3, 0, 2, 0, 3, 4, 2], density: 0.26 },
};
const MOOD_NAMES = new Set(Object.keys(MOODS));

function midiOf(cfg, deg, oct) {
  const n = cfg.scale.length;
  return cfg.root + 12 * (oct + Math.floor(deg / n)) + cfg.scale[((deg % n) + n) % n];
}

// 生成 8–16 小节事件表；循环时逐小节复读 → 无缝。
function buildLoop(cfg) {
  const rng = rng32(0x51f3a7 ^ (cfg.bpm * 7919) ^ (cfg.bars * 104729));
  const bars = [];
  for (let b = 0; b < cfg.bars; b++) {
    const d0 = cfg.prog[b % cfg.prog.length];
    const ev = [{ k: 'pad', t: 0, d: [d0, d0 + 2, d0 + 4], len: 4, v: 0.55 }];
    for (let beat = 0; beat < 4; beat++) {
      if (beat % 2 === 0 || rng() < 0.3) ev.push({ k: 'bass', t: beat, d: beat === 2 ? d0 + 2 : d0, len: 0.9, v: 0.6 + rng() * 0.25 });
    }
    for (let s = 0; s < 8; s++) {
      if (rng() > cfg.density) continue;
      ev.push({ k: 'pluck', t: s * 0.5, d: d0 + ((rng() * cfg.scale.length) | 0), len: 0.7, v: 0.4 + rng() * 0.5 });
    }
    if (cfg.drums) {
      ev.push({ k: 'kick', t: 0, v: 0.9 }, { k: 'kick', t: 2, v: 0.65 });
      if (rng() < 0.5) ev.push({ k: 'kick', t: 2.75, v: 0.35 });
      for (let s = 1; s < 8; s += 2) if (rng() < 0.55) ev.push({ k: 'hat', t: s * 0.5, v: 0.5 });
    }
    bars.push(ev);
  }
  return bars;
}

function mpluck(c, out, t, m, dur, v) {
  const o = c.createOscillator(), g = c.createGain(), len = Math.max(0.12, dur);
  o.type = 'triangle'; o.frequency.setValueAtTime(hz(m), t);
  g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.22 * v, t + 0.006);
  g.gain.exponentialRampToValueAtTime(0.0001, t + len);
  o.connect(g); g.connect(out); o.start(t); o.stop(t + len + 0.02);
  o.onended = () => { try { o.disconnect(); g.disconnect(); } catch (e) { /* noop */ } };
}

function mpad(c, out, t, midis, dur, v) {
  const g = c.createGain(), peak = 0.05 * v;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(peak, t + Math.min(1.1, dur * 0.35));
  g.gain.setValueAtTime(peak, t + Math.max(1.2, dur - 0.35));
  g.gain.linearRampToValueAtTime(0.0001, t + dur);
  const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 760; f.Q.value = 0.6;
  f.connect(g); g.connect(out);
  for (const m of midis) for (const det of [-6, 5]) {
    const o = c.createOscillator();
    o.type = 'sawtooth'; o.frequency.setValueAtTime(hz(m), t); o.detune.value = det;
    o.connect(f); o.start(t); o.stop(t + dur + 0.05);
    o.onended = () => { try { o.disconnect(); f.disconnect(); g.disconnect(); } catch (e) { /* noop */ } };
  }
}

function mbass(c, out, t, m, dur, v) {
  const o = c.createOscillator(), f = c.createBiquadFilter(), g = c.createGain();
  o.type = 'triangle'; o.frequency.setValueAtTime(hz(m), t);
  f.type = 'lowpass'; f.frequency.value = 420; f.Q.value = 0.7;
  env(g.gain, t, 0.01, Math.max(0.18, dur), 0.3 * v);
  o.connect(f); f.connect(g); g.connect(out); o.start(t); o.stop(t + dur + 0.02);
  o.onended = () => { try { o.disconnect(); f.disconnect(); g.disconnect(); } catch (e) { /* noop */ } };
}

function mkick(c, out, t, v) {
  const o = c.createOscillator(), g = c.createGain();
  o.type = 'sine'; o.frequency.setValueAtTime(130, t); o.frequency.exponentialRampToValueAtTime(44, t + 0.14);
  env(g.gain, t, 0.003, 0.16, 0.5 * v);
  o.connect(g); g.connect(out); o.start(t); o.stop(t + 0.18);
  o.onended = () => { try { o.disconnect(); g.disconnect(); } catch (e) { /* noop */ } };
}

function mhat(c, out, t, v) {
  const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
  s.buffer = noiseBuffer(c); s.loop = true;
  f.type = 'highpass'; f.frequency.value = 7000;
  env(g.gain, t, 0.002, 0.045, 0.09 * v);
  s.connect(f); f.connect(g); g.connect(out); s.start(t); s.stop(t + 0.07);
  s.onended = () => { try { s.disconnect(); f.disconnect(); g.disconnect(); } catch (e) { /* noop */ } };
}

// ── 引擎状态与内部逻辑 ────────────────────────────────────
let ctx = null, master = null, musicBus = null, sfxBus = null;
let vol = { master: VOL_DEFAULT.master, music: VOL_DEFAULT.music, sfx: VOL_DEFAULT.sfx };
let muted = false, inited = false, hidden = false, onVis = null;
let track = null, retired = [], voices = [], want = 'none';

function ensureCtx() {
  if (ctx) return ctx;
  try {
    const W = typeof window !== 'undefined' ? window : null;
    const AC = W && (W.AudioContext || W.webkitAudioContext);
    if (!AC) return null;
    let c;
    try { c = new AC({ latencyHint: 'interactive' }); }
    catch (e) { c = new AC(); }
    NOISE = null;
    master = c.createGain(); master.gain.value = muted ? 0 : vol.master;
    const comp = c.createDynamicsCompressor();
    comp.threshold.value = -18; comp.knee.value = 12; comp.ratio.value = 3.5;
    comp.attack.value = 0.003; comp.release.value = 0.25;
    master.connect(comp); comp.connect(c.destination);
    musicBus = c.createGain(); musicBus.gain.value = vol.music; musicBus.connect(master);
    sfxBus = c.createGain(); sfxBus.gain.value = vol.sfx; sfxBus.connect(master);
    ctx = c;
    return c;
  } catch (e) { return null; }
}

function releaseVoice(rec) {
  const i = voices.indexOf(rec);
  if (i >= 0) voices.splice(i, 1);
  try { rec.out.disconnect(); } catch (e) { /* noop */ }
}

function pruneVoices(now) {
  for (let i = voices.length - 1; i >= 0; i--) if (voices[i].end <= now) releaseVoice(voices[i]);
}

function pruneRetired(now) {
  for (let i = retired.length - 1; i >= 0; i--) {
    if (retired[i].end <= now) {
      try { retired[i].g.disconnect(); } catch (e) { /* noop */ }
      retired.splice(i, 1);
    }
  }
}

function startDrone(tr) {
  const now = ctx.currentTime, f0 = hz(tr.cfg.root - 24);
  const dg = ctx.createGain();
  dg.gain.setValueAtTime(0.0001, now); dg.gain.linearRampToValueAtTime(0.09, now + 2.2);
  dg.connect(tr.g);
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 240; lp.Q.value = 0.5;
  lp.connect(dg);
  tr.drone = [];
  for (const [freq, type, amp, det] of [[f0, 'sawtooth', 0.5, 0], [f0 * 1.4983, 'sawtooth', 0.32, 6], [f0 * 0.5, 'sine', 0.9, 0]]) {
    const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(freq, now); o.detune.value = det;
    const og = ctx.createGain(); og.gain.value = amp;
    o.connect(og); og.connect(lp); o.start(now);
    tr.drone.push(o);
  }
}

function startMood(mood) {
  const cfg = MOODS[mood], now = ctx.currentTime;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, now); g.gain.linearRampToValueAtTime(1, now + XFADE); g.connect(musicBus);
  const tr = { mood, cfg, g, bars: buildLoop(cfg), bar: 0, next: now + 0.12, dur: 240 / cfg.bpm, drone: null };
  if (cfg.drone) startDrone(tr);
  track = tr;
}

function retire(tr) {
  try {
    const now = ctx.currentTime, p = tr.g.gain;
    hold(p, now); p.linearRampToValueAtTime(0.0001, now + XFADE);
    if (tr.drone) for (const o of tr.drone) { try { o.stop(now + XFADE + 0.05); } catch (e) { /* noop */ } }
    retired.push({ g: tr.g, end: now + XFADE + 0.25 });
  } catch (e) { /* noop */ }
}

function scheduleBar(tr) {
  const cfg = tr.cfg, spb = 60 / cfg.bpm, t0 = tr.next;
  for (const e of tr.bars[tr.bar]) {
    const t = t0 + e.t * spb;
    if (e.k === 'pluck') mpluck(ctx, tr.g, t, midiOf(cfg, e.d, 0), Math.min(0.9, Math.max(0.15, e.len * spb)), e.v);
    else if (e.k === 'pad') mpad(ctx, tr.g, t, e.d.map((d) => midiOf(cfg, d, -1)), Math.max(0.4, e.len * spb - 0.05), e.v);
    else if (e.k === 'bass') mbass(ctx, tr.g, t, midiOf(cfg, e.d, -2), Math.max(0.2, e.len * spb * 0.7), e.v);
    else if (e.k === 'kick') mkick(ctx, tr.g, t, e.v);
    else if (e.k === 'hat') mhat(ctx, tr.g, t, e.v);
  }
  tr.bar = (tr.bar + 1) % cfg.bars;
  tr.next = t0 + tr.dur;
}

function pump() {
  if (!ctx || ctx.state !== 'running') return;
  if (!track && MOOD_NAMES.has(want)) startMood(want);
}

function saveSettings() {
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(SETTINGS_KEY, JSON.stringify({ master: vol.master, music: vol.music, sfx: vol.sfx, muted }));
  } catch (e) { /* noop */ }
}

// ── 对外 API ──────────────────────────────────────────────
function init() {
  try {
    if (inited) return audio;
    inited = true;
    try {
      const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(SETTINGS_KEY) : null;
      if (raw) {
        const s = JSON.parse(raw);
        if (typeof s.master === 'number') vol.master = clamp(s.master, 0, 1);
        if (typeof s.music === 'number') vol.music = clamp(s.music, 0, 1);
        if (typeof s.sfx === 'number') vol.sfx = clamp(s.sfx, 0, 1);
        if (typeof s.muted === 'boolean') muted = s.muted;
      }
    } catch (e) { /* 存档损坏 → 默认值 */ }
    if (ctx && master) {
      master.gain.value = muted ? 0 : vol.master;
      musicBus.gain.value = vol.music;
      sfxBus.gain.value = vol.sfx;
    }
    if (typeof document !== 'undefined' && document.addEventListener) {
      hidden = !!document.hidden;
      onVis = () => {
        try {
          hidden = !!(document.hidden || document.visibilityState === 'hidden');
          if (!hidden && ctx && ctx.state === 'running' && track) track.next = Math.max(track.next, ctx.currentTime + 0.05);
        } catch (e) { /* noop */ }
      };
      document.addEventListener('visibilitychange', onVis);
    }
  } catch (e) { /* noop */ }
  return audio;
}

function resume() {
  try {
    const c = ensureCtx();
    if (!c) return Promise.resolve(false);
    if (c.state === 'running') { pump(); return Promise.resolve(true); }
    return Promise.resolve(c.resume()).then(() => { pump(); return c.state === 'running'; }).catch(() => false);
  } catch (e) { return Promise.resolve(false); }
}

function setVolume(kind, v) {
  try {
    const key = kind === 'music' || kind === 'sfx' ? kind : 'master';
    const val = Number(v);
    if (!isFinite(val)) return audio;
    vol[key] = clamp(val, 0, 1);
    const bus = key === 'music' ? musicBus : key === 'sfx' ? sfxBus : master;
    if (bus && ctx) {
      const now = ctx.currentTime;
      hold(bus.gain, now);
      try { bus.gain.setTargetAtTime(key === 'master' && muted ? 0 : vol[key], now, 0.03); } catch (e) { /* noop */ }
    }
    saveSettings();
  } catch (e) { /* noop */ }
  return audio;
}

function setMuted(v) {
  try {
    muted = !!v;
    if (master && ctx) {
      const now = ctx.currentTime;
      hold(master.gain, now);
      try { master.gain.setTargetAtTime(muted ? 0 : vol.master, now, 0.02); } catch (e) { /* noop */ }
    }
    saveSettings();
  } catch (e) { /* noop */ }
  return audio;
}

function play(name, opts) {
  try {
    const c = ensureCtx();
    if (!c) return audio;
    if (c.state !== 'running') { resume(); return audio; }
    pump();
    const fn = Object.prototype.hasOwnProperty.call(SFX, name) ? SFX[name] : null;
    if (typeof fn !== 'function') return audio;
    const o = opts || {};
    const k = clamp(Number(o.pitch) || 1, 0.5, 2);
    const gv = Number(o.volume);
    const t = c.currentTime + 0.004;
    const out = c.createGain();
    out.gain.value = isFinite(gv) ? clamp(gv, 0, 2) : 1;
    let tail = out;
    if (o.pan && typeof c.createStereoPanner === 'function') {
      const p = c.createStereoPanner();
      p.pan.value = clamp(Number(o.pan) || 0, -1, 1);
      out.connect(p); tail = p;
    }
    tail.connect(sfxBus);
    let srcs;
    try { srcs = fn(c, out, t, k) || []; }
    catch (e) { try { out.disconnect(); } catch (e2) { /* noop */ } return audio; }
    let end = t + 0.15, longest = null;
    for (const s of srcs) if (s && typeof s.__end === 'number' && s.__end > end) { end = s.__end; longest = s; }
    end = Math.min(end, t + 0.85);
    const rec = { out, end };
    voices.push(rec);
    if (longest) longest.onended = () => releaseVoice(rec);
    if (voices.length > MAX_VOICES) releaseVoice(voices[0]);
  } catch (e) { /* noop */ }
  return audio;
}

function music(mood) {
  try {
    if (mood !== 'none' && !MOOD_NAMES.has(mood)) return audio;
    want = mood;
    if (!ctx || ctx.state !== 'running') return audio;
    if (mood === 'none') {
      if (track) { retire(track); track = null; }
      return audio;
    }
    if (track && track.mood === mood) return audio;
    if (track) { retire(track); track = null; }
    startMood(mood);
  } catch (e) { /* noop */ }
  return audio;
}

function update(dt) {
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    pruneVoices(now);
    pruneRetired(now);
    if (hidden || ctx.state !== 'running' || !track) return;
    if (track.next < now - 0.5) track.next = now + 0.05;
    let guard = 0;
    while (track.next < now + LOOKAHEAD && guard++ < 16) scheduleBar(track);
  } catch (e) { /* noop */ }
}

function dispose() {
  try {
    for (const rec of voices.splice(0)) { try { rec.out.disconnect(); } catch (e) { /* noop */ } }
    if (track) {
      if (track.drone) for (const o of track.drone) { try { o.stop(); } catch (e) { /* noop */ } }
      try { track.g.disconnect(); } catch (e) { /* noop */ }
      track = null;
    }
    for (const r of retired.splice(0)) { try { r.g.disconnect(); } catch (e) { /* noop */ } }
    if (onVis && typeof document !== 'undefined') {
      try { document.removeEventListener('visibilitychange', onVis); } catch (e) { /* noop */ }
    }
    onVis = null;
    if (ctx) {
      const c = ctx;
      ctx = null; master = musicBus = sfxBus = null;
      try { c.close().catch(() => {}); } catch (e) { /* noop */ }
    }
    NOISE = null; inited = false; want = 'none';
  } catch (e) { /* noop */ }
  return audio;
}

export const audio = {
  init,
  resume,
  setVolume,
  get muted() { return muted; },
  set muted(v) { setMuted(v); },
  setMuted,
  play,
  music,
  update,
  dispose,
};
