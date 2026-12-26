// The games as they are, with their bots, in a real room in virtual time: from Start to the end, and with somebody who leaves in the middle.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import { createRng } from '../../js/core/rng.js';
import { GAMES } from '../../js/games/registry.js';
import { discord, memoryStorage, world } from './world.mjs';

const withBots = GAMES.filter((g) => g.bots), defs = new Map(await Promise.all(withBots.map(async (g) => [g.id, (await g.load()).default])));

/** What only people do, or their pages: say that the game is on the screen, answer the questions of a race, and go on after a round. */
const OWN = {
  lanterns: (s) => (s.phase === 'ready' ? !s.ready && { type: 'ready' } : s.asked !== null && { type: 'seen', id: s.asked }),
  metals: (s) => s.tally && !s.over && { type: 'next', n: s.last.n },
  seven: (s) => s.phase === 'pause' && { type: 'next', n: s.last.n },
};

/** A room with this game only. Otherwise its people think like its bots, only a little slower. */
async function room(t, { id, players = [2, 2] }, names) {
  const def = defs.get(id), brain = (await def.bot()).default, w = world(), errors = t.mock.method(console, 'error', () => {});
  w.come = (name) => {
    const p = w.open(name, { storage: memoryStorage(), wanted: name === 'Ana' ? 0 : 1, gameIds: [id], seatsOf: () => players, hasBots: () => true, loadGame: async () => def });
    p.onUpdate = (state) => {
      const { match: m, seat } = p.session, thought = p.thought = {};
      if (!m || m.over || seat === null) return;
      const now = p.session.now(), own = OWN[id]?.(state);
      const plan = own ? { action: own, after: 0 } : brain(structuredClone(state), seat, { random: createRng(`${name}-${w.time}`).next, options: m.options, now, since: now });
      if (plan) w.plan(plan.after + 300, () => { if (p.open && p.thought === thought) p.session.dispatch(plan.action); });
    };
    return p;
  };
  w.all = [];
  for (const name of names) { w.all.push(w.come(name)); await w.run(3000); }
  w.fine = () => { assert.deepEqual(errors.mock.calls.map((c) => c.arguments.map(String).join(' ')), []); assert.equal(discord(w.pages), ''); };
  return w;
}

test('a game can be played with bots if and only if it brings one', async () => {
  for (const { id, bots } of GAMES) assert.equal(fs.existsSync(new URL(`../../js/games/${id}/bot.js`, import.meta.url)), bots === true, id);
  for (const { id } of withBots) assert.equal(typeof (await defs.get(id).bot()).default, 'function', id);
  assert.deepEqual(GAMES.filter((g) => g.bots && !g.debug).map((g) => g.id).sort(), ['caravan', 'lanterns', 'metals', 'monsters', 'seven'], 'never as a partner');
});

for (const game of withBots) {
  const [, most] = game.players ?? [2, 2];
  test(`${game.name}: one person against ${most - 1} of them, from Start to the end`, async (t) => {
    const w = await room(t, game, ['Ana']), [ana] = w.all;
    ana.session.setBots(game.id, most - 1); ana.session.start(); await w.run(1000);
    assert.deepEqual(ana.session.players.map((x) => x.bot === true), [false, ...Array(most - 1).fill(true)]);
    await w.until(() => ana.session.match?.over, 3 * 3_600_000);
    assert.equal(ana.session.match?.over, true, JSON.stringify(ana.state).slice(0, 300));
    w.fine();
  });
  if (most > 2) test(`${game.name}: two people and two of them. Whoever runs the room leaves for good, and the other one plays it to the end`, async (t) => {
    const w = await room(t, game, ['Ana', 'Ben']), host = w.all.find((p) => p.session.isHost), other = w.all.find((p) => p !== host);
    host.session.setBots(game.id, 2); host.session.start(); await w.run(20_000);
    assert.equal(other.session.players.length, 4);
    host.session.leave(); await w.run(3000);
    await w.until(() => other.session.match?.over, 3 * 3_600_000);
    assert.equal(other.session.match?.over, true, JSON.stringify(other.state).slice(0, 300));
    w.fine();
  });
}
