// Fiche d'un article : ajout et modification
import {
  esc, newGame, KINDS, KIND_GAME, kindIcon, conditionsFor, conditionFromParts, PART_STATES, PART_STATES_PAPER,
  REGIONS, regionChip, fixPlatform, toast, priceValue, formatEuro, priceText,
} from './util.js';
import { store, storeCover, coverSrc, alreadyOwned, hidePrices, dropCover } from './store.js';
import { DB } from './db.js';
import { registerView, setBar, go, back, backOutOfAdd, sheet, ask } from './ui.js';
import { allPlatforms, setForPlatform, matchSet, setRef } from './data.js';
import { findHit, imageTypesOf, mediaUrl, manualUrl, fetchBlob, systemFor, relayReady, canTgdb, findCover } from './ss.js';
import { party, partyOn, wishFor, countWish } from './ludo.js';

// MAJ 3 : codes pays des boîtes PAL Nintendo (mêmes que l'appli Android)
const PAL_CODES = ['FRA', 'FAH', 'NOE', 'FRG', 'UKV', 'ESP', 'ITA', 'HOL', 'SCN', 'EEC', 'EUR', 'AUS'];
const palCode = r => { const m = /^PAL \(([A-Z]{3})\)$/.exec(r || ''); return m && PAL_CODES.includes(m[1]) ? m[1] : ''; };
const opt = (list, val, empty = '—') => `<option value="">${empty}</option>` +
  list.map(v => `<option ${v === val ? 'selected' : ''}>${esc(v)}</option>`).join('') +
  (val && !list.includes(val) ? `<option selected>${esc(val)}</option>` : '');

