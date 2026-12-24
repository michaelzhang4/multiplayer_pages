// Everything that is still running, as a chip: a sign, a number, and one dot for each turn it has left. And what its card says.
import { el } from '../../core/dom.js';
import { SIGNS } from './art.js';
import { people } from './effects.js';

const turns = (n) => (n === 1 ? '1 turn' : `${n} turns`);
const coming = (n, p) => (n === 1 ? `${p.own} next turn` : `each of ${p.own} next ${n} turns`);

/** key -> (n, p, burn) => [sign, number beside it, turns left (0: until it is used), title, what it means now]. `p`: see `people` in effects.js */
const RUNNING = {
  burning: (n, p, burn) => ['flame', burn ? `−${burn}` : '', n, `On fire for ${turns(n)}`, `${p.You} ${p.take} ${burn} damage at the start of ${coming(n, p)}.`],
  slow: (n, p) => ['swap', `−${n}`, 1, `${n} swap less`, `${p.You} ${p.have} ${n} swap less in ${p.own} next turn.`],
  haste: (n, p) => ['swap', '+1', n, `1 more swap for ${turns(n)}`, `${p.You} ${p.have} 1 more swap in ${coming(n, p)}.`],
  held: (n, p) => ['snow', '', n, `No moves for ${turns(n)}`, `${p.Your} monsters cannot use any moves for ${turns(n)}.`, 'Swapping and evolving still work.'],
  again: (n, p) => ['again', '', 0, 'Another turn', `After this turn ${p.you} ${p.have} another one.`],
  double: () => ['double', '', 0, 'Gems count twice', 'Until this turn ends every gem counts twice, for charge and for berries.'],
  next: (n, p) => ['sword', `+${n}`, 0, `Next attack +${n}`, `The first hit of ${p.your} next attack deals ${n} more damage, whichever monster makes it.`],
  rage: (n, p) => ['sword', `+${n}`, 0, `Every attack +${n}`, `The first hit of every attack of ${p.your} monsters deals ${n} more damage.`],
};
export const KEYS = Object.keys(RUNNING);

const dots = (n) => (n > 0 ? el('span', { class: 'mm-dots' }, Array.from({ length: Math.min(n, 6) }, () => el('i', {}))) : null);

/** @param {string} key  one of KEYS */
export function chip(key, n, burn = 0) {
  const [sign, text, left, title] = RUNNING[key](n, people(true), burn);
  return el('span', { class: `mm-chip is-${key}`, role: 'img', 'aria-label': title }, el('i', { html: SIGNS[sign] }), text && el('b', {}, text), dots(left));
}

/** What the card of a chip says. `who`: { mine, name } of the player it runs for. */
export function signCard(key, n, who, burn = 0) {
  const [, , , title, ...lines] = RUNNING[key](n, people(who.mine, who.name), burn);
  return { title, lines };
}
/** The same for the history, where it is only a word for what it was. */
export const pastCard = (key, n) => ({
  title: key === 'steal' ? `${n} ${n === 1 ? 'berry' : 'berries'} stolen` : key === 'drain' ? `${n} charge taken away` : key === 'ice' ? `${n} ${n === 1 ? 'gem' : 'gems'} frozen` : RUNNING[key](n, people(true), 0)[3],
  lines: [],
});
export const shieldCard = (n, who) => ({ title: `${n} shield`, lines: [`Takes damage before ${people(who.mine, who.name).your} health does, and stays until it is used up.`] });
export const moonCard = (left) => ({ title: 'The red moon', lines: left > 0 ? [`Rises in ${turns(left)}.`, 'From then on every attack deals double damage.'] : ['Every attack deals double damage.'] });
