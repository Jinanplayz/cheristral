// The two clips: what is on screen and when.
//
// TO CHANGE WORDING: edit the strings in this file and re-render. Sizes are
// fitted to the frame automatically, so longer or shorter text is fine.
// TO CHANGE HOW LONG A SCREEN STAYS UP: edit the bar counts in timing.js.
import {
  W, H, CX, SAFE, C, HOT, BODY, clamp, lerp, inv, ease, hash,
  text, measure, fit, wrap, scramble, slam, rise, wipe, chip, bar as fillBar, cutRect,
} from './gfx.js';
import { BEAT, BAR, T1, T2, HEARTBEATS } from './timing.js';

const typed = (s, p) => s.slice(0, Math.ceil(clamp(p) * s.length));
const B = (o) => ({ family: BODY, weight: 600, ...o });

// ── pieces shared by both clips ──────────────────────────────────────────────
/** Slim header: studio name on the left, what this clip is on the right. */
function hud(tag) {
  return (u, t, S, scene) => {
    const first = scene.clip.scenes.find((s) => !s.intro);
    const a = inv(first.t0 + 0.15, first.t0 + 0.6, t);
    if (a <= 0) return;
    u.globalAlpha = a;
    const { l, r, t: top } = SAFE;
    u.strokeStyle = 'rgba(255,26,71,0.85)';
    u.lineWidth = 3;
    const L = 44;
    for (const [x, dx] of [[l, 1], [r, -1]]) {
      u.beginPath();
      u.moveTo(x + dx * L, top);
      u.lineTo(x, top);
      u.lineTo(x, top + L);
      u.stroke();
    }
    const small = B({ size: 28, track: 0.2, color: C.dim });
    u.fillStyle = C.red;
    u.globalAlpha = a * (0.45 + 0.55 * (Math.floor(t * 2) % 2));
    u.beginPath();
    u.arc(l + 36, top + 42, 8, 0, Math.PI * 2);
    u.fill();
    u.globalAlpha = a;
    text(u, 'CHERISTRAL STUDIO', l + 58, top + 52, { ...small, align: 'left' });
    text(u, tag, r - 28, top + 52, { ...small, align: 'right' });
  };
}

/** Dark build-up before the first hit: boot lines, a slit of light, a word flickering. */
function buildUp(lines, word) {
  return (u, lt, dur, t) => {
    const p = lt / dur;
    lines.forEach((s, i) => {
      const t0 = i * 0.2;
      if (lt > t0) text(u, typed(s, inv(t0, t0 + 0.28, lt)), SAFE.l + 30, 440 + i * 54, B({ size: 34, weight: 500, track: 0.1, align: 'left', color: C.dim }));
    });
    const w = lerp(0, W * 1.2, ease.inCubic(p));
    u.save();
    u.shadowColor = C.red;
    u.shadowBlur = 50;
    u.fillStyle = '#fff';
    u.fillRect(CX - w / 2, 838, w, 3 + p * 6);
    u.restore();
    if (hash(Math.floor(t * 30) * 3.1) > 0.5) {
      const o = { size: 160, track: 0.05 };
      o.size = fit(u, word, 900, o);
      text(u, scramble(word, p * 0.7, t, 5), CX + (hash(t * 99) - 0.5) * 36, 940, { ...o, stroke: C.red, lw: 2, alpha: 0.2 + 0.5 * p });
    }
  };
}

function logoMark(u, S, cx, cy, size, glow = 80) {
  u.save();
  u.shadowColor = C.red;
  u.shadowBlur = glow;
  u.drawImage(S.assets.logo, cx - size / 2, cy - size / 2, size, size);
  u.restore();
}

/** "CHERISTRAL" over a wide-tracked "STUDIO" flanked by rules. */
function wordmark(u, lt, t, y, maxW, decodeFrom = 0.02) {
  const o = { size: 200, track: 0.05 };
  o.size = fit(u, 'CHERISTRAL', maxW, o);
  text(u, scramble('CHERISTRAL', inv(decodeFrom, decodeFrom + 0.7, lt), t, 3), CX, y, { ...o, glow: 44 });
  const sp = inv(decodeFrom + 0.3, decodeFrom + 0.75, lt);
  if (sp > 0) {
    const so = { size: Math.round(o.size * 0.42), track: 0.7, color: C.white };
    const sy = y + o.size * 0.48;
    const sw = measure(u, 'STUDIO', so);
    text(u, 'STUDIO', CX, sy, { ...so, alpha: sp, glow: 26 });
    const half = maxW / 2;
    const len = lerp(0, half - sw / 2 - 30, ease.outCubic(sp));
    u.fillStyle = C.red;
    u.fillRect(CX - half, sy - so.size * 0.36, len, 4);
    u.fillRect(CX + half - len, sy - so.size * 0.36, len, 4);
  }
}

