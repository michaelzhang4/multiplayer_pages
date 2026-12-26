// Plays a fight back, one beat after the other. The rules have worked it out already (fight.js), each page for itself, and both show the same.
//
// There are two records of the fight. `book` is the truth: it follows the log and never shows anything. The stage is what is seen. Every beat has a picture
// of its own that changes the stage while it runs (the clash in here, the rest in acts.js), and after it the stage is put right if anything is missing. So
// a number on the screen can be late, but never wrong.
//
// The order is that of the log, with one exception: a gap in a line stays open until everything that a fall brings is over.
import { el } from '../../core/dom.js';
import { RULE } from './about.js';
import { DOWN, createActs } from './acts.js';
import { createArena } from './arena.js';
import { createBoth } from './both.js';
import { forget, inSpareTime, paintAhead } from './art/picture.js';
import { ruleSign } from './art/things.js';
import { PLACES, fight } from './fight.js';
import { EASE, createFx } from './fx.js';
import { DAYS } from './logic.js';
import { BEATS, PETS, RELICS, RULES, WILD, formOf } from './roster.js';
import { between, timed } from './tween.js';

const KINDS = ['jab', 'arc', 'spear', 'dive', 'rocket', 'freeze', 'boom', 'pierce', 'twice'];  // not the hit of whoever stands in front
const BLOCKS = ['shell', 'lid', 'mirror', 'fireproof'];                     // nothing comes through
const SOUND = { fire: 'flame', water: 'splash', leaf: 'slash', spark: 'zap', stone: 'crunch', sky: 'whoosh', dark: 'crunch' };
// What made a hit larger or smaller, as a small picture beside the number: the most surprising one first
const WHY = [['duck', ['duck']], ['triple', ['hoof', 'stone']], ['kite', ['kite']], ['ambush', ['bush']], ['cap', ['shield', 'stone']], ['anchor', ['anchor']], ['huddle', ['floe']], ['scales', ['shield', 'water']]];
const TYPE_OF = { quake: 'stone', rockdrum: 'stone', lightning: 'spark', jar: 'spark', lavalamp: 'fire' };
const AFTER = new Set(['gain:feast', 'gain:rally', 'gain:curl', 'rule:hunt', 'boom', 'rise', 'stays', 'fall']); // what comes of a fall
const MEANWHILE = new Set(['relic:torch', 'relic:kite', 'rule:rain']);               // small things that happen while the next one jumps to the front
const ECHO = ['rev', 'shade'];                                              // what the one behind gets out of a hit: shown with the clash itself
const STILL = { x: 0, y: 0, r: 0, sx: 1, sy: 1 };
const keyOf = (s) => [s.t, s.key ?? s.rule ?? s.relic ?? s.why].filter(Boolean).join(':');
const afterFall = (s) => AFTER.has(s.t) || AFTER.has(keyOf(s));
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const pc = (v) => `${(v * 100).toFixed(2)}%`;
const posed = (k) => `translate(${pc(k.x)}, ${pc(k.y)}) rotate(${k.r.toFixed(2)}deg) scale(${k.sx.toFixed(3)}, ${k.sy.toFixed(3)})`;
const cast = (k) => `translate(${pc(k.x / 0.72)}) scale(${clamp(1 + k.y * 0.9, 0.35, 1.2).toFixed(3)})`; // the shadow stays on the ground

const petOf = (p, seat) => ({ u: p.u, id: p.id, kind: 'pet', form: formOf(p.steps), type: PETS[p.id].type, as: p.as ?? null, seat, atk: p.atk, hp: p.hp, most: p.hp, nut: p.nut ?? 0, shell: 0, pearl: 0, like: null });
/** The truth, as the log tells it. */
function openBook(battle) {
  const all = new Map(), at = { pets: [[], []], foes: [[], []] }, { together, boards } = battle.foes;
  battle.lines.forEach((line, seat) => line.slice(0, PLACES).forEach((p) => { all.set(p.u, petOf(p, seat)); at.pets[seat].push(p.u); }));
  boards.forEach((board, b) => board.forEach((m) => { if (!all.has(m.u)) all.set(m.u, { u: m.u, id: m.id, kind: 'wild', form: 1, type: WILD[m.id].type, as: null, seat: -1, atk: m.atk, hp: m.hp, most: m.hp, nut: 0, shell: 0, pearl: 0, like: null, big: together }); if (!together) at.foes[b].push(m.u); }));
  const used = new Map(), use = (seat, id) => used.set(`${seat}.${id}`, (used.get(`${seat}.${id}`) ?? 0) + 1);
  return {
    all, at, big: together ? boards[0][0].u : null,
    /** Which relics have done what they can do once or twice in each battle. */
    get spent() { return [...used].filter(([key, n]) => n >= RELICS[key.slice(2)]).map(([key]) => key); },
    /** Somebody copies the pet ahead of it. That one may be a copy itself, so: from whom it really comes, { id, form }. */
    model({ by, like }) { const line = at.pets.find((us) => us.includes(by)) ?? [], from = line.slice(0, line.indexOf(by)).findLast((u) => all.get(u).id === like); return { id: like, form: all.get(from)?.form ?? 1 }; },
    apply(step) {
      for (const { to, n, how = [] } of step.hits ?? []) {
        const x = all.get(to);
        if (!x) continue;
        x.hp -= n;
        if (how.includes('shell')) x.shell--;
        if (how.includes('pearl')) x.pearl--;
        if (how.includes('nut')) x.nut--;
        if (how.includes('lid')) use(x.seat, 'lid');
        if (how.includes('mirror') && x.seat >= 0) use(x.seat, 'mirror');
      }
      for (const g of step.gives ?? []) { const x = all.get(g.to); if (x) { x.atk += g.atk; x.hp += g.hp; x.most = Math.max(x.most, x.hp); } }
      for (const n of step.units ?? []) all.set(n.u, { as: null, nut: 0, shell: 0, pearl: 0, like: null, big: false, most: n.hp, kind: step.seat < 0 ? 'wild' : 'pet', seat: step.seat, ...all.get(n.u), ...n });
      if (step.rule === 'shell') for (const u of step.who) all.get(u).shell = Math.max(1, all.get(u).shell);
      if (step.key === 'curl') for (const u of step.who) all.get(u).shell++;
      if (step.relic === 'pearl') for (const u of step.who) all.get(u).pearl += RELICS.pearl;
      if (step.key === 'mimic') all.get(step.by).like = this.model(step);
      if (step.why === 'feather') use(step.seat, 'feather');
      if (step.t === 'stays') for (const u of step.who) all.get(u).hp = 1;
      if (step.t === 'fall') { for (const side of ['pets', 'foes']) at[side] = at[side].map((line) => line.filter((u) => !step.who.includes(u))); if (step.who.includes(this.big)) this.big = null; }
      if (step.t === 'walk') at[step.side][1 - step.to] = [];
      for (const { side, board, us } of step.order ?? []) { if (together && side === 'foes') this.big = us[0] ?? null; else at[side][board] = [...us]; }
      if (step.t === 'rise' && step.units.some((x) => all.get(x.u).big)) this.big = step.by;
    },
    get here() { return [...at.pets.flat(), ...at.foes.flat(), ...(this.big ? [this.big] : [])]; },
  };
}

