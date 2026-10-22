// A small MP4 writer: one H.264 video track and one AAC audio track.
//
// Layout is ftyp, moov, mdat, so the index comes before the media ("fast
// start") and the samples are interleaved in half-second chunks. That is the
// plain, progressive kind of MP4 that phones and upload pipelines expect.

const enc = new TextEncoder();
const str = (s) => enc.encode(s);
const u8 = (...a) => new Uint8Array(a);
const u16 = (n) => u8((n >>> 8) & 255, n & 255);
const u32 = (n) => u8((n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255);

function concat(parts) {
  let len = 0;
  for (const p of parts) len += p.length;
  const out = new Uint8Array(len);
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}
const box = (type, ...payload) => {
  const body = concat(payload);
  return concat([u32(body.length + 8), str(type), body]);
};
const full = (type, version, flags, ...payload) => box(type, u8(version, (flags >> 16) & 255, (flags >> 8) & 255, flags & 255), ...payload);

const MATRIX = concat([u32(0x10000), u32(0), u32(0), u32(0), u32(0x10000), u32(0), u32(0), u32(0), u32(0x40000000)]);
const MOVIE_SCALE = 1000;

function stbl(track, offsets) {
  // sample-to-chunk, run-length encoded
  const stsc = [];
  track.chunks.forEach((c, i) => {
    if (i === 0 || c.count !== track.chunks[i - 1].count) stsc.push(u32(i + 1), u32(c.count), u32(1));
  });
  const parts = [
    full('stsd', 0, 0, u32(1), track.entry),
    full('stts', 0, 0, u32(1), u32(track.samples.length), u32(track.delta)),
  ];
  const keys = track.samples.map((s, i) => (s.key ? i + 1 : 0)).filter(Boolean);
  if (track.video) parts.push(full('stss', 0, 0, u32(keys.length), ...keys.map(u32)));
  parts.push(
    full('stsc', 0, 0, u32(stsc.length / 3), ...stsc),
    full('stsz', 0, 0, u32(0), u32(track.samples.length), ...track.samples.map((s) => u32(s.data.length))),
    full('stco', 0, 0, u32(offsets.length), ...offsets.map(u32)),
  );
  return box('stbl', ...parts);
}

function trak(track, offsets) {
  const mediaDur = track.samples.length * track.delta;
  const movieDur = Math.round((mediaDur / track.timescale) * MOVIE_SCALE);
  const tkhd = full('tkhd', 0, 3,
    u32(0), u32(0), u32(track.id), u32(0), u32(movieDur), u32(0), u32(0),
    u16(0), u16(track.video ? 0 : 1), u16(track.video ? 0 : 0x0100), u16(0), MATRIX,
    u32((track.width ?? 0) << 16), u32((track.height ?? 0) << 16));
  const mdhd = full('mdhd', 0, 0, u32(0), u32(0), u32(track.timescale), u32(mediaDur), u16(0x55c4), u16(0));
  const hdlr = full('hdlr', 0, 0, u32(0), str(track.video ? 'vide' : 'soun'), u32(0), u32(0), u32(0), str(track.video ? 'VideoHandler\0' : 'SoundHandler\0'));
  const mhd = track.video ? full('vmhd', 0, 1, u16(0), u16(0), u16(0), u16(0)) : full('smhd', 0, 0, u16(0), u16(0));
  const dinf = box('dinf', full('dref', 0, 0, u32(1), full('url ', 0, 1)));
  return { movieDur, data: box('trak', tkhd, box('mdia', mdhd, hdlr, box('minf', mhd, dinf, stbl(track, offsets)))) };
}

function avc1(width, height, avcC) {
  const name = new Uint8Array(32);
  return box('avc1',
    u8(0, 0, 0, 0, 0, 0), u16(1), u16(0), u16(0), u32(0), u32(0), u32(0),
    u16(width), u16(height), u32(0x00480000), u32(0x00480000), u32(0), u16(1), name, u16(0x0018), u16(0xffff),
    box('avcC', avcC),
    // colour: BT.709 primaries, transfer and matrix, limited range
    box('colr', str('nclx'), u16(1), u16(1), u16(1), u8(0)),
    box('pasp', u32(1), u32(1)));
}

function mp4a(sampleRate, channels, asc, bitrate) {
  const dsi = concat([u8(0x05, asc.length), asc]);
  const dcd = concat([u8(0x04, 13 + dsi.length, 0x40, 0x15, 0, 0, 0), u32(bitrate), u32(bitrate), dsi]);
  const sl = u8(0x06, 1, 0x02);
  const es = concat([u8(0x03, 3 + dcd.length + sl.length), u16(0), u8(0), dcd, sl]);
  return box('mp4a',
    u8(0, 0, 0, 0, 0, 0), u16(1), u32(0), u32(0), u16(channels), u16(16), u16(0), u16(0), u32((sampleRate << 16) >>> 0),
    full('esds', 0, 0, es));
}

/** Split samples into chunks of roughly `seconds` each. */
function chunk(track, seconds) {
  const per = Math.max(1, Math.round((seconds * track.timescale) / track.delta));
  track.chunks = [];
  for (let i = 0; i < track.samples.length; i += per) {
    const part = track.samples.slice(i, i + per);
    track.chunks.push({ count: part.length, size: part.reduce((n, s) => n + s.data.length, 0), samples: part });
  }
}

/**
 * @param video { width, height, fps, avcC, samples: [{ data, key }] }
 * @param audio { sampleRate, channels, asc, bitrate, frame, samples: [{ data }] }
 * @returns Uint8Array of the finished file
 */
export function muxMp4(video, audio) {
  const v = { id: 1, video: true, timescale: video.fps * 1000, delta: 1000, width: video.width, height: video.height, samples: video.samples, entry: avc1(video.width, video.height, video.avcC) };
  const a = { id: 2, video: false, timescale: audio.sampleRate, delta: audio.frame, samples: audio.samples, entry: mp4a(audio.sampleRate, audio.channels, audio.asc, audio.bitrate) };
  chunk(v, 0.5);
  chunk(a, 0.5);

  // interleave: video chunk, audio chunk, video chunk, ...
  const order = [];
  for (let i = 0; i < Math.max(v.chunks.length, a.chunks.length); i++) {
    if (v.chunks[i]) order.push([v, v.chunks[i]]);
    if (a.chunks[i]) order.push([a, a.chunks[i]]);
  }

  const ftyp = box('ftyp', str('isom'), u32(0x200), str('isomiso2avc1mp41'));
  const build = (base) => {
    const off = { 1: [], 2: [] };
    let pos = base;
    for (const [t, c] of order) { off[t.id].push(pos); pos += c.size; }
    const tv = trak(v, off[1]);
    const ta = trak(a, off[2]);
    const mvhd = full('mvhd', 0, 0, u32(0), u32(0), u32(MOVIE_SCALE), u32(Math.max(tv.movieDur, ta.movieDur)),
      u32(0x10000), u16(0x0100), u16(0), u32(0), u32(0), MATRIX, u32(0), u32(0), u32(0), u32(0), u32(0), u32(0), u32(3));
    return box('moov', mvhd, tv.data, ta.data);
  };
  // The offsets depend on how big moov is, and moov's size does not depend on the offsets, so two passes settle it.
  const moovSize = build(0).length;
  const moov = build(ftyp.length + moovSize + 8);

  const media = [];
  let mediaSize = 0;
  for (const [, c] of order) for (const s of c.samples) { media.push(s.data); mediaSize += s.data.length; }
  return concat([ftyp, moov, u32(mediaSize + 8), str('mdat'), ...media]);
}
