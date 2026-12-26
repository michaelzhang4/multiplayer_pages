// Everything that is still running, as a chip: a sign, a number, and one dot for each turn it has left. And what its card says.
import { el } from '../../core/dom.js';
import { SIGNS } from './art.js';
import { GEM_NAMES } from './board.js';
import { coming, count, fewer, kindOf, people, sentencesFor } from './effects.js';

const turns = (n) => count(n, 'turn');

/** key -> (n, p, burn) => [sign, number beside it, turns left (0: until it is used), title, what it means now]. `p`: see `people` in effects.js, and `home` */
const RUNNING = {
  burning: (n, p, burn) => ['flame', burn ? `−${burn}` : '', n, `On fire for ${turns(n)}`, `${p.You} ${p.take} ${burn} damage at the start of ${coming(n, p.own)}.`],
  slow: (n, p) => ['swap', `−${n}`, 1, `${count(n, 'swap')} less`, `${p.You} ${p.have} ${fewer(n, p.own)}.`],
  haste: (n, p) => ['swap', '+1', n, `1 more swap for ${turns(n)}`, `${p.You} ${p.have} 1 more swap in ${coming(n, p.own)}.`],
  held: (n, p) => ['snow', '', n, `No moves for ${turns(n)}`, `${p.Your} monsters cannot use any moves for ${turns(n)}.`, 'Swapping and evolving still work.'],
  again: (n, p) => ['again', '', 0, 'Another turn', `After this turn ${p.you} ${p.have} another one.`],
  double: (_, { home }) => ['double', '', 0, 'Matches count twice', ...sentencesFor([{ double: true }], { home })],
  next: (n, p) => ['sword', `+${n}`, 0, `Next attack +${n} per hit`, `Every hit of ${p.your} next attack deals ${n} more damage, whichever monster makes it.`],
  rage: (n, p) => ['sword', `+${n}`, 0, `+${n} per hit`, `Every hit of ${p.your} monsters deals ${n} more damage.`],
};
export const KEYS = Object.keys(RUNNING);

const dots = (n) => (n > 0 ? el('span', { class: 'mm-dots' }, Array.from({ length: Math.min(n, 6) }, () => el('i', {}))) : null);

/** @param {string} key  one of KEYS */
export function chip(key, n, burn = 0) {
  const [sign, text, left, title] = RUNNING[key](n, people(true), burn);
  return el('span', { class: `mm-chip is-${key}`, role: 'img', 'aria-label': title }, el('i', { html: SIGNS[sign] }), text && el('b', {}, text), dots(left));
}

/** What an arena and a last form can give: [sign, or the letter of a gem, number beside it, turns it lasts] */
const GIVES = {
  heal: ({ heal }) => ['heart', `+${heal}`], max: ({ max }) => ['heart', `+${max}`], hold: ({ hold }) => ['snow', '', hold], shield: ({ shield }) => ['shield', `+${shield}`], blast: ({ blast }) => ['burst', `−${blast}`], burn: ({ burn, turns }) => ['flame', `−${burn}`, turns],
  charge: ({ charge }) => ['charge', `+${charge}`], slow: ({ slow }) => ['swap', `−${slow}`], paint: ({ paint, n }) => [paint, `${n}`], drain: ({ drain }) => ['drain', `−${drain}`], haste: ({ haste }) => ['swap', '+1', haste],
  next: ({ next }) => ['sword', `+${next}`], rage: ({ rage }) => ['sword', `+${rage}`], swaps: ({ swaps }) => ['swap', `+${swaps}`], again: () => ['again', ''], double: () => ['double', ''],
  freeze: ({ freeze }) => ['snow', `${freeze}`], clear: ({ clear, n }) => ['gems', clear === 'area' ? `${n}×${n}` : n ? `${n}` : ''], steal: ({ steal }) => ['B', `+${steal}`], payback: ({ payback }) => ['back', `${payback}`],
};
export const signsOf = (effects) => effects.map((e) => GIVES[kindOf(e)](e));
/** One of these signs, and all of them with their numbers. `gem(g)` draws a gem. */
export const drawn = (sign, gem) => SIGNS[sign] ?? gem(sign);
export const gifts = (effects, gem) => signsOf(effects).flatMap(([sign, text, left]) => [el('i', { html: drawn(sign, gem) }), text && el('b', {}, text), dots(left)]);

/** What the card of a chip says. `who`: { mine, name } of the player it runs for, and the colour at `home` in the arena. */
export function signCard(key, n, who, burn = 0) {
  const [, , , title, ...lines] = RUNNING[key](n, { ...people(who.mine, who.name), home: who.home }, burn);
  return { title, lines };
}
/** The same for the history, where it is only a word for what it was. */
const WAS = {
  steal: (n) => `${n} ${n === 1 ? 'berry' : 'berries'} stolen`, drain: (n) => `${n} charge taken away`, ice: (n) => `${count(n, 'gem')} frozen`,
  charge: (n) => `${n} charge`, swaps: (n) => count(n, 'more swap'), gems: (n) => `${count(n, 'gem')} collected`,
};
for (const [g, name] of Object.entries(GEM_NAMES)) WAS[g] = (n) => `${count(n, 'gem')} turned into ${g !== '*' ? name : n === 1 ? 'a rainbow gem' : 'rainbow gems'}`;
export const pastCard = (key, n) => ({ title: WAS[key]?.(n) ?? RUNNING[key](n, people(true), 0)[3], lines: [] });
export const shieldCard = (n, who) => ({ title: `${n} shield`, lines: [`Takes damage before ${people(who.mine, who.name).your} health does, and stays until it is used up.`] });
export const moonCard = (left) => ({ title: 'The red moon', lines: left > 0 ? [`Rises in ${turns(left)}.`, 'From then on every attack deals double damage.'] : ['Every attack deals double damage.'] });
