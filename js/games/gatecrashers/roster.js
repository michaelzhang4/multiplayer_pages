// The twelve monsters of Gatecrashers. Their drawings and names come from Monster Match, their abilities belong to this game.
//
// atk, hp   what they bring along. In a crowd they are wild and have more (see WILD in logic.js)
// can       at most one ability, as it is at first and once it has evolved. fight.js and logic.js carry them out:
//   grow   every morning it gains this much attack and health
//   charge every morning the one in front of it gains this much attack and health
//   drum   the one in front of it has this much more attack
//   ox     it hits for as much as it has health
//   split  its strikes also hit this many behind the first
//   howl   when a friend beside it falls, the front friend at the other gate strikes this many times more
//   over   after this many clashes it goes over to the other gate. `dive`: and strikes there at once
//   inn    when somebody joins its row, everybody in it has this much more attack and health until the evening. In the morning as well as in battle
//   heal   after every clash it heals this much, and the front friend at the other gate gets what it does not need
//   boom   when it falls, the front enemy takes this much damage
//   eat    the first time it defeats somebody in a battle it gains this much attack and health, for good
//   hearts it costs this many hearts if it is still standing at the end
export const KINDS = {
  twigator: { atk: 2, hp: 3, can: [{ grow: 2 }, { grow: 3 }] },
  beatkin: { atk: 2, hp: 5, can: [{ drum: 2 }, { drum: 5 }] },
  cinderpaw: { atk: 4, hp: 8, can: [{ hearts: 2 }, { hearts: 2 }] },
  kilnling: { atk: 0, hp: 6, can: [{ ox: 1 }, { ox: 1 }] },
  snaplet: { atk: 2, hp: 5, can: [{ split: 1 }, { split: 2 }] },
  embercrow: { atk: 2, hp: 4, can: [{ howl: 1 }, { howl: 2 }] },
  voltray: { atk: 3, hp: 4, can: [{ over: 2 }, { over: 2, dive: 1 }] },
  snipkin: { atk: 2, hp: 4, can: [{ inn: 1 }, { inn: 2 }] },
  sporling: { atk: 1, hp: 6, can: [{ heal: 3 }, { heal: 5 }] },
  fusling: { atk: 3, hp: 2, can: [{ boom: 4 }, { boom: 8 }] },
  voidling: { atk: 3, hp: 4, can: [{ eat: 2 }, { eat: 4 }] },
  coilbit: { atk: 3, hp: 3, can: [{ charge: 2 }, { charge: 3 }] },
};

export const IDS = Object.keys(KINDS);
export const isKind = (id) => typeof id === 'string' && Object.hasOwn(KINDS, id);
/** What it can do in the form it has now. */
export const abilityOf = ({ id, evolved }) => KINDS[id].can[evolved ? 1 : 0];
