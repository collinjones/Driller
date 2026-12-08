// Quick setup (it configures, it doesn't start): a three-page dialog (what to Practice · the changes · options). Every control in it mirrors a
// sidebar control: picking a value sets the sidebar control and fires its own event, so the app saves and
// reacts exactly as if the sidebar had been used. Nothing here stores settings itself.
import { runsOn, type Settings } from './settings';
import { handHandles, handZones } from './handsZones';
import { KeyboardView } from './keyboardView';
import { artComping, artFeel, artHands, artLines, artRuns, artSolo, artTogether, artRange, artSpan, artSplit, artStopGo, artSuggest, artTargets, artTiming, artWalking } from './wizardArt';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const PAGES = 3;

/** Shown when its sidebar row is: the app already hides what doesn't apply (by tab, sub-tab, range preset). */
const rowShown = (id: string) => { const el = $(id); return !el.hidden && el.style.display !== 'none'; };

export class SetupWizard {
  private page = 0;
  private readonly dlg = $<HTMLDialogElement>('wizard');
  private readonly syncs: (() => void)[] = [];

  constructor(private readonly settings: Settings, private readonly hooks: { beforeOpen(): void; finish(): void }) {
    this.wire();
  }

  open(): void {
    this.hooks.beforeOpen();
    this.go(0);
    this.dlg.showModal();
  }

  /** Done or Finish: settings are already applied; the player starts when ready (Start or Space). */
  private finish(): void {
    this.dlg.close();
    this.hooks.finish();
  }

  private go(page: number): void {
    this.page = Math.max(0, Math.min(PAGES - 1, page));
    this.dlg.querySelectorAll<HTMLElement>('.wiz-page').forEach((p, i) => { p.hidden = i !== this.page; });
    this.dlg.querySelectorAll<HTMLElement>('.wiz-steps li').forEach((li, i) => {
      li.classList.toggle('on', i === this.page);
      li.classList.toggle('done', i < this.page);
    });
    $('wizBack').style.visibility = this.page === 0 ? 'hidden' : '';
    const last = this.page === PAGES - 1;
    $('wizNext').textContent = last ? 'Finish' : 'Next';
    $('wizDone').hidden = last; // Finish does the same there
    this.refresh();
  }

  /** Read every mirrored control back from the sidebar (options, value, shown, disabled) and redraw the pictures. */
  private refresh(): void {
    for (const f of this.syncs) f();
  }

  // ---------------------------------------------------------------- mirrors
  /** A select that mirrors a sidebar select: same options and value; a pick fires the sidebar's input event. */
  private mirrorSelect(wizId: string, srcId: string): void {
    const el = $<HTMLSelectElement>(wizId);
    el.addEventListener('input', () => {
      const src = $<HTMLSelectElement>(srcId);
      src.value = el.value;
      src.dispatchEvent(new Event('input'));
      this.refresh();
    });
    this.syncs.push(() => {
      const src = $<HTMLSelectElement>(srcId);
      if (el.innerHTML !== src.innerHTML) el.innerHTML = src.innerHTML;
      el.value = src.value;
      el.disabled = src.disabled;
    });
  }

  private mirrorRange(wizId: string, srcId: string, label: (v: string) => string): void {
    const el = $<HTMLInputElement>(wizId);
    const val = $(wizId + 'Val');
    const src = $<HTMLInputElement>(srcId);
    Object.assign(el, { min: src.min, max: src.max, step: src.step });
    el.addEventListener('input', () => {
      src.value = el.value;
      src.dispatchEvent(new Event('input'));
      this.refresh();
    });
    this.syncs.push(() => { el.value = src.value; val.textContent = label(src.value); });
  }

  private mirrorCheck(wizId: string, srcId: string): void {
    const el = $<HTMLInputElement>(wizId);
    const src = $<HTMLInputElement>(srcId);
    el.addEventListener('change', () => {
      src.checked = el.checked;
      src.dispatchEvent(new Event('change'));
      this.refresh();
    });
    this.syncs.push(() => { el.checked = src.checked; el.disabled = src.disabled; });
  }

