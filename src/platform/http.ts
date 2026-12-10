// A web page's text, fetched as the platform allows. In the iPad app through the native side (CapacitorHttp), which no
// site's CORS rules stop; in a browser a plain fetch, which a site that doesn't allow other origins refuses.
import { Capacitor, CapacitorHttp } from '@capacitor/core';

export async function fetchText(url: string): Promise<string> {
  if (Capacitor.isNativePlatform()) {
    const r = await CapacitorHttp.get({ url, responseType: 'text' });
    if (r.status < 200 || r.status >= 300) throw new Error(`${url}: ${r.status}`);
    return typeof r.data === 'string' ? r.data : String(r.data ?? '');
  }
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url}: ${r.status}`);
  return r.text();
}
