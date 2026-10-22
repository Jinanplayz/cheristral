// One tempo grid shared by the picture and the soundtrack, so cuts land on the beat.
export const BPM = 140;
export const BEAT = 60 / BPM;
export const BAR = BEAT * 4;
/** Two-beat pickup before the first downbeat. */
export const PICK = BEAT * 2;
/** Time of bar n (fractions allowed). */
export const bar = (n) => PICK + n * BAR;

/** Turn [[name, bars], ...] into { name: { t0, t1, bars } }, with a short tail after the last. */
function plan(list, tail = 0.3) {
  const out = {};
  let t = PICK;
  list.forEach(([name, bars], i) => {
    out[name] = { t0: t, t1: t + bars * BAR + (i === list.length - 1 ? tail : 0), bars };
    t += bars * BAR;
  });
  out.duration = t + tail;
  return out;
}

// HOW LONG EACH SCREEN STAYS UP, in bars (one bar is about 1.7 seconds).
// Change a number here and both the picture and the music follow.
export const T1 = plan([['logo', 3], ['funded', 2.5], ['date', 2.5], ['skills', 3.5], ['fight', 2.5], ['horror', 2.5], ['end', 3]]);
export const T2 = plan([['open', 4], ['qa', 3], ['video', 3], ['story', 4.5], ['contact', 4]]);

/** Seconds into the horror card at which each heartbeat lands, getting faster. */
export const HEARTBEATS = [0.45, 1.3, 2.05, 2.7, 3.25, 3.7];
