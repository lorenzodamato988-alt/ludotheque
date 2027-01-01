// Ma Ludothèque — version web / iPhone : accueil, listes, doubles, réglages, aide
import { esc, KINDS, kindIcon, kindPlural, priceValue, formatEuro, norm, collator, toast } from './util.js';
import { store, hydrateCovers, spotted, hidePrices, onStoreChange } from './store.js';
import { Settings, askPersistent } from './db.js';
import { registerView, setBar, go, startAt, showFab, sheet, refresh, itemRow, itemTile, padLoader, ask } from './ui.js';
import { addMenu } from './add.js';
import { exportCsv, exportJson, saveFile, parseCsv, rowsToGames, jsonToGames } from './io.js';
import { IMAGE_TYPES, RELAY, relayReady } from './ss.js';
import './edit.js';
import { Intro, playIntro } from './intro.js';
import './sets.js';
import './fiche.js';
import { burstItems, work } from './burst.js';
import { shareDialog } from './share.js';
import { ludoHelper, ludoHelpHeader } from './ludo.js';
import { TROPHIES, wonIds, checkTrophies } from './trophies.js';
import { accepts, emptyFilter, filterCount, filterSheet, sortGames, sortNow, SORTS } from './filters.js';

export const VERSION = '3.0 (web)';
// Les 11 thèmes de l'appli Android (mêmes noms, couleurs et images)
const THEMES = [['neon', '💜 Néon'], ['borne', "🕹️ Borne d'arcade"], ['pixel', '🌄 Pixel aventure'], ['clair', '☀️ Clair'],
  ['noir', '🌙 Noir'], ['kawaii', '🌸 Pastel kawaii'], ['girly_dark', '🖤 Girly dark'], ['sakura', '🌺 Sakura'],
  ['bleu16', '💙 Bleu 16 bits'], ['vertx', '💚 Vert X'], ['ludo', '🐒 Ludo']];
const applyTheme = () => {
  let t = Settings.get('theme', 'neon');
  if (!THEMES.some(([k]) => k === t)) t = 'neon';
  document.documentElement.dataset.theme = t;
  const m = document.querySelector('meta[name="theme-color"]');
  if (m) m.content = getComputedStyle(document.documentElement).getPropertyValue('--fab').trim() || '#120529';
};
const isArcade = () => document.documentElement.dataset.theme === 'borne';

const NO_PLATFORM = 'Sans console';
const sum = list => list.reduce((a, g) => a + (priceValue(g.price) || 0), 0);
const money = v => (hidePrices() ? '' : `<span class="price">${formatEuro(v)}</span>`);
const standalone = () => window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

