// What happens in a battle. Pure: the same input always gives the same battle, so both pages work it out for themselves.
//
// There are two boards. On each one a line of pets and a line of wild ones face each other, and one big creature can stand on both at once. It ends when
// one side is gone. If the wild ones of a board are gone, its pets walk over and go to the front there. If its pets are gone, the wild ones walk over
// and queue up. A boss that is down to half of its health roars once, and from then on its rule is stronger.
//
// THE ORDER. It is written down here only, and it is the same for both sides. Where several act at the same moment, it goes pets before wild ones, board 0
// before board 1, front before back.
//   Evening     what the pets gain at home, for good
//   Beginning   chili, the ruler (shell, eclipse, lure), relics (pearl, rod, lighthouse), then pet after pet: mimic, and after that whatever it can do by
//               then (howl, charge, dam, dazzle, freeze, rocket)
//   Clash    1  the two in front hit each other at the same time: hit, jab, arc, spear, dive, and theirs with its trick
//            2  what a hit brings: warm, ink, rev, shade
//            3  falls, until nobody has to any more: lives, guard. Then whoever did it: feast, hunt. Then for each who fell: boom, rally, curl, spore or
//               split, rise, torch, kite
//            4  places: whoever Ibexcelsior has hit
//            5  the ruler: quake, rain, lightning, whirl
//            6  relics: lava lamp, storm jar, rock drum, whirl shell
//            7  help: mend, drum, and Regalgae grows
//            8  walks, and last of all the roar of a boss
//
// A HIT is what a creature does to another one, with the type of whoever hits. Shells, lids, nutshells and the like are for hits. What a ruler or a relic
// does is no hit: it takes health, and nothing holds it back.
//
// Directly ahead and directly behind: in the same line at this moment, whoever it belongs to. Whoever has no health left does nothing for others any more.
//
// THE LOG, `steps`: one object for each beat, in the order of play. Every number, every place and everybody who comes or goes is in it:
//   hits:  [{ by, to, n, how?, strong?, aid? }]   takes `n` health from `to`, 0 is possible. The last one can be larger than what was left. `by`: a u, or a rule or relic
//          how   what kind of hit it is and what changed it, always a list:
//                jab arc spear dive rocket freeze boom pierce twice, mirror (on the way back)    the kind. Without one of these it is the hit of whoever
//                                                                                    stands in front
//                anchor ambush triple kite duck                                      made it larger
//                shell lid mirror fireproof                                          let nothing through
//                scales huddle pearl nut cap                                         made it smaller. aid: with huddle, the u of whoever did that
//          strong: true   the type made it larger
//   gives: [{ by, to, atk, hp }]              can be below 0 (ink). `by`: a u, or a food, a rule or a relic
//   order: [{ side: 'pets' | 'foes', board, us: [u] }]     whole lines after they have changed, front first
//   units: [{ u, id, form, type, atk, hp }]   whoever is new there, or has other numbers now
//   who:   [u]
//
//   { t: 'evening', gives }                                       at home. Whoever rests is still there
//   { t: 'start', key: 'chili', gives }
//   { t: 'start', key: 'mimic', by, of, like, can, n }            from now on it can do what `of` can: `can`, `n` times as strong. like: the id of the pet that this comes from
//   { t: 'start', key: 'howl' | 'charge' | 'dam' | 'dazzle', by, gives }
//   { t: 'start', key: 'freeze', by, board, who, n: 1, hits }   { t: 'start', key: 'rocket', by, board, hits }
//                                                                 freeze: it takes damage and will miss its next hit, n: always one
//   { t: 'start', relic: 'pearl', seat, who }                     the first hit on each of them will do half
//   { t: 'start', relic: 'rod' | 'lighthouse', seat, who, order } they have come to the front and will miss their first hit
//   { t: 'rule', rule: 'shell', who }   { t: 'rule', rule: 'eclipse' }   { t: 'rule', rule: 'lure' | 'whirl', order }
//   { t: 'rule', rule: 'quake' | 'lightning', hits }   { t: 'rule', rule: 'rain' | 'hunt', gives }
//   { t: 'clash', n, hits, miss: [u] }                            first board 0, then board 1. miss: frozen, surprised or dizzy, so they do not hit
//   { t: 'gain', key: 'warm' | 'ink' | 'rev' | 'shade' | 'feast' | 'rally' | 'fury', gives }    fury: after many clashes the wild ones lose patience
//   { t: 'gain', key: 'curl', gives, who }                        who: has one shell more now
//   { t: 'stays', who }                                           they would have fallen, and have 1 health now
//   { t: 'stays', key: 'guard', who, by }                         the same, because a pet of the partner has held them back. by: which one, one for each
//   { t: 'fall', who, by: [u | null] }                            they are gone from their lines. by: who did it, one for each. null: a ruler or a relic
//   { t: 'boom', by, hits }                                       by: has just fallen
//   { t: 'rise', why: 'spore' | 'split' | 'rebirth' | 'feather', by, board, units, order, seat }     by: has just fallen. With rebirth and feather it is the same one again
//   { t: 'relic', relic: 'torch', seat, gives }   { t: 'relic', relic: 'kite', seat, who }
//   { t: 'relic', relic: 'whirlshell', seat, who, order: [] }     this wild one is dizzy and misses its next hit
//   { t: 'relic', relic: 'lavalamp' | 'jar' | 'rockdrum', seat, hits }
//   { t: 'trick', key: 'back', by, board, who, order }   { t: 'trick', key: 'regrow', by, gives }
//   { t: 'help', gives }                                          for the partner's first
//   { t: 'walk', side, who, to, order }                           to: the board they go to
//   { t: 'roar', who }                                            the boss is down to half of its health. That comes once at most, and right after it:
//   { t: 'rule', rule, angry: true, … }                           its rule from now on. lure: order, shell: who, eclipse, rebirth and the last bosses: units, the boss as it is now
//   { t: 'end', won }
//
// The bots fight millions of battles, so without a log this does nothing that it does not need.
import { BEATS, CHILI, PETS, RELICS, RULES, SPROUT, STRONG, TIMES, TYPES, WILD, formOf } from './roster.js';

