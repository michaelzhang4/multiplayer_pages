// Drawing and input. The view never changes the state: it sends actions and redraws when update() is called.
import { el } from '../../core/dom.js';

export function mount(root, api) {
  let state = null;
  let seen = 0; // last action number we already played a sound for

  const status = el('p', { class: 'status', role: 'status', 'data-testid': 'ttt-status' });
  const cells = Array.from({ length: 9 }, (_, i) => el('button', {
    class: 'cell', type: 'button', 'data-testid': `cell-${i}`,
    onclick: () => api.dispatch({ type: 'place', cell: i }),
  }));
  const board = el('div', { class: 'board' }, cells);
  root.append(el('div', { class: 'g-_template' }, status, board));

  function draw() {
    if (!state) return;
    cells.forEach((cell, i) => {
      const owner = state.cells[i];
      cell.textContent = owner === null ? '' : owner === 0 ? '✕' : '◯'; // shape as well as colour
      cell.dataset.owner = owner ?? '';
      cell.classList.toggle('win', !!state.line?.includes(i));
      cell.disabled = state.winner !== null || owner !== null || state.turn !== api.seat;
      cell.setAttribute('aria-label', `Square ${i + 1}, ${owner === null ? 'empty' : api.players[owner].name}`);
    });
    status.textContent = state.winner === 'draw' ? 'Nobody wins this one'
      : state.winner !== null ? `${api.players[state.winner].name} wins`
        : state.turn === api.seat ? 'Your turn' : `Waiting for ${api.players[api.other].name}`;
    // Lights the lamp next to whoever moves in the top bar. Other marks: 'alive', 'ghost', or null for none.
    for (const seat of [0, 1]) {
      const mark = state.winner === null && state.turn === seat ? 'turn' : null;
      root.dispatchEvent(new CustomEvent('mp:seat', { bubbles: true, detail: { seat, mark, label: mark ? 'to move' : '' } }));
    }
  }

  // Names can change while playing, so redraw then too.
  const offPlayers = api.onPlayers(draw);

  return {
    update(next, info) {
      state = next;
      draw();
      // info.initial: first paint, or a resync after a reconnect. Show the state, but play no effects.
      if (!info.initial && state.last.n > seen) api.sound('card');
      seen = state.last.n;
      if (state.winner !== null) {
        const iWon = state.winner === api.seat;
        api.result(state.winner === 'draw'
          ? { tone: 'neutral', title: 'A draw', subtitle: 'Well defended, both of you.' }
          : { tone: iWon ? 'win' : 'lose', title: iWon ? 'You win' : `${api.players[state.winner].name} wins`, subtitle: 'Three in a row.' });
      }
    },
    destroy() { offPlayers(); }, // remove every global listener, timer and observer here
  };
}
