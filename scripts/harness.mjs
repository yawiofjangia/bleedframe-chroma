/**
 * Shared headless Chromium + CDP helpers for QA and trailer capture.
 * Real Input.dispatchKeyEvent keys only on the main path.
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';

export const CHROME_CANDIDATES = [
  '/home/hatch/.cache/puppeteer/chrome/linux-131.0.6778.204/chrome-linux64/chrome',
  '/opt/meta-chromium/chrome',
];

export function findChrome() {
  return CHROME_CANDIDATES.find((p) => fs.existsSync(p));
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.json': 'application/json; charset=utf-8',
  '.mp3': 'audio/mpeg',
};

export function startServer(distDir) {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const urlPath = (req.url || '/').split('?')[0];
      const rel = urlPath === '/' ? 'index.html' : urlPath.replace(/^\/+/, '');
      const full = path.join(distDir, rel);
      if (fs.existsSync(full) && fs.statSync(full).isFile()) {
        const ext = path.extname(full);
        res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
        fs.createReadStream(full).pipe(res);
      } else {
        res.writeHead(404);
        res.end('Not found');
      }
    });
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({ server, port: addr.port });
    });
  });
}

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export class CDPClient {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.id = 0;
    this.pending = new Map();
    this.events = new Map();
    this.ready = new Promise((resolve, reject) => {
      this.ws.addEventListener('open', resolve);
      this.ws.addEventListener('error', reject);
    });
    this.ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message));
        else resolve(msg.result);
      } else if (msg.method) {
        const handlers = this.events.get(msg.method) || [];
        for (const h of handlers) h(msg.params);
      }
    });
  }
  on(method, fn) {
    if (!this.events.has(method)) this.events.set(method, []);
    this.events.get(method).push(fn);
  }
  async send(method, params = {}) {
    await this.ready;
    const id = ++this.id;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  close() {
    this.ws.close();
  }
}

export const KEY_CODES = {
  Enter: { key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 },
  KeyW: { key: 'w', code: 'KeyW', windowsVirtualKeyCode: 87 },
  KeyA: { key: 'a', code: 'KeyA', windowsVirtualKeyCode: 65 },
  KeyS: { key: 's', code: 'KeyS', windowsVirtualKeyCode: 83 },
  KeyD: { key: 'd', code: 'KeyD', windowsVirtualKeyCode: 68 },
  KeyE: { key: 'e', code: 'KeyE', windowsVirtualKeyCode: 69 },
  KeyF: { key: 'f', code: 'KeyF', windowsVirtualKeyCode: 70 },
  KeyR: { key: 'r', code: 'KeyR', windowsVirtualKeyCode: 82 },
  KeyH: { key: 'h', code: 'KeyH', windowsVirtualKeyCode: 72 },
  KeyM: { key: 'm', code: 'KeyM', windowsVirtualKeyCode: 77 },
  ShiftLeft: { key: 'Shift', code: 'ShiftLeft', windowsVirtualKeyCode: 16 },
};

export async function keyDown(cdp, code) {
  await cdp.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', ...KEY_CODES[code] });
}
export async function keyUp(cdp, code) {
  await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', ...KEY_CODES[code] });
}
export async function tapKey(cdp, code, holdMs = 80) {
  await keyDown(cdp, code);
  await sleep(holdMs);
  await keyUp(cdp, code);
}
export async function releaseMoveKeys(cdp) {
  for (const k of ['KeyW', 'KeyA', 'KeyS', 'KeyD']) await keyUp(cdp, k);
}

export async function evalJS(cdp, expr) {
  const res = await cdp.send('Runtime.evaluate', { expression: expr, returnByValue: true });
  if (res.exceptionDetails) {
    throw new Error(`JS exception: ${JSON.stringify(res.exceptionDetails)}`);
  }
  return res.result.value;
}

export async function getState(cdp) {
  return evalJS(cdp, 'window.__BLEEDFRAME__.state()');
}

export async function screenshot(cdp, filepath) {
  const { data } = await cdp.send('Page.captureScreenshot', { format: 'png' });
  fs.mkdirSync(path.dirname(filepath), { recursive: true });
  fs.writeFileSync(filepath, Buffer.from(data, 'base64'));
}

export async function launchChrome(debugPort, { width = 1280, height = 720, extraArgs = [] } = {}) {
  const bin = findChrome();
  if (!bin) throw new Error('No Chromium binary found');
  const profileDir = `/tmp/bleedframe-chroma-${process.pid}-${debugPort}`;
  const chrome = spawn(
    bin,
    [
      '--headless=new',
      '--no-sandbox',
      '--disable-gpu',
      '--disable-dev-shm-usage',
      '--autoplay-policy=no-user-gesture-required',
      '--disable-background-timer-throttling',
      `--user-data-dir=${profileDir}`,
      `--remote-debugging-port=${debugPort}`,
      `--window-size=${width},${height}`,
      ...extraArgs,
      'about:blank',
    ],
    { stdio: 'ignore' }
  );
  for (let i = 0; i < 80; i++) {
    try {
      const r = await fetch(`http://127.0.0.1:${debugPort}/json/version`);
      if (r.ok) break;
    } catch {
      /* wait */
    }
    await sleep(100);
  }
  return { chrome, profileDir };
}

