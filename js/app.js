// Ma Ludothèque — version web / iPhone : accueil, listes, doubles, réglages, aide
import { esc, KINDS, kindIcon, kindPlural, priceValue, formatEuro, norm, collator, toast } from './util.js';
import { store, hydrateCovers, spotted, hidePrices } from './store.js';
import { Settings, askPersistent } from './db.js';
import { registerView, setBar, go, startAt, showFab, sheet, refresh, itemRow, itemTile, padLoader } from './ui.js';
import { addMenu } from './add.js';
import { exportCsv, exportJson, saveFile, parseCsv, rowsToGames, jsonToGames } from './io.js';
import { IMAGE_TYPES, RELAY, relayReady } from './ss.js';
import './edit.js';
import { Intro, playIntro } from './intro.js';
import './sets.js';

export const VERSION = '1.0 (web)';
// Les 10 thèmes de l'appli Android (mêmes noms, couleurs et images)
const THEMES = [['neon', '💜 Néon'], ['borne', "🕹️ Borne d'arcade"], ['pixel', '🌄 Pixel aventure'], ['clair', '☀️ Clair'],
  ['noir', '🌙 Noir'], ['kawaii', '🌸 Pastel kawaii'], ['girly_dark', '🖤 Girly dark'], ['sakura', '🌺 Sakura'],
  ['bleu16', '💙 Bleu 16 bits'], ['vertx', '💚 Vert X']];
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
  setBar(isArcade() ? '<span class="marquee">🕹️ LUDO</span>' : '<span class="logo">🎮 Ma Ludothèque</span>', [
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
    <div class="card summary"><div><div class="title">${list.length} article${list.length > 1 ? 's' : ''}</div>
      <div class="muted small">${wish ? 'dans ta liste de souhaits' : 'dans ta collection'}</div></div>${money(sum(list))}</div>
    <input class="t" id="q" placeholder="🔍 Chercher dans ${wish ? 'mes souhaits' : 'ma collection'}…" autocomplete="off" style="margin-bottom:10px">
    <div class="tiles">${KINDS.map(k => {
      const n = list.filter(g => g.kind === k).length;
      return `<div class="card tile" data-k="${k}"><div class="big">${kindIcon(k)}</div><div class="title">${kindPlural(k)}</div><div class="count">${n}</div></div>`;
    }).join('')}</div>
    ${wish && list.length ? '<div class="btn-row" style="margin-top:6px"><button class="btn ghost block" id="share">📤 Partager ma liste de souhaits</button></div>' : ''}
    ${!store.games.length ? `<div class="card" style="margin-top:10px">👋 Bienvenue ! Touche <b>＋</b> pour ajouter ton premier jeu, ou importe ta collection Android (⚙️ → Importer).</div>` : ''}`;
  main.querySelectorAll('[data-w]').forEach(b => { b.onclick = () => go('home', { wish: b.dataset.w === '1' }, true); });
  main.querySelectorAll('[data-k]').forEach(t => { t.onclick = () => go('kind', { kind: t.dataset.k, wish }); });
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
  main.innerHTML = list.length ? `<div class="card item" data-p=""><div class="cover">📚</div><div class="grow"><div class="title">Tout voir</div>
      <div class="muted small">${list.length} article(s)</div></div>${money(sum(list))}</div>` +
    names.map(p => `<div class="card item" data-p="${esc(p)}"><div class="cover">🕹️</div><div class="grow"><div class="title">${esc(p)}</div>
      <div class="muted small">${groups.get(p).length} article(s)</div></div>${money(sum(groups.get(p)))}</div>`).join('')
    : `<div class="card">Rien ici pour l'instant. Touche <b>＋</b> pour ajouter.</div>`;
  main.querySelectorAll('[data-p]').forEach(c => { c.onclick = () => go('items', { kind, wish, platform: c.dataset.p }); });
  showFab(() => addMenu({ kind, wishlist: wish }));
});