/**
 * What will come: where the blow falls that ends the fight, which rules act after which clash, what a clash brings to those behind (`echo`), and after which
 * fall nobody stands up any more, so that whoever rolls itself up can roll on to its new place at once (`rolls`).
 */
function foresee(steps) {
  const over = steps.at(-1)?.t === 'end', fall = over ? steps.findLastIndex((s) => s.t === 'fall') : -1, omens = new Map(), echo = new Map(), rolls = new Set(), saves = new Map(), saved = new Map(), more = (map, s) => map.set(clash, [...(map.get(clash) ?? []), s]);
  let clash = -1;
  steps.forEach((s, i) => {
    if (s.t === 'clash') clash = i;
    else if (s.t === 'rule' && !s.angry && clash >= 0) more(omens, s.rule);
    else if (s.t === 'gain' && ECHO.includes(s.key)) more(echo, s);
    else if (s.key === 'guard') saves.set(s, s.by.map((u) => { const n = saved.get(u) ?? 0; saved.set(u, n + 1); return n; }));
    else if (s.key === 'curl') { const next = steps.findIndex((x, k) => k > i && x.t === 'clash'); if (!steps.slice(i + 1, next < 0 ? undefined : next).some(afterFall)) rolls.add(i); }
  });
  return { won: !!steps.at(-1)?.won, fall, blow: steps.slice(0, Math.max(0, fall)).findLastIndex((s) => s.hits?.length), omens, echo, rolls, saves, hero: steps[fall]?.by?.findLast((u) => u) ?? null, fallen: steps.flatMap((s) => (s.t === 'fall' ? s.who : [])) };
}

let views = 0;
/**
 * @param {object} v
 * @param {{ sound: (name: string) => void }} v.api
 * @param {HTMLElement} v.stage   an empty element of any size, for the fight alone
 * @param {ReturnType<import('./pace.js').createPace>} v.pace
 * @param {number} v.me           my seat
 * @param {(seat: number) => string} v.nameFor
 * @param {(u: string, node: HTMLElement) => void} [v.onUnit]   a new creature or relic on the stage, for its card
 * @param {(text: string) => void} [v.say]                      what happens, in a few words, for whoever listens
 * @param {(now: { fast: number | null, skip: number[] }) => void} [v.onPace]   for the two buttons: the seat that has switched ×2 on, and who wants to skip. See `wantFast` and `wantSkip`
 * @param {string} [v.prefix]                                   for ids in drawings, another one for each view
 */
