// Renders the four real screenshots from the shot scenes, in one browser.
// Usage: node scripts/shots.mjs [outputDir]

import { mkdirSync } from 'node:fs';
import { launch, openPage, waitFor, screenshot, close } from './cdp.mjs';

const out = process.argv[2] || 'screenshots';
mkdirSync(out, { recursive: true });

const shots = [
  { file: '1-start.jpg', query: '?shot=start&seed=7' },
  { file: '2-play.jpg', query: '?shot=play&seed=7' },
  { file: '3-grow.jpg', query: '?shot=grow&seed=7' },
  { file: '4-win.jpg', query: '?shot=win&seed=7' },
];

const browser = await launch({ port: 9335, width: 1440, height: 900 });
for (const shot of shots) {
  const url = `http://127.0.0.1:8080/${shot.query}`;
  const { logs } = await openPage(browser.session, url);
  await waitFor(browser.session, 'Boolean(window.__shotReady)', { timeout: 20000 });
  await new Promise((resolve) => setTimeout(resolve, 700));
  await screenshot(browser.session, `${out}/${shot.file}`, 91);
  const errors = logs.filter((l) => l.type === 'error');
  console.log(`saved ${out}/${shot.file}${errors.length ? ` (${errors.length} console errors)` : ''}`);
  for (const line of errors.slice(0, 3)) console.log('  !', line.text);
}
await close(browser);
