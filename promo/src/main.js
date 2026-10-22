// Entry point. Reads ?mode= and runs it. See server.mjs for how it is launched.
import { log, done } from './io.js';

const params = new URLSearchParams(location.search);
const mode = params.get('mode') || 'probe';

async function probe() {
  const out = { ua: navigator.userAgent, video: [], audio: [] };
  for (const hw of ['prefer-software', 'prefer-hardware']) {
    for (const codec of ['avc1.640028', 'avc1.4d0028', 'avc1.42e028', 'avc1.420028']) {
      try {
        const s = await VideoEncoder.isConfigSupported({ codec, width: 1080, height: 1920, bitrate: 16e6, framerate: 30, hardwareAcceleration: hw, avc: { format: 'avc' } });
        out.video.push(`${codec} ${hw}: ${s.supported}`);
      } catch (e) { out.video.push(`${codec} ${hw}: error ${e.message}`); }
    }
  }
  for (const codec of ['mp4a.40.2', 'opus']) {
    try {
      const s = await AudioEncoder.isConfigSupported({ codec, sampleRate: 48000, numberOfChannels: 2, bitrate: 192000 });
      out.audio.push(`${codec}: ${s.supported}`);
    } catch (e) { out.audio.push(`${codec}: error ${e.message}`); }
  }
  await Promise.race([Promise.all([document.fonts.load('700 80px Rajdhani'), document.fonts.load('500 40px "Space Grotesk"')]), new Promise((r) => setTimeout(r, 8000))]);
  out.fonts = { rajdhani: document.fonts.check('700 80px Rajdhani'), grotesk: document.fonts.check('500 40px "Space Grotesk"') };
  const c = document.createElement('canvas').getContext('2d');
  out.canvas = { letterSpacing: 'letterSpacing' in c, filter: 'filter' in c };
  await log(JSON.stringify(out, null, 1));
}

try {
  if (mode === 'probe') await probe();
  else {
    const { run } = await import('./run.js');
    await run(mode, params);
  }
  await done('OK');
} catch (e) {
  await log(`ERROR ${e?.stack || e}`);
  await done('FAIL');
}
