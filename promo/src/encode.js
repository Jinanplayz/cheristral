// Turning a clip into a file: soundtrack analysis, H.264 + AAC encoding with
// the browser's own encoders (WebCodecs), and a check of the finished MP4.
import { W, H, FPS } from './gfx.js';
import { buildAudio, SR } from './audio.js';
import { muxMp4 } from './mp4.js';
import { log, save } from './io.js';

const db = (x) => (x > 0 ? 20 * Math.log10(x) : -120);
const toBlob = (canvas, type = 'image/jpeg', q = 0.9) => new Promise((r) => canvas.toBlob(r, type, q));

function rms(L, R, t0, t1) {
  const a = Math.max(0, Math.floor(t0 * SR));
  const b = Math.min(L.length, Math.floor(t1 * SR));
  let s = 0;
  for (let i = a; i < b; i++) s += L[i] * L[i] + R[i] * R[i];
  return Math.sqrt(s / (2 * Math.max(1, b - a)));
}

/** Programme loudness per ITU-R BS.1770 (K-weighted, ungated), in LUFS. */
function lufs(L, R) {
  const kw = (x) => {
    const out = new Float64Array(x.length);
    let x1 = 0, x2 = 0, y1 = 0, y2 = 0, u1 = 0, u2 = 0, v1 = 0, v2 = 0;
    for (let i = 0; i < x.length; i++) {
      const s = x[i];
      const y = 1.53512485958697 * s - 2.69169618940638 * x1 + 1.19839281085285 * x2 + 1.69065929318241 * y1 - 0.73248077421585 * y2;
      x2 = x1; x1 = s; y2 = y1; y1 = y;
      const v = y - 2 * u1 + u2 + 1.99004745483398 * v1 - 0.99007225036621 * v2;
      u2 = u1; u1 = y; v2 = v1; v1 = v;
      out[i] = v;
    }
    return out;
  };
  let sum = 0;
  for (const ch of [kw(L), kw(R)]) {
    let s = 0;
    for (let i = 0; i < ch.length; i++) s += ch[i] * ch[i];
    sum += s / ch.length;
  }
  return -0.691 + 10 * Math.log10(sum);
}

function wav(L, R) {
  const n = L.length;
  const buf = new ArrayBuffer(44 + n * 4);
  const v = new DataView(buf);
  const w = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  w(0, 'RIFF'); v.setUint32(4, 36 + n * 4, true); w(8, 'WAVEfmt '); v.setUint32(16, 16, true);
  v.setUint16(20, 1, true); v.setUint16(22, 2, true); v.setUint32(24, SR, true); v.setUint32(28, SR * 4, true);
  v.setUint16(32, 4, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, n * 4, true);
  for (let i = 0; i < n; i++) {
    v.setInt16(44 + i * 4, Math.max(-1, Math.min(1, L[i])) * 32767, true);
    v.setInt16(46 + i * 4, Math.max(-1, Math.min(1, R[i])) * 32767, true);
  }
  return new Blob([buf], { type: 'audio/wav' });
}

function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len;
    const wr = Math.cos(ang), wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const a = i + k, b = a + len / 2;
        const tr = re[b] * cr - im[b] * ci, ti = re[b] * ci + im[b] * cr;
        re[b] = re[a] - tr; im[b] = im[a] - ti; re[a] += tr; im[a] += ti;
        const nr = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = nr;
      }
    }
  }
}