/** One centred line that wipes in. */
function line(u, lt, t0, str, y, o, maxW = 900) {
  const oo = { ...o };
  oo.size = fit(u, str, maxW, oo);
  const w = measure(u, str, oo);
  wipe(u, lt, t0, CX - w / 2 - 12, y - oo.size, w + 24, oo.size * 1.35, () => text(u, str, CX, y, oo));
}

/** One centred line in white on a solid crimson band. */
function band(u, lt, t0, str, y, o, maxW = 860) {
  const oo = { ...o };
  oo.size = fit(u, str, maxW, oo);
  const w = measure(u, str, oo) + 64;
  const h = oo.size * 1.42;
  wipe(u, lt, t0, CX - w / 2, y - oo.size * 1.02, w, h, () => {
    u.save();
    cutRect(u, CX - w / 2, y - oo.size * 1.02, w, h, 14);
    u.fillStyle = C.red;
    u.shadowColor = C.red;
    u.shadowBlur = 30;
    u.fill();
    u.restore();
    text(u, str, CX, y, oo);
  });
}

// ── clip 1: the announcement ─────────────────────────────────────────────────
function slash(u, lt, t0, x0, y0, x1, y1) {
  const head = ease.outCubic(inv(t0, t0 + 0.14, lt));
  if (head <= 0) return;
  const fade = 1 - inv(t0 + 0.14, t0 + 0.75, lt);
  if (fade <= 0) return;
  const tail = ease.outCubic(inv(t0 + 0.05, t0 + 0.5, lt));
  const ax = lerp(x0, x1, tail);
  const ay = lerp(y0, y1, tail);
  const bx = lerp(x0, x1, head);
  const by = lerp(y0, y1, head);
  const len = Math.hypot(bx - ax, by - ay) || 1;
  const nx = -(by - ay) / len;
  const ny = (bx - ax) / len;
  const wd = 26 * fade;
  u.save();
  u.globalCompositeOperation = 'lighter';
  u.shadowColor = C.red;
  u.shadowBlur = 60;
  u.fillStyle = `rgba(255,235,238,${fade})`;
  u.beginPath();
  u.moveTo(ax, ay);
  u.lineTo((ax + bx) / 2 + nx * wd, (ay + by) / 2 + ny * wd);
  u.lineTo(bx, by);
  u.lineTo((ax + bx) / 2 - nx * wd, (ay + by) / 2 - ny * wd);
  u.closePath();
  u.fill();
  u.restore();
}

/** Light flicker for the horror card: a few dips as it arrives, then steady enough to read. */
const flicker = (t, lt) => {
  const r = hash(Math.floor(t * 30) * 1.91);
  if (lt < 0.9) return r > 0.8 ? 0.7 : r > 0.66 ? 0.3 : 0;
  return r > 0.965 ? 0.4 : 0;
};
const heartPulse = (lt) => HEARTBEATS.reduce((m, hb) => {
  const d = lt - hb;
  return d < 0 ? m : Math.max(m, Math.exp(-d * 9), d > 0.2 ? 0.7 * Math.exp(-Math.abs(d - 0.26) * 14) : 0);
}, 0);

