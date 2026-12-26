// Packmates on screen: my partner's board above mine, my shop at the bottom, my partner's shop at the top. This file builds the page, keeps it in step
// with the state and says what happens. Choosing and dragging are in hand.js. The page is in one of three modes:
//   now     picking, or shopping in the morning. Both players see at once what the other one does
//   fight   the last fight is played back (play.js), for this screen only
//   after   what is left of it. If it was won, the spoils lie on top of it. The next morning waits for nobody
// The big moments (moments.js) lie over all of it: a new floor, an evolution, a trophy. They only tell what has happened already, so the state never waits.
import { el, render } from '../../core/dom.js';
import { FOOD, GIFT, NO_ROOM_LINE, RULE, SPOIL, TYPE, ability, angryLine, eggCard, eggFrom, evolves, foeCard, foodCard, foodLine, glowLine, nameOf, petCard, purseCard, refusal, regionName, relicCard, swapLine, trickLine, LEVEL } from './about.js';
import { createAlbum } from './album.js';
import { counter } from './art/counter.js';
import { creature, isCreature, isDrawn, loadCreature } from './art/creatures.js';
import { createLand } from './art/lands.js';
import { figure, inSpareTime, isPainted } from './art/picture.js';
import { SIGNS, TABLE, THINGS, landSign, ruleSign, tierBadge, typeBadge } from './art/things.js';
import { fight, mimicOf } from './fight.js';
import { PILLOW } from './art/more.js';
import { createHand, gainSign, gainText } from './hand.js';
import { DAYS, NEST, PRICE, ROLL, ROOM, canMatch, floorOf, foesOf, heartsOf, kindsOf, reduce, stepOf } from './logic.js';
import { createMoments } from './moments.js';
import { PICKING, createOffer } from './offer.js';
import { createPace } from './pace.js';
import { createBattle } from './play.js';
import { FOODS, PETS, RELICS, SPROUT, STEPS, WILD, formOf, isPet, isRelic } from './roster.js';
import { createScene, numbers, write } from './scene.js';
import { createTips } from './tip.js';
import { duelLines } from './versus.js';
import { vetted } from './vet.js';
import { createWatch } from './watch.js';

const WAKE_MS = 300;  // my buttons wake up this long after the page has changed: a click aimed at the moment before must not count
const LONG_WAKE = 700; // after a fight, so that the second half of a double click on "Skip" takes nothing
const COMING_MS = 800; // so long a button that has just appeared takes nothing: somebody may still be pressing what stood there before
const FINALE = 700;    // so long at least the end of a fight stands there before anything lies over it
const GATHER_MS = 4000; // longer than that nobody waits for the drawings when a page opens
const SHOWN = 'mp.packmates.shown'; // in this tab: which fight it has shown, and whether to its end
const CLIMB = ['match', 'honey', 'forge', 'evolve'];
const RACKS = ['pets', 'goods']; // of a shop: goods are food, and whatever costs nothing
const KINDS = ['easy', 'elite', 'boss'], KIND = ['Easy', 'Elite', 'Boss'];

/** Whose rule that is. */
const rulerOf = (rule) => Object.keys(WILD).find((id) => WILD[id].rule === rule);

let mounts = 0;

