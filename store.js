// Almacenamiento local (IndexedDB). Todo queda en este equipo; no hay nube.
const DB = 'lumilibro', VER = 1;
let dbp;
export function db() {
  return dbp || (dbp = new Promise((res, rej) => {
    const r = indexedDB.open(DB, VER);
    r.onupgradeneeded = () => {
      const d = r.result;
      for (const n of ['files', 'lib', 'meta', 'inbox'])
        if (!d.objectStoreNames.contains(n)) d.createObjectStore(n, { keyPath: n === 'inbox' ? 'k' : 'id' });
    };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  }));
}
async function tx(store, mode, fn) {
  const d = await db();
  return new Promise((res, rej) => {
    const t = d.transaction(store, mode);
    const r = fn(t.objectStore(store));
    t.oncomplete = () => res(r && r.result);
    t.onerror = () => rej(t.error);
    t.onabort = () => rej(t.error);
  });
}
export const put = (s, v) => tx(s, 'readwrite', st => st.put(v));
export const get = (s, k) => tx(s, 'readonly', st => st.get(k));
export const all = s => tx(s, 'readonly', st => st.getAll());
export const del = (s, k) => tx(s, 'readwrite', st => st.delete(k));
