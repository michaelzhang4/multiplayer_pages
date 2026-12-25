// What my partner is doing right now: what they hold, and where they would put it. It comes over the side channel and only shows, nothing in the game
// depends on it. Our two pages may have different shapes, so a place is sent by what would happen there, and never by where it is on the screen.
import { el, render } from '../../core/dom.js';
import { HAND } from './art/hand.js';
import { figure } from './art/picture.js';
import { SIGNS } from './art/things.js';
import { ROOM } from './logic.js';

const LAST_MS = 200;   // the last word has to arrive, whatever happens to the ones before it
const BETWEEN = 450;   // on the way from one place to the next a finger is nowhere for a moment
const LINGER = 260;    // whoever lets go does something the next moment: until then it still hangs there
const SIDE = 100;      // the picture has this size, and everything else is `scale`

/**
 * @param {object} o
 * @param {(u: string) => object | null} o.find    something on the table by its name
 * @param {(seat: number) => object[]} o.lineOf
 * @param {() => boolean} o.live                    whether there is a table at all
 */
export function createWatch({ api, other, stage, scene, lanes, markets, find, lineOf, live }) {
  // ---------------------------------------------------------------- telling my partner what I do

  let told = '', timer = 0, last = null;
  function send(m, now) {
    const key = JSON.stringify(m);
    if (key === told) return;
    told = key; last = m;
    clearTimeout(timer);
    if (now) return api.send('pm.hand', m);
    api.send('pm.hand', m, { volatile: true });
    timer = setTimeout(() => api.send('pm.hand', last), LAST_MS);
  }
  /** I hold `u`, and if I let go now this action would come of it. */
  function tell(u, action = null, dragged = false) {
    clearTimeout(timer);
    const m = u ? { u, a: action, d: dragged } : null;
    if (m && dragged && !action && last?.u === u && last.a) timer = setTimeout(() => send(m), BETWEEN); else send(m, !m);
  }

  // ---------------------------------------------------------------- what my partner does

  const hand = el('i', { class: 'pm-peer__hand', html: HAND }), box = el('span', { class: 'pm-peer', 'data-side': 'theirs', hidden: true }), body = el('span', { class: 'pm-peer__body' });
  box.append(body, hand);
  stage.append(box);
  let held = null, shown = null, leaving = 0; // { u, a, d } as it came, and { u, x, y, w } as it hangs there

  const name = (x) => (typeof x === 'string' && x.length < 80 ? x : null), whole = (x, most) => Number.isInteger(x) && x >= 0 && x < most;
  const nodeOf = (u) => (u === 'coin' ? markets[other].purse : scene.get(u)?.art);
  /** Where that would happen: { node, onto }. Nothing in here may be trusted. */
  function goal(a) {
    if (!a || typeof a !== 'object') return null;
    const pet = name(a.onto) ?? name(a.to) ?? (a.type === 'offer' ? name(a.for) : null);
    if (pet) return find(pet)?.place === 'line' ? { node: scene.get(pet)?.art, onto: true } : null;
    if (a.type === 'coin' || a.type === 'give') return { node: lanes[1 - other].pets, lane: true };
    if (a.type === 'sell') return { node: markets[other].purse, small: true };
    if (!whole(a.seat, 2) || !whole(a.at, ROOM)) return null;
    const there = lineOf(a.seat)[a.at];
    return { node: there && there.u !== held.u ? scene.get(there.u)?.art : lanes[a.seat].spots[a.at], onto: !!there };
  }

  function paint() {
    const home = held && live() && (held.u === 'coin' || find(held.u)) ? nodeOf(held.u) : null, to = home && goal(held.a), at = to?.node ?? home;
    if (!at?.isConnected || !at.getClientRects().length) return hide();
    const s = stage.getBoundingClientRect(), m = scene.middle(at), carried = !!to || held.d, w = to?.lane || to?.small ? 40 : Math.max(26, m.w), up = to?.onto ? w * 0.42 : carried && !to ? w * 0.3 : 0;
    clearTimeout(leaving);
    if (body.dataset.u !== held.u || !carried !== body.hidden) { // a new thing starts where it lies
      body.dataset.u = held.u; body.hidden = !carried;
      const t = scene.get(held.u);
      render(body, carried && (held.u === 'coin' ? scene.thing(SIGNS.coin, 'is-coin') : t.nums ? figure(t.id, t.form, SIDE) : t.art.cloneNode(true)));
      const from = scene.middle(home);
      box.style.transition = 'none';
      box.style.transform = `translate(${from.x - s.left}px, ${from.y - s.top}px) scale(${from.w / SIDE})`;
      box.hidden = false;
      box.getBoundingClientRect(); // from here
      box.style.transition = '';
    }
    shown = { u: held.u, x: m.x, y: m.y - up, w, carried };
    box.hidden = false;
    box.classList.toggle('is-aimed', !!to);
    box.style.setProperty('--small', String(SIDE / w));
    box.style.transform = `translate(${m.x - s.left}px, ${m.y - up - s.top}px) scale(${w / SIDE})`;
  }
  function hide() { clearTimeout(leaving); shown = null; held = null; box.hidden = true; body.dataset.u = ''; render(body); }

  const off = api.on('pm.hand', (m) => {
    const u = name(m?.u);
    if (!u || !live()) { if (shown) { held = null; clearTimeout(leaving); leaving = setTimeout(hide, LINGER); } return; }
    held = { u, a: m.a ?? null, d: m.d === true };
    paint();
  });

  return {
    tell,
    /** Something of theirs has just gone where they wanted it: it goes on from where they held it. Returns { x, y, w } in the window, or null. */
    take(u) { if (shown?.u !== u || !shown.carried) return null; const { x, y, w } = shown; hide(); return { x, y, w, seen: true }; },
    /** The table has changed. */
    refresh() { if (held) paint(); },
    hide,
    stop() { off(); clearTimeout(timer); clearTimeout(leaving); },
  };
}
