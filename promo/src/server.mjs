// Renders the promo clips by driving headless Chrome.
//
//   node promo/src/server.mjs mode=video clip=1
//   node promo/src/server.mjs mode=stills clip=2 times=1.2,5,9
//
// The page (index.html) does all the work: it draws every frame on a canvas,
// synthesises the soundtrack, encodes H.264 + AAC with the browser's own
// encoders and builds the MP4. This script only serves the files, saves what
// the page posts back, and starts and stops Chrome. No ffmpeg needed.
import http from 'node:http';
import { spawn } from 'node:child_process';
import { readFile, writeFile, mkdir, stat } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';

const SRC = path.dirname(fileURLToPath(import.meta.url));
const PROMO = path.resolve(SRC, '..');
const OUT = path.join(PROMO, 'out');
const PUBLIC = path.resolve(PROMO, '..', 'public');
const query = process.argv.slice(2).join('&');

const CHROME = [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
].find((p) => existsSync(p));

const MIME = {
  '.html': 'text/html', '.js': 'text/javascript', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.mp4': 'video/mp4', '.json': 'application/json',
};

let chrome;
let exiting = false;
const finish = (code) => {
  if (exiting) return;
  exiting = true;
  try { chrome?.kill(); } catch { /* already gone */ }
  server.close();
  setTimeout(() => process.exit(code), 300);
};

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://localhost');
    if (req.method === 'POST') {
      const chunks = [];
      for await (const c of req) chunks.push(c);
      const body = Buffer.concat(chunks);
      if (url.pathname === '/log') {
        console.log(body.toString());
      } else if (url.pathname === '/done') {
        const msg = body.toString();
        console.log(`DONE ${msg}`);
        res.end('ok');
        finish(msg.startsWith('FAIL') ? 1 : 0);
        return;
      } else if (url.pathname.startsWith('/save/')) {
        const name = path.basename(decodeURIComponent(url.pathname.slice(6)));
        const dir = url.searchParams.get('final') ? PROMO : OUT;
        await mkdir(dir, { recursive: true });
        await writeFile(path.join(dir, name), body);
        console.log(`saved ${name} (${(body.length / 1024).toFixed(0)} kB)`);
      }
      res.end('ok');
      return;
    }

    let p = decodeURIComponent(url.pathname);
    if (p === '/') p = '/index.html';
    const [root, rel] = p.startsWith('/public/') ? [PUBLIC, p.slice(8)]
      : p.startsWith('/out/') ? [OUT, p.slice(5)]
      : p.startsWith('/final/') ? [PROMO, p.slice(7)]
      : [SRC, p.slice(1)];
    const file = path.resolve(root, rel);
    if (!file.startsWith(root)) { res.writeHead(403).end(); return; }
    const info = await stat(file);
    const type = MIME[path.extname(file)] || 'application/octet-stream';
    const range = /bytes=(\d+)-(\d*)/.exec(req.headers.range || '');
    const data = await readFile(file);
    if (range) {
      const start = Number(range[1]);
      const end = range[2] ? Number(range[2]) : info.size - 1;
      res.writeHead(206, {
        'Content-Type': type, 'Accept-Ranges': 'bytes', 'Cache-Control': 'no-store',
        'Content-Range': `bytes ${start}-${end}/${info.size}`, 'Content-Length': end - start + 1,
      });
      res.end(data.subarray(start, end + 1));
    } else {
      res.writeHead(200, { 'Content-Type': type, 'Accept-Ranges': 'bytes', 'Cache-Control': 'no-store', 'Content-Length': info.size });
      res.end(data);
    }
  } catch {
    res.writeHead(404).end('not found');
  }
});

server.listen(0, '127.0.0.1', () => {
  const { port } = server.address();
  const target = `http://127.0.0.1:${port}/index.html?${query}`;
  if (!CHROME) { console.error('No Chrome or Edge found.'); process.exit(1); }
  const profile = path.join(os.tmpdir(), `cheristral-promo-chrome-${process.pid}`);
  console.log(`rendering ${query || '(probe)'}`);
  chrome = spawn(CHROME, [
    '--headless=new', `--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check',
    '--disable-extensions', '--mute-audio', '--window-size=1200,2000',
    '--disable-background-timer-throttling', '--disable-renderer-backgrounding',
    '--disable-backgrounding-occluded-windows', '--autoplay-policy=no-user-gesture-required',
    target,
  ], { stdio: 'ignore' });
  chrome.on('exit', () => { if (!exiting) { console.error('Chrome exited before the page finished.'); finish(1); } });
  setTimeout(() => { console.error('Timed out.'); finish(1); }, 25 * 60 * 1000).unref();
});
