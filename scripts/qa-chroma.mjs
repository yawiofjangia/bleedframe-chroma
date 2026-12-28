/**
 * Chroma edition headless QA: title → win via real keys, 0 console errors.
 * Screenshots: title / steal-red / mono / win → review-shots-chroma/
 */
import fs from 'node:fs';
import path from 'node:path';
import {
  closeTab,
  launchChrome,
  openTab,
  playFullRun,
  screenshot,
  startServer,
} from './harness.mjs';

const ROOT = process.cwd();
const DIST = path.join(ROOT, 'dist');
const SHOTS = path.join(ROOT, 'review-shots-chroma');
fs.mkdirSync(SHOTS, { recursive: true });

const results = [];
function assertCheck(group, label, cond, detail = '') {
  results.push({ group, label, pass: !!cond, detail });
  const tag = cond ? 'PASS' : 'FAIL';
  console.log(`[${tag}] ${group} :: ${label}${detail ? ` — ${detail}` : ''}`);
}

async function main() {
  if (!fs.existsSync(path.join(DIST, 'index.html'))) {
    console.error('dist/ missing — run npm run build first');
    process.exit(1);
  }
  const { server, port } = await startServer(DIST);
  const debugPort = 9400 + Math.floor(Math.random() * 400);
  const { chrome } = await launchChrome(debugPort, { width: 1280, height: 720 });
  const consoleErrors = [];
  const baseUrl = `http://127.0.0.1:${port}/`;

  try {
    const tab = await openTab(debugPort, baseUrl, 1280, 720, consoleErrors);
    const { cdp } = tab;
    const runStart = Date.now();
    const { log, finalState } = await playFullRun(cdp, {
      onBeat: async (rec) => {
        if (rec.name === 'title') await screenshot(cdp, path.join(SHOTS, 'title.png'));
        if (rec.name === 'steal-red') await screenshot(cdp, path.join(SHOTS, 'steal-red.png'));
        if (rec.name === 'mono') await screenshot(cdp, path.join(SHOTS, 'mono.png'));
        if (rec.name === 'win') await screenshot(cdp, path.join(SHOTS, 'win.png'));
      },
    });
    const wall = ((Date.now() - runStart) / 1000).toFixed(2);
    const titleBeat = log.find((b) => b.name === 'title');
    const redBeat = log.find((b) => b.name === 'steal-red');
    const monoBeat = log.find((b) => b.name === 'mono');
    const winBeat = log.find((b) => b.name === 'win');
    assertCheck('BOOT', 'starts on title screen', titleBeat?.ok, `mode=${titleBeat?.mode}`);
    assertCheck('STEAL', 'red stolen via real [E]', !!redBeat?.ok, `mask=${redBeat?.mask}`);
    assertCheck('MONO', 'all four stolen before finale cart', monoBeat?.mask === 15, `mask=${monoBeat?.mask}`);
    assertCheck('WIN', 'win screen via real keys', winBeat?.ok && finalState.mode === 'win', `mode=${finalState.mode}`);
    assertCheck(
      'SHOTS',
      'title / steal-red / mono / win written',
      ['title.png', 'steal-red.png', 'mono.png', 'win.png'].every((f) => fs.existsSync(path.join(SHOTS, f)))
    );
    assertCheck(
      'CONSOLE',
      'zero console errors / uncaught exceptions',
      consoleErrors.length === 0,
      `errors=${consoleErrors.length}`
    );
    if (consoleErrors.length) console.error(consoleErrors.join('\n'));
    console.log(
      `\n>>> CHROMA QA FULL RUN: wallTime=${wall}s, gameTime=${finalState.timeSec.toFixed(2)}s, caught=${finalState.caught} <<<\n`
    );
    await closeTab(debugPort, tab);
    const passed = results.filter((r) => r.pass).length;
    const failed = results.filter((r) => !r.pass).length;
    console.log(`Summary: ${passed}/${results.length} assertions passed (${failed} failed).`);
    process.exitCode = failed > 0 ? 1 : 0;
  } finally {
    chrome.kill();
    server.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