// ---------- Accueil ----------
registerView('home', async ({ wish = false }, main) => {
  setBar(isArcade() ? '<span class="marquee">🕹️ LUDO</span>' : `<span class="logo">${document.documentElement.dataset.theme === 'ludo' ? '🐒' : '🎮'} Ma Ludothèque</span>`, [
    { icon: '🔁', label: 'Mes doubles', on: () => go('trades') },
    { icon: '📋', label: 'Full sets', on: () => go('sets') },
    { icon: '⚙️', label: 'Réglages', on: () => go('settings') },
  ]);
  const list = store.games.filter(g => g.wishlist === wish);
  const last = Settings.get('last_backup', 0);
  const own = store.games.filter(g => !g.wishlist).length;
  main.innerHTML = `
    ${!standalone() && isIOS() ? `<div class="card small">📲 <b>Installe l'appli</b> : touche <b>Partager</b> (le carré avec la flèche) puis <b>« Sur l'écran d'accueil »</b>. Sur iPhone, c'est ce qui protège ta collection.</div>` : ''}
    ${own >= 5 && Date.now() - last > 30 * 86400000 ? `<div class="card small" id="bk">💾 Pense à sauvegarder ta collection (Réglages → Exporter). Touche ici.</div>` : ''}
    <div class="tabs"><button class="chip ${!wish ? 'on' : ''}" data-w="0">📚 Ma collection</button><button class="chip ${wish ? 'on' : ''}" data-w="1">♡ Mes souhaits</button></div>
    <div class="card summary" id="sum" ${wish ? '' : 'style="cursor:pointer"'}><div><div class="title">${list.length} article${list.length > 1 ? 's' : ''}</div>
      <div class="muted small">${wish ? 'dans ta liste de souhaits' : 'dans ta collection'}</div>${wish ? '' : `<div class="small"><b>🏅 ${wonIds().length} / ${TROPHIES.length} trophées ›</b></div>`}</div>${money(sum(list))}</div>
    <input class="t" id="q" placeholder="🔍 Chercher dans ${wish ? 'mes souhaits' : 'ma collection'}…" autocomplete="off" style="margin-bottom:10px">
    <div class="tiles">${KINDS.map(k => {
      const n = list.filter(g => g.kind === k).length;
      return `<div class="card tile" data-k="${k}"><div class="big">${kindIcon(k)}</div><div class="title">${kindPlural(k)}</div><div class="count">${n}</div></div>`;
    }).join('')}</div>
    ${ludoHelper()}
    ${!wish && burstItems().length ? `<div class="card item" id="bst"><div class="cover">⚡</div><div class="grow"><div class="title">Rafale à terminer</div><div class="muted small">${burstItems().length} article(s) scannés, pas encore ajoutés</div></div></div>` : ''}
    ${wish && list.length ? '<div class="btn-row" style="margin-top:6px"><button class="btn ghost block" id="share">📤 Partager ma liste de souhaits</button></div>' : ''}
    ${!store.games.length ? `<div class="card" style="margin-top:10px">👋 Bienvenue ! Touche <b>＋</b> pour ajouter ton premier jeu, ou importe ta collection Android (⚙️ → Importer).</div>` : ''}`;
  main.querySelectorAll('[data-w]').forEach(b => { b.onclick = () => go('home', { wish: b.dataset.w === '1' }, true); });
  main.querySelectorAll('[data-k]').forEach(t => { t.onclick = () => go('kind', { kind: t.dataset.k, wish }); });
  if (!wish) main.querySelector('#sum').onclick = () => go('trophies');
  main.querySelector('#ludo').onclick = () => go('help');
  const bst = main.querySelector('#bst'); if (bst) bst.onclick = () => go('burst');
  const q = main.querySelector('#q');
  q.onkeydown = e => { if (e.key === 'Enter' && q.value.trim()) go('search', { q: q.value.trim(), wish }); };
  q.onchange = () => { if (q.value.trim()) go('search', { q: q.value.trim(), wish }); };
  const bk = main.querySelector('#bk'); if (bk) bk.onclick = () => go('settings');
  const sh = main.querySelector('#share'); if (sh) sh.onclick = () => shareDialog('♡ Ma liste de souhaits', list, 'Afficher mes prix max');
  showFab(() => addMenu({ wishlist: wish }));
});

// ---------- Consoles d'un type ----------
registerView('kind', async ({ kind, wish }, main) => {
  setBar(`${kindIcon(kind)} ${kindPlural(kind)}${wish ? ' ♡' : ''}`);
  const list = store.games.filter(g => g.kind === kind && g.wishlist === wish);
  const groups = new Map();
  list.forEach(g => { const p = g.platform || NO_PLATFORM; if (!groups.has(p)) groups.set(p, []); groups.get(p).push(g); });
  const names = [...groups.keys()].sort(collator.compare);
  main.innerHTML = list.length ? `<div class="chips" style="margin-bottom:10px"><button class="chip" id="allf">⚙️ Filtrer toutes les consoles</button></div><div class="card item" data-p=""><div class="cover">📚</div><div class="grow"><div class="title">Tout voir</div>
      <div class="muted small">${list.length} article(s)</div></div>${money(sum(list))}</div>` +
    names.map(p => `<div class="card item" data-p="${esc(p)}"><div class="cover">🕹️</div><div class="grow"><div class="title">${esc(p)}</div>
      <div class="muted small">${groups.get(p).length} article(s)</div></div>${money(sum(groups.get(p)))}</div>`).join('')
    : `<div class="card">Rien ici pour l'instant. Touche <b>＋</b> pour ajouter.</div>`;
  const af = main.querySelector('#allf'); if (af) af.onclick = async () => { await go('items', { kind, wish, platform: '' }); document.querySelector('#flt').click(); };
  main.querySelectorAll('[data-p]').forEach(c => { c.onclick = () => go('items', { kind, wish, platform: c.dataset.p }); });
  showFab(() => addMenu({ kind, wishlist: wish }));
});

