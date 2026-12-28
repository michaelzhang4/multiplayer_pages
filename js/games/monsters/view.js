// Monster Match on screen: choosing monsters, then a battle in the arena with the gem board in the middle.
// This file builds the page, keeps it in step with the state and takes clicks. What an action looks like while it happens is in play.js.
import { el, render } from '../../core/dom.js';
import { allCards, arenaCard, berryCard, evolveCard, growCards, hasLine, lastCard, moveCard, moveLine, nextLine, powerLines, specialOf, stingOf } from './about.js';
import { ARENAS } from './arenas.js';
import { SIGNS, TONES, drawing, drawnLater, enlarged, gemSVG, gemSheet, isLoaded, loadForm } from './art.js';
import { GEM_NAMES } from './board.js';
import { attacks } from './effects.js';
import { BERRY_HEALS, EVOLVE_COST, LARGE, RED_MOON, STATUS, SWAPS, USES, canFire, canGrow, grown, matchesLeft, mostOf, pickOrder, picksMade, reduce } from './logic.js';
import { LAST_FORM, ROSTER, askOf, effectsOf, everyOf, movesOf } from './roster.js';
import { createFx } from './fx.js';
import { createHistory } from './history.js';
import { createPace } from './pace.js';
import { createStock } from './piles.js';
import { createPlayer, sharpened } from './play.js';
import { lightOf, sceneSVG, wakeSVG } from './scenes.js';
import { chip, drawn, gifts, iceCard, moonCard, shieldCard, signCard } from './signs.js';
import { createStir } from './stir.js';
import { createTiles } from './tiles.js';
import { createTips } from './tip.js';
import { createTray } from './tray.js';
import { vetted } from './vet.js';

/** My controls wake up this long after the turn becomes mine: a click aimed at the moment before must not count. */
const WAKE_MS = 300;
const BACKLOG = 12; // after a long absence only the latest actions are played
const ORDER = ['pick', 'battle', 'over'];
const FIRST = ['burn', 'grows', 'hot', 'slow', 'stand', 'bridge', 'spikes', 'next', 'rage']; // what both have to know at once comes first where there is little room
const ELSEWHERE = ['held', 'double', 'zaps']; // these show where they act: over the moves, on the board, and in the words of a move
const BESIDE = [...FIRST, ...STATUS.filter((k) => !FIRST.includes(k) && !ELSEWHERE.includes(k))]; // signs beside the name
const COLD = 3;          // so few matches left, and the ice is close to its goal
const THORNS = 14;       // spikes that are drawn on a health bar; the sign has the number
const ROW = 4;           // uses in a row that are drawn one by one
const NAMED = 8;         // so many letters of a long name say whose it is
const MARKS = USES < Infinity ? USES : 0; // one for every use that a move has in a turn
/** A coin for a swap pops up in the tray. */
const COIN_IN = [{ scale: 0, rotate: '-120deg' }, { scale: 1.3, rotate: '12deg', offset: 0.6 }, { scale: 1, rotate: '0deg' }];
/** The plate on the frame of the board turns over with the turn: with a bounce when it is mine. */
const FLIPS = {
  mine: [[{ transform: 'perspective(420px) rotateX(-92deg)' }, { transform: 'perspective(420px) rotateX(16deg) scale(1.16)', offset: 0.46 }, { transform: 'perspective(420px) rotateX(-6deg) scale(1.03)', offset: 0.74 }, { transform: 'none' }], 520],
  theirs: [[{ transform: 'perspective(420px) rotateX(92deg)' }, { transform: 'none' }], 300],
};

