// Name, colour and flag of the person at this browser. Preferences only, stored on this device.
import { PALETTE } from '../config.js';
import { env } from './shell/env.js';
import { local } from './shell/storage.js';

const KEY = 'mp:profile';
let profile = null;
const chosen = { color: false, flag: false }; // has this person ever picked one?

export function getProfile() {
  if (profile) return profile;
  let saved = null;
  try { saved = JSON.parse(local.getItem(KEY)); } catch { /* first visit or storage blocked */ }
  const str = (v, fallback) => (typeof v === 'string' ? v : fallback);
  profile = {
    name: str(env.name ?? saved?.name, '').slice(0, 16),
    color: PALETTE.some((c) => c.hex === saved?.color) ? saved.color : PALETTE[0].hex,
    flag: str(saved?.flag, ''),
  };
  chosen.color = profile.color === saved?.color;
  chosen.flag = profile.flag !== '';
  return profile;
}

/** The same for the room: without a colour or flag nobody has picked, any will do. */
export function getWish() {
  const { name, color, flag } = getProfile();
  return { name, color: chosen.color ? color : null, flag: chosen.flag ? flag : null };
}

/** Show the colour and flag the room assigned, unless this person picked their own. Returns true if something changed. */
export function adoptAssigned({ color, flag }) {
  const p = getProfile();
  const next = { ...p, color: chosen.color ? p.color : color, flag: chosen.flag ? p.flag : flag };
  const changed = next.color !== p.color || next.flag !== p.flag;
  profile = next;
  return changed;
}

export function setProfile(patch) {
  getProfile();
  for (const key of ['color', 'flag']) if (key in patch) chosen[key] = true;
  profile = { ...getProfile(), ...patch };
  try { local.setItem(KEY, JSON.stringify(profile)); } catch { /* storage blocked */ }
  return profile;
}
