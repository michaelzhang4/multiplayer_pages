// Icons, cursors and the ghost. Static, trusted markup only.

const icon = (body) => `<svg class="mpo-icon" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${body}</svg>`;

export const ICONS = {
  pen: icon('<path d="M14.5 4.5l4 4L8.5 18.5l-5 1 1-5z"/><path d="M12 7l4 4"/><path d="M13 20.5h7.5" stroke="var(--mpo-me, currentColor)" stroke-width="2.6"/>'),
  erase: icon('<path d="M13.2 4.6l6.2 6.2a1.8 1.8 0 0 1 0 2.5L13 19.7H8.6l-4-4a1.8 1.8 0 0 1 0-2.5l8.6-8.6z"/><path d="M8.6 9.2l6.7 6.7"/><path d="M13 19.7h7.5"/>'),
  keep: icon('<path d="M9 3.5h6"/><path d="M10 3.5v5.7L7 12.8V15h10v-2.2l-3-3.6V3.5"/><path d="M12 15v6"/>'),
  undo: icon('<path d="M8.5 5L4 9.5 8.5 14"/><path d="M4.5 9.5H14a5.2 5.2 0 0 1 0 10.4h-3.5"/>'),
  clear: icon('<path d="M4.5 6.5h15"/><path d="M9.5 6.5V4.2h5v2.3"/><path d="M6.5 6.5l.9 13h9.2l.9-13"/><path d="M10.3 10.5v5.2M13.7 10.5v5.2"/>'),
};

const INK = '#12141c';
const GHOST_BODY = 'M16 2.6C9.4 2.6 5 7.5 5 14.2V27c0 1.6 1.8 2.3 2.9 1.2l1.7-1.6c.6-.6 1.5-.6 2.1 0l2.8 2.6c.9.8 2.1.8 3 0l2.8-2.6c.6-.6 1.5-.6 2.1 0l1.7 1.6c1.1 1.1 2.9.4 2.9-1.2V14.2C27 7.5 22.6 2.6 16 2.6z';

/** The partner's pointer. The hot spot is the element's origin; offsets live in the stylesheet. */
export const CURSORS = {
  arrow: `<svg class="mpo-a mpo-a-arrow" viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path d="M3 2.6l4.9 17.2c.2.7 1.1.8 1.5.2l3.3-5.4 6.2-1.7c.7-.2.8-1.1.2-1.5L4.2 1.8c-.6-.4-1.4.1-1.2.8z" fill="var(--c)" stroke="${INK}" stroke-width="1.8" stroke-linejoin="round"/></svg>`,
  pen: `<svg class="mpo-a mpo-a-pen" viewBox="0 0 28 28" width="28" height="28" aria-hidden="true"><g stroke="${INK}" stroke-width="1.8" stroke-linejoin="round"><path d="M2.4 25.6l1.9-7.4L18.6 3.9a2.6 2.6 0 0 1 3.7 0l1.8 1.8a2.6 2.6 0 0 1 0 3.7L9.8 23.7z" fill="var(--c)"/><path d="M2.4 25.6l1.9-7.4 5.5 5.5z" fill="#f5e6c8"/></g></svg>`,
  ghost: `<svg class="mpo-a mpo-a-ghost" viewBox="0 0 32 32" width="34" height="34" aria-hidden="true"><path d="${GHOST_BODY}" fill="var(--c)" stroke="${INK}" stroke-width="1.8" stroke-linejoin="round"/><path d="M9.2 12.6c.4-3 2.2-5.2 4.6-6" fill="none" stroke="#fff" stroke-width="1.8" stroke-linecap="round" opacity=".6"/><g class="mpo-eyes"><ellipse cx="12.4" cy="14.4" rx="2.1" ry="2.8" fill="${INK}"/><ellipse cx="19.8" cy="14.4" rx="2.1" ry="2.8" fill="${INK}"/><circle cx="13.1" cy="13.3" r=".85" fill="#fff"/><circle cx="20.5" cy="13.3" r=".85" fill="#fff"/></g><path d="M14.6 19.4c.9.9 2.1.9 3 0" fill="none" stroke="${INK}" stroke-width="1.6" stroke-linecap="round"/></svg>`,
};

const css = (svg, x, y, fallback) => `url("data:image/svg+xml,${encodeURIComponent(svg)}") ${x} ${y}, ${fallback}`;

/** My own pointer while a tool is active. `color` must already be a safe hex colour. */
export function toolCursor(kind, color) {
  if (kind === 'erase') {
    return css(`<svg xmlns="http://www.w3.org/2000/svg" width="26" height="26"><circle cx="13" cy="13" r="9.5" fill="#ffffff" fill-opacity=".25" stroke="${INK}" stroke-width="4"/><circle cx="13" cy="13" r="9.5" fill="none" stroke="#ffffff" stroke-width="1.8"/></svg>`, 13, 13, 'cell');
  }
  if (kind === 'ghost') {
    return css(`<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32"><path d="${GHOST_BODY}" fill="${color}" fill-opacity=".9" stroke="${INK}" stroke-width="2"/><ellipse cx="12.4" cy="14.4" rx="2.1" ry="2.8" fill="${INK}"/><ellipse cx="19.8" cy="14.4" rx="2.1" ry="2.8" fill="${INK}"/></svg>`, 6, 29, 'crosshair');
  }
  return css(`<svg xmlns="http://www.w3.org/2000/svg" width="28" height="28"><g stroke="${INK}" stroke-width="1.8" stroke-linejoin="round"><path d="M2.4 25.6l1.9-7.4L18.6 3.9a2.6 2.6 0 0 1 3.7 0l1.8 1.8a2.6 2.6 0 0 1 0 3.7L9.8 23.7z" fill="${color}"/><path d="M2.4 25.6l1.9-7.4 5.5 5.5z" fill="#f5e6c8"/></g></svg>`, 2, 26, 'crosshair');
}
