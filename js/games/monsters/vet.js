// The host's page sends the state, and it could send anything. This makes a clean one out of it: monsters of the roster, gems and
// signs from fixed lists, whole numbers in range. Behind this point the view can rely on every type. A real state stays as it is.
import { CELLS, COLOURS, GEMS, decode, encode } from './board.js';
import { IDS, ROSTER, isMonster } from './roster.js';

const list = (v, max = 100) => (Array.isArray(v) ? v.slice(0, max) : []);
const int = (v, lo, hi, other = lo) => (Number.isInteger(v) && v >= lo && v <= hi ? v : other);
const seat = (v, other = 0) => (v === 0 || v === 1 ? v : other);
const pick = (v, from, other = from[0]) => (from.includes(v) ? v : other);
const cells = (v) => list(v, CELLS).filter((i) => int(i, 0, CELLS - 1, -1) >= 0);
const gems = [...GEMS, '*'];
const board = (v) => (typeof v === 'string' && v.length === CELLS ? encode(decode(v)) : 'FWLECBF'.repeat(CELLS / 7));
const charge = (id, v) => Object.fromEntries(ROSTER[id].gems.map((g) => [g, int(v?.[g], 0, ROSTER[id].room[g])]));

const NUMBERS = { hp: 999, max: 999, shield: 99, berries: 8, next: 999, rage: 99, burning: 9, burn: 99, slow: 9, haste: 9, held: 9, again: 9, double: 1 };
export const STATUS = ['next', 'rage', 'burning', 'slow', 'haste', 'held', 'again', 'double'];
const TAKEN = ['match', 'column', 'bottom', 'rows', 'random', 'area', 'colour'];
const small = (v) => int(v, 0, 999);

const monster = (v) => (isMonster(v?.id) ? { id: v.id, evolved: v.evolved === true, used: int(v.used, 0, 99), spent: int(v.spent, 0, 3), charge: charge(v.id, v.charge) } : null);
function player(v) {
  const p = Object.fromEntries(Object.entries(NUMBERS).map(([k, most]) => [k, int(v?.[k], 0, most)]));
  return { ...p, max: Math.max(1, p.max), hurt: small(v?.hurt), past: list(v?.past, 9).map(small), team: list(v?.team, 2).map(monster).filter(Boolean) };
}

/** One function per kind of step, see logic.js. What is not here is dropped. */
const STEPS = {
  swap: (e) => ({ a: int(e.a, 0, CELLS - 1), b: int(e.b, 0, CELLS - 1), board: board(e.board) }),
  clear: (e) => ({
    by: pick(e.by, TAKEN), chain: small(e.chain), berries: int(e.berries, 0, 8), board: board(e.board),
    groups: list(e.groups).map((g) => [pick(g?.[0], gems), cells(g?.[1])]),
    gain: list(e.gain).map((g) => [int(g?.[0], 0, 1), pick(g?.[1], COLOURS), small(g?.[2])]),
  }),
  paint: (e) => ({ gem: pick(e.gem, gems), cells: cells(e.cells), board: board(e.board) }),
  ice: (e) => ({ cells: cells(e.cells), board: board(e.board) }),
  thaw: (e) => ({ board: board(e.board) }), shuffle: (e) => ({ board: board(e.board) }), renew: (e) => ({ board: board(e.board) }),
  fire: (e) => ({ m: int(e.m, 0, 1), k: int(e.k, 0, 1), id: pick(e.id, IDS), evolved: e.evolved === true }),
  echo: (e) => ({ id: pick(e.id, IDS), k: int(e.k, 0, 1) }),
  evolve: (e) => ({ m: int(e.m, 0, 1), id: pick(e.id, IDS) }),
  eat: (e) => ({ m: int(e.m, 0, 1), charge: some(e.charge) }), fill: (e) => ({ m: int(e.m, 0, 1), charge: some(e.charge) }),
  hit: (e) => ({ seat: seat(e.seat), n: small(e.n), block: small(e.block), hp: small(e.hp), shield: int(e.shield, 0, 99), why: pick(e.why, ['move', 'self', 'burn', 'match']) }),
  heal: (e) => ({ seat: seat(e.seat), n: small(e.n), hp: small(e.hp) }),
  max: (e) => ({ seat: seat(e.seat), n: small(e.n), hp: small(e.hp), max: Math.max(1, small(e.max)) }),
  shield: (e) => ({ seat: seat(e.seat), n: small(e.n), shield: int(e.shield, 0, 99) }),
  steal: (e) => ({ n: int(e.n, 0, 8), berries: [int(e.berries?.[0], 0, 8), int(e.berries?.[1], 0, 8)] }),
  drain: (e) => ({ lost: list(e.lost).map((g) => [int(g?.[0], 0, 1), pick(g?.[1], COLOURS), small(g?.[2])]) }),
  status: (e) => ({ seat: seat(e.seat), key: pick(e.key, STATUS), n: small(e.n) }),
  swaps: (e) => ({ n: int(e.n, 0, 99), left: int(e.left, 0, 99) }),
  turn: (e) => ({ seat: seat(e.seat), swaps: int(e.swaps, 0, 99), again: e.again === true }),
};
const some = (v) => Object.fromEntries(COLOURS.filter((g) => Number.isInteger(v?.[g])).map((g) => [g, small(v[g])]));

