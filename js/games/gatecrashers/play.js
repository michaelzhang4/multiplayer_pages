// Plays a battle back, step by step (see fight.js). Whoever acts says on the spot what woke it and what it did. What reaches the other gate
// happens alone: everything else goes dark, and a bright curve leads over the wall. With reduced motion the same things are shown in place.
import { el } from '../../core/dom.js';
import { nameOf } from './about.js';
import { SIGNS } from './art.js';
import { heartsOf } from './logic.js';
import { abilityOf } from './roster.js';

const LUNGE = [{ translate: '0 0', scale: '1' }, { translate: 'var(--back)', scale: '1.04 .96', offset: 0.2, easing: 'cubic-bezier(.6,0,.9,.5)' }, { translate: 'var(--far)', scale: '1.08', offset: 0.44, easing: 'ease-out' }, { translate: '0 0', scale: '1' }];
const KNOWN = 1.700; // the third time in a battle that somebody does the same, it goes by so much faster
const HOP = [{ translate: '0 0', scale: '1 1' }, { translate: '0 0', scale: '1.08 .9', offset: 0.2 }, { translate: '0 -16%', scale: '.96 1.06', offset: 0.5 }, { translate: '0 0', scale: '1.05 .94', offset: 0.8 }, { translate: '0 0', scale: '1 1' }];