registerView('edit', async (params, main) => {
  const existing = params.id ? store.byId(params.id) : null;
  const g = existing ? { ...existing } : newGame(params.draft || {});
  const isNew = !existing;
  let pendingBlob = null;     // nouvelle image, rangée seulement à l'enregistrement
  let removeCover = false;
  let tradeTouched = false;

  setBar(isNew ? (g.wishlist ? '♡ Nouveau souhait' : '➕ Nouvel article') : '✏️ Fiche');
  const platforms = await allPlatforms();
  const game = () => main.querySelector('#kind').value === KIND_GAME;

  main.innerHTML = `
    <div class="card" style="text-align:center">
      <div id="cv" class="cover" style="width:150px;height:200px;margin:0 auto;font-size:56px">${kindIcon(g.kind)}</div>
      <div class="btn-row" style="justify-content:center;margin-top:10px">
        <label class="btn ghost">📷 Photo<input id="ph" type="file" accept="image/*" hidden></label>
        <button class="btn ghost" id="auto">🔍 Jaquette</button>
        <button class="btn ghost" id="pick">🖼️ Choisir l'image</button>
        <button class="btn ghost" id="rm" title="Enlever l'image">🗑️</button>
      </div>
    </div>
    <div class="card">
      <label class="f">Type</label>
      <select class="t" id="kind">${KINDS.map(k => `<option ${k === g.kind ? 'selected' : ''}>${k}</option>`).join('')}</select>
      <label class="f">Titre / nom *</label><input class="t" id="title" value="${esc(g.title)}" autocomplete="off">
      <label class="f">Console</label><input class="t" id="platform" list="pl" value="${esc(g.platform)}" autocomplete="off">
      <datalist id="pl">${platforms.map(p => `<option value="${esc(p)}">`).join('')}</datalist>
      <div class="row"><div class="grow"><label class="f">Année</label><input class="t" id="year" inputmode="numeric" value="${esc(g.year)}"></div>
        <div class="grow"><label class="f">Région</label><select class="t" id="region">${opt(REGIONS, g.region)}</select></div></div>
      <div id="rcodeBox"><label class="f">Code pays (au dos de la boîte)</label><select class="t" id="rcode">${opt(PAL_CODES, palCode(g.region))}</select></div>
      <label class="f">Couleur / édition</label><input class="t" id="edition" value="${esc(g.edition)}">
    </div>
    <div class="card">
      <div id="parts">
        <div class="row"><div class="grow"><label class="f">📦 Boîte</label><select class="t" id="box">${opt(PART_STATES, g.boxState)}</select></div>
        <div class="grow"><label class="f">📖 Notice</label><select class="t" id="manual">${opt(PART_STATES_PAPER, g.manualState)}</select></div></div>
        <label class="f">💾 Cartouche / disque</label><select class="t" id="media">${opt(PART_STATES, g.mediaState)}</select>
      </div>
      <label class="f">État</label><select class="t" id="condition"></select>
      <label class="check" id="steelL"><input type="checkbox" id="steel" ${g.steelbook ? 'checked' : ''}> 🔩 Édition Steelbook (boîtier métal)</label>
      <label class="check"><input type="checkbox" id="trade" ${g.forTrade ? 'checked' : ''}> 🔁 À échanger / à vendre</label>
      <label class="check"><input type="checkbox" id="wish" ${g.wishlist ? 'checked' : ''}> ♡ Dans ma liste de souhaits</label>
    </div>
    <div class="card">
      <label class="f" id="priceL">Prix / cote (€)</label><input class="t" id="price" inputmode="decimal" value="${esc(g.price)}">
      <div id="paidBox"><label class="f">Prix payé (€, facultatif)</label><input class="t" id="paid" inputmode="decimal" value="${esc(g.paid)}"></div>
      <p class="muted small">ℹ️ Cote indicative – vérifie sur eBay ou PriceCharting avant d'acheter ou de vendre.</p>
      <label class="f">Référence / code</label><input class="t" id="model" value="${esc(g.model)}" autocapitalize="characters">
      <label class="f">Code-barres</label><input class="t" id="barcode" inputmode="numeric" value="${esc(g.barcode)}">
      <div id="gameOnly"><div class="row"><div class="grow"><label class="f">Genre</label><input class="t" id="genre" value="${esc(g.genre)}"></div>
        <div class="grow"><label class="f">Joueurs</label><input class="t" id="players" value="${esc(g.players)}"></div></div></div>
      <label class="f">Notes</label><textarea class="t" id="notes">${esc(g.notes)}</textarea>
      ${g.setRef ? `<p class="muted small">📋 Relié au full set (${esc(g.setRef.split('#')[0])} n° ${esc(g.setRef.split('#')[1])})</p>` : ''}
    </div>
    <div class="btn-row"><button class="btn block" id="save">💾 Enregistrer</button></div>
    ${isNew ? '' : '<div class="btn-row" style="margin-top:10px"><button class="btn danger block" id="del">🗑️ Supprimer</button></div>'}`;

  const $ = id => main.querySelector('#' + id);
  const cv = $('cv');
  const showCover = async () => {
    let src = null;
    if (pendingBlob) src = URL.createObjectURL(pendingBlob);
    else if (!removeCover) src = await coverSrc(g);
    cv.innerHTML = src ? `<img src="${src}" alt="">` : kindIcon($('kind').value);
  };
  const fillConditions = () => {
    const k = $('kind').value;
    const cur = $('condition').value || g.condition;
    $('condition').innerHTML = opt(conditionsFor(k), cur);
    $('parts').hidden = k !== KIND_GAME;
    $('gameOnly').hidden = k !== KIND_GAME;
    $('steelL').hidden = k !== KIND_GAME;
  };
  const fillPriceLabel = () => { $('priceL').textContent = $('wish').checked ? 'Prix maximum que je veux mettre (€)' : 'Prix / cote (€)'; $('paidBox').hidden = $('wish').checked; };
  // MAJ 3 : NES et Super Nintendo en PAL → code pays de la boîte (FAH, NOE, UKV…), enregistré « PAL (FAH) »
  if (palCode(g.region)) $('region').innerHTML = opt(REGIONS, 'PAL');
  const nesSnes = () => ['NES', 'SNES', 'Super Nintendo'].includes(fixPlatform($('platform').value.trim()));
  const fillCode = () => { $('rcodeBox').hidden = !($('kind').value === KIND_GAME && $('region').value === 'PAL' && nesSnes()); };
  $('region').onchange = fillCode; $('platform').addEventListener('input', fillCode);
  fillConditions(); fillPriceLabel(); showCover(); fillCode();
  $('kind').onchange = () => { fillConditions(); showCover(); fillCode(); };
  $('wish').onchange = fillPriceLabel;
  $('trade').onchange = () => { tradeTouched = true; };
  ['box', 'manual', 'media'].forEach(id => {
    $(id).onchange = () => { const c = conditionFromParts($('box').value, $('manual').value, $('media').value); if (c) $('condition').innerHTML = opt(conditionsFor(KIND_GAME), c); };
  });

  $('ph').onchange = e => { const f = e.target.files[0]; if (f) { pendingBlob = f; removeCover = false; showCover(); } };
  $('rm').onclick = () => { pendingBlob = null; removeCover = true; showCover(); };

  const checkSS = () => {
    const title = $('title').value.trim(), platform = $('platform').value.trim();
    if (!title) { toast('Écris d\'abord le titre.'); return null; }
    if (!relayReady()) { toast('La recherche d\'images n\'est pas encore installée.'); return null; }
    if (!systemFor(platform)) { toast('ScreenScraper ne connaît pas cette console : prends une photo.'); return null; }
    return { title, platform };
  };
  $('auto').onclick = async () => {
    const title = $('title').value.trim(), platform = $('platform').value.trim();
    if (!title) { toast('Écris d\'abord le titre.'); return; }
    if (!relayReady()) { toast('La recherche d\'images n\'est pas encore installée.'); return; }
    if (!systemFor(platform) && !canTgdb(platform)) { toast('Les bases en ligne ne connaissent pas cette console : prends une photo.'); return; }
    $('auto').disabled = true; toast('Recherche de la jaquette…');
    const c = await findCover(title, platform, $('region').value).catch(() => null);
    if (!main.contains(cv)) return;
    if (c) fillFromHit(c.info);
    if (c && c.blob) { pendingBlob = c.blob; removeCover = false; await showCover(); toast('Jaquette trouvée ✅'); }
    else toast('Pas de jaquette trouvée pour ce jeu : prends une photo.');
    $('auto').disabled = false;
  };
  const fillFromHit = hit => {
    if (!$('year').value && hit.year) $('year').value = hit.year;
    if (!$('genre').value && hit.genre) $('genre').value = hit.genre;
    if (!$('players').value && hit.players) $('players').value = hit.players;
  };
  $('pick').onclick = async () => {
    const q = checkSS(); if (!q) return;
    toast('Recherche des images…');
    let hit;
    try { hit = await findHit(q.title, q.platform); } catch (e) { toast(e.message); return; }
    const types = imageTypesOf(hit);
    if (!types.length) { toast('Pas d\'image pour ce jeu.'); return; }
    const region = $('region').value;
    sheet(`<h2>🖼️ Choisis l'image</h2><div class="thumbs">${types.map(([t, label]) =>
      `<button data-t="${t}"><img src="${esc(mediaUrl(hit, t, region, true))}" alt="" loading="lazy"><div class="small">${label}</div></button>`).join('')}</div>`,
    (el, close) => el.querySelectorAll('[data-t]').forEach(b => {
      b.onclick = async () => {
        close(); toast('Téléchargement…');
        try { pendingBlob = await fetchBlob(mediaUrl(hit, b.dataset.t, region)); removeCover = false; await showCover(); fillFromHit(hit); } catch (e) { toast(e.message); }
      };
    }));
  };

  $('save').onclick = async () => {
    const title = $('title').value.trim();
    if (!title) { toast('Le titre est obligatoire.'); return; }
    const kind = $('kind').value;
    const oldPlatform = g.platform;
    Object.assign(g, {
      kind, title, platform: $('platform').value.trim(), year: $('year').value.trim(), region: !$('rcodeBox').hidden && $('rcode').value ? `PAL (${$('rcode').value})` : ($('region').value === regionChip(g.region) && !palCode(g.region) ? g.region || $('region').value : $('region').value),
      edition: $('edition').value.trim(), condition: $('condition').value, price: $('price').value.trim(), paid: $('wish').checked ? '' : $('paid').value.trim(),
      model: $('model').value.trim(), barcode: $('barcode').value.replace(/\D/g, ''), notes: $('notes').value.trim(),
      wishlist: $('wish').checked, forTrade: $('trade').checked,
      boxState: kind === KIND_GAME ? $('box').value : '', manualState: kind === KIND_GAME ? $('manual').value : '',
      mediaState: kind === KIND_GAME ? $('media').value : '', steelbook: kind === KIND_GAME && $('steel').checked,
      genre: kind === KIND_GAME ? $('genre').value.trim() : '', players: kind === KIND_GAME ? $('players').value.trim() : '',
    });
    if (kind === KIND_GAME) { const c = conditionFromParts(g.boxState, g.manualState, g.mediaState); if (c) g.condition = c; }
    // Lien avec le full set de la console
    if (g.platform !== oldPlatform || kind !== KIND_GAME) g.setRef = '';
    if (kind === KIND_GAME && !g.setRef && g.title !== '') {
      const set = await setForPlatform(g.platform);
      const m = set && matchSet(set, g.title);
      if (m) { g.setRef = setRef(set, m); if (!g.price && !g.wishlist && m.price != null) g.price = priceText(m.price); }
    }
    // Souhait réalisé : il quitte la liste de souhaits
    const bought = !isNew && existing.wishlist && !g.wishlist;
    const wish = isNew && !g.wishlist ? wishFor(g) : null;
    if (bought) g.addedAt = Date.now();
    if (isNew && !g.wishlist && !tradeTouched && alreadyOwned(g)) { g.forTrade = true; toast('Tu l\'as déjà : 2ᵉ exemplaire coché 🔁 À échanger'); }
    if (pendingBlob) await storeCover(g, pendingBlob);
    else if (removeCover) { await DB.deleteImage(g.id); dropCover(g.id); g.coverUrl = ''; }
    if (!g.addedAt) g.addedAt = Date.now();
    await store.save(g);
    if (bought || wish) countWish();
    if (wish) await store.remove(wish.id);
    if (!pendingBlob && !g.coverUrl && isNew) autoCover(g);
    const fete = isNew && !g.wishlist && partyOn();
    if (!fete && !(isNew && g.forTrade && !tradeTouched)) toast(bought || wish ? '🎯 Souhait réalisé, bien joué !' : isNew ? 'Ajouté ✅' : 'Enregistré ✅');
    if (isNew) backOutOfAdd(); else back();
    if (fete) party(g, { wishDone: !!wish, again: () => go('scan', {}) });
  };
  if (!isNew) {
    $('del').onclick = async () => {
      if (!(await ask(`Supprimer « ${esc(g.title)} » ?`, '🗑️ Supprimer', true))) return;
      await store.remove(g.id); toast('Supprimé'); history.go(-2); // on quitte aussi la fiche
    };
  }
});