const KINDS = ['fire', 'evolve', 'eat', 'match'], NOTED = [...STATUS, 'steal', 'drain', 'ice'];
/** One turn of the history. */
const past = (t) => ({
  n: int(t?.n, 0, 1e6), seat: seat(t?.seat), ...(t?.burn ? { burn: small(t.burn) } : {}),
  gems: Object.fromEntries(gems.filter((g) => int(t?.gems?.[g], 1, 999, 0)).map((g) => [g, t.gems[g]])),
  acts: list(t?.acts, 40).filter((a) => KINDS.includes(a?.kind) && (a.kind === 'match' || isMonster(a.id))).map((a) => ({
    kind: a.kind, ...(a.kind === 'match' ? {} : { id: a.id }), ...(a.kind === 'fire' ? { k: int(a.k, 0, 1), ...(a.evolved === true ? { evolved: true } : {}) } : {}),
    ...Object.fromEntries(['dmg', 'heal', 'shield'].filter((k) => int(a[k], -999, 999, 0)).map((k) => [k, a[k]])),
    ...(Array.isArray(a.signs) ? { signs: list(a.signs, 9).filter((x) => NOTED.includes(x?.[0]) && int(x[1], 1, 999, 0)).map((x) => [x[0], x[1]]) } : {}),
  })),
});

export function vetted(v) {
  const players = [player(v?.players?.[0]), player(v?.players?.[1])], full = players.every((p) => p.team.length === 2);
  // Phase and teams have to fit together, whatever was sent.
  const phase = full ? pick(v?.phase, ['battle', 'over']) : 'pick', last = v?.last;
  return {
    phase, players, turn: seat(v?.turn), first: seat(v?.first),
    offer: [...new Set(list(v?.offer, 6).filter(isMonster))],
    board: phase === 'pick' ? '' : board(v?.board), swaps: int(v?.swaps, 0, 99), turns: int(v?.turns, 0, 1e6),
    lastMove: isMonster(v?.lastMove?.id) ? { id: v.lastMove.id, k: int(v.lastMove.k, 0, 1), evolved: v.lastMove.evolved === true, used: int(v.lastMove.used, 0, 99) } : null,
    winner: phase === 'over' ? seat(v?.winner) : null,
    log: list(v?.log, 60).map(past),
    last: {
      n: int(last?.n, 0, 1e9), type: pick(last?.type, ['setup', 'pick', 'swap', 'fire', 'evolve', 'end']), seat: seat(last?.seat), id: pick(last?.id, IDS, null),
      steps: list(last?.steps, 300).flatMap((e) => (typeof e?.t === 'string' && Object.hasOwn(STEPS, e.t) ? [{ t: e.t, ...STEPS[e.t](e) }] : [])),
    },
  };
}

