// Les trophées (mêmes médailles et mêmes règles que l'appli Android)
import { esc, KIND_GAME, KIND_CONSOLE, KIND_ACCESSORY, priceValue, regionChip } from './util.js';
import { store, learnedCodes } from './store.js';
import { Settings } from './db.js';
import { registerView, setBar, go, current, refresh, padLoader } from './ui.js';
import { setList, getSet, linkSet } from './data.js';
import { ludoOverlay, overlayOpen, partyOn } from './ludo.js';

const COL = '📚 Collection', SETS = '📋 Full sets', SPE = '✨ Spécial';
const T = (id, group, icon, title, medal, series, target, unit = '') => ({ id, group, icon, title, medal, series, target, unit });
export const TROPHIES = [
  T('jeu1', COL, '🎮', 'Premier jeu', 0, 'jeux', 1), T('jeu10', COL, '🐒', 'Petit singe · 10 jeux', 0, 'jeux', 10),
  T('jeu50', COL, '📚', '50 jeux', 1, 'jeux', 50), T('jeu100', COL, '🦍', 'Gorille collectionneur · 100 jeux', 1, 'jeux', 100),
  T('jeu250', COL, '🚀', '250 jeux', 2, 'jeux', 250), T('jeu500', COL, '🏰', '500 jeux', 2, 'jeux', 500),
  T('console1', COL, '🕹️', 'Première console', 0, 'consoles', 1), T('console5', COL, '📺', '5 consoles', 1, 'consoles', 5),
  T('acc1', COL, '🎧', 'Premier accessoire', 0, 'accessoires', 1),
  T('sets5', SETS, '🗂️', '5 full sets commencés', 0, 'sets', 5), T('set10', SETS, '🎯', 'Un full set à 10 %', 0, 'set', 10, '%'),
  T('set25', SETS, '✨', 'Un full set à 25 %', 1, 'set', 25, '%'), T('set50', SETS, '🌟', 'Un full set à 50 %', 2, 'set', 50, '%'),
  T('set100', SETS, '👑', 'Roi de la jungle · un full set complet', 2, 'set', 100, '%'),
  T('cib1', SPE, '📦', 'Premier jeu complet', 0, 'cib', 1), T('cib25', SPE, '🎁', '25 jeux complets', 1, 'cib', 25),
  T('steel1', SPE, '🔩', 'Premier Steelbook', 1, 'steel', 1), T('blister1', SPE, '🛍️', 'Neuf sous blister', 2, 'blister', 1),
  T('region3', SPE, '🌍', '3 régions', 1, 'regions', 3), T('code1', SPE, '🏷️', "Code appris à l'appli", 0, 'code', 1),
  T('double1', SPE, '🔁', 'Premier double à échanger', 0, 'double', 1), T('wish1', SPE, '💝', 'Premier souhait réalisé', 0, 'wish', 1),
  T('wish10', SPE, '🍀', '10 souhaits réalisés', 1, 'wish', 10), T('rare1', SPE, '💰', 'Un article à 100 € ou plus', 2, 'rare', 1),
];
const MEDALS = ['bronze', 'silver', 'gold'];

/** Où on en est pour chaque série. */
async function counts() {
  const mine = store.games.filter(g => !g.wishlist);
  const games = mine.filter(g => g.kind === KIND_GAME);
  let started = 0, best = 0;
  if (games.length) {
    for (const info of await setList()) {
      const set = await getSet(info.id);
      const n = linkSet(set, games).size;
      if (n) started++;
      best = Math.max(best, Math.floor(100 * n / set.games.length)); // 100 % seulement quand il ne manque plus rien
    }
  }
  const nb = f => mine.filter(f).length;
  return {
    jeux: games.length, consoles: nb(g => g.kind === KIND_CONSOLE), accessoires: nb(g => g.kind === KIND_ACCESSORY),
    sets: started, set: best, cib: games.filter(g => g.condition === 'Complet (boîte + notice)').length,
    steel: games.filter(g => g.steelbook).length, blister: nb(g => (g.condition || '').endsWith('sous blister')),
    regions: new Set(mine.map(g => regionChip(g.region)).filter(Boolean)).size, code: (await learnedCodes()).length,
    double: nb(g => g.forTrade), wish: Settings.get('wishes_done', 0), rare: nb(g => (priceValue(g.price) || 0) >= 100),
  };
}

