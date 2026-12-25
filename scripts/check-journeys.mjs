// Runs every browser journey at once and fails if any of them does.
import { spawn } from 'node:child_process';
const journeys = ['benefits', 'visits', 'directory', 'business', 'care', 'push', 'hindi', 'reach', 'regular', 'money'];
const results = await Promise.all(journeys.map(name => new Promise(resolve => {
  const child = spawn(process.execPath, [new URL(`./check-${name}.mjs`, import.meta.url).pathname], {stdio:['ignore', 'pipe', 'pipe']});
  let output = '';
  for (const stream of [child.stdout, child.stderr]) stream.on('data', chunk => { output += chunk; });
  child.on('close', code => {
    const shown = output.split('\n').filter(line => !line.startsWith('[delivery:stub]')).join('\n').trim();
    console.log(`${code ? 'FAILED' : 'passed'}  ${name}${code ? '\n' + shown : ''}`);
    resolve(code);
  });
})));
process.exitCode = results.some(Boolean) ? 1 : 0;
