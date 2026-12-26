// How long things take on the screen, in ms: the view shows them so, and a bot waits until they are over.

/** So long the next thing waits after each one, if it belongs to the same event. No click ever waits for this. */
export const HOLD_MS = { new: 440, extra: 440, chance: 500, saved: 1000, double: 1050, special: 420, kept: 500, give: 560, drop: 440, stay: 340, shuffle: 60, round: 260 };

/** About so long it takes until everything of an event lies in its place. A card is face down for a moment first, but not while a round is dealt. */
export const lasts = ({ type, steps }) => steps.reduce((ms, { k, as }) => ms + (HOLD_MS[as ?? k] ?? 0) + (k === 'card' && type !== 'deal' ? 300 : 0), 100);
