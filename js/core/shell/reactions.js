// Reactions: the panel behind the React button, and what floats up on both screens.
import { GROUPS, countUse, findEmoji, quickRow } from '../emoji.js';
import { el, render } from '../dom.js';
import { toast } from '../ui.js';
import { icon } from './icons.js';
import { keepKeys } from './keyboard.js';
import { addSticker, listStickers, openSticker, removeSticker } from './stickers.js';
import { local } from './storage.js';

const STORE = 'mp.reactions';
const PAUSE_MS = 250;   // between two taps that count
const TYPED_MS = 180;   // an emoji made of several parts may arrive in several steps
const EMOJI_MS = 2400, STICKER_MS = 3600;
// With picture types alone, Android opens its photo picker, where the folder of WhatsApp is out of reach. A general type brings up the files.
const ACCEPT = `image/webp,image/png,image/gif,image/jpeg${/Android/i.test(navigator.userAgent) ? ',application/octet-stream' : ',image/*'}`;

const readUse = () => { try { return Object(JSON.parse(local.getItem(STORE))); } catch { return {}; } };
const noteUse = (emoji) => { try { local.setItem(STORE, JSON.stringify(countUse(readUse(), emoji))); } catch { /* storage full: the order stays as it is */ } };

/** One panel for the whole visit to a room. The bar of each screen takes in `button` and `node`. */
export function createReactions(talk) {
  let last = 0, removing = false, busy = 0, typed = 0;
  const soon = () => { const now = performance.now(), wait = now - last < PAUSE_MS; if (!wait) last = now; return wait; };
  const send = (emoji) => { if (soon()) return; talk.react(emoji); noteUse(emoji); };

  const button = el('button', { type: 'button', class: 'icon-btn', title: 'React', 'aria-label': 'React', 'aria-expanded': 'false', 'data-testid': 'react', onclick: () => (node.hidden ? open() : close()) }, icon('smile'));

  // ---- emoji. A screen reader has its own name for each, so they carry no label.
  const emojiButton = (emoji, i, testid) => el('button', { type: 'button', class: 'icon-btn', tabindex: i ? -1 : 0, 'data-emoji': emoji, 'data-testid': testid }, emoji);
  const quick = el('div', { class: 'emoji-grid', role: 'group', 'aria-label': 'Quick reactions' });
  const more = el('div', { class: 'emoji-more' });

  // ---- stickers
  const file = el('input', { type: 'file', accept: ACCEPT, multiple: true, hidden: true, 'data-testid': 'sticker-file', onchange: () => { take([...file.files]); file.value = ''; } });
  const tool = (name, label, testid, onclick) => el('button', { type: 'button', class: 'sticker sticker--tool', 'data-testid': testid, onclick }, icon(name), label);
  const tools = [tool('plus', 'Add', 'sticker-add', () => file.click()), navigator.clipboard?.read && tool('paste', 'Paste', 'sticker-paste', paste)];
  const remover = el('button', { type: 'button', class: 'btn btn--ghost btn--small', 'data-testid': 'sticker-remove', onclick: () => { removing = !removing; paintStickers(); } });
  const stickers = el('div', { class: 'sticker-grid', role: 'group', 'aria-label': 'Stickers' });
  let list = [];

  function paintStickers() {
    if (!list.length) removing = false;
    remover.hidden = !list.length;
    remover.setAttribute('aria-pressed', removing);
    render(remover, removing ? 'Done' : 'Remove');
    render(stickers, tools, busy > 0 && el('span', { class: 'sticker sticker--busy', role: 'status', 'aria-label': 'Adding' }), list.map((s, i) => el('button', {
      type: 'button', class: 'sticker', 'data-sticker': s.id, 'data-testid': `sticker-${i}`, 'aria-label': `${removing ? 'Remove' : 'Send'} sticker ${i + 1}`,
    }, el('img', { src: s.thumb, alt: '', draggable: 'false' }), s.moving && el('span', { class: 'sticker-moves' }, icon('play')), removing && el('span', { class: 'sticker-cross' }, icon('close')))));
  }
  const refresh = async () => { list = await listStickers(); paintStickers(); };
  paintStickers(); // the store can take a moment to answer
  async function take(sources) {
    for (const source of sources.slice(0, 20)) {
      busy++;
      paintStickers();
      try { if (!(await addSticker(source)).stored) toast('This browser keeps it only until you close the page.', { ms: 5000 }); }
      catch (err) { toast(err.message, { tone: 'bad', ms: 5000 }); }
      busy--;
      await refresh();
    }
  }
  async function paste() {
    const found = [];
    try { for (const item of await navigator.clipboard.read()) { const type = item.types.find((t) => t.startsWith('image/')); if (type) found.push(await item.getType(type)); } }
    catch { return; } // the browser asked, and the answer was no
    if (found.length) take(found); else toast('No picture was copied.');
  }
  async function onSticker(id) {
    if (removing) { await removeSticker(id); return refresh(); }
    if (soon()) return undefined;
    const picture = await openSticker(id);
    return picture ? talk.sticker(picture) : refresh(); // removed in another tab
  }

  // ---- any emoji from the keyboard. Phone keyboards insert stickers only into a field like this one, never into an <input>.
  const any = el('div', { class: 'input any-emoji', contenteditable: 'true', role: 'textbox', 'aria-label': 'Any emoji', 'data-placeholder': 'Any emoji', spellcheck: 'false', autocapitalize: 'off', enterkeyhint: 'send', 'data-testid': 'react-any', oninput: () => { clearTimeout(typed); typed = setTimeout(readAny, TYPED_MS); } });
  function readAny() {
    clearTimeout(typed);
    const pictures = [...any.querySelectorAll('img')], found = findEmoji(any.textContent); // iPhones put their own stickers in as an <img>
    if (pictures.length) take(pictures);
    any.replaceChildren();
    for (const emoji of found.slice(0, 5)) { talk.react(emoji); noteUse(emoji); }
  }

  // ---- the panel
  const node = el('div', { class: 'reactions panel', role: 'group', 'aria-label': 'Reactions', 'data-testid': 'reactions', hidden: true },
    el('div', { class: 'reactions-back', onclick: close }), quick, el('div', { class: 'reactions-more' }, el('div', { class: 'reactions-head' }, el('h3', {}, 'Stickers'), remover), stickers, file, more), any);
  node.addEventListener('click', (e) => {
    const emoji = e.target.closest('[data-emoji]'), sticker = e.target.closest('[data-sticker]');
    if (emoji) send(emoji.dataset.emoji);
    if (sticker) onSticker(sticker.dataset.sticker);
  });
  keepKeys(node);
  node.addEventListener('keydown', (e) => {
    if (e.target === any && e.key === 'Enter') { e.preventDefault(); readAny(); }
    const from = e.target.closest('.emoji-grid > button');
    if (!from || !/^Arrow/.test(e.key)) return;
    e.preventDefault();
    const all = [...from.parentNode.children], row = getComputedStyle(from.parentNode).gridTemplateColumns.split(' ').length;
    const to = all[all.indexOf(from) + { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -row, ArrowDown: row }[e.key]];
    if (to) { from.tabIndex = -1; to.tabIndex = 0; to.focus(); }
  });

  // While it is open, the whole window takes pictures: a file that misses the panel would otherwise replace the page.
  const pictures = (data) => [...(data?.files ?? [])].filter((f) => f.type.startsWith('image/') || /\.(webp|png|gif|jpe?g)$/i.test(f.name));
  const over = (on) => node.classList.toggle('is-over', on);
  const outside = (e) => e.dataTransfer?.types.some((t) => t === 'Files' || t === 'text/uri-list'); // it comes from another window
  const watch = {
    keydown: (e) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      if (node.contains(document.activeElement)) button.focus();
      close();
    },
    pointerdown: (e) => { if (!node.contains(e.target) && !button.contains(e.target)) close(); },
    paste: (e) => {
      const found = pictures(e.clipboardData);
      if (!found.length && !any.contains(e.target)) return;
      e.preventDefault();
      if (found.length) take(found); else { any.textContent = e.clipboardData.getData('text/plain'); readAny(); }
    },
    dragover: (e) => { if (outside(e)) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; over(true); } },
    dragleave: (e) => { if (!e.relatedTarget) over(false); },
    drop: (e) => { if (!outside(e)) return; e.preventDefault(); over(false); const found = pictures(e.dataTransfer); if (found.length) take(found); else toast('That is not a picture file.', { tone: 'bad' }); },
  };
  function open() {
    render(quick, quickRow(readUse()).map((e, i) => emojiButton(e, i, `react-${i}`)));
    if (!more.firstChild) render(more, GROUPS.map(([name, all]) => el('section', { class: 'emoji-group' }, el('h3', {}, name), el('div', { class: 'emoji-grid', role: 'group', 'aria-label': name }, all.map((e, i) => emojiButton(e, i, `emoji-${e}`))))));
    node.hidden = false;
    button.setAttribute('aria-expanded', true);
    for (const [type, fn] of Object.entries(watch)) document.addEventListener(type, fn, true);
    refresh();
  }
  function close() {
    node.hidden = true;
    removing = false;
    over(false);
    any.replaceChildren();
    button.setAttribute('aria-expanded', false);
    for (const [type, fn] of Object.entries(watch)) document.removeEventListener(type, fn, true);
  }
  return { button, node, close };
}