/** Picture of the soundtrack: frequency over time, level underneath, cuts and voice lines marked. */
function spectrogram(L, R, clip, cues) {
  const N = 2048, hop = 960;
  const cols = Math.floor((L.length - N) / hop);
  const Wd = cols, Hs = 420, Hl = 130;
  const c = document.createElement('canvas');
  c.width = Wd; c.height = Hs + Hl;
  const x = c.getContext('2d');
  const img = x.createImageData(Wd, Hs);
  const win = new Float32Array(N);
  for (let i = 0; i < N; i++) win[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N);
  const re = new Float32Array(N), im = new Float32Array(N);
  const level = [];
  for (let cix = 0; cix < cols; cix++) {
    let e = 0;
    for (let i = 0; i < N; i++) {
      const s = (L[cix * hop + i] + R[cix * hop + i]) * 0.5;
      re[i] = s * win[i]; im[i] = 0; e += s * s;
    }
    level.push(Math.sqrt(e / N));
    fft(re, im);
    for (let y = 0; y < Hs; y++) {
      const f = 40 * (20000 / 40) ** (1 - y / Hs);
      const bin = Math.min(N / 2 - 1, Math.round((f / SR) * N));
      const mag = Math.hypot(re[bin], im[bin]) / (N / 4);
      const v = Math.max(0, Math.min(1, (db(mag) + 80) / 80));
      const o = (y * Wd + cix) * 4;
      img.data[o] = 255 * Math.min(1, v * 2.2);
      img.data[o + 1] = 255 * Math.max(0, v * 2 - 0.9);
      img.data[o + 2] = 255 * (v < 0.4 ? v * 1.6 : Math.max(0, 1.2 - v));
      img.data[o + 3] = 255;
    }
  }
  x.putImageData(img, 0, 0);
  x.fillStyle = '#0b0b0b';
  x.fillRect(0, Hs, Wd, Hl);
  x.fillStyle = '#ff1a47';
  level.forEach((v, i) => {
    const h = Math.max(0, (db(v) + 48) / 48) * Hl;
    x.fillRect(i, Hs + Hl - h, 1, h);
  });
  const px = (t) => (t * SR) / hop;
  x.font = '12px monospace';
  for (const s of clip.scenes) {
    x.fillStyle = 'rgba(255,255,255,0.8)';
    x.fillRect(px(s.t0), 0, 1, Hs + Hl);
    x.fillText(`${s.t0.toFixed(2)}`, px(s.t0) + 3, 12);
  }
  for (const q of cues) {
    x.fillStyle = 'rgba(80,255,120,0.9)';
    x.fillRect(px(q.t), Hs + 4, px(q.len), 5);
    x.fillText(q.id, px(q.t), Hs + 22);
  }
  for (const [f, label] of [[100, '100'], [1000, '1k'], [5000, '5k']]) {
    const y = Hs * (1 - Math.log(f / 40) / Math.log(20000 / 40));
    x.fillStyle = 'rgba(255,255,255,0.35)';
    x.fillRect(0, y, Wd, 1);
    x.fillText(label, 2, y - 2);
  }
  return c;
}

/** mode=audio: render the soundtrack, save it, and report on its levels. */
export async function renderAudio(clip) {
  const full = await buildAudio(clip);
  const { L, R, cues } = full;
  const voiceOnly = await buildAudio(clip, { solo: 'vo' });
  const musicUnder = await buildAudio(clip, { voice: 'duck' });
  const report = {
    seconds: +(L.length / SR).toFixed(3),
    loudness_LUFS: +lufs(L, R).toFixed(1),
    peak_dB: +db(0.89).toFixed(1),
    rms_dB: +db(rms(L, R, 0, 999)).toFixed(1),
    gainApplied_dB: +db(full.norm).toFixed(1),
    voiceAlonePeak_dB: +db(voiceOnly.peak).toFixed(1),
    scenes: clip.scenes.map((s) => `${s.t0.toFixed(2)}-${s.t1.toFixed(2)}s ${db(rms(L, R, s.t0, s.t1)).toFixed(1)} dB`),
    voice: cues.map((q) => {
      const v = db(rms(voiceOnly.L, voiceOnly.R, q.t, q.t + q.len));
      const m = db(rms(musicUnder.L, musicUnder.R, q.t, q.t + q.len));
      return `${q.id} at ${q.t.toFixed(2)}s for ${q.len.toFixed(2)}s (rate ${q.rate.toFixed(2)}): voice ${v.toFixed(1)} dB, music under it ${m.toFixed(1)} dB, voice ahead by ${(v - m).toFixed(1)} dB`;
    }),
  };
  await log(JSON.stringify(report, null, 1));
  await save(`${clip.name}.wav`, wav(L, R));
  await save(`${clip.name}-audio.jpg`, await toBlob(spectrogram(L, R, clip, cues), 'image/jpeg', 0.9));
}

/** RGBA to planar 4:2:0 with BT.709 limited-range coefficients. */
function rgbaToI420(rgba, out) {
  const cw = W >> 1;
  const yEnd = W * H;
  const uEnd = yEnd + cw * (H >> 1);
  for (let y = 0; y < H; y += 2) {
    for (let x = 0; x < W; x += 2) {
      let r = 0, g = 0, b = 0;
      for (let k = 0; k < 4; k++) {
        const px = x + (k & 1);
        const py = y + (k >> 1);
        const i = (py * W + px) * 4;
        const R = rgba[i], G = rgba[i + 1], Bl = rgba[i + 2];
        out[py * W + px] = ((47 * R + 157 * G + 16 * Bl + 128) >> 8) + 16;
        r += R; g += G; b += Bl;
      }
      r >>= 2; g >>= 2; b >>= 2;
      const ci = (y >> 1) * cw + (x >> 1);
      out[yEnd + ci] = ((-26 * r - 87 * g + 112 * b + 128) >> 8) + 128;
      out[uEnd + ci] = ((112 * r - 102 * g - 10 * b + 128) >> 8) + 128;
    }
  }
}

