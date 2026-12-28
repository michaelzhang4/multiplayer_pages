// What hits look like: a whole row of them, what takes them (a shield, a raised bridge), what comes back (spikes), what they bring along, the zaps of large
// matches, and the pile of burn that hits every turn. Many hits are faster and faster and end in one number, so that twenty of them take hardly longer than eight.
import { el } from '../../core/dom.js';
import { TONES } from './art.js';

const FAN = [[-0.5, 0.15], [0.5, -0.05], [0, -0.5], [-0.6, -0.6], [0.6, -0.75]]; // where the hits of one move land: from the middle, in body sizes
const ALONG = new Set(['heal', 'max', 'shield', 'status', 'paint', 'charge', 'steal', 'stand']); // what a hit can bring along, before the next one of the same attack lands
const QUIET = 55; // ms between two sounds of a row

/** When the hits of an attack land, in ms after the first one. */
export const beatsOf = (n) => { const all = [0]; for (let gap = 165; all.length < n; gap *= 0.85) all.push(all.at(-1) + gap); return all; };
/** Beside each other, so that every one of them can be seen. */
export const fan = (n) => (n < 2 ? [[0, 0]] : n <= FAN.length ? FAN.slice(0, n) : Array.from({ length: n }, (_, i) => { const r = 0.85 * Math.sqrt((i + 0.6) / n), a = i * 2.4; return [Math.cos(a) * r, Math.sin(a) * r * 0.9 - 0.15]; }));

const strikes = (e) => e?.t === 'hit' && e.why === 'move', stings = (e) => e?.t === 'hit' && e.why === 'spikes';
const kindOf = (e) => (e.t === 'hit' ? e.why : e.key ?? e.t);
/** Is somebody beaten by this? Not if a last stand follows. */
export const ends = (e) => e.hp === 0 && !e.saved;
/**
 * The hits of an attack from step i on, each with what it brings along, as [[hit, heal], [hit, heal]], and where all that ends. Whatever the move does after its
 * last hit is no part of it: only what the hits before have brought as well, and what comes back at once.
 */
export function rowOf(steps, i) {
  const row = [];
  let own = [], end = i;
  for (let k = i; k < steps.length; k++) {
    const e = steps[k];
    if (strikes(e)) { row.at(-1)?.push(...own); own = []; row.push([e]); end = k; } else if (stings(e) || (ALONG.has(e.t) && !e.food)) own.push(e); else break;
  }
  const always = new Set(row.length > 1 ? row.at(-2).slice(1).map(kindOf) : []);
  for (let k = end + 1; row.length && k < steps.length && (stings(steps[k]) || steps[k].t === 'stand' || steps[k].key === 'bridge' || (ALONG.has(steps[k].t) && !steps[k].food && always.delete(kindOf(steps[k])))); k++) { row.at(-1).push(steps[k]); end = k; }
  return { row, end };
}

/** @param {object} v  what view.js shares
 *  @param {object} o  the places and gestures of play.js */
