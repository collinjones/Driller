// Browser smoke test: drives headless Chrome over the DevTools protocol, plays a scripted line
// into a session and checks the grading. Usage: npm run dev (in another terminal), then npm run smoke.
//   SMOKE_ONLY=wizard,ui   run only these sections (names in SECTIONS below)
//   SMOKE_VERBOSE=1        print every check, not just failures
//   SMOKE_SHOTS=dir        save screenshots       SMOKE_URL=http://127.0.0.1:8765/  where the dev server is
//   SMOKE_ENGINE=webkit   run in WebKit (Safari's engine, as on the iPad) through Playwright instead of Chrome
// Audio is muted: grading reads the app's own clock, not the speakers.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const URL_ = process.env.SMOKE_URL ?? 'http://127.0.0.1:8765/';
const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const SHOTS = process.env.SMOKE_SHOTS;
const PORT = +(process.env.SMOKE_PORT ?? 9333); // another port lets two runs share the machine
const ENGINE = process.env.SMOKE_ENGINE ?? 'chrome';
if (!['chrome', 'webkit'].includes(ENGINE)) { console.error(`SMOKE_ENGINE is chrome or webkit, not ${ENGINE}`); process.exit(2); }
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'toolshed-smoke-'));
const chrome = ENGINE !== 'chrome' ? null : spawn(CHROME, ['--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`,
  '--autoplay-policy=no-user-gesture-required', '--window-size=1440,1000', '--no-first-run', '--mute-audio', URL_], { stdio: 'ignore' });
