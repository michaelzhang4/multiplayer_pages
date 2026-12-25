// One fight, worked out in one go. Pure: no chance, no clock. The same team against the same opponent always ends the same.
//
// A round: it starts, the opponent attacks (once or twice), it ends. Each of these can wake animals, and what an animal does can wake
// the next: that is a chain. In a chain every animal acts once, and the second one is 2 stronger, the third 4, the fourth 6. If several
// are awake, the one with the lowest number goes first. The opponent reacts at once, before the next animal, and also once per chain.
//
// Steps, in order, for the playback. `by` is who caused it: 0 to 3 an animal, 'a0' or 'a1' an ability of the opponent, 'start', 'attack',
// 'end' the round itself.
//   round { n }                                     chain { by }                      attack {}
//   wake { i, ev, by }                              animal i heard `ev` and gets up
//   act { i, k, plus }                              it acts as the k-th of the chain; `plus` is all that comes on top of its tail
//   foe { a, ev, by }                               ability a of the opponent
//   hit { n, block, hp, shield }                    on the opponent        fshield { n, shield }   fheal { n, hp }   rage { n }
//   hurt { n, block, hp, shield }                   on us                  shield { n, shield }    heal { n, hp }
//   rouse { n }   hush {}   mute {}   saved {}      steal { n, shield, fshield }          slam { n }  our shield is used up for a hit
//   stop { k }                                      nobody is left who wakes up; k animals have acted
//   over { won, why }                               why: 'down' the opponent is beaten, 'health' ours is gone, 'time' six rounds are over
import { BIG, HEAD_UP, HEADS, NAP, RISE, TAILS } from './halves.js';

export const ROUNDS = 6, HALF = 3;
export const STEP = 2; // stronger with every place in the chain
export const TEAM = 4;

/** @param {{ hp: number }} foe */
export const newFight = (foe, health) => ({
  round: 0, hp: health, max: health, shield: 0,
  foe: { hp: foe.hp, max: foe.hp, shield: 0, rage: 0 },
  hits: 0,        // ours, for the Woodpecker
  grown: 0,       // how often the Elephant has acted
  saved: false,   // the Possum does it once per fight
  move: null,     // the last move of an animal, for the Lyrebird: { does, nums, pierce, rouse, pull, hush, slam }
  over: null,     // { won, why }
  tally: [0, 1, 2, 3].map(() => ({ acts: 0, hit: 0, shield: 0, heal: 0 })), // what each place of the team has done
});
export const copyFight = (f) => ({ ...f, foe: { ...f.foe }, tally: f.tally.map((t) => ({ ...t })) });

/** What an animal's tail does with everything that belongs to the animal itself, before any chain. */
export function strength({ head, tail, hl = 1, tl = 1 }) {
  const t = TAILS[tail];
  return { n: t.n + t.up * (tl - 1), times: t.times ?? 1, plus: HEADS[head].plus + HEAD_UP * (hl - 1) };
}

/** Sets of animals and of abilities are bit masks, because the bots work out millions of fights. */
class Ring {
  constructor(f, team, foe, log) {
    this.f = f; this.foe = foe; this.log = log;
    this.units = [];
    for (let i = 0; i < TEAM; i++) { const u = team[i], s = strength(u); this.units.push({ on: HEADS[u.head].on, t: TAILS[u.tail], n: s.n, times: s.times, plus: s.plus }); }
    this.acted = 0; this.awake = 0;       // our animals in this chain
    this.reacted = 0; this.stirred = 0;   // the opponent's abilities in this chain
    this.causes = [null, null];           // what stirred an ability, for the log
    this.k = 0; this.rouse = 0; this.actor = 0;
    this.hushed = false; this.muted = false;
  }

  /** Something happened: whoever listens for it wakes up. */
  happens(ev, by) {
    const { units, foe: { abilities } } = this;
    if (!this.hushed) for (let a = 0; a < abilities.length; a++) if (abilities[a].on === ev && !((this.reacted | this.stirred) & (1 << a))) { this.stirred |= 1 << a; if (this.log) this.causes[a] = [ev, by]; }
    if (!this.muted) for (let i = 0; i < TEAM; i++) if (units[i].on === ev && !((this.acted | this.awake) & (1 << i))) { this.awake |= 1 << i; this.log?.push({ t: 'wake', i, ev, by }); }
  }

