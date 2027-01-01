// Browser smoke test: drives headless Chrome over the DevTools protocol, plays a scripted line
// into a session and checks the grading. Usage: npm run dev (in another terminal), then npm run smoke.
//   SMOKE_ONLY=lines,ui    run only these sections (names in SECTIONS below)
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
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'driller-smoke-'));
const chrome = ENGINE !== 'chrome' ? null : spawn(CHROME, ['--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`,
  '--autoplay-policy=no-user-gesture-required', '--window-size=1440,1000', '--no-first-run', '--mute-audio', URL_], { stdio: 'ignore' });
let webkit = null; // the Playwright browser, on SMOKE_ENGINE=webkit
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const SECTIONS = ['lines', 'play', 'ui', 'header', 'songpop', 'tempopill', 'metronome', 'range', 'sections', 'leadsound', 'bandwalk', 'sidefold', 'repeats', 'layout', 'sidecard', 'pianowidth', 'phone', 'feel', 'drums', 'tap', 'progressions', 'ireal', 'irealpaste', 'irealmain', 'stdlist', 'keys', 'comping', 'report', 'stopgo', 'pause', 'hover', 'touch', 'hoverrepeat', 'stacks', 'bandrhythm', 'autoplay', 'octave', 'rhythms', 'midiout', 'bridge', 'tips', 'practice', 'tension', 'reharm', 'together', 'togethersolo', 'pagestill', 'lineruns', 'autolines', 'solo', 'realsolo', 'stitchalign', 'stitches', 'locks', 'breaths', 'wjdsolo', 'solofilter', 'licks', 'score', 'startat', 'stepper', 'rootmark', 'charts', 'halfbeat', 'form', 'levels', 'rules', 'graded', 'strictness', 'rootok', 'voicings', 'mu', 'presetcopy', 'glance', 'shapes', 'forms', 'why', 'onechord', 'etudes', 'sowhat', 'upper', 'monitor', 'monstaff', 'scalefinder', 'monscale', 'chordscales', 'think', 'thinkcomp', 'songpath', 'lessons', 'instrument', 'walking', 'fretboard', 'tuner', 'fretpitch', 'fretsame', 'walktab', 'walkneck', 'walkstop', 'walkcard', 'folds', 'reorder', 'clickplay'];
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
  let evaluate, shot, closeDriver, hover, drag; // hover(x, y): a real mouse move, so CSS :hover applies; drag(x, y, toY): a real press, moves, release
  let resize; // resize(w, h): the page's viewport, as a phone's; resize() puts the desktop's back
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
    hover = (x, y) => send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
    drag = async (x, y, toY, held) => { // held(): looked at before the release
      const m = (type, yy, buttons) => send('Input.dispatchMouseEvent', { type, x, y: yy, button: 'left', buttons, clickCount: 1 });
      await m('mouseMoved', y, 0); await m('mousePressed', y, 1);
      for (let i = 1; i <= 12; i++) { await m('mouseMoved', y + ((toY - y) * i) / 12, 1); await new Promise((r) => setTimeout(r, 16)); }
      const r = held && (await held());
      await m('mouseReleased', toY, 0);
      return r;
    };
    resize = (w, h) => w ? send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 2, mobile: false }) : send('Emulation.clearDeviceMetricsOverride');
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
    hover = (x, y) => page.mouse.move(x, y);
    drag = async (x, y, toY, held) => { await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x, toY, { steps: 12 }); const r = held && (await held()); await page.mouse.up(); return r; };
    resize = (w, h) => page.setViewportSize(w ? { width: w, height: h } : { width: 1440, height: 1000 });
  }
  await sleep(1500);
  // the sidebar eases between its folded and open widths: off here, so a section measures it settled
  await evaluate(`document.head.insertAdjacentHTML('beforeend', '<style>.layout, aside { transition: none !important; }</style>')`);
  // the app's own eased moves (the tempo pill's width) off, so a size is read as it ends; the tempopill section turns them on to check
  await evaluate(`document.documentElement.classList.add('reduce-motion')`);

  // Every section starts from the same state (built-in ii–V–I in C, 120 bpm, swing, 1 chorus, Lines),
  // so any of them can run alone. Sections that need more set it themselves.
  await evaluate(`window.__smokeBase = () => {
    const $ = (id) => document.getElementById(id);
    const set = (id, v) => { const el = $(id); el.value = v; el.dispatchEvent(new Event('input')); };
    for (const d of ['summary', 'settingsDlg', 'builder', 'lessons', 'voicer', 'rulesDlg', 'gradedDlg']) if ($(d).open) $(d).close();
    if (window.__driller.session) window.__driller.app.stop(false); // a running session folds the sidebar
    if (document.body.classList.contains('side-folded')) $('sideFold').click(); // the sidebar shown whole
    window.__driller.app.setInstrument('piano'); // every section but instrument's is on the piano
    window.__driller.app.settings.instTabs = {}; // each instrument opens on its home
    if (window.__driller.app.settings.chartThink) $('thinkBtn').click(); // no Think tags under the chords
    window.__driller.app.settings.thinkDial = 'mine';
    window.__driller.app.settings.walkDrill = 'walk-135a'; window.__driller.app.lastWalk.clear(); window.__driller.app.walkGroup = null; // each kind of walking drill on its first
    // Auto-play (on by default, every tab) off: a section that wants the app to play turns it on
    Object.assign(window.__driller.app.settings, { autoWalk: false, autoLines: false, autoTogether: false });
    Object.assign(window.__driller.app.settings, { compLo: 46, compHi: 72, wideLo: 45, wideHi: 84 }); // the ranges at their defaults, whatever a last run saved
    window.__driller.app.setLoop(null);
    Object.assign(window.__driller.app.settings, { customKey: '', customPlay: 'default' }); // the scratch chart as written (keys leaves it in all keys)
    if ($('stopGo').checked) $('stopGo').click();
    if ($('autoPlay').checked) $('autoPlay').click();
    if ($('autoOctave').checked) $('autoOctave').click();
    if ($('tensionOver').checked) { $('tensionOver').checked = false; $('tensionOver').dispatchEvent(new Event('change')); }
    if ($('tension').checked) { $('tension').checked = false; $('tension').dispatchEvent(new Event('change')); }
    set('approach', 'off'); set('tensionAlt', 'alt'); set('tensionAt', 'half'); set('tensionWhich', 'resolving');
    for (const id of ['secondary', 'minorIv', 'sus']) if ($(id).checked) { $(id).checked = false; $(id).dispatchEvent(new Event('change')); }
    set('domSub', 'off');
    window.__driller.app.midiOut.port = null;
    window.__driller.app.settings.formPicks = {}; // no A/B picks on any progression
    window.__driller.app.settings.strictness = {}; // every drill Strict
    window.__driller.app.settings.ruleModes = {}; // every rule on the dial
    if (!$('midiOutMine').checked) $('midiOutMine').click();
    if (!$('midiOutAuto').checked) $('midiOutAuto').click();
    if ($('shapesBtn').getAttribute('aria-pressed') === 'false') $('shapesBtn').click();
    if (!window.__driller.app.settings.chartScales) $('scalesBtn').click(); // each chord's scale under it
    if ($('rangeBtn').getAttribute('aria-pressed') === 'true') $('rangeBtn').click(); // no range handles on the piano
    $('tabTogether').click(); $('lineRuns').click(); // Together opens on Runs
    $('tabComping').click(); $('handLeft').click(); // Comping opens on the left hand, on its defaults
    set('exercise', 'lh-guide-pairs'); set('handSpan', '14');
    window.__driller.app.settings.soloReal = { ...window.__driller.stitchDefaults }; // the solo's real-bar style, as new
    window.__driller.app.settings.soloLocks = null; // no piece locked
    window.__driller.app.settings.soloTake = 'solo'; // a chart with its own WJD solo plays it
    $('tabLines').click(); $('lineTargets').click(); // Lines opens on Targets
    window.__driller.app.settings.drums = { swing: 'sticks', brazilian: 'bossa' }; window.__driller.app.settings.drumSwing = 2 / 3; $('drumSwing').value = String(2 / 3);
    set('preset', '251-long'); set('key', 'C'); set('tempo', 120); set('choruses', '1'); set('feel', 'swing'); set('spaceKey', 'pause');
    if ($('walking').checked) $('walking').click(); // the two-feel bass: what the sections were written for (walking is the app's default)
    window.__driller.freezeSolo(); // the solo made from these, as if the dice had just been rolled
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
      const T = window.__driller, S = T.session, sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      const plan = [65, 72, 71, 65, 71, 62, 71, null];
      for (let s = 0; s < plan.length; s++) {
        const target = S.tempoMap.beatToTime(s * 2) + (s % 2 ? 0.02 : -0.015);
        while (T.heardNow() < target) await sleep(2);
        if (plan[s] !== null) { T.app.noteOn(plan[s], 100, performance.now()); setTimeout(() => T.app.noteOff(plan[s]), 300); }
      }
      while (window.__driller.session) await sleep(50);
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

  // Play: the full band over the changes, nothing graded; only Changes and Time (no Stop & go) in the sidebar
  await section('play', async () => {
    // the custom chart's text and the chord editor as they were: put back at the end (the sections after it read them)
    await evaluate(`window.__playKeep = { custom: window.__driller.app.settings.customChart, key: window.__driller.app.settings.customKey, editor: document.getElementById('chartEditor').hidden }`);
    const r = await evaluate(`(async () => {
      const $ = (id) => document.getElementById(id), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      const T = window.__driller, app = T.app, out = {};
      const shown = (id) => $(id).offsetParent !== null && getComputedStyle($(id)).display !== 'none';
      $('tabPlay').click();
      out.ui = { body: document.body.classList.contains('play'), sel: $('tabPlay').getAttribute('aria-selected'), first: $('tabPlay') === document.querySelector('header .tabs .tab'),
        time: shown('secTime'), drill: shown('secDrill'), reharm: shown('secTension'), auto: shown('secAuto'), stopGo: shown('stopGoRow'),
        autoOnRow: getComputedStyle($('autoPlayRow')).display !== 'none', rhythmRow: getComputedStyle($('autoRhythmRow')).display !== 'none', rhythmLbl: $('autoRhythmSub').textContent,
        feedback: shown('fbMain'), scales: !$('scalesBtn').hidden, shapes: !$('shapesBtn').hidden, graded: !$('gradedStrip').hidden, chord: shown('nowChord'),
        scaleLabels: document.querySelectorAll('#chart button.sc').length,
        piano: shown('kbd') || getComputedStyle(document.querySelector('.piano-card')).display !== 'none',
        accent: getComputedStyle(document.body).getPropertyValue('--accent').trim(),
        chordH: Math.round(document.querySelector('.chordbox').getBoundingClientRect().height), range: shown('rangeCtl') };
      app.setInstrument('bass4'); app.setMode('play'); out.neck = shown('fret') || getComputedStyle(document.querySelector('.piano-card')).display !== 'none'; app.setInstrument('piano'); app.setMode('play');
      $('scalesBtn').click(); out.scalesOff = document.querySelectorAll('#chart button.sc').length; $('scalesBtn').click();
      out.scalesOn = document.querySelectorAll('#chart button.sc').length;
      app.stepBy(1); await sleep(20);
      out.step = { chord: $('nowChord').textContent, lit: document.querySelectorAll('#kbd .k.tgt').length };
      if ($('autoPlay').checked === false) $('autoPlay').click(); // Auto-play left on in Comping: Play never auto-plays
      $('tabPlay').click();
      const walkWas = $('walking').checked;
      if (!walkWas) $('walking').click(); // Walking bass on: the band's bass walks the Mixed patterns
      $('startBtn').click();
      const S = T.session;
      out.session = { free: S.grading.mode, auto: !!S.cfg.autoPlay };
      out.band = { lanes: S.lanes.length, piano: S.lanes.some((l) => l.band && !l.bass), walk: S.lanes.some((l) => l.band && l.bass), drill: S.cfg.exerciseId };
      while (T.heardNow() < S.tempoMap.beatToTime(2)) await sleep(5);
      out.band.heard = S.lanes.map((l) => l.queue.length + (l.bass ? 'b' : 'p')).join();
      while (T.heardNow() < S.tempoMap.beatToTime(1)) await sleep(5);
      out.notes = S.noteOn(62, performance.now()).length; app.noteOn(62, 90, performance.now()); app.noteOff(62);
      while (window.__driller.session) await sleep(50);
      out.summary = $('summary').open; out.log = $('log').children.length;
      if ($('walking').checked !== walkWas) $('walking').click();
      $('tabComping').click(); $('autoPlay').click(); $('tabPlay').click();
      return out;
    })()`);
    const u = r.ui;
    check(u.body && u.sel === 'true' && u.first, 'play: the Play tab is first and opens: ' + JSON.stringify(u));
    check(u.time && !u.drill && !u.reharm && !u.stopGo && u.auto && !u.autoOnRow && u.rhythmRow && u.rhythmLbl === 'Piano Rhythm', 'play: Feel, and the Auto-play card with only the piano\'s rhythm; no Drill, Reharm or Stop & go: ' + JSON.stringify(u));
    check(u.accent === '#ff85aa', 'play: its own colour, rose: ' + u.accent);
    check(!u.piano && !r.neck, 'play: no piano or neck: ' + u.piano + ' ' + r.neck);
    check(u.chordH > 0 && u.chordH < 200 && !u.range, 'play: a compact Chord card, no Range control ("all notes"): ' + u.chordH + ' ' + u.range);
    check(!u.feedback && u.scales && !u.shapes && !u.graded && u.chord, 'play: the chord card and the Scales switch, no feedback, shapes or graded strip: ' + JSON.stringify(u));
    check(u.scaleLabels > 0 && r.scalesOff === 0 && r.scalesOn === u.scaleLabels, 'play: Scales switches each chord\'s scale on and off: ' + [u.scaleLabels, r.scalesOff, r.scalesOn]);
    check(r.step.chord.startsWith('Dm') && r.step.lit >= 3, 'play: the stepper shows the chord and lights its tones: ' + JSON.stringify(r.step));
    check(r.session.free === 'free' && !r.session.auto && r.notes === 0, 'play: the band plays, nothing graded, no Auto-play: ' + JSON.stringify(r.session) + ' ' + r.notes);
    check(r.band.lanes === 2 && r.band.piano && r.band.walk, 'play: the band\'s own piano, and with Walking bass its walking line: ' + JSON.stringify(r.band));
    check(!r.summary && r.log === 0, 'play: no summary or log at the end: ' + r.summary + ' ' + r.log);
    await shot('play');
    const fill = await evaluate(`(async () => {
      const $ = (id) => document.getElementById(id), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      const set = (id, v) => { const el = $(id); el.value = v; el.dispatchEvent(new Event('input')); };
      scrollTo(0, 0); // measured on the page as it opens, not scrolled by an earlier section
      set('preset', 'custom'); set('chartText', Array(16).fill('| Dm7 | G7 | Cmaj7 | Cmaj7 |').join(' ')); await sleep(200);
      const ch = $('chart'), r = ch.getBoundingClientRect();
      const last = document.querySelector('main > .now').getBoundingClientRect(); // the progression on top: it takes what the Chord card under it leaves
      const out = { bottom: Math.round(last.bottom), screen: innerHeight, scrolls: ch.scrollHeight > ch.clientHeight, h: Math.round(r.height) };
      set('preset', '251-long');
      return out;
    })()`);
    check(fill.scrolls && fill.bottom > fill.screen - 40 && fill.bottom <= fill.screen, 'play: a long chart takes the room the Chord card under it leaves, down to the bottom of the screen: ' + JSON.stringify(fill));
    // a phone: the Changes row wraps, nothing off the card; the iReal Pro dialog fits the screen and scrolls
    await resize(390, 760); await new Promise((r) => setTimeout(r, 300));
    const ph = await evaluate(`(async () => {
      const $ = (id) => document.getElementById(id), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      ($('songLine').offsetParent ? $('songLine') : document.querySelector('.now-song .hs-song')).click(); await sleep(100);
      const pop = $('songPop').getBoundingClientRect();
      const btns = [...$('songPop').querySelectorAll('.preset-row button')].filter((b) => b.offsetParent !== null).map((b) => b.getBoundingClientRect());
      const out = { open: !$('songPop').hidden, inside: btns.length > 0 && btns.every((b) => b.right <= pop.right - 4 && b.left >= pop.left) };
      { const ch = $('chart'), cols = getComputedStyle(ch).gridTemplateColumns.split(' ').length;
        out.chart = { cols, fits: ch.scrollWidth <= ch.clientWidth + 1 }; }
      $('irealBtn').click(); await sleep(100);
      const d = $('irealDlg'), db = d.getBoundingClientRect();
      out.dlg = { open: d.open, fits: db.bottom <= innerHeight && db.top >= 0, scrolls: getComputedStyle(d).overflowY };
      d.close();
      return out;
    })()`);
    // the magnifier: bars a repeat sign joins (one chord held over %) can't keep the grid four wide; their bar lines on
    // the grid's, a repeat sign's wider border allowed for; a time signature clear of the chord after it
    const LAYOUT = `(() => {
      const $ = (id) => document.getElementById(id), ch = $('chart');
      const tiles = [...ch.querySelectorAll('.bar')], rect = (e) => e.getBoundingClientRect();
      const edges = tiles.map((b) => rect(b).right);
      const lines = tiles.flatMap((b) => [...b.querySelectorAll(':scope > .rep-line')].map((l) => rect(l).right));
      const off = lines.map((x) => Math.min(...edges.map((e) => Math.abs(e - x)))).filter((d) => d > 1.5).map(Math.round);
      const ts = tiles.filter((b) => b.querySelector(':scope > em.ts')).map((b) => Math.round(rect(b.querySelector('.chords > span')).left - rect(b.querySelector(':scope > em.ts')).right));
      return { tracks: getComputedStyle(ch).gridTemplateColumns.split(' ').length, fits: ch.scrollWidth <= ch.clientWidth + 1,
        maxBars: Math.max(...tiles.map((b) => b.querySelectorAll(':scope > .rep-line').length + 1)), off, ts,
        noPan: (ch.scrollLeft = 40, ch.scrollLeft === 0 && getComputedStyle(ch).overflowX === 'hidden') };
    })()`;
    const zoom = await evaluate(`(async () => {
      const $ = (id) => document.getElementById(id), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      const set = (id, v) => { const el = $(id); el.value = v; el.dispatchEvent(new Event('input')); };
      set('preset', 'custom'); set('chartText', '|: C7sus | % | % | % | Gbmaj7#11 | % | C7sus | % :| 3/4 F Bb | Eb F | Db Eb | F G | 4/4 C7sus | % | % | % | Gbmaj7#11 | % | C7sus | % |'); await sleep(150);
      const big0 = window.__driller.app.settings.chartBig, out = {};
      for (const big of [false, true]) { if (window.__driller.app.settings.chartBig !== big) $('zoomBtn').click(); await sleep(150); out[big ? 'big' : 'small'] = ${LAYOUT}; }
      if (window.__driller.app.settings.chartBig !== big0) $('zoomBtn').click();
      return out;
    })()`);
    await resize(); await new Promise((r) => setTimeout(r, 300));
    zoom.desk = await evaluate(LAYOUT);
    await resize(390, 760); await new Promise((r) => setTimeout(r, 300));
    await evaluate(`(() => { const el = document.getElementById('preset'); el.value = '251-long'; el.dispatchEvent(new Event('input')); })()`);
    check(zoom.small.tracks === 4 && zoom.big.tracks === 2 && zoom.big.maxBars <= 2 && zoom.big.fits && zoom.small.fits, 'play: on a phone the magnifier takes a chart with % bars from four to a row to two, none held over a row: ' + JSON.stringify(zoom));
    check(zoom.small.noPan && zoom.big.noPan && zoom.desk.noPan, 'play: the progression scrolls up and down only, never sideways: ' + JSON.stringify([zoom.small.noPan, zoom.big.noPan, zoom.desk.noPan]));
    for (const k of ['small', 'big', 'desk']) check(!zoom[k].off.length && zoom[k].ts.length === 2 && zoom[k].ts.every((g) => g >= 1), `play: ${k}: joined bars' lines on the grid's, the time signatures clear of their chords: ` + JSON.stringify(zoom[k]));
    await evaluate(`(() => { const set = (id, v) => { const el = document.getElementById(id); el.value = v; el.dispatchEvent(new Event('input')); }; set('preset', 'custom'); set('chartText', '| Am7b5 | D7b9 | Gm7 | Gm7 | Cm7 | F7 | Bbmaj7 | Ebmaj7 | Am7b5 | D7alt | Gm6 | Gm6 |'); window.__driller.app.showSongPop(false); })()`);
    await new Promise((r) => setTimeout(r, 300)); await shot('play-phone');
    await evaluate(`(() => { const el = document.getElementById('preset'); el.value = '251-long'; el.dispatchEvent(new Event('input')); })()`);
    await resize(); await new Promise((r) => setTimeout(r, 300));
    check(ph.chart.cols === 4 && ph.chart.fits, 'play: on a phone, four bars to a row, none spilling over: ' + JSON.stringify(ph.chart));
    check(ph.open && ph.inside, 'play: on a phone the Changes buttons stay on the card: ' + JSON.stringify(ph));
    check(ph.dlg.open && ph.dlg.fits && ph.dlg.scrolls === 'auto', 'play: on a phone the iReal Pro dialog fits the screen and scrolls: ' + JSON.stringify(ph.dlg));
    await evaluate(`(() => {
      const $ = (id) => document.getElementById(id), k = window.__playKeep, app = window.__driller.app;
      const set = (id, v) => { const el = $(id); el.value = v; el.dispatchEvent(new Event('input')); };
      set('preset', 'custom'); set('chartText', k.custom); app.settings.customKey = k.key; set('preset', '251-long');
      if ($('chartEditor').hidden !== k.editor) $('editChords').click();
      app.showSongPop(false);
    })()`);
  });

  // Tabs, mixer and settings
  await section('ui', async () => {
    const ui = await evaluate(`(async () => {
      const $ = (id) => document.getElementById(id), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      $('summary').close();
      const opts = () => [...$('exercise').options].map((o) => o.value).join(',');
      $('tabComping').click();
      const comping = { body: document.body.classList.contains('comping'), drills: opts(), noTiming: !$('tolRow') && !$('tol') && !$('wizTol') }; // Timing is gone: fixed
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
      const wideRange = { preset: [window.__driller.app.settings.wideLo, window.__driller.app.settings.wideHi].join('-'), help: $('splitHelp').textContent };
      set('compRange', 'custom'); set('compLo', '60'); set('compHi', '62'); // too narrow: two octaves at least
      wideRange.fixed = [$('compLo').value, $('compHi').value].join('-');
      wideRange.lhKept = [window.__driller.app.settings.compLo, window.__driller.app.settings.compHi].join('-');
      set('compRange', 'full');
      const wide = { rangeShown: $('compRangeRow').style.display !== 'none' && /–/.test($('rangeVal').textContent), wideOpts, wideRange, drills: opts(), selected: $('handWide').getAttribute('aria-selected'), help: $('splitHelp').textContent };
      $('handLeft').click();
      const backToLeft = $('compRangeRow').style.display !== 'none' && $('settingsDlg').contains($('handSpan')) && $('handSpan').value === '14' && $('exercise').value === 'lh-guide-pairs';
      $('handWide').click(); const remembered = $('exercise').value; $('handLeft').click();
      $('tabLines').click();
      return { range, wide, backToLeft, remembered, comping, lines, mixOpen, mixClosed, dlgOpen, calInside, dlgClosed: !$('settingsDlg').open };
    })()`);
    check(ui.comping.body && ui.comping.drills === 'lh-guide-pairs,lh-shells-2,lh-shells-3,lh-rootless-4,lh-rootless-alt,lh-quartal,lh-corea,lh-neo-soul' && ui.comping.noTiming, `Comping tab: ${JSON.stringify(ui.comping)}`);
    check(!ui.lines.body && ui.lines.drills === 'guide-half,guide-quarter,chord-quarter', `Lines tab: ${JSON.stringify(ui.lines)}`);
    check(ui.wide.wideOpts === 'full,c3-c6,a2-a5,c3-a5,custom' && ui.wide.wideRange.preset === '48-81' && ui.wide.wideRange.help.includes('between C3 and A5')
      && ui.wide.wideRange.fixed === '38-62' && ui.wide.wideRange.lhKept === '46-72', `Two hands range: ${JSON.stringify(ui.wide.wideRange)} ${ui.wide.wideOpts}`);
    check(ui.wide.rangeShown && ui.wide.selected === 'true' && ui.wide.drills === 'wide-drop2,wide-drop2-inv,wide-drop2-scale,wide-basie,wide-shells,wide-spread,wide-shell-4ths,wide-so-what,wide-so-what-scale,wide-so-what-inv,wide-fourths-scale,wide-herbie,wide-bossa,wide-six,wide-upper,wide-upper-thirds,wide-neo-soul'
      && ui.wide.help.includes('A2') && ui.backToLeft && ui.remembered === 'wide-upper',
      `Two hands sub-tab: ${JSON.stringify(ui.wide)} back=${ui.backToLeft} remembered=${ui.remembered}`);
    check(ui.mixOpen && ui.mixClosed, 'mixer opens and closes on an outside click');
    check(ui.dlgOpen && ui.calInside && ui.dlgClosed, 'settings dialog holds MIDI + latency, opens and closes');
    check(ui.range.customShown && ui.range.fixed === '48-62' && ui.range.dimmed > 30 && ui.range.hidden && ui.range.help.includes('between C3 and G4'),
      `comping range picker: ${JSON.stringify(ui.range)}`);

  });

  // The mixer's melody sound: a voice button saves its pick (one pressed), plays a lick in it, and Auto-play's line asks
  // for it; the reverb slider sets the melody's send (eased: dry at 0)
  await section('leadsound', async () => {
    const r = await evaluate(`(async () => {
      const $ = (id) => document.getElementById(id), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      const T = window.__driller, A = T.app.audio, S = T.app.settings, heard = [];
      const real = A.lead.bind(A);
      A.lead = (voice, ...rest) => { heard.push(voice); return real(voice, ...rest); };
      $('mixBtn').click(); await sleep(50);
      const names = [...$('leadVoice').querySelectorAll('button')].map((b) => b.textContent).join(',');
      $('leadVoice').querySelector('[data-voice=tenor]').click(); await sleep(50);
      const out = { names, saved: S.leadVoice, pressed: [...$('leadVoice').querySelectorAll('[aria-pressed=true]')].map((b) => b.dataset.voice).join(),
        lick: heard.length >= 8 && heard.every((v) => v === 'tenor'), cfg: T.session ? null : 'none' };
      const slide = (v) => { $('vLeadVerb').value = String(v); $('vLeadVerb').dispatchEvent(new Event('input')); };
      slide(0); await sleep(150); out.dry = [S.vLeadVerb, +A.leadVerb.gain.value.toFixed(3)];
      slide(0.5); await sleep(150); out.wet = [S.vLeadVerb, +A.leadVerb.gain.value.toFixed(3)];
      out.saved2 = JSON.parse(localStorage.getItem('driller-settings') || '{}').vLeadVerb;
      // Trumpet: its recordings load, then the pick's lick plays them (not the synth)
      const realS = A.sampledTrumpet.bind(A); let sampled = 0;
      A.sampledTrumpet = (...a) => { const ok = realS(...a); if (ok) sampled++; return ok; };
      heard.length = 0;
      $('leadVoice').querySelector('[data-voice=trumpet]').click();
      for (let i = 0; i < 150 && heard.length < 8; i++) await sleep(40);
      out.trumpet = { heard: heard.length, sampled, credit: A.leadCredit };
      A.sampledTrumpet = realS;
      $('leadVoice').querySelector('[data-voice=piano]').click(); slide(0.25);
      A.lead = real;
      document.body.click(); await sleep(50);
      return out;
    })()`);
    check(r.names === 'Piano,Tenor,Trumpet,Flute' && r.saved === 'tenor' && r.pressed === 'tenor' && r.lick, `melody voice: buttons, saved, one pressed, a lick in it: ${JSON.stringify(r)}`);
    check(r.trumpet.heard >= 8 && r.trumpet.sampled >= 8 && /Bell & Bone/.test(r.trumpet.credit), `trumpet: recorded, loaded before the pick's lick: ${JSON.stringify(r.trumpet)}`);
    check(r.dry[0] === 0 && r.dry[1] === 0 && r.wet[0] === 0.5 && r.wet[1] > 0.4 && r.saved2 === 0.5, `melody reverb: the slider sets the send, saved: ${JSON.stringify(r)}`);
  });

  // The band's bass with Walking bass on walks Walking's whole vocabulary in every mode it plays the bass in (Comping,
  // Lines, Together), not the backing's plain walk: every bass note heard is the vocabulary line's; Walking has none
  await section('bandwalk', async () => {
    const r = await evaluate(`(async () => {
      const $ = (id) => document.getElementById(id), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      const T = window.__driller, app = T.app, A = app.audio, out = {};
      const realBass = A.bass.bind(A);
      const walkWas = app.settings.walking, autoWas = $('autoPlay').checked;
      if (autoWas) $('autoPlay').click();
      for (const [mode, setup] of [['comping', () => $('tabComping').click()], ['lines', () => { $('tabLines').click(); $('lineTargets').click(); }],
        ['together', () => $('tabTogether').click()], ['walking', () => { app.setInstrument('bass4'); app.setMode('walking'); }]]) {
        setup(); await sleep(150);
        if (!$('walking').checked && !$('walking').disabled) $('walking').click();
        const heard = [];
        A.bass = (t, midi, dur, dest) => { heard.push([t, midi]); return realBass(t, midi, dur, dest); };
        $('startBtn').click();
        for (let i = 0; i < 100 && !T.session; i++) await sleep(20);
        const S = T.session, lane = S.lanes.find((l) => l.band && l.bass);
        while (T.heardNow() < S.tempoMap.beatToTime(8)) await sleep(10);
        const line = lane ? lane.between(0, 7.9).map((x) => x.notes[0] + '@' + x.beat.toFixed(2)) : [];
        const bass = heard.map(([t, m]) => [S.tempoMap.timeToBeat(t), m]).filter(([b]) => b >= -0.01 && b < 7.9).map(([b, m]) => m + '@' + b.toFixed(2));
        app.stop(false); await sleep(100);
        if ($('summary').open) $('summary').close();
        A.bass = realBass;
        out[mode] = { lane: !!lane, heard: bass.length, same: bass.length > 0 && JSON.stringify([...bass].sort()) === JSON.stringify([...line].sort()) };
      }
      app.setInstrument('piano'); app.setMode('comping');
      if ($('walking').checked !== walkWas) $('walking').click();
      if ($('autoPlay').checked !== autoWas) $('autoPlay').click();
      return out;
    })()`);
    for (const m of ['comping', 'lines', 'together']) check(r[m].lane && r[m].same, `${m}: Walking bass walks the whole vocabulary (every bass note the band's vocabulary line): ${JSON.stringify(r[m])}`);
    check(!r.walking.lane, `walking: no band bass (you're the bass): ${JSON.stringify(r.walking)}`);
  });

  // Compact the sidebar whenever: its head's button folds it to the icon strip (playing never does), saved; it unfolds
  // again from the strip; [ does the same
  await section('sidefold', async () => {
    const r = await evaluate(`(async () => {
      const $ = (id) => document.getElementById(id), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      const S = window.__driller.app.settings, w = () => Math.round(document.querySelector('aside').getBoundingClientRect().width);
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
    check(r.open > 250 && r.folded.w === 56 && r.folded.cls && r.folded.saved === true && r.folded.pressed === 'false', `compact button folds the sidebar to icons (its light off), saved: ${JSON.stringify(r)}`);
    check(r.folded.btnShown && r.folded.titleHidden && r.folded.icons >= 3, `folded strip: section icons and the unfold button: ${JSON.stringify(r.folded)}`);
    check(r.back.w > 250 && !r.back.cls && r.back.saved === false, `the button unfolds it again: ${JSON.stringify(r.back)}`);
    check(r.key === 56 && r.keyBack > 250, `[ folds and unfolds: ${r.key} ${r.keyBack}`);
    // compacted, the strip keeps its divider at every width down to a phone (the one-column layout took it away)
    await evaluate(`(() => { if (!window.__driller.app.settings.sideFolded) document.getElementById('sideFold').click(); })()`);
    const divider = [];
    for (const w of [1440, 1000, 830, 810, 700]) {
      await resize(w, 900); await new Promise((res) => setTimeout(res, 300));
      divider.push(await evaluate(`(() => { const a = document.querySelector('aside'), cs = getComputedStyle(a), r = a.getBoundingClientRect();
        const foot = Math.round(Math.max(innerHeight, document.documentElement.scrollHeight) - parseFloat(getComputedStyle(document.body).paddingBottom) - (r.bottom + scrollY)); // the strip runs to the page's foot (above the tab bar, if any)
        const ico = Math.round(document.querySelector('#secTime .sec-ico').getBoundingClientRect().top - r.top); // the icons in the same place at every width
        return [innerWidth, Math.round(r.width), cs.borderRightWidth, cs.borderRightStyle, foot <= 1 ? 'foot' : 'short ' + foot, 'time@' + ico].join(' '); })()`));
    }
    await resize(); await new Promise((res) => setTimeout(res, 300));
    await evaluate(`(() => { if (window.__driller.app.settings.sideFolded) document.getElementById('sideFold').click(); })()`);
    check(divider.every((d) => / 56 1px solid foot time@/.test(d)) && new Set(divider.map((d) => d.split('time@')[1])).size === 1, `compacted, the strip keeps its divider at every width, down to the page's foot, its icons in one place: ${JSON.stringify(divider)}`);
    // a phone: no compacting at all: the button gone, the cards a row of tabs on top even with it saved compacted, [ does nothing
    await evaluate(`(() => { window.__driller.app.settings.sideFolded = true; document.getElementById('sideFold').click(); document.getElementById('sideFold').click(); })()`);
    await resize(390, 760); await new Promise((res) => setTimeout(res, 300));
    const ph = await evaluate(`(async () => {
      const sleep = (ms) => new Promise((r) => setTimeout(r, ms)), S = window.__driller.app.settings;
      const tabs = () => { const ss = [...document.querySelectorAll('aside > details.sec')].filter((d) => d.offsetParent).map((d) => d.querySelector('summary').getBoundingClientRect());
        return ss.length > 1 && ss.every((x) => Math.abs(x.top - ss[0].top) < 2); };
      const out = { saved: S.sideFolded, cls: document.body.classList.contains('side-folded'), btn: document.getElementById('sideFold').offsetParent !== null, row: tabs() };
      window.dispatchEvent(new KeyboardEvent('keydown', { key: '[' })); await sleep(250);
      out.key = { saved: S.sideFolded, cls: document.body.classList.contains('side-folded'), row: tabs() };
      return out;
    })()`);
    await resize(); await new Promise((res) => setTimeout(res, 300));
    const back = await evaluate(`(() => { const out = document.body.classList.contains('side-folded'); const S = window.__driller.app.settings; if (S.sideFolded) document.getElementById('sideFold').click(); return { foldedAgain: out, saved: S.sideFolded }; })()`);
    check(ph.saved && !ph.cls && !ph.btn && ph.row && ph.key.saved && !ph.key.cls && ph.key.row && back.foldedAgain && !back.saved,
      `a phone: no compacting (no button, the tabs on top even saved compacted, [ does nothing); a wider screen compacts again: ${JSON.stringify({ ph, back })}`);
  });

  // The header's tempo pill: the metronome swaps the box for a slider (the number stays as its readout) and back
  await section('tempopill', async () => {
    const r = await evaluate(`(async () => {
      const $ = (id) => document.getElementById(id), S = window.__driller.app.settings;
      const out = { start: [$('hdrTempoSlide').hidden, $('hdrTempo').readOnly].join() };
      $('hdrTempoMode').click();
      out.sliding = [$('hdrTempoSlide').hidden, $('hdrTempo').readOnly, $('hdrTempoSlide').value, S.tempoSlide].join();
      const sl = $('hdrTempoSlide'); sl.value = '168'; sl.dispatchEvent(new Event('input'));
      out.slid = [S.tempo, $('tempo').value, $('hdrTempo').value].join();
      const t = $('tempo'); t.value = '144'; t.dispatchEvent(new Event('input'));
      out.follows = sl.value;
      $('startBtn').click(); out.locked = [sl.disabled, $('hdrTempoMode').disabled].join(); window.__driller.app.stop(false);
      $('hdrTempoMode').click();
      out.back = [$('hdrTempoSlide').hidden, $('hdrTempo').readOnly, S.tempoSlide].join();
      out.focused = document.activeElement === $('hdrTempo'); // ready to type
      $('hdrTempo').blur();
      t.value = '120'; t.dispatchEvent(new Event('input'));
      // opening and closing eased: the pill's width runs from the old to the new, and settles there
      const html = document.documentElement, pill = $('hdrBpm'), w = () => pill.getBoundingClientRect().width, sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      html.classList.remove('reduce-motion');
      const w0 = w(); $('hdrTempoMode').click(); await sleep(60); const mid = w(), anim = pill.getAnimations().length; await sleep(300); const w1 = w();
      $('hdrTempoMode').click(); await sleep(60); const midBack = w(); await sleep(300); const w2 = w();
      html.classList.add('reduce-motion');
      $('hdrTempoMode').click(); const still = pill.getAnimations().length; $('hdrTempoMode').click();
      $('hdrTempo').blur();
      out.eased = { w0, mid, w1, midBack, w2, anim, still };
      return out;
    })()`);
    if (VERBOSE) console.log(r);
    check(r.focused, 'tempopill: back to typing, the box has the focus');
    check(r.start === 'true,false', `tempopill: starts as a box to type in: ${r.start}`);
    check(r.sliding === 'false,true,120,true', `tempopill: the metronome makes it a slider, the number its readout: ${r.sliding}`);
    check(r.slid === '168,168,168', `tempopill: the slider sets the tempo: ${r.slid}`);
    check(r.follows === '144', `tempopill: the slider follows the tempo set elsewhere: ${r.follows}`);
    check(r.locked === 'false,false', `tempopill: live while playing (the tempo can change as it plays): ${r.locked}`);
    check(r.back === 'true,false,false', `tempopill: the metronome again: back to typing: ${r.back}`);
    const e = r.eased;
    check(e.anim === 1 && e.w1 > e.w0 + 20 && e.mid > e.w0 && e.mid < e.w1 && e.midBack < e.w1 && e.midBack > e.w2 && Math.abs(e.w2 - e.w0) < 1 && e.still === 0,
      `tempopill: opening and closing ease the pill's width, and settle (none with reduced motion): ${JSON.stringify(e)}`);
    if (SHOTS) {
      await evaluate(`document.getElementById('hdrTempoMode').click()`);
      await shot('tempopill');
      await evaluate(`(() => { document.getElementById('hdrTempoMode').click(); document.getElementById('hdrTempo').blur(); })()`);
    }
  });

  // The header names the song and its key and holds the tempo; the folded cards carry an on/off light, no words
  await section('header', async () => {
    const r = await evaluate(`(async () => {
      const $ = (id) => document.getElementById(id), S = window.__driller.app.settings;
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
      $('startBtn').click(); out.locked = box.disabled; window.__driller.app.stop(false);
      $('tabMonitor').click(); out.monitorHidden = $('hdrSong').offsetParent === null && $('hdrBpm').offsetParent === null && $('hdrMonKey').offsetParent !== null; // the key in their place $('tabLines').click();
      return out;
    })()`);
    check(/blues/i.test(r.song), `header names the song: ${JSON.stringify(r)}`);
    check(r.key === 'in F' && r.bpm === '120' && r.typed === '150,150,150' && r.follows === '132' && !r.locked && r.monitorHidden,
      `header key and tempo, typed and followed, live while playing, gone on the Monitor: ${JSON.stringify(r)}`);
    check(r.words === 0 && r.autoOff && r.autoOn && r.reharm === 'true,true', `folded cards: lights, no words: ${JSON.stringify(r)}`);
  });

  // The song pill opens the Changes popover under it: the progression, key and chord text; closed by the pill, Escape, a press outside, Start
  await section('songpop', async () => {
    const r = await evaluate(`(async () => {
      const $ = (id) => document.getElementById(id), pop = $('songPop'), pill = $('hdrSong');
      const out = { startHidden: pop.hidden, noCard: !document.querySelector('aside [data-sec="changes"]') };
      pill.click(); await new Promise((r) => requestAnimationFrame(r));
      const pb = pill.getBoundingClientRect(), b = pop.getBoundingClientRect();
      out.open = !pop.hidden && pill.getAttribute('aria-expanded') === 'true';
      out.under = b.top >= pb.bottom && b.top - pb.bottom < 20 && b.left >= 0 && b.right <= innerWidth;
      out.focus = document.activeElement === $('spSearch');
      // the list: My sheets lit on the chart playing; a click picks one; Standards with no playlist offers to open one
      out.listLit = $('spList').querySelector('li.on')?.dataset.v === $('preset').value;
      for (const [key, code] of [[' ', 'Space'], ['a', 'KeyA']]) $('spSearch').dispatchEvent(new KeyboardEvent('keydown', { key, code, bubbles: true, cancelable: true }));
      out.typeSafe = !window.__driller.app.session;
      $('spSearch').value = 'blues'; $('spSearch').dispatchEvent(new Event('input'));
      out.searched = [...$('spList').querySelectorAll('li[data-v]')].every((li) => /blues/i.test(li.textContent));
      $('spList').querySelector('li[data-v="blues"]')?.click();
      out.picked = $('preset').value === 'blues' && $('spList').querySelector('li.on')?.dataset.v === 'blues';
      $('spSearch').value = ''; $('spSearch').dispatchEvent(new Event('input'));
      $('spStd').click(); out.stdToggle = $('spStd').getAttribute('aria-pressed') === 'true' && $('spMine').getAttribute('aria-pressed') === 'false';
      $('spMine').click(); out.mineBack = !$('spList').hidden && $('spStdEmpty').hidden && !!$('spList').querySelector('li[data-v="blues"]');
      const set = (id, v) => { const el = $(id); el.value = v; el.dispatchEvent(new Event('input')); };
      set('preset', 'blues'); set('key', 'F');
      out.stays = !pop.hidden; out.song = $('hdrSongName').textContent + ' ' + $('hdrKey').textContent;
      $('editChords').click(); out.editor = !$('chartEditor').hidden && pop.getBoundingClientRect().bottom <= innerHeight; $('editChords').click();
      pill.click(); out.pillCloses = pop.hidden;
      pill.click(); window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); out.escCloses = pop.hidden;
      pill.click(); document.querySelector('main, .layout').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); out.outsideCloses = pop.hidden;
      pill.click(); $('startBtn').click(); out.startCloses = pop.hidden; window.__driller.app.stop(false);
      return out;
    })()`);
    check(r.typeSafe, `typing a space in the song search doesn't start the band: ${JSON.stringify(r)}`);
    check(r.startHidden && r.noCard && r.open && r.under && r.focus && r.listLit && r.searched && r.picked && r.stdToggle && r.mineBack, `song pill opens the Changes popover under it, no sidebar card: ${JSON.stringify(r)}`);
    check(r.stays && /blues/i.test(r.song) && / in F$/.test(r.song) && r.editor, `the popover picks the song and key, stays open, shows the chord text on screen: ${JSON.stringify(r)}`);
    check(r.pillCloses && r.escCloses && r.outsideCloses && r.startCloses, `closed by the pill, Escape, a press outside, Start: ${JSON.stringify(r)}`);
    if (SHOTS) { await evaluate(`(async () => { document.getElementById('hdrSong').click(); await new Promise((r) => setTimeout(r, 300)); })()`); await shot('songpop'); await evaluate(`document.getElementById('hdrSong').click()`); }
  });

  // The Range control over the chart: the piano's handles while on, presets from its ▾ menu
  await section('range', async () => {
    const r = await evaluate(`(async () => {
      const $ = (id) => document.getElementById(id), S = window.__driller.app.settings;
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
      // Targets: a pill that switches the hints on and off, the hidden checkbox following
      const pill = $('hintsBtn'), was = S.hints;
      pill.click();
      const flipped = S.hints === !was && $('hints').checked === !was && pill.getAttribute('aria-pressed') === String(!was);
      pill.click();
      out.targetsPill = flipped && S.hints === was && pill.getAttribute('aria-pressed') === String(was) && pill.textContent.trim() === 'Targets';
      return out;
    })()`);
    await evaluate(`(() => { const $ = (id) => document.getElementById(id); $('tabComping').click(); $('rangeBtn').click(); $('rangeMore').click(); })()`);
    await shot('range-ctl');
    await evaluate(`(() => { const $ = (id) => document.getElementById(id); document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); $('rangeBtn').click(); $('tabLines').click(); })()`);
    check(r.targetsPill, `the Targets pill switches the hints: ${JSON.stringify(r)}`);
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
      // playing leaves the sidebar as the player set it (open here): the sections keep their open state
      const folded = getComputedStyle(document.querySelector('#secDrill .sec-body')).display !== 'none';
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
      const tiles = [...document.querySelectorAll('#chart .bar')].map((b) => [...b.querySelector('.chords').children].map((sp) => sp.firstChild.textContent).join(' ') + '/' + (getComputedStyle(b).gridColumnStart === 'auto' ? '1' : getComputedStyle(b).gridColumnStart)); // the chords, not their scales
      const marks = document.querySelectorAll('#chart .marks i').length;
      $('chartText').value = '| G7 / / C | C | F / / C | C / F / | F |'; $('chartText').dispatchEvent(new Event('input'));
      const tied = [...document.querySelectorAll('#chart .bar .chords')].map((b) => [...b.children].map((sp) => sp.firstChild.textContent).join(' ')).join('|');
      return { tiles, marks, tied };
    })()`);
    await shot('chart-repeats');
    check(JSON.stringify(joined.tiles) === JSON.stringify(['C7/span 2', 'F7/span 2', 'F7/1', 'B♭7/1']) && joined.marks === 24,
      `repeated bars joined: ${JSON.stringify(joined)}`);
    check(joined.tied === 'G7 C|%|F C|% F|F', `a chord carried over the bar line is a %, its name at a row's start: ${joined.tied}`);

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

  // Drums: a style per feel (the picker lists the feel's own, each feel remembers its pick), the swing slider; every new voice plays without errors
  await section('drums', async () => {
    const r = await evaluate(`(async () => {
      const $ = (id) => document.getElementById(id), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      const set = (id, v) => { const el = $(id); el.value = v; el.dispatchEvent(new Event(id === 'drumStyle' ? 'change' : 'input')); };
      const opts = () => [...$('drumStyle').options].map((o) => o.value).join();
      const s = window.__driller.app.settings;
      const r = { swingOpts: opts(), first: $('drumStyle').value };
      set('drumStyle', 'rideBrush'); set('drumSwing', '0.72');
      r.help = $('drumsHelp').textContent; r.saved = s.drums.swing + ' ' + s.drumSwing;
      $('startBtn').click(); await sleep(1500);
      set('drumStyle', 'brushes'); await sleep(1000); // switched while playing
      set('drumStyle', 'bebop'); await sleep(1000);
      r.playing = !!window.__driller.app.session; $('startBtn').click(); await sleep(200); $('summary').close();
      { // the recorded ride, decoded: stereo, and the stroke at the start (no encoder delay before it)
        const b = window.__driller.app.audio.rideBufs;
        const onset = (x) => { const d = x.getChannelData(0); let pk = 0; for (const v of d) pk = Math.max(pk, Math.abs(v)); const i = d.findIndex((v) => Math.abs(v) > 0.1 * pk); return Math.round(i / x.sampleRate * 1000); };
        r.ride = b ? b.map((x) => Math.round(x.duration * 10) / 10 + 's/' + x.numberOfChannels + 'ch/' + onset(x) + 'ms').join() : null; }
      set('feel', 'brazilian'); r.latinOpts = opts(); r.latin = $('drumStyle').value; r.swingOff = $('drumSwing').disabled;
      set('drumStyle', 'bossaHat'); $('startBtn').click(); await sleep(1500); $('startBtn').click(); await sleep(200); $('summary').close();
      set('feel', 'swing'); r.back = $('drumStyle').value + ' ' + s.drums.brazilian; r.swingOn = !$('drumSwing').disabled;
      return r;
    })()`);
    check(r.swingOpts === 'sticks,rideBrush,brushes,bebop' && r.first === 'sticks' && r.help.includes('Kind of Blue') && r.saved === 'rideBrush 0.72'
      && r.latinOpts === 'bossa,bossaHat' && r.latin === 'bossa' && r.swingOff && r.back === 'bebop bossaHat' && r.swingOn,
      `drum styles: ${JSON.stringify(r)}`);
    check(r.ride && r.ride.split(',').every((x) => /^4s\/2ch\/[0-3]ms$/.test(x)), `drums: the ride's three recordings load, stereo, the stroke right at the start: ${r.ride}`);
  });

  // Tap tempo: four taps 400 ms apart = 150 bpm
  // The header's metronome: Play in the tempo pill clicks on its own (no session), lit, ■ while it runs; Stop ends it;
  // it follows the tempo; Start stops it and it's locked while the band plays
  await section('metronome', async () => {
    const r = await evaluate(`(async () => {
      const $ = (id) => document.getElementById(id), sleep = (ms) => new Promise((r) => setTimeout(r, ms)), app = window.__driller.app;
      const btn = $('hdrMetro'), clicks = [], real = app.audio.click.bind(app.audio);
      app.audio.click = (t, accent, dest) => { clicks.push([t, accent]); real(t, accent, dest); };
      const out = { idle: [btn.getAttribute('aria-pressed'), !!btn.querySelector('.tri'), btn.getBoundingClientRect().width > 0].join() };
      if (!$('hdrBpm').classList.contains('sliding')) $('hdrTempoMode').click();
      out.withSlider = btn.getBoundingClientRect().width > 0;
      $('hdrTempoMode').click();
      btn.click(); await sleep(700);
      out.on = [btn.getAttribute('aria-pressed'), btn.classList.contains('on'), !!btn.querySelector('.sq'), !window.__driller.session].join();
      out.clicked = clicks.length >= 1 && clicks[0][1] === true;
      const gaps = clicks.slice(1).map(([t], i) => +(t - clicks[i][0]).toFixed(3));
      out.gaps = gaps.join();
      out.beat = gaps.length === 0 || gaps.every((g) => Math.abs(g - 0.5) < 0.002); // 120 bpm
      btn.click(); const n = clicks.length; await sleep(300);
      out.stopped = [btn.getAttribute('aria-pressed'), !!btn.querySelector('.tri'), clicks.length === n].join();
      // Start stops it, and it's locked while the band plays
      btn.click(); await sleep(50);
      $('startBtn').click(); await sleep(50);
      out.start = [btn.getAttribute('aria-pressed'), btn.disabled].join();
      app.stop(false); await sleep(50);
      out.after = btn.disabled;
      app.audio.click = real;
      return out;
    })()`);
    check(r.idle === 'false,true,true' && r.withSlider, `metronome: Play ▶ in the tempo pill, with the slider open or not: ${JSON.stringify(r)}`);
    check(r.on === 'true,true,true,true' && r.clicked && r.beat, `metronome: Play starts its clicks (no session), the first accented, a beat apart, ■ lit: ${JSON.stringify(r)}`);
    check(r.stopped === 'false,true,true', `metronome: Stop ends the clicks: ${JSON.stringify(r)}`);
    check(r.start === 'false,true' && r.after === false, `metronome: Start stops it, locked while the band plays: ${JSON.stringify(r)}`);
  });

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
      const $ = (id) => document.getElementById(id), S = window.__driller.app.settings;
      const type = (v) => { const box = $('tempoVal'); box.value = v; box.dispatchEvent(new Event('change')); return [S.tempo, $('tempo').value, box.value].join('/'); };
      document.activeElement?.blur?.(); // the header box isn't rewritten while it has the caret
      const r = { odd: type('133'), high: type('999'), empty: type('') };
      r.sum = $('hdrTempo').value;
      type('120');
      return r;
    })()`);
    check(typed.odd === '133/133/133' && typed.high === '400/400/400' && typed.empty === '400/400/400' && typed.sum === '400', `typed tempo: ${JSON.stringify(typed)}`);

    // the header's Tap, in the tempo pill: shown while the slider is closed, gone while it's open; it counts with the Feel card's
    const hdrTap = await evaluate(`(async () => {
      const $ = (id) => document.getElementById(id), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      const shown = () => $('hdrTap').getBoundingClientRect().width > 0;
      if ($('hdrBpm').classList.contains('sliding')) $('hdrTempoMode').click();
      const r = { closed: shown() };
      $('hdrTempoMode').click(); r.open = shown(); $('hdrTempoMode').click();
      await sleep(2100); // the Feel card's taps above are forgotten
      const bg = () => getComputedStyle($('hdrTap')).backgroundColor;
      const idleBg = bg();
      r.widths = [$('hdrTap').offsetWidth, 0]; // 'Tap', then 'Tap 1'… 'Tap 4': never a different width
      const t0 = performance.now();
      for (let i = 0; i < 4; i++) {
        while (performance.now() < t0 + i * 500);
        $('hdrTap').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 }));
        if (i === 3) { // lit, its words still read: no hover rule recolours a lit Tap (green on green)
          const el = $('hdrTap'), hovers = [];
          for (const sh of document.styleSheets) { try { for (const rule of sh.cssRules) if (rule.selectorText && rule.style.color) hovers.push(...rule.selectorText.split(',').filter((x) => x.includes(':hover'))); } catch {} }
          r.readable = !hovers.some((x) => { try { return el.matches(x.replace(/:hover/g, '')); } catch { return false; } }); }
        (r.widths ||= []).push($('hdrTap').offsetWidth, $('tapBtn').offsetWidth);
        if (i === 0) { r.first = $('hdrTap').textContent; r.lit = bg() !== idleBg; r.hit = $('hdrTap').classList.contains('hit') && getComputedStyle($('hdrTap')).animationName === 'tap-hit'; }
      }
      r.bpm = +$('tempo').value; r.hdr = $('hdrTempo').value; r.btns = $('hdrTap').textContent + '|' + $('tapBtn').textContent;
      const p = $('hdrBpm').getBoundingClientRect(), b = $('hdrTap').getBoundingClientRect();
      r.inside = b.left >= p.left && b.right <= p.right && b.top >= p.top && b.bottom <= p.bottom;
      const set = (id, v) => { const el = $(id); el.value = v; el.dispatchEvent(new Event('input')); };
      set('tempo', 120);
      return r;
    })()`);
    check(hdrTap.closed && !hdrTap.open && hdrTap.inside && hdrTap.lit && hdrTap.hit && hdrTap.readable && hdrTap.first === 'Tap 1' && new Set(hdrTap.widths.filter((_, i) => i % 2 === 0)).size === 1, `header Tap: in the tempo pill while the slider is closed, gone while it's open; a tap lights it and flashes: ${JSON.stringify(hdrTap)}`);
    check(Math.abs(hdrTap.bpm - 120) <= 4 && hdrTap.hdr === String(hdrTap.bpm) && hdrTap.btns === 'Tap 4|Tap 4', `header Tap sets the tempo, counting with the Feel card's: ${JSON.stringify(hdrTap)}`);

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

  // iReal Pro songs: a link pasted in the chord box opens its songs; search, preview as a sheet, open as a progression
  await section('ireal', async () => {
    const r = await evaluate(`(async () => {
      const $ = (id) => document.getElementById(id);
      const set = (id, v) => { const el = $(id); el.value = v; el.dispatchEvent(new Event('input')); };
      const paste = (el, text) => { const dt = new DataTransfer(); dt.setData('text/plain', text); el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true })); };
      const mine = () => [...$('preset').querySelectorAll('optgroup[label="My progressions"] option')].map((o) => o.textContent);
      localStorage.removeItem('driller-ireal');
      const link = 'irealbook://' + encodeURIComponent('Song A=Smith John=Medium Swing=F=n=*A{T44F^7 |N1G-7 C7 }  |N2A-7 D7 ]*B[Bb^7 |C7 Z'
        + '===Song B=Doe Jane=Bossa Nova=D-=n=[T34D-7 |E-7 A7 |D-6 Z===Smoke List');
      set('preset', 'custom');
      const box = $('chartText');
      const before = box.value;
      paste(box, link);
      // nothing picked yet: Open greyed out; a click picks a song and Open lights up
      const openOff = $('irlOpen').disabled && !$('irlList').querySelector('.on');
      $('irlList').querySelector('[data-i="0"]').click();
      const out = { openOff, openOn: !$('irlOpen').disabled, open: $('irealDlg').open, name: $('irlName').textContent, count: $('irlCount').textContent, items: $('irlList').children.length,
        first: $('irlList').querySelector('.on .irl-title').textContent, text: $('irlText').textContent, sheet: $('irlSheet').querySelectorAll('.irl-bar').length,
        boxKept: box.value === before };
      set('irlSearch', 'bossa');
      out.found = [...$('irlList').querySelectorAll('.irl-title')].map((e) => e.textContent).join();
      $('irlSearch').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      out.closed = !$('irealDlg').open;
      out.after = { names: mine(), sum: $('hdrSongName').textContent + ' · ' + $('hdrKey').textContent, written: $('writtenKey').value, text: box.value,
        bars: document.querySelectorAll('#chart .bar').length };
      // the Changes card's Standards: the playlist's songs, the one open lit; a click on another opens it
      $('spStd').click();
      out.std = [...$('spList').querySelectorAll('li[data-s] .irl-title')].map((e) => e.textContent).join();
      out.stdLit = $('spList').querySelector('li.on .irl-title')?.textContent;
      $('spMine').click();
      // the same song again: the one saved, not a copy
      $('irealBtn').click();
      out.kept = $('irlName').textContent + ' ' + $('irlCount').textContent;
      set('irlSearch', 'bossa'); $('irlOpen').click();
      out.again = mine();
      // iReal's notation pasted in the chord box goes in as chart text
      set('preset', 'custom'); box.value = ''; box.setSelectionRange(0, 0);
      paste(box, '[T44C^7 |D-7 G7 Z');
      out.notation = box.value;
      const realConfirm = window.confirm; window.confirm = () => true;
      set('preset', [...$('preset').options].find((o) => o.textContent === 'Song B').value); $('progDelete').click();
      window.confirm = realConfirm;
      localStorage.removeItem('driller-ireal');
      set('preset', '251-long'); set('key', 'C');
      return out;
    })()`);
    check(r.openOff && r.openOn && r.std === 'Song A,Song B' && r.stdLit === 'Song B' && r.open && r.name === 'Smoke List' && r.count === '2 songs' && r.items === 2 && r.first === 'Song A'
      && r.text === '|: 4/4 Fmaj7 | [1 Gm7 C7 :| [2 Am7 D7 || Bbmaj7 | C7' && r.sheet === 5 && r.boxKept
      && r.found === 'Song B' && r.closed && r.after.names.join() === 'Song B' && r.after.sum === 'Song B · in Dm'
      && r.after.written === 'Dm' && r.after.text === '3/4 Dm7 | Em7 / A7 | Dm6' && r.after.bars === 3
      && r.kept === 'Smoke List 1 of 2 songs' && r.again.join() === 'Song B' && r.notation === '4/4 Cmaj7 | Dm7 G7',
      `iReal songs: ${JSON.stringify(r)}`);
  });

  // Other playlists, with no buttons for them: a link pasted into the dialog (Ctrl/Cmd-V) or dropped on it loads; the
  // dialog has no Paste link, file or paste box, only iReal Pro's playlists
  await section('irealpaste', async () => {
    const r = await evaluate(`(async () => {
      const $ = (id) => document.getElementById(id), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      localStorage.removeItem('driller-ireal');
      const link = (name) => 'irealbook://' + encodeURIComponent('Song A=Smith John=Medium Swing=F=n=[T44F^7 |C7 Z===' + name);
      const out = {};
      $('irealBtn').click(); await sleep(30);
      const dlg = $('irealDlg');
      out.only = !$('irlPaste') && !$('irlFile') && !$('irlBox') && !!$('irlMain') && dlg.querySelectorAll('.irl-get button, .irl-get input, .irl-get label').length === 1;
      const pdt = new DataTransfer(); pdt.setData('text/plain', link('Pasted List'));
      dlg.dispatchEvent(new ClipboardEvent('paste', { clipboardData: pdt, bubbles: true, cancelable: true })); await sleep(30);
      out.pasted = $('irlName').textContent === 'Pasted List';
      const dt = new DataTransfer(); dt.setData('text/plain', link('Dropped List'));
      dlg.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true })); await sleep(30);
      out.dropped = $('irlName').textContent === 'Dropped List';
      $('irlClose').click();
      localStorage.removeItem('driller-ireal');
      return out;
    })()`);
    check(r.only, `the dialog's only way in is iReal Pro's playlists (no Paste link, file or paste box): ${JSON.stringify(r)}`);
    check(r.pasted && r.dropped, `a link pasted into the dialog or dropped on it loads: ${JSON.stringify(r)}`);
  });

  // iReal Pro's playlists: its page fetched (stubbed here), each playlist on it a button that loads it; unreachable, a message
  await section('irealmain', async () => {
    const r = await evaluate(`(async () => {
      const $ = (id) => document.getElementById(id), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      localStorage.removeItem('driller-ireal');
      const link = (name, n) => 'irealbook://' + encodeURIComponent(Array.from({ length: n }, (_, i) => 'Song ' + i + '=Smith John=Medium Swing=F=n=[T44F^7 |C7 Z').join('===') + '===' + name);
      const page = '<a href="' + link('Jazz 1460', 3) + '">Jazz 1460</a><a href="' + link('Blues 50', 2) + '">Blues 50</a>';
      const realFetch = window.fetch;
      const out = { urls: [] };
      window.__driller.app.ireal.resetMain(); // as on a page not yet asked (a fetch from before, under way, lands nowhere)
      // no dev proxy (GitHub Pages): the Worker next, then irealpro.com itself; none answering, a message
      window.fetch = async (url) => { out.tried = [...(out.tried || []), String(url)]; throw new TypeError('Failed to fetch'); };
      $('irealBtn').click(); await sleep(30);
      $('irlMain').click(); await sleep(50);
      out.failed = !$('irlErr').hidden && $('irlErr').textContent.includes('irealpro.com') && $('irlMainRow').hidden;
      // the dev server's proxy answering: only it is asked (the Worker is the GitHub Pages build's way)
      window.fetch = async (url) => { out.urls.push(String(url)); return new Response(page); };
      $('irlMain').click(); await sleep(50);
      out.listed = [...$('irlMainList').querySelectorAll('button')].map((b) => b.textContent).join('|');
      out.shown = !$('irlMainRow').hidden && $('irlErr').hidden;
      $('irlMainList').querySelector('[data-m="0"]').click(); await sleep(30);
      out.loaded = $('irlName').textContent + ' ' + $('irlCount').textContent;
      out.rowGone = $('irlMainRow').hidden;
      $('irlMain').click(); await sleep(30); // fetched once: the list again without a second fetch
      $('irlMainList').querySelector('[data-m="1"]').click(); await sleep(30);
      out.second = $('irlName').textContent;
      window.fetch = realFetch;
      // the dev server's proxy really reaches irealpro.com: Jazz 1460's songs
      out.real = await (async () => { try { const t = await (await fetch('irealpro/main-playlists/')).text(); return (decodeURIComponent((t.match(/irealb:\\/\\/[^"]+/) || [''])[0]).match(/===/g) || []).length; } catch { return 0; } })();
      $('irlClose').click();
      localStorage.removeItem('driller-ireal');
      return out;
    })()`);
    check(r.failed && r.tried.length === 3 && r.tried[0].endsWith('/irealpro/main-playlists/') && r.tried[1].endsWith('.workers.dev/') && r.tried[2] === 'https://www.irealpro.com/main-playlists/',
      `unreachable: tried the dev proxy, the Worker, then irealpro.com; says so: ${JSON.stringify(r)}`);
    check(r.shown && r.listed === 'Jazz 14603 songs|Blues 502 songs' && r.urls.length === 1 && r.urls[0].endsWith('/irealpro/main-playlists/'),
      `the main playlists listed from irealpro.com: ${JSON.stringify(r)}`);
    check(r.loaded === 'Jazz 1460 3 songs' && r.rowGone && r.second === 'Blues 50' && r.urls.length === 1 && r.real > 1000,
      `a playlist picked loads; the list is fetched once: ${JSON.stringify(r)}`);
  });

  // Changes › Standards with no playlist yet: Jazz 1460 fetched (stubbed here) and listed, a menu of the main playlists
  // to switch (Blues loads), sorted and filtered by style, key, composer and form length (counted in the background)
  await section('stdlist', async () => {
    const r = await evaluate(`(async () => {
      const $ = (id) => document.getElementById(id), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      const until = async (f, n = 200) => { for (let i = 0; i < n && !f(); i++) await sleep(25); return !!f(); };
      const A = window.__driller.app, L = A.ireal, out = {};
      const pick = (id, v) => { $(id).value = v; $(id).dispatchEvent(new Event('change')); };
      const titles = () => [...$('spList').querySelectorAll('li[data-s] .irl-title')].map((e) => e.textContent);
      localStorage.removeItem('driller-ireal'); localStorage.removeItem('driller-ireal-main'); localStorage.removeItem('driller-std-list');
      L.list = null; L.resetMain(); A.stdOpts = { sort: 'title' };
      const song = (t, c, st, k, m) => [t, c, st, k, 'n', m].join('=');
      const blues = '[T44F7 |Bb7 |F7 |F7 |Bb7 |Bb7 |F7 |F7 |G-7 |C7 |F7 |C7 Z';
      const eight = '[T44C^7 |A-7 |D-7 |G7 |C^7 |A-7 |D-7 |G7 Z';
      const jazz = 'irealbook://' + encodeURIComponent([song('The Zebra', 'Ann Lee', 'Medium Swing', 'C', eight), song('Blue Thing', 'Bob Ray', 'Medium Swing', 'F', blues),
        song('Autumn Tune', 'Ann Lee', 'Ballad', 'G-', eight), song('Waltz One', 'Cy Doe', 'Waltz', 'Bb', blues)].join('===') + '===Jazz 1460');
      const bl = 'irealbook://' + encodeURIComponent(song('Only Blues', 'Dee Fox', 'Medium Swing', 'F', blues) + '===Blues 50');
      const realFetch = window.fetch;
      let calls = 0, release;
      const gate = new Promise((r) => { release = r; });
      window.fetch = async () => { calls++; await gate; return new Response('<a href="' + jazz + '">J</a><a href="' + bl + '">B</a>'); };
      if ($('songPop').hidden) $('hdrSong').click();
      $('spMine').click(); $('spStd').click();
      await sleep(30);
      out.loading = !$('spStdEmpty').hidden && /Jazz 1460/.test($('spStdMsg').textContent) && $('spGet').hidden;
      release();
      out.loaded = await until(() => titles().length === 4);
      out.order = titles().join('|') === 'Autumn Tune|Blue Thing|Waltz One|The Zebra'; // by title, "The" left off
      const menu = $('spList').querySelector('select[data-pl]');
      out.menu = !!menu && [...menu.options].map((o) => o.textContent).join('|') === 'Jazz 1460|Blues 50|Paste or drop a link…' && menu.value === 'm:Jazz 1460';
      out.opts = !$('spStdOpts').hidden && $('stdStyle').options.length === 4 && $('stdComposer').options.length === 4;
      pick('stdStyle', 'Medium Swing');
      out.style = titles().join('|') === 'Blue Thing|The Zebra' && $('spList').querySelector('.sp-plrow span').textContent === '2 of 4';
      pick('stdStyle', ''); pick('stdKey', 'minor');
      out.key = titles().join('|') === 'Autumn Tune';
      pick('stdKey', ''); pick('stdComposer', [...$('stdComposer').options].find((o) => o.textContent.includes('Ann')).value); // iReal's 'Lee Ann' read as 'Ann Lee'
      out.composer = titles().join('|') === 'Autumn Tune|The Zebra';
      pick('stdComposer', '');
      out.counted = await until(() => !$('stdBars').disabled);
      out.lengths = [...$('stdBars').options].map((o) => o.value).join('|');
      pick('stdBars', '12');
      out.bars = titles().join('|') === 'Blue Thing|Waltz One' && /12 bars/.test($('spList').querySelector('li[data-s] .irl-sub').textContent);
      pick('stdBars', ''); pick('stdSort', 'key');
      out.sortKey = titles().join('|') === 'The Zebra|Blue Thing|Autumn Tune|Waltz One'; // C, F, Gm, Bb
      out.clear = !$('stdOptsClear').hidden;
      $('stdOptsClear').click();
      out.cleared = $('stdOptsClear').hidden && titles()[0] === 'Autumn Tune';
      // the menu switches playlists: Blues, without fetching the page again
      const m2 = $('spList').querySelector('select[data-pl]'); m2.value = 'm:Blues 50'; m2.dispatchEvent(new Event('change', { bubbles: true }));
      out.switched = await until(() => titles().join() === 'Only Blues') && $('spList').querySelector('select[data-pl]').value === 'm:Blues 50' && calls === 1;
      out.kept = JSON.parse(localStorage.getItem('driller-ireal-main')).map((p) => p.name).join('|') === 'Jazz 1460|Blues 50';
      window.fetch = realFetch;
      $('spMine').click(); if (!$('songPop').hidden) $('hdrSong').click();
      localStorage.removeItem('driller-ireal'); localStorage.removeItem('driller-std-list'); L.list = null; L.resetMain();
      return out;
    })()`);
    check(r && Object.entries(r).every(([k, v]) => k === 'lengths' || v === true) && r.lengths === '|8|12',
      `stdlist: Standards fetches Jazz 1460 by default, switches playlists from its menu, sorts and filters by style, key, composer, length: ${JSON.stringify(r)}`);
  });

  // Custom chart keys: an edited built-in stays written in the key it showed (C here), chosen with Written in, played in another key; the text stays as written
  await section('keys', async () => {
    const keys = await evaluate(`(async () => {
      const $ = (id) => document.getElementById(id);
      const set = (id, v) => { const el = $(id); el.value = v; el.dispatchEvent(new Event('input')); };
      const tiles = () => [...document.querySelectorAll('#chart .bar .chords')].map((b) => [...b.children].map((sp) => sp.firstChild.textContent).join(' ')).join('|'); // the chords, not their scales
      $('chartText').value = '| Gm7 C7 | Fmaj7 |'; $('chartText').dispatchEvent(new Event('input'));
      const r = { shown: !$('writtenRow').hidden, guess: $('writtenKey').value, asWritten: $('key').selectedOptions[0].textContent };
      set('writtenKey', 'Dm'); r.minorKeys = [...$('key').options].some((o) => o.value === 'Bbm');
      set('writtenKey', 'F'); set('key', 'Bb');
      const degs = () => [...document.querySelectorAll('#chart .chords b.cn')].map((b) => b.dataset.degree).join(' ');
      r.degs = degs();
      r.tiles = tiles(); r.text = $('chartText').value; r.sum = $('hdrSongName').textContent + ' · ' + $('hdrKey').textContent;
      set('key', 'all'); r.bars = document.querySelectorAll('#chart .bar').length; r.allDegs = degs();
      set('preset', '251-long'); r.presetHides = $('writtenRow').hidden; set('key', 'Eb'); r.presetDegs = degs(); set('key', 'C');
      set('preset', '251-tritone'); r.flatDegs = degs(); set('preset', 'autumn'); r.roles = degs();
      // the degree in the key in colour, the secondary function a badge after it: filled on the dominant, an outline on its ii
      const drawn = (b, at) => { const c = getComputedStyle(b, at); return [c.content, c.color, c.backgroundColor]; }, cn = [...document.querySelectorAll('#chart .chords b.cn')].slice(0, 2);
      const probe = document.body.appendChild(document.createElement('i')); probe.style.color = 'var(--accent)'; const accent = getComputedStyle(probe).color; probe.remove();
      r.drawn = [drawn(cn[0], '::before'), drawn(cn[0], '::after'), drawn(cn[1], '::before'), drawn(cn[1], '::after')].map(([t, c, bg]) => t.replace(/["' ]/g, '') + (t === 'none' ? '' : c === accent ? ' accent' : bg === 'rgba(0, 0, 0, 0)' ? ' outline' : ' filled')).join();
      return r;
    })()`);
    await shot('keys-degrees');
    await evaluate(`(() => { const el = document.getElementById('preset'); el.value = '251-long'; el.dispatchEvent(new Event('input')); })()`);
    check(keys.shown && keys.guess === 'C' && keys.asWritten === 'As written (C)' && keys.minorKeys
      && keys.tiles === 'Cm7 F7|B♭maj7' && keys.text === '| Gm7 C7 | Fmaj7 |' && keys.sum === 'Custom chords · in B♭'
      && keys.degs === 'ii V I' && keys.allDegs === Array(12).fill('ii V I').join(' ') && keys.presetDegs.startsWith('ii V I') && keys.flatDegs.startsWith('♭vi ♭II I') && keys.roles.startsWith('iv = ii/♭III V/♭III ♭III ♭VI iiø V i')
      && keys.drawn === 'iv accent,ii/♭III outline,none,V/♭III filled'
      && keys.bars === 24 && keys.presetHides, `custom chart keys: ${JSON.stringify(keys)}`);

  });

  // Left-hand comping, 4-note rootless: Dm7 F A C E | G7 hold F A E, C->B | Cmaj7 with the root (wrong) | rest
  await section('comping', async () => {
    await evaluate(`(async () => {
      const set = (id, v) => { const el = document.getElementById(id); el.value = v; el.dispatchEvent(new Event('input')); };
      document.getElementById('tabComping').click();
      set('exercise', 'lh-rootless-4'); set('compRange', 'full');
      document.getElementById('startBtn').click();
      const T = window.__driller, S = T.session, sleep = (ms) => new Promise((r) => setTimeout(r, ms));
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
      const T = window.__driller, S = T.session, sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      const at = async (beat) => { const t = S.tempoMap.beatToTime(beat); while (T.heardNow() < t) await sleep(2); };
      const down = (ns) => ns.forEach((n, i) => T.app.noteOn(n, 90, performance.now() + i * 8));
      const up = (ns) => ns.forEach((n) => T.app.noteOff(n));
      await at(8.05); up([53, 57, 59, 64]); down([52, 55, 59, 60]);
      await at(9); up([52, 55, 59, 60]);
      while (window.__driller.session) await sleep(50);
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
      const T = window.__driller, S = T.session;
      const at = async (beat) => { const t = S.tempoMap.beatToTime(beat); while (T.heardNow() < t) await sleep(2); };
      const play = async (beat, ns) => { await at(beat); ns.forEach((n) => T.app.noteOn(n, 90, performance.now())); await at(beat + 1); ns.forEach((n) => T.app.noteOff(n)); };
      await play(0.05, [53, 57, 60, 64]); await play(4.05, [53, 57, 59, 64]); await play(8.05, [52, 55, 59, 62]);
      while (window.__driller.session) await sleep(50);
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
      const T = window.__driller, S = T.session;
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
      while (window.__driller.session) await sleep(50);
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

  // Stop & go on Walking: the band waits on each beat until its note is played right (by MIDI or the mic's Listen)
  // Walking on a phone: the Chord card as short as its words (no 13 → alt line, the hint one line, the stepper beside
  // "next:"), the same height stopped and playing
  await section('walkcard', async () => {
    await resize(390, 760); await new Promise((r) => setTimeout(r, 300));
    const r = await evaluate(`(async () => {
      const $ = (id) => document.getElementById(id), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      const app = window.__driller.app, card = document.querySelector('.chordbox'), rect = (id) => $(id).getBoundingClientRect();
      app.setInstrument('bass4'); app.setMode('walking'); await sleep(200);
      $('stepNext').click(); await sleep(150);
      const step = { h: Math.round(card.getBoundingClientRect().height), next: rect('nextChord'), stepper: rect('stepper'), targets: rect('targets'), nextText: $('nextChord').firstChild ? (() => { const rg = document.createRange(); rg.selectNodeContents($('nextChord')); return rg.getBoundingClientRect().right; })() : 0 };
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); await sleep(50);
      // the sidebar's tabs: one row (Drill, Time, Auto-play side by side), stopped and playing alike
      const tabs = () => { const ss = [...document.querySelectorAll('aside > details.sec')].filter((d) => d.offsetParent).map((d) => d.querySelector('summary').getBoundingClientRect());
        return { n: ss.length, oneRow: ss.length > 1 && ss.every((x) => Math.abs(x.top - ss[0].top) < 2), h: Math.round(document.querySelector('aside').getBoundingClientRect().height) }; };
      const tabsStopped = tabs();
      $('startBtn').click(); await sleep(2500);
      const playH = Math.round(card.getBoundingClientRect().height), tabsPlaying = tabs();
      app.stop(false); await sleep(100);
      app.setInstrument('piano'); app.setMode('play');
      return { tabsStopped, tabsPlaying, h: step.h, playH, besideNext: step.stepper.top < step.next.bottom && step.stepper.bottom > step.next.top, clearOfText: step.stepper.left > step.nextText + 4, clearOfTargets: step.stepper.bottom <= step.targets.top + 1 };
    })()`);
    await resize(); await new Promise((r) => setTimeout(r, 300));
    check(r.tabsStopped.oneRow && r.tabsPlaying.oneRow && r.tabsPlaying.n === r.tabsStopped.n && Math.abs(r.tabsPlaying.h - r.tabsStopped.h) <= 2,
      'walking on a phone: Start keeps the sidebar\'s tabs in one row: ' + JSON.stringify({ stopped: r.tabsStopped, playing: r.tabsPlaying }));
    check(r.h < 190 && Math.abs(r.h - r.playH) <= 2 && r.besideNext && r.clearOfText && r.clearOfTargets, 'walking on a phone: a short Chord card, one height stopped and playing, the stepper beside next: ' + JSON.stringify(r));
  });

  // the page top to bottom: the progression, then the Chord card (and the bass line, the feedback), then the keyboard or
  // neck; on a phone each folds to its name, kept; a wider screen shows them all and its names aren't buttons
  await section('folds', async () => {
    const order = await evaluate(`(async () => {
      const app = window.__driller.app, sleep = (ms) => new Promise((r) => setTimeout(r, ms)), top = (s) => Math.round(document.querySelector(s).getBoundingClientRect().top);
      app.setInstrument('bass4'); app.setMode('walking'); await sleep(200);
      const out = { walk: [top('#chart'), top('.now > .chordbox'), top('.now > .feedback'), top('main > .piano-card')], deskBtn: document.querySelector('.chordbox > .card-name').getAttribute('role') };
      { const c = document.querySelector('.now > .chordbox'), f = document.querySelector('.now > .feedback'), h = (e) => Math.round(e.getBoundingClientRect().height), fh = h(f);
        c.querySelector(':scope > .card-name').click(); await sleep(100);
        out.deskFold = { chord: h(c), feedbackKept: Math.abs(h(f) - fh) <= 1 };
        c.click(); await sleep(100); out.deskFold.back = !c.classList.contains('folded'); }
      app.setInstrument('piano'); app.setMode('lines'); await sleep(200);
      out.lines = [top('#chart'), top('.now > .chordbox'), top('main > .piano-card')];
      return out;
    })()`);
    const asc = (xs) => xs.every((x, i) => i === 0 || x > xs[i - 1]);
    check(asc([order.walk[0], order.walk[1], order.walk[3]]) && order.walk[2] > order.walk[0] && order.walk[2] < order.walk[3] && asc(order.lines) && order.deskBtn === 'button' && order.deskFold.chord <= 30 && order.deskFold.feedbackKept && order.deskFold.back,
      'the progression on top, the Chord card and bass line under it, the neck or keyboard under those; a wide screen folds a card too, beside the other: ' + JSON.stringify(order));
    await resize(390, 760); await new Promise((r) => setTimeout(r, 300));
    const r = await evaluate(`(async () => {
      const $ = (id) => document.getElementById(id), sleep = (ms) => new Promise((r) => setTimeout(r, ms)), app = window.__driller.app;
      app.setInstrument('bass4'); app.setMode('walking'); await sleep(200);
      const chord = document.querySelector('.now > .chordbox'), name = chord.querySelector(':scope > .card-name'), h = (e) => Math.round(e.getBoundingClientRect().height);
      const out = { btn: name.getAttribute('role'), open: h(chord) };
      // the whole top row is the button, centred; the buttons in it still take their own taps
      const at = (x, y) => document.elementFromPoint(x, y), cb = chord.getBoundingClientRect(), nb = name.getBoundingClientRect();
      chord.scrollIntoView({ block: 'center' }); await sleep(50);
      const fb = document.querySelector('.now > .feedback'), fr = fb.getBoundingClientRect(), c = (el) => { const r = el.getBoundingClientRect(); return at(r.left + r.width / 2, r.top + r.height / 2); };
      const cr = chord.getBoundingClientRect();
      out.row = { far: at(cr.right - 30, cr.top + 15) === name, wide: Math.round(nb.width) >= Math.round(cb.width) - 2, words: c($('scoreWords'))?.closest('button')?.id,
        settings: null };
      document.querySelector('main > .piano-card').scrollIntoView({ block: 'center' }); await sleep(50);
      { const fm = document.querySelector('main > .piano-card .fret-more'); out.row.settings = c(fm)?.closest('button') === fm; }
      name.click(); await sleep(100);
      out.folded = { h: h(chord), cls: chord.classList.contains('folded'), expanded: name.getAttribute('aria-expanded'), saved: app.settings.foldedCards.join() };
      // the progression folds to its buttons; the neck by Space on its name, which doesn't start the band
      document.querySelector('main > .pane-name').click(); await sleep(100); // its row, not just its name
      out.prog = { chartHidden: $('chart').offsetParent === null, scales: $('scalesBtn').offsetParent !== null };
      const inst = document.querySelector('main > .piano-card');
      inst.querySelector(':scope > .card-name').dispatchEvent(new KeyboardEvent('keydown', { key: ' ', code: 'Space', bubbles: true, cancelable: true })); await sleep(100);
      out.space = { folded: inst.classList.contains('folded'), session: !!window.__driller.session };
      // a tap anywhere on a folded card opens it
      chord.click(); inst.click(); document.querySelector('.pane-name > .pn-title').click(); await sleep(150);
      out.reopened = { chord: h(chord), inst: !inst.classList.contains('folded'), chart: $('chart').offsetParent !== null, saved: app.settings.foldedCards.join() };
      app.setInstrument('piano'); app.setMode('play');
      return out;
    })()`);
    await resize(); await new Promise((r) => setTimeout(r, 300));
    check(r.row.far && r.row.wide && r.row.words === 'scoreWords' && r.row.settings, 'on a phone a card\'s whole top row folds it, its own buttons still theirs: ' + JSON.stringify(r.row));
    check(r.btn === 'button' && r.folded.cls && r.folded.h <= 32 && r.folded.expanded === 'false' && r.folded.saved === 'chord', 'on a phone a card folds to its name, kept: ' + JSON.stringify(r));
    check(r.prog.chartHidden && r.prog.scales && r.space.folded && !r.space.session, 'the progression folds to its buttons; Space on a card\'s name folds it, the band not started: ' + JSON.stringify(r));
    check(r.reopened.chord === r.open && r.reopened.inst && r.reopened.chart && r.reopened.saved === '', 'a tap on a folded card opens it as it was: ' + JSON.stringify(r.reopened));
  });

  // the cards' order, the player's: dragged by a grip (a real press and moves), or its arrow keys; kept; a wide screen moves
  // the Chord card and the bass line as one, a phone each on its own; Settings › Card order resets it
  await section('reorder', async () => {
    const tops = `(() => { const t = (s) => Math.round(document.querySelector(s).getBoundingClientRect().top); return { prog: t('#chart'), chord: t('.now > .chordbox'), feedback: t('.now > .feedback'), inst: t('main > .piano-card') }; })()`;
    await evaluate(`(async () => { const app = window.__driller.app; app.settings.cardOrder = []; document.getElementById('resetOrder').click(); app.setInstrument('bass4'); app.setMode('walking'); scrollTo(0, 0); await new Promise((r) => setTimeout(r, 200)); })()`);
    // the neck's grip dragged above the progression
    const g = await evaluate(`(() => { const g = document.querySelector('[data-grip=inst]'); g.scrollIntoView({ block: 'center' }); const r = g.getBoundingClientRect(), c = document.getElementById('chart').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, to: Math.max(5, c.top - 40) }; })()`);
    await drag(g.x, g.y, g.to); await new Promise((r) => setTimeout(r, 400)); // dropped, and settled into place
    const desk = { after: await evaluate(tops), saved: await evaluate(`window.__driller.app.settings.cardOrder.join()`), lifted: await evaluate(`!!document.querySelector('.card-moving, .cards-moving') || !!document.querySelector('main > .piano-card').style.transform`) };
    // the Chord card's grip, arrow down: a wide screen moves the pair (the chord and the bass line) under the progression... already: down past the end does nothing
    const keyed = await evaluate(`(async () => {
      const g = document.querySelector('[data-grip=prog]'), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      g.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true })); await sleep(300); // the cards slid into place
      return { order: window.__driller.app.settings.cardOrder.join(), tops: ${tops} };
    })()`);
    check(desk.after.inst < desk.after.prog && /^inst/.test(desk.saved.replace(/^(solo,)?/, '')) && !desk.lifted && desk.after.chord === desk.after.feedback,
      'a card dragged by its grip moves up the page, kept; nothing left lifted: ' + JSON.stringify(desk));
    check(keyed.tops.prog < keyed.tops.inst && keyed.order.indexOf('prog') < keyed.order.indexOf('inst'), 'the arrow keys on a grip move its card: ' + JSON.stringify(keyed));
    // the progression (its bar, its chart; its graded strip hidden) carried under the pointer, not running ahead of it
    const pg = await evaluate(`(async () => { await new Promise((r) => setTimeout(r, 300)); const g = document.querySelector('[data-grip=prog]'); g.scrollIntoView({ block: 'center' }); g.scrollIntoView({ block: 'start' }); scrollBy(0, -70); /* clear of the header */ const r = g.getBoundingClientRect(), next = [...document.querySelectorAll('main > .now, main > .piano-card')].map((e) => e.getBoundingClientRect()).filter((b) => b.top > r.bottom).sort((a, b) => a.top - b.top)[0]; return { hit: document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)?.className, sy: scrollY, x: r.left + r.width / 2, y: r.top + r.height / 2, to: Math.min(innerHeight - 100, Math.round(next.top + next.height / 2 + 30)) }; })()`);
    const carried = await drag(pg.x, pg.y, pg.to, () => evaluate(`(() => { const r = document.querySelector('[data-grip=prog]').getBoundingClientRect(), o = window.__driller.app.settings.cardOrder; return { grip: Math.round(r.top + r.height / 2), passed: o.indexOf('prog') > Math.min(o.indexOf('chord'), o.indexOf('inst')) }; })()`));
    await new Promise((r) => setTimeout(r, 400));
    check(Math.abs(carried.grip - pg.to) <= 3 && carried.passed, 'the progression dragged past the card under it stays under the pointer: ' + JSON.stringify({ ...pg, ...carried }));
    await resize(390, 760); await new Promise((r) => setTimeout(r, 300));
    const ph = await evaluate(`(async () => {
      const sleep = (ms) => new Promise((r) => setTimeout(r, ms)), out = {};
      document.querySelector('[data-grip=feedback]').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true })); await sleep(80);
      out.split = ${tops}; // a phone: the bass line over the Chord card, apart
      out.foldStays = (document.querySelector('[data-grip=chord]').click(), window.__driller.app.settings.foldedCards.includes('chord'));
      document.getElementById('resetOrder').click(); await sleep(80);
      out.reset = { tops: ${tops}, saved: window.__driller.app.settings.cardOrder.length };
      window.__driller.app.setInstrument('piano'); window.__driller.app.setMode('play');
      return out;
    })()`);
    await resize(); await new Promise((r) => setTimeout(r, 300));
    check(ph.split.feedback < ph.split.chord && !ph.foldStays, 'on a phone the bass line and the Chord card move apart; a grip\'s tap isn\'t a fold: ' + JSON.stringify(ph));
    check(ph.reset.saved === 0 && ph.reset.tops.prog < ph.reset.tops.chord && ph.reset.tops.chord < ph.reset.tops.feedback && ph.reset.tops.feedback < ph.reset.tops.inst, 'Settings › Card order resets it: ' + JSON.stringify(ph.reset));
  });

  await section('walkstop', async () => {
    const r = await evaluate(`(async () => {
      const $ = (id) => document.getElementById(id), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      const set = (id, v) => { const el = $(id); el.value = v; el.dispatchEvent(new Event('input')); };
      const T = window.__driller, app = T.app, out = {};
      app.setInstrument('bass4'); $('tabWalking').click(); set('exercise', 'walk-1357'); set('tempo', 160);
      out.row = { shown: $('stopGoRow').offsetParent !== null, help: $('stopGoHelp').textContent};
      if (!$('stopGo').checked) $('stopGo').click();
      app.settings.walkAhead = true; // Next note: the one the band waits for
      $('startBtn').click();
      const S = T.session;
      const ahead = () => { const a = $('fret').querySelector('.sp.ahead'); return a ? a.dataset.s + ':' + a.dataset.f : ''; };
      const tabAt = (i) => { const sp = app.walkTabbed?.spots[i]; return sp ? sp.string + ':' + sp.fret : '?'; };
      const waitKey = async (k) => { for (let i = 0; i < 400 && S.waiting()?.key !== k; i++) await sleep(10); return S.waiting(); };
      const play = async (m) => { app.noteOn(m, 90, performance.now()); await sleep(80); app.noteOff(m); };
      const note = (i) => app.walkTabbed.spots[i].midi; // the line's i-th note, as the tab plays it
      const w0 = await waitKey(0);
      await sleep(900); // well past the beat: still there
      out.first = { key: w0?.key, want: w0?.want, sign: $('countin').textContent, prompt: $('fbSub').innerText, beat: S.heardBeat() };
      out.ahead = { at0: ahead(), want0: tabAt(0) };
      await play(note(0) + 1); await sleep(300); // a half step off: wrong
      out.afterWrong = S.waiting()?.key;
      await play(note(0)); // right: on to the next beat, where it waits again
      const w1 = await waitKey(1);
      out.next = w1?.key;
      await sleep(100); out.ahead.at1 = ahead(); out.ahead.want1 = tabAt(1);
      await play(note(1));
      const w2 = await waitKey(2);
      out.third = w2?.key;
      // off the tab: its note an octave down (still right); the next note is then shown where that hand would play it
      const low = note(2) - 12;
      await play(low);
      await waitKey(3); await sleep(100);
      const a = $('fret').querySelector('.sp.ahead');
      out.off = { played: low, aheadM: a ? +a.dataset.m : null, want: note(3), tab: tabAt(3), at: a ? a.dataset.s + ':' + a.dataset.f : '' };
      out.log = [...document.querySelectorAll('#log div')].reverse().map((d) => d.className + ': ' + d.innerText.replace(/\\s+/g, ' '));
      app.stop(false); await sleep(100);
      $('stopGo').click(); app.settings.walkAhead = false;
      // the count-in: the next note stays on the line's first (where the tab has it), even with a stray note heard
      {
        app.settings.walkAhead = true; set('tempo', 90);
        $('startBtn').click();
        const S2 = T.session, seen = new Set(), first = () => tabAt(0);
        let stray = false;
        while (S2.heardBeat() < -0.1 && T.session === S2) {
          if (!stray && S2.heardBeat() > -3) { stray = true; for (const d of [19, 1, 24]) { await play(note(0) + d); seen.add(ahead()); } } // stray notes heard, mid count-in
          seen.add(ahead()); await sleep(10);
        }
        out.countIn = { seen: [...seen], first: first(), stray };
        // the line's first notes then still go where the tab has them
        app.noteOn(note(0), 90, performance.now()); await sleep(30);
        out.countIn.lit0 = [...$('fret').querySelectorAll('.sp.down')].map((d) => d.dataset.s + ':' + d.dataset.f).join();
        app.noteOff(note(0));
        app.stop(false); await sleep(100); app.settings.walkAhead = false; set('tempo', 160);
      }
      // the screenshot's case, on the neck itself: the tab's open D, D on the G string's 7th, C on its 5th. The open D
      // played and the beat already on the next note (it lights a moment later): the C is still the tab's, not the A string's 3rd
      { const fb = app.fretboard;
        fb.setPlan([{ string: 2, fret: 0, midi: 38 }, { string: 3, fret: 7, midi: 50 }, { string: 3, fret: 5, midi: 48 }]);
        const at = (i) => { const a = fb.aheadOf(i); return a ? a.string + ':' + a.fret : '-'; };
        out.race = { before: at(0) };
        fb.set(38, 'down', true); out.race.d = at(1); out.race.gap = at(2);
        fb.set(38, 'down', false); fb.set(50, 'down', true); out.race.after = at(2);
        fb.set(50, 'down', false);
        fb.setPlan(null); }
      await sleep(400); // the last notes' verdicts fade from the neck before the next section looks at it
      app.setInstrument('piano'); $('tabComping').click(); await sleep(50);
      out.helpComping = $('stopGoHelp').textContent;
      return out;
    })()`);
    check(r.row.shown && /each beat/.test(r.row.help), `walkstop: Stop & go is on Walking, with its own help: ${JSON.stringify(r.row)}`);
    check(r.first.key === 0 && r.first.sign === '⏸' && /Waiting on .*: play the root/.test(r.first.prompt) && r.first.beat < 0.5, `walkstop: waits on the first beat for its note: ${JSON.stringify(r.first)}`);
    check(r.afterWrong === 0 && r.log.some((l) => l.startsWith('bad')), `walkstop: a wrong note is graded and it keeps waiting: ${r.afterWrong} / ${r.log.join(' / ')}`);
    check(r.next === 1 && r.third === 2 && !r.log.some((l) => l.startsWith('miss')), `walkstop: the right note goes on, to wait at the next: ${JSON.stringify({ next: r.next, third: r.third, log: r.log })}`);
    check(r.ahead.at0 && r.ahead.at0 === r.ahead.want0 && r.ahead.at1 === r.ahead.want1, `walkstop: Next note is the note the band waits for: ${JSON.stringify(r.ahead)}`);
    check(r.off.aheadM !== null && (r.off.aheadM - r.off.want) % 12 === 0 && Math.abs(r.off.aheadM - r.off.played) <= 6,
      `walkstop: off the tab (an octave down), the next note follows the hand, not the tab: ${JSON.stringify(r.off)}`);
    check(r.countIn.stray && r.countIn.seen.length === 1 && r.countIn.seen[0] === r.countIn.first && r.countIn.lit0 === r.countIn.first,
      `walkstop: through the count-in the next note stays on the line's first, a stray note heard or not: ${JSON.stringify(r.countIn)}`);
    check(JSON.stringify(r.race) === JSON.stringify({ before: '2:0', d: '3:7', gap: '3:5', after: '3:5' }),
      `walkstop: on the tab, the next note is the tab's, even before the beat's note sounds: ${JSON.stringify(r.race)}`);
    check(/new chord/.test(r.helpComping), `walkstop: Comping keeps its own help: ${r.helpComping}`);
  });

  // Auto-play: the app plays the suggested voicing on each chord (Stop & go on, but auto-play turns it off);
  // every one grades as good, keys light up, the player's own notes aren't graded, and there's no summary
  // The band's piano rhythm: on Play and Lines the Auto-play card's rhythm is the band's piano's (its own setting),
  // elsewhere Auto-play's left hand's; Lines' piano is the band's, in that rhythm
  await section('bandrhythm', async () => {
    const r = await evaluate(`(async () => {
      const $ = (id) => document.getElementById(id), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      const app = window.__driller.app, S = app.settings, out = {};
      const pick = (v) => { const sel = $('autoRhythm'); sel.value = v; sel.dispatchEvent(new Event('input')); };
      const autoBefore = S.autoRhythm;
      $('tabPlay').click(); pick('quarters');
      out.play = { band: S.bandRhythm, auto: S.autoRhythm === autoBefore, lbl: $('autoRhythmSub').textContent };
      $('tabLines').click();
      out.lines = { sel: $('autoRhythm').value, lbl: $('autoRhythmSub').textContent, shown: getComputedStyle($('autoRhythmRow')).display !== 'none' };
      $('tabComping').click();
      out.comping = { sel: $('autoRhythm').value === autoBefore, lbl: $('autoRhythmSub').textContent };
      $('tabLines').click();
      $('startBtn').click(); await sleep(2600);
      const sess = window.__driller.session;
      out.bandPiano = !!sess && sess.lanes.some((l) => l.band && !l.bass) && sess.cfg.bandPiano === true;
      $('startBtn').click(); await sleep(200); if ($('summary').open) $('summary').close();
      $('tabPlay').click(); pick('mixed'); $('tabLines').click();
      return out;
    })()`);
    check(r.play.band === 'quarters' && r.play.auto && r.play.lbl === 'Piano Rhythm', `bandrhythm: Play's rhythm is the band piano's, Auto-play's untouched: ${JSON.stringify(r.play)}`);
    check(r.lines.sel === 'quarters' && r.lines.lbl === 'Piano Rhythm' && r.lines.shown, `bandrhythm: Lines shows the band piano's rhythm: ${JSON.stringify(r.lines)}`);
    check(r.comping.sel && r.comping.lbl === 'Left Hand Rhythm', `bandrhythm: Comping keeps Auto-play's left hand rhythm: ${JSON.stringify(r.comping)}`);
    check(r.bandPiano, 'bandrhythm: Lines\' piano is the band\'s, in that rhythm');
  });

  await section('autoplay', async () => {
    const ap = await evaluate(`(async () => {
      const $ = (id) => document.getElementById(id), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      const set = (id, v) => { const el = $(id); el.value = v; el.dispatchEvent(new Event('input')); };
      const hiddenInLines = $('secAuto').style.display !== 'none' && $('autoRhythmRow').style.display !== 'none' && $('autoRhythmSub').textContent === 'Piano Rhythm' && !$('autoPlay').checked; // Lines: the band piano's rhythm
      $('tabComping').click(); set('exercise', 'lh-rootless-4'); set('compRange', 'full'); set('tempo', 200);
      $('stopGo').click(); $('autoPlay').click(); set('autoRhythm', 'push');
      const out = { hiddenInLines, card: $('secAuto').style.display, sum: $('flagAuto').classList.contains('on'), rhythmHelp: $('autoRhythmHelp').textContent, locked: false, rhythmLive: false, lit: 0, hints: [], waited: false };
      $('startBtn').click();
      const T = window.__driller, S = T.session;
      out.locked = $('autoPlay').disabled; out.rhythmLive = !$('autoRhythm').disabled;
      await sleep(1500); // into the first chord
      T.app.noteOn(40, 90, performance.now()); T.app.noteOff(40); // the player's own: not graded
      while (window.__driller.session) {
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
      `auto-play card: the band piano's rhythm in Lines, summed up in Comping: ${JSON.stringify({ ...ap, log: undefined })}`);
    check(!ap.locked && ap.rhythmLive && !ap.waited, `auto-play live while playing (switched mid-run), rhythm too, stop & go off: ${JSON.stringify({ ...ap, log: undefined })}`);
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
        const S = window.__driller.session, on = S.cfg.onAutoNote;
        S.cfg.onAutoNote = (m, down, hand) => { if (down) lit.push(m); on(m, down, hand); };
        while (window.__driller.session) await sleep(15);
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

  // Together's Auto-play: each hand's strength on its own slider, heard live; only on Together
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
      const rh = window.__driller.session.cfg.autoRhythm();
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
      && r.section.startsWith('Feel:') && r.gone && r.buttons === 0, `hover help: ${JSON.stringify(r)}`);
  });

  await section('midiout', async () => {
    await evaluate(`document.getElementById('settingsBtn').click()`);
    await shot('settings');
    await evaluate(`document.getElementById('settingsDlg').close()`);
    const mo = await evaluate(`(async () => {
      const $ = (id) => document.getElementById(id), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      const set = (id, v) => { const el = $(id); el.value = v; el.dispatchEvent(new Event('input')); };
      const T = window.__driller, sent = [];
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
      const T = window.__driller;
      const { fake, restore } = await T.fakeMidiBridge();
      await sleep(50);
      const out = { pill: $('midiStatus').innerText, inputs: [...$('midiInput').options].map((o) => o.textContent), outputs: [...$('midiOutput').options].map((o) => o.textContent) };
      // two keyboards: the pill names the one in use (played on, or picked in Settings), none yet: that they're there
      fake.plug('input', { id: 'fake-in2', name: 'Second keyboard' });
      await sleep(50);
      out.two = $('midiStatus').innerText;
      fake.play('fake-in2', [0x90, 62, 90, 62, 0]);
      await sleep(50);
      out.played = $('midiStatus').innerText;
      const inSel = $('midiInput');
      inSel.value = [...inSel.options].find((o) => o.textContent === 'Bridge keyboard').value; inSel.dispatchEvent(new Event('change'));
      out.picked = $('midiStatus').innerText;
      inSel.value = 'all'; inSel.dispatchEvent(new Event('change'));
      fake.unplug('fake-in2');
      await sleep(50);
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
    check(r.two.includes('Inputs available') && r.played.includes('Second keyboard') && r.picked.includes('Bridge keyboard'),
      `the pill names the input in use: ${JSON.stringify([r.two, r.played, r.picked])}`);
    check(r.heard.join(' ') === '144,60,100 128,60,0', `a note on the bridge keyboard reaches the app: ${JSON.stringify(r.heard)}`);
    check(r.port === 'Bridge sound module' && r.sent.includes('144,64,90') && r.sent.includes('128,64,0') && r.hostOk, `MIDI out through the bridge, on its clock: ${JSON.stringify(r)}`);
    check(r.afterUnplug.includes('No MIDI'), `unplugging shows no MIDI: ${r.afterUnplug}`);
  });

  // Pause: Space pauses (the clock holds on the next beat), Space again counts in a bar and goes on; grading carries on
  // The page follows the session: idle (no empty stats), playing (sidebar left as it was, bigger chord), done
  // (the run's stats and log, until the settings change). The chart is a lead sheet: repeated chords greyed, % bars.
  await section('layout', async () => {
    const r = await evaluate(`(async () => {
      const $ = (id) => document.getElementById(id), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      const T = window.__driller, out = {};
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
    check(r.again.length > 0 && r.again.every((x) => x === '%' || x === 'Cmaj7'), `a chord written again is a greyed %: ${JSON.stringify(r)}`);
    check(r.idle[0] === 'idle' && !r.idle[1] && r.idle[2] > 300, `idle: setup, no stats or log, chart capped and scrolls: ${JSON.stringify(r)}`);
    check(r.playing[0] === 'playing' && !r.playing[1] && r.playing[2] > 300 && r.playing[3] === 'auto' && r.playing[4] > 70 && !r.icons,
      `playing: sidebar stays open (only the player compacts it), bigger chord, chart in its own frame: ${JSON.stringify(r)}`);
    check(r.done[0] === 'done' && r.done[1] && r.done[2] > 300 && r.done[3], `done: the run's stats and log stay up: ${JSON.stringify(r)}`);
    check(r.after[0] === 'idle' && !r.after[1], `changing the settings goes back to idle: ${JSON.stringify(r)}`);
    check(r.pct === '2/2', `a joined tile draws a bar line and a % for each repeated bar: ${JSON.stringify(r)}`);
  });

  // An open sidebar card keeps the sidebar's width (305px) whatever the window, 10px under Setup; a phone's the screen's width
  await section('sidecard', async () => {
    const at = {};
    for (const w of [1440, 800, 620, 390]) {
      await resize(w, 900); await new Promise((r) => setTimeout(r, 300));
      at[w] = await evaluate(`(() => { const a = window.__driller.app; a.setInstrument('bass4'); a.setMode('monitor'); const sec = document.getElementById('secMonitor'); sec.open = true;
        // a phone's open card lays out as its parts (a tab and a panel under the strip): its tab's top, its panel's width
        const tabs = !sec.getBoundingClientRect().width;
        const head = document.querySelector('.aside-head').getBoundingClientRect(), c = sec.getBoundingClientRect();
        const phone = getComputedStyle(document.querySelector('.aside-head')).display === 'contents';
        const top = tabs ? sec.querySelector('summary').getBoundingClientRect().top : c.top, w = tabs ? sec.querySelector('.sec-body').getBoundingClientRect().width : c.width;
        // a phone: no Setup heading (its head lays out as its parts), the tabs flush at the top of the sidebar, edge to edge
        const r = { tabs, w: Math.round(w), gap: Math.round(top - (phone ? document.querySelector('aside').getBoundingClientRect().top - 10 : head.bottom)), vw: innerWidth,
          title: document.querySelector('.aside-title').offsetParent !== null, foldAll: document.getElementById('collapseAll').offsetParent !== null };
        a.setInstrument('piano'); return r; })()`);
    }
    // a phone: the cards a strip of tabs in one row, one open at a time
    await resize(390, 900); await new Promise((r) => setTimeout(r, 300));
    const tabs = await evaluate(`(async () => { const a = window.__driller.app; a.setMode('comping');
      const $ = (id) => document.getElementById(id), tick = () => new Promise((r) => setTimeout(r, 50));
      $('secDrill').open = true; await tick(); $('secTime').querySelector('summary').click(); await tick();
      const shown = [...document.querySelectorAll('details.sec')].filter((d) => d.querySelector('summary').offsetParent);
      // a tab's outer edge: the card's box, or the open card's own tab (its card has none)
      const tops = shown.map((d) => Math.round((d.open ? d.querySelector('summary') : d).getBoundingClientRect().top));
      const r = { n: shown.length, oneRow: new Set(tops).size === 1, open: shown.filter((d) => d.open).map((d) => d.id).join(),
        ends: shown[0].classList.contains('tab-first') && shown[shown.length - 1].classList.contains('tab-last') };
      $('secTime').querySelector('summary').click(); await tick(); r.closed = shown.every((d) => !d.open);
      a.setMode('lines'); return r; })()`);
    await resize(); await new Promise((r) => setTimeout(r, 300));
    check(tabs.n === 4 && tabs.oneRow && tabs.open === 'secTime' && tabs.ends && tabs.closed, `sidecard: a phone's cards are one row of tabs, one open at a time: ${JSON.stringify(tabs)}`);
    await resize(); await new Promise((r) => setTimeout(r, 300));
    check([1440, 800, 620].every((w) => at[w].w === 305) && at[390].w > 305, `sidecard: an open card 305px wide (a phone: the screen's width): ${JSON.stringify(at)}`);
    check(Object.values(at).every((x) => x.gap === 10), `sidecard: 10px under Setup at every width (a phone: the tabs at the top): ${JSON.stringify(at)}`);
    check(!at[1440].title && at[1440].foldAll && !at[390].title && !at[390].foldAll, `sidecard: no Setup heading anywhere; a phone has no fold-all: ${JSON.stringify(at)}`);
    // the page's margins: the same at every width down to a phone (no narrower gutters at some widths), 10px under the header
    const gutter = async (w) => { await resize(w, 900); await new Promise((res) => setTimeout(res, 250)); return evaluate(`(() => { const p = getComputedStyle(document.querySelector('main')); return [p.paddingTop, p.paddingLeft, p.paddingRight].join(' '); })()`); };
    const gut = [await gutter(1440), await gutter(1050), await gutter(800)];
    await resize(); await new Promise((res) => setTimeout(res, 250));
    check(gut.every((g) => g === '10px 12px 12px'), `the page's margins stay put across widths: ${JSON.stringify(gut)}`);
  });

  // The piano's keys one fixed width at any window size: a wide window centres the piano, a narrow one scrolls it
  await section('pianowidth', async () => {
    const key = () => evaluate(`(() => { window.__driller.app.setInstrument('piano'); const k = document.querySelector('#kbd .k.w'), kb = document.getElementById('kbd').getBoundingClientRect(), sc = document.getElementById('instScroll');
      return { w: +k.getBoundingClientRect().width.toFixed(1), left: kb.left - sc.getBoundingClientRect().left, right: sc.getBoundingClientRect().right - kb.right, scrolls: sc.scrollWidth > sc.clientWidth + 1 }; })()`);
    const at = {};
    for (const w of [2400, 1440, 1100]) { await resize(w, 1000); await new Promise((r) => setTimeout(r, 300)); at[w] = await key(); }
    await resize(); await new Promise((r) => setTimeout(r, 300));
    check(at[2400].w === at[1440].w && at[1440].w === at[1100].w && Math.abs(at[1440].w - 26) < 1.5, `pianowidth: a white key the same width at 2400, 1440 and 1100px: ${JSON.stringify(at)}`);
    check(Math.abs(at[2400].left - at[2400].right) < 2 && !at[2400].scrolls && at[1100].scrolls, `pianowidth: a wide window centres the piano, a narrow one scrolls it: ${JSON.stringify(at)}`);
  });

  // A phone: the header one row (instrument, song, tempo, ⋯, Start), the tabs a bar along the bottom, the tools,
  // MIDI in the ⋯ sheet (the mixer opening in it), the tuner in the header; all back in the header when the window widens
  await section('phone', async () => {
    await resize(390, 844);
    await new Promise((r) => setTimeout(r, 300));
    const r = await evaluate(`(async () => {
      const $ = (id) => document.getElementById(id), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      const box = (el) => el.getBoundingClientRect();
      const shown = (el) => el.offsetParent !== null || getComputedStyle(el).position === 'fixed';
      const out = {};
      const hdr = box(document.querySelector('header'));
      const row = ['instBtn', 'hdrBpm', 'moreBtn', 'startBtn'].map((id) => box($(id)));
      out.pillGone = box($('hdrSong')).width === 0;
      out.noZoom = getComputedStyle(document.documentElement).touchAction === 'pan-x pan-y' && /maximum-scale=1/.test(document.querySelector('meta[name=viewport]').content);
      out.oneRow = row.every((b) => b.width > 0 && Math.abs((b.top + b.bottom) / 2 - (row[0].top + row[0].bottom) / 2) < 3 && b.bottom <= hdr.bottom);
      // the song's name on its own line under the row, the screen's width, opening the Changes under itself
      const line = box($('songLine')), name = $('songLineName');
      out.songLine = line.top >= Math.max(...row.map((b) => b.bottom)) && line.width > innerWidth - 40 && line.bottom <= hdr.bottom
        && name.textContent.length > 0 && name.textContent === $('hdrSongName').textContent && hdr.height < 100
        && $('songLineKey').textContent === $('hdrKey').textContent && getComputedStyle($('songLineKey')).color === getComputedStyle(document.body).getPropertyValue('--accent').trim().replace(/^#(..)(..)(..)$/, (_m, r, g, b) => \`rgb(\${parseInt(r, 16)}, \${parseInt(g, 16)}, \${parseInt(b, 16)})\`)
        && !!document.querySelector('#songLine .hs-ico svg');
      $('songLine').click(); await sleep(250); // its slide-in done
      out.lineAt = [Math.round(box($('songPop')).top), Math.round(box($('songLine')).bottom), $('songPop').hidden];
      out.lineOpens = !$('songPop').hidden && Math.abs(box($('songPop')).top - box($('songLine')).bottom - 8) < 2 && $('songLine').getAttribute('aria-expanded') === 'true';
      $('songLine').click(); await sleep(50);
      out.lineCloses = $('songPop').hidden;
      out.inSheet = ['mixBtn', 'settingsBtn', 'midiStatus'].every((id) => $('moreBody').contains($(id)));
      { const span = document.querySelector('#instName span'), sp = span.getBoundingClientRect(), b = box($('instBtn'));
        out.instName = { text: span.textContent, shown: sp.width > 0 && sp.right <= b.right }; }
      { // the tuner stays in the header's row (a bass: a piano has none); its card fits the screen
        window.__driller.app.setInstrument('bass4'); await sleep(50);
        const t = box($('tunerBtn')), r0 = box($('instBtn')), st = box($('startBtn'));
        $('tunerBtn').click(); await sleep(50); const pop = box($('tunerPop'));
        out.tuner = { inHeader: $('tunerBtn').closest('header') !== null && !$('moreBody').contains($('tunerBtn')), row: t.width > 0 && Math.abs(t.top - r0.top) < 3,
          fits: pop.left >= 0 && pop.right <= innerWidth && pop.top >= t.bottom, startIn: st.right <= innerWidth };
        $('tunerBtn').click(); window.__driller.app.setInstrument('piano'); await sleep(50); }
      out.pauseHidden = !shown($('pauseBtn'));
      const tabs = box(document.querySelector('header > .tabs'));
      out.tabsBottom = Math.abs(tabs.bottom - innerHeight) < 2 && tabs.height < 90;
      const tabBtns = [...document.querySelectorAll('header > .tabs .tab')].filter((t) => t.offsetParent !== null).map(box);
      out.tabsFull = tabs.width === innerWidth && tabBtns[0].left < 12 && tabBtns[tabBtns.length - 1].right > innerWidth - 12;
      // the tempo: its slider in the header beside the song, never dropped out of it; the song's pill no wider than its words,
      // the slider taking the room; it sets the tempo; nothing runs off the side
      // the metronome opens and closes the slider here too
      const sliding = () => $('hdrBpm').classList.contains('sliding');
      if (sliding()) $('hdrTempoMode').click();
      out.closed = box($('hdrTempoSlide')).width === 0;
      $('hdrTempoMode').click();
      const pill = box($('hdrBpm')), sl = $('hdrTempoSlide'), sb = box(sl);
      out.inline = sliding() && sb.width >= 36 && sb.top >= hdr.top && sb.bottom <= hdr.bottom && sb.left >= pill.left && sb.right <= pill.right;
      sl.value = '150'; sl.dispatchEvent(new Event('input', { bubbles: true })); await sleep(50);
      const num = $('hdrTempo'); out.numWhole = num.scrollWidth <= num.clientWidth + 1 && box(num).right <= pill.right;
      out.slid = window.__driller.app.settings.tempo === 150 && $('hdrTempo').value === '150';
      out.noSpill = document.documentElement.scrollWidth <= innerWidth && box($('startBtn')).right <= innerWidth;
      $('tabComping').click(); await sleep(50);
      out.tabWorks = document.body.classList.contains('comping') || window.__driller.app.settings.mode === 'comping';
      $('tabLines').click();
      $('moreBtn').click(); await sleep(50);
      out.opened = !$('moreSheet').hidden && $('moreBtn').getAttribute('aria-expanded') === 'true';
      $('mixBtn').click(); await sleep(50);
      out.mixInline = !$('mixPanel').hidden && getComputedStyle($('mixPanel')).position === 'static';
      document.querySelector('#moreSheet .more-panel').dispatchEvent(new Event('pointerdown', { bubbles: true }));
      out.mixStays = !$('mixPanel').hidden;
      $('moreClose').click(); await sleep(50);
      out.closed = $('moreSheet').hidden && $('mixPanel').hidden;
      return out;
    })()`);
    await shot('phone');
    // a half-screen window or an iPad in portrait: the tabs along the bottom, the header two rows at most
    const rows = async (w) => { await resize(w, 900); await new Promise((r) => setTimeout(r, 300));
      return evaluate(`(() => { const hdr = document.querySelector('header'), tops = new Set();
        // the widest it gets: the tempo's slider open, Resume and Stop for Pause and Start
        const $ = (id) => document.getElementById(id), p = $('pauseBtn'), st = $('startBtn'), was = [p.textContent, st.textContent, p.disabled];
        const flip = !$('hdrBpm').classList.contains('sliding'); if (flip) $('hdrTempoMode').click();
        p.textContent = '▶ Resume'; st.textContent = '■ Stop'; p.disabled = false;
        const lines = {};
        for (const el of hdr.querySelectorAll(':scope > *, :scope > .hdr-transport > button, :scope > .now-song > *')) {
          const b = el.getBoundingClientRect(), cs = getComputedStyle(el);
          if (b.width && b.height && cs.position !== 'fixed' && cs.visibility !== 'hidden' && !el.matches('.hdr-transport, .now-song, .song-line')) {
            const t = Math.round(b.top / 20); tops.add(t); (lines[t] ||= []).push(b); } }
        // the widest hole between two neighbours on a row
        let gap = 0;
        for (const bs of Object.values(lines)) { bs.sort((a, b) => a.left - b.left); for (let i = 1; i < bs.length; i++) gap = Math.max(gap, bs[i].left - bs[i - 1].right); }
        if (flip) $('hdrTempoMode').click(); p.textContent = was[0]; st.textContent = was[1]; p.disabled = was[2];
        return { rows: tops.size, gap: Math.round(gap), spill: document.documentElement.scrollWidth > innerWidth || [...hdr.querySelectorAll('button, input')].some((x) => x.getBoundingClientRect().right > innerWidth + 1), tabsFixed: getComputedStyle(hdr.querySelector(':scope > .tabs')).position === 'fixed' }; })()`); };
    const mid = {};
    for (const w of [360, 390, 480, 593, 610, 650, 740, 800, 820, 900, 960, 980, 1080, 1200, 1400, 1421, 1500, 1572, 1700, 1920]) mid[w] = await rows(w);
    // a bass: the Tuner in the header too, and MIDI's name the widest it gets
    await evaluate(`(() => { window.__driller.app.setInstrument('bass4'); const m = document.querySelector('#midiStatus .midi-name'); m.dataset.was = m.textContent; m.textContent = 'No Web MIDI'; })()`);
    for (const w of [390, 593, 610, 960, 980, 1080, 1421, 1572, 690]) mid['bass' + w] = await rows(w);
    await evaluate(`(() => { document.getElementById('hdrTempoMode').click(); scrollTo(0, 0); })()`);
    await shot('header-bass');
    await evaluate(`document.getElementById('hdrTempoMode').click()`);
    await evaluate(`(() => { const m = document.querySelector('#midiStatus .midi-name'); m.textContent = m.dataset.was; window.__driller.app.setInstrument('piano'); })()`);
    mid[680] = await rows(680);
    // the slider closed (Tap shown): the tempo's controls all inside its pill, clear of ⋯, the song's pill still readable
    const fits = {};
    for (const pw of [360, 375, 390, 402, 430, 600]) {
      await resize(pw, 874); await new Promise((r) => setTimeout(r, 300));
      fits[pw] = await evaluate(`(() => { const $ = (id) => document.getElementById(id), b = (id) => $(id).getBoundingClientRect();
        if ($('hdrBpm').classList.contains('sliding')) $('hdrTempoMode').click();
        const pill = b('hdrBpm'), more = b('moreBtn'), inst = b('instBtn');
        const inside = ['hdrTempoMode', 'hdrTempo', 'hdrMetro', 'hdrTap'].every((id) => { const x = b(id); return x.width > 0 && x.left >= pill.left - 0.5 && x.right <= pill.right + 0.5; });
        // the metronome and number at the pill's left, play and Tap at its right
        const ends = b('hdrTempoMode').left - pill.left < 14 && pill.right - b('hdrTap').right < 10 && b('hdrMetro').left - b('hdrTempo').right >= 0;
        // one width, on the right beside ⋯; the slider open, it grows left across the row's room
        const w0 = pill.width; $('hdrTempoMode').click(); const open = b('hdrBpm'), sw = b('hdrTempoSlide').width; $('hdrTempoMode').click();
        const fixed = Math.abs(w0 - 132) < 1 && more.left - pill.right < 12 && open.left - inst.right < 12 && Math.abs(open.right - pill.right) < 1 && sw >= open.width - 120;
        return { inside, ends, fixed, w: Math.round(w0), clear: pill.right <= more.left + 0.5 && inst.right <= pill.left + 0.5 }; })()`);
    }
    await shot('header-mid');
    await resize();
    await new Promise((r) => setTimeout(r, 300));
    const w = await evaluate(`(() => ({ back: !!document.querySelector('header > .hdr-tools') && !!document.querySelector('header > .tuner-wrap') && document.getElementById('midiStatus').parentElement.tagName === 'HEADER',
      more: getComputedStyle(document.getElementById('moreBtn')).display === 'none',
      tabs: getComputedStyle(document.querySelector('header > .tabs')).position !== 'fixed' }))()`);
    check(r.pillGone && r.songLine && r.lineOpens && r.lineCloses, `phone: no song pill; the song (icon, name, key in green) on a line of its own under the header's row; it opens and closes the Changes: ${JSON.stringify(r)}`);
    check(r.oneRow && r.pauseHidden, `phone: the header is one row (instrument, tempo, ⋯, Start), no Pause till it plays: ${JSON.stringify(r)}`);
    check(r.noZoom, `phone: the page can't be zoomed: pinch and double-tap off (touch-action), no zoom on a field's focus (maximum-scale): ${JSON.stringify(r)}`);
    check(r.tabsFull, `phone: the tabs fill the bar's width: ${JSON.stringify(r)}`);
    check(r.closed && r.inline && r.numWhole && r.slid && r.noSpill, `phone: the metronome opens and closes the tempo's slider, in the header; it sets the tempo; the number whole; nothing off the side: ${JSON.stringify(r)}`);
    check(r.tabsBottom && r.tabWorks, `phone: the tabs are a bar along the bottom, and switch tabs: ${JSON.stringify(r)}`);
    check(r.instName.text === 'Piano' && r.instName.shown, `phone: the instrument's name beside its icon: ${JSON.stringify(r.instName)}`);
    check(r.tuner.inHeader && r.tuner.row && r.tuner.fits && r.tuner.startIn, `phone: the tuner stays in the header's row, its card on screen: ${JSON.stringify(r.tuner)}`);
    check(r.inSheet && r.opened && r.mixInline && r.mixStays && r.closed, `phone: ⋯ opens a sheet with the tools and MIDI; the mixer opens in it and stays while the sheet is used; Done closes both: ${JSON.stringify(r)}`);
    check(Object.entries(mid).every(([w, m]) => { const px = +w.replace('bass', ''); return (px > 960 || px <= 600 ? m.rows <= 1 : m.rows <= 2) && !m.spill && (px > 1420 ? !m.tabsFixed : (px <= 600 || m.gap < 24) && m.tabsFixed); }), `narrow windows: the header one row down to 960px (the tabs in it above 1420px, along the bottom below), two at most below with no hole: ${JSON.stringify(mid)}`);
    check(Object.values(fits).every((f) => f.inside && f.ends && f.fixed && f.clear), `phone: the tempo's pill one width, on the right beside ⋯ (its slider open, across the row's room); metronome and number on its left, play and Tap on its right, all inside it: ${JSON.stringify(fits)}`);
    check(w.back && w.more && w.tabs, `wider again: the tools, tuner and MIDI are back in the header, no ⋯, tabs in the header: ${JSON.stringify(w)}`);
  });

  await section('pause', async () => {
    const p = await evaluate(`(async () => {
      const $ = (id) => document.getElementById(id), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      const set = (id, v) => { const el = $(id); el.value = v; el.dispatchEvent(new Event('input')); };
      const space = () => window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space', key: ' ', bubbles: true }));
      set('exercise', 'guide-half');
      const T = window.__driller;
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
    check(p.stopped && !p.dialogOpen && p.pauseOff && p.log.slice(0, 4).join() === 'good,good,good,good', `grading carries on after the pause; Space stops when set to, no evaluation when stopped by hand: ${JSON.stringify(p)}`);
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
      const T = window.__driller, S = T.session;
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
    // the mouse over a chord: a play badge on its corner, whole (not clipped by the label), gone when it leaves
    const at = await evaluate(`(() => {
      document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
      const sp = document.querySelector('#chart .bar .chords span[data-beat="4"]') ?? document.querySelector('#chart .bar .chords span[data-beat]');
      sp.scrollIntoView({ block: 'center' });
      const r = sp.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    })()`);
    await hover(at.x, at.y);
    await evaluate(`new Promise((r) => setTimeout(r, 200))`);
    const cue = await evaluate(`(() => {
      const c = document.querySelectorAll('#chart .play-cue'), sp = document.querySelector('#chart .chords span.hover');
      if (c.length !== 1 || !sp) return { n: c.length, hov: !!sp };
      const r = c[0].getBoundingClientRect(), s = sp.getBoundingClientRect();
      const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return { n: 1, w: Math.round(r.width), nearCorner: Math.abs(r.left + r.width / 2 - s.right) < 12 && Math.abs(r.top + r.height / 2 - s.top) < 12 && r.top >= sp.closest('.bar').getBoundingClientRect().top,
        tile: c[0].parentElement === sp.closest('.bar') };
    })()`);
    await shot('hover-play');
    await hover(2, 2);
    await evaluate(`new Promise((r) => setTimeout(r, 100))`);
    const gone = await evaluate(`document.querySelectorAll('#chart .play-cue').length === 0`);
    check(cue.n === 1 && cue.w === 17 && cue.nearCorner && cue.tile && gone, `hovering a chord puts a play badge on its corner: ${JSON.stringify({ ...cue, gone })}`);
  });

  // Clicking a chord on the chart starts there, after a bar's count-in; nothing before it is graded
  // The chord stepper: ‹ › and ← → walk the chart with the band stopped, lighting each chord's targets
  await section('rootmark', async () => {
    const r = await evaluate(`(async () => {
      const $ = (id) => document.getElementById(id), sleep = (ms) => new Promise((r) => setTimeout(r, ms)), S = window.__driller.app.settings;
      const roots = () => [...new Set([...document.querySelectorAll('#kbd .k.root')].map((k) => +k.dataset.m % 12))].join();
      const out = {};
      out.idle = roots();
      $('stepNext').click(); out.dm = roots(); out.count = document.querySelectorAll('#kbd .k.root').length;
      $('stepNext').click(); out.g = roots();
      $('rootBtn').click(); out.off = [roots(), S.showRoot, $('rootBtn').getAttribute('aria-pressed')].join('|');
      $('stepNext').click(); out.offStep = roots();
      $('rootBtn').click(); out.on = [roots(), S.showRoot].join('|');
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); out.escaped = roots();
      $('hints').checked && $('hints').click();
      $('startBtn').click();
      for (let i = 0; i < 60 && !roots(); i++) await sleep(50);
      out.playing = [roots(), $('nowChord').textContent].join('|');
      $('rootBtn').click(); out.liveOff = roots(); $('rootBtn').click(); out.liveOn = roots();
      for (let i = 0; i < 160 && $('nowChord').textContent === 'Dm7'; i++) await sleep(50);
      out.next = [roots(), $('nowChord').textContent].join('|');
      $('startBtn').click(); if ($('summary').open) $('summary').close();
      out.stopped = roots();
      $('hints').click();
      return out;
    })()`);
    check(r.idle === '' && r.dm === '2' && r.count === 7 && r.g === '7' && r.escaped === '', `root: marked on the piano as the chart is stepped: ${JSON.stringify(r)}`);
    check(r.off === '|false|false' && r.offStep === '' && r.on === '0|true', `root: the pill switches it off and on: ${JSON.stringify(r)}`);
    check(r.playing === '2|Dm7' && r.liveOff === '' && r.liveOn === '2' && r.next === '7|G7' && r.stopped === '', `root: follows the band, Targets off too, clears on Stop: ${JSON.stringify(r)}`);
    await evaluate(`(() => { const $ = (id) => document.getElementById(id); $('tabComping').click(); $('stepNext').click(); $('stepNext').click(); })()`);
    await shot('rootmark');
  });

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
      key('ArrowLeft'); out.repeat = view(); key('ArrowRight'); // the repeated Cmaj7: a stop of its own, a bar each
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
    check(r.first.chord === 'Dm7' && r.first.pos === '1 / 4' && r.first.cur === 'bar-0' && r.first.sug === 1 && /line: F/.test(r.first.targets),
      `stepper: › shows the first chord, its bar and the line's target: ${JSON.stringify(r.first)}`);
    check(r.second.chord === 'G7' && r.second.pos === '2 / 4' && r.second.cur === 'bar-1', `stepper: → steps on: ${JSON.stringify(r.second)}`);
    check(r.last.pos === '4 / 4' && r.last.cur === 'bar-3' && /^Cmaj7$|^CΔ7$|^Cmaj7/.test(r.last.chord), `stepper: ← wraps round to the last chord: ${JSON.stringify(r.last)}`);
    check(r.repeat.pos === '3 / 4' && r.repeat.cur === 'bar-2' && r.repeat.chord === r.last.chord, `stepper: a chord repeated in the next bar is stepped bar by bar: ${JSON.stringify(r.repeat)}`);
    check(r.comp.pos === '4 / 4' && r.comp.sug >= 3 && /best|smoothest/.test(r.comp.targets) && r.comp.fig, `stepper: Comping shows the suggested voicing: ${JSON.stringify(r.comp)}`);
    check(r.hiddenWhilePlaying && r.stepAfterStart === '' && r.arrowWhilePlaying === '' && r.shownAfterStop,
      `stepper: hidden while playing, back after Stop: ${JSON.stringify(r)}`);
    check(r.escaped.pos === '' && r.escaped.cur === null && r.escaped.sug === 0, `stepper: Escape leaves it: ${JSON.stringify(r.escaped)}`);
    await evaluate(`document.getElementById('stepNext').click()`);
    await shot('stepper');
    // Lines: a stop sounds the line's note alone, never a chord; Solo: nothing sounds, the score scrubs to the stop
    const sc = await evaluate(`(async () => {
      const $ = (id) => document.getElementById(id), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      const set = (id, v) => { const el = $(id); el.value = v; el.dispatchEvent(new Event('input')); };
      const app = window.__driller.app, out = {};
      app.endStep();
      $('tabLines').click(); $('lineTargets').click();
      $('stepNext').click();
      out.targetSound = app.stepSound.length;
      app.endStep();
      set('preset', 'blues');
      $('lineSolo').click();
      const bars = () => [...$('fbScore').querySelectorAll('svg text')].map((t) => t.textContent).filter((t) => /^[A-G]/.test(t));
      // the solo over the blues drawn (not the last score still up: it has notes too)
      for (let i = 0; i < 300 && !($('fbScore').querySelector('svg .vf-stavenote') && bars()[0] === 'C7'); i++) await sleep(50);
      out.top = bars().slice(0, 2).join(' ');
      const window0 = JSON.stringify(bars());
      let moved = false, lit = true, any = 0;
      const staves = new Set([$('fbScore').querySelectorAll('.vf-stave').length]), heights = new Set([$('fbScore').offsetHeight]);
      const stops = window.__driller.app.chart.segments.length;
      for (let k = 0; k < stops; k++) {
        $('stepNext').click();
        for (let i = 0; i < 40 && app.scoreKey === ''; i++) await sleep(25);
        await sleep(60);
        if (JSON.stringify(bars()) !== window0) moved = true;
        // the last bars too: the window filled with what comes round next, so the card never changes height
        staves.add($('fbScore').querySelectorAll('.vf-stave').length); heights.add($('fbScore').offsetHeight);
        // the notes lit are the stop's: on the score, and inside its span
        const span = app.stepSpan(), ns = app.scoreSolo.chorus(0);
        const now = [...new Set([...$('fbScore').querySelectorAll('.now')].map((n) => [...n.classList].find((c) => /^n\\d+$/.test(c))).filter(Boolean).map((c) => +c.slice(1)))];
        any += now.length;
        lit &&= now.every((i) => app.scoreStep.includes(i) && ns[i].beat >= span.from - 1e-6 && ns[i].beat < span.to - 1e-6) && (now.length > 0) === (app.scoreStep.length > 0);
        if (app.stepSound.length) out.soloSound = app.stepSound.slice();
      }
      out.moved = moved; out.lit = lit && any > 0; out.staves = [...staves]; out.heights = [...heights];
      app.endStep();
      await sleep(100);
      out.back = JSON.stringify(bars()) === window0 && !$('fbScore').querySelector('.vf-stavenote.now');
      set('preset', '251-long');
      $('lineTargets').click();
      return out;
    })()`);
    check(sc.targetSound === 1, `stepper: Lines sounds the line's note alone, no chord under it: ${JSON.stringify(sc)}`);
    // the last stop of the blues: its last bars, then the top again
    await evaluate(`(async () => {
      const $ = (id) => document.getElementById(id), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      const set = (id, v) => { const el = $(id); el.value = v; el.dispatchEvent(new Event('input')); };
      set('preset', 'blues'); $('lineSolo').click();
      for (let i = 0; i < 300 && !$('fbScore').querySelector('svg .vf-stavenote'); i++) await sleep(50);
      $('stepPrev').click(); // wraps round to the last chord
      await sleep(400);
    })()`);
    await shot('stepper-wrap');
    await evaluate(`(() => { const set = (id, v) => { const el = document.getElementById(id); el.value = v; el.dispatchEvent(new Event('input')); };
      window.__driller.app.endStep(); set('preset', '251-long'); document.getElementById('lineTargets').click(); })()`);
    check(sc.staves.length === 1 && sc.heights.length === 1, `stepper: the score's window keeps its bars and height to the end (what comes round next fills it): ${JSON.stringify(sc)}`);
    check(sc.moved && sc.lit && !sc.soloSound && sc.back, `stepper: Solo scrubs the score to each stop, its notes lit, nothing sounded; Escape back to the top: ${JSON.stringify(sc)}`);
  });

  // Chords on any beat, meters per bar, the chart builder, and looping a section
  await section('charts', async () => {
    const r = await evaluate(`(async () => {
      const $ = (id) => document.getElementById(id), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      const set = (id, v) => { const el = $(id); el.value = v; el.dispatchEvent(new Event('input')); };
      const T = window.__driller, out = {};
      // the builder opens on the chart, one cell a beat
      $('buildChords').click();
      const cells = () => [...document.querySelectorAll('#bldGrid .bld-cell')];
      out.open = $('builder').open; out.cells = cells().length; out.first = cells()[0].value;
      // bar 2 into 3/4; then four chords a beat each in bar 1, typed; no root/quality palette
      const meter = document.querySelector('#bldGrid .bld-meter[data-bar="1"]');
      meter.value = '3'; meter.dispatchEvent(new Event('change', { bubbles: true }));
      out.bar2 = document.querySelectorAll('#bldGrid .bld-bar[data-bar="1"] .bld-cell').length;
      const type = (i, v) => { const c = cells()[i]; c.focus(); c.value = v; c.dispatchEvent(new Event('input', { bubbles: true })); };
      type(1, 'A7'); type(2, 'Xq'); out.bad = cells()[2].classList.contains('bad') && $('bldOk').disabled;
      out.noPalette = !$('bldRoots') && !$('bldQuals') && !document.querySelector('#builder .bld-palette');
      // "/" after a chord's name is its slash (left to the box to type); on an empty beat it holds and moves on
      const slash = (i) => cells()[i].dispatchEvent(new KeyboardEvent('keydown', { key: '/', bubbles: true, cancelable: true }));
      type(2, 'C'); cells()[2].setSelectionRange(1, 1);
      out.slashTyped = slash(2) && document.activeElement === cells()[2] && cells()[2].value === 'C';
      type(2, 'C/E'); out.slashOk = !cells()[2].classList.contains('bad') && $('bldText').textContent.includes('C/E');
      type(2, ''); out.slashHolds = !slash(2) && document.activeElement === cells()[3];
      type(2, 'Dm7');
      cells()[2].dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
      out.movedOn = document.activeElement === cells()[3];
      type(3, 'G7');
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
    check(r.bad && r.noPalette && r.movedOn && /A7 Dm7 G7/.test(r.preview), `builder: typing, mistakes flagged, Enter moves on, no palette: ${JSON.stringify({ noPalette: r.noPalette, movedOn: r.movedOn, preview: r.preview })}`);
    check(r.slashTyped && r.slashOk && r.slashHolds, `builder: "/" types a slash chord after a name, holds on an empty beat: ${JSON.stringify({ typed: r.slashTyped, ok: r.slashOk, holds: r.slashHolds })}`);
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
      const T = window.__driller, out = {};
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
      // "," on the "and" joins the beat again, and "," splits it
      cell(1, 2, true).dispatchEvent(new KeyboardEvent('keydown', { key: ',', bubbles: true, cancelable: true }));
      out.joined = !cell(1, 2, true) && $('bldText').textContent;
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
    check(r.clash && /Dm7 \|$/.test(r.joined || '') && r.keyJoined, `two chords in a beat flagged; "," on the "and" joins it again: ${JSON.stringify({ clash: r.clash, joined: r.joined, keyJoined: r.keyJoined })}`);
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
      const T = window.__driller, out = {};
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
      const T = window.__driller, tip = $('chartTip');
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
      const T = window.__driller;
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

  // Practice chords (Comping): 13 → alt splits the V, Approach adds a chord before each change; both reach the grader
  // The root rule (once Root OK): Dial · Keep · Free on its row in What's graded, per drill; Free lets every style give
  // a free colour up for the root, the chips and the session follow; Together's left hand has it too; not on Lines
  await section('rootok', async () => {
    const r = await evaluate(`(async () => {
      const $ = (id) => document.getElementById(id), app = window.__driller.app;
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
      out.graded = window.__driller.session?.grading.grader?.drill?.id;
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

  // Mu, from its template: stacks on the right hand alone (4ths over the 3rd, close over the root), the 3rd preferred
  // on the bottom; the builder shows both, Prefer flips, and the saved drill suggests and grades E | D G C on Cmaj7
  await section('mu', async () => {
    const r = await evaluate(`(async () => {
      const $ = (id) => document.getElementById(id), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      const T = window.__driller, before = localStorage.getItem('driller-voicings');
      window.__muBefore = before;
      const pressedIn = (k) => $('vbForm').querySelector('.seg[data-k=' + k + '] [aria-pressed=true]')?.dataset.v;
      $('tabComping').click(); $('handWide').click();
      $('vbNew').click();
      const tpl = $('vbTemplate'); tpl.value = 'mu'; tpl.dispatchEvent(new Event('change'));
      const out = { spec: (({ notes, lhNotes, stackHand, stacks, preferBottom, bottom }) => JSON.stringify({ notes, lhNotes, stackHand, stacks, preferBottom, bottom }))(T.app.voicer.current()) };
      out.stackHand = pressedIn('stackHand'); out.prefer = pressedIn('preferBottom');
      out.glance = [...document.querySelectorAll('.vg-lines > *')].map((e) => e.textContent).filter((t) => /Stacks|Bottom/.test(t)).join(' | ');
      $('vbForm').querySelector('[data-k=preferBottom][data-v=none]').click();
      out.either = String(T.app.voicer.current().preferBottom) + ' ' + pressedIn('preferBottom');
      $('vbForm').querySelector('[data-k=preferBottom][data-v="3"]').click();
      out.back = T.app.voicer.current().preferBottom;
      T.app.voicer.showPreview();
      out.status = $('vbStatus').className;
      window.__muOut = out;
      $('vbForm').querySelector('[data-k=stackHand]').scrollIntoView({ block: 'center' });
      return out;
    })()`);
    await shot('mu-builder');
    const r2 = await evaluate(`(async () => {
      const $ = (id) => document.getElementById(id), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      const T = window.__driller, before = window.__muBefore, out = window.__muOut;
      $('vbName').value = 'Smoke Mu'; $('vbName').dispatchEvent(new Event('input'));
      $('vbSave').click();
      out.drill = $('exercise').value;
      const set = (id, v) => { const el = $(id); el.value = v; el.dispatchEvent(new Event('input')); };
      set('preset', 'custom'); set('chartText', '| Cmaj7 | Dm7 |'); set('key', 'default');
      $('startBtn').click();
      const S = T.session;
      const at = async (beat) => { const t = S.tempoMap.beatToTime(beat); while (T.heardNow() < t) await sleep(2); };
      const down = (ns) => ns.forEach((n, i) => T.app.noteOn(n, 90, performance.now() + i * 8));
      const up = (ns) => ns.forEach((n) => T.app.noteOff(n));
      await at(0.1); down([52, 62, 67, 72]); // Cmaj7: E | D G C
      await at(3.8); up([52, 62, 67, 72]); down([50, 64, 65, 69]); // Dm7: D | E F A, the root under 2 b3 5
      await at(4.6); up([50, 64, 65, 69]);
      T.app.stop(false);
      out.log = [...document.querySelectorAll('#log div')].reverse().map((d) => d.className.split(' ')[0]).join();
      const conf = window.confirm; window.confirm = () => true;
      $('vbEdit').click(); $('vbDelete').click(); window.confirm = conf;
      if (before === null) localStorage.removeItem('driller-voicings'); else localStorage.setItem('driller-voicings', before);
      return out;
    })()`);
    Object.assign(r, r2);
    if (VERBOSE) console.log(r);
    check(r.spec === '{"notes":4,"lhNotes":1,"stackHand":"rh","stacks":[[5,5],[2,3]],"preferBottom":"3","bottom":["R","3"]}', 'mu: the template\'s rules: ' + r.spec);
    check(r.stackHand === 'rh' && r.prefer === '3', 'mu: Stacks on the right hand, the 3rd preferred: ' + r.stackHand + ' ' + r.prefer);
    check(/right hand P4 P4/.test(r.glance) && /3 first/.test(r.glance), 'mu: Your rules says so: ' + r.glance);
    check(r.either === 'null none' && r.back === '3', 'mu: Prefer flips: ' + r.either + ' / ' + r.back);
    check(r.status.includes('good') && r.drill.startsWith('my:'), 'mu: the preview finds voicings; saved under Mine: ' + r.status + ' ' + r.drill);
    check(r.log.startsWith('good,good'), 'mu: both forms graded right (E | D G C, D | E F A): ' + r.log);
  });

  // The player's own voicings: built from a template, saved under Mine, graded by its rules (and why not), edited to
  // two hands, kept across a reload's storage, deleted; Mine with nothing built opens the builder
  await section('voicings', async () => {
    const r = await evaluate(`(async () => {
      const $ = (id) => document.getElementById(id), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      const set = (id, v) => { const el = $(id); el.value = v; el.dispatchEvent(new Event('input')); };
      const pressed = (seg) => $(seg).querySelector('[aria-pressed=true]')?.dataset.v;
      const chips = () => [...$('exRules').querySelectorAll('.rchip')].map((b) => b.textContent).join();
      const T = window.__driller;
      const before = localStorage.getItem('driller-voicings');
      $('tabComping').click(); $('handLeft').click(); set('compRange', 'full'); set('handSpan', '14');
      const out = { newShown: !$('vbActions').hidden && !$('vbNew').hidden, editPreset: !$('vbEdit').hidden };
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
      out.stored = JSON.parse(localStorage.getItem('driller-voicings') || '[]').map((x) => x.name).join();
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
      out.afterDelete = $('exercise').value + ' ' + localStorage.getItem('driller-voicings');
      $('compLevelSeg').querySelector('[data-v=mine]').click();
      out.mineOpens = $('voicer').open + ' ' + $('vbTitle').textContent + ' ' + $('vbDelete').hidden + ' ' + pressed('compLevelSeg');
      $('vbCancel').click();
      if (before === null) localStorage.removeItem('driller-voicings'); else localStorage.setItem('driller-voicings', before);
      return out;
    })()`);
    if (VERBOSE) console.log(r);
    check(r.newShown && r.editPreset && r.open && r.title === 'New voicing' && r.root === 'bottom', `builder opens; a template sets the rules: ${JSON.stringify(r)}`);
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
      const $ = (id) => document.getElementById(id), V = window.__driller.app.voicer;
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
    check(rs.fresh === true && rs.changed === false && rs.after === '4 any 12 11 Kept true Reset: every rule back to the default.', `Reset puts the rules back, keeps the name: ${JSON.stringify(rs)}`);
    const eh = await evaluate(`(() => {
      const $ = (id) => document.getElementById(id), V = window.__driller.app.voicer;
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
      const $ = (id) => document.getElementById(id), V = window.__driller.app.voicer;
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
          window.__driller.app.voicer.showPreview(); $('vbName').blur();
          ${name === 'voicer-two-hands' ? "$('voicer').scrollTop = 300;" : "$('vbForm').querySelector('[data-k=width][data-v=\"10-16\"]').click();"}
          $('vbForm').querySelector('${hover}').dispatchEvent(new PointerEvent('pointerover', { bubbles: true }));
        })()`);
        await shot(name);
        await evaluate(`document.getElementById('vbCancel').click()`);
      }
    }
  });

  // A preset's rules as a voicing of the player's own: the pencil on a built-in opens a copy in the builder (named,
  // what it can't say yet, Reset back to the preset's rules); saved under Mine, the preset itself untouched
  await section('presetcopy', async () => {
    const r = await evaluate(`(() => {
      const $ = (id) => document.getElementById(id), T = window.__driller;
      const set = (id, v) => { const el = $(id); el.value = v; el.dispatchEvent(new Event('input')); };
      const before = localStorage.getItem('driller-voicings');
      $('tabComping').click(); $('handLeft').click(); set('exercise', 'lh-rootless-4');
      const out = { pencil: !$('vbEdit').hidden, tip: $('vbEdit').dataset.tip };
      $('vbEdit').click();
      const V = T.app.voicer, cur = () => V.current();
      out.open = $('voicer').open; out.title = $('vbTitle').textContent; out.name = $('vbName').value; out.del = $('vbDelete').hidden;
      out.note = $('vbNote').textContent; out.rules = cur().notes + ' ' + cur().root + ' ' + cur().bottom.join('') + ' ' + cur().maxSpan + ' ' + cur().forms;
      out.resetOff = $('vbReset').disabled;
      // tones by kind of chord: the half-diminished tab holds the 11 for the 9; Same as All drops it, Reset brings it back
      const tab = (k) => $('vbForm').querySelector('[data-tab="' + k + '"]');
      out.marked = ['half', 'dim', 'minor', 'major'].map((k) => tab(k).classList.contains('own')).join();
      tab('half').click();
      const need = (r) => $('vbForm').querySelector('[data-k="kt:half:' + r + '"] [aria-pressed=true]')?.dataset.v;
      out.half = ['9', '11', '5'].map(need).join() + ' ' + $('vbForm').querySelectorAll('.vb-tone.own').length + ' ' + !!$('vbForm').querySelector('[data-k="kt:half:R"]');
      $('vbForm').querySelector('[data-k="kt:half:13"] [data-v=written]').click();
      out.halfSet = cur().kinds.half[13];
      $('vbForm').querySelector('.vb-kclear').click();
      out.cleared = JSON.stringify(cur().kinds.half ?? null) + ' ' + tab('half').classList.contains('own');
      $('vbReset').click();
      out.back = JSON.stringify(cur().kinds.half);
      tab('all').click();
      out.oneEach = $('vbForm').querySelector('[data-k=oneEach]').getAttribute('aria-pressed') + ' ' + $('vbForm').querySelector('[data-k="tone:11"] [aria-pressed=true]')?.dataset.v;
      $('vbForm').querySelector('[data-k="tone:13"][data-v=never]').click();
      out.changed = cur().tones[13] + ' ' + $('vbReset').disabled + ' ' + $('vbNote').textContent.startsWith('A copy');
      $('vbReset').click();
      out.reset = cur().tones[13] + ' ' + $('vbReset').disabled + ' ' + $('vbNote').textContent;
      $('vbForm').querySelector('[data-k="tone:13"][data-v=never]').click();
      $('vbSave').click();
      out.saved = !$('voicer').open + ' ' + $('exercise').value.startsWith('my:') + ' ' + $('exercise').selectedOptions[0]?.textContent;
      out.presetKept = [...$('exercise').options].some((o) => o.value === 'lh-rootless-4') || T.app.levelDrills('left', 'fundamentals').some((d) => d.id === 'lh-rootless-4');
      out.stored = JSON.parse(localStorage.getItem('driller-voicings') || '[]').map((x) => x.name + ':' + x.tones[13]).join();
      // a copy reopened is the player's own: Edit voicing, Delete shown, no copy note
      $('vbEdit').click();
      out.reopen = $('vbTitle').textContent + ' ' + !$('vbDelete').hidden + ' ' + $('vbNote').hidden;
      $('vbCancel').click();
      // a new voicing opens with no stack check (the pickers' 4ths aren't the player's); an untouched Add shows it first
      $('vbNew').click();
      out.freshStatus = JSON.stringify($('vbStackStatus').textContent);
      $('vbForm').querySelector('[data-stack-add]').click();
      out.freshAdd = (cur().stacks.length ? 'added' : 'shown:' + ($('vbStackStatus').textContent.length > 0));
      $('vbCancel').click();
      // the drill row's trash deletes it (asked first: No keeps it), back to the sub-tab's default; hidden on a preset
      const conf = window.confirm;
      out.delShown = !$('vbDel').hidden;
      window.confirm = () => false; $('vbDel').click();
      const keptMine = $('exercise').value.startsWith('my:');
      window.confirm = () => true; $('vbDel').click();
      window.confirm = conf;
      out.deleted = keptMine + ' ' + !$('exercise').value.startsWith('my:') + ' ' + JSON.parse(localStorage.getItem('driller-voicings') || '[]').length + ' ' + $('vbDel').hidden;
      // guide-tone pairs copy exactly; So What can't yet
      set('exercise', 'lh-guide-pairs'); $('vbEdit').click();
      out.exact = $('vbNote').textContent; $('vbCancel').click();
      $('handWide').click(); set('exercise', 'wide-upper'); $('vbEdit').click();
      out.close = $('vbNote').textContent; $('vbCancel').click();
      // So What: exact, its stacks as chips, Neighbours stepping aside, As built; your own stack added, then all off
      set('exercise', 'wide-so-what'); $('vbEdit').click();
      const F = $('vbForm');
      out.sowhat = $('vbNote').textContent.includes('the same rules') + ' ' + [...F.querySelectorAll('.vb-stack')].map((b) => b.textContent.replace(' ×', '')).join('|')
        + ' ' + F.textContent.includes('set by your stacks') + ' ' + F.querySelector('[data-k=forms] [aria-pressed=true]')?.dataset.v;
      // the picker checks a stack before it's added: too far apart can't; too wide says the width will grow
      const pick = (vals) => F.querySelectorAll('select[data-stack-at]').forEach((x, i) => { x.value = vals[i]; x.dispatchEvent(new Event('change', { bubbles: true })); });
      const status = () => $('vbStackStatus').textContent;
      pick(['5', '9', '5', '4']);
      out.apart = status() + ' | ' + F.querySelector('[data-stack-add]').disabled + ' ' + !!$('vbStackStatus').querySelector('.vb-stack-bar .at.bad');
      pick(['5', '5', '5', '9']);
      out.wide = status() + ' | ' + F.querySelector('[data-stack-add]').disabled;
      pick(['4', '5', '5', '5']);
      out.fits = status();
      F.querySelector('[data-stack-add]').click();
      out.added = cur().stacks.map((p) => p.join(' ')).join('|');
      $('vbForm').querySelector('[data-k=stacksOff]').click();
      out.off = cur().stacks.length + ' ' + !!$('vbForm').querySelector('[data-k=steps]');
      $('vbForm').querySelector('[data-k=stackAdd]').click();
      out.pick = cur().stacks.map((p) => p.join(' ')).join('|') + ' ' + cur().notes;
      $('vbCancel').click();
      // Neo-soul, two hands: on ø chords the top note is anything but the 13 (the tab scopes the Top note row)
      set('exercise', 'wide-neo-soul'); $('vbEdit').click();
      $('vbForm').querySelector('[data-tab=half]').click();
      const topOn = () => [...$('vbForm').querySelectorAll('[data-k="ke:half:top"] button[aria-pressed=true]')].map((b) => b.dataset.v).join(' ');
      out.neoTop = topOn() + ' ' + !!$('vbForm').querySelector('.vb-kind-scope.own');
      $('vbForm').querySelector('[data-k="ke:half:top"] button[data-v="9"]').click();
      out.neoNine = $('vbNote').textContent;
      $('vbForm').querySelector('[data-k="ke:half:top"] button[data-v="5"]').click();
      out.neoFive = topOn() + ' / all: ' + cur().top.join(' ');
      $('vbCancel').click();
      set('exercise', 'wide-herbie'); $('vbEdit').click();
      out.herbie = $('vbForm').querySelector('[data-k=sus]').getAttribute('aria-pressed') + ' ' + $('vbForm').querySelector('[data-k=guides] [aria-pressed=true]')?.dataset.v;
      $('vbForm').querySelector('[data-tab=dominant]').click();
      out.herbieDom = $('vbForm').querySelector('[data-k="kg:dominant"] [aria-pressed=true]')?.dataset.v;
      $('vbCancel').click();
      // Drop 2: Spacing as toggles, tones never together as chips, for All and a kind's tab
      set('exercise', 'wide-drop2'); $('vbEdit').click();
      const dropsOn = () => [...$('vbForm').querySelectorAll('[data-k=drop][aria-pressed=true]')].map((b) => b.dataset.v).join(' ');
      const pairs = (k) => [...$('vbForm').querySelectorAll('.vb-stack[data-k="' + k + '"]')].map((b) => b.dataset.v).join(' ');
      out.drop = dropsOn() + ' ' + cur().forms + ' | ' + pairs('apart');
      $('vbForm').querySelector('[data-k=drop][data-v=drop3]').click();
      out.drop3 = cur().drops.join(' ') + ' ' + dropsOn();
      $('vbForm').querySelector('[data-k=dropsAny]').click();
      out.dropAny = cur().drops.length + ' ' + $('vbForm').querySelector('[data-k=dropsAny]').getAttribute('aria-pressed');
      const sels = $('vbForm').querySelectorAll('select[data-apart-at]');
      sels[0].value = '3'; sels[1].value = '9';
      $('vbForm').querySelector('[data-apart-add]').click();
      out.pairAdd = cur().apart.includes('3-9') + ' ' + pairs('apart').includes('3-9');
      $('vbForm').querySelector('[data-tab=half]').click();
      out.halfPairs = pairs('ka:half') + ' ' + !!$('vbForm').querySelector('.vb-kind-scope.own');
      $('vbCancel').click();
      // Kenny Barron (six notes): 5ths a half step apart on minor chords, a whole step on major, none on dominants
      set('exercise', 'wide-six'); $('vbEdit').click();
      const stackChips = () => [...$('vbForm').querySelectorAll('.vb-stack[data-k^=stackDel]')].map((b) => b.dataset.k + '=' + b.dataset.v).join(' ');
      out.sixAll = stackChips();
      $('vbForm').querySelector('[data-tab=major]').click();
      out.sixMaj = stackChips() + ' ' + !!$('vbForm').querySelector('[data-k="stacksAll:major"]');
      $('vbForm').querySelector('[data-tab=dominant]').click();
      out.sixDom = stackChips() + '|' + !!$('vbForm').querySelector('[data-k="stacksAll:dominant"]') + ' ' + !!$('vbForm').querySelector('[data-k=steps]');
      $('vbForm').querySelector('[data-k="stackAdd:dominant"]').click();
      out.sixDomAdd = (cur().kinds.dominant?.stacks ?? []).length + ' ' + cur().stacks.length;
      $('vbForm').querySelector('[data-k="stacksAll:dominant"]').click();
      out.sixDomAll = String(cur().kinds.dominant?.stacks) + ' ' + !!$('vbForm').querySelector('[data-k="stackDel:dominant"]');
      $('vbCancel').click();
      // May go sus: a click lights it, and the preview says what it adds (the suggestions don't change)
      $('handLeft').click(); set('exercise', 'lh-rootless-4'); $('vbEdit').click();
      const susBtn = () => $('vbForm').querySelector('[data-k=sus]');
      const lit = (b) => getComputedStyle(b).backgroundColor;
      const offBg = lit(susBtn());
      susBtn().click(); V.showPreview();
      out.susOn = cur().sus + ' ' + susBtn().getAttribute('aria-pressed') + ' ' + (lit(susBtn()) !== offBg);
      out.susNote = $('vbStatus').querySelector('.vb-sus-note')?.textContent ?? 'none';
      susBtn().click(); V.showPreview();
      out.susOff = cur().sus + ' ' + !$('vbStatus').querySelector('.vb-sus-note');
      $('vbCancel').click();
      if (before === null) localStorage.removeItem('driller-voicings'); else localStorage.setItem('driller-voicings', before);
      return out;
    })()`);
    if (VERBOSE) console.log(r);
    check(r.pencil && /copy/.test(r.tip), `presetcopy: the pencil shows on a preset: ${r.tip}`);
    check(r.open && r.title === 'Edit a copy' && r.name === 'Rootless A/B (copy)' && r.del, `presetcopy: opens a copy, named after it: ${JSON.stringify(r)}`);
    check(r.rules === '4 none 37 11 AB', `presetcopy: the preset's rules: ${r.rules}`);
    check(/^A copy of Rootless A\/B: the same rules, except/.test(r.note) && r.note.includes('7alt'), `presetcopy: says how it differs: ${r.note}`);
    check(r.marked === 'true,true,true,false' && r.half === 'never,must,must 4 true' && r.halfSet === 'written', `presetcopy: a kind's own tones, marked, with the root: ${r.marked} / ${r.half} / ${r.halfSet}`);
    check(r.cleared === 'null false' && r.back === '{"5":"must","9":"never","11":"must","13":"never"}', `presetcopy: Same as All, then Reset: ${r.cleared} / ${r.back}`);
    check(r.oneEach === 'true written', `presetcopy: One of each and If written: ${r.oneEach}`);
    check(r.resetOff && r.changed === 'never false true' && r.reset.startsWith('may true') && r.reset.includes("preset's"), `presetcopy: Reset goes back to the preset: ${r.changed} / ${r.reset}`);
    check(r.saved === 'true true Rootless A/B (copy)' && r.presetKept && r.stored === 'Rootless A/B (copy):never', `presetcopy: saved under Mine, the preset kept: ${r.saved} ${r.stored}`);
    check(r.freshStatus === '""' && ['added', 'shown:true'].includes(r.freshAdd), `presetcopy: a new voicing opens with no stack warning: ${r.freshStatus} / ${r.freshAdd}`);
    check(r.delShown && r.deleted === 'true true 0 true', `presetcopy: the trash deletes your voicing, after asking: ${r.delShown} / ${r.deleted}`);
    check(r.reopen === 'Edit voicing true true', `presetcopy: reopened as the player's own: ${r.reopen}`);
    check(r.exact.includes('the same rules') && !r.exact.includes('except'), `presetcopy: an exact copy says so: ${r.exact}`);
    check(/close but not the same/.test(r.close) && r.close.includes('triad in the right hand'), `presetcopy: a close copy says what it lacks: ${r.close}`);
    check(/Can't add: the hands would be 9 apart/.test(r.apart) && r.apart.endsWith('| true true'), `presetcopy: a stack that can't be is said before Add, Add off: ${r.apart}`);
    check(/spans 24 · your width: up to 22/.test(r.wide) && /Adding it also sets Width: at most 24/.test(r.wide) && r.wide.endsWith('| false'), `presetcopy: a wider stack says the width grows: ${r.wide}`);
    check(r.fits.includes('M3 P4 P4 P4 spans 19') && r.fits.includes('voices none of G7'), `presetcopy: a stack that adds, and the chart's chords it can't voice alone: ${r.fits}`);
    check(r.sowhat === 'true P4 P4 P4 M3|TT P4 P4 P4|TT P4 P4 M3 true built', `presetcopy: So What as stacks: ${r.sowhat}`);
    check(r.added === '5 5 5 4|6 5 5 5|6 5 5 4|4 5 5 5' && r.off === '0 true' && r.pick === '5 5 5 5 5', `presetcopy: add your own stack, off, a quick pick: ${r.added} / ${r.off} / ${r.pick}`);
    check(r.neoTop === '3 5 7 11 true' && /9th is Never on half-diminished/.test(r.neoNine) && r.neoFive === '3 7 11 / all: ', `presetcopy: ø's own top note, no ♭13: ${r.neoTop} / ${r.neoNine} / ${r.neoFive}`);
    check(r.susOn === 'true true true' && /^May go sus: G7 may also be played sus/.test(r.susNote) && r.susOff === 'false true', `presetcopy: May go sus lights, and the preview says what it adds: ${r.susOn} / ${r.susNote} / ${r.susOff}`);
    check(r.drop === 'drop2 built | R-9 R-11 R-13 5-11 5-13 11-13', `presetcopy: drop 2's spacing and pairs: ${r.drop}`);
    check(r.drop3 === 'drop2 drop3 drop2 drop3' && r.dropAny === '0 true', `presetcopy: drops toggle, Any clears: ${r.drop3} / ${r.dropAny}`);
    check(r.pairAdd === 'true true' && r.halfPairs === 'R-11 true', `presetcopy: a pair of your own; ø's own pairs: ${r.pairAdd} / ${r.halfPairs}`);
    check(r.sixAll === 'stackDel=7,7,1,7,7' && r.sixMaj === 'stackDel:major=7,7,2,7,7 true', `presetcopy: Kenny Barron's stacks, minor and major: ${r.sixAll} / ${r.sixMaj}`);
    check(r.sixDom === '|true true' && r.sixDomAdd === '1 1' && r.sixDomAll === 'undefined true', `presetcopy: dominants: no stacks, one added, As All: ${r.sixDom} / ${r.sixDomAdd} / ${r.sixDomAll}`);
    check(r.herbie === 'true 1' && r.herbieDom === '2', `presetcopy: Herbie may go sus; guide tones one, dominants both: ${r.herbie} / ${r.herbieDom}`);
    if (SHOTS) {
      await evaluate(`(() => { const $ = (id) => document.getElementById(id); $('handLeft').click(); const e = $('exercise'); e.value = 'lh-rootless-4'; e.dispatchEvent(new Event('input')); $('vbEdit').click(); $('vbForm').querySelector('[data-tab=half]').click(); $('vbForm').querySelector('.vb-kinds').scrollIntoView(); })()`);
      await shot('presetcopy-kinds');
      await evaluate(`document.getElementById('vbCancel').click()`);
      await evaluate(`(() => { const $ = (id) => document.getElementById(id); $('handWide').click(); const e = $('exercise'); e.value = 'wide-so-what'; e.dispatchEvent(new Event('input')); $('vbEdit').click(); [...$('vbForm').querySelectorAll('.vb-h')].find((h) => h.textContent.includes('Stacks')).scrollIntoView({ block: 'center' }); })()`);
      await evaluate(`(() => { const F = document.getElementById('vbForm'); F.querySelectorAll('select[data-stack-at]').forEach((x, i) => { x.value = ['5', '9', '5', '4'][i]; x.dispatchEvent(new Event('change', { bubbles: true })); }); })()`);
      await shot('presetcopy-stacks');
      await evaluate(`document.getElementById('vbCancel').click()`);
      await evaluate(`(() => { const $ = (id) => document.getElementById(id); const e = $('exercise'); e.value = 'wide-neo-soul'; e.dispatchEvent(new Event('input')); $('vbEdit').click(); $('vbForm').querySelector('[data-tab=half]').click(); [...$('vbForm').querySelectorAll('.vb-h')].find((h) => h.textContent.includes('Top note')).scrollIntoView({ block: 'center' }); })()`);
      await shot('presetcopy-neo-top');
      await evaluate(`document.getElementById('vbCancel').click()`);
      await evaluate(`(() => { const $ = (id) => document.getElementById(id); $('handLeft').click(); const e = $('exercise'); e.value = 'lh-rootless-4'; e.dispatchEvent(new Event('input')); $('vbEdit').click(); $('vbForm').querySelector('[data-k=sus]').click(); window.__driller.app.voicer.showPreview(); [...$('vbForm').querySelectorAll('.vb-h')].find((h) => h.textContent.includes('Dominants')).scrollIntoView({ block: 'center' }); })()`);
      await shot('presetcopy-sus');
      await evaluate(`document.getElementById('vbCancel').click()`);
      await evaluate(`(() => { const $ = (id) => document.getElementById(id); $('handWide').click(); const e = $('exercise'); e.value = 'wide-drop2'; e.dispatchEvent(new Event('input')); $('vbEdit').click(); [...$('vbForm').querySelectorAll('.vb-h')].find((h) => h.textContent.includes('Keep apart')).scrollIntoView({ block: 'center' }); window.__driller.app.voicer.showPreview(); })()`);
      await shot('presetcopy-drops');
      await evaluate(`document.getElementById('vbCancel').click()`);
      await evaluate(`(() => { const $ = (id) => document.getElementById(id); const e = $('exercise'); e.value = 'wide-six'; e.dispatchEvent(new Event('input')); $('vbEdit').click(); $('vbForm').querySelector('[data-tab=major]').click(); [...$('vbForm').querySelectorAll('.vb-h')].find((h) => h.textContent.includes('Stacks')).scrollIntoView({ block: 'center' }); window.__driller.app.voicer.showPreview(); })()`);
      await shot('presetcopy-barron');
      await evaluate(`document.getElementById('vbCancel').click()`);
    }
  });

  await section('glance', async () => {
    const r = await evaluate(`(async () => {
      const $ = (id) => document.getElementById(id), T = window.__driller;
      $('tabComping').click(); $('handLeft').click();
      $('vbNew').click();
      const G = $('vbGlance'), F = $('vbForm');
      const out = { lines: G.querySelectorAll('.vg-line').length, open: G.querySelector('details.vg-rules').open };
      // rootless: the root greyed out wherever it can't be, gathered under one reason
      F.querySelector('[data-k=root][data-v=none]').click();
      const blocked = G.querySelector('details.vg-blocked');
      out.blocked = !!blocked && /Greyed out: \\d+ choices?/.test(blocked.textContent) && blocked.textContent.includes('Root');
      blocked.open = true;
      const li = [...blocked.querySelectorAll('li')].find((x) => /root/i.test(x.textContent));
      li.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
      out.lit = F.querySelectorAll('button.blocked.vg-lit').length;
      out.root = G.querySelector('[data-go=Root] .vg-v').textContent;
      // a line goes to its row
      G.querySelector('[data-go=Width]').click();
      out.flash = !!F.querySelector('.vb-row.vg-flash .vb-h')?.textContent.includes('Width');
      // fold it: stays folded through a change
      G.querySelector('details.vg-rules > summary').click();
      F.querySelector('[data-k=notes][data-v="3"]').click();
      out.folded = !G.querySelector('details.vg-rules').open;
      G.querySelector('details.vg-rules > summary').click();
      return out;
    })()`);
    if (VERBOSE) console.log(r);
    check(r.lines >= 13 && r.open, `glance: every rule on a line, open: ${r.lines} ${r.open}`);
    check(r.blocked && r.lit > 0 && r.root === 'None', `glance: greyed-out choices by reason, lit on hover: ${r.blocked} ${r.lit} ${r.root}`);
    check(r.flash && r.folded, `glance: a line goes to its row; folded stays folded: ${r.flash} ${r.folded}`);
    if (SHOTS) {
      await evaluate(`(() => { const G = document.getElementById('vbGlance'); const d = G.querySelector('details.vg-blocked'); if (d) d.open = true; document.querySelector('#vbForm .vb-row').scrollIntoView(); })()`);
      await shot('glance');
    }
    await evaluate(`document.getElementById('vbCancel').click()`);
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
      const $ = (id) => document.getElementById(id), T = window.__driller, sleep = (ms) => new Promise((r) => setTimeout(r, ms));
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
        stops.push({ pos: $('stepPos').textContent, now, best: $('targets').querySelector('.tg-fig')?.dataset.best, shape: sp?.querySelector('.shape')?.title ?? '',
          repeat: stops.length > 0 && stops[stops.length - 1].now === now }); // a % bar: a stop of its own, sharing its tile's one shape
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
    const off = r.passes.filter((p) => !p.best || (!p.repeat && !p.shape.includes(p.best)));
    check(r.passes.length === 9 && off.length === 0, 'shapes: a repeat shows the time through in view: ' + JSON.stringify(off.length ? off : r.passes.map((p) => p.pos + ' ' + p.now)));
  });

  // A/B picks: the badge on a chord's shape opens the picker; a pick is heard, drawn, saved with the progression and planned
  await section('forms', async () => {
    const r = await evaluate(`(async () => {
      const $ = (id) => document.getElementById(id), T = window.__driller, app = T.app;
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
      out.stored = (localStorage.getItem('driller-settings') ?? '').includes('"formPicks":{"251-long"');
      out.chordForm = app.chart.segments.filter((g) => g.chord.form).map((g) => g.sym + ':' + g.chord.form).join();
      // back to Auto
      badges()[1].click();
      $('scalePick').querySelector('[data-form="auto"]').click();
      out.auto = badges()[1].classList.contains('pinned') + ' ' + JSON.stringify(app.settings.formPicks['251-long'] ?? null);
      // while playing the badges are labels and a click on one doesn't restart; once stopped they pick again
      $('startBtn').click(); await new Promise((r) => setTimeout(r, 150));
      const S1 = window.__driller.session;
      out.playingPick = !!document.querySelector('#chart .shape .ab-pick');
      document.querySelector('#chart .shape .ab')?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      out.noRestart = window.__driller.session === S1;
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
      out.repAfter = bars().join(); out.repWant = out.repBefore.split(',')[0] + ',' + other2 + '*';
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
    check(r.repOffered && r.repAfter.startsWith(r.repWant), `forms: a repeated chord's second bar (varied on its own) takes a picked form, the first bar unmoved: ${r.repBefore} → ${r.repAfter} (want ${r.repWant}…)`);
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
      const $ = (id) => document.getElementById(id), T = window.__driller, app = T.app, sleep = (ms) => new Promise((r) => setTimeout(r, ms));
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

  // So What up the scale: the lesson sets it up, the chart shows a step a bar, and play is graded step by step
  await section('onechord', async () => {
    const r = await evaluate(`(async () => {
      const $ = (id) => document.getElementById(id), T = window.__driller, sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      const set = (id, v) => { const el = $(id); el.value = v; el.dispatchEvent(new Event('input')); };
      const lit = () => [...$('onePick').querySelectorAll('[aria-pressed=true]')].map((b) => b.textContent).join(' ');
      const now = () => [T.app.settings.preset, T.app.settings.key].join();
      $('tabComping').click(); $('handWide').click(); set('exercise', 'wide-drop2'); set('preset', '251-long'); set('key', 'F');
      const out = { hiddenElsewhere: $('onePick').hidden };
      set('exercise', 'wide-drop2-inv');
      out.shown = !$('onePick').hidden; out.none = lit();
      $('onePick').querySelector('[data-root=Eb]').click(); out.root = now(); out.rootLit = lit();
      $('onePick').querySelector('[data-kind="one-m7b5"]').click(); out.kind = now(); out.kindLit = lit();
      await sleep(200);
      out.titles = [...$('chart').querySelectorAll('.shape')].slice(0, 5).map((x) => x.title);
      return out;
    })()`);
    await shot('onechord');
    const dim = await evaluate(`(async () => {
      const $ = (id) => document.getElementById(id), T = window.__driller, sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      $('onePick').querySelector('[data-kind="one-7"]').click(); $('onePick').querySelector('[data-root=C]').click();
      $('oneDim').click(); await sleep(200);
      const names = [...$('chart').querySelectorAll('.chords .cn')].slice(0, 4).map((x) => x.textContent);
      return { drill: T.app.settings.exercise, lit: $('oneDim').getAttribute('aria-pressed'), shown: !$('onePick').hidden, names, titles: [...$('chart').querySelectorAll('.shape')].slice(0, 4).map((x) => x.title), syms: [...$('chart').querySelectorAll('.vsym')].slice(0, 2).map((x) => x.textContent) };
    })()`);
    await shot('onechord-dim');
    check(dim.drill === 'wide-drop2-dim' && dim.lit === 'true' && dim.shown && dim.names.join() === 'C7,Bdim7,C7,Bdim7' && dim.syms.join() === 'C7,Bdim7' && dim.titles[1].includes('B3 F4 A♭4 D5'), `the diminished between inversions: ${JSON.stringify(dim)}`);
    const mid = await evaluate(`(async () => {
      const $ = (id) => document.getElementById(id), T = window.__driller, sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      const sp = [...document.querySelectorAll('#chart .chords > span')].find((x) => x.dataset.beat === '10'), b = sp.getBoundingClientRect(), o = { bubbles: true, clientX: b.left + b.width / 2, clientY: b.top + 2 };
      const title = sp.querySelector('.shape').title;
      sp.dispatchEvent(new PointerEvent('pointermove', o)); sp.dispatchEvent(new MouseEvent('click', o));
      await sleep(300);
      const S = T.session, best = S.grading.grader.upcomingFor(S.hintTime(), T.app.settings.suggest).best;
      const out = { start: S.startBeat, title, targets: $('targets').textContent, best };
      $('startBtn').click(); await sleep(200);
      if ($('summary').open) $('summary').close();
      return out;
    })()`);
    check(mid.start === 10 && mid.best.length === 4 && mid.title.match(/[A-G][♭♯]?\d/g).every((n) => mid.targets.replace(/\s/g, '').includes(n.replace(/\d/, ''))) && mid.title.includes('F4 B4 D5 A♭5') && mid.best.join() === '65,71,74,80', `started from a chord partway, the piano shows what the chart does there: ${JSON.stringify(mid)}`);
    const play = await evaluate(`(async () => {
      const $ = (id) => document.getElementById(id), T = window.__driller, sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      $('startBtn').click(); await sleep(800);
      const locked = [...$('onePick').querySelectorAll('button')].every((b) => b.disabled);
      $('startBtn').click(); await sleep(400);
      if ($('oneDim').getAttribute('aria-pressed') === 'true') $('oneDim').click();
      return { back: T.app.settings.exercise === 'wide-drop2-inv', locked, unlocked: [...$('onePick').querySelectorAll('button')].every((b) => !b.disabled) };
    })()`);
    check(r.hiddenElsewhere && r.shown && r.none === '' && r.root === 'one-major,Eb' && r.rootLit === 'E♭ maj7' && r.kind === 'one-m7b5,Eb' && r.kindLit.startsWith('E♭ ') && new Set(r.titles.slice(0, 4)).size === 4,
      `one chord picked for drop 2 inversions: ${JSON.stringify(r)}`);
    check(play.locked && play.unlocked && play.back, `the chord picker waits while playing: ${JSON.stringify(play)}`);
  });
  // Comping · Exercises: the two-handed exercise's own chart and staff, graded hit by hit, its rules changed and kept
  await section('etudes', async () => {
    const r = await evaluate(`(async () => {
      const $ = (id) => document.getElementById(id), T = window.__driller, S = T.app.settings, sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      localStorage.removeItem('driller-etudes');
      const names = () => [...$('chart').querySelectorAll('.chords .cn')].map((x) => x.textContent).join(' ');
      $('tabComping').click(); $('handWide').click(); const song = names();
      $('handEtude').click(); await sleep(900);
      const shown = (id) => getComputedStyle($(id)).display !== 'none';
      const out = { song, names: names(), sel: $('handEtude').getAttribute('aria-selected'), head: $('hdrSongName').textContent, box: shown('etudeBox'), drills: shown('compLevelSeg') || shown('secTension') || shown('stopGoRow'),
        staff: $('fbScore').querySelectorAll('.vf-stavenote').length, heads: $('fbScore').querySelectorAll('.vf-notehead').length, staffText: $('fbScore').textContent };
      $('stepNext').click(); out.step = $('targets').textContent; $('stepNext').click(); out.step2 = $('targets').textContent;
      return out;
    })()`);
    await shot('etudes');
    check(r.names.startsWith('Cmaj7 Fmaj7 Bm7♭5 Em7 Am7 Dm7 G7 Cmaj7') && r.names !== r.song && r.sel === 'true' && r.head.startsWith('Inside') && r.box && !r.drills && r.staff >= 8 && r.heads === 2 * r.staff && r.staffText.includes('Cmaj7Fmaj7Bm7')
      && r.step === 'Cmaj7: LH G B · RH E C' && r.step2 === 'Fmaj7: LH F A · RH E C', `the exercise opens with its chords and both hands on the staff: ${JSON.stringify(r)}`);
    const play = await evaluate(`(async () => {
      const $ = (id) => document.getElementById(id), T = window.__driller, sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      const tempo = $('tempo'); tempo.value = 120; tempo.dispatchEvent(new Event('input'));
      $('startBtn').click(); await sleep(50);
      const S = T.session, g = S.grading, at = async (b) => { const t = S.tempoMap.beatToTime(b); while (T.heardNow() < t) await sleep(2); };
      const hit = async (b, ns) => { await at(b); ns.forEach((n) => T.app.noteOn(n, 90, performance.now())); ns.forEach((n) => T.app.noteOff(n)); };
      const out = { mode: g.mode, locked: $('etudePick').disabled && $('handEtude').disabled };
      for (let i = 0; i < 3; i++) await hit(i + 0.02, [...g.hits[i].lh, ...g.hits[i].rh]);
      out.ok = $('fbMain').textContent;
      await hit(3.02, [...g.hits[3].lh.map((n) => n + 12), ...g.hits[3].rh.map((n) => n - 12)]); out.swapped = $('fbMain').textContent;
      out.hit = $('fbScore').querySelectorAll('.hit').length; out.bad = $('fbScore').querySelectorAll('.bad').length;
      await at(5.6); out.missed = $('fbMain').textContent;
      out.stats = { ...g.grader.stats, timing: 0, byChord: 0 };
      return out;
    })()`);
    await shot('etudes-play');
    check(play.mode === 'etude' && play.locked && play.ok.startsWith('✓') && play.swapped.includes('wrong way round') && play.missed.startsWith('Missed') && play.stats.correct === 3 && play.stats.swapped === 1 && play.stats.missed >= 1 && play.hit >= 6 && play.bad >= 2,
      `both hands graded together: ${JSON.stringify(play)}`);
    const auto = await evaluate(`(async () => {
      const $ = (id) => document.getElementById(id), T = window.__driller, sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      $('startBtn').click(); await sleep(100);
      const from = (beat) => { const sp = [...document.querySelectorAll('#chart .chords > span')].find((x) => x.dataset.beat === String(beat)), b = sp.getBoundingClientRect(), o = { bubbles: true, clientX: b.left + b.width / 2, clientY: b.top + 2 };
        sp.dispatchEvent(new PointerEvent('pointermove', o)); sp.dispatchEvent(new MouseEvent('click', o)); };
      let out1 = ''; const ch = $('choruses'), was = ch.value; ch.value = '1'; ch.dispatchEvent(new Event('input'));
      from(28); await sleep(600); out1 = [$('fbScore').textContent, $('targets').textContent].join(' | '); for (let i = 0; i < 400 && !$('summary').open; i++) await sleep(20); // played to the end
      const sum = $('summary').open && $('sumText').textContent; if ($('summary').open) $('summary').close();
      ch.value = was; ch.dispatchEvent(new Event('input'));
      const a = $('autoPlay'); a.checked = true; a.dispatchEvent(new Event('change'));
      from(4); await sleep(100);
      const S = T.session, t = S.tempoMap.beatToTime(8.6); while (T.heardNow() < t) await sleep(5);
      const st = S.grading.grader.stats, out = { sum, out1, start: S.startBeat, correct: st.correct, slots: st.slots };
      $('startBtn').click(); await sleep(100); a.checked = false; a.dispatchEvent(new Event('change')); return out;
    })()`);
    check(auto.sum && auto.sum.includes('hits right') && auto.out1.includes('Cmaj7: LH G B · RH E C') && auto.start === 4 && auto.slots >= 4 && auto.correct === auto.slots, `summed up, and Auto-play plays it right from a chord clicked: ${JSON.stringify(auto)}`);
    const heard = await evaluate(`(async () => {
      const $ = (id) => document.getElementById(id), T = window.__driller, A = T.app.audio, s = T.app.settings, sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      const was = [s.leadVoice, s.autoOctave], a = $('autoPlay'), ep = A.piano, lead = A.lead, eps = [], look = []; let leads = 0;
      s.leadVoice = 'trumpet'; s.autoOctave = true; a.checked = true; a.dispatchEvent(new Event('change'));
      A.piano = function (t, m, d) { eps.push([t, m, d]); return ep.apply(this, arguments); }; A.lead = function () { leads++; return lead.apply(this, arguments); };
      $('startBtn').click(); await sleep(30); const S = T.session, hits = S.grading.hits;
      for (let i = 0; i < 4; i++) { const t = S.tempoMap.beatToTime(i + 0.4); while (T.heardNow() < t) await sleep(3);
        const keys = [...T.app.piano.keys].filter(([, k]) => /\\b(lh|down|sug)\\b/.test(k.className)).map(([m]) => m).sort((x, y) => x - y).join(), want = [...hits[i].lh, ...hits[i].rh].sort((x, y) => x - y).join();
        const sounded = eps.filter(([t]) => Math.abs(S.tempoMap.timeToBeat(t) - i) < 0.01).map(([, m]) => m).sort((x, y) => x - y).join();
        const sorted = (h) => [...h.lh, ...h.rh].sort((x, y) => x - y).join(), ahead = [...T.app.piano.keys].filter(([, k]) => k.classList.contains('ahead')).map(([m]) => m).sort((x, y) => x - y).join();
        look.push({ keys, want, sounded, ahead, next: sorted(hits[i + 1]) }); }
      $('startBtn').click(); A.piano = ep; A.lead = lead; [s.leadVoice, s.autoOctave] = was; a.checked = false; a.dispatchEvent(new Event('change'));
      const gaps = [0, 1, 2].map((i) => { const b = (x) => S.tempoMap.timeToBeat(x); return Math.min(...eps.filter(([t]) => Math.abs(b(t) - i) < 0.01).map(([t, , d]) => b(t + d) - (i + 1))); });
      return { leads, look, gaps };
    })()`);
    check(heard.leads === 0 && heard.gaps.every((x) => x > 0 && x < 0.15) && heard.look.every((x) => x.keys === x.want && x.sounded === x.want && x.ahead === x.next), `Auto-play sounds and lights just the hit on the staff, the next one outlined, legato, whatever the melody's sound and octave: ${JSON.stringify(heard)}`);
    const edit = await evaluate(`(async () => {
      const $ = (id) => document.getElementById(id), T = window.__driller, S = T.app.settings, sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      const put = (el, v, ev = 'input') => { el.value = v; el.dispatchEvent(new Event(ev, { bubbles: true })); };
      const names = () => [...$('chart').querySelectorAll('.chords .cn')].slice(0, 3).map((x) => x.textContent).join(' ');
      $('etudeNew').click(); put($('etudeName'), 'Mine', 'change'); $('etudeName').blur();
      put(document.querySelector('[data-rule=second]'), '4'); put(document.querySelector('[data-rule=step]'), '0.5'); put(document.querySelector('[data-rule=hits]'), '4');
      put($('etudeKey'), 'Eb'); put($('etudeNote'), 'loose wrist'); await sleep(500);
      const out = { names: names(), list: [...$('etudePick').options].map((o) => o.textContent).join(), stored: JSON.parse(localStorage.getItem('driller-etudes')), open: S.etude };
      out.key = $('hdrKey').textContent;
      return out;
    })()`);
    await shot('etudes-edit');
    check(edit.names === 'E♭maj7 B♭7 Dm7♭5' && edit.list === 'Inside / outside in 4ths,Mine' && edit.stored[1].note === 'loose wrist' && edit.stored[1].second === 4 && edit.stored[0].second === 3 && edit.key === 'in E♭', `a copy changed and kept: ${JSON.stringify(edit)}`);
    const back = await evaluate(`(async () => {
      const $ = (id) => document.getElementById(id), T = window.__driller;
      window.confirm = () => true; $('etudeDel').click();
      const out = { left: $('etudePick').options.length, last: $('etudeDel').disabled };
      $('handWide').click(); out.song = [...$('chart').querySelectorAll('.chords .cn')].map((x) => x.textContent).join(' '); out.drill = T.app.session === null && !document.body.classList.contains('etude') && getComputedStyle($('etudeBox')).display === 'none';
      out.shapes = $('chart').querySelectorAll('.shape').length; localStorage.removeItem('driller-etudes'); return out;
    })()`);
    check(back.left === 1 && back.last && back.song === r.song && back.drill && back.shapes > 0, `deleted, and back to the drills over the song: ${JSON.stringify(back)}`);
  });
  await section('sowhat', async () => {
    const r = await evaluate(`(async () => {
      const $ = (id) => document.getElementById(id), T = window.__driller, sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      T.app.lessons.showLesson('s6-so-scale');
      document.querySelector('#lessonsBody [data-act=golesson][data-id=s6-so-scale]').click();
      await sleep(200);
      const out = { set: [T.app.settings.mode, T.app.settings.exercise].join(), strip: $('gradedStrip').textContent };
      const shapes = [...$('chart').querySelectorAll('.shape')];
      out.shapes = shapes.length; out.differ = shapes.slice(1).every((x, i) => x.innerHTML !== shapes[i].innerHTML);
      out.titles = shapes.slice(0, 3).map((x) => x.title).join(' / ');
      return out;
    })()`);
    await shot('sowhat');
    const play = await evaluate(`(async () => {
      const $ = (id) => document.getElementById(id), T = window.__driller, sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      const tempo = $('tempo'); tempo.value = 240; tempo.dispatchEvent(new Event('input'));
      $('startBtn').click(); await sleep(50);
      const S = T.session, at = async (b) => { const t = S.tempoMap.beatToTime(b); while (T.heardNow() < t) await sleep(2); };
      const hit = async (b, ns) => { await at(b); ns.forEach((n) => T.app.noteOn(n, 90, performance.now())); await at(b + 2); ns.forEach((n) => T.app.noteOff(n)); };
      await hit(0.1, [50, 55, 60, 65, 69]); // D G C F A: home
      await hit(4.1, [52, 57, 62, 67, 71]); // E A D G B: a step
      await hit(8.1, [55, 60, 65, 71, 74]); // G C F B D: skipped F's
      await hit(12.1, [57, 62, 67, 72, 76]); // A D G C E: a step on
      await at(15);
      const log = [...document.querySelectorAll('#log div')].reverse().map((d) => d.className + ': ' + d.innerText);
      T.app.stop(false); $('lessonBarEnd').click();
      return log;
    })()`);
    check(r.set === 'comping,wide-so-what-scale' && /1 step/.test(r.strip), `the lesson opens the walking drill: ${r.set} · ${r.strip}`);
    check(r.shapes === 16 && r.differ, `the chart shows a new shape every bar: ${r.shapes} ${r.differ} ${r.titles}`);
    check(play.map((l) => l.split(':')[0]).join() === 'good,good,warn,good' && /skipped a step/.test(play[2]), `each bar is graded as a step: ${play.join(' | ')}`);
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
      const T = window.__driller;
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
    check(r.chart.split(',').every((t) => t !== '-'), 'upper: every chord\'s keyboard on the chart brackets its triad (Dm7 and Cmaj7 too): ' + r.chart);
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
    check(r.triads.join() === 'C,G,A,E♭,C♯m,G,D', 'rules: upper structures name their triads: ' + r.triads.join());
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
      const $ = (id) => document.getElementById(id), app = window.__driller.app;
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
      const $ = (id) => document.getElementById(id), app = window.__driller.app;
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
      out.stored = (localStorage.getItem('driller-settings') ?? '').includes('"lh-rootless-alt":"flexible"');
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
      out.graded = window.__driller.session?.grading.grader?.drill?.id;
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
      out.graded = window.__driller.session.cfg.chart.segments.map((x) => x.sym).join(' ');
      const S = window.__driller.session, g13 = S.cfg.chart.segments.find((x) => x.sym === 'G13');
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
  // Reharm's families: Substitute (secondary dominants, tritone/backdoor, minor iv), Embellish (new approach kinds),
  // Color (sus); the chart shows the swapped chords, the session grades them, 13 → alt splits a tritone sub
  await section('reharm', async () => {
    const r = await evaluate(`(async () => {
      const $ = (id) => document.getElementById(id), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      const set = (id, v) => { const el = $(id); el.value = v; el.dispatchEvent(new Event('input')); };
      const labels = () => [...document.querySelectorAll('#chart .chords span')].map((s) => s.firstChild.textContent + (s.classList.contains('sub') ? '~' : s.classList.contains('approach') ? '*' : ''));
      const out = {};
      $('tabComping').click(); set('exercise', 'lh-rootless-4');
      set('preset', 'custom'); set('chartText', '| Cmaj7 | Am7 | Dm7 | G7 | Cmaj7 | Fmaj7 | Cmaj7 |'); set('key', 'default');
      out.fams = [...document.querySelectorAll('#secTension .re-fam')].map((e) => e.textContent).join();
      out.optsHidden = $('tensionOpts').hidden;
      out.plain = labels();
      $('secondary').click();
      out.secondary = labels();
      out.flag = $('flagSub').classList.contains('on');
      document.querySelector('#domSubSeg button[data-v="tritone"]').click();
      out.tritone = labels();
      $('tension').click();
      out.optsShown = !$('tensionOpts').hidden;
      out.split = labels();
      out.list = $('tensionList').textContent;
      $('tension').click();
      document.querySelector('#domSubSeg button[data-v="backdoor"]').click(); $('secondary').click();
      out.backdoor = labels();
      document.querySelector('#domSubSeg button[data-v="off"]').click();
      $('minorIv').click(); $('sus').click();
      out.ivSus = labels();
      out.color = $('flagTension').classList.contains('on');
      $('minorIv').click(); $('sus').click();
      set('approach', 'diminished');
      out.dim = labels();
      set('approach', 'off'); $('secondary').click(); // secondary dominants on: the session grades them
      $('startBtn').click();
      await sleep(100);
      out.locked = $('secondary').disabled && $('sus').disabled && document.querySelector('#domSubSeg button').disabled;
      out.graded = window.__driller.session.cfg.chart.segments.map((x) => x.sym).join(' ');
      $('startBtn').click();
      await sleep(100);
      out.unlocked = !$('secondary').disabled;
      $('secTension').open = true;
      return out;
    })()`);
    check(r.fams === 'Substitute,Embellish,Color' && r.optsHidden, 'reharm: three families; 13 → alt\'s options hidden while it\'s off: ' + r.fams + ' ' + r.optsHidden);
    check(r.plain.join() === 'Cmaj7,Am7,Dm7,G7,Cmaj7,Fmaj7,Cmaj7', 'reharm: as written: ' + r.plain);
    check(r.secondary.join() === 'Cmaj7,A7~,Dm7,G7,C7~,Fmaj7,Cmaj7' && r.flag, 'secondary dominants, teal, the card lit: ' + r.secondary + ' ' + r.flag);
    check(r.tritone.join() === 'Cmaj7,E♭7~,Dm7,D♭7~,G♭7~,Fmaj7,Cmaj7', 'tritone subs after secondary dominants: ' + r.tritone);
    check(r.optsShown && r.split.includes('D♭13') && r.split.includes('D♭7alt') && /D♭7/.test(r.list), '13 → alt splits the tritone sub, listed: ' + r.split + ' / ' + r.list);
    check(r.backdoor.join() === 'Cmaj7,Am7,Fm7~,B♭7~,Cmaj7,Fmaj7,Cmaj7', 'backdoor: Dm7 G7 → Fm7 B♭7: ' + r.backdoor);
    check(r.ivSus.join() === 'Cmaj7,Am7,G7sus4~,G7,Cmaj7,Fmaj7,Fm6~,Cmaj7' && r.color, 'minor iv and sus: ' + r.ivSus + ' ' + r.color);
    check(r.dim.join() === 'Cmaj7,G♯dim7*,Am7,C♯dim7*,Dm7,F♯dim7*,G7,Bdim7*,Cmaj7,Edim7*,Fmaj7,Bdim7*,Cmaj7', 'diminished passing chords: ' + r.dim);
    check(r.locked && r.unlocked, 'reharm: locked while playing, free after Stop');
    check(r.graded === 'Cmaj7 A7 Dm7 G7 C7 Fmaj7 Cmaj7', 'the session grades the swapped chords: ' + r.graded);
    await shot('reharm-card');
  });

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
      document.querySelector('#tensionAtSeg button[data-v="whole"]').click();
      out.whole = labels(); out.wholeRows = rows(); out.wholeHead = $('tensionList').querySelector('.tl-head').textContent;
      out.wholeTip = [...document.querySelectorAll('#chart .chords span.tension')].map((x) => x.title || x.dataset.tip).join('|');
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
    check(r.whole.join() === 'Em7,B7♯9,Em7,F7,Dm7,G9♯5,Cmaj7' && r.wholeHead === '1/3 dominants altered' && r.wholeRows[2].includes('G9♯5') && !r.wholeTip.includes('Natural'),
      'Whole: the dominant altered from its first beat, no natural part: ' + JSON.stringify([r.whole, r.wholeHead, r.wholeRows, r.wholeTip]));
    check(r.keep.includes('B7♯9') && r.over.join() === 'Em7,B13,B9♯5,Em7,F7,Dm7,G13,G9♯5,Cmaj7',
      'Override written: a written ♯9 becomes the picked colour: ' + r.keep + ' -> ' + r.over);
    await shot('tension-card');
  });

  // Hands together: chord scales on the chart (and the picker), then a run in quarters over guide-tone pairs.
  // ii–V–I in C, RH from D4: Dm7 D E F G (Dorian) | G7 turns down F E D, the bottom turns it up: E | Cmaj7 doesn't
  // turn it back (it just turned): F G A B | C D E F. One note outside the scale (F# for G), one rest.
  await section('together', async () => {
    const ui = await evaluate(`(async () => {
      const $ = (id) => document.getElementById(id), S = window.__driller.app.settings;
      const set = (id, v) => { const el = $(id); el.value = v; el.dispatchEvent(new Event('input')); };
      $('tabTogether').click();
      set('exercise', 'run-scale'); set('togetherLh', 'lh-guide-pairs'); set('runSplit', '62'); set('runTop', '86');
      set('runTurn', 'change'); set('runStart', 'up'); set('runNotes', 'quarters');
      const labels = () => [...document.querySelectorAll('#chart button.sc')].map((b) => b.textContent + (b.classList.contains('own') ? '*' : ''));
      const out = {
        body: document.body.classList.contains('together'), selected: $('tabTogether').getAttribute('aria-selected'),
        drills: [...$('exercise').options].map((o) => o.value).join(','),
        shown: ['togetherBox', 'runHandsRow', 'suggestRow'].every((id) => $(id).style.display !== 'none'),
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
      const kbd = $('kbd'), at = (m, f) => { const r = kbd.querySelector('.k[data-m="' + m + '"]').getBoundingClientRect(); return r.left + r.width * f; };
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
    check(ui.body && ui.selected === 'true' && ui.drills === 'run-scale,run-thirds,run-triads,run-triads-top,run-sevenths,run-penta,run-penta-fours,run-modes,run-fours,run-thirds-turn,run-minor6,run-blues' && ui.shown && ui.hidden, `Hands together tab: ${JSON.stringify(ui)}`);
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
      const T = window.__driller, S = T.session, sleep = (ms) => new Promise((r) => setTimeout(r, ms));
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
      const T = window.__driller, S = T.session, sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      const at = async (beat) => { const t = S.tempoMap.beatToTime(beat); while (T.heardNow() < t) await sleep(2); };
      const { rh, lh, hint } = window.__smokeRun;
      let held = window.__smokeRun.held;
      for (let b = 6; b < rh.length; b++) {
        await at(b);
        if (lh[b]) { held.forEach((n) => T.app.noteOff(n)); held = lh[b]; held.forEach((n, i) => T.app.noteOn(n, 80, performance.now() + i * 5)); }
        const n = rh[b];
        if (n !== null) { T.app.noteOn(n, 90, performance.now()); setTimeout(() => T.app.noteOff(n), 200); }
      }
      while (window.__driller.session) await sleep(50);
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
  // Hands together's sub-tabs: Targets, Runs and Solo for the right hand, over the left hand's voicings
  await section('togethersolo', async () => {
    const ui = await evaluate(`(async () => {
      const $ = (id) => document.getElementById(id), S = window.__driller.app.settings;
      const opts = () => [...$('exercise').options].map((o) => o.value).join(',');
      const shown = (id) => $(id).style.display !== 'none';
      const out = {};
      $('tabTogether').click();
      out.tabs = getComputedStyle($('lineTabs')).display !== 'none';
      $('lineTargets').click();
      out.targets = { kind: S.togetherKind, mode: S.mode, drills: opts(), run: shown('runBox'), lh: shown('togetherBox'), hands: shown('runHandsRow'),
        noTop: $('runHandsRow').classList.contains('no-top'), split: shown('splitRow'), lineKind: S.lineKind };
      $('lineRuns').click();
      out.runs = { kind: S.togetherKind, drills: opts(), run: shown('runBox'), noTop: $('runHandsRow').classList.contains('no-top') };
      $('lineSolo').click();
      out.solo = { kind: S.togetherKind, ex: S.exercise, box: shown('soloBox'), lh: shown('togetherBox'), card: !$('soloCard').hidden,
        scoreIn: $('fbScore').parentElement.id, words: $('scoreWords').parentElement.id, fbName: document.querySelector('.feedback .card-name').textContent,
        follow: document.body.classList.contains('follow'), timing: shown('timing'), stitches: !$('stitchBtn').hidden };
      // Lines keeps its own sub-tab (Targets), and its solo is the Feedback card's again
      $('tabLines').click();
      out.lines = { kind: S.lineKind, drills: opts().startsWith('guide-half'), card: $('soloCard').hidden };
      $('lineSolo').click();
      out.linesSolo = { scoreIn: $('fbScore').parentElement.classList.contains('feedback'), follow: document.body.classList.contains('follow'),
        fbName: document.querySelector('.feedback .card-name').textContent, card: $('soloCard').hidden };
      $('tabTogether').click();
      out.back = { kind: S.togetherKind, card: !$('soloCard').hidden, scoreIn: $('fbScore').parentElement.id };
      return out;
    })()`);
    await shot('together-solo-idle');
    check(ui.tabs, 'Together shows the Targets / Runs / Solo sub-tabs');
    check(ui.targets.kind === 'targets' && ui.targets.mode === 'together' && ui.targets.drills.startsWith('guide-half') && !ui.targets.run && ui.targets.lh
      && ui.targets.hands && ui.targets.noTop && !ui.targets.split && ui.targets.lineKind === 'targets', `Together · Targets: ${JSON.stringify(ui.targets)}`);
    check(ui.runs.kind === 'runs' && ui.runs.drills.startsWith('run-scale') && ui.runs.run && !ui.runs.noTop, `Together · Runs: ${JSON.stringify(ui.runs)}`);
    check(ui.solo.kind === 'solo' && ui.solo.ex === 'solo-bebop' && ui.solo.box && ui.solo.lh && ui.solo.card && ui.solo.scoreIn === 'soloCard' && ui.solo.words === 'soloCard'
      && ui.solo.fbName === 'Feedback' && !ui.solo.follow && !ui.solo.timing && ui.solo.stitches, `Together · Solo: the Solo card over Chord and Feedback: ${JSON.stringify(ui.solo)}`);
    check(ui.lines.kind === 'targets' && ui.lines.drills && ui.lines.card, `Lines keeps its own sub-tab: ${JSON.stringify(ui.lines)}`);
    check(ui.linesSolo.scoreIn && ui.linesSolo.follow && ui.linesSolo.fbName === 'Solo' && ui.linesSolo.card, `Lines' solo is the Feedback card again: ${JSON.stringify(ui.linesSolo)}`);
    check(ui.back.kind === 'solo' && ui.back.card && ui.back.scoreIn === 'soloCard', `back on Together, its own sub-tab: ${JSON.stringify(ui.back)}`);

    // Auto-play the solo over the left hand: both graded as heard, the left hand's words in the Feedback card
    const play = await evaluate(`(async () => {
      const $ = (id) => document.getElementById(id), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      const set = (id, v) => { const el = $(id); el.value = v; el.dispatchEvent(new Event('input')); };
      set('tempo', 200);
      if (!$('autoPlay').checked) $('autoPlay').click();
      $('startBtn').click();
      for (let i = 0; i < 300 && !window.__driller.session; i++) await sleep(50);
      const T = window.__driller, Ses = T.session, g = Ses?.grading;
      const out = { started: !!Ses, mode: g?.mode, lh: !!g?.lh, lo: Math.min(...(g?.solo.chorus(0).map((n) => n.midi) ?? [0])), split: T.app.settings.runSplit };
      while (window.__driller.session) await sleep(30);
      out.solo = g.grader.stats.correct; out.voiced = g.lh.stats.correct; out.changes = g.lh.stats.changes;
      out.fb = $('fbMain').textContent;
      out.score = $('soloCard').querySelectorAll('.vf-stavenote').length;
      $('autoPlay').click();
      return out;
    })()`);
    check(play.started && play.mode === 'solo' && play.lh && play.lo >= play.split, `Together · Solo plays the solo above the split, the left hand graded beside it: ${JSON.stringify(play)}`);
    check(play.solo > 0 && play.voiced > 0 && play.fb !== '' && play.score > 0, `auto-played: solo notes and voicings right, the left hand's feedback, the staff drawn: ${JSON.stringify(play)}`);

    // Targets over the left hand: a line grader and a voicing grader, the left hand below the split
    const tg = await evaluate(`(async () => {
      const $ = (id) => document.getElementById(id), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      $('lineTargets').click();
      if (!$('autoPlay').checked) $('autoPlay').click();
      $('startBtn').click();
      const T = window.__driller, Ses = T.session, g = Ses.grading;
      while (window.__driller.session) await sleep(30);
      $('autoPlay').click();
      return { mode: g.mode, lh: !!g.lh, line: g.grader.stats.correct, voiced: g.lh.stats.correct, card: $('soloCard').hidden };
    })()`);
    check(tg.mode === 'line' && tg.lh && tg.line > 0 && tg.voiced > 0 && tg.card, `Together · Targets: the line and the left hand's voicings, both graded: ${JSON.stringify(tg)}`);
  });

  // The page stays where the player put it while playing: only the chart's own box follows the bar being played
  await section('pagestill', async () => {
    const r = await evaluate(`(async () => {
      const $ = (id) => document.getElementById(id), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      const set = (id, v) => { const el = $(id); el.value = v; el.dispatchEvent(new Event('input')); };
      set('preset', 'autumn'); set('tempo', 300);
      document.documentElement.style.minHeight = '4000px'; // room to scroll the chart out of view
      if (!$('autoPlay').checked) $('autoPlay').click();
      $('startBtn').click();
      const T = window.__driller, S = T.session;
      await sleep(100);
      window.scrollTo(0, document.documentElement.scrollHeight); // the chart far above
      const at = window.scrollY, box = $('chart');
      const end = S.tempoMap.beatToTime(4 * 31);
      let moved = 0, boxMoved = false;
      while (T.heardNow() < end && T.session) { await sleep(40); if (window.scrollY !== at) moved++; if (box.scrollTop > 0) boxMoved = true; }
      const cur = box.querySelector('.bar.cur'); const out = { at, now: window.scrollY, moved, scrollable: box.scrollHeight > box.clientHeight, boxMoved, sh: box.scrollHeight, ch: box.clientHeight, curTop: cur && cur.getBoundingClientRect().top - box.getBoundingClientRect().top, bars: box.querySelectorAll('.bar').length, beat: S.heardBeat() };
      T.app.stop(false);
      $('autoPlay').click();
      document.documentElement.style.minHeight = '';
      window.scrollTo(0, 0);
      return out;
    })()`);
    check(r.at > 0 && r.moved === 0 && r.now === r.at, `the page isn't scrolled to the chart at chord changes: ${JSON.stringify(r)}`);
    check(!r.scrollable || r.boxMoved, `the chart's own box follows the bar being played: ${JSON.stringify(r)}`);
  });

  await section('lineruns', async () => {
    const ui = await evaluate(`(async () => {
      const $ = (id) => document.getElementById(id), S = window.__driller.app.settings;
      const set = (id, v) => { const el = $(id); el.value = v; el.dispatchEvent(new Event('input')); };
      const shown = (id) => $(id).style.display !== 'none' && getComputedStyle($(id)).display !== 'none';
      const out = { tabsOnLines: shown('lineTabs'), targetsSel: $('lineTargets').getAttribute('aria-selected'), targetDrills: [...$('exercise').options].map((o) => o.value).join(',') };
      $('lineRuns').click();
      set('exercise', 'run-thirds'); set('exercise', 'run-scale');
      set('runSplit', '62'); set('runTop', '86'); set('runTurn', 'change'); set('runStart', 'up'); set('runNotes', 'quarters');
      Object.assign(out, {
        mode: S.mode, kind: S.lineKind, runsSel: $('lineRuns').getAttribute('aria-selected'),
        drills: [...$('exercise').options].map((o) => o.value).join(','),
        shownRows: ['runBox', 'runHandsRow'].every(shown),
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
      $('scalesBtn').click(); // off Runs, the labels are the Scales switch's: off, none
      out.back = S.exercise + ' ' + [...$('exercise').options].length + ' ' + (document.querySelectorAll('#chart button.sc').length === 0);
      $('scalesBtn').click();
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
    check(ui.mode === 'lines' && ui.kind === 'runs' && ui.runsSel === 'true' && ui.drills === 'run-scale,run-thirds,run-triads,run-triads-top,run-sevenths,run-penta,run-penta-fours,run-modes,run-fours,run-thirds-turn,run-minor6,run-blues',
      `Runs sub-tab lists the run drills: ${ui.drills}`);
    check(ui.shownRows && ui.hiddenRows, `Runs shows the run's controls, not the left hand's: ${JSON.stringify(ui)}`);
    check(ui.labels === 'Dorian,Mixolydian,Ionian,Ionian', `chord scales on the chart: ${ui.labels}`);
    check(ui.back.startsWith('guide-half') && ui.back.endsWith('true') && ui.remembered === 'run-scale', `each sub-tab keeps its drill: ${ui.back} / ${ui.remembered}`);
    check(ui.tabsOffComping && ui.togetherOwn === 'run-scale', `no sub-tabs on Comping; Together's run apart: ${ui.togetherOwn}`);

    const res = await evaluate(`(async () => {
      document.getElementById('startBtn').click();
      const T = window.__driller, S = T.session, sleep = (ms) => new Promise((r) => setTimeout(r, ms));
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
      while (window.__driller.session) await sleep(50);
      const g = S.grading;
      return {
        hint, mode: g.mode, comp: S.cfg.run && !S.cfg.together,
        run: { correct: g.grader.stats.correct, wrong: g.grader.stats.wrong, off: g.grader.stats.off, missed: g.grader.stats.missed, extras: g.grader.stats.extras },
        dialogOpen: document.getElementById('summary').open,
        stats: document.getElementById('sumStats').innerText.replace(/\\n/g, ' | '),
      };
    })()`);
    await shot('lineruns');
    check(res.hint.includes('D Dorian') && !res.hint.includes('start on'), `count-in hint: the scale, no next notes: ${res.hint}`);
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
      const T = window.__driller, S = T.session;
      await sleep(1200);
      T.app.noteOn(100, 90, performance.now()); T.app.noteOff(100); // the player's own: not graded
      let lh = 0, rh = 0;
      while (window.__driller.session) {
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
      const S = window.__driller.app.settings;
      const out = {};
      set('exercise', 'guide-half');
      out.hiddenOff = $('soloBox').style.display === 'none' && ![...$('exercise').options].some((o) => o.value === 'solo-bebop');
      $('lineSolo').click();
      out.shown = $('soloBox').style.display !== 'none';
      out.listed = S.exercise === 'solo-bebop' && S.lineKind === 'solo' && $('lineSolo').getAttribute('aria-selected') === 'true'
        && document.querySelector('#secDrill .drill-row').style.display === 'none' && $('soloInvented').hidden && !$('soloReal').hidden;
      // the sub-tabs: a target, a shoe, a light bulb; Solo; no Invented / Real bars switch
      out.tabs = ['lineTargets', 'lineRuns', 'lineSolo'].map((id) => $(id).querySelector('[data-icon]')?.dataset.icon + ':' + $(id).textContent.trim()).join();
      out.noSwitch = !$('soloSourceSeg') && S.soloSource === 'real';
      return out;
    })()`);
    check(ui.hiddenOff && ui.shown && ui.listed, `the solo has its own Lines tab, its box shown only there: ${JSON.stringify(ui)}`);
    check(ui.tabs === 'target:Targets,shoe:Runs,bulb:Solo' && ui.noSwitch, `Lines' tabs: target, shoe, bulb; the solo from real bars only: ${JSON.stringify(ui)}`);
    await shot('solo-box');

    const auto = await evaluate(`(async () => {
      const $ = (id) => document.getElementById(id), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      const set = (id, v) => { const el = $(id); el.value = v; el.dispatchEvent(new Event('input')); };
      $('lineSolo').click(); set('tempo', 220);
      if (!$('autoPlay').checked) $('autoPlay').click();
      $('startBtn').click();
      for (let i = 0; i < 300 && !window.__driller.session; i++) await sleep(30); // real bars: built first
      const T = window.__driller, S = T.session;
      let lit = 0, hint = '';
      while (window.__driller.session) {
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
    check(auto.lit >= 1 && auto.lit <= 2 && !auto.summary && auto.hint === '', `solo auto-play lights a key (two as a grace note hands over), no next notes on the card: ${auto.hint}`);

    const play = await evaluate(`(async () => {
      const $ = (id) => document.getElementById(id), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      const set = (id, v) => { const el = $(id); el.value = v; el.dispatchEvent(new Event('input')); };
      $('lineSolo').click(); set('tempo', 160);
      $('startBtn').click();
      for (let i = 0; i < 300 && !window.__driller.session; i++) await sleep(30); // real bars: built first
      const T = window.__driller, S = T.session, g = S.grading;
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
      // followed, not graded: right notes green on the staff, a wrong one not; no message, log or summary
      const hit = [0, 1, 2, 3].map((k) => !!$('fbScore').querySelector('.n' + k + '.hit'));
      const card = $('fbMain').textContent;
      const swingOk = g.swing > 0.6 && g.swing < 2 / 3; // 160 bpm: straighter than a triplet
      while (window.__driller.session) await sleep(50);
      return { swingOk, hit, card, summary: $('summary').open, log: $('log').children.length };
    })()`);
    check(play.swingOk && JSON.stringify(play.hit) === '[true,true,true,false]' && !play.summary && play.log === 0,
      `following the solo: right notes go green on the staff, no score, log or summary: ${JSON.stringify(play)}`);
    await shot('solo-follow');
    await evaluate(`(() => { document.getElementById('summary').close(); document.getElementById('lineTargets').click(); })()`);
  });

  // Lines · Invented solo from real bars: the source switch, its controls, a solo stitched from WJD bars, its sources
  await section('realsolo', async () => {
    const ui = await evaluate(`(async () => {
      const $ = (id) => document.getElementById(id), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      const set = (id, v) => { const el = $(id); el.value = v; el.dispatchEvent(new Event('input')); };
      const S = window.__driller.app.settings, out = {};
      $('lineSolo').click();
      set('soloSource', 'real');
      out.boxes = $('soloInvented').hidden && !$('soloReal').hidden;
      // words: favour, avoid, either
      const chip = () => document.querySelector('#realWords button[data-word=enclosure]');
      out.words = document.querySelectorAll('#realWords button').length;
      chip().click(); const fav = S.soloReal.favour.includes('enclosure') && chip().getAttribute('aria-pressed') === 'true';
      chip().click(); const avo = S.soloReal.avoid.includes('enclosure') && chip().dataset.state === 'avoid';
      chip().click(); out.cycle = fav && avo && !S.soloReal.favour.length && !S.soloReal.avoid.length && !chip().dataset.state;
      // sliders
      const sl = $('realBusy'); sl.value = '80'; sl.dispatchEvent(new Event('input'));
      const run = $('realRun'); run.value = '2'; run.dispatchEvent(new Event('input'));
      out.sliders = S.soloReal.busy === 0.8 && S.soloReal.run === 2 && $('realRunVal').textContent === '2 bars';
      // fit the chord scales: two modes, Regular by default; Fit also moves notes into the scale
      const fitOn = () => [...document.querySelectorAll('#realFit button[aria-pressed=true]')].map((b) => b.dataset.v).join();
      const fitWas = fitOn(), fitModes = [...document.querySelectorAll('#realFit button')].map((b) => b.textContent).join();
      document.querySelector('#realFit button[data-v=fit]').click();
      out.fit = fitModes === 'Regular,Fit' && fitWas === 'regular' && fitOn() === 'fit' && S.soloReal.fit === 'fit';
      // whose bars: eras and players once the bars are in
      $('realWhoBtn').click();
      for (let i = 0; i < 200 && !document.querySelector('#realWhoRows button[data-era]'); i++) await sleep(50);
      out.whoOpen = !$('realWhoPanel').hidden;
      document.querySelector('#realWhoRows button[data-era=BEBOP]').click();
      document.querySelector('#realWhoRows button[data-player="Charlie Parker"]').click();
      out.who = S.soloReal.eras.join() === 'BEBOP' && S.soloReal.players.join() === 'Charlie Parker' && $('realWhoVal').textContent === 'Bebop, Charlie Parker';
      document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
      out.whoCloses = $('realWhoPanel').hidden;
      return out;
    })()`);
    await shot('realsolo-box');
    Object.assign(ui, await evaluate(`(async () => {
      const $ = (id) => document.getElementById(id), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      const set = (id, v) => { const el = $(id); el.value = v; el.dispatchEvent(new Event('input')); };
      const out = {};
      // the settings changed: the dice lights, and the solo is made only when it's rolled
      set('tempo', 220);
      out.due = $('soloNew').classList.contains('due') && /changed/.test($('soloNew').dataset.tip);
      $('soloNew').click();
      out.rolled = !$('soloNew').classList.contains('due');
      // Regular ⇄ Fit: the same bars, applied at once, no roll
      document.querySelector('#realFit button[data-v=regular]').click();
      const fitNoDue = !$('soloNew').classList.contains('due');
      document.querySelector('#realFit button[data-v=fit]').click();
      out.fitLive = fitNoDue && !$('soloNew').classList.contains('due');
      // Fit: a scale picked on the chart moves the notes, never picks other bars (no roll, no new search)
      {
        const A = window.__driller.app, chart = A.chart, S = A.settings;
        await A.real.make(chart, A.realOpts(chart));
        const picks0 = JSON.stringify(A.real.built(chart, A.realOpts(chart)).picks), built0 = A.real.builtCount;
        const savedPicks = S.scalePicks[S.preset];
        const sc = [...document.querySelectorAll('#chart button.sc')].find((b) => b.offsetParent);
        sc.click(); await sleep(50);
        const other = document.querySelector('#scalePick button[data-scale]:not(.on)');
        other.click(); await sleep(50);
        const st = A.real.built(chart, A.realOpts(chart));
        out.scaleFit = { noDue: !$('soloNew').classList.contains('due'), same: !!st && JSON.stringify(st.picks) === picks0,
          live: A.realOpts(chart).fitScales !== undefined, scale: other.dataset.scale };
        document.querySelector('#realFit button[data-v=regular]').click();
        out.scaleFit.regularDue = $('soloNew').classList.contains('due'); // Regular: a new scale is for the next roll
        document.querySelector('#realFit button[data-v=fit]').click();
        if (savedPicks) S.scalePicks[S.preset] = savedPicks; else delete S.scalePicks[S.preset];
        A.renderChart(chart); A.showDice();
        out.scaleFit.searches = A.real.builtCount - built0; // refits only: the search never ran again
        out.scaleFit.sameAfter = JSON.stringify(A.real.built(chart, A.realOpts(chart)).picks) === picks0;
      }
      // Start: it's built from real bars, then plays (Auto-play: every note right)
      if (!$('autoPlay').checked) $('autoPlay').click();
      $('startBtn').click();
      out.building = $('fbSub')?.textContent ?? '';
      for (let i = 0; i < 300 && !window.__driller.session; i++) await sleep(50);
      const T = window.__driller, Ses = T.session;
      out.started = !!Ses;
      const g = Ses.grading;
      out.figs = [...new Set(g.solo.chorus(0).map((n) => n.fig))];
      out.vel = g.solo.chorus(0).every((n) => n.vel > 0);
      while (window.__driller.session) await sleep(30);
      await sleep(100);
      out.mode = g.mode; out.notes = g.solo.firstOf(1); out.stats = g.grader.stats;
      $('autoPlay').click();
      // the sources: piece by piece (a heading each, a button to hear it unless a rest), a row per bar, and the credit
      $('realSrcBtn').click();
      await sleep(50);
      const rows = [...$('realSrcRows').querySelectorAll('.n')];
      const pieces = T.app.real.last.stitched.pieces;
      out.sources = rows.length === T.app.chart.bars.length && $('realSrcRows').querySelectorAll('.pc').length === pieces.length
        && $('realSrcRows').querySelectorAll('button[data-hear]').length === pieces.filter((p) => !p.rest).length
        && /bar \\d/.test($('realSrcRows').textContent) && $('realCredit').textContent.includes('Weimar Jazz Database');
      const bars = T.app.real.last.bars.filter((b) => !b.rest);
      out.bebop = bars.length > 0 && bars.every((b) => b.style === 'BEBOP' || b.performer === 'Charlie Parker');
      out.fitted = Array.isArray(T.app.real.last.stitched.fitted) && T.app.real.last.key.includes('"scales"');
      // Fit's moved notes: a dot on each ribbon cell with one, and on the staff each moved note marked, with its hover
      await sleep(300);
      const st = T.app.real.last.stitched, cellsMoved = new Set(st.fitted.map((m) => m.cell));
      out.moves = st.fitted.length;
      out.dots = document.querySelectorAll('#chart .st s.adj').length === [...cellsMoved].filter((t) => st.cells[t].bar < T.app.chart.bars.length).length;
      const drawn = [...document.querySelectorAll('#fbScore .vf-stavenote')];
      const solo = T.app.scoreSolo;
      out.marked = drawn.every((g) => {
        const m = /\bn(\d+)\b/.exec(g.getAttribute('class') ?? ''), n = m && solo.note(+m[1]);
        return !n || (n.moved !== undefined) === g.classList.contains('moved') && (n.moved === undefined || /^Played as .+; moved to .+ to fit /.test(g.dataset.tipBody));
      }) && drawn.length > 0;
      out.markedCount = document.querySelectorAll('#fbScore .vf-stavenote.moved').length;
      return out;
    })()`));
    check(ui.fit && ui.fitted, `the Fit switch: the chart's scales go into the solo: ${JSON.stringify({ fit: ui.fit, fitted: ui.fitted })}`);
    check(ui.boxes && ui.words === 11 && ui.cycle && ui.sliders, `Real bars: source switch, word chips (favour, avoid, either), sliders: ${JSON.stringify(ui)}`);
    check(ui.whoOpen && ui.who && ui.whoCloses, `whose bars: eras and players: ${JSON.stringify(ui)}`);
    check(ui.started && ui.mode === 'solo' && ui.notes > 10 && ui.stats.correct === ui.notes && ui.vel && ui.figs.some((f) => f !== 'scale' && f !== 'target'),
      `a solo stitched from real bars plays and grades: ${JSON.stringify({ ...ui, figs: ui.figs })}`);
    check(ui.due && ui.rolled && ui.fitLive, `the dice lights when the settings change (not for Regular ⇄ Fit), and goes out when rolled: ${JSON.stringify({ due: ui.due, rolled: ui.rolled, fitLive: ui.fitLive })}`);
    check(ui.scaleFit.noDue && ui.scaleFit.same && ui.scaleFit.live && ui.scaleFit.regularDue && ui.scaleFit.sameAfter,
      `Fit: a scale picked on the chart moves the notes, the bars kept (no roll); Regular lights the dice: ${JSON.stringify(ui.scaleFit)}`);
    check(ui.dots && ui.marked, `Fit's moved notes: ribbon dots and marked notes on the staff: ${JSON.stringify({ moves: ui.moves, dots: ui.dots, marked: ui.marked, markedCount: ui.markedCount })}`);
    check(ui.sources && ui.bebop, `sources list each bar, all from the chosen era and player: ${JSON.stringify(ui)}`);
    await shot('realsolo-sources');
    await evaluate(`(() => { document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); document.getElementById('lineTargets').click(); })()`);
  });

  // Lines · Invented solo is followed, not graded: the solo on a staff in the Feedback card (VexFlow), the line being
  // played on top, the note being played lit, notes played right green; no stats, log or summary
  await section('score', async () => {
    const r = await evaluate(`(async () => {
      const $ = (id) => document.getElementById(id), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      const set = (id, v) => { const el = $(id); el.value = v; el.dispatchEvent(new Event('input')); };
      const T = window.__driller, out = {};
      out.notFollow = !document.body.classList.contains('follow') && $('fbScore').hidden;
      $('lineSolo').click();
      for (let i = 0; i < 200 && !$('fbScore').querySelector('svg .vf-stavenote'); i++) await sleep(50);
      const svg = $('fbScore').querySelector('svg');
      out.follow = document.body.classList.contains('follow') && !$('fbScore').hidden && document.querySelector('.feedback .card-name').textContent === 'Solo';
      out.statsHidden = getComputedStyle(document.querySelector('.graded')).display === 'none';
      out.staves = svg ? svg.querySelectorAll('.vf-stave').length : 0;
      out.notes = svg ? svg.querySelectorAll('.vf-stavenote').length : 0;
      out.first = !!svg?.querySelector('.n0');
      out.chords = svg ? [...svg.querySelectorAll('text')].map((t) => t.textContent).filter((t) => /^[A-G]/.test(t)).slice(0, 4) : [];
      // the jazz words bracketed under the notes; the Words switch takes them away and back
      const words = () => [...$('fbScore').querySelectorAll('svg .word')];
      out.words = words().map((g) => g.querySelector('text').textContent).filter(Boolean);
      out.wordTip = words()[0]?.querySelector('title')?.textContent ?? '';
      // each word a band behind its notes, its tag under the staff
      out.bands = $('fbScore').querySelectorAll('svg .word-band').length >= words().length && words().every((g) => +g.querySelector('rect').getAttribute('width') > 10);
      $('scoreWords').click();
      await sleep(300);
      out.wordsOff = words().length === 0 && !$('fbScore').querySelector('svg .word-band') && $('scoreWords').getAttribute('aria-pressed') === 'false';
      $('scoreWords').click();
      for (let i = 0; i < 40 && !words().length; i++) await sleep(50);
      out.wordsBack = words().length > 0;
      // play it (Auto-play): the note being played lights, right notes go green, the lines turn, no summary
      set('tempo', 240);
      if (!$('autoPlay').checked) $('autoPlay').click();
      $('startBtn').click();
      for (let i = 0; i < 100 && !T.session; i++) await sleep(30);
      let lit = 0, firsts = new Set(), hits = 0;
      out.key = $('fbScore').querySelectorAll('.vf-keysignature text, .vf-keysignature path').length;
      while (T.session) {
        if ($('fbScore').querySelector('.vf-stavenote.now')) lit++;
        hits = Math.max(hits, $('fbScore').querySelectorAll('.vf-stavenote.hit').length);
        const f = $('fbScore').querySelector('.vf-stavenote[class*=" n"]');
        if (f) firsts.add(f.getAttribute('class'));
        await sleep(40);
      }
      $('autoPlay').click();
      out.lit = lit; out.turns = firsts.size;
      out.hits = hits;
      out.hitsCleared = !$('fbScore').querySelector('.vf-stavenote.hit');
      out.noSummary = !$('summary').open;
      out.after = !!$('fbScore').querySelector('svg .vf-stavenote');
      return out;
    })()`);
    check(r.notFollow && r.follow && r.statsHidden, `Invented solo: the Feedback card is the solo's score; no stats or log: ${JSON.stringify(r)}`);
    check(r.staves >= 4 && r.notes > 8 && r.first && r.chords.length >= 2, `the solo on staves, chord symbols above: ${JSON.stringify(r)}`);
    check(r.words.length >= 2 && r.bands && r.wordTip.length > 2 && r.wordsOff && r.wordsBack, `the words bracketed under the notes, with the Words switch: ${JSON.stringify({ words: r.words, bands: r.bands, tip: r.wordTip, off: r.wordsOff, back: r.wordsBack })}`);
    check(r.lit > 5 && r.turns >= 2 && r.hits > 5 && r.hitsCleared && r.noSummary && r.after && r.key === 0, `followed: the note being played lit, right notes green, the lines turn, no summary: ${JSON.stringify(r)}`);
    await shot('score');

    // real bars and odd meters: a stitched solo in 3/4, then 5/4, still written out bar for bar
    const odd = await evaluate(`(async () => {
      const $ = (id) => document.getElementById(id), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      const set = (id, v) => { const el = $(id); el.value = v; el.dispatchEvent(new Event('input')); };
      set('soloSource', 'real');
      $('chartText').value = '3/4 | Dm7 | G7 | 5/4 | Cmaj7 | 3/4 | A7 |'; $('chartText').dispatchEvent(new Event('input'));
      await sleep(50);
      for (let i = 0; i < 200 && !$('fbScore').querySelector('svg .vf-stavenote'); i++) await sleep(50);
      await sleep(300);
      const svg = $('fbScore').querySelector('svg');
      const meters = svg ? [...svg.querySelectorAll('.vf-timesignature')].length : 0;
      // the header's key (C), not the last chord's
      const keySig = svg ? svg.querySelectorAll('.vf-keysignature text, .vf-keysignature path').length : -1;
      return { notes: svg ? svg.querySelectorAll('.vf-stavenote').length : 0, staves: svg ? svg.querySelectorAll('.vf-stave').length : 0, meters, keySig };
    })()`);
    check(odd.notes > 4 && odd.staves === 4 && odd.meters >= 2 && odd.keySig === 0, `a stitched solo in 3/4 and 5/4, written out: ${JSON.stringify(odd)}`);
    await shot('score-odd');

    // the score fits its card at any width: narrower, fewer bars to a line, drawn again to fit; wider, more
    const fit = await evaluate(`(async () => {
      const $ = (id) => document.getElementById(id), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      const set = (id, v) => { const el = $(id); el.value = v; el.dispatchEvent(new Event('input')); };
      set('preset', 'blues'); $('tabLines').click(); $('lineSolo').click();
      for (let i = 0; i < 300 && !$('fbScore').querySelector('svg .vf-stavenote'); i++) await sleep(50);
      const look = () => {
        const sc = $('fbScore'), card = sc.closest('.card').getBoundingClientRect(), svg = sc.querySelector('svg');
        return { w: sc.clientWidth, svg: Math.round(svg?.getBoundingClientRect().width ?? 0), fits: Math.round(sc.getBoundingClientRect().right) <= Math.round(card.right) + 1,
          staves: sc.querySelectorAll('.vf-stave').length };
      };
      const settle = async (w0) => { for (let i = 0; i < 60; i++) { await sleep(50); const l = look(); if (l.w !== w0 && Math.abs(l.svg - l.w) <= 2) break; } await sleep(150); return look(); };
      const wide = look();
      const lay = document.querySelector('.layout');
      lay.style.width = '900px';
      const narrow = await settle(wide.w);
      lay.style.width = '';
      const back = await settle(narrow.w);
      set('preset', '251-long'); $('lineTargets').click();
      return { wide, narrow, back };
    })()`);
    check(fit.narrow.fits && fit.narrow.svg <= fit.narrow.w + 2 && fit.narrow.staves < fit.wide.staves && fit.back.staves === fit.wide.staves && fit.back.fits,
      `score: fits its card at any width, fewer bars to a line when narrow: ${JSON.stringify(fit)}`);
  });

  // Lines · Invented solo from real bars: Breaths, Classic or Natural, heard one against the other on the same solo: the
  // switch applies at once, with the same seed (no dice), and back again gives the same solo
  await section('breaths', async () => {
    const r = await evaluate(`(async () => {
      const $ = (id) => document.getElementById(id), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      const set = (id, v) => { const el = $(id); el.value = v; el.dispatchEvent(new Event('input')); };
      const A = window.__driller.app, S = A.settings, out = {};
      $('tabLines').click(); $('lineSolo').click();
      set('soloSource', 'real');
      const picks = () => JSON.stringify(A.soloShown()?.st.picks ?? null);
      // the solo for this section's settings: shown, and settled (a solo left from before may be rebuilt first)
      for (let i = 0, last = '', same = 0; i < 300 && same < 10; i++) { await sleep(50); const p = picks(); same = p !== 'null' && p === last ? same + 1 : 0; last = p; }
      const on = () => [...document.querySelectorAll('#realBreath button[aria-pressed=true]')].map((b) => b.dataset.v).join();
      out.modes = [...document.querySelectorAll('#realBreath button')].map((b) => b.textContent).join();
      out.classic = on() === 'classic' && S.soloReal.breath === 'classic';
      const seed = S.soloSeed, before = picks();
      document.querySelector('#realBreath button[data-v=natural]').click();
      for (let i = 0; i < 300 && picks() === before; i++) await sleep(50);
      out.natural = on() === 'natural' && S.soloReal.breath === 'natural' && picks() !== before;
      out.sameSeed = S.soloSeed === seed && !$('soloNew').classList.contains('due');
      document.querySelector('#realBreath button[data-v=classic]').click();
      for (let i = 0; i < 300 && picks() !== before; i++) await sleep(50);
      out.back = picks() === before;
      return out;
    })()`);
    check(r.modes === 'Classic,Natural' && r.classic && r.natural && r.sameSeed && r.back,
      `breaths: Classic by default; Natural applies at once on the same seed, no dice; Classic again is the same solo: ${JSON.stringify(r)}`);
  });

  // A real WJD solo, whole: Changes › Solos opens Milt Jackson's Bag's Groove as a chart that comes with its solo
  // (the header's badge, the solo card with the WJD credit), at the record's tempo on Lines · Solo; the solo
  // is the record's bars note for note, one piece; Stitched makes a stitched one over the same chart and back
  await section('wjdsolo', async () => {
    if (SHOTS) {
      await evaluate(`(async () => {
        const $ = (id) => document.getElementById(id), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
        $('hdrSong').click(); $('spSolos').click();
        for (let i = 0; i < 300 && $('spList').querySelectorAll('li[data-w]').length < 250; i++) await sleep(50);
      })()`);
      await shot('wjdsolo-list');
    }
    const r = await evaluate(`(async () => {
      const $ = (id) => document.getElementById(id), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      const A = window.__driller.app, S = A.settings, out = {};
      const until = async (f, n = 300) => { for (let i = 0; i < n && !f(); i++) await sleep(50); return !!f(); };
      A.storeProgressions(A.saved.filter((p) => !p.wjd)); // none left from a run before
      $('hdrSong').click();
      $('spSolos').click();
      out.list = await until(() => $('spList').querySelectorAll('li[data-w]').length > 250);
      out.badgeBefore = $('hdrWjd').hidden;
      const box = $('spSearch'); box.value = 'bags groove milt'; box.dispatchEvent(new Event('input'));
      box.value = "milt bag's"; box.dispatchEvent(new Event('input'));
      const rows = [...$('spList').querySelectorAll('li[data-w]')];
      out.found = rows.length === 1 && rows[0].textContent.includes('Milt Jackson') && rows[0].textContent.includes('vibes');
      rows[0]?.click();
      const p = A.savedSelected();
      out.saved = !!p && p.wjd === "Milt Jackson|Bag's Groove|175.1" && p.text.startsWith('| F7 | Bb7 | F7 | % |');
      out.where = [S.mode, S.lineKind, S.tempo].join();
      out.badge = !$('hdrWjd').hidden && $('hdrKey').textContent === 'in F';
      out.card = !$('wjdTake').hidden && $('soloBox').classList.contains('own') && $('wjdWho').textContent === 'Milt Jackson'
        && /Weimar Jazz Database/.test($('wjdTake').textContent) && getComputedStyle($('soloReal')).display === 'none';
      const st = () => A.soloShown()?.st;
      out.built = await until(() => st()?.picks.length === 24 && st().pieces.length > 1 && st().pieces.every((p, k) => p.phrase === k + 1)); // the solo as its phrases
      const first = st()?.picks[0][0];
      out.ownBars = !!st() && st().picks.every(([u, tr], t) => u === first + t && tr === 0) && st().pieces[0].performer === 'Milt Jackson';
      if (!S.chartStitches) $('stitchBtn').click(); // the ribbon shown
      await until(() => document.querySelector('.stitches'), 40);
      out.noLocks = !document.querySelector('.stitches button.lk[data-lock]') && !!document.querySelector('.stitches');
      // each phrase its own banner: hovered, all its cells light and no other; its label names it
      const ph2 = document.querySelector('.stitches .st[data-piece="1"]');
      ph2?.dispatchEvent(new PointerEvent('pointerover', { bubbles: true, pointerType: 'mouse' }));
      const lit = [...document.querySelectorAll('.stitches .st.hov')];
      const p2 = st().pieces[1];
      out.phraseHover = lit.length === p2.last - p2.first + 1 && lit.every((x) => x.dataset.piece === '1') && /Phrase 2/.test(ph2.textContent);
      $('chart').dispatchEvent(new PointerEvent('pointerleave', { pointerType: 'mouse' }));
      out.phraseHover &&= !document.querySelector('.stitches .st.hov');
      document.querySelector('#soloTakeSeg button[data-v=stitched]').click();
      out.stitched = await until(() => st() && st().pieces.length > 1 && !st().pieces[0].phrase) && S.soloTake === 'stitched' && getComputedStyle($('soloReal')).display !== 'none';
      document.querySelector('#soloTakeSeg button[data-v=solo]').click();
      out.back = await until(() => st()?.pieces[0]?.phrase === 1 && st().picks[0][0] === first);
      // played: the session's solo is the record's
      { const sw0 = $('soloSwing'); sw0.value = '0'; sw0.dispatchEvent(new Event('input')); } // as played, to compare against
      $('startBtn').click();
      await until(() => window.__driller.session, 100);
      const g = window.__driller.session?.grading;
      out.session = g?.mode === 'solo' ? g.solo.chorus(0).length : String(g?.mode);
      // the band follows the record's tempo (its smoothed beats), its mean the tempo set
      const ses = window.__driller.session, sh = ses?.cfg.tempoShape, spb = (b) => ses.tempoMap.inner.secondsPerBeatAt(b);
      out.shape = !!sh && sh.length === 96 && Math.abs(sh.reduce((a, x) => a + x, 0) / 96 - 1) < 1e-6
        && new Set(sh.slice(0, 16).map((x) => x.toFixed(4))).size > 1 && Math.abs(spb(10) / (60 / 175) - sh[10]) < 1e-6;
      const asPlayed = g?.solo.chorus(0).map((n) => n.feel);
      A.stop(false);
      // Swing all the way: the "and"s later (none earlier), the rest as played; the slider says so
      const sw = $('soloSwing'), swung = (v) => { sw.value = String(v); sw.dispatchEvent(new Event('input')); };
      swung(1);
      out.swingSet = A.settings.soloSwing;
      $('startBtn').click();
      await until(() => window.__driller.session, 100);
      const notes = window.__driller.session?.grading.solo.chorus(0) ?? [], more = notes.map((n) => n.feel);
      const and = notes.map((n) => { const f = n.beat % 1; return Math.abs(f - 0.5) < 0.01 || Math.abs(f - 2 / 3) < 0.01; });
      out.swing = more.length === asPlayed?.length && more.some((f, i) => f > asPlayed[i] + 0.01) && more.every((f, i) => f >= asPlayed[i] - 1e-9)
        && more.every((f, i) => and[i] || f === asPlayed[i]);
      A.stop(false);
      swung(0);
      // another chart: no badge, no card
      $('hdrSong').click(); $('spMine').click();
      $('preset').value = '251-long'; $('preset').dispatchEvent(new Event('input'));
      out.after = $('hdrWjd').hidden && $('wjdTake').hidden && !$('soloBox').classList.contains('own');
      A.storeProgressions(A.saved.filter((p) => !p.wjd));
      A.showSongPop?.(false);
      return out;
    })()`);
    const ok = r.list && r.badgeBefore && r.found && r.saved && r.where === 'lines,solo,175' && r.badge && r.card && r.built && r.ownBars
      && r.noLocks && r.phraseHover && r.stitched && r.back && r.session > 150 && r.shape && r.swingSet === 1 && r.swing && r.after;
    if (SHOTS) {
      await evaluate(`(async () => {
        const $ = (id) => document.getElementById(id), sleep = (ms) => new Promise((r) => setTimeout(r, ms)), A = window.__driller.app;
        $('hdrSong').click(); $('spSolos').click();
        const box = $('spSearch'); box.value = "milt bag's"; box.dispatchEvent(new Event('input'));
        $('spList').querySelector('li[data-w]').click();
        A.showSongPop?.(false);
        for (let i = 0; i < 300 && A.soloShown()?.st.pieces[0]?.phrase !== 1; i++) await sleep(50);
        await sleep(400);
      })()`);
      await shot('wjdsolo-card');
      await evaluate(`(() => { const A = window.__driller.app; A.storeProgressions(A.saved.filter((p) => !p.wjd)); })()`);
    }
    check(ok, `wjdsolo: Solos lists the WJD; Bag's Groove opens with its solo (badge, card, 175 bpm, Lines · solo), note for note, the band on the record's tempo, Swing turned up; Stitched and back: ${JSON.stringify(r)}`);
  });

  // Lines · Licks: the tab, the list by chord pattern and its filters; a lick opened is the chart, linked to its solo,
  // its bars played as recorded; All 12 keys plays it round the cycle; heard as played from its row; back to Solo
  await section('licks', async () => {
    const r = await evaluate(`(async () => {
      const $ = (id) => document.getElementById(id), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      const A = window.__driller.app, S = A.settings, out = {};
      const until = async (f, n = 300) => { for (let i = 0; i < n && !f(); i++) await sleep(50); return !!f(); };
      A.storeProgressions(A.saved.filter((p) => !p.wjd));
      S.lickFilter = {}; S.lickSort = 'shared';
      $('lineLicks').click();
      out.tab = S.mode === 'lines' && S.lineKind === 'solo' && S.soloLicks && $('lineLicks').getAttribute('aria-selected') === 'true'
        && $('lineSolo').getAttribute('aria-selected') === 'false' && !$('licksBox').hidden && $('soloBox').classList.contains('licks')
        && getComputedStyle($('soloReal')).display === 'none';
      const rows = () => [...$('lickList').querySelectorAll('li[data-l]')];
      const box = $('lickSearch');
      const type = (t) => { box.focus(); box.value = t; box.dispatchEvent(new Event('input')); };
      const press = (k) => box.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true }));
      const chips = () => [...$('lickActive').querySelectorAll('.lick-chip')].map((c) => c.textContent.trim());
      const facetBtn = (kind, value) => [...$('lickMoreBody').querySelectorAll('button[data-f]')].find((b) => { const f = JSON.parse(b.dataset.f); return f.kind === kind && String(f.value) === String(value); });
      out.noSelect = !$('lickCat') && !!$('lickCats').querySelector('button[data-cat="251"]');
      // a pattern chip: pressed, its count beside it, the list its licks
      $('lickCats').querySelector('button[data-cat="m251"]').click();
      out.list = await until(() => rows().length >= 30);
      const mchip = $('lickCats').querySelector('button[data-cat="m251"]');
      out.count = /^\\d+ licks$/.test($('lickCount').textContent) && mchip.getAttribute('aria-pressed') === 'true' && /^\\d+$/.test(mchip.querySelector('small').textContent)
        && chips().length === 1 && /Minor ii-V-i/.test(chips()[0]);
      out.chords = rows().slice(0, 10).every((li) => /m7♭5/.test(li.querySelector('.lick-chords').textContent));
      // More filters › Lands on 3: every row says so, a chip shows it, × takes it away
      $('lickMore').open = true;
      facetBtn('landing', '3').click();
      out.land = rows().length > 0 && rows().every((li) => /lands on the ♭?3$/.test(li.querySelector('.irl-sub').textContent)) && S.lickFilter.landing === '3'
        && chips().some((c) => /Lands on/i.test(c)) && $('lickMoreN').textContent === '1';
      [...$('lickActive').querySelectorAll('.lick-chip')].find((c) => /Lands on/i.test(c.textContent)).querySelector('button').click();
      out.land &&= !S.lickFilter.landing;
      // search: a player suggested as typed, Enter takes it as a chip; every row his
      type('parker');
      const sug = () => [...$('lickSuggest').querySelectorAll('li[data-s]')].map((li) => li.textContent);
      out.suggest = !$('lickSuggest').hidden && /Player\\s*Charlie Parker/i.test(sug()[0] ?? '');
      press('Enter');
      out.player = S.lickFilter.performer === 'Charlie Parker' && box.value === '' && $('lickSuggest').hidden
        && rows().length > 0 && rows().every((li) => /Charlie Parker/.test(li.querySelector('.irl-title').textContent));
      // several at once: read into all of them, the first suggestion; Enter sets them
      type('251 enclosures');
      out.multi = /Chords.*ii-V-I.*\\+.*Has.*Enclosures/i.test(sug()[0] ?? '');
      press('Enter');
      out.multi &&= S.lickCat === '251' && (S.lickFilter.words ?? []).includes('enclosure') && S.lickFilter.performer === 'Charlie Parker'
        && rows().every((li) => /Enclosures/.test(li.querySelector('.lick-words')?.textContent ?? ''));
      // Backspace in the empty box takes the last chip away; Clear all, everything
      press('Backspace');
      out.back1 = !(S.lickFilter.words ?? []).length && S.lickCat === '251';
      $('lickActive').querySelector('[data-clear]').click();
      out.clear = !S.lickCat && !Object.keys(S.lickFilter).length && $('lickActive').hidden
        && $('lickCats').querySelector('button[data-cat=""]').getAttribute('aria-pressed') === 'true';
      // words typed that name no player or tune don't empty the list: they're for the suggestions
      const nAll = rows().length;
      type('tritone');
      out.typedKeeps = rows().length === nAll && /Chords\\s*Tritone sub/i.test(sug()[0] ?? '');
      press('Enter');
      out.typedKeeps &&= S.lickCat === 'trit';
      // free words that do name a tune filter as typed
      $('lickCats').querySelector('button[data-cat=""]').click();
      type('bags groove');
      out.freeText = rows().length > 0 && rows().every((li) => /Bag's Groove/.test(li.querySelector('.irl-title').textContent));
      type(''); press('Escape');
      // Players: the top ones as chips with counts, most first; a click picks one, again drops it
      const pchips = () => [...$('lickPlayerChips').querySelectorAll('button[data-p]')];
      const nOf = (b) => +b.querySelector('small').textContent;
      out.players = pchips().length === 10 && pchips().every((b, i) => i === 0 || nOf(pchips()[i - 1]) >= nOf(b)) && !!$('lickPlayerChips').querySelector('[data-allp]');
      const top = pchips()[0], topName = top.dataset.p;
      top.click();
      out.pickPlayer = S.lickFilter.performer === topName && rows().every((li) => li.querySelector('.lick-who').textContent === topName)
        && pchips()[0].getAttribute('aria-pressed') === 'true' && chips().some((c) => c.includes(topName));
      pchips()[0].click();
      out.pickPlayer &&= !S.lickFilter.performer;
      // "+ more": every player, a box to find one; Enter picks the first found
      $('lickPlayerChips').querySelector('[data-allp]').click();
      const find = $('lickPlayerFind');
      out.allPlayers = !find.hidden && pchips().length > 30;
      find.value = 'coltrane'; find.dispatchEvent(new Event('input'));
      out.allPlayers &&= pchips().length === 1 && pchips()[0].dataset.p === 'John Coltrane';
      find.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      out.allPlayers &&= S.lickFilter.performer === 'John Coltrane';
      find.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      out.allPlayers &&= find.hidden;
      // a row's player name filters to that player
      $('lickActive').querySelector('[data-clear]')?.click();
      if (S.lickFilter.performer) [...$('lickActive').querySelectorAll('.lick-chip button')].forEach((b) => b.click());
      const who = rows()[3].querySelector('.lick-who'), whoName = who.textContent;
      const openedBefore = A.savedSelected()?.id;
      who.click();
      out.rowPlayer = S.lickFilter.performer === whoName && A.savedSelected()?.id === openedBefore && rows().every((li) => li.querySelector('.lick-who').textContent === whoName);
      S.lickFilter = {}; A.licks.show();
      $('lickCats').querySelector('button[data-cat="m251"]').click();
      out.more = !!$('lickList').querySelector('[data-more]');
      // open the first: the chart is its bars, linked to its solo, played note for note as recorded
      const first = rows()[0];
      first.click();
      const p = A.savedSelected();
      out.opened = !!p?.lick && !!p.wjd && p.name.startsWith('Lick: ') && S.lickProg === p.id && !$('hdrWjd').hidden && rows()[0].classList.contains('on');
      const bars = p?.lick?.bars ?? 0;
      const st = () => A.soloShown()?.st;
      out.built = await until(() => st()?.picks.length === bars);
      const sol = A.real.wjd().find((x) => x.key === p.wjd);
      out.ownBars = !!st() && st().picks.every(([u], t) => u === sol.first + p.lick.from + t);
      // All 12 keys: the chart twelve times over, each pass the lick again in its key
      const key = $('key'); key.value = 'all'; key.dispatchEvent(new Event('input')); key.dispatchEvent(new Event('change'));
      out.all = await until(() => st()?.picks.length === 12 * bars);
      const pk = st()?.picks ?? [];
      out.cycle = pk.length === 12 * bars && Array.from({ length: 12 }, (_, k) => pk[k * bars]).every(([u, tr], k) =>
        u === pk[0][0] && ((tr - pk[0][1]) % 12 + 12) % 12 === (5 * k) % 12);
      // another lick keeps All 12 keys and the one progression
      rows()[1].click();
      out.second = A.saved.filter((x) => x.lick).length === 1 && A.savedSelected()?.play === 'all';
      // heard from its row: its button down, again: up
      const hear = () => $('lickList').querySelector('li[data-l="2"] [data-hear]');
      hear().click();
      out.hear = hear().getAttribute('aria-pressed') === 'true';
      hear().click();
      out.hear &&= hear().getAttribute('aria-pressed') === 'false';
      // played: the session's solo is the lick
      $('startBtn').click();
      await until(() => window.__driller.session, 100);
      const g = window.__driller.session?.grading;
      out.session = g?.mode === 'solo' && g.solo.chorus(0).length > 0;
      out.lockedList = $('lickList').classList.contains('locked') && $('lineLicks').disabled;
      S.lickFilter = {}; S.lickCat = '251';
      A.stop(false);
      // back to Solo: the stitch controls again
      $('lineSolo').click();
      out.back = !S.soloLicks && $('licksBox').hidden && !$('soloBox').classList.contains('licks') && $('lineLicks').getAttribute('aria-selected') === 'false';
      // Hands together has no Licks
      $('tabTogether')?.click();
      out.together = $('lineLicks').hidden;
      A.storeProgressions(A.saved.filter((p) => !p.wjd));
      return out;
    })()`);
    const ok = Object.values(r).every((v) => v === true);
    if (SHOTS) {
      await evaluate(`(async () => {
        const $ = (id) => document.getElementById(id), sleep = (ms) => new Promise((r) => setTimeout(r, ms)), A = window.__driller.app;
        $('tabLines').click(); $('lineLicks').click();
        A.settings.lickCat = '251'; A.settings.lickFilter = { performer: 'Charlie Parker' }; $('lickMore').open = false;
        $('lickCats').querySelector('button[data-cat="251"]')?.click(); $('lickCats').querySelector('button[data-cat="251"]')?.click();
        for (let i = 0; i < 300 && !$('lickList').querySelector('li[data-l]'); i++) await sleep(50);
        $('lickList').querySelector('li[data-l]').click();
        if (!A.settings.chartStitches) $('stitchBtn').click();
        for (let i = 0; i < 300 && !document.querySelector('.stitches'); i++) await sleep(50);
        await sleep(400);
        const box = $('lickSearch'); box.focus(); box.value = 'enclos'; box.dispatchEvent(new Event('input')); // the suggestions open
      })()`);
      await shot('licks');
      await evaluate(`(() => { const A = window.__driller.app; A.storeProgressions(A.saved.filter((p) => !p.wjd)); })()`);
    }
    check(ok, `licks: the tab, Minor ii-V-i listed with counts, Lands on and Must have filter it, a lick opens as the chart played as recorded, All 12 keys round the cycle, heard from its row, played, back to Solo: ${JSON.stringify(r)}`);
  });

  // Changes › Solos sorted and filtered: the menus show only on Solos, a filter narrows the list (and its count), a sort
  // reorders it, both kept across a reload of the list; Clear puts every solo back in player order
  await section('solofilter', async () => {
    const r = await evaluate(`(async () => {
      const $ = (id) => document.getElementById(id), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      const A = window.__driller.app, out = {};
      const until = async (f, n = 300) => { for (let i = 0; i < n && !f(); i++) await sleep(50); return !!f(); };
      const pick = (id, v) => { $(id).value = v; $(id).dispatchEvent(new Event('change')); };
      const rows = () => [...$('spList').querySelectorAll('li[data-w]')];
      const bpm = (li) => +li.querySelector('.irl-sub').textContent.match(/(\\d+) bpm/)[1];
      if ($('songPop').hidden) $('hdrSong').click();
      $('spMine').click();
      out.hiddenOnMine = $('spSoloOpts').hidden;
      $('spSolos').click();
      out.list = await until(() => rows().length > 250);
      out.shownOnSolos = !$('spSoloOpts').hidden && $('spInst').options.length > 5 && $('spEra').options.length === 6;
      const all = rows().length;
      pick('spInst', 'tp');
      out.inst = rows().length > 10 && rows().length < all && rows().every((li) => li.textContent.includes('trumpet'))
        && $('spList').querySelector('.sp-group').textContent.includes(rows().length + ' of ' + all);
      pick('spEra', 'BEBOP');
      out.era = rows().length > 0 && rows().every((li) => li.textContent.includes('Bebop') && li.textContent.includes('trumpet'));
      pick('spEra', ''); pick('spInst', '');
      pick('spSort', 'tempo-desc');
      const t = rows().map(bpm);
      out.sort = rows().length === all && t.every((x, i) => i === 0 || t[i - 1] >= x);
      pick('spTempo', '0');
      out.tempo = rows().length > 0 && rows().every((li) => bpm(li) < 100);
      out.kept = JSON.parse(localStorage.getItem('driller-solo-list')).sort === 'tempo-desc';
      out.clearShown = !$('spOptsClear').hidden;
      $('spOptsClear').click();
      out.cleared = rows().length === all && $('spOptsClear').hidden && $('spSort').value === 'performer';
      // a solo opened sets the mixer's melody sound to its instrument's nearest: a trumpet solo, Trumpet
      const voice0 = A.settings.leadVoice;
      pick('spInst', 'tp');
      rows()[0].click();
      await sleep(100);
      out.voice = A.settings.leadVoice === 'trumpet' && $('leadVoice').querySelector('[data-voice="trumpet"]').getAttribute('aria-pressed') === 'true';
      pick('spInst', '');
      A.settings.leadVoice = voice0;
      A.storeProgressions(A.saved.filter((p) => !p.wjd));
      if (!$('songPop').hidden) $('hdrSong').click();
      return out;
    })()`);
    check(r && Object.values(r).every(Boolean), `solofilter: Solos sorts by tempo and filters by instrument, era and tempo; Clear restores; a trumpet solo sets the melody sound to Trumpet: ${JSON.stringify(r)}`);
  });

  // Lines · Invented solo from real bars: the stitches under the bars (a colour per source, notches and gaps at the
  // joins, a card naming the source and why it joins), following the piece being played
  // The ribbon lines up across a row of the chart: a joined tile ("%" bars, its thin bar lines) or the bar being
  // played sits no lower than a plain bar beside it
  await section('hoverrepeat', async () => {
    // a chord held over joined bars ("%"): the card follows the bar under the pointer, each repeat its own voicing
    const r = await evaluate(`(async () => {
      const $ = (id) => document.getElementById(id), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      const set = (id, v) => { const el = $(id); el.value = v; el.dispatchEvent(new Event('input')); };
      $('tabComping').click(); set('exercise', 'lh-rootless-4'); set('compRange', 'full');
      set('preset', 'custom'); const t = $('chartText'); t.value = 'Dm7 | % | % | % | G7 | % | Cmaj7 | %'; t.dispatchEvent(new Event('input'));
      const joinedAt = () => document.querySelector('#chart .bar.joined .chords span[data-beat="0"]');
      for (let i = 0; i < 100 && !joinedAt(); i++) await sleep(50);
      const sp = joinedAt();
      sp?.scrollIntoView({ block: 'center' });
      await sleep(100);
      if (!sp) return { joined: false, why: { text: $('chartText').value, preset: $('preset').value, bars: document.querySelectorAll('#chart .bar').length, joined: document.querySelectorAll('#chart .bar.joined').length, labels: [...document.querySelectorAll('#chart .chords span')].slice(0, 6).map((x) => x.dataset.beat + ':' + x.textContent), mode: window.__driller.app.settings.mode, session: !!window.__driller.session, saved: window.__driller.app.settings.preset, summary: $('summary').open } };
      const tile = sp.closest('.bar'), tr = tile.getBoundingClientRect(), lr = sp.getBoundingClientRect();
      const cards = [];
      for (let i = 0; i < 4; i++) {
        const x = tr.left + (i + 0.5) * tr.width / 4;
        sp.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: x, clientY: lr.top + lr.height / 2 }));
        const tip = $('chartTip'), sub = tile.querySelector('.sub-hover');
        cards.push({ shown: !tip.hidden, sub: sub?.dataset.bar, bar: (tip.innerText.match(/bar (\\d+)/i) ?? [])[1], notes: (tip.innerText.match(/([A-G][♭♯b#]?\\d ?){4}/) ?? [''])[0].trim() });
      }
      $('chart').dispatchEvent(new PointerEvent('pointerleave'));
      return { joined: true, cards };
    })()`);
    check(r.joined, 'hoverrepeat: Dm7 | % | % | % draws a joined tile' + (r.why ? ' ' + JSON.stringify(r.why) : ''));
    if (!r.joined) return;
    check(r.cards.every((c, i) => c.shown && c.sub === String(i)), `hoverrepeat: each bar of the held chord hovered on its own: ${JSON.stringify(r.cards)}`);
    check(new Set(r.cards.map((c) => c.notes)).size >= 2 && r.cards.every((c) => c.notes), `hoverrepeat: the card shows each repeat's own voicing: ${r.cards.map((c) => c.notes).join(' / ')}`);
  });

  await section('stacks', async () => {
    // a chord spelled in the solo's line (3-5-7-9 over Fm) is tagged on the score by its degrees
    const r = await evaluate(`(async () => {
      const $ = (id) => document.getElementById(id), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      const set = (id, v) => { const el = $(id); el.value = v; el.dispatchEvent(new Event('input')); };
      const app = window.__driller.app;
      $('lineSolo').click(); set('soloSource', 'real');
      set('preset', 'custom'); const t = $('chartText'); t.value = 'Fm7 | Fm7 | Bb7 | Bb7 | Ebmaj7 | Ebmaj7 | Abmaj7 | Abmaj7'; t.dispatchEvent(new Event('input'));
      if (!app.settings.scoreWords) $('scoreWords').click();
      const notes = () => app.scoreSolo ? app.scoreSolo.chorus(0) : [];
      let st = null;
      for (let roll = 0; roll < 12 && !st; roll++) {
        if (roll) $('soloNew').click();
        for (let i = 0; i < 200 && (!app.scoreSolo || document.querySelector('#fbScore .building') || $('soloNew').classList.contains('busy')); i++) await sleep(50);
        await sleep(400);
        st = notes().find((n) => n.stack) ?? null;
      }
      if (!st) return { found: false };
      const k = notes().indexOf(st);
      // put the score's window on it: hover-free, step the stepper isn't needed: the tags of the window shown now
      const tags = [...$('fbScore').querySelectorAll('g.word text')].map((x) => x.textContent);
      const pretty = st.stack.degs.replace(/b/g, '♭').replace(/#/g, '♯');
      const inWindow = !!$('fbScore').querySelector('.n' + k);
      return { found: true, degs: st.stack.degs, q: st.stack.q, tags, pretty, inWindow, same: notes().filter((n) => n.stack?.id === st.stack.id).length };
    })()`);
    check(r.found, 'stacks: a solo over Fm7 Bb7 Ebmaj7 Abmaj7 spells a chord somewhere in a dozen rolls');
    if (!r.found) return;
    check(/^(b|#)?\d+(-(b|#|maj)?\d+){2,}$/.test(r.degs) && r.same >= 3, `stacks: its notes carry the degrees: ${r.degs} (${r.q ?? '?'}), ${r.same} notes`);
    check(!r.inWindow || r.tags.includes(r.pretty), `stacks: the score tags it by degree: ${r.pretty} in ${JSON.stringify(r.tags)}`);
  });

  await section('stitchalign', async () => {
    const r = await evaluate(`(async () => {
      const $ = (id) => document.getElementById(id), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      const set = (id, v) => { const el = $(id); el.value = v; el.dispatchEvent(new Event('input')); };
      const S = window.__driller.app.settings;
      $('lineSolo').click(); set('soloSource', 'real');
      set('preset', 'custom'); const t = $('chartText'); t.value = 'Dm7 | % | % | % | Ebm7 | % | % | % | Ebm7 | Dm7 | % | Dm7'; t.dispatchEvent(new Event('input'));
      if (!S.chartStitches) $('stitchBtn').click();
      for (let i = 0; i < 200 && (!document.querySelector('#chart .st.sc0') || document.querySelector('#chart .st.scramble')); i++) await sleep(50);
      const rows = new Map();
      for (const st of document.querySelectorAll('#chart .bar > .stitches')) {
        const bar = st.parentElement, top = Math.round(bar.getBoundingClientRect().top);
        const cells = [...st.querySelectorAll('.st')].map((c) => Math.round(c.getBoundingClientRect().top));
        rows.set(top, [...(rows.get(top) ?? []), ...cells]);
      }
      const spread = [...rows.values()].map((tops) => Math.max(...tops) - Math.min(...tops));
      const joined = document.querySelectorAll('#chart .bar.joined').length;
      // the bar being played: start, let a bar or two go by
      $('startBtn').click(); await sleep(3500);
      const rows2 = new Map();
      for (const st of document.querySelectorAll('#chart .bar > .stitches')) {
        const top = Math.round(st.parentElement.getBoundingClientRect().top);
        rows2.set(top, [...(rows2.get(top) ?? []), ...[...st.querySelectorAll('.st')].map((c) => Math.round(c.getBoundingClientRect().top))]);
      }
      const playing = [...rows2.values()].map((tops) => Math.max(...tops) - Math.min(...tops));
      $('startBtn').click(); await sleep(200); if ($('summary').open) $('summary').close();
      set('preset', '251-long');
      return { rows: rows.size, joined, spread, playing };
    })()`);
    check(r.rows > 1 && r.joined > 0 && r.spread.every((d) => d <= 1), `stitchalign: the ribbon level across each row, joined tiles too: ${JSON.stringify(r)}`);
    check(r.playing.every((d) => d <= 1), `stitchalign: and while playing: ${JSON.stringify(r.playing)}`);
  });

  await section('stitches', async () => {
    const ui = await evaluate(`(async () => {
      const $ = (id) => document.getElementById(id), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      const set = (id, v) => { const el = $(id); el.value = v; el.dispatchEvent(new Event('input')); };
      const S = window.__driller.app.settings, out = {};
      $('lineTargets').click();
      out.hiddenOff = $('stitchBtn').hidden && !document.querySelector('#chart .stitches'); // only on the solo tab
      $('lineSolo').click();
      set('soloSource', 'real');
      set('preset', '251-long'); set('key', 'C');
      if (!S.chartStitches) $('stitchBtn').click();
      for (let i = 0; i < 200 && (!document.querySelector('#chart .st.sc0') || document.querySelector('#chart .st.scramble')); i++) await sleep(50);
      // the bars line up in equal columns, however long a cell's label (a column never grows to hold it)
      {
        const ch = $('chart'), cs = getComputedStyle(ch), x0 = ch.getBoundingClientRect().left + parseFloat(cs.paddingLeft);
        const cols = cs.gridTemplateColumns.split(' ').map(parseFloat), w = cols[0];
        const label = [...document.querySelectorAll('#chart .st')].find((el) => el.textContent.length > 10);
        if (label) label.querySelector('span, b, i')?.insertAdjacentText('beforeend', ' and a very long title to push its column wider');
        await sleep(50);
        const cols2 = getComputedStyle(ch).gridTemplateColumns.split(' ').map(parseFloat);
        out.equalCols = { cols: cols2, same: cols2.every((c) => Math.abs(c - cols2[0]) < 1),
          onLines: [...ch.querySelectorAll(':scope > .bar')].every((b) => { const f = (b.getBoundingClientRect().left - x0) / w; return Math.abs(f - Math.round(f)) < 0.02; }) };
        window.__driller.app.showStitches();
      }
      await sleep(50);
      const cells = [...document.querySelectorAll('#chart .stitches .st')];
      const bars = window.__driller.app.chart.bars.length;
      out.shown = !$('stitchBtn').hidden && $('stitchBtn').getAttribute('aria-pressed') === 'true';
      out.cells = cells.length === bars;
      out.first = cells[0].classList.contains('k-start') && cells[0].textContent.includes('·');
      // each piece starts with a label; the bars that continue it have none and share its colour
      out.pieces = cells.every((c, i) => c.classList.contains('k-continues') ? !c.textContent && c.className.match(/sc\\d/)[0] === cells[i - 1].className.match(/sc\\d/)[0] : true);
      out.kinds = [...new Set(cells.map((c) => (c.className.match(/k-(\\w+)/) ?? [])[1]))];
      // under the ribbon, each cell's words as chips, in the solo's order of words, a click hearing its piece
      const app0 = window.__driller.app, stc = app0.real.built(app0.chart, app0.realOpts(app0.chart)), sws = [...document.querySelectorAll('#chart .stwords .sw')];
      out.chips = sws.length === cells.length && sws.every((sw, t) => [...sw.querySelectorAll('em')].map((e) => e.dataset.word).sort().join() === [...stc.bars[t].words].sort().join())
        && sws.some((sw) => sw.querySelector('em'));
      if (!out.chips) out.chipErr = JSON.stringify({ sws: sws.length, cells: cells.length, dom: sws.map((sw) => [...sw.querySelectorAll('em')].map((e) => e.dataset.word).join()), data: cells.map((_, t) => stc?.bars[t]?.words?.join()) });
      // the card: the source as heading, then where it's from and how it joins
      const splice = cells.find((c) => c.classList.contains('k-splice')) ?? cells[1];
      splice.dispatchEvent(new PointerEvent('pointerover', { bubbles: true }));
      await sleep(30);
      const tip = document.querySelector('.tip');
      out.tip = !tip.hidden && tip.classList.contains('lines') && / – .+, (bars? \\d|the pickup)/.test(tip.querySelector('b').textContent)
        && /(Bebop|Hard bop|Post-bop|Cool|Swing|Traditional|Fusion|Free),/.test(tip.textContent);
      out.tipText = tip.textContent;
      document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
      // a piece's card draws its bars on a staff, inside the screen
      const played = cells.find((c) => !c.classList.contains('rest') && c.classList.contains('k-start'));
      played.dispatchEvent(new PointerEvent('pointerover', { bubbles: true }));
      for (let i = 0; i < 100 && !tip.querySelector('.tip-extra svg'); i++) await sleep(30);
      const tr = tip.getBoundingClientRect();
      out.scoreNotes = tip.querySelectorAll('.tip-extra .vf-stavenote').length;
      out.score = tip.classList.contains('wide') && out.scoreNotes > 2 && !tip.hidden
        && tr.left >= 0 && tr.right <= innerWidth && tr.top >= 0 && tr.bottom <= innerHeight;
      // every piece's notes fit its staff, a busy one too
      out.clipped = [];
      for (const c of cells.filter((c) => !c.classList.contains('rest') && c.classList.contains('k-start'))) {
        c.dispatchEvent(new PointerEvent('pointerover', { bubbles: true }));
        for (let i = 0; i < 100 && !tip.querySelector('.tip-extra svg'); i++) await sleep(30);
        const box = tip.querySelector('.tip-extra').getBoundingClientRect();
        const right = Math.max(...[...tip.querySelectorAll('.tip-extra .vf-stavenote, .tip-extra .vf-beam')].map((n) => n.getBoundingClientRect().right));
        if (right > box.right - 2) out.clipped.push(c.dataset.piece + ':' + Math.round(right - box.right));
      }
      document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
      $('stitchBtn').dispatchEvent(new PointerEvent('pointerover', { bubbles: true }));
      out.plain = !tip.classList.contains('wide') && !tip.querySelector('.tip-extra');
      document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
      // the switch puts it away and back
      $('stitchBtn').click();
      out.off = !document.querySelector('#chart .stitches') && S.chartStitches === false;
      $('stitchBtn').click();
      out.back = !!document.querySelector('#chart .stitches');
      // playing: the piece being played lights
      set('tempo', 240);
      if (!$('autoPlay').checked) $('autoPlay').click();
      $('startBtn').click();
      for (let i = 0; i < 100 && !window.__driller.session; i++) await sleep(30);
      let lit = 0, litPieces = new Set();
      const heads = window.__driller.app.real.last.stitched.pieces.map((p) => p.performer);
      out.src = 0;
      while (window.__driller.session) {
        if (!$('fbSrc').hidden && heads.some((h) => $('fbSrc').textContent.includes(h) || $('fbSrc').textContent.includes('rest'))) out.src++;
        const now = [...document.querySelectorAll('#chart .st.now')];
        lit = Math.max(lit, now.length);
        for (const n of now) litPieces.add(n.dataset.piece);
        await sleep(30);
      }
      $('autoPlay').click();
      out.lit = lit >= 1; out.litPieces = litPieces.size;
      out.cleared = !document.querySelector('#chart .st.now');
      out.srcCleared = getComputedStyle($('fbSrc')).display === 'none';
      return out;
    })()`);
    check(ui.equalCols.same && ui.equalCols.onLines, `the chart's columns stay equal with long stitch labels: ${JSON.stringify(ui.equalCols)}`);
    check(ui.chips, `stitches: each cell's words as chips under the ribbon: ${ui.chipErr}`);
    check(ui.hiddenOff && ui.shown && ui.cells && ui.first && ui.pieces, `stitches: a ribbon cell per bar, a label where each piece starts: ${JSON.stringify(ui)}`);
    check(ui.tip, `a bar's card names its source and how it joins: ${ui.tipText}`);
    check(ui.score && ui.plain && !ui.clipped.length, `a piece's card shows its bars on a staff: ${JSON.stringify(ui)}`);
    check(ui.off && ui.back, `the Stitches switch: ${JSON.stringify(ui)}`);
    check(ui.lit && ui.litPieces >= 1 && ui.cleared, `the piece being played lights: ${JSON.stringify(ui)}`);
    check(ui.src > 5 && ui.srcCleared, `the Feedback card names the piece being played: ${JSON.stringify(ui)}`);
    await shot('stitches');

    // hear a piece as its player played it: a click on its ribbon, or its button in Sources; again: stop
    const hear = await evaluate(`(async () => {
      const $ = (id) => document.getElementById(id), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      const app = window.__driller.app, out = {};
      const pieces = app.real.last.stitched.pieces, k = pieces.findIndex((p) => !p.rest);
      const rib = document.querySelector('#chart .st[data-piece="' + k + '"]');
      out.tip = rib.dataset.tipBody.includes('Click: hear it');
      // the metronome is heard too: a click a beat, each bar's first accented
      const clicks = [], realClick = app.audio.click.bind(app.audio);
      app.audio.click = (t, accent, dest) => { clicks.push([t, accent]); realClick(t, accent, dest); };
      // the card stays up through the click
      rib.dispatchEvent(new PointerEvent('pointerover', { bubbles: true }));
      rib.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
      out.stays = !document.querySelector('.tip').hidden;
      rib.click();
      await sleep(50);
      out.hearing = app.hearing?.k === k && !window.__driller.session;
      out.lit = [...document.querySelectorAll('#chart .st.now')].every((s) => s.dataset.piece === String(k)) && !!document.querySelector('#chart .st.now');
      // a metronome over the piece, at the record's tempo, its pendulum swinging
      const metro = document.querySelector('#chart .stitches .metro'), tempo = app.settings.tempo; // the tempo set, not the record's
      out.metro = !!metro && Math.abs(parseFloat(metro.style.getPropertyValue('--beat')) - 60 / tempo) < 1e-3
        && metro.textContent === String(Math.round(tempo)) && getComputedStyle(metro.querySelector('.arm')).animationName === 'metroSwing'
        && Math.abs(metro.getBoundingClientRect().right - rib.getBoundingClientRect().right) < 4 && metro.getBoundingClientRect().bottom <= rib.getBoundingClientRect().top + 4; // (it slides in 3px)
      app.audio.click = realClick;
      const heard = app.real.asPlayed(k), spb = 60 / app.settings.tempo;
      out.clicks = clicks.length >= 2 && clicks.every(([t], i) => i === 0 || Math.abs(t - clicks[i - 1][0] - spb) < 1e-6)
        && clicks.filter(([, a]) => a).length === heard.bars.filter((b) => b < clicks.length).length && clicks[0][1] === true;
      rib.click();
      out.stopped = app.hearing === null && !document.querySelector('#chart .st.now') && !document.querySelector('#chart .metro');
      $('realSrcBtn').click();
      for (let i = 0; i < 100 && !$('realSrcRows').querySelector('button[data-hear]'); i++) await sleep(30);
      const b = $('realSrcRows').querySelector('button[data-hear="' + k + '"]');
      b.click();
      await sleep(30);
      out.button = app.hearing?.k === k && b.getAttribute('aria-pressed') === 'true';
      // Start stops it
      $('startBtn').click();
      await sleep(50);
      out.startStops = app.hearing === null && !!window.__driller.session;
      $('startBtn').click();
      document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
      return out;
    })()`);
    check(hear.tip && hear.stays && hear.hearing && hear.lit && hear.metro && hear.clicks && hear.stopped && hear.button && hear.startStops, `hear a piece as played (ribbon, Sources): ${JSON.stringify(hear)}`);
    if (SHOTS) { // the metronome over a piece being heard
      await evaluate(`(() => { const app = window.__driller.app, k = app.real.last.stitched.pieces.findIndex((p) => !p.rest); document.querySelector('#chart .st[data-piece="' + k + '"]').click(); })()`);
      await new Promise((r) => setTimeout(r, 400));
      await shot('stitches-metro');
      await evaluate(`(() => { const h = window.__driller.app.hearing; if (h) document.querySelector('#chart .st[data-piece="' + h.k + '"]').click(); })()`);
    }

    // odd meters: a waltz with a bar of 5 (3 + 2): every bar filled, the 5/4 bar in two cells, the solo plays
    const odd = await evaluate(`(async () => {
      const $ = (id) => document.getElementById(id), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      const set = (id, v) => { const el = $(id); el.value = v; el.dispatchEvent(new Event('input')); };
      $('chartText').value = '3/4 | Dm7 | G7 | Cmaj7 | A7 | Dm7 | G7 | 5/4 | Cmaj7 | 3/4 | Cmaj7 |'; $('chartText').dispatchEvent(new Event('input'));
      await sleep(50);
      for (let i = 0; i < 200 && (!document.querySelector('#chart .st.sc0') || document.querySelector('#chart .st.scramble')); i++) await sleep(50);
      const tiles = [...document.querySelectorAll('#chart .bar')];
      const per = tiles.map((b) => b.querySelectorAll('.stitches .st:not(.none)').length);
      set('tempo', 240);
      if (!$('autoPlay').checked) $('autoPlay').click();
      $('startBtn').click();
      for (let i = 0; i < 100 && !window.__driller.session; i++) await sleep(30);
      const g = window.__driller.session?.grading, bad = [];
      if (g?.grader) { // what goes wrong, if anything: the verdicts that aren't right
        const G = g.grader, on = G.noteOn.bind(G), tick = G.tick.bind(G), map = window.__driller.session.tempoMap;
        const note = (e, t) => { if (e && e.kind !== 'soloGrace' && !(e.kind === 'solo' && e.verdict === 'good') && bad.length < 6) bad.push({ kind: e.kind, midi: e.midi, dev: e.dev, want: e.slot?.sn?.midi, at: t === undefined ? undefined : +map.timeToBeat(t).toFixed(3) }); };
        G.noteOn = (m, t) => { const r = on(m, t); note(r, t); return r; };
        G.tick = (t) => { const rs = tick(t); rs.forEach((e) => note(e)); return rs; };
      }
      while (window.__driller.session) await sleep(30);
      $('autoPlay').click();
      const st = g?.grader.stats;
      return { per, err: $('fbSub')?.textContent ?? '', mode: g?.mode, notes: g?.solo.firstOf(1), correct: st?.correct, missed: st?.missed, wrong: st?.wrong, extras: st?.extras, offbeat: st?.offbeat, bad: JSON.stringify(bad).slice(0, 900) };
    })()`);
    check(JSON.stringify(odd.per) === '[1,1,1,1,1,1,2,1]' && odd.mode === 'solo' && odd.notes > 8 && odd.correct === odd.notes,
      `a waltz with a bar of 5: a ribbon cell per bar, two in the 5/4 bar, and it plays: ${JSON.stringify(odd)}`);
    await shot('stitches-odd');
    await evaluate(`document.getElementById('lineTargets').click()`);
  });

  // Lines · Solo: lock pieces of the solo (the dice keeps them), or pick some to reroll (the dice rerolls only those)
  await section('locks', async () => {
    const ui = await evaluate(`(async () => {
      const $ = (id) => document.getElementById(id), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      const app = window.__driller.app, S = app.settings, out = {};
      $('lineSolo').click();
      if (!S.chartStitches) $('stitchBtn').click();
      for (let i = 0; i < 300 && !document.querySelector('#chart .st.sc0'); i++) await sleep(50);
      for (let i = 0; i < 200 && !$('fbScore').querySelector('svg'); i++) await sleep(50); // the score drawn (VexFlow loads on first use)
      const shown = () => app.real.shown().stitched;
      const cellsOf = (st, k) => { const p = st.pieces[k], o = []; for (let t = p.first; t <= p.last; t++) o.push(t); return o; };
      const scr = { seen: false, kept: true, score: true, tall: true };
      const roll = async () => {
        const n = app.real.builtCount, kept = new Set((S.soloLocks?.cells ?? []).map(String)), h0 = $('fbScore').offsetHeight;
        ($('soloPickGo').hidden ? $('soloNew') : $('soloPickGo')).click(); // with pieces picked, the big Reroll button
        for (let i = 0; i < 600 && app.real.builtCount === n; i++) {
          // while it stitches: the pieces made anew scramble in place, the locked ones stay; the score stays up, no smaller
          const sc = document.querySelectorAll('#chart .st.scramble');
          if (sc.length) {
            scr.seen = true;
            const cells = [...document.querySelectorAll('#chart .stitches .st')];
            scr.kept &&= cells.every((c, t) => !kept.has(String(t)) || !c.classList.contains('scramble'));
            scr.score &&= !!$('fbScore').querySelector('svg');
          }
          scr.tall &&= $('fbScore').offsetHeight >= h0;
          await sleep(15);
        }
        for (let i = 0; i < 100 && document.querySelector('#chart .st.scramble'); i++) await sleep(30);
        scr.tall &&= $('fbScore').offsetHeight >= h0;
        for (let i = 0; i < 100 && !document.querySelector('#chart .st.sc0'); i++) await sleep(30);
        return app.real.builtCount > n;
      };
      // lock the first piece: from its button on the ribbon; nothing heard changes
      const a = shown(), built0 = app.real.builtCount, lock0 = [0];
      // every bar its own lock (and dice), not just a piece's first
      out.lockBtns = document.querySelectorAll('#chart .stitches button.lk').length === a.picks.length
        && document.querySelectorAll('#chart .stitches button.rr').length === a.picks.length;
      document.querySelector('#chart .stitches button.lk[data-lock="0"]').click();
      out.locked = JSON.stringify(S.soloLocks?.cells) === JSON.stringify(lock0) && app.real.builtCount === built0
        && document.querySelectorAll('#chart .st.locked').length === lock0.length;
      out.diceTip = /1 bar locked stays/.test($('soloNew').dataset.tip);
      // a locked piece has no dice to pick it for a reroll; the others have one beside their lock
      out.lockWins = !document.querySelector('#chart .stitches button.rr[data-reroll="0"]')
        && document.querySelectorAll('#chart .stitches button.rr').length === a.picks.length - 1;
      // the dice: a new solo, the locked piece as it was
      out.rolled1 = await roll();
      let b = shown();
      out.kept = lock0.every((t) => JSON.stringify(b.picks[t]) === JSON.stringify(a.picks[t]));
      out.changed = b.picks.every((p, t) => lock0.includes(t) || p[0] !== a.picks[t][0]);
      out.stillLocked = document.querySelectorAll('#chart .st.locked').length >= lock0.length;
      // pick a piece to reroll: shift-click its ribbon; the dice counts it, and rerolls only it
      // one bar in the middle of a longer piece (the case asked for): roll till the solo has one
      let long = b.pieces.find((p) => p.last > p.first && !lock0.includes(p.last));
      for (let n = 0; n < 5 && !long; n++) { await roll(); b = shown(); long = b.pieces.find((p) => p.last > p.first && !lock0.includes(p.last)); }
      const tk = long ? long.last : b.picks.length - 1;
      out.mid = !!long;
      const redo = [tk];
      document.querySelector('#chart .stitches button.rr[data-reroll="' + tk + '"]').click();
      out.picked = document.querySelector('#chart .stitches button.rr[data-reroll="' + tk + '"]').getAttribute('aria-pressed') === 'true' && document.querySelectorAll('#chart .st.picked').length === redo.length && $('soloNew').classList.contains('some')
        && $('soloNew').dataset.count === '1' && !$('soloPickClear').hidden && $('soloNew').hidden
        && !$('soloPickGo').hidden && $('soloPickGo').textContent.trim() === 'Reroll 1 bar' && !window.__driller.app.hearing;
      out.rolled2 = await roll();
      const c = shown();
      out.onlyPicked = c.picks.every((p, t) => redo.includes(t) || JSON.stringify(p) === JSON.stringify(b.picks[t]));
      out.pickedNew = redo.every((t) => c.picks[t][0] !== b.picks[t][0]);
      out.picksCleared = !document.querySelector('#chart .st.picked') && !$('soloNew').classList.contains('some') && $('soloPickClear').hidden && $('soloPickGo').hidden && !$('soloNew').hidden;
      // the solo played is the one shown
      const before = JSON.stringify(c.picks);
      app.real.built(app.chart, app.realOpts(app.chart));
      out.sameOnStart = JSON.stringify(app.real.built(app.chart, app.realOpts(app.chart))?.picks) === before;
      // unpick all; Sources has a lock and a pick per piece, the same marks
      document.querySelector('#chart .stitches button.rr[data-reroll="' + (c.picks.length - 1) + '"]').click();
      out.unpick = $('soloNew').classList.contains('some');
      $('soloPickClear').click();
      out.unpick &&= !$('soloNew').classList.contains('some') && !document.querySelector('#chart .st.picked');
      $('realSrcBtn').click();
      for (let i = 0; i < 100 && !$('realSrcRows').querySelector('.pc'); i++) await sleep(30);
      const pcs = $('realSrcRows').querySelectorAll('.pc');
      out.sources = pcs.length === c.pieces.length && $('realSrcRows').querySelectorAll('button[data-lock]').length === pcs.length
        && $('realSrcRows').querySelectorAll('button[data-pick]').length === pcs.length;
      $('realSrcRows').querySelector('button[data-pick="' + (c.pieces.length - 1) + '"]').click();
      out.srcPick = Number($('soloNew').dataset.count) >= 1 && $('realSrcRows').querySelectorAll('.pc.picked').length === 1;
      if (!$('realSrcRows').querySelector('.pc').classList.contains('locked')) $('realSrcRows').querySelector('button[data-lock="0"]').click(); // lock it all (a reroll may have joined new bars to it)
      out.srcLock = $('realSrcRows').querySelector('.pc').classList.contains('locked');
      $('realSrcRows').querySelector('button[data-lock="0"]').click(); // unlock
      out.unlocked = S.soloLocks === null && !document.querySelector('#chart .st.locked') && !$('realSrcRows').querySelector('.pc.locked');
      $('soloPickClear').click();
      app.real.closePanels();
      Object.assign(out, { scrSeen: scr.seen, scrKept: scr.kept, scrScore: scr.score, scrTall: scr.tall });
      return out;
    })()`);
    check(ui.lockBtns && ui.locked && ui.diceTip, `locks: a lock per piece on the ribbon; locking changes nothing heard: ${JSON.stringify(ui)}`);
    check(ui.rolled1 && ui.kept && ui.changed && ui.stillLocked, `locks: the dice keeps a locked piece, makes the rest anew: ${JSON.stringify(ui)}`);
    check(ui.mid && ui.picked && ui.lockWins && ui.rolled2 && ui.onlyPicked && ui.pickedNew && ui.picksCleared, `locks: a piece's dice picks it; the dice rerolls only those, with other bars: ${JSON.stringify(ui)}`);
    check(ui.scrSeen && ui.scrKept && ui.scrScore && ui.scrTall, `locks: while it stitches, the pieces made anew scramble, locked ones stay, the score stays up at its size: ${JSON.stringify(ui)}`);
    check(ui.sameOnStart && ui.unpick, `locks: unpick all; Start plays the solo shown: ${JSON.stringify(ui)}`);
    check(ui.sources && ui.srcPick && ui.srcLock && ui.unlocked, `locks: Sources locks and picks each piece too: ${JSON.stringify(ui)}`);
    await shot('locks');
    // a piece locked, another picked: how they look
    await evaluate(`(() => {
      const app = window.__driller.app, n = app.real.shown().stitched.picks.length;
      document.querySelector('#chart .stitches button.lk[data-lock="0"]').click();
      if (n > 1) document.querySelector('#chart .stitches button.rr[data-reroll="' + (n - 1) + '"]').click();
    })()`);
    await evaluate(`new Promise((r) => setTimeout(r, 1300))`); // the Reroll button's entrance done, its glow at full
    await shot('locks-marked');
    // hovering a bar shows its lock and dice, on light chips that read on any cell: a rest's dark hatching too
    const at = await evaluate(`(() => {
      const cells = [...document.querySelectorAll('#chart .stitches .st')];
      const c = cells.find((x) => x.classList.contains('rest') && !x.classList.contains('locked')) ?? cells.find((x) => !x.classList.contains('locked') && !x.classList.contains('picked'));
      c.scrollIntoView({ block: 'center' });
      const r = c.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2, rest: c.classList.contains('rest'), i: cells.indexOf(c) };
    })()`);
    await hover(at.x, at.y);
    await evaluate(`new Promise((r) => setTimeout(r, 100))`);
    const hv = await evaluate(`(() => {
      const c = document.querySelectorAll('#chart .stitches .st')[${at.i}];
      return [...c.querySelectorAll('button.lk, button.rr')].map((b) => { const cs = getComputedStyle(b); return { op: cs.opacity, bg: cs.backgroundColor }; });
    })()`);
    check(hv.length === 2 && hv.every((b) => b.op === '1' && b.bg !== 'rgba(0, 0, 0, 0)'), `locks: hovering a bar shows its lock and dice on chips${at.rest ? ' (a rest)' : ''}: ${JSON.stringify(hv)}`);
    await shot('locks-hover');
    await hover(1, 1);
    // the dice: the picked piece scrambles in place while the new one stitches, the rest stays
    await evaluate(`(async () => {
      document.getElementById('soloNew').click();
      for (let i = 0; i < 100 && !document.querySelector('#chart .st.scramble'); i++) await new Promise((r) => setTimeout(r, 10));
    })()`);
    await shot('locks-scramble');
    await evaluate(`(async () => { for (let i = 0; i < 200 && document.querySelector('#chart .st.scramble'); i++) await new Promise((r) => setTimeout(r, 30)); })()`);
    await evaluate(`document.getElementById('soloPickClear').click(); window.__driller.app.settings.soloLocks = null; document.getElementById('lineTargets').click()`);
  });

  // The Monitor tab: chords held are named live, in a key if one is set
  await section('instrument', async () => {
    const r = await evaluate(`(async () => {
      const $ = (id) => document.getElementById(id), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      const app = window.__driller.app, body = document.body.classList;
      const tabs = () => ['tabPlay', 'tabLines', 'tabComping', 'tabTogether', 'tabWalking', 'tabMonitor'].filter((t) => $(t).offsetParent !== null).join();
      const sel = () => ['tabPlay', 'tabLines', 'tabComping', 'tabTogether', 'tabWalking', 'tabMonitor'].find((t) => $(t).getAttribute('aria-selected') === 'true');
      const shown = (id) => $(id).offsetParent !== null;
      const pick = async (id) => { $('instBtn').click(); await sleep(20); const open = !$('instPanel').hidden; $('instOpts').querySelector('[data-inst="' + id + '"]').click(); await sleep(20); return open; };
      const out = {};
      out.piano = { name: $('instName').textContent.trim(), tabs: tabs(), sel: sel(), lessons: shown('lessonsBtn'), ico: !!$('instName').querySelector('svg') };
      out.opened = await pick('bass4');
      out.bass = { name: $('instName').textContent.trim(), tabs: tabs(), sel: sel(), cls: body.contains('inst-bass') && body.contains('inst-bass4') && !body.contains('inst-piano'),
        lessons: shown('lessonsBtn'), closed: $('instPanel').hidden, stored: app.settings.instrument,
        pressed: $('instOpts').querySelector('[aria-pressed="true"]').dataset.inst };
      app.setMode('comping'); out.bassComping = sel(); // a tab bass lacks opens its home
      await pick('piano'); out.back = { tabs: tabs(), sel: sel() };
      $('tabComping').click(); await pick('guitar6'); out.guitar = { name: $('instName').textContent, tabs: tabs(), cls: body.contains('inst-guitar') };
      await pick('bass5'); out.bass5 = $('instName').textContent;
      await pick('piano'); out.remembered = sel();
      return out;
    })()`);
    check(r.piano.name === 'Piano' && r.piano.ico && r.piano.tabs === 'tabPlay,tabLines,tabComping,tabTogether,tabMonitor' && r.piano.sel === 'tabLines' && r.piano.lessons, 'instrument: piano has every tab, and the lessons: ' + JSON.stringify(r.piano));
    check(r.opened, 'instrument: the picker opens');
    check(r.bass.name === 'Bass' && r.bass.tabs === 'tabPlay,tabWalking,tabMonitor' && r.bass.sel === 'tabPlay' && r.bass.cls && !r.bass.lessons && r.bass.closed && r.bass.stored === 'bass4' && r.bass.pressed === 'bass4',
      'instrument: bass has its own tabs only, no piano lessons: ' + JSON.stringify(r.bass));
    check(r.bassComping === 'tabPlay', 'instrument: a piano tab asked for on bass opens its home: ' + r.bassComping);
    check(r.back.tabs === 'tabPlay,tabLines,tabComping,tabTogether,tabMonitor' && r.back.sel === 'tabLines', 'instrument: back on piano, its tabs and the tab it was on: ' + JSON.stringify(r.back));
    check(r.guitar.name === 'Guitar' && r.guitar.tabs === 'tabPlay,tabMonitor' && r.guitar.cls && r.bass5 === 'Bass 5', 'instrument: guitar and 5-string: ' + JSON.stringify(r.guitar) + ' ' + r.bass5);
    check(r.remembered === 'tabComping', 'instrument: piano reopens on the tab left: ' + r.remembered);
    await shot('instrument');
    if (SHOTS) { await evaluate(`window.__driller.app.setInstrument('bass4')`); await shot('instrument-bass'); }
  });

  // Walking (bass): the band without its bass, a walking line graded beat by beat; Auto-play walks it on the bass
  await section('walking', async () => {
    const r = await evaluate(`(async () => {
      const $ = (id) => document.getElementById(id), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      const set = (id, v) => { const el = $(id); el.value = v; el.dispatchEvent(new Event('input')); };
      const T = window.__driller, app = T.app, out = {};
      app.setInstrument('bass4'); $('tabWalking').click(); // (bass opens on its last tab: the instrument section checks its home)
      out.tab = { sel: $('tabWalking').getAttribute('aria-selected'), body: document.body.classList.contains('walking'), shown: $('tabWalking').offsetParent !== null };
      out.list = { groups: [...$('exercise').querySelectorAll('optgroup')].map((g) => g.label).join(), drills: $('exercise').options.length, value: $('exercise').value,
        desc: $('exDesc').textContent, split: $('splitRow').offsetParent === null, walkRow: $('walkingRow').offsetParent === null, lineTabs: $('lineTabs').offsetParent === null,
        dropdown: $('exercise').closest('.drill-row').offsetParent === null };
      // the picker: a kind, then its drills with their patterns
      const kinds = () => [...$('walkGroups').querySelectorAll('[data-wg]')];
      const rows = () => [...$('walkList').querySelectorAll('[data-wd]')];
      kinds().find((b) => b.dataset.wg === 'technique').click(); await sleep(20);
      out.pick = { kinds: kinds().map((b) => b.textContent).join(), tech: rows().map((b) => b.dataset.wd).join(), picked: app.settings.exercise,
        pressed: $('walkList').querySelector('[aria-pressed=true]')?.dataset.wd, trip: !!$('walkList').querySelector('.trip'), icons: kinds().every((b) => b.querySelector('svg')) };
      rows().find((b) => b.dataset.wd === 'walk-octaves').click(); await sleep(20);
      kinds().find((b) => b.dataset.wg === 'patterns').click(); await sleep(20);
      kinds().find((b) => b.dataset.wg === 'technique').click(); await sleep(20);
      out.pick.back = app.settings.exercise; // the one last used there
      // the Feedback card is the line on a staff, for every drill (the scale walk's too), before Start
      const notes = async () => { for (let i = 0; i < 100 && !$('fbScore').querySelector('.vf-stavenote'); i++) await sleep(20); await sleep(60); return $('fbScore').querySelectorAll('.vf-stavenote').length; };
      set('exercise', 'walk-scale'); const scale = await notes();
      set('exercise', 'walk-two'); await sleep(50); const two = await notes();
      out.score = { name: document.querySelector('.feedback .card-name').textContent, shown: !$('fbScore').hidden, scale, two, words: $('scoreWords').hidden,
        timing: $('timing').offsetParent === null, body: document.body.classList.contains('walk-score') };
      // the staff names each bar's technique, as the solo's Vocabulary does
      const bands = () => [...$('fbScore').querySelectorAll('.word-band')].map((b) => b.getAttribute('class').split(' ').find((c) => c.startsWith('w-')).slice(2));
      const tags = () => [...$('fbScore').querySelectorAll('g.word text')].map((t) => t.textContent);
      if ($('scoreWords').getAttribute('aria-pressed') !== 'true') $('scoreWords').click();
      set('exercise', 'walk-135a'); await notes();
      out.words = { button: $('scoreWords').offsetParent !== null, tags: tags().join(), red: $('fbScore').querySelectorAll('.vf-stavenote.word-target').length };
      // the skip drills: the skip on beat 2's "and" drawn as an eighth pair, banded by name
      set('exercise', 'walk-leap'); await notes(); await sleep(50);
      // the line's phrases as a ribbon under the bars, as the generated solo's stitches; a phrase hovered: its notes on a staff
      app.settings.chartStitches = true; app.refreshSolo(); await sleep(100);
      const cells = [...document.querySelectorAll('#chart .stitches .st[data-piece]')], tip = document.querySelector('.tip');
      out.phrases = { btn: !$('stitchBtn').hidden && $('stitchBtn').textContent, cells: cells.length, label: cells[0]?.textContent, ink: cells[0]?.style.getPropertyValue('--stc'),
        chips: document.querySelectorAll('#chart .stwords .sw em').length };
      cells[0].dispatchEvent(new PointerEvent('pointerover', { bubbles: true }));
      for (let i = 0; i < 100 && !tip.querySelector('.tip-extra svg'); i++) await sleep(30);
      out.phrases.head = tip.querySelector('b')?.textContent; out.phrases.notes = tip.querySelectorAll('.tip-extra .vf-stavenote').length;
      out.phrases.bands = tip.querySelectorAll('.tip-extra .word-band').length;
      document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); await sleep(50);
      // a phrase clicked: its notes alone on the bass, a click a beat, the metronome over it; again stops it
      { const bass0 = app.audio.bass, click0 = app.audio.click, heard = { bass: [], clicks: [] };
        app.audio.bass = function (t, m, d, dest) { heard.bass.push(m); return bass0.apply(this, arguments); };
        app.audio.click = function (t, a, dest) { heard.clicks.push(a); return click0.apply(this, arguments); };
        const c1 = document.querySelectorAll('#chart .stitches .st[data-piece]')[1];
        c1.click(); await sleep(80);
        out.hear = { bass: heard.bass.length, clicks: heard.clicks.join(), now: c1.classList.contains('now') || !!document.querySelector('#chart .stitches .st.now[data-piece="1"]'),
          metro: !!document.querySelector('#chart .stitches .metro'), hearing: app.hearing?.k };
        document.querySelectorAll('#chart .stitches .st[data-piece]')[1].click(); await sleep(50);
        out.hear.stopped = app.hearing === null && !document.querySelector('#chart .metro');
        app.audio.bass = bass0; app.audio.click = click0; }
      out.skip0 = { box: !$('walkSkipBox').hidden, pressed: $('walkSkipAt').querySelector('[aria-pressed=true]')?.dataset.v };
      $('walkSkipAt').querySelector('[data-v="3"]').click(); await sleep(300);
      out.skip0.id = app.walkId(); out.skip0.saved = app.settings.walkSkip;
      $('walkSkipAt').querySelector('[data-v="2"]').click(); await sleep(300);
      set('exercise', 'walk-135a'); await sleep(50); out.skip0.gone = $('walkSkipBox').hidden; set('exercise', 'walk-leap'); await notes();
      out.skip = { bands: [...new Set(bands())].sort().join(), notes: $('fbScore').querySelectorAll('.vf-stavenote').length, pair: !!$('walkList').querySelector('[data-wd="walk-leap"] .trip') && !$('walkList').querySelector('[data-wd="walk-leap"] .trip i') };
      // your mix: only enclosures and double chromatics, then another roll
      set('exercise', 'walk-mix'); await notes(); await sleep(50);
      const chips = () => [...$('walkMoves').querySelectorAll('[data-wm]')];
      out.mix = { shown: !$('walkMixBox').hidden, chips: chips().length, dots: chips().every((c) => c.querySelector('i')) };
      for (const id of chips().map((c) => c.dataset.wm)) if (!['enc', 'dbl'].includes(id)) $('walkMoves').querySelector('[data-wm="' + id + '"]').click();
      await sleep(400);
      out.mix.saved = JSON.stringify(app.settings.walkMix); out.mix.bands = [...new Set(bands())].sort().join(); out.mix.order = bands().join();
      const seed = app.settings.walkSeed; $('walkDice').click(); await sleep(400);
      out.mix.rolled = app.settings.walkSeed !== seed; out.mix.after = bands().join();
      // its skips: the Skip on row only with a skip in the mix, kept apart from the skip drills' own
      out.mix.skipHidden = $('walkSkipBox').hidden;
      $('walkAll').click(); out.mix.all = app.settings.walkMix; await sleep(200);
      // Clear: no technique, no line (the score says so, Start does nothing); All greys out only with every one in
      out.clear = { allOff: $('walkAll').disabled, clearOn: !$('walkClear').disabled, label: $('walkMixBox').querySelector('.grow').textContent };
      $('walkClear').click(); await sleep(300);
      out.clear.saved = JSON.stringify(app.settings.walkMix); out.clear.msg = $('fbScore').textContent; out.clear.staff = !!$('fbScore').querySelector('svg');
      out.clear.allOn = !$('walkAll').disabled; out.clear.clearOff = $('walkClear').disabled;
      $('startBtn').click(); await sleep(100); out.clear.noSession = !T.session;
      $('walkMoves').querySelector('[data-wm="enc"]').click(); await sleep(400);
      out.clear.one = JSON.stringify(app.settings.walkMix); out.clear.back = $('fbScore').querySelectorAll('.vf-stavenote').length > 0;
      $('walkAll').click(); await sleep(200);
      out.mix.skipShown = !$('walkSkipBox').hidden && $('walkSkipAt').querySelector('[aria-pressed=true]')?.dataset.v === 'each';
      $('walkSkipAt').querySelector('[data-v="1"]').click(); await sleep(300);
      out.mix.skipId = app.walkId(); out.mix.skipOwn = app.settings.walkSkip;
      $('walkSkipAt').querySelector('[data-v="each"]').click(); await sleep(200);
      // the player walks 1 3 5 + approach; the band has no bass, its piano comps
      set('exercise', 'walk-135a'); await notes();
      const calls = { bass: 0, ep: 0 };
      const bass = app.audio.bass, ep = app.audio.ep;
      app.audio.bass = function (...a) { calls.bass++; return bass.apply(this, a); };
      app.audio.ep = function (...a) { calls.ep++; return ep.apply(this, a); };
      $('startBtn').click();
      const S = T.session;
      const plan = [38, 41, 45, 44, 55, 46, 50, 49, 48, 52, 55, 47, 48, 52, 55, null];
      for (let s = 0; s < plan.length; s++) {
        const target = S.tempoMap.beatToTime(s) + (s % 2 ? 0.015 : -0.01);
        while (T.heardNow() < target) await sleep(2);
        if (s === 3) out.hint = $('targets').textContent;
        if (s === 7) out.lit = Object.fromEntries(['hit', 'bad', 'warn', 'now'].map((c) => [c, $('fbScore').querySelectorAll('.vf-stavenote.' + c).length]));
        if (plan[s] !== null) { app.noteOn(plan[s], 90, performance.now(), true); setTimeout(() => app.noteOff(plan[s]), 200); }
      }
      while (T.session) await sleep(50);
      await sleep(100);
      out.kept = Object.fromEntries(['hit', 'bad', 'warn', 'miss'].map((c) => [c, $('fbScore').querySelectorAll('.vf-stavenote.' + c).length]));
      out.played = { ...calls, summary: $('summary').open, stats: $('sumStats').innerText.replace(/\\n/g, ' | '),
        log: [...document.querySelectorAll('#log div')].reverse().map((d) => d.className + ': ' + d.innerText) };
      $('summary').close();
      // Auto-play: a free walk, on the bass, every note keeping the rules
      set('exercise', 'walk-mix'); set('tempo', 200);
      if (!$('autoPlay').checked) $('autoPlay').click();
      out.autoHelp = $('autoPlayHelp').textContent;
      calls.bass = 0;
      $('startBtn').click();
      const A = T.session;
      let lit = 0;
      let uneven = 0; // the beat being played: its mark as wide as the others
      while (T.session) {
        lit = Math.max(lit, $('fret').querySelectorAll('.sp.down').length);
        const now = document.querySelector('#chart .marks i.now');
        if (document.querySelector('#chart .stitches .st.now')) out.phraseNow = true;
        if (now) { const ws = [...now.parentElement.querySelectorAll('i')].map((i) => i.getBoundingClientRect().width); uneven = Math.max(uneven, Math.max(...ws) - Math.min(...ws)); }
        await sleep(15);
      }
      out.uneven = uneven;
      out.auto = { bass: calls.bass, lit, correct: A.grading.grader.stats.correct, slots: A.grading.grader.stats.slots, vl: [A.grading.grader.stats.vlOk, A.grading.grader.stats.vlChecked] };
      $('autoPlay').click();
      app.audio.bass = bass; app.audio.ep = ep;
      return out;
    })()`);
    await shot('walking');
    if (SHOTS) {
      await evaluate(`(async () => { const $ = (id) => document.getElementById(id); $('summary').close();
        if (document.body.classList.contains('side-folded')) $('sideFold').click(); $('secDrill').open = true;
        [...$('walkGroups').querySelectorAll('[data-wg]')].find((b) => b.dataset.wg === 'walk').click();
        $('walkList').querySelector('[data-wd="walk-mix"]').click(); await new Promise((r) => setTimeout(r, 600)); })()`);
      await shot('walking-picker');
      await evaluate(`(async () => { const $ = (id) => document.getElementById(id);
        [...$('walkGroups').querySelectorAll('[data-wg]')].find((b) => b.dataset.wg === 'technique').click();
        $('walkList').querySelector('[data-wd="walk-leap"]').click(); await new Promise((r) => setTimeout(r, 600)); })()`);
      await shot('walking-skip');
      await evaluate(`(async () => { const $ = (id) => document.getElementById(id), T = window.__driller;
        T.app.settings.tempo = 90; $('tempo').value = 90; $('tempo').dispatchEvent(new Event('input'));
        if (!$('autoPlay').checked) $('autoPlay').click(); $('startBtn').click(); await new Promise((r) => setTimeout(r, 5200)); })()`);
      await shot('walking-play');
      await evaluate(`(async () => { const $ = (id) => document.getElementById(id); await new Promise((r) => setTimeout(r, 700)); })()`);
      await shot('walking-play2');
      await evaluate(`(async () => { const $ = (id) => document.getElementById(id); if (window.__driller.session) $('startBtn').click(); $('autoPlay').click(); })()`);
      await evaluate(`(async () => { const c = document.querySelectorAll('#chart .stitches .st[data-piece]')[1]; const r = c.getBoundingClientRect();
        c.dispatchEvent(new PointerEvent('pointerover', { bubbles: true, clientX: r.left + 10, clientY: r.top + 5 })); await new Promise((r) => setTimeout(r, 900)); })()`);
      await shot('walking-phrase');
    }
    await evaluate(`window.__driller.app.setInstrument('piano')`);
    check(r.tab.sel === 'true' && r.tab.body && r.tab.shown, 'walking: bass opens on the Walking tab: ' + JSON.stringify(r.tab));
    check(r.list.groups === 'Time,Patterns,Approach,Technique,Walk' && r.list.drills === 26 && r.list.desc.length > 20 && r.list.split && r.list.walkRow && r.list.lineTabs && r.list.dropdown,
      'walking: its drills in kinds, no dropdown, no split, no walking-bass switch, no Lines sub-tabs: ' + JSON.stringify(r.list));
    check(r.pick.kinds === 'Time,Patterns,Approach,Technique,Walk' && r.pick.icons && r.pick.tech === 'walk-octaves,walk-pickup,walk-drop,walk-run,walk-skip,walk-octskip,walk-leap' && r.pick.picked === 'walk-octaves'
      && r.pick.pressed === 'walk-octaves' && r.pick.trip && r.pick.back === 'walk-octaves',
      'walking: a kind shows its drills, patterns drawn (a triplet bracketed), and picks the one last used there: ' + JSON.stringify(r.pick));
    const tones = r.played.log.map((l) => l.split(':')[0]);
    const want = ['good', 'good', 'good', 'good', 'warn', 'bad', 'good', 'good', 'good', 'good', 'good', 'good', 'good', 'good', 'good', 'miss'];
    check(JSON.stringify(tones) === JSON.stringify(want), 'walking: graded beat by beat (an unresolved approach warned, a wrong 3rd, a miss): ' + tones.join());
    check(r.played.log[3]?.includes('half step above G') && r.played.log[4]?.includes("didn't resolve") && r.played.log[5]?.includes('3rd'),
      'walking: the words name the approach and what was wanted: ' + r.played.log.slice(3, 6).join(' / '));
    check(r.played.bass === 0 && r.played.ep > 0, 'walking: no bass in the band, the piano comps: ' + JSON.stringify({ bass: r.played.bass, ep: r.played.ep }));
    check(r.played.summary && r.played.stats.includes('steps and approaches resolved'), 'walking: the summary counts the approaches: ' + r.played.stats);
    check(/root|half step|approach/i.test(r.hint ?? ''), 'walking: the hint says what the beat asks for: ' + r.hint);
    check(r.score.name === 'Bass line' && r.score.shown && r.score.scale === 8 && r.score.two === 4 && !r.score.words && r.score.timing && r.score.body,
      'walking: the Feedback card is the line on a staff, scale walk and two-feel too: ' + JSON.stringify(r.score));
    check(r.words.button && r.words.tags.includes('1 3 5') && r.words.tags.includes('½ approach') && r.words.red >= 1,
      'walking: the staff tags each bar\'s shape and approach, the notes approached red: ' + JSON.stringify(r.words));
    check(r.skip0.box && r.skip0.pressed === '2' && r.skip0.id === 'walk-leap~3' && r.skip0.saved === 3 && r.skip0.gone, 'walking: a skip drill picks the beat its skip falls on: ' + JSON.stringify(r.skip0));
    check(r.skip.bands === 'chromatic,leap' && r.skip.notes >= 10 && r.skip.pair, 'walking: an octave leap through a note, banded on the staff, its pills a pair: ' + JSON.stringify(r.skip));
    check(r.phrases.btn === 'Phrases' && r.phrases.cells === 4 && /octave leap/.test(r.phrases.label) && r.phrases.ink && r.phrases.chips >= 4
      && /^Dm7: octave leap/.test(r.phrases.head) && r.phrases.notes >= 5 && r.phrases.bands >= 1 && r.phraseNow,
      'walking: the line\'s phrases on a ribbon under the bars, a hover showing each on a staff, the one being played lit: ' + JSON.stringify({ ...r.phrases, now: r.phraseNow }));
    check(r.hear.bass === 5 && r.hear.clicks === 'true,false,false,false' && r.hear.now && r.hear.metro && r.hear.hearing === 1 && r.hear.stopped,
      'walking: a phrase clicked plays alone on the bass with the metronome, and stops on a second click: ' + JSON.stringify(r.hear));
    check(r.uneven < 2, 'walking: the beat being played is marked in place, the marks all one width: ' + r.uneven);
    check(r.mix.skipHidden && r.mix.skipShown && /^walk-mix~[\w.]+~\d+~1$/.test(r.mix.skipId) && r.mix.skipOwn === 2, 'walking: Mixed patterns picks where its skips fall: ' + JSON.stringify({ h: r.mix.skipHidden, s: r.mix.skipShown, id: r.mix.skipId, own: r.mix.skipOwn }));
    check(r.clear.allOff && r.clear.clearOn && r.clear.label === 'Vocabulary Used' && r.clear.saved === '[]' && /Enable at least 1 vocabulary device/.test(r.clear.msg) && !r.clear.staff
      && r.clear.allOn && r.clear.clearOff && r.clear.noSession && r.clear.one === '["enc"]' && r.clear.back, 'walking: Clear empties the vocabulary (the score asks for one, Start waits), All greys out with every technique in: ' + JSON.stringify(r.clear));
    check(r.mix.shown && r.mix.chips === 17 && r.mix.dots && r.mix.saved === '["dbl","enc"]' && r.mix.bands === 'chromatic,enclosure' && r.mix.rolled && r.mix.all === null,
      'walking: your mix draws only on what you pick, each in its colour; the dice rolls again; All resets: ' + JSON.stringify(r.mix));
    check(r.lit && r.lit.hit >= 1 && r.lit.bad === 1 && r.lit.warn === 1 && r.lit.now >= 1, 'walking: the staff lights the note being played, right, wrong and unresolved: ' + JSON.stringify(r.lit));
    check(r.kept.hit === 6 && r.kept.bad === 1 && r.kept.warn === 1 && r.kept.miss === 0, 'walking: after the end the staff keeps how each note went: ' + JSON.stringify(r.kept));
    check(r.auto.bass >= 16 && r.auto.correct === r.auto.slots && r.auto.slots >= 16 && r.auto.lit > 0 && r.autoHelp.includes('bass'),
      'walking: Auto-play walks mixed patterns on the bass, every note good, lit on the neck: ' + JSON.stringify(r.auto));
  });

  // Audio input & tuner (bass): an oscillator stands in for the instrument, through the real worklet and tracker
  await section('tuner', async () => {
    const r = await evaluate(`(async () => {
      const $ = (id) => document.getElementById(id), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      const app = window.__driller.app, out = {};
      const shown = (id) => $(id).offsetParent !== null;
      out.piano = shown('tunerPanel');
      app.setInstrument('bass4'); app.setMode('monitor');
      $('monKeys').querySelector('.mk.on')?.click();
      await sleep(50);
      out.bass = { hidden: !shown('tunerPanel'), notOnPage: !$('monTop').contains($('tunerPanel')), pill: shown('tunerBtn') };
      $('tunerBtn').click(); await sleep(50); // the Monitor opens it from the header too
      out.bass.shown = !$('tunerPop').hidden && shown('tunerPanel'); out.bass.btn = $('audioOn').textContent;
      const ctx = app.audio.ensure();
      const osc = new OscillatorNode(ctx, { type: 'sawtooth', frequency: 55 * Math.pow(2, 12 / 1200) }); // A1, 12 cents sharp
      const amp = new GainNode(ctx, { gain: 0 });
      osc.connect(amp); osc.start();
      await app.tuner.input.startFrom(amp);
      amp.gain.setValueAtTime(0.3, ctx.currentTime + 0.05);
      await sleep(600);
      out.on = { big: $('tbNote').textContent, sub: $('tbSub').textContent, cents: $('tbCents').textContent, state: $('tunerPanel').dataset.state,
        lit: [...$('fret').querySelectorAll('.sp.down')].map((d) => d.dataset.s + ':' + d.dataset.f).join(), chord: $('monChord').textContent, btn: $('audioOn').textContent };
      osc.frequency.setValueAtTime(41.2034, ctx.currentTime); // E1, in tune: a slide, no pluck
      await sleep(500);
      out.e = { big: $('tbNote').textContent, sub: $('tbSub').textContent, state: $('tunerPanel').dataset.state, lit: [...$('fret').querySelectorAll('.sp.down')].map((d) => d.dataset.s + ':' + d.dataset.f).join() };
      amp.gain.setValueAtTime(0, ctx.currentTime);
      await sleep(500);
      out.off = { lit: $('fret').querySelectorAll('.sp.down').length, big: $('tbNote').textContent };
      app.tuner.turnOff(); osc.stop();
      out.stopped = { btn: $('audioOn').textContent, on: $('tunerPanel').classList.contains('on'), saved: app.settings.audioIn };
      // the header's Tuner: from any tab, the same card under it; a red dot whenever it listens
      const rec = () => getComputedStyle($('tunerBtn').querySelector('.rec')).display !== 'none';
      document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); // the Monitor's opened card closed
      app.setMode('walking'); await sleep(50);
      out.hdr = { shown: shown('tunerBtn'), recOff: rec() };
      $('tunerBtn').click(); await sleep(50);
      out.hdr.open = !$('tunerPop').hidden && $('tunerPop').contains($('tunerPanel')) && shown('tunerPanel');
      const osc2 = new OscillatorNode(ctx, { type: 'sawtooth', frequency: 55 }); osc2.start();
      await app.tuner.input.startFrom(osc2); await sleep(100);
      out.hdr.recOn = rec(); out.hdr.btn = $('audioOn').textContent;
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); await sleep(50);
      out.hdr.closed = $('tunerPop').hidden && !shown('tunerPanel');
      out.hdr.recStill = rec(); // still listening with the card closed
      app.tuner.turnOff(); osc2.stop();
      out.hdr.recGone = !rec();
      document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
      app.setInstrument('bass4'); app.setMode('walking'); $('tunerBtn').click(); await sleep(30);
      app.setMode('monitor'); await sleep(30);
      out.hdr.monitor = shown('tunerBtn') && !$('tunerPop').hidden && shown('tunerPanel') && !$('monTop').contains($('tunerPanel'));
      // a bass while the band plays: no pill, the open card put away; both back after Stop
      app.setMode('walking'); await sleep(30); if ($('tunerPop').hidden) $('tunerBtn').click();
      $('startBtn').click(); await sleep(150);
      out.hdr.playing = { phase: document.body.dataset.phase, pill: shown('tunerBtn'), card: shown('tunerPanel') };
      app.stop(false); await sleep(50);
      out.hdr.playing.after = shown('tunerBtn');
      document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
      app.setInstrument('piano');
      out.hdr.piano = !shown('tunerBtn');
      return out;
    })()`);
    check(r.hdr.shown && !r.hdr.recOff && r.hdr.open && r.hdr.recOn && r.hdr.btn === 'Stop listening' && r.hdr.closed && r.hdr.recStill && r.hdr.recGone && r.hdr.piano && r.hdr.monitor
      && r.hdr.playing.phase === 'playing' && !r.hdr.playing.pill && !r.hdr.playing.card && r.hdr.playing.after,
      `tuner: the header's Tuner opens the card from every tab, the Monitor too, a red dot while listening, none on a piano: ${JSON.stringify(r.hdr)}`);
    // a look at it listening: A1 a little flat
    await evaluate(`(async () => {
      const $ = (id) => document.getElementById(id), app = window.__driller.app, ctx = app.audio.ensure();
      app.setInstrument('bass4'); app.setMode('monitor'); if ($('tunerPop').hidden) $('tunerBtn').click();
      const osc = new OscillatorNode(ctx, { type: 'sawtooth', frequency: 55 * Math.pow(2, -9 / 1200) });
      osc.start(); window.__tunerOsc = osc;
      await app.tuner.input.startFrom(osc);
      await new Promise((r) => setTimeout(r, 500));
    })()`);
    await shot('tuner');
    await evaluate(`(async () => { window.__driller.app.setMode('walking'); document.getElementById('tunerBtn').click(); await new Promise((r) => setTimeout(r, 300)); })()`);
    await shot('tuner-header'); // the header's Tuner open on Walking, listening: the red dot
    await evaluate(`(() => { const app = window.__driller.app; app.tuner.turnOff(); window.__tunerOsc.stop(); document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); app.setInstrument('piano'); })()`);
    check(!r.piano && r.bass.hidden && r.bass.notOnPage && r.bass.pill && r.bass.shown && r.bass.btn === 'Listen', 'tuner: no card on the Monitor\'s page; the header\'s Tuner opens it there, only on bass/guitar, Listen till it listens: ' + JSON.stringify([r.piano, r.bass]));
    check(r.on.big === 'A' && /A string/.test(r.on.sub) && /^\+1[0-4] ¢$/.test(r.on.cents) && r.on.state === 'sharp' && r.on.btn === 'Stop listening',
      'tuner: reads A1 12 cents sharp, the open A string: ' + JSON.stringify(r.on));
    check(r.on.lit.split(',').includes('1:0') && r.on.chord.includes('A'), 'tuner: the note heard lights the fretboard and the Monitor names it: ' + JSON.stringify(r.on));
    check(r.e.big === 'E' && /E string/.test(r.e.sub) && r.e.state === 'ok' && r.e.lit.split(',').includes('0:0') && !r.e.lit.split(',').includes('1:0'),
      'tuner: a slide to E1 in tune: a new note, the A gone: ' + JSON.stringify(r.e));
    check(r.off.lit === 0 && r.off.big === '–', 'tuner: silence ends the note: ' + JSON.stringify(r.off));
    check(r.stopped.btn === 'Listen' && !r.stopped.on && r.stopped.saved === false, 'tuner: Stop listening: ' + JSON.stringify(r.stopped));
  });

  // Pitch on the neck: Snap keeps a note heard on its fret; As heard slides it toward the next fret by its cents
  await section('fretpitch', async () => {
    const r = await evaluate(`(async () => {
      const $ = (id) => document.getElementById(id), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      const app = window.__driller.app, out = {};
      app.setInstrument('bass4'); app.setMode('monitor');
      const btn = (v) => $('fretBar').querySelector('[data-fpitch="' + v + '"]');
      if ($('fretPanel').hidden) $('fretMore').click(); // the settings' popover open
      out.shown = btn('snap').offsetParent !== null && btn('snap').getAttribute('aria-checked') === 'true';
      const ctx = app.audio.ensure();
      const osc = new OscillatorNode(ctx, { type: 'sawtooth', frequency: 55 * Math.pow(2, 30 / 1200) }); // A1, 30 cents sharp
      const amp = new GainNode(ctx, { gain: 0 });
      osc.connect(amp); osc.start();
      await app.tuner.input.startFrom(amp);
      amp.gain.setValueAtTime(0.3, ctx.currentTime + 0.05);
      await sleep(600);
      const spot = () => $('fret').querySelector('.sp.down[data-s="1"][data-f="0"]');
      const at = (f) => $('fret').querySelector('.sp[data-s="0"][data-f="' + f + '"]'); // the E string: nothing lit there
      const left = (el) => parseFloat(el.style.left);
      out.snap = left(spot()) === left(at(0)) ? 'on fret' : 'moved';
      btn('heard').click(); await sleep(200);
      const x0 = left(at(0)), x1 = left(at(1)), x = left(spot());
      out.heard = { frac: +((x - x0) / (x1 - x0)).toFixed(2), checked: btn('heard').getAttribute('aria-checked'), saved: app.settings.fretPitch };
      amp.gain.setValueAtTime(0, ctx.currentTime);
      await sleep(500);
      out.after = left($('fret').querySelector('.sp[data-s="1"][data-f="0"]')) === x0 && !$('fret').querySelector('.sp.bent');
      btn('snap').click();
      app.tuner.turnOff(); osc.stop();
      out.back = app.settings.fretPitch;
      app.setInstrument('piano');
      return out;
    })()`);
    check(r.shown && r.snap === 'on fret', 'fretpitch: Snap by default, a sharp A on its fret: ' + JSON.stringify(r));
    check(r.heard.frac > 0.15 && r.heard.frac < 0.45 && r.heard.checked === 'true' && r.heard.saved === 'heard', 'fretpitch: As heard: A1 30 cents sharp sits about a third of the way to fret 1: ' + JSON.stringify(r.heard));
    check(r.after && r.back === 'snap', 'fretpitch: the note ended, the spot is back on its fret: ' + JSON.stringify(r));
  });

  // Same note: All lights every place a note is played; One only where a hand would likely play it (where its string rings)
  await section('fretsame', async () => {
    const r = await evaluate(`(async () => {
      const $ = (id) => document.getElementById(id), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      const app = window.__driller.app, out = {};
      app.setInstrument('bass4'); app.setMode('monitor');
      const setSame = ((v) => { const t = document.getElementById('fretSame'); if ((t.getAttribute('aria-pressed') === 'true') !== (v === 'all')) t.click(); });
      const down = () => [...$('fret').querySelectorAll('.sp.down')].map((d) => d.dataset.s + ':' + d.dataset.f).join();
      out.def = $('fretSame').getAttribute('aria-pressed');
      app.noteOn(40, 80, performance.now()); await sleep(20); out.all = down();
      // no box: the likeliest place full, the others stepped back
      out.allOp = [...$('fret').querySelectorAll('.sp.down')].map((d) => +getComputedStyle(d).opacity).sort().join();
      app.noteOff(40); await sleep(800);
      setSame('one');
      app.noteOn(40, 80, performance.now()); await sleep(20);
      out.one = down();
      { const others = [...$('fret').querySelectorAll('.sp[data-m="40"]:not(.down)')];
        out.alt = { n: others.length }; }
      const ring = $('fret').querySelector('.ring'), sp = $('fret').querySelector('.sp.down');
      out.ringOnSpot = !!ring && Math.abs(parseFloat(ring.style.top) - parseFloat(sp.style.top)) < 0.5;
      app.noteOff(40); out.off = down(); await sleep(800); out.altGone = $('fret').querySelectorAll('.sp.down').length;
      app.noteOn(38, 80, performance.now()); out.next = down(); app.noteOff(38); await sleep(500);
      out.saved = app.settings.fretSame;
      setSame('all');
      app.setInstrument('piano');
      return out;
    })()`);
    // a look: One, an E held, one place lit
    await evaluate(`(() => { const app = window.__driller.app; app.setInstrument('bass4'); app.setMode('monitor'); ((v) => { const t = document.getElementById('fretSame'); if ((t.getAttribute('aria-pressed') === 'true') !== (v === 'all')) t.click(); })('one'); app.noteOn(40, 80, performance.now()); })()`);
    await shot('fretsame');
    await evaluate(`(() => { const app = window.__driller.app; app.noteOff(40); ((v) => { const t = document.getElementById('fretSame'); if ((t.getAttribute('aria-pressed') === 'true') !== (v === 'all')) t.click(); })('all'); app.setInstrument('piano'); })()`);
    check(r.allOp === '0.45,0.45,1', 'fretsame: All, no box: one place in full, the others dimmed: ' + r.allOp);
    check(r.def === 'true' && r.all.split(',').length === 3, 'fretsame: All by default, a note at every place: ' + JSON.stringify(r));
    check(r.one.split(',').length === 1 && r.all.split(',').includes(r.one) && r.ringOnSpot && r.off === '', 'fretsame: One lights one place, the string that rings, and lets go: ' + JSON.stringify(r));
    check(r.alt.n === 2 && r.altGone === 0, 'fretsame: One leaves the note\'s other places as they were, nothing lit when it ends: ' + JSON.stringify([r.alt, r.altGone]));
    check(r.next.split(',').length === 1 && r.saved === 'one', 'fretsame: the next note one place too, and it\'s kept: ' + JSON.stringify(r));
  });

  // Click to play: a key or a fret pressed on screen sounds and lights it, a slide moves the note, letting go stops it
  await section('clickplay', async () => {
    const r = await evaluate(`(async () => {
      const $ = (id) => document.getElementById(id), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      const app = window.__driller.app, out = {};
      const at = (el, fy = 0.5) => { el.scrollIntoView({ block: 'center', inline: 'center' }); const b = el.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height * fy }; };
      const fire = (el, type, p) => el.dispatchEvent(new PointerEvent(type, { bubbles: true, button: 0, pointerId: 1, pointerType: 'mouse', clientX: p.x, clientY: p.y }));
      const key = (m) => $('kbd').querySelector('.k[data-m="' + m + '"]');
      app.setMode('monitor'); await sleep(30);
      const before = new Set($('kbd').querySelectorAll('.k.down, .k.lh')); // lit by an earlier section
      const down = () => [...$('kbd').querySelectorAll('.k.down, .k.lh')].filter((k) => !before.has(k)).map((k) => +k.dataset.m).join();
      fire(key(84), 'pointerdown', at(key(84), 0.85)); await sleep(20); out.press = down();
      fire(key(84), 'pointermove', at(key(86), 0.85)); await sleep(20); out.slide = down();
      fire(key(86), 'pointerup', at(key(86), 0.85)); await sleep(20); out.up = down();
      fire(key(85), 'pointerdown', at(key(85), 0.3)); await sleep(20); out.black = down(); fire(key(85), 'pointerup', at(key(85), 0.3));
      // the range's handles up: a press moves a handle, it plays nothing
      app.setMode('lines'); $('rangeBtn').click(); await sleep(30);
      fire(key(84), 'pointerdown', at(key(84), 0.85)); await sleep(20); out.handles = down(); fire(key(84), 'pointerup', at(key(84), 0.85));
      $('rangeBtn').click();
      // the neck: the place pressed lights in full, the note's other places step back
      app.setInstrument('bass4'); app.setMode('monitor'); await sleep(30);
      const sp = $('fret').querySelector('.sp[data-s="1"][data-f="5"]');
      fire(sp, 'pointerdown', at(sp)); await sleep(20);
      const lit = [...$('fret').querySelectorAll('.sp.down')];
      out.fret = { m: sp.dataset.m, lit: lit.length, full: lit.filter((d) => !d.classList.contains('aside')).map((d) => d.dataset.s + ':' + d.dataset.f).join() };
      fire(sp, 'pointerup', at(sp)); await sleep(20); out.fretUp = $('fret').querySelectorAll('.sp.down').length;
      app.setInstrument('piano');
      return out;
    })()`);
    check(r.press === '84' && r.slide === '86' && r.up === '', 'clickplay: a key pressed plays, a slide moves it, letting go stops it: ' + JSON.stringify(r));
    check(r.black === '85', 'clickplay: a black key plays itself: ' + r.black);
    check(r.handles === '', 'clickplay: with the range handles up a press plays nothing: ' + r.handles);
    check(r.fret.lit > 1 && r.fret.full === '1:5' && r.fretUp === 0, 'clickplay: a fret pressed lights there in full, and lets go: ' + JSON.stringify(r.fret));
  });

  await section('walktab', async () => {
    const r = await evaluate(`(async () => {
      const $ = (id) => document.getElementById(id), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      const app = window.__driller.app, out = {};
      const until = async (sel) => { for (let i = 0; i < 100 && !$('fbScore').querySelector(sel); i++) await sleep(20); await sleep(60); };
      app.settings.scoreTab = false; // (a run that stopped halfway may have left it on)
      app.setInstrument('piano'); app.setMode('lines'); await sleep(30);
      out.piano = $('scoreTab').hidden;
      app.setInstrument('bass4'); $('tabWalking').click(); await until('.vf-stavenote');
      out.shown = !$('scoreTab').hidden && $('scoreTab').offsetParent !== null; out.def = $('scoreTab').getAttribute('aria-pressed');
      $('scoreTab').click(); await until('.vf-tabnote');
      const fb = $('fbScore'), strings = [28, 33, 38, 43];
      const tabs = [...fb.querySelectorAll('.vf-tabnote')];
      // every fret number played where its note sounds (the line is written an octave up)
      const solo = app.walkShown.solo;
      out.notes = tabs.length; out.staff = fb.querySelectorAll('.vf-stavenote').length; out.pressed = $('scoreTab').getAttribute('aria-pressed'); out.saved = app.settings.scoreTab;
      out.bad = tabs.filter((g) => {
        const m = /(?:^| )n(\\d+)/.exec(g.getAttribute('class')), f = /\\d+/.exec(g.textContent)?.[0];
        return !m || f === undefined || !strings.some((o) => o + +f === solo.note(+m[1]).midi - 12);
      }).length;
      out.chords = fb.querySelectorAll('.chord-sym').length;
      // overlap check: the Tab button clear of Vocabulary
      const a = $('scoreTab').getBoundingClientRect(), b = $('scoreWords').getBoundingClientRect();
      out.apart = a.left >= b.right || b.left >= a.right;
      // a line per string: four on a 4-string, five on a 5-string (its low B), redrawn when the bass changes
      const lines = () => { const st = fb.querySelector('.vf-stave'); return st ? st.querySelectorAll('path').length : 0; };
      out.lines4 = lines();
      app.setInstrument('bass5'); app.setMode('walking'); await sleep(50); // a 5-string opens on its home (Play): back to Walking
      for (let i = 0; i < 100 && lines() === out.lines4; i++) await sleep(20);
      out.lines5 = lines();
      const strings5 = [23, 28, 33, 38, 43], solo5 = app.walkShown.solo;
      out.bad5 = [...fb.querySelectorAll('.vf-tabnote')].filter((g) => {
        const m = /(?:^| )n(\\d+)/.exec(g.getAttribute('class')), f = /\\d+/.exec(g.textContent)?.[0];
        return !m || f === undefined || !strings5.some((o) => o + +f === solo5.note(+m[1]).midi - 12);
      }).length;
      app.setInstrument('bass4'); for (let i = 0; i < 100 && lines() !== out.lines4; i++) await sleep(20);
      out.back4 = lines();
      return out;
    })()`);
    await shot('walktab');
    const back = await evaluate(`(async () => {
      const $ = (id) => document.getElementById(id), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      $('scoreTab').click(); for (let i = 0; i < 100 && !$('fbScore').querySelector('.vf-stavenote'); i++) await sleep(20);
      const out = { staff: $('fbScore').querySelectorAll('.vf-stavenote').length, tab: $('fbScore').querySelectorAll('.vf-tabnote').length };
      window.__driller.app.setInstrument('piano');
      return out;
    })()`);
    check(r.piano && r.shown && r.def === 'false', 'walktab: a Tab switch on the Bass line only, off by default: ' + JSON.stringify(r));
    check(r.notes > 4 && r.staff === 0 && r.pressed === 'true' && r.saved === true && r.chords > 0, 'walktab: Tab draws the line as tab, chords above: ' + JSON.stringify(r));
    check(r.bad === 0, 'walktab: each fret sounds the note written: ' + r.bad + ' wrong');
    check(r.apart, 'walktab: Tab and Vocabulary side by side');
    check(r.lines5 === r.lines4 + 1 && r.back4 === r.lines4 && r.bad5 === 0, 'walktab: a string per line, 4 or 5 by the bass, frets right on the 5-string: ' + JSON.stringify([r.lines4, r.lines5, r.back4, r.bad5]));
    check(back.staff > 4 && back.tab === 0, 'walktab: off again, the staff: ' + JSON.stringify(back));
  });

  await section('fretboard', async () => {
    const r = await evaluate(`(async () => {
      const $ = (id) => document.getElementById(id), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      const app = window.__driller.app;
      const shown = (id) => $(id).offsetParent !== null;
      const lit = () => [...$('fret').querySelectorAll('.sp.sc')].map((d) => ({ s: +d.dataset.s, f: +d.dataset.f, m: +d.dataset.m, t: d.textContent, root: d.classList.contains('root'), ct: d.classList.contains('ct') }));
      const out = {};
      app.setInstrument('bass4'); app.setMode('monitor');
      if (!$('fretPanel').hidden) $('fretMore').click(); // closed, whatever the last section left
      out.closed = $('fretPanel').hidden && getComputedStyle($('fretPanel')).display === 'none';
      out.onTitle = Math.abs($('fretMore').getBoundingClientRect().top - $('instCardName').getBoundingClientRect().top) < 12; // on the card name's row
      $('fretMore').click(); // the settings' popover open, so the checks below can see its rows
      out.opened = !$('fretPanel').hidden && $('fretMore').getAttribute('aria-expanded') === 'true';
      $('fretMore').click(); out.hides = getComputedStyle($('fretPanel')).display === 'none'; // a second click hides it
      $('fretMore').click();
      $('monKeys').querySelector('.mk.on')?.click(); // no key
      app.monitor.setScale('major');
      app.settings.fretShow = 'box'; app.settings.fretBox = -1; app.settings.fretWidth = 5;
      $('fretBar').querySelector('[data-fshow="box"]').click();
      out.nokey = { piano: shown('kbd'), fret: shown('fret'), strings: $('fret').querySelectorAll('.str').length, card: $('instCardName').textContent,
        dots: lit().length, hint: shown('fretNoKey'), pos: shown('fretPos'), rootless: shown('monRootlessRow'), sub: $('monSub').textContent };
      $('monKeys').querySelector('[data-pc="0"]').click(); await sleep(20);
      const box1 = lit();
      out.box1 = { n: box1.length, frets: [Math.min(...box1.map((d) => d.f)), Math.max(...box1.map((d) => d.f))], inC: box1.every((d) => [0, 2, 4, 5, 7, 9, 11].includes(d.m % 12)),
        roots: box1.filter((d) => d.root).map((d) => d.s + ':' + d.f + ':' + d.t), ct: box1.filter((d) => d.ct).map((d) => d.t).sort().join(), name: $('fretPosName').textContent,
        frame: !$('fret').querySelector('.fbox').hidden };
      out.labels = [...$('fretBar').querySelectorAll('.fret-lbl')].filter((l) => l.offsetParent).map((l) => l.textContent).join();
      { const span = () => { const d = lit(); return Math.min(...d.map((x) => x.f)) + '-' + Math.max(...d.map((x) => x.f)); };
        $('fretWider').click(); $('fretWider').click(); $('fretWider').click();
        out.wide = { name: $('fretPosName').textContent, width: $('fretWidthName').textContent, span: span(), stored: app.settings.fretWidth };
        for (let i = 0; i < 12; i++) $('fretWider').click();
        out.widest = { name: $('fretPosName').textContent, width: $('fretWidthName').textContent, off: $('fretWider').disabled };
        for (let i = 0; i < 12; i++) $('fretNarrow').click();
        out.narrowest = { name: $('fretPosName').textContent, width: $('fretWidthName').textContent, off: $('fretNarrow').disabled };
        $('fretWider').click(); }
      $('fretNext').click();
      const box2 = lit();
      out.box2 = { frets: [Math.min(...box2.map((d) => d.f)), Math.max(...box2.map((d) => d.f))], name: $('fretPosName').textContent, stored: app.settings.fretBox };
      $('fretPrev').click(); $('fretPrev').click(); out.down = $('fretPosName').textContent;
      { const seen = []; while (!$('fretPrev').disabled) $('fretPrev').click(); seen.push($('fretPosName').textContent);
        while (!$('fretNext').disabled) { $('fretNext').click(); seen.push($('fretPosName').textContent); }
        out.walk = seen; }
      app.settings.fretBox = 7; $('monKeys').querySelector('[data-pc="7"]').click(); out.keyMove = $('fretPosName').textContent; // G major: the box nearest where the hand was
      $('monKeys').querySelector('[data-pc="0"]').click(); app.settings.fretBox = -1;
      $('fretBar').querySelector('[data-fshow="neck"]').click();
      out.neck = { n: lit().length, pos: shown('fretPos'), wide: shown('fretWide'), frame: $('fret').querySelector('.fbox').hidden, stored: app.settings.fretShow };
      $('fretBar').querySelector('[data-fshow="off"]').click();
      app.noteOn(45, 80, performance.now()); await sleep(20);
      out.off = { n: lit().length, pos: shown('fretPos'), wide: shown('fretWide'), frame: $('fret').querySelector('.fbox').hidden, stored: app.settings.fretShow, played: $('fret').querySelectorAll('.sp.down').length };
      app.noteOff(45); await sleep(500);
      $('fretBar').querySelector('[data-fshow="neck"]').click();
      app.noteOn(40, 80, performance.now()); await sleep(20);
      out.played = { spots: [...$('fret').querySelectorAll('.sp.down')].map((d) => d.dataset.s + ':' + d.dataset.f).join(), sub: $('monChord').textContent };
      { const rings = () => [...$('fret').querySelectorAll('.ring')];
        const g = rings()[0]?.getBoundingClientRect(), neck = $('fret').querySelector('.neck').getBoundingClientRect();
        out.ring = { n: rings().length, toBridge: g ? Math.abs(g.right - neck.right) < 2 && g.width > 20 : false, shape: !!rings()[0]?.querySelector('path')?.getAttribute('d') }; }
      app.noteOff(40);
      { // the E's three spots (in C major, shown): from lit blue back to the scale's cream, through what's between
        const f = () => [...$('fret').querySelectorAll('.sp.fading[data-m="40"]')], bg = (d) => getComputedStyle(d).backgroundColor;
        const n0 = f().length; await sleep(250);
        const mid = f().map(bg);
        await sleep(250);
        out.released = $('fret').querySelectorAll('.sp.down').length;
        await sleep(400);
        const end = [...$('fret').querySelectorAll('.sp[data-m="40"]')].map(bg);
        out.fade = { n0, mid, end, after: f().length }; }
      out.ringGone = $('fret').querySelectorAll('.ring').length;
      app.setInstrument('bass5'); app.setMode('monitor'); $('fretBar').querySelector('[data-fshow="box"]').click(); app.settings.fretBox = -1; $('fretNext').click(); $('fretPrev').click();
      { const d = lit(); out.bass5 = { frets: [Math.min(...d.map((x) => x.f)), Math.max(...d.map((x) => x.f))], low: d.filter((x) => x.s === 0).map((x) => x.f + ':' + x.t).join() }; }
      { // the box at frets 7–11: a low B, only playable at the nut, shows in full; an E lit in the box steps back elsewhere
        const op = (m) => [...$('fret').querySelectorAll('.sp.down[data-m="' + m + '"]')].map((d) => d.dataset.s + ':' + d.dataset.f + '=' + getComputedStyle(d).opacity).join();
        app.noteOn(23, 80, performance.now()); await sleep(20); const low = op(23); app.noteOff(23);
        app.noteOn(40, 80, performance.now()); await sleep(20); const e = op(40); app.noteOff(40);
        await sleep(800);
        out.lowB = { low, e }; }
      { const h = () => Math.round($('monitorPane').getBoundingClientRect().height), top = () => Math.round($('fret').getBoundingClientRect().top);
        const ns = [[], [40], [40, 47], [36, 40, 43, 47], [31, 35, 38, 41, 44, 51], [31, 35, 38, 41, 44, 47, 49, 51, 54, 56]];
        out.heights = ns.map((n) => { n.forEach((m) => app.noteOn(m, 80, performance.now())); const r = h() + '/' + top(); n.forEach((m) => app.noteOff(m)); return r; }); }
      app.setInstrument('guitar6'); app.setMode('monitor'); out.guitar = { strings: $('fret').querySelectorAll('.str').length, card: $('instCardName').textContent, dots: lit().length };
      app.setInstrument('piano'); out.piano = { piano: shown('kbd'), fret: shown('fret'), card: $('instCardName').textContent, rootless: getComputedStyle($('monRootlessRow')).display !== 'none' };
      app.setInstrument('bass4'); // for the screenshot
      out.switched = $('monSub').textContent;
      $('fretBar').querySelector('[data-fshow="box"]').click(); app.settings.fretBox = -1; $('fretNext').click(); $('fretPrev').click();
      return out;
    })()`);
    await shot('fretboard');
    await evaluate(`(() => { const $ = (id) => document.getElementById(id); $('monKeys').querySelector('.mk.on')?.click(); window.__driller.app.setInstrument('piano'); })()`);
    const n = r.nokey;
    check(!n.piano && n.fret && n.strings === 4 && n.card === 'Neck' && n.dots === 0 && n.hint && !n.pos && !n.rootless && n.sub === 'Play a note',
      'fretboard: bass\'s Monitor draws a 4-string neck, no piano, no Rootless, asks for a key: ' + JSON.stringify(n));
    check(r.box1.frets[0] >= 7 && r.box1.frets[1] <= 11 && r.box1.inC && r.box1.roots.join() === '0:8:1,2:10:1' && [...new Set(r.box1.ct.split(','))].join() === '3,5,7' && r.box1.frame && r.box1.n >= 12 && r.box1.name === 'Frets 7–11',
      'fretboard: C major in its first box, within frets 7–11, the tonic filled, 3 5 7 ringed: ' + JSON.stringify(r.box1));
    check(r.box2.frets[0] >= 9 && r.box2.frets[1] <= 13 && r.box2.name === 'Frets 9–13' && r.box2.stored === 9, 'fretboard: › moves the box up the neck: ' + JSON.stringify(r.box2));
    check(r.down === 'Frets 6–10', 'fretboard: ‹ moves it down: ' + r.down);
    check(r.walk.join() === ['0–4', '2–6', '4–8', '6–10', '7–11', '9–13', '11–15', '12–16', '14–18', '16–20'].map((f) => 'Frets ' + f).join() && new Set(r.walk).size === r.walk.length,
      'fretboard: every position of C major, each on its own frets, nut to the top of the neck: ' + r.walk.join(' · '));
    check(r.keyMove === 'Frets 7–11', 'fretboard: a new key keeps the box near where it was: ' + r.keyMove);
    check(r.ring.n === 1 && r.ring.toBridge && r.ring.shape && r.ringGone === 0, 'fretboard: a played note plucks one string, fret to bridge, and it stops when let go: ' + JSON.stringify(r.ring) + ' ' + r.ringGone);
    check(r.labels === 'Scale,Position,Width,Pitch', 'fretboard: the bar\'s controls are titled: ' + r.labels);
    check(r.closed && r.opened && r.hides && r.onTitle, 'fretboard: the settings sit behind the Settings button, closed till it\'s clicked: ' + JSON.stringify([r.closed, r.opened, r.hides, r.onTitle]));
    check(r.wide.name === 'Frets 7–14' && r.wide.width === '8 frets' && r.wide.stored === 8 && r.wide.span === '7-14', 'fretboard: + widens the box from where it starts: ' + JSON.stringify(r.wide));
    check(r.widest.name === 'Frets 7–18' && r.widest.width === '12 frets' && r.widest.off, 'fretboard: up to an octave: ' + JSON.stringify(r.widest));
    check(r.narrowest.name === 'Frets 7–10' && r.narrowest.width === '4 frets' && r.narrowest.off, 'fretboard: down to 4 frets: ' + JSON.stringify(r.narrowest));
    check(r.neck.n > 40 && !r.neck.pos && !r.neck.wide && r.neck.frame && r.neck.stored === 'neck', 'fretboard: Neck shows the scale everywhere: ' + JSON.stringify(r.neck));
    check(r.off.n === 0 && !r.off.pos && !r.off.wide && r.off.frame && r.off.stored === 'off' && r.off.played > 0, 'fretboard: Off shows no scale, still the notes played: ' + JSON.stringify(r.off));
    check(r.fade.n0 === 3 && r.fade.mid.length === 3 && r.fade.mid.every((c, i) => c !== 'rgb(90, 169, 255)' && c !== r.fade.end[i]) && r.fade.after === 0, 'fretboard: a note let go fades out, then is gone: ' + JSON.stringify(r.fade));
    check(r.played.spots === '0:12,1:7,2:2' && r.played.sub === 'E' && r.released === 0, 'fretboard: a note lights every place it\'s played: ' + JSON.stringify(r.played) + ' ' + r.released);
    check(r.switched === 'Play a note', 'fretboard: switching to bass words the Monitor for notes: ' + r.switched);
    check(r.lowB.low === '0:0=1' && r.lowB.e.split(',').filter((x) => x.endsWith('=1')).join() === '2:7=1' && r.lowB.e.split(',').filter((x) => x.endsWith('=0.45')).length === 3,
      'fretboard: a note only playable outside the box shows in full; one lit in the box too steps back elsewhere: ' + JSON.stringify(r.lowB));
    check(r.bass5.frets[0] >= 7 && r.bass5.frets[1] <= 11 && r.bass5.low === '8:5,10:6', 'fretboard: a 5-string finds C major where a 4-string does, the low B under it: ' + JSON.stringify(r.bass5));
    check(new Set(r.heights).size === 1, 'fretboard: the Notes card keeps its height, the neck stays put, whatever is played: ' + r.heights.join(' · '));
    check(r.guitar.strings === 6 && r.guitar.card === 'Guitar' && r.guitar.dots > 0, 'fretboard: guitar has six strings: ' + JSON.stringify(r.guitar));
    check(r.piano.piano && !r.piano.fret && r.piano.card === 'Piano' && r.piano.rootless, 'fretboard: back on piano, the piano: ' + JSON.stringify(r.piano));
  });

  await section('monstaff', async () => {
    const setup = `const $ = (id) => document.getElementById(id), sleep = (ms) => new Promise((r) => setTimeout(r, ms)), app = window.__driller.app;
      const play = (ns) => ns.forEach((m) => app.noteOn(m, 80, performance.now())), lift = (ns) => ns.forEach((m) => app.noteOff(m));
      const key = (v) => { $('monKey').value = v; $('monKey').dispatchEvent(new Event('change')); };
      const until = async (f) => { for (let i = 0; i < 80 && !f(); i++) await sleep(25); };
      const has = (...ms) => ms.every((m) => document.querySelector('#monStaff .vf-stavenote.m' + m));
      const heads = () => document.querySelectorAll('#monStaff .vf-notehead').length, accs = () => document.querySelectorAll('#monStaff .vf-stavenote text').length - heads();`;
    const r = await evaluate(`(async () => { ${setup}
      const out = {};
      $('tabMonitor').click(); app.monitor.setScale('major'); key('-1');
      if (!$('monStaffOn').checked) $('monStaffOn').click(); if (!$('monHold').checked) $('monHold').click(); app.monitor.reset();
      await until(() => document.querySelector('#monStaff svg'));
      out.empty = [!!document.querySelector('#monStaff svg'), heads()].join();
      const h = $('monitorPane').offsetHeight;
      play([48, 58, 64, 68]); await until(() => has(48, 58, 64, 68));
      out.c7 = [has(48, 58), has(64, 68), heads(), accs(), $('monitorPane').offsetHeight === h].join();
      lift([48, 58, 64, 68]); await sleep(200); out.held = [has(48, 58, 64, 68), $('monitorPane').classList.contains('held')].join();
      app.monitor.reset(); key('3'); play([55, 58, 63, 65]); await until(() => has(55, 58, 63, 65)); out.eb = accs(); // all in E♭ major
      lift([55, 58, 63, 65]); play([96, 99]); await until(() => has(96, 99)); out.oct = document.querySelector('#monStaff .ottava')?.textContent;
      lift([96, 99]);
      $('monStaffOn').click(); out.off = $('monStaff').getClientRects().length; $('monStaffOn').click();
      { const c = $('monStaffCard'); c.querySelector('.card-name').click(); await sleep(60); out.fold = [c.offsetHeight <= 30, $('monitorPane').offsetHeight > 60].join(); c.click(); await until(() => document.querySelector('#monStaff svg')); out.fold += ',' + !c.classList.contains('folded'); }
      app.setInstrument('bass4'); out.bass = [$('monStaff').getClientRects().length, $('monStaffRow').getClientRects().length].join(); app.setInstrument('piano');
      $('tabMonitor').click(); app.monitor.reset(); key('-1');
      play([48, 58, 62, 64, 69, 75]); await until(() => has(48, 75)); return out; })()`);
    await shot('monstaff');
    const fits = () => evaluate(`(() => { const p = document.getElementById('monStaffCard').getBoundingClientRect(), c = document.getElementById('monitorPane').getBoundingClientRect(), s = document.getElementById('monStaff').getBoundingClientRect();
      return (innerWidth > 760 ? Math.abs(c.top - p.top) < 1 && Math.abs(c.bottom - p.bottom) < 1 && c.right < p.left : c.bottom < p.top) && document.querySelector('#monStaff svg').getBoundingClientRect().width <= s.width + 1 && s.width > 200 && s.left >= p.left && s.right <= p.right && s.bottom <= p.bottom && document.documentElement.scrollWidth <= innerWidth; })()`);
    const wide = await fits();
    await resize(390, 844); await new Promise((res) => setTimeout(res, 300));
    const phone = await fits();
    await evaluate(`document.getElementById('monStaff').scrollIntoView({ block: 'center' })`);
    await shot('monstaff-phone');
    await resize();
    await evaluate(`[48, 58, 62, 64, 69, 75].forEach((m) => window.__driller.app.noteOff(m)); window.__driller.app.monitor.reset(); document.getElementById('tabLines').click()`);
    check(r.empty === 'true,0' && r.c7 === 'true,true,4,2,true' && r.held === 'true,true', `the Monitor's staff: empty, then the notes held, kept by Hold, the card still: ${JSON.stringify(r)}`);
    check(r.eb === 0 && r.oct === '8va', `the staff's key signature takes the accidentals; high notes under 8va: ${JSON.stringify(r)}`);
    check(r.off === 0 && r.bass === '0,0', `the staff switches off, and is the piano's only: ${JSON.stringify(r)}`);
    check(r.fold === 'true,true,true', `the staff card folds by itself: ${r.fold}`);
    check(wide && phone, `the Staff card beside Chord, the same height, under it on a phone, the staff inside it: ${wide} ${phone}`);
  });
  await section('monitor', async () => {
    const r = await evaluate(`(async () => {
      const $ = (id) => document.getElementById(id), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      const app = window.__driller.app;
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
      out.session = !!window.__driller.session;
      $('monHold').click(); play([60, 64, 67]); lift([60, 64, 67]); out.noHold = view(); $('monHold').click();
      play([45, 57, 61, 64, 67, 71]); await sleep(50); // A13-ish over a low A, left up for the screenshot
      return out;
    })()`);
    await shot('monitor');
    r.back = await evaluate(`(() => {
      const $ = (id) => document.getElementById(id), app = window.__driller.app;
      [45, 57, 61, 64, 67, 71].forEach((m) => app.noteOff(m));
      $('tabLines').click();
      const out = { pane: getComputedStyle($('monitorPane')).display, chart: getComputedStyle($('chart')).display, dots: document.querySelectorAll('#kbd .k.tgt').length };
      $('monKey').value = '-1'; $('monKey').dispatchEvent(new Event('change'));
      return out;
    })()`);
    check(r.shown.pane === 'grid' && r.shown.chart === 'none' && r.shown.start && r.shown.drill === 'none' && r.shown.side === 'block' && r.shown.sel === 'true',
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
    check(r.dots === 52, `monitor: C major's notes dotted on the piano (its 52 white keys, A0–C8): ${r.dots}`);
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
  await section('scalefinder', async () => {
    const r = await evaluate(`(async () => {
      const $ = (id) => document.getElementById(id), app = window.__driller.app, out = {};
      const run = (ns) => ns.forEach((m) => { app.noteOn(m, 80, performance.now()); app.noteOff(m); });
      const name = () => $('sfOut').querySelector('.sf-name')?.textContent;
      const row = (i) => [...($('sfOut').querySelectorAll('.sf-row')[i]?.querySelectorAll('button') ?? [])].map((b) => b.textContent);
      $('tabMonitor').click(); app.monitor.setScale('major'); $('monKey').value = '-1'; $('monKey').dispatchEvent(new Event('change'));
      run([62, 64, 65, 67, 69]); out.off = name() ?? 'none';
      $('sfListen').click(); out.on = $('sfListen').getAttribute('aria-pressed');
      run([60, 62, 63]); out.few = name() ?? 'none';
      run([65, 67]); out.part = [name(), $('sfOut').querySelector('.sf-open')?.textContent, $('sfOut').querySelectorAll('.note-strip .miss').length].join('|');
      $('sfReset').click(); out.reset = name() ?? 'none';
      run([62, 64, 65, 67, 69, 71, 72, 74]); out.dorian = name(); out.modes = row($('sfOut').querySelectorAll('.sf-row').length - 1);
      $('sfOut').querySelector('.sf-name').click();
      out.key = [app.settings.monKey, app.settings.monMode, $('sfOut').querySelector('.sf-name').classList.contains('on'), document.querySelectorAll('#kbd .k.tgt').length > 0, $('csRootNote').textContent].join();
      app.monitor.take.at -= 5000; run([57, 59, 60, 62, 64, 65, 68, 69]); out.next = name(); // after a silence: another scale
      return out; })()`);
    await shot('scalefinder');
    await resize(390, 844); await new Promise((res) => setTimeout(res, 300));
    const phone = await evaluate(`(() => { const c = document.getElementById('sfCard'); c.scrollIntoView({ block: 'center' }); return c.scrollWidth <= c.clientWidth && document.documentElement.scrollWidth <= innerWidth; })()`);
    await shot('scalefinder-phone');
    await resize();
    await evaluate(`(() => { const $ = (id) => document.getElementById(id), app = window.__driller.app; $('sfReset').click(); $('sfListen').click(); app.monitor.setScale('major'); $('monKey').value = '-1'; $('monKey').dispatchEvent(new Event('change')); $('tabLines').click(); })()`);
    check(r.off === 'none' && r.on === 'true' && r.few === 'none' && r.reset === 'none', `Scale Finder: hears only while listening, and waits for four notes: ${JSON.stringify(r)}`);
    check(/^C .*\|To settle it, play A♭ or A, B♭ or B\|2$/.test(r.part), `Scale Finder: unfinished, says which notes would settle it: ${r.part}`);
    check(r.dorian === 'D Dorian' && r.modes.length === 6 && r.modes.includes('C Ionian'), `Scale Finder: D Dorian, and its other modes: ${r.dorian} / ${r.modes}`);
    check(r.key === '2,dorian,true,true,on D, the key' && r.next === 'A Harmonic minor', `Scale Finder: a click shows the scale on the piano; a silence starts another: ${r.key} / ${r.next}`);
    check(phone, 'Scale Finder fits a phone');
  });
  await section('monscale', async () => {
    const r = await evaluate(`(async () => {
      const $ = (id) => document.getElementById(id), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      const app = window.__driller.app;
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
      const $ = (id) => document.getElementById(id), app = window.__driller.app;
      const stored = JSON.parse(localStorage.getItem('driller-settings') || '{}').monMode;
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

  // Chord scales: the Scales switch on any tab, the picker's accidentals, the Monitor's reference, bass fingering on hover
  await section('chordscales', async () => {
    const r = await evaluate(`(async () => {
      const $ = (id) => document.getElementById(id), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      const app = window.__driller.app, S = app.settings, out = {};
      const set = (id, v) => { const el = $(id); el.value = v; el.dispatchEvent(new Event('input')); };
      const labels = () => [...document.querySelectorAll('#chart button.sc')].map((b) => b.textContent);
      // each note under its degree: the two rows' cells centred on each other
      const lined = (box) => {
        const [d, n] = [...box.querySelectorAll('.ms-strip')].map((st) => [...st.querySelectorAll(':scope > i')].map((i) => { const r = i.getBoundingClientRect(); return r.left + r.width / 2; }));
        return !!d && !!n && d.length === n.length && d.every((x, k) => Math.abs(x - n[k]) < 1.5);
      };
      $('tabLines').click(); $('lineTargets').click(); set('preset', '251-long'); set('key', 'C');
      out.lines = { shown: !$('scalesBtn').hidden, labels: labels().join() };
      document.querySelectorAll('#chart button.sc')[1].click();
      const pop = $('scalePick');
      out.pick = { open: !pop.hidden, head: pop.querySelector('h3').textContent, strips: pop.querySelectorAll('.sp-deg .ms-strip').length,
        rows: pop.querySelectorAll('button[data-scale]').length, alt: pop.querySelector('[data-scale=altered] .nt')?.innerHTML ?? '',
        lined: [...pop.querySelectorAll('button[data-scale]')].every(lined) };
      pop.hidden = true;
      $('scalesBtn').click();
      out.off = { labels: labels().length, saved: S.chartScales };
      $('scalesBtn').click();
      $('tabComping').click();
      out.comping = { shown: !$('scalesBtn').hidden, labels: labels().length };
      $('tabMonitor').click();
      out.card = getComputedStyle($('csCard')).display !== 'none';
      // no root picker: the key picked is the chord's root; the qualities a group at a time
      out.noRoots = !$('csRoots') && !!$('csQuals').querySelector('[data-qg]');
      $('monKey').value = '2'; $('monKey').dispatchEvent(new Event('change'));
      // the header: the key and scale, big, in the song's place; a click opens Key Signature
      $('secMonitor').open = false; await sleep(30);
      out.hdrKey = { shown: $('hdrMonKey').offsetParent !== null, song: $('hdrSong').offsetParent === null, tonic: $('hdrMonTonic').textContent, scale: $('hdrMonMode').textContent };
      $('hdrMonKey').click(); out.hdrKey.opens = $('secMonitor').open;
      $('csQuals').querySelector('[data-qg=Minor]').click();
      out.groups = [...$('csQuals').querySelectorAll('[data-qg]')].map((b) => b.textContent).join() + ':' + $('csQuals').querySelectorAll('[data-q]').length;
      $('csQuals').querySelector('[data-q=m7]').click();
      out.history = { clear: $('monClear').closest('.hist-card') !== null, side: !$('secMonitor').contains($('monClear')),
        title: $('secMonitor').querySelector('.sec-name').textContent, fam: document.querySelector('.mon-scale-lbl').textContent, sub: document.querySelector('#monScale .ms-sub')?.textContent };
      const rows = () => [...$('csList').querySelectorAll('.cs-row b')].map((b) => b.textContent);
      out.dm7 = { sym: S.monCsSym, head: $('csList').querySelector('.cs-head b').textContent, rows: rows(), first: $('csList').querySelector('.cs-row.first small')?.textContent,
        strip: [...$('csList').querySelectorAll('.cs-row')[0].querySelectorAll('.ms-strip:not(.cs-notes) i')].map((i) => i.textContent).join(' ') };
      $('csList').querySelectorAll('.cs-row')[2].click(); // D Phrygian: the key's scale
      out.phryg = { key: S.monKey, mode: S.monMode, lit: $('csList').querySelector('.cs-row.on b')?.textContent };
      $('csSym').value = 'G7alt'; $('csSym').dispatchEvent(new Event('change'));
      out.alt = { rows: rows(), notes: [...$('csList').querySelector('.cs-notes').children].map((x) => x.textContent).join(' '), accs: $('csList').querySelectorAll('.cs-notes .acc').length };
      $('csSym').value = 'Hm7'; $('csSym').dispatchEvent(new Event('change'));
      out.bad = { cls: $('csSym').classList.contains('bad'), sym: S.monCsSym };
      app.noteOn(60, 80, performance.now()); app.noteOn(64, 80, performance.now()); app.noteOn(67, 80, performance.now()); app.noteOn(71, 80, performance.now());
      $('csPlayed').click();
      [60, 64, 67, 71].forEach((m) => app.noteOff(m));
      out.played = S.monCsSym;
      $('monKey').value = '-1'; $('monKey').dispatchEvent(new Event('change'));
      // bass: hover a chord on Walking for its scale's fingering
      app.setInstrument('bass4');
      $('tabWalking').click(); set('preset', '251-long'); set('key', 'C');
      const sp = document.querySelectorAll('#chart .chords span')[0];
      sp.scrollIntoView({ block: 'center' });
      const b = sp.getBoundingClientRect();
      sp.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: b.left + 6, clientY: b.top + 4 }));
      await sleep(30);
      const tip = $('chartTip');
      out.bass = { shown: !tip.hidden, svg: !!tip.querySelector('svg.fd'), head: tip.querySelector('.ct-fhead span')?.textContent, cap: tip.querySelector('.ct-fcap')?.textContent,
        root: tip.querySelectorAll('svg.fd .dot.root').length, dots: tip.querySelectorAll('svg.fd .dot').length, labels: labels().length,
        lined: !!tip.querySelector('.ct-fing') && lined(tip.querySelector('.ct-fing')) };
      await sleep(0);
      return out;
    })()`);
    await shot('chordscales-bass');
    await evaluate(`(() => { document.getElementById('chart').dispatchEvent(new PointerEvent('pointerleave')); window.__driller.app.setInstrument('piano'); })()`);
    check(r.lines.shown && r.lines.labels.startsWith('Dorian,Mixolydian,Ionian'), `chordscales: Lines · Targets shows each chord's scale, with the Scales switch: ${JSON.stringify(r.lines)}`);
    check(r.pick.open && /G7 · scale$/.test(r.pick.head) && r.pick.strips === r.pick.rows && r.pick.rows > 3 && /<em>A♭<\/em>/.test(r.pick.alt) && r.pick.lined,
      `chordscales: the picker shows each scale's degree strip and its accidentals: ${JSON.stringify(r.pick)}`);
    check(r.off.labels === 0 && r.off.saved === false, `chordscales: Scales off takes them away: ${JSON.stringify(r.off)}`);
    check(r.comping.shown && r.comping.labels > 0, `chordscales: on Comping too: ${JSON.stringify(r.comping)}`);
    check(r.hdrKey.shown && r.hdrKey.song && r.hdrKey.tonic === 'D' && r.hdrKey.scale.length > 2 && r.hdrKey.opens, `chordscales: the header shows the Monitor's key and scale, a click opens the card: ${JSON.stringify(r.hdrKey)}`);
    check(r.noRoots && r.groups === 'Major,Minor,Dominant:6' && r.history.clear && r.history.side && r.history.title === 'Key Signature' && r.history.fam === 'Scale Family' && r.history.sub === 'Modes',
      `chordscales: no root buttons (the key is the root), qualities by group, Clear in History, the card's names: ${JSON.stringify([r.noRoots, r.groups, r.history])}`);
    check(r.card && r.dm7.sym === 'Dm7' && r.dm7.head === 'Dm7' && r.dm7.rows[0] === 'D Dorian' && r.dm7.rows.includes('D Phrygian') && r.dm7.first === 'first choice' && r.dm7.strip === '1 2 ♭3 4 5 6 ♭7',
      `chordscales: the Monitor's reference lists Dm7's scales, Dorian first: ${JSON.stringify(r.dm7)}`);
    check(r.phryg.key === 2 && r.phryg.mode === 'phrygian' && r.phryg.lit === 'D Phrygian', `chordscales: a row becomes the key's scale: ${JSON.stringify(r.phryg)}`);
    check(r.alt.rows.join() === 'G Altered' && r.alt.notes === 'G A♭ B♭ C♭ D♭ E♭ F' && r.alt.accs === 5, `chordscales: any chord typed, its notes and accidentals: ${JSON.stringify(r.alt)}`);
    check(r.bad.cls && r.bad.sym === 'G7alt', `chordscales: a chord that doesn't read is refused: ${JSON.stringify(r.bad)}`);
    check(r.played === 'Cmaj7', `chordscales: the chord played fills it in: ${r.played}`);
    check(r.bass.shown && r.bass.svg && r.bass.head === 'D Dorian' && /fret 10: frets 9–13/.test(r.bass.cap) && r.bass.root >= 1 && r.bass.dots >= 10 && r.bass.labels > 0 && r.bass.lined,
      `chordscales: on bass, hovering a chord shows its scale fingered from the root: ${JSON.stringify(r.bass)}`);
  });

  // Think: the shape to think of under each chord, its card, on every tab and while playing
  await section('think', async () => {
    const r = await evaluate(`(async () => {
      const $ = (id) => document.getElementById(id), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      const app = window.__driller.app, S = app.settings, out = {};
      const set = (id, v) => { const el = $(id); el.value = v; el.dispatchEvent(new Event('input')); };
      const tags = () => [...document.querySelectorAll('#chart button.think')].map((b) => [...b.children].filter((d) => d.className !== 'th-scale').map((d) => d.textContent).join(' / '));
      const pop = $('scalePick');
      out.before = { tags: tags().length, shown: !$('thinkBtn').hidden };
      $('thinkBtn').click();
      out.on = { tags: tags().slice(0, 3).join(), saved: S.chartThink };
      out.far = [...document.querySelectorAll('#chart .th-scale')].slice(0, 3).map((e) => e.textContent).join();
      $('scalesBtn').click(); out.alone = tags().slice(0, 3).join(); $('scalesBtn').click();
      document.querySelectorAll('#chart button.think')[1].click();
      out.card = { open: !pop.hidden, heads: [...pop.querySelectorAll('h4')].map((h) => h.textContent).join(), kbd: pop.querySelectorAll('svg .on').length,
        moves: pop.querySelectorAll('.th-moves span').length, over: pop.scrollWidth - pop.clientWidth, session: !!window.__driller.session };
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      out.closed = pop.hidden;
      out.tabs = ['tabPlay', 'tabComping', 'tabTogether'].map((t) => { $(t).click(); return tags().length; });
      $('tabMonitor').click(); out.monitor = $('thinkBtn').hidden;
      $('tabPlay').click(); $('startBtn').click(); await sleep(200);
      document.querySelector('#chart button.think').click();
      out.playing = { open: !pop.hidden, still: !!window.__driller.session };
      app.stop(false);
      pop.hidden = true;
      $('tabComping').click(); set('preset', '251-minor'); if (!document.querySelector('#chart button.think')) set('preset', '251-long');
      out.minorV = [...document.querySelectorAll('#chart button.think')[1].children].filter((d) => d.className !== 'th-scale').map((d) => d.textContent).join(' / ');
      document.querySelectorAll('#chart button.think')[1].click();
      out.minorBand = [...document.querySelectorAll('#chart .keyrun .kr-name')].map((e) => e.textContent).join();
      out.minorFirst = pop.querySelector('.th-cells b')?.textContent;
      await sleep(50);
      return out;
    })()`);
    await shot('think');
    // the bracket over chords sharing a scale, and the dial
    const dial = await evaluate(`(() => {
      const $ = (id) => document.getElementById(id), out = {};
      const tags = () => [...document.querySelectorAll('#chart .keyrun .kr-name')].map((e) => e.textContent).join(); // the scales the bands name
      const turn = (v) => { $('thinkDial').value = v; $('thinkDial').dispatchEvent(new Event('change')); };
      $('scalePick').hidden = true;
      const el = $('preset'); el.value = '251-long'; el.dispatchEvent(new Event('input'));
      const on = [...document.querySelectorAll('#chart .keyrun i.on')];
      out.run = { n: on.length, label: [...document.querySelectorAll('#chart .keyrun b span')].filter((e) => e.offsetTop < 5).map((e) => e.textContent).join(' | '), first: on[0]?.classList.contains('first'), last: on.at(-1)?.classList.contains('last'),
        joined: on.every((c, i) => !i || Math.abs(c.getBoundingClientRect().left - on[i - 1].getBoundingClientRect().right) < 3),
        level: new Set([...document.querySelectorAll('#chart .chords')].map((c) => Math.round(c.getBoundingClientRect().top))).size };
      out.shown = !$('thinkDial').hidden; out.opts = [...$('thinkDial').options].map((o) => o.textContent).join();
      const modes = () => [...document.querySelectorAll('#chart button.sc')].map((b) => b.textContent).join(), before = modes();
      turn('dark'); out.dark = tags(); out.modes = [before, modes()].join(' > ');
      // its picker: the dial's scale first and marked, the chart's own picked over it stays, the dial's again gives the chord back
      const mode = () => [...document.querySelectorAll('#chart button.sc')][2], open = () => { mode().click(); return [...$('scalePick').querySelectorAll('button[data-scale]')]; };
      const rows = open();
      out.pick = { first: rows[0].querySelector('.nm').textContent, on: rows.map((b) => b.className === 'on'), mine: rows.find((b) => b.dataset.scale === 'ionian')?.querySelector('small')?.textContent };
      rows.find((b) => b.dataset.scale === 'ionian').click(); out.pick.ionian = [mode().textContent, mode().classList.contains('own')];
      out.pick.think = tags();
      open()[0].click(); out.pick.back = [mode().textContent, mode().classList.contains('own')];
      turn('colour'); out.colour = tags(); out.saved = window.__driller.app.settings.thinkDial;
      return out;
    })()`);
    await shot('think-dial');
    await evaluate(`(() => { const d = document.getElementById('thinkDial'); d.value = 'mine'; d.dispatchEvent(new Event('change')); })()`);
    await shot('think-run');
    check(dial.run.n >= 2 && dial.run.label === 'C major' && dial.run.first && dial.run.last && dial.run.joined && dial.run.level === 1, `think: ii-V-I under one band naming C major and its notes, joined across the bars: ${JSON.stringify(dial.run)}`);
    check(dial.shown && dial.opts === 'Inside,Colourful,Dark,Darkest' && dial.dark.includes('A♭ mel. min') && dial.colour.includes('D mel. min') && dial.modes.startsWith('Dorian,Mixolydian,Ionian') && dial.modes.includes('> Dorian,Altered,Lydian ♯5') && dial.saved === 'colour', `think: the dial changes Think's scales, and the mode names agree: ${JSON.stringify(dial)}`);
    check(dial.pick.first === 'C Lydian augmented suggested, Dark' && dial.pick.on[0] && dial.pick.on.filter(Boolean).length === 1 && dial.pick.mine === 'Inside' && dial.pick.ionian.join() === 'Ionian,true' && dial.pick.think.includes('C major') && dial.pick.back.join() === 'Lydian ♯5,false', `think: the mode picker follows the dial: ${JSON.stringify(dial.pick)}`);
    // ways into the next chord: seen on the keys, heard over the two chords
    const ways = await evaluate(`(async () => {
      const $ = (id) => document.getElementById(id), pop = $('scalePick'), app = window.__driller.app, heard = [], out = {};
      const play = app.playNotes; app.playNotes = (n) => { heard.push(n); };
      document.querySelectorAll('#chart button.think')[1].click();
      const bs = [...pop.querySelectorAll('button[data-way]')];
      out.list = bs.map((b) => b.querySelector('span').textContent).join(' | ');
      const k0 = pop.querySelector('.th-way-kbd').innerHTML;
      bs[2].click();
      out.shown = bs[2].getAttribute('aria-pressed') === 'true' && pop.querySelector('.th-way-kbd').innerHTML !== k0;
      await new Promise((r) => setTimeout(r, 1700));
      out.n = heard.length; out.last = heard.at(-1)?.at(-1); out.open = !pop.hidden;
      heard.length = 0; bs[0].click(); document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      await new Promise((r) => setTimeout(r, 700)); out.stopped = heard.length;
      app.playNotes = play;
      document.querySelectorAll('#chart button.think')[1].click();
      out.fits = pop.scrollWidth <= pop.clientWidth && pop.scrollHeight <= pop.clientHeight;
      return out;
    })()`);
    await shot('think-ways');
    check(ways.list === '▶ F D♯ E | ▶ D D♯ E | ▶ F♯ F D♯ E' && ways.shown && ways.n === 5 && ways.last === 64 && ways.open && ways.stopped <= 1 && ways.fits, `think: ways into Cmaj7 land on E, heard and shown: ${JSON.stringify(ways)}`);
    // a written #11: a second triad that holds it
    const s11 = await evaluate(`(() => {
      const $ = (id) => document.getElementById(id), set = (id, v) => { const el = $(id); el.value = v; el.dispatchEvent(new Event('input')); };
      set('preset', 'custom'); set('chartText', '| Gbmaj7#11 | C7#11 | Am7b5 | Gm7 |');
      const b = document.querySelector('#chart button.think'); b.click();
      return { half: [...document.querySelectorAll('#chart button.think')[2].children].filter((d) => d.className !== 'th-scale').map((d) => d.textContent).join(' / '), tag: [...b.children].filter((d) => d.className !== 'th-scale').map((d) => d.textContent).join(' / '), kbds: $('scalePick').querySelectorAll('svg').length, star: $('scalePick').querySelector('.star')?.textContent, key: [...$('scalePick').querySelectorAll('.th-key span')].map((x) => x.textContent).join(' / '), colour: $('scalePick').querySelectorAll('h4')[1].textContent, over: $('scalePick').scrollWidth - $('scalePick').clientWidth, cut: $('scalePick').scrollHeight - $('scalePick').clientHeight };
    })()`);
    await shot('think-s11');
    check(s11.tag === 'B♭m triad from 3 / + C the ♯11, in A♭ triad' && s11.kbds === 3 && s11.star === 'C♯11' && s11.colour === 'A♭ major triad' && s11.key === 'B♭m: aim for (3 5 7) / A♭: for colour (9 ♯11 13)' && s11.over <= 0 && s11.cut <= 0, `think: Gbmaj7#11 adds C, the ♯11, in the A♭ triad: ${JSON.stringify(s11)}`);
    // an altered chord's card: both shapes, the second for colour
    const alt = await evaluate(`(() => {
      const $ = (id) => document.getElementById(id), set = (id, v) => { const el = $(id); el.value = v; el.dispatchEvent(new Event('input')); };
      set('chartText', '| F7#9b13 | Bbm7 |');
      document.querySelector('#chart button.think').click();
      const p = $('scalePick');
      return { heads: [...p.querySelectorAll('h5')].map((h) => h.textContent).slice(0, 2).join(), tri: [...p.querySelectorAll('h4')].map((h) => h.textContent).slice(0, 2).join(), star: p.querySelectorAll('.star').length, over: p.scrollWidth - p.clientWidth, cut: p.scrollHeight - p.clientHeight };
    })()`);
    await shot('think-alt');
    await evaluate(`(() => { document.getElementById('scalePick').hidden = true; const el = document.getElementById('chartText'); el.value = '| Gbmaj7#11 | C7#11 | Am7b5 | Gm7 |'; el.dispatchEvent(new Event('input')); })()`);
    check(alt.heads === 'Aim for, in your lines,Or, for colour' && alt.tri === 'E♭ half-diminished,D♭ major triad' && alt.star === 0 && alt.over <= 0 && alt.cut <= 0, `think: F7♯9♭13 has E♭ half-diminished for lines, D♭ major for colour: ${JSON.stringify(alt)}`);
    check(r.far === '2nd ↓,4th ↑,root', `think: each tag says how far its scale's root is, the shorter way: ${r.far}`);
    check(r.minorV === 'Fm7♭5 from ♭7 / E♭ triad from ♭13, for colour (♯9 ♭13)' && r.minorBand.includes('A♭ mel. min') && r.minorFirst === 'F', `think: G7♭9 is Fm7♭5, in A♭ melodic minor: ${r.minorV} ${r.minorBand}`);
    check(s11.half === 'Cm triad from ♭3', `think: Am7♭5 says its triad, and no note to start on: ${s11.half}`);
    await evaluate(`document.querySelectorAll('#chart button.think')[2].click()`);
    await shot('think-half');
    // Written in: the song's key decides a VI chord's scale where no cadence is near (Cm7 in E♭, not C Dorian's B♭), a G7 round the repeat or not
    const inKey = await evaluate(`(() => {
      const $ = (id) => document.getElementById(id), S = window.__driller.app.settings, was = [S.preset, S.customChart, S.customKey, S.customPlay];
      const set = (id, v) => { const el = $(id); el.value = v; el.dispatchEvent(new Event('input')); };
      const cm = () => document.querySelector('#chart button.think').textContent + ' ' + (document.querySelector('#chart .keyrun')?.textContent ?? '') + ' ' + document.querySelector('#chart button.sc')?.textContent;
      Object.assign(S, { customChart: '|: Cm7 | Fm7/C | Fm7 | Gm7 | Abmaj7 | Bb7 | Ebmaj7 | G7alt :|', customKey: 'Cm', customPlay: 'default' }); set('preset', 'custom');
      const out = { cm: cm() }; set('writtenKey', 'Eb'); out.eb = cm(); out.tags = [...document.querySelectorAll('#chart button.think')].slice(0, 4).map((b) => b.textContent);
      [, S.customChart, S.customKey, S.customPlay] = was; set('preset', was[0]);
      return out;
    })()`);
    check(inKey.cm.includes('B♭ major') && !inKey.eb.includes('B♭ major') && inKey.eb.includes('E♭ major') && inKey.eb.includes('Aeolian'), `think: the song's key names a VI chord's scale: ${JSON.stringify(inKey)}`);
    // what a click does shows before it: ▶ and the dashed box over the chord, neither over Think's tag, which lights instead
    await evaluate(`document.getElementById('scalePick').hidden = true`);
    const over = async (sel) => {
      const at = await evaluate(`(() => { const r = document.querySelector('${sel}').getBoundingClientRect(); return { x: r.left + 14, y: r.top + 9 }; })()`);
      await hover(at.x, at.y); await sleep(250);
      return evaluate(`(() => {
        const vis = (e) => !!e && getComputedStyle(e).visibility === 'visible', sp = document.querySelector('#chart .chords span.hover'), th = document.querySelector('#chart button.think');
        return { play: vis(document.querySelector('#chart .play-cue')), box: !!sp && getComputedStyle(sp).outlineColor !== 'rgba(0, 0, 0, 0)', tag: getComputedStyle(th).boxShadow !== 'none' };
      })()`);
    };
    const cues = { chord: await over('#chart .chords span[data-beat]') };
    await shot('think-cue-chord');
    cues.think = await over('#chart button.think');
    await shot('think-cue-tag');
    await hover(2, 2);
    check(cues.chord.play && cues.chord.box && !cues.chord.tag && !cues.think.play && !cues.think.box && cues.think.tag, `think: the chord says play, its tag says card: ${JSON.stringify(cues)}`);
    await evaluate(`document.querySelectorAll('#chart button.think')[2].click()`);
    // the reading list, folded at the card's foot: opens in place, the card still on screen, links in a tab of their own
    const reading = `(async () => {
      const pop = document.getElementById('scalePick'), d = pop.querySelector('.th-read'), folded = !d.open;
      d.querySelector('summary').click(); await new Promise((r) => setTimeout(r, 200));
      const r = pop.getBoundingClientRect(), links = [...d.querySelectorAll('a')]; const li = d.querySelector('li').getBoundingClientRect();
      return { folded, open: d.open && !pop.hidden, seen: li.top >= r.top && li.bottom <= r.bottom, on: r.top >= 0 && r.bottom <= innerHeight && r.right <= innerWidth, over: pop.scrollWidth - pop.clientWidth, items: d.querySelectorAll('li').length, links: links.length, safe: links.every((a) => a.href.startsWith('https://') && a.target === '_blank' && a.rel === 'noopener') };
    })()`;
    const read = await evaluate(reading), readOk = (x) => x.folded && x.open && x.seen && x.on && x.over <= 0 && x.items === 6 && x.links === 5 && x.safe;
    await shot('think-reading');
    check(readOk(read), `think: related reading opens in the card: ${JSON.stringify(read)}`);
    check(r.before.tags === 0 && r.before.shown, `think: off until asked for: ${JSON.stringify(r.before)}`);
    check(r.on.tags === 'F triad from ♭3,B° triad from 3,Em triad from 3' && r.on.saved && r.alone === r.on.tags, `think: ii-V-I in C: under the bracket each says its shape, with Modes or without: ${JSON.stringify([r.on, r.alone])}`);
    check(r.card.open && r.card.heads === 'B diminished triad,C major,Land on E' && r.card.kbd === 6 && r.card.moves === 3 && r.card.over <= 0 && !r.card.session, `think: G7's card: ${JSON.stringify(r.card)}`);
    check(r.closed && r.monitor && r.tabs.every((n) => n > 0), `think: Escape closes it, every tab but the Monitor: ${JSON.stringify([r.closed, r.monitor, r.tabs])}`);
    check(r.playing.open && r.playing.still, `think: a card opens while the band plays, without stopping it: ${JSON.stringify(r.playing)}`);
    // Darkest: a minor chord going up a 4th turns altered, on the chart and in the band; as written again on Runs, and off it
    const darkest = await evaluate(`(async () => {
      const $ = (id) => document.getElementById(id), D = window.__driller, S = D.app.settings, was = [S.preset, S.customChart, S.customKey, S.customPlay], out = {};
      const set = (id, v) => { const el = $(id); el.value = v; el.dispatchEvent(new Event('input')); };
      const dial = (v) => { $('thinkDial').value = v; $('thinkDial').dispatchEvent(new Event('change')); };
      const syms = () => D.app.chart.segments.map((s) => s.sym).join(' ');
      Object.assign(S, { customChart: '| Fm7 | Gm7 | Cm7 | F7 |', customKey: 'Eb', customPlay: 'default' }); set('preset', 'custom'); $('tabPlay').click();
      dial('darkest'); out.play = syms(); out.tag = document.querySelector('#chart .split-tag.dark')?.textContent; out.teal = !!document.querySelector('#chart span.dark');
      out.think = [...document.querySelectorAll('#chart .keyrun .kr-name')].map((e) => e.textContent).join();
      $('startBtn').click(); await new Promise((r) => setTimeout(r, 200)); out.band = D.session?.cfg.chart.segments[1].sym;
      D.app.stop(false); dial('colour'); $('startBtn').click(); await new Promise((r) => setTimeout(r, 200)); // the band's piano takes the dial as it goes
      const piano = () => D.session?.cfg.bandChord(D.session.cfg.chart.segments[3]).sym;
      out.piano = [piano()]; dial('dark'); out.piano.push(piano()); dial('mine'); out.piano.push(piano()); out.playing = !!D.session; D.app.stop(false); dial('darkest'); $('startBtn').click(); await new Promise((r) => setTimeout(r, 200));
      dial('dark'); out.stopped = !D.session; out.dark = syms(); dial('darkest');
      D.app.setLoop([1, 2]); out.loop = syms(); out.loopThink = [...document.querySelectorAll('#chart .keyrun .kr-name')].map((e) => e.textContent).join(); D.app.setLoop(null);
      $('tabLines').click(); $('lineRuns').click(); out.runs = syms(); $('lineTargets').click(); out.targets = syms();
      $('thinkBtn').click(); out.off = syms(); $('thinkBtn').click(); out.on = syms();
      return Object.assign(out, { was });
    })()`);
    await shot('think-darkest');
    await evaluate(`((was) => { const $ = (id) => document.getElementById(id), S = window.__driller.app.settings; $('thinkDial').value = 'mine'; $('thinkDial').dispatchEvent(new Event('change')); $('tabComping').click();
      [, S.customChart, S.customKey, S.customPlay] = was; $('preset').value = was[0]; $('preset').dispatchEvent(new Event('input')); })(${JSON.stringify(darkest.was)})`);
    const swapped = 'Fm7 G7alt Cm7 F7', plain = 'Fm7 Gm7 Cm7 F7';
    check(darkest.play === swapped && darkest.tag === 'm→alt' && darkest.teal && darkest.think.includes('A♭ mel. min') && darkest.band === 'G7alt' && darkest.piano[0] !== 'F7' && darkest.piano[1] === 'F7alt' && darkest.piano[2] === 'F7' && darkest.playing && darkest.stopped && darkest.dark === plain
      && darkest.loop === 'G7alt Cm7' && darkest.loopThink.includes('A♭ mel. min') && darkest.runs === plain && darkest.targets === swapped && darkest.off === plain && darkest.on === swapped, `think: Darkest turns Gm7 into G7alt, the band too: ${JSON.stringify(darkest)}`);
    // an ending's number and the bracket over its bar keep clear of each other, a bracket starting there or running on
    const endings = `(() => {
      const $ = (id) => document.getElementById(id), S = window.__driller.app.settings, was = [S.preset, S.customChart, S.customKey, S.customPlay];
      const set = (v) => { $('preset').value = v; $('preset').dispatchEvent(new Event('input')); };
      Object.assign(S, { customChart: '|: Fm7 | Gm7 | Dbmaj7 |[1 Cm7 | F7 :|[2 Cm7 | F7 | Bbmaj7 |', customKey: 'Eb', customPlay: 'default' }); set('custom');
      const gaps = [...document.querySelectorAll('#chart .bar.ending-first')].map((b) => {
        const on = b.querySelector('.keyrun i.on'), n = b.querySelector('.ending-label').getBoundingClientRect();
        return on && Math.round((on.getBoundingClientRect().left - n.right) * 10) / 10;
      });
      const x = document.querySelector('#chart .rep-times'), run = [...x.closest('.bar').querySelectorAll('.keyrun i.on')].at(-1);
      gaps.push(run && Math.round((x.getBoundingClientRect().left - run.getBoundingClientRect().right) * 10) / 10); // and the repeat's count
      window.__endingsWas = was; return gaps;
    })()`, endingsBack = `(() => { const $ = (id) => document.getElementById(id), S = window.__driller.app.settings, was = window.__endingsWas;
      [, S.customChart, S.customKey, S.customPlay] = was; $('preset').value = was[0]; $('preset').dispatchEvent(new Event('input')); })()`;
    const clear = (g) => g.length === 3 && g.every((x) => x !== null && x >= 0);
    const gaps = await evaluate(endings);
    await shot('think-endings');
    await evaluate(endingsBack);
    check(clear(gaps), `think: the bracket keeps clear of an ending's number and a repeat's count: ${JSON.stringify(gaps)}`);
    // every stretch has its band: one chord held, two scales in a bar, a scale with no parent
    const every = `(() => {
      const $ = (id) => document.getElementById(id), S = window.__driller.app.settings; window.__endingsWas = [S.preset, S.customChart, S.customKey, S.customPlay];
      Object.assign(S, { customChart: '| Dm7 | % | Ebm7 | Abm7 Db7 | Gm7 Gb7#11 | Fmaj7 Bbm7 | Bdim7 | N.C. |', customKey: 'C', customPlay: 'default' }); $('preset').value = 'custom'; $('preset').dispatchEvent(new Event('input'));
      const at = [...document.querySelectorAll('#chart .keyrun b')], boxes = at.map((e) => e.getBoundingClientRect());
      return { bands: at.map((e) => e.children[0].textContent), notes: at[0].parentElement.dataset.tipBody.replace(/ +/g, ' '), cut: at.filter((e) => [...e.children].filter((c) => c.offsetTop < 8).some((c) => c.scrollWidth > c.clientWidth + 1 || c.offsetLeft + c.offsetWidth > e.clientWidth + 1 ) || e.closest('.keyrun').offsetHeight > 21).map((e) => e.textContent),
        clear: boxes.every((x, i) => boxes.every((y, j) => j <= i || Math.abs(x.top - y.top) > 5 || x.right <= y.left)) };
    })()`;
    const all = await evaluate(every);
    await shot('think-every');
    const bandAt = await evaluate(`(() => { const r = document.querySelector('#chart .keyrun i.on').getBoundingClientRect(); return { x: r.left + 30, y: r.top + 9 }; })()`);
    await hover(bandAt.x, bandAt.y); await sleep(150);
    const bandTip = await evaluate(`(() => { const t = document.querySelector('.tip'), i = document.querySelector('#chart .keyrun i.on'), out = { seen: !t.hidden && t.textContent, cue: !!document.querySelector('#chart .play-cue') };
      const ev = (type, o) => i.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerType: 'touch', pointerId: 7, ...o }));
      document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); out.gone = t.hidden;
      ev('pointerover'); ev('pointerdown'); ev('pointerup'); ev('pointerout'); i.click(); out.held = !t.hidden; out.started = !!window.__driller.session;
      document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); out.away = t.hidden; return out; })()`);
    check(bandTip.seen === 'C majorC  D  E  F  G  A  B' && !bandTip.cue && bandTip.gone && bandTip.held && !bandTip.started && bandTip.away, `think: a band's notes show on hover or a press, which starts nothing: ${JSON.stringify(bandTip)}`);
    check(!all.cut.length, `think: no band's words are cut off: ${all.cut.join()}`);
    await evaluate(endingsBack);
    // Darkest: a half-diminished chord on Super Locrian, voiced without its 11
    const half = await evaluate(`(() => {
      const $ = (id) => document.getElementById(id), S = window.__driller.app.settings, D = window.__driller; window.__endingsWas = [S.preset, S.customChart, S.customKey, S.customPlay]; window.__exWas = $('exercise').value;
      const dial = (v) => { $('thinkDial').value = v; $('thinkDial').dispatchEvent(new Event('change')); };
      $('exercise').value = 'lh-rootless-4'; $('exercise').dispatchEvent(new Event('input'));
      Object.assign(S, { customChart: '| Bm7b5 | E7 | Am7 | % |', customKey: 'Am', customPlay: 'default' }); $('preset').value = 'custom'; $('preset').dispatchEvent(new Event('input'));
      const at = () => [document.querySelector('#chart button.sc').textContent, document.querySelector('#chart .kr-name').textContent, D.app.chart.segments[0].sym, D.app.shapeCache.voicings[0].some((m) => m % 12 === 4)].join();
      const out = {}; dial('dark'); out.dark = at(); dial('darkest'); out.darkest = at();
      document.querySelector('#chart button.think').click(); return out;
    })()`);
    await shot('think-superlocrian');
    await evaluate(`(() => { const $ = (id) => document.getElementById(id); $('scalePick').hidden = true; $('thinkDial').value = 'mine'; $('thinkDial').dispatchEvent(new Event('change')); $('exercise').value = window.__exWas; $('exercise').dispatchEvent(new Event('input')); })()`);
    await evaluate(endingsBack);
    check(half.dark === 'Locrian ♮2,D mel. min,Bm7b5,true' && half.darkest === 'Super Locrian,C mel. min,Bm7b5(no11),false', `think: Darkest plays Super Locrian on a half-diminished chord, no 11 in its voicing: ${JSON.stringify(half)}`);
    check(all.bands[0] === 'C major' && all.bands[1] === 'D♭ major' && all.bands[2] === 'G♭ major' && all.bands.length >= 7 && all.notes === 'C D E F G A B' && all.clear, `think: every stretch has its scale's band, one chord or many: ${JSON.stringify(all)}`);
    // Inside gives a plain V into a minor chord its harmonic minor; a run over it is still the chart's own scale, as it's graded
    const plainV = await evaluate(`(() => {
      const $ = (id) => document.getElementById(id), set = (id, v) => { const el = $(id); el.value = v; el.dispatchEvent(new Event('input')); }, out = {};
      const was = [$('preset').value, $('chartText').value];
      const tag = () => [...document.querySelectorAll('#chart button.think')[1].children].filter((d) => d.className !== 'th-scale').map((d) => d.textContent).join(' / ') + ' | ' + [...document.querySelectorAll('#chart .keyrun .kr-name')].map((e) => e.textContent).join() + ' | ' + document.querySelectorAll('#chart button.sc')[1].textContent;
      set('preset', 'custom'); set('chartText', '| Dm7b5 | G7 | Cm7 |');
      out.inside = tag();
      document.querySelectorAll('#chart button.sc')[1].click();
      out.pick = [...$('scalePick').querySelectorAll('button[data-scale]')].filter((b) => b.querySelector('.nm small')).map((b) => b.dataset.scale + ' ' + b.querySelector('.nm small').textContent).join();
      $('scalePick').hidden = true;
      $('tabLines').click(); $('lineRuns').click(); out.run = tag(); $('lineTargets').click(); $('tabComping').click();
      set('chartText', was[1]); set('preset', was[0]);
      return out;
    })()`);
    const windows = await evaluate(`(() => {
      const $ = (id) => document.getElementById(id), set = (id, v) => { const el = $(id); el.value = v; el.dispatchEvent(new Event('input')); };
      const was = [$('preset').value, $('chartText').value];
      set('preset', 'custom'); set('chartText', '| Bm7 | C#m7b5 | F#7 | Bm7 | Emaj7 | D#m7 | C#m7 | C7#11 |');
      const out = [...document.querySelectorAll('#chart button.sc')].slice(4).map((b) => b.textContent).join() + ' / ' + [...document.querySelectorAll('#chart .keyrun')].at(-1)?.textContent;
      set('chartText', was[1]); set('preset', was[0]);
      return out;
    })()`);
    check(windows.startsWith('Lydian,Phrygian,Dorian,Lydian ♭7 / '), `think: IV iii ii of B major before a Bm: ${windows}`);
    check(/^A♭°7 from ♭9 \| .*C harm\. min.* \| Phryg\. dom\.$/.test(plainV.inside) && plainV.pick === 'phrygian-dom suggested, Inside' && plainV.run.startsWith('Fm7♭5 from ♭7 | ') && plainV.run.includes('A♭ mel. min') && plainV.run.endsWith('Altered'), `think: Inside: G7 into Cm7 is C harmonic minor: ${JSON.stringify(plainV)}`);
    // two dominants a half step apart, there and back: one blues scale over both, on the tags and the card; not on Runs, nor Dark
    const vamp = `(() => {
      const $ = (id) => document.getElementById(id), S = window.__driller.app.settings, pop = $('scalePick'), out = {}; window.__endingsWas = [S.preset, S.customChart, S.customKey, S.customPlay];
      const dial = (v) => { $('thinkDial').value = v; $('thinkDial').dispatchEvent(new Event('change')); }, tags = () => [...document.querySelectorAll('#chart .th-blues')].map((e) => e.textContent).join();
      Object.assign(S, { customChart: '| Ab7 | A7 | Ab7 | A7 | Emaj7 | % | C#m7 | % |', customKey: 'B', customPlay: 'default' }); $('preset').value = 'custom'; $('preset').dispatchEvent(new Event('input'));
      { const now = $('chartText').value, set = (id, v) => { $(id).value = v; $(id).dispatchEvent(new Event('input')); }; dial('dark'); set('chartText', '| Bbm7 Eb7 | Bbm7 Eb7 | Bbmaj7 |'); out.vamp = [...document.querySelectorAll('#chart .keyrun .kr-name')][0].textContent + ' ' + document.querySelectorAll('#chart .keyrun i.first').length; dial('mine'); set('chartText', now); }
      { const now = $('chartText').value, set = (v) => { $('chartText').value = v; $('chartText').dispatchEvent(new Event('input')); }; set('| B7 | E7 | B7 | B7 |'); out.i4 = tags(); set(now); }
      { const now = $('preset').value, set = (id, v) => { $(id).value = v; $(id).dispatchEvent(new Event('input')); }; set('preset', 'blues'); const k = $('key').value; set('key', 'all'); out.keys = new Set(tags().split(',')).size; set('key', k); set('preset', now); }
      out.tags = tags(); dial('dark'); out.dark = tags(); dial('mine');
      $('tabLines').click(); $('lineRuns').click(); out.runs = tags(); $('lineTargets').click(); $('tabComping').click();
      document.querySelectorAll('#chart button.think')[1].click();
      out.card = pop.querySelector('.th-one')?.textContent; out.tense = pop.querySelectorAll('.th-one .th-cells .tense').length; out.over = pop.scrollWidth - pop.clientWidth;
      return out;
    })()`;
    const blues = await evaluate(vamp);
    await shot('think-blues');
    await evaluate(`document.getElementById('scalePick').hidden = true`);
    await evaluate(endingsBack);
    check(blues.i4 === Array(4).fill('or B blues').join() && blues.keys === 12, `think: a blues's I7 and IV7, one blues scale, in every key: ${blues.i4} ${blues.keys}`);
    check(blues.vamp === 'B♭ mel. min 2', `think: Dark keeps a ii-V vamp on one scale: ${blues.vamp}`);
    check(blues.tags === Array(4).fill('or A♭ blues').join() && !blues.dark && !blues.runs && blues.card?.includes('end on C♯, the 3rd of A7') && blues.tense === 2 && blues.over <= 0, `think: A♭7 and A7 there and back, one blues scale over both: ${JSON.stringify(blues)}`);
    // what the dial's settings mean: the i beside it opens a card, the setting in use lit, and closes it again
    const dialInfo = `(async () => {
      const $ = (id) => document.getElementById(id), pop = $('scalePick'), b = $('dialInfo'), out = {};
      const click = () => { b.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); b.click(); };
      pop.hidden = true; $('thinkDial').value = 'colour'; $('thinkDial').dispatchEvent(new Event('change')); click();
      const r = pop.getBoundingClientRect();
      Object.assign(out, { open: !pop.hidden, on: [...pop.querySelectorAll('.on')].map((x) => x.querySelector('dt')?.textContent ?? '').filter(Boolean).join(), lit: pop.querySelectorAll('td.on').length, cells: pop.querySelectorAll('td').length,
        g7: [...pop.querySelectorAll('tbody tr')].find((x) => x.textContent.startsWith('G7'))?.querySelector('td.on b').textContent, over: pop.scrollWidth - pop.clientWidth, fits: r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight });
      return out;
    })()`, dialOk = (x) => x.open && x.on === 'Colourful' && x.lit === 7 && x.cells === 28 && x.g7 === 'D mel. min' && x.over <= 0 && x.fits;
    const dialShut = `(() => { const b = document.getElementById('dialInfo'); b.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); b.click(); const d = document.getElementById('thinkDial'); d.value = 'mine'; const shut = document.getElementById('scalePick').hidden; d.dispatchEvent(new Event('change')); return shut; })()`;
    const info = await evaluate(dialInfo);
    await shot('think-dial-info');
    const shut = await evaluate(dialShut);
    check(dialOk(info) && shut, `think: the dial explains its settings: ${JSON.stringify({ info, shut })}`);
    await resize(390, 844);
    await evaluate(`(() => { document.getElementById('scalePick').hidden = true; document.getElementById('chart').scrollIntoView(); })()`);
    await sleep(200);
    const infoPhone = await evaluate(dialInfo);
    await shot('think-dial-info-phone');
    await evaluate(dialShut);
    check(dialOk(infoPhone), `think: and on a phone: ${JSON.stringify(infoPhone)}`);
    const allPhone = await evaluate(every);
    await shot('think-every-phone');
    await evaluate(endingsBack);
    check(!allPhone.cut.length, `think: nor cut off on a phone: ${allPhone.cut.join()}`);
    check(allPhone.clear, `think: the bands' names keep apart on a phone: ${JSON.stringify(allPhone)}`);
    const gapsPhone = await evaluate(endings);
    await shot('think-endings-phone');
    await evaluate(endingsBack);
    check(clear(gapsPhone), `think: and clear of them on a phone: ${JSON.stringify(gapsPhone)}`);
    await shot('think-phone');
    await evaluate(`document.querySelectorAll('#chart button.think')[2].click()`);
    const readPhone = await evaluate(reading);
    await shot('think-reading-phone');
    check(readOk(readPhone), `think: related reading on a phone: ${JSON.stringify(readPhone)}`);
    await resize();
    await evaluate(`(() => { document.getElementById('scalePick').hidden = true; document.getElementById('thinkBtn').click(); })()`);
  });

  // Walking on a neck: only the note being played, one dot; no scale box carried over from the Monitor, no targets
  await section('walkneck', async () => {
    const r = await evaluate(`(async () => {
      const $ = (id) => document.getElementById(id), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      const app = window.__driller.app, fret = $('fret'), out = {};
      const n = (sel) => fret.querySelectorAll(sel).length;
      app.setInstrument('bass4');
      $('tabMonitor').click();
      app.monitor.setScale('dorian'); $('monKey').value = '2'; $('monKey').dispatchEvent(new Event('change'));
      out.monitor = { scale: n('.sp.sc'), box: !fret.querySelector('.fbox').hidden };
      $('tabWalking').click();
      out.walk = { scale: n('.sp.sc'), box: !fret.querySelector('.fbox').hidden };
      app.stepBy(1); // the stepper's root: no target on the neck
      out.step = n('.sp.tgt') + n('.sp.sug');
      app.endStep?.();
      app.noteOn(40, 90, performance.now()); // E2: E string 12, A 7, D 2
      app.keyboard.flash(40, 'good'); // graded right: the verdict flashes where it was played, nowhere else
      out.played = { down: n('.sp.down'), alt: n('.sp.alt'), good: n('.sp.good'), same: !!fret.querySelector('.sp.down.good') };
      app.noteOff(40);
      const vis = (el) => !!el && getComputedStyle(el).display !== 'none';
      out.bar = { same: vis(fret.closest('.piano-card').querySelector('.fret-same')), show: vis(fret.closest('.piano-card').querySelector('.fret-show').closest('.fret-grp')), on: document.getElementById('fretSame').getAttribute('aria-pressed') === 'true' ? 'all' : 'one' };
      ((v) => { const t = document.getElementById('fretSame'); if ((t.getAttribute('aria-pressed') === 'true') !== (v === 'all')) t.click(); })('all');
      app.noteOn(40, 90, performance.now());
      out.all = { down: n('.sp.down'), saved: app.settings.walkSame, monitorKept: app.settings.fretSame };
      app.noteOff(40);
      ((v) => { const t = document.getElementById('fretSame'); if ((t.getAttribute('aria-pressed') === 'true') !== (v === 'all')) t.click(); })('one');
      await sleep(10);
      // following a line (a session's plan): A♭2 where the plan has it (the D string's 6th), not where a fresh hand
      // would go (the G string's 1st); a note off the plan, by the hand
      const lit = () => [...fret.querySelectorAll('.sp.down')].map((d) => d.dataset.s + ':' + d.dataset.f).join();
      app.fretboard.setPlan([{ string: 2, fret: 5, midi: 43 }, { string: 2, fret: 6, midi: 44 }]);
      app.noteOn(43, 90, performance.now()); out.plan1 = lit(); app.noteOff(43);
      app.noteOn(44, 90, performance.now()); out.plan2 = lit(); app.noteOff(44);
      app.noteOn(45, 90, performance.now()); out.plan3 = lit(); app.noteOff(45); // A2: off the plan, one place, by the hand
      app.fretboard.setPlan(null);
      await sleep(10);
      // Scale (Box) and Next note: stepping through the chords, the chord's scale in a box where the line is, its next note ringed
      for (const [id, v] of [['preset', '251-long'], ['key', 'C']]) { $(id).value = v; $(id).dispatchEvent(new Event('input')); }
      const bar = fret.closest('.piano-card');
      bar.querySelector('[data-wscale=box]').click(); bar.querySelector('[data-wahead=on]').click();
      const view = () => {
        const roots = [...fret.querySelectorAll('.sp.sc.root')].map((d) => +d.dataset.m % 12);
        const ahead = fret.querySelector('.sp.ahead');
        const box = fret.querySelector('.fbox');
        return { sc: n('.sp.sc'), root: [...new Set(roots)].join(), box: !box.hidden, out: n('.sp.out'), ahead: ahead ? ahead.dataset.s + ':' + ahead.dataset.f + ':' + ahead.textContent : '' };
      };
      out.walkBar = { scale: vis(bar.querySelector('[data-wscale]')?.closest('.fret-grp')), ahead: vis(bar.querySelector('[data-wahead]')?.closest('.fret-grp')) };
      out.idle = view();
      app.stepBy(1); out.dm7 = view();
      app.stepBy(1); out.g7 = view();
      bar.querySelector('[data-wscale=neck]').click(); out.neck = view();
      // Notes: Phrase: only the phrase's own notes, over the neck; an approach off the scale dashed, by its degree
      bar.querySelector('[data-wnotes=phrase]').click();
      const pcsOn = () => [...new Set([...fret.querySelectorAll('.sp.sc')].map((d) => +d.dataset.m % 12))].sort((a, b) => a - b).join();
      const tabAt = new Set(app.scoreStep.map((k) => app.walkTabbed?.spots[k]).filter(Boolean).map((sp) => sp.string + ':' + sp.fret));
      const shownAt = [...fret.querySelectorAll('.sp.sc')].map((d) => d.dataset.s + ':' + d.dataset.f);
      out.phrase = { ...view(), pcs: pcsOn(), saved: app.settings.walkNotes, on: bar.querySelector('[data-wnotes][aria-checked=true]')?.dataset.wnotes, exact: shownAt.length === tabAt.size && shownAt.every((x) => tabAt.has(x)), shownAt: shownAt.join(' '), tabAt: [...tabAt].join(' ') };
      out.xo = [];
      for (let i = 0; i < 8 && !out.xo.length; i++) {
        app.stepBy(1);
        out.xo = [...fret.querySelectorAll('.sp.sc.xo')].map((d) => d.textContent + '/' + getComputedStyle(d).outlineStyle);
      }
      // Box with Phrase: the box is the hand, where the tab has it at the note (four frets, never stretched down to
      // the nut for an open string); every note of the phrase shows, in the box or not
      bar.querySelector('[data-wscale=box]').click();
      out.inBox = { stops: 0, opens: 0, missed: [], off: [] };
      const fw = (100 - parseFloat(fret.querySelector('.nut').style.left)) / app.keyboard.inst.frets, nut = parseFloat(fret.querySelector('.nut').style.left);
      for (let i = 0; i < 8; i++) {
        app.stepBy(1); await sleep(5);
        for (const k of app.scoreStep) {
          const sp = app.walkTabbed?.spots[k];
          if (!sp) continue;
          if (sp.fret === 0) out.inBox.opens++;
          const el = fret.querySelector('.sp[data-s="' + sp.string + '"][data-f="' + sp.fret + '"]');
          if (!el?.classList.contains('sc')) out.inBox.missed.push(sp.string + ':' + sp.fret);
        }
        const k0 = app.scoreStep[0], pos = Math.max(1, app.walkTabbed.pos[k0]), bx = fret.querySelector('.fbox');
        const lo = Math.round((parseFloat(bx.style.left) - nut) / fw) + 1, wide = Math.round(parseFloat(bx.style.width) / fw);
        if (bx.hidden || lo !== pos || wide < 4 || wide > 5) out.inBox.off.push(k0 + ': box ' + lo + '+' + wide + ', hand ' + pos);
        out.inBox.stops++;
      }
      bar.querySelector('[data-wnotes=all]').click();
      bar.querySelector('[data-wscale=off]').click();
      const a = fret.querySelector('.sp.ahead'), cs = a && getComputedStyle(a);
      out.alone = a ? { w: cs.width, bg: cs.backgroundColor, border: cs.borderTopStyle, label: getComputedStyle(a.firstElementChild).display } : null;
      bar.querySelector('[data-wahead=off]').click(); out.off = view();
      app.endStep();
      out.saved = [app.settings.walkScale, app.settings.walkAhead].join();
      // Auto-play walks on the band's bass at its own pitch: the neck lights what's heard, even with Up an octave on
      const S = app.settings, set = (id, v) => { const el = $(id); el.value = v; el.dispatchEvent(new Event('input')); };
      if (!$('autoOctave').checked) $('autoOctave').click();
      S.autoWalk = true; set('tempo', 240);
      const heard = [], litAuto = [], fb = app.fretboard, au = app.audio, set0 = fb.set, bass0 = au.bass;
      fb.set = function (m, st, on) { if (on && st === 'down') litAuto.push(m); return set0.call(this, m, st, on); };
      au.bass = function (t, m, ...rest) { heard.push(m); return bass0.call(this, t, m, ...rest); };
      const ahead0 = S.walkAhead; S.walkAhead = true;
      $('startBtn').click();
      // the next note, watched every few ms: always where the tab has the note after the one under the beat (Auto-play
      // follows the tab), never another place, never missing, even between a beat and its note sounding
      const bad = [];
      let fresh = false; // from the session's first frame (the last one's place in the line is still there till then)
      for (const t0 = performance.now(); performance.now() - t0 < 2600; await sleep(7)) {
        const k = app.scoreNow, sp = app.walkTabbed?.spots[k + 1];
        if (k < 0) fresh = true;
        if (!fresh || k < 0 || !sp || !app.session) continue;
        const a = $('fret').querySelector('.sp.ahead'), at = a ? a.dataset.s + ':' + a.dataset.f : 'none';
        if (at !== sp.string + ':' + sp.fret) bad.push(k + ' ' + at + ' (tab ' + sp.string + ':' + sp.fret + ')');
      }
      out.aheadSeen = fresh;
      app.stop(false);
      S.walkAhead = ahead0;
      fb.set = set0; au.bass = bass0;
      S.autoWalk = false; $('autoOctave').click(); set('tempo', 120);
      out.auto = { lit: litAuto.length, offHeard: litAuto.filter((m) => !heard.includes(m)), hidden: getComputedStyle($('autoOctaveRow')).display === 'none' };
      out.aheadAuto = bad;
      $('tabMonitor').click();
      out.back = { scale: n('.sp.sc') };
      $('monKey').value = '-1'; $('monKey').dispatchEvent(new Event('change')); app.monitor.setScale('major');
      return out;
    })()`);
    await evaluate(`window.__driller.app.setInstrument('piano')`);
    check(r.monitor.scale > 0 && r.monitor.box, `walkneck: the Monitor shows its key's scale in a box: ${JSON.stringify(r.monitor)}`);
    check(r.walk.scale === 0 && !r.walk.box, `walkneck: Walking shows no scale and no box: ${JSON.stringify(r.walk)}`);
    check(r.step === 0, `walkneck: no targets on the neck: ${r.step}`);
    check(r.played.down === 1 && r.played.alt === 0 && r.played.good === 1 && r.played.same, `walkneck: a note played is one dot, its other places not shown: ${JSON.stringify(r.played)}`);
    check(r.bar.same && !r.bar.show && r.bar.on === 'one', `walkneck: Walking's neck has only the Display Identical Notes switch, on One: ${JSON.stringify(r.bar)}`);
    check(r.all.down === 3 && r.all.saved === 'all' && r.all.monitorKept === 'all', `walkneck: All lights every place, saved for Walking alone: ${JSON.stringify(r.all)}`);
    check(r.plan1 === '2:5' && r.plan2 === '2:6' && /^\d:\d+$/.test(r.plan3), `walkneck: following a line, notes go where its tab has them; others by the hand: ${[r.plan1, r.plan2, r.plan3].join(' ')}`);
    check(r.walkBar.scale && r.walkBar.ahead, `walkneck: Scale and Next note on Walking's neck bar: ${JSON.stringify(r.walkBar)}`);
    check(r.idle.sc === 0 && !r.idle.ahead, `walkneck: nothing being played, nothing shown: ${JSON.stringify(r.idle)}`);
    check(r.dm7.root === '2' && r.dm7.box && r.dm7.sc > 0 && r.dm7.out > 0 && /:1$|:0:$/.test(r.dm7.ahead), `walkneck: on Dm7, D Dorian in a box, the next note (the root) ringed: ${JSON.stringify(r.dm7)}`);
    check(r.g7.root === '7' && r.g7.box && /:1$|:0:$/.test(r.g7.ahead), `walkneck: on G7, its scale's box and next note: ${JSON.stringify(r.g7)}`);
    check(r.neck.sc > r.g7.sc && !r.neck.box && r.neck.out === 0, `walkneck: Neck: the scale over the whole neck: ${JSON.stringify(r.neck)}`);
    check(r.phrase.sc > 0 && r.phrase.exact && r.phrase.saved === 'phrase' && r.phrase.on === 'phrase', `walkneck: Notes: Phrase shows only the phrase's notes, at the tab's frets: ${JSON.stringify(r.phrase)}`);
    check(r.inBox.stops === 8 && r.inBox.opens > 0 && !r.inBox.missed.length && !r.inBox.off.length, `walkneck: Box is the hand's four frets where the tab has it, whatever open strings the phrase has; the whole phrase shows: ${JSON.stringify(r.inBox)}`);
    check(r.xo.length > 0 && r.xo.every((x) => /^[♭♯]?\d\/dashed$/.test(x)), `walkneck: a phrase's outside note is dashed, named by its degree: ${JSON.stringify(r.xo)}`);
    check(r.alone && r.alone.w === '16px' && /rgba\(0, 0, 0, 0\)|transparent/.test(r.alone.bg) && r.alone.border === 'dotted' && r.alone.label === 'none',
      `walkneck: the next note alone is a small dotted outline, unfilled, unlabelled: ${JSON.stringify(r.alone)}`);
    check(r.off.sc === 0 && !r.off.ahead && r.saved === 'off,false', `walkneck: both off: ${JSON.stringify(r.off)} ${r.saved}`);
    check(r.aheadSeen && !r.aheadAuto.length, `walkneck: under Auto-play the next note is always the tab's next, between beats too: ${r.aheadAuto.join(' / ')}`);
    check(r.auto.lit > 2 && !r.auto.offHeard.length && r.auto.hidden, `walkneck: Auto-play's bass lights the notes it sounds, Up an octave or not (and the switch is off Walking): ${JSON.stringify(r.auto)}`);
    check(r.back.scale > 0, `walkneck: back on the Monitor, its scale again: ${JSON.stringify(r.back)}`);
  });

  // Think's dial in Comping: its colours are the chords voiced, shown and graded (Together's left hand under Targets too)
  await section('thinkcomp', async () => {
    const r = await evaluate(`(async () => {
      const $ = (id) => document.getElementById(id), D = window.__driller, S = D.app.settings, out = {}, wait = (ms) => new Promise((r) => setTimeout(r, ms));
      const set = (id, v) => { const el = $(id); el.value = v; el.dispatchEvent(new Event('input')); };
      const dial = (v) => { $('thinkDial').value = v; $('thinkDial').dispatchEvent(new Event('change')); };
      const syms = () => D.app.chart.segments.map((s) => s.sym).join(' ');
      const modes = () => [...document.querySelectorAll('#chart button.sc')].map((b) => b.textContent).join();
      $('tabComping').click(); set('exercise', 'lh-rootless-4'); $('thinkBtn').click(); out.inside = syms(); out.note = [$('dialNote').hidden];
      dial('colour'); out.colour = syms(); out.modes = modes(); out.teal = document.querySelectorAll('#chart span.dial').length;
      out.sharp = D.app.shapeCache.voicings[1].some((m) => m % 12 === 1); out.graded = $('gradedStrip').textContent.includes('Colourful');
      document.querySelectorAll('#chart button.sc')[1].click(); // the picker still offers what the written chord takes
      const mixo = $('scalePick').querySelector('[data-scale="mixolydian"]'); out.offers = !!mixo; mixo?.click(); out.picked = syms();
      document.querySelectorAll('#chart button.sc')[1].click(); $('scalePick').querySelector('[data-scale="lydian-dom"]').click(); out.unpicked = syms(); out.picks = JSON.stringify(S.scalePicks[S.preset] ?? {});
      const was = [$('preset').value, $('chartText').value];
      set('preset', 'custom'); set('chartText', '| Cmaj7 | Fmaj7 | Abmaj7 | G7 | Cmaj7 |'); out.home = syms() + ' / ' + modes(); dial('mine'); set('chartText', '| Bbm7b5 | Eb7/G | Eb7 | Abm7 |'); out.moves = [...document.querySelectorAll('#chart .kr-move')].map((e) => e.textContent).join(); out.minor = syms() + ' / ' + modes() + ' / ' + document.querySelectorAll('#chart span.dial').length; dial('colour'); set('chartText', was[1]); set('preset', was[0]);
      dial('dark'); out.dark = syms(); out.flat = D.app.shapeCache.voicings[1].some((m) => m % 12 === 3 || m % 12 === 8);
      $('tension').click(); out.split = syms(); $('tension').click();
      $('startBtn').click(); await wait(200); out.session = D.session?.cfg.chart.segments[1].sym; dial('colour'); out.stopped = !D.session; dial('dark');
      set('exercise', 'lh-shells-3'); out.shells = syms(); out.note.push($('dialNote').hidden);
      $('tabTogether').click(); $('lineTargets').click(); const lh = S.togetherLh;
      set('togetherLh', 'lh-rootless-4'); out.targets = syms(); set('togetherLh', 'lh-guide-pairs'); out.guides = syms(); set('togetherLh', 'lh-rootless-4'); $('lineRuns').click(); out.runs = syms(); set('togetherLh', lh);
      $('tabLines').click(); $('lineTargets').click(); out.lines = syms();
      $('tabComping').click(); set('exercise', 'lh-rootless-4'); dial('colour');
      return out;
    })()`);
    await shot('think-comping');
    const plain = 'Dm7 G7 Cmaj7 Cmaj7', col = 'Dm7 G7#11 Cmaj7 Cmaj7', alt = 'Dm7 G7alt Cmaj7#5 Cmaj7#5';
    const bare = (x) => x.replace(/ (Cmaj7\S*) \1$/, ' $1');
    check(bare(r.inside) === bare(plain) && bare(r.colour) === bare(col) && bare(r.dark) === bare(alt) && r.teal === 1 && r.sharp && r.flat && r.graded, `thinkcomp: the dial's colours are the chords to comp: ${JSON.stringify(r)}`);
    check(r.offers && bare(r.picked) === bare(plain) && r.unpicked === r.colour && r.picks === '{}', `thinkcomp: a scale picked over it stands, and can be put back: ${JSON.stringify([r.offers, r.picked, r.unpicked, r.picks])}`);
    check(r.home === 'Cmaj7 Fmaj7#11 Abmaj7#11 G7#11 Cmaj7 / Ionian,Lydian,Lydian,Lydian ♭7,Ionian', `thinkcomp: Colourful raises the 4th where it is in the key, not at home: ${r.home}`);
    check(r.minor === 'Bbm7b5 Eb7b9b13/G Eb7b9b13 Abm7 / Locrian ♮6,Phryg. dom.,Phryg. dom.,Dorian / 2', `thinkcomp: Inside: a V into a minor chord is voiced in its harmonic minor: ${r.minor}`);
    check(r.moves === '2nd ↓', `thinkcomp: a band says how far it is from the one before, nothing on the same root: ${r.moves}`);
    check(r.split.includes('G13 G7alt'), `thinkcomp: 13 → alt keeps its natural half: ${r.split}`);
    check(r.session === 'G7alt' && r.stopped, `thinkcomp: the band plays them, and stops for another setting: ${JSON.stringify([r.session, r.stopped])}`);
    check(bare(r.shells) === bare(plain) && r.note.join() === 'true,false', `thinkcomp: shells stay as written, and a note says why: ${JSON.stringify([r.shells, r.note])}`);
    check(bare(r.targets) === bare(alt) && [r.guides, r.runs, r.lines].every((x) => bare(x) === bare(plain)), `thinkcomp: Together's Targets too, not Runs or Lines: ${JSON.stringify([r.targets, r.guides, r.runs, r.lines])}`);
    await evaluate(`(() => { const el = document.getElementById('exercise'); el.value = 'lh-shells-3'; el.dispatchEvent(new Event('input')); })()`);
    await shot('think-comping-shells');
    await evaluate(`(() => { const d = document.getElementById('thinkDial'); d.value = 'mine'; d.dispatchEvent(new Event('change')); document.getElementById('thinkBtn').click(); })()`);
  });

  // Lessons: the course sets the sidebar up for a lesson; the routine's calendar, its editor, the timer, and a graded result
  await section('songpath', async () => {
    const r = await evaluate(`(async () => {
      const $ = (id) => document.getElementById(id), sleep = (ms) => new Promise((r) => setTimeout(r, ms)), app = window.__driller.app, S = app.settings, out = {};
      const q = (s) => document.querySelector('#pathCard ' + s), pills = () => [...document.querySelectorAll('#pathCard .pa-pill:not(.new)')].map((x) => x.querySelector('i').textContent + ' ' + x.querySelector('span').textContent);
      const pick = (id, v) => { $(id).value = v; $(id).dispatchEvent(new Event('input')); };
      localStorage.removeItem('driller-song-paths'); app.path.store = {};
      pick('preset', 'autumn');
      if (S.songPath) $('pathBtn').click();
      out.shut = $('pathCard').getClientRects().length;
      $('pathBtn').click();
      out.open = [$('pathCard').getClientRects().length > 0, pills().join('|'), $('pathCount').textContent, q('.pa-title').textContent].join(' / ');
      q('[data-id=altered]').click();
      out.where = q('.pa-spot').textContent + ' | ' + [...document.querySelectorAll('#pathCard .pa-spot')].some((x) => /D7 → Gm7 bars 6, 14/.test(x.textContent)) + ' ' + /F7 → B♭maj7/.test(q('.pa-where').textContent);
      q('[data-pa=go]').click();
      out.go = [S.mode, S.exercise, S.preset, S.tension, S.tempo, S.choruses, S.hints, q('.pa-pill.active span').textContent].join();
      q('[data-id=link]').click(); q('[data-pa=go]').click();
      out.link = [S.mode, S.exercise, S.preset, S.runNotes, S.runTurn].join();
      q('[data-id=twohand]').click(); q('[data-pa=pick][data-id=upper]').click(); q('[data-pa=go]').click();
      out.two = [S.compHands, S.exercise, S.tension, S.preset].join();
      // the first step played on a short tune to the end: nothing played, 0%, recorded for that tune alone
      pick('preset', '251-short'); out.other = $('pathCount').textContent;
      pick('key', 'F'); q('[data-id=guide]').click(); q('[data-pa=go]').click(); out.key = S.key; pick('tempo', '240');
      $('startBtn').click(); await sleep(300); out.playing = [getComputedStyle(q('.pa-acts')).display, getComputedStyle(q('.pa-how')).display].join();
      while (window.__driller.session) await sleep(50); await sleep(30);
      out.result = $('sumText').querySelector('.lesson-result')?.textContent ?? ''; $('summary').close();
      const st = () => JSON.parse(localStorage.getItem('driller-song-paths'));
      out.kept = [st()['251-short'].steps.guide.tries, !!st().autumn?.steps.guide].join();
      q('[data-pa=tick]').click(); out.tick = $('pathCount').textContent;
      q('[data-id=new]').click(); $('paNew').value = 'Bridge <in> block chords'; $('paNew').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      out.own = [q('.pa-title').textContent, $('pathCount').textContent].join(); q('[data-pa=own]').click(); out.own += ',' + $('pathCount').textContent;
      q('[data-pa=drop]').click(); out.own += ',' + $('pathCount').textContent;
      // a V going home splits; one that isn't gets a #11, on the chart too
      app.setMode('comping'); pick('preset', 'custom'); $('chartText').value = '| Dm7 | G7 | Cmaj7 | Db7 | Cmaj7 |'; $('chartText').dispatchEvent(new Event('input')); await sleep(400);
      q('[data-id=altered]').click(); q('[data-pa=go]').click();
      out.role = [S.tensionWhich, [...document.querySelectorAll('#pathCard .pa-where')].map((x) => x.textContent).join(' / '), [...document.querySelectorAll('#chart .split-tag')].map((x) => x.textContent).join('|'), app.readChart().segments.map((g) => g.sym).join(' ')].join(' ; ');
      q('[data-id=rootless]').click(); q('[data-pa=learn]').click(); out.learn = [$('lessons').open, document.querySelector('#lessonsBody .pg-title')?.textContent.trim()].join(); $('lessons').close();
      app.setMode('monitor'); out.mon = $('pathCard').getClientRects().length; app.setMode('comping');
      q('[data-id=altered]').click(); q('[data-pa=go]').click(); return out; })()`);
    await ((ms) => new Promise((res) => setTimeout(res, ms)))(300);
    await shot('songpath');
    const fits = `(() => { const c = document.getElementById('pathCard'), b = c.getBoundingClientRect(); return document.documentElement.scrollWidth <= innerWidth && [...c.querySelectorAll('*')].every((e) => { const r = e.getBoundingClientRect(); return !r.width || (r.left >= b.left - 1 && r.right <= b.right + 1); }); })()`;
    const wide = await evaluate(fits);
    await resize(390, 844); await ((ms) => new Promise((res) => setTimeout(res, ms)))(300);
    const phone = await evaluate(fits);
    await evaluate(`document.getElementById('pathCard').scrollIntoView({ block: 'center' })`);
    await shot('songpath-phone');
    await resize(); await ((ms) => new Promise((res) => setTimeout(res, ms)))(200);
    await evaluate(`document.getElementById('pathBtn').click(); localStorage.removeItem('driller-song-paths'); window.__driller.app.path.store = {}`);
    check(r.shut === 0 && r.open === 'true / 1 Shells|2 Guide tones|3 Rootless|4 Link scales|5 Altered V|6 Tritone subs|7 Two hands|8 Put it together / 0 of 8 / Roots and shells', `Path opens the song's steps: ${r.shut} ${r.open}`);
    check(/ true true$/.test(r.where), `a step says where in the tune it falls: ${r.where}`);
    check(r.go === 'comping,lh-rootless-4,autumn,true,65,1,true,Altered V' && r.link === 'lines,run-scale,autumn,quarters,edges' && r.two === 'wide,wide-upper,false,autumn', `Practice sets the step up over this song: ${r.go} · ${r.link} · ${r.two}`);
    check(/^0 of /.test(r.other) && r.key === 'F' && r.kept === '1,false' && /A guide-tone line · 0% at 240 bpm/.test(r.result), `a run is graded, kept for its song, in the player's key: ${JSON.stringify(r)}`);
    check(r.playing === 'none,block', `while playing, only what to do: ${r.playing}`);
    check(/^1 of /.test(r.tick) && /^Bridge <in> block chords,1 of (\d+),2 of \1,1 of /.test(r.own), `steps tick by hand; the player's own are added, ticked, removed: ${r.tick} · ${r.own}`);
    check(/^true,.*Rootless A and B/.test(r.learn) && r.mon === 0, `Learn the theory opens its module; no path on the Monitor: ${r.learn} ${r.mon}`);
    check(r.role === 'role ; Play it plain, then alteredG7 → Cmaj7 bar 2 / Not a V going home: add the ♯11 insteadD♭7 → Cmaj7: D♭7♯11 bar 4 ; 13→alt|♯11 ; Dm7 G13 G7alt Cmaj7 Db7#11 Cmaj7', `Altered V: a V going home splits, another gets a sharp 11: ${r.role}`);
    check(wide && phone, `the Path card fits, wide and on a phone: ${wide} ${phone}`);
  });
  await section('lessons', async () => {
    const r = await evaluate(`(async () => {
      const $ = (id) => document.getElementById(id), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      const T = window.__driller, S = T.app.settings, P = T.app.lessons, out = {};
      localStorage.removeItem('driller-lessons'); P.progress = {}; P.checks = [];
      const tick = (id, on) => { if ($(id).checked !== on) $(id).click(); };
      const auto = [S.autoPlay, S.autoLines, S.autoTogether];
      out.shown = $('lessonsBtn').getClientRects().length > 0;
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
      out.stored = JSON.parse(localStorage.getItem('driller-routine')).days[6].blocks.length === before + 1;
      document.querySelector('#lessonsBody [data-act=del][data-id="' + b.id + '"]').click();
      document.querySelector('#lessonsBody [data-act=edit]').click();
      // course: Practice a comping lesson
      $('lessons').querySelector('[data-view=course]').click();
      out.lessons = document.querySelectorAll('#lessonsBody .md-card').length;
      P.showLesson('s4-rhythm');
      document.querySelector('#lessonsBody [data-act=golesson][data-id=s4-rhythm]').click();
      out.comp = [S.mode, S.compHands, S.exercise, S.preset, S.key, S.tempo, S.choruses, $('exercise').value].join();
      out.bar = !$('lessonBar').hidden && $('lessonBarTitle').textContent === 'Rhythm changes' && /^2[45]:\\d\\d$/.test($('lessonBarTime').textContent);
      out.closed = !$('lessons').open;
      // the banner says what to do, its idea unfolds, and the page makes room for it
      const box = $('lessonBarDo');
      out.does = [box.getClientRects().length > 0, /two chords to a bar/.test($('lessonBarGoal').textContent), /Press Start.*left hand.*100 bpm/.test($('lessonBarHow').textContent)].join();
      box.querySelector('summary').click(); await sleep(60);
      out.does += ',' + ($('lessonBarIdea').getClientRects().length > 0) + ',' + (box.scrollWidth <= box.clientWidth);
      box.querySelector('summary').click(); await sleep(60);
      // a two-hand lesson with a sub: leftovers (Reharm, Stop & go, Auto-play) are cleared
      tick('secondary', true); tick('stopGo', true); tick('autoPlay', true);
      P.showLesson('s3-added');
      document.querySelector('#lessonsBody [data-act=golesson][data-id=s3-added]').click();
      out.wide = [S.compHands, S.exercise, S.secondary, S.stopGo, $('autoPlay').checked].join();
      P.showLesson('s3-tritone');
      document.querySelector('#lessonsBody [data-act=golesson][data-id=s3-tritone]').click();
      out.sub = [S.compHands, S.exercise, S.domSub, T.app.readChart().segments.filter((g) => g.added === 'sub').length > 0].join();
      P.showLesson('s8-bossa');
      document.querySelector('#lessonsBody [data-act=golesson][data-id=s8-bossa]').click();
      out.bossa = [S.exercise, S.feel, S.domSub].join();
      // a pentatonic run: Auto-play's notes and the hints are the five notes
      P.showLesson('s6-penta');
      document.querySelector('#lessonsBody [data-act=golesson][data-id=s6-penta]').click();
      out.penta = [S.lineKind, S.exercise, T.app.runScales(T.app.readChart()).map((c) => c.scale.title).join('|')].join();
      // a run lesson with its own note length and turns; the next run lesson doesn't inherit them
      P.showLesson('s5-link');
      document.querySelector('#lessonsBody [data-act=golesson][data-id=s5-link]').click();
      out.link = [S.exercise, S.preset, S.key, S.runNotes, S.runTurn, /One note a beat/.test($('lessonBarHow').textContent)].join();
      P.showLesson('s5-scale');
      document.querySelector('#lessonsBody [data-act=golesson][data-id=s5-scale]').click();
      out.link += ',' + [S.runNotes, S.runTurn].join();
      // a together lesson
      P.showLesson('s4-under');
      document.querySelector('#lessonsBody [data-act=golesson][data-id=s4-under]').click();
      out.together = [S.mode, S.togetherKind, S.exercise, S.togetherLh, S.tempo, S.feel].join();
      // the first lesson, played to the end at full marks? just check it's recorded: play nothing, 0%
      P.showLesson('s1-tones');
      document.querySelector('#lessonsBody [data-act=golesson][data-id=s1-tones]').click();
      out.lines = [S.mode, S.exercise, S.preset, S.key, S.tempo, S.hints].join();
      const run = async (key) => {
        for (const [id, v] of [['key', key], ['tempo', '240']]) { $(id).value = v; $(id).dispatchEvent(new Event('input')); }
        $('startBtn').click();
        while (T.session) await sleep(50);
        await sleep(10);
      };
      await run('F'); // the wrong key: said so, not counted
      out.off = $('sumText').querySelector('.lesson-result')?.textContent ?? '';
      out.offTries = P.progress['s1-tones']?.tries ?? 0;
      $('summary').close();
      await run('C');
      out.summary = $('summary').open;
      await sleep(10);
      out.result = $('sumText').querySelector('.lesson-result')?.textContent ?? '';
      out.tries = P.progress['s1-tones']?.tries;
      $('summary').close();
      // mark passed by hand: next moves on
      P.showLesson('s1-tones');
      document.querySelector('#lessonsBody [data-act=pass][data-id=s1-tones]').click();
      out.next = document.querySelector('#lessonsBody .lesson.next .ls-main > b').textContent;
      $('lessonsClose').click();
      $('lessonBarEnd').click();
      out.barGone = $('lessonBar').hidden;
      localStorage.removeItem('driller-lessons'); P.progress = {};
      [S.autoPlay, S.autoLines, S.autoTogether] = auto;
      return out;
    })()`);
    await shot('lessons');
    check(r.shown && r.open && r.days === 7 && r.today === 1, `routine shows the week with today marked: ${JSON.stringify(r)}`);
    check(r.editing && r.added && r.stored, `routine editor adds and stores a block: ${JSON.stringify(r)}`);
    check(r.lessons > 15 && r.closed && r.bar, `a lesson closes the dialog and starts the timer: ${JSON.stringify(r)}`);
    check(r.comp === 'comping,left,lh-rootless-4,rhythm-a,Bb,100,2,lh-rootless-4', `comping lesson sets up the sidebar: ${r.comp}`);
    check(r.together === 'together,targets,guide-half,lh-rootless-4,60,swing', `together lesson sets both hands: ${r.together}`);
    check(r.lines === 'lines,chord-quarter,251-long,C,60,true', `lines lesson sets up: ${r.lines}`);
    check(r.does === 'true,true,true,true,true', `the banner says what to do, and shows the idea: ${r.does}`);
    check(r.wide === 'wide,wide-spread,false,false,false', `a two-hand lesson opens Two hands, leftovers cleared: ${r.wide}`);
    check(r.penta === 'runs,run-penta,G major pentatonic|G major pentatonic|G major pentatonic|G major pentatonic', `the pentatonic lesson runs one scale over the ii-V-I: ${r.penta}`);
    check(r.link === 'run-scale,25-25,Bb,quarters,edges,true,eighths,change', `a run lesson sets its notes and turns, and leaves none behind: ${r.link}`);
    check(r.sub === 'left,lh-guide-pairs,tritone,true' && r.bossa === 'wide-bossa,brazilian,off', `lessons set Reharm and the feel: ${r.sub} · ${r.bossa}`);
    check(/not counted: this run was in another key/.test(r.off) && r.offTries === 0, `a run in the wrong key isn't counted, and says so: ${r.off}`);
    check(r.summary && /Lesson: Chord tones, slowly · 0%/.test(r.result) && r.tries === 1, `a graded run counts for the lesson: ${r.result} (${r.tries})`);
    check(r.next === 'Broken triads' && r.barGone, `marking passed moves Next on; ✕ ends the timer: ${JSON.stringify(r)}`);

    // the course view: stages in the rail, Up next and Review picks, a self-check, a stage jump
    const c = await evaluate(`(async () => {
      const P = window.__driller.app.lessons, out = {};
      P.progress = { 's1-tones': { best: 86, tries: 3, passed: true, last: '2026-01-01' }, 's1-triads': { best: 71, tries: 2, passed: false, last: '2026-01-02' } };
      P.open('course');
      const q = (s) => document.querySelectorAll('#lessonsBody ' + s);
      out.levels = q('.cr-level').length;
      out.current = q('.cr-level.current .cr-name')[0]?.firstChild.textContent.trim();
      out.next = q('.cr-pick.next .cr-pick-title')[0]?.textContent;
      out.review = q('.cr-pick.review .cr-pick-title')[0]?.textContent;
      out.chips = q('.cr-pick.next .ls-chip').length;
      // modules: a card each, the next lesson's marked; a card opens its page: the idea, keyboards that sound, its lessons
      out.mods = [q('.md-card').length, [...q('.md-card.next .md-num')].map((x) => x.textContent).join()].join();
      out.idea = /triad/.test(q('.cr-pick-idea')[0].textContent);
      q('.md-card[data-id="6.1"]')[0].click();
      out.nums = [...q('.ls-mark')].map((x) => x.textContent).slice(0, 3).join();
      const sent = [], sound = P.hooks.sound; P.hooks.sound = (n) => sent.push(n.join(' '));
      q('.cp-ex')[0].click(); for (let i = 0; i < 40 && !sent.length; i++) await new Promise((r) => setTimeout(r, 25));
      const lit = q('.cp-ex.on').length;
      q('.pg-step.next')[0].click();
      P.hooks.sound = sound;
      out.page = [sent.join('|'), lit, q('.pg-title')[0].textContent.trim(), q('.cr-mod[aria-current]')[0].textContent.trim(), document.getElementById('lessonsBody').scrollTop].join(' / ');
      q('.pg-crumb [data-act=course]')[0].click();
      const box = q('.st-checks input')[0]; box.click();
      out.ticked = P.checks.join() === 'c1-spell' && JSON.parse(localStorage.getItem('driller-lesson-checks')).length === 1 && q('.st-checks input')[0].checked;
      q('.st-checks input')[0].click();
      q('[data-act=stage][data-stage="6"]')[0].click();
      return out;
    })()`);
    await new Promise((res) => setTimeout(res, 900));
    await shot('lessons-course');
    // the rail beside the stages (over them on a phone), never on them; nothing wider than the dialog
    const fit = `(() => {
      const box = (s) => document.querySelector(s).getBoundingClientRect(), a = box('.cr-rail'), b = box('.cr-main'), body = document.getElementById('lessonsBody');
      const rows = [...document.querySelectorAll('.lesson, .cl-head, .st-checks, .md-card, .cp-ex, .cp-ex svg, .cp-slips, .pg-step, .ls-mark')].filter((e) => e.getClientRects().length).every((e) => { const r = e.getBoundingClientRect(); return r.left >= b.left - 1 && r.right <= b.right + 1; });
      return { apart: a.right <= b.left || a.bottom <= b.top, rows, fits: [body, document.getElementById('lessons')].every((e) => e.scrollWidth <= e.clientWidth) };
    })()`;
    const wide = await evaluate(fit);
    // every module's page, nothing sticking out
    const pagesFit = (w) => evaluate(`(() => { const P = __driller.app.lessons, body = document.getElementById('lessonsBody');
      const out = [...document.querySelectorAll('.md-card')].map((x) => x.dataset.id).map((id) => { P.open('course', id);
        const b = document.querySelector('.md-page').getBoundingClientRect();
        const ok = body.scrollWidth <= body.clientWidth && [...document.querySelectorAll('.md-page *')].filter((e) => !e.closest('svg') || e.tagName === 'svg').every((e) => { const r = e.getBoundingClientRect(); return !r.width || (r.left >= b.left - 1 && r.right <= b.right + 1); });
        return { w: ${w}, id, ok }; });
      return out; })()`);
    const pages = await pagesFit(1);
    await evaluate(`__driller.app.lessons.open('course', '4.1')`);
    await shot('lessons-page');
    await evaluate(`__driller.app.lessons.open('course')`);
    await resize(390, 844);
    await new Promise((res) => setTimeout(res, 200));
    const phone = await evaluate(fit);
    await evaluate(`document.getElementById('lessonsBody').scrollTop = 0`);
    await shot('lessons-phone');
    pages.push(...await pagesFit(0));
    await evaluate(`__driller.app.lessons.open('course', '4.1')`);
    await shot('lessons-page-phone');
    await evaluate(`__driller.app.lessons.showLesson('s2-shells')`);
    // the banner on the practice screen, on a phone and wide
    await evaluate(`document.querySelector('#lessonsBody [data-act=golesson][data-id=s2-shells]').click()`);
    await new Promise((res) => setTimeout(res, 300));
    const bar = `(() => { const b = document.getElementById('lessonBar'); return b.getClientRects().length > 0 && b.scrollWidth <= b.clientWidth && document.documentElement.scrollWidth <= innerWidth; })()`;
    const barPhone = await evaluate(bar);
    await shot('lessons-banner-phone');
    const barPlaying = await evaluate(`(async () => { const T = __driller, h = () => document.getElementById('lessonBar').offsetHeight, before = h();
      await T.app.start(); await new Promise((r) => setTimeout(r, 300));
      const out = [h() < before, document.getElementById('lessonBarGoal').getClientRects().length > 0, document.getElementById('lessonBarHow').getClientRects().length === 0].join();
      T.app.stop(false); return out; })()`);
    check(barPlaying === 'true,true,true', `on a phone, playing leaves the goal alone in the banner: ${barPlaying}`);
    await resize();
    await new Promise((res) => setTimeout(res, 300));
    const barWide = await evaluate(bar);
    await shot('lessons-banner');
    await evaluate(`document.getElementById('lessonBarEnd').click()`);
    check(barPhone && barWide, `the lesson banner fits, wide and on a phone: ${barWide} ${barPhone}`);
    check([wide, phone].every((f) => f.apart && f.rows && f.fits), `course view: the rail clear of the stages, wide and on a phone: ${JSON.stringify([wide, phone])}`);
    await evaluate(`document.getElementById('lessons').close(); window.__driller.app.lessons.progress = {}; localStorage.removeItem('driller-lessons'); localStorage.removeItem('driller-lesson-checks')`);
    check(c.mods === '32,1.1' && c.nums === '6.1.1,6.1.2,6.1.3', `modules: a card each, the next lesson's marked, lessons numbered: ${c.mods} · ${c.nums}`);
    check(c.page === '50 55 60 65 69 / 1 / 6.2 Chords in 4ths / 6.2 Chords in 4ths / 0', `a module's page: an example sounds and lights, After turns the page: ${c.page}`);
    check(pages.every((x) => x.ok), `concept pages fit, wide and on a phone: ${JSON.stringify(pages.filter((x) => !x.ok))}`);
    check(c.levels === 8 && c.current === 'Foundations' && c.next === 'Broken triads' && c.review === 'Chord tones, slowly' && c.chips >= 4 && c.ticked && c.idea,
      `course view: stage rail, self-checks, Up next and Review: ${JSON.stringify(c)}`);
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
