// The host's page sends what the guest shows, and it could send anything. This makes a clean view out of it: known names,
// plain numbers in range, no card twice. Behind this point the view module can rely on every type. A real view stays as it is.
import { CARDS, PLACES, TABLE } from './logic.js';

const list = (v) => (Array.isArray(v) ? v : []);
const int = (v, lo, hi, other = lo) => (Number.isInteger(v) && v >= lo && v <= hi ? v : other);
const time = (v) => (Number.isFinite(v) ? v : 0);
const card = (v) => int(v, 0, CARDS - 1, null);
const seat = (v, other = null) => (v === 0 || v === 1 ? v : other);
const pair = (v, fn) => [0, 1].map((k) => fn(list(v)[k]));
/** Three different cards, or nothing. */
const three = (v) => { const cards = list(v).slice(0, 3).map(card); return cards.every((c) => c !== null) && new Set(cards).size === 3 ? cards : null; };

function event(e) {
  const out = { n: int(e?.n, 0, 1e9), type: 'setup', seat: seat(e?.seat, 0), more: int(e?.more, 0, PLACES) };
  if (e?.type === 'miss') return { ...out, type: 'miss' };
  const cards = three(e?.cards), places = list(e?.places).slice(0, 3).map((p) => int(p, 0, PLACES - 1, null));
  if (e?.type !== 'take' || !cards || places.includes(null) || new Set(places).size !== 3) return out;
  return { ...out, type: 'take', cards, places, at: time(e.at), lead: Number.isFinite(e.lead) ? Math.min(Math.abs(e.lead), 1e4) : null };
}

export function vetted(v) {
  const sent = list(v?.table), up = list(v?.up), size = Math.min(PLACES, Math.max(TABLE, Math.ceil(sent.length / 3) * 3)), met = new Set();
  const table = Array.from({ length: size }, (_, p) => { const c = card(sent[p]); if (c === null || met.has(c)) return null; met.add(c); return c; });
  return {
    phase: ['ready', 'play', 'over'].includes(v?.phase) ? v.phase : 'ready',
    ready: v?.ready === true,
    table,
    up: table.map((_, p) => time(up[p])),
    deck: int(v?.deck, 0, CARDS),
    score: pair(v?.score, (n) => int(n, 0, CARDS / 3)),
    won: pair(v?.won, three),
    rest: pair(v?.rest, time),
    open: v?.open ? { cards: three(v.open.cards) ?? [], until: time(v.open.until) } : null,
    asked: int(v?.asked, 0, 1e9, null),
    winner: seat(v?.winner),
    last: event(v?.last),
  };
}
