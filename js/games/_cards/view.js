import { el, render } from '../../core/dom.js';

export function mount(root, api) {
  let state = null, seen = 0;
  const status = el('p', { class: 'status', role: 'status', 'data-testid': 'cards-status' });
  const spots = api.players.map((_, seat) => el('div', { class: 'spot', style: { '--c': `var(--p${seat})` }, 'data-testid': `spot-${seat}` }));
  const hand = el('div', { class: 'hand' });
  root.append(el('div', { class: 'g-_cards' }, status, el('div', { class: 'spots' }, spots), hand));

  function draw() {
    if (!state) return;
    const { over } = state, won = !state.table.some(Boolean) && state.won, cards = won ? state.won.cards : state.table;
    spots.forEach((node, seat) => {
      const p = api.players[seat];
      render(node, el('span', { class: 'player' }, p.name, state.away[seat] && ' (away)'),
        el('span', { class: 'played', dataset: { win: won && state.won.seat === seat } }, cards[seat] ?? '·'), el('span', { class: 'points' }, `${state.points[seat]} won, ${state.left[seat]} left`));
      root.dispatchEvent(new CustomEvent('mp:seat', { bubbles: true, detail: { seat, mark: !over && state.turn === seat ? 'turn' : null, label: 'to play' } }));
    });
    render(hand, state.hand.map((card) => el('button', { type: 'button', class: 'card', 'data-testid': `card-${card}`, disabled: over || state.turn !== api.seat, onclick: () => api.dispatch({ type: 'play', card }) }, card)));
    status.textContent = over ? 'All cards are played' : state.turn === api.seat ? 'Play a card' : `Waiting for ${api.players[state.turn].name}`;
    if (!over) return;
    const best = Math.max(...state.points), winners = api.players.filter((p) => state.points[p.seat] === best), mine = winners.some((p) => p.seat === api.seat);
    api.result({ tone: mine ? 'win' : 'lose', title: `${winners.map((p) => p.name).join(' and ')} won`, subtitle: `With ${best} ${best === 1 ? 'round' : 'rounds'}.` });
  }
  const off = api.onPlayers(draw);
  return {
    update(next, info) {
      state = next;
      draw();
      if (!info.initial && state.last.n > seen) api.sound('card');
      seen = state.last.n;
    },
    destroy() { off(); },
  };
}
