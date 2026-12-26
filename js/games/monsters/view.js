// Monster Match on screen: choosing monsters, then a battle in the arena with the gem board in the middle.
// This file builds the page, keeps it in step with the state and takes clicks. What an action looks like while it happens is in play.js.
import { el, render } from '../../core/dom.js';
import { allCards, arenaCard, bonuses, evolveCard, growCards, homeCard, isAtHome, lastCard, moveCard, specialOf } from './about.js';
import { ARENAS, homeOf, swapsToGrow } from './arenas.js';
import { SIGNS, TONES, drawing, drawnLater, enlarged, gemSVG, gemSheet, isLoaded, loadForm } from './art.js';
import { EVOLVE_COST, RED_MOON, STATUS, canFire, canGrow, mostOf, pickOrder, picksMade, reduce } from './logic.js';
import { LAST_FORM, ROSTER, effectsOf } from './roster.js';
import { atHome, everyTurn, phraseFor, wordsFor } from './effects.js';
import { createFx } from './fx.js';
import { createHistory } from './history.js';
import { createPace } from './pace.js';
import { createStock } from './piles.js';
import { createPlayer } from './play.js';
import { RACES, raceLine } from './races.js';
import { lightOf, sceneSVG } from './scenes.js';
import { chip, drawn, gifts, moonCard, shieldCard, signCard, signsOf } from './signs.js';
import { createTiles } from './tiles.js';
import { createTips } from './tip.js';
import { createTray } from './tray.js';
import { vetted } from './vet.js';

/** My controls wake up this long after the turn becomes mine: a click aimed at the moment before must not count. */
const WAKE_MS = 300;
const BACKLOG = 12; // after a long absence only the latest actions are played
const ORDER = ['pick', 'battle', 'over'];
const BESIDE = STATUS.filter((k) => k !== 'held' && k !== 'double'); // signs beside the name; those two show where they act, over the moves and on the board
/** A coin for a swap pops up in the tray. */
const COIN_IN = [{ scale: 0, rotate: '-120deg' }, { scale: 1.3, rotate: '12deg', offset: 0.6 }, { scale: 1, rotate: '0deg' }];
/** The plate on the frame of the board turns over with the turn: with a bounce when it is mine. */
const FLIPS = {
  mine: [[{ transform: 'perspective(420px) rotateX(-92deg)' }, { transform: 'perspective(420px) rotateX(16deg) scale(1.16)', offset: 0.46 }, { transform: 'perspective(420px) rotateX(-6deg) scale(1.03)', offset: 0.74 }, { transform: 'none' }], 520],
  theirs: [[{ transform: 'perspective(420px) rotateX(92deg)' }, { transform: 'none' }], 300],
};

const OVER = 'The race is over for this turn.';
/** The mark for: there is more to read about this. */
const MORE = '<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="7" /><path d="M8 7.3v4.1M8 4.5v.1" /></svg>';

let mounts = 0;

