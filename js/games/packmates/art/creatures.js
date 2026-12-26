// Every creature of the game: its type, how large it is drawn, whether it floats, and the loader of the drawings. A file is fetched once, when
// somebody needs it. Everybody looks to the right, and the game mirrors the wild ones.
//
// In the last land any of 31 pets can lie in a shop, so a shop has to do with their first forms alone: every form has a file of its own, pets/<id>.<form>.js.
// The first form of the 18 older pets belongs to Monster Match and stays there. The six younger starters have one file with all three, because the first page
// shows the last one, too. The wild ones have one with the only form they have. dev/packmates-art.mjs brings new drawings in.
// All of it is our own fixed markup. What comes from the partner's page only ever chooses between these drawings, after vet.js.
import { FILL } from './fill.js';

/** Light, main and dark tone of each type. */
export const TONES = {
  fire: ['#ffb454', '#ff5b3d', '#b8263f'], water: ['#9fe0ff', '#3f9dff', '#2453c9'], leaf: ['#b7f28a', '#4fc562', '#1d7f58'],
  spark: ['#fff3a8', '#ffd23f', '#d8801f'], stone: ['#d8cbb8', '#a39a9c', '#5d5a73'], sky: ['#f2fbff', '#a9dcff', '#6c9be0'], dark: ['#dcb8ff', '#7a55d8', '#2b1d70'],
};

/** A drawing is a square of so many units. That is also how large they are next to each other. */
export const SIZES = { pet: 240, small: 240, elite: 320, boss: 480 };

const FLIES = [1, 2, 3], one = (kind, type, floats = []) => ({ kind, type, size: SIZES[kind], floats });
const pet = (type, floats) => one('pet', type, floats), wild = (kind) => (type, flies) => one(kind, type, flies ? FLIES : []);
const small = wild('small'), elite = wild('elite'), boss = wild('boss');
/** `floats`: the forms in which it has no feet on the ground. */
export const CREATURES = {
  cinderpaw: pet('fire'), fizzlet: pet('fire'), tindino: pet('fire'), finlet: pet('water'), foalm: pet('water'), lapup: pet('water'),
  sporling: pet('leaf'), rosebuddy: pet('leaf'), squoak: pet('leaf'),
  snipkin: pet('stone'), beatkin: pet('spark'), twigator: pet('leaf'), fusling: pet('fire'), embercrow: pet('sky', [2]),
  inkpip: pet('water'), snaplet: pet('leaf'), kilnling: pet('stone'), nebkit: pet('dark'), voltray: pet('sky', FLIES),
  narlet: pet('water'), coilbit: pet('spark'), tockling: pet('dark'), voidling: pet('dark', [3]), prismite: pet('stone'),
  nuggoink: pet('stone'), berribat: pet('dark'), bulbug: pet('spark', FLIES), dambino: pet('water'),
  emberant: pet('fire'), pinecurl: pet('leaf'), brrdling: pet('water'), fuzzap: pet('spark'), dawnling: pet('sky'),
  peaglow: pet('sky'), flickeleon: pet('spark'), sprunk: pet('leaf'), hearthpup: pet('fire'), flamselfly: pet('fire', FLIES),
  sprout: pet('leaf'), // it stands up where a Sporling fell, and is in no shop

  ottangle: small('leaf'), grumbuoy: small('water'), lullamp: small('spark', true), anchorus: elite('stone'), regalgae: elite('leaf'), regattack: elite('water', true),
  beamouth: boss('spark', true), nautilstrom: boss('water', true), tortoracle: boss('stone'),
  magmalade: small('fire'), rascoot: small('dark'), hogsidian: small('stone'), haetaegis: elite('stone'), pyrantula: elite('fire'), wispanther: elite('dark'),
  ashcendant: boss('fire', true), obscuram: boss('dark'), rockabilla: boss('stone'),
  kitewake: small('sky', true), vaneglory: small('spark'), cometsune: small('dark', true), stampedo: elite('sky'), voltigris: elite('spark'), ibexcelsior: elite('stone', true),
  rocumulus: boss('sky', true), thunderhart: boss('spark'), moonarch: boss('dark', true),
};
export const isCreature = (id) => typeof id === 'string' && Object.hasOwn(CREATURES, id);
export const floats = (id, form = 1) => CREATURES[id].floats.includes(form);
/** How large each of the three forms is in its place: three equal steps, whatever the drawing itself fills of its frame. */
const STEP = [0, 0.74, 0.87, 1.04];
/** So many times the drawing has to be enlarged for that. */
export const fit = (id, form = 1) => (id === 'sprout' ? 0.62 : CREATURES[id].kind === 'pet' ? STEP[form] : 0.98) / ((FILL[id]?.[form - 1] ?? 95) / 100);

