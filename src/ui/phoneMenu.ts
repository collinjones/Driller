// The header on a phone is one row: instrument, song, tempo, ⋯ and Start. The tools (mixer, lessons, setup,
// settings), the tuner and MIDI move into a sheet that rises from the bottom (the ⋯ button), and back into the header
// when the window widens. The nodes move, not copies: their own listeners, popovers and state go with them, and a
// popover opens inline in the sheet. The ⋯ button carries MIDI's light and the tuner's red dot.

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

/** Phone widths: the same breakpoint as the one-row header in styles.css. */
export const PHONE = '(max-width: 600px)';

export function initPhoneMenu(): void {
  const btn = $('moreBtn'), sheet = $('moreSheet'), body = $('moreBody');
  const tuner = document.querySelector<HTMLElement>('header > .tuner-wrap')!;
  const items = [document.querySelector<HTMLElement>('header > .hdr-tools')!, tuner, $('midiStatus')];
  // each item's place in the header, kept by a marker so it goes back exactly there
  const marks = items.map((el) => { const m = document.createComment('phone menu'); el.before(m); return m; });

  const close = (): void => {
    if (sheet.hidden) return;
    sheet.hidden = true;
    btn.setAttribute('aria-expanded', 'false');
    document.dispatchEvent(new Event('pointerdown')); // and the mixer or tuner open in it, as a press elsewhere would
    document.body.classList.remove('more-open');
  };
  const open = (): void => {
    sheet.hidden = false;
    btn.setAttribute('aria-expanded', 'true');
    document.body.classList.add('more-open');
  };
  btn.addEventListener('click', () => { if (sheet.hidden) open(); else close(); btn.blur(); });
  $('moreScrim').addEventListener('click', close);
  // a press in the sheet isn't a press elsewhere: the mixer or tuner open in it stays open (and the rows under it put)
  sheet.querySelector('.more-panel')!.addEventListener('pointerdown', (e) => e.stopPropagation());
  $('moreClose').addEventListener('click', close);
  window.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });
  // a button that opens a dialog closes the sheet behind it
  for (const id of ['settingsBtn', 'lessonsBtn', 'wizardBtn', 'midiStatus']) $(id).addEventListener('click', close);

  const mq = matchMedia(PHONE);
  const place = (): void => {
    if (mq.matches) for (const el of items) body.appendChild(el);
    else { close(); items.forEach((el, i) => marks[i].after(el)); }
  };
  mq.addEventListener('change', place);
  place();

  // MIDI's light and the tuner's red dot, seen on the ⋯ button
  const midi = $('midiStatus'), tunerBtn = $('tunerBtn');
  const mirror = (): void => {
    btn.classList.toggle('midi-ok', midi.classList.contains('ok'));
    btn.classList.toggle('midi-err', midi.classList.contains('err'));
    btn.classList.toggle('listening', tunerBtn.classList.contains('on') && getComputedStyle(tuner).display !== 'none');
  };
  const watch = new MutationObserver(mirror);
  for (const el of [midi, tunerBtn, document.body]) watch.observe(el, { attributes: true, attributeFilter: ['class'] });
  mirror();
}
