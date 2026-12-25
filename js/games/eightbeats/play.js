// The playback of a round: the needle runs over the eight beats, and every step of the rules shows on the pieces it belongs to.
import { deedOf, relicDeed } from './words.js';
import { BEATS } from './roster.js';

/** How long each thing may take, in milliseconds at normal speed. A round with six moves and two attacks takes about nine seconds. */
const MS = { start: 400, quiet: 260, land: 480, relic: 560, hit: 660, off: 620, act: 620, fuse: 330, attack: 800, won: 1200, lost: 1300, end: 600 };

/** Time for the playback: waits and animations that end with the view, run at double speed, or not at all. */
export function createPace(calm) {
  const waiting = new Set();
  let dead = false, rush = false, factor = 1;
  const speed = () => (Number(globalThis.__mp?.speed) || 1) * factor; // __mp exists only with ?debug=1
  const go = (w) => { clearTimeout(w.t); waiting.delete(w); if (!dead) w.ok(); };
  return {
    /** The player asked for less movement: things change in place, with the same time to read. */
    get calm() { return calm.matches; },
    get rush() { return rush; },
    get factor() { return factor; },
    set factor(f) { factor = f; },
    wait: (ms) => new Promise((ok) => { if (dead) return; if (rush) { ok(); return; } const w = { ok }; w.t = setTimeout(() => go(w), ms / speed()); waiting.add(w); }),
    run(node, frames, { duration = 300, ...rest } = {}) { return dead || rush || calm.matches || !node?.isConnected ? null : node.animate(frames, { duration: duration / speed(), ...rest }); },
    begin() { rush = false; },
    /** Nothing waits any more until the next begin(). */
    skip() { rush = true; [...waiting].forEach(go); },
    /** What is waiting now never goes on. */
    drop() { for (const w of waiting) clearTimeout(w.t); waiting.clear(); },
    stop() { dead = true; this.drop(); },
  };
}

/**
 * Plays a round from beginning to end.
 * @param {object} shown   the round, as logic.js left it
 * @param {object} o
 * @param {object} o.strip   strip.js
 * @param {object} o.stage   { hp(m), hurt(n, how), trait(), strike(b), fall() }: the enemy
 * @param {object} o.shelf   { pop(id, text) }: the relics
 * @param {(m: object) => void} o.show   health and everything else outside the strip follows the moment
 * @param {(seat: number, m: number) => void} o.wake   the monster itself, beside the strip
 */
export async function playRound(shown, { strip, stage, shelf, show, wake, pace, sound, enemy, visible }) {
  const { steps } = shown, noise = (name) => { if (!pace.rush) sound(name); };
  const draw = (n) => { const m = strip.draw(shown, steps, { n, enemy }); show(m); return m; };
  const hop = [{ transform: 'none' }, { transform: 'translateY(-9%) scale(1.09)' }, { transform: 'none' }];
  const say = (seat, m, list) => { const block = strip.blockOf(seat, m); if (!block) return; const text = deedOf(list, shown.teams[seat][m]); block.deed.textContent = text; block.node.dataset.says = text ? '1' : ''; pace.run(block.node, hop, { duration: 340 }); wake(seat, m); };
  let said = []; // the pieces that say something, and the beat on which they began
  const hush = (upto = BEATS) => { said = said.filter((x) => { if (x.b <= upto) x.node.dataset.says = ''; return x.b > upto; }); };

  draw(0);
  strip.needle.hidden = false;
  strip.needle.style.setProperty('--at', 0);
  await pace.wait(MS.start);
  for (let b = 1, n = 0; b <= BEATS; b++) {
    await visible();
    strip.needle.style.setProperty('--at', b);
    const last = steps.findLastIndex((e) => e.b === b);
    if (last < n) { await pace.wait(MS.quiet); hush(); continue; }
    noise('tick');
    const tell = (seat, m, upto) => { const block = strip.blockOf(seat, m); say(seat, m, steps.slice(0, upto).filter((e) => e.b === b && e.seat === seat && e.m === m)); if (block) said.push({ node: block.node, b }); };
    while (n <= last) {
      const e = steps[n], more = (t) => steps[n]?.b === b && steps[n]?.t === t;
      if (e.t === 'land' || e.t === 'later') { // everything that lands together, together
        const all = [];
        while (more('land') || more('later')) all.push(steps[n++]);
        draw(n);
        hush(b - 1);
        for (const x of all) { if (x.t === 'land') tell(x.seat, x.m, n); else { wake(x.seat, x.m); if (x.why === 'echo') shelf.pop('encore', relicDeed.encore(x.n)); } }
        noise(all.length > 1 ? 'thump' : 'whoosh');
        await pace.wait(MS.land);
      } else if (e.t === 'relic' || e.t === 'boost') {
        draw(++n);
        if (e.t === 'relic') shelf.pop(e.id, relicDeed[e.id](e.n)); else wake(e.seat, e.m);
        noise('charge');
        await pace.wait(MS.relic);
      } else if (e.t === 'hit') {
        draw(++n);
        stage.hurt(e.n, e.how);
        pace.run(strip.sumOf(b), [{ transform: 'none' }, { transform: 'scale(1.3)' }, { transform: 'none' }], { duration: 380 });
        noise(e.n >= 20 ? 'thump' : e.n ? 'hit' : 'clink');
        await pace.wait(MS.hit);
      } else if (e.t === 'off') { draw(++n); noise('clink'); await pace.wait(MS.off); }
      else if (e.t === 'wall' || e.t === 'push' || e.t === 'cut' || e.t === 'stoke') {
        const about = [];
        while (['wall', 'push', 'cut', 'stoke'].some(more)) about.push(steps[n++]);
        draw(n);
        hush(b - 1);
        for (const x of about) { tell(x.seat, x.m, n); if (x.less) shelf.pop('icicle', relicDeed.icicle(x.less)); }
        noise({ wall: 'guard', push: 'ice', cut: 'drain', stoke: 'charge' }[about[0].t]);
        await pace.wait(MS.act);
      } else if (e.t === 'fuse') { draw(++n); stage.trait(); await pace.wait(MS.fuse); }
      else if (e.t === 'attack') {
        for (const node of strip.attacksOn(b)) pace.run(node, [{ transform: 'none' }, { transform: 'translateY(26%) scale(1.16)' }, { transform: 'none' }], { duration: 420 });
        stage.strike();
        draw(++n);
        if (e.wall) wake(...e.wall);
        noise(e.wall ? 'guard' : e.n ? 'bass' : 'clink');
        await pace.wait(MS.attack);
      } else if (e.t === 'mirror') { draw(++n); shelf.pop('mirror', relicDeed.mirror(e.n)); stage.hurt(e.n, []); noise('hit'); await pace.wait(MS.relic); }
      else if (e.t === 'won') { draw(++n); stage.fall(); noise('bell'); await pace.wait(MS.won); }
      else if (e.t === 'lost') { draw(++n); await pace.wait(MS.lost); }
      else n++;
    }
    if (shown.won && last === steps.length - 1) break;
    if (shown.lost && last === steps.length - 1) break;
  }
  await pace.wait(MS.end);
  hush();
  strip.needle.hidden = true;
}
