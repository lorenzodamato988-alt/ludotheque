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
  ['playstation 2', 58], ['ps2', 58], ['ps vita', 62], ['playstation vita', 62], ['psp', 61], ['playstation', 57],
  ['ps1', 57], ['xbox 360', 33], ['xbox', 32], ['neo geo', 142], ['atari 2600', 26], ['jaguar', 27],
];
const NOT_COVERED = ['playstation 3', 'playstation 4', 'playstation 5', 'ps3', 'ps4', 'ps5', 'xbox one', 'xbox series', 'switch', 'steam deck', 'pc'];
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
  if (!r.ok || d.error) throw new Error(d.error || 'Le relais ne répond pas.');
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
      const score = h => (h.names.some(n => sameWords(title, n)) ? 1000 : 0);
      return d.hits.sort((a, b) => score(b) - score(a));
    }
  }
  return [];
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

export async function lookupBarcode(code) {
  try {
    return await relayJson('/upc?code=' + encodeURIComponent(code));
  } catch (e) {
    toast(e.message);
    return { title: '', image: '' };
  }
}
