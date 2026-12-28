// The host's page sends the state, and it could send anything. This makes a clean one out of it: monsters of the roster, an arena, gems
// and signs from fixed lists, whole numbers in range. Behind this point the view can rely on every type. A real state stays as it is.
import { ARENA_IDS } from './arenas.js';
import { CELLS, COLOURS, GEMS, decode, encode } from './board.js';
import { COUNTED, attacks } from './effects.js';
import { STATUS } from './logic.js';
import { IDS, LAST_FORM, ROSTER, effectsOf, isMonster } from './roster.js';

const list = (v, max = 100) => (Array.isArray(v) ? v.slice(0, max) : []);
const int = (v, lo, hi, other = lo) => (Number.isInteger(v) && v >= lo && v <= hi ? v : other);
const seat = (v, other = 0) => (v === 0 || v === 1 ? v : other);
const pick = (v, from, other = from[0]) => (from.includes(v) ? v : other);
const cells = (v) => list(v, CELLS).filter((i) => int(i, 0, CELLS - 1, -1) >= 0);
const gems = [...GEMS, '*'];
const board = (v) => (typeof v === 'string' && v.length === CELLS ? encode(decode(v)) : 'FWLECBF'.repeat(CELLS / 7));
const charge = (id, v) => Object.fromEntries(ROSTER[id].gems.map((g) => [g, small(v?.[g])]));

/** More than any real battle comes to. Health, shields and spikes have no limit of their own. */
const MOST = 9999;
const NUMBERS = { hp: MOST, max: MOST, shield: MOST, berries: MOST, next: MOST, rage: MOST, spikes: MOST, ticks: MOST, bridge: 2, burn: 99, hot: 99, slow: 9, held: 9, again: 1, double: 1, gained: MOST, sparks: 99, zaps: MOST, stand: 100, firm: 1, grows: 99, matched: 9999 };
const TAKEN = ['match', 'eaten', 'column', 'columns', 'rows', 'blast', 'some', 'area', 'ice', 'colour'];
/** What a number of hits can hang on: how often a move was used, gems and ice. Nobody should have to watch 10,000 hits. */
const LIMIT = { used: 99, ice: CELLS, ...Object.fromEntries(GEMS.map((g) => [g, CELLS])) };
const small = (v) => int(v, 0, MOST), form = (v) => int(v, 0, LAST_FORM), often = (v) => Math.min(LIMIT.used, small(v));

const monster = (v) => (isMonster(v?.id) ? { id: v.id, evolved: form(v.evolved), used: often(v.used), warm: int(v.warm, 0, 1), fired: [0, 1].map((k) => small(v.fired?.[k])), charge: charge(v.id, v.charge) } : null);
const numbers = (v, keys) => Object.fromEntries(keys.map((k) => [k, int(v?.[k], 0, NUMBERS[k])]));
function player(v) {
  const p = numbers(v, Object.keys(NUMBERS));
  return { ...p, max: Math.max(1, p.max), team: list(v?.team, 2).map(monster).filter(Boolean) };
}

/** One function per kind of step, see logic.js. What is not here is dropped. */
const STEPS = {
  swap: (e) => ({ a: int(e.a, 0, CELLS - 1), b: int(e.b, 0, CELLS - 1), board: board(e.board) }),
  clear: (e) => ({
    by: pick(e.by, TAKEN), chain: small(e.chain), berries: small(e.berries), board: board(e.board),
    groups: list(e.groups).map((g) => [pick(g?.[0], gems), cells(g?.[1])]),
    gain: gains(e.gain), ...(e.matched === undefined ? {} : { matched: small(e.matched) }), ...flags(e, ['whole']),
  }),
  paint: (e) => ({ gem: pick(e.gem, gems), cells: cells(e.cells), board: board(e.board), ...(e.by === 'bottom' ? { by: e.by } : {}) }),
  ice: (e) => ({ cells: cells(e.cells), board: board(e.board) }),
  thaw: (e) => ({ cells: cells(e.cells), board: board(e.board) }), renew: (e) => ({ board: board(e.board) }),
  fire: (e) => ({ m: int(e.m, 0, 1), ...move(e) }),
  echo: (e) => repeated(e),
  evolve: (e) => ({ m: int(e.m, 0, 1), id: pick(e.id, IDS), form: int(e.form, 1, LAST_FORM) }), every: (e) => ({ m: int(e.m, 0, 1), id: pick(e.id, IDS), form: int(e.form, 1, LAST_FORM) }), power: (e) => ({ at: int(e.at, 0, CELLS - 1), size: int(e.size, 4, CELLS) }),
  charge: (e) => ({ gain: gains(e.gain), ...(Array.isArray(e.cells) ? { cells: cells(e.cells) } : {}) }),
  hit: (e) => ({ seat: seat(e.seat), n: small(e.n), block: small(e.block), hp: small(e.hp), shield: small(e.shield), why: pick(e.why, ['move', 'spikes', 'self', 'burn', 'arena', 'every', 'zap']), ...(e.at === undefined ? {} : { at: int(e.at, 0, CELLS - 1) }), ...flags(e, ['stopped', 'saved']) }),
  stand: (e) => ({ seat: seat(e.seat), n: small(e.n), hp: small(e.hp) }),
  heal: (e) => ({ seat: seat(e.seat), n: small(e.n), hp: small(e.hp), ...flags(e, ['food']) }),
  max: (e) => ({ seat: seat(e.seat), n: small(e.n), hp: small(e.hp), max: Math.max(1, small(e.max)) }),
  shield: (e) => ({ seat: seat(e.seat), n: small(e.n), shield: small(e.shield) }),
  shoot: (e) => ({ n: small(e.n), spikes: small(e.spikes) }),
  steal: (e) => ({ n: small(e.n), berries: [small(e.berries?.[0]), small(e.berries?.[1])] }),
  drain: (e) => ({ lost: gains(e.lost), ...(Array.isArray(e.got) ? { got: gains(e.got) } : {}) }), fade: (e) => ({ lost: gains(e.lost) }),
  used: (e) => ({ m: int(e.m, 0, 1), n: small(e.n) }),
  status: (e) => ({ seat: seat(e.seat), key: pick(e.key, STATUS), n: small(e.n), ...(e.add === undefined ? {} : { add: small(e.add) }), ...(FROM.includes(e.from) ? { from: e.from } : {}) }),
  swaps: (e) => ({ n: small(e.n), left: small(e.left) }),
  turn: (e) => ({ seat: seat(e.seat), swaps: small(e.swaps), less: small(e.less), again: e.again === true, status: [0, 1].map((i) => numbers(e.status?.[i], STATUS)) }),
};
/** So much charge of a colour for a monster, or from it: [[m, gem, n]]. */
const gains = (v) => list(v).map((g) => [int(g?.[0], 0, 1), pick(g?.[1], COLOURS), small(g?.[2])]);
const some = (v) => Object.fromEntries(COLOURS.filter((g) => Number.isInteger(v?.[g])).map((g) => [g, small(v[g])]));
/** A move as it was used, with what was paid for it, and with what it has counted if it can be repeated. */
const move = (v) => ({ id: pick(v.id, IDS), k: int(v.k, 0, 1), evolved: form(v.evolved), used: often(v.used), paid: some(v.paid), ...(v.shot === undefined ? {} : { shot: small(v.shot) }), ...(v.was === undefined ? {} : { was: Object.fromEntries(COUNTED.filter((k) => int(v.was?.[k], 0, LIMIT[k] ?? MOST, -1) >= 0).map((k) => [k, v.was[k]])) }) });
/** What Encore repeats is always an attack. Anything else would do nothing, or go round in circles if it were Encore. */
const repeated = (v) => { const last = isMonster(v?.id) ? move(v) : null; return last && attacks(effectsOf(last, last.k)) ? last : null; };
const FROM = ['berries', 'hit', 'grow', 'swap'], flags = (e, keys) => Object.fromEntries(keys.filter((k) => e[k] === true).map((k) => [k, true]));

