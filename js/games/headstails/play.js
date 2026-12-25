// Plays a fight that has already been decided: who woke whom, how strong it became, and why it stopped.
// The stage goes dark and only those who are awake stand in the light, so the length of a chain is what you see first.
import { beatsOf, holdOf, temposOf } from './beats.js';
import { TEAM } from './fight.js';
import { tailSigns } from './signs.js';
import { nowOf, whyStopped } from './words.js';

const EFFECTS = ['hit', 'shield', 'heal'];
/** The sign for what an opponent's tail does. */
const FOE_SIGN = { crocodile: 'pierce', porcupine: 'hit', pangolin: 'shield', gecko: 'heal', lion: 'rage', skunk: 'mute', monkey: 'steal', lyrebird: 'echo', scorpion: 'hit' };

/**
 * @param {object} o
 * @param {object} o.stage  the pieces on the screen, see stage.js
 * @param {(name: string) => void} o.sound
 * @returns {(fight: object) => Promise<void>} resolves when everything has been shown; never, once the pace has been dropped
 */
export function createPlayback({ stage, fx, pace, sound }) {
  const { us, them, beast, animals, strip, rounds } = stage;

  /** Where something comes from: an animal's tail, the opponent, or the clock of the rounds. */
  const source = (by) => (Number.isInteger(by) ? fx.on(animals[by].spot(1, 0.45, 0.3)) : by === 'start' || by === 'end' ? fx.at(rounds.pip, 0.5, 0.8) : fx.at(beast.art, 0.5, 0.8));

  return async function play(fight) {
    const beats = beatsOf(fight.steps), tempos = temposOf(beats), { team } = fight;
    let actor = null, fresh = false, last = 'none', muted = false, damage = 0, reply = null;

    /** What an animal does flies to where it belongs, and its own words now say the number it has really become. */
    function effect(e, sign, node) {
      if (actor === null) return;
      if (fresh) { animals[actor].say(1, nowOf(team[actor], e.n, e.t)); fresh = false; }
      strip.did(sign, e.n);
      fx.travel(fx.at(animals[actor].art(1)), fx.at(node), sign, { duration: 170 });
    }
    function wake({ i, ev, by }) {
      const a = source(by), z = fx.on(animals[i].spot(0, 0.55, 0.3));
      fx.travel(a, z, ev, { along: fx.wire(a, z, ev, 'is-live'), duration: 230 });
      animals[i].wake(ev, pace);
    }
    function answer(e) {
      beast.reveal(e.a, fight.foe.abilities[e.a]);
      if (Number.isInteger(e.by) || e.by === 'start' || e.by === 'end') {
        const a = source(e.by), z = fx.at(beast.art, 0.3, 0.85);
        fx.travel(a, z, e.ev, { along: fx.wire(a, z, e.ev, 'is-live'), duration: 230 });
      }
      beast.act(e.a, pace);
      reply = strip.foe(FOE_SIGN[fight.foe.abilities[e.a]?.tail] ?? 'hit');
    }

    for (let b = 0; b < beats.length; b++) {
      const e = beats[b], next = beats[b + 1];
      pace.tempo = tempos[b];
      switch (e.t) {
        case 'round': rounds.set(e.n); beast.hush(false); stage.dark(); strip.round(e.n); sound('tick'); break;
        case 'chain': stage.dark(); strip.begin(e.by, rounds.now); actor = null; last = 'none'; muted = false; damage = 0; reply = null; break;
        case 'attack': beast.lunge(pace); reply = strip.source(); break;
        case 'wakes': e.list.forEach(wake); break;
        case 'act':
          actor = e.i; fresh = true;
          animals[e.i].act(e.k, e.plus, pace);
          strip.add(e.i, tailSigns(team[e.i].tail)[0], e.k);
          sound(`ding${Math.min(4, e.k)}`);
          if (!EFFECTS.includes(next?.t)) { animals[e.i].say(1, nowOf(team[e.i], null)); fresh = false; } // the Lyrebird has nothing to repeat
          break;
        case 'hit':
          effect(e, 'hit', beast.art);
          them.set({ hp: e.hp, shield: e.shield });
          fx.pop(beast.art, `${e.n}`, 'hit', { big: true, x: 0.32 + 0.18 * (b % 3) });
          if (e.block) fx.pop(them.node, `${e.block} blocked`, 'shield', { x: 0.8 });
          beast.shake(pace);
          damage += e.n; last = 'hit'; sound('hit');
          break;
        case 'hurt':
          fx.travel(fx.at(beast.art, 0.5, 0.8), fx.at(us.node, 0.3), 'hurt', { duration: 170 });
          us.set({ hp: e.hp, shield: e.shield });
          fx.pop(us.node, `−${e.n}`, 'hurt', { x: 0.3, big: true });
          if (e.block) fx.pop(us.node, `${e.block} blocked`, 'shield', { x: 0.68 });
          reply?.add(e.n);
          stage.shake(pace);
          last = 'hurt'; sound('thump');
          break;
        case 'shield': effect(e, 'shield', us.node); us.set({ shield: e.shield }); fx.pop(us.node, `+${e.n}`, 'shield', { x: 0.75 }); last = 'shield'; sound('guard'); break;
        case 'heal': effect(e, 'heal', us.node); us.set({ hp: e.hp }); fx.pop(us.node, `+${e.n}`, 'heal', { x: 0.3 }); last = 'heal'; sound('mend'); break;
        case 'slam': us.set({ shield: 0 }); break;
        case 'foe': answer(e); sound('sting'); break;
        case 'fshield': them.set({ shield: e.shield }); fx.pop(them.node, `+${e.n}`, 'shield', { x: 0.7 }); reply?.add(e.n); sound('guard'); break;
        case 'fheal': them.set({ hp: e.hp }); fx.pop(them.node, `+${e.n}`, 'heal', { x: 0.4 }); reply?.add(e.n); sound('mend'); break;
        case 'rage': beast.rage(e.n); fx.pop(beast.art, `+${e.n}`, 'hurt', { big: true }); reply?.add(e.n); sound('charge'); break;
        case 'rouse': for (let i = 0; i < TEAM; i++) if (!animals[i].acted) fx.pop(animals[i].art(1), `+${e.n}`, 'hit', { y: 0.2 }); break;
        case 'hush': beast.hush(true); sound('toggle'); break;
        case 'mute': muted = true; stage.sleep(); sound('toggle'); break;
        case 'steal':
          us.set({ shield: e.shield }); them.set({ shield: e.fshield });
          fx.travel(fx.at(us.node, 0.7), fx.at(them.node, 0.7), 'shield', { duration: 240 });
          reply?.add(e.n); sound('drain');
          break;
        case 'saved': fx.pop(us.node, 'Up again', 'heal', { big: true }); sound('charge'); break;
        case 'stop':
          if (e.k) strip.end(whyStopped({ k: e.k, muted, last }), damage);
          actor = null;
          break;
        case 'over':
          if (e.won) { beast.fall(pace); sound('cheer'); } else { stage.faint(); sound('lose'); }
          strip.end(e.won ? 'It is beaten' : e.why === 'time' ? 'The last round is over' : 'Your health is used up', damage);
          break;
        default:
      }
      await pace.wait(holdOf(e, next), true);
    }
    pace.tempo = 1;
  };
}
