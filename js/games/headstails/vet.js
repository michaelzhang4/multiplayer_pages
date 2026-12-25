// The host's page sends what I see, and it could send anything. This makes a clean view out of it: halves from the lists, whole numbers in
// range, lists of bounded length. Behind this point nothing has to doubt a value again. A real view stays as it is.
import { ROUNDS, TEAM } from './fight.js';
import { EVENTS, HEADS, HEAD_IDS, MOST, TAILS, TAIL_IDS } from './halves.js';
import { HEARTS, STOPS } from './logic.js';

const PHASES = ['choose', 'plan', 'half', 'reward', 'over'], TYPES = ['setup', 'vote', 'swap', 'buy', 'ready'], WHYS = ['down', 'health', 'time'];
const obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
const list = (v, most) => (Array.isArray(v) ? v.slice(0, most) : []);
const int = (v, lo, hi, other = lo) => (Number.isInteger(v) && v >= lo && v <= hi ? v : other);
const num = (v) => int(v, 0, 9999);
const seat = (v) => (v === 1 ? 1 : 0);
const pick = (v, from, other = from[0]) => (from.includes(v) ? v : other);
const pair = (v, fn) => [0, 1].map((i) => fn(Array.isArray(v) ? v[i] : undefined, i));
const IDS = [HEAD_IDS, TAIL_IDS];

/** One player's halves: every id once, at least a whole team of them. */
function bag(v, part) {
  const seen = new Set(), out = [];
  for (const h of list(v, 12)) if (IDS[part].includes(h?.id) && !seen.has(h.id)) { seen.add(h.id); out.push({ id: h.id, lv: int(h.lv, 1, MOST) }); }
  for (const id of IDS[part]) if (out.length < TEAM && !seen.has(id)) out.push({ id, lv: 1 });
  return out;
}

/** What I may know about an ability: its head, its tail, or both. */
const ability = (v) => ({
  head: Object.hasOwn(HEADS, String(v?.head)) ? String(v.head) : null, tail: Object.hasOwn(TAILS, String(v?.tail)) ? String(v.tail) : null,
  n: num(v?.n), times: int(v?.times, 1, 9),
});
const foe = (v) => {
  if (!v || typeof v !== 'object') return null;
  const abilities = list(v.abilities, 2).map(ability);
  return { hp: Math.max(1, num(v.hp)), attack: num(v.attack), times: int(v.times, 1, 3), boss: ['a', 'b', 'c'].includes(v.boss) ? v.boss : null, known: pair(v.known, (k) => k === true), abilities: abilities.length ? abilities : [ability({})], later: v.later && typeof v.later === 'object' ? ability(v.later) : null };
};

const by = (v) => (Number.isInteger(v) ? int(v, 0, TEAM - 1) : pick(v, ['start', 'attack', 'end', 'a0', 'a1']));
const both = (e) => ({ n: num(e.n), block: num(e.block), hp: num(e.hp), shield: num(e.shield) });
/** One function per kind of step, see fight.js. What is not here is dropped. */
const STEPS = {
  round: (e) => ({ n: int(e.n, 1, ROUNDS) }), chain: (e) => ({ by: pick(e.by, ['start', 'attack', 'end']) }), attack: () => ({}),
  wake: (e) => ({ i: int(e.i, 0, TEAM - 1), ev: pick(e.ev, [...EVENTS, 'pull']), by: by(e.by) }),
  act: (e) => ({ i: int(e.i, 0, TEAM - 1), k: int(e.k, 1, TEAM), plus: num(e.plus) }),
  foe: (e) => ({ a: int(e.a, 0, 1), ev: pick(e.ev, EVENTS), by: by(e.by) }),
  hit: both, hurt: both,
  shield: (e) => ({ n: num(e.n), shield: num(e.shield) }), fshield: (e) => ({ n: num(e.n), shield: num(e.shield) }),
  heal: (e) => ({ n: num(e.n), hp: num(e.hp) }), fheal: (e) => ({ n: num(e.n), hp: num(e.hp) }),
  rage: (e) => ({ n: num(e.n) }), rouse: (e) => ({ n: num(e.n) }), slam: (e) => ({ n: num(e.n) }), hush: () => ({}), mute: () => ({}), saved: () => ({}),
  steal: (e) => ({ n: num(e.n), shield: num(e.shield), fshield: num(e.fshield) }),
  stop: (e) => ({ k: int(e.k, 0, TEAM) }), over: (e) => ({ won: e.won === true, why: pick(e.why, WHYS) }),
};

