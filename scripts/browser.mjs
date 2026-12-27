// Browser checks run in Chrome. Set BROWSER=webkit to run them in the engine behind Safari
// (npx playwright install webkit first), or CHROME_PATH to use another copy of Chrome or Chromium.
import { chromium, webkit } from 'playwright';
export const engine = process.env.BROWSER === 'webkit' ? 'webkit' : 'chrome';
export const launch = () => engine === 'webkit' ? webkit.launch() : chromium.launch(process.env.CHROME_PATH ? {executablePath:process.env.CHROME_PATH} : {channel:'chrome'});
