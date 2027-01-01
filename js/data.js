// Données hors ligne : full sets, codes d'étiquette, catalogues (mêmes règles que l'appli Android)
import { norm, codeKey, samePlatform, fixPlatform } from './util.js';

// ---------- Full sets ----------
export const ZONES = [['eu', '🇪🇺 Europe'], ['us', '🇺🇸 USA'], ['jp', '🇯🇵 Japon']];
export const regionOfZone = z => (z === 'us' ? 'NTSC-U' : z === 'jp' ? 'NTSC-J' : 'PAL');

let setsIndex = null;
const setCache = new Map();
let extrasCache = null;

export async function setList() {
  if (!setsIndex) setsIndex = await (await fetch('data/fullsets/index.json')).json();
  return setsIndex;
}

async function extras() {
  if (!extrasCache) {
    try { extrasCache = await (await fetch('data/fullsets/extras.json')).json(); } catch (e) { extrasCache = {}; }
  }
  return extrasCache;
}

/** Un full set complet : { id, platform, label, source, games:[{n,title,price,key,zone}], extras:{eu,us,jp} } */
export async function getSet(id) {
  if (setCache.has(id)) return setCache.get(id);
  const info = (await setList()).find(s => s.id === id);
  if (!info) return null;
  const d = await (await fetch('data/fullsets/' + info.file)).json();
  const ex = (await extras())[id] || {};
  const set = {
    id: d.id, platform: d.platform, label: d.label, source: d.source,
    games: d.games.map(g => ({ n: g.n, title: g.title, price: g.price ?? null, key: norm(g.title), zone: '' })),
    extras: {},
  };
  ZONES.forEach(([z], zi) => {
    set.extras[z] = (ex[z] || []).map((t, i) => ({ n: 100000 * (zi + 1) + i, title: t, price: null, key: norm(t), zone: z }));
  });
  set.totalValue = set.games.reduce((a, g) => a + (g.price || 0), 0);
  setCache.set(id, set);
  return set;
}

export async function setForPlatform(platform) {
  if (!platform) return null;
  const info = (await setList()).find(s => samePlatform(s.platform, platform));
  return info ? getSet(info.id) : null;
}

export const setRef = (set, g) => set.id + '#' + g.n;

const OWNER_PREFIX = /^(peter jackson s|disney s|walt disney s|disney pixar|tom clancy s|sid meier s|james cameron s|clive barker s|american mcgee s|robert ludlum s|dreamworks)\s+/;
const NUMBER = /^([0-9]+|ii|iii|iv|v|vi|vii|viii|ix|x|xi|xii)$/;
const core = k => k.replace(OWNER_PREFIX, '');
const single = arr => (arr.length === 1 ? arr[0] : null);

/** Le jeu du full set qui correspond à ce titre (mêmes étapes et sécurités que l'appli Android). */
export function matchSet(set, title, loose = false) {
  const k = norm(title);
  if (!k) return null;
  const exact = set.games.find(g => g.key === k);
  if (exact) return exact;
  const c = core(k);
  const byCore = single(set.games.filter(g => core(g.key) === c));
  if (byCore) return byCore;
  const words = c.split(' ').filter(Boolean);
  if (words.length < 2) return null;
  const wordsOf = g => core(g.key).split(' ').filter(Boolean);
  const startsWith = (long, short) => short.length >= 2 && long.length > short.length &&
    short.every((w, i) => long[i] === w) && !long.slice(short.length).some(w => NUMBER.test(w));
  const a = single(set.games.filter(g => startsWith(words, wordsOf(g))));
  if (a) return a;
  if (!loose) return null;
  return single(set.games.filter(g => startsWith(wordsOf(g), words)));
}

