// Browser checks run in Chrome. Set BROWSER=webkit to run them in the engine behind Safari
// (npx playwright install webkit first).
import { chromium, webkit } from 'playwright';
export const engine = process.env.BROWSER === 'webkit' ? 'webkit' : 'chrome';
export const launch = () => engine === 'webkit' ? webkit.launch() : chromium.launch({channel:'chrome'});
