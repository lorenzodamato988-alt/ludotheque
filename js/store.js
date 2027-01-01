// La collection en mémoire + rangement dans le téléphone
import { DB, Settings } from './db.js';
import { norm, codeKey, KIND_GAME, PART_ABSENT, kindIcon, fixPlatform } from './util.js';

// Prévenus après chaque changement de la collection (trophées…)
const watchers = [];
export const onStoreChange = f => watchers.push(f);
const changed = () => watchers.forEach(f => f());

export const store = {
  games: [],
  async load() {
    this.games = (await DB.allGames()) || [];
    // MAJ 3 : les anciennes fiches « Genesis » passent en « Mega Drive » (enregistré une fois pour toutes)
    const old = this.games.filter(g => g.platform && fixPlatform(g.platform) !== g.platform);
    if (old.length) { old.forEach(g => { g.platform = fixPlatform(g.platform); }); await DB.putGames(old); }
    this.sort();
  },
  sort() { this.games.sort((a, b) => b.addedAt - a.addedAt); },
  byId(id) { return this.games.find(g => g.id === id); },
  async save(g) {
    const i = this.games.findIndex(x => x.id === g.id);
    if (i >= 0) this.games[i] = g; else this.games.unshift(g);
    await DB.putGame(g);
    if (g.barcode && g.title) await rememberBarcode(g.barcode, g.title);
    changed();
  },
  async saveMany(list) {
    if (!list.length) return;
    this.games.push(...list);
    this.sort();
    await DB.putGames(list);
    changed();
  },
  /** MAJ 3 : suppression de plusieurs articles d'un coup. */
  async removeMany(ids) {
    const set = new Set(ids);
    this.games = this.games.filter(g => !set.has(g.id));
    for (const id of set) { await DB.deleteGame(id); await DB.deleteImage(id); dropCover(id); }
    changed();
  },
  async remove(id) {
    this.games = this.games.filter(g => g.id !== id);
    await DB.deleteGame(id);
    await DB.deleteImage(id);
    dropCover(id);
    changed();
  },
};

// ---------- Jaquettes rangées dans le téléphone (jamais d'adresse ScreenScraper stockée) ----------
const urls = new Map();
export const LOCAL = 'idb:';
export const hasLocalCover = g => (g.coverUrl || '').startsWith(LOCAL);

export async function coverSrc(g) {
  if (!g || !g.coverUrl) return null;
  if (g.coverUrl.startsWith('http')) return g.coverUrl;
  if (!hasLocalCover(g)) return null;
  if (urls.has(g.id)) return urls.get(g.id);
  const blob = await DB.getImage(g.id);
  if (!blob) return null;
  const u = URL.createObjectURL(blob);
  urls.set(g.id, u);
  return u;
}
export function dropCover(id) {
  if (urls.has(id)) { URL.revokeObjectURL(urls.get(id)); urls.delete(id); }
}

/** Réduit une image à 1200 px max (assez net, beaucoup plus léger) et la range pour cet article. */
export async function storeCover(g, blob) {
  const small = await shrink(blob, 1200);
  await DB.putImage(g.id, small);
  dropCover(g.id);
  g.coverUrl = LOCAL + g.id;
}

async function shrink(blob, max) {
  try {
    const bmp = await createImageBitmap(blob);
    const r = Math.min(1, max / Math.max(bmp.width, bmp.height));
    if (r === 1 && blob.size < 400000) return blob;
    const c = document.createElement('canvas');
    c.width = Math.round(bmp.width * r); c.height = Math.round(bmp.height * r);
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    return await new Promise(res => c.toBlob(b => res(b || blob), 'image/jpeg', 0.86));
  } catch (e) {
    return blob;
  }
}

/** Remplit les <div data-cover="id"> d'une page avec les jaquettes. */
export function hydrateCovers(root) {
  root.querySelectorAll('[data-cover]').forEach(async el => {
    const g = store.byId(el.dataset.cover);
    const src = await coverSrc(g);
    if (!src) return;
    el.innerHTML = `<img src="${src}" alt="" loading="lazy">`;
    // Vieux lien qui ne répond plus : on remet le dessin plutôt qu'une case vide
    el.firstChild.onerror = () => { el.textContent = kindIcon(g.kind); };
  });
}

// ---------- Mémoires : codes appris, produits scannés ----------
export async function learnedCodes() { return (await DB.getKV('learned_codes')) || []; }
export async function learnCode(e) {
  const list = (await learnedCodes()).filter(x => codeKey(x.code) !== codeKey(e.code));
  list.unshift(e);
  await DB.setKV('learned_codes', list.slice(0, 2000));
}
export async function rememberBarcode(code, title) { await DB.setKV('bc_' + code, title); }
export async function rememberedTitle(code) { return DB.getKV('bc_' + code); }
export async function rememberedProduct(code) { return DB.getKV('bcp_' + code); }
export async function rememberProduct(code, p) { await DB.setKV('bcp_' + code, p); }

// ---------- Doubles (mêmes règles que l'appli Android) ----------
const sameKey = g => (g.setRef ? 'set|' + g.setRef : [g.kind, norm(g.platform), norm(g.title), norm(g.edition)].join('|'));

export function spotted() {
  const groups = new Map();
  store.games.filter(g => !g.wishlist && g.title).forEach(g => {
    const k = sameKey(g);
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(g);
  });
  return [...groups.values()].filter(c => c.length > 1)
    .flatMap(c => c.sort((a, b) => a.addedAt - b.addedAt).slice(1))
    .filter(g => !g.forTrade);
}
export const alreadyOwned = g => store.games.some(x => !x.wishlist && x.id !== g.id && sameKey(x) === sameKey(g));

// ---------- Réglages ----------
export const hidePrices = () => Settings.get('hide_prices', false);
export const isGame = g => (g.kind || KIND_GAME) === KIND_GAME;
export const partOk = s => s && s !== PART_ABSENT;
