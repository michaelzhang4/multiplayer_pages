// What stands around the strip: the run and the shared health on top, the enemy, the relics, my monsters with their moves, and my partner's.
import { el, render } from '../../core/dom.js';
import { RELIC_ART, SIGNS, STAGE_SVG, monster } from './art.js';
import { lengthOf, moveOf } from './beats.js';
import { BOSS, CAMP, foeAt } from './logic.js';
import { promise } from './moment.js';
import { ENEMIES } from './roster.js';
import { enemyCard, enemyName, healthCard, monsterCard, monsterName, moveCard, relicCard, shortOf, stopCard, traitOf } from './words.js';

const sign = (name, cls = '') => el('i', { class: `eb-ic ${cls}`, html: SIGNS[name] });
const button = (cls, testid, props, ...inner) => el('button', { type: 'button', class: cls, 'data-testid': testid, ...props }, ...inner);

/** Health as a bar with its number, and what will be left of it. */
function gauge(cls) {
  const now = el('b'), then = el('span', { class: 'eb-then' }), left = el('i', { class: 'eb-bar__left' }), lost = el('i', { class: 'eb-bar__lost' });
  return {
    text: el('span', { class: `eb-num ${cls}` }, now, then), bar: el('span', { class: 'eb-bar', 'aria-hidden': 'true' }, lost, left),
    set(value, after, max) {
      now.textContent = String(value);
      render(then, after === value ? null : [sign('next'), el('b', {}, String(after))]);
      left.style.width = `${(100 * Math.min(value, after)) / max}%`; lost.style.width = `${(100 * value) / max}%`;
    },
  };
}

// ---------------------------------------------------------------- the run

export function createTop({ tips }) {
  let s = null;
  const stops = Array.from({ length: BOSS + 1 }, (_, i) => tips.set(button('eb-stop', `stop-${i}`), () => stopCard(i, s.path, (stop) => foeAt(s, stop))));
  const life = gauge('eb-life'), health = tips.set(button('eb-health', 'health', {}, sign('heart'), life.text, life.bar), () => healthCard(s.health, s.max));
  const node = el('header', { class: 'eb-top' }, el('div', { class: 'eb-run', role: 'group', 'aria-label': 'The run' }, stops), health);
  let key = '';
  return {
    node,
    draw(state, { stop = state.stop, won = false } = {}) {
      s = state;
      const next = `${s.path}/${stop}/${won}`;
      if (next === key) return;
      key = next;
      stops.forEach((n, i) => {
        const done = i < stop || won, foe = i === CAMP ? null : foeAt(s, i);
        n.dataset.at = done ? 'done' : i === stop ? 'here' : 'next';
        n.classList.toggle('is-boss', i === BOSS);
        if (i === stop && !won) n.setAttribute('aria-current', 'step'); else n.removeAttribute('aria-current');
        n.setAttribute('aria-label', `${foe ? enemyName(foe) : 'Camp'}${done ? ', done' : i === stop ? ', now' : ''}`);
        render(n, el('span', { class: 'eb-medal' }, foe ? monster(...ENEMIES[foe].look, { face: true }) : sign('tent')), done && sign('tick', 'eb-done'), i === BOSS && sign('crown', 'eb-crown'));
      });
    },
    life(value, after = value) { life.set(value, after, s.max); health.setAttribute('aria-label', `Health ${value} of ${s.max}${after === value ? '' : `, ${after} after this round`}`); },
    hurt(pace) { pace.run(health, [{ transform: 'none' }, { transform: 'translateX(-5px)' }, { transform: 'translateX(5px)' }, { transform: 'none' }], { duration: 300 }); health.classList.remove('is-hurt'); void health.offsetWidth; health.classList.add('is-hurt'); },
  };
}

// ---------------------------------------------------------------- the enemy