const A = T1;
export const clip1 = {
  name: 'cheristral-announcement',
  duration: A.duration,
  impacts: [
    { t: A.logo.t0, s: 1.25, burst: [CX, 640] },
    { t: A.funded.t0, s: 1.0 },
    { t: A.date.t0, s: 0.85 },
    { t: A.date.t0 + BEAT * 2, s: 0.5 },
    { t: A.date.t0 + BEAT * 3, s: 0.55 },
    { t: A.skills.t0, s: 0.85 },
    { t: A.skills.t0 + BEAT * 7, s: 0.28 },
    { t: A.skills.t0 + BEAT * 9, s: 0.28 },
    { t: A.fight.t0, s: 1.0, burst: [CX, 880] },
    { t: A.fight.t0 + 0.12, s: 0.45 },
    { t: A.fight.t0 + 0.24, s: 0.45 },
    { t: A.horror.t0, s: 0.9 },
    { t: A.end.t0, s: 1.25, burst: [CX, 580] },
    { t: A.end.t0 + BEAT * 2, s: 0.45 },
    { t: A.end.t0 + BAR * 2, s: 0.7 },
  ],
  hud: hud('ANNOUNCEMENT'),
  scenes: [
    {
      intro: true, t0: 0, t1: A.logo.t0,
      look: (lt, dur) => ({ fog: 0.5 * (lt / dur), glow: 0.2 * (lt / dur), embers: 0.4, glitch: 0.16 }),
      draw: buildUp(['> SIGNAL DETECTED', '> ORIGIN: DHAKA, BANGLADESH', '> UNCLOAKING...'], 'CHERISTRAL'),
    },
    {
      // Who we are.
      ...A.logo,
      look: { rays: 1, glowY: 620, glow: 0.8, grid: 0.5, gridY: 1500 },
      draw(u, lt, dur, t, S) {
        const open = ease.outExpo(inv(0, 0.32, lt));
        u.save();
        u.beginPath();
        u.rect(0, 840 - open * 900, W, open * 1800);
        u.clip();
        const ly = 600 + Math.sin(t * 1.5) * 7;
        slam(u, lt, 0, CX, ly, () => logoMark(u, S, CX, ly, 390, 90), { from: 2.6, d: 0.34 });
        wordmark(u, lt, t, 950, 900);
        u.restore();
        line(u, lt, BEAT * 2.5, 'A BANGLADESH-BASED GAME STUDIO', 1190, B({ size: 58, track: 0.08 }));
        band(u, lt, BEAT * 4, 'MULTIPLAYER', 1322, { size: 84, track: 0.08 });
        band(u, lt, BEAT * 5, 'ACTION & HORROR GAMES', 1444, { size: 84, track: 0.06 }, 840);
      },
    },
    {
      // The funding.
      ...A.funded,
      look: { glowY: 820, glow: 0.7, rays: 0.5, raysY: 820 },
      draw(u, lt, dur, t, S) {
        wipe(u, lt, 0.05, CX - 220, 426, 440, 90, () => chip(u, 'ANNOUNCEMENT', CX, 470, { size: 34 }));
        rise(u, lt, 0.08, () => text(u, 'CHERISTRAL STUDIO IS', CX, 660, { size: 74, weight: 600, track: 0.12, color: C.dim }));
        const fo = { size: 370, track: 0.02 };
        fo.size = fit(u, 'FUNDED', 900, fo);
        const funded = (c) => text(c, 'FUNDED', CX, 930, fo);
        slam(u, lt, 0, CX, 830, () => {
          text(u, 'FUNDED', CX + 12, 942, { ...fo, stroke: C.red, lw: 3, alpha: 0.55 });
          text(u, 'FUNDED', CX, 930, { ...fo, glow: 60 });
        }, { from: 2.3 });
        S.sheen(u, funded, 90, 670, 900, 280, inv(0.3, 0.95, lt));
        band(u, lt, BEAT * 1.5, 'BY UAE-BASED INVESTORS', 1070, { size: 88, track: 0.04 }, 840);

        const bp = ease.inOut(inv(BEAT * 2.5, BEAT * 5, lt));
        rise(u, lt, BEAT * 2.5, () => {
          text(u, 'FUNDING SECURED', SAFE.l + 30, 1232, B({ size: 36, track: 0.18, align: 'left', color: C.dim }));
          text(u, `${Math.round(bp * 100)}%`, SAFE.r - 30, 1236, { size: 52, align: 'right', color: C.hot });
          fillBar(u, SAFE.l + 30, 1256, 876, 30, bp);
        });
      },
    },
    {
      // When work starts.
      ...A.date,
      look: { glowY: 1040, glow: 0.7, grid: 0.6, gridY: 1480 },
      draw(u, lt) {
        wipe(u, lt, 0.05, CX - 260, 426, 520, 90, () => chip(u, 'WHAT HAPPENS NEXT', CX, 470, { size: 34 }));
        rise(u, lt, 0.08, () => text(u, 'DEVELOPMENT OF OUR', CX, 660, { size: 74, weight: 600, track: 0.12, color: C.dim }));
        const a = { size: 130, track: 0.03 };
        a.size = fit(u, 'FIRST PROJECT BEGINS', 900, a);
        slam(u, lt, BEAT * 0.6, CX, 740, () => text(u, 'FIRST PROJECT BEGINS', CX, 780, { ...a, glow: 34 }), { from: 1.5 });
        const n = { size: 260, track: 0.03 };
        n.size = fit(u, 'NOVEMBER', 900, n);
        slam(u, lt, BEAT * 2, CX, 960, () => text(u, 'NOVEMBER', CX, 1040, { ...n, glow: 50 }), { from: 2 });
        const y = { size: 400, track: 0.04 };
        y.size = fit(u, '2026', 760, y);
        slam(u, lt, BEAT * 3, CX, 1220, () => text(u, '2026', CX, 1330, { ...y, grad: HOT, glow: 60 }), { from: 2 });
        if (lt > BEAT * 3) {
          const w = lerp(0, 900, ease.outCubic(inv(BEAT * 3, BEAT * 3 + 0.4, lt)));
          u.fillStyle = C.red;
          u.fillRect(CX - w / 2, 1374, w, 6);
        }
      },
    },
    {
      // The year spent learning.
      ...A.skills,
      look: { glowY: 820, glow: 0.45, grid: 0.7, gridY: 1560 },
      draw(u, lt) {
        const big = { size: 560 };
        big.size = fit(u, '2026', 1010, big);
        u.save();
        const sc = 1 + lt * 0.012;
        u.translate(CX, 800);
        u.scale(sc, sc);
        u.translate(-CX, -800);
        text(u, '2026', CX, 990, { ...big, stroke: 'rgba(255,26,71,0.15)', lw: 4, alpha: inv(0, 0.25, lt) });
        u.restore();

        wipe(u, lt, 0.05, CX - 280, 426, 560, 90, () => chip(u, '2026 // PREPARATION', CX, 470, { size: 34 }));
        rise(u, lt, 0.08, () => text(u, 'WE WORKED HARD ALL YEAR', CX, 650, { size: 68, weight: 600, track: 0.1, color: C.dim }));
        const a = { size: 180, track: 0.02 };
        a.size = fit(u, 'TO LEARN THE', 900, a);
        slam(u, lt, BEAT * 0.6, CX, 760, () => text(u, 'TO LEARN THE', CX, 812, { ...a, glow: 36 }), { from: 1.5 });
        const b = { size: 220, track: 0.02 };
        b.size = fit(u, 'ESSENTIALS', 900, b);
        slam(u, lt, BEAT * 1.4, CX, 940, () => text(u, 'ESSENTIALS', CX, 996, { ...b, grad: HOT, glow: 46 }), { from: 1.6 });
        line(u, lt, BEAT * 3, 'EVERYTHING IT TAKES TO RUN A STUDIO', 1092, B({ size: 50, weight: 500, track: 0.06, color: C.dim }));

        rise(u, lt, BEAT * 4, () => text(u, 'SKILLS UNLOCKED', SAFE.l + 30, 1216, B({ size: 36, track: 0.24, align: 'left', color: C.hot })));
        [['MANAGEMENT', BEAT * 5, BEAT * 7], ['DEVELOPMENT', BEAT * 7, BEAT * 9]].forEach(([label, from, to], i) => {
          const y = 1306 + i * 140;
          rise(u, lt, from - 0.15, () => {
            const p = ease.inOut(inv(from, to, lt));
            text(u, label, SAFE.l + 30, y, { size: 64, track: 0.06, align: 'left' });
            fillBar(u, SAFE.l + 30, y + 22, 876, 30, p);
            const done = inv(to, to + 0.18, lt);
            if (done > 0) {
              u.save();
              const s = lerp(1.7, 1, ease.outExpo(done));
              u.translate(SAFE.r - 30, y - 18);
              u.scale(s, s);
              text(u, 'LEVEL UP', 0, 18, { size: 50, align: 'right', color: C.hot, glow: 22, alpha: done });
              u.restore();
            }
          });
        });
      },
    },
    {
      // Game one.
      ...A.fight,
      look: { fogA: '#ff5a2a', fogB: '#7a0f1c', glowColor: '255,70,40', glowY: 880, glow: 0.75, embers: 1.7, floor: '#210707' },
      draw(u, lt) {
        u.save();
        u.translate(CX, H / 2);
        u.rotate(-0.045);
        u.translate(-CX, -H / 2);

        // versus-style health bars
        const hp = 1 - 0.27 * (inv(0, 0.05, lt) + inv(0.12, 0.17, lt) + inv(0.24, 0.29, lt));
        rise(u, lt, 0, () => {
          fillBar(u, 110, 480, 380, 30, 1, { from: '#ff8a3d', to: '#ffd27a' });
          fillBar(u, 590, 480, 380, 30, hp);
          text(u, 'P1', 110, 460, B({ size: 32, track: 0.1, align: 'left' }));
          text(u, 'P2', 970, 460, B({ size: 32, track: 0.1, align: 'right' }));
          text(u, 'VS', CX, 510, { size: 60, color: C.hot });
        }, { d: 0.2, dy: -30 });

        wipe(u, lt, 0.1, CX - 200, 590, 400, 96, () => chip(u, 'PROJECT 01', CX, 636, { size: 38 }));
        const a = { size: 180, track: 0.02 };
        a.size = fit(u, 'STORY-BASED', 880, a);
        slam(u, lt, 0.06, CX, 800, () => text(u, 'STORY-BASED', CX, 850, { ...a, glow: 40, glowColor: '#ff5a2a' }), { from: 2 });
        const b = { size: 200, track: 0.02 };
        b.size = fit(u, 'FIGHTING GAME', 900, b);
        slam(u, lt, 0.28, CX, 960, () => text(u, 'FIGHTING GAME', CX, 1010, { ...b, grad: ['#fff1d6', '#ff3a2a'], glow: 50, glowColor: '#ff3a1a' }), { from: 2 });
        slam(u, lt, BEAT * 2, CX, 1150, () => chip(u, 'UNIQUE PROGRESSION SYSTEM', CX, 1150, { size: 42 }), { from: 1.4 });
        slam(u, lt, BEAT * 3, CX, 1270, () => chip(u, 'MULTIPLAYER', CX, 1270, { size: 46 }), { from: 1.4 });

        const combo = inv(0.3, 0.42, lt);
        if (combo > 0) {
          u.save();
          u.translate(780, 1420);
          u.rotate(-0.1);
          const s = lerp(2.2, 1, ease.outExpo(combo));
          u.scale(s, s);
          text(u, '3 HIT COMBO', 0, 0, { size: 64, color: '#ffd27a', glow: 30, glowColor: '#ff8a3d', alpha: combo });
          u.restore();
        }
        u.restore();

        slash(u, lt, 0.0, 1180, 360, -100, 1260);
        slash(u, lt, 0.12, -100, 520, 1180, 1400);
        slash(u, lt, 0.24, 1180, 760, -100, 1540);
      },
    },
    {
      // Game two.
      ...A.horror,
      look: (lt, dur, t) => ({
        fogA: '#8fb4cc', fogB: '#1c2a36', glowColor: '130,170,205', glowY: 980, glow: 0.3, floor: '#070b0f',
        embers: 0.35, emberColor: 'cold', scan: 0.1, grain: 0.14, vignette: 0.9,
        redVignette: 0.24 * heartPulse(lt), dark: flicker(t, lt), glitch: lt < 0.9 ? 0.1 : 0, ca: 1.5, zoom: lt * 0.008,
      }),
      draw(u, lt, dur, t) {
        // someone standing in the fog
        const fig = inv(0.6, 2.2, lt) * 0.8;
        if (fig > 0) {
          u.save();
          u.filter = 'blur(14px)';
          u.globalAlpha = fig;
          u.fillStyle = '#000';
          u.beginPath();
          u.ellipse(CX + 30, 1392, 44, 56, 0, 0, Math.PI * 2);
          u.fill();
          u.beginPath();
          u.moveTo(CX - 50, 1460);
          u.lineTo(CX + 110, 1460);
          u.lineTo(CX + 150, 1920);
          u.lineTo(CX - 90, 1920);
          u.closePath();
          u.fill();
          u.restore();
        }
        const jx = lt < 0.9 ? (hash(Math.floor(t * 30) * 5.3) - 0.5) * 6 : 0;
        const cold = { color: C.cold, fill: 'rgba(160,200,230,0.1)' };
        wipe(u, lt, 0.1, CX - 200, 530, 400, 96, () => chip(u, 'PROJECT 02', CX, 576, { size: 38, ...cold }));
        const a = { size: 150, track: 0.1 };
        a.size = fit(u, 'PSYCHOLOGICAL', 900, a);
        rise(u, lt, 0.1, () => text(u, 'PSYCHOLOGICAL', CX + jx, 790, { ...a, color: '#dfeefa' }), { d: 0.6, dy: 14 });
        const b = { size: 380, track: 0.03 };
        b.size = fit(u, 'HORROR', 900, b);
        const ha = inv(0.3, 0.5, lt) * (lt < 0.9 && hash(Math.floor(t * 30) * 2.7) > 0.8 ? 0.45 : 1);
        if (ha > 0) {
          text(u, 'HORROR', CX - jx * 2, 1064, { ...b, color: C.red, alpha: 0.12 * ha });
          text(u, 'HORROR', CX + jx, 1080, { ...b, grad: ['#ff7088', '#d1002a'], glow: 30, glowColor: '#ff0030', alpha: ha });
        }
        rise(u, lt, BEAT * 2.5, () => chip(u, 'MULTIPLAYER', CX, 1210, { size: 46, ...cold }), { d: 0.5 });
      },
    },
    {
      // Where to find out more.
      ...A.end,
      look: { rays: 0.9, glowY: 580, glow: 0.8, grid: 0.6, gridY: 1520 },
      draw(u, lt, dur, t, S) {
        const ly = 540 + Math.sin(t * 1.5) * 6;
        slam(u, lt, 0, CX, ly, () => logoMark(u, S, CX, ly, 310), { from: 2.4 });
        wordmark(u, lt, t, 850, 840, 0.05);
        rise(u, lt, BEAT * 1.4, () => {
          text(u, 'MORE INFORMATION', CX, 1104, B({ size: 46, track: 0.3, color: C.dim }));
          for (let i = 0; i < 3; i++) {
            const y = 1136 + i * 18 + ((t * 2.2) % 1) * 8;
            u.strokeStyle = `rgba(255,26,71,${0.9 - i * 0.25})`;
            u.lineWidth = 5;
            u.beginPath();
            u.moveTo(CX - 24, y);
            u.lineTo(CX, y + 14);
            u.lineTo(CX + 24, y);
            u.stroke();
          }
        });
        slam(u, lt, BEAT * 2, CX, 1310, () => {
          const pulse = 0.5 + 0.5 * Math.sin((t * Math.PI * 2) / BEAT);
          u.save();
          cutRect(u, 84, 1216, 912, 196, 28);
          u.fillStyle = `rgba(255,26,71,${0.16 + 0.06 * pulse})`;
          u.fill();
          u.shadowColor = C.red;
          u.shadowBlur = 30 + 20 * pulse;
          u.strokeStyle = C.red;
          u.lineWidth = 4;
          u.stroke();
          u.restore();
          const o = { size: 150, track: 0.05 };
          o.size = fit(u, 'CHERISTRAL.COM', 820, o);
          text(u, 'CHERISTRAL.COM', CX, 1354, { ...o, glow: 30 });
        }, { from: 1.7 });
        line(u, lt, BAR, 'DEVELOPMENT BEGINS NOVEMBER 2026', 1500, B({ size: 44, weight: 500, track: 0.1, color: C.dim }));
      },
    },
  ],
};