  end(won, why) { this.f.over = { won, why }; this.log?.push({ t: 'over', won, why }); }

  // ---------------------------------------------------------------- what can be done to either side

  /** Us, the opponent. */
  hit(n, pierce) {
    const { f, actor } = this, block = pierce ? 0 : Math.min(f.foe.shield, n);
    f.foe.shield -= block;
    f.foe.hp -= Math.min(f.foe.hp, n - block);
    f.hits++;
    f.tally[actor].hit += n;
    this.log?.push({ t: 'hit', n, block, hp: f.foe.hp, shield: f.foe.shield });
    if (f.foe.hp <= 0) return this.end(true, 'down');
    this.happens('hit', actor);
    if (n >= BIG) this.happens('big', actor);
    if (f.hits % 3 === 0) this.happens('third', actor);
  }

  /** The opponent, us. */
  hurt(n, by, pierce) {
    const { f } = this, had = f.shield > 0, block = pierce ? 0 : Math.min(f.shield, n);
    f.shield -= block;
    f.hp -= Math.min(f.hp, n - block);
    const saved = f.hp <= 0 && !f.saved && this.units.some((u) => u.on === 'saved');
    if (saved) { f.saved = true; f.hp = RISE; }
    this.log?.push({ t: 'hurt', n, block, hp: f.hp, shield: f.shield });
    if (saved) this.log?.push({ t: 'saved' });
    if (f.hp <= 0) return this.end(false, 'health');
    this.happens('hurt', by);
    if (had && f.shield === 0) this.happens('break', by);
    if (saved) this.happens('saved', by);
  }

  shield(n) { const { f, actor } = this; f.shield += n; f.tally[actor].shield += n; this.log?.push({ t: 'shield', n, shield: f.shield }); this.happens('shield', actor); }
  heal(n) { const { f, actor } = this, got = Math.min(n, f.max - f.hp); f.hp += got; f.tally[actor].heal += got; this.log?.push({ t: 'heal', n, hp: f.hp }); this.happens('heal', actor); }
  foeShield(n) { this.f.foe.shield += n; this.log?.push({ t: 'fshield', n, shield: this.f.foe.shield }); }
  foeHeal(n) { const { foe } = this.f; foe.hp += Math.min(n, foe.max - foe.hp); this.log?.push({ t: 'fheal', n, hp: foe.hp }); }

  // ---------------------------------------------------------------- moves

  /** What the animal does now: a bonus goes on the first of its numbers. Null: the Lyrebird, before anybody has done anything. */
  move(u) {
    const { f, k } = this, { t } = u, bonus = u.plus + STEP * (k - 1) + this.rouse;
    if (t.does === 'echo') { if (!f.move) return null; const nums = f.move.nums.slice(); nums[0] += bonus + u.n; return { ...f.move, nums }; }
    const n = u.n + (t.grow ? t.grow * f.grown : 0) + (t.each ? t.each * (k - 1) : 0), nums = [n + bonus];
    for (let i = 1; i < u.times; i++) nums.push(n);
    if (t.grow) f.grown++;
    return { does: t.does, nums, pierce: t.pierce === true, rouse: t.rouse ?? 0, pull: t.pull === true, hush: t.hush === true, slam: t.slam === true };
  }