export function createStrikes(v, { spot, body, silver, fighter, number, flinch, quake, pop, say, beside, show, fall, toneOf, chipOf, toSign, leaves }) {
  const { api, wrap, pace, fx, pops, huds } = v, { wait, run } = pace;
  let loud = -1e9;
  /** So many hits in a row must not become a noise. */
  const sound = (name) => { const now = performance.now(); if (now - loud < QUIET) return; loud = now; api.sound(name); };

  // ---------------------------------------------------------------- one number for a whole row

  /** The sum of a row of hits, or of what they bring: it grows with every one of them. */
  function tally(c, key, at, sign, cls, n) {
    const all = (c.sums[key] ??= { sum: 0, node: null });
    all.sum += n;
    if (!all.node) pops.append(all.node = el('b', { class: `mm-num is-sum ${cls}`, style: { left: `${at.x}px`, top: `${at.y}px` } }, el('span', {}), key === 'hurt' && el('small', {})));
    all.node.firstChild.textContent = `${sign}${all.sum}`;
    if (key === 'hurt') all.node.lastChild.textContent = c.hits > 1 ? `${c.hits} hits` : '';
    run(all.node, [{ scale: 1.34 }, { scale: 1 }], { duration: 160, easing: 'ease-out' });
  }
  function letGo(c) {
    for (const { node } of Object.values(c.sums)) {
      run(node, [{ opacity: 1, translate: '0 0' }, { opacity: 1, translate: '0 0', offset: 0.6 }, { opacity: 0, translate: '0 -50%' }], { duration: 950, easing: 'ease-in', fill: 'forwards' });
      wait(950).then(() => node.remove());
    }
    c.sums = {};
  }

  // ---------------------------------------------------------------- one hit

  const shards = (s, n, colors = ['#ffffff', '#dfe6f5', '#a9b4d0']) => fx.burst(s.x, s.y, { n, colors, shape: 'shard', speed: [s.r * 3, s.r * 13], size: [s.r * 0.2, s.r * 0.5], gravity: s.r * 20, life: [320, 680] });
  /** What it does to a health bar and to the monster behind it: the shield goes first. `sum`: where the number of the whole row stands. */
  async function strike(e, c, at, { own = false, sum = null } = {}) {
    const m = c.actor?.m ?? 0, f = fighter(e.seat, m), from = body(1 - e.seat, m), strong = Math.min(1.5, 0.5 + e.n / 22), left = e.n - e.block;
    if (e.block) {
      const s = silver(e.seat);
      if (sum) tally(c, 'block', s, '−', 'is-block', e.block); else number(s, `−${e.block}`, 'is-block', true);
      shards(s, sum ? 5 : 16);
      leaves(e, c, 'shield');
      if (left && !sum) await wait(pace.calm ? 400 : 210);
    }
    leaves(e, c);
    if (sum) { if (left || c.sums.hurt) tally(c, 'hurt', sum, '−', 'is-hurt', left); } else if (left || !e.n) number(at, `−${left}`, own ? 'is-own' : 'is-hurt');
    flinch(f, own ? { x: at.x, y: at.y - 60 } : from, strong);
    if (e.why === 'move' && c.actor?.k === 1) flinch(fighter(e.seat, 1 - m), from, strong * 0.6);
    sound(e.block >= e.n ? 'guard' : e.n > 14 ? 'thump' : 'hit');
    if (e.n > 14) quake(Math.min(14, e.n * 0.4));
  }
  /** The bridge is up: it takes this one, whatever it was. */
  function thud(e, c, at) {
    number(at, '0', 'is-block');
    fx.ring(at.x, at.y, at.r * 0.3, at.r * 1.2, '#f7dba4', 340, at.r * 0.12);
    fx.burst(at.x, at.y + at.r * 0.3, { n: 16, colors: ['#8a6a4a', '#d9b27c', '#5a3a28'], shape: ['shard', 'brick'], speed: [at.r, at.r * 5], size: [at.r * 0.06, at.r * 0.15], gravity: at.r * 8, life: [320, 700] });
    for (const f of v.teams[e.seat]) run(f.gate, [0, -1, 0.7, -0.4, 0].map((k) => ({ translate: `${k * 9}% 0` })), { duration: 260 });
    api.sound('thump'); api.sound('guard');
    quake(7);
  }

  /** All hits of an attack, faster and faster. What each of them brings along happens beside the next ones. */
  async function volley(c) {
    const { row, end } = rowOf(c.steps, c.i), n = row.length, seat = row[0][0].seat, to = body(seat, c.actor?.m ?? 0), gem = c.actor?.gem ?? '*', beats = beatsOf(n), sum = n > 1 ? { x: to.x, y: to.y - to.r * 0.25 } : null;
    const spots = c.spots?.length === n ? c.spots : fan(n).map(([x, y]) => ({ x: to.x + x * to.r, y: to.y + y * to.r, r: to.r }));
    if (v.shown.fresh) { v.shown.fresh = 0; [0, 1].forEach((m) => v.paintMonster(1 - seat, m)); } // from here on they hit as hard as always
    Object.assign(c, { sums: {}, hits: 0, dealt: c.dealt ?? 0 });
    for (let k = 0; k < n; k++) {
      const [e, ...along] = row[k], strong = Math.min(1.5, 0.5 + e.n / 22);
      c.hits = k + 1;
      if (e.stopped) thud(e, c, spots[k]);
      else {
        fx.impact(spots[k], toneOf(gem), gem, n > 1 ? strong * (n > 8 ? 0.38 : 0.5) : strong);
        await strike(e, c, spots[k], { sum });
        c.dealt += e.n;
        if (c.actor) say(c.seat, `${c.actor.name} −${c.dealt}`);
        if (ends(e)) { letGo(c); c.i = end; return fall(seat); }
      }
      const last = k === n - 1, play = (list) => list.map((x) => (stings(x) ? sting(x, c, spots[k], n > 1) : show(x, c))), stand = along.findIndex((x) => x.t === 'stand');
      if (stand >= 0) { await Promise.all(play(along.splice(0, stand))); await Promise.all(play(along.splice(0, 1))); } // everything waits for that
      const all = play(along);
      if (along.some((x) => stings(x) && ends(x))) { await Promise.all(all); letGo(c); c.i = end; return fall(1 - seat); } // the spikes were faster
      if (!last) { beside(c, ...all); await wait(beats[k + 1] - beats[k]); continue; }
      if (n > 3) quake(Math.min(13, 3 + n));
      await Promise.all([Promise.all(all).then(() => letGo(c)), wait(pace.calm ? 650 : c.mine ? 330 : 520)]); // what the last one brings is seen while its number stands
    }
    c.i = end;
  }

  // ---------------------------------------------------------------- spikes: whoever hits is hit back

  const spike = (r, a, i) => fx.piece('hand', r, i % 2 ? '#ffd469' : '#dcb8ff', 0, a);
  /** One flies back from where the hit has landed. `many`: it belongs to a row, and the attacker sees one number for all of them. */
  async function sting(e, c, from, many = false) {
    const to = body(e.seat, c.actor?.m ?? 0), at = { ...to, y: to.y - to.r * 0.1 }, aim = Math.atan2(at.y - from.y, at.x - from.x) + Math.PI / 2, fly = 190;
    if (!pace.calm) { fx.throwIt(from, at, fly, spike(to.r * 0.27, aim, c.hits ?? 0), { lift: 0.06 * ((c.hits ?? 0) % 3) }); await wait(fly); }
    const left = e.n - e.block;
    fx.burst(at.x, at.y, { n: many ? 4 : 9, colors: ['#dcb8ff', '#ffd469', '#ffffff'], shape: 'star', speed: [to.r, to.r * 3.4], size: [to.r * 0.05, to.r * 0.11], life: [220, 420] });
    if (e.block) { const s = silver(e.seat); if (many) tally(c, 'backblock', s, '−', 'is-block', e.block); else number(s, `−${e.block}`, 'is-block', true); shards(s, 4); }
    leaves(e, c);
    if (left) { if (many) tally(c, 'back', at, '−', 'is-own', left); else number(at, `−${left}`, 'is-own'); }
    flinch(fighter(e.seat, c.actor?.m ?? 0), from, 0.55);
    sound('sting');
    if (!many) await wait(pace.calm ? 500 : 120);
  }
  /** So many places along the health bar of a player: that is where the spikes sit. */
  function along(seat, n) {
    const bar = huds[seat].bar.getBoundingClientRect(), b = wrap.getBoundingClientRect();
    return Array.from({ length: n }, (_, i) => ({ x: bar.left - b.left + bar.width * ((i + 0.5) / n), y: bar.top + bar.height / 2 - b.top }));
  }
  /** All of them at once, as many as there are. */
  async function shoot(seat, n, to) {
    if (pace.calm) return;
    along(seat, Math.min(14, n)).forEach((from, i) => {
      const at = { x: to.x + (Math.random() - 0.5) * to.r, y: to.y + (Math.random() - 0.5) * to.r };
      fx.throwIt(from, at, 300, spike(to.r * 0.26, Math.atan2(at.y - from.y, at.x - from.x) + Math.PI / 2, i), { delay: i * 16, lift: 0.05 });
    });
    api.sound('slash');
    await wait(300);
  }

  // ---------------------------------------------------------------- zaps: bolts out of large matches and chain reactions, small at first

  /** One for each of these matches, from its `places`, by turns at both monsters, and one number for all that go off at once. The stronger they are, the larger. */
  async function zap(list, c, places) {
    const own = { ...c, sums: {}, hits: 0 }, first = body(list[0].seat, 0), sum = { x: first.x, y: first.y - first.r * 0.25 }, much = Math.min(1, Math.max(0, (list[0].n - 2) / 10));
    await Promise.all(list.map(async (e, i) => {
      const to = body(e.seat, i % 2), from = places[i] ?? to;
      await wait(i * 70);
      fx.zigzag(from.x, from.y, to.x, to.y, TONES.E, { ms: 230 + 60 * much, width: 3.5 + 6 * much, forks: Math.round(2 * much), rough: 0.08 + 0.05 * much, dark: true });
      fx.ring(from.x, from.y, from.r * 0.3, from.r * (1.3 + 0.7 * much), TONES.E.light, 260, 5 + 4 * much);
      fx.burst(to.x, to.y, { n: 4 + Math.round(12 * much), colors: [TONES.E.main, TONES.E.light, '#fffdf0'], shape: 'bolt', speed: [to.r, to.r * (3 + 4 * much)], size: [to.r * 0.05, to.r * (0.1 + 0.08 * much)], life: [240, 460], delay: 40 });
      if (much > 0.3) fx.light(to.x, to.y, to.r * (0.8 + much), TONES.E.glow, 320, 30, 0.7);
      sound('zap');
      await wait(60);
      await strike(e, { ...own, actor: { m: i % 2, k: 0 } }, to, { sum });
      own.sums.hurt?.node.style.setProperty('--size', 0.62 + 0.38 * much);
    }));
    await wait(pace.calm ? 500 : 140);
    letGo(own);
    if (ends(list.at(-1))) await fall(list[0].seat);
  }

  // ---------------------------------------------------------------- burn: one flame, one number

  const flames = (x, y, r, more = {}) => fx.burst(x, y, { n: 12, colors: [TONES.F.main, TONES.F.light, '#fff3b0'], shape: 'flame', speed: [r * 0.6, r * 2.4], angle: [-2.2, -0.9], size: [r * 0.08, r * 0.18], spread: r * 0.6, gravity: -r, turn: true, ...more });
  /** The pile: new flames fall on it, it has burned down a little, or it grows by itself. `from`: places they come from. */
  async function kindle(e, c, from) {
    const p = v.shown.players[e.seat], was = p.burn, paint = () => { p.burn = Math.max(p.burn, e.n); v.paintHud(e.seat); };
    if (e.n <= was) { p.burn = e.n; v.paintHud(e.seat); pop(chipOf(e.seat, 'burn')); return wait(pace.calm ? 400 : 60); }
    if (e.from === 'grow') {
      paint();
      const chip = chipOf(e.seat, 'burn'), at = chip ? spot(chip) : silver(e.seat);
      flames(at.x, at.y + at.r * 0.6, at.r * 3.4, { n: 14 });
      fx.light(at.x, at.y, at.r * 3, TONES.F.glow, 420, 0, 0.7);
      run(chip, [{ scale: 1 }, { scale: 1.75, offset: 0.4 }, { scale: 1 }], { duration: 460, easing: 'ease-out' });
      return wait(pace.calm ? 500 : 90);
    }
    const own = body(e.from === 'hit' ? e.seat : c.seat, c.actor?.m ?? 0), places = from ?? [own], n = Math.min(12, e.add ?? e.n - was);
    api.sound('flame');
    await toSign(e.seat, 'burn', paint, {
      n, step: e.from === 'hit' ? 0 : 34, ms: 330, lift: 0.3, from: (i) => { const at = places[i % places.length]; return { x: at.x + (Math.random() - 0.5) * at.r * 0.8, y: at.y }; },
      draw: (i, to) => fx.piece('flame', Math.max(7, to.r * 0.8), i % 2 ? TONES.F.main : TONES.F.light), land: (to) => flames(to.x, to.y, to.r * 2.4, { n: 8 }),
    });
  }
  /** At the start of a turn the pile takes its toll. */
  async function smoulder(e, c) {
    const bar = huds[e.seat].bar.getBoundingClientRect(), b = wrap.getBoundingClientRect(), hot = Math.min(1.5, 0.7 + e.n / 24);
    pop(chipOf(e.seat, 'burn'));
    api.sound('flame');
    for (let i = 0; i < 6; i++) flames(bar.left - b.left + bar.width * (0.08 + 0.17 * i), bar.bottom - b.top, bar.height * 1.4 * hot, { n: 4, delay: i * 40 });
    for (const m of [0, 1]) { const at = body(e.seat, m); flames(at.x, at.y + at.r * 0.6, at.r * hot); flinch(fighter(e.seat, m), { x: at.x, y: at.y + 60 }, 0.5); }
    await wait(pace.calm ? 0 : 170);
    if (e.block) number(silver(e.seat), `−${e.block}`, 'is-block', true);
    leaves(e, c);
    if (e.n > e.block) number(spot(huds[e.seat].value), `−${e.n - e.block}`, 'is-fire', true);
    if (ends(e)) return fall(e.seat);
    await wait(pace.calm ? 650 : 120); // the number stays, and what comes next has already begun
  }

  return { strike, volley, sting, along, shoot, zap, kindle, smoulder, flames };
}