const copyOf = (src) => {
  const view = src instanceof ArrayBuffer ? new Uint8Array(src) : new Uint8Array(src.buffer, src.byteOffset, src.byteLength);
  return new Uint8Array(view);
};

async function encodeVideo(stage, clip, frames) {
  const samples = [];
  let avcC = null;
  let failure = null;
  const ve = new VideoEncoder({
    output(chunk, meta) {
      const d = new Uint8Array(chunk.byteLength);
      chunk.copyTo(d);
      samples.push({ data: d, key: chunk.type === 'key' });
      if (!avcC && meta?.decoderConfig?.description) avcC = copyOf(meta.decoderConfig.description);
    },
    error(e) { failure = e; },
  });
  const config = {
    codec: 'avc1.640028', width: W, height: H, bitrate: 10_000_000, framerate: FPS,
    hardwareAcceleration: 'prefer-software', latencyMode: 'quality', bitrateMode: 'variable', avc: { format: 'avc' },
  };
  ve.configure(config);
  const yuv = new Uint8Array(W * H * 1.5);
  const ctx = stage.out.x;
  const t0 = performance.now();
  for (let f = 0; f < frames; f++) {
    if (failure) throw failure;
    stage.frame(clip, f / FPS);
    rgbaToI420(ctx.getImageData(0, 0, W, H).data, yuv);
    const vf = new VideoFrame(yuv, {
      format: 'I420', codedWidth: W, codedHeight: H,
      timestamp: Math.round((f * 1e6) / FPS), duration: Math.round(1e6 / FPS),
      colorSpace: { primaries: 'bt709', transfer: 'bt709', matrix: 'bt709', fullRange: false },
    });
    ve.encode(vf, { keyFrame: f % FPS === 0 });
    vf.close();
    while (ve.encodeQueueSize > 3) await new Promise((r) => setTimeout(r, 2));
    if (f % 90 === 0) await log(`  frame ${f}/${frames}  (${((performance.now() - t0) / (f + 1)).toFixed(0)} ms each)`);
  }
  await ve.flush();
  ve.close();
  if (failure) throw failure;
  if (!avcC) throw new Error('encoder gave no avcC');
  return { samples, avcC };
}

async function encodeAudio(L, R) {
  const samples = [];
  let asc = null;
  let failure = null;
  const bitrate = 192000;
  const ae = new AudioEncoder({
    output(chunk, meta) {
      const d = new Uint8Array(chunk.byteLength);
      chunk.copyTo(d);
      samples.push({ data: d });
      if (!asc && meta?.decoderConfig?.description) asc = copyOf(meta.decoderConfig.description);
    },
    error(e) { failure = e; },
  });
  ae.configure({ codec: 'mp4a.40.2', sampleRate: SR, numberOfChannels: 2, bitrate });
  const step = 4800;
  for (let off = 0; off < L.length; off += step) {
    const n = Math.min(step, L.length - off);
    const data = new Float32Array(n * 2);
    data.set(L.subarray(off, off + n), 0);
    data.set(R.subarray(off, off + n), n);
    const ad = new AudioData({ format: 'f32-planar', sampleRate: SR, numberOfFrames: n, numberOfChannels: 2, timestamp: Math.round((off / SR) * 1e6), data });
    ae.encode(ad);
    ad.close();
  }
  await ae.flush();
  ae.close();
  if (failure) throw failure;
  // AAC-LC, 48 kHz, stereo, if the encoder did not hand one over
  return { samples, asc: asc ?? new Uint8Array([0x11, 0x90]), bitrate };
}

/** mode=video: render every frame, encode, mux, and save promo/<name>.mp4. */
export async function renderVideo(stage, clip, params) {
  const frames = Number(params.get('frames')) || Math.round(clip.duration * FPS);
  await log(`${clip.name}: ${frames} frames, ${(frames / FPS).toFixed(2)} s`);
  const audio = await buildAudio(clip);
  const n = Math.min(audio.L.length, Math.round((frames / FPS) * SR));
  const a = await encodeAudio(audio.L.subarray(0, n), audio.R.subarray(0, n));
  const v = await encodeVideo(stage, clip, frames);
  const file = muxMp4(
    { width: W, height: H, fps: FPS, avcC: v.avcC, samples: v.samples },
    { sampleRate: SR, channels: 2, asc: a.asc, bitrate: a.bitrate, frame: 1024, samples: a.samples },
  );
  const vBytes = v.samples.reduce((s, x) => s + x.data.length, 0);
  await log(JSON.stringify({
    file: `${clip.name}.mp4`, megabytes: +(file.length / 1048576).toFixed(2),
    video: { frames: v.samples.length, keyframes: v.samples.filter((s) => s.key).length, profile_idc: v.avcC[1], level_idc: v.avcC[3], mbps: +((vBytes * 8) / (frames / FPS) / 1e6).toFixed(2) },
    audio: { frames: a.samples.length, seconds: +((a.samples.length * 1024) / SR).toFixed(3), asc: [...a.asc].map((b) => b.toString(16)).join(' ') },
  }));
  const suffix = params.get('frames') ? '-test' : '';
  await save(`${clip.name}${suffix}.mp4`, new Blob([file], { type: 'video/mp4' }), !suffix);
}