const side = (v) => { const max = Math.max(1, num(v?.max)); return { hp: Math.min(max, num(v?.hp)), max, shield: num(v?.shield) }; };
const outcome = (v) => (v && typeof v === 'object' ? { won: v.won === true, why: pick(v.why, WHYS) } : null);
const unit = (v, i) => ({ head: pick(v?.head, HEAD_IDS, HEAD_IDS[i]), tail: pick(v?.tail, TAIL_IDS, TAIL_IDS[i]), hl: int(v?.hl, 1, MOST), tl: int(v?.tl, 1, MOST) });

function fight(v) {
  if (!v || typeof v !== 'object') return null;
  const from = obj(v.from), now = obj(v.now);
  return {
    n: int(v.n, 0, 1e6), second: v.second === true, known: pair(v.known, (k) => k === true), foe: foe(v.foe) ?? foe({}),
    team: Array.from({ length: TEAM }, (_, i) => unit(list(v.team, TEAM)[i], i)),
    from: { ...side(from), foe: { ...side(from.foe), rage: num(from.foe?.rage) }, round: int(from.round, 0, ROUNDS), hits: num(from.hits) },
    steps: list(v.steps, 500).flatMap((e) => (typeof e?.t === 'string' && Object.hasOwn(STEPS, e.t) ? [{ t: e.t, ...STEPS[e.t](e) }] : [])),
    now: {
      ...side(now), foe: { ...side(now.foe), rage: num(now.foe?.rage) }, round: int(now.round, 0, ROUNDS), hits: num(now.hits), grown: num(now.grown), over: outcome(now.over),
      tally: Array.from({ length: TEAM }, (_, i) => { const t = list(now.tally, TEAM)[i]; return { acts: num(t?.acts), hit: num(t?.hit), shield: num(t?.shield), heal: num(t?.heal) }; }),
    },
  };
}

export function vetted(v) {
  const s = obj(v), own = pair(s.own, bag), last = obj(s.last);
  const out = {
    seat: seat(s.seat), heads: seat(s.heads), phase: pick(s.phase, PHASES), stop: int(s.stop, 0, STOPS - 1), hearts: int(s.hearts, 0, HEARTS), tries: int(s.tries, 0, HEARTS),
    own, coins: pair(s.coins, num), votes: pair(s.votes, (k) => (k === 0 || k === 1 ? k : null)), ready: pair(s.ready, (r) => r === true),
    swapped: pair(s.swapped, (x) => (Array.isArray(x) && x.length === 2 && x.every((i) => int(i, 0, 11, -1) >= 0) ? [x[0], x[1]] : null)),
    foes: Array.isArray(s.foes) && s.foes.length === 2 && s.foes.every((f) => f && typeof f === 'object') ? s.foes.map(foe) : null,
    foe: foe(s.foe), boss: foe(s.boss) ?? foe({}), fight: fight(s.fight),
    won: s.won === true ? true : s.won === false ? false : null,
    last: { n: int(last.n, 0, 1e9), type: pick(last.type, TYPES), seat: seat(last.seat) },
  };
  const part = out.seat === out.heads ? 0 : 1;
  out.offer = Array.isArray(s.offer) ? list(s.offer, 3).filter((o) => IDS[part].includes(o?.id)).map((o) => ({ id: o.id, sold: o.sold === true })) : null;
  // The parts of a phase have to be there, whatever was sent.
  if (out.phase === 'choose' && !out.foes) out.foes = [foe({}), foe({})];
  if (out.phase !== 'choose' && !out.foe) out.foe = foe({});
  if (out.phase === 'half' && out.foe.abilities.length < 2) out.foe.abilities.push(ability({}));
  if (['half', 'reward', 'over'].includes(out.phase) && !out.fight) out.fight = fight({});
  if (out.phase === 'reward' && !out.offer) out.offer = [];
  if (out.phase !== 'reward') out.offer = null;
  return out;
}
