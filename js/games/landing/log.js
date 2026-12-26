// The flight log: where we have landed so far. It is kept in this browser alone, so what it says may be old or broken.
import { FLIGHTS } from './flights.js';

const KEY = 'mp.landing.log';

function read() {
  try {
    const log = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(log) ? log.slice(0, 99).filter((id) => typeof id === 'string' && Object.hasOwn(FLIGHTS, id)) : [];
  } catch { return []; } // no storage here, or nothing of ours
}
export const landedAt = (flight) => read().includes(flight);
export function logLanding(flight) {
  const log = read();
  if (!log.includes(flight)) try { localStorage.setItem(KEY, JSON.stringify([...log, flight])); } catch { /* full, or not allowed */ }
}
