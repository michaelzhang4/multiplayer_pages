// The host's page sends the state, and it could send anything. This makes a clean one out of it: pieces of the roster, words from fixed
// lists, whole numbers in range, and parts that fit together. Behind this point the view can rely on every type. A real state stays as it is.
import { BOSS, CAMP } from './logic.js';
import { MORE, lengthOf } from './beats.js';
import { BEATS, ENEMIES, IDS, RELIC_IDS, STOPS, isEnemy, isMonster, isRelic } from './roster.js';

const list = (v, max = 100) => (Array.isArray(v) ? v.slice(0, max) : []);
const int = (v, lo, hi, other = lo) => (Number.isInteger(v) && v >= lo && v <= hi ? v : other);
const small = (v) => int(v, 0, 9999);
const seat = (v) => (v === 1 ? 1 : 0);
const beat = (v) => int(v, 1, BEATS);
const pick = (v, from, other = from[0]) => (from.includes(v) ? v : other);
const pair = (v, one) => [one(v?.[0], 0), one(v?.[1], 1)];
const once = (all, key) => { const seen = new Set(); return all.filter((x) => !seen.has(key(x)) && seen.add(key(x))); };

const MOST_MONSTERS = 6, MAX_HEALTH = 999;
const monster = (v) => (isMonster(v?.id) ? { id: v.id, evolved: v.evolved === true, tired: v.tired === true } : null);
/** Never empty, and nobody twice: the page builds one part per monster. */
function teams(v) {
  const out = pair(v, (team) => list(team, MOST_MONSTERS).map(monster).filter(Boolean)), seen = new Set();
  const clean = out.map((team) => team.filter((mon) => !seen.has(mon.id) && seen.add(mon.id)));
  for (const team of clean) if (!team.length) { const id = IDS.find((x) => !seen.has(x)); seen.add(id); team.push({ id, evolved: false, tired: false }); }
  return clean;
}
const relics = (v) => once(list(v, RELIC_IDS.length).filter((r) => isRelic(r?.id)).map((r) => ({ id: r.id, seat: seat(r.seat) })), (r) => r.id);

/** Moves that exist, one per monster, and none over another. */
function row(v, team) {
  const out = [];
  for (const x of list(v, MOST_MONSTERS)) {
    const m = int(x?.m, 0, team.length - 1, -1), k = int(x?.k, 0, 1, -1), at = int(x?.at, 1, BEATS, 0);
    if (m < 0 || k < 0 || out.some((o) => o.m === m)) continue;
    const from = at - lengthOf(team[m], k) + 1;
    if (from < 1 || out.some((o) => o.at >= from && o.at - lengthOf(team[o.m], o.k) + 1 <= at)) continue;
    out.push({ m, k, at });
  }
  return out.sort((a, b) => a.at - b.at);
}

function carry(v, mons) {
  const m = (s, x) => int(x, 0, mons[s].length - 1);
  return {
    attacks: list(v?.attacks, 12).map((a) => ({ at: beat(a?.at), n: small(a?.n), need: small(a?.need), beat: small(a?.beat), cut: small(a?.cut) })),
    walls: list(v?.walls, 6).map((x) => ({ until: beat(x?.until), seat: seat(x?.seat), m: m(seat(x?.seat), x?.m) })),
    later: list(v?.later, 8).map((x) => ({ at: beat(x?.at), seat: seat(x?.seat), m: m(seat(x?.seat), x?.m), n: small(x?.n), echo: x?.echo === true })),
    stoke: pair(v?.stoke, small), fuse: small(v?.fuse),
  };
}

const HOW = ['tock', 'gulp', 'feast', 'cap', 'shell', 'pierce'];
/** One function per kind of step, see beats.js. What is not here is dropped. */
const STEPS = {
  land: (e, m) => ({ ...m(e), k: int(e.k, 0, 1), each: small(e.each), times: int(e.times, 1, 99), n: small(e.n), plus: list(e.plus, 9).filter((p) => MORE.includes(p?.[0])).map((p) => [p[0], small(p[1])]) }),
  later: (e, m) => ({ ...m(e), why: pick(e.why, ['next', 'echo']), n: small(e.n) }),
  relic: (e) => ({ id: pick(e.id, RELIC_IDS), n: small(e.n) }),
  boost: (e, m) => ({ ...m(e), n: small(e.n) }),
  hit: (e) => ({ raw: small(e.raw), n: small(e.n), how: list(e.how, 6).filter((h) => HOW.includes(h)), hp: small(e.hp) }),
  off: (e) => ({ at: int(e.at, 1, 2 * BEATS), n: small(e.n), why: pick(e.why, ['lost', 'beat']) }),
  wall: (e, m) => ({ ...m(e), until: int(e.until, 1, 2 * BEATS) }),
  push: (e, m) => ({ ...m(e), from: int(e.from, 0, 2 * BEATS), to: int(e.to, 0, 2 * BEATS), n: small(e.n), less: small(e.less) }),
  cut: (e, m) => ({ ...m(e), at: int(e.at, 0, 2 * BEATS), n: small(e.n) }),
  stoke: (e, m) => ({ ...m(e), n: small(e.n) }),
  fuse: (e) => ({ n: small(e.n) }),
  attack: (e, m) => ({ n: small(e.n), wall: Array.isArray(e.wall) ? Object.values(m({ seat: e.wall[0], m: e.wall[1] })) : null, health: small(e.health) }),
  mirror: (e) => ({ n: small(e.n), hp: small(e.hp) }),
  won: () => ({}), lost: () => ({}),
};
function steps(v, mons) {
  const who = (e) => { const s = seat(e.seat); return { seat: s, m: int(e.m, 0, mons[s].length - 1) }; };
  return list(v, 200).flatMap((e) => (typeof e?.t === 'string' && Object.hasOwn(STEPS, e.t) ? [{ t: e.t, b: beat(e.b), ...STEPS[e.t](e, who) }] : []));
}

