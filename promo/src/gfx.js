// Drawing toolkit and frame compositor for the promo clips.
//
// Everything is a pure function of time `t` (seconds): no state carries over
// between frames, so any frame can be rendered on its own for a preview.

export const W = 1080;
export const H = 1920;
export const FPS = 30;

// Instagram covers the top and bottom of a story with its own UI, so copy stays inside this box.
export const SAFE = { l: 72, r: 1008, t: 270, b: 1610 };
export const CX = W / 2;

export const C = {
  red: '#ff1a47',
  hot: '#ff5c7c',
  deep: '#5e0014',
  ember: '#ff8a3d',
  white: '#ffffff',
  dim: 'rgba(255,255,255,0.66)',
  faint: 'rgba(255,255,255,0.4)',
  cold: '#bfe6ff',
};
/** Gradient for emphasised words, so crimson still reads against red fog. */
export const HOT = ['#ffe6ea', '#ff2a52'];
export const HEAD = 'Rajdhani';
export const BODY = 'Space Grotesk';

// ── maths ────────────────────────────────────────────────────────────────────
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const lerp = (a, b, t) => a + (b - a) * t;
/** Where x sits between a and b, clamped to 0..1. */
export const inv = (a, b, x) => clamp((x - a) / (b - a));
export const ease = {
  outCubic: (t) => 1 - (1 - t) ** 3,
  inCubic: (t) => t * t * t,
  inOut: (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2),
  outExpo: (t) => (t >= 1 ? 1 : 1 - 2 ** (-10 * t)),
  outBack: (t) => 1 + 2.70158 * (t - 1) ** 3 + 1.70158 * (t - 1) ** 2,
};
/** Deterministic 0..1 from a number. */
export const hash = (n) => {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
};
/** Smooth 1D noise, 0..1. */
export const noise1 = (x) => {
  const i = Math.floor(x);
  const f = x - i;
  const u = f * f * (3 - 2 * f);
  return lerp(hash(i), hash(i + 1), u);
};
const mulberry = (seed) => {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

const mk = (w, h, opts) => {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return { c, x: c.getContext('2d', opts) };
};

// ── text ─────────────────────────────────────────────────────────────────────
const fontOf = (o) => `${o.weight ?? 700} ${o.size ?? 60}px "${o.family ?? HEAD}", "Bahnschrift", sans-serif`;

/** Width of a string as drawn, without the trailing letter-spacing canvas adds. */
export function measure(ctx, str, o = {}) {
  const sp = (o.track ?? 0) * (o.size ?? 60);
  ctx.save();
  ctx.font = fontOf(o);
  ctx.letterSpacing = `${sp}px`;
  const w = ctx.measureText(str).width - sp;
  ctx.restore();
  return w;
}

/** Largest size up to o.size at which the string fits in maxW. */
export function fit(ctx, str, maxW, o = {}) {
  const w = measure(ctx, str, o);
  return w > maxW ? Math.floor(((o.size ?? 60) * maxW) / w) : o.size ?? 60;
}

export function text(ctx, str, x, y, o = {}) {
  const size = o.size ?? 60;
  const sp = (o.track ?? 0) * size;
  const align = o.align ?? 'center';
  ctx.save();
  ctx.font = fontOf(o);
  ctx.letterSpacing = `${sp}px`;
  ctx.textAlign = align;
  ctx.textBaseline = o.baseline ?? 'alphabetic';
  ctx.globalAlpha *= o.alpha ?? 1;
  if (o.glow) {
    ctx.shadowColor = o.glowColor ?? C.red;
    ctx.shadowBlur = o.glow;
  }
  // Canvas puts the spacing after every glyph, the last one included.
  const dx = align === 'center' ? sp / 2 : align === 'right' ? sp : 0;
  if (o.stroke) {
    ctx.strokeStyle = o.stroke;
    ctx.lineWidth = o.lw ?? 2;
    ctx.lineJoin = 'round';
    ctx.strokeText(str, x + dx, y);
  } else {
    if (o.grad) {
      // top-lit fill: pale at the cap line, full colour at the baseline
      const g = ctx.createLinearGradient(0, y - size * 0.72, 0, y + size * 0.04);
      g.addColorStop(0, o.grad[0]);
      g.addColorStop(1, o.grad[1]);
      ctx.fillStyle = g;
    } else ctx.fillStyle = o.color ?? C.white;
    ctx.fillText(str, x + dx, y);
  }
  ctx.restore();
}

export function wrap(ctx, str, maxW, o = {}) {
  const lines = [];
  let line = '';
  for (const word of str.split(' ')) {
    const next = line ? `${line} ${word}` : word;
    if (line && measure(ctx, next, o) > maxW) {
      lines.push(line);
      line = word;
    } else line = next;
  }
  if (line) lines.push(line);
  return lines;
}

const GLYPHS = 'ABCDEFGHJKLMNPQRSTUVWXYZ0123456789#/%<>';
/** Text that resolves left to right out of random glyphs. p: 0..1. */
export function scramble(str, p, t, seed = 1) {
  const solid = Math.floor(p * (str.length + 1));
  const frame = Math.floor(t * 20);
  let out = '';
  for (let i = 0; i < str.length; i++) {
    const ch = str[i];
    if (i < solid || ch === ' ') out += ch;
    else out += GLYPHS[Math.floor(hash(seed * 31 + i * 7 + frame * 13) * GLYPHS.length)];
  }
  return out;
}

// ── animation wrappers ───────────────────────────────────────────────────────
/** Scale in hard from `from` around (cx, cy). */
export function slam(ctx, lt, t0, cx, cy, draw, o = {}) {
  const p = inv(t0, t0 + (o.d ?? 0.26), lt);
  if (p <= 0) return;
  const s = lerp(o.from ?? 1.8, 1, ease.outExpo(p));
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(s, s);
  ctx.translate(-cx, -cy);
  ctx.globalAlpha *= clamp(p * 5);
  draw();
  ctx.restore();
}

/** Fade up from dy pixels below. */
export function rise(ctx, lt, t0, draw, o = {}) {
  const p = inv(t0, t0 + (o.d ?? 0.38), lt);
  if (p <= 0) return;
  const e = ease.outCubic(p);
  ctx.save();
  ctx.translate(0, (1 - e) * (o.dy ?? 36));
  ctx.globalAlpha *= e;
  draw();
  ctx.restore();
}

/** Reveal left to right behind a bright leading edge. */
export function wipe(ctx, lt, t0, x, y, w, h, draw, o = {}) {
  const p = inv(t0, t0 + (o.d ?? 0.36), lt);
  if (p <= 0) return;
  const e = ease.outCubic(p);
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w * e, h);
  ctx.clip();
  draw();
  ctx.restore();
  if (p < 1) {
    ctx.save();
    ctx.globalAlpha *= 1 - p;
    ctx.fillStyle = '#fff';
    ctx.shadowColor = C.red;
    ctx.shadowBlur = 24;
    ctx.fillRect(x + w * e - 3, y, 6, h);
    ctx.restore();
  }
}

