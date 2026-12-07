// Dev-only icon gallery (/icons.html under `npm run dev`; not in the build). Every icon in ui/icons, with its
// name, its doc comment, where the source mentions it, at the sizes the app draws it, on the app's backgrounds,
// and large over its 16×16 grid. Click a card to inspect it; click a name to copy it.
import '../ui/styles.css';
import { icon, iconNames, type IconName } from '../ui/icons';
import iconsSrc from '../ui/icons.ts?raw';

// ---- What the source says about each icon: its doc comment and its section (`// ---- …` lines).
interface Info { note: string; section: string }
function readSource(src: string): Map<string, Info> {
  const out = new Map<string, Info>();
  let section = 'General', note = '';
  for (const line of src.split('\n')) {
    const sec = line.match(/^\s*\/\/\s*-{2,}\s*(.+)$/);
    if (sec) { section = sec[1].trim(); continue; }
    const doc = line.match(/^\s*\/\*\*\s*(.*?)\s*\*\/\s*$/);
    if (doc) { note = doc[1]; continue; }
    const keys = [...line.matchAll(/(?:^\s*|,\s*)([A-Za-z]\w*):\s/g)].map(m => m[1]);
    if (keys.length && /^\s*[A-Za-z]\w*:\s/.test(line)) {
      for (const k of keys) out.set(k, { note, section });
      note = '';
    } else if (line.trim() && !line.trim().startsWith('+')) note = '';
  }
  return out;
}
const info = readSource(iconsSrc);

// ---- Where each icon is used: its name quoted in the UI's source, or data-icon="name" in index.html.
const sources: Record<string, string> = {
  ...import.meta.glob<string>(['/src/ui/**/*.ts', '!/src/ui/icons.ts', '!/src/ui/**/*.test.ts'], { query: '?raw', import: 'default', eager: true }),
  ...import.meta.glob<string>('/index.html', { query: '?raw', import: 'default', eager: true }),
};
function usedIn(name: string): string[] {
  const re = new RegExp(`data-icon="${name}"|['"\`]${name}['"\`]`);
  return Object.entries(sources).filter(([, text]) => re.test(text)).map(([path]) => path.replace(/^\/(src\/)?/, ''));
}

// ---- Page
const css = `
  body { padding: 18px 22px 60px; }
  .ig-top { display: flex; align-items: center; gap: 14px; flex-wrap: wrap; margin-bottom: 14px; }
  .ig-top h1 { font-size: 17px; margin: 0; }
  .ig-top .dim { color: var(--dim); font-size: 12px; }
  .ig-top input[type=text] { width: 220px; }
  .ig-top label { display: flex; align-items: center; gap: 5px; color: var(--dim); font-size: 12px; cursor: pointer; }
  .ig-sec { font-size: 11px; text-transform: uppercase; letter-spacing: .08em; color: var(--dim); margin: 22px 0 8px; }
  .ig-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(250px, 1fr)); gap: 10px; }
  .ig-card { background: var(--panel); border: 1px solid var(--line); border-radius: 10px; padding: 10px 12px; cursor: pointer; display: flex; flex-direction: column; gap: 8px; }
  .ig-card:hover { border-color: var(--accent); }
  .ig-card.flag { border-color: #e0a040; box-shadow: 0 0 0 1px #e0a040; }
  .ig-head { display: flex; align-items: baseline; gap: 8px; }
  .ig-name { font: 600 13px ui-monospace, SFMono-Regular, Menlo, monospace; color: var(--text); background: none; border: 0; padding: 0; cursor: copy; }
  .ig-name:hover { color: var(--accent); }
  .ig-unused { font-size: 10px; color: #e0a040; border: 1px solid #e0a04066; border-radius: 4px; padding: 0 4px; }
  .ig-note { color: var(--dim); font-size: 12px; min-height: 1.4em; }
  .ig-row { display: flex; align-items: center; gap: 6px; }
  .ig-sw { display: flex; align-items: center; justify-content: center; gap: 8px; padding: 6px 8px; border-radius: 6px; }
  .ig-sw.bg { background: var(--bg); color: var(--text); }
  .ig-sw.p2 { background: var(--panel2); color: var(--dim); }
  .ig-sw.lt { background: #f3f4f6; color: #1d232b; }
  .ig-sw.ac { background: var(--accent); color: #0b1320; }
  .ig-s9 .ico { width: 9px; height: 9px; stroke-width: 2; }
  .ig-s18 .ico { width: 18px; height: 18px; }
  .ig-big { position: relative; width: 64px; height: 64px; margin-left: auto; }
  .ig-big .ico, .ig-zoom .ico { width: 100%; height: 100%; position: relative; }
  .ig-gridlines { position: absolute; inset: 0; pointer-events: none; display: none; }
  body.ig-showgrid .ig-gridlines { display: block; }
  .ig-used { font-size: 11px; color: var(--dim); font-family: ui-monospace, Menlo, monospace; word-break: break-all; }
  dialog.ig-dlg { background: var(--panel); color: var(--text); border: 1px solid var(--line); border-radius: 12px; padding: 18px 20px; max-width: min(860px, 94vw); }
  dialog.ig-dlg::backdrop { background: #000a; }
  .ig-dlg-body { display: flex; gap: 20px; align-items: flex-start; flex-wrap: wrap; }
  .ig-zoom { position: relative; width: 320px; height: 320px; background: var(--bg); border-radius: 8px; color: var(--text); }
  .ig-zoom .ig-gridlines { display: block; }
  .ig-side { flex: 1; min-width: 260px; display: flex; flex-direction: column; gap: 10px; }
  .ig-side pre { margin: 0; white-space: pre-wrap; word-break: break-all; font-size: 11px; background: var(--bg); border-radius: 6px; padding: 8px; max-height: 240px; overflow: auto; }
  .ig-inline { display: flex; gap: 8px; flex-wrap: wrap; }
  .ig-inline button { display: inline-flex; align-items: center; gap: 6px; }
`;
document.head.insertAdjacentHTML('beforeend', `<style>${css}</style>`);

