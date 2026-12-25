// What lies there to be taken: the starters, the first relics, and the spoils after every fight that was won. Each of the two takes one thing. Until both
// have one everybody can change their mind, then the two things fly to whom they belong. The page says when it is there, the motion comes from moments.js.
import { el, render } from '../../core/dom.js';
import { FOOD, RELIC, SPOIL, ability, nameOf, relicLine } from './about.js';
import { TABLE, THINGS, egg, trophy } from './art/things.js';
import { PETS, WILD, born, isRelic } from './roster.js';
import { numbers, write } from './scene.js';

const TITLE = { starter: 'Choose your starter', relic: 'Take a relic', spoils: 'Each of you takes one' };
export const PICKING = Object.keys(TITLE);

/**
 * @param {object} v
 * @param {{ button: () => HTMLElement }} v.album   what the two have seen in earlier runs. It is offered before a run begins, as soon as something is in it
 * @param {() => string} v.friend     the name of my partner
 * @param {(x: { type, tier? }) => Node} v.kindOf   the sign of a type, with the tier
 * @param {(node: Element, foods: { id }[]) => void} v.explain   gives the basket a card that says what is in it
 * @param {(id: string, ev: Event) => void} v.onPick
 */
export function createOffer({ me, other, scene, moments, album, prefix, friend, kindOf, explain, onPick }) {
  const node = el('div', { class: 'pm-offer', 'data-testid': 'offer', hidden: true });
  let what = '', key = '', leaving = false, turn = 0;
  const sideOf = (seat) => (seat === me ? 'mine' : 'theirs'), cards = () => [...node.querySelectorAll('.pm-pick')];

  /** What it says, to me: my partner's things help their side. */
  const words = (id, theirs = false) => (isRelic(id) ? relicLine(id, theirs ? 'you' : friend(), theirs ? friend() : 'you') : PETS[id] ? ability({ id, steps: 0 }, theirs ? 'you' : friend()) : null);
  /** Picture, name and words of one of them. */
  function goods(state, id) {
    if (state.phase === 'starter') {
      // Behind it stands what it will be one day, as a shadow
      return { art: scene.drawing(id, 1), shade: scene.drawing(id, 3, 'is-shadow'), name: nameOf(id), words: words(id), type: PETS[id].type, nums: born(id, 0) };
    }
    if (isRelic(id)) return { art: scene.thing(THINGS[id]), name: RELIC[id][0], words: words(id) };
    const { finds } = state, [name, line] = SPOIL[id];
    if (id === 'egg' && finds) { const { type, tier } = PETS[finds.egg.id]; return { art: scene.thing(egg(type, 'whole', `${prefix}-e`)), name, words: line, type, tier }; }
    const inside = id === 'basket' && finds && [...new Set(finds.basket.map((x) => FOOD[x.id][0]))];
    if (inside) return { art: el('span', { class: 'pm-pair' }, finds.basket.map((x) => scene.thing(THINGS[x.id]))), name, words: inside.length > 1 ? inside.join(' and ') : `${inside[0]} ×2` };
    if (id === 'berry' && finds?.berry) return { art: el('span', { class: 'pm-pair is-three' }, finds.berry.map((x) => scene.thing(THINGS[x.id]))), name, words: line };
    return { art: scene.thing(TABLE[id === 'honey' ? 'honeypot' : id] ?? THINGS[id]), name, words: line };
  }

  function card(state, id) {
    const g = goods(state, id), first = state.phase === 'starter', name = el('b', { class: 'pm-pick__name' }, g.type && kindOf(g), g.name), lines = el('span', { class: 'pm-pick__words' }, g.words), nums = g.nums && numbers(g.nums.atk, g.nums.hp).node;
    // Moments moves the first child, and stamps the last one on it
    const node = el('button', { type: 'button', class: `pm-pick ${first ? 'is-pet' : 'is-thing'}`, 'data-id': id, 'data-type': first ? g.type : null, 'data-testid': `pick-${id}`, onclick: (ev) => onPick(id, ev) },
      el('span', { class: 'pm-pick__art' }, g.art), g.shade && el('span', { class: 'pm-pick__shade', 'aria-hidden': 'true' }, g.shade), first ? el('span', { class: 'pm-pick__text' }, name, nums, lines) : [name, lines], el('span', { class: 'pm-pick__who' }));
    if (id === 'basket' && state.finds?.basket) explain(node, state.finds.basket);
    return node;
  }

  /** Who has which one. `aloud`: whoever has just been taken hops. */
  function mark(picks, aloud) {
    for (const n of cards()) {
      const who = picks.indexOf(n.dataset.id), flag = n.querySelector('.pm-pick__who'), before = flag.dataset.side ?? '', side = who < 0 ? '' : sideOf(who);
      n.classList.toggle('is-taken', who === other); n.classList.toggle('is-picked', who === me);
      n.setAttribute('aria-pressed', String(who === me)); n.setAttribute('aria-disabled', String(who === other));
      flag.dataset.side = side;
      write(flag, who < 0 ? '' : who === me ? 'You' : friend());
      const line = words(n.dataset.id, who === other);
      if (line) write(n.querySelector('.pm-pick__words'), line);
      if (aloud && side && side !== before) moments.take(n, who === me);
    }
  }

  function put() { turn++; leaving = false; node.classList.remove('is-leaving'); node.removeAttribute('style'); }

  return {
    node,
    /** The things are on their way to their owners, and the page is there behind them already. */
    get leaving() { return leaving; },
    /**
     * @param {boolean} on       whether it is there to be seen
     * @param {object | null} won   the boss that has just been beaten on this screen, and `at`, where it sits: first it is shown whose its trophy is now
     */
    paint(state, on, won = null) {
      if (leaving) return;
      const next = on ? `${state.phase}.${state.morning}.${state.offer}` : '', fresh = next !== what, full = on ? `${next}.${state.picks}.${friend()}` : '';
      node.hidden = !on;
      if (full === key) return;
      what = next; key = full;
      if (!on) return void render(node);
      if (fresh) {
        const { phase, offer } = state, book = phase === 'starter' && album.button(), old = book && parseInt(book.textContent.replace(/^\D+/, ''), 10) > 0;
        node.dataset.what = phase;
        node.classList.toggle('has-album', old);
        render(node, moments.won(state, { me, friend: friend() }), el('h2', {}, TITLE[phase]), el('div', { class: 'pm-offer__row', 'data-of': offer.length }, offer.map((id) => card(state, id))), old && book);
        const prize = won && state.battle?.trophy, theirs = prize?.seat === other;
        moments.deal(cards(), prize && { boss: { id: won.id, name: nameOf(won.id), type: WILD[won.id].type }, relic: { art: trophy(prize.id, `${prefix}-w`), name: RELIC[prize.id][0], words: words(prize.id, theirs) }, mine: !theirs, blow: prize.blow, friend: friend(), from: won.at });
      }
      mark(state.picks, !fresh);
    },
    /**
     * Both have one. It stays where it is, whatever the page behind it does, until the things have landed. `to`: by seat, finds the place where each belongs.
     * Returns whether it came to its end: false if something else has begun in the meantime.
     */
    async share(picks, to) {
      const mine = ++turn, all = cards(), { offsetLeft: x, offsetTop: y, offsetWidth: w, offsetHeight: h } = node;
      leaving = true;
      Object.assign(node.style, { inset: 'auto', left: `${x}px`, top: `${y}px`, width: `${w}px`, height: `${h}px` });
      node.classList.add('is-leaving');
      mark(picks, false);
      if (all.length) await moments.share({ cards: all, picks: picks.map((id) => all.findIndex((n) => n.dataset.id === id)), to, me });
      if (mine !== turn) return false;
      put();
      return true;
    },
    /** Whatever was on its way is gone. */
    put,
  };
}
