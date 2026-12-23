// First screen: make a room or join one.
import { APP_NAME } from '../../config.js';
import { listGames } from '../../games/registry.js';
import { el, render } from '../dom.js';
import { getProfile } from '../profile.js';
import { randomId } from '../rng.js';
import { CODE_LENGTH, env, goTo, parseCode } from './env.js';
import { claimRoom } from './identity.js';
import { profileEditor } from './profile-editor.js';
import { lampScene } from './scene.js';
import { gameRow } from './shelf.js';

export function createRoom() {
  const code = randomId(CODE_LENGTH);
  claimRoom(code);
  goTo(code);
}

export function renderHome(app) {
  const root = document.documentElement.style;
  const paint = () => { const { color } = getProfile(); root.setProperty('--p0', color); root.setProperty('--me', color); };
  paint();

  const scene = lampScene(el('h1', { class: 'wordmark' }, APP_NAME));
  requestAnimationFrame(() => scene.light([true, false]));

  const error = el('p', { class: 'field-error', id: 'join-error', role: 'alert', hidden: true });
  const input = el('input', {
    type: 'text', class: 'input', placeholder: 'Paste the link or code', autocomplete: 'off', autocapitalize: 'none', spellcheck: 'false',
    'aria-label': 'Room link or code', 'aria-describedby': 'join-error', 'data-testid': 'join-input', oninput: () => { error.hidden = true; },
  });
  const join = el('form', { class: 'join', onsubmit: (e) => {
    e.preventDefault();
    const code = parseCode(input.value);
    if (code) return goTo(code);
    error.textContent = input.value.trim() ? 'That is not a room link or code. Ask your partner to copy the link again.' : 'Paste the link your partner sent you.';
    error.hidden = false;
    input.focus();
  } }, input, el('button', { type: 'submit', class: 'btn', 'data-testid': 'join-room' }, 'Join'));

  render(app, el('main', { class: 'page home' },
    scene.node,
    el('div', { class: 'table' },
      el('section', { class: 'seat seat--0 on', 'aria-label': 'You' }, el('h2', {}, 'Your seat'), profileEditor(paint)),
      el('section', { class: 'seat seat--1', 'aria-label': 'Your partner' },
        el('h2', {}, 'The other seat'),
        el('p', { class: 'hint' }, 'Make a room, send the link, and play together in the browser.'),
        el('button', { type: 'button', class: 'btn btn--primary btn--big', 'data-testid': 'create-room', onclick: createRoom }, 'Make a room'),
        el('p', { class: 'or' }, 'or join one'),
        join, error)),
    el('section', { class: 'shelf' },
      el('h2', {}, 'On the shelf'),
      el('ul', { class: 'boxes' }, listGames(env.debug).map(gameRow))),
    el('footer', { class: 'foot' }, 'No accounts and no stats. Games run between your two browsers.')));
}
