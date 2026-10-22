// The soundtrack: every sound is synthesised here, so nothing is sampled or
// copied from anywhere. The only recordings are the voice lines in vo/.
//
// Rendered offline with Web Audio at 48 kHz stereo. Timing comes from the same
// bar grid as the picture (timing.js), so hits land on the cuts.
import { BEAT, BAR, T1, T2, HEARTBEATS } from './timing.js';

export const SR = 48000;
const S16 = BEAT / 4;
// F minor: i, VI, VII. Bass roots in the second octave so small speakers still carry them.
const F = 87.31;
const Db = 69.3;
const Eb = 77.78;
// Lead notes, all inside F minor.
const N = { Eb4: 311.13, F4: 349.23, G4: 392.0, Ab4: 415.3, Bb4: 466.16, C5: 523.25, Eb5: 622.25, F5: 698.46 };

const mulberry = (seed) => {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

function tanhCurve(k) {
  const n = 2048;
  const c = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1)) * 2 - 1;
    c[i] = Math.tanh(k * x) / Math.tanh(k);
  }
  return c;
}

class Mix {
  constructor(duration, solo) {
    const ctx = (this.ctx = new OfflineAudioContext(2, Math.ceil(duration * SR), SR));
    this.duration = duration;

    // Everything meets at the sum bus, behind a limiter that only catches stray peaks.
    this.sum = ctx.createGain();
    this.sum.gain.value = 0.9; // a little headroom, so the limiter only shaves the tallest peaks
    const lim = ctx.createDynamicsCompressor();
    lim.threshold.value = -2;
    lim.knee.value = 0;
    lim.ratio.value = 20;
    lim.attack.value = 0.002;
    lim.release.value = 0.09;
    this.sum.connect(lim);
    lim.connect(ctx.destination);

    // Music: glue compression, then a soft clip so peaks round off instead of cracking.
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -12;
    comp.knee.value = 10;
    comp.ratio.value = 3;
    comp.attack.value = 0.008;
    comp.release.value = 0.16;
    const clip = ctx.createWaveShaper();
    clip.curve = tanhCurve(1.5);
    clip.oversample = '4x';
    const drive = this.gain(0.37, comp);
    comp.connect(clip);
    // solo is only for checking the balance: 'vo' renders the voice alone.
    clip.connect(this.gain(solo === 'vo' ? 0 : 0.72, this.sum));

    this.music = this.gain(1, drive); // everything except the voice; dipped while it speaks
    this.pump = this.gain(1, this.music); // bass and synths, pushed down by each kick
    this.drums = this.gain(1, this.music);
    this.fx = this.gain(1, this.music);
    // The voice skips the music's compressor and clipper, so it stays clean.
    this.vo = this.gain(1, this.sum);

    this.rev = ctx.createConvolver();
    this.rev.buffer = this.impulse(2.6, 2.1);
    this.rev.connect(this.gain(0.85, this.music));

    this.delay = ctx.createDelay(1);
    this.delay.delayTime.value = BEAT * 0.75;
    const dlp = this.filt('lowpass', 2600, 0.7);
    const fb = this.gain(0.36, this.delay);
    this.delay.connect(dlp);
    dlp.connect(fb);
    dlp.connect(this.gain(0.5, this.pump));

    this.noise = this.noiseBuffer(4, 4242);
    this.rand = mulberry(99);
  }

  // ── plumbing ──
  gain(v, dest) {
    const g = this.ctx.createGain();
    g.gain.value = v;
    if (dest) g.connect(dest);
    return g;
  }

  filt(type, f, q, dest) {
    const b = this.ctx.createBiquadFilter();
    b.type = type;
    b.frequency.value = f;
    b.Q.value = q ?? 0.7;
    if (dest) b.connect(dest);
    return b;
  }

  shaper(k, dest) {
    const w = this.ctx.createWaveShaper();
    w.curve = tanhCurve(k);
    w.oversample = '2x';
    if (dest) w.connect(dest);
    return w;
  }

  pan(v, dest) {
    const p = this.ctx.createStereoPanner();
    p.pan.value = v;
    if (dest) p.connect(dest);
    return p;
  }

  osc(type, f, t0, t1, dest, detune = 0) {
    const o = this.ctx.createOscillator();
    o.type = type;
    o.frequency.value = f;
    o.detune.value = detune;
    o.connect(dest);
    o.start(Math.max(0, t0));
    o.stop(t1);
    return o;
  }

  hiss(t0, t1, dest) {
    const s = this.ctx.createBufferSource();
    s.buffer = this.noise;
    s.loop = true;
    s.connect(dest);
    s.start(Math.max(0, t0), this.rand() * 3);
    s.stop(t1);
    return s;
  }

  send(node, amount) {
    node.connect(this.gain(amount, this.rev));
  }

  noiseBuffer(seconds, seed) {
    const b = this.ctx.createBuffer(2, SR * seconds, SR);
    const r = mulberry(seed);
    for (let ch = 0; ch < 2; ch++) {
      const d = b.getChannelData(ch);
      for (let i = 0; i < d.length; i++) d[i] = r() * 2 - 1;
    }
    return b;
  }

  /** Reverb tail: decaying noise that gets darker as it fades. */
  impulse(seconds, t60) {
    const n = Math.floor(SR * seconds);
    const b = this.ctx.createBuffer(2, n, SR);
    const r = mulberry(777);
    for (let ch = 0; ch < 2; ch++) {
      const d = b.getChannelData(ch);
      let y = 0;
      for (let i = 0; i < n; i++) {
        const t = i / SR;
        const a = 0.85 - 0.7 * (i / n);
        y += a * ((r() * 2 - 1) * Math.exp((-6.9 * t) / t60) - y);
        d[i] = y;
      }
    }
    return b;
  }

