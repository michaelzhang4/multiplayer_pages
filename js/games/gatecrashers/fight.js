// Both battles of a day, worked out in one go. Pure: the same rows always fight the same battle.
//
// There are two gates with two rows each: the line that defends it (side 0) and the crowd that wants in (side 1), front first. One clock runs
// for both gates. In every clash the two front monsters of each gate hit each other at the same time.
//
// `steps` tells the view what happened, in order. Monsters are named by their number `u`, and every step carries the values it leads to:
//   clash {n, hits}            both gates at once
//   fall  {who}                they are gone
//   howl  {by, who, hits}      `by` lost a friend beside it, so `who` strikes once more at the other gate
//   boom  {by, hits}           a last bang
//   grow  {who, n, atk, hp}    it has defeated somebody, for the first time in this battle
//   heal  {by, n, hp, to, more, toHp}   n for itself, `more` for the one in front at the other gate
//   over  {who, gate, why}     they go over to that gate. 'fly' is their own ability, 'free' that nobody is left to fight where they were
//   dive  {by, hits}           it strikes as it comes down there
//   inn   {by, n, all}         somebody has joined: all: [[u, atk, hp]]
// A hit is {by, to, n, hp}, with `drum: u` if a drummer made it stronger.
import { abilityOf } from './roster.js';

export const LAST_CLASH = 20; // whoever is still there then has made it
const MOST = 99;

/** What the one at place `i` hits for if it stands in front. Whoever stands behind it may add something. */
export function attackOf(row, i = 0) {
  const m = row[i], next = row[i + 1];
  return Math.min(MOST, (abilityOf(m).ox ? m.hp : m.atk) + (next ? abilityOf(next).drum ?? 0 : 0));
}

/**
 * @param {{ lines: object[][], crowds: object[][], boss?: boolean }} start  rows of { u, id, evolved, atk, hp } by gate. On a boss day both rows
 *   defend one gate, so whoever has nobody left to fight helps the others
 * @param {boolean} record  false: only the outcome, for bots
 */