export const PLACES = 4;          // of a line fight. The fifth place is for a pet that rests
const FURY = 25;                  // from this clash on the wild ones hit harder every time, so that no battle lasts for ever
const LAST = 80;                  // whoever has not won by now has lost. No honest battle gets here
const BEAT = 3;                   // rock drum: every so many clashes. Storm jar: every so many strong hits

const KEYS = ['warm', 'rocket', 'jab', 'scales', 'mend', 'howl', 'spore', 'drum', 'ambush', 'boom', 'ink', 'lives', 'arc', 'freeze', 'charge', 'feast', 'prism', 'cap', 'regrow', 'pierce', 'split', 'fireproof', 'weakest', 'last', 'triple', 'twice', 'back',
  'mimic', 'dam', 'dazzle', 'huddle', 'rev', 'shade', 'dive', 'rally', 'curl', 'guard'];
const able = (can, times) => Object.fromEntries(KEYS.map((key) => [key, (can?.[key] ?? 0) * times]));
const NOTHING = able(null, 0);
const PET = Object.fromEntries(Object.entries(PETS).map(([id, p]) => [id, TIMES.map((n) => able(p.can, n))]));
/** What a pet does in a battle, or null: what counts only in the camp cannot be copied, and neither can copying itself. */
const SKILL = Object.fromEntries(Object.entries(PETS).map(([id, p]) => [id, KEYS.find((key) => p.can[key] && key !== 'mimic') ?? null]));
const FOE = Object.fromEntries(Object.entries(WILD).map(([id, w]) => [id, able(w.can, 1)]));
const HARD = Object.fromEntries(TYPES.map((a) => [a, Object.fromEntries(TYPES.map((b) => [b, BEATS[a].includes(b)]))]));
const LATER = Object.fromEntries(Object.entries(RULES).map(([id, r]) => [id, { ...r, ...r.angry }]));
const NONE = Object.fromEntries(Object.keys(RELICS).map((id) => [id, 0]));
const bag = (ids) => { if (!ids.length) return NONE; const out = { ...NONE }; for (const id of ids) out[id] = RELICS[id]; return out; };

const unit = (u, id, seat, type, steps, atk, hp, can) => ({ u, id, seat, type, as: null, steps, atk, hp, full: hp, can, like: id, nut: 0, shell: 0, pearl: 0, lives: can.lives, guard: 0, ice: false, fresh: true, kite: false, sprouts: 0, did: 0, got: 0, by: null });

/** For its card in the camp: what a chameleon at place `i` of this line copies when the battle begins, { id: the pet that it comes from, key, n }, or null. A lure can still change who stands ahead. */
export function mimicOf(line, i) {
  let j = i;
  while (j >= 0 && PETS[line[j].id].can.mimic) j--;
  const key = i < PLACES && j >= 0 && j < i ? SKILL[line[j].id] : null;
  return key ? { id: line[j].id, key, n: PET[line[j].id][formOf(line[i].steps)][key] } : null;
}