  // ── drums ──
  kick(t, v = 1) {
    const out = this.gain(0.95 * v, this.drums);
    const sh = this.shaper(2.4, out);
    const eg = this.gain(0, sh);
    const o = this.osc('sine', 50, t, t + 0.5, eg);
    o.frequency.setValueAtTime(175, t);
    o.frequency.exponentialRampToValueAtTime(54, t + 0.07);
    o.frequency.exponentialRampToValueAtTime(43, t + 0.45);
    eg.gain.setValueAtTime(0, t);
    eg.gain.linearRampToValueAtTime(1, t + 0.003);
    eg.gain.exponentialRampToValueAtTime(0.001, t + 0.42);
    // beater click, so it cuts through on a phone
    const cg = this.gain(0, out);
    this.hiss(t, t + 0.04, this.filt('highpass', 2200, 0.7, cg));
    cg.gain.setValueAtTime(0.55, t);
    cg.gain.exponentialRampToValueAtTime(0.001, t + 0.025);
    // sidechain
    const p = this.pump.gain;
    p.setValueAtTime(1, Math.max(0, t - 0.003));
    p.linearRampToValueAtTime(0.4, t + 0.012);
    p.linearRampToValueAtTime(1, t + 0.25);
  }

  snare(t, v = 1) {
    const out = this.gain(0.6 * v, this.drums);
    this.send(out, 0.22);
    const ng = this.gain(0, out);
    this.hiss(t, t + 0.3, this.filt('bandpass', 1900, 0.8, this.filt('highpass', 500, 0.7, ng)));
    ng.gain.setValueAtTime(0, t);
    ng.gain.linearRampToValueAtTime(1, t + 0.001);
    ng.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
    const tg = this.gain(0, out);
    const o = this.osc('triangle', 200, t, t + 0.15, tg);
    o.frequency.setValueAtTime(215, t);
    o.frequency.exponentialRampToValueAtTime(150, t + 0.09);
    tg.gain.setValueAtTime(0.7, t);
    tg.gain.exponentialRampToValueAtTime(0.001, t + 0.11);
    // clap smear just ahead of the hit
    for (const dt of [-0.022, -0.011]) {
      const cg = this.gain(0, out);
      this.hiss(t + dt, t + dt + 0.03, this.filt('bandpass', 1400, 1.2, cg));
      cg.gain.setValueAtTime(0.45, Math.max(0, t + dt));
      cg.gain.exponentialRampToValueAtTime(0.001, t + dt + 0.02);
    }
  }

  hat(t, v = 1, open = false) {
    const len = open ? 0.24 : 0.035;
    const eg = this.gain(0, this.pan((this.rand() - 0.5) * 0.5, this.gain(0.2 * v, this.drums)));
    this.hiss(t, t + len + 0.02, this.filt('highpass', 8200, 0.7, eg));
    eg.gain.setValueAtTime(1, t);
    eg.gain.exponentialRampToValueAtTime(0.001, t + len);
  }

  roll(t0, t1, v = 1) {
    // sixteenths, then thirty-seconds, getting louder
    const mid = t0 + (t1 - t0) * 0.5;
    for (let t = t0; t < t1 - 0.001; t += t < mid ? S16 : S16 / 2) this.snare(t, v * (0.3 + 0.7 * ((t - t0) / (t1 - t0))));
  }

  // ── pitched ──
  bass(t, dur, f, v = 1) {
    const out = this.gain(0.52 * v, this.pump);
    const lp = this.filt('lowpass', 1100, 0.7, out);
    const sh = this.shaper(3, lp);
    const eg = this.gain(0, sh);
    for (const [type, mult, level] of [['sine', 1, 1], ['sine', 0.5, 0.6], ['sawtooth', 2, 0.16]]) {
      const o = this.osc(type, f * mult, t, t + dur + 0.1, this.gain(level, eg));
      o.frequency.setValueAtTime(f * mult * 1.6, t);
      o.frequency.exponentialRampToValueAtTime(f * mult, t + 0.045);
    }
    eg.gain.setValueAtTime(0, t);
    eg.gain.linearRampToValueAtTime(1, t + 0.006);
    eg.gain.setValueAtTime(1, t + dur * 0.7);
    eg.gain.linearRampToValueAtTime(0, t + dur + 0.06);
  }

  arp(t, f, v = 1, panTo = 0) {
    const out = this.pan(panTo, this.gain(0.17 * v, this.pump));
    out.connect(this.gain(0.32, this.delay));
    this.send(out, 0.12);
    const eg = this.gain(0, out);
    const lp = this.filt('lowpass', 3000, 5, eg);
    lp.frequency.setValueAtTime(4200, t);
    lp.frequency.exponentialRampToValueAtTime(650, t + 0.12);
    this.osc('sawtooth', f, t, t + 0.2, lp, -8);
    this.osc('sawtooth', f, t, t + 0.2, lp, 8);
    this.osc('square', f / 2, t, t + 0.2, this.gain(0.5, lp));
    eg.gain.setValueAtTime(0, t);
    eg.gain.linearRampToValueAtTime(1, t + 0.003);
    eg.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
  }

  /** The big brassy trailer blast. */
  braam(t, f, dur = 2.4, v = 1) {
    const out = this.gain(0.36 * v, this.fx);
    this.send(out, 0.35);
    const eg = this.gain(0, out);
    eg.gain.setValueAtTime(0, t);
    eg.gain.linearRampToValueAtTime(1, t + 0.03);
    eg.gain.setValueAtTime(1, t + dur * 0.28);
    eg.gain.exponentialRampToValueAtTime(0.001, t + dur);
    const lp = this.filt('lowpass', 250, 1.4, eg);
    lp.frequency.setValueAtTime(220, t);
    lp.frequency.exponentialRampToValueAtTime(2700, t + 0.14);
    lp.frequency.exponentialRampToValueAtTime(380, t + dur);
    const sh = this.shaper(4, lp);
    for (const mult of [1, 2, 3, 4]) {
      for (const det of [-14, 0, 13]) {
        const o = this.osc('sawtooth', f * mult, t, t + dur + 0.05, this.gain(0.13 / mult ** 0.6, sh), det);
        o.detune.setValueAtTime(det, t);
        o.detune.linearRampToValueAtTime(det - 35, t + dur);
      }
    }
  }

  pad(t0, t1, freqs, v = 1) {
    const out = this.gain(0.05 * v, this.pump);
    this.send(out, 0.5);
    const eg = this.gain(0, out);
    eg.gain.setValueAtTime(0, t0);
    eg.gain.linearRampToValueAtTime(1, t0 + 0.25);
    eg.gain.setValueAtTime(1, Math.max(t0 + 0.25, t1 - 0.5));
    eg.gain.linearRampToValueAtTime(0, t1);
    const lp = this.filt('lowpass', 1600, 0.7, eg);
    for (const f of freqs) for (const det of [-9, 9]) this.osc('sawtooth', f, t0, t1 + 0.05, lp, det);
  }

