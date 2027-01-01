// Export / import, compatibles avec l'appli Android (même tableau CSV, même sauvegarde JSON)
import { store, hasLocalCover } from './store.js';
import { Settings } from './db.js';
import {
  newGame, priceValue, priceText, codeKey, norm, conditionFromParts, conditionsFor,
  KIND_GAME, KIND_CONSOLE, KIND_ACCESSORY, KIND_EXTRA, PART_STATES, PART_ABSENT, PART_REPRO,
} from './util.js';

const HEADER = ['Liste', 'Type', 'Titre', 'Console', 'Année', 'Région', 'Couleur / édition', 'État',
  'Boîte', 'Notice', 'Cartouche / disque', 'Prix / cote (€)', 'Référence / code', 'Code-barres', 'Notes',
  'Photo (lien)', 'Genre', 'Joueurs', 'Steelbook', 'À échanger', 'Prix payé (€)'];

const kindRank = k => [KIND_CONSOLE, KIND_ACCESSORY, KIND_EXTRA, KIND_GAME].indexOf(k);

export function exportCsv() {
  const cell = s => '"' + String(s ?? '').replace(/"/g, '""').replace(/\n/g, ' ') + '"';
  const rows = [...store.games].sort((a, b) => (a.wishlist - b.wishlist) || String(a.kind).localeCompare(String(b.kind))
    || a.platform.toLowerCase().localeCompare(b.platform.toLowerCase()) || a.title.toLowerCase().localeCompare(b.title.toLowerCase()))
    .map(g => [
      g.wishlist ? 'Souhait' : 'Collection', g.kind, g.title, g.platform, g.year, g.region,
      g.edition, g.condition, g.boxState, g.manualState, g.mediaState,
      priceValue(g.price) != null ? priceValue(g.price).toFixed(2).replace('.', ',') : '',
      g.model, g.barcode, g.notes,
      (g.coverUrl || '').startsWith('http') ? g.coverUrl : '', // les photos du téléphone ne voyagent pas
      g.genre, g.players, g.steelbook ? 'Oui' : '', g.forTrade ? 'Oui' : '',
      priceValue(g.paid) != null ? priceValue(g.paid).toFixed(2).replace('.', ',') : '',
    ]);
  return '\uFEFF' + [HEADER, ...rows].map(r => r.map(cell).join(';')).join('\r\n');
}

export function exportJson() {
  const games = store.games.map(g => ({ ...g, coverUrl: hasLocalCover(g) ? '' : (g.coverUrl || '') }));
  return JSON.stringify({ app: 'Ludotheque', version: 1, games }, null, 2);
}

/** Envoie un fichier : feuille de partage (iPhone : « Enregistrer dans Fichiers »), sinon téléchargement. */
export async function saveFile(name, text, type) {
  const blob = new Blob([text], { type });
  const file = new File([blob], name, { type });
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file], title: name }); Settings.set('last_backup', Date.now()); return true; } catch (e) { if (e.name === 'AbortError') return false; }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  Settings.set('last_backup', Date.now());
  return true;
}

// ---------- Import ----------
const simple = s => String(s || '').toLowerCase().normalize('NFD').replace(/\p{M}+/gu, '').replace(/[^a-z0-9]+/g, ' ').trim();

