// Browser smoke test: drives headless Chrome over the DevTools protocol, plays a scripted line
// into a session and checks the grading. Usage: npm run dev (in another terminal), then npm run smoke.
//   SMOKE_ONLY=wizard,ui   run only these sections (names in SECTIONS below)
//   SMOKE_VERBOSE=1        print every check, not just failures
//   SMOKE_SHOTS=dir        save screenshots       SMOKE_URL=http://127.0.0.1:8765/  where the dev server is
// Audio is muted: grading reads the app's own clock, not the speakers.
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
  '--autoplay-policy=no-user-gesture-required', '--window-size=1440,1000', '--no-first-run', '--mute-audio', URL_], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const SECTIONS = ['lines', 'ui', 'sections', 'repeats', 'feel', 'tap', 'progressions', 'keys', 'comping', 'report', 'stopgo', 'wizard'];
const ONLY = process.env.SMOKE_ONLY?.split(',').map((x) => x.trim()).filter(Boolean);
const VERBOSE = !!process.env.SMOKE_VERBOSE;
const unknown = ONLY?.filter((x) => !SECTIONS.includes(x)) ?? [];
if (unknown.length) { console.error(`unknown section ${unknown.join(', ')}; sections: ${SECTIONS.join(', ')}`); process.exit(2); }
let failed = false;
let passed = 0;
const ran = [];
const errors = [];
/** Quiet by default: failures print in full, passes only count (SMOKE_VERBOSE=1 prints them too). */
const check = (ok, what) => {
  if (ok) passed++; else failed = true;
  if (!ok || VERBOSE) console.log((ok ? 'ok   ' : 'FAIL ') + what);
};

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
    if (!r.result) throw new Error(JSON.stringify(r.error ?? r));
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

  // Every section starts from the same state (built-in ii–V–I in C, 120 bpm, swing, 1 chorus, Lines),
  // so any of them can run alone. Sections that need more set it themselves.
  await evaluate(`window.__smokeBase = () => {
    const $ = (id) => document.getElementById(id);
    const set = (id, v) => { const el = $(id); el.value = v; el.dispatchEvent(new Event('input')); };
    for (const d of ['summary', 'wizard', 'settingsDlg']) if ($(d).open) $(d).close();
    if ($('stopGo').checked) $('stopGo').click();
    $('tabLines').click();
    set('preset', '251-long'); set('key', 'C'); set('tempo', 120); set('choruses', '1'); set('feel', 'swing');
  }`);
  const section = async (name, run) => {
    if (ONLY && !ONLY.includes(name)) return;
    ran.push(name);
    await evaluate('window.__smokeBase()');
    await run();
  };


  // Dm7: F4 C5 | G7: B4 F4 | Cmaj7: B4 (not nearest) D4 (wrong) | B4 rest (missed)
  await section('lines', async () => {
    const result = await evaluate(`(async () => {
      const set = (id, v) => { const el = document.getElementById(id); el.value = v; el.dispatchEvent(new Event('input')); };
      document.getElementById('tabLines').click();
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
    check(result.dialogOpen, 'summary dialog opened at the end');
    check(JSON.stringify(tones) === JSON.stringify(expectTones), `verdicts ${tones.join(',')}`);
    check(result.stats.startsWith('63%'), `summary stats: ${result.stats}`);
    if (failed) console.log(result.log.join('\n'));

  });

  // Tabs, mixer and settings
  await section('ui', async () => {
    const ui = await evaluate(`(async () => {
      const $ = (id) => document.getElementById(id), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      $('summary').close();
      const opts = () => [...$('exercise').options].map((o) => o.value).join(',');
      $('tabComping').click();
      const comping = { body: document.body.classList.contains('comping'), drills: opts(), tol: $('tolRow').style.display };
      $('tabLines').click();
      const lines = { body: document.body.classList.contains('comping'), drills: opts() };
      $('mixBtn').click(); const mixOpen = !$('mixPanel').hidden;
      document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); const mixClosed = $('mixPanel').hidden;
      $('settingsBtn').click(); const dlgOpen = $('settingsDlg').open;
      const calInside = $('settingsDlg').contains($('cal')) && $('settingsDlg').contains($('midiInput'));
      $('settingsClose').click();
      $('tabComping').click();
      const set = (id, v) => { const el = $(id); el.value = v; el.dispatchEvent(new Event('input')); };
      set('compRange', 'custom'); const customShown = $('compCustomRow').style.display !== 'none';
      set('compLo', '60'); set('compHi', '62'); // too narrow: widened from the other end
      const fixed = [$('compLo').value, $('compHi').value].join('-');
      const dimmed = document.querySelectorAll('.kbd .k.out').length;
      set('compRange', 'c3-g4');
      const range = { customShown, fixed, dimmed, hidden: $('compCustomRow').style.display === 'none', help: $('splitHelp').textContent };
      set('compRange', 'full');
      $('handWide').click();
      set('exercise', 'wide-upper');
      const wide = { rangeHidden: $('compRangeRow').style.display === 'none' && $('handSpanRow').style.display === 'none', drills: opts(), selected: $('handWide').getAttribute('aria-selected'), help: $('splitHelp').textContent };
      $('handLeft').click();
      const backToLeft = $('compRangeRow').style.display !== 'none' && $('handSpanRow').style.display !== 'none' && $('handSpan').value === '14' && $('exercise').value === 'lh-guide-pairs';
      $('handWide').click(); const remembered = $('exercise').value; $('handLeft').click();
      $('tabLines').click();
      return { range, wide, backToLeft, remembered, comping, lines, mixOpen, mixClosed, dlgOpen, calInside, dlgClosed: !$('settingsDlg').open };
    })()`);
    check(ui.comping.body && ui.comping.drills === 'lh-guide-pairs,lh-shells-2,lh-shells-3,lh-rootless-4,lh-rootless-alt,lh-quartal,lh-corea' && ui.comping.tol === 'none', `Comping tab: ${JSON.stringify(ui.comping)}`);
    check(!ui.lines.body && ui.lines.drills === 'guide-half,guide-quarter,chord-quarter', `Lines tab: ${JSON.stringify(ui.lines)}`);
    check(ui.wide.rangeHidden && ui.wide.selected === 'true' && ui.wide.drills === 'wide-drop2,wide-basie,wide-so-what,wide-herbie,wide-bossa,wide-upper'
      && ui.wide.help.includes('A2') && ui.backToLeft && ui.remembered === 'wide-upper',
      `Two hands sub-tab: ${JSON.stringify(ui.wide)} back=${ui.backToLeft} remembered=${ui.remembered}`);
    check(ui.mixOpen && ui.mixClosed, 'mixer opens and closes on an outside click');
    check(ui.dlgOpen && ui.calInside && ui.dlgClosed, 'settings dialog holds MIDI + latency, opens and closes');
    check(ui.range.customShown && ui.range.fixed === '48-62' && ui.range.dimmed > 30 && ui.range.hidden && ui.range.help.includes('between C3 and G4'),
      `comping range picker: ${JSON.stringify(ui.range)}`);

  });

  // Sidebar sections fold to one-line summaries; starting a session leaves them as they are
  await section('sections', async () => {
    const secs = await evaluate(`(async () => {
      const $ = (id) => document.getElementById(id), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      $('tabLines').click();
      const time = $('sumTime').textContent, changes = $('sumChanges').textContent;
      const editorHidden = $('chartEditor').hidden;
      $('editChords').click(); const editorShown = !$('chartEditor').hidden; $('editChords').click();
      const openBefore = [...document.querySelectorAll('details.sec')].map((d) => d.open).join();
      $('startBtn').click(); await sleep(100);
      const openDuring = [...document.querySelectorAll('details.sec')].map((d) => d.open).join();
      const bodyShown = getComputedStyle(document.querySelector('#secDrill .sec-body')).display !== 'none';
      $('startBtn').click(); await sleep(100); $('summary').close();
      return { time, changes, editorHidden, editorShown, untouched: openBefore === openDuring && bodyShown };
    })()`);
    check(secs.time.includes('bpm') && secs.changes.length > 0 && secs.editorHidden && secs.editorShown && secs.untouched,
      `sidebar sections: ${JSON.stringify(secs)}`);

  });

  // "%" bars join the bar before them in one wider tile (within a row of 4)
  await section('repeats', async () => {
    const joined = await evaluate(`(async () => {
      const $ = (id) => document.getElementById(id);
      $('chartText').value = '| C7 | % | F7 | % | % | Bb7 |'; $('chartText').dispatchEvent(new Event('input'));
      const tiles = [...document.querySelectorAll('#chart .bar')].map((b) => b.querySelector('.chords').innerText.replace(/\\s+/g, ' ') + '/' + (b.style.gridColumn || '1'));
      const marks = document.querySelectorAll('#chart .marks i').length;
      return { tiles, marks };
    })()`);
    await shot('chart-repeats');
    check(JSON.stringify(joined.tiles) === JSON.stringify(['C7 ×2/span 2', 'F7 ×2/span 2', 'F7/1', 'B♭7/1']) && joined.marks === 24,
      `repeated bars joined: ${JSON.stringify(joined)}`);

  });

  // Feel: Brazilian plays (kick and cross-stick voices run without errors) and turns walking bass off
  await section('feel', async () => {
    const feel = await evaluate(`(async () => {
      const $ = (id) => document.getElementById(id), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      const set = (id, v) => { const el = $(id); el.value = v; el.dispatchEvent(new Event('input')); };
      const options = [...$('feel').options].map((o) => o.value).join();
      set('feel', 'brazilian'); set('tempo', 200);
      const r = { options, walkingOff: $('walking').disabled, help: $('feelHelp').textContent, sum: $('sumTime').textContent };
      $('startBtn').click(); await sleep(2500); r.locked = $('feel').disabled; $('startBtn').click(); await sleep(200); $('summary').close();
      set('feel', 'swing'); set('tempo', 120);
      r.walkingBack = !$('walking').disabled;
      return r;
    })()`);
    check(feel.options === 'swing,brazilian' && feel.walkingOff && feel.walkingBack && feel.locked && feel.help.includes('500 Miles High') && feel.sum.includes('Brazilian'),
      `Brazilian feel: ${JSON.stringify(feel)}`);

  });

  // Tap tempo: four taps 400 ms apart = 150 bpm
  await section('tap', async () => {
    const tapped = await evaluate(`(async () => {
      const $ = (id) => document.getElementById(id), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      // taps start exactly 400 ms apart, however long each tap's handler takes (busy-wait: timers drift on an idle page)
      const t0 = performance.now();
      for (let i = 0; i < 4; i++) { while (performance.now() < t0 + i * 400); $('tapBtn').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 })); }
      const r = { slider: +$('tempo').value, label: $('tempoVal').textContent, btn: $('tapBtn').textContent };
      const set = (id, v) => { const el = $(id); el.value = v; el.dispatchEvent(new Event('input')); };
      set('tempo', 120);
      return r;
    })()`);
    check(Math.abs(tapped.slider - 150) <= 4 && tapped.label === tapped.slider + ' bpm' && tapped.btn === 'Tap 4', `tap tempo: ${JSON.stringify(tapped)}`);

  });

  // Saved progressions: save a copy, edit, rename, duplicate, delete
  await section('progressions', async () => {
    const prog = await evaluate(`(async () => {
      const $ = (id) => document.getElementById(id);
      const set = (id, v) => { const el = $(id); el.value = v; el.dispatchEvent(new Event('input')); };
      const name = (n) => { $('progName').value = n; $('progNameRow').requestSubmit(); };
      const mine = () => [...$('preset').querySelectorAll('optgroup[label="My progressions"] option')].map((o) => o.textContent);
      set('preset', 'blues'); set('key', 'F');
      $('progSave').click(); const suggested = $('progName').value; name('Smoke <b>blues</b>');
      const saved = { value: $('preset').value, names: mine(), keyOn: !$('key').disabled, written: $('writtenKey').value, sum: $('sumChanges').textContent, rename: !$('progRename').hidden, save: $('progSave').hidden };
      $('chartText').value = '| F7 | Bb7 |'; $('chartText').dispatchEvent(new Event('input'));
      const stillSaved = $('preset').value === saved.value;
      $('progRename').click(); name('Smoke short');
      $('progDup').click(); const dupName = $('progName').value; $('progNameCancel').click();
      const afterDup = { names: mine(), text: $('chartText').value, value: $('preset').value };
      const realConfirm = window.confirm; window.confirm = () => true;
      $('progDelete').click(); set('preset', afterDup.names.includes('Smoke short') ? [...$('preset').options].find((o) => o.textContent === 'Smoke short').value : ''); $('progDelete').click();
      window.confirm = realConfirm;
      const afterDelete = { names: mine(), value: $('preset').value, text: $('chartText').value };
      set('preset', '251-long'); set('key', 'C');
      return { suggested, saved, stillSaved, dupName, afterDup, afterDelete };
    })()`);
    check(prog.suggested === 'Jazz blues in F' && prog.saved.value.startsWith('saved:') && prog.saved.names.join() === 'Smoke <b>blues</b>' && prog.saved.keyOn
      && prog.saved.written === 'F' && prog.saved.sum === 'Smoke <b>blues</b> · in F' && prog.saved.rename && prog.saved.save && prog.stillSaved
      && prog.dupName === 'Smoke short copy' && prog.afterDup.names.join() === 'Smoke short,Smoke short copy' && prog.afterDup.text === '| F7 | Bb7 |'
      && prog.afterDelete.names.length === 0 && prog.afterDelete.value === 'custom' && prog.afterDelete.text === '| F7 | Bb7 |',
      `saved progressions: ${JSON.stringify(prog)}`);

  });

  // Custom chart keys: an edited built-in stays written in the key it showed (C here), chosen with Written in, played in another key; the text stays as written
  await section('keys', async () => {
    const keys = await evaluate(`(async () => {
      const $ = (id) => document.getElementById(id);
      const set = (id, v) => { const el = $(id); el.value = v; el.dispatchEvent(new Event('input')); };
      const tiles = () => [...document.querySelectorAll('#chart .bar .chords')].map((b) => b.innerText.replace(/\\s+/g, ' ')).join('|');
      $('chartText').value = '| Gm7 C7 | Fmaj7 |'; $('chartText').dispatchEvent(new Event('input'));
      const r = { shown: !$('writtenRow').hidden, guess: $('writtenKey').value, asWritten: $('key').selectedOptions[0].textContent };
      set('writtenKey', 'Dm'); r.minorKeys = [...$('key').options].some((o) => o.value === 'Bbm');
      set('writtenKey', 'F'); set('key', 'Bb');
      r.tiles = tiles(); r.text = $('chartText').value; r.sum = $('sumChanges').textContent;
      set('key', 'all'); r.bars = document.querySelectorAll('#chart .bar').length;
      set('preset', '251-long'); r.presetHides = $('writtenRow').hidden; set('key', 'C');
      return r;
    })()`);
    check(keys.shown && keys.guess === 'C' && keys.asWritten === 'As written (C)' && keys.minorKeys
      && keys.tiles === 'Cm7 F7|B♭maj7' && keys.text === '| Gm7 C7 | Fmaj7 |' && keys.sum === 'Custom chords · in B♭'
      && keys.bars === 24 && keys.presetHides, `custom chart keys: ${JSON.stringify(keys)}`);

  });

  // Left-hand comping, 4-note rootless: Dm7 F A C E | G7 hold F A E, C->B | Cmaj7 with the root (wrong) | rest
  await section('comping', async () => {
    await evaluate(`(async () => {
      const set = (id, v) => { const el = document.getElementById(id); el.value = v; el.dispatchEvent(new Event('input')); };
      document.getElementById('tabComping').click();
      set('exercise', 'lh-rootless-4'); set('compRange', 'full');
      document.getElementById('startBtn').click();
      const T = window.__toolshed, S = T.session, sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      const at = async (beat) => { const t = S.tempoMap.beatToTime(beat); while (T.heardNow() < t) await sleep(2); };
      const down = (ns) => ns.forEach((n, i) => T.app.noteOn(n, 90, performance.now() + i * 8));
      const up = (ns) => ns.forEach((n) => T.app.noteOff(n));
      await at(-1); window.__smokeHint = document.getElementById('targets').innerText;
      await at(0.1); down([53, 57, 60, 64]);
      await at(3.8); up([60]); down([59]);
      await at(4.6);
    })()`);
    await shot('voicing-live');
    const vres = await evaluate(`(async () => {
      const T = window.__toolshed, S = T.session, sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      const at = async (beat) => { const t = S.tempoMap.beatToTime(beat); while (T.heardNow() < t) await sleep(2); };
      const down = (ns) => ns.forEach((n, i) => T.app.noteOn(n, 90, performance.now() + i * 8));
      const up = (ns) => ns.forEach((n) => T.app.noteOff(n));
      await at(8.05); up([53, 57, 59, 64]); down([52, 55, 59, 60]);
      await at(9); up([52, 55, 59, 60]);
      while (window.__toolshed.session) await sleep(50);
      return {
        hint: window.__smokeHint,
        fig: { kbd: !!document.querySelector('#fbFig svg.minikbd'), bad: document.querySelectorAll('#fbFig .bad').length, fns: document.querySelectorAll('#fbFig .fn').length },
        dialogOpen: document.getElementById('summary').open,
        stats: document.getElementById('sumStats').innerText.replace(/\\n/g, ' | '),
        log: [...document.querySelectorAll('#log div')].reverse().map((d) => d.className + ': ' + d.innerText),
      };
    })()`);
    await shot('voicing-summary');
    const vtones = vres.log.map((l) => l.split(':')[0]);
    check(vres.hint.startsWith('Targets for Dm7: 4 notes. A:') && vres.hint.includes('start with: F3 A3 C4 E4'), `voicing hint: ${vres.hint}`);
    check(JSON.stringify(vtones) === JSON.stringify(['good', 'good', 'bad', 'good']), `voicing verdicts ${vtones.join(',')}`);
    check(vres.log[1]?.includes('moved 1 (smoothest 1)'), `held common tones counted: ${vres.log[1]}`);
    check(vres.dialogOpen && vres.stats.startsWith('67%'), `voicing summary: ${vres.stats}`);
    check(vres.fig.kbd && vres.fig.bad === 1 && vres.fig.fns === 4, `live voicing picture (last: Cmaj7 with the root, red): ${JSON.stringify(vres.fig)}`);
    if (failed) console.log(vres.log.join('\n'));

  });

  // Comping report: Dm7 A | G7 B | Cmaj7 E G B D (+2 over E A B D, planning ahead) | Cmaj7 held
  await section('report', async () => {
    const rep = await evaluate(`(async () => {
      const $ = (id) => document.getElementById(id), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      $('summary').close();
      const set = (id, v) => { const el = $(id); el.value = v; el.dispatchEvent(new Event('input')); };
      $('tabComping').click(); set('exercise', 'lh-rootless-4'); set('compRange', 'full');
      set('tempo', 200);
      $('startBtn').click();
      const T = window.__toolshed, S = T.session;
      const at = async (beat) => { const t = S.tempoMap.beatToTime(beat); while (T.heardNow() < t) await sleep(2); };
      const play = async (beat, ns) => { await at(beat); ns.forEach((n) => T.app.noteOn(n, 90, performance.now())); await at(beat + 1); ns.forEach((n) => T.app.noteOff(n)); };
      await play(0.05, [53, 57, 60, 64]); await play(4.05, [53, 57, 59, 64]); await play(8.05, [52, 55, 59, 62]);
      while (window.__toolshed.session) await sleep(50);
      await sleep(100);
      const sel = [...document.querySelectorAll('#sumReport g.mv')].findIndex((g) => g.classList.contains('sel'));
      return { bars: document.querySelectorAll('#sumReport g.mv').length, sel, detail: document.querySelector('#sumReport .rp-detail').innerText.replace(/\\s+/g, ' ') };
    })()`);
    await shot('voicing-report');
    check(rep.bars === 4 && rep.sel === 2 && rep.detail.includes('+2') && rep.detail.includes('Smoothest'), `comping report: ${JSON.stringify(rep)}`);

  });

  // Stop & go: the band waits at Dm7, G7 (a wrong voicing first: it keeps waiting) and Cmaj7; the 2nd Cmaj7 bar runs on
  await section('stopgo', async () => {
    const sg = await evaluate(`(async () => {
      const $ = (id) => document.getElementById(id), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      const set = (id, v) => { const el = $(id); el.value = v; el.dispatchEvent(new Event('input')); };
      $('tabComping').click(); set('exercise', 'lh-rootless-4'); set('compRange', 'full'); set('tempo', 200);
      $('stopGo').click();
      $('startBtn').click();
      const T = window.__toolshed, S = T.session;
      const waitFor = async (sym) => { for (let i = 0; i < 400 && S.waiting()?.chord.sym !== sym; i++) await sleep(10); return S.waiting()?.chord.sym; };
      const play = async (ns) => { ns.forEach((n) => T.app.noteOn(n, 90, performance.now())); await sleep(250); ns.forEach((n) => T.app.noteOff(n)); };
      const out = { stops: [] };
      out.stops.push(await waitFor('Dm7'));
      await sleep(800); // more than two beats at 200 bpm
      out.heldBeat = S.heardBeat(); out.sign = $('countin').textContent; out.prompt = $('fbSub').innerText;
      await play([53, 57, 60, 64]);
      out.stops.push(await waitFor('G7'));
      await play([55, 59, 62, 65]); // with the root: wrong
      await sleep(300);
      out.stillWaiting = S.waiting()?.chord.sym;
      await play([53, 57, 59, 64]);
      out.stops.push(await waitFor('Cmaj7'));
      await play([52, 55, 59, 62]);
      while (window.__toolshed.session) await sleep(50);
      out.dialogOpen = $('summary').open;
      out.log = [...document.querySelectorAll('#log div')].reverse().map((d) => d.className + ': ' + d.innerText);
      $('summary').close();
      $('stopGo').click();
      return out;
    })()`);
    check(sg.stops.join() === 'Dm7,G7,Cmaj7' && sg.heldBeat === 0 && sg.sign === '⏸' && sg.prompt.includes('Waiting for Dm7'), `stop & go waits: ${JSON.stringify({ ...sg, log: undefined })}`);
    check(sg.stillWaiting === 'G7', `stop & go keeps waiting after a wrong voicing: ${sg.stillWaiting}`);
    check(sg.dialogOpen && !sg.log.some((l) => l.startsWith('miss')), `stop & go finishes with no misses: ${sg.log.join(' / ')}`);
  });

  // Quick setup wizard: each page drives the sidebar controls; options follow the tab
  await section('wizard', async () => {
    const wizShot = async (n) => shot('wizard-' + n);
    await evaluate(`(() => { document.getElementById('tabLines').click(); document.getElementById('wizardBtn').click(); })()`);
    await wizShot(1);
    const wiz = await evaluate(`(async () => {
      const $ = (id) => document.getElementById(id), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      const S = window.__toolshed.app.settings, out = {};
      out.open = $('wizard').open;
      out.handsHiddenOnLines = $('wizHandsBox').hidden;
      $('wizMode').querySelector('[data-v=comping]').click();
      $('wizHands').querySelector('[data-v=wide]').click();
      out.wide = S.mode === 'comping' && S.compHands === 'wide' && $('handWide').getAttribute('aria-selected') === 'true';
      out.drillsMatch = $('wizExercise').innerHTML === $('exercise').innerHTML;
      $('wizHands').querySelector('[data-v=left]').click();
      $('wizNext').click();
      const pick = (id, v) => { const el = $(id); el.value = v; el.dispatchEvent(new Event('input')); };
      pick('wizPreset', 'blues');
      pick('wizTempo', '140');
      $('wizChoruses').querySelector('[data-v="2"]').click();
      $('wizFeel').querySelector('[data-v=brazilian]').click();
      out.changes = [S.preset, S.tempo, S.choruses, S.feel, $('preset').value, $('tempoVal').textContent].join();
      await sleep(50);
      return out;
    })()`);
    await wizShot(2);
    const wiz3 = await evaluate(`(async () => {
      const $ = (id) => document.getElementById(id), S = window.__toolshed.app.settings, out = {};
      $('wizNext').click();
      const shown = () => [...document.querySelectorAll('#wizard .wiz-opt')].filter((r) => !r.hidden).map((r) => r.querySelector('b').textContent);
      out.comping = shown().join();
      out.walkingOff = $('wizWalkingRow').classList.contains('off') && $('wizWalking').disabled;
      $('wizStopGo').click();
      out.stopGo = S.stopGo && $('stopGo').checked;
      out.next = $('wizNext').textContent;
      out.doneHidden = $('wizDone').hidden;
      return out;
    })()`);
    await wizShot(3);
    const wiz4 = await evaluate(`(() => {
      const $ = (id) => document.getElementById(id), S = window.__toolshed.app.settings;
      $('wizStopGo').click();
      document.querySelectorAll('#wizard .wiz-steps li')[0].click();
      $('wizMode').querySelector('[data-v=lines]').click();
      document.querySelectorAll('#wizard .wiz-steps li')[2].click();
      const lines = [...document.querySelectorAll('#wizard .wiz-opt')].filter((r) => !r.hidden).map((r) => r.querySelector('b').textContent).join();
      $('wizFeel').querySelector('[data-v=swing]').click();
      document.querySelector('#secDrill').open = true;
      $('wizNext').click(); // Finish
      const folded = [...document.querySelectorAll('details.sec')].every((d) => !d.open);
      return { lines, closed: !$('wizard').open, mode: S.mode, stopGo: S.stopGo, folded, started: !!window.__toolshed.session, saved: S.openSecs.length, msg: $('fbMain').textContent };
    })()`);
    check(wiz.open && wiz.handsHiddenOnLines && wiz.wide && wiz.drillsMatch, `wizard page 1 sets the tab and hands: ${JSON.stringify(wiz)}`);
    check(wiz.changes === 'blues,140,2,brazilian,blues,140 bpm', `wizard page 2 sets the changes: ${wiz.changes}`);
    check(wiz3.comping === 'Range,Hand span,Show targets,Suggest,Stop & go,Walking bass' && wiz3.walkingOff && wiz3.stopGo && wiz3.next === 'Finish' && wiz3.doneHidden,
      `wizard options for left-hand comping: ${JSON.stringify(wiz3)}`);
    check(wiz4.lines === 'Timing,Grade notes from,Show targets,Walking bass' && wiz4.closed && wiz4.mode === 'lines' && !wiz4.stopGo, `wizard options for lines: ${JSON.stringify(wiz4)}`);
    check(wiz4.folded && !wiz4.started && wiz4.saved === 0 && wiz4.msg === 'Ready', `wizard Finish folds the sidebar and doesn't start: ${JSON.stringify(wiz4)}`);
  });

  check(errors.length === 0, `no page errors${errors.length ? ': ' + errors.join('; ') : ''}`);
  console.log(`${failed ? 'FAILED' : 'passed'}: ${passed} ok${failed ? ', some failed (above)' : ''} · sections: ${ran.join(', ')}`);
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