  // ── impacts and transitions ──
  boom(t, v = 1) {
    const out = this.gain(0.75 * v, this.fx);
    this.send(out, 0.3);
    const eg = this.gain(0, this.shaper(2, out));
    const o = this.osc('sine', 60, t, t + 1.5, eg);
    o.frequency.setValueAtTime(130, t);
    o.frequency.exponentialRampToValueAtTime(34, t + 0.7);
    eg.gain.setValueAtTime(0, t);
    eg.gain.linearRampToValueAtTime(1, t + 0.004);
    eg.gain.exponentialRampToValueAtTime(0.001, t + 1.3);
    const tg = this.gain(0, out);
    this.hiss(t, t + 0.4, this.filt('lowpass', 220, 0.7, tg));
    tg.gain.setValueAtTime(1.2, t);
    tg.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
    // mid crack, the part a phone speaker can actually play
    const cg = this.gain(0, out);
    this.hiss(t, t + 0.2, this.filt('bandpass', 1100, 0.7, cg));
    cg.gain.setValueAtTime(0.6, t);
    cg.gain.exponentialRampToValueAtTime(0.001, t + 0.1);
  }

  crash(t, v = 1, len = 1.5) {
    const out = this.gain(0.2 * v, this.fx);
    this.send(out, 0.45);
    const eg = this.gain(0, out);
    this.hiss(t, t + len + 0.05, this.filt('highpass', 5200, 0.7, eg));
    eg.gain.setValueAtTime(1, t);
    eg.gain.exponentialRampToValueAtTime(0.001, t + len);
  }

  /** Scene hit: boom, braam and crash together. */
  hit(t, f, v = 1) {
    this.boom(t, v);
    this.braam(t, f, 1.1 + v * 0.9, 0.9 * v);
    this.crash(t, v, 1 + v * 0.6);
  }

  riser(t0, t1, v = 1, f = 174.6) {
    const d = t1 - t0;
    const out = this.gain(0, this.fx);
    this.send(out, 0.2);
    out.gain.setValueAtTime(1, t0);
    out.gain.setValueAtTime(1, t1 - 0.012);
    out.gain.linearRampToValueAtTime(0, t1);
    const ng = this.gain(0, out);
    const bp = this.filt('bandpass', 300, 1.1, ng);
    bp.frequency.setValueAtTime(320, t0);
    bp.frequency.exponentialRampToValueAtTime(9000, t1);
    this.hiss(t0, t1, bp);
    ng.gain.setValueAtTime(0.004, t0);
    ng.gain.exponentialRampToValueAtTime(0.42 * v, t1);
    // rising tone with a tremolo that speeds up
    const tg = this.gain(0, out);
    tg.gain.setValueAtTime(0.002, t0);
    tg.gain.exponentialRampToValueAtTime(0.1 * v, t1);
    const trem = this.gain(0.6, tg);
    const lfo = this.osc('sine', 6, t0, t1, this.gain(0.4, trem.gain));
    lfo.frequency.setValueAtTime(5, t0);
    lfo.frequency.exponentialRampToValueAtTime(28, t1);
    const lp = this.filt('lowpass', 3200, 0.7, trem);
    for (const det of [-10, 10]) {
      const o = this.osc('sawtooth', f, t0, t1, lp, det);
      o.frequency.setValueAtTime(f, t0);
      o.frequency.exponentialRampToValueAtTime(f * 2, t0 + d);
    }
  }

  whoosh(tc, v = 1, len = 0.5) {
    const t0 = tc - len * 0.6;
    const t1 = tc + len * 0.5;
    const p = this.pan(0, this.gain(0.3 * v, this.fx));
    p.pan.setValueAtTime(-0.7, Math.max(0, t0));
    p.pan.linearRampToValueAtTime(0.7, t1);
    const eg = this.gain(0, p);
    const bp = this.filt('bandpass', 400, 1.5, eg);
    bp.frequency.setValueAtTime(400, Math.max(0, t0));
    bp.frequency.exponentialRampToValueAtTime(4800, tc);
    bp.frequency.exponentialRampToValueAtTime(900, t1);
    this.hiss(t0, t1, bp);
    eg.gain.setValueAtTime(0.001, Math.max(0, t0));
    eg.gain.exponentialRampToValueAtTime(1, tc);
    eg.gain.exponentialRampToValueAtTime(0.001, t1);
  }

  subdrop(t, dur, v = 1) {
    const eg = this.gain(0, this.gain(0.5 * v, this.fx));
    const o = this.osc('sine', 80, t, t + dur, this.shaper(2.5, eg));
    o.frequency.setValueAtTime(110, t);
    o.frequency.exponentialRampToValueAtTime(30, t + dur);
    eg.gain.setValueAtTime(0, t);
    eg.gain.linearRampToValueAtTime(1, t + 0.02);
    eg.gain.linearRampToValueAtTime(0, t + dur);
  }

  /** Scattered data bleeps for the boot-up. */
  blips(t0, t1, v = 1) {
    const notes = [1760, 2093, 2637, 3136, 3520, 4186];
    for (let t = t0; t < t1; t += S16 / 2) {
      if (this.rand() > 0.5) continue;
      const len = 0.018 + this.rand() * 0.03;
      const eg = this.gain(0, this.pan(this.rand() * 1.6 - 0.8, this.gain(0.05 * v, this.fx)));
      this.osc('square', notes[Math.floor(this.rand() * notes.length)], t, t + len, eg);
      eg.gain.setValueAtTime(1, t);
      eg.gain.setValueAtTime(1, t + len * 0.7);
      eg.gain.linearRampToValueAtTime(0, t + len);
    }
  }

  /** Menu "select" sound for a card arriving. */
  ui(t, v = 1) {
    const out = this.gain(0.1 * v, this.fx);
    this.send(out, 0.25);
    [[1396.9, 0], [2093, 0.05]].forEach(([f, dt]) => {
      const eg = this.gain(0, out);
      this.osc('triangle', f, t + dt, t + dt + 0.14, eg);
      eg.gain.setValueAtTime(1, t + dt);
      eg.gain.exponentialRampToValueAtTime(0.001, t + dt + 0.12);
    });
  }

