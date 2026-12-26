// The page that runs the game sends what the others show, and it could send anything. This makes a clean view out of it: known names,
// plain numbers in range, no card twice. Behind this point the view module can rely on every type. A real view stays as it is.
import { CARDS, PLACES, TABLE } from './logic.js';

const list = (v) => (Array.isArray(v) ? v : []);
const int = (v, lo, hi, other = lo) => (Number.isInteger(v) && v >= lo && v <= hi ? v : other);
const time = (v, other = 0) => (Number.isFinite(v) ? v : other);
const card = (v) => int(v, 0, CARDS - 1, null);
/** Three different cards, or nothing. */
const three = (v) => { const cards = list(v).slice(0, 3).map(card); return cards.every((c) => c !== null) && new Set(cards).size === 3 ? cards : null; };

function event(e, seat) {
  const out = { n: int(e?.n, 0, 1e9), type: 'setup', seat: seat(e?.seat, 0), when: time(e?.when), more: int(e?.more, 0, PLACES) };
  if (e?.type === 'miss') return { ...out, type: 'miss' };
  const cards = three(e?.cards), places = list(e?.places).slice(0, 3).map((p) => int(p, 0, PLACES - 1, null));
  if (e?.type !== 'take' || !cards || places.includes(null) || new Set(places).size !== 3) return out;
  return { ...out, type: 'take', cards, places, at: time(e.at), lead: Number.isFinite(e.lead) ? Math.min(Math.abs(e.lead), 1e4) : null, second: seat(e.second) };
}

/** @param {number} seats  how many play */
export function vetted(v, seats = 2) {
  const sent = list(v?.table), up = list(v?.up), size = Math.min(PLACES, Math.max(TABLE, Math.ceil(sent.length / 3) * 3)), met = new Set();
  const table = Array.from({ length: size }, (_, p) => { const c = card(sent[p]); if (c === null || met.has(c)) return null; met.add(c); return c; });
  const seat = (s, other = null) => int(s, 0, seats - 1, other), each = (values, fn) => Array.from({ length: seats }, (_, k) => fn(list(values)[k]));
  return {
    phase: ['ready', 'play', 'over'].includes(v?.phase) ? v.phase : 'ready',
    began: time(v?.began, null),
    ready: v?.ready === true,
    missing: list(v?.missing).slice(0, seats).map((s) => seat(s, 0)),
    table,
    up: table.map((_, p) => time(up[p])),
    deck: int(v?.deck, 0, CARDS),
    score: each(v?.score, (n) => int(n, 0, CARDS / 3)),
    won: each(v?.won, three),
    taken: list(v?.taken).slice(0, CARDS / 3).map((s) => seat(s, 0)),
    rest: each(v?.rest, (t) => time(t)),
    away: each(v?.away, (gone) => gone === true),
    open: v?.open ? { cards: three(v.open.cards) ?? [], doubt: time(v.open.doubt, null) } : null,
    until: time(v?.until, null),
    asked: int(v?.asked, 0, 1e9, null),
    winner: seat(v?.winner),
    last: event(v?.last, seat),
  };
}
