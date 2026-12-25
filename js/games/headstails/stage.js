// The pieces on the stage: the opponent, both lines of health, the four animals, the rounds, and the line that tells a chain.
// They only know how to look; view.js decides what they show while you plan, play.js what happens in a fight.
import { el, render } from '../../core/dom.js';
import { animalSVG } from '../_animals/animals.js';
import { HALF, ROUNDS, TEAM } from './fight.js';
import { headSign, sign, tailSigns, toneOf } from './signs.js';
import { NAMES, WHEN, foeWhat, foeWhen, ordinal } from './words.js';

export const icon = (name, cls = '') => el('i', { class: `ht-sign is-${toneOf(name)} ${cls}`, html: sign(name) });
export const signsOf = (part, id) => (part === 0 ? [headSign(id)] : tailSigns(id)).map((s) => icon(s));

/** One half of an animal: a button that moves between the team and the bench. */
export function createHalf(part, id, owners, onTap) {
  const art = el('span', { class: 'ht-art', html: animalSVG(part === 0 ? id : null, part === 1 ? id : null, { owners }) });
  const text = el('span', { class: 'ht-text' }), copies = el('span', { class: 'ht-copies', hidden: true });
  const node = el('button', { type: 'button', class: `ht-half ${part === 0 ? 'is-head' : 'is-tail'}${NAMES[id].length > 9 ? ' is-long' : ''}`, 'data-testid': `half-${id}`, 'data-half-id': id, 'data-part': part, onclick: (ev) => onTap(part, id, ev) },
    art, el('span', { class: 'ht-say' }, el('span', { class: 'ht-signs' }, signsOf(part, id)), el('b', { class: 'ht-name' }, NAMES[id]), copies, text));
  let words = '';
  return {
    part, id, node, art,
    set(short, full, lv) {
      words = short;
      text.textContent = short;
      node.setAttribute('aria-label', full);
      copies.hidden = lv < 2;
      copies.textContent = `×${lv}`;
      copies.dataset.lv = lv;
    },
    /** Other words for a moment; without any its own come back. */
    say(other) { text.textContent = other ?? words; },
    lit(on) { node.classList.toggle('is-lit', on); },
  };
}

/** Health and shield of one side. */
function createBar(cls, name, testid) {
  const fill = el('i', { class: 'ht-fill' }), ghost = el('i', { class: 'ht-fill is-ghost' }), hp = el('b'), most = el('small'), sh = el('b'), shield = el('span', { class: 'ht-shield', hidden: true, html: sign('shield') }, sh);
  const node = el('div', { class: `ht-bar ${cls}`, 'data-testid': testid, role: 'img' }, ghost, fill, el('span', { class: 'ht-health', html: sign('heart') }, hp, most), shield);
  let now = { hp: 1, max: 1, shield: 0 };
  return {
    node,
    get now() { return now; },
    set(change) {
      now = { ...now, ...change };
      for (const f of [fill, ghost]) f.style.transform = `scaleX(${now.hp / now.max})`;
      hp.textContent = now.hp;
      most.textContent = `/${now.max}`;
      sh.textContent = now.shield;
      shield.hidden = !now.shield;
      node.setAttribute('aria-label', `${name}: ${now.hp} of ${now.max} health${now.shield ? `, ${now.shield} shield` : ''}`);
    },
  };
}

const JOLT = [{ translate: '0 0' }, { translate: '-5px 2px' }, { translate: '5px -1px' }, { translate: '-3px 0' }, { translate: '0 0' }];

/** The drawing of an opponent, with a pale border because it belongs to nobody. The half I may not see hangs behind a curtain. */
export function beastArt({ head, tail }, cls = '') {
  return el('span', { class: `ht-beast-one ${cls}`, html: animalSVG(head, tail, { owners: [null, null] }) },
    head === null && el('i', { class: 'ht-drape is-head' }), tail === null && el('i', { class: 'ht-drape is-tail' }));
}
/** One half of an ability in words. `partner`: who can read it, if I cannot. */
export function abilityWords(part, ability, partner) {
  const id = part === 0 ? ability.head : ability.tail;
  if (id === null) return el('p', { class: 'ht-words is-hidden' }, icon('hidden'), el('span', {}, el('span', { class: 'ht-who' }, partner), ' can read this'));
  return el('p', { class: 'ht-words' }, el('span', { class: 'ht-signs' }, signsOf(part, id)), el('span', {}, part === 0 ? foeWhen(id) : foeWhat(ability)));
}