// ---------------------------------------------------------------- what floats up

const calm = matchMedia('(prefers-reduced-motion: reduce)');
const lastSticker = [0, 0, 0, 0];
const SIDE = [0, 0, 24, 24]; // the third and the fourth person are a little further in, left and right
function picture({ url, moving }) {
  const img = el('img', { src: url, alt: 'Sticker', draggable: 'false' });
  if (!moving || !calm.matches) return img;
  const first = el('canvas', { role: 'img', 'aria-label': 'Sticker' });
  img.decode().then(() => { first.width = img.naturalWidth; first.height = img.naturalHeight; first.getContext('2d').drawImage(img, 0, 0); }, () => {});
  return first;
}

/** Shows an emoji or a sticker at the side of whoever sent it. It takes no clicks and goes by itself. `side`: 0-3. @returns {boolean} whether there was room */
export function float(layer, player, side, { emoji, ...sticker }) {
  if (!player || layer.childElementCount > 12) return false;
  if (!emoji) { // one sticker at a time and side, and none that only flash by
    if (performance.now() - lastSticker[side] < 200) return false;
    lastSticker[side] = performance.now();
    layer.querySelector(`.float--sticker[data-side="${side}"]`)?.remove();
  }
  const node = el('div', { class: `float${emoji ? '' : ' float--sticker'}`, 'data-testid': emoji ? 'reaction' : 'sticker-shown', style: { '--c': player.color, '--x': `${SIDE[side] + (emoji ? 8 + Math.random() * 16 : 3)}%`, '--drift': `${Math.random() * 40 - 20}px` }, dataset: { side } },
    emoji ? el('span', { class: 'float-emoji' }, emoji) : picture(sticker), el('span', { class: 'float-name' }, player.name));
  layer.append(node);
  setTimeout(() => node.remove(), emoji ? EMOJI_MS : STICKER_MS);
  return true;
}
