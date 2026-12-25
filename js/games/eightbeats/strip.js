// The paper strip with the eight beats: the enemy's plan on top, what lands on each beat, my partner's row and mine. It draws one moment
// of a round (moment.js) and nothing else, so planning and playback look the same. Pieces keep their element, so they slide when they move.
import { el, render } from '../../core/dom.js';
import { lengthOf, moveOf } from './beats.js';
import { SIGNS, monster } from './art.js';
import { moment, promise } from './moment.js';
import { BEATS } from './roster.js';
import { attackCard, enemyName, hitCard, monsterName, moveCard, onwardCard } from './words.js';

const sign = (name) => el('i', { class: 'eb-ic', html: SIGNS[name] });
const each = (n, fn) => Array.from({ length: n }, (_, i) => fn(i));
/** What stands small beside the number on a beat: why it is not simply the sum. */
const NOTES = { shell: (h, e) => `${h.raw * (h.how.includes('tock') ? 2 : 1)} −${e.shell}`, cap: (h) => `${h.raw * (h.how.includes('tock') ? 2 : 1)} max`, tock: (h) => `${h.raw} ×2`, gulp: () => 'eaten', feast: (h) => `heals ${h.raw}`, pierce: () => 'through' };

/**
 * @param {object} o
 * @param {0 | 1} o.me
 * @param {(seat: number) => string} o.name
 * @param {ReturnType<import('./tip.js').createTips>} o.tips
 * @param {(beat: number) => void} o.onCell    a beat of my row was chosen
 * @param {(m: number, ev: Event) => void} o.onBlock   a move of mine on the strip was tapped
 */
