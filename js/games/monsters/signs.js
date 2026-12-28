// Everything that is still running, as a chip: a sign, a number, and one dot for each turn it has left. And what its card says.
import { el } from '../../core/dom.js';
import { SIGNS } from './art.js';
import { GEM_NAMES } from './board.js';
import { count, fewer, kindOf, people, sentencesFor } from './effects.js';

const turns = (n) => count(n, 'turn');

/** key -> (n, p) => [sign, number beside it, turns left (0: until it is used), title, what it means now]. `p`: see `people` in effects.js, and `grows` of that player */
const RUNNING = {
  burn: (n, p) => ['flame', `${n}`, 0, `${n} burn`, `${p.You} ${p.take} ${n} damage at the start of ${p.own} next turn, and ${p.grows ? `${p.grows} more` : '1 less'} every turn after that.`],
  grows: (n, p) => ['grows', '', 0, 'The burn grows', `After its damage the burn on ${p.you} goes up by ${n} every turn, not down by 1.`],
  hot: (n, p) => ['hot', `+${n}`, 0, 'Hot berries', `Every berry ${p.you} ${p.mine ? 'collect' : 'collects'} adds ${n} burn to ${p.mine ? 'you' : 'them'}.`],
  spikes: (n, p) => ['spikes', `${n}`, 0, count(n, 'spike'), `Every hit ${p.foe} ${p.mine ? 'lands' : 'land'} on ${p.you} costs ${p.mine ? 'them' : 'you'} ${n} damage.`],
  ticks: (n, p) => ['ticks', `+${n}`, 0, `+${count(n, 'spike')} per swap`, `${p.You} ${p.get} ${count(n, 'spike')} every time ${p.foe} ${p.mine ? 'swaps' : 'swap'} two gems.`],
  stand: (n, p) => ['stand', '', 0, 'Last stand', `Once, at 0 health, ${p.you} ${p.mine ? 'are' : 'is'} not beaten, but back with ${n}% of ${p.own} maximum.`],
  firm: (n, p) => ['firm', '', 0, 'The ice stays', `Ice of ${p.your} monsters does not melt. It stays until the gem in it is gone.`],
  zaps: (n, p) => ['zaps', `${n}`, 0, `Matches zap for ${n}`, `Every match of 4 or more zaps ${p.foe} for ${n} damage, and so does every match of a chain reaction.`],
  sparks: (n, p) => ['sparks', `+${n}`, 0, `+${n} burn per hit`, `Every hit of ${p.your} monsters adds ${n} burn to ${p.foe}.`],
  bridge: (n, p) => ['bridge', '', 0, n > 1 ? 'The bridge is down' : 'The bridge is up', `The first hit in each of ${p.foes} turns does nothing at all.`, ...(n > 1 ? [`It has stopped one, and goes up again when ${p.foes} next turn begins.`] : [])],
  slow: (n, p) => ['swap', `−${n}`, 1, `${count(n, 'swap')} less`, `${p.You} ${p.have} ${fewer(n, p.own)}.`],
  held: (n, p) => ['snow', '', n, `No moves for ${turns(n)}`, `${p.Your} monsters cannot use any moves for ${turns(n)}.`, 'Swapping and evolving still work.'],
  again: (n, p) => ['again', '', 0, 'Another turn', `After this turn ${p.you} ${p.have} another one.`],
  double: () => ['double', '', 0, 'Matches count twice', ...sentencesFor([{ double: true }])],
  next: (n, p) => ['sword', `+${n}`, 0, `Next attack +${n} per hit`, `Every hit of ${p.your} next attack deals ${n} more damage, whichever monster makes it.`],
  rage: (n, p) => ['sword', `+${n}`, 0, `+${n} per hit`, `Every hit of ${p.your} monsters deals ${n} more damage.`],
};
export const KEYS = Object.keys(RUNNING);

const dots = (n) => (n > 0 ? el('span', { class: 'mm-dots' }, Array.from({ length: Math.min(n, 6) }, () => el('i', {}))) : null);

/** @param {string} key  one of KEYS */
export function chip(key, n) {
  const [sign, text, left, title] = RUNNING[key](n, people(true));
  return el('span', { class: `mm-chip is-${key}`, role: 'img', 'aria-label': title }, el('i', { html: SIGNS[sign] }), text && el('b', {}, text), dots(left));
}

