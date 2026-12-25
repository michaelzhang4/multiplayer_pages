// Every monster in full sentences, with the numbers it has right now, and what it did in a battle. Pure.
import { ROSTER } from '../monsters/roster.js';
import { BOSS, WILD, calm, twinOf, wanted, welcome } from './logic.js';
import { abilityOf } from './roster.js';

export const nameOf = ({ id, evolved }) => ROSTER[id].names[evolved ? 1 : 0];
const WORDS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight'];
const word = (n) => WORDS[n] ?? String(n);

/** What an ability does, as a sentence. The playback says it again in two halves: what woke it, and what it did. */
const ABILITIES = {
  grow: (n) => `Every morning it gains ${n} attack and ${n} health.`,
  charge: (n) => `Every morning the one in front of it gains ${n} attack and ${n} health.`,
  drum: (n) => `The one in front of it has ${n} more attack.`,
  ox: () => 'It hits for as much as it has health.',
  split: (n) => `Its strikes also hit the ${n === 1 ? 'one' : word(n)} behind the first.`,
  howl: (n) => `When a friend beside it falls, the front friend at the other gate strikes ${n === 1 ? 'once' : 'twice'} more.`,
  over: (n, { dive }) => `After ${word(n)} clashes it flies over to the other gate${dive ? ' and strikes there at once' : ''}.`,
  inn: (n) => `When somebody joins its line, everybody there has ${n} more attack and health until the evening.`,
  heal: (n) => `After every clash it heals ${n}. What it does not need goes to the front friend at the other gate.`,
  boom: (n) => `When it falls, the enemy in front takes ${n} damage.`,
  eat: (n) => `The first time it defeats somebody in a battle, it gains ${n} attack and ${n} health for good.`,
  hearts: (n) => `If it gets in, it costs ${word(n)} hearts.`,
};
/** What is different about the ability once it has evolved, as the end of a sentence. */
const EVOLVED = {
  grow: (n) => `gains ${n} every morning`,
  charge: (n) => `gives ${n} every morning`,
  drum: (n) => `adds ${n} attack`,
  split: (n) => `hits ${word(n)} behind the first`,
  howl: () => 'brings two strikes',
  over: () => 'strikes as it lands',
  inn: (n) => `gives ${n}`,
  heal: (n) => `heals ${n}`,
  boom: (n) => `does ${n} damage when it falls`,
  eat: (n) => `gains ${n} per battle`,
};
/** Which of them it has: the name of a sign, or null. */
export const signOf = (m) => Object.keys(abilityOf(m)).find((k) => Object.hasOwn(ABILITIES, k)) ?? null;
export function abilityLine(m) {
  const can = abilityOf(m), key = signOf(m);
  return key ? ABILITIES[key](can[key], can) : '';
}
/** Attack is not a number for whoever hits by health. */
export const byHealth = (m) => !!abilityOf(m).ox;
export const shownAttack = (m) => (byHealth(m) ? m.hp : m.atk);
const numbers = (m) => `${shownAttack(m)} attack and ${m.hp} health`;

/**
 * The whole card of a monster.
 * @param {object} o  `line`: the line it could join, `mine`: whether that is the reader's own
 */
export function cardOf(m, { line = null, mine = true } = {}) {
  const lines = [abilityLine(m)];
  if (line) {
    const twin = twinOf(line, m.id), then = welcome(line, m).find((x) => x.id === m.id), key = signOf(then);
    if (!twin) lines.push(`Hired, it has ${numbers(calm(m))}.`);
    else if (twin.evolved) lines.push(`${mine ? 'Yours' : 'Theirs'} grows to ${numbers(then)}.`);
    else lines.push(`${mine ? 'Yours' : 'Theirs'} evolves into ${nameOf(then)} with ${numbers(then)}${abilityLine(then) !== abilityLine(twin) ? `, and ${EVOLVED[key](abilityOf(then)[key])}` : ''}.`);
  }
  return { title: nameOf(m), atk: shownAttack(m), hp: m.hp, lines: lines.filter(Boolean) };
}

