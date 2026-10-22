// Generates the voiceover lines with ElevenLabs and saves them as MP3s in vo/.
//
// The API key is read from the ELEVENLABS_API_KEY environment variable for this
// one run. It is never written to disk and must not be pasted into this file.
//
//   ELEVENLABS_API_KEY=... node promo/src/tts.mjs list            voices and models on the account
//   ELEVENLABS_API_KEY=... node promo/src/tts.mjs make            every line
//   ELEVENLABS_API_KEY=... node promo/src/tts.mjs make a1 h3      only these lines
//   ELEVENLABS_API_KEY=... node promo/src/tts.mjs check           transcribe what was generated
//   ELEVENLABS_API_KEY=... node promo/src/tts.mjs samples         one line in other voices, to compare
//   ELEVENLABS_API_KEY=... node promo/src/tts.mjs takes           several tries at the opening line
//
// VOICE=Brian MODEL=eleven_v3 override the voice and model for `make`.
import { writeFile, readFile, mkdir, readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const KEY = process.env.ELEVENLABS_API_KEY;
if (!KEY) { console.error('Set ELEVENLABS_API_KEY for this run.'); process.exit(1); }

const HERE = path.dirname(fileURLToPath(import.meta.url));
const VO = path.join(HERE, 'vo');
const SAMPLES = path.resolve(HERE, '..', 'voice-samples');
const API = 'https://api.elevenlabs.io/v1';
const headers = { 'xi-api-key': KEY };

// Whole sentences, written to be spoken: short fragments are what make a
// synthetic voice sound synthetic. The studio name is spoken once, in the
// opening line; how the voice pronounces "Cheristral" has to be checked by ear.
export const LINES = {
  // Clip 1, announcement
  a1: 'Cheristral Studios is in operation.',
  a2: 'We have secured funding from investors in the U.A.E.',
  a3: 'Development begins in November, twenty twenty-six.',
  a4: 'We spent this whole year learning what it takes, from management, to development.',
  a5: 'Our first project is a story-based fighting game.',
  a6: 'Our second is a psychological horror.',
  a7: 'Find out more on our website.',
  // Clip 2, hiring
  h1: 'We have restructured the studio for development. And now, we are looking for new people to join us.',
  // Spelled out: the voice reads the letters "QA" unreliably, and this cannot be heard wrong.
  h2: 'We need quality assurance testers.',
  h3: 'A video editor, for our social media.',
  h4: 'And a narrative designer, to shape our characters, our dialogue, and our story.',
  h5: 'Message us on Instagram, or send us an email.',
};

const DEFAULT_VOICE = process.env.VOICE || 'Brian';
const DEFAULT_MODEL = process.env.MODEL || 'eleven_v4';

async function voices() {
  const r = await fetch(`${API}/voices`, { headers });
  if (!r.ok) throw new Error(`voices ${r.status} ${(await r.text()).slice(0, 200)}`);
  return (await r.json()).voices;
}

const firstName = (v) => v.name.split(/[\s-]/)[0].toLowerCase();

async function speak(voiceId, text, model) {
  // Newer models accept fewer voice settings than the v2 family, so step down until one is accepted.
  const attempts = /_v2|flash|turbo_v2/.test(model)
    ? [{ stability: 0.55, similarity_boost: 0.75, style: 0.12, use_speaker_boost: true }]
    : [{ stability: 0.5, similarity_boost: 0.75 }, { stability: 0.5 }, null];
  let last;
  for (const settings of attempts) {
    const r = await fetch(`${API}/text-to-speech/${voiceId}?output_format=mp3_44100_128`, {
      method: 'POST',
      headers: { ...headers, 'Content-Type': 'application/json', Accept: 'audio/mpeg' },
      body: JSON.stringify({ text, model_id: model, ...(settings ? { voice_settings: settings } : {}) }),
    });
    if (r.ok) return Buffer.from(await r.arrayBuffer());
    last = `${r.status} ${(await r.text()).slice(0, 240)}`;
    if (r.status !== 400 && r.status !== 422) break;
  }
  throw new Error(last);
}

async function transcribe(file) {
  const form = new FormData();
  form.append('model_id', 'scribe_v1');
  form.append('file', new Blob([await readFile(file)], { type: 'audio/mpeg' }), path.basename(file));
  const r = await fetch(`${API}/speech-to-text`, { method: 'POST', headers, body: form });
  if (!r.ok) throw new Error(`${r.status} ${(await r.text()).slice(0, 200)}`);
  return (await r.json()).text;
}

const [cmd = 'make', ...rest] = process.argv.slice(2);

if (cmd === 'list') {
  const all = await voices();
  console.log(`${all.length} voices:`);
  for (const v of all) {
    const l = v.labels || {};
    console.log(`  ${v.name}  [${v.category}]  ${[l.gender, l.age, l.accent, l.descriptive || l.description, l.use_case].filter(Boolean).join(', ')}`);
  }
  const m = await fetch(`${API}/models`, { headers });
  if (m.ok) console.log('models: ' + (await m.json()).filter((x) => x.can_do_text_to_speech).map((x) => x.model_id).join(', '));
  else console.log(`models: could not list (${m.status})`);
  const s = await fetch(`${API}/user/subscription`, { headers });
  if (s.ok) {
    const j = await s.json();
    console.log(`plan: ${j.tier}, characters used ${j.character_count} of ${j.character_limit}`);
  } else console.log(`plan: could not read (${s.status})`);
} else if (cmd === 'make') {
  const all = await voices();
  const voice = all.find((v) => firstName(v) === DEFAULT_VOICE.toLowerCase());
  if (!voice) { console.error(`No voice called ${DEFAULT_VOICE} on this account.`); process.exit(1); }
  await mkdir(VO, { recursive: true });
  for (const [id, text] of Object.entries(LINES).filter(([k]) => !rest.length || rest.includes(k))) {
    const audio = await speak(voice.voice_id, text, DEFAULT_MODEL);
    await writeFile(path.join(VO, `${id}.mp3`), audio);
    console.log(`${id}.mp3  ${(audio.length / 16000).toFixed(1)} s  "${text}"`);
  }
  console.log(`voice: ${voice.name}, model: ${DEFAULT_MODEL}`);
} else if (cmd === 'check') {
  for (const f of (await readdir(VO)).filter((x) => x.endsWith('.mp3')).sort()) {
    const id = f.replace('.mp3', '');
    if (rest.length && !rest.includes(id)) continue;
    try {
      console.log(`${id}: heard "${await transcribe(path.join(VO, f))}"  |  wanted "${LINES[id] ?? '?'}"`);
    } catch (e) {
      console.log(`${id}: could not transcribe (${e.message})`);
    }
  }
} else if (cmd === 'samples') {
  const all = await voices();
  await mkdir(SAMPLES, { recursive: true });
  const names = rest.length ? rest : ['George', 'Daniel', 'Bill', 'Callum'];
  for (const name of names) {
    const voice = all.find((v) => firstName(v) === name.toLowerCase());
    if (!voice) { console.log(`${name}: not on this account`); continue; }
    try {
      const audio = await speak(voice.voice_id, LINES.a1, DEFAULT_MODEL);
      await writeFile(path.join(SAMPLES, `${name.toLowerCase()}.mp3`), audio);
      console.log(`${name.toLowerCase()}.mp3  (${voice.name})`);
    } catch (e) {
      console.log(`${name}: ${e.message}`);
    }
  }
} else if (cmd === 'takes') {
  // Different wordings of the opening line, saved side by side so they can be compared by ear.
  const all = await voices();
  const voice = all.find((v) => firstName(v) === DEFAULT_VOICE.toLowerCase());
  await mkdir(SAMPLES, { recursive: true });
  const takes = [
    ['opening-1', LINES.a1],
    ['opening-2', LINES.a1],
    // singular, matching the "CHERISTRAL STUDIO" wordmark on screen
    ['opening-3-studio-singular', 'Cheristral Studio is in operation.'],
  ];
  for (const [name, text] of takes) {
    const file = path.join(SAMPLES, `${name}.mp3`);
    await writeFile(file, await speak(voice.voice_id, text, DEFAULT_MODEL));
    let heard = '';
    try { heard = await transcribe(file); } catch (e) { heard = `(could not transcribe: ${e.message})`; }
    console.log(`${name}.mp3  said "${text}"  |  heard "${heard}"`);
  }
} else {
  console.error(`unknown command ${cmd}`);
  process.exit(1);
}
