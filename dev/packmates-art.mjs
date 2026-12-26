// Takes drawings into Packmates and checks them:   node dev/packmates-art.mjs <folder> [--dry]
// Then it measures in a browser how much of its frame each one fills, and writes art/fill.js, so that everybody can be shown in the right size.
// <folder>/pets/<id>.js   { base, evolved, final }  the six younger starters       ->  art/pets/<id>.js
//                                                   the 14 youngest pets           ->  art/pets/<id>.1.js, <id>.2.js, <id>.3.js
// <folder>/teens/<id>.js  { evolved }               the 18 older pets, second form  ->  art/pets/<id>.2.js
// <folder>/forms/<id>.js  { final }                 the same, last form             ->  art/pets/<id>.3.js      (their first form is in Monster Match)
// <folder>/wild/<id>.js   { draw }                                                 ->  art/wild/<id>.js
// Every drawing is a function (u) => svg. A file that is not there, or not right, changes nothing in the game.
import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium } from 'playwright';
import { CREATURES, OLD, placeOf } from '../js/games/packmates/art/creatures.js';
import { nameOf } from '../js/games/packmates/about.js';
import { startServer } from './serve.mjs';

const from = process.argv.slice(2).find((a) => !a.startsWith('--')), dry = process.argv.includes('--dry');
if (!from) { console.error('Which folder? node dev/packmates-art.mjs <folder>'); process.exit(2); }
const to = fileURLToPath(new URL('../js/games/packmates/art/', import.meta.url));

/** What is wrong with a drawing, or nothing. */
function faults(svg, size) {
  const out = [], ids = [...svg.matchAll(/\bid="([^"]*)"/g)].map((m) => m[1]), asked = [...svg.matchAll(/(?:url\(|href=")#([^")]+)/g)].map((m) => m[1]);
  if (!svg.startsWith(`<svg viewBox="0 0 ${size} ${size}"`)) out.push(`it does not begin with a frame of ${size}`);
  if (!svg.trimEnd().endsWith('</svg>')) out.push('it does not end with </svg>');
  if (/<(script|image|foreignObject|style|text|filter|a)\b|\son\w+=|href="(?!#)|javascript:/i.test(svg)) out.push('there is something in it that does not belong into a drawing');
  if (ids.some((id) => !id.startsWith('U1-'))) out.push('an id without its prefix');
  if (new Set(ids).size !== ids.length) out.push('an id twice');
  for (const id of new Set(asked)) if (!ids.includes(id)) out.push(`#${id} does not exist`);
  if (!svg.includes('data-part="body"')) out.push('no body');
  return out;
}

const jobs = Object.entries(CREATURES).filter(([id]) => id !== 'sprout').flatMap(([id, { kind, size }]) => {
  if (kind !== 'pet') return [{ id, size, source: `wild/${id}.js`, target: `wild/${id}.js`, forms: ['draw'] }];
  if (!OLD.has(id)) return [{ id, size, source: `pets/${id}.js`, target: `pets/${id}.js`, forms: ['base', 'evolved', 'final'], apart: placeOf(id)[2].length === 1 }];
  return [{ id, size, source: `teens/${id}.js`, target: `pets/${id}.2.js`, forms: ['evolved'] }, { id, size, source: `forms/${id}.js`, target: `pets/${id}.3.js`, forms: ['final'] }];
});
/** One form out of a drawing, as a file of its own. The markup is written out once with a prefix that is easy to find again. */
const alone = (id, form, svg, names) => `// ${names?.[['base', 'evolved', 'final'].indexOf(form)] ?? id}, the ${{ base: 'first', evolved: 'second', final: 'last' }[form]} form of ${id}\nexport default { ${form}: (u) => \`${svg.replace(/[\\`]|\$(?=\{)/g, '\\$&').replaceAll('U1-', '${u}-')}\` };\n`;
const taken = [], same = [], missing = [], wrong = [];
for (const { id, size, source, target, forms, apart } of jobs) {
  const file = resolve(from, source);
  if (!existsSync(file)) { missing.push(source); continue; }
  const drawing = (await import(`${pathToFileURL(file).href}?${Date.now()}`)).default, bad = forms.flatMap((form) => (typeof drawing?.[form] === 'function' ? faults(drawing[form]('U1'), size).map((x) => `${form}: ${x}`) : [`no ${form}`]));
  if (bad.length) { wrong.push(`${source}  ${bad.join(', ')}`); continue; }
  const files = apart ? forms.map((form, i) => [`pets/${id}.${i + 1}.js`, alone(id, form, drawing[form]('U1'), drawing.names)]) : [[target, (await readFile(file, 'utf8')).replaceAll('\r\n', '\n')]];
  if (drawing.names && String(drawing.names) !== String([1, 2, 3].map((form) => nameOf(id, form)))) console.log(`${id} is called ${drawing.names.join(', ')} by its artist, and ${[1, 2, 3].map((form) => nameOf(id, form)).join(', ')} in about.js`);
  let fresh = 0;
  for (const [name, text] of files) {
    if (existsSync(join(to, name)) && (await readFile(join(to, name), 'utf8')) === text) continue;
    fresh++;
    if (!dry) { await mkdir(join(to, name, '..'), { recursive: true }); await writeFile(join(to, name), text); }
  }
  if (fresh) taken.push(files.map(([name]) => name).join(' ')); else same.push(id);
  if (apart && !dry) for (const [i, form] of forms.entries()) { // the same drawing, wherever it is written
    const again = (await import(`${pathToFileURL(join(to, `pets/${id}.${i + 1}.js`)).href}?${Date.now()}`)).default[form];
    if (again('x9') !== drawing[form]('x9')) { console.error(`${id}, ${form}: the file in the game draws something else`); process.exitCode = 1; }
  }
}
console.log(`${taken.length} taken${dry ? ' (not really)' : ''}: ${taken.join(' ') || '-'}\n${same.length} as before\n${missing.length} not there: ${missing.join(' ') || '-'}`);
if (wrong.length) { console.log(`${wrong.length} WRONG, left out:\n  ${wrong.join('\n  ')}`); process.exitCode = 1; }