/** Who comes on a boss day, as far as that is known. */
export function bossCard(day, taken) {
  const back = wanted(taken).slice(0, BOSS[day]), rest = BOSS[day] - back.length;
  return {
    title: `Day ${day}: ${word(BOSS[day])} at one gate`,
    lines: [
      back.length ? `Whoever took hearts comes back evolved: ${back.map((id) => `${ROSTER[id].names[1]} (${taken[id]})`).join(', ')}.` : 'Whoever takes hearts comes back evolved. So far nobody has.',
      rest && back.length ? `${rest === 1 ? 'One other comes' : `${word(rest)[0].toUpperCase()}${word(rest).slice(1)} others come`} along.` : '',
      `They have ${WILD[day]} more attack and health.`,
    ].filter(Boolean),
  };
}
export const dayCard = (day) => ({ title: `Day ${day}`, lines: [wildLine(day)] });
const wildLine = (day) => `The crowd is wild: everybody in it has ${WILD[day]} more attack and health. Whoever is hired calms down.`;

/**
 * What everybody contributed to a battle: u -> { dealt, out, took, healed, helped, gave }.
 * dealt: damage that counted. out: how many it defeated. helped: damage somebody else did because of it (a drum, a howl). gave: attack and
 * health it handed out.
 */
export function tally({ lines, crowds, steps }) {
  const all = [...lines, ...crowds].flat(), hp = new Map(all.map((m) => [m.u, m.hp])), by = new Map();
  const sum = Object.fromEntries(all.map((m) => [m.u, { dealt: 0, out: 0, took: 0, healed: 0, helped: 0, gave: 0 }]));
  const land = (hits, credit = null) => {
    for (const h of hits) {
      const before = hp.get(h.to) ?? 0, real = Math.max(0, before - h.hp), extra = h.drum ? bonusOf(all, h.drum) : 0, own = Math.min(real, Math.max(0, h.n - extra));
      if (!sum[h.by] || !sum[h.to]) continue;
      if (credit && sum[credit]) sum[credit].helped += own; else sum[h.by].dealt += own;
      if (h.drum && sum[h.drum]) sum[h.drum].helped += real - own;
      sum[h.to].took += real;
      hp.set(h.to, h.hp);
      by.set(h.to, credit ?? h.by);
    }
  };
  for (const e of steps) {
    if (e.t === 'clash' || e.t === 'boom' || e.t === 'dive') land(e.hits);
    else if (e.t === 'howl') land(e.hits, e.by);
    else if (e.t === 'fall') { for (const u of e.who) if (sum[by.get(u)]) sum[by.get(u)].out++; }
    else if (e.t === 'grow') hp.set(e.who, e.hp);
    else if (e.t === 'heal') { if (sum[e.by]) sum[e.by].healed += e.n + (e.more ?? 0); hp.set(e.by, e.hp); if (e.to) hp.set(e.to, e.toHp); }
    else if (e.t === 'inn') { if (sum[e.by]) sum[e.by].gave += e.n * e.all.length; for (const [u, , h] of e.all) hp.set(u, h); }
  }
  return sum;
}
const bonusOf = (all, u) => { const m = all.find((x) => x.u === u); return m ? abilityOf(m).drum ?? 0 : 0; };

/** The same in words, the most important first. `short`: as they stand on a monster, where a phone has room for two of them in one line. */
export function tallyWords(t, short = false) {
  const words = [];
  if (t.dealt) words.push(`${t.dealt} damage`);
  if (t.out) words.push(`beat ${t.out}`);
  if (t.helped) words.push(`helped ${short ? '' : 'with '}${t.helped}`);
  if (t.healed) words.push(`healed ${t.healed}`);
  if (t.gave) words.push(`gave ${t.gave}`);
  if (t.took) words.push(`took ${t.took}`);
  return words;
}
