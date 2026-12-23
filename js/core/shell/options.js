// The form for a game's options, built from its definition. Values live in the session; this only shows and edits them.
import { el, render } from '../dom.js';
import { normalizeOptions } from '../session.js';

/** @returns {{ node: HTMLElement, set(raw: object): void }} */
export function optionsForm(defs = [], onChange) {
  let values = normalizeOptions(defs, {});
  const change = (key, value) => { values = { ...values, [key]: value }; paint(); onChange(values); };

  const rows = defs.map((d) => {
    const hint = el('p', { class: 'opt-hint' }, d.hint ?? '');
    const id = `opt-${d.key}`;
    let control, set;
    if (d.type === 'toggle') {
      control = el('button', { type: 'button', class: 'switch', role: 'switch', id, 'aria-label': d.label, 'data-testid': id, onclick: () => change(d.key, !values[d.key]) });
      set = (v) => control.setAttribute('aria-checked', v);
    } else if (d.type === 'range') {
      const out = el('output', { for: id });
      const input = el('input', { type: 'range', id, min: d.min, max: d.max, step: d.step ?? 1, 'aria-label': d.label, 'data-testid': id, oninput: () => change(d.key, Number(input.value)) });
      control = el('span', { class: 'range' }, input, out);
      set = (v) => { if (Number(input.value) !== v) input.value = v; out.textContent = v; };
    } else {
      const buttons = d.choices.map((c) => el('button', { type: 'button', 'data-testid': `${id}-${c.value}`, title: c.hint, onclick: () => change(d.key, c.value) }, c.label));
      control = el('div', { class: 'segmented', role: 'group', 'aria-label': d.label, id }, buttons);
      set = (v) => {
        d.choices.forEach((c, i) => buttons[i].setAttribute('aria-pressed', c.value === v));
        render(hint, d.choices.find((c) => c.value === v)?.hint ?? d.hint ?? '');
      };
    }
    const node = el('div', { class: `opt opt--${d.type}` }, el('span', { class: 'opt-label' }, d.label), control, hint);
    return { d, node, hint, set };
  });

  function paint() {
    for (const r of rows) {
      r.set(values[r.d.key]);
      let visible = true;
      try { visible = r.d.showIf ? !!r.d.showIf(values) : true; } catch { /* show it */ }
      r.node.hidden = !visible;
      r.hint.hidden = !r.hint.textContent;
    }
  }
  paint();
  return {
    node: el('div', { class: 'options' }, rows.map((r) => r.node)),
    set(raw) { values = normalizeOptions(defs, raw); paint(); },
  };
}
