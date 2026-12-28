// A concept page's explanation as HTML: its parts, each with chords and scales on small keyboards to press and hear, then
// where it usually goes wrong. Pure; ui/lessons puts it at the top of a module's page and plays what's pressed.
import { type Concept, type Example, exampleNotes } from '../core/concepts';
import { pretty } from './format';
import { keyboardSpan, miniKeyboard } from './report';

const esc = (t: string) => t.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

export interface HeardStep { notes: number[]; at: number; ms: number; ex: number }
const CHORD_MS = 1100, NOTE_MS = 260;
/** Examples one after another, timed: a chord struck, a line a note at a time. `ex` is which one is sounding. */
export function heardSteps(exs: Example[]): HeardStep[] {
  const out: HeardStep[] = [];
  let at = 0;
  exs.forEach((e, ex) => {
    const { notes } = exampleNotes(e);
    if (e.line) { for (const n of notes) { out.push({ notes: [n], at, ms: NOTE_MS, ex }); at += NOTE_MS; } at += NOTE_MS; }
    else { out.push({ notes, at, ms: CHORD_MS - 60, ex }); at += CHORD_MS; }
  });
  return out;
}

/** The explanation of one module; `id` goes on what can be pressed. */
export function conceptHtml(id: string, c: Concept): string {
  const parts = c.parts.map((p, i) => {
    const exs = p.ex ?? [];
    if (!exs.length) return `<section class="cp-part"><h4>${esc(p.h)}</h4><p>${esc(p.text)}</p></section>`;
    const span = keyboardSpan(exs.map((e) => exampleNotes(e).notes)); // one span for the part, so the shapes line up
    const cards = exs.map((e, k) => {
      const { notes, labels, left } = exampleNotes(e);
      const kbd = miniKeyboard(notes, [], span, 'you', { labels: Object.fromEntries(notes.map((n, j) => [n, pretty(labels[j]!)])), left: notes.slice(0, left) });
      return `<button type="button" class="cp-ex" data-act="hear" data-id="${id}" data-part="${i}" data-ex="${k}" title="Hear it" aria-label="Hear ${esc(pretty(e.sym))}: ${esc(e.cap)}">
        <span class="cp-sym">${esc(pretty(e.sym))}<i aria-hidden="true">▶</i></span>${kbd}<span class="cp-cap">${esc(e.cap)}</span></button>`;
    }).join('');
    const all = exs.length > 1 ? `<button type="button" class="link cp-all" data-act="hear" data-id="${id}" data-part="${i}">▶ Hear them in a row</button>` : '';
    return `<section class="cp-part"><h4>${esc(p.h)}</h4><p>${esc(p.text)}</p><div class="cp-exs">${cards}</div>${all}</section>`;
  }).join('');
  const split = c.parts.some((p) => p.ex?.some((e) => exampleNotes(e).left > 0));
  return `<p class="cp-lead">${esc(c.lead)}</p>${split ? '<p class="help cp-key"><span class="lh">Gold</span> is the left hand, <span class="rh">blue</span> the right. Press any keyboard to hear it.</p>' : '<p class="help cp-key">Press any keyboard to hear it.</p>'}
    ${parts}<section class="cp-slips"><h4>Watch out for</h4><ul>${c.slips.map((s) => `<li>${esc(s)}</li>`).join('')}</ul></section>`;
}