/** @param {() => string} partner  the partner's name, for what only they can read */
export function createBeast(them, partner) {
  const art = el('div', { class: 'ht-beast-art' }), attack = el('div', { class: 'ht-attack' }), when = el('div', { class: 'ht-b-when' }), what = el('div', { class: 'ht-b-what' });
  const node = el('div', { class: 'ht-beast', 'data-testid': 'opponent', tabindex: '0' }, them.node, attack, when, art, what);
  let foe = null, shown = [], rows = [], rage = 0;

  function paint() {
    render(art, shown[1] && beastArt(shown[1], 'is-second'), beastArt(shown[0]));
    rows = shown.map((x, a) => [0, 1].map((part) => { const w = abilityWords(part, x, partner()); w.dataset.ability = a; if (x.later) w.prepend(el('small', {}, `Round ${HALF + 1}`)); return w; }));
    render(when, rows.map((r) => r[0]));
    render(what, rows.map((r) => r[1]));
    render(attack, icon('attack'), el('b', {}, `${foe.attack + rage}`), foe.times > 1 && el('span', {}, `×${foe.times}`));
    attack.setAttribute('aria-label', `Hits you for ${foe.attack + rage}${foe.times > 1 ? `, ${foe.times} times` : ''} in every round`);
    attack.classList.toggle('is-raging', rage > 0);
    node.classList.toggle('has-two', shown.length > 1);
  }
  return {
    node, art,
    get foe() { return foe; },
    /** @param {object[]} [abilities]  what is to be seen of them, if that is less than is known */
    set(next, abilities = next.abilities, angry = 0) {
      foe = next; rage = angry;
      shown = abilities.map((x) => ({ ...x }));
      if (shown.length < 2 && next.later) shown.push({ ...next.later, later: true });
      node.classList.remove('is-down', 'is-hushed');
      paint();
    },
    /** It has happened, so now both know. */
    reveal(a, ability) {
      if (!ability || !shown[a] || (shown[a].head !== null && shown[a].tail !== null)) return;
      const part = shown[a].head === null ? 0 : 1;
      shown[a] = { ...ability };
      paint();
      rows[a][part].classList.add('is-new');
    },
    act(a, pace) {
      for (const w of rows[a] ?? []) { w.classList.add('is-on'); pace.wait(700).then(() => w.classList.remove('is-on')); }
      pace.run(art, [{ scale: 1 }, { scale: 1.12 }, { scale: 1 }], { duration: 300 });
    },
    lunge(pace) { pace.run(art, [{ translate: '0 0' }, { translate: '0 -6%' }, { translate: '0 16%' }, { translate: '0 0' }], { duration: 380, easing: 'ease-in' }); },
    shake(pace) { pace.run(art, JOLT, { duration: 240 }); },
    fall(pace) { node.classList.add('is-down'); pace.run(art, [{ rotate: '0deg', translate: '0 0' }, { rotate: '-7deg', translate: '0 -12%', offset: 0.3 }, { rotate: '12deg', translate: '0 40%' }], { duration: 800 }); },
    rage(n) { rage += n; paint(); },
    hush(on) { node.classList.toggle('is-hushed', on); },
    /** Somebody has another name or colour now. */
    refresh() { if (foe) paint(); },
  };
}

function createAnimal(i) {
  const places = [el('div', { class: 'ht-place is-head' }), el('div', { class: 'ht-place is-tail' })];
  const badge = el('span', { class: 'ht-badge', hidden: true }), did = el('span', { class: 'ht-did', hidden: true });
  const node = el('div', { class: 'ht-animal', 'data-testid': `animal-${i + 1}`, 'data-light': 'on' }, places, el('span', { class: 'ht-no' }, `${i + 1}`), badge, did);
  const halves = [null, null];
  let state = 'on';
  const light = (v) => { state = v; node.dataset.light = v; };
  return {
    node, places,
    put(half) { halves[half.part] = half; if (half.node.parentElement !== places[half.part]) places[half.part].replaceChildren(half.node); },
    half: (part) => halves[part],
    art: (part) => halves[part].art,
    /** Where the drawing of a half stands once it stands still: it may be sliding there from the bench right now. */
    spot(part, x, y) { const a = halves[part].art; return { box: places[part], x: a.offsetLeft + a.offsetWidth * x, y: a.offsetTop + a.offsetHeight * y }; },
    say: (part, text) => { halves[part].say(text); halves[part].lit(true); },
    get acted() { return state === 'acting' || state === 'done'; },
    get light() { return state; },
    reset(v) { light(v); badge.hidden = true; for (const h of halves) { h?.say(); h?.lit(false); } },
    wake(ev, pace) {
      light('awake');
      halves[0].lit(true);
      if (ev === 'pull') halves[0].say(WHEN.pull[0]);
      pace.run(node, [{ translate: '0 0' }, { translate: '0 -5%' }, { translate: '0 0' }], { duration: 260 });
    },
    act(k, plus, pace) {
      light('acting');
      badge.hidden = false;
      render(badge, el('b', {}, ordinal(k)), plus > 0 && el('span', {}, `+${plus}`));
      badge.dataset.k = k;
      pace.run(node, [{ scale: 1 }, { scale: 1.045 }, { scale: 1 }], { duration: 260 });
      pace.run(badge, [{ scale: 0 }, { scale: 1.35 }, { scale: 1 }], { duration: 260 });
    },
    done() { if (state === 'acting') light('done'); },
    /** What it has done in the last fight. */
    tally(t) {
      did.hidden = !t;
      if (!t) return;
      render(did, el('span', { class: 'ht-acts' }, `${t.acts}×`), [['hit', t.hit], ['shield', t.shield], ['heal', t.heal]].filter(([, v]) => v).map(([s, v]) => el('span', { class: `is-${s}` }, icon(s), `${v}`)));
      did.setAttribute('aria-label', `Acted ${t.acts} times: ${t.hit} damage, ${t.shield} shield, ${t.heal} healing`);
    },
  };
}

