// Lines · Licks: the sidebar's panel. One search box for everything (core/lickSearch: patterns, players, tunes,
// instruments, eras, tempos, lengths, where it lands, vocabulary), suggesting as it's typed; what's picked shows as
// chips, each with its ×; the chord patterns as chips with how many licks each has under the filters set; More filters
// for the rest as buttons; then the list (a row opens its lick as the chart: `open`; its ▶ hears it as played: `hear`).
// The licks are found once, when the bars have loaded (core/lickBook).
import { everyLick, filterLicks, findLicks, LANDINGS, LICK_CATEGORIES, LICK_GROUPS, LICK_SORTS, lickCategory, type Lick, type LickFilter, type LickSort } from '../core/lickBook';
import { applyFacet, dropFacet, facetsOf, interpret, KIND_NAMES, searchIndex, suggest, type Facet, type SearchEntry, type Suggestion } from '../core/lickSearch';
import { DEVICES } from '../core/licks';
import { WORDS, type StitchBank, type Word } from '../core/stitch';
import { ERAS, eraName, instrumentName, TEMPO_BANDS, unitsChartText, type WjdSolo } from '../core/wjdSolos';
import { pretty } from './format';
import { fillIcons } from './icons';
import type { Settings } from './settings';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
const wordName = (w: Word) => DEVICES.find((d) => d.id === w)!.name;
const wordTip = (w: Word) => DEVICES.find((d) => d.id === w)!.tip;
const X = '<svg viewBox="0 0 12 12" width="9" height="9" aria-hidden="true"><path d="M2.5 2.5l7 7M9.5 2.5l-7 7"/></svg>';

/** Rows drawn at first; "More" draws as many again. */
export const PAGE = 60;
/** Players shown before "more". */
export const TOP_PLAYERS = 10;

/** The players of these licks, most licks first (then by name), each with how many. */
export function playerCounts(licks: readonly Lick[], solos: readonly WjdSolo[]): [string, number][] {
  const n = new Map<string, number>();
  for (const l of licks) { const p = solos[l.solo].performer; n.set(p, (n.get(p) ?? 0) + 1); }
  return [...n].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}

/** The tempo bands' short names, for the buttons ("Ballad (under 100)" → "Ballad"). */
const tempoShort = (i: number) => TEMPO_BANDS[i][0].replace(/\s*\(.*\)$/, '');

/** A facet's value in words, as its chip and suggestion show it. */
export function facetLabel(f: Facet): string {
  switch (f.kind) {
    case 'cat': return lickCategory(f.value)?.name ?? f.value;
    case 'instrument': return instrumentName(f.value);
    case 'era': return eraName(f.value);
    case 'tempo': return TEMPO_BANDS[f.value]?.[0] ?? '';
    case 'bars': return f.value >= 3 ? '3+ bars' : `${f.value} bar${f.value > 1 ? 's' : ''}`;
    case 'landing': return f.value === 'R' ? 'the root' : f.value === 'other' ? 'another note' : `the ${f.value}`;
    case 'word': return wordName(f.value);
    default: return f.value;
  }
}

/** A lick's chords as one line: "Dm7 G7 | Cmaj7", the chart text's bar lines kept, its line breaks not. */
export function lickChords(bank: StitchBank, l: Lick): string {
  return pretty(unitsChartText(bank, l.unit, l.bars).replace(/\n/g, ' ').replace(/\|\s*\|/g, '|').replace(/^\|\s*|\s*\|$/g, ''));
}