// ---------- Liste d'articles ----------
function listControls(items, params) {
  const grid = Settings.get('grid', false);
  if (!params.flt) params.flt = emptyFilter();
  return `<div class="row" style="margin-bottom:8px"><input class="t grow" id="f" placeholder="Chercher ici…" value="${esc(params.f || '')}" autocomplete="off">
      <button class="icon" id="grid" title="Grille ou liste">${grid ? '☰' : '▦'}</button></div>
    <div class="chips" style="margin-bottom:10px"><button class="chip" id="flt"></button><button class="chip" id="srt"></button><button class="chip" id="noflt" hidden>Effacer</button><button class="chip" id="selb">☑️ Sélectionner</button></div>
    <div class="card selbar" id="selbar" hidden><b id="seln"></b><div class="btn-row" style="margin-top:6px"><button class="btn ghost" id="selall"></button><button class="btn ghost" id="selno">Annuler</button><button class="btn danger" id="seldel">🗑️ Supprimer</button></div></div>`;
}
function sortFilter(items, params) {
  const k = norm(params.f || '');
  return sortGames(items.filter(g => (!k || norm(g.title + ' ' + g.edition + ' ' + g.model + ' ' + g.platform).includes(k)) && accepts(params.flt, g)));
}
function drawList(main, items, params) {
  const grid = Settings.get('grid', false);
  const shown = sortFilter(items, params);
  const n = filterCount(params.flt);
  main.querySelector('#flt').textContent = n ? `⚙️ Filtres (${n})` : '⚙️ Filtres';
  main.querySelector('#flt').classList.toggle('on', !!n);
  main.querySelector('#srt').textContent = '↕ ' + SORTS.find(s => s[0] === sortNow())[1];
  main.querySelector('#noflt').hidden = !n;
  // Le compteur et la valeur suivent les filtres
  main.querySelector('.summary').innerHTML = `<span>${shown.length} article${shown.length > 1 ? 's' : ''}</span>${money(sum(shown))}`;
  const box = main.querySelector('#items');
  box.innerHTML = shown.length ? (grid ? `<div class="grid">${shown.map(itemTile).join('')}</div>` : shown.map(itemRow).join(''))
    : `<p class="muted">${n ? 'Aucun article ne correspond à ces filtres.' : 'Rien à afficher.'}</p>`;
  // MAJ 3 : suppression multiple. « ☑️ Sélectionner » (ou appui long) puis toucher les articles.
  const sel = params.sel || (params.sel = new Set());
  const ids = shown.map(g => g.id);
  const bar = main.querySelector('#selbar');
  bar.hidden = !params.selecting;
  main.querySelector('#selb').hidden = !!params.selecting;
  main.querySelector('#seln').textContent = `✅ ${sel.size} sélectionné${sel.size > 1 ? 's' : ''}`;
  const all = ids.length && ids.every(i => sel.has(i));
  main.querySelector('#selall').textContent = all ? 'Tout décocher' : 'Tout sélectionner';
  main.querySelector('#seldel').disabled = !sel.size;
  box.querySelectorAll('[data-open]').forEach(c => {
    c.classList.toggle('sel', !!params.selecting && sel.has(c.dataset.open));
    c.onclick = () => {
      if (c._long) { c._long = false; return; }
      if (params.selecting) { sel.has(c.dataset.open) ? sel.delete(c.dataset.open) : sel.add(c.dataset.open); drawList(main, items, params); }
      else go('fiche', { id: c.dataset.open });
    };
    let t = null;
    c.onpointerdown = () => { t = setTimeout(() => { c._long = true; params.selecting = true; sel.add(c.dataset.open); drawList(main, items, params); }, 550); };
    c.onpointerup = c.onpointerleave = c.onpointercancel = () => clearTimeout(t);
    c.oncontextmenu = e => e.preventDefault();
  });
  hydrateCovers(box);
}
function bindControls(main, items, params) {
  const f = main.querySelector('#f');
  f.oninput = () => { params.f = f.value; drawList(main, items, params); };
  main.querySelector('#grid').onclick = () => { Settings.set('grid', !Settings.get('grid', false)); refresh(); };
  const open = () => filterSheet(items, !!params.wish, params.flt, () => sortFilter(items, params).length, () => drawList(main, items, params));
  main.querySelector('#flt').onclick = open;
  main.querySelector('#srt').onclick = open;
  main.querySelector('#noflt').onclick = () => { Object.assign(params.flt, emptyFilter()); drawList(main, items, params); };
  const sel = () => params.sel || (params.sel = new Set());
  main.querySelector('#selb').onclick = () => { params.selecting = true; drawList(main, items, params); };
  main.querySelector('#selno').onclick = () => { params.selecting = false; sel().clear(); drawList(main, items, params); };
  main.querySelector('#selall').onclick = () => {
    const ids = sortFilter(items, params).map(g => g.id), s = sel();
    if (ids.every(i => s.has(i))) ids.forEach(i => s.delete(i)); else ids.forEach(i => s.add(i));
    drawList(main, items, params);
  };
  main.querySelector('#seldel').onclick = async () => {
    const n = sel().size; if (!n) return;
    if (!(await ask(`Supprimer ${n} article${n > 1 ? 's' : ''} ? On ne peut pas revenir en arrière. Conseil : fais d'abord une sauvegarde (Réglages → Sauvegarde).`, 'Supprimer', true))) return;
    await store.removeMany([...sel()]);
    toast(`${n} article${n > 1 ? 's' : ''} supprimé${n > 1 ? 's' : ''}`);
    params.selecting = false; sel().clear(); refresh();
  };
  drawList(main, items, params);
}

