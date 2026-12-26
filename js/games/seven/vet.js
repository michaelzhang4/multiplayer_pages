// The host's page sends what everybody shows, and it could send anything. This makes a clean view out of it: known words, plain numbers in range, no number
// twice. Behind this point the view can rely on every type. A real view stays as it is.
import { COPIES, GOALS, KINDS, KNOT, SEVEN, isExtra, isNumber } from './logic.js';

const OUT = ['stay', 'knot', 'bust', 'away'], AS = ['new', 'extra', 'patch', 'saved', 'double', 'special', 'kept'], MOST_STEPS = 60;
const list = (v) => (Array.isArray(v) ? v : []);
const int = (v, lo, hi, other = lo) => (Number.isInteger(v) && v >= lo && v <= hi ? v : other);
const card = (v) => int(v, 0, KINDS - 1, null);
const isCard = (v) => card(v) !== null, isSpecial = (v) => isCard(v) && v >= KNOT;
const once = (v, ok) => [...new Set(list(v).slice(0, 50).filter((c) => isCard(c) && ok(c)))];
const lefts = (v) => COPIES.map((all, c) => int(list(v)[c], 0, all));

function hand(h) {
  const cards = once(h?.cards, isNumber).slice(0, SEVEN);
  return {
    cards, extras: once(h?.extras, isExtra), patch: h?.patch === true, saved: int(h?.saved, 0, 3),
    kept: list(h?.kept).filter(isSpecial).slice(0, 9), got: list(h?.got).filter(isSpecial).slice(0, 6),
    double: cards.includes(h?.double) ? h.double : null, out: OUT.includes(h?.out) ? h.out : null,
  };
}

/** @param {number} seats   how many are playing: that is what my own page knows, whatever the host says */
export function vetted(v, seats) {
  const seat = (s) => int(s, 0, seats - 1, null), each = (fn) => Array.from({ length: seats }, (_, s) => fn(s)), won = (w) => each((s) => int(list(w)[s], 0, 9999));
  const step = (s) => {
    const at = seat(s?.seat), c = card(s?.card);
    switch (s?.k) {
      case 'card': return at !== null && c !== null && AS.includes(s.as) ? { k: 'card', seat: at, card: c, as: s.as } : null;
      case 'give': return at !== null && isSpecial(c) && seat(s.by) !== null ? { k: 'give', by: s.by, seat: at, card: c } : null;
      case 'drop': return at !== null && isSpecial(c) ? { k: 'drop', seat: at, card: c } : null;
      case 'stay': case 'leave': case 'back': case 'win': return at === null ? null : { k: s.k, seat: at };
      case 'shuffle': return { k: 'shuffle', left: lefts(s.left) };
      case 'end': return { k: 'end', won: won(s.won), seven: seat(s.seven) };
      case 'round': return { k: 'round', round: int(s.round, 1, 9999), first: int(s.first, 0, seats - 1) };
      default: return null;
    }
  };
  const phase = ['play', 'pause', 'over'].includes(v?.phase) ? v.phase : 'play', to = [...new Set(list(v?.ask?.to).slice(0, 9).filter((s) => seat(s) !== null))];
  return {
    seats, goal: GOALS.includes(v?.goal) ? v.goal : GOALS[1], round: int(v?.round, 1, 9999), first: int(v?.first, 0, seats - 1), phase,
    turn: phase === 'play' ? seat(v?.turn) : null,
    ask: phase === 'play' && seat(v?.ask?.seat) !== null && isSpecial(v.ask.card) && to.length ? { seat: v.ask.seat, card: v.ask.card, to } : null,
    hands: each((s) => hand(list(v?.hands)[s])), score: each((s) => int(list(v?.score)[s], 0, 99999)), won: Array.isArray(v?.won) ? won(v.won) : null,
    left: lefts(v?.left), away: each((s) => list(v?.away)[s] === true), winner: seat(v?.winner),
    last: {
      n: int(v?.last?.n, 0, 1e9), type: typeof v?.last?.type === 'string' ? v.last.type : '', seat: seat(v?.last?.seat) ?? 0, at: Number.isFinite(v?.last?.at) ? v.last.at : 0,
      steps: list(v?.last?.steps).slice(0, MOST_STEPS).map(step).filter(Boolean),
    },
  };
}
