// Runs every browser journey, a few at a time so a small machine keeps up, and fails if any of them does.
import { spawn } from 'node:child_process';
import { availableParallelism } from 'node:os';
const journeys = ['sent-twice', 'pickers', 'first-visit', 'location', 'plan-changes', 'benefits', 'visits', 'directory', 'business', 'care', 'push', 'hindi', 'reach', 'regular', 'relief', 'money', 'bad-day', 'sign-in', 'survey', 'second-survey'];
const run = name => new Promise(resolve => {
  const child = spawn(process.execPath, [new URL(`./check-${name}.mjs`, import.meta.url).pathname], {stdio:['ignore', 'pipe', 'pipe']});
  let output = '';
  for (const stream of [child.stdout, child.stderr]) stream.on('data', chunk => { output += chunk; });
  child.on('close', code => {
    const shown = output.split('\n').filter(line => !line.startsWith('[delivery:stub]')).join('\n').trim();
    console.log(`${code ? 'FAILED' : 'passed'}  ${name}${code ? '\n' + shown : ''}`);
    resolve(code);
  });
});
const waiting = [...journeys];
const results = [];
await Promise.all(Array.from({length:Math.min(6, Math.max(2, availableParallelism()))}, async () => {
  while (waiting.length) results.push(await run(waiting.shift()));
}));
process.exitCode = results.some(Boolean) ? 1 : 0;