/** The line under the stage: the text of a piece while you plan, the chain while it runs. */
function createStrip() {
  const node = el('div', { class: 'ht-line', 'data-testid': 'line' });
  let row = null, token = null, part = null;
  function push(cls, ...inside) { if (row.childElementCount) row.append(icon('next', 'ht-then')); const t = el('span', { class: `ht-token ${cls}` }, inside); row.append(t); fit(); return t; }
  /** The longest chains with two answers of the opponent are wider than a phone: then the whole line gets a little smaller. */
  function fit() { row.style.zoom = ''; const all = row.scrollWidth, room = row.clientWidth; if (all > room + 1) row.style.zoom = Math.max(0.6, room / all); }
  const counter = (t) => { let sum = 0; const b = el('b', { class: 'ht-n' }); t.append(b); return { add(n) { sum += n; b.textContent = sum; fit(); } }; };
  return {
    node,
    /** @param {{ title: string, lines: string[], tone?: string }} card */
    info(card) { node.dataset.kind = 'info'; render(node, card && [el('b', { class: 'ht-title' }, card.title), el('span', {}, card.lines.join(' '))]); },
    round(n) { node.dataset.kind = 'chain'; row = el('div', { class: 'ht-chain' }); render(node, row); push('is-source', icon('start'), el('span', {}, `Round ${n}`)); },
    begin(by, round) {
      node.dataset.kind = 'chain';
      row = el('div', { class: 'ht-chain', 'data-testid': 'chain' });
      render(node, row);
      token = push('is-source', icon(by), el('span', {}, by === 'start' ? `Round ${round}` : by === 'end' ? `Round ${round} ends` : 'It attacks'));
    },
    source: () => counter(token),
    foe(name) { return counter(push('is-theirs', icon(name))); },
    add(i, name, k) { token = push('is-us', el('b', { class: 'ht-no' }, `${i + 1}`), icon(name)); token.dataset.k = k; part = null; },
    /** What the animal of the last token has done: three hits are one number, a shield and a hit are two. */
    did(kind, n) { if (part?.kind !== kind) { if (part) token.append(icon(kind)); part = { kind, ...counter(token) }; } part.add(n); },
    end(text, damage) { node.append(el('p', { class: 'ht-why', 'data-testid': 'why' }, icon('stop'), text, damage > 0 && el('span', { class: 'ht-sum' }, `${damage} damage`))); },
  };
}

function createRounds() {
  const label = el('span', {}), pips = Array.from({ length: ROUNDS }, (_, i) => el('i', { class: i === HALF ? 'is-second' : '' })), node = el('div', { class: 'ht-rounds', role: 'img' }, label, el('span', { class: 'ht-pips' }, pips));
  let now = 0;
  return {
    node,
    get now() { return now; },
    /** The light of this round: what wakes up with the clock is woken from there. */
    get pip() { return pips[Math.max(0, now - 1)]; },
    set(n) { now = n; label.textContent = n ? `Round ${n}` : `${ROUNDS} rounds`; pips.forEach((p, i) => p.classList.toggle('is-on', i < n)); node.setAttribute('aria-label', n ? `Round ${n} of ${ROUNDS}` : `${ROUNDS} rounds`); },
  };
}

export function createStage({ partner, clearWires }) {
  const us = createBar('is-us', 'You', 'our-health'), them = createBar('is-them', 'Opponent', 'their-health'), rounds = createRounds(), strip = createStrip();
  const animals = Array.from({ length: TEAM }, (_, i) => createAnimal(i)), beast = createBeast(them, partner);
  const team = el('div', { class: 'ht-team', 'data-testid': 'team' }, animals.map((a) => a.node)), mid = el('div', { class: 'ht-mid' }, us.node, rounds.node);
  // one acts at a time
  for (const a of animals) { const act = a.act; a.act = (...args) => { animals.forEach((x) => x !== a && x.done()); act(...args); }; }
  return {
    us, them, rounds, strip, animals, beast, team, mid,
    /** Before a chain: everybody asleep. */
    dark() { clearWires(); animals.forEach((a) => a.reset('off')); },
    /** While you plan: the light is on, and every text is its own again. */
    bright() { animals.forEach((a) => a.reset('on')); team.classList.remove('is-down'); },
    /** Whoever is awake but has not acted yet goes back to sleep. */
    sleep() { for (const a of animals) if (a.light === 'awake') a.reset('off'); },
    faint() { animals.forEach((a) => a.reset('off')); team.classList.add('is-down'); },
    shake(pace) { pace.run(team, JOLT, { duration: 240 }); },
  };
}
