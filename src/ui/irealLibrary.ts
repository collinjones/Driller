// iReal Pro songs: a playlist (one of iReal Pro's main playlists, or an irealb:// link pasted or dropped) browsed and searched, each song
// shown as a lead sheet as the app reads it, and opened as one of the player's progressions.
// The reading is core/ireal; this is the dialog and the sheet. The last playlist loaded is kept for next time.
import { parseChartText } from '../core/chart';
import { irealLinks, irealToChartText, parseIReal, type IRealLinkInfo, type IRealPlaylist, type IRealSong } from '../core/ireal';
import { noteLbl, pretty } from './format';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
const STORE = 'driller-ireal';
/** The main playlists' names and sizes, kept so the Standards list can offer them before the page is fetched again. */
const MAIN_STORE = 'driller-ireal-main';
/** A mouse, not a finger: focusing the search is welcome (on a phone it would bring up the keyboard). */
const FINE = () => matchMedia('(pointer: fine)').matches;
/** iReal Pro's page of its main playlists (Jazz 1460, Brazilian 220, Latin 50, Blues 50, Pop 400, Country 50), each a link. */
export const MAIN_PLAYLISTS = 'https://www.irealpro.com/main-playlists/';
/** The same page through the dev server (vite.config's proxy): irealpro.com doesn't let another site read it. */
const MAIN_VIA = 'irealpro/main-playlists/';
/** And through the Cloudflare Worker (worker/ireal-playlists.js), for the GitHub Pages build, which has no server. */
export const MAIN_WORKER = 'https://ireal-playlist-driller-fetch.collinjones5000.workers.dev/';

