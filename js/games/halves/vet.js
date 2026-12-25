// The host's page sends the state, and it could send anything. This makes a clean one out of it: halves, packs and bosses from fixed lists,
// whole numbers in range, phases that fit to what is there. Behind this point the view can rely on every type. A real state stays as it is.
import { BODY_IDS, HEAD_IDS, MAX_LEVEL, isBody, isHead } from './halves.js';
import { FIGHTS, HEARTS, LINE } from './logic.js';
import { BOSSES, BOSS_IDS } from './packs.js';
import { DEEDS } from './tally.js';

const list = (v, max = 100) => (Array.isArray(v) ? v.slice(0, max) : []);
const int = (v, lo, hi, other = lo) => (Number.isInteger(v) && v >= lo && v <= hi ? v : other);
const seat = (v, other = 0) => (v === 0 || v === 1 ? v : other);
const pick = (v, from, other = from[0]) => (from.includes(v) ? v : other);
const pair = (v, fn) => [fn(v?.[0]), fn(v?.[1])];
const yes = (v) => v === true;
const small = (v) => int(v, 0, 9999);
const level = (v) => int(v, 1, MAX_LEVEL);
const U = (v) => int(v, 1, 9999, 0); // the number of an animal, 0 for nobody

const own = (v, is) => list(v, 24).filter((x) => is(x?.id)).map((x) => ({ id: x.id, lv: level(x.lv) }));
const pack = (v) => list(v, LINE).filter((x) => isHead(x?.head) && isBody(x?.body)).map((x) => ({ head: x.head, hl: level(x.hl), body: x.body, bl: level(x.bl) }));

function fighter(v, s) {
  const chick = v?.head === 'chick';
  if (!U(v?.u) || (!chick && !(isHead(v.head) && isBody(v.body)))) return null;
  return {
    u: v.u, s, head: chick ? 'chick' : v.head, hl: level(v.hl), body: chick ? 'chick' : v.body, bl: level(v.bl), hp: small(v.hp), atk: int(v.atk, 1, 9999), n: small(v.n), guard: small(v.guard),
    ...(chick ? {} : { hi: int(v.hi, 0, LINE - 1), bi: int(v.bi, 0, LINE - 1) }), ...(yes(v.fresh) ? { fresh: true } : {}),
  };
}
/** Two lines in which every number belongs to one animal only. */
function lines(v) {
  const seen = new Set();
  return [0, 1].map((s) => list(v?.[s], 40).map((x) => fighter(x, s)).filter((x) => x && !seen.has(x.u) && seen.add(x.u)));
}

/** One function per kind of step, see fight.js. What is not here is dropped. */
const WHY = ['hurt', 'fall', 'react', 'up', 'front', 'start', 'go', 'second', 'nudge', 'fresh'];
const STEPS = {
  clash: (e) => ({ n: small(e.n), a: U(e.a), b: U(e.b) }),
  hit: (e) => ({ u: U(e.u), by: U(e.by), n: small(e.n), block: yes(e.block), hp: small(e.hp) }),
  fall: (e) => ({ u: U(e.u) }),
  react: (e) => ({ u: U(e.u), n: small(e.n), why: pick(e.why, WHY), by: U(e.by) }),
  chick: (e) => ({ u: U(e.u), s: seat(e.s), n: int(e.n, 1, 99) }),
  atk: (e) => ({ us: list(e.us, 40).map(U).filter(Boolean), n: int(e.n, -99, 99, 0) }),
  hp: (e) => ({ us: list(e.us, 40).map(U).filter(Boolean), n: int(e.n, -99, 99, 0) }),
  guard: (e) => ({ u: U(e.u), n: int(e.n, 1, 99) }),
  drag: (e) => ({ u: U(e.u) }),
};
const steps = (v) => list(v, 1500).flatMap((e) => (typeof e?.t === 'string' && Object.hasOwn(STEPS, e.t) ? [{ t: e.t, ...STEPS[e.t](e) }] : []));

const deed = (v) => Object.fromEntries(DEEDS.map((k) => [k, small(v?.[k])]));
const tally = (v) => [0, 1].map((s) => ({ heads: Array.from({ length: LINE }, (_, i) => ({ n: small(v?.[s]?.heads?.[i]?.n), lost: small(v?.[s]?.heads?.[i]?.lost) })), bodies: Array.from({ length: LINE }, (_, i) => deed(v?.[s]?.bodies?.[i])) }));

export function vetted(v) {
  const heads = own(v?.heads, isHead), bodies = own(v?.bodies, isBody), results = list(v?.results, FIGHTS - 1).map((x) => pick(x, ['won', 'lost']));
  const offers = list(v?.offers, 3).map(pack).filter((p) => p.length), choice = (i) => int(i, 0, offers.length - 1, null), picks = pair(v?.picks, choice), road = list(v?.road, 2).map(choice).filter((i) => i !== null);
  const boss = pick(v?.boss, BOSS_IDS), last = v?.last, enemy = results.length >= FIGHTS - 1 ? BOSSES[boss].line : offers[road[results.length % 2]] ?? null;
  const f = v?.fight, fight = f && typeof f === 'object' ? {
    k: small(f.k), part: int(f.part, 1, 2), from: lines(f.from), steps: steps(f.steps), lines: lines(f.lines), clash: small(f.clash), next: int(f.next, 1, 9999, 20), front: [null, null], end: pick(f.end, ['stop', 'won', 'lost'], 'lost'), tally: tally(f.tally),
  } : null;
  // A phase needs what it shows. Without that there is nothing to choose, and the run counts as over.
  let phase = pick(v?.phase, ['pick', 'plan', 'stop', 'loot', 'over'], 'over');
  const ok = { pick: offers.length === 3, plan: !!enemy, stop: !!fight, loot: !!fight && !!enemy, over: true }[phase];
  if (!ok || !heads.length || !bodies.length) phase = 'over';
  const live = new Set((fight?.lines[0] ?? []).filter((x) => x.head !== 'chick').map((x) => x.u));
  const swap = (x) => (Array.isArray(x) && live.has(x[0]) && live.has(x[1]) && x[0] !== x[1] ? [x[0], x[1]] : null);
  return {
    seed: typeof v?.seed === 'string' ? v.seed.slice(0, 80) : '', first: seat(v?.first), phase, k: small(v?.k),
    pool: { heads: list(v?.pool?.heads, HEAD_IDS.length).filter(isHead), bodies: list(v?.pool?.bodies, BODY_IDS.length).filter(isBody) },
    boss, heads, bodies, hearts: int(v?.hearts, 0, HEARTS), results, offers, picks, road,
    ready: pair(v?.ready, yes), fight,
    stop: phase === 'stop' ? { swaps: pair(v?.stop?.swaps, swap), here: pair(v?.stop?.here, yes), until: Number.isFinite(v?.stop?.until) ? v.stop.until : 0 } : null,
    take: pair(v?.take, (i) => (enemy ? int(i, 0, enemy.length - 1, null) : null)),
    won: phase === 'over' ? yes(v?.won) : null,
    last: { n: int(last?.n, 0, 1e9), type: pick(last?.type, ['setup', 'swap', 'pick', 'take', 'ready', 'here', 'time']), seat: seat(last?.seat) },
  };
}