/** What an arena and an evolution can give: [sign, or the letter of a gem, number beside it, turns it lasts] */
const GIVES = {
  heal: ({ heal }) => ['heart', `+${heal}`], max: ({ max }) => ['heart', `+${max}`], hold: ({ hold }) => ['snow', '', hold], shield: ({ shield }) => ['shield', `+${shield}`], blast: ({ blast }) => (blast.per ? ['spikes', ''] : ['burst', `−${blast}`]), spikes: ({ spikes }) => ['spikes', `+${spikes}`], bridge: () => ['bridge', ''], burn: ({ burn }) => ['flame', `+${burn}`],
  charge: ({ charge }) => ['charge', `+${charge}`], tap: ({ tap }) => [tap, '+'], slow: ({ slow }) => ['swap', `−${slow}`], paint: ({ paint, n }) => [paint === 'same' ? 'spread' : paint, `${n}`], drain: ({ drain, keep }) => ['drain', keep && drain !== 'all' ? `+${drain}` : drain === 'all' ? '' : `−${drain}`],
  ticks: ({ ticks }) => ['ticks', `+${ticks}`], grows: () => ['grows', ''], sparks: ({ sparks }) => ['sparks', `+${sparks}`], stand: () => ['stand', ''], firm: () => ['firm', ''], zaps: ({ zaps }) => ['zaps', `+${zaps}`],
  next: ({ next }) => ['sword', `+${next}`], rage: ({ rage }) => ['sword', `+${rage}`], swaps: ({ swaps }) => ['swap', `+${swaps}`], again: () => ['again', ''], double: () => ['double', ''],
  freeze: ({ freeze }) => ['snow', `${freeze}`], clear: ({ clear, n, gem }) => (clear in SIGNS ? [clear, n > 1 ? `×${n}` : ''] : [clear === 'some' && gem ? gem : 'gems', clear === 'area' ? `${n}×${n}` : n ? `${n}` : '']), steal: ({ steal }) => ['B', `+${steal}`],
};
export const signsOf = (effects) => effects.map((e) => GIVES[kindOf(e)](e));
/** One of these signs, and all of them with their numbers. `gem(g)` draws a gem. */
export const drawn = (sign, gem) => SIGNS[sign] ?? gem(sign);
export const gifts = (effects, gem) => signsOf(effects).flatMap(([sign, text, left]) => [el('i', { html: drawn(sign, gem) }), text && el('b', {}, text), dots(left)]);

/** What the card of a chip says. `who`: { mine, name } of the player it runs for, and `grows` as it is in the state, for burn. */
export function signCard(key, n, who) {
  const [, , , title, ...lines] = RUNNING[key](n, { ...people(who.mine, who.name), grows: who.grows });
  return { title, lines };
}
/** The same for the history, where it is only a word for what it was. */
const WAS = {
  steal: (n) => `${n} ${n === 1 ? 'berry' : 'berries'} stolen`, drain: (n) => `${n} charge taken away`, rob: (n) => `${n} charge stolen`, ice: (n) => `${count(n, 'gem')} frozen`,
  heat: (n) => `${n} burn from hot berries`, given: (n) => `${count(n, 'spike')} for the other side, from swaps`, zap: (n) => `${n} damage from zaps`, charge: (n) => `${n} charge`, swaps: (n) => count(n, 'more swap'), gems: (n) => `${count(n, 'gem')} collected`,
};
for (const [g, name] of Object.entries(GEM_NAMES)) WAS[g] = (n) => `${count(n, 'gem')} turned into ${g !== '*' ? name : n === 1 ? 'a rainbow gem' : 'rainbow gems'}`;
/** What happened by itself, for the history. */
export const deepCard = ({ mine, name }, n) => ({ title: 'Deep freeze', lines: [`Nothing was left to match, so all ice shattered and ${mine ? 'you' : name} collected ${count(n, 'gem')}.`] });
export const stoodCard = ({ mine, name }, n) => ({ title: 'Last stand', lines: [`${mine ? 'You were' : `${name} was`} at 0 health, and came back with ${n}.`] });
export const pastCard = (key, n) => ({ title: WAS[key]?.(n) ?? RUNNING[key](n, people(true))[3], lines: [] });
export const shieldCard = (n, who) => ({ title: `${n} shield`, lines: [`Takes damage before ${people(who.mine, who.name).your} health does, and stays until it is used up.`] });
/** How close the ice is to its goal: `n` swaps still match something for whoever it holds up. `who`: { mine, name } of its owner, `foe`: the name of the other one. */
export function iceCard(n, { mine, name }, foe, thin = false) {
  const p = people(mine, name), left = `${n || 'no'} ${n === 1 ? 'match' : 'matches'} left`;
  return { title: 'Deep freeze', lines: [mine ? `${foe} has ${left}.` : `You have ${left}.`, `${n ? 'If there is none' : 'If that is still so'} when ${p.your} turn begins, all ice shatters and ${p.own} monsters collect it.`, `${mine ? `${foe} cannot` : 'You cannot'} move frozen gems, but can match others with them.`, ...(thin ? ['Ice with cracks melts as this turn ends.'] : [])] };
}
export const moonCard = (left) => ({ title: 'The red moon', lines: left > 0 ? [`Rises in ${turns(left)}.`, 'From then on every attack deals double damage.'] : ['Every attack deals double damage.'] });