/** One spike on the edge of a health bar. */
const THORN = '<svg viewBox="0 0 16 28" preserveAspectRatio="none" aria-hidden="true"><path d="M8 2L14.500 28H1.500Z" fill="#ffd98a" stroke="#1b1636" stroke-width="2.500" stroke-linejoin="round"/><path d="M8 5L12.500 26H8Z" fill="#d0893a"/></svg>';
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
  let awake = false, pressed = false, alarm = 0, turned = 0;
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
  /** A gem, or any gem as long as nobody knows which colour it will be. */
  const gemOr = (g) => (GEM_NAMES[g] ? gem(g) : SIGNS.gems);
  const inBlood = (n) => `−${n}${SIGNS.heart}`;
  /** What a move asks for, see `askOf` in roster.js: '8+' takes everything from there on, and a trade gives something for it. */
  function askTag({ pay, all, get, health }) {
    const blood = health > 0 && el('b', { class: 'is-blood', html: inBlood(health) });
    if (allSame(pay)) return el('span', { class: 'mm-price is-all' }, el('b', { html: `${Object.values(pay)[0]}×` }), Object.keys(pay).map((g) => el('i', { html: gem(g) })), blood);
    const sum = (cost, more = '') => Object.entries(cost).map(([g, n]) => el('b', { html: `${n}${more}${gemOr(g)}` }));
    return el('span', { class: `mm-price${get ? ' is-trade' : ''}` }, sum(pay, all ? '+' : ''), get && [el('i', { html: SIGNS.to }), sum(get)], blood);
  }

  const loud = (words) => words.split(/(\d+(?:×\d+)?)/).map((part, i) => (i % 2 ? el('b', {}, part) : part));
  /** The full text, see about.js: name, price, and a line for everything that happens. The numbers stand out, and beside a sign the first sentence. */
  const fullText = (cards) => [cards].flat().map(({ title, cost, swap, all, get, health, lines, signs }) => el('div', { class: 'mm-full' },
    el('p', { class: 'mm-full__head' }, el('b', {}, title), cost && (swap ? priceTag(cost, swap) : askTag({ pay: cost, all, get, health }))),
    lines.map((line, i) => {
      const [, first, rest] = (signs && line.match(/^(.*?\.) (.*)$/)) || [];
      return el('p', { class: signs && 'has-sign' }, signs && el('i', { html: drawn(signs[i], gem) }), rest ? [el('b', {}, first), ' ', loud(rest)] : loud(line));
    })));
  const tips = createTips({ root: wrap, id: `${sheet}-tip`, draw: fullText, onHold: () => tiles.release() });
  /** The swaps of the next turn: a coin for each that is left, and an anchor for each that is not. */
  const nextSwaps = (n) => el('span', { class: 'mm-chip is-slow', role: 'img', 'aria-label': signCard('slow', n, { mine: true }).title }, Array.from({ length: SWAPS }, (_, i) => el('i', { html: i < SWAPS - n ? SIGNS.coin : SIGNS.anchor })));
  /** A sign of something that is running, with its card. */
  function running(key, n, seat) {
    const node = key === 'slow' ? nextSwaps(n) : chip(key, n), { grows = 0 } = shown.players[seat];
    if (key === 'burn' && grows) node.firstElementChild.innerHTML = SIGNS.grows; // a pile that goes up looks like one
    return tips.set(Object.assign(node, { tabIndex: 0 }), () => signCard(key, n, { ...who(seat), grows }));
  }

  const tones = (id) => { const { main, dark, light, text } = toneOf(id); return { '--tone': main, '--tone-dark': dark, '--tone-light': light, '--text': text ?? '#fff', '--loud': text ? '#8a0f3a' : 'var(--accent)' }; };
  const nameLine = (id, form) => { const { names, gems } = ROSTER[id]; return el('span', { class: 'mm-card__name' }, names[form], el('span', { class: 'mm-gems-of' }, (gems.length > 2 ? ['*'] : gems).map((g) => el('i', { html: gem(g) })))); }; // a rainbow gem for whoever takes everything

  /** A monster on offer: picture, name, both moves and what both evolutions do. */
  function card(id, props) {
    const { names } = ROSTER[id], mon = { id, evolved: 0 }, tone = toneOf(id).main, reader = { mine: true, arena: shown.arena };
    const node = el('button', { ...props, type: 'button', class: 'mm-card', style: tones(id) });
    const row = (price, name, words, about, cls = '', first = null) => tips.set(el('span', { class: `mm-row ${cls}` }, price, el('span', {}, first, el('b', {}, name), ' ', words.replace(/(\d) /g, '$1\u00a0'))), about, { by: 'mouse', beside: true, clear: () => node, tone });
    node.append(
      el('span', { class: 'mm-card__stage' }, portrait(id, LAST_FORM, 'is-shadow'), portrait(id, 0)), // what it can become looms on the wall behind it
      nameLine(id, 0),
      el('span', { class: 'mm-card__text' },
        movesOf(mon).map((m, k) => row(askTag(askOf(mon, k)), m.name, moveLine(mon, k), () => moveCard(mon, k, null, reader), '', askOf(mon, k).health > 0 && el('span', { class: 'mm-toll', html: inBlood(askOf(mon, k).health) }))), // small cards show the price in health in front of the words, larger ones below the rest of it
        row(priceTag({ B: EVOLVE_COST[0] }), names[1], nextLine(mon), () => evolveCard(mon, null, reader), 'is-evolve'),
        row(priceTag({ B: EVOLVE_COST[1] }), names[LAST_FORM], nextLine({ id, evolved: 1 }), () => lastCard(mon, null, reader), 'is-evolve is-last')),
      el('span', { class: 'mm-card__owner' }));
    return tips.set(node, () => allCards(mon, null, reader), { by: 'other', beside: true, tone });
  }

  // ---------------------------------------------------------------- choosing

  /** Whose turn it is, in large letters. It turns over when that changes, and stays quiet otherwise. `short` stands in where a name has no room. */
  function plate(tag, testid, short) {
    const name = el('span', { class: 'mm-plate__who' }), rest = el('span', { class: 'mm-plate__rest' }), node = el(tag, { class: 'mm-plate', role: 'status', 'data-testid': testid }, name, rest, el('span', { class: 'mm-plate__short' }, short));
    /** A name that is cut off can still be read if it is long. Of a short one nothing may be missing. */
    const fit = () => { node.classList.remove('is-tight'); const has = name.clientWidth, needs = name.scrollWidth; node.classList.toggle('is-tight', needs > has + 1 && (has / needs) * name.textContent.length < NAMED); };
    return { node, fit, say(mine, words) {
      const who = mine ? '' : nameOf(other), side = mine ? 'mine' : 'theirs';
      if (name.textContent === who && rest.textContent === words) return;
      name.textContent = who; rest.textContent = words;
      node.style.setProperty('--letters', who.length + words.length); // a long name is written a little smaller
      node.classList.toggle('is-blank', !words);
      fit();
      if (node.dataset.side !== side && busy) pace.run(node, FLIPS[side][0], { duration: FLIPS[side][1], easing: 'ease-out' });
      node.dataset.side = side;
    } };
  }

  const more = () => el('i', { class: 'mm-more', html: MORE });
  /** What the arena is about, as a button: its card opens with a click as well. */
  const arenaSign = (cls, testid, o) => tips.set(el('button', { class: cls, type: 'button', 'aria-expanded': 'false', 'data-testid': testid }), () => arenaCard(shown.arena), { click: true, tone: 'var(--light)', ...o });

  const pickPlate = plate('h2', 'pick-title', 'Their pick'), venue = arenaSign('mm-venue', 'pick-arena');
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
    const heart = el('i', { html: SIGNS.heart }), heals = el('span', { class: 'mm-chip' }, el('i', { html: gem('B') }), el('b', {}, `+${BERRY_HEALS}`), el('i', { html: SIGNS.heart })); // stands where the berries were as soon as they are of no other use
    const name = el('span', { class: 'mm-hud__name' }), value = el('b', { class: 'mm-hp__value', 'data-testid': `hp-${sideOf(seat)}` }), most = el('span', { class: 'mm-hp__max' });
    const shield = el('b', { class: 'mm-hp__shield', 'data-testid': `shield-${sideOf(seat)}` }, el('span', {})), signs = el('span', { class: 'mm-signs' }), berries = createStock(sheet, ['B'], 3);
    const bar = el('div', { class: 'mm-hp', role: 'meter', 'aria-valuemin': '0' },
      el('span', { class: 'mm-hp__text' }, heart, value, most),
      el('span', { class: 'mm-hp__track' }, el('i', { class: 'mm-hp__trail' }), el('i', { class: 'mm-hp__fill' }), shield, el('i', { class: 'mm-hp__burn' }))); // the last one: what burn will take of it
    const thorns = el('span', { class: 'mm-thorns', 'aria-hidden': 'true' });
    tips.set(bar, () => (shown?.players[seat].shield ? shieldCard(shown.players[seat].shield, who(seat)) : null));
    Object.assign(berries.node.dataset, { testid: `berries-${sideOf(seat)}` });
    berries.node.setAttribute('role', 'img');
    berries.node.prepend(heals);
    tips.set(berries.node, () => berryCard(who(seat), grown(shown.players[seat])));
    return { node: el('header', { class: `mm-hud is-${sideOf(seat)}` }, el('span', { class: 'mm-hud__line' }, name, signs, berries.node), el('div', { class: 'mm-life' }, thorns, bar)), name, heart, value, most, shield, signs, berries, bar, thorns, key: '' };
  }

  /** The price of a move, gem by gem: [colour, how many of it come before]. */
  const marksOf = (cost) => Object.entries(cost).flatMap(([g, n]) => Array.from({ length: n }, (_, j) => [g, j]));
  /**
   * Draws what a move asks for, and draws it anew when that is something else: a trade changes its colours. Whatever takes everything has a bar instead,
   * for all that can be there. And where there would be more gems than anybody counts, every colour has a number.
   */
  function draw(b, { pay, all, get, health }) {
    const key = JSON.stringify([pay, get, health]);
    if (b.ask === key) return;
    b.ask = key;
    const gems = marksOf(pay), long = !all && gems.length > 15;
    b.marks = all || long ? [] : gems.map(([g, j]) => ({ g, j, full: null, node: el('i', { html: gem(g, true) }) }));
    b.sums = all || long ? Object.entries(pay).map(([g, need]) => ({ g, need, has: -1, full: null, node: el('i', {}), fill: all && el('span', { class: 'mm-meter' }, el('i', {})), number: el('b', {}) })) : [];
    b.price.classList.toggle('is-many', b.marks.length > 8);
    b.price.classList.toggle('is-long', long);
    render(b.price, b.marks.map((x) => x.node), b.sums.map((x) => [x.node, x.fill, x.number]), get && [el('i', { class: 'mm-marks__to', html: SIGNS.to }), marksOf(get).map(([g]) => el('i', { html: gem(g) }))], health > 0 && el('span', { class: 'mm-blood' }, inHealth(health)));
    render(b.toll, health > 0 && inHealth(health)); // the same in front of the words, where the row of the price has no room
  }

  const inHealth = (n) => [el('i', { html: SIGNS.heart }), el('b', {}, `−${n}`)];

  /** One monster with its two moves. Mine are buttons, theirs show the same without being any. */
  function fighter(seat, m, mon) {
    const mine = seat === me, { names, gems, streak } = ROSTER[mon.id], tone = toneOf(mon.id).main, now = () => shown.players[seat].team[m];
    const art = portrait(mon.id, mon.evolved), name = el('span', {}), each = el('span', { class: 'mm-each' }), label = el('span', { class: 'mm-mon__name' }, name, each), evolveText = el('span', { class: 'mm-evolve__words' });
    const berries = el('span', { class: 'mm-marks' }), gate = el('span', { class: 'mm-gate', html: GATE_SVG });
    const plate = el('span', { class: 'mm-evolve' }, berries, evolveText);
    const stock = createStock(sheet, gems, 5, { flat: gems.length > 2 });
    stock.node.dataset.testid = `stock-${sideOf(seat)}-${m}`;
    const body = el('button', {
      class: 'mm-mon__body', type: 'button', 'data-testid': mine ? `evolve-${m}` : `enemy-${m}`,
      onclick: (ev) => { if (!mine) return peek(seat, m); if (!taken(ev)) return; if (!act({ type: 'evolve', m })) shake(body); },
    }, el('span', { class: 'mm-rock', html: ROCK_SVG }), el('span', { class: 'mm-stand' }, art, gate), stock.node, label, plate);
    tips.set(body, () => (mine || !terse() ? growCards : allCards)(now(), shown, who(seat)), { beside: true, tone });
    const buttons = movesOf(mon).map((move, k) => {
      const words = el('span', { class: 'mm-move__words' }), toll = el('span', { class: 'mm-blood is-lead' }), does = el('span', { class: 'mm-move__does' }, toll, words), price = el('span', { class: 'mm-marks' }), row = streak && !k ? el('span', { class: 'mm-streak' }) : null; // how often it was used in a row
      const blocked = el('i', { class: 'mm-tag', html: SIGNS.bridge, hidden: true }), stings = el('span', { class: 'mm-sting', hidden: true }, el('i', { html: SIGNS.spikes }), el('b', {})), mark = el('span', { class: 'mm-rank', 'aria-hidden': 'true' }); // the bridge of the enemy is up; what its spikes cost; so many evolutions have made it better
      const uses = el('span', { class: 'mm-uses', 'aria-hidden': 'true' }, Array.from({ length: MARKS }, () => el('i', {})));
      const node = el(mine ? 'button' : 'div', {
        class: `mm-move${k ? ' is-big' : ''}`, 'data-testid': `${mine ? 'move' : 'enemy-move'}-${m}-${k}`, ...(mine ? { type: 'button', onclick: (ev) => { if (taken(ev) && !act({ type: 'fire', m, k })) shake(node); } } : { role: 'img', tabindex: '0' }),
        style: tones(mon.id),
      }, el('b', { class: 'mm-move__name' }, move.name), does, el('span', { class: 'mm-cost' }, price, el('span', { class: 'mm-also' }, row, stings, blocked, mark)), uses);
      tips.set(node, () => moveCard(now(), k, shown, who(seat)), { tone });
      return { node, words, does, toll, price, streak: row, blocked, stings, mark, uses, left: null, marks: [], sums: [], ask: '' };
    });
    const frost = el('span', { class: 'mm-frost', hidden: true }); // over moves that are frozen
    const node = el('article', { class: 'mm-mon', 'data-monster': mon.id, 'aria-label': names[0] }, body, el('div', { class: 'mm-moves' }, buttons.map((b) => b.node), frost));
    return { id: mon.id, node, art, body, name, each, stock, evolveText, berries, buttons, frost, gate, form: -1 };
  }

  const huds = [hud(0), hud(1)];
  const teams = [[], []]; // fighters by seat, once the teams are known
  const sides = [0, 1].map((seat) => el('section', { class: `mm-side is-${sideOf(seat)}` }));
  const turnPlate = plate('p', 'turn', 'Their turn');
  const night = tips.set(el('p', { class: 'mm-night', role: 'img', tabindex: '0', 'data-testid': 'moon' }), () => moonCard(RED_MOON - shown.turns)); // turns until the red moon
  const news = el('p', { class: 'mm-news', 'aria-live': 'polite', 'data-testid': 'news' });
  const tray = createTray(), gains = el('span', { class: 'mm-gains' }), chains = el('span', { class: 'mm-chains', 'aria-hidden': 'true', hidden: true }, el('i', {}), el('i', {}));
  tiles.node.append(chains);
  // While there is ice: how many swaps still match something for whoever it holds up. Both see that number go down.
  const cold = tips.set(el('span', { class: 'mm-chip is-cold', role: 'img', tabindex: '0', 'data-testid': 'ice', hidden: true }, el('i', { html: SIGNS.snow }), el('b', {})), () => iceNow());
  const iceNow = () => (shown?.frost === null || !shown ? null : iceCard(matchesLeft(shown), who(shown.frost), nameOf(1 - shown.frost), !!shown.thin.length));
  tiles.node.addEventListener('pointerdown', () => { if (ready() && real.phase === 'battle' && real.turn === me && !real.swaps && real.less) shake(tray.node); }); // that is why nothing moves
  // The arena in the corner of the board: what a match of four sets off here.
  const place = arenaSign('mm-place', 'arena', { free: () => [tiles.node, huds[me].node] }), power = el('span', { class: 'mm-power', 'data-testid': 'power' });
  place.append(power, more());
  const history = createHistory({ sheet, me, nameOf, who, tips, toneOf, onToggle: () => tiles.release() });
  const endButton = el('button', { class: 'mm-end', type: 'button', 'data-testid': 'end-turn', onclick: (ev) => { if (taken(ev)) act({ type: 'end' }); } }, 'End turn');
  const dock = el('div', { class: 'mm-dock', 'data-result-dock': '', hidden: true });
  const battle = el('section', { class: 'mm-battle', 'aria-label': 'Battle', hidden: true },
    huds[me].node, huds[other].node,
    sides[me], el('div', { class: 'mm-table' }, el('div', { class: 'mm-crown' }, el('span', { class: 'mm-corner' }, place), turnPlate.node, el('span', { class: 'mm-corner is-right' }, gains, cold, night)), tiles.node, tray.node), sides[other], el('div', { class: 'mm-bar' }, el('span', { class: 'mm-bar__left' }, history.button, news), endButton), dock);

  const canvas = el('canvas', { class: 'mm-fx', hidden: true, 'aria-hidden': 'true' });
  const pops = el('div', { class: 'mm-pops', 'aria-hidden': 'true' });
  const curtain = el('div', { class: 'mm-curtain', 'aria-hidden': 'true', hidden: true }); // the stage for an evolution and for big moves
  const start = el('p', { class: 'mm-start', role: 'status', 'data-testid': 'start' }); // who starts: until the first touch, or for as long as it takes to read
  const look = el('div', { class: 'mm-look', hidden: true, onclick: () => { look.hidden = true; } });
  const scene = el('div', {}), answer = el('div', { class: 'mm-wake' }), flare = el('i', { class: 'mm-flare' }), moon = el('i', { class: 'mm-moon' });
  // The stage is what everything measures itself by. With the history beside it, it is just a little narrower.
  const stage = el('div', { class: 'mm-stage' },
    el('div', { class: 'mm-sky', 'aria-hidden': 'true' }, scene, answer, moon, el('i', { class: 'mm-lamp is-mine' }), el('i', { class: 'mm-lamp is-theirs' }), el('i', { class: 'mm-dusk is-mine' }), el('i', { class: 'mm-dusk is-theirs' }), flare),
    pickScreen, battle, start, curtain, canvas, pops, look);
  wrap.append(stage, history.panel, tips.node);
  root.append(wrap);

  /** Small screens show only the marks of an enemy. A click on it brings up everything. */
  const terse = () => stage.clientWidth < 560;
  /** Where a card is low, the name of the move gives way to a text of two lines (see .is-long). */
  const weigh = ({ node, does }) => node.classList.toggle('is-long', does.offsetHeight > 1.6 * parseFloat(getComputedStyle(does).lineHeight));
  const fit = () => { pickPlate.fit(); turnPlate.fit(); teams[other].forEach((f) => f.body.setAttribute('aria-disabled', String(!terse()))); teams.flat().forEach((f) => f.buttons.forEach(weigh)); };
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
    const { arena } = shown, { name, power: { four, five } } = ARENAS[arena];
    if (wrap.dataset.arena === arena) return;
    wrap.dataset.arena = arena;
    wrap.style.setProperty('--light', lightOf(arena));
    scene.innerHTML = sceneSVG(arena);
    answer.innerHTML = wakeSVG(arena);
    const line = (cls) => ([key, words]) => el('span', { class: `mm-venue__line ${cls}` }, el('i', { html: drawn(key, gem) }), words);
    render(power, [[LARGE, four], [LARGE + 1, five]].map(([n, does]) => el('span', {}, el('b', { class: 'mm-power__n' }, n), gifts(does, gem))));
    render(venue, el('span', { class: 'mm-venue__text' }, el('b', {}, name), powerLines(arena).map(line('')), specialOf(arena).map(line('is-special'))), more());
    const { title, lines } = arenaCard(arena);
    for (const node of [venue, place]) node.setAttribute('aria-label', [`${title}.`, ...lines].join(' '));
  }

  /** Ice looks different for whoever it holds up, and the number beside the board says how close it is to its goal. */
  function paintIce() {
    const n = matchesLeft(shown), was = cold.dataset.n;
    tiles.ice(n === null ? '' : sideOf(shown.frost));
    cold.hidden = n === null;
    if (n === null) return void delete cold.dataset.n;
    if (was === String(n)) return;
    cold.dataset.n = n;
    cold.lastChild.textContent = n;
    cold.classList.toggle('is-close', n <= COLD);
    const { title, lines } = iceNow();
    cold.setAttribute('aria-label', `${title}. ${lines[0]}`);
    if (was !== undefined) pace.run(cold, [{ scale: 1 }, { scale: n < Number(was) ? 1.3 : 1.12, offset: 0.35 }, { scale: 1 }], { duration: 360, easing: 'ease-out' });
  }
  /** Is there nothing to match for whoever is to move, because of ice? */
  const stuck = () => shown.frost !== null && shown.frost !== shown.turn && matchesLeft(shown) === 0;

  function paintHud(seat) {
    const h = huds[seat], p = shown.players[seat], whole = Math.max(p.max, p.hp + p.shield); // more than the maximum: the bar covers both
    h.name.textContent = nameOf(seat);
    h.value.textContent = p.hp;
    h.most.textContent = `/${p.max}`;
    h.bar.setAttribute('aria-valuenow', p.hp); h.bar.setAttribute('aria-valuemax', p.max); h.bar.setAttribute('aria-label', `Health of ${nameOf(seat)}`); h.bar.setAttribute('aria-valuetext', `${p.hp} of ${p.max}${p.shield ? `, ${p.shield} shield` : ''}`);
    if (p.shield) h.bar.tabIndex = 0; else h.bar.removeAttribute('tabindex'); // then there is a card to read
    h.node.style.setProperty('--hp', p.hp / whole); h.node.style.setProperty('--shield', p.shield / whole); h.node.style.setProperty('--burn', Math.min(p.burn, p.hp + p.shield) / whole);
    h.node.classList.toggle('is-burning', p.burn > 0);
    h.node.classList.toggle('is-low', p.hp / p.max < 0.25);
    h.shield.classList.toggle('is-none', !p.shield);
    h.shield.firstChild.textContent = p.shield || '';
    const heal = grown(p), stock = h.berries.node;
    h.berries.set({ B: p.berries });
    stock.classList.toggle('is-health', heal);
    stock.setAttribute('aria-label', heal ? berryCard(who(seat), true).title : h.berries.words() || 'No berries');
    if (heal || p.berries) stock.tabIndex = 0; else stock.removeAttribute('tabindex'); // there is something to point at
    const key = BESIDE.map((k) => p[k]).join();
    if (key === h.key) return;
    h.key = key;
    render(h.signs, BESIDE.filter((k) => p[k] && !(k === 'grows' && p.burn)).map((k) => running(k, p[k], seat))); // the pile itself says that it grows
    render(h.thorns, Array.from({ length: Math.min(THORNS, p.spikes) }, () => el('i', { html: THORN })));
  }

  /** Has one of the numbers in a text gone up? */
  const grew = (words, old) => { const [now, was] = [words, old].map((text) => text.match(/\d+/g)?.map(Number) ?? [0]); return now.length === was.length ? now.some((n, i) => n > was[i]) : now[0] > was[0]; };

  function paintMonster(seat, m) {
    const f = teams[seat][m], p = shown.players[seat], mon = p.team[m], mine = seat === me, { names } = ROSTER[mon.id], turning = shown.phase === 'battle' && shown.turn === seat;
    const form = mon.evolved, most = mostOf(shown.arena, mon, p.team), room = Object.values(most).join();
    if (f.room !== room) { f.room = room; f.stock.keep(most); } // its partner can make more of it
    if (f.form !== form) {
      if (f.form >= 0) f.art.become(form);
      f.form = form;
      f.name.textContent = names[form];
      f.node.dataset.form = form;
      render(f.each, gifts(everyOf(mon).flatMap((x) => x.does), gem));
      f.buttons.forEach((b, k) => render(b.mark, Array.from({ length: form }, (_, i) => i + 1).filter((x) => sharpened(mon.id, x).includes(k)).map(() => el('i', { html: SIGNS.star }))));
    }
    // what comes with the next form. Once there is none any more: all that has come. Where that is too much, only what the last form has brought is left of it (is-old)
    const words = form < LAST_FORM ? nextLine(mon, shown, seat) : hasLine(mon);
    if (f.evolveText.textContent !== words) {
      const parts = words.split('. '), before = form === LAST_FORM ? hasLine({ id: mon.id, evolved: form - 1 }).split('. ') : [], old = (part) => before.includes(part), span = (was, text) => el('span', { class: was ? 'is-old' : '' }, text);
      render(f.evolveText, parts.every(old) ? words : parts.flatMap((part, i) => [i > 0 && span(old(parts[i - 1]) || old(part), '. '), span(old(part), part)]));
    }
    f.stock.set(mon.charge);
    const price = EVOLVE_COST[form] ?? 0; // every form has its own, and the last one none
    while (f.berries.childElementCount !== price) if (f.berries.childElementCount < price) f.berries.append(el('i')); else f.berries.lastChild.remove();
    [...f.berries.children].forEach((b, i) => { const full = p.berries > i; if (b.dataset.full !== String(full)) { b.dataset.full = full; b.innerHTML = gem('B', !full); } });
    f.body.classList.toggle('is-ready', mine && turning && canGrow(shown, m));
    f.body.setAttribute('aria-label', [names[form], f.stock.words() || 'no charge', form === LAST_FORM ? words : `${mine ? 'Evolve: ' : ''}${words}`].filter(Boolean).join('. '));
    f.node.dataset.bridge = p.bridge && (p.bridge > 1 || turning ? 2 : 1); // nobody hits it in its own turn, so then it lies flat as well
    f.buttons.forEach((b, k) => {
      const words = moveLine(mon, k, shown, seat), ask = askOf(mon, k), old = b.words.textContent;
      if (old !== words) { // the numbers are always the ones that count now
        b.words.textContent = words;
        b.words.classList.toggle('is-boosted', mon.fired[k] < USES && words !== moveLine({ id: mon.id, evolved: form }, k));
        weigh(b);
        if (old && grew(words, old)) pace.run(b.does, [{ scale: 1.13 }, { scale: 1 }], { duration: 300, easing: 'ease-out' });
      }
      const left = USES - mon.fired[k];
      if (old !== words || b.left !== left) b.node.setAttribute('aria-label', `${movesOf(mon)[k].name}: ${words}${ask.health > 0 ? `. Costs ${ask.health} health` : ''}${left > 0 && left < USES ? `. Used ${mon.fired[k]} of ${USES} this turn` : ''}`);
      usesOf(b, left);
      draw(b, ask);
      for (const x of b.marks) {
        const now = mon.charge[x.g] > x.j;
        if (x.full === now) continue;
        const filled = now && x.full !== null;
        x.full = now;
        x.node.innerHTML = gem(x.g, !now);
        if (filled) pace.run(x.node, [{ scale: 1.9 }, { scale: 1 }], { duration: 320, easing: 'ease-out' });
      }
      for (const x of b.sums) {
        const { g, need, fill, number, node } = x, has = mon.charge[g], full = has >= need, share = (n) => Math.min(1, n / most[g]);
        if (fill) { fill.style.setProperty('--fill', share(has)); fill.style.setProperty('--need', share(need)); }
        if (x.has === has) continue;
        render(number, full && fill ? has : [el('span', {}, `${Math.min(has, need)}/`), need]); // where there is no room, the first of them goes
        if (x.full !== full) node.innerHTML = gem(g, !full && !fill);
        if (full && x.full === false) pace.run(number, [{ scale: 1.6 }, { scale: 1 }], { duration: 320, easing: 'ease-out' });
        Object.assign(x, { has, full });
      }
      if (b.streak) streakOf(b, mon.used, mon.used > 0 && !mon.warm);
      const against = shown.players[1 - seat].bridge, stopped = attacks(effectsOf(mon, k)) && (turning ? against === 1 : against > 0);
      b.blocked.hidden = !stopped;
      const costs = stingOf(mon, k, shown, seat);
      b.stings.hidden = !costs;
      b.stings.lastChild.textContent = `−${costs}`;
      const lit = shown.phase === 'battle' && (mine ? turning && canFire(shown, m, k) : left > 0 && [...b.marks, ...b.sums].every((x) => x.full));
      b.node.classList.toggle('is-ready', lit);
      if (mine) b.node.setAttribute('aria-disabled', String(!lit));
    });
    f.node.classList.toggle('is-held', p.held > 0);
    f.frost.hidden = !p.held;
    if (f.frost.dataset.n !== String(p.held)) { f.frost.dataset.n = p.held; render(f.frost, p.held ? running('held', p.held, seat) : null); }
    tips.refresh();
  }
  /** A light for every use that a move still has in this turn: one goes out with each of them, and with a new turn all are lit again. */
  function usesOf(b, left) {
    const was = b.left;
    if (left === was) return;
    b.left = left;
    b.node.dataset.uses = left;
    [...b.uses.children].forEach((mark, i) => {
      const on = i < left;
      mark.classList.toggle('is-used', !on);
      if (was === null || on === i < was) return;
      pace.run(mark, on ? [{ scale: 0 }, { scale: 1.7, offset: 0.5 }, { scale: 1 }] : [{ scale: 2.4, filter: 'brightness(1.6)' }, { scale: 0.7, offset: 0.7 }, { scale: 1 }], { duration: on ? 340 : 420, delay: on ? i * 110 : 0, easing: 'ease-out', fill: 'backwards' });
    });
  }
  /** A scratch for every use in a row. As long as there was none in this turn, all of them are at stake. */
  function streakOf({ streak }, n, loose) {
    if (streak.dataset.n !== String(n)) { streak.dataset.n = n; render(streak, n > ROW ? [el('i', { html: SIGNS.claw }), el('b', {}, `×${n}`)] : Array.from({ length: n }, () => el('i', { html: SIGNS.claw }))); }
    streak.classList.toggle('is-loose', loose);
  }

  function paintTurn() {
    const mine = shown.turn === me, over = shown.phase === 'over', swaps = over ? 0 : shown.swaps, less = over ? 0 : shown.less;
    const whose = over ? 'over' : mine ? 'mine' : 'theirs';
    if (wrap.dataset.turn !== whose) { wrap.dataset.turn = whose; turned = performance.now(); }
    turnPlate.say(mine, over ? '' : mine ? 'Your turn' : '\'s turn');
    tray.set(swaps, less).forEach((coin, i) => pace.run(coin.querySelector('.mm-coin__on'), COIN_IN, { duration: 340, delay: i * 90, easing: 'ease-out', fill: 'backwards' }));
    wrap.dataset.swaps = swaps;
    chains.hidden = swaps > 0 || less < SWAPS; // anchors hold all of them
    const { double, hot } = shown.players[shown.turn];
    tiles.wear('hot', 'B', !over && hot > 0); // for whoever has to fear them
    if (gains.dataset.n !== String(double)) { gains.dataset.n = double; render(gains, double ? running('double', double, shown.turn) : null); }
    const left = RED_MOON - shown.turns;
    if (night.dataset.n !== String(left)) {
      night.dataset.n = left;
      night.setAttribute('aria-label', [moonCard(left).title, ...moonCard(left).lines].join(' '));
      night.classList.toggle('is-red', left <= 0);
      render(night, el('i', {}), el('b', {}, left > 0 ? left : '×2'));
    }
    endButton.setAttribute('aria-disabled', String(!mine || over || !ready()));
    endButton.classList.toggle('is-next', mine && !over && (swaps === 0 || stuck())); // nobody has to look for a match that is not there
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
    paintIce();
    if (tiles.shown !== shown.board) tiles.paint(shown.board);
    tiles.thin(shown.thin);
    history.set(shown.log, shown.arena, shown.players.map((p) => p.team));
    tips.refresh();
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
    api, me, other, wrap: stage, tiles, tray, gains, power, flare, answer, pace, curtain, pops, start, news, huds, sheet, portrait, nameOf, sideOf, fx: createFx(canvas, pace),
    get teams() { return teams; }, get shown() { return shown; },
    paintHud, paintMonster, paintTurn, paintIce, paintAll, stuck,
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
      const evolved = next.last.steps.find((e) => e.t === 'evolve');
      if (evolved) tips.again(teams[next.last.seat][evolved.m]?.body); // its card says what has just happened
      if (next.turn !== before || shown.phase === 'over') awake = false;
    }
    busy = false;
    tell();
    tellSeats();
    if (!awake) wake(Math.max(WAKE_MS / 5, WAKE_MS - (performance.now() - turned) * pace.speed)); // whoever has seen for a while that it is their turn does not click by mistake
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
  const stir = createStir(wrap, calm);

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
      stir.stop();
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
/** The bridge in front of a monster, pulled up: it takes the first hit. Lying flat it is the same one, only low. */
const GATE_SVG = `<svg viewBox="0 0 200 100" preserveAspectRatio="none" aria-hidden="true"><path d="M14 40L4-34M186 40L196-34" stroke="#1b1636" stroke-width="9" stroke-linecap="round" fill="none"/><path d="M14 40L4-34M186 40L196-34" stroke="#aeb6d6" stroke-width="4.500" stroke-linecap="round" stroke-dasharray="7 6" fill="none"/>${
  [0, 1, 2, 3, 4].map((i) => `<path d="M${6 + i * 38} ${[12, 6, 9, 4, 10][i]}H${40 + i * 38}V100H${6 + i * 38}Z" fill="${i % 2 ? '#a9794a' : '#bd8a55'}" stroke="#1b1636" stroke-width="5" stroke-linejoin="round"/><path d="M${14 + i * 38} 22V92M${27 + i * 38} 30V84" stroke="#7a5233" stroke-width="2.500" stroke-linecap="round"/>`).join('')
}<path d="M4 34H196V47H4ZM4 74H196V87H4Z" fill="#7d86a8" stroke="#1b1636" stroke-width="4"/><path d="M6 37H194M6 77H194" stroke="#c5cce4" stroke-width="2.500"/>${[24, 62, 100, 138, 176].map((x) => `<circle cx="${x}" cy="40.500" r="3" fill="#1b1636"/><circle cx="${x}" cy="80.500" r="3" fill="#1b1636"/>`).join('')}</svg>`;
