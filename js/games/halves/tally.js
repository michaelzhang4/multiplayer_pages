// What every half contributed to a fight. A head: how often it reacted and the health it lost. A body: the health its blows took, and what
// its reactions did. A chick's blows belong to the body that sent it. Counted from the steps, so it says what everybody saw.
const head = () => ({ n: 0, lost: 0 });
const body = () => ({ hit: 0, dmg: 0, chicks: 0, atk: 0, hp: 0, less: 0, guard: 0, drag: 0, woke: 0 });
export const DEEDS = Object.keys(body());

/** For two lines, one entry for each half, in the order in which they stood at the beginning. */
export const newTally = (ours, theirs) => [ours, theirs].map((line) => ({ heads: line.map(head), bodies: line.map(body) }));

/** The same tally with the steps of one part added. `from`: the lines that part began with. */
export function count(tally, from, steps) {
  const next = tally.map((side) => ({ heads: side.heads.map((x) => ({ ...x })), bodies: side.bodies.map((x) => ({ ...x })) }));
  const hp = new Map(), heads = new Map(), bodies = new Map(); // by animal
  from.forEach((line, s) => line.forEach((x) => { hp.set(x.u, x.hp); if (x.hi !== undefined) heads.set(x.u, next[s].heads[x.hi]); if (x.bi !== undefined) bodies.set(x.u, next[s].bodies[x.bi]); }));
  let actor = null; // whose reaction this is, or null during a clash
  for (const e of steps) {
    const did = actor === null ? null : bodies.get(actor);
    if (e.t === 'clash') actor = null;
    else if (e.t === 'react') { actor = e.u; const h = heads.get(e.u), by = e.why === 'nudge' ? bodies.get(e.by) : null; if (h) h.n++; if (by) by.woke++; }
    else if (e.t === 'hit') {
      const lost = (hp.get(e.u) ?? 0) - e.hp, by = bodies.get(e.by), h = heads.get(e.u);
      hp.set(e.u, e.hp);
      if (h) h.lost += lost;
      if (by) by[actor === null ? 'hit' : 'dmg'] += lost;
    } else if (e.t === 'chick') { hp.set(e.u, e.n); if (did) { did.chicks++; bodies.set(e.u, did); } }
    else if (e.t === 'atk') { if (did) did[e.n < 0 ? 'less' : 'atk'] += Math.abs(e.n) * e.us.length; }
    else if (e.t === 'hp') { for (const u of e.us) hp.set(u, (hp.get(u) ?? 0) + e.n); if (did) did.hp += e.n * e.us.length; }
    else if (e.t === 'guard') { if (did) did.guard += e.n; }
    else if (e.t === 'drag') { if (did) did.drag++; }
  }
  return next;
}