registerView('items', async (params, main) => {
  const { kind, wish, platform } = params;
  const items = store.games.filter(g => g.kind === kind && g.wishlist === wish && (!platform || (g.platform || NO_PLATFORM) === platform));
  setBar(`${esc(platform || kindPlural(kind))}${wish ? ' ♡' : ''}`, wish && items.length ? [{ icon: '📤', label: 'Partager', on: () => shareDialog(`♡ Mes souhaits – ${platform || kindPlural(kind)}`, items, 'Afficher mes prix max') }] : []);
  main.innerHTML = `<div class="card summary small"><span>${items.length} article(s)</span>${money(sum(items))}</div>${listControls(items, params)}<div id="items"></div>`;
  bindControls(main, items, params);
  showFab(() => addMenu({ kind, wishlist: wish, platform: platform === NO_PLATFORM ? '' : platform }));
});

registerView('search', async (params, main) => {
  setBar('🔍 ' + esc(params.q));
  const k = norm(params.q);
  const items = store.games.filter(g => g.wishlist === !!params.wish && norm(g.title + ' ' + g.platform + ' ' + g.model + ' ' + g.edition + ' ' + g.barcode).includes(k));
  main.innerHTML = `<div class="card summary small"><span>${items.length} résultat(s)</span>${money(sum(items))}</div>${listControls(items, params)}<div id="items"></div>`;
  bindControls(main, items, params);
});