/** The main playlists page: through the dev server, else the Worker, else straight (refused by a browser, but tried). */
async function mainPage(): Promise<string> {
  for (const url of [new URL(MAIN_VIA, document.baseURI).href, MAIN_WORKER, MAIN_PLAYLISTS]) {
    try {
      const r = await fetch(url);
      if (r.ok) { const t = await r.text(); if (/irealb(ook)?:\/\//.test(t)) return t; }
    } catch { /* the next */ }
  }
  throw new Error('unreachable');
}

/** A bar of the sheet: its chords (/ and , holds as written), meter where it changes, repeat signs and endings. */
export interface SheetBar {
  chords: string[];
  meter?: string;
  start?: boolean;
  end?: number;
  ending?: number;
  close?: boolean;
}

/** Chart text as bars on a page, read with the chart parser's own marks (|: :| xN [n || x/4 %). */
export function sheetBars(text: string): SheetBar[] {
  const src = text.replace(/\n/g, ' ')
    .replace(/:\|\|?(?:\s*[x×](\d+)\b)?/g, (_m, n: string | undefined) => ` @end${n ?? '2'} |`)
    .replace(/\|\|?:/g, '| @start ')
    .replace(/\|\|/g, '| @close |');
  const bars: SheetBar[] = [];
  let next: Partial<SheetBar> = {};
  for (const piece of src.split('|')) {
    const bar: SheetBar = { chords: [] };
    for (const tok of piece.trim().split(/\s+/).filter(Boolean)) {
      const end = /^@end(\d+)$/.exec(tok), ending = /^\[(\d+)\.?$/.exec(tok);
      if (tok === '@start') bar.start = true;
      else if (end) bar.end = +end[1];
      else if (tok === '@close' || tok === ']') bar.close = true;
      else if (ending) bar.ending = +ending[1];
      else if (/^\d+\/\d+$/.test(tok)) bar.meter = tok;
      else bar.chords.push(tok);
    }
    if (!bar.chords.length) {
      const prev = bars[bars.length - 1];
      if (prev && bar.end) prev.end = bar.end;
      if (prev && bar.close) prev.close = true;
      if (bar.start) next.start = true;
      if (bar.ending) next.ending = bar.ending;
      if (bar.meter) next.meter = bar.meter;
      continue;
    }
    bars.push({ ...next, ...bar, start: bar.start || next.start, ending: bar.ending ?? next.ending, meter: bar.meter ?? next.meter });
    next = {};
  }
  return bars;
}

/** The sheet as HTML: four bars a line, repeat signs, endings, a meter where it changes. */
export function sheetHtml(text: string): string {
  return sheetBars(text).map((b) => {
    const chords = b.chords.map((c) => (c === '/' || c === ',' ? `<span class="irl-hold">${c}</span>`
      : c === '%' ? '<span class="irl-again" title="The bar before again">%</span>' : `<span class="irl-chord">${esc(pretty(c))}</span>`)).join(' ');
    const cls = ['irl-bar', b.start && 'irl-start', b.end && 'irl-end', b.close && 'irl-close'].filter(Boolean).join(' ');
    return `<div class="${cls}">${b.ending ? `<span class="irl-ending">${b.ending}.</span>` : ''}`
      + `${b.meter ? `<span class="irl-meter">${b.meter.replace('/', '<br>')}</span>` : ''}${chords}`
      + `${b.end && b.end > 2 ? `<span class="irl-times">×${b.end}</span>` : ''}</div>`;
  }).join('');
}

/** "C", "Am" as the sidebar writes keys: "C", "A minor". */
export const keyName = (k: string): string => (k.endsWith('m') ? `${noteLbl(k.slice(0, -1))} minor` : noteLbl(k));

/** A song's line under its title: composer, key, style. */
export const songSub = (s: IRealSong): string => [s.composer, s.key && keyName(s.key), s.style].filter(Boolean).join(' · ');

export class IRealLibrary {
  private list: IRealPlaylist | null = null;
  private shown: number[] = []; // song indexes in the list as filtered
  private sel = -1;
  private text = ''; // the selected song as chart text, '' if it can't be read
  private readonly dlg = $<HTMLDialogElement>('irealDlg');

  /** Called when another playlist is loaded (the Changes card's Standards list follows it). */
  onChange: () => void = () => {};

  /** The playlist loaded, if any. */
  get playlist(): IRealPlaylist | null { return this.list; }

  /** Song `i` of the playlist as chart text, or null if it can't be read. */
  textOf(i: number): string | null {
    const song = this.list?.songs[i];
    if (!song) return null;
    try { return irealToChartText(song.music); } catch { return null; }
  }

  /** `onOpen`: the song picked, and its chart text. */
  constructor(private readonly onOpen: (song: IRealSong, text: string) => void) {
    try {
      const stored = localStorage.getItem(STORE);
      if (stored) this.list = parseIReal(stored);
    } catch { /* no storage: start empty */ }
    $<HTMLInputElement>('irlSearch').addEventListener('input', () => this.filter());
    $<HTMLInputElement>('irlSearch').addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        const at = this.shown.indexOf(this.sel) + (e.key === 'ArrowDown' ? 1 : -1);
        if (this.shown[at] !== undefined) this.select(this.shown[at], true);
      } else if (e.key === 'Enter') {
        e.preventDefault();
        if (!this.shown.includes(this.sel) && this.shown.length) this.select(this.shown[0], true);
        this.openSelected();
      }
    });
    $('irlList').addEventListener('click', (e) => {
      const li = (e.target as HTMLElement).closest<HTMLElement>('[data-i]');
      if (li) this.select(+li.dataset.i!);
    });
    $('irlList').addEventListener('dblclick', (e) => {
      if ((e.target as HTMLElement).closest('[data-i]')) this.openSelected();
    });
    this.dlg.addEventListener('paste', (e) => {
      const t = e.clipboardData?.getData('text') ?? '';
      if (/irealb(ook)?:\/\//.test(t)) { e.preventDefault(); this.load(t, 'the link pasted'); }
    });
    // iReal Pro's playlists: its page fetched (a phone can't copy an irealb:// link: tapping one opens iReal Pro), each
    // playlist on it a button
    $('irlMain').addEventListener('click', () => void this.showMain());
    $('irlMainList').addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-m]');
      const pl = b && this.main?.[+b.dataset.m!];
      if (pl && this.load(pl.link, pl.name) && FINE()) $<HTMLInputElement>('irlSearch').focus();
    });
    // dropped onto the dialog: an export file, or the link itself
    this.dlg.addEventListener('dragover', (e) => { e.preventDefault(); this.dlg.classList.add('irl-drop'); });
    this.dlg.addEventListener('dragleave', (e) => { if (e.target === this.dlg) this.dlg.classList.remove('irl-drop'); });
    this.dlg.addEventListener('drop', async (e) => {
      e.preventDefault();
      this.dlg.classList.remove('irl-drop');
      const dt = e.dataTransfer;
      const file = dt?.files?.[0];
      if (file) { this.load(await file.text(), file.name); return; }
      const t = dt?.getData('text/uri-list') || dt?.getData('text/plain') || '';
      if (t) this.load(t, 'what was dropped');
    });
    $('irlOpen').addEventListener('click', () => this.openSelected());
    $('irlClose').addEventListener('click', () => this.dlg.close());
  }

  get isOpen(): boolean { return this.dlg.open; }

  /** Open the dialog: on `text`'s playlist if it holds a link, else on the last one loaded. */
  open(text?: string): void {
    if (text) this.load(text, 'the link pasted');
    else this.render();
    if (!this.dlg.open) this.dlg.showModal();
    // the search, once there's a list to search, with a mouse (a finger: no keyboard popping up over the list)
    if (this.list && FINE()) $<HTMLInputElement>('irlSearch').focus(); else $('irlMain').focus({ preventScroll: true });
  }

  /** iReal Pro's main playlists, once fetched; and whether their row is up. */
  private main: IRealLinkInfo[] | null = null;
  private mainP: Promise<IRealLinkInfo[]> | null = null;
  /** Bumped by resetMain: a fetch from before it lands nowhere. */
  private mainGen = 0;

  /** Forget the main playlists (and any fetch of them under way), as on a page that hasn't asked yet. */
  resetMain(): void { this.mainGen++; this.main = null; this.mainP = null; this.mainState = 'idle'; }
  private mainWanted = false;
  /** Fetching the main playlists for the Standards list ('loading'), or that failed ('error'). */
  mainState: 'idle' | 'loading' | 'error' = 'idle';

  /** The main playlists' names and sizes: as fetched, else as kept from the last time. */
  get mainNames(): { name: string; count: number }[] {
    if (this.main) return this.main.map(({ name, count }) => ({ name, count }));
    try { return JSON.parse(localStorage.getItem(MAIN_STORE) ?? '[]') as { name: string; count: number }[]; } catch { return []; }
  }

  /** iReal Pro's main playlists, fetched once (one fetch at a time; a failure lets the next call try again). */
  fetchMain(): Promise<IRealLinkInfo[]> {
    if (this.main) return Promise.resolve(this.main);
    const gen = this.mainGen;
    this.mainP ??= mainPage().then((page) => {
      const found = irealLinks(page);
      if (!found.length) throw new Error('no playlists');
      if (gen === this.mainGen) {
        this.main = found;
        try { localStorage.setItem(MAIN_STORE, JSON.stringify(this.mainNames)); } catch { /* not kept */ }
      }
      return found;
    }).finally(() => { if (gen === this.mainGen) this.mainP = null; });
    return this.mainP;
  }

  /** One of the main playlists by name, fetched if need be, loaded. For the Standards list. */
  async loadMain(name: string): Promise<boolean> {
    this.mainState = 'loading';
    this.onChange();
    try {
      const pl = (await this.fetchMain()).find((p) => p.name === name);
      this.mainState = 'idle';
      return pl ? this.load(pl.link, pl.name) : (this.onChange(), false);
    } catch {
      this.mainState = 'error';
      this.onChange();
      return false;
    }
  }

  /** Jazz 1460 (the first main playlist if there's no Jazz), when no playlist is loaded yet. */
  async loadDefault(): Promise<void> {
    if (this.list || this.mainState === 'loading') return;
    const gen = this.mainGen;
    this.mainState = 'loading';
    this.onChange();
    try {
      const all = await this.fetchMain();
      if (gen !== this.mainGen) return; // reset meanwhile
      this.mainState = 'idle';
      const pl = all.find((p) => /^jazz/i.test(p.name)) ?? all[0];
      if (!this.list) this.load(pl.link, pl.name); // a playlist loaded meanwhile (pasted, picked) stays
      else this.onChange();
    } catch {
      if (gen !== this.mainGen) return;
      this.mainState = 'error';
      this.onChange();
    }
  }

  /** Each song's length in bars (repeats played out; 0: unreadable), for the playlist loaded; null while being counted. */
  bars(): Int16Array | null {
    const list = this.list;
    if (!list) return null;
    const done = this.counted.get(list);
    if (done) return done;
    if (this.counting !== list) this.countBars(list);
    return null;
  }
  private counted = new WeakMap<IRealPlaylist, Int16Array>();
  private counting: IRealPlaylist | null = null;
  /** The lengths counted a few songs at a time while the page is idle (a quarter second for Jazz 1460, all at once). */
  private countBars(list: IRealPlaylist): void {
    this.counting = list;
    const out = new Int16Array(list.songs.length);
    let i = 0;
    const idle = (f: () => void) => (typeof requestIdleCallback === 'function' ? requestIdleCallback(f, { timeout: 200 }) : setTimeout(f, 0));
    const step = () => {
      if (this.counting !== list) return; // another playlist since
      const until = performance.now() + 8;
      for (; i < out.length && performance.now() < until; i++) {
        try { out[i] = parseChartText(irealToChartText(list.songs[i].music)).bars.length; } catch { out[i] = 0; }
      }
      if (i < out.length) { idle(step); return; }
      this.counted.set(list, out);
      this.counting = null;
      if (this.list === list) this.onChange();
    };
    idle(step);
  }

  private async showMain(): Promise<void> {
    this.mainWanted = true;
    $('irlErr').hidden = true;
    const row = $('irlMainRow'), msg = $('irlMainMsg'), list = $('irlMainList');
    row.hidden = false;
    if (!this.main) {
      msg.textContent = 'Getting the playlists from irealpro.com…';
      list.innerHTML = '';
      try { await this.fetchMain(); } catch { /* offline, or a browser refusing the page: said below */ }
      if (!this.main) {
        msg.textContent = '';
        row.hidden = true;
        this.mainWanted = false;
        this.error(navigator.onLine === false ? 'No connection: the playlists come from irealpro.com.'
          : 'Couldn\'t get the playlists from irealpro.com just now. Try again in a moment.');
        return;
      }
    }
    msg.textContent = 'Pick a playlist:';
    list.innerHTML = this.main.map((p, i) => `<button type="button" data-m="${i}"><span class="irl-title">${esc(p.name)}</span><span class="irl-sub">${p.count} songs</span></button>`).join('');
  }

  private error(msg: string): void {
    const err = $('irlErr');
    err.textContent = msg;
    err.hidden = false;
  }

  /** Read a playlist from text (a link, or an export file around one) and keep it for next time. */
  load(text: string, from: string): boolean {
    const list = parseIReal(text);
    const err = $('irlErr');
    if (!list) {
      this.error(`No iReal Pro songs in ${from}. Pick one of iReal Pro's playlists.`);
      return false;
    }
    err.hidden = true;
    this.mainWanted = false;
    this.list = list;
    try {
      localStorage.setItem(STORE, /irealb(?:ook)?:\/\/[^"'\s<>\\{}]+/.exec(text)![0]);
    } catch { /* too big to keep: it's still here until the page reloads */ }
    $<HTMLInputElement>('irlSearch').value = '';
    this.sel = -1;
    this.render();
    this.onChange();
    return true;
  }

  private render(): void {
    const has = !!this.list;
    $('irlName').textContent = this.list?.name ?? 'iReal Pro songs';
    $('irlBody').hidden = !has;
    $('irlEmpty').hidden = has;
    $('irlMainRow').hidden = !this.mainWanted;
    this.filter();
  }

  private filter(): void {
    const songs = this.list?.songs ?? [];
    const words = $<HTMLInputElement>('irlSearch').value.toLowerCase().split(/\s+/).filter(Boolean);
    this.shown = songs.map((_s, i) => i).filter((i) => {
      const s = songs[i];
      const hay = `${s.title} ${s.composer} ${s.style}`.toLowerCase();
      return words.every((w) => hay.includes(w));
    });
    $('irlCount').textContent = songs.length ? (words.length ? `${this.shown.length} of ${songs.length} songs` : `${songs.length} songs`) : '';
    $('irlList').innerHTML = this.shown.map((i) => {
      const s = songs[i];
      return `<li data-i="${i}" role="option"><span class="irl-title">${esc(s.title)}</span>`
        + `<span class="irl-sub">${esc(songSub(s))}</span></li>`;
    }).join('');
    this.select(this.shown.includes(this.sel) ? this.sel : -1);
  }

  private select(i: number, scroll = false): void {
    this.sel = i;
    for (const li of $('irlList').querySelectorAll<HTMLElement>('[data-i]')) {
      const on = +li.dataset.i! === i;
      li.classList.toggle('on', on);
      li.setAttribute('aria-selected', String(on));
      if (on && scroll) li.scrollIntoView({ block: 'nearest' });
    }
    const song = this.list?.songs[i];
    $<HTMLButtonElement>('irlOpen').disabled = true;
    if (!song) {
      this.text = '';
      $('irlMeta').innerHTML = '';
      $('irlSheet').innerHTML = this.shown.length ? '<p class="help irl-pick">Pick a song to see its chart.</p>' : '';
      $('irlText').textContent = '';
      return;
    }
    $('irlMeta').innerHTML = `<h3>${esc(song.title)}</h3><span class="help">${esc([song.composer, song.key && `in ${keyName(song.key)}`, song.style, song.bpm ? `${song.bpm} bpm` : ''].filter(Boolean).join(' · '))}</span>`;
    try {
      this.text = irealToChartText(song.music);
      $('irlSheet').innerHTML = sheetHtml(this.text);
      $('irlText').textContent = this.text;
      $<HTMLButtonElement>('irlOpen').disabled = false;
    } catch (e) {
      this.text = '';
      $('irlSheet').innerHTML = `<p class="err">Can't read this chart: ${esc((e as Error).message)}</p>`;
      $('irlText').textContent = song.music;
    }
  }

  private openSelected(): void {
    const song = this.list?.songs[this.sel];
    if (!song || !this.text) return;
    this.dlg.close();
    this.onOpen(song, this.text);
  }
}