  /** Level-up chime: three quick rising notes. */
  ding(t, v = 1) {
    const out = this.gain(0.11 * v, this.fx);
    this.send(out, 0.35);
    out.connect(this.gain(0.3, this.delay));
    [698.46, 1046.5, 1396.9].forEach((f, i) => {
      const tt = t + i * 0.05;
      const eg = this.gain(0, out);
      this.osc('triangle', f, tt, tt + 0.3, eg);
      this.osc('sine', f * 2, tt, tt + 0.3, this.gain(0.3, eg));
      eg.gain.setValueAtTime(1, tt);
      eg.gain.exponentialRampToValueAtTime(0.001, tt + 0.26);
    });
  }

  /** Soft tick as a line of text lands. */
  tick(t, v = 1) {
    const eg = this.gain(0, this.gain(0.09 * v, this.fx));
    this.hiss(t, t + 0.02, this.filt('highpass', 5500, 0.7, eg));
    eg.gain.setValueAtTime(1, t);
    eg.gain.exponentialRampToValueAtTime(0.001, t + 0.012);
  }

  slash(t, v = 1, panTo = 0) {
    const out = this.pan(panTo, this.gain(0.36 * v, this.fx));
    this.send(out, 0.2);
    const eg = this.gain(0, out);
    const bp = this.filt('bandpass', 7000, 2, eg);
    bp.frequency.setValueAtTime(7500, t);
    bp.frequency.exponentialRampToValueAtTime(1700, t + 0.14);
    this.hiss(t, t + 0.2, bp);
    eg.gain.setValueAtTime(0.001, t);
    eg.gain.exponentialRampToValueAtTime(1, t + 0.012);
    eg.gain.exponentialRampToValueAtTime(0.001, t + 0.17);
    for (const f of [2637, 3951]) {
      const rg = this.gain(0, out);
      this.osc('sine', f, t, t + 0.3, rg);
      rg.gain.setValueAtTime(0.09, t);
      rg.gain.exponentialRampToValueAtTime(0.001, t + 0.24);
    }
  }

  // ── horror ──
  heartbeat(t, v = 1) {
    const out = this.gain(0.8 * v, this.fx);
    [[0, 1], [0.26, 0.72]].forEach(([dt, lv]) => {
      const tt = t + dt;
      const eg = this.gain(0, this.shaper(2.5, out));
      for (const [f0, f1, g] of [[66, 42, 1], [132, 84, 0.4]]) {
        const o = this.osc('sine', f0, tt, tt + 0.3, this.gain(g, eg));
        o.frequency.setValueAtTime(f0, tt);
        o.frequency.exponentialRampToValueAtTime(f1, tt + 0.14);
      }
      eg.gain.setValueAtTime(0, tt);
      eg.gain.linearRampToValueAtTime(lv, tt + 0.006);
      eg.gain.exponentialRampToValueAtTime(0.001, tt + 0.22);
      const kg = this.gain(0, out);
      this.hiss(tt, tt + 0.08, this.filt('lowpass', 320, 0.7, kg));
      kg.gain.setValueAtTime(0.5 * lv, tt);
      kg.gain.exponentialRampToValueAtTime(0.001, tt + 0.05);
    });
  }

  /** High, slightly sour sustained cluster over a low rumble. */
  eerie(t0, t1, v = 1) {
    const out = this.gain(v, this.fx);
    this.send(out, 0.9);
    const eg = this.gain(0, out);
    eg.gain.setValueAtTime(0, t0);
    eg.gain.linearRampToValueAtTime(1, t0 + 0.5);
    eg.gain.setValueAtTime(1, t1 - 0.25);
    eg.gain.linearRampToValueAtTime(0, t1);
    [698.46, 739.99, 1046.5, 1108.73].forEach((f, i) => {
      const g = this.gain(0.03, eg);
      const o = this.osc('sine', f, t0, t1, g);
      this.osc('sine', 4.5 + i * 0.7, t0, t1, this.gain(5, o.detune));
      this.osc('sine', 0.35 + i * 0.13, t0, t1, this.gain(0.014, g.gain));
    });
    const lp = this.filt('lowpass', 150, 0.7, this.gain(0.08, eg));
    this.osc('sawtooth', 43.65, t0, t1, lp);
    this.osc('sawtooth', 46.25, t0, t1, lp);
    // breathy air
    const ag = this.gain(0.012, eg);
    this.hiss(t0, t1, this.filt('bandpass', 2400, 3, ag));
  }

  /** Dissonant stab for the cut to the horror card. */
  stinger(t, v = 1) {
    const out = this.gain(0.3 * v, this.fx);
    this.send(out, 0.7);
    const eg = this.gain(0, out);
    eg.gain.setValueAtTime(0, t);
    eg.gain.linearRampToValueAtTime(1, t + 0.008);
    eg.gain.exponentialRampToValueAtTime(0.001, t + 1.1);
    const lp = this.filt('lowpass', 3200, 1, eg);
    lp.frequency.setValueAtTime(3400, t);
    lp.frequency.exponentialRampToValueAtTime(450, t + 1);
    const sh = this.shaper(3, lp);
    for (const f of [174.61, 246.94, 329.63]) for (const det of [-12, 11]) this.osc('sawtooth', f, t, t + 1.2, this.gain(0.2, sh), det);
  }

  // ── thrill ──
  /** Short, hard string-section stab: root, fifth and octave. */
  stab(t, f, v = 1, len = 0.11) {
    const out = this.gain(0.2 * v, this.pump);
    this.send(out, 0.18);
    const eg = this.gain(0, out);
    const lp = this.filt('lowpass', 2600, 1.2, eg);
    lp.frequency.setValueAtTime(3400, t);
    lp.frequency.exponentialRampToValueAtTime(900, t + len);
    for (const [m, g] of [[1, 1], [1.5, 0.6], [2, 0.5]]) for (const det of [-9, 8]) this.osc('sawtooth', f * m, t, t + len + 0.06, this.gain(g * 0.5, lp), det);
    eg.gain.setValueAtTime(0, t);
    eg.gain.linearRampToValueAtTime(1, t + 0.004);
    eg.gain.exponentialRampToValueAtTime(0.001, t + len + 0.03);
  }

