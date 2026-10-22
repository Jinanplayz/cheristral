// ElevenLabs assets for the STEMFEST registration reel: voiceover lines, a music
// bed and a couple of transition sounds, saved under audio/.
//
// The API key is read from the ELEVENLABS_API_KEY environment variable for this
// one run. It is never written to disk and must not be pasted into this file.
//
//   node promo/stemfest/eleven.mjs list              voices, models and plan
//   node promo/stemfest/eleven.mjs vo [ids...]       voiceover lines (all, or only these)
//   node promo/stemfest/eleven.mjs check [ids...]    transcribe the lines that were generated
//   node promo/stemfest/eleven.mjs music             chill instrumental bed
//   node promo/stemfest/eleven.mjs sfx               whoosh and pop
//   node promo/stemfest/eleven.mjs samples A B ...   the first line in other voices, to compare
//
// VOICE=Jessica MODEL=eleven_v4 override the voice and model.
import { writeFile, readFile, mkdir, readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const KEY = process.env.ELEVENLABS_API_KEY;
if (!KEY) { console.error('Set ELEVENLABS_API_KEY for this run.'); process.exit(1); }

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(HERE, 'audio');
const API = 'https://api.elevenlabs.io/v1';
const headers = { 'xi-api-key': KEY };

// "STEMFEST" is written as two words so the voice says "stem fest", not the letters.
export const LINES = {
  poster: 'Scan this QR code, or open the link, to register for Stem Fest twenty twenty-six!',
  whatsapp: "You can find the link in your class's WhatsApp group.",
  account: 'Fill in your information, type in a suitable password, and then hit Create Account.',
  welcome: 'Now, you can easily register for our events.',
  forms: 'Tap Register, and you will land right on the registration forms.',
  olympiad: 'To register for Olympiads, simply fill in your details, select your subjects, and hit Register.',
  group: 'To register for group events, like the Escape Room and Project Display, switch to the Group Event tab.',
  groupinfo: "Fill in your group details, add your members' information and a preferred contact person, then click Register to join our group events!",
  // The button on screen reads "Complete Payment", so the line names it that way.
  pay1: 'Now, to confirm your payment online, click Complete Payment.',
  pay2: 'Follow the payment process, scroll down, and enter your bKash number and transaction ID for the payment. Then hit Submit Payment Details.',
  outro: 'Registrations are open now. See you at Stem Fest!',
};

const VOICE = process.env.VOICE || 'Alice';
const MODEL = process.env.MODEL || 'eleven_v4';

async function voices() {
  const r = await fetch(`${API}/voices`, { headers });
  if (!r.ok) throw new Error(`voices ${r.status} ${(await r.text()).slice(0, 200)}`);
  return (await r.json()).voices;
}

const firstName = (v) => v.name.split(/[\s-]/)[0].toLowerCase();

async function findVoice(name) {
  const v = (await voices()).find((x) => firstName(x) === name.toLowerCase());
  if (!v) throw new Error(`No voice called ${name} on this account.`);
  return v;
}

/** Speech for `text`, plus per-character start and end times (for captions) when the model provides them. */
async function speak(voiceId, text, model) {
  // Newer models accept fewer voice settings than the v2 family, so step down until one is accepted.
  const attempts = /_v2|flash|turbo_v2/.test(model)
    ? [{ stability: 0.6, similarity_boost: 0.8, style: 0.1, use_speaker_boost: true }]
    : [{ stability: 0.5, similarity_boost: 0.8 }, { stability: 0.5 }, null];
  let last;
  for (const settings of attempts) {
    const r = await fetch(`${API}/text-to-speech/${voiceId}/with-timestamps?output_format=mp3_44100_192`, {
      method: 'POST',
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify({ text, model_id: model, ...(settings ? { voice_settings: settings } : {}) }),
    });
    if (r.ok) {
      const j = await r.json();
      return { audio: Buffer.from(j.audio_base64, 'base64'), alignment: j.alignment ?? null };
    }
    last = `${r.status} ${(await r.text()).slice(0, 240)}`;
    if (r.status !== 400 && r.status !== 422) break;
  }
  throw new Error(last);
}

/** Word timings from a character alignment: [{ word, start, end }]. */
function words(alignment) {
  const out = [];
  let cur = null;
  alignment.characters.forEach((ch, i) => {
    if (/\s/.test(ch)) { cur = null; return; }
    if (!cur) out.push((cur = { word: '', start: alignment.character_start_times_seconds[i] }));
    cur.word += ch;
    cur.end = alignment.character_end_times_seconds[i];
  });
  return out;
}

async function transcribe(file) {
  const form = new FormData();
  form.append('model_id', 'scribe_v1');
  form.append('file', new Blob([await readFile(file)], { type: 'audio/mpeg' }), path.basename(file));
  const r = await fetch(`${API}/speech-to-text`, { method: 'POST', headers, body: form });
  if (!r.ok) throw new Error(`${r.status} ${(await r.text()).slice(0, 200)}`);
  return (await r.json()).text;
}

async function post(url, body) {
  const r = await fetch(`${API}${url}`, {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json', Accept: 'audio/mpeg' },
    body: JSON.stringify(body),
  });
  if (!r.ok) throw new Error(`${url} ${r.status} ${(await r.text()).slice(0, 240)}`);
  return Buffer.from(await r.arrayBuffer());
}

const [cmd = 'vo', ...rest] = process.argv.slice(2);
await mkdir(OUT, { recursive: true });

if (cmd === 'list') {
  for (const v of await voices()) {
    const l = v.labels || {};
    console.log(`  ${v.name}  [${v.category}]  ${[l.gender, l.age, l.accent, l.descriptive || l.description, l.use_case].filter(Boolean).join(', ')}`);
  }
  const m = await fetch(`${API}/models`, { headers });
  if (m.ok) console.log('models: ' + (await m.json()).filter((x) => x.can_do_text_to_speech).map((x) => x.model_id).join(', '));
  const s = await fetch(`${API}/user/subscription`, { headers });
  if (s.ok) {
    const j = await s.json();
    console.log(`plan: ${j.tier}, characters used ${j.character_count} of ${j.character_limit}`);
  } else console.log(`plan: could not read (${s.status})`);
} else if (cmd === 'vo') {
  const voice = await findVoice(VOICE);
  for (const [id, text] of Object.entries(LINES).filter(([k]) => !rest.length || rest.includes(k))) {
    const { audio, alignment } = await speak(voice.voice_id, text, MODEL);
    await writeFile(path.join(OUT, `vo-${id}.mp3`), audio);
    if (alignment) await writeFile(path.join(OUT, `vo-${id}.json`), JSON.stringify({ text, words: words(alignment) }, null, 1));
    console.log(`vo-${id}.mp3  ${alignment ? '+ timings' : '(no timings)'}  "${text}"`);
  }
  console.log(`voice: ${voice.name}, model: ${MODEL}`);
} else if (cmd === 'check') {
  for (const f of (await readdir(OUT)).filter((x) => x.startsWith('vo-') && x.endsWith('.mp3')).sort()) {
    const id = f.slice(3, -4);
    if (rest.length && !rest.includes(id)) continue;
    try {
      console.log(`${id}: heard "${await transcribe(path.join(OUT, f))}"`);
    } catch (e) {
      console.log(`${id}: could not transcribe (${e.message})`);
    }
  }
} else if (cmd === 'samples') {
  for (const name of rest) {
    try {
      const voice = await findVoice(name);
      await writeFile(path.join(OUT, `sample-${name.toLowerCase()}.mp3`), (await speak(voice.voice_id, LINES.poster, MODEL)).audio);
      console.log(`sample-${name.toLowerCase()}.mp3  (${voice.name})`);
    } catch (e) {
      console.log(`${name}: ${e.message}`);
    }
  }
} else if (cmd === 'music') {
  const seconds = Number(rest[0] || 120);
  const audio = await post('/music', {
    prompt: 'Chill lo-fi hip hop instrumental for a friendly school event tutorial video. Mellow electric piano chords, soft vinyl texture, '
      + 'laid-back boom-bap drums, warm round bass, gentle and uplifting, steady 85 BPM, no vocals, consistent energy start to finish, clean ending.',
    music_length_ms: Math.round(seconds * 1000),
    model_id: 'music_v1',
    force_instrumental: true,
  });
  await writeFile(path.join(OUT, 'music.mp3'), audio);
  console.log(`music.mp3  ${seconds} s requested`);
} else if (cmd === 'sfx') {
  const sounds = {
    whoosh: ['Soft airy swoosh transition, smooth and clean, short, for a video scene change', 0.8],
    pop: ['Light bubbly UI pop, cheerful notification blip, very short and clean', 0.5],
  };
  for (const [name, [text, duration_seconds]] of Object.entries(sounds)) {
    await writeFile(path.join(OUT, `sfx-${name}.mp3`), await post('/sound-generation', { text, duration_seconds, prompt_influence: 0.6 }));
    console.log(`sfx-${name}.mp3`);
  }
} else {
  console.error(`unknown command ${cmd}`);
  process.exit(1);
}