/** The middle of width and height of what can be seen, in hundredths of the frame: [first form, second, last]. Faint light and whatever is clipped away do not count, so getBBox() is no help. */
async function measure() {
  const server = await startServer(0), browser = await chromium.launch({ channel: 'chrome' });
  try {
    const page = await browser.newPage();
    await page.goto(`http://localhost:${server.address().port}/dev/harness.html?game=_template`);
    return await page.evaluate(async () => {
      const { CREATURES, creature, isDrawn, loadCreature } = await import('/js/games/packmates/art/creatures.js'), N = 240, out = {};
      const ink = Object.assign(document.createElement('canvas'), { width: N, height: N }).getContext('2d', { willReadFrequently: true });
      const seen = async (svg) => {
        const url = URL.createObjectURL(new Blob([(svg.includes('xmlns=') ? svg : svg.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"')).replace('<svg', `<svg width="${N}" height="${N}"`)], { type: 'image/svg+xml' })), img = new Image();
        img.src = url;
        await img.decode();
        URL.revokeObjectURL(url);
        ink.clearRect(0, 0, N, N);
        ink.drawImage(img, 0, 0, N, N);
        const { data } = ink.getImageData(0, 0, N, N);
        let left = N, right = 0, top = N, bottom = 0;
        for (let i = 0; i < N * N; i++) if (data[i * 4 + 3] > 200) { const x = i % N, y = Math.floor(i / N); left = Math.min(left, x); right = Math.max(right, x + 1); top = Math.min(top, y); bottom = Math.max(bottom, y + 1); }
        return Math.round(((right - left + bottom - top) / 2 / N) * 100);
      };
      for (const [id, { kind }] of Object.entries(CREATURES)) {
        out[id] = [];
        for (const form of kind === 'pet' && id !== 'sprout' ? [1, 2, 3] : [1]) {
          await loadCreature(id, form);
          out[id].push(isDrawn(id, form) ? await seen(creature(id, form, `m${id}${form}`)) : 95);
        }
      }
      return out;
    });
  } finally { await browser.close(); server.close(); }
}
if (!dry) {
  const rows = Object.entries(await measure()).map(([id, list]) => `${id}: [${list.join(', ')}]`), lines = [];
  for (let i = 0; i < rows.length; i += 6) lines.push(`  ${rows.slice(i, i + 6).join(', ')},`);
  await writeFile(join(to, 'fill.js'), `// How much of its frame each drawing fills, form by form: the middle of its width and its height, in hundredths.\n// Written by dev/packmates-art.mjs whenever new drawings come in.\nexport const FILL = {\n${lines.join('\n')}\n};\n`);
  console.log(`${rows.length} measured`);
}