  /** Buttons with data-v standing in for a sidebar select's options (choruses, feel). */
  private mirrorChoice(groupId: string, srcId: string): void {
    const group = $(groupId);
    const src = $<HTMLSelectElement>(srcId);
    group.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-v]');
      if (!b) return;
      src.value = b.dataset.v!;
      src.dispatchEvent(new Event('input'));
      this.refresh();
    });
    this.syncs.push(() => {
      for (const b of group.querySelectorAll<HTMLElement>('[data-v]')) b.setAttribute('aria-pressed', String(b.dataset.v === src.value));
    });
  }

  /** Cards that press a sidebar tab (Lines / Comping, Left hand / Two hands): the tab's own handler does the rest. */
  private mirrorTabs(groupId: string, tabs: Record<string, string>): void {
    const group = $(groupId);
    group.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-v]');
      if (!b) return;
      $(tabs[b.dataset.v!]).click();
      this.refresh();
    });
    this.syncs.push(() => {
      for (const b of group.querySelectorAll<HTMLElement>('[data-v]')) b.setAttribute('aria-pressed', $(tabs[b.dataset.v!]).getAttribute('aria-selected') ?? 'false');
    });
  }

  /** A wizard row shown only while its sidebar row is (rows carry data-row = the sidebar row's id). */
  private followRows(): void {
    this.syncs.push(() => {
      for (const r of this.dlg.querySelectorAll<HTMLElement>('[data-row]')) r.hidden = !rowShown(r.dataset.row!);
    });
  }

  /** Pictures that show the current value. */
  private art(id: string, draw: () => string): void {
    const el = $(id);
    this.syncs.push(() => { const html = draw(); if (el.innerHTML !== html) el.innerHTML = html; });
  }

  // ---------------------------------------------------------------- wiring
  private wire(): void {
    const s = this.settings;
    // A press on the backdrop (outside the dialog's box) closes it.
    this.dlg.addEventListener('pointerdown', (e) => {
      if (e.target !== this.dlg) return;
      const r = this.dlg.getBoundingClientRect();
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) this.dlg.close();
    });
    // page 1: what
    $('wizArtLines').innerHTML = artLines();
    $('wizArtComping').innerHTML = artComping();
    $('wizArtTogether').innerHTML = artTogether();
    $('wizArtLeft').innerHTML = artHands('left');
    $('wizArtWide').innerHTML = artHands('wide');
    $('wizArtTargets').innerHTML = artLines();
    $('wizArtRuns').innerHTML = artRuns();
    $('wizArtSolo').innerHTML = artSolo();
    this.mirrorTabs('wizMode', { lines: 'tabLines', comping: 'tabComping', together: 'tabTogether' });
    this.mirrorTabs('wizHands', { left: 'handLeft', wide: 'handWide' });
    this.mirrorTabs('wizLineKind', { targets: 'lineTargets', runs: 'lineRuns', solo: 'lineSolo' });
    this.syncs.push(() => { $('wizLineBox').hidden = s.mode !== 'lines' && s.mode !== 'together'; }); // Together has the same sub-tabs, for the right hand
    this.syncs.push(() => { $('wizHandsBox').hidden = s.mode !== 'comping'; $('wizCompLevel').hidden = s.mode !== 'comping'; });
    this.mirrorChoice('wizCompLevel', 'compLevel');
    this.mirrorSelect('wizExercise', 'exercise');
    this.syncs.push(() => { $('wizExDesc').textContent = $('exDesc').textContent; });
    this.mirrorChoice('wizLhLevel', 'lhLevel');
    this.mirrorSelect('wizTogetherLh', 'togetherLh');
    this.syncs.push(() => {
      $('wizLhBox').hidden = s.mode !== 'together';
      $('wizDrillHead').textContent = s.mode === 'together' ? 'Right hand' : 'Drill';
    });

    // page 2: the changes
    this.mirrorSelect('wizPreset', 'preset');
    this.mirrorSelect('wizWritten', 'writtenKey');
    this.mirrorSelect('wizKey', 'key');
    const text = $<HTMLTextAreaElement>('wizChartText');
    text.addEventListener('input', () => {
      const src = $<HTMLTextAreaElement>('chartText');
      src.value = text.value;
      src.dispatchEvent(new Event('input'));
      this.refresh();
    });
    this.syncs.push(() => {
      $('wizChartBox').hidden = s.preset !== 'custom';
      if (document.activeElement !== text) text.value = $<HTMLTextAreaElement>('chartText').value;
      $('wizChartErr').textContent = $('chartErr').textContent;
    });
    this.mirrorRange('wizTempo', 'tempo', (v) => v + ' bpm');
    for (const b of $('wizFeel').querySelectorAll<HTMLElement>('[data-v]')) b.querySelector('.art')!.innerHTML = artFeel(b.dataset.v!);
    this.mirrorChoice('wizFeel', 'feel');
    this.mirrorChoice('wizChoruses', 'choruses');

    // page 3: options
    this.mirrorRange('wizTol', 'tol', (v) => '±' + v + ' ms');
    this.mirrorSelect('wizSplit', 'split');
    this.mirrorSelect('wizCompRange', 'compRange');
    this.mirrorSelect('wizCompLo', 'compLo');
    this.mirrorSelect('wizCompHi', 'compHi');
    this.mirrorSelect('wizHandSpan', 'handSpan');
    this.mirrorCheck('wizHints', 'hints');
    this.mirrorSelect('wizSuggest', 'suggest');
    this.mirrorCheck('wizStopGo', 'stopGo');
    this.mirrorCheck('wizWalking', 'walking');
    this.syncs.push(() => { $('wizWalkingRow').classList.toggle('off', $<HTMLInputElement>('walking').disabled); });
    this.followRows();
    this.art('wizArtTol', () => artTiming(s.tol));
    this.art('wizArtSplit', () => artSplit(s.split));
    const kb = new KeyboardView($('wizKbd'));
    const move = (id: string, m: number) => {
      const src = $<HTMLSelectElement>(id);
      src.value = String(m);
      src.dispatchEvent(new Event('input'));
      this.refresh();
    };
    this.syncs.push(() => {
      if (!runsOn(s) && s.mode !== 'together') return;
      $('wizHandsTxt').textContent = s.mode === 'together' && !runsOn(s)
        ? 'Drag the handle, or press a key: your left hand (LH) voices the chords below the split; your right hand (RH) plays from it up.'
        : s.mode === 'together'
        ? 'Drag the handles, or press a key: your left hand (LH) voices the chords below the split; your right hand (RH) runs from it up to the top note, turning around at both ends.'
        : 'Drag the handles, or press a key: your right hand runs from the lower one up to the top note, turning around at both ends.';
      kb.showZones(handZones(s));
      kb.setHandles($<HTMLSelectElement>('runSplit').disabled ? null : handHandles(s), { move });
    });
    this.art('wizArtRange', () => (s.compHands === 'wide' ? artRange(s.wideLo, s.wideHi) : artRange(s.compLo, s.compHi)));
    this.art('wizArtSpan', () => artSpan(s.handSpan));
    this.art('wizArtHints', () => artTargets(s.mode === 'comping'));
    this.art('wizArtSuggest', () => artSuggest(s.suggest));
    $('wizArtStopGo').innerHTML = artStopGo();
    this.art('wizArtWalking', () => artWalking(s.walking));

    // navigation
    $('wizBack').addEventListener('click', () => this.go(this.page - 1));
    $('wizNext').addEventListener('click', () => {
      if (this.page < PAGES - 1) this.go(this.page + 1); else this.finish();
    });
    $('wizDone').addEventListener('click', () => this.finish());
    this.dlg.querySelectorAll<HTMLElement>('.wiz-steps li').forEach((li, i) => li.addEventListener('click', () => this.go(i)));
  }
}
