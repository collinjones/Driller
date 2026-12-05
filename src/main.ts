import './ui/styles.css';
import { App } from './ui/app';

const app = new App();

// Test hook for browser smoke tests (scripts/smoke.mjs).
(window as unknown as { __toolshed: unknown }).__toolshed = {
  app,
  get session() { return app.session; },
  heardNow: () => app.audio.heardNow(),
};
