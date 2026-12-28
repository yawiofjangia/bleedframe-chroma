/**
 * Record a real-gameplay trailer: serve dist/, drive headless Chromium with
 * real keys (same pathing as QA), CDP screencast at 1920x1080, ffmpeg →
 * ../bleedframe-trailer.mp4 (H.264 30fps + AAC).
 *
 * Audio: headless Chromium has no usable tab-audio capture here. The score is
 * rendered offline from the run's steal/alarm/win timestamps (same layer map
 * as src/score.js) and muxed as AAC. Documented in BUILD-STATUS.md.
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import {
  closeTab,
  launchChrome,
  openTab,
  playFullRun,
  sleep,
  startServer,
} from './harness.mjs';

const ROOT = process.cwd();
const DIST = path.join(ROOT, 'dist');
const OUT_MP4 = path.join(ROOT, '..', 'bleedframe-trailer.mp4');
const WORK = path.join(ROOT, '.trailer-work');
const FRAMES = path.join(WORK, 'frames');

function writeWav(file, samples, sampleRate) {
  const n = samples.length;
  const buf = Buffer.alloc(44 + n * 2);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + n * 2, 4);
  buf.write('WAVE', 8);
  buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) {
    const v = Math.max(-1, Math.min(1, samples[i]));
    buf.writeInt16LE(Math.round(v * 32767), 44 + i * 2);
  }
  fs.writeFileSync(file, buf);
}

function renderScore(durationSec, beats, sampleRate = 44100) {
  const n = Math.floor(durationSec * sampleRate);
  const out = new Float32Array(n);
  const t0 = beats[0]?.t || 0;
  const stealAt = { red: Infinity, blue: Infinity, green: Infinity, ivory: Infinity };
  let alarmAt = Infinity;
  let winAt = Infinity;
  for (const b of beats) {
    const t = (b.t - t0) / 1000;
    if (b.name === 'steal-red') stealAt.red = t;
    if (b.name === 'steal-blue') stealAt.blue = t;
    if (b.name === 'steal-green') stealAt.green = t;
    if (b.name === 'steal-ivory') stealAt.ivory = t;
    if (b.name === 'alarm') alarmAt = t;
    if (b.name === 'win') winAt = t;
  }
  const layers = {
    red: { f: 55, a: 0.11, until: stealAt.red },
    blue: { f: 220, a: 0.07, until: stealAt.blue },
    green: { f: 196, a: 0.07, until: stealAt.green },
    ivory: { f: 880, a: 0.05, until: stealAt.ivory },
  };
  for (let i = 0; i < n; i++) {
    const t = i / sampleRate;
    const win = t >= winAt;
    const alarm = t >= alarmAt && !win;
    const allGone = t >= stealAt.ivory && !win;
    let s = 0;
    if (!allGone && !win) {
      for (const L of Object.values(layers)) {
        if (t < L.until) {
          const fade = t > L.until - 0.8 ? Math.max(0, (L.until - t) / 0.8) : 1;
          s += Math.sin(2 * Math.PI * L.f * t) * L.a * fade;
        }
      }
      // blue arpeggio sparkle while present
      if (t < stealAt.blue) {
        const arp = [220, 277, 330, 294][Math.floor(t / 0.3) % 4];
        const env = Math.max(0, 1 - ((t % 0.3) / 0.28));
        s += Math.sin(2 * Math.PI * arp * t) * 0.05 * env;
      }
    }
    if (allGone || alarm) {
      const hz = alarm ? 1.45 : 0.85;
      const phase = (t * hz) % 1;
      if (phase < 0.08) s += Math.sin(2 * Math.PI * 48 * t) * (alarm ? 0.16 : 0.1);
    }
    if (win) {
      s += Math.sin(2 * Math.PI * 880 * t) * 0.07;
      s += Math.sin(2 * Math.PI * 523.25 * t) * 0.08;
      s += Math.sin(2 * Math.PI * 329.63 * t) * 0.06;
    }
    // forget sweep on each steal
    for (const at of Object.values(stealAt)) {
      if (t >= at && t < at + 0.7) {
        const u = (t - at) / 0.7;
        const f = 1200 * Math.pow(70 / 1200, u);
        s += Math.sin(2 * Math.PI * f * t) * 0.06 * (1 - u);
      }
    }
    out[i] = Math.max(-0.9, Math.min(0.9, s * 0.85));
  }
  return out;
}

function resampleFrames(raw, fps, maxDur) {
  fs.mkdirSync(FRAMES, { recursive: true });
  if (!raw.length) throw new Error('no screencast frames');
  const t0 = raw[0].t;
  const t1 = raw[raw.length - 1].t;
  const realDur = (t1 - t0) / 1000;
  const outDur = Math.min(maxDur, Math.max(60, realDur));
  const count = Math.max(1, Math.round(outDur * fps));
  let idx = 0;
  for (let i = 0; i < count; i++) {
    const u = count === 1 ? 0 : i / (count - 1);
    const want = t0 + u * (t1 - t0);
    while (idx + 1 < raw.length && Math.abs(raw[idx + 1].t - want) <= Math.abs(raw[idx].t - want)) {
      idx += 1;
    }
    const dest = path.join(FRAMES, `f${String(i).padStart(5, '0')}.jpg`);
    fs.writeFileSync(dest, Buffer.from(raw[idx].data, 'base64'));
  }
  return { count, duration: count / fps, realDur };
}

async function main() {
  if (!fs.existsSync(path.join(DIST, 'index.html'))) {
    console.error('dist/ missing — run npm run build first');
    process.exit(1);
  }
  fs.rmSync(WORK, { recursive: true, force: true });
  fs.mkdirSync(FRAMES, { recursive: true });

  const { server, port } = await startServer(DIST);
  const debugPort = 9500 + Math.floor(Math.random() * 400);
  const { chrome } = await launchChrome(debugPort, { width: 1920, height: 1080 });
  const consoleErrors = [];
  const baseUrl = `http://127.0.0.1:${port}/`;
  const frames = [];

  try {
    const tab = await openTab(debugPort, baseUrl, 1920, 1080, consoleErrors);
    const { cdp } = tab;
    cdp.on('Page.screencastFrame', (p) => {
      frames.push({ t: Date.now(), data: p.data, sessionId: p.sessionId });
      cdp.send('Page.screencastFrameAck', { sessionId: p.sessionId }).catch(() => {});
    });
    await cdp.send('Page.startScreencast', {
      format: 'jpeg',
      quality: 72,
      maxWidth: 1920,
      maxHeight: 1080,
      everyNthFrame: 1,
    });

    const tStart = Date.now();
    const { log, finalState } = await playFullRun(cdp, {
      hold: {
        title: 2200,
        'steal-red': 1400,
        'blue-dash': 800,
        'green-sprout': 700,
        'green-vine': 800,
        'steal-ivory': 1100,
        alarm: 700,
        win: 5500,
      },
    });
    await sleep(400);
    await cdp.send('Page.stopScreencast').catch(() => {});
    const wall = (Date.now() - tStart) / 1000;
    console.log(
      `run wall=${wall.toFixed(2)}s frames=${frames.length} won=${finalState.mode === 'win'} caught=${finalState.caught}`
    );
    if (finalState.mode !== 'win') {
      throw new Error('trailer run did not reach win');
    }
    await closeTab(debugPort, tab);

    const fps = 30;
    const { count, duration, realDur } = resampleFrames(frames, fps, 100);
    console.log(
      `resampled ${count} frames @ ${fps}fps out=${duration.toFixed(2)}s from ${realDur.toFixed(2)}s capture (wall=${wall.toFixed(2)}s)`
    );

    const wavPath = path.join(WORK, 'score.wav');
    const pcm = renderScore(duration, log);
    writeWav(wavPath, pcm, 44100);

    const ff = spawnSync(
      'ffmpeg',
      [
        '-y',
        '-framerate',
        String(fps),
        '-i',
        path.join(FRAMES, 'f%05d.jpg'),
        '-i',
        wavPath,
        '-c:v',
        'libx264',
        '-pix_fmt',
        'yuv420p',
        '-r',
        String(fps),
        '-c:a',
        'aac',
        '-b:a',
        '160k',
        '-shortest',
        '-movflags',
        '+faststart',
        OUT_MP4,
      ],
      { encoding: 'utf8' }
    );
    if (ff.status !== 0) {
      console.error(ff.stderr);
      throw new Error(`ffmpeg failed: ${ff.status}`);
    }
    const probe = spawnSync('ffprobe', ['-hide_banner', '-show_format', '-show_streams', OUT_MP4], {
      encoding: 'utf8',
    });
    console.log(probe.stdout || probe.stderr);
    const st = fs.statSync(OUT_MP4);
    console.log(`TRAILER written ${OUT_MP4} bytes=${st.size} duration~${duration.toFixed(2)}s 1920x1080 30fps`);
    console.log('AUDIO: offline-rendered adaptive score muxed as AAC (headless capture has no game audio).');
    if (consoleErrors.length) console.warn('console errors during trailer:', consoleErrors);
    fs.rmSync(WORK, { recursive: true, force: true });
  } finally {
    chrome.kill();
    server.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