/** Pour chaque jeu du set (numéro), l'article possédé correspondant. */
export function linkSet(set, items, games) {
  const byRef = new Map();
  const byTitle = new Map();
  items.forEach(it => {
    if (it.setRef && it.setRef.startsWith(set.id + '#')) byRef.set(parseInt(it.setRef.split('#')[1], 10), it);
    else if (!it.setRef && samePlatform(it.platform, set.platform)) byTitle.set(norm(it.title), it);
  });
  const out = new Map();
  (games || set.games).forEach(g => {
    const f = (g.zone ? null : byRef.get(g.n)) || byTitle.get(g.key);
    if (f) out.set(g.n, f);
  });
  return out;
}

// ---------- Codes d'étiquette (85 000 codes, hors ligne) ----------
const FAMILY = /^(DLDOL|DOL|RVL|WUP|HAC|NUS|DMG|CGB|AGB|NTR|TWL|CTR)([A-Z0-9]{3})[A-Z0-9]/;
const family = k => { const m = FAMILY.exec(k); return m ? m[1].replace(/^DL/, '') + m[2] : null; };
const REGION_SUFFIX = /(USA|CAN|JPN|EUR|EEC|FRA|FRG|NOE|FAH|ESP|ITA|UKV|HOL|AUS|SCN|EUU)$/;
const PAL_SUFFIX = /(EUR|EEC|FRA|FRG|NOE|FAH|ESP|ITA|UKV|HOL|AUS|SCN|EUU)$/;
let codesP = null;

export function loadCodes() {
  if (!codesP) {
    codesP = fetch('data/codes.tsv').then(r => r.text()).then(txt => {
      const out = [];
      for (const line of txt.split('\n')) {
        if (!line || line[0] === '#') continue;
        const p = line.replace(/\r$/, '').split('\t');
        if (p.length < 4) continue;
        const k = codeKey(p[0]);
        out.push({ code: p[0], title: p[1], platform: fixPlatform(p[2]), region: p[3], key: k, alt: k.startsWith('DLDOL') ? k.slice(2) : k, fam: family(k) });
      }
      return out;
    }).catch(() => { codesP = null; return []; });
  }
  return codesP;
}

const regionFromSuffix = k => (PAL_SUFFIX.test(k) ? 'PAL' : (k.endsWith('USA') || k.endsWith('CAN')) ? 'NTSC-U' : k.endsWith('JPN') ? 'NTSC-J' : null);

/** Cherche un code (complet, début de code, ou code + région). */
export async function searchCode(typed, max = 30) {
  const raw = codeKey(typed).replace(/^LNA/, '');
  const q = ((raw.startsWith('CTR') || raw.startsWith('KTR')) && !(raw.length >= 8 && (raw[3] === 'P' || raw[3] === 'N')))
    ? raw.slice(0, 3) + 'P' + raw.slice(3) : raw;
  if (q.length < 4) return [];
  const all = await loadCodes();
  const b = q.replace(REGION_SUFFIX, '');
  const bare = b.length >= 4 && b !== q ? b : null;
  const matches = k => k === q || k.startsWith(q) || (bare && k === bare) || (k.length >= 6 && q.startsWith(k) && q.length - k.length <= 4);
  const exact = all.filter(e => e.key === q || e.alt === q);
  const others = all.filter(e => e.key !== q && e.alt !== q && (matches(e.key) || matches(e.alt)));
  let found = exact.concat(others);
  let approx = false;
  if (!found.length) {
    const f = family(q);
    if (!f && bare && bare.length >= 5) {
      const zone = PAL_SUFFIX.test(q) ? 'PAL' : q.endsWith('JPN') ? 'NTSC-J' : 'NTSC-U';
      found = all.filter(e => e.key.startsWith(bare) || e.alt.startsWith(bare)).sort((a, c) => (a.region === zone ? 0 : 1) - (c.region === zone ? 0 : 1));
      approx = found.length > 0;
    } else if (f) {
      const zone = regionFromSuffix(q) || '';
      found = all.filter(e => e.fam === f).sort((a, c) => (zone && a.region === zone ? 0 : 1) - (zone && c.region === zone ? 0 : 1));
      approx = found.length > 0;
    }
  }
  const seen = new Set();
  const res = [];
  for (const e of found) {
    const id = e.title + '|' + e.platform + '|' + e.region;
    if (seen.has(id)) continue;
    seen.add(id);
    res.push({ code: e.code, title: e.title, platform: e.platform, region: e.region, approx });
    if (res.length >= max) break;
  }
  return res;
}

