// Name, colour and flag of the person at this browser. Used on the home screen and at your own seat in the room.
import { PALETTE } from '../../config.js';
import { el, render } from '../dom.js';
import { getProfile, setProfile } from '../profile.js';
import { flagIcon, flagStyles } from './flags.js';

export function profileEditor(onChange) {
  let timer = 0;
  const save = (patch, wait = 0) => {
    const profile = setProfile(patch);
    paint();
    clearTimeout(timer);
    timer = setTimeout(() => onChange(profile), wait);
  };

  const name = el('input', {
    type: 'text', class: 'input', maxlength: 16, placeholder: 'Your name', value: getProfile().name, autocomplete: 'off', spellcheck: 'false',
    'aria-label': 'Your name', 'data-testid': 'profile-name', oninput: () => save({ name: name.value }, 250),
  });
  const colors = el('div', { class: 'swatches', role: 'group', 'aria-label': 'Your colour' });
  const flags = el('div', { class: 'flag-picker', role: 'group', 'aria-label': 'Your flag' });

  const colorButtons = PALETTE.map((c) => el('button', {
    type: 'button', class: 'swatch', style: { '--c': c.hex }, title: c.name, 'aria-label': c.name, 'data-testid': `color-${c.id}`,
    onclick: () => save({ color: c.hex }),
  }));
  render(colors, colorButtons);
  const flagButtons = flagStyles().map((f) => el('button', {
    type: 'button', class: 'flag-choice', title: f.name, 'aria-label': `${f.name} flag`, 'data-testid': `flag-${f.id}`, dataset: { id: f.id },
    onclick: () => save({ flag: f.id }),
  }));
  render(flags, flagButtons);

  function paint() {
    const p = getProfile();
    const current = p.flag || flagStyles()[0]?.id;
    colorButtons.forEach((b, i) => b.setAttribute('aria-pressed', PALETTE[i].hex === p.color));
    flagButtons.forEach((b) => {
      b.setAttribute('aria-pressed', b.dataset.id === current);
      if (b.dataset.color !== p.color) { b.dataset.color = p.color; render(b, flagIcon(b.dataset.id, p.color)); }
    });
  }
  paint();
  return Object.assign(el('div', { class: 'profile' }, name, colors, flags), { repaint: paint });
}
