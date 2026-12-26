// Runs every end-to-end suite in this folder, one after the other.   npm run test:e2e [-- name ...]
import { spawn } from 'node:child_process';
import { readdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { onlyNamed } from './named.mjs';

const HELPERS = new Set(['run.mjs', 'named.mjs', 'line.mjs', 'broker.mjs', 'hanabi-bot.mjs']);
const LIMIT_MS = 10 * 60 * 1000; // a suite that hangs counts as failed
const folder = new URL('.', import.meta.url);
const wanted = process.argv.slice(2);

const all = (await readdir(folder)).filter((f) => f.endsWith('.mjs') && !HELPERS.has(f)).map((f) => f.slice(0, -4)).sort();
const suites = onlyNamed(all.map((name) => [name, name]), wanted, { whole: true }).map(([name]) => name);

const run = (name) => new Promise((done) => {
  const at = Date.now();
  const child = spawn(process.execPath, [fileURLToPath(new URL(`${name}.mjs`, folder))], { stdio: 'inherit', cwd: fileURLToPath(new URL('../..', import.meta.url)) });
  const timer = setTimeout(() => { console.log(`${name} did not finish in time`); child.kill(); }, LIMIT_MS);
  const end = (ok) => { clearTimeout(timer); done({ name, ok, seconds: Math.round((Date.now() - at) / 1000) }); };
  child.on('error', () => end(false));
  child.on('exit', (code) => end(code === 0));
});

const results = [];
for (const name of suites) {
  console.log(`\n=== ${name} ===`);
  results.push(await run(name));
}
console.log('\n=== Summary ===');
for (const r of results) console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.name}  (${r.seconds} s)`);
const failed = results.filter((r) => !r.ok).length;
console.log(failed ? `\n${failed} of ${results.length} suites failed` : `\nAll ${results.length} suites passed`);
process.exit(failed ? 1 : 0);
