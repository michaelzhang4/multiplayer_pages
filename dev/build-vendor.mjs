// Bundles third-party code into js/vendor/*.js so the site makes no CDN requests.
// Usage: node dev/build-vendor.mjs   (after npm install; commit the output)
import { build } from 'esbuild';
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const out = join(root, 'js/vendor');

// Trystero: the Nostr strategy, plus the factory we use to signal over our own MQTT sockets
// (its stock MQTT strategy would add a 350 kB client library for the same job).
// `protocol.mjs` is not in the package's exports, so it is addressed by path: it signs Nostr events.
const entry = `
export { joinRoom as joinNostrRoom, getRelaySockets as getNostrSockets } from '@trystero-p2p/nostr';
export { createTopicStrategy } from '@trystero-p2p/core';
export { createEvent, createSigner, topicToKind } from './node_modules/@trystero-p2p/nostr/dist/protocol.mjs';
`;

const result = await build({
  stdin: { contents: entry, resolveDir: root, sourcefile: 'trystero-entry.js' },
  outfile: join(out, 'trystero.js'),
  bundle: true, format: 'esm', platform: 'browser', target: 'es2022', minify: true,
  legalComments: 'none', metafile: true, logLevel: 'info',
  banner: { js: '/* Bundled third-party code, see LICENSES.txt. Rebuild with: node dev/build-vendor.mjs */' },
});

/** Nearest package.json above a bundled file. */
async function packageOf(file) {
  let dir = dirname(resolve(root, file));
  while (dir !== dirname(dir)) {
    try {
      const pkg = JSON.parse(await readFile(join(dir, 'package.json'), 'utf8'));
      if (pkg.name && pkg.version) return { dir, pkg };
    } catch { /* keep walking up */ }
    dir = dirname(dir);
  }
  return null;
}

const packages = new Map();
for (const file of Object.keys(result.metafile.inputs)) {
  if (!file.includes('node_modules/')) continue;
  const found = await packageOf(file);
  if (found) packages.set(found.pkg.name, found);
}
let licenses = 'Third-party code bundled in this folder.\n';
for (const [name, { dir, pkg }] of [...packages].sort(([a], [b]) => (a < b ? -1 : 1))) {
  const file = (await readdir(dir)).find((f) => /^licen[cs]e/i.test(f));
  licenses += `\n${'='.repeat(72)}\n${name} ${pkg.version} (${pkg.license ?? 'see below'})\n${'='.repeat(72)}\n\n`;
  licenses += file ? (await readFile(join(dir, file), 'utf8')).trim() + '\n' : 'No license file in the package.\n';
}
await writeFile(join(out, 'LICENSES.txt'), licenses);
console.log('Bundled:', [...packages].map(([n, p]) => `${n}@${p.pkg.version}`).join(', '));