// ── shapes ───────────────────────────────────────────────────────────────────
export function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

/** Rectangle with two cut corners, the usual game-UI panel shape. */
export function cutRect(ctx, x, y, w, h, cut) {
  ctx.beginPath();
  ctx.moveTo(x + cut, y);
  ctx.lineTo(x + w, y);
  ctx.lineTo(x + w, y + h - cut);
  ctx.lineTo(x + w - cut, y + h);
  ctx.lineTo(x, y + h);
  ctx.lineTo(x, y + cut);
  ctx.closePath();
}

/** Small outlined label. Returns its width. */
export function chip(ctx, str, x, y, o = {}) {
  const size = o.size ?? 30;
  const padX = o.padX ?? 22;
  const h = size + 22;
  const to = { size, weight: 600, family: BODY, track: 0.16 };
  const tw = measure(ctx, str, to);
  const w = tw + padX * 2;
  const left = (o.align ?? 'center') === 'center' ? x - w / 2 : x;
  const color = o.color ?? C.red;
  ctx.save();
  cutRect(ctx, left, y - h / 2, w, h, 10);
  ctx.fillStyle = o.fill ?? 'rgba(255,26,71,0.16)';
  ctx.fill();
  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  ctx.stroke();
  text(ctx, str, left + padX, y + size * 0.36, { ...to, align: 'left', color: o.textColor ?? C.white });
  ctx.restore();
  return w;
}