let webkit = null; // the Playwright browser, on SMOKE_ENGINE=webkit
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const SECTIONS = ['lines', 'ui', 'header', 'range', 'sections', 'sidefold', 'repeats', 'layout', 'feel', 'tap', 'progressions', 'keys', 'comping', 'report', 'stopgo', 'pause', 'hover', 'touch', 'autoplay', 'octave', 'rhythms', 'midiout', 'bridge', 'tips', 'practice', 'tension', 'together', 'lineruns', 'autolines', 'solo', 'startat', 'stepper', 'charts', 'halfbeat', 'form', 'levels', 'rules', 'graded', 'strictness', 'rootok', 'voicings', 'shapes', 'forms', 'why', 'upper', 'monitor', 'monscale', 'wizard', 'lessons'];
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
  // A driver: evaluate an expression in the page (awaiting promises), screenshots, page errors. Chrome over the
  // DevTools protocol; WebKit through Playwright (it doesn't speak that protocol).
  let evaluate, shot, closeDriver;
  if (ENGINE === 'chrome') {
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
    evaluate = async (expression) => {
      const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
      if (!r.result) throw new Error(JSON.stringify(r.error ?? r));
      if (r.result.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description);
      return r.result.result.value;
    };
    shot = async (name) => {
      if (!SHOTS) return;
      const r = await send('Page.captureScreenshot', { format: 'png' });
      fs.mkdirSync(SHOTS, { recursive: true });
      fs.writeFileSync(path.join(SHOTS, name + '.png'), Buffer.from(r.result.data, 'base64'));
    };
    closeDriver = async () => ws.close();
    await send('Runtime.enable');
    await send('Page.enable');
    await send('Page.reload');
  } else {
    const { webkit: wk } = await import('playwright');
    webkit = await wk.launch();
    const page = await (await webkit.newContext({ viewport: { width: 1440, height: 1000 } })).newPage();
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    await page.goto(URL_);
    // WebKit keeps audio suspended until a user gesture (as Safari does): one real click on the page lets it start
    await page.mouse.click(1, 1);
    evaluate = (expression) => page.evaluate(expression);
    shot = async (name) => {
      if (!SHOTS) return;
      fs.mkdirSync(SHOTS, { recursive: true });
      await page.screenshot({ path: path.join(SHOTS, name + '.png') });
    };
    closeDriver = async () => {};
  }
  await sleep(1500);
  // the sidebar eases between its folded and open widths: off here, so a section measures it settled
  await evaluate(`document.head.insertAdjacentHTML('beforeend', '<style>.layout, aside { transition: none !important; }</style>')`);

  // Every section starts from the same state (built-in ii–V–I in C, 120 bpm, swing, 1 chorus, Lines),
  // so any of them can run alone. Sections that need more set it themselves.
  await evaluate(`window.__smokeBase = () => {
    const $ = (id) => document.getElementById(id);
    const set = (id, v) => { const el = $(id); el.value = v; el.dispatchEvent(new Event('input')); };
    for (const d of ['summary', 'wizard', 'settingsDlg', 'builder', 'lessons', 'voicer', 'rulesDlg', 'gradedDlg']) if ($(d).open) $(d).close();
    if (window.__toolshed.session) window.__toolshed.app.stop(false); // a running session folds the sidebar
    if (document.body.classList.contains('side-folded')) $('sideFold').click(); // the sidebar shown whole
    window.__toolshed.app.setLoop(null);
    if ($('stopGo').checked) $('stopGo').click();
    if ($('autoPlay').checked) $('autoPlay').click();
    if ($('autoOctave').checked) $('autoOctave').click();
    if ($('tensionOver').checked) { $('tensionOver').checked = false; $('tensionOver').dispatchEvent(new Event('change')); }
    if ($('tension').checked) { $('tension').checked = false; $('tension').dispatchEvent(new Event('change')); }
    set('approach', 'off'); set('tensionAlt', 'alt'); set('tensionAt', 'half'); set('tensionWhich', 'resolving');
    window.__toolshed.app.midiOut.port = null;
    window.__toolshed.app.settings.formPicks = {}; // no A/B picks on any progression
    window.__toolshed.app.settings.strictness = {}; // every drill Strict
    window.__toolshed.app.settings.ruleModes = {}; // every rule on the dial
    if (!$('midiOutMine').checked) $('midiOutMine').click();
    if (!$('midiOutAuto').checked) $('midiOutAuto').click();
    if ($('shapesBtn').getAttribute('aria-pressed') === 'false') $('shapesBtn').click();
    if ($('rangeBtn').getAttribute('aria-pressed') === 'true') $('rangeBtn').click(); // no range handles on the piano
    $('tabComping').click(); $('handLeft').click(); // Comping opens on the left hand, on its defaults
    set('exercise', 'lh-guide-pairs'); set('handSpan', '14');
    $('tabLines').click(); $('lineTargets').click(); // Lines opens on Targets
    set('preset', '251-long'); set('key', 'C'); set('tempo', 120); set('choruses', '1'); set('feel', 'swing'); set('spaceKey', 'pause');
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
      set('compRange', 'custom'); const customShown = !!$('kbd').querySelector('.grip[data-id=compLo]') && !!$('kbd').querySelector('.grip[data-id=compHi]'); // dragged on the piano
      set('compLo', '60'); set('compHi', '62'); // too narrow: widened from the other end
      const fixed = [$('compLo').value, $('compHi').value].join('-');
      const dimmed = document.querySelectorAll('.kbd .k.out').length;
      set('compRange', 'c3-g4');
      const range = { customShown, fixed, dimmed, hidden: $('compCustomRow').style.display === 'none', help: $('splitHelp').textContent };
      set('compRange', 'full');
      $('handWide').click();
      set('exercise', 'wide-upper');
      const wideOpts = [...$('compRange').options].map((o) => o.value).join(',');
      set('compRange', 'c3-a5');
      const wideRange = { preset: [window.__toolshed.app.settings.wideLo, window.__toolshed.app.settings.wideHi].join('-'), help: $('splitHelp').textContent };
      set('compRange', 'custom'); set('compLo', '60'); set('compHi', '62'); // too narrow: two octaves at least
      wideRange.fixed = [$('compLo').value, $('compHi').value].join('-');
      wideRange.lhKept = [window.__toolshed.app.settings.compLo, window.__toolshed.app.settings.compHi].join('-');
      set('compRange', 'full');
      const wide = { rangeShown: $('compRangeRow').style.display !== 'none' && /–/.test($('rangeVal').textContent), wideOpts, wideRange, drills: opts(), selected: $('handWide').getAttribute('aria-selected'), help: $('splitHelp').textContent };
      $('handLeft').click();
      const backToLeft = $('compRangeRow').style.display !== 'none' && $('settingsDlg').contains($('handSpan')) && $('handSpan').value === '14' && $('exercise').value === 'lh-guide-pairs';
      $('handWide').click(); const remembered = $('exercise').value; $('handLeft').click();
      $('tabLines').click();
      return { range, wide, backToLeft, remembered, comping, lines, mixOpen, mixClosed, dlgOpen, calInside, dlgClosed: !$('settingsDlg').open };
    })()`);
    check(ui.comping.body && ui.comping.drills === 'lh-guide-pairs,lh-shells-2,lh-shells-3,lh-rootless-4,lh-rootless-alt,lh-quartal,lh-corea,lh-neo-soul' && ui.comping.tol === 'none', `Comping tab: ${JSON.stringify(ui.comping)}`);
    check(!ui.lines.body && ui.lines.drills === 'guide-half,guide-quarter,chord-quarter,solo-bebop', `Lines tab: ${JSON.stringify(ui.lines)}`);
    check(ui.wide.wideOpts === 'full,c3-c6,a2-a5,c3-a5,custom' && ui.wide.wideRange.preset === '48-81' && ui.wide.wideRange.help.includes('between C3 and A5')
      && ui.wide.wideRange.fixed === '38-62' && ui.wide.wideRange.lhKept === '46-72', `Two hands range: ${JSON.stringify(ui.wide.wideRange)} ${ui.wide.wideOpts}`);
    check(ui.wide.rangeShown && ui.wide.selected === 'true' && ui.wide.drills === 'wide-drop2,wide-basie,wide-spread,wide-shell-4ths,wide-so-what,wide-herbie,wide-bossa,wide-six,wide-upper,wide-neo-soul'
      && ui.wide.help.includes('A2') && ui.backToLeft && ui.remembered === 'wide-upper',
      `Two hands sub-tab: ${JSON.stringify(ui.wide)} back=${ui.backToLeft} remembered=${ui.remembered}`);
    check(ui.mixOpen && ui.mixClosed, 'mixer opens and closes on an outside click');
    check(ui.dlgOpen && ui.calInside && ui.dlgClosed, 'settings dialog holds MIDI + latency, opens and closes');
    check(ui.range.customShown && ui.range.fixed === '48-62' && ui.range.dimmed > 30 && ui.range.hidden && ui.range.help.includes('between C3 and G4'),
      `comping range picker: ${JSON.stringify(ui.range)}`);

  });

  // Compact the sidebar whenever: its head's button folds it to the icon strip (as playing does), saved; it unfolds
  // again from the strip; [ does the same
  await section('sidefold', async () => {
    const r = await evaluate(`(async () => {
      const $ = (id) => document.getElementById(id), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      const S = window.__toolshed.app.settings, w = () => Math.round(document.querySelector('aside').getBoundingClientRect().width);
      const out = { open: w() };
      $('sideFold').click(); await sleep(250);
      out.folded = { w: w(), cls: document.body.classList.contains('side-folded'), saved: S.sideFolded, pressed: $('sideFold').getAttribute('aria-pressed'),
        btnShown: $('sideFold').offsetParent !== null, titleHidden: document.querySelector('.aside-title').offsetParent === null,
        icons: [...document.querySelectorAll('aside .sec')].filter((el) => el.offsetParent && el.querySelector('.sec-ico').offsetParent).length };
      $('sideFold').click(); await sleep(250);
      out.back = { w: w(), cls: document.body.classList.contains('side-folded'), saved: S.sideFolded };
      window.dispatchEvent(new KeyboardEvent('keydown', { key: '[' })); await sleep(250);
      out.key = w();
      window.dispatchEvent(new KeyboardEvent('keydown', { key: '[' })); await sleep(250);
      out.keyBack = w();
      return out;
    })()`);
    if (VERBOSE) console.log(r);
    check(r.open > 250 && r.folded.w === 56 && r.folded.cls && r.folded.saved === true && r.folded.pressed === 'true', `compact button folds the sidebar to icons, saved: ${JSON.stringify(r)}`);
    check(r.folded.btnShown && r.folded.titleHidden && r.folded.icons >= 4, `folded strip: section icons and the unfold button: ${JSON.stringify(r.folded)}`);
    check(r.back.w > 250 && !r.back.cls && r.back.saved === false, `the button unfolds it again: ${JSON.stringify(r.back)}`);
    check(r.key === 56 && r.keyBack > 250, `[ folds and unfolds: ${r.key} ${r.keyBack}`);
  });

  // The header names the song and its key and holds the tempo; the folded cards carry an on/off light, no words
  await section('header', async () => {
    const r = await evaluate(`(async () => {
      const $ = (id) => document.getElementById(id), S = window.__toolshed.app.settings;
      const set = (id, v) => { const el = $(id); el.value = v; el.dispatchEvent(new Event('input')); };
      set('preset', 'blues'); set('key', 'F');
      const out = { song: $('hdrSongName').textContent, key: $('hdrKey').textContent, bpm: $('hdrTempo').value };
      const box = $('hdrTempo'); box.value = '150'; box.dispatchEvent(new Event('change'));
      out.typed = [S.tempo, $('tempo').value, $('tempoVal').value].join();
      set('tempo', 132); out.follows = box.value;
      out.words = document.querySelectorAll('.sec-sum').length;
      out.autoOff = !$('flagAuto').classList.contains('on');
      $('autoPlay').click(); out.autoOn = $('flagAuto').classList.contains('on'); $('autoPlay').click();
      $('tabComping').click(); set('exercise', 'lh-rootless-4'); $('tension').click(); set('approach', 'above');
      out.reharm = [$('flagTension').classList.contains('on'), $('flagApproach').classList.contains('on')].join();
      $('tension').click(); set('approach', 'off');
      $('startBtn').click(); out.locked = box.disabled; window.__toolshed.app.stop(false);
      $('tabMonitor').click(); out.monitorHidden = getComputedStyle($('nowSong')).display === 'none'; $('tabLines').click();
      return out;
    })()`);
    check(/blues/i.test(r.song), `header names the song: ${JSON.stringify(r)}`);
    check(r.key === 'in F' && r.bpm === '120' && r.typed === '150,150,150' && r.follows === '132' && r.locked && r.monitorHidden,
      `header key and tempo, typed and followed, locked while playing, gone on the Monitor: ${JSON.stringify(r)}`);
    check(r.words === 0 && r.autoOff && r.autoOn && r.reharm === 'true,true', `folded cards: lights, no words: ${JSON.stringify(r)}`);
  });

  // The Range control over the chart: the piano's handles while on, presets from its ▾ menu
  await section('range', async () => {
    const r = await evaluate(`(async () => {
      const $ = (id) => document.getElementById(id), S = window.__toolshed.app.settings;
      const grips = () => [...$('kbd').querySelectorAll('.grip')].map((g) => g.dataset.id).join();
      $('tabComping').click();
      const out = { val: $('rangeVal').textContent, none: grips() };
      $('rangeBtn').click(); out.on = grips(); out.pressed = $('rangeBtn').getAttribute('aria-pressed');
      $('kbd').querySelector('.grip[data-id=compHi]').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
      out.moved = [S.compHi, $('rangeVal').textContent].join();
      $('rangeMore').click(); out.menu = [...$('rangeMenu').querySelectorAll('button')].map((b) => b.dataset.v).join();
      $('rangeMenu').querySelector('[data-v=c3-g4]').click();
      out.picked = [S.compLo, S.compHi, $('rangeMenu').hidden].join();
      $('rangeBtn').click(); out.off = grips();
      $('tabLines').click(); $('lineTargets').click();
      out.linesVal = $('rangeVal').textContent;
      $('rangeMore').click(); $('rangeMenu').querySelector('[data-v="55"]').click();
      out.split = [S.split, $('rangeVal').textContent].join();
      $('rangeMore').click(); $('rangeMenu').querySelector('[data-v="0"]').click();
      out.suggestOver = document.querySelector('.pane-name').contains($('suggest'));
      out.pianoOnly = $('pianoBar').querySelectorAll('select, input').length === 1 && $('pianoBar').contains($('hints'));
      return out;
    })()`);
    await evaluate(`(() => { const $ = (id) => document.getElementById(id); $('tabComping').click(); $('rangeBtn').click(); $('rangeMore').click(); })()`);
    await shot('range-ctl');
    await evaluate(`(() => { const $ = (id) => document.getElementById(id); document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); $('rangeBtn').click(); $('tabLines').click(); })()`);
    check(r.none === '' && r.on === 'compLo,compHi' && r.pressed === 'true' && r.off === '', `range handles only while the control is on: ${JSON.stringify(r)}`);
    check(/–/.test(r.val) && r.moved.startsWith('73,') && r.menu.endsWith(',custom') && r.picked === '48,67,true', `range: dragged, and presets from ▾: ${JSON.stringify(r)}`);
    check(r.linesVal === 'all notes' && r.split === '55,from G3' && r.suggestOver && r.pianoOnly, `Lines: graded-from from ▾; Suggest over the chart, Targets alone on the piano: ${JSON.stringify(r)}`);
  });

  // Sidebar sections fold to their names (no words; the header names the song and tempo); starting a session folds the sidebar to icons and leaves them as they are
  await section('sections', async () => {
    const secs = await evaluate(`(async () => {
      const $ = (id) => document.getElementById(id), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      $('tabLines').click();
      const time = $('hdrTempo').value, changes = $('hdrSongName').textContent + ' ' + $('hdrKey').textContent, words = document.querySelectorAll('.sec-sum').length;
      const editorHidden = $('chartEditor').hidden;
      $('editChords').click(); const editorShown = !$('chartEditor').hidden; $('editChords').click();
      const openBefore = [...document.querySelectorAll('details.sec')].map((d) => d.open).join();
      $('startBtn').click(); await sleep(100);
      const openDuring = [...document.querySelectorAll('details.sec')].map((d) => d.open).join();
      // while playing the sidebar folds to its icons; the sections keep their open state for when it comes back
      const folded = getComputedStyle(document.querySelector('#secDrill .sec-body')).display === 'none';
      $('startBtn').click(); await sleep(100); $('summary').close();
      const bodyBack = getComputedStyle(document.querySelector('#secDrill .sec-body')).display !== 'none';
      return { time, changes, words, editorHidden, editorShown, untouched: openBefore === openDuring && folded && bodyBack };
    })()`);
    check(/^\d+$/.test(secs.time) && secs.changes.trim().length > 0 && secs.words === 0 && secs.editorHidden && secs.editorShown && secs.untouched,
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
    check(JSON.stringify(joined.tiles) === JSON.stringify(['C7/span 2', 'F7/span 2', 'F7/1', 'B♭7/1']) && joined.marks === 24,
      `repeated bars joined: ${JSON.stringify(joined)}`);

  });

  // Feel: Brazilian plays (kick and cross-stick voices run without errors) and turns walking bass off
  await section('feel', async () => {
    const feel = await evaluate(`(async () => {
      const $ = (id) => document.getElementById(id), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      const set = (id, v) => { const el = $(id); el.value = v; el.dispatchEvent(new Event('input')); };
      const options = [...$('feel').options].map((o) => o.value).join();
      set('feel', 'brazilian'); set('tempo', 200);
      const r = { options, walkingOff: $('walking').disabled, help: $('feelHelp').textContent };
      $('startBtn').click(); await sleep(2500); r.locked = $('feel').disabled; $('startBtn').click(); await sleep(200); $('summary').close();
      set('feel', 'swing'); set('tempo', 120);
      r.walkingBack = !$('walking').disabled;
      return r;
    })()`);
    check(feel.options === 'swing,brazilian' && feel.walkingOff && feel.walkingBack && feel.locked && feel.help.includes('500 Miles High'),
      `Brazilian feel: ${JSON.stringify(feel)}`);

    // the sidebar's picture buttons stand in for the Feel and Choruses menus, and lock with them
    const seg = await evaluate(`(async () => {
      const $ = (id) => document.getElementById(id), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      const btn = (g, v) => document.querySelector('#' + g + ' button[data-v="' + v + '"]');
      btn('feelSeg', 'brazilian').click(); btn('chorusSeg', 'inf').click();
      const r = { feel: $('feel').value, choruses: $('choruses').value, pressed: btn('feelSeg', 'brazilian').getAttribute('aria-pressed') + btn('chorusSeg', 'inf').getAttribute('aria-pressed') + btn('feelSeg', 'swing').getAttribute('aria-pressed') };
      $('startBtn').click(); await sleep(300); r.locked = btn('chorusSeg', '2').disabled; $('startBtn').click(); await sleep(200); $('summary').close();
      r.unlocked = !btn('chorusSeg', '2').disabled;
      btn('feelSeg', 'swing').click(); btn('chorusSeg', '1').click();
      r.back = $('feel').value + $('choruses').value;
      return r;
    })()`);
    check(seg.feel === 'brazilian' && seg.choruses === 'inf' && seg.pressed === 'truetruefalse' && seg.locked && seg.unlocked && seg.back === 'swing1',
      `feel and choruses buttons: ${JSON.stringify(seg)}`);
  });

  // Tap tempo: four taps 400 ms apart = 150 bpm
  await section('tap', async () => {
    const tapped = await evaluate(`(async () => {
      const $ = (id) => document.getElementById(id), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      // taps start exactly 400 ms apart, however long each tap's handler takes (busy-wait: timers drift on an idle page)
      const t0 = performance.now();
      for (let i = 0; i < 4; i++) { while (performance.now() < t0 + i * 400); $('tapBtn').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 })); }
      const r = { slider: +$('tempo').value, label: $('tempoVal').value, btn: $('tapBtn').textContent };
      const set = (id, v) => { const el = $(id); el.value = v; el.dispatchEvent(new Event('input')); };
      set('tempo', 120);
      return r;
    })()`);
    check(Math.abs(tapped.slider - 150) <= 4 && tapped.label === String(tapped.slider) && tapped.btn === 'Tap 4', `tap tempo: ${JSON.stringify(tapped)}`);

    // or type it: the box takes on change, clamps to the slider's range, and an empty box puts the tempo back
    const typed = await evaluate(`(async () => {
      const $ = (id) => document.getElementById(id), S = window.__toolshed.app.settings;
      const type = (v) => { const box = $('tempoVal'); box.value = v; box.dispatchEvent(new Event('change')); return [S.tempo, $('tempo').value, box.value].join('/'); };
      const r = { odd: type('133'), high: type('999'), empty: type('') };
      r.sum = $('hdrTempo').value;
      type('120');
      return r;
    })()`);
    check(typed.odd === '133/133/133' && typed.high === '260/260/260' && typed.empty === '260/260/260' && typed.sum === '260', `typed tempo: ${JSON.stringify(typed)}`);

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
      const saved = { value: $('preset').value, names: mine(), keyOn: !$('key').disabled, written: $('writtenKey').value, sum: $('hdrSongName').textContent + ' · ' + $('hdrKey').textContent, rename: !$('progRename').hidden, save: $('progSave').hidden };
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
      r.tiles = tiles(); r.text = $('chartText').value; r.sum = $('hdrSongName').textContent + ' · ' + $('hdrKey').textContent;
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
      await at(-1); window.__smokeHint = document.getElementById('targets').innerText; window.__smokeFig = document.querySelector('#targets .tg-fig')?.dataset.best;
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
        hint: window.__smokeHint, figBest: window.__smokeFig,
        fig: { kbd: !!document.querySelector('#fbFig svg.minikbd'), bad: document.querySelectorAll('#fbFig .bad').length, fns: document.querySelectorAll('#fbFig .fn').length },
        dialogOpen: document.getElementById('summary').open,
        stats: document.getElementById('sumStats').innerText.replace(/\\n/g, ' | '),
        log: [...document.querySelectorAll('#log div')].reverse().map((d) => d.className + ': ' + d.innerText),
      };
    })()`);
    await shot('voicing-summary');
    const vtones = vres.log.map((l) => l.split(':')[0]);
    check(vres.hint.startsWith('Play Dm7') && vres.hint.includes('start with') && vres.figBest === 'F3 A3 C4 E4' && !/[A-G][♭♯]?\d/.test(vres.hint.split('\n')[0]), `voicing hint: ${vres.hint.split('\n')[0]} · ${vres.figBest}`);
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

  // Auto-play: the app plays the suggested voicing on each chord (Stop & go on, but auto-play turns it off);
  // every one grades as good, keys light up, the player's own notes aren't graded, and there's no summary
  await section('autoplay', async () => {
    const ap = await evaluate(`(async () => {
      const $ = (id) => document.getElementById(id), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      const set = (id, v) => { const el = $(id); el.value = v; el.dispatchEvent(new Event('input')); };
      const hiddenInLines = $('secAuto').style.display !== 'none' && $('autoRhythmRow').style.display === 'none' && !$('autoPlay').checked;
      $('tabComping').click(); set('exercise', 'lh-rootless-4'); set('compRange', 'full'); set('tempo', 200);
      $('stopGo').click(); $('autoPlay').click(); set('autoRhythm', 'push');
      const out = { hiddenInLines, card: $('secAuto').style.display, sum: $('flagAuto').classList.contains('on'), rhythmHelp: $('autoRhythmHelp').textContent, locked: false, rhythmLive: false, lit: 0, hints: [], waited: false };
      $('startBtn').click();
      const T = window.__toolshed, S = T.session;
      out.locked = $('autoPlay').disabled; out.rhythmLive = !$('autoRhythm').disabled;
      await sleep(1500); // into the first chord
      T.app.noteOn(40, 90, performance.now()); T.app.noteOff(40); // the player's own: not graded
      while (window.__toolshed.session) {
        out.lit = Math.max(out.lit, document.querySelectorAll('#kbd .lh').length);
        if (S.waiting()) out.waited = true;
        const h = $('targets').querySelector('.tg-fig')?.dataset.best; if (h && !out.hints.includes(h)) out.hints.push(h);
        await sleep(20);
      }
      await sleep(100);
      out.log = [...document.querySelectorAll('#log div')].reverse().map((d) => d.className + ': ' + d.innerText.replace(/\\s+/g, ' '));
      out.summary = $('summary').open;
      out.unlit = document.querySelectorAll('#kbd .lh').length;
      $('autoPlay').click(); $('stopGo').click(); set('autoRhythm', 'charleston');
      out.sumOff = $('flagAuto').classList.contains('on');
      return out;
    })()`);
    if (VERBOSE) console.log(ap);
    check(ap.hiddenInLines && ap.card === '' && ap.sum === true && ap.sumOff === false && ap.rhythmHelp.includes('and" of 4'),
      `auto-play card: no rhythm in Lines, summed up in Comping: ${JSON.stringify({ ...ap, log: undefined })}`);
    check(ap.locked && ap.rhythmLive && !ap.waited, `auto-play locked while playing (rhythm stays live), stop & go off: ${JSON.stringify({ ...ap, log: undefined })}`);
    check(ap.lit === 4 && ap.unlit === 0, `auto-play lights the voicing's keys and lets them go: lit ${ap.lit}, left ${ap.unlit}`);
    check(ap.log.length === 4 && ap.log.every((l) => l.startsWith('good')), `auto-play voicings all grade good: ${ap.log.join(' / ')}`);
    check(!ap.summary, 'no summary after auto-play');
    if (SHOTS) { // the card, open
      await evaluate(`(() => { document.getElementById('tabComping').click(); document.getElementById('secAuto').open = true; })()`);
      await shot('autoplay-card');
      await evaluate(`(() => { document.getElementById('secAuto').open = false; })()`);
    }
  });

  // Auto-play up an octave: the same line, sounded and lit 12 higher, still graded as written
  await section('octave', async () => {
    const o = await evaluate(`(async () => {
      const $ = (id) => document.getElementById(id), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      const set = (id, v) => { const el = $(id); el.value = v; el.dispatchEvent(new Event('input')); };
      set('tempo', 200);
      if (!$('autoPlay').checked) $('autoPlay').click();
      const play = async () => {
        const lit = [];
        $('startBtn').click();
        const S = window.__toolshed.session, on = S.cfg.onAutoNote;
        S.cfg.onAutoNote = (m, down, hand) => { if (down) lit.push(m); on(m, down, hand); };
        while (window.__toolshed.session) await sleep(15);
        await sleep(100);
        return { lit, correct: S.grading.grader.stats.correct, slots: S.grading.grader.stats.slots };
      };
      const plain = await play();
      $('autoOctave').click();
      const sum = $('flagAuto').classList.contains('on');
      const up = await play();
      $('autoOctave').click(); $('autoPlay').click();
      return { plain, up, sum };
    })()`);
    if (VERBOSE) console.log(o);
    check(o.sum === true, `octave: auto-play's light stays on: ${o.sum}`);
    check(o.up.lit.length > 0 && o.up.lit.length === o.plain.lit.length && o.up.lit.every((m, i) => m === o.plain.lit[i] + 12),
      `octave: lights the same notes 12 up: ${JSON.stringify({ plain: o.plain.lit, up: o.up.lit })}`);
    check(o.up.correct === o.up.slots && o.up.slots > 0 && o.up.correct === o.plain.correct, `octave: still graded as written: ${JSON.stringify(o)}`);
  });

  // Rhythms of the player's own: start one from Charleston, edit its grid (one or two bars), rename it; Auto-play
  // plays it as edited; delete falls back to the default
  await section('rhythms', async () => {
    const r = await evaluate(`(async () => {
      const $ = (id) => document.getElementById(id), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      const set = (id, v) => { const el = $(id); el.value = v; el.dispatchEvent(new Event('input')); };
      const steps = () => [...document.querySelectorAll('#rhythmGrid .rstep')].map((b) => b.className.match(/s(\\d)/)[1]).join('');
      $('tabComping').click(); set('exercise', 'lh-rootless-4'); set('autoRhythm', 'charleston');
      const out = { editHidden: $('rhythmEdit').hidden };
      $('rhythmNew').click();
      out.name = $('rhythmName').value; out.value = $('autoRhythm').value; out.group = $('autoRhythm').querySelector('optgroup')?.label;
      out.start = steps();
      document.querySelector('#rhythmGrid .rstep[data-step="6"]').click();
      out.toggled = steps();
      $('rhythmTwo').click(); out.two = steps().length;
      document.querySelector('#rhythmGrid .rstep[data-bar="1"][data-step="0"]').click();
      out.bar2 = steps().slice(8);
      const box = $('rhythmName'); box.value = 'Red Garland'; box.dispatchEvent(new Event('change'));
      out.option = $('autoRhythm').selectedOptions[0].textContent;
      $('autoPlay').click(); out.sum = $('flagAuto').classList.contains('on');
      set('tempo', 200);
      $('startBtn').click();
      await sleep(400);
      const rh = window.__toolshed.session.cfg.autoRhythm();
      out.live = rh.name + ' ' + rh.bars.length;
      $('startBtn').click();
      $('autoPlay').click();
      const conf = window.confirm; window.confirm = () => true;
      $('rhythmDelete').click(); window.confirm = conf;
      out.after = $('autoRhythm').value + ' ' + !!$('autoRhythm').querySelector('optgroup') + ' ' + $('rhythmEdit').hidden;
      return out;
    })()`);
    if (VERBOSE) console.log(r);
    check(r.editHidden && r.name === 'My Charleston' && r.value.startsWith('custom:') && r.group === 'My rhythms' && r.start === '10020000',
      `new rhythm starts from the picked one: ${JSON.stringify(r)}`);
    check(r.toggled === '10020010' && r.two === 16 && r.bar2 === '20020010', `grid cycles steps; a second bar copies the first: ${JSON.stringify(r)}`);
    check(r.option === 'Red Garland' && r.sum === true && r.live === 'Red Garland 2', `renamed, summed up and played: ${JSON.stringify(r)}`);
    check(r.after === 'charleston false true', `delete falls back to the default: ${JSON.stringify(r)}`);
    if (SHOTS) { // the editor, open, with a two-bar rhythm
      await evaluate(`(() => {
        const $ = (id) => document.getElementById(id);
        $('tabComping').click(); $('secAuto').open = true; $('autoRhythm').value = 'bossa'; $('autoRhythm').dispatchEvent(new Event('input'));
        $('rhythmNew').click(); $('rhythmName').blur();
      })()`);
      await shot('rhythm-editor');
      await evaluate(`(() => { const c = window.confirm; window.confirm = () => true; document.getElementById('rhythmDelete').click(); window.confirm = c; document.getElementById('secAuto').open = false; })()`);
    }
  });

  // MIDI out (a stand-in port: headless Chrome has no devices): the player's notes and Auto-play's voicings are
  // sent to the keyboard, timestamped ahead as the band is heard; Stop lets go of every note
  // Hover help: a setting's picture explains it on mouse-over (its text follows the setting); no "?" buttons left
  await section('tips', async () => {
    const r = await evaluate(`(async () => {
      const $ = (id) => document.getElementById(id);
      const set = (id, v) => { const el = $(id); el.value = v; el.dispatchEvent(new Event('input')); };
      const hover = (el) => { el.dispatchEvent(new PointerEvent('pointerover', { bubbles: true })); const t = document.querySelector('.tip'); return t.hidden ? '' : t.innerText.replace(/\\s+/g, ' '); };
      $('tabComping').click();
      const out = { range: hover($('rangeBtn')) };
      set('suggest', 'smoothest'); out.smooth = hover(document.querySelector('#suggestRow .pn-ico')); set('suggest', 'plan');
      out.feel = hover(document.querySelector('#feelSeg button[data-v="brazilian"]'));
      out.section = hover(document.querySelector('#secTime .sec-ico'));
      document.dispatchEvent(new PointerEvent('pointerdown')); out.gone = document.querySelector('.tip').hidden;
      out.buttons = document.querySelectorAll('.sec-help').length;
      return out;
    })()`);
    check(r.range.startsWith('Range') && r.range.includes('too low') && r.smooth.includes('exactly the voicing') && r.feel.includes('500 Miles High')
      && r.section.startsWith('Time:') && r.gone && r.buttons === 0, `hover help: ${JSON.stringify(r)}`);
  });

  await section('midiout', async () => {
    const mo = await evaluate(`(async () => {
      const $ = (id) => document.getElementById(id), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      const set = (id, v) => { const el = $(id); el.value = v; el.dispatchEvent(new Event('input')); };
      const T = window.__toolshed, sent = [];
      const out = { none: $('midiOutput').options[0]?.textContent, inDialog: $('settingsDlg').contains($('midiOutput')) };
      T.app.midiOut.port = { send: (d, t) => sent.push({ d: [...d], t, at: performance.now() }) };
      T.app.noteOn(60, 100, performance.now()); T.app.noteOff(60);
      out.mine = sent.map((x) => x.d.join(','));
      $('midiOutMine').click(); sent.length = 0;
      T.app.noteOn(62, 100, performance.now()); T.app.noteOff(62);
      out.mineOff = sent.filter((x) => x.d[0] === 0x90).length;
      $('tabComping').click(); set('exercise', 'lh-rootless-4'); set('compRange', 'full'); set('tempo', 200);
      $('autoPlay').click(); set('midiOutVel', 40);
      $('startBtn').click();
      await sleep(3000);
      const ons = sent.filter((x) => x.d[0] === 0x90);
      out.ons = ons.length;
      out.ahead = ons.length > 0 && ons.every((x) => x.t > x.at);
      out.maxVel = Math.max(...ons.map((x) => x.d[2]));
      const before = sent.length;
      $('startBtn').click(); // stop
      const after = sent.slice(before);
      out.allOff = sent.some((x) => x.d.join(',') === '176,123,0');
      out.offsAfterStop = after.filter((x) => x.d[0] === 0x80).length;
      $('autoPlay').click(); $('midiOutMine').click(); set('midiOutVel', 70);
      T.app.midiOut.port = null;
      return out;
    })()`);
    if (VERBOSE) console.log(mo);
    check(mo.inDialog && mo.none === 'None (built-in synth)', `MIDI output picker in Settings: ${JSON.stringify(mo)}`);
    check(mo.mine.join(' ') === '144,60,100 128,60,0' && mo.mineOff === 0, `my notes go to MIDI out, and stop when unticked: ${JSON.stringify(mo)}`);
    check(mo.ons >= 4 && mo.ahead && mo.maxVel <= 40 && mo.maxVel >= 20, `auto-play voicings sent to MIDI out, scheduled ahead: ${JSON.stringify(mo)}`);
    check(mo.allOff && mo.offsAfterStop > 0, `stop lets go of every MIDI note: ${JSON.stringify(mo)}`);
  });

  // The iPad's MIDI path in Chrome: Web MIDI through the bridge shim over a fake native side. Its keyboard shows in
  // the MIDI pill and Settings, notes played on it reach the app, and the app's MIDI out reaches its sound module.
  await section('bridge', async () => {
    const r = await evaluate(`(async () => {
      const $ = (id) => document.getElementById(id), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      const T = window.__toolshed;
      const { fake, restore } = await T.fakeMidiBridge();
      await sleep(50);
      const out = { pill: $('midiStatus').innerText, inputs: [...$('midiInput').options].map((o) => o.textContent), outputs: [...$('midiOutput').options].map((o) => o.textContent) };
      // a note played on the bridge keyboard reaches the app: it goes on to a spy MIDI out, as the player's notes do
      const heard = [];
      T.app.midiOut.port = { send: (d) => heard.push([...d].join(',')) };
      fake.play('fake-in', [0x90, 60, 100, 60, 0]);
      await sleep(50);
      out.heard = heard;
      // MIDI out picked in Settings: the player's notes go through the shim to the fake module, scheduled ones on its clock
      T.app.midiOut.port = null;
      const sel = $('midiOutput'); sel.value = 'fake-out'; sel.dispatchEvent(new Event('change'));
      out.port = T.app.midiOut.port?.name;
      T.app.noteOn(64, 90, performance.now()); T.app.noteOff(64);
      const at = performance.now() + 200; T.app.midiOut.noteOn(67, 80, at);
      await sleep(20);
      out.sent = fake.sent.map((s) => s.data.join(','));
      out.hostOk = Math.abs(fake.sent.at(-1).host - fake.skew - at) < 5;
      fake.unplug('fake-in');
      await sleep(50);
      out.afterUnplug = $('midiStatus').innerText;
      sel.value = ''; sel.dispatchEvent(new Event('change'));
      await restore();
      T.app.midiOut.port = null;
      return out;
    })()`);
    if (VERBOSE) console.log(r);
    check(r.pill.includes('Bridge keyboard') && r.inputs.includes('Bridge keyboard') && r.outputs.includes('Bridge sound module'), `bridge ports listed: ${JSON.stringify(r)}`);
    check(r.heard.join(' ') === '144,60,100 128,60,0', `a note on the bridge keyboard reaches the app: ${JSON.stringify(r.heard)}`);
    check(r.port === 'Bridge sound module' && r.sent.includes('144,64,90') && r.sent.includes('128,64,0') && r.hostOk, `MIDI out through the bridge, on its clock: ${JSON.stringify(r)}`);
    check(r.afterUnplug.includes('No MIDI'), `unplugging shows no MIDI: ${r.afterUnplug}`);
  });

  // Pause: Space pauses (the clock holds on the next beat), Space again counts in a bar and goes on; grading carries on
  // The page follows the session: idle (no empty stats), playing (sidebar folded to icons, bigger chord), done
  // (the run's stats and log, until the settings change). The chart is a lead sheet: repeated chords greyed, % bars.
  await section('layout', async () => {
    const r = await evaluate(`(async () => {
      const $ = (id) => document.getElementById(id), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      const T = window.__toolshed, out = {};
      const shown = (sel) => getComputedStyle(document.querySelector(sel)).display !== 'none';
      const aside = () => Math.round(document.querySelector('aside').getBoundingClientRect().width);
      out.again = [...document.querySelectorAll('#chart .chords span.again')].map((x) => x.firstChild.textContent);
      out.idle = [document.body.dataset.phase, shown('main .bottom'), aside(), getComputedStyle($('chart')).overflowY];
      $('startBtn').click();
      await sleep(400);
      out.playing = [document.body.dataset.phase, shown('main .bottom'), aside(), getComputedStyle($('chart')).overflowY,
        parseFloat(getComputedStyle($('nowChord')).fontSize)];
      out.icons = shown('#secDrill .sec-ico') && !shown('#secDrill .sec-name') && !shown('#secDrill .sec-body');
      const S = T.session;
      while (T.heardNow() < S.tempoMap.beatToTime(0)) await sleep(2);
      T.app.noteOn(65, 100, performance.now()); setTimeout(() => T.app.noteOff(65), 150);
      await sleep(300);
      $('startBtn').click();
      await sleep(400);
      if ($('summary').open) $('summary').close();
      out.done = [document.body.dataset.phase, shown('main .bottom'), aside(), $('log').children.length > 0];
      $('tabComping').click();
      out.after = [document.body.dataset.phase, shown('main .bottom')];
      $('tabLines').click();
      $('chartText').value = '| C7 | % | % | F7 |'; $('chartText').dispatchEvent(new Event('input'));
      out.pct = document.querySelectorAll('#chart .bar.joined .pct').length + '/' + document.querySelectorAll('#chart .bar.joined .rep-line').length;
      return out;
    })()`);
    await shot('layout-idle');
    check(r.again.length > 0 && r.again.every((x) => x === 'Cmaj7'), `a chord written again is greyed: ${JSON.stringify(r)}`);
    check(r.idle[0] === 'idle' && !r.idle[1] && r.idle[2] > 300, `idle: setup, no stats or log, chart capped and scrolls: ${JSON.stringify(r)}`);
    check(r.playing[0] === 'playing' && !r.playing[1] && r.playing[2] < 70 && r.playing[3] === 'auto' && r.playing[4] > 70 && r.icons,
      `playing: sidebar folded to icons, bigger chord, chart in its own frame: ${JSON.stringify(r)}`);
    check(r.done[0] === 'done' && r.done[1] && r.done[2] > 300 && r.done[3], `done: the run's stats and log stay up: ${JSON.stringify(r)}`);
    check(r.after[0] === 'idle' && !r.after[1], `changing the settings goes back to idle: ${JSON.stringify(r)}`);
    check(r.pct === '2/2', `a joined tile draws a bar line and a % for each repeated bar: ${JSON.stringify(r)}`);
  });

  await section('pause', async () => {
    const p = await evaluate(`(async () => {
      const $ = (id) => document.getElementById(id), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      const set = (id, v) => { const el = $(id); el.value = v; el.dispatchEvent(new Event('input')); };
      const space = () => window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space', key: ' ', bubbles: true }));
      set('exercise', 'guide-half');
      const T = window.__toolshed;
      space(); // starts
      const S = T.session, out = {};
      const playAt = async (beat, n) => {
        while (T.heardNow() < S.tempoMap.beatToTime(beat)) await sleep(2);
        T.app.noteOn(n, 100, performance.now()); setTimeout(() => T.app.noteOff(n), 200);
      };
      await playAt(0, 65);
      while (S.heardBeat() < 1.2) await sleep(5);
      out.before = $('fbMain').textContent + '|' + $('fbSub').textContent;
      space(); // pauses
      out.paused = S.paused; out.btn = $('pauseBtn').textContent; out.after = $('fbMain').textContent + '|' + $('fbSub').textContent;
      out.strip = !$('fbPaused').hidden && $('fbPaused').textContent.includes('Paused');
      await sleep(900);
      out.held = S.heardBeat(); out.sign = $('countin').textContent;
      space(); // resumes with a count-in
      const resumedAt = T.heardNow();
      await sleep(150);
      out.recount = S.recountBeat(); out.count = $('countin').textContent; out.btn2 = $('pauseBtn').textContent; out.stripGone = $('fbPaused').hidden;
      out.lead = S.tempoMap.beatToTime(2) - resumedAt; // a bar at 120 bpm, plus the lead
      await playAt(2, 72); await playAt(4, 71); await playAt(6, 65);
      await sleep(200);
      set('spaceKey', 'stop');
      space(); // stops
      out.stopped = !T.session; out.dialogOpen = $('summary').open; out.pauseOff = $('pauseBtn').disabled && !$('pauseBtn').hidden && $('pauseBtn').textContent === 'Pause';
      out.log = [...document.querySelectorAll('#log div')].reverse().map((d) => d.className.split(' ')[0]);
      $('summary').close();
      return out;
    })()`);
    check(p.strip && p.before === p.after && p.before !== '|', `pausing keeps the feedback up, with a Paused strip: ${JSON.stringify(p)}`);
    check(p.paused && p.btn === 'Resume' && p.held === 2 && p.sign === '⏸', `space pauses on the next beat and holds: ${JSON.stringify(p)}`);
    check(p.recount === 0 && p.count === '1' && p.btn2 === 'Pause' && p.stripGone && Math.abs(p.lead - 2.12) < 0.05, `resume counts in a bar: ${JSON.stringify(p)}`);
    check(p.stopped && p.dialogOpen && p.pauseOff && p.log.slice(0, 4).join() === 'good,good,good,good', `grading carries on after the pause; Space stops when set to: ${JSON.stringify(p)}`);
  });

  // Comping: hovering a chord on the chart shows the suggested voicing, and after playing it, what you played
  await section('hover', async () => {
    const h = await evaluate(`(async () => {
      const $ = (id) => document.getElementById(id), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      const set = (id, v) => { const el = $(id); el.value = v; el.dispatchEvent(new Event('input')); };
      $('tabComping').click();
      set('exercise', 'lh-rootless-4'); set('compRange', 'full');
      const labels = () => [...document.querySelectorAll('#chart .chords span')];
      const hover = (sym) => {
        const sp = labels().find((s) => s.firstChild.textContent === sym), r = sp.getBoundingClientRect();
        sp.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: r.left + r.width / 2, clientY: r.top + 2 }));
        const tip = $('chartTip');
        return { shown: !tip.hidden, text: tip.innerText, kbds: tip.querySelectorAll('svg.minikbd').length, you: !!tip.querySelector('svg.you'), dots: tip.querySelectorAll('.from').length };
      };
      const out = { before: hover('G7') };
      $('chart').dispatchEvent(new PointerEvent('pointerleave'));
      out.leaveHidden = $('chartTip').hidden;
      $('startBtn').click();
      const T = window.__toolshed, S = T.session;
      const at = async (beat) => { const t = S.tempoMap.beatToTime(beat); while (T.heardNow() < t) await sleep(2); };
      await at(0.1); [53, 57, 60, 64].forEach((n, i) => T.app.noteOn(n, 90, performance.now() + i * 8));
      await at(1); out.live = hover('Dm7');
      await at(2); $('startBtn').click(); // stop
      if ($('summary').open) $('summary').close();
      out.dm = hover('Dm7'); out.g7 = hover('G7');
      return out;
    })()`);
    await shot('chart-hover');
    await evaluate(`document.getElementById('chart').dispatchEvent(new PointerEvent('pointerleave'))`);
    check(h.before.shown && h.before.text.includes('Suggested') && !h.before.text.includes('You played') && h.before.kbds === 1 && h.leaveHidden, `hover before playing shows the suggestion: ${JSON.stringify(h.before)}`);
    check(h.live.shown && h.live.text.includes('You played'), `hover while playing shows what you played: ${JSON.stringify(h.live)}`);
    check(h.dm.you && h.dm.text.includes('F3 A3 C4 E4'), `after Stop, hover still shows what you played: ${JSON.stringify(h.dm)}`);
    check(h.g7.shown && h.g7.text.includes('Suggested') && h.g7.dots === 4, `the next chord's suggestion leads from your voicing: ${JSON.stringify(h.g7)}`);
  });

  // Clicking a chord on the chart starts there, after a bar's count-in; nothing before it is graded
  // The chord stepper: ‹ › and ← → walk the chart with the band stopped, lighting each chord's targets
  await section('stepper', async () => {
    const r = await evaluate(`(async () => {
      const $ = (id) => document.getElementById(id), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      const set = (id, v) => { const el = $(id); el.value = v; el.dispatchEvent(new Event('input')); };
      set('exercise', 'guide-half');
      if (!$('hints').checked) $('hints').click();
      const key = (k) => window.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true }));
      const view = () => ({ chord: $('nowChord').textContent, pos: $('stepPos').textContent,
        cur: document.querySelector('#chart .bar.cur')?.id ?? null, sug: document.querySelectorAll('#kbd .k.sug').length,
        targets: $('targets').textContent, fig: !!$('targets').querySelector('.tg-fig svg') });
      const out = {};
      $('stepNext').click(); out.first = view();
      key('ArrowRight'); out.second = view();
      key('ArrowLeft'); key('ArrowLeft'); out.last = view();
      // Comping: the stop shows the suggested voicing
      $('tabComping').click(); set('exercise', 'lh-rootless-4');
      out.comp = view();
      // Start hides the stepper and ends stepping; Stop brings it back
      $('startBtn').click(); await sleep(50);
      out.hiddenWhilePlaying = $('stepper').hidden; out.stepAfterStart = $('stepPos').textContent;
      key('ArrowRight'); out.arrowWhilePlaying = $('stepPos').textContent;
      $('startBtn').click(); if ($('summary').open) $('summary').close();
      out.shownAfterStop = !$('stepper').hidden;
      $('stepNext').click(); key('Escape'); out.escaped = view();
      return out;
    })()`);
    check(r.first.chord === 'Dm7' && r.first.pos === '1 / 3' && r.first.cur === 'bar-0' && r.first.sug === 1 && /line: F/.test(r.first.targets),
      `stepper: › shows the first chord, its bar and the line's target: ${JSON.stringify(r.first)}`);
    check(r.second.chord === 'G7' && r.second.pos === '2 / 3' && r.second.cur === 'bar-1', `stepper: → steps on: ${JSON.stringify(r.second)}`);
    check(r.last.pos === '3 / 3' && /^Cmaj7$|^CΔ7$|^Cmaj7/.test(r.last.chord), `stepper: ← wraps round to the last chord: ${JSON.stringify(r.last)}`);
    check(r.comp.pos === '3 / 3' && r.comp.sug >= 3 && /best|smoothest/.test(r.comp.targets) && r.comp.fig, `stepper: Comping shows the suggested voicing: ${JSON.stringify(r.comp)}`);
    check(r.hiddenWhilePlaying && r.stepAfterStart === '' && r.arrowWhilePlaying === '' && r.shownAfterStop,
      `stepper: hidden while playing, back after Stop: ${JSON.stringify(r)}`);
    check(r.escaped.pos === '' && r.escaped.cur === null && r.escaped.sug === 0, `stepper: Escape leaves it: ${JSON.stringify(r.escaped)}`);
    await evaluate(`document.getElementById('stepNext').click()`);
    await shot('stepper');
  });

  // Chords on any beat, meters per bar, the chart builder, and looping a section
  await section('charts', async () => {
    const r = await evaluate(`(async () => {
      const $ = (id) => document.getElementById(id), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      const set = (id, v) => { const el = $(id); el.value = v; el.dispatchEvent(new Event('input')); };
      const T = window.__toolshed, out = {};
      // the builder opens on the chart, one cell a beat
      $('buildChords').click();
      const cells = () => [...document.querySelectorAll('#bldGrid .bld-cell')];
      out.open = $('builder').open; out.cells = cells().length; out.first = cells()[0].value;
      // bar 2 into 3/4; then four chords a beat each in bar 1: typed, and from the palette
      const meter = document.querySelector('#bldGrid .bld-meter[data-bar="1"]');
      meter.value = '3'; meter.dispatchEvent(new Event('change', { bubbles: true }));
      out.bar2 = document.querySelectorAll('#bldGrid .bld-bar[data-bar="1"] .bld-cell').length;
      const type = (i, v) => { const c = cells()[i]; c.focus(); c.value = v; c.dispatchEvent(new Event('input', { bubbles: true })); };
      type(1, 'A7'); type(2, 'Xq'); out.bad = cells()[2].classList.contains('bad') && $('bldOk').disabled;
      cells()[2].focus();
      $('bldRoots').querySelector('[data-root="D"]').click(); $('bldQuals').querySelector('[data-q="m7"]').click();
      out.palette = cells()[2].value; out.movedOn = document.activeElement === cells()[3];
      $('bldRoots').querySelector('[data-root="G"]').click(); $('bldQuals').querySelector('[data-q="7"]').click();
      out.preview = $('bldText').textContent;
      $('bldOk').click();
      out.closed = !$('builder').open; out.text = $('chartText').value; out.preset = $('preset').value;
      out.dense = !!document.querySelector('#chart .bar.dense'); out.ts = [...document.querySelectorAll('#chart em.ts')].map((e) => e.dataset.ts);
      // the session plays it as built: four one-beat chords, then a bar of 3
      $('startBtn').click(); await sleep(30);
      const ch = T.session.cfg.chart;
      out.segs = ch.bars[0].segments.map((x) => x.sym + ':' + x.beats).join(' '); out.beats2 = ch.bars[1].beats;
      $('startBtn').click(); if ($('summary').open) $('summary').close();
      // a loop: bars 3–6 of 8, from the picker
      set('chartText', '| C | D | E | F | G | A | B | C |');
      const from = $('loopFrom'); from.value = '2'; from.dispatchEvent(new Event('change'));
      out.loopBars = document.querySelectorAll('#chart .bar').length; out.tag = $('loopTagText').textContent;
      out.choruses = $('choruses').value;
      $('startBtn').click(); await sleep(30);
      out.played = T.session.cfg.chart.bars.map((b) => b.segments[0].sym).join(); out.locked = from.disabled;
      $('startBtn').click(); if ($('summary').open) $('summary').close();
      $('loopOff').click();
      out.whole = document.querySelectorAll('#chart .bar').length; out.tagHidden = $('loopTag').hidden;
      // shift-click bar 2, then bar 4: loops them
      const shift = (id) => $(id).dispatchEvent(new MouseEvent('click', { bubbles: true, shiftKey: true }));
      shift('bar-1'); out.anchor = $('bar-1').classList.contains('loop-anchor') && !$('loopHint').hidden;
      shift('bar-3');
      out.shifted = [...document.querySelectorAll('#chart .chords span')].map((x) => x.firstChild.textContent).join();
      $('loopOff').click();
      return out;
    })()`);
    check(r.open && r.cells === 16 && r.first === 'Dm7' && r.bar2 === 3, `builder opens on the chart, a cell a beat, a meter per bar: ${JSON.stringify(r)}`);
    check(r.bad && r.palette === 'Dm7' && r.movedOn && /A7 Dm7 G7/.test(r.preview), `builder: typing, mistakes flagged, the palette fills and moves on: ${r.preview}`);
    check(r.closed && r.preset === 'custom' && r.text.startsWith('| Dm7 A7 Dm7 G7 | 3/4 ') && r.dense && r.ts.join() === '3/4,4/4',
      `builder writes the chart text; the chart shows meters and dense bars: ${JSON.stringify({ text: r.text, ts: r.ts, dense: r.dense })}`);
    check(r.segs === 'Dm7:1 A7:1 Dm7:1 G7:1' && r.beats2 === 3, `the session plays a chord a beat and the 3/4 bar: ${r.segs} / ${r.beats2}`);
    check(r.loopBars === 4 && /bars 3–6 of 8/.test(r.tag) && r.choruses === 'inf' && r.played === 'E,F,G,A' && r.locked,
      `loop: picked bars play round, and the chart shows them: ${JSON.stringify(r)}`);
    check(r.whole === 8 && r.tagHidden && r.anchor && r.shifted === 'D,E,F', `loop: whole chart again; shift-click two bars: ${JSON.stringify(r)}`);
    await shot('charts');
    if (SHOTS) { // the builder, open on a chart with a meter change and a chord a beat
      await evaluate(`(() => { const $ = (id) => document.getElementById(id);
        $('chartText').value = '| Dm7 A7 Dm7 G7 | 3/4 Cmaj7 | Bbmaj7 / Eb7 | 4/4 Am7b5 D7alt | Gm7 | / / C7 F7 |';
        $('chartText').dispatchEvent(new Event('input')); $('buildChords').click(); })()`);
      await sleep(200);
      await shot('builder');
      await evaluate(`(() => { const $ = (id) => document.getElementById(id); $('builder').close();
        const f = $('loopFrom'); f.value = '1'; f.dispatchEvent(new Event('change')); })()`);
      await sleep(200);
      await shot('loop');
      await evaluate(`document.getElementById('loopOff').click()`);
    }
  });

  // Chords on an "and": "," in the text, a split beat in the builder, the band changing on the 2&
  await section('halfbeat', async () => {
    const r = await evaluate(`(async () => {
      const $ = (id) => document.getElementById(id), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      const T = window.__toolshed, out = {};
      $('chartText').value = '3/4 | Cmaj7 , G7 | Dm7 |'; $('chartText').dispatchEvent(new Event('input'));
      out.labels = [...document.querySelectorAll('#chart .chords span')].map((x) => x.firstChild.textContent + ':' + x.style.flexGrow).join(' ');
      // the builder shows beat 2 split, G7 on its "and"
      $('buildChords').click();
      const cell = (bar, beat, half) => document.querySelector('#bldGrid .bld-cell[data-bar="' + bar + '"][data-beat="' + beat + '"]' + (half ? '[data-half]' : ':not([data-half])'));
      out.note = $('bldNote').hidden; out.and = cell(0, 1, true)?.value; out.splits = document.querySelectorAll('#bldGrid .bld-split').length;
      // split bar 2's beat 3 with the "," key and type A7 on its "and"
      cell(1, 2).focus();
      cell(1, 2).dispatchEvent(new KeyboardEvent('keydown', { key: ',', bubbles: true, cancelable: true }));
      const a = cell(1, 2, true); out.focused = document.activeElement === a;
      a.value = 'A7'; a.dispatchEvent(new Event('input', { bubbles: true }));
      out.preview = $('bldText').textContent;
      // two chords in one beat can't be written
      const b = cell(1, 2); b.value = 'E7'; b.dispatchEvent(new Event('input', { bubbles: true }));
      out.clash = cell(1, 2, true).classList.contains('bad') && $('bldOk').disabled && /beat 3&/.test($('bldErr').textContent);
      b.value = ''; b.dispatchEvent(new Event('input', { bubbles: true }));
      // the palette's split button shows the beat is split; clicking joins it again, and it says so
      const sb = $('bldQuals').querySelector('[data-split]');
      cell(1, 2, true).focus(); out.pressed = sb.getAttribute('aria-pressed') + '/' + sb.textContent;
      sb.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      out.joined = !cell(1, 2, true) && $('bldText').textContent; out.unpressed = sb.getAttribute('aria-pressed') + '/' + sb.textContent;
      // "," splits, and "," on the "and" joins again
      cell(1, 2).dispatchEvent(new KeyboardEvent('keydown', { key: ',', bubbles: true, cancelable: true }));
      cell(1, 2, true).dispatchEvent(new KeyboardEvent('keydown', { key: ',', bubbles: true, cancelable: true }));
      out.keyJoined = !cell(1, 2, true);
      cell(1, 2).dispatchEvent(new KeyboardEvent('keydown', { key: ',', bubbles: true, cancelable: true }));
      const a2 = cell(1, 2, true); a2.value = 'A7'; a2.dispatchEvent(new Event('input', { bubbles: true }));
      $('bldOk').click();
      out.text = $('chartText').value;
      // the session: G7 from 1.5, A7 from 5.5, and the band plays them there
      $('startBtn').click(); await sleep(30);
      const ch = T.session.cfg.chart;
      out.segs = ch.segments.map((x) => x.sym + '@' + x.startBeat).join(' ');
      out.at = [1.4, 1.5, 5.4, 5.5].map((g) => ch.segAt(g).sym).join();
      $('startBtn').click(); if ($('summary').open) $('summary').close();
      return out;
    })()`);
    check(r.labels === 'Cmaj7:1.5 G7:1.5 Dm7:3', `the chart draws chords on the "and" to scale: ${r.labels}`);
    check(r.note && r.and === 'G7' && r.splits === 1, `builder opens a half-beat chart with the beat split: ${JSON.stringify(r)}`);
    check(r.focused && /\| 3\/4 Cmaj7 , G7 \| Dm7 \/ , A7 \|/.test(r.preview), `"," splits a beat; its "and" writes a "," hold: ${r.preview}`);
    check(r.pressed === 'true/½ join beat' && r.unpressed === 'false/½ split beat' && r.keyJoined,
      `the split button shows a split beat and joins it; "," on the "and" joins too: ${JSON.stringify({ pressed: r.pressed, unpressed: r.unpressed, keyJoined: r.keyJoined })}`);
    check(r.clash && /Dm7 \|$/.test(r.joined || ''), `two chords in a beat flagged; split button joins it again: ${JSON.stringify({ clash: r.clash, joined: r.joined })}`);
    check(r.text.includes('Dm7 / , A7') && r.segs === 'Cmaj7@0 G7@1.5 Dm7@3 A7@5.5' && r.at === 'Cmaj7,G7,Dm7,A7',
      `the session plays chords on the "and": ${JSON.stringify({ text: r.text, segs: r.segs, at: r.at })}`);
    if (SHOTS) {
      await evaluate(`document.getElementById('buildChords').click(); document.querySelector('#bldGrid .bld-cell[data-half]').focus()`);
      await sleep(200);
      await shot('halfbeat-builder');
      await evaluate(`document.getElementById('builder').close()`);
    }
  });

  // Repeats and endings: played through, drawn once with their signs, edited in the builder
  await section('form', async () => {
    const r = await evaluate(`(async () => {
      const $ = (id) => document.getElementById(id), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      const T = window.__toolshed, out = {};
      $('chartText').value = '|: Cmaj7 | Am7 | [1 Dm7 | G7 :| [2 Dm7 G7 | Cmaj7 ] | Fmaj7 |'; $('chartText').dispatchEvent(new Event('input'));
      const tiles = [...document.querySelectorAll('#chart .bar')];
      out.err = $('chartErr').textContent; out.tiles = tiles.length;
      out.signs = tiles.map((t) => (t.classList.contains('rep-start') ? '|:' : '') + (t.querySelector('.ending-label')?.textContent ?? '') + (t.querySelector('.rep-times')?.textContent ?? '')).join(',');
      // the session plays it through: 9 bars
      $('startBtn').click(); await sleep(30);
      const ch = T.session.cfg.chart;
      out.played = ch.bars.map((b) => b.segments.map((x) => x.sym).join(' ')).join(' | ');
      $('startBtn').click(); if ($('summary').open) $('summary').close();
      // the second time through lights bar 1 and counts 2/2; its marks land on bar 1
      const cv = T.app.chartView, tiles2 = [...document.querySelectorAll('#chart .bar')];
      cv.highlight(16);
      out.cur = document.querySelector('#chart .bar.cur') === tiles2[0]; out.pass = tiles2[3].querySelector('.rep-times').textContent;
      cv.mark(16, 'good'); out.mark = document.getElementById('mk-0').classList.contains('good');
      cv.clearHighlight(); cv.clearMarks(); out.reset = tiles2[3].querySelector('.rep-times').textContent;
      // the builder: the signs as toggles; taking the :| away leaves the endings stranded
      $('buildChords').click();
      const form = (i) => document.querySelector('#bldGrid .bld-bar[data-bar="' + i + '"] .bld-form');
      out.bStart = form(0).querySelector('[data-act="start"]').getAttribute('aria-pressed');
      out.bEnd = form(3).querySelector('[data-act="end"]').getAttribute('aria-pressed') + '/' + form(3).querySelector('.bld-times')?.value;
      out.bEnding = [2, 3, 4, 5, 6].map((i) => form(i).querySelector('.bld-ending').value).join();
      form(3).querySelector('[data-act="end"]').click();
      out.stranded = $('bldOk').disabled && /Repeats:/.test($('bldErr').textContent);
      form(3).querySelector('[data-act="end"]').click();
      const t = form(3).querySelector('.bld-times'); t.value = '3'; t.dispatchEvent(new Event('change', { bubbles: true }));
      out.ok = !$('bldOk').disabled; out.preview = $('bldText').textContent;
      $('bldOk').click();
      out.text = $('chartText').value;
      out.played3 = T.app.chart.bars.length;
      return out;
    })()`);
    check(!r.err && r.tiles === 7 && r.signs === '|:,,1.,×2,2.,,', `the chart draws each bar once, with its signs and endings: ${JSON.stringify(r)}`);
    check(r.played === 'Cmaj7 | Am7 | Dm7 | G7 | Cmaj7 | Am7 | Dm7 G7 | Cmaj7 | Fmaj7', `played through the repeat and the endings: ${r.played}`);
    check(r.cur && r.pass === '2/2' && r.mark && r.reset === '×2', `the second time lights bar 1, counts 2/2, marks land there: ${JSON.stringify(r)}`);
    check(r.bStart === 'true' && r.bEnd === 'true/2' && r.bEnding === '1,1,2,2,', `builder shows the repeat and its endings: ${JSON.stringify(r)}`);
    check(r.stranded && r.ok && /G7 :\| x3/.test(r.preview) && r.text.includes(':| x3') && r.played3 === 13,
      `builder: a stranded ending is refused; x3 is written and played: ${JSON.stringify({ stranded: r.stranded, ok: r.ok, text: r.text, played3: r.played3 })}`);
    if (SHOTS) {
      await shot('form-chart');
      await evaluate(`document.getElementById('buildChords').click()`);
      await sleep(200);
      await shot('form-builder');
      await evaluate(`document.getElementById('builder').close()`);
    }
  });

  // A finger on the chart: a quick tap starts there; a long press shows the card (a wobble keeps it), and it stays up
  // after lifting, starting nothing, through a scroll, till a tap outside it (which starts nothing either); moving off before it's long
  // (a scroll) shows nothing
  await section('touch', async () => {
    const r = await evaluate(`(async () => {
      const $ = (id) => document.getElementById(id), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      const set = (id, v) => { const el = $(id); el.value = v; el.dispatchEvent(new Event('input')); };
      $('tabComping').click();
      set('exercise', 'lh-rootless-4'); set('compRange', 'full');
      const T = window.__toolshed, tip = $('chartTip');
      const sp = [...document.querySelectorAll('#chart .chords span')].filter((s) => Number(s.dataset.beat) > 0)[0];
      const beat = Number(sp.dataset.beat), b = sp.getBoundingClientRect();
      const x = b.left + b.width / 2, y = b.top + b.height / 2;
      const ev = (type, dx = 0, dy = 0) => sp.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 7, pointerType: 'touch', isPrimary: true, clientX: x + dx, clientY: y + dy }));
      const click = () => sp.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: x, clientY: y }));
      const stop = () => { if (T.session) $('startBtn').click(); if ($('summary').open) $('summary').close(); };
      const out = {};
      ev('pointerdown'); await sleep(500); out.longShown = !tip.hidden;
      ev('pointermove', 5, 3); await sleep(30); out.wobbleKept = !tip.hidden;
      ev('pointerup', 5, 3); out.liftKept = !tip.hidden; click(); out.longStarted = !!T.session;
      await sleep(30); out.stillUp = !tip.hidden;
      // a finger scrolling the page (moves, then the browser takes it) leaves the card up
      const far = (type, dy) => document.body.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 8, pointerType: 'touch', isPrimary: true, clientX: 5, clientY: 5 + dy }));
      far('pointerdown', 0); far('pointermove', 40); far('pointercancel', 40); out.scrollKept = !tip.hidden;
      ev('pointerdown'); out.downKept = !tip.hidden; ev('pointerup'); out.tapOffHidden = tip.hidden; click(); out.tapOffStarted = !!T.session; stop();
      ev('pointerdown'); ev('pointermove', 0, 30); await sleep(500); out.scrollShown = !tip.hidden;
      ev('pointerup', 0, 30); click(); out.scrollStarted = !!T.session; stop();
      ev('pointerdown'); await sleep(60); out.tapShown = !tip.hidden; ev('pointerup'); click();
      out.tapStart = T.session?.startBeat; out.beat = beat; stop();
      return out;
    })()`);
    check(r.longShown && r.wobbleKept && r.liftKept && r.stillUp && !r.longStarted, `a long press shows the card, keeps it through a wobble and after lifting, starts nothing: ${JSON.stringify(r)}`);
    check(r.scrollKept, `scrolling the page leaves a pinned card up: ${JSON.stringify(r)}`);
    check(r.downKept && r.tapOffHidden && !r.tapOffStarted, `a tap off a pinned card (once it lifts) puts it away and starts nothing: ${JSON.stringify(r)}`);
    check(!r.scrollShown && !r.scrollStarted, `a finger moving off (a scroll) shows nothing, starts nothing: ${JSON.stringify(r)}`);
    check(!r.tapShown && r.tapStart === r.beat, `a quick tap starts there, no card: ${JSON.stringify(r)}`);
  });

  await section('startat', async () => {
    const r = await evaluate(`(async () => {
      const $ = (id) => document.getElementById(id), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      const set = (id, v) => { const el = $(id); el.value = v; el.dispatchEvent(new Event('input')); };
      set('exercise', 'guide-half');
      const T = window.__toolshed;
      const labels = () => [...document.querySelectorAll('#chart .chords span')];
      const click = (sp) => {
        const r = sp.getBoundingClientRect(), o = { bubbles: true, clientX: r.left + r.width / 2, clientY: r.top + 2 };
        sp.dispatchEvent(new PointerEvent('pointermove', o)); sp.dispatchEvent(new MouseEvent('click', o));
      };
      const sp = labels().filter((s) => Number(s.dataset.beat) > 0)[1];
      const beat = Number(sp.dataset.beat);
      click(sp);
      const S = T.session, out = { beat, start: S?.startBeat, countInBeats: S?.countInBeats };
      await sleep(100);
      out.heard = S.heardBeat(); out.count = $('countin').textContent;
      out.lead = S.tempoMap.beatToTime(beat) - T.heardNow(); // about a bar at 120 bpm
      while (S.heardBeat() < beat + 0.3) await sleep(5);
      out.highlight = !!document.querySelector('#chart .bar.cur, #chart .bar.now, #chart .bar.on');
      const misses = [...document.querySelectorAll('#chart .marks i.miss')].map((i) => Number(i.id.slice(3)));
      out.early = misses.filter((b) => b < beat);
      // clicking another chord while playing starts again from it
      const sp2 = labels().find((s) => Number(s.dataset.beat) === 0);
      click(sp2);
      out.restarted = T.session !== S && T.session?.startBeat === 0;
      $('startBtn').click();
      if ($('summary').open) $('summary').close();
      return out;
    })()`);
    check(r.start === r.beat && r.beat > 0 && r.countInBeats === 4, `clicking a chord starts there: ${JSON.stringify(r)}`);
    check(r.heard < r.beat && r.count !== '' && r.lead > 1.6 && r.lead < 2.4, `a bar's count-in before the chord: ${JSON.stringify(r)}`);
    check(r.early.length === 0, `nothing before the start is marked missed: ${JSON.stringify(r)}`);
    check(r.restarted, `clicking another chord starts again from it: ${JSON.stringify(r)}`);
  });

  // Drill level: Fundamentals / Beyond picked apart from the list; the list shows that level; descriptions are tips
  await section('levels', async () => {
    const r = await evaluate(`(async () => {
      const $ = (id) => document.getElementById(id), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      const set = (id, v) => { const el = $(id); el.value = v; el.dispatchEvent(new Event('input')); };
      const shown = (id) => [...$(id).options].filter((o) => !o.hidden).map((o) => o.value).join(',');
      const pressed = (seg) => $(seg).querySelector('[aria-pressed=true]')?.dataset.v;
      $('tabComping').click(); $('handLeft').click();
      set('exercise', 'lh-shells-3');
      const out = { fund: shown('exercise'), fundOn: pressed('compLevelSeg'), segShown: $('compLevelSeg').style.display !== 'none' };
      $('compLevelSeg').querySelector('[data-v=beyond]').click();
      out.beyond = shown('exercise'); out.beyondOn = pressed('compLevelSeg'); out.picked = $('exercise').value;
      set('exercise', 'lh-corea');
      $('compLevelSeg').querySelector('[data-v=fundamentals]').click();
      out.back = $('exercise').value; // the drill last used at that level
      $('compLevelSeg').querySelector('[data-v=beyond]').click();
      out.again = $('exercise').value;
      set('exercise', 'lh-guide-pairs'); // a drill of the other level, set directly: the level follows
      out.follows = pressed('compLevelSeg');
      out.tip = $('exDesc').textContent.length > 20 && $('exDesc').classList.contains('tip-src') && $('exInfo').dataset.tipFrom === 'exDesc';
      $('tabTogether').click();
      out.segHidden = $('compLevelSeg').style.display === 'none';
      $('lhLevelSeg').querySelector('[data-v=beyond]').click();
      out.lh = shown('togetherLh'); out.lhOn = pressed('lhLevelSeg');
      out.scaleTip = $('exDesc').textContent.includes('click it to pick another');
      $('lhLevelSeg').querySelector('[data-v=fundamentals]').click();
      return out;
    })()`);
    check(r.segShown && r.fundOn === 'fundamentals' && r.fund === 'lh-guide-pairs,lh-shells-2,lh-shells-3,lh-rootless-4', `Fundamentals shows only its drills: ${JSON.stringify(r)}`);
    check(r.beyondOn === 'beyond' && r.beyond === 'lh-rootless-alt,lh-quartal,lh-corea,lh-neo-soul' && r.picked === 'lh-rootless-alt', `Beyond shows its drills and picks the first: ${JSON.stringify(r)}`);
    check(r.back === 'lh-shells-3' && r.again === 'lh-corea', `switching level returns to the drill last used there: ${JSON.stringify(r)}`);
    check(r.follows === 'fundamentals' && r.tip, `the level follows the drill; the description is the (i)'s tip: ${JSON.stringify(r)}`);
    check(r.segHidden && r.lhOn === 'beyond' && r.lh === 'lh-rootless-alt,lh-quartal,lh-corea,lh-neo-soul' && r.scaleTip, `Together: the left hand has its own level: ${JSON.stringify(r)}`);
  });

  // Quick setup wizard: each page drives the sidebar controls; options follow the tab
  // Practice chords (Comping): 13 → alt splits the V, Approach adds a chord before each change; both reach the grader
  // The root rule (once Root OK): Dial · Keep · Free on its row in What's graded, per drill; Free lets every style give
  // a free colour up for the root, the chips and the session follow; Together's left hand has it too; not on Lines
  await section('rootok', async () => {
    const r = await evaluate(`(async () => {
      const $ = (id) => document.getElementById(id), app = window.__toolshed.app;
      const set = (id, v) => { const el = $(id); el.value = v; el.dispatchEvent(new Event('input')); };
      const chips = () => [...$('exRules').querySelectorAll('.rchip')].map((b) => b.textContent).join();
      const mode = (rule, m) => { $('gradedStrip').click(); document.querySelector('#gradedBody [data-mode="' + rule + ':' + m + '"]').click(); const on = document.querySelector('#gradedBody [data-mode^="' + rule + ':"][aria-pressed="true"]')?.dataset.mode; $('gradedClose').click(); return on; };
      const out = { lines: !$('gradedStrip').hidden, sidebarGone: !$('rootOk') };
      $('tabComping').click(); $('handLeft').click(); set('compRange', 'full'); set('handSpan', '14');
      set('exercise', 'lh-rootless-4');
      out.before = chips();
      out.pressed = mode('root', 'free');
      out.after = chips();
      out.strip = $('gradedStrip').querySelector('[data-rule="root"]')?.className;
      out.stored = JSON.stringify(app.settings.ruleModes);
      app.start();
      await new Promise((res) => setTimeout(res, 300));
      out.graded = window.__toolshed.session?.grading.grader?.drill?.id;
      app.stop(false);
      set('exercise', 'lh-shells-3');
      out.otherDrill = chips().includes('root low') && !app.settings.ruleModes['lh-shells-3'];
      set('exercise', 'lh-rootless-4');
      out.keep = mode('root', 'keep') + ' ' + JSON.stringify(app.settings.ruleModes);
      mode('root', 'dial');
      out.dial = JSON.stringify(app.settings.ruleModes);
      $('tabTogether').click();
      set('togetherLh', 'lh-rootless-4');
      $('gradedStrip').click();
      out.together = !!document.querySelector('#gradedBody [data-mode="root:free"]');
      $('gradedClose').click();
      return out;
    })()`);
    check(!r.lines && r.sidebarGone, 'root: no sidebar switch any more, and no rules strip on Lines: ' + JSON.stringify(r));
    check(r.pressed === 'root:free' && r.before.includes('no root') && !r.after.includes('no root') && /free/.test(r.strip), 'root: Free on its row lets the root in, the chips and strip say so: ' + r.before + ' → ' + r.after + ' / ' + r.strip);
    check(r.stored === '{"lh-rootless-4":{"root":"free"}}' && r.graded === 'lh-rootless-4~root:free', 'root: kept per drill, and the session grades with it: ' + r.stored + ' ' + r.graded);
    check(r.otherDrill, 'root: another drill keeps its own');
    check(r.keep === 'root:keep {"lh-rootless-4":{"root":"keep"}}' && r.dial === '{}', 'root: Keep, and back to the dial (not stored): ' + r.keep + ' / ' + r.dial);
    check(r.together, 'root: Together\'s left hand has the switch too');
  });

  // The player's own voicings: built from a template, saved under Mine, graded by its rules (and why not), edited to
  // two hands, kept across a reload's storage, deleted; Mine with nothing built opens the builder
  await section('voicings', async () => {
    const r = await evaluate(`(async () => {
      const $ = (id) => document.getElementById(id), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      const set = (id, v) => { const el = $(id); el.value = v; el.dispatchEvent(new Event('input')); };
      const pressed = (seg) => $(seg).querySelector('[aria-pressed=true]')?.dataset.v;
      const chips = () => [...$('exRules').querySelectorAll('.rchip')].map((b) => b.textContent).join();
      const T = window.__toolshed;
      const before = localStorage.getItem('toolshed-voicings');
      $('tabComping').click(); $('handLeft').click(); set('compRange', 'full'); set('handSpan', '14');
      const out = { newShown: !$('vbActions').hidden && !$('vbNew').hidden, editHidden: $('vbEdit').hidden };
      $('vbNew').click();
      out.open = $('voicer').open; out.title = $('vbTitle').textContent;
      const tpl = $('vbTemplate'); tpl.value = 'shell'; tpl.dispatchEvent(new Event('change'));
      out.root = $('vbForm').querySelector('[data-k=root][aria-pressed=true]')?.dataset.v;
      // hover help shows over the modal (in its top layer), with the words
      $('vbForm').querySelector('[data-k=root][data-v=top]').dispatchEvent(new PointerEvent('pointerover', { bubbles: true }));
      const card = $('voicer').querySelector(':scope > .tip');
      out.tip = !!card && !card.hidden && card.getBoundingClientRect().width > 0 ? card.textContent : 'none';
      document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
      // shells hold three Musts (root, 3rd, 7th): two notes is greyed out, and a click says why
      const two = $('vbForm').querySelector('[data-k=notes][data-v="2"]');
      out.twoBlocked = two.getAttribute('aria-disabled'); two.click();
      out.blockedSays = $('vbNote').textContent + ' ' + T.app.voicer.current().notes;
      // the 9th made a Must: the notes rise to hold it; Never again: back down to the tones left
      $('vbForm').querySelector('[data-k="tone:9"][data-v=must]').click();
      out.raised = T.app.voicer.current().notes + ' ' + $('vbNote').textContent;
      $('vbForm').querySelector('[data-k="tone:9"][data-v=never]').click();
      out.lowered = String(T.app.voicer.current().notes);
      // width: press on the 8ve, drag to the 9th; the arrow key nudges the top end back; Avoid toggles flip
      const keyAt = (label) => {
        const svg = $('vbForm').querySelector('#vbWidth svg'), r = svg.getBoundingClientRect(), vb = svg.viewBox.baseVal;
        const mk = [...svg.querySelectorAll('.mk')].find((t) => t.textContent === label);
        return { clientX: r.left + ((+mk.getAttribute('x') - vb.x) / vb.width) * r.width, clientY: r.top + 10, bubbles: true };
      };
      $('vbForm').querySelector('#vbWidth svg').dispatchEvent(new PointerEvent('pointerdown', keyAt('8ve')));
      out.widthDown = T.app.voicer.current().maxSpan;
      document.dispatchEvent(new PointerEvent('pointermove', keyAt('9th')));
      document.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));
      out.widthDrag = T.app.voicer.current().maxSpan + ' ' + $('vbForm').querySelector('.vb-width-words').textContent;
      $('vbForm').querySelector('#vbWidth svg').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
      out.widthKey = T.app.voicer.current().maxSpan + ' ' + (document.activeElement?.closest('#vbWidth') !== null);
      const m9 = () => $('vbForm').querySelector('[data-k=noMinor9]');
      const was = m9().getAttribute('aria-pressed'); m9().click();
      out.avoid = was + '>' + m9().getAttribute('aria-pressed') + ' ' + T.app.voicer.current().noMinor9;
      m9().click();
      T.app.voicer.showPreview();
      out.status = $('vbStatus').className + ' ' + $('vbStatus').textContent; out.pics = $('vbPics').querySelectorAll('.vb-pic').length;
      $('vbName').value = 'Smoke shells'; $('vbName').dispatchEvent(new Event('input'));
      $('vbSave').click();
      out.closed = !$('voicer').open;
      out.drill = $('exercise').value; out.option = $('exercise').selectedOptions[0]?.textContent; out.level = pressed('compLevelSeg');
      out.chips = chips(); out.editShown = !$('vbEdit').hidden; T.app.settings.ruleModes[T.app.settings.exercise] = { root: 'free' }; out.rootOkOff = T.app.vid(T.app.settings.exercise) === T.app.settings.exercise; delete T.app.settings.ruleModes[T.app.settings.exercise];
      out.stored = JSON.parse(localStorage.getItem('toolshed-voicings') || '[]').map((x) => x.name).join();
      // play it: D F C on Dm7 (right), B F G on G7 (right notes, the root not on the bottom)
      $('startBtn').click();
      const S = T.session;
      out.graded = S.grading.grader?.drill?.id;
      const at = async (beat) => { const t = S.tempoMap.beatToTime(beat); while (T.heardNow() < t) await sleep(2); };
      const down = (ns) => ns.forEach((n, i) => T.app.noteOn(n, 90, performance.now() + i * 8));
      const up = (ns) => ns.forEach((n) => T.app.noteOff(n));
      await at(0.1); down([50, 53, 60]);
      await at(3.8); up([50, 53, 60]); down([59, 65, 67]);
      await at(4.6); out.fb = $('fbMain').textContent;
      await at(5); up([59, 65, 67]);
      T.app.stop(false);
      out.log = [...document.querySelectorAll('#log div')].reverse().map((d) => d.className + ': ' + d.innerText);
      // edit: two hands now: it moves to the Two hands sub-tab
      $('vbEdit').click();
      out.editTitle = $('vbTitle').textContent; out.editName = $('vbName').value; out.delShown = !$('vbDelete').hidden;
      $('vbForm').querySelector('[data-k=hands][data-v="2"]').click();
      $('vbSave').click();
      out.wide = $('handWide').getAttribute('aria-selected') + ' ' + ($('exercise').value === out.drill) + ' ' + T.app.settings.compDrill;
      // delete: back to the default two-hand drill, nothing under Mine; Mine then opens the builder
      const conf = window.confirm; window.confirm = () => true;
      $('vbEdit').click(); $('vbDelete').click(); window.confirm = conf;
      out.afterDelete = $('exercise').value + ' ' + localStorage.getItem('toolshed-voicings');
      $('compLevelSeg').querySelector('[data-v=mine]').click();
      out.mineOpens = $('voicer').open + ' ' + $('vbTitle').textContent + ' ' + $('vbDelete').hidden + ' ' + pressed('compLevelSeg');
      $('vbCancel').click();
      if (before === null) localStorage.removeItem('toolshed-voicings'); else localStorage.setItem('toolshed-voicings', before);
      return out;
    })()`);
    if (VERBOSE) console.log(r);
    check(r.newShown && r.editHidden && r.open && r.title === 'New voicing' && r.root === 'bottom', `builder opens; a template sets the rules: ${JSON.stringify(r)}`);
    check(r.tip.startsWith('Root on top') && r.tip.includes('highest note'), `hover help shows inside the builder: ${r.tip}`);
    check(r.twoBlocked === 'true' && r.blockedSays.includes("Can't: 3 tones are Must") && r.blockedSays.endsWith(' 3'), `too few notes for the Musts is greyed out and explained: ${r.blockedSays}`);
    check(r.raised.startsWith('4 Also set: Notes: 4') && r.lowered === '3', `a new Must raises the notes, a Never lowers them: ${r.raised} / ${r.lowered}`);
    check(r.widthDown === 12 && r.widthDrag.startsWith('14 ') && r.widthDrag.includes('a 9th') && r.widthKey === '13 true', `width: drag the band's end, arrow keys nudge it: ${r.widthDown} / ${r.widthDrag} / ${r.widthKey}`);
    check(/^(true>false false|false>true true)$/.test(r.avoid), `an Avoid toggle flips: ${r.avoid}`);
    check(r.status.startsWith('vb-status good') && r.pics === 3, `live preview on the chart's changes: ${r.status} (${r.pics})`);
    check(r.closed && r.drill.startsWith('my:') && r.option === 'Smoke shells' && r.level === 'mine' && r.stored.includes('Smoke shells'), `saved under Mine and stored: ${JSON.stringify(r)}`);
    check(r.chips.includes('3 notes') && r.chips.includes('root low') && r.editShown && r.rootOkOff, `rule chips read off it; Root OK steps aside: ${r.chips}`);
    check(r.graded === r.drill, `the session grades it: ${r.graded}`);
    const tones = r.log.map((l) => l.split(':')[0]);
    check(tones[0] === 'good' && tones[1] === 'bad' && r.fb.includes('Right notes, but the bottom note must be the root'), `graded by its rules, and why not: ${r.log.join(' / ')} · ${r.fb}`);
    check(r.editTitle === 'Edit voicing' && r.editName === 'Smoke shells' && r.delShown, `edit opens on it: ${JSON.stringify(r)}`);
    check(r.wide === 'true true lh-guide-pairs', `two hands moves it to the Two hands sub-tab: ${r.wide}`);
    check(r.afterDelete === 'wide-drop2 []', `delete falls back to the default: ${r.afterDelete}`);
    check(r.mineOpens === 'true New voicing true fundamentals', `Mine with nothing built opens the builder: ${r.mineOpens}`);
    const rs = await evaluate(`(() => {
      const $ = (id) => document.getElementById(id), V = window.__toolshed.app.voicer;
      $('tabComping').click(); $('vbNew').click();
      const out = { fresh: $('vbReset').disabled };
      const t = $('vbTemplate'); t.value = 'quartal'; t.dispatchEvent(new Event('change'));
      $('vbName').value = 'Kept'; $('vbName').dispatchEvent(new Event('input'));
      out.changed = $('vbReset').disabled;
      $('vbReset').click();
      const s = V.current();
      out.after = [s.notes, s.root, s.maxSpan, s.steps.length, s.name, $('vbReset').disabled, $('vbNote').textContent].join(' ');
      $('vbCancel').click();
      return out;
    })()`);
    check(rs.fresh === true && rs.changed === false && rs.after === '4 none 12 11 Kept true Reset: every rule back to the default.', `Reset puts the rules back, keeps the name: ${JSON.stringify(rs)}`);
    const eh = await evaluate(`(() => {
      const $ = (id) => document.getElementById(id), V = window.__toolshed.app.voicer;
      $('tabComping').click(); $('vbNew').click();
      $('vbForm').querySelector('[data-k=hands][data-v="1"]').click();
      const out = { oneHand: !!$('vbForm').querySelector('[data-k=lh]') };
      $('vbForm').querySelector('[data-k=hands][data-v="2"]').click();
      $('vbForm').querySelector('[data-k=root][data-v=none]').click();
      $('vbForm').querySelector('[data-k=lhNotes][data-v="2"]').click();
      $('vbForm').querySelector('[data-k=lh][data-v="3"]').click();
      $('vbForm').querySelector('[data-k=lh][data-v="7"]').click();
      V.showPreview();
      const s = V.current();
      out.spec = s.lh.join() + ' ' + s.lhNotes;
      out.pressed = [...$('vbForm').querySelectorAll('[data-k=lh][aria-pressed=true]')].map((b) => b.dataset.v).join();
      out.status = $('vbStatus').className;
      out.hands = $('vbPics').querySelectorAll('rect.on.lh').length > 0 && $('vbPics').querySelector('.vb-legend')?.textContent;
      $('vbForm').querySelector('[data-k=rh][data-v="7"]').click();
      out.moved = V.current().lh.join() + '|' + V.current().rh.join();
      $('vbCancel').click();
      return out;
    })()`);
    check(!eh.oneHand && eh.spec === '3,7 2' && eh.pressed === '3,7' && eh.status.includes('good') && eh.moved === '3|7' && eh.hands === 'left handright hand',
      `Each hand: the left hand on the 3rd and 7th, a tone moved between hands: ${JSON.stringify(eh)}`);
    const bf = await evaluate(`(() => {
      const $ = (id) => document.getElementById(id), V = window.__toolshed.app.voicer;
      $('tabComping').click(); $('vbNew').click();
      $('vbForm').querySelector('[data-k=hands][data-v="1"]').click();
      $('vbForm').querySelector('[data-k=root][data-v=none]').click();
      $('vbForm').querySelector('[data-k=forms][data-v=A]').click();
      V.showPreview();
      const tags = () => [...$('vbPics').querySelectorAll('figcaption span.main, figcaption > span:not(.alt)')].map((x) => x.textContent).join(' / ');
      const out = { a: tags(), aAlt: $('vbPics').querySelectorAll('.has-alt').length };
      $('vbForm').querySelector('[data-k=forms][data-v=B]').click(); V.showPreview();
      out.b = tags();
      $('vbForm').querySelector('[data-k=forms][data-v=AB]').click(); V.showPreview();
      out.abAlt = $('vbPics').querySelectorAll('.has-alt').length;
      out.lh = $('vbPics').querySelectorAll('rect.on.lh').length > 0 && $('vbPics').querySelector('.vb-legend')?.textContent;
      const name = $('vbPics').querySelector('.vb-alt-name');
      const played = []; const host = V.host; const play = host.play; host.play = (n) => played.push(n.join(' '));
      name?.click(); $('vbPics').querySelector('.vb-kb.main')?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      host.play = play;
      out.played = played.length === 2 && played[0] !== played[1];
      out.forms = V.current().forms;
      $('vbCancel').click();
      return out;
    })()`);
    check(bf.aAlt === 0 && !/7·[^/]*3/.test(bf.a.split(' / ')[0]) && bf.abAlt > 0 && bf.lh === 'left hand' && bf.played && bf.forms === 'AB',
      `Forms: A only, B only, A & B; the chord name plays the other form; left hand marked: ${JSON.stringify(bf)}`);
    if (SHOTS) { // the builder, one hand and two
      for (const [tpl, name, hover] of [['shell', 'voicer-one-hand', '[data-k=notes][data-v="2"]'], ['spread', 'voicer-two-hands', '[data-k="tone:11"][data-v=must]']]) {
        await evaluate(`(() => {
          const $ = (id) => document.getElementById(id);
          $('tabComping').click(); $('vbNew').click();
          const t = $('vbTemplate'); t.value = '${tpl}'; t.dispatchEvent(new Event('change'));
          window.__toolshed.app.voicer.showPreview(); $('vbName').blur();
          ${name === 'voicer-two-hands' ? "$('voicer').scrollTop = 300;" : "$('vbForm').querySelector('[data-k=width][data-v=\"10-16\"]').click();"}
          $('vbForm').querySelector('${hover}').dispatchEvent(new PointerEvent('pointerover', { bubbles: true }));
        })()`);
        await shot(name);
        await evaluate(`document.getElementById('vbCancel').click()`);
      }
    }
  });

  await section('shapes', async () => {
    const r = await evaluate(`(async () => {
      const $ = (id) => document.getElementById(id);
      const set = (id, v) => { const el = $(id); el.value = v; el.dispatchEvent(new Event('input')); };
      const stacks = () => [...$('chart').querySelectorAll('.chords span[data-beat] .shape')].map((sh) => String(sh.querySelectorAll('rect.on').length));
      const out = { lines: stacks().length, btnLines: $('shapesBtn').hidden };
      $('tabComping').click(); $('handLeft').click(); set('compRange', 'full'); set('handSpan', '14');
      set('exercise', 'lh-guide-pairs');
      out.pairs = stacks();
      out.pairsGuide = [...$('chart').querySelectorAll('.shape')].map((sh) => sh.querySelectorAll('rect.on.g').length).join();
      set('exercise', 'lh-rootless-4');
      out.rootless = stacks();
      out.title = $('chart').querySelector('.shape')?.title;
      $('chart').scrollIntoView();
      return out;
    })()`);
    await shot('shapes');
    Object.assign(r, await evaluate(`(async () => {
      const $ = (id) => document.getElementById(id);
      const stacks = () => [...$('chart').querySelectorAll('.chords span[data-beat] .shape')].map((sh) => String(sh.querySelectorAll('rect.on').length));
      const out = {};
      $('shapesBtn').click();
      out.off = stacks().length;
      $('shapesBtn').click();
      out.on = stacks().length;
      $('tabTogether').click();
      out.together = stacks().length;
      return out;
    })()`));
    // a change you play shows your voicing, and the changes after it lead on from it, as the hints do
    Object.assign(r, await evaluate(`(async () => {
      const $ = (id) => document.getElementById(id), T = window.__toolshed, sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      const set = (id, v) => { const el = $(id); el.value = v; el.dispatchEvent(new Event('input')); };
      $('tabComping').click(); $('handLeft').click(); set('compRange', 'full'); set('exercise', 'lh-rootless-4');
      const before = T.app.shapeCache.voicings.map((v) => v.join(' '));
      const mine = before[0] === '48 52 53 57' ? [53, 57, 60, 64] : [48, 52, 53, 57]; // Dm7: the other rootless form
      $('startBtn').click();
      const S = T.session;
      const at = async (beat) => { const t = S.tempoMap.beatToTime(beat); while (T.heardNow() < t) await sleep(2); };
      await at(0.1); mine.forEach((n, i) => T.app.noteOn(n, 90, performance.now() + i * 8));
      await at(1.5);
      const after = T.app.shapeCache.voicings.map((v) => v.join(' '));
      mine.forEach((n) => T.app.noteOff(n));
      T.app.stop(false);
      return { follow: { before, mine: mine.join(' '), after } };
    })()`));
    // a repeat's bars, drawn once, show the time through in view: at every stop, the chart's shape is the stepper's
    Object.assign(r, await evaluate(`(async () => {
      const $ = (id) => document.getElementById(id), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      const set = (id, v) => { const el = $(id); el.value = v; el.dispatchEvent(new Event('input')); };
      $('chartText').value = '|: C7sus | % | % | % | Gbmaj7#11 | % | C7sus | % :| 3/4 F Bb | Eb F | Db Eb | F G |';
      $('chartText').dispatchEvent(new Event('input'));
      $('tabComping').click(); $('handLeft').click(); set('compRange', 'full'); set('exercise', 'lh-quartal'); set('suggest', 'plan');
      if (!$('hints').checked) $('hints').click();
      await sleep(50);
      const stops = [];
      for (let i = 0; i < 9; i++) {
        $('stepNext').click(); await sleep(20);
        const now = $('nowChord').textContent.trim();
        const sp = [...document.querySelectorAll('#chart .bar.cur .chords span[data-beat]')].find((s) => s.firstChild.textContent.trim() === now);
        stops.push({ pos: $('stepPos').textContent, now, best: $('targets').querySelector('.tg-fig')?.dataset.best, shape: sp?.querySelector('.shape')?.title ?? '' });
      }
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      return { passes: stops };
    })()`));
    check(r.lines === 0 && r.btnLines, 'shapes: none on Lines: ' + JSON.stringify(r));
    check(r.pairs.length === 4 && r.pairs.every((x) => x === '2'), 'shapes: guide-tone pairs light 2 keys per chord: ' + JSON.stringify(r.pairs));
    check(r.pairsGuide === '2,2,2,2', 'shapes: guide tones are marked (guide-tone pairs: all of them): ' + r.pairsGuide);
    check(r.rootless.length === 4 && r.rootless.every((x) => x === '4') , 'shapes: rootless lights 4 keys: ' + JSON.stringify(r.rootless));
    check(/voicing: \S+\d/.test(r.title ?? ''), 'shapes: hover names the notes: ' + r.title);
    check(r.off === 0 && r.on === 4, 'shapes: the switch hides and shows them: ' + r.off + ' / ' + r.on);
    check(r.together > 0, 'shapes: on Together, for the left hand: ' + r.together);
    const f = r.follow;
    check(f.after[0] === f.mine && f.after[1] !== f.before[1], 'shapes: follow what you play: ' + JSON.stringify(f));
    const off = r.passes.filter((p) => !p.best || !p.shape.includes(p.best));
    check(r.passes.length === 9 && off.length === 0, 'shapes: a repeat shows the time through in view: ' + JSON.stringify(off.length ? off : r.passes.map((p) => p.pos + ' ' + p.now)));
  });

  // A/B picks: the badge on a chord's shape opens the picker; a pick is heard, drawn, saved with the progression and planned
  await section('forms', async () => {
    const r = await evaluate(`(async () => {
      const $ = (id) => document.getElementById(id), T = window.__toolshed, app = T.app;
      const set = (id, v) => { const el = $(id); el.value = v; el.dispatchEvent(new Event('input')); };
      $('tabComping').click(); $('handLeft').click(); set('compRange', 'full');
      set('exercise', 'lh-rootless-4');
      const badges = () => [...$('chart').querySelectorAll('.shape [data-ab]')];
      const out = { badges: badges().map((b) => b.dataset.ab + (b.classList.contains('pinned') ? '*' : '')).join() };
      const played = []; const play = app.playNotes; app.playNotes = (n) => played.push(n.join(' '));
      const b = badges()[1], was = b.dataset.ab, other = was === 'A' ? 'B' : 'A';
      b.click();
      const pop = $('scalePick');
      out.open = !pop.hidden && pop.querySelector('h3')?.textContent;
      out.rows = [...pop.querySelectorAll('.fp-row')].map((r) => r.dataset.row + (r.classList.contains('on') ? '*' : '') + (r.classList.contains('none') ? '-' : '')).join();
      pop.querySelector('[data-play="' + other + '"]').click();
      out.heard = played.length === 1 && !pop.hidden;
      pop.querySelector('[data-form="' + other + '"]').click();
      out.closed = pop.hidden;
      out.after = badges().map((b) => b.dataset.ab + (b.classList.contains('pinned') ? '*' : '')).join();
      out.saved = JSON.stringify(app.settings.formPicks['251-long'] ?? null);
      out.stored = (localStorage.getItem('toolshed-settings') ?? '').includes('"formPicks":{"251-long"');
      out.chordForm = app.chart.segments.filter((g) => g.chord.form).map((g) => g.sym + ':' + g.chord.form).join();
      // back to Auto
      badges()[1].click();
      $('scalePick').querySelector('[data-form="auto"]').click();
      out.auto = badges()[1].classList.contains('pinned') + ' ' + JSON.stringify(app.settings.formPicks['251-long'] ?? null);
      // while playing the badges are labels and a click on one doesn't restart; once stopped they pick again
      $('startBtn').click(); await new Promise((r) => setTimeout(r, 150));
      const S1 = window.__toolshed.session;
      out.playingPick = !!document.querySelector('#chart .shape .ab-pick');
      document.querySelector('#chart .shape .ab')?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      out.noRestart = window.__toolshed.session === S1;
      $('startBtn').click(); if ($('summary').open) $('summary').close();
      out.pickAfterStop = badges().length > 0 && badges().every((b) => b.classList.contains('ab-pick'));
      // a chord over two bars: the second bar's other form is there to pick, and the pick is that bar's alone
      set('chartText', '| Dm7 | Dm7 | G7 | Cmaj7 |');
      const bars = () => badges().map((b) => b.dataset.ab + (b.classList.contains('pinned') ? '*' : ''));
      out.repBefore = bars().join();
      badges()[1].click();
      const rp = $('scalePick'), was2 = badges()[1].dataset.ab, other2 = was2 === 'A' ? 'B' : 'A';
      out.repOffered = !rp.querySelector('[data-form="' + other2 + '"]').disabled;
      rp.querySelector('[data-form="' + other2 + '"]').click();
      out.repAfter = bars().join(); out.repWant = was2 + ',' + other2 + '*';
      // Reset: shown once something is picked, and every pick goes back to Auto
      const flip = (i) => { badges()[i].click(); const p = $('scalePick'), f = badges()[i].dataset.ab === 'A' ? 'B' : 'A'; const b = p.querySelector('[data-form="' + f + '"]'); if (!b.disabled) b.click(); else p.hidden = true; };
      flip(2);
      out.pinnedBefore = bars().filter((x) => x.endsWith('*')).length;
      badges()[0].click();
      const rs = $('scalePick').querySelector('[data-reset]');
      out.resetCount = rs?.querySelector('small')?.textContent;
      rs?.click();
      out.resetAfter = bars().filter((x) => x.endsWith('*')).length + ' ' + JSON.stringify(app.settings.formPicks[app.settings.preset] ?? null) + ' ' + $('scalePick').hidden;
      badges()[0].click();
      out.resetGone = !$('scalePick').querySelector('[data-reset]');
      $('scalePick').hidden = true;
      app.playNotes = play;
      out.want = other;
      return out;
    })()`);
    check(r.badges.length > 0 && !r.badges.includes('*'), 'forms: every rootless shape has an A/B badge, none picked yet: ' + r.badges);
    check(/voicing form/.test(r.open) && /^auto\*,A,B$/.test(r.rows), 'forms: the badge opens the picker, Auto on: ' + r.open + ' ' + r.rows);
    check(r.heard, 'forms: ▶ plays the other form, and the picker stays open');
    const second = r.after.split(',')[1];
    check(r.closed && second === r.want + '*', 'forms: picking it redraws that chord in the picked form, ringed: ' + r.after);
    check(r.saved.includes('"form":"' + r.want + '"') && r.stored, 'forms: the pick is saved with the progression: ' + r.saved);
    check(r.chordForm.includes(':' + r.want), 'forms: the chart the session plays carries the pick: ' + r.chordForm);
    check(r.auto === 'false null', 'forms: Auto clears it: ' + r.auto);
    check(r.repOffered && r.repAfter.startsWith(r.repWant), `forms: a repeated chord's second bar takes the other form on its own: ${r.repBefore} → ${r.repAfter} (want ${r.repWant}…)`);
    check(r.pinnedBefore >= 1 && r.resetCount === String(r.pinnedBefore) && r.resetAfter === '0 null true' && r.resetGone, `forms: Reset all A/B picks clears every pick (${r.resetCount} of ${r.pinnedBefore}), and hides once none are left: ${r.resetAfter} ${r.resetGone}`);
    check(!r.playingPick && r.noRestart && r.pickAfterStop, `forms: labels while playing (a click doesn't restart), pickers again after Stop: ${JSON.stringify([r.playingPick, r.noRestart, r.pickAfterStop])}`);
    if (SHOTS) {
      await evaluate(`(() => { const b = document.querySelectorAll('#chart .shape [data-ab]')[1]; b.scrollIntoView({ block: 'center' }); b.click(); })()`);
      await shot('forms-picker');
      await evaluate(`document.getElementById('scalePick').hidden = true`);
      // a pick, as the chart shows it: the badge solid with a pin, the keyboard framed
      await evaluate(`(() => { const b = document.querySelectorAll('#chart .shape [data-ab]')[1]; b.click(); const p = document.getElementById('scalePick'); p.querySelector('[data-form="' + (b.dataset.ab === 'A' ? 'B' : 'A') + '"]').click(); })()`);
      await shot('forms-pinned');
      await evaluate(`document.querySelectorAll('#chart .shape [data-ab]')[0].click()`);
      await shot('forms-reset');
      await evaluate(`document.getElementById('scalePick').hidden = true`);
      await evaluate(`(() => { document.querySelectorAll('#chart .shape [data-ab]')[1].click(); document.getElementById('scalePick').querySelector('[data-form="auto"]').click(); })()`);
    }
    // a narrow chart (an iPad's): the badges, a picked one too, stay inside their chord, which clips what sticks out
    const narrow = await evaluate(`(async () => {
      const $ = (id) => document.getElementById(id), chart = $('chart');
      const b = chart.querySelectorAll('.shape [data-ab]')[1]; b.click();
      $('scalePick').querySelector('[data-form="' + (b.dataset.ab === 'A' ? 'B' : 'A') + '"]').click();
      chart.style.width = '600px';
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      const cut = [...chart.querySelectorAll('.shape [data-ab]')].filter((a) => {
        const r = a.getBoundingClientRect(), c = a.closest('span.with-shape').getBoundingClientRect();
        return r.right > c.right + 0.5 || r.top < c.top - 0.5;
      }).map((a) => a.closest('span.with-shape').firstChild.textContent + (a.classList.contains('pinned') ? '*' : ''));
      const pinned = chart.querySelectorAll('.shape .pinned').length;
      chart.style.width = '';
      chart.querySelectorAll('.shape [data-ab]')[1].click(); $('scalePick').querySelector('[data-form="auto"]').click();
      return { cut, pinned };
    })()`);
    check(narrow.pinned === 1 && narrow.cut.length === 0, `forms: on a narrow chart no A/B badge is cut off: ${JSON.stringify(narrow)}`);
    // a touch screen (its media rules switched on here): the badge is a button in the chord's corner, a tap beside it
    // still picks, and it doesn't cover the chord's name
    const touch = await evaluate(`(async () => {
      const $ = (id) => document.getElementById(id), chart = $('chart');
      const coarse = [...document.styleSheets].flatMap((s) => { try { return [...s.cssRules]; } catch { return []; } })
        .filter((r) => r.media && /pointer: coarse/.test(r.media.mediaText));
      coarse.forEach((r) => { r.media.mediaText = 'all'; });
      window.__coarse = coarse;
      chart.style.width = '760px';
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      const out = { rules: coarse.length, bad: [] };
      for (const a of chart.querySelectorAll('.shape [data-ab]')) {
        const sp = a.closest('span.with-shape'), r = a.getBoundingClientRect(), c = sp.getBoundingClientRect();
        const name = document.createRange(); name.selectNodeContents(sp.firstChild); const n = name.getBoundingClientRect();
        const hit = document.elementFromPoint(r.left - 8, r.top + r.height / 2)?.closest('[data-ab]') === a
          && document.elementFromPoint(r.left + r.width / 2, r.bottom + 8)?.closest('[data-ab]') === a;
        const why = [r.height < 20 && 'small', (r.right > c.right || r.top < c.top) && 'cut', !hit && 'miss', n.right > r.left && 'covers'].filter(Boolean);
        if (why.length) out.bad.push(sp.firstChild.textContent + ':' + why.join('+') + ' ' + Math.round(r.width) + 'x' + Math.round(r.height));
      }
      out.n = chart.querySelectorAll('.shape [data-ab]').length;
      return out;
    })()`);
    await shot('forms-touch');
    await evaluate(`(() => {
      window.__coarse.forEach((r) => { r.media.mediaText = '(pointer: coarse)'; }); delete window.__coarse;
      document.getElementById('chart').style.width = '';
    })()`);
    check(touch.rules >= 1 && touch.n > 0 && touch.bad.length === 0, `forms: on a touch screen the A/B badge is a big enough button, tappable beside it, clear of the name: ${JSON.stringify(touch)}`);
  });

  // Why this voicing: the chord's card has a Why tab (the suggestion beside the smoothest move and the runners-up,
  // costed); the mouse can travel from the chord into the card; on a touch screen it stays up till a tap off it or ×
  await section('why', async () => {
    const r = await evaluate(`(async () => {
      const $ = (id) => document.getElementById(id), T = window.__toolshed, app = T.app, sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      const set = (id, v) => { const el = $(id); el.value = v; el.dispatchEvent(new Event('input')); };
      $('tabComping').click(); $('handLeft').click(); set('compRange', 'full');
      set('exercise', 'lh-rootless-4');
      const tip = $('chartTip');
      const spans = () => [...$('chart').querySelectorAll('.chords span')];
      const move = (el, x, y) => el.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: x, clientY: y }));
      const hover = (i) => { const sp = spans()[i], b = sp.getBoundingClientRect(); move(sp, b.left + b.width / 2, b.top + 2); return sp; };
      const tab = (t) => tip.querySelector('[data-tab="' + t + '"]').click();
      const out = { noButtons: !$('chart').querySelector('[data-why]') };
      const played = []; const play = app.playNotes; app.playNotes = (n) => played.push(n.join(' '));
      // the second chord: moved into from the first
      const sp = hover(1);
      out.tabs = [...tip.querySelectorAll('[role=tab]')].map((b) => b.textContent + (b.getAttribute('aria-selected') === 'true' ? '*' : '')).join();
      out.x = !!tip.querySelector('[data-close]');
      const shapeKeys = sp.querySelectorAll('.shape rect.on').length;
      const before = tip.getBoundingClientRect();
      tab('why');
      const after = tip.getBoundingClientRect();
      // the top stays, unless it must slide up to fit: then the bottom sits on the screen's edge
      out.grewDown = (Math.abs(after.top - before.top) < 1 || (after.top < before.top && after.bottom >= innerHeight - 9)) && (Math.abs(after.left - before.left) < 1 || after.right >= innerWidth - 9) && after.width > before.width;
      out.grow = [before.top, before.left, after.top, after.left, after.bottom, innerHeight].map(Math.round).join();
      out.open = !tip.hidden && tip.classList.contains('why-on') && tip.querySelector('.ct-head')?.textContent;
      out.chips = [...tip.querySelectorAll('.wy-chip')].map((c) => c.textContent).join(' | ');
      out.rows = tip.querySelectorAll('.wy-row').length;
      // more than 3 weighed: compact, the rest behind Show more
      const moreBtn = tip.querySelector('[data-more]');
      out.moreText = moreBtn?.textContent ?? '';
      if (moreBtn) {
        const h0 = tip.getBoundingClientRect().height;
        moreBtn.click();
        out.allRows = tip.querySelectorAll('.wy-row').length;
        out.taller = tip.scrollHeight > h0;
        out.fits = tip.getBoundingClientRect().bottom <= innerHeight - 7;
        out.fewerText = tip.querySelector('[data-more]')?.textContent ?? '';
        tip.querySelector('[data-more]').click();
        out.backTo = tip.querySelectorAll('.wy-row').length;
      }
      out.first = tip.querySelector('.wy-row')?.classList.contains('on') && !!tip.querySelector('.wy-row .wy-tag.best');
      out.bars = tip.querySelectorAll('.wy-row .wy-stack i').length;
      out.verdicts = [...tip.querySelectorAll('.wy-why')].map((v) => v.textContent);
      out.legend = tip.querySelectorAll('.wy-legend span').length;
      out.sameKeys = tip.querySelector('.wy-row .wy-kbd').querySelectorAll('rect.on').length === shapeKeys;
      tip.querySelector('[data-play="0"]').click();
      out.heard = played.length === 1 && !tip.hidden;
      // the mouse on its way up to a fresh card (a new chord), then in it: the card stays, though it crosses other chords
      move(document.body, 2, 2); hover(1);
      const c = tip.getBoundingClientRect(), l = sp.getBoundingClientRect(), x = (c.left + c.right) / 2;
      const above = c.bottom <= l.top + 1;
      const gapY = above ? (c.bottom + l.top) / 2 : (l.bottom + c.top) / 2;
      move(document.body, x, gapY);
      $('chart').dispatchEvent(new PointerEvent('pointerleave', { clientX: x, clientY: gapY }));
      out.gapKept = !tip.hidden;
      const inCard = tip.querySelector('.wy-legend');
      move(inCard, x, c.top + c.height / 2);
      out.inKept = !tip.hidden;
      // a chord hovered next keeps the Why tab
      move(document.body, 2, 2);
      out.leftHidden = tip.hidden;
      hover(2);
      out.keptTab = tip.querySelector('[aria-selected="true"]')?.dataset.tab;
      // Smoothest: the suggestion is the smoothest
      set('suggest', 'smoothest');
      hover(0); hover(1);
      out.smoothChip = [...tip.querySelectorAll('.wy-chip')][0]?.textContent;
      out.smoothFirst = !!tip.querySelector('.wy-row.on .wy-tag.smooth');
      hover(0);
      out.start = [...tip.querySelectorAll('.wy-chip')][0]?.textContent;
      set('suggest', 'plan');
      // low on the screen: Why slides up just enough to fit, never off the bottom
      const low = spans()[3];
      const shiftBy = innerHeight - 40 - low.getBoundingClientRect().bottom;
      $('chart').style.transform = 'translateY(' + shiftBy + 'px)';
      hover(0); tab('voicing'); move(document.body, 2, 2); hover(3);
      const lowTop = tip.getBoundingClientRect().top;
      tab('why');
      const lw = tip.getBoundingClientRect();
      out.lowFits = lw.bottom <= innerHeight - 7 && lw.top >= document.querySelector('header').getBoundingClientRect().bottom + 7 && (tip.scrollHeight <= tip.clientHeight + 1 || lw.height >= innerHeight - 17);
      out.lowMovedUp = lw.top <= lowTop;
      // a card taller than the room scrolls inside itself; its tabs and × stay at its top
      tip.scrollTop = tip.scrollHeight;
      const tb = tip.querySelector('.ct-tabs').getBoundingClientRect(), tc = tip.getBoundingClientRect();
      out.tabsStay = tip.scrollHeight <= tip.clientHeight + 1 || Math.abs(tb.top - tc.top) < 3;
      tip.scrollTop = 0;
      $('chart').style.transform = '';
      // × puts it away
      tip.querySelector('[data-close]').click();
      out.closed = tip.hidden;
      // a finger: a long press pins the card; a tap on a tab switches it, × puts it away, and nothing starts
      const s2 = spans()[1], b = s2.getBoundingClientRect(), fx = b.left + b.width / 2, fy = b.top + b.height / 2;
      const ev = (type) => s2.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 9, pointerType: 'touch', isPrimary: true, clientX: fx, clientY: fy }));
      ev('pointerdown'); await sleep(500); ev('pointerup');
      s2.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: fx, clientY: fy }));
      out.pinned = !tip.hidden && !T.session;
      const v = tip.querySelector('[data-tab="voicing"]');
      v.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerType: 'touch' })); v.click();
      out.pinTab = !tip.hidden && tip.querySelector('[aria-selected="true"]')?.dataset.tab;
      const x2 = tip.querySelector('[data-close]');
      x2.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerType: 'touch' })); x2.click();
      out.pinClosed = tip.hidden && !T.session;
      app.playNotes = play;
      return out;
    })()`);
    check(r.noButtons, 'why: no button on the shapes: it lives in the chord\'s card');
    check(r.tabs === 'Voicing*,Why' && r.x, 'why: the card has Voicing and Why tabs and a close button: ' + r.tabs);
    check(/^G7/.test(r.open), 'why: the Why tab shows why: ' + r.open);
    check(r.grewDown, 'why: switching to Why keeps the card\'s top-left corner (sliding up only to fit): it grows down and to the right: ' + r.grow);
    check(/Best · \d+ ahead/.test(r.chips) && /\d+ keep the rules/.test(r.chips) && /from /.test(r.chips), 'why: the chips say how it was chosen, how many keep the rules, and what it moves from: ' + r.chips);
    check(r.rows === 3 && /^Show \d+ more/.test(r.moreText) && r.allRows > 3 && r.taller && r.fits && /^Show fewer/.test(r.fewerText) && r.backTo === 3,
      `why: 3 rows at first, the rest behind Show more (on screen when open), Show fewer folds them: ${JSON.stringify([r.rows, r.moreText, r.allRows, r.taller, r.fits, r.fewerText, r.backTo])}`);
    check(r.rows >= 2 && r.first && r.bars > 0 && r.legend > 0, `why: the suggestion first, runners-up below, each with a cost bar: ${JSON.stringify([r.rows, r.first, r.bars, r.legend])}`);
    check(r.verdicts.length === r.rows - 1 && r.verdicts.every((v) => v.length > 0), 'why: each runner-up says where it loses: ' + r.verdicts.join(' / '));
    check(r.sameKeys, 'why: the suggestion row is the voicing drawn on the chart');
    check(r.heard, 'why: ▶ plays a row, and the card stays up');
    check(r.gapKept && r.inKept && r.leftHidden, `why: the mouse can go from the chord up into the card; away, it closes: ${JSON.stringify([r.gapKept, r.inKept, r.leftHidden])}`);
    check(r.keptTab === 'why', 'why: the next chord opens on the same tab: ' + r.keptTab);
    check(r.smoothChip === 'Smoothest' && r.smoothFirst, `why: on Smoothest the suggestion is the smoothest move: ${r.smoothChip} ${r.smoothFirst}`);
    check(r.start === 'Fresh start', 'why: the first chord is a fresh start: ' + r.start);
    check(r.lowFits && r.lowMovedUp, `why: on a chord low on the screen, Why slides up to fit on screen whole: ${JSON.stringify([r.lowFits, r.lowMovedUp])}`);
    check(r.tabsStay, 'why: scrolled, the card keeps its tabs and × at its top');
    check(r.closed, 'why: × closes the card');
    check(r.pinned && r.pinTab === 'voicing' && r.pinClosed, `why: on a touch screen the card stays up after a long press, its tabs work, × closes it, nothing starts: ${JSON.stringify([r.pinned, r.pinTab, r.pinClosed])}`);
    if (SHOTS) {
      await evaluate(`(() => { const sp = document.querySelectorAll('#chart .chords span')[2]; sp.scrollIntoView({ block: 'center' }); const b = sp.getBoundingClientRect(); sp.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: b.left + b.width / 2, clientY: b.top + 2 })); document.querySelector('#chartTip [data-tab="why"]').click(); })()`);
      await shot('why-card');
      await evaluate(`(() => { document.querySelector('#chartTip [data-tab="voicing"]').click(); })()`);
      await shot('why-voicing');
      await evaluate(`document.getElementById('chart').dispatchEvent(new PointerEvent('pointerleave'))`);
    }
    await evaluate(`(() => { const t = document.querySelector('#chartTip [data-tab="voicing"]'); if (t) t.click(); document.getElementById('chart').dispatchEvent(new PointerEvent('pointerleave')); })()`);
  });

  // Upper structures: the triad on top is bracketed and named, on the chart, in the hover card and in Feedback
  await section('upper', async () => {
    const r = await evaluate(`(async () => {
      const $ = (id) => document.getElementById(id), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      const set = (id, v) => { const el = $(id); el.value = v; el.dispatchEvent(new Event('input')); };
      $('tabComping').click(); $('handWide').click(); set('exercise', 'wide-upper');
      const spans = [...document.querySelectorAll('#chart .chords span[data-beat]')];
      const g7 = spans[1];
      const out = {
        chart: spans.map((sp) => sp.querySelector('.shape .grp text')?.textContent ?? '-').join(),
        title: g7.querySelector('.shape')?.title,
      };
      const r0 = g7.getBoundingClientRect();
      g7.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: r0.left + 10, clientY: r0.top + 2 }));
      out.tip = $('chartTip').querySelector('.grp text')?.textContent;
      $('chart').dispatchEvent(new PointerEvent('pointerleave'));
      const T = window.__toolshed;
      const v = T.app.shapeCache.voicings[1];
      $('startBtn').click();
      const S = T.session;
      const at = async (beat) => { const t = S.tempoMap.beatToTime(beat); while (T.heardNow() < t) await sleep(2); };
      await at(-1); out.card = $('targets').querySelector('.grp text')?.textContent;
      await at(4.1); v.forEach((n, i) => T.app.noteOn(n, 90, performance.now() + i * 8));
      await at(7.5);
      out.fbMain = $('fbMain').innerText;
      out.fb = $('fbFig').querySelector('.grp text')?.textContent;
      v.forEach((n) => T.app.noteOff(n));
      T.app.stop(false);
      return out;
    })()`);
    await shot('upper');
    check(r.chart.split(',')[1] !== '-' && r.chart.split(',')[0] === '-', 'upper: the G7 keyboard on the chart brackets its triad, Dm7 none: ' + r.chart);
    check(/triad \(.+\) on top/.test(r.title ?? ''), 'upper: its hover names the triad: ' + r.title);
    check(!!r.tip && r.tip.startsWith(r.chart.split(',')[1]), 'upper: the hover card brackets it: ' + r.tip);
    check(!!r.fb && r.fb === r.tip && r.fbMain.includes('triad'), 'upper: Feedback brackets the triad you played: ' + r.fb + ' · ' + r.fbMain);
  });

  await section('rules', async () => {
    const r = await evaluate(`(async () => {
      const $ = (id) => document.getElementById(id);
      const set = (id, v) => { const el = $(id); el.value = v; el.dispatchEvent(new Event('input')); };
      const chips = (id) => [...$(id).querySelectorAll('.rchip')].map((b) => b.textContent);
      const out = {};
      out.linesHidden = $('exRules').hidden && $('lhRules').hidden;
      $('tabComping').click(); $('handLeft').click();
      set('compRange', 'full'); set('handSpan', '14');
      set('exercise', 'lh-rootless-4');
      out.chips = chips('exRules');
      out.short = $('exRules').offsetHeight < 60;
      out.closed = !$('rulesDlg').open;
      $('exRules').querySelector('[data-sec="width"]').click();
      out.open = $('rulesDlg').open;
      out.secs = [...document.querySelectorAll('#rulesBody .rx-sec')].map((x) => x.dataset.sec);
      out.focus = document.querySelector('#rulesBody .rx-sec.focus')?.dataset.sec;
      out.pics = document.querySelectorAll('#rulesBody svg.minikbd').length;
      $('rulesClose').click();
      out.closedAgain = !$('rulesDlg').open;
      set('exercise', 'lh-shells-3'); set('compRange', 'd3-a4');
      out.warn = $('exRules').querySelector('.rchip.warn')?.textContent ?? '';
      $('exRules').querySelector('.rchip.warn')?.click();
      out.exPics = document.querySelectorAll('#rulesBody .rx-sec[data-sec="exceptions"] svg').length;
      $('rulesClose').click();
      set('compRange', 'full');
      out.warnGone = !$('exRules').querySelector('.rchip.warn');
      $('handWide').click(); set('exercise', 'wide-upper');
      $('exRules').querySelector('[data-sec="shapes"]').click();
      out.triads = [...document.querySelectorAll('#rulesBody .rx-sec[data-sec="shapes"] .grp text')].map((t) => t.textContent);
      $('rulesClose').click(); $('handLeft').click();
      $('tabTogether').click();
      out.together = $('exRules').hidden && !$('lhRules').hidden && chips('lhRules').length > 3;
      return out;
    })()`);
    check(r.linesHidden, 'rules: no rule chips on Lines');
    check(r.chips.join() === '4 notes,no root,≤ 11,examples ›' && r.short, 'rules: a compact row of chips: ' + r.chips.join(' | '));
    check(r.closed && r.open && r.closedAgain, 'rules: the examples stay hidden until a chip opens them, and close');
    check(r.secs.join() === 'shapes,moves,width,mud' && r.focus === 'width' && r.pics >= 8, 'rules: the dialog shows each rule as pictures, at the chip\'s rule: ' + JSON.stringify(r));
    check(r.warn === '1 exception' && r.exPics === 1 && r.warnGone, 'rules: an exception chip in D3–A4 opens its picture: ' + r.warn);
    check(r.together, 'rules: Together shows the left hand\'s chips');
    check(r.triads.join() === 'A,E♭,C♯m', 'rules: upper structures name their triads: ' + r.triads.join());
    if (SHOTS) {
      await evaluate(`(() => { const $ = (id) => document.getElementById(id); const set = (id, v) => { const el = $(id); el.value = v; el.dispatchEvent(new Event('input')); };
        $('tabComping').click(); set('exercise', 'lh-rootless-alt'); })()`);
      await shot('rules-chips');
      await evaluate(`document.querySelector('#exRules [data-sec="shapes"]').click()`);
      await shot('rules-dialog');
      await evaluate(`document.querySelector('#rulesBody .rx-sec[data-sec="dominants"]').scrollIntoView()`);
      await shot('rules-dialog-2');
      await evaluate(`document.getElementById('rulesClose').click()`);
      await evaluate(`(() => { const $ = (id) => document.getElementById(id); const set = (id, v) => { const el = $(id); el.value = v; el.dispatchEvent(new Event('input')); };
        $('handWide').click(); set('exercise', 'wide-upper'); $('exRules').querySelector('[data-sec="shapes"]').click(); })()`);
      await shot('rules-upper');
      await evaluate(`(() => { document.getElementById('rulesClose').click(); document.getElementById('handLeft').click(); })()`);
    }
  });

  // What's graded: the strip over the chart sums up every rule in play; its dialog lists them by source, and its
  // switches drive the sidebar's (Root OK, 13 → alt, approach chords), clear A/B picks, and wait while playing
  await section('graded', async () => {
    const r = await evaluate(`(async () => {
      const $ = (id) => document.getElementById(id), app = window.__toolshed.app;
      const set = (id, v) => { const el = $(id); el.value = v; el.dispatchEvent(new Event('input')); };
      // each item: its rule and its words (an icon's own text, as A/B's, isn't part of them)
      const strip = () => [...$('gradedStrip').querySelectorAll('.gs-item:not(.gs-extra)')].map((s) => (s.dataset.rule ?? 'drill') + '='
        + [...s.childNodes].filter((n) => !n.classList?.contains('ico')).map((n) => n.textContent).join('') + (s.querySelector('.ico') ? '' : '(no icon)')).join(' | ');
      const rows = () => [...document.querySelectorAll('#gradedBody .gr-row')].map((x) => x.dataset.rule);
      const out = { lines: $('gradedStrip').hidden };
      $('tabComping').click(); $('handLeft').click(); set('compRange', 'full'); set('handSpan', '14');
      set('exercise', 'lh-rootless-4');
      out.strip = strip();
      $('gradedStrip').click();
      out.open = $('gradedDlg').open;
      out.srcs = [...document.querySelectorAll('#gradedBody .gr-sec')].map((x) => x.dataset.src).join();
      out.rows = rows().join();
      const sw = (k) => document.querySelector('#gradedBody [data-set="' + k + '"]');
      document.querySelector('#gradedBody [data-mode="root:free"]').click();
      out.rootOk = JSON.stringify(app.settings.ruleModes) + ' ' + strip();
      document.querySelector('#gradedBody [data-mode="root:dial"]').click();
      sw('tension').click();
      out.tension = app.settings.tension + ' ' + app.chart.segments.filter((g) => g.added === 'tension').length;
      sw('tension').click();
      const ap = sw('approach'); ap.value = 'chromatic'; ap.dispatchEvent(new Event('change', { bubbles: true }));
      out.approach = $('approach').value + ' ' + app.chart.segments.filter((g) => g.added === 'approach').length + ' ' + strip();
      const ap2 = sw('approach'); ap2.value = 'off'; ap2.dispatchEvent(new Event('change', { bubbles: true }));
      // an A/B pick shows, and Clear drops it
      app.settings.formPicks['251-long'] = { 1: { sym: app.full.segments[1].sym, form: 'B' } };
      app.refreshChart();
      out.forms = rows().includes('forms') && strip().includes('forms=1');
      // a drill with no A/B forms doesn't list the pick (it stays stored for when the drill comes back)
      set('exercise', 'lh-shells-3');
      out.noForms = !strip().includes('forms=') && !!app.settings.formPicks['251-long'];
      set('exercise', 'lh-rootless-4');
      out.formsBack = strip().includes('forms=1');
      document.querySelector('#gradedBody [data-act="clearForms"]').click();
      out.cleared = !rows().includes('forms') && !app.settings.formPicks['251-long'];
      document.querySelector('#gradedBody [data-sec="moves"]').click();
      out.examples = $('rulesDlg').open && document.querySelector('#rulesBody .rx-sec.focus')?.dataset.sec;
      $('rulesClose').click();
      $('gradedClose').click();
      app.start();
      await new Promise((res) => setTimeout(res, 200));
      $('gradedStrip').click();
      out.locked = document.querySelector('#gradedBody [data-mode="root:dial"]').disabled && document.body.textContent.includes('Stop to change these');
      $('gradedClose').click();
      app.stop(false);
      $('tabTogether').click();
      out.together = !$('gradedStrip').hidden && strip();
      // a narrow strip stays one line: the name shortens, the rules that don't fit fold into +N, the switch stays whole
      $('tabComping').click(); set('exercise', 'lh-rootless-4');
      const g = $('gradedStrip'), frame = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      const lay = () => {
        const hid = [...g.querySelectorAll('.gs-rules [data-rule]')].filter((x) => x.hidden).length, x = g.querySelector('.gs-extra');
        const sw = g.querySelector('.gs-strict').getBoundingClientRect(), b = g.getBoundingClientRect();
        return { h: Math.round(b.height), hid, extra: x.hidden ? '' : x.textContent, tip: x.dataset.tip ?? '', sw: sw.right <= b.right && sw.left >= b.left };
      };
      g.style.width = '480px'; await frame(); out.narrow = lay();
      g.style.width = ''; await frame(); out.wide = lay();
      return out;
    })()`);
    check(r.narrow.h < 40 && r.narrow.hid > 0 && r.narrow.extra === '+' + r.narrow.hid && /^Also: .+: /.test(r.narrow.tip) && r.narrow.sw, 'graded: a narrow strip keeps one line, the rest folded into +N: ' + JSON.stringify(r.narrow));
    check(r.wide.hid === 0 && r.wide.extra === '' && r.wide.h < 40, 'graded: wide again, every rule shows: ' + JSON.stringify(r.wide));
    check(r.lines, 'graded: no strip on Lines');
    check(/^drill=Rootless.* \| notes=4 \| root=no root \| moves=±2 \| range=.+–.+ \| span=9th$/.test(r.strip), 'graded: the strip sums up the drill, notes, root, moves, range, span, each with its icon: ' + r.strip);
    check(r.open && r.srcs === 'drill,yours,chart,auto', 'graded: the dialog groups by source: ' + r.srcs);
    check(/notes.*root.*range.*span.*tension.*approach.*mud/.test(r.rows), 'graded: every rule listed: ' + r.rows);
    check(r.rootOk.startsWith('{"lh-rootless-4":{"root":"free"}}') && !r.rootOk.includes('root=no root'), 'graded: the root\'s Free from the dialog sets the drill\'s rule: ' + r.rootOk);
    check(/^true [1-9]/.test(r.tension), 'graded: 13 → alt from the dialog splits the dominants: ' + r.tension);
    check(/^chromatic [1-9]\d* .*approach=chromatic/.test(r.approach), 'graded: approach chords from the dialog: ' + r.approach);
    check(r.forms && r.cleared, 'graded: A/B picks listed, and cleared: ' + JSON.stringify([r.forms, r.cleared]));
    check(r.noForms && r.formsBack, 'graded: A/B picks hidden on a drill without A/B, back with one: ' + JSON.stringify([r.noForms, r.formsBack]));
    check(r.examples === 'moves', 'graded: examples › opens the rules dialog at the rule: ' + r.examples);
    check(r.locked, 'graded: the switches wait while playing');
    check(r.together && r.together.includes('span='), 'graded: Together shows the left hand\'s: ' + r.together);
    if (SHOTS) {
      await evaluate(`(() => { const $ = (id) => document.getElementById(id); const set = (id, v) => { const el = $(id); el.value = v; el.dispatchEvent(new Event('input')); };
        $('tabComping').click(); set('exercise', 'lh-rootless-4'); })()`);
      await shot('graded-strip');
      await evaluate(`(async () => { document.getElementById('gradedStrip').style.width = '560px'; await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))); })()`);
      await shot('graded-strip-narrow');
      await evaluate(`document.getElementById('gradedStrip').style.width = ''`);
      await evaluate(`document.getElementById('gradedStrip').click()`);
      await shot('graded-dialog');
      await evaluate(`document.getElementById('gradedClose').click()`);
    }
  });

  // Strictness: the switch on the strip (not opening the dialog) sets the drill's level, kept per drill; the rules that
  // bend are marked; sessions, hints and the chart's shapes follow; the dialog has the same switch; locked while playing
  await section('strictness', async () => {
    const r = await evaluate(`(async () => {
      const $ = (id) => document.getElementById(id), app = window.__toolshed.app;
      const set = (id, v) => { const el = $(id); el.value = v; el.dispatchEvent(new Event('input')); };
      const pressed = (root) => root.querySelector('[data-strict][aria-pressed="true"]')?.dataset.strict;
      const bends = () => [...$('gradedStrip').querySelectorAll('.gs-item.bends')].map((x) => x.dataset.rule).join();
      $('tabComping').click(); $('handLeft').click(); set('compRange', 'full'); set('handSpan', '14');
      set('exercise', 'lh-rootless-alt');
      const out = { strict: pressed($('gradedStrip')), strictBends: bends() };
      $('gradedStrip').querySelector('[data-strict="flexible"]').click();
      out.dialogShut = !$('gradedDlg').open;
      out.flex = pressed($('gradedStrip')) + ' ' + JSON.stringify(app.settings.strictness);
      out.flexBends = bends();
      out.stored = (localStorage.getItem('toolshed-settings') ?? '').includes('"lh-rootless-alt":"flexible"');
      // per drill: another drill is Strict until set
      set('exercise', 'lh-shells-3');
      out.other = pressed($('gradedStrip'));
      set('exercise', 'lh-rootless-alt');
      out.back = pressed($('gradedStrip'));
      // the dialog has the switch too, and says what bends
      $('gradedStrip').click();
      out.dlg = pressed($('gradedBody')) + ' ' + document.querySelectorAll('#gradedBody .gr-row.bends').length + ' ' + ($('gradedBody').textContent.includes('breaks at ≥4'));
      $('gradedBody').querySelector('[data-strict="loose"]').click();
      out.loose = app.settings.strictness['lh-rootless-alt'] + ' ' + $('gradedBody').textContent.includes('breaks at ≥2');
      $('gradedClose').click();
      // the chart's shapes follow: Autumn Leaves at Loose bends somewhere, at Strict nowhere
      set('preset', 'autumn');
      out.marks = document.querySelectorAll('#chart .shape .bent-mark').length;
      $('gradedStrip').querySelector('[data-strict="strict"]').click();
      out.marksStrict = document.querySelectorAll('#chart .shape .bent-mark').length;
      $('gradedStrip').querySelector('[data-strict="loose"]').click();
      // a session grades at the drill's level, and the switch waits while playing
      app.start();
      await new Promise((res) => setTimeout(res, 200));
      out.graded = window.__toolshed.session?.grading.grader?.drill?.id;
      out.locked = $('gradedStrip').querySelector('[data-strict="strict"]').disabled;
      app.stop(false);
      out.unlocked = !$('gradedStrip').querySelector('[data-strict="strict"]').disabled;
      return out;
    })()`);
    check(r.strict === 'strict' && r.strictBends === '', 'strictness: Strict by default, nothing bends: ' + JSON.stringify(r));
    check(r.dialogShut && r.flex.startsWith('flexible') && r.stored, 'strictness: the strip switch sets the drill\'s level without opening the dialog, and it\'s saved: ' + r.flex);
    check(r.flexBends === 'shapes,root,dominants', 'strictness: the rules that bend are marked on the strip: ' + r.flexBends);
    check(r.other === 'strict' && r.back === 'flexible', 'strictness: kept per drill: ' + r.other + ' / ' + r.back);
    check(/^flexible [1-9] true$/.test(r.dlg) && r.loose === 'loose true', 'strictness: the dialog switch, and its rows marked with what bending saves: ' + r.dlg + ' / ' + r.loose);
    check(r.marks > 0 && r.marksStrict === 0, 'strictness: the chart marks the suggested voicings that bend: ' + r.marks + ' at Loose, ' + r.marksStrict + ' at Strict');
    check(r.graded === 'lh-rootless-alt@loose' && r.locked && r.unlocked, 'strictness: the session grades at the level, the switch waits while playing: ' + JSON.stringify([r.graded, r.locked, r.unlocked]));
    if (SHOTS) {
      await evaluate(`document.querySelector('#chart .shape .bent-mark')?.scrollIntoView({ block: 'center' })`);
      await shot('strictness-chart');
      await evaluate(`document.getElementById('gradedStrip').click()`);
      await shot('strictness-dialog');
      await evaluate(`document.getElementById('gradedClose').click()`);
    }
  });

  await section('practice', async () => {
    const r = await evaluate(`(async () => {
      const $ = (id) => document.getElementById(id), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      const set = (id, v) => { const el = $(id); el.value = v; el.dispatchEvent(new Event('input')); };
      const labels = () => [...document.querySelectorAll('#chart .chords span')].map((s) => s.firstChild.textContent + (s.classList.contains('approach') ? '*' : ''));
      const out = {};
      out.hiddenInLines = $('secTension').style.display === 'none' && $('approachRow').style.display === 'none';
      $('tabComping').click(); set('exercise', 'lh-rootless-4');
      out.plain = labels();
      $('tension').click();
      out.tension = labels();
      set('approach', 'above');
      out.both = labels();
      out.sum = [$('flagApproach').classList.contains('on'), $('flagTension').classList.contains('on')].join();
      $('startBtn').click();
      await sleep(100);
      out.locked = $('tension').disabled && $('approach').disabled;
      out.graded = window.__toolshed.session.cfg.chart.segments.map((x) => x.sym).join(' ');
      const S = window.__toolshed.session, g13 = S.cfg.chart.segments.find((x) => x.sym === 'G13');
      while (S.heardBeat() < g13.startBeat + 0.2) await sleep(10);
      out.cue = $('splitCue').hidden ? '' : $('splitCue').textContent;
      out.tags = document.querySelectorAll('#chart .split-tag').length;
      $('startBtn').click(); // stop
      await sleep(100);
      out.unlocked = !$('tension').disabled && !$('approach').disabled;
      set('exercise', 'lh-guide-pairs'); // no colours: 13 → alt does nothing
      out.pairsOff = $('tension').disabled && $('tensionRow').classList.contains('off');
      out.pairs = labels();
      set('exercise', 'lh-rootless-alt'); set('approach', 'off');
      set('preset', 'custom'); set('chartText', '| Bm7b5 | E7#9 | Am7 | Am7 |');
      out.written = labels(); // a dominant written altered: 13 first, then as written
      set('preset', '251-long');
      $('tabLines').click();
      out.lines = labels();
      return out;
    })()`);
    check(r.hiddenInLines, 'practice: the 13 → alt card and Approach are Comping-only');
    check(r.plain.join() === 'Dm7,G7,Cmaj7,Cmaj7', 'practice: the chart as written: ' + r.plain);
    check(r.tension.join() === 'Dm7,G13,G7alt,Cmaj7,Cmaj7', '13 → alt splits the V: ' + r.tension);
    check(r.both.join() === 'Dm7,A♭13*,G13,G7alt,Cmaj7,Cmaj7', 'Approach ½ step above adds a small chord before G13: ' + r.both);
    check(r.sum === 'true,true', 'the Reharm card lights approach and 13 → alt: ' + r.sum);
    check(r.locked && r.unlocked, 'practice: locked while playing, free after Stop');
    check(r.graded === 'Dm7 Ab13 G13 G7alt Cmaj7 Cmaj7', 'the session grades the added chords: ' + r.graded);
    check(r.pairsOff && !r.pairs.includes('G13') && r.pairs.includes('A♭7*'), 'guide-tone pairs: 13 → alt off, approach still on: ' + r.pairs);
    check(r.lines.join() === 'Dm7,G7,Cmaj7,Cmaj7', 'Lines: the chart as written: ' + r.lines);
    check(r.cue.includes('G7alt next') && r.tags === 1, `13 → alt: a tag on the split tile, a cue on its natural half: ${r.cue} tags=${r.tags}`);
    check(r.written.slice(0, 5).join() === 'Bm7♭5,E13,E7♯9,Am7,Am7', '13 → alt splits a dominant written altered: ' + r.written);
    await evaluate(`(() => { const set = (id, v) => { const el = document.getElementById(id); el.value = v; el.dispatchEvent(new Event('input')); };
      document.getElementById('tabComping').click(); set('exercise', 'lh-rootless-4'); set('preset', 'turnaround'); })()`);
    await shot('practice-chart');
  });

  // 13 → alt card: its options reshape the split, and the list says what happened to every dominant (and why)
  await section('tension', async () => {
    const r = await evaluate(`(async () => {
      const $ = (id) => document.getElementById(id);
      const set = (id, v) => { const el = $(id); el.value = v; el.dispatchEvent(new Event('input')); };
      const labels = () => [...document.querySelectorAll('#chart .chords span')].map((s) => s.firstChild.textContent);
      const rows = () => [...document.querySelectorAll('#tensionList li')].map((li) => li.className + ':' + li.textContent);
      const out = {};
      $('tabComping').click(); set('exercise', 'lh-rootless-4');
      set('preset', 'custom'); set('chartText', '| Em7 | B7#9 | Em7 | F7 | Dm7 G7 | Cmaj7 |'); set('key', 'default');
      out.offLocked = $('tensionAlt').disabled && $('tensionAltSeg').querySelector('button').disabled;
      out.preview = $('tensionList').textContent;
      $('tension').click();
      out.on = labels();
      out.rows = rows();
      document.querySelector('#tensionAltSeg button[data-v="b9b13"]').click();
      document.querySelector('#tensionAtSeg button[data-v="last"]').click();
      out.picked = labels();
      out.sum = $('flagTension').classList.contains('on');
      document.querySelector('#tensionWhichSeg button[data-v="all"]').click();
      out.all = labels();
      document.querySelector('#tensionWhichSeg button[data-v="resolving"]').click();
      document.querySelector('#tensionAltSeg button[data-v="s5"]').click();
      document.querySelector('#tensionAtSeg button[data-v="half"]').click();
      out.keep = labels();
      $('tensionOver').click();
      out.over = labels();
      $('tensionOver').click();
      $('secTension').open = true;
      return out;
    })()`);
    check(r.offLocked && r.preview.includes('would split'), 'tension: options locked while off; the list previews what would split: ' + r.preview);
    check(r.on.join() === 'Em7,B13,B7♯9,Em7,F7,Dm7,G13,G7alt,Cmaj7', '13 → alt keeps a written ♯9 as written: ' + r.on);
    check(r.rows.length === 3 && r.rows[0].startsWith('tl-split') && r.rows[1].startsWith('tl-skip') && r.rows[1].includes('doesn') && r.rows[2].startsWith('tl-split'),
      'tension list: one row per dominant, and why one was left alone: ' + JSON.stringify(r.rows));
    check(r.picked.join() === 'Em7,B13,B7♯9,Em7,F7,Dm7,G13,G7♭9♭13,Cmaj7' && r.sum === true, 'altered colour and split point: ' + r.picked + ' / ' + r.sum);
    check(r.all.includes('F13') && r.all.includes('F7♭9♭13'), 'Every V splits dominants that don\'t resolve: ' + r.all);
    check(r.keep.includes('B7♯9') && r.over.join() === 'Em7,B13,B9♯5,Em7,F7,Dm7,G13,G9♯5,Cmaj7',
      'Override written: a written ♯9 becomes the picked colour: ' + r.keep + ' -> ' + r.over);
    await shot('tension-card');
  });

  // Hands together: chord scales on the chart (and the picker), then a run in quarters over guide-tone pairs.
  // ii–V–I in C, RH from D4: Dm7 D E F G (Dorian) | G7 turns down F E D, the bottom turns it up: E | Cmaj7 doesn't
  // turn it back (it just turned): F G A B | C D E F. One note outside the scale (F# for G), one rest.
  await section('together', async () => {
    const ui = await evaluate(`(async () => {
      const $ = (id) => document.getElementById(id), S = window.__toolshed.app.settings;
      const set = (id, v) => { const el = $(id); el.value = v; el.dispatchEvent(new Event('input')); };
      $('tabTogether').click();
      set('exercise', 'run-scale'); set('togetherLh', 'lh-guide-pairs'); set('runSplit', '62'); set('runTop', '86');
      set('runTurn', 'change'); set('runStart', 'up'); set('runNotes', 'quarters');
      const labels = () => [...document.querySelectorAll('#chart button.sc')].map((b) => b.textContent + (b.classList.contains('own') ? '*' : ''));
      const out = {
        body: document.body.classList.contains('together'), selected: $('tabTogether').getAttribute('aria-selected'),
        drills: [...$('exercise').options].map((o) => o.value).join(','),
        shown: ['togetherBox', 'runHandsRow', 'tolRow', 'suggestRow'].every((id) => $(id).style.display !== 'none'),
        hidden: ['splitRow', 'stopGoRow', 'compRangeRow'].every((id) => $(id).style.display === 'none'),
        labels: labels().join(','),
      };
      document.querySelectorAll('#chart button.sc')[1].click();
      out.pickOpen = !$('scalePick').hidden;
      out.options = [...$('scalePick').querySelectorAll('button')].map((b) => b.dataset.scale).join(',');
      out.suggested = $('scalePick').querySelector('button.on small')?.textContent ?? '';
      $('scalePick').querySelector('[data-scale=altered]').click();
      out.picked = labels().join(',') + ' ' + JSON.stringify(S.scalePicks['251-long']);
      out.pickClosed = $('scalePick').hidden;
      document.querySelectorAll('#chart button.sc')[1].click();
      $('scalePick').querySelector('[data-scale=mixolydian]').click();
      out.cleared = labels().join(',') + ' ' + JSON.stringify(S.scalePicks['251-long'] ?? null);
      const zones = () => [...document.querySelectorAll('#kbd .zone span')].map((z) => z.textContent).join(' | ');
      $('rangeBtn').dispatchEvent(new PointerEvent('pointerenter'));
      out.zones = zones();
      set('runTop', '84');
      out.zonesLive = zones();
      $('rangeBtn').dispatchEvent(new PointerEvent('pointerleave'));
      out.zonesGone = zones() === '' && !document.querySelector('#kbd .k.zone-out');
      set('runTop', '86');
      // set on the piano: press near the split's handle and drag it to E4; press a high key to bring the top there; arrows
      const kbd = $('kbd'), at = (m, f) => { const r = kbd.children[m - 36].getBoundingClientRect(); return r.left + r.width * f; };
      const y = kbd.getBoundingClientRect().top + 90;
      const ptr = (type, x) => kbd.dispatchEvent(new PointerEvent(type, { clientX: x, clientY: y, button: 0, bubbles: true, pointerId: 1 }));
      out.noGrips = !kbd.querySelector('.grip'); // until the Range control is on
      $('rangeBtn').click();
      out.grips = [...kbd.querySelectorAll('.grip .knob')].map((k) => k.textContent).join(',');
      ptr('pointerdown', at(62, 0.1)); ptr('pointermove', at(64, 0.05)); ptr('pointerup', at(64, 0.05));
      ptr('pointerdown', at(91, 0.9)); ptr('pointerup', at(91, 0.9));
      out.dragged = [S.runSplit, S.runTop, $('runSplitVal').textContent, $('runTopVal').textContent].join();
      kbd.querySelector('.grip').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
      out.arrow = S.runSplit; // the grip keeps focus: starting a session must cope with removing it
      set('runSplit', '62'); set('runTop', '86');
      return out;
    })()`);
    check(ui.body && ui.selected === 'true' && ui.drills === 'run-scale,run-thirds,run-triads,run-triads-top,run-sevenths' && ui.shown && ui.hidden, `Hands together tab: ${JSON.stringify(ui)}`);
    check(ui.labels === 'Dorian,Mixolydian,Ionian,Ionian', `chord scales on the chart: ${ui.labels}`);
    check(ui.pickOpen && ui.options.startsWith('mixolydian,') && ui.options.includes('altered') && !ui.options.includes('dorian') && ui.suggested === 'suggested',
      `scale picker lists what fits G7, suggested first: ${ui.options}`);
    check(ui.picked === 'Dorian,Altered*,Ionian,Ionian {"1":{"q":"7","scale":"altered"}}' && ui.pickClosed, `picking a scale: ${ui.picked}`);
    check(ui.cleared === 'Dorian,Mixolydian,Ionian,Ionian null', `picking the suggestion clears it: ${ui.cleared}`);
    check(ui.zones.includes('LH') && ui.zones.includes('RH run · D4–D6') && ui.zonesLive.includes('D4–C6') && ui.zonesGone,
      `hovering Hands shows each hand's zone on the piano, live, and clears it: ${ui.zones} / ${ui.zonesLive}`);
    check(ui.noGrips && ui.grips === 'D4,D6' && ui.dragged === '64,91,E4,G6' && ui.arrow === 62,
      `hands set on the piano: handles ${ui.grips}; drag + press → ${ui.dragged}; ← → ${ui.arrow}`);

    await evaluate(`(async () => {
      document.getElementById('startBtn').click();
      const T = window.__toolshed, S = T.session, sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      const at = async (beat) => { const t = S.tempoMap.beatToTime(beat); while (T.heardNow() < t) await sleep(2); };
      await at(-0.5);
      const hint = document.getElementById('targets').innerText;
      const rh = [62, 64, 65, 67, 65, 66, 62, 64, 65, 67, 69, 71, 72, 74, null, 77];
      const lh = { 0: [53, 60], 4: [53, 59], 8: [52, 59] };
      let held = [];
      window.__smokeRun = { rh, lh, hint };
      for (let b = 0; b < 6; b++) {
        await at(b);
        if (lh[b]) { held.forEach((n) => T.app.noteOff(n)); held = lh[b]; held.forEach((n, i) => T.app.noteOn(n, 80, performance.now() + i * 5)); }
        const n = rh[b];
        if (n !== null) { T.app.noteOn(n, 90, performance.now()); setTimeout(() => T.app.noteOff(n), 200); }
      }
      window.__smokeRun.held = held;
    })()`);
    await shot('together-live');
    const res = await evaluate(`(async () => {
      const T = window.__toolshed, S = T.session, sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      const at = async (beat) => { const t = S.tempoMap.beatToTime(beat); while (T.heardNow() < t) await sleep(2); };
      const { rh, lh, hint } = window.__smokeRun;
      let held = window.__smokeRun.held;
      for (let b = 6; b < rh.length; b++) {
        await at(b);
        if (lh[b]) { held.forEach((n) => T.app.noteOff(n)); held = lh[b]; held.forEach((n, i) => T.app.noteOn(n, 80, performance.now() + i * 5)); }
        const n = rh[b];
        if (n !== null) { T.app.noteOn(n, 90, performance.now()); setTimeout(() => T.app.noteOff(n), 200); }
      }
      while (window.__toolshed.session) await sleep(50);
      held.forEach((n) => T.app.noteOff(n));
      const g = S.grading;
      return {
        hint, mode: g.mode,
        run: { correct: g.run.stats.correct, wrong: g.run.stats.wrong, off: g.run.stats.off, missed: g.run.stats.missed },
        lh: { correct: g.voicing.stats.correct, held: g.voicing.stats.held, missed: g.voicing.stats.missed },
        dialogOpen: document.getElementById('summary').open,
        stats: document.getElementById('sumStats').innerText.replace(/\\n/g, ' | '),
        wrongLog: [...document.querySelectorAll('#log div')].map((d) => d.innerText).find((t) => t.includes('not in the scale')) ?? '',
        marks: document.querySelectorAll('#chart .marks i.good').length,
      };
    })()`);
    await shot('together');
    check(res.hint.includes('D Dorian') && res.hint.includes('RH start on: D4') && res.hint.includes('LH start with'), `count-in hint: ${res.hint}`);
    check(res.mode === 'together' && JSON.stringify(res.run) === '{"correct":14,"wrong":1,"off":0,"missed":1}', `run graded: ${JSON.stringify(res.run)}`);
    check(JSON.stringify(res.lh) === '{"correct":3,"held":1,"missed":0}', `left hand graded: ${JSON.stringify(res.lh)}`);
    check(res.wrongLog.includes('G7') && res.wrongLog.includes('F♯4'), `wrong note logged: ${res.wrongLog}`);
    check(res.dialogOpen && res.stats.startsWith('88%'), `summary: ${res.stats}`);
    check(res.marks >= 14, `run marked on the chart: ${res.marks}`);
  });

  // Lines › Runs: the right hand's runs alone (Together's run drills), the left hand free below the split
  await section('lineruns', async () => {
    const ui = await evaluate(`(async () => {
      const $ = (id) => document.getElementById(id), S = window.__toolshed.app.settings;
      const set = (id, v) => { const el = $(id); el.value = v; el.dispatchEvent(new Event('input')); };
      const shown = (id) => $(id).style.display !== 'none' && getComputedStyle($(id)).display !== 'none';
      const out = { tabsOnLines: shown('lineTabs'), targetsSel: $('lineTargets').getAttribute('aria-selected'), targetDrills: [...$('exercise').options].map((o) => o.value).join(',') };
      $('lineRuns').click();
      set('exercise', 'run-thirds'); set('exercise', 'run-scale');
      set('runSplit', '62'); set('runTop', '86'); set('runTurn', 'change'); set('runStart', 'up'); set('runNotes', 'quarters');
      Object.assign(out, {
        mode: S.mode, kind: S.lineKind, runsSel: $('lineRuns').getAttribute('aria-selected'),
        drills: [...$('exercise').options].map((o) => o.value).join(','),
        shownRows: ['runBox', 'runHandsRow', 'tolRow'].every(shown),
        hiddenRows: ['togetherBox', 'rhHead', 'splitRow', 'suggestRow', 'compRangeRow'].every((id) => !shown(id)),
        labels: [...document.querySelectorAll('#chart button.sc')].map((b) => b.textContent).join(','),
                rhOnly: getComputedStyle(document.querySelector('#runHandsRow .hand-tag.lh')).display === 'none',
        lhKeys: $('artRunHands').querySelectorAll('.lh').length,
      });
      $('rangeBtn').dispatchEvent(new PointerEvent('pointerenter'));
      out.zones = [...document.querySelectorAll('#kbd .zone')].map((z) => z.textContent.trim());
      $('rangeBtn').dispatchEvent(new PointerEvent('pointerleave'));
      $('tabTogether').click();
      out.togetherLh = getComputedStyle(document.querySelector('#runHandsRow .hand-tag.lh')).display !== 'none' && $('artRunHands').querySelectorAll('.lh').length > 0;
      $('tabLines').click();
      $('lineTargets').click();
      out.back = S.exercise + ' ' + [...$('exercise').options].length + ' ' + (document.querySelectorAll('#chart button.sc').length === 0);
      $('lineRuns').click();
      out.remembered = S.exercise;
      $('tabComping').click();
      out.tabsOffComping = !shown('lineTabs');
      $('tabTogether').click();
      out.togetherOwn = S.exercise; // Together keeps its own run
      $('tabLines').click();
      return out;
    })()`);
    check(ui.rhOnly && ui.lhKeys === 0 && ui.zones.length === 1 && ui.zones[0].startsWith('RH') && ui.togetherLh,
      `Lines' runs show the right hand only (Hands together keeps both): ${JSON.stringify({ rhOnly: ui.rhOnly, lhKeys: ui.lhKeys, zones: ui.zones, togetherLh: ui.togetherLh })}`);
    check(ui.tabsOnLines && ui.targetsSel === 'true' && !ui.targetDrills.includes('run-'), `Lines opens on Targets: ${JSON.stringify(ui)}`);
    check(ui.mode === 'lines' && ui.kind === 'runs' && ui.runsSel === 'true' && ui.drills === 'run-scale,run-thirds,run-triads,run-triads-top,run-sevenths',
      `Runs sub-tab lists the run drills: ${ui.drills}`);
    check(ui.shownRows && ui.hiddenRows, `Runs shows the run's controls, not the left hand's: ${JSON.stringify(ui)}`);
    check(ui.labels === 'Dorian,Mixolydian,Ionian,Ionian', `chord scales on the chart: ${ui.labels}`);
    check(ui.back.startsWith('guide-half') && ui.back.endsWith('true') && ui.remembered === 'run-scale', `each sub-tab keeps its drill: ${ui.back} / ${ui.remembered}`);
    check(ui.tabsOffComping && ui.togetherOwn === 'run-scale', `sub-tabs only on Lines; Together's run apart: ${ui.togetherOwn}`);

    const res = await evaluate(`(async () => {
      document.getElementById('startBtn').click();
      const T = window.__toolshed, S = T.session, sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      const at = async (beat) => { const t = S.tempoMap.beatToTime(beat); while (T.heardNow() < t) await sleep(2); };
      await at(-0.5);
      const hint = document.getElementById('targets').innerText;
      const rh = [62, 64, 65, 67, 65, 66, 62, 64, 65, 67, 69, 71, 72, 74, null, 77];
      for (let b = 0; b < rh.length; b++) {
        await at(b);
        if (b % 4 === 0) { T.app.noteOn(48, 70, performance.now()); setTimeout(() => T.app.noteOff(48), 300); } // the left hand: not graded
        const n = rh[b];
        if (n !== null) { T.app.noteOn(n, 90, performance.now()); setTimeout(() => T.app.noteOff(n), 200); }
      }
      while (window.__toolshed.session) await sleep(50);
      const g = S.grading;
      return {
        hint, mode: g.mode, comp: S.cfg.run && !S.cfg.together,
        run: { correct: g.grader.stats.correct, wrong: g.grader.stats.wrong, off: g.grader.stats.off, missed: g.grader.stats.missed, extras: g.grader.stats.extras },
        dialogOpen: document.getElementById('summary').open,
        stats: document.getElementById('sumStats').innerText.replace(/\\n/g, ' | '),
      };
    })()`);
    await shot('lineruns');
    check(res.hint.includes('D Dorian') && res.hint.includes('start on: D4'), `count-in hint: ${res.hint}`);
    check(res.mode === 'run' && res.comp && JSON.stringify(res.run) === '{"correct":14,"wrong":1,"off":0,"missed":1,"extras":0}', `run graded, left hand ignored: ${JSON.stringify(res.run)}`);
    check(res.dialogOpen && res.stats.startsWith('88%') && !res.stats.includes('LH'), `summary: ${res.stats}`);
  });

  // Auto-play in Lines (the guide-tone line) and Hands together (the run and the voicings): every note graded good,
  // keys lit and let go, the player's own keys ignored, no summary, each tab's switch its own
  await section('autolines', async () => {
    const run = (tab, setup) => evaluate(`(async () => {
      const $ = (id) => document.getElementById(id), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      const set = (id, v) => { const el = $(id); el.value = v; el.dispatchEvent(new Event('input')); };
      $('${tab}').click(); ${setup}
      set('tempo', 200);
      if (!$('autoPlay').checked) $('autoPlay').click();
      const sum = $('flagAuto').classList.contains('on');
      const before = new Set([...document.querySelectorAll('#kbd .lh, #kbd .down')]); // lit by an earlier section
      const lit = (sel) => [...document.querySelectorAll(sel)].filter((k) => !before.has(k)).length;
      $('startBtn').click();
      const T = window.__toolshed, S = T.session;
      await sleep(1200);
      T.app.noteOn(100, 90, performance.now()); T.app.noteOff(100); // the player's own: not graded
      let lh = 0, rh = 0;
      while (window.__toolshed.session) {
        lh = Math.max(lh, lit('#kbd .lh')); rh = Math.max(rh, lit('#kbd .down'));
        await sleep(15);
      }
      await sleep(100);
      const g = S.grading;
      const out = {
        sum, lh, rh, summary: $('summary').open, left: lit('#kbd .lh, #kbd .down'),
        tones: [...document.querySelectorAll('#log div')].map((d) => d.className),
        stats: g.mode === 'line' || g.mode === 'run' ? { correct: g.grader.stats.correct, slots: g.grader.stats.slots }
          : { correct: g.run.stats.correct, slots: g.run.stats.slots, lh: g.voicing.stats.correct, held: g.voicing.stats.held, changes: g.voicing.stats.changes },
      };
      $('autoPlay').click();
      out.off = $('flagAuto').classList.contains('on');
      $('tabComping').click(); out.compingOff = !$('autoPlay').checked;
      return out;
    })()`);
    const lines = await run('tabLines', `set('exercise', 'guide-half');`);
    check(lines.sum === true && lines.off === false && lines.compingOff, `Lines auto-play switch, its own: ${JSON.stringify({ ...lines, tones: undefined })}`);
    check(lines.stats.correct === 8 && lines.stats.slots === 8 && lines.tones.length === 8 && lines.tones.every((t) => t === 'good'),
      `Lines auto-play: the guide-tone line, all good: ${JSON.stringify(lines.stats)} ${lines.tones.join(',')}`);
    check(lines.rh === 1 && lines.lh === 0 && lines.left === 0 && !lines.summary, `Lines auto-play lights the line's keys, no summary: ${JSON.stringify({ ...lines, tones: undefined })}`);
    const runs = await run('tabLines', `$('lineRuns').click(); set('exercise', 'run-triads'); set('runNotes', 'eighths'); set('runTurn', 'change'); set('runStart', 'up'); set('runSplit', '62'); set('runTop', '86');`);
    check(runs.sum === true && runs.stats.correct === 32 && runs.stats.slots === 32 && runs.tones.every((t) => t === 'good') && runs.rh === 1 && runs.lh === 0 && runs.left === 0 && !runs.summary,
      `Lines › Runs auto-play: the run alone, all good: ${JSON.stringify({ ...runs, tones: runs.tones.filter((t) => t !== 'good') })}`);
    const tog = await run('tabTogether', `set('exercise', 'run-triads'); set('togetherLh', 'lh-guide-pairs'); set('runNotes', 'eighths'); set('runTurn', 'change'); set('runStart', 'up'); set('runSplit', '62'); set('runTop', '86');`);
    check(tog.sum === true && tog.off === false && tog.compingOff, `Together auto-play switch: ${JSON.stringify({ ...tog, tones: undefined })}`);
    check(tog.stats.correct === 32 && tog.stats.slots === 32 && tog.stats.lh === 4 && tog.stats.changes === 4,
      `Together auto-play: the run and the voicings, all good: ${JSON.stringify(tog.stats)}`);
    check(tog.tones.every((t) => t === 'good') && tog.lh === 2 && tog.rh === 1 && tog.left === 0 && !tog.summary,
      `Together auto-play lights both hands and lets go: ${JSON.stringify({ ...tog, tones: tog.tones.filter((t) => t !== 'good') })}`);
  });

  // Lines · Invented solo: its controls, Auto-play (every note graded right), and playing it back
  await section('solo', async () => {
    const ui = await evaluate(`(async () => {
      const $ = (id) => document.getElementById(id), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      const set = (id, v) => { const el = $(id); el.value = v; el.dispatchEvent(new Event('input')); };
      const S = window.__toolshed.app.settings;
      const out = {};
      set('exercise', 'guide-half');
      out.hiddenOff = $('soloBox').style.display === 'none';
      set('exercise', 'solo-bebop');
      set('soloStyle', 'mix'); // every device on
      out.shown = $('soloBox').style.display !== 'none';
      out.listed = [...$('exercise').options].some((o) => o.value === 'solo-bebop');
      const chips = () => [...document.querySelectorAll('#soloDevices button')];
      out.chips = chips().length;
      out.allOn = chips().every((b) => b.getAttribute('aria-pressed') === 'true');
      chips()[0].click();
      out.offOne = chips()[0].getAttribute('aria-pressed') === 'false' && S.soloMix.enclosure === 0;
      chips()[0].click();
      out.backOn = S.soloMix.enclosure === 0.5 && chips()[0].style.getPropertyValue('--s') === '50%';
      // the mix panel: a slider per device; moving one sets its strength and fills its chip
      $('soloMixBtn').click();
      const sliders = [...document.querySelectorAll('#soloMixRows input')];
      out.panel = !$('soloMixPanel').hidden && sliders.length === 14;
      sliders[0].value = '90'; sliders[0].dispatchEvent(new Event('input', { bubbles: true }));
      out.slider = S.soloMix.enclosure === 0.9 && chips()[0].style.getPropertyValue('--s') === '90%' && sliders[0].nextElementSibling.textContent === '90';
      document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
      out.closes = $('soloMixPanel').hidden;
      const seed = S.soloSeed;
      $('soloNew').click();
      out.newSolo = S.soloSeed !== seed && $('soloNew').querySelector('svg') !== null && !$('soloNew').textContent.trim();
      // the button sits inside the sidebar, on the row with Same / New each chorus
      $('soloBox').closest('details').open = true; // an earlier section may have folded it
      const box = $('soloBox').closest('details').getBoundingClientRect(), btn = $('soloNew').getBoundingClientRect();
      out.fits = btn.right <= box.right + 0.5 && btn.width > 0;
      // a style sets the vocabulary to its own
      set('soloStyle', 'coltrane');
      out.style = S.soloStyle === 'coltrane' && S.soloMix.digital === 0.95 && S.soloMix.enclosure === 0
        && chips().filter((b) => b.getAttribute('aria-pressed') === 'true').length === 7 && $('soloStyleHelp').textContent.includes('Coltrane');
      set('soloStyle', 'mix');
      out.mixBack = Object.values(S.soloMix).every((v) => v > 0);
      return out;
    })()`);
    check(ui.hiddenOff && ui.shown && ui.listed, `solo drill listed under Lines, its box shown only for it: ${JSON.stringify(ui)}`);
    check(ui.chips === 14 && ui.allOn && ui.offOne && ui.backOn && ui.newSolo && ui.fits, `vocabulary toggles and the dice: ${JSON.stringify(ui)}`);
    check(ui.panel && ui.slider && ui.closes, `vocabulary mix sliders: ${JSON.stringify(ui)}`);
    check(ui.style && ui.mixBack, `a style sets its vocabulary: ${JSON.stringify(ui)}`);
    await evaluate(`document.getElementById('soloMixBtn').click()`);
    await shot('solo-box');
    await evaluate(`document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))`);

    const auto = await evaluate(`(async () => {
      const $ = (id) => document.getElementById(id), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      const set = (id, v) => { const el = $(id); el.value = v; el.dispatchEvent(new Event('input')); };
      set('exercise', 'solo-bebop'); set('tempo', 220);
      if (!$('autoPlay').checked) $('autoPlay').click();
      $('startBtn').click();
      const T = window.__toolshed, S = T.session;
      let lit = 0, hint = '';
      while (window.__toolshed.session) {
        lit = Math.max(lit, document.querySelectorAll('#kbd .down').length);
        if (!hint && $('targets').textContent.includes('next:')) hint = $('targets').textContent;
        await sleep(15);
      }
      await sleep(100);
      const g = S.grading;
      $('autoPlay').click();
      return { mode: g.mode, notes: g.solo.firstOf(1), stats: g.grader.stats, lit, hint, summary: $('summary').open,
        tones: [...document.querySelectorAll('#log div')].map((d) => d.className) };
    })()`);
    check(auto.mode === 'solo' && auto.notes > 10 && auto.stats.correct === auto.notes && auto.stats.slots === auto.notes && auto.tones.every((t) => t === 'good'),
      `solo auto-play: every note graded right: ${JSON.stringify({ ...auto, tones: auto.tones.filter((t) => t !== 'good') })}`);
    check(auto.lit >= 1 && auto.lit <= 2 && !auto.summary && /next: .+, /.test(auto.hint), `solo auto-play lights a key (two as a grace note hands over), hints the next note and its role: ${auto.hint}`);

    const play = await evaluate(`(async () => {
      const $ = (id) => document.getElementById(id), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      const set = (id, v) => { const el = $(id); el.value = v; el.dispatchEvent(new Event('input')); };
      set('exercise', 'solo-bebop'); set('tempo', 160);
      $('startBtn').click();
      const T = window.__toolshed, S = T.session, g = S.grading;
      const swing = g.swing, sw = (b) => (Math.abs((b % 1) - 0.5) < 1e-6 ? Math.floor(b) + swing : b);
      // the first four notes: three right, one a half step off
      for (let s = 0; s < 4; s++) {
        const n = g.solo.note(s);
        const at = S.tempoMap.beatToTime(sw(n.beat));
        while (T.heardNow() < at) await sleep(2);
        const m = s === 3 ? n.midi + 1 : n.midi;
        T.app.noteOn(m, 100, performance.now()); setTimeout(() => T.app.noteOff(m), 80);
      }
      await sleep(300);
      const card = $('fbMain').textContent;
      const swingOk = g.swing > 0.6 && g.swing < 2 / 3; // 160 bpm: straighter than a triplet
      while (window.__toolshed.session) await sleep(50);
      return { swingOk, card, summary: $('summary').open, stats: $('sumStats').innerText.replace(/\\n/g, ' | '), first: [...document.querySelectorAll('#log div')].reverse().slice(0, 4).map((d) => d.className),
        para: $('sumText')?.innerText ?? '' };
    })()`);
    check(play.swingOk && JSON.stringify(play.first) === '["good","good","good","bad"]' && /the solo plays/.test(play.card), `playing the solo back: ${JSON.stringify(play)}`);
    check(play.summary && /notes of the solo/.test(play.stats), `solo summary: ${play.stats}`);
    await shot('solo-summary');
    await evaluate(`(() => { const el = document.getElementById('exercise'); document.getElementById('summary').close(); el.value = 'guide-half'; el.dispatchEvent(new Event('input')); })()`);
  });

  // The Monitor tab: chords held are named live, in a key if one is set
  await section('monitor', async () => {
    const r = await evaluate(`(async () => {
      const $ = (id) => document.getElementById(id), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      const app = window.__toolshed.app;
      const pick = (id, v) => { const el = $(id); el.value = v; el.dispatchEvent(new Event('change')); };
      const play = (ns) => ns.forEach((m) => app.noteOn(m, 80, performance.now()));
      const lift = (ns) => ns.forEach((m) => app.noteOff(m));
      const view = () => ({ chord: $('monChord').textContent, sub: $('monSub').textContent, tones: [...$('monTones').children].map((t) => t.textContent),
        alts: [...$('monAlts').querySelectorAll('button')].map((b) => b.textContent), held: $('monitorPane').classList.contains('held') });
      const out = {};
      $('tabMonitor').click();
      pick('monKey', '-1'); app.monitor.setScale('major'); if (!$('monHold').checked) $('monHold').click(); if ($('monRootless').checked) $('monRootless').click(); $('monClear').click();
      out.shown = { pane: getComputedStyle($('monitorPane')).display, chart: getComputedStyle($('chart')).display, start: $('startBtn').offsetParent === null,
        drill: getComputedStyle($('secDrill')).display, side: getComputedStyle($('secMonitor')).display, sel: $('tabMonitor').getAttribute('aria-selected') };
      { const sec = $('secMonitor'), was = sec.open; sec.open = false; await sleep(30);
        out.fold = { tag: sec.tagName, body: sec.offsetHeight < 60 ? 0 : sec.offsetHeight };
        $('collapseAll').click(); await sleep(30); out.fold.all = sec.open; sec.open = was; }
      { const keys = () => [...$('monKeys').querySelectorAll('.mk')];
        const at = (pc) => $('monKeys').querySelector('[data-pc="' + pc + '"]');
        at(3).click(); const eb = { sel: $('monKey').value, lit: keys().filter((k) => k.classList.contains('on')).map((k) => k.textContent), name: $('monKeyName').textContent };
        at(3).click(); const off = { sel: $('monKey').value, lit: keys().filter((k) => k.classList.contains('on')).length, name: $('monKeyName').textContent };
        const w = at(0).getBoundingClientRect(), b = at(1).getBoundingClientRect();
        out.keyPick = { n: keys().length, eb, off, tap: Math.round(w.width) + 'x' + Math.round(w.height), black: Math.round(b.width), on: b.left > w.left && b.right > w.right && b.bottom < w.bottom }; }
      out.idle = view();
      play([50, 53, 57, 60]); out.dm7 = view(); await sleep(400);
      lift([50, 53, 57, 60]); out.hold = view();
      play([48, 52, 55, 58]); lift([58]); await sleep(250); out.partial = view(); lift([48, 52, 55]);
      play([52, 55, 60]); out.inv = view(); await sleep(400); lift([52, 55, 60]);
      play([60, 64]); out.interval = view(); lift([60, 64]);
      play([55, 59, 62, 65, 68, 75]); out.alt = view(); await sleep(400); lift([55, 59, 62, 65, 68, 75]);
      // in C major: numerals, the scale dotted, a secondary dominant flagged outside the key
      pick('monKey', '0');
      out.dots = [...document.querySelectorAll('#kbd .k.tgt')].length;
      play([57, 61, 64, 67]); out.a7 = view(); lift([57, 61, 64, 67]);
      play([52, 55, 59, 62]); out.em7 = view();
      const alt = [...$('monAlts').querySelectorAll('button')].find((b) => /Cmaj9/.test(b.textContent));
      alt?.click(); out.rootless = view(); lift([52, 55, 59, 62]);
      out.hist = [...$('monHist').querySelectorAll('button')].map((b) => b.textContent);
      // Rootless on: the same notes are named for the root they imply, and the history is read again with it
      $('monRootless').click();
      play([52, 55, 59, 62]); out.rlOn = view(); lift([52, 55, 59, 62]);
      out.histRl = [...$('monHist').querySelectorAll('button')].map((b) => b.textContent);
      // ... with the key as the root: a big spread over F, and a two-note shell over C
      pick('monKey', '5'); play([51, 55, 58, 62, 65, 69]); out.overF = view(); lift([51, 55, 58, 62, 65, 69]);
      pick('monKey', '0'); play([52, 58]); out.shell = view(); lift([52, 58]);
      $('monRootless').click();
      // no band here: Start and Space do nothing
      window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space', bubbles: true })); await sleep(50);
      out.session = !!window.__toolshed.session;
      $('monHold').click(); play([60, 64, 67]); lift([60, 64, 67]); out.noHold = view(); $('monHold').click();
      play([45, 57, 61, 64, 67, 71]); await sleep(50); // A13-ish over a low A, left up for the screenshot
      return out;
    })()`);
    await shot('monitor');
    r.back = await evaluate(`(() => {
      const $ = (id) => document.getElementById(id), app = window.__toolshed.app;
      [45, 57, 61, 64, 67, 71].forEach((m) => app.noteOff(m));
      $('tabLines').click();
      const out = { pane: getComputedStyle($('monitorPane')).display, chart: getComputedStyle($('chart')).display, dots: document.querySelectorAll('#kbd .k.tgt').length };
      $('monKey').value = '-1'; $('monKey').dispatchEvent(new Event('change'));
      return out;
    })()`);
    check(r.shown.pane === 'block' && r.shown.chart === 'none' && r.shown.start && r.shown.drill === 'none' && r.shown.side === 'block' && r.shown.sel === 'true',
      `monitor: the tab shows its pane and section, hides the chart, drills and Start: ${JSON.stringify(r.shown)}`);
    check(r.fold.tag === 'DETAILS' && r.fold.body === 0 && r.fold.all === true,
      `monitor: its card folds like the others, to a summary; Open all opens it: ${JSON.stringify(r.fold)}`);
    check(r.keyPick.n === 12 && r.keyPick.eb.sel === '3' && r.keyPick.eb.lit.join() === 'E♭' && r.keyPick.eb.name === 'E♭'
      && r.keyPick.off.sel === '-1' && r.keyPick.off.lit === 0 && r.keyPick.off.name === 'none' && r.keyPick.on && r.keyPick.black >= 22,
      `monitor: the key is picked on a one-octave keyboard (E♭ lights; tapping it again is no key; keys big enough to tap): ${JSON.stringify(r.keyPick)}`);
        check(r.idle.chord === '—' && /Play a chord/.test(r.idle.sub), `monitor: idle: ${JSON.stringify(r.idle)}`);
    check(r.dm7.chord === 'Dm7' && r.dm7.tones.join() === 'DR,F♭3,A5,C♭7' && r.dm7.alts.some((a) => /F6\/D/.test(a)),
      `monitor: D F A C is Dm7, notes named over D, F6/D offered: ${JSON.stringify(r.dm7)}`);
    check(r.hold.chord === 'Dm7' && r.hold.held, `monitor: Hold keeps it up, dimmed: ${JSON.stringify(r.hold)}`);
    check(r.partial.chord === 'C', `monitor: a key let go while others are held is read again: ${JSON.stringify(r.partial)}`);
    check(r.inv.chord === 'C/E', `monitor: an inversion is a slash chord: ${JSON.stringify(r.inv)}`);
    check(r.interval.chord === 'C · E' && r.interval.sub === 'major 3rd', `monitor: two notes name the interval: ${JSON.stringify(r.interval)}`);
    check(r.alt.chord === 'G7♭9♭13', `monitor: G B D F Ab Eb is G7b9b13: ${JSON.stringify(r.alt)}`);
    check(r.dots === 36, `monitor: C major's notes dotted on the piano: ${r.dots}`);
    check(r.a7.chord === 'A7' && /V7\/ii/.test(r.a7.sub) && /outside C major/.test(r.a7.sub), `monitor: A7 in C is V7/ii, outside the key: ${JSON.stringify(r.a7)}`);
    check(r.em7.chord === 'Em7' && /iii7/.test(r.em7.sub), `monitor: Em7 is iii7 in C: ${JSON.stringify(r.em7)}`);
    check(r.rootless.chord === 'Cmaj9' && /rootless/.test(r.rootless.sub) && /Imaj7/.test(r.rootless.sub), `monitor: picking the rootless reading shows it: ${JSON.stringify(r.rootless)}`);
    check(r.hist.length === 3 && /^Dm7/.test(r.hist[0]) && /ii7/.test(r.hist[0]) && /^C\/E/.test(r.hist[1]), `monitor: settled chords line up in the history, read in the key: ${JSON.stringify(r.hist)}`);
    check(r.rlOn.chord === 'Cmaj9' && /rootless/.test(r.rlOn.sub) && r.rlOn.alts.some((a) => /^Em7/.test(a)), `monitor: Rootless names E G B D Cmaj9, Em7 offered: ${JSON.stringify(r.rlOn)}`);
    check(r.overF.chord === 'F13(add11)' && /V7\/IV/.test(r.overF.sub), `monitor: Rootless with a key names a six-note spread over the key: ${JSON.stringify(r.overF)}`);
    check(r.shell.chord === 'C7' && /rootless/.test(r.shell.sub), `monitor: ... and a two-note shell: ${JSON.stringify(r.shell)}`);
    check(r.histRl.length === 3 && r.histRl.every((h) => /^C(?!\/)/.test(h)) && /^CI$/.test(r.histRl[1]), `monitor: Rootless with key C reads the history over C (C/E is just C): ${JSON.stringify(r.histRl)}`);
    check(!r.session, 'monitor: Space starts no band');
    check(r.noHold.chord === '—', `monitor: without Hold, letting go clears it: ${JSON.stringify(r.noHold)}`);
    check(r.back.pane === 'none' && r.back.chart !== 'none' && r.back.dots === 0, `monitor: leaving the tab puts the practice view back: ${JSON.stringify(r.back)}`);
  });

  // The Monitor's scale picker: a family, then a scale in it; the key spelled in it, its parent named, the piano dotted
  await section('monscale', async () => {
    const r = await evaluate(`(async () => {
      const $ = (id) => document.getElementById(id), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      const app = window.__toolshed.app;
      const pick = (id, v) => { const el = $(id); el.value = v; el.dispatchEvent(new Event('change')); };
      const fam = (f) => $('monScale').querySelector('[data-fam="' + f + '"]').click();
      const row = (id) => $('monScale').querySelector('[data-scale="' + id + '"]').click();
      const rows = () => [...$('monScale').querySelectorAll('.ms-row')].map((b) => b.querySelector('.ms-name').textContent);
      const dots = () => [...new Set([...app.keyboard.keys].filter(([, k]) => k.classList.contains('tgt')).map(([m]) => m % 12))].sort((a, b) => a - b).join();
      const out = {};
      $('tabMonitor').click(); $('secMonitor').open = true;
      app.monitor.setScale('major'); pick('monKey', '0');
      out.start = { chips: $('monScale').querySelectorAll('.ms-fam').length, rows: rows().length, on: $('monScale').querySelector('.ms-row.on .ms-name').textContent, dots: dots() };
      fam('melodic');
      out.browse = { rows: rows(), mode: app.settings.monMode, cur: $('monScale').querySelector('.ms-fam.cur').dataset.fam };
      row('altered');
      out.alt = { mode: app.settings.monMode, foot: $('monScaleFoot').textContent, dots: dots(),
        strip: [...$('monScale').querySelectorAll('.ms-row.on .ms-strip i')].map((i) => i.textContent + (i.className ? ':' + i.className : '')) };
      fam('harmonic');
      out.ultra = [...$('monScale').querySelector('[data-scale="ultralocrian"] .ms-strip').children].at(-1).className;
      fam('blues');
      out.blues = { rows: rows(), cur: $('monScale').querySelector('.ms-fam.cur').dataset.fam };
      row('blues-3-6');
      out.b36 = { dots: dots(), foot: $('monScaleFoot').textContent };
      app.noteOn(53, 80, performance.now()); app.noteOn(57, 80, performance.now()); app.noteOn(60, 80, performance.now()); app.noteOn(63, 80, performance.now());
      out.f7 = { chord: $('monChord').textContent, sub: $('monSub').textContent };
      [53, 57, 60, 63].forEach((m) => app.noteOff(m));
      fam('symmetric'); row('half-whole');
      const box = $('monScale').getBoundingClientRect(), aside = document.querySelector('aside').getBoundingClientRect();
      out.fit = { over: $('monScale').scrollWidth - $('monScale').clientWidth, right: Math.round(box.right - aside.right),
        rowsH: [...$('monScale').querySelectorAll('.ms-row')].map((b) => Math.round(b.getBoundingClientRect().height)) };
      await sleep(30);
      return out;
    })()`);
    await shot('monscale');
    r.reload = await evaluate(`(() => {
      const $ = (id) => document.getElementById(id), app = window.__toolshed.app;
      const stored = JSON.parse(localStorage.getItem('toolshed-settings') || '{}').monMode;
      app.monitor.setScale('major'); $('monKey').value = '-1'; $('monKey').dispatchEvent(new Event('change'));
      $('tabLines').click();
      return { stored };
    })()`);
    check(r.start.chips === 8 && r.start.rows === 7 && r.start.on === 'Ionian' && r.start.dots === '0,2,4,5,7,9,11',
      `monscale: eight family chips, Major's seven modes listed, Ionian picked: ${JSON.stringify(r.start)}`);
    check(r.browse.rows.length === 7 && r.browse.rows[6] === 'Altered' && r.browse.mode === 'major' && r.browse.cur === 'major',
      `monscale: a family chip only browses; the scale stays and its family keeps the mark: ${JSON.stringify(r.browse)}`);
    check(r.alt.mode === 'altered' && /C Altered/.test(r.alt.foot) && /mode 7 of D♭ melodic minor/.test(r.alt.foot) && /C D♭ E♭ F♭ G♭ A♭ B♭/.test(r.alt.foot)
      && r.alt.dots === '0,1,3,4,6,8,10' && r.alt.strip.join() === '1,♭2:fl,♭3:fl,♭4:fl,♭5:fl,♭6:fl,♭7:fl',
      `monscale: C altered picked: spelled, its parent named, the summary and the degree strip: ${JSON.stringify(r.alt)}`);
    check(r.ultra === 'dfl', `monscale: a double flat is drawn solid: ${r.ultra}`);
    check(r.blues.rows.join() === 'Blues,Blues + ♮3,Blues + ♮3 ♮6,Gospel · Sunday,Composite blues' && r.blues.cur === 'melodic',
      `monscale: the blues and gospel set: ${JSON.stringify(r.blues)}`);
    check(/C E♭ E F G♭ G A B♭/.test(r.b36.foot) && r.b36.dots === '0,3,4,5,6,7,9,10',
      `monscale: an 8-note scale spelled and dotted: ${JSON.stringify(r.b36)}`);
    check(r.f7.chord === 'F7' && /IV7/.test(r.f7.sub) && !/outside/.test(r.f7.sub), `monscale: F7 in C blues + 3 6 is IV7, in the key: ${JSON.stringify(r.f7)}`);
    check(r.fit.over <= 0 && r.fit.right <= 0 && Math.max(...r.fit.rowsH) <= 40, `monscale: the picker fits the sidebar: ${JSON.stringify(r.fit)}`);
    check(r.reload.stored === 'half-whole', `monscale: the scale is saved: ${JSON.stringify(r.reload)}`);
  });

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
      out.changes = [S.preset, S.tempo, S.choruses, S.feel, $('preset').value, $('tempoVal').value].join();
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
    check(wiz.changes === 'blues,140,2,brazilian,blues,140', `wizard page 2 sets the changes: ${wiz.changes}`);
    check(wiz3.comping === 'Range,Hand span,Show targets,Suggest,Stop & go,Walking bass' && wiz3.walkingOff && wiz3.stopGo && wiz3.next === 'Finish' && wiz3.doneHidden,
      `wizard options for left-hand comping: ${JSON.stringify(wiz3)}`);
    check(wiz4.lines === 'Timing,Grade notes from,Show targets,Walking bass' && wiz4.closed && wiz4.mode === 'lines' && !wiz4.stopGo, `wizard options for lines: ${JSON.stringify(wiz4)}`);
    check(wiz4.folded && !wiz4.started && wiz4.saved === 0 && wiz4.msg === 'Ready', `wizard Finish folds the sidebar and doesn't start: ${JSON.stringify(wiz4)}`);
  });

  // Lessons: the course sets the sidebar up for a lesson; the routine's calendar, its editor, the timer, and a graded result
  await section('lessons', async () => {
    const r = await evaluate(`(async () => {
      const $ = (id) => document.getElementById(id), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      const T = window.__toolshed, S = T.app.settings, P = T.app.lessons, out = {};
      localStorage.removeItem('toolshed-lessons'); P.progress = {};
      $('lessonsBtn').click();
      out.open = $('lessons').open;
      $('lessons').querySelector('[data-view=week]').click();
      out.days = document.querySelectorAll('#lessonsBody .cal-day').length;
      out.today = document.querySelectorAll('#lessonsBody .cal-day.today').length;
      // edit: add a block to Sunday, set it to free practice, 25 minutes
      document.querySelector('#lessonsBody [data-act=edit]').click();
      out.editing = !!document.querySelector('#lessonsBody .cal.editing');
      const before = P.routine.days[6].blocks.length;
      document.querySelector('#lessonsBody [data-act=add][data-day="6"]').click();
      const b = P.routine.days[6].blocks.at(-1);
      const what = document.querySelector('#lessonsBody select[data-act=what][data-id="' + b.id + '"]');
      what.value = 'free'; what.dispatchEvent(new Event('change', { bubbles: true }));
      const mins = document.querySelector('#lessonsBody input[data-act=mins][data-id="' + b.id + '"]');
      mins.value = '25'; mins.dispatchEvent(new Event('change', { bubbles: true }));
      out.added = P.routine.days[6].blocks.length === before + 1 && P.routine.days[6].blocks.at(-1).what === 'free' && P.routine.days[6].blocks.at(-1).minutes === 25;
      out.stored = JSON.parse(localStorage.getItem('toolshed-routine')).days[6].blocks.length === before + 1;
      document.querySelector('#lessonsBody [data-act=del][data-id="' + b.id + '"]').click();
      document.querySelector('#lessonsBody [data-act=edit]').click();
      // course: Practice a comping lesson
      $('lessons').querySelector('[data-view=course]').click();
      out.lessons = document.querySelectorAll('#lessonsBody .lesson').length;
      document.querySelector('#lessonsBody [data-act=golesson][data-id=l4-rhythm]').click();
      out.comp = [S.mode, S.compHands, S.exercise, S.preset, S.key, S.tempo, S.choruses, $('exercise').value].join();
      out.bar = !$('lessonBar').hidden && $('lessonBarTitle').textContent === 'Rhythm changes' && /^2[45]:\\d\\d$/.test($('lessonBarTime').textContent);
      out.closed = !$('lessons').open;
      // a together lesson
      P.open('course');
      document.querySelector('#lessonsBody [data-act=golesson][data-id=l5-together-thirds]').click();
      out.together = [S.mode, S.exercise, S.togetherLh, S.tempo].join();
      // the first lesson, played to the end at full marks? just check it's recorded: play nothing, 0%
      P.open('course');
      document.querySelector('#lessonsBody [data-act=golesson][data-id=l1-guide-slow]').click();
      out.lines = [S.mode, S.exercise, S.preset, S.key, S.tempo, S.hints].join();
      $('choruses').value = '1'; $('choruses').dispatchEvent(new Event('input'));
      $('tempo').value = '240'; $('tempo').dispatchEvent(new Event('input'));
      $('startBtn').click();
      while (T.session) await sleep(50);
      out.summary = $('summary').open;
      await sleep(10);
      out.result = $('sumText').querySelector('.lesson-result')?.textContent ?? '';
      out.tries = P.progress['l1-guide-slow']?.tries;
      $('summary').close();
      // mark passed by hand: next moves on
      P.open('course');
      document.querySelector('#lessonsBody [data-act=pass][data-id=l1-guide-slow]').click();
      out.next = document.querySelector('#lessonsBody .lesson.next b').textContent;
      $('lessonsClose').click();
      $('lessonBarEnd').click();
      out.barGone = $('lessonBar').hidden;
      localStorage.removeItem('toolshed-lessons'); P.progress = {};
      return out;
    })()`);
    await shot('lessons');
    check(r.open && r.days === 7 && r.today === 1, `routine shows the week with today marked: ${JSON.stringify(r)}`);
    check(r.editing && r.added && r.stored, `routine editor adds and stores a block: ${JSON.stringify(r)}`);
    check(r.lessons > 15 && r.closed && r.bar, `a lesson closes the dialog and starts the timer: ${JSON.stringify(r)}`);
    check(r.comp === 'comping,left,lh-rootless-4,rhythm-a,Bb,100,2,lh-rootless-4', `comping lesson sets up the sidebar: ${r.comp}`);
    check(r.together === 'together,run-thirds,lh-shells-3,80', `together lesson sets both hands: ${r.together}`);
    check(r.lines === 'lines,guide-half,251-long,C,60,true', `lines lesson sets up: ${r.lines}`);
    check(r.summary && /Lesson: Guide tones, slowly · 0%/.test(r.result) && r.tries === 1, `a graded run counts for the lesson: ${r.result} (${r.tries})`);
    check(r.next === 'Guide tones at 80' && r.barGone, `marking passed moves Next on; ✕ ends the timer: ${JSON.stringify(r)}`);

    // the course view: levels in the rail, Up next and Review picks, a level jump
    const c = await evaluate(`(async () => {
      const P = window.__toolshed.app.lessons, out = {};
      P.progress = { 'l1-guide-slow': { best: 86, tries: 3, passed: true, last: '2026-01-01' }, 'l1-guide-80': { best: 71, tries: 2, passed: false, last: '2026-01-02' } };
      P.open('course');
      const q = (s) => document.querySelectorAll('#lessonsBody ' + s);
      out.levels = q('.cr-level').length;
      out.current = q('.cr-level.current .cr-name')[0]?.firstChild.textContent.trim();
      out.next = q('.cr-pick.next .cr-pick-title')[0]?.textContent;
      out.review = q('.cr-pick.review .cr-pick-title')[0]?.textContent;
      out.chips = q('.lesson.next .ls-chip').length;
      q('[data-act=level][data-level="4"]')[0].click();
      return out;
    })()`);
    await new Promise((res) => setTimeout(res, 400));
    await shot('lessons-course');
    await evaluate(`document.getElementById('lessons').close(); window.__toolshed.app.lessons.progress = {}; localStorage.removeItem('toolshed-lessons')`);
    check(c.levels === 5 && c.current === 'First steps' && c.next === 'Guide tones at 80' && c.review === 'Guide tones, slowly' && c.chips >= 4,
      `course view: level rail, Up next and Review: ${JSON.stringify(c)}`);
  });

  check(errors.length === 0, `no page errors${errors.length ? ': ' + errors.join('; ') : ''}`);
  console.log(`${failed ? 'FAILED' : 'passed'} (${ENGINE}): ${passed} ok${failed ? ', some failed (above)' : ''} · sections: ${ran.join(', ')}`);
  await closeDriver();
} catch (e) {
  console.error(e);
  failed = true;
} finally {
  if (chrome) {
    const exited = new Promise((r) => chrome.once('exit', r));
    chrome.kill();
    await Promise.race([exited, sleep(3000)]);
  }
  await webkit?.close();
  fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
process.exit(failed ? 1 : 0);