// ---------- Liste d'articles ----------
function listControls(items, params) {
  const grid = Settings.get('grid', false);
  const sort = params.sort || 'recent';
  const steel = items.filter(g => g.steelbook).length;
  return `<div class="row" style="margin-bottom:8px"><input class="t grow" id="f" placeholder="Filtrer…" value="${esc(params.f || '')}" autocomplete="off">
      <button class="icon" id="grid" title="Grille ou liste">${grid ? '☰' : '▦'}</button></div>
    <div class="chips" style="margin-bottom:10px">${[['recent', '🕐 Récents'], ['az', '🔤 A → Z'], ['price', '💶 Cote']].map(([k, l]) => `<button class="chip ${k === sort ? 'on' : ''}" data-s="${k}">${l}</button>`).join('')}
      ${steel ? `<button class="chip ${params.steel ? 'on' : ''}" id="steel">🔩 Steelbook seulement (${steel})</button>` : ''}</div>`;
}
function sortFilter(items, params) {
  const k = norm(params.f || '');
  let out = items.filter(g => (!k || norm(g.title + ' ' + g.edition + ' ' + g.model + ' ' + g.platform).includes(k)) && (!params.steel || g.steelbook));
  if (params.sort === 'az') out.sort((a, b) => collator.compare(a.title, b.title));
  else if (params.sort === 'price') out.sort((a, b) => (priceValue(b.price) || 0) - (priceValue(a.price) || 0));
  else out.sort((a, b) => b.addedAt - a.addedAt);
  return out;
}
function drawList(main, items, params) {
  const grid = Settings.get('grid', false);
  const shown = sortFilter(items, params);
  const box = main.querySelector('#items');
  box.innerHTML = shown.length ? (grid ? `<div class="grid">${shown.map(itemTile).join('')}</div>` : shown.map(itemRow).join(''))
    : '<p class="muted">Rien à afficher.</p>';
  box.querySelectorAll('[data-open]').forEach(c => { c.onclick = () => go('edit', { id: c.dataset.open }); });
  hydrateCovers(box);
}
function bindControls(main, items, params) {
  const f = main.querySelector('#f');
  f.oninput = () => { params.f = f.value; drawList(main, items, params); };
  main.querySelector('#grid').onclick = () => { Settings.set('grid', !Settings.get('grid', false)); refresh(); };
  main.querySelectorAll('[data-s]').forEach(b => { b.onclick = () => { params.sort = b.dataset.s; refresh(); }; });
  const st = main.querySelector('#steel'); if (st) st.onclick = () => { params.steel = !params.steel; refresh(); };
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
  main.querySelectorAll('[data-open]').forEach(c => { c.onclick = () => go('edit', { id: c.dataset.open }); });
  main.querySelectorAll('[data-mark]').forEach(b => {
    b.onclick = async e => { e.stopPropagation(); const g = store.byId(b.dataset.mark); g.forTrade = true; await store.save(g); toast('🔁 Ajouté aux doubles'); refresh(); };
  });
  const sh = main.querySelector('#share'); if (sh) sh.onclick = () => shareDialog('🔁 Mes doubles à échanger / à vendre', mine, 'Afficher les prix');
  hydrateCovers(main);
});

// ---------- Partage (même texte que l'appli Android) ----------
function shareText(title, items, prices, signature) {
  const groups = new Map();
  items.forEach(g => { const p = g.platform || NO_PLATFORM; if (!groups.has(p)) groups.set(p, []); groups.get(p).push(g); });
  let t = title + '\n';
  [...groups.keys()].sort(collator.compare).forEach(p => {
    t += '\n🕹️ ' + p + '\n';
    groups.get(p).sort((a, b) => collator.compare(a.title, b.title)).forEach(g => {
      t += '• ' + (g.kind === 'Jeu' ? g.title : kindIcon(g.kind) + ' ' + g.title);
      const d = [g.edition, g.steelbook ? 'Steelbook' : '', g.condition, (g.region || '').split(' ')[0]].filter(Boolean).join(', ');
      if (d) t += ' (' + d + ')';
      const v = priceValue(g.price);
      if (prices && v != null) t += ' – ' + (g.wishlist ? 'max ' + formatEuro(v) : formatEuro(v));
      t += '\n';
    });
  });
  if (signature) t += '\nListe faite avec Ma Ludothèque 🎮';
  return t;
}