/** A bar that fills to p (0..1), with a hot leading edge. */
export function bar(ctx, x, y, w, h, p, o = {}) {
  ctx.save();
  ctx.fillStyle = 'rgba(255,255,255,0.08)';
  ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = 'rgba(255,255,255,0.28)';
  ctx.lineWidth = 2;
  ctx.strokeRect(x, y, w, h);
  const fw = w * clamp(p);
  if (fw > 0) {
    const g = ctx.createLinearGradient(x, 0, x + w, 0);
    g.addColorStop(0, o.from ?? C.deep);
    g.addColorStop(1, o.to ?? C.red);
    ctx.fillStyle = g;
    ctx.shadowColor = C.red;
    ctx.shadowBlur = 22;
    ctx.fillRect(x, y, fw, h);
    ctx.shadowBlur = 0;
    // segment ticks
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    for (let i = 1; i < 20; i++) if ((w * i) / 20 < fw) ctx.fillRect(x + (w * i) / 20 - 1, y, 2, h);
    if (p < 1) {
      ctx.fillStyle = '#fff';
      ctx.fillRect(x + fw - 4, y - 3, 5, h + 6);
    }
  }
  ctx.restore();
}

// ── textures built once ──────────────────────────────────────────────────────
function fbm(size, seed, octaves = 5) {
  const data = new Float32Array(size * size);
  let amp = 1;
  let total = 0;
  for (let o = 0; o < octaves; o++) {
    const period = 4 << o;
    const r = mulberry(seed + o * 977);
    const lat = new Float32Array(period * period);
    for (let i = 0; i < lat.length; i++) lat[i] = r();
    for (let y = 0; y < size; y++) {
      const fy = (y / size) * period;
      const y0 = Math.floor(fy);
      const y1 = (y0 + 1) % period;
      const ty = fy - y0;
      const uy = ty * ty * (3 - 2 * ty);
      for (let x = 0; x < size; x++) {
        const fx = (x / size) * period;
        const x0 = Math.floor(fx);
        const x1 = (x0 + 1) % period;
        const tx = fx - x0;
        const ux = tx * tx * (3 - 2 * tx);
        const a = lerp(lat[y0 * period + x0], lat[y0 * period + x1], ux);
        const b = lerp(lat[y1 * period + x0], lat[y1 * period + x1], ux);
        data[y * size + x] += amp * lerp(a, b, uy);
      }
    }
    total += amp;
    amp *= 0.5;
  }
  for (let i = 0; i < data.length; i++) data[i] /= total;
  return data;
}

/** Tileable white smoke with soft alpha. */
function smokeTex(size, seed) {
  const n = fbm(size, seed);
  const { c, x } = mk(size, size);
  const img = x.createImageData(size, size);
  for (let i = 0; i < n.length; i++) {
    const v = clamp((n[i] - 0.36) / 0.4);
    img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = 255;
    img.data[i * 4 + 3] = Math.round(255 * v * v * (3 - 2 * v));
  }
  x.putImageData(img, 0, 0);
  return c;
}

function grainTex(size, seed) {
  const { c, x } = mk(size, size);
  const img = x.createImageData(size, size);
  const r = mulberry(seed);
  for (let i = 0; i < size * size; i++) {
    const v = 128 + (r() + r() + r() - 1.5) * 90;
    img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = v;
    img.data[i * 4 + 3] = 255;
  }
  x.putImageData(img, 0, 0);
  return c;
}

function glowSprite(size, inner, outer) {
  const { c, x } = mk(size, size);
  const g = x.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.18, inner);
  g.addColorStop(0.5, outer);
  g.addColorStop(1, 'rgba(0,0,0,0)');
  x.fillStyle = g;
  x.fillRect(0, 0, size, size);
  return c;
}