/** The first four of a line, with what they have eaten and what the evening brings. */
function ranks(line, gives, seat) {
  const team = [];
  for (let i = 0; i < line.length && i < PLACES; i++) {
    const p = line[i], x = unit(p.u, p.id, seat, PETS[p.id].type, p.steps, p.atk + CHILI * p.chili, p.hp, PET[p.id][formOf(p.steps)]);
    for (const g of gives) if (g.to === p.u) { x.atk += g.atk; x.hp += g.hp; x.full += g.hp; }
    x.nut = p.nut;
    x.as = p.as ?? null;
    team.push(x);
  }
  return team;
}
const herd = (board) => { const out = []; for (const m of board) out.push(unit(m.u, m.id, -1, WILD[m.id].type, 0, m.atk, m.hp, FOE[m.id])); return out; };
const alive = (list) => { for (const x of list) if (x.hp > 0) return x; return null; };
const names = (list) => list.map((x) => x.u);
const shown = (x) => ({ u: x.u, id: x.id, form: formOf(x.steps), type: x.type, atk: x.atk, hp: x.hp });

/**
 * @param {{ u, id, steps, atk, hp, chili, nut, as }[][]} o.lines   by seat, front first, as they stand when both are ready. `as`: the type it has on top tonight
 * @param {{ by, to, atk, hp }[][]} o.evening                       by seat: what evening() of roster.js says
 * @param {string[][]} o.relics                                     by seat
 * @param {{ together: boolean, boards: { u, id, atk, hp }[][] }} o.foes   by board, front first. Together: the same one on both
 * @param {string[]} o.rules                                        of the floor, that of its own boss first
 * @param {boolean} log   false: only the outcome
 * @returns {{ won, clashes, pets, foes, steps }}   pets, by board, and foes: who is left
 */