export async function openTab(debugPort, url, width, height, consoleErrors) {
  const target = await (
    await fetch(`http://127.0.0.1:${debugPort}/json/new?${encodeURIComponent(url)}`, {
      method: 'PUT',
    })
  ).json();
  const cdp = new CDPClient(target.webSocketDebuggerUrl);
  await cdp.send('Page.enable');
  await cdp.send('Runtime.enable');
  await cdp.send('Log.enable');
  await cdp.send('Emulation.setDeviceMetricsOverride', {
    width,
    height,
    deviceScaleFactor: 1,
    mobile: false,
  });
  cdp.on('Runtime.exceptionThrown', (p) => {
    consoleErrors.push(`exception: ${p.exceptionDetails?.text || JSON.stringify(p)}`);
  });
  cdp.on('Runtime.consoleAPICalled', (p) => {
    if (p.type === 'error') {
      consoleErrors.push(`console.error: ${(p.args || []).map((a) => a.value ?? a.description).join(' ')}`);
    }
  });
  for (let i = 0; i < 60; i++) {
    const ready = await evalJS(cdp, 'Boolean(window.__BLEEDFRAME__)');
    if (ready) break;
    await sleep(50);
  }
  await sleep(120);
  return { cdp, targetId: target.id };
}

export async function closeTab(debugPort, tab) {
  tab.cdp.close();
  await fetch(`http://127.0.0.1:${debugPort}/json/close/${tab.targetId}`);
}

export async function walkTo(cdp, tx, ty, { tol = 14, timeoutMs = 18000, startCaught = null } = {}) {
  const t0 = Date.now();
  let held = { w: false, a: false, s: false, d: false };
  const s0 = await getState(cdp);
  const baseCaught = startCaught ?? s0.caught;
  let last = s0;

  const setKey = async (flag, code, want) => {
    if (held[flag] !== want) {
      if (want) await keyDown(cdp, code);
      else await keyUp(cdp, code);
      held[flag] = want;
    }
  };

  try {
    while (Date.now() - t0 < timeoutMs) {
      const s = await getState(cdp);
      if (s.caught > baseCaught) {
        return { ok: false, caught: true, state: s, last };
      }
      last = s;
      const dx = tx - s.x;
      const dy = ty - s.y;
      if (Math.hypot(dx, dy) <= tol) {
        return { ok: true, caught: false, state: s };
      }
      await setKey('d', 'KeyD', dx > tol * 0.5);
      await setKey('a', 'KeyA', dx < -tol * 0.5);
      await setKey('s', 'KeyS', dy > tol * 0.5);
      await setKey('w', 'KeyW', dy < -tol * 0.5);
      await sleep(25);
    }
    return { ok: false, caught: false, state: await getState(cdp) };
  } finally {
    await releaseMoveKeys(cdp);
  }
}

export async function waitUntil(cdp, pred, timeoutMs = 8000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    const s = await getState(cdp);
    if (pred(s)) return s;
    await sleep(40);
  }
  return getState(cdp);
}

export async function dashRight(cdp) {
  await keyDown(cdp, 'KeyD');
  await sleep(80);
  await keyDown(cdp, 'ShiftLeft');
  await sleep(140);
  await keyUp(cdp, 'ShiftLeft');
  await sleep(320);
  await keyUp(cdp, 'KeyD');
}

export const T = 40;

/**
 * Unassisted full run: title → win via real keys. No teleport/steal hooks.
 * @param {*} cdp
 * @param {{ hold?: Record<string, number>, onBeat?: Function }} [opts]
 */