// ---------- Doubles ----------
registerView('trades', async (_, main) => {
  setBar('🔁 Mes doubles');
  const tips = spotted();
  const mine = store.games.filter(g => g.forTrade && !g.wishlist).sort((a, b) => collator.compare(a.platform, b.platform) || collator.compare(a.title, b.title));
  main.innerHTML = `<p class="muted small">Les articles cochés « 🔁 À échanger / à vendre ». Partage la liste sur Messenger, Facebook, WhatsApp…</p>
    ${tips.length ? `<div class="section">💡 Doubles repérés (${tips.length})</div><p class="muted small">Tu as plusieurs exemplaires de ces articles.</p>` +
      tips.map(g => `<div class="card"><div class="row">${itemRow(g).replace('class="card item"', 'class="item grow"')}</div>
        <div class="btn-row" style="margin-top:6px"><button class="btn ghost" data-mark="${esc(g.id)}">🔁 Mettre à échanger</button></div></div>`).join('') : ''}
    <div class="section">🔁 À échanger / à vendre (${mine.length})</div>
    ${mine.length ? `<div class="btn-row" style="margin-bottom:10px"><button class="btn block" id="share">📤 Partager ma liste de doubles</button></div>` + mine.map(itemRow).join('')
      : '<div class="card">Aucun pour l\'instant. Coche « 🔁 À échanger / à vendre » dans la fiche d\'un article.</div>'}`;
  main.querySelectorAll('[data-open]').forEach(c => { c.onclick = () => go('fiche', { id: c.dataset.open }); });
  main.querySelectorAll('[data-mark]').forEach(b => {
    b.onclick = async e => { e.stopPropagation(); const g = store.byId(b.dataset.mark); g.forTrade = true; await store.save(g); toast('🔁 Ajouté aux doubles'); refresh(); };
  });
  const sh = main.querySelector('#share'); if (sh) sh.onclick = () => shareDialog('🔁 Mes doubles à échanger / à vendre', mine, 'Afficher les prix');
  hydrateCovers(main);
});