function shown(v) {
  if (!v || !isEnemy(v.foe)) return null;
  const mons = teams(v.teams), max = ENEMIES[v.foe].hp;
  return {
    r: int(v.r, 0, 1e6), foe: v.foe, stop: int(v.stop, 0, BOSS), round: int(v.round, 0, 999), hp: int(v.hp, 0, max, max), max, health: int(v.health, 0, MAX_HEALTH), carry: carry(v.carry, mons),
    teams: mons, relics: relics(v.relics), rows: [row(v.rows?.[0], mons[0]), row(v.rows?.[1], mons[1])], steps: steps(v.steps, mons), won: v.won === true, lost: v.lost === true,
  };
}

const offer = (v) => list(v, 3).filter((x) => (x?.kind === 'monster' && isMonster(x.id)) || (x?.kind === 'relic' && isRelic(x.id))).map((x) => ({ kind: x.kind, id: x.id }));

export function vetted(v) {
  const mons = teams(v?.teams), path = STOPS.map((foes, i) => pick(v?.path?.[i], foes)), stop = int(v?.stop, 0, BOSS), foe = path[stop === BOSS ? 3 : Math.min(stop, 2)];
  const offers = Array.isArray(v?.offers) ? pair(v.offers, offer) : null, f = v?.fight;
  // The phase and what belongs to it have to fit together, whatever was sent.
  let phase = pick(v?.phase, ['plan', 'reward', 'camp', 'over']);
  if (phase === 'reward' && !(offers && offers.every((o) => o.length))) phase = 'plan';
  if (phase === 'camp' && stop !== CAMP) phase = 'plan';
  if (phase === 'plan' && stop === CAMP) phase = 'camp';
  const choices = (s) => (phase === 'reward' ? offers[s].length : phase === 'camp' ? 1 + mons[s].length : 0), max = ENEMIES[foe].hp, planning = phase === 'plan' || phase === 'over';
  return {
    seed: typeof v?.seed === 'string' ? v.seed.slice(0, 64) : '', phase, r: int(v?.r, 0, 1e6), stop, path,
    health: int(v?.health, 0, MAX_HEALTH), max: int(v?.max, 1, MAX_HEALTH, 60),
    teams: mons, relics: relics(v?.relics),
    pool: { monsters: once(list(v?.pool?.monsters, 12).filter(isMonster), String), relics: once(list(v?.pool?.relics, 8).filter(isRelic), String) },
    fight: planning ? { foe, hp: int(f?.hp, 0, max, max), max, round: int(f?.round, 0, 999), carry: carry(f?.carry, mons) } : null,
    rows: phase === 'plan' ? [row(v?.rows?.[0], mons[0]), row(v?.rows?.[1], mons[1])] : [[], []],
    offers: phase === 'reward' ? offers : null, picks: pair(v?.picks, (i, s) => (choices(s) ? int(i, 0, choices(s) - 1, null) : null)), ready: pair(v?.ready, (on) => on === true),
    since: Number.isFinite(v?.since) ? v.since : null, times: list(v?.times, 99).map((x) => ({ stop: int(x?.stop, 0, BOSS), round: int(x?.round, 0, 999), ms: int(x?.ms, 0, 36e5) })),
    tally: list(v?.tally, 40).filter((x) => typeof x?.key === 'string' && (isRelic(x.key) || (/^[01]/.test(x.key) && isMonster(x.key.slice(1))))).map((x) => ({ key: x.key, hit: small(x.hit), stop: small(x.stop), push: small(x.push) })),
    shown: shown(v?.shown), won: v?.won === true,
    last: { n: int(v?.last?.n, 0, 1e9), type: pick(v?.last?.type, ['setup', 'look', 'lay', 'take', 'pick', 'ready']), seat: seat(v?.last?.seat) },
  };
}
