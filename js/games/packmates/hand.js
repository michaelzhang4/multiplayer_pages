// Choosing something, and a place for it. A tap chooses, and whatever is marked then can be tapped: the free places, those that it matches, and those that can
// have a food. A tap on anything else only looks, so looking never moves anything. Dragging does the same, and there two pets can change places, too. With the
// keyboard Enter picks up and puts down. What is possible is asked from the rules themselves: a place counts if reduce() would take it, and what it would bring
// there is what reduce() says it brings.
import { el, render } from '../../core/dom.js';
import { REST_LINE } from './about.js';
import { SIGNS } from './art/things.js';
import { MORE_SIGNS } from './art/more.js';
import { ROOM, canMatch } from './logic.js';
import { CHILI, FOODS, PETS, evening, formOf, helpings, isStrong } from './roster.js';
import { duel, paintDuel } from './versus.js';

const DRAG_PX = 8;    // a finger that moves further than this drags
const REACH_PX = 46;  // a drop this close to a place still counts
const SURVEY_MS = 400; // so long the places are taken to be where they were: measuring them with every movement is too much for a phone
const SOON_MS = 400;  // "Sell", "Pin" and "Please" have just come beside "Roll": so long they take nothing. A question needs as long to be read

/** What a gain looks like in a small text: +2/+1, or +2 with a sign if only one of the two goes up. */
export const gainText = (atk, hp) => (atk && hp ? `+${atk}/+${hp}` : `+${atk || hp}`);
export const gainSign = (atk, hp) => (atk && hp ? '' : atk ? 'attack' : 'health');

/**
 * @param {object} v   what view.js shares: the parts of the page, and what is going on: { state, camp, lineOf, foesAt, find, usable, after, act, taken, come, appear, awake, busy }.
 *   tell(u, action, dragged): my partner sees what I hold, and what would come of it if I let go now. refusal(action): why the rules do not take it, one sentence.
 *   no(node, sentence): that shakes, and the sentence stands at it
 */
