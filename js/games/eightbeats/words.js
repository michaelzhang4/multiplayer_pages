// What the pieces say about themselves. All of it is made from the numbers in roster.js, so a text can never say something else than the rules.
// A card is { title, tag?, lines: [sentence] }. `who` is { me: true } for my own pieces and { name } for my partner's. No markup in here.
import { lengthOf, moveOf } from './beats.js';
import { REST } from './logic.js';
import { ANGER, BEATS, ENEMIES, EVOLVED_BIG, MONSTERS, RELICS, nameOf } from './roster.js';

const list = (words) => (words.length < 2 ? words.join('') : `${words.slice(0, -1).join(', ')} and ${words.at(-1)}`);
const beats = (n) => `${n} beat${n === 1 ? '' : 's'}`;
export const monsterName = (mon) => nameOf(mon.id, mon.evolved);
export const enemyName = (foe) => nameOf(...ENEMIES[foe].look);

/** The number of a move, as short as it goes: "26", "4×5", or nothing. */
export const powerOf = (mv) => (mv.late ? `${mv.late}×beat` : !mv.dmg ? '' : mv.times ? `${mv.times}×${mv.dmg}` : `${mv.dmg}`);

/** What a move does besides plain damage, in a few words. */
export function shortOf(mv) {
  const out = [];
  if (mv.late) out.push('for every beat so far');
  if (mv.alone) out.push(`+${mv.alone} if alone on its beat`);
  if (mv.chain) out.push(`+${mv.chain} right after a partner's hit`);
  if (mv.rest) out.push(`+${mv.rest} after a free beat`);
  if (mv.next) out.push(mv.next.length > 1 ? `then ${mv.next[0]} on each of ${mv.next.length} beats` : `and ${mv.next[0]} on the next beat`);
  if (mv.pierce) out.push('goes through in full');
  if (mv.boost) out.push('the next beat counts double');
  if (mv.push) out.push(`next attack ${mv.push} beats later`);
  if (mv.wall) out.push(`wall on its beat and the next ${mv.wall}`);
  if (mv.cut) out.push(`next attack −${mv.cut}`);
  if (mv.stoke) out.push(`partner's next hit +${mv.stoke} a strike`);
  return out.join(', ');
}

/** Everything a move does, one sentence each. */
function doing(mv, who, partner) {
  const out = [], row = who.me ? 'your' : `${who.name}'s`, other = who.me ? partner : 'you', others = who.me ? `${partner}'s` : 'your';
  if (mv.late) out.push(`${mv.late} damage for every beat of the round so far: ${mv.late * 4} on beat 4, ${mv.late * 8} on beat 8.`);
  else if (mv.times) out.push(`${mv.times} strikes of ${mv.dmg}, together ${mv.times * mv.dmg} damage.`);
  else if (mv.dmg) out.push(`${mv.dmg} damage.`);
  if (mv.alone) out.push(`${mv.alone} more if nothing else hits on that beat.`);
  if (mv.chain) out.push(`${mv.chain} more if ${other} hit on the beat before.`);
  if (mv.rest) out.push(`${mv.rest} more if the beat before it is free in ${row} row.`);
  if (mv.next) out.push(mv.next.length > 1 ? `${mv.next[0]} damage more on each of the ${mv.next.length} beats after it.` : `${mv.next[0]} damage more on the beat after it.`);
  if (mv.pierce) out.push('Nothing can take anything off the hit on its beat.');
  if (mv.boost) out.push('Whatever hits on the beat after it counts double.');
  if (mv.push) out.push(`The next attack comes ${beats(mv.push)} later.`);
  if (mv.wall) out.push(`A wall stands on its beat and the next ${mv.wall}. It stops one attack of any size.`);
  if (mv.cut) out.push(`The next attack does ${mv.cut} less.`);
  if (mv.stoke) out.push(`Every strike of ${others} next hit does ${mv.stoke} more.`);
  return out;
}

/** One move: what it does, how long it takes, and what it costs. */
export function moveCard(mon, k, who, partner) {
  const mv = moveOf(mon, k), len = lengthOf(mon, k), lines = [`Takes ${beats(len)} and lands on the last.`, ...doing(mv, who, partner)];
  if (k === 1) lines.push(mon.tired ? `${monsterName(mon)} is tired after a big move and cannot play this one now.` : `After it ${monsterName(mon)} is tired for a round: only ${MONSTERS[mon.id][0].name} is left.`);
  return { title: mv.name, tag: monsterName(mon), lines };
}

/** A monster with both its moves. */
export function monsterCard(mon, who, partner) {
  const parts = MONSTERS[mon.id].map((mv, k) => `${mv.name}, ${beats(lengthOf(mon, k))}: ${doing(mv, who, partner).join(' ')}`);
  if (mon.tired) parts.push('It is tired after a big move: only the quick one is left this round.');
  return { title: monsterName(mon), lines: parts };
}