export function createFoe({ tips, pace }) {
  let foe = '';
  const holder = tips.set(button('eb-foe__who', 'enemy'), () => (foe ? enemyCard(foe) : null)), title = el('h2'), hp = gauge('eb-hp'), trait = el('p', { class: 'eb-trait' }), pop = el('b', { class: 'eb-pop', 'aria-hidden': 'true' });
  const node = el('section', { class: 'eb-foe', 'data-testid': 'foe' }, el('div', { class: 'eb-foe__stage', html: STAGE_SVG, 'aria-hidden': 'true' }), holder, pop, el('div', { class: 'eb-foe__info' }, el('div', { class: 'eb-foe__name' }, title, hp.text), hp.bar, trait));
  const flash = (n, cls) => { n.classList.remove(cls); void n.offsetWidth; n.classList.add(cls); };
  return {
    node,
    draw(id) {
      if (id === foe) return;
      foe = id;
      const e = ENEMIES[foe];
      node.classList.toggle('is-boss', !!e.boss);
      render(holder, monster(...e.look));
      holder.setAttribute('aria-label', enemyName(foe));
      title.textContent = enemyName(foe);
      trait.textContent = traitOf(foe);
      node.classList.remove('is-down');
    },
    life(value, after = value) { hp.set(value, after, ENEMIES[foe].hp); },
    /** `how` says what of its own nature has changed the hit. */
    hurt(n, how) {
      pop.textContent = how.includes('feast') ? '+' : `−${n}`;
      pop.classList.toggle('is-none', !n);
      flash(pop, 'is-on');
      if (how.length) flash(trait, 'is-on');
      if (n) pace.run(holder, [{ transform: 'none' }, { transform: 'translateX(5%) rotate(3deg)' }, { transform: 'translateX(-4%) rotate(-2deg)' }, { transform: 'none' }], { duration: 340 });
    },
    trait() { flash(trait, 'is-on'); },
    strike() { pace.run(holder, [{ transform: 'none' }, { transform: 'translateY(5%) scale(1.14)' }, { transform: 'none' }], { duration: 420 }); },
    fall() { node.classList.add('is-down'); },
    rise() { node.classList.remove('is-down'); pop.classList.remove('is-on'); },
  };
}

// ---------------------------------------------------------------- relics

export function createShelf({ tips, pace }) {
  const pieces = new Map(), node = el('div', { class: 'eb-shelf', role: 'group', 'aria-label': 'Relics', hidden: true });
  const note = el('span', { class: 'eb-shelf__note', 'aria-hidden': 'true' });
  let key = '';
  return {
    node,
    draw(relics) {
      const next = relics.map((r) => r.id).join();
      node.hidden = !next;
      if (next === key) return;
      key = next;
      pieces.clear();
      for (const { id } of relics) pieces.set(id, tips.set(button('eb-relic', `relic-${id}`, { 'aria-label': relicCard(id).title, html: RELIC_ART[id] }), () => relicCard(id)));
      render(node, [...pieces.values()], note);
    },
    /** A relic acts: it hops, and says what it does. */
    pop(id, text) {
      const piece = pieces.get(id);
      if (!piece) return;
      note.textContent = `${relicCard(id).title}: ${text}`;
      note.classList.remove('is-on'); piece.classList.remove('is-on'); void note.offsetWidth; note.classList.add('is-on'); piece.classList.add('is-on');
      pace.run(piece, [{ transform: 'none' }, { transform: 'translateY(-22%) scale(1.25)' }, { transform: 'none' }], { duration: 420 });
    },
    hush() { note.classList.remove('is-on'); for (const p of pieces.values()) p.classList.remove('is-on'); },
  };
}

// ---------------------------------------------------------------- monsters

/** The number and the signs of a move, as on the strip. */
const power = (mon, k) => { const { mv, signs } = promise(mon, k); return el('span', { class: 'eb-power' }, (mv.dmg || mv.late) && el('b', {}, mv.late ? `${mv.late}×` : mv.times ? `${mv.dmg}×${mv.times}` : String(mv.dmg)), mv.late && el('small', {}, 'beat'), signs.map(([s, text]) => el('span', { class: 'eb-power__sign' }, sign(s), text))); };
/** How many beats it takes, the last one filled: there it lands. */
const pips = (len) => el('span', { class: 'eb-pips', 'aria-hidden': 'true' }, Array.from({ length: len }, () => el('i')));

