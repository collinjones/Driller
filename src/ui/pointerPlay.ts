// Playing the instrument on screen with the mouse or a finger: press a key or a fret to sound it, slide to the next,
// let go to stop. Each pointer holds one note, so several fingers play a chord on a touch screen.

export interface PointerPlayer {
  on(midi: number, perfTs: number): void;
  off(midi: number): void;
}

/**
 * Wire `el` so a press plays the note `at` finds under the pointer (null: none there). `skip` leaves a press alone
 * (the piano's range handles take it). A slide moves the note; leaving, letting go or a scroll taking over stops it.
 */
export function pointerPlay(el: HTMLElement, at: (x: number, y: number) => number | null, player: () => PointerPlayer | null,
  skip: (e: PointerEvent) => boolean = () => false): void {
  const held = new Map<number, number>(); // pointer id -> note sounding
  const stop = (e: PointerEvent) => {
    const m = held.get(e.pointerId);
    held.delete(e.pointerId);
    if (m !== undefined) player()?.off(m);
  };
  el.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || skip(e)) return;
    const p = player(), m = at(e.clientX, e.clientY);
    if (!p || m === null) return;
    if (e.pointerType === 'mouse') e.preventDefault(); // no text selection while sliding; a finger still scrolls the strip
    stop(e);
    held.set(e.pointerId, m);
    p.on(m, e.timeStamp);
  });
  el.addEventListener('pointermove', (e) => {
    const was = held.get(e.pointerId);
    if (was === undefined) return;
    const m = at(e.clientX, e.clientY);
    if (m === was) return;
    player()?.off(was);
    if (m === null) { held.delete(e.pointerId); return; }
    held.set(e.pointerId, m);
    player()?.on(m, e.timeStamp);
  });
  for (const t of ['pointerup', 'pointercancel', 'pointerleave'] as const) el.addEventListener(t, stop);
}