  /** Galloping stab rhythm, the chase-scene string figure. */
  gallop(t0, t1, root, v = 1, fade = false) {
    const pat = [1, 0, 0.6, 0.8, 1, 0, 0.6, 0.8, 1, 0, 0.6, 0.8, 1, 0.7, 0.8, 0.9];
    const n = Math.round((t1 - t0) / S16);
    for (let s = 0; s < n; s++) {
      const a = pat[s % 16];
      if (a) this.stab(t0 + s * S16, root * 2, v * a * (fade ? 0.2 + 0.8 * (s / n) : 1));
    }
  }

  /** Big low drum. */
  taiko(t, v = 1) {
    const out = this.gain(0.7 * v, this.drums);
    this.send(out, 0.3);
    const eg = this.gain(0, this.shaper(2, out));
    const o = this.osc('sine', 80, t, t + 0.5, eg);
    o.frequency.setValueAtTime(140, t);
    o.frequency.exponentialRampToValueAtTime(62, t + 0.12);
    eg.gain.setValueAtTime(0, t);
    eg.gain.linearRampToValueAtTime(1, t + 0.003);
    eg.gain.exponentialRampToValueAtTime(0.001, t + 0.45);
    const sg = this.gain(0, out);
    this.hiss(t, t + 0.08, this.filt('bandpass', 420, 0.9, sg));
    sg.gain.setValueAtTime(0.9, t);
    sg.gain.exponentialRampToValueAtTime(0.001, t + 0.06);
  }

  /** Tick-tock on the eighth notes. */
  clock(t0, t1, v = 1) {
    let i = 0;
    for (let t = t0; t < t1 - 0.01; t += BEAT / 2, i++) {
      const eg = this.gain(0, this.pan(i % 2 ? 0.25 : -0.25, this.gain(0.06 * v, this.fx)));
      this.osc('sine', i % 2 ? 1900 : 2500, t, t + 0.03, eg);
      eg.gain.setValueAtTime(1, t);
      eg.gain.exponentialRampToValueAtTime(0.001, t + 0.022);
    }
  }

  /** One held note on a wide, bright lead. */
  lead(t, f, dur, v = 1) {
    const out = this.gain(0.085 * v, this.pump);
    this.send(out, 0.4);
    out.connect(this.gain(0.25, this.delay));
    const eg = this.gain(0, out);
    eg.gain.setValueAtTime(0, t);
    eg.gain.linearRampToValueAtTime(1, t + 0.02);
    eg.gain.setValueAtTime(1, t + Math.max(0.03, dur - 0.12));
    eg.gain.linearRampToValueAtTime(0, t + dur);
    const lp = this.filt('lowpass', 3800, 0.8, eg);
    lp.frequency.setValueAtTime(1500, t);
    lp.frequency.exponentialRampToValueAtTime(4200, t + 0.12);
    for (const det of [-18, -7, 0, 8, 17]) this.osc('sawtooth', f, t, t + dur + 0.05, lp, det);
    this.osc('sawtooth', f * 2, t, t + dur + 0.05, this.gain(0.35, lp), 5);
  }

  /** A note that slides upward the whole way: rising alarm. */
  siren(t0, t1, f0, f1, v = 1) {
    const out = this.gain(0, this.fx);
    this.send(out, 0.3);
    out.gain.setValueAtTime(0.0015, t0);
    out.gain.exponentialRampToValueAtTime(0.075 * v, t1 - 0.02);
    out.gain.linearRampToValueAtTime(0, t1);
    const lp = this.filt('lowpass', 1200, 2, out);
    lp.frequency.setValueAtTime(900, t0);
    lp.frequency.exponentialRampToValueAtTime(5000, t1);
    for (const det of [-12, 0, 12]) {
      const o = this.osc('sawtooth', f0, t0, t1, lp, det);
      o.frequency.setValueAtTime(f0, t0);
      o.frequency.exponentialRampToValueAtTime(f1, t1);
    }
  }

  /** Reversed-cymbal style swell that cuts off at t1. */
  swell(t1, len = 0.9, v = 1) {
    const t0 = Math.max(0, t1 - len);
    const out = this.gain(0, this.fx);
    out.gain.setValueAtTime(0.002, t0);
    out.gain.exponentialRampToValueAtTime(0.26 * v, t1 - 0.01);
    out.gain.linearRampToValueAtTime(0, t1);
    this.hiss(t0, t1, this.filt('highpass', 3800, 0.7, out));
  }

  /** Drum fill into a cut at tEnd: low drums speeding up, a snare roll, a swell. */
  fill(tEnd, beats = 2, v = 1) {
    const t0 = tEnd - beats * BEAT;
    const steps = Math.round(beats * 4);
    for (let s = 0; s < steps; s++) {
      const p = s / steps;
      if (s % 2 === 0 || p >= 0.5) this.taiko(t0 + s * S16, v * (0.45 + 0.55 * p));
    }
    this.roll(tEnd - Math.min(beats, 1) * BEAT, tEnd, 0.8 * v);
    this.swell(tEnd, beats * BEAT, v);
  }

  /** One bar at full tilt: kick on every beat, backbeat snare, rolling bass, stabs. */
  drive(t, root, o = {}) {
    for (let b = 0; b < 4; b++) {
      this.kick(t + b * BEAT, b === 0 ? 1 : 0.9);
      this.bass(t + b * BEAT, S16 * 1.6, root, 1);
      this.bass(t + b * BEAT + 2 * S16, S16 * 0.9, root, 0.85);
      this.bass(t + b * BEAT + 3 * S16, S16 * 0.8, root, 0.7);
    }
    this.snare(t + BEAT, 0.9);
    this.snare(t + 3 * BEAT, 1);
    for (let s = 0; s < 16; s++) this.hat(t + s * S16, s % 4 === 2 ? 0.95 : s % 2 ? 0.35 : 0.6, s % 4 === 2);
    this.gallop(t, t + BAR, root, o.stab ?? 1);
    if (o.arp !== false) this.ostinato(t, t + BAR, root * 2, 0.75);
  }

  /** A run of bars. A leftover half bar becomes a fill into whatever comes next. */
  section(t0, bars, root, kind = 'groove', o = {}) {
    const whole = Math.floor(bars);
    const rest = bars - whole;
    for (let b = 0; b < whole; b++) {
      const t = t0 + b * BAR;
      if (kind === 'drive') this.drive(t, root, o);
      else this.groove(t, root, { ...o, busy: b % 2 === 1 });
      if (b === whole - 1 && !rest && o.fill !== false) this.fill(t + BAR, 1);
    }
    if (rest) {
      const t = t0 + whole * BAR;
      this.kick(t, 1);
      this.bass(t, BEAT * 0.8, root);
      this.fill(t + rest * BAR, rest * 4);
    }
  }

