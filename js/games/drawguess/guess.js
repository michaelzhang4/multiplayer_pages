// Does a guess name the answer? Case, accents, articles, plurals, spaces and hyphens never matter. The answer may sit inside
// a longer sentence. A long word may have one typo, unless that makes another word. Everything else is for the artist to decide.
import { EASY, HARD, SITUATIONS, SUBJECTS } from './words.js';

export const MAX_GUESS = 60; // characters
const LONG = 6; // letters a word needs before a typo is forgiven; five for two swapped neighbours

const SKIP = new Set(['a', 'an', 'the', 'and']); // so 'bow & arrow' and 'bow arrow' are fine too
const LETTERS = { ß: 'ss', æ: 'ae', œ: 'oe', ø: 'o', đ: 'd', ð: 'd', þ: 'th', ł: 'l', ı: 'i' };

/** What the partner typed, safe to store and show: one line, no control characters, no towers of accents, not too long. */
export function tidy(text) {
  if (typeof text !== 'string') return '';
  const line = text.slice(0, 400).normalize('NFC').replace(/[\p{C}\p{Zl}\p{Zp}\s]+/gu, ' ').replace(/(\p{M}{2})\p{M}+/gu, '$1').trim();
  return [...line].slice(0, MAX_GUESS).join('').trim();
}