// ---------- Réglages ----------
registerView('settings', async (_, main) => {
  setBar('⚙️ Réglages');
  const theme = Settings.get('theme', 'neon');
  // MAJ 3 (idée de Michael) : les réglages rangés par rubriques, qui s'ouvrent comme l'aide, avec une recherche
  const rub = (key, title, sub, words, body) => `<details class="card rub" data-rub="${key}" data-words="${esc(norm(title + ' ' + sub + ' ' + words))}"><summary><div class="title">${title}</div><div class="muted small sub">${sub}</div></summary><div class="rub-body">${body}</div></details>`;
  main.innerHTML = `<input class="t" id="rq" placeholder="🔍 Chercher un réglage (thème, prix, sauvegarde…)" autocomplete="off" style="margin-bottom:10px">`
    + rub('apparence', '🎨 Apparence', 'Thème, full sets avec image', 'apparence theme couleur fond full set case image classique style',
      `<p class="muted small">11 thèmes, les mêmes que dans l'appli Android.</p><div class="chips wrap">${THEMES.map(([k, l]) => `<button class="chip ${k === theme ? 'on' : ''}" data-th="${k}">${l}</button>`).join('')}</div>
      <label class="check"><input type="checkbox" id="fond" ${Settings.get('sets_fond', true) ? 'checked' : ''}> 🏆 Full sets avec leur image de fond</label>
      <p class="muted small">Sans image : la case unie avec son bandeau de couleurs (« Classique »).</p>`)
    + rub('ludo', '🐒 Ludo et animations', 'Fête après un ajout, trophées, animation de démarrage, son', 'ludo singe fete trophee animation demarrage intro son confettis',
      `<label class="check"><input type="checkbox" id="party" ${Settings.get('party', true) ? 'checked' : ''}> 🎉 Ludo fête les ajouts et les trophées</label>
      <label class="check"><input type="checkbox" id="introOn" ${Intro.on() ? 'checked' : ''}> 🎬 Animation au démarrage</label>
      <label class="check"><input type="checkbox" id="introSound" ${Intro.sound() ? 'checked' : ''}> 🔊 Son de l'animation</label>
      <p class="muted small">Sur iPhone, Safari coupe le son au démarrage d'une page : l'animation y est muette.</p>`)
    + rub('recherche', '🔍 Recherche et sources', 'Image préférée, compte ScreenScraper', 'recherche source image jaquette screenscraper compte identifiant mot de passe relais',
      `<label class="f">Image préférée pour les nouveaux jeux</label>
      <select class="t" id="imgType">${IMAGE_TYPES.map(([t, l]) => `<option value="${t}" ${t === Settings.get('image_type', 'box-2D') ? 'selected' : ''}>${l}</option>`).join('')}</select>
      <p class="muted small">Ton compte ScreenScraper (gratuit sur screenscraper.fr) donne plus de recherches par jour. Il reste seulement dans ce téléphone.</p>
      <label class="f">Identifiant ScreenScraper</label><input class="t" id="ssu" value="${esc(Settings.get('ss_user', ''))}" autocomplete="username" autocapitalize="none">
      <label class="f">Mot de passe ScreenScraper</label><input class="t" id="ssp" type="password" value="${esc(Settings.get('ss_pwd', ''))}" autocomplete="current-password">
      <div class="btn-row" style="margin-top:10px"><button class="btn ghost" id="ssSave">💾 Enregistrer le compte</button></div>
      <p class="small ${relayReady() ? 'muted' : 'accent2'}">${relayReady() ? '✅ Recherche d\'images prête.' : '⚠️ Relais pas encore installé : les jaquettes automatiques ne marchent pas encore.'}</p>
      <details><summary class="muted small">⚙️ Avancé</summary><label class="f">Adresse du relais</label>
        <input class="t" id="relay" value="${esc(Settings.get('relay', ''))}" placeholder="${esc(RELAY)}" autocapitalize="none">
        <div class="btn-row" style="margin-top:8px"><button class="btn ghost" id="relaySave">Enregistrer</button></div></details>`)
    + rub('valeur', '💶 Cotes et valeur', 'Cacher les prix et la valeur', 'cote valeur prix euro masquer cacher argent',
      `<label class="check"><input type="checkbox" id="hide" ${hidePrices() ? 'checked' : ''}> 🙈 Cacher les prix et la valeur de la collection</label>`)
    + rub('donnees', '💾 Sauvegarde et données', 'Sauvegarde complète, tableau Excel, importer', 'sauvegarde backup export exporter import importer restaurer csv excel tableau json android wano donnees',
      `<p class="muted small">Les fichiers sont les mêmes que ceux de l'appli Android : tu peux passer de l'un à l'autre. Les photos restent dans le téléphone.</p>
      <div class="btn-row"><button class="btn" id="json">💾 Sauvegarde complète (.json)</button><button class="btn ghost" id="csv">📊 Tableau Excel (.csv)</button></div>
      <div class="btn-row" style="margin-top:8px"><label class="btn ghost block" style="text-align:center">📥 Importer une sauvegarde ou un tableau<input type="file" id="imp" accept=".json,.csv,.txt,text/csv,application/json" hidden></label></div>
      ${Settings.get('last_backup', 0) ? `<p class="muted small">Dernière sauvegarde : ${new Date(Settings.get('last_backup', 0)).toLocaleDateString('fr-FR')}</p>` : ''}`)
    + rub('apropos', 'ℹ️ À propos', 'Aide, confidentialité, version', 'a propos aide confidentialite version',
      `<button class="menu-btn" id="help"><span class="e">❓</span>Comment ça marche</button>
      <a class="menu-btn" href="https://claude.ai/artifact/KkXv7qkGxdERpFBMDZ4WYi" target="_blank" rel="noopener"><span class="e">🔒</span>Politique de confidentialité</a>
      <p class="muted small">Ma Ludothèque ${VERSION} · 3D'amato</p>`);
  // Une seule rubrique ouverte à la fois ; la recherche ouvre celles qui correspondent
  const rubs = [...main.querySelectorAll('.rub')];
  rubs.forEach(d => d.addEventListener('toggle', () => { if (d.open && !main.querySelector('#rq').value.trim()) rubs.forEach(o => { if (o !== d) o.open = false; }); }));
  main.querySelector('#rq').oninput = e => {
    const words = norm(e.target.value).split(/\s+/).filter(Boolean);
    rubs.forEach(d => { const ok = !words.length || words.some(w => d.dataset.words.includes(w)); d.hidden = !ok; d.open = !!words.length && ok; });
  };
  const $ = id => main.querySelector('#' + id);
  main.querySelectorAll('[data-th]').forEach(b => { b.onclick = () => { Settings.set('theme', b.dataset.th); applyTheme(); refresh(); }; });
  $('hide').onchange = e => { Settings.set('hide_prices', e.target.checked); };
  $('party').onchange = e => { Settings.set('party', e.target.checked); };
  $('fond').onchange = e => { Settings.set('sets_fond', e.target.checked); };
  $('introOn').onchange = e => { Settings.set('intro_on', e.target.checked); };
  $('introSound').onchange = e => { Settings.set('intro_sound', e.target.checked); };
  $('imgType').onchange = e => { Settings.set('image_type', e.target.value); toast('Enregistré'); };
  $('ssSave').onclick = () => { Settings.set('ss_user', $('ssu').value.trim()); Settings.set('ss_pwd', $('ssp').value); toast('Compte enregistré dans ce téléphone ✅'); };
  $('json').onclick = () => saveFile(`ma-ludotheque-${new Date().toISOString().slice(0, 10)}.json`, exportJson(), 'application/json');
  $('csv').onclick = () => saveFile(`ma-ludotheque-${new Date().toISOString().slice(0, 10)}.csv`, exportCsv(), 'text/csv');
  $('imp').onchange = async e => { const f = e.target.files[0]; e.target.value = ''; if (f) await importFile(f); };
  $('help').onclick = () => go('help');
  $('relaySave').onclick = () => { Settings.set('relay', $('relay').value.trim()); toast('Enregistré, l\'appli redémarre…'); setTimeout(() => location.reload(), 900); };
});

