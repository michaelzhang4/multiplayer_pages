// Who gets which award at the end. Everybody gets three: one to be proud of, one to laugh about, and whatever fits best. Nothing in here is ever a
// reproach, and whoever has the most of something has really had it. No DOM, and both pages come to the same result.
import { nameOf } from '../about.js';
import { fight } from '../fight.js';
import { PETS, formOf, isPet } from '../roster.js';

export const EACH = 3;
const sum = (o) => Object.values(o ?? {}).reduce((a, b) => a + b, 0);
const times = (n) => (n === 1 ? 'once' : n === 2 ? 'twice' : `${n} times`);
const many = (n, one, more = `${one}s`) => `${n} ${n === 1 ? one : more}`;
const might = (p) => p.atk + p.hp;
const top = (list, value) => list.reduce((a, b) => (a && value(a) >= value(b) ? a : b), null);
const pet = (p) => p && { id: p.id, form: p.form ?? formOf(p.steps ?? 0) };

/**
 * What there is. `most`: only for the one of the two who has more of it. `at`: from which number on it is worth a word. `good`: a number that is much, only one of five good players gets there.
 * `n(t, team, other)`: how much this player has. `say(t, team, { n, friend })`: { words, pet?, sign? }.
 */
const ALL = [
  { id: 'hit', mood: 'proud', title: 'Biggest hit', most: true, at: 1, good: 180, n: (t) => t.best?.n ?? 0, say: (t) => ({ words: t.best.to ? `${nameOf(t.best.id, formOf(t.best.steps))} hit ${nameOf(t.best.to)} for ${t.best.n}.` : `${t.best.n} at once, by ${nameOf(t.best.id, formOf(t.best.steps))}.`, pet: pet(t.best) }) },
  { id: 'nerves', mood: 'proud', title: 'Nerves of steel', at: 1, good: 1, n: (t) => (t.last ? 1 : 0), say: (t) => ({ words: `${nameOf(t.last.id, formOf(t.last.steps))} won alone, ${t.last.hp} health left.`, pet: pet(t.last) }) },
  { id: 'rescue', mood: 'proud', title: 'To the rescue', at: 1, good: 3, n: (t) => t.rescues, say: (t, _, { n, friend }) => ({ words: `Ran over to help ${friend} ${times(n)}.`, sign: 'over' }) },
  { id: 'giver', mood: 'proud', title: 'Most generous', most: true, at: 3, good: 60, n: (t) => sum(t.gifts), say: (t, _, { n, friend }) => ({ words: `${many(n, 'gift')} for ${friend}.`, sign: 'heart' }) },
  { id: 'clever', mood: 'proud', title: 'Knows the types', most: true, at: 5, good: 52, n: (t) => t.strong ?? 0, say: (t, _, { n }) => ({ words: `${n} strong hits.`, sign: 'strong' }) },
  { id: 'might', mood: 'proud', title: 'Powerhouse', most: true, at: 50, good: 3200, n: (t) => t.damage, say: (t, _, { n }) => ({ words: `${n} damage in one run.`, sign: 'attack' }) },
  { id: 'beaten', mood: 'proud', title: 'Bouncer', at: 3, good: 22, n: (t) => t.beaten, say: (t, _, { n }) => ({ words: `Showed ${many(n, 'enemy', 'enemies')} the way out.`, sign: 'sword' }) },
  { id: 'loyal', mood: 'proud', title: 'Best friends', at: 1, good: 1, n: (t, team) => (team.line.some((p) => /^s[01]$/.test(p.u)) ? 0.8 : 0), say: (t, team) => { const p = team.line.find((x) => /^s[01]$/.test(x.u)); return { words: `${nameOf(p.id, formOf(p.steps))} was there from the first day.`, pet: pet(p) }; } },

  { id: 'downs', mood: 'fun', title: 'Always gets up again', at: 3, good: 7, n: (t) => Math.max(0, ...Object.values(t.downs ?? {})), say: (t, _, { n }) => { const id = Object.keys(t.downs).find((x) => t.downs[x] === n); return { words: `${nameOf(id)} fell ${times(n)}. No problem.`, pet: { id, form: 1 } }; } },
  { id: 'rolls', mood: 'fun', title: 'Just one more roll', most: true, at: 4, good: 14, n: (t) => t.rolls, say: (t, _, { n }) => ({ words: `Rolled the shop ${times(n)}.`, sign: 'dice' }) },
  { id: 'lucky', mood: 'fun', title: 'Lucky find', at: 1, good: 3, n: (t) => Math.max(0, ...t.found.filter(isPet).map((id) => PETS[id].tier)), say: (t, _, { n }) => { const id = t.found.find((x) => isPet(x) && PETS[x].tier === n); return { words: `${nameOf(id)} came for nothing.`, pet: { id, form: 1 } }; } },
  { id: 'parent', mood: 'fun', title: 'Proud parent', at: 2, good: 9, n: (t) => t.evolutions, say: (t, team, { n }) => ({ words: `${n} evolutions. They grow up so fast.`, pet: pet(top(team.line, might)) }) },
  { id: 'chef', mood: 'fun', title: 'Star chef', most: true, at: 4, good: 11, n: (t) => t.gifts.food, say: (t, _, { n, friend }) => ({ words: `Cooked for ${friend} ${times(n)}.`, thing: 'chili' }) },
  { id: 'soft', mood: 'fun', title: 'Falls softly', at: 6, good: 28, n: (t) => t.fallen, say: (t, _, { n }) => ({ words: `Down ${n} times, up again ${n} times.`, sign: 'health' }) },
  { id: 'match', mood: 'fun', title: 'Matchmaker', at: 3, good: 26, n: (t) => t.matches, say: (t, _, { n }) => ({ words: `${n} matches made.`, sign: 'match' }) },
  { id: 'things', mood: 'fun', title: 'Collector', at: 2, good: 7, n: (t, team) => team.relics.length, say: (t, team, { n }) => ({ words: `${n} relics, all of them useful. Probably.`, thing: team.relics.at(-1).id }) },
  // These two always fit
  { id: 'giant', mood: 'proud', title: 'Gentle giant', at: 1, good: 160, n: (t, team) => Math.max(0, ...team.line.map(might)) * 0.6, say: (t, team) => { const p = top(team.line, might); return { words: `${nameOf(p.id, formOf(p.steps))}, ${p.atk} attack and ${p.hp} health.`, pet: pet(p) }; } },
  { id: 'small', mood: 'fun', title: 'Good things take time', at: 1, good: 1, n: (t, team) => (team.line.some((p) => formOf(p.steps) === 1) ? 0.3 : 0), say: (t, team) => { const p = team.line.find((x) => formOf(x.steps) === 1); return { words: `${nameOf(p.id)} is still growing.`, pet: pet(p) }; } },
];

