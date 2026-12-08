/**
 * A range on one track: two bracket handles, each dragged on its own, and the band between them dragged to move both.
 * It drives two (hidden) range inputs, firing their `input` events, so the settings plumbing stays theirs; it redraws
 * when they change from elsewhere.
 */
export function rangeBar(host: HTMLElement, lo: HTMLInputElement, hi: HTMLInputElement, label?: HTMLElement): void {
  const min = +lo.min, max = +lo.max;
  host.classList.add('vrange');
  host.innerHTML = '<div class="vrange-track"></div><div class="vrange-band" tabindex="0" role="slider" aria-label="Move both ends"></div>'
    + '<div class="vrange-h lo" tabindex="0" role="slider" aria-label="Softest"></div><div class="vrange-h hi" tabindex="0" role="slider" aria-label="Loudest"></div>';
  const band = host.querySelector<HTMLElement>('.vrange-band')!;
  const hLo = host.querySelector<HTMLElement>('.vrange-h.lo')!;
  const hHi = host.querySelector<HTMLElement>('.vrange-h.hi')!;
  const pct = (v: number) => ((v - min) / (max - min)) * 100;
  const render = () => {
    const a = +lo.value, b = +hi.value;
    hLo.style.left = pct(a) + '%';
    hHi.style.left = pct(b) + '%';
    band.style.left = pct(a) + '%';
    band.style.width = pct(b) - pct(a) + '%';
    hLo.setAttribute('aria-valuenow', String(a));
    hHi.setAttribute('aria-valuenow', String(b));
    if (label) label.textContent = a === b ? String(a) : `${a}–${b}`;
  };
  const put = (el: HTMLInputElement, v: number) => {
    if (+el.value === v) return;
    el.value = String(v);
    el.dispatchEvent(new Event('input'));
  };
  /** Both ends, kept in order and on the track; the end moving outward goes first, so neither pushes the other. */
  const setBoth = (a: number, b: number) => {
    if (b > +hi.value) { put(hi, b); put(lo, a); } else { put(lo, a); put(hi, b); }
    render();
  };
  const clamp = (v: number) => Math.max(min, Math.min(max, Math.round(v)));
  const valueAt = (x: number) => { const r = host.getBoundingClientRect(); return min + ((x - r.left) / r.width) * (max - min); };

  host.addEventListener('pointerdown', (e) => {
    e.preventDefault(); // the row's label would otherwise take the click
    const t = e.target as HTMLElement;
    const at = valueAt(e.clientX);
    const a0 = +lo.value, b0 = +hi.value;
    // a bracket, the band, or the bare track (its nearer end jumps there)
    let what: 'lo' | 'hi' | 'band' = t === hLo ? 'lo' : t === hHi ? 'hi' : t === band ? 'band' : Math.abs(at - a0) <= Math.abs(at - b0) ? 'lo' : 'hi';
    if (t === hLo && a0 === b0 && at > a0) what = 'hi'; // brackets on one value: drag right takes the loud end
    host.setPointerCapture(e.pointerId);
    host.classList.add('drag');
    const move = (x: number) => {
      const v = valueAt(x);
      if (what === 'lo') setBoth(clamp(Math.min(v, +hi.value)), +hi.value);
      else if (what === 'hi') setBoth(+lo.value, clamp(Math.max(v, +lo.value)));
      else { const d = Math.max(min - a0, Math.min(max - b0, Math.round(v - at))); setBoth(a0 + d, b0 + d); }
    };
    if (t !== hLo && t !== hHi && t !== band) move(e.clientX);
    const onMove = (ev: PointerEvent) => move(ev.clientX);
    const onUp = () => {
      host.removeEventListener('pointermove', onMove);
      host.removeEventListener('pointerup', onUp);
      host.removeEventListener('pointercancel', onUp);
      host.classList.remove('drag');
    };
    host.addEventListener('pointermove', onMove);
    host.addEventListener('pointerup', onUp);
    host.addEventListener('pointercancel', onUp);
  });
  // keys: arrows a step, Shift ten; on the band, both ends
  const keys = (el: HTMLElement, which: 'lo' | 'hi' | 'band') => el.addEventListener('keydown', (e) => {
    const step = (e.key === 'ArrowRight' || e.key === 'ArrowUp' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowDown' ? -1 : 0) * (e.shiftKey ? 10 : 1);
    if (!step) return;
    e.preventDefault();
    const a = +lo.value, b = +hi.value;
    if (which === 'lo') setBoth(clamp(Math.min(a + step, b)), b);
    else if (which === 'hi') setBoth(a, clamp(Math.max(b + step, a)));
    else { const d = Math.max(min - a, Math.min(max - b, step)); setBoth(a + d, b + d); }
  });
  keys(hLo, 'lo'); keys(hHi, 'hi'); keys(band, 'band');
  lo.addEventListener('input', render);
  hi.addEventListener('input', render);
  render();
}
