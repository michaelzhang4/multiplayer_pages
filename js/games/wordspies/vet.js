// The host's page sends what the guest shows, and it could send anything. This makes a clean view out of it: known names,
// plain numbers in range, short strings. Behind this point the view module can rely on every type. A real view stays as it is.
import { CLUE_LENGTH, KINDS, MAX_COUNT, SIZE, TURNS } from './logic.js';

const PHASES = ['clue', 'guess', 'sudden', 'over'];
const REASONS = ['all', 'assassin', 'dawn'];
const EVENTS = ['deal', 'clue', 'guess', 'stop', 'mark'];

const list = (v) => (Array.isArray(v) ? v : []);
const int = (v, lo, hi, other = lo) => (Number.isInteger(v) && v >= lo && v <= hi ? v : other);
const seat = (v, other = null) => (v === 0 || v === 1 ? v : other);
const kind = (v) => (KINDS.includes(v) ? v : 'bystander');
const text = (v, max) => (typeof v === 'string' ? [...v.slice(0, 200)].slice(0, max).join('') : '');
const fill = (fn) => Array.from({ length: SIZE }, (_, i) => fn(i));
const key = (v) => { const from = list(v); return fill((i) => kind(from[i])); };

function event(e) {
  const type = EVENTS.includes(e?.type) ? e.type : 'deal', out = { n: int(e?.n, 0, 1e9), type };
  if (type === 'deal') return out;
  out.seat = seat(e.seat, 0);
  if (type === 'clue') { out.word = text(e.word, CLUE_LENGTH); out.count = int(e.count, 0, MAX_COUNT); }
  if (type === 'guess') { out.i = int(e.i, 0, SIZE - 1); out.kind = kind(e.kind); }
  if (type === 'mark') { out.i = int(e.i, 0, SIZE - 1); out.on = e.on === true; }
  return out;
}

export function vetted(v) {
  const words = list(v?.words), found = list(v?.found), tried = list(v?.tried), done = list(v?.done), keys = list(v?.keys);
  const turns = int(v?.turns, TURNS[0], TURNS.at(-1)), left = int(v?.left, 0, turns), giver = seat(v?.giver), over = v?.over && typeof v.over === 'object';
  // Phase and clue have to fit together, whatever was sent.
  const phase = over ? 'over' : PHASES.includes(v?.phase) && v.phase !== 'over' && (v.phase !== 'guess' || (giver !== null && v.clue)) ? v.phase : 'clue';
  return {
    seat: seat(v?.seat, 0),
    words: fill((i) => text(words[i], 12)),
    key: key(v?.key),
    keys: over && keys.length === 2 ? keys.map(key) : null,
    turns, left, phase, giver,
    clue: v?.clue && giver !== null ? { seat: giver, word: text(v.clue.word, CLUE_LENGTH), count: int(v.clue.count, 0, MAX_COUNT) } : null,
    hits: int(v?.hits, 0, SIZE),
    found: fill((i) => seat(found[i])),
    tried: fill((i) => [tried[i]?.[0] === true, tried[i]?.[1] === true]),
    marks: [...new Set(list(v?.marks).filter((i) => int(i, 0, SIZE - 1, -1) >= 0))],
    done: [done[0] === true, done[1] === true],
    over: over ? { won: v.over.won === true, reason: REASONS.includes(v.over.reason) ? v.over.reason : 'dawn', i: int(v.over.i, 0, SIZE - 1), spies: int(v.over.spies, 0, SIZE) } : null,
    last: event(v?.last),
    log: list(v?.log).slice(-400).map(event).filter((e) => e.type !== 'deal'),
  };
}
