// Full sets : progression par console, aux couleurs de la console
import { esc, norm, formatEuro, toast, KIND_GAME, priceText } from './util.js';
import { store, hidePrices } from './store.js';
import { Settings } from './db.js';
import { registerView, setBar, go, current } from './ui.js';
import { setList, getSet, linkSet, ZONES, regionOfZone, setRef } from './data.js';

const LOOKS = {
  nes: ['#B0B0B0', '#C62828', '#2B2B2B'], snes: ['#C9C9D1', '#D32F2F', '#FBC02D', '#388E3C', '#1976D2'],
  n64: ['#3A3A3A', '#D32F2F', '#FBC02D', '#388E3C', '#1976D2'], gameboy: ['#C4C3BE', '#8B9A2E', '#7A1E4E'],
  gbc: ['#6A3FA0', '#2BB3B1', '#F2C80F', '#E53935'], gba: ['#4B3FA8', '#6C63D9', '#B8B8C8'],
  gamewatch: ['#C9A227', '#C62828', '#B8B8B8'], gamecube: ['#2E2A6B', '#5A4FCF', '#9C95E6'],
  wiiu: ['#F2F2F2', '#00A2D3', '#1E1E1E'], switch: ['#00BBDD', '#5A5A5A', '#FF4554'],
  psx: ['#BDBDBD', '#2E7D32', '#C62828', '#1565C0', '#AD1457'], ps2: ['#0D1B3E', '#1F3A93', '#4A6FD8'],
  ps3: ['#111111', '#C0C0C0', '#111111'], ps4: ['#003791', '#1A1A1A', '#2F6BD8'], psp: ['#111111', '#C0C0C0'],
  psvita: ['#111111', '#0072CE'], mastersystem: ['#111111', '#E53935', '#EEEEEE'], megadrive: ['#111111', '#D32F2F', '#8A8A8A'],
  megacd: ['#111111', '#1565C0', '#8A8A8A'], sega32x: ['#111111', '#D32F2F', '#FBC02D'], saturn: ['#263238', '#1E88E5', '#E53935'],
  dreamcast: ['#F2F2F2', '#1565C0', '#FF6F00'], gamegear: ['#111111', '#1565C0', '#5A5A5A'], xbox: ['#111111', '#2E7D32', '#76FF03'],
  xbox360: ['#F2F2F2', '#7CB342', '#B0B0B0'], atari2600: ['#6D4C41', '#111111', '#E65100'], jaguar: ['#111111', '#C62828'],
  neogeo: ['#111111', '#D4AF37', '#C62828'], c64: ['#CBB994', '#6D4C41', '#E53935', '#FBC02D', '#388E3C', '#1976D2'],
};
export const looks = id => (LOOKS[id] ? `linear-gradient(90deg, ${LOOKS[id].join(', ')})` : 'var(--line)');

// Images claires : elles gardent le voile le plus sombre, sinon le texte ne se lit plus
const BRIGHT = ['c64', 'dreamcast', 'gameboy', 'gamewatch', 'n64', 'nes', 'psx', 'snes', 'wiiu', 'xbox360'];
const withFond = () => Settings.get('sets_fond', true);
/** La case d'un full set : « Avec fond » (image de la console) ou « Classique » (bandeau de couleurs). */
const setStyle = id => {
  if (!withFond()) return `style="background-image:linear-gradient(var(--panel),var(--panel)),${looks(id)}"`;
  const [a, b] = BRIGHT.includes(id) ? [0.72, 0.58] : [0.52, 0.3];
  return `style="background-image:linear-gradient(90deg,rgba(0,0,0,${a}),rgba(0,0,0,${b})),url('img/fonds/${id}.jpg'),${looks(id)}"`;
};
const fondClass = () => (withFond() ? ' fond' : '');
const stripe = (id, h) => (withFond() ? '' : `<div class="stripe" style="background:${looks(id)}${h ? ';height:' + h + 'px' : ''}"></div>`);

const owned = () => store.games.filter(g => !g.wishlist && g.kind === KIND_GAME);
const wished = () => store.games.filter(g => g.wishlist && g.kind === KIND_GAME);

function progress(n, total, val, totalVal, id) {
  const pct = total ? 100 * n / total : 0;
  const shownPct = pct.toLocaleString('fr-FR', { maximumFractionDigits: 1 });
  return `<div class="row small"><span class="grow"><b>${n}</b> / ${total} jeux (${shownPct} %)</span>
    ${hidePrices() || !totalVal ? '' : `<span class="price">${formatEuro(val)}</span><span class="muted">&nbsp;/ ${formatEuro(totalVal)}</span>`}</div>
    <div class="progress"><div style="width:${n ? Math.max(2, pct) : 0}%;background:${looks(id)}"></div></div>`;
}

