// Every word about a half, in three lengths: `tiny` for a row on a phone, `card` for the card and the playback, `full` for whoever wants to
// know. The numbers come from halves.js, so no text can promise something else than what happens. `mine`: it fights on our side.
import { BODIES, HEADS } from './halves.js';
import { LIMIT, isChick } from './fight.js';

const WHEN = {
  hurt: { tiny: 'I am hurt', card: 'When I am hurt', full: 'Reacts when it is hurt and survives.' },
  friendFalls: { tiny: 'friend falls', card: 'When a friend falls', full: 'Reacts when a friend falls, even a chick.' },
  start: { tiny: 'fight starts', card: 'When the fight starts', full: 'Reacts once, when the fight starts.' },
  aheadReacts: { tiny: 'ahead reacts', card: 'When the animal ahead reacts', full: 'Reacts when the animal right ahead of it reacts.' },
  falls: { tiny: 'I fall', card: 'When I fall', full: 'Reacts when it falls.' },
  stronger: { tiny: 'I get stronger', card: 'When I get stronger', full: 'Reacts when its attack or its health goes up.' },
  enemyFalls: { tiny: 'enemy falls', card: 'When an enemy falls', full: 'Reacts when an enemy falls, even a chick.', yours: { tiny: 'yours falls', card: 'When one of yours falls', full: 'Reacts when one of yours falls, even a chick.' } },
  front: { tiny: 'I am in front', card: 'When I come to the front', full: 'Reacts when it comes to the front or starts there.' },
  aheadHurt: { tiny: 'ahead is hurt', card: 'When the animal ahead is hurt', full: 'Reacts when the animal right ahead of it is hurt and survives.' },
  secondClash: { tiny: 'every 2nd clash', card: 'After every second clash', full: 'Reacts after clash 2, 4, 6 and so on.' },
  enemyReacts: { tiny: 'enemy reacts', card: 'When an enemy reacts', full: 'Reacts when an enemy reacts.', yours: { tiny: 'yours reacts', card: 'When one of yours reacts', full: 'Reacts when one of yours reacts.' } },
  afterStop: { tiny: 'after the stop', card: 'After the stop', full: 'Reacts once, when the fight goes on after the stop.' },
};

const their = (mine) => (mine ? 'their' : 'your'), Their = (mine) => (mine ? 'Their' : 'Your');
const blows = (n) => (n > 1 ? `${n} blows` : 'blow');
const WHAT = {
  chick: { tiny: (n) => `${n}/${n} chick`, card: (n) => `a ${n}/${n} chick steps in front`, full: (n) => `A chick with ${n} attack and ${n} health steps in front of its line.` },
  last: { tiny: (n, m) => `${n} to ${their(m)} last`, card: (n, m) => `${n} damage to ${their(m)} last animal`, full: (n, m) => `${n} damage to ${their(m)} last animal.` },
  front: { tiny: (n, m) => `${n} to ${their(m)} front`, card: (n, m) => `${n} damage to ${their(m)} front`, full: (n, m) => `${n} damage to ${their(m)} front animal.` },
  behind: { tiny: (n) => (n > 1 ? `wakes next ${n}` : 'wakes the next'), card: (n) => (n > 1 ? `the ${n} animals behind react too` : 'the animal behind reacts too'), full: (n) => (n > 1 ? `The ${n} animals behind it react too, whatever they wait for.` : 'The animal behind it reacts too, whatever it waits for.') },
  roar: { tiny: (n) => `friends +${n} attack`, card: (n) => `all friends +${n} attack`, full: (n) => `Every other animal of its line gets +${n} attack.` },
  stink: { tiny: (n, m) => `${their(m)} front −${n} attack`, card: (n, m) => `${their(m)} front loses ${n} attack`, full: (n, m) => `${Their(m)} front animal loses ${n} attack. At least 1 stays.` },
  guard: { tiny: (n) => `front blocks ${n}`, card: (n) => `our front blocks the next ${blows(n)}`, full: (n) => `The front animal of its line blocks the next ${blows(n)}.` },
  drag: { tiny: (n) => `drags last up, −${n}`, card: (n, m) => `drags ${their(m)} last animal to the front, ${n} damage`, full: (n, m) => `Drags ${their(m)} last animal to the front, ${n} damage.` },
  grow: { tiny: (n) => `+${n} health`, card: (n) => `+${n} health for me`, full: (n) => `Gets +${n} health, unless it has fallen.` },
  sting: { tiny: () => 'healthiest −50%', card: (n, m) => `${their(m)} healthiest animal loses half its health`, full: (n, m) => `${Their(m)} healthiest animal loses half its health, rounded up.` },
  copy: { tiny: () => 'copies ahead', card: () => 'does what the animal ahead does', full: () => 'Does what the animal right ahead of it does, at its own level. In front it does nothing.' },
  feed: { tiny: (n) => `friends +${n} health`, card: (n) => `all friends +${n} health`, full: (n) => `Every other animal of its line gets +${n} health.` },
};