function tile(ctx, tex, scale, ox, oy) {
  const ts = tex.width * scale;
  const sx = -((((ox % ts) + ts) % ts));
  const sy = -((((oy % ts) + ts) % ts));
  for (let y = sy; y < ctx.canvas.height; y += ts) for (let x = sx; x < ctx.canvas.width; x += ts) ctx.drawImage(tex, x, y, ts, ts);
}

// ── the stage ────────────────────────────────────────────────────────────────
export const DEFAULT_LOOK = {
  fog: 0.9, fogA: '#ff1a47', fogB: '#7a1030',
  glow: 0.55, glowY: 860, glowColor: '255,26,71',
  floor: '#1a040b', grid: 0, rays: 0, embers: 1, emberColor: 'warm',
  scan: 0.05, vignette: 0.78, grain: 0.08,
};

export class Stage {
  constructor(assets) {
    this.assets = assets;
    this.out = mk(W, H, { willReadFrequently: true });
    this.comp = mk(W, H);
    this.ui = mk(W, H);
    this.tmp = mk(W, H);
    this.fogc = mk(W / 2, H / 2);
    this.bloomA = mk(W / 4, H / 4);
    this.bloomB = mk(W / 2, H / 2);
    this.off = mk(W, H);
    this.smoke = [smokeTex(512, 7), smokeTex(512, 41)];
    this.grain = [0, 1, 2, 3].map((i) => grainTex(512, 900 + i));
    this.warm = glowSprite(64, 'rgba(255,170,90,0.9)', 'rgba(255,40,60,0.35)');
    this.coldSprite = glowSprite(64, 'rgba(200,230,255,0.8)', 'rgba(120,170,220,0.25)');
    this.spark = glowSprite(64, 'rgba(255,220,200,1)', 'rgba(255,60,80,0.5)');
  }

  /** Render the frame at time t and return the finished canvas. */
  frame(clip, t) {
    const scene = clip.scenes.find((s) => t >= s.t0 && t < s.t1) ?? clip.scenes[clip.scenes.length - 1];
    const lt = t - scene.t0;
    const dur = scene.t1 - scene.t0;
    const look = { ...DEFAULT_LOOK, ...(typeof scene.look === 'function' ? scene.look(lt, dur, t) : scene.look) };

    // How hard the picture is being hit right now, from the clip's impact list.
    let hit = 0;
    let since = 99;
    let power = 0;
    for (const im of clip.impacts) {
      const dt = t - im.t;
      if (dt >= 0) {
        hit += im.s * Math.exp(-dt * 7);
        if (dt < since) { since = dt; power = im.s; }
      }
    }
    // A short stutter just before each cut.
    let pre = 0;
    for (const s of clip.scenes) if (s.t0 > 0.05) pre = Math.max(pre, inv(s.t0 - 0.1, s.t0, t) * (t < s.t0 ? 1 : 0));

    this.background(clip, t, look, hit);

    // UI layer
    const u = this.ui.x;
    u.setTransform(1, 0, 0, 1, 0, 0);
    u.clearRect(0, 0, W, H);
    u.globalAlpha = 1;
    u.globalCompositeOperation = 'source-over';
    u.filter = 'none';
    u.save();
    scene.draw(u, lt, dur, t, this);
    u.restore();
    if (clip.hud) { u.save(); clip.hud(u, t, this, scene); u.restore(); }

    // Scene exit: a quick push toward the camera.
    const exitP = scene === clip.scenes[clip.scenes.length - 1] ? 0 : inv(dur - 0.1, dur, lt);
    const uiScale = 1 + exitP * 0.14;
    const uiAlpha = 1 - exitP * 0.85;

    const k = this.comp.x;
    // bloom: wide and tight
    const a = this.bloomA.x;
    a.clearRect(0, 0, W / 4, H / 4);
    a.filter = 'blur(11px)';
    a.drawImage(this.ui.c, 0, 0, W / 4, H / 4);
    a.filter = 'none';
    const b = this.bloomB.x;
    b.clearRect(0, 0, W / 2, H / 2);
    b.filter = 'blur(5px)';
    b.drawImage(this.ui.c, 0, 0, W / 2, H / 2);
    b.filter = 'none';

    k.save();
    k.translate(CX, H / 2);
    k.scale(uiScale, uiScale);
    k.translate(-CX, -H / 2);
    k.globalCompositeOperation = 'lighter';
    k.globalAlpha = uiAlpha * (0.5 + 0.35 * clamp(hit));
    k.drawImage(this.bloomA.c, 0, 0, W, H);
    k.globalAlpha = uiAlpha * 0.4;
    k.drawImage(this.bloomB.c, 0, 0, W, H);
    k.globalCompositeOperation = 'source-over';
    k.globalAlpha = uiAlpha;
    k.drawImage(this.ui.c, 0, 0);
    k.restore();

    const fx = {
      shake: 30 * clamp(hit, 0, 1.4) + (look.shake ?? 0),
      ca: 14 * clamp(hit, 0, 1.2) + 10 * pre + (look.ca ?? 0),
      glitch: clamp(Math.exp(-since * 11) * power + pre * 0.9 + (look.glitch ?? 0)),
      flash: 0.6 * power * Math.exp(-since * 13),
      zoom: 0.035 * clamp(hit) + (look.zoom ?? 0.016 * (lt / dur)),
      dark: look.dark ?? 0,
    };
    this.post(t, look, fx);
    return this.out.c;
  }

