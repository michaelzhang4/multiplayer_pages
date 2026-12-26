// Lazy wrapper around core/sound.js, so the shell starts without it.
let sound = null;
const ready = import('../sound.js').then((m) => { sound = m.sound; return sound; }, () => null);

let answers = 0; // how often somebody said what is to be heard
/** Without a name nothing is heard, not even the click below: for a move that is not allowed, where you see it anyway. */
export const play = (name) => { answers++; if (name) try { sound?.play(name); } catch (err) { console.warn('sound', err); } };
export const isMuted = () => !!sound?.muted;
export const setMuted = (on) => { sound?.setMuted(on); };
/** Is this page in a room? If not, an iPhone gets its speaker back. At once, because it wants to see the press that starts the audio. */
export const soundIn = (room) => { if (sound) sound.setRoom?.(room); else ready.then((s) => s?.setRoom?.(room)); };
export const whenSoundReady = (fn) => ready.then((s) => { if (s) fn(s); });

// Every button on the site, in every game, answers with the same quiet click. If it causes a sound of its own right away, that one is enough.
document.addEventListener('click', (e) => {
  const button = e.target.closest?.('button, [role="button"], a[href], summary, select');
  if (!button || button.getAttribute('aria-disabled') === 'true') return;
  const before = answers;
  setTimeout(() => { if (answers === before) play('click'); }, 25);
}, true);