  // ── patterns ──
  /** One bar of the half-time groove. */
  groove(t, root, o = {}) {
    const kicks = o.kicks ?? [0, 6, 10];
    kicks.forEach((k, i) => {
      this.kick(t + k * S16, k === 0 ? 1 : 0.85);
      const next = kicks[i + 1] ?? 16;
      this.bass(t + k * S16, Math.min((next - k) * S16 * 0.9, BEAT * 1.4), root, o.bass ?? 1);
    });
    if (o.snare !== false) this.snare(t + 8 * S16, 1);
    for (let s = 0; s < 16; s++) {
      if (s % 2 === 0) this.hat(t + s * S16, s % 4 === 2 ? 0.9 : 0.55);
      else if (o.busy) this.hat(t + s * S16, 0.3);
    }
    if (o.open !== false) this.hat(t + 14 * S16, 0.6, true);
    if (o.arp !== false) this.ostinato(t, t + BAR, o.arpUp ? root * 2 : root, o.arpLevel ?? 1);
    if (o.stab) this.gallop(t, t + BAR, root, o.stab);
  }

  /** Sixteenth-note pulse on root, fifth and octave, so it fits any of the three chords. */
  ostinato(t0, t1, root, v = 1, fade = false) {
    const steps = [1, 1.5, 2, 1.5, 3, 2, 1.5, 2];
    const n = Math.round((t1 - t0) / S16);
    for (let s = 0; s < n; s++) {
      const lv = v * (s % 4 === 0 ? 1 : 0.7) * (fade ? 0.15 + 0.85 * (s / n) : 1);
      this.arp(t0 + s * S16, root * 4 * steps[s % steps.length], lv, s % 2 ? 0.35 : -0.35);
    }
  }

  /** Dark opening: drone, bleeps, and a riser into the first hit. */
  pickup(t1, root) {
    this.riser(0.03, t1, 1, root * 2);
    this.blips(0.04, t1 - 0.06, 1);
    const eg = this.gain(0, this.gain(0.2, this.fx));
    eg.gain.setValueAtTime(0, 0);
    eg.gain.linearRampToValueAtTime(1, t1 - 0.05);
    eg.gain.linearRampToValueAtTime(0, t1);
    const lp = this.filt('lowpass', 260, 0.7, eg);
    for (const det of [-11, 0, 12]) this.osc('sawtooth', root, 0, t1, lp, det);
  }

  /** Last hit, then let it ring and fade. */
  outro(t, root) {
    this.hit(t, root, 1.2);
    this.subdrop(t, 0.9, 0.8);
    this.pad(t, this.duration, [root * 2, root * 3, root * 4], 1.6);
    this.lead(t, N.C5, this.duration - t, 0.9);
    this.lead(t, N.F5, this.duration - t, 0.7);
  }
}

// ── the two scores ───────────────────────────────────────────────────────────
function scoreAnnouncement(m) {
  const A = T1;
  m.pickup(A.logo.t0, F);

  // WHO WE ARE: a hit, then a pulse that builds for three bars
  let t = A.logo.t0;
  m.hit(t, F, 1.25);
  m.clock(t + BEAT * 2, t + BAR * 3, 0.8);
  for (let s = 0; s < 16; s++) m.bass(t + BAR + s * (BEAT / 2), S16 * 1.4, F, 0.5 + 0.02 * s);
  for (let s = 0; s < 16; s++) m.hat(t + BAR + s * (BEAT / 2), s % 2 ? 0.7 : 0.4);
  m.gallop(t + BAR, t + BAR * 2, F, 0.75, true);
  m.gallop(t + BAR * 2, t + BAR * 3, F, 1);
  for (let b = 0; b < 4; b++) m.kick(t + BAR * 2 + b * BEAT, 0.9);
  m.ostinato(t + BAR * 2, t + BAR * 3, F, 0.9, true);
  m.riser(t + BAR * 2.5, t + BAR * 3, 0.9);
  m.fill(t + BAR * 3, 2);
  m.tick(t + BEAT * 2.5);
  m.tick(t + BEAT * 4);
  m.tick(t + BEAT * 5);

  // FUNDED
  t = A.funded.t0;
  m.hit(t, F, 1);
  m.section(t, A.funded.bars, F, 'groove', { stab: 0.8 });
  m.tick(t + BEAT * 1.5);

  // NOVEMBER 2026: lift to the VI chord, clock ticking
  t = A.date.t0;
  m.hit(t, Db, 0.9);
  m.section(t, A.date.bars, Db, 'groove', { stab: 0.9, arpUp: true });
  m.clock(t, t + BAR * 2.5, 1);
  m.lead(t, N.Ab4, BAR - 0.05, 0.9);
  m.lead(t + BAR, N.F4, BEAT * 2 - 0.04, 0.8);
  m.lead(t + BAR + BEAT * 2, N.Ab4, BEAT * 2 - 0.04, 0.9);
  m.boom(t + BEAT * 2, 0.5);
  m.boom(t + BEAT * 3, 0.6);
  m.crash(t + BEAT * 3, 0.5, 1);

  // THE YEAR OF LEARNING: VII chord, then a full bar of build and a break
  t = A.skills.t0;
  m.hit(t, Eb, 0.9);
  m.section(t, 2, Eb, 'groove', { stab: 0.9, arpUp: true, fill: false });
  m.lead(t, N.Bb4, BAR - 0.05, 0.9);
  m.lead(t + BAR, N.G4, BEAT * 2 - 0.04, 0.8);
  m.lead(t + BAR + BEAT * 2, N.Bb4, BEAT * 2 - 0.04, 0.9);
  m.ding(t + BEAT * 7, 1);
  m.ding(t + BEAT * 9, 1);
  const build = t + BAR * 2;
  for (let b = 0; b < 4; b++) {
    m.kick(build + b * BEAT, 0.95);
    m.bass(build + b * BEAT, BEAT * 0.5, Eb);
  }
  for (let s = 0; s < 16; s++) m.hat(build + s * S16, 0.35 + 0.04 * s);
  m.gallop(build, build + BAR, Eb, 1);
  m.ostinato(build, build + BAR, Eb * 2, 0.9);
  m.roll(build, build + BAR, 0.75);
  m.siren(build, A.skills.t1, N.Eb4, N.Eb5, 1);
  m.riser(build + BAR * 0.5, A.skills.t1, 1, Eb * 2);
  m.fill(A.skills.t1, 2, 1.1);

  // FIGHTING GAME: back to the i chord at full tilt
  t = A.fight.t0;
  m.hit(t, F, 1.1);
  m.slash(t, 1, 0.5);
  m.slash(t + 0.12, 1, -0.5);
  m.slash(t + 0.24, 1, 0.3);
  m.drive(t, F);
  m.drive(t + BAR, F);
  m.lead(t, N.C5, BEAT * 2 - 0.04, 0.9);
  m.lead(t + BEAT * 2, N.Ab4, BEAT * 2 - 0.04, 0.8);
  m.lead(t + BAR, N.C5, BEAT * 2 - 0.04, 0.9);
  m.lead(t + BAR + BEAT * 2, N.Eb5, BEAT * 2 - 0.04, 0.9);
  // last half bar: one kick, then it all drops out into the horror card
  m.kick(t + BAR * 2, 1);
  m.bass(t + BAR * 2, BEAT * 0.7, F);
  m.fill(A.fight.t1, 2, 1);
  m.whoosh(A.fight.t1, 1, 0.4);

  // HORROR: everything stops; a heartbeat that speeds up
  t = A.horror.t0;
  m.stinger(t, 1);
  m.boom(t, 0.9);
  m.eerie(t + 0.1, A.horror.t1 - 0.05, 1);
  HEARTBEATS.forEach((hb, i) => m.heartbeat(t + hb, 0.9 + 0.05 * i));
  m.siren(t + BAR, A.horror.t1 - 0.08, N.F4 / 2, N.F4, 0.7);
  m.riser(A.horror.t1 - BEAT * 2, A.horror.t1 - 0.08, 1.1, F * 2);
  m.swell(A.horror.t1 - 0.08, BEAT * 3, 1);

  // END CARD: VI, VII, then home to i on the last hit
  t = A.end.t0;
  m.hit(t, Db, 1.3);
  m.drive(t, Db);
  m.lead(t, N.Ab4, BAR - 0.05, 1);
  m.boom(t + BEAT * 2, 0.5);
  m.drive(t + BAR, Eb);
  m.lead(t + BAR, N.Bb4, BAR - 0.05, 1);
  m.braam(t + BAR, Eb, 1.5, 0.6);
  m.fill(t + BAR * 2, 2, 1.1);
  m.riser(t + BAR * 1.5, t + BAR * 2, 0.9, Eb * 2);
  m.outro(t + BAR * 2, F);
}