/** @param {object} v  what view.js shares: { api, stage, field, scene, lanes, pace, pops, say, hearts } */
export function createPlayer(v) {
  const { api, stage, field, scene, lanes, pace, pops, say } = v;
  const { wait, run } = pace;
  let rows = [[[], []], [[], []]]; // [side][gate], front first: everybody who is still there
  const all = () => rows.flat(2), unit = (u) => all().find((m) => m.u === u);

  // ---------------------------------------------------------------- places and numbers

  function numbers() { for (const row of rows.flat()) row.forEach((m, i) => scene.get(m.u)?.show(m, { more: (row[i + 1] && abilityOf(row[i + 1]).drum) || 0 })); }
  /**
   * On a narrow screen those who wait stand in rows of a few. Both lanes get as many rows as the fuller one needs: the wall is one line, and
   * both gates are in it.
   */
  function tiers() {
    const width = Math.round(Math.max(40, Math.min(62, stage.clientWidth * 0.07))), fit = Math.max(1, Math.floor((lanes[0].node.clientWidth + 3) / (width + 3)));
    const need = (side) => Math.max(1, ...rows[side].map((row) => Math.ceil((row.length - 1) / fit)));
    for (const [name, value] of [['--one', `${width}px`], ['--out', need(1)], ['--in', need(0)]]) field.style.setProperty(name, value);
  }
  /** The two in front stand in the gate, everybody else waits behind them. `enter` turns the page into a battlefield first. */
  function spread(ms, high, enter) {
    const plan = lanes.flatMap((lane, gate) => { const [ours, theirs] = [rows[0][gate], rows[1][gate]].map((row) => row.map((m) => m.u)); return [[lane.out, theirs.slice(1)], [lane.duel, [...theirs.slice(0, 1), ...ours.slice(0, 1)]], [lane.inn, ours.slice(1)]]; });
    scene.settle(plan, { ms, high, layout: () => { enter?.(); tiers(); } });
    lanes.forEach((lane, gate) => lane.node.classList.toggle('is-quiet', !rows[0][gate].length || !rows[1][gate].length));
    numbers();
  }
  /** Where a monster stands, not where it has jumped to for the moment. */
  const spot = (u) => { const t = scene.get(u), b = stage.getBoundingClientRect(); if (!t) return null; const m = scene.middle(t.art.parentElement); return { x: m.x - b.left, y: m.y - b.top, w: m.w }; };

  // ---------------------------------------------------------------- small gestures

  /** A number that rises from a monster. `aside`: so many widths of it to the right. */
  function pop(u, text, cls = '', aside = 0) {
    const at = spot(u);
    if (!at) return;
    const node = el('b', { class: `gc-pop ${cls}`, style: { top: `${at.y}px`, fontSize: `${Math.max(17, Math.min(44, at.w * 0.34))}px` } }, text);
    pops.append(node);
    const half = node.offsetWidth * 0.63 + 1; // it is a quarter larger for a moment
    node.style.left = `${Math.max(half, Math.min(stage.clientWidth - half, at.x + aside * at.w))}px`;
    run(node, [{ transform: 'translate(-50%, -30%) scale(.4)', opacity: 0 }, { transform: 'translate(-50%, -85%) scale(1.25)', opacity: 1, offset: 0.18 }, { transform: 'translate(-50%, -95%) scale(1)', opacity: 1, offset: 0.72 }, { transform: 'translate(-50%, -150%) scale(.9)', opacity: 0 }], { duration: 900, easing: 'ease-out', fill: 'both' });
    wait(900).then(() => node.remove());
  }

  /** What woke it, and what it did: a bubble at the monster, inside the screen, away from the numbers of whoever it faces. `facing`: on a phone, on the side of the enemy. */
  function bubble(u, woke, did, ms = 1100, facing = false) {
    const at = spot(u);
    if (!at) return;
    const { node: who, side } = scene.get(u), zero = stage.getBoundingClientRect(), lane = (who.closest('.gc-lane') ?? field).getBoundingClientRect(); // it stays at its own gate
    const node = el('p', { class: 'gc-say' }, woke && el('span', {}, woke), el('b', {}, did));
    pops.append(node);
    const w = node.offsetWidth, h = node.offsetHeight, x = Math.max(lane.left, Math.min(lane.right - w, at.x - w / 2 + zero.left)) - zero.left, below = !v.roomy() && ((side === 0) === who.parentElement.classList.contains('gc-duel')) !== facing;
    const y = below ? who.getBoundingClientRect().bottom - zero.top + 4 : Math.max(lane.top - zero.top + 4, at.y - at.w / 2 - h - 4);
    Object.assign(node.style, { left: `${x}px`, top: `${y}px` });
    run(node, [{ opacity: 0, scale: 0.8 }, { opacity: 1, scale: 1 }], { duration: 160, easing: 'ease-out' });
    wait(ms).then(() => node.remove());
  }

  function lunge(by, to) {
    const t = scene.get(by), a = spot(by), b = spot(to);
    if (!a || !b) return;
    const far = Math.hypot(b.x - a.x, b.y - a.y) || 1, reach = Math.min(0.5, Math.max(0.24, (far - (a.w + b.w) * 0.36) / far)), dx = (b.x - a.x) * reach, dy = (b.y - a.y) * reach;
    t.art.style.setProperty('--far', `${dx}px ${dy}px`); t.art.style.setProperty('--back', `${-dx * 0.22}px ${-dy * 0.22}px`);
    run(t.art, LUNGE, { duration: 430 });
  }
  function hurt(h) {
    const m = unit(h.to), t = scene.get(h.to);
    if (!m || !t) return;
    m.hp = h.hp;
    numbers();
    pop(h.to, `-${h.n}`, 'is-hit');
    run(t.art, [{ translate: '0 0' }, { translate: '-5% 0', offset: 0.2 }, { translate: '5% 0', offset: 0.5 }, { translate: '-2% 0', offset: 0.75 }, { translate: '0 0' }], { duration: 300 });
    if (!pace.calm) { t.node.classList.add('is-hurt'); wait(130).then(() => t.node.classList.remove('is-hurt')); }
  }
  const hop = (u, delay = 0) => run(scene.get(u)?.art, HOP, { duration: 420, delay });

  /** Only these are in the light. Without a list the light goes on again everywhere. */
  function light(us = []) {
    stage.classList.toggle('is-dim', us.length > 0);
    for (const t of scene.tokens.values()) t.node.classList.toggle('is-lit', us.includes(t.u));
  }

  /** A bright curve from one monster to another, with the sign of what is on its way. */
  async function reach(from, to, sign, ms = 560) {
    const a = spot(from), b = spot(to);
    if (!a || !b) return;
    const bend = 0.3, c = Math.abs(b.x - a.x) > Math.abs(b.y - a.y) ? { x: (a.x + b.x) / 2, y: Math.min(a.y, b.y) - Math.abs(b.x - a.x) * bend } : { x: Math.min(a.x, b.x) - Math.abs(b.y - a.y) * bend, y: (a.y + b.y) / 2 };
    c.x = Math.max(24, c.x); c.y = Math.max(field.offsetTop + 10, c.y);
    const d = `M${a.x} ${a.y}Q${c.x} ${c.y} ${b.x} ${b.y}`, box = el('div', { class: 'gc-reach', html: `<svg width="${stage.clientWidth}" height="${stage.clientHeight}" aria-hidden="true"><path class="rim" d="${d}" pathLength="1"/><path class="core" d="${d}" pathLength="1"/></svg>` });
    const badge = el('i', { class: 'gc-reach__sign', html: SIGNS[sign] }), at = (k) => ({ x: (1 - k) ** 2 * a.x + 2 * k * (1 - k) * c.x + k * k * b.x, y: (1 - k) ** 2 * a.y + 2 * k * (1 - k) * c.y + k * k * b.y });
    box.append(badge);
    pops.append(box);
    const place = (k) => `translate(${at(k).x}px, ${at(k).y}px) translate(-50%, -50%)`;
    badge.style.transform = place(1);
    for (const p of box.querySelectorAll('path')) run(p, [{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], { duration: ms, easing: 'ease-in-out' });
    run(badge, Array.from({ length: 13 }, (_, i) => ({ transform: place(i / 12) })), { duration: ms, easing: 'ease-in-out' });
    api.sound('whoosh');
    await wait(ms);
    wait(480).then(() => box.remove());
  }

  function burst(at, size) {
    const node = el('i', { class: 'gc-burst', style: { left: `${at.x}px`, top: `${at.y}px`, width: `${size}px` } });
    pops.append(node);
    run(node, [{ transform: 'translate(-50%, -50%) scale(.2)', opacity: 1 }, { transform: 'translate(-50%, -50%) scale(1.1)', opacity: 0.9, offset: 0.4 }, { transform: 'translate(-50%, -50%) scale(1.4)', opacity: 0 }], { duration: 420, easing: 'ease-out', fill: 'both' });
    wait(420).then(() => node.remove());
  }

  const remove = (us) => { rows = rows.map((side) => side.map((row) => row.filter((m) => !us.includes(m.u)))); };
  const kind = (u) => { const m = unit(u); return m ? nameOf(m) : ''; };

  // ---------------------------------------------------------------- one function per kind of step

  const STEPS = {
    async clash({ n, hits }) {
      say(`Clash ${n}`);
      const first = new Map(), more = new Map(), drums = new Set();
      for (const h of hits) { if (first.has(h.by)) more.set(h.by, (more.get(h.by) ?? 1) + 1); else first.set(h.by, h.to); if (h.drum) drums.add(h.drum); }
      for (const [by, to] of first) lunge(by, to);
      for (const u of drums) { const by = hits.find((h) => h.drum === u).by; hop(u); const m = unit(u); if (m) pop(by, `+${abilityOf(m).drum ?? 0}`, 'is-more', -0.42); } // the damage it takes appears in the middle
      await wait(190);
      api.sound('hit');
      hits.forEach(hurt);
      for (const [u, many] of more) bubble(u, '', `hits ${many === 2 ? 'two' : 'three'}`, 620);
      await wait(740);
    },

    async fall({ who }, ahead) {
      const bombs = who.filter((u) => ahead.some((e) => e.t === 'boom' && e.by === u)); // these are not done yet
      for (const u of who) {
        const t = scene.get(u);
        t?.node.classList.add('is-out');
        if (!bombs.includes(u)) run(t?.art, [{ transform: 'none', opacity: 1 }, { transform: 'translateY(-14%) rotate(-8deg)', opacity: 1, offset: 0.3 }, { transform: 'translateY(60%) rotate(24deg) scale(.6)', opacity: 0 }], { duration: 360, easing: 'ease-in', fill: 'forwards' });
      }
      api.sound('thump');
      await wait(360);
      remove(who.filter((u) => !bombs.includes(u)));
      spread(300);
      await wait(bombs.length ? 160 : 280);
    },

    async boom({ by, hits }) {
      light([by, ...hits.map((h) => h.to)]);
      bubble(by, 'It falls', `${hits[0]?.n ?? 0} damage to the enemy in front`, 1000);
      await wait(480);
      const at = spot(by);
      if (at) burst(at, at.w * 1.1);
      api.sound('boom');
      remove([by]);
      hits.forEach(hurt);
      await wait(620);
      light();
      spread(300);
      await wait(240);
    },

    async howl({ by, who, hits }) {
      light([by, who, ...hits.map((h) => h.to)]);
      bubble(by, 'A friend beside it fell', 'It howls to the other gate', 1050);
      hop(by);
      api.sound('bell');
      await wait(560);
      await reach(by, who, 'howl');
      bubble(who, `${kind(by)} howls`, 'It strikes once more', 1000);
      await wait(260);
      if (hits[0]) lunge(who, hits[0].to);
      await wait(190);
      api.sound('slash');
      hits.forEach(hurt);
      await wait(720);
      light();
    },

    async heal({ by, n, hp, to, more, toHp }) {
      const m = unit(by), friend = to ? unit(to) : null;
      if (m) m.hp = hp;
      if (!friend) { numbers(); pop(by, `+${n}`, 'is-good'); api.sound('mend'); bubble(by, '', `heals ${n}`, 520); return wait(430); }
      light([by, to]);
      numbers();
      if (n) pop(by, `+${n}`, 'is-good');
      bubble(by, n ? `It heals ${n}` : 'It is healthy', `${more} go to the other gate`, 1000);
      await wait(360);
      await reach(by, to, 'heal');
      friend.hp = toHp;
      numbers();
      pop(to, `+${more}`, 'is-good');
      api.sound('mend');
      await wait(520);
      light();
    },

    async over({ who, gate, why }) {
      const flyers = who.map(unit).filter(Boolean), side = rows[0].flat().some((m) => who.includes(m.u)) ? 0 : 1;
      if (!flyers.length) return;
      light(who);
      if (why === 'fly') for (const m of flyers) bubble(m.u, 'After two clashes', 'it flies to the other gate', 900); // gone when it takes off, so that nothing hides the flight
      else say(side ? 'They join the others' : 'They come to help');
      await wait(why === 'fly' ? 910 : 240);
      api.sound(why === 'fly' ? 'whoosh' : 'swap');
      remove(who);
      rows[side][gate].push(...flyers);
      spread(why === 'fly' ? 740 : 620, new Set(why === 'fly' ? who : []));
      await wait(why === 'fly' ? 800 : 720);
      light();
    },

    async dive({ by, hits }) {
      light([by, ...hits.map((h) => h.to)]);
      bubble(by, 'It has arrived', 'and strikes at once', 900);
      await wait(260);
      if (hits[0]) lunge(by, hits[0].to);
      await wait(190);
      api.sound('slash');
      hits.forEach(hurt);
      await wait(700);
      light();
    },

    async inn({ by, n, all: guests }) {
      light(guests.map((x) => x[0]));
      const row = rows.flat().find((x) => x.some((m) => m.u === by)) ?? [];
      bubble(v.roomy() ? by : row[0]?.u, 'Somebody has joined', `+${n} attack and health for everybody`, 1100, true); // it must not hide whoever it is about: they stand behind the first
      hop(by);
      api.sound('clink');
      await wait(320);
      for (const [u, atk, hp] of guests) { const m = unit(u); if (m) { m.atk = atk; m.hp = hp; pop(u, `+${n}/+${n}`, 'is-more'); } }
      numbers();
      await wait(820);
      light();
    },

    async grow({ who, n, atk, hp }) {
      const m = unit(who);
      if (!m) return;
      m.atk = atk; m.hp = hp;
      bubble(who, 'It has defeated somebody', `+${n} attack and health for good`, 820);
      pop(who, `+${n}/+${n}`, 'is-more');
      hop(who);
      numbers();
      api.sound('evolve');
      await wait(780);
    },
  };

  // ---------------------------------------------------------------- a whole battle

  /** Whoever is still there gets in, and that costs hearts. */
  async function finish(f) {
    light();
    const inside = rows[1].flat(), [before, after] = f.hearts;
    if (!inside.length) {
      say('Everybody stays outside');
      api.sound('cheer');
      rows[0].flat().forEach((m, i) => hop(m.u, i * 50));
      return wait(1100);
    }
    say(inside.length === 1 ? `${nameOf(inside[0])} gets in` : `${inside.length} get in`);
    let left = before;
    const each = Math.min(520, 2200 / inside.length);
    for (const m of inside) {
      hop(m.u);
      left = Math.max(after, left - heartsOf(m));
      v.hearts(left);
      pop(m.u, `-${heartsOf(m)}`, 'is-heart');
      api.sound('crunch');
      await wait(each);
    }
    v.hearts(after);
    await wait(700);
  }

  return {
    look: (u) => unit(u) ?? null,
    tiers,
    /** Everybody runs to the gates, then it happens. Resolves when it is over. */
    async play(f, enter) {
      rows = [f.lines, f.crowds].map((side) => side.map((row) => row.map((m) => ({ ...m }))));
      rows.forEach((side, i) => side.flat().forEach((m) => scene.ensure(m, i).node.classList.remove('is-out')));
      say('');
      spread(620, undefined, enter);
      api.sound('bell');
      await wait(900);
      const times = new Map();
      for (let i = 0; i < f.steps.length; i++) {
        const e = f.steps[i], next = f.steps.findIndex((x, k) => k > i && x.t === 'clash'), key = `${e.t} ${e.by}`, seen = e.by ? times.get(key) ?? 0 : 0;
        times.set(key, seen + 1);
        pace.hurry = seen > 1 ? KNOWN : 1;
        await STEPS[e.t](e, f.steps.slice(i + 1, next < 0 ? undefined : next));
      }
      pace.hurry = 1;
      globalThis.__mp?.audit?.(f, rows[1].flat().map((m) => m.u)); // tests: did the playback arrive where the rules did?
      await finish(f);
    },
    /** What is playing now ends where it is. */
    cancel() { pace.drop(); pops.replaceChildren(); light(); for (const t of scene.tokens.values()) t.node.classList.remove('is-out', 'is-hurt', 'is-lit', 'is-moving'); },
  };
}
