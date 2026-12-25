// The host's page sends the state, and it could send anything. This makes a clean one out of it: monsters of the roster, whole numbers in
// range, every monster only once, and steps that name nobody who is not there. Behind this point the view can rely on every type.
// A real state stays as it is.
import { DAYS, PLACES } from './logic.js';
import { IDS, isKind } from './roster.js';

const MOST = 999;
const list = (v, max) => (Array.isArray(v) ? v.slice(0, max) : []);
const int = (v, lo, hi, other = lo) => (Number.isInteger(v) && v >= lo && v <= hi ? v : other);
const pick = (v, from, other = from[0]) => (from.includes(v) ? v : other);
const pair = (v, one) => [one(v?.[0], 0), one(v?.[1], 1)];
const num = (v) => int(v, 0, 1e6);

/** Rows of monsters. `seen` makes sure that nobody stands in two places. */
function rows(v, max, seen) {
  return pair(v, (row) => list(row, max).flatMap((m) => {
    const u = int(m?.u, 1, 1e6, 0);
    if (!u || seen.has(u) || !isKind(m.id)) return [];
    seen.add(u);
    return [{ u, id: m.id, evolved: m.evolved === true, atk: int(m.atk, 0, MOST), hp: int(m.hp, 1, MOST) }];
  }));
}

/** One function per kind of step, see fight.js. `who` gives back the number of a monster that is there, or 0. What makes no sense is dropped. */
const STEPS = {
  clash: (e, who) => ({ n: num(e.n), hits: hits(e.hits, who) }),
  fall: (e, who) => ({ who: all(e.who, who) }),
  howl: (e, who) => ({ by: who(e.by), who: who(e.who), hits: hits(e.hits, who) }),
  boom: (e, who) => ({ by: who(e.by), hits: hits(e.hits, who) }),
  dive: (e, who) => ({ by: who(e.by), hits: hits(e.hits, who) }),
  grow: (e, who) => ({ who: who(e.who), n: num(e.n), atk: num(e.atk), hp: num(e.hp) }),
  heal: (e, who) => ({ by: who(e.by), n: num(e.n), hp: num(e.hp), ...(who(e.to) ? { to: who(e.to), more: num(e.more), toHp: num(e.toHp) } : {}) }),
  over: (e, who) => ({ who: all(e.who, who), gate: int(e.gate, 0, 1), why: pick(e.why, ['fly', 'free']) }),
  inn: (e, who) => ({ by: who(e.by), n: num(e.n), all: list(e.all, 20).filter((x) => who(x?.[0])).map((x) => [who(x[0]), num(x[1]), num(x[2])]) }),
};
const all = (v, who) => list(v, 20).map(who).filter(Boolean);
const hits = (v, who) => list(v, 20).filter((h) => who(h?.by) && who(h?.to)).map((h) => ({ by: who(h.by), to: who(h.to), n: num(h.n), hp: num(h.hp), ...(who(h.drum) ? { drum: who(h.drum) } : {}) }));
const NAMED = { clash: [], over: [], fall: [], grow: ['who'], howl: ['by', 'who'], boom: ['by'], dive: ['by'], heal: ['by'], inn: ['by'] };

function battle(v) {
  if (!v || typeof v !== 'object') return null;
  const seen = new Set(), lines = rows(v.lines, PLACES, seen), crowds = rows(v.crowds, 6, seen), who = (u) => (seen.has(u) ? u : 0);
  const before = int(v.hearts?.[0], 0, 99);
  return {
    day: int(v.day, 1, DAYS), boss: v.boss === true, lines, crowds, clashes: int(v.clashes, 0, 99), standing: all(v.standing, who), hearts: [before, int(v.hearts?.[1], 0, before)],
    steps: list(v.steps, 400).flatMap((e) => {
      if (typeof e?.t !== 'string' || !Object.hasOwn(STEPS, e.t)) return [];
      const step = STEPS[e.t](e, who);
      return NAMED[e.t].every((k) => step[k]) ? [{ t: e.t, ...step }] : [];
    }),
  };
}

export function vetted(v) {
  const seen = new Set(), lines = rows(v?.lines, PLACES + 1, seen), crowds = rows(v?.crowds, 6, seen), phase = pick(v?.phase, ['hire', 'arrange', 'over']), last = v?.last;
  const from = (row, u) => (phase === 'hire' && row.some((m) => m.u === u) ? u : null);
  return {
    kinds: [...new Set(list(v?.kinds, IDS.length).filter(isKind))],
    first: int(v?.first, 0, 1), day: int(v?.day, 1, DAYS), phase, hearts: int(v?.hearts, 0, 99),
    taken: Object.fromEntries(IDS.filter((id) => int(v?.taken?.[id], 1, 99, 0)).map((id) => [id, v.taken[id]])),
    lines, crowds,
    hires: pair(v?.hires, (u, seat) => from(crowds[1 - seat], u)), wishes: pair(v?.wishes, (u, seat) => from(crowds[seat], u)),
    ready: pair(v?.ready, (on) => phase !== 'over' && on === true),
    fight: battle(v?.fight), won: phase === 'over' ? v?.won === true : null,
    last: { n: int(last?.n, 0, 1e9), type: pick(last?.type, ['setup', 'hire', 'wish', 'swap', 'ready']), seat: int(last?.seat, 0, 1) },
  };
}