/** My monsters: each with its two moves. */
export function createHand({ tips, seat, name, onMove }) {
  const node = el('section', { class: 'eb-hand', 'aria-label': 'Your monsters' });
  let team = [], cards = [], key = '';
  return {
    node,
    draw(mons, { row = [], held = null, live = false } = {}) {
      const next = mons.map((m) => `${m.id}${m.evolved ? '+' : ''}${m.tired ? '-' : ''}`).join();
      team = mons;
      if (next !== key) {
        key = next;
        cards = mons.map((mon, m) => {
          const who = tips.set(button('eb-who', `mon-${seat}-${m}`, { 'aria-label': monsterName(mon) }, monster(mon.id, mon.evolved, { face: true }), el('span', { class: 'eb-who__name' }, monsterName(mon)), mon.tired && el('span', { class: 'eb-tired' }, sign('moon'), el('span', {}, 'tired'))), () => monsterCard(team[m], { me: true }, name(1 - seat)));
          const moves = [0, 1].map((k) => {
            const mv = moveOf(mon, k), n = button(`eb-move ${k ? 'is-big' : ''}`, `move-${m}-${k}`, { 'data-m': m, 'data-k': k }, el('span', { class: 'eb-move__name' }, mv.name), power(mon, k), el('span', { class: 'eb-move__text' }, shortOf(mv)), pips(lengthOf(mon, k)), el('span', { class: 'eb-move__at' }));
            onMove(n, m, k);
            return tips.set(n, () => moveCard(team[m], k, { me: true }, name(1 - seat)));
          });
          return { node: el('article', { class: 'eb-card', 'data-tired': mon.tired ? '1' : '' }, who, moves), moves };
        });
        node.style.setProperty('--n', mons.length);
        node.dataset.n = mons.length;
        render(node, cards.map((c) => c.node));
      }
      cards.forEach((c, m) => c.moves.forEach((n, k) => {
        const mon = mons[m], at = row.find((x) => x.m === m && x.k === k)?.at ?? 0, off = k === 1 && mon.tired, mv = moveOf(mon, k);
        n.setAttribute('aria-pressed', String(held?.m === m && held.k === k));
        if (off || !live) n.setAttribute('aria-disabled', 'true'); else n.removeAttribute('aria-disabled');
        n.dataset.off = off ? '1' : ''; n.dataset.laid = at ? '1' : '';
        n.lastElementChild.textContent = at ? `on ${at}` : '';
        n.setAttribute('aria-label', `${mv.name}, ${lengthOf(mon, k)} beats${at ? `, lands on beat ${at}` : ''}${off ? ', tired' : ''}`);
      }));
    },
    wake(m, pace) { const c = cards[m]; if (!c) return; c.node.classList.remove('is-on'); void c.node.offsetWidth; c.node.classList.add('is-on'); pace.run(c.node.firstElementChild, [{ transform: 'none' }, { transform: 'translateY(-10%) scale(1.06)' }, { transform: 'none' }], { duration: 360 }); },
  };
}

/** My partner's monsters, smaller, and whether they are ready. */
export function createMate({ tips, seat, name }) {
  const list = el('div', { class: 'eb-mate__list' }), title = el('span', { class: 'eb-mate__name' }), state = el('span', { class: 'eb-mate__state', 'data-testid': 'partner-state' });
  const node = el('section', { class: 'eb-mate', 'data-testid': 'mate' }, el('div', { class: 'eb-mate__head' }, title, state), list);
  let team = [], tiles = [], key = '', said = '';
  return {
    node,
    draw(mons, { ready, busy }) {
      const next = mons.map((m) => `${m.id}${m.evolved ? '+' : ''}${m.tired ? '-' : ''}`).join();
      team = mons;
      title.textContent = name(seat);
      const text = `${ready}/${busy}`;
      if (said !== text) { said = text; node.dataset.ready = ready ? '1' : ''; render(state, ready && sign('tick'), ready ? 'Ready' : busy); }
      if (next === key) return;
      key = next;
      tiles = mons.map((mon, m) => tips.set(button('eb-tile', `mon-${seat}-${m}`, { 'aria-label': monsterName(mon), 'data-tired': mon.tired ? '1' : '' }, monster(mon.id, mon.evolved, { face: true }), el('span', { class: 'eb-tile__name' }, monsterName(mon)),
        [0, 1].map((k) => el('span', { class: 'eb-tile__move', 'data-off': k && mon.tired ? '1' : '' }, pips(lengthOf(mon, k)), power(mon, k))), mon.tired && sign('moon', 'eb-tile__moon')), () => monsterCard(team[m], { name: name(seat) }, 'you')));
      node.style.setProperty('--n', mons.length);
      render(list, tiles);
    },
    wake(m, pace) { const t = tiles[m]; if (t) pace.run(t.firstElementChild, [{ transform: 'none' }, { transform: 'translateY(-14%) scale(1.12)' }, { transform: 'none' }], { duration: 360 }); },
  };
}
