// Рендер video/process.html в MP4 (1280x720, 30 fps) + постер.
// Запуск из корня репо: node video/render.mjs   (нужны playwright и ffmpeg)
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
import { spawn } from 'node:child_process';
import { pathToFileURL, fileURLToPath } from 'node:url';
import path from 'node:path';

const dir = path.dirname(fileURLToPath(import.meta.url));
const FPS = 30, W = 1280, H = 720;
const out = path.join(dir, '..', 'assets', 'process.mp4');
const poster = path.join(dir, '..', 'assets', 'process-poster.jpg');

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: W, height: H } });
await page.goto(pathToFileURL(path.join(dir, 'process.html')).href + '?static');
await page.evaluate(() => document.fonts.ready);
const D = await page.evaluate(() => window.DURATION);
const el = await page.$('#v');

const ff = spawn('ffmpeg', ['-y', '-f', 'image2pipe', '-framerate', String(FPS), '-i', '-',
  '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '23', '-preset', 'slow', '-movflags', '+faststart', '-an', out],
  { stdio: ['pipe', 'inherit', 'inherit'] });

for (let f = 0; f < D * FPS; f++) {
  await page.evaluate(t => window.render(t), f / FPS);
  const buf = await el.screenshot({ type: 'png' });
  if (!ff.stdin.write(buf)) await new Promise(r => ff.stdin.once('drain', r));
}
ff.stdin.end();
await new Promise(r => ff.on('close', r));

await page.evaluate(() => window.render(13.2));
await el.screenshot({ path: poster, type: 'jpeg', quality: 85 });
await browser.close();
console.log('ok', out);
