// The paint box: 14 colours, 4 brushes, bucket, eraser, undo, clean sheet. Everything is one click and always in the same place.
import { el } from '../../core/dom.js';
import { ICONS } from './art.js';
import { COLOURS, COLOUR_NAMES, SIZES } from './ink.js';
import { rulesOf } from './easel.js';

const SIZE_NAMES = ['Fine brush', 'Medium brush', 'Thick brush', 'Biggest brush'];

export function createTools({ onChange, onUndo, onClear }) {
  const want = { mode: 'pen', c: 1, s: 1 };
  let rules = rulesOf(null);

  const button = (cls, testid, label, onclick, ...body) => el('button', { type: 'button', class: cls, 'data-testid': testid, title: label, 'aria-label': label, onclick: (e) => { if (e.currentTarget.getAttribute('aria-disabled') !== 'true') onclick(); } }, body);
  const set = (more) => { Object.assign(want, more); paint(); onChange(); };

  const colours = COLOURS.map((hex, i) => (i ? button('dg-colour', `dg-colour-${i}`, COLOUR_NAMES[i], () => set({ c: i, mode: want.mode === 'erase' ? 'pen' : want.mode })) : null)).slice(1);
  colours.forEach((b, i) => b.style.setProperty('--c', COLOURS[i + 1]));
  const sizes = SIZES.map((_, i) => button('dg-size', `dg-size-${i}`, SIZE_NAMES[i], () => set({ s: i, mode: want.mode === 'fill' ? 'pen' : want.mode }), el('i')));
  const icon = (html) => el('span', { html });
  const fill = button('dg-do', 'dg-fill', 'Fill', () => set({ mode: want.mode === 'fill' ? 'pen' : 'fill' }), icon(ICONS.bucket));
  const eraser = button('dg-do', 'dg-eraser', 'Eraser', () => set({ mode: want.mode === 'erase' ? 'pen' : 'erase' }), icon(ICONS.eraser));
  const undo = button('dg-do', 'dg-undo', 'Undo', onUndo, icon(ICONS.undo));
  const clear = button('dg-do', 'dg-clear', 'Clean sheet', onClear, icon(ICONS.clear));
  const node = el('div', { class: 'dg-tools', role: 'toolbar', 'aria-label': 'Paint box' },
    el('div', { class: 'dg-colours' }, colours), el('div', { class: 'dg-sizes' }, sizes), el('div', { class: 'dg-dos' }, fill, eraser, undo, clear));

  /** What the pen really does: the choice, within what the twist allows. */
  const now = () => ({
    mode: (want.mode === 'fill' && !rules.fill) || (want.mode === 'erase' && !rules.erase) ? 'pen' : want.mode,
    c: want.c,
    s: rules.sizes.includes(want.s) ? want.s : rules.sizes.at(-1),
  });
  const off = (b, value) => b.setAttribute('aria-disabled', String(!!value));
  function paint() {
    const t = now();
    node.style.setProperty('--ink', COLOURS[t.c]);
    node.dataset.rainbow = rules.colours ? '' : '1';
    colours.forEach((b, i) => { b.setAttribute('aria-pressed', String(rules.colours && t.mode !== 'erase' && t.c === i + 1)); off(b, !rules.colours); });
    sizes.forEach((b, i) => { b.setAttribute('aria-pressed', String(t.mode !== 'fill' && t.s === i)); off(b, !rules.sizes.includes(i)); });
    fill.setAttribute('aria-pressed', String(t.mode === 'fill')); off(fill, !rules.fill);
    eraser.setAttribute('aria-pressed', String(t.mode === 'erase')); off(eraser, !rules.erase);
  }
  paint();

  return {
    node, now,
    /** A new drawing starts with the pen in hand. */
    reset(twist) { rules = rulesOf(twist); want.mode = 'pen'; paint(); },
  };
}