function scoreHiring(m) {
  const A = T2;
  m.pickup(A.open.t0, F);

  // RESTRUCTURED: two quiet bars under the voice, then the hit for "now recruiting"
  let t = A.open.t0;
  m.hit(t, F, 1.25);
  m.clock(t + BEAT * 2, t + BAR * 2, 0.8);
  for (let s = 0; s < 8; s++) m.bass(t + BAR + s * (BEAT / 2), S16 * 1.4, F, 0.5 + 0.04 * s);
  for (let s = 0; s < 8; s++) m.hat(t + BAR + s * (BEAT / 2), s % 2 ? 0.7 : 0.4);
  m.gallop(t + BAR, t + BAR * 2, F, 0.8, true);
  m.riser(t + BAR * 1.5, t + BAR * 2, 0.8);
  m.fill(t + BAR * 2, 1, 0.8);
  m.hit(t + BAR * 2, F, 0.9);
  m.section(t + BAR * 2, 2, F, 'groove', { stab: 0.8 });

  // QA TESTERS
  t = A.qa.t0;
  m.hit(t, F, 0.9);
  m.ui(t + 0.05, 1);
  m.section(t, A.qa.bars, F, 'groove', { stab: 0.9 });
  m.tick(t + BEAT * 1.5);
  m.tick(t + BEAT * 3);

  // VIDEO EDITOR: VI chord
  t = A.video.t0;
  m.hit(t, Db, 0.9);
  m.ui(t + 0.05, 1);
  m.section(t, A.video.bars, Db, 'groove', { stab: 0.9, arpUp: true });
  m.lead(t, N.Ab4, BAR - 0.05, 0.9);
  m.lead(t + BAR, N.F4, BEAT * 2 - 0.04, 0.8);
  m.lead(t + BAR + BEAT * 2, N.Ab4, BEAT * 2 - 0.04, 0.9);
  m.tick(t + BEAT * 1.5);
  m.tick(t + BEAT * 3);

  // NARRATIVE DESIGNER: VII chord, two bars of groove, two of drive, then a break
  t = A.story.t0;
  m.hit(t, Eb, 0.9);
  m.ui(t + 0.05, 1);
  m.section(t, 2, Eb, 'groove', { stab: 0.9, arpUp: true, fill: false });
  m.lead(t, N.Bb4, BAR - 0.05, 0.9);
  m.lead(t + BAR, N.G4, BEAT * 2 - 0.04, 0.8);
  m.lead(t + BAR + BEAT * 2, N.Bb4, BEAT * 2 - 0.04, 0.9);
  m.drive(t + BAR * 2, Eb);
  m.drive(t + BAR * 3, Eb);
  m.siren(t + BAR * 3, A.story.t1, N.Eb4, N.Eb5, 1);
  m.kick(t + BAR * 4, 1);
  m.fill(A.story.t1, 2, 1.1);
  m.riser(t + BAR * 4, A.story.t1, 1, Eb * 2);
  for (const k of [1.5, 3, 4.5]) m.tick(t + BEAT * k);

  // CONTACT: full tilt on i, a VI-VII lift, then the last hit
  t = A.contact.t0;
  m.hit(t, F, 1.25);
  m.drive(t, F);
  m.drive(t + BAR, F);
  m.lead(t, N.C5, BEAT * 2 - 0.04, 0.9);
  m.lead(t + BEAT * 2, N.Ab4, BEAT * 2 - 0.04, 0.8);
  m.lead(t + BAR, N.C5, BEAT * 2 - 0.04, 0.9);
  m.lead(t + BAR + BEAT * 2, N.Eb5, BEAT * 2 - 0.04, 0.9);
  for (const k of [1.5, 2.5, 3.5]) m.ui(t + BEAT * k, 0.9);
  // third bar: two beats of VI, two of VII
  const lift = t + BAR * 2;
  for (let b = 0; b < 4; b++) {
    const root = b < 2 ? Db : Eb;
    m.kick(lift + b * BEAT, 0.95);
    m.bass(lift + b * BEAT, BEAT * 0.5, root);
    m.gallop(lift + b * BEAT, lift + (b + 1) * BEAT, root, 1);
  }
  for (let s = 0; s < 16; s++) m.hat(lift + s * S16, 0.35 + 0.04 * s);
  m.lead(lift, N.Ab4, BEAT * 2 - 0.04, 1);
  m.lead(lift + BEAT * 2, N.Bb4, BEAT * 2 - 0.04, 1);
  m.fill(lift + BAR, 2, 1.1);
  m.riser(lift + BEAT * 2, lift + BAR, 0.9, Eb * 2);
  m.outro(lift + BAR, F);
}