export function fight({ lines, crowds, boss = false }, record = true) {
  const steps = [], rows = [[[], []], [[], []]], grown = {}; // `grown`: u -> what it has gained for good
  let n = 0, down = false, healers = false, takeOff = 0; // when somebody flies, if anybody does
  for (let side = 0; side < 2; side++) for (let gate = 0; gate < 2; gate++) for (const m of (side ? crowds : lines)[gate]) {
    const can = abilityOf(m);
    if (can.heal) healers = true;
    if (can.over) takeOff = can.over;
    rows[side][gate].push({ u: m.u, id: m.id, can, atk: m.atk, hp: m.hp, max: m.hp, side, gate, by: null });
  }

  const drummer = (row) => (row.length > 1 && row[1].can.drum ? row[1] : null);
  const power = (m, drum) => Math.min(MOST, (m.can.ox ? m.hp : m.atk) + (drum ? drum.can.drum : 0));

  /** One blow lands. Comes back as a hit for the steps. */
  function land(by, to, n, drum = null) {
    if (to.hp > 0 && to.hp <= n) { to.by = by; down = true; } // that was the last one it could take
    to.hp -= n;
    return record ? { by: by.u, to: to.u, n, hp: Math.max(0, to.hp), ...(drum ? { drum: drum.u } : {}) } : null;
  }
  /** Somebody strikes with `n`, at everybody it reaches. */
  function strike(m, foes, n, drum, hits) {
    const last = Math.min(foes.length - 1, m.can.split ?? 0);
    for (let i = 0; i <= last; i++) hits.push(land(m, foes[i], n, drum));
  }

  function clash() {
    const hits = [];
    n++;
    for (let gate = 0; gate < 2; gate++) {
      const ours = rows[0][gate], theirs = rows[1][gate];
      if (!ours.length || !theirs.length) continue;
      const a = drummer(ours), b = drummer(theirs), n0 = power(ours[0], a), n1 = power(theirs[0], b); // both strengths before either of them lands
      strike(ours[0], theirs, n0, a, hits);
      strike(theirs[0], ours, n1, b, hits);
    }
    if (record) steps.push({ t: 'clash', n, hits });
    while (down) settle();
  }

  /** Whoever has no health left falls, and that may set off more. */
  function settle() {
    const fallen = [], heard = [];
    down = false;
    for (let gate = 0; gate < 2; gate++) for (let side = 0; side < 2; side++) {
      const row = rows[side][gate], before = fallen.length;
      for (let i = 0; i < row.length; i++) {
        if (row[i].hp > 0) continue;
        fallen.push(row[i]);
        for (let j = i - 1; j <= i + 1; j += 2) if (row[j]?.can.howl && row[j].hp > 0) heard.push(row[j]);
      }
      if (fallen.length > before) rows[side][gate] = row.filter((m) => m.hp > 0);
    }
    if (record) steps.push({ t: 'fall', who: fallen.map((m) => m.u) });
    for (const m of fallen) {
      const foe = rows[1 - m.side][m.gate][0], eater = m.by;
      if (m.can.boom && foe) { const hit = land(m, foe, m.can.boom); if (record) steps.push({ t: 'boom', by: m.u, hits: [hit] }); }
      if (eater?.can.eat && eater.hp > 0 && !grown[eater.u]) { // one meal a day
        const more = eater.can.eat;
        eater.atk = Math.min(MOST, eater.atk + more); eater.hp += more; eater.max += more;
        grown[eater.u] = more;
        if (record) steps.push({ t: 'grow', who: eater.u, n: more, atk: eater.atk, hp: eater.hp });
      }
    }
    for (const f of heard) for (let i = 0; i < f.can.howl; i++) {
      const row = rows[f.side][1 - f.gate], foes = rows[1 - f.side][1 - f.gate], who = row[0];
      if (f.hp <= 0 || !who || !foes.length || who.hp <= 0 || foes[0].hp <= 0) break;
      const hits = [], drum = drummer(row);
      strike(who, foes, power(who, drum), drum, hits);
      if (record) steps.push({ t: 'howl', by: f.u, who: who.u, hits });
    }
  }

  function heal() {
    for (let gate = 0; gate < 2; gate++) for (let side = 0; side < 2; side++) for (const m of rows[side][gate]) {
      const most = m.can.heal;
      if (!most) continue;
      const own = Math.min(most, m.max - m.hp), to = rows[side][1 - gate][0], more = to ? Math.min(most - own, to.max - to.hp) : 0;
      if (!own && !more) continue;
      m.hp += own;
      if (more) to.hp += more;
      if (record) steps.push({ t: 'heal', by: m.u, n: own, hp: m.hp, ...(more ? { to: to.u, more, toHp: to.hp } : {}) });
    }
  }

  function go(who, side, gate, why) {
    const row = rows[side][gate], hosts = row.filter((m) => m.can.inn);
    for (const m of who) { m.gate = gate; row.push(m); }
    if (record) steps.push({ t: 'over', who: who.map((m) => m.u), gate, why });
    for (const host of hosts) {
      const more = host.can.inn * who.length;
      for (const m of row) { m.atk = Math.min(MOST, m.atk + more); m.hp += more; m.max += more; }
      if (record) steps.push({ t: 'inn', by: host.u, n: more, all: row.map((m) => [m.u, m.atk, m.hp]) });
    }
  }

  /** Those who fly start at the same time, so two of them can change places. */
  function fly() {
    const off = [0, 1].flatMap((side) => [0, 1].map((gate) => ({ side, gate, who: rows[side][gate].filter((m) => m.can.over === n) }))).filter((x) => x.who.length);
    for (const { side, gate, who } of off) rows[side][gate] = rows[side][gate].filter((m) => !who.includes(m));
    for (const { side, gate, who } of off) go(who, side, 1 - gate, 'fly');
    for (const { side, who } of off) for (const m of who) {
      const foes = rows[1 - side][m.gate], hits = [];
      if (!m.can.dive || !foes.length || foes[0].hp <= 0) continue;
      strike(m, foes, power(m, null), null, hits);
      if (record) steps.push({ t: 'dive', by: m.u, hits });
    }
    while (down) settle();
  }

  /** One gate for both lines: whoever has won, or has nobody left to stop them, goes where the fighting is. */
  function gather() {
    for (let gate = 0; gate < 2; gate++) for (let side = 0; side < 2; side++) {
      const own = rows[side][gate];
      if (!own.length || rows[1 - side][gate].length || !rows[1 - side][1 - gate].length) continue;
      rows[side][gate] = [];
      go(own, side, 1 - gate, 'free');
    }
  }

  const fighting = (gate) => rows[0][gate].length > 0 && rows[1][gate].length > 0;
  while (n < LAST_CLASH && (fighting(0) || fighting(1))) {
    clash();
    if (healers) heal();
    if (n === takeOff) fly();
    if (boss) gather();
  }
  return { rows, clashes: n, grown, steps };
}
