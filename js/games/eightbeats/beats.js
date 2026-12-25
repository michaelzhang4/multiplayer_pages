// What happens on the eight beats. There is only this one loop: the rules play a round with it, the board takes its numbers from it while
// moves are being laid, and the bots in dev/eightbeats-bots.mjs try every plan with it, 80,000 for a round. So it counts in plain numbers.
//
// On every beat, in this order:
//   1. Everything of both players that lands here becomes one hit. The enemy loses what gets through.
//   2. The other effects of these moves begin: walls, pushes and so on. "The next attack" is the next one after this beat.
//   3. The enemy's attack on this beat, unless it is off, or a wall stands here.
// What goes past beat 8 opens the next round.
//
// With a list as `rec` it writes down what happens, one step after the other. `b` is the beat:
//   land {b, seat, m, k, each, times, n, plus: [[why, n]]}   later {b, seat, m, why: 'next' | 'echo', n}   relic {b, id, n}
//   boost {b, seat, m, n}   hit {b, raw, n, how: [...], hp}   off {b, at, n, why: 'lost' | 'beat'}   wall {b, seat, m, until}
//   push {b, seat, m, from, to, n, less}   cut {b, seat, m, at, n}   stoke {b, seat, m, n}   fuse {b, n}
//   attack {b, n, wall: [seat, m] | null, health}   mirror {b, n, hp}   won {b}   lost {b}
import { ANGER, BEATS, ENEMIES, EVOLVED_BIG, MONSTERS, RELICS } from './roster.js';

const MOST = 16; // attacks, walls and echoes at a time
export const MORE = ['alone', 'chain', 'rest', 'whistle', 'stoke']; // why a strike does more

export const moveOf = (mon, k) => MONSTERS[mon.id][k];
export const lengthOf = (mon, k) => (k === 1 && mon.evolved ? EVOLVED_BIG : moveOf(mon, k).len);
/** Whether a move does damage at all. */
export const hits = (mv) => !!(mv.dmg || mv.late);

/** The plan of an enemy for its nth round, 0 is the first. */
export function barOf(foe, round) {
  const { bars } = ENEMIES[foe], more = ANGER * Math.floor(round / bars.length);
  return bars[round % bars.length].map(([at, n, need, beat]) => [at, n + more, need, beat]);
}

/**
 * A round, ready to be played: all that the loop needs, as numbers.
 * @param {object} s  { foe, hp, round, carry, teams: [mons, mons], relics: [id], health }
 */
export function stage({ foe, hp, round, carry, teams, relics, health }) {
  const e = ENEMIES[foe], plan = barOf(foe, round), has = (id) => relics.includes(id), flags = (beats) => beats.reduce((mask, b) => mask | (1 << b), 0);
  // Attacks: what is left of the last round, then those of this one. The loop works on a copy.
  const all = [...(carry?.attacks ?? []), ...plan.map(([at, n, need, beat]) => ({ at, n, need, beat, cut: 0 }))].slice(0, MOST), row = (key) => Int32Array.from(all, (a) => a[key]);
  return {
    hp, max: e.hp, health, shell: e.shell ?? 0, cap: e.cap ?? 0, step: e.fuse ?? 0, tock: !!e.tock, gulp: !!e.gulp, heals: !!e.heals, fuse: carry?.fuse ?? 0,
    loud: has('metronome') ? flags(RELICS.metronome.on) : 0,
    fork: has('fork'), echo: has('encore'), drum: has('drum'), icicle: has('icicle'), mirror: has('mirror'), whistle: has('whistle') ? RELICS.whistle.n : 0,
    moves: teams.map((team, seat) => team.flatMap((mon, m) => [0, 1].map((k) => {
      const mv = moveOf(mon, k);
      return {
        seat, m, k, by: seat * 16 + m, dmg: mv.dmg ?? 0, times: mv.times ?? 1, late: mv.late ?? 0, alone: mv.alone ?? 0, chain: mv.chain ?? 0, rest: mv.rest ?? 0, next: mv.next ?? [], pierce: !!mv.pierce, boost: !!mv.boost,
        push: mv.push ?? 0, wall: mv.wall ?? 0, cut: mv.cut ?? 0, stoke: mv.stoke ?? 0, hits: hits(mv), acts: !!(mv.push || mv.wall || mv.cut || mv.stoke || mv.boost),
      };
    }))),
    attacks: all.length, at0: row('at'), need0: row('need'), cut0: row('cut'), n: row('n'), beat: row('beat'), needy: all.some((a) => a.need > 0),
    at: new Int32Array(all.length), need: new Int32Array(all.length), cut: new Int32Array(all.length),
    walls0: carry?.walls ?? [], wallTo: new Int32Array(MOST), wallBy: new Int32Array(MOST),
    later0: carry?.later ?? [], lateAt: new Int32Array(MOST), lateN: new Int32Array(MOST), lateBy: new Int32Array(MOST), lateEcho: new Int32Array(MOST),
    stokeA: carry?.stoke?.[0] ?? 0, stokeB: carry?.stoke?.[1] ?? 0,
    out: { hp: 0, loss: 0, won: false, lost: false, b: 0, walls: 0, laters: 0, stokeA: 0, stokeB: 0, fuse: 0 },
  };
}

