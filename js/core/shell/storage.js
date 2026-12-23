// Browser storage that never throws on access. With storage blocked everything still works until the page is closed.
function open(name) {
  try {
    const store = window[name];
    store.getItem('mp:probe');
    return store;
  } catch {
    const map = new Map();
    return { getItem: (k) => map.get(k) ?? null, setItem: (k, v) => { map.set(k, String(v)); }, removeItem: (k) => { map.delete(k); } };
  }
}

export const local = open('localStorage'); // this browser
export const tab = open('sessionStorage'); // this tab, survives a refresh