  background(clip, t, look, hit) {
    const k = this.comp.x;
    k.setTransform(1, 0, 0, 1, 0, 0);
    k.globalAlpha = 1;
    k.globalCompositeOperation = 'source-over';
    k.filter = 'none';
    const g = k.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#030305');
    g.addColorStop(0.55, '#07050a');
    g.addColorStop(1, look.floor);
    k.fillStyle = g;
    k.fillRect(0, 0, W, H);

    // glow behind the copy, breathing with the hits
    if (look.glow > 0) {
      const r = 1000;
      const gg = k.createRadialGradient(CX, look.glowY, 0, CX, look.glowY, r);
      const amt = look.glow * (0.75 + 0.5 * clamp(hit));
      gg.addColorStop(0, `rgba(${look.glowColor},${0.42 * amt})`);
      gg.addColorStop(0.45, `rgba(${look.glowColor},${0.12 * amt})`);
      gg.addColorStop(1, `rgba(${look.glowColor},0)`);
      k.globalCompositeOperation = 'lighter';
      k.fillStyle = gg;
      k.fillRect(0, 0, W, H);
      k.globalCompositeOperation = 'source-over';
    }

    if (look.rays > 0) this.rays(k, t, look);
    if (look.grid > 0) this.grid(k, t, look);

    // smoke: three layers drifting at different speeds, tinted, heavier low down
    if (look.fog > 0) {
      const f = this.fogc.x;
      const fw = W / 2;
      const fh = H / 2;
      f.setTransform(1, 0, 0, 1, 0, 0);
      f.globalCompositeOperation = 'source-over';
      f.clearRect(0, 0, fw, fh);
      f.globalAlpha = 0.5;
      tile(f, this.smoke[0], 1.5, t * 16, -t * 9);
      f.globalAlpha = 0.45;
      tile(f, this.smoke[1], 2.3, -t * 10 + 300, -t * 15);
      f.globalAlpha = 0.5;
      tile(f, this.smoke[0], 3.4, t * 6 + 120, -t * 22 + 500);
      f.globalAlpha = 1;
      f.globalCompositeOperation = 'source-in';
      const tint = f.createLinearGradient(0, 0, 0, fh);
      tint.addColorStop(0, look.fogB);
      tint.addColorStop(1, look.fogA);
      f.fillStyle = tint;
      f.fillRect(0, 0, fw, fh);
      f.globalCompositeOperation = 'destination-in';
      const mask = f.createLinearGradient(0, 0, 0, fh);
      mask.addColorStop(0, 'rgba(0,0,0,0.1)');
      mask.addColorStop(0.45, 'rgba(0,0,0,0.42)');
      mask.addColorStop(1, 'rgba(0,0,0,1)');
      f.fillStyle = mask;
      f.fillRect(0, 0, fw, fh);
      k.globalCompositeOperation = 'screen';
      k.globalAlpha = clamp(look.fog * 0.5);
      k.drawImage(this.fogc.c, 0, 0, W, H);
      k.globalAlpha = 1;
      k.globalCompositeOperation = 'source-over';
    }

    if (look.embers > 0) this.embers(k, t, look);
    for (const im of clip.impacts) if (im.burst) this.burst(k, t - im.t, im);
  }