/**
 * @param {{ tally: object[], teams: object[], won: boolean | null }} state   vetted
 * @param {[string, string]} names
 * @returns {{ id, title, words, seat, pet?: { id, form }, sign?: string, thing?: string }[]}   in the order in which they are given, one player after the other
 */
export function awards({ tally, teams, won }, names) {
  const offers = [];
  for (const a of ALL) for (const seat of [0, 1]) {
    const n = a.n(tally[seat], teams[seat]), theirs = a.n(tally[1 - seat], teams[1 - seat]);
    if (!(n >= a.at) || (a.most && n < theirs)) continue; // both may have the same number: then it goes to whoever needs it more
    offers.push({ a, seat, n, worth: Math.min(1.5, n / a.good) + (n > theirs ? 0.35 : 0) + (a.id === 'hit' ? 0.6 : a.id === 'nerves' ? 0.5 : 0) });
  }
  offers.sort((x, y) => y.worth - x.worth || ALL.indexOf(x.a) - ALL.indexOf(y.a) || x.seat - y.seat);
  const mine = [[], []], used = new Set();
  const take = (o) => { mine[o.seat].push(o); used.add(o.a.id); };
  const next = (seat, mood) => offers.find((o) => o.seat === seat && !used.has(o.a.id) && (!mood || o.a.mood === mood));
  for (const mood of ['proud', 'fun', null]) { // whoever has the weaker offer chooses first
    const order = [0, 1].sort((x, y) => (next(x, mood)?.worth ?? 0) - (next(y, mood)?.worth ?? 0));
    if (mood === 'proud') order.reverse();
    for (const seat of order) { const o = next(seat, mood) ?? next(seat); if (o && mine[seat].length < EACH) take(o); }
  }
  for (const list of mine) list.sort((x, y) => x.worth - y.worth); // the best one comes last
  const out = [], count = Math.max(mine[0].length, mine[1].length);
  for (let i = 0; i < count; i++) for (const seat of [0, 1]) {
    const o = mine[seat][i - (count - mine[seat].length)];
    if (o) out.push({ id: o.a.id, title: o.a.id === 'hit' && !won ? 'Best moment' : o.a.title, seat, // what one remembers of a run that went wrong
      ...o.a.say(tally[seat], teams[seat], { n: o.n, friend: names[1 - seat] }) });
  }
  return out;
}

/** After a lost run: who was still standing in that fight, '' when there were many. It tells what happened and gives no advice. */
export function nearly({ battle }) {
  if (battle?.won !== false) return '';
  try {
    const { won, foes } = fight(battle, false), left = foes.filter((f) => f.hp > 0), [last] = left;
    if (won || left.length > 3) return '';
    if (left.length > 1) return `${left.length} enemies were still standing.`;
    return last.hp < last.full * 0.45 ? `${nameOf(last.id)} had ${last.hp} health left.` : `${nameOf(last.id)} was too strong.`;
  } catch { return ''; } // a state that no fight can come from
}
/** A short name for a run, the same on both pages: its route is drawn anew for each. (The seed is not in what the pages know.) */
export function runOf(state) {
  let n = 5381;
  for (const c of `${state.level}${JSON.stringify(state.route ?? [])}`) n = (Math.imul(n, 33) ^ c.charCodeAt(0)) >>> 0;
  return n.toString(36);
}
