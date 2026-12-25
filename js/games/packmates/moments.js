// The moments that people tell each other about: an evolution, an egg, the way onto a new floor, a trophy, the star of the fight. Everything here is only
// shown. Whatever it tells has already happened in the state, so any of it may be skipped, cut short or left out.
//
// Big scenes cover the page, come one after the other, and end with one tap. Small ones happen at their place, let every tap through, and wait until a big
// one is over. The pace is one of their own: a fight at double speed, or one that is dropped, does not touch them.
import { el } from '../../core/dom.js';
import { CREATURES, fit } from './art/creatures.js';
import { painted, tinted } from './art/picture.js';
import { arrive, tries } from './moments/arrive.js';
import { runOf } from './moments/awards.js';
import { eggSVG } from './moments/egg.js';
import { theEnd } from './moments/end.js';
import { artFor, evolve, evolveThere, hatchGreat, paintThere } from './moments/evolve.js';
import { createLight, rehearse } from './moments/light.js';
import { eggFlight, hatch, lying, star, tag } from './moments/small.js';
import { deal, share, take, trophy, wonLine } from './moments/spoils.js';
import { wide } from './moments/text.js';
import { PETS } from './roster.js';

export { eggSVG };

const SKIP = Symbol('skip'), idle = globalThis.requestIdleCallback ?? ((fn) => setTimeout(fn, 120)), frame = () => new Promise((ok) => { requestAnimationFrame(ok); });
/** Until the graphics card is done with the last step, too: only then frames come again. Otherwise the steps pile up, and the page stands still for a second. */
const quiet = async () => { for (let i = 0; i < 4; i++) await frame(); await new Promise((ok) => { idle(ok); }); };
let rehearsed = false; // once for the page is enough
const after = (fn) => requestAnimationFrame(() => setTimeout(fn)); // a sound costs a slow phone 40 ms: first the picture that belongs to it
const EARLY = 320;  // ms in which a tap was still meant for the page underneath
const SUDDEN = 700; // the same for a scene that began without my doing
const PATIENCE = 2000; // ms that a scene waits for a hand that holds something
const OLD = 5500;      // ms after which nobody wants to stop for what my partner has done: long enough for the second of two at the same moment
const SHIELD = 260; // ms after a skip in which the second half of a double click goes nowhere
const SHAKE = 16;   // px that a sheet is larger than the page, so that no edge is seen when everything shakes

/** Whose it is, and who gave the last piece: a gift is worth a word on both phones. */
const credit = ({ mine = true, gift = false, friend = '' }) => (!friend || (mine && !gift) ? null : { side: 'theirs', text: mine ? `Thanks to ${friend}` : gift ? `${friend}’s, thanks to you` : `${friend}’s` });

/** The square in which something on the page was drawn, as large as it is seen. A creature stands in its box in a scale of its own, see `figure`. */
function frameOf(it) {
  const { creature: id, form } = it.dataset, svg = it.querySelector('svg');
  if (svg || !id) return (svg ?? it).getBoundingClientRect();
  const box = it.querySelector(':scope > span')?.getBoundingClientRect(), r = box?.width ? box : it.getBoundingClientRect(); // one that has only just come has no size inside yet
  const size = Math.min(r.width, r.height), k = fit(id, Number(form) || 1);
  return { left: r.left + (r.width - size * k) / 2, top: r.bottom - size * (0.05 + 0.95 * k), width: size * k, height: size * k };
}

/**
 * @param {{ box: HTMLElement, pace: ReturnType<import('./pace.js').createPace>, sound?: (name: string) => void, draw: (id: string, form: number) => string, load?: (id: string, form: number) => Promise<void> }} o
 *   `box`: positioned, as large as the page. `draw`: a drawing as text, its ids already its own.
 */