export const evolveCard = (mon) => ({ title: nameOf(mon.id, true), tag: monsterName(mon), lines: [`${MONSTERS[mon.id][1].name} takes ${EVOLVED_BIG} beats instead of ${MONSTERS[mon.id][1].len}. Nothing else changes.`] });

const RELIC_WORDS = {
  fork: ['Two hits on one beat: the smaller one twice', () => 'When you both hit on the same beat, the smaller of the two hits counts double.'],
  encore: ['The first big hit again, one beat later', () => 'The first big move of every round lands once more on the beat after it.'],
  drum: ['Every third hit in a row counts double', ({ every }) => `Hits on ${every} beats in a row: the third counts double, and so does every third after it.`],
  metronome: ['Hits on beats 4 and 8 do 6 more', ({ on, n }) => `Whatever hits on beat ${list(on)} does ${n} more.`],
  hourglass: ['The last big move tires nobody', () => 'The big move that lands last in a round does not make its monster tired. Two on the same beat both count.'],
  icicle: ['Pushed attacks lose 6', ({ n }) => `An attack loses ${n} damage every time it is pushed back.`],
  mirror: ['A wall gives back half', () => 'When a wall stops an attack, the enemy takes half of it.'],
  whistle: ['Quick moves +2 a strike', ({ n }) => `Every strike of a quick move does ${n} more.`],
};
export const relicShort = (id) => RELIC_WORDS[id][0];
export const relicCard = (id) => ({ title: RELICS[id].name, tag: 'Relic, counts for both of you', lines: [RELIC_WORDS[id][1](RELICS[id])] });

/** What is special about an enemy, in one sentence. */
export function traitOf(foe) {
  const e = ENEMIES[foe], out = [];
  if (e.shell) out.push(`Its shell takes ${e.shell} off every hit.`);
  if (e.cap) out.push(`A hit takes one head at most: never more than ${e.cap}.`);
  if (e.fuse) out.push(`Its next attack grows by ${e.fuse} on every beat without a hit.`);
  if (e.tock) out.push('A hit on the beat right after another hit counts double.');
  if (e.gulp) out.push(e.heals ? 'It eats every other hit, beginning with the first, and heals.' : 'It swallows every other hit, beginning with the first.');
  if (e.bars.some((b) => b.some((a) => a[3]))) out.push('An attack is off if enough lands on its very beat.');
  return out.join(' ');
}
export const enemyCard = (foe) => ({ title: enemyName(foe), tag: `${ENEMIES[foe].hp} health`, lines: [traitOf(foe), ENEMIES[foe].heals && 'What it eats is health for it.', `Its plan has ${ENEMIES[foe].bars.length} rounds. Then it starts over, and every attack does ${ANGER} more.`].filter(Boolean) });

/** An attack of the enemy as moment.js has it, `n` is what arrives with it. `by` is the wall that stops it. */
export function attackCard({ n, full = n, need = 0, beat = 0, at, from = at, old = false, state = 'waiting', by = '' }, name) {
  const lines = [], off = state === 'lost' || state === 'beat', on = at > BEATS ? `beat ${at - BEATS} of the next round` : `beat ${at}`;
  if (off) lines.push(`${name} wanted to attack on ${on} for ${full}.`, state === 'lost' ? `That is off: ${name} has lost enough health.` : 'That is off: enough has landed on its very beat.');
  else lines.push(`${name} attacks on ${on} for ${n}.`);
  if (state === 'struck') lines.push(`Nothing stops it: you lose ${n} health.`);
  if (state === 'stopped') lines.push(`${by || 'A wall'} stops it.`);
  if (old) lines.push('It is left over from the last round.');
  else if (from !== at) lines.push(`It was planned for beat ${from}.`);
  if (state === 'waiting' && need > 0) lines.push(`It is off as soon as ${name} has lost ${need} more health.`);
  if (state !== 'lost' && beat > 0) lines.push(`It is off if ${beat} or more land on that very beat.`);
  return { title: off ? 'Attack called off' : `Attack: ${n}`, lines };
}

/** What a round leaves for the next one. */
export function onwardCard({ attacks, walls, later, stoke, fuse }, name) {
  const lines = [
    ...attacks.map((a) => `An attack for ${a.n} on beat ${a.at - BEATS}.`), ...walls.map((w) => `A wall that stands until beat ${w.to - BEATS}.`), ...later.map((x) => `${x.n} damage on beat ${x.at}.`),
    ...stoke.filter((n) => n).map((n) => `Stoke still waits for a hit: ${n} more on every strike.`), ...(fuse ? [`The next attack of ${name} does ${fuse} more.`] : []),
  ];
  return lines.length ? { title: 'Goes on in the next round', lines } : null;
}