export const wonIds = () => Settings.get('trophies', null) || [];
const medal = (t, won, big = false) => `<div class="medal ${won ? MEDALS[t.medal] : 'lock'} ${big ? 'big' : ''}"><span>${t.icon}</span></div>`;

// ---------- Recompte après chaque changement ----------
let timer = null, fresh = [];
export function checkTrophies(wait = 700) { clearTimeout(timer); timer = setTimeout(run, wait); }

async function run() {
  const c = await counts();
  const reached = TROPHIES.filter(t => (c[t.series] || 0) >= t.target);
  const known = Settings.get('trophies', null);
  // Première fois : ce que la collection a déjà gagné est rangé sans fenêtre
  if (known === null) { Settings.set('trophies', reached.map(t => t.id)); homeCount(); return; }
  const add = reached.filter(t => !known.includes(t.id));
  if (!add.length) return;
  Settings.set('trophies', known.concat(add.map(t => t.id))); // un trophée gagné le reste
  homeCount();
  if (!partyOn()) return;
  fresh = fresh.concat(add);
  show();
}

/** Le compteur de l'accueil suit tout de suite (sauf si on est en train d'écrire). */
function homeCount() {
  if ((current() || {}).name === 'home' && !/INPUT/.test((document.activeElement || {}).tagName)) refresh();
}

/** La fenêtre attend que la fête soit fermée, et ne gêne jamais un ajout en cours. */
function show() {
  if (!fresh.length) return;
  if (overlayOpen() || document.querySelector('.sheet-bg, #intro') || ['edit', 'scan', 'burst', 'code', 'name', 'catalog'].includes((current() || {}).name)) { setTimeout(show, 700); return; }
  const list = fresh; fresh = [];
  const main = list.reduce((a, b) => (b.medal * 1000 + b.target > a.medal * 1000 + a.target ? b : a));
  const others = list.filter(t => t !== main);
  const won = wonIds();
  const next = TROPHIES.find(t => t.series === main.series && t.target > main.target && !won.includes(t.id));
  ludoOverlay(`${medal(main, true, true)}<div class="party-top accent">${others.length ? `${list.length} NOUVEAUX TROPHÉES !` : 'NOUVEAU TROPHÉE !'}</div>
    <div class="party-title">${main.title}</div>
    ${others.length ? `<div>${others.slice(0, 4).map(t => `${t.icon} ${t.title}`).join('<br>')}${others.length > 4 ? `<br>et ${others.length - 4} autre${others.length > 5 ? 's' : ''}` : ''}</div>` : ''}
    ${next ? `<div class="muted">Prochain : ${next.title}</div>` : ''}`, [['Fermer'], ['🏅 Mes trophées', () => go('trophies')]]);
}

registerView('trophies', async (_, main) => {
  setBar('🏅 Mes trophées');
  main.innerHTML = padLoader('Je compte tes trophées…');
  const c = await counts();
  const won = wonIds();
  const has = t => won.includes(t.id) || (c[t.series] || 0) >= t.target;
  const n = TROPHIES.filter(has).length;
  main.innerHTML = `<div class="card summary"><div><div class="big accent">${n} / ${TROPHIES.length} trophées</div>
      <div>${n === 0 ? 'Ajoute ton premier jeu pour commencer !' : n === TROPHIES.length ? 'Tu les as tous, chapeau !' : 'Continue comme ça !'}</div></div><div style="font-size:34px">🏅</div></div>` +
    [COL, SETS, SPE].map(group => `<div class="card"><div class="title accent" style="margin-bottom:10px">${group}</div><div class="medals">${TROPHIES.filter(t => t.group === group).map(t => {
      const ok = has(t), v = c[t.series] || 0;
      return `<div class="${ok ? 'won' : 'todo'}">${medal(t, ok)}<div class="mt">${esc(t.title)}</div>${!ok && t.target > 1
        ? `<div class="progress thin"><div style="width:${v ? Math.max(3, Math.min(100, 100 * v / t.target)) : 0}%;background:var(--a1)"></div></div><div class="mv">${t.unit ? v + ' ' + t.unit : v + ' / ' + t.target}</div>` : ''}</div>`;
    }).join('')}</div></div>`).join('');
});