export function mount(root, api) {
  const me = api.seat, other = api.other;
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const pace = createPace(calm);
  const sheet = `mm${++mounts}`; // ids inside the page have to be unique
  const wrap = el('div', { class: 'g-monsters mm', 'data-testid': 'monsters', html: gemSheet(sheet) });
  let drawings = 0;

  let real = null;       // the state as the session has it
  let state = null;      // the same, vetted: what the screen is heading for
  let shown = null;      // what the screen shows now; play.js moves it step by step towards `state`
  const queue = [];      // vetted states whose last action still has to be played
  let busy = false;
  let awake = false, pressed = false, alarm = 0;
  let ended = false, dead = false, runs = 0;

  const nameOf = (seat) => api.players?.[seat]?.name || `Player ${seat + 1}`;
  const sideOf = (seat) => (seat === me ? 'mine' : 'theirs');
  const who = (seat) => ({ seat, mine: seat === me, name: nameOf(seat) });
  const toneOf = (id) => TONES[ROSTER[id].gems.length > 2 ? '*' : ROSTER[id].gems[0]];
  const gem = (g, empty) => gemSVG(sheet, g, empty);

  /** The drawing of a monster in a box of its own: 0 is the young one, then its two evolutions. It is redrawn once the file has arrived. */
  function portrait(id, form, cls = '') {
    const node = el('span', { class: `mm-art ${cls}`, 'data-monster': id });
    const draw = (now) => {
      node.innerHTML = drawing(id, now, `${sheet}-${++drawings}`);
      node.firstElementChild?.setAttribute('preserveAspectRatio', 'xMidYMax meet'); // feet on the ground, whatever shape the box has
    };
    const become = (now) => {
      node.dataset.form = now;
      node.style.setProperty('--tall', enlarged(id, now));
      draw(now);
      if (!isLoaded(id, now)) drawnLater(id, now, () => { if (!dead && node.dataset.form === String(now)) draw(now); });
    };
    become(form);
    return Object.assign(node, { become });
  }

  // ---------------------------------------------------------------- words on cards

  const priceTag = (cost, swap) => el('span', { class: 'mm-price' }, Object.entries(cost).map(([g, n]) => el('b', { html: `${n}${gem(g)}` })), swap > 0 && el('b', { html: `${swap}${SIGNS.swap}` }));
  const allSame = (cost) => Object.keys(cost).length > 2; // every colour, and the same number of each
  const shortPrice = (cost) => (allSame(cost) ? el('span', { class: 'mm-price is-all' }, el('b', { html: `${Object.values(cost)[0]}×` }), Object.keys(cost).map((g) => el('i', { html: gem(g) }))) : priceTag(cost));
  const moveWords = (mon, k, about = {}) => {
    const { moves } = ROSTER[mon.id], effects = effectsOf(mon, k), last = shown?.lastMove;
    return effects.some((e) => e.echo) && last ? `Repeats ${ROSTER[last.id].moves[last.k].name}` : wordsFor(effects, { quick: moves[0].name, ...about });
  };
  const evolveWords = (id, about = {}) => wordsFor(ROSTER[id].evolve, { quick: ROSTER[id].moves[0].name, ...about });

  const loud = (words) => words.split(/(\d+(?:×\d+)?)/).map((part, i) => (i % 2 ? el('b', {}, part) : part));
  /** The full text, see about.js: name, price, and a line for everything that happens. The numbers stand out, and beside a sign the first sentence. `race`: with how far both of us are. */
  const fullText = (cards) => [cards].flat().map(({ title, cost, swap, lines, signs, race }) => el('div', { class: 'mm-full' },
    el('p', { class: 'mm-full__head' }, el('b', {}, title), cost && (allSame(cost) ? shortPrice(cost) : priceTag(cost, swap))),
    lines.map((line, i) => {
      const [, first, rest] = (signs && line.match(/^(.*?\.) (.*)$/)) || [];
      return [el('p', { class: signs && 'has-sign' }, signs && el('i', { html: drawn(signs[i], gem) }), rest ? [el('b', {}, first), ' ', loud(rest)] : loud(line)), !i && race && standing()];
    })));
  const laneOf = (seat, testid) => el('span', { class: `mm-lane is-${sideOf(seat)}`, 'data-testid': testid });
  /** How far both of us are in the race of the arena, for its card: the lanes of the bar with our names. */
  const standing = () => el('p', { class: 'mm-run' }, shown.rest ? OVER : [me, other].map((seat) => el('span', {}, el('b', {}, seat === me ? 'You' : nameOf(seat)), paintLane(laneOf(seat), seat))));
  const tips = createTips({ root: wrap, id: `${sheet}-tip`, draw: fullText, onHold: () => tiles.release() });
  /** A sign of something that is running, with its card. */
  const running = (key, n, seat, burn) => tips.set(Object.assign(chip(key, n, burn), { tabIndex: 0 }), () => signCard(key, n, { ...who(seat), home: homeOf(shown.arena) }, burn));

  const tones = (id) => { const { main, dark, light, text } = toneOf(id); return { '--tone': main, '--tone-dark': dark, '--tone-light': light, '--text': text ?? '#fff', '--loud': text ? '#8a0f3a' : 'var(--accent)' }; };
  const nameLine = (id, form) => { const { names, gems } = ROSTER[id]; return el('span', { class: 'mm-card__name' }, names[form], el('span', { class: 'mm-gems-of' }, (gems.length > 2 ? ['*'] : gems).map((g) => el('i', { html: gem(g) })))); }; // a rainbow gem for whoever takes everything

  /** A monster on offer: picture, name, both moves and what both evolutions do. */
  function card(id, props) {
    const { names, moves, every } = ROSTER[id], mon = { id, evolved: 0 }, tone = toneOf(id).main, reader = { mine: true, get arena() { return shown.arena; } };
    const node = el('button', { ...props, type: 'button', class: 'mm-card', style: tones(id) });
    const row = (price, name, words, about, cls = '') => tips.set(el('span', { class: `mm-row ${cls}` }, price, el('span', {}, el('b', {}, name), words.replace(/(\d) /g, '$1\u00a0'))), about, { by: 'mouse', beside: true, clear: () => node, tone });
    const home = tips.set(el('span', { class: 'mm-card__home', role: 'img', hidden: true }), () => homeCard(shown.arena), { by: 'mouse', beside: true, clear: () => node, tone });
    node.append(
      el('span', { class: 'mm-card__stage' }, portrait(id, LAST_FORM, 'is-shadow'), portrait(id, 0), home), // what it can become looms on the wall behind it
      nameLine(id, 0),
      el('span', { class: 'mm-card__text' },
        moves.map((m, k) => row(shortPrice(m.cost), m.name, moveWords(mon, k), () => moveCard(mon, k, null, reader))),
        row(priceTag({ B: EVOLVE_COST }), names[1], evolveWords(id), () => evolveCard(mon, null, reader), 'is-evolve'),
        row(priceTag({ B: EVOLVE_COST }), names[LAST_FORM], everyTurn(every), () => lastCard(mon, null, reader), 'is-evolve is-last')),
      el('span', { class: 'mm-card__owner' }));
    return tips.set(node, () => [...(isAtHome(id, shown.arena) ? [homeCard(shown.arena)] : []), ...allCards(mon, null, reader)], { by: 'other', beside: true, tone });
  }

  // ---------------------------------------------------------------- choosing

  /** Whose turn it is, in large letters. It turns over when that changes, and stays quiet otherwise. */
  function plate(tag, testid) {
    const name = el('span', { class: 'mm-plate__who' }), rest = el('span', { class: 'mm-plate__rest' }), node = el(tag, { class: 'mm-plate', role: 'status', 'data-testid': testid }, name, rest);
    return { node, say(mine, words) {
      const who = mine ? '' : nameOf(other), side = mine ? 'mine' : 'theirs';
      if (name.textContent === who && rest.textContent === words) return;
      name.textContent = who; rest.textContent = words;
      node.style.setProperty('--letters', who.length + words.length); // a long name is written a little smaller
      node.classList.toggle('is-blank', !words);
      if (node.dataset.side !== side && busy) pace.run(node, FLIPS[side][0], { duration: FLIPS[side][1], easing: 'ease-out' });
      node.dataset.side = side;
    } };
  }

  const more = () => el('i', { class: 'mm-more', html: MORE });
  /** What the arena is about, as a button: its card opens with a click as well. */
  const arenaSign = (cls, testid, o) => tips.set(el('button', { class: cls, type: 'button', 'aria-expanded': 'false', 'data-testid': testid }), () => ({ ...arenaCard(shown.arena), race: shown.phase === 'battle' }), { click: true, tone: 'var(--light)', ...o });

  const pickPlate = plate('h2', 'pick-title'), venue = arenaSign('mm-venue', 'pick-arena');
  const slots = [0, 1, 2, 3].map(() => el('span', { class: 'mm-slot' }));
  const offerBox = el('div', { class: 'mm-offer' });
  const pickScreen = el('section', { class: 'mm-pick', 'aria-label': 'Choose monsters', hidden: true }, el('header', {}, pickPlate.node, el('div', { class: 'mm-slots', 'aria-hidden': 'true' }, slots), venue), offerBox);
  const offered = new Map(); // id -> card

  function paintPick(s) {
    for (const id of s.offer) {
      if (offered.has(id)) continue;
      const node = card(id, { 'data-testid': `pick-${id}`, onclick: (ev) => { if (taken(ev) && real.turn === me && !node.dataset.owner) act({ type: 'pick', id }); else if (ready() && !node.dataset.owner) shake(node); } });
      offered.set(id, node);
      offerBox.append(node);
    }
    for (const [id, node] of offered) {
      const mark = node.querySelector('.mm-card__home'), home = isAtHome(id, s.arena) ? homeOf(s.arena) : '';
      if ((mark.dataset.gem ?? '') === home) continue;
      mark.dataset.gem = home;
      mark.hidden = !home;
      if (home) { render(mark, el('i', { html: gem(home) }), '×2'); mark.setAttribute('aria-label', atHome(home)); }
    }
    const order = pickOrder(s.first), made = picksMade(s), mine = s.turn === me, left = [[...s.players[0].team], [...s.players[1].team]];
    pickPlate.say(mine, made > 3 ? '' : mine ? 'Your pick' : ' picks');
    slots.forEach((slot, i) => {
      const seat = order[i], mon = left[seat].shift(), key = `${seat}${mon?.id ?? ''}`;
      slot.dataset.side = sideOf(seat);
      slot.classList.toggle('is-now', i === made);
      if (slot.dataset.key !== key) { slot.dataset.key = key; render(slot, mon ? portrait(mon.id, 0) : null); }
    });
    s.players.forEach((p, seat) => p.team.forEach((mon) => {
      const node = offered.get(mon.id);
      if (!node) return;
      node.dataset.owner = sideOf(seat);
      render(node.querySelector('.mm-card__owner'), seat === me ? 'You' : nameOf(seat));
    }));
    offerBox.setAttribute('aria-disabled', String(!mine));
  }

  // ---------------------------------------------------------------- battle

  const tiles = createTiles({ sheet, pace, canPlay: () => ready() && real.phase === 'battle' && real.turn === me && real.swaps > 0, onSwap: (a, b) => act({ type: 'swap', a, b }) });

  /** Name, signs and berries of a player, and the health bar. The shield is a silver stretch on it, right where the health ends. */
  function hud(seat) {
    const name = el('span', { class: 'mm-hud__name' }), value = el('b', { class: 'mm-hp__value', 'data-testid': `hp-${sideOf(seat)}` }), most = el('span', { class: 'mm-hp__max' });
    const shield = el('b', { class: 'mm-hp__shield', 'data-testid': `shield-${sideOf(seat)}` }), signs = el('span', { class: 'mm-signs' }), berries = createStock(sheet, ['B'], 3);
    const bar = el('div', { class: 'mm-hp', role: 'meter', 'aria-valuemin': '0' },
      el('span', { class: 'mm-hp__text' }, el('i', { html: SIGNS.heart }), value, most),
      el('span', { class: 'mm-hp__track' }, el('i', { class: 'mm-hp__trail' }), el('i', { class: 'mm-hp__fill' }), shield));
    tips.set(bar, () => (shown?.players[seat].shield ? shieldCard(shown.players[seat].shield, who(seat)) : null));
    Object.assign(berries.node.dataset, { testid: `berries-${sideOf(seat)}` });
    berries.node.setAttribute('role', 'img');
    return { node: el('header', { class: `mm-hud is-${sideOf(seat)}` }, el('span', { class: 'mm-hud__line' }, name, signs, berries.node), bar), name, value, most, shield, signs, berries, bar, key: '' };
  }

  /** The price of a move, gem by gem: [colour, how many of it come before]. */
  const marksOf = (cost) => Object.entries(cost).flatMap(([g, n]) => Array.from({ length: n }, (_, j) => [g, j]));

  /** One monster with its two moves. Mine are buttons, theirs show the same without being any. */
  function fighter(seat, m, mon) {
    const mine = seat === me, { names, moves } = ROSTER[mon.id], tone = toneOf(mon.id).main, now = () => shown.players[seat].team[m];
    const art = portrait(mon.id, mon.evolved), name = el('span', {}), each = el('span', { class: 'mm-each' }, gifts(ROSTER[mon.id].every, gem)), label = el('span', { class: 'mm-mon__name' }, name, each), evolveText = el('span', { class: 'mm-evolve__words' });
    const berries = Array.from({ length: EVOLVE_COST }, () => el('i', { html: gem('B', true) }));
    const plate = el('span', { class: 'mm-evolve' }, el('span', { class: 'mm-marks' }, berries), el('span', { class: 'mm-evolve__gift' }, gifts(ARENAS[shown.arena].reward, gem)), evolveText); // the reward of the arena comes with its last form
    const stock = createStock(sheet, ROSTER[mon.id].gems, 5, mostOf(shown.arena, mon.id));
    stock.node.dataset.testid = `stock-${sideOf(seat)}-${m}`;
    const body = el('button', {
      class: 'mm-mon__body', type: 'button', 'data-testid': mine ? `evolve-${m}` : `enemy-${m}`,
      onclick: (ev) => { if (!mine) return peek(seat, m); if (!taken(ev)) return; if (!act({ type: 'evolve', m })) shake(body); },
    }, el('span', { class: 'mm-rock', html: ROCK_SVG }), el('span', { class: 'mm-stand' }, art), stock.node, label, plate);
    tips.set(body, () => (mine || !terse() ? growCards : allCards)(now(), shown, who(seat)), { beside: true, tone });
    const buttons = moves.map((move, k) => {
      const words = el('span', { class: 'mm-move__words' }), marks = marksOf(move.cost).map(([g, j]) => ({ g, j, full: null, node: el('i', { html: gem(g, true) }) }));
      const node = el(mine ? 'button' : 'div', {
        class: `mm-move${k ? ' is-big' : ''}`, 'data-testid': `${mine ? 'move' : 'enemy-move'}-${m}-${k}`, ...(mine ? { type: 'button', onclick: (ev) => { if (taken(ev) && !act({ type: 'fire', m, k })) shake(node); } } : { role: 'img', tabindex: '0' }),
        style: tones(mon.id),
      }, el('b', { class: 'mm-move__name' }, move.name), words, el('span', { class: `mm-marks${marks.length > 8 ? ' is-many' : ''}` }, marks.map((x) => x.node)));
      tips.set(node, () => moveCard(now(), k, shown, who(seat)), { tone });
      return { node, words, marks };
    });
    const frost = el('span', { class: 'mm-frost', hidden: true }); // over moves that are frozen
    const node = el('article', { class: 'mm-mon', 'data-monster': mon.id, 'aria-label': names[0] }, body, el('div', { class: 'mm-moves' }, buttons.map((b) => b.node), frost));
    return { id: mon.id, node, art, body, name, each, stock, evolveText, berries, buttons, frost, form: mon.evolved };
  }

  const huds = [hud(0), hud(1)];
  const teams = [[], []]; // fighters by seat, once the teams are known
  const sides = [0, 1].map((seat) => el('section', { class: `mm-side is-${sideOf(seat)}` }));
  const turnPlate = plate('p', 'turn');
  const night = tips.set(el('p', { class: 'mm-night', role: 'img', tabindex: '0', 'data-testid': 'moon' }), () => moonCard(RED_MOON - shown.turns)); // turns until the red moon
  const news = el('p', { class: 'mm-news', 'aria-live': 'polite', 'data-testid': 'news' });
  const tray = createTray(), gains = el('span', { class: 'mm-gains' });
  // The arena in the corner of the board: its race, how far both of us are in it, and the prize behind that. One lane has corners and the other is round, as everywhere.
  const place = arenaSign('mm-place', 'arena', { free: () => [tiles.node, huds[me].node] }), raceSign = el('i', {}), prize = el('span', { class: 'mm-prize', 'data-testid': 'prize' });
  const lanes = [0, 1].map((seat) => laneOf(seat, `race-${sideOf(seat)}`)), raceBox = el('span', { class: 'mm-race', 'data-testid': 'race' }, raceSign, lanes[me], lanes[other], el('b', { class: 'mm-race__rest' }, 'next turn'), prize);
  place.append(raceBox, more());
  const history = createHistory({ sheet, me, nameOf, who, tips, toneOf, onToggle: () => tiles.release() });
  const endButton = el('button', { class: 'mm-end', type: 'button', 'data-testid': 'end-turn', onclick: (ev) => { if (taken(ev)) act({ type: 'end' }); } }, 'End turn');
  const dock = el('div', { class: 'mm-dock', 'data-result-dock': '', hidden: true });
  const battle = el('section', { class: 'mm-battle', 'aria-label': 'Battle', hidden: true },
    huds[me].node, huds[other].node,
    sides[me], el('div', { class: 'mm-table' }, el('div', { class: 'mm-crown' }, el('span', { class: 'mm-corner' }, place), turnPlate.node, el('span', { class: 'mm-corner is-right' }, gains, night)), tiles.node, tray.node), sides[other], el('div', { class: 'mm-bar' }, el('span', { class: 'mm-bar__left' }, history.button, news), endButton), dock);

  const canvas = el('canvas', { class: 'mm-fx', hidden: true, 'aria-hidden': 'true' });
  const pops = el('div', { class: 'mm-pops', 'aria-hidden': 'true' });
  const curtain = el('div', { class: 'mm-curtain', 'aria-hidden': 'true', hidden: true }); // the stage for an evolution and for big moves
  const start = el('p', { class: 'mm-start', role: 'status', 'data-testid': 'start' }); // who starts: until the first touch, or for as long as it takes to read
  const look = el('div', { class: 'mm-look', hidden: true, onclick: () => { look.hidden = true; } });
  const scene = el('div', {}), flare = el('i', { class: 'mm-flare' }), moon = el('i', { class: 'mm-moon' });
  // The stage is what everything measures itself by. With the history beside it, it is just a little narrower.
  const stage = el('div', { class: 'mm-stage' },
    el('div', { class: 'mm-sky', 'aria-hidden': 'true' }, scene, moon, el('i', { class: 'mm-lamp is-mine' }), el('i', { class: 'mm-lamp is-theirs' }), el('i', { class: 'mm-dusk is-mine' }), el('i', { class: 'mm-dusk is-theirs' }), flare),
    pickScreen, battle, start, curtain, canvas, pops, look);
  wrap.append(stage, history.panel, tips.node);
  root.append(wrap);

  /** Small screens show only the marks of an enemy. A click on it brings up everything. */
  const terse = () => stage.clientWidth < 560;
  /** Where a card is low, the name of the move gives way to a text of two lines (see .is-long). */
  const weigh = ({ node, words }) => node.classList.toggle('is-long', words.offsetHeight > 1.6 * parseFloat(getComputedStyle(words).lineHeight));
  const fit = () => { teams[other].forEach((f) => f.body.setAttribute('aria-disabled', String(!terse()))); teams.flat().forEach((f) => f.buttons.forEach(weigh)); };
  const sizes = new ResizeObserver(fit);
  sizes.observe(stage);
  function peek(seat, m) {
    if (!terse()) return;
    const mon = shown.players[seat].team[m];
    render(look, el('div', { class: `mm-card is-${sideOf(seat)}`, style: tones(mon.id) }, el('span', { class: 'mm-card__stage' }, portrait(mon.id, mon.evolved)), nameLine(mon.id, mon.evolved), el('div', { class: 'mm-card__full' }, fullText(allCards(mon, shown, who(seat))))));
    look.hidden = false;
  }

  // ---------------------------------------------------------------- painting `shown`

  function paintArena() {
    const { arena } = shown, { name, race, reward } = ARENAS[arena];
    if (wrap.dataset.arena === arena) return;
    wrap.dataset.arena = arena;
    wrap.style.setProperty('--light', lightOf(arena));
    scene.innerHTML = sceneSVG(arena);
    const [sign, [[gives]]] = [RACES[race.by].sign, signsOf(reward)], line = (key, words, cls) => el('span', { class: cls }, el('i', { html: drawn(key, gem) }), words), special = specialOf(arena);
    raceSign.innerHTML = drawn(sign, gem);
    render(prize, gifts(race.prize, gem));
    render(venue, el('b', {}, name), line(sign, raceLine(race), 'mm-venue__race'), line(gives, `Reward: ${phraseFor(reward)}`, 'mm-venue__gift'), special.length > 0 && el('span', { class: 'mm-venue__special' }, special.map(([key, words]) => line(key, words))), more());
    venue.style.setProperty('--letters', raceLine(race).length);
    venue.setAttribute('aria-label', aloud(arena));
  }
  const aloud = (arena) => { const { title, lines } = arenaCard(arena); return [`${title}.`, ...lines].join(' '); };

  function paintLane(lane, seat) {
    const { race: { n } } = ARENAS[shown.arena], have = shown.race[seat];
    lane.style.setProperty('--far', Math.min(1, have / n));
    return render(lane, el('b', {}, have), `/${n}`);
  }
  function paintRace() {
    const { race, rest } = shown;
    lanes.forEach(paintLane);
    raceBox.classList.toggle('is-resting', rest > 0); // after a prize it says when it goes on
    place.setAttribute('aria-label', `${aloud(shown.arena)} ${rest ? OVER : `You have ${race[me]}, ${nameOf(other)} has ${race[other]}.`}`);
    tips.refresh();
  }

  function paintHud(seat) {
    const h = huds[seat], p = shown.players[seat], whole = Math.max(p.max, p.hp + p.shield); // more than the maximum: the bar covers both
    h.name.textContent = nameOf(seat);
    h.value.textContent = p.hp;
    h.most.textContent = `/${p.max}`;
    h.bar.setAttribute('aria-valuenow', p.hp); h.bar.setAttribute('aria-valuemax', p.max); h.bar.setAttribute('aria-label', `Health of ${nameOf(seat)}`); h.bar.setAttribute('aria-valuetext', `${p.hp} of ${p.max}${p.shield ? `, ${p.shield} shield` : ''}`);
    if (p.shield) h.bar.tabIndex = 0; else h.bar.removeAttribute('tabindex'); // then there is a card to read
    h.node.style.setProperty('--hp', p.hp / whole); h.node.style.setProperty('--shield', p.shield / whole);
    h.node.classList.toggle('is-low', p.hp / p.max < 0.25);
    h.shield.classList.toggle('is-none', !p.shield);
    h.shield.textContent = p.shield || '';
    h.berries.set({ B: p.berries });
    h.berries.node.setAttribute('aria-label', h.berries.words() || 'No berries');
    const key = BESIDE.map((k) => p[k]).join() + p.burn;
    if (key === h.key) return;
    h.key = key;
    render(h.signs, BESIDE.filter((k) => p[k]).map((k) => running(k, p[k], seat, p.burn)));
  }

  function paintMonster(seat, m) {
    const f = teams[seat][m], p = shown.players[seat], mon = p.team[m], mine = seat === me, { names } = ROSTER[mon.id];
    const form = mon.evolved;
    if (f.form !== form) { f.form = form; f.art.become(form); }
    f.name.textContent = names[form];
    f.node.dataset.form = form; // it shows what comes with the next form, and what the last one does
    const about = bonuses(shown, seat), words = form === LAST_FORM ? wordsFor(ARENAS[shown.arena].reward) : form ? everyTurn(ROSTER[mon.id].every) : evolveWords(mon.id, about);
    f.evolveText.textContent = words;
    f.stock.set(mon.charge);
    f.berries.forEach((b, i) => { const full = p.berries > i; if (b.dataset.full !== String(full)) { b.dataset.full = full; b.innerHTML = gem('B', !full); } });
    const growing = mine && shown.turn === me && canGrow(shown, m);
    f.body.classList.toggle('is-ready', !!growing);
    f.body.setAttribute('aria-label', [names[form], f.stock.words() || 'no charge', form === LAST_FORM && everyTurn(ROSTER[mon.id].every), mine && `${form < LAST_FORM ? 'Evolve' : `${EVOLVE_COST} berries${swapsToGrow(shown.arena) ? ' and a swap' : ''}`}: ${words}`].filter(Boolean).join('. '));
    f.buttons.forEach((b, k) => {
      const words = moveWords(mon, k, about);
      if (b.words.textContent !== words) { // the numbers are always the ones that count now
        b.words.textContent = words;
        b.words.classList.toggle('is-boosted', words !== moveWords(mon, k));
        weigh(b);
        if (!mine) b.node.setAttribute('aria-label', `${ROSTER[mon.id].moves[k].name}: ${words}`);
      }
      for (const x of b.marks) {
        const now = mon.charge[x.g] > x.j;
        if (x.full === now) continue;
        const filled = now && x.full !== null;
        x.full = now;
        x.node.innerHTML = gem(x.g, !now);
        if (filled) pace.run(x.node, [{ scale: 1.9 }, { scale: 1 }], { duration: 320, easing: 'ease-out' });
      }
      const lit = shown.phase === 'battle' && (mine ? shown.turn === me && canFire(shown, m, k) : b.marks.every((x) => x.full));
      b.node.classList.toggle('is-ready', lit);
      if (mine) b.node.setAttribute('aria-disabled', String(!lit));
    });
    f.node.classList.toggle('is-held', p.held > 0);
    f.frost.hidden = !p.held;
    if (f.frost.dataset.n !== String(p.held)) { f.frost.dataset.n = p.held; render(f.frost, p.held ? running('held', p.held, seat) : null); }
    tips.refresh();
  }

  function paintTurn() {
    const mine = shown.turn === me, over = shown.phase === 'over', swaps = over ? 0 : shown.swaps;
    wrap.dataset.turn = over ? 'over' : mine ? 'mine' : 'theirs';
    turnPlate.say(mine, over ? '' : mine ? 'Your turn' : '\'s turn');
    tray.set(swaps).forEach((coin, i) => pace.run(coin.lastChild, COIN_IN, { duration: 340, delay: i * 90, easing: 'ease-out', fill: 'backwards' }));
    wrap.dataset.swaps = swaps;
    const { double } = shown.players[shown.turn];
    if (gains.dataset.n !== String(double)) { gains.dataset.n = double; render(gains, double ? running('double', double, shown.turn) : null); }
    const left = RED_MOON - shown.turns;
    if (night.dataset.n !== String(left)) {
      night.dataset.n = left;
      night.setAttribute('aria-label', [moonCard(left).title, ...moonCard(left).lines].join(' '));
      night.classList.toggle('is-red', left <= 0);
      render(night, el('i', {}), el('b', {}, left > 0 ? left : '×2'));
    }
    endButton.setAttribute('aria-disabled', String(!mine || over || !ready()));
    endButton.classList.toggle('is-next', mine && !over && swaps === 0);
    moon.style.setProperty('--night', Math.min(1, shown.turns / RED_MOON));
    moon.classList.toggle('is-red', shown.turns >= RED_MOON);
    tips.refresh();
  }

  function paintAll() {
    const picking = shown.phase === 'pick';
    paintArena();
    wrap.dataset.phase = shown.phase;
    pickScreen.hidden = !picking;
    battle.hidden = picking;
    if (picking) { wrap.dataset.turn = shown.turn === me ? 'mine' : 'theirs'; paintPick(shown); return tips.refresh(); }
    for (const seat of [0, 1]) {
      const ids = shown.players[seat].team.map((mon) => mon.id).join();
      if (teams[seat].map((f) => f.id).join() !== ids) { teams[seat] = shown.players[seat].team.map((mon, m) => fighter(seat, m, mon)); render(sides[seat], teams[seat].map((f) => f.node)); }
      paintHud(seat);
      paintMonster(seat, 0); paintMonster(seat, 1);
    }
    fit();
    if (tiles.shown !== shown.board) tiles.paint(shown.board);
    history.set(shown.log, shown.arena);
    paintRace();
    paintTurn();
  }

  // ---------------------------------------------------------------- my moves

  const ready = () => awake && !busy && !dead && !!real;
  const tell = () => { wrap.dataset.awake = String(ready()); };
  const taken = (ev) => ready() && (!ev.detail || pressed); // detail is 0 for a key press; a press that began too early does not count
  const shake = (node) => { api.sound(); node.classList.remove('is-no'); void node.offsetWidth; node.classList.add('is-no'); pace.wait(400).then(() => node.classList.remove('is-no')); };

  /** Sends an action if the rules allow it. False if they do not. */
  function act(action) {
    if (!ready() || real.turn !== me || reduce(real, action, { seat: me, now: 0 }) === real) return false;
    news.textContent = '';
    api.dispatch(action);
    return true;
  }

  function wake(ms) {
    clearTimeout(alarm);
    awake = false;
    tell();
    alarm = setTimeout(() => { awake = true; tell(); if (shown?.phase !== 'pick') paintTurn(); }, ms / pace.speed);
  }

  /** Tells the shell who is to move: the lamp in the top bar, and its chime when it is me. */
  function tellSeats() {
    for (const seat of [0, 1]) {
      const on = state.phase !== 'over' && state.turn === seat;
      root.dispatchEvent(new CustomEvent('mp:seat', { bubbles: true, detail: { seat, mark: on ? 'turn' : null, label: on ? (seat === me ? 'your turn' : 'their turn') : '' } }));
    }
  }

  // ---------------------------------------------------------------- lifecycle

  const player = createPlayer({
    api, me, other, wrap: stage, tiles, tray, raceBox, prize, lanes, flare, pace, curtain, pops, start, news, huds, sheet, portrait, nameOf, sideOf, fx: createFx(canvas, pace),
    get teams() { return teams; }, get shown() { return shown; },
    paintHud, paintMonster, paintRace, paintTurn, paintAll,
  });

  const seen = () => new Promise((ok) => { if (!document.hidden) return ok(); const on = () => { if (!document.hidden) { document.removeEventListener('visibilitychange', on); ok(); } }; document.addEventListener('visibilitychange', on); });

  /** Plays what has happened, one action after the other. A hidden tab waits: what the partner did is shown on return. */
  async function run() {
    if (busy) return;
    const mine = ++runs;
    busy = true;
    tell();
    while (queue.length) {
      if (document.hidden) { tellSeats(); await seen(); if (dead || mine !== runs) return; }
      while (queue.length > BACKLOG) shown = queue.shift();
      const next = queue.shift(), before = shown.turn;
      tips.giveWay();
      if (shown.phase === 'pick') await player.pick(shown, next);
      else await player.action(next);
      globalThis.__mp?.audit?.(shown, next); // tests: did the playback arrive where the rules did?
      shown = structuredClone(next);
      paintAll();
      const grown = next.last.steps.find((e) => e.t === 'evolve');
      if (grown) tips.again(teams[next.last.seat][grown.m]?.body); // its card says what has just happened
      if (next.turn !== before || shown.phase === 'over') awake = false;
    }
    busy = false;
    tell();
    tellSeats();
    if (!awake) wake(WAKE_MS);
    if (shown.phase !== 'pick') paintTurn();
    finish(true);
  }

  function finish(aloud) {
    if (shown.phase !== 'over' || ended) return;
    ended = true;
    const won = shown.winner === me, left = shown.players[shown.winner].hp;
    dock.hidden = false;
    api.result({ tone: won ? 'win' : 'lose', title: won ? 'You win' : `${nameOf(other)} wins`, subtitle: `${left} health left` });
    if (aloud) api.sound(won ? 'win' : 'lose');
  }

  /** Straight to a state, without playing anything. What is playing now ends, and everything is drawn anew. */
  function jump(next) {
    runs++;
    busy = false;
    queue.length = 0;
    player.cancel();
    teams[0] = []; teams[1] = [];
    shown = structuredClone(next);
    paintAll();
    tellSeats();
    wake(WAKE_MS);
    finish(false);
  }

  wrap.addEventListener('pointerdown', () => { pressed = ready(); start.replaceChildren(); player.hurry(); }, true);
  const onKey = (ev) => { start.replaceChildren(); player.hurry(); if (ev.key !== 'Escape' || ev.defaultPrevented) return; if (tips.isOpen) tips.close(); else if (!look.hidden) look.hidden = true; else if (history.panel.contains(document.activeElement)) history.shut(); };
  document.addEventListener('keydown', onKey);
  const offPlayers = api.onPlayers(() => { if (shown && !busy) paintAll(); });

  return {
    update(next, info = {}) {
      const from = state;
      real = next;
      state = vetted(next);
      state.offer.forEach((id) => { loadForm(id, 0); loadForm(id, LAST_FORM); });
      state.players.forEach((p) => p.team.forEach(({ id }) => { for (let form = 0; form <= LAST_FORM; form++) loadForm(id, form); })); // all of them from the start, so that no evolution has to wait
      if (!from || (info.initial && JSON.stringify(state) !== JSON.stringify(from))) return jump(state); // the partner's page comes back with what I already see: a gem I have taken stays taken
      if (state.last.n === from.last.n && state.last.type === from.last.type) return; // the host confirmed what I already see
      if (state.last.n !== from.last.n + 1 || ORDER.indexOf(state.phase) < ORDER.indexOf(from.phase)) return jump(state); // it cannot have come out of what is here
      queue.push(state);
      run();
    },
    destroy() {
      dead = true;
      clearTimeout(alarm);
      pace.stop();
      player.stop();
      sizes.disconnect();
      tips.stop();
      offPlayers?.();
      document.removeEventListener('keydown', onKey);
      wrap.remove();
    },
  };
}

/** The floating rock a monster stands on. */
const ROCK_SVG = '<svg viewBox="0 0 240 80" preserveAspectRatio="none"><path d="M6 26C10 50 52 58 82 66C104 74 132 76 152 66C186 56 230 50 234 26Z" fill="#2a2453" stroke="#1b1636" stroke-width="5" stroke-linejoin="round"/><path d="M52 52L82 66L96 48ZM150 50L152 66L196 52Z" fill="#3b3370"/><ellipse cx="120" cy="24" rx="115" ry="19" fill="#5d7a9c" stroke="#1b1636" stroke-width="5"/><ellipse cx="120" cy="21" rx="106" ry="14" fill="#7fa3bd"/><ellipse cx="120" cy="22" rx="70" ry="8" fill="#1b1636" opacity=".32"/></svg>';
