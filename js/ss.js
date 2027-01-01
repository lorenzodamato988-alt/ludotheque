// ScreenScraper par le relais Cloudflare (les identifiants restent dans le relais, jamais dans l'appli)
import { norm, toast } from './util.js';
import { Settings } from './db.js';

// Adresse du relais Cloudflare (voir relais/LISEZ-MOI.txt)
export const RELAY = Settings.get('relay', '') || 'https://ludotheque-relais.lorenzo-damato988.workers.dev';
export const relayReady = () => RELAY.startsWith('https://') && !RELAY.includes('REMPLACER');

const SYSTEMS = [
  ['game boy advance', 12], ['game boy color', 10], ['game boy', 9], ['super nintendo', 4], ['snes', 4],
  ['nintendo 64', 14], ['nintendo 3ds', 17], ['3ds', 17], ['nintendo ds', 15], ['gamecube', 13], ['wii u', 18],
  ['wii', 16], ['nes', 3], ['master system', 2], ['game gear', 21], ['sega cd', 20], ['mega-cd', 20], ['mega cd', 20],
  ['32x', 19], ['genesis', 1], ['mega drive', 1], ['megadrive', 1], ['saturn', 22], ['dreamcast', 23],
  ['playstation 3', 59], ['ps3', 59], ['playstation 4', 60], ['ps4', 60], ['playstation 5', 284], ['ps5', 284], ['switch', 225],
  ['commodore 64', 66], ['game & watch', 52], ['playstation 2', 58], ['ps2', 58], ['ps vita', 62], ['playstation vita', 62], ['psp', 61], ['playstation', 57],
  ['ps1', 57], ['xbox 360', 33], ['xbox', 32], ['neo geo', 142], ['atari 2600', 26], ['jaguar', 27],
];
const NOT_COVERED = ['xbox one', 'xbox series', 'switch 2', 'steam deck', 'pc'];
const hasWord = (p, n) => new RegExp('(^|[^a-z0-9])' + n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '($|[^a-z0-9])').test(p);

export function systemFor(platform) {
  const p = (platform || '').toLowerCase().trim();
  if (!p || NOT_COVERED.some(n => hasWord(p, n))) return null;
  const s = SYSTEMS.find(([n]) => hasWord(p, n));
  return s ? s[1] : null;
}

export const IMAGE_TYPES = [
  ['box-2D', '📦 Boîte'], ['box-2D-back', '🔄 Dos'], ['box-3D', '🧊 Boîte 3D'],
  ['support-2D', '💿 Cartouche / disque'], ['ss', '📸 Capture'], ['sstitle', '🎬 Écran titre'],
];

function headers() {
  const user = Settings.get('ss_user', '');
  return user ? { 'X-SS-User': user, 'X-SS-Password': Settings.get('ss_pwd', '') } : {};
}

async function relayJson(path) {
  if (!relayReady()) throw new Error('Le relais ScreenScraper n\'est pas encore installé.');
  let r;
  try { r = await fetch(RELAY + path, { headers: headers() }); } catch (e) { throw new Error('Pas de connexion internet.'); }
  const d = await r.json().catch(() => ({}));
  if (!r.ok || d.error) throw Object.assign(new Error(d.error || 'Le relais ne répond pas.'), { fast: !!d.fast });
  return d;
}

const regionOrder = region => (region.startsWith('NTSC-U') ? ['us', 'wor', 'ss', 'eu', 'fr', 'jp']
  : region.startsWith('NTSC-J') ? ['jp', 'wor', 'ss', 'us', 'eu', 'fr'] : ['fr', 'eu', 'wor', 'ss', 'us', 'jp']);

/** Image d'un type donné dans la meilleure région (adresse du relais, sans mot de passe). */
export function mediaUrl(hit, type, region = '', thumb = false) {
  const pref = regionOrder(region || '');
  const list = hit.medias.filter(m => m.type === type);
  if (!list.length) return null;
  list.sort((a, b) => ((pref.indexOf(a.region) + 1) || 99) - ((pref.indexOf(b.region) + 1) || 99));
  let p = list[0].p;
  if (thumb) { const u = new URL(p); u.searchParams.set('maxwidth', '200'); p = u.toString(); }
  return RELAY + '/media?p=' + encodeURIComponent(p);
}
/** Notice (PDF) du jeu, si ScreenScraper l'a. */
export const manualUrl = (hit, region) => mediaUrl(hit, 'manuel', region);
export const imageTypesOf = hit => IMAGE_TYPES.filter(([t]) => hit.medias.some(m => m.type === t));
export const preferredUrl = (hit, region) => mediaUrl(hit, Settings.get('image_type', 'box-2D'), region) || mediaUrl(hit, 'box-2D', region);

