import './ui/styles.css';
import { App } from './ui/app';
import { bootPlatform, installFakeBridge } from './platform';
import { DEFAULT_STITCH_STYLE } from './core/stitch';
import { migrateStorage, saveSettings, soloGenOf } from './ui/settings';

function hideSplash(): void {
  // Fade out on the next frame, once the app's first layout has painted; then drop it from the page.
  requestAnimationFrame(() => {
    document.documentElement.classList.add('sp-done');
    const el = document.getElementById('splash');
    setTimeout(() => el?.remove(), 400);
  });
}

// no pinch zoom on iOS Safari, which ignores user-scalable=no (touch-action in the CSS stops the rest)
for (const ev of ['gesturestart', 'gesturechange']) document.addEventListener(ev, (e) => e.preventDefault(), { passive: false });

bootPlatform(); // before the app asks for MIDI
migrateStorage(); // the Toolshed keys, before anything loads

let app: App;
try {
  app = new App();
} finally {
  hideSplash();
}

// Test hook for browser smoke tests (scripts/smoke.mjs).
(window as unknown as { __driller: unknown }).__driller = {
  app,
  get session() { return app.session; },
  heardNow: () => app.audio.heardNow(),
  /** The real-bars solo's controls as they start (the smoke's base puts them back). */
  stitchDefaults: DEFAULT_STITCH_STYLE,
  /** The solo made from the settings as they are (as the dice makes it, keeping the seed). */
  freezeSolo() { app.settings.soloGen = soloGenOf(app.settings); saveSettings(app.settings); app.refreshSolo(); },
  /** MIDI through the bridge shim over a fake native side, as on the iPad; restore() puts the browser's back. */
  async fakeMidiBridge() {
    const { fake, restore } = installFakeBridge();
    await app.reconnectMidi();
    return { fake, restore: async () => { restore(); await app.reconnectMidi(); } };
  },
};