function shareDialog(title, items, priceLabel) {
  sheet(`<h2>📤 Partager (${items.length})</h2><p class="muted small">La liste est rangée par console. Tu choisis ensuite l'appli (Messenger, Facebook, WhatsApp, SMS…).</p>
    <label class="check"><input type="checkbox" id="pr"> ${esc(priceLabel)}</label>
    <label class="check"><input type="checkbox" id="sig" checked> Ajouter « Liste faite avec Ma Ludothèque 🎮 »</label>
    <div class="btn-row"><button class="btn block" id="go">📤 Partager</button></div>`, (el, close) => {
    el.querySelector('#go').onclick = async () => {
      const text = shareText(title, items, el.querySelector('#pr').checked, el.querySelector('#sig').checked);
      close();
      if (navigator.share) { try { await navigator.share({ text }); return; } catch (e) { if (e.name === 'AbortError') return; } }
      try { await navigator.clipboard.writeText(text); toast('Liste copiée : colle-la dans ton message 📋'); } catch (e) { toast('Partage impossible sur ce navigateur.'); }
    };
  });
}

// ---------- Réglages ----------
registerView('settings', async (_, main) => {
  setBar('⚙️ Réglages');
  const theme = Settings.get('theme', 'neon');
  main.innerHTML = `
    <div class="section">🎨 Apparence</div>
    <div class="card"><p class="muted small">10 thèmes, les mêmes que dans l'appli Android.</p><div class="chips" style="flex-wrap:wrap">${THEMES.map(([k, l]) => `<button class="chip ${k === theme ? 'on' : ''}" data-th="${k}">${l}</button>`).join('')}</div>
      <label class="check"><input type="checkbox" id="hide" ${hidePrices() ? 'checked' : ''}> 🙈 Cacher les prix et la valeur de la collection</label></div>
    <div class="section">🎬 Démarrage</div>
    <div class="card"><label class="check"><input type="checkbox" id="introOn" ${Intro.on() ? 'checked' : ''}> 🎬 Animation au démarrage</label>
      <label class="check"><input type="checkbox" id="introSound" ${Intro.sound() ? 'checked' : ''}> 🔊 Son de l'animation</label>
      <p class="muted small">Sur iPhone, Safari coupe le son au démarrage d'une page : l'animation y est muette.</p></div>
    <div class="section">🖼️ Jaquettes (ScreenScraper)</div>
    <div class="card"><label class="f">Image préférée pour les nouveaux jeux</label>
      <select class="t" id="imgType">${IMAGE_TYPES.map(([t, l]) => `<option value="${t}" ${t === Settings.get('image_type', 'box-2D') ? 'selected' : ''}>${l}</option>`).join('')}</select>
      <p class="muted small">Ton compte ScreenScraper (gratuit sur screenscraper.fr) donne plus de recherches par jour. Il reste seulement dans ce téléphone.</p>
      <label class="f">Identifiant ScreenScraper</label><input class="t" id="ssu" value="${esc(Settings.get('ss_user', ''))}" autocomplete="username" autocapitalize="none">
      <label class="f">Mot de passe ScreenScraper</label><input class="t" id="ssp" type="password" value="${esc(Settings.get('ss_pwd', ''))}" autocomplete="current-password">
      <div class="btn-row" style="margin-top:10px"><button class="btn ghost" id="ssSave">💾 Enregistrer le compte</button></div>
      <p class="small ${relayReady() ? 'muted' : 'accent2'}">${relayReady() ? '✅ Recherche d\'images prête.' : '⚠️ Relais pas encore installé : les jaquettes automatiques ne marchent pas encore.'}</p></div>
    <div class="section">💾 Sauvegarde</div>
    <div class="card"><p class="muted small">Les fichiers sont les mêmes que ceux de l'appli Android : tu peux passer de l'un à l'autre. Les photos restent dans le téléphone.</p>
      <div class="btn-row"><button class="btn" id="json">💾 Sauvegarde complète (.json)</button><button class="btn ghost" id="csv">📊 Tableau Excel (.csv)</button></div>
      <div class="btn-row" style="margin-top:8px"><label class="btn ghost block" style="text-align:center">📥 Importer une sauvegarde ou un tableau<input type="file" id="imp" accept=".json,.csv,.txt,text/csv,application/json" hidden></label></div>
      ${Settings.get('last_backup', 0) ? `<p class="muted small">Dernière sauvegarde : ${new Date(Settings.get('last_backup', 0)).toLocaleDateString('fr-FR')}</p>` : ''}</div>
    <div class="section">ℹ️ Aide</div>
    <div class="card"><button class="menu-btn" id="help"><span class="e">❓</span>Comment ça marche</button>
      <details><summary class="muted small">⚙️ Avancé</summary><label class="f">Adresse du relais</label>
        <input class="t" id="relay" value="${esc(Settings.get('relay', ''))}" placeholder="${esc(RELAY)}" autocapitalize="none">
        <div class="btn-row" style="margin-top:8px"><button class="btn ghost" id="relaySave">Enregistrer</button></div></details>
      <p class="muted small">Ma Ludothèque ${VERSION} · 3D'amato</p></div>`;
  const $ = id => main.querySelector('#' + id);
  main.querySelectorAll('[data-th]').forEach(b => { b.onclick = () => { Settings.set('theme', b.dataset.th); applyTheme(); refresh(); }; });
  $('hide').onchange = e => { Settings.set('hide_prices', e.target.checked); };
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
  ['➕ Ajouter', ['Touche ＋ : scan du code-barres, code de l\'étiquette (DMG-…, SLES-…), recherche par le nom, catalogue des consoles, accessoires officiels et Extra, ou à la main.', 'La jaquette est cherchée toute seule après l\'ajout (consoles connues de ScreenScraper).']],
  ['🏷️ Code de l\'étiquette', ['85 000 codes dans l\'appli, sans internet.', 'Code inconnu : choisis la console puis le jeu dans le full set, l\'appli retient le code pour la prochaine fois.']],
  ['📦 États', ['Pour les jeux, note la boîte, la notice et la cartouche/disque : l\'état général se remplit tout seul.', '🔩 Coche « Steelbook » pour les boîtiers métal.']],
  ['📋 Full sets', ['29 consoles avec la liste complète des jeux et leur cote.', 'Les jeux de ta collection sont reconnus tout seuls. + = je l\'ai, ♡ = je le veux.']],
  ['📖 Notice', ['Dans la fiche d\'un jeu, touche 📖 Notice : si ScreenScraper a le livret du jeu, tu peux l\'ouvrir ou l\'enregistrer (PDF).', 'La notice n\'est pas gardée dans l\'appli : elle est téléchargée à chaque fois.']],
  ['🔁 Doubles et partage', ['Quand tu ajoutes un 2ᵉ exemplaire, il est coché « À échanger » tout seul.', 'Partage ta liste de doubles ou de souhaits sur Messenger, Facebook, WhatsApp…']],
  ['🎨 Thèmes', ['Réglages → Apparence : 10 thèmes, comme sur Android : Néon, Borne d\'arcade, Pixel aventure, Clair, Noir, Pastel kawaii, Girly dark, Sakura, Bleu 16 bits et Vert X.', 'La Borne d\'arcade transforme l\'accueil : titre en fronton lumineux et gros bouton rond.']],
  ['🎬 Animation', ['Au démarrage, l\'animation Ma Ludothèque se lance (la longue la 1re fois, la courte ensuite). Touche l\'écran pour la passer.', 'Réglages → Démarrage : tu peux l\'enlever ou couper le son. Sur iPhone, elle est toujours muette.']],
  ['💾 Sauvegarde', ['Réglages → Sauvegarde complète (.json) : à garder dans Fichiers ou iCloud Drive.', 'Le même fichier s\'importe dans l\'appli Android, et inversement. Les photos ne suivent pas : retrouve-les avec 🔍 Jaquette.']],
  ['💶 Cotes', ['Cote indicative – vérifie sur eBay ou PriceCharting avant d\'acheter ou de vendre.']],
];
registerView('help', async (_, main) => {
  setBar('❓ Aide');
  main.innerHTML = HELP.map(([t, lines]) => `<div class="card"><div class="title accent">${t}</div>${lines.map(l => `<p class="small">${esc(l)}</p>`).join('')}</div>`).join('');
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
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
}

boot();