  rays(k, t, look) {
    const n = 16;
    k.save();
    k.globalCompositeOperation = 'lighter';
    k.translate(CX, look.raysY ?? look.glowY);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + t * 0.12 + hash(i) * 0.5;
      const width = 0.05 + hash(i * 3.3) * 0.09;
      const len = 1200 + hash(i * 5.7) * 500;
      const g = k.createRadialGradient(0, 0, 60, 0, 0, len);
      const alpha = look.rays * (0.05 + 0.07 * noise1(t * 1.3 + i * 9));
      g.addColorStop(0, `rgba(${look.glowColor},${alpha})`);
      g.addColorStop(1, `rgba(${look.glowColor},0)`);
      k.fillStyle = g;
      k.beginPath();
      k.moveTo(0, 0);
      k.lineTo(Math.cos(a - width) * len, Math.sin(a - width) * len);
      k.lineTo(Math.cos(a + width) * len, Math.sin(a + width) * len);
      k.closePath();
      k.fill();
    }
    k.restore();
  }

  /** Floor grid running toward the camera. */
  grid(k, t, look) {
    const hy = look.gridY ?? 1180;
    k.save();
    k.globalCompositeOperation = 'lighter';
    k.lineWidth = 2;
    for (let i = -14; i <= 14; i++) {
      const g = k.createLinearGradient(0, hy, 0, H);
      g.addColorStop(0, 'rgba(255,26,71,0)');
      g.addColorStop(1, `rgba(255,26,71,${0.42 * look.grid})`);
      k.strokeStyle = g;
      k.beginPath();
      k.moveTo(CX + i * 26, hy);
      k.lineTo(CX + i * 190, H);
      k.stroke();
    }
    const rows = 12;
    const scroll = (t * 0.7) % 1;
    for (let j = 0; j < rows; j++) {
      const z = (j + scroll) / rows;
      const y = hy + (H - hy) * z ** 2.4;
      k.strokeStyle = `rgba(255,26,71,${0.5 * look.grid * z})`;
      k.beginPath();
      k.moveTo(0, y);
      k.lineTo(W, y);
      k.stroke();
    }
    k.restore();
  }

  embers(k, t, look) {
    const n = Math.round(110 * look.embers);
    const sprite = look.emberColor === 'cold' ? this.coldSprite : this.warm;
    k.save();
    k.globalCompositeOperation = 'lighter';
    for (let i = 0; i < n; i++) {
      const life = 3.5 + hash(i * 1.13) * 5;
      const age = (((t + hash(i * 2.31) * life) % life) + life) % life / life;
      const depth = hash(i * 4.7);
      const x = hash(i * 3.71) * W + Math.sin(t * (0.6 + hash(i * 6.1)) + i) * (30 + 60 * depth) + age * 80 * (hash(i * 8.3) - 0.3);
      const y = H + 60 - age * H * (0.55 + 0.6 * hash(i * 5.19));
      const size = (3 + depth * 13) * (1 - age * 0.45);
      const alpha = clamp(age * 8) * clamp((1 - age) * 2.2) * (0.35 + 0.65 * noise1(t * 6 + i * 17)) * (0.35 + 0.65 * depth);
      k.globalAlpha = alpha;
      k.drawImage(sprite, x - size, y - size * 1.7, size * 2, size * 3.4);
    }
    k.restore();
  }

  /** Sparks and a shock ring thrown out from an impact. */
  burst(k, dt, im) {
    if (dt < 0 || dt > 1.6) return;
    const [bx, by] = im.burst;
    k.save();
    k.globalCompositeOperation = 'lighter';
    const n = Math.round(70 * im.s);
    for (let i = 0; i < n; i++) {
      const seed = i + im.t * 100;
      const a = hash(seed * 1.7) * Math.PI * 2;
      const sp = 300 + hash(seed * 2.9) * 1100;
      const d = sp * (1 - Math.exp(-dt * 3.2)) * 0.5;
      const x = bx + Math.cos(a) * d;
      const y = by + Math.sin(a) * d * 1.25 + dt * dt * 120;
      const life = 0.6 + hash(seed * 4.3) * 0.9;
      const alpha = clamp(1 - dt / life);
      if (alpha <= 0) continue;
      const size = (3 + hash(seed * 6.1) * 9) * (0.4 + alpha);
      k.globalAlpha = alpha;
      k.drawImage(this.spark, x - size, y - size, size * 2, size * 2);
    }
    const rp = inv(0, 0.75, dt);
    if (rp < 1) {
      const r = lerp(40, 1250, ease.outCubic(rp));
      k.globalAlpha = (1 - rp) * 0.75 * im.s;
      k.strokeStyle = C.hot;
      k.lineWidth = lerp(26, 2, rp);
      k.beginPath();
      k.ellipse(bx, by, r, r * 0.92, 0, 0, Math.PI * 2);
      k.stroke();
    }
    // horizontal lens streak
    const sp2 = inv(0, 0.9, dt);
    if (sp2 < 1) {
      const sw = lerp(300, 2600, ease.outExpo(sp2));
      const sg = k.createRadialGradient(bx, by, 0, bx, by, sw / 2);
      sg.addColorStop(0, `rgba(255,220,225,${0.9 * (1 - sp2) * im.s})`);
      sg.addColorStop(0.3, `rgba(255,40,80,${0.35 * (1 - sp2) * im.s})`);
      sg.addColorStop(1, 'rgba(255,26,71,0)');
      k.globalAlpha = 1;
      k.fillStyle = sg;
      k.save();
      k.translate(bx, by);
      k.scale(1, 0.018);
      k.translate(-bx, -by);
      k.fillRect(bx - sw / 2, by - sw / 2, sw, sw);
      k.restore();
    }
    k.restore();
  }

  post(t, look, fx) {
    const o = this.out.x;
    const frame = Math.round(t * FPS);
    o.setTransform(1, 0, 0, 1, 0, 0);
    o.globalCompositeOperation = 'source-over';
    o.globalAlpha = 1;
    o.filter = 'none';
    o.fillStyle = '#000';
    o.fillRect(0, 0, W, H);

    const z = 1.012 + fx.zoom;
    const sx = (noise1(t * 43) - 0.5) * 2 * fx.shake;
    const sy = (noise1(t * 47 + 31) - 0.5) * 2 * fx.shake;
    const place = (dx) => o.setTransform(z, 0, 0, z, (W / 2) * (1 - z) + sx + dx, (H / 2) * (1 - z) + sy);

    if (fx.ca > 0.6) {
      // split the colour channels sideways
      const tm = this.tmp.x;
      o.globalCompositeOperation = 'lighter';
      for (const [color, dx] of [['#ff0000', -fx.ca], ['#00ff00', 0], ['#0000ff', fx.ca]]) {
        tm.setTransform(1, 0, 0, 1, 0, 0);
        tm.globalCompositeOperation = 'source-over';
        tm.drawImage(this.comp.c, 0, 0);
        tm.globalCompositeOperation = 'multiply';
        tm.fillStyle = color;
        tm.fillRect(0, 0, W, H);
        place(dx);
        o.drawImage(this.tmp.c, 0, 0);
      }
      o.globalCompositeOperation = 'source-over';
    } else {
      place(0);
      o.drawImage(this.comp.c, 0, 0);
    }
    o.setTransform(1, 0, 0, 1, 0, 0);

    if (fx.glitch > 0.04) {
      // tear horizontal strips sideways
      const tm = this.tmp.x;
      tm.setTransform(1, 0, 0, 1, 0, 0);
      tm.globalCompositeOperation = 'source-over';
      tm.drawImage(this.out.c, 0, 0);
      const n = Math.round(3 + fx.glitch * 9);
      for (let i = 0; i < n; i++) {
        const s = frame * 7.13 + i * 3.7;
        const y = Math.floor(hash(s) * H);
        const h = Math.floor(8 + hash(s + 1) * 150 * fx.glitch);
        const dx = (hash(s + 2) - 0.5) * 2 * 150 * fx.glitch;
        o.drawImage(this.tmp.c, 0, y, W, h, dx, y, W, h);
        if (hash(s + 3) > 0.72) {
          o.fillStyle = `rgba(255,26,71,${0.5 * fx.glitch})`;
          o.fillRect(0, y, W, 2);
        }
      }
    }

    if (fx.dark > 0) {
      o.fillStyle = `rgba(0,0,0,${clamp(fx.dark)})`;
      o.fillRect(0, 0, W, H);
    }

    // scanlines
    if (look.scan > 0) {
      o.fillStyle = `rgba(0,0,0,${look.scan})`;
      const off = frame % 4;
      for (let y = off; y < H; y += 4) o.fillRect(0, y, W, 1.5);
    }

    // vignette
    const v = o.createRadialGradient(CX, H * 0.5, H * 0.28, CX, H * 0.5, H * 0.72);
    v.addColorStop(0, 'rgba(0,0,0,0)');
    v.addColorStop(1, `rgba(0,0,0,${look.vignette})`);
    o.fillStyle = v;
    o.fillRect(0, 0, W, H);
    if (look.redVignette) {
      const rv = o.createRadialGradient(CX, H * 0.5, H * 0.3, CX, H * 0.5, H * 0.7);
      rv.addColorStop(0, 'rgba(255,0,40,0)');
      rv.addColorStop(1, `rgba(255,0,40,${look.redVignette})`);
      o.globalCompositeOperation = 'lighter';
      o.fillStyle = rv;
      o.fillRect(0, 0, W, H);
      o.globalCompositeOperation = 'source-over';
    }

    // film grain
    if (look.grain > 0) {
      o.globalCompositeOperation = 'overlay';
      o.globalAlpha = look.grain;
      const gt = this.grain[frame % 4];
      const gs = 768;
      const ox = Math.floor(hash(frame * 1.7) * gs);
      const oy = Math.floor(hash(frame * 2.9) * gs);
      for (let y = -oy; y < H; y += gs) for (let x = -ox; x < W; x += gs) o.drawImage(gt, x, y, gs, gs);
      o.globalAlpha = 1;
      o.globalCompositeOperation = 'source-over';
    }

    if (fx.flash > 0.01) {
      o.globalCompositeOperation = 'lighter';
      o.fillStyle = `rgba(255,150,165,${clamp(fx.flash)})`;
      o.fillRect(0, 0, W, H);
      o.globalCompositeOperation = 'source-over';
    }
  }

  /** A band of light sweeping across whatever `draw` paints. p: 0..1. */
  sheen(ctx, draw, x, y, w, h, p) {
    if (p <= 0 || p >= 1) return;
    const f = this.off.x;
    f.setTransform(1, 0, 0, 1, 0, 0);
    f.globalCompositeOperation = 'source-over';
    f.clearRect(0, 0, W, H);
    f.save();
    draw(f);
    f.restore();
    f.globalCompositeOperation = 'source-in';
    const bx = lerp(x - 260, x + w + 260, p);
    const g = f.createLinearGradient(bx - 150, y, bx + 150, y + h * 0.5);
    g.addColorStop(0, 'rgba(255,255,255,0)');
    g.addColorStop(0.5, 'rgba(255,255,255,0.95)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    f.fillStyle = g;
    f.fillRect(0, 0, W, H);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.drawImage(this.off.c, 0, 0);
    ctx.restore();
  }
}
