// The render modes behind ?mode=. See server.mjs for the command line.
import { Stage, W, H, FPS } from './gfx.js';
import { CLIPS } from './clips.js';
import { log, save } from './io.js';

async function loadAssets() {
  const faces = ['500 40px Rajdhani', '600 40px Rajdhani', '700 40px Rajdhani', '400 40px "Space Grotesk"', '500 40px "Space Grotesk"', '600 40px "Space Grotesk"', '700 40px "Space Grotesk"'];
  await Promise.race([Promise.all(faces.map((f) => document.fonts.load(f))), new Promise((r) => setTimeout(r, 10000))]);
  const missing = faces.filter((f) => !document.fonts.check(f));
  if (missing.length) await log(`WARNING fonts not loaded: ${missing.join(', ')}`);
  const logo = new Image();
  logo.src = '/public/logo.png';
  await logo.decode();
  return { logo };
}

const toBlob = (canvas, type = 'image/jpeg', q = 0.9) => new Promise((r) => canvas.toBlob(r, type, q));

/** A grid of small frames in one image, for checking a clip at a glance. */
async function sheet(stage, clip, times, cols, scale) {
  const tw = Math.round(W * scale);
  const th = Math.round(H * scale);
  const rows = Math.ceil(times.length / cols);
  const c = document.createElement('canvas');
  c.width = tw * cols;
  c.height = th * rows;
  const x = c.getContext('2d');
  times.forEach((t, i) => {
    const f = stage.frame(clip, t);
    const px = (i % cols) * tw;
    const py = Math.floor(i / cols) * th;
    x.drawImage(f, px, py, tw, th);
    x.fillStyle = '#000';
    x.fillRect(px, py, 74, 24);
    x.fillStyle = '#0f0';
    x.font = '16px monospace';
    x.fillText(`${t.toFixed(2)}s`, px + 6, py + 17);
  });
  return c;
}

export async function run(mode, params) {
  const clip = CLIPS[params.get('clip') || '1'];
  const assets = await loadAssets();
  const stage = new Stage(assets);
  const times = (params.get('times') || '').split(',').filter(Boolean).map(Number);

  if (mode === 'stills') {
    const scale = Number(params.get('scale') || 0.5);
    for (const t of times) {
      const f = stage.frame(clip, t);
      const s = document.createElement('canvas');
      s.width = W * scale;
      s.height = H * scale;
      s.getContext('2d').drawImage(f, 0, 0, s.width, s.height);
      await save(`${clip.name}-${t.toFixed(2)}.jpg`, await toBlob(s));
    }
    return;
  }

  if (mode === 'sheet') {
    const cols = Number(params.get('cols') || 4);
    const scale = Number(params.get('scale') || 0.3);
    const list = times.length ? times : Array.from({ length: 16 }, (_, i) => ((i + 0.5) / 16) * clip.duration);
    const t0 = performance.now();
    const c = await sheet(stage, clip, list, cols, scale);
    await log(`${list.length} frames in ${Math.round(performance.now() - t0)} ms`);
    await save(`${clip.name}-${params.get('tag') || 'sheet'}.jpg`, await toBlob(c, 'image/jpeg', 0.88));
    return;
  }

  const { renderAudio, renderVideo, verify } = await import('./encode.js');
  if (mode === 'audio') return renderAudio(clip, params);
  if (mode === 'video') return renderVideo(stage, clip, params);
  if (mode === 'verify') return verify(stage, clip, params);
  throw new Error(`unknown mode ${mode}`);
}

export { FPS };