export function mount(root, api) {
  const me = api.seat, other = api.other, still = matchMedia('(prefers-reduced-motion: reduce)');
  const pace = createPace(still), prefix = `pm${++mounts}`; // ids inside the page have to be unique

  let real = null;        // the state as the session has it
  let state = null;       // the same, vetted
  let mode = 'now';
  let battle = null;      // the one that is being played or looked back on
  let watched = '';       // the last fight that was played, or was over before this page came
  let awake = false, pressed = false, alarm = 0, runs = 0, ended = false, keys = false; // keys: the last thing somebody did here was on the keyboard
  let size = '';          // of the stage, see reshape
  let placed = null;      // where the page itself has put the focus, see refocus
  let dawned = [];        // what the morning after a lost fight has brought: that waits until I am there
  let starring = null;    // the star of the fight is falling right now, and the spoils wait for it: call it to end that
  let copies = 0;
  const played = new Set(), ready = new Set(); // what the log has already told. Which evolutions have been fetched already

  const nameFor = (seat) => api.players?.[seat]?.name || `Player ${seat + 1}`;
  const friendOf = (seat) => (seat === me ? nameFor(other) : 'you'), ownerOf = (seat) => (seat === me ? 'you' : nameFor(seat)); // what is said is said to me
  const sideOf = (seat) => (seat === me ? 'mine' : 'theirs');
  const nightOf = (b) => (b ? String(b.morning) : ''); // which fight that is: there is one after every morning
  /** How far this tab has shown a fight: 'on' or 'over'. A page that is loaded anew in the middle of one plays it again, instead of telling how it ended. */
  const shownTo = (b, how) => { try { const key = `${String(real.seed).slice(0, 60)}.${nightOf(b)}.`, kept = sessionStorage.getItem(SHOWN) ?? ''; if (how) sessionStorage.setItem(SHOWN, key + how); return kept.startsWith(key) ? kept.slice(key.length) : ''; } catch { return ''; } };

  // ---------------------------------------------------------------- the page

  const stage = el('div', { class: 'pm-stage' });
  const scene = createScene({ pace, prefix, onPress: (u, ev) => hand.press(u, ev), room: () => stage.getBoundingClientRect() });
  const drawn = { sound: (name) => api.sound(name), draw: (id, form) => creature(id, form, `${prefix}m${++copies}`), load: loadCreature };
  const moments = createMoments({ box: stage, pace: createPace(still), ...drawn }), album = createAlbum(drawn);

  const coming = new Map(); // a button that has just appeared -> what brings it here
  let begun = null;         // the button on which the finger has gone down
  /** A button of the bar. A press counts on the one on which it has begun, and on nothing that is only coming. */
  const button = (cls, testid, onclick, ...inside) => {
    const node = el('button', { type: 'button', class: `pm-btn ${cls}`, 'data-testid': testid, onpointerdown: () => { if (!coming.has(node)) begun = node; }, onclick: (ev) => { if (coming.has(node) || (ev.detail && begun !== node)) ev.stopPropagation(); else onclick(ev); } }, ...inside);
    return node;
  };
  /** Somebody may still be pressing what stood there a moment ago. So one sees that this one is only coming, and until it is here it takes nothing. */
  function come(node, ms = COMING_MS) {
    clearTimeout(coming.get(node));
    node.setAttribute('aria-disabled', 'true'); node.classList.remove('is-coming'); node.style.setProperty('--come', `${ms / pace.test}ms`); node.classList.add('is-coming');
    coming.set(node, setTimeout(here, ms / pace.test, node));
  }
  function here(node) { clearTimeout(coming.get(node)); coming.delete(node); node.classList.remove('is-coming'); node.removeAttribute('aria-disabled'); }
  function appear(node, on, ms) { if (node.hidden === !on) return; node.hidden = !on; if (on) come(node, ms); else here(node); }

  function makeLane(seat) {
    const side = sideOf(seat), pets = el('div', { class: 'pm-pets' }), foes = el('div', { class: 'pm-foes' }), relics = el('div', { class: 'pm-relics' }), name = el('span', {}), trick = el('p', { class: 'pm-trick' });
    const spots = Array.from({ length: ROOM }, (_, i) => el('button', { type: 'button', class: `pm-spot${i === ROOM - 1 ? ' is-rest' : ''}`, tabindex: -1, 'data-testid': `spot-${side}-${i}`, 'aria-label': i === ROOM - 1 ? 'Resting place' : `Place ${i + 1}`, onclick: (ev) => hand.pressPlace(ev) }, i === ROOM - 1 && el('i', { html: PILLOW })));
    const shelf = seat === other && el('button', { type: 'button', class: 'pm-spot is-shelf', tabindex: -1, 'data-testid': 'spot-relic', 'aria-label': 'Beside their relics', onclick: (ev) => hand.pressPlace(ev) });
    const tag = el('p', { class: 'pm-name', 'data-testid': `name-${side}` }, name, el('i', { html: SIGNS.tick })), head = el('div', { class: 'pm-head' }, tag, relics), duel = el('span', { class: 'pm-duel', 'data-testid': `duel-${side}` });
    const node = el('section', { class: `pm-lane is-${side}`, 'data-testid': `lane-${side}`, onclick: (ev) => hand.pressPlace(ev) }, el('i', { class: 'pm-ground' }), el('i', { class: 'pm-meet', 'aria-hidden': 'true' }), head, trick, foes, pets, duel);
    return { seat, node, pets, foes, head, relics, spots, shelf, name, tag, trick, duel };
  }
  const lanes = [0, 1].map(makeLane); // by seat

  function makeMarket(seat) {
    const side = sideOf(seat), racks = Object.fromEntries(RACKS.map((x) => [x, el('div', { class: `pm-rack is-${x}` })])), stall = el('div', { class: 'pm-stall' }, Object.values(racks)), count = el('b', {}), flag = el('span', { class: 'pm-one__flag' }), plus = el('span', { class: 'pm-one__gift' }), hatch = el('span', { class: 'pm-one__gift is-egg' }), sale = el('p', { class: 'pm-sell', 'aria-hidden': 'true' });
    const purse = el('button', { type: 'button', class: 'pm-purse', 'data-testid': `gold-${side}`, onclick: (ev) => hand.press('coin', ev, seat) }, el('i', { html: SIGNS.coin }), count, plus, flag);
    const gaps = Object.fromEntries(RACKS.map((x) => [x, Array.from({ length: 20 }, () => el('span', { class: 'pm-gap', 'aria-hidden': 'true' }))])), wood = el('div', { class: 'pm-counter' });
    const node = el('section', { class: `pm-market is-${side}`, 'data-testid': `shop-${side}`, onclick: (ev) => hand.pressPlace(ev) }, wood, seat === other && purse, stall, hatch, seat === me && sale);
    return { seat, node, stall, racks, purse, count, flag, plus, hatch, sale, gaps, wood, nest: [], many: [0, 0], morning: -1 };
  }
  const markets = [0, 1].map(makeMarket);

  const stops = KINDS.map((kind, step) => { const face = el('span', { class: 'pm-stop__face' }), node = el('button', { type: 'button', class: `pm-stop is-${kind}`, 'data-testid': `stop-${step}`, onclick: () => tips.open(node) }, face, el('i', { html: SIGNS[kind] })); return { node, face, step, id: '' }; });
  const floorName = el('b', { class: 'pm-floor', 'data-testid': 'floor' }), count9 = el('span', { class: 'pm-count', role: 'img', 'data-testid': 'count' }), rules = el('div', { class: 'pm-rules' }), hearts = el('p', { class: 'pm-hearts', role: 'img', 'data-testid': 'hearts' });
  const top = el('header', { class: 'pm-top' }, el('div', { class: 'pm-route' }, floorName, count9, stops.map((s) => s.node)), rules, hearts);

  const news = el('p', { class: 'pm-news', role: 'status', 'data-testid': 'news' }), rollText = el('span', { class: 'pm-price' });
  const rollButton = button('is-roll', 'roll', (ev) => { if (taken(ev)) { const roll = { type: 'roll', n: state.teams[me].shop.n }; if (!act(roll, true)) no(rollButton, why(roll)); } }, el('i', { html: SIGNS.roll }), 'Roll', rollText);
  const sellButton = button('is-sell', 'sell', (ev) => { ev.stopPropagation(); hand.pressSell(ev); }), pinButton = button('is-pin', 'pin', (ev) => { ev.stopPropagation(); hand.pressPin(ev); }, el('i', { html: SIGNS.pin }), el('span', {}, 'Pin'));
  const readyButton = button('is-main', 'ready', (ev) => { if (taken(ev)) act({ type: 'ready', on: !state.teams[me].ready, morning: state.morning }); }, el('i', { html: SIGNS.tick }), el('span', {}, 'Ready'));
  const nextButton = button('is-main', 'next', (ev) => { if (taken(ev, 'after')) leave(); }, 'Next morning');
  const againButton = button('', 'again', (ev) => { if (battle && taken(ev, 'after')) start(battle); }, el('i', { html: SIGNS.again }), 'Again');
  /** Who wants it: a tick in their colour, by seat. */
  const ticks = () => [0, 1].map((seat) => el('i', { class: 'pm-btn__who', 'data-side': sideOf(seat), html: SIGNS.tick, hidden: true })), fastTicks = ticks(), skipTicks = ticks();
  const fastButton = button('', 'fast', () => fightView.wantFast(), el('i', { html: SIGNS.fast }), '×2', fastTicks);
  fastButton.setAttribute('aria-label', 'Double speed');
  const skipButton = button('', 'skip', (ev) => { if (taken(ev, 'fight')) fightView.wantSkip(); }, el('i', { html: SIGNS.skip }), 'Skip', skipTicks); // it ends as soon as both want that
  const askButton = button('is-ask', '', (ev) => { ev.stopPropagation(); hand.pressAsk(ev); }); // "Please" or "Swap"
  for (const b of [sellButton, pinButton, askButton, againButton, readyButton, nextButton]) b.hidden = true;
  const bar = el('footer', { class: 'pm-bar' }, markets[me].purse, rollButton, pinButton, sellButton, askButton, skipButton, fastButton, news, againButton, readyButton, nextButton); // on one side what belongs to a fight that goes on, on the other side what ends something

  const land = createLand({ pace, id: prefix });
  const bigBox = el('div', { class: 'pm-big' }), bigTrick = el('p', { class: 'pm-trick is-big' }), washed = el('div', { class: 'pm-beach__thing' }), beach = el('div', { class: 'pm-beach', 'data-testid': 'beach' }, el('i', { html: TABLE.sand }), washed);
  const field = el('main', { class: 'pm-field' }, land.node, lanes[other].node, bigBox, bigTrick, lanes[me].node, beach);
  const arena = el('div', { class: 'pm-arena', 'data-testid': 'arena' }), verdict = el('div', { class: 'pm-verdict', role: 'status', 'data-testid': 'verdict' });
  const pops = el('div', { class: 'pm-pops', 'aria-hidden': 'true' });
  const kindOf = (c) => c.type && el('span', { class: 'pm-kind' }, el('i', { html: typeBadge(c.type) }), c.tier > 0 && el('i', { html: tierBadge(c.tier) }));
  const tips = createTips({ root: stage, id: `${prefix}-tip`, busy: () => hand.byKeys, draw: (c) => el('div', { class: `pm-card${c.face ? ' has-face' : ''}` }, c.face && el('span', { class: 'pm-card__face' }, scene.portrait(c.face.id, formOf(c.face.steps ?? 0))), el('p', { class: 'pm-card__head' }, kindOf(c), el('b', {}, c.title), c.note && el('small', {}, c.note), c.hp != null && numbers(c.atk, c.hp).node), c.lines.map((x) => el('p', {}, x))) });
  const offer = createOffer({ me, other, scene, moments, album, prefix, friend: () => nameFor(other), kindOf, explain: (node, foods) => tips.set(node, () => ({ title: SPOIL.basket[0], lines: [...new Set(foods.map((x) => x.id))].map((id) => [el('b', {}, FOOD[id][0]), ` ${foodLine(id)}`]) })),
    onPick: (id, ev) => { const card = ev.currentTarget; if (!taken(ev, mode)) return; tips.open(card); if (state.picks[me] !== id && !act({ type: 'pick', id }, true)) no(card, why({ type: 'pick', id })); } });
  stage.append(field, arena, top, markets[other].node, markets[me].node, bar, offer.node, verdict, pops, tips.node);
  for (const n of stage.children) n.classList.add('pm-part'); // these get the measures of the page, see style.css
  const wrap = el('div', { class: 'g-packmates pm', 'data-testid': 'packmates' }, stage);
  root.append(wrap);
  tips.set(markets[me].purse, () => purseCard(state.teams[me].line));
  tips.set(markets[other].purse, () => ({ title: `${nameFor(other)}'s coins`, lines: [] }), 'theirs');
  for (const s of stops) tips.set(s.node, () => stopCard(s.step), 'route');

  // ---------------------------------------------------------------- who is where

  const camp = () => mode === 'now' && state?.phase === 'camp';
  const shownDay = () => (state.battle && (mode !== 'now' || state.phase === 'spoils') ? (battle ?? state.battle).day : state.day);
  const lineOf = (seat) => state.teams[seat].line;
  /** With a big one before both lines, the first pet of one line hits before that of the other: 1 or 2, and 0 for everybody else. */
  const turnOf = (seat, i) => (!i && state.foes.together && lineOf(0).length && lineOf(1).length ? seat + 1 : 0);
  /** The pets of a line as they fight: a chameleon behind Prismite is strong against everybody, too. */
  const fightersOf = (seat) => lineOf(seat).map((p, i, line) => (mimicOf(line, i)?.key === 'prism' ? { ...p, prism: true } : p));
  /** Every pet that could meet a wild one: both lines, my shop, and the one on the beach. */
  const petsNow = () => [...fightersOf(0), ...fightersOf(1), ...[...state.teams[me].shop.pets, state.beach].filter((x) => x && isPet(x.id)).map(petOf)];

  /** Something on the table by its name: { place, seat, x, i, cost, pins }. What belongs to nobody has the seat -1. */
  function find(u) {
    if (!state) return null;
    for (const seat of [0, 1]) {
      const t = state.teams[seat], { shop } = t;
      for (const [place, row, cost, stall] of [['line', t.line], ['shop', shop.pets, PRICE, true], ['food', shop.foods, -1, true], ['egg', shop.eggs, 0], ['food', shop.treats, 0], ['relic', t.relics]]) {
        const i = row.findIndex((x) => x && (x.u ?? x.id) === u);
        if (i >= 0) return { place, seat, x: row[i], i, cost: cost === -1 ? FOODS[row[i].id].cost : cost, stall: !!stall, pins: !!stall && seat === me };
      }
    }
    if (state.beach?.u === u) return { place: isPet(state.beach.id) ? 'shop' : 'food', seat: -1, x: state.beach, i: 0, cost: 0 };
    const { together, boards } = state.foes;
    for (const board of [0, 1]) { const x = boards[board].find((m) => m.u === u); if (x) return { place: 'foe', seat: together ? -1 : board, x, i: 0 }; }
    return null;
  }
  const phone = () => state.teams[me].relics.find((r) => r.id === 'phone');
  /** Whether I may take it: my things, what lies on the beach, and with the shell phone what is in my partner's shop. */
  const usable = (f) => f.seat === me || (f.seat === -1 && f.place !== 'foe') || (!!f.stall && camp() && !!phone());
  const costOf = (f) => (f.seat === other && phone() && !phone().used ? Math.min(f.cost, RELICS.phone) : f.cost);

  /** Whose starter it is, if it is one: only their shop has it. */
  const starterOf = (id) => { const seat = state.starters.indexOf(id); return seat < 0 ? '' : ownerOf(seat); };
  function cardFor(u) {
    if (mode !== 'now') return cardInFight(u);
    const f = find(u);
    if (!f) return null;
    if (f.place === 'line') { const card = petCard(f.x, friendOf(f.seat), { starter: starterOf(f.x.id) }); if (PETS[f.x.id].can.mimic && f.i < ROOM - 1) card.lines.splice(1, 0, copyLine(mimicOf(lineOf(f.seat), f.i)?.id, f.x.steps, f.seat)); if (!f.i) card.lines.push(...duelLines(f.x, state.foes.boards[f.seat][0])); if (turnOf(f.seat, f.i)) card.lines.push(turnOf(f.seat, f.i) === 1 ? 'Hits first.' : 'Hits second.'); if (f.i === ROOM - 1) card.lines.push('Rests here and does not fight.'); card.lines.push(...deals(u)); return card; }
    if (f.place === 'shop') return petCard(f.x, friendOf(f.seat === other ? other : me), { shop: true, starter: starterOf(f.x.id) });
    if (f.place === 'egg') { const from = whyEgg(u, f.seat), card = crowded() && petCard(petOf(f.x), friendOf(me), { shop: true }); return card ? { ...card, note: 'in this egg', face: f.x, lines: [...card.lines, from].filter(Boolean) } : eggCard(f.x, from); }
    if (f.place === 'food') return foodCard(f.x.id, costOf(f));
    return f.place === 'relic' ? relicCard(f.x, friendOf(f.seat), ownerOf(f.seat)) : foeCard(f.x);
  }
  /** What a chameleon copies right now, or has copied in this battle. */
  const copyLine = (id, steps, seat) => (id ? [el('b', {}, `As ${nameOf(id, formOf(steps))}`), ` ${ability({ id, steps }, friendOf(seat)).replace(/^Battle begins: ./, (x) => x.at(-1).toUpperCase())}`] : 'Nothing to copy now.');
  const whyEgg = (u, seat) => eggFrom(u, [...lineOf(0), ...lineOf(1)], friendOf(seat));
  /** Nobody has a place left. Then one has to know who is in an egg: whom would one give up for it? */
  const crowded = () => [0, 1].every((seat) => lineOf(seat).length >= ROOM);
  /** Who offers what for this one, or it for what. */
  const deals = (u) => (camp() ? [me, other].map((seat) => { const { offer } = state.teams[seat]; return offer && (offer.u === u || offer.for === u) && swapLine(ownerOf(seat), find(offer.u).x, find(offer.for).x); }).filter(Boolean) : []);
  /** Where its card opens: over what nobody needs while they look at it. The same place for everything of a kind. */
  function cardAt(u) {
    if (mode !== 'now') { const at = fightView.spot(u), b = stage.getBoundingClientRect(); return at && at.top + at.height / 2 < b.top + b.height / 2 ? 'theirs' : 'mine'; }
    const f = find(u);
    return f?.seat === other ? 'theirs' : ['shop', 'food', 'egg'].includes(f?.place) ? 'shop' : 'mine';
  }
  /** The same during a fight, with the numbers of this moment. */
  function cardInFight(u) {
    if (!battle) return null;
    if (isRelic(u)) { const seat = battle.relics[0].includes(u) ? 0 : 1; return relicCard({ id: u }, friendOf(seat), ownerOf(seat)); }
    const now = fightView.look(u), p = battle.lines.flat().find((x) => x.u === u), id = now?.id ?? p?.id;
    if (p) {
      const seat = battle.lines[0].includes(p) ? 0 : 1, card = petCard({ ...p, chili: 0, nut: 0, as: null, sent: false, ...(now && { atk: now.atk, hp: Math.max(0, now.hp) }) }, friendOf(seat), { fighting: true, starter: starterOf(p.id) });
      if (PETS[p.id].can.mimic && battle.lines[seat].indexOf(p) < ROOM - 1) card.lines.push(copyLine(fight(battle).steps.find((e) => e.key === 'mimic' && e.by === u)?.like, p.steps, seat));
      return card;
    }
    if (!now || !isCreature(id)) return null;
    return id === SPROUT.id ? petCard({ id, atk: now.atk, hp: now.hp }) : foeCard({ ...now, hp: Math.max(0, now.hp) });
  }
  /** What waits at a stop of this floor. */
  function stopCard(step) {
    const { together, boards } = foesOf(state, floorOf(shownDay()) * 3 + step), special = (together ? boards[0] : boards.flat()).find((m) => WILD[m.id].kind !== 'small');
    if (special) return { ...foeCard(special), note: KIND[step] };
    return { title: `${KIND[step]} fight`, lines: boards.map((row) => [...new Set(row.map((m) => m.id))].map((id) => `${row.filter((m) => m.id === id).length} ${nameOf(id)}, ${TYPE[WILD[id].type]}`).join('. ')) };
  }

  // ---------------------------------------------------------------- painting

  const itemKind = (x) => (isPet(x.id) ? 'pet' : 'food'), petOf = (x) => ({ steps: 0, chili: 0, nut: 0, as: null, ...x });
  /** What costs nothing lies where it came to lie until somebody takes it, and something new takes the first free place. */
  function nestOf(market, list) {
    const nest = market.nest.map((u) => (list.includes(u) ? u : null));
    for (const u of list) if (!nest.includes(u)) { const i = nest.indexOf(null); nest[i < 0 ? nest.length : i] = u; }
    while (nest.length && !nest.at(-1)) nest.pop();
    return (market.nest = nest);
  }
  function paint(ms = 420, high, still, from) {
    const { teams, foes: { together, boards } } = state, plan = [], open = camp();
    for (const lane of lanes) {
      const { seat } = lane, t = teams[seat], market = markets[seat], line = open ? t.line : [];
      for (const p of line) scene.ensure({ ...p, kind: 'pet' });
      if (open) for (const r of t.relics) scene.ensure({ ...r, u: r.id, kind: 'relic' });
      if (open) for (const m of boards[seat]) scene.ensure({ ...m, kind: 'wild' });
      const stall = open ? [...t.shop.pets, ...t.shop.foods] : [], free = open ? [...t.shop.eggs.map((x) => ({ ...x, kind: 'egg' })), ...t.shop.treats] : [];
      for (const x of [...stall, ...free]) if (x) scene.ensure({ ...(x.kind ? x : petOf(x)), kind: x.kind ?? itemKind(x) });
      plan.push([lane.pets, open ? [...line.map((p) => p.u), ...lane.spots.slice(line.length)] : []], [lane.foes, open && !together ? boards[seat].map((m) => m.u) : []], [lane.relics, open ? [...t.relics.map((r) => r.id), ...(lane.shelf ? [lane.shelf] : [])] : []]);
      const foods = open ? t.shop.foods.map((x) => x?.u) : [], nest = nestOf(market, free.map((x) => x.u)), rows = { pets: open ? t.shop.pets.map((x) => x?.u) : [], goods: [...foods, ...nest] };
      market.gaps.goods.forEach((n, i) => n.classList.toggle('is-bare', i >= foods.length));
      for (const x of RACKS) plan.push([market.racks[x], rows[x].map((u, i) => u ?? market.gaps[x][i])]);
      const goods = foods.length + Math.max(NEST, nest.length); // an egg that comes later finds its place, and nothing else moves
      market.many = [rows.pets.length, market.morning === state.morning ? Math.max(goods, market.many[1]) : goods, foods.length]; // for the rest of the day nothing grows back into a place that was given up
      market.morning = state.morning;
    }
    if (open && state.beach) scene.ensure({ ...petOf(state.beach), kind: itemKind(state.beach) });
    plan.push([bigBox, open && together ? [boards[0][0].u] : []], [washed, open && state.beach ? [state.beach.u] : []]);
    const woken = open ? [0, 1].map(lineOf).filter((line) => line.length < ROOM).flat().map((p) => p.u).filter((u) => scene.get(u).node.classList.contains('is-resting')) : []; // one has left, and whoever rested takes a place in the line
    scene.settle(plan, { ms, high, woken: new Set(woken), layout: paintPage, held: hand.held, still, from, dress() { if (open) { for (const seat of [0, 1]) paintTeam(seat); paintFoes(); paintBeach(); } hand.refresh(); } });
    watch.refresh();
    tips.refresh();
    if (!open) return;
    stockUp();
    fightView.prepare({ lines: teams.map((t) => t.line), relics: teams.map((t) => t.relics.map((r) => r.id)), foes: state.foes, rules: state.route[floorOf(state.day)].rules, day: state.day }); // what this evening needs is painted while we choose
  }

  function dress(u, testid, seat, { free = false, poor = false } = {}) {
    const token = scene.get(u), wished = seat >= 0 && state.teams[1 - seat].wish === u;
    token.node.dataset.testid = testid;
    token.flag(wished ? sideOf(1 - seat) : '', 'Please');
    token.node.classList.toggle('is-free', free);
    token.node.classList.toggle('is-poor', poor);
    tips.set(token.node, () => cardFor(u), () => cardAt(u));
    return token;
  }
  const marry = (token, side) => token.twin(side, side === 'theirs' ? ([...nameFor(other)][0] ?? '').toUpperCase() : '');
  function paintTeam(seat) {
    const side = sideOf(seat), t = state.teams[seat], mine = seat === me;
    const { offer } = state.teams[1 - seat], from = sideOf(1 - seat);
    lineOf(seat).forEach((p, i) => { const token = dress(p.u, `pet-${side}-${i}`, seat, { free: mine }); token.turn = turnOf(seat, i); token.show(p); token.tag(''); token.twin(''); token.pinned(false); token.came(p.sent ? from : ''); token.deal(from, offer?.for === p.u ? find(offer.u).x : null); token.rest(i === ROOM - 1); if (evolves(p.steps)) comingUp(p); });
    lanes[seat].relics.dataset.rows = Math.max(1, Math.ceil(t.relics.length / 4));
    for (const r of t.relics) { const token = dress(r.id, `relic-${r.id}`, seat, { free: mine && !r.sent }); token.show(r); token.came(r.sent ? from : ''); scene.get(r.id).node.classList.toggle('is-used', r.used); }
    const { pets, foods, eggs, treats } = t.shop, buyer = state.teams[phone() ? me : seat];
    const price = (x, testid) => { const cost = costOf(find(x.u)), token = dress(x.u, testid, seat, { free: mine || !!phone(), poor: buyer.gold < cost }); token.tag(String(cost), 'coin'); token.pinned(!!x.pinned); return token; };
    /** There is a match for it: on its own side first, then over there. */
    const twin = (x) => { const at = [seat, 1 - seat].find((s) => state.teams[s].line.some((p) => canMatch(p, x))); return at === undefined ? '' : sideOf(at); };
    pets.forEach((x, i) => { if (!x) return; const p = petOf(x), token = price(x, `shop-${side}-${i}`); token.show(p); token.moon(''); token.ahead(false); marry(token, twin(p)); token.rest(false); });
    foods.forEach((x, i) => { if (x) price(x, `food-${side}-${i}`).show(x); });
    const extra = (x, testid) => { dress(x.u, testid, seat, { free: mine }).show(x); };
    eggs.forEach((x, i) => { extra(x, `egg-${side}-${i}`); comingOut(x); });
    treats.forEach((x, i) => extra(x, `treat-${side}-${i}`));
    const market = markets[seat], key = state.teams[1 - seat].wish === 'coin' ? 'please' : '';
    market.purse.setAttribute('aria-label', `${mine ? 'Your' : `${nameFor(seat)}'s`} coins: ${t.gold}`);
    market.purse.classList.toggle('is-free', mine && t.gold > 0);
    market.node.classList.toggle('is-open', !mine && !!phone());
    if (market.flag.dataset.key !== key) { market.flag.dataset.key = key; market.flag.dataset.side = sideOf(1 - seat); render(market.flag, key && [el('i', { html: SIGNS.wish }), el('span', {}, 'Please')]); }
  }
  function paintFoes() {
    const { together, boards } = state.foes, told = (row) => row.filter((m) => WILD[m.id].kind === 'elite').map((m) => trickLine(m.id))[0] ?? '';
    for (const { seat, trick } of lanes) {
      if (!together) boards[seat].forEach((m, i) => dress(m.u, `foe-${sideOf(seat)}-${i}`, -1).show(m));
      write(trick, together ? '' : told(boards[seat]));
    }
    if (together) dress(boards[0][0].u, 'foe-big', -1).show(boards[0][0]);
    write(bigTrick, together ? told(boards[0]) : '');
  }
  function paintBeach() {
    if (!state.beach) return;
    const token = dress(state.beach.u, 'beach-thing', -1, { free: true }), p = petOf(state.beach), at = isPet(p.id) ? [me, other].find((s) => state.teams[s].line.some((x) => canMatch(x, p))) : undefined;
    token.show(p);
    marry(token, at === undefined ? '' : sideOf(at));
  }

  /** A creature that will be needed soon is painted while nobody waits for it. `wide`: says how wide its box will be. */
  const inStock = (id, form, wide) => inSpareTime(`${prefix} ${id}.${form}`, () => { const w = wide(); if (w && !isPainted(id, form, w)) { const f = figure(id, form, w); f.ready.then(() => f.drop()); } });
  /** The next match of this one brings a new form. */
  function comingUp({ u, id, steps }) {
    const form = formOf(steps), key = `${id}.${form}`;
    if (ready.has(key)) return;
    ready.add(key);
    moments.prepare(id, form);
    inStock(id, form, () => { const art = scene.get(u)?.art; return art?.isConnected ? Math.min(art.clientWidth, art.clientHeight) : 0; });
  }
  /** Whoever is in an egg is there before it opens: at its place, and for the big picture. */
  function comingOut({ id, steps = 0 }) {
    const form = formOf(steps), key = `egg ${id}.${form}`;
    if (ready.has(key)) return;
    ready.add(key);
    loadCreature(id, form);
    if (form > 1) moments.prepare(id, form - 1);
    inStock(id, form, () => { const art = scene.get(state.teams[me].line[0]?.u)?.art; return art?.isConnected ? Math.min(art.clientWidth, art.clientHeight) : 0; });
  }
  /** Whoever could come into the shops of this land is painted: so everybody is there at once when one of us rolls. */
  let stock = '';
  function stockUp() {
    const floor = floorOf(state.day), key = `${floor}.${state.starters}.${markets[me].each}`;
    if (key === stock) return;
    stock = key;
    for (const id of new Set([me, other].flatMap((seat) => kindsOf(state, floor, seat)))) inStock(id, 1, () => markets[me].each);
  }

  /** Everything that does not move: names, the route, hearts, and which parts are there at all. */
  function paintPage() {
    const { phase } = state, open = camp(), shown = mode === 'now' ? phase : mode === 'fight' ? 'fight' : phase === 'over' ? 'over' : battle.won ? 'spoils' : 'lost';
    Object.assign(wrap.dataset, { mode, phase: shown, together: String(open && state.foes.together) });
    arena.classList.toggle('is-asleep', mode === 'now');
    for (const { seat, node, name, tag, spots } of lanes) {
      const mine = seat === me, set = open && state.teams[seat].ready;
      write(name, mine ? 'You' : nameFor(seat));
      node.setAttribute('aria-label', mine ? 'Your board' : `${nameFor(seat)}'s board`);
      tag.classList.toggle('is-ready', set);
      tag.setAttribute('aria-label', `${name.textContent}${set ? ', ready' : ''}`);
      if (!open) continue;
      spots[ROOM - 1].classList.toggle('is-wanted', lineOf(seat).length >= ROOM - 2); // nobody has to rest before the line is nearly full
    }
    beach.hidden = !(open && state.beach);
    const shore = wrap.dataset.together === 'true' && wrap.classList.contains('is-tall') ? lanes[me].head : field; // with a big one between us there is only room above my name
    if (beach.parentNode !== shore) shore.prepend(beach);
    if (shore === field && field.lastChild !== beach) field.append(beach);
    if (open) for (const { seat, count } of markets) { const { gold } = state.teams[seat]; if (count.textContent !== String(gold)) { count.textContent = gold; pace.run(count, [{ scale: 1 }, { scale: 1.35, offset: 0.35 }, { scale: 1 }], { duration: 320 }); } } // before the shops are measured: a longer number needs room, too
    fitStalls();
    paintTop();
    if (open) fitRules();
    paintOffer();
    paintBar();
  }

  /**
   * How large everything in a shop can be. That depends only on how many there can be today, not on how many there are: so nothing moves when something else
   * is taken or comes. The pets stand in a row, and beside them, in two rows, the food and what costs nothing. On a phone on its side that lies below them.
   */
  function fitStalls() {
    if (!camp()) return;
    const low = wrap.classList.contains('is-low'), rooms = markets.map(({ stall }) => [stall.clientWidth, stall.clientHeight]), { region } = state.route[floorOf(shownDay())] ?? {}; // everything is measured before anything is written
    const tables = markets.map(({ seat, node, purse }) => { const mine = seat === me, ends = mine && wrap.classList.contains('is-wide') ? 196 : 0; return { w: node.clientWidth, h: node.clientHeight, left: mine ? ends : Math.ceil(purse.offsetWidth / 12) * 12 + 2, right: mine ? ends : 1 }; });
    for (const [seat, t] of tables.entries()) { const { wood } = markets[seat], look = `${region} ${Object.values(t)}`; if (t.w && wood.dataset.key !== look) { wood.dataset.key = look; wood.innerHTML = counter({ region, ...t, u: `${prefix}w${seat}` }); } }
    for (const market of markets) {
      const { seat, stall, many: [pets, all, foods = 0] } = market, [w, h] = rooms[seat], tall = 1.24; // with its numbers
      const goods = seat === me && !low && wrap.classList.contains('is-wide') ? Math.max(all, foods + NEST + 2) : all; // there is room for some treats, too
      let each, cell, slot, across = pets, rows = 2; // slot: how wide the place for one of the goods is, cell: how large it is itself
      if (seat !== me) { // small, all in one row if there is room for that
        rows = 1; each = Math.min(h, w / (pets + goods * 0.76)); cell = each * 0.8; slot = cell * 0.94;
        if (each < h * 0.5) { rows = 2; cell = h / 2; slot = Math.min(cell, (w * 0.45) / Math.ceil(goods / 2)); each = Math.min(h, (w - slot * Math.ceil(goods / 2)) / across); }
      }
      else if (low) {
        if (w / goods >= 36) rows = 1;
        cell = Math.min(w / Math.ceil(goods / rows), h * 0.24, 48); slot = cell;
        each = Math.min(w / across, (h - cell * rows * 1.1) / tall, 96);
      } else { const cols = Math.ceil(goods / rows); cell = Math.min(h / 2, w * 0.118, 76); slot = Math.min(cell * 0.94, (w * 0.42) / cols); each = Math.min((w - cols * slot) / across, h / tall, 160); }
      market.each = Math.floor(each);
      const fits = { '--each': `${market.each}px`, '--cell': `${Math.floor(cell)}px`, '--slot': `${Math.floor(slot)}px`, '--across': across, '--rows': rows, '--cols': Math.ceil(goods / rows) }, key = Object.values(fits).join(' ');
      if (stall.dataset.fits === key) continue;
      stall.dataset.fits = key;
      stall.classList.toggle('is-tight', seat === me && each < 60 && h - (low ? cell * rows * 1.1 : 0) - each > 22);
      for (const [x, value] of Object.entries(fits)) stall.style.setProperty(x, value);
    }
  }

  /** The rules have their sentences beside them where there is room for all of them, else their names, else the signs alone. Never half a word. */
  function fitRules() {
    const key = `${top.dataset.key} ${size} ${wrap.dataset.phase} ${document.fonts?.status}`;
    if (rules.dataset.key === key) return;
    rules.dataset.key = key;
    const tight = () => [...rules.children].some((n) => n.lastChild.offsetHeight > n.clientHeight + 1 || n.lastChild.scrollWidth > n.lastChild.clientWidth + 1);
    rules.classList.remove('is-short', 'is-signs');
    if (tight()) rules.classList.add('is-short');
    if (tight()) rules.classList.add('is-signs');
  }

  /** Where we are, and what holds on this floor. */
  let scenery = '';
  function paintTop() {
    const day = shownDay(), floor = floorOf(day), here = state.route[floor], all = heartsOf(state.level), step = stepOf(day);
    if (!here) return;
    const { region, boss } = here, key = `${floor}.${here.fights}`;
    if (top.dataset.key !== key) {
      top.dataset.key = key;
      floorName.textContent = regionName(region);
      for (const s of stops) { const { boards } = foesOf(state, floor * 3 + s.step); s.id = (boards.flat().find((m) => WILD[m.id].kind !== 'small') ?? boards[0][0]).id; render(s.face, scene.portrait(s.id)); }
      const chip = (cls, testid, sign, [title, line], later) => {
        const node = el('button', { type: 'button', class: `pm-rule ${cls}`, 'data-testid': testid, onclick: () => tips.open(node) }, el('i', { html: sign }), el('span', {}, el('b', {}, title), el('small', {}, line)));
        if (cls === 'is-gift') node.firstChild.append(el('i', { class: 'pm-rule__done', html: SIGNS.tick }));
        return tips.set(node, () => ({ title, lines: [line, later, node.classList.contains('is-spent') && 'You have had it today.'].filter(Boolean) }), 'route');
      };
      render(rules, chip('is-gift', 'gift', landSign(region), GIFT[region]), here.rules.map((rule, i) => chip('is-ruler', `rule-${rule}`, ruleSign(rule), RULE[rule], !i && angryLine(rule, `${nameOf(boss)} at half health:`)))); // only that of the boss itself changes
    }
    rules.firstChild.classList.toggle('is-spent', camp() && state.teams[me].gifted); // the forge and the tailwind give once a day
    const beaten = mode !== 'fight' && (mode === 'after' || state.phase === 'spoils') && (battle ?? state.battle)?.won; // as long as it is being played, nobody knows
    for (const s of stops) {
      const past = s.step < step || (s.step === step && beaten);
      s.node.classList.toggle('is-now', s.step === step && !past); s.node.classList.toggle('is-done', past);
      s.node.setAttribute('aria-label', `${KIND[s.step]} fight, ${nameOf(s.id)}${past ? ', won' : s.step === step ? ', next' : ''}`);
    }
    write(count9, `${day + 1} / ${DAYS}`);
    count9.setAttribute('aria-label', `Fight ${day + 1} of ${DAYS}`);
    const place = { region, boss: beaten && step === 2 ? null : boss, step: step + 1, use: 'camp', together: camp() && state.foes.together && (wrap.classList.contains('is-tall') ? 'between' : true) }, view = `${size} ${Object.values(place)}`;
    if (mode !== 'fight' && scenery !== view) { scenery = view; land.show(place); } // it asks how the page is laid out. During a fight nobody can see it
    const left = mode === 'now' ? state.hearts : mode === 'fight' && battle.won === false ? battle.hearts + 1 : battle.hearts;
    if (hearts.children.length !== all) render(hearts, Array.from({ length: all }, () => el('i', { html: SIGNS.health })));
    [...hearts.children].forEach((h, i) => { const gone = i >= left; if (gone && !h.classList.contains('is-gone') && mode === 'after') pace.run(h, [{ scale: 1 }, { scale: 1.8, offset: 0.3 }, { scale: 1 }], { duration: 520 }); h.classList.toggle('is-gone', gone); });
    hearts.setAttribute('aria-label', `${left} of ${all} hearts`);
  }

  /** Is there still something to take: free, or for the coins that are left? A roll does not count, there is always a next one. */
  function tempted() {
    const { gold, line, shop } = state.teams[me], fits = (x) => line.length < ROOM || line.some((p) => canMatch(p, petOf(x)));
    return shop.eggs.length + shop.treats.length > 0 || (state.beach && (!isPet(state.beach.id) || fits(state.beach))) || (gold >= PRICE && shop.pets.some((x) => x && fits(x))) || (line.length > 0 && shop.foods.some((x) => x && FOODS[x.id].cost <= gold));
  }
  /** What lies there to be taken, see offer.js. `won`: the boss that has just been beaten on this screen. */
  const paintOffer = (won = null) => offer.paint(state, PICKING.includes(state.phase) && !starring && (mode === 'now' || (mode === 'after' && battle.won)), won);

  /** On a phone what my partner is about stands where I could roll: whoever is ready has done that. */
  const canRoll = () => camp() && !(state.teams[me].ready && !wrap.classList.contains('is-wide'));
  function paintBar() {
    const open = camp(), t = state.teams[me], free = t.relics.some((r) => r.id === 'dice' && !r.used), over = state.phase === 'over', after = mode === 'after' && !over, name = nameFor(other);
    if (!open) for (const b of [sellButton, pinButton, askButton]) appear(b, false);
    for (const [node, on] of [[markets[me].purse, open], [rollButton, canRoll()], [fastButton, mode === 'fight'], [skipButton, mode === 'fight']]) node.hidden = !on;
    for (const [node, on] of [[readyButton, open], [againButton, after], [nextButton, after && !battle.won]]) appear(node, on);
    if (rollText.dataset.free !== String(free)) { rollText.dataset.free = free; render(rollText, free ? 'free' : [el('i', { html: SIGNS.coin }), ROLL]); }
    rollButton.setAttribute('aria-disabled', String(!free && t.gold < ROLL));
    readyButton.setAttribute('aria-pressed', String(t.ready)); readyButton.classList.toggle('is-on', t.ready); readyButton.classList.toggle('is-early', open && tempted());
    const { fast, skip } = fightView.pace;
    for (const [node, marks, wanted] of [[fastButton, fastTicks, [fast]], [skipButton, skipTicks, skip]]) { const on = node === fastButton ? fast !== null : skip.includes(me); node.setAttribute('aria-pressed', String(on)); node.classList.toggle('is-on', on); marks.forEach((n, seat) => { n.hidden = !wanted.includes(seat); }); }
    wrap.classList.toggle('is-waiting', open && t.ready);
    if (mode !== 'fight') write(news, open ? (t.ready ? `${name} is not ready yet` : state.teams[other].ready ? `${name} is ready` : '') : !offer.node.hidden && state.picks[me] ? `${name} is choosing` : '');
    verdict.hidden = !(after && !battle.won);
  }

  // ---------------------------------------------------------------- what the log tells

  const onStage = ({ x, y, w }) => { const b = stage.getBoundingClientRect(); return { x: x - b.left, y: y - b.top, w }; }, spotOf = (node) => onStage(scene.middle(node));
  /** A copy of something flies to where it goes, and is gone when it gets there. */
  function fly(copy, from, to, { ms = 420, end = 0.6 } = {}) {
    if (pace.calm) return;
    Object.assign(copy.style, { left: `${from.x}px`, top: `${from.y}px`, width: `${from.w}px`, height: `${from.w}px` });
    copy.classList.add('is-flying');
    pops.append(copy);
    const dx = to.x - from.x, dy = to.y - from.y, up = Math.min(70, Math.hypot(dx, dy) * 0.25);
    pace.run(copy, [{ transform: 'translate(-50%, -50%)' }, { transform: `translate(-50%, -50%) translate(${dx / 2}px, ${dy / 2 - up}px) scale(1.12)`, offset: 0.5, easing: 'ease-in' }, { transform: `translate(-50%, -50%) translate(${dx}px, ${dy}px) scale(${end})` }], { duration: ms, easing: 'ease-out', fill: 'both' });
    pace.wait(ms).then(() => copy.remove());
  }
  function rise(node, text, cls = 'is-more', sign = '') {
    const at = spotOf(node), words = cls === 'is-no' || cls === 'is-why', p = el('b', { class: `pm-pop ${cls}`, style: { top: `${at.y}px`, fontSize: `${words ? Math.max(15, Math.min(19, at.w * 0.2)) : Math.max(16, Math.min(32, at.w * 0.3))}px` } }, sign && el('i', { html: SIGNS[sign] }), text), ms = { 'is-name': 1700, 'is-no': 2100, 'is-why': 2800 }[cls] ?? 1150;
    pops.append(p);
    const wide = p.offsetWidth * 0.6 + 1;
    p.style.left = `${Math.max(wide, Math.min(stage.clientWidth - wide, at.x))}px`;
    if (cls === 'is-why') p.style.top = `${Math.max(p.offsetHeight + 4, at.y - at.w / 2 - 8)}px`; // above what it speaks about, not over it
    if (sign === 'coin') p.style.top = `${Math.max(p.offsetHeight + 2, at.y - node.offsetHeight / 2)}px`; // the purse says at the same time how much there is now
    pace.run(p, [{ transform: 'translate(-50%, 0) scale(.5)', opacity: 0 }, { transform: 'translate(-50%, -70%) scale(1.15)', opacity: 1, offset: 0.16 }, { transform: 'translate(-50%, -80%) scale(1)', opacity: 1, offset: 0.78 }, { transform: 'translate(-50%, -120%) scale(1)', opacity: 0 }], { duration: ms, easing: 'ease-out', fill: 'both' });
    pace.wait(ms).then(() => p.remove());
  }
  const glow = (node, cls = 'is-lit', ms = 520) => { node.classList.add(cls); pace.wait(ms).then(() => node.classList.remove(cls)); };

  /** The state has changed by these actions: everything goes to its new place, and then whoever got something shows it, one after the other. */
  function tell(entries) {
    const high = new Set(), hatching = new Set(), carried = new Map(), later = [];
    let sound = '';
    for (const e of entries) {
      const mine = e.seat === me, held = mine ? null : watch.take(e.type === 'coin' ? 'coin' : e.u), t = e.u && scene.get(e.u), { purse } = markets[e.seat], start = held ? onStage(held) : t && spotOf(t.art);
      if (held && t && !e.to) carried.set(e.u, held);
      if (e.type === 'buy' && t?.kind === 'egg' && !e.to) { hatching.add(e.u); later.push(hatch(e, t)); sound = 'whoosh'; } else if ((e.type === 'buy' || e.type === 'move') && t) {
        const f = find(e.u), over = f && f.seat !== e.seat;
        if (e.to && scene.get(e.to)) { const copy = t.kind === 'egg' ? t.art.cloneNode(true) : scene.portrait(t.id, t.form); later.push(() => { const to = scene.get(e.to); if (to) fly(copy, start, spotOf(to.art)); }); } else if (over && !held) high.add(e.u);
        sound = over ? 'whoosh' : 'card';
      }
      if (e.type === 'feed' && t) { const copy = scene.thing(THINGS[t.id]); later.push(() => { const to = scene.get(e.to); if (to) fly(copy, start, spotOf(to.art), { end: 0.35 }); }); sound = 'crunch'; }
      if (e.type === 'sell' && t) { const copy = scene.portrait(t.id, t.form); later.push(() => { fly(copy, start, spotOf(purse), { end: 0.2 }); for (const g of e.did) if (g.by === e.u && g.gold) coinsFly(start, g); }); sound = 'coin'; }
      if (e.type === 'coin') { later.push(() => fly(scene.thing(SIGNS.coin, 'is-coin'), { ...(held ? start : spotOf(purse)), w: 30 }, spotOf(markets[1 - e.seat].purse), { end: 1 })); sound = 'coin'; }
      if (e.type === 'give') { if (!held) high.add(e.u); sound = 'whoosh'; }
      if (e.type === 'swap') { high.add(e.u); high.add(e.to); sound = 'whoosh'; }
      if (e.type === 'offer') sound = mine ? 'pop' : 'ping';
      if (e.type === 'roll') sound = mine ? 'dice' : '';
      if (e.type === 'ready' || e.type === 'pin') sound = 'lamp';
      if (e.type === 'please') sound = mine ? 'pop' : 'ping';
      for (const g of e.did) { const to = g.to && scene.get(g.to); if (!to) continue; to.later(g.atk, g.hp); if (CLIMB.includes(g.by)) to.hold ??= to.now.steps; }
    }
    paint(420, high, hatching, carried);
    if (sound) api.sound(sound);
    const over = later.map((fn) => fn());
    show(entries, hatching.size ? Promise.all(over) : pace.wait(later.length || high.size ? 400 : 120));
  }

  /** One after the other gets something. What fills the page (`doze` comes when it begins) is over before the next thing comes. */
  async function show(entries, first) {
    const turn = runs, all = entries.flatMap((e) => e.did.map((g) => ({ ...g, in: e.id, from: e.type === 'swap' ? null : e.seat }))), said = new Set(), up = () => { if (turn === runs && !awake && !wrap.classList.contains('is-gathering')) wake(); }; // a tap that was still meant for the scene takes nothing
    for (const g of all) if (g.egg) scene.get(g.egg)?.node.classList.add('is-coming');
    await first;
    up();
    const beats = beatsOf(all);
    for (const [i, { kind, of }] of beats.entries()) {
      if (turn !== runs) return;
      const [g] = of, rest = beats.slice(i + 1).flatMap((x) => x.of), grows = (u) => rest.some((x) => x.by === 'evolve' && x.to === u);
      if (said.has(g)) continue;
      if (g.by !== 'evolve') { await (kind ? AT_ONCE[kind](of, grows, () => turn === runs) : got(g, grows(g.to))); await pace.wait(260); continue; }
      const laid = rest.find((x) => x.by === g.to && x.egg); // it comes out of this evolution, so it flies when that is over
      if (laid) said.add(laid);
      await grow(g, laid, grows(g.to));
      up();
    }
  }
  /** What comes at the same moment: all coins of one action, what a pet that glows gives to everybody, and the berries that one pet has brought to another. */
  function beatsOf(all) {
    const beats = [], can = (g, key) => !!g.to && g.by !== 'evolve' && !!PETS[scene.get(g.by)?.id]?.can[key];
    for (const g of all) {
      const kind = g.gold && !g.full ? 'coins' : can(g, 'glow') ? 'light' : can(g, 'fruit') ? 'berries' : '';
      const had = kind === 'light' ? beats.slice(-1).find((b) => b.kind === kind && b.of[0].by === g.by) : kind && beats.find(({ kind: k, of: [x] }) => k === kind && x.in === g.in && (kind === 'coins' || (x.by === g.by && x.to === g.to)));
      if (had) had.of.push(g); else beats.push({ kind, of: [g] });
    }
    return beats;
  }
  const AT_ONCE = {
    /** Coins fly from whoever brings them, and a purse says once how many have come. */
    async coins(of) {
      const from = of.filter((g) => scene.get(g.by)?.node.isConnected);
      for (const g of from) { const by = scene.get(g.by); glow(by.node); coinsFly(spotOf(by.art), g); }
      if (from.length) await pace.wait(400);
      for (const { seat, purse } of markets) { const n = of.reduce((sum, g) => sum + (g.seat === seat ? g.gold : 0), 0); if (n) rise(purse, `+${n}`, 'is-more', 'coin'); }
      api.sound('coin');
    },
    /** It shines, and the light runs over both boards: whoever it reaches has something from it. */
    async light(of, grows, still) {
      const by = scene.get(of[0].by), at = spotOf(by.art), ring = el('i', { class: 'pm-shine', style: { left: `${at.x}px`, top: `${at.y}px` } }), ms = 640;
      const there = of.map((g) => [g, scene.get(g.to)]).filter(([, t]) => t?.node.isConnected).map(([g, t]) => { const x = spotOf(t.art); return [g, Math.hypot(x.x - at.x, x.y - at.y)]; }), far = Math.max(1, ...there.map(([, d]) => d)); // everything is measured before anything is written
      api.sound('bloom');
      glow(by.node, 'is-lit', 900);
      if (!pace.calm) pops.prepend(ring);
      pace.run(ring, [{ transform: 'translate(-50%, -50%) scale(.2)', opacity: 1 }, { opacity: 0.85, offset: 0.6 }, { transform: `translate(-50%, -50%) scale(${(far * 2.3) / 200})`, opacity: 0 }], { duration: ms * 1.15, easing: 'cubic-bezier(.3, .5, .6, 1)', fill: 'both' });
      pace.wait(ms * 1.15).then(() => ring.remove());
      for (const [g, d] of there) pace.wait(pace.calm ? 0 : (ms * d) / far).then(() => { const t = scene.get(g.to); if (!t || !still()) return; glow(t.node); got(g, grows(g.to), true); });
      await pace.wait(ms);
    },
    /** Berries fly to the one ahead, and it eats them all together. */
    async berries(of, grows) {
      const [{ by, to }] = of, [giver, t] = [scene.get(by), scene.get(to)];
      if (!t) return;
      const from = spotOf(giver.art), at = spotOf(t.art);
      glow(giver.node);
      of.forEach((_, k) => pace.wait(k * 100).then(() => fly(scene.thing(THINGS.berry), { ...from, w: from.w * 0.42 }, at, { ms: 340 })));
      await pace.wait(300 + 100 * (of.length - 1));
      api.sound('crunch');
      got({ by, to, atk: of.reduce((n, g) => n + g.atk, 0), hp: of.reduce((n, g) => n + g.hp, 0) }, grows(to), true);
    },
  };
  /** As many coins as somebody brings, one behind the other. */
  const coinsFly = (from, { gold, seat }) => { for (let k = 0; k < Math.min(gold, 4); k++) pace.wait(k * 70).then(() => fly(scene.thing(SIGNS.coin, 'is-coin'), { ...from, w: 30 }, spotOf(markets[seat].purse), { end: 1 })); };

  /** An egg has come, and the best thing about it is why. */
  function laidThere({ egg, seat }) {
    const t = scene.get(egg);
    if (!t) return;
    t.node.classList.remove('is-coming');
    const words = seat === me ? whyEgg(egg, seat) : `An egg for ${nameFor(seat)}`;
    if (words && camp() && t.node.isConnected) rise(t.art, words, 'is-why');
  }

  /** Somebody gets something, and whoever gave it lights up. `grows`: it is about to evolve, so it does not show its steps yet. `heard`: it has had its light and its sound. */
  function got(g, grows, heard = false) {
    const by = scene.get(g.by);
    if (by?.node.isConnected && !heard) glow(by.node);
    if (g.full) { rise(markets[g.seat].purse, NO_ROOM_LINE); return api.sound('coin'); }
    if (g.egg) {
      const token = scene.get(g.egg), there = () => scene.get(g.egg)?.node ?? null;
      if (token) moments.egg({ type: token.type, from: by?.art ?? null, to: there, landed: () => laidThere(g) });
      return;
    }
    const t = scene.get(g.to);
    if (!t) return;
    if (CLIMB.includes(g.by) && !grows) t.hold = null;
    t.arrive(g.atk, g.hp);
    rise(t.art, gainText(g.atk, g.hp), 'is-more', gainSign(g.atk, g.hp));
    if (!heard) api.sound('mend');
  }

  /** What a scene has to know about the one it shows: whose it is, whether the other side has given the last piece, and whether I have my hands full. */
  const about = (seat, from) => ({ mine: seat === me, gift: from !== seat, friend: nameFor(other), held: () => !!(hand.held || hand.chosen), start: doze });
  /** An evolution. The new form and its numbers come when the scene says so. Resolves when the next thing may come. */
  function grow(g, laid, grows) {
    const t = scene.get(g.to), seat = find(g.to)?.seat, there = () => scene.get(laid.egg)?.node ?? null;
    if (!t) return null;
    return moments.evolve({
      ...about(seat, g.from), id: t.id, form: g.form, type: t.type, name: nameOf(t.id, g.form), words: glowLine(t.id, g.form) || ability({ id: t.id, steps: STEPS[g.form - 1] }, friendOf(seat)), at: () => scene.get(g.to)?.art ?? null,
      swap() { const now = scene.get(g.to); if (now) { now.hold = grows ? STEPS[g.form - 1] : null; now.arrive(g.atk, g.hp); } },
      egg: laid && scene.get(laid.egg) ? { type: scene.get(laid.egg).type, to: there, landed: () => laidThere(laid) } : null,
    });
  }

  /** Somebody takes an egg: it goes to its place, and there it opens. Returns what is to be done as soon as the place is there, and that resolves when everybody has seen who it is. */
  function hatch({ u, seat: from0 }, was) {
    const from = spotOf(was.art), copy = was.art.cloneNode(true), at = () => scene.get(u)?.art ?? null, swap = () => scene.get(u)?.node.classList.remove('is-coming'), ms = pace.calm ? 0 : 380;
    return () => {
      const t = scene.get(u), seat = find(u)?.seat ?? me;
      if (!t) return null;
      t.node.classList.add('is-coming');
      fly(copy, from, spotOf(t.art), { ms, end: 1 });
      return pace.wait(ms).then(() => moments.hatch({ ...about(seat, from0), type: t.type, id: t.id, form: t.form, name: nameOf(t.id, t.form), words: ability(t.now, friendOf(seat)), at, swap }));
    };
  }

  // ---------------------------------------------------------------- asking the rules

  const taken = (ev, during = 'now') => awake && mode === during && (!ev.detail || pressed); // detail is 0 for a key press; a press that began too early does not count
  /** What the state would be after this action, or null. Never trust that a state from outside can be reckoned with. */
  function after(action) { try { const next = reduce(real, action, { seat: me, now: 0 }); return next === real ? null : next; } catch { return null; } }
  function act(action, quiet = false) {
    if (!after(action)) { if (!quiet) api.sound(); return false; }
    api.dispatch(action);
    return true;
  }
  const why = (action) => { try { return action ? refusal(real, action, { seat: me }) : ''; } catch { return ''; } };
  /** It cannot be done: what was meant shakes, and one short sentence says what is the matter. */
  function no(node, words) {
    api.sound();
    if (!node) return;
    for (const x of pops.querySelectorAll('.is-no')) x.remove();
    pace.run(node.querySelector('.pm-one__stand') ?? node, [0, -7, 6, -5, 4, -2, 0].map((x) => ({ transform: `translateX(${x}px)` })), { duration: 340 });
    if (words) rise(node, words, 'is-no');
  }
  const hand = createHand({ api, me, other, stage, wrap, scene, tips, pace, lanes, markets, pops, sellButton, rollButton, pinButton, askButton, refusal: why, no, state: () => state, camp, lineOf, fightersOf, foesAt: (seat) => state.foes.boards[seat], pets: petsNow, find, usable, after, act, taken, come, appear, awake: () => awake, busy: () => moments.busy, tell: (...x) => watch.tell(...x) });
  const watch = createWatch({ api, other, stage, scene, lanes, markets, find, lineOf, camp });

  // ---------------------------------------------------------------- the fight

  const fightView = createBattle({ api, stage: arena, pace, me, nameFor, onUnit: (u, node) => { tips.set(node, () => cardFor(u), () => cardAt(u)); node.addEventListener('click', () => tips.open(node)); }, say: (text) => { news.textContent = text; }, onPace: () => { if (state) paintBar(); } });

  /** Nothing can be pressed until `wake` has come. */
  function doze() { clearTimeout(alarm); awake = false; wrap.dataset.awake = 'false'; }
  function wake(ms = WAKE_MS) { doze(); alarm = setTimeout(() => { awake = true; wrap.dataset.awake = 'true'; if (keys) refocus(); }, ms / pace.test); }
  /** Whoever plays with the keyboard goes on where the page goes on: what had the focus is often gone with the last page. */
  function refocus() {
    const now = document.activeElement;
    if (now !== document.body && now !== placed && !(stage.contains(now) && !now.getClientRects().length)) return;
    placed = mode === 'fight' ? fastButton : [offer.node, markets[me].node, bar].flatMap((n) => [...n.querySelectorAll('.pm-pick, .pm-one, .pm-btn')]).find((n) => n.getClientRects().length && !n.closest('[hidden]')) ?? null;
    placed?.focus({ preventScroll: true });
  }

  /** Tells the shell who may act. Mine lights up when I am back from the fight. */
  function tellSeats() {
    for (const seat of [0, 1]) {
      const picking = PICKING.includes(state.phase), t = state.teams[seat], on = mode !== 'fight' && (picking ? state.picks[seat] === null : state.phase === 'camp' && !t.ready), mark = on && (seat !== me || mode === 'now' || (mode === 'after' && picking)); // during a fight it would tell how that ends: my partner may be further on
      root.dispatchEvent(new CustomEvent('mp:seat', { bubbles: true, detail: { seat, mark: mark ? 'turn' : null, label: mark ? (picking ? 'choosing' : 'shopping') : t.ready && mode !== 'fight' ? 'ready' : '' } }));
    }
  }

  /** Whatever the last moment has left hanging is gone. */
  function calmDown() {
    starring = null;
    moments.clear(); // the page of the end goes with it
    wrap.classList.remove('is-ended', 'is-gathering');
    offer.put();
    hand.letGo();
    hand.choose(null);
    watch.hide();
    tips.close();
    for (const t of scene.tokens.values()) { t.late = { atk: 0, hp: 0 }; t.hold = null; t.node.classList.remove('is-lit', 'is-new', 'is-coming'); }
  }

  /** `back`: this page has just come (back). Then nobody runs onto the board before all of them have their drawing. */
  function start(fight, back) {
    const mine = ++runs, from = new Map([...scene.tokens].filter(([, t]) => t.node.isConnected).map(([u, t]) => [u, t.art.getBoundingClientRect()]));
    calmDown();
    pace.drop();
    pops.replaceChildren();
    battle = fight;
    watched = nightOf(state.battle);
    if (shownTo(fight) !== 'over') shownTo(fight, 'on');
    mode = 'fight';
    paint(0);
    tellSeats();
    const play = () => { if (mine === runs) { wake(); fightView.play(fight, { from: (u) => from.get(u) ?? null }).then(() => { if (mine === runs && mode === 'fight') done(); }); } };
    if (!back) return play();
    doze();
    soon([...fight.lines.flat().map((p) => loadCreature(p.id, formOf(p.steps))), ...fight.foes.boards.flat().map((m) => loadCreature(m.id)), loadCreature(SPROUT.id)]).then(play);
  }

  /** The playback is over, or was skipped. */
  function done() { shownTo(battle, 'over'); tips.close(); lookBack(); }

  /** After a fight that was lost: which wild ones were still standing, and with how much health. */
  function standing(battle) {
    const left = fight(battle, false).foes.filter((f) => f.hp > 0), [a, b] = left;
    if (left.length === 1) return battle.foes.together ? `It had ${a.hp} health left.` : `Only ${nameOf(a.id)} was left, with ${a.hp} health.`;
    if (left.length === 2 && a.id !== b.id) return `${nameOf(a.id)} had ${a.hp} health left, ${nameOf(b.id)} ${b.hp}.`;
    return `${left.length} enemies were left, with ${left.reduce((n, f) => n + f.hp, 0)} health in all.`;
  }
  /** On a phone these words lie above or below the wild ones that are left, wherever they cover less of them. */
  function clearOf(battle) {
    verdict.classList.remove('is-high');
    const all = battle.foes.boards.flat().map((f) => fightView.spot(f.u)).filter((b) => b?.width).map((b) => [b.top, b.bottom + b.height * 0.3]), low = verdict.getBoundingClientRect(); // their numbers stand below them
    verdict.classList.add('is-high');
    const high = verdict.getBoundingClientRect(), covered = (c) => all.reduce((n, [top, bottom]) => n + Math.max(0, Math.min(c.bottom, bottom) - Math.max(c.top, top)), 0);
    verdict.classList.toggle('is-high', covered(high) < covered(low));
  }

  /** How the fight ended. `fresh`: just now, on this screen. Then the best pets get their star, and after that the spoils lie there. */
  function lookBack(fresh = true) {
    const turn = ++runs, { won, day, hearts: left, foes } = battle, over = state.phase === 'over', boss = stepOf(day) === 2;
    mode = 'after';
    if (won && !over && state.phase !== 'spoils') return leave(); // I have watched it once more, and in the meantime we have both taken something
    fightView.rest(battle);
    if (!won) render(verdict, el('h2', {}, foes.together ? `${nameOf(foes.boards[0][0]?.id)} was stronger` : 'They were stronger'), el('p', { 'data-testid': 'standing' }, standing(battle)), el('p', {}, `${left === 1 ? 'One heart' : `${left} hearts`} left. The same fight comes again.`));
    const stars = fresh && won && !over && Promise.race([Promise.all([pace.wait(FINALE), ...battle.stars.map((u, seat) => u && moments.star({ at: () => fightView.spot(u), gain: `+${battle.star}/+${battle.star}` }))]), new Promise((ok) => { starring = ok; })]);
    paint(0);
    if (!won) clearOf(battle);
    wake(fresh ? LONG_WAKE : WAKE_MS);
    tellSeats();
    if (fresh && !over) api.sound(won ? (boss ? 'cheer' : 'bloom') : 'passer');
    if (stars) return void stars.then(() => { if (turn !== runs) return; starring = null; wake(); paintOffer(boss ? { ...foes.boards[0][0], at: () => fightView.take(foes.boards[0][0].u) } : null); paintBar(); });
    if (over) return fresh ? void pace.wait(won ? FINALE * 1.5 : FINALE).then(() => { if (turn === runs) finish(true); }) : finish(false);
    if (!fresh) return;
    pace.run(verdict, [{ opacity: 0 }, { opacity: 1 }], { duration: 320, easing: 'ease-out' });
    nextButton.focus({ preventScroll: true });
  }

  /** Both have one, and the state has gone on: the two things fly to whom they belong, and behind them is already what comes next. On a new floor that is its first sight. */
  async function handOver(from, entries) {
    if (offer.leaving) moments.clear();
    const turn = ++runs, picks = taking(from, entries), { finds } = from, thing = (id) => (isRelic(id) ? id : [finds?.[id]].flat()[0]?.u); // the first of several
    doze();
    tips.close();
    starring = null; mode = 'now'; battle = null;
    const landed = offer.share(picks, [0, 1].map((seat) => () => scene.get(thing(picks[seat]))?.node ?? markets[seat].purse));
    fightView.clear();
    pops.replaceChildren();
    paint(0);
    tellSeats();
    if (!(await landed) || turn !== runs) return;
    paintOffer();
    paintBar();
    if (state.phase === 'camp' && stepOf(state.day) === 0) await arrive();
    if (turn !== runs) return;
    wake();
    if (camp()) show(entries.map((e) => ({ ...e, did: e.did.filter((g) => g.by !== 'egg' || g.full) })), 250); // the egg among the spoils has just flown there
  }
  /** What each of the two has taken: the last pick is only in the log, because the state has gone on with it. */
  const taking = (from, entries) => entries.reduce((list, e) => (e.type === 'pick' && from.offer.includes(e.u) ? list.map((x, seat) => (seat === e.seat ? e.u : x)) : list), from.picks);

  /** The first sight of a floor: what the land gives, and who rules it. */
  function arrive() {
    const floor = floorOf(state.day), { region, boss, rules: hold = [] } = state.route[floor] ?? {};
    if (!region) return null;
    const rulers = hold.map((rule, i) => { const id = i ? rulerOf(rule) : boss; return { id, name: nameOf(id), type: WILD[id].type, sign: rule, rule: RULE[rule].slice(0, 2) }; });
    return moments.arrive({ floor: floor + 1, region, name: regionName(region), gift: GIFT[region], rulers });
  }

  function leave() {
    if (mode !== 'after' || state.phase === 'over') return;
    mode = 'now'; battle = null;
    fightView.clear();
    pops.replaceChildren();
    paint(0);
    pace.run(field, [{ opacity: 0.4 }, { opacity: 1 }], { duration: 320 });
    wake();
    tellSeats();
    if (camp() && dawned.length) show(dawned, pace.wait(320));
    dawned = [];
  }

  /** The run is over: a photo of everybody and their awards (moments/end.js). In that page there is a place for the shell's panel, so it has to be there first. */
  function finish(aloud) {
    const { won, day, hearts: left } = state, higher = state.level + 1;
    let page = null;
    try { page = moments.end({ state, names: [0, 1].map(nameFor), fresh: aloud && !ended, toast: (text) => api.toast(text), album: { fresh: album.freshIn(state), open: album.open } }); } catch (e) { console.error('the end', e); }
    fightView.clear();
    wrap.classList.add('is-ended');
    api.result({ tone: won ? 'win' : 'lose', title: won ? 'You made it!' : 'The run is over', subtitle: won ? `${DAYS} fights won, with ${left === 1 ? 'one heart' : `${left} hearts`} left.` : page?.words || `Fight ${Math.min(day + 1, DAYS)} of ${DAYS}.`, next: won && LEVEL[higher] ? { label: `Level ${higher}`, options: { level: String(higher) } } : null });
    ended = true;
  }

  /** All of it, or as much as there is after a while. */
  const soon = (list) => Promise.race([Promise.all(list), new Promise((ok) => { setTimeout(ok, GATHER_MS); })]);
  /** This page has just come, perhaps onto a phone that has none of the drawings yet: until all of them are there nobody stands on it, and then everybody does at once. */
  async function gather() {
    const turn = runs, all = [...wrap.querySelectorAll('[data-creature]')].filter((n) => n.getClientRects().length), form = (n) => Number(n.dataset.form);
    if (all.every((n) => isDrawn(n.dataset.creature, form(n)))) return;
    doze();
    wrap.classList.add('is-gathering');
    await soon(all.map((n) => loadCreature(n.dataset.creature, form(n)).then(() => n.ready)));
    wrap.classList.remove('is-gathering');
    for (const n of wrap.querySelectorAll('.pm-one, .pm-pick .pm-art, .pmb-one, .pmb-nums')) pace.run(n, [{ opacity: 0 }, { opacity: 1 }], { duration: 240 });
    if (turn === runs) wake();
  }

  /** Straight to a state, without playing anything. What is playing now ends. `back`: this page has just come (back). */
  function jump(back) {
    runs++;
    dawned = [];
    fightView.cancel();
    calmDown();
    pops.replaceChildren();
    for (const e of state.log) played.add(e.id);
    watched = nightOf(state.battle);
    const last = state.battle, idle = !state.teams[me].ready && state.log.filter((e) => e.seat === me).at(-1)?.type === 'ready'; // idle: I have done nothing since the last fight
    if (back && last) {
      const how = shownTo(last);
      if (how === 'on' || (!how && idle)) return start(last, true); // I have not seen how it ended: it plays
      if (idle) { battle = last; lookBack(false); return void gather(); }
    }
    if (state.phase === 'over' && last) { battle = last; return lookBack(false); }
    mode = 'now'; battle = null;
    fightView.clear();
    paint(0);
    wake();
    tellSeats();
    if (state.phase === 'over') finish(false);
    if (back) gather();
  }

  // ---------------------------------------------------------------- lifecycle

  wrap.addEventListener('pointerdown', () => { pressed = awake; begun = null; keys = false; }, true);
  wrap.addEventListener('keydown', (ev) => { keys = true; if (ev.repeat && ev.key === 'Enter') ev.preventDefault(); }, true); // a key that is held down presses once, and not whatever comes next as well
  wrap.addEventListener('click', () => { if (starring && awake && pressed) { starring(); moments.clear(); } }); // whoever has seen enough stars
  const offPlayers = api.onPlayers(() => { if (state && mode === 'now') paint(0); });
  function reshape() {
    const w = stage.clientWidth, h = stage.clientHeight, low = w >= 540 && h < 470, wide = !low && w >= 700 && w > h * 1.15, before = wrap.classList.contains('is-tall');
    size = `${w}.${h}`;
    for (const [cls, on] of [['is-low', low], ['is-wide', wide], ['is-tall', !low && !wide]]) wrap.classList.toggle(cls, on);
    wrap.classList.toggle('is-at-edge', stage.getBoundingClientRect().right > document.documentElement.clientWidth - 1); // with the chat beside it, the notch on the right is not its business
    if (state) { fitStalls(); fitRules(); watch.refresh(); }
    if (mode === 'after' && !battle.won) requestAnimationFrame(() => { if (mode === 'after' && !battle.won) clearOf(battle); }); // the stage of the fight follows a moment later
    if (state && before !== wrap.classList.contains('is-tall')) paintPage();
    tips.refresh();
  }
  reshape(); // before anybody stands somewhere
  const sizes = new ResizeObserver(reshape);
  sizes.observe(stage);

  /** Whoever lives in a land, and whoever comes into its shops, is fetched as soon as everybody on the page is there. For the next land that is on the last day in this one. */
  const fetched = new Set();
  async function lookAhead() {
    const now = state, here = floorOf(now.day), lands = (stepOf(now.day) === 2 ? [here, here + 1] : [here]).map((floor) => ({ floor, land: now.route[floor], key: `${floor} ${now.route[floor]?.fights}` })).filter(({ land, key }) => land && !fetched.has(key));
    if (!lands.length) return;
    for (const { key } of lands) fetched.add(key); // another run has another route
    await null; // now they stand there
    await Promise.all([...wrap.querySelectorAll('[data-creature]')].map((n) => loadCreature(n.dataset.creature, Number(n.dataset.form))));
    inSpareTime(`${prefix} lands ${lands[0].key}`, () => {
      for (const { floor, land } of lands) for (const id of [...[0, 1, 2].flatMap((day) => foesOf(now, floor * 3 + day).boards.flat().map((m) => m.id)), ...land.rules.map(rulerOf), ...[0, 1].flatMap((seat) => kindsOf(now, floor, seat)), SPROUT.id]) loadCreature(id);
    });
  }

  return {
    update(next, info = {}) {
      const from = state, clean = vetted(next);
      real = next;
      if (info.pending && from && nightOf(clean.battle) !== nightOf(from.battle)) return; // I am ready, and so is my partner, as far as I know. The host has the last word before a fight begins
      state = clean;
      album.note(state);
      lookAhead();
      const fought = state.battle && nightOf(state.battle) !== watched;
      const same = mode === 'fight' && from && nightOf(state.battle) === watched; // this is the fight that is being played, whatever has come after it
      if (!from || (info.initial && !same && JSON.stringify(state) !== JSON.stringify(from))) return jump(!from);
      const entries = state.log.filter((e) => !played.has(e.id)), both = PICKING.includes(from.phase) && state.phase !== from.phase;
      if (both && info.pending) { state = { ...from, picks: taking(from, entries) }; paintOffer(); return paintBar(); } // the same goes for what we take: my partner may still have changed their mind
      for (const e of entries) played.add(e.id);
      if (fought && state.battle.morning === from.morning) { dawned = entries; return start(state.battle); }
      if (fought || state.morning < from.morning) return jump(); // it cannot have come out of what is here
      if (both && mode !== 'fight') return void handOver(from, entries);
      if (mode !== 'now') { paintOffer(); paintBar(); return tellSeats(); } // the others go on while I still look at the last fight
      if (state.phase !== from.phase || state.morning !== from.morning) wake();
      tell(entries);
      tellSeats();
    },
    destroy() {
      runs++;
      clearTimeout(alarm);
      [...coming.keys()].forEach(here);
      pace.stop();
      moments.stop();
      album.stop();
      fightView.stop();
      land.stop();
      scene.stop();
      sizes.disconnect();
      tips.stop();
      hand.stop();
      watch.stop();
      offPlayers?.();
      wrap.remove();
    },
  };
}