/** A 16×16 grid over a big icon: every unit, the middle line stronger. */
function gridLines(): string {
  let d = '';
  for (let i = 1; i < 16; i++) d += `M${i} 0V16M0 ${i}H16`;
  return `<svg class="ig-gridlines" viewBox="0 0 16 16" preserveAspectRatio="none">
    <path d="${d}" stroke="#6aa9ff" stroke-opacity=".16" stroke-width=".05" fill="none"/>
    <path d="M8 0V16M0 8H16" stroke="#6aa9ff" stroke-opacity=".4" stroke-width=".06" fill="none"/>
    <rect x="0" y="0" width="16" height="16" stroke="#6aa9ff" stroke-opacity=".4" stroke-width=".08" fill="none"/></svg>`;
}

const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
const flagged = new Set<string>(JSON.parse(localStorage.getItem('toolshed-icon-flags') ?? '[]'));
const saveFlags = () => localStorage.setItem('toolshed-icon-flags', JSON.stringify([...flagged]));

function card(name: IconName): string {
  const i = info.get(name), used = usedIn(name), svg = icon(name);
  const swatches = (cls: string) => `<div class="ig-sw ${cls}"><span class="ig-s9">${svg}</span>${svg}<span class="ig-s18">${svg}</span></div>`;
  return `<div class="ig-card${flagged.has(name) ? ' flag' : ''}" data-name="${name}" data-search="${esc(`${name} ${i?.note ?? ''}`.toLowerCase())}">
    <div class="ig-head"><button class="ig-name" data-copy="${name}" title="Copy the name">${name}</button>
      ${used.length ? '' : '<span class="ig-unused" title="No quoted use found in src/ui or index.html (it may be named by a variable)">unused?</span>'}
      <div class="ig-big">${svg}${gridLines()}</div></div>
    <div class="ig-note">${esc(i?.note ?? '')}</div>
    <div class="ig-row">${swatches('bg')}${swatches('p2')}</div>
    <div class="ig-row">${swatches('lt')}${swatches('ac')}</div>
    <div class="ig-used">${used.length ? used.join(' · ') : ''}</div>
  </div>`;
}

const groups = new Map<string, IconName[]>();
for (const n of iconNames) {
  const sec = info.get(n)?.section ?? 'General';
  groups.set(sec, [...(groups.get(sec) ?? []), n]);
}