const HOW = {
  tock: () => 'Right after another hit: that counts double.',
  gulp: () => 'It swallows this one. The next one lands.',
  feast: () => 'It swallows this one and heals by as much. The next one lands.',
  cap: (e) => `No hit does more than ${e.cap}.`,
  shell: (e) => `The shell takes ${e.shell} off.`,
  pierce: () => 'Nothing can take anything off this hit.',
};
/** Which of its moves a hit that comes later belongs to: they do different damage. */
export const laterMove = (mon, n) => MONSTERS[mon.id].find((mv) => mv.next?.includes(n)) ?? MONSTERS[mon.id][1];

/** How the number on a beat comes about, from the steps of that beat. `mover(seat, m)` is { mon, whose } with '' for my own. */
export function hitCard(b, steps, foe, mover) {
  const lines = [], hit = steps.find((e) => e.t === 'hit');
  const says = (e, name, n) => { const { whose } = mover(e.seat, e.m); lines.push(`${name}${whose && ` (${whose})`}: ${n}.`); };
  for (const e of steps) {
    const mon = 'm' in e ? mover(e.seat, e.m).mon : null;
    if (e.t === 'land') says(e, moveOf(mon, e.k).name, e.times > 1 ? `${e.times} × ${e.each} = ${e.n}` : e.n);
    else if (e.t === 'later') says(e, e.why === 'echo' ? `Encore, ${MONSTERS[mon.id][1].name}` : laterMove(mon, e.n).name, e.n);
    else if (e.t === 'relic') lines.push(`${RELICS[e.id].name}: ${e.n} more.`);
    else if (e.t === 'boost') says(e, MONSTERS[mon.id][1].name, `${e.n} more`);
  }
  if (!hit) return null;
  for (const how of hit.how) lines.push(HOW[how](ENEMIES[foe]));
  return { title: `Beat ${b}: ${hit.n} damage`, lines };
}

/** Why a strike does more, on the piece itself while it plays. */
const WHY = { alone: 'alone on its beat', chain: 'right after a hit', rest: 'after a free beat', whistle: 'Whistle', stoke: 'Stoke' };
/** What a move does as it lands: the words of its card, short enough for the piece. `steps` are those of this move on this beat. */
export function deedOf(steps, mon) {
  const out = [];
  for (const e of steps) {
    if (e.t === 'land') {
      const mv = moveOf(mon, e.k);
      if (mv.late) out.push(`${mv.late} for each of ${e.b} beats`);
      else if (e.times > 1) out.push(`${e.times} strikes of ${e.each}`);
      for (const [why, n] of e.plus) out.push(`+${n} ${WHY[why]}`);
      if (mv.pierce) out.push('goes through in full');
      if (mv.boost) out.push('next beat ×2');
    } else if (e.t === 'wall') out.push(e.until > BEATS ? 'wall, on into the next round' : `wall until beat ${e.until}`);
    else if (e.t === 'push') out.push(!e.from ? 'no attack left to push' : `attack ${beats(e.to - e.from)} later`);
    else if (e.t === 'cut') out.push(e.at ? `next attack −${e.n}` : 'no attack left to weaken');
    else if (e.t === 'stoke') out.push(`next hit +${e.n} a strike`);
  }
  return out.join(', ');
}
/** The same for a relic. */
export const relicDeed = { fork: (n) => `the smaller hit again: +${n}`, metronome: (n) => `on the beat: +${n}`, drum: (n) => `third hit in a row: +${n}`, encore: (n) => `once more: ${n}`, icicle: (n) => `pushed attack −${n}`, mirror: (n) => `${n} back` };

export function stopCard(stop, path, foeOf) {
  if (stop === 3) return { title: 'Camp', tag: 'Before the boss', lines: [`Each of you rests, for ${REST} health, or evolves a monster. Then its big move takes ${EVOLVED_BIG} beats.`] };
  const card = enemyCard(foeOf(stop));
  return { ...card, tag: `${stop === 4 ? 'The boss' : `Fight ${stop + 1}`}, ${card.tag}` };
}
export const healthCard = (health, max) => ({ title: `${health} of ${max} health`, lines: ['You share it. At zero the run ends.'] });

/** What a piece has done in a fight, for the list after it. */
export const tallyText = ({ hit, stop, push }) => [hit && `${hit} damage`, stop && `${stop} stopped`, push && `${push} pushed back`].filter(Boolean).join(', ') || 'nothing';

const time = (ms) => { const sec = Math.round(ms / 1000), min = Math.floor(sec / 60); return min ? `${min} minute${min > 1 ? 's' : ''}${sec % 60 ? ` ${sec % 60} seconds` : ''}` : `${sec} second${sec === 1 ? '' : 's'}`; };
/** The one line at the end: how far they came, and how long they planned. */
export function endLine({ won, stop, health, times }) {
  const beaten = won ? 4 : Math.min(stop, 3), all = times.map((x) => x.ms), far = won ? `All 4 enemies are beaten, with ${health} health left.` : `You have beaten ${beaten} of 4 enemies.`;
  return `${far} You planned ${time(all.reduce((a, b) => a + b, 0) / Math.max(1, all.length))} a round.`;
}
