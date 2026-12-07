// Hover help: an element with data-tip (its text) and/or data-tip-from (the id of a hidden element whose text
// changes with the setting) or data-tip-body (the text itself) shows a card under it while the pointer is over it.
// Replaces the sidebar's "?" buttons. Inside an open modal dialog the card goes into the dialog: a modal sits in the
// browser's top layer, above anything in the page however high its z-index.

/** The card's text: data-tip first (in bold when both are given), then the referenced element's text. */
export function tipParts(tip: string | undefined, from: string | undefined): { head: string; body: string } | null {
  const a = (tip ?? '').trim(), b = (from ?? '').trim();
  if (!a && !b) return null;
  return a && b ? { head: a, body: b } : { head: '', body: a || b };
}

export function initTips(doc: Document = document): void {
  const card = doc.createElement('div');
  card.className = 'tip';
  card.hidden = true;
  card.setAttribute('role', 'tooltip');
  doc.body.append(card);
  let on: HTMLElement | null = null;

  const hide = () => { card.hidden = true; on = null; };
  const show = (el: HTMLElement) => {
    const from = el.dataset.tipFrom ? doc.getElementById(el.dataset.tipFrom)?.textContent ?? '' : el.dataset.tipBody;
    const parts = tipParts(el.dataset.tip, from);
    if (!parts) return hide();
    on = el;
    const host = el.closest<HTMLDialogElement>('dialog[open]') ?? doc.body; // over a modal, in its top layer
    if (card.parentElement !== host) host.append(card);
    card.replaceChildren();
    if (parts.head) { const b = doc.createElement('b'); b.textContent = parts.head; card.append(b); }
    if (parts.body) { const p = doc.createElement('span'); p.textContent = parts.body; card.append(p); }
    card.hidden = false;
    const r = el.getBoundingClientRect(), w = card.offsetWidth, h = card.offsetHeight;
    const vw = doc.documentElement.clientWidth, vh = doc.documentElement.clientHeight;
    const x = Math.max(8, Math.min(r.left, vw - w - 8));
    const below = r.bottom + 6;
    card.style.left = `${x}px`;
    card.style.top = `${below + h > vh - 8 ? Math.max(8, r.top - h - 6) : below}px`;
  };

  doc.addEventListener('pointerover', (e) => {
    const el = (e.target as Element).closest?.<HTMLElement>('[data-tip],[data-tip-from],[data-tip-body]');
    if (el && el !== on) show(el);
    else if (!el && on) hide();
  });
  doc.addEventListener('pointerout', (e) => { if (!e.relatedTarget) hide(); }); // left the window
  doc.addEventListener('pointerdown', hide);
  doc.addEventListener('scroll', hide, true);
  doc.addEventListener('keydown', (e) => { if (e.key === 'Escape') hide(); });
}
