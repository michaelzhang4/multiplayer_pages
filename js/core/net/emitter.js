/** Minimal event emitter. A throwing listener never breaks the network code or the other listeners. */
export function createEmitter() {
  const map = new Map();
  return {
    on(type, fn) {
      if (!map.has(type)) map.set(type, new Set());
      map.get(type).add(fn);
      return () => map.get(type)?.delete(fn);
    },
    emit(type, value) {
      for (const fn of [...(map.get(type) ?? [])]) {
        try { fn(value); } catch (err) { console.error(err); }
      }
    },
    clear() { map.clear(); },
  };
}
