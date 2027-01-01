// Filtres avancés et tri (mêmes règles que l'appli Android)
import { esc, collator, priceValue, regionChip, REGIONS } from './util.js';
import { Settings } from './db.js';
import { sheet } from './ui.js';

export const emptyFilter = () => ({ regions: [], conditions: [], genres: [], missing: [], minPlayers: 0, yearFrom: '', yearTo: '', priceFrom: '', priceTo: '', steelbook: false, forTrade: false });
export const filterCount = f => (!f ? 0 : [f.regions.length, f.conditions.length, f.genres.length, f.missing.length, f.minPlayers, f.yearFrom || f.yearTo, f.priceFrom || f.priceTo, f.steelbook, f.forTrade].filter(Boolean).length);

/** « Aventure / 3D Temps Réel » compte comme « Aventure ». */
const genresOf = g => [...new Set((g.genre || '').split(',').map(x => x.split(' / ')[0].trim()).filter(Boolean))];
const playersOf = g => Math.max(0, ...((g.players || '').match(/\d+/g) || []).map(Number));
const GAPS = { 'Sans jaquette': g => !g.coverUrl, 'Sans cote': g => priceValue(g.price) == null, 'État non précisé': g => !g.condition };

export function accepts(f, g) {
  if (!f) return true;
  if (f.regions.length && !f.regions.includes(regionChip(g.region))) return false;
  if (f.conditions.length && !f.conditions.includes(g.condition)) return false;
  if (f.genres.length && !genresOf(g).some(x => f.genres.includes(x))) return false;
  if (f.minPlayers && playersOf(g) < f.minPlayers) return false;
  if (f.yearFrom || f.yearTo) {
    const y = parseInt(g.year, 10);
    if (!y) return false;
    if (f.yearFrom.length === 4 && y < +f.yearFrom) return false;
    if (f.yearTo.length === 4 && y > +f.yearTo) return false;
  }
  if (f.priceFrom || f.priceTo) {
    const p = priceValue(g.price), a = priceValue(f.priceFrom), b = priceValue(f.priceTo);
    if (p == null || (a != null && p < a) || (b != null && p > b)) return false;
  }
  if (f.steelbook && !g.steelbook) return false;
  if (f.forTrade && !g.forTrade) return false;
  return !f.missing.length || f.missing.some(m => GAPS[m](g));
}

// ---------- Tri ----------
export const gainOf = g => { const p = priceValue(g.price), a = priceValue(g.paid); return p == null || a == null ? null : p - a; };
export const SORTS = [['recent', 'Ajout récent'], ['az', 'Nom'], ['price', 'Cote'], ['year', 'Année'], ['gain', 'Plus-value']];
export const sortNow = () => { const s = Settings.get('sort', 'recent'); return SORTS.some(([k]) => k === s) ? s : 'recent'; };
export function sortGames(list) {
  const out = [...list].sort((a, b) => collator.compare(a.title, b.title)); // à égalité : ordre alphabétique
  const by = { recent: g => -g.addedAt, price: g => -(priceValue(g.price) ?? -1), year: g => parseInt(g.year, 10) || 9999, gain: g => -(gainOf(g) ?? -1e12) }[sortNow()];
  return by ? out.sort((a, b) => by(a) - by(b)) : out;
}