/** The older ones, and those with everything in one file, see above. */
const WHOLE = new Set(['fizzlet', 'foalm', 'lapup', 'rosebuddy', 'squoak', 'tindino', 'sprout']);
export const OLD = new Set(['beatkin', 'cinderpaw', 'coilbit', 'embercrow', 'finlet', 'fusling', 'inkpip', 'kilnling', 'narlet', 'nebkit', 'prismite', 'snaplet', 'snipkin', 'sporling', 'tockling', 'twigator', 'voidling', 'voltray']);
const FORM = ['base', 'evolved', 'final'];
const drawn = new Map(), asked = new Map(); // `${id}.${form}` -> (u) => svg,  file -> { first, last }, see fetched

/** Stands in while a drawing is on its way, and if it never comes. */
function placeholder(id, form) {
  const { size, type } = CREATURES[id], [, main, dark] = TONES[type], s = (size / 240) * (size > 240 ? 0.95 : [0, 0.66, 0.84, 0.95][form] ?? 0.9);
  return `<svg viewBox="0 0 ${size} ${size}" aria-hidden="true"><g data-part="body" transform="translate(${size / 2} ${size * 0.93}) scale(${s})"><path d="M-86 0C-100-92-52-144 2-144C56-144 100-92 86 0Z" fill="${main}" stroke="${dark}" stroke-width="6"/><g fill="${dark}"><circle cx="8" cy="-82" r="10"/><circle cx="48" cy="-82" r="10"/></g></g></svg>`;
}

const known = (id, form) => (CREATURES[id].kind === 'pet' && id !== 'sprout' ? Math.min(3, Math.max(1, form)) : 1);
/** SVG of a creature in one of its forms. `u` keeps the ids inside apart: every drawing on the page needs another one. */
export const creature = (id, form, u) => (drawn.get(`${id}.${known(id, form)}`) ?? (() => placeholder(id, known(id, form))))(u);
export const isDrawn = (id, form = 1) => drawn.has(`${id}.${known(id, form)}`);

const FILES = { // written out, so that nothing but these three folders can ever be asked for
  old: (id, more) => import(`../../monsters/art/${id}.js${more}`), pets: (id, more) => import(`./pets/${id}.js${more}`), wild: (id, more) => import(`./wild/${id}.js${more}`),
};
const AGAIN_MS = [1000, 4000]; // a server refuses a file now and then: so long after each failure it is asked for again
let again = 0;
/** Two promises, and neither ever fails. `first`: the file is there, or it was refused. `last`: it is there, or it was refused every time. */
function fetched(folder, file, take) {
  const key = `${folder}/${file}`, get = (more = '') => FILES[folder](file, more).then((m) => { take(m.default); return true; }).catch(() => false);
  if (!asked.has(key)) {
    const first = get(), last = first.then(async (there) => {
      for (const ms of AGAIN_MS) if (!there) { await new Promise((ok) => { setTimeout(ok, ms); }); there = await get(`?again=${again += 1}`); } // another address each time: a browser may remember that one has failed
      if (!there) asked.delete(key); // the next one who needs it begins anew
    });
    asked.set(key, { first, last });
  }
  return asked.get(key);
}
const keep = (id, forms, from) => (m) => forms.forEach((form, i) => { if (typeof m[from[i]] === 'function') drawn.set(`${id}.${form}`, m[from[i]]); });
/** Where the drawing of this form is: [which folder, which file, which forms are in it]. */
export function placeOf(id, form = 1) {
  const n = known(id, form);
  if (CREATURES[id].kind !== 'pet') return ['wild', id, [1]];
  if (WHOLE.has(id)) return ['pets', id, [1, 2, 3]];
  return n === 1 && OLD.has(id) ? ['old', id, [1]] : ['pets', `${id}.${n}`, [n]];
}
function fileOf(id, form) {
  if (!isCreature(id) || isDrawn(id, form)) return null;
  const [folder, file, forms] = placeOf(id, form);
  return fetched(folder, file, keep(id, forms, folder === 'wild' ? ['draw'] : forms.map((n) => FORM[n - 1])));
}
/** Fetches the drawing of one form. The promise never fails and nobody waits long for it: if the server refuses the file, there is the placeholder. */
export const loadCreature = (id, form = 1) => fileOf(id, form)?.first ?? Promise.resolve();
/** For whoever stays on the page with a placeholder: `then` once the drawing has come after all. If it never does, nothing happens. */
export const drawnLater = (id, form, then) => { if (isCreature(id)) (fileOf(id, form)?.last ?? Promise.resolve()).then(() => { if (isDrawn(id, form)) then(); }); };
