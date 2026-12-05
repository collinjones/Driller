// Browser smoke test: drives headless Chrome over the DevTools protocol, plays a scripted line
// into a session and checks the grading. Usage: npm run dev (in another terminal), then npm run smoke.
//   SMOKE_URL=http://127.0.0.1:8765/ npm run smoke      SMOKE_SHOTS=dir  saves screenshots
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const URL_ = process.env.SMOKE_URL ?? 'http://127.0.0.1:8765/';
const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const SHOTS = process.env.SMOKE_SHOTS;
const PORT = 9333;
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'toolshed-smoke-'));
const chrome = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`,
  '--autoplay-policy=no-user-gesture-required', '--window-size=1440,1000', '--no-first-run', URL_], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = false;
const errors = [];

try {
  let page;
  for (let i = 0; i < 40 && !page; i++) {
    try { page = (await (await fetch(`http://127.0.0.1:${PORT}/json`)).json()).find((t) => t.type === 'page'); } catch {}
    if (!page) await sleep(250);
  }
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((r) => (ws.onopen = r));
  let id = 0;
  const pending = {};
  ws.onmessage = (m) => {
    const d = JSON.parse(m.data);
    if (d.id && pending[d.id]) { pending[d.id](d); delete pending[d.id]; }
    else if (d.method === 'Runtime.exceptionThrown') errors.push(d.params.exceptionDetails.exception?.description ?? d.params.exceptionDetails.text);
    else if (d.method === 'Runtime.consoleAPICalled' && d.params.type === 'error') errors.push(d.params.args.map((a) => a.value ?? a.description).join(' '));
  };
  const send = (method, params = {}) => new Promise((r) => { const i = ++id; pending[i] = r; ws.send(JSON.stringify({ id: i, method, params })); });
  const evaluate = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (r.result.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description);
    return r.result.result.value;
  };
  const shot = async (name) => {
    if (!SHOTS) return;
    const r = await send('Page.captureScreenshot', { format: 'png' });
    fs.mkdirSync(SHOTS, { recursive: true });
    fs.writeFileSync(path.join(SHOTS, name + '.png'), Buffer.from(r.result.data, 'base64'));
  };
  await send('Runtime.enable');
  await send('Page.enable');
  await send('Page.reload');
  await sleep(1500);

  // Dm7: F4 C5 | G7: B4 F4 | Cmaj7: B4 (not nearest) D4 (wrong) | B4 rest (missed)
  const result = await evaluate(`(async () => {
    const set = (id, v) => { const el = document.getElementById(id); el.value = v; el.dispatchEvent(new Event('input')); };
    set('exercise', 'guide-half'); set('preset', '251-long'); set('key', 'C'); set('tempo', 120); set('choruses', '1');
    document.getElementById('startBtn').click();
    const T = window.__toolshed, S = T.session, sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const plan = [65, 72, 71, 65, 71, 62, 71, null];
    for (let s = 0; s < plan.length; s++) {
      const target = S.tempoMap.beatToTime(s * 2) + (s % 2 ? 0.02 : -0.015);
      while (T.heardNow() < target) await sleep(2);
      if (plan[s] !== null) { T.app.noteOn(plan[s], 100, performance.now()); setTimeout(() => T.app.noteOff(plan[s]), 300); }
    }
    while (window.__toolshed.session) await sleep(50);
    return {
      dialogOpen: document.getElementById('summary').open,
      stats: document.getElementById('sumStats').innerText.replace(/\\n/g, ' | '),
      log: [...document.querySelectorAll('#log div')].reverse().map((d) => d.className + ': ' + d.innerText),
    };
  })()`);
  await shot('summary');

  const expectTones = ['good', 'good', 'good', 'good', 'warn', 'bad', 'good', 'miss'];
  const tones = result.log.map((l) => l.split(':')[0]);
  const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) failed = true; };
  check(result.dialogOpen, 'summary dialog opened at the end');
  check(JSON.stringify(tones) === JSON.stringify(expectTones), `verdicts ${tones.join(',')}`);
  check(result.stats.startsWith('63%'), `summary stats: ${result.stats}`);
  check(errors.length === 0, `no page errors${errors.length ? ': ' + errors.join('; ') : ''}`);
  if (failed) console.log(result.log.join('\n'));
  ws.close();
} catch (e) {
  console.error(e);
  failed = true;
} finally {
  const exited = new Promise((r) => chrome.once('exit', r));
  chrome.kill();
  await Promise.race([exited, sleep(3000)]);
  fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
process.exit(failed ? 1 : 0);