async function importFile(f) {
  const text = await f.text();
  try {
    if (/^\s*[[{]/.test(text)) {
      const list = jsonToGames(text);
      await store.saveMany(list);
      toast(`${list.length} article(s) ajouté(s) ✅`);
    } else {
      const r = rowsToGames(parseCsv(text));
      await store.saveMany(r.games);
      toast(`${r.games.length} ajouté(s)${r.duplicates ? `, ${r.duplicates} déjà présent(s)` : ''}${r.skipped ? `, ${r.skipped} ligne(s) sans titre` : ''} ✅`, 4000);
    }
  } catch (e) {
    toast('Fichier illisible : ' + e.message, 4000);
  }
}

// ---------- Aide ----------
const HELP = [
  ['📲 Installer sur iPhone', ['Ouvre le site dans Safari, touche Partager puis « Sur l\'écran d\'accueil ».', 'L\'appli s\'ouvre alors comme une vraie appli, et ta collection est protégée : sans ça, Safari peut effacer les données d\'un site pas ouvert depuis longtemps.']],
  ['➕ Ajouter', ['Touche ＋ : scan du code-barres, code de l\'étiquette (DMG-…, SLES-…), recherche par le nom, catalogue des consoles, accessoires officiels et Extra, ou à la main.', 'La jaquette est cherchée toute seule après l\'ajout : ScreenScraper, puis TheGamesDB pour les consoles récentes.']],
  ['⚡ Scanner toute une pile', ['＋ puis « Scan en rafale » : la caméra reste ouverte, passe tes jeux l\'un après l\'autre.', 'Les jeux reconnus sont cochés. « À compléter » : touche la ligne pour écrire le nom ou la console. Puis « Tout ajouter ».', 'Un jeu que tu as déjà n\'est pas coché : coche-le seulement si c\'est un 2ᵉ exemplaire. La base gratuite de codes-barres accepte 6 recherches par minute.']],
  ['🃏 La fiche', ['Touche un article : sa fiche s\'ouvre, avec la jaquette, l\'état, la cote et tes notes. « ✏️ Modifier » ouvre le formulaire.', 'Note le « Prix payé » dans Modifier : la fiche affiche ta plus-value.']],
  ['⚙️ Filtrer et trier', ['Au-dessus d\'une liste, « ⚙️ Filtres » : région, état, genre, joueurs, année, cote, et « Ce qui manque » pour compléter tes fiches.', 'Depuis la liste des consoles, « Filtrer toutes les consoles » cherche partout à la fois.']],
  ['🗑️ Supprimer plusieurs articles', ['Dans une liste, touche « ☑️ Sélectionner » (ou appuie longtemps sur un article), puis touche les articles à retirer : ils se cochent ✅.', '« Tout sélectionner » coche toute la liste affichée : pratique pour vider une console entière (ouvre-la, puis Tout sélectionner). Touche « 🗑️ Supprimer » et confirme. Fais d\'abord une sauvegarde : on ne peut pas revenir en arrière.']],
  ['⚙️ Les réglages', ['Les Réglages sont rangés en rubriques : touche-en une pour l\'ouvrir, ou cherche un réglage en haut (« thème », « prix », « sauvegarde »…).']],
  ['🏅 Les trophées', ['Sur l\'accueil, touche la case du nombre d\'articles : tes médailles s\'affichent.', 'Un trophée gagné le reste, même si tu revends des jeux. Réglages → Ludo pour couper la fenêtre.']],
  ['🏷️ Code de l\'étiquette', ['85 000 codes dans l\'appli, sans internet.', 'Code inconnu : choisis la console puis le jeu dans le full set, l\'appli retient le code pour la prochaine fois.']],
  ['📦 États', ['Pour les jeux, note la boîte, la notice et la cartouche/disque : l\'état général se remplit tout seul.', 'NES et Super Nintendo en PAL : choisis aussi le code pays écrit au dos de la boîte (FRA, FAH, NOE, UKV…). La fiche note par exemple « PAL (FAH) ».', '🔩 Coche « Steelbook » pour les boîtiers métal.']],
  ['📋 Full sets', ['29 consoles avec la liste complète des jeux et leur cote.', 'Les jeux de ta collection sont reconnus tout seuls. + = je l\'ai, ♡ = je le veux.']],
  ['📖 Notice', ['Dans la fiche d\'un jeu, touche 📖 Notice : si ScreenScraper a le livret du jeu, tu peux l\'ouvrir ou l\'enregistrer (PDF).', 'La notice n\'est pas gardée dans l\'appli : elle est téléchargée à chaque fois.']],
  ['🔁 Doubles et partage', ['Quand tu ajoutes un 2ᵉ exemplaire, il est coché « À échanger » tout seul.', 'Partage ta liste de doubles ou de souhaits sur Messenger, Facebook, WhatsApp…']],
  ['🎨 Thèmes', ['Réglages → Apparence : 11 thèmes, comme sur Android : Néon, Borne d\'arcade, Pixel aventure, Clair, Noir, Pastel kawaii, Girly dark, Sakura, Bleu 16 bits, Vert X et 🐒 Ludo, le thème de la mascotte.', 'La Borne d\'arcade transforme l\'accueil : titre en fronton lumineux et gros bouton rond.']],
  ['🎬 Animation', ['Au démarrage, l\'animation Ma Ludothèque se lance (la longue la 1re fois, la courte ensuite). Touche l\'écran pour la passer.', 'Réglages → Démarrage : tu peux l\'enlever ou couper le son. Sur iPhone, elle est toujours muette.']],
  ['💾 Sauvegarde', ['Réglages → Sauvegarde complète (.json) : à garder dans Fichiers ou iCloud Drive.', 'Le même fichier s\'importe dans l\'appli Android, et inversement. Les photos ne suivent pas : retrouve-les avec 🔍 Jaquette.']],
  ['💶 Cotes', ['Cote indicative – vérifie sur eBay ou PriceCharting avant d\'acheter ou de vendre.']],
];
registerView('help', async (_, main) => {
  setBar('❓ Aide');
  main.innerHTML = ludoHelpHeader() + HELP.map(([t, lines]) => `<div class="card"><div class="title accent">${t}</div>${lines.map(l => `<p class="small">${esc(l)}</p>`).join('')}</div>`).join('');
});

// ---------- Démarrage ----------
async function boot() {
  applyTheme();
  playIntro();
  const main = document.getElementById('main');
  main.innerHTML = padLoader();
  try { await store.load(); } catch (e) { main.innerHTML = '<div class="card">⚠️ Impossible d\'ouvrir le stockage du navigateur (navigation privée ?).</div>'; return; }
  askPersistent();
  startAt('home', { wish: false });
  onStoreChange(checkTrophies);
  checkTrophies(1500);
  if (burstItems().length) work();
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
}

boot();