  act(i) {
    const { f, units } = this, u = units[i];
    this.awake &= ~(1 << i); this.acted |= 1 << i; this.actor = i; this.k++;
    f.tally[i].acts++;
    this.log?.push({ t: 'act', i, k: this.k, plus: u.plus + STEP * (this.k - 1) + this.rouse });
    const m = this.move(u);
    if (!m) return;
    for (const n of m.nums) {
      if (m.does === 'hit') this.hit(n, m.pierce); else if (m.does === 'shield') this.shield(n); else this.heal(n);
      if (f.over) return;
    }
    if (m.slam && f.shield) { const n = f.shield; f.shield = 0; this.log?.push({ t: 'slam', n }); this.hit(n, false); if (f.over) return; }
    if (u.t.does !== 'echo') f.move = m;
    if (m.rouse) { this.rouse += m.rouse; this.log?.push({ t: 'rouse', n: m.rouse }); }
    if (m.hush && !this.hushed) { this.hushed = true; this.stirred = 0; this.log?.push({ t: 'hush' }); }
    if (m.pull && i + 1 < TEAM && !this.muted && !((this.acted | this.awake) & (1 << (i + 1)))) { this.awake |= 1 << (i + 1); this.log?.push({ t: 'wake', i: i + 1, ev: 'pull', by: i }); }
  }

  react(a) {
    const { f } = this, x = this.foe.abilities[a], me = `a${a}`;
    this.stirred &= ~(1 << a); this.reacted |= 1 << a;
    this.log?.push({ t: 'foe', a, ev: this.causes[a][0], by: this.causes[a][1] });
    if (x.does === 'hit') for (let i = 0; i < (x.times ?? 1) && !f.over; i++) this.hurt(x.n + f.foe.rage, me, x.pierce === true);
    else if (x.does === 'shield') this.foeShield(x.n);
    else if (x.does === 'heal') this.foeHeal(x.n);
    else if (x.does === 'rage') { f.foe.rage += x.n; this.log?.push({ t: 'rage', n: x.n }); }
    else if (x.does === 'mute') { this.muted = true; this.awake = 0; this.log?.push({ t: 'mute' }); }
    else if (x.does === 'steal') { const n = f.shield; f.shield = 0; f.foe.shield += n; this.log?.push({ t: 'steal', n, shield: 0, fshield: f.foe.shield }); }
    else if (x.does === 'echo' && f.move) {
      if (f.move.does === 'hit') { for (const n of f.move.nums) if (!f.over) this.hurt(n, me, f.move.pierce); }
      else if (f.move.does === 'shield') this.foeShield(f.move.nums[0]);
      else this.foeHeal(f.move.nums[0]);
    }
  }

  // ---------------------------------------------------------------- chains and rounds

  chain(by) {
    const { f } = this;
    this.acted = this.awake = this.reacted = this.stirred = this.k = this.rouse = 0;
    this.muted = false;
    this.log?.push({ t: 'chain', by });
    if (by === 'attack') { this.log?.push({ t: 'attack' }); this.hurt(this.foe.attack + f.foe.rage, by, false); }
    else { this.happens(by, by); if (by === 'start' && f.round % NAP === 0) this.happens('slow', by); }
    while (!f.over) {
      if (this.stirred) this.react(this.stirred & 1 ? 0 : 1);
      else if (this.awake) { let i = 0; while (!(this.awake & (1 << i))) i++; this.act(i); }
      else {
        if (this.k && !this.muted) this.happens('stop', this.actor);
        if (!this.stirred && !this.awake) break;
      }
    }
    if (!f.over) this.log?.push({ t: 'stop', k: this.k });
  }

  play(until) {
    const { f, foe } = this;
    while (!f.over && f.round < until) {
      f.round++;
      this.hushed = false;
      this.log?.push({ t: 'round', n: f.round });
      this.chain('start');
      for (let i = 0; i < foe.times && !f.over; i++) this.chain('attack');
      if (!f.over) this.chain('end');
      if (!f.over && f.round === ROUNDS) this.end(false, 'time');
    }
  }
}

/**
 * Plays on until the round `until` is over, or the fight is. Changes `f`.
 * @param {object} f        from newFight()
 * @param {object[]} team   four of { head, tail, hl, tl }
 * @param {object} foe      { attack, times, abilities: [{ on, does, n, times, pierce }] }
 * @param {object[]} [log]  steps are added here
 */
export function advance(f, team, foe, until, log = null) {
  new Ring(f, team, foe, log).play(until);
  return f;
}
