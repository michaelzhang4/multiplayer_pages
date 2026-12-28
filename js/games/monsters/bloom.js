// Evolving. The first time is a step: the monster jumps up over the board, turns white, and is another one when it comes down. The second time is the
// moment everybody at the table notices: the arena goes dark, everything of its colour streams into it, it grows through all of its forms, and where it
// lands the whole board jumps. A touch ends either of them. With less movement both stand still, with time to read.
import { el, render } from '../../core/dom.js';
import { H, W } from './board.js';
import { LAST_FORM, ROSTER } from './roster.js';
import { OF_GEM, SHAPES, TAU } from './shapes.js';

const ENOUGH = Symbol('enough'); // somebody has seen enough
/**
 * Which outline is to be seen before the light, for how long, and from what size to what size it grows: [form, ms, from, to]. The second time it becomes
 * as small as it once was, and grows through all of its forms. No more of them than that, and each one larger than the one before: no place on the
 * screen may flash more than three times in a second, and the light does so as well.
 */
const STEP = [[1, 130, 0.74, 1.05], [0, 130, 1.08, 1]], GREAT = [[0, 200, 0.5, 0.58], [1, 190, 0.7, 0.8], [2, 230, 0.86, 1.1]];

/**
 * @param {object} v        what view.js shares
 * @param {object} o        from play.js: spot(node), gemOf(id), toneOf(gem), boardBox(), cellSpot(i), quake(px), fighter(seat, m), words(seat, m, id, form)
 */