document.body.insertAdjacentHTML('beforeend', `
  <div class="ig-top">
    <h1>Icon gallery</h1><span class="dim">${iconNames.length} icons · src/ui/icons.ts · sizes 9 / 16 / 18 px, and 64 px</span>
    <input type="text" id="igFilter" placeholder="Filter by name or note">
    <label><input type="checkbox" id="igGrid"> 16×16 grid</label>
    <label><input type="checkbox" id="igFlagged"> Flagged only</label>
    <button type="button" id="igCopyFlags">Copy flagged names</button>
    <span class="dim">Click a card to inspect · Shift-click to flag one that looks wrong</span>
  </div>
  ${[...groups].map(([sec, names]) => `<div class="ig-group"><div class="ig-sec">${esc(sec)}</div><div class="ig-grid">${names.map(card).join('')}</div></div>`).join('')}
  <dialog class="ig-dlg" id="igDlg"></dialog>
`);

// ---- Filtering and flags
const filter = document.getElementById('igFilter') as HTMLInputElement;
const onlyFlagged = document.getElementById('igFlagged') as HTMLInputElement;
function applyFilter(): void {
  const q = filter.value.trim().toLowerCase();
  for (const c of document.querySelectorAll<HTMLElement>('.ig-card')) {
    c.hidden = (!!q && !c.dataset.search!.includes(q)) || (onlyFlagged.checked && !flagged.has(c.dataset.name!));
  }
  for (const g of document.querySelectorAll<HTMLElement>('.ig-group')) g.hidden = !g.querySelector('.ig-card:not([hidden])');
}
filter.addEventListener('input', applyFilter);
onlyFlagged.addEventListener('change', applyFilter);
(document.getElementById('igGrid') as HTMLInputElement).addEventListener('change', e =>
  document.body.classList.toggle('ig-showgrid', (e.target as HTMLInputElement).checked));
document.getElementById('igCopyFlags')!.addEventListener('click', e => {
  const text = [...flagged].join(', ') || '(none flagged)';
  void navigator.clipboard.writeText(text);
  (e.target as HTMLElement).textContent = `Copied: ${text}`;
});

// ---- Inspector
const dlg = document.getElementById('igDlg') as HTMLDialogElement;
function inspect(name: IconName): void {
  const svg = icon(name), i = info.get(name);
  const inner = svg.replace(/^<svg[^>]*>|<\/svg>$/g, '').replace(/></g, '>\n<');
  dlg.innerHTML = `<div class="ig-dlg-body">
    <div class="ig-zoom">${svg}${gridLines()}</div>
    <div class="ig-side">
      <div class="ig-head"><button class="ig-name" data-copy="${name}" title="Copy the name">${name}</button>
        <span class="dim">${esc(i?.section ?? '')}</span></div>
      <div class="ig-note">${esc(i?.note ?? '')}</div>
      <div class="ig-inline">
        <button type="button">${svg}Beside text</button>
        <button type="button" class="primary">${svg}Primary</button>
        <span class="pill" style="display:inline-flex;align-items:center;gap:5px">${svg}pill</span>
      </div>
      <div class="ig-used">${usedIn(name).join(' · ') || 'no quoted use found'}</div>
      <pre>${esc(inner)}</pre>
      <div class="ig-inline"><button type="button" data-flag="${name}">${flagged.has(name) ? 'Unflag' : 'Flag as wrong'}</button>
        <button type="button" data-close>Close</button></div>
    </div></div>`;
  if (!dlg.open) dlg.showModal();
}

document.addEventListener('click', e => {
  const t = e.target as HTMLElement;
  const copy = t.closest<HTMLElement>('[data-copy]');
  if (copy) { void navigator.clipboard.writeText(copy.dataset.copy!); copy.title = 'Copied'; return; }
  const flag = t.closest<HTMLElement>('[data-flag]');
  if (flag) { toggleFlag(flag.dataset.flag!); inspect(flag.dataset.flag as IconName); return; }
  if (t.closest('[data-close]') || t === dlg) { dlg.close(); return; }
  const c = t.closest<HTMLElement>('.ig-card');
  if (!c) return;
  if (e.shiftKey) toggleFlag(c.dataset.name!);
  else inspect(c.dataset.name as IconName);
});
function toggleFlag(name: string): void {
  if (flagged.has(name)) flagged.delete(name); else flagged.add(name);
  saveFlags();
  document.querySelector(`.ig-card[data-name="${name}"]`)?.classList.toggle('flag', flagged.has(name));
  applyFilter();
}
