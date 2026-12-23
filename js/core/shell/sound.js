// Lazy wrapper around core/sound.js, so the shell starts without it.
let sound = null;
const ready = import('../sound.js').then((m) => { sound = m.sound; return sound; }, () => null);

export const play = (name) => { try { sound?.play(name); } catch (err) { console.warn('sound', err); } };
export const isMuted = () => !!sound?.muted;
export const setMuted = (on) => { sound?.setMuted(on); };
export const whenSoundReady = (fn) => ready.then((s) => { if (s) fn(s); });