export function createBloom(v, { spot, gemOf, toneOf, boardBox, cellSpot, quake, fighter, words }) {
  const { api, curtain, fx, pace, tiles, flare, portrait, sideOf } = v, { wait, run } = pace;
  let hurry = null; // ends what is on stage

  /** A ring of its own element that runs over everything, from where a monster has landed. */
  function wave(at, far, tone, gem) {
    const shape = SHAPES[OF_GEM[gem]], n = 28, turn = Math.random();
    fx.light(at.x, at.y, far * 0.8, tone.glow, 620, 0, 0.75);
    fx.ring(at.x, at.y, at.r * 0.5, far, '#ffffff', 760, at.r * 0.24); fx.ring(at.x, at.y, at.r * 0.4, far * 0.94, tone.light, 860, at.r * 0.17, 110);
    fx.scene(840, (c, k) => {
      const q = fx.out(k), r = fx.lerp(at.r * 0.5, far * 0.97, q), size = at.r * (0.17 + 0.2 * q) * (k > 0.66 ? (1 - k) / 0.34 : 1);
      for (let i = 0; i < n; i++) {
        const a = turn + (i / n) * TAU + k * 0.7;
        c.save(); c.translate(at.x + Math.cos(a) * r, at.y + Math.sin(a) * r); c.rotate(a + Math.PI / 2); c.scale(size, size); c.lineJoin = 'round'; c.lineWidth = 0.42; c.strokeStyle = '#1b1636'; c.stroke(shape); c.fillStyle = i % 2 ? tone.main : tone.light; c.fill(shape); c.restore();
      }
    });
  }

  /** It comes down on its place, and everything shakes. Nobody waits for the end of that. */
  function land(f, tone, gem) {
    const at = spot(f.art), box = boardBox(), corners = [[box.x, box.y], [box.x + box.w, box.y], [box.x, box.y + box.h], [box.x + box.w, box.y + box.h]], far = Math.max(...corners.map(([x, y]) => Math.hypot(x - at.x, y - at.y))), s = box.w / W;
    api.sound('wham');
    quake(15);
    wave(at, far, tone, gem);
    fx.burst(at.x, at.y + at.r * 0.8, { n: 26, colors: ['#8b80ad', '#6b5f8f', tone.light], shape: 'dot', speed: [at.r * 2, at.r * 7], angle: [-3.3, 0.16], size: [at.r * 0.09, at.r * 0.22], life: [420, 820], drag: 3.4, grow: 1.5 });
    tiles.ripple((at.x - box.x) / s - 0.5, Math.min(H + 1, Math.max(-2, (at.y - box.y) / s - 0.5)), { ms: 42, delay: 60 });
    flare.style.setProperty('--light', tone.main);
    run(flare, [{ opacity: 0 }, { opacity: 0.95, offset: 0.14 }, { opacity: 0 }], { duration: 1000, easing: 'ease-out' });
    wait(1000).then(() => flare.style.removeProperty('--light'));
    run(f.art, [{ transform: 'scale(1.16, .8)' }, { transform: 'scale(.94, 1.1)', offset: 0.4 }, { transform: 'scale(1.03, .97)', offset: 0.7 }, { transform: 'none' }], { duration: 420, easing: 'ease-out' });
  }

  /** Shows it, and comes back at the moment the new form lands in its place. `become()` makes it so. */
  async function play(seat, m, id, form, become) {
    const f = fighter(seat, m), gem = gemOf(id), tone = toneOf(gem), { names } = ROSTER[id], last = form === LAST_FORM;
    const forms = (last ? [0, 1, 2] : [form - 1, form]).map((x) => portrait(id, x)), old = forms[last ? 1 : 0], next = forms.at(-1), title = el('b', { class: 'mm-bloom__name' }, names[form - 1]);
    const stage = el('div', { class: `mm-bloom is-${sideOf(seat)} ${last ? 'is-last' : 'is-step'}`, style: { '--tone': tone.main, '--tone-dark': tone.dark, '--tone-light': tone.light } }, el('i', { class: 'mm-bloom__rays' }), forms, el('div', { class: 'mm-bloom__foot' }, title, el('span', { class: 'mm-bloom__every' }, words(seat, m, id, form))));
    const show = (x) => forms.forEach((node) => node.classList.toggle('is-on', node === x));
    const enough = new Promise((ok) => { hurry = () => { hurry = null; ok(ENOUGH); }; }), due = pace.row(), beat = async (ms) => { if (await Promise.race([due(ms), enough]) === ENOUGH) throw ENOUGH; };
    show(old);
    render(curtain, stage);
    curtain.hidden = false;
    curtain.classList.add(last ? 'is-dark' : 'is-dim');
    api.sound(last ? 'evolve' : 'grow');
    try {
      if (pace.calm) {
        await beat(last ? 500 : 400);
        show(next); stage.classList.add('is-new'); title.textContent = names[form];
        await beat(last ? 2100 : 1000);
      } else {
        const from = spot(f.art), to = spot(old), leap = last ? 300 : 220;
        run(old, [{ transform: `translate(${from.x - to.x}px, ${from.y - to.y}px) scale(${from.r / to.r})` }, { transform: 'none' }], { duration: leap, easing: 'cubic-bezier(.2,.8,.2,1)' });
        f.art.style.visibility = 'hidden';
        if (last) stream(to, gem, tone, leap * 0.6);
        await beat(leap);
        stage.classList.add('is-white');
        if (last) { run(old, [{ transform: 'none' }, { transform: 'scale(.6)' }], { duration: 180, easing: 'cubic-bezier(.5,0,.9,.6)' }); await beat(150); }
        for (const [x, ms, small, large] of last ? GREAT : STEP) {
          show(forms[x]);
          run(forms[x], [{ transform: `scale(${small})` }, { transform: `scale(${large})` }], { duration: ms + 30, easing: forms[x] === next ? 'cubic-bezier(.4,0,.8,.7)' : 'ease-out' });
          await beat(ms);
        }
        show(next);
        stage.classList.add('is-new', ...(last ? ['is-lit'] : []));
        title.textContent = names[form];
        run(title, [{ transform: 'scale(.4)', opacity: 0 }, { transform: `scale(${last ? 1.16 : 1.08})`, opacity: 1, offset: 0.55 }, { transform: 'scale(1)' }], { duration: last ? 460 : 300, easing: 'ease-out' });
        api.sound(last ? 'bloom' : 'grown');
        reveal(to, gem, tone, last);
        run(next, last ? [{ transform: 'scale(1.06)' }, { transform: 'scale(1.26)', offset: 0.3 }, { transform: 'scale(.97)', offset: 0.62 }, { transform: 'scale(1)' }] : [{ transform: 'scale(.8)' }, { transform: 'scale(1.1)', offset: 0.45 }, { transform: 'scale(1)' }], { duration: last ? 640 : 340, easing: 'ease-out' });
        await beat(last ? 150 : 90);
        stage.classList.remove('is-white');
        if (last) quake(13);
        await beat(last ? 850 : 520);
      }
    } catch (e) { if (e !== ENOUGH) throw e; }
    const cut = !hurry;
    hurry = null;
    become();
    if (!pace.calm && !cut) {
      const from = spot(next), to = spot(f.art), way = `translate(${to.x - from.x}px, ${to.y - from.y}px) scale(${to.r / from.r})`;
      stage.classList.add('is-leaving');
      if (last) { // up once more, and down with all its weight
        run(next, [{ transform: 'none' }, { transform: 'translateY(-7%) scale(1.07, .98)', offset: 0.36, easing: 'cubic-bezier(.7,0,.9,.6)' }, { transform: way }], { duration: 380, easing: 'ease-out', fill: 'forwards' });
        await due(240);
        curtain.classList.remove('is-dark'); // the board is there again before it lands
        await due(130);
      } else {
        run(next, [{ transform: 'none' }, { transform: way }], { duration: 240, easing: 'cubic-bezier(.5,0,.3,1)', fill: 'forwards' });
        await due(230);
      }
    }
    f.art.style.visibility = '';
    clear();
    if (last && !pace.calm) land(f, tone, gem);
    return f;
  }

  /** Whatever is of its colour on the board sends a spark up to it, and the rest comes from everywhere. It begins after so many ms. */
  function stream(to, gem, tone, late) {
    const from = [...tiles.shown.toUpperCase()].flatMap((c, i) => (c === gem || gem === '*' ? [cellSpot(i)] : []));
    for (let i = 0; i < 30; i++) {
      const a = Math.random() * TAU, d = to.r * (1.5 + Math.random()), own = i % 5 < 3 && from.length ? from[i % from.length] : { x: to.x + Math.cos(a) * d, y: to.y + Math.sin(a) * d };
      fx.throwIt(own, to, 430, fx.piece(OF_GEM[gem], to.r * (0.03 + Math.random() * 0.045), i % 3 ? tone.light : '#ffffff', 5), { delay: late + i * 26, lift: 0.12 * (i % 3 - 1) });
    }
  }
  function reveal(to, gem, tone, last) {
    if (!last) {
      fx.light(to.x, to.y, to.r * 2.3, '#ffffff', 420, 0, 0.85);
      fx.ring(to.x, to.y, to.r * 0.4, to.r * 1.9, tone.light, 460, to.r * 0.12);
      return fx.burst(to.x, to.y, { n: 24, colors: [tone.main, tone.light, '#ffffff'], shape: [OF_GEM[gem], 'star'], speed: [to.r * 1.4, to.r * 4.4], size: [to.r * 0.05, to.r * 0.12], life: [380, 760], drag: 2 });
    }
    fx.light(to.x, to.y, to.r * 4.8, '#ffffff', 700);
    fx.ring(to.x, to.y, to.r * 1.1, to.r * 3.6, tone.light, 820, to.r * 0.2);
    fx.burst(to.x, to.y, { n: 56, colors: [tone.main, tone.light, '#ffffff'], shape: [OF_GEM[gem], 'star'], speed: [to.r * 1.5, to.r * 8.5], size: [to.r * 0.03, to.r * 0.1], life: [700, 1800], drag: 1.7 });
  }

  /** Board and monsters are back in front of the arena. */
  function clear() { curtain.hidden = true; curtain.classList.remove('is-dark', 'is-dim'); curtain.replaceChildren(); }

  return { play, clear, wave, /** A touch or a key ends it. */ hurry: () => hurry?.(), drop() { hurry = null; } };
}