// ── clip 2: hiring ───────────────────────────────────────────────────────────
const ROLES = [
  {
    icon: 'qa',
    title: ['QA TESTERS'],
    rows: [
      ['TYPE', 'VOLUNTARY'],
      ['REWARD', 'OPPORTUNITY FOR A % OF GAME REVENUE AFTER RELEASE'],
    ],
  },
  {
    icon: 'video',
    title: ['VIDEO EDITOR', '/ SOCIAL MEDIA'],
    rows: [
      ['REWARD', 'PAID PER PROJECT'],
      ['OR', 'PAID BY REVENUE % FROM YOUR WORK'],
    ],
  },
  {
    icon: 'story',
    titleMax: 124, // smaller heading, so the three rows below can stay large
    title: ['NARRATIVE', 'DESIGNER'],
    rows: [
      ['THE JOB', 'ALL CHARACTER DIALOGUE, STORY AND THE FEEL OF THE GAME'],
      ['REQUIREMENT', 'NO PROGRAMMING KNOWLEDGE REQUIRED'],
      ['REWARD', 'PAID BY % OF GAME REVENUE AFTER RELEASE'],
    ],
  },
];

function icon(u, kind, cx, cy, s = 1) {
  u.save();
  u.translate(cx, cy);
  u.scale(s, s);
  u.strokeStyle = '#fff';
  u.fillStyle = '#fff';
  u.lineWidth = 5;
  u.lineJoin = 'round';
  u.lineCap = 'round';
  u.beginPath();
  if (kind === 'qa') {
    u.arc(0, 0, 24, 0, Math.PI * 2);
    for (const [x, y] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) { u.moveTo(x * 14, y * 14); u.lineTo(x * 36, y * 36); }
    u.stroke();
    u.beginPath();
    u.arc(0, 0, 5, 0, Math.PI * 2);
    u.fill();
  } else if (kind === 'video') {
    u.roundRect(-34, -26, 68, 52, 8);
    u.stroke();
    u.beginPath();
    u.moveTo(-9, -13); u.lineTo(14, 0); u.lineTo(-9, 13); u.closePath();
    u.fill();
  } else if (kind === 'story') {
    u.moveTo(-34, -26); u.lineTo(34, -26); u.lineTo(34, 14); u.lineTo(-8, 14); u.lineTo(-22, 30); u.lineTo(-22, 14); u.lineTo(-34, 14); u.closePath();
    u.stroke();
    u.beginPath();
    u.moveTo(-20, -12); u.lineTo(20, -12); u.moveTo(-20, 1); u.lineTo(8, 1);
    u.stroke();
  } else if (kind === 'plane') {
    u.moveTo(-34, -4); u.lineTo(34, -28); u.lineTo(10, 30); u.lineTo(-2, 8); u.closePath();
    u.moveTo(-2, 8); u.lineTo(34, -28);
    u.stroke();
  } else if (kind === 'mail') {
    u.rect(-34, -24, 68, 48);
    u.moveTo(-34, -24); u.lineTo(0, 6); u.lineTo(34, -24);
    u.stroke();
  } else if (kind === 'globe') {
    u.arc(0, 0, 32, 0, Math.PI * 2);
    u.ellipse(0, 0, 14, 32, 0, 0, Math.PI * 2);
    u.moveTo(-32, 0); u.lineTo(32, 0);
    u.stroke();
  }
  u.restore();
}