/** A row as the loop reads it: which move lands on a beat, and on which beats a move lands that had a free beat before it. */
export function rowOf(team, laid) {
  const land = new Array(BEATS + 1).fill(-1);
  let busy = 0, free = 0;
  for (const { m, k, at } of laid) { land[at] = m * 2 + k; for (let t = at - lengthOf(team[m], k) + 1; t <= at; t++) busy |= 1 << t; }
  for (const { m, k, at } of laid) { const from = at - lengthOf(team[m], k) + 1; if (from > 1 && !(busy & (1 << (from - 1)))) free |= 1 << at; }
  return { land, free };
}

/** The beats something of the enemy lands on, as bits. */
const beatsOf = (at, attacks) => { let mask = 0; for (let i = 0; i < attacks; i++) if (at[i]) mask |= 1 << at[i]; return mask; };

/** Plays a round. The answer is `w.out`, the same object every time. */
export function play(w, rowA, rowB, rec = null) {
  const { at, need, cut, wallTo, wallBy, lateAt, lateN, lateBy, attacks, step, shell, cap, moves } = w, hitN = w.n, landA = rowA.land, landB = rowB.land, A = moves[0], B = moves[1];
  let { hp, fuse, stokeA, stokeB, echo, gulp } = w, loss = 0, streak = 0, boostAt = 0, boostBy = 0, walls = 0, laters = 0, lateMask = 0, hitA = false, hitB = false, won = false, lost = false, end = 0;
  for (let i = 0; i < attacks; i++) { at[i] = w.at0[i]; need[i] = w.need0[i]; cut[i] = w.cut0[i]; }
  let mask = beatsOf(at, attacks);
  if (w.walls0.length) for (const x of w.walls0) { wallTo[walls] = x.until; wallBy[walls++] = x.seat * 16 + x.m; }
  if (w.later0.length) for (const x of w.later0) { lateMask |= 1 << x.at; lateAt[laters] = x.at; lateN[laters] = x.n; lateBy[laters] = x.seat * 16 + x.m; w.lateEcho[laters++] = x.echo ? 1 : 0; }

  for (let t = 1; t <= BEATS; t++) {
    const ia = landA[t], ib = landB[t], bit = 1 << t;
    if (ia < 0 && ib < 0 && !((mask | lateMask) & bit)) { // nothing at all
      streak = 0; hitA = false; hitB = false;
      if (step) { fuse += step; if (rec) rec.push({ t: 'fuse', b: t, n: fuse }); }
      continue;
    }

    // ---- 1. one hit
    let sumA = 0, sumB = 0, nA = 0, nB = 0, dealt = 0;
    const ma = ia < 0 ? null : A[ia], mb = ib < 0 ? null : B[ib], goA = ma !== null && ma.hits, goB = mb !== null && mb.hits, late = (lateMask & bit) !== 0;
    if (late) for (let i = 0; i < laters; i++) if (lateAt[i] === t) { if (lateBy[i] < 16) sumA += lateN[i]; else sumB += lateN[i]; if (rec) rec.push({ t: 'later', b: t, seat: lateBy[i] >> 4, m: lateBy[i] & 15, why: w.lateEcho[i] ? 'echo' : 'next', n: lateN[i] }); }
    if (goA) { nA = strike(w, ma, t, !goB && !late, hitB, (rowA.free & bit) !== 0, stokeA, rec); stokeA = 0; sumA += nA; }
    if (goB) { nB = strike(w, mb, t, !goA && !late, hitA, (rowB.free & bit) !== 0, stokeB, rec); stokeB = 0; sumB += nB; }
    hitA = sumA > 0; hitB = sumB > 0;
    let raw = sumA + sumB;
    if (raw > 0) {
      const pierce = (goA && ma.pierce) || (goB && mb.pierce), how = rec ? [] : null;
      streak++;
      if (w.fork && hitA && hitB) { const x = sumA < sumB ? sumA : sumB; raw += x; if (rec) rec.push({ t: 'relic', b: t, id: 'fork', n: x }); }
      if (w.loud & bit) { raw += RELICS.metronome.n; if (rec) rec.push({ t: 'relic', b: t, id: 'metronome', n: RELICS.metronome.n }); }
      if (boostAt === t) { if (rec) rec.push({ t: 'boost', b: t, seat: boostBy >> 4, m: boostBy & 15, n: raw }); raw *= 2; }
      if (w.drum && streak % RELICS.drum.every === 0) { if (rec) rec.push({ t: 'relic', b: t, id: 'drum', n: raw }); raw *= 2; }
      dealt = raw;
      if (w.tock && streak > 1) { dealt *= 2; if (rec) how.push('tock'); }
      if (pierce) { if (rec && (gulp || cap || shell)) how.push('pierce'); }
      else if (gulp) { gulp = false; if (rec) how.push(w.heals ? 'feast' : 'gulp'); if (w.heals) hp = Math.min(w.max, hp + dealt); dealt = 0; }
      else {
        if (w.gulp) gulp = true;
        if (cap && dealt > cap) { dealt = cap; if (rec) how.push('cap'); }
        if (shell) { dealt = dealt > shell ? dealt - shell : 0; if (rec) how.push('shell'); }
      }
      hp = hp > dealt ? hp - dealt : 0;
      if (rec) rec.push({ t: 'hit', b: t, raw, n: dealt, how, hp });
      if (hp === 0) { won = true; end = t; if (rec) rec.push({ t: 'won', b: t }); break; }
      if (dealt && w.needy) {
        for (let i = 0; i < attacks; i++) if (need[i] > 0 && at[i]) { need[i] -= dealt; if (need[i] <= 0) { if (rec) rec.push({ t: 'off', b: t, at: at[i], n: hitN[i], why: 'lost' }); at[i] = 0; } }
        mask = beatsOf(at, attacks);
      }
      if (echo && ((goA && ma.k === 1) || (goB && mb.k === 1)) && laters < MOST) { // the first big move; the stronger one if two land together
        const a = goA && ma.k === 1 ? nA : 0, b = goB && mb.k === 1 ? nB : 0, first = a >= b;
        lateAt[laters] = t + 1; lateN[laters] = first ? a : b; lateBy[laters] = first ? ma.by : mb.by; w.lateEcho[laters++] = 1; lateMask |= bit << 1; echo = false;
      }
      if (goA && ma.next.length) for (let i = 0; i < ma.next.length && laters < MOST; i++) { lateAt[laters] = t + 1 + i; lateN[laters] = ma.next[i]; lateBy[laters] = ma.by; w.lateEcho[laters++] = 0; lateMask |= bit << (1 + i); }
      if (goB && mb.next.length) for (let i = 0; i < mb.next.length && laters < MOST; i++) { lateAt[laters] = t + 1 + i; lateN[laters] = mb.next[i]; lateBy[laters] = mb.by; w.lateEcho[laters++] = 0; lateMask |= bit << (1 + i); }
    } else {
      streak = 0;
      if (step) { fuse += step; if (rec) rec.push({ t: 'fuse', b: t, n: fuse }); }
    }

    // ---- 2. what else these moves do
    for (let seat = 0; seat < 2; seat++) {
      const mv = seat ? mb : ma;
      if (mv === null || !mv.acts) continue;
      if (mv.wall && walls < MOST) { wallTo[walls] = t + mv.wall; wallBy[walls++] = mv.by; if (rec) rec.push({ t: 'wall', b: t, seat, m: mv.m, until: t + mv.wall }); }
      if (mv.boost) { boostAt = t + 1; boostBy = mv.by; }
      if (mv.stoke) { if (seat) stokeA += mv.stoke; else stokeB += mv.stoke; if (rec) rec.push({ t: 'stoke', b: t, seat, m: mv.m, n: mv.stoke }); }
      if (mv.push || mv.cut) {
        const rest = mask >>> (t + 1), soon = rest ? t + 1 + (31 - Math.clz32(rest & -rest)) : 0;
        let sum = 0, less = 0;
        if (soon) for (let i = 0, first = true; i < attacks; i++) if (at[i] === soon) {
          sum += hitN[i] - cut[i];
          if (mv.push) { at[i] = soon + mv.push; if (first && w.icicle) cut[i] += less = RELICS.icicle.n; }
          if (first && mv.cut) cut[i] += mv.cut;
          first = false;
        }
        if (mv.push) mask = beatsOf(at, attacks);
        if (rec) { if (mv.push) rec.push({ t: 'push', b: t, seat, m: mv.m, from: soon, to: soon ? soon + mv.push : 0, n: Math.max(0, sum), less }); if (mv.cut) rec.push({ t: 'cut', b: t, seat, m: mv.m, at: soon, n: mv.cut }); }
      }
    }

    // ---- 3. the enemy
    if (!(mask & bit)) continue;
    let there = false, n = 0;
    for (let i = 0; i < attacks; i++) if (at[i] === t) {
      at[i] = 0;
      if (w.beat[i] && dealt >= w.beat[i]) { if (rec) rec.push({ t: 'off', b: t, at: t, n: hitN[i], why: 'beat' }); continue; }
      there = true;
      n += hitN[i] - cut[i];
    }
    if (!there) continue;
    n = (n > 0 ? n : 0) + fuse;
    fuse = 0;
    let wall = -1;
    if (n > 0) for (let i = 0; i < walls; i++) if (wallTo[i] >= t && (wall < 0 || wallTo[i] < wallTo[wall])) wall = i; // the one that would go first
    if (wall >= 0) {
      if (rec) rec.push({ t: 'attack', b: t, n, wall: [wallBy[wall] >> 4, wallBy[wall] & 15], health: w.health - loss });
      wallTo[wall] = 0;
      if (w.mirror) {
        const back = n >> 1;
        hp = hp > back ? hp - back : 0;
        if (rec) rec.push({ t: 'mirror', b: t, n: back, hp });
        if (hp === 0) { won = true; end = t; if (rec) rec.push({ t: 'won', b: t }); break; }
      }
    } else {
      loss += n;
      if (rec) rec.push({ t: 'attack', b: t, n, wall: null, health: Math.max(0, w.health - loss) });
      if (loss >= w.health) { lost = true; end = t; if (rec) rec.push({ t: 'lost', b: t }); break; }
    }
  }

  const { out } = w;
  out.hp = hp; out.loss = loss; out.won = won; out.lost = lost; out.b = end; out.walls = walls; out.laters = laters; out.stokeA = stokeA; out.stokeB = stokeB; out.fuse = fuse;
  return out;
}

