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

/**
 * `box` holds exactly these elements, in this order. As few of them as possible are moved, and the others are not touched: whatever leaves the page,
 * even for a moment, loses the focus and the click of a mouse button that is down on it.
 */
export function arrange(box, nodes) {
  for (const n of [...box.childNodes]) if (!nodes.includes(n)) n.remove();
  const at = new Map([...box.childNodes].map((n, i) => [n, i])), long = [], before = [];
  let last = -1;
  nodes.forEach((n, i) => { // the longest row of those that already stand in the right order; if there are several, the one in which more keep their place
    const one = at.has(n) ? nodes.length + 1 + (at.get(n) === i) : 0;
    long[i] = one; before[i] = -1;
    for (let k = 0; k < i && one; k++) if (long[k] + one > long[i] && at.get(nodes[k]) < at.get(n)) { long[i] = long[k] + one; before[i] = k; }
    if (long[i] > (long[last] ?? 0)) last = i;
  });
  const stay = new Set();
  for (let i = last; i >= 0; i = before[i]) stay.add(nodes[i]);
  for (let i = nodes.length - 1; i >= 0; i--) if (!stay.has(nodes[i])) box.insertBefore(nodes[i], nodes[i + 1] ?? null);
}

export const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