function badge(u, kind, cx, cy, r = 62) {
  u.save();
  u.beginPath();
  for (let i = 0; i < 6; i++) {
    const a = (Math.PI / 3) * i + Math.PI / 6;
    u[i ? 'lineTo' : 'moveTo'](cx + Math.cos(a) * r, cy + Math.sin(a) * r);
  }
  u.closePath();
  u.fillStyle = 'rgba(255,26,71,0.22)';
  u.fill();
  u.shadowColor = C.red;
  u.shadowBlur = 26;
  u.strokeStyle = C.red;
  u.lineWidth = 4;
  u.stroke();
  u.restore();
  icon(u, kind, cx, cy, r / 62);
}

function panel(u, x, y, w, h, cut = 30) {
  u.save();
  cutRect(u, x, y, w, h, cut);
  u.fillStyle = 'rgba(9,7,11,0.82)';
  u.fill();
  u.shadowColor = C.red;
  u.shadowBlur = 26;
  u.strokeStyle = 'rgba(255,26,71,0.9)';
  u.lineWidth = 3;
  u.stroke();
  u.restore();
}

function roleScene(i) {
  const role = ROLES[i];
  return (u, lt) => {
    wipe(u, lt, 0.02, SAFE.l + 20, 400, 360, 96, () => chip(u, 'OPEN ROLES', SAFE.l + 30, 446, { size: 34, align: 'left' }));
    rise(u, lt, 0.02, () => {
      text(u, `0${i + 1}`, SAFE.r - 124, 474, { size: 96, align: 'right', grad: HOT, glow: 26 });
      text(u, '/ 03', SAFE.r - 30, 470, { size: 52, weight: 600, align: 'right', color: C.dim });
    }, { d: 0.2, dy: -20 });

    // Lay the card out first, so it is exactly as tall as its content and sits centred.
    const X = 84, Wd = 912, inner = Wd - 100, AREA_Y = 524, AREA_H = 1080;
    const to = { size: role.titleMax ?? 170, track: 0.02 };
    to.size = Math.min(...role.title.map((s) => fit(u, s, inner - 30, to)));
    const titleH = role.title.length * to.size * 0.94;
    let vo, lh, blocks, rowsH, Ht;
    for (let size = 62; size >= 30; size -= 2) {
      vo = B({ size, weight: 500, track: 0.02 });
      lh = Math.round(size * 1.28);
      blocks = role.rows.map(([k, v]) => ({ k, lines: wrap(u, v, inner, vo) }));
      rowsH = blocks.reduce((sum, b) => sum + 56 + b.lines.length * lh, 0) + (blocks.length - 1) * 40;
      Ht = 180 + titleH + 76 + rowsH + 50;
      if (Ht <= AREA_H) break;
    }
    const Y = AREA_Y + (AREA_H - Ht) / 2;

    // the card flies in from the right
    const p = ease.outExpo(inv(0, 0.34, lt));
    u.save();
    u.translate((1 - p) * W, 0);
    u.globalAlpha = clamp(p * 3);
    panel(u, X, Y, Wd, Ht);
    u.fillStyle = C.red;
    u.fillRect(X + 30, Y, 240, 8);
    text(u, `ROLE 0${i + 1}`, X + 50, Y + 94, B({ size: 34, track: 0.28, align: 'left', color: C.hot }));
    badge(u, role.icon, X + Wd - 116, Y + 110, 62);

    let y = Y + 180 + to.size * 0.74;
    role.title.forEach((s, k) => {
      const ty = y;
      slam(u, lt, 0.12 + k * 0.1, X + 50 + 300, ty - to.size * 0.3, () => text(u, s, X + 50, ty, { ...to, align: 'left', glow: 30, ...(k ? { grad: HOT } : {}) }), { from: 1.5 });
      y += to.size * 0.94;
    });
    y = Y + 180 + titleH + 28;
    const dw = lerp(0, inner, ease.outCubic(inv(0.3, 0.7, lt)));
    u.fillStyle = 'rgba(255,255,255,0.3)';
    u.fillRect(X + 50, y, dw, 3);
    u.fillStyle = C.red;
    u.fillRect(X + 50, y - 2, Math.min(dw, 130), 7);
    y += 48 + 36;

    blocks.forEach((b, k) => {
      const yy = y;
      rise(u, lt, BEAT * (1.5 + k * 1.5), () => {
        u.fillStyle = C.red;
        u.fillRect(X + 50, yy - 26, 9, 30);
        text(u, b.k, X + 74, yy, B({ size: 34, track: 0.24, align: 'left', color: C.hot }));
        b.lines.forEach((s, n) => text(u, s, X + 50, yy + 16 + (n + 1) * lh - lh * 0.22, { ...vo, align: 'left' }));
      }, { dy: 26 });
      y += 56 + b.lines.length * lh + 40;
    });
    u.restore();
  };
}