export function createBattle({ api, stage, pace, me, nameFor, onUnit, say: tell = () => {}, onPace = () => {}, prefix = `pmb${++views}` }) {
  const arena = createArena({ stage, pace, me, nameFor, onUnit, prefix }), fx = createFx({ pace, layers: arena.layers, size: () => [arena.W, arena.H] });
  const { lines } = arena, { wait, run } = pace, U = (u) => arena.cast.get(u) ?? null, spot = arena.spot;
  let book = null, ahead = null, battle = null, seen = new Map(), roared = false, done = false, asked = 0, stopped = false, shown = new Set(); // shown: steps of the log that have been seen together with the one before. roared: the boss has, and its rule is stronger now. done: the whole fight has been shown

  // ---------------------------------------------------------------- the two of us

  let said = '', finish = null; // finish: what plays now is over
  const both = createBoth({ api, pace, me, onPace(now) { if (finish) say(said); onPace(now); }, end() { const ok = finish; view.cancel(); ok?.(); } });
  /** As long as one of us wants to skip and the other one is still watching, this is all there is to say. */
  function say(text) {
    const { skip } = both.now, friend = nameFor(1 - me);
    said = text;
    tell(skip.includes(me) ? `${friend} is still watching` : skip.length ? `${friend} wants to skip` : text);
  }

  // ---------------------------------------------------------------- gestures

  const later = (ms, fn) => { if (ms > 0) pace.later(ms).then(fn); else fn(); };
  const owed = new Set();
  /** The same for whatever changes a number: no beat is over before it has happened, however slow the phone is. */
  function due(ms, fn) {
    if (ms <= 0) { fn(); return; }
    const one = pace.later(ms).then(() => { fn(); owed.delete(one); });
    owed.add(one);
  }
  const sound = (name) => api.sound(name);
  /**
   * Somebody moves on the spot: frames { x, y, r, sx, sy, at, e } in parts of its own size, starting from however it stands now. It stays in the last one.
   */
  function pose(unit, frames, ms, { delay = 0, e = 'ease-out' } = {}) {
    if (!unit || pace.calm) return null;
    const from = standing(unit);
    unit.running?.cancel(); unit.ground?.cancel();
    const list = timed([{ ...from, e }, ...frames], STILL), last = list.at(-1).k, far = list.some(({ k }) => Math.abs(k.x) > 0.07 || Math.abs(k.y) > 0.07), home = Object.keys(STILL).every((k) => last[k] === STILL[k]), way = (how) => list.map(({ at, k }, i) => ({ transform: how(k), offset: at, easing: i ? frames[i - 1].e ?? 'linear' : e }));
    unit.now = home ? null : last;
    unit.act.style.transform = home ? '' : posed(last);
    unit.shadow.style.transform = home ? '' : cast(last);
    unit.moves = list;
    unit.running = run(unit.act, way(posed), { duration: ms, delay, fill: 'backwards' });
    unit.ground = far ? run(unit.shadow, way(cast), { duration: ms, delay, fill: 'backwards' }) : null; // it only follows where one can see it
    return unit.running;
  }
  /** How somebody stands at this moment, also in the middle of a movement. It is reckoned: reading it off the page would make the browser lay out everything. */
  function standing(unit) {
    const p = unit.running && !['finished', 'idle'].includes(unit.running.playState) ? unit.running.effect.getComputedTiming().progress : null;
    return p === null ? unit.now ?? STILL : between(unit.moves, p);
  }
  const hop = (unit, { high = 0.16, ms = 380, delay = 0 } = {}) => pose(unit, [{ sx: 1.1, sy: 0.88, at: 0.18, e: 'cubic-bezier(.2,.6,.4,1)' }, { y: -high, sx: 0.94, sy: 1.08, at: 0.5, e: 'cubic-bezier(.6,0,.8,.4)' }, { sx: 1.1, sy: 0.9, at: 0.82 }, {}], ms, { delay });
  /** It is pushed that way, and finds its feet again. */
  const flinch = (unit, w, way) => pose(unit, [{ x: way * (0.05 + 0.2 * w), y: -0.05 * w, r: way * (5 + 13 * w), sx: 0.93, sy: 1.05, at: 0.3, e: 'ease-in-out' }, { x: way * (0.02 + 0.06 * w), r: way * -2, sx: 1.05, sy: 0.95, at: 0.68 }, {}], 260 + 260 * w, { e: EASE.OUT });
  /** The whole picture trembles. */
  function shake(power) {
    if (power < 1) return;
    run(arena.scene, [1, -0.8, 0.6, -0.4, 0.2, 0].map((k, i) => ({ transform: `translate(${(k * power * (i % 2 ? 0.6 : -0.4)).toFixed(1)}px, ${(k * power).toFixed(1)}px)` })), { duration: 170 + 22 * power });
  }
  const bump = (node, big = 1.35) => run(node, [{ transform: 'scale(1)' }, { transform: `scale(${big})`, offset: 0.3 }, { transform: 'scale(1)' }], { duration: 260 });
  const mood = (name) => { if (name) arena.mood.dataset.mood = name; arena.mood.classList.toggle('is-on', !!name); };
  /** The others of a line are glad about what the first one does. */
  const cheer = (line, delay = 0) => line.forEach((unit, i) => hop(unit, { high: 0.2, delay: delay + i * 70 }));

  // ---------------------------------------------------------------- places

  /** From where they stand to where they belong. `up`: in an arc, so many px high. */
  function glide(moves, { ms = 360, gap = 0, up = 0, e = 'cubic-bezier(.35,.75,.3,1)', land = null } = {}) {
    let n = 0;
    for (const [unit, at] of moves) {
      const from = unit.at, high = typeof up === 'function' ? up(unit, from, at) : up, delay = n++ * gap, sum = (a, b, t) => a + (b - a) * t;
      const way = (t) => ({ x: sum(from.x, at.x, t), y: sum(from.y, at.y, t) - high * 4 * t * (1 - t), s: sum(from.s, at.s, t) });
      const body = high ? [0, 0.17, 0.33, 0.5, 0.67, 0.83, 1].map((t) => ({ transform: arena.where(unit, way(t)) })) : [{ transform: arena.where(unit, from) }, { transform: arena.where(unit, at) }];
      const nums = [{ transform: arena.under(unit, from) }, { transform: arena.under(unit, at) }];
      arena.put(unit, at);
      run(unit.node, body, { duration: ms, delay, easing: high ? 'linear' : e, fill: 'backwards' });
      run(unit.nums, nums, { duration: ms, delay, easing: e, fill: 'backwards' });
      if (land) later(delay + ms, () => land(unit));
    }
    return n ? ms + (n - 1) * gap : 0;
  }
  const same = (a, b) => a && Math.abs(a.x - b.x) < 0.6 && Math.abs(a.y - b.y) < 0.6 && Math.abs(a.s - b.s) < 0.004;
  const moves = () => [...arena.plan()].filter(([unit, at]) => !same(unit.at, at));
  /** The lines as they are now, by names. Whoever is not on the stage is left out. */
  function relink(order) { for (const { side, board, us } of order ?? []) if (!(arena.together && side === 'foes')) lines[side][board] = us.map(U).filter(Boolean); arena.mark(); }
  /** The gaps are closed: whoever comes to the front jumps into the ring. */
  async function close() {
    arena.mark();
    const list = moves();
    if (!list.length) return;
    const first = new Set([lines.pets[0][0], lines.pets[1][0], lines.foes[0][0], lines.foes[1][0]]), jump = list.filter(([unit]) => first.has(unit) && unit.at.s < 0.9);
    glide(list.filter((x) => !jump.includes(x)), { ms: 320 });
    if (jump.length) sound('whoosh');
    glide(jump, { ms: 340, gap: 110, up: arena.m.h * 0.1, land: (unit) => { fx.dust({ x: unit.at.x, y: unit.at.y }, unit.size, 3); pose(unit, [{ sx: 1.12, sy: 0.86, at: 0.35 }, {}], 200); } });
    await wait(jump.length ? 360 + 110 * (jump.length - 1) : 300);
  }

  // ---------------------------------------------------------------- hits and gifts

  /** How heavy a hit is, 0 to 1: how much it is for whoever takes it, and how much at all. */
  const weigh = (n, to) => (n <= 0 ? 0.08 : Math.min(1, 0.16 + (0.45 * n) / Math.max(1, to.most) + (0.4 * Math.log2(1 + n)) / 6.5));
  function typeOfHit(by, to, h) {
    if (!by) return TYPE_OF[h.by] ?? 'stone';
    return h.strong && by.as && !BEATS[by.type].includes(to.type) && BEATS[by.as].includes(to.type) ? by.as : by.type;
  }
  const strongSize = (size, w) => clamp(size * 0.17, w < arena.m.one * 0.6 ? 13 : 18, 44);
  const sizeFor = (s) => Math.max(s.w, arena.m.one * 0.55);
  /** Where its numbers begin to rise: so low that they cover the attack and health of nobody who stands above. `rise`: so high they come. */
  const above = (unit, s, size, rise = size * 0.34) => ({ x: clamp(s.x, size * 0.3, arena.W - size * 0.3), y: Math.max(22, s.y - s.w * 0.3, unit.big ? 0 : arena.roof(unit) + rise) });

  const blockOf = ({ how = [], n }) => BLOCKS.find((x) => how.includes(x) && !(x === 'mirror' && n)), sizeOfHit = (to, s) => (to.big ? arena.m.one * 1.2 : Math.max(s.w, arena.m.one * 0.6));
  function number(h, to, s, top, weight, tilt = 0) {
    const block = blockOf(h);
    fx.pop(block ? '0' : `-${h.n}`, top, { kind: block ? 'none' : 'hurt', size: to.big ? sizeOfHit(to, s) : Math.max(s.w, arena.m.one * 0.55), weight, tilt, why: block ? null : WHY.find(([x]) => h.how?.includes(x))?.[1] ?? null });
  }
  /** What will be seen at these hits is painted while they still wind up, a little at a time. So the hit itself costs no more than it must. */
  function foretell(hits) {
    const jobs = fx.rehearse(() => { for (const h of hits) { const to = U(h.to), s = to && spot(to); if (!s) continue; const w = weigh(h.n, to); number(h, to, s, s, w); if (!blockOf(h)) fx.hit(typeOfHit(U(h.by), to, h), s, { size: sizeOfHit(to, s), weight: w, strong: !!h.strong }); } });
    jobs.forEach((job, i) => later(16 + i * 14, job));
  }

  /**
   * A hit arrives. Returns how heavy it was.
   * @param {{ by, to, n, how?, strong? }} h
   * @param {{ at?: { x, y }, way?: 1 | -1, quiet?: boolean, still?: boolean }} [o]   at: where on it. way: where the blow goes. still: it does not flinch
   */
  function hurt(h, { at = null, way = 0, quiet = false, still = false, small = false } = {}) {
    const to = U(h.to), by = U(h.by);
    if (!to) return 0;
    const s = spot(to), how = h.how ?? [], dir = way || (to.kind === 'wild' ? 1 : -1), size = sizeOfHit(to, s), here = at ?? { x: s.x + dir * s.w * 0.06, y: s.y };
    const w = weigh(h.n, to), type = typeOfHit(by, to, h), block = blockOf(h);
    to.hp -= h.n;
    to.show();
    if (block) acts.block(block, to, { here, size, dir, by });
    else {
      fx.hit(type, here, { size: size * (small ? 0.75 : 1), weight: w, dir, strong: !!h.strong });
      if (how.includes('nut')) { to.nut--; acts.crack(to, here, size, dir); }
      if (how.includes('pearl')) acts.pearl(to, here, size, dir);
      if (h.aid) acts.floe(h, here, size, dir);
      if (!quiet) { sound(w > 0.72 ? 'wham' : w > 0.42 ? 'thump' : 'hit'); sound(SOUND[type]); }
    }
    const said = h.strong && !block && (to.big || !to.called), weight = small ? Math.min(w, 0.35) : w, em = strongSize(size, s.w), gap = size * (0.36 + 0.21 * w);
    const top = to.big ? { x: here.x, y: here.y - size * 0.34 } : above(to, s, size, said ? em + gap : size * (0.31 + 0.26 * weight)), more = to.pops = (to.pops ?? 0) + 1;
    later(700, () => { to.pops--; });
    if (more > 1) { top.x += (more % 2 ? -1 : 1) * dir * size * 0.36; top.y += size * 0.2; } // the next number beside the one that is still there
    number(h, to, s, top, weight, dir * 4 * w);
    if (how.includes('duck') && !block) acts.duck(here, size, dir);
    if (how.includes('cap')) sound('clink');
    if (how.includes('anchor') && !quiet) sound('wham');
    if (said) { // once is enough for two hits in a row: the second word would cover the first number
      to.called = true; later(700, () => { to.called = false; });
      fx.word('Strong!', { x: clamp(top.x + dir * size * 0.04, 60, arena.W - 60), y: Math.max(20, top.y - gap) }, { size: em, tone: type });
      why(by, to);
    }
    bump(to.heart, 1.2 + 0.4 * w);
    if (!still) flinch(to, w, dir);
    angry(to);
    return w;
  }
  /** Why was that so strong? The signs of both types show themselves, also with somebody who waits and does not wear one otherwise. */
  function why(...both) {
    for (const unit of both) {
      if (!unit) continue;
      const n = unit.told = (unit.told ?? 0) + 1;
      unit.nums.classList.add('is-told');
      bump(unit.badge, 1.5);
      later(1200, () => { if (unit.told === n) unit.nums.classList.remove('is-told'); });
    }
  }
  /** What somebody gains or loses, in numbers above `at`. */
  function amounts({ atk, hp }, at, size) {
    const em = Math.max(17, size * 0.21), long = `${Math.max(Math.abs(atk), hp)}`.length, apart = atk && hp ? Math.max(size * 0.29, em * (0.86 + 0.21 * long)) : 0, edge = Math.max(size * 0.55, apart + em * 1.5), x = apart ? clamp(at.x, edge, arena.W - edge) : at.x;
    if (atk) fx.pop(`${atk > 0 ? '+' : ''}${atk}`, { x: x - apart, y: at.y }, { kind: atk > 0 ? 'more' : 'less', size, weight: 0.12 });
    if (hp) fx.pop(`+${hp}`, { x: x + apart, y: at.y + (apart ? size * 0.07 : 0) }, { kind: 'heal', size, weight: 0.12 });
  }
  /** Somebody gains attack or health, or loses attack. `mute`: its number is told elsewhere, see `gainAll`. */
  function gain(g, { delay = 0, mute = false } = {}) {
    const to = U(g.to);
    if (!to) return;
    const go = () => {
      const s = spot(to), size = sizeFor(s);
      to.atk += g.atk; to.hp += g.hp;
      if (g.hp > 0) to.most = Math.max(to.most, to.hp);
      to.show();
      if (!mute) amounts(g, above(to, s, size), size);
      if (g.atk) bump(to.sword);
      if (g.hp) bump(to.heart);
    };
    due(delay, go);
  }
  /** Several gain the same at once. Neighbours who stand so close that their numbers would lie on each other are told once, all together. */
  function gainAll(gives, { delay = 0, gap = 0 } = {}) {
    const rows = [];
    for (const [i, g] of gives.entries()) {
      const s = spot(U(g.to)), row = rows.at(-1), last = row?.at(-1);
      if (!s) continue;
      if (last && last.g.atk === g.atk && last.g.hp === g.hp && Math.hypot(s.x - last.s.x, s.y - last.s.y) < sizeFor(s) * 1.15) row.push({ g, s, i }); else rows.push([{ g, s, i }]);
    }
    for (const row of rows) {
      for (const { g, i } of row) gain(g, { delay: delay + i * gap, mute: row.length > 1 });
      if (row.length < 2) continue;
      const size = sizeFor(row[0].s) * 1.25, tops = row.map(({ g, s }) => above(U(g.to), s, size));
      later(delay + row[row.length >> 1].i * gap, () => amounts(row[0].g, { x: (tops[0].x + tops.at(-1).x) / 2, y: Math.min(...tops.map((t) => t.y)) }, size));
    }
  }
  /** The big one has lost half of its health: from now on it is angry, whatever heals it. */
  function angry(unit) {
    if (!unit.big || (!roared && unit.hp * 2 > unit.most) || unit.node.classList.contains('is-angry') || unit.hp <= 0) return;
    unit.node.classList.add('is-angry');
    unit.mark('anger');
  }

  // ---------------------------------------------------------------- the clash

  /** One board: the two first ones run into each other. What else belongs to it comes after it, one by one. */
  async function meet(b, hits, { miss, last = false }) {
    const own = (h) => U(h.by)?.kind === 'pet', plain = (h) => !KINDS.includes(h.how?.[0]) && !(own(h) && h.how?.[0] === 'mirror');
    const strike = hits.find((h) => own(h) && plain(h)), answer = hits.find((h) => !own(h) && plain(h)), others = hits.filter((h) => h !== strike && h !== answer), dives = others.filter((h) => h.how?.[0] === 'dive'), rest = others.filter((h) => !dives.includes(h));
    const p = U(strike?.by), e = U(strike?.to);
    if (!p || !e) { for (const h of hits) hurt(h); await wait(300); return; }
    const straight = answer?.to === p.u, awake = !miss.includes(e.u), w = Math.max(weigh(strike.n, e), straight ? weigh(answer.n, p) : 0), dash = e.big ? 150 : 110;
    const more = Math.max(acts.ready(strike, p, e), awake && answer ? acts.ready(answer, e, U(answer.to)) : 0), up = (last ? 560 : 160 + 100 * w) + more;
    const sp = spot(p), se = spot(e), side = e.big ? (b === me ? 1 : -1) : 0; // the big one looks up or down
    if (last) { mood('focus'); sound('drain'); }
    foretell(hits);
    for (const h of dives) acts.soar(h, up + dash);
    if (straight && !e.big) acts.brace(answer, up + dash);
    pose(p, [{ x: -0.1 - 0.09 * w, r: -4 - 6 * w, sx: 1.07, sy: 0.9 }], up);
    if (awake && straight) pose(e, [e.big ? { x: 0.05, r: side * 2, sx: 1.02, sy: 0.98 } : { x: 0.1 + 0.09 * w, r: 4 + 6 * w, sx: 1.07, sy: 0.9 }], up);
    if (e.big) e.art.look(side);
    if (pace.calm) for (const x of [p, awake && straight && e]) if (x) { x.node.classList.add('is-acting'); later(900, () => x.node.classList.remove('is-acting')); }
    await wait(up);

    // Where they touch: in the middle, or at the one that stands still
    const at = e.big ? { x: se.x - se.w * 0.3, y: clamp(sp.y, se.y - se.w * 0.18, se.y + se.w * 0.3) } : { x: awake && straight ? (sp.x + sp.w / 2 + se.x - se.w / 2) / 2 : se.x - se.w * 0.32, y: 0 };
    const own1 = p.size * p.at.s, own2 = e.size * e.at.s, reach = (at.x + arena.m.one * 0.05 - sp.x - sp.w * 0.34) / own1, rise = e.big ? (at.y - sp.y) / own1 : -0.02;
    if (w > 0.4) sound('whoosh');
    if (last) pace.hurry = 0.42;
    pose(p, [{ x: reach, y: rise, r: 8 + 6 * w, sx: 1.12, sy: 0.93 }], dash, { e: EASE.IN });
    if (awake && straight && !e.big) pose(e, [{ x: (at.x - arena.m.one * 0.05 - se.x + se.w * 0.34) / own2, y: -0.02, r: -8 - 6 * w, sx: 1.12, sy: 0.93 }], dash, { e: EASE.IN });
    await wait(dash);

    pace.hurry = tempo;
    hurt(strike, { at: e.big ? at : null, still: true });
    if (straight && !e.big) hurt(answer, { still: true, quiet: weigh(answer.n, p) <= weigh(strike.n, e) });
    shake(w > 0.5 || last ? 2 + 9 * w : 0);
    if (w > 0.3 || last) await pace.hold(last ? 300 : 20 + 110 * w);
    if (last) shake(12);

    const back = (unit, n, way) => { const k = weigh(n, unit); pose(unit, [{ x: way * (0.06 + 0.24 * k), y: -0.07 * k, r: way * (6 + 12 * k), sx: 0.94, sy: 1.05, at: 0.42, e: 'ease-in-out' }, { x: way * 0.03, sx: 1.05, sy: 0.95, at: 0.75 }, {}], 360 + 200 * k, { e: EASE.OUT }); };
    if (e.big) {
      flinch(e, 0.12 + 0.3 * weigh(strike.n, e), 1);
      if (straight) {
        acts.brace(answer, 200);
        await wait(110);
        pose(e, [{ x: -0.1, r: side * -5, sx: 1.05, sy: 0.97, at: 0.3, e: 'ease-in-out' }, {}], 420, { e: EASE.IN });
        await wait(90);
        const k = hurt(answer, { still: true, at: { x: sp.x + sp.w * (reach * 0.62), y: sp.y + sp.w * rise * 0.62 } });
        shake(k > 0.45 ? 2 + 8 * k : 0);
        if (k > 0.35) await pace.hold(20 + 90 * k);
        pose(p, [{ x: reach * 0.45, y: rise * 0.5 - 0.16 - 0.2 * k, r: -30 - 60 * k, at: 0.4, e: 'cubic-bezier(.5,0,.8,.5)' }, { x: -0.05, r: -8, sx: 1.14, sy: 0.84, at: 0.8 }, {}], 380, { e: EASE.OUT });
        later(300, () => fx.dust({ x: sp.x, y: sp.foot }, sp.w, 3));
      } else pose(p, [{ x: reach * 0.4, y: rise * 0.5 - 0.1, at: 0.5 }, {}], 320);
    } else {
      back(p, straight ? answer.n : 0, -1);
      if (awake && straight) back(e, strike.n, 1); else flinch(e, weigh(strike.n, e), 1);
    }
    if (!awake) acts.missed(e);
    await acts.dive(dives);
    for (const h of rest) if (!(h.how[0] === 'twice' || h.how[0] === 'pierce')) await acts.follow(h, { p, e, reach, rise });
    if (answer && !straight && awake) await acts.leap(e, answer);
    for (const h of rest) if (h.how[0] === 'twice' || h.how[0] === 'pierce') await acts.follow(h, { p, e, reach, rise });
    if (w > 0.7) cheer(lines.pets[b].filter((x) => x !== p), 60);
  }

  // A fight that would take too long goes by faster after its first two clashes (by then one knows who does what), and so does a long beginning. The clash
  // after the roar takes its time again: one is still reading what is different now. What everything takes at normal speed, in ms: more than one hit on each
  // side and a jump to somebody else cost extra
  const COST = { clash: 1500, extra: 360, leap: 620, fall: 850, walk: 2300, start: 1050, rule: 1000, help: 650, relic: 650, rise: 700, stays: 900, gain: 300, trick: 600, evening: 900, boom: 1500, roar: 900, end: 1600, dive: 170 }, LONG = 23000;
  const OWN = { 'rule:rain': 300, 'start:mimic': 800, 'gain:rev': 0, 'gain:shade': 0, 'gain:curl': 60, 'gain:rally': 560 }; // whatever takes another time than the others of its kind
  let tempo = 1, pressed = 1, opening = 1, early = 1, gentle = () => true; // gentle: does this beat take its time? For those `early` counts, for the others `pressed`
  const grind = new Map(); // a clash that is exactly like the one before -> how much faster it goes by, until something changes
  function cost(s) {
    if (!s.angry && keyOf(s) in OWN) return OWN[keyOf(s)];
    if (s.t !== 'clash') return (COST[s.t] ?? 500) + (s.t === 'fall' && s.who.some((u) => book.all.get(u)?.big) ? 850 : 0);
    const wild = (h) => book.all.get(h.by)?.kind === 'wild';
    return (COST.clash + s.hits.reduce((n, h) => n + (h.how?.[0] === 'dive' ? COST.dive : KINDS.includes(h.how?.[0]) ? COST.extra : wild(h) && !s.hits.some((x) => x.by === h.to && x.to === h.by) ? COST.leap : 0), 0)) / grind.get(s);
  }
  function measure(steps, start) {
    const clashes = steps.flatMap((s, i) => (i >= start && s.t === 'clash' ? [i] : [])), before = Math.max(0, (clashes[0] ?? start) - start), third = clashes[2] ?? steps.length;
    const roar = steps.findIndex((s) => s.t === 'roar'), after = roar < 0 ? -1 : steps.findIndex((s, i) => i > roar && s.t === 'clash');
    gentle = (i) => i < third || (i >= roar && i <= after);
    grind.clear();
    let was = '', n = 0;
    for (const s of steps) if (s.t === 'clash') { const is = s.hits.map((h) => `${h.by}>${h.to}`).join(); n = is === was ? n + 1 : 0; was = is; grind.set(s, Math.min(1.7, 1 + 0.15 * n)); }
    const sum = (like) => steps.reduce((n, s, i) => n + (i >= start && gentle(i) === like ? cost(s) : 0), 0), soon = sum(true), rest = sum(false);
    early = clamp((soon + rest) / LONG, 1, 1.15);
    pressed = clamp(rest / Math.max(5000, LONG - soon / early), 1, 1.6);
    opening = clamp(1 + 0.08 * (before - 2), 1, 1.4);
  }
  /** What has been seen before in this fight goes by faster. */
  function known(key) { const n = seen.get(key) ?? 0; seen.set(key, n + 1); return Math.min(1.55, 1 + 0.18 * n); }

  const SHOW = {
    async clash(step, i) {
      say(`Clash ${step.n}`);
      const omens = ahead.omens.get(i) ?? [], echo = ahead.echo.get(i) ?? [], sides = [[], []], boards = [0, 1], final = ahead.blow === i;
      count(step.n);
      for (const rule of arena.rules.keys()) if (omens.includes(rule) && ruled(rule).every) acts.omen(rule);
      for (const h of step.hits) { const by = U(h.by), pet = by?.kind === 'pet' ? by : U(h.to), b = pet ? arena.boardOf(pet) : 0; sides[b ?? 0].push(h); }
      const last = boards.filter((b) => sides[b].length);
      // The very last blow is the last thing that is hit in it
      for (const b of last) { await meet(b, sides[b], { miss: step.miss ?? [], last: final && b === last.at(-1) }); acts.stir(echo, lines.pets[b]); await wait(b === last.at(-1) ? (final ? 420 : 330) : 60); }
      if (final) mood(lasting);
    },
    async fall({ who, by }, i) {
      const end = ahead.fall === i, units = who.map(U).filter(Boolean), groups = [0, 1].map((b) => units.filter((x) => (arena.boardOf(x) ?? 0) === b)).filter((g) => g.length);
      for (const [n, group] of groups.entries()) {
        for (const unit of group) { const k = who.indexOf(unit.u); acts.fall(unit, by?.[k] ? U(by[k]) : null, end); arena.leave(unit); }
        if (group.some((x) => x.kind === 'wild')) cheer([0, 1].flatMap((b) => lines.pets[b].slice(1)), 120);
        await wait(n < groups.length - 1 ? 260 : 420);
      }
      await wait(units.some((x) => x.big) ? 1280 : end ? 380 : 60);
    },
    async end({ won }) { arena.shout.replaceChildren(); await acts.end(won); },
  };

  // ---------------------------------------------------------------- the whole fight

  /** The rule as it is right now: once the boss has roared, its own is another one. */
  const ruled = (rule, first = battle.rules[0]) => ({ ...RULES[rule], ...(roared && rule === first && RULES[rule].angry) });
  let lasting = null; // what the light is like for the rest of the fight
  let clashes = 0;    // so many have been shown

  /** The stage as the book says, at once. `later`: whoever is made ready a moment later. */
  function sync(later = new Set()) {
    const here = new Set(book.here);
    for (const [u, unit] of [...arena.cast]) if (!here.has(u)) arena.drop(unit);
    for (const u of here) {
      const x = book.all.get(u), had = U(u);
      if (later.has(u)) continue;
      if (had?.fresh && (had.id !== x.id || had.form !== x.form || had.big !== x.big)) arena.drop(had);
      const unit = U(u) ?? arena.make(x);
      Object.assign(unit, { atk: x.atk, hp: x.hp, most: x.most, nut: x.nut, shell: x.shell, pearl: x.pearl, seat: x.seat, as: x.as, fresh: false });
      unit.typed(x.type);
      unit.show();
      unit.cover();
      unit.wear(x.like);
    }
    for (const side of ['pets', 'foes']) lines[side] = book.at[side].map((line) => line.map(U).filter(Boolean));
    lines.big = book.big ? U(book.big) : null;
    for (const key of book.spent) arena.spend(key);
  }
  /** After every beat: whatever its picture has left out. Places are taken when the next beat begins. */
  function settle() {
    const wrong = book.here.find((u) => { const x = book.all.get(u), unit = U(u); return !unit || ['atk', 'hp', 'type', 'nut', 'shell', 'pearl'].some((k) => unit[k] !== x[k]) || unit.like?.id !== x.like?.id; })
      ?? (['pets', 'foes'].some((side) => book.at[side].some((line, b) => line.join() !== lines[side][b].map((x) => x.u).join())) || (book.big ?? null) !== (lines.big?.u ?? null) ? 'line' : null);
    if (!wrong) return;
    globalThis.__mp?.missed?.(wrong); // for the tests
    sync();
    for (const [unit, at] of arena.plan()) if (!unit.at) arena.put(unit, at);
  }
  /** What this fight was like, for its last word: { hero: whoever landed the last blow, if it was a pet, left: who still stands, fell: has any of ours fallen, share: how much is left of the wild ones, last: was it the very last one }. */
  function story() {
    const all = [...book.all.values()], of = (kind) => all.filter((x) => x.kind === kind), sum = (key) => of('wild').reduce((n, x) => n + Math.max(0, x[key]), 0), hero = book.all.get(ahead.hero);
    return { hero: hero?.kind === 'pet' ? hero : null, left: lines.pets.flat(), fell: ahead.fallen.some((u) => book.all.get(u)?.kind === 'pet'), share: sum('hp') / Math.max(1, sum('most')), last: battle.day === DAYS - 1 };
  }
  /** They have lost: everybody of ours is back where it stood in the evening. Returns them. */
  function regroup() {
    for (const u of battle.lines.flat().map((p) => p.u)) if (U(u)) arena.drop(U(u));
    const teams = battle.lines.map((line, seat) => line.slice(0, PLACES).map((p) => arena.make(petOf(p, seat)))), all = teams.flat();
    arena.comfort(teams);
    return all;
  }
  /** They have won: both teams together, each on its own board. Whoever has fallen is back, and whoever has rested comes, too. Returns those. `hero`: see `story`. */
  function reunite(hero = null) {
    const teams = [[], []], back = [], ours = new Set(battle.lines.flat().map((p) => p.u)), here = new Set(lines.pets.flat());
    for (const x of book.all.values()) {
      if (x.kind !== 'pet') continue;
      let unit = U(x.u);
      if (!here.has(unit)) {
        if (!ours.has(x.u)) continue; // a sprout
        if (unit) arena.drop(unit);
        unit = arena.make({ ...x, hp: x.most, shell: 0, pearl: 0, nut: 0 });
        back.push(unit);
      }
      teams[x.seat].push(unit);
    }
    battle.lines.forEach((line, seat) => line.slice(PLACES).forEach((p) => { const unit = arena.make(petOf(p, seat)); back.push(unit); teams[seat].push(unit); }));
    arena.celebrate(teams, U(hero));
    return back;
  }
  function rested() { for (const unit of arena.cast.values()) { unit.running?.cancel(); unit.ground?.cancel(); unit.now = unit.running = unit.ground = null; for (const x of [unit.act, unit.shadow, unit.idle]) x.style.transform = x.style.opacity = ''; unit.nums.style.opacity = ''; } }

  function furnish(later, { day, rules, relics, foes } = battle) {
    roared = later;
    arena.furnish({ region: WILD[foes.boards.flat()[0].id].region, boss: RULES[rules[0]]?.boss ?? null, step: (day % 3) + 1, held: relics, ruled: rules.map((rule) => ({ rule, every: ruled(rule, rules[0]).every ?? 0 })), roared, big: foes.together });
  }
  /** The dots under the signs: the last one lights up in the clash after which the rule acts. That is the first one, and then every so many. `past`: that clash is over. */
  function count(n, past = false) {
    clashes = n;
    for (const [rule, sign] of arena.rules) { const every = ruled(rule).every ?? 0, lit = ((n + every - 2) % every) + 1; if (every > 1) sign.pips(past ? lit % every : lit); }
  }
  function open(next, upTo) {
    battle = next;
    book = openBook(battle);
    for (const step of upTo) book.apply(step);
    fx.clear();
    owed.clear();
    shown.clear();
    pace.hurry = tempo = 1;
    done = false;
    lasting = null;
    mood(null);
    seen = new Map();
    furnish(upTo.some((s) => s.t === 'roar'));
    count(upTo.findLast((s) => s.t === 'clash')?.n ?? 0, true);
  }
  /** Straight to step `at`: this page was closed or hidden, and my partner is there already. */
  function leap(next, steps, at) {
    arena.clear();
    open(next, steps.slice(0, at));
    rested(); sync(); arena.arrange();
    for (const unit of arena.everybody()) angry(unit);
    run(arena.scene, [{ opacity: 0 }, { opacity: 1 }], { duration: 300 });
  }
  /** Large for a moment, for both to read, while the story goes on. `x` is its middle, or with `left` its right edge, `y` its upper edge, or with `up` its lower one. */
  function plate(cls, ms, { x, y, up, left, wide, size }, ...inside) {
    const node = el('div', { class: `pmb-banner ${cls}`, style: { left: `${x}px`, top: `${y}px`, maxWidth: `${wide}px`, fontSize: size ? `${size}px` : '' } }, ...inside);
    arena.shout.append(node);
    const mid = `translate(${left ? -100 : -50}%, ${up ? -100 : 0}%)`, a = run(node, [{ transform: `${mid} scale(.3) rotate(-5deg)`, opacity: 0, easing: EASE.BACK }, { transform: `${mid} scale(1)`, opacity: 1, offset: 220 / ms }, { transform: `${mid} scale(1)`, opacity: 1, offset: 1 - 160 / ms }, { transform: `${mid} scale(1.08)`, opacity: 0 }], { duration: ms, fill: 'both' });
    if (a) a.finished.then(() => node.remove(), () => node.remove()); else later(ms, () => node.remove());
  }
  /** The same in the middle, and the story waits for it. */
  const banner = (cls, ms, ...inside) => { plate(cls, ms, arena.m.say, ...inside); return wait(ms); };

  const kit = {
    arena, fx, pace, me, nameFor, U, spot, lines, wait, run, later, due, sound, pose, hop, flinch, shake, bump, mood, cheer, glide, moves, relink, close, hurt, gain, gainAll, weigh, banner, plate, say, known, ruled,
    get battle() { return battle; }, get ahead() { return ahead; }, get tempo() { return tempo; }, get lasting() { return lasting; },
    /** The light stays like this until the fight is over. */
    stay(name) { lasting = name; mood(name); },
    /** The boss has roared: its sign, its dots and the land change. */
    roared() { furnish(true); count(clashes, true); },
    /** What the log says about somebody, also when it is not on the stage right now. */
    truth: (u) => book.all.get(u), model: (step) => book.model(step),
    reunite, regroup, story,
    ruleSign, RULE,
  };
  const acts = createActs(kit);

  async function beat(step, i) {
    globalThis.__mp?.beat?.(step, i);
    both.step(i);
    if (shown.has(step)) return;
    pace.hurry = tempo = step.t === 'roar' || step.angry ? 1 : (ahead.blow >= 0 && i >= ahead.blow) || gentle(i) ? early * (step.t === 'start' || step.t === 'evening' ? opening : 1) : Math.min(2.1, pressed * (grind.get(step) ?? 1));
    const rolls = ahead.rolls.has(i), closing = (afterFall(step) && !rolls) || step.t === 'end' ? null : close();
    if (!rolls && !MEANWHILE.has(keyOf(step))) await closing;
    await (SHOW[step.t] ?? acts[step.t] ?? acts.other)(step, i);
    await closing;
    while (owed.size) await Promise.all(owed);
    pace.hurry = tempo;
    book.apply(step);
    for (const s of ahead.echo.get(i) ?? []) { book.apply(s); shown.add(s); }
    for (const key of book.spent) arena.spend(key);
    settle();
  }

  async function show(next, { from = null } = {}) {
    const { steps, pets, foes } = fight(next);
    asked += 1; // whatever is still being prepared comes too late
    both.begin(`${api.round ?? 0}.${next.day}.${next.morning}`);
    pace.fight = true;
    arena.room();
    arena.clear(true);
    await both.ask();
    const there = both.leap(0), start = there ?? 0;
    open(next, steps.slice(0, start));
    acts.heads([...book.all.values()]).catch(() => {});
    ahead = foresee(steps);
    measure(steps, start);
    rested();
    // The pets are seen from the first moment on. Of the wild ones, whoever has not been prepared is made while the page goes on
    const missing = new Set(book.here.filter((u) => !U(u) && book.all.get(u).kind === 'wild'));
    sync(missing);
    arena.arrange();
    if (there !== null) leap(next, steps, start);
    else await acts.enter({ from, others: async () => {
      if (!missing.size) return;
      let since = performance.now();
      for (const u of missing) { arena.make(book.all.get(u)); if (performance.now() - since > 25) { await pace.frame(); since = performance.now(); } }
      sync();
    } });
    await both.gate();
    for (let i = start; i < steps.length; i++) {
      const far = both.leap(i);
      if (far !== null) leap(next, steps, i = far);
      await beat(steps[i], i);
    }
    finish = null;
    both.over();
    pace.hurry = tempo = 1;
    pace.fight = false;
    const left = (list) => list.map((m) => [m.u, m.atk, m.hp]).sort();
    done = true;
    globalThis.__mp?.audit?.(next.day, left(arena.everybody()), left([...pets.flat(), ...foes])); // for the tests: what was shown is what happened
  }

  const view = {
    /**
     * Everybody is still in the camp: what a fight like this one will need is made now, little by little, while nobody waits for it. Returns a promise: all is there.
     * @param {{ lines: object[][], relics: string[][], foes: { together, boards }, rules: string[], day: number }} draft   how the battle would look now. Call it again whenever that changes
     */
    async prepare(draft) {
      const mine = (asked += 1), over = () => mine !== asked || stopped;
      forget((name) => name.startsWith(prefix));
      if (!draft.foes.boards.flat().length) return; // nobody to fight against
      await new Promise((ok) => { setTimeout(ok, 300); }); // whoever is choosing changes their mind a moment later
      for (const early = fx.wake(); early.length;) await inSpareTime('battle wakes up', early.shift()); // first of all: it takes longest, and every fight needs it
      if (over()) return;
      const then = openBook(draft), who = then.here.map((u) => then.all.get(u)), seen = new Set(), size = arena.expected(who, draft.foes.together);
      const pictures = paintAhead(size.filter((x) => { const key = `${x.id}.${x.form}.${x.head}`; return !seen.has(key) && seen.add(key); }));
      await inSpareTime(`${prefix} place`, () => { if (!over()) { furnish(false, draft); arena.scene.getBoundingClientRect(); } }); // asking for it makes the browser lay it out now
      await pictures;
      // Then everybody takes their place on the stage, one by one, where nobody sees it yet
      for (const [i, x] of who.entries()) {
        if (over()) return;
        await inSpareTime(`${prefix} ${x.u}`, () => {
          if (over()) return;
          const had = U(x.u);
          if (had && (had.id !== x.id || had.form !== x.form || had.big !== x.big)) arena.drop(had);
          const unit = U(x.u) ?? Object.assign(arena.make(x), { fresh: true });
          Object.assign(unit, { atk: x.atk, hp: x.hp, most: x.most }); unit.show();
          arena.put(unit, { x: unit.kind === 'pet' ? -unit.size - 60 : arena.W + 60, y: arena.H / 2, s: 0.4, k: 0.6, z: i });
          unit.nums.getBoundingClientRect();
        });
      }
      for (const unit of [...arena.cast.values()]) if (unit.fresh && !then.all.has(unit.u)) arena.drop(unit);
      await inSpareTime(`${prefix} heads`, () => (over() ? null : acts.heads(who)));
      // And the bursts of everybody's type, as heavy as they may come
      const at = { x: arena.W / 2, y: arena.H / 2 }, sizes = [arena.m.one, ...(draft.foes.together ? [arena.m.one * 1.2] : [])];
      const jobs = fx.rehearse(() => {
        for (const kind of ['hurt', 'heal', 'more']) fx.pop('0', at, { kind, size: arena.m.one });
        for (const size of sizes) {
          fx.dust(at, size);
          for (const tone of new Set(who.flatMap((x) => [x.type, x.as ?? x.type]))) { for (const weight of [0.25, 0.5, 0.75, 1]) fx.hit(tone, at, { size, weight, strong: weight > 0.4 }); fx.word('Strong!', at, { size: strongSize(size, size), tone }); }
        }
      });
      while (jobs.length && !over()) await inSpareTime(`${prefix} effects`, () => { const from = performance.now(); while (jobs.length && performance.now() - from < 6) jobs.shift()(); });
    },
    /**
     * Shows the fight. Ends when it is over, or when both want to skip.
     * @param {object} next                               `state.battle`
     * @param {{ from?: (u: string) => DOMRect | null }} [o]   where a pet stood before: it runs from there onto the board
     */
    play(next, o) { const skipped = new Promise((ok) => { finish = ok; }); return Promise.race([show(next, o), skipped]); },
    /** How a fight stands at its end, without playing it: for a page that comes back, and for "Skip". */
    rest(next) {
      mood(next.won ? null : 'dusk');
      if (done && battle?.day === next.day && battle.morning === next.morning) return; // it is there already
      const { steps, won } = fight(next), boss = won && next.foes.together;
      arena.clear();
      open(next, steps);
      ahead = foresee(steps);
      if (!won) mood('dusk');
      rested();
      sync();
      if (boss) arena.keep(arena.make({ ...[...book.all.values()].find((x) => x.big), hp: 0 }));
      if (won) reunite(story().hero?.u); else for (const unit of regroup()) unit.art.ready.then(() => acts.patch(unit));
      arena.arrange();
      if (boss) acts.seat(arena.guest);
      for (const unit of arena.everybody()) angry(unit);
      done = true;
    },
    /** What is playing ends where it is. */
    cancel() { finish = null; both.over(); pace.drop(); pace.fight = false; fx.clear(); arena.shout.replaceChildren(); mood(null); rested(); },
    clear() { this.cancel(); arena.clear(); book = null; done = false; },
    /** Somebody on the stage as it is right now, for its card: { u, id, form, type, as, seat, atk, hp, kind, angry, like }. angry: a boss that has roared. like: { id, form } of the pet that it has copied, or null. */
    look(u) { const x = U(u); return x && { u: x.u, id: x.id, kind: x.kind, form: x.form, type: x.type, as: x.as, seat: x.seat, atk: x.atk, hp: Math.max(0, x.hp), angry: !!x.big && roared, like: x.like }; },
    /** So many things are in the air (for the tests). */
    get air() { return fx.out; },
    /** Where it is on the page: the square in which it is drawn. A beaten boss is there until `clear`. */
    spot(u) { return (U(u) ?? (arena.guest?.u === u ? arena.guest : null))?.node.getBoundingClientRect() ?? null; },
    /** The same for a beaten boss, as low as he sits, and from now on he belongs to whoever has asked: here he fades away. */
    take(u) {
      const at = this.spot(u), { guest } = arena;
      if (guest?.u !== u) return at;
      Object.assign(guest.node.style, { transition: 'opacity .25s', opacity: 0 });
      return new DOMRect(at.x, at.y + at.height * DOWN, at.width, at.height);
    },
    /** ×2 for both, on or off. Without a word: the other way round. */
    wantFast: both.wantFast,
    /** I want to skip, or not any more. It ends when both want to, or at once if nobody else is watching. Then `play` is over. */
    wantSkip: both.wantSkip,
    /** { fast, skip }, see `onPace`. */
    get pace() { return both.now; },
    stop() { stopped = true; both.stop(); arena.stop(); },
  };
  return view;
}
