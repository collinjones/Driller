// The WJD bars, loaded and made ready: fetched, the bank built (core/stitch `prepareStitch`) and its notes re-timed
// against the record's beats (core/wjdBeats `retimeBank`). About a second of work, so the page hands it to a worker
// (soloLoad.worker.ts) and only takes the bank back; where a worker can't start, it runs here, on the page.
import { prepareStitch, type StitchBank, type StitchData } from '../core/stitch';
import { retimeBank, type WjdBeatsData } from '../core/wjdBeats';

export interface LoadedBank { bank: StitchBank; beats: WjdBeatsData | null }

/** The bank from these (absolute) URLs; the beat tracks are a refinement: without them the notes keep their timing as tapped. */
export async function loadBank(stitchUrl: string, beatsUrl: string): Promise<LoadedBank> {
  const beatsP = fetch(beatsUrl).then((r) => (r.ok ? r.json() as Promise<WjdBeatsData> : null)).catch(() => null);
  const r = await fetch(stitchUrl);
  if (!r.ok) throw new Error(`Couldn't load the real bars (${r.status})`);
  const bank = prepareStitch(await r.json() as StitchData);
  const beats = await beatsP;
  if (beats) retimeBank(bank, beats);
  return { bank, beats };
}

/** What the page asks the worker, and what it answers. */
export interface LoadAsk { stitchUrl: string; beatsUrl: string }
export type LoadAnswer = { ok: true; loaded: LoadedBank } | { ok: false; error: string };

/** The bank, built in a worker off the page (the page doesn't stall); on the page if no worker can start. */
export function loadBankOffPage(stitchUrl: string, beatsUrl: string): Promise<LoadedBank> {
  let worker: Worker;
  try {
    worker = new Worker(new URL('./soloLoad.worker.ts', import.meta.url), { type: 'module' });
  } catch {
    return loadBank(stitchUrl, beatsUrl);
  }
  return new Promise<LoadedBank>((resolve, reject) => {
    worker.onmessage = (e: MessageEvent<LoadAnswer>) => {
      worker.terminate();
      if (e.data.ok) resolve(e.data.loaded); else reject(new Error(e.data.error));
    };
    // the worker's script didn't load or run (an old browser, a blocked script): do it here instead
    worker.onerror = (e) => { e.preventDefault(); worker.terminate(); loadBank(stitchUrl, beatsUrl).then(resolve, reject); };
    worker.postMessage({ stitchUrl, beatsUrl } satisfies LoadAsk);
  });
}
