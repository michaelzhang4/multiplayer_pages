// The ability cards. Before the flight they lie on the table, and the two choose together: each marks cards, and it goes on when both have marked the same
// ones. Then the chosen ones lie in the cockpit.
import { el, render } from '../../core/dom.js';
import { CARDS, FLIGHTS, canUse } from './logic.js';
import { CARD_ICONS } from './art.js';
import { ABOUT, CARD_TEXTS } from './words.js';

/** What a card does when one of us uses it. The other cards work by themselves. */
export const USES = { anticipation: 'again', adaptation: 'flip', together: 'swap' };

/** The table with all six cards. @param {{ me: number, partner: () => string, mark: (card: string) => void }} o */
export function createTable({ me, partner, mark }) {
  const title = el('h2', {}), line = el('p', { role: 'status', 'data-testid': 'cards-line' });
  const cards = CARDS.map((card) => {
    const [name, text] = CARD_TEXTS[card], marks = el('span', { class: 'lp-pick__marks' });
    return { card, marks, node: el('button', { type: 'button', class: 'lp-pick', 'data-testid': `card-${card}`, onclick: () => mark(card) }, el('span', { html: CARD_ICONS[card] }), el('b', {}, name), el('span', { class: 'lp-pick__text' }, text), marks) };
  });
  const node = el('section', { class: 'lp-table', 'aria-label': 'Ability cards', 'data-testid': 'cards', hidden: true }, el('header', {}, title, line), el('div', { class: 'lp-picks' }, cards.map((c) => c.node)));
  return {
    node,
    paint(state) {
      node.hidden = state.phase !== 'cards' || !!state.over;
      if (node.hidden) return;
      const most = FLIGHTS[state.flight].cards, [mine, theirs] = [me, 1 - me].map((seat) => state.marks[seat]);
      title.textContent = `Choose ${most === 1 ? 'a card' : `${most} cards`} together`;
      line.textContent = mine.length < most ? '' : theirs.length < most ? `${partner()} is still choosing` : `${partner()} has other cards`;
      for (const c of cards) {
        const by = [state.pilot, 1 - state.pilot].filter((seat) => state.marks[seat].includes(c.card));
        c.node.setAttribute('aria-pressed', String(mine.includes(c.card)));
        c.node.setAttribute('aria-label', `${CARD_TEXTS[c.card].join('. ')}${theirs.includes(c.card) ? ` Marked by ${partner()}.` : ''}`);
        render(c.marks, by.map((seat) => el('i', { class: seat === state.pilot ? 'is-pilot' : 'is-copilot' })));
      }
    },
  };
}

/** The chosen cards. `use` hears of a card somebody presses. */
export function createHand({ me, tips, use }) {
  const node = el('div', { class: 'lp-cards', 'data-testid': 'hand' }), chosen = new Map();
  return {
    node,
    paint(state, asking) {
      if (state.phase === 'cards') return;
      for (const card of state.cards) if (!chosen.has(card)) {
        const button = el('button', { type: 'button', class: 'lp-ability', 'data-testid': `use-${card}`, 'data-card': card, 'aria-label': CARD_TEXTS[card].join('. '), onclick: () => use(card) }, el('span', { html: CARD_ICONS[card] }), el('span', { class: 'lp-ability__name' }, CARD_TEXTS[card][0]));
        chosen.set(card, button); node.append(button);
      }
      for (const [card, button] of chosen) {
        const ready = canUse(state, me, card);
        button.classList.toggle('is-ready', ready);
        button.classList.toggle('is-spent', state.spent.includes(card) || (card === 'adaptation' && state.flipped[me]));
        if (card in USES) button.setAttribute('aria-pressed', String(asking === card));
        tips.set(button, () => ABOUT.card(state, card, me), ready); // where a press does nothing, it asks what the card is
      }
    },
    /** A card has just done something. */
    flash(card) { const button = chosen.get(card); if (!button) return; button.classList.remove('is-firing'); void button.offsetWidth; button.classList.add('is-firing'); },
    button: (card) => chosen.get(card),
  };
}