const words = s => norm(s).split(' ').filter(Boolean);
const sameWords = (a, b) => { const w = words(a), c = new Set(words(b)); return w.length > 0 && w.every(x => c.has(x)); };

/** Recherche (toutes les versions trouvées, la plus proche du titre d'abord). */
export async function searchGame(title, platform) {
  const system = systemFor(platform);
  if (platform && !system) return [];
  const clean = title.replace(/[:\-–—!?.,'’()[\]]/g, ' ').replace(/\s+/g, ' ').trim();
  const head = title.split(/\s*[:\-–—]\s+|:/)[0].trim();
  for (const q of [...new Set([clean, head])].filter(x => x.length >= 2)) {
    const d = await relayJson('/search?q=' + encodeURIComponent(q) + (system ? '&system=' + system : ''));
    if (d.hits && d.hits.length) {
      d.hits.forEach(h => { h.genre = cleanGenre(h.genre); });
      const score = h => (h.names.some(n => sameWords(title, n)) ? 1000 : 0);
      return d.hits.sort((a, b) => score(b) - score(a));
    }
  }
  return [];
}

/** « Aventure, Aventure / 3D Temps Réel » → « Aventure / 3D Temps Réel ». */
function cleanGenre(s) {
  const l = (s || '').split(',').map(x => x.trim()).filter(Boolean);
  return l.filter(a => !l.some(b => b !== a && b.startsWith(a + ' /'))).join(', ');
}

/** Le bon jeu, seulement si on est sûr (nom identique, sinon mêmes mots). */
export function sureMatch(hits, title) {
  const k = norm(title);
  const same = hits.filter(h => h.names.some(n => norm(n) === k));
  if (same.length) return same.find(h => h.medias.some(m => m.type === 'box-2D')) || same[0];
  const w = hits.filter(h => h.names.some(n => sameWords(title, n) || sameWords(n, title)));
  return w.length === 1 ? w[0] : null;
}

export async function findHit(title, platform) {
  if (!systemFor(platform)) throw new Error('ScreenScraper ne connaît pas cette console.');
  const hits = await searchGame(title, platform);
  if (!hits.length) throw new Error(`ScreenScraper ne trouve pas « ${title} » sur cette console.`);
  const hit = sureMatch(hits, title);
  if (!hit) throw new Error(`ScreenScraper ne trouve pas « ${title} » avec ce nom exact.`);
  return hit;
}

/** Télécharge une image par le relais et la rend en Blob (rangé ensuite dans le téléphone). */
export async function fetchBlob(url) {
  const r = await fetch(url, { headers: headers() });
  if (!r.ok) {
    const d = await r.json().catch(() => ({}));
    throw new Error(d.error || 'Image indisponible.');
  }
  return r.blob();
}

// ---------- TheGamesDB (consoles récentes surtout), par le relais qui garde la clé ----------
const TGDB = [
  [['playstation 5', 'ps5'], [4980], 'PlayStation 5'], [['playstation 4', 'ps4'], [4919], 'PlayStation 4'], [['playstation 3', 'ps3'], [12], 'PlayStation 3'],
  [['playstation 2', 'ps2'], [11], 'PlayStation 2'], [['ps vita', 'playstation vita'], [39], 'PS Vita'], [['psp'], [13], 'PSP'], [['playstation', 'ps1'], [10], 'PlayStation'],
  [['switch'], [4971, 5021], 'Nintendo Switch'], [['xbox series'], [4981], 'Xbox Series S/X'], [['xbox one'], [4920], 'Xbox One'], [['xbox 360'], [15], 'Xbox 360'], [['xbox'], [14], 'Xbox'],
  [['wii u'], [38], 'Wii U'], [['wii'], [9], 'Wii'], [['3ds'], [4912], 'Nintendo 3DS'], [['nintendo ds'], [8], 'Nintendo DS'], [['game boy advance'], [5], 'Game Boy Advance'],
  [['game boy color'], [41], 'Game Boy Color'], [['game boy'], [4], 'Game Boy'], [['gamecube'], [2], 'GameCube'], [['nintendo 64'], [3], 'Nintendo 64'], [['snes', 'super nintendo'], [6], 'SNES'],
  [['nes'], [7], 'NES'], [['sega cd', 'mega-cd', 'mega cd'], [21], 'SEGA CD'], [['32x'], [33], 'SEGA 32X'], [['genesis', 'mega drive', 'megadrive'], [36, 18], 'Mega Drive'],
  [['dreamcast'], [16], 'Dreamcast'], [['saturn'], [17], 'SEGA Saturn'], [['master system'], [35], 'Master System'], [['game gear'], [20], 'Game Gear'], [['neo geo'], [24], 'Neo Geo'],
  [['atari 2600'], [22], 'Atari 2600'], [['jaguar'], [28], 'Jaguar'], [['commodore 64'], [40], 'Commodore 64'], [['game & watch'], [4950], 'Game & Watch'], [['pc'], [1], 'PC'],
];
const tgdbPlat = platform => { const p = (platform || '').toLowerCase().trim(); return p ? TGDB.find(([w]) => w.some(n => hasWord(p, n))) : null; };
export const canTgdb = platform => !!tgdbPlat(platform);

/** Jeux trouvés sur TheGamesDB : [{ name, year, genre, players, platform, img }] */
export async function tgdbSearch(title, platform) {
  const pl = tgdbPlat(platform);
  if (platform && !pl) return [];
  const d = await relayJson('/tgdb?name=' + encodeURIComponent(title) + (pl ? '&ids=' + pl[1].join(',') : ''));
  return (d.games || []).map(g => ({ ...g, platform: pl ? platform : ((TGDB.find(x => x[1].includes(g.pid)) || [])[2] || '') }));
}
export const tgdbImage = g => (g.img ? RELAY + '/tgdbimg?p=' + encodeURIComponent(g.img) : null);

function tgdbSure(list, title) {
  const k = norm(title);
  let same = list.filter(g => norm(g.name) === k);
  if (!same.length) { same = list.filter(g => sameWords(title, g.name)); if (new Set(same.map(g => norm(g.name))).size !== 1) return null; }
  if (new Set(same.map(g => g.platform)).size !== 1) return null; // rien, ou plusieurs consoles possibles
  return same.find(g => g.img) || same[0];
}
/** La jaquette TheGamesDB si on est sûr du jeu : { blob, info } ou null. */
export async function tgdbCover(title, platform) {
  const g = tgdbSure(await tgdbSearch(title, platform), title);
  if (!g || !g.img) return null;
  return { blob: await fetchBlob(tgdbImage(g)), info: g };
}

/** ScreenScraper d'abord, sinon TheGamesDB : { blob, info } ou null. TheGamesDB complète aussi l'année qui manque. */
export async function findCover(title, platform, region = '') {
  let info = null, blob = null;
  if (systemFor(platform)) {
    try {
      const hit = await findHit(title, platform);
      info = { name: hit.name, year: hit.year, genre: hit.genre, players: hit.players };
      const url = preferredUrl(hit, region);
      if (url) blob = await fetchBlob(url);
    } catch (e) { /* TheGamesDB prend le relais */ }
  }
  if ((!info || !blob || !info.year) && canTgdb(platform)) {
    try {
      const g = tgdbSure(await tgdbSearch(title, platform), title);
      if (g) {
        if (!info) info = { name: g.name, year: g.year, genre: g.genre, players: g.players };
        else ['year', 'genre', 'players'].forEach(k => { if (!info[k]) info[k] = g[k]; });
        if (!blob && g.img) blob = await fetchBlob(tgdbImage(g));
      }
    } catch (e) { /* tant pis */ }
  }
  return info ? { blob, info } : null;
}

/** Nom d'un produit par son code-barres. Lance une erreur (e.fast : trop vite, 6 par minute). */
export const upcRaw = code => relayJson('/upc?code=' + encodeURIComponent(code));
export async function lookupBarcode(code) {
  try {
    return await upcRaw(code);
  } catch (e) {
    toast(e.message);
    return { title: '', image: '' };
  }
}
