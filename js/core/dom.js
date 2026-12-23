// Minimal DOM helper used by the shell and by games.

/**
 * el('button', { class: 'btn', onclick: fn, dataset: { cell: 3 }, style: { color: 'red' } }, 'Text', childNode, [more])
 * Strings become text nodes, so untrusted text (player names) is always safe. Use `html` only for trusted static markup.
 */
export function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props ?? {})) {
    if (v == null || v === false) continue;
    if (k === 'class') node.className = v;
    else if (k === 'html') node.innerHTML = v;
    else if (k === 'dataset') Object.assign(node.dataset, v);
    else if (k === 'style' && typeof v === 'object') {
      for (const [p, val] of Object.entries(v)) p.startsWith('--') ? node.style.setProperty(p, val) : (node.style[p] = val);
    } else if (k.startsWith('on') && typeof v === 'function') node.addEventListener(k.slice(2), v);
    else node.setAttribute(k, v === true ? '' : v);
  }
  append(node, children);
  return node;
}

function append(node, children) {
  for (const c of children.flat(Infinity)) if (c != null && c !== false) node.append(c instanceof Node ? c : String(c));
}

/** Replace all children. */
export function render(node, ...children) { node.replaceChildren(); append(node, children); return node; }

export const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