export function createMoments({ box, pace, sound = () => {}, draw, load = () => Promise.resolve() }) {
  const layer = el('div', { class: 'pmm', 'aria-hidden': 'true' }), open = new Set();
  let dead = false, age = 0, row = Promise.resolve(), waiting = 0, patient = 0, shield = 0, last = null, curtain = null;

  /** One scene: a sheet over the page, and tools that end with it. `high`: it may lie over a big one. Anything else that is small goes on below it. */
  function begin(big, high = big, early = EARLY) {
    if (layer.parentNode !== box) box.append(layer);
    const node = el('div', { class: big ? 'pmm-scene is-big' : 'pmm-scene' }), undo = [], lights = [], ends = [], born = performance.now();
    let stop;
    const ended = new Promise((_, no) => { stop = () => no(SKIP); });
    ended.catch(() => {});
    layer.insertBefore(node, high ? null : layer.querySelector('.pmm-scene.is-big'));
    const { left, top } = layer.getBoundingClientRect(), w = layer.clientWidth || 1, h = layer.clientHeight || 1;
    const s = {
      node, w, h, big, sound: (name) => after(() => sound(name)), draw, load, get calm() { return pace.calm; }, pace,
      /** Throws when the scene is skipped, and so ends it wherever it is. */
      wait: (ms) => Promise.race([pace.wait(ms), ended]),
      until: (promise, ms) => Promise.race([promise, pace.wait(ms), ended]),
      run: (n, frames, o) => pace.run(n, frames, o),
      add: (...nodes) => { node.append(...nodes); return nodes[0]; },
      /** A sheet to paint on, above everything that is there already. A small one for something small. */
      light(at = null) {
        const canvas = el('canvas', { class: 'pmm-light' }), light = createLight(canvas, pace), b = at ?? { x: -SHAKE, y: -SHAKE, w: w + 2 * SHAKE, h: h + 2 * SHAKE };
        Object.assign(canvas.style, { left: `${b.x}px`, top: `${b.y}px`, width: `${b.w}px`, height: `${b.h}px` });
        light.fit(b.w, b.h, b.x, b.y);
        node.append(canvas); lights.push(light);
        return light;
      },
      /** Where something of the page is, measured on this sheet: { x, y } in its middle, w, h. `at`: an element, a DOMRect, or a function that finds one. */
      place(at) {
        const it = typeof at === 'function' ? at() : at, r = it instanceof Element ? frameOf(it) : it;
        return r && r.width > 0 ? { x: r.left - left + r.width / 2, y: r.top - top + r.height / 2, w: r.width, h: r.height } : null;
      },
      /** Takes something of the page out of sight until the scene is over. `how`: opacity, when a copy of it flies: a hidden clip path would hide the copy too. */
      hide(at, how = 'visibility') {
        const it = typeof at === 'function' ? at() : at;
        if (!(it instanceof HTMLElement || it instanceof SVGElement)) return;
        const before = it.style[how];
        it.style[how] = how === 'opacity' ? 0 : 'hidden';
        undo.push(() => { it.style[how] = before; });
      },
      show() { while (undo.length) undo.pop()(); },
      /** Is called when this scene is over, however it ends. */
      atEnd: (fn) => { ends.push(fn); },
      /** The whole page in one colour for a moment. */
      flash(color, strong, ms) { const n = el('div', { class: 'pmm-flash', style: { background: color } }); node.append(n); pace.run(n, [{ opacity: strong }, { opacity: 0 }], { duration: ms, fill: 'forwards' }); },
      /** Something small that goes on by itself when this scene is over. What a small one leaves behind waits for a big one: nobody shall miss an egg. */
      also: (run, o) => { small(run, o, big); },
      skip: () => { if (performance.now() - born > early / pace.test) { s.skipped = true; shut(); stop(); } }, stop: () => stop(),
      end() {
        for (const fn of [...lights.map((l) => l.free), ...ends]) fn();
        s.show(); node.remove(); open.delete(s);
        for (const c of node.querySelectorAll('canvas')) c.width = c.height = 0; // that gives their memory back at once, and a phone has little of it
      },
    };
    if (big) node.addEventListener('click', s.skip);
    open.add(s);
    return s;
  }
  function shut() { layer.classList.add('is-shut'); clearTimeout(shield); shield = setTimeout(() => layer.classList.remove('is-shut'), SHIELD); }

  /** Between two pages it stays dark: what is new behind it comes into the light when everything has landed, and a new floor not before its land covers it. */
  function dark() {
    if (pace.calm || curtain) return;
    if (layer.parentNode !== box) box.append(layer);
    curtain = el('div', { class: 'pmm-curtain' });
    layer.prepend(curtain);
    pace.run(curtain, [{ opacity: 0 }, { opacity: 1 }], { duration: 240, easing: 'ease-in' });
  }
  function lit(ms = 0) {
    const it = curtain;
    curtain = null;
    if (!it) return;
    if (!ms) return it.remove();
    pace.run(it, [{ opacity: 1 }, { opacity: 0 }], { duration: ms, fill: 'forwards' });
    pace.wait(ms).then(() => it.remove());
  }

  /** `done` comes exactly once, however the scene ends. Nothing that goes wrong in here may hold up the game. */
  async function play(big, run, o, high = big) {
    const s = begin(big, high, o.mine === false || o.gift ? SUDDEN : EARLY);
    try { await run(s, o); } catch (e) { if (e !== SKIP) console.error('moments', e); }
    s.end();
    o.done?.(s.cut, s.skipped);
  }
  /** In its turn. Nobody who holds something is thrown out of that: `o.held` tells, then it waits for a moment, and after that `little` is shown at its place instead. The same if my partner has done so much that it comes too late. */
  function large(run, o, little = null) {
    const mine = age, asked = performance.now();
    waiting++;
    const turn = row.then(async () => {
      if (o.held?.() && !dead && mine === age) { patient++; for (const end = performance.now() + PATIENCE / pace.test; performance.now() < end && !dead && mine === age && o.held();) await pace.wait(60); patient--; }
      if (dead) return new Promise(() => {});
      if (mine !== age) return o.done?.(true);
      if (little && (o.held?.() || (o.mine === false && performance.now() - asked > OLD / pace.test))) { small(little, o, true); return pace.wait(600); }
      o.start?.();
      return play(true, run, o);
    }).finally(() => { waiting--; });
    row = turn;
    return turn;
  }
  function small(run, o, now = false) {
    const mine = age;
    return (now ? Promise.resolve() : row).then(() => (dead ? new Promise(() => {}) : mine === age ? play(false, run, o, now) : o.done?.(true)));
  }

  // Only in the last step, as everywhere: a game never takes a key away from a dialog.
  const onKey = (e) => {
    if (e.defaultPrevented || !['Escape', 'Enter', ' '].includes(e.key)) return;
    const s = [...open].find((x) => x.big);
    if (s) { e.preventDefault(); s.skip(); }
  };
  document.addEventListener('keydown', onKey);
  if (!rehearsed && !pace.calm) { rehearsed = true; setTimeout(() => { if (dead) rehearsed = false; else { wide('Aa'); rehearse(quiet, [async () => tinted(await painted(eggSVG('dark', 'pmm-try'), 240), '#fff'), ...tries()]).catch(() => {}); } }, 900); }
  const once = (fn) => { let left = fn; return () => { const f = left; left = null; f?.(); }; };
  /** An evolution ends with the new form in its place and the egg on its way, also when somebody skipped it. Only when everything ends at once nothing flies any more. */
  function grown(o) {
    const swap = once(o.swap), landed = once(o.egg?.landed), egg = o.egg && { ...o.egg, type: o.egg.type ?? o.type, done: landed };
    return { ...o, swap, egg, done(cut, skipped) { swap(); named(o, cut, skipped); if (!egg || egg.flying) return; if (cut) landed(); else small(eggFlight, { from: o.at, ...egg }); } };
  }
  /** Whoever has tapped a big scene away may still read who it is, at its place. */
  function named({ at, type, name, words, form, mine }, cut, skipped) { if (skipped && !cut && name) small(tag, { at, type, name, words: mine === false ? '' : words, big: form > 2 }); }

  return {
    /** A big scene is on: keys belong to it. As long as it waits for a hand they do not. */
    get busy() { return waiting > 0 && !patient; },
    /** This one is about to grow out of `form`: everything is fetched and read while nobody waits for it. */
    prepare(id, form) {
      if (dead || form > 2 || !CREATURES[id]) return Promise.resolve();
      return artFor({ w: box.clientWidth || 390, h: box.clientHeight || 760, load, draw }, id, form + 1, CREATURES[id].type).then(() => {
        const there = [...box.querySelectorAll(`.pm-figure[data-creature="${id}"]`)].sort((a, b) => b.clientWidth - a.clientWidth)[0]; // the one that stands in the line, not one in a list
        return paintThere(there, id, form + 1);
      }).catch(() => {});
    },
    /**
     * Somebody grows. It fills the page if the pet is mine, if I gave the last piece, and for every last form: such a thing is for both of us. Otherwise it stays small, at its place.
     * `mine`: it stands on my side. `gift`: the last piece came from the other side. `friend`: the name of my partner. `held()`: do I hold something? `start()`: now it fills the page.
     * The promise: from here on the next thing may come.
     */
    evolve(o) {
      const all = { ...grown(o), credit: credit(o) };
      if (o.mine !== false || o.gift || o.form > 2) return large(evolve, all, evolveThere);
      return Promise.race([small(evolveThere, all), row.then(() => pace.wait(600))]);
    },
    evolveThere: (o) => small(evolveThere, grown({ mine: false, ...o })),
    egg: (o) => small(eggFlight, { ...o, done: once(o.landed) }),
    /** An egg opens where it lies. In mine there may be somebody rare, or somebody who has grown already: that one gets a frame, and a last form its great event, for both of us. Takes the same words as `evolve`. */
    hatch(o) {
      if (dead) return new Promise(() => {});
      const swap = once(o.swap), bed = begin(false), lie = once(() => bed.end()), great = o.form > 2, rare = o.mine && o.name && (o.form > 1 || PETS[o.id]?.tier > 2);
      const all = { ...o, credit: credit(o), shell: true, swap, lie, done(cut, skipped) { lie(); swap(); named(o, cut, skipped); } };
      lying(bed, o); // until its turn has come
      return great || rare ? large(great ? evolve : hatchGreat, all, hatch) : small(hatch, all);
    },
    star: (o) => small(star, o),
    arrive: (o) => large(arrive, { ...o, covered: lit, done: () => lit() }),
    trophy: (o) => large(trophy, o),
    /**
     * What can be taken falls onto its cards. After a boss, with { boss, relic, mine, friend }, first the scene of its trophy, which goes to whoever landed the last blow: `mine` if that was me.
     * Without `mine` it is one of the things that can be taken, and flies onto the first card.
     */
    deal(cards, won) {
      if (!won) { deal(pace, sound, cards); return Promise.resolve(); }
      const given = won.mine !== undefined, leave = once(() => deal(pace, sound, given ? cards : cards.slice(1)));
      return large(trophy, { ...won, cards, to: won.to ?? (given ? () => box.querySelector('.pmm-won__trophy, [data-testid="trophy"] .pm-art') : () => cards[0]?.firstElementChild), leave, done: leave });
    },
    /** For whoever looked away: a line above the cards that says that you have won, who did the most, and who has the trophy. Null if there is nothing to tell. */
    won: (state, o) => wonLine(state, o),
    take: (card, mine) => take(pace, sound, card, mine),
    /** Both have one, and the two things fly to whom they belong. The page is dark meanwhile, and stays so if `arrive` is called as soon as this promise comes. */
    share: (o) => small(share, { ...o, dark, done() { pace.wait(40).then(() => { if (!waiting) lit(260); }); } }),
    /** The end of a run: a page that stays until `clear` or `stop`. It has a place for the shell's panel, so call `api.result` right after it. See moments/end.js. */
    end(o) {
      const key = runOf(o.state);
      if (last?.key !== key) { last?.close(); last = Object.assign(theEnd({ ...o, box, sound, draw, load, calm: () => pace.calm }), { key }); }
      return last;
    },
    /** Everything ends at once, as if it had been skipped: a fight begins, or the page jumps. */
    clear() { age++; for (const s of [...open]) { s.cut = true; s.stop(); } lit(); last?.close(); last = null; },
    stop() { dead = true; document.removeEventListener('keydown', onKey); clearTimeout(shield); for (const s of [...open]) s.end(); last?.close(); pace.stop(); layer.remove(); },
  };
}
