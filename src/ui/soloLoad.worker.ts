// The WJD bars made ready off the page (soloLoad.ts): fetched, built and re-timed here, the bank posted back whole.
import { loadBank, type LoadAnswer, type LoadAsk } from './soloLoad';

self.onmessage = async (e: MessageEvent<LoadAsk>) => {
  let answer: LoadAnswer;
  try { answer = { ok: true, loaded: await loadBank(e.data.stitchUrl, e.data.beatsUrl) }; } catch (err) { answer = { ok: false, error: (err as Error).message }; }
  self.postMessage(answer);
};