/** A row of the list, pure: hear button, whose and what, then the chords, bars, tempo, landing and words. */
export function lickRowHtml(bank: StitchBank, solo: WjdSolo, l: Lick, i: number, on: boolean, hearing: boolean): string {
  const bits = [`${l.bars} bar${l.bars > 1 ? 's' : ''}`, `${Math.round(solo.tempo)} bpm`];
  if (l.lands) bits.push(`lands on the ${l.lands}`);
  const words = l.words.length ? `<span class="lick-words">${l.words.map((w) => esc(wordName(w))).join(' · ')}</span>` : '';
  return `<li data-l="${i}" role="option" aria-selected="${on}"${on ? ' class="on"' : ''}>`
    + `<button type="button" class="icon-btn lick-hear" data-hear="${i}" data-icon="play" aria-pressed="${hearing}" aria-label="Hear it as played" data-tip="Hear it as played, at your tempo"></button>`
    + `<span class="lick-text"><span class="irl-title"><button type="button" class="lick-who" data-player="${esc(solo.performer)}" data-tip="Only ${esc(solo.performer)}'s licks">${esc(solo.performer)}</button> · ${esc(solo.title)}</span>`
    + `<span class="lick-chords">${esc(lickChords(bank, l))}</span>`
    + `<span class="irl-sub">${esc(instrumentName(solo.instrument))} · ${esc(bits.join(' · '))}</span>${words}</span></li>`;
}

const sameFacet = (a: Facet, b: Facet) => a.kind === b.kind && a.value === b.value;
const facetKey = (f: Facet) => `${f.kind}:${f.value}`;

export class LickPanel {
  private all: Map<string, Lick[]> | null = null;
  private every: Lick[] = [];
  private index: SearchEntry[] = [];
  private shownList: Lick[] = [];
  private limit = PAGE;
  private hearingId: string | null = null;
  private locked = false;
  private drawn = '';
  /** The suggestions shown under the box, and the one Enter takes (-1: none). */
  private sugg: { facets: Facet[]; label: string; count: number }[] = [];
  private hi = -1;
  /** Every player shown, not only the top ones (and the box to find one). */
  private allPlayers = false;

  constructor(private readonly s: Settings, private readonly h: {
    bank(): StitchBank | null;
    solos(): readonly WjdSolo[];
    load(): Promise<StitchBank>;
    save(): void;
    open(l: Lick): void;
    hear(l: Lick): void;
    /** The lick the chart is now: its solo's key, first bar and length (null: the chart isn't a lick). */
    current(): { key: string; from: number; bars: number } | null;
  }) {}

  /** The licks shown, filtered and in order (empty till the bars load). */
  list(): Lick[] { return this.shownList; }

  /** A pattern's licks ('': every pattern's, each once). */
  private pool(cat: string): Lick[] {
    return !this.all ? [] : cat ? this.all.get(cat) ?? [] : this.every;
  }

  /** The licks a filter and pattern leave (the box's text not counted). */
  private count(f: LickFilter, cat: string): number {
    return filterLicks(this.pool(cat), this.h.solos(), f, 'shared', TEMPO_BANDS).length;
  }

  /** Set the filter and pattern, start the list from the top. */
  private set(next: { filter: LickFilter; cat: string }): void {
    this.s.lickFilter = next.filter;
    this.s.lickCat = next.cat;
    this.limit = PAGE;
    this.h.save();
    this.show();
    $('lickList').scrollTop = 0;
  }

  private toggle(x: Facet): void {
    const s = this.s, on = facetsOf(s.lickFilter, s.lickCat).some((f) => sameFacet(f, x));
    this.set(on ? dropFacet(s.lickFilter, s.lickCat, x) : applyFacet(s.lickFilter, s.lickCat, x));
  }