/** Le panneau : on ne propose que ce qui existe dans la liste. onChange est appelé à chaque toucher. */
export function filterSheet(all, wish, f, countShown, onChange) {
  const flip = (list, v) => { const i = list.indexOf(v); if (i >= 0) list.splice(i, 1); else list.push(v); };
  const uniq = a => [...new Set(a)];
  sheet('<div id="fs"></div>', (el, close) => {
    const box = el.querySelector('#fs');
    const draw = () => {
      const top = el.scrollTop;
      const chips = (key, list, on, label = x => x) => `<div class="chips wrap">${list.map(v => `<button class="chip ${on(v) ? 'on' : ''}" data-k="${key}" data-v="${esc(v)}">${esc(label(v))}</button>`).join('')}</div>`;
      const part = (title, html) => `<div class="fpart"><b>${title}</b>${html}</div>`;
      const regions = [...REGIONS, 'Autre'].filter(r => f.regions.includes(r) || all.some(g => regionChip(g.region) === r));
      const conds = uniq(all.map(g => g.condition).filter(Boolean).concat(f.conditions)).sort(collator.compare);
      const gc = new Map();
      all.forEach(g => genresOf(g).forEach(x => gc.set(x, (gc.get(x) || 0) + 1)));
      const genres = uniq([...gc.entries()].sort((a, b) => b[1] - a[1]).slice(0, 24).map(x => x[0]).concat(f.genres));
      const most = Math.max(0, ...all.map(playersOf));
      const pl = [2, 3, 4].filter(n => n <= most || n === f.minPlayers);
      const gaps = Object.keys(GAPS).filter(m => f.missing.includes(m) || (all.some(GAPS[m]) && !(wish && m === 'État non précisé')));
      const special = [['steelbook', '🔩 Steelbook'], ['forTrade', '🔁 À échanger']].filter(([k]) => f[k] || all.some(g => g[k]));
      const range = (a, b, la, lb) => `<div class="row"><input class="t" data-in="${a}" value="${esc(f[a])}" placeholder="${la}" inputmode="decimal"><input class="t" data-in="${b}" value="${esc(f[b])}" placeholder="${lb}" inputmode="decimal"></div>`;
      box.innerHTML = `<div class="row"><h2 class="grow">⚙️ Filtres et tri</h2>${filterCount(f) ? '<button class="btn ghost" id="clear">Tout effacer</button>' : ''}</div>
        ${part('Trier par', chips('sort', SORTS.map(s => s[0]).filter(s => s !== 'gain' || sortNow() === s || all.some(g => gainOf(g) != null)), v => v === sortNow(), v => (v === 'price' && wish ? 'Prix max' : SORTS.find(s => s[0] === v)[1])))}
        ${regions.length > 1 || f.regions.length ? part('🌍 Région', chips('regions', regions, v => f.regions.includes(v))) : ''}
        ${conds.length ? part('📦 État', chips('conditions', conds, v => f.conditions.includes(v))) : ''}
        ${genres.length ? part('🎭 Genre', chips('genres', genres, v => f.genres.includes(v))) : ''}
        ${pl.length ? part('👥 Joueurs', chips('players', pl, v => f.minPlayers === v, v => v + ' et plus')) : ''}
        ${all.some(g => g.year) ? part('📅 Année', range('yearFrom', 'yearTo', 'De (ex. 1990)', 'À (ex. 1999)')) : ''}
        ${all.some(g => priceValue(g.price) != null) ? part(wish ? '💶 Prix max (€)' : '💶 Cote (€)', range('priceFrom', 'priceTo', 'Mini', 'Maxi')) : ''}
        ${special.length ? part('✨ Spécial', chips('flag', special.map(s => s[0]), v => f[v], v => special.find(s => s[0] === v)[1])) : ''}
        ${gaps.length ? part('🧹 Ce qui manque', chips('missing', gaps, v => f.missing.includes(v), v => `${v} (${all.filter(GAPS[v]).length})`)) : ''}
        <button class="btn block sticky-btn" id="see"></button>`;
      const label = () => { const n = countShown(); box.querySelector('#see').textContent = n === 0 ? 'Aucun article' : n === 1 ? 'Voir 1 article' : `Voir ${n} articles`; };
      label();
      el.scrollTop = top;
      box.querySelector('#see').onclick = close;
      const cl = box.querySelector('#clear');
      if (cl) cl.onclick = () => { Object.assign(f, emptyFilter()); onChange(); draw(); };
      box.querySelectorAll('[data-k]').forEach(b => {
        b.onclick = () => {
          const { k, v } = b.dataset;
          if (k === 'sort') Settings.set('sort', v);
          else if (k === 'players') f.minPlayers = f.minPlayers === +v ? 0 : +v;
          else if (k === 'flag') f[v] = !f[v];
          else flip(f[k], v);
          onChange(); draw();
        };
      });
      box.querySelectorAll('[data-in]').forEach(i => {
        i.oninput = () => {
          const year = i.dataset.in.startsWith('year');
          i.value = year ? i.value.replace(/\D/g, '').slice(0, 4) : i.value.replace(/[^\d.,]/g, '');
          f[i.dataset.in] = i.value; onChange(); label();
        };
      });
    };
    draw();
  });
}