export const SCORES = {
  'cheristral-announcement': {
    score: scoreAnnouncement,
    vo: [
      ['a1', T1.logo.t0 + 0.45],
      ['a2', T1.funded.t0 + 0.45],
      ['a3', T1.date.t0 + 0.4],
      ['a4', T1.skills.t0 + 0.45],
      ['a5', T1.fight.t0 + 0.5],
      ['a6', T1.horror.t0 + 0.7],
      ['a7', T1.end.t0 + 0.6],
    ],
  },
  'cheristral-hiring': {
    score: scoreHiring,
    vo: [
      ['h1', T2.open.t0 + 0.4],
      ['h2', T2.qa.t0 + 0.6],
      ['h3', T2.video.t0 + 0.6],
      ['h4', T2.story.t0 + 0.6],
      ['h5', T2.contact.t0 + 0.6],
    ],
  },
};

/** How loud the voice sits, and how far the music dips under it (1 = no dip). */
const VOICE_GAIN = 1.1;
const DUCK = 0.32;

/** Decode a voice line, trim the silence either side, and note its peak. */
async function loadVoice(ctx, id) {
  const res = await fetch(`/vo/${id}.mp3`);
  if (!res.ok) return null;
  const buf = await ctx.decodeAudioData(await res.arrayBuffer());
  const d = buf.getChannelData(0);
  let first = 0;
  let last = d.length - 1;
  let peak = 0;
  for (let i = 0; i < d.length; i++) peak = Math.max(peak, Math.abs(d[i]));
  const floor = peak * 0.03;
  while (first < d.length && Math.abs(d[first]) < floor) first++;
  while (last > first && Math.abs(d[last]) < floor) last--;
  const start = Math.max(0, first / buf.sampleRate - 0.02);
  const end = Math.min(buf.duration, last / buf.sampleRate + 0.12);
  return { buf, start, len: end - start, peak };
}

function placeVoice(m, v, t, rate = 1, silent = false) {
  const src = m.ctx.createBufferSource();
  src.buffer = v.buf;
  src.playbackRate.value = rate;
  // Kept gentle on purpose: heavy processing is what makes a voice sound artificial.
  const hp = m.filt('highpass', 80, 0.7);
  const presence = m.filt('peaking', 3000, 0.8);
  presence.gain.value = 2;
  const comp = m.ctx.createDynamicsCompressor();
  comp.threshold.value = -20;
  comp.knee.value = 12;
  comp.ratio.value = 2.5;
  comp.attack.value = 0.008;
  comp.release.value = 0.15;
  const out = m.gain(silent ? 0 : (0.9 / v.peak) * VOICE_GAIN, m.vo);
  src.connect(hp);
  hp.connect(presence);
  presence.connect(comp);
  comp.connect(out);
  m.send(out, 0.06);
  src.start(t, v.start, v.len);
  const len = v.len / rate;
  // dip the music while the voice is speaking
  const g = m.music.gain;
  g.setValueAtTime(1, Math.max(0, t - 0.12));
  g.linearRampToValueAtTime(DUCK, Math.max(0.01, t - 0.02));
  g.setValueAtTime(DUCK, t + len - 0.05);
  g.linearRampToValueAtTime(1, t + len + 0.28);
  return len;
}

/**
 * Render a clip's soundtrack. Returns left/right samples at 48 kHz, peak
 * normalised, plus where each voice line landed.
 */
export async function buildAudio(clip, { solo = null, voice = true } = {}) {
  // voice: true plays the lines, false leaves them out, 'duck' only dips the music for them
  const def = SCORES[clip.name];
  const m = new Mix(clip.duration, solo);
  def.score(m);
  const cues = [];
  if (voice) {
    for (const [id, t] of def.vo) {
      const v = await loadVoice(m.ctx, id);
      if (!v) continue;
      // nudge the rate up a little if a line would run past the end of the clip
      const room = clip.duration - 0.12 - t;
      const rate = v.len > room ? Math.min(1.1, v.len / room) : 1;
      const len = placeVoice(m, v, t, rate, voice === 'duck');
      cues.push({ id, t, len, rate });
    }
  }
  const rendered = await m.ctx.startRendering();
  const L = rendered.getChannelData(0);
  const R = rendered.getChannelData(1);
  const n = L.length;
  // fade the very start and the tail
  const fin = Math.floor(0.004 * SR);
  const fout = Math.floor(0.22 * SR);
  for (let i = 0; i < fin; i++) { L[i] *= i / fin; R[i] *= i / fin; }
  for (let i = 0; i < fout; i++) { const g = i / fout; L[n - 1 - i] *= g; R[n - 1 - i] *= g; }
  let peak = 0;
  let sum = 0;
  for (let i = 0; i < n; i++) {
    peak = Math.max(peak, Math.abs(L[i]), Math.abs(R[i]));
    sum += L[i] * L[i] + R[i] * R[i];
  }
  const rawRms = Math.sqrt(sum / (2 * n));
  const plain = !solo && voice === true;
  const norm = plain ? 0.89 / peak : 1;
  if (plain) for (let i = 0; i < n; i++) { L[i] *= norm; R[i] *= norm; }
  return { L, R, cues, peak, rawRms, norm };
}