const EXACT = {
  title: ['titre', 'nom', 'jeu', 'jeux', 'name', 'title', 'game', 'game title', 'nom du jeu', 'titre du jeu', 'produit', 'article', 'item', 'nom de l article', 'designation'],
  platform: ['console', 'plateforme', 'plate forme', 'platform', 'systeme', 'system', 'machine', 'support', 'console plateforme'],
  kind: ['type', 'categorie', 'category', 'kind', 'genre d article', 'type d article', 'item type'],
  year: ['annee', 'year', 'date de sortie', 'sortie', 'release', 'release year', 'released', 'release date', 'annee de sortie'],
  region: ['region', 'zone', 'pays', 'country', 'version pays'],
  edition: ['couleur', 'edition', 'couleur edition', 'color', 'colour', 'variante', 'variant', 'version', 'coloris'],
  condition: ['etat', 'condition', 'state', 'etat general', 'completude', 'completeness'],
  box: ['boite', 'box', 'etat boite', 'box condition'],
  manual: ['notice', 'manuel', 'manual', 'etat notice', 'manual condition'],
  media: ['cartouche', 'disque', 'cartouche disque', 'cart', 'cartridge', 'disc', 'media', 'etat cartouche', 'etat disque', 'loose'],
  price: ['prix', 'cote', 'valeur', 'price', 'value', 'prix cote', 'montant', 'estimation', 'market value'],
  paid: ['prix paye', 'paye', 'prix d achat', 'prix achat', 'achat', 'purchase price', 'price paid', 'paid'],
  model: ['reference', 'ref', 'code', 'reference code', 'modele', 'model', 'serial', 'code etiquette', 'product code', 'numero de modele', 'model number', 'serie'],
  barcode: ['code barre', 'code barres', 'codebarre', 'codebarres', 'ean', 'ean13', 'upc', 'barcode', 'gtin', 'code ean'],
  photo: ['photo', 'image', 'jaquette', 'cover', 'photo lien', 'image url', 'cover url', 'url image', 'lien photo'],
  notes: ['notes', 'note', 'commentaire', 'commentaires', 'comment', 'comments', 'remarque', 'remarques', 'description', 'infos', 'info', 'observations'],
  list: ['liste', 'list', 'statut', 'status', 'possede', 'owned', 'souhait', 'wishlist', 'collection'],
  genre: ['genre', 'genres', 'style', 'type de jeu', 'categorie de jeu', 'game genre'],
  players: ['joueurs', 'nombre de joueurs', 'nb joueurs', 'nb de joueurs', 'players', 'number of players'],
  steelbook: ['steelbook', 'steel book', 'boitier metal', 'steelbook edition'],
  trade: ['a echanger', 'echange', 'echanger', 'double', 'doubles', 'a vendre', 'for trade', 'trade'],
};
const CONTAINS = [
  ['barcode', ['code barre', 'codebarre', 'ean', 'upc', 'barcode']], ['price', ['prix', 'cote', 'price', 'valeur', 'value']],
  ['photo', ['photo', 'image', 'jaquette', 'cover']], ['box', ['boite', 'box']], ['manual', ['notice', 'manuel', 'manual']],
  ['media', ['cartouche', 'disque', 'cartridge']], ['platform', ['console', 'plateforme', 'platform', 'systeme']],
  ['year', ['annee', 'year', 'sortie', 'release']], ['region', ['region', 'zone']], ['edition', ['couleur', 'edition', 'color']],
  ['condition', ['etat', 'condition']], ['model', ['reference', 'modele', 'model', 'serial']],
  ['notes', ['note', 'comment', 'remarque', 'description']], ['genre', ['genre']], ['players', ['joueur', 'player']],
  ['title', ['titre', 'nom', 'name', 'title', 'jeu', 'game']],
];
function guessField(h0) {
  const h = simple(h0);
  if (!h) return null;
  for (const [f, names] of Object.entries(EXACT)) if (names.includes(h)) return f;
  const w = ' ' + h + ' ';
  const c = CONTAINS.find(([, keys]) => keys.some(k => w.includes(' ' + k)));
  return c ? c[0] : null;
}