/** Lower-case words without accents, punctuation and articles. */
export function tokens(text) {
  const plain = text.normalize('NFKD').replace(/\p{M}+/gu, '').toLowerCase().replace(/[ßæœøđðþłı]/g, (c) => LETTERS[c]).replace(/['’‘`´]/g, '');
  const all = plain.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  const rest = all.filter((w) => !SKIP.has(w));
  return rest.length ? rest : all;
}

const IRREGULAR = {
  mice: 'mouse', geese: 'goose', teeth: 'tooth', feet: 'foot', children: 'child', people: 'person', oxen: 'ox', cacti: 'cactus', octopi: 'octopus',
  wolves: 'wolf', leaves: 'leaf', knives: 'knife', loaves: 'loaf', shelves: 'shelf', elves: 'elf', calves: 'calf', hooves: 'hoof', scarves: 'scarf', wives: 'wife', thieves: 'thief',
  halves: 'half', dwarves: 'dwarf', skis: 'ski', taxis: 'taxi', bikinis: 'bikini', yetis: 'yeti', emus: 'emu', tutus: 'tutu', menus: 'menu', dominos: 'domino',
};

/** Singular and plural end up the same. The result does not have to be a word, both sides go through here. */
export function stem(word) {
  let w = Object.hasOwn(IRREGULAR, word) ? IRREGULAR[word] : word;
  if (w.length > 4 && w.endsWith('men')) w = `${w.slice(0, -3)}man`; // snowmen, firemen
  if (w.length > 3 && w.endsWith('s') && !/(?:ss|us|is)$/.test(w)) w = w.slice(0, -1);
  if (w.length > 3 && /(?:s|x|z|ch|sh|o)e$/.test(w)) return w.slice(0, -1); // boxes and box, potatoes and potato, horses and horse
  if (w.length > 3 && w.endsWith('ie')) return `${w.slice(0, -2)}y`; // cherries and cherry, cookies and cookie
  return w;
}

const together = (words) => stem(words.join(''));
const oneByOne = (words) => words.map(stem).join(' ');

const cache = new Map();
function prepared(variant) {
  if (!cache.has(variant)) { const words = tokens(variant); cache.set(variant, { size: words.length, key: together(words), stems: oneByOne(words) }); }
  return cache.get(variant);
}

// Every answer in the lists. A guess that is exactly one of these is that word, not a misspelt other one.
const DICTIONARY = new Set([...EASY, ...HARD, ...SUBJECTS, ...SITUATIONS].flatMap((w) => w.all).map((v) => prepared(v).key));

// Real words that are one letter away from an answer and in no list: also not a typo.
const REAL = new Set(('handle cattle bride casket mutton barrow hustle bustle rustle jungles throng monkeys donkeys cutter gutter mustard bastard custard muster master plaster blaster '
  + 'flatter flattery clatter planter granite pirates gravy pilot pillar pillow willow mellow yellow shallow swallow fallow wallow bellow fellow follow hollow lacket packet socket pocket docket racket '
  + 'cricket bracket brackets ticket thicket wicket picket widow kindle bundle fiddle riddle middle puddle paddle saddle meddle peddle muddle cuddle huddle candid canteen carton cartoon '
  + 'mountains fountains captain curtail certain bandana badger ladder bladder adder madder gladder sadder leather weather feather heather father lather gather rather bather tether whether '
  + 'flowers flower flows power tower shower slower grower glower lower mower bower cower strange orange range garage sausages message massage passage postage portage cottage '
  + 'button buttons batten bitten kitten mitten rotten cotton gotten spoken broken token blanket planet plant plane planed tablet table cable fable gable stable staple maple sample simple dimple pimple '
  + 'temple tempo circle circus cycle tackle tickle pickle nickel sickle fickle buckle knuckle chuckle freckle sparkle speckle spectacle tentacle obstacle vehicle bicycles icicle article particle '
  + 'marker market basket gasket biscuits bucket bouquet banquet trumpets trumpeter crumpet limpet carpet scarlet starlet charlie violet violets pistol piston cushions fashion '
  + 'dragoon dragons wagon flagon crater creator grater greater treater theater skater skates scooters shooter hooter looter rooter router doctor factor actor tractors traitor trailer tailor '
  + 'sailors jailor failure anchors author castles hassle tassel wrestle nestle pestle trestle whistler thistle bristle gristle missile mission vision version lesion legion region religion '
  + 'python pylon nylon salon talon melon felon colon baron barons bacon beacon reason season treason person parson prison poison pigeons widgeon surgeon sturgeon dungeon luncheon '
  + 'camera cameras camels cancel chancel channel flannel tunnel funnel kennel fennel vessel tinsel weasel easel diesel parcel morsel mussel muscle '
  + 'panther panthers another brother bother mother moth smother cloth clothe clothes chamber chambers timber limber lumber number slumber cucumber plumbers '
  + 'pants plants paints points prints pines spines shrines spider spiders slider rider wider cider glider bidder kidder skiers sketches stretches switch snitch stitch twitch witches watches matches catches patches '
  + 'hockey jockeys turnkey hearth health wealth stealth breath breadth hearts beards heard heads boards beads broad braid bread breads brain brains brawn train trains strain stain staid stairs stars starts '
  + 'cheeky cheery sherry berry ferry merry marry carry curry hurry worry sorry lorry story storey stormy spoony spooky spoons spook school stool stools steel steal stream streams scream screams cream creams '
  + 'crown crowns brown drown frown clowns grown growl prowl scowl shovels hovel novel navel gavel gravel grovel travel towels bowels vowels trowel jewels sewers sewer '
  + 'butterflies batteries pottery lottery flattery battered buttery slippery slipper slippers clipper clippers flipper flippers skipper zippers dipper ripper kipper pepper popper hopper copper chopper choppers whopper topper stopper '
  + 'giraffes sheriff tariff castaway sandwiches sandwich witch sandy candy dandy handy randy caddy daddy paddy buddy muddy ruddy bunny funny sunny runny penny jenny '
  + 'zebras cobras library february strawberries raspberry raspberries blueberry blueberries cranberry gooseberry blackberry mulberry elderberry burglars burglary jugular juggler jungle jingle single tingle mingle dangle tangle jangle mangle '
  + 'magicians musician physician politician magical musical medical comical conical topical tropical typical optical vertical '
  + 'pumpkins bumpkin napkin lambskin robots robin rabbits rabbit cabbage rabble rubble rubber rubbers bubble bobble gobble cobble wobble hobble nobble pebble dabble babble gabble scrabble '
  + 'lantern lanterns eastern western pattern patter platter splatter splutter shutter shatter scatter chatter smatter smarter charter chapter carter garter martyr barter darter tartar').split(' '));

/** Is b one insertion, deletion, replacement or swap of neighbours away from a? */
export function oneTypo(a, b) {
  if (a === b || Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  const from = (s, k) => s.slice(k);
  if (a.length === b.length) return from(a, i + 1) === from(b, i + 1) || (a[i] === b[i + 1] && a[i + 1] === b[i] && from(a, i + 2) === from(b, i + 2));
  return a.length > b.length ? from(a, i + 1) === from(b, i) : from(a, i) === from(b, i + 1);
}
const swapped = (a, b) => a.length === b.length && oneTypo(a, b) && [...a].sort().join('') === [...b].sort().join('');

/** Every run of words in a guess, as { at, end, key, stems }. */
function runs(text) {
  const words = tokens(text).slice(0, 30), out = [];
  for (let at = 0; at < words.length; at++) {
    for (let end = at + 1; end <= Math.min(words.length, at + 7); end++) {
      const part = words.slice(at, end);
      out.push({ at, end, raw: part.join(''), key: together(part), stems: oneByOne(part) });
    }
  }
  return out;
}

/** @param {string[]} variants  the answer and everything else that counts as it */
export function matches(variants, text) {
  const answers = variants.map(prepared), keys = new Set(answers.map((a) => a.key));
  const all = runs(text);
  // "hot dog" is not a dog and "snow man" is no snow: words that form a longer answer belong to that one.
  const taken = all.filter((r) => DICTIONARY.has(r.key) && !keys.has(r.key));
  const free = (r) => !taken.some((t) => t.at <= r.at && t.end >= r.end && t.end - t.at > r.end - r.at);
  for (const r of all) {
    if (answers.some((a) => a.key === r.key || (a.size > 1 && a.stems === r.stems))) { if (free(r)) return true; continue; }
    if (DICTIONARY.has(r.key) || REAL.has(r.raw) || REAL.has(r.key)) continue;
    if (answers.some((a) => (a.key.length >= LONG && oneTypo(a.key, r.key)) || (a.key.length === LONG - 1 && swapped(a.key, r.key))) && free(r)) return true;
  }
  return false;
}

/** Two guesses that say the same. */
export const sameGuess = (a, b) => { const x = tokens(a).map(stem).join(''), y = tokens(b).map(stem).join(''); return x || y ? x === y : a === b; };
