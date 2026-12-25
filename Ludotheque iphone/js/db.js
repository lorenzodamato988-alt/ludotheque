// Stockage sur le téléphone : la collection et les images (IndexedDB), les réglages (localStorage)

const DB_NAME = 'ludotheque';
let dbp = null;

function open() {
  if (dbp) return dbp;
  dbp = new Promise((resolve, reject) => {
    const r = indexedDB.open(DB_NAME, 1);
    r.onupgradeneeded = () => {
      const db = r.result;
      if (!db.objectStoreNames.contains('games')) db.createObjectStore('games', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('images')) db.createObjectStore('images');
      if (!db.objectStoreNames.contains('kv')) db.createObjectStore('kv');
    };
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
  return dbp;
}

async function tx(store, mode, fn) {
  const db = await open();
  return new Promise((resolve, reject) => {
    const t = db.transaction(store, mode);
    const s = t.objectStore(store);
    let out;
    Promise.resolve(fn(s)).then(v => { out = v; });
    t.oncomplete = () => resolve(out);
    t.onerror = () => reject(t.error);
  });
}
const req = r => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });

export const DB = {
  allGames: () => tx('games', 'readonly', s => req(s.getAll())),
  putGame: g => tx('games', 'readwrite', s => { s.put(g); }),
  putGames: list => tx('games', 'readwrite', s => { list.forEach(g => s.put(g)); }),
  deleteGame: id => tx('games', 'readwrite', s => { s.delete(id); }),
  putImage: (id, blob) => tx('images', 'readwrite', s => { s.put(blob, id); }),
  getImage: id => tx('images', 'readonly', s => req(s.get(id))),
  deleteImage: id => tx('images', 'readwrite', s => { s.delete(id); }),
  getKV: k => tx('kv', 'readonly', s => req(s.get(k))),
  setKV: (k, v) => tx('kv', 'readwrite', s => { s.put(v, k); }),
};

/** Demande au navigateur de ne pas effacer les données (important sur iPhone). */
export async function askPersistent() {
  try { if (navigator.storage && navigator.storage.persist) return await navigator.storage.persist(); } catch (e) { /* rien */ }
  return false;
}

export const Settings = {
  get(k, def) {
    try { const v = localStorage.getItem('ludo_' + k); return v === null ? def : JSON.parse(v); } catch (e) { return def; }
  },
  set(k, v) { try { localStorage.setItem('ludo_' + k, JSON.stringify(v)); } catch (e) { /* plein */ } },
};
