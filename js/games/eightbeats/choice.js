// Between the fights: what every piece has done, one of three things for each of us, the camp, and the end.
import { el, render } from '../../core/dom.js';
import { RELIC_ART, SIGNS, monster } from './art.js';
import { lengthOf, moveOf } from './beats.js';
import { REST, foeAt } from './logic.js';
import { promise } from './moment.js';
import { EVOLVED_BIG, isRelic, nameOf } from './roster.js';
import { enemyName, evolveCard, monsterCard, monsterName, relicCard, shortOf, tallyText } from './words.js';

const sign = (name) => el('i', { class: 'eb-ic', html: SIGNS[name] });
const art = (html) => el('span', { class: 'eb-mon', html, 'aria-hidden': 'true' });
const fresh = (id, evolved = false) => ({ id, evolved, tired: false });

export function createChoice({ tips, me, name, onPick }) {
  const other = 1 - me, title = el('h2', { 'data-testid': 'choice-title' }), done = el('div', { class: 'eb-done-list', 'data-testid': 'tally' });
  const mine = el('div', { class: 'eb-offers', role: 'group' }), theirs = el('div', { class: 'eb-chips' }), mineName = el('h3', {}, 'Your pick'), theirsName = el('h3');
  const picks = el('div', { class: 'eb-picks' }, mineName, mine, el('div', { class: 'eb-theirs', 'data-testid': 'partner-offers' }, theirsName, theirs));
  const node = el('section', { class: 'eb-choice', 'data-testid': 'choice' }, title, done, picks);
  let key = '', buttons = [], chips = [];

  // ---------------------------------------------------------------- what every piece has done in the fight

  function tile(entry, teams) {
    const relic = isRelic(entry.key), seat = relic ? -1 : Number(entry.key[0]), id = relic ? entry.key : entry.key.slice(1), mon = relic ? null : teams[seat].find((m) => m.id === id) ?? fresh(id);
    const title = relic ? relicCard(id).title : monsterName(mon);
    const numbers = [[entry.hit, 'sword'], [entry.stop, 'shield'], [entry.push, 'push']].filter(([n]) => n);
    return tips.set(el('button', { type: 'button', class: `eb-did ${relic ? '' : seat === me ? 'is-mine' : 'is-theirs'}`, 'aria-label': `${title}: ${tallyText(entry)}` }, relic ? art(RELIC_ART[id]) : monster(id, mon.evolved, { face: true }),
      el('span', { class: 'eb-did__n' }, numbers.length ? numbers.map(([n, s]) => el('span', {}, sign(s), el('b', {}, String(n)))) : el('span', {}, el('b', {}, '0')))), () => ({ title, tag: relic ? 'Relic' : name(seat), lines: [`In this fight: ${tallyText(entry)}.`] }));
  }
  function drawDone(s) {
    const { teams } = s.shown, all = [...teams.flatMap((team, seat) => team.map((m) => `${seat}${m.id}`)), ...s.shown.relics.map((r) => r.id)].map((k) => s.tally.find((x) => x.key === k) ?? { key: k, hit: 0, stop: 0, push: 0 });
    const part = (test, label) => { const list = all.filter(test).sort((a, b) => b.hit + b.stop + b.push - a.hit - a.stop - a.push); return list.length ? el('div', { class: 'eb-did-row' }, el('h3', {}, label), el('div', {}, list.map((x) => tile(x, teams)))) : null; };
    render(done, part((x) => x.key.startsWith(String(me)) && !isRelic(x.key), 'You'), part((x) => x.key.startsWith(String(other)) && !isRelic(x.key), name(other)), part((x) => isRelic(x.key), 'Relics'));
  }

  // ---------------------------------------------------------------- what there is to choose from

  const pips = (len) => el('span', { class: 'eb-pips', 'aria-hidden': 'true' }, Array.from({ length: len }, () => el('i')));
  function moveLine(mon, k) {
    const { mv, signs } = promise(mon, k);
    return el('span', { class: 'eb-line' }, el('span', { class: 'eb-line__name' }, mv.name, pips(lengthOf(mon, k))), el('span', { class: 'eb-power' }, (mv.dmg || mv.late) && el('b', {}, mv.late ? `${mv.late}×` : mv.times ? `${mv.dmg}×${mv.times}` : String(mv.dmg)), mv.late && el('small', {}, 'beat'), signs.map(([x, text]) => el('span', { class: 'eb-power__sign' }, sign(x), text))), el('small', { class: 'eb-line__text' }, shortOf(mv)));
  }
  /** One thing to choose: { picture, title, kind, body, card }. */
  function options(s, seat) {
    if (s.phase === 'reward') return s.offers[seat].map(({ kind, id }) => (kind === 'monster'
      ? { picture: () => monster(id, false), face: () => monster(id, false, { face: true }), title: nameOf(id, false), kind: 'Monster', body: () => [0, 1].map((k) => moveLine(fresh(id), k)), card: () => monsterCard(fresh(id), seat === me ? { me: true } : { name: name(other) }, seat === me ? name(other) : 'you') }
      : { picture: () => art(RELIC_ART[id]), face: () => art(RELIC_ART[id]), title: relicCard(id).title, kind: 'Relic', body: () => el('span', { class: 'eb-line__text' }, relicCard(id).lines), card: () => relicCard(id) }));
    return [{ picture: () => art(SIGNS.tent), face: () => art(SIGNS.tent), title: 'Rest', kind: '', body: () => el('span', { class: 'eb-line__text' }, sign('heart'), `${REST} more health`), card: () => ({ title: 'Rest', lines: [`${REST} more health, up to ${s.max}.`] }) },
      ...s.teams[seat].map((mon) => ({ picture: () => monster(mon.id, true), face: () => monster(mon.id, true, { face: true }), title: `${monsterName(mon)} evolves`, kind: '', off: mon.evolved, body: () => el('span', { class: 'eb-line__text' }, `${moveOf(mon, 1).name} takes ${EVOLVED_BIG} beats`), card: () => evolveCard(mon) }))];
  }
  function drawPicks(s) {
    buttons = options(s, me).map((o, i) => tips.set(el('button', { type: 'button', class: 'eb-offer', 'data-testid': `offer-${i}`, 'data-kind': o.kind, 'aria-disabled': o.off ? 'true' : null, onclick: () => { if (!o.off) onPick(i); } }, o.picture(), el('span', { class: 'eb-offer__title' }, el('b', {}, o.title), o.kind && el('small', {}, o.kind)), el('span', { class: 'eb-offer__body' }, o.body()), sign('tick')), o.card));
    chips = options(s, other).map((o) => tips.set(el('button', { type: 'button', class: 'eb-chip', 'aria-label': o.title }, o.face(), el('span', {}, o.title), sign('tick')), o.card));
    render(mine, buttons); render(theirs, chips);
    mine.style.setProperty('--n', buttons.length);
  }

  return {
    node,
    draw(s) {
      const next = `${s.phase}/${s.r}`;
      theirsName.textContent = `${name(other)}'s pick`;
      if (next !== key) {
        key = next;
        node.dataset.phase = s.phase;
        title.textContent = s.phase === 'camp' ? 'Camp' : s.phase === 'over' ? 'The last fight' : `${enemyName(s.shown?.foe ?? foeAt(s, 0))} is beaten`;
        done.hidden = s.phase === 'camp' || !s.shown;
        if (!done.hidden) drawDone(s);
        picks.hidden = s.phase === 'over';
        if (!picks.hidden) drawPicks(s);
      }
      if (picks.hidden) return;
      buttons.forEach((b, i) => b.setAttribute('aria-pressed', String(s.picks[me] === i)));
      chips.forEach((c, i) => { c.dataset.picked = s.picks[other] === i ? '1' : ''; });
    },
  };
}
