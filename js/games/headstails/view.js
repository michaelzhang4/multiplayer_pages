// Heads and Tails on screen: a small theatre. The opponent stands above, our four animals below, and every animal belongs to both players.
// On every animal the left half is the head and says when, the right half is the tail and says what.
// This file builds the page, keeps it in step with the state and takes clicks. What a fight looks like is in play.js.
import { el, render } from '../../core/dom.js';
import { animalSVG } from '../_animals/animals.js';
import { HALF, TEAM, strength } from './fight.js';
import { createFx } from './fx.js';
import { HEADS, MOST, TAILS } from './halves.js';
import { HEALTH, HEARTS, STOPS, isBoss, priceOf, reduce, teamOf } from './logic.js';
import { createPace } from './pace.js';
import { createPlayback } from './play.js';
import { sign } from './signs.js';
import { abilityWords, beastArt, createHalf, createStage, icon, signsOf } from './stage.js';
import { vetted } from './vet.js';
import { NAMES, attackText, cardOf, fits, foeWhat, foeWhen, outcomeText, shortOf, textsOf, upgrade } from './words.js';

const BENCH = 4, SLIP = 8; // a finger or mouse that moves further than this drags
const KIND = ['head', 'tail'], KINDS = ['heads', 'tails'];

export function mount(root, api) {
  const me = api.seat, other = api.other;
  const calm = matchMedia('(prefers-reduced-motion: reduce)'), pace = createPace(calm);
  const nameOf = (seat) => api.players?.[seat]?.name || `Player ${seat + 1}`;

  let real = null;      // the last state, vetted
  let sent = [];        // what I have done and the host has not confirmed yet
  let playing = null;   // the fight on the screen, while it is being played
  let seen = 0;         // the number of the last fight that has been shown
  let held = null;      // one of my halves, picked up: the next one changes places with it
  let asked = null;     // somebody else's piece I have tapped, to read it
  let pointed = null, focused = null; // what the mouse is on, what the keyboard is on
  let drag = null, dragged = false;
  let dead = false, ended = false;
  // What can be pressed stays where it is as long as it says the same: a click is lost if its button is replaced before the mouse lets go,
  // and my partner may do something at any moment. So each of these parts remembers what it was drawn from.
  let runKey = '', zoneKey = '', beastKey = '';

  const back = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), front = el('div', { class: 'ht-fx', 'aria-hidden': 'true' });
  back.setAttribute('class', 'ht-wires');
  back.setAttribute('aria-hidden', 'true');
  const stage = createStage({ partner: () => nameOf(other), clearWires: () => fx.clearWires() });
  const { beast, us, them, rounds, strip, animals } = stage;
  const stops = el('ol', { class: 'ht-stops' }), hearts = el('div', { class: 'ht-hearts', role: 'img' }), zone = el('section', { class: 'ht-zone' });
  const benches = [0, 1].map((part) => el('div', { class: `ht-bench is-${KIND[part]}`, 'data-testid': `bench-${KINDS[part]}` }, Array.from({ length: BENCH }, () => el('div', { class: 'ht-place' }))));
  const players = [0, 1].map((part) => el('div', { class: `ht-player is-${KIND[part]}` }));
  const buttons = el('div', { class: 'ht-buttons' });
  const frame = el('div', { class: 'ht-frame', 'data-kind': 'plan' },
    el('header', { class: 'ht-run' }, stops, hearts),
    el('div', { class: 'ht-set', 'aria-hidden': 'true' }, el('i', { class: 'ht-curtain is-left' }), el('i', { class: 'ht-curtain is-right' }), el('i', { class: 'ht-valance' }), el('i', { class: 'ht-floor' })),
    back, zone, stage.mid, stage.team, strip.node,
    el('footer', { class: 'ht-hand' }, benches[0], el('div', { class: 'ht-controls' }, players[0], buttons, players[1]), benches[1]), front);
  const wrap = el('div', { class: 'g-headstails ht', 'data-testid': 'headstails' }, frame);
  const fx = createFx({ wrap: frame, back, front, pace, rows: () => getComputedStyle(frame).getPropertyValue('--rows').trim() === '1' });
  const play = createPlayback({ stage, fx, pace, sound: (name) => api.sound(name) });

  // ---------------------------------------------------------------- what the screen is about

  const put = (list, i, v) => list.map((x, k) => (k === i ? v : x));
  /** My own actions show at once; the host confirms them a moment later. */
  function ahead(s, a) {
    if (a.type === 'swap') return reduce(s, a, { seat: me });
    if (a.type === 'vote' && s.phase === 'choose' && s.votes[other] !== a.k) return { ...s, votes: put(s.votes, me, a.k) };
    if (a.type === 'ready' && ['plan', 'half', 'reward'].includes(s.phase) && !s.ready[other]) return { ...s, ready: put(s.ready, me, a.on) };
    return s;
  }
  const now = () => sent.reduce(ahead, real);
  const partOfSeat = (s, seat) => (seat === s.heads ? 0 : 1);
  const mine = (s) => partOfSeat(s, me);
  const arranging = (s) => !playing && (s.phase === 'plan' || s.phase === 'half');
  function act(a) { sent.push(a); api.dispatch(a); if (sent.includes(a)) paint(); }

  // ---------------------------------------------------------------- texts on demand

  const abouts = new WeakMap(); // element → () => { title, lines } for the line under the stage
  const explain = (node, about) => { abouts.set(node, about); return node; };
  const aboutAt = (target) => { for (let n = target; n && n !== wrap; n = n.parentElement) if (abouts.has(n)) return abouts.get(n); return null; };
  function halfCard(part, id, lv, note) {
    const card = cardOf(part, id, lv);
    return { title: card.title, lines: note ? [...card.lines, note] : card.lines, part, id };
  }
  const levelOf = (s, part, id) => s.own[part].find((h) => h.id === id)?.lv ?? 1;
  function foeCard(foe, title) {
    const words = (x) => (x.head && x.tail ? `${foeWhen(x.head)}: ${foeWhat(x)}.` : x.head ? `${foeWhen(x.head)}: only ${nameOf(other)} can read what.` : x.tail ? `${foeWhat(x)}. Only ${nameOf(other)} can read when.` : '');
    return { title, lines: [`${foe.hp} health.`, attackText(foe), ...foe.abilities.map(words), foe.later ? `From round ${HALF + 1}: ${words(foe.later)}` : ''].filter(Boolean) };
  }
  function standing(s) { // what the line says when nobody asks for anything
    if (s.phase === 'choose') return { title: `Stop ${s.stop + 1} of ${STOPS}`, lines: ['Who comes next?'] };
    if (s.phase === 'half') return { title: 'Half-time', lines: ['It has grown a second head and a second tail.', s.swapped[me] ? '' : 'One exchange for each of you.'].filter(Boolean) };
    if (s.fight?.now.over && (s.phase !== 'plan' || s.tries)) return { title: s.fight.now.over.won ? 'Won' : 'Lost', lines: [outcomeText(s.fight.now.over, s.fight.now)] };
    return { title: isBoss(s.stop) ? 'The boss' : `Stop ${s.stop + 1} of ${STOPS}`, lines: [attackText(s.foe)] };
  }
  function paintLine() {
    if (playing || !real) return;
    const s = now(), about = pointed ?? focused ?? (held && (() => halfCard(mine(s), held, levelOf(s, mine(s), held)))) ?? asked;
    const card = about?.() ?? standing(s);
    strip.info(card);
    paintLinks(s, card);
  }

  // ---------------------------------------------------------------- the run

  function paintRun(s) {
    const key = JSON.stringify([s.stop, s.phase === 'reward', s.won, s.hearts, s.boss.abilities[0]]);
    if (key === runKey) return;
    runKey = key;
    render(stops, Array.from({ length: STOPS }, (_, i) => {
      const state = s.won || i < s.stop || (i === s.stop && s.phase === 'reward') ? 'done' : i === s.stop ? 'now' : 'next', label = isBoss(i) ? 'The boss' : `Stop ${i + 1}`;
      const inside = isBoss(i) ? el('button', { type: 'button', class: 'ht-boss', 'data-testid': 'boss', 'aria-label': 'The boss', onclick: () => ask(() => foeCard(real.boss, 'The boss')) }, icon('crown'), beastArt(s.boss.abilities[0])) : state === 'done' ? icon('check') : `${i + 1}`;
      if (isBoss(i)) explain(inside, () => foeCard(real.boss, 'The boss'));
      return el('li', { class: `ht-stop${isBoss(i) ? ' is-boss' : ''}`, 'data-state': state, 'data-testid': `stop-${i + 1}`, 'aria-current': state === 'now' ? 'step' : null, 'aria-label': `${label}${state === 'done' ? ', beaten' : ''}` }, inside);
    }));
    render(hearts, Array.from({ length: HEARTS }, (_, i) => el('i', { class: i < s.hearts ? 'is-full' : 'is-gone', html: sign('heart') })));
    hearts.setAttribute('aria-label', `${s.hearts} of ${HEARTS} hearts`);
  }

  // ---------------------------------------------------------------- the opponent, two to choose from, or the offer

  function rival(s, foe, k) {
    const x = foe.abilities[0];
    return explain(el('button', { type: 'button', class: 'ht-rival', 'data-testid': `rival-${k + 1}`, onclick: () => act({ type: 'vote', k }) },
      beastArt(x), el('span', { class: 'ht-facts' }, el('span', { class: 'ht-health', html: sign('heart') }, el('b', {}, `${foe.hp}`)), el('span', { class: 'ht-attack' }, icon('attack'), el('b', {}, `${foe.attack}`), foe.times > 1 && el('span', {}, `×${foe.times}`))),
      el('span', { class: 'ht-b-when' }, abilityWords(0, x, nameOf(other))), el('span', { class: 'ht-b-what' }, abilityWords(1, x, nameOf(other))),
      el('span', { class: 'ht-votes' })), () => foeCard(foe, 'Opponent'));
  }
  function paintVotes(s) {
    [...zone.querySelectorAll('.ht-rival')].forEach((node, k) => {
      node.setAttribute('aria-pressed', `${s.votes[me] === k}`);
      render(node.querySelector('.ht-votes'), [0, 1].filter((seat) => s.votes[seat] === k).map((seat) => el('span', { class: 'ht-tag', style: { '--who': `var(--p${seat})` } }, nameOf(seat))));
    });
  }

  function offerCard(s, o, k) {
    const part = mine(s), at = s.own[part].find((h) => h.id === o.id), price = priceOf(part, o.id), full = at && at.lv >= MOST, dear = price > s.coins[part];
    const art = el('span', { class: 'ht-art', html: animalSVG(part === 0 ? o.id : null, part === 1 ? o.id : null, { owners: [s.heads, 1 - s.heads] }) });
    const card = el('div', { class: `ht-offer is-${KIND[part]}${o.sold ? ' is-sold' : ''}`, 'data-testid': `offer-${k + 1}`, onclick: () => ask(about) }, art,
      el('span', { class: 'ht-say' }, el('span', { class: 'ht-signs' }, signsOf(part, o.id)), el('b', { class: 'ht-name' }, NAMES[o.id]), el('span', { class: 'ht-text' }, at && !o.sold ? upgrade(part, o.id, at.lv) : shortOf(part, o.id, at?.lv ?? 1))),
      el('button', { type: 'button', class: 'ht-buy', 'data-testid': `buy-${k + 1}`, disabled: o.sold || full || dear, 'aria-label': `Buy ${NAMES[o.id]} for ${price} coins`, onclick: () => act({ type: 'buy', k }) }, o.sold ? icon('check') : [icon('coin'), `${price}`]));
    const about = () => halfCard(part, o.id, Math.min(MOST, (at?.lv ?? 0) + (o.sold ? 0 : 1)) || 1);
    return explain(card, about);
  }

  function paintZone(s) {
    const kind = s.phase === 'choose' ? 'choose' : s.phase === 'reward' ? 'shop' : 'beast';
    frame.dataset.zone = kind;
    if (kind !== 'beast') {
      beastKey = '';
      const part = mine(s), key = JSON.stringify(kind === 'choose' ? s.foes : [s.stop, s.offer, s.coins[part], s.own[part]]);
      if (key !== zoneKey) {
        zoneKey = key;
        render(zone, kind === 'choose' ? el('div', { class: 'ht-rivals' }, s.foes.map((f, k) => rival(s, f, k))) : el('div', { class: 'ht-offers', 'data-testid': 'shop' }, s.offer.map((o, k) => offerCard(s, o, k))));
      }
      if (kind === 'choose') paintVotes(s);
      return;
    }
    zoneKey = '';
    const fight = s.phase === 'plan' ? null : s.fight, foe = s.phase === 'over' ? s.fight.foe : s.foe;
    const key = JSON.stringify([foe, fight?.n ?? 0, s.phase]);
    if (beast.node.parentElement !== zone) render(zone, beast.node);
    if (key === beastKey) return;
    beastKey = key;
    beast.set(foe, foe.abilities, fight?.now.foe.rage ?? 0);
    them.set(fight ? fight.now.foe : { hp: foe.hp, max: foe.hp, shield: 0 });
    us.set(fight ? { hp: fight.now.hp, max: fight.now.max, shield: fight.now.shield } : { hp: HEALTH, max: HEALTH, shield: 0 });
    rounds.set(fight?.now.round ?? 0);
    if (s.phase === 'over' && s.won) beast.node.classList.add('is-down');
  }

  const theirs = () => foeCard(real.phase === 'over' ? real.fight.foe : real.foe, isBoss(real.stop) ? 'The boss' : 'Opponent');
  explain(beast.node, theirs).addEventListener('click', () => { if (!playing) ask(theirs); });

  // ---------------------------------------------------------------- the team and the benches

  const halves = [new Map(), new Map()];
  let drawnFor = null; // who owned the heads when the halves were drawn: their borders have the colours of the two players
  function halfOf(s, part, id) {
    if (drawnFor !== s.heads) { drawnFor = s.heads; for (const list of halves) list.clear(); }
    let h = halves[part].get(id);
    if (!h) {
      h = createHalf(part, id, [s.heads, 1 - s.heads], tap);
      explain(h.node, () => { const t = now(); return halfCard(part, id, levelOf(t, part, id)); });
      halves[part].set(id, h);
    }
    return h;
  }

  function paintTeam(s, move) {
    const before = new Map(), had = document.activeElement, team = teamOf(s.own), part = mine(s), may = arranging(s);
    if (move) for (const list of halves) for (const h of list.values()) if (h.node.isConnected) before.set(h, [h.node.parentElement, h.node.getBoundingClientRect()]);
    for (const p of [0, 1]) {
      s.own[p].slice(0, TEAM + BENCH).forEach(({ id, lv }, i) => {
        const h = halfOf(s, p, id), card = cardOf(p, id, lv), place = i < TEAM ? null : benches[p].children[i - TEAM];
        if (place) { if (h.node.parentElement !== place) render(place, h.node); } else animals[i].put(h);
        const short = place ? shortOf(p, id, lv) : textsOf(team[i])[p === 0 ? 'when' : 'what'];
        h.set(short, `${NAMES[id]}, ${KIND[p]}${place ? ' on the bench' : ` of number ${i + 1}`}. ${card.lines.join(' ')}`, lv);
        h.node.classList.toggle('is-mine', p === part);
        h.node.classList.toggle('is-still', p !== part || !may);
        const seat = p === 0 ? s.heads : 1 - s.heads;
        h.node.classList.toggle('is-swapped', s.phase === 'half' && !!s.swapped[seat]?.includes(i));
        if (p === part && may) h.node.setAttribute('aria-pressed', `${held === id}`); else h.node.removeAttribute('aria-pressed');
      });
    }
    for (const b of benches) for (const place of b.children) place.classList.toggle('is-empty', !place.childElementCount);
    const last = s.fight && (s.phase !== 'plan' || s.tries) && s.phase !== 'choose' ? s.fight : null;
    animals.forEach((a, i) => { const t = last?.team[i]; a.tally(t && t.head === team[i].head && t.tail === team[i].tail ? last.now.tally[i] : null); });
    if (had && wrap.contains(had) && document.activeElement !== had) had.focus({ preventScroll: true });
    return () => {
      for (const [h, [from, a]] of before) {
        if (h.node.parentElement === from) continue;
        const b = h.node.getBoundingClientRect();
        pace.run(h.node, [{ translate: `${a.left + a.width / 2 - b.left - b.width / 2}px ${a.top + a.height / 2 - b.top - b.height / 2}px`, zIndex: 5 }, { translate: '0 0', zIndex: 5 }], { duration: 260, easing: 'cubic-bezier(.2,.8,.2,1)' });
      }
    };
  }

  /** While you plan, thin wires show whom each tail can wake. Those of the piece you look at are bright. */
  function paintLinks(s, card) {
    fx.clearWires();
    for (const h of [...halves[0].values(), ...halves[1].values()]) h.node.classList.remove('is-match');
    if (!arranging(s)) return;
    const team = teamOf(s.own), id = card?.id ?? null;
    team.forEach((from, i) => {
      const t = TAILS[from.tail], str = strength(from);
      team.forEach((to, j) => {
        const pull = t.pull && j === i + 1, on = HEADS[to.head].on;
        if (i === j || !(pull || (fits(from.tail, to.head) && (on !== 'big' || str.n + str.plus >= 4)))) return;
        const strong = id !== null && (id === from.tail || id === to.head);
        fx.wire(fx.on(animals[i].spot(1, 0.45, 0.3)), fx.on(animals[j].spot(0, 0.55, 0.3)), pull ? 'pull' : on, id === null ? '' : strong ? 'is-strong' : 'is-weak');
      });
    });
    if (id !== null) for (const part of [0, 1]) for (const h of halves[part].values()) if (h.node.isConnected && card.part !== part && (part === 0 ? fits(id, h.id) : fits(h.id, id))) h.node.classList.add('is-match');
  }

  // ---------------------------------------------------------------- the buttons

  function paintPlayers(s) {
    players.forEach((node, part) => {
      const seat = part === 0 ? s.heads : 1 - s.heads, on = s.phase === 'choose' ? s.votes[seat] !== null : s.ready[seat];
      node.style.setProperty('--who', `var(--p${seat})`);
      node.classList.toggle('is-ready', on && !playing);
      node.classList.toggle('has-coins', s.phase === 'reward' && !playing);
      render(node, el('b', {}, nameOf(seat)), el('span', {}, on && !playing && s.phase !== 'choose' ? [icon('check'), 'Ready'] : KINDS[part]),
        s.phase === 'reward' && !playing && el('span', { class: 'ht-coins', 'data-testid': seat === me ? 'coins' : null, 'aria-label': `${s.coins[part]} coins` }, icon('coin'), el('b', {}, `${s.coins[part]}`)));
      node.dataset.testid = seat === me ? 'me' : 'partner';
    });
  }
  const readyButton = el('button', { type: 'button', class: 'ht-ready', 'data-testid': 'ready', onclick: () => act({ type: 'ready', on: !now().ready[me] }) }, 'Ready');
  const backButton = el('button', { type: 'button', class: 'ht-tool is-round', 'data-testid': 'swap-back', 'aria-label': 'Swap back', title: 'Swap back', onclick: () => { const own = now().swapped[me]; if (own) act({ type: 'swap', a: own[0], b: own[1] }); } }, icon('back'));
  function paintButtons(s) {
    if (playing) {
      if (buttons.dataset.kind === 'play') return;
      buttons.dataset.kind = 'play';
      const fast = el('button', { type: 'button', class: 'ht-tool', 'data-testid': 'speed', 'aria-pressed': `${pace.rate > 1}`, 'aria-label': 'Double speed', onclick: () => { pace.rate = pace.rate > 1 ? 1 : 2; fast.setAttribute('aria-pressed', `${pace.rate > 1}`); } }, icon('fast'), '2×');
      render(buttons, fast, el('button', { type: 'button', class: 'ht-tool', 'data-testid': 'skip', onclick: finish }, icon('skip'), 'Skip'));
      return;
    }
    buttons.dataset.kind = s.phase;
    if (!['plan', 'half', 'reward'].includes(s.phase)) { render(buttons); return; }
    const on = `${s.ready[me]}`, had = buttons.contains(document.activeElement);
    if (readyButton.getAttribute('aria-pressed') !== on) { readyButton.setAttribute('aria-pressed', on); render(readyButton, s.ready[me] && icon('check'), 'Ready'); }
    if (!readyButton.isConnected) render(buttons, readyButton);
    if (s.phase !== 'half' || !s.swapped[me]) backButton.remove(); else if (!backButton.isConnected) readyButton.before(backButton);
    if (had && !buttons.contains(document.activeElement)) readyButton.focus({ preventScroll: true });
  }

  /** Tells the frame of the site who may act. */
  function paintMarks(s) {
    for (const seat of [0, 1]) {
      const free = s.phase === 'choose' || (s.phase !== 'over' && !s.ready[seat]);
      wrap.dispatchEvent(new CustomEvent('mp:seat', { bubbles: true, detail: { seat, mark: free ? 'turn' : null, label: free ? 'Can act' : '' } }));
    }
  }

  function paint({ move = true } = {}) {
    if (!real || dead) return;
    const s = now();
    if (held && (!arranging(s) || !s.own[mine(s)].some((h) => h.id === held))) held = null;
    paintPlayers(s);
    paintButtons(s);
    if (playing) return;
    frame.dataset.phase = s.phase;
    wrap.style.setProperty('--headc', `var(--p${s.heads})`);
    wrap.style.setProperty('--tailc', `var(--p${1 - s.heads})`);
    stage.bright();
    paintRun(s);
    paintZone(s);
    const slide = paintTeam(s, move);
    fx.size();
    paintLine();
    slide();
    paintMarks(s);
  }

  // ---------------------------------------------------------------- clicks

  function ask(about) { asked = about; held = null; paint(); }
  /** A tap on a half: the first one of mine is picked up, the second one changes places with it. Any other half just tells what it is. */
  function tap(part, id, ev) {
    if ((dragged && ev.detail) || !real || playing) return;
    const s = now(), about = () => { const t = now(); return halfCard(part, id, levelOf(t, part, id)); };
    if (part !== mine(s) || !arranging(s)) { ask(about); return; }
    asked = null;
    if (!held || held === id || !change(held, id)) held = held === id ? null : id;
    paint();
  }
  /** Lets two of my halves change places, if the rules allow it. */
  function change(a, b) {
    const s = now(), list = s.own[mine(s)], action = { type: 'swap', a: list.findIndex((h) => h.id === a), b: list.findIndex((h) => h.id === b) };
    if (reduce(s, action, { seat: me }) === s) return false;
    held = null; pointed = null;
    act(action);
    return true;
  }

  const mineAt = (x, y) => { const node = document.elementFromPoint(x, y)?.closest?.('.ht-half.is-mine'); return node && wrap.contains(node) ? node.dataset.halfId : null; };
  function onDown(ev) {
    dragged = false;
    const node = ev.target.closest?.('.ht-half.is-mine:not(.is-still)');
    if (ev.button || !node || playing) { if (!ev.target.closest?.('button,.ht-offer,.ht-beast') && (held || asked)) { held = null; asked = null; paint(); } return; }
    drag = { id: node.dataset.halfId, x: ev.clientX, y: ev.clientY, ghost: null, pointer: ev.pointerId };
  }
  function onMove(ev) {
    if (!drag || ev.pointerId !== drag.pointer) return;
    if (!drag.ghost) {
      if (Math.hypot(ev.clientX - drag.x, ev.clientY - drag.y) < SLIP) return;
      const node = halves[mine(now())].get(drag.id)?.node, art = node?.querySelector('.ht-art');
      if (!art) { drag = null; return; }
      drag.ghost = el('div', { class: 'ht-ghost' }, art.cloneNode(true));
      drag.ghost.style.width = `${art.clientWidth}px`;
      front.append(drag.ghost);
      node.classList.add('is-gone');
      held = drag.id; asked = null; pointed = null;
      paint({ move: false });
    }
    const r = frame.getBoundingClientRect(), over = mineAt(ev.clientX, ev.clientY);
    drag.ghost.style.transform = `translate(${ev.clientX - r.left}px,${ev.clientY - r.top}px) translate(-50%,-50%)`;
    for (const h of halves[mine(now())].values()) h.node.classList.toggle('is-target', h.id === over && h.id !== drag.id);
  }
  function onUp(ev) {
    if (!drag || ev.pointerId !== drag.pointer) return;
    const { id, ghost } = drag;
    drag = null;
    if (!ghost) return;
    ghost.remove();
    for (const h of halves[mine(now())].values()) h.node.classList.remove('is-target', 'is-gone');
    held = null;
    dragged = true; // the click that follows is the end of this. One by keyboard always counts, its detail is 0
    setTimeout(() => { dragged = false; }, 0);
    const to = ev.type === 'pointerup' ? mineAt(ev.clientX, ev.clientY) : null;
    if (!to || to === id || !change(id, to)) paint({ move: false });
  }
  const look = (fn) => { if (fn === pointed) return; pointed = fn; paintLine(); };
  wrap.addEventListener('pointerdown', onDown);
  wrap.addEventListener('pointerover', (ev) => { if (ev.pointerType !== 'touch' && !drag) look(aboutAt(ev.target)); });
  wrap.addEventListener('pointerleave', () => look(null));
  wrap.addEventListener('focusin', (ev) => { focused = ev.target.matches(':focus-visible') ? aboutAt(ev.target) : null; if (focused) pointed = null; paintLine(); }); // a mouse that only rests somewhere does not count
  wrap.addEventListener('focusout', () => { focused = null; paintLine(); });
  wrap.addEventListener('keydown', (ev) => { if (ev.key === 'Escape' && (held || asked)) { ev.stopPropagation(); held = null; asked = null; paint(); } });
  addEventListener('pointermove', onMove);
  addEventListener('pointerup', onUp);
  addEventListener('pointercancel', onUp);

  // ---------------------------------------------------------------- a fight

  async function start(fight) {
    playing = fight;
    held = null; asked = null; pointed = null;
    frame.dataset.phase = 'fight';
    frame.dataset.zone = 'beast';
    beastKey = ''; zoneKey = '';
    if (beast.node.parentElement !== zone) render(zone, beast.node);
    // what was hidden from me before the fight stays hidden until it happens
    const part = mine(real), veil = (x, a) => (fight.known[a] ? x : part === 0 ? { ...x, tail: null } : { ...x, head: null });
    beast.set({ ...fight.foe, later: null }, fight.foe.abilities.map(veil), fight.from.foe.rage);
    them.set(fight.from.foe);
    us.set(fight.from);
    rounds.set(fight.from.round);
    animals.forEach((a, i) => {
      const unit = fight.team[i], words = textsOf(unit);
      for (const p of [0, 1]) { const h = halfOf(real, p, unit[KIND[p]]); a.put(h); h.set(p ? words.what : words.when, `${NAMES[h.id]}, ${KIND[p]} of number ${i + 1}`, p ? unit.tl : unit.hl); }
      a.tally(null);
    });
    stage.bright();
    stage.dark();
    paint();
    await play(fight);
    finish();
  }
  /** The end of the fight on my screen: now comes what the state has been saying for a while. */
  function finish() {
    if (!playing || dead) return;
    const before = playing;
    playing = null;
    pace.drop();
    fx.clear();
    paint({ move: false });
    if (real.phase === 'half' && before.n === real.fight?.n) { beast.node.classList.add('is-growing'); api.sound('evolve'); setTimeout(() => beast.node.classList.remove('is-growing'), 900); }
    if (real.phase === 'reward') api.sound('coin');
    end();
  }
  function end() {
    if (real.phase !== 'over' || ended || playing) return;
    ended = true;
    const { hearts: left, stop, won } = real;
    api.result(won ? { tone: 'win', title: 'The boss is beaten', subtitle: `All ${STOPS} stops, with ${left} ${left === 1 ? 'heart' : 'hearts'} left.` }
      : { tone: 'lose', title: 'The run is over', subtitle: isBoss(stop) ? 'You got as far as the boss.' : `You got to stop ${stop + 1} of ${STOPS}.` });
  }

  // ---------------------------------------------------------------- the session

  const sizes = new ResizeObserver(() => { if (dead) return; fx.size(); if (!playing) paintLine(); });
  const offPlayers = api.onPlayers?.(() => { runKey = ''; zoneKey = ''; beastKey = ''; paint({ move: false }); });
  root.append(wrap);
  sizes.observe(frame);
  document.fonts?.ready?.then(() => { if (!dead && !playing) paintLine(); });

  return {
    update(state, { initial = false, pending = 0 } = {}) {
      real = vetted({ ...state, seat: me });
      sent = pending ? sent.slice(-pending) : [];
      const n = real.fight?.n ?? 0;
      if (initial && playing?.n !== n) { // whatever happened while I was away has happened
        playing = null;
        pace.drop();
        fx.clear();
        seen = n;
        paint({ move: false });
        end();
      } else if (n > seen) { seen = n; start(real.fight); } else { paint(); end(); }
    },
    destroy() {
      dead = true;
      pace.stop();
      sizes.disconnect();
      offPlayers?.();
      removeEventListener('pointermove', onMove);
      removeEventListener('pointerup', onUp);
      removeEventListener('pointercancel', onUp);
      wrap.remove();
    },
  };
}