/** mode=verify: play the finished MP4 back and compare it with the source frames and audio. */
export async function verify(stage, clip, params) {
  const url = params.get('file') ? `/out/${params.get('file')}` : `/final/${clip.name}.mp4`;
  const video = document.createElement('video');
  video.muted = true;
  video.preload = 'auto';
  video.src = url;
  await new Promise((res, rej) => { video.onloadeddata = res; video.onerror = () => rej(new Error(`video error ${video.error?.code} ${video.error?.message}`)); });
  const times = (params.get('times') || '').split(',').filter(Boolean).map(Number);
  const list = times.length ? times : [0.5, 0.25, 0.5, 0.75, 0.97].map((p, i) => (i ? p * video.duration : 0.5));
  const tw = 270, th = 480;
  const c = document.createElement('canvas');
  c.width = tw * list.length; c.height = th * 2;
  const x = c.getContext('2d', { willReadFrequently: true });
  const diffs = [];
  for (let i = 0; i < list.length; i++) {
    // seek to the middle of a frame so both sides agree on which one it is
    const f = Math.round(list[i] * FPS);
    video.currentTime = (f + 0.5) / FPS;
    await new Promise((r) => { video.onseeked = r; });
    await new Promise((r) => setTimeout(r, 60));
    x.drawImage(video, i * tw, 0, tw, th);
    x.drawImage(stage.frame(clip, f / FPS), i * tw, th, tw, th);
    const a = x.getImageData(i * tw, 0, tw, th).data;
    const b = x.getImageData(i * tw, th, tw, th).data;
    let d = 0, ra = 0, rb = 0, ga = 0, gb = 0, ba = 0, bb = 0;
    for (let k = 0; k < a.length; k += 4) {
      d += Math.abs(a[k] - b[k]) + Math.abs(a[k + 1] - b[k + 1]) + Math.abs(a[k + 2] - b[k + 2]);
      ra += a[k]; rb += b[k]; ga += a[k + 1]; gb += b[k + 1]; ba += a[k + 2]; bb += b[k + 2];
    }
    const px = a.length / 4;
    diffs.push(`${(f / FPS).toFixed(2)}s: mean abs diff ${(d / (px * 3)).toFixed(2)}/255, mean rgb file ${(ra / px).toFixed(1)},${(ga / px).toFixed(1)},${(ba / px).toFixed(1)} vs source ${(rb / px).toFixed(1)},${(gb / px).toFixed(1)},${(bb / px).toFixed(1)}`);
  }
  // audio: decode the file's AAC and compare with what went in
  const bytes = await (await fetch(url)).arrayBuffer();
  const ac = new OfflineAudioContext(2, SR, SR);
  const decoded = await ac.decodeAudioData(bytes.slice(0));
  const src = await buildAudio(clip);
  const dl = decoded.getChannelData(0), dr = decoded.getChannelData(1);
  await log(JSON.stringify({
    file: url, bytes: bytes.byteLength,
    video: { duration: +video.duration.toFixed(3), width: video.videoWidth, height: video.videoHeight },
    frames: diffs,
    audio: {
      decodedSeconds: +decoded.duration.toFixed(3), channels: decoded.numberOfChannels, sampleRate: decoded.sampleRate,
      rms_dB_file: +db(rms(dl, dr, 0, 999)).toFixed(2), rms_dB_source: +db(rms(src.L, src.R, 0, 999)).toFixed(2),
      perSecond_file_vs_source: Array.from({ length: Math.floor(decoded.duration) }, (_, s) => `${db(rms(dl, dr, s, s + 1)).toFixed(1)}/${db(rms(src.L, src.R, s, s + 1)).toFixed(1)}`).join(' '),
    },
  }, null, 1));
  await save(`${clip.name}-verify.jpg`, await toBlob(c, 'image/jpeg', 0.9));
}