  init(): void {
    const s = this.s;
    // the patterns, as chips by group ('' every pattern)
    $('lickCats').innerHTML = `<div class="chips-row"><button type="button" data-cat="" class="lick-all" data-tip="Every pattern at once: each lick once">All patterns <small></small></button></div>`
      + LICK_GROUPS.map((g) => `<div class="chips-row"><span class="chips-h">${esc(g)}</span>${LICK_CATEGORIES.filter((c) => c.group === g).map((c) =>
        `<button type="button" data-cat="${c.id}" data-tip="${esc(pretty(c.shows))}: ${esc(c.tip)}">${esc(c.name)} <small></small></button>`).join('')}</div>`).join('');
    $('lickCats').addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-cat]');
      if (!b) return;
      b.blur();
      this.set({ filter: s.lickFilter, cat: b.dataset.cat === s.lickCat ? '' : b.dataset.cat! });
    });
    // More filters: each a button that sets or clears its facet
    const btn = (f: Facet, label: string, tip: string) => `<button type="button" data-f='${esc(JSON.stringify(f))}' data-tip="${esc(tip)}">${esc(label)}</button>`;
    $('lickMoreBody').innerHTML = `<div class="chips-row"><span class="chips-h">Lands on</span>${LANDINGS.map((l) =>
      btn({ kind: 'landing', value: l }, l === 'other' ? 'Other' : l === 'R' ? 'Root' : l, `The first note as the last chord arrives is ${facetLabel({ kind: 'landing', value: l })} (an eighth early counts). Cadences only`)).join('')}</div>`
      + `<div class="chips-row"><span class="chips-h">Has</span>${WORDS.map((w) => btn({ kind: 'word', value: w }, wordName(w), wordTip(w))).join('')}</div>`
      + `<div class="chips-row"><span class="chips-h">Tempo of the record</span>${TEMPO_BANDS.map((b, i) => btn({ kind: 'tempo', value: i }, tempoShort(i), b[0])).join('')}</div>`
      + `<div class="chips-row"><span class="chips-h">Length</span>${[1, 2, 3].map((b) => btn({ kind: 'bars', value: b }, facetLabel({ kind: 'bars', value: b }), `Licks ${facetLabel({ kind: 'bars', value: b })} long`)).join('')}</div>`
      + `<div class="chips-row"><span class="chips-h">Era</span>${ERAS.map((e) => btn({ kind: 'era', value: e }, eraName(e), `Solos from the ${eraName(e)} era`)).join('')}</div>`;
    $('lickMoreBody').addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-f]');
      if (!b) return;
      b.blur();
      this.toggle(JSON.parse(b.dataset.f!) as Facet);
    });
    // the chips of what's set: × takes one away; Clear all, everything
    $('lickActive').addEventListener('click', (e) => {
      const t = e.target as HTMLElement;
      if (t.closest('[data-clear]')) { $<HTMLInputElement>('lickSearch').value = ''; this.set({ filter: {}, cat: '' }); return; }
      const b = t.closest<HTMLButtonElement>('button[data-x]');
      if (b) this.set(dropFacet(s.lickFilter, s.lickCat, JSON.parse(b.dataset.x!) as Facet));
    });
    // the players: a chip each (most licks first), a click picks or drops one; "more" shows them all, with a box to find one
    $('lickPlayerChips').addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button');
      if (!b) return;
      b.blur();
      if (b.dataset.allp !== undefined) {
        this.allPlayers = !this.allPlayers;
        if (!this.allPlayers) $<HTMLInputElement>('lickPlayerFind').value = '';
        this.show();
        if (this.allPlayers) $('lickPlayerFind').focus();
        return;
      }
      const p = b.dataset.p!;
      this.set(s.lickFilter.performer === p ? dropFacet(s.lickFilter, s.lickCat, { kind: 'performer', value: p }) : applyFacet(s.lickFilter, s.lickCat, { kind: 'performer', value: p }));
    });
    $('lickPlayerFind').addEventListener('input', () => this.show());
    $('lickPlayerFind').addEventListener('keydown', (e) => {
      if (e.key === 'Escape') { this.allPlayers = false; $<HTMLInputElement>('lickPlayerFind').value = ''; this.show(); }
      if (e.key === 'Enter') { e.preventDefault(); $('lickPlayerChips').querySelector<HTMLButtonElement>('button[data-p]')?.click(); }
    });
    const sort = $<HTMLSelectElement>('lickSort');
    sort.innerHTML = LICK_SORTS.map(([v, label]) => `<option value="${v}">${esc(label)}</option>`).join('');
    sort.addEventListener('change', () => { s.lickSort = sort.value as LickSort; this.limit = PAGE; this.h.save(); this.show(); });
    this.initSearch();
    $('lickList').addEventListener('click', (e) => {
      const t = e.target as HTMLElement;
      const hear = t.closest<HTMLElement>('[data-hear]');
      if (hear) { hear.blur(); const l = this.shownList[+hear.dataset.hear!]; if (l) this.h.hear(l); return; }
      if (t.closest('[data-more]')) { this.limit += PAGE; this.show(); return; }
      const who = t.closest<HTMLElement>('[data-player]');
      if (who) { who.blur(); this.set(applyFacet(s.lickFilter, s.lickCat, { kind: 'performer', value: who.dataset.player! })); return; }
      const li = t.closest<HTMLElement>('li[data-l]');
      if (!li || this.locked) return;
      const l = this.shownList[+li.dataset.l!];
      if (l) this.h.open(l);
    });
  }

  /** The box: suggestions as it's typed (arrows move, Enter takes one, Esc closes), Backspace when empty takes the last chip away. */
  private initSearch(): void {
    const box = $<HTMLInputElement>('lickSearch'), ul = $('lickSuggest');
    box.addEventListener('input', () => { this.limit = PAGE; this.suggestFor(box.value); this.show(); });
    box.addEventListener('focus', () => this.suggestFor(box.value));
    box.addEventListener('blur', () => setTimeout(() => this.closeSuggest(), 150)); // a click on one lands first
    box.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        if (!this.sugg.length) return;
        e.preventDefault();
        this.hi = (this.hi + (e.key === 'ArrowDown' ? 1 : -1) + this.sugg.length) % this.sugg.length;
        this.drawSuggest();
      } else if (e.key === 'Enter') {
        e.preventDefault();
        if (this.hi >= 0 && this.sugg[this.hi]) this.take(this.sugg[this.hi].facets);
        else this.closeSuggest(); // nothing to take: the words stay, searching players and tunes
      } else if (e.key === 'Escape') {
        if (!ul.hidden) { e.preventDefault(); this.closeSuggest(); }
      } else if (e.key === 'Backspace' && !box.value) {
        const fs = facetsOf(this.s.lickFilter, this.s.lickCat);
        if (fs.length) this.set(dropFacet(this.s.lickFilter, this.s.lickCat, fs[fs.length - 1]));
      }
    });
    ul.addEventListener('pointerdown', (e) => e.preventDefault()); // keep the box's focus
    ul.addEventListener('click', (e) => {
      const li = (e.target as HTMLElement).closest<HTMLElement>('li[data-s]');
      if (li) this.take(this.sugg[+li.dataset.s!].facets);
    });
  }

  /** Suggestions picked: their facets set, the box emptied, ready for the next. */
  private take(facets: Facet[]): void {
    let st = { filter: this.s.lickFilter, cat: this.s.lickCat };
    for (const f of facets) st = applyFacet(st.filter, st.cat, f);
    $<HTMLInputElement>('lickSearch').value = '';
    this.closeSuggest();
    this.set(st);
  }

  private closeSuggest(): void {
    this.sugg = [];
    this.hi = -1;
    $('lickSuggest').hidden = true;
    $('lickSearch').setAttribute('aria-expanded', 'false');
  }

  /** What the words typed could mean: the whole query read into several facets first (when it names more than one), then each match. */
  private suggestFor(q: string): void {
    if (!this.all || !q.trim()) { this.closeSuggest(); return; }
    const s = this.s, cur = facetsOf(s.lickFilter, s.lickCat);
    const with_ = (fs: Facet[]) => { let st = { filter: s.lickFilter, cat: s.lickCat }; for (const f of fs) st = applyFacet(st.filter, st.cat, f); return this.count(st.filter, st.cat); };
    const out: typeof this.sugg = [];
    const read = interpret(this.index, q);
    const fresh = read.facets.filter((f) => !cur.some((c) => sameFacet(c, f)));
    if (fresh.length > 1) {
      out.push({ facets: fresh, label: fresh.map((f) => `<b>${esc(KIND_NAMES[f.kind])}</b> ${esc(facetLabel(f))}`).join(' + '), count: with_(fresh) });
    }
    const seen = new Set(out.flatMap((x) => x.facets.length === 1 ? [facetKey(x.facets[0])] : []));
    for (const x of suggest(this.index, q, (f) => (cur.some((c) => sameFacet(c, f)) ? 0 : with_([f])), 8) as Suggestion[]) {
      if (seen.has(facetKey(x.facet)) || cur.some((c) => sameFacet(c, x.facet))) continue;
      out.push({ facets: [x.facet], label: `<b>${esc(KIND_NAMES[x.facet.kind])}</b> ${esc(facetLabel(x.facet))}`, count: x.count });
    }
    this.sugg = out.slice(0, 8);
    this.hi = this.sugg.length ? 0 : -1;
    this.drawSuggest();
  }

  private drawSuggest(): void {
    const ul = $('lickSuggest');
    ul.hidden = !this.sugg.length;
    $('lickSearch').setAttribute('aria-expanded', String(!ul.hidden));
    ul.innerHTML = this.sugg.map((x, i) => `<li data-s="${i}" role="option" aria-selected="${i === this.hi}"${i === this.hi ? ' class="hi"' : ''}>`
      + `<span class="ls-what">${x.label}</span><span class="ls-n">${x.count}</span></li>`).join('')
      + (this.sugg.length ? '<li class="ls-hint" role="presentation">↑↓ to choose · Enter to add · Esc to close</li>' : '');
  }

  /** Playing: the list can still be heard, not opened. */
  lock(on: boolean): void {
    this.locked = on;
    $('lickList').classList.toggle('locked', on);
  }

  /** The lick being heard (its row's button down), or none. */
  setHearing(l: Lick | null): void {
    this.hearingId = l ? `${l.unit}:${l.bars}` : null;
    for (const b of document.querySelectorAll<HTMLElement>('#lickList [data-hear]')) {
      const x = this.shownList[+b.dataset.hear!];
      b.setAttribute('aria-pressed', String(!!x && `${x.unit}:${x.bars}` === this.hearingId));
    }
  }

  show(): void {
    if ($('licksBox').hidden) return;
    const s = this.s, f = s.lickFilter;
    const ul = $('lickList');
    const bank = this.h.bank();
    if (!bank) {
      this.drawn = '';
      ul.innerHTML = '<li class="sp-none" role="presentation">Loading the licks…</li>';
      this.h.load().then(() => this.show()).catch((e: Error) => { ul.innerHTML = `<li class="sp-none" role="presentation">${esc(e.message)}</li>`; });
      return;
    }
    const solos = this.h.solos();
    if (!this.all) {
      this.all = findLicks(bank, solos);
      this.every = everyLick(this.all);
      this.index = searchIndex(solos, {
        words: WORDS.map((w) => [w, wordName(w)] as const), eras: ERAS.map((e) => [e, eraName(e)] as const),
        tempos: TEMPO_BANDS.map(([l]) => l), instrument: instrumentName,
      });
    }
    const cat = lickCategory(s.lickCat);
    // the chips of what's set
    const set = facetsOf(f, s.lickCat);
    $('lickActive').innerHTML = set.map((x) => `<span class="lick-chip k-${x.kind}"><small>${esc(KIND_NAMES[x.kind])}</small> ${esc(facetLabel(x))}`
      + `<button type="button" data-x='${esc(JSON.stringify(x))}' aria-label="Take away ${esc(facetLabel(x))}">${X}</button></span>`).join('')
      + (set.length > 1 ? '<button type="button" class="lick-clear" data-clear>Clear all</button>' : '');
    $('lickActive').hidden = !set.length;
    // the patterns, each with how many licks it has under the other filters
    for (const b of $('lickCats').querySelectorAll<HTMLButtonElement>('button[data-cat]')) {
      const n = this.count(f, b.dataset.cat!);
      b.setAttribute('aria-pressed', String(b.dataset.cat === s.lickCat));
      b.querySelector('small')!.textContent = String(n);
      b.classList.toggle('none', !n);
    }
    $('lickShows').textContent = cat ? `${pretty(cat.shows)}: ${cat.tip}` : 'Every pattern: pick one to narrow it down, or search.';
    // the players of the licks the other filters leave, the one picked first and pressed
    const players = playerCounts(filterLicks(this.pool(s.lickCat), solos, { ...f, performer: undefined }, 'shared', TEMPO_BANDS), solos);
    const find = $<HTMLInputElement>('lickPlayerFind');
    find.hidden = !this.allPlayers;
    const fw = find.value.toLowerCase().split(/\s+/).filter(Boolean);
    let shownP = this.allPlayers ? players.filter(([p]) => fw.every((w) => p.toLowerCase().includes(w))) : players.slice(0, TOP_PLAYERS);
    if (f.performer && !shownP.some(([p]) => p === f.performer)) shownP = [[f.performer, players.find(([p]) => p === f.performer)?.[1] ?? 0], ...shownP];
    const pHtml = shownP.map(([p, n]) => `<button type="button" data-p="${esc(p)}" aria-pressed="${p === f.performer}"${n ? '' : ' class="none"'}>${esc(p)} <small>${n}</small></button>`).join('')
      + (players.length > TOP_PLAYERS ? `<button type="button" class="lick-allp" data-allp>${this.allPlayers ? 'Fewer' : `+ ${players.length - TOP_PLAYERS} more`}</button>` : '')
      + (!shownP.length ? '<span class="lick-nop">No player matches</span>' : '');
    if ($('lickPlayerChips').innerHTML !== pHtml) $('lickPlayerChips').innerHTML = pHtml;
    // More filters: the ones set pressed; Lands on only means something over a cadence
    const on = new Set(set.map(facetKey));
    for (const b of $('lickMoreBody').querySelectorAll<HTMLButtonElement>('button[data-f]')) {
      const x = JSON.parse(b.dataset.f!) as Facet;
      b.setAttribute('aria-pressed', String(on.has(facetKey(x))));
      b.disabled = x.kind === 'landing' && !!cat && !cat.arrives;
    }
    const nMore = set.filter((x) => x.kind !== 'cat' && x.kind !== 'performer' && x.kind !== 'title' && x.kind !== 'instrument').length;
    $('lickMoreN').textContent = nMore ? String(nMore) : '';
    $<HTMLSelectElement>('lickSort').value = s.lickSort;
    // the list: the box's words search players and tunes, unless they find nothing (then they're only for the suggestions)
    const pool = this.pool(s.lickCat);
    const base = filterLicks(pool, solos, f, s.lickSort, TEMPO_BANDS);
    const text = $<HTMLInputElement>('lickSearch').value.trim();
    const typed = text ? filterLicks(base, solos, { search: text }, s.lickSort, TEMPO_BANDS) : base;
    this.shownList = typed.length || !text ? typed : base;
    const cur = this.h.current();
    const isCur = (l: Lick) => !!cur && solos[l.solo].key === cur.key && l.from === cur.from && l.bars === cur.bars;
    const n = this.shownList.length;
    $('lickCount').textContent = n === pool.length ? `${n} licks` : `${n} of ${pool.length} licks`;
    const rows = this.shownList.slice(0, this.limit).map((l, i) => lickRowHtml(bank, solos[l.solo], l, i, isCur(l), `${l.unit}:${l.bars}` === this.hearingId));
    const more = n > this.limit ? `<li class="sp-none lick-more" role="presentation"><button type="button" class="pick-btn" data-more>${Math.min(PAGE, n - this.limit)} more</button></li>` : '';
    const html = (rows.length ? rows.join('') : '<li class="sp-none" role="presentation">No licks match: take a filter away</li>') + more;
    if (html === this.drawn) return;
    this.drawn = html;
    ul.innerHTML = html;
    fillIcons(ul);
  }
}
