import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { connect } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

test('a release stops the old copy cleanly, after it has answered whoever it was serving', async t => {
  const folder = mkdtempSync(join(tmpdir(), 'stopping-'));
  const env = { PATH:process.env.PATH, HOST:'127.0.0.1', PORT:'0', DB_PATH:join(folder, 'site.sqlite'), DELIVERY_PROVIDER:'stub' };
  const site = spawn(process.execPath, ['server.mjs'], { cwd:import.meta.dirname, env });
  t.after(() => { site.kill('SIGKILL'); rmSync(folder, { recursive:true, force:true }); });
  let output = '';
  const port = await new Promise((resolve, reject) => {
    site.stdout.on('data', chunk => { output += chunk; const found = output.match(/listening at .*:(\d+)/); if (found) resolve(Number(found[1])); });
    site.once('exit', () => reject(new Error('The site did not start: ' + output)));
  });

  // Someone is halfway through sending a form when the release arrives.
  const visitor = connect(port, '127.0.0.1');
  const body = JSON.stringify({ email:'nobody@example.test', password:'x' });
  visitor.write(`POST /api/login HTTP/1.1\r\nHost: localhost\r\nContent-Type: application/json\r\nContent-Length: ${body.length}\r\n\r\n${body.slice(0, 10)}`);
  await new Promise(resolve => setTimeout(resolve, 200));
  site.kill('SIGTERM');
  await new Promise(resolve => setTimeout(resolve, 200));
  visitor.write(body.slice(10));
  const [answer] = await once(visitor, 'data');
  assert.match(String(answer), /^HTTP\/1\.1 4\d\d/, 'they still get an answer');
  const answered = Date.now();
  const [code, signal] = await once(site, 'exit');
  assert.deepEqual([code, signal], [0, null]);
  assert.ok(Date.now() - answered < 3000, 'and nothing holds up the release');
});