export function fight({ lines, evening = [[], []], relics, foes: { together, boards }, rules = [] }, log = true) {
  const steps = log ? [] : null, bags = [bag(relics[0]), bag(relics[1])], lid = [bags[0].lid, bags[1].lid], mirror = [bags[0].mirror, bags[1].mirror], feather = [bags[0].feather, bags[1].feather], charge = [0, 0];
  // Everybody stands in one of these four lines: pets on board 0 and 1, foes on board 0 and 1
  const pets = [ranks(lines[0], evening[0], 0), ranks(lines[1], evening[1], 1)], foes = [herd(boards[0])];
  foes.push(together ? foes[0].slice() : herd(boards[1]));
  const all = [pets[0], pets[1], foes[0], foes[1]];
  const big = together ? foes[0][0] : null, boss = big && WILD[big.id].kind === 'boss' ? WILD[big.id].rule : null, whole = big ? big.hp : 0;
  const risen = [false, false, false, false], hunting = rules.includes('hunt'), dark = rules.includes('eclipse'), reborn = rules.includes('rebirth');
  let n = 0, angry = false, snug = false, stirred = false, watched = false, dives = false; // is there anybody here with huddle, with rev or shade, with guard, with dive?

  const ruled = (rule) => (angry && rule === boss ? LATER : RULES)[rule];
  const line = (k) => ({ side: k < 2 ? 'pets' : 'foes', board: k % 2, us: names(all[k].filter((x) => x.hp > 0)) });
  const wild = (fn) => { for (const x of foes[0]) fn(x); if (!together) for (const x of foes[1]) fn(x); };
  const firstIn = (list, seat) => { for (const x of list) if (x.seat === seat && x.hp > 0) return x; return null; };
  /** Whoever of a team stands in front, on whichever board they are. */
  const first = (seat) => firstIn(pets[0], seat) ?? firstIn(pets[1], seat);
  /** Whoever stands directly behind a pet, and has not fallen. */
  function behind(x) { for (const list of pets) { const i = list.indexOf(x); if (i >= 0) { const y = list[i + 1]; return y && y.hp > 0 ? y : null; } } return null; }
  function alone(x) { for (const list of pets) for (const y of list) if (y !== x && y.seat === x.seat && y.hp > 0) return false; return true; }

  /** How much more somebody does to this one because of the types. 0: not strong. */
  function strength(by, to) {
    const typed = HARD[by.type][to.type] || (by.as && HARD[by.as][to.type]);
    const more = !typed ? 0 : dark ? ruled('eclipse').strong : by.seat >= 0 && bags[by.seat].horn ? bags[by.seat].horn - 1 : STRONG;
    return by.can.prism ? Math.max(more, STRONG * by.can.prism) : more;
  }

  /** Somebody hits somebody. All that makes a hit larger or smaller is in here, in its order. */
  function hit(by, to, d, kind, hits) {
    const how = hits ? (kind ? [kind] : []) : null, own = !kind || kind === 'spear' || kind === 'dive';
    let strong = false, back = 0, aid = null;
    if (stirred) { to.got++; if (kind !== 'mirror') by.did++; }
    if (kind !== 'mirror') {
      if (!kind && by.seat >= 0 && bags[by.seat].anchor && by.hp > d && first(by.seat) === by) { d = by.hp; if (how) how.push('anchor'); }
      if (own && by.fresh) {
        by.fresh = false;
        if (by.can.ambush) { d += by.can.ambush; if (how) how.push('ambush'); }
        if (by.can.triple) { d *= by.can.triple; if (how) how.push('triple'); }
      }
      if (own && by.kite) { by.kite = false; d *= RELICS.kite; if (how) how.push('kite'); }
      if (by.seat >= 0 && bags[by.seat].duck && by.hp > 0 && alone(by)) { d *= bags[by.seat].duck; if (how) how.push('duck'); }
      const more = strength(by, to);
      if (more) { d = Math.round(d * (1 + more)); strong = true; if (by.seat >= 0) charge[by.seat]++; }
    }
    if (to.shell) { to.shell--; d = 0; if (how) how.push('shell'); }
    else if (to.seat >= 0 && lid[to.seat]) { lid[to.seat]--; d = 0; if (how) how.push('lid'); }
    else if (to.seat >= 0 && mirror[to.seat]) { mirror[to.seat]--; back = d; d = 0; if (how) how.push('mirror'); }
    else if (to.can.fireproof && by.type === 'fire' && !by.as) { d = 0; if (how) how.push('fireproof'); }
    else {
      if (to.can.scales) { d = Math.max(1, d - to.can.scales); if (how) how.push('scales'); }
      if (snug && d > 1 && to.seat >= 0) { const x = behind(to); if (x?.can.huddle) { d = Math.max(1, d - x.can.huddle); aid = x.u; if (how) how.push('huddle'); } }
      if (to.pearl) { to.pearl--; d = Math.ceil(d / 2); if (how) how.push('pearl'); }
      if (to.nut) { to.nut--; d = Math.ceil(d / 2); if (how) how.push('nut'); }
      if (to.can.cap && d > to.can.cap) { d = to.can.cap; if (how) how.push('cap'); }
    }
    to.hp -= d;
    if (to.hp <= 0 && !to.by) to.by = by;
    if (hits) hits.push({ by: by.u, to: to.u, n: d, ...(how.length && { how }), ...(strong && { strong }), ...(aid && { aid }) });
    if (back) hit(to, by, back, 'mirror', hits);
  }
  /** A ruler or a relic takes health. Nobody has done it. */
  function lose(to, by, d, hits) { to.hp -= d; if (hits) hits.push({ by, to: to.u, n: d }); }
  function give(by, to, atk, hp, gives) { to.atk += atk; to.hp += hp; to.full += hp; if (gives) gives.push({ by, to: to.u, atk, hp }); }

  // ---------------------------------------------------------------- who falls, and what comes of it

  function falls() {
    for (;;) {
      let gone = null, stays = null;
      for (const list of all) for (const x of list) {
        if (x.hp > 0) continue;
        if (x.lives) { x.lives--; x.hp = 1; x.by = null; if (stays) stays.push(x); else stays = [x]; } else if (!gone) gone = [x]; else if (!gone.includes(x)) gone.push(x);
      }
      if (steps && stays) steps.push({ t: 'stays', who: names(stays) });
      if (gone && watched) gone = rescue(gone);
      if (!gone) return;
      if (steps) steps.push({ t: 'fall', who: names(gone), by: gone.map((x) => x.by?.u ?? null) });
      for (const { by, seat } of gone) {
        if (!by || by.hp <= 0 || (by.seat < 0) === (seat < 0)) continue;
        if (by.can.feast) { const gives = steps && []; give(by.u, by, by.can.feast, by.can.feast, gives); if (steps) steps.push({ t: 'gain', key: 'feast', gives }); }
        if (hunting) { const m = ruled('hunt').n, gives = steps && []; give('hunt', by, m, m, gives); if (steps) steps.push({ t: 'rule', rule: 'hunt', gives }); }
      }
      for (const x of gone) leave(x);
    }
  }

  /** Whoever a pet of the partner holds back does not fall. That one stands again, and can do the same for others. Returns who is left, or null. */
  function rescue(gone) {
    const who = [], by = [];
    for (let more = true; more;) {
      more = false;
      for (const x of gone) {
        const dog = x.hp <= 0 && x.seat >= 0 && awake(1 - x.seat);
        if (!dog) continue;
        dog.guard--; x.hp = 1; x.by = null; who.push(x.u); by.push(dog.u); more = true;
      }
    }
    if (steps && who.length) steps.push({ t: 'stays', key: 'guard', who, by });
    const left = gone.filter((x) => x.hp <= 0);
    return left.length ? left : null;
  }
  function awake(seat) { for (const list of pets) for (const x of list) if (x.seat === seat && x.guard > 0 && x.hp > 0) return x; return null; }

  function leave(x) {
    const { seat, can } = x, k = seat < 0 ? (foes[0].includes(x) ? 2 : 3) : pets[0].includes(x) ? 0 : 1, list = all[k], board = k % 2;
    if (can.boom) {
      const a = alive(foes[0]), b = alive(foes[1]), hits = steps && [];
      if (a) hit(x, a, can.boom, 'boom', hits);
      if (b && b !== a) hit(x, b, can.boom, 'boom', hits);
      if (hits?.length) steps.push({ t: 'boom', by: x.u, hits });
    }
    if (can.rally) { const gives = steps && []; for (const y of list) if (y !== x && y.hp > 0) give(x.u, y, can.rally, can.rally, gives); if (gives?.length) steps.push({ t: 'gain', key: 'rally', gives }); }
    const comes = [], i = list.indexOf(x), next = list[i + 1];
    if (next && next.can.curl && next.hp > 0) { const gives = steps && []; next.shell++; give(next.u, next, next.can.curl, 0, gives); if (steps) steps.push({ t: 'gain', key: 'curl', gives, who: [next.u] }); }
    if (can.spore) { x.sprouts++; comes.push(unit(`${x.u}s${x.sprouts}`, SPROUT.id, seat, SPROUT.type, 0, can.spore, can.spore, NOTHING)); }
    if (can.split) for (const half of 'ab') comes.push(unit(x.u + half, x.id, seat, x.type, 0, Math.ceil(x.atk / can.split), Math.ceil(x.full / can.split), NOTHING));
    const young = comes.length;
    let part = 0, again = null;
    if (reborn && !risen[k] && !(x === big && boss === 'rebirth')) { risen[k] = true; if (x === big) risen[2] = risen[3] = true; part = RULES.rebirth.part; again = 'rebirth'; }
    else if (seat >= 0 && feather[seat]) { part = feather[seat]; feather[seat] = 0; again = 'feather'; }
    if (again) { x.hp = Math.max(1, Math.ceil(x.full * part)); x.by = null; comes.push(x); }
    list.splice(i, 1, ...comes);
    if (x === big && !again) foes[1 - board].length = 0;
    if (steps && young) steps.push({ t: 'rise', why: can.spore ? 'spore' : 'split', by: x.u, board, seat, units: comes.slice(0, young).map(shown), order: [{ ...line(k), us: line(k).us.filter((u) => !again || u !== x.u) }] });
    if (steps && again) steps.push({ t: 'rise', why: again, by: x.u, board, seat, units: [shown(x)], order: [line(k)] });
    if (seat < 0 || (!bags[seat].torch && !bags[seat].kite)) return;
    // The next one is the pet behind it. If there is none, whoever of the team stands first
    let heir = null;
    for (let j = i + comes.length; j < list.length && !heir; j++) if (list[j].seat === seat && list[j].hp > 0) heir = list[j];
    for (let j = 0; j < list.length && !heir; j++) if (list[j] !== x && list[j].seat === seat && list[j].hp > 0) heir = list[j];
    if (!heir) return;
    const left = Math.floor(x.atk * bags[seat].torch);
    if (left) { const gives = steps && []; give(x.u, heir, left, 0, gives); if (steps) steps.push({ t: 'relic', relic: 'torch', seat, gives }); }
    if (bags[seat].kite) { heir.kite = true; if (steps) steps.push({ t: 'relic', relic: 'kite', seat, who: [heir.u] }); }
  }

  // ---------------------------------------------------------------- places

  /** It goes to the back of its line. */
  function back(list, x) {
    const i = list.indexOf(x);
    if (i < 0 || i === list.length - 1) return false;
    list.splice(i, 1);
    list.push(x);
    return true;
  }
  /** The last one comes to the front. */
  function front(list) { if (list.length < 2) return false; list.unshift(list.pop()); return true; }

  function lure(more) {
    const order = [];
    for (let k = 0; k < 4; k++) if (front(all[k]) && steps) order.push(line(k));
    if (steps && (order.length || more)) steps.push({ t: 'rule', rule: 'lure', ...more, order });
  }
  /** Everybody gets a shell. */
  function shells(more) {
    const who = together ? [...pets[0], ...pets[1], big] : all.flat();
    for (const x of who) x.shell = Math.max(1, x.shell);
    if (steps) steps.push({ t: 'rule', rule: 'shell', ...more, who: names(who) });
  }

  // ---------------------------------------------------------------- the beginning

  /** The last wild one on a board comes to the front, and misses its first hit. That is one hit, however many things make it miss: a ruler has to bite. */
  function pull(relic, seat, places) {
    const who = [], order = [];
    for (const b of places) {
      if (!foes[b].length) continue;
      if (front(foes[b]) && steps) order.push(line(2 + b));
      foes[b][0].ice = true;
      who.push(foes[b][0].u);
    }
    if (steps && who.length) steps.push({ t: 'start', relic, seat, who, order });
  }

  /** From now on it can do what the pet ahead of it can, as well as its own form allows. */
  function copy(x, ahead) {
    const key = SKILL[ahead.like];
    if (!key) return;
    x.like = ahead.like;
    x.can = PET[x.like][formOf(x.steps)];
    x.lives = x.can.lives;
    if (steps) steps.push({ t: 'start', key: 'mimic', by: x.u, of: ahead.u, like: x.like, can: key, n: x.can[key] });
  }

  function begin() {
    if (steps) {
      const gives = [...evening[0], ...evening[1]], hot = lines.flatMap((row) => row.slice(0, PLACES).filter((p) => p.chili).map((p) => ({ by: 'chili', to: p.u, atk: CHILI * p.chili, hp: 0 })));
      if (gives.length) steps.push({ t: 'evening', gives });
      if (hot.length) steps.push({ t: 'start', key: 'chili', gives: hot });
    }
    for (const rule of rules) {
      if (rule === 'shell') shells();
      if (rule === 'eclipse' && steps) steps.push({ t: 'rule', rule });
      if (rule === 'lure') lure();
    }
    for (let seat = 0; seat < 2; seat++) {
      const { pearl, rod, lighthouse } = bags[seat];
      if (pearl && pets[seat].length) { for (const x of pets[seat]) x.pearl = pearl; if (steps) steps.push({ t: 'start', relic: 'pearl', seat, who: names(pets[seat]) }); }
      if (rod) pull('rod', seat, [seat]);
      if (lighthouse) pull('lighthouse', seat, together ? [0] : [0, 1]);
    }
    for (let seat = 0; seat < 2; seat++) for (let i = 0; i < pets[seat].length; i++) {
      const p = pets[seat][i];
      if (p.can.mimic && i) copy(p, pets[seat][i - 1]);
      const { howl, charge, dam, dazzle, freeze, rocket } = p.can, loud = bags[seat].mega || 1;
      p.guard = p.can.guard * loud;
      if (p.can.huddle) snug = true;
      if (p.can.rev || p.can.shade) stirred = true;
      if (p.guard) watched = true;
      if (p.can.dive) dives = true;
      if (howl) { const gives = steps && []; for (const x of pets[seat]) give(p.u, x, howl, 0, gives); if (steps) steps.push({ t: 'start', key: 'howl', by: p.u, gives }); }
      if (charge && pets[1 - seat].length) { const gives = steps && []; for (const x of pets[1 - seat]) give(p.u, x, charge * loud, 0, gives); if (steps) steps.push({ t: 'start', key: 'charge', by: p.u, gives }); }
      if (dam) { const gives = steps && [], friend = pets[1 - seat][0]; give(p.u, pets[seat][0], 0, dam, gives); if (friend) give(p.u, friend, 0, dam * loud, gives); if (steps) steps.push({ t: 'start', key: 'dam', by: p.u, gives }); }
      if (dazzle) { const gives = steps && []; wild((x) => { const less = Math.min(dazzle, x.atk - 1); if (x.hp > 0 && less > 0) give(p.u, x, -less, 0, gives); }); if (gives?.length) steps.push({ t: 'start', key: 'dazzle', by: p.u, gives }); }
      if (freeze) { const x = alive(foes[seat]), hits = steps && []; if (x) { hit(p, x, freeze, 'freeze', hits); x.ice = true; if (steps) steps.push({ t: 'start', key: 'freeze', by: p.u, board: seat, who: [x.u], n: 1, hits }); } }
      if (rocket) { const hits = steps && []; for (const x of foes[seat]) if (x.hp > 0) hit(p, x, rocket, 'rocket', hits); if (hits?.length) steps.push({ t: 'start', key: 'rocket', by: p.u, board: seat, hits }); }
    }
    falls();
    walks(); // somebody has no pets at all, or the rockets were enough
  }

  // ---------------------------------------------------------------- a clash

  /** Whom a wild one hits. */
  function target(e, list) {
    if (e.can.last) return list[list.length - 1];
    let x = list[0];
    if (e.can.weakest) for (const y of list) if (y.hp < x.hp) x = y;
    return x;
  }

  function clash() {
    const hits = steps && [], miss = steps && [], hitters = [], moved = [null, null];
    let cold = null, frozen = null;
    if (stirred) for (const list of pets) for (const x of list) x.did = x.got = 0;
    for (let b = 0; b < 2; b++) {
      const p = pets[b][0], e = foes[b][0];
      if (!p || !e) continue;
      const mate = pets[b][1], bitten = target(e, pets[b]);
      hit(p, e, p.atk, null, hits);
      hitters.push(p, e);
      if (p.can.jab) hit(p, e, p.can.jab, 'jab', hits);
      if (p.can.arc && foes[b][1]) hit(p, foes[b][1], p.can.arc, 'arc', hits);
      if (mate && bags[mate.seat].spear) { hit(mate, e, Math.max(1, Math.floor(mate.atk * bags[mate.seat].spear)), 'spear', hits); hitters.push(mate, e); }
      if (dives) for (let i = 1; i < pets[b].length; i++) { const x = pets[b][i]; if (x.can.dive) hit(x, foes[b][foes[b].length - 1], x.can.dive, 'dive', hits); }
      if (e.ice) { if (!cold) cold = e; else if (cold !== e) frozen = e; continue; }
      hit(e, bitten, e.atk, null, hits);
      if (e.can.twice) hit(e, bitten, e.atk, 'twice', hits);
      if (e.can.pierce && mate) hit(e, mate, e.atk, 'pierce', hits);
      if (e.can.back) moved[b] = [e, bitten];
    }
    for (const x of [cold, frozen]) if (x) { x.ice = false; if (miss) miss.push(x.u); }
    if (steps) steps.push({ t: 'clash', n, hits, miss });
    const warm = steps && [], ink = steps && [];
    for (let i = 0; i < hitters.length; i += 2) {
      const p = hitters[i], e = hitters[i + 1];
      if (p.can.warm && p.hp > 0) give(p.u, p, p.can.warm, 0, warm);
      if (p.can.ink && e.hp > 0) { const less = Math.min(p.can.ink, e.atk - 1); if (less > 0) give(p.u, e, -less, 0, ink); }
    }
    if (warm?.length) steps.push({ t: 'gain', key: 'warm', gives: warm });
    if (ink?.length) steps.push({ t: 'gain', key: 'ink', gives: ink });
    if (stirred) stir();
    falls();
    for (let b = 0; b < 2; b++) if (moved[b]) { const [e, x] = moved[b]; if (x.hp > 0 && back(pets[b], x) && steps) steps.push({ t: 'trick', key: 'back', by: e.u, board: b, who: [x.u], order: [line(b)] }); }
  }

  /** What pets gain from what the one ahead of them has done in this clash, and from what has been done to it. */
  function stir() {
    const revs = steps && [], shades = steps && [];
    for (const list of pets) for (let i = 1; i < list.length; i++) {
      const x = list[i], ahead = list[i - 1], rev = x.can.rev * ahead.did, shade = ahead.can.shade * ahead.got;
      if (x.hp <= 0) continue;
      if (rev) give(x.u, x, rev, rev, revs);
      if (shade) give(ahead.u, x, shade, shade, shades);
    }
    if (revs?.length) steps.push({ t: 'gain', key: 'rev', gives: revs });
    if (shades?.length) steps.push({ t: 'gain', key: 'shade', gives: shades });
  }

  /** What the ruler does after a clash. */
  function ruler() {
    for (const rule of rules) {
      const r = ruled(rule);
      if (rule === 'rain') {
        const gives = steps && [];
        for (const list of all) for (let i = 1; i < list.length; i++) give(rule, list[i], 0, r.n, gives);
        if (gives?.length) steps.push({ t: 'rule', rule, gives });
      }
      if (!r.every || (n - 1) % r.every) continue; // from the first clash on, so that no fight is too short for it
      if (rule === 'whirl') {
        const order = [];
        for (let k = 0; k < 4; k++) if (all[k].length > 1 && back(all[k], all[k][0]) && steps) order.push(line(k));
        if (order.length) steps.push({ t: 'rule', rule, order });
        continue;
      }
      const hits = steps && [];
      if (rule === 'quake') { for (const list of pets) for (const x of list) lose(x, rule, r.n, hits); wild((x) => lose(x, rule, r.n, hits)); } else {
        let top = null;
        wild((x) => { if (!top || x.atk > top.atk) top = x; });
        for (const list of pets) for (const x of list) if (!top || x.atk > top.atk) top = x;
        if (top) lose(top, rule, r.n, hits);
      }
      if (steps) steps.push({ t: 'rule', rule, hits });
      falls();
    }
  }

  const many = (board) => { let k = 0; for (const x of pets[board]) if (x.type === 'fire' && x.hp > 0) k++; return k; };
  function relicsAct() {
    for (let seat = 0; seat < 2; seat++) {
      const { lavalamp, jar, rockdrum, whirlshell } = bags[seat], beat = n % BEAT === 0, b = firstIn(pets[0], seat) ? 0 : firstIn(pets[1], seat) ? 1 : -1;
      const fires = lavalamp && b >= 0 ? many(b) : 0, full = jar ? Math.floor(charge[seat] / BEAT) : 0;
      if (fires) hurt('lavalamp', seat, (take) => { for (const x of foes[b]) take(x, lavalamp * fires); });
      if (full) { charge[seat] %= BEAT; hurt('jar', seat, (take) => { let top = null; wild((x) => { if (!top || x.atk > top.atk) top = x; }); if (top) take(top, jar * full); }); }
      if (rockdrum && beat) hurt('rockdrum', seat, (take) => wild((x) => take(x, rockdrum)));
      const dizzy = whirlshell && n % whirlshell === 0 && b >= 0 && alive(foes[b]);
      if (dizzy) { dizzy.ice = true; if (steps) steps.push({ t: 'relic', relic: 'whirlshell', seat, who: [dizzy.u], order: [] }); }
    }
  }
  function hurt(relic, seat, whom) {
    const hits = steps && [];
    whom((x, d) => lose(x, relic, d, hits));
    if (hits?.length) steps.push({ t: 'relic', relic, seat, hits });
    falls();
  }

  /** What whoever still stands does for the partner's first, and Regalgae for itself. */
  function helps() {
    const gives = steps && [];
    for (let seat = 0; seat < 2; seat++) {
      const friend = first(1 - seat), loud = bags[seat].mega || 1;
      if (friend) for (const list of pets) for (const p of list) if (p.seat === seat && (p.can.drum || p.can.mend)) give(p.u, friend, p.can.drum * loud, p.can.mend * loud, gives);
    }
    if (gives?.length) steps.push({ t: 'help', gives });
    wild((x) => { if (!x.can.regrow) return; const own = steps && []; give(x.u, x, 0, x.can.regrow, own); if (steps) steps.push({ t: 'trick', key: 'regrow', by: x.u, gives: own }); });
  }

  /** Nobody waits. Wild ones go first: whoever has beaten a line stays where the others are coming to. */
  function walks() {
    if (together) return;
    for (let b = 0; b < 2; b++) {
      if (!foes[b].length || pets[b].length || !pets[1 - b].length) continue;
      const who = foes[b].splice(0);
      foes[1 - b].push(...who);
      if (steps) steps.push({ t: 'walk', side: 'foes', who: names(who), to: 1 - b, order: [line(3 - b)] });
    }
    for (let b = 0; b < 2; b++) {
      if (!pets[b].length || foes[b].length || !foes[1 - b].length) continue;
      const who = pets[b].splice(0);
      pets[1 - b].unshift(...who);
      if (steps) steps.push({ t: 'walk', side: 'pets', who: names(who), to: 1 - b, order: [line(1 - b)] });
    }
  }

  /** The boss has lost half of its health: it roars, and from now on its rule is stronger. */
  function roar() {
    const now = { angry: true };
    angry = true;
    if (steps) steps.push({ t: 'roar', who: [big.u] });
    if (boss === 'lure') return lure(now);
    if (boss === 'shell') return shells(now);
    const { heal } = RULES[boss];
    if (boss === 'rebirth') risen.fill(false);
    if (heal) big.hp = Math.ceil(whole * heal);
    if (boss === 'eclipse') big.type = RULES.eclipse.type;
    if (steps) steps.push({ t: 'rule', rule: boss, ...now, ...((heal || boss === 'eclipse') && { units: [shown(big)] }) });
  }

  // ---------------------------------------------------------------- the battle

  const over = () => (!pets[0].length && !pets[1].length) || (!foes[0].length && !foes[1].length);
  begin();
  while (!over() && n < LAST) {
    n++;
    if (n > FURY) { const gives = steps && []; wild((x) => give('fury', x, Math.max(2 * (n - FURY), Math.ceil(x.atk / 4)), 0, gives)); if (steps) steps.push({ t: 'gain', key: 'fury', gives }); }
    clash();
    if (over()) break;
    ruler();
    if (over()) break;
    relicsAct();
    if (over()) break;
    helps();
    walks();
    if (boss && !angry && big.hp * 2 <= whole) roar();
  }
  const left = together ? foes[0].slice() : foes[0].concat(foes[1]), won = !left.length;
  if (steps) steps.push({ t: 'end', won });
  return { won, clashes: n, pets, foes: left, steps: steps ?? [] };
}
