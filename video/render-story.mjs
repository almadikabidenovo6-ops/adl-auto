// Рендер video/story.html в MP4 1280x720, 30 fps, с озвучкой video/story-voice.mp3 (если файл есть).
// Запуск из корня репо: node video/render-story.mjs   (нужны playwright и ffmpeg)
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { pathToFileURL, fileURLToPath } from 'node:url';
import path from 'node:path';

const dir = path.dirname(fileURLToPath(import.meta.url));
const FPS = 30, W = 1280, H = 720;
const out = path.join(dir, '..', 'assets', 'story.mp4');
const poster = path.join(dir, '..', 'assets', 'story-poster.jpg');
const voice = path.join(dir, 'story-voice.mp3');

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: W, height: H } });
await page.goto(pathToFileURL(path.join(dir, 'story.html')).href + '?static');
await page.evaluate(() => document.fonts.ready);
const D = await page.evaluate(() => window.DURATION);
const OFF = await page.evaluate(() => window.AUDIO_OFFSET);
const el = await page.$('#v');

const audio = existsSync(voice)
  ? ['-itsoffset', String(OFF), '-i', voice, '-map', '0:v', '-map', '1:a', '-c:a', 'aac', '-b:a', '160k', '-af', 'apad', '-t', String(D)]
  : ['-an'];
const ff = spawn('ffmpeg', ['-y', '-f', 'image2pipe', '-framerate', String(FPS), '-i', '-', ...audio,
  '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '24', '-preset', 'medium', '-movflags', '+faststart', out],
  { stdio: ['pipe', 'inherit', 'inherit'] });

for (let f = 0; f < D * FPS; f++) {
  await page.evaluate(t => window.render(t), f / FPS);
  const buf = await el.screenshot({ type: 'jpeg', quality: 92 });
  if (!ff.stdin.write(buf)) await new Promise(r => ff.stdin.once('drain', r));
}
ff.stdin.end();
await new Promise(r => ff.on('close', r));

await page.evaluate(() => window.render(4.6));
await el.screenshot({ path: poster, type: 'jpeg', quality: 85 });
await browser.close();
console.log('ok', out, existsSync(voice) ? 'с озвучкой' : 'без озвучки');