/** Notice du jeu (PDF de ScreenScraper, par le relais) : rien n'est gardé dans le téléphone. */
export async function openManual(title, platform, region) {
  if (!relayReady()) { toast('La recherche n\'est pas encore installée.'); return; }
  toast('Recherche de la notice…');
  try {
    const url = manualUrl(await findHit(title, platform), region || '');
    if (!url) throw new Error('ScreenScraper n\'a pas la notice de ce jeu.');
    const blob = await fetchBlob(url);
    showManual(blob.type === 'application/pdf' ? blob : new Blob([blob], { type: 'application/pdf' }), title);
  } catch (e) { toast(e.message); }
}

/** Fenêtre pour ouvrir ou enregistrer la notice (un toucher est nécessaire pour l'ouvrir sur iPhone). */
function showManual(pdf, title) {
  const t = document.getElementById('toast'); if (t) t.classList.remove('show');
  const url = URL.createObjectURL(pdf);
  const name = 'Notice ' + title.replace(/[^\p{L}\p{N} _.-]/gu, '').trim() + '.pdf';
  const file = new File([pdf], name, { type: 'application/pdf' });
  const canShare = navigator.canShare && navigator.canShare({ files: [file] });
  sheet(`<h2>📖 Notice trouvée</h2><p class="muted small">${esc(title)} · ${(pdf.size / 1048576).toFixed(1).replace('.', ',')} Mo</p>
    <a class="menu-btn" id="open" href="${url}" target="_blank" rel="noopener"><span class="e">📖</span>Ouvrir la notice</a>
    ${canShare ? '<button class="menu-btn" id="share"><span class="e">💾</span>Enregistrer ou partager</button>' : `<a class="menu-btn" href="${url}" download="${esc(name)}"><span class="e">💾</span>Télécharger</a>`}`,
  el => {
    const sh = el.querySelector('#share');
    if (sh) sh.onclick = async () => { try { await navigator.share({ files: [file], title: name }); } catch (e) { /* annulé */ } };
  });
}

/** Jaquette trouvée en arrière-plan après un ajout (comme dans l'appli Android). */
export async function autoCover(g) {
  if (!relayReady() || !g.title || g.kind !== KIND_GAME) return;
  try {
    const c = await findCover(g.title, g.platform, g.region);
    const cur = store.byId(g.id);
    if (!c || !cur || cur.coverUrl) return;
    if (c.blob) await storeCover(cur, c.blob);
    ['year', 'genre', 'players'].forEach(k => { if (!cur[k] && c.info[k]) cur[k] = c.info[k]; });
    await store.save(cur);
    if (c.blob) document.querySelectorAll(`[data-cover="${CSS.escape(cur.id)}"]`).forEach(async el => { el.innerHTML = `<img src="${await coverSrc(cur)}" alt="">`; });
  } catch (e) { /* pas trouvé : tant pis */ }
}

export const priceLine = g => (hidePrices() || priceValue(g.price) == null ? '' : formatEuro(priceValue(g.price)));
