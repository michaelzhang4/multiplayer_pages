// Name, colour and flag of the person at this browser. Used on the home screen and at your own seat in the room.
// Most people choose once. So only the name lies open, and the colours and flags roll out from behind the button with my own flag.
import { PALETTE } from '../../config.js';
import { el, render } from '../dom.js';
import { getProfile, setProfile } from '../profile.js';
import { flagIcon, flagStyles } from './flags.js';
import { icon } from './icons.js';

/** Only the name. It counts as soon as somebody stops typing for a moment. */
export function nameField(onChange) {
  let timer = 0;
  const field = el('input', {
    type: 'text', class: 'input', maxlength: 16, placeholder: 'Your name', value: getProfile().name, autocomplete: 'off', spellcheck: 'false', 'aria-label': 'Your name', 'data-testid': 'profile-name',
    oninput: () => { setProfile({ name: field.value }); clearTimeout(timer); timer = setTimeout(() => onChange(getProfile()), 250); },
  });
  return field;
}

export function profileEditor(onChange) {
  const save = (patch) => { setProfile(patch); paint(); onChange(getProfile()); };
  const name = nameField(onChange);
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

  const looks = el('div', { class: 'looks' }, el('div', { class: 'looks-roll' }, el('div', { class: 'looks-in' }, colors, flags)));
  const look = el('button', { type: 'button', class: 'btn look', title: 'Flag and colour', 'aria-label': 'Flag and colour', 'data-testid': 'profile-look', onclick: () => show(look.getAttribute('aria-expanded') !== 'true') });
  function show(open) {
    look.setAttribute('aria-expanded', open);
    looks.classList.toggle('is-open', open);
    looks.inert = !open;
  }
  show(false);

  function paint() {
    const p = getProfile();
    const current = p.flag || flagStyles()[0]?.id;
    if (look.dataset.shows !== `${current} ${p.color}`) { look.dataset.shows = `${current} ${p.color}`; render(look, flagIcon(current, p.color), icon('down')); }
    colorButtons.forEach((b, i) => b.setAttribute('aria-pressed', PALETTE[i].hex === p.color));
    flagButtons.forEach((b) => {
      b.setAttribute('aria-pressed', b.dataset.id === current);
      if (b.dataset.color !== p.color) { b.dataset.color = p.color; render(b, flagIcon(b.dataset.id, p.color)); }
    });
  }
  paint();
  return Object.assign(el('div', { class: 'profile' }, el('div', {}, el('div', { class: 'profile-row' }, look, name), looks)), { repaint: paint });
}