const OWN = ['fire', 'evolve', 'every'], KINDS = [...OWN, 'power', 'ice', 'stand'], NOTED = [...STATUS, 'steal', 'drain', 'rob', 'ice', 'charge', 'swaps', 'gems', ...gems];
/** One turn of the history. */
const past = (t) => ({
  n: int(t?.n, 0, 1e6), seat: seat(t?.seat), ...Object.fromEntries(['burn', 'fed', 'heat', 'zap', 'ticks'].filter((k) => t?.[k]).map((k) => [k, small(t[k])])),
  gems: Object.fromEntries(gems.filter((g) => int(t?.gems?.[g], 1, MOST, 0)).map((g) => [g, t.gems[g]])),
  acts: list(t?.acts, 200).filter((a) => KINDS.includes(a?.kind) && (!OWN.includes(a.kind) || isMonster(a.id))).map((a) => ({
    kind: a.kind, ...(OWN.includes(a.kind) ? { id: a.id } : {}), ...(a.kind === 'stand' ? { seat: seat(a.seat) } : {}), ...(a.kind === 'fire' ? { k: int(a.k, 0, 1) } : {}), ...(form(a.evolved) ? { evolved: form(a.evolved) } : {}),
    ...Object.fromEntries(['dmg', 'heal', 'shield', 'times'].filter((k) => int(a[k], -MOST, MOST, 0)).map((k) => [k, a[k]])),
    ...(Array.isArray(a.signs) ? { signs: list(a.signs, 9).filter((x) => NOTED.includes(x?.[0]) && int(x[1], 1, MOST, 0)).map((x) => [x[0], x[1]]) } : {}),
  })),
});

export function vetted(v) {
  const players = [player(v?.players?.[0]), player(v?.players?.[1])], full = players.every((p) => p.team.length === 2);
  // Phase and teams have to fit together, whatever was sent.
  const phase = full ? pick(v?.phase, ['battle', 'over']) : 'pick', last = v?.last;
  return {
    phase, players, turn: seat(v?.turn), first: seat(v?.first), arena: pick(v?.arena, ARENA_IDS),
    offer: [...new Set(list(v?.offer, 6).filter(isMonster))],
    board: phase === 'pick' ? '' : board(v?.board), swaps: small(v?.swaps), less: small(v?.less), turns: int(v?.turns, 0, 1e6),
    fresh: int(v?.fresh, 0, 1), frost: seat(v?.frost, null), thin: cells(v?.thin),
    lastMove: repeated(v?.lastMove),
    winner: phase === 'over' ? seat(v?.winner) : null,
    log: list(v?.log, 60).map(past),
    last: {
      n: int(last?.n, 0, 1e9), type: pick(last?.type, ['setup', 'pick', 'swap', 'fire', 'evolve', 'end']), seat: seat(last?.seat), id: pick(last?.id, IDS, null),
      steps: list(last?.steps, 300).flatMap((e) => (typeof e?.t === 'string' && Object.hasOwn(STEPS, e.t) ? [STEPS[e.t](e)].filter(Boolean).map((x) => ({ t: e.t, ...x, ...(e.arena === true ? { arena: true } : {}) })) : [])),
    },
  };
}