export function createStrip({ me, name, tips, onCell, onBlock }) {
  let now = null; // what is on it: { before, steps, m: moment, live }
  const who = (seat) => (seat === me ? { me: true } : { name: name(seat) });
  const cardOfMove = (seat, m, k) => moveCard(now.before.teams[seat][m], k, who(seat), name(1 - me));

  const heads = each(BEATS, (i) => el('span', {}, String(i + 1)));
  const cells = each(BEATS, (i) => el('button', { type: 'button', class: 'eb-cell', 'data-testid': `cell-${i + 1}`, 'aria-label': `Beat ${i + 1}`, onclick: () => onCell(i + 1) }));
  const bricks = each(BEATS, () => el('i', { class: 'eb-brick' }));
  const sums = each(BEATS, (i) => tips.set(el('button', { type: 'button', class: 'eb-sum', 'data-testid': `hit-${i + 1}` }), () => sumCard(i + 1)));
  const plan = el('div', { class: 'eb-plan' }), lanes = [0, 1].map((seat) => el('div', { class: `eb-lane ${seat === me ? 'is-mine' : 'is-theirs'}`, 'data-testid': `lane-${seat}` }));
  const ghost = el('div', { class: 'eb-ghost', hidden: true }), needle = el('div', { class: 'eb-needle', hidden: true, 'aria-hidden': 'true' });
  const edge = tips.set(el('button', { type: 'button', class: 'eb-edge', 'data-testid': 'edge', 'aria-label': 'Next round' }), () => (now ? onwardCard(now.onward, enemyName(now.before.foe)) : null));
  lanes[me].append(...cells, ghost);
  const label = (seat) => el('span', { class: 'eb-lanename' }, seat === me ? 'You' : name(seat));
  const field = el('div', { class: 'eb-field' }, el('div', { class: 'eb-heads', 'aria-hidden': 'true' }, heads), plan, el('div', { class: 'eb-bricks', 'aria-hidden': 'true' }, bricks), el('div', { class: 'eb-sums' }, sums), lanes[1 - me], lanes[me], needle);
  for (const seat of [0, 1]) lanes[seat].prepend(label(seat));
  const node = el('section', { class: 'eb-strip', 'data-testid': 'strip', 'aria-label': 'The eight beats' }, el('i', { class: 'eb-roller' }), el('div', { class: 'eb-paper' }, field, edge), el('i', { class: 'eb-roller' }));

  // ---------------------------------------------------------------- what the pieces on it say

  function sumCard(b) {
    const { before, m } = now, hit = m.hits[b];
    if (hit) return hitCard(b, hit.steps, before.foe, (seat, i) => ({ mon: before.teams[seat][i], whose: seat === me ? '' : name(seat) }));
    if (m.grown[b]) return { title: `Beat ${b}: no hit`, lines: [`The next attack of ${enemyName(before.foe)} does ${m.grown[b]} more.`] };
    return null;
  }

  // ---------------------------------------------------------------- the enemy's plan

  const tokens = new Map(); // number of the attack -> its parts
  function token(i) {
    const parts = { sign: el('span', { class: 'eb-attack__sign' }), n: el('b'), note: el('span', { class: 'eb-attack__note' }) };
    parts.node = el('button', { type: 'button', class: 'eb-attack', 'data-testid': `attack-${i}` }, el('span', { class: 'eb-attack__main' }, parts.sign, parts.n), parts.note);
    parts.print = el('i', { class: 'eb-print', hidden: true, html: SIGNS.push }); // where it was before it was pushed
    tips.set(parts.node, () => {
      const a = now?.m.attacks[i];
      return a && attackCard({ ...a, n: parts.total, alone: parts.alone, state: a.state, by: parts.by }, enemyName(now.before.foe));
    });
    plan.append(parts.print, parts.node);
    tokens.set(i, parts);
    return parts;
  }

  function drawPlan() {
    const { m, before, live } = now, groups = new Map();
    for (const a of m.attacks) { const key = `${a.at}/${a.state === 'lost' || a.state === 'beat' ? a.i : ''}`; groups.set(key, [...(groups.get(key) ?? []), a]); }
    const coming = m.attacks.filter((a) => a.state === 'waiting' && a.at > m.beat).map((a) => a.at), next = coming.length ? Math.min(...coming) : 0;
    for (const [i, parts] of tokens) if (!m.attacks[i]) { parts.node.remove(); parts.print.remove(); tokens.delete(i); }
    for (const group of groups.values()) group.forEach((a, place) => {
      const t = tokens.get(a.i) ?? token(a.i), strike = a.state === 'struck' || a.state === 'stopped' ? m.strikes[a.b] : null, off = a.state === 'lost' || a.state === 'beat';
      const cond = group.find((x) => x.need > 0 || x.beat > 0), over = a.at > BEATS;
      t.total = strike ? strike.n : off ? a.full : group.reduce((sum, x) => sum + x.n, 0) + (a.at === next ? m.fuse : 0);
      t.alone = group.length === 1;
      t.by = strike?.wall ? `The wall of ${monsterName(before.teams[strike.wall[0]][strike.wall[1]])}` : '';
      t.node.style.setProperty('--at', Math.min(a.at, BEATS + 1));
      t.node.dataset.state = a.state; t.node.dataset.over = over ? '1' : ''; t.node.dataset.under = place ? '1' : ''; // several at once: the first one speaks for all
      t.node.tabIndex = place || over ? -1 : 0;
      const face = strike?.wall ? 'shield' : 'sword', small = off ? 'off' : over || (strike && !live) ? '' : cond ? `${cond.need || cond.beat}` : '';
      if (t.face !== face) { t.face = face; render(t.sign, sign(face)); }
      t.n.textContent = String(t.total);
      const kind = off ? 'off' : cond?.need > 0 ? 'need' : cond ? 'beat' : '', key = `${kind}/${small}`;
      if (t.key !== key) { t.key = key; render(t.note, small && kind !== 'off' && sign(kind === 'need' ? 'crack' : 'target'), small); t.note.dataset.kind = small ? kind : ''; }
      t.node.setAttribute('aria-label', attackCard({ ...a, n: t.total, state: a.state, by: t.by }, enemyName(before.foe)).lines.join(' '));
      const moved = a.from !== a.at && a.from <= BEATS;
      t.print.hidden = !moved;
      if (moved) t.print.style.setProperty('--at', a.from);
    });
    each(BEATS, (i) => {
      const b = i + 1, wall = m.walls.filter((w) => b >= w.from && b <= (w.used || w.to)), up = wall.length > 0;
      bricks[i].dataset.up = up ? '1' : ''; bricks[i].dataset.used = wall.some((w) => w.used === b) ? '1' : '';
      bricks[i].dataset.seat = up ? String(wall[0].seat) : ''; bricks[i].classList.toggle('is-mine', up && wall[0].seat === me);
    });
    node.dataset.live = live ? '1' : '';
  }

  // ---------------------------------------------------------------- what lands on each beat

  function drawSums() {
    const { m, before, e } = now;
    each(BEATS, (i) => {
      const b = i + 1, hit = m.hits[b], grown = m.grown[b], soon = m.coming.filter((x) => x.at === b).reduce((sum, x) => sum + x.n, 0), node = sums[i];
      const note = hit ? hit.how.filter((h) => h !== 'tock' || hit.how.length === 1).map((h) => NOTES[h](hit, e)).at(-1) ?? '' : '';
      const key = hit ? `${hit.n}/${note}/${hit.seats}` : grown ? `+${grown}` : soon ? `~${soon}` : '';
      if (node.dataset.key === key) return;
      node.dataset.key = key;
      node.dataset.kind = hit ? (hit.seats > 1 ? 'both' : 'one') : grown ? 'grown' : soon ? 'soon' : '';
      node.classList.toggle('is-less', !!hit && hit.n < hit.raw);
      render(node, hit ? [note && el('small', {}, note), el('b', {}, String(hit.n))] : grown ? [el('b', {}, `+${grown}`), sign('sword')] : soon ? [el('b', {}, String(soon))] : null);
      node.tabIndex = hit || grown ? 0 : -1;
      if (hit) node.setAttribute('aria-label', `Beat ${b}: ${hit.n} damage to ${enemyName(before.foe)}`); else if (grown) node.setAttribute('aria-label', `Beat ${b}: no hit, the next attack does ${grown} more`); else node.setAttribute('aria-label', `Beat ${b}: nothing`);
    });
  }

  // ---------------------------------------------------------------- the two rows

  const blocks = [new Map(), new Map()]; // `${m}.${k}` -> its parts
  function block(seat, m, k) {
    const mon = now.before.teams[seat][m], mv = moveOf(mon, k), parts = { n: el('b'), more: el('small'), deed: el('span', { class: 'eb-block__deed', 'aria-hidden': 'true' }) };
    const { signs } = promise(mon, k);
    parts.signs = el('span', { class: 'eb-block__signs' }, signs.map(([s, text]) => el('span', {}, sign(s), text)));
    parts.node = el('button', { type: 'button', class: `eb-block ${seat === me ? 'is-mine' : 'is-theirs'}`, 'data-testid': `block-${seat}-${m}`, 'data-k': k, 'data-quiet': mv.dmg || mv.late ? '' : '1', onclick: (ev) => { if (seat === me) onBlock(m, ev); } },
      el('span', { class: 'eb-block__body' }, monster(mon.id, mon.evolved, { face: true }), el('span', { class: 'eb-block__name' }, mv.name), parts.deed), el('span', { class: 'eb-stamp' }, parts.n, parts.more, parts.signs));
    tips.set(parts.node, () => (now ? cardOfMove(seat, m, k) : null));
    lanes[seat].append(parts.node);
    return parts;
  }

  function drawRows() {
    const { before, m, live } = now;
    for (const seat of [0, 1]) {
      const team = before.teams[seat], row = before.rows[seat], keys = new Set(row.map((x) => `${team[x.m].id}.${x.k}`));
      for (const [key, parts] of blocks[seat]) if (!keys.has(key)) { parts.node.remove(); blocks[seat].delete(key); }
      for (const { m: i, k, at } of row) {
        const key = `${team[i].id}.${k}`, mon = team[i], len = lengthOf(mon, k);
        let parts = blocks[seat].get(key);
        if (!parts) blocks[seat].set(key, parts = block(seat, i, k));
        const did = m.acted[seat].get(i), { mv } = promise(mon, k), strikes = mv.dmg || mv.late, more = did?.plus.reduce((sum, p) => sum + p[1], 0) ?? 0;
        parts.node.style.setProperty('--at', at); parts.node.style.setProperty('--len', len);
        parts.node.dataset.len = len;
        parts.n.textContent = !strikes ? '' : did ? String(did.n) : mv.late ? String(mv.late * at) : mv.times ? `${mv.dmg}×${mv.times}` : String(mv.dmg);
        parts.more.textContent = more ? `+${more}` : '';
        parts.node.dataset.acted = did ? '1' : '';
        parts.node.dataset.idle = m.won && !did ? '1' : ''; // the enemy fell before it came to that
        parts.node.tabIndex = live ? 0 : -1;
        parts.node.setAttribute('aria-label', `${mv.name}, beat ${at}${did && strikes ? `, ${did.n} damage` : ''}${seat === me && live ? '. Take back' : ''}`);
      }
    }
  }

  // ---------------------------------------------------------------- what goes on into the next round

  function drawEdge() {
    const { m, before } = now, done = m.beat >= BEATS || now.live;
    const go = { attacks: m.attacks.filter((a) => a.state === 'waiting' && a.at > BEATS), walls: m.walls.filter((w) => !w.used && w.to > BEATS), later: now.later, stoke: done ? m.stoke : [0, 0], fuse: done && ENEMY_FUSE(before.foe) ? m.fuse : 0 };
    if (m.won) { go.attacks = []; go.walls = []; go.later = []; go.stoke = [0, 0]; go.fuse = 0; }
    now.onward = go;
    const list = [...go.attacks.map((a) => ['sword', a.n]), ...(go.walls.length ? [['wall', '']] : []), ...(go.later.length ? [['next', go.later.reduce((n, x) => n + x.n, 0)]] : []), ...go.stoke.filter((n) => n).map((n) => ['flame', `+${n}`]), ...(go.fuse ? [['sword', `+${go.fuse}`]] : [])];
    const key = JSON.stringify(list);
    if (edge.dataset.key === key) return;
    edge.dataset.key = key;
    edge.dataset.some = list.length ? '1' : '';
    edge.tabIndex = list.length ? 0 : -1;
    render(edge, list.length ? list.slice(0, 4).map(([s, text]) => el('span', {}, sign(s), text === '' ? null : el('b', {}, String(text)))) : null);
  }
  let ENEMY_FUSE = () => false;

  return {
    node, field, needle, cells,
    /**
     * @param {object} before   what the round begins with, see moment.js
     * @param {object[]} steps
     * @param {object} [o]
     * @param {number} [o.n]        how many of the steps have happened, all if left out
     * @param {boolean} [o.live]    moves can be laid
     * @param {object[]} [o.later]  hits that go on into the next round
     * @param {object} o.enemy      the enemy's entry in the roster
     */
    draw(before, steps, { n = steps.length, live = false, later = [], enemy }) {
      ENEMY_FUSE = () => !!enemy.fuse;
      now = { before, steps, live, later: n === steps.length ? later : [], e: enemy, m: moment(before, steps, n), onward: null };
      drawPlan(); drawSums(); drawRows(); drawEdge();
      return now.m;
    },
    /** Shows where the move in my hand would lie. `at` 0: nowhere. */
    aim({ len = 0, at = 0, mv = null }) {
      node.dataset.aim = len ? '1' : '';
      cells.forEach((c, i) => { c.dataset.ok = len && i + 1 >= len ? '1' : ''; c.tabIndex = len ? 0 : -1; });
      ghost.hidden = !at;
      if (at) { ghost.style.setProperty('--at', at); ghost.style.setProperty('--len', len); ghost.textContent = mv.name; }
    },
    /** The beat under a point of the screen, 0 if that is not on the strip. `slack` is how far above and below still counts. */
    beatAt(x, y, slack = 0) {
      const r = field.getBoundingClientRect(), lane = lanes[me].getBoundingClientRect(), first = cells[0].getBoundingClientRect(), last = cells[BEATS - 1].getBoundingClientRect();
      if (y < r.top - slack || y > lane.bottom + slack || x < first.left - slack || x > last.right + slack) return 0;
      return Math.max(1, Math.min(BEATS, Math.floor((x - first.left) / ((last.right - first.left) / BEATS)) + 1));
    },
    column: () => cells[1].getBoundingClientRect().left - cells[0].getBoundingClientRect().left,
    blockOf: (seat, m) => { const mon = now.before.teams[seat][m]; return blocks[seat].get(`${mon.id}.0`) ?? blocks[seat].get(`${mon.id}.1`) ?? null; },
    sumOf: (b) => sums[b - 1],
    brickOf: (b) => bricks[b - 1],
    /** The tokens of what arrives on a beat. */
    attacksOn: (b) => (now ? now.m.attacks.filter((a) => a.at === b || a.b === b).map((a) => tokens.get(a.i)?.node).filter(Boolean) : []),
    get moment() { return now?.m ?? null; },
    names() { for (const seat of [0, 1]) lanes[seat].querySelector('.eb-lanename').textContent = seat === me ? 'You' : name(seat); },
  };
}
