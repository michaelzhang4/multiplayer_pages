// The past turns of both players, newest first, as pictures and numbers. Opens and closes with one button and stays as it is in between.
// What a move, a monster or a sign in here means is on the same cards as everywhere else.
import { el } from '../../core/dom.js';
import { arenaCard, evolveCard, moveCard, redeemCard } from './about.js';
import { ARENAS } from './arenas.js';
import { SIGNS, formsOf, gemSVG, isLoaded, loadMonster } from './art.js';
import { GEMS } from './board.js';
import { RACES, goalOf } from './races.js';
import { EVOLVE_COST } from './logic.js';
import { ROSTER } from './roster.js';
import { KEYS, chip, drawn, pastCard, signsOf } from './signs.js';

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
  let log = [], arena = null;

  function toggle(open) {
    stays = open;
    panel.hidden = !open;
    button.setAttribute('aria-expanded', String(open));
    paint();
    onToggle();
  }

  /** A monster as a small still picture. All of them share one drawing per form, kept in a custom property of the panel. */
  function face(id, evolved) {
    const form = evolved ? 'evolved' : 'base', name = `--face-${id}-${form}`;
    if (!panel.style.getPropertyValue(name)) {
      if (isLoaded(id)) panel.style.setProperty(name, `url("data:image/svg+xml,${encodeURIComponent(formsOf(id)[form]('f'))}")`);
      else loadMonster(id).then(() => { if (isLoaded(id)) face(id, evolved); });
    }
    return el('i', { class: 'mm-face', style: { backgroundImage: `var(${name})` } });
  }

  const count = (cls, sign, n) => (n ? el('b', { class: `mm-sum ${cls}` }, n > 0 ? `+${n}` : `−${-n}`, sign && el('i', { html: sign })) : null);
  const COUNTED = { steal: ['is-berry', gemSVG(sheet, 'B')], drain: ['is-drain', SIGNS.drain, -1], charge: ['', SIGNS.charge], paint: ['', gemSVG(sheet, '*')] };
  const signOf = (key, n) => { const [cls, sign, k = 1] = COUNTED[key] ?? []; return KEYS.includes(key) ? chip(key, n) : sign ? count(cls, sign, k * n) : el('span', { class: 'mm-chip is-held' }, el('i', { html: SIGNS.snow }), el('b', {}, n)); };
  const sums = (a) => [
    count('is-hurt', '', -(a.dmg ?? 0)), count(a.heal < 0 ? 'is-own' : 'is-heal', SIGNS.heart, a.heal), count('is-block', SIGNS.shield, a.shield),
    ...(a.signs ?? []).map(([key, n]) => tips.set(signOf(key, n), () => pastCard(key, n), { beside: true })),
  ];
  function act(a, seat) {
    const name = (...x) => el('span', { class: 'mm-act__name' }, x), row = (cls, about, ...x) => tips.set(el('div', { class: `mm-act ${cls}` }, x, sums(a)), about, { beside: true, tone: a.id && toneOf(a.id).main });
    const { name: place, race, reward } = ARENAS[arena], sign = (key) => el('i', { class: 'mm-act__gem', html: drawn(key, (g) => gemSVG(sheet, g)) });
    if (a.kind === 'match') return row('is-arena', () => arenaCard(arena), sign(signsOf(reward)[0][0]), name(place));
    if (a.kind === 'won') return row('is-arena is-won', () => arenaCard(arena), sign(RACES[race.by].sign), name(goalOf(race)));
    if (a.kind === 'redeem') return row('is-arena', () => redeemCard(arena, null, who(seat)), face(a.id, true), name(el('i', { class: 'mm-act__gem', html: gemSVG(sheet, 'B') }), EVOLVE_COST));
    const { names, moves } = ROSTER[a.id], mon = { id: a.id, evolved: a.kind === 'evolve' || !!a.evolved };
    if (a.kind === 'evolve') return row('is-evolve', () => evolveCard(mon, null, who(seat)), face(a.id, false), el('i', { class: 'mm-act__to' }), face(a.id, true), name(names[1]));
    return row(a.k ? 'is-big' : '', () => moveCard(mon, a.k, null, who(seat)), face(a.id, a.evolved), name(moves[a.k].name));
  }
  const turn = (t) => el('li', { class: `mm-turn-of is-${t.seat === me ? 'mine' : 'theirs'}`, 'data-turn-n': t.n },
    el('header', {}, el('b', { class: 'mm-turn-of__n' }, t.n), el('span', { class: 'mm-turn-of__who' }, nameOf(t.seat)), t.burn && el('b', { class: 'mm-sum is-own' }, `−${t.burn}`, el('i', { html: SIGNS.flame }))),
    el('div', { class: 'mm-turn-of__gems' }, ORDER.filter((g) => t.gems[g]).map((g) => el('span', { 'data-gem': g }, el('i', { html: gemSVG(sheet, g) }), t.gems[g]))),
    t.acts.map((a) => act(a, t.seat)));

  function paint() {
    if (panel.hidden) return;
    const names = `${nameOf(0)}\n${nameOf(1)}`, wanted = new Set(log.map((t) => t.n));
    for (const [n, row] of rows) if (!wanted.has(n)) { row.node.remove(); rows.delete(n); }
    let before = null;
    for (const t of log) { // oldest first, so that every new one goes to the top
      const key = JSON.stringify(t) + names, row = rows.get(t.n);
      if (row?.key !== key) { const node = turn(t); if (row) row.node.replaceWith(node); else if (before) before.before(node); else list.append(node); rows.set(t.n, { key, node }); }
      before = rows.get(t.n).node;
    }
  }

  const shut = () => { toggle(false); button.focus({ preventScroll: true }); };
  if (stays && innerWidth >= 1100) toggle(true);
  return { button, panel, shut, set(next, place) { log = next; arena = place; paint(); } };
}