registerView('sets', async (_, main) => {
  setBar('📋 Full sets');
  const list = await setList();
  const mine = owned();
  const cards = [];
  for (const info of list) {
    const set = await getSet(info.id);
    const links = linkSet(set, mine);
    const val = set.games.reduce((a, g) => a + (links.has(g.n) ? (g.price || 0) : 0), 0);
    cards.push({ set, n: [...links.keys()].filter(n => n < 100000).length, val });
  }
  cards.sort((a, b) => (b.n > 0) - (a.n > 0) || a.set.label.localeCompare(b.set.label, 'fr'));
  main.innerHTML = `<p class="muted small">Les jeux de ta collection sont reconnus tout seuls. Touche une console pour voir ce qu'il te manque.</p>` +
    cards.map(({ set, n, val }) => `<div class="card setcard${fondClass()}" data-set="${esc(set.id)}" ${setStyle(set.id)}>${stripe(set.id)}
      <div class="title accent">${esc(set.label)}</div>${progress(n, set.games.length, val, set.totalValue, set.id)}
      <div class="muted small">${set.totalValue ? 'Cotes' : 'Liste'} : ${esc(set.source || '')}</div></div>`).join('');
  main.querySelectorAll('[data-set]').forEach(c => { c.onclick = () => go('set', { id: c.dataset.set }); });
});

registerView('set', async ({ id, zone = '' , filter = 'all' }, main) => {
  const set = await getSet(id);
  setBar(esc(set.label));
  let z = zone, f = filter, q = '';
  const draw = () => {
    Object.assign(current().params, { zone: z, filter: f });
    const mine = owned();
    const games = z ? set.extras[z] : set.games;
    const links = linkSet(set, mine, games);
    const wl = linkSet(set, wished(), games);
    const val = games.reduce((a, g) => a + (links.has(g.n) ? (g.price || 0) : 0), 0);
    const total = games.reduce((a, g) => a + (g.price || 0), 0);
    const k = norm(q);
    const shown = games.filter(g => (f === 'all' || (f === 'have') === links.has(g.n)) && (!k || g.key.includes(k)));
    main.innerHTML = `<div class="card setcard${fondClass()}" ${setStyle(set.id)}>${stripe(set.id, 8)}${progress(links.size, games.length, val, total, set.id)}</div>
      <div class="chips" style="margin-bottom:8px">${[['', 'Liste principale'], ...ZONES.filter(([zz]) => set.extras[zz].length).map(([zz, l]) => [zz, 'Extra ' + l])]
        .map(([zz, l]) => `<button class="chip ${zz === z ? 'on' : ''}" data-z="${zz}">${l}</button>`).join('')}</div>
      <div class="tabs">${[['all', 'Tous'], ['miss', 'Il me manque'], ['have', "Je l'ai"]].map(([ff, l]) => `<button class="chip ${ff === f ? 'on' : ''}" data-f="${ff}">${l}</button>`).join('')}</div>
      <input class="t" id="q" placeholder="Chercher dans le set…" value="${esc(q)}" autocomplete="off">
      <div class="card" style="margin-top:10px">${shown.map(g => {
        const have = links.get(g.n), wish = wl.get(g.n);
        return `<div class="setrow"><span class="n">${g.zone ? '' : g.n}</span>
          <span class="grow" data-row="${g.n}" style="cursor:pointer">${esc(g.title)}${wish && !have ? ' <span class="accent2">♡</span>' : ''}
          ${g.price != null && !hidePrices() ? `<br><span class="small muted">${formatEuro(g.price)}</span>` : ''}</span>
          ${have ? '' : `<button class="own" data-wish="${g.n}" title="Ajouter aux souhaits" style="border-color:var(--a2);color:var(--a2)">♡</button>`}
          <button class="own ${have ? 'on' : ''}" data-own="${g.n}" title="${have ? 'Voir la fiche' : "Je l'ai"}">${have ? '✓' : '+'}</button></div>`;
      }).join('') || '<p class="muted">Rien ici.</p>'}</div>`;
    const find = n => games.find(g => g.n === +n);
    const draft = (g, wishlist) => ({
      kind: KIND_GAME, title: g.title, platform: set.platform, setRef: setRef(set, g), wishlist,
      region: g.zone ? regionOfZone(g.zone) : '', price: !wishlist && g.price != null ? priceText(g.price) : '',
    });
    main.querySelectorAll('[data-z]').forEach(b => { b.onclick = () => { z = b.dataset.z; draw(); }; });
    main.querySelectorAll('[data-f]').forEach(b => { b.onclick = () => { f = b.dataset.f; draw(); }; });
    const qi = main.querySelector('#q');
    qi.oninput = () => { q = qi.value; const pos = qi.selectionStart; draw(); const n = main.querySelector('#q'); n.focus(); n.setSelectionRange(pos, pos); };
    main.querySelectorAll('[data-own]').forEach(b => {
      b.onclick = () => {
        const have = links.get(+b.dataset.own);
        if (have) go('fiche', { id: have.id }); else go('edit', { draft: draft(find(b.dataset.own), false) });
      };
    });
    main.querySelectorAll('[data-row]').forEach(r => {
      r.onclick = () => { const have = links.get(+r.dataset.row) || wl.get(+r.dataset.row); if (have) go('fiche', { id: have.id }); };
    });
    main.querySelectorAll('[data-wish]').forEach(b => {
      b.onclick = () => {
        const w = wl.get(+b.dataset.wish);
        if (w) { toast('Déjà dans tes souhaits'); go('fiche', { id: w.id }); } else go('edit', { draft: draft(find(b.dataset.wish), true) });
      };
    });
  };
  draw();
});
