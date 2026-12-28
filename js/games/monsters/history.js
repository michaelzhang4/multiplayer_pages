// The past turns of both players, newest first, as pictures and numbers. Opens and closes with one button and stays as it is in between.
// What a move, a monster or a sign in here means is on the same cards as everywhere else.
import { el } from '../../core/dom.js';
import { arenaCard, evolveCard, lastCard, moveCard } from './about.js';
import { ARENAS } from './arenas.js';
import { SIGNS, drawing, drawnLater, gemSVG, isLoaded } from './art.js';
import { GEMS } from './board.js';
import { LAST_FORM, ROSTER, movesOf } from './roster.js';
import { KEYS, chip, deepCard, drawn, pastCard, signsOf, stoodCard } from './signs.js';

const ORDER = [...GEMS, '*'];
const HISTORY_SIGN = '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M3.500 12A8.500 8.500 0 1 0 6.300 5.700M6.500 2V6.200H10.700"/><path d="M12 7.500V12.300L15.300 14.300"/></svg>';

let stays = false; // open in one match, open in the next, where it does not cover anything

/** @param {{ sheet: string, me: 0|1, nameOf: (seat: number) => string, who: (seat: number) => object, tips: object, toneOf: (id: string) => object, onToggle: () => void }} o */
export function createHistory({ sheet, me, nameOf, who, tips, toneOf, onToggle }) {
  const list = el('ol', { class: 'mm-past' });
  const close = el('button', { class: 'mm-history__close', type: 'button', 'aria-label': 'Close', 'data-testid': 'history-close', html: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round"><path d="M6 6L18 18M18 6L6 18"/></svg>', onclick: () => shut() });
  const panel = el('aside', { class: 'mm-history', 'aria-label': 'Past turns', 'data-testid': 'history-panel', hidden: true }, el('header', {}, el('b', {}, 'Past turns'), close), list);
  const button = el('button', { class: 'mm-past-button', type: 'button', 'aria-label': 'Past turns', 'aria-expanded': 'false', title: 'Past turns', 'data-testid': 'history', html: HISTORY_SIGN, onclick: () => toggle(panel.hidden) });
  const rows = new Map(); // number of the turn -> { key, node }
  let log = [], arena = null, now = {}; // `now`: id of a monster -> the form it has at the moment

  function toggle(open) {
    stays = open;
    panel.hidden = !open;
    button.setAttribute('aria-expanded', String(open));
    paint();
    onToggle();
  }

  /** A monster as a small still picture. All of them share one drawing per form, kept in a custom property of the panel. */
  function face(id, form = 0) {
    const name = `--face-${id}-${form}`;
    if (!panel.style.getPropertyValue(name)) {
      if (isLoaded(id, form)) panel.style.setProperty(name, `url("data:image/svg+xml,${encodeURIComponent(drawing(id, form, 'f'))}")`);
      else drawnLater(id, form, () => face(id, form));
    }
    return el('i', { class: 'mm-face', style: { backgroundImage: `var(${name})` } });
  }

  const count = (cls, sign, n) => (n ? el('b', { class: `mm-sum ${cls}` }, n > 0 ? `+${n}` : `−${-n}`, sign && el('i', { html: sign })) : null);
  const COUNTED = { steal: ['is-berry', gemSVG(sheet, 'B')], drain: ['is-drain', SIGNS.drain, -1], rob: ['', SIGNS.drain], charge: ['', SIGNS.charge], swaps: ['', SIGNS.swap], gems: ['', SIGNS.gems], ...Object.fromEntries(ORDER.map((g) => [g, ['', gemSVG(sheet, g)]])) };
  const signOf = (key, n) => { const [cls, sign, k = 1] = COUNTED[key] ?? []; return KEYS.includes(key) ? chip(key, n) : sign ? count(cls, sign, k * n) : el('span', { class: 'mm-chip is-held' }, el('i', { html: SIGNS.snow }), el('b', {}, n)); };
  const sums = (a) => [
    count('is-hurt', '', -(a.dmg ?? 0)), count(a.heal < 0 ? 'is-own' : 'is-heal', SIGNS.heart, a.heal), count('is-block', SIGNS.shield, a.shield),
    ...(a.signs ?? []).map(([key, n]) => tips.set(signOf(key, n), () => pastCard(key, n), { beside: true })),
  ];
  /** `form`: which one it had then. */
  function act(a, seat, form) {
    const name = (...x) => el('span', { class: 'mm-act__name' }, x), row = (cls, about, ...x) => tips.set(el('div', { class: `mm-act ${cls}` }, x, sums(a)), about, { beside: true, tone: a.id && toneOf(a.id).main });
    const { power } = ARENAS[arena];
    if (a.kind === 'power') return row('is-arena', () => arenaCard(arena), el('i', { class: 'mm-act__gem', html: drawn(signsOf(power.four)[0][0], (g) => gemSVG(sheet, g)) }), name(power.name, a.times > 1 && ` ×${a.times}`));
    const alone = (key) => el('i', { class: `mm-act__gem is-${key}`, html: SIGNS[key] });
    if (a.kind === 'ice') return row('is-ice', () => deepCard(who(seat), a.signs?.[0]?.[1] ?? 0), alone('snow'), name('Deep freeze'));
    if (a.kind === 'stand') return row('is-stand', () => stoodCard(who(a.seat), a.heal), alone('stand'), name(el('i', { class: `mm-dot is-${a.seat === me ? 'mine' : 'theirs'}` }), 'Last stand')); // it can be the turn of the other one
    const { names } = ROSTER[a.id], mon = { id: a.id, evolved: form }, about = () => (a.evolved === LAST_FORM ? lastCard : evolveCard)(mon, null, who(seat)); // what comes every turn can still be from the form before
    if (a.kind === 'evolve') return row('is-evolve', about, face(a.id, form - 1), el('i', { class: 'mm-act__to' }), face(a.id, form), name(names[form]));
    if (a.kind === 'every') return row('is-every', about, face(a.id, form), name(names[form]));
    return row(a.k ? 'is-big' : '', () => moveCard(mon, a.k, null, who(seat)), face(a.id, form), name(movesOf(mon)[a.k].name));
  }
  /** Which form a monster had in every act: back from what it is now, through everything it has become. */
  function formsThen() {
    const form = { ...now }, all = new Map();
    for (const t of [...log].reverse()) for (const a of [...t.acts].reverse()) {
      if (!a.id) continue; // the arena, or something that happened by itself
      all.set(a, a.kind === 'fire' ? a.evolved ?? 0 : a.kind === 'evolve' ? a.evolved : form[a.id] ?? a.evolved);
      if (a.kind === 'evolve') form[a.id] = a.evolved - 1;
    }
    return all;
  }
  const turn = (t, forms) => el('li', { class: `mm-turn-of is-${t.seat === me ? 'mine' : 'theirs'}`, 'data-turn-n': t.n },
    el('header', {}, el('b', { class: 'mm-turn-of__n' }, t.n), el('span', { class: 'mm-turn-of__who' }, nameOf(t.seat)), t.burn && el('b', { class: 'mm-sum is-own' }, `−${t.burn}`, el('i', { html: SIGNS.flame })), t.heat && tips.set(signOf('hot', t.heat), () => pastCard('heat', t.heat), { beside: true }), t.zap && tips.set(count('is-hurt', SIGNS.zaps, -t.zap), () => pastCard('zap', t.zap), { beside: true }), t.ticks && tips.set(el('span', { class: 'mm-given' }, el('i', { class: `mm-dot is-${t.seat === me ? 'theirs' : 'mine'}` }), count('', SIGNS.ticks, t.ticks)), () => pastCard('given', t.ticks), { beside: true }), t.fed && el('b', { class: 'mm-sum is-heal' }, `+${t.fed}`, el('i', { html: SIGNS.heart }))),
    el('div', { class: 'mm-turn-of__gems' }, ORDER.filter((g) => t.gems[g]).map((g) => el('span', { 'data-gem': g }, el('i', { html: gemSVG(sheet, g) }), t.gems[g]))),
    t.acts.map((a) => act(a, t.seat, forms.get(a))));

  function paint() {
    if (panel.hidden) return;
    const names = `${nameOf(0)}\n${nameOf(1)}`, wanted = new Set(log.map((t) => t.n)), forms = formsThen();
    for (const [n, row] of rows) if (!wanted.has(n)) { row.node.remove(); rows.delete(n); }
    let before = null;
    for (const t of log) { // oldest first, so that every new one goes to the top
      const key = JSON.stringify([t, t.acts.map((a) => forms.get(a))]) + names, row = rows.get(t.n);
      if (row?.key !== key) { const node = turn(t, forms); if (row) row.node.replaceWith(node); else if (before) before.before(node); else list.append(node); rows.set(t.n, { key, node }); }
      before = rows.get(t.n).node;
    }
  }

  const shut = () => { toggle(false); button.focus({ preventScroll: true }); };
  if (stays && innerWidth >= 1100) toggle(true);
  return { button, panel, shut, /** `teams`: the monsters of both players as they are now. */ set(next, place, teams) { log = next; arena = place; now = Object.fromEntries(teams.flat().map((mon) => [mon.id, mon.evolved])); paint(); } };
}