export async function playFullRun(cdp, opts = {}) {
  const hold = opts.hold || {};
  const onBeat = opts.onBeat || (async () => {});
  const log = [];
  const fired = new Set();

  async function beat(name, extra = {}) {
    const stNow = await getState(cdp);
    const rec = { name, t: Date.now(), room: stNow.roomId, mask: stNow.paletteMask, mode: stNow.mode, ...extra };
    log.push(rec);
    await onBeat(rec, stNow);
    if (hold[name]) await sleep(hold[name]);
  }

  async function beatOnce(name, extra = {}) {
    if (fired.has(name)) return;
    fired.add(name);
    await beat(name, extra);
  }

  async function runRoom(name, fn) {
    for (let attempt = 1; attempt <= 6; attempt++) {
      const res = await fn(attempt);
      if (res === true) return true;
      const fail = await getState(cdp);
      console.log(
        `  [retry] ${name} attempt ${attempt} interrupted room=${fail.roomId} mask=${fail.paletteMask} pos=${fail.x?.toFixed?.(0)},${fail.y?.toFixed?.(0)} caught=${fail.caught} det=${fail.detection?.toFixed?.(2)} help=${fail.helpOpen} obj=${fail.objective}`
      );
      await releaseMoveKeys(cdp);
      await tapKey(cdp, 'KeyR');
      await sleep(250);
    }
    return false;
  }

  let st = await getState(cdp);
  await beat('title', { ok: st.mode === 'title' });
  await tapKey(cdp, 'KeyR');
  await sleep(150);
  st = await getState(cdp);
  await beat('enter-r1', { ok: st.mode === 'play' && st.roomId === 'r1' });

  await runRoom('r1', async () => {
    const s0 = await getState(cdp);
    const c0 = s0.caught;
    let r = await walkTo(cdp, 8 * T, 6.5 * T, { startCaught: c0 });
    if (!r.ok) return false;
    r = await walkTo(cdp, 8 * T, 3.2 * T, { startCaught: c0 });
    if (!r.ok) return false;
    await tapKey(cdp, 'KeyE');
    await sleep(150);
    st = await getState(cdp);
    if (!(st.paletteMask === 1 && st.flags.ember)) return false;
    await beat('steal-red', { ok: true });
    r = await walkTo(cdp, 10 * T, 5.2 * T, { startCaught: c0 });
    if (!r.ok) return false;
    r = await walkTo(cdp, 13.5 * T, 7 * T, { startCaught: c0 });
    if (!r.ok) return false;
    r = await walkTo(cdp, 17.5 * T, 7 * T, { startCaught: c0 });
    if (!r.ok) return false;
    r = await walkTo(cdp, 18.4 * T, 7 * T, { startCaught: c0 });
    if (!r.ok) return false;
    await tapKey(cdp, 'KeyF');
    await sleep(150);
    r = await walkTo(cdp, 19.8 * T, 7 * T, { startCaught: c0 });
    if (!r.ok) return false;
    await tapKey(cdp, 'KeyE');
    await sleep(180);
    st = await getState(cdp);
    return st.roomId === 'r2';
  });
  await beat('r2');
  st = await getState(cdp);
  if (st.roomId !== 'r2') {
    console.log(`  [abort] expected r2, got ${st.roomId}`);
    const finalState = await getState(cdp);
    await beat('win', { ok: false, caught: finalState.caught });
    return { log, finalState };
  }

  await runRoom('r2', async () => {
    const s0 = await getState(cdp);
    const c0 = s0.caught;
    let r = await walkTo(cdp, 6 * T, 6.5 * T, { startCaught: c0 });
    if (!r.ok) return false;
    r = await walkTo(cdp, 6 * T, 3.2 * T, { startCaught: c0 });
    if (!r.ok) return false;
    await tapKey(cdp, 'KeyE');
    await sleep(150);
    st = await getState(cdp);
    if (st.paletteMask !== 3) return false;
    await beatOnce('steal-blue', { ok: true });
    r = await walkTo(cdp, 9 * T, 7 * T, { startCaught: c0 });
    if (!r.ok) return false;
    await waitUntil(cdp, (s) => {
      const g = s.guards[0];
      return !g || g.y < 4.8 * T || g.y > 9.4 * T;
    }, 12000);
    r = await walkTo(cdp, 15.9 * T, 7 * T, { startCaught: c0 });
    if (!r.ok) return false;
    await waitUntil(cdp, (s) => {
      const g = s.guards[0];
      return !g || g.y < 5.5 * T || g.y > 8.8 * T || g.x > 20 * T;
    }, 12000);
    await dashRight(cdp);
    await beatOnce('blue-dash');
    r = await walkTo(cdp, 19.6 * T, 9.6 * T, { startCaught: c0, timeoutMs: 8000 });
    if (!r.ok) return false;
    await waitUntil(cdp, (s) => {
      const g = s.guards[0];
      return !g || g.y < 5.0 * T;
    }, 12000);
    r = await walkTo(cdp, 21.0 * T, 7 * T, { startCaught: c0 });
    if (!r.ok) return false;
    await tapKey(cdp, 'KeyE');
    await sleep(180);
    st = await getState(cdp);
    return st.roomId === 'r2b';
  });

  st = await getState(cdp);
  if (st.roomId !== 'r2b') {
    console.log(`  [abort] expected r2b, got ${st.roomId}`);
    const finalState = await getState(cdp);
    await beat('win', { ok: false, caught: finalState.caught });
    return { log, finalState };
  }

  await runRoom('r2b', async () => {
    const s0 = await getState(cdp);
    const c0 = s0.caught;
    let r = await walkTo(cdp, 10.0 * T, 7 * T, { startCaught: c0 });
    if (!r.ok) return false;
    await dashRight(cdp);
    st = await getState(cdp);
    if (st.x <= 12.7 * T) {
      await dashRight(cdp);
      st = await getState(cdp);
    }
    r = await walkTo(cdp, 15.5 * T, 7 * T, { startCaught: c0 });
    if (!r.ok) return false;
    r = await walkTo(cdp, 19.2 * T, 7 * T, { startCaught: c0 });
    if (!r.ok) return false;
    await tapKey(cdp, 'KeyF');
    await sleep(150);
    r = await walkTo(cdp, 21.0 * T, 7 * T, { startCaught: c0 });
    if (!r.ok) return false;
    await tapKey(cdp, 'KeyE');
    await sleep(180);
    st = await getState(cdp);
    return st.roomId === 'r3';
  });
  await beat('r3');
  st = await getState(cdp);
  if (st.roomId !== 'r3') {
    console.log(`  [abort] expected r3, got ${st.roomId}`);
    const finalState = await getState(cdp);
    await beat('win', { ok: false, caught: finalState.caught });
    return { log, finalState };
  }

  await runRoom('r3', async (attempt) => {
    const s0 = await getState(cdp);
    const c0 = s0.caught;
    if (s0.roomId !== 'r3') return false;
    let r;
    if ((s0.paletteMask & 4) === 0) {
      r = await walkTo(cdp, 5 * T, 7.5 * T, { startCaught: c0, timeoutMs: 10000 });
      if (!r.ok) return false;
      r = await walkTo(cdp, 5 * T, 3.4 * T, { startCaught: c0, timeoutMs: 10000 });
      if (!r.ok) return false;
      await tapKey(cdp, 'KeyE');
      await sleep(150);
    }
    st = await getState(cdp);
    if ((st.paletteMask & 4) === 0) return false;
    await beatOnce('steal-green', { ok: true });
    if (!st.vineGrown) {
      await waitUntil(cdp, (s) => {
        const g = s.guards.find((x) => x.id === 'g3a');
        return !g || g.y < 6.2 * T;
      }, 10000);
      r = await walkTo(cdp, 5.2 * T, 9.5 * T, { startCaught: c0, timeoutMs: 10000 });
      if (!r.ok) return false;
      r = await walkTo(cdp, 8 * T, 11.2 * T, { startCaught: c0, timeoutMs: 10000 });
      if (!r.ok) return false;
      await tapKey(cdp, 'KeyF');
      await sleep(200);
      await beatOnce('green-sprout');
      r = await walkTo(cdp, 10.2 * T, 11.0 * T, { startCaught: c0, timeoutMs: 10000 });
      if (!r.ok) return false;
      await waitUntil(cdp, (s) => {
        const g = s.guards.find((x) => x.id === 'g3a');
        return !g || g.y < 6.5 * T || (g.y > 5 && g.x < 7.5 * T);
      }, 10000);
      await waitUntil(cdp, (s) => {
        const g = s.guards.find((x) => x.id === 'g3a');
        return !g || g.y < 6.0 * T;
      }, 8000);
      r = await walkTo(cdp, 11.0 * T, 9.3 * T, { startCaught: c0, timeoutMs: 10000 });
      if (!r.ok) return false;
      r = await walkTo(cdp, 12.8 * T, 8 * T, { startCaught: c0, timeoutMs: 10000 });
      if (!r.ok) return false;
      await tapKey(cdp, 'KeyF');
      await sleep(150);
      st = await getState(cdp);
      if (!st.vineGrown) return false;
      await beatOnce('green-vine');
    }
    if ((st.paletteMask & 8) === 0) {
      r = await walkTo(cdp, 16.5 * T, 8 * T, { startCaught: c0, timeoutMs: 12000 });
      if (!r.ok) return false;
      await waitUntil(
        cdp,
        (s) => {
          const g = s.guards.find((x) => x.id === 'g3b');
          return !g || g.y > 9.5 * T || (g.x > 20 * T && g.y > 8 * T);
        },
        12000
      );
      r = await walkTo(cdp, 17.5 * T, 5.5 * T, { startCaught: c0, timeoutMs: 10000 });
      if (!r.ok) return false;
      r = await walkTo(cdp, 18 * T, 3.3 * T, { startCaught: c0, timeoutMs: 8000 });
      if (!r.ok) return false;
      await tapKey(cdp, 'KeyE');
      await sleep(120);
      await tapKey(cdp, 'KeyE');
      await sleep(150);
      st = await getState(cdp);
      if ((st.paletteMask & 8) === 0) return false;
    }
    st = await getState(cdp);
    await beatOnce('steal-ivory', { ok: st.paletteMask === 15 });
    await waitUntil(
      cdp,
      (s) => {
        const g = s.guards.find((x) => x.id === 'g3b');
        return !g || g.y > 10.2 * T || g.y < 5.5 * T;
      },
      12000
    );
    r = await walkTo(cdp, 20 * T, 9.5 * T, { startCaught: c0, timeoutMs: 12000 });
    if (!r.ok) return false;
    await tapKey(cdp, 'KeyF');
    await sleep(80);
    await waitUntil(
      cdp,
      (s) => {
        const g = s.guards.find((x) => x.id === 'g3b');
        return !g || g.y > 10.2 * T || g.y < 5.5 * T;
      },
      8000
    );
    r = await walkTo(cdp, 23.0 * T, 8 * T, { startCaught: c0, timeoutMs: 14000 });
    if (!r.ok) return false;
    await tapKey(cdp, 'KeyE');
    await sleep(180);
    st = await getState(cdp);
    return st.roomId === 'r4';
  });
  st = await getState(cdp);
  if (st.roomId === 'r4' && st.paletteMask === 15) await beat('mono');

  if (st.roomId === 'r4') await runRoom('r4', async () => {
    const s0 = await getState(cdp);
    const c0 = s0.caught;
    let r = await walkTo(cdp, 6.2 * T, 7 * T, { startCaught: c0 });
    if (!r.ok) return false;
    await tapKey(cdp, 'KeyE');
    await sleep(150);
    st = await getState(cdp);
    if (!(st.hasPrism && st.alarmActive)) return false;
    await beatOnce('alarm');
    r = await walkTo(cdp, 8.4 * T, 7 * T, { startCaught: c0 });
    if (!r.ok) return false;
    await tapKey(cdp, 'KeyF');
    await sleep(150);
    r = await walkTo(cdp, 10.9 * T, 7 * T, { startCaught: c0 });
    if (!r.ok) return false;
    await dashRight(cdp);
    st = await getState(cdp);
    if (st.x <= 13.4 * T) {
      r = await walkTo(cdp, Math.min(st.x + 10, 11.2 * T), 7 * T, { startCaught: c0, timeoutMs: 4000 });
      await dashRight(cdp);
      st = await getState(cdp);
    }
    if (st.x <= 13.4 * T) return false;
    r = await walkTo(cdp, 14.5 * T, 7 * T, { startCaught: c0 });
    if (!r.ok) return false;
    await tapKey(cdp, 'KeyF');
    await sleep(100);
    await waitUntil(cdp, (s) => {
      const g = s.guards.find((x) => x.id === 'g4');
      return !g || g.y < 4.5 * T || g.y > 9.5 * T;
    });
    r = await walkTo(cdp, 18.0 * T, 7 * T, { startCaught: c0 });
    if (!r.ok) return false;
    await waitUntil(cdp, (s) => {
      const g = s.guards.find((x) => x.id === 'g4b');
      return !g || g.y < 4.5 * T || g.y > 9.5 * T;
    });
    r = await walkTo(cdp, 21.0 * T, 7 * T, { startCaught: c0 });
    if (!r.ok) return false;
    await tapKey(cdp, 'KeyE');
    await sleep(200);
    st = await getState(cdp);
    return st.mode === 'win';
  });

  const finalState = await getState(cdp);
  await beat('win', { ok: finalState.mode === 'win', caught: finalState.caught });
  return { log, finalState };
}