/** Lit un CSV (séparateur ; , ou tabulation, guillemets gérés). */
export function parseCsv(text) {
  const t = text.replace(/^\uFEFF/, '');
  const first = t.split(/\r?\n/)[0] || '';
  const sep = [';', '\t', ','].map(s => [s, first.split(s).length]).sort((a, b) => b[1] - a[1])[0][0];
  const rows = [];
  let row = [], cell = '', q = false;
  for (let i = 0; i < t.length; i++) {
    const ch = t[i];
    if (q) {
      if (ch === '"') { if (t[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += ch;
    } else if (ch === '"') q = true;
    else if (ch === sep) { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && t[i + 1] === '\n') i++;
      row.push(cell); rows.push(row); row = []; cell = '';
    } else cell += ch;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.filter(r => r.some(c => c.trim()));
}

const yes = v => ['oui', 'yes', 'o', 'y', 'x', '1', 'vrai', 'true'].includes(simple(v)) || simple(v).includes('steel');
function kindOf(v) {
  const s = simple(v);
  if (!s) return null;
  if (['extra', 'non officiel', 'unofficial', 'triche', 'cheat', 'linker', 'flashcard'].some(x => s.includes(x))) return KIND_EXTRA;
  if (['accessoire', 'accessor', 'manette', 'controller', 'peripher', 'cable', 'carte memoire', 'memory card'].some(x => s.includes(x))) return KIND_ACCESSORY;
  if (['console', 'hardware', 'system', 'materiel'].some(x => s.includes(x))) return KIND_CONSOLE;
  if (['jeu', 'game', 'logiciel', 'software'].some(x => s.includes(x))) return KIND_GAME;
  return null;
}
function wishOf(v) {
  const s = simple(v);
  if (['souhait', 'wish', 'want', 'recherche', 'cherche', 'manquant', 'missing', 'a acheter'].some(x => s.includes(x))) return true;
  if (['collection', 'possede', 'owned', 'have', 'oui', 'yes'].some(x => s.includes(x))) return false;
  return null;
}
function yearOf(v) {
  const t = String(v || '').trim();
  const m = /(19[5-9]\d|20[0-4]\d)/.exec(t);
  if (m) return m[0];
  const n = parseFloat(t);
  if (n >= 15000 && n <= 60000) return String(new Date(Date.UTC(1899, 11, 30) + n * 86400000).getUTCFullYear());
  return '';
}
function priceOf(v) {
  let t = String(v || '').replace(/€/g, '').replace(/EUR/gi, '').replace(/[\s\u00a0]/g, '').trim();
  if (!t) return '';
  if (t.includes(',') && t.includes('.')) t = t.lastIndexOf(',') > t.lastIndexOf('.') ? t.replace(/\./g, '').replace(',', '.') : t.replace(/,/g, '');
  else t = t.replace(',', '.');
  const d = parseFloat(t);
  return isNaN(d) || !/^-?[0-9.]+$/.test(t) ? String(v).trim() : priceText(d);
}
function partOf(v) {
  const s = simple(v);
  if (!s) return '';
  const exact = PART_STATES.find(p => simple(p) === s);
  if (exact) return exact;
  if (['non', 'no', '0', 'absent', 'absente', 'manquant', 'manquante', 'sans', 'n'].includes(s)) return PART_ABSENT;
  if (s.includes('repro')) return PART_REPRO;
  if (s.includes('comme neuf') || s.includes('like new') || s.includes('near mint')) return 'Comme neuf';
  if (s.includes('neuf') || s.includes('new') || s.includes('mint')) return 'Neuf';
  if (s.includes('tres bon') || s.includes('very good') || s.includes('excellent')) return 'Très bon';
  if (s.includes('abime') || s.includes('poor') || s.includes('damag') || s.includes('mauvais')) return 'Abîmé';
  if (s.includes('moyen') || s.includes('fair') || s.includes('correct')) return 'Moyen';
  if (['oui', 'yes', '1', 'x', 'o', 'y', 'present', 'presente', 'ok'].includes(s) || s.includes('bon') || s.includes('good')) return 'Bon';
  return '';
}
function conditionOf(v, kind) {
  const s = simple(v);
  if (!s) return null;
  const choices = conditionsFor(kind);
  const exact = choices.find(c => simple(c) === s);
  if (exact) return exact;
  const has = (...k) => k.some(x => s.includes(x));
  if (kind === KIND_CONSOLE) {
    if (has('blister', 'sealed', 'neu')) return choices[3];
    if (has('piece', 'repar', 'hs', 'broken')) return choices[4];
    if (has('cib', 'complet', 'boite', 'box')) return choices[0];
    if (has('seule', 'loose', 'only')) return choices[2];
    if (has('manette', 'cable')) return choices[1];
    return v.trim();
  }
  if (kind === KIND_ACCESSORY || kind === KIND_EXTRA) {
    if (has('blister', 'sealed', 'neu')) return choices[2];
    if (has('repar', 'hs', 'broken')) return choices[3];
    if (has('cib', 'complet', 'boite', 'box')) return choices[0];
    if (has('seul', 'loose')) return choices[1];
    return v.trim();
  }
  if (has('blister', 'sealed', 'neuf') || s === 'new') return choices[3];
  if (has('sans notice', 'no manual', 'without manual')) return choices[1];
  if (has('boite seule', 'box only')) return choices[4];
  if (has('loose', 'seul', 'cart only', 'disc only')) return choices[2];
  if (has('cib', 'complet', 'complete')) return choices[0];
  return v.trim();
}
const dupKey = g => [g.kind, norm(g.title), simple(g.platform), simple(g.edition), codeKey(g.model), String(g.wishlist)].join('|');

/** Transforme un tableau en articles. Saute les lignes déjà présentes (autant de fois qu'elles existent). */
export function rowsToGames(rows, defaultWish = false) {
  if (!rows.length) return { games: [], duplicates: 0, skipped: 0 };
  const used = new Set();
  const map = rows[0].map(h => {
    const f = guessField(h);
    if (f && f !== 'notes' && used.has(f)) return null;
    if (f) used.add(f);
    return f;
  });
  const hasHeader = map.some(Boolean);
  const mapping = hasHeader ? map : rows[0].map((_, i) => (i === 0 ? 'title' : null));
  const already = new Map();
  store.games.forEach(g => already.set(dupKey(g), (already.get(dupKey(g)) || 0) + 1));
  const out = []; let duplicates = 0, skipped = 0;
  const now = Date.now();
  rows.slice(hasHeader ? 1 : 0).forEach((r, i) => {
    const vals = {};
    mapping.forEach((f, c) => { const v = (r[c] || '').trim(); if (f && v) (vals[f] = vals[f] || []).push(v); });
    const one = f => (vals[f] || [''])[0];
    const title = one('title');
    if (!title) { skipped++; return; }
    const kind = kindOf(one('kind')) || KIND_GAME;
    const w = wishOf(one('list'));
    const box = partOf(one('box')), manual = partOf(one('manual')), media = partOf(one('media'));
    const g = newGame({
      barcode: one('barcode').replace(/\D/g, ''), title, platform: one('platform'), year: yearOf(one('year')),
      coverUrl: /^https?:\/\//.test(one('photo')) ? one('photo') : '',
      condition: conditionOf(one('condition'), kind) || (kind === KIND_GAME ? conditionFromParts(box, manual, media) : '') || '',
      price: priceOf(one('price')), paid: priceOf(one('paid')), notes: (vals.notes || []).join(' • '), addedAt: now - i, kind,
      wishlist: w == null ? defaultWish : w, model: one('model'), region: one('region'), edition: one('edition'),
      boxState: box, manualState: manual, mediaState: media, genre: one('genre'), players: one('players'),
      steelbook: yes(one('steelbook')), forTrade: yes(one('trade')),
    });
    // ScreenScraper met ses mots de passe dans ses adresses d'images : on ne les garde jamais
    if (/screenscraper/i.test(g.coverUrl)) g.coverUrl = '';
    const k = dupKey(g), left = already.get(k) || 0;
    if (left > 0) { already.set(k, left - 1); duplicates++; } else out.push(g);
  });
  return { games: out, duplicates, skipped };
}

/** Sauvegarde JSON de l'appli (Android ou web) : ajoute ce qui manque, sans doublons. */
export function jsonToGames(text) {
  const root = JSON.parse(text.trim());
  const arr = Array.isArray(root) ? root : root.games;
  if (!Array.isArray(arr)) throw new Error('Ce fichier n\'est pas une sauvegarde de Ma Ludothèque.');
  const ids = new Set(store.games.map(g => g.id));
  const out = [];
  arr.forEach(o => {
    const g = newGame();
    Object.keys(g).forEach(k => { if (o[k] !== undefined && o[k] !== null) g[k] = typeof g[k] === 'boolean' ? !!o[k] : (k === 'addedAt' ? Number(o[k]) || Date.now() : String(o[k])); });
    if (!g.kind) g.kind = KIND_GAME;
    // Photo rangée dans l'autre téléphone : elle ne suit pas, on vide le champ
    if (!/^https?:\/\//.test(g.coverUrl) || /screenscraper/i.test(g.coverUrl)) g.coverUrl = '';
    if (!ids.has(g.id)) { ids.add(g.id); out.push(g); }
  });
  return out;
}