/** Code inconnu : devine la console d'après le début du code (comme dans l'appli Android). */
export async function guessCode(typed) {
  const all = await loadCodes();
  const parts = typed.toUpperCase().trim().replace(/^LNA-/, '').split(/[^A-Z0-9]+/).filter(Boolean);
  const fromSuffix = regionFromSuffix(codeKey(typed));
  if (!parts.length) return { platforms: [], region: fromSuffix || '' };
  const head = parts.length === 1 && parts[0].length > 5 ? parts[0].slice(0, 3) : parts[0];
  const digit = parts[1] && /\d/.test(parts[1][0]) ? parts[1][0] : null;
  const tries = [digit ? head + digit : null, head].filter(h => h && h.length >= 2);
  for (const h of tries) {
    const m = all.filter(e => e.key.startsWith(h) || e.alt.startsWith(h));
    if (!m.length) continue;
    const count = (arr, f) => arr.reduce((acc, e) => acc.set(f(e), (acc.get(f(e)) || 0) + 1), new Map());
    const platforms = [...count(m, e => e.platform).entries()].sort((a, b) => b[1] - a[1]).map(x => x[0]);
    const top = [...count(m, e => e.region).entries()].sort((a, b) => b[1] - a[1])[0];
    return { platforms, region: fromSuffix || (top && top[1] >= m.length * 0.9 ? top[0] : '') };
  }
  if (head === 'HAC') return { platforms: ['Nintendo Switch'], region: fromSuffix || '' };
  return { platforms: [], region: fromSuffix || '' };
}

// ---------- Catalogues : consoles et accessoires officiels ----------
let catalogP = null;
export function catalog() {
  if (!catalogP) {
    catalogP = fetch('data/catalog.json').then(r => r.json()).then(c => {
      c.accessories.forEach(a => { try { a.re = new RegExp(a.pattern); } catch (e) { a.re = /(?!)/; } });
      return c;
    });
  }
  return catalogP;
}

/** Accessoire officiel d'après la référence de l'étiquette (le code le plus précis gagne). */
export async function identifyAccessory(ref) {
  // Même préparation que l'appli Android : majuscules, sans espaces, tiret normal
  const k = String(ref || '').toUpperCase().replace(/ /g, '').replace(/–/g, '-').trim();
  if (k.length < 4) return null;
  const c = await catalog();
  let best = null, len = 0;
  for (const a of c.accessories) {
    const m = a.re.exec(k);
    if (m && m[0].length > len) { best = a; len = m[0].length; }
  }
  return best;
}

/** Consoles proposées dans les fiches (toutes celles que l'appli connaît). */
export async function allPlatforms() {
  const c = await catalog();
  const sets = await setList();
  const common = ['PlayStation 5', 'PlayStation 4', 'PlayStation 3', 'PlayStation 2', 'PS Vita', 'PSP', 'PlayStation',
    'Nintendo Switch', 'Wii U', 'Wii', 'Nintendo 3DS', 'Nintendo DS', 'Game Boy Advance', 'Game Boy Color', 'Game Boy',
    'GameCube', 'Nintendo 64', 'SNES', 'NES', 'Xbox Series S/X', 'Xbox One', 'Xbox 360', 'Xbox', 'Mega Drive', 'Dreamcast', 'SEGA Saturn', 'PC'];
  const set = new Set(common);
  c.consoles.forEach(x => set.add(x.platform));
  c.accessories.forEach(x => set.add(x.platform));
  sets.forEach(x => set.add(x.platform));
  return [...set].filter(Boolean);
}