function contactRow(u, lt, t0, y, kind, label, value) {
  const X = 84, Wd = 912, Ht = 196;
  const p = ease.outExpo(inv(t0, t0 + 0.34, lt));
  if (p <= 0) return;
  u.save();
  u.translate((1 - p) * W, 0);
  u.globalAlpha = clamp(p * 3);
  panel(u, X, y, Wd, Ht, 24);
  badge(u, kind, X + 108, y + Ht / 2, 62);
  text(u, label, X + 204, y + 68, B({ size: 32, track: 0.22, align: 'left', color: C.hot }));
  const o = B({ size: 78, weight: 700, track: 0 });
  o.size = fit(u, value, Wd - 204 - 40, o);
  text(u, value, X + 204, y + 148, { ...o, align: 'left' });
  u.restore();
}

const Hh = T2;
export const clip2 = {
  name: 'cheristral-hiring',
  duration: Hh.duration,
  impacts: [
    { t: Hh.open.t0, s: 1.25, burst: [CX, 520] },
    { t: Hh.open.t0 + BAR * 2, s: 0.8 },
    { t: Hh.qa.t0, s: 0.85 },
    { t: Hh.video.t0, s: 0.85 },
    { t: Hh.story.t0, s: 0.85 },
    { t: Hh.contact.t0, s: 1.2, burst: [CX, 560] },
    { t: Hh.contact.t0 + BAR * 3, s: 0.7 },
  ],
  hud: hud('NOW HIRING'),
  scenes: [
    {
      intro: true, t0: 0, t1: Hh.open.t0,
      look: (lt, dur) => ({ fog: 0.5 * (lt / dur), glow: 0.2 * (lt / dur), embers: 0.4, glitch: 0.16 }),
      draw: buildUp(['> INCOMING TRANSMISSION', '> FROM: CHERISTRAL STUDIO', '> STATUS: RECRUITING'], 'RECRUITING'),
    },
    {
      // Restructured, and recruiting.
      ...Hh.open,
      look: { rays: 1, glowY: 520, glow: 0.8, grid: 0.5, gridY: 1540 },
      draw(u, lt, dur, t, S) {
        const ly = 510 + Math.sin(t * 1.5) * 6;
        slam(u, lt, 0, CX, ly, () => logoMark(u, S, CX, ly, 260), { from: 2.6, d: 0.34 });
        rise(u, lt, 0.1, () => text(u, 'CHERISTRAL STUDIO', CX, 720, { size: 60, track: 0.3, color: C.dim }), { d: 0.25 });
        const a = { size: 150, track: 0.02 };
        a.size = fit(u, "WE'VE RESTRUCTURED", 900, a);
        slam(u, lt, 0.2, CX, 860, () => text(u, "WE'VE RESTRUCTURED", CX, 900, { ...a, glow: 36 }), { from: 1.6 });
        line(u, lt, BEAT * 1.5, 'FOR DEVELOPMENT', 1016, { size: 104, track: 0.12, color: C.dim });
        slam(u, lt, BAR * 2, CX, 1220, () => {
          u.save();
          cutRect(u, 72, 1116, 936, 210, 28);
          u.fillStyle = 'rgba(255,26,71,0.22)';
          u.fill();
          u.shadowColor = C.red;
          u.shadowBlur = 36;
          u.strokeStyle = C.red;
          u.lineWidth = 4;
          u.stroke();
          u.restore();
          const b = { size: 180, track: 0.03 };
          b.size = fit(u, 'NOW RECRUITING', 860, b);
          text(u, 'NOW RECRUITING', CX, 1266, { ...b, glow: 36 });
        }, { from: 2 });
        line(u, lt, BAR * 2 + BEAT, "WE'RE LOOKING FOR NEW PEOPLE", 1420, B({ size: 54, weight: 500, track: 0.05 }));
        line(u, lt, BAR * 2 + BEAT * 1.6, 'TO JOIN US', 1496, B({ size: 54, weight: 500, track: 0.05 }));
      },
    },
    { ...Hh.qa, look: { glowY: 1000, glow: 0.5 }, draw: roleScene(0) },
    { ...Hh.video, look: { glowY: 1000, glow: 0.5, fogB: '#4a1050' }, draw: roleScene(1) },
    { ...Hh.story, look: { glowY: 1000, glow: 0.5, fogA: '#ff4a2a' }, draw: roleScene(2) },
    {
      // How to reach us.
      ...Hh.contact,
      look: { rays: 0.8, raysY: 560, glowY: 620, glow: 0.7, grid: 0.6, gridY: 1560 },
      draw(u, lt, dur, t, S) {
        const a = { size: 200, track: 0.03 };
        a.size = fit(u, 'JOIN THE TEAM', 900, a);
        slam(u, lt, 0, CX, 540, () => {
          text(u, 'JOIN THE TEAM', CX + 10, 600, { ...a, stroke: C.red, lw: 3, alpha: 0.55 });
          text(u, 'JOIN THE TEAM', CX, 590, { ...a, glow: 50 });
        }, { from: 2.2 });
        line(u, lt, BEAT, 'FOR MORE DETAILS', 690, B({ size: 44, track: 0.3, color: C.dim }));
        contactRow(u, lt, BEAT * 1.5, 750, 'plane', 'DM ON INSTAGRAM', '@jinanplayz');
        contactRow(u, lt, BEAT * 2.5, 972, 'mail', 'EMAIL', 'ceo@cheristral.com');
        contactRow(u, lt, BEAT * 3.5, 1194, 'globe', 'WEBSITE', 'cheristral.com');
        rise(u, lt, BEAT * 5, () => {
          const o = { size: 60, track: 0.2 };
          const tw = measure(u, 'CHERISTRAL STUDIO', o);
          const x0 = CX - (tw + 120) / 2;
          logoMark(u, S, x0 + 48, 1486, 100, 30);
          text(u, 'CHERISTRAL STUDIO', x0 + 120, 1508, { ...o, align: 'left' });
        });
      },
    },
  ],
};

for (const clip of [clip1, clip2]) for (const s of clip.scenes) s.clip = clip;
export const CLIPS = { 1: clip1, 2: clip2 };
