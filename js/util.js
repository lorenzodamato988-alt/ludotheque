// Ma Ludothèque (version web / iPhone) — petits outils partagés

export const KIND_GAME = 'Jeu';
export const KIND_CONSOLE = 'Console';
export const KIND_ACCESSORY = 'Accessoire';
export const KIND_EXTRA = 'Extra';
export const KINDS = [KIND_GAME, KIND_CONSOLE, KIND_ACCESSORY, KIND_EXTRA];

export const kindIcon = k => ({ Console: '🕹️', Accessoire: '🎧', Extra: '🧩' }[k] || '🎮');
export const kindPlural = k => (k === KIND_GAME ? 'Jeux' : k === KIND_EXTRA ? 'Extra' : k + 's');

export const CONDITIONS = ['Complet (boîte + notice)', 'Sans notice', 'Jeu seul', 'Neuf sous blister', 'Boîte seule'];
export const CONSOLE_CONDITIONS = ['Complète en boîte', 'Console + manette + câbles', 'Console seule', 'Neuve sous blister', 'Pour pièces / à réparer'];
export const ACCESSORY_CONDITIONS = ['Complet en boîte', 'Seul', 'Neuf sous blister', 'À réparer'];
export const conditionsFor = k => (k === KIND_CONSOLE ? CONSOLE_CONDITIONS : k === KIND_GAME ? CONDITIONS : ACCESSORY_CONDITIONS);

export const PART_ABSENT = 'Absent';
export const PART_REPRO = 'Repro';
export const PART_STATES = [PART_ABSENT, 'Neuf', 'Comme neuf', 'Très bon', 'Bon', 'Moyen', 'Abîmé'];
export const PART_STATES_PAPER = [...PART_STATES, PART_REPRO];

export const REGIONS = ['PAL', 'NTSC-U', 'NTSC-J'];
/** MAJ 3 : la console de Sega s'appelle « Mega Drive » partout, comme SNES (les anciennes fiches « Genesis » sont converties). */
export const fixPlatform = p => (/^(sega )?genesis$/i.test(String(p || '').trim()) ? 'Mega Drive' : p);
export const regionChip = r => (REGIONS.find(x => (r || '').startsWith(x)) || (r ? 'Autre' : ''));

/** Résumé déduit des éléments présents (même règle que l'appli Android). */
export function conditionFromParts(box, manual, media) {
  if (!box && !manual && !media) return null;
  const has = s => s && s !== PART_ABSENT && s !== PART_REPRO;
  if (has(box) && has(manual) && has(media)) return 'Complet (boîte + notice)';
  if (has(box) && has(media)) return 'Sans notice';
  if (has(media)) return 'Jeu seul';
  if (has(box)) return 'Boîte seule';
  return null;
}

export const priceValue = p => {
  const v = parseFloat(String(p || '').replace('€', '').replace(',', '.').replace(/\s/g, ''));
  return isNaN(v) ? null : v;
};
export const formatEuro = v => v.toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €';
export const priceText = v => v.toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: false });

export const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : 'id-' + Date.now() + '-' + Math.random().toString(36).slice(2));

export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const SMALL_WORDS = new Set(['the', 'le', 'la', 'les', 'l', 'a']);
/** Titre simplifié pour comparer : minuscules, sans accents, ponctuation ni petits mots. */
export function norm(s) {
  return String(s || '').toLowerCase().normalize('NFD').replace(/\p{M}+/gu, '')
    .replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, ' ')
    .split(' ').filter(w => w && !SMALL_WORDS.has(w)).join(' ');
}

/** Lettres et chiffres seulement : « nus nsmp-eur » → « NUSNSMPEUR ». */
export const codeKey = s => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');

/** Tri alphabétique à la française (accents compris). */
export const collator = new Intl.Collator('fr', { sensitivity: 'base', numeric: true });

export const samePlatform = (a, b) => {
  if (!a || !b) return false;
  const A = a.toLowerCase(), B = b.toLowerCase();
  return A === B || A.endsWith(' ' + B) || B.endsWith(' ' + A);
};

/** Un article vide (mêmes champs que l'appli Android, pour l'export/import). */
export function newGame(fields = {}) {
  return {
    id: uuid(), barcode: '', title: '', platform: '', year: '', coverUrl: '', condition: '', price: '', notes: '',
    addedAt: Date.now(), kind: KIND_GAME, wishlist: false, model: '', region: '', setRef: '', edition: '',
    boxState: '', manualState: '', mediaState: '', genre: '', players: '', steelbook: false, forTrade: false, paid: '',
    ...fields,
    platform: fixPlatform(fields.platform ?? ''),
  };
}

export function toast(msg, ms = 2600) {
  let t = document.getElementById('toast');
  if (!t) { t = document.createElement('div'); t.id = 'toast'; document.body.appendChild(t); }
  t.textContent = msg; t.classList.add('show');
  clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove('show'), ms);
}
