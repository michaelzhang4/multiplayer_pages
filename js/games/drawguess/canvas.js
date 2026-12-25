// A canvas that does not stay empty. Its pixels usually live in the browser's graphics process, and a phone that needs memory
// stops that process, mostly while the page is in the background. Every canvas is blank after that, until its page paints it again.
// Safari even refuses to make another one while a page uses too much memory for them.
import { el } from '../../core/dom.js';

const WAIT_MS = 3000; // Chrome tries for 2.5 s to bring a canvas back, and then never again

/** In place of a context that was refused. Painting on it does nothing. */
const nowhere = (canvas) => new Proxy({ canvas, isContextLost: () => true }, { get: (own, key) => own[key] ?? (() => {}) });

/**
 * @param {object} attrs            of the element
 * @param {() => void} [repaint]    puts the picture on the canvas again, now or soon
 */
export function createCanvas(attrs, repaint = () => {}) {
  let canvas = null, ctx = null, made = 0;
  function renew() {
    const old = canvas, fresh = el('canvas', attrs), given = fresh.getContext('2d');
    canvas = fresh;
    ctx = given ?? nowhere(fresh);
    made = performance.now();
    fresh.addEventListener('contextlost', wait);
    fresh.addEventListener('contextrestored', () => { if (fresh === canvas) repaint(); });
    old?.replaceWith(fresh);
    if (!given) wait(); else if (old) repaint();
  }
  function wait() { setTimeout(check, WAIT_MS + 100); }
  /** Whatever is lost by now makes room for a new one. Not again and again: a browser without any graphics loses that one, too. */
  function check() { if (ctx.isContextLost?.() && performance.now() - made > WAIT_MS) renew(); }
  renew();
  return {
    // Looked at before every use: a page in the background gets the events only when it is shown again.
    get canvas() { check(); return canvas; },
    get ctx() { check(); return ctx; },
  };
}