export function createHand(v) {
  const { api, me, other, stage, wrap, scene, tips, pace, lanes, markets, pops, sellButton, rollButton, pinButton, askButton } = v, bring = el('b', { class: 'pm-one__gift pm-bring', 'aria-hidden': 'true' });
  let chosen = null, how = 'tap', targets = [], aimed = null, coinSeat = me; // how it is held: 'tap', 'drag' or 'keys'
  let asks = null;                  // what "Please" or "Swap" would do
  let drag = null, dropped = false; // what is under my finger or mouse, and whether the next click only ends a drag
  let asked = null;                 // somebody who has evolved, and I want to sell them: that takes a second press

  // ---------------------------------------------------------------- what it could do, and what that would bring

  /**
   * Where the chosen thing could go: [{ node, action, kind }]. All of these get their mark. `by` tap: two pets do not change places, and nobody is offered for another one.
   * Whoever brings a berry for the one ahead of it feeds them like food does: put onto a pet of my partner it stands behind that one, not in front of it.
   */
  function placesFor(u, by) {
    const list = [], tap = by === 'tap', add = (node, kind, action) => { const ok = !!node && !!v.after(action); if (ok) list.push({ node, kind, action }); return ok; }, f = u === 'coin' ? { place: 'coin', seat: coinSeat } : v.find(u);
    if (!f || !v.camp() || !v.usable(f)) return list;
    const { morning } = v.state();
    if (f.place === 'coin') add(lanes[other].node, 'over', { type: 'coin', morning });
    if (f.place === 'relic') add(by === 'drag' ? lanes[other].node : lanes[other].shelf, 'over', { type: 'give', id: u });
    if (f.place === 'food') for (const { seat } of lanes) for (const p of v.lineOf(seat)) add(scene.get(p.u)?.node, 'eat', { type: 'feed', u, to: p.u });
    if (!['line', 'shop', 'egg'].includes(f.place)) return list;
    const type = f.place === 'line' ? 'move' : 'buy', matches = [], brings = f.place !== 'egg' && !!PETS[f.x.id]?.can.fruit; // an egg does not tell who is in it
    for (const { seat, spots } of lanes) {
      const line = v.lineOf(seat), end = line.length - (f.place === 'line' && seat === f.seat ? 1 : 0);
      line.forEach((p, i) => {
        const node = scene.get(p.u)?.node;
        if (p.u === u) return;
        if (canMatch(p, f.x)) { matches.push([node, 'match', { type, u, onto: p.u }]); if (f.place === 'egg' && !tap && line.length < ROOM) add(node, 'place', { type, u, onto: p.u }); } // whoever puts an egg there has guessed right
        else if (brings && seat === other && add(node, 'eat', { type, u, seat, at: i + 1 })) return;
        else if (!tap && !add(node, 'place', { type, u, seat, at: i }) && type === 'move' && seat !== f.seat) add(node, 'offer', { type: 'offer', u, for: p.u }); // no room over there: one for the other
      });
      spots.forEach((spot, i) => { if (i >= line.length && (i < ROOM - 1 || end === i)) add(spot, 'place', { type, u, seat, at: end }); }); // on the pillow only somebody who will rest there
    }
    if (f.place !== 'egg' || !list.length) for (const m of matches) add(...m); // an egg does not tell who is in it, unless there is no other place for it
    // An egg lies in the shop already, so letting go of it there must not sell it: only the button does
    if (f.place === 'line' || (f.place === 'egg' && by !== 'drag')) add(by === 'drag' ? markets[me].node : sellButton, 'sell', { type: 'sell', u });
    return list;
  }

  const moonsOf = (s) => s.teams.flatMap((t) => evening(t.line, t.gold));
  function showMoons(gives) {
    const at = new Map();
    for (const g of gives) { const x = at.get(g.to) ?? [0, 0]; at.set(g.to, [x[0] + g.atk, x[1] + g.hp]); }
    for (const seat of [0, 1]) for (const p of v.lineOf(seat)) { const x = at.get(p.u); scene.get(p.u)?.moon(x ? gainText(...x) : ''); }
  }
  /** Who would get what: { u: [atk, hp] }, gold and eggs by seat, the lines as they would be then, and what the evening would bring in them. */
  function outcome(action) {
    const next = v.after(action), gains = new Map(), gold = [0, 0], eggs = [0, 0];
    if (!next) return null;
    for (const g of next.log.at(-1).did) if (g.gold) gold[g.seat] += g.gold; else if (g.egg) eggs[g.seat]++; else { const x = gains.get(g.to) ?? [0, 0]; gains.set(g.to, [x[0] + g.atk, x[1] + g.hp]); }
    return { gains, gold, eggs, moons: moonsOf(next), lines: next.teams.map((t) => t.line) };
  }
  function clearGifts() {
    const sold = !drag?.on && targets.find((x) => x.kind === 'sell'), share = sold ? outcome(sold.action)?.gold[other] : 0; // as long as "Sell" is there it says what it brings, and so does the purse of my partner
    for (const t of scene.tokens.values()) t.gift();
    for (const m of markets) { m.plus.textContent = m.seat === other && share ? `+${share}` : ''; render(m.hatch); }
    if (v.camp()) { showMoons(moonsOf(v.state())); duels(); }
  }
  /** `sold`: the sign over my shop says already what I get for it. */
  function showGifts(what, sold = false) {
    if (!what) return;
    for (const [u, [a, h]] of what.gains) scene.get(u)?.gift([gainText(a, h), gainSign(a, h)]);
    what.gold.forEach((n, seat) => { markets[seat].plus.textContent = n && !(sold && seat === me) ? `+${n}` : ''; });
    what.eggs.forEach((n, seat) => render(markets[seat].hatch, n > 0 && [el('i', { html: SIGNS.egg }), `+${n}`]));
    showMoons(what.moons);
    duels(what.lines);
  }
  /** The two that meet first, on both boards: now, or in the lines as they would be. */
  function duels(lines = lanes.map((_, seat) => v.lineOf(seat))) { for (const { seat, duel: sign } of lanes) paintDuel(sign, lines[seat][0], v.foesAt(seat)[0]); }
  /** What a food does tonight does not change any number: these say it with a sign. */
  function tonight(id, p) {
    if (id === 'chili') return [`+${CHILI * helpings(p)}`, 'attack'];
    if (id === 'nut') return ['½', 'shell'];
    return FOODS[id].as ? [' ', FOODS[id].as] : ['0', ''];
  }
  /** The two together: what it brings for good, and what it does tonight. */
  function meal(id, p, g) {
    if (!g) return [tonight(id, p)];
    if (id === 'chili') return [[gainText(g[0] + CHILI * helpings(p), g[1]), gainSign(1, g[1])]];
    return id === 'nut' || FOODS[id].as ? [[gainText(...g), gainSign(...g)], tonight(id, p)] : [[gainText(...g), gainSign(...g)]];
  }
  /** Food says at once what it would do for everybody. */
  function showFood(u) {
    const f = v.find(u), places = placesFor(u, how), whats = places.map(({ action }) => outcome(action)), soup = f.x.id === 'soup';
    clearGifts();
    places.forEach(({ node }, i) => {
      const to = node.dataset.u, { x } = v.find(to), g = soup ? whats.map((w) => w?.gains.get(to)).filter(Boolean).sort((a, b) => a[1] - b[1])[0] : whats[i]?.gains.get(to); // soup is for the whole line: what everybody gets, whoever of them is served
      if (whats[i]) scene.get(to).gift(...meal(f.x.id, x, g));
    });
    if (FOODS[f.x.id].as) marks({ as: FOODS[f.x.id].as });
  }

  /**
   * Who is strong against whom. For the two in front that always stands between them, see `duels`. Everybody else has a plate only while somebody is
   * chosen or pointed at. `pet`: the wild ones that it is strong against, and those that are strong against it. `foe`: the same with all the pets that could
   * meet it. `as`: food that adds this type, so whoever becomes strong with it. At rest a pet farther back that would be strong has a ring around its type.
   */
  function marks({ pet = null, foe = null, as = null } = {}) {
    const said = new Map(), plates = (d, asked) => [d.pet && [d.pet, asked === 'pet' ? 'in' : 'out', 'pet'], d.foe && [d.foe, asked === 'pet' ? 'out' : 'in', 'foe']].filter(Boolean);
    for (const { seat } of lanes) {
      const row = v.foesAt(seat);
      v.fightersOf(seat).forEach((p, i) => {
        scene.get(p.u)?.ahead(i > 0 && !!row[0] && isStrong(p, row[0]));
        if (as && row[0] && !isStrong(p, row[0]) && isStrong({ ...p, as }, row[0])) said.set(p.u, [[as, 'out', 'pet']]);
      });
      if (pet) for (const m of row) said.set(m.u, plates(duel(pet, m), 'pet'));
    }
    if (foe) for (const p of v.pets()) said.set(p.u, plates(duel(p, foe), 'foe'));
    for (const t of scene.tokens.values()) if (t.kind === 'pet' || t.kind === 'wild') t.versus(said.get(t.u) ?? []);
    wrap.classList.toggle('is-asking', !!(pet || foe || as)); // then the sign between the two in front would say something else
  }
  /** What there is to say about somebody by its place on the table. */
  const about = (f) => (f?.place === 'line' ? { pet: v.fightersOf(f.seat)[f.i] } : f?.place === 'shop' ? { pet: f.x } : f?.place === 'foe' ? { foe: f.x } : {});

  // ---------------------------------------------------------------- choosing

  /** `by`: how it is held. What is dragged can be dropped where a tap would only look. */
  function choose(u, by = 'tap') {
    const dragged = by === 'drag';
    how = by;
    for (const x of targets) { x.node.classList.remove('is-target', 'is-aimed', 'is-under'); delete x.node.dataset.aim; if (x.node.classList.contains('pm-spot')) x.node.tabIndex = -1; else if (x.node.classList.contains('pm-lane')) x.node.removeAttribute('tabindex'); }
    if (chosen && chosen !== u) { scene.get(chosen)?.node.classList.remove('is-chosen'); for (const m of markets) m.purse.classList.remove('is-chosen'); }
    if (u !== asked) asked = null;
    chosen = u; aimed = null; targets = [];
    if (drag) drag.seen = -Infinity;
    render(markets[me].sale);
    const f = u && u !== 'coin' ? v.find(u) : null, theirs = v.camp() && (u === 'coin' ? coinSeat === other : f?.seat === other && f.place !== 'foe' && !v.usable(f)), wild = f?.place === 'foe';
    if (u && u !== 'coin' && !f) chosen = null;
    v.tell(chosen === 'coin' && coinSeat === other ? null : chosen, null, dragged);
    asks = chosen && !dragged ? question(u, theirs) : null;
    paintAsk();
    wrap.classList.toggle('is-choosing', !!chosen && !theirs && !wild);
    wrap.dataset.chosen = chosen ? (u === 'coin' ? 'coin' : f.place) : '';
    if (v.camp()) marks(chosen ? about(f) : {});
    if (!chosen || theirs) for (const b of [sellButton, pinButton]) v.appear(b, false);
    if (!chosen) return clearGifts();
    (u === 'coin' ? markets[coinSeat].purse : scene.get(u).node).classList.add('is-chosen');
    if (theirs) return;
    targets = placesFor(u, by);
    for (const x of targets) { x.node.classList.add('is-target'); x.node.dataset.aim = x.kind; if (x.node.matches('.pm-spot, .pm-lane')) x.node.tabIndex = 0; }
    if (f?.place === 'food') showFood(u); else clearGifts();
    const sold = targets.find((x) => x.kind === 'sell'), pins = !dragged && !!f?.pins;
    if (sold) render(dragged ? markets[me].sale : sellButton, [el('span', {}, 'Sell'), el('span', {}, `for ${v.after(sold.action).teams[me].gold - v.state().teams[me].gold}`, el('i', { class: 'pm-coin', html: SIGNS.coin }), !dragged && asked === u && '?')]);
    sellButton.classList.toggle('is-sure', asked === u);
    v.appear(sellButton, !!sold && !dragged && !asks, SOON_MS); v.appear(pinButton, pins, SOON_MS);
    if (pins) { pinButton.lastChild.textContent = f.x.pinned ? 'Unpin' : 'Pin'; pinButton.setAttribute('aria-pressed', String(!!f.x.pinned)); }
  }
  /** What I can say to my partner about somebody I look at: "Please" if it is theirs, and "Swap" where one of us has offered one pet for another. */
  function question(u, theirs) {
    if (!v.camp()) return null;
    const { teams } = v.state(), [mine, yours] = [teams[me].offer, teams[other].offer], deal = (o) => o && (o.u === u || o.for === u);
    if (deal(yours)) return { action: { type: 'swap', u: yours.for, for: yours.u }, what: 'swap', side: 'theirs', on: false };
    if (deal(mine)) return { action: { type: 'offer', u: mine.u, for: mine.for }, what: 'swap', side: 'mine', on: true }; // the same one again takes it back
    return theirs ? { action: { type: 'please', u }, what: 'please', side: 'mine', on: teams[me].wish === u } : null;
  }
  function paintAsk() {
    v.appear(askButton, !!asks, SOON_MS);
    if (!asks) return;
    const { what, side, on } = asks;
    if (askButton.dataset.testid !== what) { v.come(askButton, SOON_MS); askButton.dataset.testid = what; render(askButton, el('i', { html: what === 'swap' ? MORE_SIGNS.swap : SIGNS.wish }), el('span', {}, what === 'swap' ? 'Swap' : 'Please')); }
    askButton.dataset.side = side;
    askButton.setAttribute('aria-pressed', String(on)); askButton.classList.toggle('is-on', on);
  }

  /** The place under the pointer, before anything is decided: it shows who would get what. */
  function aim(x) {
    if (aimed === x) return;
    aimed?.node.classList.remove('is-aimed', 'is-under');
    aimed = x;
    if (!chosen) return;
    v.tell(chosen, x?.action ?? null, !!drag?.on);
    const { place } = v.find(chosen) ?? {}, food = place === 'food', what = x && !(place === 'egg' && x.kind === 'place' && x.action.onto) && outcome(x.action); // that would tell who is in the egg
    if (food && !what?.gains.size) showFood(chosen); else { clearGifts(); showGifts(what, x?.kind === 'sell'); }
    x?.node.classList.add('is-aimed');
    if (drag?.on) carry(x, what);
  }
  /** Whoever is dragged onto somebody lies over them, and so does the finger: what it brings is written above both. */
  function carry(x, what) {
    const on = !!x && ['match', 'eat', 'offer'].includes(x.kind), to = on && x.node.dataset.u, g = on && what?.gains.get(to), f = v.find(chosen), says = x?.kind === 'offer' ? [['Swap', 'swap']] : on && f?.place === 'food' ? meal(f.x.id, v.find(to).x, g) : g ? [[gainText(...g), gainSign(...g)]] : [];
    drag.node.classList.toggle('is-over', on);
    if (on) x.node.classList.add('is-under');
    render(bring, says.flatMap(([text, sign]) => [sign && el('i', { html: SIGNS[sign] ?? MORE_SIGNS[sign] }), text]));
    if (says.length) pops.append(bring); else bring.remove();
  }
  /** The target that this element belongs to. */
  const targetAt = (node) => { for (let n = node; n && n !== stage; n = n.parentElement) { const x = targets.find((t) => t.node === n); if (x) return x; } return null; };
  let put = null; // clears away what was held: that waits for the new state, so that the page is laid out once for both
  const clear = () => { const fn = put; put = null; fn?.(); };
  /** `away`: what else goes when it has been put down. */
  function perform(x, byKey, away = null) {
    const u = chosen, by = how;
    put = () => { away?.(); choose(null); tips.close(); };
    const done = v.act(x.action);
    clear();
    if (u === 'coin' && by !== 'drag' && v.camp() && v.state().teams[me].gold > 0) return choose(u, by); // a purse stays in the hand: one more tap over there, one more coin
    if (!done || !byKey) return;
    const next = u === 'coin' ? markets[me].purse : scene.get(u)?.node.isConnected ? scene.get(u).node : markets[me].node.querySelector('.pm-one') ?? rollButton;
    next.focus(); // where it was put may be gone
  }

  /** Whoever is touched notices it. */
  const hop = (art) => { if (art) pace.run(art, [{ transform: 'none' }, { transform: 'translateY(-10%) scale(.96, 1.05)', offset: 0.42, easing: 'ease-in' }, { transform: 'scale(1.06, .93)', offset: 0.78 }, { transform: 'none' }], { duration: 260, easing: 'ease-out' }); };
  /** Somebody or something was pressed. `seat` is for the purses: there are two of them. */
  function press(u, ev, seat = me) {
    if (dropped && ev.detail) return; // that was the end of a drag
    ev.stopPropagation();
    const node = u === 'coin' ? markets[seat].purse : scene.get(u)?.node;
    if (!v.camp() || !v.taken(ev)) { if (ev.detail) tips.open(node); return; }
    const keys = !ev.detail, x = chosen && targetAt(node); // whoever has no mark is only looked at, whatever I hold
    if (x) return void perform(x, keys);
    if (chosen === u && (u !== 'coin' || coinSeat === seat)) return choose(null);
    if (u === 'coin') { choose(null); coinSeat = seat; }
    choose(u, keys ? 'keys' : 'tap');
    if (u !== 'coin') hop(scene.get(u)?.art);
    tips.open(node);
    if (keys && asks && !targets.length) askButton.focus(); // else the focus stays with what I hold
  }
  /** A free place, or the whole of a board or shop. A press beside everything lets go of what was chosen. */
  function pressPlace(ev) {
    if ((dropped && ev.detail) || !v.camp()) return;
    ev.stopPropagation();
    const x = chosen && v.taken(ev) && targetAt(ev.currentTarget.classList.contains('pm-spot') ? ev.currentTarget : ev.target);
    if (x) perform(x, !ev.detail); else if (chosen) choose(null);
  }
  /** Somebody who has evolved cannot be bought back. So the first press only asks, on the same button. */
  const grown = (u) => formOf(v.find(u)?.x.steps ?? 0) > 1;
  function ask(u) { asked = u; choose(u, how); v.come(sellButton, SOON_MS); }
  function pressSell(ev) {
    const x = targets.find((t) => t.node === sellButton);
    if (!x || !v.taken(ev)) return;
    if (grown(chosen) && asked !== chosen) ask(chosen); else perform(x, !ev.detail);
  }
  function pressPin(ev) {
    const u = chosen;
    if (!u || !v.taken(ev)) return;
    choose(null);
    tips.close();
    v.act({ type: 'pin', u });
    if (!ev.detail) scene.get(u)?.node.focus();
  }
  function pressAsk(ev) {
    const it = asks, u = chosen;
    choose(null);
    tips.close();
    if (it && v.taken(ev)) v.act(it.action);
    if (!ev.detail) scene.get(u)?.node.focus();
  }

  // ---------------------------------------------------------------- dragging does the same as choosing and pressing a place

  const grip = el('i', { class: 'pm-grip', hidden: true }); // a mouse that holds something looks like it, wherever it is. A cursor on the page itself would be inherited by everything on it, and be reckoned anew for all of it
  stage.append(grip);
  stage.addEventListener('pointerdown', (ev) => {
    dropped = false;
    const node = ev.target.closest?.('.pm-one, .pm-purse');
    drag = null;
    if (!node || tips.covers || !v.camp() || !v.awake() || ev.button !== 0) return;
    const u = node.classList.contains('pm-purse') ? 'coin' : node.dataset.u, f = u === 'coin' ? { place: 'coin', seat: node === markets[me].purse ? me : other } : v.find(u);
    if (f && f.place !== 'foe' && v.usable(f)) drag = { u, node, id: ev.pointerId, x: ev.clientX, y: ev.clientY, on: false, coin: null, seen: -Infinity };
  });
  const inside = (r, { x, y }) => x >= r.left && x <= r.right && y >= r.top && y <= r.bottom, far = (r, { x, y }) => Math.hypot(r.left + r.width / 2 - x, r.top + r.height / 2 - y);
  /** Where everything is right now: the page, the place that the dragged one has come from, those it could go to, and those that take nothing: where it has come from, and a pillow on which it would not rest. */
  function survey() {
    const { node, coin } = drag, { translate } = node.style, none = [node, ...lanes.map((l) => l.spots[ROOM - 1]).filter((n) => n.isConnected && n.classList.contains('is-wanted') && !targets.some((x) => x.node === n))];
    node.style.translate = '';
    Object.assign(drag, { page: stage.getBoundingClientRect(), home: coin ? null : scene.middle(node), boxes: targets.map((x) => x.node.getBoundingClientRect()), none: none.map((n) => n.getBoundingClientRect()), seen: performance.now() });
    node.style.translate = translate;
  }
  const within = (n, at) => inside(n.getBoundingClientRect(), at);
  /** The place of a pillow under the finger, though there is still room in front of it, so nobody would rest there. As long as none is seen there is only ground, and that is the end of the line. */
  const early = (at) => lanes.find(({ seat, spots }) => v.lineOf(seat).length < ROOM && within(spots[ROOM - 1], at))?.spots[ROOM - 1], lies = (spot) => !!spot?.classList.contains('is-wanted');
  /** What was meant by letting go here, though nobody takes it: only the rules can say why. */
  function meant(u, at) {
    const f = u === 'coin' ? { place: 'coin' } : v.find(u);
    const seat = lanes.findIndex((l) => within(l.node, at)), line = seat < 0 ? [] : v.lineOf(seat), p = line.find((q) => q.u !== u && within(scene.get(q.u).node, at)), over = seat === other;
    if (!f || seat < 0) return null;
    if (f.place === 'coin') return over ? { type: 'coin', morning: v.state().morning } : null;
    if (f.place === 'relic') return over ? { type: 'give', id: u } : null;
    if (f.place === 'food') return p ? { type: 'feed', u, to: p.u } : null;
    if (p && canMatch(p, f.x)) return { type: f.place === 'line' ? 'move' : 'buy', u, onto: p.u };
    return p && f.place === 'line' && seat !== f.seat && line.length >= ROOM ? { type: 'offer', u, for: p.u } : { type: f.place === 'line' ? 'move' : 'buy', u, seat, at: Math.min(line.filter((q) => q.u !== u).length, ROOM - 1) };
  }
  /** It cannot be taken at all: what is the matter with the first thing one would do with it? */
  function stuck(u) {
    const f = u === 'coin' ? { place: 'coin' } : v.find(u), line = v.lineOf(me);
    return f?.place === 'coin' ? { type: 'coin', morning: v.state().morning } : f?.place === 'relic' ? { type: 'give', id: u } : f?.place === 'food' ? { type: 'feed', u, to: line[0]?.u } : { type: 'buy', u, seat: me, at: Math.min(line.length, ROOM - 1) };
  }
  const nodeOf = (u) => (u === 'coin' ? markets[me].purse : scene.get(u)?.node);
  /** What is under the finger stays there, even if its own place has moved in the meantime. */
  function follow() {
    if (!(performance.now() - drag.seen < SURVEY_MS)) survey();
    const { node, coin, at, grab, page, home, boxes, none } = drag;
    bring.style.transform = `translate(${at.x - page.left}px, ${at.y - page.top}px)`;
    if (coin) coin.style.translate = `${at.x - page.left}px ${at.y - page.top}px`; else node.style.translate = `${at.x - grab.x - home.x}px ${at.y - grab.y - home.y}px`;
    let best = null, least = REACH_PX, box = null;
    for (const [i, r] of boxes.entries()) { const d = Math.hypot(Math.max(r.left - at.x, 0, at.x - r.right), Math.max(r.top - at.y, 0, at.y - r.bottom)); if (d < least) { least = d; best = targets[i]; box = r; } }
    aim(best && none.some((r) => inside(r, at) && far(r, at) < far(box, at)) ? null : best);
  }
  /** The drag is over, and nothing comes of it. */
  function letGo() { if (!drag) return; const { node, coin } = drag; drag = null; bring.remove(); grip.hidden = true; node.classList.remove('is-dragged', 'is-over'); node.style.translate = ''; coin?.remove(); choose(null); }
  const ended = () => { dropped = true; setTimeout(() => { dropped = false; }, 0); }; // the click that follows a drag does nothing
  const onMove = (ev) => {
    if (!drag || ev.pointerId !== drag.id) return;
    drag.at = { x: ev.clientX, y: ev.clientY };
    if (!drag.on) {
      if (Math.hypot(ev.clientX - drag.x, ev.clientY - drag.y) < DRAG_PX) return;
      const from = scene.middle(drag.node);
      drag.grab = { x: drag.x - from.x, y: drag.y - from.y };
      if (drag.u === 'coin') { choose(null); coinSeat = me; }
      choose(drag.u, 'drag');
      tips.close();
      if (!targets.length) { const { u } = drag; drag = null; ended(); choose(null); return v.no(nodeOf(u), v.refusal(stuck(u))); }
      drag.on = true;
      grip.hidden = ev.pointerType === 'touch';
      if (drag.u === 'coin') { drag.coin = el('span', { class: 'pm-art is-thing is-coin is-flying', html: SIGNS.coin, style: { left: 0, top: 0, width: '34px', height: '34px' } }); pops.append(drag.coin); } else drag.node.classList.add('is-dragged');
    }
    follow();
  };
  const onUp = (ev) => {
    if (!drag || (ev.pointerId !== drag.id && ev.type !== 'blur')) return;
    const { u, node, on, coin, at, none } = drag, up = ev.type === 'pointerup', wish = up && on && !aimed && !inside(none[0], at) ? meant(u, at) : null, pillow = wish?.at === undefined ? null : early(at); // back where it has come from, nothing else was meant
    const x = !up ? null : aimed ?? (wish && ((wish.onto && v.find(u).place === 'egg') || (pillow && !lies(pillow))) && v.after(wish) ? { kind: wish.onto ? 'match' : 'place', action: wish } : null); // an egg on its twin: nothing there has told so, but it works
    drag = null;
    if (!on) return;
    ended();
    const why = !x && up && (lies(pillow) ? REST_LINE : wish && v.refusal(wish));
    const away = () => { bring.remove(); grip.hidden = true; node.classList.remove('is-dragged', 'is-over'); coin?.remove(); };
    const unsure = x?.kind === 'sell' && grown(u);
    if (x && !unsure) perform(x, false, away); else { away(); choose(null); }
    if (node.style.translate) { const from = node.style.translate; node.style.translate = ''; pace.run(node, [{ translate: from }, { translate: '0 0' }], { duration: 220, easing: 'ease-out' }); } // it did not go anywhere: back
    if (why) v.no(lies(pillow) ? pillow : nodeOf(u), why);
    if (unsure) { how = 'tap'; ask(u); }
  };
  /** A press beside the whole game lets go as well. */
  const onAway = (ev) => { if (chosen && !drag && !stage.contains(ev.target)) { choose(null); tips.close(); } };
  const EVERYWHERE = [['pointermove', onMove], ['pointerup', onUp], ['pointercancel', onUp], ['blur', onUp], ['pointerdown', onAway]];
  for (const [type, fn] of EVERYWHERE) window.addEventListener(type, fn);
  stage.addEventListener('pointerover', (ev) => {
    if (drag || ev.pointerType === 'touch') return;
    if (chosen && targets.length) return aim(targetAt(ev.target));
    if (chosen || !v.camp()) return;
    const node = ev.target.closest?.('.pm-one'), f = node && v.find(node.dataset.u);
    if (f?.place === 'food' && v.usable(f)) return showFood(node.dataset.u);
    clearGifts();
    marks(about(f));
  });
  stage.addEventListener('focusin', (ev) => { if (chosen && targets.length && ev.target.matches(':focus-visible')) aim(targetAt(ev.target)); });
  stage.addEventListener('click', () => { if (chosen && !dropped) choose(null); });

  // ---------------------------------------------------------------- the keyboard

  const onKey = (ev) => {
    if (ev.key !== 'Escape' || ev.defaultPrevented || v.busy() || (!chosen && !tips.isOpen)) return;
    const node = chosen && (chosen === 'coin' ? markets[coinSeat].purse : scene.get(chosen)?.node), inside = stage.contains(document.activeElement);
    choose(null);
    if (node && inside) node.focus();
    tips.close(); // last of all: the focus would open it again
  };
  document.addEventListener('keydown', onKey);
  /** The arrow keys go to whatever is nearest in that direction: a place for the chosen thing, or any button. Enter puts it there. */
  const WAYS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
  /** With the focus nowhere an arrow key goes straight to what one would take first, and not through all the buttons of the page. */
  const onArrow = (ev) => {
    if (!WAYS[ev.key] || ev.defaultPrevented || ev.ctrlKey || ev.altKey || ev.metaKey || v.busy() || (document.activeElement ?? document.body) !== document.body || document.querySelector('dialog[open]')) return;
    const first = ['.pm-pick', '.pm-market.is-mine .pm-rack .pm-one', '.pm-bar button'].flatMap((q) => [...stage.querySelectorAll(q)]).find((n) => n.getClientRects().length);
    if (first) { ev.preventDefault(); first.focus(); }
  };
  document.addEventListener('keydown', onArrow);
  stage.addEventListener('keydown', (ev) => {
    if (ev.defaultPrevented || ev.ctrlKey || ev.altKey || ev.metaKey || v.busy()) return;
    const here = document.activeElement, way = WAYS[ev.key];
    if ((ev.key === 'Enter' || ev.key === ' ') && here.classList.contains('pm-lane')) { const x = targets.find((t) => t.node === here); ev.preventDefault(); if (x && v.awake()) perform(x, true); return; }
    if (!way) return;
    ev.preventDefault();
    const from = scene.middle(here), nodes = chosen && targets.length ? targets.map((t) => t.node) : [...stage.querySelectorAll('button:not([tabindex="-1"])')];
    let best = null, least = Infinity;
    for (const node of nodes) {
      const to = scene.middle(node), along = (to.x - from.x) * way[0] + (to.y - from.y) * way[1], across = Math.abs((to.x - from.x) * way[1]) + Math.abs((to.y - from.y) * way[0]);
      if (node === here || !to.seen || along < 4) continue;
      const far = along + across * 2.5;
      if (far < least) { least = far; best = node; }
    }
    best?.focus();
  });

  return {
    choose, press, pressPlace, pressSell, pressPin, pressAsk, letGo,
    get chosen() { return chosen; },
    /** Whether something is in the hand of somebody who plays with the keyboard. */
    get byKeys() { return !!chosen && how === 'keys'; },
    /** What is being dragged right now, or null. */
    get held() { return drag?.on ? drag.u : null; },
    /** The state has changed, and with it the places. What I have chosen stays chosen, and what I drag stays under my finger. */
    refresh() {
      if (put) return clear();
      if (drag?.on) { if (chosen && (drag.u === 'coin' || drag.node.isConnected)) { choose(chosen, 'drag'); follow(); } else letGo(); } else choose(chosen, how);
    },
    stop() { document.removeEventListener('keydown', onKey); document.removeEventListener('keydown', onArrow); for (const [type, fn] of EVERYWHERE) window.removeEventListener(type, fn); },
  };
}
