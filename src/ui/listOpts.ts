// The Changes card's sort and filter menus (Solos, Standards): options built from the list (each with how many it
// holds), a menu kept as it is when its options haven't changed, and lit when it narrows or reorders the list.
const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');

/** A menu's options: `any` (value '') first if given, then [value, label] pairs. */
export function optionsHtml(items: readonly (readonly [string, string])[], any?: string): string {
  return (any !== undefined ? `<option value="">${esc(any)}</option>` : '') + items.map(([v, t]) => `<option value="${esc(v)}">${esc(t)}</option>`).join('');
}

/** Each value once, labelled with how many have it ("Waltz (93)"), by `order` if given, else alphabetically by name. */
export function counted(vals: readonly string[], name: (v: string) => string = (v) => v, order?: (a: string, b: string) => number): [string, string][] {
  const n = new Map<string, number>();
  for (const v of vals) if (v) n.set(v, (n.get(v) ?? 0) + 1);
  return [...n.keys()].sort(order ?? ((a, b) => name(a).localeCompare(name(b)))).map((v): [string, string] => [v, `${name(v)} (${n.get(v)})`]);
}

/** The menu `sel` given these options and set to `val` (none of them: its first); lit (`set`) when `lit`. */
export function fillSelect(sel: HTMLSelectElement, html: string, val: string, lit = !!val): void {
  if (sel.dataset.html !== html) { sel.innerHTML = html; sel.dataset.html = html; }
  sel.value = val;
  if (sel.value !== val) sel.selectedIndex = 0; // a choice gone from the list
  sel.classList.toggle('set', lit && sel.value === val);
}