export const whenWords = (head, size = 'card', mine = true) => { const words = WHEN[HEADS[head].when]; return ((!mine && words.yours) || words)[size]; };
export const whatWords = (body, lv = 1, size = 'card', mine = true) => WHAT[BODIES[body].what][size](BODIES[body].n[lv - 1], mine);
export const nameOf = (x) => (isChick(x) ? 'Chick' : `${HEADS[x.head].name} on ${BODIES[x.body].name}`);

/** What woke it, if that is not what its own card waits for. */
export const wokenBy = (why, by) => (why === 'fresh' ? 'It has a new half' : why === 'nudge' && by && !isChick(by) ? `Woken by the ${BODIES[by.body].name}` : null);

/** One half in full. `now`: its numbers of the moment, or nothing outside of a fight. */
export function aboutHalf(kind, { id, lv }, { mine = true, now = null } = {}) {
  if (kind === 'heads') return { kind, lv, name: HEADS[id].name, facts: `${now?.hp ?? HEADS[id].hp[lv - 1]} health`, text: whenWords(id, 'full', mine) };
  return { kind, lv, name: BODIES[id].name, facts: `${now?.atk ?? BODIES[id].atk[lv - 1]} attack`, text: whatWords(id, lv, 'full', mine) };
}

/** A whole animal in full: a title and its two halves. In a fight its numbers stand on the animal, and beside the title how often it has reacted. */
export function aboutAnimal(x, { mine = true, fighting = false } = {}) {
  if (isChick(x)) return { title: 'Chick', facts: `${x.atk} attack, ${x.hp} health`, halves: [], notes: ['It only hits. When it falls, the fight does not stop.'] };
  return {
    title: nameOf(x), facts: !fighting ? `${x.atk} attack, ${x.hp} health` : x.guard > 0 ? `Reacted ${x.n} of ${LIMIT}, blocks ${x.guard}` : `Reacted ${x.n} of ${LIMIT} times`,
    halves: [aboutHalf('heads', { id: x.head, lv: x.hl }, { mine, now: x }), aboutHalf('bodies', { id: x.body, lv: x.bl }, { mine, now: x })],
  };
}

const many = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`;
/** What a half did in a fight. `d`: its entry in the tally, see tally.js. In a row on a phone the dots show the reactions. */
export function deeds(kind, d, size = 'card') {
  if (kind === 'heads') return [size === 'tiny' ? null : many(d.n, 'reaction'), d.lost ? `−${d.lost} health` : 'not hurt'].filter(Boolean).join(', ');
  const all = d.hit + d.dmg;
  return [all && `${all} damage`, d.chicks && many(d.chicks, 'chick'), d.atk && `+${d.atk} attack`, d.hp && `+${d.hp} health`, d.less && `−${d.less} attack`, d.guard && many(d.guard, 'block'), d.drag && `${d.drag} dragged`, d.woke && `${d.woke} woken`].filter(Boolean).slice(0, size === 'tiny' ? 2 : 3).join(', ') || 'no damage';
}