/** The damage of a move that lands now. */
function strike(w, mv, t, alone, chain, rested, stoke, rec) {
  const a = alone ? mv.alone : 0, c = chain ? mv.chain : 0, r = rested ? mv.rest : 0, q = mv.k === 0 ? w.whistle : 0, each = mv.dmg + mv.late * t + a + c + r + q + stoke, n = each * mv.times;
  if (rec) rec.push({ t: 'land', b: t, seat: mv.seat, m: mv.m, k: mv.k, each, times: mv.times, n, plus: [a, c, r, q, stoke].flatMap((x, i) => (x ? [[MORE[i], x * mv.times]] : [])) });
  return n;
}

/** What goes on into the next round, straight after play(). */
export function carryOf(w) {
  const { out } = w, past = (t) => t > BEATS, attacks = [], walls = [], later = [];
  for (let i = 0; i < w.attacks; i++) if (past(w.at[i])) attacks.push({ at: w.at[i] - BEATS, n: w.n[i], need: w.need[i], beat: w.beat[i], cut: w.cut[i] });
  for (let i = 0; i < out.walls; i++) if (past(w.wallTo[i])) walls.push({ until: w.wallTo[i] - BEATS, seat: w.wallBy[i] >> 4, m: w.wallBy[i] & 15 });
  for (let i = 0; i < out.laters; i++) if (past(w.lateAt[i])) later.push({ at: w.lateAt[i] - BEATS, seat: w.lateBy[i] >> 4, m: w.lateBy[i] & 15, n: w.lateN[i], echo: !!w.lateEcho[i] });
  return { attacks, walls, later, stoke: [out.stokeA, out.stokeB], fuse: out.fuse };
}
export const NOTHING = { attacks: [], walls: [], later: [], stoke: [0, 0], fuse: 0 };
