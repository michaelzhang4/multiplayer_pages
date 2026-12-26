// Small checks and helpers for JSON values, mostly for what other people's pages send.

export const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
export const isInt = (v) => Number.isSafeInteger(v) && v >= 0;
export const isStr = (v, max = 64) => typeof v === 'string' && v.length <= max;

/** Order-independent structural hash of a JSON value (FNV-1a). Cheap enough to run on every action. */
export function hashState(value) {
  let h = 0x811c9dc5;
  const mix = (s) => { for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193); };
  const walk = (v) => {
    if (Array.isArray(v)) { mix('['); for (const x of v) walk(x === undefined ? null : x); mix(']'); }
    else if (v !== null && typeof v === 'object') {
      mix('{');
      for (const k of Object.keys(v).sort()) if (v[k] !== undefined) { mix(k); mix(':'); walk(v[k]); }
      mix('}');
    } else if (typeof v === 'string') { mix('"'); mix(v); }
    else if (typeof v === 'number') mix(Number.isFinite(v) ? `${v},` : 'null,');
    else mix(`${v},`);
  };
  walk(value);
  return h >>> 0;
}

/** Fill in defaults and drop anything the game did not declare. */
export function normalizeOptions(defs = [], raw = {}) {
  const src = isObj(raw) ? raw : {};
  const out = {};
  for (const d of defs) {
    const v = src[d.key];
    if (d.type === 'toggle') out[d.key] = typeof v === 'boolean' ? v : !!d.default;
    else if (d.type === 'range') {
      const n = typeof v === 'number' && Number.isFinite(v) ? v : d.default;
      const step = d.step ?? 1;
      out[d.key] = Math.min(d.max, Math.max(d.min, d.min + Math.round((n - d.min) / step) * step));
    } else out[d.key] = d.choices?.some((c) => c.value === v) ? v : d.default;
  }
  return out;
}

/** Options of a game that is not loaded: plain values with short names, whatever they mean. */
export function shallowOptions(raw) {
  const out = {};
  if (!isObj(raw)) return out;
  for (const [k, v] of Object.entries(raw).slice(0, 40)) {
    if (k.length > 40 || k === '__proto__') continue;
    if (typeof v === 'boolean' || (typeof v === 'number' && Number.isFinite(v)) || isStr(v, 60)) out[k] = v;
  }
  return out;
}
